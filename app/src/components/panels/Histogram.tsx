/**
 * HISTOGRAM — thứ duy nhất trong panel đọc PIXEL chứ không đọc tham số.
 *
 * Nó nhận `photo.afterUrl ?? photo.beforeUrl` (`App.tsx`, prop `src` của panel — lệch sổ đã sửa ở
 * HM-RT-02), tức là đúng tấm JPEG proxy 1600px mà `POST /preview` vừa trả về
 * (đo trên máy này: 292 KB, 28 ms cho bản identity). Không phải ảnh gốc 44.8 MP — đọc 44.8
 * triệu pixel trong JS để vẽ một hình cao 80px là trả giá vô nghĩa, và hình dạng biểu đồ của
 * proxy và của bản gốc là như nhau ở mức 64 bin.
 *
 * ==========================================================================================
 * VÌ SAO 64 BIN CHỨ KHÔNG PHẢI 256
 * ==========================================================================================
 * Biểu đồ này rộng chừng 320px. 256 bin là chưa tới 1.3px một cột — nhiễu lấy mẫu đọc ra
 * thành răng cưa và người xem tưởng đó là dữ liệu. 64 bin cho 5px một cột: đủ để thấy ảnh
 * đang lệch tối hay lệch sáng, đủ để thấy vệt cháy ở đầu phải, và không vẽ ra thứ không có.
 *
 * ==========================================================================================
 * `screen`, VÀ VÌ SAO ĐÂY LÀ CHỖ DUY NHẤT TRONG APP DÙNG MÀU KHÔNG PHẢI TOKEN
 * ==========================================================================================
 * Ba kênh chồng lên nhau ở `globalCompositeOperation = 'screen'`: chỗ cả ba cùng cao thì ra
 * trắng, chỗ đỏ và lục chồng nhau thì ra vàng — đúng như cách ánh sáng cộng lại, và đúng như
 * mọi phần mềm ảnh khác vẽ. Kênh đỏ phải màu đỏ; đó là DỮ LIỆU, không phải quyết định thiết
 * kế, nên nó không đi qua token màu và không được lấy ra dùng cho bất cứ thứ gì khác.
 *
 * Đỉnh cao nhất bỏ qua bin đầu và bin cuối khi tìm giá trị chuẩn hoá: một tấm chân dung nền
 * đen hay nền trắng có một cột cháy ở mép cao gấp hai mươi lần phần còn lại, và chuẩn hoá
 * theo nó là dí toàn bộ biểu đồ xuống thành một đường thẳng.
 *
 * ==========================================================================================
 * BA HÀNG DƯỚI BIỂU ĐỒ — thước tông, số trung bình R/G/B, và thông số chụp
 * ==========================================================================================
 * Cả ba đều là DỮ LIỆU ĐO ĐƯỢC, không hàng nào là trang trí:
 *
 *   thước tông      đâu là vùng tối, đâu là vùng sáng — để mắt không phải suy ra từ chiều trục.
 *   AVG R/G/B       trung bình từng kênh trên thang 0…255, cùng thang mà nhóm Levels ngay bên
 *                   dưới đang gõ. Nó là cách đọc SẮC ÁM: R 141 / G 128 / B 118 nói ngay rằng
 *                   ảnh ngả ấm, còn hình dạng ba đường chồng nhau thì không nói được điều đó.
 *                   Nhãn ghi rõ "AVG" vì trong Lightroom ba con số ở vị trí này là pixel DƯỚI
 *                   CON TRỎ; panel này không với tới con trỏ trên khung ảnh, nên nếu không nói
 *                   rõ là trung bình thì người dùng sẽ đọc nhầm sang thứ khác.
 *   thông số chụp   ISO · tiêu cự · khẩu · tốc độ, rồi máy · ống. Xem khối ghi chú dưới.
 *
 * ==========================================================================================
 * TRƯỜNG THIẾU THÌ BIẾN MẤT, KHÔNG BAO GIỜ THÀNH "ISO 0" HAY "f/0.0"
 * ==========================================================================================
 * Đây là lỗi trong chính ảnh chụp màn hình tham chiếu người dùng gửi, và nó là một lỗi NGHIÊM
 * TRỌNG chứ không phải xấu: "f/0.0" đọc ra là một con số, tức là dữ liệu; chỗ trống mới đọc ra
 * là "không có dữ liệu". Ống kính thủ công không ghi khẩu, ảnh quét không có ISO, PNG xuất từ
 * phần mềm thiết kế không có gì cả — cả ba đều bình thường.
 *
 * Nguồn ưu tiên là `analysis.exif_summary`, chuỗi engine đã dựng sẵn trong `retouch/exif.py`
 * và ĐÃ bỏ trường thiếu. Chỉ khi chuỗi đó vắng mặt (bản engine cũ) thì mới dựng lại tại đây,
 * theo đúng luật đó. Một nguồn quyết định, một bản sao lùi — không phải hai bảng luật.
 *
 * KHÔNG CÓ EXIF NÀO CẢ thì hàng này rơi về sự thật của chính FILE: định dạng · số pixel ·
 * megapixel, ba thứ luôn đo được từ ảnh đang mở. Và nếu đến `analysis` cũng chưa về thì hàng
 * biến mất hẳn — không có ô giữ chỗ, không có gạch ngang giả.
 *
 * ==========================================================================================
 * HAI TAM GIÁC CẢNH BÁO CHÁY / BẾT Ở HAI GÓC TRÊN (VIEW-01)
 * ==========================================================================================
 * ĐÈN của chúng đếm ngay trong vòng lặp pixel mà `measure` VỐN ĐÃ CHẠY (hai phép so mỗi pixel của
 * bản 320 px, theo đúng `laChay` / `laBet` của lớp phủ — ngưỡng đo ở `lib/canhBaoClip.ts`); MÀU của
 * đèn cháy đọc từ bin THÔ 254…255 từng kênh, TRƯỚC khi `smooth` kẹp biên và xoá mất chúng. Không
 * giải mã thêm, không vòng lặp pixel thứ hai.
 * ĐÈN LÀ TÍN HIỆU CẤP VÙNG, LỚP PHỦ LÀ TỪNG PIXEL: bản 320 px là bản THU NHỎ ~5× của tấm xem thử
 * nên đốm bắt sáng vài pixel hoà vào lân cận và không bật đèn (đo 18/09 trên Chrome thật: tấm đối
 * chứng có 1 602 px = 0,094 % khung chạm trần, rải thành đốm — đèn TẮT, lớp phủ vẫn tô đúng từng
 * đốm khi bật). Cố ý: đốm bắt sáng trong mắt có ở MỌI tấm chân dung studio — một cái đèn sáng vì
 * nó là cái đèn không nói gì.
 * BẤM thì bật/tắt lớp phủ trên khung xem (`LopCanhBaoClip`) qua `useCanhBaoClipStore` — cờ PHIÊN,
 * không vào công thức, không bao giờ vào bản xuất. Hai tín hiệu tách bạch: tam giác TÔ MÀU = ảnh
 * đang có vùng chạm biên (màu = kênh nào); nút LÕM = lớp phủ đang bật (§Q5 «lõm = đang bật»).
 * Nút nằm `absolute` trong ô biểu đồ nên khối `sticky` không đổi chiều cao — xem bài `h-4` bên dưới.
 * `SAMPLE_WIDTH` KHÔNG đổi: nâng mẫu đã đo là vô ích (trễ 0,0 EV ở 6/6 ảnh thật).
 */
