/**
 * CỬA IPC CỦA GIỌNG ĐỌC (HM-AI-21) — nối `giong_doc.rs` với hộp thoại. Phần thuần ở `core/giongDoc.ts`.
 *
 * Tên lệnh gõ THẲNG tại chỗ gọi (`invoke<…>('giong_doc_tao')`) để `check:cut:ipc` và phép 5 của
 * `check-drop.mjs` đối chiếu được với `generate_handler!`. Import Tauri ĐỘNG — cùng lẽ `native.ts`:
 * bản web nạp chung gói này.
 */
import type { DanhSachGiong, KetQuaGiongDoc } from '../core/giongDoc';

export function trongVoTauri(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

async function core() {
  return import(/* @vite-ignore */ '@tauri-apps/api/core');
}

/**
 * Danh sách giọng tiếng Việt — hỏi MỘT lần mỗi phiên (một `osascript` ~0,3 s), hộp thoại hỏi lại khi
 * mở (Boss có thể vừa thêm giọng trong Cài đặt hệ thống). Vỏ Rust cũ (chưa có lệnh) ⇒ «không hỗ trợ»,
 * không treo ở «đang hỏi».
 */
let dangHoi: Promise<DanhSachGiong> | null = null;
/** Một lượt hỏi đang bay thì «hỏi lại» dùng CHÍNH lượt ấy — StrictMode chạy effect hai lần lúc mount, và
 *  hai cú mở hộp liền nhau không đáng hai `osascript`. */
let dangBay = false;

export function hoiGiongMay(hoiLai = false): Promise<DanhSachGiong> {
  if (!dangHoi || (hoiLai && !dangBay)) {
    dangBay = true;
    dangHoi = core()
      .then(({ invoke }) => invoke<DanhSachGiong>('giong_doc_danh_sach'))
      .catch(() => ({ hoTro: false, giong: [] }))
      .finally(() => {
        dangBay = false;
      });
  }
  return dangHoi;
}

/** Chỉ cho gate: quên câu trả lời đã nhớ. */
export function quenGiongMay(): void {
  dangHoi = null;
  dangBay = false;
}

export async function taoGiongDoc(p: {
  taskId: string;
  loi: string;
  giong: string;
  tocDo: number;
  dich: string;
}): Promise<KetQuaGiongDoc & { url: string }> {
  const { invoke, convertFileSrc } = await core();
  const kq = await invoke<KetQuaGiongDoc>('giong_doc_tao', {
    taskId: p.taskId,
    loi: p.loi,
    giong: p.giong,
    tocDo: p.tocDo,
    dich: p.dich,
  });
  // Tên file mang BĂM của lời ⇒ URL mới cho lời mới; webview không phát lại bản cũ từ cache.
  return { ...kq, url: convertFileSrc(kq.duong) };
}
