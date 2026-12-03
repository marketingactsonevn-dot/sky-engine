/**
 * SỔ SỰ CỐ ĐANG CHỜ HỎI — một cấp module, một người ghi mỗi loại (mục 15, 23/08).
 *
 * Cùng khuôn với `exportRunState.ts` / `galleryRunState.ts`, và vì cùng một lý do: bốn chỗ rất
 * khác nhau trong app cùng phải báo được một sự cố —
 *   · `Header.tsx`        nghe `service-restarted` của Rust (engine chết sau READY),
 *   · `main.tsx`          hỏi Rust cờ webview vừa sập + nghe `window.onerror`,
 *   · `ErrorBoundary.tsx` bắt lỗi render (một CLASS component, không dùng hook được),
 *   · `RetouchBackground.tsx`           thấy lô xuất kết thúc ở `failed`.
 * Không chỗ nào trong bốn chỗ ấy là con của một chỗ khác, và ErrorBoundary thì nằm NGOÀI `<App>`
 * — nghĩa là không có store zustand nào cả bốn cùng chạm tới được. Một sổ cấp module thì có.
 *
 * KHÔNG ĐƯA VÀO STORE RETOUCH: sự cố là chuyện của VỎ APP, không phải của bức ảnh; và đúng loại
 * sự cố nặng nhất (`ngoai-le-front`) là loại mà cây React vừa chết — lúc ấy store là thứ cuối
 * cùng nên tin.
 *
 * MỘT Ô, KHÔNG PHẢI HÀNG ĐỢI: giữ đúng sự cố ĐẦU TIÊN chưa trả lời. Một cú chết thường kéo theo
 * năm bảy lỗi phụ (engine chết ⇒ preview trượt ⇒ promise trượt); xếp hàng cả chùm là dải báo
 * hiện đi hiện lại năm lần cho MỘT tai nạn, và người dùng học được đúng một phản xạ: bấm «Bỏ
 * qua». Cái đầu tiên là cái gần nguyên nhân nhất.
 */

import { KHOA_DUNG_HOI, type LoaiSuCo, type SuCo } from './telemetry';

let suCo: SuCo | null = null;
const nguoiNghe = new Set<() => void>();

function baoDoi(): void {
  for (const f of nguoiNghe) f();
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   NHỚ «ĐỪNG HỎI NỮA» — localStorage, bọc try/catch như mọi chỗ khác trong app
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * Đọc lười MỘT lần rồi giữ trong RAM: `getSnapshot` của `useSyncExternalStore` bị gọi mỗi lượt
 * render, và một `localStorage.getItem` mỗi lượt render là I/O đồng bộ trong đường vẽ.
 */
let daTatCache: boolean | null = null;

export function daTatHoi(): boolean {
  if (daTatCache === null) {
    try {
      daTatCache = window.localStorage.getItem(KHOA_DUNG_HOI) === '1';
    } catch {
      /* localStorage bị chặn: coi như CHƯA tắt. Thà hỏi thừa còn hơn nuốt một sự cố. */
      daTatCache = false;
    }
  }
  return daTatCache;
}

/** «Đừng hỏi nữa» — lời hứa sống qua các lần mở app. Gỡ bằng cách xoá khoá trong Control Center. */
export function datTatHoi(tat: boolean): void {
  daTatCache = tat;
  try {
    if (tat) window.localStorage.setItem(KHOA_DUNG_HOI, '1');
    else window.localStorage.removeItem(KHOA_DUNG_HOI);
  } catch {
    /* Không ghi được thì lần mở sau lại hỏi — phiền, không hỏng. Cùng lẽ với `ghiKho` của updates. */
  }
  baoDoi();
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   GHI NHẬN / TRẢ LỜI
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * Báo một sự cố. Trả `false` khi bị bỏ qua (đã có sự cố đang chờ, hoặc người dùng đã tắt hỏi) —
 * người gọi không cần dùng giá trị này, nó có để gate đọc được quyết định thay vì đoán.
 *
 * KHÔNG toast, KHÔNG log ra console ở đây: mỗi chỗ gọi đã có cách nói riêng của nó (Header có
 * toast «engine vừa khởi động lại», ErrorBoundary có màn lỗi). Sổ này chỉ nhớ.
 */
export function ghiNhanSuCo(loai: LoaiSuCo, chiTiet: Record<string, string | number | boolean> = {}): boolean {
  if (suCo !== null) return false;
  if (daTatHoi()) return false;
  suCo = { loai, luc: Date.now(), chiTiet };
  baoDoi();
  return true;
}

/** Sự cố đang chờ trả lời, hoặc `null`. */
export function laySuCo(): SuCo | null {
  return suCo;
}

/** «Bỏ qua» — quên sự cố này, KHÔNG hứa gì về lần sau. */
export function boQuaSuCo(): void {
  if (suCo === null) return;
  suCo = null;
  baoDoi();
}

/** Cho `useSyncExternalStore`. Trả hàm gỡ đăng ký. */
export function theoDoiSuCo(f: () => void): () => void {
  nguoiNghe.add(f);
  return () => {
    nguoiNghe.delete(f);
  };
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   DỌN 30/08 — HAI EXPORT ĐÃ GỠ, VÀ VÌ SAO KHÔNG DỰNG LẠI
   ══════════════════════════════════════════════════════════════════════════════════════════
   · `coPhaiHoi()` — bọc `nenHoiSuCo(daTatHoi(), suCo !== null)`, chú thích cũ khai mục đích là
     «để component không tự nối logic». Không component nào từng gọi: `SuCoBanner.tsx` cổng
     bằng đúng `suCo === null` (dòng 61 và 101) và không cần câu hỏi thứ hai, vì `ghiNhanSuCo`
     ĐÃ chặn ở cửa vào khi `daTatHoi()` — sổ không bao giờ giữ sự cố trong lúc người dùng đã
     tắt hỏi. Bọc thêm một lớp là dựng nhánh thứ hai cho một quyết định đã có một chỗ.
   · `datLaiSoSuCo()` — chú thích cũ khai «CHỈ cho gate và cho `check:selectors` chạy dưới
     jsdom». Soát 30/08 toàn `app/scripts`: KHÔNG gate nào nhắc tên nó, `check-selectors.mjs`
     cũng không. Chú thích ấy nói một chuyện chưa từng xảy ra.
   Gate `check:telemetry` đo phần THUẦN (`nenHoiSuCo`) thẳng từ `telemetry.ts`, không đi qua
   file này — nên hai lượt gỡ trên không rút mất một phép thử nào. Ai cần đặt lại sổ trong một
   gate tương lai thì viết lại đúng ba dòng ấy, kèm chỗ gọi thật.
   ══════════════════════════════════════════════════════════════════════════════════════════ */