import React from 'react';
import { cn } from '../ui/cn';
import { LOP_DOAN_CHON } from '../ui';
import { useT } from '../../lib/i18n';
import { denClip, laBet, laChay, tiLeClip, type TiLeClip } from '../../lib/canhBaoClip';
import { useCanhBaoClipStore, type BenClip } from '../../store/useCanhBaoClipStore';
import { Focus, Radar } from 'lucide-react';
import { Scopes } from '../scope/Scopes';
import { useScopeStore } from '../../store/useScopeStore';
import { useVungNetStore } from '../../store/useVungNetStore';

const BINS = 256;
/**
 * Nhân làm mượt, 5 điểm, dạng chuông rời rạc [1,4,6,4,1]/16 (nhị thức).
 *
 * 256 bin thô còn GẤP KHÚC HƠN 64 bin, không phải ít hơn — đo trên kênh đỏ của proxy: góc gấp
 * trung bình 21.2° ở 256 bin thô so với 11.1° ở 64 bin. Lý do là nhiễu lấy mẫu: bin càng hẹp
 * thì số đếm mỗi bin càng nhỏ và dao động tương đối càng lớn.
 *
 * Nên tăng độ phân giải PHẢI đi kèm làm mượt. 256 bin + nhân này cho 6.7° — mượt hơn hẳn bản
 * 64 bin mà vẫn giữ nguyên hình dạng thật của phân bố, vì đây là lọc thông thấp trên trục sáng
 * chứ không phải vẽ lại đường cong theo ý mình.
 */
