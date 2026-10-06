/**
 * MẪU DỰNG CÓ Ô (HM-AI-25 + HM-FC-26) — phần BẨN: thư viện trên đĩa, hộp chọn, probe, clip ảnh,
 * áp lên store. Luật và phép lấp ở `core/mauDung.ts` (thuần, gate `check:cut:mau` gọi thẳng).
 *
 * BA QUYẾT ĐỊNH:
 *  1. THƯ VIỆN = MỘT FILE `<appData>/mau-dung/thu-vien-mau.json` (Application Support, NGOÀI gói `.app`
 *     — bản cài mới không đè nó). Ghi/đọc bằng hai lệnh Rust ĐÃ CÓ (`save_text_file` nhánh `directory`
 *     ghi nguyên tử · `doc_file_phien` ba trạng thái), cùng khuôn `lib/sessionPersist.ts` — không lệnh
 *     IPC mới, không liệt kê thư mục. Đọc KHÔNG nổi thì KHÔNG ghi đè: một thư viện hỏng không được biến
 *     thành một thư viện trống chỉ vì Boss vừa bấm «Lưu làm mẫu».
 *  2. «TẠO TỪ MẪU» = MỞ MỘT DỰ ÁN MỚI. Tài liệu lấp xong đi qua `applyProjectDocument` — đúng cửa của nút
 *     MỞ DỰ ÁN (clearAll, nguồn trước clip, probe từng nguồn, báo nguồn mất). Không có nửa dự án nào
 *     nằm trong store với ô rỗng, nên «xuất khi còn ô trống» không tồn tại để phải chặn ở hộp RENDER:
 *     hộp «Tạo từ mẫu» chặn trước (nút mờ + lý do). Ngăn xếp hoàn tác bắt đầu trống như mọi lần mở
 *     dự án; mẫu thì không bao giờ bị sửa — quay lại mẫu là mở hộp lần nữa.
 *  3. ẢNH VÀO Ô đi qua HM-AI-05 (`taoClipAnh`) với ĐÚNG khung của tư liệu mẫu và đúng độ dài ô cần
 *     (tròn lên một khung) — ảnh không bao giờ «ngắn hơn ô».
 */
import type { SourceRef } from '../engine';
import { droppedSourceRefFromPath, engine, isDesktop, pickMedia, pickProjectFile, readTextFile } from '../engine';
import { argvChepTaiNguyen } from '../engine/chepTaiNguyen';
import { captionLines, hopRongKhiBat } from '../components/overlayStage';
import { useStore } from '../store/useStore';
import { applyProjectDocument } from './projectFile';
import { buildProjectDocument, parseProjectDocument, type FastCutProject } from './projectSchema';
import { isBatchRunning } from './mediaExportService';
import { taoClipAnh } from './anhThanhClip';
import { newId } from '../core/id';
import { khoMacDinh, khungClipAnh, laDuongAnh, type KhungClipAnh } from '../core/clipAnh';
import type { KieuNen } from '../engine/nenMo';
import {
  cacOCuaMau,
  danhDauMau,
  docGoiMau,
  docThuVienMau,
  doiDuongTaiNguyen,
  dongGoiMau,
  DUOI_GOI_MAU,
  lapMau,
  taiNguyenCuaMau,
  tenMauKhongTrung,
  tenTepAnToan,
  THU_VIEN_MAU_RONG,
  themMau,
  vuaChuDaThay,
  xoaMau,
  type ChonO,
  type DienMau,
  type MucMau,
  type OCuaMau,
  type ThuVienMau,
} from '../core/mauDung';

export const TEN_FILE_THU_VIEN = 'thu-vien-mau.json';

/** Thư viện mẫu cần đường dẫn thật + thư mục dữ liệu app — chỉ bản cài có. */
export function coThuVienMau(): boolean {
  return isDesktop;
}

let thuMucPromise: Promise<string> | null = null;
async function thuMucMau(): Promise<string> {
  if (!thuMucPromise) {
    thuMucPromise = (async () => {
      const { appDataDir, join } = await import(/* @vite-ignore */ '@tauri-apps/api/path');
      return join(await appDataDir(), 'mau-dung');
    })();
  }
  return thuMucPromise;
}

/* Lời gọi IPC viết TÊN LỆNH NGUYÊN VĂN tại chỗ gọi (không qua một hàm bọc nhận tên biến) — để
   `check:cut:ipc` đọc được và đối chiếu tên tham số với chữ ký Rust. */
