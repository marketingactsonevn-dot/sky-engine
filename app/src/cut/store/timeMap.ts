/**
 * MAP TIMELINE ↔ SOURCE CÓ MẮT NHÌN NGUỒN (Mũi A, 21/08) — hàm THUẦN, file riêng theo luật.
 *
 * VÌ SAO TỒN TẠI: một bản đồ MÙ sourceId (đã gỡ) sinh ra VÒNG KÉO NGƯỢC khi có nhiều nguồn
 * (`check:cut:player`, scripts/cut/verify-player-map.ts): track có thanh A [0,60)
 * tại timeline [0,60) và thanh B [0,90) tại timeline [60,150); click playhead 110 (giữa clip B)
 * ⇒ map mù ra source-time 50, `<video>` (đang chứa FILE A) seek 50, `seeked` publish ngược qua
 * map mù: 50 nằm trong cửa sổ source của thanh A ⇒ setCurrentTime(50) — playhead bị GIẬT từ 110
 * về 50, người dựng bị khoá trong nguồn 1, «source 2 không cut được».
 *
 * LUẬT CHUNG của cả bốn hàm: một toạ độ source-time chỉ có nghĩa KÈM THEO nguồn của nó. Chiều
 * xuôi (timeline → source) phải trả kèm nguồn của clip dưới playhead; chiều ngược (element →
 * timeline) chỉ được phép đi qua segment CỦA NGUỒN ĐANG PREVIEW — element của file A không có
 * quyền phát biểu về vị trí trên vùng clip file B.
 *
 * Khoá nguồn (`sourceKey`): '' = nguồn chính — cùng quy ước `sourceKeyOf` (sources.ts), vì
 * segment cũ không mang sourceId và segment từ file dự án v2 có thể mang ĐÚNG id nguồn chính;
 * hai cách viết ấy là MỘT nguồn và không được so lệch nhau.
 */

import type { VideoSegment } from '../types';
import { sourceKeyOf } from './sources';
import { giayNguonTaiThuoc, giayThuocTaiNguon, isProvisionalSource, segmentAtTimeline, timelineEnd, vungGiuTai } from '../core/segmentQueries';

/** Nửa khung ở 30fps — đủ nhỏ để không nuốt một cú seek thật, đủ lớn để tha lỗi làm tròn float. */
const EPS_SEC = 1e-3;
/**
 * Dung sai «thẻ đang ở đúng khung đứng» của phần giữ khung (HM-FC-07): nửa khung ở 60 fps. `seeked` trả
 * đúng số đã xin (vị trí phát chính thức), nên 8 ms là dư; đủ nhỏ để một khung footage KẾ không lọt vào.
 */
const GIU_DUNG_SAI_SEC = 0.008;

/** Clip dưới playhead + toạ độ trong file nguồn CỦA CHÍNH CLIP ẤY. `null` = khe trống. */
export interface TimelineHit {
  segment: VideoSegment;
  /** '' = nguồn chính; ngược lại là sourceId thật. */
  sourceKey: string;
  /** Vị trí tương ứng TRONG FILE của nguồn ấy — không phải file đang preview. */
  sourceTime: number;
}

/** Khoá nguồn của preview hiện tại, cùng chuẩn hoá '' -nguồn-chính với segment. */
export function previewKeyOf(previewSourceId: string | null, mainId: string | null): string {
  if (!previewSourceId || previewSourceId === mainId) return '';
  return previewSourceId;
}

/** Playhead đang đứng trên clip nào, của nguồn nào, tại giây bao nhiêu TRONG file nguồn ấy. */
export function locateTimeline(
  segments: readonly VideoSegment[],
  timelineSec: number,
  mainId: string | null,
): TimelineHit | null {
  const segment = segmentAtTimeline(segments as VideoSegment[], timelineSec);
  if (!segment) return null;
  return {
    segment,
    sourceKey: sourceKeyOf(segment, mainId),
    // FC-1: giây nguồn = start + giây-trong-clip × rate (một ánh xạ chung với segmentQueries).
    sourceTime: giayNguonTaiThuoc(segment, timelineSec),
  };
}

/**
 * `<video>` cần seek tới đâu cho một vị trí playhead — `null` nghĩa là ĐỨNG YÊN.
 *
 * Ba nhánh, đúng ba hành vi đích của Mũi A:
 *   · playhead trên clip CỦA nguồn đang preview ⇒ source-time trong clip đó (y hệt map cũ);
 *   · playhead trên clip nguồn KHÁC ⇒ null — KHÔNG seek element hiện tại vào toạ độ của file
 *     khác (nó sẽ kẹp theo duration file mình và publish ngược — chính vòng kéo ngược); effect
 *     đổi preview sẽ thay src rồi lượt sau nhánh 1 seek đúng;
 *   · khe trống ⇒ nguồn chính giữ identity như hành vi cũ (một nguồn thì mọi phép y nguyên),
 *     nguồn phụ đứng yên — timeline tuyệt đối không phải toạ độ trong file phụ.
 */
