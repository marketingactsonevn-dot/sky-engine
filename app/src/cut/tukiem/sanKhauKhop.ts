/**
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * SÂN KHẤU «XEM THỬ ≡ FILE RA» CHO NĂM HỌ R10 (24/09) — MỘT bộ ghép cho HAI người chạy
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 *
 * Gate `check:cut:xemthu:khop` (Chrome, `scripts/cut/chrome/ban-xemthu-khop.ts`) và biến thể `:app` (WKWebView,
 * `?kichban=xemthukhop`, `doXemThuKhop.ts`) cùng dựng khung xem của một ca bằng file NÀY, từ CÙNG dữ liệu ca
 * (`scripts/cut/chrome/caXemThuKhop.ts` › `canhCuaCa`). Không một dòng shader hay công thức nào chép sang đây: mỗi
 * bước gọi CHÍNH lớp của app —
 *   · tầng màu clip + lớp hiệu chỉnh (kể cả MẶT NẠ của lớp): `LopXemThuMau`;
 *   · tấm che TỰ DO của clip: `VeCheTuDo`;
 *   · B-roll có LUT: `MauBroll` (khung B-roll → LUT) rồi hộp cỡ `kichThuocKhungHinh` + vị trí `giaTriKenh`;
 *   · mặt nạ của lớp phủ: `VeMatNaLop`;
 *   · lớp hoà trộn: `TangHoaTron` + `hoaTronCua` (tầng CSS `mix-blend-mode`).
 * Chỉ THỨ TỰ vòng vẽ là theo `VideoPlayer.tsx` (khung lớp phủ: `save → clip → tang.batDau → tấm che clip → vòng lớp
 * phủ theo `thuTuLopPhu` → choLop → save → globalAlpha → vị trí/xoay → drawImage → restore → restore → tang.ket`) —
 * đúng khuôn trang đo khối E của `check:cut:hoatron`.
 *
 * ĐỌC KẾT QUẢ: `docRgb()` GHÉP bằng canvas 2D (nền/tầng màu rồi canvas lớp phủ, source-over) — đúng phép ghép Normal
 * của trình duyệt cho các phần tử chồng nhau, chạy được ở cả Chrome lẫn WKWebView. Có tầng HOÀ TRỘN thì phép ghép ấy
 * KHÔNG còn là đường app (app để bộ ghép CSS trộn) ⇒ `ve()` báo `soTang > 0` và người gọi phải chụp màn (Chrome: CDP
 * `Page.captureScreenshot`); WKWebView không có cửa chụp ⇒ ca hoà trộn là ⊘ ở biến thể `:app`.
 *
 * Mặt nạ HÌNH HỌC của clip (chữ nhật/elip/…) KHÔNG có ở đây: vòng vẽ app tô nó bằng một khối nội tuyến trong
 * `VideoPlayer.tsx` chứ không qua một hàm dùng lại được — `ve()` NÉM khi gặp, để không bao giờ đo một bản chép.
 */
import { LopXemThuMau, type CubeDaDoc, type NguonKhung, type ThongSoXemThu } from '../components/xemThuMau';
import { MauBroll } from '../components/mauBroll';
import { VeMatNaLop } from '../components/matNaLop';
import { VeCheTuDo } from '../components/veCheTuDo';
import { TangHoaTron } from '../components/tangHoaTron';
import { DEFAULT_IMAGE_HEIGHT_PERCENT, rotationOf } from '../components/overlayStage';
import { hoaTronCua } from '../core/hoaTron';
import { kichThuocKhungHinh, laCoDong } from '../core/coKhungHinh';
import { giaTriKenh } from '../core/duongCong';
import type { MatNa } from '../core/matNa';
import type { OverlayItem } from '../types';

/** Một cảnh cần vẽ — hình của `CanhXemThu` (`caXemThuKhop.ts`), cộng khung nguồn của từng B-roll. */
export interface CanhVe {
  now: number;
  thongSo: ThongSoXemThu;
  clipMatNa: MatNa | null;
  broll: Array<{ ov: OverlayItem; khung: NguonKhung; w: number; h: number }>;
}

/** Tầng màu có việc để vẽ không — `thongSoXemThu` trả `null` khi không ⇒ app KHÔNG dựng canvas màu, hiện thẳng `<video>`. */
export function coTangMau(ts: ThongSoXemThu | null): boolean {
  return !!ts && !!(ts.mau || ts.da || ts.lut || (ts.lop?.length ?? 0) > 0 || (ts.hieuUng?.length ?? 0) > 0);
}

export class SanKhauKhop {
  readonly san: HTMLDivElement;
  private readonly nenCv: HTMLCanvasElement;
  private readonly mauCv: HTMLCanvasElement;
  private readonly phuCv: HTMLCanvasElement;
  private readonly hop: HTMLDivElement;
  private readonly raCv: HTMLCanvasElement;
  private readonly lopMau: LopXemThuMau | null;
  private readonly mauBroll: MauBroll;
  private readonly matNaLop = new VeMatNaLop();
  private readonly cheTuDo = new VeCheTuDo();
  private readonly tang: TangHoaTron;
  private w = 0;
  private h = 0;
  private coMau = false;
  /** Lỗi `MauBroll` báo (context mất, LUT không nạp) — người gọi đọc để không đo một B-roll không màu mà không biết. */
  loiBroll = 0;

