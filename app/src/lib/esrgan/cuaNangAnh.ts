/**
 * CỬA RA THẾ GIỚI CỦA KHO PHÓNG TO AI (04/09) — nối `src-tauri/src/esrgan.rs` với giao diện.
 *
 * Cùng ranh giới `lib/sdcpp/cuaSinhAnh.ts` đã dựng: mọi thứ chạm `invoke`/`listen` sống ở ĐÂY,
 * `model.ts` bên cạnh giữ phần thuần để bộ kiểm nạp được.
 *
 * ⚠️ TÊN LỆNH GÕ THẲNG TẠI CHỖ GỌI, KHÔNG QUA MỘT BỌC `invokeTauri(cmd, …)` — phép 5 của
 * `check-drop.mjs` quét bằng biểu thức `invoke<…>('tên')` rồi đối chiếu `generate_handler!`, và
 * một bọc nhận `cmd` làm tham số khiến tám lệnh này lặng lẽ ra khỏi tầm canh.
 */

import type { TyLePhongTo } from './model';

/** Nạp động — bản chạy trong trình duyệt (dev `vite`, mọi bộ kiểm dựng cây React) không có Tauri. */
async function nap(): Promise<typeof import('@tauri-apps/api/core')> {
  return import(/* @vite-ignore */ '@tauri-apps/api/core');
}
async function napSuKien(): Promise<typeof import('@tauri-apps/api/event')> {
  return import(/* @vite-ignore */ '@tauri-apps/api/event');
}

/** Trả lời của `esrgan_kho_san_sang` — hình dạng phải trùng `KhoEsrgan` bên Rust. */
export interface KhoEsrgan {
  /** Đủ CẢ HAI file. Một file cũng dùng được — xem `tyLe`. */
  readonly sanSang: boolean;
  /** Những tỉ lệ CÓ trọng số trên đĩa. Hộp thoại Xuất vẽ đúng bấy nhiêu nút. */
  readonly tyLe: readonly TyLePhongTo[];
  readonly thieu: readonly string[];
  readonly kho: string;
  readonly tongByte: number;
  /** Có model phóng to VIDEO (compact) — mở khoá lựa chọn «AI» ở tab Phóng to của MiniMax. */
  readonly video: boolean;
}

export async function khoSanSang(): Promise<KhoEsrgan> {
  return (await nap()).invoke<KhoEsrgan>('esrgan_kho_san_sang');
}

/** `chonKho` CHƯA persist gì — nó chỉ mở hộp thoại; `datKho` mới là cú ghi. */
export async function chonKho(): Promise<string | null> {
  return (await nap()).invoke<string | null>('esrgan_chon_kho');
}

export async function datKho(kho: string): Promise<KhoEsrgan> {
  return (await nap()).invoke<KhoEsrgan>('esrgan_dat_kho', { kho });
}

export async function moKho(): Promise<void> {
  await (await nap()).invoke<null>('esrgan_mo_kho');
}

/** Nhịp tải do Rust đo từ ĐỘ DÀI FILE `.dangtai` thật trên đĩa, không đọc chữ của curl. */
export interface TienDoTaiTrongSo {
  readonly id: string;
  readonly trangThai: 'dang-tai' | 'dang-kiem' | 'xong-file';
  readonly file: string;
  readonly daTai: number;
  readonly tong: number;
  readonly fileDaTai: number;
  readonly fileTong: number;
}

/** Tải cả hai file. URL/hash nằm cứng bên Rust, webview không truyền vào. */
export async function taiTrongSo(
  id: string,
  veTienDo: (tt: TienDoTaiTrongSo) => void,
): Promise<KhoEsrgan> {
  const { listen } = await napSuKien();
  const thoi = await listen<TienDoTaiTrongSo>('esrgan-tai', (ev) => {
    if (ev.payload.id === id) veTienDo(ev.payload);
  });
  try {
    return await (await nap()).invoke<KhoEsrgan>('esrgan_tai_trong_so', { id });
  } finally {
    thoi();
  }
}

/** Huỷ tải. File `.dangtai` được GIỮ để lần sau nối tiếp, không tải lại phần đã có. */
export async function huyTaiTrongSo(id: string): Promise<void> {
  await (await nap()).invoke<string>('esrgan_huy', { id });
}

/** Xoá MỘT file trọng số. Rust chỉ nhận tên trong danh sách trắng của chính nó. */
export async function xoaTrongSo(ten: string): Promise<KhoEsrgan> {
  return (await nap()).invoke<KhoEsrgan>('esrgan_xoa_trong_so', { ten });
}

export interface TienDoDoiKho {
  readonly phanTram: number;
  readonly chu: string;
}

/** Đổi kho + (tuỳ chọn) DỜI file: chép → so size + sha256 → xoá nguồn. */
export async function doiKho(
  kho: string,
  chuyenFile: boolean,
  veTienDo: (tt: TienDoDoiKho) => void,
): Promise<KhoEsrgan> {
  const { listen } = await napSuKien();
  const thoi = await listen<TienDoDoiKho>('esrgan-doi-kho', (ev) => veTienDo(ev.payload));
  try {
    return await (await nap()).invoke<KhoEsrgan>('esrgan_doi_kho', { kho, chuyenFile });
  } finally {
    thoi();
  }
}
