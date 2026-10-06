/**
 * KHUNG XEM của mặt nạ TỰ DO (HM-FC-24): tô CHÍNH «tấm che» của đường xuất lên canvas phủ video.
 *
 * Bốn hình cũ vẽ bằng nguyên thuỷ canvas + `ctx.filter = blur()` (xấp xỉ gblur của đường xuất). Hình tự
 * do không xấp xỉ: nó gọi `rasterCheTuDo` — hàm mà `services/matNaTuDoStage.ts` dùng để vẽ PNG cho ffmpeg
 * — rồi tô đen với độ đặc = che (canvas nằm TRÊN `<video>`, nên «phủ đen» là phép duy nhất nó làm được,
 * và cũng đúng là phép `overlay` của `chuoiMatNaTuDo` trong `engine/chuoiMatNa.ts`).
 *
 * Mép MỀM vẽ ở tối đa 768 px cạnh dài (cùng trần `VeMatNaLop`), mép SẮC ở tối đa 1920 (`CANH_TRAN_XEM_SAC`), rồi
 * `drawImage` phóng lên khung: ~9 ms/lần vẽ lại
 * (đo 640×360), NHỚ theo con dấu mặt nạ + khổ, nên khung phát không vẽ lại gì — chỉ cú kéo tay nắm mới
 * trả giá, một lần mỗi nhịp kéo.
 */
import { digestMatNa } from '../core/matNa';
import type { MatNa } from '../core/matNa';
import { rasterCheTuDo } from '../core/matNaTuDo';

export const CANH_TRAN_XEM = 768;
/**
 * Trần cho tấm che MÉP SẮC (`feather` 0) — R10, 24/09. Không có biến đổi khoảng cách nên rẻ: 2 ms ở 1280×720, 4 ms ở
 * 1920×1080 (đo node, `rasterCheTuDo`; mép mềm là 12 ms ở 768×432 và 32 ms ở 1280×720 — lý do của trần 768). Vẽ mép sắc ở
 * 768 rồi phóng lên là một dải mềm 2–3 điểm ảnh mà file ra không có: gate «xem thử ≡ file ra» ca «mnc-tudo-sac» 36,1 dB
 * (dưới ngưỡng 38 của đường `overlay`), vẽ ở khổ khung thật 47,2 dB.
 */
export const CANH_TRAN_XEM_SAC = 1920;

export class VeCheTuDo {
  private khoa = '';
  private tam: HTMLCanvasElement | null = null;

  ve(ctx: CanvasRenderingContext2D, m: MatNa, rect: { x: number; y: number; width: number; height: number }): void {
    if (rect.width <= 0 || rect.height <= 0) return;
    const co = Math.min(1, (m.feather > 0 ? CANH_TRAN_XEM : CANH_TRAN_XEM_SAC) / Math.max(rect.width, rect.height));
    const w = Math.max(1, Math.round(rect.width * co));
    const h = Math.max(1, Math.round(rect.height * co));
    const khoa = `${digestMatNa(m)}@${w}x${h}`;
    if (khoa !== this.khoa || !this.tam) {
      const tam = this.tam ?? document.createElement('canvas');
      tam.width = w;
      tam.height = h;
      const tc = tam.getContext('2d');
      if (!tc) return;
      const che = rasterCheTuDo(m, w, h);
      const anh = tc.createImageData(w, h);
      // RGB = 0 (đen), alpha = che — đúng tấm mà ffmpeg phủ lên hình.
      for (let i = 0; i < che.length; i++) anh.data[i * 4 + 3] = che[i];
      tc.putImageData(anh, 0, 0);
      this.tam = tam;
      this.khoa = khoa;
    }
    ctx.drawImage(this.tam, rect.x, rect.y, rect.width, rect.height);
  }

  huy(): void {
    if (this.tam) this.tam.width = this.tam.height = 0;
    this.tam = null;
    this.khoa = '';
  }
}
