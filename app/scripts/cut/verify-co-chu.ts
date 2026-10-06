/**
 * GATE CỠ CHỮ ĐỘNG — `npm run check:cut:cochu` (HM-FC-33).
 *
 * Kênh `co` cho lớp CHỮ: tấm PNG vẽ ở ĐỈNH đường cong, ffmpeg thu theo hệ số `co(t) / đỉnh`
 * (`scale eval=frame` + `pad` hộp cố định), khung xem vẽ ở đỉnh rồi `ctx.scale` cùng hệ số. Luật và
 * lý do ở `src/cut/core/coChu.ts`.
 *
 *   A · LÕI — đỉnh, hệ số, IDENTITY khi kênh vắng (hệ số ĐÚNG 1, đỉnh = cỡ tĩnh).
 *   B · STORE — mốc NEO của kênh cỡ mang cỡ ĐANG VẼ (chữ: px@720 · ảnh: % khung), không phải số 1.
 *   C · XEM THỬ — hộp chữ (khung chọn, hit-test) thu quanh TÂM theo đúng hệ số vòng vẽ dùng.
 *   D · INSPECTOR — nút mốc cỡ nằm cạnh thanh «Cỡ chữ»; một núm hai chế độ.
 *   E · ĐƯỜNG XUẤT — `resolveClipAddIns` → `fontSize` = đỉnh CẢ đường, lát `co` đi theo; argv ba ca.
 *   F · CON DẤU — mốc cỡ đổi ⇒ dấu đổi; lát ease cắt ngang có nhãn `latCong=2` như kênh khác.
 *   G · RENDER THẬT (sidecar) — khối đặc đo bằng pixel: chiều cao tại 5 mốc ±2 %, tâm ≤ 1 px so với
 *       khung xem; rồi CHỮ THẬT (rasteriser thật trên node-canvas, cửa `stage_caption_png` giả):
 *       `pngKho` đúng IHDR, tỉ lệ cao theo hệ số, khung xem mô phỏng ≡ file ra, và độ nét khi thu
 *       nhỏ so với vẽ thẳng ở cỡ ấy (PSNR).
 *
 * `window.__TAURI_INTERNALS__` phải có TRƯỚC khi nạp engine (`isDesktop` tính lúc import — thiếu nó
 * `resolveClipAddIns` từ chối caption), cùng khuôn verify-render-that.
 */
import { moMoiTruong, bamTrai, goInput } from './dom-that';
import { execFile } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const { win } = moMoiTruong();
const SAN = mkdtempSync(join(tmpdir(), 'sky-cochu-'));
let soPngDaGhi = 0;
win.__TAURI_INTERNALS__ = {
  invoke: async (cmd: string, args: { bytes?: number[] }) => {
    if (cmd === 'stage_caption_png') {
      const p = join(SAN, `cap-${(soPngDaGhi += 1)}.png`);
      writeFileSync(p, Buffer.from(args.bytes ?? []));
      return p;
    }
    throw new Error(`lệnh giả không biết: ${cmd}`);
  },
};

const run = promisify(execFile);
let passed = 0;
let failed = 0;
const check = (ten: string, ok: boolean, chiTiet = ''): void => {
  if (ok) { passed += 1; console.log(`  ✓ ${ten}`); }
  else { failed += 1; console.log(`  ✗ ${ten}${chiTiet ? ` — ${chiTiet}` : ''}`); }
};
const HERE = fileURLToPath(new URL('.', import.meta.url));
const FFMPEG = join(HERE, '..', '..', 'src-tauri', 'binaries', 'ffmpeg-aarch64-apple-darwin');

