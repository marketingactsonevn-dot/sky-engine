/**
 * ═════════════════════════════════════════════════════════════════════════════════════════════
 * GATE `check:cut:giongkhung` — ĐƯỜNG GIÓNG KHI KÉO LỚP PHỦ TRÊN KHUNG XEM (HM-FC-05)
 * ═════════════════════════════════════════════════════════════════════════════════════════════
 *
 *   npx tsx scripts/cut/verify-giong-khung.ts
 *
 * Boss kéo chữ tên dâu rể vào GIỮA khung bằng một cú kéo: tâm/mép hộp bao của lớp hít vào tâm/mép khung
 * và mép/tâm lớp khác đang hiện (8 px màn hình), vạch gióng hiện lúc đang kéo và tắt khi thả.
 *
 *   A · hàm thuần `giongKhung` (components/giongKhung.ts): hộp XOAY 30° hít tâm đúng ±0,5 px; mép hộp
 *       bao đã xoay (không phải hộp thẳng) hít mép khung; mép lớp khác; gần nhất thắng; 9 px không hít;
 *       tắt một trục.
 *   B · cú kéo THẬT trên `VideoPlayer` (jsdom, pointer thật): thả lệch tâm 5 px ⇒ `positionX` đúng 50;
 *       vạch dọc hiện GIỮA cú kéo tại tâm khung, tắt khi thả; ⌘ ⇒ không hít; SNAP tắt ⇒ không hít
 *       (đối chứng dương); lớp có đường cong x ⇒ trục x không hít.
 *   C · công JS mỗi cú move (đo, không phán): kéo có hít vs ⌘ (không hít), cùng bàn.
 *
 * Mã trước HM-FC-05: A vắng module (✗), B không hít — positionX lệch 5 px, không vạch (✗).
 */

import { moMoiTruong, keoTha } from './dom-that';

const failures: string[] = [];
let passed = 0;
const check = (label: string, ok: boolean, detail = '') => {
  console.log(`  ${ok ? '✓' : '✗'} ${label}${ok ? '' : ` — ${detail}`}`);
  if (ok) passed += 1;
  else failures.push(label);
};
const gan = (a: number, b: number, eps: number) => Math.abs(a - b) <= eps;

const STAGE_W = 800;
const STAGE_H = 460;

