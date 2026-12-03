/**
 * GATE «MẶT NẠ LỚP + HIỆU ỨNG THEO HÌNH» — HM-RT-29, phần LOGIC (không cần pixel).
 *
 *   node scripts/retouch/run-vite.mjs scripts/design/check-lop-mat-na.ts   (npm run check:design:mask)
 *
 * Phần PIXEL (màn hình = file, vành đúng N px theo mọi hướng, mặt nạ ẩn/đảo/tắt, bóng cắt theo mặt nạ,
 * nền clipping có mặt nạ, thời gian dựng) ở Chrome thật: `npm run check:design:mask:that`.
 *
 * SÁU KHỐI:
 *   A · IDENTITY — mọi layer dựng sẵn KHÔNG đi đường mới (`coLopPro` false); khoá mới ở trạng thái tắt
 *       cũng không; `leBongQuang` trùng công thức CŨ (bản sao nguyên văn trước HM-RT-29) trên 2 000 bộ fx
 *       ngẫu nhiên không có viền theo hình. ĐỐI CHỨNG ĐỎ: bật viền theo hình thì hai công thức PHẢI khác.
 *   B · KHOẢNG CÁCH EUCLID — `khoangCach2` trùng từng số với phép vét cạn trên 60 lưới ngẫu nhiên;
 *       vành theo hình trên đĩa: dày đúng w theo trục lẫn đường chéo. ĐỐI CHỨNG ĐỎ: bản dãn VUÔNG
 *       (Chebyshev) cùng máy đo ra chéo ≈ w√2.
 *   C · ĐỔI HỆ NÉT — khung → hộp layer (tâm, xoay, bán kính), bỏ trường họ cọ; đảo mặt nạ lật mode nét.
 *   D · STYLE — chép/dán mang bốn hiệu ứng mới (trừ lớp vẽ), style đời trước dán lên thì gỡ; preset
 *       thiếu field được điền mặc định; mặt nạ KHÔNG đi theo style.
 *   E · LỊCH SỬ — đổi mặt nạ ra nhãn «Mặt nạ lớp» (mã `matna`), không lẫn vào «Sửa lớp».
 *   F · STORE — `themNetMatNa` (một nét, lật khi đảo, không mặt nạ ⇒ không làm gì), `select` layer khác
 *       cất cọ mặt nạ.
 */
import { moMoiTruong } from '../cut/dom-that';

moMoiTruong();

let passed = 0;
const failures: string[] = [];
const check = (ten: string, ok: boolean, chiTiet = ''): void => {
  if (ok) {
    passed += 1;
    console.log(`  ✓ ${ten}${chiTiet ? ` — ${chiTiet}` : ''}`);
  } else {
    failures.push(`${ten}${chiTiet ? ` — ${chiTiet}` : ''}`);
    console.log(`  ✗ ${ten}${chiTiet ? ` — ${chiTiet}` : ''}`);
  }
};

