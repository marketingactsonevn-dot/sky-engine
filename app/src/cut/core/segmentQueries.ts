/**
 * NHỮNG CÂU HỎI THUẦN VỀ MỘT CLIP VÀ VỀ CẢ TRACK — không zustand, không React, không engine.
 *
 * Ở đây có hai nửa, và cả hai đều chỉ ĐỌC:
 *   · ĐO MỘT CLIP — nó cắt bao nhiêu giây, được VẼ rộng bao nhiêu, kết thúc ở đâu, hiện chữ gì;
 *   · TÌM CLIP TRÊN TRACK — giây timeline này rơi vào clip nào, clip nào xuất được, clip nào
 *     nhận add-in, thanh master nào chưa cắt, và phép đổi toạ độ timeline ↔ source.
 *
 * VÌ SAO CÓ FILE NÀY (dọn 26/08): cả nhóm hàm này từng nằm trong `store/useStore.ts`, nên bất kỳ
 * ai cần MỘT hàm ba dòng cũng phải import cả cái store — tức kéo theo `zustand`,
 * `thumbnailService`, `engine/web` và `noticeBridge`. Đo được ở
 * `components/Timeline/linkage.ts`: docstring của nó tự khai là «đáng test riêng» trong khi nó
 * phải nạp cả store chỉ để gọi `displayDuration`. Tách ra đây là đúng luật repo «hàm thuần ra
 * file .ts riêng», và cắt luôn cái vòng phụ thuộc ấy.
 *
 * CHUYỂN NGUYÊN VĂN, KHÔNG SỬA MỘT KÝ TỰ THÂN HÀM. Chú thích đi theo mã sang đây — mỗi đoạn dài
 * bên dưới là một sự cố đã trả giá, đừng rút gọn chúng.
 */

import type { VideoSegment } from '../types';
import { doDaiTimelineCuaDoanNguon, giayNguonTheoDuong, giayRaTheoDuong, rateCuaClip, tocDoTaiX } from './tocDo';
import { LUI_KHUNG_CUOI_SEC, giayGiuCuoi, giayGiuDau, tongGiuKhung } from './giuKhung';

// ─────────────────────────────────────────────────────────────────────────────
// ĐO MỘT CLIP
// ─────────────────────────────────────────────────────────────────────────────

/** Below this a clip is not a clip. Keeps trims and splits from producing zero-length cuts. */
export const MIN_SEGMENT_SEC = 0.2;

/**
 * How wide a source bar of unknown length is DRAWN, in seconds.
 *
 * Only ever a drawing width. Nothing may cut, clamp or report a timecode from it — see
 * `isProvisionalSource` for why the store refuses to store a guess as if it were a measurement.
 */
const PROVISIONAL_SOURCE_SEC = 60;

/**
 * Length of a clip ON THE TIMELINE, floored at `MIN_SEGMENT_SEC` so a clip is always drawable.
 * Never changes when the timeline is rearranged. (Tới 13/09 dòng này còn ghi «in the source file» —
 * sai từ FC-1: clip đổi tốc độ dài `đoạn nguồn / rate` trên thước.) Để GIAO add-in, dùng
 * `exactTimelineDuration` ngay dưới — cái sàn vẽ không được lọt vào câu «cái gì ship».
 */
export function segmentDuration(segment: VideoSegment): number {
  // FC-1 (10/09): độ dài TIMELINE = đoạn nguồn / rate — cùng công thức với OpenCut `getTimelineDurationForSourceSpan`.
  // HM-FC-07: + phần giữ khung đầu/cuối (`core/giuKhung.ts`); vắng ⇒ cộng 0, đúng từng bit như cũ.
  return Math.max(MIN_SEGMENT_SEC, (segment.endTime - segment.startTime) / rateCuaClip(segment) + tongGiuKhung(segment));
}

