import { digestMatNa } from './matNa';
/**
 * LUẬT GIAO NHAU của add-in (Mũi O, 21/08) — MỘT chỗ trả lời «overlay/nhạc này ĐÈ lên clip nào».
 *
 * VÌ SAO PHẢI CÓ FILE NÀY: trước 21/08, việc một add-in có được nung vào clip hay không do
 * `segment.overlayIds` (quyền SỞ HỮU) quyết định — overlay phủ 10 clip nhưng chỉ gắn clip #1 thì
 * file ra chỉ có overlay trong đúng clip #1, còn preview lại vẽ nó suốt cả khoảng. Đó chính là ca
 * Đại ca báo: «render kèm layer chỉ ra đúng một đoạn ngắn dù để full timeline». Từ nay:
 *
 *   · NUNG theo GIAO NHAU: add-in được nung vào MỌI clip xuất được mà nó đè lên — miễn là nó có
 *     gắn vào ÍT NHẤT một clip (mồ côi thì vẫn không nung, giữ nguyên hợp đồng badge NO_CLIP).
 *   · SỞ HỮU (`overlayIds`/`musicIds`) chỉ còn vai trò LINKAGE — kéo clip thì add-in đi theo.
 *
 * Bốn khách hàng cùng đọc luật này để không bao giờ kể bốn chuyện khác nhau:
 * `resolveClipAddIns` (exporter), `segmentFingerprint` (stale/pass-2 qua digest dưới đây),
 * badge ENC của SegmentCard, và vòng vẽ preview của VideoPlayer (alpha mờ = không ship).
 *
 * File này phải THUẦN — node (tsx) nuốt được, không kéo store/engine/host — để gate và script
 * nghiệm thu gọi đúng bản thật (luật mẫu-số-0 của repo).
 */

import type { MusicTrack, OverlayItem, VideoSegment } from '../types';
import { nhoTheoThamChieu } from './nhoTheoThamChieu';
import { KHOA_CHINH_MAU, KHOA_MIN_DA, PHIEN_BAN_TRON_MAT_NA_LOP } from '../engine/types';
import { coMoc, dauHieuXuat, latKhacLuatCu } from './duongCong';
import type { KenhDuongCong } from './duongCong';
/* Lớp hiệu chỉnh đọc qua `lopDieuChinhDungDuoc` — hàm ấy gọi CHÍNH ba phép chuẩn hoá của con dấu
   (ô 10/18/19) để bản ghi ở đây và chuỗi lọc ở `planAddIns` không bao giờ nói hai con số khác nhau
   về cùng một lớp. */
import { lopDieuChinhDungDuoc } from './lopDieuChinh';
import { conDauHieuUng } from '../hieuUng';
import { laDoi2 } from './coKhungHinh';
import { hopRongCua, tuCoCua } from './chuHop';
/* Độ dài clip cho MỌI phép giao ở file này là giây RA trên thước (13/09) — xem khối chú thích của
   `exactTimelineDuration`. Trước hôm nay bốn hàm dưới tự viết `endTime − startTime` (đoạn nguồn). */
import { exactTimelineDuration } from './segmentQueries';
import { latNhacTrongClip } from './nhacMoc';
import { digestTocDo, laTocDoThuong } from './tocDo';
import { banGhiThuTuChong } from './thuTuLop';
import { hoaTronCua } from './hoaTron';
import { tiengBrollCua } from './tiengBroll';
import { duongGiongSach } from './giongSach';

/**
 * Sàn «đáng một lần re-encode»: cửa sổ giao ngắn hơn 0.02 s coi như không giao — CÙNG con số với
 * `clipWindow` của mediaExportService và `linkStateOf` của badge, để màn hình và file ra không
 * bao giờ cãi nhau về một add-in chỉ chạm mép clip.
 */
export const MIN_ADD_IN_WINDOW_SEC = 0.02;

/**
 * Vị trí clip trên TIMELINE (không phải điểm cắt trong file nguồn). Add-in đặt theo giây timeline
 * nên mọi phép giao phải đo ở đây; nhầm sang `startTime` nguồn là đúng cái lỗi «31 file đúng tên
 * sai cảnh» mà cả app này sinh ra để tránh. Dự án lưu trước khi có `timelineStart` thì trường ấy
 * có thể vắng — fallback về `startTime`, cùng quy ước với `resolveClipAddIns`.
 */
export function timelineClipStartOf(segment: VideoSegment): number {
  return Number.isFinite(segment.timelineStart) ? segment.timelineStart : segment.startTime;
}

/**
 * Lát cắt của một add-in nằm TRONG clip, đổi sang giây-tương-đối-clip (0 = khung đầu của clip).
 * Trả null khi không giao — người gọi tự quyết im lặng bỏ qua hay ghi chú, đây chỉ là toán.
 */
