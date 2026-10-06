/**
 * GATE «CÔNG VIỆC MỖI NHỊP» CỦA TIMELINE (mũi A, 26/08) — đếm VIỆC, không bấm GIÂY.
 *
 * WHY NOT A MILLISECOND GATE. A randomly red gate is worse than no gate (§P-9 of
 * `docs/BAY-CHUNG.md`), and a time threshold here would go red with machine load, not with
 * code quality. Nhưng thứ thật sự hỏng hôm 26/08 KHÔNG phải thời gian — nó là ĐỘ PHỨC TẠP: bốn hàm
 * thuần quét cả mảng `segments` bị gọi lại từ trong selector zustand của TỪNG `<SegmentCard>`,
 * nên một nhịp rê playhead tốn O(số thẻ × số clip). Số ấy đếm được, và đếm ra CÙNG MỘT SỐ trên
 * mọi máy.
 *
 * CÁCH ĐẾM: mỗi segment trong lô thử là một object có `overlayIds`, `isSource`, `sourceId` khai
 * bằng GETTER, mỗi getter tăng một biến đếm. Ai quét mảng thì tự khai báo mình.
 *
 *   · `overlayIds` ⇒ `attachedAddInIds` (addInCoverage.ts) — nền của badge ENC trên mỗi thẻ.
 *   · `isSource`   ⇒ `timelineOrder` / `demClipThatDangChon` (core/vungChon.ts) — nền của nút GỘP/XOÁ.
 *
 * SỐ ĐO THẬT, đo bằng chính gate này ở N = 120 clip, 60 nhịp, đã ⌘A chọn cả lô — cột «chưa vá»
 * lấy bằng cách tạm cởi nạng nhớ trong `core/nhoTheoThamChieu.ts` rồi chạy lại:
 *
 *   |                            | chưa vá   | đã vá | trần gate |
 *   |----------------------------|-----------|-------|-----------|
 *   | `overlayIds`, cả cú rê     | 1 728 000 |     0 |       960 |
 *   | `isSource`, mỗi clip/nhịp  |     129,3 |   2,3 |         6 |
 *   | `overlayIds`, cả cú kéo    | 1 838 160 |     0 |       960 |
 *   | `isSource`, mỗi clip/nhịp  |     133,8 |   2,2 |         6 |
 *
 * Trần nằm GIỮA hai thế giới, không sát mép bên nào: gấp hàng chục lần con số đã vá (một lượt vẽ
 * thêm của React hay một `set()` phụ không làm đỏ oan) mà vẫn nhỏ hơn hàng nghìn lần con số chưa
 * vá (bỏ nạng nhớ đi là đỏ ngay, không thể lọt). Đây là gate CHỐNG HỒI QUY, không phải gate tối
 * ưu: nó nói «đừng quay lại O(thẻ × clip)», không nói «phải nhanh bằng ngần này».
 *
 * Số GIÂY tương ứng — đo bằng `npm run do:muot:cut`, N=500, jsdom trên máy dev, chỉ để đối chiếu
 * độ lớn chứ không phải hợp đồng: rê playhead 7,68 → 3,60 ms/nhịp (p90 15,83 → 5,99); rê sau khi
 * chọn cả lô 14,87 → 3,10 (p90 23,59 → 8,68); kéo clip 9,04 → 3,90 (p90 10,41 → 4,46).
 *
 * MỤC C là nửa còn lại và quan trọng không kém: nạng nhớ mà trả kết quả CŨ cho dữ liệu MỚI thì
 * nhanh mà sai. Mọi hàm được bọc đều bị thử lại sau khi mảng đổi.
 *
 * Chạy: npx tsx scripts/cut/verify-cong-viec.ts   (nằm trong npm run check:cut)
 */

import { moMoiTruong } from './dom-that';

const { win } = moMoiTruong();
const g: any = globalThis;
g.IS_REACT_ACT_ENVIRONMENT = false;
/* Cùng ba cú vá môi trường của `do-muot.ts`, cùng lý do — chi tiết ở đầu file ấy. */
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

/** Bao nhiêu clip trong lô thử. Đủ lớn để O(n²) lộ ra ngay, đủ nhỏ để gate chạy dưới một giây. */
const N = 120;
const CLIP_SEC = 4;

