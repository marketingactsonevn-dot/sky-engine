/**
 * ═════════════════════════════════════════════════════════════════════════════════════════════
 * GATE NAM CHÂM NHỊP (HM-FC-05) — nối vào `check:cut:magnet`
 * ═════════════════════════════════════════════════════════════════════════════════════════════
 *
 *   npx tsx scripts/cut/verify-nam-cham-nhip.ts
 *
 * Kéo clip / lớp phủ / mép trim hít vào NHỊP của dải nhạc đã dò (`MusicTrack.nhip`, giây FILE). Không đẻ
 * nam châm thứ hai: nhịp chỉ là thêm mốc vào `collectSnapEdges`, qua `core/mocNhip.ts`.
 *
 *   A · phép đổi giây file → giây thước là phép NGƯỢC của `mocNhac` (luật audio: chỉ ĐỌC `nhacMoc.ts`).
 *       Mỗi mốc trả ra đem hỏi lại `mocNhac` thật ⇒ `trongFile` phải là đúng một giây nhịp (1e-9), ở 1×, 2×,
 *       0,5×; nhịp ngoài khối vẽ (đầu đã tỉa, đuôi) không vào.
 *   B · mật độ theo zoom: mọi nhịp ⇒ mỗi 4 ⇒ không nhịp nào; trong bộ mốc của store; công tắc hít nhịp,
 *       SNAP tắt, dải đang cầm (không hít vào nhịp của chính mình).
 *   C · ngưỡng 8 px ở HAI ĐẦU zoom (`snapEdge` + `SNAP_THRESHOLD_PX / pps`, đúng phép mọi cú kéo dùng).
 *   D · cú kéo THẬT trên `<Timeline>` (jsdom, pointer thật): thân lớp phủ thả lệch nhịp 5 px ⇒ đậu ĐÚNG nhịp;
 *       tắt hít nhịp ⇒ đậu chỗ thả (đối chứng dương). Công tắc chỉ hiện khi có dải đã dò nhịp.
 *
 * Mã trước HM-FC-05: A vắng module (✗), B/C/D không có mốc nhịp nào (✗).
 */

import { keoTha, moMoiTruong } from './dom-that';
import type { MusicTrack, OverlayItem, VideoSegment } from '../../src/cut/types';

const failures: string[] = [];
let passed = 0;
const check = (label: string, ok: boolean, detail = '') => {
  console.log(`  ${ok ? '✓' : '✗'} ${label}${ok ? '' : ` — ${detail}`}`);
  if (ok) passed += 1;
  else failures.push(label);
};
const gan = (a: number, b: number, eps = 1e-9) => Math.abs(a - b) <= eps;

/** 120 BPM, nhịp đầu ở giây 0,25 của file, 360 nhịp (3 phút). */
const NHIP: number[] = Array.from({ length: 360 }, (_, k) => 0.25 + 0.5 * k);

