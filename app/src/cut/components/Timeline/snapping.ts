/**
 * CapCut's snapping, in one place, for every lane.
 *
 * This module exists because the same rules have to reach three different gestures — dragging a
 * video clip, dragging an overlay or a music bed, and trimming any of them — and they used to reach
 * only two. The clip lane carried its own private copy: a fixed 0.3-second threshold with a
 * first-match `break`, over a reference set that held nothing but the playhead and other clips'
 * edges. Both halves of that were wrong, and both were already documented as wrong here:
 *
 *   • **Seconds are not a distance the operator can see.** The timeline's scale runs from 0.68 px/s
 *     at the default zoom to ~500 px/s at frame zoom, so 0.3 s is 0.2 px of pointer travel in one
 *     and 150 px in the other — under the 4 px drag threshold at one end (nothing ever snapped, and
 *     the yellow guide never appeared on the video track at all) and an inescapable magnet at the
 *     other. A pixel threshold is the same pull on screen at every zoom, which is what CapCut does.
 *   • **First-found is order-dependent.** A clip between two candidates stuck to whichever happened
 *     to come first in the array, so the same gesture behaved differently depending on the order the
 *     spreadsheet rows were imported in. Nearest wins.
 *
 * Functions only, deliberately: a module that also exported a component would make Vite Fast Refresh
 * full-reload the page on every edit, taking the in-memory cut list with it. That is also why these
 * cannot simply live in `Timeline.tsx`, which exports one.
 */

import type { VideoSegment } from '../../types';
import { useStore } from '../../store/useStore';
import { mocGoiYTrenTimeline, useGoiYCat } from '../../store/goiYCat';
import { displayDuration, vungCatDuoc } from '../../core/segmentQueries';
import { mocNhipTrenThuoc } from '../../core/mocNhip';

/**
 * How close a dragged edge has to get before it sticks — in PIXELS, not seconds.
 *
 * On screen the pull is always this same distance, at every zoom level. See the module note.
 *
 * ĐO Ở CHROME THẬT (30/08, `npm run do:chrome`, WIN=1512,945, NCLIP=20 ⇒ pps = 16,914 px/s).
 * Bấm lệch playhead rồi đọc mốc cắt trong store:
 *
 *   lệch 0 px → cắt 22,0000 ✔ dính   ·  lệch 6 px   → 22,0000 ✔ dính
 *   lệch 2 px → 22,0000 ✔ dính        ·  lệch 7,5 px → 22,0000 ✔ dính
 *   lệch 4 px → 22,0000 ✔ dính        ·  lệch 9 px   → 22,5445 ✘ trượt
 *                                        lệch 12 px  → 22,7227 ✘ · 20 px → 23,1980 ✘
 *
 * ⇒ ngưỡng thật đúng bằng con số này, 8 px, không hơn không kém.
 *
 * VÌ SAO PIXEL CHỨ KHÔNG PHẢI GIÂY, tính cho hai đầu zoom mà timeline này thật sự chạy tới:
 *   · zoom RỘNG nhất đo được (pps 16,9 px/s) ⇒ 8 px = 0,473 s
 *   · zoom SÂU (frame zoom, ~500 px/s)       ⇒ 8 px = 0,016 s
 * Cùng một hằng, cùng một quãng đường ngón tay phải đi trên màn hình. Nếu ghi ngưỡng bằng GIÂY
 * thì 0,3 s cũ là 0,2 px ở đầu rộng (không bao giờ hít nổi) và 150 px ở đầu sâu (nam châm không
 * thoát ra được) — đúng hai lỗi mà chú thích đầu module đã kể.
 */
export const SNAP_THRESHOLD_PX = 8;

/**
 * Where a clip is DRAWN to end, which for a freshly loaded source is not where it would cut to.
 *
 * A source bar whose probe has not answered yet carries `endTime: 0` — the store's convention for
 * "length not measured" — so `segmentDuration` honestly reports the 0.2 s floor. Measuring the bar
 * with that number is what made the ruler and the virtualiser disagree with the eye: the bar was
 * drawn 60 s wide by `SegmentCard` and culled as a 0.2 s sliver by the lane, so opening a video and
 * scrolling one screen made it vanish. Layout asks this; nothing cuts from it.
 */
export function drawnEnd(segment: VideoSegment): number {
  return segment.timelineStart + displayDuration(segment);
}

