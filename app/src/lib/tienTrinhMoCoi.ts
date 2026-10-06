/**
 * TIẾN TRÌNH MỒ CÔI CỦA LẦN CHẠY TRƯỚC (HM-KT-25) — cửa JS của `so_nhom.rs`.
 *
 * App sập / bị Force Quit thì không có `RunEvent::Exit` nào dọn con: đo 24/09, curl tải model và
 * ffmpeg xuất video SỐNG TIẾP (curl lờ SIGPIPE, ffmpeg cũng vậy — nó xuất tiếp vào thư mục giao
 * khách). Rust giữ một sổ trên đĩa; lúc mở app, `<TienTrinhMoCoiDialog>` hỏi sổ ấy MỘT lần rồi hỏi
 * người dùng (luật «hỏi trước khi giết thứ Boss đang dùng») — không tự dọn.
 *
 * Tên lệnh gõ THẲNG ở chỗ gọi (không qua một bọc `goi(cmd)`) để phép 5 của `check-drop.mjs` thấy
 * được và đòi chúng có trong `generate_handler!` — file này nằm ngoài `src/cut/**`, tức ngoài tầm
 * `check:cut:ipc` (vết xe `dondep` 20/08).
 */
import { isDesktop } from './pick';

/** Một con mồ côi — khớp `so_nhom::MoCoi` (serde camelCase). */
export interface TienTrinhMoCoi {
  pid: number;
  /** Khoá loại việc (`xuat-video`, `tai-model`…) — nhãn đọc ở `NHAN_LOAI`. */
  loai: string;
  /** Tên file thực thi, không đường dẫn. */
  ten: string;
  /** File nó đang ghi (clip ra, `.dangtai`…), rỗng khi không có. */
  chiTiet: string;
  /** Giờ bắt đầu, ms từ epoch (kernel). */
  batDauMs: number;
  /** Đứng đầu nhóm riêng — dừng nó là dừng cả cháu. */
  nhom: boolean;
}

/** Kết cục dừng — khớp `so_nhom::KetQuaDung`. */
export interface KetQuaDungMoCoi {
  pid: number;
  sach: boolean;
  /** `term` · `kill` · `da-thoat` · `khong-co` · `chu-con-song` · `khong-ho-tro`. */
  cach: string;
  ms: number;
}

/**
 * Khoá loại → nhãn (khoá i18n tiếng Anh, bản Việt ở `i18n.shell.ts`). Phía Rust đặt khoá ở chỗ
 * spawn; khoá lạ (một chỗ spawn mới quên thêm nhãn) rơi về «Background task» chứ không hiện khoá thô.
 */
export const NHAN_LOAI: Readonly<Record<string, string>> = {
  'xuat-video': 'Video render',
  'do-am-luong': 'Loudness measurement',
  'quet-chuyen-dong': 'Motion scan',
  'tai-model': 'Model download',
  'sinh-anh': 'AI image generation',
  nghe: 'Speech to text',
  'tai-video': 'Video download',
  'doc-link': 'Reading a link',
  'chuyen-ma': 'Video conversion',
  'cap-nhat-ytdlp': 'Update yt-dlp',
  'giong-doc': 'AI voice-over',
};

export function nhanLoai(loai: string): string {
  return NHAN_LOAI[loai] ?? 'Background task';
}

/** Việc nào dừng xong để lại FILE DỞ đáng nói với người dùng (ffmpeg ghi file ra thật). */
export function deLaiFileDo(m: TienTrinhMoCoi): boolean {
  return (m.loai === 'xuat-video' || m.loai === 'chuyen-ma') && m.chiTiet.length > 0;
}

/** Tên file cuối của một đường dẫn (cả `/` lẫn `\`). */
export function tenFile(duong: string): string {
  const i = Math.max(duong.lastIndexOf('/'), duong.lastIndexOf('\\'));
  return i >= 0 ? duong.slice(i + 1) : duong;
}

/** Tên sidecar bỏ đuôi bộ ba đích mà Tauri gắn (`ffmpeg-<cpu>-<hãng>-<hệ>` → `ffmpeg`) — người
 *  dùng tra Activity Monitor bằng số tiến trình, còn cái đuôi chỉ làm dòng chữ bị cắt. */
export function tenGon(ten: string): string {
  return ten.replace(/-(?:aarch64|x86_64|i686)-[a-z0-9_]+-[a-z0-9_]+(?:-[a-z0-9_]+)?$/, '');
}

/** «Đã chạy bao lâu» → khoá i18n + biến. Trả khoá chứ không trả chữ để chỗ vẽ tự dịch. */
export function thoiGianDaChay(batDauMs: number, bayGioMs: number): { key: string; vars?: Record<string, number> } {
  const phut = Math.floor(Math.max(0, bayGioMs - batDauMs) / 60000);
  if (phut < 1) return { key: 'under a minute' };
  if (phut < 60) return { key: '{n} min', vars: { n: phut } };
  const gio = Math.floor(phut / 60);
  if (gio < 48) return { key: '{h} h {m} min', vars: { h: gio, m: phut % 60 } };
  return { key: '{n} days', vars: { n: Math.floor(gio / 24) } };
}

/** Nạp động cửa `invoke` — khuôn `aiEraseCua.ts`: bản trình duyệt (dev `vite`) không có Tauri. */
async function nap(): Promise<typeof import('@tauri-apps/api/core')> {
  return import(/* @vite-ignore */ '@tauri-apps/api/core');
}

let hoiMotLan: Promise<TienTrinhMoCoi[]> | null = null;

/**
 * Hỏi sổ MỘT lần cho cả phiên trang (StrictMode dựng đôi effect; đổi workspace không hỏi lại).
 * Trình duyệt dev (không có Tauri) và mọi lỗi IPC ⇒ danh sách rỗng: thiếu một lời hỏi thì app vẫn
 * mở bình thường, còn một lời hỏi báo nhầm thì tệ hơn.
 */
export function hoiTienTrinhMoCoi(): Promise<TienTrinhMoCoi[]> {
  if (!hoiMotLan) {
    hoiMotLan = isDesktop()
      ? nap()
          .then((c) => c.invoke<TienTrinhMoCoi[]>('tien_trinh_mo_coi'))
          .catch(() => [])
      : Promise.resolve([]);
  }
  return hoiMotLan;
}

/** «Dừng tất cả». Lỗi IPC ⇒ mỗi pid một kết cục «không sạch» để hộp nói thật, không im lặng. */
export async function dungTienTrinhMoCoi(pids: number[]): Promise<KetQuaDungMoCoi[]> {
  try {
    return await (await nap()).invoke<KetQuaDungMoCoi[]>('dung_tien_trinh_mo_coi', { pids });
  } catch {
    return pids.map((pid) => ({ pid, sach: false, cach: 'loi-ipc', ms: 0 }));
  }
}

/** «Để chạy tiếp» — gạch khỏi sổ, không hỏi lại về đúng các tiến trình ấy. */
export async function boQuaTienTrinhMoCoi(pids: number[]): Promise<void> {
  try {
    await (await nap()).invoke<void>('bo_qua_tien_trinh_mo_coi', { pids });
  } catch {
    /* sổ còn dòng ⇒ lần mở sau hỏi lại — không phải lỗi đáng nói */
  }
}

/** CHỈ cho gate `check:tientrinh:mocoi`: quên lời hỏi đã giữ, để dựng kịch bản kế tiếp trong cùng
 *  tiến trình thử. Mã sản phẩm không gọi — một phiên trang hỏi đúng MỘT lần. */
export function quenLoiHoiChoPhepThu(): void {
  hoiMotLan = null;
}
