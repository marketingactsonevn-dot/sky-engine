import { chuanBienDoi } from '../core/bienDoiClip';
/**
 * SCHEMA FILE DỰ ÁN `.fastcut.json` — phần THUẦN của projectFile.ts, tách riêng (Mũi M, 20/08).
 *
 * VÌ SAO TÁCH: `projectFile.ts` còn phần LƯU/MỞ nên nó import `host.ts` → store của HOST, mà
 * store host đọc `import.meta.env` lúc nạp — script kiểm chạy dưới node (tsx) chết ngay ở
 * import. Parse/build lại là thứ gate `verify-multi-source.ts` PHẢI gọi bản thật (luật mẫu-số-0:
 * kiểm một bản chép tay là kiểm cái không ai chạy). File này vì thế CHỈ được import những thứ
 * node nuốt được: types, i18n (đã tự chống thiếu window), core/id. Thêm import nào kéo theo
 * host/engine là gate multi-source đỏ ngay ở dòng import — đó là chủ ý, đừng «sửa» bằng cách
 * chuyển gate sang mock.
 *
 * Toàn bộ luật định dạng (v1→v2, kiểm hình dạng từng dòng, vì sao khoá lỗi là câu tiếng người)
 * vẫn đọc ở docstring đầu `projectFile.ts` — đây chỉ là chỗ Ở của mã, không phải chỗ Ở của hồ sơ.
 */

import { chuanTocDo, doDaiTimelineCuaDoanNguon, laTocDoThuong, rateCuaClip, tocDoHangSo } from '../core/tocDo';
import { chuanGiuKhung, tongGiuKhung } from '../core/giuKhung';
import { matNaCuaClip } from '../core/matNa';
import { docHoaTron } from '../core/hoaTron';
import { docTiengBroll } from '../core/tiengBroll';
import { newId } from '../core/id';
import { chuanHoa, coMoc } from '../core/duongCong';
import { docChuyenDong } from '../core/chuyenDongMau';
import { LUAT_CO_MOI, tranCoCua } from '../core/coKhungHinh';
import { hopRongCua, tuCoCua } from '../core/chuHop';
import { TRACK_CHINH, TRACK_LOP_PHU, TRACK_TIENG, sapLaiTheoTrack, tracksMacDinh } from '../core/track';
import type { DiemMoc, DuongCong, KenhDuongCong } from '../core/duongCong';
import type { MusicTrack, OverlayItem, PreviewFraming, Track, VideoSegment } from '../types';
import { DEFAULT_PREVIEW_FRAMING } from '../types';
import { DEFAULT_RENDER_SETTINGS } from '../core/types';
import type { CutMode, RenderSettings } from '../core/types';
import { APP_VERSION } from '../core/version';
import type { KieuChuyenCanh, SourceRef } from '../engine/types';
import { KIEU_CHUYEN_CANH } from '../engine/types';
/* Hình học overlay thuần — `overlayStage.ts` chỉ import KIỂU từ `../types`, không React, không
   DOM, không store; node nuốt được, nên nó không phá luật import ghi ở đầu file. Nhập để miền
   kẹp của file dự án là CHÍNH miền preview/rasteriser dùng, không phải một bản chép tay. */
import { STROKE_WIDTH_MAX, STROKE_WIDTH_MIN, normaliseRotation } from '../components/overlayStage';
// Type-only: xoá lúc biên dịch, KHÔNG kéo store (và chuỗi import của nó) vào node.
import type { useStore } from '../store/useStore';
import { getLang, translate } from '../../lib/i18n';
import { laTiengTachRa } from '../core/tiengTach';
// Mẫu dựng (HM-AI-25): `core/mauDung.ts` thuần, chỉ `import type` ngược về file này — không vòng lúc chạy.
import { docOTrong, type OTrongNguon } from '../core/mauDung';
/* `lutLibrary.ts` là DANH MỤC THUẦN — không React, không DOM, không store; nó chạm
   `import.meta.env` đúng một lần và có `?.` sẵn cho node (xem khối `FALLBACK_ROOT` bên đó), nên
   nó không phá luật import ghi ở đầu file. Nhập để bộ đọc từ chối được một `lutId` không có
   trong kho — xem `laLutCoThat`. */
import { laLutCoThat } from '../../lib/lutLibrary';
/* `phuDeService.ts` KHÔNG import gì cả — không React, không DOM, không store, không
   `import.meta.env`. Nó là file thuần nhất trong `services/`, nên nó không phá luật import ghi
   ở đầu file. Nhập để bộ đọc kẹp cue rác bằng CHÍNH cái sàn mà bộ đọc `.srt` dùng
   (`SAN_THOI_LUONG_CUE`), không phải bằng một con số chép tay đứng cạnh nó. */
import { SAN_THOI_LUONG_CUE } from './phuDeService';
/* `core/fingerprint.ts` là hàm THUẦN — không React, không DOM, không store — nên nó không phá
   luật import ghi ở đầu file. Nhập để bộ đọc kẹp chín núm chỉnh màu bằng CHÍNH phép mà con dấu
   ô 18 dùng, không phải một bản chép tay đứng cạnh nó (cùng lẽ với `SAN_THOI_LUONG_CUE` ngay
   trên). */
import { chinhMauCuaClip, lutCuongCuaClip, minDaCuaClip } from '../core/fingerprint';
import { docHieuUngClip } from '../hieuUng';
import type { BangPhuDe, CuePhuDe, KieuPhuDe, TenRieng, TuPhuDe } from './phuDeService';
import { docVungLoiNguon } from '../core/vungLoi';
/* `lib/dinhDangLuu.ts` là khung định dạng lưu dùng chung (HM-KT-04) — THUẦN, không import gì
   ngoài chính nó, nên không phá luật import ghi ở đầu file. */
import {
  LoiDinhDang,
  dapTruongLa,
  dapTruongLaTheoId,
  docJson,
  khaiDinhDang,
  khoaBiet,
  tachTruongLa,
  tachTruongLaTheoId,
} from '../../lib/dinhDangLuu';
import type { TruongLa } from '../../lib/dinhDangLuu';

/** Nhãn nhận dạng trong nội dung — một file JSON lạ chọn nhầm ra một câu, không ra một dự án hỏng. */
const PROJECT_FORMAT = 'fastcut-project';
/**
 * V2 (Mũi M, 20/08): `source` đơn → `sources[]` (thứ tự = danh sách, [0] = nguồn chính) và
 * segments mang `sourceId`. GHI luôn v2; ĐỌC nhận cả v1 — nâng cấp tại chỗ lúc parse (sinh id
 * mới cho `doc.source`, gán id ấy cho mọi segment). Máy Đại ca đang có `fastcut-session.json`
 * v1: parse không nhận v1 ngay bản đầu là khởi động sau update MẤT PHIÊN — tội nặng.
 */
/* 3 từ 10/09 (FC-1): thêm `segment.tocDo`. v1 và v2 vẫn mở được — trường vắng = 1×.
 * 4 từ 11/09 (FC-4): thêm `OverlayItem.type = 'adjust'` (lớp hiệu chỉnh) + `mau`/`lutId`/
 * `lutCuong`/`tat`/`name`. NÂNG SỐ LÀ BẮT BUỘC ở đây, khác tiền lệ `previewFraming` (cố ý không
 * nâng): `validateOverlay` NÉM khi gặp `type` lạ, nên một bản cài CŨ mở file có lớp hiệu chỉnh
 * sẽ hỏng CẢ FILE thay vì bỏ qua một trường lạ. Nâng số đổi câu ấy thành «file của bản mới hơn» —
 * một câu người dùng đọc được, thay cho «không phải file Fast Cut». v3 vẫn mở được.
 *
 * NÂNG SỐ TỪ NAY ĐI QUA THANG `DINH_DANG_DU_AN` ngay dưới (HM-FC-38): thêm MỘT bậc
 * `{ tu: 4, … }` + fixture `scripts/dinhdang/fixtures/fastcut-project/v4.json` đã có sẵn làm mẫu
 * đối chứng. Mỗi đợt chỉ nâng MỘT lần (gom mọi trường mới của đợt vào cùng một bậc); trường mới TUỲ CHỌN
 * thì không cần nâng — `docs/WS-FAST-CUT.md` §3.4 luật 2, `docs/BAY-FAST-CUT.md` §C-63. */
const PROJECT_VERSION = 4;

/**
 * BẬC v1 → v2 (Mũi M, 20/08): `source` đơn thành `sources[0]` với một id MỚI, và mọi segment được
 * gán ĐÍCH DANH id ấy — tường minh thay vì dựa vào quy ước «undefined = nguồn chính», để file lưu
 * lại lần sau tự nói rõ nó trỏ đâu. Nguồn nhãn `web:` (bản web) không dựng lại được ⇒ không nguồn.
 * Kiểm `source` bằng CHÍNH `validateSource` — câu lỗi của file v1 hỏng giữ nguyên chữ.
 */
function nangV1LenV2(raw: Record<string, unknown>): Record<string, unknown> {
  const v1Source = validateSource(raw.source);
  const { source: _boNguonDon, ...conLai } = raw;
  if (!v1Source || isWebSentinel(v1Source.path)) return { ...conLai, sources: [] };
  const mainId = newId('nguon');
  return {
    ...conLai,
    sources: [{ id: mainId, path: v1Source.path, name: v1Source.name, sizeBytes: v1Source.sizeBytes }],
    segments: Array.isArray(conLai.segments)
      ? conLai.segments.map((s) => (isRecord(s) ? { ...s, sourceId: mainId } : s))
      : conLai.segments,
  };
}

/**
 * THANG NÂNG của `.fastcut.json` — nguồn sự thật DUY NHẤT của «bản nào mở được». Hai bậc
 * đồng nhất vẫn là hai dòng có tên: «v2/v3 đọc được» phải là
 * một dòng trong bảng, không là một suy luận. Mỗi bậc một fixture (`check:dinhdang`).
 */
const DINH_DANG_DU_AN = khaiDinhDang({
  format: PROJECT_FORMAT,
  hienHanh: PROJECT_VERSION,
  buoc: [
    { tu: 1, viec: '`source` đơn → `sources[]`, mọi clip trỏ đích danh nguồn ấy (Mũi M, 20/08)', doi: nangV1LenV2 },
    { tu: 2, viec: 'thêm `segment.tocDo` tuỳ chọn — không đổi dữ liệu cũ (FC-1, 10/09)', doi: (raw) => raw },
    { tu: 3, viec: 'thêm lớp hiệu chỉnh `type: "adjust"` — không đổi dữ liệu cũ (FC-4, 11/09)', doi: (raw) => raw },
  ],
});
/** Cho gate đọc bảng bậc (đếm bậc, phá thử một bậc) — không ai khác được gọi `nang` ngoài parse. */
export const THANG_DU_AN = DINH_DANG_DU_AN;

/** Một nguồn trong file v2. `id` là thứ segments trỏ vào — phải sống lại y nguyên lúc mở. */
export interface ProjectSource {
  id: string;
  path: string;
  name: string;
  sizeBytes: number;
  /**
   * CỜ «Ô» CỦA MẪU DỰNG (HM-AI-25/HM-FC-26) — TUỲ CHỌN, không nâng `PROJECT_VERSION` (cùng lẽ
   * `previewFraming`: bản cũ bỏ qua một trường lạ). Chỉ file mẫu mang nó; `applyProjectDocument` không
   * đọc nó (mở mẫu bằng nút MỞ = dự án thường). Luật ở `core/mauDung.ts`.
   */
  oTrong?: OTrongNguon;
}