export function previewSeekTarget(
  segments: readonly VideoSegment[],
  timelineSec: number,
  previewKey: string,
  mainId: string | null,
): number | null {
  const hit = locateTimeline(segments, timelineSec, mainId);
  if (hit) return hit.sourceKey === previewKey ? hit.sourceTime : null;
  return previewKey === '' ? timelineSec : null;
}

/**
 * Element đang ở `sourceSec` (trong file của nguồn `previewKey`) thì playhead nằm đâu trên
 * timeline — `null` nghĩa là CẤM publish: vị trí ấy không thuộc segment nào của nguồn đang
 * preview, và kéo playhead theo nó là kéo về footage của file khác (gốc bệnh 21/08).
 *
 * Lọc theo nguồn TRƯỚC khi so cửa sổ source. Dự án MỘT nguồn: mọi segment cùng khoá ''.
 *
 * `dangOTimelineSec` — GỠ MẬP MỜ BẰNG CHỖ THƯỚC ĐANG ĐỨNG (F19-02, review 18/09).
 * Một giây NGUỒN có thể thuộc NHIỀU clip: xếp lại rồi cắt lẹm là ra hai clip trùng vùng file
 * (A[0,10)@0 và A[8,18)@10 ⇒ giây 8,033 nằm trong cả hai). Không có gợi ý thì hàm này trả clip
 * ĐẦU TIÊN trong mảng — một thứ tự không mang nghĩa gì, nên nó trả lời sai đúng một nửa số ca.
 * Hậu quả đo được: sau cú nhảy cùng nguồn (seek thẻ về giây 8 = đầu clip sau) khung kế map ngược
 * về clip TRƯỚC ⇒ thước lùi 2 giây ⇒ phát tới mốc, lại nhảy, lại lùi — VÒNG PHÁT LẠI vĩnh viễn,
 * và bed nhạc thấy bước lùi 2 giây mỗi vòng nên pause/seek mỗi vòng.
 * Có gợi ý thì clip ĐANG GIỮ THƯỚC được hỏi trước: nó là clip người xem đang xem, nên nếu giây
 * nguồn ấy nằm trong cửa sổ của nó thì câu trả lời đúng là của nó. Rơi ra ngoài (thẻ đã trôi qua
 * đuôi clip) thì về đúng đường cũ — nhánh TRÔI liền mạch 25/08 không đổi một ly.
 * Bố cục KHÔNG trùng vùng (mọi dự án cắt thường): hai đường cho CÙNG một kết quả.
 */
export function publishTimelineTarget(
  segments: readonly VideoSegment[],
  sourceSec: number,
  previewKey: string,
  mainId: string | null,
  dangOTimelineSec?: number | null,
): number | null {
  if (dangOTimelineSec !== undefined && dangOTimelineSec !== null) {
    const dang = locateTimeline(segments, dangOTimelineSec, mainId);
    /* GIỮ KHUNG (HM-FC-07): thước đứng trong phần giữ và thẻ đang ở ĐÚNG khung đứng ⇒ thước ở yên. Không
       có cửa này thì cú seek tới khung đứng (bấm/kéo REC vào phần giữ) trả `seeked`, và giây nguồn ấy map
       về mép FOOTAGE — REC bị giật ra khỏi phần giữ ngay khi vừa thả. */
    if (dang && dang.sourceKey === previewKey) {
      const giu = vungGiuTai(dang.segment, dangOTimelineSec);
      if (giu && Math.abs(sourceSec - giu.nguon) <= GIU_DUNG_SAI_SEC) return dangOTimelineSec;
    }
    if (
      dang &&
      dang.sourceKey === previewKey &&
      sourceSec >= dang.segment.startTime &&
      sourceSec < dang.segment.endTime
    ) {
      return giayThuocTaiNguon(dang.segment, sourceSec);
    }
  }
  const segment = segments.find(
    (s) =>
      sourceKeyOf(s, mainId) === previewKey && sourceSec >= s.startTime && sourceSec < s.endTime,
  );
  return segment ? giayThuocTaiNguon(segment, sourceSec) : null;
}

/**
 * Đang PHÁT mà element trôi ra ngoài mọi clip của nguồn đang preview: phát tiếp ở đâu?
 *
 * Trả `timelineStart` của clip kế tiếp trên timeline (có thể thuộc nguồn khác — người gọi đặt
 * playhead vào đó và effect đổi preview tự lo cú swap src, chấp nhận khựng ngắn), hoặc `null`
 * khi chưa được nhảy:
 *   · playhead vẫn trong một clip của nguồn preview mà element CHƯA chạy hết clip ấy ⇒ element
 *     chỉ đang trễ một cú seek — nhảy lúc này là cướp cò;
 *   · playhead trên clip nguồn khác ⇒ đang giữa cú đổi preview, để yên cho nó xong;
 *   · phía trước không còn clip phát được ⇒ hết đường, đứng yên (không nhảy vào thanh
 *     provisional: nguồn chưa probe thì chưa có gì để phát, nhảy vào là preview treo «đang mở»).
 */
export type AutoAdvanceDecision =
  | { kind: 'wait' }
  | { kind: 'jump'; timelineStart: number }
  | { kind: 'done'; timelineEnd: number };