/**
 * EXACT length of a clip ON THE RULER (output seconds) — no floor. The number every add-in ↔ clip
 * INTERSECTION must use: the exporter (`resolveClipAddIns`, «no clip intersects»), the viewer's
 * export window, the two badge counters and the fingerprint (`addInCoverage.ts`).
 *
 * THE BUG IT PREVENTS (measured with the real function + the ffmpeg sidecar): those six places each
 * wrote `endTime − startTime`, i.e. the SOURCE span. A 0.5× clip of 10 s source sits 20 s on the
 * ruler: an adjustment layer at [12, 18] was DROPPED from the file (YAVG 126 = the source; 1×
 * control 171), background music went SILENT from second 10 (−91 dB; control −24 dB), and the
 * viewer treated 10…20 as «not exported». A 2× clip of 10 s source is only 5 s: the NEXT clip's
 * layer was stuffed into it with an `enable` that never fires, and the preview tinted the next clip
 * after it was unticked. As the header of `tocDo.ts` says, nobody multiplies or divides by hand —
 * six copies of one division are six places to forget it.
 *
 * WHY OUTPUT SECONDS: add-ins are placed in ruler seconds, and the window sent to the engine is in
 * the clip's OUTPUT time — `cuaSoGioNguon` (ffmpegArgs.ts) multiplies by `rate` for the video
 * branch, and the audio branch retimes right after `asetpts`, so the `amix` bed already reads
 * output time. Only the clip length was in the wrong unit.
 *
 * DIFFERS FROM `segmentDuration` IN EXACTLY ONE WAY — no 0.2 s floor. A floor would change the
 * window of a 1× clip shorter than the floor ⇒ change its fingerprint ⇒ a false stale. At 1× this
 * returns the source span bit for bit (dividing by 1 is exact), so every 1× clip keeps its
 * fingerprint; a span ≤ 0 (or NaN) returns 0, matching every `> 0` gate.
 *
 * The same pattern outside the add-in family: `doToiFadeHinh` (types.ts), `phuDeLane.ts`,
 * `nguonDuoiPlayhead` (watermark.ts), the `setCurrentTime` cap (useStore.ts), the trim magnet
 * (SegmentCard.tsx), the separated-audio bed length (useStore.ts). See
 * `docs/WS-FAST-CUT-TIMELINE.md` §3.3.
 */
export function exactTimelineDuration(segment: Pick<VideoSegment, 'startTime' | 'endTime' | 'tocDo' | 'giuKhung'>): number {
  /* HM-FC-07: file ra dài thêm đúng phần giữ khung (`tpad` trong `planAddIns`), nên mọi phép giao
     add-in, fade, chuyển cảnh, con dấu đo trên cả phần giữ. Vắng ⇒ `+ 0`, trùng từng bit số cũ. */
  return doDaiFootageTrenThuoc(segment) + tongGiuKhung(segment);
}

/**
 * BỀ DÀI PHẦN FOOTAGE CHẠY trên thước — đoạn nguồn / rate, KHÔNG gồm phần giữ khung (HM-FC-07).
 *
 * Là độ dài của TIẾNG GỐC (phần giữ im tiếng): dải tiếng tách ra (`tachAmThanh`), phong bì fade tiếng
 * khi xem thử, `sourceAudioSteps` phía engine. Clip không giữ khung: bằng `exactTimelineDuration` từng bit.
 */
export function doDaiFootageTrenThuoc(segment: Pick<VideoSegment, 'startTime' | 'endTime' | 'tocDo'>): number {
  return doDaiTimelineCuaDoanNguon(segment.endTime - segment.startTime, rateCuaClip(segment));
}

/**
 * PHẦN GIỮ KHUNG của một clip tại giây thước `t` (HM-FC-07) — `null` khi `t` không nằm trong phần
 * giữ nào (kể cả khi `t` ngoài clip, hay clip không giữ khung). `nguon` là giây NGUỒN của khung đang đứng:
 * đầu = `startTime`; cuối = `endTime − LUI_KHUNG_CUOI_SEC` (khung cuối CỦA clip — xem hằng ấy).
 * Máy phát, bản đồ nguồn (`giayNguonTaiThuoc`, `timeMap.ts`) và các guard cắt/tỉa cùng hỏi hàm này.
 */
export interface VungGiu {
  phan: 'dau' | 'cuoi';
  /** Giây thước bắt đầu / kết thúc phần giữ. */
  tu: number;
  den: number;
  nguon: number;
}