export interface SnapHit {
  target: number;
  distance: number;
}

/**
 * The closest reference edge within `thresholdSec`, or null.
 *
 * Nearest wins rather than first-found — see the module note on why order-dependence was a bug.
 */
function nearestSnap(value: number, edges: number[], thresholdSec: number): SnapHit | null {
  let best: SnapHit | null = null;
  for (const target of edges) {
    const distance = Math.abs(value - target);
    if (distance > thresholdSec) continue;
    if (!best || distance < best.distance) best = { target, distance };
  }
  return best;
}

/**
 * Snaps a whole item: its head and its tail both compete for the nearest reference edge.
 *
 * Returns the position to use and the edge to draw the guide line at — null when nothing was close
 * enough, which is also the signal to take the line away again.
 */
export function snapItem(
  start: number,
  durationSec: number,
  edges: number[],
  thresholdSec: number,
): { start: number; guideSec: number | null } {
  const head = nearestSnap(start, edges, thresholdSec);
  const tail = nearestSnap(start + durationSec, edges, thresholdSec);

  // A tail snap that would push the head before 0 is not reachable, so it must not win the contest
  // and must not draw a line the item never lines up with.
  const tailReachable = tail !== null && tail.target - durationSec >= 0;

  if (tail && tailReachable && (!head || tail.distance < head.distance)) {
    return { start: tail.target - durationSec, guideSec: tail.target };
  }
  if (head) return { start: Math.max(0, head.target), guideSec: head.target };
  return { start, guideSec: null };
}

/** Snaps a single edge — what a trim handle needs, where only one side of the item is moving. */
export function snapEdge(
  value: number,
  edges: number[],
  thresholdSec: number,
): { value: number; guideSec: number | null } {
  const hit = nearestSnap(value, edges, thresholdSec);
  return hit ? { value: hit.target, guideSec: hit.target } : { value, guideSec: null };
}

/**
 * NƠI NHÁT CẮT CỦA LƯỠI DAO SẼ RƠI — MỘT phép tính duy nhất, dùng cho CẢ HAI thời điểm.
 *
 * VÌ SAO LÀ MỘT HÀM CHỨ KHÔNG PHẢI HAI DÒNG CHÉP HAI CHỖ (30/08). Từ hôm nay lưỡi dao phải trả
 * lời cùng một câu hỏi ở hai lúc khác nhau: lúc RÊ (vẽ đường xem trước «sẽ cắt ở đây») và lúc
 * BẤM (cắt thật). Hai chỗ tính riêng là hai bộ nam châm, và hai bộ nam châm thì trôi khỏi nhau —
 * người dựng thấy vạch nằm một chỗ rồi nhát cắt rơi chỗ khác, tức là màn hình nói dối. Cả hai
 * gọi hàm này, nên chúng KHÔNG THỂ lệch.
 *
 * KHÔNG ĐẺ BỘ NAM CHÂM THỨ HAI: `collectSnapEdges` là đúng bộ mốc mà cú kéo clip, cú kéo overlay
 * và cú trim đang dùng — playhead (`currentTime`) đã nằm sẵn trong đó từ đầu — và
 * `SNAP_THRESHOLD_PX` là đúng ngưỡng ấy. Hàm này chỉ ghép hai thứ có sẵn lại, không thêm luật.
 *
 * `pps` là pixel-mỗi-giây LAYOUT, nên `SNAP_THRESHOLD_PX / pps` là ngưỡng-giây tương đương của 8
 * px màn hình tại đúng mức zoom hiện tại — xem chú thích của `SNAP_THRESHOLD_PX` về hai đầu zoom.
 *
 * `guideSec` khác null nghĩa là ĐÃ HÍT vào một mốc; đó là thứ vẽ ra vạch vàng và làm thanh REC
 * đậm lên, tức là con MẮT của cái nam châm xưa nay chạy đúng mà vô hình.
 *
 * `hopLe` (thêm 30/08, mũi SOÁT-MẮT) trả lời câu THỨ BA mà hai câu trên không đụng tới: chỗ này
 * store có chịu cắt không. Nó không phải một luật mới — nó chép đúng hai cửa của `splitSegmentAt`
 * qua `bladeCutRange`, và cùng một khoảng ấy còn LỌC bộ mốc nam châm trước khi hút. Vì sao cả hai
 * việc đều cần: xem chú thích của `bladeCutRange`.
 */