/**
 * Bản quyết định đầy đủ cho playback thường. `null` trước đây vừa có nghĩa "đợi đổi nguồn",
 * vừa có nghĩa "đã hết timeline", khiến clip cuối hết hình nhưng cờ play vẫn bật và audio bed
 * tiếp tục chạy. Union này buộc người gọi xử lý riêng ba trạng thái đó.
 *
 * ═══ `elementSourceSec === null` = «KHÔNG CÓ ĐỒNG HỒ ĐÁNG TIN» ⇒ `wait` (FC-01 vòng 4, 06/09) ══
 * Đây KHÔNG phải một tham số tiện tay: nó là chỗ vá của lỗi «phát hết source đầu thì đứng, nút
 * vẫn sáng như đang phát».
 *
 * ĐO ĐƯỢC (`scripts/cut/_repro-phat.ts` — `VideoPlayer` thật + store thật + đồng hồ media thật,
 * ba nguồn 3 s / 2,5 s / 2 s + một dải nhạc 20 s; và lại một lần nữa trong WKWebView qua
 * `npm run check:cut:phat:app`):
 * ở mối nối B→C, `handleEnded` của element B đặt playhead vào 5,5 (đầu clip C) và effect đổi
 * preview ghi `previewSourceId = C` NGAY trong cùng lượt effect — nhưng thẻ `<video>` chỉ đổi ở
 * lượt render KẾ. Giữa hai mốc ấy, effect play (chạy 15 lần/giây theo `currentTime`) hỏi hàm này
 * bằng một CẶP KHÔNG CÙNG NGUỒN: `playheadSec` 5,5 + `previewKey` C (mới) + `elementSourceSec`
 * 2,5 (đồng hồ của element B, đã hết file). Cửa thứ hai dưới đây đọc 2,5 ≥ `C.endTime` = 2 ⇒
 * «clip C phát xong rồi» ⇒ không còn clip nào sau C ⇒ `done` tại 7,5 — TRONG KHI clip C chưa
 * chiếu một khung nào. Người dựng thấy: hình đứng ở mối nối, `isPlaying` vẫn bật (máy đuôi nhận
 * tiếp vì dải nhạc dài hơn), và nhạc chạy tiếp một mình.
 *
 * Cùng lớp lỗi đã được `renderPreviewPublishGate` chặn ở chế độ XEM NHƯ FILE RA («publish của
 * element CŨ… nghe theo nó là cướp bước»); đường phát THƯỜNG thì chưa có cửa nào. Vì luật ấy là
 * luật của phép quyết định chứ không của một call site, nó nằm ở đây: người gọi trả `null` khi
 * element đang gắn KHÔNG phải element của nguồn đang preview, và không quyết định gì cả.
 *
 * ═══ `elementHetFile` = «THẺ ĐÃ HẾT PHIM» ⇒ CỬA «CHỈ ĐANG TRỄ MỘT CÚ SEEK» KHÔNG ÁP ═════════
 * (09/09 — bệnh FC-01 TÁI PHÁT, Boss: «play hết đoạn 1 source thì không chạy tiếp, nút pause vẫn
 * chưa dừng; click vào vị trí source kế thì nó play tiếp».)
 *
 * Cửa thứ hai dưới đây — `elementSourceSec < hit.segment.endTime` ⇒ `wait` — là một LỜI TIÊN
 * ĐOÁN: «element chưa tới đuôi clip, nó sẽ tới, đừng cướp cò». Lời ấy đúng ở giữa file. Ở đuôi
 * file nó SAI, và sai theo kiểu không bao giờ tự gỡ:
 *
 *   `clip.endTime` lấy từ `probe.durationSec`, mà `probe.durationSec` = `format.duration` của
 *   ffprobe (`parseProbeOutput` ở engine/ffmpegArgs.ts) — độ dài LUỒNG DÀI NHẤT trong file. `<video>.duration`
 *   của WebKit là độ dài PHIM. Với file quay thật hai số ấy lệch nhau rất thường (tiếng sống lâu
 *   hơn hình, đệm mồi của AAC, edit list). ĐO ĐƯỢC trong WKWebView 09/09 bằng
 *   `check:cut:phat:app`: một file khai `format.duration` 5,000 s mà thẻ chỉ tới 4,977 s — lệch
 *   23 ms. Thẻ chạy hết phim, bắn `ended`, và phép so đọc 4,977 < 5,000 ⇒ `wait`. Không ai hỏi
 *   lại: `currentTime` không nhích nên effect play không chạy lại, `slots.active` không đổi nên
 *   cũng không. Thước ĐỨNG ở mép nguồn, `isPlaying` treo BẬT — đúng nguyên văn lời Boss. Đo được
 *   34 giây đứng im, và nó chỉ dừng vì bàn đo hết hạn.
 *
 * Nên: `ended` là một SỰ THẬT, và một sự thật thắng một lời tiên đoán. Element đã hết phim thì nó
 * KHÔNG «đang trễ» — nó đã xong, dù `endTime` khai gì. Cửa `hit.sourceKey !== previewKey` ở trên
 * VẪN áp: đó là chuyện «tin của element cũ giữa cú đổi nguồn», không phải chuyện đuôi file.
 *
 * Vì sao KHÔNG chữa bằng cách hạ `endTime` xuống độ dài phim: `endTime` là hợp đồng với bộ xuất
 * (đoạn cuối của một nguồn có tiếng dài hơn hình là một khung đứng CÓ THẬT, và file ra phải có
 * nó). Đổi nó là đổi độ dài clip và độ dài file ra để chữa một lỗi của tầng phát. Và nó cũng
 * không chữa được ca chung: đệm mồi AAC làm thẻ hụt vài mili giây ở cả những file dựng đúng.
 */
