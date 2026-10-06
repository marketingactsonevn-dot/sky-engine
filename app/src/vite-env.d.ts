/// <reference types="vite/client" />

/** Injected by `define` in vite.config.ts, from package.json. There is one version string. */
declare const __APP_VERSION__: string;

/**
 * Gốc kho LUT ĐI TÌM ĐƯỢC lúc build — `vite.config.ts` gọi `scripts/tim-kho-lut.mjs`, hàm ấy đi
 * ngược lên từ `app/` tới khi thấy một `vendor/luts` có thật. KHÔNG AI GÕ chuỗi này (31/08; trước
 * đó `lutLibrary.ts` mang đường tuyệt đối của một máy, và bản trước của đường ấy đã làm cả tab
 * LUT chết im lặng khi repo dời chỗ).
 *
 * Chỉ là ĐƯỜNG LÙI CUỐI CÙNG, không phải nguồn sự thật: bản `.app` lấy từ lệnh Rust `lut_root`,
 * phiên có engine lấy từ `/health`. Sơ đồ đầy đủ ở đầu `src/lib/lutLibrary.ts`.
 */
declare const __LUT_DEFAULT_ROOT__: string;

interface ImportMetaEnv {
  /**
   * Point the browser build at an engine started by hand. Unused in the desktop build, where the
   * URL comes from the sidecar's ready line — see `src/lib/api.ts`.
   */
  readonly VITE_RETOUCH_SERVICE_URL?: string;
  /**
   * Thư mục kho LUT trên ĐĨA CỦA MÁY CHẠY ENGINE. Mặc định nay là `__LUT_DEFAULT_ROOT__` —
   * `vendor/luts` mà tầng build TỰ TÌM RA, không còn là một đường gõ tay (31/08).
   *
   * Vẫn giữ cửa đè này: nó là đường duy nhất trỏ app sang một kho LUT ở máy khác (engine chạy
   * từ xa) hay một kho tự sắm, mà không phải sửa mã. `color.lut_path` gửi đi là đường TUYỆT ĐỐI,
   * nên hai bên phải nhìn cùng một chỗ.
   */
  readonly VITE_LUT_DIR?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