export function addInWindow(
  itemStart: number,
  itemDuration: number,
  clipStart: number,
  clipDuration: number,
): { startSec: number; endSec: number } | null {
  const startSec = Math.max(0, itemStart - clipStart);
  const endSec = Math.min(clipDuration, itemStart + itemDuration - clipStart);
  if (!(endSec > startSec + MIN_ADD_IN_WINDOW_SEC)) return null;
  return { startSec, endSec };
}

/**
 * KHOẢNG ĐƯỜNG CONG của một lớp phủ rơi vào clip — giây TÍNH TỪ ĐẦU LỚP PHỦ, tức hệ của mốc
 * (HM-FC-32). `w` là kết quả `addInWindow` của chính lớp ấy trên chính clip ấy.
 *
 * Một phép, hai người dùng: `resolveClipAddIns` cắt lát theo nó, con dấu ngay dưới hỏi «lát có khác
 * luật cắt cũ không» (`latKhacLuatCu`) theo nó. Hai bản chép tay của hai phép trừ này là chỗ để con
 * dấu nói «không đổi» trong khi argv đã đổi — đúng khuôn lỗi mà cả file này sinh ra để tránh.
 */
export function khoangCongTrongClip(
  itemStart: number,
  w: { startSec: number; endSec: number },
  clipStart: number,
): { batDau: number; ketThuc: number } {
  const batDau = Math.max(0, clipStart - itemStart);
  return { batDau, ketThuc: batDau + (w.endSec - w.startSec) };
}

/* Các kênh NUNG của lớp phủ theo họ — đừng viết số kênh vào văn xuôi, mảng ngay dưới đã nói.
   Caption KHÔNG xoay được: PNG đã vẽ sẵn nghiêng, xoay lần nữa là xoay hai lần. Caption CÓ cỡ từ
   HM-FC-33 (PNG vẽ ở đỉnh, ffmpeg thu theo hệ số — `core/coChu.ts`). Chuyển từ
   `mediaExportService` sang đây (HM-FC-32) để đường xuất và con dấu hỏi CÙNG một tập. */
export const KENH_NUNG_HINH: readonly KenhDuongCong[] = ['x', 'y', 'xoay', 'co', 'mo'];
export const KENH_NUNG_CHU: readonly KenhDuongCong[] = ['x', 'y', 'co', 'mo'];

/** Tập id add-in ĐANG GẮN vào ít nhất một clip — đúng cái Set mà vòng vẽ VideoPlayer vẫn tính. */
export interface AttachedAddInIds {
  overlays: ReadonlySet<string>;
  music: ReadonlySet<string>;
}

/**
 * NHỚ THEO THAM CHIẾU `segments` — bản vá nóng nhất của mũi A (26/08).
 *
 * Hàm này là thuần và rẻ ở 34 clip, nhưng nó bị gọi từ `countOverlaysCoveringSegment` và
 * `countMusicCoveringSegment`, tức từ HAI selector zustand nằm trong MỖI `<SegmentCard>`. Zustand
 * chạy lại selector trên mọi `set()`, còn zoom mặc định của Cut không ảo hoá được thẻ nào (xem
 * `nhoTheoThamChieu.ts`), nên một nhịp rê playhead trên dự án 500 clip gọi nó 1 000 lần và mỗi
 * lần dựng 2 mảng phẳng + 2 Set trên 500 phần tử. Hồ sơ CPU đo được: **24 % tổng mẫu**, nhiều
 * hơn cả React.
 *
 * Kết quả là hàm của đúng một tham số bất biến, nên bản vá không đổi một dòng thuật toán nào:
 * cùng mảng vào ⇒ trả lại đúng object cũ. `readonly` trong kiểu `AttachedAddInIds` (hai
 * `ReadonlySet`) chính là hợp đồng «đừng sửa cái bạn nhận được» mà cách nhớ này cần.
 */
export const attachedAddInIds = nhoTheoThamChieu(
  (segments: readonly VideoSegment[]): AttachedAddInIds => ({
    overlays: new Set(segments.flatMap((s) => s.overlayIds ?? [])),
    music: new Set(segments.flatMap((s) => s.musicIds ?? [])),
  }),
);

/**
 * Số overlay SẼ THẬT SỰ nung vào clip này — nuôi badge ENC/tooltip của SegmentCard.
 *
 * Cùng ba cửa với exporter: gắn-đâu-đó + giao clip + có gì để vẽ (caption rỗng không tính).
 * Overlay ảnh thiếu đường dẫn đĩa vẫn ĐẾM — badge nói «clip này mang overlay», còn chuyện đường
 * dẫn hỏng là câu của addInNotes lúc render; đây cũng đúng hành vi badge cũ (đếm theo overlayIds
 * bất kể path), nên không ai mất cảnh báo giữa hai bản.
 */
