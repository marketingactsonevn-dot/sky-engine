/**
 * KIỂU CHO `tim-kho-lut.mjs` — hai chữ ký, và chỉ hai.
 *
 * VÌ SAO BẢN CÀI ĐẶT LÀ `.mjs` CHỨ KHÔNG PHẢI `.ts` (31/08): `scripts/retouch/run-vite.mjs` —
 * cổng chạy của **mọi** gate Retouch — phải import hàm này, và nó là JavaScript thuần chạy bằng
 * `node`, không qua `tsx`. Node chỉ bóc kiểu khỏi `.ts` từ bản 22.18; repo này không ghim phiên
 * bản Node ở đâu cả (không `engines`, không `.nvmrc`). Một `import '…/tim-kho-lut.ts'` ở đó là
 * MỌI gate Retouch chết ngay dòng import trên máy Node cũ — trả giá quá đắt cho một tiện nghi.
 *
 * Giá phải trả của lựa chọn này, nói thẳng: thân hàm không được `tsc` soi. Bù lại,
 * `check:lut:kho` chạy qua CẢ BA nhánh của nó (tìm thấy · không tìm thấy · gọi từ thư mục con
 * sâu hơn) bằng thư mục thật trong sân tạm, nên không nhánh nào là chưa ai đi.
 */

/** Kho `.cube` gần nhất tính từ `batDau` đi ngược lên gốc đĩa, hoặc `null` nếu cả cây không có. */
export function timKhoLutHoacNull(batDau: string): string | null;

/** Như trên, nhưng không tìm thấy thì trả chỗ kho PHẢI nằm (`<cha của batDau>/vendor/luts`). */
export function timKhoLut(batDau: string): string;
