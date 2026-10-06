/**
 * TẦNG HOÀ TRỘN CỦA KHUNG XEM (HM-FC-11) — lớp phủ có chế độ hoà trộn phải trộn với HÌNH, không
 * phải với tấm trong suốt của canvas lớp phủ.
 *
 * VÌ SAO KHÔNG DÙNG `globalCompositeOperation` TRÊN CANVAS LỚP PHỦ: canvas ấy nằm TRÊN `<video>` và canvas
 * màu; bên trong nó chỉ có chữ/logo trên nền TRONG SUỐT, nên «screen» ở đó là screen với… không gì cả.
 * Thứ cần trộn là cả cái đang hiện dưới lớp: `<video>` (hoặc canvas màu WebGL) + phụ đề + mặt nạ + các lớp
 * nằm dưới. Việc ấy trình duyệt làm sẵn — CSS `mix-blend-mode` trên một phần tử trộn nó với mọi thứ đã
 * vẽ trước nó trong cùng ngữ cảnh chồng, ở khâu ghép của GPU: không đọc pixel về CPU, không vẽ khung
 * video lần hai.
 *
 * NÊN: vòng vẽ xin «ngòi» cho TỪNG lớp theo thứ tự chồng. Lớp Normal vẽ vào tầng Normal hiện tại (mặc
 * định: chính canvas lớp phủ — không lớp nào có chế độ thì không một canvas nào được tạo); lớp có chế độ
 * mở MỘT tầng mới mang `mix-blend-mode` = tên chế độ (`core/hoaTron.ts`); lớp Normal nằm TRÊN một lớp hoà
 * trộn mở tầng Normal mới — thứ tự chồng giữ nguyên như file ra (`thuTuGhepLop`). Phần vẽ sau mọi lớp
 * phủ (fade hình · màn chuyển cảnh) xin `choDuoi()` ⇒ luôn trên cùng, đúng chỗ `fade=` đứng trong chuỗi lọc.
 *
 * Tầng là canvas CÙNG KHỔ, CÙNG HỘP với canvas lớp phủ (`absolute inset-0 h-full w-full` trong một hộp
 * rỗng do React dựng — React không bao giờ đụng con của hộp ấy), không `z-index` (thứ tự DOM = thứ tự
 * chồng). Dùng lại giữa các khung; tầng thừa của khung trước bị xoá trắng một lần rồi ẩn.
 *
 * Công thức trình duyệt dùng = W3C Compositing (`αs·B(Cb, Cs) + (1 − αs)·Cb`; `plus-lighter` =
 * `min(1, Cb + αs·Cs)`) — CÙNG công thức mà đường xuất cài bằng `lut2` (engine/chuoiHoaTron.ts). Gate
 * `check:cut:hoatron` chụp khung Chrome thật và so với khung ffmpeg.
 */
import type { HoaTron } from '../core/hoaTron';

interface Khung {
  x: number;
  y: number;
  width: number;
  height: number;
}

export class TangHoaTron {
  private readonly tang: HTMLCanvasElement[] = [];
  private readonly ngoi: CanvasRenderingContext2D[] = [];
  /** Tầng còn nội dung từ khung trước — chỉ tầng ấy phải xoá khi thôi dùng. */
  private readonly coNoiDung: boolean[] = [];
  /** Số tầng phụ đã mở trong khung đang vẽ. */
  private daMo = 0;
  private chinh: CanvasRenderingContext2D | null = null;
  private hienTai: CanvasRenderingContext2D | null = null;
  private hienTaiLaTron = false;
  private khung: Khung = { x: 0, y: 0, width: 0, height: 0 };
  /** Ngòi LƯỜI của phần đuôi — chỉ mở tầng khi phần đuôi thật sự vẽ (xem `choDuoi`). */
  private duoiLuoi: CanvasRenderingContext2D | null = null;
  private duoiDaMo: CanvasRenderingContext2D | null = null;

  /** `hop` = hộp rỗng ngay sau canvas lớp phủ; vắng (jsdom, chưa mount) ⇒ mọi lớp vẽ lên canvas chính. */
  constructor(private readonly hop: () => HTMLElement | null) {}

  /** Đầu mỗi khung — `chinh` đã `save()` + `clip()` theo khung hình. */
  batDau(chinh: CanvasRenderingContext2D, khung: Khung): void {
    this.chinh = chinh;
    this.hienTai = chinh;
    this.hienTaiLaTron = false;
    this.daMo = 0;
    this.khung = khung;
    this.duoiDaMo = null;
  }

