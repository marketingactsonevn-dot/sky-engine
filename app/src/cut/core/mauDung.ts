/**
 * MẪU DỰNG CÓ Ô (HM-AI-25 + HM-FC-26, cụm C13) — phần THUẦN.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * MẪU = MỘT FILE DỰ ÁN BÌNH THƯỜNG CÓ CỜ «Ô» TRÊN NGUỒN — không kịch bản nào sống song song
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Boss dựng tay MỘT bản recap chuẩn (nhạc, cắt theo nhịp, chữ, logo) rồi «Lưu làm mẫu». Mẫu là đúng
 * tài liệu `.fastcut.json` của dự án ấy, thêm `oTrong` trên những NGUỒN là tư liệu của khách. Timeline
 * vẫn là sự thật duy nhất: điểm đặt, độ dài, tốc độ, chuyển cảnh, biến đổi của từng clip là của mẫu.
 *
 * LẤP Ô = ĐỔI FILE SAU MỘT NGUỒN, GIỮ NGUYÊN MỌI CLIP TRỎ VÀO NÓ. Ô là NGUỒN chứ không phải clip —
 * một nguồn có thể mang nhiều clip, và mọi thứ đọc cùng file ấy (dải tiếng đã tách, B-roll lấy từ
 * chính file ấy) đi theo nó với CÙNG một độ dời. Học Ý từ Concat (AGPL-3.0, chỉ học, viết lại):
 * `concat-project/src/commands/media.rs:66-117` (FillSlot đổi danh tính sau id, clip giữ start/độ
 * dài/tốc độ), `concat-host/src/templates.rs:228-264` (`slots_of` xếp ô theo lần xuất hiện đầu trên
 * timeline), `concat-project/src/model.rs:148-152` (cờ ô). HAI CHỖ SKY CỐ Ý LÀM KHÁC:
 *   · Concat đặt `source_start = 0` cho MỌI clip của ô ⇒ ô có ba clip thì cả ba đọc cùng một đoạn
 *     đầu file. SKY dời CẢ CỤM clip của ô cùng một độ dời: điểm vào mới = `diemVao` (mặc định 0) cho
 *     clip sớm nhất, các clip khác giữ khoảng cách tương đối như mẫu.
 *   · Concat cho clip ngắn hơn ô đứng khung cuối IM LẶNG. SKY mặc định CHẶN và nói lý do (lát 1,
 *     quyết định điều phối C13); Boss chọn «Giữ khung cuối» thì clip đọc quá đuôi file đứng ở khung cuối
 *     bằng CHÍNH trường `giuKhung.cuoi` của HM-FC-07 (lát 2, `giuCuoiChoO`) — và hộp nói ra từng ô giữ bao lâu.
 * Ô chữ học Ý DSL `{{tên}}` của Pixelle-Video (Apache-2.0, `pixelle_video/services/frame_html.py:
 * 176-308`) — viết lại: thay chuỗi thuần trên `OverlayItem.text`, KHÔNG thoát ký tự gì vì chữ của SKY
 * được VẼ thành PNG (`services/textRender.ts`), không đi qua `drawtext` của FFmpeg.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * BA LUẬT
 * ══════════════════════════════════════════════════════════════════════════════════════════
 *  1. IDENTITY: lấp mọi ô bằng CHÍNH file của mẫu, điểm vào = điểm vào cũ ⇒ tài liệu ra cho kế hoạch
 *     xuất trùng từng byte với dự án gốc (gate `check:cut:mau` khối C). Thứ mô tả FILE CŨ (nhịp của
 *     dải tiếng, phụ đề nghe từ tư liệu cũ) chỉ bị bỏ khi file hoặc điểm vào THẬT SỰ đổi.
 *  2. Mẫu không bao giờ mang thư mục xuất (`danhDauMau` xoá nó): clip của khách sau không được rơi vào
 *     thư mục của khách trước.
 *  3. Chữ trong `{{…}}` là TÊN Ô CHỮ do Boss tự gõ («{{Tên cô dâu}} & {{Tên chú rể}}»). Không trường
 *     `thamSo` nào trên lớp chữ — cái tên đã nằm trong chính câu chữ, một vật thứ hai chỉ để cãi nhau.
 *
 * Mẫu mở bằng nút MỞ DỰ ÁN (không qua «Tạo từ mẫu») là một dự án thường với tư liệu mẫu:
 * `applyProjectDocument` không đọc `oTrong`, store không mang cờ ô nào — không có «ô rỗng» nào để xuất nhầm.
 */
import type { FastCutProject, ProjectSource } from '../services/projectSchema';
import type { MusicTrack, OverlayItem, VideoSegment } from '../types';
import { rateCuaClip } from './tocDo';
import { APP_VERSION } from './version';
import { MIN_SEGMENT_SEC, doDaiFootageTrenThuoc, exactTimelineDuration } from './segmentQueries';
import { GIU_KHUNG_TOI_DA_SEC, chuanGiuKhung, giayGiuCuoi, type GiuKhung } from './giuKhung';
import { HOP_RONG_MIN, hopRongCua } from './chuHop';

/* ================================================================================================
 * CỜ Ô TRÊN NGUỒN
 * ============================================================================================== */

/** Khổ + nhịp của tư liệu mẫu — clip ảnh lấp vào ô dựng đúng khung này (HM-AI-05). */
export interface KhungO {
  width: number;
  height: number;
  fps: number;
}

/** Cờ «ô trống» của một nguồn trong mẫu. Vắng = nguồn thường (tài nguyên thiết kế của mẫu). */
export interface OTrongNguon {
  /** Tên ô Boss đặt («Ảnh cổng», «Clip trao nhẫn»). */
  ten: string;
  /** Khổ của tư liệu mẫu, nếu lúc lưu đã probe được. */
  khung?: KhungO;
}

export const TRAN_TEN_O = 60;

function laSoHuuHan(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

/** Đọc cờ ô từ file (dữ liệu người ngoài): tên rỗng/rác ⇒ không phải ô; khung hỏng ⇒ bỏ khung. */
export function docOTrong(raw: unknown): OTrongNguon | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const ten = typeof r.ten === 'string' ? r.ten.trim().slice(0, TRAN_TEN_O) : '';
  if (!ten) return null;
  const o: OTrongNguon = { ten };
  const k = r.khung;
  if (typeof k === 'object' && k !== null && !Array.isArray(k)) {
    const { width, height, fps } = k as Record<string, unknown>;
    if (
      laSoHuuHan(width) && laSoHuuHan(height) && laSoHuuHan(fps) &&
      width >= 16 && width <= 8192 && height >= 16 && height <= 8192 && fps > 0 && fps <= 240
    ) {
      o.khung = { width: Math.round(width), height: Math.round(height), fps };
    }
  }
  return o;
}

