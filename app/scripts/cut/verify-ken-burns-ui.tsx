/**
 * CỔNG: KEN BURNS TRÊN DOM THẬT (HM-AI-07) — nửa giao diện của `check:cut:kenburns`.
 *
 * Nạp `BangBienDoiClip` và `HopClipAnh` qua vite (cùng khuôn `verify-anh-clip-ui.tsx`), tiếng Việt bật:
 *   · nhóm Biến đổi có khối «Ken Burns»: bốn nút tiếng Việt, biên độ mặc định «Vừa»;
 *   · bấm «Vào gần» ⇒ GHI MỐC cỡ 102 → 114 (một nguồn sự thật: không trường preset nào), cờ `muot`,
 *     ĐÚNG MỘT bước hoàn tác mang nhãn «Apply Ken Burns», và một câu nói rõ vì sao hướng vào giữa
 *     (bản không-cài không dò được mặt — nút không im lặng); ⌘Z trả clip về trơn;
 *   · công tắc «Chuyển động mượt» chỉ hiện khi có chuyển động, tắt ⇒ cờ về false;
 *   · «Mạnh» + «Lia phải» ⇒ cỡ đứng 122, x giảm;
 *   · tỉa clip ⇒ dòng HỎI «áp lại» hiện đúng số giây; bấm ⇒ mốc giãn về độ dài mới, dòng tắt;
 *   · xoay 10° ⇒ bốn nút tắt và nói lý do (đối chứng: trước đó nút bật);
 *   · hộp «Biến ảnh thành clip» có ô «Chuyển động», mặc định «Không» (IDENTITY của cú thả ảnh).
 *
 * Chạy: npx tsx scripts/cut/verify-ken-burns-ui.tsx (nằm trong npm run check:cut:kenburns)
 */
import { moMoiTruong } from './dom-that';
const { win } = moMoiTruong();

import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

let dem = 0;
const hong: string[] = [];
function check(ten: string, ok: boolean, chiTiet = ''): void {
  dem += 1;
  console.log(`  ${ok ? '✓' : '✗'} ${ten}${ok ? '' : ` — ${chiTiet}`}`);
  if (!ok) hong.push(ten);
}

