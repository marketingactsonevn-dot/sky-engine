/**
 * BỘ CHÉP CỦA FAST CUT — ⌘C / ⌘V cho clip và lớp phủ (HM-FC-34).
 *
 * Học mô hình của trình quản lý clipboard và lệnh dán timeline trong repo OpenCut bản cũ (MIT):
 * chép BẢN SÂU vào bộ nhớ trong app, dán tại đầu phát, giữ khoảng cách tương đối theo món SỚM NHẤT,
 * id mới, nhân bản đường cong. Viết lại theo luật SKY, không chép:
 *
 *   · LỚP PHỦ dán tại đầu phát, giữ khoảng tương đối, lên TRÊN CÙNG khối hàng của nó (thứ tự mảng là
 *     thứ tự chồng — `sapLaiTheoTrack` giữ bất biến hàng), và GẮN vào clip dưới giây đầu của nó bằng
 *     đúng `addInHostAt` mà ba nút Thêm của thước dùng — không gắn là lớp mồ côi, không được nung.
 *     Mốc đường cong tính từ ĐẦU LỚP (không từ đầu thước) nên bản sâu là đủ, không dời mốc nào.
 *   · CLIP chèn RIPPLE vào track chính: chỉ ghi `timelineStart` (luật một dòng — không một điểm cắt
 *     nguồn nào đổi), không chẻ clip nào (đầu phát nằm giữa clip ⇒ chèn SAU clip ấy), không chen vào
 *     giữa một nhóm gộp (bất biến «nhóm là một khối liền» — chèn sau thành viên cuối).
 *
 * BỘ CHÉP TỰ NHẤT QUÁN NGAY LÚC CHÉP, không đợi lúc dán — vì nó sống qua «Dự án mới» / mở dự án
 * khác (chép logo từ phim này sang phim kia là việc hằng ngày của Boss), nên lúc dán không còn trạng
 * thái gốc để hỏi lại:
 *   · `overlayIds`/`musicIds` BỎ — bản sao không được nhận add-in của bản gốc (một add-in hai chủ thì
 *     `soleOwners` coi là của chung và LINKAGE hết kéo nó theo clip gốc).
 *   · `tiengTachSang` BỎ, thay bằng `isMuted: true` — tiếng gốc của clip gốc đang nằm ở một dải của
 *     CLIP GỐC; bản sao chỉ chép phần hình (như CapCut chép một khối hình đã tách tiếng). Người dựng
 *     bỏ câm là bản sao phát tiếng CỦA CHÍNH NÓ tại chỗ của nó — không vật nào mang tiếng của vật khác.
 *   · `mergeGroupId` chỉ giữ khi ≥ 2 bản chép cùng nhóm (dán sẽ đổi sang nhóm MỚI — bản sao không nhập
 *     nhóm gốc); `chuyenCanhRa` chỉ giữ khi clip KẾ trong nhóm cũng được chép (xfade cần mảnh kế).
 *   · Nguồn của clip ghi bằng ĐƯỜNG DẪN FILE (id nguồn khác nhau giữa hai dự án); dán thì tìm nguồn
 *     cùng đường trong dự án đang mở — không có thì BỎ clip ấy và nói ra (không bao giờ tự nạp nguồn:
 *     chế độ log CSV chỉ sống khi đúng một nguồn).
 *
 * Hàm THUẦN: không store, không id ngẫu nhiên (người gọi đưa `taoId`), để gate đo được từng byte.
 * Đặt tên bản sao KHÔNG ở đây: luật tên clip cắt tay (`Clip 07`) sống cạnh `splitInto` trong store.
 */
import type { OverlayItem, Track, VideoSegment } from '../types';
import { addInHostAt, displayDuration } from './segmentQueries';
import { sapLaiTheoTrack, trackKhoa } from './track';

/** Một nguồn, đủ để tìm theo đường dẫn — khuôn tối thiểu của `SourceEntry` (store/sources.ts). */
interface NguonToiThieu {
  id: string;
  ref: { path: string };
}

export type BoChep =
  | {
      loai: 'clip';
      /** Bản sâu, đã làm sạch (xem đầu file), xếp theo `timelineStart`. */
      clip: VideoSegment[];
      /** id bản chép → đường file nguồn lúc chép. */
      duongNguon: Record<string, string>;
    }
  | {
      loai: 'lop';
      /** Bản sâu, giữ THỨ TỰ MẢNG (thứ tự chồng) của lúc chép. */
      lop: OverlayItem[];
    };

