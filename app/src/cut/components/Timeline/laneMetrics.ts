/**
 * How tall the timeline's lanes are, and therefore how little room it can be asked to live in.
 *
 * WHY THIS IS ITS OWN FILE. Two places have to agree on these numbers to the pixel and they are in
 * different components: `Timeline.tsx` draws the lanes, and `CutWorkspace.tsx` clamps the timeline/player
 * split against how short the timeline may legally get. When the second number was a hand-copied
 * constant it was simply wrong — `TIMELINE_MIN_PX = 288` described lanes that always drew at full
 * height, so the split reserved room for two tracks that were usually empty.
 *
 * It is NOT exported from `Timeline.tsx`, deliberately: a component file that also exports a
 * non-component breaks React Fast Refresh, which in this app means a full page reload and the loss
 * of an imported log that exists only in memory. That has happened here before.
 *
 * THE COLLAPSE, AND WHY IT IS WORTH THE COMPLICATION. The operator's note was that the preview
 * canvas is too small. Measured at 1280x800 and 100% zoom, the player pane is 286 px and the stage
 * inside it 142 — while the timeline was holding 288 px, of which 112 was an Overlay lane and an
 * Audio lane with nothing on them at all. Nothing is ever on them during steps 1 and 2, which is
 * exactly when the operator is looking at the picture. An empty lane still has to be VISIBLE — it is
 * the drop target for music and overlays, and hiding it would hide the feature — so it collapses to
 * a labelled strip rather than disappearing.
 */

/** The ruler row, and the header spacer above the lane labels. They must match to the pixel. */
const RULER_H = 32;

/** A lane with nothing on it: tall enough for its label and its 28px `+` button, and no taller. */
const LANE_EMPTY_H = 32;

/**
 * ═══ HAI LANE CO GIÃN THEO SỐ HÀNG, VÀ ĐÓ LÀ LỖI ① CỦA ĐẠI CA 04/09 CHIỀU ═══════════════════
 *
 * Nguyên văn: «Thanh timeline có thể kéo và che mất layer dưới, cần giới hạn lại không được che.»
 * Ảnh chụp: kéo tay cầm xuống hết cỡ thì làn Audio dưới cùng bị xén còn một nửa.
 *
 * NGUYÊN NHÂN THẬT, và nó nằm đúng ở file này. Hai hằng cũ — `LANE_OVERLAY_H = 48` và
 * `LANE_AUDIO_H = 64` — mô tả một lane có ĐÚNG MỘT HÀNG. Nhưng từ 19/08 lane Overlay cao theo
 * `rowCount * 44 + 4` (interval partitioning), và từ 31/08 lane Audio cao theo
 * `soHang * 60 + 4` (`core/tiengTach.ts`, sau lỗi «tiếng tách đè lên nhạc»). Hai overlay chồng
 * giờ ⇒ lane vẽ 92 px mà sàn chỉ giữ chỗ 48; một bed nhạc cộng một dải tiếng tách ⇒ lane vẽ
 * 124 px mà sàn giữ 64. Sàn thấp hơn thứ đang vẽ đúng 44 hoặc 60 px, nên kéo splitter xuống
 * đáy là hàng dưới cùng bị xén — đúng bức ảnh Đại ca gửi. `overflow-y-auto` của pane đẻ ra một
 * thanh cuộn thay vì mất hẳn, nhưng một làn phải cuộn mới thấy thì với người dựng là bị che.
 *
 * NÊN SÀN PHẢI ĐẾM HÀNG THẬT, KHÔNG ĐẾM «CÓ HAY KHÔNG». Bốn hằng dưới đây là hình học hàng, và
 * `Timeline.tsx` từ nay ĐỌC CHÚNG chứ không giữ bản chép tay — hai bản là hai chỗ để lệch nhau
 * lần nữa, và lần nào cũng lệch im lặng.
 */
