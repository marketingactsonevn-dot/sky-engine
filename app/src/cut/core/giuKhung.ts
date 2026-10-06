/**
 * GIỮ KHUNG (freeze) ĐẦU / CUỐI CLIP — HM-FC-07. Hàm THUẦN, không store, không DOM.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * LÀ GÌ
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * Clip đứng hình ở khung ĐẦU thêm `dau` giây trước khi chạy, và/hoặc ở khung CUỐI thêm `cuoi` giây
 * sau khi chạy xong (trao nhẫn, kết phim). Phần giữ IM TIẾNG (tiếng gốc của clip lùi `dau` giây và
 * im `cuoi` giây ở đuôi); nhạc nền và lớp phủ nằm theo THƯỚC nên chạy tiếp như mọi giây khác.
 * Vắng / 0 = không giữ — mọi dự án cũ ra đúng từng byte cũ (IDENTITY).
 *
 * NGUỒN HỌC: Pixelle-Video `pixelle_video/services/video.py:402-403,949-955` (Apache-2.0) — `tpad`
 * `stop_mode=clone`. Concat (AGPL, chỉ đọc) làm cách khác — chẻ clip, chèn ảnh tĩnh, ripple
 * (`concat-project/src/commands/mod.rs:496-518`) — và audit của họ (`audits/AUDIT-2026-09-16.MD:75`)
 * ghi lệnh ấy chỉ ripple track của chính nó nên tiếng tách rời LỆCH. Bài học lấy về đây: dải tiếng
 * đã tách của clip phải dời theo phần giữ đầu (store `setSegmentGiuKhung`, `tachAmThanh`). Không
 * chép mã của repo nào; tên và cấu trúc theo SKY.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * MỘT HỆ TOẠ ĐỘ, BA ĐOẠN TRÊN THƯỚC
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 *
 *     timelineStart                                                         timelineEnd
 *     ├── giữ đầu (dau) ──┼──────── footage: (end − start) / rate ────────┼── giữ cuối (cuoi) ──┤
 *        khung startTime           giây nguồn = start + (t − dau) × rate      khung cuối trước endTime
 *
 * Độ dài trên thước = đoạn nguồn / rate + dau + cuoi — MỘT phép ở `segmentQueries.exactTimelineDuration`
 * (và `doDaiRaCuaManh` dưới cho phía engine, nơi chỉ có `{start, end, addIns}`). Mọi chỗ khác hỏi hai
 * hàm ấy; KHÔNG ai tự cộng `dau + cuoi` (HM-KT-13 đã đo cái giá của sáu bản chép một phép chia).
 *
 * Vùng giữ tại một giây thước (`vungGiuTai`) và bản đồ thước ↔ nguồn sống ở `segmentQueries.ts` — nhà
 * duy nhất của phép trừ `endTime − startTime` (gate `check:cut:luat`).
 *
 * FILE RA (engine/ffmpegArgs.ts `planAddIns`): `tpad` đứng NGAY SAU mắt ghim đồng hồ (+ chống rung),
 * TRƯỚC mọi mắt đọc cửa sổ thời gian — xem khối chú thích tại chỗ chèn. Nhờ vậy lớp phủ, phụ đề, lớp
 * hiệu chỉnh, đường cong biến đổi đều nằm ĐÚNG giây thước của chúng, kể cả trong phần giữ — đúng như
 * khung xem vẽ (khung xem vẽ lớp phủ theo thước, chỉ hình nền đứng).
 */

import { rateCuaClip, type TocDoClip } from './tocDo';

/** Giây giữ khung đầu / cuối. Vắng hay 0 = không giữ. */
export interface GiuKhung {
  dau?: number;
  cuoi?: number;
}

/** Trần mỗi đầu: 10 s — đủ cho một cảnh «dừng hình» dài nhất của phim cưới, không đủ để thành một clip ảnh tĩnh. */
export const GIU_KHUNG_TOI_DA_SEC = 10;

/**
 * Khung CUỐI khi đứng trong phần giữ cuối: lùi 1 ms khỏi `endTime`. `endTime` là mép MỞ của đoạn cắt —
 * khung CÓ pts đúng bằng nó không thuộc clip (ffmpeg `trim=end` loại nó; `tpad` nhân bản khung ngay
 * trước). Đứng đúng `endTime` là khung xem vẽ khung ĐẦU của phần đã cắt bỏ. 1 ms đủ nhỏ để không lùi
 * sang khung áp chót ở mọi fps ≤ 1000, đủ lớn để sống qua làm tròn dấu phẩy động của `currentTime`.
 */
export const LUI_KHUNG_CUOI_SEC = 1e-3;

type CoGiuKhung = { giuKhung?: GiuKhung | null } | null | undefined;

