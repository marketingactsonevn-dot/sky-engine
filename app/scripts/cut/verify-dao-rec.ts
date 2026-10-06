/**
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * GATE «LƯỠI DAO VÀ THANH REC» — `check:cut:daorec` (30/08/2026)
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 *
 * VÌ SAO CÓ FILE NÀY. Nguyên văn lời Đại ca 30/08:
 *
 *   «nếu chuột của tôi đang ở chế độ split để cut video, thì nó đang ko cho phép hiện thanh rec
 *    này và kéo thanh rec này hay magnet vào thanh rec khi chuột ở gần, khi cut mà ko đc những
 *    cái đó thì cut sẽ ko chính xác»
 *
 * BA đòi hỏi, và khảo sát cùng ngày cho thấy đằng sau chúng là BA lỗi KHÁC NHAU — mỗi cái một
 * cách chữa, nên mỗi cái một mục ở đây:
 *
 *   ① REC phải HIỆN.       Nó chưa bao giờ bị ẩn. Nó bị CHE: thẻ clip mang `hover:z-40`, thanh
 *                          REC là `z-30`, thẻ thì đặc — rê chuột lên clip là thẻ leo lên trên
 *                          và nuốt 87 px trên tổng 192 px chiều cao thanh REC, đúng đoạn cắt
 *                          ngang clip sắp cắt. Ở chế độ dao con trỏ LUÔN đứng trên clip.
 *   ② REC phải KÉO ĐƯỢC.   Một dòng `if (toolMode === 'blade') return;` chặn scrub trên TOÀN
 *                          pane, kể cả hàng thước — nơi không có gì để cắt.
 *   ③ NAM CHÂM phải HÚT.   Nó vẫn hút, đúng 8 px, từ 19/08. Nhưng không vẽ gì cả, nên «hít rồi»
 *                          và «trượt rồi» trông y hệt nhau ⇒ với người dựng là không có nam châm.
 *
 * ═══ VÌ SAO GATE NÀY CHẠY ĐƯỢC Ở jsdom DÙ §I-bis 16 NÓI jsdom MÙ ═════════════════════════════
 * §I-bis 16: jsdom KHÔNG chạy layout, nên «thẻ có che thanh REC không» là câu hỏi mà nó không
 * trả lời được — đo ở Chrome thật mới ra số. Gate này KHÔNG hỏi câu ấy. Nó hỏi câu ĐỨNG TRƯỚC
 * nó, câu quyết định câu trả lời kia: THỨ HẠNG z là bao nhiêu, ở CẢ HAI phía, đọc từ DOM mà hai
 * component thật vừa vẽ ra. Chrome đã trả lời phần hình học một lần rồi và số ấy chép ở đây:
 *
 *   ĐO Ở CHROME THẬT 30/08 (`npm run do:chrome`, WIN=1512,945, NCLIP=20, pps 16,914 px/s)
 *   ─────────────────────────────────────────────────────────────────────────────────────
 *   zPlayhead = "30" · zCard lúc nghỉ = "10" · ép class z-40 (mô phỏng hover) ⇒ zCard = "40"
 *   thẻ: bg rgb(27,27,35), opacity 1  ⇒ ĐẶC, không trong
 *   playhead x=532 nằm trong thẻ x 498→566 ⇒ đoạn bị che 87 px / 192 px
 *   KHÔNG tổ tiên nào giữa thẻ và cha chung tạo ngữ cảnh xếp chồng (transform none, opacity 1,
 *   filter none, isolation auto ở cả ba tầng) ⇒ 40 của thẻ đấu THẲNG với 30 của thanh REC
 *
 * Vì không có ngữ cảnh xếp chồng chen giữa, «thẻ che REC» ⟺ «z(thẻ) > z(REC)» — một bất đẳng
 * thức số học, và jsdom đếm số thì không mù. The Chrome measurement above was a one-off; the check
 * here runs EVERY time.
 *
 * ═══ ĐỐI CHỨNG ÂM ĐÃ CHẠY THẬT (bài học 30/08: gate không đỏ được thì gate đang canh nhầm chỗ) ═
 * Năm phép nghịch, chạy thật trên cây này rồi hoàn nguyên. Không cái nào để gate xanh:
 *
 *   | phép nghịch (sửa vào mã thật rồi chạy gate)                      | đỏ mấy phép | đỏ ở đâu |
 *   |------------------------------------------------------------------|-------------|----------|
 *   | ① `z-[45]` → `z-30` ở `Playhead`                                  |      2      | A2 · A5  |
 *   | ② bỏ `data-cut-ruler` khỏi hàng thước                             |      4      | B0 · B0b · B1 · B5 |
 *   | ② bỏ `&& !e.altKey` trong `handleTimelineMouseDown`               |      1      | B4       |
 *   | ③ bỏ `veXemTruocNhatCat` khỏi `handlePointerMove`                 |     10      | C5…C11 + 2 dàn cảnh |
 *   | ③ `bladeCutSnap` trả thẳng `rawSec` (gỡ nam châm khỏi lưỡi dao)   |      5      | C1×2 · C7 · C9 · C9b |
 *
 *   | ③ ngưỡng đổi sang GIÂY: `SNAP_THRESHOLD_PX / pps` → hằng `0.473` |      2      | C2(sâu) · C3 |
 *
 * Hai dòng cuối là một cặp có chủ ý và chúng canh HAI CHIỀU NGƯỢC NHAU. Gỡ nam châm ⇒ C1/C7/C9
 * đỏ («phải hít mà không hít»), C2/C3 vẫn xanh. Đổi ngưỡng sang giây ⇒ C2/C3 đỏ («không được hít
 * mà lại hít»), C1 vẫn xanh. Không có một dòng mã nào làm cả năm cùng xanh mà sai.
 *
 * ═══ MỤC D THÊM 30/08 — MŨI SOÁT-MẮT, sau khi soi lại bản sửa trên bằng CHUỘT THẬT ══════════
 * Ba đòi hỏi trên đã đúng. Nhưng lượt soi bằng `do:chrome` cho thấy BA DẤU HIỆU MỚI (vạch đứt ·
 * vạch vàng · REC đậm) HỨA ở những chỗ nhát cắt không bao giờ tới — bảng đo nguyên văn ở đầu
 * mục D. Hai nguyên nhân: tay trim nuốt cú bấm mà không hỏi công cụ, và nam châm không biết
 * `splitSegmentAt` từ chối chỗ nào nên vừa hút vào đó vừa vẽ lời hứa ở đó.
 *
 *   | phép nghịch (sửa vào mã thật rồi chạy gate, hoàn nguyên sau)      | đỏ mấy phép | đỏ ở đâu |
 *   |------------------------------------------------------------------|-------------|----------|
 *   | ① bỏ `if (toolMode === 'blade') return` ở tay trim                 |      1      | D4       |
 *   | ② bỏ `hopLe` khỏi lúc RÊ (lại hứa trong dải chết)                  |      2      | D2 · D2b |
 *   | ③ bỏ bộ LỌC mốc trong `bladeCutSnap` (nam châm hút vào mối nối)    |      4      | D2c · D3 · D3b · D4 |
 *   | ④ đổi công cụ chỉ dọn vạch đứt, bỏ quên vạch vàng                  |      1      | C13      |
 *   | ⑤ tay trim luôn vẽ `cursor-ew-resize`                              |      1      | D6       |
 *   | ⑥ `bladeCutRange` chép sàn 0,05 s thay vì hỏi `MIN_SEGMENT_SEC`    |      2      | D1 · D1b |
 *
 * ② và ③ canh hai chiều ngược nhau như cặp C1/C3 ở trên: ② là «hứa chỗ không cắt được», ③ là
 * «kéo nhát cắt vào chỗ không cắt được rồi im». D1 thì hỏi CHÍNH `splitSegmentAt` chứ không chép
 * con số của nó (§A-14), nên đổi sàn ở store là D1 tự tính lại chứ không xanh oan.
 *
 * Chạy: npx tsx scripts/cut/verify-dao-rec.ts     (nằm trong npm run check:cut → check:tatca)
 */

import { bamTrai, keoTha, moMoiTruong } from './dom-that';

const { win } = moMoiTruong();
const g: any = globalThis;
g.IS_REACT_ACT_ENVIRONMENT = false;
/* Cùng bộ vá môi trường của `verify-cong-viec.ts` / `do-muot.ts`, cùng lý do — Timeline dựng cả
   cây thật, và cây thật chạm vào <video>, rAF và hai số đo khung nhìn. */
win.HTMLMediaElement.prototype.pause = () => {};
win.HTMLMediaElement.prototype.load = () => {};
g.HTMLMediaElement = win.HTMLMediaElement;
win.Element.prototype.scrollTo = function () {};
win.requestAnimationFrame = (cb: any) => setTimeout(() => cb(Date.now()), 0);
win.cancelAnimationFrame = (id: any) => clearTimeout(id);
g.requestAnimationFrame = win.requestAnimationFrame;
g.cancelAnimationFrame = win.cancelAnimationFrame;
Object.defineProperty(win.HTMLElement.prototype, 'clientWidth', { get: () => 1400, configurable: true });
Object.defineProperty(win.HTMLElement.prototype, 'clientHeight', { get: () => 240, configurable: true });

const failures: string[] = [];
const check = (label: string, ok: boolean, detail = '') => {
  console.log(`  ${ok ? '✓' : '✗'} ${label}${ok ? '' : ` — ${detail}`}`);
  if (!ok) failures.push(label);
};

const tick = () => new Promise((r) => setTimeout(r, 0));
const nhip = async () => {
  await tick();
  await tick();
};

/** Lô thử: 6 clip × 4 s = 0…24 s. Đủ chỗ cho mọi nhát cắt, đủ nhỏ để gate chạy dưới một giây. */
const SO_CLIP = 6;
const CLIP_SEC = 4;
/** Playhead đứng giữa `seg-3` (12 → 16 s). Cách hai mép 2 s, xa hơn mọi ngưỡng thử bên dưới. */
const PLAYHEAD_SEC = 14;
const CLIP_THU = 3;

const A = { path: '/tmp/nguon-A.mp4', name: 'nguon-A.mp4', sizeBytes: 111 };

/**
 * MỘT TOKEN z CỦA TAILWIND, ĐỌC THÀNH SỐ — `z-30`, `z-[45]`, `hover:z-40` đều tính.
 *
 * Đọc từ `className` mà component THẬT vừa vẽ ra, không phải từ một danh sách chép tay: đổi
 * `z-[45]` thành bất cứ con số nào khác là bất đẳng thức dưới kia tự tính lại.
 */
function docZ(el: Element | null): { goc: number[]; hover: number[] } {
  const goc: number[] = [];
  const hover: number[] = [];
  for (const token of String(el?.className ?? '').split(/\s+/)) {
    const m = /^(?:([a-z-]+):)?z-(?:\[(\d+)\]|(\d+))$/.exec(token);
    if (!m) continue;
    const so = Number(m[2] ?? m[3]);
    if (!m[1]) goc.push(so);
    else if (m[1] === 'hover') hover.push(so);
  }
  return { goc, hover };
}

/** Số px trong `translateX(123.4px)` — cách duy nhất đọc được vị trí một vạch trong jsdom. */
function docX(el: Element | null): number | null {
  const m = /translateX\(([-\d.]+)px\)/.exec((el as HTMLElement | null)?.style?.transform ?? '');
  return m ? Number(m[1]) : null;
}

const gan = (a: number, b: number, dung = 1e-6) => Math.abs(a - b) < dung;