export function vungGiuTai(
  segment: Pick<VideoSegment, 'timelineStart' | 'startTime' | 'endTime' | 'tocDo' | 'giuKhung'>,
  t: number,
): VungGiu | null {
  if (!segment.giuKhung) return null;
  const dau = giayGiuDau(segment);
  const cuoi = giayGiuCuoi(segment);
  if (dau === 0 && cuoi === 0) return null;
  const vaoFootage = segment.timelineStart + dau;
  if (dau > 0 && t >= segment.timelineStart && t < vaoFootage) {
    return { phan: 'dau', tu: segment.timelineStart, den: vaoFootage, nguon: segment.startTime };
  }
  const hetFootage = vaoFootage + doDaiFootageTrenThuoc(segment);
  if (cuoi > 0 && t >= hetFootage && t < hetFootage + cuoi) {
    return {
      phan: 'cuoi',
      tu: hetFootage,
      den: hetFootage + cuoi,
      nguon: Math.max(segment.startTime, segment.endTime - LUI_KHUNG_CUOI_SEC),
    };
  }
  return null;
}


/**
 * ĐỘ DÀI ĐOẠN NGUỒN — giây NGUỒN, KHÔNG chia tốc độ (HM-KT-13).
 *
 * Tồn tại để phép trừ `endTime − startTime` có một cái TÊN nói ra ý định. Grep 24/09 đếm được 31
 * phép trừ thô rải ở 20 file `app/src/cut`; một nửa đã tự chia tốc độ (đúng, nhưng là bản chép thứ
 * n của `exactTimelineDuration`), nửa kia thật sự muốn giây NGUỒN — mà nhìn dòng mã không phân biệt
 * được hai loại, nên sáu chỗ quên chia (khối G, 13/09) và sáu chỗ nữa sống sót qua hai đợt.
 *
 * Dùng khi con số sống TRONG HỆ GIỜ NGUỒN: cue phụ đề (hợp đồng giờ nguồn), cửa sổ sóng âm và
 * thumbnail (đọc footage), mẩu nghe thử, vị trí khung mẫu, phép kiểm «đoạn cắt có hợp lệ không» của
 * bộ dựng kế hoạch. Cần bề dài TRÊN THƯỚC thì `exactTimelineDuration` (giao add-in, fade, chuyển
 * cảnh) hoặc `segmentDuration` (vẽ). Gate `check:cut:luat` đếm phép trừ thô ngoài file này, trần chỉ hạ.
 */
export function doDaiDoanNguon(segment: Pick<VideoSegment, 'startTime' | 'endTime'>): number {
  return segment.endTime - segment.startTime;
}

/**
 * GIÂY NGUỒN tại giây thước `timelineSec`, trên MỘT clip ĐÃ BIẾT (HM-KT-13).
 *
 * Không đi TÌM clip: người gọi đã cầm clip (nhát cắt, phím Q/W, bản đồ nguồn của khung xem). Mọi phép
 * đổi giây thước → giây nguồn đi qua đây — bản chép tay từng QUÊN nhân `rate`: Q/W trên clip 2× cắt
 * lệch 2 s nguồn, 0,5× lệch 4 s (`check:cut:luat` mục G3).
 * Không kẹp vào biên clip — người gọi tự lo giây có nằm trong clip không.
 */
export function giayNguonTaiThuoc(
  segment: Pick<VideoSegment, 'startTime' | 'endTime' | 'timelineStart' | 'tocDo' | 'giuKhung'>,
  timelineSec: number,
): number {
  /* HM-FC-08: clip có ĐƯỜNG tốc độ — giây nguồn là diện tích dưới đường (`giayNguonTheoDuong`), không phải
     tích với một hằng. Nhánh riêng, đứng TRƯỚC: clip không ramp đi đúng các dòng cũ bên dưới từng bit. */
  if (segment.tocDo?.duong) {
    const vung = segment.giuKhung ? vungGiuTai(segment, timelineSec) : null;
    if (vung) return vung.nguon;
    return segment.startTime + giayNguonTheoDuong(segment.tocDo.duong, segment.endTime - segment.startTime, timelineSec - segment.timelineStart - giayGiuDau(segment));
  }
  if (!segment.giuKhung) return segment.startTime + (timelineSec - segment.timelineStart) * rateCuaClip(segment);
  const dau = giayGiuDau(segment);
  if (dau === 0 && giayGiuCuoi(segment) === 0) {
    return segment.startTime + (timelineSec - segment.timelineStart) * rateCuaClip(segment);
  }
  /* HM-FC-07: trong phần giữ khung, giây nguồn ĐỨNG ở khung biên (khung xem vẽ đúng khung `tpad` nhân
     bản); ngoài phần giữ, footage bắt đầu muộn `dau` giây trên thước. Ngoài clip: ngoại suy như cũ. */
  const vung = vungGiuTai(segment, timelineSec);
  if (vung) return vung.nguon;
  return segment.startTime + (timelineSec - segment.timelineStart - dau) * rateCuaClip(segment);
}