/** Hình dạng ĐÃ PARSE (luôn là v2 — v1 được nâng cấp ngay trong parseProjectDocument). */
export interface FastCutProject {
  format: typeof PROJECT_FORMAT;
  version: typeof PROJECT_VERSION;
  /** ISO 8601 — để người đọc file (và toast lỗi) biết nó từ lúc nào. */
  savedAt: string;
  /** Phiên bản Fast Cut đã ghi file — chẩn đoán khi một bản sau đọc không nổi. */
  appVersion: string;
  /** Các video nguồn. Rỗng khi chưa nạp, hoặc khi mọi nguồn là Blob của bản web (không có path). */
  sources: ProjectSource[];
  csvFileName: string;
  segments: VideoSegment[];
  overlays: OverlayItem[];
  musicTracks: MusicTrack[];
  /**
   * HÀNG trên thước (FC-2 mũi B2, 11/09). Vào file mà **KHÔNG nâng `PROJECT_VERSION`**, cùng lẽ
   * đã ghi ở `previewFraming` ngay dưới: file cũ thiếu trường này rơi về `tracksMacDinh()` ở
   * `parse`, và file mới mở bằng một bản cũ chỉ bị bỏ qua một trường lạ. Không bên nào đọc sai
   * cái gì — mà nâng số thì bản 1.4 Boss đang có sẽ từ chối file của hôm nay bằng câu «không
   * phải file Fast Cut», thứ tệ hơn hẳn một trường bị bỏ qua.
   */
  tracks: Track[];
  cutSettings: RenderSettings;
  autoSnapping: boolean;
  mainTrackMagnet: boolean;
  /**
   * Khung xem trước. Vào file từ 31/08 (xem `previewFraming` trong store) — KHÔNG nâng
   * `PROJECT_VERSION`: file cũ thiếu trường này chỉ rơi về mặc định ở `parse`, và file mới mở
   * bằng bản cũ chỉ bị bỏ qua một trường lạ. Không bên nào đọc sai cái gì.
   */
  previewFraming: PreviewFraming;
  /** File vừa mở có version CŨ hơn — chỉ đặt khi nâng cấp; người lưu dùng nó để gợi tên KHÁC, không đè im lặng bản cũ. */
  nangCapTu?: number;
  /** Trường bản này không biết, tách lúc đọc (HM-KT-04) — CHỈ có ở đầu ra của parse, không bao giờ ra file. */
  truongLa?: TruongLaDuAn;
}

/**
 * TRƯỜNG LẠ CỦA MỘT DỰ ÁN (HM-KT-04) — thứ file mang mà bản này không biết: một bản cài MỚI
 * hơn đã thêm (không nâng version, đúng luật «trường mới là tuỳ chọn»), hay người sửa tay.
 *
 * VÌ SAO GIỮ: Boss giữ nhiều bản cài song song trên CÙNG một thư mục phiên. Bộ đọc là whitelist,
 * nên trước khung này bản cũ mở file của bản mới rồi tự-lưu là mọi trường mới rơi mất, im lặng
 * (đã xảy ra: `tracks`/`duongCong`/`sourceInSec` với bản 1.4 — xem `FASTCUT_SESSION_FILE`).
 *
 * VÌ SAO SỐNG TRONG STORE (`truongLaDuAn`) CHỨ KHÔNG TRÊN TỪNG CLIP: object trong store là thứ con
 * dấu băm, undo chụp, UI đọc — một khoá lạ lọt vào đó là một khoá không ai kiểm đi thẳng vào
 * đường render. Để riêng một túi, khớp theo `id` lúc ghi: clip bị xoá thì trường lạ của nó đi
 * theo (id không còn), ⌘Z dựng lại clip cùng id thì trường lạ về theo.
 */
export interface TruongLaDuAn {
  goc?: TruongLa;
  cutSettings?: TruongLa;
  sources?: Map<string, TruongLa>;
  segments?: Map<string, TruongLa>;
  overlays?: Map<string, TruongLa>;
  musicTracks?: Map<string, TruongLa>;
  tracks?: Map<string, TruongLa>;
}

/* KHOÁ BẢN NÀY BIẾT — mỗi danh sách LÀ kiểu của nó (tsc đỏ khi kiểu thêm khoá mà danh sách
   thiếu). Thêm một trường vào `VideoSegment`/`OverlayItem`/… ⇒ thêm tên nó vào đây, cùng lượt:
   khoá biết mà bị coi là lạ sẽ HỒI SINH giá trị người dùng đã xoá (xoá LUT, lưu, mở lại: LUT về).
   `source` là khoá của v1 — bậc v1→v2 đã chuyển nó đi, nhưng một file hiện hành còn mang nó thì
   bản này vẫn BIẾT nó là rác cũ chứ không phải trường của bản mới. */
const KHOA_DU_AN = new Set([
  ...khoaBiet<FastCutProject>()([
    'format', 'version', 'savedAt', 'appVersion', 'sources', 'csvFileName', 'segments', 'overlays',
    'musicTracks', 'tracks', 'cutSettings', 'autoSnapping', 'mainTrackMagnet', 'previewFraming',
    'nangCapTu', 'truongLa',
  ]),
  'source',
]);
const KHOA_NGUON = khoaBiet<ProjectSource>()(['id', 'path', 'name', 'sizeBytes', 'oTrong']);
const KHOA_CLIP = khoaBiet<VideoSegment>()([
  'bienDoi', 'id', 'startTime', 'endTime', 'timelineStart', 'sourceId', 'tag', 'notes', 'product',
  'rawFileName', 'csvRow', 'isGroup', 'childRows', 'isSource', 'isRetained', 'color', 'isMuted',
  'tiengTachSang', 'tiengVao', 'tiengRa', 'amLuong', 'tocDo', 'matNa', 'hinhVao', 'hinhRa',
  'chuyenCanhRa', 'khuOn', 'lutId', 'lutCuong', 'mau', 'da', 'chongRung', 'subtitles', 'cutMode',
  'overlayIds', 'musicIds', 'mergeGroupId', 'hieuUng', 'giuKhung', 'daiMau',
]);
const KHOA_LOP = khoaBiet<OverlayItem>()([
  'id', 'type', 'contentUrl', 'sourceInSec', 'matNa', 'tocDo', 'trackId', 'duongCong', 'text', 'name',
  'startTime', 'duration', 'positionX', 'positionY', 'fontSize', 'heightPercent', 'luatCo', 'color',
  'opacity', 'mau', 'da', 'lutId', 'lutCuong', 'tat', 'pill', 'pillColor', 'pillOpacity', 'fontFamily',
  'rotationDeg', 'strokeWidth', 'strokeColor', 'shadow', 'align', 'sourcePath', 'sourceDurationSec', 'hoaTron', 'hopRong', 'tuCo', 'chuyenDong',
  'tiengBroll', 'hieuUng',
]);
const KHOA_NHAC = khoaBiet<MusicTrack>()([
  'id', 'title', 'audioUrl', 'startTime', 'duration', 'volume', 'isMuted', 'trackId', 'duongCong',
  'fadeInSec', 'fadeOutSec', 'sourcePath', 'sourceOffsetSec', 'sourceDurationSec', 'tocDo', 'bpm', 'nhip', 'giongSach',
]);
const KHOA_HANG = khoaBiet<Track>()(['id', 'kind', 'name', 'locked', 'hidden', 'muted']);
const KHOA_THIET_LAP = khoaBiet<RenderSettings>()([
  'outputDir', 'mode', 'container', 'encoder', 'quality', 'concurrency', 'writeManifest', 'overwrite',
  'indexPrefix', 'chuanAmLuong', 'mucAmLuong', 'phuDeKieu', 'khoHinhRa', 'fpsRa', 'bitrateRa', 'nenKhacTiLe',
  'toDuyetAnhBia', 'banDoc', 'giu10bit', 'haStereo',
]);

/** Tách túi trường lạ từ object thô ĐÃ ở bản hiện hành. File không mang gì lạ ⇒ `undefined`. */
function tachTruongLaDuAn(raw: Record<string, unknown>): TruongLaDuAn | undefined {
  const tui: TruongLaDuAn = {
    goc: tachTruongLa(raw, KHOA_DU_AN),
    cutSettings: tachTruongLa(raw.cutSettings, KHOA_THIET_LAP),
    sources: tachTruongLaTheoId(raw.sources, KHOA_NGUON),
    segments: tachTruongLaTheoId(raw.segments, KHOA_CLIP),
    overlays: tachTruongLaTheoId(raw.overlays, KHOA_LOP),
    musicTracks: tachTruongLaTheoId(raw.musicTracks, KHOA_NHAC),
    tracks: tachTruongLaTheoId(raw.tracks, KHOA_HANG),
  };
  return Object.values(tui).some((x) => x !== undefined) ? tui : undefined;
}

/** Đắp túi lên tài liệu vừa dựng. Túi rỗng ⇒ trả CHÍNH `doc` (IDENTITY từng byte). */
function dapTruongLaDuAn(doc: FastCutProject, tui: TruongLaDuAn | undefined): FastCutProject {
  if (!tui) return doc;
  const ra: FastCutProject = {
    ...doc,
    sources: dapTruongLaTheoId(doc.sources, tui.sources, KHOA_NGUON),
    segments: dapTruongLaTheoId(doc.segments, tui.segments, KHOA_CLIP),
    overlays: dapTruongLaTheoId(doc.overlays, tui.overlays, KHOA_LOP),
    musicTracks: dapTruongLaTheoId(doc.musicTracks, tui.musicTracks, KHOA_NHAC),
    tracks: dapTruongLaTheoId(doc.tracks, tui.tracks, KHOA_HANG),
    cutSettings: dapTruongLa(doc.cutSettings, tui.cutSettings, KHOA_THIET_LAP),
  };
  return dapTruongLa(ra, tui.goc, KHOA_DU_AN);
}

export const PROJECT_EXTENSION = 'fastcut.json';
export const PROJECT_DOT_EXT = `.${PROJECT_EXTENSION}`;

/**
 * TÊN FILE GỢI Ý khi lưu — hàm THUẦN (gate gọi được). NÂNG CẤP SCHEMA (FC-0, 10/09): dự án vừa
 * mở từ bản cũ được gợi TÊN KHÁC («… v3») — hộp lưu của macOS vẫn cho đổi, nhưng mặc định không
 * đè im lặng lên file cũ (luật: project cũ phải mở được qua migration có version và backup).
 */
export function goiTenFileDuAn(base: string, duAnNangCapTu?: number): string {
  const stem = base.replace(/\.[^.]+$/, '').trim();
  const duoi = duAnNangCapTu !== undefined ? ` v${PROJECT_VERSION}` : '';
  return `${stem || 'fastcut-project'}${duoi}${PROJECT_DOT_EXT}`;
}

/** Số clip THẬT (không tính thanh nguồn, không tính tiêu đề mục) — con số toast «opened» đọc. */
export function clipCount(segments: VideoSegment[]): number {
  return segments.filter((s) => !s.isSource && !s.isGroup).length;
}

/** Bản web giữ nguồn/media bằng nhãn `web:` — không phải đường dẫn, không dựng lại được. */
export function isWebSentinel(path: string | undefined | null): boolean {
  return typeof path === 'string' && path.startsWith('web:');
}

/** URL xem trước chỉ sống trong phiên; ghi ra file là ghi một cái tên đã chết. */
export function isSessionUrl(url: string | undefined): boolean {
  return typeof url === 'string' && url.startsWith('blob:');
}

export type ProjectSnapshot = Pick<
  ReturnType<typeof useStore.getState>,
  | 'sourceRef'
  | 'sources'
  | 'csvFileName'
  | 'segments'
  | 'overlays'
  | 'musicTracks'
  | 'tracks'
  | 'cutSettings'
  | 'autoSnapping'
  | 'mainTrackMagnet'
  | 'previewFraming'
  | 'truongLaDuAn'
>;

/**
 * Dựng tài liệu từ store — trả OBJECT MỚI, không đụng mảng sống trong store (đụng vào là mọi
 * `<img>` đang vẽ đổi src giữa chừng — bài học của `embedAssets` bên Retouch).
 */