/** Một hàng overlay: khối 40px + 4px khe. Lane = `soHang × 44 + 4`. */
export const OVERLAY_ROW_PX = 44;
/** Đệm trên của lane Overlay — khối hàng 0 bắt đầu ở 4px. */
export const OVERLAY_ROW_PAD_PX = 4;
/** Khối một dải nhạc/tiếng, px. Xem hình học hàng ở `Timeline.tsx` (`MusicClip`). */
export const AUDIO_CLIP_PX = 56;
/** Khe giữa hai hàng audio. */
export const AUDIO_ROW_GAP_PX = 4;
/** Đệm trên của lane Audio — hàng 0 bắt đầu ở 4px. */
export const AUDIO_ROW_PAD_PX = 4;
/** Bước một hàng audio: 56 khối + 4 khe. MỘT hàng ⇒ lane 64 px, trùng khít hình `h-16` cũ. */
export const AUDIO_ROW_PX = AUDIO_CLIP_PX + AUDIO_ROW_GAP_PX;

/** Chiều cao lane Overlay cho `soHang` hàng. 0 hàng = dải nhãn rỗng (vẫn là đích thả). */
export function caoLaneOverlay(soHang: number): number {
  return soHang > 0 ? soHang * OVERLAY_ROW_PX + OVERLAY_ROW_PAD_PX : LANE_EMPTY_H;
}

/** Chiều cao lane Audio cho `soHang` hàng. 0 hàng = dải nhãn rỗng (vẫn là đích thả file nhạc). */
export function caoLaneAudio(soHang: number): number {
  return soHang > 0 ? soHang * AUDIO_ROW_PX + AUDIO_ROW_PAD_PX : LANE_EMPTY_H;
}

/**
 * ═══ XẾP HÀNG CHO LANE OVERLAY — MỘT HÀNG MỘT LỚP, HÀNG TRÊN LÀ LỚP TRÊN ═══════════════════
 *
 * ĐỔI 05/09 THEO LỖI 2.4 CỦA ĐẠI CA. Nguyên văn: «Thứ tự lớp hiện bị quyết định SAI bởi thời
 * điểm bắt đầu trên timeline. Ba lớp overlay thì lớp bắt đầu SỚM NHẤT tự thành lớp trên cùng.
 * Người dùng phải tự quyết thứ tự chồng… Vị trí trên timeline KHÔNG được ngầm quyết định z-order.»
 *
 * BẢN CŨ LÀ INTERVAL PARTITIONING THAM LAM: sort theo `startTime`, mỗi overlay rơi vào hàng đầu
 * tiên còn trống. Nó tiết kiệm chỗ rất giỏi — và nó chính là cái máy sinh ra lời phàn nàn trên.
 * Hai sự thật, đo được trong mã:
 *
 *   ① Thứ tự VẼ THẬT (cả khung xem trước lẫn file ra) là THỨ TỰ MẢNG `state.overlays`:
 *      `VideoPlayer` chạy `for (const ov of overlaysRef.current)`, `mediaExportService` chạy
 *      `for (const overlay of library.overlays)` — sau đè lên trước. Không ai đọc `startTime`
 *      để xếp chồng cả.
 *   ② Nhưng LANE thì xếp hàng theo `startTime`, và hàng 0 nằm trên cùng màn hình.
 *
 * Nên màn hình và máy nói hai chuyện khác nhau: người dựng đọc lane «lớp bắt đầu sớm nhất ở trên
 * cùng» rồi ngạc nhiên vì khung hình vẽ ra một thứ khác. Sửa đúng chỗ sai: LANE phải kể đúng thứ
 * tự chồng THẬT, và thứ tự chồng thật phải là thứ người dùng đổi được.
 *
 * LUẬT MỚI, HAI DÒNG: hàng = HẠNG CHỒNG, một hàng một lớp, hàng 0 (trên cùng màn hình) là lớp
 * VẼ SAU CÙNG — tức lớp nằm trên cùng khung hình. Vì thứ tự chồng CHÍNH LÀ thứ tự mảng
 * `state.overlays` (không thêm trường nào vào `OverlayItem`, không đụng `projectSchema`, và
 * đường vẽ lẫn đường xuất đã đọc đúng nó sẵn), hàng của phần tử thứ `i` là `n - 1 - i`.
 *
 * GIÁ PHẢI TRẢ, NÓI THẲNG: hai overlay KHÔNG trùng giờ nay chiếm hai hàng thay vì một, nên lane
 * cao thêm 44 px mỗi lớp. Đó đúng là cách CapCut/Premiere vẽ track overlay, và nó là điều kiện
 * để kéo–thả đổi thứ tự có nghĩa: một hàng chứa hai lớp thì kéo vào hàng ấy không trả lời được
 * câu «lớp nào trên». `timelineMinPx` vẫn đếm ĐÚNG số hàng đang vẽ nên sàn không bao giờ thấp
 * hơn thứ vẽ ra — bài học lỗi ① ngày 04/09 giữ nguyên hiệu lực.
 *
 * VÌ SAO Ở ĐÂY chứ không còn nằm inline trong `Timeline.tsx`: sàn timeline (`timelineMinPx`) và
 * lane vẽ phải trả lời CÙNG MỘT con số hàng, mà hai bên ở hai component khác nhau — đúng cái
 * bẫy mà cả file này sinh ra để chặn. `CutWorkspace` gọi được nó mà không phải dựng Timeline,
 * và gate soi được nó mà không phải dựng React.
 */
