/**
 * ═════════════════════════════════════════════════════════════════════════════════════════════
 * NỐI LẠI NGUỒN MẤT KHI MỞ DỰ ÁN — điều phối + trạng thái hộp thoại (HM-FC-04)
 * ═════════════════════════════════════════════════════════════════════════════════════════════
 *
 * `moiNoiLaiNeuThieu(doc)` đứng NGAY TRƯỚC `applyProjectDocument` ở hai cửa mở (nút Open ·
 * khôi phục phiên). Nó hỏi Rust file nào đã mất; không mất gì ⇒ trả CHÍNH `doc` (một lời gọi IPC,
 * không hộp thoại, mọi thứ sau đó y như trước). Mất ⇒ mở `HopNoiLaiNguon` và chờ người dựng: nối
 * được bao nhiêu thì trả dự án mang các đường mới, «Bỏ qua» thì trả `doc` cũ — tức đúng đường
 * «nguồn không tìm thấy, bấm LOAD_VIDEO chọn lại» đã có.
 *
 * VÌ SAO SỬA `doc` TRƯỚC KHI ÁP, KHÔNG SỬA STORE SAU KHI ÁP: đây là một bước NẠP dự án, không phải
 * một thao tác sửa — không được thành một mục ⌘Z, không được để `restoreSource` probe đường cũ
 * rồi probe lại đường mới, và `reviveUrls` phải dựng URL xem trước từ đường ĐÚNG ngay lượt đầu.
 * Sửa tài liệu trước khi áp cho cả ba thứ ấy mà không đụng một dòng nào của `applyProjectDocument`.
 *
 * Không có hộp nào đang gắn (workspace Cut chưa mount, gate, bản web) ⇒ trả `doc` nguyên: một
 * Promise chờ một hộp không tồn tại là cú mở dự án treo vĩnh viễn.
 *
 * Luật khớp ở `core/noiLaiNguon.ts` (thuần); phần đĩa ở `src-tauri/src/noilai.rs`.
 */

import { create } from 'zustand';

import {
  bienTheTen,
  canDoThoiLuong,
  demClipDungFile,
  khopMot,
  lietKeFileDuAn,
  apDuongMoi,
} from '../core/noiLaiNguon';
import type { FileDuAn, KetQuaKhop, LyDoKhop, UngVienTho } from '../core/noiLaiNguon';
import { newId } from '../core/id';
import { engine, isDesktop } from '../engine';
import { cancelNativeTask, nativeLocFileThieu, nativeTimFileTheoTen } from '../engine/native';
import type { FastCutProject } from './projectSchema';
import { notify } from '../host';
import { getLang, translate } from '../../lib/i18n';

/** Một dòng của hộp thoại: một file đang thiếu. */
export interface HangNoiLai {
  file: FileDuAn;
  /** Số clip (sẽ xuất) dùng file này — đếm lúc mở hộp bằng `demClipDungFile`. */
  soClip: number;
  /** `null` = chưa tìm ở thư mục nào. */
  ketQua: KetQuaKhop | null;
  /** Đường người dựng chọn cho một dòng `mo-ho`. */
  chon?: string;
}

export interface LanQuet {
  thuMuc: string;
  soMuc: number;
  chamTran: boolean;
  daHuy: boolean;
  soThuMucLoi: number;
}

interface NoiLaiState {
  mo: boolean;
  /** Tên hiện ở phụ đề hộp — tên file dự án, hay «phiên trước». */
  tenDuAn: string;
  hang: HangNoiLai[];
  /** Đang quét thư mục nào (và `taskId` để Huỷ). */
  dangQuet: { taskId: string; thuMuc: string } | null;
  lanQuetCuoi: LanQuet | null;
  loi: string | null;
}

const TRONG: NoiLaiState = { mo: false, tenDuAn: '', hang: [], dangQuet: null, lanQuetCuoi: null, loi: null };

export const useNoiLai = create<NoiLaiState>(() => ({ ...TRONG }));

/* Phần KHÔNG phải trạng thái hiển thị: tài liệu đang nối (lớn — không nhét vào store), lời hứa
   đang chờ, và số hộp đang gắn. */
