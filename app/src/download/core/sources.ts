/**
 * BẢNG TRA HOSTNAME → NHÃN NGUỒN. Tầng 1 của §3.4.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * BẢNG NÀY KHÔNG ĐƯỢC QUYẾT BẤT CỨ THỨ GÌ
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Nó chỉ để mắt người dùng có cái đọc trong 200 ms giữa lúc dán và lúc probe trả lời. Không chặn
 * link vì không khớp bảng, không đổi một tham số tải nào theo nó, không dùng nó để đoán xem yt-dlp
 * có xử được hay không. Hostname lạ ra `web` và tải bình thường — đó là cả điểm của yt-dlp, và
 * `ytdlpArgs.ts` cố ý KHÔNG nhận `SourceKey` làm tham số để điều đó không thể vi phạm bằng tay.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO SO BẰNG «BẰNG HOẶC LÀ SUBDOMAIN CỦA», KHÔNG PHẢI `includes`
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * `hostname.includes('youtube.com')` nhận cả `youtube.com.kẻ-lừa-đảo.net`, và một nhãn nguồn nói
 * dối thì tệ hơn nhãn `Web` trung thực. Phép so đúng là `h === d || h.endsWith('.' + d)`: khớp
 * `youtube.com` và `m.youtube.com`, từ chối `notyoutube.com` và `youtube.com.evil.net`.
 */

import type { SourceKey } from './types';

/** Thứ tự trong bảng không quan trọng — mỗi domain thuộc đúng một nguồn. */
const TABLE: ReadonlyArray<readonly [SourceKey, readonly string[]]> = [
  ['youtube', ['youtube.com', 'youtu.be', 'youtube-nocookie.com']],
  ['tiktok', ['tiktok.com']],
  ['facebook', ['facebook.com', 'fb.watch', 'fb.com']],
  ['instagram', ['instagram.com', 'instagr.am']],
  ['x', ['x.com', 'twitter.com']],
  ['vimeo', ['vimeo.com']],
  ['douyin', ['douyin.com', 'iesdouyin.com']],
  ['xiaohongshu', ['xiaohongshu.com', 'xhslink.com']],
  ['bilibili', ['bilibili.com', 'b23.tv']],
];

/**
 * Nhãn hiện trên chip. CỐ Ý KHÔNG DỊCH — tên riêng của nền tảng, đúng lệ `i18n.ts` đang áp cho hai
 * nhãn «Fast Cut» / «Retouch». `web` là ngoại lệ duy nhất và nó đi qua `t()` ở chỗ vẽ.
 */
export const SOURCE_LABELS: Readonly<Record<SourceKey, string>> = {
  youtube: 'YouTube',
  tiktok: 'TikTok',
  facebook: 'Facebook',
  instagram: 'Instagram',
  x: 'X',
  vimeo: 'Vimeo',
  douyin: 'Douyin',
  xiaohongshu: 'Xiaohongshu',
  bilibili: 'Bilibili',
  web: 'Web',
};

function matches(hostname: string, domain: string): boolean {
  return hostname === domain || hostname.endsWith(`.${domain}`);
}

/**
 * Đoán nguồn từ một URL. Không bao giờ ném lỗi và không bao giờ trả `null` — chuỗi rác ra `web`,
 * vì một chip trống ở chỗ đáng lẽ có chữ đọc ra là app hỏng.
 */
export function sourceOf(rawUrl: string): SourceKey {
  let hostname: string;
  try {
    hostname = new URL(rawUrl.trim()).hostname.toLowerCase();
  } catch {
    return 'web';
  }
  // `www.` không mang thông tin gì và có mặt tuỳ lúc người dùng copy từ đâu.
  if (hostname.startsWith('www.')) hostname = hostname.slice(4);

  for (const [key, domains] of TABLE) {
    for (const domain of domains) {
      if (matches(hostname, domain)) return key;
    }
  }
  return 'web';
}

/**
 * TẦNG 2 — nguồn THẬT, suy từ `extractor_key` mà chính yt-dlp khai.
 *
 * Đây mới là câu trả lời đúng, vì yt-dlp là thứ biết nó xử được trang đó hay không. `Generic` nghĩa
 * là yt-dlp không nhận ra trang và đang mò link video trong HTML — vẫn tải được, nhưng người dùng
 * nên biết mình đang ở đường mò, nên nó ra `web` và chỗ vẽ thêm hậu tố «· generic».
 *
 * So bằng CHỮ THƯỜNG và bỏ hậu tố sau dấu hai chấm: yt-dlp trả `Youtube`, `TikTok`, `Facebook`,
 * nhưng cũng trả `youtube:tab`, `youtube:clip`, `BiliBili`, `twitter:card` — một bảng so khớp chính
 * xác từng chữ sẽ trượt ở đúng những ca đó và không ai để ý, vì nhãn sai vẫn là một nhãn.
 */
export function sourceOfExtractor(extractorKey: string | undefined): SourceKey | null {
  if (!extractorKey) return null;
  const key = extractorKey.toLowerCase().split(':')[0];
  switch (key) {
    case 'youtube':
      return 'youtube';
    case 'tiktok':
      return 'tiktok';
    case 'facebook':
      return 'facebook';
    case 'instagram':
      return 'instagram';
    case 'twitter':
    case 'x':
      return 'x';
    case 'vimeo':
      return 'vimeo';
    case 'douyin':
      return 'douyin';
    case 'xiaohongshu':
    case 'xhs':
      return 'xiaohongshu';
    case 'bilibili':
      return 'bilibili';
    default:
      // Kể cả `Generic`. Một extractor lạ vẫn là một trang tải được — chỉ là không có tên riêng.
      return 'web';
  }
}

/** `true` khi yt-dlp phải mò link trong HTML thay vì dùng một extractor riêng. */
export function isGenericExtractor(extractorKey: string | undefined): boolean {
  return (extractorKey ?? '').toLowerCase() === 'generic';
}