const SMOOTH = [1, 4, 6, 4, 1];
/** Bề rộng lấy mẫu. 320px là quá đủ cho 64 bin và đọc xong trong khoảng một mili giây. */
const SAMPLE_WIDTH = 320;
/** Kênh R · G · B. Xem ghi chú đầu file: đây là dữ liệu, không phải màu giao diện. */
export const CHANNEL_COLORS = ['rgb(232,60,60)', 'rgb(60,208,110)', 'rgb(70,130,246)'];
const CHANNEL_LABELS = ['R', 'G', 'B'];

type Status = 'empty' | 'loading' | 'ready' | 'blocked';

export interface HistogramProps {
  /** `photo.afterUrl ?? photo.beforeUrl` — ảnh ĐÃ chỉnh đang hiện. `null` khi chưa mở ảnh nào. */
  src?: string | null;
  /**
   * `photo.analysis` NGUYÊN KHỐI, không phải một trường đã bóc sẵn.
   *
   * Kiểu là `Record<string, unknown>` chứ không phải `Analysis`, và đó là chủ ý: `Analysis`
   * bên `lib/types.ts` khai `[extra: string]: unknown`, nên `analysis.exif` tới đây là
   * `unknown` dù có import kiểu thật đi nữa. Nhận thẳng dạng lỏng rồi tự kiểm từng trường thì
   * người gọi viết đúng một dòng `analysis={analysis}` và KHÔNG phải ép kiểu ở đầu bên kia.
   */
  analysis?: Record<string, unknown> | null;
  className?: string;
}

/** Ba mảng 256 phần tử đã làm mượt, kèm trung bình 0…255 chưa làm mượt của từng kênh, kèm số đo
 *  chạm sàn / chạm trần của đèn cảnh báo (đếm trong cùng vòng lặp + bin THÔ — làm mượt xong là mất). */
interface Sample {
  bins: number[][];
  mean: [number, number, number];
  clip: TiLeClip;
}

function measure(image: HTMLImageElement): Sample | null {
  const scale = Math.min(1, SAMPLE_WIDTH / (image.naturalWidth || SAMPLE_WIDTH));
  const width = Math.max(1, Math.round((image.naturalWidth || SAMPLE_WIDTH) * scale));
  const height = Math.max(1, Math.round((image.naturalHeight || SAMPLE_WIDTH) * scale));

  const off = document.createElement('canvas');
  off.width = width;
  off.height = height;
  const ctx = off.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(image, 0, 0, width, height);

  let data: Uint8ClampedArray;
  try {
    data = ctx.getImageData(0, 0, width, height).data;
  } catch {
    /* Canvas bị nhiễm bẩn: ảnh đến từ origin khác mà không kèm CORS. Engine trả
       `Access-Control-Allow-Origin: *` nên đường đi thật không rơi vào đây, nhưng một
       `<img>` không có `crossOrigin` thì vẫn nhiễm bẩn — nói ra thay vì vẽ bừa. */
    return null;
  }

  const bins = [new Array<number>(BINS).fill(0), new Array<number>(BINS).fill(0), new Array<number>(BINS).fill(0)];
  /* Trung bình cộng ngay trong vòng lặp có sẵn, KHÔNG suy từ bin: bin đã bị làm mượt (và làm
     mượt có kẹp chỉ số ở hai biên, tức là lệch nhẹ ở đen tuyệt đối và trắng tuyệt đối). Cộng
     thẳng ở đây là con số đúng và tốn thêm ba phép cộng trên mỗi pixel của bản 320px. */
  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  /* Đèn cảnh báo (VIEW-01): đếm pixel CHÁY / BẾT theo đúng định nghĩa của lớp phủ, trong CHÍNH vòng
     lặp này — «cả ba kênh nằm sàn» không suy được từ ba mảng bin độc lập. */
  let soChay = 0;
  let soBet = 0;
  for (let i = 0; i < data.length; i += 4) {
    sumR += data[i];
    sumG += data[i + 1];
    sumB += data[i + 2];
    if (laChay(data[i], data[i + 1], data[i + 2])) soChay += 1;
    else if (laBet(data[i], data[i + 1], data[i + 2])) soBet += 1;
    bins[0][(data[i] * BINS) >> 8] += 1;
    bins[1][(data[i + 1] * BINS) >> 8] += 1;
    bins[2][(data[i + 2] * BINS) >> 8] += 1;
  }

  const count = Math.max(1, data.length / 4);
  return { bins: bins.map(smooth), mean: [sumR / count, sumG / count, sumB / count], clip: tiLeClip(bins, count, soChay, soBet) };
}