export function autoAdvanceDecision(
  segments: readonly VideoSegment[],
  playheadSec: number,
  elementSourceSec: number | null,
  previewKey: string,
  mainId: string | null,
  elementHetFile: boolean = false,
): AutoAdvanceDecision {
  if (elementSourceSec === null) return { kind: 'wait' };
  const hit = locateTimeline(segments, playheadSec, mainId);
  if (hit && hit.sourceKey !== previewKey) return { kind: 'wait' };
  if (hit && !elementHetFile && elementSourceSec < hit.segment.endTime - EPS_SEC) return { kind: 'wait' };

  const from = hit ? timelineEnd(hit.segment) : playheadSec;
  let best: VideoSegment | null = null;
  for (const s of segments) {
    if (s.isGroup) continue; // header của log là khung bao, không phải clip phát được
    if (isProvisionalSource(s)) continue; // chưa probe thì chưa phát được
    if (hit && s.id === hit.segment.id) continue;
    if (s.timelineStart < from - EPS_SEC) continue;
    if (!best || s.timelineStart < best.timelineStart) best = s;
  }
  return best
    ? { kind: 'jump', timelineStart: best.timelineStart }
    : { kind: 'done', timelineEnd: hit ? timelineEnd(hit.segment) : playheadSec };
}

/**
 * Adapter giữ API cũ cho các gate lịch sử. Playback thật dùng `autoAdvanceDecision()` để không
 * còn nhập nhằng wait/done.
 */
export function autoAdvanceTarget(
  segments: readonly VideoSegment[],
  playheadSec: number,
  elementSourceSec: number | null,
  previewKey: string,
  mainId: string | null,
): number | null {
  const decision = autoAdvanceDecision(
    segments,
    playheadSec,
    elementSourceSec,
    previewKey,
    mainId,
  );
  return decision.kind === 'jump' ? decision.timelineStart : null;
}

/** Preview nạp sẵn nguồn KẾ khi playhead còn cách ranh giới chừng này (FC-09).
 *  Khe rỗi phải có metadata của nguồn MỚI và ĐỖ XONG ở điểm vào trước mối nối (xem «MỐI NỐI QUA KHE RỖI» trong
 *  VideoPlayer); không kịp thì cú lật rơi về đường lui — hoán đổi theo URL rồi seek, đúng khung nhưng chậm. 4 s
 *  được định cỡ khi mối nối còn cần thêm một cửa sổ hâm nóng 1,2 s (2 s thì hụt, đo trên fixture R1); thiết kế
 *  đỗ-đúng-điểm-vào chỉ cần đỗ xong nên 4 s là dư — CHƯA đo lại số nhỏ hơn. Khe rỗi đằng nào cũng GIỮ decoder của
 *  nó (deriveSlots), nên nạp sớm không tốn thêm gì ngoài việc bắt đầu sớm. */
export const PRELOAD_AHEAD_SEC = 4;

/** Mối nối nguồn sắp tới: clip kế thuộc nguồn KHÁC nguồn đang preview. */
export interface UpcomingSwitch {
  /** '' = nguồn chính. */
  sourceKey: string;
  /** Vị trí TRONG FILE của nguồn kế mà element rỗi phải mồi tới (startTime của clip kế). */
  sourceTime: number;
  /** Giây timeline nơi clip kế BẮT ĐẦU — điểm ĐẾN của cú hoán đổi (tốc độ clip kế đọc tại đây). */
  timelineStart: number;
  /**
   * Giây timeline nơi cú hoán đổi XẢY RA = đuôi chuỗi clip đang phát. Hai clip sát nhau thì bằng
   * `timelineStart`; KHÁC khi có khe trống trước clip kế, hay ở chế độ XEM NHƯ FILE RA (điểm đến có thể nằm
   * LÙI trên timeline, hoặc cách một clip bỏ tick). Đồng hồ «còn bao lâu tới mối nối» của VideoPlayer phải đọc
   * số NÀY: đọc `timelineStart` là đếm tới SAI mốc mỗi khi hai số khác nhau.
   */
  spliceAt: number;
}

