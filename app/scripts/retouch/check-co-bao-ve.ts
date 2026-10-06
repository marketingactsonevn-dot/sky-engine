/**
 * GATE «CỌ BẢO VỆ + HỢP ĐỒNG CỌ CHUNG» — MASK-01 + SHARED-C + HAIR-01 (18/09).
 *
 * Chạy: node scripts/retouch/run-vite.mjs scripts/retouch/check-co-bao-ve.ts
 *
 * Bốn điều, mỗi điều là một chỗ đường dây UI → công thức đã (hoặc sẽ) đứt mà không ai thấy:
 *
 *   BV-00  ĐỐI CHỨNG ÂM — phép thử CŨ của cổng lớp phủ (`SECTION_SCOPE[tab].some(e => e.group
 *          === nhóm)`) phải HỎNG với 'noise.reduce'/'noise.grain'/'protect': chứng minh bảng
 *          `MASK_GROUP_SECTION` sinh ra để chữa một lỗi có thật chứ không phải đổi tên cho vui.
 *   BV-01  MỘT BẢNG, HAI NGƯỜI HỎI — mọi nhóm trong `MASKABLE_GROUPS` và cọ Bảo vệ đều có tab;
 *          `coCuaTab` (skipCrop/uncroppedFrame) trả đúng cho cọ da ở tab Chân dung — bản cũ trả
 *          `co.heal` sớm nên bốn cọ da chưa bao giờ là «cọ của tab».
 *   BV-02  LỚP PHỦ CÓ THỨ TỰ — `MaskOverlay` nhóm 'protect' phát lại nét ĐÚNG thứ tự vào một
 *          `<mask>` (thêm = trắng, bớt = đen), bỏ nét tắt và nét nhóm khác; nhóm cũ ('skin')
 *          KHÔNG đổi cách vẽ (không có `<mask>`).
 *   BV-03  NÉT VẼ RA MANG ĐÚNG NHÃN — kéo trên lớp phủ 'protect' ⇒ `onChange` nhận nét
 *          `{group:'protect', erase}`; nút dính Unprotect và phím Alt đảo chiều đúng lệ cọ cũ.
 *   BV-04  STORE — một nét = một bước ⌘Z, ⌘⇧Z trả lại, «Clear» của `BrushBar` = một bước và
 *          KHÔNG đụng nét nhóm khác; nét đi qua `toPlainParams` (đường sang engine + lưu phiên);
 *          «Đặt lại tab» Chân dung KHÔNG xoá nét (luật §C-3: nét đi theo ảnh).
 *   BV-05  PANEL THẬT — mục «Protect» của `PortraitPanel`: nút cầm cọ gọi `onBrush('protect')`,
 *          đang cầm thì hiện `BrushBar` Protect/Unprotect, nút «Auto guard» mở theo cờ engine
 *          `maskGuard` và bật lớp `guard` của `useTocLongMiStore`.
 *   BV-06  RANH GIỚI PRESET (19/09) — `SECTION_SCOPE` không được mang `local.strokes` (nét của MỌI cọ
 *          tô cục bộ) vào preset tab / «Đặt lại tab»; hôm nay nó an toàn chỉ vì VẮNG MẶT.
 *   TC-0x  CỌ SỬA MASK TÓC CON (HAIR-01) — nhóm 'cleanup'/'texture' đã mở nút Cọ; chỉ 'cleanup'
 *          mang nghĩa SỬA MASK nên thanh cọ nói «Add hair / Keep hair» chứ không «Add/Subtract»;
 *          cầm cọ thì lớp mask `stray` TỰ bật và nhả cọ thì TRẢ LẠI; nét cọ vào chữ ký khoá
 *          cache của lớp phủ (`maskStrokeSignature`) còn nét cọ da thì không; một nét = MỘT bước
 *          ⌘Z; ảnh CÓ phép cắt mà khung xem CHƯA cắt thì lớp mask engine phải TỰ GIẤU
 *          (`maskLayerAligned` — PNG của `/hair/masks` ở khổ đã cắt, dán lên khung chưa cắt là
 *          lệch); lớp phủ 'cleanup' vẽ CÓ THỨ TỰ bằng màu ĐỎ của lớp mask tóc con, không phải
 *          xanh của cọ Bảo vệ.
 */
