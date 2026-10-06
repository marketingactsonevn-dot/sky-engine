/**
 * LÕI THUẦN CỦA CHỐT ĐÓNG CỬA SỔ — tách khỏi `flushOnClose.ts` (22/08, SH-01) để gate chạy được
 * trong Node không cần Tauri: mọi thứ dính môi trường (window Tauri, invoke) đi vào `deps`.
 *
 * THỨ TỰ LÀ TOÀN BỘ BUG SH-01. Bản cũ: preventDefault → flush → destroy, rồi Rust mới hỏi «Thoát /
 * Ở lại» ở `ExitRequested` — sự kiện chỉ phát SAU khi cửa sổ cuối đã Destroyed. Bấm «Ở lại» là
 * app sống không cửa sổ. Bản này: preventDefault → HỎI (`hoiTruocKhiThoat`, Rust hiện hộp thoại
 * khi còn việc chạy dở, cửa sổ còn nguyên) → «Ở lại» thì DỪNG, không flush, không destroy →
 * «Thoát» mới flush (trần `tranMs`) rồi destroy.
 */

export interface DepsDongCuaSo {
  /** `event.preventDefault()` của CloseRequested — phải gọi TRƯỚC mọi `await`. */
  preventDefault: () => void;
  /** Hỏi Rust: không bận → true ngay; bận → hộp thoại, «Ở lại» = false. Ném lỗi = coi như true. */
  hoiTruocKhiThoat: () => Promise<boolean>;
  /** Mọi việc flush đã đăng ký — chạy song song, lỗi từng việc không chặn việc khác. */
  cacViec: ReadonlyArray<() => Promise<void>>;
  destroy: () => Promise<void> | void;
  /** Trần chờ flush (ms). 3000 trong app — xem chú thích ở `flushOnClose.ts`. */
  tranMs: number;
  /** `setTimeout` của môi trường — gate truyền bản của Node. */
  setTimeout: (fn: () => void, ms: number) => unknown;
}

export type KetQuaDong = 'o-lai' | 'thoat';

/**
 * Xử lý MỘT cú CloseRequested. Trả `'o-lai'` khi người dùng giữ app (cửa sổ không bị đụng),
 * `'thoat'` khi đã flush và gọi destroy.
 */
export async function xuLyYeuCauDong(deps: DepsDongCuaSo): Promise<KetQuaDong> {
  deps.preventDefault();

  let dongY = true;
  try {
    dongY = await deps.hoiTruocKhiThoat();
  } catch {
    // Lệnh không có (bản web, Tauri đời khác) — không được vì thế mà khoá cửa sổ lại.
    dongY = true;
  }
  if (!dongY) return 'o-lai';

  try {
    await Promise.race([
      Promise.allSettled(deps.cacViec.map((v) => v())),
      new Promise<void>((r) => deps.setTimeout(r, deps.tranMs)),
    ]);
  } finally {
    await deps.destroy();
  }
  return 'thoat';
}
