/**
 * KHUNG XEM của mặt nạ NGƯỜI (HM-AI-27): tô CHÍNH chuỗi PNG mà đường xuất nạp, đúng mẫu mà `chiSoMau`
 * chọn cho giây nguồn dưới đầu phát.
 *
 * Cùng phép với `engine/chuoiMatNa.ts › chuoiMatNaNguoi`, từng bước:
 *   1. mẫu k = `chiSoMau(chuoi, giây nguồn)` — CÙNG hàm mà `dauVaoXuat` dựng `-start_number`/`setpts` từ đó;
 *   2. che = 255 − người (giữ người), hay = người khi ĐẢO — `negate` bên đường xuất;
 *   3. mép mềm Gauss σ = feather·cao PNG ở KHỔ PNG, mép ảnh kéo dài (không phải trong suốt) — `gblur` trước
 *      `scale`; canvas `filter: blur()` coi ngoài mép là trong suốt nên tấm che được đệm bằng chính dải mép;
 *   4. phóng lên khung, tô ĐEN với độ đặc = che (canvas nằm TRÊN `<video>` — `overlay` của đường xuất).
 * Gate `check:cut:matnanguoi` đo IoU tấm che khung xem ↔ khung của file ra thật.
 *
 * NẠP ẢNH: `<img crossOrigin="anonymous">` qua giao thức asset (cùng đường B-roll: `asset://` trả CORS nên
 * đọc được pixel). Sổ ảnh có TRẦN (`TRAN_ANH`), đuổi mẫu xa đầu phát nhất; nạp trước `TRUOC` mẫu kế khi
 * đang phát. Mẫu k chưa về ⇒ vẽ mẫu gần nhất ĐÃ về (một nhịp 100 ms còn hơn một khung lộ nguyên hình), và
 * đánh thức vòng vẽ khi nó về. Tấm che dựng lại chỉ khi (mẫu, feather, đảo, khổ) đổi — khung phát giữa hai
 * mẫu (30/s so với 10/s) không dựng lại gì.
 */
import type { MatNa } from '../core/matNa';
import { chiSoMau, duongMau, type ChuoiMatNaNguoi } from '../core/matNaNguoi';

/** Trần ảnh giữ trong sổ — 64 mẫu = 6,4 s quanh đầu phát, ~64 × 512×288×4 B ≈ 38 MB giải mã. */
export const TRAN_ANH = 64;
/** Số mẫu nạp trước khi đang phát. */
export const TRUOC = 4;

type TrangThaiAnh = { img: HTMLImageElement; xong: boolean; loi: boolean };

/** Đường tệp → `src` nạp được (bản Tauri: `convertFileSrc`). Tiêm được để gate đo không cần Tauri. */
export type DoiDuong = (duong: string) => Promise<string | null>;

const doiDuongMacDinh: DoiDuong = async (duong) => {
  try {
    const core = await import(/* @vite-ignore */ '@tauri-apps/api/core');
    return core.convertFileSrc(duong);
  } catch {
    return null;
  }
};

/**
 * Tấm che (RGBA, RGB = 0, A = che) ở KHỔ PNG từ một ảnh xám đã nạp — THUẦN trên mảng, để gate so từng
 * pixel với tấm ffmpeg dựng. `nguoi` là kênh R của ảnh (PNG xám ⇒ R = G = B).
 */
export function tamCheTuAnhXam(nguoi: Uint8ClampedArray, dao: boolean): Uint8ClampedArray {
  const ra = new Uint8ClampedArray(nguoi.length);
  for (let i = 0; i < nguoi.length; i += 4) ra[i + 3] = dao ? nguoi[i] : 255 - nguoi[i];
  return ra;
}

export class VeCheNguoi {
  private readonly so = new Map<string, TrangThaiAnh>();
  private tho: HTMLCanvasElement | null = null;
  private dem: HTMLCanvasElement | null = null;
  private mem: HTMLCanvasElement | null = null;
  private khoa = '';

  constructor(
    private readonly danhThuc: () => void,
    private readonly doiDuong: DoiDuong = doiDuongMacDinh,
  ) {}

  /** Mẫu `k` đã nạp xong (hay `null`) — nạp nếu chưa có. */
  private lay(c: ChuoiMatNaNguoi, k: number): TrangThaiAnh | null {
    const duong = duongMau(c, k);
    let tt = this.so.get(duong);
    if (!tt) {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.decoding = 'async';
      tt = { img, xong: false, loi: false };
      const moi = tt;
      this.so.set(duong, moi);
      img.onload = () => {
        moi.xong = true;
        this.danhThuc();
      };
      img.onerror = () => {
        moi.loi = true;
      };
      void this.doiDuong(duong).then((src) => {
        if (src) img.src = src;
        else moi.loi = true;
      });
      this.don(c, k);
    }
    return tt.xong ? tt : null;
  }