async function main() {
  console.log('\n═══ LƯỠI DAO & THANH REC: hiện · kéo được · nam châm hút vào REC\n');

  const React = await import('react');
  const { createRoot } = await import('react-dom/client');
  const { useStore } = await import('../../src/cut/store/useStore');
  const { Timeline } = await import('../../src/cut/components/Timeline/Timeline');
  const { zoomToPixelsPerSecond } = await import('../../src/cut/components/Timeline/zoom');
  const { SNAP_THRESHOLD_PX } = await import('../../src/cut/components/Timeline/snapping');

  const host = win.document.createElement('div');
  win.document.body.appendChild(host);
  const root = createRoot(host);
  root.render(React.createElement(Timeline));
  for (let i = 0; i < 200 && host.querySelectorAll('*').length < 20; i += 1) await tick();

  /** Dựng lại lô clip sạch. Gọi trước mỗi mục để một nhát cắt của mục trước không dây sang mục sau. */
  const dungBan = async (zoom: number) => {
    const s = useStore.getState();
    s.clearAll();
    s.setSourceRef(A);
    s.setProbe({
      durationSec: SO_CLIP * CLIP_SEC,
      startTimeSec: 0,
      sizeBytes: 1,
      formatName: 'mov,mp4',
      bitrateBps: 0,
      streams: [],
    });
    const sourceId = useStore.getState().sources[0].id;
    useStore.setState({
      segments: Array.from({ length: SO_CLIP }, (_, i) => ({
        id: `seg-${i}`,
        tag: `Clip ${i + 1}`,
        startTime: i * CLIP_SEC,
        endTime: i * CLIP_SEC + CLIP_SEC,
        timelineStart: i * CLIP_SEC,
        isRetained: true,
        overlayIds: [],
        musicIds: [],
        isSource: false,
        sourceId,
      })) as never,
      undoStack: [],
      redoStack: [],
    });
    await nhip();
    /* ĐẶT ZOOM SAU KHI CÂY ĐÃ VẼ, VÀ ĐẶT LẠI CHO TỚI KHI NÓ CHỊU ĐỨNG YÊN.
       Timeline có luật TỰ-VỪA-KHUNG (`quyetDinhTuVuaKhung`): mở một lô mới thì nó tự chọn zoom
       cho vừa bề rộng khung, và chỉ nhả tay khi thấy người dùng đổi zoom. Đặt zoom TRƯỚC lượt vẽ
       ấy là bị nó ghi đè ngay, và mọi phép px bên dưới sẽ đo ở một thang khác thang mình tưởng —
       đúng cái bẫy đã làm lượt chạy đầu của gate này đỏ 9 phép. */
    for (let i = 0; i < 4 && useStore.getState().timelineZoom !== zoom; i += 1) {
      useStore.getState().setTimelineZoom(zoom);
      await nhip();
    }
    useStore.getState().setCurrentTime(PLAYHEAD_SEC);
    useStore.getState().setToolMode('blade');
    await nhip();
    return zoomToPixelsPerSecond(useStore.getState().timelineZoom);
  };

  await dungBan(100);
  check(
    `Timeline mount được với ${SO_CLIP} thẻ clip`,
    host.querySelectorAll('[data-seg-id]').length === SO_CLIP,
    `${host.querySelectorAll('[data-seg-id]').length} thẻ`,
  );

  /* pps ĐỌC HAI ĐƯỜNG ĐỘC LẬP RỒI ĐỐI CHIẾU (§A-14 — một số đo không được nuôi lại chính nó):
     đường 1 là hàm đường cong zoom, đường 2 là VỊ TRÍ THẬT mà thanh REC được vẽ ra. Nếu
     `pixelsPerSecond` của Timeline bị chặn trần (`MAX_TIMELINE_WIDTH_PX`) hay luật tự-vừa-khung
     giành lại được zoom thì hai đường lệch nhau và gate nói ra NGAY, thay vì mọi phép px bên
     dưới lặng lẽ đo ở một thang khác. */
  const ppsRong = zoomToPixelsPerSecond(100);
  const recEl = () => host.querySelector('[data-cut-playhead]');
  check(
    `thang đo khớp hai đường: pps = ${ppsRong.toFixed(3)} px/s (zoom rộng, timelineZoom = ${useStore.getState().timelineZoom})`,
    gan(docX(recEl()) ?? -1, PLAYHEAD_SEC * ppsRong, 1e-3),
    `REC vẽ ở ${docX(recEl())}, đường cong zoom nói ${(PLAYHEAD_SEC * ppsRong).toFixed(3)}`,
  );

  // ══════════════════════════════════════════════════════════════════════════════════════════
  // A · ĐÒI HỎI ① — THANH REC PHẢI HIỆN, kể cả khi con trỏ đang đứng trên clip
  // ══════════════════════════════════════════════════════════════════════════════════════════
  console.log('\n─── A. REC HIỆN: thứ hạng z, đọc từ DOM của cả hai phía');
  const cardEl = host.querySelector(`[data-seg-id="seg-${CLIP_THU}"]`);
  const zRec = docZ(recEl());
  const zThe = docZ(cardEl);
  const zRecSo = zRec.goc[0];
  const zTheCaoNhat = Math.max(...zThe.goc, ...zThe.hover);
  console.log(
    `      z(REC)=${zRecSo} · z(thẻ) gốc=[${zThe.goc}] hover=[${zThe.hover}] ⇒ cao nhất ${zTheCaoNhat}`,
  );

  check('A1 · thanh REC có mặt trong DOM ở chế độ Split', Boolean(recEl()));
  check(
    `A2 · z(REC) = ${zRecSo} > z(thẻ lúc rê chuột) = ${zTheCaoNhat}`,
    Number.isFinite(zRecSo) && zRecSo > zTheCaoNhat,
    'thẻ clip đặc — hoà hay thua là nó CHE mất đoạn REC nằm trên chính clip sắp cắt (đo ở Chrome: 87/192 px)',
  );
  check(
    'A3 · thẻ có mang cú nhấc `hover:z-40` (nhiệm vụ thật từ v2.0.0: nổi trên HÀNG XÓM) — bản sửa không được hạ nó',
    zThe.hover.length > 0,
    'không còn token `hover:z-*` nào trên thẻ: nếu đã bỏ thì phép A2 mất đối thủ và trở thành phép tự sướng',
  );
  const guideEl = () => host.querySelector('[data-cut-snapguide]');
  useStore.getState().setSnapGuide(PLAYHEAD_SEC);
  await nhip();
  const zGuide = docZ(guideEl()).goc[0];
  check(
    `A4 · z(vạch vàng) = ${zGuide} > z(REC) = ${zRecSo}`,
    Number.isFinite(zGuide) && zGuide > zRecSo,
    'vạch vàng chồng đúng lên vạch xanh CHÍNH LÀ tín hiệu «cắt trúng REC» — chui xuống dưới là tín hiệu biến mất đúng lúc nó có nghĩa nhất',
  );
  useStore.getState().setSnapGuide(null);
  await nhip();

  /* Thẻ ĐANG KÉO (z-50) vẫn đứng trên thanh REC, và đó là CÓ CHỦ Ý: lúc ấy nó là vật đang bay
     khỏi mặt bàn. Ghim lại để không ai vô tình lật ngược. */
  useStore.getState().beginSegmentDrag(`seg-${CLIP_THU}`);
  await nhip();
  const zKeo = Math.max(...docZ(host.querySelector(`[data-seg-id="seg-${CLIP_THU}"]`)).goc);
  check(
    `A5 · thẻ ĐANG KÉO (z=${zKeo}) vẫn trên REC (${zRecSo}) — có chủ ý, và REC phải nằm HẲN giữa 40 và 50`,
    zKeo > zRecSo && zRecSo > zTheCaoNhat,
    `z kéo ${zKeo}, z REC ${zRecSo}, z hover ${zTheCaoNhat}`,
  );
  useStore.getState().endSegmentDrag(false);
  await nhip();

  // ══════════════════════════════════════════════════════════════════════════════════════════
  // B · ĐÒI HỎI ② — THANH REC PHẢI KÉO ĐƯỢC trong lúc vẫn cầm dao
  // ══════════════════════════════════════════════════════════════════════════════════════════
  console.log('\n─── B. REC KÉO ĐƯỢC: vùng quyết định, không phải khoảng cách');
  const rulerEl = host.querySelector('[data-cut-ruler]') as HTMLElement | null;
  const laneEl = host.querySelector('[data-lane="overlay"]') as HTMLElement | null;

  check('B0 · hàng thước tự khai `data-cut-ruler` (vùng KÉO REC hỏi được từ mã và từ gate)', Boolean(rulerEl));
  check(
    'B0b · hàng thước đổi con trỏ về `ew-resize` — người dựng NHÌN THẤY luật trước khi bấm',
    String(rulerEl?.className ?? '').includes('cursor-ew-resize'),
    `class: ${String(rulerEl?.className ?? '').slice(0, 120)}`,
  );

  /** Một cú bấm chuột trái đầy đủ, có `altKey`, tại một toạ độ — rồi thả ở window như thật. */
  const bamTai = async (el: Element | null, clientX: number, altKey = false, clientY = 8) => {
    if (!el) return;
    const init = { bubbles: true, cancelable: true, view: win, clientX, clientY, button: 0, buttons: 1, altKey };
    el.dispatchEvent(new win.PointerEvent('pointerdown', { ...init, pointerId: 1, isPrimary: true }));
    el.dispatchEvent(new win.MouseEvent('mousedown', init));
    await nhip();
    // Kết thúc cú scrub, nếu nó đã mở — không thì listener window còn sống và mục sau bị dây.
    win.dispatchEvent(new win.MouseEvent('mouseup', { ...init, buttons: 0 }));
    await nhip();
  };

  const doiCurrentTime = async (
    ten: string,
    el: Element | null,
    clientX: number,
    phaiDoi: boolean,
    altKey = false,
  ) => {
    useStore.getState().setCurrentTime(PLAYHEAD_SEC);
    await nhip();
    await bamTai(el, clientX, altKey);
    const sau = useStore.getState().currentTime;
    const mong = clientX / ppsRong;
    check(
      ten,
      phaiDoi ? gan(sau, mong, 1e-6) : gan(sau, PLAYHEAD_SEC, 1e-9),
      phaiDoi
        ? `currentTime = ${sau.toFixed(4)}, mong đợi ${mong.toFixed(4)} (clientX ${clientX} / ${ppsRong.toFixed(3)} px/s)`
        : `currentTime đã đổi ${PLAYHEAD_SEC} → ${sau.toFixed(4)}`,
    );
  };

  useStore.getState().setToolMode('blade');
  await nhip();
  await doiCurrentTime('B1 · DAO + bấm HÀNG THƯỚC ⇒ REC đi theo chuột', rulerEl, 300, true);
  await doiCurrentTime(
    'B2 · DAO + bấm CHỖ TRỐNG ngoài thước ⇒ REC ĐỨNG IM (hợp đồng 19/08 giữ nguyên)',
    laneEl,
    300,
    false,
  );
  await doiCurrentTime(
    'B3 · DAO + bấm THÂN CLIP (không Alt) ⇒ REC đứng im, cú bấm là nhát cắt',
    cardEl,
    300,
    false,
  );
  const soTruoc = useStore.getState().segments.length;
  await doiCurrentTime('B4 · DAO + Alt + bấm THÂN CLIP ⇒ REC đi theo chuột', cardEl, 300, true, true);
  check(
    'B4b · … và Alt KHÔNG cắt: số clip không đổi',
    useStore.getState().segments.length === soTruoc,
    `${soTruoc} → ${useStore.getState().segments.length}`,
  );

  useStore.getState().setToolMode('select');
  await nhip();
  await doiCurrentTime('B5 · MŨI TÊN + bấm hàng thước ⇒ vẫn scrub như xưa (không hỏng đường cũ)', rulerEl, 260, true);
  await doiCurrentTime('B6 · MŨI TÊN + bấm chỗ trống ⇒ vẫn scrub như xưa', laneEl, 260, true);

  // ══════════════════════════════════════════════════════════════════════════════════════════
  // C · ĐÒI HỎI ③ — NAM CHÂM HÚT NHÁT CẮT VÀO REC, VÀ NÓI RA RẰNG NÓ ĐÃ HÚT
  // ══════════════════════════════════════════════════════════════════════════════════════════
  console.log('\n─── C. NAM CHÂM: ngưỡng là PIXEL MÀN HÌNH, và nó phải nhìn thấy được');
  console.log(`      SNAP_THRESHOLD_PX = ${SNAP_THRESHOLD_PX}`);

  /**
   * Một nhát cắt bằng lưỡi dao, bấm LỆCH playhead `lechPx` pixel màn hình. Trả mốc cắt thật.
   *
   * Trong jsdom `getBoundingClientRect()` của thẻ trả toàn số 0, nên `clientX` chính là quãng
   * đường tính từ mép trái thẻ — đúng con số mà `secDuoiChuot` sẽ chia cho pps. Đó không phải
   * một mẹo vòng vo: nó là CÙNG phép tính mà Chrome chạy, chỉ khác gốc toạ độ.
   */
  const catLech = async (lechPx: number, zoom: number): Promise<number | null> => {
    const pps = await dungBan(zoom);
    const the = host.querySelector(`[data-seg-id="seg-${CLIP_THU}"]`);
    /* Thẻ phải THẬT SỰ có trên DOM: lane ảo hoá theo bề rộng khung, và ở zoom sâu quá thì
       `seg-3` bị cắt khỏi cây — lúc ấy cú `pointerdown` bắn vào `null`, không nhát cắt nào xảy
       ra, và mọi phép dưới đây sẽ đỏ với lý do «undefined» chứ không phải vì nam châm sai. Nói
       thẳng ra thay vì để người đọc log đoán. */
    if (!the) {
      check(`dàn cảnh zoom ${zoom}: thẻ seg-${CLIP_THU} phải còn trên DOM (lane ảo hoá đã nuốt nó)`, false);
      return null;
    }
    const clientX = (PLAYHEAD_SEC - CLIP_THU * CLIP_SEC) * pps + lechPx;
    the.dispatchEvent(
      new win.PointerEvent('pointerdown', {
        bubbles: true, cancelable: true, view: win, clientX, clientY: 8,
        button: 0, buttons: 1, pointerId: 1, isPrimary: true,
      }),
    );
    await nhip();
    const dau = CLIP_THU * CLIP_SEC;
    const cuoi = dau + CLIP_SEC;
    const bien = useStore
      .getState()
      .segments.map((s) => s.timelineStart)
      .filter((v) => v > dau + 1e-6 && v < cuoi - 1e-6);
    return bien.length ? bien[0] : null;
  };

  /* ZOOM SÂU = 128, KHÔNG SÂU HƠN, và con số ấy có lý do đo được: lane ẢO HOÁ theo bề rộng khung
     (1400 px ở bàn này). Ở zoom 160 thì pps = 420 px/s ⇒ khung chỉ nhìn thấy 3,3 s đầu timeline
     và thẻ `seg-3` (12→16 s) bị cắt khỏi cây — cú bấm rơi vào hư không và ba phép dưới đây đỏ vì
     một lý do CHẲNG LIÊN QUAN GÌ tới nam châm. Ở 128, pps = 75,7 px/s ⇒ khung thấy 18,5 s, thẻ
     còn nguyên, mà thang vẫn gấp 4,5 lần zoom rộng. */
  const ZOOM_SAU = 128;
  const ppsSau = zoomToPixelsPerSecond(ZOOM_SAU);
  check(
    `dàn cảnh hai đầu zoom: rộng ${ppsRong.toFixed(2)} px/s (8 px = ${(8 / ppsRong).toFixed(3)} s) · sâu ${ppsSau.toFixed(1)} px/s (8 px = ${(8 / ppsSau).toFixed(4)} s)`,
    ppsSau / ppsRong > 4,
    `tỉ lệ mới ${(ppsSau / ppsRong).toFixed(1)}× — hai đầu quá gần nhau thì phép C3 không chứng minh được gì`,
  );

  for (const [ten, zoom, pps] of [
    ['zoom RỘNG', 100, ppsRong],
    ['zoom SÂU', ZOOM_SAU, ppsSau],
  ] as const) {
    /* CÙNG MỘT SỐ PIXEL Ở CẢ HAI ĐẦU ZOOM — đây là cả lý do ngưỡng ghi bằng px chứ không bằng
       giây. Ở zoom rộng 7,5 px là gần nửa giây; ở zoom sâu cũng 7,5 px ấy là hai phần trăm giây.
       Nếu ai đó đổi ngưỡng về đơn vị giây thì đúng một trong hai cột dưới đây sẽ đỏ. */
    const gan8 = await catLech(7.5, zoom);
    check(
      `C1 · ${ten}: bấm lệch 7,5 px (< ${SNAP_THRESHOLD_PX}) ⇒ cắt ĐÚNG TUYỆT ĐỐI tại playhead`,
      gan(gan8 ?? -1, PLAYHEAD_SEC, 1e-9),
      `cắt tại ${gan8?.toFixed(6)}, playhead ${PLAYHEAD_SEC}`,
    );
    const xa = await catLech(12, zoom);
    check(
      `C2 · ${ten}: bấm lệch 12 px (> ${SNAP_THRESHOLD_PX}) ⇒ KHÔNG hít, cắt tại điểm bấm`,
      xa !== null && !gan(xa, PLAYHEAD_SEC, 1e-9) && gan(xa, PLAYHEAD_SEC + 12 / pps, 1e-6),
      `cắt tại ${xa?.toFixed(6)}, mong đợi ${(PLAYHEAD_SEC + 12 / pps).toFixed(6)}`,
    );
  }

  /**
   * C3 LÀ PHÉP ĐẮT NHẤT CỦA MỤC NÀY — nó là cái duy nhất phân biệt được «ngưỡng tính bằng PIXEL»
   * với «ngưỡng tính bằng GIÂY», và nó chỉ tồn tại được vì hai đầu zoom kia.
   *
   * Chọn một khoảng lệch nằm ĐÚNG GIỮA hai đơn vị, ở zoom sâu:
   *   · tính bằng GIÂY: 0,300 s — NHỎ hơn ngưỡng-giây của zoom rộng (8/16,92 = 0,473 s)
   *   · tính bằng PIXEL: 0,300 × 75,7 = 22,7 px — LỚN hơn 8 px
   * Nam châm đúng (pixel) ⇒ KHÔNG hít. Nam châm sai (ai đó thay 8 px bằng con số giây tương
   * đương của một mức zoom nào đó) ⇒ HÍT, và dòng này đỏ. Số lấy từ hai `pps` đo được ngay trên
   * chứ không gõ tay, nên đổi đường cong zoom thì nó tự tính lại.
   */
  const lechC3Sec = (SNAP_THRESHOLD_PX / ppsRong) * 0.63;
  const lechC3Px = lechC3Sec * ppsSau;
  const xaSau = await catLech(lechC3Px, ZOOM_SAU);
  check(
    `C3 · zoom SÂU: lệch ${lechC3Px.toFixed(1)} px (= ${lechC3Sec.toFixed(3)} s — DƯỚI ngưỡng-giây ${(SNAP_THRESHOLD_PX / ppsRong).toFixed(3)} s của zoom RỘNG) ⇒ vẫn KHÔNG hít`,
    xaSau !== null && !gan(xaSau, PLAYHEAD_SEC, 1e-9) && gan(xaSau, PLAYHEAD_SEC + lechC3Sec, 1e-6),
    `cắt tại ${xaSau?.toFixed(6)} — nếu bằng ${PLAYHEAD_SEC} thì ngưỡng đang tính bằng GIÂY, không bằng pixel màn hình`,
  );

  await dungBan(100);
  useStore.getState().toggleAutoSnapping();
  await nhip();
  check('dàn cảnh: công tắc SNAP đã TẮT', useStore.getState().autoSnapping === false);
  const tatSnap = await (async () => {
    const the = host.querySelector(`[data-seg-id="seg-${CLIP_THU}"]`);
    const clientX = (PLAYHEAD_SEC - CLIP_THU * CLIP_SEC) * ppsRong + 4;
    the?.dispatchEvent(
      new win.PointerEvent('pointerdown', {
        bubbles: true, cancelable: true, view: win, clientX, clientY: 8,
        button: 0, buttons: 1, pointerId: 1, isPrimary: true,
      }),
    );
    await nhip();
    const bien = useStore
      .getState()
      .segments.map((s) => s.timelineStart)
      .filter((v) => v > CLIP_THU * CLIP_SEC + 1e-6 && v < (CLIP_THU + 1) * CLIP_SEC - 1e-6);
    return bien.length ? bien[0] : null;
  })();
  check(
    'C4 · SNAP TẮT: lệch 4 px ⇒ KHÔNG hít (một công tắc, một chỗ tắt — nam châm của dao dùng chung bộ máy)',
    tatSnap !== null && !gan(tatSnap, PLAYHEAD_SEC, 1e-9),
    `cắt tại ${tatSnap?.toFixed(6)}`,
  );
  useStore.getState().toggleAutoSnapping();
  await nhip();
  check('dọn bàn: SNAP bật lại', useStore.getState().autoSnapping === true);

  // ── C5…C11 · CON MẮT: rê dao phải VẼ ra chỗ sắp cắt, và nói khi đã hít ────────────────────
  console.log('\n─── C(tiếp). Con mắt của nam châm: rê dao thì màn hình phải nói trước');
  await dungBan(100);
  const reDao = async (lechPx: number, altKey = false) => {
    const the = host.querySelector(`[data-seg-id="seg-${CLIP_THU}"]`);
    const clientX = (PLAYHEAD_SEC - CLIP_THU * CLIP_SEC) * ppsRong + lechPx;
    the?.dispatchEvent(
      new win.PointerEvent('pointermove', {
        bubbles: true, cancelable: true, view: win, clientX, clientY: 8,
        button: -1, buttons: 0, pointerId: 1, isPrimary: true, altKey,
      }),
    );
    await nhip();
    return clientX;
  };

  await reDao(0);
  check(
    'C5 · rê dao trên clip ⇒ có đường XEM TRƯỚC nhát cắt trong DOM (trước 30/08 nhát cắt là cú bấm mù hoàn toàn)',
    Boolean(host.querySelector('[data-cut-blade-preview]')),
  );
  check(
    'C6 · rê ĐÚNG trên playhead ⇒ `bladeCutSec` === `currentTime` tuyệt đối',
    useStore.getState().bladeCutSec === PLAYHEAD_SEC,
    `bladeCutSec = ${useStore.getState().bladeCutSec}`,
  );
  check(
    'C7 · … và vạch VÀNG bật lên đúng mốc đã hít (`snapGuideSec`)',
    useStore.getState().snapGuideSec === PLAYHEAD_SEC,
    `snapGuideSec = ${useStore.getState().snapGuideSec}`,
  );
  check(
    'C8 · … và thanh REC tự ĐẬM LÊN (w-0.5 → w-1) — dấu hiệu «đã hít» đọc được bằng đuôi mắt',
    String(recEl()?.className ?? '').split(/\s+/).includes('w-1'),
    `class REC: ${String(recEl()?.className ?? '')}`,
  );

  await reDao(6);
  check(
    'C9 · rê lệch 6 px (< ngưỡng) ⇒ VẪN hít: đường xem trước nằm đúng trên REC, không nằm dưới con trỏ',
    useStore.getState().bladeCutSec === PLAYHEAD_SEC,
    `bladeCutSec = ${useStore.getState().bladeCutSec}`,
  );
  const xPreview = docX(host.querySelector('[data-cut-blade-preview]'));
  check(
    'C9b · … và cái VẼ RA đúng bằng cái ĐÃ TÍNH (vạch không được trôi khỏi con số)',
    gan(xPreview ?? -1, PLAYHEAD_SEC * ppsRong, 1e-6),
    `vạch ở ${xPreview}, mong đợi ${(PLAYHEAD_SEC * ppsRong).toFixed(4)}`,
  );

  const xXa = await reDao(20);
  check(
    'C10 · rê lệch 20 px (> ngưỡng) ⇒ hết hít: vạch vàng TẮT, vạch xem trước theo con trỏ, REC mảnh lại',
    useStore.getState().snapGuideSec === null &&
      gan(useStore.getState().bladeCutSec ?? -1, xXa / ppsRong + CLIP_THU * CLIP_SEC, 1e-6) &&
      !String(recEl()?.className ?? '').split(/\s+/).includes('w-1'),
    `snapGuideSec = ${useStore.getState().snapGuideSec}, bladeCutSec = ${useStore.getState().bladeCutSec}`,
  );

  /* C11 LÀ PHÉP CHỐNG «HAI BỘ NAM CHÂM TRÔI KHỎI NHAU». Rê tới một chỗ, đọc con số màn hình vừa
     hứa, rồi bấm ngay tại đó và đối chiếu mốc cắt thật. Hai đường ấy đi qua `bladeCutSnap` — nếu
     ai đó tách chúng ra hai phép tính riêng thì đây là chỗ đỏ. */
  await dungBan(100);
  await reDao(5);
  const daHua = useStore.getState().bladeCutSec;
  const catThat = await catLech(5, 100);
  check(
    'C11 · cái RÊ hứa và cái BẤM làm là MỘT con số (một bộ nam châm duy nhất, không phải hai)',
    daHua !== null && catThat !== null && gan(daHua, catThat, 1e-9),
    `rê hứa ${daHua}, bấm ra ${catThat}`,
  );

  // ── C12…C13 · Dọn dẹp: vạch không được ở lại sau khi không còn nghĩa ─────────────────────
  await dungBan(100);
  await reDao(0);
  check('dàn cảnh: đang có vạch xem trước', useStore.getState().bladeCutSec !== null);
  /* React tổng hợp `onPointerLeave` từ cặp `pointerover`/`pointerout` nghe ở GỐC cây, chứ không
     nghe thẳng `pointerleave` (sự kiện ấy không nổi bọt nên không bao giờ tới gốc). Bắn
     `pointerout` có `relatedTarget` nằm NGOÀI thẻ là đúng thứ trình duyệt thật gửi khi con trỏ
     rời clip — bắn `pointerleave` thì handler không bao giờ chạy và gate xanh oan. */
  const the = host.querySelector(`[data-seg-id="seg-${CLIP_THU}"]`);
  the?.dispatchEvent(
    new win.PointerEvent('pointerout', {
      bubbles: true, cancelable: true, view: win, pointerId: 1,
      relatedTarget: win.document.body,
    }),
  );
  await nhip();
  check(
    'C12 · rê RA KHỎI clip ⇒ cả hai vạch tắt (vạch nói về một nhát cắt không còn ngắm ai)',
    useStore.getState().bladeCutSec === null && useStore.getState().snapGuideSec === null,
    `bladeCutSec = ${useStore.getState().bladeCutSec}, snapGuideSec = ${useStore.getState().snapGuideSec}`,
  );

  await reDao(0);
  check(
    'dàn cảnh: CẢ HAI vạch hiện lại',
    useStore.getState().bladeCutSec !== null && useStore.getState().snapGuideSec !== null,
  );
  useStore.getState().setToolMode('select');
  await nhip();
  check(
    /* MỞ RỘNG 30/08 (mũi SOÁT-MẮT): phép này vốn chỉ hỏi `bladeCutSec`, và đó là đúng CHỖ con
       bug nằm. Cú rê dao ghi CẢ HAI trường, effect dọn thì dọn một — đo bằng chuột thật trên
       `do:chrome`: rê dao lên REC rồi gõ `A` ⇒ vạch vàng ở lại 14 và SỐNG MÃI, qua ba lượt A/B
       và qua mọi cú rê sau đó (cầm mũi tên thì không còn ai ghi vào trường ấy để đẩy nó đi). */
    'C13 · BỎ DAO XUỐNG (phím A / Escape) ⇒ CẢ HAI vạch tắt NGAY, không đợi con chuột nhúc nhích',
    useStore.getState().bladeCutSec === null && useStore.getState().snapGuideSec === null,
    `bladeCutSec = ${useStore.getState().bladeCutSec}, snapGuideSec = ${useStore.getState().snapGuideSec}`,
  );

  await dungBan(100);
  await reDao(0, true);
  check(
    'C14 · giữ Alt trong lúc rê ⇒ KHÔNG vẽ vạch cắt (lúc ấy nút trái kéo REC, một vạch «sẽ cắt» là màn hình nói dối)',
    useStore.getState().bladeCutSec === null && useStore.getState().snapGuideSec === null,
    `bladeCutSec = ${useStore.getState().bladeCutSec}`,
  );

  // ══════════════════════════════════════════════════════════════════════════════════════════
  // D · ĐÒI HỎI ③, NỬA CÒN LẠI — LỜI HỨA PHẢI ĐÚNG BẰNG VIỆC LÀM (mũi SOÁT-MẮT, 30/08)
  // ══════════════════════════════════════════════════════════════════════════════════════════
  /*
   * Mục A/B/C ở trên canh ba đòi hỏi của Đại ca và chúng canh đúng. Nhưng lượt soi bằng CHUỘT
   * THẬT (`do:chrome`, WIN=1512,945, NCLIP=20, pps 16,914 px/s) tìm ra một tầng nữa: ba dấu
   * hiệu mới ấy HỨA ở những chỗ nhát cắt không bao giờ tới. Bảng đo nguyên văn, clip 12→16 s,
   * REC đặt đúng chỗ bấm, mỗi hàng là một cú bấm chuột thật:
   *
   *   REC   vạch đứt  REC đậm  cắt được?   con trỏ đang đứng trên
   *   12,05    có       có       KHÔNG     tay trim TRÁI
   *   12,10    có       có       KHÔNG     tay trim TRÁI
   *   12,19    có       có       KHÔNG     tay trim TRÁI
   *   12,50    có       có       KHÔNG     tay trim TRÁI      ← hợp lệ! chỉ bị tay trim nuốt
   *   15,50    có       có       KHÔNG     tay trim PHẢI      ← hợp lệ! chỉ bị tay trim nuốt
   *   15,75    có       có       KHÔNG     tay trim PHẢI      ← hợp lệ! chỉ bị tay trim nuốt
   *   15,95    có       có       KHÔNG     thân thẻ           ← sàn MIN_SEGMENT_SEC
   *
   * và, tệ hơn cả, nam châm tự đẻ vùng chết của nó: rê lệch 1/3/6/8 px khỏi MỐI NỐI 16 s ⇒ hít
   * về đúng 16,000 (vạch vàng bật lên) ⇒ bấm ⇒ 20 clip vẫn là 20 clip.
   *
   * HAI NGUYÊN NHÂN, và mục này canh cả hai:
   *   (i)  `handleTrimPointerDown` nuốt `pointerdown` mà không hỏi đang cầm công cụ gì — 10 px
   *        mỗi mép MỌI clip, tức đúng chỗ người dựng hay đặt REC nhất (mối nối).
   *   (ii) `bladeCutSnap` không biết `splitSegmentAt` sẽ từ chối chỗ nào, nên vừa HÚT vào đó vừa
   *        VẼ lời hứa ở đó.
   */
  console.log('\n─── D. Lời hứa = việc làm: dải chết ở hai mép clip, và tay trim nhường dao');
  const { bladeCutRange } = await import('../../src/cut/components/Timeline/snapping');
  const { MIN_SEGMENT_SEC } = await import('../../src/cut/core/segmentQueries');

  await dungBan(100);
  const segThu = useStore.getState().segments.find((s) => s.id === `seg-${CLIP_THU}`)!;
  const khoang = bladeCutRange(segThu);

  /**
   * D1 · `bladeCutRange` phải chép ĐÚNG hai cửa của store — và phép này hỏi CHÍNH STORE, không
   * chép lại con số (§A-14: một số đo không được nuôi lại chính nó). Bấm bốn nhát ngay hai bên
   * mỗi mép của khoảng: trong thì phải đứt, ngoài thì phải không.
   */
  const catThuTrucTiep = async (sec: number): Promise<boolean> => {
    await dungBan(100);
    const truoc = useStore.getState().segments.length;
    useStore.getState().splitSegmentAt(`seg-${CLIP_THU}`, sec);
    await nhip();
    return useStore.getState().segments.length > truoc;
  };
  const EPS = 1e-4;
  const trongMin = await catThuTrucTiep(khoang.min + EPS);
  const ngoaiMin = await catThuTrucTiep(khoang.min - EPS);
  const trongMax = await catThuTrucTiep(khoang.max - EPS);
  const ngoaiMax = await catThuTrucTiep(khoang.max + EPS);
  check(
    `D1 · \`bladeCutRange\` = [${khoang.min}, ${khoang.max}] khớp ĐÚNG hai cửa của \`splitSegmentAt\` (hỏi store, không chép số)`,
    trongMin && !ngoaiMin && trongMax && !ngoaiMax,
    `trong-min ${trongMin} · ngoài-min ${ngoaiMin} · trong-max ${trongMax} · ngoài-max ${ngoaiMax}`,
  );
  check(
    `D1b · … và khoảng ấy hẹp hơn clip đúng ${MIN_SEGMENT_SEC} s mỗi đầu — sàn ĐỘ DÀI CLIP, không phải ngưỡng tay người`,
    gan(khoang.min - segThu.timelineStart, MIN_SEGMENT_SEC) &&
      gan(CLIP_THU * CLIP_SEC + CLIP_SEC - khoang.max, MIN_SEGMENT_SEC),
    `[${khoang.min}, ${khoang.max}] trên clip ${segThu.timelineStart}→${CLIP_THU * CLIP_SEC + CLIP_SEC}`,
  );

  /** Rê dao tới một GIÂY tuyệt đối trên timeline (chứ không lệch-so-với-REC như `reDao`). */
  const reToiGiay = async (sec: number) => {
    const the = host.querySelector(`[data-seg-id="seg-${CLIP_THU}"]`);
    the?.dispatchEvent(
      new win.PointerEvent('pointermove', {
        bubbles: true, cancelable: true, view: win,
        clientX: (sec - CLIP_THU * CLIP_SEC) * ppsRong, clientY: 8,
        button: -1, buttons: 0, pointerId: 1, isPrimary: true,
      }),
    );
    await nhip();
  };

  // D2 · dải chết ⇒ KHÔNG hứa gì cả. Ba dấu hiệu phải im cùng lúc.
  await dungBan(100);
  await reToiGiay(khoang.min - 0.05);
  check(
    `D2 · rê dao vào DẢI CHẾT sát mép trái (${(khoang.min - 0.05).toFixed(2)} s) ⇒ không vạch đứt, không vạch vàng, REC không đậm`,
    useStore.getState().bladeCutSec === null &&
      useStore.getState().snapGuideSec === null &&
      !host.querySelector('[data-cut-blade-preview]') &&
      !String(recEl()?.className ?? '').split(/\s+/).includes('w-1'),
    `bladeCutSec = ${useStore.getState().bladeCutSec}, snapGuideSec = ${useStore.getState().snapGuideSec}`,
  );
  await reToiGiay(khoang.max + 0.05);
  check(
    `D2b · … và sát mép phải (${(khoang.max + 0.05).toFixed(2)} s) cũng vậy`,
    useStore.getState().bladeCutSec === null && !host.querySelector('[data-cut-blade-preview]'),
    `bladeCutSec = ${useStore.getState().bladeCutSec}`,
  );
  await reToiGiay(khoang.min + 0.05);
  check(
    `D2c · … lùi vào 0,05 s bên TRONG khoảng ⇒ vạch hiện lại (dải chết không được nuốt cả clip)`,
    useStore.getState().bladeCutSec !== null && Boolean(host.querySelector('[data-cut-blade-preview]')),
    `bladeCutSec = ${useStore.getState().bladeCutSec}`,
  );

  /**
   * D3 · NAM CHÂM KHÔNG ĐƯỢC HÚT VÀO MỐI NỐI.
   *
   * Trên track dồn khít, mép của clip HÀNG XÓM trùng đúng mép của clip này, mà `collectSnapEdges`
   * kể cả hàng xóm — nên trước 30/08 nam châm kéo nhát cắt về đúng chỗ store từ chối, tạo một
   * dải 8 px chết quanh MỌI mối nối trong khi vạch vàng bảo là trúng. Đặt REC ra thật xa để nó
   * không tranh phần, rồi rê tới sát mối nối 16 s từ phía trong clip.
   */
  await dungBan(100);
  useStore.getState().setCurrentTime(2);
  await nhip();
  const sat = (CLIP_THU + 1) * CLIP_SEC - MIN_SEGMENT_SEC - 0.03; // 15,77 s: HỢP LỆ, cách mối nối 3,9 px
  await reToiGiay(sat);
  check(
    `D3 · rê dao tới ${sat.toFixed(2)} s (cách mối nối 16 s đúng ${((16 - sat) * ppsRong).toFixed(1)} px, TRONG ngưỡng ${SNAP_THRESHOLD_PX} px) ⇒ KHÔNG bị hút về 16`,
    useStore.getState().bladeCutSec !== null &&
      gan(useStore.getState().bladeCutSec!, sat, 1e-6) &&
      useStore.getState().snapGuideSec === null,
    `bladeCutSec = ${useStore.getState().bladeCutSec} (16 nghĩa là nam châm vẫn kéo vào chỗ không cắt được), snapGuideSec = ${useStore.getState().snapGuideSec}`,
  );
  const nSegD3 = useStore.getState().segments.length;
  host.querySelector(`[data-seg-id="seg-${CLIP_THU}"]`)?.dispatchEvent(
    new win.PointerEvent('pointerdown', {
      bubbles: true, cancelable: true, view: win,
      clientX: (sat - CLIP_THU * CLIP_SEC) * ppsRong, clientY: 8,
      button: 0, buttons: 1, pointerId: 1, isPrimary: true,
    }),
  );
  await nhip();
  check(
    'D3b · … và bấm ở đó CẮT THẬT — lời hứa và việc làm là một',
    useStore.getState().segments.length === nSegD3 + 1,
    `${nSegD3} → ${useStore.getState().segments.length} clip`,
  );

  /**
   * D4 · TAY TRIM NHƯỜNG ĐƯỜNG CHO LƯỠI DAO.
   *
   * Bắn `pointerdown` vào CHÍNH phần tử tay trim (không phải vào thân thẻ) tại một mốc HỢP LỆ.
   * Mốc chọn ở 0,25 s tính từ đầu clip, và con số ấy có lý do hình học đo được: tay trim rộng
   * 10 px, ở pps 16,914 px/s là 0,591 s — nên 0,25 s (4,2 px) nằm THẬT SỰ trên tay trim ở bố cục
   * thật, mà vẫn ở ngoài sàn 0,2 s. Đây đúng là ô vuông mà Chrome đo được là chết.
   */
  const tayTrimTrai = () =>
    host.querySelector(`[data-seg-id="seg-${CLIP_THU}"] .left-0.w-2\\.5`) as HTMLElement | null;
  await dungBan(100);
  check('dàn cảnh: tay trim trái có trên DOM', Boolean(tayTrimTrai()));
  const secTrenTayTrim = CLIP_THU * CLIP_SEC + 0.25;
  const nSegD4 = useStore.getState().segments.length;
  tayTrimTrai()?.dispatchEvent(
    new win.PointerEvent('pointerdown', {
      bubbles: true, cancelable: true, view: win,
      clientX: 0.25 * ppsRong, clientY: 8,
      button: 0, buttons: 1, pointerId: 1, isPrimary: true,
    }),
  );
  await nhip();
  const bienD4 = useStore
    .getState()
    .segments.map((s) => s.timelineStart)
    .filter((v) => v > CLIP_THU * CLIP_SEC + 1e-6 && v < (CLIP_THU + 1) * CLIP_SEC - 1e-6);
  check(
    `D4 · DAO + bấm TRÊN TAY TRIM (4,2 px từ mép, hợp lệ) ⇒ CẮT tại ${secTrenTayTrim} s, không bị tay trim nuốt`,
    useStore.getState().segments.length === nSegD4 + 1 && gan(bienD4[0] ?? -1, secTrenTayTrim, 1e-6),
    `${nSegD4} → ${useStore.getState().segments.length} clip, mốc cắt ${bienD4[0]}`,
  );

  /* D5 · … MÀ KHÔNG HỎNG ĐƯỜNG CŨ. Cầm mũi tên thì tay trim vẫn là tay trim: nó vẫn nuốt cú bấm
     (không cắt gì) và vẫn bật trạng thái đang-trim của chính nó. */
  await dungBan(100);
  useStore.getState().setToolMode('select');
  await nhip();
  const nSegD5 = useStore.getState().segments.length;
  tayTrimTrai()?.dispatchEvent(
    new win.PointerEvent('pointerdown', {
      bubbles: true, cancelable: true, view: win,
      clientX: 0.25 * ppsRong, clientY: 8,
      button: 0, buttons: 1, pointerId: 1, isPrimary: true,
    }),
  );
  await nhip();
  check(
    'D5 · MŨI TÊN + bấm tay trim ⇒ vẫn TRIM như xưa (không cắt gì, và tay trim tự sáng lên)',
    useStore.getState().segments.length === nSegD5 &&
      String(tayTrimTrai()?.className ?? '').includes('bg-brand-tint'),
    `${nSegD5} → ${useStore.getState().segments.length} clip, class: ${String(tayTrimTrai()?.className ?? '').slice(0, 110)}`,
  );
  win.dispatchEvent(new win.PointerEvent('pointerup', { bubbles: true, pointerId: 1 }));
  await nhip();

  /* D6 · CON TRỎ NÓI ĐÚNG VIỆC. Tay trim không còn trim khi cầm dao, nên nó cũng không được vẽ
     ra hình mũi tên hai chiều nữa — cùng một luật mà hàng thước vừa được chữa cho theo (B0b). */
  await dungBan(100);
  check(
    'D6 · DAO ⇒ tay trim trả con trỏ về thừa kế (ảnh lưỡi dao chảy xuống), KHÔNG còn `cursor-ew-resize`',
    String(tayTrimTrai()?.className ?? '').includes('cursor-[inherit]') &&
      !String(tayTrimTrai()?.className ?? '').includes('cursor-ew-resize'),
    `class: ${String(tayTrimTrai()?.className ?? '').slice(0, 130)}`,
  );
  useStore.getState().setToolMode('select');
  await nhip();
  check(
    'D6b · MŨI TÊN ⇒ `cursor-ew-resize` trở lại',
    String(tayTrimTrai()?.className ?? '').includes('cursor-ew-resize'),
    `class: ${String(tayTrimTrai()?.className ?? '').slice(0, 130)}`,
  );

  // ══════════════════════════════════════════════════════════════════════════════════════════
  // E · BẤM MỘT LAYER: REC KHÔNG VỀ FRAME ĐẦU — NÓ TỚI ĐÚNG GIÂY DƯỚI CON TRỎ
  // ══════════════════════════════════════════════════════════════════════════════════════════
  // Lỗi ② của Đại ca, 04/09 chiều, nguyên văn: «Bấm chuột vào layer clip hay bất kỳ layer nào
  // trên timeline, nó đều tự động chuyển thanh REC (playhead) quay về frame đầu tiên — rất khó
  // chịu, cần trải nghiệm edit như CapCut.»
  //
  // HỢP ĐỒNG ĐÃ LẬT NỬA, 05/09, VÀ ĐÂY LÀ VÌ SAO. Bản 04/09 chiều đọc lời trên thành «bấm clip
  // thì REC ĐỨNG YÊN» và bỏ hẳn `setCurrentTime` khỏi thẻ. Đại ca báo lại đúng một câu ấy ở nước
  // sau: «khi tôi đang chọn ví dụ ở giây 10 … bấm play thì nó nhảy ngược lại giây đầu tiên để
  // play chứ không play tại vị trí tôi chọn», và «nằm trên clip chứ sao không… thậm chí nó còn
  // không cho tôi chọn đoạn nằm ngoài clip». Tức cửa Đại ca dùng để ĐẶT đầu đọc chính là cú bấm
  // lên clip; bỏ hẳn nó thì REC nằm lại ở 0 và PLAY phát từ 0 — vẫn đúng chữ «về frame đầu tiên».
  // Chữ phải chết trong lời báo lỗi là «QUAY VỀ FRAME ĐẦU TIÊN» (= mép clip / 0), không phải
  // «REC di chuyển». Nên E1/E2 nay đo: REC tới ĐÚNG giây dưới con trỏ, và KHÔNG về 0/mép clip.
  //
  // VÌ SAO MỤC B Ở TRÊN KHÔNG BẮT ĐƯỢC LỖI NÀY, và vì sao mục E phải tồn tại riêng: `bamTai` của
  // mục B chỉ bắn `pointerdown` + `mousedown` — vừa đủ cho cú SCRUB (nằm ở `onMouseDown` của
  // pane). Chỗ quyết định ở đây là `onClick` của thẻ clip, và một cú `click` chỉ nổ sau cả chuỗi
  // pointerdown → mousedown → pointerup → mouseup. Nên mục E dùng `bamTrai` của `dom-that.ts`,
  // tức đúng chuỗi trình duyệt bắn ra, kể cả luật pointer-capture.
  //
  // TOẠ ĐỘ: jsdom không dàn trang nên mọi `getBoundingClientRect()` trả 0 — `clientX` vì thế đọc
  // thẳng ra «bao nhiêu px tính từ MÉP TRÁI của chính thẻ», y hệt cách mục B/C đọc hàng thước.
  // Bấm ở `2 s × pps` ⇒ mong đợi `timelineStart + 2`: một con số vừa khác 0, vừa khác mép clip,
  // vừa khác PLAYHEAD_SEC — ba cách sai đều đỏ được bằng một phép.
  console.log('\n─── E. Bấm layer: REC tới đúng chỗ bấm, KHÔNG về frame đầu (lỗi ②)');
  await dungBan(100);
  useStore.getState().setToolMode('select');
  await nhip();

  /** Bấm TRỌN một cú chuột trái vào `el`, rồi trả về `currentTime` sau đó. */
  const bamRoiDocREC = async (el: Element | null, clientX = 300): Promise<number> => {
    useStore.getState().setCurrentTime(PLAYHEAD_SEC);
    await nhip();
    if (el) bamTrai(win, el, { clientX, clientY: 8 });
    await nhip();
    return useStore.getState().currentTime;
  };

  /** 2 giây tính từ mép trái thẻ — trong thân clip 4 s, nên không bị phép kẹp đuôi cắn. */
  const XE = 2 * ppsRong;

  const theClip1 = host.querySelector('[data-seg-id="seg-1"]');
  const sauE1 = await bamRoiDocREC(theClip1, XE);
  check(
    `E1 · bấm THÂN CLIP ở giây thứ 2 của nó ⇒ REC tới ${1 * CLIP_SEC + 2} s (không về mép clip, không về 0)`,
    gan(sauE1, 1 * CLIP_SEC + 2, 1e-6),
    `currentTime ${PLAYHEAD_SEC} → ${sauE1.toFixed(4)} (mép clip seg-1 là ${1 * CLIP_SEC} s)`,
  );
  check(
    'E1b · … và cú bấm ấy VẪN CHỌN clip (chọn và tua là hai việc của cùng một cú bấm)',
    useStore.getState().selectedSegmentId === 'seg-1',
    `selectedSegmentId = ${useStore.getState().selectedSegmentId}`,
  );

  /* CLIP ĐẦU TIÊN là ca Đại ca mô tả nguyên văn: `timelineStart = 0`, nên cú tua CŨ đưa REC về
     đúng «frame đầu tiên». Phép riêng vì đây là chữ trong lời báo lỗi. */
  const sauE2 = await bamRoiDocREC(host.querySelector('[data-seg-id="seg-0"]'), XE);
  check(
    'E2 · bấm CLIP ĐẦU (timelineStart 0) ⇒ REC ở 2 s, KHÔNG về frame đầu tiên',
    gan(sauE2, 2, 1e-6) && sauE2 > 0,
    `currentTime ${PLAYHEAD_SEC} → ${sauE2.toFixed(4)}`,
  );

  /* ĐỐI CHỨNG NGƯỢC — không có phép này thì cách «sửa» rẻ nhất là chặn mọi đường dời REC, và
     người dựng mất luôn cách duy nhất đặt đầu đọc bằng chuột. */
  useStore.getState().setCurrentTime(PLAYHEAD_SEC);
  await nhip();
  await bamTai(host.querySelector('[data-cut-ruler]'), 300);
  const sauE3 = useStore.getState().currentTime;
  check(
    'E3 · [đối chứng ngược] bấm HÀNG THƯỚC thì REC VẪN đi theo chuột',
    gan(sauE3, 300 / ppsRong, 1e-6),
    `currentTime = ${sauE3.toFixed(4)}, mong đợi ${(300 / ppsRong).toFixed(4)}`,
  );

  /* «BẤT KỲ LAYER NÀO» — hai lane còn lại phải trả lời cùng một câu. */
  {
    useStore.getState().addOverlay({
      id: 'ov-rec', type: 'text', text: 'Chú thích',
      startTime: 2, duration: 6, positionX: 50, positionY: 80, fontSize: 24, opacity: 1,
    } as never);
    useStore.getState().addMusicTrack({
      id: 'nhac-rec', title: 'bai.mp3', audioUrl: 'blob:nhac', sourcePath: '/tmp/bai.mp3',
      startTime: 1, duration: 12, sourceOffsetSec: 0, sourceDurationSec: 60,
      volume: 0.8, isMuted: false, fadeInSec: 1, fadeOutSec: 1,
    } as never);
  }
  await nhip();
  const khoiOverlay = host.querySelector('[data-overlay-id="ov-rec"]');
  const daiNhac = host.querySelector('[data-music-id="nhac-rec"]');
  /* KHÔNG CÓ PHÉP NÀY THÌ E4/E5 XANH RỖNG: `bamRoiDocREC(null)` không bấm gì cả, và «REC đứng
     yên» là câu trả lời của một cú bấm không xảy ra. */
  check('E4/E5 · dàn cảnh: khối overlay và dải nhạc đều đã lên DOM (phép dưới không xanh rỗng)',
    Boolean(khoiOverlay) && Boolean(daiNhac));
  const sauE4 = await bamRoiDocREC(khoiOverlay);
  check('E4 · bấm khối OVERLAY ⇒ REC đứng yên', gan(sauE4, PLAYHEAD_SEC, 1e-9), `→ ${sauE4.toFixed(4)}`);
  const sauE5 = await bamRoiDocREC(daiNhac);
  check('E5 · bấm dải NHẠC ⇒ REC đứng yên', gan(sauE5, PLAYHEAD_SEC, 1e-9), `→ ${sauE5.toFixed(4)}`);

  // ══════════════════════════════════════════════════════════════════════════════════════════
  // F · THANG ĐO ĐỨNG YÊN — lỗi ① và ② Đại ca báo 04/09 chiều
  // ══════════════════════════════════════════════════════════════════════════════════════════
  /*
   * LỜI ĐẠI CA, hai câu, một gốc bệnh chung là THANG ĐO TỰ ĐỔI DƯỚI TAY NGƯỜI DÙNG:
   *   ① «thu gọn lại đoạn video 1 cho ngắn lại, thì sau khi thu xong nó TỰ ĐỘNG BUNG RA LẠI, và
   *      nhảy thanh timeline tùm lum chỗ»
   *   ② «cầm chỉnh kéo dãn hiển thị dài ngắn của timeline thì cũng QUÁ NHẠY, nó nhảy tùm lum»
   *
   * NGUYÊN NHÂN THẬT CỦA ①, ĐO ĐƯỢC TRÊN CHÍNH BỘ ĐỒ NÀY TRƯỚC KHI SỬA (khung 1400 px, hai nguồn
   * 120 s + 90 s, luật tự-vừa-khung chọn zoom 82 ⇒ 6,4534 px/s):
   *      kéo mép phải clip 1 vào trong 20 s  ⇒ store ghi ĐÚNG (endTime 120 → 100)
   *      nhưng thước tụt 210 → 190 s ⇒ luật tự-vừa-khung nổ lại ⇒ zoom 82 → **84**
   *      ⇒ pps +11,3 % ⇒ thẻ được vẽ lại **718,28 px** thay vì 645,34 px.
   *   Tức 73 trên 129 px vừa cắt được TRẢ LẠI cho người dùng ngay khi họ thả tay — «bung ra lại» —
   *   và cả hàng thước, đầu đọc, mọi clip khác dời chỗ theo: «nhảy tùm lum». Cử chỉ trim vô can.
   *
   * VÌ SAO ĐO Ở ĐÂY chứ không ở `check:cut:vuakhung`: gate kia đo LUẬT (hàm thuần). Gate này là
   * chỗ duy nhất dựng `<Timeline>` THẬT với một bề rộng khung giả lập đủ để `view.width` khác 0 —
   * tức chỗ duy nhất phép «thẻ có bung ra không» hỏi được bằng pixel thật trên DOM thật.
   */
  console.log('\n─── F. Thang đo đứng yên: trim xong không đổi zoom, phóng to có neo');
  {
    /* `clearAll()` RỒI CHỜ MỘT LƯỢT VẼ, không dồn chung một khối với lúc nạp nguồn.
       Luật tự-vừa-khung nạp lại quyền ở lượt vẽ thấy dự án RỖNG (`coTuLieu === false`); các mục
       trên đã `setTimelineZoom(100)` nên quyền ấy đang bị nhả. Dồn clearAll và loadSourceClip vào
       một khối đồng bộ là React không bao giờ vẽ lượt rỗng ấy, luật im suốt, và F2/F3 dưới đây
       XANH RỖNG — chúng sẽ xanh cả khi bản vá bị gỡ sạch. (Đã đo: bỏ nhịp này thì cú đối chứng
       «gỡ bản vá» vẫn xanh.) */
    useStore.getState().clearAll();
    await nhip();
    await nhip();
    const s0 = useStore.getState();
    s0.setToolMode('select');
    s0.setSourceRef(A);
    s0.setProbe({
      durationSec: 120, startTimeSec: 0, sizeBytes: 1,
      formatName: 'mov,mp4', bitrateBps: 0, streams: [],
    });
    s0.loadSourceClip(A.name, 120);
    const idB = useStore.getState().addSourceEntry({ path: '/tmp/nguon-B.mp4', name: 'nguon-B.mp4', sizeBytes: 222 })!;
    useStore.getState().loadSourceClip('nguon-B.mp4', 90, { append: true, sourceId: idB });
    useStore.getState().updateSourceMedia(idB, {
      probe: { durationSec: 90, startTimeSec: 0, sizeBytes: 1, formatName: 'mov,mp4', bitrateBps: 0, streams: [] },
      url: null,
    });
    await nhip();
    await nhip();

    const idA = useStore.getState().segments[0].id;
    const zoomTruoc = useStore.getState().timelineZoom;
    const ppsTruoc = zoomToPixelsPerSecond(zoomTruoc);
    const pane = host.querySelector('.cut-scroll') as HTMLElement;
    check(
      `F0 · dàn cảnh: hai nguồn 120 s + 90 s, luật tự-vừa-khung chọn zoom ${zoomTruoc} (${ppsTruoc.toFixed(4)} px/s)`,
      Boolean(pane) && useStore.getState().segments.length === 2 && zoomTruoc > 2,
      `pane=${Boolean(pane)} · ${useStore.getState().segments.length} segment · zoom ${zoomTruoc}`,
    );

    const theA = () => host.querySelector(`[data-seg-id="${idA}"]`) as HTMLElement;
    const rongTruoc = parseFloat(theA().style.width);
    pane.scrollLeft = 0;
    const tay = theA().querySelectorAll('.cursor-ew-resize');
    // Mép phải clip 1 nằm ở 120 s. Kéo vào trong 20 s, đúng thao tác Đại ca mô tả.
    keoTha(win, tay[1], 120 * ppsTruoc, 100 * ppsTruoc);
    await nhip();
    await nhip();
    await nhip();

    const zoomSau = useStore.getState().timelineZoom;
    const rongSau = parseFloat(theA().style.width);
    const rongDung = 100 * ppsTruoc;
    check(
      'F1 · store ghi đúng: endTime 120 → 100',
      gan(useStore.getState().segments[0].endTime, 100, 1e-6),
      `endTime=${useStore.getState().segments[0].endTime}`,
    );
    check(
      `F2 · THANG ĐO KHÔNG ĐỔI sau cú thả tay (zoom ${zoomTruoc} → ${zoomSau})`,
      zoomSau === zoomTruoc,
      'luật tự-vừa-khung nổ lại sau một cú trim ⇒ cả timeline đổi tỉ lệ dưới tay người dùng',
    );
    check(
      `F3 · THẺ KHÔNG BUNG RA LẠI: ${rongTruoc.toFixed(2)} px → ${rongSau.toFixed(2)} px (đúng ${rongDung.toFixed(2)})`,
      gan(rongSau, rongDung, 0.5),
      `mã cũ trả về 718,28 px cho một cú tỉa đáng lẽ còn ${rongDung.toFixed(2)} px`,
    );
    /* F4 đo CẢ LÀN, không riêng thẻ vừa kéo: một cú đổi thang đo dời MỌI thứ, nên clip 2 phải
       được vẽ đúng ở 100 s × pps cũ (ripple đã ăn 20 s) và khung nhìn không được tự cuộn. Ở thang
       này thước 190 s chỉ đáng 1 226 px trên khung 1 400 px nên `scrollLeft` vốn đã là 0 — phép
       scrollLeft ở đây là cái chốt phụ; cái chốt chính của «nhảy tùm lum» là F3 và F6. */
    const idB2 = useStore.getState().segments[1].id;
    const theB = host.querySelector(`[data-seg-id="${idB2}"]`) as HTMLElement | null;
    check(
      `F4 · clip 2 được vẽ đúng ở ${(100 * ppsTruoc).toFixed(2)} px (ripple ăn 20 s, thang đo không đổi)`,
      Boolean(theB) && gan(parseFloat(theB!.style.left), 100 * ppsTruoc, 0.5) && Math.abs(pane.scrollLeft) <= 1,
      `left=${theB?.style.left} · scrollLeft=${pane.scrollLeft}`,
    );

    /* ── NEO KHI PHÓNG TO (lỗi ②) ────────────────────────────────────────────────────────
       Đổi thang đo mà giữ nguyên `scrollLeft` là giữ PIXEL và vứt GIÂY: mốc thời gian đang
       nhìn trượt khỏi màn hình. Phép dưới cuộn đi một đoạn, đặt đầu đọc vào giữa khung nhìn,
       rồi nhân đôi thang đo (+13 đơn vị = ×2 theo đúng đường cong) và đo lại toạ độ MÀN HÌNH
       của chính giây ấy. */
    /* PHẢI PHÓNG TO BẰNG TAY TRƯỚC, và đó là một điều kiện của phép đo chứ không phải tiện tay:
       ở zoom vừa-khung thì thước 190 s chỉ đáng 1 226 px trên khung 1 400 px — KHÔNG cuộn được
       một pixel nào, nên «neo giữ khung nhìn» là câu hỏi không có nghĩa. Đặt tay zoom 120
       (49,2 px/s ⇒ thước 9 348 px, cuộn được 7 948 px) mới có một khung nhìn thật để giữ. Việc
       đặt tay này cũng nhả quyền tự-vừa-khung — không sao, F2/F3 đã đo xong ở trên. */
    useStore.getState().setTimelineZoom(120);
    await nhip();
    await nhip();
    const NEO_SEC = 60;
    const LECH_PX = 300;
    useStore.getState().setCurrentTime(NEO_SEC);
    pane.scrollLeft = NEO_SEC * zoomToPixelsPerSecond(useStore.getState().timelineZoom) - LECH_PX;
    await nhip();
    const zoomA = useStore.getState().timelineZoom;
    const xTruoc = NEO_SEC * zoomToPixelsPerSecond(zoomA) - pane.scrollLeft;
    useStore.getState().setTimelineZoom(zoomA + 13); // +13 đơn vị = 1,055^13 = ×2,00
    await nhip();
    await nhip();
    const zoomB = useStore.getState().timelineZoom;
    const xSau = NEO_SEC * zoomToPixelsPerSecond(zoomB) - pane.scrollLeft;
    check(
      `F5 · +13 nấc zoom = nhân đôi thang đo (${zoomToPixelsPerSecond(zoomA).toFixed(3)} → ${zoomToPixelsPerSecond(zoomB).toFixed(3)} px/s)`,
      gan(zoomToPixelsPerSecond(zoomB) / zoomToPixelsPerSecond(zoomA), 2, 0.02),
      'đường cong zoom đã bị đổi — đọc lại chú thích đầu `zoom.ts`',
    );
    check(
      `F6 · NEO GIỮ: giây ${NEO_SEC} vẫn nằm ở x = ${xTruoc.toFixed(1)} px sau khi phóng to (đo lại ${xSau.toFixed(1)})`,
      gan(xSau, xTruoc, 1),
      `lệch ${Math.abs(xSau - xTruoc).toFixed(1)} px — không neo thì mốc đang nhìn trượt khỏi màn hình`,
    );

    /* ── ĐỘ NHẠY CỦA THANH TRƯỢT (lỗi ②) ─────────────────────────────────────────────────
       hệ số phóng mỗi pixel chuột = 1,055 ^ ((max − min) / bề rộng rãnh).
       Thanh cũ: 2…200 trên `w-24` (96 px) ⇒ +11,7 %/px. Đọc min/max từ CHÍNH `<input>` mà
       component vừa vẽ ra, và bề rộng từ lớp `w-40` của nó — không chép tay con số nào. */
    const thanh = host.querySelector('input[type="range"][aria-label]') as HTMLInputElement | null;
    const lopRanh = String((thanh?.parentElement as HTMLElement | null)?.className ?? '');
    const rongRanhPx = /\bw-40\b/.test(lopRanh) ? 160 : /\bw-24\b/.test(lopRanh) ? 96 : 0;
    const min = Number(thanh?.min);
    const max = Number(thanh?.max);
    const nhayMoiPx = Math.pow(1.055, (max - min) / (rongRanhPx || 1));
    check(
      `F7 · thanh trượt zoom có mặt và rãnh đọc được (${rongRanhPx} px, dải ${min}…${max})`,
      Boolean(thanh) && rongRanhPx > 0 && Number.isFinite(min) && Number.isFinite(max) && max > min,
      `lớp rãnh = ${lopRanh.slice(0, 80)}`,
    );
    check(
      `F8 · một pixel chuột đổi thang đo ${((nhayMoiPx - 1) * 100).toFixed(1)} % — dưới trần 5 %`,
      nhayMoiPx <= 1.05,
      'mã cũ: dải 2…200 trên rãnh 96 px = +11,7 %/px, rung tay 3 px là đổi thang 39 %',
    );
  }

  // ══════════════════════════════════════════════════════════════════════════════════════════
  // G · KHUNG CHỌN · BẢNG SỐ TRIM THEO TAY · ZOOM QUANH CON TRỎ — mũi THAY-KHỐI 06/09
  // ══════════════════════════════════════════════════════════════════════════════════════════
  /*
   * LỆNH ĐẠI CA (05/09): «GitHub có rất nhiều app mã mở về edit… sao không tham khảo… như CapCut».
   * Ba cử chỉ dưới đây port LUẬT (không chép màu/cỡ) từ hai kho đã đọc (khảo sát timeline 05/09, nháp đã bỏ):
   *   · KHUNG CHỌN trên chỗ trống: `@designcombo/timeline` để fabric vẽ `selection` với
   *     `selectionFullyContained: false` ⇒ CHẠM là chọn. Ta: `khungChon.ts` (thuần) + hộp
   *     `[data-cut-khungchon]` vẽ bằng ref theo nhịp chuột. HỢP ĐỒNG B6 GIỮ NGUYÊN: bấm suông chỗ
   *     trống vẫn đặt REC (G1); chỉ khi kéo quá `DRAG_THRESHOLD_PX` mới thành khung, và REC đứng
   *     lại ở chỗ vừa bấm (G2) — trước 06/09 cú kéo ấy là scrub, không có cách nào quây clip.
   *   · BẢNG SỐ TRIM đậu ở ĐÚNG MÉP ĐANG KÉO (CapCut): trước đây `left-0` cố định, trim mép phải
   *     một clip 60 s ở zoom rộng là con số nằm cách tay 400 px.
   *   · ZOOM ⌘+LĂN theo QUÃNG lăn và neo vào CON TRỎ (designcombo `timeline.tsx` handleWheel):
   *     trước 06/09 mỗi sự kiện lăn = ±6 đơn vị bất kể quãng, pinch trackpad (30 sự kiện lẻ) ném
   *     thang đo đi cả dải; neo vào REC/giữa khung nên giây dưới con trỏ trôi.
   *
   * ĐO Ở CHROME THẬT 06/09 (dev 5174, cửa sổ 1440×900, 12 clip × 4 s, zoom 120 = 49,361 px/s),
   * compared with the build before this change, served on port 5175 with the same script:
   *   | cử chỉ                                   | before                          | sau                            |
   *   |------------------------------------------|---------------------------------|--------------------------------|
   *   | kéo chỗ trống (400,730)→(1000,802)       | scrub: REC 4,86 → 17,02, chọn 0 | REC đứng 4,86, chọn [2,3,4,5]  |
   *   | cầm clip 3 trong vùng chọn 4 clip, +600px| chỉ clip 3 dời, vùng chọn co về 1| cả 4 dời, 1 mục hoàn tác       |
   *   | Delete với 4 clip chọn                   | 12 → 11                         | 12 → 8, ⌘Z trả lại 12          |
   *   | ⌘+lăn 1 nấc (ΔY 100), con trỏ ở giây 30  | zoom 120→114, giây 30 trôi 42 px| 120→116, trôi 0,1 px           |
   *   | 10 sự kiện pinch (ΔY −2,5)               | +60 nấc, giây 30 văng ra 3417 px| +10 nấc, lệch 0,5 px           |
   *   | lăn quán tính (ΔY −1000)                 | +6                              | +6 (kẹp), lệch 1,1 px          |
   *
   * jsdom KHÔNG có layout (§I-bis 16): `offsetTop/offsetHeight` của lane clip được GHIM tại chỗ
   * (76 / 96 px, đúng `RULER_H` 32 + lane overlay rỗng 44) để phép «khung có chạm lane không» có
   * số mà tính; phần hình học thuần (`clipTrongKhung`) được hỏi thẳng ở G6.
   *
   * ĐỐI CHỨNG ĐỎ ĐÃ CHẠY THẬT (sửa mã rồi hoàn nguyên):
   *   | phép nghịch                                                      | đỏ ở đâu       |
   *   |------------------------------------------------------------------|----------------|
   *   | bỏ `if (keoKhungChon(e)) return` trong onMove (scrub chạy tiếp)    | G2b            |
   *   | `chuanHoaKhung` không đổi chỗ x0/x1 (khung kéo ngược rỗng)         | G2 · G6        |
   *   | `clipTrongKhung` đòi BAO TRỌN thay vì CHẠM                         | G2 · G6b       |
   *   | Escape không gọi `huyKhungChon`                                    | G5             |
   *   | bảng số trim luôn `left-0`                                         | G12            |
   *   | `buocZoomTheoLan` trả `−sign·6` như cũ                             | G14 · G14b     |
   *   | Timeline không đọc `neoZoomConTro`                                 | G16            |
   *   | `finishTrim` ghi thẳng `trim.nextStart/nextEnd` (bản trước 08/09)   | G17 · G17b · G17c · G17d · G17e |
   *   | … làm tròn CẢ HAI mép thay vì chỉ mép đang kéo (nguồn 29,97 fps)    | G17d-b         |
   *   | `lamTronTheoKhungHinh` dùng `Math.floor` thay `Math.round`          | G17f · G17h    |
   *   | (đã thử, KHÔNG đỏ: đẩy follower bằng `nextEnd − nextStart` — xem   |                |
   *   |  chú thích tại chỗ ở `SegmentCard.finishTrim` cho lý do)           | —              |
   *
   * Ba phép nghịch trên canh BA CHIỀU KHÁC NHAU và không phép nào bắt được cả ba: bỏ làm tròn ⇒
   * G17/G17b/G17c/G17d/G17e đỏ, G17d-b + G17h vẫn xanh. Tròn cả hai mép ⇒ chỉ G17d-b đỏ. Đổi
   * sang `floor` ⇒ chỉ G17f + G17h đỏ (mốc VẪN đậu đúng lưới, chỉ là lưới sai chỗ — đúng loại
   * hỏng mà một cổng chỉ hỏi «có nguyên khung không» sẽ cho qua).
   */
  console.log('\n─── G. Khung chọn trên chỗ trống · bảng số trim theo tay · zoom quanh con trỏ');
  {
    const { clipTrongKhung, chuanHoaKhung } = await import('../../src/cut/components/Timeline/khungChon');
    const { buocZoomTheoLan, neoKhiPhongTo, BUOC_LAN_TOI_DA } = await import('../../src/cut/components/Timeline/zoom');
    const { useCongCu } = await import('../../src/cut/store/congCu');

    const pps = await dungBan(120);
    useStore.getState().setToolMode('select');
    await nhip();
    const pane = host.querySelector('.cut-scroll') as HTMLElement;
    // Mục F để `scrollLeft` ở 2 661 px; toạ độ khung = client + scrollLeft nên phải về 0 trước.
    pane.scrollLeft = 0;
    await nhip();
    const laneClip = host.querySelector('[data-lane="clip"]') as HTMLElement | null;
    const laneOverlay = host.querySelector('[data-lane="overlay"]') as HTMLElement;
    const khung = () => host.querySelector('[data-cut-khungchon]') as HTMLElement | null;
    check(
      'G0 · lane clip tự khai `data-lane="clip"`, hộp khung chọn `data-cut-khungchon` có mặt và đang ẩn',
      Boolean(laneClip) && Boolean(khung()) && khung()!.hidden === true,
    );
    const LANE_TOP = 76;
    const LANE_H = 96;
    if (laneClip) {
      Object.defineProperty(laneClip, 'offsetTop', { get: () => LANE_TOP, configurable: true });
      Object.defineProperty(laneClip, 'offsetHeight', { get: () => LANE_H, configurable: true });
    }
    const mo = (el: Element, x: number, y: number, them: Record<string, unknown> = {}) =>
      el.dispatchEvent(new win.MouseEvent('mousedown', { bubbles: true, cancelable: true, view: win, clientX: x, clientY: y, button: 0, buttons: 1, ...them }));
    const re = (x: number, y: number, them: Record<string, unknown> = {}) =>
      win.dispatchEvent(new win.MouseEvent('mousemove', { bubbles: true, cancelable: true, view: win, clientX: x, clientY: y, button: 0, buttons: 1, ...them }));
    const tha = (x: number, y: number) =>
      win.dispatchEvent(new win.MouseEvent('mouseup', { bubbles: true, cancelable: true, view: win, clientX: x, clientY: y, button: 0, buttons: 0 }));
    const sel = () => useStore.getState().selectedSegmentIds.join(',');
    /** Kéo khung từ (x0, y0) tới (x1, y1) — chờ React gắn listener cửa sổ sau cú bấm, chờ rAF sau mỗi lượt rê. */
    const keoKhung = async (x0: number, y0: number, x1: number, y1: number, them: Record<string, unknown> = {}) => {
      mo(laneOverlay, x0, y0, them);
      await nhip();
      for (let i = 1; i <= 5; i += 1) re(x0 + ((x1 - x0) * i) / 5, y0 + ((y1 - y0) * i) / 5, them);
      await nhip();
      await nhip();
    };

    // ── G1…G3 · bấm suông = REC (B6); kéo = khung, REC đứng lại, chạm là chọn ─────────────
    useStore.getState().setCurrentTime(PLAYHEAD_SEC);
    await nhip();
    mo(laneOverlay, 250, 60);
    await nhip();
    tha(250, 60);
    await nhip();
    check(
      `G1 · bấm SUÔNG chỗ trống ⇒ REC tới ${(250 / pps).toFixed(3)} s như xưa (B6 giữ nguyên), không chọn gì`,
      gan(useStore.getState().currentTime, 250 / pps, 1e-6) && sel() === '' && khung()!.hidden === true,
      `currentTime=${useStore.getState().currentTime} sel=${sel()}`,
    );
    await keoKhung(250, 60, 500, 120);
    check(
      'G2 · kéo khung chạm clip 2 và 3 ⇒ vùng chọn [seg-1, seg-2] NGAY TRONG LÚC KÉO (chạm là chọn)',
      sel() === 'seg-1,seg-2',
      `sel=${sel()}`,
    );
    check(
      `G2b · … REC ĐỨNG LẠI ở chỗ vừa bấm (${(250 / pps).toFixed(3)} s), không chạy theo chuột tới ${(500 / pps).toFixed(3)} s`,
      gan(useStore.getState().currentTime, 250 / pps, 1e-6),
      `currentTime=${useStore.getState().currentTime}`,
    );
    const hop = khung()!;
    check(
      'G2c · hộp khung HIỆN, vẽ đúng hình chữ nhật chuẩn hoá (250,60)→(500,120) qua style, không qua state',
      hop.hidden === false && hop.style.left === '250px' && hop.style.top === '60px' && hop.style.width === '250px' && hop.style.height === '60px',
      JSON.stringify({ hidden: hop.hidden, left: hop.style.left, top: hop.style.top, w: hop.style.width, h: hop.style.height }),
    );
    const zKhung = docZ(hop).goc[0] ?? -1;
    const zRec = docZ(recEl()).goc[0] ?? -1;
    check(
      `G2d · thứ hạng z: khung ${zKhung} trên REC ${zRec} và vạch hít 46, dưới thẻ đang kéo 50 (nét vẽ tạm trên mặt bàn, không phải vật đang bay)`,
      zKhung > zRec && zKhung > 46 && zKhung < 50,
    );
    check(
      'G2e · khung mặc áo CHỌN của thẻ (viền `brand`, tô `brand/15`) và không ăn chuột — không chép màu của designcombo',
      /\bborder-brand\b/.test(hop.className) && /\bbg-brand\/15\b/.test(hop.className) && /\bpointer-events-none\b/.test(hop.className),
      hop.className,
    );
    tha(500, 120);
    await nhip();
    check('G3 · thả ⇒ vùng chọn GIỮ, hộp ẩn', sel() === 'seg-1,seg-2' && khung()!.hidden === true, `sel=${sel()} hidden=${khung()!.hidden}`);

    // ── G4…G5 · Shift cộng, Escape trả lại ────────────────────────────────────────────────
    await keoKhung(700, 60, 750, 120, { shiftKey: true });
    tha(750, 120);
    await nhip();
    check('G4 · Shift + khung chạm clip 4 ⇒ CỘNG vào vùng chọn cũ', sel() === 'seg-1,seg-2,seg-3', `sel=${sel()}`);
    await keoKhung(1000, 60, 1050, 120);
    check('G5a · khung mới (không Shift) chạm clip 6 ⇒ vùng chọn tạm = [seg-5]', sel() === 'seg-5', `sel=${sel()}`);
    win.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await nhip();
    check(
      'G5 · Escape giữa cú kéo ⇒ trả lại vùng chọn TRƯỚC cú kéo, hộp ẩn ngay',
      sel() === 'seg-1,seg-2,seg-3' && khung()!.hidden === true,
      `sel=${sel()} hidden=${khung()!.hidden}`,
    );
    re(1100, 120);
    await nhip();
    tha(1100, 120);
    await nhip();
    // REC đang ở 1000/pps: cú BẤM mở khung G5a đã đặt nó (B6). Rê sau Escape không được dời nó nữa.
    check(
      `G5b · … rê tiếp rồi thả sau Escape: chuột im, vùng chọn không đổi, REC đứng ở ${(1000 / pps).toFixed(3)} s (chỗ bấm), không tới ${(1100 / pps).toFixed(3)} s`,
      sel() === 'seg-1,seg-2,seg-3' && gan(useStore.getState().currentTime, 1000 / pps, 1e-6),
      `sel=${sel()} currentTime=${useStore.getState().currentTime}`,
    );

    // ── G6 · hình học thuần: chạm-là-chọn, không chạm lane thì không chọn ──────────────────
    const segs = useStore.getState().segments;
    const k1 = chuanHoaKhung(500, 120, 250, 60);
    check('G6 · `chuanHoaKhung` nhận hai góc bất kỳ (kéo ngược cũng ra cùng khung)', k1.x1 === 250 && k1.y1 === 60 && k1.x2 === 500 && k1.y2 === 120);
    check(
      'G6b · khung chạm 1 px vào mép clip 2 vẫn chọn nó (CHẠM, không cần BAO TRỌN — `selectionFullyContained: false`)',
      clipTrongKhung(segs, chuanHoaKhung(4 * pps - 1, 60, 4 * pps + 1, 120), pps, LANE_TOP, LANE_TOP + LANE_H).join(',') === 'seg-0,seg-1',
      clipTrongKhung(segs, chuanHoaKhung(4 * pps - 1, 60, 4 * pps + 1, 120), pps, LANE_TOP, LANE_TOP + LANE_H).join(','),
    );
    check(
      'G6c · khung phủ cả timeline nhưng KHÔNG chạm lane clip (quây trên lane nhạc) ⇒ không chọn clip nào',
      clipTrongKhung(segs, chuanHoaKhung(0, 200, 5000, 230), pps, LANE_TOP, LANE_TOP + LANE_H).length === 0,
    );

    // ── G12…G13 · bảng số trim đậu ở đúng mép đang kéo ───────────────────────────────────
    await dungBan(120);
    useStore.getState().setToolMode('select');
    pane.scrollLeft = 0;
    await nhip();
    const the3 = host.querySelector('[data-seg-id="seg-3"]') as HTMLElement;
    const tay = the3.querySelectorAll('.cursor-ew-resize');
    const pt = (el: Element, loai: string, x: number, buttons = 1) =>
      el.dispatchEvent(new win.PointerEvent(loai, { bubbles: true, cancelable: true, view: win, clientX: x, clientY: 100, button: 0, buttons, pointerId: 9, isPrimary: true }));
    check('G12a · thẻ clip 4 (12…16 s) có hai tay trim ở chế độ mũi tên', tay.length === 2, `${tay.length} tay`);
    pt(tay[1], 'pointerdown', 16 * pps);
    await nhip();
    pt(tay[1], 'pointermove', 16 * pps - 20);
    pt(tay[1], 'pointermove', 16 * pps - 40);
    await nhip();
    await nhip();
    const bangPhai = the3.querySelector('[data-cut-trim-readout]') as HTMLElement | null;
    check(
      'G12 · kéo mép PHẢI ⇒ bảng số neo ở mép phải (`right-0`, không `left-0`) — theo tay, như CapCut',
      bangPhai?.getAttribute('data-cut-trim-readout') === 'right' && /\bright-0\b/.test(bangPhai.className) && !/\bleft-0\b/.test(bangPhai.className),
      `bảng=${Boolean(bangPhai)} class=${bangPhai?.className.slice(0, 80)}`,
    );
    // Chữ đã dịch («VÀO … RA …»), nên chỉ hỏi CON SỐ: Δ = −40 px / pps = −0,81 s, không còn «+0.00s».
    check('G12b · … bảng đang nói con số MỚI (OUT lùi 40 px ≈ −0,81 s), không còn «+0.00s» của lúc cầm', /-0\.8\ds/.test(bangPhai?.textContent ?? '') && !/\+0\.00s/.test(bangPhai?.textContent ?? ''), bangPhai?.textContent ?? '');
    pt(tay[1], 'pointerup', 16 * pps - 40, 0);
    await nhip();
    await nhip();
    await dungBan(120);
    useStore.getState().setToolMode('select');
    pane.scrollLeft = 0;
    await nhip();
    const the3b = host.querySelector('[data-seg-id="seg-3"]') as HTMLElement;
    const tayB = the3b.querySelectorAll('.cursor-ew-resize');
    pt(tayB[0], 'pointerdown', 12 * pps);
    await nhip();
    pt(tayB[0], 'pointermove', 12 * pps + 20);
    pt(tayB[0], 'pointermove', 12 * pps + 40);
    await nhip();
    await nhip();
    const bangTrai = the3b.querySelector('[data-cut-trim-readout]') as HTMLElement | null;
    check(
      'G13 · kéo mép TRÁI ⇒ bảng số neo ở mép trái (`left-0`)',
      bangTrai?.getAttribute('data-cut-trim-readout') === 'left' && /\bleft-0\b/.test(bangTrai.className) && !/\bright-0\b/.test(bangTrai.className),
      `bảng=${Boolean(bangTrai)} class=${bangTrai?.className.slice(0, 80)}`,
    );
    pt(tayB[0], 'pointerup', 12 * pps + 40, 0);
    await nhip();
    await nhip();
    check('G13b · thả tay ⇒ bảng số biến mất', the3b.querySelector('[data-cut-trim-readout]') === null);


    // ── G17… · MỐC CẮT PHẢI ĐẬU ĐÚNG RANH GIỚI KHUNG HÌNH ────────────────────────────────
    /*
     * VÌ SAO MỤC NÀY CÓ (N39 vế ②, 08/09). Tay trim đổi mốc cắt bằng `deltaPx / pps`, tức một
     * số giây LẺ theo đúng pixel chuột dừng lại — `SegmentCard.handleTrimPointerMove`. Ở zoom
     * 120 của mục này pps = 49,4 px/s ⇒ MỘT pixel chuột = 0,0202 s, còn MỘT khung 30 fps =
     * 0,0333 s. Nên mốc ghi vào cut-list gần như không bao giờ rơi đúng ranh giới khung, và
     * `-ss/-to` của ffmpeg thì chỉ đậu được vào khung: số in trên thẻ và khung xuất ra lệch nhau.
     *
     * ĐỐI CHỨNG ĐỎ ĐÃ CHẠY THẬT (viết mục này TRƯỚC khi sửa `finishTrim`, chạy, chép số):
     *
     *   | mã hôm đó (chưa làm tròn ở `finishTrim`)   | phép đỏ | số ĐO ĐƯỢC        | sau khi sửa |
     *   |--------------------------------------------|---------|-------------------|-------------|
     *   | G17  mép PHẢI, fps lui 30                   |   đỏ    | end×30 = 455,6894 | 456,0000    |
     *   | G17b mép TRÁI,  fps lui 30                  |   đỏ    | start×30 = 384,3106 | 384,0000  |
     *   | G17c mép TRÁI,  nguồn khai fps 29,97        |   đỏ    | start×29,97 = 383,9263 | 384,0000 |
     *   | G17d sàn dài-tối-thiểu, fps 29,97           |   đỏ    | end×29,97 = 365,6340 | 366,0000  |
     *   | G17e MAGNET bật ⇒ vị trí clip sau           |   đỏ    | tlStart×30 = 455,6894 | 456,0000 |
     *
     * NĂM ĐỎ / KHÔNG PHÉP NÀO KHÁC ĐỔI MÀU — chạy thật trên cây này ngày 08/09, trước rồi sau.
     *
     * G17g · G17b-b · G17c-b · G17e-b thì XANH cả trước lẫn sau, CÓ CHỦ Ý: chúng canh chiều
     * NGƯỢC LẠI — «trim mép này không được dời mép kia» (bẫy của chính bản sửa: nguồn 29,97 fps
     * thì làm tròn cả hai mép sẽ tự viết lại `startTime` 12,000 → 12,012 mà không ai chạm vào),
     * «29,97 không được trùng lưới 30» (nếu trùng thì G17c xanh oan vì số đẹp chứ không vì đọc
     * đúng fps), và «dãy vẫn dồn khít». Bốn phép ấy là cái LỒNG NHỐT bản sửa, không phải cái
     * bẫy bắt bản cũ — một cổng chỉ toàn phép đỏ-được là một cổng không biết mình sửa quá tay.
     */
    const { lamTronTheoKhungHinh, FALLBACK_FPS } = await import('../../src/cut/components/Timeline/snapping');
    const { MIN_SEGMENT_SEC } = await import('../../src/cut/core/segmentQueries');

    /** «Con số này có nằm trên lưới khung không» — câu hỏi duy nhất mà cả mục G17 hỏi. */
    const laBoiKhung = (sec: number, fps: number) => Math.abs(sec * fps - Math.round(sec * fps)) < 1e-6;

    check(
      `G17f · hàm thuần \`lamTronTheoKhungHinh\`: fps không đo được (undefined · 0 · NaN · âm) đều lui về ${FALLBACK_FPS}`,
      lamTronTheoKhungHinh(1.234, undefined) === Math.round(1.234 * 30) / 30 &&
        lamTronTheoKhungHinh(1.234, 0) === Math.round(1.234 * 30) / 30 &&
        lamTronTheoKhungHinh(1.234, NaN) === Math.round(1.234 * 30) / 30 &&
        lamTronTheoKhungHinh(1.234, -25) === Math.round(1.234 * 30) / 30 &&
        lamTronTheoKhungHinh(1.234, 29.97) === Math.round(1.234 * 29.97) / 29.97 &&
        FALLBACK_FPS === 30,
      `${lamTronTheoKhungHinh(1.234, undefined)} / ${lamTronTheoKhungHinh(1.234, 29.97)}`,
    );
    check(
      'G17f-b · … `sec` không phải số hữu hạn thì TRẢ NGUYÊN, không ném (ném giữa cú kéo là kẹt tay)',
      Number.isNaN(lamTronTheoKhungHinh(NaN, 30)) &&
        lamTronTheoKhungHinh(Infinity, 30) === Infinity &&
        lamTronTheoKhungHinh(0, 30) === 0,
    );

    /**
     * MỘT CÚ TRIM THẬT: cầm tay trim của `seg-3` (12…16 s), rê, thả — rồi đọc STORE.
     *
     * Cùng đường sự kiện với G12/G13 (`pointerdown → pointermove ×2 → pointerup`), tức đo cái mà
     * chuột thật đi qua chứ không gọi thẳng hàm. `fps` khác undefined thì khai vào probe của
     * nguồn TRƯỚC khi cầm tay — đó là đường mà `handleTrimPointerDown` đọc.
     */
    const cuTrim = async (ben: 0 | 1, tuX: number, denX: number, fps?: number) => {
      await dungBan(120);
      if (fps !== undefined) {
        const cu = useStore.getState().probe!;
        useStore.getState().setProbe({
          ...cu,
          video: { index: 0, codecType: 'video', codecName: 'h264', width: 1920, height: 1080, fps },
        });
        // `setProbe` ghi `videoDuration` ⇒ luật TỰ-VỪA-KHUNG có thể giành lại zoom. Ép lại như `dungBan`.
        for (let i = 0; i < 4 && useStore.getState().timelineZoom !== 120; i += 1) {
          useStore.getState().setTimelineZoom(120);
          await nhip();
        }
      }
      useStore.getState().setToolMode('select');
      pane.scrollLeft = 0;
      await nhip();
      const the = host.querySelector('[data-seg-id="seg-3"]') as HTMLElement;
      const tayN = the.querySelectorAll('.cursor-ew-resize');
      pt(tayN[ben], 'pointerdown', tuX);
      await nhip();
      pt(tayN[ben], 'pointermove', (tuX + denX) / 2);
      pt(tayN[ben], 'pointermove', denX);
      await nhip();
      await nhip();
      pt(tayN[ben], 'pointerup', denX, 0);
      await nhip();
      await nhip();
      return useStore.getState().segments;
    };

    // G17 · mép PHẢI, nguồn không khai fps ⇒ lưới 30. Thả ở 16·pps − 40 px = −0,81 s.
    const sauPhai = (await cuTrim(1, 16 * pps, 16 * pps - 40)).find((s) => s.id === 'seg-3')!;
    check(
      `G17 · trim mép PHẢI ⇒ \`endTime\` đậu đúng khung: ${sauPhai.endTime.toFixed(6)} s ×30 = ${(sauPhai.endTime * 30).toFixed(4)} (phải NGUYÊN; chưa sửa đo được 455,6894)`,
      laBoiKhung(sauPhai.endTime, 30),
      `endTime=${sauPhai.endTime} ×30=${sauPhai.endTime * 30}`,
    );
    check(
      `G17g · … và mép TRÁI KHÔNG bị đụng: \`startTime\` vẫn đúng 12 s, không bị làm tròn ké (trim một mép chỉ được dời MỘT mép)`,
      sauPhai.startTime === 12,
      `startTime=${sauPhai.startTime}`,
    );

    /*
     * G17h · BÁN KÍNH CỦA PHÉP LÀM TRÒN — «nó không được dời mốc cắt đi đâu xa».
     *
     * Bảng số trim (`paintTrim`) in `trim.nextStart/nextEnd`, tức con số CHƯA tròn, với 2 chữ số
     * thập phân. Nên con số cuối cùng người dựng đọc lúc nhả tay có thể lệch con số được GHI —
     * và phép này biến cái lệch ấy thành một số có TRẦN thay vì một lời hứa: tối đa NỬA KHUNG
     * (0,01667 s ở 30 fps), tức tối đa một đơn vị ở chữ số thập phân thứ hai của bảng.
     *
     * Đây cũng là phép chặn kiểu hỏng nguy hiểm nhất của chính bản sửa: một phép «làm tròn» cài
     * sai (nhầm fps, nhầm đơn vị, `Math.floor` thay `Math.round`) vẫn có thể trả về số đậu đúng
     * lưới — G17 sẽ XANH — trong khi đã dời mốc cắt đi cả giây. G17 hỏi «có đúng lưới không»,
     * G17h hỏi «có còn ở CHỖ CŨ không». Phải có cả hai.
     */
    const thoPhai = 16 - 40 / pps;
    check(
      `G17h · làm tròn dời mốc tối đa NỬA KHUNG: bảng in ${thoPhai.toFixed(4)} s, store ghi ${sauPhai.endTime.toFixed(4)} s ⇒ lệch ${Math.abs(sauPhai.endTime - thoPhai).toFixed(5)} s (trần ${(0.5 / 30).toFixed(5)})`,
      Math.abs(sauPhai.endTime - thoPhai) <= 0.5 / 30 + 1e-9,
      `lệch=${Math.abs(sauPhai.endTime - thoPhai)}`,
    );

    // G17b · mép TRÁI, lưới 30. Thả ở 12·pps + 40 px = +0,81 s.
    const sauTrai = (await cuTrim(0, 12 * pps, 12 * pps + 40)).find((s) => s.id === 'seg-3')!;
    check(
      `G17b · trim mép TRÁI ⇒ \`startTime\` đậu đúng khung: ${sauTrai.startTime.toFixed(6)} s ×30 = ${(sauTrai.startTime * 30).toFixed(4)} (chưa sửa đo được 384,3106)`,
      laBoiKhung(sauTrai.startTime, 30),
      `startTime=${sauTrai.startTime} ×30=${sauTrai.startTime * 30}`,
    );
    check(
      'G17b-b · … và mép PHẢI không bị đụng: `endTime` vẫn đúng 16 s',
      sauTrai.endTime === 16,
      `endTime=${sauTrai.endTime}`,
    );

    // G17c · NGUỒN KHAI FPS THẬT 29,97 — phép duy nhất chứng minh mã đọc fps của nguồn chứ không
    // nướng cứng 30. Lưới 29,97 khác lưới 30 ngay từ khung thứ hai (0,03337 s so với 0,03333 s).
    const sau2997 = (await cuTrim(0, 12 * pps, 12 * pps + 40, 29.97)).find((s) => s.id === 'seg-3')!;
    check(
      `G17c · nguồn khai fps 29,97 ⇒ \`startTime\` đậu lưới 29,97: ${sau2997.startTime.toFixed(6)} s ×29,97 = ${(sau2997.startTime * 29.97).toFixed(4)} (chưa sửa đo được 383,9263)`,
      laBoiKhung(sau2997.startTime, 29.97),
      `startTime=${sau2997.startTime} ×29,97=${sau2997.startTime * 29.97}`,
    );
    check(
      `G17c-b · … và KHÔNG đậu lưới 30 (×30 = ${(sau2997.startTime * 30).toFixed(4)}) — nếu đậu cả hai thì phép trên đang xanh oan vì trùng số, không vì đọc đúng fps`,
      !laBoiKhung(sau2997.startTime, 30),
      `startTime×30=${sau2997.startTime * 30}`,
    );

    // G17d · LÀM TRÒN KHÔNG ĐƯỢC ĂN QUA SÀN. Kéo mép phải về tận 12·pps (−4 s): `pointermove`
    // kẹp ở `initialStart + MIN_SEGMENT_SEC`; phép tròn ở `finishTrim` chạy SAU nên nó là chỗ
    // duy nhất có thể phá cái kẹp ấy. Chiều ngược với G17 — xanh cả trước lẫn sau, đúng chủ ý.
    const sauSan = (await cuTrim(1, 16 * pps, 12 * pps, 29.97)).find((s) => s.id === 'seg-3')!;
    check(
      `G17d · kéo mép phải quá đà ⇒ clip vẫn dài ≥ ${MIN_SEGMENT_SEC} s SAU khi làm tròn (đo ${(sauSan.endTime - sauSan.startTime).toFixed(6)} s) và mép phải vẫn đậu lưới 29,97`,
      sauSan.endTime - sauSan.startTime >= MIN_SEGMENT_SEC - 1e-9 && laBoiKhung(sauSan.endTime, 29.97),
      `dài=${sauSan.endTime - sauSan.startTime} endTime×29,97=${sauSan.endTime * 29.97}`,
    );

    check(
      `G17d-b · … và MÉP TRÁI của cú trim-phải ấy vẫn ĐÚNG 12,000000 s trên nguồn 29,97 fps (đo ${sauSan.startTime.toFixed(6)}). Đây là phép bắt riêng cái bẫy CỦA CHÍNH BẢN SỬA: làm tròn cả hai mép thì 12 s tự thành 12,012012 s — một mốc cắt bị viết lại mà không ai chạm vào nó`,
      sauSan.startTime === 12,
      `startTime=${sauSan.startTime}`,
    );

    // G17e · MAGNET BẬT (mặc định) ⇒ `moveSegment` → `packTimeline` xếp lại cả dãy bằng TỔNG các
    // độ dài phía trước. Độ dài đã tròn khung thì mọi `timelineStart` cũng tròn khung — không còn
    // khe DƯỚI-MỘT-KHUNG giữa hai clip. Đây là phép canh riêng cái bẫy dòng đẩy follower: đẩy
    // bằng delta CHƯA tròn thì clip sau lệch đúng phần dư, và đó là lỗi «bung ra lại» 04/09.
    const dayMagnet = await cuTrim(1, 16 * pps, 16 * pps - 40);
    check(
      `G17e · MAGNET bật: sau cú trim, MỌI \`timelineStart\` đậu lưới khung — [${dayMagnet.map((s) => (s.timelineStart * 30).toFixed(3)).join(', ')}] (×30, phải nguyên hết; chưa sửa clip 5 đo được 455,6894)`,
      dayMagnet.every((s) => laBoiKhung(s.timelineStart, 30)),
      dayMagnet.map((s) => `${s.id}:${s.timelineStart}`).join(' '),
    );
    check(
      'G17e-b · … và dãy vẫn DỒN KHÍT: mỗi clip bắt đầu đúng chỗ clip trước kết thúc, không hở, không chồng',
      dayMagnet.every((s, i) => i === 0 ? s.timelineStart === 0 : Math.abs(s.timelineStart - (dayMagnet[i - 1].timelineStart + (dayMagnet[i - 1].endTime - dayMagnet[i - 1].startTime))) < 1e-9),
      dayMagnet.map((s) => `${s.timelineStart.toFixed(4)}→${(s.timelineStart + s.endTime - s.startTime).toFixed(4)}`).join(' '),
    );

    // ── G14…G16 · zoom theo quãng lăn, neo vào con trỏ ────────────────────────────────────
    check(
      `G14 · một nấc bánh xe (ΔY 100) = ${Math.abs(buocZoomTheoLan(100))} đơn vị (×1,22), không còn 6 (×1,38); chiều: lăn xuống = thu nhỏ`,
      buocZoomTheoLan(100) === -4 && buocZoomTheoLan(-100) === 4,
      `${buocZoomTheoLan(100)} / ${buocZoomTheoLan(-100)}`,
    );
    check(
      'G14b · một sự kiện pinch trackpad (ΔY −2,5, LẺ) = 1 đơn vị — mười sự kiện = 10 nấc, không phải 60',
      buocZoomTheoLan(-2.5) === 1 && buocZoomTheoLan(2.5) === -1 && buocZoomTheoLan(-0.3) === 1,
      `${buocZoomTheoLan(-2.5)} / ${buocZoomTheoLan(2.5)} / ${buocZoomTheoLan(-0.3)}`,
    );
    check(
      `G14c · lăn quán tính ±1000 kẹp ở ±${BUOC_LAN_TOI_DA} = đúng nấc hai nút ±; ΔY 0 ⇒ 0`,
      buocZoomTheoLan(-1000) === BUOC_LAN_TOI_DA && buocZoomTheoLan(1000) === -BUOC_LAN_TOI_DA && buocZoomTheoLan(0) === 0 && BUOC_LAN_TOI_DA === 6,
    );
    const ppsCu = zoomToPixelsPerSecond(120);
    const ppsMoi = zoomToPixelsPerSecond(116);
    const tinhHinh = { ppsCu, ppsMoi, scrollLeftPx: 30 * ppsCu - 300, beRongKhung: 1400, beRongNoiDung: 240 * ppsMoi, playheadSec: 5 };
    // Khung nhìn cũ: 23,92…52,29 s; REC ở 5 s nằm NGOÀI ⇒ đường cũ neo vào GIỮA khung (38,1 s).
    const giuaKhungSec = (tinhHinh.scrollLeftPx / ppsCu + (tinhHinh.scrollLeftPx + 1400) / ppsCu) / 2;
    const qd = neoKhiPhongTo({ ...tinhHinh, neoConTro: { sec: 30, lechPx: 300 } });
    check(
      'G15 · neo con trỏ (thuần): giây 30 đang ở 300 px dưới con trỏ ⇒ sau đổi thang vẫn ở 300 px',
      Boolean(qd) && gan(qd!.scrollLeftMoi, 30 * ppsMoi - 300, 1e-6) && qd!.neoSec === 30,
      JSON.stringify(qd),
    );
    const qd2 = neoKhiPhongTo({ ...tinhHinh, neoConTro: { sec: 30, lechPx: 1500 } });
    check(
      `G15b · con trỏ NGOÀI khung (1500 > 1400 px) ⇒ bỏ neo con trỏ, về đường cũ: REC ngoài khung nên neo GIỮA khung (${giuaKhungSec.toFixed(2)} s)`,
      Boolean(qd2) && gan(qd2!.neoSec, giuaKhungSec, 1e-6),
      JSON.stringify(qd2),
    );
    check('G15c · neo null ⇒ đường cũ nguyên vẹn', JSON.stringify(neoKhiPhongTo({ ...tinhHinh, neoConTro: null })) === JSON.stringify(neoKhiPhongTo(tinhHinh)));
    // DÂY NỐI: Timeline thật đọc neo từ store giao diện, dùng MỘT lần rồi xoá.
    await dungBan(120);
    useStore.getState().setToolMode('select');
    await nhip();
    pane.scrollLeft = 30 * ppsCu - 300;
    await nhip();
    useCongCu.getState().datNeoZoomConTro({ sec: 30, lechPx: 300 });
    useStore.getState().setTimelineZoom(116);
    await nhip();
    await nhip();
    const xSauLan = 30 * zoomToPixelsPerSecond(useStore.getState().timelineZoom) - pane.scrollLeft;
    check(
      `G16 · Timeline THẬT đọc neo con trỏ: sau ⌘+lăn giây 30 vẫn ở x = 300 px (đo lại ${xSauLan.toFixed(1)})`,
      useStore.getState().timelineZoom === 116 && gan(xSauLan, 300, 1),
      `zoom=${useStore.getState().timelineZoom} scrollLeft=${pane.scrollLeft}`,
    );
    check('G16b · neo đọc MỘT lần rồi xoá — thanh trượt/nút ± sau đó không neo nhầm vào chỗ chuột đã rời', useCongCu.getState().neoZoomConTro === null);
  }

  root.unmount();

  console.log('');
  if (failures.length > 0) {
    console.error(`✗ ${failures.length} phép thử ĐỎ:\n  - ${failures.join('\n  - ')}`);
    process.exit(1);
  }
  console.log('✓ Lưỡi dao & thanh REC: REC hiện trên thẻ, kéo được ở thước và bằng Alt, nam châm hút vào REC và NÓI RA.');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
