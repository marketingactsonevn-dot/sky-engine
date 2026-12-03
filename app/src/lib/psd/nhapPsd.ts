/**
 * LƯỢT NHẬP PSD — chọn file, đọc byte, chuyển, mở thành canvas mới, cất báo cáo (HM-RT-36).
 *
 * MỘT cửa mở: `useStore.openProject(spec, doc)` — đúng cửa của file dự án `.retouchdesign` (canvas mới đúng
 * khổ, tab Thiết kế tự bật, doc qua `setDoc`). Báo cáo chuyển đổi sống ở một store nhỏ ngoài React
 * (`useBaoCaoPsd`) để hộp báo cáo còn nguyên khi panel dựng lại theo tài liệu mới.
 *
 * ĐỌC BYTE: bản cài — hộp thoại hệ thống trả ĐƯỜNG DẪN, đọc qua giao thức `asset:` (`convertFileSrc`, phạm vi
 * `$HOME/**` đã mở cho ảnh chèn) — không lệnh Rust mới; bản trình duyệt — `<input type="file">`.
 */
import { create } from 'zustand';

import { getLang, translate } from '../i18n';
import { isDesktop } from '../pick';
import { docPsd, LoiPsd } from './docPsd';
import { psdSangDesign, type BaoCaoPsd, type BoVePsd, type KetQuaNhapPsd } from './psdSangDesign';

export const DUOI_PSD = ['psd'];

/** Câu lỗi theo ngôn ngữ giao diện lúc ném — rơi vào ô `{loi}` của `cauLoiPsd`. Khoá tiếng Anh, bản VI ở
 *  `i18n.retouch.ts` (khối HM-RT-36). */
const tr = (text: string, vars?: Record<string, string | number>): string => translate(getLang(), text, vars);

/* ================================================================================================
 * STORE BÁO CÁO + TIẾN ĐỘ
 * ============================================================================================== */

interface TrangThaiNhapPsd {
  /** Báo cáo của lượt nhập gần nhất đang chờ người đọc — `null` = hộp đóng. */
  baoCao: BaoCaoPsd | null;
  /** Đang nhập: tên file + tiến độ theo lớp. */
  dangNhap: { ten: string; xong: number; tong: number } | null;
  datBaoCao(b: BaoCaoPsd | null): void;
  datDangNhap(d: TrangThaiNhapPsd['dangNhap']): void;
}

export const useNhapPsd = create<TrangThaiNhapPsd>((set) => ({
  baoCao: null,
  dangNhap: null,
  datBaoCao: (baoCao) => set({ baoCao }),
  datDangNhap: (dangNhap) => set({ dangNhap }),
}));

/* ================================================================================================
 * CHỌN FILE
 * ============================================================================================== */

export interface FilePsd {
  ten: string;
  bytes: Uint8Array;
}

/**
 * Hộp chọn một `.psd`. PHẢI gọi thẳng trong trình xử lý click (bản trình duyệt mở `<input>` trước mọi `await`).
 * Huỷ ⇒ `null`.
 */
export async function chonFilePsd(): Promise<FilePsd | null> {
  if (!isDesktop()) {
    const file = await new Promise<File | null>((xong) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = '.psd,image/vnd.adobe.photoshop';
      input.style.display = 'none';
      document.body.append(input);
      const het = (f: File | null): void => {
        input.remove();
        xong(f);
      };
      input.addEventListener('change', () => het(input.files?.[0] ?? null), { once: true });
      input.addEventListener('cancel', () => het(null), { once: true });
      input.click();
    });
    if (!file) return null;
    return { ten: file.name, bytes: new Uint8Array(await file.arrayBuffer()) };
  }
  const { open } = await import('@tauri-apps/plugin-dialog');
  const picked = await open({ multiple: false, filters: [{ name: 'Photoshop', extensions: DUOI_PSD }] });
  if (typeof picked !== 'string') return null;
  return { ten: picked.split(/[\\/]/).pop() ?? picked, bytes: await docDuongDan(picked) };
}

/** Byte của một file trên đĩa (bản cài) — giao thức `asset:`. */
export async function docDuongDan(path: string): Promise<Uint8Array> {
  const { convertFileSrc } = await import('@tauri-apps/api/core');
  const r = await fetch(convertFileSrc(path));
  if (!r.ok) throw new Error(tr('Could not read {path} (HTTP {status}).', { path, status: r.status }));
  return new Uint8Array(await r.arrayBuffer());
}

/** Đọc byte từ `File` (bản web) hoặc đường dẫn tuyệt đối (bản desktop) sang `FilePsd`. */
export async function docFilePsd(nguon: File | string): Promise<FilePsd> {
  if (typeof nguon === 'string') {
    return { ten: nguon.split(/[\\/]/).pop() ?? nguon, bytes: await docDuongDan(nguon) };
  }
  return { ten: nguon.name, bytes: new Uint8Array(await nguon.arrayBuffer()) };
}

/* ================================================================================================
 * CHUYỂN
 * ============================================================================================== */

/** Đọc + chuyển; ném `LoiPsd` (mã rõ) hoặc lỗi của bộ vẽ. */
export async function chuyenPsd(f: FilePsd, ve: BoVePsd, tienDo?: (xong: number, tong: number) => void): Promise<KetQuaNhapPsd> {
  const t0 = performance.now();
  const t = docPsd(f.bytes);
  const msDoc = Math.round(performance.now() - t0);
  const kq = await psdSangDesign(t, ve, { tenFile: f.ten, tienDo });
  kq.baoCao.msDoc = msDoc;
  return kq;
}

/** Câu người đọc được cho một lỗi nhập (khoá i18n + tham số). */
export function cauLoiPsd(e: unknown, ten: string): { cau: string; ts: Record<string, string | number> } {
  if (e instanceof LoiPsd) {
    const bang: Record<LoiPsd['ma'], string> = {
      khongPhaiPsd: '{ten} is not a Photoshop file.',
      psb: '{ten} is a Large Document (.psb) — save it as .psd in Photoshop, then import again.',
      cheDo: '{ten} is not in RGB mode — in Photoshop choose Image › Mode › RGB Color, save, then import again.',
      doSau: '{ten} is not 8-bit — in Photoshop choose Image › Mode › 8 Bits/Channel, save, then import again.',
      nen: '{ten} uses a compression this app cannot read.',
      quaLon: '{ten} is too large to import (over 30,000 px a side or 100 megapixels).',
      hong: '{ten} could not be read — the file may be damaged or incomplete.',
    };
    return { cau: bang[e.ma], ts: { ten } };
  }
  return { cau: '{ten} could not be imported: {loi}', ts: { ten, loi: e instanceof Error ? e.message : String(e) } };
}