  /** Ngòi cho MỘT lớp phủ; `cheDo` null = Normal. */
  choLop(cheDo: HoaTron | null): CanvasRenderingContext2D {
    if (cheDo) return this.mo(cheDo);
    if (this.hienTaiLaTron) return this.mo(null);
    return this.hienTai ?? this.chinh!;
  }

  /**
   * Ngòi cho phần vẽ SAU mọi lớp phủ — một tầng Normal nằm trên cùng.
   *
   * LƯỜI khi lớp trên cùng là lớp hoà trộn: phần đuôi (fade hình, màn chuyển cảnh) chỉ vẽ ở vài khung, nên
   * mở sẵn một tầng mỗi khung là thêm một canvas trong suốt cho bộ ghép mà không vẽ gì. Ngòi trả về là một
   * `Proxy`: lần ĐẦU có ai chạm vào nó (đặt `globalAlpha`, gọi `save`…) thì tầng mới mở, rồi mọi phép đi thẳng
   * vào ngòi thật. Không ai chạm ⇒ không tầng nào.
   */
  choDuoi(): CanvasRenderingContext2D {
    if (!this.hienTaiLaTron) return this.hienTai ?? this.chinh!;
    if (!this.duoiLuoi) {
      const mo = (): CanvasRenderingContext2D => (this.duoiDaMo ??= this.mo(null));
      this.duoiLuoi = new Proxy({} as CanvasRenderingContext2D, {
        get: (_t, k) => {
          const g = mo();
          const v = Reflect.get(g, k, g) as unknown;
          return typeof v === 'function' ? (v as (...a: unknown[]) => unknown).bind(g) : v;
        },
        set: (_t, k, v) => Reflect.set(mo(), k, v),
      });
    }
    return this.duoiLuoi;
  }

  /** Cuối mỗi khung: trả `clip` của các tầng đã mở; tầng thôi dùng thì xoá trắng một lần rồi ẩn. */
  ket(): void {
    for (let i = 0; i < this.daMo; i++) this.ngoi[i].restore();
    for (let i = this.daMo; i < this.tang.length; i++) {
      if (!this.coNoiDung[i]) continue;
      this.ngoi[i].clearRect(0, 0, this.tang[i].width, this.tang[i].height);
      this.tang[i].style.display = 'none';
      this.coNoiDung[i] = false;
    }
  }

  /** Số tầng phụ đang mở — cho gate/bàn đo. */
  get soTang(): number {
    return this.daMo;
  }

  huy(): void {
    for (const c of this.tang) c.remove();
    this.tang.length = 0;
    this.ngoi.length = 0;
    this.coNoiDung.length = 0;
  }

  private mo(cheDo: HoaTron | null): CanvasRenderingContext2D {
    const hop = this.hop();
    const chinh = this.chinh!;
    if (!hop) return this.hienTai ?? chinh;
    const i = this.daMo;
    if (!this.tang[i]) {
      const c = document.createElement('canvas');
      /* Cùng hộp với canvas lớp phủ (`absolute inset-0 h-full w-full`) — viết thẳng kiểu, không qua lớp
         Tailwind: tầng sinh lúc chạy và trang đo của gate không nạp CSS của app. */
      c.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none';
      c.setAttribute('aria-hidden', 'true');
      const g = c.getContext('2d');
      if (!g) return this.hienTai ?? chinh;
      hop.appendChild(c);
      this.tang.push(c);
      this.ngoi.push(g);
      this.coNoiDung.push(false);
    }
    const c = this.tang[i];
    const g = this.ngoi[i];
    const w = chinh.canvas.width;
    const h = chinh.canvas.height;
    // Gán khổ là cấp lại bộ đệm (tự trắng) — chỉ khi khổ đổi thật; không thì xoá phần khung trước.
    if (c.width !== w || c.height !== h) {
      c.width = w;
      c.height = h;
    } else if (this.coNoiDung[i]) {
      g.clearRect(0, 0, w, h);
    }
    const css = cheDo ?? 'normal';
    if (c.style.mixBlendMode !== css) c.style.mixBlendMode = css;
    if (c.dataset.hoaTron !== css) c.dataset.hoaTron = css;
    if (c.style.display) c.style.display = '';
    g.save();
    g.beginPath();
    g.rect(this.khung.x, this.khung.y, this.khung.width, this.khung.height);
    g.clip();
    this.coNoiDung[i] = true;
    this.daMo += 1;
    this.hienTai = g;
    this.hienTaiLaTron = cheDo !== null;
    return g;
  }
}
