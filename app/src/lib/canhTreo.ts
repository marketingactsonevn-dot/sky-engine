/**
 * CANH VIỆC TREO — cửa JS của `src-tauri/src/giamsat.rs` (HM-AI-10 + HM-KT-09, cụm C5).
 *
 * Rust canh khoảng im giữa hai dòng tiến độ của mỗi việc dài (sd-cli · whisper · h3 · curl tải
 * model) theo NGƯỠNG CỦA PHA, tick 1 s ở Rust, và CHỈ PHÁT khi mức của một việc đổi (`ok` →
 * `nghi` → `nang`, `hoan` khi Boss bấm «Vẫn chạy bình thường»). File này là NGƯỜI NGHE DUY NHẤT
 * của kênh `canh-treo`: nó dịch cặp khoá bên Rust `(loai, viec)` thành khoá Ô của chip header
 * (`lib/tienTrinhNen.ts`) — MỘT bảng, ở `khoaChoCanh` — rồi gắn/gỡ cảnh báo trên đúng ô ấy.
 *
 * KHÔNG GIẾT GÌ (quyết định 32c «việc có vẻ treo: CHỈ CẢNH BÁO»). Nút Huỷ trên chip gọi lệnh huỷ SẴN
 * CÓ của nguồn (`TienTrinhNen.huy`, do người ghi của nguồn đặt); file này chỉ có một lệnh ghi —
 * `canh_hoan` — và lệnh ấy chỉ hoãn LỜI BÁO, không đụng việc.
 *
 * Không có polling ở tầng này: webview không nhận gì khi mọi việc bình thường; một lượt sd-cli
 * trơn tru là 0 sự kiện (gate `check:canhtreo`).
 *
 * Tên lệnh gõ THẲNG ở chỗ gọi (không qua một bọc `goi(cmd)`) để phép 5 của `check-drop.mjs` thấy
 * được và đòi chúng có trong `generate_handler!` — file này nằm ngoài `src/cut/**`.
 */
import { isDesktop } from './pick';
import { datCanh, type CanhViecNen } from './tienTrinhNen';

/** Mức — khớp `giamsat::MucIm` (serde lowercase). */
export type MucCanh = 'ok' | 'nghi' | 'nang' | 'hoan';

/** Một lần mức đổi — khớp `giamsat::SuKienCanh` (serde camelCase). */
export interface SuKienCanh {
  loai: string;
  viec: string;
  pha: string;
  muc: MucCanh;
  imGiay: number;
  nghiGiay: number;
  nangGiay: number;
}

/**
 * Khoá bên Rust `(loai, viec)` → khoá Ô của chip. Mỗi dòng trỏ tới ĐÚNG người ghi đặt khoá ấy — đổi
 * khoá ở đó mà quên ở đây thì cảnh báo rơi vào khoảng không (gate `check:canhtreo` §A đối chiếu hai
 * bên bằng quét nguồn). Loại không có chip ⇒ `null`.
 */
export function khoaChoCanh(loai: string, viec: string): string | null {
  switch (loai) {
    case 'sdcpp': return `sdcpp:${viec}`; // lib/sdcpp/chipNen.ts — `batChipSinhAnh(id)`
    case 'phude': return `phude:${viec}`; // cut/services/chipNenPhuDe.ts — `theoDoiNghe(taskId…)`
    case 'minimax': return viec === 'sinh' ? 'minimax-sinh' : null; // minimax/services/chipNen.ts
    case 'model': return 'model-kho'; // lib/chipNenModel.ts — sổ tải model (whisper qua `phude.rs`)
    default: return null;
  }
}

/** Sự kiện → cảnh báo trên ô. `false` = không có ô đang chạy nào nhận (việc đã xong, loại lạ). */
export function apDungCanh(e: SuKienCanh): boolean {
  const khoa = khoaChoCanh(e.loai, e.viec);
  if (khoa === null) return false;
  if (e.muc !== 'nghi' && e.muc !== 'nang') return datCanh(khoa, null);
  return datCanh(khoa, {
    muc: e.muc,
    loai: e.loai,
    viec: e.viec,
    pha: e.pha,
    imGiay: e.imGiay,
    nghiGiay: e.nghiGiay,
    nangGiay: e.nangGiay,
  });
}

/** Nạp động cửa Tauri — khuôn `tienTrinhMoCoi.ts`: bản trình duyệt (dev `vite`) không có Tauri. */
async function nap(): Promise<typeof import('@tauri-apps/api/core')> {
  return import(/* @vite-ignore */ '@tauri-apps/api/core');
}

/**
 * «Vẫn chạy bình thường» — hoãn lời báo cho ĐỢT IM này (Rust: nguồn in lại một dòng là hết hoãn;
 * im thêm 30 phút thì báo lại). Gỡ cảnh báo trên chip NGAY, không đợi sự kiện `hoan` quay về.
 */
export async function hoanCanh(canh: CanhViecNen): Promise<void> {
  const khoa = khoaChoCanh(canh.loai, canh.viec);
  if (khoa !== null) datCanh(khoa, null);
  if (!isDesktop()) return;
  try {
    await (await nap()).invoke<boolean>('canh_hoan', { loai: canh.loai, viec: canh.viec });
  } catch {
    /* Rust không nhận ⇒ lần mức đổi kế tiếp sẽ báo lại — không phải lỗi đáng nói */
  }
}

let daNoi = false;

/**
 * Cắm tai nghe MỘT lần cho cả đời trang (StrictMode vô hại), rồi hỏi Rust những việc ĐANG bị báo —
 * trang vừa nạp lại (WebContent chết, SH-09) mất sạch state, nhưng sổ Rust thì không.
 */
export function initCanhTreo(): void {
  if (daNoi || !isDesktop()) return;
  daNoi = true;
  void (async () => {
    try {
      const { listen } = await import(/* @vite-ignore */ '@tauri-apps/api/event');
      await listen<SuKienCanh>('canh-treo', (ev) => { apDungCanh(ev.payload); });
      const dangBao = await (await nap()).invoke<SuKienCanh[]>('canh_hien_tai');
      for (const e of dangBao) apDungCanh(e);
    } catch {
      /* thiếu kênh ⇒ không có cảnh báo, mọi việc vẫn chạy như trước bản này */
    }
  })();
}