export function buildProjectDocument(state: ProjectSnapshot, now: Date = new Date()): FastCutProject {
  // Mũi M: ghi TRỌN danh sách nguồn, giữ nguyên id vì segments trỏ vào chúng. Nguồn của bản web
  // (nhãn `web:`) không dựng lại được sau khi tắt tab — bỏ, như v1 vẫn bỏ source Blob.
  const sources: ProjectSource[] = state.sources
    .filter((entry) => !isWebSentinel(entry.ref.path))
    .map((entry) => ({
      id: entry.id,
      path: entry.ref.path,
      name: entry.ref.name,
      sizeBytes: entry.ref.sizeBytes,
    }));

  /* Trường lạ của file đang mở (HM-KT-04) đắp lại ở CUỐI, sau khi phần biết đã dựng xong —
     dự án không mang gì lạ thì `dapTruongLaDuAn` trả nguyên object này, byte ra không đổi. */
  return dapTruongLaDuAn({
    format: PROJECT_FORMAT,
    version: PROJECT_VERSION,
    savedAt: now.toISOString(),
    appVersion: APP_VERSION,
    sources,
    csvFileName: state.csvFileName,
    segments: state.segments.map((s) => ({ ...s })),
    // `contentUrl`/`audioUrl` của bản web là `blob:` — bỏ; của desktop là `asset://` dựng từ
    // `sourcePath`, giữ cũng được nhưng lúc mở vẫn dựng lại từ đường dẫn cho chắc (xem `reviveUrls`).
    overlays: state.overlays.map((ov) =>
      isSessionUrl(ov.contentUrl) ? { ...ov, contentUrl: undefined } : { ...ov },
    ),
    musicTracks: state.musicTracks.map((m) =>
      isSessionUrl(m.audioUrl) ? { ...m, audioUrl: '' } : { ...m },
    ),
    /* `?? tracksMacDinh()` KHÔNG phải phòng xa vu vơ. `ProjectSnapshot` là một `Pick<>` nên
       TypeScript đáng lẽ bắt được người gọi thiếu trường — nhưng BỐN file gate gọi hàm này với
       một literal ép `as never`, mà `as never` tắt luôn phép kiểm thiếu-trường. Hậu quả đo được
       11/09: `check:cut:render-that` chết giữa chừng với «Cannot read properties of undefined
       (reading 'map')», còn `tsc` im lặng suốt. Bốn chỗ gọi đã dọn cùng lượt; dòng này là vế
       kiến trúc — một tài liệu dựng ra mà thiếu hàng thì hàng rơi về mặc định, không nổ. */
    tracks: (state.tracks ?? tracksMacDinh()).map((t) => ({ ...t })),
    cutSettings: { ...state.cutSettings },
    autoSnapping: state.autoSnapping,
    mainTrackMagnet: state.mainTrackMagnet,
    previewFraming: state.previewFraming,
  }, state.truongLaDuAn);
}

/** Lỗi định dạng — thông điệp là MỘT CÂU cho toast, không phải stack trace. */
export class ProjectFormatError extends Error {
  /**
   * Version ghi trong file khi file là của một bản cài MỚI HƠN (HM-KT-04). Người gọi tự-lưu đọc
   * trường này — không soi chữ của câu đã dịch — để cất file ấy sang bên trước khi ghi đè.
   */
  banMoiHon?: number;
}

function laLoiBanMoiHon(loi: ProjectFormatError, ban: number): ProjectFormatError {
  loi.banMoiHon = ban;
  return loi;
}

/** Câu lỗi ĐÃ DỊCH lúc ném — toast ghép nó vào «Could not open {name}: {error}» nguyên văn. */
function formatError(text: string, vars?: Record<string, string | number>): ProjectFormatError {
  return new ProjectFormatError(translate(getLang(), text, vars));
}

/** Một dòng trong `segments`/`overlays`/`musicTracks` sai kiểu — chỉ số 1-based cho người đọc. */
function badEntry(field: 'segments' | 'overlays' | 'musicTracks', index: number): ProjectFormatError {
  return formatError('entry #{n} of {field} is not something this app can read', { n: index + 1, field });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}
function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((x) => typeof x === 'string');
}

/**
 * ĐỌC BĂNG PHỤ ĐỀ của một clip từ file dự án, hay `null`.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO TRƯỜNG NÀY CÓ BỘ ĐỌC RIÊNG, KHÔNG PHẢI MỘT DÒNG `if` NHƯ `khuOn` HAY `lutId`
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Vì nó là trường DUY NHẤT trên `VideoSegment` mang một CẤU TRÚC LỒNG NHIỀU TẦNG, và cả ba tầng
 * đều đi thẳng vào một file mà ffmpeg đọc:
 *   · một cue có `batDau`/`ketThuc` không phải số ⇒ `sinhAss` gọi `mocAss(NaN)` ⇒ dòng
 *     `Dialogue: 0,NaN:NaN:NaN.NaN,…` ⇒ libass bỏ dòng, hoặc bỏ cả file, tuỳ chỗ hỏng;
 *   · `chu` không phải chuỗi ⇒ `thoatAss` gọi `.replace` trên `undefined` ⇒ NÉM ngay giữa lượt
 *     dựng plan, tức một file dự án sửa tay làm ĐỎ CẢ LÔ chứ không mất một clip;
 *   · `kieu.fontFamily` một tên lạ ⇒ `FONT_ASS[…]` cho `undefined` ⇒ `Style: SKY,undefined,…` ⇒
 *     libass rơi về font mặc định IM LẶNG, và chữ ra khác cỡ trên băng đã giao.
 * Ba ngã ấy không ngã nào đỏ một gate nào cả — chúng chỉ lộ ra trên file ra. Nên chỗ chặn phải
 * là ĐÂY, ở cửa vào, đúng như `laLutCoThat` chặn một `lutId` lạ ở cùng cửa.
 *
 * LUẬT CHUNG, giống mọi trường tuỳ chọn khác của file này: **bỏ cái sai, giữ cái đúng, KHÔNG
 * ném**. Một cue hỏng không được kéo theo 300 cue lành, và một `kieu` hỏng không được kéo theo
 * cả băng — mở dự án ra thấy thiếu một dòng thì sửa tay được, mở ra thấy «file dự án hỏng» thì
 * mất cả buổi. `validateSegment` chỉ NÉM cho sáu trường xương sống, và phụ đề không phải một
 * trong sáu.
 *
 * SÀN THỜI LƯỢNG dùng lại `SAN_THOI_LUONG_CUE` của `docSrt`, không chép số: một cue 0 giây có
 * THẬT (đo 31/08, băng thử 14 giây đẻ ngay `14,140 --> 14,140`), và nếu bộ đọc `.srt` lọc nó
 * còn bộ đọc file dự án thì không, thì cùng một băng sẽ nháy chữ hay không tuỳ Đại ca vừa nghe
 * xong hay vừa mở lại dự án — đúng loại lỗi không ai tái hiện được.
 */
function docBangPhuDe(raw: unknown): BangPhuDe | null {
  if (!isRecord(raw) || !Array.isArray(raw.cues)) return null;

  const cues: CuePhuDe[] = [];
  for (const c of raw.cues) {
    if (!isRecord(c)) continue;
    const { batDau, ketThuc, chu } = c;
    if (!isFiniteNumber(batDau) || !isFiniteNumber(ketThuc) || typeof chu !== 'string') continue;
    if (batDau < 0 || ketThuc - batDau < SAN_THOI_LUONG_CUE) continue;
    if (!chu.trim()) continue;
    /* HM-FC-18 — MỐC TỪNG TỪ: bỏ từ hỏng, giữ từ lành (cùng luật cả hàm); không còn từ nào ⇒ cue như cũ. */
    const tu = Array.isArray(c.tu)
      ? c.tu.filter((w): w is TuPhuDe => isRecord(w) && isFiniteNumber(w.batDau) && w.batDau >= 0 && typeof w.chu === 'string' && w.chu.trim() !== '')
          .map((w) => ({ batDau: w.batDau, chu: w.chu }))
      : [];
    cues.push(tu.length > 0 ? { batDau, ketThuc, chu, tu } : { batDau, ketThuc, chu });
  }
  // Không còn dòng nào thì không còn băng nào: một `subtitles: { cues: [] }` sống sót là ô 13
  // con dấu băm một thứ rỗng khác chuỗi rỗng, tức mọi clip ấy stale mãi mãi (WS-FAST-CUT §4.4 luật 4).
  if (cues.length === 0) return null;

  const bang: BangPhuDe = { cues };

  const k = raw.kieu;
  if (isRecord(k)) {
    const kieu: KieuPhuDe = {};
    // Cỡ chữ kẹp trong một miền NHÌN ĐƯỢC: dưới 6 px trên khung chuẩn 720 là không đọc nổi,
    // trên 200 là một dòng phủ kín khung. Ngoài miền ⇒ BỎ, rơi về mặc định 34 của `sinhAss`.
    if (isFiniteNumber(k.fontSize) && k.fontSize >= 6 && k.fontSize <= 200) kieu.fontSize = k.fontSize;
    if (typeof k.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(k.color)) kieu.color = k.color;
    if (isFiniteNumber(k.strokeWidth) && k.strokeWidth >= 0 && k.strokeWidth <= 20)
      kieu.strokeWidth = k.strokeWidth;
    if (typeof k.strokeColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(k.strokeColor))
      kieu.strokeColor = k.strokeColor;
    if (typeof k.shadow === 'boolean') kieu.shadow = k.shadow;
    if (k.align === 'left' || k.align === 'center' || k.align === 'right') kieu.align = k.align;
    /* CHỈ BA HỌ CHỮ — cùng danh sách khoá mà `FONT_ASS` (phuDeService.ts) tra, và cùng lý do nó
       khoá: libass không tìm thấy tên font thì rơi về mặc định IM LẶNG và chữ ra khác cỡ. */
    if (k.fontFamily === 'sans' || k.fontFamily === 'serif' || k.fontFamily === 'script')
      kieu.fontFamily = k.fontFamily;
    docKieuMoRong(k, kieu);
    if (Object.keys(kieu).length > 0) bang.kieu = kieu;
  }

  /* SỔ TÊN RIÊNG sống trong dự án chứ không phải một lần gõ rồi thôi — cô dâu, chú rể, cha xứ
     lặp lại ở MỌI clip của cùng một băng. Mất nó khi đóng app là Đại ca gõ lại cả sổ. Cặp rỗng
     bị bỏ: `thayTatCa` với `tim` rỗng khớp mọi vị trí, tức một cặp rác làm hỏng cả băng. */
  if (Array.isArray(raw.tenRieng)) {
    const so: TenRieng[] = [];
    for (const t of raw.tenRieng) {
      if (!isRecord(t)) continue;
      if (typeof t.tim !== 'string' || typeof t.thay !== 'string') continue;
      if (!t.tim) continue;
      so.push({ tim: t.tim, thay: t.thay });
    }
    if (so.length > 0) bang.tenRieng = so;
  }

  // Chỉ để hiện lại cho người dùng, không vào con dấu và không dựng gì — nên kẹp nhẹ: một mã
  // ngôn ngữ là hai tới năm chữ cái, không phải một đoạn văn.
  if (typeof raw.ngonNgu === 'string' && /^[a-zA-Z-]{2,8}$/.test(raw.ngonNgu))
    bang.ngonNgu = raw.ngonNgu;

  /* W02 — vùng lời lượt nghe đã đo (giờ nguồn), để gợi ý cắt đọc lại. Không vào con dấu. Cùng luật cả hàm qua
     `docVungLoiNguon`: vỏ hỏng ⇒ bỏ trường, khúc hỏng ⇒ bỏ khúc. Dự án trước W02 không có trường ⇒ không gán. */
  const vungLoi = docVungLoiNguon(raw.vungLoi);
  if (vungLoi) bang.vungLoi = vungLoi;

  return bang;
}

/**
 * CÁC TRƯỜNG KIỂU MỞ RỘNG (04/09) + THEO TỪ (HM-FC-18) — đo 24/09: bộ đọc cũ chỉ biết bảy trường đầu, nên
 * đậm/nghiêng/độ đục/vị trí/lề/hộp/bóng/font catalog của cả kiểu CLIP lẫn mặc định DỰ ÁN rơi mất khi mở lại
 * dự án (lưu `{ bold: true, viTri: 'tren', box: true }` ⇒ mở lại còn `{}`), dù panel ghi và `sinhAss` đốt
 * chúng. Cùng luật cả hàm: đúng kiểu + trong miền panel cho chọn thì giữ, sai thì bỏ (rơi về mặc định).
 */