/**
 * Chiều ngược của `giayNguonTaiThuoc`: giây nguồn `sourceSec` của clip nằm ở giây thước nào — trên phần
 * FOOTAGE (khung đầu ⇒ ngay sau phần giữ đầu). Cần biết «thước đang đứng trong phần giữ» thì hỏi
 * `vungGiuTai`; `publishTimelineTarget` (store/timeMap.ts) làm vậy để khung đứng không kéo thước ra ngoài.
 */
export function giayThuocTaiNguon(
  segment: Pick<VideoSegment, 'startTime' | 'endTime' | 'timelineStart' | 'tocDo' | 'giuKhung'>,
  sourceSec: number,
): number {
  // HM-FC-08: chiều ngược của đường (nhánh riêng — clip không ramp đi đúng dòng cũ).
  if (segment.tocDo?.duong) {
    return segment.timelineStart + giayGiuDau(segment) + giayRaTheoDuong(segment.tocDo.duong, segment.endTime - segment.startTime, sourceSec - segment.startTime);
  }
  return segment.timelineStart + giayGiuDau(segment) + (sourceSec - segment.startTime) / rateCuaClip(segment);
}

/**
 * NẤC TỐC ĐỘ PHÁT của khung xem (HM-FC-08) — mỗi nấc 1/6 quãng tám (~12 %). Khung xem đổi `playbackRate` của thẻ
 * <video> theo đường, nhưng mỗi lần gán là một lần WKWebView đồng bộ lại đường phát; lượng tử hoá giữ số lần
 * gán trên một đường Hero ở ~24 thay vì mỗi khung. Thước vẫn ĐÚNG từng khung (đọc đồng hồ thẻ qua
 * `giayThuocTaiNguon`), nấc chỉ làm thước nhanh/chậm ±6 % trong một nấc.
 */
const NAC_TOC_DO_PHAT = 6;

/**
 * VÒNG KÍN TỐC ĐỘ RAMP (đề xuất 26/09). Mỗi cú gán `playbackRate` VẮT QUA 2× làm đồng hồ thẻ hụt ~100 ms (8 lượt bản
 * cài: trung vị 95 ms đi lên, 104 ms đi xuống; nấc thường 3 ms) và thước — vốn đọc đồng hồ thẻ — không bao giờ lấy lại:
 * ramp chạy 0,87–0,90× giờ thật, nhạc/bed (chạy giờ thật) trước hình ~0,1 s mỗi cú vắt. Thẻ trễ giờ thật `tre` giây
 * thước ⇒ nấc tính trên v·(1 + kẹp(tre / BU_TAU_SEC, ±BU_TRAN)): đuổi một cú vắt trong ~0,5–0,8 s, nhích tối đa một nấc.
 * Quỹ đạo nguồn vẫn là của đường (không bỏ vùng, không seek, không đồng hồ giả) — chỉ thời điểm đổi nấc dịch.
 */
const BU_TAU_SEC = 0.5;
const BU_TRAN = 0.12;
/** Nấc nhỏ nhất > 2× trên lưới 1/6 quãng tám. */
const NAC_TREN_2 = 2 * 2 ** (1 / NAC_TOC_DO_PHAT);

/**
 * Tốc độ THẺ PHÁT của clip tại giây thước `t` — cái khung xem gán vào `playbackRate`. Không ramp ⇒ ĐÚNG
 * `rateCuaClip(segment)` (clip tốc độ hằng không đổi một phép gán nào). Có đường ⇒ tốc độ của đường tại vị trí
 * ấy, lượng tử theo `NAC_TOC_DO_PHAT`; trong phần giữ khung ⇒ tốc độ ở biên (thẻ đang dừng — số này chỉ để sẵn).
 * `tre` (giây thước thẻ đang TRỄ giờ thật, âm = sớm; vắng/0 ⇒ đúng số cũ từng bit) — xem `BU_TAU_SEC`. Phần bù KHÔNG
 * bao giờ tự tạo một cú vắt 2×: nấc bù ở cùng phía 2× với nấc của đường.
 */