/** Chập với `SMOOTH`, biên giữ nguyên bằng cách kẹp chỉ số. */
function smooth(bin: number[]): number[] {
  const half = (SMOOTH.length - 1) / 2;
  const weight = SMOOTH.reduce((a, b) => a + b, 0);
  return bin.map((_, i) => {
    let sum = 0;
    for (let k = 0; k < SMOOTH.length; k += 1) {
      const j = Math.min(bin.length - 1, Math.max(0, i + k - half));
      sum += bin[j] * SMOOTH[k];
    }
    return sum / weight;
  });
}

function paint(canvas: HTMLCanvasElement, bins: number[][]): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const dpr = window.devicePixelRatio || 1;
  const cssWidth = canvas.clientWidth || 1;
  const cssHeight = canvas.clientHeight || 1;
  /* CHỈ gán khi KHÁC. Gán `canvas.width` là xoá và cấp phát lại toàn bộ bitmap, kể cả khi
     gán đúng giá trị cũ — và hàm này chạy mỗi khung preview. `setTransform` + `clearRect` ngay
     dưới đã lo phần dọn dẹp, nên phép gán này không mang thêm ý nghĩa nào. */
  const pxWidth = Math.round(cssWidth * dpr);
  const pxHeight = Math.round(cssHeight * dpr);
  if (canvas.width !== pxWidth || canvas.height !== pxHeight) {
    canvas.width = pxWidth;
    canvas.height = pxHeight;
  }

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cssWidth, cssHeight);

  /* Đỉnh chuẩn hoá bỏ qua hai bin ngoài cùng — xem ghi chú đầu file. */
  let peak = 1;
  for (const channel of bins) {
    for (let i = 1; i < BINS - 1; i += 1) peak = Math.max(peak, channel[i]);
  }

  ctx.globalCompositeOperation = 'screen';
  const step = cssWidth / (BINS - 1);

  bins.forEach((channel, index) => {
    const y = (i: number) => cssHeight - Math.min(1, channel[i] / peak) * cssHeight;

    ctx.beginPath();
    ctx.moveTo(0, cssHeight);
    ctx.lineTo(0, y(0));
    /* Nối bằng đường cong bậc hai qua TRUNG ĐIỂM hai bin liền nhau, với chính đỉnh bin làm điểm
       điều khiển. Nối thẳng thì mỗi bin để lại một góc nhọn — ở 256 bin là 256 góc nhọn, và đó
       chính là vẻ "thô cứng, sắc cạnh". Cách này chỉ đổi cách VẼ, không đổi số liệu: đường cong
       vẫn đi qua trung điểm giữa mọi cặp bin. */
    for (let i = 0; i < BINS - 1; i += 1) {
      ctx.quadraticCurveTo(i * step, y(i), (i + 0.5) * step, (y(i) + y(i + 1)) / 2);
    }
    ctx.lineTo(cssWidth, y(BINS - 1));
    ctx.lineTo(cssWidth, cssHeight);
    ctx.closePath();
    ctx.fillStyle = CHANNEL_COLORS[index];
    ctx.fill();
  });

  ctx.globalCompositeOperation = 'source-over';
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   THÔNG SỐ CHỤP — đọc lỏng, và mọi trường thiếu đều BIẾN MẤT
   ══════════════════════════════════════════════════════════════════════════════════════════ */

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Chuỗi đã cắt khoảng trắng, hoặc rỗng. Rỗng ⇒ không hiện. */
function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

/**
 * Số DƯƠNG hữu hạn, hoặc `null`.
 *
 * Ngưỡng "> 0" chính là chỗ chặn "ISO 0" và "f/0.0": Pillow trả 0 cho một thẻ có mặt nhưng
 * rỗng, và 0 là giá trị KHÔNG THỂ CÓ cho cả bốn thông số này (ISO, tiêu cự, khẩu, tốc độ).
 */
function positive(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;
}

/** `1/125s` chứ không phải `0.008` — cách nhiếp ảnh viết. Bản sao lùi của `exif._shutter`. */
function shutterText(seconds: number): string {
  return seconds >= 1 ? `${Number(seconds.toFixed(2))}s` : `1/${Math.round(1 / seconds)}s`;
}

