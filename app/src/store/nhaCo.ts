/**
 * NHẢ MỌI CÂY CỌ ĐANG CẦM — một cửa cho cả năm (RT-02, 06/09).
 *
 * ==========================================================================================
 * ĐẠI CA BÁO (vòng 4, RT-02)
 * ==========================================================================================
 * *«Đổi tab phải tự nhả brush đang dùng. Crop theo size và Auto Crop sau Analyze/Apply trông
 * như không áp dụng khi một brush từ tab khác vẫn đang được giữ; nhả brush thì crop hiện đúng.
 * Kiểm chứng mối liên hệ này trong code/runtime, đừng ghi thành “Crop hoàn toàn không hoạt
 * động”.»*
 *
 * MỐI LIÊN HỆ ẤY CÓ THẬT, và nó nằm ở đúng MỘT biểu thức viết hai nơi — `skipCropNow()` bên
 * `retouch/preview/usePreviewScheduler.ts` và bản sao `uncroppedFrame` của nó bên `RetouchWorkspace.tsx`. Cả hai hỏi
 * «lượt `/preview` này có cần khung CHƯA CẮT không», và cả hai đều trả lời CÓ khi bất kỳ cọ nào
 * đang cầm — **không hỏi cọ ấy thuộc tab nào**. Nên:
 *
 *   cầm Heal ở tab Chân dung → sang tab Cắt → kéo khung, bấm Apply
 *     ⇒ `cropEditing` xuống false, nhưng `skipCropNow()` VẪN true vì cọ vá còn cầm
 *     ⇒ engine trả khung CHƯA CẮT ⇒ **crop trông như không áp dụng** (RT-02)
 *   crop đã áp dụng → sang tab có cọ → bật cọ
 *     ⇒ `skipCropNow()` bật ⇒ **khung nhảy về ảnh gốc** (RT-03)
 *
 * Một gốc, hai triệu chứng. Gate `check:dua` (DUA-04…06) đo cả hai bằng cờ `skipCrop` THẬT trong
 * body `/preview`, và có đối chứng đỏ.
 *
 * ==========================================================================================
 * VÌ SAO MỘT FILE RIÊNG, KHÔNG NHÉT VÀO `setSection`
 * ==========================================================================================
 * Năm cây cọ sống ở BỐN store khác nhau (`useHealStore`, `useToolStore` ×2, `useStore`,
 * `useDesignStore`). Đổi tab phải buông CẢ NĂM trong một nhịp, và ba nơi khác nhau cần biết
 * «cọ nào của tab nào» (`setSection`, `skipCropNow`, `uncroppedFrame`) — danh sách ấy chép tay
 * ba lần là danh sách sẽ lệch, và cây cọ thứ sáu sẽ chỉ được thêm vào một bản.
 *
 * KHÔNG gộp với phím Escape (`useShortcuts.ts`, R-08 ngày 05/09): Esc cố ý buông ĐÚNG MỘT cây
 * mỗi lần bấm (*«mỗi cú Esc lùi một nấc»*), còn đổi tab thì buông tất. Hai ngữ nghĩa khác nhau,
 * và gộp chúng là làm hỏng cái thứ nhất.
 *
 * BẢNG NĂM CÂY CỌ (đúng bảng Đại ca liệt kê trong RT-02):
 *
 *   Retouch     Heal By Hand      `useHealStore.tool !== 'off'`
 *   Reshape     Reshape By Hand   `useToolStore.liquifyOn`
 *   Background  Brush leftovers   `useStore.bgSpotPick`
 *   Design      Brush             `useDesignStore.brush.on`
 *   AI          Take Brush        `useToolStore.maskGroup === AI_ERASE_GROUP`
 *   Color       WB picker         `useToolStore.wbPick` (HM-RT-01 — cây thứ sáu, đi đúng bảng này)
 *   Color       Kéo trên ảnh      `useToolStore.tat !== null` (HM-RT-09 — cây thứ bảy, cùng bảng)
 *
 * (Cọ tô hiệu ứng cục bộ của nút «Cọ» trên tiêu đề nhóm dùng chung `maskGroup` với cọ AI, nên
 * nó được nhả cùng — đúng ý: nó cũng là một cây cọ của một tab.)
 *
 * ==========================================================================================
 * NHẢ CỌ KHÔNG PHẢI XOÁ NÉT — lệnh nguyên văn: *«Giữ nét đã vẽ; thoát tool không phải xoá kết quả»*
 * ==========================================================================================
 * Hàm này chỉ chạm vào TRẠNG THÁI PHIÊN («đang cầm cái gì»). Nét đã vẽ nằm ở nơi khác hẳn và
 * KHÔNG được nhắc tới ở đây một lần nào:
 *   · `params.heal.strokes` · `params.liquify.strokes` · `params.local.strokes` ·
 *     `params.background.spots` — cây tham số của tấm ảnh (vào undo, vào preset, sang engine);
 *   · nét vẽ Design — `useDesignStore` layer `paint`;
 *   · sổ nét của tab AI — `lib/aiErase.ts`.
 * Ai thêm một dòng dọn nét vào đây là phá đúng câu lệnh trên.
 *
 * `useHealStore.setTool('off')` CÓ quên điểm nguồn Clone (`source`) — đó là hành vi sẵn có của
 * chính nó từ trước và cũng là trạng thái phiên, không phải nét vẽ.
 *
 * QUAY LẠI TAB CŨ KHÔNG TỰ BẬT LẠI: ở đây không có chỗ nào ghi nhớ «cọ vừa nhả», nên không có
 * gì để khôi phục. Đó là câu trả lời cho vế *«Boss phải chủ động chọn để dùng tiếp»*.
 */
