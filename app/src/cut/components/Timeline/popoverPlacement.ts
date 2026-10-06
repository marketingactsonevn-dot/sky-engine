/**
 * CHỖ ĐẶT CHO HỘP BẬT RA CỦA MỘT CLIP — phép THUẦN, tách khỏi React để ĐO ĐƯỢC BẰNG SỐ.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO CÓ FILE NÀY (bug Đại ca báo trên bản cài 3.3, mũi FC-STATE vấn đề 1)
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Ba hộp bật ra của `SegmentCard` («Điểm vào / ra nguồn», «Không có trong video này», «Xuất
 * tiêu đề mục này?») đều neo bằng `absolute left-0 top-full` NGAY TRONG thẻ clip. Thẻ clip nằm
 * trong `div.cut-scroll` — một pane `overflow-x-auto overflow-y-hidden` — nên hộp bị pane CẮT
 * CỤT theo chiều dọc, và pane ấy lại chạm đúng đáy cửa sổ.
 *
 * SỐ ĐO THẬT, trình duyệt thật, 28/08 (cửa sổ 1512×950, `--ui-zoom` = 0,9, một clip ở lane
 * Video, mở hộp «Điểm vào / ra nguồn»):
 *
 *   · hộp   : 259,2 × 215,2 px, mép trên 866,2 → mép dưới **1081,4**
 *   · pane  : `.cut-scroll` đáy **950,0**   · cửa sổ: cao **950,0**
 *   · TRÀN  : **131,4 px = 61% chiều cao hộp** nằm ngoài cả pane lẫn cửa sổ
 *   · hai nút HUỶ / ÁP DỤNG CẮT TỈA ở y 1037,7…1062,9 — **TRỌN VẸN ngoài màn hình**
 *
 * Tức là: không đọc được nội dung (đúng lời Đại ca «bị che/cắt»), và không có nút nào để bấm
 * đóng (đúng lời «KHÔNG đóng được»). Đây là bẫy §I-bis-17 lặp lại ở một hộp con: thứ tràn ra
 * ngoài cửa sổ KHÔNG sinh thanh cuộn nào, nên không có dấu hiệu gì cho biết nó tồn tại.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO PHÉP NÀY THUẦN, KHÔNG NẰM TRONG COMPONENT
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * §I-bis mục 16: **jsdom KHÔNG chạy layout**, `getBoundingClientRect()` trả 0. Một gate mount thẻ
 * clip rồi hỏi «hộp có nằm trong cửa sổ không» là một gate NÓI DỐI. Nên số học đặt hộp sống ở
 * đây, thuần, và gate `check:cut:fcstate` nạp CHÍNH BỐN SỐ ĐO Ở TRÊN vào nó: hộp cao 215,2 dưới
 * một thẻ đáy 859,5 trong cửa sổ cao 950 thì phép này phải trả `lat: true` (bật lên trên) và một
 * `top` mà `top + cao ≤ 950 − đệm`. Bản trước khi chữa không có hàm nào để hỏi — nó ghi thẳng
 * `top-full` vào class, và đó chính là lý do không gate nào bắt được.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * HAI HỆ TOẠ ĐỘ — CHỖ ĐÃ LÀM CHẾT MENU CHUỘT PHẢI MỘT LẦN (xem `components/ui/ContextMenu.tsx`)
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Cả app chạy dưới `zoom: var(--ui-zoom)` trên `:root` (thang giao diện của Đại ca, đo được 0,9).
 * `position: fixed` **KHÔNG** thoát khỏi zoom của tổ tiên: khai `top: 480px` thì trình duyệt vẽ ở
 * 480 × 0,9 = 432px. Trong khi `getBoundingClientRect()` và `window.innerHeight` trả pixel **ĐÃ
 * nhân zoom**. Nên mọi số vào hàm này được quy về **pixel LAYOUT** (chia cho zoom) rồi mới tính,
 * và số trả ra là pixel LAYOUT — đúng hệ mà thuộc tính `left`/`top` đang nói. Trộn hai hệ là hộp
 * mọc lệch đúng bằng `(1 − zoom)` quãng đường, và triệu chứng người dùng thấy chỉ là «bấm trượt».
 * `offsetWidth`/`offsetHeight` vốn đã là pixel layout — KHÔNG chia lần nữa.
 */

/** Hộp neo (thẻ clip) — toạ độ CLIENT, tức đã nhân zoom. Nhận thẳng `getBoundingClientRect()`. */
export interface HopNeo {
  left: number;
  top: number;
  bottom: number;
}

