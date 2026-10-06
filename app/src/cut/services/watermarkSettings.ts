/**
 * THAM SỐ NÂNG CAO CỦA MŨI XOÁ WATERMARK — NHỚ THEO MÁY.
 *
 * KHOÁ RIÊNG, KHÔNG NHÉT VÀO `fastcut.settings.v1`. Ba lý do, theo thứ tự nặng dần:
 *
 *   1. `PersistedSettings` là hợp đồng của lượt CẮT (thư mục xuất, container, encoder…) và
 *      `settingsService` xác thực TỪNG trường của nó theo `DEFAULT_RENDER_SETTINGS`. Nhét mười
 *      hai con số của một tính năng khác vào đó là bắt gate `check:cut:settings` phải biết về
 *      watermark, và bắt mọi lượt sửa thiết lập cắt phải đi vòng qua chúng.
 *   2. Vòng tự-lưu của `host.ts::initCutSettings` chạy theo `useCutStore.subscribe` — tức tham số
 *      phải sống trong store Cut mới được lưu. Mà chúng KHÔNG cần sống trong store: đúng hai chỗ
 *      đọc chúng (Config Hub lúc mở, hộp thoại watermark lúc bấm Dò/Xoá), và cả hai đều đọc tại
 *      thời điểm dùng. Một trường store là một trường mọi selector phải né.
 *   3. Blob này đọc được cả khi localStorage bị chặn (private window, webview cấm site data) —
 *      mọi cửa đều bọc try/catch và rơi về mặc định, cùng lệ với `settingsService`.
 *
 * KHÔNG KẸP Ở ĐÂY. Rust kẹp (`ThamSoDo::kep` / `ThamSoXoa::kep`); chỗ này chỉ lọc «có phải số
 * hữu hạn không» để một blob hỏng không đẩy `NaN` vào ô nhập. Xem đầu `core/watermark.ts` vì sao
 * kẹp hai lần bằng hai bộ số là một cái bẫy.
 */

import { useSyncExternalStore } from 'react';
import {
  MAC_DINH_DO,
  MAC_DINH_THAM_SO,
  MAC_DINH_VUNG_THU_CONG,
  MAC_DINH_XOA,
  type ThamSoWatermark,
} from '../core/watermark';

/** `.v1` vì blob sẽ còn mọc thêm trường; đổi hình dạng thì tăng số và bản cũ bị bỏ qua tử tế. */
const KHOA = 'fastcut.watermark.v1';

function kho(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}

/** Số hữu hạn thì lấy, không thì lấy mặc định. Không kẹp — xem đầu file. */
function so(v: unknown, macDinh: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : macDinh;
}

function coDung(v: unknown, macDinh: boolean): boolean {
  return typeof v === 'boolean' ? v : macDinh;
}

/** Đọc tham số đã nhớ. Không có / hỏng / localStorage bị chặn ⇒ mặc định. */
export function docThamSoWatermark(): ThamSoWatermark {
  const store = kho();
  if (!store) return MAC_DINH_THAM_SO;
  let raw: string | null;
  try {
    raw = store.getItem(KHOA);
  } catch {
    return MAC_DINH_THAM_SO;
  }
  if (!raw) return MAC_DINH_THAM_SO;
  try {
    const p = JSON.parse(raw) as Partial<ThamSoWatermark> | null;
    if (!p || typeof p !== 'object') return MAC_DINH_THAM_SO;
    const d = (p.do ?? {}) as Record<string, unknown>;
    const x = (p.xoa ?? {}) as Record<string, unknown>;
    const t = (p.thuCong ?? {}) as Record<string, unknown>;
    return {
      do: {
        sampleFrames: so(d.sampleFrames, MAC_DINH_DO.sampleFrames),
        analysisWidth: so(d.analysisWidth, MAC_DINH_DO.analysisWidth),
        sensitivity: so(d.sensitivity, MAC_DINH_DO.sensitivity),
        minAreaPermille: so(d.minAreaPermille, MAC_DINH_DO.minAreaPermille),
        maxAreaPercent: so(d.maxAreaPercent, MAC_DINH_DO.maxAreaPercent),
        borderBandPercent: so(d.borderBandPercent, MAC_DINH_DO.borderBandPercent),
        maxRegions: so(d.maxRegions, MAC_DINH_DO.maxRegions),
        minConfidence: so(d.minConfidence, MAC_DINH_DO.minConfidence),
      },
      xoa: {
        paddingPx: so(x.paddingPx, MAC_DINH_XOA.paddingPx),
        strength: so(x.strength, MAC_DINH_XOA.strength),
        featherPx: so(x.featherPx, MAC_DINH_XOA.featherPx),
        quality: so(x.quality, MAC_DINH_XOA.quality),
        keepAudio: coDung(x.keepAudio, MAC_DINH_XOA.keepAudio),
        // Hai giá trị hợp lệ đúng bằng hợp đồng Rust («fast» | «quality»); chuỗi lạ trong
        // localStorage (bản cũ, tay sửa) rơi về mặc định — cùng lẽ với so()/coDung().
        method: x.method === 'fast' || x.method === 'quality' ? x.method : MAC_DINH_XOA.method,
      },
      thuCong: {
        bat: coDung(t.bat, MAC_DINH_VUNG_THU_CONG.bat),
        x: so(t.x, MAC_DINH_VUNG_THU_CONG.x),
        y: so(t.y, MAC_DINH_VUNG_THU_CONG.y),
        w: so(t.w, MAC_DINH_VUNG_THU_CONG.w),
        h: so(t.h, MAC_DINH_VUNG_THU_CONG.h),
      },
    };
  } catch {
    return MAC_DINH_THAM_SO;
  }
}

/** Ghi lại. `false` = trình duyệt từ chối lưu (UI nói thật câu đó, không hứa suông). */
export function ghiThamSoWatermark(ts: ThamSoWatermark): boolean {
  /* Bản trong RAM đổi TRƯỚC, rồi mới chạm đĩa — cùng lẽ với `highlightSettings.ts`. */
  banNho = ts;
  for (const bao of nguoiNghe) bao();
  const store = kho();
  if (!store) return false;
  try {
    store.setItem(KHOA, JSON.stringify(ts));
    return true;
  } catch {
    return false;
  }
}

/* ── ĐĂNG KÝ NGHE (chuẩn hoá 04/09): khung watermark và ô sidebar nhìn CÙNG một bản;
   `banNho` giữ snapshot ổn định theo tham chiếu cho `useSyncExternalStore`. */
let banNho: ThamSoWatermark | null = null;
const nguoiNghe = new Set<() => void>();

function chupThamSoWatermark(): ThamSoWatermark {
  if (banNho === null) banNho = docThamSoWatermark();
  return banNho;
}

function dangKyThamSoWatermark(bao: () => void): () => void {
  nguoiNghe.add(bao);
  return () => {
    nguoiNghe.delete(bao);
  };
}

/** Hook: bản tham số ĐANG SỐNG, đổi ngay khi bất kỳ ai gọi `ghiThamSoWatermark`. */
export function useThamSoWatermark(): ThamSoWatermark {
  return useSyncExternalStore(dangKyThamSoWatermark, chupThamSoWatermark, chupThamSoWatermark);
}
