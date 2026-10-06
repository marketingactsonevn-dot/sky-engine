/**
 * GATE «BIẾN ĐỔI · LƯỚI · CANH THEO VÙNG CHỌN» — BIEN-DOI (24/09/2026), phần LOGIC (không cần pixel).
 *
 *   node scripts/retouch/run-vite.mjs scripts/design/check-bien-doi.ts   (npm run check:design:biendoi)
 *
 * Phần PIXEL (khung xem = file cho nghiêng/phối cảnh trên năm lớp Fabric, góc phối cảnh rơi đúng chỗ,
 * IDENTITY khi tắt, thời gian dựng) ở Chrome thật: `npm run check:design:biendoi:that`.
 *
 * SÁU KHỐI:
 *   A · IDENTITY — layer dựng sẵn không nghiêng, không phối cảnh; phối cảnh bốn góc 0 / số hỏng / tứ giác
 *       xoắn ⇒ «không tác dụng» (bộ vẽ đi đường cũ).
 *   B · PHÉP CHIẾU — bốn góc hộp tới ĐÚNG bốn góc tứ giác (200 tứ giác ngẫu nhiên), nghịch đảo ∘ tới = đồng
 *       nhất, giữ thẳng hàng; lồi/xoắn; `datGoc` từ chối cú kéo làm xoắn; lề cache đủ chứa tứ giác.
 *       ĐỐI CHỨNG ĐỎ: ánh xạ AFFINE ba góc (cách «nhanh» thay phép chiếu) lệch góc thứ tư > 1 px.
 *   C · NGHIÊNG — kẹp ±60°; kéo mép: mép ĐỐI DIỆN đứng yên (mặc định), tâm đứng yên (Alt); đổi hệ khung ↔
 *       cục bộ khứ hồi (xoay + nghiêng + phối cảnh); nét mặt nạ vẽ trên hình nghiêng về đúng điểm hộp.
 *       ĐỐI CHỨNG ĐỎ: bỏ phần dời tâm ⇒ mép đối diện trượt.
 *   D · LƯỚI + HÍT — vạch lưới; mặc định ⇒ đích hít `undefined` (đúng lời gọi cũ) và `solveSnap` trùng từng
 *       số trên 2 000 hộp ngẫu nhiên; lưới hiện ⇒ hít vào vạch lưới; lưới ẩn ⇒ không; tắt khung ⇒ không hít
 *       tâm khung; hoà ⇒ khung thắng lưới.
 *   E · CANH + CHIA ĐỀU — `canhHop('vungchon')` trùng công thức CŨ (bản sao nguyên văn 05/09) trên 1 000 bộ;
 *       «khung ảnh» canh TỪNG lớp vào khung; chia đều khoảng trống: khe bằng nhau, hai hộp ngoài đứng yên.
 *       ĐỐI CHỨNG ĐỎ: chia đều TÂM (nút cũ) trên hộp khác cỡ ⇒ khe KHÔNG bằng nhau.
 *   F · STORE + LỊCH SỬ + STYLE — khoá vị trí chặn nghiêng/phối cảnh; chế độ biến đổi thoát khi chọn lớp
 *       khác/bật cắt; nhãn bước «Nghiêng»/«Phối cảnh»; style KHÔNG mang biến đổi; distribute mặc định =
 *       chia tâm như cũ, «khoảng» chia khe + lớp bị cắt đi theo nền.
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

function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const f = (v: number, n = 3): string => v.toFixed(n);

export async function main(): Promise<void> {
  const D = await import('../../src/lib/design');
  const B = await import('../../src/lib/designBienDoi');
  const S = await import('../../src/lib/designSnap');
  const P = await import('../../src/lib/designLopPro');
  const { phanLoaiBuoc, nhanBuoc, nhanBuocDesign } = await import('../../src/lib/designLichSu');
  const { useDesignStore } = await import('../../src/store/useDesignStore');
  const r = rng(24092026);

  /* ── A · IDENTITY ───────────────────────────────────────────────────────────────────────────── */
  console.log('A · IDENTITY');
  const moiLoai: import('../../src/lib/design').DesignLayer[] = [
    D.makeText('Chữ'),
    D.makeShape('rectangle'),
    D.makeEmoji('🌸'),
    D.makeImage('data:image/png;base64,AA', 1.5),
    D.makeLogo('data:image/png;base64,AA', 1, 1000, 1000),
    D.makePaint('Vẽ'),
  ];
  check('A1 layer dựng sẵn không mang field biến đổi nào', moiLoai.every((l) => !('skewX' in l) && !('skewY' in l) && !('phoiCanh' in l)));
  check(
    'A2 layer dựng sẵn: nghiêng (0,0), không phối cảnh, coBienDoi false',
    moiLoai.every((l) => B.nghiengOf(l).x === 0 && B.nghiengOf(l).y === 0 && B.phoiCanhTacDung(l) === null && !B.coBienDoi(l)),
  );
  const hinh = D.makeShape('rectangle');
  check('A3 phối cảnh bốn góc 0 ⇒ không tác dụng', B.phoiCanhTacDung({ ...hinh, phoiCanh: B.PHOI_CANH_0 }) === null);
  const hong = { ...B.PHOI_CANH_0, tl: { x: Number.NaN, y: 0 } };
  check('A4 phối cảnh có NaN ⇒ không tác dụng (dữ liệu ngoài không làm sập bộ vẽ)', B.phoiCanhTacDung({ ...hinh, phoiCanh: hong }) === null);
  const xoan = { ...B.PHOI_CANH_0, tl: { x: 1.2, y: 0 } }; // góc trên-trái kéo qua góc trên-phải ⇒ xoắn
  check('A5 tứ giác xoắn ⇒ không tác dụng', B.phoiCanhTacDung({ ...hinh, phoiCanh: xoan }) === null);
  const vuot = { ...B.PHOI_CANH_0, br: { x: 2, y: 2 } };
  check('A6 góc vượt trần ×1,5 cạnh ⇒ không tác dụng', B.phoiCanhTacDung({ ...hinh, phoiCanh: vuot }) === null);
  const wm = { ...D.makeLogo('x', 1, 100, 100), watermark: true, skewX: 20, phoiCanh: { ...B.PHOI_CANH_0, tl: { x: 0.1, y: 0 } } };
  check('A7 lưới watermark + lớp vẽ không nhận biến đổi', !B.coBienDoi(wm as never) && !B.coBienDoi({ ...D.makePaint('v'), skewX: 30 } as never));

  /* ── B · PHÉP CHIẾU ─────────────────────────────────────────────────────────────────────────── */
  console.log('B · PHÉP CHIẾU');
  {
    let tuGiac = 0;
    let saiGoc = 0;
    let saiNghich = 0;
    let saiThang = 0;
    let saiAffine = 0;
    while (tuGiac < 200) {
      const pc: import('../../src/lib/designBienDoi').PhoiCanh = {
        tl: { x: (r() - 0.5) * 0.8, y: (r() - 0.5) * 0.8 },
        tr: { x: (r() - 0.5) * 0.8, y: (r() - 0.5) * 0.8 },
        br: { x: (r() - 0.5) * 0.8, y: (r() - 0.5) * 0.8 },
        bl: { x: (r() - 0.5) * 0.8, y: (r() - 0.5) * 0.8 },
      };
      const w = 40 + r() * 400;
      const h = 40 + r() * 400;
      if (!B.laLoi(B.gocPhoiCanh(pc, w, h))) continue;
      tuGiac += 1;
      const m = B.maTranPhoiCanh(pc, w, h);
      const inv = B.nghichDao(m)!;
      const dich = B.gocPhoiCanh(pc, w, h);
      B.gocHop(w, h).forEach((g, i) => {
        const q = B.apMaTran(m, g.x, g.y);
        saiGoc = Math.max(saiGoc, Math.hypot(q.x - dich[i].x, q.y - dich[i].y));
      });
      for (let k = 0; k < 10; k++) {
        const x = (r() - 0.5) * w;
        const y = (r() - 0.5) * h;
        const q = B.apMaTran(m, x, y);
        const p = B.apMaTran(inv, q.x, q.y);
        saiNghich = Math.max(saiNghich, Math.hypot(p.x - x, p.y - y));
        // Thẳng hàng: ba điểm trên một đường thẳng nguồn → ba điểm thẳng hàng đích (diện tích tam giác ≈ 0).
        const a = B.apMaTran(m, x, -h / 2);
        const b = B.apMaTran(m, x, 0);
        const c = B.apMaTran(m, x, h / 2);
        const dt = Math.abs((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)) / Math.max(1, Math.hypot(c.x - a.x, c.y - a.y));
        saiThang = Math.max(saiThang, dt);
      }
      // ĐỐI CHỨNG ĐỎ: affine qua ba góc (tl, tr, bl) — góc br lệch bao nhiêu.
      const g = B.gocHop(w, h);
      const ax = (dich[1].x - dich[0].x) / w;
      const ay = (dich[1].y - dich[0].y) / w;
      const bx = (dich[3].x - dich[0].x) / h;
      const by = (dich[3].y - dich[0].y) / h;
      const brx = dich[0].x + ax * (g[2].x - g[0].x) + bx * (g[2].y - g[0].y);
      const bry = dich[0].y + ay * (g[2].x - g[0].x) + by * (g[2].y - g[0].y);
      saiAffine = Math.max(saiAffine, Math.hypot(brx - dich[2].x, bry - dich[2].y));
    }
    check('B1 bốn góc hộp tới ĐÚNG bốn góc tứ giác (200 tứ giác lồi ngẫu nhiên)', saiGoc < 1e-6, `sai max ${saiGoc.toExponential(1)} px`);
    check('B2 nghịch đảo ∘ tới = đồng nhất (2 000 điểm)', saiNghich < 1e-6, `sai max ${saiNghich.toExponential(1)} px`);
    check('B3 giữ thẳng hàng (phép chiếu biến đường thẳng thành đường thẳng)', saiThang < 1e-6, `lệch max ${saiThang.toExponential(1)} px`);
    check('B3b ĐỐI CHỨNG ĐỎ: affine ba góc thay phép chiếu ⇒ góc thứ tư lệch > 1 px', saiAffine > 1, `lệch max ${f(saiAffine, 1)} px`);
    const m0 = B.maTranPhoiCanh(B.PHOI_CANH_0, 300, 200);
    const q0 = B.apMaTran(m0, 37, -41);
    check('B4 phối cảnh 0 ⇒ ma trận đồng nhất', Math.abs(q0.x - 37) < 1e-9 && Math.abs(q0.y + 41) < 1e-9 && Math.abs(q0.w - 1) < 1e-9);
    const guong = B.gocHop(100, 60).map((p) => ({ x: -p.x, y: p.y }));
    const noThat = [{ x: 0, y: 0 }, { x: 10, y: 10 }, { x: 10, y: 0 }, { x: 0, y: 10 }];
    check('B5 lồi: hình lật gương vẫn lồi, hình nơ (xoắn) thì không', B.laLoi(guong) && !B.laLoi(noThat));
    const ok = B.datGoc(null, 'br', { x: 70, y: 45 }, 100, 60);
    check('B6 datGoc dời góc br ⇒ độ dời theo tỉ lệ hộp', !!ok && Math.abs(ok.br.x - 0.2) < 1e-6 && Math.abs(ok.br.y - 0.25) < 1e-6, ok ? `${ok.br.x}, ${ok.br.y}` : 'null');
    check('B7 datGoc kéo tl qua mép phải (xoắn) ⇒ null', B.datGoc(null, 'tl', { x: 80, y: -30 }, 100, 60) === null);
    check('B8 datGoc vượt trần ⇒ null', B.datGoc(null, 'tl', { x: -500, y: -30 }, 100, 60) === null);
    const keo = { ...B.PHOI_CANH_0, tl: { x: -0.3, y: -0.2 } };
    const le = B.lePhoiCanh(keo, 200, 100, 10);
    // Lề nội dung ở góc bị kéo cũng bị phép chiếu kéo giãn ⇒ nới > 60 px (chỉ riêng độ dời góc).
    check('B9 góc kéo ra ngoài −0,3·w ⇒ lề thêm ≥ 60 px (độ dời) và ≤ 2× (không phình vô cớ)', le >= 60 && le <= 120, `${le} px`);
    // Chứa trọn: lấy mẫu dày CẠNH của «hộp + lề» sau phép chiếu (không chỉ bốn góc) trên 200 tứ giác.
    let tran = 0;
    let soTuGiac = 0;
    while (soTuGiac < 200) {
      const pc = {
        tl: { x: (r() - 0.5) * 0.8, y: (r() - 0.5) * 0.8 },
        tr: { x: (r() - 0.5) * 0.8, y: (r() - 0.5) * 0.8 },
        br: { x: (r() - 0.5) * 0.8, y: (r() - 0.5) * 0.8 },
        bl: { x: (r() - 0.5) * 0.8, y: (r() - 0.5) * 0.8 },
      };
      if (!B.laLoi(B.gocPhoiCanh(pc, 1, 1))) continue;
      soTuGiac += 1;
      const w = 50 + r() * 300;
      const h = 50 + r() * 300;
      const leND = r() * 30;
      const m = B.maTranPhoiCanh(pc, w, h);
      if (!B.khungBao(m, w, h, leND)) continue;
      const them = B.lePhoiCanh(pc, w, h, leND);
      const X = w / 2 + leND + them;
      const Y = h / 2 + leND + them;
      const g = B.gocHop(w + 2 * leND, h + 2 * leND);
      for (let i = 0; i < 4; i++) {
        const a = g[i];
        const b = g[(i + 1) % 4];
        for (let k = 0; k <= 50; k++) {
          const q = B.apMaTran(m, a.x + ((b.x - a.x) * k) / 50, a.y + ((b.y - a.y) * k) / 50);
          tran = Math.max(tran, Math.abs(q.x) - X, Math.abs(q.y) - Y);
        }
      }
    }
    check('B10 lề cache chứa TRỌN hình «hộp + lề» sau phép chiếu (200 tứ giác, 51 mẫu/cạnh)', tran <= 1e-6, `thò max ${f(tran, 2)} px`);
    const vao = { ...B.PHOI_CANH_0, tl: { x: 0.2, y: 0.1 } };
    check('B11 góc kéo VÀO trong ⇒ lề thêm nhỏ hơn lề nội dung (không phí cache)', B.lePhoiCanh(vao, 200, 100, 10) <= 10, `${B.lePhoiCanh(vao, 200, 100, 10)} px`);
  }

  /* ── C · NGHIÊNG ────────────────────────────────────────────────────────────────────────────── */
  console.log('C · NGHIÊNG');
  {
    check('C1 kẹp ±60°, NaN ⇒ 0', B.nghiengOf({ ...hinh, skewX: 89, skewY: -200 }).x === 60 && B.nghiengOf({ ...hinh, skewX: 89, skewY: -200 }).y === -60 && B.nghiengOf({ ...hinh, skewX: Number.NaN }).x === 0);
    // Điểm giữa mép trên sau R·Kx·Ky nằm ở (−h/2·tanX, −h/2) (trong hệ đã xoay) — cơ sở của tay kéo mép.
    let saiMep = 0;
    let saiNeo = 0;
    let saiTam = 0;
    let troiDoiChung = 0;
    let saiDinh = 0;
    for (let i = 0; i < 500; i++) {
      const w = 30 + r() * 300;
      const h = 30 + r() * 300;
      const rot = (r() - 0.5) * 360;
      const s0 = { x: (r() - 0.5) * 80, y: (r() - 0.5) * 80 };
      const [, , c, d] = B.maTranXoayNghieng(rot, s0.x, s0.y);
      const tx = Math.tan((s0.x * Math.PI) / 180);
      const cosR = Math.cos((rot * Math.PI) / 180);
      const sinR = Math.sin((rot * Math.PI) / 180);
      const mepTren = { x: c * (-h / 2), y: d * (-h / 2) };
      const mong = { x: cosR * (-h / 2 * tx) - sinR * (-h / 2), y: sinR * (-h / 2 * tx) + cosR * (-h / 2) };
      saiMep = Math.max(saiMep, Math.hypot(mepTren.x - mong.x, mepTren.y - mong.y));
      // Nửa số ca có PHỐI CẢNH kèm theo: tay kéo/điểm neo là điểm giữa mép ĐÃ phối cảnh.
      const pc = i % 2 ? { tl: { x: 0.1 * r(), y: 0.1 * r() }, tr: { x: -0.1 * r(), y: -0.2 * r() }, br: { x: -0.1 * r(), y: 0.2 * r() }, bl: { x: 0.05 * r(), y: 0 } } : null;
      for (const mep of ['t', 'b', 'l', 'r'] as const) {
        const dd = (r() - 0.5) * 80;
        const cx = 500;
        const cy = 400;
        const hop0 = { cx, cy, w, h, rotation: rot, skewX: s0.x, skewY: s0.y };
        // Điểm giữa mép ĐỐI DIỆN (cục bộ, đã phối cảnh) trước khi kéo.
        const doi = B.diemGiuaMep(mep === 't' ? 'b' : mep === 'b' ? 't' : mep === 'l' ? 'r' : 'l', w, h, pc);
        const truoc = B.cucBoSangKhung(hop0, doi.x, doi.y);
        const kq = B.nghiengKeoMep(mep, s0, w, h, dd, false, pc);
        const nx = cx + kq.doiTam.x * cosR - kq.doiTam.y * sinR;
        const ny = cy + kq.doiTam.x * sinR + kq.doiTam.y * cosR;
        const sau = B.cucBoSangKhung({ ...hop0, cx: nx, cy: ny, skewX: kq.skewX, skewY: kq.skewY }, doi.x, doi.y);
        saiNeo = Math.max(saiNeo, Math.hypot(sau.x - truoc.x, sau.y - truoc.y));
        const dx = B.nghiengKeoMep(mep, s0, w, h, dd, true, pc);
        saiTam = Math.max(saiTam, Math.hypot(dx.doiTam.x, dx.doiTam.y));
        // ĐỐI CHỨNG ĐỎ: bỏ phần dời tâm ⇒ mép đối diện trôi.
        const khongDoi = B.cucBoSangKhung({ ...hop0, skewX: kq.skewX, skewY: kq.skewY }, doi.x, doi.y);
        troiDoiChung = Math.max(troiDoiChung, Math.hypot(khongDoi.x - truoc.x, khongDoi.y - truoc.y));
        // Điểm KÉO đi đúng quãng `d` dọc mép (trong hệ đã xoay) — tay dính con trỏ, trừ khi chạm trần ±60°.
        const keo = B.diemGiuaMep(mep, w, h, pc);
        const k0 = B.cucBoSangKhung(hop0, keo.x, keo.y);
        const k1 = B.cucBoSangKhung({ ...hop0, cx: nx, cy: ny, skewX: kq.skewX, skewY: kq.skewY }, keo.x, keo.y);
        const di = mep === 't' || mep === 'b' ? (k1.x - k0.x) * cosR + (k1.y - k0.y) * sinR : -(k1.x - k0.x) * sinR + (k1.y - k0.y) * cosR;
        if (Math.abs(kq.skewX) < 59.9 && Math.abs(kq.skewY) < 59.9) saiDinh = Math.max(saiDinh, Math.abs(di - dd));
      }
    }
    check('C2 điểm giữa mép trên = (−h/2·tanX, −h/2) đã xoay (500 bộ góc)', saiMep < 1e-9, `sai ${saiMep.toExponential(1)}`);
    check('C3 kéo mép nghiêng: mép ĐỐI DIỆN đứng yên cả hai trục (2 000 cú kéo, nửa số có phối cảnh)', saiNeo < 1e-6, `lệch max ${saiNeo.toExponential(1)} px`);
    check('C3b tay nghiêng DÍNH con trỏ: điểm kéo đi đúng quãng d dọc mép', saiDinh < 1e-6, `sai max ${saiDinh.toExponential(1)} px`);
    check('C4 Alt (đối xứng) ⇒ tâm đứng yên', saiTam === 0);
    check('C4b ĐỐI CHỨNG ĐỎ: bỏ dời tâm ⇒ mép đối diện trôi', troiDoiChung > 5, `trôi max ${f(troiDoiChung, 1)} px`);
    // Khứ hồi khung ↔ cục bộ với xoay + nghiêng + phối cảnh.
    let saiKhuHoi = 0;
    for (let i = 0; i < 300; i++) {
      const w = 50 + r() * 300;
      const h = 50 + r() * 300;
      const pc = { tl: { x: 0.1 * r(), y: 0.1 * r() }, tr: { x: -0.1 * r(), y: 0.1 * r() }, br: { x: -0.1 * r(), y: -0.1 * r() }, bl: { x: 0.1 * r(), y: -0.1 * r() } };
      const hop = { cx: 400, cy: 300, w, h, rotation: (r() - 0.5) * 360, skewX: (r() - 0.5) * 60, skewY: (r() - 0.5) * 60, phoiCanh: pc };
      const x = (r() - 0.5) * w;
      const y = (r() - 0.5) * h;
      const q = B.apMaTran(B.maTranPhoiCanh(pc, w, h), x, y);
      const k = B.cucBoSangKhung(hop, q.x, q.y);
      const p = B.khungSangCucBo(hop, k.x, k.y)!;
      saiKhuHoi = Math.max(saiKhuHoi, Math.hypot(p.x - x, p.y - y));
    }
    check('C5 khung ↔ cục bộ khứ hồi (xoay + nghiêng + phối cảnh, 300 bộ)', saiKhuHoi < 1e-6, `sai ${saiKhuHoi.toExponential(1)} px`);
    // Nét mặt nạ vẽ trên hình nghiêng + phối cảnh về đúng điểm hộp.
    const W = 1000;
    const H = 800;
    const pc = { ...B.PHOI_CANH_0, tr: { x: 0.15, y: -0.1 } };
    const hop = { cx: 420, cy: 380, w: 300, h: 200, rotation: 25, skewX: 15, skewY: -8, phoiCanh: pc };
    const uv = [[0.2, 0.3], [0.8, 0.6], [0.5, 0.5]];
    const pts: number[] = [];
    for (const [u, v] of uv) {
      const q = B.apMaTran(B.maTranPhoiCanh(pc, 300, 200), (u - 0.5) * 300, (v - 0.5) * 200);
      const k = B.cucBoSangKhung(hop, q.x, q.y);
      pts.push(k.x / W, k.y / H);
    }
    const net = P.netKhungSangHop({ mode: 'erase', pts, r: 0.02, color: '#000', opacity: 1, soft: 0, tip: 'round' }, W, H, hop);
    let saiNet = 0;
    uv.forEach(([u, v], i) => (saiNet = Math.max(saiNet, Math.abs(net.pts[2 * i] - u), Math.abs(net.pts[2 * i + 1] - v))));
    check('C6 nét mặt nạ trên hình nghiêng + phối cảnh về đúng điểm hộp', saiNet < 1e-4, `sai ${saiNet.toExponential(1)}`);
    const netCu = P.netKhungSangHop({ mode: 'erase', pts, r: 0.02, color: '#000', opacity: 1, soft: 0, tip: 'round' }, W, H, { cx: 420, cy: 380, w: 300, h: 200, rotation: 25 });
    const netCu0 = P.netKhungSangHop({ mode: 'erase', pts, r: 0.02, color: '#000', opacity: 1, soft: 0, tip: 'round' }, W, H, { cx: 420, cy: 380, w: 300, h: 200, rotation: 25, skewX: 0, skewY: 0, phoiCanh: null });
    check('C7 không nghiêng/phối cảnh ⇒ đổi hệ nét trùng từng số đường cũ', JSON.stringify(netCu) === JSON.stringify(netCu0));
    check('C7b ĐỐI CHỨNG ĐỎ: bỏ qua nghiêng/phối cảnh ⇒ nét lệch khỏi điểm hộp', Math.abs(netCu.pts[0] - uv[0][0]) + Math.abs(netCu.pts[1] - uv[0][1]) > 0.02);
  }

  /* ── D · LƯỚI + HÍT ─────────────────────────────────────────────────────────────────────────── */
  console.log('D · LƯỚI + HÍT');
  {
    const b = B.buocLuoi(1200, 800, 8);
    const xs = B.duongLuoi(1200, b);
    check('D1 lưới 8 ô theo cạnh ngắn 800 ⇒ bước 100, 13 vạch dọc (0…1200)', b === 100 && xs.length === 13 && xs[12] === 1200);
    check('D2 cài đặt mặc định ⇒ đích hít undefined (đúng lời gọi cũ)', S.dichHitTheoLuoi(S.LUOI_MAC_DINH, 1200, 800) === undefined);
    check('D2b lưới ẩn dù bật «hít lưới» ⇒ vẫn undefined (lưới ẩn không hít)', S.dichHitTheoLuoi({ ...S.LUOI_MAC_DINH, hitLuoi: true, hien: false }, 1200, 800) === undefined);
    let khac = 0;
    for (let i = 0; i < 2000; i++) {
      const box = { cx: r() * 1200, cy: r() * 800, w: 20 + r() * 300, h: 20 + r() * 300 };
      const others = Array.from({ length: Math.floor(r() * 6) }, () => ({ cx: r() * 1200, cy: r() * 800, w: 20 + r() * 300, h: 20 + r() * 300 }));
      const a = S.solveSnap(box, others, 1200, 800);
      const c = S.solveSnap(box, others, 1200, 800, { khung: true, luoiX: [], luoiY: [] });
      if (JSON.stringify(a) !== JSON.stringify(c)) khac += 1;
    }
    check('D3 đích mặc định ≡ không đích — solveSnap trùng từng số (2 000 hộp ngẫu nhiên)', khac === 0, `${khac} khác`);
    const dich = S.dichHitTheoLuoi({ ...S.LUOI_MAC_DINH, hien: true }, 1200, 800)!;
    const hopGanLuoi = { cx: 303, cy: 437, w: 40, h: 40 }; // tâm cách vạch x=300 đúng 3 px, y=437 cách 400/500 xa
    const coLuoi = S.solveSnap(hopGanLuoi, [], 1200, 800, dich);
    const khongLuoi = S.solveSnap(hopGanLuoi, [], 1200, 800);
    check('D4 lưới hiện ⇒ hít vào vạch lưới gần nhất (dx −3, đường cờ `luoi`)', Math.abs(coLuoi.dx + 3) < 1e-9 && coLuoi.lines.some((l) => l.luoi && l.pos === 300), `dx ${f(coLuoi.dx)}`);
    check('D4b ĐỐI CHỨNG: không lưới ⇒ cùng hộp không hít', khongLuoi.dx === 0);
    const hopGanTam = { cx: 602, cy: 250, w: 40, h: 40 };
    const tatKhung = S.solveSnap(hopGanTam, [], 1200, 800, { khung: false });
    const batKhung = S.solveSnap(hopGanTam, [], 1200, 800);
    check('D5 tắt hít khung ⇒ không hít tâm khung; bật ⇒ hít (dx −2)', tatKhung.dx === 0 && Math.abs(batKhung.dx + 2) < 1e-9);
    const hoa = S.solveSnap({ cx: 601, cy: 250, w: 40, h: 40 }, [], 1200, 800, dich);
    const duongTam = hoa.lines.find((l) => l.axis === 'x' && l.pos === 600);
    check('D6 tâm khung trùng vạch lưới ⇒ khung THẮNG (đường mang cờ khung, không cờ lưới)', !!duongTam && duongTam.canvas && !duongTam.luoi);
  }

  /* ── E · CANH + CHIA ĐỀU ────────────────────────────────────────────────────────────────────── */
  console.log('E · CANH + CHIA ĐỀU');
  {
    type It = { id: string; cx: number; cy: number; w: number; h: number };
    /** Bản sao NGUYÊN VĂN phần toán của `alignSelected` trước BIEN-DOI (DesignPanel 05/09). */
    const canhCu = (items: It[], k: string, frameW: number, frameH: number): Map<string, { x: number; y: number }> => {
      const out = new Map<string, { x: number; y: number }>();
      const nhieu = items.length >= 2;
      const L = nhieu ? Math.min(...items.map((i) => i.cx - i.w / 2)) : 0;
      const R = nhieu ? Math.max(...items.map((i) => i.cx + i.w / 2)) : frameW;
      const T = nhieu ? Math.min(...items.map((i) => i.cy - i.h / 2)) : 0;
      const Bt = nhieu ? Math.max(...items.map((i) => i.cy + i.h / 2)) : frameH;
      for (const it of items) {
        let cx = it.cx;
        let cy = it.cy;
        if (k === 'left') cx = L + it.w / 2;
        if (k === 'hmid') cx = (L + R) / 2;
        if (k === 'right') cx = R - it.w / 2;
        if (k === 'top') cy = T + it.h / 2;
        if (k === 'vmid') cy = (T + Bt) / 2;
        if (k === 'bottom') cy = Bt - it.h / 2;
        const ddx = cx - it.cx;
        const ddy = cy - it.cy;
        if (ddx === 0 && ddy === 0) continue;
        out.set(it.id, { x: cx, y: cy });
      }
      return out;
    };
    const KIEU = ['left', 'hmid', 'right', 'top', 'vmid', 'bottom'] as const;
    let lech = 0;
    for (let i = 0; i < 1000; i++) {
      const n = 1 + Math.floor(r() * 5);
      const items: It[] = Array.from({ length: n }, (_, j) => ({ id: `L${j}`, cx: r() * 1000, cy: r() * 700, w: 10 + r() * 300, h: 10 + r() * 300 }));
      const k = KIEU[Math.floor(r() * 6)];
      const a = canhCu(items, k, 1000, 700);
      const c = B.canhHop(items, k, 'vungchon', 1000, 700);
      if (JSON.stringify([...a]) !== JSON.stringify([...c])) lech += 1;
    }
    check('E1 «Canh theo: Vùng chọn» ≡ công thức cũ 05/09 trùng từng số (1 000 bộ)', lech === 0, `${lech} lệch`);
    const ba: It[] = [
      { id: 'a', cx: 100, cy: 100, w: 50, h: 20 },
      { id: 'b', cx: 400, cy: 300, w: 120, h: 60 },
      { id: 'c', cx: 700, cy: 500, w: 80, h: 40 },
    ];
    const kh = B.canhHop(ba, 'left', 'khung', 1000, 700);
    check('E2 «Khung ảnh» + ≥ 2 lớp ⇒ TỪNG lớp sát mép trái khung', ba.every((it) => Math.abs(kh.get(it.id)!.x - it.w / 2) < 1e-9));
    const vc = B.canhHop(ba, 'left', 'vungchon', 1000, 700);
    check('E2b đối chứng: «Vùng chọn» ⇒ mép trái = mép trái vùng chọn (75), không phải khung', ba.every((it) => it.id === 'a' || Math.abs(vc.get(it.id)!.x - (75 + it.w / 2)) < 1e-9));
    const mot = [ba[1]];
    const g1 = B.canhHop(mot, 'hmid', 'vungchon', 1000, 700).get('b');
    const g2 = B.canhHop(mot, 'hmid', 'khung', 1000, 700).get('b');
    check('E3 một lớp ⇒ cả hai mốc đều canh vào khung (tâm 500)', g1?.x === 500 && g2?.x === 500);
    const bon: It[] = [
      { id: 'p', cx: 50, cy: 0, w: 100, h: 10 },
      { id: 'q', cx: 230, cy: 0, w: 20, h: 10 },
      { id: 'r', cx: 300, cy: 0, w: 200, h: 10 },
      { id: 's', cx: 900, cy: 0, w: 60, h: 10 },
    ];
    const cd = B.chiaDeuKhoang(bon, 'h');
    const sau = bon.map((b) => ({ ...b, cx: cd.get(b.id)?.x ?? b.cx })).sort((a, b) => a.cx - a.w / 2 - (b.cx - b.w / 2));
    const khe = sau.slice(1).map((b, i) => b.cx - b.w / 2 - (sau[i].cx + sau[i].w / 2));
    check('E4 chia đều khoảng trống: mọi khe bằng nhau', Math.max(...khe) - Math.min(...khe) < 1e-9, khe.map((k) => f(k, 2)).join(' · '));
    check('E4b hai hộp NGOÀI CÙNG đứng yên', !cd.has('p') && !cd.has('s'));
    check('E4c < 3 hộp ⇒ không làm gì', B.chiaDeuKhoang(bon.slice(0, 2), 'h').size === 0);
    // ĐỐI CHỨNG ĐỎ: chia đều TÂM (nút cũ) trên cùng bộ hộp ⇒ khe KHÔNG đều.
    const lo = 50;
    const hi = 900;
    const tam = bon.map((b, i) => ({ ...b, cx: lo + ((hi - lo) / 3) * i }));
    const kheTam = tam.slice(1).map((b, i) => b.cx - b.w / 2 - (tam[i].cx + tam[i].w / 2));
    check('E4d ĐỐI CHỨNG ĐỎ: chia đều TÂM ⇒ khe lệch nhau (> 50 px)', Math.max(...kheTam) - Math.min(...kheTam) > 50, kheTam.map((k) => f(k, 1)).join(' · '));
  }

  /* ── F · STORE + LỊCH SỬ + STYLE ────────────────────────────────────────────────────────────── */
  console.log('F · STORE + LỊCH SỬ + STYLE');
  {
    const st = useDesignStore.getState();
    const khoa = { ...D.makeShape('rectangle'), id: 'K1', lockPos: true };
    const tu = { ...D.makeShape('rectangle'), id: 'T1', name: 'Hộp' };
    st.setDoc('p1', { layers: [khoa, tu] });
    st.updateLayer('p1', 'K1', { skewX: 20, phoiCanh: { ...B.PHOI_CANH_0, tl: { x: 0.1, y: 0 } } });
    const k1 = useDesignStore.getState().docs.p1.layers.find((l) => l.id === 'K1')!;
    check('F1 khoá vị trí chặn nghiêng + phối cảnh (cùng cửa ghi với dời/xoay)', k1.skewX === undefined && k1.phoiCanh === undefined);
    st.updateLayer('p1', 'T1', { skewX: 20 });
    check('F1b lớp không khoá nhận nghiêng', useDesignStore.getState().docs.p1.layers.find((l) => l.id === 'T1')!.skewX === 20);

    st.select('T1');
    st.setBienDoiVe({ id: 'T1', cheDo: 'phoiCanh' });
    st.select('T1');
    check('F2 chọn lại CHÍNH lớp ⇒ giữ chế độ biến đổi', useDesignStore.getState().bienDoiVe?.cheDo === 'phoiCanh');
    st.select('K1');
    check('F2b chọn lớp khác ⇒ thoát chế độ biến đổi', useDesignStore.getState().bienDoiVe === null);
    st.setBienDoiVe({ id: 'K1', cheDo: 'nghieng' });
    st.setCropLayer('K1');
    check('F2c bật cắt tự do ⇒ thoát chế độ biến đổi (hai bộ tay cầm không chồng)', useDesignStore.getState().bienDoiVe === null);
    st.setCropLayer(null);
    st.setBienDoiVe({ id: 'K1', cheDo: 'nghieng' });
    check('F2d bật biến đổi ⇒ tắt cắt tự do', useDesignStore.getState().cropLayerId === null);

    const t = (s: string, v?: Record<string, string | number>) => (v ? s.replace(/\{(\w+)\}/g, (_, k) => String(v[k])) : s);
    const truoc = { layers: [tu] };
    const ng = phanLoaiBuoc(truoc, { layers: [{ ...tu, skewX: 12 }] });
    check('F3 đổi nghiêng ⇒ mã nghieng, nhãn «Skew «Hộp»»', ng.ma === 'nghieng' && nhanBuocDesign(t, nhanBuoc(ng.ma, ng.n, ng.ten)) === 'Skew «Hộp»', ng.ma);
    const ngNeo = phanLoaiBuoc(truoc, { layers: [{ ...tu, skewY: 12, dx: 0.1 }] });
    check('F3b nghiêng neo mép (dời tâm kèm) ⇒ vẫn mã nghieng', ngNeo.ma === 'nghieng', ngNeo.ma);
    const pcB = phanLoaiBuoc(truoc, { layers: [{ ...tu, phoiCanh: { ...B.PHOI_CANH_0, tr: { x: 0.1, y: 0 } } }] });
    check('F3c đổi phối cảnh ⇒ mã phoicanh', pcB.ma === 'phoicanh', pcB.ma);
    const doi = phanLoaiBuoc(truoc, { layers: [{ ...tu, dx: 0.2 }] });
    check('F3d chỉ dời ⇒ vẫn «Move» (mã doi, không lẫn)', doi.ma === 'doi', doi.ma);

    const nguon = { ...D.makeShape('rectangle'), skewX: 30, skewY: 5, phoiCanh: { ...B.PHOI_CANH_0, tl: { x: 0.1, y: 0.1 } } };
    const dich = D.applyStyle({ ...D.makeShape('ellipse'), id: 'X' }, D.styleOf(nguon));
    check('F4 chép/dán style KHÔNG mang nghiêng/phối cảnh (hình học của tấm ảnh, không phải phong cách)', !('skewX' in dich) && !('phoiCanh' in dich));
    const khuHoi = D.migrateLayer(JSON.parse(JSON.stringify(nguon)));
    check('F5 nâng đời (mở phiên/dự án) giữ nguyên nghiêng + phối cảnh', khuHoi.skewX === 30 && khuHoi.skewY === 5 && khuHoi.phoiCanh?.tl.x === 0.1);

    // Distribute: mặc định = chia TÂM như cũ; «khoảng» = chia khe; lớp bị cắt đi theo nền.
    st.setFrame(1000, 500);
    const h = (id: string, dx: number, size: number, extra: Record<string, unknown> = {}) =>
      ({ ...D.makeShape('rectangle'), id, anchor: 'cl' as const, dx, dy: 0, size, ...extra }) as import('../../src/lib/design').DesignLayer;
    const lopA = h('A', 0.05, 0.2);
    const lopB = h('B', 0.3, 0.05);
    const lopC = h('C', 0.45, 0.6);
    const lopE = h('E', 0.9, 0.1);
    const con = h('B2', 0.3, 0.02, { clipped: true });
    st.setDoc('p2', { layers: [lopA, lopB, con, lopC, lopE] });
    st.select('A');
    for (const id of ['B', 'C', 'E']) st.toggleSelect(id);
    st.distribute('p2', 'h');
    const tamSau = useDesignStore.getState().docs.p2.layers.filter((l) => ['A', 'B', 'C', 'E'].includes(l.id)).map((l) => D.layerCenter(l, 1000, 500).cx);
    const buoc = tamSau.slice(1).map((c, i) => c - tamSau[i]);
    check('F6 distribute mặc định = chia đều TÂM (hành vi cũ)', Math.max(...buoc) - Math.min(...buoc) < 1e-6, buoc.map((b) => f(b, 1)).join(' · '));
    st.setDoc('p2', { layers: [lopA, lopB, con, lopC, lopE] });
    st.select('A');
    for (const id of ['B', 'C', 'E']) st.toggleSelect(id);
    st.distribute('p2', 'h', 'khoang');
    const d2 = useDesignStore.getState().docs.p2;
    const hopSau = d2.layers
      .filter((l) => ['A', 'B', 'C', 'E'].includes(l.id))
      .map((l) => ({ c: D.layerCenter(l, 1000, 500).cx, w: D.layerBoxPx(l, 1000, 500).w }))
      .sort((a, b) => a.c - a.w / 2 - (b.c - b.w / 2));
    const kheSau = hopSau.slice(1).map((b, i) => b.c - b.w / 2 - (hopSau[i].c + hopSau[i].w / 2));
    check('F7 distribute «khoảng» ⇒ khe giữa các lớp bằng nhau', Math.max(...kheSau) - Math.min(...kheSau) < 1e-6, kheSau.map((k) => f(k, 1)).join(' · '));
    const bSau = d2.layers.find((l) => l.id === 'B')!;
    const conSau = d2.layers.find((l) => l.id === 'B2')!;
    const dB = D.layerCenter(bSau, 1000, 500).cx - D.layerCenter(lopB, 1000, 500).cx;
    const dCon = D.layerCenter(conSau, 1000, 500).cx - D.layerCenter(con, 1000, 500).cx;
    check('F7b lớp bị cắt đi theo nền đúng véc-tơ', Math.abs(dB) > 1 && Math.abs(dB - dCon) < 1e-6, `nền ${f(dB, 1)} · con ${f(dCon, 1)}`);
  }

  console.log(`\n${passed} phép đạt, ${failures.length} hỏng.`);
  if (failures.length) {
    console.log('HỎNG:');
    for (const x of failures) console.log(`  - ${x}`);
    process.exitCode = 1;
  }
}