async function main() {
  console.log('\n═══ NAM CHÂM NHỊP — HM-FC-05\n');
  const { win } = moMoiTruong();

  /* jsdom không chạy layout — cùng ba cái ép của `verify-keo-tieng.ts` để `<Timeline>` có bề rộng. */
  const RECT = { x: 0, y: 0, width: 1200, height: 400, top: 0, left: 0, right: 1200, bottom: 400 };
  win.Element.prototype.getBoundingClientRect = function () {
    return { ...RECT, toJSON: () => RECT };
  };
  for (const ten of ['clientWidth', 'offsetWidth'] as const) {
    Object.defineProperty(win.HTMLElement.prototype, ten, { configurable: true, get: () => 1200 });
  }
  Object.defineProperty(win.HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => 400 });
  win.Element.prototype.scrollTo = function () {};
  win.Element.prototype.scrollBy = function () {};

  const React = await import('react');
  const { act } = React;
  const { createRoot } = await import('react-dom/client');
  const { useStore } = await import('../../src/cut/store/useStore');
  const { mocNhac } = await import('../../src/cut/core/nhacMoc');
  const snapMod = await import('../../src/cut/components/Timeline/snapping');
  const { collectSnapEdges, snapEdge, SNAP_THRESHOLD_PX } = snapMod;
  const { setLang } = await import('../../src/lib/i18n');
  setLang('en');

  /* Module mới vắng trên mã cũ ⇒ khối A ĐỎ chứ không làm sập cả gate. */
  let mocMod: typeof import('../../src/cut/core/mocNhip') | null = null;
  try {
    mocMod = await import('../../src/cut/core/mocNhip');
  } catch (e) {
    check('core/mocNhip.ts tồn tại', false, String(e).slice(0, 120));
  }

  // ── A · phép ngược của mocNhac ──────────────────────────────────────────────────────────────
  console.log('─── A. Giây file → giây thước = phép ngược của `mocNhac`');
  if (mocMod) {
    const { mocNhipTrenThuoc } = mocMod;
    const tapNhip = new Set(NHIP.map((b) => b.toFixed(9)));
    for (const rate of [1, 2, 0.5]) {
      const dai = {
        startTime: 10, duration: 20, sourceOffsetSec: 3, volume: 1,
        tocDo: rate === 1 ? undefined : { rate, giuCaoDo: true }, nhip: NHIP,
      };
      const moc = mocNhipTrenThuoc(dai);
      let lech = 0;
      let trongTap = 0;
      for (const t of moc) {
        const tf = mocNhac(dai, t).trongFile;
        const gan1 = NHIP.reduce((m, b) => (Math.abs(b - tf) < Math.abs(m - tf) ? b : m), NHIP[0]);
        lech = Math.max(lech, Math.abs(gan1 - tf));
        if (tapNhip.has(gan1.toFixed(9))) trongTap += 1;
      }
      /* Khối vẽ [10, 30] thước đọc file [3, 3 + 20·rate]: đếm nhịp trong khoảng ấy bằng tay. */
      const mongDoi = NHIP.filter((b) => b >= 3 - 1e-12 && b <= 3 + 20 * rate + 1e-12).length;
      check(`${rate}×: ${moc.length} mốc = ${mongDoi} nhịp trong khối vẽ (đầu đã tỉa + đuôi không vào)`,
        moc.length === mongDoi, `ra ${moc.length}`);
      check(`${rate}×: mọi mốc hỏi lại mocNhac ra đúng một giây nhịp (lệch tối đa ${lech.toExponential(1)} s)`,
        moc.length > 0 && lech <= 1e-9 && trongTap === moc.length, `lệch ${lech}`);
      check(`${rate}×: mốc nằm trong [đầu, đuôi] dải`, moc.every((t) => t >= 10 - 1e-9 && t <= 30 + 1e-9));
    }
    check('dải chưa dò nhịp ⇒ không mốc nào', mocNhipTrenThuoc({ startTime: 0, duration: 10 }).length === 0);
    check('dải rỗng nhịp ⇒ không mốc nào', mocNhipTrenThuoc({ startTime: 0, duration: 10, nhip: [] }).length === 0);
  }

  // ── B · bộ mốc của store, mật độ theo zoom ─────────────────────────────────────────────────
  console.log('─── B. Mốc nhịp trong `collectSnapEdges`, thưa theo zoom');
  const NHAC: MusicTrack = {
    id: 'nhac-nhip', title: 'bai.mp3', audioUrl: 'blob:http://localhost/nhac', sourcePath: '/tmp/bai.mp3',
    startTime: 0, duration: 120, sourceOffsetSec: 0, sourceDurationSec: 180, volume: 0.8, isMuted: false,
    fadeInSec: 0, fadeOutSec: 0, bpm: 120, nhip: NHIP,
  } as MusicTrack;
  const clip = { id: 'c1', startTime: 0, endTime: 600, timelineStart: 0, tag: 'C1', isRetained: true,
    overlayIds: [], musicIds: [] } as unknown as VideoSegment;
  const LOP: OverlayItem = {
    id: 'ov-nhip', type: 'text', text: 'Hà My & Minh Quân', startTime: 30.1, duration: 3,
    positionX: 50, positionY: 80, fontSize: 40, color: '#ffffff', opacity: 1,
  } as OverlayItem;
  const datCanh = () =>
    useStore.setState({
      segments: [clip] as never, overlays: [LOP] as never, musicTracks: [NHAC] as never, currentTime: 0,
      autoSnapping: true, ...({ hitNhip: true } as object),
    });
  datCanh();
  const coMoc = (edges: number[], t: number) => edges.some((e) => Math.abs(e - t) < 1e-9);
  // Nhịp 30,25 (chỉ số 60 — mỗi 4 ✓), 30,75 (61), 31,25 (62): không trùng mép nào khác của cảnh.
  const deep = collectSnapEdges('x', 100); // 0,5 s × 100 = 50 px ≥ 24 ⇒ mọi nhịp
  check('zoom sâu (100 px/s): nhịp 30,75 và 31,25 đều là mốc', coMoc(deep, 30.75) && coMoc(deep, 31.25), `có ${deep.length} mốc`);
  const vua = collectSnapEdges('x', 20); // 10 px < 24, 40 px ≥ 24 ⇒ mỗi 4
  check('zoom vừa (20 px/s): chỉ nhịp mỗi 4 — 30,25 có, 30,75 · 31,25 không',
    coMoc(vua, 30.25) && !coMoc(vua, 30.75) && !coMoc(vua, 31.25), `30,25:${coMoc(vua, 30.25)} 30,75:${coMoc(vua, 30.75)}`);
  const rong = collectSnapEdges('x', 5); // 2,5 px · 10 px < 24 ⇒ không nhịp nào
  check('zoom rộng (5 px/s): không nhịp nào (nam châm cũ nguyên vẹn)', !coMoc(rong, 30.25) && rong.length <= 8, `${rong.length} mốc`);
  const soMocCu = collectSnapEdges('x', 5).length;
  useStore.setState({ ...({ hitNhip: false } as object) });
  const tat = collectSnapEdges('x', 100);
  check('tắt hít nhịp ⇒ không nhịp nào, bộ mốc cũ y nguyên', !coMoc(tat, 30.75) && tat.length === soMocCu, `${tat.length} vs ${soMocCu}`);
  useStore.setState({ ...({ hitNhip: true } as object), autoSnapping: false });
  check('SNAP tắt ⇒ bộ mốc rỗng (một chỗ tắt cả tính năng)', collectSnapEdges('x', 100).length === 0);
  useStore.setState({ autoSnapping: true });
  const cuaMinh = collectSnapEdges(NHAC.id, 100);
  check('kéo CHÍNH dải nhạc ⇒ không hít vào nhịp của nó', !coMoc(cuaMinh, 30.75));

  // ── C · ngưỡng 8 px ở hai đầu zoom ──────────────────────────────────────────────────────────
  console.log('─── C. Ngưỡng 8 px ở hai đầu zoom');
  for (const [pps, nhip, ten] of [[100, 30.75, 'sâu'], [20, 30.25, 'vừa (nhịp mỗi 4)']] as const) {
    const edges = collectSnapEdges('x', pps);
    const nguong = SNAP_THRESHOLD_PX / pps;
    const a = snapEdge(nhip + 7 / pps, edges, nguong);
    const b = snapEdge(nhip + 9 / pps, edges, nguong);
    check(`zoom ${ten}: lệch 7 px ⇒ hít đúng nhịp ${nhip}`, gan(a.value, nhip) && a.guideSec !== null, `ra ${a.value}`);
    check(`zoom ${ten}: lệch 9 px ⇒ không hít`, gan(b.value, nhip + 9 / pps) && b.guideSec === null, `ra ${b.value}`);
  }
  {
    const edges = collectSnapEdges('x', 20);
    const r = snapEdge(30.75 + 1 / 20, edges, SNAP_THRESHOLD_PX / 20);
    check('zoom vừa: nhịp KHÔNG phải mỗi-4 (30,75) không hút kể cả lệch 1 px', r.guideSec === null, `ra ${r.value}`);
  }

  // ── D · cú kéo thật trên Timeline ─────────────────────────────────────────────────────────
  console.log('─── D. Cú kéo thật: thân lớp phủ trên lane Overlay');
  const { Timeline } = await import('../../src/cut/components/Timeline/Timeline');
  datCanh();
  const host = win.document.createElement('div');
  win.document.body.appendChild(host);
  const root = createRoot(host);
  await act(async () => {
    root.render(React.createElement(React.StrictMode, null, React.createElement(Timeline)));
  });
  const coCongTac = () => host.querySelector('[data-hit-nhip]') as HTMLElement | null;
  check('có dải đã dò nhịp ⇒ công tắc «Hít nhịp» hiện cạnh SNAP', Boolean(coCongTac()));
  await act(async () => { useStore.getState().setTimelineZoom(120); });
  const khoi = () => host.querySelector('[data-overlay-id="ov-nhip"]') as HTMLElement;
  const leftCua = () => Number(String(khoi().style.left).replace('px', ''));
  await act(async () => { useStore.getState().updateOverlay('ov-nhip', { startTime: 30 }); });
  const l30 = leftCua();
  await act(async () => { useStore.getState().updateOverlay('ov-nhip', { startTime: 32 }); });
  const pps = (leftCua() - l30) / 2;
  const buoc = mocMod ? mocMod.buocNhipTheoZoom(NHIP, 1, pps) : 1;
  console.log(`     pps đo từ lane = ${pps.toFixed(3)} px/s ⇒ bước nhịp ${buoc}`);
  check('thang lane đo được, đủ sâu để nhịp làm nam châm', Number.isFinite(pps) && pps > 0 && buoc >= 1, `pps=${pps} bước=${buoc}`);
  /* Nhịp đích: 30,25 là nhịp chỉ số 60 — đúng cho cả bước 1 lẫn bước 4. Đặt lớp ở 30,25 + 5 px trước, kéo
     0 → +k px sao cho đầu thô rơi đúng 5 px sau nhịp 30,25 + 2 nhịp (31,25 — chỉ bước 1) hoặc 32,25 (bước 4). */
  const dich = buoc === 1 ? 31.25 : 32.25;
  const keo = async (hit: boolean): Promise<number> => {
    await act(async () => {
      useStore.setState({ ...({ hitNhip: hit } as object) });
      useStore.getState().updateOverlay('ov-nhip', { startTime: 30.1 });
    });
    const quang = (dich + 5 / pps - 30.1) * pps;
    await act(async () => { keoTha(win, khoi(), 400, 400 + quang, 12, 20); });
    return useStore.getState().overlays.find((o) => o.id === 'ov-nhip')!.startTime;
  };
  const coHit = await keo(true);
  check(`thả lệch nhịp ${dich} đúng 5 px ⇒ đầu lớp đậu ĐÚNG nhịp`, gan(coHit, dich, 1e-6), `đậu ${coHit}`);
  const khongHit = await keo(false);
  check('[đối chứng] tắt hít nhịp ⇒ đậu đúng chỗ thả (cách nhịp 5 px)', gan(khongHit, dich + 5 / pps, 0.02), `đậu ${khongHit}`);
  /* Bấm công tắc thật ⇒ store đổi, aria-pressed đọc đúng. */
  await act(async () => { useStore.setState({ ...({ hitNhip: true } as object) }); });
  await act(async () => { coCongTac()?.click(); });
  check('bấm công tắc ⇒ hít nhịp TẮT, aria-pressed=false',
    (useStore.getState() as unknown as { hitNhip?: boolean }).hitNhip === false && coCongTac()?.getAttribute('aria-pressed') === 'false');
  await act(async () => { useStore.setState({ musicTracks: [{ ...NHAC, nhip: undefined }] as never }); });
  check('không dải nào có nhịp ⇒ công tắc ẩn (không nút giả)', coCongTac() === null);
  await act(async () => root.unmount());

  console.log('');
  if (failures.length > 0) {
    console.error(`✗ nam châm nhịp — ${passed} ✓ · ${failures.length} ✗`);
    for (const f of failures) console.error(`    · ${f}`);
    process.exit(1);
  }
  console.log(`✓ nam châm nhịp — ${passed} phép: phép ngược mocNhac · thưa theo zoom · 8 px hai đầu zoom · cú kéo thật · công tắc.`);
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