export function countOverlaysCoveringSegment(
  segment: VideoSegment,
  segments: readonly VideoSegment[],
  overlays: readonly OverlayItem[],
): number {
  const attached = attachedAddInIds(segments).overlays;
  const clipStart = timelineClipStartOf(segment);
  const clipDuration = exactTimelineDuration(segment);
  if (!(clipDuration > 0)) return 0;
  let count = 0;
  for (const ov of overlays) {
    if (!attached.has(ov.id)) continue;
    if (ov.type === 'text' && !(ov.text ?? '').trim()) continue;
    if (addInWindow(ov.startTime, ov.duration, clipStart, clipDuration)) count += 1;
  }
  return count;
}

/** Nửa nhạc của câu hỏi trên. Bed đang MUTE không tính — exporter cũng bỏ nó, badge phải khớp. */
export function countMusicCoveringSegment(
  segment: VideoSegment,
  segments: readonly VideoSegment[],
  musicTracks: readonly MusicTrack[],
): number {
  const attached = attachedAddInIds(segments).music;
  const clipStart = timelineClipStartOf(segment);
  const clipDuration = exactTimelineDuration(segment);
  if (!(clipDuration > 0)) return 0;
  let count = 0;
  for (const track of musicTracks) {
    if (!attached.has(track.id) || track.isMuted) continue;
    if (addInWindow(track.startTime, track.duration, clipStart, clipDuration)) count += 1;
  }
  return count;
}

/**
 * Các CỬA SỔ XUẤT trên timeline: [start, end) của mọi clip sẽ được ghi ra file (bỏ thanh nguồn,
 * tiêu đề mục, và clip tắt KEEP). Vòng vẽ preview đọc nó để trả lời «tại giây `now` này overlay
 * có nằm trên một clip sẽ xuất không» — không thì vẽ mờ, đúng ngôn ngữ «mờ = không ship» sẵn có.
 *
 * Đo bằng `exactTimelineDuration` chứ không displayDuration: thanh nguồn (thứ duy nhất có hai số
 * lệch) đã bị loại ngay điều kiện đầu, và sàn vẽ 0,2 s không được lọt vào câu «cái gì ship».
 * 13/09: trước hôm nay đây là `endTime − startTime` — clip 0,5× nguồn 10 s ra cửa sổ [0, 10] trong
 * khi nó nằm tới 20 trên thước.
 */
export function exportWindowsOf(segments: readonly VideoSegment[]): Array<[number, number]> {
  return segments
    .filter((s) => !s.isSource && !s.isGroup && s.isRetained && s.endTime > s.startTime)
    .map((s): [number, number] => {
      const start = timelineClipStartOf(s);
      return [start, start + exactTimelineDuration(s)];
    })
    .sort((a, b) => a[0] - b[0]);
}

/** `now` có rơi vào một cửa sổ xuất nào không — O(n) là đủ cho ~34 clip mỗi frame vẽ. */
export function isInsideExportWindows(
  windows: ReadonlyArray<readonly [number, number]>,
  now: number,
): boolean {
  for (const [start, end] of windows) {
    if (now >= end) continue;
    return now >= start; // mảng đã sort theo start — qua cửa sổ đầu tiên chưa kết thúc là đủ biết
  }
  return false;
}

/**
 * MỐC XA NHẤT mà add-in với tới trên timeline — `max(startTime + duration)` của MỌI overlay và
 * MỌI dải nhạc/tiếng. 0 khi không có add-in nào (hoặc mọi con số đều rác).
 *
 * VÌ SAO LÀ MỘT HÀM CHUNG, KHÔNG PHẢI BA BẢN CHÉP TAY (lỗi 2.2 của Đại ca 05/09). Nguyên văn:
 * «Video dài 5 phút, tiếng đã tách dời tới phút 6 ⇒ đầu đọc REC không đi quá phút 5». Truy ra:
 * ba nơi trả lời câu «timeline dài bao nhiêu» và chỉ MỘT nơi biết tới add-in —
 *
 *   · `Timeline.rulerDuration`      — ĐÃ cộng đuôi overlay/nhạc (thước vẽ tới phút 6, đúng);
 *   · `useStore.setCurrentTime`     — chỉ `max(videoDuration, đuôi CLIP)`, KHÔNG biết add-in
 *                                     ⇒ mọi cú kéo REC bị kẹp về phút 5, kể cả khi thước đã dài
 *                                     tới phút 6. Đây chính là lỗi Đại ca thấy;
 *   · `useKeyboardShortcuts.rulerSpan` — bản CHÉP TAY của `rulerDuration`, đúng hôm nay và là
 *                                     chỗ để lệch ngày mai.
 *
 * Nhà của nó ở `core/` chứ không ở `components/Timeline/`: store và hook không được nhập từ thư
 * mục component (Vite Fast Refresh + hướng phụ thuộc), mà file này vốn đã là nơi trả lời mọi câu
 * «add-in với tới đâu». Thuần, node nuốt được, gate gọi thẳng bản thật.
 */