const A = { path: '/tmp/nguon-A.mp4', name: 'nguon-A.mp4', sizeBytes: 111 };

/** Sổ đếm lượt đọc — mỗi khoá là một trường bị getter theo dõi. */
const dem = { overlayIds: 0, isSource: 0, sourceId: 0 };
const xoaDem = () => {
  dem.overlayIds = 0;
  dem.isSource = 0;
  dem.sourceId = 0;
};

/**
 * Một clip trông y hệt clip thật với mọi người đọc, nhưng ba trường nóng là getter có sổ.
 *
 * `Object.defineProperty` với `enumerable: true` để `{...seg}` và `JSON.stringify` (autosave,
 * fingerprint) vẫn thấy đủ trường — một getter ẩn sẽ làm gate này đo một hình dữ liệu khác với
 * hình mà app thật cầm.
 */
function clipCoSo(i: number, sourceId: string): Record<string, unknown> {
  const seg: Record<string, unknown> = {
    id: `seg-${i}`,
    tag: `Clip ${String(i + 1).padStart(3, '0')}`,
    startTime: i * CLIP_SEC,
    endTime: i * CLIP_SEC + CLIP_SEC,
    timelineStart: i * CLIP_SEC,
    isRetained: true,
    color: '#4f46e5',
    musicIds: [],
  };
  const doc = <T,>(ten: keyof typeof dem, giaTri: T) => {
    Object.defineProperty(seg, ten, {
      get() {
        dem[ten] += 1;
        return giaTri;
      },
      enumerable: true,
      configurable: true,
    });
  };
  doc('overlayIds', [] as string[]);
  doc('isSource', false);
  doc('sourceId', sourceId);
  return seg;
}

