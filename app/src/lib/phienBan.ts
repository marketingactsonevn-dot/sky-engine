/**
 * SỐ PHIÊN BẢN CỦA APP — MỘT NGUỒN CHO MỌI WORKSPACE (chip cạnh wordmark ở Header, chip Fast Cut,
 * dấu `appVersion` của dự án Fast Cut, telemetry).
 *
 * VÌ SAO GOM VỀ ĐÂY (lệnh Đại ca 23/08: «bên tab download cũng phải dùng chung»): trước hôm nay
 * ba workspace đếm phiên bản ba kiểu — Retouch đọc `engine.version` qua `/health`, Fast Cut giữ
 * hằng riêng trong `cut/core/version.ts`, còn Download **không hiện số của app một chỗ nào**
 * (chip duy nhất ở đó là version của yt-dlp, thứ hoàn toàn khác). Người dùng mở tab Download rồi
 * hỏi «đang chạy bản nào» thì không có câu trả lời, và support phải hỏi vòng sang tab khác.
 *
 * VÌ SAO LÀ HẰNG CHỨ KHÔNG PHẢI `__APP_VERSION__`: biến ấy do Vite `define` bơm vào lúc dựng, nên
 * mọi thứ chạy NGOÀI Vite — các gate chạy bằng `tsx`, test node — đọc ra `undefined`, và một chip
 * `Vundefined` lọt vào bản gate là thứ không ai để ý. Hằng thì đọc được ở mọi môi trường; cái giá
 * là nó phải được nâng cùng lúc với `package.json`/`tauri.conf.json`/`Cargo.toml`/`service.py`,
 * và đó chính là việc của `app/scripts/phien-ban.mjs` (chạy trần = cổng canh năm chỗ khỏi lệch).
 *
 * NÂNG ĐỜI: `node app/scripts/phien-ban.mjs --minor` — ĐỪNG sửa tay dòng dưới.
 */

/** Số đầy đủ `X.Y.Z`, khớp Info.plist và `updates.json` của bản cài. */
export const APP_VERSION = '1.4.0';

/** Dạng ngắn `V2.1` cho chip cạnh wordmark — hai phần là đủ để người dùng đọc ra. */
export const APP_VERSION_SHORT = `V${APP_VERSION.split('.').slice(0, 2).join('.')}`;

/**
 * Số để HIỂN THỊ khi có engine trả lời: ưu tiên số của engine đang chạy.
 *
 * Hai số này chỉ lệch nhau ở một ca — máy dev đang chạy engine của bản khác dưới chân app — và
 * đúng lúc ấy thì cái người xem cần thấy là số THẬT của engine, không phải số app tự khai.
 */
export function phienBanHienThi(engineVersion?: string | null): string {
  const v = (engineVersion ?? '').trim();
  return v.length > 0 ? v : APP_VERSION;
}

/** `V2.1` từ một số đầy đủ bất kỳ (dùng cho số lấy từ engine). */
export function dangNgan(version: string): string {
  return `V${version.split('.').slice(0, 2).join('.')}`;
}
