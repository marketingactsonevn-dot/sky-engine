/**
 * CLIP ẢNH — phần THUẦN (HM-AI-05): ảnh nào là ảnh, khung nào, khoá nào.
 *
 * Một ảnh thả vào Fast Cut thành một MP4 ngắn đúng khung (nền mờ hoặc viền đen) rồi đi vào thư viện
 * nguồn như mọi video — timeline, con dấu, xuất không biết nó từng là ảnh. File này chỉ trả lời ba
 * câu không cần đĩa: đuôi nào là ảnh, khung ra bao nhiêu điểm, và khoá file ra là gì. Phần bẩn (gọi
 * engine, chạy ffmpeg) ở `services/anhThanhClip.ts`; argv ở `engine/nenMo.ts`.
 */
import type { PreviewFraming, VideoAspectRatio } from '../types';
import { chan, type KieuNen } from '../engine/nenMo';

/**
 * Đuôi ẢNH engine đọc được — CÙNG bộ với `IMAGE_EXT` của `engine/server/service.py` (route
 * `/anh-clip` từ chối mọi đuôi khác). HEIC/RAW có ở đây vì engine giải mã chúng; sidecar ffmpeg thì
 * không, và đó là một trong ba lý do ảnh phải qua engine trước.
 */
export const DUOI_ANH = /\.(jpe?g|png|tiff?|webp|bmp|heic|heif|cr2|cr3|nef|arw)$/i;

export function laDuongAnh(duong: string): boolean {
  return DUOI_ANH.test(duong);
}

/** Khung của clip ảnh: theo video đầu tiên, hoặc một trong bốn tỉ lệ của khung xem trước. */
export type KhoClipAnh = 'nguon' | VideoAspectRatio;

/** Các nấc độ dài (giây) — nấc chứ không ô gõ, cùng lệ với nấc khổ/fps của hộp RENDER. */
export const GIAY_CLIP_ANH: readonly number[] = [2, 3, 4, 5, 6, 8, 10];
export const GIAY_CLIP_ANH_MAC_DINH = 4;

/** Kích thước gợi ý của video đầu tiên (khổ + fps theo probe) — `null` khi chưa có video nào. */
export interface VideoDau {
  width: number;
  height: number;
  fps?: number;
}

export interface KhungClipAnh {
  width: number;
  height: number;
  fps: number;
}

/** Trần cạnh dài: 4K dọc/ngang. Clip ảnh to hơn khung video lớn nhất của studio là phí đĩa. */
const TRAN_CANH_DAI = 3840;
/** Cạnh ngắn khi chưa có video nào để theo — 1080, đúng thứ mọi nền tảng gọi là 1080p. */
const CANH_NGAN_MAC_DINH = 1080;

const TI_LE: Record<VideoAspectRatio, [number, number]> = {
  '9:16': [9, 16],
  '16:9': [16, 9],
  '1:1': [1, 1],
  '4:5': [4, 5],
};

/**
 * KHUNG RA của clip ảnh. Bốn tỉ lệ lấy CẠNH NGẮN của video đầu (kẹp ≤ 2160) để clip ảnh nối vào
 * master 2160×3840 của Boss mà không bị phóng/hạ trong nhóm gộp; chưa có video thì 1080. `nguon`
 * lấy nguyên khổ probe của video đầu — probe nói khổ MÃ HOÁ, nên clip điện thoại mang cờ xoay có thể
 * báo ngược chiều; hộp chọn in khổ ra để Boss thấy trước khi bấm (và khung xem trước 9:16 là mặc định).
 */
export function khungClipAnh(kho: KhoClipAnh, videoDau: VideoDau | null): KhungClipAnh {
  const fps = videoDau?.fps && Number.isFinite(videoDau.fps) && videoDau.fps > 0 ? Math.min(60, videoDau.fps) : 30;
  if (kho === 'nguon' && videoDau && videoDau.width > 0 && videoDau.height > 0) {
    const k = Math.min(1, TRAN_CANH_DAI / Math.max(videoDau.width, videoDau.height));
    return { width: chan(videoDau.width * k), height: chan(videoDau.height * k), fps };
  }
  const tiLe: VideoAspectRatio = kho === 'nguon' ? '9:16' : kho;
  const ngan = videoDau && videoDau.width > 0 && videoDau.height > 0
    ? Math.min(2160, Math.min(videoDau.width, videoDau.height))
    : CANH_NGAN_MAC_DINH;
  const [a, b] = TI_LE[tiLe];
  const w = a <= b ? ngan : (ngan * a) / b;
  const h = a <= b ? (ngan * b) / a : ngan;
  const k = Math.min(1, TRAN_CANH_DAI / Math.max(w, h));
  return { width: chan(w * k), height: chan(h * k), fps };
}

/** Cạnh dài engine hạ ảnh về — đủ để ảnh chính (vừa khung) không bao giờ phải phóng to. */
export function canhChuanHoa(khung: KhungClipAnh): number {
  return Math.min(4096, Math.max(256, khung.width, khung.height));
}

/** Khung mặc định: khung xem trước của dự án (mặc định 9:16); khung «SOURCE» thì theo video đầu. */
export function khoMacDinh(framing: PreviewFraming, coVideo: boolean): KhoClipAnh {
  if (framing !== 'source') return framing;
  return coVideo ? 'nguon' : '9:16';
}

/**
 * KHOÁ file MP4 của clip ảnh: bản PNG đã chuẩn hoá (đường của nó ĐÃ mang khoá sha của engine — ảnh
 * gốc + mtime + cỡ + cạnh) cộng khung, fps, giây, kiểu nền và phiên bản argv. Cùng bộ ⇒ cùng tên ⇒
 * dựng lại là thừa; đổi bất kỳ món nào ⇒ tên mới, file cũ không bị ghi đè dưới chân dự án đang trỏ.
 * FNV-1a hai lượt (64 bit) — không cần mật mã, chỉ cần tất định và đồng bộ.
 */
export const PHIEN_BAN_CLIP_ANH = 1;

export function khoaClipAnh(anhChuanHoa: string, khung: KhungClipAnh, giay: number, nen: KieuNen): string {
  const tho = JSON.stringify([PHIEN_BAN_CLIP_ANH, anhChuanHoa, khung.width, khung.height,
    Number(khung.fps.toFixed(3)), Number(giay.toFixed(3)), nen]);
  const bam = (seed: number) => {
    let h = seed >>> 0;
    for (let i = 0; i < tho.length; i++) {
      h ^= tho.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h.toString(16).padStart(8, '0');
  };
  return bam(0x811c9dc5) + bam(0x9e3779b9);
}