export function bladeCutSnap(
  rawSec: number,
  segment: VideoSegment,
  pps: number,
): { sec: number; guideSec: number | null; hopLe: boolean } {
  const { min, max } = bladeCutRange(segment);
  /* LỌC MỐC TRƯỚC KHI HÚT — xem `bladeCutRange`. Chỉ những mốc CẮT ĐƯỢC mới được làm nam châm. */
  const edges = collectSnapEdges(segment.id, pps).filter((e) => e > min && e < max);
  const { value, guideSec } = snapEdge(rawSec, edges, SNAP_THRESHOLD_PX / pps);
  return { sec: value, guideSec, hopLe: value > min && value < max };
}

/**
 * KHOẢNG MÀ LƯỠI DAO THẬT SỰ CẮT ĐƯỢC trên một clip — chép ĐÚNG hai cửa của `splitSegmentAt`.
 *
 * VÌ SAO PHẢI CÓ (mũi SOÁT-MẮT 30/08, đo bằng chuột thật trên `do:chrome`). Store từ chối im
 * lặng mọi nhát cắt cách mép clip dưới `MIN_SEGMENT_SEC`:
 *
 *     if (timelineSec <= target.timelineStart + MIN_SEGMENT_SEC) return;
 *     if (timelineSec >= timelineEnd(target) - MIN_SEGMENT_SEC) return;
 *
 * Từ 30/08 lưỡi dao VẼ RA lời hứa «bấm bây giờ thì đứt ở đây», nên sự từ chối im lặng ấy thành
 * MÀN HÌNH NÓI DỐI. Đo được ở Chrome (WIN=1512,945, NCLIP=20, clip 12→16 s, pps 16,914 px/s):
 *
 *   REC 15,95 → vạch đứt VẼ RA · thanh REC ĐẬM LÊN («đã hít, cắt trúng REC») · bấm ⇒ KHÔNG CẮT
 *   REC 12,05 · 12,10 · 12,19 → y hệt: hứa đủ ba dấu hiệu, bấm ra con số 0
 *
 * Tệ hơn, chính NAM CHÂM đẻ ra vùng chết của riêng nó: trên track dồn khít, mép của clip HÀNG
 * XÓM trùng đúng mép của clip này, mà `collectSnapEdges` thì kể cả hàng xóm. Đo được: rê dao
 * lệch 1 / 3 / 6 / 8 px khỏi mốc 16 s ⇒ `bladeCutSec` hít về đúng 16,000, vạch vàng bật lên, bấm
 * ⇒ 20 clip vẫn là 20 clip. Tức nam châm chủ động KÉO nhát cắt vào chỗ không cắt được, tạo một
 * dải 8 px chết quanh MỌI mối nối — và mọi tín hiệu đều bảo là sẽ cắt.
 *
 * Nên hàm này phục vụ HAI việc trong `bladeCutSnap`, và phải là cùng một con số cho cả hai:
 *   ① LỌC mốc nam châm — mốc không cắt được thì không được làm nam châm;
 *   ② TRẢ LỜI `hopLe` — chỗ này có cắt được không, để `SegmentCard` biết mà ĐỪNG hứa.
 *
 * `timelineEnd` chứ không phải `drawnEnd`: `drawnEnd` là bề rộng VẼ RA (thanh nguồn chưa probe
 * được vẽ 60 s), còn cửa của store hỏi `timelineEnd`. Hai hàm này phải chép cùng một cửa, không
 * thì lời hứa lại lệch khỏi sự thật đúng ở ca hiếm — kiểu bug đắt nhất.
 *
 * Ngưỡng là GIÂY chứ không phải pixel, có chủ ý và khác `SNAP_THRESHOLD_PX`: `MIN_SEGMENT_SEC` là
 * luật về ĐỘ DÀI CLIP (một mảnh 0,1 s không phải một mảnh), không phải luật về tay người. Ở zoom
 * sâu nó rộng ra trên màn hình đúng như nó phải thế — đo được: 3,4 px ở zoom 100, 715 px ở zoom
 * 200. Chính vì nó rộng tới thế ở zoom sâu mà việc ĐỪNG HỨA mới đáng làm.
 */
export function bladeCutRange(segment: VideoSegment): { min: number; max: number } {
  // Cùng MỘT vùng với cửa store (`vungCatDuoc`: sàn ở cả giây thước lẫn giây nguồn — ca biên của `WS-FAST-CUT-TIMELINE.md` §2.2).
  return vungCatDuoc(segment);
}