async function tauriCore() {
  return import(/* @vite-ignore */ '@tauri-apps/api/core');
}

function cauLoi(e: unknown): string {
  return String((e as { message?: string })?.message ?? e);
}

/**
 * Đọc thư viện — `loi` khác null nghĩa là file CÓ mà đọc không nổi (hay không phải thư viện): người gọi
 * phải nói ra và KHÔNG được ghi đè.
 */
export async function docThuVien(): Promise<{ tv: ThuVienMau; loi: string | null }> {
  if (!coThuVienMau()) return { tv: THU_VIEN_MAU_RONG, loi: null };
  let text: string | null;
  try {
    const { join } = await import(/* @vite-ignore */ '@tauri-apps/api/path');
    const { invoke } = await tauriCore();
    text = await invoke<string | null>('doc_file_phien', { path: await join(await thuMucMau(), TEN_FILE_THU_VIEN) });
  } catch (e) {
    return { tv: THU_VIEN_MAU_RONG, loi: cauLoi(e) };
  }
  if (!text || !text.trim()) return { tv: THU_VIEN_MAU_RONG, loi: null };
  try {
    return { tv: docThuVienMau(text), loi: null };
  } catch (e) {
    return { tv: THU_VIEN_MAU_RONG, loi: cauLoi(e) };
  }
}

async function ghiThuVien(tv: ThuVienMau): Promise<void> {
  const { invoke } = await tauriCore();
  await invoke<string | null>('save_text_file', {
    fileName: TEN_FILE_THU_VIEN,
    contents: JSON.stringify(tv),
    directory: await thuMucMau(),
  });
}

/** Tài liệu dự án của một mục — `null` khi mục ấy không đọc nổi (bản app sau đổi schema…). */
export function docMau(muc: MucMau): FastCutProject | null {
  try {
    return parseProjectDocument(muc.duAn);
  } catch {
    return null;
  }
}

/** Kết quả của hai việc ghi — lỗi là KHOÁ i18n tiếng Anh + tham số, người gọi dịch lúc hiện. */
export type KetQuaMau = { ok: true; tv: ThuVienMau } | { ok: false; loi: string; params?: Record<string, string> };

/** Dự án đang mở → mẫu (ô trên các nguồn đã chọn) → thư viện. Trùng tên = ghi đè mẫu ấy. */
export async function luuMauTuDuAn(ten: string, cacO: readonly ChonO[]): Promise<KetQuaMau> {
  const docTv = await docThuVien();
  if (docTv.loi) return { ok: false, loi: 'The template library could not be read, so nothing was written: {error}', params: { error: docTv.loi } };
  const mau = danhDauMau(buildProjectDocument(useStore.getState()), cacO);
  const tv = themMau(docTv.tv, { id: newId('mau'), ten: ten.trim(), luuLuc: new Date().toISOString(), duAn: JSON.stringify(mau) });
  try {
    await ghiThuVien(tv);
  } catch (e) {
    return { ok: false, loi: 'Could not save the template: {error}', params: { error: cauLoi(e) } };
  }
  return { ok: true, tv };
}

export async function xoaMauKhoiThuVien(id: string): Promise<KetQuaMau> {
  const docTv = await docThuVien();
  if (docTv.loi) return { ok: false, loi: 'The template library could not be read, so nothing was written: {error}', params: { error: docTv.loi } };
  const tv = xoaMau(docTv.tv, id);
  try {
    await ghiThuVien(tv);
  } catch (e) {
    return { ok: false, loi: 'Could not save the template: {error}', params: { error: cauLoi(e) } };
  }
  return { ok: true, tv };
}

/* ================================================================================================
 * CHỌN + ĐO TƯ LIỆU
 * ============================================================================================== */

/** Một file vừa chọn cho một ô: video (đã probe) hoặc ảnh (sẽ dựng thành clip lúc bấm Tạo). */
export interface TuLieu {
  ref: SourceRef;
  laAnh: boolean;
  /** Video: độ dài probe (null = không đọc được). Ảnh: null — clip dựng đúng độ dài ô cần. */
  doDai: number | null;
}

/** Hộp chọn nguồn SẴN CÓ (video + ảnh, chọn nhiều) — `pick_sources`, cùng bộ lọc với nút MỞ VIDEO. */
export async function chonTuLieu(): Promise<SourceRef[]> {
  return engine.pickSources();
}

