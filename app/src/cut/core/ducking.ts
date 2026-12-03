/**
 * ═════════════════════════════════════════════════════════════════════════════════════════════
 * TỰ HẠ NHẠC KHI CÓ LỜI (AUDIO DUCKING) — sinh mốc `amLuong` chuẩn cho dải nhạc
 * ═════════════════════════════════════════════════════════════════════════════════════════════
 *
 * Tuân thủ trọn vẹn luật audio bất khả xâm phạm (`docs/BAY-CHUNG.md` §Q-2):
 *   · KHÔNG đụng `core/nhacMoc.ts`, KHÔNG đụng `sourceAudioSteps`, KHÔNG thêm mắt lọc FFmpeg mới.
 *   · Chỉ sinh mảng mốc `DiemMoc[]` ghi vào kênh `duongCong.amLuong` sẵn có (HM-FC-28) — nhờ vậy
 *     tai nghe thử (`<audio>`), đường vẽ trên băng sóng, file xuất FFmpeg và con dấu clip khớp nhau
 *     100%, và người dựng vẫn kéo/chỉnh tay lại từng mốc sau khi tự hạ.
 *
 * NGUỒN PHÁT HIỆN LỜI (không gọi thêm model nào):
 *   1. `seg.subtitles.vungLoi` (vùng lời Silero VAD giờ nguồn) → quy sang giờ timeline (tôn trọng cả
 *      tốc độ hằng, speed ramp và phần giữ khung đầu).
 *   2. Fallback `seg.subtitles.cues` (phụ đề nhập tay / SRT) khi clip không có `vungLoi`.
 *   3. Dải tiếng tách ra (`laTiengTachRa`) hoặc dải đã bật «Làm sạch giọng» trên lane Audio khác
 *      (chỉ dùng khi clip gốc của nó chưa có vùng lời/phụ đề chi tiết hơn).
 */
import { chuanHoa, type DiemMoc, type DuongCong } from './duongCong';
import { kepAmLuong, type DaiAmLuong } from './duongAmLuong';
import { giayGiuDau } from './giuKhung';
import { doDaiDoanNguon, exactTimelineDuration } from './segmentQueries';
import { laTiengTachRa } from './tiengTach';
import { chuanDuongTocDo, giayClipTaiGiayNguon, giayRaTheoDuong, rateCuaClip } from './tocDo';
import type { MusicTrack, VideoSegment } from '../types';

/** Một khoảng có lời nói trên trục thời gian timeline, giây. */
export interface KhoangLoi {
  batDau: number;
  ketThuc: number;
}

/** Ba mức hạ nhạc chuẩn dựng phim (dB): nhẹ (−6), vừa (−12, mặc định), sâu (−18). */
export const MUC_HA_DB = [-6, -12, -18] as const;
export type MucHaDb = (typeof MUC_HA_DB)[number];

/** Tham số mặc định tạo đường hạ mượt tự nhiên, không giật cục. */
export const MAC_DINH_DUCKING = {
  mucHaDb: -12 as MucHaDb,
  fadeVaoSec: 0.25,
  fadeRaSec: 0.45,
  demTruocSec: 0.08,
  demSauSec: 0.12,
  kheGopSec: 0.35,
} as const;

export interface TuyChonDucking {
  mucHaDb?: number;
  fadeVaoSec?: number;
  fadeRaSec?: number;
  demTruocSec?: number;
  demSauSec?: number;
  kheGopSec?: number;
}

/** dB → hệ số khuếch đại tuyến tính (vd. −12 dB ≈ 0,251). */
export function heSoCuaDb(db: number): number {
  if (!Number.isFinite(db)) return 1;
  return 10 ** (db / 20);
}

/** Sắp và gộp các khoảng chồng nhau hoặc cách nhau nhỏ hơn `kheGop`. */
export function gopKhoangLoi(ds: readonly KhoangLoi[], kheGop: number = MAC_DINH_DUCKING.kheGopSec): KhoangLoi[] {
  const hopLe = ds
    .filter((k) => Number.isFinite(k.batDau) && Number.isFinite(k.ketThuc) && k.ketThuc > k.batDau)
    .sort((a, b) => a.batDau - b.batDau || a.ketThuc - b.ketThuc);
  const ra: KhoangLoi[] = [];
  for (const k of hopLe) {
    const cuoi = ra[ra.length - 1];
    if (cuoi && k.batDau <= cuoi.ketThuc + kheGop) {
      cuoi.ketThuc = Math.max(cuoi.ketThuc, k.ketThuc);
    } else {
      ra.push({ batDau: k.batDau, ketThuc: k.ketThuc });
    }
  }
  return ra;
}