export function tocDoPhatTai(
  segment: Pick<VideoSegment, 'startTime' | 'endTime' | 'timelineStart' | 'tocDo' | 'giuKhung'>,
  t: number,
  tre = 0,
): number {
  const duong = segment.tocDo?.duong;
  if (!duong) return rateCuaClip(segment);
  const L = doDaiFootageTrenThuoc(segment);
  const x = L > 0 ? (t - segment.timelineStart - giayGiuDau(segment)) / L : 0;
  const v = tocDoTaiX(duong, x);
  const nac = (u: number) => Math.min(4, Math.max(0.25, 2 ** (Math.round(Math.log2(u) * NAC_TOC_DO_PHAT) / NAC_TOC_DO_PHAT)));
  const q0 = nac(v);
  if (!tre) return q0;
  const q = nac(v * (1 + Math.max(-BU_TRAN, Math.min(BU_TRAN, tre / BU_TAU_SEC))));
  return q0 <= 2 ? Math.min(q, 2) : Math.max(q, NAC_TREN_2);
}

/**
 * `tocDoPhatTai` + TRỄ khi RỜI nấc đang phát `dang` vì phần bù (rà soát cuối 3.2): đoạn bằng lệch lưới 1/6 quãng tám (preset
 * Bullet 3×, đoạn 1,5×) nằm sát ranh hai nấc ⇒ `tre` dao động dưới 1 ms quanh ranh là lật nấc mỗi lần thước đăng (mô phỏng
 * 66 ms/đăng: đoạn 1,5× 8 → 54 cú gán, Bullet 14 → 24). Chỉ rời `dang` khi `tre` đã qua ranh thêm 20 ms. Cú vắt 2× không bị
 * hoãn: nấc bù luôn cùng phía 2× với nấc của đường.
 */
export function tocDoPhatGiu(
  segment: Pick<VideoSegment, 'startTime' | 'endTime' | 'timelineStart' | 'tocDo' | 'giuKhung'>,
  t: number,
  tre: number,
  dang: number,
): number {
  const q = tocDoPhatTai(segment, t, tre);
  if (!tre || q === dang) return q;
  return tocDoPhatTai(segment, t, tre + (q > dang ? -0.02 : 0.02)) === dang ? dang : q;
}

/** Tốc độ ở ĐẦU / ĐUÔI footage của clip — `rateCuaClip` khi không ramp (thẻ đỗ sẵn cho clip kế, cửa sổ lật mối nối). */
export function tocDoDauClip(segment: Pick<VideoSegment, 'tocDo'>): number {
  return segment.tocDo?.duong ? segment.tocDo.duong[0].v : rateCuaClip(segment);
}
export function tocDoDuoiClip(segment: Pick<VideoSegment, 'tocDo'>): number {
  const d = segment.tocDo?.duong;
  return d ? d[d.length - 1].v : rateCuaClip(segment);
}

/**
 * True while the master is on the track but its real length is not known yet.
 *
 * THE CONVENTION, because `VideoSegment` has no field for it: on a segment with `isSource: true`,
 * `endTime === 0` means "duration not measured yet". Zero rather than a plausible placeholder,
 * because everything downstream that reads a timecode — the ruler, the clamp in the `kep-nguon` rule
 * of `core/luatCapNhat.ts`, the exporter — has to be able to tell a measurement from a guess. Writing
 * a guess into the same field a measurement lives in is precisely how the prototype produced 31
 * correctly named files of the wrong footage.
 *
 * A real clip can never be provisional: `isSource` bars are not exported, and the moment a log is
 * imported the bar is gone.
 */
export function isProvisionalSource(segment: VideoSegment): boolean {
  return segment.isSource === true && !(segment.endTime > segment.startTime);
}