/* ================================================================================================
 * Ô NGUỒN CỦA MỘT MẪU
 * ============================================================================================== */

export interface OCuaMau {
  nguonId: string;
  /** 1-based, theo lần xuất hiện ĐẦU TIÊN trên timeline (Concat `slots_of`). */
  thu: number;
  ten: string;
  /** Tư liệu mẫu — gợi ý cho người lấp và là đường của phép IDENTITY. */
  duongMau: string;
  tenFileMau: string;
  /** Đoạn FILE mà timeline đọc từ nguồn này: giây sớm nhất / muộn nhất (mọi clip + dải + B-roll theo nó). */
  canTu: number;
  canDen: number;
  /** `canDen − canTu` — tư liệu mới phải dài ít nhất chừng này tính từ điểm vào. */
  doDaiCan: number;
  soClip: number;
  khung?: KhungO;
}

/** Nguồn của một clip: vắng `sourceId` = nguồn chính (sources[0]) — quy ước v1 của `store/sources.ts`. */
function nguonCuaClip(s: VideoSegment, idChinh: string | undefined): string | undefined {
  return s.sourceId ?? idChinh;
}

/** Dải tiếng / B-roll đọc từ CHÍNH file của nguồn (tiếng tách ra, B-roll lấy từ tư liệu) — đi theo ô. */
function theoDuong(duong: string, sourcePath: string | undefined): boolean {
  return !!sourcePath && sourcePath === duong;
}

/** Đoạn file mà một dải nhạc đọc: [offset, offset + độ dài × rate] (cùng phép `core/nhacMoc.ts`). */
function doanFileNhac(m: MusicTrack): [number, number] {
  const tu = m.sourceOffsetSec ?? 0;
  return [tu, tu + Math.max(0, m.duration) * rateCuaClip(m)];
}

function doanFileBroll(ov: OverlayItem): [number, number] {
  const tu = ov.sourceInSec ?? 0;
  return [tu, tu + Math.max(0, ov.duration) * rateCuaClip(ov)];
}

/**
 * Các ô của mẫu, xếp theo lần xuất hiện đầu trên timeline. Nguồn là ô mà KHÔNG có clip nào (chỉ còn
 * thanh nguồn) ⇒ đoạn cần rỗng: mọi tư liệu đều vừa.
 */
export function cacOCuaMau(mau: Pick<FastCutProject, 'sources' | 'segments' | 'musicTracks' | 'overlays'>): OCuaMau[] {
  const idChinh = mau.sources[0]?.id;
  const ra: (OCuaMau & { dauTimeline: number })[] = [];
  mau.sources.forEach((src, i) => {
    if (!src.oTrong) return;
    let canTu = Infinity;
    let canDen = -Infinity;
    let soClip = 0;
    let dauTimeline = Infinity;
    for (const s of mau.segments) {
      if (nguonCuaClip(s, idChinh) !== src.id || s.isSource) continue;
      soClip += 1;
      canTu = Math.min(canTu, s.startTime);
      canDen = Math.max(canDen, s.endTime);
      dauTimeline = Math.min(dauTimeline, s.timelineStart);
    }
    for (const m of mau.musicTracks) {
      if (!theoDuong(src.path, m.sourcePath)) continue;
      const [a, b] = doanFileNhac(m);
      canTu = Math.min(canTu, a);
      canDen = Math.max(canDen, b);
    }
    for (const ov of mau.overlays) {
      if (ov.type !== 'video' || !theoDuong(src.path, ov.sourcePath)) continue;
      const [a, b] = doanFileBroll(ov);
      canTu = Math.min(canTu, a);
      canDen = Math.max(canDen, b);
      dauTimeline = Math.min(dauTimeline, ov.startTime);
    }
    if (!Number.isFinite(canTu)) {
      canTu = 0;
      canDen = 0;
    }
    ra.push({
      nguonId: src.id,
      thu: 0,
      ten: src.oTrong.ten,
      duongMau: src.path,
      tenFileMau: src.name,
      canTu,
      canDen,
      doDaiCan: Math.max(0, canDen - canTu),
      soClip,
      ...(src.oTrong.khung ? { khung: src.oTrong.khung } : {}),
      dauTimeline: Number.isFinite(dauTimeline) ? dauTimeline : Number.MAX_SAFE_INTEGER + i,
    });
  });
  ra.sort((a, b) => a.dauTimeline - b.dauTimeline);
  return ra.map(({ dauTimeline: _bo, ...o }, i) => ({ ...o, thu: i + 1 }));
}

/* ================================================================================================
 * Ô CHỮ `{{tên}}`
 * ============================================================================================== */

/** Một ô chữ: `{{` + 1–40 ký tự không có ngoặc nhọn/xuống dòng + `}}`. Khoảng trắng hai đầu bỏ. */
const KHUON_O_CHU = /\{\{\s*([^{}\n]{1,40}?)\s*\}\}/g;

/** Tên các ô chữ trong mọi lớp CHỮ của mẫu, không trùng, theo thứ tự lớp rồi thứ tự trong câu. */
export function cacOChu(mau: Pick<FastCutProject, 'overlays'>): string[] {
  const thay = new Set<string>();
  for (const ov of mau.overlays) {
    if (ov.type !== 'text' || !ov.text) continue;
    for (const m of ov.text.matchAll(KHUON_O_CHU)) thay.add(m[1].trim());
  }
  return [...thay];
}

/** Thay mọi `{{tên}}` có giá trị; tên không có trong `giaTri` thì để nguyên (không nuốt chữ). */
export function thayOChu(text: string, giaTri: Readonly<Record<string, string>>): string {
  return text.replace(KHUON_O_CHU, (nguyen, ten: string) => {
    const k = ten.trim();
    return Object.prototype.hasOwnProperty.call(giaTri, k) ? giaTri[k] : nguyen;
  });
}

/* ================================================================================================
 * DẢI NHẠC NỀN — «nhạc chọn mỗi lần» (quyết định 21)
 * ============================================================================================== */

export interface NhacCuaMau {
  musicId: string;
  ten: string;
  duong: string;
  /** Giây FILE mà dải đọc (độ dài × rate) — bài thay phải dài ít nhất chừng này. */
  doDaiCan: number;
}

/**
 * Dải NHẠC của mẫu (bed Boss chọn), KHÔNG gồm dải tiếng tách từ tư liệu — dải ấy đi theo ô của nó.
 * Phân biệt bằng đường file: dải trỏ vào file của bất kỳ nguồn nào là tiếng của nguồn ấy (cùng câu
 * `laTiengTachRa` hỏi ở `core/tiengTach.ts`).
 */
