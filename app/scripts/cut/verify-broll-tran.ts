/**
 * GATE KẸP MÉP PHẢI B-ROLL THEO ĐỘ DÀI FILE — chạy trong `npm run check:cut:broll` (HM-FC-31).
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * LỖI GATE NÀY SINH RA ĐỂ BỊT — đo lại bằng render thật trước khi sửa (luật «đo trước khi sửa»)
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Measured on the code before the fix (WS-FAST-CUT-XUAT §3), real path store → `resolveClipAddIns` →
 * `buildCutArgs` → ffmpeg sidecar: black 8 s background + 4 s B-roll with rising luma, layer stretched to
 * 8 s ⇒ centre luma @1·3·5·7 s = 63 · 179 · 235 · 235 (2×: 121 · 235 · 235 · 235). After the file ends the
 * LAST frame freezes with no message, in the viewer too. Root cause: `OverlayItem` did not carry the file
 * length, so the trim handle had nothing to clamp to. The rule lives in `src/cut/core/doDaiBroll.ts`.
 *
 * BẢY KHỐI — khối A–D, G hỏi HÀNH VI (store, DOM thật, lưu-mở, file ra) nên chạy được trên mã cũ và ĐỎ ở
 * đó; khối E, F hỏi hai module mới (thiếu module ⇒ ĐỎ, không sập):
 *   A · CỬA STORE — `updateOverlay` kẹp mọi bản vá đòi khung sau hết file; đối chứng dương: file dài hơn
 *       cửa sổ / chưa đo / đo không được / ảnh ⇒ kéo tự do. Lớp cũ đang quá file: KHÔNG tự cắt khi dời,
 *       đổi độ mờ, đổi tốc độ — chỉ không cho tệ hơn.
 *   B · THƯỚC THẬT — `<Timeline>` trong jsdom, chuỗi chuột thật trên tay nắm: mép phải dừng ở hết file,
 *       mép trái lùi quá đầu file dừng đúng chỗ; thẻ lớp quá file gạch vàng đúng khúc đứng hình.
 *   C · INSPECTOR — lời báo + nút «Cắt về hết file» (một bước undo), dòng độ dài file, ô «Kết thúc» kẹp.
 *   D · LƯU-MỞ — trường sống qua vòng ghi/đọc, chỉ họ `video`, rác bị bỏ.
 *   E · HÀNG ĐO LƯỜI — mỗi file đo một lần, tuần tự, sổ phiên lấp lại sau ⌘Z, đo hỏng ghi 0 không thử lại,
 *       lớp đổi file giữa chừng không nhận số của file cũ, không vào lịch sử.
 *   F · IDENTITY — trường mới không đổi một byte argv, không đổi con dấu.
 *   G · RENDER THẬT — đối chứng dương (exporter vẫn đứng hình khi lớp quá file: phép đo thấy được lỗi),
 *       rồi cùng lớp đi qua cử chỉ kéo ⇒ file ra hết đứng hình, ở 1× và 2×.
 *
 * Chạy: npx tsx scripts/cut/verify-broll-tran.ts   (trong `npm run check:cut:broll`)
 */
import { keoTha, moMoiTruong, bamTrai, goInput } from './dom-that';

const { win } = moMoiTruong();
const g: any = globalThis;
g.IS_REACT_ACT_ENVIRONMENT = false;
/* Cùng bộ vá môi trường của `verify-dao-rec.ts` — Timeline dựng cả cây thật. */
win.HTMLMediaElement.prototype.pause = () => {};
win.HTMLMediaElement.prototype.load = () => {};
g.HTMLMediaElement = win.HTMLMediaElement;
win.Element.prototype.scrollTo = function () {};
win.Element.prototype.scrollIntoView = function () {};
win.requestAnimationFrame = (cb: any) => setTimeout(() => cb(Date.now()), 0);
win.cancelAnimationFrame = (id: any) => clearTimeout(id);
g.requestAnimationFrame = win.requestAnimationFrame;
g.cancelAnimationFrame = win.cancelAnimationFrame;
Object.defineProperty(win.HTMLElement.prototype, 'clientWidth', { get: () => 1400, configurable: true });
Object.defineProperty(win.HTMLElement.prototype, 'clientHeight', { get: () => 240, configurable: true });

import { execFile } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const run = promisify(execFile);
let passed = 0;
const failures: string[] = [];
const check = (ten: string, ok: boolean, chiTiet = ''): void => {
  if (ok) { passed += 1; console.log(`  ✓ ${ten}`); }
  else { failures.push(ten); console.log(`  ✗ ${ten}${chiTiet ? ` — ${chiTiet}` : ''}`); }
};
const tick = () => new Promise((r) => setTimeout(r, 0));
const nhip = async () => { await tick(); await tick(); await tick(); };
const gan = (a: number | undefined, b: number, dung = 1e-6) => a !== undefined && Math.abs(a - b) < dung;

