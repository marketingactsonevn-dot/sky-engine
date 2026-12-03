/**
 * GATE «HOÀN TÁC THIẾT KẾ TRONG NGĂN XẾP CHUNG» — HM-KT-15.
 *
 *   node --expose-gc scripts/retouch/run-vite.mjs scripts/design/check-design-undo.ts   (npm run check:design:undo)
 *
 * Câu hỏi của gate: kéo / xoá / sửa chữ / gom thư mục / dán style / vẽ một layer Thiết kế có phải
 * là MỘT bước trong đúng ngăn xếp của Retouch không — ⌘Z đi đúng một hàng cho cả chỉnh ảnh lẫn
 * chữ/logo, đúng thứ tự khi hai loại xen kẽ, không sao byte, không đẻ bước rỗng.
 *
 * NĂM KHỐI:
 *   A · THUẦN (`lib/designLichSu.ts`): đi ngăn xếp, so doc, phân loại nhãn, đếm byte riêng, cắt
 *       theo byte, `dropPhotosFromHistory`/`entryTouches` biết bước Thiết kế.
 *   B · STORE (useStore + useDesignStore + người ghi): một thao tác = một bước; cử chỉ kéo 40
 *       khung = một bước; gõ chữ liền mạch = một bước; bỏ no-op (redo còn nguyên); xen kẽ params/
 *       design lùi/tiến đúng thứ tự; nét cọ; dán style; áp cho mọi ảnh; đường vòng đời không thành
 *       bước; gỡ ảnh; phương án; nút Hoàn tác trên toast.
 *       ĐỐI CHỨNG DƯƠNG: (1) tắt bỏ-no-op ⇒ cú kéo về chỗ cũ ĐẺ bước; (2) phím ngoài ô nhập giữa
 *       các lần gõ ⇒ mỗi lần gõ một bước — máy gộp/bỏ phải đang làm việc, không phải đang mù.
 *   C · RAM: 10 layer ảnh `data:` 4 MB, 200 bước kéo/độ mờ ⇒ phần giữ riêng ≈ 0 và heap tăng
 *       < 8 MB. ĐỐI CHỨNG DƯƠNG: cùng 20 bước theo lối `structuredClone` ⇒ heap tăng ≥ 20× số trên.
 *   D · PHÍM: ⌘Z khi đang cầm cọ đi đúng một cửa `onUndo` (mã cũ: cửa bị chặn, 0 lần).
 *   E · UI: bảng Lịch sử của tab Thiết kế dựng hàng từ ngăn xếp chung, bấm hàng = nhảy, phương án.
 *
 * RED ON THE OLD CODE (this gate copied onto the code before HM-KT-15): lib load ✗, block B 25 ✗ then a
 * crash at B16 (no variants yet); block D alone 2/2 ✗ (⌘Z while holding the brush: onUndo 0 times — it
 * yielded to the separate stroke log). B3b (slider inertia after release) was red on the first version of
 * HM-KT-15 itself (sealing the step at release ⇒ +2 steps, ⌘Z only undid the glide).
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
class IO { observe() {} unobserve() {} disconnect() {} }
g.window.IntersectionObserver = IO; g.IntersectionObserver = IO;
g.window.scrollTo = () => {};
g.fetch = async () => { throw new Error('no network'); };
g.window.fetch = g.fetch;
g.window.HTMLCanvasElement.prototype.getContext = () => null;
g.localStorage = g.window.localStorage;
g.Image = g.window.Image;
g.URL.createObjectURL = () => `blob:x/${Math.random()}`;
g.URL.revokeObjectURL = () => {};

let passed = 0;
const failures: string[] = [];
function check(ten: string, ok: boolean, chiTiet = ''): void {
  if (ok) {
    passed += 1;
    console.log(`  ✓ ${ten}${chiTiet ? ` — ${chiTiet}` : ''}`);
  } else {
    failures.push(`${ten}${chiTiet ? ` — ${chiTiet}` : ''}`);
    console.log(`  ✗ ${ten}${chiTiet ? ` — ${chiTiet}` : ''}`);
  }
}

/** Qua hết microtask + một macrotask — người ghi chốt ở microtask (ngoài cử chỉ) hoặc macrotask sau `pointerup`. */
const nhip = (): Promise<void> => new Promise((r) => setTimeout(r, 0));
const ptr = (type: string): void => {
  win.dispatchEvent(new win.Event(type, { bubbles: true }));
};
const phim = (key: string, dich: EventTarget = win, mod = false, shift = false): void => {
  dich.dispatchEvent(
    new win.KeyboardEvent('keydown', { key, code: key === 'z' ? 'KeyZ' : key, metaKey: mod, shiftKey: shift, bubbles: true, cancelable: true }),
  );
};