import { useDesignStore } from './useDesignStore';
import { useHealStore } from './useHealStore';
import { useToolStore } from './useToolStore';
import { AI_ERASE_GROUP } from '../lib/aiErase';
import { sectionOfMaskGroup, type Photo, type SectionId } from '../lib/types';

/**
 * Tab ĐANG MỞ có cây cọ nào trong tay không.
 *
 * ĐỌC CẢ TAB, không chỉ cờ store — và đó là nửa thứ hai của bản sửa RT-02. `Viewer` từ trước đã
 * gắn lớp phủ theo tab (`healTool={section === 'portrait' && …}`), nhưng `skipCropNow()` và
 * `uncroppedFrame` thì KHÔNG: chúng đọc thẳng ba cờ store, nên một cây cọ bị quên ở tab khác vẫn
 * ép cả app xin khung CHƯA CẮT. Đó chính là *«crop trông như không áp dụng»*. Từ nay hai bên hỏi
 * cùng một câu.
 *
 * Cọ Design (`useDesignStore.brush.on`) CỐ Ý vắng mặt: nét vẽ Design không đi vào cây tham số
 * Retouch và `DesignOverlay` làm việc trên khung ĐÃ CẮT từ trước — nó chưa bao giờ đòi
 * `skipCrop`, và thêm nó vào đây là dựng ra một lỗi chưa từng có.
 */
export interface CoDangCam {
  heal: boolean;
  liquify: boolean;
  maskGroup: string | null;
  bgSpotPick: boolean;
  /**
   * Ống hút cân bằng trắng (HM-RT-01). Điểm bấm của nó cũng sống ở hệ ảnh CHƯA BIẾN ĐỔI như nét cọ,
   * nên ở phép cắt app không chiếu ngược được (bám mắt / bám chủ thể) nó cần đúng cái khung chưa cắt
   * mà cọ cần — cùng cổng, không đường riêng. Tuỳ chọn: bảng thử cũ dựng `CoDangCam` không có ô này.
   */
  wbPick?: boolean;
  /** Kéo trực tiếp trên ảnh (HM-RT-09) — cùng lý do và cùng cổng với ống hút. Tuỳ chọn như `wbPick`. */
  tat?: boolean;
}

/** Bản THUẦN — không đọc store, nên gate gọi thẳng được và `<App>` truyền vào giá trị đã
 *  subscribe (nó cần lượt render nổ khi cờ đổi, mà một hàm đọc `getState()` thì không cho). */
