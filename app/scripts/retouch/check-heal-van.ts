/**
 * GATE «VÁ GIỮ VÂN DA» PHÍA APP — `npm run check:retouch:heal:van:app` (HM-RT-12).
 *
 *   node scripts/retouch/run-vite.mjs scripts/retouch/check-heal-van.ts
 *
 * Nửa engine (pixel, xem thử = xuất, đối chứng vân, thư viện C) là `engine/tests/test_heal_van.py` qua
 * `check:retouch:heal:content`. Nửa này canh LỜI HỨA của giao diện và HỢP ĐỒNG DÂY:
 *
 *   HV-1  engine KHÔNG khai `healVan` ⇒ nút «Vá giữ vân da» có mặt nhưng MỜ, bấm không cầm được
 *   HV-2  ĐỐI CHỨNG CHÉO: có `healNen` + `healMove` mà thiếu `healVan` ⇒ nút vẫn mờ (cờ riêng)
 *   HV-3  có cờ ⇒ nút sống, bấm ⇒ cầm `van`, `aria-pressed`; hàng «Kiểu vá giữ vân» mọc, «Vân thật» lõm
 *   HV-4  hàng kiểu CHỈ mọc khi cầm `van` (cầm Quick ⇒ không có — panel không dài thêm)
 *   HV-5  engine rút cờ giữa chừng ⇒ buông công cụ ngay
 *   HV-6  lớp cọ: rà một nét kiểu «Vân thật» ⇒ MỘT nét `mode:'van'` KHÔNG mang khoá `kieu` (cùng hình
 *         dạng byte với nét `quick` — preset cũ không đổi); kiểu «Lân cận» ⇒ nét mang `kieu:'gan'`;
 *         đổi kiểu SAU khi rà không sửa nét đã có
 *   HV-7  dòng nét mang nhãn «Vá giữ vân da» (+ «Lân cận» khi có kiểu)
 *   HV-8  thứ tự nút: «Vá giữ vân» đứng NGAY SAU «Xoá nhanh» (cùng họ Spot Healing), đủ bảy nút
 *   HV-ICON soi THẬT ở 16 px (rasterise bằng node-canvas): góc trên-trái (chỗ ba nút HỌ BĂNG DÁN khác
 *         nhau) khác Quick/AI/Cọ theo mẫu ≥ 25%; cả bóng khác ba nút khác họ ≥ 20%. Đối chứng: một icon
 *         so với CHÍNH NÓ = 0 pixel khác. Ảnh phóng 8× lưu ra thư mục tạm (SKY_SOI_DIR) để soi mắt.
 *
 * ĐỎ ĐƯỢC: chạy trên mã trước HM-RT-12 thì không có nút/cờ/kiểu nào ⇒ HV-1…HV-8 đỏ.
 */
import { moMoiTruong } from '../cut/dom-that';

const { win } = moMoiTruong();
const g: any = globalThis;
g.IS_REACT_ACT_ENVIRONMENT = true;
g.window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
g.matchMedia = g.window.matchMedia;
g.window.requestAnimationFrame = (cb: any) => setTimeout(() => cb(Date.now()), 0);
g.window.cancelAnimationFrame = (id: any) => clearTimeout(id);
g.requestAnimationFrame = g.window.requestAnimationFrame;
g.cancelAnimationFrame = g.window.cancelAnimationFrame;
class RO { observe(): void {} unobserve(): void {} disconnect(): void {} }
g.window.ResizeObserver = RO; g.ResizeObserver = RO;
class IO { observe(): void {} unobserve(): void {} disconnect(): void {} }
g.window.IntersectionObserver = IO; g.IntersectionObserver = IO;
g.window.scrollTo = () => {};
g.window.HTMLCanvasElement.prototype.getContext = () => null;
g.localStorage = g.window.localStorage;

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail = ''): void => {
  if (ok) { passed += 1; console.log(`  ✓ ${name}${detail ? ` — ${detail}` : ''}`); }
  else { failed += 1; console.log(`  ✗ ${name}${detail ? ` — ${detail}` : ''}`); }
};

/* ── ENGINE GIẢ — `features` đổi được giữa các bước ─────────────────────────────────────────── */
let features: string[] = [];
g.fetch = async (url: unknown) => {
  if (String(url).includes('/health')) {
    return { ok: true, status: 200, json: async () => ({ ok: true, features }) };
  }
  throw new Error('no network');
};
g.window.fetch = g.fetch;

/* Lớp cọ đo toạ độ bằng `getBoundingClientRect` — jsdom trả 0×0, nên cho mọi phần tử một hộp cố định. */
const W = 400;
const H = 300;
g.window.Element.prototype.getBoundingClientRect = function () {
  return { left: 0, top: 0, right: W, bottom: H, width: W, height: H, x: 0, y: 0, toJSON() { return this; } };
};