function docKieuMoRong(k: Record<string, unknown>, kieu: KieuPhuDe): void {
  const mau = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v);
  const trongMien = (v: unknown, lo: number, hi: number): v is number => isFiniteNumber(v) && v >= lo && v <= hi;
  if (typeof k.fontId === 'string' && /^[\w.-]{1,64}$/.test(k.fontId)) kieu.fontId = k.fontId;
  if (typeof k.bold === 'boolean') kieu.bold = k.bold;
  if (typeof k.italic === 'boolean') kieu.italic = k.italic;
  if (trongMien(k.opacity, 0, 1)) kieu.opacity = k.opacity;
  if (k.viTri === 'duoi' || k.viTri === 'giua' || k.viTri === 'tren') kieu.viTri = k.viTri;
  if (trongMien(k.leDoc, 0, 720)) kieu.leDoc = k.leDoc;
  if (trongMien(k.leNgang, 0, 1280)) kieu.leNgang = k.leNgang;
  if (typeof k.box === 'boolean') kieu.box = k.box;
  if (mau(k.boxColor)) kieu.boxColor = k.boxColor;
  if (trongMien(k.boxOpacity, 0, 1)) kieu.boxOpacity = k.boxOpacity;
  if (trongMien(k.shadowDepth, 0, 20)) kieu.shadowDepth = k.shadowDepth;
  if (k.theoTu === 'dong' || k.theoTu === 'karaoke' || k.theoTu === 'hienDan') kieu.theoTu = k.theoTu;
  if (mau(k.mauTo)) kieu.mauTo = k.mauTo;
}

/**
 * Một clip: bốn trường mà mọi thứ đọc (`id`, `startTime`, `endTime`, `timelineStart`, `tag`,
 * `isRetained`) phải đúng kiểu — sai một là timeline vẽ NaN. Trường tuỳ chọn được chép nguyên nếu
 * đúng kiểu, bỏ nếu không, để một file bị sửa tay không kéo cả dự án xuống.
 */
function validateSegment(raw: unknown, index: number): VideoSegment {
  if (!isRecord(raw)) throw badEntry('segments', index);
  const { id, startTime, endTime, timelineStart, tag, isRetained } = raw;
  if (typeof id !== 'string' || !id) throw badEntry('segments', index);
  if (!isFiniteNumber(startTime) || !isFiniteNumber(endTime) || !isFiniteNumber(timelineStart)) {
    throw badEntry('segments', index);
  }
  if (typeof tag !== 'string') throw badEntry('segments', index);
  if (typeof isRetained !== 'boolean') throw badEntry('segments', index);

  const cutMode: CutMode | null | undefined =
    raw.cutMode === 'copy' || raw.cutMode === 'precise' ? raw.cutMode : raw.cutMode === null ? null : undefined;

  const segment: VideoSegment = { id, startTime, endTime, timelineStart, tag, isRetained };
  if (typeof raw.notes === 'string') segment.notes = raw.notes;
  if (typeof raw.product === 'string') segment.product = raw.product;
  if (typeof raw.rawFileName === 'string') segment.rawFileName = raw.rawFileName;
  if (isFiniteNumber(raw.csvRow)) segment.csvRow = raw.csvRow;
  if (typeof raw.isGroup === 'boolean') segment.isGroup = raw.isGroup;
  if (Array.isArray(raw.childRows) && raw.childRows.every(isFiniteNumber)) segment.childRows = raw.childRows;
  if (typeof raw.isSource === 'boolean') segment.isSource = raw.isSource;
  if (typeof raw.color === 'string') segment.color = raw.color;
  if (typeof raw.isMuted === 'boolean') segment.isMuted = raw.isMuted;
  if (typeof raw.tiengTachSang === 'string' && raw.tiengTachSang) {
    segment.tiengTachSang = raw.tiengTachSang;
  }
  /* Fade tiếng gốc + âm lượng clip (04/09, P7). File cũ không có ⇒ vắng = không fade /
     giữ nguyên, tương thích ngược tự nhiên. KẸP chứ không bỏ: một số hỏng do sửa tay (âm, 500 s,
     âm lượng 9) mà chép nguyên sẽ thành `afade` với `st` âm hay `volume=9` — kẹp vào [0, độ dài
     clip] và [0, 2] là đúng cái `sourceAudioSteps` sẽ làm, nên file lưu không bao giờ nói khác file
     ra. 0 và 1 là «mặc định» nên không ghi lại — cùng chuỗi con dấu với «vắng» (luật K15). Ghi thì
     không phải sửa: bộ ghi spread nguyên segment. */
  const doDaiClip = Math.max(0, endTime - startTime);
  /* TRẦN FADE = ĐỘ DÀI RA. Fade tiếng lẫn fade hình là giây của FILE RA: đường xuất kẹp
     theo `doDaiRa` (`sourceAudioSteps`, `moHinhDungDuoc`) và bảng thuộc tính kẹp theo `segmentDuration`.
     Bản cũ kẹp theo đoạn NGUỒN ở đây ⇒ clip 0,5× (ra 20 s) đặt fade-ra 15 s, lưu, mở lại còn 10 s —
     file lưu nói khác cái đã lưu. `tocDo` được đọc SAU khối này (dưới), nên tốc độ lấy thẳng từ `raw`
     qua cùng phép kẹp `kepTocDo` mà `tocDoHangSo` dùng; rate hỏng thì `kepTocDo` trả 1 — đúng như
     khối tốc độ sẽ bỏ trường ấy. */
  /* GIỮ KHUNG (HM-FC-07): đọc TRƯỚC khối fade vì fade là giây FILE RA, mà file ra dài thêm phần
     giữ. `chuanGiuKhung` là cùng phép của store và engine (kẹp 0…10 s, làm tròn ms); vắng ⇒ `+ 0`. */
  const giuKhung = chuanGiuKhung(raw.giuKhung);
  if (giuKhung) segment.giuKhung = giuKhung;
  /* HM-FC-08: tốc độ chuẩn hoá MỘT lần ở đây, qua `chuanTocDo` — không đường ⇒ đúng `tocDoHangSo(rate, giu)` như
     trước; có đường ⇒ điểm đã chuẩn hoá + `rate` = trung bình. Trần fade đọc CHÍNH số ấy (`rateCuaClip`: không
     ramp ⇒ `kepTocDo(rate)` — cùng số bản cũ, vì `kepTocDo` lặp lại là chính nó). */
  const tdDoc = isRecord(raw.tocDo) && isFiniteNumber(raw.tocDo.rate) && raw.tocDo.rate > 0
    ? chuanTocDo({ rate: raw.tocDo.rate, giuCaoDo: raw.tocDo.giuCaoDo !== false, duong: raw.tocDo.duong })
    : null;
  const tranFade = (tdDoc
    ? doDaiTimelineCuaDoanNguon(doDaiClip, rateCuaClip({ tocDo: tdDoc }))
    : doDaiClip) + tongGiuKhung({ giuKhung });
  if (isFiniteNumber(raw.tiengVao) && raw.tiengVao > 0) segment.tiengVao = Math.min(tranFade, raw.tiengVao);
  if (isFiniteNumber(raw.tiengRa) && raw.tiengRa > 0) segment.tiengRa = Math.min(tranFade, raw.tiengRa);
  if (isFiniteNumber(raw.amLuong) && raw.amLuong !== 1) segment.amLuong = Math.min(2, Math.max(0, raw.amLuong));
  /* Fade hình + chuyển cảnh (04/09; tám tên từ 11/09). Cùng luật kẹp với fade tiếng; chuyển cảnh chỉ nhận đúng tám
     tên xfade và `giay` > 0 kẹp vào độ dài clip — tên lạ / số hỏng thì BỎ, vì `xfade=transition=
     <lạ>` là ffmpeg từ chối cả lệnh nối. Điều kiện «clip kế cùng nhóm» KHÔNG kiểm ở đây (cần cả
     danh sách): kế hoạch bỏ qua + ghi note, con dấu bỏ qua — file cũ không stale oan. */
  /* FC-1 (10/09): tốc độ — chỉ nhận rate hữu hạn > 0 (kẹp 0,25…4 qua `tocDoHangSo`); rate 1 thì
     KHÔNG ghi (cùng chuỗi con dấu với «vắng», luật K15). `giuCaoDo` lạ ⇒ mặc định true. */
  if (tdDoc && !laTocDoThuong(tdDoc)) segment.tocDo = tdDoc;
  /* MẶT NẠ (FC-4 nửa hai, 11/09): kẹp bằng CHÍNH `matNaCuaClip` — file sửa tay ghi `rong: 9` thì
     mở lên phải thấy đúng con số sẽ được nung, không phải một số chỉ tồn tại trong file. */
  segment.bienDoi = chuanBienDoi(raw.bienDoi);
  if (isRecord(raw.matNa)) {
    const mn = matNaCuaClip(raw.matNa as never);
    if (mn) segment.matNa = mn;
  }
  if (isFiniteNumber(raw.hinhVao) && raw.hinhVao > 0) segment.hinhVao = Math.min(tranFade, raw.hinhVao);
  if (isFiniteNumber(raw.hinhRa) && raw.hinhRa > 0) segment.hinhRa = Math.min(tranFade, raw.hinhRa);
  if (isRecord(raw.chuyenCanhRa)) {
    const { kieu, giay } = raw.chuyenCanhRa;
    if (typeof kieu === 'string' && (KIEU_CHUYEN_CANH as readonly string[]).includes(kieu) && isFiniteNumber(giay) && giay > 0) {
      /* GIÂY RA (sửa 11/09): mảnh ra dài `(end − start) / rate`. `segment.tocDo` vừa được đọc
         mấy dòng trên, nên trần ở đây đã biết tốc độ của chính clip này. Trần theo mảnh KẾ thì
         parse không kiểm được (cần cả danh sách) — `chuyenCanhCuaClip` kẹp nốt lúc dựng. */
      const doDaiRa = doDaiTimelineCuaDoanNguon(doDaiClip, rateCuaClip(segment)) + tongGiuKhung(segment);
      segment.chuyenCanhRa = { kieu: kieu as KieuChuyenCanh, giay: Math.min(doDaiRa, giay) };
    }
  }
  /* Khử ồn (mũi F4, 31/08). File cũ không có trường này ⇒ vắng = TẮT, tương thích ngược tự
     nhiên. Chỉ nhận ĐÚNG ba tên nấc: một chuỗi lạ do sửa tay (hay do một bản app sau đổi tên
     nấc) bị BỎ chứ không được chép nguyên — `THAM_SO_KHU_ON` tra bằng khoá, và một khoá không
     có trong bảng cho `undefined` rồi lặng lẽ không lọc gì, tức file dự án nói một đằng file ra
     một nẻo. Ghi thì không phải sửa: bộ ghi spread nguyên segment. */
  if (raw.khuOn === 'nhe' || raw.khuOn === 'vua' || raw.khuOn === 'manh') segment.khuOn = raw.khuOn;
  /* Chống rung (mũi F10, 31/08). Cùng luật, cùng ba tên nấc, cùng lý do CHỈ NHẬN ĐÚNG BA: bảng
     `THAM_SO_CHONG_RUNG` tra bằng khoá, và một khoá lạ cho `undefined` rồi `vidstabtransform=
     input=…:undefined` — ffmpeg bỏ CẢ CLIP, không phải bỏ cái chống rung. Ở đây ca ấy còn tệ hơn
     ca khử ồn: khử ồn hỏng thì mất một mắt lọc âm, chống rung hỏng thì mất cả dòng render. */
  if (raw.chongRung === 'nhe' || raw.chongRung === 'vua' || raw.chongRung === 'manh')
    segment.chongRung = raw.chongRung;
  /* LUT màu (mũi F6, 31/08). File cũ không có trường này ⇒ vắng = không màu, tương thích ngược.
     CHỈ NHẬN ID CÓ TRONG KHO, đối chiếu bằng `laLutCoThat` (lib/lutLibrary.ts): một id lạ — do
     sửa tay, do một bản app sau đổi cách đặt tên, hay do dự án của một máy có kho khác — mà được
     chép nguyên sẽ thành `lut3d=file=<hư không>`, và hư không ở đây KHÔNG im lặng như bên
     Retouch: ffmpeg bỏ CẢ CLIP và đỏ nguyên dòng render. Thà mở dự án ra thấy clip mất màu (nhìn
     là biết, bấm lại một cái) còn hơn thấy cả lô render đỏ. */
  if (typeof raw.lutId === 'string' && laLutCoThat(raw.lutId)) {
    segment.lutId = raw.lutId;
    /* Cường độ chỉ có nghĩa khi CÓ màu, nên nó đọc BÊN TRONG nhánh này: một `lutCuong` mồ côi
       (id bị bỏ vì lạ) còn sống sót là một trường không ai đọc mà vẫn đi vào con dấu — không,
       ô 10 cho chuỗi rỗng khi `lutId` vắng, nhưng để nó lại vẫn là rác trong file lưu sau. */
    if (isFiniteNumber(raw.lutCuong) && raw.lutCuong > 0 && raw.lutCuong <= 1) {
      segment.lutCuong = raw.lutCuong;
    }
  }
  /* CHỈNH MÀU CHÍN NÚM (mũi MÀU, 04/09). File cũ không có trường này ⇒ vắng = không chỉnh, tương
     thích ngược tự nhiên. Đọc qua `chinhMauCuaClip` — CHÍNH phép mà con dấu ô 18 và exporter dùng
     — chứ không chép tay chín dòng `if (isFiniteNumber(...))`: phép ấy kẹp vào dải của từng núm,
     làm tròn về số nguyên, và BỎ mọi núm bằng 0. Nhờ vậy một file sửa tay mang `phoiSang: 5000`
     (dải thật của `eq=brightness` là −1…1, đủ để ffmpeg từ chối cả clip) hay `{ baoHoa: 0 }` không
     đi tiếp được vào store — và cái vào store là ĐÚNG object mà con dấu sẽ băm, nên mở dự án lên
     không làm clip nào stale oan. `null` ⇒ không gán trường, để không đẻ rác trong lần lưu sau. */
  const mau = chinhMauCuaClip({ mau: raw.mau as VideoSegment['mau'] });
  if (mau) segment.mau = mau;
  /* MỊN DA HAI NÚM (mũi DA, 04/09) — cùng khuôn dòng ngay trên và vì cùng lý do: đọc qua CHÍNH
     `minDaCuaClip` mà con dấu ô 19 và exporter dùng, nên một file sửa tay mang `{ min: 999 }` hay
     `{ deu: 0 }` không đi tiếp được vào store, và cái vào store là ĐÚNG object con dấu sẽ băm —
     mở dự án lên không làm clip nào stale oan. File cũ không có trường ⇒ vắng = không làm mịn. */
  const da = minDaCuaClip({ da: raw.da as VideoSegment['da'] });
  if (da) segment.da = da;
  /* HIỆU ỨNG HÌNH MỚI (HM-KT-07) — một bộ đọc cho cả họ, ở sổ `hieuUng/`: id đã biết chuẩn hoá qua CHÍNH
     phép của con dấu ô 23 (núm ở mặc định rơi, cả hiệu ứng ở identity rơi); id lạ của bản cài mới hơn
     được GIỮ để lưu lại y nguyên. File cũ không có trường ⇒ vắng = không hiệu ứng nào. */
  const hieuUng = docHieuUngClip(raw.hieuUng);
  if (hieuUng) segment.hieuUng = hieuUng;
  /* PHỤ ĐỀ (mũi F11 nghe-ra-chữ + F12 đốt-lên-hình, 31/08) — xem `docBangPhuDe` ngay dưới về
     lý do nó có bộ đọc RIÊNG thay vì một dòng `if (typeof … )` như các trường trên. File cũ
     không có trường này ⇒ vắng = không phụ đề, tương thích ngược tự nhiên; ghi thì không phải
     sửa, bộ ghi spread nguyên segment. */
  const bang = docBangPhuDe(raw.subtitles);
  if (bang) segment.subtitles = bang;
  if (cutMode !== undefined) segment.cutMode = cutMode;
  // Nhóm gộp (19/08). File cũ không có trường này ⇒ không nhóm — tương thích ngược tự nhiên.
  // Ghi thì không cần sửa: serialize spread nguyên segment nên mergeGroupId tự đi theo.
  if (typeof raw.mergeGroupId === 'string' && raw.mergeGroupId) {
    segment.mergeGroupId = raw.mergeGroupId;
  }
  // Mũi M (v2): nguồn của clip. File v1 không có trường này ⇒ undefined = nguồn chính.
  if (typeof raw.sourceId === 'string' && raw.sourceId) segment.sourceId = raw.sourceId;
  segment.overlayIds = isStringArray(raw.overlayIds) ? raw.overlayIds : [];
  segment.musicIds = isStringArray(raw.musicIds) ? raw.musicIds : [];
  return segment;
}