/**
 * PREVIEW LIỀN MẠCH QUA MỐI NỐI NGUỒN (FC-09, 22/08) — nguồn nào cần nạp sẵn vào element rỗi?
 *
 * Bản một element: tới ranh giới A→B là đổi `src` → loadstart → loadedmetadata → seek mồi →
 * play, mỗi bước một vòng I/O trên file 4K — khựng 0,5–2 s đúng chỗ người dựng cần xem chuyển
 * cảnh. Hàm này nhìn trước: clip PHÁT ĐƯỢC gần nhất phía trước playhead (sau clip đang đứng,
 * nếu có) mà thuộc nguồn khác và bắt đầu trong vòng `aheadSec` ⇒ trả nguồn + vị trí mồi.
 *
 * `null` khi: clip kế cùng nguồn (không cần đổi element), ranh giới còn xa, hay phía trước hết
 * clip. Playhead đang đứng trên clip nguồn KHÁC (giữa cú đổi preview) ⇒ trả CHÍNH nguồn ấy tại
 * vị trí playhead: khe rỗi phải giữ nó qua lượt render mà preview chưa kịp đổi. Thanh provisional
 * (chưa probe) và header nhóm bị bỏ qua như `autoAdvanceTarget`.
 */
export function upcomingSourceSwitch(
  segments: readonly VideoSegment[],
  playheadSec: number,
  previewKey: string,
  mainId: string | null,
  aheadSec: number = PRELOAD_AHEAD_SEC,
): UpcomingSwitch | null {
  const hit = locateTimeline(segments, playheadSec, mainId);
  if (hit && hit.sourceKey !== previewKey) {
    /* Playhead ĐÃ đứng trên clip nguồn khác mà preview chưa đổi = đang giữa cú đổi (cú ended
       vừa đặt playhead vào mép B, effect đổi preview chạy ngay lượt sau). Khe rỗi phải GIỮ
       nguồn ấy — bản đầu trả null ở đây và thế là khe rỗi bị gỡ đúng một lượt render trước
       khi `videoUrl` đổi, rồi ranh giới lại đổi nguội (đo bằng gate verify-player-swap). */
    if (isProvisionalSource(hit.segment)) return null;
    return { sourceKey: hit.sourceKey, sourceTime: hit.sourceTime, timelineStart: hit.segment.timelineStart, spliceAt: hit.segment.timelineStart };
  }
  // Mốc «sau playhead»: đuôi clip đang đứng, hay chính playhead khi đứng ở khe trống.
  const from = hit ? timelineEnd(hit.segment) : playheadSec;
  let best: VideoSegment | null = null;
  for (const s of segments) {
    if (s.isGroup) continue;
    if (isProvisionalSource(s)) continue;
    if (hit && s.id === hit.segment.id) continue;
    if (s.timelineStart < from - EPS_SEC) continue;
    // 16/09: nhìn xuyên các split cùng nguồn để decoder kế có đủ thời gian làm ấm.
    if (sourceKeyOf(s, mainId) === previewKey) continue;
    if (!best || s.timelineStart < best.timelineStart) best = s;
  }
  if (!best) return null;
  const key = sourceKeyOf(best, mainId);
  if (key === previewKey) return null;
  /* Cú hoán đổi xảy ra ở ĐUÔI clip phát ngay trước `best` (máy phát nhảy qua khe trống tức thì), không phải ở
     `best.timelineStart`. Giữa `hit` và `best` có thể còn các split CÙNG nguồn (vòng lặp trên nhìn xuyên chúng). */
  const tu = (hit ? hit.segment.timelineStart : playheadSec) - EPS_SEC;
  let splice: number | null = null;
  for (const s of segments) {
    if (s.isGroup || isProvisionalSource(s)) continue;
    if (s.timelineStart < tu || s.timelineStart >= best.timelineStart - EPS_SEC) continue;
    const duoi = timelineEnd(s);
    if (splice === null || duoi > splice) splice = duoi;
  }
  const spliceAt = Math.min(splice ?? best.timelineStart, best.timelineStart);
  if (spliceAt - playheadSec > aheadSec) return null;
  return { sourceKey: key, sourceTime: best.startTime, timelineStart: best.timelineStart, spliceAt };
}

