/** Kiểu cho `public-sach.mjs` (người đọc TS: `vite.config.ts`) — luật ở đầu file ấy. */
export function soatPublic(
  appDir: string,
  tuyChon?: { theoDoi?: Set<string> },
): { duong: string; vi: string }[] | null;
