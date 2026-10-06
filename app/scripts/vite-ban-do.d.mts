/**
 * Khai kiểu cho `vite-ban-do.mjs` — cùng lẽ với `cong-mang.d.mts`: người lái bàn đo
 * `scripts/cut/chrome/do-xemthu-khop.ts` là TypeScript (nó cần gọi CHÍNH `buildCutArgs` / `buildExportPlan`
 * của app), còn tay dựng vite chung phải ở lại `.mjs` cho ba người lái Chrome kia. Một chữ ký, không hơn.
 */
export declare function moViteBanDo(o: { goc: string; congUaThich?: number }): Promise<{ cong: number; dong: () => Promise<void> }>;
