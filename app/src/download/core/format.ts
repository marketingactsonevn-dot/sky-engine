/**
 * SỐ THÀNH CHỮ — dung lượng, tốc độ, thời gian.
 *
 * Hàm thuần và KHÔNG BIẾT NGÔN NGỮ NÀO CẢ. Mọi hàm ở đây trả về phần SỐ + ĐƠN VỊ (`45.2 MB`,
 * `4.1 MB/s`, `1:24`); câu bao quanh nó («còn …», «đã tải … / …») do chỗ vẽ ghép bằng `t()`. Nhét
 * chữ «còn» vào đây là đẻ ra một đường dịch thứ hai nằm ngoài `i18n.ts`, và nửa app sẽ không đổi
 * ngôn ngữ theo nút VI/EN.
 *
 * Không import từ `src/cut/` — theo §I-7, hai workspace chỉ dùng chung `components/ui/` và
 * `lib/i18n`. `cut/core/timecode.ts` có một hàm gần giống `formatClock` dưới đây; bản này ngắn hơn
 * và không mang khái niệm khung hình, nên chép ý chứ không chép file.
 */

/**
 * ĐƠN VỊ THẬP PHÂN (1 MB = 1 000 000 byte), KHÔNG PHẢI NHỊ PHÂN.
 *
 * Finder của macOS đếm thập phân từ 10.6, và người dùng sẽ so con số trong app với con số Finder in
 * ra cho đúng cái file vừa tải về. Chênh 4,8% giữa MB và MiB đủ để họ tưởng file tải thiếu. yt-dlp
 * in MiB ở terminal — đó là chuyện của terminal, không phải chuyện của app này.
 */
// 17/08: thân hàm dời lên `src/lib/formatBytes.ts` để ExportDialog (Retouch) dùng CHUNG thang —
// re-export giữ nguyên mọi import + test hiện có của workspace Download.
import { formatBytes } from '../../lib/formatBytes';
export { formatBytes };

/** `4.1 MB/s`. Dùng chung thang với `formatBytes` để hai số cạnh nhau so được. */
export function formatSpeed(bytesPerSec: number | undefined | null): string {
  if (bytesPerSec === undefined || bytesPerSec === null || !Number.isFinite(bytesPerSec) || bytesPerSec <= 0) {
    return '—';
  }
  return `${formatBytes(bytesPerSec)}/s`;
}

/**
 * CÙNG con số ấy nhưng TÁCH LÀM HAI — `{ so: '4.1', donVi: 'MB/s' }` — cho ô bento vẽ số ở bậc
 * `text-display` còn đơn vị ở bậc chữ thường (ảnh demo 09/09: «11.9» to, «MB/s» nhỏ bên cạnh).
 * Không đo lại gì: cắt đúng chuỗi `formatSpeed` trả ra, nên hai chỗ không bao giờ lệch nhau một
 * chữ số. Chưa có gì để nói thì `null` — người gọi tự quyết vẽ «—».
 */
export function formatSpeedParts(bytesPerSec: number | undefined | null): { so: string; donVi: string } | null {
  const chuoi = formatSpeed(bytesPerSec);
  if (chuoi === '—') return null;
  const [so, donVi] = chuoi.split(' ');
  return { so, donVi };
}

/**
 * `48s` · `2:05` · `1:02:30`.
 *
 * Dưới một phút thì in giây kèm chữ `s` chứ không in `0:48`: một đồng hồ hai chữ số ở cột thời gian
 * còn lại làm người ta phải đọc hai lần để biết là 48 giây hay 48 phút.
 */
export function formatClock(seconds: number | undefined | null): string {
  if (seconds === undefined || seconds === null || !Number.isFinite(seconds) || seconds < 0) return '—';
  const total = Math.round(seconds);
  if (total < 60) return `${total}s`;

  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

/**
 * Rút gọn một URL cho vừa một dòng: `youtube.com/watch?v=dQw4…`.
 *
 * Chỉ dùng khi CHƯA có tiêu đề (mục vừa dán, đang probe). Cắt ở giữa chứ không cắt đuôi, vì phần
 * đuôi của link mới là phần phân biệt hai link cùng một trang — cắt đuôi thì mười dòng đang chờ
 * probe trông giống hệt nhau.
 */
export function shortenUrl(rawUrl: string, max = 64): string {
  let text = rawUrl.trim().replace(/^https?:\/\//i, '').replace(/^www\./i, '');
  if (text.length <= max) return text;
  const head = Math.ceil((max - 1) / 2);
  const tail = Math.floor((max - 1) / 2);
  return `${text.slice(0, head)}…${text.slice(text.length - tail)}`;
}

/**
 * Một dòng định dạng thành chữ đọc được: `1080p60 · mp4 · 142 MB`.
 *
 * Dùng ở nhóm «Định dạng của mục đang chọn». Bỏ qua phần nào không có — một dòng đầy dấu `—` giữa
 * các dấu `·` đọc còn khó hơn một dòng ngắn.
 */
export function describeFormat(format: {
  ext: string;
  height?: number;
  fps?: number;
  filesize?: number;
  filesizeApprox?: number;
  vcodec?: string;
  acodec?: string;
}): string {
  const parts: string[] = [];

  // Dòng chỉ-tiếng KHÔNG nhét chữ «audio» — đó là một TỪ tiếng Anh trần trong một hàm thuần không
  // có i18n, và ext (m4a/opus) + chip đuôi file đã nói đủ. Chỉ số đo và mã mới được đứng đây.
  if (format.height) {
    parts.push(`${format.height}p${format.fps && format.fps >= 50 ? Math.round(format.fps) : ''}`);
  }

  parts.push(format.ext);

  const size = format.filesize ?? format.filesizeApprox;
  if (size) parts.push(format.filesize ? formatBytes(size) : `~${formatBytes(size)}`);

  return parts.join(' · ');
}

/**
 * Ngày giờ của một mục lịch sử: `22/08 01:40` — ngày/tháng theo lệ Việt Nam, không năm (lịch sử
 * chỉ giữ 50 mục gần nhất, năm là thông tin thừa), giờ 24h. Chuỗi số thuần, không chữ — không i18n.
 */
export function formatHistoryDate(epochMs: number): string {
  if (!Number.isFinite(epochMs) || epochMs <= 0) return '—';
  const d = new Date(epochMs);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