/**
 * ISO · tiêu cự · khẩu · tốc độ.
 *
 * `exif_summary` của engine thắng khi có, vì luật bỏ-trường-thiếu chỉ nên sống ở MỘT chỗ
 * (`retouch/exif.py`). Nhánh dưới chỉ chạy với bản engine chưa có trường đó.
 */
function shotTokens(exif: Record<string, unknown>, summary: string): string[] {
  if (summary) return summary.split('·').map((part) => part.trim()).filter(Boolean);

  const out: string[] = [];
  const iso = positive(exif.iso);
  if (iso) out.push(`ISO ${Math.round(iso)}`);
  const focal = positive(exif.focal_mm);
  if (focal) out.push(`${Number(focal.toFixed(1))}mm`);
  const aperture = positive(exif.aperture);
  if (aperture) out.push(`f/${Number(aperture.toFixed(1))}`);
  const shutter = text(exif.shutter);
  const shutterSeconds = positive(exif.shutter_s);
  if (shutter) out.push(shutter);
  else if (shutterSeconds) out.push(shutterText(shutterSeconds));
  return out;
}

/** Máy · ống. Hai trường độc lập — thiếu một cái thì cái kia vẫn hiện. */
function gearTokens(exif: Record<string, unknown>): string[] {
  return [text(exif.camera), text(exif.lens)].filter(Boolean);
}

/**
 * Sự thật của chính FILE, dùng khi không có một thông số chụp nào.
 *
 * Ba thứ này luôn đo được từ ảnh đang mở nên chúng không bao giờ là con số bịa: định dạng do
 * Pillow đọc ra, còn số pixel và megapixel là của bản gốc, do `/analyze` trả về.
 */
function fileTokens(analysis: Record<string, unknown>, exif: Record<string, unknown>): string[] {
  const out: string[] = [];
  const format = text(exif.format);
  if (format) out.push(format);
  const width = positive(analysis.width);
  const height = positive(analysis.height);
  if (width && height) out.push(`${Math.round(width)} × ${Math.round(height)}`);
  /* Ngưỡng 0.05 vì `toFixed(1)` dưới mức đó in ra "0.0 MP" — lại đúng cái bẫy "một con số bằng
     0 đọc ra là dữ liệu". Ảnh 100×100 (0.01 MP) hay ảnh thử 1×1 rơi vào đây, và với chúng thì
     token số pixel ngay bên cạnh đã nói đủ. */
  const mp = positive(analysis.mp);
  if (mp && mp >= 0.05) out.push(`${mp.toFixed(1)} MP`);
  return out;
}

/** Một hàng token ngăn bằng dấu `·`. Dấu ngăn là `ink-mute` để nó lùi sau con số. */
function TokenRow({ tokens, className, title }: { tokens: string[]; className?: string; title?: string }) {
  return (
    <div className={cn('flex min-w-0 items-baseline gap-1.5 overflow-hidden', className)} title={title}>
      {tokens.map((token, index) => (
        <React.Fragment key={token}>
          {index > 0 ? (
            <span aria-hidden="true" className="shrink-0 text-ink-mute">
              ·
            </span>
          ) : null}
          <span className="whitespace-nowrap">{token}</span>
        </React.Fragment>
      ))}
    </div>
  );
}

/**
 * Một tam giác cảnh báo ở góc trên ô biểu đồ. `mau` = đèn (ảnh có vùng chạm biên không, kênh nào);
 * `bat` = lớp phủ trên khung xem đang bật (nút lõm). Vùng bấm 24 px (`size-6`), hình 10 px.
 */
function NutClip({
  ben,
  mau,
  bat,
  onToggle,
  ten,
  moTa,
}: {
  ben: BenClip;
  /** `undefined` = đèn tắt (chỉ viền) · `null` = sáng, tô bằng mực · chuỗi = sáng, màu kênh — là DỮ LIỆU. */
  mau: string | null | undefined;
  bat: boolean;
  onToggle: () => void;
  ten: string;
  moTa: string;
}) {
  return (
    <button
      type="button"
      data-clip-nut={ben}
      data-clip-den={mau === undefined ? 'tat' : 'sang'}
      aria-pressed={bat}
      aria-label={ten}
      title={moTa}
      onClick={onToggle}
      className={cn(
        'absolute top-1 flex size-6 items-center justify-center rounded-chip transition-colors',
        ben === 'lo' ? 'left-1' : 'right-1',
        mau === undefined ? 'text-ink-mute hover:text-ink' : 'text-ink',
        bat ? LOP_DOAN_CHON : null,
      )}
    >
      <svg viewBox="0 0 10 10" className="size-2.5 overflow-visible" aria-hidden="true">
        <path
          d={ben === 'lo' ? 'M0.5 0.5H9.5L0.5 9.5Z' : 'M0.5 0.5H9.5V9.5Z'}
          fill={mau === undefined ? 'none' : (mau ?? 'currentColor')}
          stroke="currentColor"
          strokeWidth="1"
          strokeLinejoin="round"
        />
      </svg>
    </button>
  );
}

