/**
 * GATE SỬA OVERLAY TRÊN STAGE (Mũi M3, 21/08) — tái hiện lời Đại ca «vẫn chưa chỉnh được kích
 * thước text/ảnh, vẫn chưa chỉnh được nội dung text» bằng jsdom + store thật + chuỗi chuột thật
 * (dom-that.ts), rồi canh cho đường sửa không bao giờ đứt lại.
 *
 * GỐC BỆNH ĐÃ ĐO (vite + Chromium): OverlayInspector CÓ chạy, nhưng đường tới nó thất bại —
 *   (1) chữ mặc định 24px@720 trên stage nhỏ như hạt bụi, không thấy để bấm;
 *   (2) double-click lên chữ không bung gì, còn làm trình duyệt bôi xanh cả stage (select-all);
 *   (3) stage không có KHUNG CHỌN + TAY NẮM góc → không có cách nào đổi cỡ chữ/ảnh trực tiếp;
 *   (4) panel nằm dưới card khác trong sidebar, chọn overlay không cuộn tới nó (viền nháy đã bỏ 05/09).
 *
 * HÀNH VI ĐÍCH được gate canh:
 *   A. click overlay trên stage ⇒ chọn + khung chọn [data-overlay-frame] có 4 tay nắm;
 *   B. kéo thân 40px ⇒ positionX đổi đúng tỉ lệ (40/bề rộng khung × 100);
 *   C. kéo tay nắm góc ⇒ fontSize (chữ) / heightPercent (ảnh) đổi, có trần/sàn;
 *   D. nháy đúp chữ ⇒ overlayInspectNonce tăng + mousedown thứ hai BỊ CHẶN (không select-all)
 *      + stage mang `select-none`;
 *   E. Inspector: chọn overlay ⇒ cuộn vào tầm nhìn, KHÔNG nháy viền (bỏ 05/09, vòng 2 mục 1); textarea ghi store; slider cỡ
 *      chữ ghi store với thang tới FONT_SIZE_MAX;
 *   F. cỡ chữ mặc định lúc tạo ≥ 5% khung (DEFAULT_TEXT_FONT_SIZE);
 *   G. click pill overlay trên timeline ⇒ selected.
 *
 * Chạy: npx tsx scripts/cut/verify-overlay-stage.ts   (nằm trong npm run check:cut)
 */

import { moMoiTruong, bamTrai, keoTha, nhayDup, goInput } from './dom-that';

const failures: string[] = [];
const check = (label: string, ok: boolean, detail = '') => {
  console.log(`  ${ok ? '✓' : '✗'} ${label}${ok ? '' : ` — ${detail}`}`);
  if (!ok) failures.push(label);
};
const gan = (a: number, b: number, eps = 0.05) => Math.abs(a - b) <= eps;

const A = { path: '/tmp/nguon-A.mp4', name: 'nguon-A.mp4', sizeBytes: 111 };
/** Khung đo giả cho vùng stage — 9:16 mặc định ⇒ khung cao 450, rộng ~253. */
const STAGE_W = 800;
const STAGE_H = 460;