export function xepHangOverlay(
  overlays: readonly { id: string; startTime: number; duration: number; trackId?: string }[],
  /**
   * DANH SÁCH HÀNG (FC-2 mũi B6, 11/09 tối). BẮT BUỘC, không mặc định `[]` — một mặc định ở đây
   * là cách giấu đúng cái sai ta muốn bắt: người gọi quên truyền sẽ lặng lẽ nhận lưới một-hàng
   * và mọi hàng rỗng biến mất khỏi thước.
   */
  tracks: readonly { id: string; kind: string; hidden?: boolean }[],
): { hangCua: Map<string, number>; soHang: number; trackCuaHang: string[] } {
  const hangCua = new Map<string, number>();
  const ho = tracks.filter((t) => t.kind === 'overlay');
  const n = overlays.length;

  /* MỘT HÀNG OVERLAY DUY NHẤT ⇒ CÔNG THỨC CŨ, TỪNG SỐ MỘT. Đây là cửa giữ cho mọi dự án đang có
     và mọi cổng đang có không nhúc nhích: gốc = 0, c = n, s = i ⇒ hàng = n − 1 − i. */
  if (ho.length <= 1) {
    for (let i = 0; i < n; i += 1) hangCua.set(overlays[i].id, n - 1 - i);
    const id = ho[0]?.id ?? '';
    return { hangCua, soHang: Math.max(1, n), trackCuaHang: Array.from({ length: Math.max(1, n) }, () => id) };
  }

  /* NHIỀU HÀNG: mỗi hàng chiếm ÍT NHẤT một dòng kể cả khi rỗng — không thì không có chỗ nào để
     thả một lớp vào nó, và nút «Thêm một hàng» đẻ ra một thứ không với tới được.
     `state.overlays` đã được `sapLaiTheoTrack` sắp theo hàng (lớp của hàng DƯỚI đứng TRƯỚC), nên
     các lớp cùng hàng luôn liền nhau và phép gán dưới đây chỉ là đếm. */
  const cua = new Map<string, string[]>();
  for (const t of ho) cua.set(t.id, []);
  for (const ov of overlays) {
    const id = ov.trackId && cua.has(ov.trackId) ? ov.trackId : ho[ho.length - 1].id;
    cua.get(id)!.push(ov.id);
  }
  const trackCuaHang: string[] = [];
  for (const t of ho) {
    const ids = cua.get(t.id)!;
    const cao = Math.max(1, ids.length);
    // Trong một hàng, lớp CUỐI mảng là lớp TRÊN CÙNG — cùng chiều với công thức một-hàng.
    for (let k = 0; k < ids.length; k += 1) hangCua.set(ids[ids.length - 1 - k], trackCuaHang.length + k);
    for (let k = 0; k < cao; k += 1) trackCuaHang.push(t.id);
  }
  return { hangCua, soHang: trackCuaHang.length, trackCuaHang };
}

/**
 * THẢ VÀO HÀNG NÀO, VÀ ĐỨNG THỨ MẤY — phép đảo ĐẦY ĐỦ của `xepHangOverlay` (FC-2 mũi B6).
 *
* Một phép đảo «hàng → chỉ số trong mảng» chỉ trả lời được nửa câu («chỉ số nào trong mảng») và chỉ đúng khi
 * có ĐÚNG MỘT hàng. Từ lúc thước có nhiều hàng, một cú thả phải trả lời cả «hàng nào» — và hai
 * câu ấy phải ra từ CÙNG một phép, không thì kéo lên một hàng mà lớp lại nhảy xuống khối khác.
 *
 * Hàng RỖNG cũng thả vào được: khi ấy `chiSo` chính là điểm chèn của khối ấy.
 */