/** Đổi một điểm giây NGUỒN trong clip sang giây trên trục TIMELINE. */
function giayNguonSangThuoc(seg: VideoSegment, nguonSec: number): number {
  const giuDau = giayGiuDau(seg);
  const span = Math.max(0, doDaiDoanNguon(seg));
  const s = Math.max(0, Math.min(span, nguonSec - seg.startTime));
  const duong = chuanDuongTocDo(seg.tocDo?.duong);
  const trongFootage = duong && span > 0
    ? giayRaTheoDuong(duong, span, s)
    : giayClipTaiGiayNguon(s, rateCuaClip(seg));
  return seg.timelineStart + giuDau + trongFootage;
}

export interface NguonTimLoi {
  segments: readonly VideoSegment[];
  musicTracks: readonly MusicTrack[];
  sources: ReadonlyArray<{ url?: string | null; path?: string | null }>;
  /** Id dải nhạc đang cần hạ — không tự lấy chính nó làm nguồn lời. */
  truDaiId: string;
}

/**
 * Gom toàn bộ khoảng có lời nói trên trục timeline từ:
 *   1. `subtitles.vungLoi` (VAD) hoặc `subtitles.cues` của các clip xuất được;
 *   2. Các dải tiếng tách ra hoặc dải giọng đã bật «Làm sạch giọng» trên lane Audio khác
 *      (chỉ lấy làm fallback khi không có vùng lời/phụ đề nào chi tiết hơn phủ trong dải ấy).
 */
export function timKhoangLoiTrenThuoc(
  vao: NguonTimLoi,
  kheGop: number = MAC_DINH_DUCKING.kheGopSec,
): KhoangLoi[] {
  const tuClip: KhoangLoi[] = [];
  const clipCoChiTiet = new Set<string>();

  for (const seg of vao.segments) {
    if (seg.isSource || seg.isGroup || seg.isRetained === false) continue;
    // Clip đang câm và KHÔNG có dải tiếng tách ra thì không phát ra lời để cần hạ nhạc.
    const coTiengTach = Boolean(
      seg.tiengTachSang &&
        vao.musicTracks.some((m) => m.id === seg.tiengTachSang && !m.isMuted && m.duration > 0),
    );
    if (seg.isMuted && !coTiengTach) continue;

    const sub = seg.subtitles;
    if (!sub) continue;

    const vung = sub.vungLoi?.vung;
    if (vung && vung.length > 0) {
      let them = false;
      for (const [g0, g1] of vung) {
        const a = Math.max(seg.startTime, g0);
        const b = Math.min(seg.endTime, g1);
        if (b <= a) continue;
        const t0 = giayNguonSangThuoc(seg, a);
        const t1 = giayNguonSangThuoc(seg, b);
        if (t1 > t0) {
          tuClip.push({ batDau: t0, ketThuc: t1 });
          them = true;
        }
      }
      if (them && seg.tiengTachSang) clipCoChiTiet.add(seg.tiengTachSang);
      continue;
    }

    if (sub.cues.length > 0) {
      const giuDau = giayGiuDau(seg);
      const tran = seg.timelineStart + exactTimelineDuration(seg);
      let them = false;
      for (const c of sub.cues) {
        const t0 = Math.max(seg.timelineStart, seg.timelineStart + giuDau + c.batDau);
        const t1 = Math.min(tran, seg.timelineStart + giuDau + c.ketThuc);
        if (t1 > t0) {
          tuClip.push({ batDau: t0, ketThuc: t1 });
          them = true;
        }
      }
      if (them && seg.tiengTachSang) clipCoChiTiet.add(seg.tiengTachSang);
    }
  }

  const tuAudio: KhoangLoi[] = [];
  for (const m of vao.musicTracks) {
    if (m.id === vao.truDaiId || m.isMuted || !(m.duration > 0)) continue;
    // Nếu dải tiếng tách này đã có vùng lời chi tiết theo từng câu từ clip gốc thì không lấy cả khối dải.
    if (clipCoChiTiet.has(m.id)) continue;
    const laGiong = laTiengTachRa(m, vao.sources) || Boolean(m.giongSach);
    if (!laGiong) continue;
    tuAudio.push({ batDau: m.startTime, ketThuc: m.startTime + m.duration });
  }

  return gopKhoangLoi([...tuClip, ...tuAudio], kheGop);
}

