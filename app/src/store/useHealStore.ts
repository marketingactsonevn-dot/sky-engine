/**
 * TRẠNG THÁI PHIÊN CỦA CÁC CÔNG CỤ VÁ (ba công cụ Photoshop + Xoá vật thể nền V4) —
 * "đang cầm cái nào, cọ to bao nhiêu, nguồn ở đâu".
 *
 * ==========================================================================================
 * VÌ SAO LÀ MỘT STORE MỚI CHỨ KHÔNG NỚI `useToolStore`
 * ==========================================================================================
 * `useToolStore.healBrush` chỉ có ba trạng thái `'off' | 'quick' | 'ai'` — đủ cho bản Healing
 * một-công-cụ, không đủ cho ba. Nới nó là sửa `store/useToolStore.ts`, file NGOÀI phạm vi sửa
 * của đợt ấy; báo cáo khi đó có ghi lời hẹn gộp hai store làm một khi ai đó được phép đụng file
 * đó. LỜI HẸN ĐÃ TRẢ 30/08 (mũi DỌN-MÃ), theo hướng NGƯỢC với chữ «gộp»: nửa Healing bên
 * `useToolStore` không có ai gọi nữa nên nó bị GỠ, còn file này ở lại nguyên vẹn là bản duy
 * nhất. Bằng chứng 0-caller ghi ở đầu `useToolStore.ts`.
 * Nửa Liquify của `useToolStore` vẫn được dùng nguyên và không bị chép lại ở đây.
 *
 * Đây là trạng thái PHIÊN, không phải nội dung ảnh: nó KHÔNG vào undo stack (Cmd+Z sau khi rà
 * phải lùi cái NÉT, không phải lùi việc đổi cỡ cọ), KHÔNG vào preset, KHÔNG gửi sang engine.
 *
 * ==========================================================================================
 * MỘT CÔNG CỤ CẦM CHUỘT TẠI MỘT THỜI ĐIỂM
 * ==========================================================================================
 * Hai lớp bắt nét cùng nằm đè lên ảnh; bật cả hai thì cú bấm rơi vào lớp nào là tuỳ thứ tự dựng
 * cây — một hành vi không giải thích được cho người dùng. Cơ chế đã có sẵn trong repo và được
 * dùng lại nguyên:
 *   · `Viewer` chỉ gắn lớp của tab ĐANG mở (`section === 'portrait'` cho vá, `'reshape'` cho
 *     Liquify, `'design'` cho lớp vẽ Design) — đúng cách `SpotOverlay` đang được gắn;
 *   · cầm cọ vá thì NHẢ Liquify ngay trong `setTool`, và ngược lại qua `subscribe` bên dưới.
 * Lớp thứ hai không thừa: đổi tab qua lại mà công cụ cũ còn "đang cầm" là lần sau mở tab đó ra
 * chuột đã bị một công cụ người dùng quên mất chiếm.
 */
import { create } from 'zustand';

import { useToolStore } from './useToolStore';
import type { HealToolMode, VanKieu } from '../lib/healTools';
import { clamp } from '../lib/clamp';

/** `'off'` = không cầm gì. Các giá trị còn lại khớp một-một với `healing.MODES` bên engine
 *  (kể cả `nen` — chế độ Xoá vật thể nền của V4, xem `lib/healTools.ts`). */
export type HealTool = 'off' | HealToolMode;

/** Bán kính cọ theo tỉ lệ CẠNH DÀI ảnh — cùng đơn vị với `bgSpotRadius` và với engine.
 *  Chế độ `nen` (V4) KHÔNG có cọ — nó khoanh đa giác như `patch`, và `radius` với cả hai chỉ
 *  còn nghĩa BỀ RỘNG HOÀ BIÊN, nên dùng chung đúng thang này, không cần thang riêng. */
export const HEAL_RADIUS_MIN = 0.003;
export const HEAL_RADIUS_MAX = 0.06;

