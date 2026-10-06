/**
 * GATE «CỌ MƯỢT KIỂU DÂY KÉO + CHUỘT PHẢI ĐỔI CỠ» — `npm run check:retouch:co-muot` (HM-RT-30).
 *
 * Chạy trên HAI lớp phủ THẬT dùng chung `canvas/useNetVe.ts`:
 *   Thiết kế   `PaintSurface` (bút vẽ + cọ mặt nạ lớp — cùng component)
 *   Retouch    `MaskOverlay`  (cọ tô hiệu ứng cục bộ: Bảo vệ, tóc con, …)
 *
 *   CM-00  ĐỐI CHỨNG ÂM của thước đo: nét rung chạy KHÔNG làm mượt thì «độ cong giảm» = 0 % —
 *          ngưỡng 40 % không tự xanh.
 *   CM-01  `dayKeo` (hàm thuần): dây chùng ⇒ đứng yên; dây căng ⇒ đầu cọ cách con trỏ ĐÚNG r.
 *   CM-02  IDENTITY: nothing passed / smoothing 0 ⇒ the committed stroke is BIT-identical to the old version
 *          (SHA-256 recorded from the code BEFORE the change) — both overlays.
 *   CM-03  CHẤT LƯỢNG: phát lại một nét tay rung (dựng tất định, 240 Hz, gói coalesced 4 mẫu/khung)
 *          ⇒ tổng độ cong của nét chốt giảm ≥ 40 % ở làm mượt 10 px.
 *   CM-04  ĐIỂM CUỐI: nhả chuột thì nét nối tới ĐÚNG chỗ con trỏ (bản tham khảo: «the stroke ends
 *          where the hand did»).
 *   CM-05  CHUỘT PHẢI KÉO NGANG: đổi cỡ (mép vòng cọ theo tay: +dx px màn = +dx px bán kính), giữ
 *          Shift đổi độ mềm (200 px = trọn thang); KHÔNG ra nét; menu chuột phải bị chặn; vòng cọ
 *          đứng yên ở chỗ bấm.
 *   CM-06  PHÍM `[` `]` đổi cỡ, Shift+`[` `]` đổi độ mềm (bậc 25 % như Photoshop); gõ trong ô nhập
 *          thì không; ⌘[ (đổi thứ tự lớp) không bị cướp.
 *   CM-07  HIỆU NĂNG đường nóng: µs mỗi mẫu con trỏ khi làm mượt 0 vs 10 (jsdom, cùng máy, cùng
 *          lượt) — không được chậm hơn nhiễu đo.
 *   CM-08  KHÔNG NÚT GIẢ: thanh «Làm mượt nét» trên thanh cọ Retouch ghi đúng số mà cọ đọc.
 *
 * Chạy: node scripts/retouch/run-vite.mjs scripts/retouch/check-co-muot.ts
 */
import { createHash } from 'node:crypto';

import { moMoiTruong, xoaNhatKyCapture } from '../cut/dom-that';

const { win } = moMoiTruong();
const g: any = globalThis;
g.IS_REACT_ACT_ENVIRONMENT = true;
g.window.requestAnimationFrame = (cb: any) => setTimeout(() => cb(performance.now()), 0);
g.window.cancelAnimationFrame = (id: any) => clearTimeout(id);
g.requestAnimationFrame = g.window.requestAnimationFrame;
g.cancelAnimationFrame = g.window.cancelAnimationFrame;
g.localStorage = g.window.localStorage;

/* Khung ảnh 800×600 tại (100, 50) — cùng hộp giả của `check:retouch:cove`. */
const W = 800;
const H = 600;
const HOP = { left: 100, top: 50 };
win.Element.prototype.getBoundingClientRect = function () {
  return {
    left: HOP.left, top: HOP.top, right: HOP.left + W, bottom: HOP.top + H,
    width: W, height: H, x: HOP.left, y: HOP.top, toJSON: () => ({}),
  };
};
for (const ten of ['clientWidth', 'clientHeight'] as const) {
  Object.defineProperty(win.Element.prototype, ten, {
    configurable: true,
    get(): number { return ten === 'clientWidth' ? W : H; },
  });
}
win.PointerEvent.prototype.getCoalescedEvents = function (this: any) {
  return this.__goi ?? [this];
};

