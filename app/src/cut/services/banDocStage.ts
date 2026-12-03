/**
 * BẢN DỌC BÁM MẶT — SÂN QUỸ ĐẠO LÚC XUẤT (HM-AI-22).
 *
 * Người thứ NĂM làm đúng việc «nửa thứ hai của `resolveClipAddIns`» (sau caption PNG, `.cube`, `.trf`,
 * `.ass`): thứ mắt lọc cần mà clip không mang sẵn thì dựng NGAY TRƯỚC `onPlan`, để hàng đợi người dựng
 * nhìn mang đúng các câu cảnh báo lô sắp dùng. Ở đây thứ ấy là QUỸ ĐẠO cửa sổ 9:16: engine lấy mẫu mặt
 * 5 khung/s trên đúng đoạn nguồn của clip (`POST /mat-quy-dao`), `dungQuyDaoDoc` (core/banDoc.ts) làm mượt
 * và rút gọn thành mốc, mốc vào `addIns.quyDaoDoc` — mắt `crop` (engine/banDoc.ts) đọc đúng mốc ấy.
 *
 * CHỈ khi lô chọn `banDoc: 'bamMat'` và nguồn NGANG theo probe (`banDocApDung`, cùng cửa với mắt lọc).
 * Mảnh nhóm gộp cũng nhận quỹ đạo riêng: mảnh đi `buildCutArgs` như clip rời (engine/nhomGop.ts).
 *
 * KHÔNG CÓ QUỸ ĐẠO THÌ VẪN RA FILE — cửa sổ đứng giữa khung — và NÓI RA CÂU ẤY: engine tắt/cũ ⇒ MỘT câu cho
 * cả lô (gọi lại cho từng clip chỉ lặp cùng một thất bại); lỗi riêng một clip ⇒ câu gọi tên clip, đi tiếp.
 * Im lặng ở đây là đúng cái bẫy «công tắc sáng lên, file ra khác lời hứa» mà các sân kia đã ghi.
 *
 * `layMau` là khe tiêm để gate đo đường đi không cần engine; mặc định là cầu thật `quyDaoMatQuaEngine`
 * (chỉ nạp client phân tích ảnh khi cần theo dõi khuôn mặt).
 */
import { banDocApDung, coMatTrongMau, dinhDanhBamMat, dungQuyDaoDoc, type MauMat } from '../core/banDoc';
import type { ProbeResult, RenderSettings } from '../core/types';
import type { ClipAddIns } from '../engine/types';
import { getLang, translate } from '../../lib/i18n';

/** Trạng thái thực của cửa sổ 9:16 sau khi dọn sân: bám mặt thật · chạy nhưng không thấy mặt · lỗi/thiếu engine rơi về giữa. */
export type TrangThaiBanDoc = 'bamDuoc' | 'khongThayMat' | 'roiVeGiua';

export type KetQuaLayMau =
  | { ok: true; width: number; height: number; mau: MauMat[]; dinhDanh?: string | null }
  | { ok: false; lyDo: 'khongGoiDuoc' | 'khongCoCo' | 'loi'; chiTiet?: string };

export type LayMauMat = (path: string, batDau: number, ketThuc: number) => Promise<KetQuaLayMau>;

const layMauThat: LayMauMat = async (path, batDau, ketThuc) => {
  const { quyDaoMatQuaEngine } = await import('../engine/imageAnalysis');
  return quyDaoMatQuaEngine(path, batDau, ketThuc);
};

/** Một đích nhận quỹ đạo: item rời hoặc một mảnh của item gộp (cùng hình dạng tối thiểu). */
interface DichQuyDao {
  start: number;
  end: number;
  addIns: ClipAddIns | null;
  inputPath?: string;
  probe?: ProbeResult | null;
}

/** Phần của `ExportPlan` hàm này đọc/ghi — khai hẹp để gate dựng plan tay được. */
export interface PlanChoBanDoc {
  items: Array<
    DichQuyDao & {
      tag: string;
      addInNotes: string[];
      pieces?: DichQuyDao[];
      dinhDanhBamMat?: string;
      banDocTrangThai?: TrangThaiBanDoc;
    }
  >;
  addInNotes: string[];
}

const CAU_KHONG_ENGINE =
  'Face tracking for the vertical version needs the engine, which is not running or is too old, so the 9:16 window stays at the centre of each horizontal clip.';