/**
 * The guide line to draw — but only if the clamps downstream left the edge where it snapped.
 *
 * Every caller snaps first and then clamps to its own limits (the ruler, the minimum length, the
 * end of the source, the end of the audio file), so the snap regularly does not survive. Drawing the
 * line anyway is worse than not drawing it: it promises an alignment that did not happen. `===` is
 * not safe for the test because the edge is usually reconstructed by adding a duration back on.
 */
export function guideIfLanded(
  actualSec: number,
  snappedSec: number,
  guideSec: number | null,
): number | null {
  return Math.abs(actualSec - snappedSec) < TRUNG_MOC_SEC ? guideSec : null;
}

/**
 * «HAI MỐC NÀY LÀ MỘT MỐC» — dung sai của phép so hai vị trí trên thước, tính bằng giây.
 *
 * Con số 1e-6 vốn gõ thẳng trong `guideIfLanded` từ đầu; nay `mepCuaChinhMinh` cần ĐÚNG câu hỏi
 * ấy («mốc kia có nằm đúng chỗ tôi đang đứng không») nên nó được đặt tên thay vì chép lần thứ
 * hai. Một dung sai sống ở hai chỗ là hai chỗ để trôi khỏi nhau — và ở đây trôi nghĩa là vạch
 * vàng nói một đằng, nam châm làm một nẻo.
 *
 * KHÔNG phải một ngưỡng thao tác: nó nhỏ hơn một phần nghìn của một khung hình, nên nó chỉ nuốt
 * đúng cái sai số dấu phẩy động của phép cộng `start + duration` — không nuốt được một quãng
 * nào mắt người thấy được. Ngưỡng của TAY người vẫn là, và chỉ là, `SNAP_THRESHOLD_PX`.
 */
const TRUNG_MOC_SEC = 1e-6;

/**
 * HAI MÉP CỦA CHÍNH MÓN ĐANG CẦM, theo đúng cách mỗi lane vẽ nó ra.
 *
 * `excludeId` không khớp món nào (khoá ô phụ đề «c1:3» của `phuDeLane` chẳng hạn) thì trả mảng
 * RỖNG — nghĩa là «không biết mình đang ở đâu», và lúc ấy `collectSnapEdges` không được lọc gì
 * cả. Trả bừa một cặp số ở đây là lặng lẽ rút mốc nam châm của một lane không liên quan.
 */
function mepCuaChinhMinh(
  state: ReturnType<typeof useStore.getState>,
  excludeId: string,
): number[] {
  const segment = state.segments.find((s) => s.id === excludeId);
  if (segment) return [segment.timelineStart, drawnEnd(segment)];
  const overlay = state.overlays.find((o) => o.id === excludeId);
  if (overlay) return [overlay.startTime, overlay.startTime + overlay.duration];
  const track = state.musicTracks.find((m) => m.id === excludeId);
  if (track) return [track.startTime, track.startTime + track.duration];
  return [];
}