  constructor(cha: HTMLElement) {
    this.san = document.createElement('div');
    this.san.style.cssText = 'position:fixed;left:0;top:0;z-index:10;overflow:hidden;background:#000';
    this.nenCv = document.createElement('canvas');
    this.mauCv = document.createElement('canvas');
    this.phuCv = document.createElement('canvas');
    this.hop = document.createElement('div');
    for (const c of [this.nenCv, this.mauCv, this.phuCv]) c.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none';
    this.hop.style.cssText = 'position:absolute;inset:0;pointer-events:none';
    /* Thứ tự DOM = thứ tự chồng của `VideoPlayer`: nền (`<video>`) · canvas màu · canvas lớp phủ · hộp tầng hoà trộn. */
    this.san.append(this.nenCv, this.mauCv, this.phuCv, this.hop);
    cha.append(this.san);
    this.raCv = document.createElement('canvas');
    this.lopMau = LopXemThuMau.mo(this.mauCv);
    this.mauBroll = new MauBroll(() => { this.loiBroll += 1; });
    this.tang = new TangHoaTron(() => this.hop);
  }

  get songDuoc(): boolean {
    return !!this.lopMau;
  }

  /** Khổ sân khấu = khổ đo (px CSS, DPR 1). Khung hình phủ trọn sân ⇒ `rect` = cả sân (không viền đen). */
  datKho(w: number, h: number): void {
    this.w = w;
    this.h = h;
    this.san.style.width = `${w}px`;
    this.san.style.height = `${h}px`;
    for (const c of [this.nenCv, this.phuCv, this.raCv]) {
      c.width = w;
      c.height = h;
    }
  }

  /** Nạp cube cho B-roll vào CHÍNH bộ nhớ LUT của `MauBroll` (nó tự nạp qua IPC ở app — bàn đo không có IPC). */
  napCubeBroll(id: string, cube: CubeDaDoc | null): void {
    (this.mauBroll as unknown as { cubes: Map<string, CubeDaDoc | null> }).cubes.set(id, cube);
  }

  /**
   * Vẽ một cảnh. `nen` = khung của clip (canvas mang đúng byte RGB, hay `<video>` đã tua); `caoNen` = chiều cao nguồn
   * (thước σ của mịn da). Trả số tầng hoà trộn đã mở — `> 0` ⇒ `docRgb` KHÔNG phải đường app, phải chụp màn.
   */
  ve(
    canh: CanhVe,
    nen: NguonKhung,
    caoNen: number,
    cubes: ReadonlyMap<string, CubeDaDoc | null>,
    /** Ép đi tầng màu dù cảnh không có gì để nhuộm — SÀN của phép co (một vòng YCbCr ↔ RGB + `F_YUV`), như ca «san». */
    epTangMau = false,
  ): { soTang: number; coMau: boolean } {
    const { w, h } = this;
    const rect = { x: 0, y: 0, width: w, height: h };
    /* NỀN: `<video>` của app. Bàn đo tô nó lên canvas nền để ảnh chụp màn có đúng lớp dưới cùng. */
    const n2 = this.nenCv.getContext('2d') as CanvasRenderingContext2D;
    n2.drawImage(nen as CanvasImageSource, 0, 0, w, h);
    /* TẦNG MÀU: đúng `LopXemThuMau.datThongSo` + `ve` mà `VideoPlayer` gọi; không gì để vẽ ⇒ canvas màu ẩn. */
    this.coMau = epTangMau || coTangMau(canh.thongSo);
    this.mauCv.style.display = this.coMau ? '' : 'none';
    if (this.coMau) {
      if (!this.lopMau) throw new Error('không có WebGL2 cho tầng màu');
      const ts = canh.thongSo;
      this.lopMau.datThongSo(ts, ts.lut ? (cubes.get(ts.lut.id) ?? null) : null, cubes);
      if (!this.lopMau.ve(nen, caoNen)) throw new Error('LopXemThuMau.ve trả false');
    }
    /* LỚP PHỦ: khung vẽ của `VideoPlayer` — xem khối đầu file. */
    const ctx = this.phuCv.getContext('2d') as CanvasRenderingContext2D;
    ctx.clearRect(0, 0, w, h);
    ctx.save();
    ctx.beginPath();
    ctx.rect(rect.x, rect.y, rect.width, rect.height);
    ctx.clip();
    this.tang.batDau(ctx, rect);
    if (canh.clipMatNa) {
      if (canh.clipMatNa.hinh !== 'tuDo') throw new Error(`mặt nạ clip hình «${canh.clipMatNa.hinh}» chưa có trong bàn đo (khối nội tuyến của VideoPlayer)`);
      this.cheTuDo.ve(ctx, canh.clipMatNa, rect);
    }
    for (const { ov, khung, w: bw, h: bh } of canh.broll) {
      const c = this.tang.choLop(hoaTronCua(ov));
      c.save();
      const tCong = canh.now - ov.startTime;
      c.globalAlpha = Math.min(1, Math.max(0, giaTriKenh(ov.duongCong, 'mo', tCong, ov.opacity ?? 1)));
      const posX = rect.x + (giaTriKenh(ov.duongCong, 'x', tCong, ov.positionX) / 100) * rect.width;
      const posY = rect.y + (giaTriKenh(ov.duongCong, 'y', tCong, ov.positionY) / 100) * rect.height;
      const xoay = giaTriKenh(ov.duongCong, 'xoay', tCong, rotationOf(ov));
      if (xoay !== 0) {
        c.translate(posX, posY);
        c.rotate((xoay * Math.PI) / 180);
        c.translate(-posX, -posY);
      }
      const { w: tw, h: th } = kichThuocKhungHinh(
        giaTriKenh(ov.duongCong, 'co', tCong, ov.heightPercent ?? DEFAULT_IMAGE_HEIGHT_PERCENT),
        ov.luatCo, rect.width, rect.height, bw / bh, laCoDong(ov),
      );
      const hinh = this.mauBroll.ve(khung as HTMLVideoElement, ov, () => {});
      const box = { x: posX - tw / 2, y: posY - th / 2, w: tw, h: th };
      this.matNaLop.ve(c, ov.matNa, box, (g) => g.drawImage(hinh, box.x, box.y, box.w, box.h));
      c.restore();
    }
    ctx.restore();
    this.tang.ket();
    return { soTang: this.tang.soTang, coMau: this.coMau };
  }