export interface HealState {
  tool: HealTool;
  radius: number;
  /**
   * Điểm nguồn của Healing Brush, tỉ lệ 0..1. `null` = chưa chọn — và khi chưa chọn thì lớp phủ
   * KHÔNG cho rà: rà mà chưa có nguồn thì app phải tự đoán lấy nguồn, tức là nó đã thành Spot
   * Healing Brush, tức là hai nút khác nhau làm cùng một việc. Đó đúng là thứ quyết định E1 cấm
   * (hàng E1, bảng §M1 của `docs/BAY-RETOUCH.md`).
   */
  source: { x: number; y: number } | null;
  /**
   * Kiểu của cọ «giữ vân da» (HM-RT-12) — tuỳ chọn của CÔNG CỤ, như «Type» trên thanh tuỳ chọn của
   * Photoshop: nhớ trong phiên, chốt vào nét lúc nhả chuột (`HealOverlay`), không vào undo/preset.
   * Đổi kiểu sau khi rà không sửa lại nét đã có — cùng luật với cỡ cọ.
   */
  vanKieu: VanKieu;

  setTool(next: HealTool): void;
  setRadius(r: number): void;
  setSource(p: { x: number; y: number } | null): void;
  setVanKieu(k: VanKieu): void;
}

/* CỐ Ý KHÔNG có cờ `busy` ở đây. "Engine đang chạy" đã là `previewState.phase === 'rendering'`
   của store ảnh; dựng thêm một cờ song song là dựng thêm một cờ có ngày quên tắt — và lúc đó
   cái nút AI đếm giây mãi mãi trong khi ảnh đã về từ lâu. Panel suy ra từ nguồn đã có. */

export const useHealStore = create<HealState>((set, get) => ({
  /* 0.012 = 19 px trên khung xem 1600px — cỡ một nốt ruồi. Người ta mở công cụ này để xoá đốm
     trước, xoá vệt sau. */
  tool: 'off',
  radius: 0.012,
  source: null,
  vanKieu: '',

  setTool(next) {
    /* Đổi sang công cụ KHÁC thì quên nguồn cũ: điểm nguồn thuộc về Healing Brush, giữ nó qua một
       lượt cầm Patch rồi trả lại là trả một điểm người dùng đã không còn nhìn thấy từ lâu. */
    const keepSource = next === 'clone' && get().tool === 'clone';
    set({ tool: next, source: keepSource ? get().source : null });
    if (next !== 'off') {
      const tools = useToolStore.getState();
      tools.setLiquifyOn(false);
      tools.setMaskGroup(null);
    }
  },
  setRadius(r) {
    set({ radius: clamp(r, HEAL_RADIUS_MIN, HEAL_RADIUS_MAX) });
  },
  setSource(p) {
    set({ source: p });
  },
  setVanKieu(k) {
    set({ vanKieu: k });
  },
}));

/* Chiều còn lại của khoá chéo, và TỪ 30/08 là chiều DUY NHẤT: `useToolStore` không còn trường cọ
   vá nào để tự nhả, và nó vẫn không biết store này tồn tại — nên chỗ nghe là ở đây, phía biết cả
   hai. Gỡ đoạn `subscribe` dưới đây là cầm Liquify mà cọ vá vẫn đang cầm. Đăng ký ở cấp module
   (không phải trong component) vì nó phải sống đúng bằng vòng đời của cặp store, không phải của
   một lượt render. */
useToolStore.subscribe((s, prev) => {
  const liftedLiquify = s.liquifyOn && !prev.liquifyOn;
  // Cọ hiệu ứng cục bộ mới được cầm lên — cùng bài với Liquify, cùng lý do.
  const liftedMask = s.maskGroup !== null && prev.maskGroup === null;
  if ((liftedLiquify || liftedMask) && useHealStore.getState().tool !== 'off') {
    useHealStore.setState({ tool: 'off', source: null });
  }
});