async function main(): Promise<void> {
  const React = await import('react');
  const { act } = React;
  const { createRoot } = await import('react-dom/client');
  const { CO_CHU_DU_PHONG, coChuDinh, coChuTinh, heSoCoChu } = await import('../../src/cut/core/coChu');
  const { giaTriTai } = await import('../../src/cut/core/duongCong');
  const stage = await import('../../src/cut/components/overlayStage');
  const { useStore } = await import('../../src/cut/store/useStore');
  const { OverlayInspector } = await import('../../src/cut/components/OverlayInspector');
  const { resolveClipAddIns } = await import('../../src/cut/services/mediaExportService');
  const { buildCutArgs } = await import('../../src/cut/engine/ffmpegArgs');
  const { addInsDigestOf } = await import('../../src/cut/core/addInCoverage');
  const { DEFAULT_RENDER_SETTINGS } = await import('../../src/cut/core/types');
  type OverlayItem = import('../../src/cut/types').OverlayItem;
  type VideoSegment = import('../../src/cut/types').VideoSegment;
  type DiemMoc = import('../../src/cut/core/duongCong').DiemMoc;

  /** Ca của đặc tả: cỡ 1 → 1,15 → 1 trên 4 giây (40 → 46 → 40 px@720). */
  const NAY: DiemMoc[] = [{ tSec: 0, giaTri: 40 }, { tSec: 2, giaTri: 46 }, { tSec: 4, giaTri: 40 }];
  const chu = (them: Partial<OverlayItem> = {}): OverlayItem => ({
    id: 'tc', type: 'text', text: 'Nguyễn ♥ Thảo', startTime: 0, duration: 4, positionX: 50, positionY: 50,
    fontSize: 40, color: '#ffffff', opacity: 1, ...them,
  });

  console.log('─── A · LÕI (core/coChu.ts)');
  {
    check('cỡ tĩnh: fontSize dương thì chính nó; vắng / 0 thì 24 — đúng phép exporter vẫn làm',
      coChuTinh({ fontSize: 40 }) === 40 && coChuTinh({}) === 24 && coChuTinh({ fontSize: 0 }) === 24);
    check('một chủ cho số 24: `FALLBACK_TEXT_FONT_SIZE` của khung xem LÀ `CO_CHU_DU_PHONG`',
      stage.FALLBACK_TEXT_FONT_SIZE === CO_CHU_DU_PHONG);
    check('IDENTITY: kênh vắng ⇒ đỉnh = cỡ tĩnh, hệ số ĐÚNG 1 (Object.is, không 0,9999)',
      coChuDinh(chu()) === 40 && Object.is(heSoCoChu(chu(), 1.3), 1));
    const ov = chu({ duongCong: { co: NAY } });
    check('đỉnh = mốc CAO NHẤT của cả đường (46)', coChuDinh(ov) === 46);
    const hs = [0, 1, 2, 3, 4].map((t) => heSoCoChu(ov, t));
    check(`hệ số tại 0·1·2·3·4 s = co/46: ${hs.map((h) => h.toFixed(4)).join(' · ')}`,
      [40, 43, 46, 43, 40].every((c, i) => Math.abs(hs[i] - c / 46) < 1e-12));
    check('cặp mốc PHẲNG vừa bấm (60 · 60) thắng fontSize 40: đỉnh 60, hệ số 1',
      coChuDinh(chu({ duongCong: { co: [{ tSec: 0, giaTri: 60 }, { tSec: 2, giaTri: 60 }] } })) === 60 &&
      heSoCoChu(chu({ duongCong: { co: [{ tSec: 0, giaTri: 60 }, { tSec: 2, giaTri: 60 }] } }), 1) === 1);
    check('mọi mốc ≤ 0 vẫn có mẫu số dương: hệ số 0, không NaN',
      heSoCoChu(chu({ duongCong: { co: [{ tSec: 0, giaTri: 0 }, { tSec: 2, giaTri: 0 }] } }), 1) === 0);
  }

  console.log('\n─── B · STORE: mốc NEO của kênh cỡ mang cỡ đang vẽ');
  {
    const s = useStore.getState();
    s.clearAll();
    s.addOverlay(chu({ id: 'bt' }));
    s.addOverlay({ id: 'ba', type: 'image', text: 'logo.png', contentUrl: 'blob:x', startTime: 0, duration: 4,
      positionX: 50, positionY: 50, opacity: 1, heightPercent: 30 });
    s.addOverlay({ id: 'bv', type: 'image', text: 'logo.png', contentUrl: 'blob:x', startTime: 0, duration: 4,
      positionX: 50, positionY: 50, opacity: 1 });
    useStore.getState().datMoc('bt', 'co', 2, 46);
    useStore.getState().datMoc('ba', 'co', 2, 30);
    useStore.getState().datMoc('bv', 'co', 2, 18);
    const moc = (id: string) => useStore.getState().overlays.find((o) => o.id === id)?.duongCong?.co ?? [];
    /* ĐỎ TRÊN MÃ CŨ: `giaTriTinh` không có nhánh `co` và rơi về `return 1` ⇒ neo {0 ↦ 1}. Với ảnh
       đó là lỗi CÓ SẴN từ 11/09 tối (bấm mốc cỡ ở giây 2 cho logo 30 % ⇒ giây 0 logo co về 1 %). */
    check('chữ: bấm mốc cỡ ở giây 2 ⇒ neo {0 ↦ 40} (fontSize), mốc {2 ↦ 46}',
      JSON.stringify(moc('bt')) === JSON.stringify([{ tSec: 0, giaTri: 40 }, { tSec: 2, giaTri: 46 }]), JSON.stringify(moc('bt')));
    check('ảnh 30 %: neo {0 ↦ 30} — logo KHÔNG co về 1 % ở giây 0 (lỗi có sẵn, đo 24/09)',
      moc('ba')[0]?.giaTri === 30, JSON.stringify(moc('ba')));
    check('ảnh không mang heightPercent: neo = 18 (cỡ mặc định khung xem vẽ)', moc('bv')[0]?.giaTri === 18, JSON.stringify(moc('bv')));
  }

  console.log('\n─── C · XEM THỬ: hộp chữ thu quanh tâm');
  {
    const khung = { x: 0, y: 0, width: 1280, height: 720 };
    const rong = (fs: number) => fs * 5.1;
    const tinh = stage.overlayBox(chu(), khung, rong, null, 1)!;
    const fs = 40 * (720 / 720);
    const { padX, padY } = stage.captionPad(fs, 0);
    check('IDENTITY: chữ không mốc cỡ ⇒ hộp đúng công thức cũ (cỡ = fontSize)',
      Math.abs(tinh.w - (rong(fs) + padX * 2)) < 1e-9 && Math.abs(tinh.h - (stage.captionBlockHeight(fs, 1) + padY * 2)) < 1e-9,
      JSON.stringify(tinh));
    const ov = chu({ duongCong: { co: NAY } });
    check('cỡ vẽ trên stage = ĐỈNH (46 px@720) — người vẽ thu theo hệ số', stage.stageFontSize(ov, khung) === 46);
    const dinh = stage.overlayBox(ov, khung, rong, null, 2)!;
    let ok = true;
    const vet: string[] = [];
    for (const t of [0, 0.5, 1, 3, 3.5, 4]) {
      const b = stage.overlayBox(ov, khung, rong, null, t)!;
      const k = giaTriTai(NAY, t) / 46;
      const tamLech = Math.hypot(b.x + b.w / 2 - 640, b.y + b.h / 2 - 360);
      if (Math.abs(b.h - dinh.h * k) > 1e-9 || Math.abs(b.w - dinh.w * k) > 1e-9 || tamLech > 1e-9) ok = false;
      vet.push(`${t}s h=${b.h.toFixed(2)}`);
    }
    check(`hộp tại 6 giây = hộp đỉnh × hệ số, tâm đứng yên ở (640, 360): ${vet.join(' · ')}`, ok);
  }

  console.log('\n─── D · INSPECTOR: nút mốc cỡ cạnh thanh «Cỡ chữ»');
  {
    win.Element.prototype.scrollIntoView = function () {};
    const s = useStore.getState();
    s.clearAll();
    s.addOverlay(chu({ id: 'it', duration: 10 }));
    s.addOverlay({ id: 'ia', type: 'image', text: 'logo.png', contentUrl: 'blob:x', startTime: 0, duration: 10,
      positionX: 50, positionY: 50, opacity: 1, heightPercent: 30 });
    const host = win.document.createElement('div');
    win.document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () => { useStore.getState().setSelectedOverlayId('it'); });
    await act(async () => { root.render(React.createElement(React.StrictMode, null, React.createElement(OverlayInspector))); });
    const ovOf = () => useStore.getState().overlays.find((o) => o.id === 'it')!;
    const kenh = [...host.querySelectorAll('[data-overlay-kenh]')].map((n) => n.getAttribute('data-overlay-kenh'));
    check(`lớp CHỮ bày bốn kênh — thêm \`co\`, vẫn KHÔNG \`xoay\`: ${kenh.join(',')}`,
      JSON.stringify(kenh) === JSON.stringify(['co', 'x', 'y', 'mo']));
    const nut = host.querySelector('[data-overlay-nhom="chu"] [data-overlay-moc="co"]') as HTMLElement | null;
    check('nút mốc cỡ nằm trong nhóm Chữ (cạnh thanh «Cỡ chữ», cùng đơn vị px)', Boolean(nut));
    await act(async () => { useStore.getState().setCurrentTime(2); });
    await act(async () => { if (nut) bamTrai(win, nut); });
    check('bấm ở giây 2 ⇒ hai mốc {0 ↦ 40} · {2 ↦ 40}, fontSize không đổi',
      JSON.stringify(ovOf().duongCong?.co) === JSON.stringify([{ tSec: 0, giaTri: 40 }, { tSec: 2, giaTri: 40 }]) && ovOf().fontSize === 40,
      JSON.stringify(ovOf().duongCong));
    const thanh = host.querySelector('input[type="range"][data-overlay-font-size]') as HTMLInputElement | null;
    await act(async () => { if (thanh) goInput(win, thanh, '46'); });
    check('kênh đã có mốc ⇒ kéo «Cỡ chữ» ghi vào MỐC dưới đầu phát (2 ↦ 46), KHÔNG ghi fontSize',
      ovOf().fontSize === 40 && (ovOf().duongCong?.co ?? []).some((d) => d.tSec === 2 && d.giaTri === 46),
      `${ovOf().fontSize} · ${JSON.stringify(ovOf().duongCong?.co)}`);
    await act(async () => { useStore.getState().setCurrentTime(1); });
    const thanh1 = host.querySelector('input[type="range"][data-overlay-font-size]') as HTMLInputElement | null;
    check(`đầu phát giây 1 ⇒ thanh HIỂN THỊ cỡ lúc ấy (43), không phải fontSize: ${thanh1?.value}`, thanh1?.value === '43');
    await act(async () => { useStore.getState().setSelectedOverlayId('ia'); });
    const nutAnh = host.querySelector('[data-overlay-nhom="vitri"] [data-overlay-moc="co"]');
    check('lớp ẢNH: nút mốc cỡ vẫn ở nhóm Vị trí & cỡ (không đổi chỗ)', Boolean(nutAnh));
    await act(async () => { root.unmount(); });
    host.remove();
  }

  console.log('\n─── E · ĐƯỜNG XUẤT: resolveClipAddIns → argv');
  const settings = { ...DEFAULT_RENDER_SETTINGS, outputDir: '/tmp/cochu', mode: 'precise' as const, encoder: 'h264' as const, quality: 26 };
  const clip = (them: Partial<VideoSegment> = {}): VideoSegment =>
    ({ id: 'c1', startTime: 0, endTime: 4, timelineStart: 0, tag: 'c1', isRetained: true, overlayIds: [], musicIds: [], ...them } as VideoSegment);
  const thuVien = (o: OverlayItem) => ({ overlays: [o], musicTracks: [], attachedOverlayIds: new Set([o.id]) });
  const textCua = (o: OverlayItem, seg: VideoSegment = clip({ overlayIds: [o.id] })) => resolveClipAddIns(seg, thuVien(o) as never).addIns?.text?.[0];
  const KHUNG = { video: { width: 1280, height: 720 } };
  const fcCua = (addIns: object) => {
    const argv = buildCutArgs({ inputPath: '/tmp/in.mp4', outputPath: '/tmp/o.mp4', start: 0, end: 4, mode: 'precise', settings, probe: KHUNG as never, addIns: addIns as never });
    return argv[argv.indexOf('-filter_complex') + 1] ?? '';
  };
  const chuoiOtxt = (fc: string) => /\[\d+:v\]([^;]*)\[otxt0\]/.exec(fc)?.[1] ?? '';
  {
    const tinh = textCua(chu());
    check('IDENTITY: chữ không mốc cỡ ⇒ TextAddIn không mang `duongCong`, fontSize 40, không `pngKho`',
      !!tinh && tinh.duongCong === undefined && tinh.fontSize === 40 && !('pngKho' in tinh), JSON.stringify(tinh));
    check('IDENTITY: argv caption không mốc cỡ ⇒ nhánh PNG đúng `format=rgba` trơn như trước',
      chuoiOtxt(fcCua({ text: [{ ...tinh, pngPath: '/tmp/c.png' }] })) === 'format=rgba');
    /* ĐỎ TRÊN MÃ CŨ: `KENH_NUNG_CHU` không có `co` và fontSize là trường tĩnh ⇒ caption ra file cỡ 40
       đứng yên trong khi (sau mũi này) khung xem nảy 40 → 46 → 40. */
    const dong = textCua(chu({ duongCong: { co: NAY } }));
    check('chữ có mốc cỡ ⇒ fontSize = ĐỈNH 46 (tấm PNG vẽ ở cỡ ấy), lát `co` đi theo',
      dong?.fontSize === 46 && (dong?.duongCong?.co?.length ?? 0) >= 2, JSON.stringify(dong));
    // Lớp 12 s trải ba clip 4 s: đỉnh 60 nằm ở clip BA; clip một vẫn phải vẽ PNG ở 60 (một tấm chung).
    const dai = chu({ id: 'td', duration: 12, duongCong: { co: [{ tSec: 0, giaTri: 40 }, { tSec: 10, giaTri: 60 }] } });
    const ba = [0, 1, 2].map((i) => textCua(dai, clip({ id: `k${i}`, timelineStart: i * 4, overlayIds: ['td'] })));
    check(`lớp trải BA clip: fontSize mỗi clip = đỉnh CẢ đường (60) — ${ba.map((t) => t?.fontSize).join(' · ')}`,
      ba.every((t) => t?.fontSize === 60));

    const kho = { w: 201, h: 81 };
    const fcDong = fcCua({ text: [{ ...dong, pngPath: '/tmp/c.png', pngKho: kho }] });
    const nhanh = chuoiOtxt(fcDong);
    check('cỡ CONG ⇒ `format=rgba` → đồng hồ (`loop`·`setpts`·`trim`) → `scale` biểu thức `eval=frame` → `pad` hộp cố định → `format=rgba`',
      /^format=rgba,loop=loop=-1:size=1:start=0,setpts=N\/FRAME_RATE\/TB,trim=duration=[\d.]+,scale=w='max\(1,round\(iw\*\(if\(lt\(t,.*\)\/46\)\)':h='max\(1,round\(ih\*\(.*\)\/46\)\)':eval=frame,pad=w=\d+:h=\d+:x='ceil\(\(ow-iw\)\/2\)':y='ceil\(\(oh-ih\)\/2\)':color=black@0:eval=frame,format=rgba$/.test(nhanh),
      nhanh);
    const hop = /pad=w=(\d+):h=(\d+)/.exec(nhanh);
    check(`hộp \`pad\` CHẴN và ≥ khổ PNG 201×81: ${hop?.[1]}×${hop?.[2]}`,
      !!hop && Number(hop[1]) === 202 && Number(hop[2]) === 82);
    const coMo = chuoiOtxt(fcCua({ text: [{ ...dong, pngPath: '/tmp/c.png', pngKho: kho, duongCong: { ...dong!.duongCong, mo: [{ tSec: 0, giaTri: 1 }, { tSec: 4, giaTri: 0 }] } }] }));
    check('cỡ CONG + độ mờ CONG ⇒ ĐÚNG MỘT đồng hồ, cỡ đứng TRƯỚC các lát độ mờ',
      (coMo.match(/loop=loop=-1/g) ?? []).length === 1 && coMo.indexOf('pad=') < coMo.indexOf('colorchannelmixer'), coMo);
    /* Lát HẰNG (chữ đã nảy xong, đứng yên suốt clip này) đi CÙNG khuôn hộp với lát cong — không đồng
       hồ, không `eval=frame` — để hai clip kề nhau đặt chữ qua cùng phép làm tròn (khối G đo mối nối). */
    const hangDinh = chuoiOtxt(fcCua({ text: [{ ...dong, pngPath: '/tmp/c.png', pngKho: kho, duongCong: { co: [{ tSec: 0, giaTri: 46 }, { tSec: 4, giaTri: 46 }] } }] }));
    check('lát HẰNG đúng đỉnh ⇒ cùng hộp, hệ số 1, KHÔNG đồng hồ',
      hangDinh === "format=rgba,scale=w='max(1,round(iw*1))':h='max(1,round(ih*1))',pad=w=202:h=82:x='ceil((ow-iw)/2)':y='ceil((oh-ih)/2)':color=black@0,format=rgba", hangDinh);
    const hangThap = chuoiOtxt(fcCua({ text: [{ ...dong, pngPath: '/tmp/c.png', pngKho: kho, duongCong: { co: [{ tSec: 0, giaTri: 40 }, { tSec: 4, giaTri: 40 }] } }] }));
    check('lát HẰNG dưới đỉnh (40/46) ⇒ hệ số hằng 0,8696 trong cùng hộp, KHÔNG đồng hồ',
      hangThap === "format=rgba,scale=w='max(1,round(iw*0.8696))':h='max(1,round(ih*0.8696))',pad=w=202:h=82:x='ceil((ow-iw)/2)':y='ceil((oh-ih)/2)':color=black@0,format=rgba", hangThap);
    const thieuKho = chuoiOtxt(fcCua({ text: [{ ...dong, pngPath: '/tmp/c.png' }] }));
    check('cỡ cong mà thiếu `pngKho` (caption dựng tay) ⇒ nung TĨNH ở đỉnh, không dựng hộp đoán mò', thieuKho === 'format=rgba', thieuKho);
    const vuot = chuoiOtxt(fcCua({ text: [{ ...dong, fontSize: 40, pngPath: '/tmp/c.png', pngKho: kho }] }));
    const hopVuot = /pad=w=(\d+):h=(\d+)/.exec(vuot);
    check(`fontSize thấp hơn đỉnh lát (dựng tay) ⇒ hộp nới theo tỉ lệ 46/40, không render chết: ${hopVuot?.[1]}×${hopVuot?.[2]}`,
      !!hopVuot && Number(hopVuot[1]) >= 201 * 46 / 40 && Number(hopVuot[2]) >= 81 * 46 / 40);
  }

  console.log('\n─── F · CON DẤU');
  {
    const gan = { overlays: new Set(['tc']), music: new Set<string>() };
    const seg = clip({ overlayIds: ['tc'] });
    const dau = (o: OverlayItem) => addInsDigestOf(seg, gan, [o], []).overlays;
    const a = dau(chu({ duongCong: { co: NAY } }));
    const b = dau(chu({ duongCong: { co: [NAY[0], { tSec: 2, giaTri: 50 }, NAY[2]] } }));
    check('đổi mốc cỡ 46 → 50 ⇒ con dấu ĐỔI (clip đã render được đánh dấu cần render lại)', a !== b);
    check('chữ không mốc cỡ ⇒ không mọc ô nào (không `coChu`, không `latCong`)', !dau(chu()).includes('latCong') && !dau(chu()).includes('coChu'));
    /* Ô `coChu=1`: bản cũ KHÔNG nung mốc cỡ của chữ, nên ô đường cong (đã mang mốc ấy) không đủ báo
       «argv đã khác». Đo ngoài gate: 200 clip · 400 lớp, chữ có mốc cỡ ⇒ 189 clip đổi argv, 189 đổi
       dấu, 0 lệch; không có mốc cỡ chữ ⇒ 0/200 đổi cả hai. */
    check('chữ CÓ mốc cỡ ⇒ ô nhãn `coChu=1` đứng TRƯỚC ô đường cong (ô đường cong vẫn là ô cuối)',
      (() => { const f = JSON.parse(a || '[]') as unknown[]; return f.includes('coChu=1') && f.indexOf('coChu=1') < f.length - 1; })(), a);
    check('ảnh có mốc cỡ ⇒ KHÔNG ô `coChu` (họ khung hình đã nung cỡ từ 11/09)',
      !dau({ ...chu(), type: 'image', text: 'l.png', sourcePath: '/tmp/l.png', duongCong: { co: [{ tSec: 0, giaTri: 10 }, { tSec: 2, giaTri: 20 }] } } as OverlayItem).includes('coChu'));
    // Ease cỡ cắt ngang mép clip ⇒ lát HM-FC-32 khác luật cũ ⇒ nhãn — nay kênh cỡ của CHỮ cũng được hỏi.
    const ease = chu({ id: 'tc', startTime: 2, duration: 6, duongCong: { co: [{ tSec: 0, giaTri: 40, kieu: 'ease' }, { tSec: 6, giaTri: 60 }] } });
    const segHai = clip({ id: 'c2', timelineStart: 4, overlayIds: ['tc'] });
    check('ease cỡ của CHỮ cắt ngang mép clip ⇒ nhãn `latCong=2` (tập kênh nung của chữ có `co`)',
      addInsDigestOf(segHai, gan, [ease], []).overlays.includes('latCong=2'));
  }

  await renderThat({ resolveClipAddIns, buildCutArgs, overlayBox: stage.overlayBox, stage, settings, clip, thuVien, NAY, chu, giaTriTai });
}

