/**
 * ═════════════════════════════════════════════════════════════════════════════════════════════
 * NỐI LẠI NGUỒN MẤT THEO THƯ MỤC — LUẬT KHỚP (HM-FC-04)
 * ═════════════════════════════════════════════════════════════════════════════════════════════
 *
 * Mở một `.fastcut.json` mà ổ ngoài đã đổi tên / dự án chép sang máy khác: mọi đường dẫn trong
 * file trỏ vào hư không. Người dựng chọn MỘT thư mục; Rust (`noilai.rs`) đi bộ thư mục ấy và trả
 * mọi file có TÊN trùng một file đang thiếu, kèm dung lượng. File này quyết «file nào là file nào».
 * Thuần — không store, không IPC — nên gate node (`check:cut:relink`) gọi đúng bản thật.
 *
 * ═══ LUẬT KHỚP, THEO THỨ TỰ ══════════════════════════════════════════════════════════════════
 *   1. TÊN (không phân biệt hoa/thường, cả hai dạng Unicode NFC/NFD) — điều kiện CẦN.
 *   2. DUNG LƯỢNG — điều kiện BẮT BUỘC khi dự án biết nó (nguồn chính: `ProjectSource.sizeBytes`).
 *      Hai máy quay cùng đặt `C0001.MP4`; tên thôi là nối nhầm máy IM LẶNG. Cùng tên mà không file
 *      nào đúng dung lượng ⇒ «khác dung lượng», KHÔNG nối (file đã bị sửa/cắt, không phải nó).
 *   3. THỜI LƯỢNG — gỡ hoà khi còn > 1 ứng viên và dự án có số đo (dải nhạc: `sourceDurationSec`).
 *      Chỉ HẸP lại, không bao giờ loại hết: số đo lệch mọi ứng viên thì giữ nguyên tập để HỎI.
 *   4. Còn > 1 ⇒ HỎI người dùng. Máy không bao giờ tự chọn giữa hai file cùng đủ điều kiện.
 * File không mang dung lượng (ảnh/logo/B-roll/nhạc: `OverlayItem`/`MusicTrack` không lưu cỡ) mà
 * tên chỉ trúng MỘT file ⇒ nối, gắn nhãn «theo tên» để hộp thoại nói rõ mức chắc chắn.
 *
 * Tham khảo Concat (AGPL-3.0) `src/crates/concat/src/panes/relink.rs:54-140` — học ý, viết lại:
 * bản ấy khớp CHỈ theo tên, «first-match-wins». Điều kiện dung lượng/thời lượng và luật «hỏi chứ
 * không đoán» là của SKY.
 *
 * ═══ CON DẤU CLIP (quyết định 18: chấp nhận render lại, báo rõ số clip) ══════════════════════
 * Con dấu KHÔNG băm đường nguồn chính (`sourceId: 'dinh-danh'` trong `core/fingerprint.ts`) nhưng
 * digest add-in CÓ băm `sourcePath` của lớp phủ/nhạc (`addInCoverage.ts`). Nối lại một logo/nhạc
 * vì thế đổi con dấu của mọi clip mang nó. `demClipDungFile` đếm bằng CHÍNH `addInsDigestOf` (xem
 * ở đó) — không một bảng «lớp nào giao clip nào» thứ hai. Đọc mã 24/09: `cutFingerprints` không
 * được lưu vào dự án (mở = `{}`), nên nối lại LÚC MỞ không thêm clip nào phải render so với không
 * nối; con số là «clip dùng các file này», để người dựng biết clip nào đổi đầu vào.
 */

import type { FastCutProject } from '../services/projectSchema';
import { isWebSentinel } from '../services/projectSchema';
import type { MusicTrack, OverlayItem, VideoSegment } from '../types';
import { addInsDigestOf, attachedAddInIds } from './addInCoverage';
import { lopPhuHienThi, nhacNgheDuoc } from './track';

/** Vai của một file trong dự án — thứ tự là thứ tự ưu tiên khi một đường mang nhiều vai. */
export type VaiFile = 'nguon' | 'broll' | 'anh' | 'nhac';
const THU_TU_VAI: readonly VaiFile[] = ['nguon', 'broll', 'anh', 'nhac'];