const HERE = fileURLToPath(new URL('.', import.meta.url));
const FFMPEG = join(HERE, '..', '..', 'src-tauri', 'binaries', 'ffmpeg-aarch64-apple-darwin');

async function main(): Promise<void> {
  const React = await import('react');
  const { createRoot } = await import('react-dom/client');
  const { useStore } = await import('../../src/cut/store/useStore');
  const { Timeline } = await import('../../src/cut/components/Timeline/Timeline');
  const { OverlayInspector } = await import('../../src/cut/components/OverlayInspector');
  const { buildCutArgs } = await import('../../src/cut/engine/ffmpegArgs');
  const { DEFAULT_RENDER_SETTINGS } = await import('../../src/cut/core/types');
  const { resolveClipAddIns } = await import('../../src/cut/services/mediaExportService');
  const { addInsDigestOf } = await import('../../src/cut/core/addInCoverage');
  const { buildProjectDocument, parseProjectDocument } = await import('../../src/cut/services/projectSchema');
  type OverlayItem = import('../../src/cut/types').OverlayItem;
  /* Hai module MỚI — vắng trên mã cũ. Nạp mềm để khối E/F đỏ thành PHÉP, không làm sập cả gate. */
  const core = await import('../../src/cut/core/doDaiBroll').catch(() => null);
  const hang = await import('../../src/cut/services/doDaiBrollLuoi').catch(() => null);

  const lop = (them: Partial<OverlayItem> = {}): OverlayItem => ({
    id: 'b1', type: 'video', startTime: 0, duration: 4, positionX: 50, positionY: 50, opacity: 1,
    sourcePath: '/tmp/b1.mp4', contentUrl: 'asset://b1', sourceInSec: 0, sourceDurationSec: 4, ...them,
  } as OverlayItem);
  const sauVa = (ov: OverlayItem, va: Partial<OverlayItem>): OverlayItem => {
    useStore.getState().clearAll();
    useStore.setState({ overlays: [ov], undoStack: [], redoStack: [] } as never);
    useStore.getState().updateOverlay(ov.id, va);
    return useStore.getState().overlays[0];
  };
  const tomTat = (ov: OverlayItem) =>
    `start ${ov.startTime} · dài ${ov.duration} · đọc từ ${ov.sourceInSec ?? 0} · file ${ov.sourceDurationSec}`;

  // ══════════════════════════════════════════════════════════════════════════════════════════
  console.log('─── A · CỬA STORE: updateOverlay kẹp mọi đường ghi');
  {
    const a1 = sauVa(lop(), { duration: 8 });
    check('A1 · kéo dài 4 → 8 s trên file 4 s ⇒ dừng ở 4 s (hết file)', gan(a1.duration, 4), tomTat(a1));
    const a2 = sauVa(lop({ duration: 2, tocDo: { rate: 2, giuCaoDo: true } }), { duration: 5 });
    check('A2 · B-roll 2× trên file 4 s ⇒ dừng ở 2 s thước (tính cả tốc độ riêng)', gan(a2.duration, 2), tomTat(a2));
    const a3 = sauVa(lop({ duration: 2, sourceInSec: 1 }), { duration: 6 });
    check('A3 · đọc từ giây 1 ⇒ còn 3 s ⇒ dừng ở 3 s', gan(a3.duration, 3), tomTat(a3));
    const a4 = sauVa(lop({ sourceDurationSec: 20 }), { duration: 8 });
    check('A4 · [đối chứng] file 20 s DÀI HƠN cửa sổ ⇒ kéo tự do tới 8 s', gan(a4.duration, 8), tomTat(a4));
    const a5 = sauVa(lop({ sourceDurationSec: undefined }), { duration: 8 });
    check('A5 · [đối chứng] chưa đo độ dài ⇒ không trần (y như trước)', gan(a5.duration, 8), tomTat(a5));
    const a6 = sauVa(lop({ sourceDurationSec: 0 }), { duration: 8 });
    check('A6 · [đối chứng] đo không được (0) ⇒ không trần — trần đoán mò tệ hơn không trần', gan(a6.duration, 8), tomTat(a6));
    const a7 = sauVa(lop({ type: 'image', sourcePath: '/tmp/a.png' }), { duration: 8 });
    check('A7 · [đối chứng] ẢNH mang nhầm trường ⇒ luật không đụng', gan(a7.duration, 8), tomTat(a7));

    const cu = lop({ duration: 8 });
    const a8a = sauVa(cu, { startTime: 3 });
    const a8b = sauVa(cu, { opacity: 0.5 });
    const a8c = sauVa(cu, { tocDo: undefined, duration: 8 });
    check('A8 · lớp CŨ đang quá file (8 s trên 4 s): dời · đổi độ mờ · bản vá trung tính ⇒ KHÔNG tự cắt',
      gan(a8a.duration, 8) && gan(a8a.startTime, 3) && gan(a8b.duration, 8) && gan(a8c.duration, 8),
      [a8a, a8b, a8c].map(tomTat).join(' | '));
    const a9a = sauVa(cu, { duration: 9 });
    const a9b = sauVa(cu, { duration: 6 });
    check('A9 · lớp cũ đang quá: kéo dài thêm ⇒ đứng ở 8 (không tệ hơn); co lại 6 ⇒ 6',
      gan(a9a.duration, 8) && gan(a9b.duration, 6), `${tomTat(a9a)} | ${tomTat(a9b)}`);

    const a10 = sauVa(lop({ startTime: 2, duration: 2, sourceDurationSec: 3 }), { startTime: 0, duration: 4 });
    check('A10 · tỉa TRÁI lùi quá đầu file (file 3 s, mép phải đứng ở 4) ⇒ mép trái dừng ở 1, dài 3, đọc từ 0',
      gan(a10.startTime, 1) && gan(a10.duration, 3) && gan(a10.sourceInSec ?? 0, 0), tomTat(a10));
    const a11 = sauVa(lop({ startTime: 5, duration: 2, sourceInSec: 2, sourceDurationSec: 10 }), { startTime: 4, duration: 3 });
    check('A11 · [đối chứng] tỉa trái TRONG file ⇒ y như trước (bắt đầu 4, dài 3, đọc từ 1)',
      gan(a11.startTime, 4) && gan(a11.duration, 3) && gan(a11.sourceInSec, 1), tomTat(a11));
    const a12 = sauVa(lop(), { tocDo: { rate: 2, giuCaoDo: true }, duration: 2 });
    check('A12 · thanh Tốc độ (1× → 2×, độ dài co theo) ⇒ đi qua nguyên vẹn', gan(a12.duration, 2) && a12.tocDo?.rate === 2, tomTat(a12));
    const a13 = sauVa(lop(), { sourceInSec: 3, duration: 4 });
    check('A13 · đọc từ giây 3 + dài 4 trên file 4 s ⇒ dài co về 1', gan(a13.duration, 1) && gan(a13.sourceInSec, 3), tomTat(a13));
    const a14 = sauVa(lop(), { sourceInSec: 3 });
    check('A14 · CHỈ dời mép đọc tới 3 (dài 4, file 4) ⇒ mép đọc lùi về chỗ còn vừa (0)', gan(a14.sourceInSec ?? 0, 0) && gan(a14.duration, 4), tomTat(a14));
    const a15 = sauVa(lop(), { sourcePath: '/tmp/khac.mp4', contentUrl: 'asset://khac' });
    check('A15 · nối sang FILE KHÁC ⇒ độ dài của file cũ bị xoá (để đo lại), không áp nhầm trần',
      a15.sourceDurationSec === undefined && a15.sourcePath === '/tmp/khac.mp4', tomTat(a15));

    useStore.getState().clearAll();
    useStore.setState({ overlays: [lop({ sourceDurationSec: undefined }), lop({ id: 'a1', type: 'image', sourceDurationSec: undefined })], undoStack: [], redoStack: [] } as never);
    const truoc = useStore.getState().undoStack.length;
    let loi = '';
    try {
      (useStore.getState() as unknown as { ghiDoDaiFileBroll: (b: Record<string, number>) => void }).ghiDoDaiFileBroll({ b1: 4.5, a1: 9 });
    } catch (e) { loi = String(e); }
    const [v, anh] = useStore.getState().overlays;
    check('A16 · `ghiDoDaiFileBroll`: ghi số đo cho B-roll, KHÔNG vào lịch sử, không đụng ảnh',
      !loi && v.sourceDurationSec === 4.5 && anh.sourceDurationSec === undefined && useStore.getState().undoStack.length === truoc,
      loi || `${v.sourceDurationSec} · ${anh.sourceDurationSec} · undo ${truoc}→${useStore.getState().undoStack.length}`);
  }

  // ══════════════════════════════════════════════════════════════════════════════════════════
  console.log('\n─── B · THƯỚC THẬT: chuỗi chuột trên tay nắm của <Timeline>');
  const host = win.document.createElement('div');
  win.document.body.appendChild(host);
  const root = createRoot(host);
  root.render(React.createElement(Timeline));
  for (let i = 0; i < 200 && host.querySelectorAll('*').length < 20; i += 1) await tick();

  const A = { path: '/tmp/nguon-A.mp4', name: 'nguon-A.mp4', sizeBytes: 111 };
  const dungBan = async (ov: OverlayItem) => {
    const s = useStore.getState();
    s.clearAll();
    s.setSourceRef(A);
    s.setProbe({ durationSec: 40, startTimeSec: 0, sizeBytes: 1, formatName: 'mov,mp4', bitrateBps: 0, streams: [] });
    const sourceId = useStore.getState().sources[0].id;
    useStore.setState({
      segments: [0, 1].map((i) => ({
        id: `seg-${i}`, tag: `Clip ${i + 1}`, startTime: i * 20, endTime: i * 20 + 20, timelineStart: i * 20,
        isRetained: true, overlayIds: i === 0 ? [ov.id] : [], musicIds: [], isSource: false, sourceId,
      })) as never,
      overlays: [ov],
      undoStack: [],
      redoStack: [],
    } as never);
    useStore.getState().setCurrentTime(0);
    await nhip();
    await nhip();
  };
  const theLop = (id: string) => host.querySelector(`[data-overlay-id="${id}"]`) as HTMLElement | null;
  const tayNam = (id: string) => Array.from(theLop(id)?.children ?? []).filter((c) => String((c as HTMLElement).className).includes('cursor-ew-resize')) as HTMLElement[];
  const ppsCua = (id: string, dai: number) => parseFloat(theLop(id)?.style.width ?? '0') / dai;
  const keoMep = async (id: string, ben: 'trai' | 'phai', giay: number, dai: number) => {
    const [trai, phai] = tayNam(id);
    const el = ben === 'trai' ? trai : phai;
    if (!el) return false;
    const pps = ppsCua(id, dai);
    keoTha(win, el, 500, 500 + giay * pps, 8);
    await nhip();
    return true;
  };

  {
    await dungBan(lop({ startTime: 5, duration: 3, sourceDurationSec: 4 }));
    const coThe = Boolean(theLop('b1')) && tayNam('b1').length === 2;
    check('B0 · dàn cảnh: thẻ B-roll lên DOM với hai tay nắm (phép dưới không xanh rỗng)', coThe);
    await keoMep('b1', 'phai', 7, 3);
    const b1 = useStore.getState().overlays[0];
    check('B1 · kéo mép phải +7 s trên file 4 s ⇒ dừng ở 4 s (hết file)', gan(b1.duration, 4, 1e-3), tomTat(b1));

    await dungBan(lop({ startTime: 5, duration: 3, sourceDurationSec: 20 }));
    await keoMep('b1', 'phai', 7, 3);
    const b2 = useStore.getState().overlays[0];
    check('B2 · [đối chứng] cùng cú kéo trên file 20 s ⇒ kéo tự do tới 10 s', gan(b2.duration, 10, 0.05), tomTat(b2));

    await dungBan(lop({ startTime: 10, duration: 3, sourceDurationSec: 4 }));
    await keoMep('b1', 'trai', -5, 3);
    const b3 = useStore.getState().overlays[0];
    check('B3 · kéo mép trái lùi 5 s (đọc từ 0, file 4 s) ⇒ mép trái dừng ở giây 9, dài 4',
      gan(b3.startTime, 9, 1e-3) && gan(b3.duration, 4, 1e-3), tomTat(b3));

    await dungBan(lop({ startTime: 10, duration: 3, sourceDurationSec: undefined }));
    await keoMep('b1', 'trai', -5, 3);
    const b4 = useStore.getState().overlays[0];
    check('B4 · [đối chứng] chưa đo độ dài ⇒ mép trái lùi tự do tới giây 5', gan(b4.startTime, 5, 0.05) && gan(b4.duration, 8, 0.05), tomTat(b4));

    await dungBan(lop({ startTime: 2, duration: 8, sourceDurationSec: 4 }));
    const gach = theLop('b1')?.querySelector('[data-broll-dung-hinh]') as HTMLElement | null;
    const title = theLop('b1')?.getAttribute('title') ?? '';
    check('B5 · thẻ lớp 8 s trên file 4 s gạch ĐÚNG nửa đuôi (khúc đứng hình), tooltip nói ra',
      Boolean(gach) && gan(parseFloat(gach?.style.width ?? '0'), 50, 0.01) && /4\.0s/.test(title),
      `gạch ${gach?.style.width ?? 'vắng'} · title «${title.split('\n').slice(0, 4).join(' / ')}»`);
    await dungBan(lop({ startTime: 2, duration: 4, sourceDurationSec: 4 }));
    check('B6 · [đối chứng] lớp dừng đúng hết file ⇒ không gạch', !theLop('b1')?.querySelector('[data-broll-dung-hinh]'));
  }
  root.unmount();

  // ══════════════════════════════════════════════════════════════════════════════════════════
  console.log('\n─── C · INSPECTOR: lời báo, nút «Cắt về hết file», ô Kết thúc');
  {
    const hostI = win.document.createElement('div');
    win.document.body.appendChild(hostI);
    const rootI = createRoot(hostI);
    const moBang = async (ov: OverlayItem) => {
      useStore.getState().clearAll();
      useStore.setState({ overlays: [ov], selectedOverlayId: ov.id, undoStack: [], redoStack: [] } as never);
      await nhip();
    };
    rootI.render(React.createElement(OverlayInspector));
    await moBang(lop({ duration: 8 }));
    const bao = hostI.querySelector('[data-broll-qua-file]');
    const nut = hostI.querySelector('[data-broll-cat-het-file]') as HTMLElement | null;
    check('C1 · lớp quá file ⇒ lời báo + nút «Cắt về hết file»', Boolean(bao) && Boolean(nut));
    if (nut) bamTrai(win, nut);
    await nhip();
    const c2 = useStore.getState().overlays[0];
    check('C2 · bấm nút ⇒ dài đúng 4 s, MỘT bước undo; lời báo biến mất',
      gan(c2.duration, 4) && useStore.getState().undoStack.length === 1 && !hostI.querySelector('[data-broll-qua-file]'),
      `${tomTat(c2)} · undo ${useStore.getState().undoStack.length}`);
    check('C3 · lớp hợp lệ ⇒ dòng «File dài … — lớp này đọc tới …», không lời báo',
      Boolean(hostI.querySelector('[data-broll-do-dai-file]')) && !hostI.querySelector('[data-broll-qua-file]'));
    await moBang(lop({ sourceDurationSec: 0 }));
    check('C4 · đo không được (0) ⇒ lời trung tính «chưa đọc được độ dài»', Boolean(hostI.querySelector('[data-broll-khong-do]')));
    await moBang(lop({ duration: 2 }));
    const oRa = hostI.querySelector('[data-overlay-end]') as HTMLInputElement | null;
    if (oRa) { goInput(win, oRa, '12'); oRa.dispatchEvent(new win.FocusEvent('blur', { bubbles: false })); oRa.dispatchEvent(new win.FocusEvent('focusout', { bubbles: true })); }
    await nhip();
    const c5 = useStore.getState().overlays[0];
    const oRaSau = hostI.querySelector('[data-overlay-end]') as HTMLInputElement | null;
    check('C5 · gõ «Kết thúc» = 12 trên file 4 s ⇒ dài 4, ô hiện 4', gan(c5.duration, 4) && oRaSau?.value === '4', `${tomTat(c5)} · ô «${oRaSau?.value}»`);
    rootI.unmount();
  }

  // ══════════════════════════════════════════════════════════════════════════════════════════
  console.log('\n─── D · LƯU-MỞ');
  {
    useStore.getState().clearAll();
    useStore.setState({ overlays: [lop({ sourceDurationSec: 12.5 }), lop({ id: 'b0', sourceDurationSec: 0 })] } as never);
    const doc = parseProjectDocument(JSON.stringify(buildProjectDocument(useStore.getState())));
    check('D1 · độ dài file (12,5) và «đo không được» (0) sống qua một vòng lưu-mở',
      doc.overlays[0]?.sourceDurationSec === 12.5 && doc.overlays[1]?.sourceDurationSec === 0,
      JSON.stringify(doc.overlays.map((o) => o.sourceDurationSec)));
    const tho = JSON.parse(JSON.stringify(buildProjectDocument(useStore.getState())));
    tho.overlays = [
      { ...lop({ id: 'x1' }), sourceDurationSec: -3 },
      { ...lop({ id: 'x2' }), sourceDurationSec: 'bốn' },
      { ...lop({ id: 'x3', type: 'image', sourcePath: '/tmp/a.png' }), sourceDurationSec: 4 },
    ];
    const rac = parseProjectDocument(JSON.stringify(tho));
    check('D2 · file sửa tay: số âm / chữ / trường trên ẢNH ⇒ bỏ lúc ĐỌC',
      rac.overlays.every((o) => o.sourceDurationSec === undefined), JSON.stringify(rac.overlays.map((o) => o.sourceDurationSec)));
  }

  // ══════════════════════════════════════════════════════════════════════════════════════════
  console.log('\n─── E · HÀNG ĐO LƯỜI (phép đo tiêm)');
  if (!hang) {
    check('E0 · module `services/doDaiBrollLuoi.ts` có mặt', false, 'chưa có hàng đo lười');
  } else {
    hang.quenSoDoDaiBroll();
    const soDo: string[] = [];
    let dangDo = 0;
    let dinhDangDo = 0;
    const doGia = (bang: Record<string, number | null>) => async (l: { sourcePath?: string; contentUrl?: string }) => {
      const k = l.sourcePath ?? '';
      soDo.push(k);
      dangDo += 1;
      dinhDangDo = Math.max(dinhDangDo, dangDo);
      await new Promise((r) => setTimeout(r, 5));
      dangDo -= 1;
      return bang[k] ?? null;
    };
    const ghi = (b: Record<string, number>) => useStore.getState().ghiDoDaiFileBroll(b);
    const doc = () => useStore.getState().overlays;
    useStore.getState().clearAll();
    useStore.setState({
      overlays: [
        lop({ id: 'e1', sourceDurationSec: undefined, sourcePath: '/tmp/f1.mp4' }),
        lop({ id: 'e2', sourceDurationSec: undefined, sourcePath: '/tmp/f1.mp4' }),
        lop({ id: 'e3', sourceDurationSec: undefined, sourcePath: '/tmp/f2.mp4' }),
        lop({ id: 'e4', type: 'image', sourceDurationSec: undefined, sourcePath: '/tmp/a.png' }),
      ],
      undoStack: [],
      redoStack: [],
    } as never);
    const bangThat = { '/tmp/f1.mp4': 6, '/tmp/f2.mp4': 3.5, '/tmp/hong.mp4': null };
    await hang.capNhatDoDaiBroll(doc, doGia(bangThat), ghi);
    const [e1, e2, e3, e4] = useStore.getState().overlays;
    check('E1 · hai lớp chung một file đo MỘT lần; ghi đủ ba B-roll; ảnh không đo, không ghi',
      soDo.length === 2 && e1.sourceDurationSec === 6 && e2.sourceDurationSec === 6 && e3.sourceDurationSec === 3.5 && e4.sourceDurationSec === undefined,
      `${soDo.join(',')} · ${[e1, e2, e3, e4].map((o) => o.sourceDurationSec).join(',')}`);
    check('E2 · tuần tự: không bao giờ quá một phép đo cùng lúc', dinhDangDo === 1, String(dinhDangDo));
    check('E3 · ghi số đo KHÔNG vào lịch sử', useStore.getState().undoStack.length === 0, String(useStore.getState().undoStack.length));
    await hang.capNhatDoDaiBroll(doc, doGia(bangThat), ghi);
    check('E4 · gọi lại ⇒ không đo lại file nào', soDo.length === 2, soDo.join(','));
    useStore.setState({ overlays: useStore.getState().overlays.map((o) => ({ ...o, sourceDurationSec: undefined })) } as never);
    await hang.capNhatDoDaiBroll(doc, doGia(bangThat), ghi);
    check('E5 · ⌘Z trả về lớp THIẾU trường ⇒ lấp từ sổ phiên, không đo lại',
      soDo.length === 2 && useStore.getState().overlays[0].sourceDurationSec === 6, `${soDo.length} · ${useStore.getState().overlays[0].sourceDurationSec}`);
    useStore.setState({ overlays: [lop({ id: 'h1', sourceDurationSec: undefined, sourcePath: '/tmp/hong.mp4' })] } as never);
    await hang.capNhatDoDaiBroll(doc, doGia(bangThat), ghi);
    await hang.capNhatDoDaiBroll(doc, doGia(bangThat), ghi);
    check('E6 · đo hỏng ⇒ ghi 0 («không đo được»), và không thử lại trong phiên',
      useStore.getState().overlays[0].sourceDurationSec === 0 && soDo.filter((k) => k === '/tmp/hong.mp4').length === 1,
      `${useStore.getState().overlays[0].sourceDurationSec} · ${soDo.join(',')}`);
    hang.quenSoDoDaiBroll();
    useStore.setState({ overlays: [lop({ id: 'n1', sourceDurationSec: undefined, sourcePath: '/tmp/f1.mp4' })] } as never);
    const doCham = async () => {
      // Trong lúc đang đo file cũ, người dựng nối lớp sang file khác.
      useStore.setState({ overlays: [lop({ id: 'n1', sourceDurationSec: undefined, sourcePath: '/tmp/moi.mp4' })] } as never);
      return 6;
    };
    const doTron = async (l: { sourcePath?: string }) => (l.sourcePath === '/tmp/f1.mp4' ? doCham() : 9);
    await hang.capNhatDoDaiBroll(doc, doTron, ghi);
    const sauLuot1 = useStore.getState().overlays[0].sourceDurationSec;
    await hang.capNhatDoDaiBroll(doc, doTron, ghi);
    const sauLuot2 = useStore.getState().overlays[0].sourceDurationSec;
    check('E7 · lớp đổi file GIỮA LÚC ĐO ⇒ không nhận số 6 của file cũ; lượt sau đo file mới ⇒ 9',
      sauLuot1 === undefined && sauLuot2 === 9, `${sauLuot1} → ${sauLuot2}`);
    hang.quenSoDoDaiBroll();
  }

  // ══════════════════════════════════════════════════════════════════════════════════════════
  console.log('\n─── F · IDENTITY: trường mới không đổi argv, không đổi con dấu');
  {
    const settings = { ...DEFAULT_RENDER_SETTINGS, outputDir: '/tmp/o', mode: 'precise', encoder: 'h264', quality: 26 } as never;
    const seg = { id: 'c1', startTime: 0, endTime: 8, timelineStart: 0, tag: 'c1', isRetained: true, overlayIds: ['b1'], musicIds: [] } as never;
    const argvCua = (ov: OverlayItem) => {
      const r = resolveClipAddIns(seg, { overlays: [ov], musicTracks: [], attachedOverlayIds: new Set(['b1']) });
      return JSON.stringify(buildCutArgs({ inputPath: '/tmp/in.mp4', outputPath: '/tmp/out.mp4', start: 0, end: 8, mode: 'precise', settings, probe: null, addIns: r.addIns } as never));
    };
    const ca = [lop({ startTime: 1, duration: 3 }), lop({ startTime: 1, duration: 2, sourceInSec: 1, tocDo: { rate: 1.5, giuCaoDo: true } }), lop({ duration: 8 })];
    const khongTruong = (ov: OverlayItem) => { const { sourceDurationSec: _bo, ...con } = ov; return con as OverlayItem; };
    check('F1 · argv có/không `sourceDurationSec` trùng TỪNG BYTE (1× · 1,5× đọc từ 1 s · lớp cũ quá file)',
      ca.every((ov) => argvCua(ov) === argvCua(khongTruong(ov))));
    const gan1 = { overlays: new Set(['b1']), music: new Set<string>() };
    check('F2 · con dấu add-in có/không trường trùng — không clip nào stale vì mũi này',
      ca.every((ov) => JSON.stringify(addInsDigestOf(seg, gan1, [ov], [])) === JSON.stringify(addInsDigestOf(seg, gan1, [khongTruong(ov)], []))));
    if (!core) {
      check('F3 · module `core/doDaiBroll.ts` có mặt', false, 'chưa có luật độ dài file');
    } else {
      check('F3 · `kepBanVaBroll` trả CHÍNH object bản vá khi hợp lệ (không chép, không thêm khoá)',
        (() => { const va = { duration: 3 }; return core.kepBanVaBroll(lop(), va) === va; })() &&
        (() => { const va = { duration: 9 }; return core.kepBanVaBroll(lop({ type: 'image' }), va) === va; })());
      check('F4 · `giayDungHinh`: lớp 8 s / file 4 s ⇒ 4 s; 2× dài 3 s / file 4 s ⇒ 1 s; chưa đo ⇒ 0',
        gan(core.giayDungHinh(lop({ duration: 8 })), 4) &&
        gan(core.giayDungHinh(lop({ duration: 3, tocDo: { rate: 2, giuCaoDo: true } })), 1) &&
        core.giayDungHinh(lop({ duration: 8, sourceDurationSec: undefined })) === 0);
      check('F5 · dung sai báo = 0,05 s như «clip chạy quá đuôi nguồn»: quá 0,04 s ⇒ im; quá 0,06 s ⇒ báo',
        !core.quaHetFileBroll(lop({ duration: 4.04 })) && core.quaHetFileBroll(lop({ duration: 4.06 })));
    }
  }

  // ══════════════════════════════════════════════════════════════════════════════════════════
  console.log('\n─── G · RENDER THẬT: file ra hết đứng hình');
  if (!existsSync(FFMPEG)) {
    check('có sidecar ffmpeg', false, FFMPEG);
  } else {
    const work = mkdtempSync(join(tmpdir(), 'sky-broll-tran-'));
    try {
      const nen = join(work, 'nen.mp4');
      await run(FFMPEG, ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'color=c=black:s=320x240:r=30:d=8',
        '-f', 'lavfi', '-i', 'sine=frequency=440:duration=8', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', nen]);
      // B-roll 4 s, luma TĂNG DẦN theo giờ (20 + 50·t): một pixel tâm vừa nói «B-roll có ở đó», vừa nói
      // «đang ở giây thứ mấy của nó» — khung đứng hình là hai mốc giờ khác nhau cho cùng một luma.
      const bro = join(work, 'broll.mp4');
      await run(FFMPEG, ['-y', '-v', 'error', '-f', 'lavfi', '-i', "color=c=black:s=64x64:r=30:d=4,format=yuv420p,geq=lum='20+T*50':cb=128:cr=128",
        '-c:v', 'libx264', '-pix_fmt', 'yuv420p', bro]);
      const settings = { ...DEFAULT_RENDER_SETTINGS, outputDir: work, mode: 'precise', encoder: 'h264', quality: 18 } as never;
      const luma = async (file: string, t: number): Promise<number> => {
        const { stdout } = await run(FFMPEG, ['-v', 'error', '-ss', String(t), '-i', file, '-frames:v', '1',
          '-vf', 'format=gray,crop=1:1:160:120', '-f', 'rawvideo', '-'], { encoding: 'buffer' } as never) as unknown as { stdout: Buffer };
        return stdout[0];
      };
      const renderLop = async (ov: OverlayItem, ten: string): Promise<number[]> => {
        const seg = { id: 'c1', startTime: 0, endTime: 8, timelineStart: 0, tag: 'c1', isRetained: true, overlayIds: [ov.id], musicIds: [] } as never;
        const r = resolveClipAddIns(seg, { overlays: [ov], musicTracks: [], attachedOverlayIds: new Set([ov.id]) });
        const ra = join(work, `${ten}.mp4`);
        await run(FFMPEG, buildCutArgs({ inputPath: nen, outputPath: ra, start: 0, end: 8, mode: 'precise', settings, probe: null, addIns: r.addIns } as never));
        return Promise.all([1, 3, 5, 7].map((t) => luma(ra, t)));
      };
      const NEN = 30; // nền đen đọc ra 0–16; B-roll sàn 20+ ⇒ ~ ≥ 45 sau đổi dải
      const moc = { sourcePath: bro, contentUrl: 'asset://broll', heightPercent: 30, sourceDurationSec: 4 };

      const g1 = await renderLop(lop({ ...moc, duration: 8 }), 'doi-chung');
      check(`G1 · [đối chứng dương] lớp 8 s đi THẲNG ra exporter ⇒ @5·7 s vẫn thấy khung cuối (${g1.join(' · ')}): phép đo thấy được đứng hình`,
        g1[2] > NEN && g1[3] > NEN && Math.abs(g1[2] - g1[3]) <= 2, g1.join(' · '));
      const keo = sauVa(lop({ ...moc, duration: 3 }), { duration: 8 });
      const g2 = await renderLop(keo, 'sau-keo');
      check(`G2 · cùng lớp đi qua cú kéo mép phải ⇒ @1·3 s B-roll chạy (luma tăng), @5·7 s là nền (${g2.join(' · ')})`,
        g2[0] > NEN && g2[1] > g2[0] + 40 && g2[2] < NEN && g2[3] < NEN, `${g2.join(' · ')} · ${tomTat(keo)}`);
      const keo2 = sauVa(lop({ ...moc, duration: 1, tocDo: { rate: 2, giuCaoDo: true } }), { duration: 8 });
      const g3 = await renderLop(keo2, 'sau-keo-2x');
      check(`G3 · B-roll 2×: cú kéo dừng ở 2 s ⇒ @1 s còn B-roll, @3·5·7 s là nền (${g3.join(' · ')})`,
        g3[0] > NEN && g3[1] < NEN && g3[2] < NEN && g3[3] < NEN, `${g3.join(' · ')} · ${tomTat(keo2)}`);
    } catch (e) {
      check('render thật chạy trót lọt', false, String((e as { stderr?: string | Buffer }).stderr ?? e).slice(0, 600));
    } finally {
      rmSync(work, { recursive: true, force: true });
    }
  }
}

main().then(
  () => {
    console.log('');
    if (failures.length > 0) {
      console.log(`✗ B-ROLL THEO ĐỘ DÀI FILE: ${failures.length} phép trượt (${passed} đạt).`);
      process.exit(1);
    }
    console.log(`✓ B-roll theo độ dài file — ${passed} phép: cửa store · thước thật · inspector · lưu-mở · hàng đo lười · identity · render thật.`);
    process.exit(0);
  },
  (e) => {
    console.error(e);
    process.exit(1);
  },
);