import { moMoiTruong } from '../cut/dom-that';
const { win } = moMoiTruong();
const g: any = globalThis;
g.IS_REACT_ACT_ENVIRONMENT = true;
g.window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
g.matchMedia = g.window.matchMedia;
g.window.requestAnimationFrame = (cb: any) => setTimeout(() => cb(performance.now()), 0);
g.window.cancelAnimationFrame = (id: any) => clearTimeout(id);
g.requestAnimationFrame = g.window.requestAnimationFrame;
g.cancelAnimationFrame = g.window.cancelAnimationFrame;
class RO { observe() {} unobserve() {} disconnect() {} }
g.window.ResizeObserver = RO; g.ResizeObserver = RO;
g.localStorage = g.window.localStorage;
/* `/health` khai cờ `maskGuard` ⇒ nút «Auto guard» của mục Cọ bảo vệ mở (BV-05). */
g.fetch = async (url: string) => ({
  ok: true, status: 200, statusText: 'OK', headers: { get: () => null },
  json: async () => (String(url).includes('/health') ? { ok: true, features: ['hairMasks', 'maskGuard'] } : {}),
  text: async () => '', blob: async () => ({ size: 0, type: '' }),
  arrayBuffer: async () => new ArrayBuffer(0), body: null, url: String(url),
});
g.window.fetch = g.fetch;

const W = 800;
const H = 600;
win.Element.prototype.getBoundingClientRect = function () {
  return { left: 0, top: 0, right: W, bottom: H, width: W, height: H, x: 0, y: 0, toJSON: () => ({}) };
};
win.PointerEvent.prototype.getCoalescedEvents = function (this: any) { return [this]; };

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail = '') => {
  if (ok) { passed += 1; console.log(`  ✓ ${name}${detail ? ' — ' + detail : ''}`); }
  else { failed += 1; console.log(`  ✗ ${name}${detail ? ' — ' + detail : ''}`); }
};