/**
 * Every edge a dragged item may stick to, in timeline seconds.
 *
 * CapCut's reference set exactly: the start of the timeline, the playhead, and both edges of every
 * other item on every lane. The clip lane used to see only the playhead and other clips, so a title
 * and the shot it belongs to could not be lined up from the video track even though they could be
 * from the overlay track — the SNAP tooltip promised one behaviour and two lanes did different
 * things.
 *
 * Read from `getState()` and collected ONCE at grab time — subscribing would put these lane items
 * back in the playback render loop, and recomputing mid-drag would include the moving item's own
 * edges and make it stick to itself, which reads as the timeline refusing to let go.
 *
 * An empty array when SNAP is off, so the whole feature switches off at one place.
 *
 * `pps` (HM-FC-05): pixel-mỗi-giây của lane đang kéo — chỉ dùng để THƯA mốc nhịp theo zoom
 * (`core/mocNhip.ts`). Mọi cú kéo trong app truyền nó; vắng thì mọi nhịp đều vào.
 *
 * ═══════════════════════════════════════════════════════════════════════════════════════════════
 * VÀ NÓ TRỪ ĐI CÁI BÓNG CỦA CHÍNH MÓN ĐANG CẦM — lỗi «tách tiếng rồi dời dải mà tiếng không đi
 * theo», Boss báo tái phát bốn lần, dựng lại được 08/09
 * ═══════════════════════════════════════════════════════════════════════════════════════════════
 *
 * Loại theo `id` là CHƯA ĐỦ, và chỗ hở ấy đúng bằng cả con bug. Dải tiếng do `tachAmThanh` đẻ ra
 * đậu ở ĐÚNG hai mép clip chủ của nó (`startTime = segment.timelineStart`,
 * `duration = endTime − startTime`), nên khi kéo dải, phép loại-theo-id gạt chính nó ra khỏi
 * danh sách rồi lại tìm thấy MỘT CẶP SỐ Y HỆT do clip chủ đóng góp. Nam châm hít vào cặp số ấy
 * là hít về đúng chỗ vừa nhấc lên — tức nó ÂM THẦM HUỶ cú dời của người dựng.
 *
 * ĐO ĐƯỢC (gate `check:cut:keotieng` §5, jsdom, `<Timeline>` thật, chuột thật, nguồn 600 s vừa
 * khung 1200 px ⇒ pps 1,987 px/s ⇒ tầm hít 8 px = 4,026 s). Dải tiếng của clip C2 đậu [10, 20]:
 *
 *     kéo −7,9 px … +7,9 px  → SNAP BẬT: 10,000 s TRỌN VẸN MỌI LƯỢT  ← trả về đúng mép clip gốc
 *                              SNAP TẮT: 6,025 … 13,975 s            ← cú kéo tới nơi
 *     kéo  +9 px             → SNAP BẬT: 14,529 s = SNAP TẮT          ← ngoài tầm hít, mới đi
 *
 * Một vùng chết ±8 px quanh vị trí cũ, HAI CHIỀU, và điểm rơi là chính xác vị trí cũ chứ không
 * phải gần nó. Người dựng thấy khối nảy về chỗ cũ, bấm play, nghe tiếng ở chỗ cũ — nguyên văn
 * lời Boss. Ở zoom vừa khung của một nguồn dài, 8 px ấy là 2–4 GIÂY, nên nó nuốt trọn những cú
 * nhích mà người ta hay làm nhất.
 *
 * NAM CHÂM KHÔNG BỊ TẮT, VÀ KHÔNG ĐƯỢC TẮT. Thứ bị lấy đi chỉ là quyền trả món về ĐÚNG chỗ nó
 * vừa được nhấc lên — mà quyền ấy vô dụng theo định nghĩa: muốn để nguyên chỗ cũ thì thả tay ra,
 * không cần nam châm giúp. Mốc bị trừ được tính MỘT LẦN lúc CẦM (mọi caller gọi hàm này ngay
 * trước `beginHistoryDrag`), nên một cú kéo SAU đó vẫn hít lại được vào mép clip chủ như thường:
 * căn dải tiếng về khớp clip vẫn làm được, chỉ là không làm được bằng cách đứng yên.
 *
 * ĐÂY LÀ LUẬT ĐÃ CÓ TRONG NHÀ, CHỈ THIẾU Ở LANE NÀY. Cú kéo clip đã trừ `ownEdges` từ 19/08
 * («recomputing them mid-drag would include this clip's own moving edges and make it stick to
 * itself» — ngay đoạn trên); cú trim đã trừ `mepMinh` từ 04/09 với đúng chẩn đoán ấy
 * (`SegmentCard.tsx`, «Nam châm chỉ được HÚT VÀO hàng xóm; nó không bao giờ được kéo một mép về
 * đúng chỗ nó vừa rời»). Lane Overlay và lane Audio thì chưa ai nối, và chúng gọi thẳng hàm này
 * — nên chỗ nối đúng là ĐÂY, một lần cho cả bốn lane, chứ không phải bản chép thứ ba trong một
 * component. Hai bộ lọc của `SegmentCard` giữ nguyên: chúng còn lo cả cụm nhiều clip đang kéo
 * cùng lúc, thứ hàm này không nhìn thấy.
 */
