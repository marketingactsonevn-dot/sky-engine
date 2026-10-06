/**
 * GATE `check:cut:fcstate` — BỐN VẤN ĐỀ TRẠNG THÁI ĐẠI CA BÁO TRÊN BẢN CÀI «SKY Engine 3.3.dmg».
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * NÓ CANH GÌ
 * ══════════════════════════════════════════════════════════════════════════════════════════
 *  (1) HỘP «Điểm vào / ra nguồn» — «thỉnh thoảng bấm gì đó thì nó hiện ra, KHÔNG đóng được, và
 *      nội dung bị che/cắt nên không đọc được».
 *  (2) CLIP NHẬP VÀO PHẢI DÙNG ĐƯỢC NGAY — «phải chuột phải từng video chọn *Dùng cả video làm
 *      một clip* mới chọn/cắt được».
 *  (3)+(4) XOÁ CLIP = XOÁ KHỎI DỰ ÁN — «xoá hết clip mà preview vẫn chiếu video cũ, bấm Play vẫn
 *      chạy, và Remove Watermark vẫn thấy clip đã xoá».
 *  (5) BẢNG SỐ TRIM PHẢI NẰM TRONG KHUNG NHÌN (thêm 05/09, mục B2 của mũi RÀ ĐỒNG BỘ UI) —
 *      cùng tầng A, cùng lẽ: một hộp bật ra từ thẻ clip tràn khỏi khung của nó, chỉ khác trục.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * ⚠ GATE NÀY KHÔNG ĐO PIXEL — VÀ ĐÓ LÀ MỘT LỜI KHAI, KHÔNG PHẢI MỘT SƠ SUẤT (§I-bis mục 16)
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * jsdom KHÔNG chạy layout: `getBoundingClientRect()` trả 0, `max-height` không được giải. Nên
 * không một phép nào dưới đây phát biểu «hộp có nằm trong cửa sổ không» bằng cách hỏi DOM. Cách
 * chia việc:
 *
 *   · TẦNG A — SỐ HỌC ĐẶT HỘP chạy trên `popoverPlacement.ts`, một hàm THUẦN, được NẠP CHÍNH BỐN
 *     SỐ ĐO THẬT lấy trên trình duyệt thật ngày 28/08 (ghi ở đầu file ấy). Đây là chỗ phép thử
 *     ĐỎ ĐƯỢC: bản trước khi chữa không có hàm nào để hỏi — nó ghi thẳng `top-full` vào chuỗi
 *     class, và đó chính là lý do 76 gate xanh mà Đại ca vẫn thấy hộp bị cắt.
 *   · TẦNG B — HÀNH VI ĐÓNG/MỞ chạy trên DOM thật (jsdom) với chuỗi sự kiện của trình duyệt
 *     (`dom-that.ts`). «Đóng được không» là một câu hỏi về SỰ KIỆN, không về hình dạng, nên jsdom
 *     trả lời được đầy đủ.
 *   · Con số hình dạng SAU KHI CHỮA (đo lại trên trình duyệt thật cùng ngày, cửa sổ 1024×720,
 *     `--ui-zoom` 0,8): hộp 230,4 × 191,4 ở y 404,0…595,3 — **lật LÊN TRÊN** thẻ (thẻ ở
 *     601,6…671,5), dư 124,7 px tới mép dưới cửa sổ, cả năm nút kể cả HUỶ / ÁP DỤNG CẮT TỈA đều
 *     nằm trong màn hình. Trước khi chữa, cùng thao tác ở cửa sổ 1512×950: hộp tràn 131,4 px
 *     dưới mép cửa sổ và hai nút ấy nằm TRỌN bên ngoài.
 *
 * Chạy: npx tsx scripts/cut/verify-fc-state.ts   (nằm trong npm run check:cut)
 */

import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { bamTrai, chuotPhai, moMoiTruong } from './dom-that';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

let dem = 0;
const hong: string[] = [];
function check(ten: string, ok: boolean, chiTiet = ''): void {
  dem += 1;
  if (ok) console.log(`  ✓ ${ten}`);
  else {
    hong.push(`${ten}${chiTiet ? ` — ${chiTiet}` : ''}`);
    console.error(`  ✗ ${ten}${chiTiet ? ` — ${chiTiet}` : ''}`);
  }
}

/**
 * MÃ NGUỒN ĐÃ BÓC HẾT CHÚ THÍCH — bắt buộc cho mọi phép «quét chữ tìm lời gọi».
 *
 * Bản đầu của gate này đếm thẳng `promoteLoadedMaster(` trong `useLoadSource.ts`. Thử ĐỎ ngày
 * 29/08 cho thấy phép ấy KHÔNG ĐỎ ĐƯỢC: đem hai lời gọi ra comment (`//promoteLoadedMaster(id);`)
 * thì cửa nạp hết gọi hàm, bug (2) sống lại nguyên vẹn, mà số đếm vẫn ra 2 và gate vẫn xanh.
 * Một phép thử không đỏ được thì không phải phép thử — nó chỉ là một dòng ✓ cho vui.
 *
 * Kho này viết chú thích rất dài và hay NHẮC TÊN HÀM trong đó, nên đây không phải ca hiếm.
 * Bóc thô là ĐỦ VÀ ĐÚNG cho việc đang làm: ta chỉ đếm một ĐỊNH DANH riêng biệt, không phân tích
 * cú pháp. Ca mà cách bóc thô này hiểu sai — dấu `//` hay `/*` nằm TRONG một chuỗi ký tự — chỉ
 * làm ta bóc HỤT chứ không bóc THỪA phần chứa lời gọi, tức chỉ có thể làm phép chặt hơn.
 */
function boChuThich(ma: string): string {
  return ma.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/[^\n]*/g, ' ');
}

/** Probe tối thiểu nhưng đủ thật — cùng khuôn với `verify-multi-source.ts`. */
function probeOf(durationSec: number) {
  return { durationSec, startTimeSec: 0, sizeBytes: 1, formatName: 'mov,mp4', bitrateBps: 0, streams: [] };
}

const A = { path: '/tmp/fc-A.mp4', name: 'fc-A.mp4', sizeBytes: 111 };
const B = { path: '/tmp/fc-B.mov', name: 'fc-B.mov', sizeBytes: 222 };