function validateOverlay(raw: unknown, index: number): OverlayItem {
  if (!isRecord(raw)) throw badEntry('overlays', index);
  const { id, type, startTime, duration, positionX, positionY, opacity } = raw;
  if (typeof id !== 'string' || !id) throw badEntry('overlays', index);
  if (type !== 'image' && type !== 'video' && type !== 'text' && type !== 'adjust') {
    throw badEntry('overlays', index);
  }
  if (![startTime, duration, positionX, positionY, opacity].every(isFiniteNumber)) {
    throw badEntry('overlays', index);
  }
  const overlay: OverlayItem = {
    id,
    type,
    startTime: startTime as number,
    duration: duration as number,
    positionX: positionX as number,
    positionY: positionY as number,
    opacity: opacity as number,
  };
  if (typeof raw.contentUrl === 'string' && !isSessionUrl(raw.contentUrl)) overlay.contentUrl = raw.contentUrl;
  if (typeof raw.text === 'string') overlay.text = raw.text;
  /* TÊN ĐỌC ĐƯỢC — BỘ GHI ĐÃ GHI TỪ 05/09 MÀ BỘ ĐỌC KHÔNG ĐỌC (bịt 11/09). `OverlayInspector`
     gọi `updateOverlay(id, { name })`, `buildProjectDocument` spread nguyên overlay nên tên RA
     file — nhưng hàm này không đọc lại, nên qua một vòng lưu-mở là tên biến mất. Đúng khuôn bất
     đối xứng ghi/đọc mà mọi trường mới phải tránh; và với lớp hiệu chỉnh thì tên là thứ DUY NHẤT
     nhận diện được nó (nó không có ảnh, không có chữ). */
  if (typeof raw.name === 'string') overlay.name = raw.name;
  /* LỚP HIỆU CHỈNH (FC-4, 11/09) — bốn trường, kẹp bằng CHÍNH hai phép chuẩn hoá của clip
     (`chinhMauCuaClip` · `lutCuongCuaClip`), không có phép thứ hai. File sửa tay ghi 999 thì mở
     lên phải thấy đúng con số sẽ được nung. */
  if (isRecord(raw.mau)) {
    const mau = chinhMauCuaClip({ mau: raw.mau as VideoSegment['mau'] });
    if (mau) overlay.mau = mau;
  }
  /* Ba núm DA của lớp (13/09) — CÙNG phép kẹp với `segment.da`, không có phép thứ hai. */
  if (isRecord(raw.da)) {
    const da = minDaCuaClip({ da: raw.da as VideoSegment['da'] });
    if (da) overlay.da = da;
  }
  /* CÙNG phép kẹp với `segment.lutId` (dòng ~411) và `chuanHoaPresetMau`, không phải một đường
     thứ ba: một id lạ — sửa tay, một bản app sau đổi cách đặt tên, hay dự án của máy có kho LUT
     khác — mà được chép nguyên là một lớp hiệu chỉnh ép clip nén lại để áp một thứ không tồn tại. */
  if (typeof raw.lutId === 'string' && raw.lutId && laLutCoThat(raw.lutId)) overlay.lutId = raw.lutId;
  if (isFiniteNumber(raw.lutCuong)) overlay.lutCuong = lutCuongCuaClip({ lutCuong: raw.lutCuong });
  if (raw.tat === true) overlay.tat = true;
  /* Hiệu ứng hình của lớp (HM-FC-12 lát 3) — CÙNG bộ đọc với `segment.hieuUng` (id lạ giữ, núm mặc định rơi). */
  const hieuUngLop = docHieuUngClip(raw.hieuUng);
  if (hieuUngLop) overlay.hieuUng = hieuUngLop;
  if (isFiniteNumber(raw.fontSize)) overlay.fontSize = raw.fontSize;
  // Cỡ ảnh (Mũi O, 21/08). Kẹp 1..trần-cao-của-đời như chính `overlayScaleFilter` sẽ kẹp lúc
  // render — một file sửa tay ghi 5000 thì mở lên phải thấy đúng cái sẽ được nung, không hơn.
  // ĐỜI LUẬT đọc TRƯỚC cỡ (13/09): trần cao của đời 1 là 100, đời 2 là 400 — đọc ngược thứ tự thì
  // một lớp đời 2 đang phủ khung (hp 177) mở lên bị dí về 100.
  if (raw.luatCo === LUAT_CO_MOI) overlay.luatCo = LUAT_CO_MOI;
  if (isFiniteNumber(raw.heightPercent)) {
    overlay.heightPercent = Math.min(tranCoCua(overlay).cao, Math.max(1, raw.heightPercent));
  }
  if (typeof raw.color === 'string') overlay.color = raw.color;
  // FC-11: kiểu chữ caption — chỉ nhận giá trị đúng kiểu, còn lại rơi về mặc định lịch sử.
  if (typeof raw.pill === 'boolean') overlay.pill = raw.pill;
  if (typeof raw.pillColor === 'string') overlay.pillColor = raw.pillColor;
  if (isFiniteNumber(raw.pillOpacity)) overlay.pillOpacity = Math.min(1, Math.max(0, raw.pillOpacity));
  if (raw.fontFamily === 'sans' || raw.fontFamily === 'serif' || raw.fontFamily === 'script') {
    overlay.fontFamily = raw.fontFamily;
  }
  /* FC-11 lát 3 + FC-12 xoay: xoay/viền/bóng/canh lề. Kẹp về đúng miền mà preview và rasteriser
     kẹp (`normaliseRotation`, `captionStyleOf`) — file sửa tay ghi 900° hay viền 999px thì mở
     lên phải thấy ĐÚNG cái sẽ được nung, không phải một con số chỉ tồn tại trong file. */
  if (isFiniteNumber(raw.rotationDeg)) overlay.rotationDeg = normaliseRotation(raw.rotationDeg);
  if (isFiniteNumber(raw.strokeWidth)) {
    overlay.strokeWidth = Math.min(STROKE_WIDTH_MAX, Math.max(STROKE_WIDTH_MIN, raw.strokeWidth));
  }
  if (typeof raw.strokeColor === 'string') overlay.strokeColor = raw.strokeColor;
  if (typeof raw.shadow === 'boolean') overlay.shadow = raw.shadow;
  if (raw.align === 'left' || raw.align === 'center' || raw.align === 'right') overlay.align = raw.align;
  /* Hộp chữ (HM-FC-19): kẹp qua CÙNG `hopRongCua`/`tuCoCua` mà khung xem, PNG và con dấu đọc — file sửa
     tay ghi hộp 99 999 px mở lên thấy đúng hộp sẽ được nung. Chỉ lớp chữ. Vắng ⇒ không khoá mới. */
  if (overlay.type === 'text') {
    const hop = hopRongCua(raw.hopRong);
    if (hop !== null) overlay.hopRong = hop;
    const tuCo = tuCoCua(raw.tuCo);
    if (hop !== null && tuCo !== null) overlay.tuCo = tuCo;
  }
  if (typeof raw.sourcePath === 'string' && raw.sourcePath) overlay.sourcePath = raw.sourcePath;
  /* B-ROLL: mép trái trong file (FC-2 mũi B7, 11/09). Bộ ghi spread nguyên overlay nên nó RA file
     không cần một dòng nào; dòng này là vế ĐỌC, và nó phải có mặt ngay lượt đầu — bất đối xứng
     ghi/đọc là đúng cái bẫy mà `name` đã rơi vào suốt sáu ngày (xem khối «TÊN ĐỌC ĐƯỢC» trên). */
  if (isFiniteNumber(raw.sourceInSec)) overlay.sourceInSec = Math.max(0, raw.sourceInSec);
  /* ĐỘ DÀI FILE B-ROLL (HM-FC-31) — vế ĐỌC phải có ngay lượt đầu (bài học `name`). Chỉ họ
     `video`, chỉ số hữu hạn ≥ 0 (0 = đã thử mà không đo được). Vắng / rác ⇒ để trống, hàng đo lười đo lại. */
  if (overlay.type === 'video' && isFiniteNumber(raw.sourceDurationSec) && raw.sourceDurationSec >= 0) {
    overlay.sourceDurationSec = raw.sourceDurationSec;
  }
  if (overlay.type === 'video' && isRecord(raw.tocDo) && isFiniteNumber(raw.tocDo.rate) && raw.tocDo.rate > 0) {
    const td = tocDoHangSo(raw.tocDo.rate, raw.tocDo.giuCaoDo !== false);
    if (!laTocDoThuong(td)) overlay.tocDo = td;
  }
  if (isRecord(raw.matNa)) {
    const m = matNaCuaClip(raw.matNa as never);
    /* HM-FC-24: hình TỰ DO chỉ có ở mặt nạ CLIP (tấm che PNG); lớp phủ/lớp hiệu chỉnh vẽ mặt nạ bằng
       biểu thức (`core/matNaLop.ts`, shader `xemThuMau`) và bảng lớp không có ô ấy — file sửa tay ghi
       `tuDo` lên lớp thì bỏ, không để hai đầu vẽ hai hình khác nhau. */
    /* HM-AI-27: hình NGƯỜI cũng chỉ có ở mặt nạ CLIP (chuỗi PNG theo giờ NGUỒN của clip — lớp phủ không có
       giờ nguồn để tra chuỗi) — cùng lẽ bỏ. */
    if (m && m.hinh !== 'tuDo' && m.hinh !== 'nguoi' && m.hinh !== 'vat') overlay.matNa = m;
  }
  /* CHẾ ĐỘ HOÀ TRỘN (HM-FC-11) — vế ĐỌC ngay lượt đầu (bài học `name`). Chỉ ảnh/B-roll, chỉ tên
     trong bảng `core/hoaTron.ts`; `'normal'`/tên lạ/rác ⇒ vắng = Normal (argv cũ trùng từng byte). */
  if ((overlay.type === 'image' || overlay.type === 'video') && docHoaTron(raw.hoaTron)) {
    overlay.hoaTron = docHoaTron(raw.hoaTron);
  }
  /* TIẾNG CỦA B-ROLL (HM-FC-27) — vế ĐỌC ngay lượt đầu (bài học `name`). Chỉ B-roll, qua CÙNG phép
     chuẩn hoá của con dấu/exporter (`docTiengBroll`: kẹp 0…1, làm tròn 1 %); 0/rác ⇒ vắng = câm. */
  if (overlay.type === 'video' && docTiengBroll(raw.tiengBroll) !== undefined) {
    overlay.tiengBroll = docTiengBroll(raw.tiengBroll);
  }
  const cong = docDuongCong(raw.duongCong);
  if (cong) overlay.duongCong = cong;
  /* Biên bản chuyển động dựng sẵn (HM-FC-10) — chỉ là biên bản (mốc thật đã ở `duongCong`); khe mang
     preset lạ (bản app sau) bị bỏ, mốc của nó vẫn còn và đọc như mốc tay. Bản app trước mũi bỏ qua
     trường này: mốc vẫn chạy, chỉ mất ô chọn và lời hỏi «áp lại». */
  const chuyenDong = docChuyenDong(raw.chuyenDong);
  if (chuyenDong && overlay.type !== 'adjust') overlay.chuyenDong = chuyenDong;
  /* HÀNG (FC-2 mũi B2). Id ma KHÔNG bị tỉa ở đây mà ở `trackCua` (core/track.ts): quy một lần,
     tại chỗ đọc, chứ không hai lần ở hai nơi — file có thể chứa một id mà người dựng sắp dựng
     lại bằng ⌘Z, và tỉa sớm là làm mất thông tin ấy vĩnh viễn. */
  if (typeof raw.trackId === 'string' && raw.trackId) overlay.trackId = raw.trackId;
  return overlay;
}