  /** Giữ sổ dưới trần: đuổi mẫu xa `k` nhất. */
  private don(c: ChuoiMatNaNguoi, k: number): void {
    if (this.so.size <= TRAN_ANH) return;
    const xa = [...this.so.keys()]
      .map((d) => ({ d, cach: Math.abs(Number(/m_(\d+)\.png$/.exec(d)?.[1] ?? 0) - k) + (d.startsWith(c.mau.slice(0, c.mau.lastIndexOf('m_%06d'))) ? 0 : 1e9) }))
      .sort((a, b) => b.cach - a.cach);
    for (const { d } of xa.slice(0, this.so.size - TRAN_ANH)) {
      const tt = this.so.get(d);
      if (tt) tt.img.src = '';
      this.so.delete(d);
    }
  }

  /** Vẽ tấm che của mẫu cai quản `giayNguon` lên `ctx` ở `rect`. `dangPhat` ⇒ nạp trước vài mẫu. */
  ve(
    ctx: CanvasRenderingContext2D,
    m: MatNa,
    rect: { x: number; y: number; width: number; height: number },
    giayNguon: number,
    dangPhat = false,
  ): void {
    const c = m.chuoi;
    if (!c || rect.width <= 0 || rect.height <= 0) return;
    const k = chiSoMau(c, giayNguon);
    let dung = this.lay(c, k);
    let kDung = k;
    if (dangPhat) for (let i = 1; i <= TRUOC && k + i < c.n; i++) this.lay(c, k + i);
    // Chưa về ⇒ mẫu gần nhất đã về (lùi trước, rồi tới), trong ±5.
    for (let d = 1; !dung && d <= 5; d++) {
      for (const j of [k - d, k + d]) {
        if (dung || j < 0 || j >= c.n) continue;
        const tt = this.so.get(duongMau(c, j));
        if (tt?.xong) {
          dung = tt;
          kDung = j;
        }
      }
    }
    if (!dung) return;
    const sigma = m.feather * c.h;
    const khoa = `${c.key}#${kDung}|${m.dao ? 1 : 0}|${sigma.toFixed(3)}`;
    if (khoa !== this.khoa || !this.mem) {
      if (!this.dungTam(dung.img, c, !!m.dao, sigma)) return;
      this.khoa = khoa;
    }
    ctx.drawImage(this.mem!, rect.x, rect.y, rect.width, rect.height);
  }

  /** Dựng `mem` (tấm che đã làm mềm, khổ PNG). `false` khi canvas từ chối (pixel bị khoá…). */
  private dungTam(img: HTMLImageElement, c: ChuoiMatNaNguoi, dao: boolean, sigma: number): boolean {
    const w = c.w;
    const h = c.h;
    this.tho ??= document.createElement('canvas');
    const tho = this.tho;
    tho.width = w;
    tho.height = h;
    const tc = tho.getContext('2d', { willReadFrequently: true });
    if (!tc) return false;
    tc.clearRect(0, 0, w, h);
    tc.drawImage(img, 0, 0, w, h);
    let px: ImageData;
    try {
      px = tc.getImageData(0, 0, w, h);
    } catch {
      return false;
    }
    px.data.set(tamCheTuAnhXam(px.data, dao));
    tc.putImageData(px, 0, 0);

    this.mem ??= document.createElement('canvas');
    const mem = this.mem;
    mem.width = w;
    mem.height = h;
    const mc = mem.getContext('2d');
    if (!mc) return false;
    mc.clearRect(0, 0, w, h);
    if (sigma < 0.5) {
      mc.drawImage(tho, 0, 0);
      return true;
    }
    /* ĐỆM MÉP: `blur()` của canvas coi ngoài ảnh là TRONG SUỐT ⇒ dải mép ảnh nhạt đi (người chạm đáy khung
       lộ một dải nền). `gblur` của ffmpeg kéo dài mép. Đệm `p` px bằng chính hàng/cột mép rồi mới làm mờ. */
    const p = Math.ceil(sigma * 3);
    this.dem ??= document.createElement('canvas');
    const dem = this.dem;
    dem.width = w + 2 * p;
    dem.height = h + 2 * p;
    const dc = dem.getContext('2d');
    if (!dc) return false;
    dc.imageSmoothingEnabled = false;
    dc.clearRect(0, 0, dem.width, dem.height);
    dc.drawImage(tho, p, p);
    dc.drawImage(tho, 0, 0, w, 1, p, 0, w, p); // trên
    dc.drawImage(tho, 0, h - 1, w, 1, p, p + h, w, p); // dưới
    dc.drawImage(dem, p, 0, 1, h + 2 * p, 0, 0, p, h + 2 * p); // trái (gồm góc đã đệm)
    dc.drawImage(dem, p + w - 1, 0, 1, h + 2 * p, p + w, 0, p, h + 2 * p); // phải
    mc.filter = `blur(${sigma.toFixed(2)}px)`;
    mc.drawImage(dem, -p, -p);
    mc.filter = 'none';
    return true;
  }

  huy(): void {
    for (const tt of this.so.values()) tt.img.src = '';
    this.so.clear();
    for (const cv of [this.tho, this.dem, this.mem]) if (cv) cv.width = cv.height = 0;
    this.tho = this.dem = this.mem = null;
    this.khoa = '';
  }
}
