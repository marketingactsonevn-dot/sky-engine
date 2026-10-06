/**
 * GATE `check:vungnet` — LỚP PHỦ SOI VÙNG NÉT (HM-AI-28 (b) · HM-RT-17, 24/09).
 *
 *   1. HAI BẢN MỘT CÔNG THỨC: ngưỡng của `lib/vungNet.ts` đọc CHÉO từ `engine/retouch/sharpness.py`
 *      (NGUONG_TREN · /10 · cửa 3 và 9) — lệch một bên là đỏ.
 *   2. Lõi mặt nạ TRÙNG vòng lặp thô (σ quần thể trong cửa 3×3 / 9×9 cắt theo biên) trên ảnh vân.
 *   3. Lõi (bỏ 4 px mép) TRÙNG mặt nạ của engine Python trên CÙNG ảnh (chạy venv engine).
 *   4. Đối chứng dương: làm mờ ⇒ số pixel nét tụt; ảnh phẳng ⇒ 0.
 *   5. Tắt là không có gì: cờ tắt ⇒ `LopVungNet` không mount canvas; bật ⇒ có canvas. Nút trên ô
 *      histogram bật/tắt cờ, `aria-pressed` theo cờ.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { moMoiTruong } from '../cut/dom-that';

moMoiTruong();
const g: any = globalThis;
g.IS_REACT_ACT_ENVIRONMENT = true;
g.URL.createObjectURL = () => `blob:x/${Math.random()}`;
g.URL.revokeObjectURL = () => {};
class RO { observe() {} unobserve() {} disconnect() {} }
g.window.ResizeObserver = RO; g.ResizeObserver = RO;

let failed = 0;
let passed = 0;
function check(name: string, ok: boolean, detail = ''): void {
  if (ok) { passed += 1; console.log(`  ✓ ${name}${detail ? ' — ' + detail : ''}`); }
  else { failed += 1; console.log(`  ✗ ${name}${detail ? ' — ' + detail : ''}`); }
}

const KHO = resolve(process.cwd(), '..');

/** Ảnh vân tổng hợp RGBA (xám) — chấm 2×2 tương phản vừa, PRNG cố định. */
function anhVan(rong: number, cao: number, seed = 7): Uint8ClampedArray {
  let s = seed >>> 0;
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
  const L = new Float64Array(rong * cao).fill(120);
  for (let k = 0; k < rong * cao * 0.23; k += 1) {
    const x = 1 + Math.floor(rnd() * (rong - 3));
    const y = 1 + Math.floor(rnd() * (cao - 3));
    const d = rnd() * 90 - 45;
    for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) L[(y + dy) * rong + x + dx] += d;
  }
  const out = new Uint8ClampedArray(rong * cao * 4);
  for (let i = 0; i < rong * cao; i += 1) {
    const v = Math.max(0, Math.min(255, Math.round(L[i])));
    out[i * 4] = v; out[i * 4 + 1] = v; out[i * 4 + 2] = v; out[i * 4 + 3] = 255;
  }
  return out;
}

function mo(data: Uint8ClampedArray, rong: number, cao: number, lan: number): Uint8ClampedArray {
  let a = new Float64Array(rong * cao);
  for (let i = 0; i < a.length; i += 1) a[i] = data[i * 4];
  for (let l = 0; l < lan; l += 1) {
    const b = new Float64Array(a.length);
    for (let y = 0; y < cao; y += 1) for (let x = 0; x < rong; x += 1) {
      let s = 0; let n = 0;
      for (let dy = -1; dy <= 1; dy += 1) for (let dx = -1; dx <= 1; dx += 1) {
        const xx = x + dx; const yy = y + dy;
        if (xx >= 0 && yy >= 0 && xx < rong && yy < cao) { s += a[yy * rong + xx]; n += 1; }
      }
      b[y * rong + x] = s / n;
    }
    a = b;
  }
  const out = new Uint8ClampedArray(data.length);
  for (let i = 0; i < a.length; i += 1) { const v = Math.round(a[i]); out[i * 4] = v; out[i * 4 + 1] = v; out[i * 4 + 2] = v; out[i * 4 + 3] = 255; }
  return out;
}