/** Một file dự án trỏ tới, gom theo ĐƯỜNG (một logo dùng ở ba lớp là MỘT file cần nối). */
export interface FileDuAn {
  /** Đường cũ, đúng như trong file dự án — khoá của mọi bảng dưới đây. */
  duong: string;
  /** Tên file (phần sau dấu `/` hay `\` cuối). */
  ten: string;
  vai: VaiFile;
  /** Dung lượng dự án đã ghi — chỉ nguồn chính có. Vắng = không dùng điều kiện 2. */
  sizeBytes?: number;
  /** Thời lượng dự án đã đo (giây) — dải nhạc có. Vắng = không dùng điều kiện 3. */
  thoiLuongSec?: number;
}

/** Một file Rust nhặt được: tên đã gửi mà nó trúng, đường thật, dung lượng thật. */
export interface UngVienTho {
  ten: string;
  duong: string;
  sizeBytes: number;
}

export type LyDoKhop = 'khop' | 'mo-ho' | 'khac-dung-luong' | 'khong-thay';
/** Khớp nhờ điều kiện nào — hộp thoại nói ra, để «theo tên» không trông chắc như «theo dung lượng». */
export type KhopTheo = 'dung-luong' | 'thoi-luong' | 'ten' | 'nguoi-chon';

export interface KetQuaKhop {
  lyDo: LyDoKhop;
  /** Đường mới — chỉ khi `lyDo === 'khop'`. */
  duong?: string;
  theo?: KhopTheo;
  /** `mo-ho`: các đường còn đủ điều kiện, để người dùng chọn. `khac-dung-luong`: các file cùng tên. */
  ungVien: string[];
}

/** Dung sai so thời lượng. Số trong dự án do CHÍNH ffprobe đo cùng file ⇒ lệch 0; 0,1 s chừa làm tròn. */
export const DUNG_SAI_THOI_LUONG_SEC = 0.1;
/** Trần số ứng viên được ffprobe để gỡ hoà một file — mỗi lần probe có thể tới 20 s trên ổ mạng. */
export const TRAN_DO_THOI_LUONG = 8;

export function tenCuaDuong(duong: string): string {
  const cat = Math.max(duong.lastIndexOf('/'), duong.lastIndexOf('\\'));
  return cat >= 0 ? duong.slice(cat + 1) : duong;
}

/**
 * Các cách viết của MỘT tên mà Rust phải nhận: nguyên văn + NFC + NFD. Ổ HFS+ cũ lưu tên tiếng Việt
 * dạng tách dấu (NFD), JSON của dự án thường là dạng dựng sẵn (NFC); std của Rust không chuẩn hoá
 * được nên phía này gửi SẴN cả hai. Hoa/thường thì Rust tự bỏ qua.
 */
export function bienTheTen(ten: string): string[] {
  return [...new Set([ten, ten.normalize('NFC'), ten.normalize('NFD')])];
}

/**
 * Mọi file THẬT mà dự án trỏ tới: nguồn chính, ảnh/logo/B-roll (lớp phủ có `sourcePath`), nhạc.
 * Bỏ đường `web:` (bản web không có đường đĩa) và chữ/lớp hiệu chỉnh (không mang file).
 * Thứ tự: nguồn trước, rồi theo thứ tự xuất hiện — hộp thoại liệt kê đúng thứ tự này.
 */