export function cacNhacCuaMau(mau: Pick<FastCutProject, 'sources' | 'musicTracks'>): NhacCuaMau[] {
  const duongNguon = new Set(mau.sources.map((s) => s.path));
  return mau.musicTracks
    .filter((m) => !(m.sourcePath && duongNguon.has(m.sourcePath)))
    .map((m) => {
      const [a, b] = doanFileNhac(m);
      return { musicId: m.id, ten: m.title, duong: m.sourcePath ?? '', doDaiCan: Math.max(0, b - a) };
    });
}

/* ================================================================================================
 * TÀI NGUYÊN THIẾT KẾ CỦA MẪU — file mà dự án mới vẫn trỏ tới (rủi ro «mẫu trỏ tới nhạc đã bị xoá»)
 * ============================================================================================== */

export interface TaiNguyenMau {
  loai: 'nguon' | 'lop' | 'nhac';
  /** Id của nguồn / lớp phủ / dải nhạc — người gọi bỏ dải nhạc nền Boss đã chọn bài thay. */
  id: string;
  duong: string;
}

/**
 * Mọi file mà dự án tạo từ mẫu VẪN đọc nguyên đường cũ: nguồn không phải ô (intro studio), lớp ảnh/B-roll
 * và dải nhạc KHÔNG đi theo ô nào. Mỗi đường một lần. Chữ và lớp hiệu chỉnh không mang file.
 */
export function taiNguyenCuaMau(mau: Pick<FastCutProject, 'sources' | 'overlays' | 'musicTracks'>): TaiNguyenMau[] {
  const duongO = new Set(mau.sources.filter((s) => s.oTrong).map((s) => s.path));
  const thay = new Set<string>();
  const ra: TaiNguyenMau[] = [];
  const them = (loai: TaiNguyenMau['loai'], id: string, duong: string | undefined) => {
    if (!duong || duongO.has(duong) || thay.has(duong) || duong.startsWith('web:')) return;
    thay.add(duong);
    ra.push({ loai, id, duong });
  };
  for (const s of mau.sources) if (!s.oTrong) them('nguon', s.id, s.path);
  for (const ov of mau.overlays) if (ov.type === 'image' || ov.type === 'video') them('lop', ov.id, ov.sourcePath);
  for (const m of mau.musicTracks) them('nhac', m.id, m.sourcePath);
  return ra;
}

/* ================================================================================================
 * LẤP MẪU
 * ============================================================================================== */

/** Một file người dùng chọn cho một ô. */
export interface DienO {
  duong: string;
  ten: string;
  sizeBytes: number;
  /** Độ dài đo được (giây); `null` = chưa đo được ⇒ chặn. */
  doDai: number | null;
  /** Giây trong file mới mà clip sớm nhất của ô đọc từ đó. Vắng = 0. */
  diemVao?: number;
  /** File là clip ảnh vừa dựng (HM-AI-05): không tiếng, cắt chính xác. */
  laClipAnh?: boolean;
}

export interface DienNhac {
  duong: string;
  ten: string;
  sizeBytes?: number;
  doDai: number | null;
}

/**
 * Tư liệu mới NGẮN HƠN đoạn ô cần (lát 2 của C13). VẮNG = `'chan'` — đúng hành vi lát 1 (chặn + lý do),
 * tài liệu ra trùng từng byte. `'giuKhung'` — clip đọc quá đuôi file đứng ở khung cuối phần còn thiếu
 * (`giuCuoiChoO`). Boss chọn mỗi lần lấp (đặc tả HM-AI-25 bước 3: «hoặc đứng khung cuối, hoặc chặn; Boss chọn»).
 */
export type KhiNgan = 'chan' | 'giuKhung';

export interface DienMau {
  o: Readonly<Record<string, DienO | undefined>>;
  chu: Readonly<Record<string, string | undefined>>;
  /** Bài thay cho dải nhạc nền (theo `musicId`). Vắng = giữ bài của mẫu. */
  nhac?: Readonly<Record<string, DienNhac | undefined>>;
  /** Vắng = `'chan'`. */
  khiNgan?: KhiNgan;
}

export type LyDoChan =
  | { loai: 'thieuO'; nguonId: string; ten: string }
  | { loai: 'chuaDo'; nguonId: string; ten: string }
  | { loai: 'ngan'; nguonId: string; ten: string; can: number; co: number }
  /** Chọn «Giữ khung cuối» mà ô vẫn không lấp được — `vi` nói vì sao (xem `giuCuoiChoO`). */
  | { loai: 'khongGiuDuoc'; nguonId: string; ten: string; can: number; co: number; vi: ViKhongGiu }
  | { loai: 'thieuChu'; khoa: string }
  | { loai: 'nhacChuaDo'; musicId: string; ten: string }
  | { loai: 'nhacNgan'; musicId: string; ten: string; can: number; co: number };

/** Dung sai «đủ dài»: một phần nghìn giây — probe làm tròn 6 chữ số, clip ảnh tròn theo khung. */
const DUNG_SAI = 1e-3;

/**
 * Vì sao chưa tạo được — THEO THỨ TỰ người dùng phải sửa (ô trước, chữ sau, nhạc cuối). Rỗng = tạo
 * được. Nút chính đọc `[0]` làm lý do (luật «nút mờ + lý do, không ẩn»).
 */
export function lyDoChan(mau: FastCutProject, dien: DienMau): LyDoChan[] {
  const ra: LyDoChan[] = [];
  for (const o of cacOCuaMau(mau)) {
    const d = dien.o[o.nguonId];
    if (!d || !d.duong) {
      ra.push({ loai: 'thieuO', nguonId: o.nguonId, ten: o.ten });
      continue;
    }
    if (d.doDai === null || !(d.doDai > 0)) {
      ra.push({ loai: 'chuaDo', nguonId: o.nguonId, ten: o.ten });
      continue;
    }
    const can = Math.max(0, d.diemVao ?? 0) + o.doDaiCan;
    if (can > d.doDai + DUNG_SAI) {
      if (dien.khiNgan !== 'giuKhung') ra.push({ loai: 'ngan', nguonId: o.nguonId, ten: o.ten, can, co: d.doDai });
      else {
        const g = giuCuoiChoO(mau, o, d);
        if (!g.ok) ra.push({ loai: 'khongGiuDuoc', nguonId: o.nguonId, ten: o.ten, can, co: d.doDai, vi: g.vi });
      }
    }
  }
  for (const khoa of cacOChu(mau)) {
    if (!(dien.chu[khoa] ?? '').trim()) ra.push({ loai: 'thieuChu', khoa });
  }
  for (const n of cacNhacCuaMau(mau)) {
    const d = dien.nhac?.[n.musicId];
    if (!d) continue;
    if (d.doDai === null || !(d.doDai > 0)) ra.push({ loai: 'nhacChuaDo', musicId: n.musicId, ten: n.ten });
    else if (n.doDaiCan > d.doDai + DUNG_SAI) {
      ra.push({ loai: 'nhacNgan', musicId: n.musicId, ten: n.ten, can: n.doDaiCan, co: d.doDai });
    }
  }
  return ra;
}