export function Histogram({ src, analysis, className }: HistogramProps) {
  const t = useT();
  const clipHi = useCanhBaoClipStore((s) => s.hi);
  const clipLo = useCanhBaoClipStore((s) => s.lo);
  const clipZebra = useCanhBaoClipStore((s) => s.zebra);
  const datClip = useCanhBaoClipStore((s) => s.datClip);
  const datZebra = useCanhBaoClipStore((s) => s.datZebra);
  const scopeMo = useScopeStore((s) => s.mo);
  const datScopeMo = useScopeStore((s) => s.datMo);
  const vungNet = useVungNetStore((s) => s.bat);
  const datVungNet = useVungNetStore((s) => s.datBat);
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);
  /* Bin được giữ lại: đổi bề rộng panel thì vẽ lại, KHÔNG đọc lại pixel. */
  const binsRef = React.useRef<number[][] | null>(null);
  const [mean, setMean] = React.useState<[number, number, number] | null>(null);
  /* Cùng vòng đời với `mean`: đặt trong CÙNG callback `onload` nên React gộp thành một lượt render. */
  const [clip, setClip] = React.useState<TiLeClip | null>(null);
  const [status, setStatus] = React.useState<Status>(src ? 'loading' : 'empty');

  React.useEffect(() => {
    if (!src) {
      binsRef.current = null;
      setMean(null);
      setClip(null);
      setStatus('empty');
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (canvas && ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
      return;
    }

    /* ── GIỮ KHUNG CŨ CHO TỚI KHI ĐO XONG KHUNG MỚI ────────────────────────────────────
       Bản trước dọn `binsRef` và `setMean(null)` ngay dòng đầu effect, TRƯỚC khi ảnh mới kịp
       load. `src` là một object URL MỚI ở mỗi khung preview, và trong lúc kéo slider thì có
       6–13 khung mỗi giây — nên biểu đồ bị xoá trắng rồi vẽ lại liên tục, và hàng AVG bên dưới
       biến mất rồi hiện lại cùng nhịp. Đó là một nửa của cảm giác "panel giật giật".

       Đánh đổi, nói thẳng: trong 10–30 ms giữa hai khung, ba con số AVG là của khung TRƯỚC.
       Một con số đúng-gần-đúng vẫn hơn hẳn một chỗ trống nhấp nháy, và đây đúng là cách
       Lightroom xử lý biểu đồ của nó. */
    if (binsRef.current === null) setStatus('loading');
    let cancelled = false;
    const image = new Image();
    /* Ảnh của engine đến từ `http://127.0.0.1:PORT` — khác origin với trang. Không xin CORS
       thì canvas nhiễm bẩn và `getImageData` ném lỗi. `/preview` đã trả
       `Access-Control-Allow-Origin: *`, nên yêu cầu này luôn thành công; objectURL thì miễn. */
    image.crossOrigin = 'anonymous';
    image.onload = () => {
      if (cancelled) return;
      const sample = measure(image);
      binsRef.current = sample?.bins ?? null;
      if (!sample) {
        setStatus('blocked');
        return;
      }
      const canvas = canvasRef.current;
      if (canvas) paint(canvas, sample.bins);
      setMean(sample.mean);
      setClip(sample.clip);
      setStatus('ready');
    };
    image.onerror = () => {
      if (!cancelled) setStatus('blocked');
    };
    image.src = src;

    return () => {
      cancelled = true;
      image.onload = null;
      image.onerror = null;
    };
  }, [src]);

  /* Panel 360px co lại khi cửa sổ hẹp; canvas là bitmap nên nó phải được vẽ lại chứ không
     giãn ra — giãn một bitmap 320px lên 360px là một biểu đồ nhoè. */
  React.useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      if (binsRef.current) paint(canvas, binsRef.current);
    });
    observer.observe(canvas);
    return () => observer.disconnect();
  }, []);

  const den = clip ? denClip(clip) : null;
  const meta = isRecord(analysis) ? analysis : null;
  const exif = meta && isRecord(meta.exif) ? meta.exif : {};
  const shot = meta ? shotTokens(exif, text(meta.exif_summary)) : [];
  const gear = meta ? gearTokens(exif) : [];
  /* Chỉ khi KHÔNG có một thông số chụp nào. Có ISO mà thiếu khẩu thì vẫn là ảnh có EXIF —
     hàng đó tự thiếu một token, không phải rơi về mô tả file. */
  const file = meta && shot.length === 0 && gear.length === 0 ? fileTokens(meta, exif) : [];
  /* Tooltip gom TẤT CẢ, kể cả phần đã bị cắt cụt trên hàng hẹp 320px. */
  const fullTitle = [...shot, ...gear, ...file].join(' · ') || undefined;

  return (
    <div className={cn('w-full', className)}>
      <div className="relative overflow-hidden rounded-chip bg-sunken">
        <canvas ref={canvasRef} className="block h-20 w-full" aria-label={t('Tone distribution of the current image')} />
        {status === 'ready' ? null : (
          <span className="absolute inset-0 flex items-center justify-center text-caption text-ink-soft">
            {/* Ba câu trạng thái này ĐI QUA `t()` như mọi chữ khác. Chúng bị bỏ sót vì là chuỗi
                trần trong một biểu thức ba ngôi chứ không phải một thuộc tính — đúng dạng mà
                mắt người rà i18n hay trượt qua. */}
            {status === 'empty' ? t('No image open') : null}
            {status === 'loading' ? t('Reading pixels…') : null}
            {status === 'blocked' ? t('Cannot read this image') : null}
          </span>
        )}
        {/* HAI TAM GIÁC CẢNH BÁO — chỉ khi đã ĐO được (không có số thì không có đèn để bật). Trái =
            bết, phải = cháy, đúng chiều của trục và của thước tông ngay bên dưới. Nút sọc zebra chỉ
            hiện khi lớp phủ đang bật: nó là tuỳ chọn CỦA lớp phủ, tắt lớp phủ thì nó không có nghĩa. */}
        {status === 'ready' && den ? (
          <>
            <NutClip
              ben="lo"
              mau={den.lo}
              bat={clipLo}
              onToggle={() => datClip('lo', !clipLo)}
              ten={t('Shadow clipping warning')}
              moTa={t(
                'Show shadow clipping on the photo — marks pixels that are pure black in the displayed output. It cannot tell how much a RAW file could still recover.',
              )}
            />
            <NutClip
              ben="hi"
              mau={den.hi}
              bat={clipHi}
              onToggle={() => datClip('hi', !clipHi)}
              ten={t('Highlight clipping warning')}
              moTa={t(
                'Show highlight clipping on the photo — marks pixels where a channel is clipped in the displayed output. It cannot tell how much a RAW file could still recover.',
              )}
            />
            {clipHi || clipLo ? (
              <button
                type="button"
                data-clip-nut="zebra"
                aria-pressed={clipZebra}
                aria-label={t('Zebra stripes')}
                title={t('Draw the clipping warning as zebra stripes instead of a solid tint')}
                onClick={() => datZebra(!clipZebra)}
                className={cn(
                  'absolute top-1 right-8 flex size-6 items-center justify-center rounded-chip transition-colors',
                  clipZebra ? LOP_DOAN_CHON : 'text-ink-mute hover:text-ink',
                )}
              >
                <svg viewBox="0 0 10 10" className="size-2.5" aria-hidden="true">
                  <path d="M0 4L4 0M0 8L8 0M2 10L10 2M6 10L10 6" fill="none" stroke="currentColor" strokeWidth="1.4" />
                </svg>
              </button>
            ) : null}
          </>
        ) : null}
        {/* NÚT BẢNG SCOPE (HM-RT-02) — cạnh tam giác bết, đối xứng với nút zebra bên phải. Hiện khi có ảnh
            (kể cả lúc chưa đọc được: bảng đang mở thì phải còn chỗ để đóng). Bảng đóng ⇒ `<Scopes>` không
            mount ⇒ 0 lượt đọc pixel thêm (gate `check:retouch:scope`). */}
        {status !== 'empty' ? (
          <button
            type="button"
            data-scope-nut=""
            aria-pressed={scopeMo}
            aria-label={t('Scopes')}
            title={t('Scopes — vectorscope with skin tone line, waveform, RGB parade and colour samplers')}
            onClick={() => datScopeMo(!scopeMo)}
            className={cn(
              'absolute top-1 left-8 flex size-6 items-center justify-center rounded-chip transition-colors',
              scopeMo ? LOP_DOAN_CHON : 'text-ink-mute hover:text-ink',
            )}
          >
            <Radar className="size-3.5" aria-hidden="true" />
          </button>
        ) : null}
        {/* NÚT SOI VÙNG NÉT (HM-AI-28/RT-17) — cạnh nút scope, cùng khuôn nút lõm = đang bật. Tắt ⇒
            `LopVungNet` không mount ⇒ 0 lượt đọc pixel thêm. Chỉ là đèn xem, không vào công thức. */}
        {status !== 'empty' ? (
          <button
            type="button"
            data-vung-net-nut=""
            aria-pressed={vungNet}
            aria-label={t('Focus peaking')}
            title={t('Focus peaking — tints the sharp detail on the photo green, to check the eyes are in focus. A view aid only; it never reaches the export.')}
            onClick={() => datVungNet(!vungNet)}
            className={cn(
              'absolute top-1 left-15 flex size-6 items-center justify-center rounded-chip transition-colors',
              vungNet ? LOP_DOAN_CHON : 'text-ink-mute hover:text-ink',
            )}
          >
            <Focus className="size-3.5" aria-hidden="true" />
          </button>
        ) : null}
      </div>

      {/* Ba nhãn chân biểu đồ. Chúng là thước, không phải chú thích: mắt cần biết đâu là vùng
          tối và đâu là vùng sáng mà không phải suy ra từ chiều của trục. */}
      <div className="mt-1.5 flex justify-between text-label-xs text-ink-soft uppercase">
        <span>{t('Shadows')}</span>
        <span>{t('Midtones')}</span>
        <span>{t('Highlights')}</span>
      </div>

      {/* AVG R/G/B — chỉ hiện khi đã đo được thật. Chấm màu đi kèm chữ cái chứ không thay chữ
          cái: `rgb(232,60,60)` chỉ đạt 3.4:1 trên nền trắng, quá thấp cho chữ, nhưng thừa sức
          cho một chấm 6px. Cùng luật với `Chip`: nghĩa không bao giờ nằm ở riêng màu. */}
      {/* CHIỀU CAO CỐ ĐỊNH `h-4`, và đây là bản sửa chính cho hiện tượng "panel giật giật".
          Hàng này nằm TRONG khối `sticky` ở đỉnh `ColorPanel`. Trước đây nó biến mất hẳn khỏi
          cây khi `mean` là `null`, làm khối dính thấp đi đúng 22px (`mt-1.5` 6px + line-height
          16px của `text-mono-sm`) — và MỌI THỨ bên dưới nhảy lên rồi tụt lại, 6–13 lần mỗi giây
          trong lúc kéo slider. Người dùng mô tả đúng là "toàn bộ danh sách bị dựng lại".
          `h-4` = 16px = đúng line-height, nên khối dính cao bằng nhau ở cả hai trạng thái. */}
      <div className="mt-1.5 h-4">
        {mean ? (
          <div className="flex items-baseline justify-between gap-2">
            <span className="shrink-0 text-label-xs text-ink-soft uppercase">{t('Avg')}</span>
            <span className="flex min-w-0 items-baseline gap-3">
              {CHANNEL_LABELS.map((channel, index) => (
                <span key={channel} className="flex items-baseline gap-1 text-mono-sm text-ink-soft">
                  <span
                    aria-hidden="true"
                    className="size-1.5 shrink-0 self-center rounded-full"
                    style={{ background: CHANNEL_COLORS[index] }}
                  />
                  {channel} {Math.round(mean[index])}
                </span>
              ))}
            </span>
          </div>
        ) : null}
      </div>

      {shot.length ? <TokenRow tokens={shot} title={fullTitle} className="mt-1.5 text-mono-sm text-ink-soft" /> : null}
      {gear.length ? <TokenRow tokens={gear} title={fullTitle} className="mt-1 text-caption text-ink-mute" /> : null}
      {file.length ? <TokenRow tokens={file} title={fullTitle} className="mt-1.5 text-mono-sm text-ink-mute" /> : null}
      {scopeMo && src ? <Scopes src={src} mauKenh={CHANNEL_COLORS} className="mt-3" /> : null}
    </div>
  );
}
