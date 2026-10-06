/**
 * BẢNG CHÉP CHỈNH SỬA — «Sync» của Lightroom / «Copy-Apply Adjustments» của Capture One (RT-09 +
 * UX-07, 22/08). Hàm THUẦN, không đụng store: store chỉ gọi vào đây rồi ghi kết quả.
 *
 * VÌ SAO CÓ: preset của app cố ý theo TAB (một preset = một tab, xem `SECTION_SCOPE`), nên để
 * nhân bản MỘT tấm đã duyệt ra 50 tấm cùng ánh sáng, thợ phải lưu ~7 preset (Màu, Chân dung, Bóp
 * mặt, LUT, Trang điểm, Nền, Cắt) rồi áp 7 lần mỗi lô. Bảng chép này chụp NHIỀU tab một lượt và
 * dán một lượt — vẫn đi qua đúng `pickSectionValues`/`applySectionValues` của preset, nên luật
 * G2 + §C-3 tự được giữ: `heal.strokes`/`liquify.strokes`/`background.spots` (nét vẽ gắn pixel
 * từng ảnh) và `makeup.faces` (tinh chỉnh per-face — mặt 1 của ảnh khác là NGƯỜI KHÁC) đã bị
 * `except` trong `SECTION_SCOPE`, không bao giờ đi theo bảng chép.
 *
 * `design` và `ai` không có trường tham số nào (xem ghi chú trên `SECTION_SCOPE`) nên không nằm
 * trong danh sách chép được — không phải quên.
 *
 * DÁN CỘNG THÊM (HM-RT-15): bảng chép mang thêm `cheDo` — cách dán MẶC ĐỊNH mà hộp Chép đã
 * chọn (`'gan'` như cũ, hoặc `'cong'`: thanh trượt cộng phần chênh so với mặc định). Luật cộng nằm
 * trọn ở `danCong.ts`; nhánh `'gan'` của `pasteEditsInto` giữ nguyên từng dòng của bản cũ.
 */
import { congSectionValues, type CheDoDan } from './danCong';
import {
  applySectionValues,
  defaultSectionValues,
  pickSectionValues,
  sectionGroupIds,
  type GroupId,
  type RetouchParams,
  type SectionId,
} from './types';

/** Bảy tab có tham số — đúng thứ tự Rail để bảng chọn khớp mắt nhìn. */
export const COPYABLE_SECTIONS: readonly SectionId[] = [
  'color',
  'portrait',
  'reshape',
  'lut',
  'makeup',
  'bg',
  'crop',
];

/**
 * Mặc định: mọi tab TRỪ `crop` — khung cắt là chuyện bố cục từng tấm (ảnh ngang/dọc, chủ thể ở
 * đâu), dán khung cắt của tấm A lên 50 tấm là 50 tấm cắt sai. Người dùng bật lại được trong hộp.
 */
export const DEFAULT_COPY_SECTIONS: readonly SectionId[] = COPYABLE_SECTIONS.filter((s) => s !== 'crop');

export interface EditClipboard {
  /** Tab đã chép, theo thứ tự `COPYABLE_SECTIONS`. */
  sections: SectionId[];
  /** `"nhóm.trường" → giá trị` của từng tab — cùng dạng phẳng với preset trên đĩa. */
  values: Partial<Record<SectionId, Record<string, unknown>>>;
  /** Tên ảnh nguồn — chỉ để hiển thị («Dán từ IMG_0421»). */
  sourceName: string;
  /**
   * Cách dán khi không ai nói khác (⌘⇧V, chip «Dán cho n»). Vắng = `'gan'` — bảng chép dựng trước
   * HM-RT-15 (và mọi bài kiểm tự dựng bảng) dán y như cũ. Menu chuột phải dải phim chọn tường minh.
   */
  cheDo?: CheDoDan;
  /**
   * Id ảnh nguồn — `copyEdits` của store điền. Dán CỘNG bỏ qua ảnh này (phần chênh vừa chép chính
   * là chỉnh sửa của nó; cộng lên nó là nhân đôi). Vắng (bảng tự dựng) ⇒ không bỏ ảnh nào.
   */
  sourceId?: string;
}

/** Chụp các tab được chọn của một cây tham số. Tab không chép được bị bỏ qua lặng lẽ. */
export function snapshotEdits(
  params: RetouchParams,
  sections: readonly SectionId[],
  sourceName: string,
  cheDo: CheDoDan = 'gan',
): EditClipboard {
  const picked = COPYABLE_SECTIONS.filter((s) => sections.includes(s));
  const values: EditClipboard['values'] = {};
  for (const s of picked) values[s] = pickSectionValues(params, s);
  return { sections: picked, values, sourceName, cheDo };
}

/**
 * Dán bảng chép lên một cây tham số — từng tab một. `'gan'`: qua đúng đường của preset (y hệt bản
 * cũ). `'cong'`: qua `congSectionValues` — xem đầu `danCong.ts`.
 */
export function pasteEditsInto(
  params: RetouchParams,
  clip: EditClipboard,
  cheDo: CheDoDan = clip.cheDo ?? 'gan',
): RetouchParams {
  let next = params;
  for (const s of clip.sections) {
    const v = clip.values[s];
    if (v) next = cheDo === 'cong' ? congSectionValues(next, s, v) : applySectionValues(next, s, v);
  }
  return next;
}

/** Các nhóm engine phải dựng lại sau khi dán — hợp của mọi tab trong bảng chép. */
export function pastedGroupIds(clip: EditClipboard): Set<GroupId> {
  const out = new Set<GroupId>();
  for (const s of clip.sections) for (const g of sectionGroupIds(s)) out.add(g);
  return out;
}

/**
 * Số trường của một tab đang KHÁC mặc định — dòng phụ «{n} đã đổi» trong hộp chọn, để người dùng
 * thấy tab nào thật sự mang chỉnh sửa trước khi chép. So bằng JSON vì có lá là mảng/object.
 */
export function sectionChangedCount(params: RetouchParams, section: SectionId): number {
  const cur = pickSectionValues(params, section);
  const def = defaultSectionValues(section);
  let n = 0;
  for (const path of Object.keys(def)) {
    if (JSON.stringify(cur[path]) !== JSON.stringify(def[path])) n += 1;
  }
  return n;
}