/* ================================================================================================
 * TƯ LIỆU NGẮN HƠN Ô — lát 2: ĐỨNG KHUNG CUỐI bằng giữ khung của HM-FC-07
 * ============================================================================================== */

/**
 * Vì sao «Giữ khung cuối» không cứu được một ô ngắn:
 *  · `quaTran`  — một clip phải giữ lâu hơn `GIU_KHUNG_TOI_DA_SEC` (trần của HM-FC-07, 10 s mỗi đầu);
 *  · `ngoaiFile` — một clip (hay dải tiếng tách) BẮT ĐẦU sau khi file mới đã hết (còn < `MIN_SEGMENT_SEC`
 *    giây hình): không có khung nào của nó để giữ;
 *  · `broll`    — lớp B-roll lấy từ chính file ấy đọc quá đuôi: lớp phủ không có phần giữ khung.
 */
export type ViKhongGiu = 'quaTran' | 'ngoaiFile' | 'broll';

export interface KeHoachGiuCuoi {
  /** Clip id → `endTime` mới (giây nguồn ĐÃ dời, ≤ đuôi file) + `giuKhung` mới (giữ cuối cũ + phần thiếu). */
  clip: ReadonlyMap<string, { endTime: number; giuKhung: GiuKhung }>;
  /** Dải tiếng tách đọc quá đuôi file → độ dài mới trên thước (hết đúng lúc hình bắt đầu đứng: phần giữ im tiếng). */
  nhac: ReadonlyMap<string, number>;
  /** Giây giữ THÊM dài nhất trong các clip của ô — dòng của ô nói con số này. 0 = ô không cần giữ. */
  giuDaiNhat: number;
}

export type KetQuaGiuCuoi = { ok: true; keHoach: KeHoachGiuCuoi } | { ok: false; vi: ViKhongGiu };

/** Làm tròn LÊN tới mili giây — đơn vị của `giuKhung` (`chuanGiuKhung` tròn ms), để phần giữ không bao giờ hụt. */
function lenMs(x: number): number {
  return Math.ceil(x * 1000 - 1e-6) / 1000;
}

/**
 * Kế hoạch ĐỨNG KHUNG CUỐI cho một ô mà tư liệu `d` ngắn hơn đoạn ô cần. Thuần; không đụng mẫu.
 *
 * Mỗi clip của ô vẫn giữ `timelineStart` và BỀ DÀI TRÊN THƯỚC của mẫu (luật giữ nhịp). Clip đọc quá đuôi
 * file mới (sau khi dời cùng độ dời của cả cụm) bị cắt ở đuôi file, và phần thước còn thiếu thành giữ
 * khung CUỐI: `thieu = ⌈(ra − đuôi) / rate⌉ms`, `endTime = vao + (bề dài footage cũ − thieu) × rate`. Tổng
 * `footage + giữ` bằng bề dài cũ (sai số dấu phẩy động), nên mốc cắt không trôi. Giữ khung ĐẦU và giữ cuối
 * mẫu đã có được cộng giữ nguyên. Dải tiếng tách của ô bị cắt cùng chỗ (phần giữ im tiếng — luật HM-FC-07).
 */
export function giuCuoiChoO(
  mau: Pick<FastCutProject, 'sources' | 'segments' | 'musicTracks' | 'overlays'>,
  o: OCuaMau,
  d: DienO,
): KetQuaGiuCuoi {
  const het = d.doDai ?? 0;
  const doi = Math.max(0, d.diemVao ?? 0) - o.canTu;
  const idChinh = mau.sources[0]?.id;
  const clip = new Map<string, { endTime: number; giuKhung: GiuKhung }>();
  const nhac = new Map<string, number>();
  let giuDaiNhat = 0;
  for (const s of mau.segments) {
    if (s.isSource || nguonCuaClip(s, idChinh) !== o.nguonId) continue;
    const vao = s.startTime + doi;
    const ra = s.endTime + doi;
    if (ra <= het + DUNG_SAI) continue;
    if (het - vao < MIN_SEGMENT_SEC) return { ok: false, vi: 'ngoaiFile' };
    const rate = rateCuaClip(s);
    const thieu = lenMs((ra - het) / rate);
    const cuoi = giayGiuCuoi(s) + thieu;
    if (cuoi > GIU_KHUNG_TOI_DA_SEC + 1e-9) return { ok: false, vi: 'quaTran' };
    const giuKhung = chuanGiuKhung({ ...(s.giuKhung ?? {}), cuoi })!;
    clip.set(s.id, { endTime: Math.min(het, vao + (doDaiFootageTrenThuoc(s) - thieu) * rate), giuKhung });
    giuDaiNhat = Math.max(giuDaiNhat, thieu);
  }
  for (const m of mau.musicTracks) {
    if (!theoDuong(o.duongMau, m.sourcePath)) continue;
    const [a, b] = doanFileNhac(m);
    if (b + doi <= het + DUNG_SAI) continue;
    if (het - (a + doi) < MIN_SEGMENT_SEC) return { ok: false, vi: 'ngoaiFile' };
    nhac.set(m.id, (het - (a + doi)) / rateCuaClip(m));
  }
  for (const ov of mau.overlays) {
    if (ov.type !== 'video' || !theoDuong(o.duongMau, ov.sourcePath)) continue;
    if (doanFileBroll(ov)[1] + doi > het + DUNG_SAI) return { ok: false, vi: 'broll' };
  }
  return { ok: true, keHoach: { clip, nhac, giuDaiNhat } };
}

/**
 * Giây giữ khung cuối dài nhất của mỗi ô SẼ đứng khung (chỉ khi `khiNgan === 'giuKhung'`) — dòng của ô
 * trong hộp LẤP đọc số này để nói ra trước khi tạo (Concat giữ im lặng; SKY báo).
 */