export function collectSnapEdges(excludeId: string, pps?: number): number[] {
  const state = useStore.getState();
  const { autoSnapping, currentTime, segments, overlays, musicTracks } = state;
  if (!autoSnapping) return [];

  const edges: number[] = [0, currentTime];
  for (const segment of segments) {
    if (segment.id === excludeId) continue;
    edges.push(segment.timelineStart, drawnEnd(segment));
  }
  for (const overlay of overlays) {
    if (overlay.id === excludeId) continue;
    edges.push(overlay.startTime, overlay.startTime + overlay.duration);
  }
  for (const track of musicTracks) {
    if (track.id === excludeId) continue;
    edges.push(track.startTime, track.startTime + track.duration);
  }
  // HM-FC-21: mốc gợi ý cắt (cắt cảnh + mép đen) — rỗng khi chưa quét, nên bộ mốc cũ y nguyên.
  for (const moc of mocGoiYTrenTimeline(useGoiYCat.getState().theoDuong, segments, state.sources)) edges.push(moc);
  /* HM-FC-05: NHỊP của dải nhạc đã dò — đổi giây file → giây thước bằng phép ngược của `mocNhac`
     (`core/mocNhip.ts`), thưa theo zoom `pps` để nam châm không «dính» ở zoom rộng. Dải chưa dò nhịp
     (mọi bed tự kéo vào, mọi dự án cũ) ⇒ không thêm mốc nào ⇒ bộ mốc y nguyên. Nhịp của CHÍNH dải
     đang cầm không tính: chúng đi theo dải, hít vào chúng là hít vào cái bóng của mình. */
  if (state.hitNhip) {
    for (const track of musicTracks) {
      if (track.id === excludeId || !track.nhip) continue;
      for (const moc of mocNhipTrenThuoc(track, pps)) edges.push(moc);
    }
  }

  const mepMinh = mepCuaChinhMinh(state, excludeId);
  if (mepMinh.length === 0) return edges;
  return edges.filter((edge) => !mepMinh.some((m) => Math.abs(edge - m) < TRUNG_MOC_SEC));
}

/**
 * KHE CHÈN HỢP LỆ GẦN NHẤT khi khe vừa đếm được rơi vào GIỮA một nhóm gộp.
 *
 * `passed` là số clip khác mà tâm clip đang kéo đã vượt qua, nên khe chèn nằm ngay TRƯỚC
 * `groups[passed]`. Khe ấy BẤT HỢP LỆ khi hai clip kẹp nó cùng một `mergeGroupId`: thả xuống đó
 * là chen một clip lạ vào giữa hai mảnh sắp được nối thành MỘT file — đúng lỗi Đại ca báo 20/08
 * («merge clip 1 vs clip 2 mà vẫn move clip 3 chèn vào giữa»). Trả về đầu cụm hoặc cuối cụm,
 * tức NHẢY QUA TRỌN NHÓM.
 *
 * `groups` phải cùng chỉ số với `centres`, và cùng thứ tự với `otherCentres` của cú kéo — tức
 * THỨ TỰ MẢNG. Hợp lệ vì hàm này chỉ chạy trong `reorderMode`, mà reorderMode đòi MAGNET bật, mà
 * MAGNET bật thì `packTimeline` đã bảo đảm mảng = timeline.
 *
 * Nhóm KHÔNG liền kề (dự án lưu trước luật 20/08) thì hai vòng `while` dừng ở clip lạ và hàm chỉ
 * nhảy qua đoạn liền kề — thoái hoá êm, không ném, không kẹt cú kéo.
 *
 * `myGroup` là nhóm của CHÍNH clip đang kéo: cụm của mình thì MIỄN TRỪ — khe giữa hai anh em là
 * khe HỢP LỆ, ném nó đi là đổi `mergeOrderOf` ⇒ fingerprint stale chỉ vì một cái rung tay. (Cầm một
 * mảnh là kéo TRỌN nhóm — `handlePointerDown` của `SegmentCard` — nên ở app `groups` không chứa cụm
 * của mình; cửa này giữ hàm đúng với mọi người gọi.)
 */
export function hopMergeGroup(
  passed: number,
  groups: (string | undefined)[],
  centres: number[],
  centre: number,
  myGroup: string | undefined,
): number {
  const truoc = passed > 0 ? groups[passed - 1] : undefined;
  const sau = passed < groups.length ? groups[passed] : undefined;
  if (!truoc || truoc !== sau) return passed;
  if (truoc === myGroup) return passed;

  let dau = passed;
  while (dau > 0 && groups[dau - 1] === truoc) dau -= 1;
  let cuoi = passed;
  while (cuoi < groups.length && groups[cuoi] === truoc) cuoi += 1;

  // «Qua tâm thì đổi bên» — cùng luật với vòng đếm đang dùng, chỉ là tâm của CẢ CỤM thay vì của
  // một clip. Nhờ vậy clip lạ vẫn cảm giác trượt tự nhiên, chỉ là nó không dừng được ở giữa.
  const tamCum = (centres[dau] + centres[cuoi - 1]) / 2;
  return centre <= tamCum ? dau : cuoi;
}