export async function doTuLieu(ref: SourceRef): Promise<TuLieu> {
  if (laDuongAnh(ref.path)) return { ref, laAnh: true, doDai: null };
  const probe = await engine.probe(ref).catch(() => null);
  return { ref, laAnh: false, doDai: probe?.video && probe.durationSec > 0 ? probe.durationSec : null };
}

/** Bài nhạc thay cho một dải nhạc nền — hộp chọn nhạc sẵn có (`pick_media` kiểu audio) + probe độ dài. */
export async function chonBaiNhac(): Promise<{ ref: SourceRef; doDai: number | null } | null> {
  const m = await pickMedia('audio');
  if (!m) return null;
  const ref: SourceRef = { path: m.path, name: m.name, sizeBytes: m.sizeBytes };
  const probe = await engine.probe(ref).catch(() => null);
  return { ref, doDai: probe && probe.durationSec > 0 ? probe.durationSec : null };
}

/**
 * Tài nguyên thiết kế của mẫu KHÔNG còn ở chỗ cũ (logo, nhạc nền, intro bị dời/xoá). Hỏi Rust đúng câu
 * «đây còn là một file không» (`source_ref_for_path`, cửa của cú thả) — tuần tự, vài file mỗi mẫu. Bản web
 * không có đường dẫn thật để hỏi ⇒ rỗng (không báo động giả).
 */
export async function taiNguyenMatCuaMau(mau: FastCutProject): Promise<ReturnType<typeof taiNguyenCuaMau>> {
  if (!isDesktop) return [];
  const mat: ReturnType<typeof taiNguyenCuaMau> = [];
  for (const tn of taiNguyenCuaMau(mau)) {
    if (!(await droppedSourceRefFromPath(tn.duong))) mat.push(tn);
  }
  return mat;
}

/** Khung clip ảnh cho một ô: khổ tư liệu mẫu nếu mẫu đã ghi, không thì theo khung xem trước của mẫu. */
export function khungChoO(o: OCuaMau, mau: Pick<FastCutProject, 'previewFraming'>): KhungClipAnh {
  if (o.khung) return { width: o.khung.width, height: o.khung.height, fps: Math.min(60, o.khung.fps) };
  return khungClipAnh(khoMacDinh(mau.previewFraming, false), null);
}

/** Độ dài clip ảnh cho một ô: đủ đoạn ô cần, tròn LÊN thêm một khung (không bao giờ hụt vì làm tròn). */
export function giayClipAnhChoO(o: OCuaMau, fps: number): number {
  const khung = Math.ceil(o.doDaiCan * fps - 1e-6) + 1;
  return Math.max(1, khung / fps);
}

/* ================================================================================================
 * TẠO DỰ ÁN TỪ MẪU
 * ============================================================================================== */

export type KetQuaTao =
  | { ok: true; outcome: Awaited<ReturnType<typeof applyProjectDocument>>; boDaiTieng: number; giuCuoi: number; vuaChu: number; soO: number }
  | { ok: false; loi: string; params?: Record<string, string> };

/**
 * Dựng clip cho các ô lấp bằng ẢNH, lấp mẫu, rồi MỞ tài liệu ra như một dự án. `dien.o[id]` của ô ảnh
 * mang ĐƯỜNG ẢNH GỐC + `laClipAnh: true` + `doDai` = độ dài clip sẽ dựng; hàm này đổi nó sang MP4 thật.
 */
