/**
 * LOẠI CỦA MỘT DÒNG FORMAT — chỉ hình, chỉ tiếng, hay trộn sẵn. Hàm thuần, không i18n.
 *
 * Đọc `vcodec`/`acodec` đúng như yt-dlp khai: chuỗi `none` là «không có luồng này»; VẮNG (undefined)
 * KHÔNG phải «none» — Instagram giấu codec ở format progressive (thực chất h264 + aac), coi vắng là
 * «không có» sẽ gắn nhầm chip «không tiếng» lên một file hoàn toàn bình thường.
 *
 * Ba nơi cùng đọc: `describeFormat`/FormatList (chip cảnh báo + thứ tự), `buildDownloadArgs`
 * (ghép `+ba` cho luồng chỉ hình — DL-03), và `check:download:core`.
 */

export interface FormatCodecs {
  vcodec?: string;
  acodec?: string;
}

export function isVideoOnlyFormat(f: FormatCodecs): boolean {
  return f.acodec === 'none' && f.vcodec !== 'none';
}

export function isAudioOnlyFormat(f: FormatCodecs): boolean {
  return f.vcodec === 'none' && f.acodec !== 'none';
}

/**
 * Thứ tự trong bảng «Định dạng của mục»: TRỘN SẴN (hình + tiếng) lên đầu — chọn là xem được ngay —
 * rồi tới CHỈ HÌNH (app tự ghép tiếng), CHỈ TIẾNG cuối; trong cùng nhóm thì khổ lớn trước, rồi
 * bitrate. Bản cũ xếp thuần theo height nên bốn dòng đầu của YouTube đều là DASH câm.
 */
export function formatRank(f: FormatCodecs): number {
  if (isAudioOnlyFormat(f)) return 2;
  if (isVideoOnlyFormat(f)) return 1;
  return 0;
}

export function compareFormats(
  a: FormatCodecs & { height?: number; tbr?: number },
  b: FormatCodecs & { height?: number; tbr?: number },
): number {
  return formatRank(a) - formatRank(b) || (b.height ?? 0) - (a.height ?? 0) || (b.tbr ?? 0) - (a.tbr ?? 0);
}
