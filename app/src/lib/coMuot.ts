/**
 * ĐỘ LÀM MƯỢT NÉT CỌ THEO TỪNG CÔNG CỤ (HM-RT-30) — nguồn sự thật DUY NHẤT của con số ấy.
 *
 * Làm mượt kiểu DÂY KÉO: đầu cọ đi sau con trỏ trên một sợi dây dài `lamMuot` px màn hình và chỉ
 * nhúc nhích khi dây căng — cơ chế sống ở `components/canvas/useNetVe.ts` (`dayKeo`). File này chỉ
 * giữ CON SỐ, mỗi công cụ một số, vì mỗi cọ một nết: mặt nạ tóc con cần dây dài, bút ký tên cần 0.
 *
 * KHÔNG nằm trong `useDesignStore`/`useToolStore`: đây là thói tay của NGƯỜI VẼ trên máy này (như
 * cây bút đang cầm ở `lib/brushKit.ts`), không phải một phần của ảnh — đổi ảnh không được đổi nó,
 * ⌘Z không được lùi nó, và nó không được vào file dự án hay phiên. Cùng khuôn `useSyncExternalStore`
 * + localStorage của `brushKit.ts`: không Provider, không Context.
 *
 * MẶC ĐỊNH 0 = TẮT = hành vi cũ từng mẫu (luật IDENTITY của đợt): máy mới, localStorage trống hay
 * hỏng đều rơi về 0. Không có công cụ nào bật sẵn.
 *
 * Không có mục cho Bóp mặt (Liquify) hay cú kéo vùng Vá/Dời: dây trễ ở đó làm sai ý kéo (đặc tả
 * HM-RT-30) — muốn thêm công cụ thì thêm tên vào `CongCuMuot`, không thêm kho thứ hai.
 */
import React from 'react';

/** Công cụ nào đang được phép làm mượt. Tên là khoá lưu — đổi tên là mất số người dùng đã chỉnh. */
export type CongCuMuot = 'thietKe.ve' | 'thietKe.matNa' | 'retouch.matNa';

/** Trần dây, px màn hình — cùng thang 0…100 của bản tham khảo (Compositor, MIT). */
export const LAM_MUOT_MAX = 100;

export const KHOA_CO_MUOT = 'sky.coMuot.v1';

type KhoMuot = Partial<Record<CongCuMuot, number>>;

function chuan(v: unknown): number {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : 0;
  return Math.min(LAM_MUOT_MAX, Math.max(0, Math.round(n)));
}

function doc(): KhoMuot {
  try {
    const raw = window.localStorage.getItem(KHOA_CO_MUOT);
    if (!raw) return {};
    const p = JSON.parse(raw) as Record<string, unknown> | null;
    if (!p || typeof p !== 'object') return {};
    const kq: KhoMuot = {};
    for (const k of ['thietKe.ve', 'thietKe.matNa', 'retouch.matNa'] as const) {
      if (k in p) kq[k] = chuan(p[k]);
    }
    return kq;
  } catch {
    return {};
  }
}

let kho: KhoMuot = typeof window === 'undefined' ? {} : doc();
const nguoiNghe = new Set<() => void>();

function nghe(cb: () => void): () => void {
  nguoiNghe.add(cb);
  return () => nguoiNghe.delete(cb);
}

/** Đọc đồng bộ (listener mức window, gate). */
export function docCoMuot(cc: CongCuMuot): number {
  return kho[cc] ?? 0;
}

export function datCoMuot(cc: CongCuMuot, v: number): void {
  const n = chuan(v);
  if ((kho[cc] ?? 0) === n) return;
  kho = { ...kho, [cc]: n };
  try {
    window.localStorage.setItem(KHOA_CO_MUOT, JSON.stringify(kho));
  } catch {
    /* Chế độ riêng tư chặn localStorage — phiên này vẫn chạy đủ, chỉ là không nhớ lần sau. */
  }
  nguoiNghe.forEach((l) => l());
}

/** Hook: độ làm mượt (px màn hình) của một công cụ. Snapshot là số nên `Object.is` so được thẳng. */
export function useCoMuot(cc: CongCuMuot): number {
  const lay = React.useCallback(() => kho[cc] ?? 0, [cc]);
  return React.useSyncExternalStore(nghe, lay, lay);
}