export function lietKeFileDuAn(doc: Pick<FastCutProject, 'sources' | 'overlays' | 'musicTracks'>): FileDuAn[] {
  const theoDuong = new Map<string, FileDuAn>();
  const them = (duong: string | undefined, vai: VaiFile, bo?: Partial<FileDuAn>): void => {
    if (!duong || isWebSentinel(duong)) return;
    const cu = theoDuong.get(duong);
    if (!cu) {
      theoDuong.set(duong, { duong, ten: tenCuaDuong(duong), vai, ...bo });
      return;
    }
    if (THU_TU_VAI.indexOf(vai) < THU_TU_VAI.indexOf(cu.vai)) cu.vai = vai;
    if (cu.sizeBytes === undefined && bo?.sizeBytes !== undefined) cu.sizeBytes = bo.sizeBytes;
    if (cu.thoiLuongSec === undefined && bo?.thoiLuongSec !== undefined) cu.thoiLuongSec = bo.thoiLuongSec;
  };
  for (const s of doc.sources) {
    them(s.path, 'nguon', s.sizeBytes > 0 ? { sizeBytes: s.sizeBytes } : undefined);
  }
  for (const ov of doc.overlays) {
    if (ov.type === 'image') them(ov.sourcePath, 'anh');
    else if (ov.type === 'video') them(ov.sourcePath, 'broll');
  }
  for (const m of doc.musicTracks) {
    const d = m.sourceDurationSec;
    them(m.sourcePath, 'nhac', d !== undefined && Number.isFinite(d) && d > 0 ? { thoiLuongSec: d } : undefined);
  }
  return [...theoDuong.values()];
}

/**
 * Quyết định cho MỘT file. `thoiLuong` = đường → số giây ffprobe đo được (null = đo hỏng); vắng thì
 * điều kiện 3 không chạy — người gọi đo những gì `result.ungVien` liệt kê rồi gọi lại (xem
 * `canDoThoiLuong`).
 */
export function khopMot(
  file: FileDuAn,
  ungVien: readonly UngVienTho[],
  thoiLuong?: ReadonlyMap<string, number | null>,
): KetQuaKhop {
  const ten = new Set(bienTheTen(file.ten));
  // Một file có thể trúng nhiều biến thể tên (NFC và NFD trùng nhau với tên ASCII) — gộp theo đường.
  const theoDuong = new Map<string, UngVienTho>();
  for (const u of ungVien) if (ten.has(u.ten) && !theoDuong.has(u.duong)) theoDuong.set(u.duong, u);
  let tap = [...theoDuong.values()].sort((a, b) => a.duong.localeCompare(b.duong));
  if (tap.length === 0) return { lyDo: 'khong-thay', ungVien: [] };

  let theo: KhopTheo = 'ten';
  if (file.sizeBytes !== undefined) {
    const dungCo = tap.filter((u) => u.sizeBytes === file.sizeBytes);
    if (dungCo.length === 0) return { lyDo: 'khac-dung-luong', ungVien: tap.map((u) => u.duong) };
    tap = dungCo;
    theo = 'dung-luong';
  }
  if (tap.length === 1) return { lyDo: 'khop', duong: tap[0].duong, theo, ungVien: [] };

  if (file.thoiLuongSec !== undefined && thoiLuong) {
    const muc = file.thoiLuongSec;
    const dungThoiLuong = tap.filter((u) => {
      const d = thoiLuong.get(u.duong);
      return d !== undefined && d !== null && Math.abs(d - muc) <= DUNG_SAI_THOI_LUONG_SEC;
    });
    if (dungThoiLuong.length === 1) return { lyDo: 'khop', duong: dungThoiLuong[0].duong, theo: 'thoi-luong', ungVien: [] };
    if (dungThoiLuong.length > 1) tap = dungThoiLuong;
  }
  return { lyDo: 'mo-ho', ungVien: tap.map((u) => u.duong) };
}

/** Những đường cần ffprobe để gỡ hoà `ketQua` — rỗng khi điều kiện 3 không áp được. */
export function canDoThoiLuong(file: FileDuAn, ketQua: KetQuaKhop): string[] {
  if (ketQua.lyDo !== 'mo-ho' || file.thoiLuongSec === undefined) return [];
  return ketQua.ungVien.slice(0, TRAN_DO_THOI_LUONG);
}

/**
 * Dự án với các đường đã nối lại — MỘT phép cho cả ba họ (nguồn · lớp phủ · nhạc). Chỉ đổi ĐƯỜNG:
 * tên nguồn, `text` của lớp ảnh (nhãn tên file, có trong con dấu) và mọi trường khác giữ y nguyên,
 * nên dự án không nối gì (map rỗng) trả về CHÍNH object cũ.
 */