/**
 * ĐƯỜNG CONG từ file (FC-2 mũi B9, 11/09) — chỉ nhận kênh có tên đúng và mốc là số, rồi CHUẨN HOÁ
 * bằng chính hàm mà mọi đường khác đi qua.
 *
 * Chuẩn hoá ở BIÊN ĐỌC chứ không lúc render, cùng luật với mặt nạ và chín núm màu: một file sửa
 * tay ghi mốc lộn xộn (giây âm, trùng giây, chưa sắp) thì mở lên phải thấy ĐÚNG cái sẽ được nung,
 * không phải một mảng chỉ tồn tại trong file. Kênh phẳng bị bỏ ngay — nó không dựng mắt lọc nào,
 * nên giữ lại chỉ là một chỗ để con dấu đổi mà pixel không đổi.
 */
function docDuongCong(raw: unknown): DuongCong | undefined {
  if (!isRecord(raw)) return undefined;
  const ra: DuongCong = {};
  let co = false;
  for (const kenh of KENH_HOP_LE) {
    const mang = raw[kenh];
    if (!Array.isArray(mang)) continue;
    const diem = chuanHoa(
      mang.filter(isRecord).map((d) => ({
        tSec: isFiniteNumber(d.tSec) ? d.tSec : 0,
        giaTri: isFiniteNumber(d.giaTri) ? d.giaTri : 0,
        ...(d.kieu === 'hold' || d.kieu === 'ease' ? { kieu: d.kieu } : {}),
        /* HM-FC-09: bezier + bốn số `bz` — `chuanHoa` kiểm và dọn (thiếu/hỏng ⇒ linear). KHÔNG cho
           `amLuong`: dải nhạc nội suy ở `core/nhacMoc.ts` (luật audio — không đụng) chỉ biết ba kiểu
           cũ, nên một bezier ở đó sẽ là khung nghe một đằng, file ra một nẻo. Đọc thành linear như bản
           app trước mũi này. */
        ...(d.kieu === 'bezier' && kenh !== 'amLuong' ? { kieu: 'bezier' as const, bz: d.bz as DiemMoc['bz'] } : {}),
      })),
    );
    /* GIỮ KÊNH CÓ MỐC, kể cả khi mọi mốc BẰNG NHAU (sửa 11/09 tối).
       Bản đầu hỏi `laPhang` ở biên ĐỌC — tức áp luật của đường XUẤT lên dữ liệu của GIAO DIỆN.
       Bấm «đặt mốc» lần đầu CỐ Ý sinh hai mốc cùng giá trị (mốc neo + mốc tại đầu phát); bộ ghi
       ghi đủ ra file, bộ đọc ném đi ⇒ mở lại dự án là hai chấm biến mất, núm âm thầm quay về
       chế độ tĩnh, không một dòng cảnh báo. Đúng khuôn bất đối xứng ghi/đọc mà `name` đã rơi
       vào suốt sáu ngày. */
    if (!coMoc(diem)) continue;
    ra[kenh] = diem;
    co = true;
  }
  return co ? ra : undefined;
}

const KENH_HOP_LE: readonly KenhDuongCong[] = ['x', 'y', 'xoay', 'co', 'mo', 'amLuong'];

/**
 * ĐỌC DANH SÁCH HÀNG — «bỏ cái sai, giữ cái đúng», không ném.
 *
 * Một `kind` lạ (bản sau thêm họ thứ tư chẳng hạn) làm phần tử ấy bị bỏ, không làm cả file thành
 * không đọc được: người dựng mất một hàng còn hơn mất cả dự án. Trùng id cũng bị bỏ — hai hàng
 * cùng id là hai hàng mà mọi phép `find` coi là một.
 *
 * KHÔNG có hàng nào hợp lệ ⇒ `tracksMacDinh()`. Đó vừa là đường nâng cấp cho file cũ (không có
 * trường `tracks`), vừa là lưới an toàn cho file sửa tay: một thước KHÔNG hàng nào là một thước
 * không thả được gì vào.
 */
function docTracks(raw: unknown): Track[] {
  const ra: Track[] = [];
  const daCo = new Set<string>();
  if (Array.isArray(raw)) {
    for (const r of raw) {
      if (!isRecord(r)) continue;
      const { id, kind } = r;
      if (typeof id !== 'string' || !id || daCo.has(id)) continue;
      if (kind !== 'main' && kind !== 'overlay' && kind !== 'audio') continue;
      daCo.add(id);
      const t: Track = { id, kind };
      if (typeof r.name === 'string' && r.name.trim()) t.name = r.name.trim();
      if (r.locked === true) t.locked = true;
      if (r.hidden === true) t.hidden = true;
      if (r.muted === true) t.muted = true;
      ra.push(t);
    }
  }
  if (ra.length === 0) return tracksMacDinh();
  /* BA DÒNG VÁ PHẢI HỎI `daCo`, y như vòng đọc ngay trên. Không hỏi là chính chúng đẻ ra cái mà
     vòng ấy vừa từ chối: một file có `{id:'main', kind:'overlay'}` thì họ `main` vẫn thiếu ⇒
     unshift `{id:'main', kind:'main'}` ⇒ HAI hàng cùng id 'main', và mọi phép `find` coi chúng
     là một. Id đã bị chiếm thì cấp một id mới thay vì bỏ hàng — bỏ là mất chỗ thả. */
    const capId = (uaThich: string): string => {
      if (!daCo.has(uaThich)) return uaThich;
      let i = 2;
      while (daCo.has(`${uaThich}${i}`)) i += 1;
      return `${uaThich}${i}`;
    };
  // Hàng chính là hàng CỐ ĐỊNH: file sửa tay bỏ nó đi thì dựng lại, và nó luôn đứng đầu.
  if (!ra.some((t) => t.kind === 'main')) {
    const id = capId(TRACK_CHINH);
    daCo.add(id);
    ra.unshift({ id, kind: 'main' });
  }
  // Mỗi họ phải còn ít nhất một hàng, không thì không có chỗ nào để thả một lớp phủ / dải nhạc.
  if (!ra.some((t) => t.kind === 'overlay')) {
    const id = capId(TRACK_LOP_PHU);
    daCo.add(id);
    ra.push({ id, kind: 'overlay' });
  }
  if (!ra.some((t) => t.kind === 'audio')) {
    const id = capId(TRACK_TIENG);
    daCo.add(id);
    ra.push({ id, kind: 'audio' });
  }
  return ra;
}

function validateMusicTrack(raw: unknown, index: number): MusicTrack {
  if (!isRecord(raw)) throw badEntry('musicTracks', index);
  const { id, startTime, duration, volume } = raw;
  if (typeof id !== 'string' || !id) throw badEntry('musicTracks', index);
  if (![startTime, duration, volume].every(isFiniteNumber)) {
    throw badEntry('musicTracks', index);
  }
  const track: MusicTrack = {
    id,
    title: typeof raw.title === 'string' ? raw.title : '',
    audioUrl: typeof raw.audioUrl === 'string' && !isSessionUrl(raw.audioUrl) ? raw.audioUrl : '',
    startTime: startTime as number,
    duration: duration as number,
    volume: volume as number,
    isMuted: raw.isMuted === true,
    ...(typeof raw.tiengTachSang === 'string' && raw.tiengTachSang
      ? { tiengTachSang: raw.tiengTachSang }
      : {}),
  };
  if (isFiniteNumber(raw.fadeInSec)) track.fadeInSec = raw.fadeInSec;
  if (isFiniteNumber(raw.fadeOutSec)) track.fadeOutSec = raw.fadeOutSec;
  if (typeof raw.sourcePath === 'string' && raw.sourcePath) track.sourcePath = raw.sourcePath;
  if (isFiniteNumber(raw.sourceOffsetSec)) track.sourceOffsetSec = raw.sourceOffsetSec;
  if (isFiniteNumber(raw.sourceDurationSec)) track.sourceDurationSec = raw.sourceDurationSec;
  /* TỐC ĐỘ CỦA DẢI. Bộ đọc này là WHITELIST — bộ ghi spread nguyên track, bộ đọc thì
     không; thiếu khối này là lưu xong mở lại dải tách từ clip 2× âm thầm về 1× (khuôn đã ăn ba lần:
     `name`, `tracks`, `chuanAmLuong`). Cùng phép kẹp và cùng luật «rate 1 thì không ghi» của clip
     (`tocDoHangSo` + `laTocDoThuong`), nên nhạc thường mở ra y nguyên và con dấu không đổi. */
  if (isRecord(raw.tocDo) && isFiniteNumber(raw.tocDo.rate) && raw.tocDo.rate > 0) {
    const td = tocDoHangSo(raw.tocDo.rate, raw.tocDo.giuCaoDo !== false);
    if (!laTocDoThuong(td)) track.tocDo = td;
  }
  /* Mũi C (23/08): nhịp đã dò của bed. Hai trường TUỲ CHỌN, KHÔNG nâng `PROJECT_VERSION` —
     file v1/v2 cũ không có chúng và phải đọc nguyên vẹn (luật «schema v2 nhận v1»). Ghi thì
     không cần sửa gì: `buildProjectDocument` spread nguyên track nên chúng tự đi theo.
     Lưới phải TĂNG NGHIÊM NGẶT mới nhận — một mảng lộn xộn sửa tay cho ra clip dài âm, và
     `<video>` nuốt nó im lặng (cùng họ với `Infinity` của `setVideoDuration`). */
  if (isFiniteNumber(raw.bpm) && raw.bpm > 0) track.bpm = raw.bpm;
  if (Array.isArray(raw.nhip) && raw.nhip.every(isFiniteNumber)) {
    const tang = (raw.nhip as number[]).every((v, i, a) => i === 0 || v > a[i - 1]);
    if (tang) track.nhip = raw.nhip as number[];
  }
  /* Đường cong âm lượng (FC-2 mũi B9). Cùng một `docDuongCong` với lớp phủ — dải nhạc chỉ dùng
     kênh `amLuong`, nhưng lọc «kênh nào hợp lệ cho họ này» là việc của UI, không của bộ đọc: một
     kênh thừa trong file là dữ liệu người ta đã có, và im lặng vứt nó đi khó tìm hơn là bỏ qua nó
     ở đường xuất (`musicSteps` chỉ đọc `amLuong`). */
  const cong = docDuongCong(raw.duongCong);
  if (cong) track.duongCong = cong;
  if (typeof raw.trackId === 'string' && raw.trackId) track.trackId = raw.trackId;
  /* LÀM SẠCH GIỌNG (C10): đọc Ý ĐỊNH, bỏ `duong`/`url` — file nằm ở sân tiếng của phiên đã lưu (tạm, dọn lúc
     thoát app), nên mở lại là `useLamSachGiongTuDong` làm lại từ nguồn. Giữ một đường chết ở đây thì exporter
     `-i` vào một file không còn và clip hỏng; bỏ đi thì trong lúc làm lại cả xem lẫn xuất cùng đọc tiếng gốc.
     Trường TUỲ CHỌN, không nâng `PROJECT_VERSION`: file cũ không có nó mở ra y nguyên. */
  if (isRecord(raw.giongSach) && Number.isInteger(raw.giongSach.phienBan) && (raw.giongSach.phienBan as number) > 0) {
    track.giongSach = { phienBan: raw.giongSach.phienBan as number };
  }
  return track;
}

