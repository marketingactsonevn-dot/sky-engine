/**
 * Khai kiểu cho `cong-mang.mjs` — `scripts/cut/verify-am-luong.ts` là TypeScript và `tsc` không
 * đọc được một file `.mjs` trần (TS7016). Ba dòng ở đây rẻ hơn nhiều so với việc viết lại người
 * chọn cổng bằng TS, vì ba người lái Chrome kia đều là `.mjs` và phải dùng chung đúng một bản.
 */
export declare function congRanh(cong: number): Promise<boolean>;
export declare function congBatKy(): Promise<number>;
export declare function chonCongMangRoi(uaThich?: number): Promise<number>;