export interface KetQuaDucking {
  duongCong: DuongCong;
  moc: DiemMoc[];
  /** Số đoạn lời nói đã hạ nhạc trên dải này (sau khi gộp). */
  soKhoang: number;
}

/**
 * Dựng đường cong âm lượng hạ nhạc cho một dải `dai` từ danh sách khoảng lời trên timeline.
 * Trả `null` khi không có khoảng lời nào giao với dải hoặc dải đang ở mức 0%.
 */
export function dungMocHaNhac(
  dai: DaiAmLuong & { startTime: number },
  khoangLoi: readonly KhoangLoi[],
  tuyChon: TuyChonDucking = {},
): KetQuaDucking | null {
  const dur = Math.max(0, Number.isFinite(dai.duration) ? dai.duration : 0);
  if (!(dur > 0.05)) return null;

  const mucGoc = kepAmLuong(dai.volume);
  if (mucGoc <= 0) return null;

  const db = tuyChon.mucHaDb ?? MAC_DINH_DUCKING.mucHaDb;
  const mucHa = kepAmLuong(mucGoc * heSoCuaDb(db));
  if (mucHa >= mucGoc) return null;

  const fadeVao = Math.max(0.05, tuyChon.fadeVaoSec ?? MAC_DINH_DUCKING.fadeVaoSec);
  const fadeRa = Math.max(0.05, tuyChon.fadeRaSec ?? MAC_DINH_DUCKING.fadeRaSec);
  const demTruoc = Math.max(0, tuyChon.demTruocSec ?? MAC_DINH_DUCKING.demTruocSec);
  const demSau = Math.max(0, tuyChon.demSauSec ?? MAC_DINH_DUCKING.demSauSec);
  /* Hai đoạn cách nhau ngắn hơn tổng dốc lên + xuống sẽ tạo một đỉnh nhọn nhấp nhô khó nghe ⇒ gộp luôn. */
  const kheGop = Math.max(tuyChon.kheGopSec ?? MAC_DINH_DUCKING.kheGopSec, fadeVao + fadeRa + 0.05);

  const giaoTho: KhoangLoi[] = [];
  for (const k of khoangLoi) {
    const a = k.batDau - demTruoc - dai.startTime;
    const b = k.ketThuc + demSau - dai.startTime;
    if (b <= 0 || a >= dur) continue;
    giaoTho.push({ batDau: Math.max(0, a), ketThuc: Math.min(dur, b) });
  }
  const giao = gopKhoangLoi(giaoTho, kheGop);
  if (giao.length === 0) return null;

  const mocTho: DiemMoc[] = [];
  const tron = (t: number) => Math.round(Math.max(0, Math.min(dur, t)) * 1000) / 1000;

  if (giao[0].batDau > 0.005) {
    mocTho.push({ tSec: 0, giaTri: mucGoc });
  }
  for (const k of giao) {
    if (k.batDau > 0.005) {
      const dauDoc = Math.max(0, k.batDau - fadeVao);
      mocTho.push({ tSec: tron(dauDoc), giaTri: mucGoc });
    }
    mocTho.push({ tSec: tron(k.batDau), giaTri: mucHa });
    mocTho.push({ tSec: tron(k.ketThuc), giaTri: mucHa });
    if (k.ketThuc < dur - 0.005) {
      const cuoiDoc = Math.min(dur, k.ketThuc + fadeRa);
      mocTho.push({ tSec: tron(cuoiDoc), giaTri: mucGoc });
    }
  }
  const mocCuoi = mocTho[mocTho.length - 1];
  if (!mocCuoi || mocCuoi.tSec < dur - 0.005) {
    mocTho.push({ tSec: tron(dur), giaTri: mucGoc });
  }

  const moc = chuanHoa(mocTho);
  if (moc.length < 2) return null;
  return {
    duongCong: { ...(dai.duongCong ?? {}), amLuong: moc },
    moc,
    soKhoang: giao.length,
  };
}