/**
 * Thiết lập cắt: từng khoá đúng kiểu thì lấy, sai thì về mặc định — một file bị sửa tay ở
 * `quality: "20"` không được làm cả dự án không mở nổi.
 */
function validateCutSettings(raw: unknown): RenderSettings {
  const base: RenderSettings = { ...DEFAULT_RENDER_SETTINGS };
  if (!isRecord(raw)) return base;
  if (typeof raw.outputDir === 'string') base.outputDir = raw.outputDir;
  // Kiểu phụ đề mặc định dự án (04/09): đi qua ĐÚNG bộ đọc whitelist của phụ đề (kẹp cỡ, màu, font)
  // bằng một băng giả một dòng — không viết bộ đọc thứ hai có thể lệch với bộ thứ nhất.
  if (isRecord(raw.phuDeKieu)) {
    base.phuDeKieu = docBangPhuDe({ cues: [{ batDau: 0, ketThuc: 1, chu: 'x' }], kieu: raw.phuDeKieu })?.kieu ?? null;
  }
  if (raw.mode === 'copy' || raw.mode === 'precise') base.mode = raw.mode;
  if (raw.container === 'same' || raw.container === 'mp4' || raw.container === 'mov' || raw.container === 'mkv') {
    base.container = raw.container;
  }
  if (raw.encoder === 'auto' || raw.encoder === 'h264' || raw.encoder === 'hevc' || raw.encoder === 'prores') {
    base.encoder = raw.encoder;
  }
  if (isFiniteNumber(raw.quality)) base.quality = raw.quality;
  if (isFiniteNumber(raw.concurrency) && raw.concurrency >= 1) base.concurrency = Math.round(raw.concurrency);
  if (typeof raw.writeManifest === 'boolean') base.writeManifest = raw.writeManifest;
  if (typeof raw.overwrite === 'boolean') base.overwrite = raw.overwrite;
  if (typeof raw.indexPrefix === 'boolean') base.indexPrefix = raw.indexPrefix;
  /* Tờ duyệt + ảnh bìa (HM-FC-25) — TUỲ CHỌN: vắng thì để VẮNG (không gán `false`), để dự án
     chưa từng bật ghi lại đúng từng byte như trước. Đọc lại đủ ngay từ ngày đầu, đừng để lặp lần
     thứ tư cái hố «ghi bằng spread, đọc bằng whitelist» kể ở dưới. */
  if (typeof raw.toDuyetAnhBia === 'boolean') base.toDuyetAnhBia = raw.toDuyetAnhBia;
  /* CHUẨN ÂM LƯỢNG — bộ ghi đã ghi hai trường này ra file từ lâu (`{ ...state.cutSettings }`)
     mà bộ đọc KHÔNG đọc lại, nên qua một vòng lưu-mở chúng rơi về mặc định: chuẩn hoá BẬT lại
     và mức về «mạng». Người dựng tắt chuẩn hoá cho một lô nhạc đã master sẵn, lưu, mở lại — và
     cả lô bị chuẩn lại. Đúng khuôn bất đối xứng ghi/đọc mà `name` và `tracks` đã rơi vào. */
  if (typeof raw.chuanAmLuong === 'boolean') base.chuanAmLuong = raw.chuanAmLuong;
  if (raw.mucAmLuong === 'mang' || raw.mucAmLuong === 'phatsong') base.mucAmLuong = raw.mucAmLuong;
  /* KHỔ HÌNH · FPS · BITRATE (12/09) — và đây là LẦN THỨ BA cùng một khuôn rơi vào cùng một hố.
     Bộ GHI dùng `{ ...state.cutSettings }` nên trường mới ra file ngay khi nó sinh ra; bộ ĐỌC là
     whitelist từng khoá nên trường mới KHÔNG về. Hệ quả đo được: đặt lô 1080p, lưu dự án, mở lại
     ⇒ cả ba ô ÂM THẦM về «như nguồn», và cú RENDER kế tiếp giao lại băng 4K mà không một dòng nào
     nói. Chú thích ngay trên đã kể đúng chuyện ấy cho `chuanAmLuong`/`mucAmLuong` (và trước đó là
     `name`, `tracks`) — người viết mũi C04 đọc tới đây thì đã quá muộn.
     Danh sách giá trị chép từ `KhoHinhRa`/`FpsRa` (core/types.ts): file sửa tay ghi 999 thì rơi về
     null, KHÔNG lọt xuống ffmpeg. */
  if (raw.khoHinhRa === 2160 || raw.khoHinhRa === 1440 || raw.khoHinhRa === 1080 || raw.khoHinhRa === 720) {
    base.khoHinhRa = raw.khoHinhRa;
  }
  if (raw.fpsRa === 60 || raw.fpsRa === 30 || raw.fpsRa === 25 || raw.fpsRa === 24) base.fpsRa = raw.fpsRa;
  if (isFiniteNumber(raw.bitrateRa) && raw.bitrateRa > 0 && raw.bitrateRa <= 200) {
    base.bitrateRa = Math.round(raw.bitrateRa);
  }
  // Nền khác tỉ lệ (HM-FC-14) — cùng khuôn whitelist; vắng/rác ⇒ 'den' (hành vi cũ).
  if (raw.nenKhacTiLe === 'den' || raw.nenKhacTiLe === 'mo') base.nenKhacTiLe = raw.nenKhacTiLe;
  // Bản dọc 9:16 (HM-AI-22) — cùng khuôn; vắng/rác/'tat' ⇒ VẮNG khoá (giữ khung nguồn, hành vi cũ):
  // mặc định chỉ có MỘT dạng (không khoá), như hộp RENDER gỡ khoá khi chọn lại mặc định — con dấu lô
  // (`batchDigestOf`) không phải phân biệt «vắng» với «'tat'».
  if (raw.banDoc === 'nenMo' || raw.banDoc === 'bamMat') base.banDoc = raw.banDoc;
  /* Giữ 10-bit (HM-FC-16) · hạ về stereo (TAY-A3) — LẦN THỨ TƯ của cùng cái hố: hai khoá đã có trong
     KHOA_THIET_LAP (nên túi trường lạ cũng không giữ) mà bộ đọc quên ⇒ lưu, mở lại là TẮT. Chỉ đọc
     `true`: tắt = GỠ khoá (types.ts), vắng/rác ⇒ vắng. */
  if (raw.giu10bit === true) base.giu10bit = true;
  if (raw.haStereo === true) base.haStereo = true;
  return base;
}

function validateSource(raw: unknown): SourceRef | null {
  if (raw === null || raw === undefined) return null;
  if (!isRecord(raw)) throw formatError('the recorded source video is not valid');
  const { path, name, sizeBytes } = raw;
  if (typeof path !== 'string' || !path) throw formatError('the recorded source video is not valid');
  return {
    path,
    name: typeof name === 'string' && name ? name : path.split(/[\\/]/).pop() ?? path,
    sizeBytes: isFiniteNumber(sizeBytes) ? sizeBytes : 0,
  };
}

/** Danh sách nguồn của file v2 — mỗi dòng một SourceRef hợp lệ + id mà segments trỏ vào. `cuu`: xem `cuuDuAn`. */
function validateProjectSources(raw: unknown, cuu?: string[]): ProjectSource[] {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) throw formatError('{field} is not a list', { field: 'sources' });
  const out: ProjectSource[] = [];
  const seen = new Set<string>();
  raw.forEach((entry, index) => {
    const hong = () => formatError('entry #{n} of {field} is not something this app can read', { n: index + 1, field: 'sources' });
    try {
      if (!isRecord(entry)) throw hong();
      const ref = validateSource(entry);
      const id = typeof entry.id === 'string' && entry.id ? entry.id : '';
      if (!ref || !id || seen.has(id)) throw hong();
      seen.add(id);
      // Cờ ô của mẫu dựng: rác ⇒ vắng (không ném — mẫu hỏng một cờ vẫn là dự án mở được).
      const oTrong = docOTrong(entry.oTrong);
      out.push({ id, path: ref.path, name: ref.name, sizeBytes: ref.sizeBytes, ...(oTrong ? { oTrong } : {}) });
    } catch (loi) {
      // Mở thường: lọt nguyên lỗi (câu cũ từng chữ). Bản cứu: bỏ dòng, ghi câu có số dòng.
      if (!cuu || !(loi instanceof ProjectFormatError)) throw loi;
      cuu.push(hong().message);
    }
  });
  return out;
}

/**
 * Chữ → tài liệu đã kiểm. Ném `ProjectFormatError` với một câu ngắn; người gọi ghép vào toast.
 * Xuất ra để script kiểm (nếu có) đối chứng được mà không cần store hay engine.
 */
export function parseProjectDocument(text: string): FastCutProject {
  return docDuAn(text);
}

/**
 * BẢN CỨU (`WS-FAST-CUT-TIMELINE.md` §1.2, chốt 26/09) — CHỈ cho hành động riêng «Tạo bản cứu»; mở thường vẫn nguyên khối (một phần tử hỏng ⇒
 * từ chối cả file). Cùng bộ đọc với `parseProjectDocument`, chỉ khác: phần tử hỏng/trùng id trong `segments` ·
 * `overlays` · `musicTracks` · `sources` bị BỎ và ghi một câu vào `boDi` (cùng câu mở thường sẽ báo); clip trỏ vào
 * nguồn vừa bị bỏ cũng bỏ + ghi (không lặng lẽ rơi về nguồn chính). Lỗi cả file (không phải JSON/dự án, bản mới
 * hơn, vỏ danh sách hỏng) vẫn NÉM — không có gì để cứu. `json` = nội dung file bản cứu (trường lạ giữ như lúc lưu).
 */
export function cuuDuAn(text: string, now: Date = new Date()): { doc: FastCutProject; json: string; boDi: string[] } {
  const boDi: string[] = [];
  const doc = docDuAn(text, boDi);
  const { truongLa, nangCapTu: _bo, ...phan } = doc;
  const ghi = dapTruongLaDuAn({ ...phan, savedAt: now.toISOString(), appVersion: APP_VERSION }, truongLa);
  return { doc, json: JSON.stringify(ghi, null, 2), boDi };
}