export function thaTheoHang(
  hang: number,
  overlays: readonly { id: string; trackId?: string }[],
  tracks: readonly { id: string; kind: string }[],
  trackCuaHang: readonly string[],
): { trackId: string; chiSo: number } {
  const ho = tracks.filter((t) => t.kind === 'overlay');
  const macDinh = ho[ho.length - 1]?.id ?? '';
  if (trackCuaHang.length === 0) return { trackId: macDinh, chiSo: 0 };
  const h = Math.max(0, Math.min(trackCuaHang.length - 1, Math.round(hang)));
  const trackId = trackCuaHang[h] ?? macDinh;

  // Bao nhiêu lớp nằm ở những hàng DƯỚI hàng đích — đó là điểm chèn của khối đích trong mảng.
  const duoi = ho.slice(ho.findIndex((t) => t.id === trackId) + 1).map((t) => t.id);
  const soDuoi = overlays.filter((ov) => duoi.includes(ov.trackId ?? macDinh)).length;
  const trongKhoi = overlays.filter((ov) => (ov.trackId ?? macDinh) === trackId).length;
  // Hàng con thứ mấy TRONG khối (0 = trên cùng của khối) ⇒ chỉ số đếm ngược, cùng chiều mảng.
  const gocHang = trackCuaHang.indexOf(trackId);
  const k = h - gocHang;
  return { trackId, chiSo: soDuoi + Math.max(0, Math.min(trongKhoi, trongKhoi - k)) };
}

/** The video lane. Never collapses — it is the reason the timeline exists. */
const LANE_VIDEO_H = 96;

/**
 * Hàng phụ đề — 36px (04/09: ô 28px `text-caption` + 8px đệm; bản 32px trước là ô 24px chữ 10px
 * `text-label-xs`, không đọc được một câu thoại), và KHÔNG có bản «rỗng» của nó.
 *
 * Hai lane kia thu về một dải nhãn khi trống vì dải ấy là đích thả; hàng phụ đề không nhận thả
 * gì nên nó biến mất hẳn thay vì thu nhỏ (lý lẽ đầy đủ ở `coPhuDe` trong `Timeline.tsx`). Vì thế
 * nó vào công thức dưới đây như một khoản CỘNG THÊM có điều kiện, không như một cặp cao/thấp.
 * Số này PHẢI bằng `PHU_DE_LANE_PX` của `Timeline.tsx` — gate `check:cut:phude:nung` khối Q đo.
 */
export const LANE_PHU_DE_H = 36;

/**
 * The timeline's own toolbar — SPLIT / UNDO / DELETE, the switches, the zoom.
 *
 * Measured off the running app rather than counted from the classes: `h-control-md` plus the row's
 * padding and its bottom hairline.
 *
 * ĐÂY CHỈ CÒN LÀ SỐ DỰ PHÒNG (05/09 đêm, rà C-01). Thanh công cụ là `<Toolbar wrap>`: ở 1440 lẫn
 * 1024 px nó RỚT THÀNH HAI HÀNG và cao 84 px, trong khi sàn vẫn cộng 52 ⇒ khu lane thấp hơn thứ
 * đang vẽ đúng 32 px, dải nhạc dưới cùng lộ nửa — chính lỗi ① 04/09 quay lại bằng cửa khác.
 * Một hằng số không thể đúng ở mọi bề rộng, nên `<Timeline>` ĐO thanh thật (`offsetHeight`, pixel
 * layout — không `getBoundingClientRect` vì số ấy đã nhân zoom) và đẩy qua `useCongCu.
 * timelineToolbarPx`; `CutWorkspace` truyền số đo ấy vào tham số thứ tư của `timelineMinPx`.
 * 52 chỉ dùng cho khung hình đầu (chưa có hộp để đo) và cho gate chạy jsdom (không có layout).
 */
export const TIMELINE_TOOLBAR_H = 52;