/**
 * CÚ NHẢY CÙNG NGUỒN sắp tới — mối nối mà `upcomingSourceSwitch` KHÔNG thấy (F19-02, 18/09).
 *
 * VÌ SAO PHẢI CÓ. Mối nối NGUỒN có `standbyInfoRef.boundary`, nên `onFrame` của thẻ đang xem biết
 * trước mốc và publish ĐÚNG KHUNG chạm mốc. Mối nối CÙNG NGUỒN (insert-edit X2 của fixture R1:
 * A[0,10)@0 rồi A[40,50)@10 — cùng file, hai vùng rời nhau) thì không có khe rỗi, không có mốc,
 * nên `onFrame` không có gì để canh: cú nhảy chỉ được phát hiện SAU khi thẻ đã trôi RA NGOÀI clip,
 * ở nhịp publish 66 ms kế tiếp — đo trên fixture R1: ít nhất MỘT khung đã cắt bỏ được chiếu, rồi
 * GIỮ nguyên trên màn suốt cú seek (118–141 ms) — người dựng thấy một chớp cảnh không thuộc bản dựng.
 *
 * `spliceAt` = đuôi clip đang giữ (nơi cú nhảy xảy ra, cùng quy ước `UpcomingSwitch.spliceAt`),
 * `timelineStart`/`sourceTime` = điểm ĐẾN. `null` khi:
 *   · playhead ở khe trống hay trên clip của nguồn KHÁC (chưa tới lượt hàm này);
 *   · clip kế thuộc nguồn khác ⇒ đó là mối nối NGUỒN, `upcomingSourceSwitch` lo;
 *   · clip kế NỐI LIỀN trong file (`startTime` = `endTime` của clip đang giữ) ⇒ thẻ TRÔI qua được,
 *     không cần seek, và bắt nó seek là dựng lại một cú khựng 118–141 ms ở MỖI nhát SPLIT.
 *     Khe TRỐNG trên timeline mà file vẫn nối liền cũng đi đường trôi ấy (hành vi 25/08, giữ nguyên);
 *   · mối nối còn xa hơn `aheadSec`.
 *
 * `order` ≠ null ⇒ hỏi theo DANH SÁCH XUẤT (chế độ XEM NHƯ FILE RA), cùng luật «clip kế» với
 * `renderPreviewUpcomingSwitch`: ở đó hai nhát của một SPLIT có thể nằm rời nhau trên timeline.
 */
export interface UpcomingJump {
  /** Giây timeline nơi cú nhảy XẢY RA = đuôi clip đang giữ. */
  spliceAt: number;
  /** Giây timeline nơi clip kế bắt đầu — điểm ĐẾN (có thể nằm LÙI khi đã xếp lại). */
  timelineStart: number;
  /** Vị trí TRONG FILE mà thẻ phải seek tới. */
  sourceTime: number;
}