export interface DauVaoDatHop {
  neo: HopNeo;
  /** Khổ hộp bật ra: `offsetWidth`/`offsetHeight`, tức pixel LAYOUT (chưa nhân zoom). */
  hop: { rong: number; cao: number };
  /** Khổ cửa sổ: `innerWidth`/`innerHeight`, pixel CLIENT. */
  cuaSo: { rong: number; cao: number };
  /** `zoom` của `:root`. 0 hoặc NaN được coi là 1 — không bao giờ chia cho 0. */
  zoom: number;
  /** Khe tối thiểu tới mép cửa sổ, pixel layout. */
  dem?: number;
  /** Khe giữa hộp và thẻ neo, pixel layout. Mặc định 8 = `mt-2` mà ba hộp đang dùng. */
  khe?: number;
}

export interface ChoDatHop {
  /** Cho `style.left`, pixel LAYOUT. */
  left: number;
  /** Cho `style.top`, pixel LAYOUT. */
  top: number;
  /** True khi hộp phải bật LÊN TRÊN thẻ vì dưới không đủ chỗ. */
  lat: boolean;
}

/** Mặc định 8px: cùng khe với mép mà `ContextMenu` dùng, để hai loại hộp bật ra không lệch nhau. */
const DEM_MAC_DINH = 8;
const KHE_MAC_DINH = 8;

function kep(v: number, thap: number, cao: number): number {
  // `cao < thap` xảy ra khi hộp rộng/cao hơn cả cửa sổ — khi ấy mép TRÊN/TRÁI thắng, vì cắt mất
  // phần đuôi còn đọc được phần đầu, còn kẹp ngược lại là cắt mất tiêu đề.
  if (cao < thap) return thap;
  return Math.min(Math.max(v, thap), cao);
}

/**
 * Chỗ đặt cho một hộp bật ra từ thẻ clip: dưới thẻ nếu vừa, không thì LẬT LÊN TRÊN, và luôn
 * kẹp vào trong cửa sổ.
 *
 * KHÔNG cố nhét hộp vào trong `.cut-scroll`: pane ấy chỉ cao 230px, thấp hơn cả hộp 215px cộng
 * khe — nhét vào là quay lại đúng cái bug. Hộp đi qua portal ra `body` với `position: fixed`, nên
 * khung ràng buộc đúng của nó là CỬA SỔ, không phải pane.
 */