export function giuCuoiCuaMau(mau: FastCutProject, dien: DienMau): Map<string, number> {
  const ra = new Map<string, number>();
  if (dien.khiNgan !== 'giuKhung') return ra;
  for (const o of cacOCuaMau(mau)) {
    const d = dien.o[o.nguonId];
    if (!d || !d.duong || d.doDai === null || !(d.doDai > 0)) continue;
    if (Math.max(0, d.diemVao ?? 0) + o.doDaiCan <= d.doDai + DUNG_SAI) continue;
    const g = giuCuoiChoO(mau, o, d);
    if (g.ok && g.keHoach.giuDaiNhat > 0) ra.set(o.nguonId, g.keHoach.giuDaiNhat);
  }
  return ra;
}

export interface KetQuaLapMau {
  doc: FastCutProject;
  /** Dải tiếng tách của ô được lấp bằng ẢNH (clip ảnh không có tiếng) — bị bỏ, người gọi báo một câu. */
  boDaiTieng: string[];
  /** Clip đứng khung cuối vì tư liệu ngắn hơn ô (lát 2) — người gọi báo một câu. Rỗng khi `khiNgan` vắng. */
  giuCuoi: string[];
}

/** Cộng độ dời vào một mốc TUỲ CHỌN (`sourceOffsetSec` / `sourceInSec`); kết quả 0 ⇒ bỏ khoá («vắng = 0»). */
function doiMoc<T extends object>(obj: T, khoa: 'sourceOffsetSec' | 'sourceInSec', doi: number): T {
  if (doi === 0) return obj;
  const r = { ...(obj as Record<string, unknown>) };
  const moi = Math.max(0, (typeof r[khoa] === 'number' ? (r[khoa] as number) : 0) + doi);
  if (moi === 0) delete r[khoa];
  else r[khoa] = moi;
  return r as T;
}

/** Bỏ các khoá mô tả FILE CŨ (nhịp dò trên bài cũ). */
function boNhip(m: MusicTrack): MusicTrack {
  const { bpm: _a, nhip: _b, ...con } = m;
  return con;
}

/**
 * Dựng DỰ ÁN MỚI từ mẫu + những gì người dùng điền. Không đụng mẫu. Ném khi `lyDoChan` còn lý do —
 * giao diện không bao giờ gọi tới đây lúc nút còn mờ, nên ném là lỗi lập trình chứ không phải lời.
 */
export function lapMau(mau: FastCutProject, dien: DienMau, now: Date = new Date()): KetQuaLapMau {
  const chan = lyDoChan(mau, dien);
  if (chan.length > 0) throw new Error(`lapMau: còn ${chan.length} lý do chặn (${chan[0].loai})`);

  const cacO = cacOCuaMau(mau);
  /** Mỗi ô: file mới + độ dời (giây file) áp cho mọi thứ đọc file cũ. */
  const doiTheoId = new Map<string, { d: DienO; doi: number; doiFile: boolean }>();
  for (const o of cacO) {
    const d = dien.o[o.nguonId]!;
    const doi = Math.max(0, d.diemVao ?? 0) - o.canTu;
    doiTheoId.set(o.nguonId, { d, doi, doiFile: d.duong !== o.duongMau || doi !== 0 });
  }
  /* Lát 2: ô ngắn + Boss chọn «Giữ khung cuối» ⇒ kế hoạch giữ (lyDoChan đã bảo đảm mọi kế hoạch `ok`). */
  const giuTheoClip = new Map<string, { endTime: number; giuKhung: GiuKhung }>();
  const giuTheoNhac = new Map<string, number>();
  if (dien.khiNgan === 'giuKhung') {
    for (const o of cacO) {
      const d = dien.o[o.nguonId]!;
      if (Math.max(0, d.diemVao ?? 0) + o.doDaiCan <= (d.doDai ?? 0) + DUNG_SAI) continue;
      const g = giuCuoiChoO(mau, o, d);
      if (!g.ok) continue;
      for (const [id, v] of g.keHoach.clip) giuTheoClip.set(id, v);
      for (const [id, v] of g.keHoach.nhac) giuTheoNhac.set(id, v);
    }
  }
  /** Đường file cũ của ô → ô (dải tiếng / B-roll tìm ô của mình bằng đường). */
  const oTheoDuong = new Map<string, string>();
  for (const o of cacO) if (!oTheoDuong.has(o.duongMau)) oTheoDuong.set(o.duongMau, o.nguonId);

  const sources: ProjectSource[] = mau.sources.map((src) => {
    const { oTrong: _bo, ...con } = src;
    const lap = doiTheoId.get(src.id);
    return lap ? { ...con, path: lap.d.duong, name: lap.d.ten, sizeBytes: lap.d.sizeBytes } : con;
  });

  /* DẢI NHẠC: tiếng tách của ô ⇒ theo ô (hoặc bị bỏ nếu ô lấp bằng ẢNH); nhạc nền ⇒ thay nếu Boss chọn bài. */
  const boDaiTieng: string[] = [];
  const musicTracks: MusicTrack[] = [];
  for (const m of mau.musicTracks) {
    const nguonId = m.sourcePath ? oTheoDuong.get(m.sourcePath) : undefined;
    const lap = nguonId ? doiTheoId.get(nguonId) : undefined;
    if (lap) {
      if (lap.d.laClipAnh) {
        boDaiTieng.push(m.id);
        continue;
      }
      if (!lap.doiFile) {
        musicTracks.push(m);
        continue;
      }
      let moi: MusicTrack = { ...boNhip(m), sourcePath: lap.d.duong, audioUrl: '' };
      moi = doiMoc(moi, 'sourceOffsetSec', lap.doi);
      const dai = giuTheoNhac.get(m.id);
      if (dai !== undefined) moi = { ...moi, duration: dai };
      if ('sourceDurationSec' in m || lap.d.doDai) moi = { ...moi, sourceDurationSec: lap.d.doDai ?? 0 };
      musicTracks.push(moi);
      continue;
    }
    const bai = dien.nhac?.[m.id];
    if (bai && bai.duong && bai.duong !== m.sourcePath) {
      const { sourceOffsetSec: _o, ...con } = boNhip(m);
      musicTracks.push({
        ...con,
        title: bai.ten.replace(/\.[^.]+$/, '') || con.title,
        audioUrl: '',
        sourcePath: bai.duong,
        sourceDurationSec: bai.doDai ?? 0,
      });
      continue;
    }
    musicTracks.push(m);
  }
  const daBo = new Set(boDaiTieng);

  const idChinh = mau.sources[0]?.id;
  const segments: VideoSegment[] = mau.segments.map((s) => {
    const nguonId = nguonCuaClip(s, idChinh);
    const lap = nguonId ? doiTheoId.get(nguonId) : undefined;
    let moi: VideoSegment = s;
    if (lap) {
      if (s.isSource) {
        // Thanh nguồn phủ TRỌN file: dài theo file mới; `updateSourceClipDuration` sẽ khẳng định lại sau probe.
        if (lap.doiFile && lap.d.doDai) moi = { ...s, endTime: s.startTime + lap.d.doDai };
      } else if (lap.doiFile) {
        const { subtitles: _pd, ...con } = s;
        moi = { ...con, startTime: s.startTime + lap.doi, endTime: s.endTime + lap.doi };
        const giu = giuTheoClip.get(s.id);
        if (giu) moi = { ...moi, endTime: giu.endTime, giuKhung: giu.giuKhung };
        // Clip ảnh GOP dài ⇒ cắt copy lùi về khung khoá đầu (đo ở HM-AI-05) — ghim precise như cú thả ảnh.
        if (lap.d.laClipAnh && !s.cutMode) moi = { ...moi, cutMode: 'precise' };
      }
    }
    if (daBo.size > 0 && (moi.musicIds?.some((id) => daBo.has(id)) || (moi.tiengTachSang && daBo.has(moi.tiengTachSang)))) {
      const { tiengTachSang, ...con } = moi;
      moi = {
        ...con,
        musicIds: (moi.musicIds ?? []).filter((id) => !daBo.has(id)),
        ...(tiengTachSang && !daBo.has(tiengTachSang) ? { tiengTachSang } : {}),
      };
    }
    return moi;
  });

  const giaTriChu: Record<string, string> = {};
  for (const [k, v] of Object.entries(dien.chu)) if (typeof v === 'string') giaTriChu[k] = v.trim();
  const overlays: OverlayItem[] = mau.overlays.map((ov) => {
    if (ov.type === 'text') {
      if (!ov.text || !ov.text.includes('{{')) return ov;
      const text = thayOChu(ov.text, giaTriChu);
      return text === ov.text ? ov : { ...ov, text };
    }
    const nguonId = ov.sourcePath ? oTheoDuong.get(ov.sourcePath) : undefined;
    const lap = nguonId ? doiTheoId.get(nguonId) : undefined;
    if (!lap || !lap.doiFile) return ov;
    const { contentUrl: _u, ...con } = ov;
    let moi: OverlayItem = { ...con, sourcePath: lap.d.duong };
    if (ov.type === 'video') moi = doiMoc(moi, 'sourceInSec', lap.doi);
    return moi;
  });

  return {
    doc: {
      ...mau,
      savedAt: now.toISOString(),
      appVersion: APP_VERSION,
      sources,
      segments,
      overlays,
      musicTracks,
      tracks: mau.tracks.map((t) => ({ ...t })),
      cutSettings: { ...mau.cutSettings },
    },
    boDaiTieng,
    giuCuoi: [...giuTheoClip.keys()],
  };
}