let docDangNoi: FastCutProject | null = null;
let traLoi: ((moi: Map<string, string>) => void) | null = null;
let soHopGan = 0;

/** `HopNoiLaiNguon` gọi lúc mount; trả hàm gỡ. Gỡ khi đang chờ ⇒ coi như «Bỏ qua». */
export function ganHopNoiLai(): () => void {
  soHopGan += 1;
  return () => {
    soHopGan -= 1;
    if (soHopGan === 0 && traLoi) ketThuc(new Map());
  };
}

function ketThuc(moi: Map<string, string>): void {
  const tra = traLoi;
  traLoi = null;
  docDangNoi = null;
  const dang = useNoiLai.getState().dangQuet;
  if (dang) void cancelNativeTask(dang.taskId).catch(() => undefined);
  useNoiLai.setState({ ...TRONG });
  tra?.(moi);
}

/** Đường mới của một dòng, nếu nó đã có — khớp máy hay người dựng chọn. */
export function duongMoiCua(h: HangNoiLai): string | undefined {
  if (h.ketQua?.lyDo === 'khop') return h.ketQua.duong;
  if (h.ketQua?.lyDo === 'mo-ho' && h.chon) return h.chon;
  return undefined;
}

/** Bảng đường cũ → đường mới của những dòng đã có lời giải. */
export function bangNoiLai(hang: readonly HangNoiLai[]): Map<string, string> {
  const moi = new Map<string, string>();
  for (const h of hang) {
    const d = duongMoiCua(h);
    if (d) moi.set(h.file.duong, d);
  }
  return moi;
}

/** Số clip dùng những file đã có lời giải — tổng KHÔNG trùng (một clip mang hai file đếm một). */
export function soClipDaNoi(hang: readonly HangNoiLai[]): number {
  if (!docDangNoi) return 0;
  const moi = bangNoiLai(hang);
  return moi.size === 0 ? 0 : demClipDungFile(docDangNoi, moi.keys()).tong;
}

/**
 * CỬA VÀO — gọi ngay trước `applyProjectDocument`. Xem đầu file.
 */
export async function moiNoiLaiNeuThieu(doc: FastCutProject, tenDuAn: string): Promise<FastCutProject> {
  if (!isDesktop || soHopGan === 0 || traLoi) return doc;
  const files = lietKeFileDuAn(doc);
  if (files.length === 0) return doc;

  let thieu: string[];
  try {
    thieu = await nativeLocFileThieu(files.map((f) => f.duong));
  } catch {
    return doc;
  }
  if (thieu.length === 0 || soHopGan === 0) return doc;

  const thieuSet = new Set(thieu);
  const hangFile = files.filter((f) => thieuSet.has(f.duong));
  const { theoFile } = demClipDungFile(doc, hangFile.map((f) => f.duong));

  docDangNoi = doc;
  const moi = await new Promise<Map<string, string>>((resolve) => {
    traLoi = resolve;
    useNoiLai.setState({
      ...TRONG,
      mo: true,
      tenDuAn,
      hang: hangFile.map((file) => ({ file, soClip: theoFile.get(file.duong) ?? 0, ketQua: null })),
    });
  });
  if (moi.size === 0) return doc;

  const { tong } = demClipDungFile(doc, moi.keys());
  notify('info', translate(getLang(), 'Relinked {count} of {total} missing file(s) - {clips} clip(s) use them.', {
    count: moi.size,
    total: hangFile.length,
    clips: tong,
  }));
  return apDuongMoi(doc, moi);
}

/** Thứ bậc để một lượt quét sau KHÔNG xoá thông tin của lượt trước (khớp > mơ hồ > khác cỡ > không thấy). */
const BAC: Record<LyDoKhop, number> = { khop: 3, 'mo-ho': 2, 'khac-dung-luong': 1, 'khong-thay': 0 };

function giaiXong(h: HangNoiLai): boolean {
  return duongMoiCua(h) !== undefined;
}