/** Tên bản cứu cạnh file gốc — KHÁC tên gốc theo cấu trúc (đuôi `.ban-cuu-<giờ>`), không bao giờ đè bản gốc. */
export function tenBanCuu(tenGoc: string, now: Date = new Date()): string {
  // '\' hợp lệ trong tên file macOS nhưng Rust `is_plain_file_name` từ chối ⇒ thay (cả '/') cho tên ghi được.
  const goc = (tenGoc.endsWith(PROJECT_DOT_EXT) ? tenGoc.slice(0, -PROJECT_DOT_EXT.length) : tenGoc.replace(/\.[^.]+$/, '')).replace(/[\\/]/g, '_');
  const p = (n: number) => String(n).padStart(2, '0');
  const gio = `${now.getFullYear()}${p(now.getMonth() + 1)}${p(now.getDate())}-${p(now.getHours())}${p(now.getMinutes())}${p(now.getSeconds())}`;
  return `${goc || 'fastcut-project'}.ban-cuu-${gio}${PROJECT_DOT_EXT}`;
}

/** `cuu` vắng = mở thường (ném ở phần tử hỏng đầu tiên); có = bản cứu (bỏ + ghi câu). */
function docDuAn(text: string, cuu?: string[]): FastCutProject {
  /* THANG NÂNG (HM-FC-38): mọi bản cũ đi qua `DINH_DANG_DU_AN` lên bản hiện hành TRƯỚC khi
     chạm bộ đọc — bộ đọc dưới đây chỉ còn biết MỘT hình dạng. Bốn mã lỗi của khung được dịch về
     ĐÚNG bốn câu cũ (gate `check:dinhdang` so từng byte). Lỗi do một bậc nâng tự ném
     (`validateSource` của v1) lọt nguyên — câu của nó đã là câu của Fast Cut. */
  let raw: Record<string, unknown>;
  let nangCapTu: number | undefined;
  try {
    ({ raw, nangCapTu } = DINH_DANG_DU_AN.nang(docJson(text)));
  } catch (loi) {
    if (!(loi instanceof LoiDinhDang)) throw loi;
    if (loi.ma === 'khong-phai-json') throw formatError('the file is not valid JSON');
    if (loi.ma === 'khong-phai-tai-lieu') throw formatError('the file does not contain a project');
    // Chỉ nói «bản mới hơn» khi số phiên bản THẬT SỰ lớn hơn; `version: "abc"` hay `0` là file
    // hỏng, bảo người dùng đi cập nhật app vì nó là chỉ sai đường.
    if (loi.ma === 'ban-moi-hon') {
      throw laLoiBanMoiHon(
        formatError('it was saved by a newer version of Fast Cut (format {version}) - update the app to open it', {
          version: String(loi.banFile),
        }),
        loi.banFile ?? PROJECT_VERSION + 1,
      );
    }
    throw formatError('the file is not a Fast Cut project (.fastcut.json)');
  }
  if (!Array.isArray(raw.segments)) throw formatError('{field} is not a list', { field: 'segments' });
  if (raw.overlays !== undefined && !Array.isArray(raw.overlays)) throw formatError('{field} is not a list', { field: 'overlays' });
  if (raw.musicTracks !== undefined && !Array.isArray(raw.musicTracks)) {
    throw formatError('{field} is not a list', { field: 'musicTracks' });
  }

  let segments = docMang('segments', raw.segments, validateSegment, cuu);
  const overlays = docMang('overlays', (raw.overlays ?? []) as unknown[], validateOverlay, cuu);
  const musicTracks = docMang('musicTracks', (raw.musicTracks ?? []) as unknown[], validateMusicTrack, cuu);

  /* Nguồn: file v1 đã được bậc `nangV1LenV2` đưa về `sources[]` + `sourceId` đích danh ở trên. */
  const boTruocNguon = cuu?.length ?? 0;
  const sources = validateProjectSources(raw.sources, cuu);
  const ids = new Set(sources.map((s) => s.id));
  // Bản cứu vừa bỏ một nguồn ⇒ clip trỏ id lạ có thể là clip của nguồn ấy: bỏ + ghi, không cho rơi về nguồn chính.
  if (cuu && cuu.length > boTruocNguon) {
    /* Clip KHÔNG sourceId là clip của dòng sources[0] GỐC. Dòng ấy bị bỏ ⇒ sources[0] mới là video KHÁC:
       bỏ luôn chúng, không để lặng lẽ trỏ sang video kế ở đúng mốc giờ của video cũ. */
    const chinhBo = validateProjectSources((raw.sources as unknown[]).slice(0, 1), []).length === 0;
    segments = segments.filter((s) => {
      if (s.sourceId ? ids.has(s.sourceId) : !chinhBo) return true;
      cuu.push(translate(getLang(), 'clip «{tag}» used a source entry that was left out', { tag: s.tag }));
      return false;
    });
  }
  // sourceId trỏ vào nguồn không có trong file (sửa tay/cắt dán): bỏ trường — clip rơi về
  // nguồn chính một cách TƯỜNG MINH thay vì mang một id ma mà mọi reader phải phòng.
  segments = segments.map((s) =>
    s.sourceId && !ids.has(s.sourceId) ? { ...s, sourceId: undefined } : s,
  );

  /* HÀNG — đọc SAU nội dung vì `sapLaiTheoTrack` ngay dưới cần cả hai. File cũ (mọi phiên bản
     tới v4) không có trường này và nhận `tracksMacDinh()`: ba hàng, đúng ba hàng mà thước đã vẽ
     từ trước khi kiểu `Track` tồn tại, nên thứ tự mảng `overlays` KHÔNG đổi một phần tử. */
  const tracks = docTracks(raw.tracks);

  /* TRƯỜNG LẠ (HM-KT-04): tách từ object thô ĐÃ nâng — khoá của bậc cũ (vd `source` của v1) đã
     được bậc chuyển đi, thứ còn lạ là thứ của bản mới hơn hay của người sửa tay. */
  const truongLa = tachTruongLaDuAn(raw);

  return {
    format: PROJECT_FORMAT,
    version: PROJECT_VERSION,
    ...(nangCapTu !== undefined ? { nangCapTu } : {}),
    ...(truongLa ? { truongLa } : {}),
    savedAt: typeof raw.savedAt === 'string' ? raw.savedAt : '',
    appVersion: typeof raw.appVersion === 'string' ? raw.appVersion : '',
    sources,
    csvFileName: typeof raw.csvFileName === 'string' ? raw.csvFileName : '',
    segments: pruneDanglingAddIns(segments, overlays, musicTracks, sources),
    /* SẮP LẠI THEO HÀNG NGAY TẠI BIÊN ĐỌC (FC-2 mũi B2). Bất biến «lớp của hàng dưới đứng
       trước» phải đúng từ giây đầu tiên dự án được mở, không phải chỉ sau lượt ghi đầu tiên: một
       file sửa tay (hay một file của bản sau) có thể xếp lộn, và mọi thứ đọc thứ tự mảng — khung
       xem trước, exporter, cột lane — sẽ vẽ một chồng lớp khác với hàng mà thước bày ra. */
    overlays: sapLaiTheoTrack(overlays, tracks),
    musicTracks,
    tracks,
    cutSettings: validateCutSettings(raw.cutSettings),
    autoSnapping: typeof raw.autoSnapping === 'boolean' ? raw.autoSnapping : true,
    mainTrackMagnet: raw.mainTrackMagnet === true,
    previewFraming: laKhungXemTruoc(raw.previewFraming) ? raw.previewFraming : DEFAULT_PREVIEW_FRAMING,
  };
}

/** Năm giá trị hợp lệ, liệt kê tay: file dự án là dữ liệu người ngoài, không tin `as`. */
const KHUNG_XEM_TRUOC: readonly PreviewFraming[] = ['source', '9:16', '16:9', '1:1', '4:5'];
function laKhungXemTruoc(value: unknown): value is PreviewFraming {
  return typeof value === 'string' && (KHUNG_XEM_TRUOC as readonly string[]).includes(value);
}

/** Mở thường: y đường cũ (kiểm hết rồi mới soát trùng). Bản cứu: dòng hỏng/trùng id ⇒ bỏ, ghi câu lỗi của nó. */
function docMang<T extends { id: string }>(
  field: 'segments' | 'overlays' | 'musicTracks',
  list: unknown[],
  doc: (raw: unknown, index: number) => T,
  cuu: string[] | undefined,
): T[] {
  if (!cuu) return rejectDuplicateIds(field, list.map(doc));
  const out: T[] = [];
  const seen = new Set<string>();
  list.forEach((raw, index) => {
    try {
      const v = doc(raw, index);
      if (seen.has(v.id)) throw badEntry(field, index);
      seen.add(v.id);
      out.push(v);
    } catch (loi) {
      if (!(loi instanceof ProjectFormatError)) throw loi;
      cuu.push(loi.message);
    }
  });
  return out;
}

/**
 * Hai dòng cùng `id` (file bị sửa tay, hay ghép hai file bằng tay) — từ chối ở dòng thứ hai. Store
 * tìm clip/lớp phủ/nhạc theo `id` ở khắp nơi (`updateSegment`, `deleteOverlay`, key của React…);
 * cho qua là mọi thao tác trên dòng ấy nhắm vào dòng kia mà không ai thấy vì sao.
 */
function rejectDuplicateIds<T extends { id: string }>(
  field: 'segments' | 'overlays' | 'musicTracks',
  entries: T[],
): T[] {
  const seen = new Set<string>();
  entries.forEach((entry, index) => {
    if (seen.has(entry.id)) throw badEntry(field, index);
    seen.add(entry.id);
  });
  return entries;
}

/**
 * Bỏ những `overlayIds` / `musicIds` trỏ tới lớp phủ / nhạc KHÔNG có trong file. `deleteOverlay`
 * của store gỡ liên kết chính vì lý do này («clip bị đánh dấu nén lại mãi vì một lớp phủ không còn
 * tồn tại»); một file bị sửa tay không được đưa dự án về đúng cái trạng thái ấy.
 */
function pruneDanglingAddIns(
  segments: VideoSegment[],
  overlays: OverlayItem[],
  musicTracks: MusicTrack[],
  sources: ProjectSource[] = [],
): VideoSegment[] {
  const overlayIds = new Set(overlays.map((o) => o.id));
  const musicIds = new Set(musicTracks.map((m) => m.id));
  /* ═══ DERIVE `tiengTachSang` FOR FILES SAVED BEFORE THE FIELD EXISTED (`docs/BAY-FAST-CUT.md` §C-48) ═══
     Old files lack the field; they record «detached» as `isMuted: true` + a lane in `musicIds` pointing at
     the clip's own video file. Derive it EXACTLY ONCE here — from then on the app has ONE source of truth
     and no derivation runs alongside it.
     How to tell it from «the editor muted the clip by hand»: a plain mute does NOT come with a music lane
     pointing at the clip's own video file — `laTiengTachRa` asks exactly that, and it is the same function
     the Audio lane uses to put detached audio on its own row.
     Ask across ALL project sources, not only the clip's: same reasoning as `canTrichTieng` — an old file
     may lack `sourceId`, and a lane pointing at a loaded video source can only exist because of a detach. */
  const dauNguon = sources.map((n) => ({ url: null, path: n.path }));
  return segments.map((s) => {
    const conMusicIds = (s.musicIds ?? []).filter((id) => musicIds.has(id));
    let tiengTachSang = s.tiengTachSang;
    // Dải cầm tiếng đã biến mất khỏi file ⇒ clip lấy lại tiếng của nó, không câm vĩnh viễn.
    if (tiengTachSang && !conMusicIds.includes(tiengTachSang)) tiengTachSang = undefined;
    if (!tiengTachSang && s.isMuted === true && dauNguon.length > 0) {
      const cam = conMusicIds.find((id) => {
        const m = musicTracks.find((t) => t.id === id);
        return !!m && laTiengTachRa(m, dauNguon);
      });
      if (cam) tiengTachSang = cam;
    }
    return {
      ...s,
      overlayIds: (s.overlayIds ?? []).filter((id) => overlayIds.has(id)),
      musicIds: conMusicIds,
      ...(tiengTachSang ? { tiengTachSang } : { tiengTachSang: undefined }),
    };
  });
}

/** Số clip THẬT của một tài liệu — cho câu toast của cả nút Open lẫn khôi phục phiên. */
export function projectClipCount(doc: FastCutProject): number {
  return clipCount(doc.segments);
}