export async function main(): Promise<void> {
  const React = await import('react');
  const { act } = React;
  const { createRoot } = await import('react-dom/client');
  const D = await import('../../src/lib/design');
  const { useStore, photoHistorySteps } = await import('../../src/store/useStore');
  const { useDesignStore } = await import('../../src/store/useDesignStore');
  const { dropPhotosFromHistory, entryTouches } = await import('../../src/lib/historyModel');
  const { setLang, translate } = await import('../../src/lib/i18n');
  let L: typeof import('../../src/lib/designLichSu') | null = null;
  let GHI: typeof import('../../src/store/designGhiLichSu') | null = null;
  try {
    L = await import('../../src/lib/designLichSu');
    GHI = await import('../../src/store/designGhiLichSu');
  } catch (e) {
    check('nạp lib/designLichSu + store/designGhiLichSu', false, String(e));
  }
  type Doc = import('../../src/lib/design').DesignDoc;
  type Entry = import('../../src/lib/types').HistoryEntry;
  const tEn = (s: string, v?: Record<string, string | number>) => translate('en', s, v);
  const tVi = (s: string, v?: Record<string, string | number>) => translate('vi', s, v);

  /* ═══ A · THUẦN ═══════════════════════════════════════════════════════════════════════════ */
  if (L) {
    console.log('A · lib/designLichSu thuần');
    const txt = { ...D.makeText('Tiêu đề'), id: 'T1', name: 'Tiêu đề' };
    const hinh = { ...D.makeShape('rect' as any), id: 'S1', name: 'Khung' } as any;
    const d0: Doc = { layers: [] };
    const d1: Doc = { layers: [txt] };
    const d2: Doc = { layers: [{ ...txt, dx: 0.1 }] };
    const d3: Doc = { layers: [{ ...txt, dx: 0.1 }, hinh] };
    const h: Entry[] = [
      { photoId: 'A', params: {} as any, before: {} as any, label: 'Open photo' },
      { photoId: 'A', params: {} as any, before: {} as any, label: 'x', design: [{ photoId: 'A', before: null, after: d1 }] },
      { photoId: 'A', params: {} as any, before: {} as any, label: 'x', design: [{ photoId: 'A', before: d1, after: d2 }, { photoId: 'B', before: null, after: d0 }] },
      { photoId: 'A', params: {} as any, before: {} as any, label: 'x', design: [{ photoId: 'A', before: d2, after: d3 }] },
    ];
    const lui = L.designWalk(h, 3, 0);
    check('A1 lùi 3 → 0: bước XA nhất thắng (A về null, B về null)', lui.get('A') === null && lui.get('B') === null && lui.size === 2);
    const toi = L.designWalk(h, 0, 2);
    check('A1 tiến 0 → 2: A = d2 (tham chiếu), B = d0', toi.get('A') === d2 && toi.get('B') === d0);
    check('A1 lùi 3 → 2: chỉ A = d2', L.designWalk(h, 3, 2).get('A') === d2 && L.designWalk(h, 3, 2).size === 1);

    check('A2 cùng tham chiếu ⇒ bằng', L.designBang(d1, d1));
    check('A2 khác tham chiếu, cùng nội dung ⇒ bằng', L.designBang(d1, { layers: [{ ...txt }] }));
    check('A2 null ≡ doc rỗng', L.designBang(null, d0) && L.designBang(undefined, { layers: [] }));
    check('A2 khoá undefined ≡ vắng khoá', L.designBang(d1, { layers: [{ ...txt, lockPos: undefined }] }));
    check('A2 dời 0,1 ⇒ khác', !L.designBang(d1, d2));
    check('A2 đổi thứ tự ⇒ khác', !L.designBang({ layers: [txt, hinh] }, { layers: [hinh, txt] }));
    const g0 = { id: 'G1', name: 'Nhóm', collapsed: false };
    check('A2 chỉ mở/đóng thư mục ⇒ BẰNG (trạng thái xem)', L.designBang({ layers: [txt], groups: [g0] }, { layers: [txt], groups: [{ ...g0, collapsed: true }] }));
    check('A2 đổi tên thư mục ⇒ khác', !L.designBang({ layers: [txt], groups: [g0] }, { layers: [txt], groups: [{ ...g0, name: 'Khác' }] }));

    const paint = { ...D.makePaint('Vẽ'), id: 'P1' };
    const net = { mode: 'paint' as const, pts: [0.1, 0.1, 0.2, 0.2], r: 0.01, color: '#000', opacity: 1, soft: 0.5, tip: 'round' as const };
    const cases: Array<[string, Doc, Doc, string]> = [
      ['thêm', d0, d1, 'them'],
      ['xoá', d3, d2, 'xoa'],
      ['gộp raster (2 ra 1 vào)', { layers: [txt, hinh] }, { layers: [{ ...hinh, id: 'M1' }] }, 'gop'],
      ['thứ tự', { layers: [txt, hinh] }, { layers: [hinh, txt] }, 'thutu'],
      ['thư mục', { layers: [txt] }, { layers: [{ ...txt, groupId: 'G1' }], groups: [g0] }, 'nhom'],
      ['nét cọ', { layers: [paint] }, { layers: [{ ...paint, strokes: [net] }] }, 've'],
      ['nét tẩy', { layers: [paint] }, { layers: [{ ...paint, strokes: [{ ...net, mode: 'erase' as const }] }] }, 'tay'],
      ['xoá hết nét', { layers: [{ ...paint, strokes: [net] }] }, { layers: [paint] }, 'xoanet'],
      ['dời', d1, d2, 'doi'],
      ['xoay', d1, { layers: [{ ...txt, rotation: 20 }] }, 'xoay'],
      ['đổi cỡ', d1, { layers: [{ ...txt, size: txt.size + 0.13 }] }, 'co'],
      ['sửa chữ', d1, { layers: [{ ...txt, content: 'Mới', name: 'Mới' }] }, 'chu'],
      ['đổi tên', d1, { layers: [{ ...txt, name: 'Khác' }] }, 'ten'],
      ['ẩn', d1, { layers: [{ ...txt, visible: false }] }, 'an'],
      ['khoá vị trí', d1, { layers: [{ ...txt, lockPos: true }] }, 'khoa'],
      ['độ mờ', d1, { layers: [{ ...txt, opacity: 0.5 }] }, 'domo'],
      ['độ đặc', d1, { layers: [{ ...txt, fillOpacity: 0.5 }] }, 'dodac'],
      ['hoà trộn', d1, { layers: [{ ...txt, blend: 'multiply' as any }] }, 'hoatron'],
      ['cắt theo lớp dưới', d1, { layers: [{ ...txt, clipped: true }] }, 'catlop'],
      ['màu chữ (khác)', d1, { layers: [{ ...txt, color: '#ff0000' }] }, 'sua'],
    ];
    const sai = cases.filter(([, a, b, ma]) => L!.phanLoaiBuoc(a, b).ma !== ma).map(([ten, a, b]) => `${ten}→${L!.phanLoaiBuoc(a, b).ma}`);
    check(`A3 phân loại ${cases.length} loại thao tác`, sai.length === 0, sai.join(', '));

    check('A4 nhãn EN một layer', L.nhanBuocDesign(tEn, L.nhanBuoc('doi', 1, 'Tiêu đề')) === 'Move «Tiêu đề»', String(L.nhanBuocDesign(tEn, L.nhanBuoc('doi', 1, 'Tiêu đề'))));
    check('A4 nhãn VI nhiều layer', L.nhanBuocDesign(tVi, L.nhanBuoc('xoa', 3, '')) === 'Xoá lớp · 3 lớp', String(L.nhanBuocDesign(tVi, L.nhanBuoc('xoa', 3, ''))));
    check('A4 nhãn VI áp cho mọi ảnh + phương án', L.nhanBuocDesign(tVi, L.nhanBuoc('apall', 4, '')) === 'Áp thiết kế cho 4 ảnh' && L.nhanBuocDesign(tVi, L.nhanBuoc('phuongan', 2, '')) === 'Quay về phương án 2');
    check('A4 tên layer có «|» vẫn nguyên', L.nhanBuocDesign(tEn, L.nhanBuoc('chu', 1, 'a|b|c')) === 'Edit text «a|b|c»');
    check('A4 nhãn không phải Thiết kế ⇒ null', L.nhanBuocDesign(tEn, 'color.exposure') === null);

    // A5 byte riêng: tài sản dùng chung không tính; tài sản chỉ lịch sử giữ tính MỘT lần.
    const bon = 'data:image/png;base64,' + 'A'.repeat(4 * 1024 * 1024);
    const anh = (i: number) => ({ ...D.makeImage(`${bon}${i}`, 1), id: `I${i}` });
    const song: Doc = { layers: [anh(0), anh(1), anh(2)] };
    const hb: Entry[] = [];
    let cur = song;
    for (let i = 0; i < 30; i += 1) {
      const next: Doc = { layers: cur.layers.map((l, k) => (k === i % 3 ? { ...l, dx: l.dx + 0.01 } : l)) };
      hb.push({ photoId: 'A', params: {} as any, before: {} as any, label: 'x', design: [{ photoId: 'A', before: cur, after: next }] });
      cur = next;
    }
    const b0 = L.byteRiengLichSu(hb, { A: cur });
    check('A5 30 bước dời 3 ảnh 4 MB: phần giữ riêng < 64 KB (không đếm ảnh đang sống)', b0 < 64 * 1024, `${b0} byte`);
    const conMot: Doc = { layers: [cur.layers[0]] };
    const hb2 = [...hb, { photoId: 'A', params: {} as any, before: {} as any, label: 'x', design: [{ photoId: 'A', before: cur, after: conMot }] } as Entry];
    const b1 = L.byteRiengLichSu(hb2, { A: conMot });
    const hai = 2 * (bon.length + 1);
    check('A5 xoá 2 ảnh: đếm đúng 2 tài sản, MỖI CÁI MỘT LẦN dù 31 bước cùng giữ', b1 >= hai && b1 < hai + 128 * 1024, `${b1} byte, kỳ vọng ≈ ${hai}`);
    const cat = L.catTheoByte(hb2, hb2.length - 1, { A: conMot }, 1024 * 1024);
    check('A6 trần 1 MB: cắt đầu tới khi đủ nhỏ, bước ĐANG ĐỨNG còn', cat.bo > 0 && cat.bo < hb2.length && cat.history[cat.history.length - 1] === hb2[hb2.length - 1], `bỏ ${cat.bo}`);
    const khong = L.catTheoByte(hb, hb.length - 1, { A: cur });
    check('A6 dưới trần: trả NGUYÊN mảng', khong.bo === 0 && khong.history === hb);

    const multi: Entry = { photoId: 'A', params: {} as any, before: {} as any, label: 'x', design: [{ photoId: 'B', before: null, after: d1 }, { photoId: 'C', before: null, after: d1 }] };
    const dr = dropPhotosFromHistory([h[0], multi], 1, new Set(['B']));
    check('A7 gỡ ảnh B: bước nhiều ảnh rụng đúng phần của B', dr.history.length === 2 && dr.history[1].design?.length === 1 && dr.history[1].design?.[0].photoId === 'C');
    const dr2 = dropPhotosFromHistory([h[0], multi], 1, new Set(['B', 'C']));
    check('A7 gỡ cả B, C: bước không còn gì thì rơi, con trỏ lùi theo', dr2.history.length === 1 && dr2.historyIndex === 0);
    check('A7 entryTouches thấy ảnh trong bước Thiết kế', entryTouches(multi, 'C') && !entryTouches(multi, 'Z'));
  }

  /* ═══ B · STORE ═══════════════════════════════════════════════════════════════════════════ */
  console.log('B · một thao tác = một bước, trong ngăn xếp chung');
  const S = () => useStore.getState();
  const DS = () => useDesignStore.getState();
  S().removeAllPhotos();
  S().addPhotos(['/x/A.jpg', '/x/B.jpg', '/x/C.jpg']);
  const [A, B, C] = S().photoIds;
  S().selectPhoto(A);
  await nhip();
  /* Số bước VỚI TỚI ĐƯỢC (tới con trỏ) — không phải độ dài mảng: một thao tác mới sau ⌘Z cắt
     nhánh làm lại, nên độ dài có thể đứng yên dù vừa có bước mới. */
  const hLen = () => S().historyIndex + 1;
  const dinh = () => S().history[S().historyIndex];
  const docA = () => DS().docs[A];

  // B1 thêm layer
  const h0 = hLen();
  const tx = { ...D.makeText('Tiêu đề'), name: 'Tiêu đề' };
  DS().addLayer(A, tx);
  await nhip();
  check('B1 thêm layer ⇒ +2 mục (mốc «Open photo» + bước)', hLen() === h0 + 2, `${h0} → ${hLen()}`);
  check('B1 bước mang doc trước/sau + nhãn «them»', !!dinh()?.design && dinh()?.label.startsWith('design:them|') && dinh()?.design?.[0].before == null && dinh()?.design?.[0].after === docA());
  const sauThem = docA();

  // B2 undo / redo
  S().undo();
  await nhip();
  check('B2 ⌘Z gỡ layer vừa thêm', !docA() || docA()!.layers.length === 0);
  check('B2 ⌘Z lọc lựa chọn về id còn sống', DS().selectedId === null && DS().selectedIds.length === 0);
  S().redo();
  await nhip();
  check('B2 ⇧⌘Z dựng lại ĐÚNG doc (tham chiếu, không bản sao)', docA() === sauThem);

  // B3 cử chỉ kéo 40 khung = 1 bước
  const h1 = hLen();
  const truocKeo = docA();
  ptr('pointerdown');
  for (let i = 1; i <= 40; i += 1) {
    DS().updateLayer(A, tx.id, { dx: i * 0.005, dy: i * 0.002 });
    await nhip();
  }
  check('B3 đang giữ chuột: chưa ghi gì vào ngăn xếp', hLen() === h1);
  ptr('pointerup');
  await nhip();
  await nhip();
  check('B3 kéo 40 khung ⇒ đúng +1 bước «Dời»', hLen() === h1 + 1 && dinh()?.label.startsWith('design:doi|1|Tiêu đề'), `+${hLen() - h1} ${dinh()?.label}`);
  check('B3 before của bước = doc TRƯỚC cú kéo (tham chiếu)', dinh()?.design?.[0].before === truocKeo);

  /* B3b QUÁN TÍNH SAU KHI NHẢ — `RulerStrip` (thước Xoay/Cỡ của Properties) hất-thả: nhả chuột xong
     nó còn trượt vài chục khung bằng rAF rồi mới `onCommit`. Mỗi khung trượt là một `updateLayer`
     NGOÀI cử chỉ (sau lượt chốt ở macrotask). Thử tay trong Chrome 24/09 bắt được: bước «Xoay» chốt
     ở số lúc nhả, phần trượt phải gộp vào ĐÚNG bước ấy — không đẻ một bước mỗi khung, không để
     ⌘Z chỉ lùi phần trượt. */
  const h1b = hLen();
  const truocXoay = docA();
  ptr('pointerdown');
  DS().updateLayer(A, tx.id, { rotation: 10 });
  await nhip();
  ptr('pointerup');
  await nhip();
  for (let i = 1; i <= 6; i += 1) {
    await new Promise((r) => setTimeout(r, 4));
    DS().updateLayer(A, tx.id, { rotation: 10 + i * 5 });
  }
  await nhip();
  check('B3b thước hất-thả: trượt 6 khung sau khi nhả ⇒ vẫn đúng +1 bước «Xoay»', hLen() === h1b + 1 && dinh()?.label.startsWith('design:xoay|'), `+${hLen() - h1b} ${dinh()?.label}`);
  check('B3b bước mang số CUỐI của cú trượt (40°)', dinh()?.design?.[0].after === docA() && docA()!.layers[0].rotation === 40);
  S().undo();
  await nhip();
  check('B3b một ⌘Z lùi cả cú kéo lẫn phần trượt', docA() === truocXoay, `rot=${docA()!.layers[0].rotation}`);
  // Đứng lại ở bước «Dời» của B3 (bước «Xoay» thành nhánh làm lại, B4 cắt nó) — B4 lùi đúng cú kéo.

  // B4 no-op: kéo đi rồi kéo về đúng chỗ
  S().undo();
  await nhip();
  const redoCon = S().historyIndex < S().history.length - 1;
  const h2 = hLen();
  ptr('pointerdown');
  DS().updateLayer(A, tx.id, { dx: 0.3 });
  await nhip();
  DS().updateLayer(A, tx.id, { dx: truocKeo!.layers[0].dx });
  await nhip();
  ptr('pointerup');
  await nhip();
  await nhip();
  DS().updateLayer(A, tx.id, { opacity: docA()!.layers[0].opacity });
  await nhip();
  check('B4 kéo về chỗ cũ + patch trùng giá trị ⇒ +0 bước', hLen() === h2, `+${hLen() - h2}`);
  check('B4 nhánh làm lại CÒN NGUYÊN sau thao tác không đổi gì', redoCon && S().historyIndex < S().history.length - 1);
  S().redo();
  await nhip();
  if (GHI) {
    // Đối chứng dương: tắt bỏ-no-op ⇒ cùng cú kéo ĐẺ bước.
    GHI.__thuGhiLichSu.tatBoNoop(true);
    const h3 = hLen();
    const x0 = docA()!.layers[0].dx;
    ptr('pointerdown');
    DS().updateLayer(A, tx.id, { dx: 0.9 });
    await nhip();
    DS().updateLayer(A, tx.id, { dx: x0 });
    await nhip();
    ptr('pointerup');
    await nhip();
    await nhip();
    GHI.__thuGhiLichSu.tatBoNoop(false);
    check('B4 ĐỐI CHỨNG: tắt bỏ-no-op ⇒ số bước TĂNG', hLen() > h3, `+${hLen() - h3}`);
    S().undo();
    await nhip();
  }

  // B5 gõ chữ liền mạch = 1 bước; rời ô = niêm
  const o = win.document.createElement('input');
  win.document.body.appendChild(o);
  o.focus();
  const h4 = hLen();
  let chu = 'Tiêu đề';
  for (let i = 0; i < 10; i += 1) {
    phim('a', o);
    chu += 'a';
    DS().updateLayer(A, tx.id, { content: chu, name: chu.slice(0, 18) });
    await nhip();
  }
  check('B5 gõ 10 phím trong ô ⇒ +1 bước «Sửa chữ»', hLen() === h4 + 1 && dinh()?.label.startsWith('design:chu|'), `+${hLen() - h4}`);
  o.dispatchEvent(new win.FocusEvent('focusout', { bubbles: true }));
  phim('b', o);
  DS().updateLayer(A, tx.id, { content: chu + 'b', name: (chu + 'b').slice(0, 18) });
  await nhip();
  check('B5 rời ô rồi gõ tiếp ⇒ bước MỚI', hLen() === h4 + 2, `+${hLen() - h4}`);
  // Đối chứng dương: phím ngoài ô nhập giữa các lần gõ ⇒ mỗi lần một bước.
  const h5 = hLen();
  for (let i = 0; i < 5; i += 1) {
    phim('ArrowUp', win);
    DS().updateLayer(A, tx.id, { content: chu + 'c'.repeat(i + 1) });
    await nhip();
  }
  check('B5 ĐỐI CHỨNG: phím ngoài ô xen giữa ⇒ 5 lần sửa = 5 bước', hLen() === h5 + 5, `+${hLen() - h5}`);
  o.remove();
  // Gõ rồi xoá về đúng chữ cũ ⇒ bước tự gỡ.
  const o2 = win.document.createElement('textarea');
  win.document.body.appendChild(o2);
  phim('Escape', win);
  const h6 = hLen();
  const chuCu = docA()!.layers[0].kind === 'text' ? (docA()!.layers[0] as any).content : '';
  phim('x', o2);
  DS().updateLayer(A, tx.id, { content: chuCu + 'x' });
  await nhip();
  phim('Backspace', o2);
  DS().updateLayer(A, tx.id, { content: chuCu });
  await nhip();
  check('B5 gõ rồi xoá về chữ cũ ⇒ bước tự gỡ (+0)', hLen() === h6, `+${hLen() - h6}`);
  o2.remove();

  // B6 xen kẽ params và design — lùi/tiến đúng thứ tự; bẫy «params giữa cú kéo».
  phim('Escape', win);
  const exp0 = (S().photos[A].params as any).color.exposure;
  S().setParam('color.exposure' as any, 0.4 as any, 'commit');
  await nhip();
  DS().updateLayer(A, tx.id, { rotation: 15 });
  await nhip();
  phim('Escape', win);
  S().setParam('color.contrast' as any, 20 as any, 'commit');
  await nhip();
  DS().updateLayer(A, tx.id, { opacity: 0.5 });
  await nhip();
  const trangThai = () => `${(S().photos[A].params as any).color.exposure}/${(S().photos[A].params as any).color.contrast}/${docA()!.layers[0].rotation}/${docA()!.layers[0].opacity}`;
  const moc: string[] = [trangThai()];
  for (let i = 0; i < 4; i += 1) {
    S().undo();
    await nhip();
    moc.push(trangThai());
  }
  const kyVong = [`0.4/20/15/0.5`, `0.4/20/15/1`, `0.4/0/15/1`, `0.4/0/0/1`, `${exp0}/0/0/1`];
  check('B6 xen kẽ params/design: 4 ⌘Z lùi đúng từng hàng', moc.join(' → ') === kyVong.join(' → '), moc.join(' → '));
  for (let i = 0; i < 4; i += 1) {
    S().redo();
    await nhip();
  }
  check('B6 4 ⇧⌘Z tiến về đủ', trangThai() === kyVong[0], trangThai());
  // Bẫy cull áp lại cho design: kéo thanh trượt (chưa commit) → bước design chụp params GIỮA CHỪNG → nhả → ⌘Z ×2.
  const satTruoc = (S().photos[A].params as any).color.saturation;
  S().setParam('color.saturation' as any, 30 as any, 'drag');
  DS().updateLayer(A, tx.id, { rotation: 25 });
  await nhip();
  S().setParam('color.saturation' as any, 40 as any, 'commit');
  await nhip();
  S().undo();
  await nhip();
  S().undo();
  await nhip();
  check('B6 bước design KHÔNG dán params giữa cú kéo lên params (saturation về mốc trước kéo)', (S().photos[A].params as any).color.saturation === satTruoc && docA()!.layers[0].rotation === 15, `sat=${(S().photos[A].params as any).color.saturation} rot=${docA()!.layers[0].rotation}`);
  S().redo();
  await nhip();
  S().redo();
  await nhip();

  // B7 nét cọ
  phim('Escape', win);
  const ve = { ...D.makePaint('Vẽ'), id: 'PV' };
  DS().addLayer(A, ve);
  await nhip();
  const h7 = hLen();
  const net = { mode: 'paint' as const, pts: [0.1, 0.1, 0.3, 0.3], r: 0.01, color: '#000', opacity: 1, soft: 0.5, tip: 'round' as const };
  for (let i = 0; i < 3; i += 1) {
    phim('Escape', win);
    DS().addStroke(A, 'PV', { ...net, pts: [0.1 * i, 0.1, 0.3, 0.3] });
    await nhip();
  }
  const soNet = () => ((docA()!.layers.find((l) => l.id === 'PV') as any)?.strokes.length ?? -1);
  check('B7 3 nét ⇒ +3 bước «Nét cọ»', hLen() === h7 + 3 && dinh()?.label.startsWith('design:ve|'), `+${hLen() - h7}`);
  S().undo();
  await nhip();
  check('B7 ⌘Z gỡ đúng nét cuối', soNet() === 2);
  S().redo();
  await nhip();
  phim('Escape', win);
  DS().clearStrokes(A, 'PV');
  await nhip();
  check('B7 «Xoá hết nét» là một bước và hoàn tác được (cũ: không lùi được)', soNet() === 0 && dinh()?.label.startsWith('design:xoanet|'));
  S().undo();
  await nhip();
  check('B7 ⌘Z trả lại cả 3 nét', soNet() === 3);

  // B8 dán style lên 3 layer = 1 bước
  phim('Escape', win);
  const ba = [1, 2, 3].map((i) => ({ ...D.makeShape('rect' as any), id: `R${i}`, name: `Hộp ${i}` }) as any);
  for (const l of ba) DS().addLayer(A, l);
  await nhip();
  phim('Escape', win);
  const h8 = hLen();
  const style = D.styleOf({ ...ba[0], opacity: 0.3 });
  DS().applyStyleTo(A, ba.map((l) => l.id), style);
  await nhip();
  check('B8 dán style lên 3 layer ⇒ +1 bước', hLen() === h8 + 1);
  S().undo();
  await nhip();
  check('B8 ⌘Z trả cả 3 layer', ba.every((l) => docA()!.layers.find((x) => x.id === l.id)!.opacity === l.opacity));

  // B9 áp cho mọi ảnh
  phim('Escape', win);
  const h9 = hLen();
  DS().applyToAll(A, [A, B, C]);
  await nhip();
  check('B9 «Áp cho mọi ảnh» ⇒ +1 bước, ảnh chủ = ảnh đang mở', hLen() === h9 + 1 && dinh()?.photoId === A && dinh()?.design?.length === 2 && dinh()?.label.startsWith('design:apall|2|'), dinh()?.label);
  S().undo();
  await nhip();
  check('B9 ⌘Z gỡ design của B và C, KHÔNG nhảy ảnh', !DS().docs[B] && !DS().docs[C] && S().photoId === A);
  S().redo();
  await nhip();

  // B10 đường vòng đời không thành bước
  const h10 = hLen();
  DS().restoreDocs({ [C]: { layers: [{ ...D.makeText('X'), id: 'RX' }] } });
  DS().setDoc(B, { layers: [{ ...D.makeText('Y'), id: 'SY' }] });
  await nhip();
  check('B10 restoreDocs + setDoc ⇒ +0 bước', hLen() === h10, `+${hLen() - h10}`);

  // B11 gỡ ảnh B: phần của B rụng, lùi/tiến không dựng lại doc ma
  S().removePhoto(B);
  await nhip();
  const conB = S().history.some((e) => e.design?.some((it) => it.photoId === B));
  check('B11 gỡ ảnh B ⇒ ngăn xếp không còn phần nào của B', !conB);
  for (let i = 0; i < 3; i += 1) {
    S().undo();
    await nhip();
  }
  for (let i = 0; i < 3; i += 1) {
    S().redo();
    await nhip();
  }
  check('B11 lùi/tiến qua bước áp-mọi-ảnh không dựng lại doc cho ảnh đã gỡ', !(B in DS().docs));

  // B12 mở/đóng thư mục không thành bước; ⌘Z giữ trạng thái gập hiện tại
  phim('Escape', win);
  DS().select(tx.id);
  const gid = DS().groupSelected(A, 'Nhóm');
  await nhip();
  phim('Escape', win);
  DS().updateLayer(A, 'R1', { dx: 0.2 });
  await nhip();
  check('B12 bước dời chụp thư mục đang MỞ', dinh()?.design?.[0].after!.groups?.find((x) => x.id === gid)?.collapsed === false);
  const h12 = hLen();
  DS().toggleGroupCollapsed(A, gid!);
  await nhip();
  check('B12 gập thư mục ⇒ +0 bước', hLen() === h12);
  S().undo();
  await nhip();
  const gap = docA()!.groups?.find((x) => x.id === gid)?.collapsed;
  check('B12 ⌘Z một bước khác KHÔNG bật lại thư mục vừa gập', gap === true);

  // B13 cửa gộp của pushHistory: params → design → params trong CÙNG một lượt
  phim('Escape', win);
  const h13 = hLen();
  const vig0 = (S().photos[A].params as any).color.vibrance;
  S().setParam('color.vibrance' as any, 11 as any, 'commit');
  DS().updateLayer(A, 'R2', { dy: 0.3 });
  S().setParam('color.vibrance' as any, 12 as any, 'commit');
  await nhip();
  const nhan = S().history.slice(h13, S().historyIndex + 1).map((e) => (e.design ? 'D' : 'P')).join('');
  check('B13 params/design/params cùng lượt ⇒ P D P (không gộp params vào bước design)', nhan === 'PDP', nhan);
  S().undo();
  await nhip();
  S().undo();
  await nhip();
  S().undo();
  await nhip();
  check('B13 ba ⌘Z trả vibrance + dy về trước', (S().photos[A].params as any).color.vibrance === vig0 && docA()!.layers.find((l) => l.id === 'R2')!.dy === ba[1].dy);
  S().redo();
  S().redo();
  S().redo();
  await nhip();

  // B14 ⌘Z giữa cử chỉ chưa nhả: bước đang chờ chốt TRƯỚC rồi mới lùi
  const truoc14 = docA()!.layers.find((l) => l.id === 'R3')!.dx;
  ptr('pointerdown');
  DS().updateLayer(A, 'R3', { dx: 0.45 });
  await nhip();
  S().undo();
  await nhip();
  ptr('pointerup');
  await nhip();
  await nhip();
  check('B14 ⌘Z khi cú kéo còn chờ ⇒ lùi ĐÚNG cú kéo ấy', docA()!.layers.find((l) => l.id === 'R3')!.dx === truoc14);
  S().redo();
  await nhip();

  // B16 phương án
  phim('Escape', win);
  DS().chupPhuongAn(A);
  const pa = DS().phuongAn[A]?.[0];
  DS().updateLayer(A, 'R1', { dx: -0.2 });
  await nhip();
  const sauSua = docA();
  if (pa && GHI) {
    GHI.datNhanKeTiep(L ? L.nhanBuoc('phuongan', pa.so, '') : 'x');
    DS().restoreDoc(A, pa.doc);
    await nhip();
  }
  check('B16 quay về phương án ⇒ doc = phương án (tham chiếu), một bước có nhãn riêng', !!pa && docA() === pa.doc && dinh()?.label === `design:phuongan|${pa.so}|`);
  S().undo();
  await nhip();
  check('B16 ⌘Z quay lại bố cục vừa sửa', docA() === sauSua);

  // B17 nút Hoàn tác trên toast
  if (GHI) {
    phim('Escape', win);
    DS().removeLayer(A, 'R3');
    const buoc = GHI.chotNgay();
    check('B17 chotNgay trả đúng bước vừa chốt (là bước đang đứng)', !!buoc && S().history[S().historyIndex] === buoc);
    check('B17 lượt không đổi gì ⇒ chotNgay trả null (không trả bước CŨ)', GHI.chotNgay() === null);
  }

  // B19 một nguồn sự thật: nhật ký riêng đã gỡ
  const ds: any = DS();
  check('B19 useDesignStore không còn ngăn xếp riêng (paintUndo/styleUndo/undoStroke/undoStyle)', !('paintUndo' in ds) && !('styleUndo' in ds) && !('undoStroke' in ds) && !('undoStyle' in ds));

  /* ═══ C · RAM ═════════════════════════════════════════════════════════════════════════════ */
  console.log('C · RAM sau 200 bước với 10 layer ảnh 4 MB');
  {
    const gc: (() => void) | undefined = (globalThis as any).gc;
    const heap = (): number => {
      gc?.();
      gc?.();
      return process.memoryUsage().heapUsed;
    };
    S().selectPhoto(C);
    await nhip();
    const bon = 'data:image/png;base64,' + 'Q'.repeat(4 * 1024 * 1024);
    const anhs = Array.from({ length: 10 }, (_, i) => ({ ...D.makeImage(`${bon}#${i}`, 1.5), id: `IMG${i}`, name: `Ảnh ${i}` }));
    for (const l of anhs) DS().addLayer(C, l);
    await nhip();
    phim('Escape', win);
    const m0 = heap();
    for (let i = 0; i < 200; i += 1) {
      phim('Escape', win);
      const id = `IMG${i % 10}`;
      if (i % 2) DS().updateLayer(C, id, { dx: (i % 17) * 0.01 });
      else DS().updateLayer(C, id, { opacity: 0.5 + (i % 5) * 0.1 });
      await Promise.resolve();
      await Promise.resolve();
    }
    await nhip();
    const m1 = heap();
    const tang = (m1 - m0) / 1024 / 1024;
    const rieng = L ? L.byteRiengLichSu(S().history, DS().docs) : -1;
    check('C1 200 bước ⇒ phần lịch sử giữ riêng < 256 KB (ảnh 40 MB dùng chung)', rieng >= 0 && rieng < 256 * 1024, `${rieng} byte`);
    check('C1 200 bước ⇒ heap tăng < 8 MB', tang < 8, `${tang.toFixed(2)} MB${gc ? '' : ' (không có gc — chạy qua npm run)'}`);
    // Đối chứng dương: lối sao chép (structuredClone mỗi bước) — 20 bước.
    const giu: Doc[] = [];
    const m2 = heap();
    for (let i = 0; i < 20; i += 1) giu.push(structuredClone(DS().docs[C]!));
    const m3 = heap();
    const tangClone = (m3 - m2) / 1024 / 1024;
    check('C2 ĐỐI CHỨNG: 20 bước sao chép doc ⇒ heap tăng ≥ 20× lối tham chiếu (≥ 400 MB)', tangClone >= 400 && tangClone >= 20 * Math.max(tang, 0.5), `${tangClone.toFixed(0)} MB cho ${giu.length} bản`);
    giu.length = 0;
    // Xoá 3 ảnh ⇒ lịch sử giữ riêng đúng 3 tài sản
    phim('Escape', win);
    for (const id of ['IMG0', 'IMG1', 'IMG2']) DS().removeLayer(C, id);
    await nhip();
    const rieng2 = L ? L.byteRiengLichSu(S().history, DS().docs) : -1;
    const ba4 = 3 * (bon.length + 2);
    check('C3 xoá 3 ảnh 4 MB ⇒ lịch sử giữ riêng ≈ 12 MB (mỗi ảnh một lần)', rieng2 >= ba4 && rieng2 < ba4 + 512 * 1024, `${(rieng2 / 1024 / 1024).toFixed(2)} MB`);
    S().selectPhoto(A);
    await nhip();
  }

  /* ═══ D · PHÍM ════════════════════════════════════════════════════════════════════════════ */
  console.log('D · ⌘Z khi cầm cọ đi đúng một cửa');
  {
    const { useShortcuts } = await import('../../src/hooks/useShortcuts');
    let undo = 0;
    let redo = 0;
    function Probe(): null {
      useShortcuts({ onUndo: () => { undo += 1; }, onRedo: () => { redo += 1; } } as any);
      return null;
    }
    const host = win.document.createElement('div');
    win.document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () => { root.render(React.createElement(Probe)); });
    (win.document.activeElement as any)?.blur?.();
    DS().setBrush({ on: true });
    await act(async () => { phim('z', win.document.body, true); });
    await act(async () => { phim('z', win.document.body, true, true); });
    check('D1 cầm cọ + ⌘Z ⇒ onUndo chạy đúng 1 lần (mã cũ: 0 — nhường cho nhật ký nét riêng)', undo === 1, `undo=${undo}`);
    check('D1 cầm cọ + ⇧⌘Z ⇒ onRedo chạy đúng 1 lần', redo === 1, `redo=${redo}`);
    DS().setBrush({ on: false });
    await act(async () => { root.unmount(); });
    host.remove();
  }

  /* ═══ E · UI ══════════════════════════════════════════════════════════════════════════════ */
  console.log('E · bảng Lịch sử của tab Thiết kế');
  try {
    const { DesignLichSu } = await import('../../src/components/panels/DesignLichSu');
    setLang('vi');
    win.localStorage.setItem('retouch.designHistoryOpen', '1');
    const host = win.document.createElement('div');
    win.document.body.appendChild(host);
    const root = createRoot(host);
    /* Ảnh C: khối C vừa đẩy 200+ bước của C, trần 80 đã đẩy hết bước của A ra — đúng luật trần chung. */
    S().selectPhoto(C);
    await nhip();
    await act(async () => { root.render(React.createElement(DesignLichSu, { photoId: C })); });
    const hang = () => [...host.querySelectorAll('button[role="listitem"]')] as HTMLButtonElement[];
    const soBuoc = photoHistorySteps(S().history, C).length;
    check('E1 số hàng = số bước của ảnh trong ngăn xếp chung', hang().length === soBuoc, `${hang().length}/${soBuoc}`);
    check('E1 hàng đang đứng được đánh dấu', host.querySelectorAll('[data-current="true"]').length === 1);
    const coNhanViet = hang().some((b) => /Dời|Sửa chữ|Nét cọ|Thêm lớp/.test(b.textContent ?? ''));
    check('E1 nhãn bước Thiết kế dịch sang tiếng Việt', coNhanViet);
    const idxTruoc = S().historyIndex;
    await act(async () => { hang()[1].click(); });
    await nhip();
    check('E2 bấm một hàng = nhảy tới bước ấy (jumpToHistory)', S().historyIndex !== idxTruoc && S().historyIndex === photoHistorySteps(S().history, C)[1].index);
    await act(async () => { S().jumpToHistory(idxTruoc); });
    await nhip();
    const nutChup = [...host.querySelectorAll('button')].find((b) => /Lưu phương án/.test(b.textContent ?? ''));
    const pa0 = DS().phuongAn[C]?.length ?? 0;
    await act(async () => { nutChup?.click(); });
    check('E3 nút «Lưu phương án» chụp thêm một phương án', (DS().phuongAn[C]?.length ?? 0) === pa0 + 1);
    check('E3 phương án hiện thành nút «Phương án n»', [...host.querySelectorAll('button')].some((b) => /^Phương án \d+$/.test(b.textContent ?? '')));

    // E4 · Lưu bền vững phương án (snapshot) qua đóng/mở phiên (`designSession.ts` + `restoreDocs`)
    const { buildDesignSessionDoc, parseDesignSessionDoc, rehydrateDoc } = await import('../../src/lib/designSession');
    const savedDoc = buildDesignSessionDoc({
      ...S(),
      docs: DS().docs,
      phuongAn: DS().phuongAn,
    });
    const parsedDoc = parseDesignSessionDoc(JSON.stringify(savedDoc));
    check(
      'E4a `buildDesignSessionDoc` + `parseDesignSessionDoc` giữ nguyên phương án (snapshot) đã lưu',
      (parsedDoc.phuongAn?.[C]?.length ?? 0) === (DS().phuongAn[C]?.length ?? 0) &&
        parsedDoc.phuongAn?.[C]?.[0]?.so === DS().phuongAn[C]?.[0]?.so,
      `parsed=${parsedDoc.phuongAn?.[C]?.length}`,
    );
    const rehydratedPa: Record<string, typeof DS extends () => { phuongAn: Record<string, infer V> } ? V : never> = {};
    for (const [pid, ds] of Object.entries(parsedDoc.phuongAn ?? {})) {
      rehydratedPa[pid] = ds.map((pa) => ({ ...pa, doc: rehydrateDoc(pa.doc, (p) => `asset://localhost/${encodeURIComponent(p)}`) }));
    }
    const oldPaCount = DS().phuongAn[C]?.length ?? 0;
    DS().clearAll();
    check('E4b clearAll dọn sạch phương án trong RAM', (DS().phuongAn[C]?.length ?? 0) === 0);
    DS().restoreDocs(parsedDoc.docs, rehydratedPa);
    check('E4c restoreDocs khôi phục trọn phương án + nội dung lớp sau khi mở lại', (DS().phuongAn[C]?.length ?? 0) === oldPaCount && (DS().phuongAn[C]?.[0]?.doc.layers.length ?? 0) > 0);
    await act(async () => { root.unmount(); });
    host.remove();
    setLang('en');
  } catch (e) {
    check('E dựng bảng Lịch sử', false, e instanceof Error ? e.stack ?? e.message : String(e));
  }

  console.log(`\n${passed} phép ✓ · ${failures.length} ✗`);
  if (failures.length) {
    for (const f of failures) console.log(`  ✗ ${f}`);
    process.exitCode = 1;
  }
}