const CAU_LOI_CLIP = 'Faces could not be read in "{tag}", so its 9:16 window stays at the centre.';
const CAU_KHONG_THAY_MAT = 'No face was detected in "{tag}", so its 9:16 window stays at the centre.';

/**
 * Điền `addIns.quyDaoDoc` cho mọi clip/mảnh ngang của lô bám mặt. Trả số đích đã có quỹ đạo.
 * `duongChinh`/`probeChinh` = nguồn chính của lô (fallback của item/mảnh không mang nguồn riêng).
 *
 * R06 — mỗi item có ÍT NHẤT một đích ngang nhận `dinhDanhBamMat`: định danh bộ dò đã dựng file của nó
 * (`core/banDoc.ts`), hộp RENDER đóng đúng chuỗi ấy vào con dấu clip. MỘT đích rơi về giữa khung (engine
 * vắng/cũ, hay lỗi riêng clip) ⇒ cả item mang định danh RỖNG `dinhDanhBamMat(null)` — file nhóm gộp là một
 * file, hỏng một mảnh là file chưa bám mặt. Hai đích của một item ra hai định danh (engine thay bản giữa
 * lô) ⇒ cũng RỖNG: không có một bộ dò nào để kể. «Không thấy mặt» KHÔNG phải rơi-về-giữa — bộ dò đã chạy
 * xong và nói thế ⇒ định danh thật. Item không có đích ngang không nhận trường (cửa sổ không phụ thuộc bộ dò).
 */
export async function stagePlanBanDoc(
  plan: PlanChoBanDoc,
  settings: Pick<RenderSettings, 'banDoc'>,
  duongChinh: string,
  probeChinh: ProbeResult | null | undefined,
  layMau: LayMauMat = layMauThat,
  signal?: AbortSignal,
): Promise<number> {
  if (settings.banDoc !== 'bamMat') return 0;
  let daCo = 0;
  let engineVang = false;
  const noteLo = new Set<string>();

  for (const item of plan.items) {
    const dich: DichQuyDao[] = item.pieces?.length ? item.pieces : [item];
    let coDichNgang = false;
    let roiVeGiua = false;
    let coMat = false;
    const boDo = new Set<string>();
    for (const d of dich) {
      if (signal?.aborted) return daCo;
      const probe = d.probe !== undefined ? d.probe : item.probe !== undefined ? item.probe : probeChinh;
      const w = probe?.video?.width;
      const h = probe?.video?.height;
      if (!banDocApDung('bamMat', w, h)) continue;
      coDichNgang = true;
      if (engineVang) {
        roiVeGiua = true;
        noteLo.add(translate(getLang(), CAU_KHONG_ENGINE));
        continue;
      }
      const duong = d.inputPath ?? item.inputPath ?? duongChinh;
      const kq = await layMau(duong, d.start, d.end);
      if (!kq.ok) {
        roiVeGiua = true;
        if (kq.lyDo !== 'loi') {
          engineVang = true;
          noteLo.add(translate(getLang(), CAU_KHONG_ENGINE));
        } else {
          const cau = translate(getLang(), CAU_LOI_CLIP, { tag: item.tag });
          if (!item.addInNotes.includes(cau)) item.addInNotes = [...item.addInNotes, cau];
          noteLo.add(cau);
        }
        continue;
      }
      boDo.add(kq.dinhDanh ?? '');
      if (coMatTrongMau(kq.mau)) {
        coMat = true;
      } else {
        const cau = translate(getLang(), CAU_KHONG_THAY_MAT, { tag: item.tag });
        if (!item.addInNotes.includes(cau)) item.addInNotes = [...item.addInNotes, cau];
        noteLo.add(cau);
      }
      const moc = dungQuyDaoDoc(kq.mau, { w: w as number, h: h as number });
      if (moc.length === 0) continue;
      d.addIns = { ...(d.addIns ?? {}), quyDaoDoc: moc };
      daCo += 1;
    }
    if (coDichNgang) {
      const laRoi = roiVeGiua || boDo.size !== 1;
      item.dinhDanhBamMat = dinhDanhBamMat(laRoi ? null : [...boDo][0]);
      item.banDocTrangThai = laRoi ? 'roiVeGiua' : coMat ? 'bamDuoc' : 'khongThayMat';
    }
  }
  if (noteLo.size) plan.addInNotes = [...new Set([...plan.addInNotes, ...noteLo])];
  return daCo;
}