/** Hạt cố định — gate phải cho cùng kết quả mọi lần. */
function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export async function main(): Promise<void> {
  const D = await import('../../src/lib/design');
  const P = await import('../../src/lib/designLopPro');
  const { leBongQuang } = await import('../../src/components/design/hieuUng');
  const { phanLoaiBuoc, nhanBuoc, nhanBuocDesign } = await import('../../src/lib/designLichSu');
  const { useDesignStore } = await import('../../src/store/useDesignStore');

  /* ── A · IDENTITY ─────────────────────────────────────────────────────────────────────────── */
  console.log('A · IDENTITY');
  const moiLoai: import('../../src/lib/design').DesignLayer[] = [
    D.makeText('Chữ'),
    D.makeShape('rectangle'),
    D.makeEmoji('🌸'),
    D.makeImage('data:image/png;base64,AA', 1.5),
    D.makeLogo('data:image/png;base64,AA', 1, 1000, 1000),
    D.makePaint('Vẽ'),
  ];
  check('A1 mọi layer dựng sẵn không đi đường mới (coLopPro false)', moiLoai.every((l) => !P.coLopPro(l)));
  check(
    'A2 layer dựng sẵn KHÔNG mang khoá mới nào (fx/mask y hệt trước)',
    moiLoai.every((l) => l.mask === undefined && ['alphaStroke', 'innerShadow', 'overlay', 'bevel'].every((k) => !(k in l.fx))),
  );
  const tat = { ...D.makeShape('rectangle') };
  tat.fx = { ...tat.fx, alphaStroke: P.makeAlphaStroke(), innerShadow: P.makeInnerShadow(), overlay: P.makeColorOverlay(), bevel: P.makeBevel() };
  tat.mask = { ...P.makeMask('an'), on: false };
  check('A3 bốn hiệu ứng TẮT + mặt nạ TẮT ⇒ không đi đường mới', !P.coLopPro(tat));
  for (const [ten, fx] of [
    ['viền theo hình', { alphaStroke: P.makeAlphaStroke({ on: true }) }],
    ['bóng trong', { innerShadow: P.makeInnerShadow({ on: true }) }],
    ['phủ màu', { overlay: P.makeColorOverlay({ on: true }) }],
    ['vát nổi', { bevel: P.makeBevel({ on: true }) }],
  ] as const) {
    const l = D.makeShape('rectangle');
    l.fx = { ...l.fx, ...fx };
    check(`A4 bật ${ten} ⇒ đi đường mới`, P.coLopPro(l));
  }
  {
    const l = { ...D.makeShape('rectangle'), mask: P.makeMask('hien') };
    check('A5 mặt nạ bật ⇒ đi đường mới', P.coLopPro(l));
    const ve = { ...D.makePaint('Vẽ'), mask: P.makeMask('hien') };
    check('A6 lớp VẼ bật mặt nạ ⇒ đi đường mới', P.coLopPro(ve));
    const veFx = D.makePaint('Vẽ');
    veFx.fx = { ...veFx.fx, alphaStroke: P.makeAlphaStroke({ on: true }) };
    check('A6b lớp VẼ bật viền theo hình ⇒ đi đường mới', P.coLopPro(veFx));
    const wm = { ...D.makeLogo('x', 1, 100, 100), watermark: true, mask: P.makeMask('hien') } as import('../../src/lib/design').DesignLayer;
    check('A7 watermark lưới không nhận đường mới', !P.coLopPro(wm));
  }
  // leBongQuang: bản sao NGUYÊN VĂN công thức trước HM-RT-29.
  const leCu = (fx: import('../../src/lib/design').LayerEffects, k: number): number => {
    let m = 0;
    const g = D.glowOf(fx);
    if (g.on) m = Math.max(m, g.blur * k * 1.5 + 2);
    const sh = fx.shadow;
    if (sh.on) m = Math.max(m, sh.blur * k * 1.5 + Math.max(Math.abs(sh.dx), Math.abs(sh.dy)) * k + 2);
    return Math.ceil(m);
  };
  {
    const r = rng(29);
    let lech = 0;
    let lechDo = 0;
    for (let i = 0; i < 2000; i += 1) {
      const fx = D.makeEffects({
        shadow: { on: r() < 0.5, dx: Math.round(r() * 80 - 40), dy: Math.round(r() * 80 - 40), blur: Math.round(r() * 50) },
        glow: { on: r() < 0.5, blur: Math.round(r() * 50) },
      });
      // Nửa số ca: có khoá viền theo hình nhưng TẮT / dày 0 / trong — vẫn phải trùng công thức cũ.
      if (i % 2) fx.alphaStroke = P.makeAlphaStroke({ on: r() < 0.3, width: r() < 0.5 ? 0 : 10, pos: 'inside' });
      const k = [1, 0.5, 2.37][i % 3];
      if (leBongQuang(fx, k) !== leCu(fx, k)) lech += 1;
      const fxDo = { ...fx, alphaStroke: P.makeAlphaStroke({ on: true, width: 6 }) };
      if (leBongQuang(fxDo, k) === leCu(fxDo, k)) lechDo += 1;
    }
    check('A8 leBongQuang ≡ công thức cũ trên 2 000 bộ fx không có viền ngoài', lech === 0, `lệch ${lech}`);
    check('A8b ĐỐI CHỨNG ĐỎ: bật viền theo hình ngoài 6 px thì lề PHẢI nới', lechDo === 0, `không nới ${lechDo}`);
  }
  check('A9 vienNgoaiPx: ngoài = w·k, giữa = w/2·k, trong = 0', P.vienNgoaiPx({ ...D.makeEffects(), alphaStroke: P.makeAlphaStroke({ on: true, width: 10 }) }, 2) === 20
    && P.vienNgoaiPx({ ...D.makeEffects(), alphaStroke: P.makeAlphaStroke({ on: true, width: 10, pos: 'center' }) }, 1) === 5
    && P.vienNgoaiPx({ ...D.makeEffects(), alphaStroke: P.makeAlphaStroke({ on: true, width: 10, pos: 'inside' }) }, 1) === 0);

  /* ── B · KHOẢNG CÁCH EUCLID ──────────────────────────────────────────────────────────────── */
  console.log('B · KHOẢNG CÁCH EUCLID');
  {
    const r = rng(7);
    let sai = 0;
    for (let lan = 0; lan < 60; lan += 1) {
      const W = 3 + Math.floor(r() * 30);
      const H = 3 + Math.floor(r() * 30);
      const mat = r() * 0.3;
      const hat = Array.from({ length: W * H }, () => r() < mat);
      const d2 = P.khoangCach2(W, H, (i) => hat[i]);
      for (let i = 0; i < W * H; i += 1) {
        let best = Infinity;
        const x = i % W;
        const y = Math.floor(i / W);
        for (let j = 0; j < W * H; j += 1) if (hat[j]) best = Math.min(best, (j % W - x) ** 2 + (Math.floor(j / W) - y) ** 2);
        if (best === Infinity ? d2[i] < 1e19 : d2[i] !== best) sai += 1;
      }
    }
    check('B1 khoangCach2 ≡ vét cạn trên 60 lưới ngẫu nhiên', sai === 0, `sai ${sai} ô`);
  }
  {
    // Đĩa bán kính 40 giữa lưới 160×160, vành NGOÀI 10 px: đo bề dày theo trục và chéo.
    const W = 160;
    const R = 40;
    const a = new Uint8ClampedArray(W * W * 4);
    for (let y = 0; y < W; y += 1) for (let x = 0; x < W; x += 1) {
      const d = Math.hypot(x + 0.5 - W / 2, y + 0.5 - W / 2);
      a[(y * W + x) * 4 + 3] = Math.round(Math.min(1, Math.max(0, R + 0.5 - d)) * 255);
    }
    const { ngoai } = P.vanhTheoHinh(a, W, W, 10, 0);
    // Bề dày = số px liên tiếp có phủ ≥ 0,5 đi từ mép hình ra, dọc tia (tâm px).
    const beDay = (dx: number, dy: number, phu: Float32Array | Uint8ClampedArray, laAlpha: boolean): number => {
      const n = Math.hypot(dx, dy);
      let cuoi = 0;
      for (let t = R; t < R + 30; t += 0.05) {
        const x = Math.floor(W / 2 + (dx / n) * t);
        const y = Math.floor(W / 2 + (dy / n) * t);
        const v = laAlpha ? phu[(y * W + x) * 4 + 3] / 255 : phu[y * W + x];
        if (v >= 0.5) cuoi = t;
      }
      return cuoi - R;
    };
    const truc = beDay(1, 0, ngoai!, false);
    const cheo = beDay(1, 1, ngoai!, false);
    check('B2 vành 10 px theo TRỤC ≈ 10 ±1', Math.abs(truc - 10) <= 1, truc.toFixed(2));
    check('B3 vành 10 px theo ĐƯỜNG CHÉO ≈ 10 ±1 (Euclid, không phải √2)', Math.abs(cheo - 10) <= 1, cheo.toFixed(2));
    // Đối chứng: dãn VUÔNG (Chebyshev) 10 px — chéo phải ra ≈ 14.
    const vuong = new Uint8ClampedArray(W * W * 4);
    for (let y = 0; y < W; y += 1) for (let x = 0; x < W; x += 1) {
      let m = 0;
      for (let dy = -10; dy <= 10; dy += 1) for (let dx = -10; dx <= 10; dx += 1) {
        const xx = x + dx;
        const yy = y + dy;
        if (xx >= 0 && yy >= 0 && xx < W && yy < W) m = Math.max(m, a[(yy * W + xx) * 4 + 3]);
      }
      vuong[(y * W + x) * 4 + 3] = m;
    }
    const cheoVuong = beDay(1, 1, vuong, true);
    check('B3b ĐỐI CHỨNG ĐỎ: dãn VUÔNG cùng máy đo ra chéo ≥ 13', cheoVuong >= 13, cheoVuong.toFixed(2));
    const { trong } = P.vanhTheoHinh(a, W, W, 0, 6);
    const tamTrong = trong![(W / 2) * W + W / 2];
    const mepTrong = trong![(W / 2) * W + (W / 2 + R - 3)];
    check('B4 vành TRONG 6 px: tâm đĩa 0, cách mép 3 px = 1', tamTrong === 0 && mepTrong === 1, `${tamTrong}/${mepTrong}`);
  }

  /* ── C · ĐỔI HỆ NÉT ─────────────────────────────────────────────────────────────────────── */
  console.log('C · ĐỔI HỆ NÉT');
  {
    const W = 1000;
    const H = 800;
    const net: import('../../src/lib/design').PaintStroke & Record<string, unknown> = {
      mode: 'erase', pts: [0.5, 0.5, 0.6, 0.5], r: 0.02, color: '#ff0000', opacity: 0.7, soft: 0.4, tip: 'round',
      kit: 'pencil', family: 'pencil', grain: 0.5, sw: [1, 1.2],
    };
    const hop = { cx: 500, cy: 400, w: 200, h: 100, rotation: 0 };
    const a = P.netKhungSangHop(net, W, H, hop);
    check('C1 tâm khung = tâm hộp ⇒ (0,5; 0,5)', a.pts[0] === 0.5 && a.pts[1] === 0.5);
    check('C2 dời 100 px phải = +0,5 bề rộng hộp', a.pts[2] === 1);
    check('C3 bán kính theo cạnh ngắn HỘP: 0,02·800/100 = 0,16', Math.abs(a.r - 0.16) < 1e-9, String(a.r));
    check('C4 bỏ trường họ cọ, giữ mode/độ đậm/độ mềm/đầu cọ', !('kit' in a) && !('grain' in a) && !('sw' in a) && a.mode === 'erase' && a.opacity === 0.7 && a.soft === 0.4 && a.tip === 'round');
    const quay = P.netKhungSangHop({ ...net, pts: [0.5, 0.5 + 50 / H] }, W, H, { ...hop, rotation: 90 });
    /* Layer xoay +90° (Fabric/canvas: chiều kim đồng hồ, y xuống) ⇒ trục x CỤC BỘ chỉ XUỐNG trên màn hình.
       Điểm 50 px dưới tâm ⇒ x cục bộ +50 ⇒ u = 0,5 + 50/200 = 0,75. (Bản đầu của phép này tự viết sai
       chiều — ghi lại để người sau khỏi «sửa» hàm cho khớp một kỳ vọng sai.) */
    check('C5 xoay 90°: 50 px dưới tâm ⇒ x cục bộ +50 (u = 0,75)', Math.abs(quay.pts[0] - 0.75) < 1e-4 && Math.abs(quay.pts[1] - 0.5) < 1e-4, `${quay.pts[0]},${quay.pts[1]}`);
    const m = P.makeMask('hien');
    check('C6 mặt nạ thường: nét giữ mode', P.nhapNetMatNa(a, m).mode === 'erase');
    check('C7 mặt nạ ĐẢO: nét lật mode (tô ẩn trước đảo = hiện sau đảo)', P.nhapNetMatNa(a, { ...m, dao: true }).mode === 'paint');
  }

  /* ── D · STYLE ──────────────────────────────────────────────────────────────────────────── */
  console.log('D · STYLE');
  {
    const nguon = D.makeText('A');
    nguon.fx = { ...nguon.fx, alphaStroke: P.makeAlphaStroke({ on: true, width: 12 }), bevel: P.makeBevel({ on: true }) };
    nguon.mask = P.makeMask('an');
    const st = D.styleOf(nguon);
    check('D1 styleOf chép bốn hiệu ứng mới (bản sao, không alias)', st.fx.alphaStroke?.width === 12 && st.fx.alphaStroke !== nguon.fx.alphaStroke);
    const dich = D.applyStyle(D.makeShape('rectangle'), st);
    check('D2 dán lên hình: viền theo hình + vát nổi về theo', dich.fx.alphaStroke?.on === true && dich.fx.bevel?.on === true);
    check('D3 mặt nạ KHÔNG đi theo style', dich.mask === undefined);
    const ve = D.applyStyle(D.makePaint('V'), st);
    check('D4 lớp VẼ nhận bốn hiệu ứng theo hình khi dán style', ve.fx.alphaStroke?.on === true && ve.fx.bevel?.on === true);
    const wm = D.applyStyle({ ...D.makeLogo('x', 1, 100, 100), watermark: true }, st);
    check('D4b watermark lưới không nhận hiệu ứng mới', wm.fx.alphaStroke === undefined && wm.fx.bevel === undefined);
    const cu = D.styleOf(D.makeShape('rectangle'));
    const coFx = D.applyStyle(dich, cu);
    check('D5 dán style đời trước (không khoá mới) ⇒ gỡ hiệu ứng mới', coFx.fx.alphaStroke === undefined && coFx.fx.bevel === undefined);
    const hong = D.applyStyle(D.makeShape('rectangle'), { ...cu, fx: { ...cu.fx, alphaStroke: { on: true } as never } });
    check('D6 preset thiếu field ⇒ điền mặc định', hong.fx.alphaStroke?.width === 8 && hong.fx.alphaStroke?.pos === 'outside');
  }

  /* ── E · LỊCH SỬ ────────────────────────────────────────────────────────────────────────── */
  console.log('E · LỊCH SỬ');
  {
    const l = { ...D.makeImage('x', 1), id: 'L1', name: 'Cô dâu' };
    const truoc = { layers: [l] };
    const sau1 = { layers: [{ ...l, mask: P.makeMask('hien') }] };
    const sau2 = { layers: [{ ...l, mask: { ...P.makeMask('hien'), net: [{ mode: 'erase' as const, pts: [0, 0, 1, 1], r: 0.1, color: '#fff', opacity: 1, soft: 0, tip: 'round' as const }] } }] };
    const k1 = phanLoaiBuoc(truoc, sau1);
    const k2 = phanLoaiBuoc(sau1, sau2);
    check('E1 thêm mặt nạ ⇒ mã matna', k1.ma === 'matna', k1.ma);
    check('E2 một nét mặt nạ ⇒ mã matna', k2.ma === 'matna', k2.ma);
    const t = (s: string, v?: Record<string, string | number>) => (v ? s.replace(/\{(\w+)\}/g, (_, k) => String(v[k])) : s);
    const nhan = nhanBuocDesign(t, nhanBuoc(k2.ma, k2.n, k2.ten));
    check('E3 nhãn «Layer mask «Cô dâu»»', nhan === 'Layer mask «Cô dâu»', String(nhan));
    const k3 = phanLoaiBuoc(truoc, { layers: [{ ...l, fx: { ...l.fx, alphaStroke: P.makeAlphaStroke({ on: true }) } }] });
    check('E4 bật viền theo hình ⇒ mã hieuung (như mọi hiệu ứng lớp)', k3.ma === 'hieuung', k3.ma);
  }

  /* ── F · STORE ──────────────────────────────────────────────────────────────────────────── */
  console.log('F · STORE');
  {
    const st = useDesignStore.getState();
    const anh = { ...D.makeImage('x', 1), id: 'A1', mask: P.makeMask('hien') };
    const chu = { ...D.makeText('T'), id: 'T1' };
    st.setDoc('p1', { layers: [anh, chu] });
    const net = { mode: 'erase' as const, pts: [0.1, 0.1, 0.9, 0.9], r: 0.05, color: '#fff', opacity: 1, soft: 0.3, tip: 'round' as const };
    st.themNetMatNa('p1', 'A1', net);
    const d1 = useDesignStore.getState().docs.p1;
    const a1 = d1.layers.find((l) => l.id === 'A1')!;
    check('F1 themNetMatNa thêm đúng MỘT nét', a1.mask?.net.length === 1 && a1.mask.net[0].mode === 'erase');
    st.updateLayer('p1', 'A1', { mask: { ...a1.mask!, dao: true } });
    st.themNetMatNa('p1', 'A1', net);
    const a2 = useDesignStore.getState().docs.p1.layers.find((l) => l.id === 'A1')!;
    check('F2 mặt nạ đảo ⇒ nét «ẩn» lưu thành paint', a2.mask?.net[1].mode === 'paint');
    const truoc = useDesignStore.getState().docs.p1;
    st.themNetMatNa('p1', 'T1', net);
    check('F3 layer không có mặt nạ ⇒ không làm gì (cùng tham chiếu doc)', useDesignStore.getState().docs.p1 === truoc);
    st.themNetMatNa('p1', 'A1', { ...net, pts: [] });
    check('F4 nét rỗng ⇒ không chốt (một điểm = một chấm cọ vẫn chốt, như addStroke)', useDesignStore.getState().docs.p1 === truoc);
    st.select('A1');
    st.setMatNaVe({ id: 'A1', an: true });
    st.select('A1');
    check('F5 chọn lại CHÍNH layer ⇒ vẫn cầm cọ mặt nạ', useDesignStore.getState().matNaVe?.id === 'A1');
    st.select('T1');
    check('F6 chọn layer khác ⇒ cất cọ mặt nạ', useDesignStore.getState().matNaVe === null);
    const { taoMatNaTuChon, dungAnhMatNaTuLop } = await import('../../src/components/design/matNaTuChon');
    const truoc7 = useDesignStore.getState().docs.p1;
    const ok1 = await taoMatNaTuChon('p1', chu);
    check('F7 «từ các lớp đang chọn» khi chỉ chọn MỘT lớp ⇒ false, doc nguyên', ok1 === false && useDesignStore.getState().docs.p1 === truoc7);
    st.select('T1');
    st.toggleSelect('A1');
    const ok2 = await taoMatNaTuChon('p1', chu);
    check('F8 khung chưa gắn (không bản đồ đối tượng) ⇒ false, doc nguyên', ok2 === false && dungAnhMatNaTuLop('T1', ['A1']) === null && useDesignStore.getState().docs.p1 === truoc7);
    st.setBrush({ on: true });
    st.setMatNaVe({ id: 'A1', an: true });
    const sauMatNa = useDesignStore.getState();
    st.setBrush({ on: true });
    const sauCoVe = useDesignStore.getState();
    check(
      'F9 khoá chéo cọ vẽ nét ↔ cọ mặt nạ (bật một bên tự cất bên kia)',
      sauMatNa.matNaVe?.id === 'A1' && sauMatNa.brush.on === false && sauCoVe.brush.on === true && sauCoVe.matNaVe === null,
    );
  }

  console.log(`\n${passed} phép đạt, ${failures.length} hỏng.`);
  if (failures.length) {
    console.log('HỎNG:');
    for (const f of failures) console.log(`  - ${f}`);
    process.exitCode = 1;
  }
}