/** Đo thời lượng các ứng viên cần gỡ hoà — ffprobe qua `engine.probe`, TUẦN TỰ (không giẫm đĩa). */
async function doThoiLuong(duongs: readonly string[], ungVien: readonly UngVienTho[]): Promise<Map<string, number | null>> {
  const ra = new Map<string, number | null>();
  for (const duong of duongs) {
    const u = ungVien.find((x) => x.duong === duong);
    const probe = await engine
      .probe({ path: duong, name: duong.slice(Math.max(duong.lastIndexOf('/'), duong.lastIndexOf('\\')) + 1), sizeBytes: u?.sizeBytes ?? 0 })
      .catch(() => null);
    ra.set(duong, probe?.durationSec ?? null);
  }
  return ra;
}

/**
 * «Tìm trong thư mục…» — hộp chọn thư mục, quét, cập nhật các dòng CHƯA có lời giải. Dòng đã khớp
 * (hay đã chọn tay) giữ nguyên; kết quả mới chỉ thay kết quả cũ khi nó TỐT HƠN (xem `BAC`).
 */
export async function timTrongThuMuc(): Promise<void> {
  const s = useNoiLai.getState();
  if (!s.mo || s.dangQuet) return;
  const thuMuc = await engine.pickOutputDir().catch(() => null);
  if (!thuMuc || !useNoiLai.getState().mo) return;

  const canTim = useNoiLai.getState().hang.filter((h) => !giaiXong(h));
  if (canTim.length === 0) return;
  const ten = [...new Set(canTim.flatMap((h) => bienTheTen(h.file.ten)))];
  const taskId = newId('noi-lai');
  useNoiLai.setState({ dangQuet: { taskId, thuMuc }, loi: null });

  try {
    const kq = await nativeTimFileTheoTen(taskId, thuMuc, ten);
    if (useNoiLai.getState().dangQuet?.taskId !== taskId) return; // hộp đã đóng giữa chừng
    const ketQuaMoi = new Map<string, KetQuaKhop>();
    if (!kq.daHuy) {
      for (const h of canTim) {
        let r = khopMot(h.file, kq.ungVien);
        const can = canDoThoiLuong(h.file, r);
        if (can.length > 0) r = khopMot(h.file, kq.ungVien, await doThoiLuong(can, kq.ungVien));
        ketQuaMoi.set(h.file.duong, r);
      }
    }
    if (useNoiLai.getState().dangQuet?.taskId !== taskId) return;
    useNoiLai.setState((st) => ({
      dangQuet: null,
      lanQuetCuoi: { thuMuc, soMuc: kq.soMuc, chamTran: kq.chamTran, daHuy: kq.daHuy, soThuMucLoi: kq.soThuMucLoi },
      hang: st.hang.map((h) => {
        const r = ketQuaMoi.get(h.file.duong);
        if (!r || giaiXong(h)) return h;
        if (h.ketQua && BAC[r.lyDo] < BAC[h.ketQua.lyDo]) return h;
        return { ...h, ketQua: r, chon: undefined };
      }),
    }));
  } catch (error) {
    if (useNoiLai.getState().dangQuet?.taskId !== taskId) return;
    useNoiLai.setState({ dangQuet: null, loi: error instanceof Error ? error.message : String(error) });
  }
}

/** «Dừng» — Rust trả kết quả dở với `daHuy`, `timTrongThuMuc` tự hạ cờ quét. */
export function dungQuet(): void {
  const dang = useNoiLai.getState().dangQuet;
  if (dang) void cancelNativeTask(dang.taskId).catch(() => undefined);
}

/** Người dựng chọn một ứng viên cho dòng mơ hồ (`''` = bỏ chọn). */
export function chonUngVien(duongCu: string, chon: string): void {
  useNoiLai.setState((st) => ({
    hang: st.hang.map((h) => (h.file.duong === duongCu ? { ...h, chon: chon || undefined } : h)),
  }));
}

/** «Nối N file» — trả bảng đường mới cho `moiNoiLaiNeuThieu`. */
export function apNoiLai(): void {
  if (!traLoi || useNoiLai.getState().dangQuet) return;
  ketThuc(bangNoiLai(useNoiLai.getState().hang));
}

/** «Bỏ qua» / × / Escape — mở dự án với đường cũ, đúng hành vi trước HM-FC-04. */
export function boQuaNoiLai(): void {
  if (traLoi) ketThuc(new Map());
}