export function coCuaTab(section: SectionId, co: CoDangCam): boolean {
  /* Cọ tô hiệu ứng cục bộ (kể cả cọ Bảo vệ): nhóm đang cầm thuộc tab nào thì cọ sống ở tab đó
     — cùng bảng `MASK_GROUP_SECTION` mà `<ViewerPan>` dùng để gắn/gỡ `MaskOverlay` (SHARED-C
     18/09). Tính TRƯỚC các nhánh theo tab: bản cũ `return co.heal` ở tab Chân dung bỏ rơi bốn
     cọ da — lớp phủ có gắn mà `skipCropNow()` không biết, nên ở phép cắt KHÔNG chiếu ngược được
     khung xem vẫn là khung đã cắt trong khi nét được ghi như toạ độ ảnh gốc. */
  const coMask = sectionOfMaskGroup(co.maskGroup) === section;
  if (section === 'portrait') return co.heal || coMask;
  if (section === 'reshape') return co.liquify;
  if (section === 'bg') return co.bgSpotPick || co.maskGroup !== null;
  if (section === 'ai') return co.maskGroup === AI_ERASE_GROUP;
  if (section === 'color') return coMask || Boolean(co.wbPick) || Boolean(co.tat);
  return coMask;
}

/**
 * KHỔ PIXEL CỦA ẢNH MÀ NÉT CỌ SỐNG TRONG ĐÓ — một cửa cho `<App>` và `usePreviewScheduler`.
 *
 * `lib/khungNet.ts` cần con số này để dựng ma trận chiếu: bước xoay nấc và bước lật đọc `h-1`,
 * `w-1`, và ba bước sau làm tròn theo pixel — không có khổ thì không có ma trận (xem `chieuNet`).
 *
 * ĐẶT Ở ĐÂY VÌ CÙNG LÝ DO `coCuaTab` đặt ở đây: hai nơi hỏi cùng một câu, và câu trả lời chép
 * tay hai lần là câu trả lời sẽ lệch. `photo.meta` là khổ FILE GỐC (không phải proxy đang vẽ —
 * ma trận phải khớp đường XUẤT, và đường xuất chạy ở khổ gốc); canvas không có file nên lấy khổ
 * tài liệu của chính nó.
 */
export function khoAnhGoc(photo: Photo | null | undefined): { w: number; h: number } | null {
  const m = photo?.meta;
  if (m && m.width > 0 && m.height > 0) return { w: m.width, h: m.height };
  const c = photo?.canvas;
  if (c && c.w > 0 && c.h > 0) return { w: c.w, h: c.h };
  return null;
}

/** Vỏ đọc bốn store — cho `skipCropNow()`, thứ chạy trong handler mệnh lệnh chứ không trong render. */
export function coCuaTabDangCam(section: SectionId, bgSpotPick: boolean): boolean {
  const tools = useToolStore.getState();
  return coCuaTab(section, {
    heal: useHealStore.getState().tool !== 'off',
    liquify: tools.liquifyOn,
    maskGroup: tools.maskGroup,
    bgSpotPick,
    wbPick: tools.wbPick,
    tat: tools.tat !== null,
  });
}

/**
 * Nhả cả năm cây cọ ở BỐN store ngoài `useStore`. Trả `true` nếu có ít nhất một cây được nhả —
 * người gọi dùng con số đó để khỏi ghi một lượt `set` rỗng.
 *
 * `bgSpotPick` sống trong chính `useStore` nên KHÔNG nhả ở đây: người gọi bên đó đã có `set`
 * của riêng mình và gộp vào cùng một lượt ghi là đúng hơn (một lượt render, một lượt notify).
 * Xem `setSection`.
 */
export function nhaCoNgoaiStore(): boolean {
  let daNha = false;
  const heal = useHealStore.getState();
  if (heal.tool !== 'off') {
    heal.setTool('off');
    daNha = true;
  }
  const tools = useToolStore.getState();
  if (tools.liquifyOn) {
    tools.setLiquifyOn(false);
    daNha = true;
  }
  if (tools.maskGroup !== null) {
    tools.setMaskGroup(null);
    daNha = true;
  }
  if (tools.wbPick) {
    tools.setWbPick(false);
    daNha = true;
  }
  if (tools.tat !== null) {
    tools.setTat(null);
    daNha = true;
  }
  const design = useDesignStore.getState();
  if (design.brush.on) {
    design.setBrush({ on: false });
    daNha = true;
  }
  return daNha;
}