/* ================================================================================================
 * CHỮ THAY VỪA KHUNG — lát 2: đi qua HỘP CHỮ sẵn có (HM-FC-19), không bộ bố trí thứ hai
 * ============================================================================================== */

/**
 * Lề an toàn cho chữ, % bề ngang mỗi mép (vùng «title-safe» 90 %). Chữ của khách tràn quá lề này mới
 * được gắn hộp; chữ vừa thì lớp giữ nguyên từng byte (không hộp ⇒ nhánh vẽ cũ, PNG trùng byte).
 */
export const LE_AN_TOAN_CHU = 5;

/**
 * Bề ngang khung (px@720) mà lớp chữ của mẫu vẽ lên. Chữ co giãn theo CHIỀU CAO khung (hợp đồng px@720 ở
 * `components/overlayStage.ts`), nên bề ngang = 720 × tỉ lệ khung: khổ xem trước của mẫu; «source» ⇒
 * khổ tư liệu mẫu của ô đầu có ghi khổ; không biết gì ⇒ 16:9.
 */
export function beNgangKhung720(mau: Pick<FastCutProject, 'previewFraming' | 'sources'>): number {
  let tiLe = 0;
  const f = mau.previewFraming;
  if (f && f !== 'source') {
    const [a, b] = f.split(':').map(Number);
    if (a > 0 && b > 0) tiLe = a / b;
  }
  if (!(tiLe > 0)) {
    const k = mau.sources.find((s) => s.oTrong?.khung)?.oTrong?.khung;
    if (k && k.width > 0 && k.height > 0) tiLe = k.width / k.height;
  }
  return 720 * (tiLe > 0 ? tiLe : 16 / 9);
}

/** Bề ngang hộp tối đa (px@720) cho lớp có TÂM ở `positionX` % — không mép nào vượt lề an toàn. */
export function hopToiDaChoLop(positionX: number | undefined, beNgang720: number): number {
  const x = Math.min(100, Math.max(0, Number.isFinite(positionX) ? (positionX as number) : 50));
  const nua = Math.min(x - LE_AN_TOAN_CHU, 100 - LE_AN_TOAN_CHU - x);
  return (Math.max(0, 2 * nua) / 100) * beNgang720;
}

/** Số đo của một lớp chữ ở cỡ ĐỈNH, px@720 — người gọi đo bằng cây thước chung của khung xem/file ra. */
export interface DoChuLop {
  /** Bề rộng dòng dài nhất. */
  rong: number;
  /** Số dòng người dựng tự gõ (sau khi thay). */
  soDong: number;
}

/**
 * Lớp chữ ĐÃ THAY ô chữ, KHÔNG có hộp, mà chữ mới rộng quá vùng an toàn ⇒ gắn HỘP CHỮ của HM-FC-19:
 * `hopRong` = bề ngang an toàn quanh tâm lớp, `tuCo` = số dòng tự gõ + 1 (tối đa 3) — chữ xuống thêm
 * một dòng, còn dài nữa thì co cỡ (tìm nhị phân sẵn có, không bao giờ phóng to). Lớp đã có hộp: bố trí
 * sẵn có tự lo, không đụng. Chữ vừa: không đụng. Cùng MỘT `boTriChuCua` cho khung xem và tấm PNG của
 * file ra nên xem thử = xuất. Đo là việc của người gọi (`doChu`), để hàm này thuần.
 */