const loi: string[] = [];
const bao = (ma: string, dat: boolean, chiTiet: string) => {
  console.log(`${dat ? '  ✓' : '  ✗'} ${ma} — ${chiTiet}`);
  if (!dat) loi.push(`${ma}: ${chiTiet}`);
};

/* ══════════════════════════════════════════════════════════════════════════════════════════
   NÉT TAY RUNG — dựng TẤT ĐỊNH (không có bản ghi chuột thật trong kho; mọi con số dưới đây phải
   lặp lại được từng bit giữa hai lượt chạy để phép IDENTITY có nghĩa).
   Đường nền: cung chữ S từ (150,320) tới (650,280), 1,2 s. Rung: run sinh lý 9 Hz biên độ 1,8 px
   vuông góc đường đi + nhiễu đều ±1,2 px mỗi mẫu (bộ sinh mulberry32 hạt cố định). 240 Hz = 288
   mẫu, gom 4 mẫu một khung 60 Hz như trình duyệt gộp `pointermove`.
   ══════════════════════════════════════════════════════════════════════════════════════════ */
type Mau = { x: number; y: number; t: number };
function mulberry32(a: number) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function netTayRung(): Mau[] {
  const ngau = mulberry32(20260924);
  const N = 288;
  const kq: Mau[] = [];
  for (let i = 0; i < N; i += 1) {
    const s = i / (N - 1);
    const bx = 150 + 500 * s;
    const by = 320 - 40 * s + 70 * Math.sin(2 * Math.PI * s);
    /* pháp tuyến của đường nền */
    const dx = 500;
    const dy = -40 + 70 * 2 * Math.PI * Math.cos(2 * Math.PI * s);
    const l = Math.hypot(dx, dy);
    const nx = -dy / l;
    const ny = dx / l;
    const t = i * (1000 / 240);
    const run = 1.8 * Math.sin(2 * Math.PI * 9 * (t / 1000));
    kq.push({
      x: bx + nx * run + (ngau() * 2 - 1) * 1.2,
      y: by + ny * run + (ngau() * 2 - 1) * 1.2,
      t: 1000 + t,
    });
  }
  return kq;
}

/** Tổng |góc rẽ| (radian) dọc đường gấp khúc px — «tổng độ cong» của đặc tả. Bỏ đoạn < 1e-6 px. */
function tongDoCong(pts: Array<{ x: number; y: number }>): number {
  const p = pts.filter((q, i) => i === 0 || Math.hypot(q.x - pts[i - 1].x, q.y - pts[i - 1].y) > 1e-6);
  let s = 0;
  for (let i = 1; i + 1 < p.length; i += 1) {
    const a1 = Math.atan2(p[i].y - p[i - 1].y, p[i].x - p[i - 1].x);
    const a2 = Math.atan2(p[i + 1].y - p[i].y, p[i + 1].x - p[i].x);
    let d = a2 - a1;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    s += Math.abs(d);
  }
  return s;
}
const cap = (pts: number[], buoc: number, w = W, h = H) => {
  const kq: Array<{ x: number; y: number }> = [];
  for (let i = 0; i + 1 < pts.length; i += buoc) kq.push({ x: pts[i] * w, y: pts[i + 1] * h });
  return kq;
};
const bam = (v: unknown) => createHash('sha256').update(JSON.stringify(v)).digest('hex').slice(0, 16);

/* ── Bắn sự kiện ─────────────────────────────────────────────────────────────────────────── */
function suKien(type: string, x: number, y: number, them: any = {}, t?: number) {
  const e = new win.PointerEvent(type, {
    bubbles: true, cancelable: true, composed: true, view: win,
    pointerId: 1, button: 0, buttons: type === 'pointerup' ? 0 : 1,
    clientX: HOP.left + x, clientY: HOP.top + y, ...them,
  });
  if (t !== undefined) Object.defineProperty(e, 'timeStamp', { value: t });
  return e;
}