export async function main() {
  const React = await import('react');
  const { act } = React;
  const { createRoot } = await import('react-dom/client');
  const types = await import('../../src/lib/types');
  const { CLEANUP_GROUP, MASKABLE_GROUPS, MASK_GROUP_SECTION,
    ORDERED_MASK_GROUPS, PROTECT_GROUP, SECTION_SCOPE, maskLayerAligned, maskStrokeSignature,
    sectionOfMaskGroup, toPlainParams } = types;
  const { coCuaTab } = await import('../../src/store/nhaCo');

  console.log('\n══ GATE CỌ BẢO VỆ — MASK-01 + SHARED-C ══');

  /* ── BV-00 · đối chứng âm ───────────────────────────────────────────────────────────────── */
  const phepCu = (section: string, group: string) =>
    (SECTION_SCOPE as any)[section].some((e: any) => e.group === group);
  const cuHong = ['noise.reduce', 'noise.grain', PROTECT_GROUP]
    .filter((grp) => !Object.keys(SECTION_SCOPE).some((s) => phepCu(s, grp)));
  check('BV-00 phép thử CŨ không tìm ra tab cho noise.reduce · noise.grain · protect',
    cuHong.length === 3, `hỏng với: ${cuHong.join(', ')}`);

  /* ── BV-06 · ranh giới preset (audit 2.0 mục E, 19/09) ──────────────────────────────────
     Nét của MỌI cọ tô cục bộ (chín nhóm hiệu ứng + `protect` + `cleanup`) sống ở `local.strokes`,
     và hôm nay chúng thoát khỏi preset tab / «Đặt lại tab» chỉ vì `local` VẮNG MẶT trong
     `SECTION_SCOPE` — bốn khoá khác bị loại CÓ TÊN (`heal.strokes` …), khoá này thì không. Ai
     «cho preset đầy đủ hơn» bằng `{ group: 'local' }` là xoá sạch nét người dùng (§C-3). Luật:
     có mặt thì phải `except: ['strokes']`. */
  const lopLocal = Object.entries(SECTION_SCOPE as any)
    .flatMap(([tab, ds]: [string, any]) => (ds as any[]).map((e) => ({ tab, e })))
    .filter(({ e }) => e.group === 'local');
  const lopLocalHong = lopLocal.filter(({ e }) => !(e.except ?? []).includes('strokes') || (e.only ?? []).includes('strokes'));
  check('BV-06 SECTION_SCOPE không bao giờ mang `local.strokes` vào preset tab / «Đặt lại tab»',
    lopLocalHong.length === 0,
    lopLocalHong.map(({ tab, e }) => `${tab}: ${JSON.stringify(e)}`).join(' · '));

  /* ── BV-01 · một bảng, hai người hỏi ────────────────────────────────────────────────────── */
  const thieu = [...MASKABLE_GROUPS, PROTECT_GROUP].filter((grp) => sectionOfMaskGroup(grp) === null);
  check('BV-01a mọi nhóm mở nút Cọ + cọ Bảo vệ đều có tab trong MASK_GROUP_SECTION',
    thieu.length === 0, thieu.join(', '));
  check('BV-01b nhóm lạ / null ⇒ không gắn lớp phủ ở đâu cả',
    sectionOfMaskGroup(null) === null && sectionOfMaskGroup('toString') === null
      && sectionOfMaskGroup('khong-co') === null);
  const co = (maskGroup: string | null, heal = false) =>
    ({ heal, liquify: false, maskGroup, bgSpotPick: false });
  check('BV-01c coCuaTab: cọ da + cọ Bảo vệ là «cọ của tab» Chân dung; không phải của tab Màu',
    coCuaTab('portrait', co('skin')) && coCuaTab('portrait', co(PROTECT_GROUP))
      && !coCuaTab('color', co(PROTECT_GROUP)) && !coCuaTab('color', co('skin'))
      && !coCuaTab('portrait', co(null)) && coCuaTab('portrait', co(null, true)));
  check('BV-01d coCuaTab: cọ nhiễu sống ở tab Màu (bản cũ: không bao giờ)',
    coCuaTab('color', co('noise.reduce')) && coCuaTab('color', co('noise.grain'))
      && coCuaTab('color', co('sharpen')) && !coCuaTab('portrait', co('sharpen')));
  /* CỌ HIỆU ỨNG = mọi nhóm mở nút Cọ TRỪ nhóm sửa-mask. Bảy cọ hiệu ứng đầu (sharpen · hai
     nhóm nhiễu · bốn nhóm da) cộng 'texture' vào 18/09 — tất cả phải dựng KHÔNG thứ tự, vì
     `localmask.build_boxed` của chúng là hợp(thêm) × (1 − hợp(bớt)) và bảy nhóm cũ đã giao là
     trùng bit. Chỉ 'protect' và 'cleanup' — hai mask người dùng «tô rồi sửa» — mới có thứ tự. */
  const coHieuUng = [...MASKABLE_GROUPS].filter((x) => x !== CLEANUP_GROUP);
  check('BV-01e chỉ cọ Bảo vệ + cọ sửa mask có THỨ TỰ; mọi cọ hiệu ứng thì không',
    ORDERED_MASK_GROUPS.has(PROTECT_GROUP) && ORDERED_MASK_GROUPS.has(CLEANUP_GROUP)
      && ORDERED_MASK_GROUPS.size === 2
      && coHieuUng.length >= 8 && coHieuUng.every((x) => !ORDERED_MASK_GROUPS.has(x)),
    `cọ hiệu ứng: ${coHieuUng.join(' ')}`);
  void MASK_GROUP_SECTION;

  /* ── BV-02 · lớp phủ có thứ tự ──────────────────────────────────────────────────────────── */
  const { MaskOverlay } = await import('../../src/components/MaskOverlay');
  const net = (group: string, erase: boolean, x: number, enabled = true) =>
    ({ group, radius: 0.04, points: [x, 0.5, x + 0.1, 0.5], enabled, erase });
  const ds = [net(PROTECT_GROUP, false, 0.2), net('skin', false, 0.1), net(PROTECT_GROUP, true, 0.25),
    net(PROTECT_GROUP, false, 0.6, false), net(PROTECT_GROUP, false, 0.27)];
  const host = win.document.createElement('div');
  win.document.body.appendChild(host);
  const root = createRoot(host);
  /* Hộp chứ không `let`: TS thu hẹp một `let` gán trong callback về `null` ở chỗ đọc. */
  const hop: { nhan: any[] | null } = { nhan: null };
  const dung = async (group: string, erase: boolean) => {
    await act(async () => {
      root.render(React.createElement(MaskOverlay, {
        left: 0, top: 0, drawW: W, drawH: H, group, radius: 0.04, erase,
        strokes: ds, onChange: (next: any[]) => { hop.nhan = next; },
      }));
    });
    return host.querySelector('svg[role="application"]') as Element;
  };
  let svg = await dung(PROTECT_GROUP, false);
  {
    const mask = svg.querySelector('mask');
    const hinh = mask ? [...mask.children].slice(1) : [];
    const mau = hinh.map((el) => el.getAttribute('stroke') ?? el.getAttribute('fill'));
    check('BV-02a <mask> phát lại ĐÚNG ba nét sống của nhóm, đúng thứ tự trắng → đen → trắng',
      !!mask && mau.join(',') === '#fff,#000,#fff', `màu: ${mau.join(',') || '(không có mask)'}`);
    const phu = mask ? svg.querySelector(`rect[mask="url(#${mask.getAttribute('id')})"]`) : null;
    check('BV-02b một màu phủ đổ qua mask ấy', !!phu && /rgba\(13,148,136/.test(phu.getAttribute('fill') ?? ''));
    check('BV-02c nhãn trợ năng nói việc BẢO VỆ, có bản Việt',
      /skin cleanup must not touch|dọn da không được đụng/.test(svg.getAttribute('aria-label') ?? ''),
      (svg.getAttribute('aria-label') ?? '').slice(0, 60));
  }
  svg = await dung('skin', false);
  check('BV-02d nhóm cũ («skin») giữ cách vẽ cũ — không có <mask>, một nét mờ',
    svg.querySelector('mask') === null && svg.querySelectorAll('path').length === 1);

  /* ── BV-03 · nét vẽ ra mang đúng nhãn ───────────────────────────────────────────────────── */
  const su = (type: string, x: number, y: number, them: any = {}) => new win.PointerEvent(type, {
    bubbles: true, cancelable: true, composed: true, view: win, pointerId: 1, button: 0,
    buttons: type === 'pointerup' ? 0 : 1, clientX: x, clientY: y, ...them,
  });
  const keo = async (el: Element, them: any = {}): Promise<any> => {
    hop.nhan = null;
    await act(async () => { el.dispatchEvent(su('pointerdown', 300, 300, them)); });
    for (let x = 320; x <= 480; x += 20) {
      await act(async () => { win.document.body.dispatchEvent(su('pointermove', x, 300, them)); });
    }
    await act(async () => { win.document.body.dispatchEvent(su('pointerup', 480, 300, them)); });
    /* Ép kiểu: TS vừa thấy `hop.nhan = null` ở trên nên thu hẹp trường về `null`, không biết
       callback `onChange` đã ghi vào nó giữa chừng. */
    const ds2 = hop.nhan as any[] | null;
    return ds2 ? ds2[ds2.length - 1] : null;
  };
  svg = await dung(PROTECT_GROUP, false);
  let moi = await keo(svg);
  check('BV-03a kéo trên lớp phủ ⇒ nét {group:"protect", erase:false} nối vào CUỐI danh sách',
    !!moi && moi.group === PROTECT_GROUP && moi.erase === false && moi.points.length >= 4
      && (hop.nhan as any[] | null)?.length === ds.length + 1, JSON.stringify(moi && { g: moi.group, e: moi.erase, n: moi.points.length }));
  moi = await keo(svg, { altKey: true });
  check('BV-03b giữ Alt ⇒ nét BỎ bảo vệ', !!moi && moi.group === PROTECT_GROUP && moi.erase === true);
  svg = await dung(PROTECT_GROUP, true);
  moi = await keo(svg);
  check('BV-03c nút dính Unprotect ⇒ erase:true; thêm Alt ⇒ đảo lại',
    !!moi && moi.erase === true && (await keo(svg, { altKey: true }))?.erase === false);
  await act(async () => { root.unmount(); });

  /* ── BV-04 · store: undo · redo · clear · đường sang engine · đặt lại tab ───────────────── */
  const { useStore } = await import('../../src/store/useStore');
  await act(async () => {
    useStore.getState().removeAllPhotos();
    useStore.getState().addPhotos(['/baove/1.jpg']);
    useStore.getState().selectPhoto('/baove/1.jpg');
  });
  const S = () => useStore.getState();
  const nets = () => S().photos[S().photoId as string].params.local.strokes;
  const ghi = async (next: any[]) => { await act(async () => { S().setParam('local.strokes' as never, next as never, 'commit'); }); };
  await ghi([net('skin', false, 0.1)]);
  await ghi([...nets(), net(PROTECT_GROUP, false, 0.2)]);
  await ghi([...nets(), net(PROTECT_GROUP, true, 0.25)]);
  check('BV-04a ba nét đã ghi', nets().length === 3);
  await act(async () => { S().undo(); });
  check('BV-04b ⌘Z gỡ ĐÚNG một nét (nét bỏ bảo vệ)', nets().length === 2 && nets()[1].group === PROTECT_GROUP && !nets()[1].erase);
  await act(async () => { S().redo(); });
  check('BV-04c ⌘⇧Z trả nét lại', nets().length === 3 && nets()[2].erase === true);
  const plain: any = toPlainParams(S().photos[S().photoId as string].params);
  check('BV-04d nét đi qua toPlainParams nguyên vẹn (đường sang engine / lưu phiên)',
    plain.local?.strokes?.length === 3 && plain.local.strokes[1].group === PROTECT_GROUP
      && plain.local.strokes[2].erase === true);

  /* «Clear» của BrushBar THẬT — bấm nút, không gọi tắt hàm. */
  const { BrushBar } = await import('../../src/components/panels/Group');
  const host2 = win.document.createElement('div');
  win.document.body.appendChild(host2);
  const root2 = createRoot(host2);
  await act(async () => {
    root2.render(React.createElement(BrushBar, {
      groupId: PROTECT_GROUP,
      labels: { add: 'Protect', addTitle: 'a', erase: 'Unprotect', eraseTitle: 'b', clearTitle: 'c' },
    }));
  });
  const chu = host2.textContent ?? '';
  check('BV-04e BrushBar hiện cặp chữ Protect/Unprotect và đếm đúng 2 nét của nhóm',
    /Protect|Bảo vệ/.test(chu) && /Unprotect|Bỏ bảo vệ/.test(chu) && /2/.test(chu), chu.slice(0, 80));
  const nutXoa = [...host2.querySelectorAll('button')].find((b) => /Clear|Xoá/.test(b.textContent ?? ''));
  const truoc = S().history.length;
  await act(async () => { nutXoa?.dispatchEvent(new win.MouseEvent('click', { bubbles: true })); });
  check('BV-04f «Clear» = MỘT bước lịch sử, nét nhóm khác sống sót',
    nets().length === 1 && nets()[0].group === 'skin' && S().history.length === truoc + 1,
    `${truoc} → ${S().history.length}`);
  await act(async () => { S().undo(); });
  check('BV-04g ⌘Z sau Clear trả lại cả hai nét bảo vệ', nets().length === 3);
  await act(async () => { root2.unmount(); });

  if (typeof (S() as any).resetSection === 'function') {
    await act(async () => { (S() as any).resetSection('portrait'); });
    check('BV-04h «Đặt lại tab» Chân dung KHÔNG xoá nét (nét đi theo ảnh, luật §C-3)', nets().length === 3);
  }

  /* ── BV-05 · mục «Protect» THẬT của panel Chân dung ─────────────────────────────────────── */
  {
    const { PortraitPanel } = await import('../../src/components/panels/PortraitPanel');
    const { useTocLongMiStore } = await import('../../src/store/useTocLongMiStore');
    const host3 = win.document.createElement('div');
    win.document.body.appendChild(host3);
    const root3 = createRoot(host3);
    const goi: string[] = [];
    const params: any = S().photos[S().photoId as string].params;
    const doc = (path: string) => path.split('.').reduce((o: any, k: string) => (o == null ? o : o[k]), params);
    const ve = async (brushGroup: string | null) => {
      await act(async () => {
        root3.render(React.createElement(PortraitPanel as any, {
          get: doc, set: () => {}, onBrush: (grp: string) => { goi.push(grp); }, brushGroup,
        }));
      });
      await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    };
    const nut = (re: RegExp) => [...host3.querySelectorAll('button')].find((b) => re.test(b.textContent ?? ''));
    await ve(null);
    const cam = nut(/Protect by hand|Tô vùng bảo vệ/);
    check('BV-05a panel Chân dung có nút cầm cọ Bảo vệ; chưa cầm thì chưa có thanh cọ',
      !!cam && !nut(/^Unprotect$|^Bỏ bảo vệ$/));
    await act(async () => { cam?.dispatchEvent(new win.MouseEvent('click', { bubbles: true })); });
    check('BV-05b bấm ⇒ onBrush("protect") — đúng cửa của nút Cọ trên tiêu đề nhóm', goi.join(',') === PROTECT_GROUP, goi.join(','));
    await ve(PROTECT_GROUP);
    check('BV-05c đang cầm ⇒ nút sáng + thanh cọ Protect/Unprotect + đếm nét của ảnh',
      !!nut(/Protecting|Đang tô bảo vệ/) && !!nut(/^Unprotect$|^Bỏ bảo vệ$/) && /2/.test(nut(/Clear|Xoá/)?.textContent ?? ''),
      nut(/Clear|Xoá/)?.textContent ?? '');
    const guard = nut(/Auto guard|Chốt tự động/) as any;
    check('BV-05d engine khai `maskGuard` ⇒ nút «Auto guard» mở', !!guard && guard.disabled === false);
    await act(async () => { guard?.dispatchEvent(new win.MouseEvent('click', { bubbles: true })); });
    check('BV-05e bấm ⇒ bật lớp `guard` của store lớp dán (Viewer gắn TocLongMiOverlay theo đó)',
      useTocLongMiStore.getState().lop.guard === true
        && !useTocLongMiStore.getState().lop.hair && !useTocLongMiStore.getState().lop.stray);
    await act(async () => { useTocLongMiStore.getState().tatHet(); root3.unmount(); });

    /* ── TC · CỌ SỬA MASK TÓC CON (HAIR-01) ───────────────────────────────────────────────── */
    const host4 = win.document.createElement('div');
    win.document.body.appendChild(host4);
    const root4 = createRoot(host4);
    const goi4: string[] = [];
    const ve4 = async (brushGroup: string | null) => {
      await act(async () => {
        root4.render(React.createElement(PortraitPanel as any, {
          get: doc, set: () => {}, onBrush: (grp: string) => { goi4.push(grp); }, brushGroup,
        }));
      });
      await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    };
    const nut4 = (re: RegExp) => [...host4.querySelectorAll('button')].find((b) => re.test(b.textContent ?? ''));
    /* Thanh «Stray Hair Removal» phải BẬT thì cọ 'cleanup' mới có việc — engine chỉ đọc mask tóc
       con khi nó > 0 (xem `MASK_BRUSH_REQUIRES`). Cả khối TC dưới đây đo cây cọ ở trạng thái
       DÙNG ĐƯỢC; trạng thái 0 là việc của khối TC-12. */
    params.blemish.stray_hair = 100;
    await ve4(null);
    check('TC-01 nhóm Cleanup + Skin Texture đã mở nút Cọ, và chỉ Cleanup mang nghĩa SỬA MASK',
      MASKABLE_GROUPS.has(CLEANUP_GROUP) && MASKABLE_GROUPS.has('texture')
        && ORDERED_MASK_GROUPS.has(CLEANUP_GROUP) && !ORDERED_MASK_GROUPS.has('texture'));
    check('TC-02 chưa cầm cọ Cleanup ⇒ chưa có thanh cọ, và lớp mask «stray» chưa bị bật hộ',
      !nut4(/Add hair|Thêm sợi/) && useTocLongMiStore.getState().lop.stray === false);
    await ve4(CLEANUP_GROUP);
    check('TC-03 cầm cọ Cleanup ⇒ thanh cọ nói chữ của việc SỬA MASK, không phải Add/Subtract',
      !!nut4(/Add hair|Thêm sợi/) && !!nut4(/Keep hair|Giữ sợi/)
        && !nut4(/^Add$|^Thêm$/) && !nut4(/^Subtract$|^Bớt$/),
      [...host4.querySelectorAll('button')].map((b) => b.textContent).filter(Boolean).slice(-4).join(' · '));
    check('TC-04 cầm cọ Cleanup ⇒ lớp mask «stray» TỰ bật (không tô mù)',
      useTocLongMiStore.getState().lop.stray === true
        && !useTocLongMiStore.getState().lop.hair && !useTocLongMiStore.getState().lop.guard);
    await ve4(null);
    check('TC-05 nhả cọ ⇒ TRẢ LẠI công tắc như cũ (mượn thì trả)',
      useTocLongMiStore.getState().lop.stray === false);
    /* Nút Cọ THẬT trên tiêu đề hai nhóm — cùng cửa `ctx.onBrush` với bảy nhóm cũ, không phải
       một lối vào thứ hai. Không bấm được = nút chưa mở, và cả khối TC trên chỉ đo bảng hằng. */
    const nutCo = (ten: RegExp) => [...host4.querySelectorAll('button')]
      .find((b) => ten.test(b.getAttribute('aria-label') ?? ''));
    await act(async () => {
      nutCo(/^(Brush|Tô cục bộ) (Cleanup|Làm sạch)$/)?.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
      nutCo(/^(Brush|Tô cục bộ) (Skin Texture|Kết cấu da)$/)?.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
    });
    check('TC-05b nút Cọ trên tiêu đề Cleanup + Skin Texture gọi ĐÚNG ctx.onBrush',
      goi4.join(',') === `${CLEANUP_GROUP},texture`,
      goi4.join(',') || '(không bấm được nút Cọ nào trên tiêu đề nhóm)');

    /* ── TC-12 · CỌ KHÔNG ĐƯỢC TỒN TẠI KHI NÓ KHÔNG LÀM GÌ (18/09, sau phản biện) ──────────
       `blemish.stray_hair` mặc định là 0, mà ở mức 0 engine KHÔNG đọc mask tóc con (nhánh mảnh
       cắt truyền `None`, nhánh khung nằm trong `if p.blemish.stray_hair > 0`). Bản đầu vẫn cho
       cầm cọ, vẫn tự bật lớp đỏ, vẫn hứa «nó được vá y như những sợi máy tìm ra» — rồi bản xuất
       trùng bit ảnh vào. Audit gọi thẳng: «a switch that paints but has no effect on export is
       not completion». */
    const nutCleanup = () => nutCo(/^(Brush|Tô cục bộ) (Cleanup|Làm sạch)$/) as any;
    const nutTexture = () => nutCo(/^(Brush|Tô cục bộ) (Skin Texture|Kết cấu da)$/) as any;
    params.blemish.stray_hair = 0;
    await ve4(null);
    check('TC-12a thanh Stray Hair = 0 ⇒ nút Cọ Cleanup MỜ và nói vì sao; cọ nhóm khác không mờ theo',
      nutCleanup()?.disabled === true && nutTexture()?.disabled === false
        && /above 0|trên 0/.test(nutCleanup()?.getAttribute('title') ?? ''),
      `cleanup.disabled=${nutCleanup()?.disabled} · texture.disabled=${nutTexture()?.disabled} · title=${nutCleanup()?.getAttribute('title') ?? ''}`);
    params.blemish.stray_hair = 35;
    await ve4(null);
    check('TC-12b thanh > 0 ⇒ nút Cọ Cleanup mở lại (ĐỐI CHỨNG DƯƠNG của TC-12a)',
      nutCleanup()?.disabled === false,
      `disabled=${nutCleanup()?.disabled}`);
    /* Đang CẦM cọ mà kéo thanh về 0: chỉ làm mờ cái nút là chưa đủ — nét vẫn vẽ được, vẫn đỏ lên
       khung xem, mà ảnh xuất không đổi một bit. Phải NHẢ cọ ra. */
    goi4.length = 0;
    await ve4(CLEANUP_GROUP);
    check('TC-12c đang cầm cọ mà thanh còn > 0 ⇒ KHÔNG ai nhả hộ', goi4.length === 0, goi4.join(','));
    params.blemish.stray_hair = 0;
    await ve4(CLEANUP_GROUP);
    check('TC-12d kéo thanh về 0 trong lúc đang cầm ⇒ cọ tự NHẢ (không để tô mà không có hiệu lực)',
      goi4.join(',') === CLEANUP_GROUP,
      goi4.join(',') || '(không ai nhả cọ)');
    await act(async () => { root4.unmount(); });

    /* Khoá cache của lớp phủ mask: lớp `stray` nay là mask ĐÃ SỬA, nên nét cọ phải vào khoá —
       thiếu nó thì tô xong lớp phủ trúng cache cũ và người dùng đọc ra «cọ không ăn».
       Bắt đầu lại từ MỘT nét cọ da: ảnh lúc này còn mang nét của khối BV-04 ở trên. */
    await ghi([net('skin', false, 0.1)]);
    const sigSkin = maskStrokeSignature(S().photos[S().photoId as string].params);
    await ghi([...nets(), net(CLEANUP_GROUP, false, 0.2)]);
    const sigA = maskStrokeSignature(S().photos[S().photoId as string].params);
    await ghi([...nets(), net(CLEANUP_GROUP, true, 0.25)]);
    const sigB = maskStrokeSignature(S().photos[S().photoId as string].params);
    check('TC-06 chữ ký khoá cache: nét cọ da KHÔNG đổi nó, nét cleanup/protect thì CÓ',
      sigSkin === '' && sigA !== '' && sigB !== sigA
        && maskStrokeSignature({ local: { strokes: [net(PROTECT_GROUP, false, 0.3)] } } as any) !== '',
      `chỉ-da ${sigSkin.length}b → +cleanup ${sigA.length}b → +bớt ${sigB.length}b`);
    check('TC-07 chữ ký giữ THỨ TỰ nét (đảo hai nét ⇒ chữ ký khác)',
      maskStrokeSignature({ local: { strokes: [net(CLEANUP_GROUP, false, 0.2), net(CLEANUP_GROUP, true, 0.25)] } } as any)
      !== maskStrokeSignature({ local: { strokes: [net(CLEANUP_GROUP, true, 0.25), net(CLEANUP_GROUP, false, 0.2)] } } as any));
    check('TC-08 nét TẮT không vào chữ ký (tắt con mắt của nét = engine không đọc nó)',
      maskStrokeSignature({ local: { strokes: [net(CLEANUP_GROUP, false, 0.2, false)] } } as any) === '');

    /* UNDO/REDO của nét SỬA MASK — cùng mảng `local.strokes`, cùng luật một-nét-một-bước với cọ
       hiệu ứng; và nét phải đi qua `toPlainParams` để tới engine (không có đường nào khác). */
    const truocU = nets().length;
    await act(async () => { S().undo(); });
    const sauU = nets().length;
    await act(async () => { S().redo(); });
    const plain2: any = toPlainParams(S().photos[S().photoId as string].params);
    check('TC-09 một nét cleanup = MỘT bước ⌘Z, ⌘⇧Z trả lại, và nét xuống engine nguyên vẹn',
      sauU === truocU - 1 && nets().length === truocU
        && plain2.local?.strokes?.filter((n: any) => n.group === CLEANUP_GROUP).length === 2
        && plain2.local.strokes[plain2.local.strokes.length - 1].erase === true,
      `${truocU} → ${sauU} → ${nets().length}`);

    /* LỚP MASK CỦA ENGINE DÁN ĐÚNG CHỖ — `/hair/masks` trả PNG ở khổ ĐÃ CẮT, còn khung xem có
       lúc là khung CHƯA CẮT (đang biên tập crop, hoặc phép cắt không chiếu ngược được). Lỗi có
       từ 05/09; cọ sửa mask tự bật lớp `stray` lên nên nó lộ ra. ĐỐI CHỨNG ÂM: phép thử CŨ
       (không có cổng nào) cho «dán» ở cả ba ca — tức nó không hề đo gì. */
    const pCat: any = structuredClone(S().photos[S().photoId as string].params);
    pCat.crop = { ...(pCat.crop ?? {}), angle: 7, rect: [0.05, 0.05, 0.9, 0.9] };
    const pThuong: any = S().photos[S().photoId as string].params;
    check('TC-10 ảnh CÓ phép cắt + khung xem CHƯA cắt ⇒ giấu lớp mask (dán lệch còn tệ hơn không dán)',
      maskLayerAligned(pCat, true) && !maskLayerAligned(pCat, false)
        && maskLayerAligned(pThuong, false) && maskLayerAligned(pThuong, true),
      `cắt+chiếu ${maskLayerAligned(pCat, true)} · cắt+không chiếu ${maskLayerAligned(pCat, false)} · không cắt ${maskLayerAligned(pThuong, false)}`);
  }

  /* ── TC-11 · lớp phủ của cọ sửa mask: có thứ tự, màu ĐỎ của mask tóc con ─────────────────── */
  {
    const { MaskOverlay } = await import('../../src/components/MaskOverlay');
    const ds2 = [net(CLEANUP_GROUP, false, 0.2), net(PROTECT_GROUP, false, 0.1),
      net(CLEANUP_GROUP, true, 0.25), net(CLEANUP_GROUP, false, 0.27)];
    const host5 = win.document.createElement('div');
    win.document.body.appendChild(host5);
    const root5 = createRoot(host5);
    await act(async () => {
      root5.render(React.createElement(MaskOverlay, {
        left: 0, top: 0, drawW: W, drawH: H, group: CLEANUP_GROUP, radius: 0.04, erase: false,
        strokes: ds2, onChange: () => {},
      }));
    });
    const svg5 = host5.querySelector('svg[role="application"]') as Element;
    const mask5 = svg5.querySelector('mask');
    const mau5 = mask5 ? [...mask5.children].slice(1).map((el) => el.getAttribute('stroke') ?? el.getAttribute('fill')) : [];
    check('TC-11a <mask> phát lại ĐÚNG ba nét cleanup, đúng thứ tự trắng → đen → trắng',
      !!mask5 && mau5.join(',') === '#fff,#000,#fff', `màu: ${mau5.join(',') || '(không có mask)'}`);
    const phu5 = mask5 ? svg5.querySelector(`rect[mask="url(#${mask5.getAttribute('id')})"]`) : null;
    check('TC-11b màu phủ là ĐỎ của lớp mask tóc con (#ef4444), không phải xanh của cọ Bảo vệ',
      !!phu5 && /rgba\(239,68,68/.test(phu5.getAttribute('fill') ?? ''),
      phu5?.getAttribute('fill') ?? '');
    check('TC-11c nhãn trợ năng nói việc SỬA MASK TÓC CON, có bản Việt',
      /stray hair the detector missed|sợi tóc con mà máy bỏ sót/.test(svg5.getAttribute('aria-label') ?? ''),
      (svg5.getAttribute('aria-label') ?? '').slice(0, 60));
    /* Nét ĐANG KÉO khi tô BỚT: KHÔNG được mang chính màu ĐỎ của lớp mask — trên lớp này đỏ
       nghĩa «sẽ bị vá», nên một vệt đỏ nữa nói NGƯỢC việc người dùng đang làm. */
    await act(async () => {
      root5.render(React.createElement(MaskOverlay, {
        left: 0, top: 0, drawW: W, drawH: H, group: CLEANUP_GROUP, radius: 0.04, erase: true,
        strokes: ds2, onChange: () => {},
      }));
    });
    const svg6 = host5.querySelector('svg[role="application"]') as Element;
    /* Kéo DỞ (bấm xuống + rê, chưa nhả) — vệt «đang kéo» chỉ tồn tại giữa chừng một nét. */
    await act(async () => { svg6.dispatchEvent(su('pointerdown', 300, 300)); });
    for (let x = 320; x <= 400; x += 20) {
      await act(async () => { win.document.body.dispatchEvent(su('pointermove', x, 300)); });
    }
    /* Lớp phủ vẽ lại theo NHỊP MÀN HÌNH (gate `check:retouch:nhipve`), nên phải để một khung
       trôi qua thì vệt đang kéo mới có mặt trong DOM. */
    await act(async () => { await new Promise((r) => setTimeout(r, 40)); });
    const veBot = [...svg6.querySelectorAll('path')]
      .map((el) => el.getAttribute('stroke') ?? el.getAttribute('fill') ?? '')
      .filter((c) => /rgba/.test(c));
    await act(async () => { win.document.body.dispatchEvent(su('pointerup', 400, 300)); });
    check('TC-11d vệt nét tô BỚT không dùng lại màu đỏ của mask (nói ngược việc đang làm)',
      veBot.length > 0 && veBot.every((c) => !/rgba\(239,68,68/.test(c)),
      `màu vệt: ${veBot.join(' · ') || '(không có path rgba nào)'}`);
    await act(async () => { root5.unmount(); });
  }

  console.log(`\n${failed === 0 ? '✓' : '✗'} cọ bảo vệ: ${passed} phép đạt, ${failed} hỏng`);
  /* `run-vite.mjs` gọi `main()` và thoát 0 trên đường thành công — ĐỎ thì phải NÉM. */
  if (failed > 0) throw new Error(`check-co-bao-ve — ${failed} phép ĐỎ`);
}