export function vuaChuDaThay(
  mau: Pick<FastCutProject, 'overlays' | 'previewFraming' | 'sources'>,
  doc: FastCutProject,
  doChu: (ov: OverlayItem) => DoChuLop,
): { doc: FastCutProject; lop: string[] } {
  const beNgang = beNgangKhung720(mau);
  const cu = new Map(mau.overlays.map((o) => [o.id, o]));
  const lop: string[] = [];
  const overlays = doc.overlays.map((ov) => {
    if (ov.type !== 'text' || !ov.text) return ov;
    const goc = cu.get(ov.id);
    if (!goc || goc.text === ov.text || hopRongCua(ov.hopRong) !== null) return ov;
    const cho = hopToiDaChoLop(ov.positionX, beNgang);
    const { rong, soDong } = doChu(ov);
    if (rong <= cho) return ov;
    lop.push(ov.id);
    const tuCo = Math.min(3, Math.max(1, soDong) + 1) as 1 | 2 | 3;
    return { ...ov, hopRong: hopRongCua(Math.max(HOP_RONG_MIN, Math.floor(cho)))!, tuCo };
  });
  return lop.length > 0 ? { doc: { ...doc, overlays }, lop } : { doc, lop };
}

/* ================================================================================================
 * GÓI MẪU — XUẤT / NHẬP MANG THEO TÀI NGUYÊN (lát 2)
 * ============================================================================================== */

/**
 * Mẫu trong thư viện trỏ tài nguyên thiết kế (logo, nhạc nền, intro) bằng ĐƯỜNG TUYỆT ĐỐI của máy dựng
 * nó. Gói mẫu là MỘT THƯ MỤC: `<tên>.mau-dung.json` + `tai-nguyen/NN-<tên file>`. Trong gói, mọi đường
 * tài nguyên là đường TƯƠNG ĐỐI `tai-nguyen/…`; nhập gói thì chép từng file vào thư mục dữ liệu app rồi
 * đổi đường về đó — mẫu nhập xong không còn phụ thuộc thư mục gói hay máy cũ. Đường của Ô không đổi:
 * ô là chỗ tư liệu khách vào, không bao giờ được đọc (lấp là thay nó).
 * Chép bằng cửa FFmpeg sẵn có (`run_cut` + `engine/chepTaiNguyen.ts`), không lệnh IPC mới.
 */
export const DINH_DANG_GOI_MAU = 'fastcut-mau-dung-goi';
export const DUOI_GOI_MAU = '.mau-dung.json';
export const THU_MUC_TAI_NGUYEN_GOI = 'tai-nguyen';

export interface TepGoiMau {
  /** Đường TƯƠNG ĐỐI trong gói: `tai-nguyen/NN-<tên>`. */
  duong: string;
  loai: TaiNguyenMau['loai'];
}

export interface GoiMau {
  format: typeof DINH_DANG_GOI_MAU;
  version: 1;
  ten: string;
  luuLuc: string;
  /** Nguyên văn `.fastcut.json` của mẫu, đường tài nguyên đã đổi sang `tai-nguyen/…`. */
  duAn: string;
  taiNguyen: TepGoiMau[];
}

/**
 * Tên file/thư mục an toàn trên macOS lẫn Windows và với FFmpeg — chữ, số, khoảng trắng, `._()-`;
 * mọi thứ khác (kể cả `%`, thứ muxer ảnh đọc là khuôn dãy số) thành `_`. Rỗng ⇒ `mau`.
 */
export function tenTepAnToan(ten: string): string {
  const s = ten
    .normalize('NFC')
    .replace(/[^\p{L}\p{N} ._()-]+/gu, '_')
    .replace(/\s+/g, ' ')
    .replace(/^[ .]+|[ .]+$/g, '')
    .slice(0, 80);
  return s || 'mau';
}

/**
 * Đổi đường tài nguyên theo `bang` (đường cũ → mới) ở cả ba chỗ mang file: nguồn KHÔNG phải ô, lớp
 * ảnh/B-roll, dải nhạc. Đường không có trong bảng giữ nguyên. URL phiên của lớp/dải bị bỏ — bộ mở dự án
 * dựng lại từ đường mới (`reviveUrls`).
 */
export function doiDuongTaiNguyen(mau: FastCutProject, bang: ReadonlyMap<string, string>): FastCutProject {
  const moi = (p: string | undefined) => (p !== undefined ? bang.get(p) : undefined);
  return {
    ...mau,
    sources: mau.sources.map((s) => {
      const m = s.oTrong ? undefined : moi(s.path);
      return m === undefined ? s : { ...s, path: m };
    }),
    overlays: mau.overlays.map((ov) => {
      const m = ov.type === 'image' || ov.type === 'video' ? moi(ov.sourcePath) : undefined;
      if (m === undefined) return ov;
      const { contentUrl: _u, ...con } = ov;
      return { ...con, sourcePath: m };
    }),
    musicTracks: mau.musicTracks.map((t) => {
      const m = moi(t.sourcePath);
      return m === undefined ? t : { ...t, sourcePath: m, audioUrl: '' };
    }),
  };
}

/** Đóng gói: tài liệu gói (đường tương đối) + danh sách file phải chép (`tu` tuyệt đối → `toi` tương đối). */
export function dongGoiMau(
  mau: FastCutProject,
  ten: string,
  luuLuc: string,
): { goi: GoiMau; chep: { tu: string; toi: string }[] } {
  const bang = new Map<string, string>();
  const chep: { tu: string; toi: string }[] = [];
  const taiNguyen: TepGoiMau[] = [];
  taiNguyenCuaMau(mau).forEach((tn, i) => {
    const toi = `${THU_MUC_TAI_NGUYEN_GOI}/${String(i + 1).padStart(2, '0')}-${tenTepAnToan(tn.duong.split(/[\\/]/).pop() ?? '')}`;
    bang.set(tn.duong, toi);
    chep.push({ tu: tn.duong, toi });
    taiNguyen.push({ duong: toi, loai: tn.loai });
  });
  return {
    goi: {
      format: DINH_DANG_GOI_MAU,
      version: 1,
      ten: ten.trim().slice(0, TRAN_TEN_O),
      luuLuc,
      duAn: JSON.stringify(doiDuongTaiNguyen(mau, bang)),
      taiNguyen,
    },
    chep,
  };
}

const KHUON_TEP_GOI = new RegExp(`^${THU_MUC_TAI_NGUYEN_GOI}/[^/\\\\]+$`);

/**
 * Đọc tài liệu gói. Không phải gói / bản gói mới hơn / tên trống / đường tài nguyên thoát khỏi
 * `tai-nguyen/` (`..`, tuyệt đối, gạch ngược) ⇒ NÉM, người gọi nói một câu và không ghi gì.
 */