/** Phát lại nét rung trên `svg`: bấm ở mẫu 0, gói 4 mẫu/khung, nhả ở mẫu cuối. */
async function phatLai(act: any, svg: Element, mau: Mau[]) {
  const m0 = mau[0];
  await act(async () => { svg.dispatchEvent(suKien('pointerdown', m0.x, m0.y, {}, m0.t)); });
  for (let i = 1; i < mau.length; i += 4) {
    const goi = mau.slice(i, i + 4).map((m) => ({ clientX: HOP.left + m.x, clientY: HOP.top + m.y, timeStamp: m.t }));
    const cuoi = mau[Math.min(mau.length - 1, i + 3)];
    const e = suKien('pointermove', cuoi.x, cuoi.y, {}, cuoi.t);
    (e as any).__goi = goi;
    await act(async () => { win.document.body.dispatchEvent(e); });
  }
  const z = mau[mau.length - 1];
  await act(async () => { win.document.body.dispatchEvent(suKien('pointerup', z.x, z.y, { button: 0 }, z.t)); });
}

/* ── HASHES OF THE OLD VERSION (code BEFORE HM-RT-30) ────────────────────────────────────────
   Nét rung phát lại qua hai lớp phủ, KHÔNG truyền prop mới nào. Mã mới ở mặc định phải ra đúng
   những chuỗi bit này — đó là nghĩa của «làm mượt 0 = hành vi cũ». */
const BAM_CU: Record<string, string> = {
  paint: '30d10b01a48d57ed',
  mask: '267ad973a16ce441',
};