export function upcomingJump(
  segments: readonly VideoSegment[],
  playheadSec: number,
  previewKey: string,
  mainId: string | null,
  order: readonly string[] | null = null,
  aheadSec: number = PRELOAD_AHEAD_SEC,
): UpcomingJump | null {
  const hit = locateTimeline(segments, playheadSec, mainId);
  if (!hit || hit.sourceKey !== previewKey) return null;
  const from = timelineEnd(hit.segment);
  let best: VideoSegment | null = null;
  if (order) {
    const idx = order.indexOf(hit.segment.id);
    if (idx === -1) return null;
    best = nextOrderedSegment(segments, order, idx);
  } else {
    for (const s of segments) {
      if (s.isGroup || isProvisionalSource(s)) continue;
      if (s.id === hit.segment.id) continue;
      if (s.timelineStart < from - EPS_SEC) continue;
      if (!best || s.timelineStart < best.timelineStart) best = s;
    }
  }
  if (!best) return null;
  if (sourceKeyOf(best, mainId) !== previewKey) return null;
  if (Math.abs(best.startTime - hit.segment.endTime) <= EPS_SEC) return null;
  if (from - playheadSec > aheadSec) return null;
  return { spliceAt: from, timelineStart: best.timelineStart, sourceTime: best.startTime };
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   XEM NHƯ FILE RA (V6, đợt 6) — phát thử ĐÚNG danh sách xuất, hàm thuần cho VideoPlayer.

   VÌ SAO PHẢI CÓ: chế độ phát thường đi theo THỨ TỰ TIMELINE và phát MỌI clip — kể cả clip đã
   bỏ tick KEEP (đo 25/08: hai clip cùng nguồn nằm sát nhau thì element «trôi» thẳng từ clip giữ
   sang clip bỏ, publishTimelineTarget vẫn map được nên không ai chặn). Trong khi đó file sẽ ra
   đi theo `ExportPlanItem.index` của buildExportPlan (mediaExportService) và CHỈ chứa clip còn
   tick. Hai thứ tự ấy lệch nhau ngay khi người dựng kéo xếp lại clip. Nhóm hàm này KHÔNG chép
   lại luật của exporter: đầu vào là chính `ExportPlan` (qua hình dạng tối thiểu bên dưới), nên
   plan nói gì thì chế độ phát nấy — một nguồn sự thật.

   Hình dạng tối thiểu thay vì import từ services/: store không được import services (services
   đang import ngược types/core; thêm cạnh store→services là mời một vòng module mới). Về cấu
   trúc, ExportPlan thật khớp nguyên si — gate verify-render-preview.ts nghiệm bằng plan thật.
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/** Phần của ExportPlan mà chế độ xem trước cần — xem chú thích khối trên về vì sao không import. */
export interface RenderPreviewPlanLike {
  items: Array<{
    /** Id clip (item thường) hoặc id nhóm gộp (item có pieces — khi đó id này KHÔNG phát được). */
    segmentId: string;
    /** Thứ tự phát 1-based của plan — cùng số với tiền tố tên file và manifest. */
    index: number;
    /** Item gộp: các mảnh theo đúng thứ tự sẽ nằm trong file ghép. */
    pieces?: Array<{ segmentId: string }>;
  }>;
}

/**
 * Trải plan thành danh sách id clip theo ĐÚNG thứ tự phát của file ra: item xếp theo `index`
 * (không phải thứ tự mảng — mảng của buildExportPlan đặt nhóm gộp lên đầu), item gộp trải thành
 * từng mảnh theo thứ tự pieces (= thứ tự trong file ghép).
 */
export function renderPreviewOrderOf(plan: RenderPreviewPlanLike): string[] {
  return [...plan.items]
    .sort((a, b) => a.index - b.index)
    .flatMap((item) =>
      item.pieces && item.pieces.length > 0
        ? item.pieces.map((piece) => piece.segmentId)
        : [item.segmentId],
    );
}

/**
 * Clip PHÁT ĐƯỢC kế tiếp trong danh sách xuất, sau vị trí `afterIdx` (-1 = từ đầu).
 *
 * Bỏ qua: id không còn trong track (clip bị xoá giữa lúc đang xem), header nhóm/thanh nguồn
 * (không bao giờ nên có trong plan — lưới đôi), và thanh provisional (chưa probe thì chưa có gì
 * để phát — cùng luật autoAdvanceTarget).
 */
function nextOrderedSegment(
  segments: readonly VideoSegment[],
  order: readonly string[],
  afterIdx: number,
): VideoSegment | null {
  for (let i = afterIdx + 1; i < order.length; i++) {
    const seg = segments.find((s) => s.id === order[i]);
    if (!seg) continue;
    if (seg.isGroup || seg.isSource) continue;
    if (isProvisionalSource(seg)) continue;
    return seg;
  }
  return null;
}

/** Playhead khởi đầu của chế độ: đầu clip ĐẦU TIÊN của danh sách xuất. `null` = không có gì phát. */
export function renderPreviewEntryTarget(
  segments: readonly VideoSegment[],
  order: readonly string[],
): number | null {
  const first = nextOrderedSegment(segments, order, -1);
  return first ? first.timelineStart : null;
}

/**
 * Quyết định của chế độ khi element BÁO ĐÃ RA NGOÀI clip (cùng chỗ gọi với autoAdvanceTarget):
 *   · `wait` — chưa được nhảy (đang giữa cú đổi nguồn, hoặc element chỉ trễ một cú seek);
 *   · `jump` — sang ĐẦU clip kế THEO DANH SÁCH XUẤT (không phải clip kế trên timeline);
 *   · `done` — hết danh sách (hoặc playhead đã rời khỏi danh sách — người dựng scrub ra ngoài
 *     giữa chừng: coi như buổi chiếu kết thúc, người gọi thoát chế độ và trả nguyên trạng).
 */
export type RenderPreviewAdvance =
  | { kind: 'wait' }
  | { kind: 'jump'; timelineStart: number }
  | { kind: 'done' };

export function renderPreviewAdvance(
  segments: readonly VideoSegment[],
  order: readonly string[],
  playheadSec: number,
  elementSourceSec: number | null,
  previewKey: string,
  mainId: string | null,
  elementHetFile: boolean = false,
): RenderPreviewAdvance {
  // Cùng luật `null` = «không có đồng hồ đáng tin» với `autoAdvanceDecision` — xem khối ở đó.
  if (elementSourceSec === null) return { kind: 'wait' };
  const hit = locateTimeline(segments, playheadSec, mainId);
  // Hai guard đầu CHÉP NGUYÊN autoAdvanceTarget — nhảy sớm hơn nó là cướp cò giữa cú đổi nguồn.
  if (hit && hit.sourceKey !== previewKey) return { kind: 'wait' };
  /* …và cửa «chỉ đang trễ» cũng KHÔNG áp khi thẻ đã hết phim, cùng lý do và cùng số đo với
     `autoAdvanceDecision` (xem khối chú thích ở đó). Chỗ này còn nặng hơn một bậc: `handleEnded`
     của chế độ XEM NHƯ FILE RA coi `wait` là «hết danh sách» và THOÁT chế độ — tức một file lệch
     23 ms không chỉ làm đứng máy phát, nó cắt ngang cả buổi chiếu thử ở giữa danh sách. */
  if (hit && !elementHetFile && elementSourceSec < hit.segment.endTime - EPS_SEC) return { kind: 'wait' };
  const idx = hit ? order.indexOf(hit.segment.id) : -1;
  if (idx === -1) return { kind: 'done' };
  const next = nextOrderedSegment(segments, order, idx);
  return next ? { kind: 'jump', timelineStart: next.timelineStart } : { kind: 'done' };
}

/**
 * Element trôi qua đuôi clip đang giữ mà vẫn map được (clip kề nhau cùng nguồn) thì chế độ
 * thường cho «trôi tự nhiên» — kể cả trôi vào clip ĐÃ BỎ TICK. Dung sai này là mức trôi tối đa
 * được tha khi điểm trôi rơi đúng vào ĐẦU clip kế của danh sách: ~2 nhịp publish (66 ms/nhịp)
 * + 1 khung 30 fps. Trong dung sai thì giữ nguyên cú trôi (liền mạch, không seek — đúng chỗ hai
 * nửa của một nhát SPLIT gặp nhau); ngoài dung sai thì seek về đầu clip kế cho khỏi nuốt đầu file.
 */
const RENDER_PREVIEW_FLOW_TOLERANCE_SEC = 0.17;

/**
 * Cổng PUBLISH của chế độ: element vừa map ra `mappedTimelineSec` — có được kéo playhead theo
 * không, hay đây là cú trôi lậu sang clip ngoài danh sách?
 *
 *   · `publish` — vị trí vẫn thuộc clip đang phát (hoặc là cú seek có chủ đích của người dựng —
 *     khi ấy store đã đứng ở vị trí mới nên prev == mapped), hoặc trôi tự nhiên vào ĐÚNG đầu
 *     clip kế của danh sách;
 *   · `wait` — mapped và clip dưới playhead KHÁC NGUỒN: đây là publish của element CŨ bắn nốt
 *     một khung giữa cú đổi nguồn (rVFC sống tới khi effect swap chạy). Nghe theo nó là cướp
 *     bước: playhead vừa nhảy tới clip A, element C lạc hậu map qua cửa sổ C và cổng sẽ tưởng
 *     «đã trôi khỏi bước A» rồi nhảy tiếp — NUỐT nguyên một clip của danh sách. Element hợp lệ
 *     luôn cùng nguồn với clip nó đang phát, nên khác nguồn = chưa tới lượt phát biểu;
 *   · `jump`/`done` — element đã rời clip đang giữ: xử như renderPreviewAdvance.
 */
export function renderPreviewPublishGate(
  segments: readonly VideoSegment[],
  order: readonly string[],
  playheadSec: number,
  mappedTimelineSec: number,
  mainId: string | null,
):
  | { kind: 'publish' }
  | { kind: 'wait' }
  | { kind: 'jump'; timelineStart: number }
  | { kind: 'done' } {
  const prevHit = locateTimeline(segments, playheadSec, mainId);
  const mappedHit = locateTimeline(segments, mappedTimelineSec, mainId);
  if (!prevHit || (mappedHit && mappedHit.segment.id === prevHit.segment.id)) {
    return { kind: 'publish' };
  }
  if (mappedHit && mappedHit.sourceKey !== prevHit.sourceKey) return { kind: 'wait' };
  const idx = order.indexOf(prevHit.segment.id);
  // Playhead đang đứng NGOÀI danh sách (người dựng scrub ra rồi bấm play): cổng này không có
  // thẩm quyền — publish như thường, lượt advance kế tiếp sẽ trả `done` và thoát chế độ.
  if (idx === -1) return { kind: 'publish' };
  const next = nextOrderedSegment(segments, order, idx);
  if (!next) return { kind: 'done' };
  if (
    mappedHit &&
    mappedHit.segment.id === next.id &&
    mappedHit.sourceTime <= next.startTime + RENDER_PREVIEW_FLOW_TOLERANCE_SEC
  ) {
    return { kind: 'publish' };
  }
  return { kind: 'jump', timelineStart: next.timelineStart };
}

/**
 * Bản «theo danh sách xuất» của upcomingSourceSwitch: khe rỗi nên mồi nguồn nào khi mối nối
 * SẮP TỚI là mối nối của danh sách (đuôi clip đang phát → đầu clip kế trong plan), kể cả khi
 * trên TIMELINE clip kề bên lại cùng nguồn. Không đụng gì vào cách hai khe giữ nhau —
 * chỉ đổi CÂU TRẢ LỜI «nên nạp sẵn gì», deriveSlots vẫn là người quyết khe.
 */
export function renderPreviewUpcomingSwitch(
  segments: readonly VideoSegment[],
  order: readonly string[],
  playheadSec: number,
  previewKey: string,
  mainId: string | null,
  aheadSec: number = PRELOAD_AHEAD_SEC,
): UpcomingSwitch | null {
  const hit = locateTimeline(segments, playheadSec, mainId);
  if (hit && hit.sourceKey !== previewKey) {
    // Giữa cú đổi nguồn: khe rỗi phải GIỮ nguồn đích — nguyên văn nhánh cùng tên của
    // upcomingSourceSwitch (gỡ sớm một lượt render là ranh giới đổi nguội, đo ở verify-player-swap).
    if (isProvisionalSource(hit.segment)) return null;
    return { sourceKey: hit.sourceKey, sourceTime: hit.sourceTime, timelineStart: hit.segment.timelineStart, spliceAt: hit.segment.timelineStart };
  }
  const idx = hit ? order.indexOf(hit.segment.id) : -1;
  if (idx === -1) return null;
  const next = nextOrderedSegment(segments, order, idx);
  if (!next) return null;
  const key = sourceKeyOf(next, mainId);
  if (key === previewKey) return null;
  // Ranh giới hoán đổi của chế độ này là ĐUÔI clip đang phát — cú nhảy theo danh sách xảy ra ở
  // đó, không phải ở `next.timelineStart` (điểm đến có thể nằm LÙI trên timeline sau khi xếp lại).
  const spliceAt = timelineEnd(hit!.segment);
  if (spliceAt - playheadSec > aheadSec) return null;
  return { sourceKey: key, sourceTime: next.startTime, timelineStart: next.timelineStart, spliceAt };
}