export async function taoDuAnTuMau(
  mau: FastCutProject,
  dien: DienMau,
  tuyChon: { nen: KieuNen; onTienDo?: (thu: number, tong: number, ten: string) => void; taskIdRef?: { current: string | null }; huy?: () => boolean },
): Promise<KetQuaTao> {
  if (isBatchRunning()) {
    return { ok: false, loi: 'A render batch is still writing clips - stop it or let it finish before opening a project.' };
  }
  const cacO = cacOCuaMau(mau);
  const oAnh = cacO.filter((o) => dien.o[o.nguonId]?.laClipAnh);
  const o: Record<string, DienMau['o'][string]> = { ...dien.o };
  for (let i = 0; i < oAnh.length; i++) {
    if (tuyChon.huy?.()) return { ok: false, loi: 'Cancelled' };
    const x = oAnh[i];
    const d = dien.o[x.nguonId]!;
    tuyChon.onTienDo?.(i + 1, oAnh.length, d.ten);
    const khung = khungChoO(x, mau);
    const giay = giayClipAnhChoO(x, khung.fps);
    const taskId = `mau-anh-${Date.now()}-${i}`;
    if (tuyChon.taskIdRef) tuyChon.taskIdRef.current = taskId;
    const kq = await taoClipAnh({ anh: d.duong, khung, giay, nen: tuyChon.nen, taskId });
    if (tuyChon.taskIdRef) tuyChon.taskIdRef.current = null;
    if (!kq.ok) return { ok: false, loi: kq.loi, params: kq.params };
    o[x.nguonId] = { duong: kq.duong, ten: kq.duong.split(/[\\/]/).pop() ?? kq.duong, sizeBytes: 0, doDai: giay, laClipAnh: true };
  }
  const { doc: docLap, boDaiTieng, giuCuoi } = lapMau(mau, { ...dien, o });
  /* Chữ khách dài hơn chữ mẫu ⇒ hộp chữ HM-FC-19 (xuống dòng + tự co), đo bằng CÙNG cây thước của khung
     xem/tấm PNG (`hopRongKhiBat` = dòng dài nhất ở cỡ đỉnh). */
  const { doc, lop } = vuaChuDaThay(mau, docLap, (ov) => ({ rong: hopRongKhiBat(ov), soDong: captionLines(ov.text).length }));
  const outcome = await applyProjectDocument(doc);
  useStore.setState({ historyLabel: 'Create from template' });
  return { ok: true, outcome, boDaiTieng: boDaiTieng.length, giuCuoi: giuCuoi.length, vuaChu: lop.length, soO: cacO.length };
}

/* ================================================================================================
 * GÓI MẪU — XUẤT RA THƯ MỤC / NHẬP VÀO THƯ VIỆN (lát 2; luật ở `core/mauDung.ts` mục «GÓI MẪU»)
 * ============================================================================================== */

/** Chép một tài nguyên qua cửa `run_cut` sẵn có — Rust tự tạo thư mục cha của đích. */
async function chepTaiNguyen(tu: string, toi: string, taskId: string): Promise<void> {
  const { invoke } = await tauriCore();
  await invoke<number>('run_cut', { taskId, args: argvChepTaiNguyen(tu, toi) });
}

export type KetQuaGoi =
  | { ok: true; duong: string; soTep: number }
  | { ok: false; loi: string; params?: Record<string, string> };

/**
 * Xuất một mẫu thành THƯ MỤC GÓI `<thư mục chọn>/<tên mẫu>/`: chép tài nguyên vào `tai-nguyen/` TRƯỚC,
 * ghi `<tên>.mau-dung.json` SAU CÙNG — gói thiếu file thì không có tài liệu gói nào trỏ vào nó.
 * Tài nguyên đã mất ở máy này ⇒ từ chối và kể tên (gói ra sẽ hỏng ở máy kia).
 *
 * `thuMucDaChon` vắng = mở hộp chọn thư mục (nút trong hộp Mẫu dựng). Có = thư mục ấy, không hộp — cửa của
 * kịch bản tự kiểm `?kichban=maugoi` (bản cài không lái được hộp thoại hệ điều hành); mọi thao tác file
 * sau đó là CÙNG một đường.
 */
export async function xuatMauRaThuMuc(muc: MucMau, thuMucDaChon?: string): Promise<KetQuaGoi> {
  if (!coThuVienMau()) return { ok: false, loi: 'Templates need the desktop app.' };
  const mau = docMau(muc);
  if (!mau) return { ok: false, loi: 'This template could not be read by this version of the app.' };
  const mat = await taiNguyenMatCuaMau(mau);
  if (mat.length > 0) {
    return { ok: false, loi: 'Cannot export: {n} file(s) of this template are missing: {files}',
      params: { n: String(mat.length), files: mat.map((x) => x.duong.split(/[\\/]/).pop()).join(', ') } };
  }
  const thuMuc = thuMucDaChon ?? (await engine.pickOutputDir());
  if (!thuMuc) return { ok: false, loi: 'Cancelled' };
  const { join } = await import(/* @vite-ignore */ '@tauri-apps/api/path');
  const ten = tenTepAnToan(muc.ten);
  const goiDir = await join(thuMuc, ten);
  const { goi, chep } = dongGoiMau(mau, muc.ten, muc.luuLuc);
  for (let i = 0; i < chep.length; i++) {
    const c = chep[i];
    try {
      await chepTaiNguyen(c.tu, await join(goiDir, c.toi), `mau-xuat-${Date.now()}-${i}`);
    } catch (e) {
      return { ok: false, loi: 'Could not copy {file}: {error}', params: { file: c.tu.split(/[\\/]/).pop() ?? c.tu, error: cauLoi(e) } };
    }
  }
  try {
    const { invoke } = await tauriCore();
    await invoke<string | null>('save_text_file', {
      fileName: `${ten}${DUOI_GOI_MAU}`,
      contents: JSON.stringify(goi, null, 2),
      directory: goiDir,
    });
  } catch (e) {
    return { ok: false, loi: 'Could not save the template: {error}', params: { error: cauLoi(e) } };
  }
  return { ok: true, duong: goiDir, soTep: chep.length };
}