export function docGoiMau(text: string): GoiMau {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error('not a template package');
  }
  const r = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  if (r.format !== DINH_DANG_GOI_MAU) throw new Error('not a template package');
  if (r.version !== 1) throw new Error('newer template package');
  if (typeof r.ten !== 'string' || !r.ten.trim() || typeof r.duAn !== 'string' || !Array.isArray(r.taiNguyen)) {
    throw new Error('damaged template package');
  }
  const thay = new Set<string>();
  const taiNguyen: TepGoiMau[] = [];
  for (const x of r.taiNguyen) {
    const { duong, loai } = (typeof x === 'object' && x !== null ? x : {}) as Record<string, unknown>;
    if (typeof duong !== 'string' || !KHUON_TEP_GOI.test(duong) || duong.split('/').includes('..') || thay.has(duong)) {
      throw new Error('damaged template package');
    }
    if (loai !== 'nguon' && loai !== 'lop' && loai !== 'nhac') throw new Error('damaged template package');
    thay.add(duong);
    taiNguyen.push({ duong, loai });
  }
  return {
    format: DINH_DANG_GOI_MAU,
    version: 1,
    ten: r.ten.trim().slice(0, TRAN_TEN_O),
    luuLuc: typeof r.luuLuc === 'string' ? r.luuLuc : '',
    duAn: r.duAn,
    taiNguyen,
  };
}

/* ================================================================================================
 * LƯU LÀM MẪU
 * ============================================================================================== */

export interface ChonO {
  nguonId: string;
  ten: string;
  khung?: KhungO;
}

/**
 * Dự án → mẫu: đánh dấu ô trên các nguồn đã chọn và XOÁ thư mục xuất (luật 2 đầu file). Nguồn không
 * chọn giữ nguyên — đó là tài nguyên thiết kế của mẫu (intro studio, logo động…).
 */
export function danhDauMau(doc: FastCutProject, cacO: readonly ChonO[]): FastCutProject {
  const theoId = new Map(cacO.map((o) => [o.nguonId, o]));
  return {
    ...doc,
    sources: doc.sources.map((src) => {
      const { oTrong: _cu, ...con } = src;
      const o = theoId.get(src.id);
      const ten = o?.ten.trim().slice(0, TRAN_TEN_O);
      return o && ten ? { ...con, oTrong: { ten, ...(o.khung ? { khung: { ...o.khung } } : {}) } } : con;
    }),
    cutSettings: { ...doc.cutSettings, outputDir: '' },
  };
}

/* ================================================================================================
 * THƯ VIỆN MẪU — MỘT file JSON trong thư mục dữ liệu app (`<appData>/mau-dung/thu-vien-mau.json`)
 * ============================================================================================== */

/**
 * Mỗi mục giữ NGUYÊN VĂN một `.fastcut.json` (chuỗi) — mẫu vẫn đúng là «một file dự án bình
 * thường», đọc bằng chính `parseProjectDocument`, và một bản app sau đổi schema không làm hỏng
 * cả thư viện: mục nào không đọc nổi thì chỉ mục ấy báo lỗi.
 * Không cache số ô / độ dài ở đây: chúng suy được từ tài liệu, lưu kèm là vật thứ hai phải khớp.
 */
export interface MucMau {
  id: string;
  ten: string;
  /** ISO 8601. */
  luuLuc: string;
  duAn: string;
}

export interface ThuVienMau {
  format: 'fastcut-mau-dung';
  version: 1;
  mau: MucMau[];
}

export const THU_VIEN_MAU_RONG: ThuVienMau = Object.freeze({ format: 'fastcut-mau-dung', version: 1, mau: [] }) as ThuVienMau;

/** Đọc thư viện. Chữ không phải thư viện ⇒ ném (người gọi KHÔNG được coi là «trống» rồi ghi đè). */
export function docThuVienMau(text: string): ThuVienMau {
  const raw: unknown = JSON.parse(text);
  if (typeof raw !== 'object' || raw === null || (raw as Record<string, unknown>).format !== 'fastcut-mau-dung') {
    throw new Error('not a template library');
  }
  const ds = (raw as Record<string, unknown>).mau;
  const mau: MucMau[] = [];
  const thay = new Set<string>();
  if (Array.isArray(ds)) {
    for (const m of ds) {
      if (typeof m !== 'object' || m === null) continue;
      const { id, ten, luuLuc, duAn } = m as Record<string, unknown>;
      if (typeof id !== 'string' || !id || thay.has(id)) continue;
      if (typeof ten !== 'string' || !ten.trim() || typeof duAn !== 'string') continue;
      thay.add(id);
      mau.push({ id, ten: ten.trim().slice(0, TRAN_TEN_O), luuLuc: typeof luuLuc === 'string' ? luuLuc : '', duAn });
    }
  }
  return { format: 'fastcut-mau-dung', version: 1, mau };
}

/** Thêm (hoặc thay mục CÙNG TÊN — gõ lại tên cũ là ghi đè mẫu ấy), mục mới lên đầu. */
export function themMau(tv: ThuVienMau, muc: MucMau): ThuVienMau {
  const khoa = muc.ten.trim().toLocaleLowerCase('vi');
  return { ...tv, mau: [muc, ...tv.mau.filter((m) => m.ten.trim().toLocaleLowerCase('vi') !== khoa)] };
}

export function xoaMau(tv: ThuVienMau, id: string): ThuVienMau {
  return { ...tv, mau: tv.mau.filter((m) => m.id !== id) };
}

export function trungTenMau(tv: ThuVienMau, ten: string): MucMau | undefined {
  const khoa = ten.trim().toLocaleLowerCase('vi');
  return khoa ? tv.mau.find((m) => m.ten.trim().toLocaleLowerCase('vi') === khoa) : undefined;
}

/** Tên cho mẫu NHẬP vào: trùng một mẫu đã có ⇒ thêm « (2)», « (3)»… — nhập không bao giờ ghi đè mẫu nào. */
export function tenMauKhongTrung(tv: ThuVienMau, ten: string): string {
  const goc = ten.trim().slice(0, TRAN_TEN_O);
  if (!trungTenMau(tv, goc)) return goc;
  for (let i = 2; ; i++) {
    const duoi = ` (${i})`;
    const thu = `${goc.slice(0, TRAN_TEN_O - duoi.length)}${duoi}`;
    if (!trungTenMau(tv, thu)) return thu;
  }
}

/** Tổng độ dài timeline của mẫu (giây) — dòng phụ của danh sách. */
export function doDaiTimelineMau(mau: Pick<FastCutProject, 'segments'>): number {
  let cuoi = 0;
  for (const s of mau.segments) {
    if (s.isGroup) continue;
    cuoi = Math.max(cuoi, s.timelineStart + exactTimelineDuration(s));
  }
  return cuoi;
}