/**
 * FPS quy về khi nguồn chưa đo được — 30, cùng con số với `VideoPlayer.tsx` và
 * `useKeyboardShortcuts.ts`.
 *
 * Ba chỗ chép cùng một hằng là một chỗ nhiều hơn mức đáng có, và đây là chỗ THỨ BA nên nó phải
 * tự khai ra: hai file kia đáng lẽ import từ đây. Không gộp trong nhát này vì gộp là sờ vào
 * đường phím tắt và đường phát — hai vùng đang có mũi khác chạy song song.
 */
export const FALLBACK_FPS = 30;

/**
 * KÉO MỘT MỐC THỜI GIAN VỀ ĐÚNG RANH GIỚI KHUNG HÌNH.
 *
 * VÌ SAO. Tay trim đổi mốc cắt bằng `deltaPx / pps`, tức một số giây LẺ theo đúng cái pixel mà
 * con chuột dừng lại. Ở zoom 120 của gate `check:cut:daorec`, pps = 49,4 px/s ⇒ một pixel là
 * 0,0202 s, còn một khung hình 30 fps là 0,0333 s: mỗi pixel chuột là hơn nửa khung. Nên mốc
 * ghi vào cut-list gần như KHÔNG BAO GIỜ rơi đúng ranh giới khung. Ba hậu quả có thật:
 *
 *   · `-ss/-to` của ffmpeg đậu vào khung gần nhất, nên số in trên thẻ và khung thật xuất ra
 *     lệch nhau tới nửa khung — huy hiệu trôi keyframe (`SegmentCard.keyframeDrift`) đọc số ấy.
 *   · Hai clip cắt liền nhau ở cùng một mối nối, mỗi cái làm tròn về một phía, để lại (hoặc ăn
 *     mất) một khe DƯỚI MỘT KHUNG — mắt không thấy trên timeline, tai nghe thấy khi ghép.
 *   · Cùng một cú kéo ở hai mức zoom khác nhau cho hai con số khác nhau, nên cắt lại lần hai
 *     không bao giờ ra đúng lần một.
 *
 * BẪY CHẶN ĐƯỢC: `Math.round(sec * fps) / fps` chứ không phải `Math.floor`. Làm tròn XUỐNG thì
 * mọi cú kéo đều lùi tối đa một khung, và kéo mười lần là mất mười khung — một sai số CÓ CHIỀU,
 * cộng dồn. Làm tròn về gần nhất thì sai số tối đa nửa khung và không có chiều.
 *
 * Hàm THUẦN, để cổng đo được LUẬT chứ không phải đo DOM: jsdom không chạy layout (xem
 * `zoom.ts` §«jsdom mù»), nên «mốc có đúng khung không» phải hỏi được bằng số học.
 *
 * `fps` không đo được (undefined · 0 · NaN · âm) thì lui về `FALLBACK_FPS`, đúng nếp `thumbFloorSec`
 * ở `SegmentCard.tsx` đang dùng cho sàn seek ô ảnh. `sec` không phải số hữu hạn thì TRẢ NGUYÊN —
 * hàm này làm tròn, nó không phải chỗ sửa dữ liệu hỏng, và ném ở giữa một cú kéo thì kẹt tay.
 */
export function lamTronTheoKhungHinh(sec: number, fps: number | undefined): number {
  if (!Number.isFinite(sec)) return sec;
  const f = fps && Number.isFinite(fps) && fps > 0 ? fps : FALLBACK_FPS;
  return Math.round(sec * f) / f;
}

/**
 * Một khung hình dài bao nhiêu giây, theo cùng luật lui-về-30 của `lamTronTheoKhungHinh`.
 *
 * Tách ra vì phép kẹp sau khi làm tròn cần chính con số ấy: sàn/trần mà KHÔNG nằm trên lưới
 * khung thì phép kẹp lại đẩy mốc ra khỏi lưới mà mình vừa kéo nó vào.
 */
export function giaySoiKhung(fps: number | undefined): number {
  return 1 / (fps && Number.isFinite(fps) && fps > 0 ? fps : FALLBACK_FPS);
}