/**
 * The product to SHOW for a clip, or '' when it has none.
 *
 * The operator asked every clip to carry its product, "when it has one" — and in their log a clip
 * with no product does not leave column D empty, it writes a dash. So `segment.product` is very
 * often the literal string "-", and printing it put a lone dash under thirty-one clip names on the
 * timeline and down the whole sidebar list: a mark that looks like information and carries none.
 *
 * NORMALISED FOR DISPLAY ONLY, AND DELIBERATELY NOT IN THE PARSER. `product` is part of the export
 * manifest that the downstream server consumes (`mediaExportService.ts`), and rewriting a column of
 * the log on its way in would change that payload for a cosmetic reason. The log still says exactly
 * what it says; this is only what the screen draws.
 *
 * One function rather than the same test written at each call site, because there are two of them —
 * the timeline card and the sidebar list — and they must never disagree about what "has a product"
 * means.
 */
export function displayProduct(segment: VideoSegment): string {
  const raw = segment.product?.trim() ?? '';
  // A lone dash of any kind is the log's way of writing "nothing", not a product name.
  return raw === '-' || raw === '–' || raw === '—' ? '' : raw;
}

/**
 * How long a clip should be DRAWN, which is not always how much footage it cuts.
 *
 * Identical to `segmentDuration` for every real clip. It differs only for a source bar whose probe
 * has not come back: that one is drawn as a fixed provisional block, so opening a video always puts
 * something visible on the track instead of the 0.2 s sliver a zero-length bar would otherwise be.
 * Never compute a cut from this.
 */
export function displayDuration(segment: VideoSegment): number {
  return isProvisionalSource(segment) ? PROVISIONAL_SOURCE_SEC : segmentDuration(segment);
}

/** Where a clip ends on the edit timeline. */
export function timelineEnd(segment: VideoSegment): number {
  return segment.timelineStart + segmentDuration(segment);
}

/**
 * VÙNG CẮT ĐƯỢC của một clip trên thước (ca biên của `WS-FAST-CUT-TIMELINE.md` §2.2, 26/09): nhát tách / Q·W phải để lại hai nửa ≥ `MIN_SEGMENT_SEC`
 * ở CẢ giây thước lẫn giây NGUỒN — sàn nguồn là sàn của tay nắm, bộ nhập số và luật `kep-nguon`. Chỉ đo thước thì clip
 * 0,25× cắt ở thước 0,3 s ra nửa 0,075 s nguồn, và Q sát đuôi bị `kep-nguon` nới ngược về 0,2 s (cắt lệch chỗ).
 * Một hàm cho store lẫn lưỡi dao (`bladeCutRange`); clip 1× cho đúng hai mốc cũ.
 */
export function vungCatDuoc(segment: VideoSegment): { min: number; max: number } {
  return {
    min: Math.max(segment.timelineStart + MIN_SEGMENT_SEC, giayThuocTaiNguon(segment, segment.startTime + MIN_SEGMENT_SEC)),
    max: Math.min(timelineEnd(segment) - MIN_SEGMENT_SEC, giayThuocTaiNguon(segment, segment.endTime - MIN_SEGMENT_SEC)),
  };
}

/** `timelineSec` nằm TRONG vùng cắt được (hai mép loại trừ — cùng phép so của các guard cũ). */
export function catDuocTai(segment: VideoSegment, timelineSec: number): boolean {
  const v = vungCatDuoc(segment);
  return timelineSec > v.min && timelineSec < v.max;
}

/**
 * Dung sai của phép «chạy quá đuôi nguồn», tính bằng giây. Dưới một khung hình, nên một cú trim
 * dừng đúng mép nguồn không bị kêu oan vì sai số dấu phẩy động.
 *
 * Con số 0,05 vốn là `OVERRUN_EPSILON_SEC` sống trong `CutWorkspace.tsx`. Mũi FC-SIDEBAR (29/08)
 * dời nó xuống đây vì cột phải nay là HAI panel rời (tóm tắt dự án và thuộc tính clip) cùng hỏi
 * một câu — và hai bản sao của một dung sai là hai chỗ để lệch nhau.
 */
export const OVERRUN_EPSILON_SEC = 0.05;

/**
 * Clip này có đòi footage mà nguồn không có không.
 *
 * `videoDuration <= 0` nghĩa là CHƯA BIẾT độ dài nguồn (chưa probe được), và «chưa biết» không
 * phải «đã sai» — trả false, để không dán cờ đỏ lên cả 34 clip chỉ vì ffprobe im lặng.
 */
export function chayQuaDuoiNguon(segment: VideoSegment, videoDuration: number): boolean {
  return videoDuration > 0 && segment.endTime > videoDuration + OVERRUN_EPSILON_SEC;
}