export function mocAddInXaNhat(
  overlays: readonly { startTime: number; duration: number }[],
  musicTracks: readonly { startTime: number; duration: number }[],
): number {
  let xa = 0;
  for (const item of overlays) {
    const het = item.startTime + item.duration;
    if (Number.isFinite(het) && het > xa) xa = het;
  }
  for (const track of musicTracks) {
    const het = track.startTime + track.duration;
    if (Number.isFinite(het) && het > xa) xa = het;
  }
  return xa;
}

/**
 * CON DẤU add-in của MỘT clip — thành phần mới của `segmentFingerprint` (useStore.ts).
 *
 * Trước 21/08 fingerprint chỉ nhúng DANH SÁCH ID overlay/nhạc đã sort: sửa chữ, đổi cỡ, kéo
 * overlay trên một clip đã cắt mà fingerprint không nhúc nhích — RENDER pass 2 bảo «không có gì
 * đổi» trong khi file trên đĩa đã sai. Con dấu này thay hai dòng id ấy bằng NỘI DUNG những add-in
 * thật sự nung vào clip (theo luật giao nhau ở trên), nên:
 *
 *   · sửa text/fontSize/heightPercent/opacity/vị trí ⇒ digest của MỌI clip giao nó đổi ⇒ stale;
 *   · clip không giao ⇒ digest không đổi ⇒ không clip nào bị cắt lại oan;
 *   · kéo CLIP dưới một overlay đứng yên cũng đổi digest (cửa sổ giao đổi) — đúng, vì byte file
 *     ra đổi thật, dù `timelineStart` cố ý vắng mặt ở các trường khác của fingerprint;
 *   · clip KHÔNG dính add-in nào cho ra hai chuỗi RỖNG — bằng đúng hai dòng id rỗng của công thức
 *     cũ, nên update app không làm cả kho clip trơn bị coi stale một lượt vô cớ.
 *
 * Từng bản ghi là JSON.stringify của mảng trường — không tự chế ký tự ngăn cách để một caption
 * chứa '|' hay '~' không bao giờ trộn được hai bản ghi thành một.
 */
export interface SegmentAddInsDigest {
  overlays: string;
  music: string;
}