/**
 * Nhập một gói: đọc `<tên>.mau-dung.json`, kiểm đủ file trong gói, CHÉP từng file vào
 * `<appData>/mau-dung/tai-nguyen/<id mẫu>/`, đổi đường về đó, thêm vào thư viện dưới tên KHÔNG trùng.
 * Mọi lỗi trước bước ghi thư viện ⇒ thư viện không đổi.
 *
 * `duongGoi` vắng = hộp chọn file; có = file gói ấy (cùng lẽ `xuatMauRaThuMuc`).
 */
export async function nhapMauTuGoi(
  duongGoi?: string,
): Promise<(KetQuaGoi & { ok: false }) | { ok: true; tv: ThuVienMau; ten: string; soTep: number; id: string }> {
  if (!coThuVienMau()) return { ok: false, loi: 'Templates need the desktop app.' };
  const chon = duongGoi ? { path: duongGoi, name: duongGoi.split(/[\\/]/).pop() ?? duongGoi } : await pickProjectFile();
  if (!chon) return { ok: false, loi: 'Cancelled' };
  let goi: ReturnType<typeof docGoiMau>;
  let mau: FastCutProject;
  try {
    goi = docGoiMau(await readTextFile(chon.path));
  } catch (e) {
    return cauLoi(e) === 'newer template package'
      ? { ok: false, loi: 'This template package was made by a newer version of the app.' }
      : { ok: false, loi: '{file} is not a template package exported by this app.', params: { file: chon.name } };
  }
  try {
    mau = parseProjectDocument(goi.duAn);
  } catch {
    return { ok: false, loi: 'This template could not be read by this version of the app.' };
  }
  const { join, dirname } = await import(/* @vite-ignore */ '@tauri-apps/api/path');
  const goiDir = await dirname(chon.path);
  const nguonTep: string[] = [];
  const thieu: string[] = [];
  for (const tep of goi.taiNguyen) {
    const tu = await join(goiDir, tep.duong);
    nguonTep.push(tu);
    if (!(await droppedSourceRefFromPath(tu))) thieu.push(tep.duong.split('/').pop() ?? tep.duong);
  }
  if (thieu.length > 0) {
    return { ok: false, loi: 'This template package is missing {n} file(s): {files}', params: { n: String(thieu.length), files: thieu.join(', ') } };
  }
  const docTv = await docThuVien();
  if (docTv.loi) return { ok: false, loi: 'The template library could not be read, so nothing was written: {error}', params: { error: docTv.loi } };
  const id = newId('mau');
  const dichGoc = await join(await thuMucMau(), 'tai-nguyen', id);
  const bang = new Map<string, string>();
  for (let i = 0; i < goi.taiNguyen.length; i++) {
    const tep = goi.taiNguyen[i];
    const toi = await join(dichGoc, tep.duong.split('/').pop() ?? `tep-${i}`);
    try {
      await chepTaiNguyen(nguonTep[i], toi, `mau-nhap-${Date.now()}-${i}`);
    } catch (e) {
      return { ok: false, loi: 'Could not copy {file}: {error}', params: { file: tep.duong.split('/').pop() ?? tep.duong, error: cauLoi(e) } };
    }
    bang.set(tep.duong, toi);
  }
  const ten = tenMauKhongTrung(docTv.tv, goi.ten);
  const tv = themMau(docTv.tv, {
    id,
    ten,
    luuLuc: goi.luuLuc || new Date().toISOString(),
    duAn: JSON.stringify(doiDuongTaiNguyen(mau, bang)),
  });
  try {
    await ghiThuVien(tv);
  } catch (e) {
    return { ok: false, loi: 'Could not save the template: {error}', params: { error: cauLoi(e) } };
  }
  return { ok: true, tv, ten, soTep: goi.taiNguyen.length, id };
}