export async function main() {
  const React = (await import('react')).default;
  const { createRoot } = await import('react-dom/client');
  const { act } = await import('react');
  const netVeMod: any = await import('../../src/components/canvas/useNetVe');
  const { PaintSurface } = await import('../../src/components/design/MatVe');
  const { MaskOverlay } = await import('../../src/components/MaskOverlay');
  const { BUILTIN_KITS } = await import('../../src/lib/brushKit');
  let coMuot: any = null;
  try { coMuot = await import('../../src/lib/coMuot'); } catch { coMuot = null; }

  console.log('\n══ GATE CỌ MƯỢT KIỂU DÂY KÉO — check:retouch:co-muot (HM-RT-30) ══');
  const mau = netTayRung();
  const conTroCuoi = mau[mau.length - 1];

  /* CM-00 · đối chứng âm của thước đo */
  const congTho = tongDoCong(mau);
  bao('CM-00', Math.abs(congTho - tongDoCong(mau.map((m) => ({ ...m })))) < 1e-12 && congTho > 20,
    `nét rung thô: tổng độ cong ${congTho.toFixed(1)} rad (so với chính nó: giảm 0 % — ngưỡng 40 % không tự xanh)`);

  /* CM-01 · hàm thuần */
  const dayKeo = netVeMod.dayKeo as undefined | ((n: any, m: any, r: number) => any);
  if (typeof dayKeo !== 'function') {
    bao('CM-01', false, '`dayKeo` chưa có trong `canvas/useNetVe.ts`');
  } else {
    const chung = dayKeo({ x: 0, y: 0 }, { x: 6, y: 8 }, 10);
    const cang = dayKeo({ x: 0, y: 0 }, { x: 30, y: 40 }, 10);
    const khoang = cang ? Math.hypot(30 - cang.x, 40 - cang.y) : -1;
    const thang = cang ? Math.abs(cang.x * 40 - cang.y * 30) : -1;
    bao('CM-01', chung === null && !!cang && Math.abs(khoang - 10) < 1e-9 && thang < 1e-9,
      `dây chùng (10 px, r 10) ⇒ ${chung === null ? 'đứng yên' : 'NHÚC NHÍCH'}; dây căng (50 px) ⇒ đầu cọ cách con trỏ ${khoang.toFixed(6)} px, lệch khỏi đường nối ${thang.toFixed(9)}`);
  }

  const R = 0.05;
  const minSide = Math.min(W, H);
  const host = win.document.createElement('div');
  win.document.body.appendChild(host);
  const root = createRoot(host);
  const kit = BUILTIN_KITS[0];
  const brushGoc = { on: true, mode: 'paint', tip: 'round', r: 0.02, color: '#1570ef', opacity: 1, soft: 0.6 };

  /** Dựng PaintSurface, phát lại nét, trả nét chốt. `them` = prop mới (vắng ⇒ như bản cũ). */
  async function veThietKe(them: Record<string, unknown>, brush = brushGoc) {
    let net: any = null;
    let soLanChot = 0;
    await act(async () => {
      root.render(React.createElement(PaintSurface as any, {
        drawW: W, drawH: H, minSide, brush, kit, targetId: 'L1', blockedLabel: null,
        onDraft: () => {}, onCommit: (_id: string, s: any) => { net = s; soLanChot += 1; },
        ...them,
      }));
    });
    const svg = win.document.querySelector('svg[role="application"]')!;
    xoaNhatKyCapture();
    await phatLai(act, svg, mau);
    return { net, soLanChot, svg };
  }
  async function veMatNa(radius = R) {
    let net: any = null;
    await act(async () => {
      root.render(React.createElement(MaskOverlay, {
        left: 0, top: 0, drawW: W, drawH: H, group: 'protect', radius, erase: false,
        strokes: [], onChange: (next: any[]) => { net = next[next.length - 1]; },
      }));
    });
    const svg = win.document.querySelector('svg[role="application"]')!;
    xoaNhatKyCapture();
    await phatLai(act, svg, mau);
    return net;
  }

  /* CM-02 · IDENTITY */
  const p0 = await veThietKe({});
  const bamP = bam({ pts: p0.net?.pts, sw: p0.net?.sw });
  const m0 = await veMatNa();
  const bamM = bam(m0?.points);
  console.log(`     (băm bản hiện tại: paint ${bamP} · mask ${bamM})`);
  bao('CM-02a', bamP === BAM_CU.paint, `Thiết kế, không prop mới: ${bamP} ${bamP === BAM_CU.paint ? '=' : '≠'} bản cũ ${BAM_CU.paint}`);
  bao('CM-02b', bamM === BAM_CU.mask, `Retouch mặt nạ, không đặt gì: ${bamM} ${bamM === BAM_CU.mask ? '=' : '≠'} bản cũ ${BAM_CU.mask}`);
  const p00 = await veThietKe({ lamMuot: 0 });
  const bamP00 = bam({ pts: p00.net?.pts, sw: p00.net?.sw });
  bao('CM-02c', bamP00 === BAM_CU.paint, `Thiết kế, lamMuot = 0: ${bamP00} ${bamP00 === BAM_CU.paint ? '=' : '≠'} bản cũ`);
  const datMuot = async (v: number) => { if (coMuot) await act(async () => { coMuot.datCoMuot('retouch.matNa', v); }); };
  await datMuot(0);
  const m00 = await veMatNa();
  bao('CM-02d', bam(m00?.points) === BAM_CU.mask, `Retouch mặt nạ, làm mượt 0: ${bam(m00?.points)}`);

  /* CM-03 + CM-04 · chất lượng + điểm cuối — Thiết kế */
  const p10 = await veThietKe({ lamMuot: 10 });
  const congP0 = tongDoCong(cap(p0.net?.pts ?? [], 2));
  const congP10 = tongDoCong(cap(p10.net?.pts ?? [], 2));
  const giamP = congP0 > 0 ? 1 - congP10 / congP0 : 0;
  bao('CM-03a', giamP >= 0.4,
    `Thiết kế: tổng độ cong nét chốt ${congP0.toFixed(1)} → ${congP10.toFixed(1)} rad ở làm mượt 10 px (giảm ${(giamP * 100).toFixed(1)} %, ngưỡng 40 %)`);
  const ptsP10: number[] = p10.net?.pts ?? [];
  const cuoiP = ptsP10.length >= 2 ? { x: ptsP10[ptsP10.length - 2] * W, y: ptsP10[ptsP10.length - 1] * H } : { x: NaN, y: NaN };
  const lechP = Math.hypot(cuoiP.x - conTroCuoi.x, cuoiP.y - conTroCuoi.y);
  bao('CM-04a', lechP <= 0.1 && p10.soLanChot === 1,
    `Thiết kế: điểm cuối nét cách con trỏ lúc nhả ${lechP.toFixed(3)} px (≤ 0,1 — sai số làm tròn 1e-4); chốt ${p10.soLanChot} lần (một nét = một bước hoàn tác)`);

  /* CM-03 + CM-04 · Retouch mặt nạ. Chất lượng đo ở cọ NHỎ (1 % cạnh dài = 8 px — cỡ cọ tô tóc
     con/viền váy, đúng chỗ đặc tả nói làm mượt có ích): cọ to rải dấu thưa 18 px nên chính việc rải
     dấu đã lọc gần hết run tay, còn lại chủ yếu là độ cong THẬT của đường S — số của cọ to vẫn in ra
     để thấy, không làm ngưỡng. */
  const RN = 0.01;
  const mN0 = await veMatNa(RN);
  await datMuot(10);
  const mN10 = await veMatNa(RN);
  const m10 = await veMatNa();
  await datMuot(0);
  const congM0 = tongDoCong(cap(mN0?.points ?? [], 2));
  const congM10 = tongDoCong(cap(mN10?.points ?? [], 2));
  const giamM = congM0 > 0 ? 1 - congM10 / congM0 : 0;
  const congTo0 = tongDoCong(cap(m0?.points ?? [], 2));
  const congTo10 = tongDoCong(cap(m10?.points ?? [], 2));
  bao('CM-03b', giamM >= 0.4,
    `Retouch mặt nạ cọ 8 px: tổng độ cong ${congM0.toFixed(1)} → ${congM10.toFixed(1)} rad (giảm ${(giamM * 100).toFixed(1)} %) · cọ 40 px: ${congTo0.toFixed(1)} → ${congTo10.toFixed(1)} rad`);
  const ptsM: number[] = m10?.points ?? [];
  const cuoiM = ptsM.length >= 2 ? { x: ptsM[ptsM.length - 2] * W, y: ptsM[ptsM.length - 1] * H } : { x: NaN, y: NaN };
  const gapM = Math.max(4, R * Math.max(W, H)) * 0.45;
  const lechM = Math.hypot(cuoiM.x - conTroCuoi.x, cuoiM.y - conTroCuoi.y);
  /* Cọ mặt nạ rải dấu đúng `gap` px một dấu (luật R2 của `raiDau`) — dấu cuối cách con trỏ < gap
     ở CẢ bản cũ; đo trên bản cũ cùng nét để thấy làm mượt không làm nó tệ hơn. */
  const cuoiM0 = { x: (m0?.points ?? [])[(m0?.points ?? []).length - 2] * W, y: (m0?.points ?? [])[(m0?.points ?? []).length - 1] * H };
  const lechM0 = Math.hypot(cuoiM0.x - conTroCuoi.x, cuoiM0.y - conTroCuoi.y);
  bao('CM-04b', lechM < gapM,
    `Retouch mặt nạ: dấu cuối cách con trỏ ${lechM.toFixed(2)} px < bước dấu ${gapM.toFixed(1)} px (bản không làm mượt: ${lechM0.toFixed(2)} px)`);

  /* CM-05 · chuột phải kéo ngang — Thiết kế */
  const nhan: any[] = [];
  const doiCo = { rMin: 0.001, rMax: 0.25, dat: (p: any) => nhan.push(p), hienCo: (r: number) => `${Math.round(r * 2000) / 10}%` };
  let chotPhai = 0;
  await act(async () => {
    root.render(React.createElement(PaintSurface as any, {
      drawW: W, drawH: H, minSide, brush: brushGoc, kit, targetId: 'L1', blockedLabel: null,
      onDraft: () => {}, onCommit: () => { chotPhai += 1; }, doiCo,
    }));
  });
  const svgP = win.document.querySelector('svg[role="application"]')!;
  await act(async () => { svgP.dispatchEvent(suKien('pointerdown', 400, 300, { button: 2, buttons: 2 })); });
  const menu = new win.MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 500, clientY: 350, button: 2 });
  svgP.dispatchEvent(menu);
  await act(async () => { win.document.body.dispatchEvent(suKien('pointermove', 430, 330, { button: -1, buttons: 2 })); });
  const cuoiTo = nhan[nhan.length - 1];
  const rMong = (brushGoc.r * minSide + 30) / minSide;
  await act(async () => { win.document.body.dispatchEvent(suKien('pointermove', 380, 300, { button: -1, buttons: 2, shiftKey: true })); });
  const cuoiMem = nhan[nhan.length - 1];
  await act(async () => { await new Promise((r) => setTimeout(r, 5)); });
  const vong = svgP.querySelector('circle');
  const vongX = vong ? Number(vong.getAttribute('cx')) : NaN;
  await act(async () => { win.document.body.dispatchEvent(suKien('pointerup', 380, 300, { button: 2, buttons: 0 })); });
  bao('CM-05a', !!cuoiTo && Math.abs(cuoiTo.r - rMong) < 1e-9 && cuoiTo.soft === brushGoc.soft,
    `kéo phải +30 px ⇒ bán kính ${cuoiTo ? (cuoiTo.r * minSide).toFixed(2) : '—'} px (mong ${(rMong * minSide).toFixed(2)} = ${(brushGoc.r * minSide).toFixed(2)} + 30), độ mềm giữ nguyên`);
  /* Shift + kéo TRÁI 20 px ⇒ «mềm hơn» 20/200 = +0,1 (kéo phải = cứng hơn, như Photoshop/Compositor). */
  bao('CM-05b', !!cuoiMem && Math.abs(cuoiMem.soft - (brushGoc.soft + 0.1)) < 1e-9 && Math.abs(cuoiMem.r - brushGoc.r) < 1e-12,
    `Shift + kéo trái 20 px ⇒ độ mềm ${cuoiMem ? cuoiMem.soft.toFixed(3) : '—'} (mong ${(brushGoc.soft + 0.1).toFixed(3)}), cỡ về lại cỡ lúc bấm`);
  bao('CM-05c', chotPhai === 0 && menu.defaultPrevented,
    `không ra nét (${chotPhai} lần chốt) · menu chuột phải ${menu.defaultPrevented ? 'bị chặn' : 'VẪN MỞ'}`);
  bao('CM-05d', Math.abs(vongX - 400) < 1e-9, `vòng cọ đứng ở chỗ bấm trong lúc kéo (cx ${vongX})`);

  /* Không có `doiCo` ⇒ chuột phải như cũ: không chặn menu (IDENTITY của cử chỉ). */
  await act(async () => {
    root.render(React.createElement(PaintSurface as any, {
      drawW: W, drawH: H, minSide, brush: brushGoc, kit, targetId: 'L1', blockedLabel: null,
      onDraft: () => {}, onCommit: () => {},
    }));
  });
  const svgKhong = win.document.querySelector('svg[role="application"]')!;
  const menu2 = new win.MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2 });
  svgKhong.dispatchEvent(menu2);
  bao('CM-05e', !menu2.defaultPrevented, 'không cắm `doiCo` ⇒ menu chuột phải để nguyên như bản cũ');

  /* CM-05f · Retouch mặt nạ: chuột phải kéo đổi cỡ qua `onRadiusChange` sẵn có */
  const banKinh: number[] = [];
  await act(async () => {
    root.render(React.createElement(MaskOverlay, {
      left: 0, top: 0, drawW: W, drawH: H, group: 'protect', radius: R, erase: false,
      strokes: [], onChange: () => { chotPhai += 1; }, onRadiusChange: (r: number) => banKinh.push(r),
    }));
  });
  const svgM = win.document.querySelector('svg[role="application"]')!;
  await act(async () => { svgM.dispatchEvent(suKien('pointerdown', 400, 300, { button: 2, buttons: 2 })); });
  await act(async () => { win.document.body.dispatchEvent(suKien('pointermove', 380, 300, { button: -1, buttons: 2 })); });
  await act(async () => { win.document.body.dispatchEvent(suKien('pointerup', 380, 300, { button: 2, buttons: 0 })); });
  const rM = banKinh[banKinh.length - 1];
  const rMMong = (R * Math.max(W, H) - 20) / Math.max(W, H);
  bao('CM-05f', rM !== undefined && Math.abs(rM - rMMong) < 1e-9 && chotPhai === 0,
    `Retouch mặt nạ: kéo phải −20 px ⇒ bán kính ${rM !== undefined ? (rM * Math.max(W, H)).toFixed(1) : '—'} px (mong ${(rMMong * Math.max(W, H)).toFixed(1)}), không ra nét`);

  /* CM-06 · phím `[` `]` — Thiết kế */
  nhan.length = 0;
  await act(async () => {
    root.render(React.createElement(PaintSurface as any, {
      drawW: W, drawH: H, minSide, brush: brushGoc, kit, targetId: 'L1', blockedLabel: null,
      onDraft: () => {}, onCommit: () => {}, doiCo,
    }));
  });
  const phim = (code: string, key: string, them: any = {}, dich: any = win) => {
    const e = new win.KeyboardEvent('keydown', { code, key, bubbles: true, cancelable: true, ...them });
    dich.dispatchEvent(e);
    return e;
  };
  const d0 = 2 * brushGoc.r * minSide;
  phim('BracketRight', ']');
  const to = nhan[nhan.length - 1];
  phim('BracketLeft', '[');
  const nho = nhan[nhan.length - 1];
  phim('BracketRight', '}', { shiftKey: true });
  const cung = nhan[nhan.length - 1];
  phim('BracketLeft', '{', { shiftKey: true });
  const mem = nhan[nhan.length - 1];
  const soTruoc = nhan.length;
  phim('BracketRight', ']', { metaKey: true });
  const o = win.document.createElement('input');
  win.document.body.appendChild(o);
  phim('BracketRight', ']', {}, o);
  o.remove();
  bao('CM-06a', !!to && Math.abs(2 * to.r * minSide - Math.max(d0 + 1, Math.round(d0 * 1.2))) < 1e-9
    && !!nho && Math.abs(2 * nho.r * minSide - Math.min(d0 - 1, Math.round(d0 / 1.2))) < 1e-9,
  `] ⇒ đường kính ${to ? (2 * to.r * minSide).toFixed(1) : '—'} px · [ ⇒ ${nho ? (2 * nho.r * minSide).toFixed(1) : '—'} px (từ ${d0.toFixed(1)}, bậc 1/5, tối thiểu 1 px)`);
  /* Bậc tính trên độ CỨNG (= 1 − độ mềm) như Photoshop: 0,6 mềm = 0,4 cứng ⇒ Shift+] lên bậc 0,5
     cứng (0,5 mềm), Shift+[ xuống bậc 0,25 cứng (0,75 mềm). Gate không vẽ lại prop nên hai phím
     cùng tính từ 0,6. */
  bao('CM-06b', !!cung && Math.abs(cung.soft - 0.5) < 1e-9 && !!mem && Math.abs(mem.soft - 0.75) < 1e-9,
    `Shift+] ⇒ độ mềm ${cung ? cung.soft : '—'} (mong 0,5) · Shift+[ ⇒ ${mem ? mem.soft : '—'} (mong 0,75) — từ 0,6, bậc 25 % độ cứng`);
  bao('CM-06c', nhan.length === soTruoc, `⌘] (đổi thứ tự lớp) và ] trong ô nhập: không đổi cọ (${nhan.length - soTruoc} lần)`);

  /* CM-07 · hiệu năng đường nóng: µs / mẫu qua `useNetVe` → `PaintSurface.sample` */
  async function doNong(lamMuot: number, soMau: number): Promise<number> {
    await act(async () => {
      root.render(React.createElement(PaintSurface as any, {
        drawW: W, drawH: H, minSide, brush: brushGoc, kit, targetId: 'L1', blockedLabel: null,
        onDraft: () => {}, onCommit: () => {}, lamMuot,
      }));
    });
    const svg = win.document.querySelector('svg[role="application"]')!;
    await act(async () => { svg.dispatchEvent(suKien('pointerdown', 100, 100, {}, 0)); });
    const goi: any[] = [];
    for (let i = 0; i < soMau; i += 1) {
      const m = mau[i % mau.length];
      goi.push({ clientX: HOP.left + m.x + (i / mau.length | 0) * 0.01, clientY: HOP.top + m.y, timeStamp: i * 4 });
    }
    const e = suKien('pointermove', 0, 0, {}, soMau * 4);
    (e as any).__goi = goi;
    const t0 = performance.now();
    win.document.body.dispatchEvent(e);
    const dt = performance.now() - t0;
    await act(async () => { win.document.body.dispatchEvent(suKien('pointerup', 0, 0, {}, soMau * 4 + 1)); });
    return (dt * 1000) / soMau;
  }
  const lan: Record<string, number[]> = { '0': [], '10': [] };
  for (let k = 0; k < 9; k += 1) {
    lan['0'].push(await doNong(0, 20000));
    lan['10'].push(await doNong(10, 20000));
  }
  const trungVi = (a: number[]) => [...a].sort((x, y) => x - y)[a.length >> 1];
  const us0 = trungVi(lan['0']);
  const us10 = trungVi(lan['10']);
  /* Nhiễu = biên độ lớn nhất của hai dãy (cùng máy, xen kẽ từng lượt). Trần tuyệt đối 0,5 µs/mẫu: ở
     240 mẫu/giây là 0,12 ms mỗi GIÂY vẽ — một phần nghìn khung 60 Hz. Đường này ~0,05 µs nên tỉ lệ
     thô (×1,5–2) nhảy theo nhiễu; thứ có nghĩa là độ lớn. */
  const bien = (a: number[]) => Math.max(...a) - Math.min(...a);
  const nhieu = Math.max(bien(lan['0']), bien(lan['10']));
  console.log(`     µs/mẫu, 9 lượt × 20 000 mẫu: tắt [${lan['0'].map((v) => v.toFixed(2)).join(' · ')}] · 10 px [${lan['10'].map((v) => v.toFixed(2)).join(' · ')}]`);
  bao('CM-07', us10 - us0 <= Math.max(nhieu, 0.5),
    `trung vị ${us0.toFixed(3)} µs/mẫu (tắt) vs ${us10.toFixed(3)} µs/mẫu (10 px): chênh ${(us10 - us0).toFixed(3)} µs ≤ max(nhiễu ${nhieu.toFixed(3)}, trần 0,5) — 240 mẫu/giây ⇒ ${((us10 * 240) / 1000).toFixed(3)} ms mỗi giây vẽ`);

  /* CM-08 · KHÔNG NÚT GIẢ: thanh «Làm mượt nét» của cọ Retouch (`Group.BrushBar`) ghi ĐÚNG con số
     mà `MaskOverlay` đọc (`lib/coMuot.ts`) — kéo thanh là nét sau mượt, không có thanh nào nói suông. */
  if (coMuot) {
    const { BrushBar } = await import('../../src/components/panels/Group');
    await act(async () => { root.render(React.createElement(BrushBar, { groupId: 'protect' })); });
    const thanh = [...win.document.querySelectorAll('input[type="range"]')]
      .find((el: any) => ['Stroke smoothing', 'Làm mượt nét'].includes(el.getAttribute('aria-label'))) as any;
    if (!thanh) {
      console.log('     (range đang có:', [...win.document.querySelectorAll('input[type="range"]')].map((el: any) => el.getAttribute('aria-label')).join(' | '), ')');
    }
    if (thanh) {
      const datGiaTri = Object.getOwnPropertyDescriptor(win.HTMLInputElement.prototype, 'value')!.set!;
      await act(async () => {
        datGiaTri.call(thanh, '24');
        thanh.dispatchEvent(new win.Event('input', { bubbles: true }));
        thanh.dispatchEvent(new win.Event('change', { bubbles: true }));
      });
    }
    const soDoc = coMuot.docCoMuot('retouch.matNa');
    bao('CM-08', !!thanh && soDoc === 24,
      `thanh «Stroke smoothing» ${thanh ? 'có' : 'KHÔNG CÓ'} trên thanh cọ Retouch; kéo tới 24 ⇒ số cọ mặt nạ đọc được: ${soDoc}`);
    await datMuot(0);
  } else {
    bao('CM-08', false, '`lib/coMuot.ts` chưa có');
  }

  await act(async () => { root.unmount(); });
  console.log(`\n══ ${loi.length === 0 ? 'XANH — cọ mượt kiểu dây kéo, mặc định trùng bit bản cũ, chuột phải + [ ] đổi cỡ/độ mềm' : `ĐỎ (${loi.length})`} ══`);
  for (const e of loi) console.log(`   · ${e}`);
  if (loi.length > 0) process.exitCode = 1;
}