const { createServer } = await import('vite');
const vite = await createServer({
  configFile: false,
  root: APP,
  logLevel: 'error',
  appType: 'custom',
  server: { middlewareMode: true, hmr: false },
  define: { __APP_VERSION__: '"0.0.0"' },
});
try {
  const React = await import('react');
  const { act } = React;
  const { createRoot } = await import('react-dom/client');
  const i18n = await vite.ssrLoadModule('/src/lib/i18n.ts');
  i18n.setLang('vi');
  const { useStore } = await vite.ssrLoadModule('/src/cut/store/useStore.ts');
  const { useStore: useHostStore } = await vite.ssrLoadModule('/src/store/useStore.ts');
  const { BangBienDoiClip } = await vite.ssrLoadModule('/src/cut/components/BangBienDoiClip.tsx');
  const { HopClipAnh } = await vite.ssrLoadModule('/src/cut/components/HopClipAnh.tsx');

  const doc = win.document as Document;
  const nutTheoChu = (chu: string, goc: ParentNode = doc) =>
    [...goc.querySelectorAll('button')].find((b) => (b.textContent ?? '').trim() === chu) as HTMLButtonElement | undefined;
  const khoi = () => doc.querySelector('[data-clip-kenburns]') as HTMLElement | null;
  const doi = async () => { await act(async () => { await new Promise((r) => setTimeout(r, 20)); }); };

  console.log('\n─── U · KHỐI KEN BURNS TRONG NHÓM BIẾN ĐỔI (DOM thật, tiếng Việt)');
  useStore.setState({
    segments: [{ id: 'kb', startTime: 0, endTime: 4, timelineStart: 0, tag: 'Ảnh 1', isRetained: true }],
    sources: [], videoDuration: 4, currentTime: 1, undoStack: [], redoStack: [],
  });
  const host = doc.createElement('div');
  doc.body.appendChild(host);
  const root = createRoot(host);
  const Bang = () => {
    const clip = useStore((s: { segments: Array<{ id: string }> }) => s.segments[0]);
    return clip ? React.createElement(BangBienDoiClip, { clip }) : null;
  };
  await act(async () => { root.render(React.createElement(Bang)); });

  const k = khoi();
  check('khối Ken Burns nằm trong nhóm Biến đổi', !!k && !!k.closest('[data-clip-nhom="biendoi"]'));
  check('nhãn «Ken Burns»', (k?.textContent ?? '').includes('Ken Burns'));
  const bon = ['Vào gần', 'Lùi xa', 'Lia trái', 'Lia phải'].map((c) => nutTheoChu(c, k ?? doc));
  check('bốn nút tiếng Việt, đang bật', bon.every((b) => b && !b.disabled), bon.map((b) => b?.textContent).join('|'));
  check('biên độ mặc định «Vừa» (Nhẹ · Vừa · Mạnh)', nutTheoChu('Vừa', k ?? doc)?.getAttribute('aria-pressed') === 'true'
    && !!nutTheoChu('Nhẹ', k ?? doc) && !!nutTheoChu('Mạnh', k ?? doc));
  check('clip trơn: chưa có công tắc mượt, chưa có dòng áp lại', !doc.querySelector('[data-kenburns-muot]') && !doc.querySelector('[data-kenburns-lech]'));

  const truocUndo = useStore.getState().undoStack.length;
  const toastTruoc = useHostStore.getState().toasts.length;
  await act(async () => { bon[0]?.click(); });
  await doi();
  let seg = useStore.getState().segments[0];
  const co = seg.bienDoi?.duongCong?.co ?? [];
  check('«Vào gần» ghi hai mốc cỡ 102 → 114 trải 0…4 s', co.length === 2 && co[0].giaTri === 102 && co[1].giaTri === 114 && co[1].tSec === 4, JSON.stringify(co));
  check('… và mốc x/y, cờ muot, KHÔNG trường preset nào', !!seg.bienDoi?.duongCong?.x && !!seg.bienDoi?.duongCong?.y && seg.bienDoi?.muot === true
    && Object.keys(seg.bienDoi ?? {}).every((kk) => ['co', 'x', 'y', 'xoay', 'mo', 'duongCong', 'muot'].includes(kk)), JSON.stringify(Object.keys(seg.bienDoi ?? {})));
  check('ĐÚNG MỘT bước hoàn tác, nhãn «Apply Ken Burns»', useStore.getState().undoStack.length === truocUndo + 1 && useStore.getState().historyLabel === 'Apply Ken Burns',
    `${useStore.getState().undoStack.length - truocUndo} · ${useStore.getState().historyLabel}`);
  const moi = useHostStore.getState().toasts.slice(toastTruoc).map((x: { text: string }) => x.text);
  check('nói ra vì sao hướng vào giữa (không dò được mặt ở bản không-cài)', moi.some((x: string) => x.includes('Không thấy khuôn mặt')), moi.join(' | '));
  check('công tắc «Chuyển động mượt» hiện và đang bật', !!doc.querySelector('[data-kenburns-muot]')
    && (doc.querySelector('[data-kenburns-muot]')?.textContent ?? '').includes('Chuyển động mượt')
    && doc.querySelector('[data-kenburns-muot] button[aria-pressed]')?.getAttribute('aria-pressed') === 'true');
  await act(async () => { (doc.querySelector('[data-kenburns-muot] button[aria-pressed]') as HTMLElement | null)?.click(); });
  check('tắt công tắc ⇒ cờ muot về false, mốc giữ nguyên', useStore.getState().segments[0].bienDoi?.muot !== true
    && useStore.getState().segments[0].bienDoi?.duongCong?.co?.length === 2);
  await act(async () => { useStore.getState().undo(); useStore.getState().undo(); });
  check('⌘Z hai lần (công tắc, Ken Burns) ⇒ clip trơn như trước', useStore.getState().segments[0].bienDoi === undefined, JSON.stringify(useStore.getState().segments[0].bienDoi));

  await act(async () => { nutTheoChu('Mạnh', khoi() ?? doc)?.click(); });
  await act(async () => { nutTheoChu('Lia phải', khoi() ?? doc)?.click(); });
  await doi();
  seg = useStore.getState().segments[0];
  const dc = seg.bienDoi?.duongCong;
  check('«Mạnh» + «Lia phải» ⇒ cỡ đứng 122, x giảm, y đứng', dc?.co?.[0].giaTri === 122 && dc?.co?.[1].giaTri === 122
    && (dc?.x?.[0].giaTri ?? 0) > (dc?.x?.[1].giaTri ?? 0) && dc?.y?.[0].giaTri === dc?.y?.[1].giaTri, JSON.stringify(dc));

  await act(async () => { useStore.getState().updateSegment('kb', { endTime: 3 }); });
  const lech = doc.querySelector('[data-kenburns-lech]');
  check('tỉa 4 → 3 s ⇒ dòng HỎI áp lại, đúng số giây', !!lech && (lech.textContent ?? '').includes('Chuyển động trải 4 giây, clip giờ dài 3 giây.'), lech?.textContent ?? '(không có)');
  await act(async () => { (doc.querySelector('[data-kenburns-ap-lai]') as HTMLButtonElement | null)?.click(); });
  seg = useStore.getState().segments[0];
  check('bấm «Áp lại» ⇒ mốc giãn về 0…3 s, dòng tắt', seg.bienDoi?.duongCong?.x?.[1].tSec === 3 && !doc.querySelector('[data-kenburns-lech]'), JSON.stringify(seg.bienDoi?.duongCong?.x));

  await act(async () => { useStore.getState().updateSegment('kb', { bienDoi: { ...seg.bienDoi, xoay: 10 } }); });
  const tat = ['Vào gần', 'Lùi xa', 'Lia trái', 'Lia phải'].map((c) => nutTheoChu(c, khoi() ?? doc));
  check('xoay 10° ⇒ bốn nút tắt', tat.every((b) => b?.disabled === true));
  check('… và nói lý do bằng chữ', (doc.querySelector('[data-kenburns-ly-do]')?.textContent ?? '').includes('Đặt Xoay về 0°'));
  await act(async () => root.unmount());
  host.remove();

  console.log('\n─── U2 · TIMELINE §7.5: «Chuyển động mượt» BẬT sẵn cho animation X/Y/Zoom TAY mới; clip cũ giữ cờ đã lưu');
  {
    const { dauBienDoi } = await vite.ssrLoadModule('/src/cut/core/bienDoiClip.ts');
    const { chuoiChuyenDongMuot } = await vite.ssrLoadModule('/src/cut/engine/chuyenDongMuot.ts');
    const h3 = doc.createElement('div');
    doc.body.appendChild(h3);
    const r3 = createRoot(h3);
    const datClip = async (bienDoi?: unknown) => {
      await act(async () => {
        useStore.setState({ segments: [{ id: 'kb', startTime: 0, endTime: 4, timelineStart: 0, tag: 'Ảnh 1', isRetained: true, ...(bienDoi ? { bienDoi } : {}) }],
          currentTime: 1, undoStack: [], redoStack: [] });
      });
    };
    const moc = (k: string) => doc.querySelector(`[data-clip-moc="${k}"]`) as HTMLButtonElement | null;
    const bd = () => useStore.getState().segments[0].bienDoi;
    await datClip();
    await act(async () => { r3.render(React.createElement(Bang)); });
    await act(async () => { moc('x')?.click(); });
    check('clip trơn + mốc X tay đầu tiên ⇒ cờ muot BẬT, đúng một bước undo', bd()?.muot === true && !!bd()?.duongCong?.x && useStore.getState().undoStack.length === 1,
      JSON.stringify(bd()));
    // Có chuyển động thật (Zoom 100 → 120, dựng thẳng vào store, không phải bước undo) ⇒ công tắc hiện, đang bật; con dấu
    // render + argv đi đường mượt. Chờ quá cửa gộp undo 900 ms: cú bấm công tắc là một bước RIÊNG như ngoài đời.
    await act(async () => {
      useStore.setState({ segments: [{ ...useStore.getState().segments[0], bienDoi: { ...bd(), duongCong: { co: [{ tSec: 0, giaTri: 100 }, { tSec: 4, giaTri: 120 }] } } }] });
      await new Promise((r) => setTimeout(r, 950));
    });
    const dauBat = dauBienDoi(bd());
    const nutMuot = () => doc.querySelector('[data-kenburns-muot] button[aria-pressed]') as HTMLElement | null;
    check('… công tắc «Chuyển động mượt» hiện và BẬT; con dấu có «muot», argv có perspective',
      nutMuot()?.getAttribute('aria-pressed') === 'true' && dauBat.includes('"muot"')
        && (chuoiChuyenDongMuot({ bienDoi: bd(), vao: 'v', ra: 'vmotion', rate: 1, fps: 30, doDaiNguon: 4 }) ?? '').includes('perspective'), dauBat);
    const undoTruoc = useStore.getState().undoStack.length;
    await act(async () => { nutMuot()?.click(); });
    check('tắt công tắc ⇒ cờ vắng, con dấu KHÁC (không «muot»), một bước undo', bd()?.muot !== true && dauBienDoi(bd()) !== dauBat
      && !dauBienDoi(bd()).includes('muot') && useStore.getState().undoStack.length === undoTruoc + 1, dauBienDoi(bd()));
    await act(async () => { useStore.getState().undo(); });
    check('⌘Z ⇒ cờ bật lại, con dấu trở về y cũ', bd()?.muot === true && dauBienDoi(bd()) === dauBat);
    await act(async () => { useStore.getState().undo(); });
    check('⌘Z tiếp ⇒ clip trơn như trước mốc đầu', bd() === undefined, JSON.stringify(bd()));

    // Clip CŨ đã có mốc, không mang cờ (hành vi đã lưu = tắt) ⇒ thêm mốc Zoom KHÔNG bật cờ; con dấu không có «muot».
    await datClip({ x: 50, duongCong: { x: [{ tSec: 0, giaTri: 10 }, { tSec: 4, giaTri: 90 }] } });
    await act(async () => { moc('co')?.click(); });
    check('clip cũ có mốc X, cờ vắng + thêm mốc Zoom ⇒ cờ vẫn vắng, công tắc TẮT, con dấu không «muot»',
      !!bd()?.duongCong?.co && bd()?.muot !== true && nutMuot()?.getAttribute('aria-pressed') === 'false' && !dauBienDoi(bd()).includes('muot'), JSON.stringify(bd()));
    // Đối chứng: kênh Xoay không phải X/Y/Zoom ⇒ mốc đầu tiên không bật cờ.
    await datClip();
    await act(async () => { moc('xoay')?.click(); });
    check('ĐỐI CHỨNG: mốc Xoay đầu tiên ⇒ cờ vắng', !!bd()?.duongCong?.xoay && bd()?.muot !== true, JSON.stringify(bd()));
    await act(async () => r3.unmount());
    h3.remove();
  }

  console.log('\n─── V · HỘP «BIẾN ẢNH THÀNH CLIP» — ô Chuyển động');
  {
    useStore.setState({ previewFraming: '9:16', sources: [] });
    const h2 = doc.createElement('div');
    doc.body.appendChild(h2);
    const r2 = createRoot(h2);
    await act(async () => {
      r2.render(React.createElement(HopClipAnh, { anh: ['/a/1.jpg'], onDong: () => {}, napNguon: async () => {} }));
    });
    const hop = doc.querySelector('[role="dialog"]');
    check('hộp có ô «Chuyển động»', (hop?.textContent ?? '').includes('Chuyển động'));
    const nam = ['Không', 'Vào gần', 'Lùi xa', 'Lia', 'Xen kẽ'].map((c) => nutTheoChu(c, hop ?? doc));
    check('năm lựa chọn tiếng Việt', nam.every(Boolean), nam.map((b) => b?.textContent).join('|'));
    check('mặc định «Không» — cú thả ảnh ra đúng như bản trước', nam[0]?.getAttribute('aria-pressed') === 'true' && nam[4]?.getAttribute('aria-pressed') === 'false');
    await act(async () => { nam[4]?.click(); });
    check('bấm «Xen kẽ» ⇒ chọn', nam[4]?.getAttribute('aria-pressed') === 'true');
    await act(async () => r2.unmount());
    h2.remove();
  }
} finally {
  await vite.close();
}

console.log(`\n${hong.length ? '✗' : '✓'} Ken Burns (giao diện): ${dem - hong.length}/${dem} phép xanh`);
if (hong.length) process.exit(1);
