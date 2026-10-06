/**
 * DỌN SÂN CHO BẢNG «TRẮNG DA» — nửa duy nhất của núm thứ ba nhóm Da phải chạm đĩa (mũi LÀM ĐẸP, 05/09).
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO PHẢI GHI RA FILE, KHI BẢNG ĐÃ NẰM SẴN TRONG BUNDLE
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Vì `lut3d` của ffmpeg chỉ đọc bảng từ MỘT FILE (`lut3d=file=…`) — không có cửa nào đưa 15 625
 * bộ RGB qua argv. Bảng 25³ của `trangDaLut.ts` (nướng từ nhánh `whiten` của GPUPixel) là một
 * mảng byte trong bundle: lớp xem thử WebGL nạp thẳng nó thành texture 3D, còn lượt render phải
 * chép nó thành văn bản `.cube` xuống sân tạm rồi trỏ `lut3d` vào đó. Hai khách đọc CÙNG một mảng,
 * nên bảng không có cửa lệch — chỉ còn phép nội suy, mà cả hai bên đều là tứ diện.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * CÙNG KHUÔN `phuDeStage`, KHÁC MỘT ĐIỀU: MỘT FILE CHO CẢ PHIÊN
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Nội dung bảng KHÔNG đổi trong đời app (đổi bảng = đổi mã = bản cài mới), nên sổ nhớ chỉ cần một
 * ô: ghi một lần ở lô đầu, mọi clip mọi lô sau dùng lại. Tên file cố định `trangda_25.cube` — chỉ
 * chữ, số, gạch dưới — để không bao giờ vướng cái bẫy escape hai lần của filtergraph (xem
 * `DUONG_CUBE_AN_TOAN`, engine/ffmpegArgs.ts).
 *
 * Đường ghi vẫn qua `stage_merge_dir` + `save_text_file` như phụ đề: KHÔNG sân tạm mới, KHÔNG
 * người dọn mới — `clear_staged_merges` xoá cả thư mục sau lô, và vì thế `quenSanTrangDa()` PHẢI
 * được gọi cùng lượt ấy (một sổ còn nhớ đường sau khi thư mục đã bị xoá là `lut3d=file=<hư không>`,
 * thứ giết cả clip). Gate `check:cut:args` phép «trắng da» canh cặp ấy.
 */
import { vanBanCubeTrangDa } from '../engine/trangDaLut';

/** Đường `.cube` đã ghi trong phiên này, hay `null` khi chưa. */
let duongDaGhi: string | null = null;

/**
 * Ghi bảng trắng da xuống sân tạm (một lần mỗi phiên) và trả về đường AN TOÀN của nó.
 *
 * Ném khi không xin được sân tạm hay không ghi được (không phải bản Tauri, ổ đầy, quyền). Người
 * gọi — `stagePlanTrangDa` — bắt và biến thành một câu trên hàng của clip: clip ấy GIỮ hai núm
 * mịn/đều và chỉ mất núm trắng, chứ không để cả lô đỏ.
 */
export async function donSanTrangDa(): Promise<string> {
  if (duongDaGhi) return duongDaGhi;

  const { invoke } = await import(/* @vite-ignore */ '@tauri-apps/api/core');
  const san = await invoke<string>('stage_merge_dir');
  const duong = await invoke<string | null>('save_text_file', {
    fileName: 'trangda_25.cube',
    contents: vanBanCubeTrangDa(),
    directory: san,
  });
  /* `save_text_file` chỉ trả `null` khi người dùng bỏ hộp thoại — nhánh không có `directory`.
     Ở đây luôn có, nên `null` là hợp đồng đã đổi dưới chân mình: ném ra, đừng dựng `lut3d=null`. */
  if (!duong) throw new Error('The skin-whitening table was not written to the staging folder.');

  duongDaGhi = duong;
  return duong;
}

/**
 * Quên đường đã ghi. GỌI CÙNG LƯỢT với `clear_staged_merges`, không sớm hơn, không muộn hơn —
 * xem khối «MỘT FILE CHO CẢ PHIÊN» đầu file.
 */
export function quenSanTrangDa(): void {
  duongDaGhi = null;
}

