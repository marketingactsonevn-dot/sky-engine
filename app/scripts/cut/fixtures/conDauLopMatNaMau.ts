/**
 * BĂNG MẪU A3 (25/09) — lớp hiệu chỉnh MANG MẶT NẠ và mọi láng giềng của nó.
 *
 * One source for THREE uses: (1) the OLD stamp `con-dau-truoc-a3.json` (same folder), generated on the 2.6 install
 * tree (before the R10 fix of the `maskedmerge` chain); (2) block T of `check:cut:condau` recomputes the stamp of the
 * same tape on current code; (3) block I of `check:cut:dieuchinh` builds the real export argv of the same tape.
 * The old stamp may only come from the old tree's own stamp functions (default settings), never from hand-editing
 * the JSON. That tree is no longer in Git history, so the old stamp cannot be regenerated: treat this tape as frozen.
 *
 * Mỗi clip dài 8 s, đặt cách 10 s trên thước (điểm cắt nguồn = vị trí thước). Tên lớp nói nó thử gì.
 * `CLIP_BI_ANH_HUONG` là đáp án: clip nào có một lớp hiệu chỉnh mang mặt nạ THẬT SỰ dựng `maskedmerge` trong file
 * ra — lớp bật, độ mạnh > 0, có núm/LUT/da, mặt nạ che được gì đó, cửa sổ giao clip.
 */
import type { OverlayItem, VideoSegment } from '../../../src/cut/types';

const DAI = 8;
const clip = (so: number, them: Partial<VideoSegment> = {}): VideoSegment => ({
  id: `A${so}`,
  tag: `A${so}`,
  rawFileName: `A${so}.mp4`,
  timelineStart: (so - 1) * 10,
  startTime: (so - 1) * 10,
  endTime: (so - 1) * 10 + DAI,
  isRetained: true,
  overlayIds: [],
  musicIds: [],
  ...them,
});

const lop = (id: string, clipSo: number, them: Partial<OverlayItem> = {}): OverlayItem => ({
  id,
  type: 'adjust',
  startTime: (clipSo - 1) * 10,
  duration: DAI,
  positionX: 50,
  positionY: 50,
  opacity: 1,
  mau: { phoiSang: 20 },
  ...them,
});

const ELIP = { hinh: 'elip', x: 0.3, y: 0.25, rong: 0.2, cao: 0.2, feather: 0.02 } as const;

export const LOP_A3: OverlayItem[] = [
  /* A1 — ca của C-73: lớp màu mang mặt nạ elip. */
  lop('M_ELIP', 1, { matNa: { ...ELIP } }),
  /* A2 — lớp hiệu chỉnh KHÔNG mặt nạ: đường một mắt lọc, bộ dựng không đổi. */
  lop('P_TRON', 2),
  /* A3 — lớp CHỈ LUT, mặt nạ bo góc: bản cũ thoát nhờ thương lượng rơi vào RGB, nhưng argv vẫn đổi (ghim yuv444p). */
  lop('M_LUT', 3, { mau: undefined, lutId: 'seoul/Peach 01', lutCuong: 0.6, matNa: { hinh: 'boGoc', x: 0.5, y: 0.6, rong: 0.3, cao: 0.2, feather: 0.05, boGoc: 0.4 } }),
  /* A4 — lớp có mặt nạ nhưng TẮT: không dựng gì. */
  lop('M_TAT', 4, { tat: true, matNa: { ...ELIP } }),
  /* A5 — lớp có mặt nạ, độ mạnh 0: không dựng gì. */
  lop('M_MO0', 5, { opacity: 0, matNa: { ...ELIP } }),
  /* A6 — mặt nạ chữ nhật phủ trọn khung, không đảo: `matNaCuaClip` ⇒ null ⇒ đường KHÔNG mặt nạ. */
  lop('M_CN_TRON', 6, { matNa: { hinh: 'chuNhat', x: 0.5, y: 0.5, rong: 0.5, cao: 0.5, feather: 0 } }),
  /* A7 — LOGO (lớp ảnh) mang mặt nạ: chuỗi `matNaLop` của lớp phủ, không qua `maskedmerge` của lớp hiệu chỉnh. */
  {
    id: 'LOGO_MN', type: 'image', startTime: 60, duration: DAI, positionX: 80, positionY: 20, opacity: 1,
    sourcePath: '/tmp/logo.png', matNa: { ...ELIP },
  },
  /* A9 + A10 — MỘT lớp tuyến tính, đảo, trải qua HAI clip: cả hai file ra đều đi đường có mặt nạ. */
  { ...lop('M_DAI', 9, { mau: { tuongPhan: 15 }, matNa: { hinh: 'tuyenTinh', x: 0.4, y: 0.5, rong: 0.3, cao: 0.3, feather: 0.1, dao: true } }), duration: 18 },
  /* A11 — lớp CHỈ mịn da, mặt nạ elip: nhánh da cũng đi qua `maskedmerge` của lớp. */
  lop('M_DA', 11, { mau: undefined, da: { min: 40 }, matNa: { ...ELIP } }),
  /* A12 — lớp có mặt nạ GẮN vào clip nhưng nằm NGOÀI mọi clip trên thước: không giao, không dựng. */
  { ...lop('M_NGOAI', 12, { matNa: { ...ELIP } }), startTime: 500 },
];

export const CLIP_A3: VideoSegment[] = [
  clip(1, { overlayIds: ['M_ELIP'] }),
  clip(2, { overlayIds: ['P_TRON'] }),
  clip(3, { overlayIds: ['M_LUT'] }),
  clip(4, { overlayIds: ['M_TAT'] }),
  clip(5, { overlayIds: ['M_MO0'] }),
  clip(6, { overlayIds: ['M_CN_TRON'] }),
  clip(7, { overlayIds: ['LOGO_MN'] }),
  /* A8 — mặt nạ CỦA CHÍNH CLIP (ô 22, «tấm che» — đã stale một lần riêng bằng hậu tố `@che`). */
  clip(8, { matNa: { ...ELIP } }),
  clip(9, { overlayIds: ['M_DAI'] }),
  clip(10, { overlayIds: ['M_DAI'] }),
  clip(11, { overlayIds: ['M_DA'] }),
  clip(12, { overlayIds: ['M_NGOAI'] }),
];

/** Đáp án: đúng những clip mà file ra đi qua `maskedmerge` của lớp hiệu chỉnh. */
export const CLIP_BI_ANH_HUONG: readonly string[] = ['A1', 'A3', 'A9', 'A10', 'A11'];