/**
 * The shortest the timeline may be drawn without clipping something the operator needs.
 *
 * A clipped Audio track is worse than a small stage — that precedence is deliberate and predates
 * this file — but a lane with nothing on it is not something to protect, and this is where that
 * distinction is finally made instead of assumed.
 *
 * HAI THAM SỐ ĐẦU LÀ SỐ HÀNG, KHÔNG PHẢI SỐ MÓN (đổi 04/09 chiều — xem khối «hai lane co giãn»
 * ở trên). Truyền số overlay/số bed vào đây là đúng KHI VÀ CHỈ KHI không món nào chồng giờ món
 * nào; ngày Đại ca xếp hai overlay trùng khoảng hay tách tiếng một clip đang có nhạc thì hai con
 * số ấy khác nhau, và sàn tính theo món là sàn thấp hơn thứ đang vẽ.
 */
export function timelineMinPx(
  soHangOverlay: number,
  soHangAudio: number,
  coPhuDe = false,
  /** Chiều cao THẬT của thanh công cụ (đo bởi `<Timeline>`); ≤ 0 / không hữu hạn ⇒ số dự phòng. */
  toolbarPx: number = TIMELINE_TOOLBAR_H,
): number {
  const toolbar = Number.isFinite(toolbarPx) && toolbarPx > 0 ? toolbarPx : TIMELINE_TOOLBAR_H;
  return (
    toolbar +
    RULER_H +
    caoLaneOverlay(soHangOverlay) +
    LANE_VIDEO_H +
    (coPhuDe ? LANE_PHU_DE_H : 0) +
    caoLaneAudio(soHangAudio)
  );
}

/**
 * Hệ số zoom CSS đang áp lên một phần tử (Shift+Cộng/Shift+Trừ toàn app đặt `zoom` trên <html>).
 *
 * `getBoundingClientRect`/`clientX` trả toạ độ ĐÃ nhân zoom, còn `offsetWidth`/`scrollLeft`/
 * `pixelsPerSecond` là pixel LAYOUT — trộn hai hệ mà không chia là mọi cú scrub/kéo/trim lệch
 * đúng bằng hệ số zoom (ở 120%, clip trượt xa con trỏ 20% quãng kéo). Tỉ số rect.width/offsetWidth
 * chính LÀ zoom hiệu dụng.
 */
export function uiZoomOf(el: HTMLElement | null): number {
  if (!el || el.offsetWidth <= 0) return 1;
  const ratio = el.getBoundingClientRect().width / el.offsetWidth;
  return Number.isFinite(ratio) && ratio > 0 ? ratio : 1;
}

/**
 * TRẦN của thanh kéo timeline — nửa còn lại của lỗi ① Đại ca báo 04/09 chiều («cần giới hạn lại
 * không được che»), và nó ở đây chứ không nằm inline trong `CutWorkspace.tsx` vì cùng một lẽ với
 * `timelineMinPx`: một con số quyết định lane có bị xén hay không thì phải soi được mà không phải
 * dựng cả vỏ app, và một file component export thêm non-component là Fast Refresh nạp lại cả trang.
 *
 * BA LUẬT, THEO ĐÚNG THỨ TỰ ƯU TIÊN NÀY:
 *   1. KHÔNG BAO GIỜ VƯỢT CÁI HỘP. `budgetPx` là `clientHeight` thật của `<main>`; trừ đi tay kéo
 *      là tất cả những gì khu timeline có. Bản cũ viết `Math.max(floorPx, …)` trần trụi, nên trên
 *      cửa sổ thấp một cái sàn 396 px trong một cái hộp 300 px THẮNG — và khu timeline tràn ra
 *      ngoài hộp, trùm lên khung xem trước. Đó là cái «che» thứ hai trong lời Đại ca.
 *   2. Trong cái hộp ấy, SÀN THẮNG SÀN NGƯỜI XEM. Một track Audio bị xén tệ hơn một sân khấu
 *      thấp: sân khấu thấp vẫn xem được, còn cái track thì không với tới được. Luật cũ, giữ nguyên.
 *   3. Còn lại thì nhường: `maxPx` (trần thẩm mỹ) và `playerMinPx` (sàn khung xem trước).
 */
export function tranTimelinePx(
  budgetPx: number,
  handlePx: number,
  playerMinPx: number,
  floorPx: number,
  maxPx: number,
): number {
  const tranCung = Math.max(0, budgetPx - handlePx);
  return Math.min(tranCung, Math.max(floorPx, Math.min(maxPx, tranCung - playerMinPx)));
}
