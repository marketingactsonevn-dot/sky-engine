/**
 * CỬA RA THẾ GIỚI CỦA KHO CHỌN VÙNG (04/09 chiều) — nối `src-tauri/src/sam.rs` với giao diện.
 *
 * Cùng ranh giới `lib/yolox/cuaDoVatThe.ts` đã dựng: mọi thứ chạm `invoke`/`listen` sống ở ĐÂY,
 * `model.ts` bên cạnh giữ phần thuần để bộ kiểm nạp được.
 *
 * ⚠️ TÊN LỆNH GÕ THẲNG TẠI CHỖ GỌI, KHÔNG QUA MỘT BỌC `invokeTauri(cmd, …)` — phép 5 của
 * `check-drop.mjs` quét bằng biểu thức `invoke<…>('tên')` rồi đối chiếu `generate_handler!`, và
 * một bọc nhận `cmd` làm tham số khiến tám lệnh này lặng lẽ ra khỏi tầm canh.
 */

/** Nạp động — bản chạy trong trình duyệt (dev `vite`, mọi bộ kiểm dựng cây React) không có Tauri. */
async function nap(): Promise<typeof import('@tauri-apps/api/core')> {
  return import(/* @vite-ignore */ '@tauri-apps/api/core');
}
async function napSuKien(): Promise<typeof import('@tauri-apps/api/event')> {
  return import(/* @vite-ignore */ '@tauri-apps/api/event');
}

/** Trả lời của `sam_kho_san_sang` — hình dạng phải trùng `KhoSam` bên Rust.
 * `thieu` có thể dài 1..4: bộ này BỐN file nên ca «thiếu một nửa» là ca thật. */
export interface KhoSam {
  readonly sanSang: boolean;
  readonly thieu: readonly string[];
  readonly kho: string;
  readonly tongByte: number;
}

export async function khoSanSang(): Promise<KhoSam> {
  return (await nap()).invoke<KhoSam>('sam_kho_san_sang');
}

/** `chonKho` CHƯA persist gì — nó chỉ mở hộp thoại; `datKho` mới là cú ghi. */
export async function chonKho(): Promise<string | null> {
  return (await nap()).invoke<string | null>('sam_chon_kho');
}

export async function datKho(kho: string): Promise<KhoSam> {
  return (await nap()).invoke<KhoSam>('sam_dat_kho', { kho });
}

export async function moKho(): Promise<void> {
  await (await nap()).invoke<null>('sam_mo_kho');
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

/** Tải bốn file trọng số (149 MB). URL/hash nằm cứng bên Rust, webview không truyền vào. */
export async function taiTrongSo(
  id: string,
  veTienDo: (tt: TienDoTaiTrongSo) => void,
): Promise<KhoSam> {
  const { listen } = await napSuKien();
  const thoi = await listen<TienDoTaiTrongSo>('sam-tai', (ev) => {
    if (ev.payload.id === id) veTienDo(ev.payload);
  });
  try {
    return await (await nap()).invoke<KhoSam>('sam_tai_trong_so', { id });
  } finally {
    thoi();
  }
}

/** Huỷ tải. File `.dangtai` được GIỮ để lần sau nối tiếp — với 134 MB thì đó là khác biệt
 * giữa một bộ tải người ta dám bấm lần hai và một bộ tải người ta không dám. */
export async function huyTaiTrongSo(id: string): Promise<void> {
  await (await nap()).invoke<string>('sam_huy', { id });
}

/** Xoá file trọng số. Rust chỉ nhận tên trong danh sách trắng của chính nó. */
export async function xoaTrongSo(ten: string): Promise<KhoSam> {
  return (await nap()).invoke<KhoSam>('sam_xoa_trong_so', { ten });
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
): Promise<KhoSam> {
  const { listen } = await napSuKien();
  const thoi = await listen<TienDoDoiKho>('sam-doi-kho', (ev) => veTienDo(ev.payload));
  try {
    return await (await nap()).invoke<KhoSam>('sam_doi_kho', { kho, chuyenFile });
  } finally {
    thoi();
  }
}