export interface VungChonDeChep {
  segments: readonly VideoSegment[];
  overlays: readonly OverlayItem[];
  sources: readonly NguonToiThieu[];
  selectedSegmentId: string | null;
  selectedSegmentIds: readonly string[];
  selectedOverlayId: string | null;
  selectedOverlayIds?: readonly string[];
}

/** Hai vị trí trên thước gần hơn chừng này là một. Cùng số với `cutPoints` của bảng phím. */
const EPS_GIAY = 1e-3;

const banSau = <T>(x: T): T => structuredClone(x);

/**
 * Chép vùng chọn hiện tại. Lớp phủ đang chọn thắng (chọn lớp phủ là đã bỏ chọn clip — store giữ
 * luật ấy); không thì vùng chọn clip, ĐÚNG vị từ của `deleteSelectedSegments`: `selectedSegmentIds`
 * trước, rỗng thì `selectedSegmentId`; thanh master và hàng nhóm không bao giờ vào bộ chép.
 * Không có gì để chép ⇒ `null` (bảng phím nhường ⌘C cho trình duyệt).
 */
export function chepVungChon(s: VungChonDeChep): BoChep | null {
  const muonLop = new Set(
    s.selectedOverlayIds && s.selectedOverlayIds.length > 0
      ? s.selectedOverlayIds
      : s.selectedOverlayId
        ? [s.selectedOverlayId]
        : [],
  );
  if (s.selectedOverlayId) muonLop.add(s.selectedOverlayId);
  if (muonLop.size > 0) {
    // Giữ đúng thứ tự mảng `s.overlays` (thứ tự chồng) khi chép nhiều lớp phủ cùng lúc.
    const lop = s.overlays.filter((o) => muonLop.has(o.id)).map(banSau);
    if (lop.length > 0) return { loai: 'lop', lop };
  }

  const muon = new Set(
    s.selectedSegmentIds.length > 0 ? s.selectedSegmentIds : s.selectedSegmentId ? [s.selectedSegmentId] : [],
  );
  const goc = s.segments
    .filter((c) => muon.has(c.id) && !c.isSource && !c.isGroup)
    .sort((a, b) => a.timelineStart - b.timelineStart);
  if (goc.length === 0) return null;

  const chepId = new Set(goc.map((c) => c.id));
  const demNhom = new Map<string, number>();
  for (const c of goc) if (c.mergeGroupId) demNhom.set(c.mergeGroupId, (demNhom.get(c.mergeGroupId) ?? 0) + 1);

  /** Clip KẾ trên thước trong cùng nhóm, đọc ở trạng thái GỐC (đầy đủ nhóm, không chỉ phần chép). */
  const keTrongNhom = (c: VideoSegment): VideoSegment | undefined => {
    const nhom = s.segments
      .filter((x) => !x.isSource && !x.isGroup && x.mergeGroupId === c.mergeGroupId)
      .sort((a, b) => a.timelineStart - b.timelineStart);
    return nhom[nhom.findIndex((x) => x.id === c.id) + 1];
  };

  const mainId = s.sources[0]?.id;
  const duongNguon: Record<string, string> = {};
  const clip = goc.map((c) => {
    const { overlayIds: _o, musicIds: _m, tiengTachSang, mergeGroupId, chuyenCanhRa, ...than } = banSau(c);
    const ban: VideoSegment = { ...than, ...(tiengTachSang ? { isMuted: true } : {}) };
    if (mergeGroupId && (demNhom.get(mergeGroupId) ?? 0) >= 2) {
      ban.mergeGroupId = mergeGroupId;
      const ke = chuyenCanhRa ? keTrongNhom(c) : undefined;
      if (chuyenCanhRa && ke && chepId.has(ke.id)) ban.chuyenCanhRa = chuyenCanhRa;
    }
    const nguon = s.sources.find((e) => e.id === (c.sourceId ?? mainId));
    if (nguon) duongNguon[c.id] = nguon.ref.path;
    return ban;
  });
  return { loai: 'clip', clip, duongNguon };
}

// ─────────────────────────────────────────────────────────────────────────────
// Dán lớp phủ
// ─────────────────────────────────────────────────────────────────────────────