async function main() {
  console.log('\n═══ OVERLAY TRÊN STAGE: chọn, kéo, co giãn, nháy đúp, Inspector\n');

  const { win } = moMoiTruong();

  // jsdom không layout: cấp kích thước cho vùng stage ([data-stage-area]) và cho mọi phần tử có
  // width/height inline (khung stage, tay nắm) — left/top = 0 để toạ độ client trùng toạ độ stage.
  //
  // UI_ZOOM simulates Cut's `zoom: var(--ui-zoom)` (⌘+/⌘−, stored in fastcut.uiZoom.v1): in WKWebView
  // getBoundingClientRect/clientX return coordinates ALREADY MULTIPLIED by zoom, while style px and
  // offsetWidth/offsetHeight are LAYOUT pixels — the rule measured and recorded in `laneMetrics.uiZoomOf`.
  // This is §P-5 of `docs/BAY-CHUNG.md` («`position: fixed` does not escape an ancestor's `zoom`»).
  // Default 1 keeps items A–J bit-identical to before; item Z switches to ≠ 1.
  let UI_ZOOM = 1;
  const goc = win.Element.prototype.getBoundingClientRect;
  win.Element.prototype.getBoundingClientRect = function (this: HTMLElement) {
    if (this.hasAttribute?.('data-stage-area')) {
      return { left: 0, top: 0, x: 0, y: 0, right: STAGE_W * UI_ZOOM, bottom: STAGE_H * UI_ZOOM, width: STAGE_W * UI_ZOOM, height: STAGE_H * UI_ZOOM, toJSON() {} };
    }
    const w = parseFloat(this.style?.width || '');
    const h = parseFloat(this.style?.height || '');
    if (Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0) {
      const l = (parseFloat(this.style.left || '0') || 0) * UI_ZOOM;
      const t = (parseFloat(this.style.top || '0') || 0) * UI_ZOOM;
      return { left: l, top: t, x: l, y: t, right: l + w * UI_ZOOM, bottom: t + h * UI_ZOOM, width: w * UI_ZOOM, height: h * UI_ZOOM, toJSON() {} };
    }
    return goc.call(this);
  };
  // offsetWidth/offsetHeight = pixel LAYOUT. Phải khai VẾ NÀY nữa chứ không chỉ rect: jsdom mặc
  // định offsetWidth = 0 ⇒ `uiZoomOf` luôn trả 1 (guard chia 0) ⇒ mục Z thành phép thử rỗng —
  // đúng lý do các gate cũ mù zoom. Có cả hai vế thì tỉ số rect/offset ĐÚNG BẰNG UI_ZOOM.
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
  // scrollIntoView: jsdom không có — ghi sổ để gate biết Inspector CÓ đòi cuộn tới.
  const soCuon: Element[] = [];
  win.Element.prototype.scrollIntoView = function (this: Element) {
    soCuon.push(this);
  };

  const React = await import('react');
  const { act } = React;
  const { createRoot } = await import('react-dom/client');
  const { useStore } = await import('../../src/cut/store/useStore');
  const { tracksMacDinh } = await import('../../src/cut/core/track');
  const { VideoPlayer } = await import('../../src/cut/components/VideoPlayer');
  const { OverlayInspector } = await import('../../src/cut/components/OverlayInspector');
  const { Timeline } = await import('../../src/cut/components/Timeline/Timeline');
  const stageMod = await import('../../src/cut/components/overlayStage');
  const { DEFAULT_TEXT_FONT_SIZE, FONT_SIZE_MAX, FONT_SIZE_MIN, IMAGE_HEIGHT_MAX, resizeByCorner } =
    stageMod;

  // ── Dàn cảnh: một nguồn, một clip, một overlay chữ + một overlay ảnh phủ giây 0 ───────────
  const s = useStore.getState();
  s.clearAll();
  s.setSourceRef(A);
  s.loadSourceClip(A.name, 100);
  s.setCurrentTime(1);
  const TEXT_ID = 'ov-text-m3';
  const IMG_ID = 'ov-img-m3';
  s.addOverlay({
    id: TEXT_ID, type: 'text', text: 'XIN CHAO', startTime: 0, duration: 10,
    positionX: 50, positionY: 80, fontSize: DEFAULT_TEXT_FONT_SIZE, color: '#ffffff', opacity: 1,
  });
  s.addOverlay({
    id: IMG_ID, type: 'image', text: 'logo.png', contentUrl: 'blob:http://localhost/logo', startTime: 0,
    duration: 10, positionX: 20, positionY: 20, heightPercent: 18, opacity: 1,
  });
  s.setSelectedOverlayId(null);

  // ── F. Cỡ chữ mặc định thấy được ─────────────────────────────────────────────────────────
  console.log('─── F. Cỡ chữ mặc định');
  check(
    `DEFAULT_TEXT_FONT_SIZE ≥ 5% khung 720 (=${DEFAULT_TEXT_FONT_SIZE}px@720)`,
    DEFAULT_TEXT_FONT_SIZE / 720 >= 0.05,
  );
  check('thang slider cỡ chữ đủ lớn (FONT_SIZE_MAX ≥ 150)', FONT_SIZE_MAX >= 150);
  // Hàm thuần: co giãn có trần/sàn, ảnh đi theo heightPercent, chữ theo fontSize.
  check('resizeByCorner chữ ×2', resizeByCorner({ type: 'text', fontSize: 40 }, 10, 20)?.fontSize === 80);
  check(
    'resizeByCorner chữ có trần',
    resizeByCorner({ type: 'text', fontSize: 40 }, 10, 10_000)?.fontSize === FONT_SIZE_MAX,
  );
  check('resizeByCorner chữ có sàn', resizeByCorner({ type: 'text', fontSize: 40 }, 10, 0)?.fontSize === FONT_SIZE_MIN);
  // FC-12: hàm thuần neo mép/góc đối diện.
  {
    const { resizeAnchored, anchorOf, resizeFactorFrom } = stageMod;
    const frame = { x: 0, y: 0, width: 1280, height: 720 };
    const box = { x: 600, y: 500, w: 80, h: 40 }; // tâm (640, 520) = 50%/72,2%
    const ov = { type: 'text' as const, fontSize: 40, positionX: 50, positionY: (520 / 720) * 100 };
    check('anchorOf(se) = góc nw', JSON.stringify(anchorOf(box, 'se')) === JSON.stringify({ x: 600, y: 500 }));
    check('anchorOf(e) = trung điểm mép w', JSON.stringify(anchorOf(box, 'e')) === JSON.stringify({ x: 600, y: 520 }));
    check('hệ số góc se: con trỏ (760,540) ⇒ max(160/80, 40/40) = 2', resizeFactorFrom(box, 'se', { x: 760, y: 540 }, false, 0) === 2);
    check('hệ số mép n: con trỏ y=420 ⇒ (540-420)/40 = 3', resizeFactorFrom(box, 'n', { x: 0, y: 420 }, false, 0) === 3);
    const p = resizeAnchored(ov, box, frame, 'se', { x: 760, y: 580 })!;
    check('resizeAnchored se ×2 ⇒ fontSize 80, tâm mới = nw + cỡ mới/2 = (680, 540)',
      p.fontSize === 80 && gan(p.positionX!, (680 / 1280) * 100, 1e-6) && gan(p.positionY!, (540 / 720) * 100, 1e-6), JSON.stringify(p));
    const pw = resizeAnchored(ov, box, frame, 'w', { x: 560, y: 0 })!; // kéo mép trái ra 40px ⇒ rộng 120 ⇒ ×1,5
    check('resizeAnchored w ×1,5 ⇒ fontSize 60, mép phải (680) đứng yên: tâm x = 680 - 60 = 620, y giữ',
      pw.fontSize === 60 && gan(pw.positionX!, (620 / 1280) * 100, 1e-6) && gan(pw.positionY!, ov.positionY, 1e-9), JSON.stringify(pw));
    const pc = resizeAnchored(ov, box, frame, 'se', { x: 760, y: 580 }, { anchorCentre: true, startDistance: 20 })!;
    check('Shift (neo tâm): chỉ trả cỡ, không đụng positionX/Y', pc.fontSize !== undefined && pc.positionX === undefined && pc.positionY === undefined, JSON.stringify(pc));
    // Kẹp trần: hệ số 10 ⇒ fontSize kẹp FONT_SIZE_MAX, tâm tính theo hệ số HIỆU DỤNG (200/40 = 5) — neo vẫn đứng yên.
    const pk = resizeAnchored(ov, box, frame, 'se', { x: 1400, y: 900 })!;
    check('kẹp trần: tâm tính theo hệ số hiệu dụng (neo nw đứng yên)', pk.fontSize === FONT_SIZE_MAX && gan(pk.positionX!, ((600 + 80 * 5 / 2) / 1280) * 100, 1e-6), JSON.stringify(pk));
  }
  check(
    'resizeByCorner ảnh có trần',
    resizeByCorner({ type: 'image', heightPercent: 18 }, 10, 10_000)?.heightPercent === IMAGE_HEIGHT_MAX,
  );

  // ── F3. FC-07: ảnh ngang — trần hiệu dụng, không còn «đoạn chết» ────────────────────────
  console.log('─── F3. Ảnh ngang: slider/tay nắm kẹp theo trần hiệu dụng (FC-07)');
  {
    const { imageHeightCeiling, imageSize } = stageMod;
    const frame = { x: 0, y: 0, width: 1280, height: 720 };
    const banner = { id: 'b', type: 'image' as const, text: 'banner.png', startTime: 0, duration: 5, positionX: 50, positionY: 50, heightPercent: 18, opacity: 1 };
    // Tái hiện bệnh: 18/30/45/60 đều ra cùng một cỡ (448×112) — slider ghi số, hình đứng yên.
    const cao = [18, 30, 45, 60].map((hp) => imageSize({ ...banner, heightPercent: hp }, frame, 4).h);
    check('[tái hiện] ảnh 4:1 ở hp 18/30/45/60 đều 112px cao (kẹp 35% bề ngang)', cao.every((h) => gan(h, 112, 0.01)), cao.join(','));
    const tran = imageHeightCeiling(16 / 9, 4);
    check('imageHeightCeiling(16:9, ảnh 4:1) = 15,5% (chỗ bề ngang chạm 35%)', gan(tran, 15.5, 0.01), `${tran}`);
    check('ảnh ở ĐÚNG trần vẫn rộng ≤ 35% khung', imageSize({ ...banner, heightPercent: tran }, frame, 4).w <= 448 + 1e-6);
    check('logo vuông: trần = IMAGE_HEIGHT_MAX (không bị kẹp)', imageHeightCeiling(16 / 9, 1) === IMAGE_HEIGHT_MAX);
    check('chưa biết tỉ lệ ảnh: trần chung', imageHeightCeiling(16 / 9, null) === IMAGE_HEIGHT_MAX);
    const keoRa = resizeByCorner({ type: 'image', heightPercent: 18 }, 100, 300, tran);
    check('[tái hiện bản cũ] không trần: kéo góc 100→300 ghi 54 dù hình không đổi', resizeByCorner({ type: 'image', heightPercent: 18 }, 100, 300)?.heightPercent === 54);
    check('có trần: kéo góc ra xa dừng ở 15,5 (slider = hình)', gan(keoRa?.heightPercent ?? 0, 15.5, 0.01), `${keoRa?.heightPercent}`);
    const keoVao = resizeByCorner({ type: 'image', heightPercent: 18 }, 100, 50, tran);
    check('kéo góc về tâm ×0,5 từ cỡ HIỆU DỤNG (15,5) ⇒ 7,8 — ăn ngay, không qua đoạn chết', gan(keoVao?.heightPercent ?? 0, 7.8, 0.06), `${keoVao?.heightPercent}`);
  }

  // ── F4. ĐỜI LUẬT CỠ 2 (13/09): kéo tới phủ kín khung, và lớp cũ lên đời KHÔNG đổi pixel ──────
  console.log('─── F4. Đời luật cỡ 2: trần mới, tay nắm, lên đời giữ nguyên hình');
  {
    const { imageHeightCeiling, imageSize, coNhinThayDoi1, tranSliderCo } = stageMod;
    const { LUAT_CO_MOI, lenDoi2, coPhuKhung, coVuaKhung, kichThuocKhungHinh, kepDuongCong, laCoDong } = await import('../../src/cut/core/coKhungHinh');
    const { giaTriTai } = await import('../../src/cut/core/duongCong');
    const doc = { x: 0, y: 0, width: 1080, height: 1920 };
    const R = 1080 / 1920;
    // Tái hiện ảnh chụp của Boss: B-roll 16:9 trong khung 9:16 — đời 1 kẹt ở 35 % ngang / 11 % cao.
    const broll1 = { id: 'b1', type: 'video' as const, startTime: 0, duration: 5, positionX: 50, positionY: 50, heightPercent: 999, opacity: 1 };
    const cu = imageSize(broll1, doc, 16 / 9);
    check('[tái hiện] đời 1: B-roll 16:9 trong khung dọc to nhất 35% ngang', gan(cu.w, 378, 0.5), `${cu.w.toFixed(1)}×${cu.h.toFixed(1)}`);
    const tran2 = imageHeightCeiling(R, 16 / 9, LUAT_CO_MOI);
    const phu = coPhuKhung(R, 16 / 9)!;
    check(`đời 2 tĩnh: trần slider (${tran2}) ≥ cỡ Lấp đầy (${phu}) — kéo được tới phủ khung`, tran2 >= phu);
    const moi = imageSize({ ...broll1, heightPercent: phu, luatCo: LUAT_CO_MOI }, doc, 16 / 9);
    check(`đời 2: ở cỡ Lấp đầy B-roll phủ kín khung (${moi.w.toFixed(0)}×${moi.h.toFixed(0)} ⊇ 1080×1920)`, moi.w >= 1079 && moi.h >= 1919);
    /* TỈ LỆ CỰC RỘNG / CỰC CAO (soát chéo 13/09): bản đầu kẹp 400 % ngang cho cả cỡ tĩnh ⇒ B-roll 2,39:1
       trong khung dọc chỉ tới 94,1 % cao, hở 113 px; ảnh 1:3 trong khung 16:9 hở 480 px. */
    for (const [ten, fa, ia, W, H] of [['2,39:1 trong 9:16', R, 2.39, 1080, 1920], ['1:3 trong 16:9', 16 / 9, 1 / 3, 1920, 1080]] as const) {
      const hp = coPhuKhung(fa, ia)!;
      const tran = imageHeightCeiling(fa, ia, LUAT_CO_MOI);
      const sz = kichThuocKhungHinh(Math.min(hp, tran), LUAT_CO_MOI, W, H, ia);
      check(`[soát chéo] đời 2 tĩnh ${ten}: Lấp đầy ${hp} % nằm trên thang (${tran}) và PHỦ KÍN (${sz.w.toFixed(0)}×${sz.h.toFixed(0)} ⊇ ${W}×${H})`, hp <= tran && sz.w >= W && sz.h >= H);
    }
    check('[đối chứng] cỡ ĐỘNG vẫn trần 400 % — B-roll 2,39:1 trong khung dọc ⇒ trần thang < cỡ Lấp đầy (Inspector khoá nút)',
      imageHeightCeiling(R, 2.39, LUAT_CO_MOI, true) < coPhuKhung(R, 2.39)!, String(imageHeightCeiling(R, 2.39, LUAT_CO_MOI, true)));
    const vua = imageSize({ ...broll1, heightPercent: coVuaKhung(R, 16 / 9)!, luatCo: LUAT_CO_MOI }, doc, 16 / 9);
    check(`đời 2: Vừa khung = khít bề ngang (${vua.w.toFixed(1)} ≤ 1080, hụt ≤ 0,2%), không tràn cao`, vua.w <= 1080 && 1080 - vua.w <= 1080 * 0.002 && vua.h <= 1920);
    /* LÀM TRÒN CÓ THẬT (soát chéo 13/09): ca 4:3 bản đầu dùng rơi đúng 100,0 — lên hay xuống như nhau. Ảnh
       0,55 trong khung dọc: phủ khung đúng 102,27 % ⇒ LÊN 102,3 phủ kín, XUỐNG 102,2 hở 0,7 px. */
    const phu055 = coPhuKhung(R, 0.55)!;
    const w055 = kichThuocKhungHinh(phu055, LUAT_CO_MOI, 1080, 1920, 0.55).w;
    const wXuong = kichThuocKhungHinh(Math.floor(phu055 * 10 - 1e-9) / 10, LUAT_CO_MOI, 1080, 1920, 0.55).w;
    check(`Lấp đầy làm tròn LÊN có tác dụng (ảnh 0,55: ${phu055} % ⇒ ${w055.toFixed(2)} px ≥ 1080; tròn xuống thì ${wXuong.toFixed(2)} px — hở)`, w055 >= 1080 && wXuong < 1080);
    const vua21 = coVuaKhung(16 / 9, 2.1)!;
    const wVua = kichThuocKhungHinh(vua21, LUAT_CO_MOI, 1920, 1080, 2.1).w;
    const wLen = kichThuocKhungHinh(Math.ceil(vua21 * 10 + 1e-9) / 10, LUAT_CO_MOI, 1920, 1080, 2.1).w;
    check(`Vừa khung làm tròn XUỐNG có tác dụng (ảnh 2,1:1 trong 16:9: ${vua21} % ⇒ ${wVua.toFixed(2)} px ≤ 1920; tròn lên thì ${wLen.toFixed(2)} px — tràn)`, wVua <= 1920 && wLen > 1920);
    check('đời 2: chưa biết tỉ lệ ⇒ thang 400', imageHeightCeiling(R, null, LUAT_CO_MOI) === 400 && tranSliderCo({ luatCo: LUAT_CO_MOI }, true) === 400);
    check('Vừa khung / Lấp đầy KHÔNG đoán khi chưa biết tỉ lệ', coVuaKhung(R, null) === null && coPhuKhung(R, null) === null);
    const keo = resizeByCorner({ type: 'video', heightPercent: 11, luatCo: LUAT_CO_MOI }, 100, 10_000, tran2);
    check(`đời 2: tay nắm kéo ra xa dừng ở thang đời 2 (${keo?.heightPercent}) chứ không ở 60`, keo?.heightPercent === tran2 && tran2 > 60, JSON.stringify(keo));
    check('đời 2 cỡ ĐỘNG: băng-rôn 12:1 ở 60 % kẹp ở 400 % khung; cỡ TĨNH thì không kẹp (13 824 px)',
      gan(kichThuocKhungHinh(60, LUAT_CO_MOI, 1080, 1920, 12, true).w, 4320, 0.5) && gan(kichThuocKhungHinh(60, LUAT_CO_MOI, 1080, 1920, 12).w, 13824, 0.5));
    check('laCoDong: đường cong hai mốc khác giá trị ⇒ động; phẳng / một mốc / vắng ⇒ tĩnh',
      laCoDong({ duongCong: { co: [{ tSec: 0, giaTri: 10 }, { tSec: 2, giaTri: 30 }] } }) && !laCoDong({ duongCong: { co: [{ tSec: 0, giaTri: 10 }, { tSec: 2, giaTri: 10 }] } }) && !laCoDong({}));

    // LÊN ĐỜI không đổi một pixel: lớp đời 1 mang hp 18 (hiện ở 11 %) + đường cong cỡ vượt trần.
    const tranCu = coNhinThayDoi1(R, 16 / 9);
    const lop1 = { ...broll1, heightPercent: 18, duongCong: { co: [{ tSec: 0, giaTri: 5 }, { tSec: 2, giaTri: 40 }] } };
    const patch = lenDoi2(lop1, tranCu);
    const lop2: typeof lop1 & { luatCo?: 2 } = { ...lop1, ...patch };
    const truoc = imageSize(lop1, doc, 16 / 9);
    const sau = imageSize(lop2, doc, 16 / 9);
    check(`lenDoi2: đời 2 + hp kẹp về cỡ nhìn thấy (${lop2.heightPercent?.toFixed(3)})`, lop2.luatCo === LUAT_CO_MOI && gan(lop2.heightPercent!, tranCu, 1e-9));
    check(`lenDoi2: hình TRƯỜNG TĨNH trước (${truoc.w.toFixed(2)}×${truoc.h.toFixed(2)}) = sau (${sau.w.toFixed(2)}×${sau.h.toFixed(2)})`, gan(truoc.w, sau.w, 1e-6) && gan(truoc.h, sau.h, 1e-6));
    /* ĐƯỜNG CONG GIỮA HAI MỐC (soát chéo 13/09): bản đầu kẹp TỪNG MỐC ⇒ đường [0: 18 → 4: 5] thành
       [11,07 → 5] và lớp co ngay từ giây 0 — giây 1 nhỏ đi 378 → 326 px. So cỡ NHÌN THẤY trước/sau lên
       đời ở 400 thời điểm, cho cả ba kiểu nội suy; sai số cho phép: 1 px trên khung 1920. */
    for (const kieu of ['linear', 'ease', 'hold'] as const) {
      for (const cong of [
        [{ tSec: 0, giaTri: 18, kieu }, { tSec: 4, giaTri: 5, kieu }],
        [{ tSec: 0, giaTri: 3, kieu }, { tSec: 1.5, giaTri: 40, kieu }, { tSec: 3, giaTri: 9, kieu }, { tSec: 5, giaTri: 25, kieu }],
      ]) {
        const tSau = lenDoi2({ ...lop1, duongCong: { co: cong } }, tranCu).duongCong as { co: typeof cong };
        let lech = 0;
        for (let k = 0; k <= 400; k += 1) {
          const t = (k / 400) * 5.5 - 0.25;
          const vTruoc = imageSize({ ...lop1, heightPercent: giaTriTai(cong, t) }, doc, 16 / 9).h;
          const vSau = imageSize({ ...lop2, heightPercent: giaTriTai(tSau.co, t) }, doc, 16 / 9).h;
          lech = Math.max(lech, Math.abs(vTruoc - vSau));
        }
        check(`lenDoi2 giữ cỡ NHÌN THẤY suốt đường cong (${kieu}, ${cong.length} mốc): lệch lớn nhất ${lech.toFixed(3)} px ≤ 1 px`, lech <= 1, String(lech));
      }
    }
    const kepTungMoc = [{ tSec: 0, giaTri: Math.min(18, tranCu) }, { tSec: 4, giaTri: 5 }];
    const lechCu = Math.abs(imageSize({ ...lop1, heightPercent: giaTriTai([{ tSec: 0, giaTri: 18 }, { tSec: 4, giaTri: 5 }], 1) }, doc, 16 / 9).h - imageSize({ ...lop2, heightPercent: giaTriTai(kepTungMoc, 1) }, doc, 16 / 9).h);
    check(`[đối chứng] kẹp TỪNG MỐC (bản đầu) lệch ${lechCu.toFixed(1)} px ở giây 1 — phép trên phân biệt được`, lechCu > 20, String(lechCu));
    check('kepDuongCong: đường nằm trọn dưới ngưỡng giữ nguyên từng mốc', JSON.stringify(kepDuongCong([{ tSec: 0, giaTri: 3 }, { tSec: 2, giaTri: 8 }], 11)) === JSON.stringify([{ tSec: 0, giaTri: 3 }, { tSec: 2, giaTri: 8 }]));
    /* MỐC CHÈN KHÔNG ĐƯỢC ĐỨNG DƯỚI 1 MS CẠNH MỐC GỐC (soát lại 13/09). Mọi người đọc chạy `chuanHoa`,
       và nó GỘP hai mốc cách nhau < 1 ms (mốc sau thắng). Một cú «bật» cỡ trong một khung 60 fps
       ([0: 5, 3,0: 5 ease, 3,0167: 18], trần 11,07) cắt ngưỡng sau 8 ms ⇒ bản đầu rải 32 mẫu cách
       nhau 0,25 ms ⇒ gộp dây chuyền nuốt luôn mốc gốc (3,0 s, 5) ⇒ lớp phình dần suốt 0–3 s mà người
       dựng không hề chạm (đo: giây 1,5 cao 5 → 8,03; giây 2,9 → 10,86). */
    {
      const { chuanHoa } = await import('../../src/cut/core/duongCong');
      const bat = [{ tSec: 0, giaTri: 5 }, { tSec: 3, giaTri: 5, kieu: 'ease' as const }, { tSec: 3.0167, giaTri: 18 }];
      const sauBat = chuanHoa(kepDuongCong(bat, 11.0742));
      const [g15, g29, g31] = [1.5, 2.9, 3.1].map((t) => giaTriTai(sauBat, t));
      check(`kepDuongCong + chuanHoa: cú bật 1 khung giữ nguyên đoạn 0–3 s (giây 1,5 = ${g15.toFixed(3)} · 2,9 = ${g29.toFixed(3)}; sau cú bật = ${g31.toFixed(3)})`,
        gan(g15, 5, 1e-6) && gan(g29, 5, 1e-6) && gan(g31, 11.0742, 1e-6), JSON.stringify(sauBat));
      /* BẤT BIẾN trên 3 000 đường ngẫu nhiên (một nửa khoảng giữa hai mốc là 1–20 ms): (1) mọi mốc gốc
         SỐNG QUA `chuanHoa` ở đúng giây của nó; (2) trên đoạn dài ≥ 0,5 s, min(đường gốc, trần) và đường
         đã kẹp lệch ≤ 0,25 điểm % — lệch còn lại chỉ là chỗ giao điểm bị đẩy ≤ 1,2 ms và 32 mẫu ease. */
      let seed = 20260913;
      const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      const kieuNgauNhien = [undefined, 'hold', 'ease'] as const;
      let mocMat = 0;
      let lechDai = 0;
      let caXau = '';
      for (let it = 0; it < 3000; it += 1) {
        const n = 2 + Math.floor(rnd() * 5);
        let tt = rnd() * 2 - 0.5;
        const diem: { tSec: number; giaTri: number; kieu?: 'hold' | 'ease' }[] = [];
        for (let j = 0; j < n; j += 1) {
          tt += rnd() < 0.5 ? 0.001 + rnd() * 0.019 : rnd() * 3;
          const k = kieuNgauNhien[Math.floor(rnd() * 3)];
          diem.push({ tSec: Number(tt.toFixed(4)), giaTri: Number((rnd() * 60).toFixed(2)), ...(k ? { kieu: k } : {}) });
        }
        const tran = Number((rnd() * 60).toFixed(2));
        const goc = chuanHoa(diem);
        const ra = chuanHoa(kepDuongCong(diem, tran));
        if (goc.some((d) => !ra.some((r) => Math.abs(r.tSec - d.tSec) < 1e-9))) {
          mocMat += 1;
          if (!caXau) caXau = JSON.stringify({ goc, tran });
        }
        for (let i = -1; i < goc.length; i += 1) {
          const t0 = i < 0 ? goc[0].tSec - 1 : goc[i].tSec;
          const t1 = i + 1 >= goc.length ? goc[goc.length - 1].tSec + 1 : goc[i + 1].tSec;
          if (t1 - t0 < 0.5) continue;
          for (let k = 0; k <= 50; k += 1) {
            const t = t0 + ((t1 - t0) * k) / 50;
            lechDai = Math.max(lechDai, Math.abs(Math.min(tran, giaTriTai(goc, t)) - giaTriTai(ra, t)));
          }
        }
      }
      check(`kepDuongCong trên 3 000 đường ngẫu nhiên: 0 mốc gốc bị chuanHoa nuốt (${mocMat}) · lệch trên đoạn ≥ 0,5 s ≤ 0,25 (${lechDai.toFixed(3)})`,
        mocMat === 0 && lechDai <= 0.25, caXau.slice(0, 300));
    }
    check('lenDoi2: lớp đã đời 2 ⇒ {} (không ghi gì)', Object.keys(lenDoi2(lop2, tranCu)).length === 0);
    check('lenDoi2: lớp chữ ⇒ {}', Object.keys(lenDoi2({ type: 'text' }, tranCu)).length === 0);
    // Đối chứng dương: BỎ phép kẹp (chỉ đổi đời) thì hình PHẢI đổi — nếu không, câu «không đổi pixel» ở trên chẳng đo gì.
    const chiDoiDoi = imageSize({ ...lop1, duongCong: undefined, luatCo: LUAT_CO_MOI } as unknown as typeof lop1, doc, 16 / 9);
    check(`[đối chứng] chỉ đổi đời không kẹp ⇒ hình phình (${truoc.w.toFixed(0)} → ${chiDoiDoi.w.toFixed(0)} px ngang)`, chiDoiDoi.w > truoc.w + 100);
  }

  // ── F2. FC-06: caption nhiều dòng — hộp preview khớp hình học exporter ─────────────────────
  console.log('─── F2. Caption nhiều dòng (FC-06)');
  {
    const { overlayBox, captionLines, captionPad, captionBlockHeight, CAPTION_LINE_HEIGHT_RATIO, estimateTextWidth } = stageMod;
    const frame = { x: 0, y: 0, width: 1280, height: 720 };
    const mot = { id: 'c1', type: 'text' as const, text: 'Cô dâu Hà My', startTime: 0, duration: 5, positionX: 50, positionY: 80, fontSize: 40, color: '#fff', opacity: 1 };
    const hai = { ...mot, id: 'c2', text: 'Cô dâu Hà My\nChú rể Minh Quân' };
    check('captionLines tách 2 dòng, bỏ dòng trống', captionLines('a\n\n b \r\n').length === 2);
    const b1 = overlayBox(mot, frame, (fs) => estimateTextWidth(mot.text, fs), null)!;
    const b2 = overlayBox(hai, frame, (fs) => estimateTextWidth(hai.text, fs), null)!;
    const { padY } = captionPad(40);
    check('1 dòng: h = fs + 2·padY (đệm theo tỉ lệ, như exporter)', gan(b1.h, 40 + 2 * padY, 0.01), `${b1.h}`);
    check('2 dòng: h = fs·(1+1,35) + 2·padY — cao thêm đúng một dòng', gan(b2.h, captionBlockHeight(40, 2) + 2 * padY, 0.01) && gan(b2.h - b1.h, 40 * CAPTION_LINE_HEIGHT_RATIO, 0.01), `${b2.h} vs ${b1.h}`);
    check('2 dòng: rộng theo dòng DÀI NHẤT (không cộng dồn hai dòng)', b2.w > b1.w && b2.w < b1.w * 1.6, `${b2.w} vs ${b1.w}`);
    check('tâm khối giữ nguyên (y + h/2 = positionY) ở cả 1 và 2 dòng', gan(b1.y + b1.h / 2, 576, 0.01) && gan(b2.y + b2.h / 2, 576, 0.01));
  }

  // ── Mount VideoPlayer ────────────────────────────────────────────────────────────────────
  const host = win.document.createElement('div');
  win.document.body.appendChild(host);
  const root = createRoot(host);
  // Mục Z unmount `root` rồi dựng player mới dưới zoom ≠ 1 — khai ở đây để khối dọn cuối
  // unmount được cả hai mà không unmount `root` hai lần.
  let rootZ: ReturnType<typeof createRoot> | null = null;
  await act(async () => {
    root.render(React.createElement(React.StrictMode, null, React.createElement(VideoPlayer)));
  });
  // measureStage chạy trong rAF — cho một nhịp nữa để containerSize/khung có số thật.
  await act(async () => {
    await new Promise((r) => setTimeout(r, 30));
  });
  const stage = host.querySelector('[data-overlay-stage]') as HTMLElement | null;
  check('stage lên DOM ([data-overlay-stage])', Boolean(stage));
  if (!stage) throw new Error('không có stage — dừng sớm');
  const frameW = parseFloat(stage.style.width);
  const frameH = parseFloat(stage.style.height);
  check(`stage có kích thước thật (${frameW}×${frameH})`, frameW > 0 && frameH > 0);
  check('stage mang user-select:none (select-none)', stage.className.includes('select-none'));

  // Tâm overlay chữ trên stage (khung = cả stage khi chưa có naturalSize).
  const cxText = frameW * 0.5;
  const cyText = frameH * 0.8;
  const cxImg = frameW * 0.2;
  const cyImg = frameH * 0.2;

  // ── A. Click trúng chữ ⇒ chọn + khung chọn có 4 tay nắm ─────────────────────────────────
  console.log('─── A. Click overlay trên stage ⇒ chọn + khung chọn');
  await act(async () => {
    bamTrai(win, stage, { clientX: cxText, clientY: cyText });
  });
  check('click trúng chữ ⇒ selectedOverlayId', useStore.getState().selectedOverlayId === TEXT_ID,
    `selected=${useStore.getState().selectedOverlayId}`);
  const frameEl = host.querySelector(`[data-overlay-frame="${TEXT_ID}"]`) as HTMLElement | null;
  check('khung chọn [data-overlay-frame] hiện', Boolean(frameEl));
  const handles = host.querySelectorAll('[data-overlay-handle]');
  check('có đúng 4 tay nắm góc', handles.length === 4, `đếm được ${handles.length}`);

  // Click chỗ trống ⇒ bỏ chọn (stage không được «dính» overlay).
  await act(async () => {
    bamTrai(win, stage, { clientX: frameW * 0.9, clientY: frameH * 0.5 });
  });
  check('click chỗ trống ⇒ bỏ chọn', useStore.getState().selectedOverlayId === null);

  // ── B. Kéo thân 40px ⇒ positionX đổi đúng tỉ lệ ─────────────────────────────────────────
  console.log('─── B. Kéo thân overlay');
  const before = useStore.getState().overlays.find((o) => o.id === TEXT_ID)!;
  const histBefore = useStore.getState().undoStack.length;
  await act(async () => {
    /* ⌘ giữ suốt cú kéo (HM-FC-05): khối này đo PHÉP ĐỔI quãng con trỏ → positionX, không đo đường gióng —
       không có ⌘ thì mép chữ đi +40 px hít vào mép khung/ảnh và con số lệch đúng phần hít (gate
       `check:cut:giongkhung` đo phần ấy riêng). */
    keoTha(win, stage, cxText, cxText + 40, 4, cyText, { metaKey: true });
  });
  const after = useStore.getState().overlays.find((o) => o.id === TEXT_ID)!;
  const expectX = before.positionX + (40 / frameW) * 100;
  check(
    `kéo thân +40px ⇒ positionX ${before.positionX} → ${expectX.toFixed(2)}`,
    gan(after.positionX, expectX),
    `thực tế ${after.positionX}`,
  );
  check('kéo thân không đổi positionY', gan(after.positionY, before.positionY));
  check('kéo thân ⇒ overlay đang chọn', useStore.getState().selectedOverlayId === TEXT_ID);
  const histAfter = useStore.getState().undoStack.length;
  check('một cú kéo = MỘT bước undo', histAfter - histBefore === 1, `chênh ${histAfter - histBefore}`);
  // Kéo ngược về để các bước sau tính từ tâm cũ.
  await act(async () => {
    keoTha(win, stage, cxText + 40, cxText, 4, cyText, { metaKey: true });
  });

  // ── B2. HÀNG LỚP PHỦ KHOÁ (B-T2, 25/09): chọn được, KHÔNG kéo, KHÔNG khung biến đổi ────────────
  /* Cùng luật thẻ lớp phủ trên thước. Mã cũ: cú nhấn mở cử chỉ «Move overlay», store từ chối từng bản vá (lưới
     `endHistoryTransaction` giữ undo sạch) — nhưng khung + 4 tay nắm góc + tay xoay vẫn hiện: tám cửa không ăn. */
  console.log('─── B2. Lớp phủ trên hàng KHOÁ');
  {
    const S = useStore.getState;
    const hang = S().overlays.find((o) => o.id === TEXT_ID)?.trackId ?? 'ov1';
    await act(async () => {
      S().datCongTacTrack(hang, { locked: true });
    });
    await act(async () => {
      bamTrai(win, stage, { clientX: frameW * 0.9, clientY: frameH * 0.5 });
    });
    const truoc = S().overlays.find((o) => o.id === TEXT_ID)!;
    const u0 = S().undoStack.length;
    await act(async () => {
      keoTha(win, stage, cxText, cxText + 40, 4, cyText, { metaKey: true });
    });
    const sau = S().overlays.find((o) => o.id === TEXT_ID)!;
    check('hàng KHOÁ: cú nhấn trên lớp vẫn CHỌN nó (bảng Lớp phủ đọc được)', S().selectedOverlayId === TEXT_ID,
      `selected=${S().selectedOverlayId}`);
    check('hàng KHOÁ: kéo thân ⇒ vị trí KHÔNG đổi, undo +0',
      sau.positionX === truoc.positionX && sau.positionY === truoc.positionY && S().undoStack.length === u0,
      `x ${truoc.positionX}→${sau.positionX} · undo +${S().undoStack.length - u0}`);
    check('hàng KHOÁ: KHÔNG khung biến đổi, KHÔNG tay nắm',
      !host.querySelector('[data-overlay-frame]') && host.querySelectorAll('[data-overlay-handle]').length === 0,
      `khung ${!!host.querySelector('[data-overlay-frame]')} · tay ${host.querySelectorAll('[data-overlay-handle]').length}`);
    /* Con trỏ khi rê: 'move' trên một lớp không kéo được là lời hứa sai (rà B-T2, 25/09) — cùng luật thẻ trên thước. */
    const reChuot = async (): Promise<string> => {
      await act(async () => {
        stage.dispatchEvent(new win.MouseEvent('mousemove', { bubbles: true, cancelable: true, clientX: cxText, clientY: cyText }));
      });
      return (stage as HTMLElement).style.cursor;
    };
    const troKhoa = await reChuot();
    check('hàng KHOÁ: rê lên lớp ⇒ con trỏ KHÔNG phải «move»', troKhoa === '', `cursor=${JSON.stringify(troKhoa)}`);
    await act(async () => {
      S().datCongTacTrack(hang, { locked: false });
    });
    const troMo = await reChuot();
    check('[đối chứng] mở khoá ⇒ rê lên lớp ⇒ con trỏ «move»', troMo === 'move', `cursor=${JSON.stringify(troMo)}`);
    await act(async () => {
      bamTrai(win, stage, { clientX: cxText, clientY: cyText });
    });
    check('[đối chứng] mở khoá ⇒ chọn lại hiện khung + 4 tay nắm',
      !!host.querySelector(`[data-overlay-frame="${TEXT_ID}"]`) && host.querySelectorAll('[data-overlay-handle]').length === 4,
      `tay ${host.querySelectorAll('[data-overlay-handle]').length}`);
  }

  // ── C. Kéo tay nắm góc ⇒ fontSize đổi, có trần/sàn ───────────────────────────────────────
  console.log('─── C. Kéo tay nắm góc');
  const fsBefore = useStore.getState().overlays.find((o) => o.id === TEXT_ID)!.fontSize!;
  const se = host.querySelector('[data-overlay-handle="se"]') as HTMLElement | null;
  check('có tay nắm se', Boolean(se));
  if (!se) throw new Error('không có tay nắm — dừng sớm');
  const seX = parseFloat(se.style.left);
  const seY = parseFloat(se.style.top);
  check('tay nắm se có toạ độ', Number.isFinite(seX) && Number.isFinite(seY));
  const frameEl1 = host.querySelector('[data-overlay-frame]') as HTMLElement;
  const nwBefore = { x: parseFloat(frameEl1.style.left), y: parseFloat(frameEl1.style.top) };
  await act(async () => {
    keoTha(win, se, seX, seX + 60, 4, seY);
  });
  const fsAfter = useStore.getState().overlays.find((o) => o.id === TEXT_ID)!.fontSize!;
  check(`kéo góc ra xa ⇒ fontSize tăng (${fsBefore} → ${fsAfter})`, fsAfter > fsBefore);
  /* FC-12 (22/08): kéo góc se KHÔNG Shift ⇒ góc nw đứng yên ⇒ tâm dịch sang phải/xuống dưới
     (bản cũ neo tâm: positionX giữ 50 — chính là «chữ nở đều hai phía, lấn mép»). */
  {
    const ov = useStore.getState().overlays.find((o) => o.id === TEXT_ID)!;
    check(`kéo góc se (không Shift) ⇒ tâm dịch phải (positionX 50 → ${ov.positionX.toFixed(2)})`, ov.positionX > 50.05, `${ov.positionX}`);
    // Góc nw của hộp mới phải trùng góc nw của hộp lúc nắm (điểm neo đứng yên).
    const frameEl2 = host.querySelector('[data-overlay-frame]') as HTMLElement;
    const nwX = parseFloat(frameEl2.style.left);
    const nwY = parseFloat(frameEl2.style.top);
    check('góc nw (điểm neo) đứng yên sau cú kéo', gan(nwX, nwBefore.x, 0.6) && gan(nwY, nwBefore.y, 0.6), `nw ${nwBefore.x},${nwBefore.y} → ${nwX},${nwY}`);
  }
  // Trả về tâm 50/80 + cỡ cũ rồi kéo CÓ Shift: neo tâm như bản cũ.
  await act(async () => {
    useStore.getState().updateOverlay(TEXT_ID, { fontSize: fsBefore, positionX: 50, positionY: 80 });
  });
  {
    const seS = host.querySelector('[data-overlay-handle="se"]') as HTMLElement;
    await act(async () => {
      keoTha(win, seS, parseFloat(seS.style.left), parseFloat(seS.style.left) + 60, 4, parseFloat(seS.style.top), { shiftKey: true });
    });
    const ov = useStore.getState().overlays.find((o) => o.id === TEXT_ID)!;
    check('kéo góc CÓ Shift ⇒ fontSize tăng nhưng positionX/Y giữ nguyên (neo tâm)', ov.fontSize! > fsBefore && gan(ov.positionX, 50) && gan(ov.positionY, 80), `fs=${ov.fontSize} x=${ov.positionX} y=${ov.positionY}`);
  }
  // Tay nắm MÉP: kéo mép phải (e) ⇒ fontSize tăng, mép trái đứng yên, positionY không đổi.
  await act(async () => {
    useStore.getState().updateOverlay(TEXT_ID, { fontSize: fsBefore, positionX: 50, positionY: 80 });
  });
  {
    const edges = host.querySelectorAll('[data-overlay-edge]');
    check('có đúng 4 tay nắm mép [data-overlay-edge]', edges.length === 4, `đếm được ${edges.length}`);
    const eEl = host.querySelector('[data-overlay-edge="e"]') as HTMLElement;
    const frameEl3 = host.querySelector('[data-overlay-frame]') as HTMLElement;
    const leftBefore = parseFloat(frameEl3.style.left);
    await act(async () => {
      keoTha(win, eEl, parseFloat(eEl.style.left), parseFloat(eEl.style.left) + 40, 4, parseFloat(eEl.style.top));
    });
    const ov = useStore.getState().overlays.find((o) => o.id === TEXT_ID)!;
    const frameEl4 = host.querySelector('[data-overlay-frame]') as HTMLElement;
    check(`kéo mép e ⇒ fontSize tăng (${fsBefore} → ${ov.fontSize}), positionY giữ 80, tâm dịch phải`, ov.fontSize! > fsBefore && gan(ov.positionY, 80) && ov.positionX > 50.05, `fs=${ov.fontSize} x=${ov.positionX} y=${ov.positionY}`);
    check('kéo mép e ⇒ mép trái (neo) đứng yên', gan(parseFloat(frameEl4.style.left), leftBefore, 0.6), `${leftBefore} → ${frameEl4.style.left}`);
  }
  // HỘP CHỮ (HM-FC-19): lớp chữ ĐÃ có hộp ⇒ cùng cú kéo mép e đổi BỀ RỘNG HỘP, không phóng chữ; mép trái đứng yên.
  await act(async () => {
    useStore.getState().updateOverlay(TEXT_ID, { fontSize: fsBefore, positionX: 50, positionY: 80, hopRong: 300 });
  });
  {
    const eEl = host.querySelector('[data-overlay-edge="e"]') as HTMLElement;
    const leftA = parseFloat((host.querySelector('[data-overlay-frame]') as HTMLElement).style.left);
    await act(async () => {
      keoTha(win, eEl, parseFloat(eEl.style.left), parseFloat(eEl.style.left) + 40, 4, parseFloat(eEl.style.top));
    });
    const ov = useStore.getState().overlays.find((o) => o.id === TEXT_ID)!;
    const leftB = parseFloat((host.querySelector('[data-overlay-frame]') as HTMLElement).style.left);
    check(`HM-FC-19: lớp có hộp, kéo mép e ⇒ hộp nở (300 → ${ov.hopRong}), cỡ chữ GIỮ ${fsBefore}, mép trái đứng yên`,
      (ov.hopRong ?? 0) > 300 && ov.fontSize === fsBefore && gan(leftB, leftA, 0.6), `fs=${ov.fontSize} trái ${leftA} → ${leftB}`);
  }
  await act(async () => {
    useStore.getState().updateOverlay(TEXT_ID, { hopRong: undefined, tuCo: undefined });
  });
  await act(async () => {
    useStore.getState().updateOverlay(TEXT_ID, { fontSize: fsBefore, positionX: 50, positionY: 80 });
  });
  await act(async () => {
    keoTha(win, se, seX, seX + 100_000, 4, seY);
  });
  check('kéo góc quá xa ⇒ kẹp trần FONT_SIZE_MAX',
    useStore.getState().overlays.find((o) => o.id === TEXT_ID)!.fontSize === FONT_SIZE_MAX);
  // FC-12: «về tâm» giờ là về ĐIỂM NEO (góc nw của hộp) — kéo tay nắm se vào đúng góc nw ⇒ hệ
  // số 0 ⇒ kẹp sàn. (Bản cũ kéo về tâm; tâm giờ đã dịch theo cú kéo trước.)
  const se2 = host.querySelector('[data-overlay-handle="se"]') as HTMLElement;
  const nw2 = host.querySelector('[data-overlay-handle="nw"]') as HTMLElement;
  await act(async () => {
    keoTha(win, se2, parseFloat(se2.style.left), parseFloat(nw2.style.left), 4, parseFloat(nw2.style.top));
  });
  check('kéo góc về điểm neo ⇒ kẹp sàn FONT_SIZE_MIN',
    useStore.getState().overlays.find((o) => o.id === TEXT_ID)!.fontSize === FONT_SIZE_MIN,
    `fs=${useStore.getState().overlays.find((o) => o.id === TEXT_ID)!.fontSize}`);
  await act(async () => {
    useStore.getState().updateOverlay(TEXT_ID, { fontSize: DEFAULT_TEXT_FONT_SIZE, positionX: 50, positionY: 80 });
  });
  /* HM-FC-33: kênh CỠ của chữ đã có mốc ⇒ tay nắm ghi vào MỐC dưới đầu phát, cùng luật «một
     núm hai chế độ» của Inspector. Ghi vào `fontSize` lúc ấy là ghi vào trường chết — kéo góc mà chữ
     không nhúc nhích. (Mã trước mũi này, đo 24/09: fontSize 40 → 71, mốc không đổi.) */
  {
    await act(async () => {
      useStore.getState().setCurrentTime(1);
      useStore.getState().updateOverlay(TEXT_ID, { duongCong: { co: [{ tSec: 0, giaTri: 40 }, { tSec: 2, giaTri: 40 }] } });
    });
    const seM = host.querySelector('[data-overlay-handle="se"]') as HTMLElement;
    await act(async () => {
      keoTha(win, seM, parseFloat(seM.style.left), parseFloat(seM.style.left) + 60, 4, parseFloat(seM.style.top), { shiftKey: true });
    });
    const ov = useStore.getState().overlays.find((o) => o.id === TEXT_ID)!;
    const mocGiay1 = (ov.duongCong?.co ?? []).find((d) => Math.abs(d.tSec - 1) < 1e-6);
    check(`chữ có mốc cỡ ⇒ kéo góc ghi MỐC tại đầu phát (giây 1 ↦ ${mocGiay1?.giaTri}), fontSize giữ ${ov.fontSize}`,
      ov.fontSize === DEFAULT_TEXT_FONT_SIZE && !!mocGiay1 && mocGiay1.giaTri > 40, JSON.stringify(ov.duongCong?.co));
    await act(async () => {
      useStore.getState().updateOverlay(TEXT_ID, { duongCong: undefined, fontSize: DEFAULT_TEXT_FONT_SIZE, positionX: 50, positionY: 80 });
    });
  }

  // Ảnh: click chọn, kéo góc ⇒ heightPercent đổi.
  await act(async () => {
    bamTrai(win, stage, { clientX: cxImg, clientY: cyImg });
  });
  check('click trúng ảnh ⇒ chọn ảnh', useStore.getState().selectedOverlayId === IMG_ID,
    `selected=${useStore.getState().selectedOverlayId}`);
  const seImg = host.querySelector('[data-overlay-handle="se"]') as HTMLElement | null;
  check('ảnh cũng có tay nắm', Boolean(seImg));
  if (seImg) {
    const hpBefore = useStore.getState().overlays.find((o) => o.id === IMG_ID)!.heightPercent!;
    await act(async () => {
      keoTha(win, seImg, parseFloat(seImg.style.left), parseFloat(seImg.style.left) + 30, 4, parseFloat(seImg.style.top));
    });
    const hpAfter = useStore.getState().overlays.find((o) => o.id === IMG_ID)!.heightPercent!;
    check(`kéo góc ảnh ⇒ heightPercent tăng (${hpBefore} → ${hpAfter})`, hpAfter > hpBefore);
    check('heightPercent không vượt trần', hpAfter <= IMAGE_HEIGHT_MAX);
  }

  // ── D. Nháy đúp chữ ⇒ nonce tăng, không select-all ──────────────────────────────────────
  console.log('─── D. Nháy đúp chữ');
  const nonceBefore = useStore.getState().overlayInspectNonce;
  const ketQua = { mousedownBiChan: false };
  await act(async () => {
    ketQua.mousedownBiChan = nhayDup(win, stage, { clientX: cxText, clientY: cyText }).mousedownBiChan;
  });
  check('nháy đúp ⇒ overlayInspectNonce tăng',
    useStore.getState().overlayInspectNonce === nonceBefore + 1,
    `nonce ${nonceBefore} → ${useStore.getState().overlayInspectNonce}`);
  check('nháy đúp ⇒ chọn chữ', useStore.getState().selectedOverlayId === TEXT_ID);
  check('mousedown thứ hai bị preventDefault (không bôi xanh stage)', ketQua.mousedownBiChan);
  // Nháy đúp chỗ trống không được tăng nonce (không cướp double-click của stage).
  const nonce2 = useStore.getState().overlayInspectNonce;
  await act(async () => {
    nhayDup(win, stage, { clientX: frameW * 0.9, clientY: frameH * 0.5 });
  });
  check('nháy đúp chỗ trống ⇒ nonce đứng yên', useStore.getState().overlayInspectNonce === nonce2);

  // ── E. Inspector: cuộn tới + nháy, textarea và slider ghi store ─────────────────────────
  console.log('─── E. OverlayInspector');
  const host2 = win.document.createElement('div');
  win.document.body.appendChild(host2);
  const root2 = createRoot(host2);
  await act(async () => {
    useStore.getState().setSelectedOverlayId(null);
  });
  await act(async () => {
    root2.render(React.createElement(React.StrictMode, null, React.createElement(OverlayInspector)));
  });
  check('không chọn gì ⇒ Inspector không render', host2.childElementCount === 0);
  soCuon.length = 0;
  await act(async () => {
    useStore.getState().setSelectedOverlayId(TEXT_ID);
  });
  const card = host2.querySelector('[data-overlay-inspector]') as HTMLElement | null;
  check('chọn chữ ⇒ card Inspector hiện', Boolean(card));
  check('chọn ⇒ Inspector cuộn vào tầm nhìn (scrollIntoView)', soCuon.some((el) => card?.contains(el) || el === card));
  /* 05/09 (feedback R2 mục 1) — ĐẢO CHIỀU phép 21/08 «chọn ⇒ nháy viền (data-flash)»: cái nháy ấy là
     một viền trang trí có hẹn giờ quanh cả panel, nổ ở MỌI cú chọn; Đại ca bảo bỏ hẳn. Cuộn vào tầm
     nhìn (phép trên) là dấu hiệu còn lại. Ai cắm lại `data-flash` / `ring-*` vào Card là đỏ. */
  check('chọn ⇒ Inspector KHÔNG nháy viền hẹn giờ (không data-flash, không ring-2/ring-brand)',
    !card?.hasAttribute('data-flash') && !/\bring-(?:[1-9]|brand)\b/.test(card?.className ?? ''), card?.className ?? '');
  /* ── E0 · KHUÔN 04/09 (chiều) — CÙNG GIẢI PHẪU VỚI `BangThuocTinhClip` ─────────────────────
     Đại ca: «panel Clip đã mới rồi thì các panel của layer audio, Text, Overlay cũng phải theo».
     Hình dạng canh được trên jsdom: nhóm là khối chìm `bg-sunken` có tên (`data-overlay-nhom`),
     đúng thứ tự người dựng làm việc, và MỌI thanh trượt là primitive `Slider` (`.ds-range`) —
     không một `<input type="range">` trần nào. */
  {
    const nhom = [...host2.querySelectorAll('[data-overlay-nhom]')];
    const thuTu = nhom.map((n) => n.getAttribute('data-overlay-nhom')).join(' → ');
    // 16/09: mốc nằm cạnh từng thuộc tính; mặt nạ là nhóm riêng.
    // 24/09 (HM-FC-10): nhóm «Chuyển động» (preset Vào · Ra · Lặp) ngay sau Thời gian.
    // 24/09 (HM-FC-19): nhóm «Hộp chữ» (kiểu có sẵn · xuống dòng theo hộp · tự co) ngay sau Chữ.
    check('Inspector chữ chia nhóm theo thao tác',
      thuTu === 'noidung → chu → hopchu → vitri → thoigian → chuyendong → mask → hieuung', thuTu);
    check('Mốc X/Y nằm trong nhóm vị trí',
      host2.querySelectorAll('[data-overlay-nhom="vitri"] [data-overlay-moc]').length >= 2);
    check('mỗi nhóm là một khối chìm `bg-sunken` (cùng khuôn bảng Clip)', nhom.length > 0 && nhom.every((n) => n.className.includes('bg-sunken')));
    check('không nhóm nào lồng trong nhóm', host2.querySelector('[data-overlay-nhom] [data-overlay-nhom]') === null);
    const ranges = [...host2.querySelectorAll('input[type="range"]')];
    check('mọi thanh trượt trong Inspector là primitive Slider (.ds-range), không range trần',
      ranges.length > 0 && ranges.every((r) => r.className.includes('ds-range')),
      `${ranges.filter((r) => !r.className.includes('ds-range')).length} trần / ${ranges.length}`);
    const oVao = host2.querySelector('[data-overlay-start]') as HTMLInputElement | null;
    const oRa = host2.querySelector('[data-overlay-end]') as HTMLInputElement | null;
    check('nhóm Thời gian có ô Vào [data-overlay-start] và Ra [data-overlay-end]', oVao !== null && oRa !== null);
    /* Ô Vào/Ra ghi khi RỜI Ô (`key` theo store + defaultValue — cùng khuôn ô fade của bảng Clip):
       một số nửa chừng («1» trên đường tới «13») không được ghi thành độ dài âm. */
    const roiO = (o: HTMLInputElement, chu: string) => {
      goInput(win, o, chu);
      o.dispatchEvent(new win.FocusEvent('blur'));
      o.dispatchEvent(new win.Event('focusout', { bubbles: true }));
    };
    if (oVao && oRa) {
      await act(async () => {
        roiO(oVao, '2');
      });
      const ov1 = useStore.getState().overlays.find((o) => o.id === TEXT_ID)!;
      check('gõ Vào = 2 ⇒ startTime = 2, độ dài giữ nguyên', ov1.startTime === 2 && ov1.duration === 10, `start=${ov1.startTime} dur=${ov1.duration}`);
      await act(async () => {
        roiO(host2.querySelector('[data-overlay-end]') as HTMLInputElement, '9');
      });
      const ov2 = useStore.getState().overlays.find((o) => o.id === TEXT_ID)!;
      check('gõ Ra = 9 ⇒ duration = 7 (ra − vào)', ov2.startTime === 2 && Math.abs(ov2.duration - 7) < 1e-9, `start=${ov2.startTime} dur=${ov2.duration}`);
      await act(async () => {
        roiO(host2.querySelector('[data-overlay-end]') as HTMLInputElement, '1');
      });
      check('Ra ≤ Vào bị TỪ CHỐI — không ghi một độ dài âm', useStore.getState().overlays.find((o) => o.id === TEXT_ID)!.duration > 0);
      await act(async () => {
        useStore.getState().updateOverlay(TEXT_ID, { startTime: 0, duration: 10 });
      });
    }
  }
  const ta = host2.querySelector('textarea') as HTMLTextAreaElement | null;
  check('textarea hiện nội dung', ta?.value === 'XIN CHAO', `value=${ta?.value}`);
  if (ta) {
    await act(async () => {
      goInput(win, ta, 'KHUYEN MAI 50%');
    });
  }
  check('gõ textarea ⇒ text vào store',
    useStore.getState().overlays.find((o) => o.id === TEXT_ID)?.text === 'KHUYEN MAI 50%');
  const slider = host2.querySelector('input[type="range"][data-overlay-font-size]') as HTMLInputElement | null;
  check('có slider cỡ chữ [data-overlay-font-size]', Boolean(slider));
  check(`slider cỡ chữ max = FONT_SIZE_MAX`, slider?.max === String(FONT_SIZE_MAX), `max=${slider?.max}`);
  if (slider) {
    await act(async () => {
      goInput(win, slider, '120');
    });
  }
  check('kéo slider ⇒ fontSize vào store',
    useStore.getState().overlays.find((o) => o.id === TEXT_ID)?.fontSize === 120);
  // Nháy đúp từ stage ⇒ textarea được focus.
  await act(async () => {
    useStore.getState().requestOverlayInspect(TEXT_ID);
  });
  await act(async () => {
    await new Promise((r) => setTimeout(r, 30));
  });
  check('requestOverlayInspect ⇒ textarea được focus',
    win.document.activeElement === host2.querySelector('textarea'),
    `activeElement=<${win.document.activeElement?.tagName}>`);

  // ── E3. FC-2 mũi B8/B9: nhóm «Chuyển động» — đặt mốc, núm ghi vào mốc, gỡ mốc ────────────
  console.log('─── E3. FC-2: mốc đường cong trong Inspector');
  {
    const ovOf = () => useStore.getState().overlays.find((o) => o.id === TEXT_ID)!;
    const hangs = [...host2.querySelectorAll('[data-overlay-kenh]')].map((n) => n.getAttribute('data-overlay-kenh'));
    /* HM-FC-33: thêm `co` — cạnh thanh «Cỡ chữ», nhóm Chữ, đứng TRƯỚC nhóm vị trí. Nung được
       rồi mới bày (PNG vẽ ở đỉnh, ffmpeg thu theo hệ số — gate `check:cut:cochu`). */
    check('lớp phủ CHỮ bày ĐÚNG BỐN kênh (cỡ · x · y · độ mờ) — không có `xoay` (PNG vẽ sẵn nghiêng, góc động phải vẽ lại mỗi khung)',
      JSON.stringify(hangs) === JSON.stringify(['co', 'x', 'y', 'mo']), hangs.join(','));
    const nutX = host2.querySelector('[data-overlay-moc="x"]') as HTMLElement | null;
    check('mỗi kênh có một nút mốc', Boolean(nutX));

    // Đầu phát ở giây 2 của lớp phủ (lớp bắt đầu ở 0 trong fixture này).
    await act(async () => { useStore.getState().setCurrentTime(ovOf().startTime + 2); });
    const xTruoc = ovOf().positionX;
    await act(async () => { if (nutX) bamTrai(win, nutX); });
    const moc = useStore.getState().overlays.find((o) => o.id === TEXT_ID)!.duongCong?.x ?? [];
    check('bấm một lần ⇒ HAI mốc, không một (một mốc đơn là đường PHẲNG — nút sẽ không làm gì)',
      moc.length === 2, JSON.stringify(moc));
    check('mốc NEO ở giây 0 mang đúng giá trị TĨNH đang có (lớp không được nhảy đi đâu cả)',
      moc[0]?.tSec === 0 && moc[0]?.giaTri === xTruoc, `${JSON.stringify(moc[0])} vs ${xTruoc}`);

    const oX = host2.querySelector('[data-overlay-x]') as HTMLInputElement | null;
    await act(async () => {
      if (oX) {
        const setter = Object.getOwnPropertyDescriptor(win.HTMLInputElement.prototype, 'value')!.set!;
        setter.call(oX, '12');
        oX.dispatchEvent(new win.Event('input', { bubbles: true }));
      }
    });
    const sauKhiGo = useStore.getState().overlays.find((o) => o.id === TEXT_ID)!;
    check('kênh đã động ⇒ gõ vào ô X ghi vào MỐC dưới đầu phát, KHÔNG ghi vào `positionX`',
      sauKhiGo.positionX === xTruoc && (sauKhiGo.duongCong?.x ?? []).some((d) => d.tSec === 2 && d.giaTri === 12),
      `${sauKhiGo.positionX} · ${JSON.stringify(sauKhiGo.duongCong?.x)}`);

    const nutX2 = host2.querySelector('[data-overlay-moc="x"]') as HTMLElement | null;
    check('đầu phát đang đứng trên một mốc ⇒ nút đổi sang trạng thái ĐÃ BẤM (gỡ, không thêm)',
      nutX2?.getAttribute('aria-pressed') === 'true');
    await act(async () => { if (nutX2) bamTrai(win, nutX2); });
    check('gỡ mốc ⇒ còn một mốc ⇒ kênh bị bỏ hẳn (một chấm không làm gì không đáng ở lại con dấu)',
      useStore.getState().overlays.find((o) => o.id === TEXT_ID)!.duongCong === undefined,
      JSON.stringify(useStore.getState().overlays.find((o) => o.id === TEXT_ID)!.duongCong));

  }

  // ── E4. FC-2 mũi B5: bảng HÀNG + ô chọn hàng của Inspector ───────────────────────────────
  console.log('─── E4. FC-2: hàng trên thước (bảng hàng + ô chọn hàng)');
  {
    const { BangHang } = await import('../../src/cut/components/Timeline/BangHang');
    const host3 = win.document.createElement('div');
    win.document.body.appendChild(host3);
    const root3 = createRoot(host3);
    await act(async () => { root3.render(React.createElement(React.StrictMode, null, React.createElement(BangHang, { kind: 'overlay' as const }))); });

    const nutMo = host3.querySelector('[data-bang-hang-mo="overlay"]') as HTMLElement | null;
    check('lane lớp phủ có nút mở bảng hàng, và số trên nút = số hàng của họ ấy',
      !!nutMo && nutMo.textContent?.trim() === String(useStore.getState().tracks.filter((tr) => tr.kind === 'overlay').length),
      nutMo?.textContent ?? '(vắng)');
    /* MENU Ở TRONG PORTAL (13/09): mọi phép dưới đây hỏi `document`, không hỏi `host3` — menu
       không còn là con của cột nhãn lane, và đó chính là cả bản vá (cột ấy cắt nó). */
    const doc3 = win.document;
    check('menu CHƯA mở thì không có trong DOM', doc3.querySelector('[data-bang-hang-menu]') === null);
    await act(async () => { if (nutMo) bamTrai(win, nutMo); });
    const menuMo = doc3.querySelector('[data-bang-hang-menu="overlay"]') as HTMLElement | null;
    check('bấm ⇒ menu mở', !!menuMo);
    check('[Boss 13/09] menu KHÔNG nằm trong cột nhãn lane (portal ra body, `fixed`) — cột hẹp không cắt được nó',
      !!menuMo && !host3.contains(menuMo) && menuMo.parentElement === doc3.body && menuMo.className.includes('fixed'),
      menuMo ? `${menuMo.parentElement?.tagName} · ${menuMo.className}` : '(vắng)');
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    check('[soát chéo 13/09] mở menu ⇒ TIÊU ĐIỂM vào khung menu (menu ở cuối body, không thì Tab đi thẳng ra nút kế bên thước)',
      doc3.activeElement === doc3.querySelector('[data-bang-hang-menu="overlay"]'), `${doc3.activeElement?.tagName}`);
    check('menu `z-50` (không nổi trên hộp thoại mở sau nó)', !!menuMo && /\bz-50\b/.test(menuMo.className) && !/z-\[100\]/.test(menuMo.className), menuMo?.className);

    /* ĐẢO CHIỀU 11/09 TỐI. Phép cũ canh sự VẮNG MẶT của nút ẩn/câm, đúng chừng nào hai công tắc
       ấy chưa nối vào đường xuất. Nay chúng đã nối trọn ba cửa (thư viện lô + bốn cửa đọc con
       dấu · vòng vẽ + tiếng bed · chữ ký lô), nên nút phải CÓ — và phép này đổi thành canh nó
       thật sự ghi vào store. */
    const nutAn = doc3.querySelector('[data-bang-hang-an]') as HTMLElement | null;
    check('bảng hàng lớp phủ BÀY nút ẩn (đã nối trọn ba cửa)', Boolean(nutAn));
    await act(async () => { if (nutAn) bamTrai(win, nutAn); });
    check('bấm nút ẩn ⇒ `hidden` vào store',
      useStore.getState().tracks.some((tr) => tr.kind === 'overlay' && tr.hidden === true),
      JSON.stringify(useStore.getState().tracks.map((tr) => [tr.id, tr.hidden])));
    check('bấm MỘT nút TRONG menu không đóng menu (menu ở portal, phép «bấm ra ngoài» phải hỏi cả nó)',
      !!doc3.querySelector('[data-bang-hang-menu="overlay"]'));
    await act(async () => { if (nutAn) bamTrai(win, doc3.querySelector('[data-bang-hang-an]') as HTMLElement); });
    check('bấm lần nữa ⇒ hiện lại (công tắc, không phải cửa một chiều)',
      !useStore.getState().tracks.some((tr) => tr.hidden === true));

    const truocThem = useStore.getState().tracks.length;
    const nutThem = doc3.querySelector('[data-bang-hang-them="overlay"]') as HTMLElement | null;
    await act(async () => { if (nutThem) bamTrai(win, nutThem); });
    check('«Thêm một hàng» ⇒ store có thêm một hàng', useStore.getState().tracks.length === truocThem + 1);
    const idMoi = useStore.getState().tracks.find((tr) => tr.kind === 'overlay' && tr.id !== 'ov1')!.id;

    const nutKhoa = doc3.querySelector(`[data-bang-hang-khoa="${idMoi}"]`) as HTMLElement | null;
    await act(async () => { if (nutKhoa) bamTrai(win, nutKhoa); });
    check('nút khoá ⇒ hàng bị khoá trong store', useStore.getState().tracks.find((tr) => tr.id === idMoi)!.locked === true);
    check('nút khoá báo trạng thái bằng aria-pressed (đọc được bằng máy đọc màn hình)',
      (doc3.querySelector(`[data-bang-hang-khoa="${idMoi}"]`) as HTMLElement | null)?.getAttribute('aria-pressed') === 'true');
    await act(async () => { if (nutKhoa) bamTrai(win, doc3.querySelector(`[data-bang-hang-khoa="${idMoi}"]`) as HTMLElement); });
    /* ĐƯỜNG BÀN PHÍM: tiêu điểm đang ở nút mở ⇒ Escape đóng menu và trả tiêu điểm về ĐÚNG nút ấy. (Bấm
       chuột thì WebKit không focus nút, nên hợp đồng là «trả về chỗ đã giữ tiêu điểm trước khi mở» —
       cùng nếp `ContextMenu`; ca bàn phím là ca chỗ ấy chính là nút.) */
    await act(async () => { win.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
    const nutMoLai = host3.querySelector('[data-bang-hang-mo="overlay"]') as HTMLButtonElement | null;
    await act(async () => { nutMoLai?.focus(); });
    await act(async () => { nutMoLai?.click(); });
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    const vaoMenu = doc3.activeElement === doc3.querySelector('[data-bang-hang-menu="overlay"]');
    await act(async () => { win.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    check('bàn phím: nút có tiêu điểm → mở (tiêu điểm vào menu) → Escape ⇒ menu đóng VÀ tiêu điểm về đúng nút mở',
      vaoMenu && doc3.querySelector('[data-bang-hang-menu]') === null && doc3.activeElement === nutMoLai, `${vaoMenu} ${doc3.activeElement?.tagName} ${doc3.activeElement?.getAttribute('aria-label')}`);
    await act(async () => { const n = host3.querySelector('[data-bang-hang-mo="overlay"]') as HTMLElement | null; if (n) bamTrai(win, n); });
    await act(async () => { doc3.body.dispatchEvent(new win.MouseEvent('mousedown', { bubbles: true })); });
    check('bấm RA NGOÀI (body) ⇒ menu đóng', doc3.querySelector('[data-bang-hang-menu]') === null);
    /* SỐ HỌC ĐẶT CHỖ trên đúng hình ảnh Boss chụp: nút ở mép phải cột nhãn ~165 px (x 128…152),
       hàng lớp phủ gần đáy cửa sổ 1512×950, zoom 0,9, menu 256×220. Bản cũ canh mép PHẢI menu vào
       mép phải nút ⇒ mép trái menu ở 152 − 256 = −104 px: nửa menu ngoài cột. Phép dùng chung
       phải trả một hộp NẰM TRỌN trong cửa sổ và mép trái không lùi qua mép trái nút. */
    {
      const { datHopClip } = await import('../../src/cut/components/Timeline/popoverPlacement');
      const z = 0.9;
      const cho = datHopClip({ neo: { left: 128 * z, top: 840 * z, bottom: 864 * z }, hop: { rong: 256, cao: 220 }, cuaSo: { rong: 1512 * z, cao: 950 * z }, zoom: z, khe: 4 });
      check(`đặt chỗ menu hàng: trọn trong cửa sổ (left ${cho.left.toFixed(0)}, top ${cho.top.toFixed(0)}, lật ${cho.lat}) và không lùi qua mép trái nút`,
        cho.left >= 128 - 0.5 && cho.left + 256 <= 1512 - 8 && cho.top >= 8 && cho.top + 220 <= 950 - 8 && cho.lat === true, JSON.stringify(cho));
    }

    // ── Ô CHỌN HÀNG trong Inspector: cửa DUY NHẤT hiện có để chuyển lớp sang hàng khác ──────
    await act(async () => { useStore.getState().setSelectedOverlayId(TEXT_ID); });
    const oHang = host2.querySelector('[data-overlay-hang]') as HTMLSelectElement | null;
    check('có từ HAI hàng ⇒ Inspector bày ô chọn hàng (một hàng thì ô ấy vô nghĩa và không hiện)',
      !!oHang && oHang.options.length === 2, `${oHang?.options.length ?? 0} lựa chọn`);
    await act(async () => {
      if (oHang) {
        const setter = Object.getOwnPropertyDescriptor(win.HTMLSelectElement.prototype, 'value')!.set!;
        setter.call(oHang, idMoi);
        oHang.dispatchEvent(new win.Event('change', { bubbles: true }));
      }
    });
    check('chọn hàng khác ⇒ `trackId` vào store',
      useStore.getState().overlays.find((o) => o.id === TEXT_ID)!.trackId === idMoi,
      String(useStore.getState().overlays.find((o) => o.id === TEXT_ID)!.trackId));

    /* TRẢ FIXTURE VỀ CHỖ CŨ, không qua lịch sử — các khối dưới đây khẳng định những điều về
       `overlays` mà một hàng thừa (và một lớp nằm trên nó) sẽ làm lệch. Cùng lẽ với tiền đề cỡ
       chữ của khối J: ghi thẳng ra thay vì dựa vào một cú undo gộp nhầm. */
    await act(async () => {
      root3.unmount();
      /* Dọn về BA HÀNG MẶC ĐỊNH, không lọc theo id: lọc phụ thuộc vào `idMoi` còn đúng, mà một
         khối chèn thêm ở giữa sau này là nó hết đúng — và hàng thừa ấy cộng 44 px vào lane, làm
         khối K đỏ vì một lý do chẳng dính dáng gì tới nó. */
      useStore.setState({
        tracks: tracksMacDinh(),
        overlays: useStore.getState().overlays.map((o) => ({ ...o, trackId: undefined })),
      } as never);
    });
    host3.remove();
  }

  // ── E5. Lớp hiệu chỉnh (13/09): núm MỊN DA trên bảng lớp ghi store, và khung xem nhận được ─────
  console.log('─── E5. Lớp hiệu chỉnh: nhóm Da ghi store · khung xem đọc lớp');
  {
    const { BangLopDieuChinh } = await import('../../src/cut/components/BangLopDieuChinh');
    const { lopXemThuTaiGiay } = await import('../../src/cut/components/xemThuMau');
    const ADJ = 'ov-adj-e5';
    /* Khối này KHÔNG được để lại dấu: các khối dưới giả định đúng lớp đang chọn (thêm/xoá lớp đổi
       vùng chọn). Ghi lại rồi trả về — cùng nếp «trả fixture về chỗ cũ» của khối E4. */
    const chonTruoc = useStore.getState().selectedOverlayId;
    await act(async () => {
      useStore.getState().addOverlay({ id: ADJ, type: 'adjust', startTime: 0, duration: 10, positionX: 50, positionY: 50, opacity: 1 });
    });
    const host5 = win.document.createElement('div');
    win.document.body.appendChild(host5);
    const root5 = createRoot(host5);
    await act(async () => { root5.render(React.createElement(React.StrictMode, null, React.createElement(BangLopDieuChinh, { overlayId: ADJ }))); });
    const oDa = [...host5.querySelectorAll('input[type="range"][data-adjust-da]')].map((n) => n.getAttribute('data-adjust-da'));
    check('bảng lớp hiệu chỉnh bày ĐỦ ba núm da theo thứ tự `KHOA_MIN_DA` (mịn · đều màu · trắng)', JSON.stringify(oDa) === JSON.stringify(['min', 'deu', 'trang']), oDa.join(','));
    const nutMin = host5.querySelector('input[type="range"][data-adjust-da="min"]') as HTMLInputElement | null;
    if (nutMin) await act(async () => { goInput(win, nutMin, '45'); });
    const ovAdj = () => useStore.getState().overlays.find((o) => o.id === ADJ)!;
    check('kéo «Mịn da» của lớp ⇒ `da.min = 45` vào store', ovAdj().da?.min === 45, JSON.stringify(ovAdj().da));
    const seg0 = { id: 'seg-e5', startTime: 0, endTime: 10, timelineStart: 0, tag: 'e5', isRetained: true, overlayIds: [ADJ], musicIds: [] } as never;
    const tren = lopXemThuTaiGiay([ovAdj()], [], [seg0], 3);
    check('khung xem nhận lớp CHỈ có da (không núm màu, không LUT) — trước 13/09 lớp ấy là «rỗng»', tren.length === 1 && tren[0].da?.min === 45, JSON.stringify(tren));
    if (nutMin) await act(async () => { goInput(win, nutMin, '0'); });
    check('kéo về 0 ⇒ khoá `da` bỏ hẳn (lớp chưa đụng da giữ con dấu cũ)', ovAdj().da === undefined, JSON.stringify(ovAdj().da));
    await act(async () => {
      root5.unmount();
      useStore.getState().deleteOverlay(ADJ);
      useStore.getState().setSelectedOverlayId(chonTruoc);
    });
    host5.remove();
  }

  // ── E2. FC-11: kiểu chữ caption trong Inspector ghi store ───────────────────────────────
  console.log('─── E2. FC-11: màu chữ / pill / họ chữ');
  {
    const ovOf = () => useStore.getState().overlays.find((o) => o.id === TEXT_ID)!;
    const swatchVang = host2.querySelector('[data-colour-row="text"] [data-colour-swatch="#fde047"]') as HTMLElement | null;
    check('có dải ô màu chữ', Boolean(swatchVang));
    await act(async () => {
      if (swatchVang) bamTrai(win, swatchVang);
    });
    check('bấm ô vàng ⇒ color = #fde047', ovOf().color === '#fde047', `color=${ovOf().color}`);
    check('ô vàng mang aria-pressed=true, ô trắng false',
      (host2.querySelector('[data-colour-row="text"] [data-colour-swatch="#fde047"]') as HTMLElement)?.getAttribute('aria-pressed') === 'true' &&
        (host2.querySelector('[data-colour-row="text"] [data-colour-swatch="#ffffff"]') as HTMLElement)?.getAttribute('aria-pressed') === 'false');
    const fontBtns = host2.querySelectorAll('[data-caption-font] button');
    check('SegmentedControl họ chữ có 3 nấc', fontBtns.length === 3, `${fontBtns.length}`);
    await act(async () => {
      bamTrai(win, fontBtns[2]); // script
    });
    check('bấm Script ⇒ fontFamily = script', ovOf().fontFamily === 'script', `${ovOf().fontFamily}`);
    const opacityBefore = host2.querySelector('[data-caption-pill-opacity]');
    check('pill đang bật ⇒ có slider độ mờ pill', Boolean(opacityBefore));
    const pillSwatch = host2.querySelector('[data-colour-row="pill"] [data-colour-swatch="#be123c"]') as HTMLElement;
    await act(async () => {
      bamTrai(win, pillSwatch);
    });
    check('bấm ô pill đỏ ⇒ pillColor = #be123c', ovOf().pillColor === '#be123c', `${ovOf().pillColor}`);
    await act(async () => {
      goInput(win, host2.querySelector('[data-caption-pill-opacity]') as HTMLInputElement, '40');
    });
    check('kéo slider pill ⇒ pillOpacity = 0.4', Math.abs((ovOf().pillOpacity ?? -1) - 0.4) < 1e-9, `${ovOf().pillOpacity}`);
    const toggle = host2.querySelector('[data-caption-pill-toggle]') as HTMLElement;
    await act(async () => {
      bamTrai(win, toggle);
    });
    check('tắt pill ⇒ pill = false và slider độ mờ ẩn', ovOf().pill === false && !host2.querySelector('[data-caption-pill-opacity]'), `pill=${ovOf().pill}`);
    // Hộp chữ trên stage không đổi khi đổi kiểu (hình học caption độc lập màu/pill) — hộp chọn vẫn hiện.
    check('khung chọn trên stage vẫn hiện sau khi đổi kiểu', Boolean(host.querySelector('[data-overlay-frame]')));
    await act(async () => {
      useStore.getState().updateOverlay(TEXT_ID, { pill: true, color: '#ffffff', fontFamily: 'sans', pillColor: undefined, pillOpacity: undefined });
    });
  }

  // ── G. Click pill overlay trên timeline ⇒ selected ──────────────────────────────────────
  console.log('─── G. Pill overlay trên timeline');
  await act(async () => {
    useStore.getState().setSelectedOverlayId(null);
  });
  const host3 = win.document.createElement('div');
  win.document.body.appendChild(host3);
  const root3 = createRoot(host3);
  await act(async () => {
    root3.render(React.createElement(React.StrictMode, null, React.createElement(Timeline)));
  });
  const pill = host3.querySelector(`[data-overlay-id="${IMG_ID}"]`) as HTMLElement | null;
  check('pill overlay ảnh lên DOM ([data-overlay-id])', Boolean(pill));
  if (pill) {
    await act(async () => {
      bamTrai(win, pill, { clientX: 10, clientY: 10 });
    });
    check('click pill ⇒ selectedOverlayId', useStore.getState().selectedOverlayId === IMG_ID,
      `selected=${useStore.getState().selectedOverlayId}`);
  }

  // ── I. FC-12: mũi tên dịch overlay đang chọn (1% / Shift 5%), qua HOOK PHÍM THẬT ──────────
  console.log('─── I. FC-12: nudge overlay bằng mũi tên');
  {
    const { nudgeOverlayPosition } = await import('../../src/cut/hooks/overlayNudge');
    check('hàm thuần: ArrowRight ⇒ +1% X', JSON.stringify(nudgeOverlayPosition({ positionX: 50, positionY: 80 }, 'ArrowRight', false)) === JSON.stringify({ positionX: 51, positionY: 80 }));
    check('hàm thuần: Shift+ArrowUp ⇒ -5% Y', JSON.stringify(nudgeOverlayPosition({ positionX: 50, positionY: 80 }, 'ArrowUp', true)) === JSON.stringify({ positionX: 50, positionY: 75 }));
    check('hàm thuần: chạm mép 100 ⇒ null (không ghi lịch sử rỗng)', nudgeOverlayPosition({ positionX: 100, positionY: 80 }, 'ArrowRight', false) === null);
    check('hàm thuần: kẹp 0 khi bước Shift vượt mép', nudgeOverlayPosition({ positionX: 3, positionY: 80 }, 'ArrowLeft', true)?.positionX === 0);

    // Nhánh phím hoàn chỉnh với store THẬT (hook chỉ gọi `nudgeSelectedOverlay` rồi consume).
    const { nudgeSelectedOverlay } = await import('../../src/cut/hooks/overlayNudge');
    await act(async () => { useStore.getState().updateOverlay(TEXT_ID, { positionX: 50, positionY: 80 }); });
    await act(async () => { useStore.getState().setSelectedOverlayId(null); });
    let tieuThu = false as boolean;
    await act(async () => { tieuThu = nudgeSelectedOverlay(useStore.getState(), 'ArrowRight', false); });
    const ovKhongChon = useStore.getState().overlays.find((o) => o.id === TEXT_ID)!;
    check('không chọn overlay ⇒ không tiêu thụ phím (mũi tên vẫn là bước khung), overlay đứng yên', tieuThu === false && ovKhongChon.positionX === 50);
    await act(async () => { useStore.getState().setSelectedOverlayId(TEXT_ID); });
    const lichSuTruoc = useStore.getState().undoStack.length;
    await act(async () => {
      nudgeSelectedOverlay(useStore.getState(), 'ArrowRight', false);
      nudgeSelectedOverlay(useStore.getState(), 'ArrowRight', false);
      tieuThu = nudgeSelectedOverlay(useStore.getState(), 'ArrowDown', true);
    });
    const ovSau = useStore.getState().overlays.find((o) => o.id === TEXT_ID)!;
    check('chọn overlay ⇒ →→ + Shift↓ ⇒ X 52, Y 85, phím được tiêu thụ', tieuThu === true && ovSau.positionX === 52 && ovSau.positionY === 85, `x=${ovSau.positionX} y=${ovSau.positionY}`);
    check('ba cú bấm liên tiếp gộp thành tối đa MỘT bước undo (tag overlay:<id>, cùng cửa sổ coalesce)', useStore.getState().undoStack.length <= lichSuTruoc + 1, `undo ${lichSuTruoc} → ${useStore.getState().undoStack.length}`);
    await act(async () => { useStore.getState().undo(); });
    const ovUndo = useStore.getState().overlays.find((o) => o.id === TEXT_ID)!;
    check('⌘Z một lần ⇒ về (50, 80)', ovUndo.positionX === 50 && ovUndo.positionY === 80, `x=${ovUndo.positionX} y=${ovUndo.positionY}`);
    await act(async () => { useStore.getState().setSelectedOverlayId(null); });
  }

  // ── H. FC-08: chọn overlay/nhạc xoá CẢ vùng chọn nhiều clip ─────────────────────────────
  console.log('─── H. Chọn overlay xoá vùng chọn nhiều (FC-08)');
  {
    const stH = useStore.getState();
    const clipId = stH.segments[0].id;
    await act(async () => { stH.setSelectedSegmentId(clipId); });
    check('tiền đề: chọn clip ⇒ selectedSegmentIds=[clip], anchor=clip', useStore.getState().selectedSegmentIds.length === 1 && useStore.getState().selectionAnchorId === clipId);
    await act(async () => { useStore.getState().setSelectedOverlayId(TEXT_ID); });
    const sauOv = useStore.getState();
    check('setSelectedOverlayId ⇒ selectedSegmentIds rỗng + anchor null', sauOv.selectedSegmentIds.length === 0 && sauOv.selectionAnchorId === null && sauOv.selectedSegmentId === null, `ids=${sauOv.selectedSegmentIds.length} anchor=${sauOv.selectionAnchorId}`);
    await act(async () => { useStore.getState().setSelectedSegmentId(clipId); });
    await act(async () => { useStore.getState().requestOverlayInspect(TEXT_ID); });
    check('requestOverlayInspect cũng xoá vùng chọn', useStore.getState().selectedSegmentIds.length === 0 && useStore.getState().selectionAnchorId === null);
    await act(async () => { useStore.getState().setSelectedSegmentId(clipId); });
    await act(async () => { useStore.getState().setSelectedMusicTrackId('nhac-gia'); });
    check('setSelectedMusicTrackId cũng xoá vùng chọn', useStore.getState().selectedSegmentIds.length === 0 && useStore.getState().selectionAnchorId === null);
    await act(async () => { useStore.getState().setSelectedMusicTrackId(null); });
    await act(async () => { useStore.getState().setSelectedOverlayId(null); });
  }

  /* ── J. FC-11 lát 3 (viền · bóng · canh lề) + FC-12 XOAY ─────────────────────────────────
   *
   * Đây là lát cuối của bộ chữ Fast Cut, và nó chạm vào đúng chỗ dễ nói dối nhất: HÌNH HỌC. Ba
   * điều được canh, theo đúng thứ tự chúng có thể gãy:
   *   J1. Hàm thuần xoay — chuẩn hoá góc, hộp bao, xoay điểm, nấc 15°, tay nắm đi theo góc.
   *   J2. HỘP nới ra vì viền/bóng — cùng số mà rasteriser cấp thêm cho PNG; và VẮNG hai trường
   *       ấy thì hộp phải bằng ĐÚNG công thức cũ, không lệch một phần nghìn pixel.
   *   J3. Cử chỉ thật trên DOM: tay nắm xoay có mặt, kéo nó đổi `rotationDeg`, Shift ăn nấc 15°,
   *       khung chọn nghiêng theo, và hit-test bấm trúng CHỮ nghiêng chứ không trúng hộp bao.
   *   J4. Bốn cửa mới của Inspector ghi được vào store.
   */
  console.log('─── J. FC-12 xoay + FC-11 lát 3 (viền/bóng/canh lề)');
  {
    const {
      normaliseRotation, rotationOf, snapRotation, rotatedSize, rotatePoint, angleDeg,
      rotationFromDrag, stageHandlePoint, rotateHandlePoint, ROTATE_HANDLE_GAP,
      captionInkBleed, captionPad, captionLineOffsetX, captionStyleOf, overlayBox,
      estimateTextWidth, hitTestBoxes, resizeAnchored, scaledStrokeWidth,
      CAPTION_SHADOW_BLUR_RATIO, CAPTION_SHADOW_OFFSET_RATIO, STROKE_WIDTH_MAX,
    } = stageMod;

    // J1 ── hàm thuần
    check('normaliseRotation: 370 ⇒ 10, -190 ⇒ 170, 180 ⇒ -180, NaN ⇒ 0',
      normaliseRotation(370) === 10 && normaliseRotation(-190) === 170 && normaliseRotation(180) === -180 && normaliseRotation(NaN) === 0);
    check('normaliseRotation(-0) cho ĐÚNG 0 (digest không đổi vì dấu âm của số 0)',
      Object.is(normaliseRotation(-0), 0));
    check('rotationOf: vắng trường ⇒ 0', rotationOf({}) === 0 && rotationOf({ rotationDeg: 30 }) === 30);
    check('snapRotation nấc 15: 22 ⇒ 15, 23 ⇒ 30', snapRotation(22) === 15 && snapRotation(23) === 30);
    check('rotatePoint(deg 0) trả về ĐÚNG điểm cũ (phép đồng nhất, không sai số)',
      JSON.stringify(rotatePoint(3, 7, 1, 1, 0)) === JSON.stringify({ x: 3, y: 7 }));
    {
      const p = rotatePoint(10, 0, 0, 0, 90); // 90° thuận kim đồng hồ, y hướng xuống
      check('rotatePoint 90°: (10,0) ⇒ (0,10)', gan(p.x, 0, 1e-9) && gan(p.y, 10, 1e-9), JSON.stringify(p));
    }
    check('rotatedSize(deg 0) y nguyên', JSON.stringify(rotatedSize(200, 100, 0)) === JSON.stringify({ w: 200, h: 100 }));
    {
      const s45 = rotatedSize(200, 100, 45);
      const cho = (200 + 100) * Math.SQRT1_2;
      check('rotatedSize 45° = công thức rotw/roth của FFmpeg ((w+h)/√2 khi 45°)',
        gan(s45.w, cho, 1e-9) && gan(s45.h, cho, 1e-9), JSON.stringify(s45));
      const s90 = rotatedSize(200, 100, 90);
      check('rotatedSize 90° ⇒ đảo cạnh (100×200)', gan(s90.w, 100, 1e-9) && gan(s90.h, 200, 1e-9));
    }
    check('angleDeg: sang phải = 0°, xuống dưới = 90°',
      angleDeg(0, 0, 5, 0) === 0 && angleDeg(0, 0, 0, 5) === 90);
    {
      const centre = { x: 0, y: 0 };
      // Nắm ở 12h (-90°), kéo tới 1h30 (-45°) ⇒ +45°.
      const d = rotationFromDrag(centre, { x: 10, y: -10 }, -90, 0, false);
      check('rotationFromDrag cộng dồn từ góc lúc nắm: 12h → chéo phải-trên = +45°', d === 45, `${d}`);
      const dSnap = rotationFromDrag(centre, { x: 10 * Math.tan((20 * Math.PI) / 180), y: -10 }, -90, 0, true);
      check('rotationFromDrag + Shift: 20° ⇒ nấc 15°', dSnap === 15, `${dSnap}`);
    }
    {
      const box = { x: 100, y: 100, w: 100, h: 40, rotationDeg: 0 };
      check('stageHandlePoint(se) khi chưa xoay = góc dưới-phải',
        JSON.stringify(stageHandlePoint(box, 'se')) === JSON.stringify({ x: 200, y: 140 }));
      const p90 = stageHandlePoint({ ...box, rotationDeg: 90 }, 'se');
      // Tâm (150,120); góc se (200,140) xoay 90° ⇒ (150-20, 120+50) = (130, 170).
      check('stageHandlePoint(se) khi xoay 90° đi theo hộp', gan(p90.x, 130, 1e-9) && gan(p90.y, 170, 1e-9), JSON.stringify(p90));
      const rh = rotateHandlePoint(box);
      check('tay nắm xoay nằm phía TRÊN mép trên, thẳng tâm ngang',
        gan(rh.x, 150, 1e-9) && gan(rh.y, 100 - ROTATE_HANDLE_GAP, 1e-9), JSON.stringify(rh));
      // Caption sát đỉnh stage: nút phải LẬT XUỐNG DƯỚI, không thì nó nằm ngoài vùng nhìn.
      const sat = { x: 100, y: 2, w: 100, h: 40, rotationDeg: 0 };
      check('hộp sát đỉnh stage ⇒ rotateHandleBelow = true', stageMod.rotateHandleBelow(sat) === true);
      check('hộp bình thường ⇒ nút vẫn ở trên', stageMod.rotateHandleBelow(box) === false);
      const rhDuoi = rotateHandlePoint(sat, ROTATE_HANDLE_GAP, true);
      check('lật xuống ⇒ nút nằm dưới mép dưới đúng một khoảng hở, vẫn thẳng tâm ngang',
        gan(rhDuoi.x, 150, 1e-9) && gan(rhDuoi.y, 2 + 40 + ROTATE_HANDLE_GAP, 1e-9), JSON.stringify(rhDuoi));
    }

    // J2 ── viền/bóng nới hộp; VẮNG thì hộp y hệt công thức cũ
    check('captionInkBleed: không viền không bóng ⇒ 0', captionInkBleed(40, 0, false) === 0);
    check('captionInkBleed: viền 6px ⇒ 3 (nửa bề dày, vì strokeText kẻ đều hai bên)',
      captionInkBleed(40, 6, false) === 3);
    check('captionInkBleed: bóng ⇒ fs·(lệch+nhoè)',
      gan(captionInkBleed(40, 0, true), 40 * (CAPTION_SHADOW_OFFSET_RATIO + CAPTION_SHADOW_BLUR_RATIO), 1e-9));
    check('captionPad(fs) không bleed = ĐÚNG hai số cũ',
      JSON.stringify(captionPad(40)) === JSON.stringify({ padX: 40 * (14 / 24), padY: 40 * (6 / 24) }));
    check('captionLineOffsetX: center ⇒ 0; left ⇒ -nửa phần chênh; right ⇒ +nửa',
      captionLineOffsetX('center', 50, 100) === 0 && captionLineOffsetX('left', 50, 100) === -25 && captionLineOffsetX('right', 50, 100) === 25);
    check('captionStyleOf vắng hết ⇒ viền 0, không bóng, canh giữa (hành vi lịch sử)',
      captionStyleOf({}).strokeWidth === 0 && captionStyleOf({}).shadow === false && captionStyleOf({}).align === 'center');
    check('captionStyleOf kẹp viền quá trần', captionStyleOf({ strokeWidth: 999 }).strokeWidth === STROKE_WIDTH_MAX);
    check('scaledStrokeWidth theo tỉ lệ khung (4px@720 trên khung 1440 ⇒ 8px)',
      scaledStrokeWidth(4, 2) === 8);
    {
      const frame = { x: 0, y: 0, width: 1280, height: 720 }; // tỉ lệ 1 với khung chuẩn 720
      const co = { id: 'j1', type: 'text' as const, text: 'ABC', startTime: 0, duration: 5, positionX: 50, positionY: 50, fontSize: 40, opacity: 1 };
      const doChu = (fs: number) => estimateTextWidth('ABC', fs);
      const bTron = overlayBox(co, frame, doChu, null)!;
      check('[bất biến] overlay KHÔNG viền/bóng: hộp = công thức cũ từng pixel',
        gan(bTron.h, 40 + 2 * (40 * (6 / 24)), 1e-12) && gan(bTron.w, doChu(40) + 2 * (40 * (14 / 24)), 1e-12),
        `${bTron.w}×${bTron.h}`);
      check('overlay chưa xoay ⇒ box.rotationDeg = 0', bTron.rotationDeg === 0);
      const bVien = overlayBox({ ...co, strokeWidth: 6 }, frame, doChu, null)!;
      check('viền 6px nới hộp thêm 3px MỖI phía (đúng bleed, để PNG không cắt cụt nét ngoài)',
        gan(bVien.w - bTron.w, 6, 1e-9) && gan(bVien.h - bTron.h, 6, 1e-9), `${bVien.w - bTron.w} / ${bVien.h - bTron.h}`);
      const bBong = overlayBox({ ...co, shadow: true }, frame, doChu, null)!;
      check('bóng cũng nới hộp (vệt bóng nằm ngoài thân chữ)', bBong.h > bTron.h && bBong.w > bTron.w);
      check('tâm hộp KHÔNG đổi khi nới (viền/bóng nở đối xứng, centreExpr khỏi biết)',
        gan(bVien.x + bVien.w / 2, bTron.x + bTron.w / 2, 1e-9) && gan(bVien.y + bVien.h / 2, bTron.y + bTron.h / 2, 1e-9));

      // Hit-test trên overlay XOAY: điểm nằm trong hộp bao nhưng ngoài chữ phải TRƯỢT.
      const vuong = { id: 'j2', type: 'image' as const, x: 100, y: 100, w: 100, h: 100, rotationDeg: 45 };
      check('hit-test xoay 45°: tâm vẫn trúng', hitTestBoxes([vuong], 150, 150)?.id === 'j2');
      check('hit-test xoay 45°: GÓC của hộp chưa xoay nay đã ở ngoài hình thoi ⇒ trượt',
        hitTestBoxes([vuong], 104, 104) === null);
      check('hit-test không xoay: đúng góc ấy vẫn trúng (đối chứng — phép thử phân biệt được)',
        hitTestBoxes([{ ...vuong, rotationDeg: 0 }], 104, 104)?.id === 'j2');

      // resizeAnchored có góc xoay: điểm neo (góc nw ĐÃ XOAY) phải đứng yên trên stage.
      const hopR = { x: 600, y: 500, w: 80, h: 40 };
      const ovR = { type: 'text' as const, fontSize: 40, positionX: 50, positionY: (520 / 720) * 100 };
      const neoStage = rotatePoint(hopR.x, hopR.y, hopR.x + hopR.w / 2, hopR.y + hopR.h / 2, 90);
      // Con trỏ ĐÃ XOAY 90° tương ứng với (760,540) của hệ chưa xoay ⇒ hệ số 2, y như bản không xoay.
      const troR = rotatePoint(760, 540, hopR.x + hopR.w / 2, hopR.y + hopR.h / 2, 90);
      const pR = resizeAnchored(ovR, hopR, frame, 'se', troR, { rotationDeg: 90 })!;
      check('resizeAnchored có góc: cùng hệ số phóng như khi không xoay (fontSize 80)', pR.fontSize === 80, JSON.stringify(pR));
      {
        const cxMoi = frame.x + (pR.positionX! / 100) * frame.width;
        const cyMoi = frame.y + (pR.positionY! / 100) * frame.height;
        // Góc nw của hộp MỚI, xoay 90° quanh tâm mới, phải trùng điểm neo cũ trên stage.
        const nwMoi = rotatePoint(cxMoi - 80, cyMoi - 40, cxMoi, cyMoi, 90);
        check('resizeAnchored có góc: điểm neo (góc nw đã xoay) ĐỨNG YÊN trên stage',
          gan(nwMoi.x, neoStage.x, 1e-6) && gan(nwMoi.y, neoStage.y, 1e-6),
          `neo ${JSON.stringify(neoStage)} → ${JSON.stringify(nwMoi)}`);
      }
    }

    // J3 ── cử chỉ thật trên stage
    await act(async () => {
      useStore.getState().updateOverlay(TEXT_ID, { rotationDeg: 0, positionX: 50, positionY: 80, strokeWidth: undefined, shadow: undefined, align: undefined });
    });
    await act(async () => {
      useStore.getState().setSelectedOverlayId(TEXT_ID);
    });
    const nutXoay = host.querySelector('[data-overlay-rotate]') as HTMLElement | null;
    check('có tay nắm XOAY [data-overlay-rotate]', Boolean(nutXoay));
    check('tay nắm góc vẫn đúng 4, tay nắm mép vẫn đúng 4 (nút xoay không lẫn vào)',
      host.querySelectorAll('[data-overlay-handle]').length === 4 && host.querySelectorAll('[data-overlay-edge]').length === 4);
    if (nutXoay) {
      const khung = host.querySelector('[data-overlay-frame]') as HTMLElement;
      const bx = parseFloat(khung.style.left);
      const by = parseFloat(khung.style.top);
      const bw = parseFloat(khung.style.width);
      const bh = parseFloat(khung.style.height);
      const cx = bx + bw / 2;
      const cy = by + bh / 2;
      const R = cy - (by - ROTATE_HANDLE_GAP); // tâm → nút xoay
      /* ĐẶT LẠI CỠ CHỮ VỀ MẶC ĐỊNH, KHÔNG QUA LỊCH SỬ — tiền đề TƯỜNG MINH của phép ngay dưới
         («xoay KHÔNG đụng cỡ chữ»). Khối E ở trên kéo slider cỡ chữ lên 120 và không trả lại;
         tới trước 11/09 phép này vẫn xanh nhờ một TAI NẠN: cú `undo()` của khối I lùi một bước
         lịch sử mà bước ấy đã GỘP cả lần đổi cỡ chữ (cùng thẻ `overlay:<id>`, cùng cửa sổ gộp).
         Chèn bất cứ thao tác nào mang thẻ khác vào giữa — hai cú đặt/gỡ mốc của khối E3 mang thẻ
         `moc:<id>:<kênh>` chẳng hạn — là chuỗi gộp đứt và phép này đỏ vì một lý do chẳng dính
         dáng gì tới phép xoay. `setState` thẳng chứ không `updateOverlay`: một lượt ghi có lịch
         sử lại gộp được với chính cú kéo ngay sau, và khi đó phép «một cú kéo = MỘT bước undo»
         sẽ đếm cả nó. */
      await act(async () => {
        useStore.setState({
          overlays: useStore.getState().overlays.map((o) => (o.id === TEXT_ID ? { ...o, fontSize: DEFAULT_TEXT_FONT_SIZE } : o)),
        } as never);
      });
      const lichSuTruoc = useStore.getState().undoStack.length;
      // Nắm ở 12h rồi kéo NGANG sang phải đúng R ⇒ con trỏ ở chéo trên-phải ⇒ +45°.
      await act(async () => {
        keoTha(win, nutXoay, cx, cx + R, 4, by - ROTATE_HANDLE_GAP);
      });
      const sauXoay = useStore.getState().overlays.find((o) => o.id === TEXT_ID)!;
      check(`kéo tay nắm xoay ⇒ rotationDeg 0 → 45 (${sauXoay.rotationDeg})`, sauXoay.rotationDeg === 45, `${sauXoay.rotationDeg}`);
      check('xoay KHÔNG đụng vị trí và cỡ (chỉ một trường đổi)',
        gan(sauXoay.positionX, 50) && gan(sauXoay.positionY, 80) && sauXoay.fontSize === DEFAULT_TEXT_FONT_SIZE,
        `x=${sauXoay.positionX} y=${sauXoay.positionY} fs=${sauXoay.fontSize}`);
      check('một cú kéo xoay = MỘT bước undo', useStore.getState().undoStack.length - lichSuTruoc === 1,
        `chênh ${useStore.getState().undoStack.length - lichSuTruoc}`);
      const khungNghieng = host.querySelector('[data-overlay-frame]') as HTMLElement;
      check('khung chọn nghiêng theo (transform rotate)', khungNghieng.style.transform.includes('rotate(45deg)'), khungNghieng.style.transform);
      check('khung chọn mang data-overlay-rotation để đọc được từ ngoài', khungNghieng.getAttribute('data-overlay-rotation') === '45');

      // Shift ⇒ nấc 15°: về 0 rồi kéo một quãng ứng với 20°.
      await act(async () => {
        useStore.getState().updateOverlay(TEXT_ID, { rotationDeg: 0 });
      });
      const nut2 = host.querySelector('[data-overlay-rotate]') as HTMLElement;
      await act(async () => {
        keoTha(win, nut2, cx, cx + R * Math.tan((20 * Math.PI) / 180), 4, by - ROTATE_HANDLE_GAP, { shiftKey: true });
      });
      check('giữ Shift ⇒ góc ăn nấc 15° (kéo 20° ra 15°)',
        useStore.getState().overlays.find((o) => o.id === TEXT_ID)!.rotationDeg === 15,
        `${useStore.getState().overlays.find((o) => o.id === TEXT_ID)!.rotationDeg}`);
      await act(async () => {
        useStore.getState().updateOverlay(TEXT_ID, { rotationDeg: 0 });
      });
    }

    // J4 ── bốn cửa mới của Inspector
    const ovOf = () => useStore.getState().overlays.find((o) => o.id === TEXT_ID)!;
    const oXoay = host2.querySelector('[data-overlay-rotation]') as HTMLInputElement | null;
    check('Inspector có ô số độ [data-overlay-rotation]', Boolean(oXoay));
    if (oXoay) {
      await act(async () => {
        goInput(win, oXoay, '-30');
      });
      check('gõ -30 vào ô số ⇒ rotationDeg = -30', ovOf().rotationDeg === -30, `${ovOf().rotationDeg}`);
      await act(async () => {
        goInput(win, oXoay, '999');
      });
      check('gõ 999 ⇒ kẹp về trần 180', ovOf().rotationDeg === 180, `${ovOf().rotationDeg}`);
      await act(async () => {
        useStore.getState().updateOverlay(TEXT_ID, { rotationDeg: 0 });
      });
    }
    check('chưa chỉnh viền ⇒ KHÔNG có ô màu viền (chỉ hiện khi bề dày > 0)',
      !host2.querySelector('[data-colour-row="stroke"]'));
    const slVien = host2.querySelector('[data-caption-stroke-width]') as HTMLInputElement | null;
    check('có slider bề dày viền [data-caption-stroke-width]', Boolean(slVien));
    if (slVien) {
      check('thang viền tới STROKE_WIDTH_MAX', slVien.max === String(STROKE_WIDTH_MAX), `max=${slVien.max}`);
      await act(async () => {
        goInput(win, slVien, '4');
      });
      check('kéo slider viền ⇒ strokeWidth = 4', ovOf().strokeWidth === 4, `${ovOf().strokeWidth}`);
      check('viền > 0 ⇒ ô màu viền hiện ra', Boolean(host2.querySelector('[data-colour-row="stroke"]')));
      const oTrang = host2.querySelector('[data-colour-row="stroke"] [data-colour-swatch="#ffffff"]') as HTMLElement;
      await act(async () => {
        bamTrai(win, oTrang);
      });
      check('bấm ô viền trắng ⇒ strokeColor = #ffffff', ovOf().strokeColor === '#ffffff', `${ovOf().strokeColor}`);
    }
    const congTacBong = host2.querySelector('[data-caption-shadow-toggle]') as HTMLElement | null;
    check('có công tắc bóng [data-caption-shadow-toggle]', Boolean(congTacBong));
    if (congTacBong) {
      await act(async () => {
        bamTrai(win, congTacBong);
      });
      check('bật bóng ⇒ shadow = true', ovOf().shadow === true, `${ovOf().shadow}`);
    }
    const nutCanh = host2.querySelectorAll('[data-caption-align] button');
    check('có 3 nấc canh lề [data-caption-align]', nutCanh.length === 3, `${nutCanh.length}`);
    if (nutCanh.length === 3) {
      check('mặc định đang ở nấc GIỮA (hành vi lịch sử)', nutCanh[1].getAttribute('aria-pressed') === 'true');
      await act(async () => {
        bamTrai(win, nutCanh[0]);
      });
      check('bấm canh trái ⇒ align = left', ovOf().align === 'left', `${ovOf().align}`);
    }
    // Trả overlay về nguyên trạng để mục nào chạy sau (nếu thêm) không thừa hưởng kiểu chữ này.
    await act(async () => {
      useStore.getState().updateOverlay(TEXT_ID, {
        rotationDeg: undefined, strokeWidth: undefined, strokeColor: undefined, shadow: undefined, align: undefined,
      });
    });
  }

  /* ── Z. UI ZOOM ≠ 1 (24/08): stage phải CHIA toạ độ/kích thước cho uiZoomOf ────────────────
   *
   * §P-5 of `docs/BAY-CHUNG.md` inside VideoPlayer: every pointer path (scrub, drag/trim/blade)
   * divides by uiZoomOf, and stagePoint/measureStage must too. Otherwise, at 80% an overlay near the
   * right/bottom edge is NEVER reachable («clicking the text does nothing»), dragging makes the text lag
   * behind the pointer, and the stage is multiplied by zoom twice (at 120–150% its edges get clipped by
   * overflow-hidden). A gate that runs only at zoom 1 is blind to this.
   *
   * Z = 0.5, not the app's 0.8: 0.5 is EXACT in binary, so rect×z then ÷z rounds back bit for bit;
   * 0.8 accumulates floating-point error and makes measureStage's Math.floor() flicker by 1px — a
   * randomly red gate is worse than no gate (§P-9 of `docs/BAY-CHUNG.md`). The rule is linear
   * in z, so one z ≠ 1 is enough.
   */
  console.log('─── Z. Stage dưới UI zoom ≠ 1 (chia uiZoomOf)');
  {
    await act(async () => {
      root.unmount();
    });
    // Trạng thái xác định cho màn zoom: chữ về góc PHẢI-DƯỚI khung — vùng mà stage không chia
    // zoom không thể với tới (pointer tối đa chỉ đạt z×S trong hệ layout).
    await act(async () => {
      useStore.getState().updateOverlay(TEXT_ID, {
        text: 'XIN CHAO', fontSize: DEFAULT_TEXT_FONT_SIZE, positionX: 85, positionY: 90,
      });
      useStore.getState().setSelectedOverlayId(null);
    });
    UI_ZOOM = 0.5;
    const hostZ = win.document.createElement('div');
    win.document.body.appendChild(hostZ);
    rootZ = createRoot(hostZ);
    await act(async () => {
      rootZ!.render(React.createElement(React.StrictMode, null, React.createElement(VideoPlayer)));
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });
    const stageZ = hostZ.querySelector('[data-overlay-stage]') as HTMLElement | null;
    check('stage (zoom 0,5) lên DOM', Boolean(stageZ));
    if (!stageZ) throw new Error('không có stage ở màn zoom — dừng sớm');
    const zW = parseFloat(stageZ.style.width);
    const zH = parseFloat(stageZ.style.height);
    // (c) measureStage phải chia rect cho z TRƯỚC khi trừ 10: canvasDim là pixel LAYOUT, không
    // được co giãn theo zoom (không chia thì ở 0,5 stage chỉ còn nửa cỡ pane cho phép).
    check(
      `measureStage chia zoom ⇒ canvasDim y như zoom 1 (${zW.toFixed(1)}×${zH.toFixed(1)} vs ${frameW.toFixed(1)}×${frameH.toFixed(1)})`,
      gan(zW, frameW, 0.6) && gan(zH, frameH, 0.6),
      `${zW}×${zH}`,
    );
    // (a) click tại toạ độ CLIENT = z × (tâm chữ layout) phải chọn được chữ sát mép phải/đáy.
    const cZx = zW * 0.85;
    const cZy = zH * 0.9;
    await act(async () => {
      bamTrai(win, stageZ, { clientX: cZx * UI_ZOOM, clientY: cZy * UI_ZOOM });
    });
    check(
      'click (client đã nhân zoom) trúng chữ sát mép phải/đáy ⇒ chọn được',
      useStore.getState().selectedOverlayId === TEXT_ID,
      `selected=${useStore.getState().selectedOverlayId}`,
    );
    // (b) kéo thân dx = −40px CLIENT ⇒ dịch chuyển LAYOUT = −40/z px ⇒ positionX đổi theo QUÃNG
    // NHÌN THẤY của con trỏ (chuột và chữ đi cùng nhau), không phải z× quãng ấy.
    const truocZ = useStore.getState().overlays.find((o) => o.id === TEXT_ID)!;
    await act(async () => {
      // ⌘: đo phép chia zoom, không đo đường gióng (HM-FC-05) — xem khối B.
      keoTha(win, stageZ, cZx * UI_ZOOM, cZx * UI_ZOOM - 40, 4, cZy * UI_ZOOM, { metaKey: true });
    });
    const sauZ = useStore.getState().overlays.find((o) => o.id === TEXT_ID)!;
    const mongDoiX = truocZ.positionX + (-40 / UI_ZOOM / zW) * 100;
    check(
      `kéo thân −40px client ⇒ positionX ${truocZ.positionX} → ${mongDoiX.toFixed(2)} (chia zoom)`,
      gan(sauZ.positionX, mongDoiX, 0.1),
      `thực tế ${sauZ.positionX}`,
    );
    check('kéo dưới zoom không đổi positionY', gan(sauZ.positionY, truocZ.positionY, 0.1));
    UI_ZOOM = 1;
  }

  // ── K. Cột nhãn track cao theo SỐ HÀNG overlay như lane (24/08) ─────────────────────────
  console.log('─── K. Nhãn Overlay cao theo số hàng như lane');
  {
    /* Từ 19/08 lane Overlay xếp NHIỀU HÀNG (overlayRows) nhưng hàng nhãn bên cột trái từng kẹt
       `h-12` một-hàng: rowCount ≥ 2 là cả cột nhãn lệch 44px/hàng thừa — chữ «Audio» + nút thêm
       nhạc nằm ngang lane video. Hai bên phải đọc CHUNG một biểu thức, và ở dạng inline style
       để jsdom đo được (class Tailwind không đo được — chính là lỗ mà gate cũ không thấy).
       TEXT_ID và IMG_ID cùng startTime 0 ⇒ rowCount = 2. */
    /* TIỀN ĐỀ TƯỜNG MINH: đúng ba hàng mặc định. Từ mũi B6 mỗi HÀNG chiếm ít nhất một dòng trên
       lane, nên một hàng thừa do khối trước để lại là +44 px và khối này đỏ vì chuyện của người
       khác. Ghi thẳng ra thay vì tin vào phần dọn của khối trước — cùng bài học với tiền đề cỡ
       chữ của khối J. */
    await act(async () => { useStore.setState({ tracks: tracksMacDinh() } as never); });
    const nhan = () => host3.querySelector('[data-lane-label="overlay"]') as HTMLElement | null;
    const lane = () => host3.querySelector('[data-lane="overlay"]') as HTMLElement | null;
    check('có nhãn + lane overlay ([data-lane-label]/[data-lane])', Boolean(nhan()) && Boolean(lane()));
    check('TIỀN ĐỀ: đúng MỘT hàng lớp phủ (từ mũi B6 mỗi hàng chiếm ít nhất một dòng, nên một hàng thừa là +44px)',
      useStore.getState().tracks.filter((tr) => tr.kind === 'overlay').length === 1,
      JSON.stringify(useStore.getState().tracks.map((tr) => tr.id + ':' + tr.kind)));
    check('2 overlay trùng giờ ⇒ lane 2 hàng = 92px', lane()?.style.height === '92px', `lane=${lane()?.style.height}`);
    check(
      '[tái hiện] nhãn Overlay cao ĐÚNG bằng lane (92px, không kẹt h-12=48px)',
      nhan()?.style.height === '92px',
      `nhãn=${nhan()?.style.height || '(class Tailwind, không có inline style)'}`,
    );
    /* ═══ PHÉP THỬ NÀY ĐÃ ĐỔI HỢP ĐỒNG NGÀY 05/09 — GHI RÕ VÌ SAO ═══════════════════════════
       Bản cũ dời ảnh ra SAU chữ (12 > 0+10) rồi đòi lane THU VỀ 1 hàng (48px): đó là hợp đồng
       của phép xếp hàng THAM LAM THEO `startTime` — hai overlay không trùng giờ thì chung một
       hàng. Lỗi 2.4 của Đại ca chính là hợp đồng ấy: «Thứ tự lớp hiện bị quyết định SAI bởi thời
       điểm bắt đầu trên timeline… Vị trí trên timeline KHÔNG được ngầm quyết định z-order.»
       Từ nay MỘT HÀNG LÀ MỘT LỚP (xem `xepHangOverlay`), nên dời ảnh đi chỗ khác KHÔNG còn gộp
       hàng — và đó là điều kiện để kéo–thả đổi thứ tự chồng có nghĩa.

       ĐIỀU KHỐI K THẬT SỰ CANH VẪN NGUYÊN VẸN và vẫn được đo ở đây: NHÃN bên cột trái phải cao
       ĐÚNG BẰNG lane, ở mọi số hàng — đó là lỗi 24/08 («chữ Audio nằm ngang lane video»), không
       phải chuyện overlay có được gộp hàng hay không. */
    await act(async () => {
      useStore.getState().updateOverlay(IMG_ID, { startTime: 12 });
    });
    check(
      '2 lớp KHÔNG trùng giờ ⇒ VẪN 2 hàng (thời điểm bắt đầu không còn quyết thứ tự chồng)',
      lane()?.style.height === '92px',
      `lane=${lane()?.style.height}`,
    );
    check(
      '[tái hiện 24/08] nhãn Overlay vẫn cao ĐÚNG bằng lane khi số hàng đổi',
      nhan()?.style.height === lane()?.style.height,
      `nhãn=${nhan()?.style.height} lane=${lane()?.style.height}`,
    );
    await act(async () => {
      useStore.getState().updateOverlay(IMG_ID, { startTime: 0 });
    });
  }

  // ── L. packTimeline × thanh nguồn PROVISIONAL (24/08) ───────────────────────────────────
  console.log('─── L. Dồn khít không đè thanh nguồn provisional');
  {
    /* Ghim fix packTimeline/packTimelineByArrayOrder (useStore): pack là BỐ CỤC thuần nên phải
       tiến con trỏ theo bề rộng thanh được VẼ (displayDuration) — thanh nguồn chưa probe
       (endTime 0) vẽ 60s nhưng segmentDuration chỉ là sàn 0,2s: cộng 0,2 là mọi thứ sau bị vẽ
       ĐÈ lên 59,8s còn lại của thanh, huỷ đúng chủ ý contentEnd của nhánh append. Ca thật: máy
       không có ffprobe (đúng ca thanh provisional sinh ra để phục vụ), nạp 2 nguồn, magnet
       (BẬT sẵn) pack ở cú kéo/toggle đầu tiên.
       Nằm ở gate stage vì phân vùng file 24/08 — verify-source-bar-magnet.ts thuộc mũi khác;
       khi hết chia vùng có thể dời sang đó cho đúng nhà. */
    await act(async () => {
      useStore.getState().clearAll();
    });
    await act(async () => {
      useStore.getState().setSourceRef(A);
      useStore.getState().loadSourceClip(A.name, 0); // probe chưa trả ⇒ provisional (endTime 0)
    });
    // Bọc act vì Timeline (host3) vẫn đang gắn và subscribe store — ghi trần là React cằn nhằn
    // «not wrapped in act» che mất dòng ĐỎ thật.
    let idB: string | null = null;
    await act(async () => {
      idB = useStore.getState().addSourceEntry({ path: '/tmp/nguon-B.mp4', name: 'nguon-B.mp4', sizeBytes: 222 });
    });
    check('addSourceEntry nguồn B trả id', typeof idB === 'string', String(idB));
    await act(async () => {
      useStore.getState().loadSourceClip('nguon-B.mp4', 0, { append: true, sourceId: idB! });
    });
    const barsTruoc = useStore.getState().segments.filter((sg) => !sg.isGroup);
    check(
      'tiền đề: 2 thanh provisional, B nối sau ở 60s (displayDuration của nhánh append)',
      barsTruoc.length === 2 && barsTruoc[1].timelineStart === 60 && barsTruoc.every((sg) => sg.endTime === 0),
      JSON.stringify(barsTruoc.map((sg) => [sg.timelineStart, sg.endTime])),
    );
    // Cú pack đầu tiên: tắt/bật magnet — «Magnet on» gọi đúng packTimeline như kéo-thả/xoá clip.
    await act(async () => {
      useStore.getState().toggleMainTrackMagnet();
    });
    await act(async () => {
      useStore.getState().toggleMainTrackMagnet();
    });
    const barsSau = useStore.getState().segments.filter((sg) => !sg.isGroup);
    check(
      '[tái hiện] pack tiến con trỏ theo bề VẼ: B ở 60s, KHÔNG bị dồn về 0,2s đè lên thanh A',
      barsSau.length === 2 && barsSau[0].timelineStart === 0 && barsSau[1].timelineStart === 60,
      JSON.stringify(barsSau.map((sg) => sg.timelineStart)),
    );
  }

  await act(async () => {
    rootZ?.unmount();
    root2.unmount();
    root3.unmount();
  });

  /* ══════════════════════════════════════════════════════════════════════════════════════════
   * W · FC-06 (06/09) — KHUNG BIẾN ĐỔI CHỈ HIỆN KHI CHỌN CHỦ ĐỘNG, VÀ NÓ KHÔNG PHẢI STROKE
   * ══════════════════════════════════════════════════════════════════════════════════════════
   * ĐẠI CA NÊU: «thêm Overlay Text hoặc Image là bounding box tự xuất hiện dù chưa chủ động click
   * chọn. Khung hiện tại chưa đẹp; viền trắng trông giống stroke của nội dung.»
   *
   * PHÉP THỬ ĐI ĐÚNG ĐƯỜNG `Timeline` ĐI, không đi tắt: `addOverlay(...)` rồi NGAY trong cùng
   * nhịp gọi `setSelectedOverlayId(id)` (đường thêm ẢNH) hay `requestOverlayInspect(id)` (đường
   * thêm CHỮ). Gọi tắt một mình `addOverlay` là bỏ qua đúng cái mắt xích đã đẻ ra bệnh.
   *
   * PHÉP NGHỊCH ĐÃ CHẠY THẬT: cho `setSelectedOverlayId` bật `khungOverlayHien: id !== null` vô
   * điều kiện (tức nguyên trạng bản 2.3, nơi khung chỉ đọc `selectedOverlayId`) ⇒ 4 đỏ ở W.
   */
  console.log('─── W. FC-06: thêm ≠ chọn; khung gọn theo §Q9, không viền trắng');
  {
    /* SÂN RIÊNG: mục Z đã unmount `root`, và các mục trước để lại 2 overlay ở những chỗ mà cú
       bấm của W có thể trúng nhầm. Nên W dựng player của chính nó và dọn sạch làn overlay, rồi
       trả lại y nguyên — không mục nào sau đây được thừa hưởng một sân đã bị W xới. */
    const overlaysCu = useStore.getState().overlays;
    useStore.getState().setSelectedOverlayId(null);
    useStore.setState({ overlays: [] } as never);
    const hostW = win.document.createElement('div');
    win.document.body.appendChild(hostW);
    const rootW = createRoot(hostW);
    await act(async () => { rootW.render(React.createElement(React.StrictMode, null, React.createElement(VideoPlayer))); });
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    const host = hostW;
    const stage = hostW.querySelector('[data-overlay-stage]') as HTMLElement;
    check('W0 sân riêng của W lên DOM', Boolean(stage));
    const frameW = parseFloat(stage.style.width);
    const frameH = parseFloat(stage.style.height);
    const NEW_IMG = 'ov-w-anh';
    const NEW_TXT = 'ov-w-chu';

    /* W1 · ĐƯỜNG THÊM ẢNH — addOverlay + setSelectedOverlayId, y như Timeline. */
    await act(async () => {
      useStore.getState().addOverlay({
        id: NEW_IMG, type: 'image', text: 'logo-moi.png', contentUrl: 'blob:http://localhost/logo2',
        startTime: 0, duration: 10, positionX: 65, positionY: 35, heightPercent: 18, opacity: 1,
      } as never);
      useStore.getState().setSelectedOverlayId(NEW_IMG);
    });
    check('W1a thêm ẢNH ⇒ inspector CÓ lớp để nói tới (selectedOverlayId đã đặt)',
      useStore.getState().selectedOverlayId === NEW_IMG, `${useStore.getState().selectedOverlayId}`);
    check('W1b …nhưng KHÔNG có khung biến đổi nào trên stage (nguyên văn FC-06)',
      host.querySelector('[data-overlay-frame]') === null,
      host.querySelector('[data-overlay-frame]')?.getAttribute('data-overlay-frame') ?? '');
    check('W1c …và cũng không tay nắm nào (góc · mép · xoay)',
      host.querySelectorAll('[data-overlay-handle], [data-overlay-edge], [data-overlay-rotate]').length === 0,
      String(host.querySelectorAll('[data-overlay-handle], [data-overlay-edge], [data-overlay-rotate]').length));
    check('W1d lớp mới VẪN nằm trên stage (hiện trong preview, chỉ là chưa có khung)',
      useStore.getState().overlays.some((o) => o.id === NEW_IMG));

    /* W2 · ĐƯỜNG THÊM CHỮ — addOverlay + requestOverlayInspect (C-08 bung sidebar). */
    await act(async () => {
      useStore.getState().addOverlay({
        id: NEW_TXT, type: 'text', text: '', startTime: 0, duration: 10,
        positionX: 50, positionY: 60, fontSize: 40, color: '#ffffff', opacity: 1,
        strokeWidth: 3, strokeColor: '#000000',
      } as never);
      useStore.getState().requestOverlayInspect(NEW_TXT);
    });
    check('W2a thêm CHỮ (đường requestOverlayInspect) ⇒ cũng KHÔNG mọc khung',
      host.querySelector('[data-overlay-frame]') === null);

    /* W3 · CHỌN CHỦ ĐỘNG trên stage ⇒ khung hiện. Bấm đúng tâm lớp chữ vừa thêm. */
    await act(async () => {
      bamTrai(win, stage, { clientX: frameW * 0.5, clientY: frameH * 0.6 });
    });
    check('W3a bấm lên lớp trên khung xem ⇒ chọn nó', useStore.getState().selectedOverlayId === NEW_TXT,
      `${useStore.getState().selectedOverlayId}`);
    const khung = host.querySelector('[data-overlay-frame]') as HTMLElement | null;
    check('W3b …và KHUNG HIỆN RA (chọn chủ động là cửa duy nhất)', Boolean(khung));
    check('W3c đủ bộ tay cầm: 4 góc + 4 mép + 1 xoay + 1 vạch nối',
      host.querySelectorAll('[data-overlay-handle]').length === 4 &&
        host.querySelectorAll('[data-overlay-edge]').length === 4 &&
        host.querySelectorAll('[data-overlay-rotate]').length === 1 &&
        host.querySelectorAll('[data-overlay-rotate-line]').length === 1,
      `${host.querySelectorAll('[data-overlay-handle]').length}/${host.querySelectorAll('[data-overlay-edge]').length}/${host.querySelectorAll('[data-overlay-rotate]').length}/${host.querySelectorAll('[data-overlay-rotate-line]').length}`);

    /* W4 · HÌNH DẠNG — ngôn ngữ dùng chung §Q9, và cái viền trắng phải BIẾN MẤT. */
    check('W4a khung là viền BRAND 1 px (`border` chứ không `border-2`), bo `rounded-nub`',
      /\bborder-brand\b/.test(khung?.className ?? '') && /(^|\s)border(\s|$)/.test(khung?.className ?? '') &&
        !/\bborder-2\b/.test(khung?.className ?? '') && /\brounded-nub\b/.test(khung?.className ?? ''),
      khung?.className ?? '');
    check('W4b KHÔNG còn vòng trắng `shadow-[0_0_0_1px_rgba(255,255,255,…)]` (cái bị đọc nhầm là stroke)',
      !/rgba\(255,\s*255,\s*255/.test(khung?.className ?? '') && !/rgba\(255,\s*255,\s*255/.test(khung?.getAttribute('style') ?? ''),
      `${khung?.className} | ${khung?.getAttribute('style')}`);
    const tayGoc = host.querySelector('[data-overlay-handle="nw"]') as HTMLElement | null;
    check(`W4c tay nắm góc TRÒN ${stageMod.CO_TAY_NAM} px, nền surface + viền brand 1 px + shadow-flat (cùng khuôn canvas Design)`,
      /\brounded-full\b/.test(tayGoc?.className ?? '') && /\bbg-surface\b/.test(tayGoc?.className ?? '') &&
        /\bborder-brand\b/.test(tayGoc?.className ?? '') && !/\bborder-2\b/.test(tayGoc?.className ?? '') &&
        /\bshadow-flat\b/.test(tayGoc?.className ?? '') &&
        tayGoc?.style.width === `${stageMod.CO_TAY_NAM}px` && tayGoc?.style.height === `${stageMod.CO_TAY_NAM}px`,
      `${tayGoc?.className} | ${tayGoc?.style.width}`);
    const tayMep = host.querySelector('[data-overlay-edge="n"] span') as HTMLElement | null;
    check(`W4d tay nắm MÉP là THANH ${stageMod.DAI_THANH_MEP}×${stageMod.DAY_THANH_MEP} đặc brand — hình khác hẳn tay nắm góc`,
      /\bbg-brand\b/.test(tayMep?.className ?? '') &&
        tayMep?.style.width === `${stageMod.DAI_THANH_MEP}px` && tayMep?.style.height === `${stageMod.DAY_THANH_MEP}px`,
      `${tayMep?.className} | ${tayMep?.style.width}×${tayMep?.style.height}`);
    check('W4e mọi mảnh của lớp điều khiển dùng TOKEN, không một hex nào gõ tay',
      Array.from(host.querySelectorAll('[data-overlay-frame], [data-overlay-handle], [data-overlay-edge], [data-overlay-rotate], [data-overlay-rotate-line]'))
        .every((e) => !/#[0-9a-f]{3,8}|rgba?\(/i.test((e as HTMLElement).getAttribute('style') ?? '')));

    /* W5 · BỎ CHỌN ⇒ khung mất, NỘI DUNG VÀ STROKE THẬT KHÔNG SUY SUYỂN. */
    const truoc = JSON.stringify(useStore.getState().overlays.find((o) => o.id === NEW_TXT));
    await act(async () => { useStore.getState().setSelectedOverlayId(null); });
    check('W5a bỏ chọn ⇒ khung và tám tay nắm biến mất',
      host.querySelector('[data-overlay-frame]') === null &&
        host.querySelectorAll('[data-overlay-handle], [data-overlay-edge], [data-overlay-rotate]').length === 0);
    check('W5b …còn lớp thì KHÔNG đổi một trường nào (stroke thật, chữ, vị trí, cỡ đều nguyên)',
      JSON.stringify(useStore.getState().overlays.find((o) => o.id === NEW_TXT)) === truoc);

    /* W6 · CHỌN LẠI ĐÚNG LỚP VỪA THÊM — dấu «vừa thêm» là MỘT LẦN, không được nuốt mãi. */
    await act(async () => { useStore.getState().setSelectedOverlayId(NEW_IMG); });
    check('W6 chọn lại chính lớp vừa thêm (qua lane/danh sách) ⇒ khung HIỆN — dấu «vừa thêm» chỉ tiêu một lần',
      host.querySelector(`[data-overlay-frame="${NEW_IMG}"]`) !== null);

    /* W7 · KHÔNG ĐI VÀO FILE XUẤT. Khung là DOM; đường xuất là ffmpeg dựng từ `resolveClipAddIns`,
       không đọc một pixel nào của màn hình. Cái DUY NHẤT ở đây có thể lọt vào file là canvas
       overlay — nên phép này khẳng định vòng vẽ ấy KHÔNG vẽ khung/tay nắm. */
    const { readFileSync } = await import('node:fs');
    const { dirname, resolve: giai } = await import('node:path');
    const { fileURLToPath } = await import('node:url');
    const APP = giai(dirname(fileURLToPath(import.meta.url)), '..', '..');
    const nguonPlayer = readFileSync(giai(APP, 'src/cut/components/VideoPlayer.tsx'), 'utf8');
    check('W7a vòng vẽ canvas không có `strokeRect` nào (khung không thể lọt vào pixel)',
      !nguonPlayer.includes('strokeRect'));
    check('W7b khung + tay nắm đều là `<div>`/`<span>` DOM mang `data-overlay-*`, không phải lệnh vẽ',
      (host.querySelector('[data-overlay-frame]') as HTMLElement | null)?.tagName === 'DIV');

    await act(async () => { useStore.getState().setSelectedOverlayId(null); });
    await act(async () => { rootW.unmount(); });
    hostW.remove();
    useStore.setState({ overlays: overlaysCu } as never);
  }

  /* ══════════════════════════════════════════════════════════════════════════════════════════
   * V. VÒNG VẼ BÁM HỘP THẬT — «rời workspace rồi quay lại, ảnh/chữ xé mảnh» (04/09 chiều)
   * ══════════════════════════════════════════════════════════════════════════════════════════
   * BỆNH ĐẠI CA BÁO: chèn một overlay ảnh/chữ, sang workspace khác (hay dời đầu phát sang một
   * nguồn khác) rồi quay lại — overlay trên khung xem hiện ra XÉ MẢNH/NHÂN ĐÔI, khung chọn DOM
   * vẫn đúng chỗ, và bấm một cái là vẽ lại đúng.
   *
   * NGUYÊN NHÂN ĐO ĐƯỢC (chính khối này, chạy trên mã cũ): vòng vẽ lấy khổ bộ đệm từ
   * `canvas.clientWidth` ĐÚNG MỘT LẦN rồi ngủ. Lúc workspace vừa hiện lại, hộp CSS còn 0 (stage
   * chưa đo xong; và class `transition-all` của khung mất 150 ms mới tới cỡ thật) — bản cũ ghi
   * `Math.max(1, …)` nên bộ đệm bị đặt về **1×1**, vẽ trọn một lượt overlay bằng toạ độ
   * `frameRect` cỡ thật vào tấm 1×1 ấy, rồi NGỦ. CSS kéo tấm 1×1 phình ra cỡ khung ⇒ đúng cái
   * ảnh Đại ca chụp. Số đo trên mã cũ: **4/4 lượt vẽ ở bộ đệm 1×1, kể cả lượt `drawImage`**, và
   * **0 lượt vẽ mới** sau khi hộp đạt cỡ thật (không state nào đổi ⇒ không ai gọi dậy).
   *
   * HAI HỢP ĐỒNG GATE NÀY CHỐT:
   *   V1. KHÔNG lượt vẽ nào — nhất là `drawImage` — được rơi vào bộ đệm 0/1×1, và không ảnh nào
   *       được vẽ khi chưa `decode()` xong (WebKit giải mã ảnh bất đồng bộ).
   *   V2. Hộp đạt cỡ thật thì PHẢI có lượt vẽ mới ở đúng cỡ — qua ResizeObserver, và cả khi
   *       KHÔNG có ResizeObserver (webview không compositing) thì chuỗi `doiKho` phải tự bám
   *       hết đường transition.
   *
   * jsdom không có 2D context nên khối này tự cấp một ngòi bút GIẢ CÓ SỔ: nó không vẽ gì, chỉ
   * ghi lại «lượt này bộ đệm bao nhiêu, ảnh đã sẵn sàng chưa». Đó đúng là hai con số của bệnh.
   */
  console.log('─── V. Vòng vẽ overlay bám hộp thật (quay lại workspace)');
  {
    interface LuotVe {
      w: number;
      h: number;
      /** `null` = lượt vẽ (clearRect đầu lượt); có giá trị = một cú `drawImage`. */
      anh: { sanSang: boolean } | null;
    }
    const luot: LuotVe[] = [];
    const chuVe: Array<{text: string; font: string; alpha: number}> = [];
    /** Hộp CSS THẬT của canvas overlay — 0 lúc workspace vừa hiện, rồi bò tới cỡ thật. */
    const hopCanvas = { w: 0, h: 0 };

    const gocGetContext = win.HTMLCanvasElement.prototype.getContext;
    win.HTMLCanvasElement.prototype.getContext = function (this: any, loai: string) {
      if (loai !== '2d') return null;
      const self = this;
      const but: any = {
        canvas: self,
        save() {}, restore() {}, beginPath() {}, rect() {}, clip() {}, translate() {}, rotate() {},
        fillRect() {}, fillText(text: string) { chuVe.push({text, font: but.font, alpha: but.globalAlpha}); }, strokeText() {}, roundRect() {}, fill() {}, moveTo() {},
        lineTo() {}, closePath() {}, arc() {},
        clearRect() { luot.push({ w: self.width, h: self.height, anh: null }); },
        drawImage(img: any) {
          luot.push({ w: self.width, h: self.height, anh: { sanSang: img.__daGiaiMa === true } });
        },
        measureText: (chuoi: string) => ({ width: chuoi.length * 10 }),
        font: '10px sans-serif',
        globalAlpha: 1, fillStyle: '#000', strokeStyle: '#000', lineWidth: 1, lineJoin: 'round',
        textAlign: 'left', textBaseline: 'alphabetic',
        shadowColor: '', shadowBlur: 0, shadowOffsetX: 0, shadowOffsetY: 0,
      };
      return but;
    } as any;

    /* clientWidth/Height của CANVAS = hộp CSS mô phỏng. Các phần tử khác giữ 0 như cũ. */
    for (const [thuoc, khoa] of [['clientWidth', 'w'], ['clientHeight', 'h']] as const) {
      Object.defineProperty(win.HTMLElement.prototype, thuoc, {
        configurable: true,
        get(this: HTMLElement) {
          return this.tagName === 'CANVAS' ? hopCanvas[khoa] : 0;
        },
      });
    }

    /* Ảnh: jsdom không tải gì. `__daGiaiMa` là bằng chứng «đã qua decode()» mà ngòi bút soi. */
    Object.defineProperty(win.HTMLImageElement.prototype, 'complete', {
      configurable: true,
      get(this: any) { return this.__daTai === true; },
    });
    /* Ảnh nào có `anh-doc` trong đường dẫn là ảnh DỌC 50×200 (1:4) — mục V6 cần một ảnh cao hơn khung
       tới mức «Lấp đầy» vượt trần 400 % của cỡ động. Mọi ảnh khác vẫn 200×100 như cũ. */
    for (const [ten, so, soDoc] of [['naturalWidth', 200, 50], ['naturalHeight', 100, 200]] as const) {
      Object.defineProperty(win.HTMLImageElement.prototype, ten, {
        configurable: true,
        get(this: any) { return this.__daTai ? (String(this.getAttribute('src') ?? '').includes('anh-doc') ? soDoc : so) : 0; },
      });
    }
    /* `decode()` trả một promise — đúng hợp đồng của trình duyệt: `load` xong CHƯA phải giải mã
       xong, và mã sản xuất phải đợi lời hứa này rồi mới `drawImage`. */
    win.HTMLImageElement.prototype.decode = function (this: any) {
      return Promise.resolve().then(() => { this.__daGiaiMa = true; });
    };
    const moTaSrc = Object.getOwnPropertyDescriptor(win.HTMLImageElement.prototype, 'src')!;
    Object.defineProperty(win.HTMLImageElement.prototype, 'src', {
      configurable: true,
      get(this: any) { return moTaSrc.get!.call(this); },
      set(this: any, v: string) {
        moTaSrc.set!.call(this, v);
        setTimeout(() => { this.__daTai = true; this.dispatchEvent(new win.Event('load')); }, 5);
      },
    });

    /* ResizeObserver THẬT (bắn tay) — bản của `dom-that` là vỏ rỗng, mà cả nửa hợp đồng V2 nằm
       ở chỗ trình duyệt báo hộp đổi cỡ. Trả lại vỏ rỗng sau khối này. */
    const gocRO = win.ResizeObserver;
    const soRO: Array<{ cb: () => void; els: Element[] }> = [];
    class ROThat {
      private els: Element[] = [];
      constructor(cb: () => void) { soRO.push({ cb, els: this.els }); }
      observe(el: Element) { this.els.push(el); }
      unobserve() {}
      disconnect() { this.els.length = 0; }
    }
    win.ResizeObserver = ROThat as any;
    (globalThis as any).ResizeObserver = ROThat;
    const banRO = () => { for (const r of soRO) if (r.els.length) r.cb(); };

    const traLaiMoiTruong = () => {
      win.HTMLCanvasElement.prototype.getContext = gocGetContext;
      win.ResizeObserver = gocRO;
      (globalThis as any).ResizeObserver = gocRO;
    };

    // Dàn cảnh: nguồn có URL (canvas overlay chỉ mount khi có videoUrl) + chữ + ảnh phủ giây 1.
    await act(async () => {
      const st = useStore.getState();
      st.clearAll();
      st.setSourceRef(A);
      st.loadSourceClip(A.name, 100);
      st.setVideoSource('blob:http://localhost/V', A.name, 100);
      st.setCurrentTime(1);
      st.addOverlay({
        id: 'ov-v-chu', type: 'text', text: 'XIN CHAO', startTime: 0, duration: 10,
        positionX: 50, positionY: 80, fontSize: DEFAULT_TEXT_FONT_SIZE, color: '#ffffff', opacity: 1,
      });
      st.addOverlay({
        id: 'ov-v-anh', type: 'image', text: 'logo.png', contentUrl: 'blob:http://localhost/logo-v',
        startTime: 0, duration: 10, positionX: 20, positionY: 20, heightPercent: 18, opacity: 1,
      });
      // Một núm màu trên MỌI thanh ⇒ thanh nào nằm dưới đầu phát cũng bật lớp xem thử WebGL
      // (mục V4 cần chính canvas ấy). Chưa cắt clip nào thì `segmentAtTimeline` trả thanh nguồn.
      for (const sg of useStore.getState().segments) {
        useStore.getState().updateSegment(sg.id, { mau: { phoiSang: 20 } });
      }
    });

    const hostV = win.document.createElement('div');
    win.document.body.appendChild(hostV);
    let rootV = createRoot(hostV);
    const nhip = async (ms = 40) => { await act(async () => { await new Promise((r) => setTimeout(r, ms)); }); };

    // ── V1. Workspace vừa hiện lại: hộp CSS còn 0 ⇒ KHÔNG được vẽ một lượt nào ─────────────
    hopCanvas.w = 0;
    hopCanvas.h = 0;
    await act(async () => { rootV.render(React.createElement(React.StrictMode, null, React.createElement(VideoPlayer))); });
    await nhip();
    const veKhiHop0 = luot.filter((l) => l.w <= 1 || l.h <= 1);
    check(
      '[tái hiện] hộp CSS còn 0 ⇒ KHÔNG lượt vẽ nào vào bộ đệm 0/1×1 (mã cũ: 4 lượt, có cả drawImage)',
      veKhiHop0.length === 0,
      JSON.stringify(veKhiHop0.slice(0, 4)),
    );
    check(
      'không cú drawImage nào khi hộp còn 0',
      luot.every((l) => l.anh === null),
      JSON.stringify(luot.slice(0, 4)),
    );

    // ── V2. Hộp đạt cỡ thật (ResizeObserver báo) ⇒ phải có lượt vẽ mới, ĐÚNG cỡ ────────────
    const stageV = hostV.querySelector('[data-overlay-stage]') as HTMLElement | null;
    check('stage của mục V lên DOM', Boolean(stageV));
    if (!stageV) throw new Error('không có stage ở mục V — dừng sớm');
    const coW = Math.round(parseFloat(stageV.style.width));
    const coH = Math.round(parseFloat(stageV.style.height));
    const truocRO = luot.length;
    hopCanvas.w = coW;
    hopCanvas.h = coH;
    await act(async () => { banRO(); });
    await nhip();
    const themRO = luot.slice(truocRO);
    check(
      `hộp đạt cỡ thật ⇒ có lượt vẽ mới (mã cũ: 0 lượt — vòng ngủ trên tấm 1×1)`,
      themRO.length > 0,
      `${themRO.length} lượt`,
    );
    const cuoi = luot[luot.length - 1];
    check(
      `lượt vẽ cuối ở ĐÚNG cỡ hộp (${coW}×${coH})`,
      Boolean(cuoi) && cuoi.w === coW && cuoi.h === coH,
      JSON.stringify(cuoi),
    );
    const veAnh = luot.filter((l) => l.anh !== null);
    check(
      'có vẽ ảnh overlay, và MỌI cú drawImage đều sau khi decode() xong',
      veAnh.length > 0 && veAnh.every((l) => l.anh!.sanSang && l.w > 1 && l.h > 1),
      JSON.stringify(veAnh.slice(0, 3)),
    );

    // ── V3. «Rời workspace → quay lại», hộp bò dần như `transition-all`, KHÔNG có RO ───────
    await act(async () => { rootV.unmount(); });
    luot.length = 0;
    hopCanvas.w = 0;
    hopCanvas.h = 0;
    rootV = createRoot(hostV);
    await act(async () => { rootV.render(React.createElement(React.StrictMode, null, React.createElement(VideoPlayer))); });
    /* `transition-all` bò TỪNG KHUNG HÌNH, nên phép thử cũng phải bò từng khung: hộp lớn lên
       trong một vòng rAF của chính jsdom, không phải nhảy từng nấc giữa hai lần `setTimeout`. */
    await act(async () => {
      await new Promise<void>((xong) => {
        let i = 0;
        const buoc = () => {
          i += 1;
          const phan = Math.min(1, i / 9);
          hopCanvas.w = Math.round(coW * phan);
          hopCanvas.h = Math.round(coH * phan);
          if (i >= 14) { xong(); return; }
          win.requestAnimationFrame(buoc);
        };
        win.requestAnimationFrame(buoc);
      });
    });
    await nhip();
    const cuoi3 = luot[luot.length - 1];
    check(
      `quay lại + transition (KHÔNG ResizeObserver): lượt vẽ cuối vẫn ở đúng cỡ ${coW}×${coH}`,
      Boolean(cuoi3) && cuoi3.w === coW && cuoi3.h === coH,
      JSON.stringify(cuoi3),
    );
    check(
      'suốt cú quay lại: không lượt nào vào bộ đệm 0/1×1, không ảnh nào vẽ khi chưa decode',
      luot.every((l) => l.w > 1 && l.h > 1 && (l.anh === null || l.anh.sanSang)),
      JSON.stringify(luot.filter((l) => l.w <= 1 || (l.anh !== null && !l.anh.sanSang)).slice(0, 3)),
    );

    // ── V4. Lớp xem thử màu: mất context WebGL phải NGHE và xin dựng lại ───────────────────
    const canvasMau = hostV.querySelector('[data-xemthu-mau]') as HTMLCanvasElement | null;
    check('canvas xem thử màu có mount (clip có núm màu)', Boolean(canvasMau));
    if (canvasMau) {
      const mat = new win.Event('webglcontextlost', { cancelable: true });
      canvasMau.dispatchEvent(mat);
      check(
        'webglcontextlost bị preventDefault (không thế thì trình duyệt KHÔNG BAO GIỜ khôi phục)',
        mat.defaultPrevented === true,
      );
      let no = false;
      try {
        canvasMau.dispatchEvent(new win.Event('webglcontextrestored'));
      } catch {
        no = true;
      }
      check('webglcontextrestored có người nghe và dựng lại êm', !no);
    }

    // ── V5. Nút «Lấp đầy» của Inspector (13/09): bấm THẬT, trên lớp ĐỜI 1 ─────────────────────
    // Ảnh giả 200×100 (2:1) của khối này + khung mặc định 16:9 (chưa probe) ⇒ cỡ phủ khung = 100 %.
    // Ba câu: nút MỞ khi đã đọc được tỉ lệ file; một cú bấm đưa lớp lên đời 2 + cỡ phủ + tâm giữa;
    // và cả ba đổi ấy là MỘT bước undo (ba bước là Cmd+Z ba lần mới về — người dựng tưởng hỏng).
    {
      const { coPhuKhung, LUAT_CO_MOI } = await import('../../src/cut/core/coKhungHinh');
      const hostI = win.document.createElement('div');
      win.document.body.appendChild(hostI);
      const rootI = createRoot(hostI);
      await act(async () => { useStore.getState().setSelectedOverlayId('ov-v-anh'); });
      await act(async () => { rootI.render(React.createElement(React.StrictMode, null, React.createElement(OverlayInspector))); });
      await nhip(60);
      const nutLap = hostI.querySelector('[data-overlay-lap-day]') as HTMLButtonElement | null;
      const nutVua = hostI.querySelector('[data-overlay-vua-khung]') as HTMLButtonElement | null;
      check('Inspector ảnh có hai nút Vừa khung / Lấp đầy, và MỞ khi đã đọc được tỉ lệ file', !!nutLap && !!nutVua && !nutLap.disabled && !nutVua.disabled);
      const truocUndo = useStore.getState().undoStack.length;
      if (nutLap) await act(async () => { nutLap.click(); });
      const sau = useStore.getState().overlays.find((o) => o.id === 'ov-v-anh');
      const muon = coPhuKhung(16 / 9, 2);
      check(`bấm Lấp đầy ⇒ đời 2 · cỡ ${muon} % · tâm (50, 50)`,
        sau?.luatCo === LUAT_CO_MOI && sau?.heightPercent === muon && sau?.positionX === 50 && sau?.positionY === 50, JSON.stringify(sau));
      check('…và là ĐÚNG MỘT bước undo', useStore.getState().undoStack.length === truocUndo + 1, `${truocUndo} → ${useStore.getState().undoStack.length}`);
      await act(async () => { useStore.getState().undo(); });
      const hoan = useStore.getState().overlays.find((o) => o.id === 'ov-v-anh');
      check('Cmd+Z một lần ⇒ về nguyên lớp đời 1 (hp 18, tâm 20/20, không khoá đời)',
        hoan?.luatCo === undefined && hoan?.heightPercent === 18 && hoan?.positionX === 20, JSON.stringify(hoan));
      /* MỘT CÚ KÉO SLIDER = MỘT BƯỚC UNDO trên lớp đời 1 (soát chéo 13/09: bản đầu đóng giao dịch ngay
         ở nhịp đầu ⇒ hai bước, Cmd+Z lần một để lại lớp đời 2 ở cỡ nhịp đầu). */
      const thanhCo = hostI.querySelector('input[type="range"][data-image-size-max]') as HTMLInputElement | null;
      const truocKeo = useStore.getState().undoStack.length;
      for (const v of ['20', '24', '30', '42']) {
        if (thanhCo) await act(async () => { goInput(win, thanhCo, v); });
      }
      if (thanhCo) await act(async () => { thanhCo.dispatchEvent(new win.PointerEvent('pointerup', { bubbles: true })); });
      const sauKeo = useStore.getState().overlays.find((o) => o.id === 'ov-v-anh');
      check(`kéo slider cỡ 4 nhịp trên lớp đời 1 ⇒ đời 2 · cỡ 42 · ĐÚNG MỘT bước undo (${truocKeo} → ${useStore.getState().undoStack.length})`,
        !!thanhCo && sauKeo?.luatCo === LUAT_CO_MOI && sauKeo?.heightPercent === 42 && useStore.getState().undoStack.length === truocKeo + 1, JSON.stringify(sauKeo));
      await act(async () => { useStore.getState().undo(); });
      const hoan2 = useStore.getState().overlays.find((o) => o.id === 'ov-v-anh');
      check('…Cmd+Z một lần ⇒ về nguyên lớp đời 1 (không để lại lớp đời 2 ở cỡ nhịp đầu)', hoan2?.luatCo === undefined && hoan2?.heightPercent === 18, JSON.stringify(hoan2));
      await act(async () => { rootI.unmount(); });
      hostI.remove();
    }

    // ── V6. Kênh cỡ ĐÃ CÓ MỐC ⇒ lời ghi rơi vào đường cong ⇒ trần của cỡ ĐỘNG (soát lại 13/09) ─────────
    // Ảnh dọc 1:4 trên khung 16:9: Lấp đầy = 711,2 % — hợp lệ cho cỡ TĨNH (trần 1 000) nhưng quá trần
    // 400 % của hộp `pad` cỡ động. Bản trước lấy trần từ đường cong TRƯỚC lời ghi: một cặp mốc PHẲNG
    // (vừa bấm «đặt mốc») vẫn là «tĩnh» ⇒ nút Lấp đầy MỞ ⇒ ghi 711,2 vào một mốc ⇒ đường thành động
    // ⇒ khung xem kẹp 400 % (hở hai bên), còn file ra thì `scale` vượt hộp `pad` ⇒ render CHẾT.
    {
      const { coPhuKhung, LUAT_CO_MOI, TRAN_DOI_2_DONG } = await import('../../src/cut/core/coKhungHinh');
      await act(async () => {
        useStore.getState().addOverlay({
          id: 'ov-v-doc', type: 'image', text: 'doc.png', contentUrl: 'blob:http://localhost/anh-doc',
          startTime: 0, duration: 10, positionX: 50, positionY: 50, heightPercent: 200, opacity: 1, luatCo: LUAT_CO_MOI,
          duongCong: { co: [{ tSec: 0, giaTri: 200 }, { tSec: 4, giaTri: 200 }] },
        } as never);
        useStore.getState().setSelectedOverlayId('ov-v-doc');
      });
      const hostD = win.document.createElement('div');
      win.document.body.appendChild(hostD);
      const rootD = createRoot(hostD);
      await act(async () => { rootD.render(React.createElement(React.StrictMode, null, React.createElement(OverlayInspector))); });
      await nhip(60);
      const phu = coPhuKhung(16 / 9, 0.25)!;
      const nutLapD = hostD.querySelector('[data-overlay-lap-day]') as HTMLButtonElement | null;
      const thanhD = hostD.querySelector('input[type="range"][data-image-size-max]') as HTMLInputElement | null;
      check(`kênh cỡ có cặp mốc phẳng + ảnh 1:4 (Lấp đầy ${phu} %) ⇒ nút Lấp đầy KHOÁ và thang dừng ở ${TRAN_DOI_2_DONG.cao} %`,
        !!nutLapD && nutLapD.disabled && Number(thanhD?.getAttribute('data-image-size-max')) === TRAN_DOI_2_DONG.cao,
        `disabled=${nutLapD?.disabled} · max=${thanhD?.getAttribute('data-image-size-max')}`);
      if (thanhD) {
        await act(async () => { goInput(win, thanhD, '600'); });
        await act(async () => { thanhD.dispatchEvent(new win.PointerEvent('pointerup', { bubbles: true })); });
      }
      const coSau = useStore.getState().overlays.find((o) => o.id === 'ov-v-doc')?.duongCong?.co ?? [];
      const dinh = Math.max(...coSau.map((d) => d.giaTri));
      check(`kéo thang tới 600 trên kênh có mốc ⇒ không mốc nào vượt ${TRAN_DOI_2_DONG.cao} % (đỉnh ${dinh})`,
        !!thanhD && coSau.length >= 2 && dinh <= TRAN_DOI_2_DONG.cao, JSON.stringify(coSau));
      await act(async () => { rootD.unmount(); });
      hostD.remove();
      await act(async () => {
        useStore.getState().deleteOverlay('ov-v-doc');
        useStore.getState().setSelectedOverlayId(null);
      });
    }

    // Feedback 16: đo lệnh vẽ của VideoPlayer thật lúc pause, không chỉ helper tạo kiểu.
    /* Xoá sổ TRƯỚC cú đổi state rồi chờ THEO ĐIỀU KIỆN, có trần. Lúc pause vòng vẽ chạy đúng MỘT rAF
       sau commit rồi ngủ; dưới tải rAF ấy rơi ngay trong `act`, nên xoá sổ SAU `act` là xoá mất chính
       lượt cần đếm (đo 24/09, 20 lượt song song: 18 đỏ; lượt soi lại có 10 đỏ, cả 10 đều «đã vẽ trước khi
       xoá» và chờ thêm 5 s không có lượt nào nữa). Hết trần mà chưa có lượt vẽ ⇒ các phép dưới đỏ. */
    const choVe = async (dieuKien: (v: {text: string; font: string; alpha: number}) => boolean, tranMs = 2000) => {
      const t0 = Date.now();
      while (!chuVe.some(v => v.text === 'STYLE TEST' && dieuKien(v)) && Date.now() - t0 < tranMs) await nhip(10);
    };
    chuVe.length = 0;
    await act(async () => {
      const st = useStore.getState();
      st.setCurrentTime(1);
      useStore.setState({overlays: [], segments: st.segments.map((sg, i) => ({
        ...sg, isSource: false, isRetained: true,
        subtitles: i ? undefined : {cues: [{batDau: 0, ketThuc: 3, chu: 'STYLE TEST'}],
          kieu: {fontFamily: 'serif', bold: true, italic: true, opacity: .4}},
      }))});
    });
    await choVe(() => true);
    const chu = chuVe.filter(v => v.text === 'STYLE TEST');
    check('phụ đề thực sự được vẽ khi dừng', chu.length > 0);
    check('font đậm/nghiêng + serif đến canvas preview', chu.some(v => /italic/.test(v.font) && /700/.test(v.font) && /serif/i.test(v.font)), JSON.stringify(chu));
    check('opacity phụ đề đến canvas preview', chu.some(v => v.alpha === .4), JSON.stringify(chu));
    chuVe.length = 0;
    await act(async () => {
      const st = useStore.getState();
      st.updateSegment(st.segments[0].id, {subtitles: {...st.segments[0].subtitles!, kieu: {}}});
    });
    // Lượt vẽ của kiểu clip mới phải XONG trước cú đổi kiểu dự án: một lượt trễ rơi sau cú ấy sẽ đọc
    // store mới và cho phép dưới xanh dù dự án không đánh thức được canvas.
    await choVe((v) => v.alpha !== .4);
    chuVe.length = 0;
    await act(async () => {
      const st = useStore.getState();
      useStore.setState({cutSettings: {...st.cutSettings, phuDeKieu: {opacity: .25}}});
    });
    await choVe((v) => v.alpha === .25);
    check('đổi kiểu dự án đánh thức canvas lúc pause', chuVe.some(v => v.text === 'STYLE TEST' && v.alpha === .25), JSON.stringify(chuVe));
    await act(async () => { rootV.unmount(); });
    traLaiMoiTruong();
  }

  console.log('');
  if (failures.length) {
    console.log(`✗ ĐỎ: ${failures.length} phép thử hỏng\n  - ${failures.join('\n  - ')}`);
    process.exit(1);
  }
  console.log('✓ XANH: overlay trên stage chọn/kéo/co giãn/nháy đúp và Inspector đều sống.');
  process.exit(0);
}

main().catch((err) => {
  console.error('✗ gate sập:', err);
  process.exit(1);
});