/* ═══ G · RENDER THẬT ══════════════════════════════════════════════════════════════════════ */
type Deps = Record<string, any>;

async function renderThat(d: Deps): Promise<void> {
  console.log('\n─── G · RENDER THẬT (sidecar ffmpeg, khung 1280×720)');
  // Hợp đồng `hop-dong-bo-qua.mjs`: dấu ở ĐẦU dòng, không thụt — cổng cha liệt kê ca chưa được hỏi.
  if (!existsSync(FFMPEG)) { console.log('⊘ BỎ QUA MỘT PHẦN — khối G: chưa có sidecar ffmpeg'); return; }
  const W = 1280;
  const H = 720;
  const nen = join(SAN, 'nen.mp4');
  await run(FFMPEG, ['-y', '-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', `color=c=black:s=${W}x${H}:r=30:d=4`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', nen]);
  const dung = async (text: object[], ten: string): Promise<string> => {
    const ra = join(SAN, `${ten}.mp4`);
    /* `quality: 0` ⇒ `-crf 0` (x264 KHÔNG MẤT): gate đo đường PIXEL của chuỗi lọc, không đo nhiễu nén —
       ở q26 hai file cùng một khung hình vẫn lệch tới 54 nấc vì khung trước khác nhau (dự đoán liên
       khung khác). Đo 24/09: ở crf 0 đường cỡ động tại hệ số 1 trùng caption tĩnh từng byte. */
    await run(FFMPEG, d.buildCutArgs({ inputPath: nen, outputPath: ra, start: 0, end: 4, mode: 'precise', settings: { ...d.settings, quality: 0 },
      probe: { video: { width: W, height: H } } as never, addIns: { text } as never }));
    return ra;
  };
  const khungXam = async (file: string, t: number): Promise<Buffer> => {
    const { stdout } = await run(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-ss', String(t), '-i', file,
      '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'gray', '-'], { encoding: 'buffer', maxBuffer: 1 << 24 } as never) as unknown as { stdout: Buffer };
    return stdout;
  };
  const hopSang = (px: Buffer, nguong = 128) => {
    let x0 = W, y0 = H, x1 = -1, y1 = -1;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if (px[y * W + x] <= nguong) continue;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    return x1 < 0 ? null : { w: x1 - x0 + 1, h: y1 - y0 + 1, cx: (x0 + x1 + 1) / 2, cy: (y0 + y1 + 1) / 2 };
  };

  /* G1 · KHỐI ĐẶC 201×81 (lẻ cả hai chiều — hộp `pad` phải tự lên 202×82). Không có glyph để lẫn:
     chiều cao đọc thẳng ra hệ số, tâm đọc thẳng ra chỗ đặt. */
  const khoi = join(SAN, 'khoi.png');
  await run(FFMPEG, ['-y', '-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=white:s=201x81:d=0.04', '-frames:v', '1', khoi]);
  const ov = d.chu({ duongCong: { co: d.NAY } });
  const cap = d.resolveClipAddIns(d.clip({ overlayIds: [ov.id] }), d.thuVien(ov) as never).addIns?.text?.[0];
  let file = '';
  try {
    file = await dung([{ ...cap, pngPath: khoi, pngKho: { w: 201, h: 81 } }], 'khoi');
    check('render SỐNG (hộp `pad` chẵn nhận khối lẻ)', existsSync(file));
  } catch (e) {
    check('render SỐNG (hộp `pad` chẵn nhận khối lẻ)', false, String((e as { stderr?: string }).stderr ?? e).slice(0, 400));
  }
  if (file) {
    const khung = { x: 0, y: 0, width: W, height: H };
    /* ĐỐI CHỨNG: cùng khối, caption TĨNH (đường cũ). `overlay` trên nền yuv420p làm tròn x/y XUỐNG số
       chẵn (lấy mẫu màu 2×2) ⇒ caption tĩnh vốn đã lệch khung xem tới 1,5 px mỗi trục ở khung 720 —
       có sẵn, không thuộc mũi này, và không sửa được mà không đổi argv của MỌI caption. Thước của cỡ
       động vì thế là: tâm ≡ tâm caption tĩnh (≤ 1 px), và lệch khung xem không quá mức tĩnh + 1 px. */
    const tinh = hopSang(await khungXam(await dung([{ ...cap, duongCong: undefined, pngPath: khoi }], 'khoitinh'), 2));
    const dong: string[] = [];
    let saiCao = 0;
    let saiTinh = 0;
    let saiXem = 0;
    for (const t of [0.5, 1, 2, 3, 3.5]) {
      const hop = hopSang(await khungXam(file, t));
      const k = d.giaTriTai(d.NAY, t) / 46;
      const muon = 81 * k;
      // Tâm khung xem: hộp của `overlayBox` (khung chọn) — cùng tâm vòng vẽ thu quanh.
      const bx = d.overlayBox(ov, khung, (fs: number) => fs * 4, null, t);
      const tamXem = { x: bx.x + bx.w / 2, y: bx.y + bx.h / 2 };
      if (!hop || !tinh) { saiCao = Infinity; continue; }
      saiCao = Math.max(saiCao, Math.abs(hop.h - muon) / muon);
      saiTinh = Math.max(saiTinh, Math.abs(hop.cx - tinh.cx), Math.abs(hop.cy - tinh.cy));
      saiXem = Math.max(saiXem, Math.abs(hop.cx - tamXem.x), Math.abs(hop.cy - tamXem.y));
      dong.push(`${t}s ${hop.w}×${hop.h}/${muon.toFixed(1)}`);
    }
    const tinhXem = tinh ? Math.max(Math.abs(tinh.cx - W / 2), Math.abs(tinh.cy - H / 2)) : Infinity;
    check(`chiều cao khối tại 5 mốc đúng hệ số ±2 % (lệch lớn nhất ${(saiCao * 100).toFixed(2)} %): ${dong.join(' · ')}`, saiCao <= 0.02);
    check(`tâm file ra vs tâm khung xem ≤ 1 px MỖI TRỤC ở cả 5 mốc (lớn nhất ${saiXem.toFixed(2)} px; caption tĩnh đường cũ: ${tinhXem.toFixed(2)} px)`, saiXem <= 1);
    check(`tâm cỡ động vs caption tĩnh cùng khối ≤ 1 px mỗi trục (lớn nhất ${saiTinh.toFixed(2)} px — chỉ khác phép làm tròn chỗ đặt)`, saiTinh <= 1);
  }

  /* G1b · MỐI NỐI CLIP. Lớp 8 s trải hai clip 4 s: cỡ 40 → 46 trong clip một, rồi ĐỨNG ở 46 suốt clip
     hai (lát HẰNG). Hai clip render riêng như lô thật; khung cuối clip một (cỡ ~45,9) và khung đầu clip
     hai (46) phải cùng chỗ, cùng cỡ — không có bước nhảy ở chỗ nối. */
  {
    const ovNoi = d.chu({ id: 'tn', duration: 8, duongCong: { co: [{ tSec: 0, giaTri: 40 }, { tSec: 4, giaTri: 46 }, { tSec: 8, giaTri: 46 }] } });
    const capCua = (i: number) => d.resolveClipAddIns(d.clip({ id: `n${i}`, timelineStart: i * 4, overlayIds: ['tn'] }), d.thuVien(ovNoi) as never).addIns?.text?.[0];
    try {
      const f1 = await dung([{ ...capCua(0), pngPath: khoi, pngKho: { w: 201, h: 81 } }], 'noi1');
      const f2 = await dung([{ ...capCua(1), pngPath: khoi, pngKho: { w: 201, h: 81 } }], 'noi2');
      const cuoi = hopSang(await khungXam(f1, 3.96));
      const dau = hopSang(await khungXam(f2, 0));
      check(`mối nối clip: cuối clip một ${cuoi?.w}×${cuoi?.h} @(${cuoi?.cx}, ${cuoi?.cy}) · đầu clip hai ${dau?.w}×${dau?.h} @(${dau?.cx}, ${dau?.cy}) — lệch ≤ 0,5 px (lát hằng đi đường tĩnh cũ thì nhảy 1 px)`,
        !!cuoi && !!dau && Math.abs(cuoi.w - dau.w) <= 1 && Math.abs(cuoi.h - dau.h) <= 1 && Math.abs(cuoi.cx - dau.cx) <= 0.5 && Math.abs(cuoi.cy - dau.cy) <= 0.5);
    } catch (e) {
      check('mối nối clip: hai clip render sống', false, String((e as { stderr?: string }).stderr ?? e).slice(0, 400));
    }
  }

  /* G2 · CHỮ THẬT. Rasteriser THẬT (`rasteriseCaptions` → `renderCaptionPng` → `paintCaption`) chạy
     trên node-canvas thay OffscreenCanvas của webview; cửa `stage_caption_png` giả ghi file ra sân
     tạm. Chỗ duy nhất khác app: bảng font (Pango thay WKWebView) — và `-apple-system` bị bỏ khỏi
     chuỗi font vì Pango không đọc được tên ấy (nó rơi về Helvetica Neue, đúng mặt chữ macOS). */
  let canvasMod: any = null;
  try { canvasMod = createRequire(join(HERE, '..', '..', 'package.json'))('canvas'); } catch { /* không có */ }
  if (!canvasMod) { console.log('⊘ BỎ QUA MỘT PHẦN — khối G2 chữ thật: không có node-canvas'); return; }
  const vaFont = (ctx: any) => {
    const moTa = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(ctx), 'font')!;
    Object.defineProperty(ctx, 'font', { configurable: true, get() { return moTa.get!.call(this); }, set(v: string) { moTa.set!.call(this, String(v).replace('-apple-system, ', '')); } });
    return ctx;
  };
  (globalThis as any).OffscreenCanvas = class {
    c: any;
    constructor(w: number, h: number) { this.c = canvasMod.createCanvas(w, h); }
    get width() { return this.c.width; } set width(v: number) { this.c.width = v; }
    get height() { return this.c.height; } set height(v: number) { this.c.height = v; }
    getContext(t: string) { return vaFont(this.c.getContext(t)); }
    async convertToBlob() { return new Blob([this.c.toBuffer('image/png')], { type: 'image/png' }); }
  };
  const { rasteriseCaptions, khoAnhPng } = await import('../../src/cut/services/textRender');
  /* Đường có BẬC ĐỈNH (46 suốt 1,5 → 2,5 s) để «tại đỉnh» là hệ số 1 ĐÚNG, không phụ thuộc khung nào
     của đồng hồ 25 hình/giây của tấm PNG rơi vào giây 2; giây 0,75 và 3,25 cùng là 43. */
  const BAC: Array<{ tSec: number; giaTri: number }> = [{ tSec: 0, giaTri: 40 }, { tSec: 1.5, giaTri: 46 }, { tSec: 2.5, giaTri: 46 }, { tSec: 4, giaTri: 40 }];
  const ovChu = d.chu({ pill: false, duongCong: { co: BAC } });
  const moTaChu = d.resolveClipAddIns(d.clip({ overlayIds: [ovChu.id] }), d.thuVien(ovChu) as never).addIns?.text ?? [];
  const { captions, notes } = await rasteriseCaptions(moTaChu, H);
  const c0 = captions[0];
  const khoFile = c0 ? khoAnhPng(new Uint8Array(readFileSync(c0.pngPath))) : null;
  check(`rasteriser THẬT ghi \`pngKho\` = khổ IHDR của chính file (${c0?.pngKho?.w}×${c0?.pngKho?.h})`,
    !!c0?.pngKho && !!khoFile && c0.pngKho.w === khoFile.w && c0.pngKho.h === khoFile.h, `${JSON.stringify(c0?.pngKho)} · ${JSON.stringify(khoFile)} · ${notes.join(' ')}`);
  const tinhCua = async (fontSize: number) =>
    (await rasteriseCaptions(d.resolveClipAddIns(d.clip({ overlayIds: ['tc'] }), d.thuVien(d.chu({ pill: false, fontSize })) as never).addIns?.text ?? [], H)).captions[0];
  const c43 = await tinhCua(43);
  check('caption KHÔNG mốc cỡ ⇒ rasteriser KHÔNG ghi `pngKho` (hình dạng RenderedTextAddIn cũ)', !!c43 && !('pngKho' in c43));
  if (!c0?.pngKho || !c43) return;

  /* THƯỚC CHO CHỮ: MÔ-MEN theo độ sáng, không hộp theo ngưỡng. Hộp ngưỡng 128 của nét chữ khử răng
     cưa nhảy cả pixel khi mép chữ mềm đi nửa nấc — đo được 46 vs 47 cho hai chữ CÙNG cỡ. Tâm = trọng
     tâm sáng; cỡ = độ lệch chuẩn theo trục (tỉ lệ thẳng với hệ số thu). */
  const moMen = (px: Buffer) => {
    let m = 0, sx = 0, sy = 0, sxx = 0, syy = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const v = px[y * W + x];
      if (v < 16) continue;
      m += v; sx += v * x; sy += v * y; sxx += v * x * x; syy += v * y * y;
    }
    const cx = sx / m, cy = sy / m;
    return { cx: cx + 0.5, cy: cy + 0.5, sdx: Math.sqrt(sxx / m - cx * cx), sdy: Math.sqrt(syy / m - cy * cy), m };
  };
  const fileChu = await dung([c0], 'chu');
  const file43 = await dung([c43], 'chu43');
  const dinh = moMen(await khungXam(fileChu, 2));
  const tai075 = moMen(await khungXam(fileChu, 0.75));
  const tai325 = moMen(await khungXam(fileChu, 3.25));
  const thang43 = moMen(await khungXam(file43, 1));
  const k43 = 43 / 46;
  const tiLe = tai075.sdy / dinh.sdy;
  check(`chữ thật: cỡ (σ dọc) giây 0,75 / giây 2 = ${tiLe.toFixed(4)} ≈ hệ số ${k43.toFixed(4)} (±2 %)`, Math.abs(tiLe - k43) / k43 <= 0.02);
  check(`giây 0,75 và 3,25 (cùng cỡ 43) cho cùng hình: σ ${tai075.sdy.toFixed(2)} · ${tai325.sdy.toFixed(2)}, tâm lệch ${Math.hypot(tai075.cx - tai325.cx, tai075.cy - tai325.cy).toFixed(2)} px`,
    Math.abs(tai075.sdy - tai325.sdy) / tai325.sdy <= 0.01 && Math.hypot(tai075.cx - tai325.cx, tai075.cy - tai325.cy) <= 0.5);
  // Cỡ, không chỗ: hai đường làm tròn chỗ đặt khác nhau (xem G1) — chỗ đặt so với KHUNG XEM ở cuối khối.
  check(`thu về 43 vs chữ vẽ thẳng 43: σ ${tai075.sdx.toFixed(2)}×${tai075.sdy.toFixed(2)} vs ${thang43.sdx.toFixed(2)}×${thang43.sdy.toFixed(2)} (±2 %)`,
    Math.abs(tai075.sdx - thang43.sdx) / thang43.sdx <= 0.02 && Math.abs(tai075.sdy - thang43.sdy) / thang43.sdy <= 0.02);

  /* ĐỘ NÉT — cái giá của «một tấm PNG cho mọi giây». NĂNG LƯỢNG MÉP (trung bình |∇| trên vùng chữ):
     thu nhỏ làm mềm chữ thì con số này tụt. PSNR chỉ để ghi: chữ vẽ ở hai cỡ khác nhau KHÁC HÌNH ở
     mức nét (vị trí nét theo lưới pixel), nên PSNR thấp không có nghĩa là mờ — năng lượng mép mới
     hỏi đúng câu «có mềm đi không». Tại ĐỈNH (hệ số 1) thì phải trùng caption tĩnh cùng cỡ. */
  const vung = { x0: 300, x1: 980, y0: 300, y1: 420 };
  const nangLuongMep = (a: Buffer) => {
    let s = 0, n = 0;
    for (let y = vung.y0; y < vung.y1; y++) for (let x = vung.x0; x < vung.x1; x++) {
      s += Math.abs(a[y * W + x + 1] - a[y * W + x]) + Math.abs(a[(y + 1) * W + x] - a[y * W + x]); n += 1;
    }
    return s / n;
  };
  const psnrCanh = (a: Buffer, b: Buffer) => {
    let tot = 0;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      let se = 0, n = 0;
      for (let y = vung.y0; y < vung.y1; y++) for (let x = vung.x0; x < vung.x1; x++) { const e = a[y * W + x] - b[(y + dy) * W + x + dx]; se += e * e; n += 1; }
      tot = Math.max(tot, se === 0 ? Infinity : 10 * Math.log10((255 * 255) / (se / n)));
    }
    return tot;
  };
  const px075 = await khungXam(fileChu, 0.75);
  const px43 = await khungXam(file43, 1);
  const mepTiLe = nangLuongMep(px075) / nangLuongMep(px43);
  const pDong = psnrCanh(px075, px43);
  // Đối chứng tại ĐỈNH: CÙNG tấm PNG, lát HẰNG 46 (clip mà chữ đã đứng yên ở đỉnh) — cùng hộp ⇒ phải trùng.
  const px46 = await khungXam(await dung([{ ...c0, duongCong: { co: [{ tSec: 0, giaTri: 46 }, { tSec: 4, giaTri: 46 }] } }], 'chu46'), 2);
  const pxDinh = await khungXam(fileChu, 2);
  const pDinh = psnrCanh(pxDinh, px46);
  let lechMax = 0, soLech = 0;
  for (let y = vung.y0; y < vung.y1; y++) for (let x = vung.x0; x < vung.x1; x++) {
    const e = Math.abs(pxDinh[y * W + x] - px46[y * W + x]);
    lechMax = Math.max(lechMax, e); if (e > 8) soLech += 1;
  }
  const inDb = (x: number) => (Number.isFinite(x) ? `${x.toFixed(2)} dB` : '∞ (trùng từng byte)');
  console.log(`    (đo) thu 46→43 vs vẽ thẳng 43: năng lượng mép ${(mepTiLe * 100).toFixed(1)} % · PSNR đã canh ${inDb(pDong)} (khác HÌNH nét, không phải mờ) · lát cong tại đỉnh vs lát hằng 46: ${inDb(pDinh)}`);
  check(`thu nhỏ KHÔNG làm mềm chữ: năng lượng mép ${(mepTiLe * 100).toFixed(1)} % của chữ vẽ thẳng cùng cỡ (≥ 90 %)`, mepTiLe >= 0.9);
  check(`tại ĐỈNH lát cong ≡ lát hằng đúng đỉnh (crf 0): lệch lớn nhất ${lechMax} nấc, ${soLech} px lệch > 8 nấc`,
    lechMax <= 2 && soLech === 0);

  /* KHUNG XEM MÔ PHỎNG ≡ FILE RA. Vẽ đúng cách vòng vẽ VideoPlayer vẽ (cỡ ĐỈNH, `ctx.scale` hệ số quanh
     tâm, `paintCaption` chung) lên canvas 1280×720 đen, rồi so mô-men với khung 0,75 s của file.
     Đối chứng: caption TĨNH 43 — khung xem vẽ thẳng ở 43 vs file ra tĩnh 43 (đường cũ, lệch tâm có
     sẵn vì `overlay` làm tròn chẵn). Cỡ động không được lệch hơn mức ấy + 1 px. */
  const { paintCaption } = await import('../../src/cut/components/captionPaint');
  const st = d.stage;
  const veXem = (ov: any, t: number) => {
    const cv = canvasMod.createCanvas(W, H);
    const ctx = vaFont(cv.getContext('2d'));
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
    const khungXem = { x: 0, y: 0, width: W, height: H };
    const fs = st.stageFontSize(ov, khungXem);
    const style = st.captionStyleOf(ov);
    ctx.font = st.captionFontCss(fs, style.fontFamily);
    const lines = st.captionLines(ov.text);
    const widest = Math.max(...lines.map((l: string) => ctx.measureText(l).width));
    const { padX, padY } = st.captionPad(fs, st.captionInkBleed(fs, 0, style.shadow));
    const blockH = st.captionBlockHeight(fs, lines.length);
    const posX = W / 2, posY = H / 2;
    const k = heSoCoChuCua(ov, t);
    if (k !== 1) { ctx.translate(posX, posY); ctx.scale(k, k); ctx.translate(-posX, -posY); }
    paintCaption(ctx, { lines, fontSizePx: fs, strokeWidthPx: 0, style,
      box: { x: posX - widest / 2 - padX, y: posY - blockH / 2 - padY, w: widest + padX * 2, h: blockH + padY * 2 }, padY });
    const rgba = ctx.getImageData(0, 0, W, H).data;
    const xam = Buffer.alloc(W * H);
    for (let i = 0; i < W * H; i++) xam[i] = Math.round(0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2]);
    return moMen(xam);
  };
  const { heSoCoChu: heSoCoChuCua } = await import('../../src/cut/core/coChu');
  const xemDong = veXem(ovChu, 0.75);
  const xemTinh = veXem(d.chu({ pill: false, fontSize: 43 }), 0.75);
  const lechDong = Math.max(Math.abs(xemDong.cx - tai075.cx), Math.abs(xemDong.cy - tai075.cy));
  const lechTinh = Math.max(Math.abs(xemTinh.cx - thang43.cx), Math.abs(xemTinh.cy - thang43.cy));
  check(`khung xem (mô phỏng vòng vẽ) vs file ra, cỡ động ở 43: σ dọc ${xemDong.sdy.toFixed(2)} vs ${tai075.sdy.toFixed(2)} (±2 %) · tâm lệch ${lechDong.toFixed(2)} px ≤ 1 mỗi trục (caption tĩnh đường cũ: ${lechTinh.toFixed(2)} px)`,
    Math.abs(xemDong.sdy - tai075.sdy) / tai075.sdy <= 0.02 && lechDong <= 1);
}

main()
  .catch((e) => { failed += 1; console.log(`  ✗ gate sập: ${(e as Error)?.stack ?? e}`); })
  .finally(() => {
    rmSync(SAN, { recursive: true, force: true });
    console.log('');
    if (failed > 0) { console.log(`✗ CỠ CHỮ ĐỘNG: ${failed} phép trượt (${passed} đạt).`); process.exit(1); }
    console.log(`✓ Cỡ chữ động — ${passed} phép thử: lõi · neo mốc · hộp khung xem · Inspector · đường xuất + argv · con dấu · render thật (khối + chữ thật).`);
    process.exit(0);
  });