// ─────────────────────────────────────────────────────────────────────────────
// TÌM CLIP TRÊN TRACK
// ─────────────────────────────────────────────────────────────────────────────

/** The clip drawn under a given timeline position, if any. */
export function segmentAtTimeline(
  segments: VideoSegment[],
  timelineSec: number,
): VideoSegment | undefined {
  return segments.find((s) => timelineSec >= s.timelineStart && timelineSec < timelineEnd(s));
}

/**
 * The clip under a timeline position that will actually be WRITTEN.
 *
 * Deliberately not `segmentAtTimeline`: a section header spans every row inside it and the source
 * bar spans the whole file, so either would win the lookup — and neither is ever exported. An add-in
 * attached to one of those is an add-in that silently never reaches a clip, which is the same class
 * of lie as a control nothing downstream reads. Measured with `displayDuration` so a bar whose probe
 * has not landed is hit where it is drawn.
 *
 * Lives here rather than in a component file so the lane's drop handler and its orphan badge cannot
 * drift into two different answers about which clip an overlay belongs to.
 */
export function exportableSegmentAt(
  segments: VideoSegment[],
  timelineSec: number,
): VideoSegment | undefined {
  return segments.find(
    (s) =>
      !s.isGroup &&
      !s.isSource &&
      timelineSec >= s.timelineStart &&
      timelineSec < s.timelineStart + displayDuration(s),
  );
}

/**
 * Clip mà lớp xem thử PHẢI hỏi về thuộc tính-theo-clip (mặt nạ…) tại một mốc: clip SẼ ĐƯỢC GHI trước,
 * rồi mới tới thanh bất kỳ (17/09). Tiêu đề nhóm gộp và thanh nguồn phủ lên mọi clip bên
 * trong chúng và đứng TRƯỚC trong mảng, nên `segmentAtTimeline` trả chúng — chúng không mang `matNa`, và
 * clip có mặt nạ bên dưới xem thử không có mặt nạ trong khi file xuất có.
 */
export function clipXemThuAt(segments: VideoSegment[], timelineSec: number): VideoSegment | undefined {
  return exportableSegmentAt(segments, timelineSec) ?? segmentAtTimeline(segments, timelineSec);
}

/**
 * Clip nhận add-in vừa thêm tại playhead (FC-03, 22/08): clip xuất được dưới playhead; không có
 * thì THANH MASTER dưới playhead. Trạng thái mặc định ngay sau khi nạp video là playhead đứng trên
 * master — bản cũ chỉ nhìn clip xuất được nên overlay thêm lúc ấy mồ côi, toast nói dối «over a
 * gap» trong khi có video dưới playhead, và sau khi SPLIT master thành clip overlay VẪN mồ côi ⇒
 * render không có chữ. Gắn vào master thì `splitInto`/`masterBecomesClip` (spread `...target`)
 * cho các mảnh THỪA KẾ overlayIds/musicIds, và luật nung-theo-giao của addInCoverage lo phần còn
 * lại. `kind` để caller nói đúng câu: master chưa cắt thì chưa có file nào để nung.
 */
export function addInHostAt(
  segments: VideoSegment[],
  timelineSec: number,
): { segment: VideoSegment; kind: 'clip' | 'master' } | null {
  const clip = exportableSegmentAt(segments, timelineSec);
  if (clip) return { segment: clip, kind: 'clip' };
  const master = segments.find(
    (s) =>
      s.isSource &&
      !s.isGroup &&
      timelineSec >= s.timelineStart &&
      timelineSec < s.timelineStart + displayDuration(s),
  );
  return master ? { segment: master, kind: 'master' } : null;
}

/**
 * Thanh master CHƯA CẮT và đã đo (FC-10, 22/08): những video nạp vào mà RENDER sẽ âm thầm bỏ qua —
 * `exportable` lọc isSource nên người nạp 3 file máy quay trọn vẹn rồi bấm RENDER chỉ nhận clip
 * từ phần đã cắt, không một lời. Thanh provisional (chưa probe) không tính: chưa có gì để «dùng
 * trọn». Hàm thuần cho callout của hộp render và gate.
 */
export function uncutMasterBars(segments: readonly VideoSegment[]): VideoSegment[] {
  return segments.filter((s) => s.isSource && !s.isGroup && !isProvisionalSource(s));
}