async function main() {
  console.log('\n═══ CÔNG VIỆC MỖI NHỊP: timeline không được quét lại cả mảng cho từng thẻ\n');

  const React = await import('react');
  const { createRoot } = await import('react-dom/client');
  const { useStore } = await import('../../src/cut/store/useStore');
  const { demClipThatDangChon, khoaVungChon, timelineOrder } = await import('../../src/cut/core/vungChon');
  const { Timeline } = await import('../../src/cut/components/Timeline/Timeline');
  const { attachedAddInIds } = await import('../../src/cut/core/addInCoverage');

  // ── Dựng bàn: một nguồn, N clip, Timeline mounted với khung nhìn thật ───────────────────
  const host = win.document.createElement('div');
  win.document.body.appendChild(host);
  const root = createRoot(host);
  root.render(React.createElement(Timeline));
  for (let i = 0; i < 200 && host.querySelectorAll('*').length < 20; i += 1) await tick();
  check('Timeline mount được', host.querySelectorAll('*').length >= 20, `${host.querySelectorAll('*').length} node`);

  const s0 = useStore.getState();
  s0.clearAll();
  s0.setSourceRef(A);
  s0.setProbe({
    durationSec: N * CLIP_SEC,
    startTimeSec: 0,
    sizeBytes: 1,
    formatName: 'mov,mp4',
    bitrateBps: 0,
    streams: [],
  });
  const sourceId = useStore.getState().sources[0].id;
  const lo = Array.from({ length: N }, (_, i) => clipCoSo(i, sourceId));
  useStore.setState({ segments: lo as never, undoStack: [], redoStack: [] });
  await tick();
  await tick();

  const theMounted = host.querySelectorAll('[data-seg-id]').length;
  check(
    `cả ${N} thẻ đều mounted (zoom mặc định không ảo hoá được ai — đúng ca dùng thật)`,
    theMounted === N,
    `${theMounted} thẻ`,
  );

  // ⌘A: chọn cả lô. Không có bước này thì các selector vùng chọn (`demClipThatDangChon`,
  // `tapVungChon`) thoát sớm và gate đo một đường mà người dựng không bao giờ đi.
  useStore.setState({
    selectedSegmentIds: lo.map((x) => x.id as string),
    selectedSegmentId: lo[0].id as string,
  });
  await tick();
  await tick();

  // ── A · sáu mươi nhịp rê playhead ────────────────────────────────────────────────────────
  console.log('\n─── A. 60 nhịp setCurrentTime (một giây rê playhead) sau khi đã chọn cả lô');
  const NHIP = 60;
  xoaDem();
  /* HAI LOẠI TRẦN, VÌ HAI LỜI HỨA KHÁC NHAU.
     · `TRAN_MANG` — «cả 60 nhịp cộng lại». Dành cho `attachedAddInIds`: nó là hàm của DUY NHẤT
       mảng segments, mà mảng ấy đứng yên suốt cú rê, nên đúng đắn là tính MỘT lần cho cả cú rê.
     · `TRAN_MOI_CLIP` — «mỗi clip, mỗi nhịp». Dành cho `isSource`, trường mà mỗi `<SegmentCard>`
       cũng đọc trên CHÍNH clip của nó (`burnedOverlayCount`/`burnedMusicCount` thoát sớm ở đó).
       Vài lượt đọc cho mỗi thẻ mỗi nhịp là công việc chính đáng và không thể bỏ; thứ phải cấm là
       MỖI THẺ QUÉT CẢ MẢNG — khi ấy con số này nhảy từ «vài» lên «bằng số clip». Số đo thật lúc
       dựng gate: 2,3 lượt/clip/nhịp (đã vá) so với ~123 lượt/clip/nhịp (chưa vá) — trần 6 nằm
       giữa hai thế giới ấy, không sát mép bên nào. */
  const TRAN_MANG = 8 * N;
  const TRAN_MOI_CLIP = 6;
  const TRAN_NHIP = TRAN_MOI_CLIP * N * NHIP;
  for (let i = 0; i < NHIP; i += 1) {
    useStore.getState().setCurrentTime((i % 40) * 0.5);
    await tick();
  }
  check(
    `overlayIds đọc ${dem.overlayIds} lượt cho cả 60 nhịp — dưới trần ${TRAN_MANG}`,
    dem.overlayIds <= TRAN_MANG,
    `${dem.overlayIds} > ${TRAN_MANG}: attachedAddInIds đang quét lại mảng segments (mỗi thẻ, mỗi nhịp)`,
  );
  check(
    `isSource đọc ${dem.isSource} lượt = ${(dem.isSource / NHIP / N).toFixed(1)} lượt mỗi clip mỗi nhịp — dưới trần ${TRAN_MOI_CLIP}`,
    dem.isSource <= TRAN_NHIP,
    `${dem.isSource} > ${TRAN_NHIP}: một selector vùng chọn đang quét lại cả mảng cho từng thẻ`,
  );

  // ── B · sáu mươi nhịp kéo clip ───────────────────────────────────────────────────────────
  console.log('\n─── B. 60 nhịp updateSegmentDrag (một giây kéo clip)');
  const giua = lo[Math.floor(N / 2)].id as string;
  useStore.getState().beginSegmentDrag(giua);
  await tick();
  xoaDem();
  for (let i = 0; i < NHIP; i += 1) {
    useStore.getState().updateSegmentDrag(i * 3, Math.floor(N / 2) + (i % 5) - 2);
    await tick();
  }
  const demKeo = { ...dem };
  useStore.getState().endSegmentDrag(false);
  await tick();
  check(
    `overlayIds đọc ${demKeo.overlayIds} lượt trong cả cú kéo — dưới trần ${TRAN_MANG}`,
    demKeo.overlayIds <= TRAN_MANG,
    `${demKeo.overlayIds} > ${TRAN_MANG}`,
  );
  check(
    `isSource đọc ${demKeo.isSource} lượt = ${(demKeo.isSource / NHIP / N).toFixed(1)} lượt mỗi clip mỗi nhịp — dưới trần ${TRAN_MOI_CLIP}`,
    demKeo.isSource <= TRAN_NHIP,
    `${demKeo.isSource} > ${TRAN_NHIP}`,
  );

  // ── C · nạng nhớ KHÔNG được nói dối khi dữ liệu đổi ──────────────────────────────────────
  /* Nửa nguy hiểm của mọi cache. Bốn hàm được bọc bằng `nhoTheoThamChieu` đều bị thử hai lượt:
     cùng mảng ⇒ CÙNG kết quả (và đúng cùng object, để chứng minh nạng có hoạt động), mảng mới
     ⇒ kết quả TƯƠI. Thiếu mục này thì một bản vá tốc độ có thể xanh cả gate A/B mà vẫn làm nút
     GỘP sáng sai hoặc badge ENC đếm sai — nhanh mà sai còn tệ hơn chậm. */
  console.log('\n─── C. nhớ theo tham chiếu: cùng mảng ⇒ cùng đáp án · mảng mới ⇒ đáp án mới');

  type Seg = Parameters<typeof timelineOrder>[0][number];
  const mocA: Seg[] = [
    { id: 'A', tag: 'A', startTime: 0, endTime: 5, timelineStart: 0, isRetained: true, overlayIds: ['ov-1'], musicIds: [] },
    { id: 'B', tag: 'B', startTime: 5, endTime: 10, timelineStart: 10, isRetained: true, overlayIds: [], musicIds: [] },
    { id: 'C', tag: 'C', startTime: 10, endTime: 15, timelineStart: 20, isRetained: true, overlayIds: [], musicIds: [] },
  ] as Seg[];
  const idsAC = ['A', 'C'];

  check('timelineOrder: cùng mảng vào ⇒ ĐÚNG một object ra', timelineOrder(mocA) === timelineOrder(mocA));
  check(
    'attachedAddInIds: cùng mảng vào ⇒ đúng một object ra, và nội dung đúng',
    attachedAddInIds(mocA) === attachedAddInIds(mocA) && attachedAddInIds(mocA).overlays.has('ov-1'),
  );
  check('demClipThatDangChon: 2 clip thường được chọn', demClipThatDangChon(mocA, idsAC) === 2);
  check('khoaVungChon: nối đúng và cùng mảng ⇒ cùng chuỗi', khoaVungChon(idsAC) === 'A,C');

  // Mảng MỚI (đúng cách store làm: map ra mảng mới) — B dời ra sau C, A và C thành liền kề.
  const mocB = mocA.map((x) => (x.id === 'B' ? { ...x, timelineStart: 30 } : x)) as Seg[];
  check(
    'mảng mới ⇒ timelineOrder tính lại, thứ tự mới đúng',
    timelineOrder(mocB).map((x) => x.id).join(',') === 'A,C,B',
    timelineOrder(mocB).map((x) => x.id).join(','),
  );
  // Bảng nhớ HAI tầng (`demClipThatDangChon`): C hoá tiêu đề mục trong mảng MỚI ⇒ chỉ còn 1 clip thật.
  const mocD = mocA.map((x) => (x.id === 'C' ? { ...x, isGroup: true } : x)) as Seg[];
  check('mảng mới ⇒ demClipThatDangChon trả TƯƠI (C nay là tiêu đề mục)', demClipThatDangChon(mocD, idsAC) === 1);
  check('mảng cũ vẫn trả đáp án cũ (không bị bản mới đè)', demClipThatDangChon(mocA, idsAC) === 2);

  const mocC = mocA.map((x) => (x.id === 'B' ? { ...x, overlayIds: ['ov-2'] } : x)) as Seg[];
  check(
    'mảng mới ⇒ attachedAddInIds thấy overlay mới',
    attachedAddInIds(mocC).overlays.has('ov-2') && attachedAddInIds(mocA).overlays.has('ov-2') === false,
  );

  // Vùng chọn ĐỔI trên cùng mảng segments — tầng hai của bảng nhớ phải phân biệt được.
  check('cùng segments, ids khác ⇒ đếm khác', demClipThatDangChon(mocA, ['A']) === 1);

  // ── Kết ──────────────────────────────────────────────────────────────────────────────────
  console.log('');
  if (failures.length > 0) {
    console.log(`✗ ${failures.length} phép thử TRƯỢT:`);
    for (const f of failures) console.log(`   · ${f}`);
    process.exitCode = 1;
    return;
  }
  console.log('✓ XANH: timeline giữ O(số clip) mỗi nhịp, và nạng nhớ không nói dối khi dữ liệu đổi.');
}

main().then(
  () => process.exit(process.exitCode ?? 0),
  (e) => {
    console.error(e);
    process.exit(1);
  },
);