export async function main(): Promise<void> {
  const React = (await import('react')).default;
  const { act } = await import('react');
  const { createRoot } = await import('react-dom/client');
  const { useHealStore } = await import('../../src/store/useHealStore');
  const { useStore } = await import('../../src/store/useStore');
  const { setLang } = await import('../../src/lib/i18n');
  const { HEAL_MOVE_FEATURE, HEAL_OBJECT_FEATURE, HEAL_VAN_FEATURE } = await import('../../src/lib/healTools');
  const { HealOverlay } = await import('../../src/components/HealOverlay');
  const { PortraitPanel } = await import('../../src/components/panels/PortraitPanel');
  setLang('vi');

  const hs = () => useHealStore.getState();
  console.log('\n══ GATE VÁ GIỮ VÂN DA (app) — check:retouch:heal:van:app ══');
  check('cờ `healVan` là chuỗi RIÊNG (khác healNen/healMove)',
    String(HEAL_VAN_FEATURE) !== String(HEAL_OBJECT_FEATURE) && String(HEAL_VAN_FEATURE) !== String(HEAL_MOVE_FEATURE),
    HEAL_VAN_FEATURE);

  /* ── panel thật ─────────────────────────────────────────────────────────────────────────── */
  const params: Record<string, unknown> = {};
  const ctx = { get: (p: string) => params[p], set: (p: string, v: unknown) => { params[p] = v; } };
  const host = win.document.createElement('div');
  win.document.body.appendChild(host);
  const root = createRoot(host);
  const render = () => act(async () => { root.render(React.createElement(PortraitPanel, ctx as any)); });
  const nut = () => host.querySelector('button[aria-label="Vá giữ vân da"]') as HTMLButtonElement | null;
  const hangKieu = () => host.querySelector('[aria-label="Kiểu vá giữ vân"]') as HTMLElement | null;
  const hoiLai = async () => {
    await act(async () => { useStore.getState()._setPreviewState({ phase: 'rendering', since: performance.now() }); });
    await act(async () => { useStore.getState()._setPreviewState({ phase: 'idle' }); });
    await act(async () => { await Promise.resolve(); });
    await render();
  };

  await act(async () => { hs().setTool('off'); hs().setVanKieu(''); });
  useStore.getState()._setPreviewState({ phase: 'idle' });
  await render();
  await act(async () => { await Promise.resolve(); });

  console.log('HV-1 · vắng cờ ⇒ nút mờ');
  check('nút «Vá giữ vân da» có trên panel', !!nut());
  check('engine KHÔNG khai healVan ⇒ nút mờ', !!nut() && nut()!.disabled);
  if (nut()) await act(async () => { nut()!.click(); });
  check('bấm nút mờ ⇒ không cầm được công cụ', hs().tool === 'off', `tool=${hs().tool}`);
  check('title nói lý do mờ', (nut()?.title ?? '').includes('vá giữ vân — engine này chưa khai báo'),
    (nut()?.title ?? '').slice(-70));

  console.log('HV-2 · đối chứng chéo');
  features = [HEAL_OBJECT_FEATURE, HEAL_MOVE_FEATURE];
  await hoiLai();
  check('có healNen + healMove mà thiếu healVan ⇒ nút VẪN mờ', !!nut() && nut()!.disabled);

  console.log('HV-3 · có cờ ⇒ cầm được, hàng kiểu mọc');
  features = [HEAL_VAN_FEATURE];
  await hoiLai();
  check('có cờ ⇒ nút sống', !!nut() && !nut()!.disabled);
  if (nut()) await act(async () => { nut()!.click(); });
  check('bấm ⇒ cầm công cụ van', hs().tool === 'van', `tool=${hs().tool}`);
  check('nút sáng (aria-pressed)', nut()?.getAttribute('aria-pressed') === 'true');
  const doan = () => Array.from(hangKieu()?.querySelectorAll('button') ?? []) as HTMLButtonElement[];
  check('hàng «Kiểu vá giữ vân» mọc, đủ ba đoạn Vân thật · Lân cận · Tạo vân',
    doan().map((b) => b.textContent).join('|') === 'Vân thật|Lân cận|Tạo vân', doan().map((b) => b.textContent).join('|'));
  check('mặc định «Vân thật» đang chọn', doan()[0]?.getAttribute('aria-pressed') === 'true');
  if (doan()[1]) await act(async () => { doan()[1].click(); });
  check('bấm «Lân cận» ⇒ store nhớ kiểu gan', hs().vanKieu === 'gan', `vanKieu=${hs().vanKieu}`);
  await act(async () => { hs().setVanKieu(''); });

  console.log('HV-4 · hàng kiểu chỉ mọc khi cầm van');
  await act(async () => { hs().setTool('quick'); });
  await render();
  check('cầm Quick ⇒ KHÔNG có hàng kiểu', hangKieu() === null);
  await act(async () => { hs().setTool('van'); });
  await render();

  console.log('HV-5 · engine rút cờ ⇒ buông');
  features = [];
  await hoiLai();
  check('rút healVan ⇒ công cụ van buông ngay', hs().tool === 'off', `tool=${hs().tool}`);

  console.log('HV-8 · thứ tự + số nút');
  features = [HEAL_VAN_FEATURE, HEAL_OBJECT_FEATURE, HEAL_MOVE_FEATURE];
  await hoiLai();
  const hang = nut()?.parentElement;
  const nhan = Array.from(hang?.querySelectorAll('button') ?? []).map((b) => b.getAttribute('aria-label'));
  check('đủ BẢY nút vá', nhan.length === 7, nhan.join(' · '));
  check('«Vá giữ vân da» đứng ngay sau «Xoá nhanh»', nhan[0] === 'Xoá nhanh' && nhan[1] === 'Vá giữ vân da', nhan.slice(0, 3).join(' · '));

  /* ── HV-ICON: soi ở 16 px ─────────────────────────────────────────────────────────────── */
  console.log('HV-ICON · bóng icon ở 16 px');
  {
    const { createCanvas, loadImage } = await import('canvas');
    const btns = Array.from(hang?.querySelectorAll('button') ?? []) as HTMLButtonElement[];
    const anh: Record<string, Uint8Array> = {};
    const phong = createCanvas(16 * 8 * btns.length + 8 * (btns.length - 1), 16 * 8);
    const pc = phong.getContext('2d');
    pc.fillStyle = '#fff';
    pc.fillRect(0, 0, phong.width, phong.height);
    pc.imageSmoothingEnabled = false;
    for (let i = 0; i < btns.length; i += 1) {
      const svg = btns[i].querySelector('svg');
      if (!svg) continue;
      let xml = svg.outerHTML.replace(/currentColor/g, '#000');
      if (!xml.includes('xmlns=')) xml = xml.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
      const img = await loadImage(`data:image/svg+xml;base64,${Buffer.from(xml).toString('base64')}`);
      const c = createCanvas(16, 16);
      const x = c.getContext('2d');
      x.drawImage(img, 0, 0, 16, 16);
      const d = x.getImageData(0, 0, 16, 16).data;
      const m = new Uint8Array(256);
      for (let p = 0; p < 256; p += 1) m[p] = d[p * 4 + 3] > 96 ? 1 : 0;
      anh[btns[i].getAttribute('aria-label') ?? String(i)] = m;
      pc.drawImage(c, i * (16 * 8 + 8), 0, 16 * 8, 16 * 8);
    }
    const khac = (a: Uint8Array, b: Uint8Array, vung?: [number, number, number, number]) => {
      let n = 0;
      let tong = 0;
      for (let y = 0; y < 16; y += 1) {
        for (let x = 0; x < 16; x += 1) {
          if (vung && (x < vung[0] || y < vung[1] || x >= vung[2] || y >= vung[3])) continue;
          tong += 1;
          if (a[y * 16 + x] !== b[y * 16 + x]) n += 1;
        }
      }
      return n / tong;
    };
    const van = anh['Vá giữ vân da'];
    check('rasterise được icon mới', !!van && van.some((v) => v === 1));
    if (van) {
      check('đối chứng: icon so với chính nó = 0 pixel khác', khac(van, van) === 0);
      /* Hai phép, vì hai loại hàng xóm: ba nút HỌ BĂNG DÁN (Quick · AI · Cọ theo mẫu) CỐ Ý chung thân
         băng dán — chúng khác nhau ở DẤU GÓC trên-trái, nên đo đúng góc ấy (8×8 px); ba nút còn lại
         khác họ ⇒ đo cả bóng. Đo 24/09: góc Quick 39% · AI 52% · Cọ 34%; bóng Vá mảng 37% · Xoá nền
         41% · Dời 28%. */
      const HO_BANG_DAN = ['Xoá nhanh', 'Xoá bằng AI', 'Cọ vá theo mẫu'];
      const goc: [number, number, number, number] = [0, 0, 8, 8];
      const bangGoc: string[] = [];
      const bangBong: string[] = [];
      let minGoc = 1;
      let minBong = 1;
      for (const [ten, m] of Object.entries(anh)) {
        if (ten === 'Vá giữ vân da') continue;
        if (HO_BANG_DAN.includes(ten)) {
          const r = khac(van, m, goc);
          minGoc = Math.min(minGoc, r);
          bangGoc.push(`${ten} ${(r * 100).toFixed(0)}%`);
        } else {
          const r = khac(van, m);
          minBong = Math.min(minBong, r);
          bangBong.push(`${ten} ${(r * 100).toFixed(0)}%`);
        }
      }
      check('đủ ba hàng xóm họ băng dán + ba khác họ để so', bangGoc.length === 3 && bangBong.length === 3);
      check('góc trên-trái khác mọi nút HỌ BĂNG DÁN ≥ 25%', minGoc >= 0.25, bangGoc.join(' · '));
      check('bóng 16 px khác mọi nút KHÁC HỌ ≥ 20%', minBong >= 0.20, bangBong.join(' · '));
    }
    const fs = await import('node:fs');
    const os = await import('node:os');
    const path = await import('node:path');
    const ra = path.join(process.env.SKY_SOI_DIR || os.tmpdir(), 'heal-van-icons-16px-x8.png');
    fs.writeFileSync(ra, phong.toBuffer('image/png'));
    console.log(`    (ảnh soi 16 px phóng 8×: ${ra})`);
  }

  /* ── HV-7: dòng nét ─────────────────────────────────────────────────────────────────────── */
  console.log('HV-7 · dòng nét');
  params['heal.strokes'] = [
    { mode: 'van', radius: 0.012, points: [0.5, 0.5], enabled: true },
    { mode: 'van', radius: 0.012, points: [0.3, 0.3], enabled: true, kieu: 'gan' },
  ];
  await render();
  const dong = host.querySelector('[data-heal-stroke-list]')?.textContent ?? '';
  check('dòng nét vân thật mang nhãn «Vá giữ vân da»', dong.includes('1. Vá giữ vân da ·'), dong.slice(0, 60));
  check('dòng nét kiểu gan mang thêm «Lân cận»', dong.includes('2. Vá giữ vân da · Lân cận'), dong.slice(0, 120));
  await act(async () => { hs().setTool('off'); });
  await act(async () => { root.unmount(); });
  host.remove();

  /* ── HV-6: lớp cọ chốt nét ─────────────────────────────────────────────────────────────── */
  console.log('HV-6 · lớp cọ chốt nét');
  const ve = async (kieu: '' | 'gan' | 'tao') => {
    await act(async () => { hs().setVanKieu(kieu); });
    let ghi: any[] | null = null;
    const h2 = win.document.createElement('div');
    win.document.body.appendChild(h2);
    const r2 = createRoot(h2);
    await act(async () => {
      r2.render(React.createElement(HealOverlay, {
        left: 0, top: 0, drawW: W, drawH: H, tool: 'van', radius: 0.02, source: null,
        onSourceChange: () => {}, strokes: [], onChange: (next: any[]) => { ghi = next; },
      } as any));
    });
    const svg = h2.querySelector('svg[role="application"]')!;
    const ev = (type: string, x: number, y: number) => new win.PointerEvent(type, {
      bubbles: true, cancelable: true, composed: true, view: win, pointerId: 1, button: 0,
      buttons: type === 'pointerup' ? 0 : 1, clientX: x, clientY: y,
    });
    await act(async () => { svg.dispatchEvent(ev('pointerdown', 100, 100)); });
    await act(async () => { win.document.body.dispatchEvent(ev('pointermove', 140, 110)); });
    await act(async () => { win.document.body.dispatchEvent(ev('pointerup', 140, 110)); });
    await act(async () => { r2.unmount(); });
    h2.remove();
    return ghi as any[] | null;
  };
  const a = await ve('');
  check('rà một nét ⇒ đúng MỘT nét mode `van`', !!a && a.length === 1 && a[0].mode === 'van', a ? `n=${a.length} mode=${a[0]?.mode}` : 'không có nét');
  check('kiểu «Vân thật» ⇒ nét KHÔNG mang khoá `kieu` (cùng hình dạng nét quick)',
    !!a && !('kieu' in a[0]) && Object.keys(a[0]).sort().join(',') === 'enabled,mode,points,radius',
    a ? Object.keys(a[0]).sort().join(',') : '');
  const b = await ve('gan');
  check('kiểu «Lân cận» ⇒ nét mang kieu:"gan"', !!b && b[0]?.kieu === 'gan', b ? JSON.stringify({ kieu: b[0]?.kieu }) : '');
  const giu = b ? { ...b[0] } : null;
  await act(async () => { hs().setVanKieu('tao'); });
  check('đổi kiểu SAU khi rà không sửa nét đã có', !!b && JSON.stringify(b[0]) === JSON.stringify(giu));
  await act(async () => { hs().setVanKieu(''); });

  console.log(`\n${failed === 0 && passed > 0 ? 'ĐẠT' : 'HỎNG'} ${passed}/${passed + failed} phép`);
  if (failed > 0 || passed === 0) process.exitCode = 1;
}
