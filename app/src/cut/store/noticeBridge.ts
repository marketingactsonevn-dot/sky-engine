/**
 * LOA THÔNG BÁO CHO STORE (Mũi A, 21/08).
 *
 * VÌ SAO KHÔNG import thẳng `notify` của host.ts: host.ts import store này (nó là CẦU NỐI duy
 * nhất cut ↔ host) — store import ngược lại là vòng module, và cũng phá đúng luật «phần còn lại
 * của src/cut/ không biết gì về host». Nên store nói vào một cái loa rỗng; ai làm chủ vòng đời
 * app (initCutSettings trong host.ts) thì cắm loa thật vào lúc khởi động.
 *
 * Chuỗi đi qua đây là TIẾNG ANH GỐC + params — bên cắm loa mới dịch (translate(getLang(), …)),
 * vì store không được ôm i18n của UI. Chưa ai cắm loa (script gate, unit test) thì im lặng vô
 * hại — và gate cắm loa GIẢ để chứng minh lời từ chối có thật.
 */

export type NoticeSpeaker = (
  kind: 'info' | 'warn' | 'error',
  text: string,
  params?: Record<string, string | number>,
) => void;

let speaker: NoticeSpeaker | null = null;

/** Cắm loa thật (host) hoặc loa giả (gate). Gọi lại thì thay — không cộng dồn. */
export function setNoticeSpeaker(fn: NoticeSpeaker | null): void {
  speaker = fn;
}

/** Store phát một lời — không loa thì không tiếng, không lỗi. */
export function storeNotice(
  kind: 'info' | 'warn' | 'error',
  text: string,
  params?: Record<string, string | number>,
): void {
  speaker?.(kind, text, params);
}