async function main() {
  console.log('\n═══ ĐƯỜNG GIÓNG KHUNG XEM — HM-FC-05\n');
  const { win } = moMoiTruong();

  // ── A · hàm thuần ───────────────────────────────────────────────────────────────────────────
  console.log('─── A. `giongKhung` thuần');
  let mod: typeof import('../../src/cut/components/giongKhung') | null = null;
  try {
    mod = await import('../../src/cut/components/giongKhung');
  } catch (e) {
    check('components/giongKhung.ts tồn tại', false, String(e).slice(0, 120));
  }
  if (mod) {
    const { giongKhung, hopBao, NGUONG_GIONG_PX } = mod;
    const khung = { x: 0, y: 0, width: 1280, height: 720 };
    const hop = (cx: number, cy: number, w: number, h: number, rot = 0) => ({ x: cx - w / 2, y: cy - h / 2, w, h, rotationDeg: rot });
    check('tầm hít = 8 px (cùng số nam châm timeline)', NGUONG_GIONG_PX === 8);

    // Hộp xoay 30°, tâm lệch (+5,3 ; −3,7) px khỏi tâm khung ⇒ tâm hít đúng tâm khung ±0,5 px.
    const h30 = hop(640 + 5.3, 360 - 3.7, 300, 80, 30);
    const g = giongKhung(h30, khung, []);
    const cx = h30.x + h30.w / 2 + g.dx;
    const cy = h30.y + h30.h / 2 + g.dy;
    check(`hộp xoay 30° hít tâm khung ±0,5 px (ra ${cx.toFixed(3)}, ${cy.toFixed(3)})`, gan(cx, 640, 0.5) && gan(cy, 360, 0.5));
    const doc = g.duong.find((d) => d.truc === 'doc');
    const ngang = g.duong.find((d) => d.truc === 'ngang');
    check('vạch dọc tại x = 640 phủ suốt khung, vạch ngang tại y = 360',
      Boolean(doc && gan(doc.viTri, 640, 1e-9) && doc.tu === 0 && doc.den === 720 && doc.nguon === 'khung' && ngang && gan(ngang.viTri, 360, 1e-9)),
      JSON.stringify(g.duong));

    // Mép hộp BAO đã xoay: hộp vuông 200 xoay 45° có nửa bề ngang bao = 100·√2 = 141,42 — mép trái BAO cách
    // mép khung 3 px (hít), còn mép trái hộp CHƯA XOAY cách tới 44,4 px (không hít). Hàm dùng hộp thẳng sẽ ra dx = 0.
    const nuaBao = 100 * Math.SQRT2;
    const hMep = hop(nuaBao + 3, 200, 200, 200, 45);
    const gm = giongKhung(hMep, khung, []);
    check(`mép TRÁI hộp bao (xoay 45°) hít mép khung: dx = ${gm.dx.toFixed(3)} ≈ −3`, gan(gm.dx, -3, 1e-9));
    check('…trong khi mép hộp CHƯA xoay ở ngoài tầm (44 px) — tức hàm đo hộp bao, không đo hộp thẳng',
      gan(hopBao(hMep).minX, 3, 1e-9) && hMep.x > 3 + 8, `minX ${hopBao(hMep).minX} · x ${hMep.x}`);

    // 9 px ⇒ không hít (và không vạch).
    const xa = giongKhung(hop(640 + 9, 300, 100, 40), khung, []);
    check('lệch 9 px ⇒ không hít trục x, không vạch dọc', xa.dx === 0 && !xa.duong.some((d) => d.truc === 'doc'), JSON.stringify(xa));

    // Mép lớp khác: lớp B [200, 300] × [100, 160]; lớp đang kéo mép trái ở 305 ⇒ hít 300; vạch phủ cả hai hộp.
    const B = hop(250, 130, 100, 60);
    const keo = hop(305 + 40, 400, 80, 40);
    const gl = giongKhung(keo, khung, [B]);
    const vl = gl.duong.find((d) => d.truc === 'doc');
    check('mép trái hít mép PHẢI lớp khác (305 → 300)', gan(gl.dx, -5, 1e-9), `dx ${gl.dx}`);
    check('vạch gióng lớp khác phủ từ hộp kia tới hộp này (100 → 420)',
      Boolean(vl && vl.nguon === 'lop' && gan(vl.tu, 100, 1e-9) && gan(vl.den, 420, 1e-9)), JSON.stringify(vl));

    // Gần nhất thắng: tâm khung cách 6 px, mép lớp khác cách 3 px.
    const C = hop(640 - 3 - 50 + 50, 100, 100, 40); // tâm C = 637
    const gn = giongKhung(hop(640, 500, 60, 30), khung, [C]);
    check('hai đích trong tầm ⇒ đích GẦN hơn thắng', gan(gn.dx, 0, 1e-9), `dx ${gn.dx}`);
    const gn2 = giongKhung(hop(640 + 6, 500, 60, 30), khung, [hop(640 + 6 - 3, 100, 100, 40)]);
    check('tâm khung cách 6 px, tâm lớp khác cách 3 px ⇒ hít lớp khác', gan(gn2.dx, -3, 1e-9) && gn2.duong[0]?.nguon === 'lop', JSON.stringify(gn2.duong));

    // Tắt trục x (lớp có đường cong x): chỉ trục y hít.
    const gt = giongKhung(hop(640 + 4, 360 + 4, 100, 40), khung, [], { hitX: false });
    check('tắt trục x ⇒ dx = 0, dy vẫn hít', gt.dx === 0 && gan(gt.dy, -4, 1e-9));
  }

  // ── B · cú kéo thật trên VideoPlayer ──────────────────────────────────────────────────────
  console.log('─── B. Cú kéo thật trên khung xem');
  const goc = win.Element.prototype.getBoundingClientRect;
  win.Element.prototype.getBoundingClientRect = function (this: HTMLElement) {
    if (this.hasAttribute?.('data-stage-area')) {
      return { left: 0, top: 0, x: 0, y: 0, right: STAGE_W, bottom: STAGE_H, width: STAGE_W, height: STAGE_H, toJSON() {} };
    }
    const w = parseFloat(this.style?.width || '');
    const h = parseFloat(this.style?.height || '');
    if (Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0) {
      const l = parseFloat(this.style.left || '0') || 0;
      const t = parseFloat(this.style.top || '0') || 0;
      return { left: l, top: t, x: l, y: t, right: l + w, bottom: t + h, width: w, height: h, toJSON() {} };
    }
    return goc.call(this);
  };
  for (const [thuoc, canh] of [['offsetWidth', 'width'], ['offsetHeight', 'height']] as const) {
    Object.defineProperty(win.HTMLElement.prototype, thuoc, {
      configurable: true,
      get(this: HTMLElement) {
        if (this.hasAttribute?.('data-stage-area')) return canh === 'width' ? STAGE_W : STAGE_H;
        const v = parseFloat(this.style?.[canh] || '');
        return Number.isFinite(v) && v > 0 ? v : 0;
      },
    });
  }
  win.Element.prototype.scrollIntoView = function () {};

  const React = await import('react');
  const { act } = React;
  const { createRoot } = await import('react-dom/client');
  const { useStore } = await import('../../src/cut/store/useStore');
  const { VideoPlayer } = await import('../../src/cut/components/VideoPlayer');
  const { setLang } = await import('../../src/lib/i18n');
  setLang('en');

  const A = { path: '/tmp/nguon-A.mp4', name: 'nguon-A.mp4', sizeBytes: 111 };
  const s = useStore.getState();
  s.clearAll();
  s.setSourceRef(A);
  s.loadSourceClip(A.name, 100);
  s.setCurrentTime(1);
  const TEN = 'ov-ten-dau-re';
  s.addOverlay({
    id: TEN, type: 'text', text: 'Hà My & Minh Quân', startTime: 0, duration: 10,
    positionX: 45, positionY: 80, fontSize: 40, color: '#ffffff', opacity: 1,
  });
  s.setSelectedOverlayId(null);

  const host = win.document.createElement('div');
  win.document.body.appendChild(host);
  const root = createRoot(host);
  await act(async () => {
    root.render(React.createElement(React.StrictMode, null, React.createElement(VideoPlayer)));
  });
  await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
  const stage = host.querySelector('[data-overlay-stage]') as HTMLElement | null;
  if (!stage) throw new Error('không có stage');
  const W = parseFloat(stage.style.width);
  const H = parseFloat(stage.style.height);
  console.log(`     khung ${W}×${H} px`);
  const lop = () => useStore.getState().overlays.find((o) => o.id === TEN)!;
  const giongDoc = () => host.querySelector('[data-giong-khung="doc"]') as HTMLElement | null;
  const dangHien = (el: HTMLElement | null) => Boolean(el && el.style.display !== 'none');
  check('hai vạch gióng đã gắn sẵn và ẩn khi không kéo', Boolean(giongDoc()) && !dangHien(giongDoc()));

  const ev = (type: string, x: number, y: number, extra: Record<string, unknown> = {}) =>
    new win.PointerEvent(type, { bubbles: true, cancelable: true, composed: true, view: win, pointerId: 1, button: 0, buttons: 1, clientX: x, clientY: y, ...extra });

  /** Kéo thân từ tâm hiện tại sang +dx px, dừng giữa chừng để đọc vạch rồi mới thả. */
  const keoDoc = async (dx: number, extra: Record<string, unknown> = {}) => {
    const x0 = (lop().positionX / 100) * W;
    const y0 = (lop().positionY / 100) * H;
    let giua = { hien: false, left: NaN, nguon: '' };
    await act(async () => {
      stage.dispatchEvent(ev('pointerdown', x0, y0, extra));
      stage.dispatchEvent(ev('pointermove', x0 + dx / 2, y0, extra));
      stage.dispatchEvent(ev('pointermove', x0 + dx, y0, extra));
    });
    const d = giongDoc();
    giua = { hien: dangHien(d), left: parseFloat(d?.style.left ?? 'NaN'), nguon: d?.dataset.nguon ?? '' };
    await act(async () => {
      stage.dispatchEvent(ev('pointerup', x0 + dx, y0, { ...extra, buttons: 0 }));
    });
    return giua;
  };

  // B1: thả lệch tâm khung 5 px ⇒ tâm hít đúng 50 %.
  const dxB1 = W * 0.05 - 5;
  const y0 = lop().positionY;
  const g1 = await keoDoc(dxB1);
  check(`thả lệch tâm 5 px ⇒ positionX = 50 (±0,5 px) — ra ${lop().positionX.toFixed(4)}`, gan(lop().positionX, 50, (0.5 / W) * 100));
  check('kéo ngang không đổi positionY', gan(lop().positionY, y0, 1e-9));
  check(`GIỮA cú kéo: vạch dọc hiện tại tâm khung (${W / 2} px), nguồn = khung`, g1.hien && gan(g1.left, W / 2, 0.01) && g1.nguon === 'khung', JSON.stringify(g1));
  check('thả tay ⇒ vạch tắt', !dangHien(giongDoc()));

  // B2: ⌘ giữ ⇒ không hít.
  await act(async () => { useStore.getState().updateOverlay(TEN, { positionX: 45 }); });
  const g2 = await keoDoc(dxB1, { metaKey: true });
  const mong2 = 45 + (dxB1 / W) * 100;
  check(`giữ ⌘ ⇒ không hít — positionX ${lop().positionX.toFixed(3)} = ${mong2.toFixed(3)}`, gan(lop().positionX, mong2, 1e-6) && !g2.hien);

  // B3: SNAP tắt ⇒ không hít (đối chứng dương).
  await act(async () => {
    useStore.getState().updateOverlay(TEN, { positionX: 45 });
    if (useStore.getState().autoSnapping) useStore.getState().toggleAutoSnapping();
  });
  const g3 = await keoDoc(dxB1);
  check(`[đối chứng] SNAP tắt ⇒ không hít — positionX ${lop().positionX.toFixed(3)}`, gan(lop().positionX, mong2, 1e-6) && !g3.hien);
  await act(async () => { useStore.getState().toggleAutoSnapping(); });

  // B4: lớp có đường cong x (hai mốc) ⇒ trục x không hít (hộp đi theo đường cong, không theo positionX).
  await act(async () => {
    useStore.getState().updateOverlay(TEN, {
      positionX: 45,
      duongCong: { x: [{ tSec: 0, giaTri: 45 }, { tSec: 5, giaTri: 45 }] },
    } as never);
  });
  const g4 = await keoDoc(dxB1);
  check('lớp có đường cong x ⇒ trục x không hít, không vạch dọc', gan(lop().positionX, mong2, 1e-6) && !g4.hien, `ra ${lop().positionX}`);
  await act(async () => { useStore.getState().updateOverlay(TEN, { duongCong: undefined, positionX: 45 } as never); });

  // B4b: run tay khi bấm-để-chọn (2 px < sàn 3 px) sát vạch tâm (lớp lệch tâm 4 px) ⇒ KHÔNG nhảy vào tâm.
  await act(async () => { useStore.getState().updateOverlay(TEN, { positionX: 50 - (4 / W) * 100 }); });
  const truocRun = lop().positionX;
  const gRun = await keoDoc(2);
  check(`run tay 2 px sát tâm ⇒ lớp chỉ dời 2 px, không nhảy 4 px vào tâm (${truocRun.toFixed(3)} → ${lop().positionX.toFixed(3)})`,
    gan(lop().positionX, truocRun + (2 / W) * 100, 1e-6) && !gRun.hien, `ra ${lop().positionX}`);
  const gRun2 = await keoDoc(3);
  check('đi đủ 3 px ⇒ bắt đầu hít (tâm đậu 50 %)', gan(lop().positionX, 50, (0.5 / W) * 100) && gRun2.hien, `ra ${lop().positionX}`);
  await act(async () => { useStore.getState().updateOverlay(TEN, { positionX: 45 }); });

  // B5: keoTha chuẩn (4 bước) cũng hít — đường dom-that dùng cho mọi gate stage.
  await act(async () => { keoTha(win, stage, W * 0.45, W * 0.45 + dxB1, 4, H * 0.8); });
  check('keoTha 4 bước ⇒ tâm vẫn đậu 50 %', gan(lop().positionX, 50, (0.5 / W) * 100), `ra ${lop().positionX}`);

  // ── C · công JS mỗi cú move (đo, không phán) ─────────────────────────────────────────────
  console.log('─── C. Công JS mỗi cú move (jsdom, gồm lượt render React)');
  const doMove = async (extra: Record<string, unknown>) => {
    await act(async () => { useStore.getState().updateOverlay(TEN, { positionX: 30 }); });
    const x0 = 0.3 * W;
    const yy = 0.8 * H;
    const N = 200;
    let ms = 0;
    await act(async () => {
      stage.dispatchEvent(ev('pointerdown', x0, yy, extra));
      const t0 = performance.now();
      for (let i = 1; i <= N; i += 1) stage.dispatchEvent(ev('pointermove', x0 + (i % 80), yy, extra));
      ms = (performance.now() - t0) / N;
      stage.dispatchEvent(ev('pointerup', x0, yy, { ...extra, buttons: 0 }));
    });
    return ms;
  };
  const mau: { hit: number[]; tat: number[] } = { hit: [], tat: [] };
  for (let k = 0; k < 5; k += 1) {
    mau.tat.push(await doMove({ metaKey: true }));
    mau.hit.push(await doMove({}));
  }
  const trungVi = (a: number[]) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
  console.log(`     trung vị 5 lượt × 200 move: không hít (⌘) ${trungVi(mau.tat).toFixed(4)} ms · có hít ${trungVi(mau.hit).toFixed(4)} ms`);
  if (mod) {
    const khung = { x: 0, y: 0, width: 1280, height: 720 };
    const lopKhac = Array.from({ length: 12 }, (_, i) => ({ x: 50 + i * 90, y: 60 + i * 40, w: 80, h: 30, rotationDeg: i * 7 }));
    const N = 100_000;
    const t0 = performance.now();
    let tong = 0;
    for (let i = 0; i < N; i += 1) tong += mod.giongKhung({ x: 300 + (i % 300), y: 200, w: 120, h: 40, rotationDeg: 15 }, khung, lopKhac).dx;
    const us = ((performance.now() - t0) / N) * 1000;
    console.log(`     giongKhung thuần, 12 lớp khác: ${us.toFixed(3)} µs/lần (tổng ${tong.toFixed(1)})`);
    check(`giongKhung thuần < 20 µs/lần với 12 lớp khác (${us.toFixed(3)} µs)`, us < 20);
  }

  await act(async () => root.unmount());
  console.log('');
  if (failures.length > 0) {
    console.error(`✗ check:cut:giongkhung — ${passed} ✓ · ${failures.length} ✗`);
    for (const f of failures) console.error(`    · ${f}`);
    process.exit(1);
  }
  console.log(`✓ check:cut:giongkhung — ${passed} phép: hàm thuần (xoay 30° ±0,5 px) · cú kéo thật · ⌘ · SNAP tắt · đường cong.`);
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