  /**
   * Khung đang hiện, RGB24 hàng trên trước — ghép Normal bằng canvas 2D. PHẢI gọi trong CÙNG tác vụ với `ve()`:
   * canvas màu mở `preserveDrawingBuffer: false` như app.
   */
  docRgb(): Uint8Array {
    const { w, h } = this;
    const g = this.raCv.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
    g.globalCompositeOperation = 'source-over';
    g.drawImage(this.coMau ? this.mauCv : this.nenCv, 0, 0, w, h);
    g.drawImage(this.phuCv, 0, 0, w, h);
    const d = g.getImageData(0, 0, w, h).data;
    const rgb = new Uint8Array(w * h * 3);
    for (let i = 0, j = 0; i < d.length; i += 4, j += 3) {
      rgb[j] = d[i];
      rgb[j + 1] = d[i + 1];
      rgb[j + 2] = d[i + 2];
    }
    return rgb;
  }

  /** Hộp sân khấu trên trang (px CSS) — người lái Chrome chụp đúng vùng này. */
  hopTrenTrang(): { x: number; y: number; w: number; h: number } {
    const r = this.san.getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, h: r.height };
  }
}

/** Canvas mang ĐÚNG byte RGB24 (hàng trên trước) — khung nguồn của vế ảnh. */
export function canvasTuRgb(rgb: Uint8Array, w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const x = c.getContext('2d') as CanvasRenderingContext2D;
  const anh = x.createImageData(w, h);
  for (let i = 0, j = 0; i < rgb.length; i += 3, j += 4) {
    anh.data[j] = rgb[i];
    anh.data[j + 1] = rgb[i + 1];
    anh.data[j + 2] = rgb[i + 2];
    anh.data[j + 3] = 255;
  }
  x.putImageData(anh, 0, 0);
  return c;
}

/**
 * TUA LÚC DỪNG một thẻ `<video>` tới `giay`, đi qua `tuGiay` trước (tua tới chỗ đang đứng thì không trình khung mới), chờ
 * `seeked` + rVFC (khung THẬT đã lên) như khung xem khi đang dừng. `rvfc: false` = rVFC không về trong 3 s — rơi về
 * `seeked` + `readyState ≥ 2`, người gọi in ra chứ không giấu.
 */
export async function tuaDungThe(v: HTMLVideoElement, giay: number, tuGiay: number): Promise<{ rvfc: boolean; mediaTime: number | null }> {
  v.pause();
  const toi = async (g: number): Promise<{ rvfc: boolean; mediaTime: number | null }> => {
    let rvfc = false;
    let mediaTime: number | null = null;
    const khung = new Promise<void>((ok) => {
      const hen = setTimeout(ok, 3000);
      v.requestVideoFrameCallback((_b, meta) => { clearTimeout(hen); rvfc = true; mediaTime = meta.mediaTime; ok(); });
    });
    const daSeek = new Promise<void>((ok) => v.addEventListener('seeked', () => ok(), { once: true }));
    v.currentTime = g;
    await daSeek;
    await khung;
    for (let i = 0; i < 50 && (v.readyState < 2 || v.seeking); i += 1) await new Promise((r) => setTimeout(r, 20));
    return { rvfc, mediaTime };
  };
  if (Math.abs(v.currentTime - tuGiay) > 0.02) await toi(tuGiay);
  return toi(giay);
}