export function datHopClip(dv: DauVaoDatHop): ChoDatHop {
  const zoom = Number.isFinite(dv.zoom) && dv.zoom > 0 ? dv.zoom : 1;
  const dem = dv.dem ?? DEM_MAC_DINH;
  const khe = dv.khe ?? KHE_MAC_DINH;

  // Quy MỌI số client về pixel layout — xem chú thích «hai hệ toạ độ» ở đầu file.
  const neoTrai = dv.neo.left / zoom;
  const neoTren = dv.neo.top / zoom;
  const neoDuoi = dv.neo.bottom / zoom;
  const cuaSoRong = dv.cuaSo.rong / zoom;
  const cuaSoCao = dv.cuaSo.cao / zoom;

  const { rong, cao } = dv.hop;

  const topDuoi = neoDuoi + khe;
  const topTren = neoTren - khe - cao;
  const vuaDuoi = topDuoi + cao <= cuaSoCao - dem;
  const vuaTren = topTren >= dem;

  /* Ưu tiên DƯỚI: hộp bật xuống là thứ mắt đang chờ, và nó không che chính thẻ vừa bấm. Chỉ lật
     lên khi dưới KHÔNG đủ chỗ mà trên thì đủ. Không chỗ nào đủ (thẻ ở giữa một cửa sổ thấp) thì
     chọn bên RỘNG HƠN rồi kẹp — thà hộp bị cửa sổ xén một ít còn hơn nằm trọn ngoài màn hình,
     và mép trên luôn còn nhìn thấy nên vẫn biết hộp đang mở. */
  const lat = vuaDuoi ? false : vuaTren ? true : neoTren > cuaSoCao - neoDuoi;
  const topChon = lat ? topTren : topDuoi;

  return {
    left: kep(neoTrai, dem, cuaSoRong - rong - dem),
    top: kep(topChon, dem, cuaSoCao - cao - dem),
    lat,
  };
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * BẢNG SỐ TRIM — CÙNG MỘT BỆNH, MỘT MÉP KHÁC (mũi RÀ ĐỒNG BỘ UI 05/09, mục B2)
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Bảng số hiện lúc kéo mép clip neo `right-0`/`left-0` vào THẺ CLIP. Thẻ hẹp hơn bảng thì mép
 * còn lại của bảng thò ra ngoài khung nhìn — cùng kiểu tràn với ba hộp bật ra ở trên, chỉ đổi
 * trục: ở đó là DỌC ra khỏi cửa sổ, ở đây là NGANG ra khỏi pane `.cut-scroll`.
 *
 * SỐ ĐO THẬT, Chrome thật do một người lái tự động điều khiển, 05/09 —
 * kéo mép PHẢI thẻ clip thứ hai (thẻ rộng 79 px, bảng rộng 297 px), cả nền sáng lẫn tối:
 *
 *   · 1440×900 : bảng ở x = **50**, mà pane timeline bắt đầu ở x = 160 (cột nhãn lane)
 *                ⇒ 110 px nằm DƯỚI cột nhãn, đọc được «0 RA 0:00:09.81 6s +1.81s»
 *   · 1024×700 : bảng ở x = **−6** ⇒ mất hẳn nửa trái, ngoài cả cửa sổ
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO PHÉP NÀY THUẦN, VÀ VÌ SAO NÓ CHỈ NHẬN SỐ LAYOUT
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Cùng hai lý do với `datHopClip`: (a) jsdom không chạy layout nên gate phải hỏi một HÀM chứ
 * không hỏi DOM (§I-bis mục 16); (b) nó nằm trong `paintTrim` — đường vẽ 60 fps — nên phép tính
 * phải là số học trần, không đọc DOM.
 *
 * KHÁC `datHopClip` ở HỆ TOẠ ĐỘ, và đó là chỗ dễ sai nhất: ở đây KHÔNG có phép chia zoom nào.
 * Mọi số vào đây đã là pixel LAYOUT theo hệ NỘI DUNG của pane cuộn — `scrollLeft`, `clientWidth`
 * và `card.style.left` đều là pixel layout, không nhân zoom. Trộn một `getBoundingClientRect()`
 * vào đây là lệch đúng `(1 − zoom)` quãng đường; nếu cần rect thì chia `uiZoomOf` TRƯỚC.
 */
export interface DauVaoKepBangSo {
  /** Mép trái khung nhìn, toạ độ NỘI DUNG = `pane.scrollLeft`. */
  khungTrai: number;
  /** Mép phải khung nhìn = `pane.scrollLeft + pane.clientWidth`. */
  khungPhai: number;
  /** Mép đang kéo (chỗ bảng đậu vào), toạ độ NỘI DUNG — mép hộp-đệm của thẻ, đã trừ viền. */
  mepDau: number;
  /** Mép nào đang kéo: `right` ⇒ bảng treo bên TRÁI mốc; `left` ⇒ treo bên PHẢI mốc. */
  ben: 'left' | 'right';
  /** Bề ngang bảng, pixel layout (`offsetWidth`). */
  rong: number;
}

/**
 * Trả `du` px cho `translateX` để bảng số nằm TRỌN trong khung nhìn ngang của timeline.
 *
 * KHÔNG cắt chữ và không thu hẹp bảng: bảng TRƯỢT. Khi mép trái hết chỗ, `du` dương đẩy bảng
 * sang phải — tức bảng tự LẬT sang bên kia mốc, đúng cái phải làm khi trim mép phải một clip
 * nằm sát đầu track. Còn chỗ thì `du` = 0 và bảng đậu y nguyên vào mép đang kéo (§Q11) — phép
 * kẹp chỉ ra tay khi thật sự tràn.
 *
 * Bảng rộng hơn cả khung nhìn thì MÉP TRÁI THẮNG: cùng lẽ với `kep()` ở trên — cắt mất đuôi
 * («+1.81s») vẫn còn đọc được điểm vào/ra, kẹp ngược lại là mất chính hai con số ấy.
 */
export function kepBangSoTrim(dv: DauVaoKepBangSo): number {
  const rong = Number.isFinite(dv.rong) && dv.rong > 0 ? dv.rong : 0;
  if (!Number.isFinite(dv.mepDau) || rong === 0) return 0;

  const trai = dv.ben === 'right' ? dv.mepDau - rong : dv.mepDau;
  const phai = trai + rong;

  /* `canTrai` = phải đẩy sang phải bao nhiêu mới hết thò trái (âm nếu đang dư chỗ).
     `canPhai` = còn được đẩy sang phải bao nhiêu trước khi thò phải (âm nếu đang tràn phải). */
  const canTrai = dv.khungTrai - trai;
  const canPhai = dv.khungPhai - phai;

  let du = 0;
  if (du > canPhai) du = canPhai; // tràn phải ⇒ kéo vào
  if (du < canTrai) du = canTrai; // tràn trái ⇒ đẩy ra, và mép trái là người thắng cuối
  return Number.isFinite(du) ? du : 0;
}