function motDau(v: unknown): number {
  if (typeof v !== 'number' || !Number.isFinite(v) || v <= 0) return 0;
  // Làm tròn tới MILI GIÂY: `adelay` nhận ms nguyên, và con dấu băm 3 chữ số — một số, ba nơi đọc.
  return Math.min(GIU_KHUNG_TOI_DA_SEC, Math.round(v * 1000) / 1000);
}

/**
 * CHUẨN HOÁ — cửa duy nhất mà store, `projectSchema` và engine dùng. Số hỏng / âm / 0 ⇒ bỏ đầu ấy; cả
 * hai bỏ ⇒ `undefined` (xoá hẳn trường, để con dấu và file lưu y như clip chưa bao giờ giữ khung).
 */
export function chuanGiuKhung(raw: unknown): GiuKhung | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>;
  const dau = motDau(r.dau);
  const cuoi = motDau(r.cuoi);
  if (dau === 0 && cuoi === 0) return undefined;
  return { ...(dau > 0 ? { dau } : {}), ...(cuoi > 0 ? { cuoi } : {}) };
}

/*
 * Ba hàm dưới nằm trên ĐƯỜNG NÓNG (`segmentDuration`/`locateTimeline` mỗi nhịp rAF, mỗi thẻ clip khi vẽ):
 * clip không giữ khung — gần như mọi clip — chỉ tốn MỘT lần đọc thuộc tính rồi ra 0. Đo 24/09: bản đầu
 * gọi `motDau` hai lần mỗi clip làm `segmentDuration` chậm 1,45×.
 */

/** Giây giữ khung ĐẦU hiệu dụng (0 khi vắng). */
export function giayGiuDau(x: CoGiuKhung): number {
  const g = x?.giuKhung;
  return g ? motDau(g.dau) : 0;
}

/** Giây giữ khung CUỐI hiệu dụng (0 khi vắng). */
export function giayGiuCuoi(x: CoGiuKhung): number {
  const g = x?.giuKhung;
  return g ? motDau(g.cuoi) : 0;
}

/** Tổng giây giữ của một clip — phần cộng thêm vào bề dài trên thước. 0 khi vắng (cộng 0 là phép chính xác). */
export function tongGiuKhung(x: CoGiuKhung): number {
  const g = x?.giuKhung;
  return g ? motDau(g.dau) + motDau(g.cuoi) : 0;
}

export function coGiuKhung(x: CoGiuKhung): boolean {
  return tongGiuKhung(x) > 0;
}

/**
 * Phần con dấu (chung ô 21 với tốc độ, sau `~giu`): `dau/cuoi` ba chữ số, RỖNG khi không giữ (luật K15).
 * Hai đầu trong MỘT ô vì chúng đi cùng một mắt lọc (`tpad`) và cùng một nhánh tiếng.
 */
export function digestGiuKhung(g: GiuKhung | null | undefined): string {
  const dau = motDau(g?.dau);
  const cuoi = motDau(g?.cuoi);
  if (dau === 0 && cuoi === 0) return '';
  return `${dau.toFixed(3)}/${cuoi.toFixed(3)}`;
}

/**
 * ĐỘ DÀI FILE RA của một mảnh phía ENGINE (`CutRequest`/`CutTask`/mảnh nhóm gộp) — giây RA:
 * đoạn nguồn / rate + giữ đầu + giữ cuối. Bản engine của `exactTimelineDuration`; phía engine không có
 * `VideoSegment`, chỉ có `{start, end, addIns}`. Không giữ ⇒ đúng biểu thức cũ từng bit.
 */
export function doDaiRaCuaManh(p: {
  start: number;
  end: number;
  addIns?: { tocDo?: (Pick<TocDoClip, 'rate'> & Partial<TocDoClip>) | null; giuKhung?: GiuKhung | null } | null;
}): number {
  // HM-FC-08: `rateCuaClip` — clip có đường tốc độ chia cho TRUNG BÌNH của đường; không ramp = đúng `kepTocDo(rate)` cũ.
  const moving = Math.max(0, p.end - p.start) / rateCuaClip(p.addIns);
  return moving + tongGiuKhung(p.addIns);
}

/**
 * ĐỔI NHỊP một mốc đường cong (giây RA kể từ đầu clip) khi tốc độ đổi TRÊN clip có giữ khung: phần
 * giữ đầu không co giãn, phần footage co giãn theo rateCũ/rateMới, phần giữ cuối dời theo đuôi footage.
 * Không giữ ⇒ đúng `t × factor` như `doiNhipBienDoi` vẫn làm.
 */
export function doiNhipMocCoGiu(t: number, dau: number, daiFootageCu: number, daiFootageMoi: number): number {
  if (t <= dau) return t;
  if (t >= dau + daiFootageCu) return t - daiFootageCu + daiFootageMoi;
  return dau + (daiFootageCu > 0 ? ((t - dau) * daiFootageMoi) / daiFootageCu : 0);
}