export function apDuongMoi<T extends Pick<FastCutProject, 'sources' | 'overlays' | 'musicTracks'>>(
  doc: T,
  moi: ReadonlyMap<string, string>,
): T {
  if (moi.size === 0) return doc;
  const doi = (p: string | undefined): string | undefined => (p !== undefined && moi.has(p) ? moi.get(p) : p);
  return {
    ...doc,
    sources: doc.sources.map((s) => (moi.has(s.path) ? { ...s, path: moi.get(s.path) as string } : s)),
    overlays: doc.overlays.map((ov) => (ov.sourcePath !== undefined && moi.has(ov.sourcePath) ? { ...ov, sourcePath: doi(ov.sourcePath) } : ov)),
    musicTracks: doc.musicTracks.map((m) => (m.sourcePath !== undefined && moi.has(m.sourcePath) ? { ...m, sourcePath: doi(m.sourcePath) } : m)),
  };
}

/** Dấu thay đường trong phép đếm — không ký tự nào của nó bị `JSON.stringify` thoát. */
const dau = (i: number): string => `⟦noi-lai:${i}⟧`;
const DOC_DAU = /⟦noi-lai:(\d+)⟧/g;

/**
 * Số clip (sẽ xuất) dùng mỗi file trong `duongs`, và tổng không trùng.
 *
 * NGUỒN: clip trỏ vào nguồn ấy qua `sourceId` — cùng luật `sourceEntryOf` (`store/sources.ts`):
 * vắng / id lạ = nguồn đầu. LỚP PHỦ + NHẠC: KHÔNG tự tính «lớp nào giao clip nào» — thay đường của
 * từng file bằng một DẤU rồi chạy CHÍNH `addInsDigestOf` (hàm con dấu dùng): dấu nào có mặt trong
 * digest của clip thì con dấu clip ấy phụ thuộc file ấy. Đúng tới từng luật giao nhau, ẩn hàng,
 * câm hàng, lớp tắt — vì đó là cùng một hàm. Một lượt qua mọi clip, không phải một lượt mỗi file.
 */
export function demClipDungFile(
  doc: Pick<FastCutProject, 'sources' | 'segments' | 'overlays' | 'musicTracks' | 'tracks'>,
  duongs: Iterable<string>,
): { tong: number; theoFile: Map<string, number> } {
  const ds = [...new Set(duongs)];
  const chiSo = new Map(ds.map((d, i) => [d, i]));
  const theoFile = new Map(ds.map((d) => [d, 0]));
  if (ds.length === 0) return { tong: 0, theoFile };

  const danDau = <X extends { sourcePath?: string }>(x: X): X =>
    x.sourcePath !== undefined && chiSo.has(x.sourcePath) ? { ...x, sourcePath: dau(chiSo.get(x.sourcePath) as number) } : x;
  const lop: OverlayItem[] = lopPhuHienThi(doc.overlays, doc.tracks).map(danDau);
  const nhac: MusicTrack[] = nhacNgheDuoc(doc.musicTracks, doc.tracks).map(danDau);
  const ganVao = attachedAddInIds(doc.segments);
  const nguonDau = doc.sources[0];
  const nguonTheoId = new Map(doc.sources.map((s) => [s.id, s]));

  let tong = 0;
  for (const seg of doc.segments as readonly VideoSegment[]) {
    if (seg.isSource || !seg.isRetained) continue;
    const trung = new Set<number>();
    const nguon = seg.sourceId ? (nguonTheoId.get(seg.sourceId) ?? nguonDau) : nguonDau;
    if (nguon && chiSo.has(nguon.path)) trung.add(chiSo.get(nguon.path) as number);
    const { overlays, music } = addInsDigestOf(seg, ganVao, lop, nhac);
    for (const m of `${overlays}${music}`.matchAll(DOC_DAU)) trung.add(Number(m[1]));
    if (trung.size === 0) continue;
    tong += 1;
    for (const i of trung) theoFile.set(ds[i], (theoFile.get(ds[i]) ?? 0) + 1);
  }
  return { tong, theoFile };
}