export function addInsDigestOf(
  segment: VideoSegment,
  attached: AttachedAddInIds,
  overlays: readonly OverlayItem[],
  musicTracks: readonly MusicTrack[],
): SegmentAddInsDigest {
  const clipStart = timelineClipStartOf(segment);
  const clipDuration = exactTimelineDuration(segment);
  if (!(clipDuration > 0)) return { overlays: '', music: '' };

  const ovRecords: string[] = [];
  /* Lớp đã vào con dấu, THEO THỨ TỰ MẢNG — nguyên liệu cho bản ghi thứ tự chồng ở cuối hàm. */
  const lopDaGhi: Array<{ id: string; type: string; startSec: number; endSec: number }> = [];
  for (const ov of overlays) {
    if (!attached.overlays.has(ov.id)) continue;
    const w = addInWindow(ov.startTime, ov.duration, clipStart, clipDuration);
    if (!w) continue;
    /*
     * LỚP HIỆU CHỈNH (FC-4, 11/09) — BẢN GHI RIÊNG, KHÔNG NỐI THÊM Ô VÀO MẢNG 16 Ô DÙNG CHUNG.
     *
     * Nối thêm ô là mọi clip đang mang overlay ảnh/chữ bỗng đổi chuỗi và bị coi stale một lượt
     * tuy chẳng ai sửa gì — đúng cái bẫy mà khối «năm ô chỉ nối khi có ai đó khác mặc định» ngay
     * dưới đã trả giá để tránh. Lớp hiệu chỉnh không dùng chung MỘT trường nào với hai họ kia
     * (không vị trí, không cỡ chữ, không đường ảnh), nên một bản ghi riêng vừa đúng vừa rẻ.
     *
     * `tat` KHÔNG có trong bản ghi: lớp tắt thì `resolveClipAddIns` bỏ hẳn, nên nó vắng mặt khỏi
     * digest — và chính sự vắng mặt ấy là cách bật/tắt làm clip stale, cùng cơ chế với bed mute.
     */
    if (ov.type === 'adjust') {
      /* Ba cửa (tắt · độ mạnh · rỗng) hỏi `lopDieuChinhDungDuoc` — CÙNG hàm mà đường xuất và khung
         xem trước hỏi (13/09). Trước hôm nay khối này chép tay ba cửa ấy. */
      const lop = lopDieuChinhDungDuoc(ov);
      if (!lop) continue;
      const ghi: unknown[] = [
        ov.id,
        w.startSec.toFixed(3),
        w.endSec.toFixed(3),
        'adjust',
        lop.doMo,
        lop.mau ? KHOA_CHINH_MAU.map((k) => `${k}${lop.mau?.[k] ?? 0}`).join('') : null,
        lop.lut?.id ?? null,
        lop.lut ? lop.lut.cuongDo : null,
      ];
      /* MỊN DA CỦA LỚP (13/09): một ô nữa, và CHỈ khi lớp có núm da — lớp cũ giữ đúng tám ô, con
         dấu y nguyên, không clip nào stale oan. */
      /* Mịn > 50 đổi công thức (TAY-A5 `@min3`, rồi Q3 26/09 cửa cấu trúc ⇒ `@min4`, cùng ngưỡng ô 19 của clip) ⇒
         hậu tố CHỈ cho lớp ấy; lớp ≤ 50 trùng byte ⇒ ô y nguyên. */
      if (lop.da) ghi.push(`da:${KHOA_MIN_DA.map((k) => `${k}${lop.da?.[k] ?? 0}`).join('')}${(lop.da.min ?? 0) > 50 ? '@min4' : ''}`);
      /* MẶT NẠ CỦA LỚP mang PHIÊN BẢN CHUỖI TRỘN (A3, 25/09): `lop.matNa` có ⇔ `chuoiLopDieuChinh` dựng `maskedmerge`
         (cùng `matNaCuaClip` qua `lopDieuChinhDungDuoc`). Chuỗi ấy đổi ở R10 (ghim `yuv444p`, bản cũ ra ĐEN TRẮNG —
         `BAY-FAST-CUT.md` §C-73) ⇒ con dấu cũ `mask=elip:…` ≠ `mask=elip:…@v2`: ĐÚNG clip có lớp mặt nạ stale một
         lần. Lớp không mặt nạ không có ô này; logo mang mặt nạ đi nhánh lớp phủ dưới (bộ dựng không đổi) — y nguyên. */
      if (lop.matNa) ghi.push(`mask=${digestMatNa(lop.matNa)}@v${PHIEN_BAN_TRON_MAT_NA_LOP}`);
      /* HIỆU ỨNG HÌNH CỦA LỚP (HM-FC-12 lát 3): cùng luật — một ô CHỈ khi lớp mang hiệu ứng khác mặc định,
         mẩu = CHÍNH chuỗi ô 23 của clip (`conDauHieuUng`, cùng phép chuẩn hoá với argv). */
      if (lop.hieuUng.length > 0) ghi.push(`hu:${conDauHieuUng(ov)}`);
      ovRecords.push(JSON.stringify(ghi));
      lopDaGhi.push({ id: ov.id, type: ov.type, ...w });
      continue;
    }
    const fields: unknown[] = [
      ov.id,
      w.startSec.toFixed(3),
      w.endSec.toFixed(3),
      ov.type,
      ov.positionX,
      ov.positionY,
      ov.fontSize ?? null,
      ov.heightPercent ?? null,
      ov.opacity,
      ov.color ?? null,
      ov.text ?? null,
      ov.sourcePath ?? null,
      // FC-11: kiểu chữ đổi ⇒ byte PNG đổi ⇒ clip stale. Vắng = null để digest clip cũ y nguyên.
      ov.pill ?? null,
      ov.pillColor ?? null,
      ov.pillOpacity ?? null,
      /* TAY-A24: họ «script» của chữ lên hình vẽ bằng font NHÚNG (Dancing Script) thay Snell ⇒ PNG đổi ⇒ mốc `@fn`
         (cùng mốc `fn` ô 13 của phụ đề, lane FA) CHỈ cho chữ «script»; họ khác y nguyên từng ký tự. */
      ov.type === 'text' && ov.fontFamily === 'script' ? 'script@fn' : (ov.fontFamily ?? null),
    ];
    /* FC-11 lát 3 + FC-12 xoay (22/08): xoay/viền/bóng/canh lề cũng đổi pixel trong file ra (góc
       xoay còn đổi cả chuỗi lọc của ảnh), nên phải vào con dấu — thiếu chúng là người dựng bẻ chữ
       nghiêng 30°, bấm RENDER, và được báo «không có gì đổi»: đúng lỗ hổng con dấu này sinh ra để
       bịt. Nhưng nối thêm năm ô vào MỌI bản ghi thì mọi clip đang mang overlay bỗng đổi chuỗi và
       bị coi stale một lượt tuy chẳng ai sửa gì — nên năm ô chỉ được nối khi thật sự có ai đó
       khác mặc định. Overlay chưa đụng tới ⇒ mảng 16 ô y nguyên ⇒ digest không nhúc nhích. */
    const canhLe = ov.align ?? 'center';
    const daDungKieuMoi =
      !!ov.rotationDeg || !!ov.strokeWidth || ov.strokeColor !== undefined || ov.shadow === true || canhLe !== 'center';
    if (daDungKieuMoi) {
      fields.push(ov.rotationDeg ?? 0, ov.strokeWidth ?? 0, ov.strokeColor ?? null, ov.shadow === true, canhLe);
    }
    /* HỘP CHỮ (HM-FC-19) — ô CÓ NHÃN `hop=<px@720>:<số dòng tự co | 0>`, chỉ cho lớp chữ có hộp
       hợp lệ (đọc qua CÙNG `hopRongCua`/`tuCoCua` mà đường xuất đọc). Chỗ ngắt dòng và cỡ đã co là hàm
       của (chữ · cỡ · họ · hộp · tự co) — ba thứ đầu đã có ô ở trên, hai thứ sau ở ô này. Lớp không hộp
       (mọi lớp trong kho Boss hôm nay) không nối gì ⇒ digest y nguyên. Nhãn không trùng được tên kênh
       của ô đường cong (ô cuối) hay ô `luatCo=`/`mask=`/`coChu=`/`latCong=`. */
    const hopChu = ov.type === 'text' ? hopRongCua(ov.hopRong) : null;
    if (hopChu !== null) fields.push(`hop=${hopChu}:${tuCoCua(ov.tuCo) ?? 0}`);
    /* B-ROLL: MỘT Ô NỮA, VÀ CHỈ CHO HỌ `video` (FC-2 mũi B7, 11/09).
       Mép trái của đoạn đổi ⇒ khung hình trong file ra đổi ⇒ clip phải stale. Nhưng cùng luật
       «chỉ nối khi khác mặc định» của khối ngay trên, và chặt hơn một bậc: chỉ họ `video` mới
       được nối, nên KHÔNG một overlay ảnh/chữ nào trong kho của Boss đổi chuỗi hôm nay.
       KHÔNG NHẬP NHẰNG ĐỘ DÀI: khối năm ô trên nối cả năm hoặc không nối ô nào, nên một mảng
       17 ô chỉ có thể là 16 + ô này, và 22 ô là 16 + năm + ô này. */
    if (ov.type === 'video' && (ov.sourceInSec ?? 0) > 0) fields.push(ov.sourceInSec);
    if (ov.type === 'video' && !laTocDoThuong(ov.tocDo)) fields.push(`toc=${digestTocDo(ov.tocDo)}`);
    if (ov.type === 'video' && ov.lutId && (ov.lutCuong ?? 1) > 0) fields.push(`lut=${ov.lutId}:${ov.lutCuong ?? 1}`);
    /* ĐƯỜNG CONG (FC-2 mũi B9, 11/09) — MỘT ô nữa, và chỉ khi có đường thật sự cong.
       Ô này là thứ giữ cho «kéo một mốc rồi bấm RENDER» không bị trả lời «không có gì đổi». Nó
       KHÔNG mang mốc thô mà mang `dauHieuXuat` — một chuỗi đã chuẩn hoá, đã sắp kênh theo tên —
       nên đổi thứ tự khoá trong JSON của dự án không làm cả kho stale.
       12/09 — ĐỔI TỪ `digestDuongCong` SANG `dauHieuXuat`, và đây là cả bản vá: `digestDuongCong`
       BỎ kênh phẳng, nên «san đường cong phẳng về một hằng MỚI» là thay đổi VÔ HÌNH với
       `pendingSegments` — màn vẽ logo ở 90 % mà app bảo «không có gì thay đổi» và file trên đĩa
       giữ nguyên 50 %. Cửa xuất đã theo luật «có mốc thì đường cong là sự thật duy nhất» từ
       11/09 tối; cửa con dấu tới nay mới theo. Xem khối chú thích của `dauHieuXuat`.
       ĐỘ DÀI VẪN KHÔNG NHẬP NHẰNG: ô này là ô CUỐI trong mọi trường hợp, và nó là một CHUỖI
       trong khi hai ô có thể đứng trước nó (`sourceInSec`, `align`) là số/chuỗi enum cố định. */
    /* ĐỜI LUẬT CỠ (13/09) — một ô CHỮ có nhãn, chỉ khi lớp ở đời 2. Đổi đời là đổi trần ngang của
       `scale` trong argv, nên nó phải vào dấu; lớp đời 1 (mọi overlay trong kho Boss hôm nay) không
       nối ô nào ⇒ digest y nguyên, không clip nào stale oan. Nhãn `luatCo=` không trùng được ô
       đường cong ngay dưới (ô ấy luôn mở bằng tên KÊNH: x · y · xoay · co · mo · amLuong), và đứng
       TRƯỚC nó để câu «ô đường cong là ô cuối» ở khối dưới vẫn đúng. */
    if (laDoi2(ov)) fields.push('luatCo=2');
    /* CHẾ ĐỘ HOÀ TRỘN (HM-FC-11) — ô CÓ NHÃN, chỉ ảnh/B-roll, chỉ khi khác Normal (`hoaTronCua`):
       lớp thường giữ đúng chuỗi cũ ⇒ không clip nào stale oan; đổi Screen ↔ Multiply đổi argv ⇒ đổi dấu.
       Nhãn `hoaTron=` không trùng ô nào khác (`luatCo=` · `mask=` · `toc=` · `lut=` · tên kênh) và đứng
       TRƯỚC ô đường cong để câu «ô đường cong là ô cuối» vẫn đúng. */
    const cheDoTron = hoaTronCua(ov);
    if (cheDoTron) fields.push(`hoaTron=${cheDoTron}`);
    /* TIẾNG CỦA B-ROLL (HM-FC-27) — ô CÓ NHÃN `tieng=`, chỉ B-roll đã bật tiếng (`tiengBrollCua` > 0,
       cùng phép `resolveClipAddIns` đọc): lớp câm giữ đúng chuỗi cũ ⇒ không clip nào stale oan; kéo núm tiếng
       đổi argv ⇒ đổi dấu. Mang Ý ĐỊNH, không mang câu «file có tiếng không» (ffprobe lúc xuất) — file câm thì
       dấu đổi mà file ra không đổi: một lượt render thừa, không bao giờ một câu «không có gì đổi» sai. Nhãn không
       trùng ô nào khác và đứng TRƯỚC ô đường cong. */
    const tiengLop = tiengBrollCua(ov);
    if (tiengLop > 0) fields.push(`tieng=${tiengLop}`);
    const dauMatNa = digestMatNa(ov.matNa);
    if (dauMatNa) fields.push(`mask=${dauMatNa}`);
    const dauCong = dauHieuXuat(ov.duongCong);
    /* LÁT GIỮ HÌNH (HM-FC-32) — ô CÓ NHÃN `latCong=2`, chỉ khi lát của clip này KHÁC luật
       cắt cũ (đoạn ease bị cắt ngang, hoặc bước nhảy hold đặt đúng mép clip). Ô đường cong mang
       đường NGUYÊN VẸN, không mang lát, nên sửa phép cắt mà không có ô này là clip đã render với
       mối giật bị báo «không có gì đổi» mãi mãi. Đúng tập clip mà lát đổi — lát khác trùng từng
       byte luật cũ — nên không clip nào stale oan (đo: 200 clip ngẫu nhiên, chỉ 2 ca dư ở kênh độ
       mờ khi biên cắt cách mép đoạn vài mili-giây và lát `enable=` làm tròn về cùng số). Đứng TRƯỚC
       ô đường cong để câu «ô đường cong là ô cuối» ở trên vẫn đúng; nhãn không trùng được ô ấy (ô
       ấy mở bằng tên kênh). */
    /* CỠ CHỮ ĐỘNG (HM-FC-33) — ô CÓ NHÃN `coChu=1`, chỉ cho lớp CHỮ có mốc cỡ. Ô đường cong
       dưới đã mang mốc cỡ từ trước, nhưng bản cũ KHÔNG nung chúng (chữ ra file cỡ tĩnh): một lớp chữ
       lỡ mang mốc cỡ (file dự án sửa tay) mà thiếu ô này thì clip đã render bị báo «không có gì đổi»
       dù argv nay đã khác. Giao diện cũ không đặt được mốc cỡ cho chữ ⇒ không clip nào trong kho đổi
       dấu (đo 200 clip · 400 lớp: 0/200). Đứng trước ô đường cong, nhãn không trùng tên kênh. */
    if (ov.type === 'text' && coMoc(ov.duongCong?.co)) fields.push('coChu=1');
    if (dauCong) {
      const k = khoangCongTrongClip(ov.startTime, w, clipStart);
      const kenhNung = ov.type === 'text' ? KENH_NUNG_CHU : ov.type === 'image' || ov.type === 'video' ? KENH_NUNG_HINH : [];
      if (latKhacLuatCu(ov.duongCong, kenhNung, k.batDau, k.ketThuc)) fields.push('latCong=2');
      fields.push(dauCong);
    }
    ovRecords.push(JSON.stringify(fields));
    lopDaGhi.push({ id: ov.id, type: ov.type, ...w });
  }

  const muRecords: string[] = [];
  for (const track of musicTracks) {
    // Bed MUTE không nung — có mặt/vắng mặt trong digest chính là cách bật/tắt mute làm clip stale.
    if (!attached.music.has(track.id) || track.isMuted) continue;
    const w = addInWindow(track.startTime, track.duration, clipStart, clipDuration);
    if (!w) continue;
    // Chép đúng phép tính của resolveClipAddIns: offset trong FILE = in-point của bed + quãng đã
    // trôi trên timeline; fade chỉ thuộc clip chứa ĐẦU/CUỐI bed. Nhờ đó digest đổi khi và chỉ khi
    // thứ được trộn vào CLIP NÀY đổi — chỉnh fade-out của bed không bắt clip giữa cắt lại oan.
    const placedOffsetSec = Math.max(0, clipStart - track.startTime);
    const trackEnd = track.startTime + track.duration;
    /* «Đọc file từ» đi qua CHÍNH `latNhacTrongClip` mà exporter dùng: dải tách từ clip
       đổi tốc độ đọc file × rate. Cùng sàn giao với `w` ngay trên nên `lat` không null ở đây; ở 1×
       con số trùng từng bit phép cộng cũ ⇒ không clip nào stale oan. */
    const lat = latNhacTrongClip(track, clipStart, clipDuration);
    if (!lat) continue;
    muRecords.push(
      JSON.stringify([
        track.id,
        w.startSec.toFixed(3),
        w.endSec.toFixed(3),
        lat.docTuFile.toFixed(3),
        track.volume,
        placedOffsetSec <= 0.001 ? (track.fadeInSec ?? 0) : 0,
        trackEnd <= clipStart + clipDuration + 0.001 ? (track.fadeOutSec ?? 0) : 0,
        track.sourcePath ?? null,
        /* Đường cong âm lượng (FC-2 mũi B9). Ô thứ 9, chỉ mọc khi kênh CÓ MỐC — dải nhạc chỉ
           dùng núm `volume` tĩnh giữ nguyên chuỗi 8 ô, nên không một clip cũ nào stale.
           Đi NGUYÊN DẢI, không cắt theo clip: cùng hệ quy chiếu với `musicSteps` (xem ở đó).
           12/09 — `dauHieuXuat` thay `digestDuongCong`: dải nhạc có đúng cùng cái lỗ ấy, vì
           `mucAmLuongTai` cũng lấy mốc đè lên `track.volume` khi kênh có mốc. Kéo hai mốc âm
           lượng về cùng một mức MỚI từng là một thay đổi câm. */
        ...(dauHieuXuat(track.duongCong) ? [dauHieuXuat(track.duongCong)] : []),
        /* TỐC ĐỘ CỦA DẢI: ô CÓ NHÃN `toc=`, chỉ mọc khi ≠ 1× — nhạc thường giữ đúng chuỗi cũ.
           Nhãn không trùng được ô đường cong (ô ấy mở bằng tên kênh `amLuong`). */
        ...(laTocDoThuong(track.tocDo) ? [] : [`toc=${digestTocDo(track.tocDo)}`]),
        /* GIỌNG SẠCH (C10): ô CÓ NHÃN `sach=`, chỉ mọc khi exporter THẬT SỰ đọc file sạch (`duongGiongSach`
           — cùng câu hỏi với cửa xuất). Mang PHIÊN BẢN chuỗi, không mang đường: đường là của sân tạm, đổi
           sau mỗi lần mở lại dự án, còn file ra thì không đổi. Dải chưa có ý định / chưa có file ⇒ chuỗi cũ. */
        ...(duongGiongSach(track) ? [`sach=v${track.giongSach?.phienBan ?? 0}`] : []),
      ]),
    );
  }

  // Sort để thứ tự người dựng bấm chuột không bao giờ là lý do re-render (cùng lẽ với sort id cũ).
  /* …TRỪ KHI thứ tự ấy đổi pixel (HM-KT-24): hai lớp cùng chồng ĐÈ NHAU về thời gian thì
     «ai trên ai dưới» là byte của file ra. Phép sort ở trên xoá mất điều đó — kéo đổi thứ tự hai logo
     đè nhau rồi bấm RENDER từng được trả lời «không có gì đổi». Bản ghi thứ tự chồng nối SAU phần đã
     sort, và CHỈ khi có lớp đè nhau: clip không có lớp đè nhau giữ con dấu y như trước. */
  const thuTuChong = banGhiThuTuChong(lopDaGhi);
  const ovDigest = ovRecords.sort().join(',');
  return {
    overlays: thuTuChong ? `${ovDigest},${thuTuChong}` : ovDigest,
    music: muRecords.sort().join(','),
  };
}