export interface KetQuaDanLop {
  overlays: OverlayItem[];
  /** Chỉ các clip nhận thêm id lớp mới vào `overlayIds`; clip khác giữ đúng tham chiếu. */
  segments: VideoSegment[];
  idMoi: string[];
  /** Số lớp không có clip nào dưới giây đầu ⇒ mồ côi (thước vẽ chip «No clip»). */
  moCoi: number;
}

/**
 * Dán các lớp của bộ chép tại giây `tai` của thước. `null` khi mọi hàng lớp phủ đều khoá — cùng
 * luật «lớp mới tìm hàng KHÔNG khoá đầu tiên» của `addOverlay`, chỉ khác là không có hàng mở nào thì
 * từ chối thay vì thả vào hàng khoá (một lớp sinh ra đã kẹt là lớp không sửa nổi, không xoá nổi).
 */
export function danLopPhu(
  lop: readonly OverlayItem[],
  s: { segments: VideoSegment[]; overlays: OverlayItem[]; tracks: readonly Track[] },
  tai: number,
  taoId: (tienTo: string) => string,
): KetQuaDanLop | null {
  if (lop.length === 0) return null;
  const hangMo = s.tracks.find((t) => t.kind === 'overlay' && t.locked !== true);
  const goc = Math.min(...lop.map((l) => l.startTime));
  const dau = Math.max(0, tai);

  const moi: OverlayItem[] = [];
  for (const l of lop) {
    const khoa = trackKhoa(s.tracks, l.trackId, 'overlay');
    if (khoa && !hangMo) return null;
    const ban: OverlayItem = { ...banSau(l), id: taoId('ov'), startTime: dau + (l.startTime - goc) };
    /* Hàng: giữ hàng cũ khi nó còn trong dự án và không khoá; khoá ⇒ hàng mở đầu tiên; hàng không còn
       (dán sang dự án khác) ⇒ bỏ trường = hàng mặc định — đúng cách dự án cũ không có `trackId`. */
    if (khoa) ban.trackId = hangMo!.id;
    else if (l.trackId && !s.tracks.some((t) => t.id === l.trackId && t.kind === 'overlay')) delete ban.trackId;
    moi.push(ban);
  }

  const ganVao = new Map<string, string[]>();
  let moCoi = 0;
  for (const ban of moi) {
    const host = addInHostAt(s.segments, ban.startTime);
    if (!host) {
      moCoi += 1;
      continue;
    }
    ganVao.set(host.segment.id, [...(ganVao.get(host.segment.id) ?? []), ban.id]);
  }
  const segments = ganVao.size === 0
    ? s.segments
    : s.segments.map((c) => {
        const them = ganVao.get(c.id);
        return them ? { ...c, overlayIds: [...(c.overlayIds ?? []), ...them] } : c;
      });

  return {
    overlays: sapLaiTheoTrack([...s.overlays, ...moi], s.tracks),
    segments,
    idMoi: moi.map((m) => m.id),
    moCoi,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Dán clip
// ─────────────────────────────────────────────────────────────────────────────

/**
 * ĐIỂM CHÈN trên track chính cho giây `tai`: chính `tai` khi nó nằm ở khe hay ở mép clip; nằm TRONG
 * một clip ⇒ mép phải của clip ấy (không chẻ — dán không được đổi điểm cắt nào); rơi vào giữa hai
 * thành viên của một nhóm gộp ⇒ mép phải của thành viên cuối (nhóm là một khối liền). Hai luật có
 * thể dắt nhau (mép phải clip lại nằm giữa nhóm), nên lặp tới khi đứng yên — điểm chỉ tăng, có trần.
 */
export function diemChenClip(segments: readonly VideoSegment[], tai: number): number {
  let p = Math.max(0, tai);
  for (let vong = 0; vong <= segments.length + 1; vong += 1) {
    let doi = false;
    for (const c of segments) {
      if (c.isGroup) continue;
      const cuoi = c.timelineStart + displayDuration(c);
      if (c.timelineStart < p - EPS_GIAY && p < cuoi - EPS_GIAY) {
        p = cuoi;
        doi = true;
      }
    }
    const nhom = new Map<string, { truoc: boolean; sau: boolean; cuoi: number }>();
    for (const c of segments) {
      if (c.isGroup || !c.mergeGroupId) continue;
      const cuoi = c.timelineStart + displayDuration(c);
      const g = nhom.get(c.mergeGroupId) ?? { truoc: false, sau: false, cuoi: 0 };
      if (cuoi <= p + EPS_GIAY) g.truoc = true;
      if (c.timelineStart >= p - EPS_GIAY) g.sau = true;
      g.cuoi = Math.max(g.cuoi, cuoi);
      nhom.set(c.mergeGroupId, g);
    }
    for (const g of nhom.values()) {
      if (g.truoc && g.sau && g.cuoi > p + EPS_GIAY) {
        p = g.cuoi;
        doi = true;
      }
    }
    if (!doi) break;
  }
  return p;
}

export interface KetQuaDanClip {
  segments: VideoSegment[];
  idMoi: string[];
  /** Clip bị bỏ vì nguồn của nó không có trong dự án đang mở. */
  boQua: number;
  /** Điểm chèn và quãng đã đẩy — gate và lời báo đọc. */
  diemChen: number;
  quang: number;
}

/**
 * Dán clip của bộ chép vào track chính: chèn ripple tại `diemChenClip(tai)`, mọi món (kể cả hàng
 * nhóm) đứng từ điểm ấy trở đi dời phải đúng QUÃNG của khối dán (từ đầu món sớm nhất tới đuôi món
 * muộn nhất, theo bề VẼ — cùng thước đo `packTimeline`). Chỉ `timelineStart` đổi.
 *
 * Trả `null` khi không clip nào tìm được nguồn. Không dồn MAGNET, không dời add-in theo LINKAGE —
 * hai việc ấy là của store (`packTimeline`, `relayout`), để dán đi đúng đường bố cục của mọi cú kéo.
 */
export function danClipRipple(
  bo: Extract<BoChep, { loai: 'clip' }>,
  s: { segments: VideoSegment[]; sources: readonly NguonToiThieu[] },
  tai: number,
  taoId: (tienTo: string) => string,
): KetQuaDanClip | null {
  const mainId = s.sources[0]?.id;
  const dung: { goc: VideoSegment; sourceId: string | undefined }[] = [];
  for (const c of bo.clip) {
    const duong = bo.duongNguon[c.id];
    const nguon = duong === undefined ? undefined : s.sources.find((e) => e.ref.path === duong);
    if (!nguon) continue;
    /* Giữ `sourceId` vắng khi nó vẫn trỏ đúng nguồn chính — cùng quy ước «vắng = sources[0]». */
    dung.push({ goc: c, sourceId: c.sourceId === undefined && nguon.id === mainId ? undefined : nguon.id });
  }
  if (dung.length === 0) return null;

  const p = diemChenClip(s.segments, tai);
  const dauKhoi = Math.min(...dung.map((d) => d.goc.timelineStart));
  const quang = Math.max(...dung.map((d) => d.goc.timelineStart - dauKhoi + displayDuration(d.goc)));

  const nhomMoi = new Map<string, string>();
  const moi = dung.map(({ goc, sourceId }) => {
    const ban: VideoSegment = { ...banSau(goc), id: taoId('seg'), timelineStart: p + (goc.timelineStart - dauKhoi) };
    if (sourceId === undefined) delete ban.sourceId;
    else ban.sourceId = sourceId;
    if (goc.mergeGroupId) {
      if (!nhomMoi.has(goc.mergeGroupId)) nhomMoi.set(goc.mergeGroupId, taoId('gop'));
      ban.mergeGroupId = nhomMoi.get(goc.mergeGroupId);
    }
    return ban;
  });

  const daDoi = s.segments.map((c) =>
    c.timelineStart >= p - EPS_GIAY ? { ...c, timelineStart: c.timelineStart + quang } : c,
  );
  /* Chỗ trong MẢNG: ngay sau món cuối cùng đứng trước điểm chèn — để khi MAGNET tắt, thứ tự mảng
     (số `#N` trên thẻ) vẫn đọc gần đúng thứ tự thước. MAGNET bật thì `packTimeline` viết lại hết. */
  let chiSo = 0;
  s.segments.forEach((c, i) => {
    if (!c.isGroup && c.timelineStart < p - EPS_GIAY) chiSo = i + 1;
  });
  const segments = [...daDoi.slice(0, chiSo), ...moi, ...daDoi.slice(chiSo)];

  return { segments, idMoi: moi.map((m) => m.id), boQua: bo.clip.length - dung.length, diemChen: p, quang };
}