async function main() {
  /* ════════════════════════════════════════════════════════════════════════════════════════
     TẦNG A · SỐ HỌC ĐẶT HỘP — nạp thẳng số đo thật của cái bug
     ════════════════════════════════════════════════════════════════════════════════════════ */
  console.log('\n═══ A · Chỗ đặt hộp bật ra (thuần — số đo thật của bug 28/08)\n');
  const { datHopClip } = await import('../../src/cut/components/Timeline/popoverPlacement');

  /* SỐ ĐO CỦA CÚ TÁI HIỆN, trình duyệt thật, cửa sổ 1512×950, `--ui-zoom` 0,9:
     thẻ clip 780,77…859,48 (client) · hộp 259,20 × 215,17 (layout) · cửa sổ 1512×950. */
  const NEO = { left: 217.55, top: 780.77, bottom: 859.48 };
  const HOP = { rong: 259.2, cao: 215.17 };
  const CUA_SO = { rong: 1512, cao: 950 };
  const ZOOM = 0.9;
  const DEM = 8;

  /* ĐỐI CHỨNG ĐỎ — LUẬT CŨ, tính lại bằng tay. `absolute top-full mt-2` đặt mép trên hộp ở
     `card.bottom + 8` (layout), tức mép dưới hộp ở (859,48/0,9) + 8 + 215,17 = 1178,1 layout px
     = 1060,3 client px… nhưng con số thật đo được là 1081,4 vì `mt-2` cũng bị zoom. Dù tính kiểu
     nào thì kết luận không đổi và đó mới là điều phép này khẳng định: LUẬT CŨ ĐẶT HỘP RA NGOÀI
     CỬA SỔ. Phép thử tự chứng minh mình đỏ được: nếu ai đó đưa `datHopClip` về luật cũ thì dòng
     ngay dưới đây đỏ. */
  const topCu = NEO.bottom / ZOOM + DEM;
  const tranCu = topCu + HOP.cao - CUA_SO.cao / ZOOM;
  check(
    `đối chứng: luật cũ (top-full) đẩy hộp ra ngoài cửa sổ — tràn ${tranCu.toFixed(1)} px layout`,
    tranCu > 100,
    `tràn ${tranCu.toFixed(1)}`,
  );

  const cho = datHopClip({ neo: NEO, hop: HOP, cuaSo: CUA_SO, zoom: ZOOM, dem: DEM });
  check('dưới không đủ chỗ ⇒ hộp LẬT LÊN TRÊN thẻ', cho.lat === true, JSON.stringify(cho));
  check(
    `mép dưới hộp nằm trong cửa sổ (${(cho.top + HOP.cao).toFixed(1)} ≤ ${(CUA_SO.cao / ZOOM - DEM).toFixed(1)} layout px)`,
    cho.top + HOP.cao <= CUA_SO.cao / ZOOM - DEM + 1e-6,
    `top ${cho.top.toFixed(1)}`,
  );
  check('mép trên hộp nằm trong cửa sổ', cho.top >= DEM - 1e-6, `top ${cho.top.toFixed(1)}`);
  check(
    'mép phải hộp nằm trong cửa sổ',
    cho.left + HOP.rong <= CUA_SO.rong / ZOOM - DEM + 1e-6,
    `left ${cho.left.toFixed(1)}`,
  );

  // Dưới CÓ chỗ ⇒ giữ nguyên nết cũ: bật xuống, đúng 8px dưới thẻ.
  const rong = datHopClip({
    neo: { left: 200, top: 100, bottom: 180 },
    hop: HOP,
    cuaSo: CUA_SO,
    zoom: ZOOM,
    dem: DEM,
  });
  check('dưới còn chỗ ⇒ KHÔNG lật, bật xuống như cũ', rong.lat === false, JSON.stringify(rong));
  check('bật xuống đúng 8px dưới thẻ', Math.abs(rong.top - (180 / ZOOM + DEM)) < 1e-6, `${rong.top}`);

  /* PHÉP CHIA `zoom` LÀ THẬT, KHÔNG PHẢI TRANG TRÍ — bẫy đã giết menu chuột phải một lần
     (ContextMenu.tsx: chuột phải tại (480,583) cho hộp hiện ở (384,466), lệch gần 120px). Cùng
     một đầu vào ở hai thang zoom PHẢI cho hai chỗ đặt khác nhau; xoá `/ zoom` là dòng này đỏ. */
  const zoom1 = datHopClip({ neo: { left: 400, top: 100, bottom: 180 }, hop: HOP, cuaSo: CUA_SO, zoom: 1, dem: DEM });
  const zoom09 = datHopClip({ neo: { left: 400, top: 100, bottom: 180 }, hop: HOP, cuaSo: CUA_SO, zoom: 0.9, dem: DEM });
  check('đổi --ui-zoom thì chỗ đặt đổi theo (phép chia zoom còn sống)', zoom1.left !== zoom09.left && zoom1.top !== zoom09.top,
    `${JSON.stringify(zoom1)} vs ${JSON.stringify(zoom09)}`);

  // Thẻ sát mép phải: hộp phải KÉO VÀO, không được thò ra ngoài.
  const mepPhai = datHopClip({
    neo: { left: 1480, top: 100, bottom: 180 },
    hop: HOP,
    cuaSo: CUA_SO,
    zoom: 1,
    dem: DEM,
  });
  check(
    'thẻ sát mép phải ⇒ hộp kéo vào trong cửa sổ',
    mepPhai.left + HOP.rong <= CUA_SO.rong - DEM + 1e-6 && mepPhai.left >= DEM,
    JSON.stringify(mepPhai),
  );

  // zoom = 0 (getComputedStyle trả rỗng ở jsdom / webview lạ) không được sinh Infinity.
  const zoom0 = datHopClip({ neo: NEO, hop: HOP, cuaSo: CUA_SO, zoom: 0, dem: DEM });
  check('zoom = 0 được coi là 1, không sinh NaN/Infinity', Number.isFinite(zoom0.left) && Number.isFinite(zoom0.top));

  /* ────────────────────────────────────────────────────────────────────────────────────────
     A-bis · BẢNG SỐ TRIM LUÔN NẰM TRONG KHUNG NHÌN (mũi RÀ ĐỒNG BỘ UI 05/09, mục B2)
     ────────────────────────────────────────────────────────────────────────────────────────
     Same layer and reason as LAYER A above: PURE arithmetic fed with REAL measurements from real
     Chrome (`--ui-zoom` = 1, `scrollLeft` = 0), because jsdom runs no layout and cannot answer «is
     the panel inside the pane».

     CỬ CHỈ ĐO: kéo mép PHẢI thẻ clip thứ hai ra 36 px. Bảng số rộng 297 px treo `right-0` vào
     một thẻ rộng 115 px (1440) / 88 px (1024), tức bảng dài hơn thẻ hơn gấp đôi.

       khung nhìn (toạ độ NỘI DUNG) = [scrollLeft, scrollLeft + clientWidth]
         1440×900 : [0, 1280]   (cột nhãn lane rộng 160 nằm NGOÀI pane, ở client x 0…160)
         1024×700 : [0,  864]
  */
  const { kepBangSoTrim } = await import('../../src/cut/components/Timeline/popoverPlacement');
  const BANG_RONG = 297; // offsetWidth đo được, cả bốn tổ hợp khổ × sáng/tối đều 297

  /* Hai cảnh THẬT: [tên, khungPhai, style.left của thẻ, style.width của thẻ]. Viền thẻ 1px
     (`clientLeft`) — `right-0` bám hộp-ĐỆM còn `style.left` là hộp-VIỀN. */
  const CANH: Array<[string, number, number, number]> = [
    ['1440×900', 1280, 79.4609, 115.461],
    ['1024×700', 864, 51.7766, 87.7766],
  ];
  for (const [ten, khungPhai, theTrai, theRong] of CANH) {
    const mepDau = theTrai + theRong - 1;
    const traiTho = mepDau - BANG_RONG; // chỗ bảng đậu khi KHÔNG kẹp

    /* ĐỐI CHỨNG ĐỎ, tính bằng tay ngay tại đây: luật cũ (`du` = 0) để bảng thò qua mép trái
       khung nhìn. Ai gỡ phép kẹp — cho `kepBangSoTrim` trả 0 — thì hai dòng dưới nó đỏ. */
    check(
      `${ten} · đối chứng: KHÔNG kẹp ⇒ bảng thò ${(-traiTho).toFixed(1)} px qua mép trái khung nhìn`,
      traiTho < -100,
      `trái ${traiTho.toFixed(2)}`,
    );

    const du = kepBangSoTrim({ khungTrai: 0, khungPhai, mepDau, ben: 'right', rong: BANG_RONG });
    const trai = traiTho + du;
    check(
      `${ten} · kẹp xong bảng nằm TRỌN trong khung nhìn (${trai.toFixed(1)}…${(trai + BANG_RONG).toFixed(1)} ⊂ 0…${khungPhai})`,
      trai >= -1e-6 && trai + BANG_RONG <= khungPhai + 1e-6,
      `du ${du.toFixed(3)} · trái ${trai.toFixed(2)}`,
    );
    /* LẬT chứ không CẮT: hết chỗ bên trái thì bảng trượt hẳn sang PHẢI mốc đang kéo — mép phải
       bảng vượt qua `mepDau` — chứ không bị thu hẹp hay xén chữ. */
    check(
      `${ten} · hết chỗ bên trái ⇒ bảng LẬT sang phải mốc, giữ nguyên bề ngang ${BANG_RONG} px`,
      du > 0 && trai + BANG_RONG > mepDau,
      `du ${du.toFixed(3)} · phải ${(trai + BANG_RONG).toFixed(2)} vs mốc ${mepDau.toFixed(2)}`,
    );
  }

  // Còn chỗ thì KHÔNG động vào: bảng phải đậu đúng mép đang kéo (§Q11), kẹp chỉ ra tay khi tràn.
  check(
    'giữa khung nhìn ⇒ du = 0, bảng đậu y nguyên vào mép đang kéo',
    kepBangSoTrim({ khungTrai: 0, khungPhai: 1280, mepDau: 700, ben: 'right', rong: BANG_RONG }) === 0 &&
      kepBangSoTrim({ khungTrai: 0, khungPhai: 1280, mepDau: 700, ben: 'left', rong: BANG_RONG }) === 0,
  );

  // Trim mép TRÁI sát cuối khung nhìn: bảng treo sang phải, phải KÉO VÀO chứ không thò ra.
  const traiMepPhai = kepBangSoTrim({ khungTrai: 0, khungPhai: 1280, mepDau: 1200, ben: 'left', rong: BANG_RONG });
  check(
    'trim mép trái sát mép phải khung ⇒ bảng kéo vào trong',
    1200 + traiMepPhai + BANG_RONG <= 1280 + 1e-6 && traiMepPhai < 0,
    `du ${traiMepPhai}`,
  );

  // Cuộn ngang: khung nhìn KHÔNG bắt đầu ở 0, phép kẹp phải theo `scrollLeft` chứ không theo số 0.
  check(
    'pane đã cuộn ⇒ kẹp theo scrollLeft, không theo mốc 0',
    kepBangSoTrim({ khungTrai: 500, khungPhai: 1780, mepDau: 600, ben: 'right', rong: BANG_RONG }) === 500 - (600 - BANG_RONG),
  );

  // Khung hẹp hơn cả bảng ⇒ MÉP TRÁI THẮNG (còn đọc được «vào … ra …», mất cái đuôi «+1.81s»).
  const hep = kepBangSoTrim({ khungTrai: 0, khungPhai: 200, mepDau: 150, ben: 'right', rong: BANG_RONG });
  check('bảng rộng hơn khung ⇒ mép TRÁI thắng, không mất hai con số đầu', 150 - BANG_RONG + hep === 0, `du ${hep}`);

  // Không tìm thấy pane (±Infinity) hoặc chưa đo được bề ngang ⇒ không kẹp, và không sinh NaN.
  check(
    'thiếu số đo ⇒ du = 0, không NaN/Infinity',
    kepBangSoTrim({ khungTrai: -Infinity, khungPhai: Infinity, mepDau: -104, ben: 'right', rong: 297 }) === 0 &&
      kepBangSoTrim({ khungTrai: 0, khungPhai: 1280, mepDau: -104, ben: 'right', rong: 0 }) === 0,
  );

  /* ════════════════════════════════════════════════════════════════════════════════════════
     TẦNG B · MỞ / ĐÓNG TRÊN DOM THẬT — không một phép nào ở đây nói về hình dạng
     ════════════════════════════════════════════════════════════════════════════════════════ */
  console.log('\n═══ B · Hộp «Điểm vào / ra nguồn»: mở ở đâu, đóng bằng gì (jsdom — KHÔNG đo pixel)\n');
  const { win } = moMoiTruong();
  const React = await import('react');
  const { act } = React;
  const { createRoot } = await import('react-dom/client');
  const { useStore } = await import('../../src/cut/store/useStore');
  const { SegmentCard } = await import('../../src/cut/components/Timeline/SegmentCard');

  const s0 = useStore.getState();
  s0.clearAll();
  s0.setSourceRef(A);
  s0.setProbe(probeOf(600));
  s0.loadSourceClip(A.name, 600);
  useStore.getState().splitSegmentAt(useStore.getState().segments[0].id, 120);
  const clip = useStore.getState().segments[1];
  check('dàn cảnh: một clip thật trên track', !clip.isSource && clip.endTime === 600);

  const host = win.document.createElement('div');
  win.document.body.appendChild(host);
  const root = createRoot(host);
  await act(async () => {
    root.render(React.createElement(React.StrictMode, null, React.createElement(SegmentCard, { segment: clip, index: 0, pixelsPerSecond: 2, viewLeftPx: 0, viewWidthPx: 0 })));
  });

  const nutSo = () =>
    host.querySelector('button.decoration-dotted') as HTMLElement | null;
  const hop = () => win.document.querySelector('[data-clip-popover]') as HTMLElement | null;

  check('nút số độ dài có trên thẻ (cửa cũ vẫn còn)', Boolean(nutSo()));
  await act(async () => {
    bamTrai(win, nutSo()!, { clientX: 5, clientY: 5 });
  });
  check('bấm số độ dài ⇒ hộp mở', Boolean(hop()));

  /* PORTAL RA `body` LÀ CÁI CHỮA «bị che/cắt»: chừng nào hộp còn là con cháu của thẻ clip thì nó
     còn nằm trong `div.cut-scroll` (`overflow-y: hidden`) và còn bị xén. Phép này ghim CƠ CHẾ
     sinh ra hình dạng — nó KHÔNG đo được rằng hộp thật sự nằm gọn trong cửa sổ (jsdom mù layout);
     phần ấy do TẦNG A và số đo trình duyệt thật ở đầu file gánh. */
  check('hộp đi qua portal, nằm THẲNG dưới <body> (không còn con của thẻ clip)',
    hop()?.parentElement === win.document.body, `cha: ${hop()?.parentElement?.tagName}`);
  check('hộp KHÔNG còn là con cháu của thẻ clip', !host.contains(hop() as Node));
  check('hộp mang position: fixed (thoát khỏi mọi khung cắt của tổ tiên)',
    hop()?.style.position === 'fixed', hop()?.style.position ?? '(rỗng)');
  check('hộp mang role="dialog" ⇒ bảng phím của Cut tự tránh đường (isDialogOpen)',
    hop()?.getAttribute('role') === 'dialog');

  /* BA ĐƯỜNG THOÁT. Trước khi chữa: Escape CHỈ chạy khi tiêu điểm còn nằm trong một trong hai ô
     nhập, bấm ra ngoài KHÔNG đóng, và nút HUỶ thì ở ngoài màn hình — tức là từ chỗ Đại ca đứng,
     KHÔNG có đường thoát nào. Mỗi phép dưới đây là một đường. */
  const dat = (el: Element | null) => (el as HTMLElement | null)?.focus?.();
  dat(hop()?.querySelector('button') ?? null); // tiêu điểm RỜI ô nhập — đúng ca đã hỏng
  await act(async () => {
    win.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  });
  check('Escape đóng hộp KỂ CẢ khi tiêu điểm đã rời ô nhập', !hop());

  await act(async () => {
    bamTrai(win, nutSo()!, { clientX: 5, clientY: 5 });
  });
  check('mở lại được', Boolean(hop()));
  await act(async () => {
    win.document.body.dispatchEvent(new win.MouseEvent('mousedown', { bubbles: true }));
  });
  check('bấm ra ngoài đóng hộp', !hop());

  await act(async () => {
    bamTrai(win, nutSo()!, { clientX: 5, clientY: 5 });
  });
  await act(async () => {
    win.dispatchEvent(new win.Event('scroll', { bubbles: true }));
  });
  check('cuộn timeline đóng hộp (hộp neo vào thẻ đang trôi — đứng yên là trỏ nhầm clip)', !hop());

  /* CỬA CỐ Ý — nửa còn lại của «vì sao nó tự hiện ra». Cửa cũ là một mục tiêu 12,1 × 18,0 px
     (0,94% diện tích thẻ) nằm cách tay nắm cắt tỉa 6,0 px layout; chuột phải là chỗ mọi hành động
     có chủ ý của thẻ này đã ở sẵn. */
  await act(async () => {
    chuotPhai(win, host.querySelector('[data-seg-id]') as Element, { clientX: 40, clientY: 20 });
  });
  const menu = win.document.querySelector('[role="dialog"]') as HTMLElement | null;
  check('chuột phải lên clip có mục mở bộ nhập điểm vào/ra',
    Boolean(menu?.querySelector('[data-open-time-editor]')));
  await act(async () => {
    (menu?.querySelector('[data-open-time-editor]') as HTMLElement)?.click();
  });
  check('mục ấy MỞ hộp thật', Boolean(hop()));
  await act(async () => {
    win.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  });

  /* HÀNG THÔNG TIN PHẢI CHỪA DẢI TAY NẮM. Ghim CLASS chứ không đo pixel (§I-bis mục 16): `pr-6` là
     24px, tay nắm là `w-2.5` = 10px, thẻ có `px-1` = 4px ⇒ khe danh nghĩa 18px layout (đo thật
     21,5). Ai hạ về `pr-3` là quay lại khe 6,0 px và bug tự-hiện-ra sống lại.

     SỬA PHÉP 09/09 — nó vừa ĐỎ OAN, và lý do đáng ghi. Bản cũ đòi nguyên chuỗi
     `py-1 pl-4 pr-6 text-ink-soft`, tức ghim luôn hai token KHÔNG liên quan gì tới lời hứa:
     `py-1` (khoảng đệm dọc) và `text-ink-soft` (màu chữ). Đợt thu gọn hàng thông tin đổi hàng ấy
     sang `flex h-6 … pl-4 pr-6` — `pl-4 pr-6` CÒN NGUYÊN, lời hứa không suy suyển một pixel, mà
     phép vẫn đỏ.
     Một phép ghim rộng hơn thứ nó bảo vệ sẽ đỏ ở mọi lần redesign hợp lệ, và mỗi lần như thế lại
     sinh áp lực NỚI nó ra — nới vài lần thì còn cái vỏ. Nay ghim ĐÚNG cặp lề ngang, cộng một phép
     ngược bắt `pr-3` quay lại. */
  const nguonThe = readFileSync(resolve(APP, 'src/cut/components/Timeline/SegmentCard.tsx'), 'utf8');
  check(
    'hàng thông tin dưới thẻ chừa dải tay nắm (`pl-4 pr-6`)',
    /\bpl-4 pr-6\b/.test(nguonThe),
    'không thấy cặp lề `pl-4 pr-6` trên hàng thông tin',
  );
  check(
    'và KHÔNG hạ về `pr-3` (khe 5,4px ⇒ bug «tự hiện ra một cái hộp» sống lại)',
    !/\bpl-4 pr-3\b/.test(nguonThe),
    'thấy `pl-4 pr-3` — khe tay nắm bị bóp lại',
  );
  check(
    'ba hộp bật ra không còn hộp nào tự neo bằng `absolute … top-full`',
    !/absolute left-0 top-full z-50 mt-2 w-72/.test(nguonThe),
  );

  /* THÁO THẺ TRƯỚC KHI SANG TẦNG C — BẮT BUỘC, KHÔNG PHẢI DỌN DẸP CHO ĐẸP.
     `SegmentCard` đăng ký vào `useStore`. Tầng C và D là phép thử THUẦN TRẠNG THÁI: chúng gọi
     `clearAll` / `loadSourceClip` / `deleteSegment` thẳng, ngoài `act()` — đúng và cố ý, vì
     không phép nào ở đó hỏi tới DOM. Nhưng chừng nào thẻ còn gắn, mỗi cú `set` ấy lại kéo theo
     một lượt vẽ React ngoài `act()`, và React 19 in một khối cảnh báo 8 dòng cho MỖI lượt: 66
     khối cho một gate 62 phép, tức tiếng ồn nhiều gấp đôi kết quả. Tháo ở đây cũng gỡ luôn năm
     listener trên `document`/`window` mà `HopClip` gắn — để lại chúng là các tầng sau gõ Escape
     hay cuộn thì đánh thức một component đã chết. */
  await act(async () => {
    root.unmount();
  });
  host.remove();

  /* ════════════════════════════════════════════════════════════════════════════════════════
     TẦNG C · NẠP XONG LÀ DÙNG ĐƯỢC NGAY
     ════════════════════════════════════════════════════════════════════════════════════════ */
  console.log('\n═══ C · Clip nhập vào phải dùng được ngay\n');
  const { buildExportPlan } = await import('../../src/cut/services/mediaExportService');
  const S = () => useStore.getState();

  S().clearAll();
  S().setSourceRef(A);
  S().setProbe(probeOf(600));
  // ĐÚNG THỨ TỰ CỦA `loadFrom`: thanh lên track TRƯỚC probe, nên nó ra đời với endTime 0.
  S().loadSourceClip(A.name, 0);
  check('nạp xong (chưa probe) ⇒ đúng một thanh master provisional', S().segments.length === 1 && S().segments[0].isSource === true);
  check('chưa có số đo ⇒ promoteLoadedMaster TỪ CHỐI (không bịa một «trọn video» chưa biết dài bao nhiêu)',
    S().promoteLoadedMaster() === false);

  const nhanTruoc = S().historyLabel;
  const undoTruoc = S().undoStack.length;
  S().updateSourceClipDuration(600);
  check('probe về ⇒ promoteLoadedMaster nhận', S().promoteLoadedMaster() === true);

  const clipMoi = S().segments[0];
  check('thanh master thành CLIP THẬT', clipMoi.isSource === false && clipMoi.isGroup !== true);
  check('clip phủ TRỌN video (0 → 600s)', clipMoi.startTime === 0 && clipMoi.endTime === 600);
  check('clip được TÍCH XUẤT (isRetained)', clipMoi.isRetained === true);
  check('clip được CHỌN SẴN — chuột không phải đi tìm nó', S().selectedSegmentId === clipMoi.id && S().selectedSegmentIds[0] === clipMoi.id);

  /* ĐÂY LÀ PHÉP TRẢ LỜI ĐÚNG LỜI PHÀN NÀN: trước hôm nay, hộp render đọc «0 clip — không có gì
     để ghi» ngay sau khi nạp một video 10 phút, vì `buildExportPlan` lọc bỏ `isSource`. */
  const plan = buildExportPlan({
    segments: S().segments,
    settings: S().cutSettings,
    sourceName: A.name,
    sourceDurationSec: 600,
    sources: S().sources.map((e) => ({ id: e.id, ref: e.ref, probe: e.probe })),
  });
  check('hàng đợi RENDER có đúng 1 clip ngay sau khi nạp (trước: 0)', plan.items.length === 1, `${plan.items.length}`);

  check('KHÔNG đẻ thêm một bước undo cho nguồn ĐẦU TIÊN (⌘Z không được trả về cái thanh vô dụng)',
    S().undoStack.length === undoTruoc, `${undoTruoc} → ${S().undoStack.length}`);
  check('nhãn lịch sử vẫn là nhãn của cú nạp', S().historyLabel === nhanTruoc, `${nhanTruoc} → ${S().historyLabel}`);

  // Nguồn THÊM VÀO: thăng cấp phải nhập vào cùng bước «Add source», không đẻ bước riêng.
  const idB = S().addSourceEntry(B)!;
  S().loadSourceClip(B.name, 0, { append: true, sourceId: idB });
  const undoSauThemB = S().undoStack.length;
  S().updateSourceMedia(idB, { url: null, probe: probeOf(60) });
  S().updateSourceClipDuration(60, idB);
  check('nguồn thêm vào cũng thành clip ngay', S().promoteLoadedMaster(idB) === true);
  check('nguồn thêm vào KHÔNG đẻ bước undo thứ hai (gộp vào «Add source»)',
    S().undoStack.length === undoSauThemB, `${undoSauThemB} → ${S().undoStack.length}`);
  check('hai clip, mỗi nguồn một cái', S().segments.filter((x) => !x.isSource).length === 2);

  /* NỬA WIRING — cửa nạp có THẬT SỰ gọi hàm này không. Phép này ĐỌC MÃ NGUỒN, không chạy nó: nó
     ghim DÂY NỐI chứ không ghim hành vi (hành vi đã ở mấy chục dòng trên). Nói rõ ra vì một phép
     quét chữ mà im lặng là một phép dễ bị tưởng nhầm là đã chạy thật. Đường vào của hộp thoại
     chọn file cần một `engine.pickSources()` thật nên không lái được từ node.
     ĐẾM TRÊN MÃ ĐÃ BÓC CHÚ THÍCH — xem `boChuThich`: đếm trên văn bản thô thì một lời gọi bị đem
     ra comment vẫn được tính, và cả phép này lẫn phép dưới đều hoá ra không đỏ được. */
  const nguonNap = boChuThich(readFileSync(resolve(APP, 'src/cut/hooks/useLoadSource.ts'), 'utf8'));
  const soLanGoi = (nguonNap.match(/promoteLoadedMaster\(/g) ?? []).length;
  check('cửa nạp gọi promoteLoadedMaster ở CẢ HAI nhánh (nạp nguồn đầu + thêm nguồn)',
    soLanGoi === 2, `thấy ${soLanGoi} lời gọi (đã bóc chú thích)`);
  /* Chiều ngược lại thì bóc chú thích còn NỚI phép ra, và cố ý: đường mở lại dự án ĐƯỢC PHÉP có
     một chú thích giải thích vì sao nó KHÔNG gọi — cấm là cấm lời gọi, không cấm lời giải thích. */
  check('KHÔNG ai gọi nó từ đường mở lại dự án (dự án đã lưu có quyền giữ nguyên thanh master)',
    !/promoteLoadedMaster/.test(
      boChuThich(readFileSync(resolve(APP, 'src/cut/services/projectFile.ts'), 'utf8')),
    ));

  /* ════════════════════════════════════════════════════════════════════════════════════════
     TẦNG D · XOÁ CLIP = XOÁ KHỎI DỰ ÁN
     ════════════════════════════════════════════════════════════════════════════════════════ */
  console.log('\n═══ D · Xoá clip = xoá khỏi dự án\n');
  const { sourcesInUse } = await import('../../src/cut/store/sources');

  S().clearAll();
  /* DÀN CẢNH PHẢI CÓ MỘT KHUNG XEM TRƯỚC ĐANG CHIẾU THẬT — `setVideoSource` + `setIsPlaying` +
     `setCurrentTime`, đúng bộ ba mà cửa nạp đặt (`useLoadSource` → `setVideoSource(url, …)`).
     Bản đầu của tầng D bỏ cả ba: nó chỉ `setSourceRef` + `setProbe` + `loadSourceClip`, nên
     `videoUrl` vốn đã `null`, `isPlaying` vốn đã `false`, `currentTime` vốn đã 0. Ba phép ĐẮT
     NHẤT của cả mũi — «preview TRỐNG», «bấm Play không còn chạy video cũ», «playhead về 0», tức
     ĐÚNG BA CÂU Đại ca báo — khi ấy xanh dù có `goNguonMoCoi` hay không. Thử ĐỎ 29/08 chứng minh:
     bỏ hẳn `goNguonMoCoi` khỏi `deleteSegment` mà ba dòng ấy vẫn ✓. Một phép chỉ đúng vì trạng
     thái ban đầu tình cờ trùng với kết quả mong đợi thì không canh được gì. */
  /* ĐÚNG THỨ TỰ CỦA CỬA NẠP THẬT (`useLoadSource.loadFrom`): `setVideoSource` TRƯỚC, rồi
     `setSourceRef`, rồi `setProbe`. Không phải chuyện thẩm mỹ — `setVideoSource` là đường THAY
     nguồn preview, nên nó đặt `probe: null` cho cả state lẫn entry đang preview. Gọi nó SAU
     `setProbe` là tự tay xoá số đo vừa đặt: entry còn `probe === null`, và ⌘Z sau này dựng lại
     gương từ `entry.probe?.durationSec ?? 0` nên trả về `videoDuration = 0`. Viết ngược thứ tự
     một lần trong lúc soạn tầng D này đã cho ra đúng một dòng ✗ trông y hệt một bug thật của
     `undo`. Phép thử phải đi qua CÙNG MỘT CỬA với người dùng, không thì nó đo cái cửa của nó. */
  S().setVideoSource('blob:fc-A', A.name, 600);
  S().setSourceRef(A);
  S().setProbe(probeOf(600));
  S().loadSourceClip(A.name, 600);
  S().splitSegmentAt(S().segments[0].id, 200);
  S().splitSegmentAt(S().segments.find((x) => x.timelineStart >= 200)!.id, 400);
  S().setCurrentTime(412);
  S().setIsPlaying(true);
  check('dàn cảnh: 3 clip trên MỘT nguồn', S().segments.length === 3 && S().sources.length === 1);
  check('dàn cảnh: preview ĐANG CHIẾU THẬT (có url, đang phát, playhead ở giây 412)',
    S().videoUrl === 'blob:fc-A' && S().isPlaying && S().currentTime === 412,
    JSON.stringify({ url: S().videoUrl, phat: S().isPlaying, t: S().currentTime }));

  S().deleteSegment(S().segments[0].id);
  check('xoá 1 trong 3 ⇒ nguồn Ở LẠI (chưa ai bảo bỏ video)', S().sources.length === 1 && S().segments.length === 2);
  check('gương preview không suy suyển', S().videoDuration === 600 && S().previewSourceId !== null);

  /* CHỌN clip cuối TRƯỚC KHI XOÁ — nếu không thì phép «không còn cái xác nào» tự sướng: mảng
     vốn đã rỗng thì xoá kiểu gì cũng xanh. Ctrl/⌘-click là đường sinh ra `selectedSegmentIds`
     + `selectionAnchorId`, tức đúng cặp trường đã sống sót cú xoá trên máy Đại ca. */
  S().deleteSegment(S().segments[0].id);
  const cuoi = S().segments[0].id;
  S().toggleSegmentInSelection(cuoi);
  S().selectSegmentRangeTo(cuoi);
  check('dàn cảnh: clip cuối ĐANG được chọn (có id trong vùng chọn nhiều + neo)',
    S().selectedSegmentIds.includes(cuoi) && S().selectionAnchorId === cuoi,
    JSON.stringify({ ids: S().selectedSegmentIds, neo: S().selectionAnchorId }));
  S().deleteSegment(cuoi);
  const sau = S();
  check('xoá clip CUỐI CÙNG ⇒ không còn segment nào', sau.segments.length === 0);
  check('… và nguồn bị gỡ khỏi danh sách nguồn', sau.sources.length === 0, `${sau.sources.length}`);
  check('… preview TRỐNG: videoUrl null', sau.videoUrl === null, String(sau.videoUrl));
  check('… videoDuration về 0 ⇒ không còn gì để phát', sau.videoDuration === 0, String(sau.videoDuration));
  check('… probe và sourceRef bị bỏ', sau.probe === null && sau.sourceRef === null);
  check('… previewSourceId null', sau.previewSourceId === null);
  check('… máy dừng phát (bấm Play không còn chạy video cũ)', sau.isPlaying === false);
  check('… playhead về 0', sau.currentTime === 0);
  /* CÁI XÁC TRONG VÙNG CHỌN — đo được trên trình duyệt thật trước khi chữa:
     `selectedSegmentIds: ['src_1c66…']` và `selectionAnchorId: 'src_1c66…'` sống sót cú xoá. */
  check('… KHÔNG còn id nào của clip đã chết trong vùng chọn nhiều',
    sau.selectedSegmentIds.length === 0, JSON.stringify(sau.selectedSegmentIds));
  check('… và neo chọn dải cũng được dọn', sau.selectionAnchorId === null, String(sau.selectionAnchorId));

  /* UNDO PHẢI TRẢ LẠI NGUỒN CÒN PHÁT ĐƯỢC (bất biến FC-02, 22/08): chính vì thế `goNguonMoCoi`
     KHÔNG thu hồi objectURL tại chỗ mà đẩy entry vào nghĩa địa cho `clearAll` thu hồi. */
  S().undo();
  check('⌘Z trả lại clip VÀ nguồn', S().segments.length === 1 && S().sources.length === 1);
  check('⌘Z trả lại gương preview (nguồn không được chết trước lịch sử)',
    S().videoDuration === 600 && S().previewSourceId !== null);

  // Đa nguồn: xoá hết clip của B thì chỉ B đi, A và preview của A ở lại.
  S().clearAll();
  S().setSourceRef(A);
  S().setProbe(probeOf(100));
  S().loadSourceClip(A.name, 100);
  S().promoteLoadedMaster();
  const idB2 = S().addSourceEntry(B)!;
  S().loadSourceClip(B.name, 0, { append: true, sourceId: idB2 });
  S().updateSourceMedia(idB2, { url: null, probe: probeOf(60) });
  S().updateSourceClipDuration(60, idB2);
  S().promoteLoadedMaster(idB2);
  check('dàn cảnh đa nguồn: 2 clip, 2 nguồn', S().segments.length === 2 && S().sources.length === 2);
  S().deleteSegment(S().segments.find((x) => x.sourceId === idB2)!.id);
  check('xoá clip của B ⇒ chỉ B rời danh sách nguồn', S().sources.length === 1 && S().sources[0].ref.name === A.name,
    S().sources.map((e) => e.ref.name).join(','));
  check('… A vẫn là preview, vẫn phát được', S().videoDuration === 100 && S().previewSourceId === S().sources[0].id);

  /* LƯỚI THỨ HAI cho mọi bảng liệt kê «clip của dự án» (hộp xoá watermark là ca đầu tiên). */
  console.log('─── sourcesInUse: lưới thứ hai cho các bảng liệt kê');
  const nguonGia = [
    { id: 'n1', ref: A, probe: null, url: null },
    { id: 'n2', ref: B, probe: null, url: null },
  ] as never as Parameters<typeof sourcesInUse>[0];
  check('nguồn không còn segment nào bị loại khỏi danh sách bày ra',
    sourcesInUse(nguonGia, [{ sourceId: 'n2' }] as never).map((e) => e.id).join(',') === 'n2');
  check('segment KHÔNG mang sourceId được tính cho nguồn chính (sources[0])',
    sourcesInUse(nguonGia, [{ sourceId: undefined }] as never).map((e) => e.id).join(',') === 'n1');
  check('không nguồn nào ⇒ mảng rỗng, không nổ', sourcesInUse([], []).length === 0);

  /* ═══ KHUNG XEM TRƯỚC SỐNG QUA LƯỢT ĐỔI WORKSPACE (31/08) ═════════════════════════════════
     Đại ca: «tôi đang chỉnh qua 16:9, sau đó tôi qua workspace khác làm, sau đó quay lại fast
     cut thì nó tự động chuyển về default là 9:16».
     9:16 là giá trị KHỞI TẠO của một dự án trống, không phải giá trị ĐẶT LẠI mỗi lần mount. Đổi
     workspace = gỡ cây React của tab Cut, nên phép thử ở đây là: đặt khung, gỡ cây, dựng lại. */
  console.log('─── khung xem trước: sống qua lượt gỡ/dựng lại cây React, và qua file dự án');
  {
    const { useStore: kho } = await import('../../src/cut/store/useStore');
    const React2 = await import('react');
    const { createRoot: taoGoc } = await import('react-dom/client');
    const { VideoPlayer } = await import('../../src/cut/components/VideoPlayer');
    const { buildProjectDocument, parseProjectDocument } = await import(
      '../../src/cut/services/projectSchema'
    );

    check('dự án trống mở ở 9:16 (mặc định vẫn nguyên)', kho.getState().previewFraming === '9:16');

    const oGoc = document.createElement('div');
    document.body.appendChild(oGoc);
    let goc = taoGoc(oGoc);
    await React2.act(async () => {
      goc.render(React2.createElement(React2.StrictMode, null, React2.createElement(VideoPlayer)));
    });
    await React2.act(async () => {
      kho.getState().setPreviewFraming('16:9');
    });
    // Gỡ cây = rời workspace. Bản cũ giữ khung trong `useState` của VideoPlayer nên nó chết ở đây.
    await React2.act(async () => {
      goc.unmount();
    });
    goc = taoGoc(oGoc);
    await React2.act(async () => {
      goc.render(React2.createElement(React2.StrictMode, null, React2.createElement(VideoPlayer)));
    });
    check(
      'đang 16:9 → rời workspace → quay lại: VẪN 16:9 (không tự về 9:16)',
      kho.getState().previewFraming === '16:9',
      kho.getState().previewFraming,
    );
    await React2.act(async () => {
      goc.unmount();
    });
    oGoc.remove();

    /* Phép trên đọc STORE; dòng này ghim NƠI GIÁ TRỊ SỐNG. Không có nó thì mai ai đó dựng lại
       một `useState` cục bộ trong VideoPlayer là lỗi ② quay lại nguyên vẹn mà gate vẫn xanh. */
    const nguonVP = readFileSync(`${APP}/src/cut/components/VideoPlayer.tsx`, 'utf8');
    check(
      'khung xem trước KHÔNG còn là useState cục bộ của VideoPlayer',
      !/useState<PreviewFraming>/.test(nguonVP) && nguonVP.includes('s.previewFraming'),
    );

    // …và sống qua cả lưu/mở dự án, nếu không thì mở lại một dự án 16:9 vẫn ra 9:16.
    const st2 = kho.getState();
    const tep = buildProjectDocument({
      sourceRef: st2.sourceRef,
      sources: st2.sources,
      tracks: st2.tracks,
      csvFileName: '',
      segments: st2.segments,
      overlays: st2.overlays,
      musicTracks: st2.musicTracks,
      cutSettings: st2.cutSettings,
      autoSnapping: st2.autoSnapping,
      mainTrackMagnet: st2.mainTrackMagnet,
      previewFraming: st2.previewFraming,
    });
    check('lưu dự án ghi khung xem trước vào file', tep.previewFraming === '16:9');
    check('mở lại đọc đúng khung ấy', parseProjectDocument(JSON.stringify(tep)).previewFraming === '16:9');
    const { previewFraming: _bo, ...thieuTruong } = tep as unknown as Record<string, unknown>;
    check(
      'file CŨ (chưa có trường này) rơi về 9:16 chứ không nổ',
      parseProjectDocument(JSON.stringify(thieuTruong)).previewFraming === '9:16',
    );
    check(
      'giá trị RÁC trong file bị chặn, không lọt vào store',
      parseProjectDocument(JSON.stringify({ ...tep, previewFraming: '3:2' })).previewFraming ===
        '9:16',
    );
  }

  /* ════════════════════════════════════════════════════════════════════════════════════════
     TẦNG G · CHỌN NHIỀU + KÉO NHÓM + DELETE CẢ VÙNG CHỌN — mũi THAY-KHỐI 06/09
     ════════════════════════════════════════════════════════════════════════════════════════
     Lệnh Đại ca: «tham khảo app mã mở… như CapCut». Tham chiếu đã đọc (khảo sát của mũi, nháp đã bỏ):
       · `@designcombo/timeline`: `selectionFullyContained: false` ⇒ khung CHẠM là chọn;
         `primaryMovingObjects` / `secondaryMovingObjects` = khối kéo theo khi cầm một thẻ đang chọn.
       · `use-editor-hotkeys.ts`: «backspace, delete → core.clip.remove(selectedIds)» (CẢ vùng chọn),
         «command+a → select(Object.keys(clips))» (ta đặt ở ⌘⇧A vì ⌘A đã là «GIỮ mọi clip»).
     Phần MẮT (khung vẽ ở đâu, Escape, Shift, bảng số trim theo tay) đo ở `check:cut:daorec` mục G.
     Ở đây là NGHĨA của store: tập id, neo, kẹp biên, MỘT mục hoàn tác — jsdom không cần layout.

     ĐỐI CHỨNG ĐỎ ĐÃ CHẠY THẬT (sửa vào mã rồi hoàn nguyên):
       · `moveSegments`: bỏ kẹp `Math.max(deltaSec, -somNhat)`  ⇒ G6 đỏ (clip rơi xuống âm)
       · `deleteSelectedSegments`: bỏ `beginHistoryTransaction`   ⇒ G11 đỏ (3 mục hoàn tác, ⌘Z trả 1)
       · `chonSegmentTheoKhung`: bỏ `return {}` khi tập không đổi ⇒ G3 đỏ (mảng mới mỗi khung)
       · `beginSegmentDrag`: bỏ nhận `memberIds`                 ⇒ G8 đỏ (khối chỉ còn clip đang cầm) */
  console.log('\n═══ G · Chọn nhiều + kéo nhóm + Delete cả vùng chọn (store)\n');
  {
    S().clearAll();
    S().setSourceRef(A);
    S().setProbe(probeOf(24));
    const srcG = S().sources[0].id;
    /** 6 clip × 4 s dồn khít 0…24 s; gọi lại trước mỗi cụm để cụm trước không dây sang cụm sau. */
    const dungLo = (them: Array<Record<string, unknown>> = []) => {
      useStore.setState({
        segments: [
          ...Array.from({ length: 6 }, (_, i) => ({
            id: `g-${i}`,
            tag: `Clip ${i + 1}`,
            startTime: i * 4,
            endTime: i * 4 + 4,
            timelineStart: i * 4,
            isRetained: true,
            overlayIds: [],
            musicIds: [],
            isSource: false,
            sourceId: srcG,
          })),
          ...them,
        ] as never,
        undoStack: [],
        redoStack: [],
        selectedSegmentIds: [],
        selectedSegmentId: null,
        selectionAnchorId: null,
      });
    };
    const ids = () => S().selectedSegmentIds.join(',');
    const thuTu = () => S().segments.map((x) => x.id).join(',');
    const viTri = (id: string) => S().segments.find((x) => x.id === id)?.timelineStart;
    /* Bật/tắt magnet TRƯỚC `dungLo`: công tắc ấy tự ghi một mục «Magnet on/off» vào lịch sử, và
       các phép đếm mục hoàn tác dưới đây phải đếm đúng việc mình làm, không đếm dàn cảnh. */
    const magnet = (bat: boolean) => { if (S().mainTrackMagnet !== bat) S().toggleMainTrackMagnet(); };
    magnet(true);

    // ── G1…G2 · ⌘⇧A ───────────────────────────────────────────────────────────────────────
    dungLo([
      { id: 'g-src', tag: 'nguồn', startTime: 0, endTime: 24, timelineStart: 24, isRetained: false,
        overlayIds: [], musicIds: [], isSource: true, sourceId: srcG },
    ]);
    S().selectAllSegments();
    check('G1 · ⌘⇧A chọn cả 6 clip theo thứ tự timeline, neo = clip đầu',
      ids() === 'g-0,g-1,g-2,g-3,g-4,g-5' && S().selectedSegmentId === 'g-0' && S().selectionAnchorId === 'g-0',
      JSON.stringify({ ids: ids(), neo: S().selectedSegmentId }));
    check('G2 · … thanh nguồn KHÔNG vào vùng chọn (nó không bao giờ được chọn-nhiều)',
      !S().selectedSegmentIds.includes('g-src'));

    // ── G3…G5 · khung chọn: chạm-là-chọn, không đổi thì không ghi, Shift cộng, neo ưu tiên ──
    dungLo();
    S().chonSegmentTheoKhung(['g-1', 'g-2'], false);
    const mangTruoc = S().selectedSegmentIds;
    check('G3a · khung chạm clip 2 và 3 ⇒ vùng chọn [g-1, g-2], neo = clip chạm sau cùng',
      ids() === 'g-1,g-2' && S().selectedSegmentId === 'g-2', JSON.stringify({ ids: ids(), neo: S().selectedSegmentId }));
    S().chonSegmentTheoKhung(['g-1', 'g-2'], false);
    check('G3 · cùng tập id ở khung hình kế ⇒ KHÔNG `set` (mảng giữ nguyên tham chiếu — 60 khung/s không đánh thức 200 thẻ)',
      S().selectedSegmentIds === mangTruoc);
    S().chonSegmentTheoKhung(['g-4'], true);
    check('G4 · Shift + khung ⇒ CỘNG vào vùng chọn cũ, neo cũ còn trong vùng thì giữ',
      ids() === 'g-1,g-2,g-4' && S().selectedSegmentId === 'g-2', JSON.stringify({ ids: ids(), neo: S().selectedSegmentId }));
    S().chonSegmentTheoKhung(['g-0', 'g-1'], false, 'g-0');
    check('G5a · neo ưu tiên (Escape trả vùng chọn cũ) được tôn trọng khi nó nằm trong tập',
      ids() === 'g-0,g-1' && S().selectedSegmentId === 'g-0');
    S().chonSegmentTheoKhung([], false);
    check('G5 · khung không chạm gì ⇒ vùng chọn rỗng, không còn neo',
      S().selectedSegmentIds.length === 0 && S().selectedSegmentId === null && S().selectionAnchorId === null);
    check('G5b · chọn không đi vào lịch sử (chọn không đổi file ra)', S().undoStack.length === 0);

    // ── G6…G7 · moveSegments: một quãng cho cả khối, kẹp biên trái, nhóm gộp đi trọn ────────
    magnet(false);
    dungLo();
    S().moveSegments(['g-1', 'g-3'], -10);
    check('G6 · dời khối rời {g-1, g-3} −10 s: kẹp để thành viên sớm nhất chạm 0 ⇒ g-1 0 s, g-3 8 s (cùng quãng −4)',
      viTri('g-1') === 0 && viTri('g-3') === 8 && viTri('g-0') === 0 && viTri('g-2') === 8,
      JSON.stringify({ g1: viTri('g-1'), g3: viTri('g-3') }));
    check('G6b · … là MỘT mục hoàn tác', S().undoStack.length === 1, `${S().undoStack.length}`);
    S().undo();
    check('G6c · ⌘Z trả cả hai về chỗ cũ', viTri('g-1') === 4 && viTri('g-3') === 12);
    useStore.setState({
      segments: S().segments.map((x) => (x.id === 'g-4' || x.id === 'g-5' ? { ...x, mergeGroupId: 'mg' } : x)),
    });
    S().moveSegments(['g-4'], 2);
    check('G7 · dời một thành viên nhóm gộp ⇒ cả nhóm đi (g-5 cũng +2): nhóm gộp là một khối, không kéo nửa',
      viTri('g-4') === 18 && viTri('g-5') === 22, JSON.stringify({ g4: viTri('g-4'), g5: viTri('g-5') }));
    S().moveSegments(['g-4'], 0);
    check('G7b · quãng 0 ⇒ không ghi gì (không mục hoàn tác rác)', S().undoStack.length === 1, `${S().undoStack.length}`);

    // ── G8…G10 · beginSegmentDrag nhận danh sách thành viên (khối rời, magnet bật) ──────────
    magnet(true);
    dungLo();
    S().beginSegmentDrag('g-1', ['g-1', 'g-3']);
    check('G8a · khối kéo = đúng danh sách thẻ đưa (vùng chọn ⌘-click rời: clip 2 + clip 4)',
      S().dragState?.memberIds.join(',') === 'g-1,g-3', JSON.stringify(S().dragState?.memberIds));
    S().updateSegmentDrag(0, 3);
    S().endSegmentDrag(true);
    check('G8 · thả ⇒ hai mảnh DỒN LẠI thành một khối ở chỗ thả, mọi clip dồn khít lại (như CapCut)',
      thuTu() === 'g-0,g-2,g-4,g-1,g-3,g-5' &&
        S().segments.map((x) => x.timelineStart).join(',') === '0,4,8,12,16,20',
      JSON.stringify({ thuTu: thuTu(), start: S().segments.map((x) => x.timelineStart) }));
    /* `historyLabel` của STATE là nhãn của việc vừa làm; các mục trong `undoStack` mang nhãn của
       trạng thái TRƯỚC đó (xem `recordHistory`). Đọc đúng chỗ, không đọc đỉnh ngăn xếp. */
    check('G8b · nhãn lịch sử nói đúng việc: «Reorder clips» (không phải «Reorder merge group»)',
      S().historyLabel === 'Reorder clips' && S().undoStack.length === 1,
      JSON.stringify({ hienTai: S().historyLabel, nganXep: S().undoStack.map((e) => e.historyLabel) }));
    S().undo();
    check('G8c · ⌘Z trả lại thứ tự cũ trong MỘT bước', thuTu() === 'g-0,g-1,g-2,g-3,g-4,g-5' && S().undoStack.length === 0);
    S().beginSegmentDrag('g-2', ['g-4', 'g-5']);
    check('G9 · danh sách KHÔNG chứa clip đang cầm ⇒ bỏ qua, khối = một mình nó (không kéo thứ người dựng không cầm)',
      S().dragState?.memberIds.join(',') === 'g-2', JSON.stringify(S().dragState?.memberIds));
    S().endSegmentDrag(false);
    S().beginSegmentDrag('g-2');
    check('G10 · không đưa danh sách ⇒ luật cũ nguyên vẹn: một mình (hoặc trọn nhóm gộp)',
      S().dragState?.memberIds.join(',') === 'g-2' && S().dragState !== null);
    S().endSegmentDrag(false);
    check('G10b · thả không commit ⇒ không mục hoàn tác', S().undoStack.length === 0 && S().dragState === null);

    // ── G11…G13 · Delete xoá CẢ vùng chọn, một ⌘Z trả lại tất cả ─────────────────────────
    dungLo();
    S().chonSegmentTheoKhung(['g-1', 'g-2', 'g-3'], false);
    const daXoa = S().deleteSelectedSegments();
    check('G11 · Delete với 3 clip đang chọn ⇒ xoá cả 3, vùng chọn sạch, thứ tự còn lại đúng',
      daXoa && thuTu() === 'g-0,g-4,g-5' && S().selectedSegmentIds.length === 0 && S().selectedSegmentId === null,
      JSON.stringify({ daXoa, thuTu: thuTu(), sel: S().selectedSegmentIds }));
    check('G11b · … magnet dồn khít lại: g-4 về 4 s, g-5 về 8 s', viTri('g-4') === 4 && viTri('g-5') === 8,
      JSON.stringify({ g4: viTri('g-4'), g5: viTri('g-5') }));
    check('G11c · … là MỘT mục hoàn tác (giao dịch), không phải ba', S().undoStack.length === 1, `${S().undoStack.length}`);
    S().undo();
    check('G11d · một ⌘Z trả lại cả ba clip', thuTu() === 'g-0,g-1,g-2,g-3,g-4,g-5', thuTu());
    dungLo();
    S().setSelectedSegmentId('g-0');
    check('G12 · một clip đang chọn ⇒ vẫn xoá như cũ (đường cũ không hỏng)',
      S().deleteSelectedSegments() === true && thuTu() === 'g-1,g-2,g-3,g-4,g-5');
    dungLo();
    check('G13 · không chọn gì ⇒ trả false, không đụng gì', S().deleteSelectedSegments() === false && S().segments.length === 6 && S().undoStack.length === 0);

    /* ══════════════════════════════════════════════════════════════════════════════════════
       G14…G21 · BA CỬA XOÁ, MỘT NGHĨA — mũi CHỌN-VÀ-PHÍM, 12/09
       ══════════════════════════════════════════════════════════════════════════════════════
       G11–G13 canh HÀM store (`deleteSelectedSegments`) mà KHÔNG cửa UI nào bị canh — và đó
       chính là lý do bug trôi: 06/09 chữa cửa PHÍM, còn nút XOÁ của thanh công cụ timeline viết
       thẳng `deleteSegment(selectedSegmentId)` (clip NEO) và mục XOÁ của menu chuột phải gọi
       `deleteSegment(segment.id)`. Quây 5 clip: phím Delete mất cả 5 (một ⌘Z trả lại 5), nút và
       menu mất ĐÚNG MỘT (một ⌘Z trả lại 1). Cùng một ý định, ba cửa, hai kết quả.

       Nên ở đây có HAI LOẠI phép, và thiếu loại nào cũng là vá nửa vời:
         · HÀNH VI của `xoaVungChon()` — cái nghĩa mà cả ba cửa nay gọi;
         · NGUỒN của hai cửa UI — buộc chúng vào đúng hàm ấy, vì nếu không thì cửa thứ tư (hoặc
           chính hai cửa này ở lượt refactor sau) lại trôi mà cả 171 gate vẫn xanh.

       ĐỐI CHỨNG ĐỎ ĐÃ CHẠY THẬT 12/09 (gieo lỗi, chạy lại gate, đọc số, hoàn nguyên — số phép đỏ
       là số ĐẾM ĐƯỢC, không phải số đoán):
         · trả `onClick` của nút XOÁ về `deleteSegment(selectedSegmentId)` và `hasAnySelection`
           về `Boolean(selectedSegmentId || …)`                       ⇒ 128/131, đỏ G18 · G19 · G20;
         · trả mục XOÁ của menu về `deleteSegment(segment.id)` suông   ⇒ 130/131, đỏ G21;
         · bỏ `beginHistoryTransaction`/`endHistoryTransaction` khỏi `deleteSelectedSegments`
                                                                      ⇒ đỏ G11c · G11d · G14b · G14c. */
    dungLo();
    S().chonSegmentTheoKhung(['g-1', 'g-2', 'g-3', 'g-4', 'g-5'], false);
    check('G14 · `xoaVungChon()` (cửa chung của phím · nút · menu) với 5 clip đang chọn ⇒ mất đủ 5',
      S().xoaVungChon() === true && thuTu() === 'g-0' && S().selectedSegmentIds.length === 0,
      JSON.stringify({ thuTu: thuTu(), sel: S().selectedSegmentIds }));
    check('G14b · … và là MỘT mục hoàn tác, không phải năm', S().undoStack.length === 1, `${S().undoStack.length}`);
    S().undo();
    check('G14c · một ⌘Z trả lại cả 5', thuTu() === 'g-0,g-1,g-2,g-3,g-4,g-5', thuTu());
    dungLo();
    S().setSelectedSegmentId('g-2');
    check('G15 · một clip đang chọn ⇒ vẫn xoá đúng clip ấy (đường cũ không hỏng)',
      S().xoaVungChon() === true && thuTu() === 'g-0,g-1,g-3,g-4,g-5', thuTu());
    dungLo();
    check('G16 · không chọn gì ⇒ trả false, không xoá, không ghi lịch sử',
      S().xoaVungChon() === false && S().segments.length === 6 && S().undoStack.length === 0);

    /* Cửa lớp phủ/nhạc của chuỗi ấy: `xoaVungChon` gánh luôn hai nhánh mà hook phím từng tự
       viết — nếu không thì nút XOÁ mất khả năng xoá một dòng chữ, tức mũi này gây thoái hoá. */
    dungLo();
    useStore.setState({
      overlays: [{ id: 'ov-1', type: 'text', text: 'x', startTime: 0, duration: 2,
        positionX: 50, positionY: 80, fontSize: 40, color: '#fff', opacity: 1 }],
      selectedOverlayId: 'ov-1',
    } as never);
    check('G17 · không có clip nào đang chọn nhưng có LỚP PHỦ đang chọn ⇒ xoá đúng lớp phủ ấy',
      S().xoaVungChon() === true && S().overlays.length === 0 && S().segments.length === 6,
      JSON.stringify({ overlays: S().overlays.length, segs: S().segments.length }));

    /* ── Nguồn của hai cửa UI: chúng phải gọi ĐÚNG hàm trên, không viết lại nghĩa ─────────── */
    const maTimeline = boChuThich(readFileSync(resolve(APP, 'src/cut/components/Timeline/Timeline.tsx'), 'utf8'));
    const maThe = boChuThich(readFileSync(resolve(APP, 'src/cut/components/Timeline/SegmentCard.tsx'), 'utf8'));
    check('[đối chứng dương] đọc được nguồn hai cửa UI', maTimeline.length > 10000 && maThe.length > 10000);
    check('G18 · nút XOÁ của thanh công cụ timeline gọi `xoaVungChon()`',
      /onClick=\{\(\) => xoaVungChon\(\)\}/.test(maTimeline));
    check('G19 · … và KHÔNG còn cửa UI nào tự viết `deleteSegment(selectedSegmentId)`',
      !/deleteSegment\(selectedSegmentId\)/.test(maTimeline));
    /* G20 hỏi CON SỐ ĐÃ LỌC, không hỏi «có nhắc tên mảng nào không» (siết 12/09). Bản trước đòi
       biểu thức chứa chữ `selectedSegmentIds`; đòi như thế là ghim ĐƯỜNG ĐI của sự thật, nên khi
       biểu thức đổi sang `mergeableCount` — thứ đọc chính mảng ấy nhưng ĐÃ LỌC thanh nguồn và
       hàng nhóm — gate đỏ oan trong khi mã vừa đúng hơn. Nay hỏi thẳng: nó phải đọc con số đã
       lọc, và phải KHÔNG đọc độ dài mảng thô. */
    const bieuThuc = maTimeline.replace(/\s+/g, ' ').match(/const hasAnySelection = [^;]*/)?.[0] ?? '';
    check('G20 · `hasAnySelection` (cái làm nút XOÁ sáng/xám) đọc CON SỐ ĐÃ LỌC — cùng nguồn với nút GỘP',
      /mergeableCount/.test(bieuThuc) && !/selectedSegmentIds\.length|selectedSegmentIdsLen/.test(bieuThuc),
      bieuThuc || '(không thấy)');
    check('G20b · nhãn nút XOÁ cũng in CON SỐ ĐÃ LỌC — nhãn và việc làm phải cùng một phép đếm',
      /mergeableCount > 1 \? `\$\{t\('Delete'\)\} \(\$\{mergeableCount\}\)`/.test(maTimeline.replace(/\s+/g, ' ')),
      maTimeline.replace(/\s+/g, ' ').match(/\{[^{}]*t\('Delete'\)[^{}]*\}/)?.[0] ?? '(không thấy)');
    check('G21 · mục XOÁ của menu chuột phải trên thẻ clip cũng đi qua `xoaVungChon()`',
      /xoaVungChon\(\)/.test(maThe));

    /* Trạng thái ĐO ĐƯỢC đã làm nút XOÁ xám trước mũi này: quây 5 rồi xoá riêng clip NEO thì
       `selectedSegmentId` về null mà 4 clip kia VẪN sáng viền. Biểu thức cũ trả false ở đây. */
    dungLo();
    S().chonSegmentTheoKhung(['g-1', 'g-2', 'g-3', 'g-4', 'g-5'], false);
    const neoCu = S().selectedSegmentId as string;
    S().deleteSegment(neoCu);
    check('G21b · xoá riêng clip NEO ⇒ còn 4 clip trong vùng chọn mà không còn neo (đây là trạng thái làm nút xoá chết)',
      S().selectedSegmentIds.length === 4 && S().selectedSegmentId === null,
      JSON.stringify({ ids: S().selectedSegmentIds, neo: S().selectedSegmentId }));
    check('G21c · … và ở đúng trạng thái ấy `xoaVungChon()` vẫn xoá được cả 4',
      S().xoaVungChon() === true && S().segments.filter((x) => !x.isSource).length === 1,
      thuTu());

    /* ── G21d/e · MỘT clip trong vùng chọn mà KHÔNG có neo (12/09) ────────────────────────────
       Trạng thái NGƯỢC của G21b, và nó để hở đúng cái lỗi G21b đi chữa: `deleteSelectedSegments`
       chỉ hành động khi số clip đã lọc > 1, nên vùng chọn CÒN ĐÚNG MỘT clip và không còn neo thì
       hàm trả `false` — nút XOÁ sáng (vì `hasAnySelection` đọc con số đã lọc) mà bấm không có gì
       xảy ra. Đúng luật «bấm cái nút không nên tồn tại», theo chiều xuôi. Ngưỡng nay là >= 1. */
    dungLo();
    S().chonSegmentTheoKhung(['g-1', 'g-2'], false);
    const neo2 = S().selectedSegmentId as string;
    S().deleteSegment(neo2);
    const truocD = S().segments.filter((x) => !x.isSource && !x.isGroup).length;
    check('G21d · còn ĐÚNG MỘT clip trong vùng chọn và KHÔNG còn neo',
      S().selectedSegmentIds.length === 1 && S().selectedSegmentId === null,
      JSON.stringify({ ids: S().selectedSegmentIds, neo: S().selectedSegmentId }));
    check('G21e · … và `xoaVungChon()` VẪN xoá được clip ấy (ngưỡng >= 1, không phải > 1)',
      S().xoaVungChon() === true
        && S().segments.filter((x) => !x.isSource && !x.isGroup).length === truocD - 1,
      `${truocD} → ${S().segments.filter((x) => !x.isSource && !x.isGroup).length}`);

    /* ══════════════════════════════════════════════════════════════════════════════════════
       G22…G26 · ĐÁNH DẤU GIỮ/BỎ ĂN CẢ VÙNG CHỌN — mũi CHỌN-VÀ-PHÍM, 12/09
       ══════════════════════════════════════════════════════════════════════════════════════
       `isRetained` là cờ `buildExportPlan` đọc để quyết clip nào được GHI RA ĐĨA. Trước mũi này
       `toggleSegmentRetain` map đúng MỘT id, nên quây 12 clip hỏng rồi bấm V là đúng 1 clip đổi
       cờ và 11 clip hỏng kia vẫn nằm trong hàng đợi render — trong khi cả 12 vẫn mang viền «đang
       chọn», tức màn hình không nói ra điều đó. Sửa ở STORE mở cùng lúc BỐN cửa (ô tick trên
       thẻ · bảng thuộc tính · hộp xác nhận · phím V) mà không thêm một nút hay một chuỗi nào.

       ĐỐI CHỨNG ĐỎ ĐÃ CHẠY THẬT 12/09: trả `toggleSegmentRetain` về bản cũ (`seg.id === id ?
       {...seg, isRetained: !seg.isRetained} : seg`) ⇒ đỏ ĐÚNG G22 · G22c · G23 — 1 clip đổi thay
       vì 4, hàng đợi xuất ra 5 thay vì 2, và vùng chọn pha trộn ra [false,false,false,true] thay
       vì bốn lần false. G22b và G24 XANH dưới bản cũ, và đó là ĐÚNG: chúng là hai phép đối chứng
       ÂM («đừng nuốt thứ ngoài vùng chọn»), bản cũ không nuốt gì nên chúng không được đỏ. */
    const { countExportUnits } = await import('../../src/cut/services/mediaExportService');
    const giu = (id: string) => S().segments.find((x) => x.id === id)?.isRetained;
    dungLo();
    check('[đối chứng dương] 6 clip đều đang GIỮ ⇒ hàng đợi xuất đếm 6',
      countExportUnits(S().segments) === 6, `${countExportUnits(S().segments)}`);
    S().chonSegmentTheoKhung(['g-1', 'g-2', 'g-3', 'g-4'], false);
    S().toggleSegmentRetain('g-2');
    check('G22 · quây 4 clip rồi lật cờ MỘT clip trong vùng ⇒ cả 4 đổi theo',
      [giu('g-1'), giu('g-2'), giu('g-3'), giu('g-4')].every((x) => x === false),
      JSON.stringify(S().segments.map((x) => `${x.id}:${x.isRetained}`)));
    check('G22b · … hai clip NGOÀI vùng chọn đứng yên', giu('g-0') === true && giu('g-5') === true);
    check('G22c · … hàng đợi xuất tụt 6 → 2 (cờ này là thứ quyết định file nào được ghi ra đĩa)',
      countExportUnits(S().segments) === 2, `${countExportUnits(S().segments)}`);
    check('G22d · … và là MỘT mục hoàn tác cho cả lô', S().undoStack.length === 1, `${S().undoStack.length}`);
    S().undo();
    check('G22e · một ⌘Z trả lại cả 4 cờ', [giu('g-1'), giu('g-2'), giu('g-3'), giu('g-4')].every((x) => x === true));

    /* GIÁ TRỊ TUYỆT ĐỐI, KHÔNG LẬT TỪNG CÁI: vùng chọn pha trộn phải về CÙNG một trạng thái —
       trạng thái mới của chính clip bị bấm. Lật từng cái trên 2 giữ / 2 bỏ thì vẫn ra 2/2, tức
       cử chỉ hứa một đằng làm một nẻo. */
    dungLo();
    useStore.setState({
      segments: S().segments.map((x) => (x.id === 'g-1' || x.id === 'g-3' ? { ...x, isRetained: false } : x)),
    } as never);
    S().chonSegmentTheoKhung(['g-1', 'g-2', 'g-3', 'g-4'], false);
    S().toggleSegmentRetain('g-2');
    check('G23 · vùng chọn PHA TRỘN (2 giữ / 2 bỏ) ⇒ cả 4 về cùng một trạng thái, theo clip bị bấm',
      [giu('g-1'), giu('g-2'), giu('g-3'), giu('g-4')].every((x) => x === false),
      JSON.stringify([giu('g-1'), giu('g-2'), giu('g-3'), giu('g-4')]));

    dungLo();
    S().chonSegmentTheoKhung(['g-1', 'g-2', 'g-3', 'g-4'], false);
    S().toggleSegmentRetain('g-0');
    check('G24 · [đối chứng ÂM] lật một clip NGOÀI vùng chọn ⇒ đúng mình nó đổi, 4 clip kia đứng yên',
      giu('g-0') === false && [giu('g-1'), giu('g-2'), giu('g-3'), giu('g-4')].every((x) => x === true),
      JSON.stringify(S().segments.map((x) => `${x.id}:${x.isRetained}`)));

    /* Chiều BẬT không bao giờ được tick thanh nguồn hay hàng nhóm — cùng luật `selectAllRetained`
       (chú thích useStore: SELECT_ALL từng tick master 6,5 GB và ghi lại 61/65 phút của nguồn
       dưới một tên file thứ tư). Ép hai thứ ấy vào mảng vùng chọn bằng tay: cửa chọn hôm nay đã
       lọc chúng, nhưng một id lạc vào mảng cũng không được biến thành lệnh ghi lại cả nguồn. */
    dungLo([
      { id: 'g-nhom', tag: 'Mục 1', startTime: 0, endTime: 24, timelineStart: 0, isRetained: false,
        overlayIds: [], musicIds: [], isSource: false, isGroup: true, sourceId: srcG },
      { id: 'g-src', tag: 'nguồn', startTime: 0, endTime: 24, timelineStart: 24, isRetained: false,
        overlayIds: [], musicIds: [], isSource: true, sourceId: srcG },
    ]);
    useStore.setState({
      segments: S().segments.map((x) => (x.id === 'g-1' ? { ...x, isRetained: false } : x)),
      selectedSegmentIds: ['g-1', 'g-nhom', 'g-src'],
      selectedSegmentId: 'g-1',
    } as never);
    S().toggleSegmentRetain('g-1');
    check('G25 · chiều BẬT trên vùng chọn có lẫn hàng nhóm + thanh nguồn ⇒ chỉ clip thật được tick',
      giu('g-1') === true && giu('g-nhom') === false && giu('g-src') === false,
      JSON.stringify({ clip: giu('g-1'), nhom: giu('g-nhom'), nguon: giu('g-src') }));
    check('G26 · … nhưng bấm THẲNG vào ô tick của hàng nhóm vẫn đổi được (nết cũ của cửa đơn, đã có hộp xác nhận riêng)',
      (() => { S().setSelectedSegmentId('g-nhom'); S().toggleSegmentRetain('g-nhom'); return giu('g-nhom') === true; })(),
      `${giu('g-nhom')}`);
  }

  console.log(
    `\n${hong.length === 0 ? '✓' : '✗'} FC-STATE — ${dem - hong.length}/${dem} phép thử` +
      (hong.length ? `\n\nĐỎ:\n  · ${hong.join('\n  · ')}` : ''),
  );
  if (hong.length) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