export async function main() {
  const V = await import('../../src/lib/vungNet');

  console.log('1 · ngưỡng đọc chéo từ engine');
  {
    const py = readFileSync(join(KHO, 'engine/retouch/sharpness.py'), 'utf8');
    const so = (ten: string) => Number(new RegExp(`^${ten} = ([0-9.]+)`, 'm').exec(py)?.[1]);
    check('NGUONG_TREN trùng engine', so('NGUONG_TREN') === V.NGUONG_TREN, `${so('NGUONG_TREN')} / ${V.NGUONG_TREN}`);
    check('NGUONG_DUOI = trên/10 ở cả hai bên', /^NGUONG_DUOI = NGUONG_TREN \/ 10\.0/m.test(py) && V.NGUONG_DUOI === V.NGUONG_TREN / 10);
    check('cửa 3 và 9 (engine khai CUA_NHO/CUA_LON)', so('CUA_NHO') === 3 && so('CUA_LON') === 9);
  }

  const rong = 96;
  const cao = 80;
  const anh = anhVan(rong, cao);

  console.log('2 · lõi trùng vòng lặp thô');
  {
    const { net } = V.vungNetBool(anh, rong, cao);
    let lech = 0; let co = 0;
    for (let y = 0; y < cao; y += 1) for (let x = 0; x < rong; x += 1) {
      const sd = (r: number) => {
        let s = 0; let s2 = 0; let n = 0;
        for (let yy = Math.max(0, y - r); yy <= Math.min(cao - 1, y + r); yy += 1)
          for (let xx = Math.max(0, x - r); xx <= Math.min(rong - 1, x + r); xx += 1) {
            const L = 0.299 * anh[(yy * rong + xx) * 4] + 0.587 * anh[(yy * rong + xx) * 4 + 1] + 0.114 * anh[(yy * rong + xx) * 4 + 2];
            s += L; s2 += L * L; n += 1;
          }
        const m = s / n; return Math.sqrt(Math.max(s2 / n - m * m, 0));
      };
      const a = sd(1); const b = sd(4);
      const tc = a <= 80 && a > b && b > 8 ? 1 : 0;
      co += tc;
      if (tc !== net[y * rong + x]) lech += 1;
    }
    check('ảnh vân có pixel nét (phép đo có nghĩa)', co > 200, `${co}`);
    check('lệch vòng lặp thô ≤ 0,1 %', lech / (rong * cao) <= 0.001, `${lech} px`);
  }

  console.log('3 · lõi trùng engine Python');
  {
    const td = mkdtempSync(join(tmpdir(), 'vungnet-'));
    try {
      const xam = new Uint8Array(rong * cao);
      for (let i = 0; i < xam.length; i += 1) xam[i] = anh[i * 4];
      writeFileSync(join(td, 'anh.bin'), xam);
      const ma = [
        'import sys, numpy as np, cv2',
        `sys.path.insert(0, ${JSON.stringify(join(KHO, 'engine'))})`,
        'from retouch import sharpness',
        `L = np.fromfile(${JSON.stringify(join(td, 'anh.bin'))}, np.uint8).reshape(${cao}, ${rong})`,
        'm = sharpness.mat_na_vung_net(cv2.merge([L, L, L])).astype(np.uint8)',
        `m.tofile(${JSON.stringify(join(td, 'py.bin'))})`,
      ].join('\n');
      const venv = process.platform === 'win32' ? 'engine/.venv/Scripts/python.exe' : 'engine/.venv/bin/python';
      execFileSync(join(KHO, venv), ['-c', ma], { stdio: 'pipe' });
      const py = readFileSync(join(td, 'py.bin'));
      const { net } = V.vungNetBool(anh, rong, cao);
      let lech = 0; let n = 0; let coPy = 0;
      for (let y = 4; y < cao - 4; y += 1) for (let x = 4; x < rong - 4; x += 1) {
        n += 1; coPy += py[y * rong + x];
        if (py[y * rong + x] !== net[y * rong + x]) lech += 1;
      }
      check('engine cũng thấy pixel nét ở lõi', coPy > 200, `${coPy}`);
      check('lõi lệch engine ≤ 0,2 % (làm tròn float32 của boxFilter sát ngưỡng)', lech / n <= 0.002, `${lech}/${n}`);
    } finally {
      rmSync(td, { recursive: true, force: true });
    }
  }

  console.log('4 · đối chứng dương: mờ ⇒ tụt; phẳng ⇒ 0');
  {
    const n0 = V.matNaVungNet(anh, rong, cao).soNet;
    const n1 = V.matNaVungNet(mo(anh, rong, cao, 1), rong, cao).soNet;
    const n3 = V.matNaVungNet(mo(anh, rong, cao, 3), rong, cao).soNet;
    check('số pixel nét giảm theo độ mờ', n0 > n1 && n1 >= n3 && n1 < 0.5 * n0, `${n0} → ${n1} → ${n3}`);
    const phang = new Uint8ClampedArray(rong * cao * 4).fill(128);
    check('ảnh phẳng ⇒ 0 pixel nét', V.matNaVungNet(phang, rong, cao).soNet === 0);
    const m = V.matNaVungNet(anh, rong, cao).matNa;
    let alphaNgoai = 0;
    const { net } = V.vungNetBool(anh, rong, cao);
    for (let i = 0; i < net.length; i += 1) if (!net[i] && m[i * 4 + 3] !== 0) alphaNgoai += 1;
    check('ngoài vùng nét trong suốt tuyệt đối', alphaNgoai === 0);
  }

  console.log('5 · tắt là không có gì; nút ô histogram bật/tắt');
  {
    const React = await import('react');
    const { act } = React;
    const { createRoot } = await import('react-dom/client');
    const { LopVungNet } = await import('../../src/components/LopVungNet');
    const { useVungNetStore } = await import('../../src/store/useVungNetStore');
    const { Histogram } = await import('../../src/components/panels/Histogram');
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () => { useVungNetStore.getState().datBat(false); });
    await act(async () => { root.render(React.createElement(LopVungNet, { afterUrl: 'blob:x/1', beforeUrl: 'blob:x/0', clipLeft: 0 })); });
    check('cờ tắt ⇒ không canvas', !host.querySelector('canvas'));
    await act(async () => { useVungNetStore.getState().datBat(true); });
    check('cờ bật ⇒ canvas lớp phủ (ẩn tới khi vẽ xong)', host.querySelector('canvas')?.getAttribute('data-vung-net') === 'an');
    await act(async () => { useVungNetStore.getState().datBat(false); });
    await act(async () => { root.render(React.createElement(Histogram, { src: 'blob:x/2', analysis: null })); });
    const nut = host.querySelector('[data-vung-net-nut]') as HTMLButtonElement | null;
    check('ô histogram có nút «Soi vùng nét»', !!nut && /Focus peaking|Soi vùng nét/.test(nut.getAttribute('aria-label') ?? ''), nut?.getAttribute('aria-label') ?? '');
    await act(async () => { nut?.click(); });
    check('bấm ⇒ cờ bật + nút lõm', useVungNetStore.getState().bat && nut?.getAttribute('aria-pressed') === 'true');
    await act(async () => { nut?.click(); });
    check('bấm lần nữa ⇒ tắt', !useVungNetStore.getState().bat);
    await act(async () => { root.unmount(); });

    /* Phím ⇧F (sổ phím chung) — cùng cờ với nút; không ảnh nào đang mở thì im. */
    const { khopPhim } = await import('../../src/lib/phimTat/dangKy');
    const ev = (shift: boolean) => new window.KeyboardEvent('keydown', { code: 'KeyF', key: shift ? 'F' : 'f', shiftKey: shift });
    check('⇧F khớp «retouch.soiNet», F trần vẫn là «Vừa khung»',
      khopPhim(ev(true), 'retouch') === 'retouch.soiNet' && khopPhim(ev(false), 'retouch') === 'retouch.vuaKhung',
      `${khopPhim(ev(true), 'retouch')} / ${khopPhim(ev(false), 'retouch')}`);
  }

  console.log(`\n${passed} ✓ · ${failed} ✗`);
  if (failed > 0) throw new Error(`check:vungnet ĐỎ — ${failed} ca hỏng`);
}
