/**
 * CỔNG: HỘP «MẪU DỰNG» TRÊN DOM THẬT (HM-AI-25 + HM-FC-26) — nửa giao diện của `check:cut:mau`.
 *
 * Nạp hộp qua vite (cùng khuôn `verify-anh-clip-ui.tsx`), tiếng Việt bật, rồi soi:
 *   · DANH SÁCH: hộp thoại THẬT (`role=dialog` + `aria-modal`); bản không-cài nói lý do và nút «Lưu dự án
 *     này làm mẫu» MỜ kèm lý do (không ẩn, không câm).
 *   · LẤP: ô bày theo thứ tự timeline kèm số giây cần (dấu phẩy thập phân); nút «Tạo dự án» mờ + lý do
 *     ĐẦU TIÊN; «Chọn nhiều file…» lấp lần lượt; tư liệu NGẮN hơn ô ⇒ hàng ô cảnh báo + nút mờ với số
 *     đúng; đổi file ⇒ lý do chuyển sang ô chữ; điền đủ ⇒ nút sáng; bấm ⇒ dự án MỚI thật trong store (chữ
 *     đã điền, đường mới, điểm cắt giữ nguyên, nhãn hoàn tác «Tạo từ mẫu», ngăn hoàn tác trống).
 *     Đối chứng: tư liệu đủ dài nhưng ô chữ trống ⇒ nút vẫn mờ.
 *     Nút «Gợi ý chữ bằng AI» ở nhãn ô chữ (HM-AI-20 lát 1): bản không-cài ⇒ MỜ + lý do thật.
 *   · LƯU: nguồn theo thứ tự timeline, tên ô mặc định, ô chữ tìm thấy; tắt hết ô / xoá tên ⇒ nút mờ + lý do.
 *   · LÁT 2 (B2): ô ngắn ⇒ hiện «Tư liệu ngắn hơn ô», mặc định «Chặn»; chọn «Giữ khung cuối» ⇒ hàng ô nói giữ
 *     bao lâu, nút sáng; «Từ giây» vẫn SỬA ĐƯỢC và số giây giữ đi theo; tên khách dài ⇒ dự án tạo ra có lớp
 *     chữ mang hộp chữ HM-FC-19 (đường `taoDuAnTuMau` thật), clip giữ khung đúng số. Danh sách: «Nhập mẫu…»
 *     có mặt, bản không-cài MỜ + lý do.
 *
 * Chạy: npx tsx scripts/cut/verify-mau-dung-ui.tsx (nằm trong npm run check:cut:mau)
 */
import { goInput, moMoiTruong } from './dom-that';
const { win } = moMoiTruong();

import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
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
  /* Kho gom vite RIÊNG trong thư mục tạm — `node_modules` của worktree là symlink về kho chính. */
  cacheDir: process.env.SKY_VITE_CACHE || join(tmpdir(), 'sky-mau-dung-ui-vite'),
});
try {
  const React = await import('react');
  const { act } = React;
  const { createRoot } = await import('react-dom/client');
  const i18n = await vite.ssrLoadModule('/src/lib/i18n.ts');
  i18n.setLang('vi');
  const { useStore } = await vite.ssrLoadModule('/src/cut/store/useStore.ts');
  const { HopMauDung, ManLapMau, ManLuuMau } = await vite.ssrLoadModule('/src/cut/components/HopMauDung.tsx');
  const { danhDauMau, THU_VIEN_MAU_RONG } = await vite.ssrLoadModule('/src/cut/core/mauDung.ts');
  const { tracksMacDinh } = await vite.ssrLoadModule('/src/cut/core/track.ts');
  const { DEFAULT_RENDER_SETTINGS } = await vite.ssrLoadModule('/src/cut/core/types.ts');
  const { engine } = await vite.ssrLoadModule('/src/cut/engine/index.ts');

  const doc = win.document as Document;
  const hop = () => doc.querySelector('[role="dialog"]');
  const chuHop = () => hop()?.textContent ?? '';
  const nutTheoChu = (chu: string) =>
    [...doc.querySelectorAll('button')].find((b) => (b.textContent ?? '').trim() === chu) as HTMLButtonElement | undefined;
  const cho = () => act(async () => { await new Promise((r) => setTimeout(r, 20)); });

  const mount = async (el: unknown) => {
    const host = doc.createElement('div');
    doc.body.appendChild(host);
    const root = createRoot(host);
    await act(async () => { root.render(el as never); });
    return async () => { await act(async () => root.unmount()); host.remove(); };
  };

  const seg = (id: string, sourceId: string | undefined, startTime: number, endTime: number, timelineStart: number) => ({
    id, ...(sourceId ? { sourceId } : {}), startTime, endTime, timelineStart, tag: id, isRetained: true, overlayIds: [], musicIds: [],
  });
  const duAn = {
    format: 'fastcut-project', version: 4, savedAt: '', appVersion: '',
    sources: [
      { id: 'S1', path: '/m/a.mp4', name: 'a.mp4', sizeBytes: 1 },
      { id: 'S2', path: '/m/b.mov', name: 'b.mov', sizeBytes: 1 },
      { id: 'S3', path: '/m/c.mp4', name: 'c.mp4', sizeBytes: 1 },
    ],
    csvFileName: '',
    segments: [
      seg('c1', undefined, 12.5, 16, 0), seg('c2', undefined, 20, 22.4, 3.5),
      seg('c3', 'S2', 4, 9, 5.9), seg('c5', 'S2', 30, 31.5, 10.9), seg('c4', 'S3', 0, 4, 12.4),
    ],
    overlays: [
      { id: 't1', type: 'text', text: '{{Tên cô dâu}} & {{Tên chú rể}}', startTime: 0, duration: 3, positionX: 50, positionY: 80, opacity: 1 },
      { id: 't2', type: 'text', text: '{{Ngày cưới}}', startTime: 13, duration: 3, positionX: 50, positionY: 85, opacity: 1 },
    ],
    musicTracks: [],
    tracks: tracksMacDinh(),
    cutSettings: { ...DEFAULT_RENDER_SETTINGS, outputDir: '/khach-A' },
    autoSnapping: true, mainTrackMagnet: false, previewFraming: '9:16',
  };
  const mau = danhDauMau(duAn, [
    { nguonId: 'S1', ten: 'Clip cổng' }, { nguonId: 'S2', ten: 'Trao nhẫn' }, { nguonId: 'S3', ten: 'Ảnh cô dâu' },
  ]);

  console.log('\n─── A · DANH SÁCH (bản không-cài)');
  {
    useStore.setState({ sources: [{ id: 'X', ref: { path: '/v.mp4', name: 'v.mp4', sizeBytes: 1 }, probe: null, url: null }] });
    const dong = { n: 0 };
    const go = await mount(React.createElement(HopMauDung, { onDong: () => { dong.n += 1; } }));
    await cho();
    const h = hop();
    check('là hộp thoại thật (role=dialog + aria-modal)', !!h && h.getAttribute('aria-modal') === 'true');
    check('tiêu đề tiếng Việt «Mẫu dựng»', chuHop().includes('Mẫu dựng'), chuHop().slice(0, 120));
    check('bản không-cài nói rõ lý do', chuHop().includes('Mẫu dựng cần bản cài'), chuHop());
    const nutLuu = nutTheoChu('Lưu dự án này làm mẫu');
    check('nút «Lưu dự án này làm mẫu» có mặt, MỜ, kèm lý do', !!nutLuu && nutLuu.disabled && (nutLuu.title ?? '').includes('bản cài'),
      `${nutLuu?.disabled} ${nutLuu?.title}`);
    await act(async () => { nutTheoChu('Đóng')?.click(); });
    const nutNhap = nutTheoChu('Nhập mẫu…');
    check('nút «Nhập mẫu…» (lát 2) có mặt, bản không-cài MỜ + lý do', !!nutNhap && nutNhap.disabled && (nutNhap.title ?? '').includes('bản cài'),
      `${nutNhap?.disabled} ${nutNhap?.title}`);
    check('nút Đóng gọi onDong', dong.n === 1, String(dong.n));
    await go();
  }

  console.log('\n─── B · LẤP Ô');
  {
    useStore.setState({ segments: [], overlays: [], musicTracks: [], sources: [] });
    const goc = { pick: engine.pickSources, probe: engine.probe };
    const dai: Record<string, number> = { '/k/1.mp4': 20, '/k/2.mp4': 27, '/k/3.mp4': 9, '/k/2b.mp4': 30 };
    engine.probe = async (ref: { path: string }) => (dai[ref.path] ? {
      durationSec: dai[ref.path], sizeBytes: 1, formatName: 'mov', bitrateBps: 1, streams: [],
      video: { index: 0, codecType: 'video', codecName: 'h264', width: 1080, height: 1920, fps: 30 },
    } : null);
    let lanChon: { path: string; name: string; sizeBytes: number }[] = [
      { path: '/k/1.mp4', name: '1.mp4', sizeBytes: 1 }, { path: '/k/2.mp4', name: '2.mp4', sizeBytes: 1 }, { path: '/k/3.mp4', name: '3.mp4', sizeBytes: 1 },
    ];
    engine.pickSources = async () => lanChon;
    const dong = { n: 0 };
    const go = await mount(React.createElement(ManLapMau, { mau, tenMau: 'Recap 60s', onQuayLai: () => {}, onDong: () => { dong.n += 1; } }));
    const hang = [...doc.querySelectorAll('[data-o-mau]')].map((x) => x.textContent ?? '');
    check('ba ô theo thứ tự timeline, kèm giây cần (dấu phẩy)',
      hang.length === 3 && hang[0].includes('Clip cổng · cần 9,9 giây') && hang[1].includes('Trao nhẫn · cần 27,5 giây') && hang[2].includes('Ảnh cô dâu · cần 4 giây'),
      hang.join(' | '));
    const nutTao = () => nutTheoChu('Tạo dự án');
    check('chưa chọn gì ⇒ «Tạo dự án» MỜ, lý do là ô ĐẦU', !!nutTao()?.disabled && nutTao()!.title === 'Chọn file cho ô «Clip cổng».', nutTao()?.title);
    check('ba ô chữ hiện đủ', ['Tên cô dâu', 'Tên chú rể', 'Ngày cưới'].every((k) => chuHop().includes(k)));

    await act(async () => { nutTheoChu('Chọn nhiều file…')?.click(); });
    await cho();
    const hang2 = [...doc.querySelectorAll('[data-o-mau]')].map((x) => x.textContent ?? '');
    check('«Chọn nhiều file…» lấp lần lượt ba ô', hang2[0].includes('1.mp4 · 20 giây') && hang2[2].includes('3.mp4 · 9 giây'), hang2.join(' | '));
    check('tư liệu ngắn hơn ô ⇒ hàng ô nói số đúng', hang2[1].includes('cần 27,5 giây') && hang2[1].includes('chỉ dài 27 giây'), hang2[1]);
    check('… và nút MỜ với ĐÚNG lý do ấy', !!nutTao()?.disabled && nutTao()!.title.startsWith('Ô «Trao nhẫn» cần 27,5 giây'), nutTao()?.title);

    lanChon = [{ path: '/k/2b.mp4', name: '2b.mp4', sizeBytes: 1 }];
    const nutDoi = [...doc.querySelectorAll('[data-o-mau="2"] button')].find((b) => (b.textContent ?? '').trim() === 'Đổi…') as HTMLButtonElement | undefined;
    await act(async () => { nutDoi?.click(); });
    await cho();
    check('đổi file ô 2 ⇒ lý do chuyển sang ô chữ', nutTao()!.title === 'Điền ô chữ «Tên cô dâu».', nutTao()?.title);

    const oChu = [...doc.querySelectorAll('input[id^="mau-chu-"]')] as HTMLInputElement[];
    await act(async () => { goInput(win, oChu[0], 'Lan'); goInput(win, oChu[1], 'Minh'); });
    check('đối chứng: còn một ô chữ trống ⇒ nút vẫn MỜ', !!nutTao()?.disabled && nutTao()!.title === 'Điền ô chữ «Ngày cưới».', nutTao()?.title);
    await act(async () => { goInput(win, oChu[2], '24/09/2026'); });
    check('điền đủ ⇒ «Tạo dự án» SÁNG, chân hộp «3/3 ô · 3 ô chữ · sẵn sàng»', !nutTao()?.disabled && chuHop().includes('3/3 ô · 3 ô chữ · sẵn sàng'),
      `${nutTao()?.disabled} ${nutTao()?.title}`);
    check('không chọn ảnh ⇒ không hiện ô «Nền»', !nutTheoChu('Mờ'));
    /* HM-AI-20 lát 1: nút gợi ý chữ bằng AI ở nhãn «Ô chữ» — bản không-cài ⇒ MỜ, lý do thật bằng tiếng Việt. */
    const nutAi = doc.querySelector('button[aria-label="Gợi ý chữ bằng AI trên máy"]') as HTMLButtonElement | null;
    check('nút «Gợi ý chữ bằng AI» ở nhãn ô chữ: MỜ + lý do thật (bản không-cài)',
      !!nutAi?.disabled && nutAi?.getAttribute('data-llm-ly-do') === 'ban-web' && nutAi?.title === 'Chỉ dùng được trong bản desktop.',
      `${nutAi?.disabled} ${nutAi?.getAttribute('data-llm-ly-do')} ${nutAi?.title}`);

    await act(async () => { nutTao()?.click(); });
    await cho();
    await cho();
    const st = useStore.getState();
    const t1 = st.overlays.find((o: { id: string }) => o.id === 't1');
    const c5 = st.segments.find((s: { id: string }) => s.id === 'c5');
    check('bấm ⇒ dự án MỚI trong store: ba nguồn trỏ tư liệu mới', st.sources.map((s: { ref: { path: string } }) => s.ref.path).join() === '/k/1.mp4,/k/2b.mp4,/k/3.mp4',
      st.sources.map((s: { ref: { path: string } }) => s.ref.path).join());
    check('… chữ đã điền', t1?.text === 'Lan & Minh', t1?.text);
    check('… điểm đặt giữ nguyên, clip dời tương đối (c5 30→26 · timeline 10,9)', c5?.startTime === 26 && c5?.timelineStart === 10.9, JSON.stringify(c5));
    check('… nhãn hoàn tác «Create from template», ngăn hoàn tác trống', st.historyLabel === 'Create from template' && st.undoStack.length === 0,
      `${st.historyLabel} ${st.undoStack.length}`);
    check('… không mang thư mục xuất của mẫu', st.cutSettings.outputDir !== '/khach-A');
    check('… hộp đóng (onDong một lần)', dong.n === 1, String(dong.n));
    engine.pickSources = goc.pick;
    engine.probe = goc.probe;
    await go();
  }

  console.log('\n─── B2 · LÁT 2: giữ khung cuối · «Từ giây» còn sửa · chữ dài vừa khung');
  {
    useStore.setState({ segments: [], overlays: [], musicTracks: [], sources: [] });
    const goc = { pick: engine.pickSources, probe: engine.probe };
    const dai: Record<string, number> = { '/k/1.mp4': 20, '/k/2.mp4': 27, '/k/3.mp4': 9 };
    engine.probe = async (ref: { path: string }) => (dai[ref.path] ? {
      durationSec: dai[ref.path], sizeBytes: 1, formatName: 'mov', bitrateBps: 1, streams: [],
      video: { index: 0, codecType: 'video', codecName: 'h264', width: 1080, height: 1920, fps: 30 },
    } : null);
    engine.pickSources = async () => [
      { path: '/k/1.mp4', name: '1.mp4', sizeBytes: 1 }, { path: '/k/2.mp4', name: '2.mp4', sizeBytes: 1 }, { path: '/k/3.mp4', name: '3.mp4', sizeBytes: 1 },
    ];
    const go = await mount(React.createElement(ManLapMau, { mau, tenMau: 'Recap 60s', onQuayLai: () => {}, onDong: () => {} }));
    const nutTao = () => nutTheoChu('Tạo dự án');
    await act(async () => { nutTheoChu('Chọn nhiều file…')?.click(); });
    await cho();
    const nutChan = nutTheoChu('Chặn');
    const nutGiu = nutTheoChu('Giữ khung cuối');
    check('ô ngắn ⇒ hiện «Tư liệu ngắn hơn ô», mặc định «Chặn» (lát 1)', chuHop().includes('Tư liệu ngắn hơn ô')
      && nutChan?.getAttribute('aria-pressed') === 'true' && nutGiu?.getAttribute('aria-pressed') === 'false',
      `${nutChan?.getAttribute('aria-pressed')} ${nutGiu?.getAttribute('aria-pressed')}`);
    await act(async () => { nutGiu?.click(); });
    const hang2 = () => doc.querySelector('[data-o-mau="2"]');
    check('chọn «Giữ khung cuối» ⇒ hàng ô 2 nói «giữ khung cuối 0,5 giây»', hang2()?.getAttribute('data-giu-cuoi') === '0.5'
      && (hang2()?.textContent ?? '').includes('giữ khung cuối 0,5 giây'), hang2()?.textContent ?? '');
    const tuGiay = hang2()?.querySelector('input[type="number"]') as HTMLInputElement | null;
    check('«Từ giây» của ô vẫn sửa được khi giữ khung', !!tuGiay && !tuGiay.disabled, String(tuGiay?.disabled));
    await act(async () => { if (tuGiay) goInput(win, tuGiay, '0.5'); });
    check('tỉa trong ô: «Từ giây» 0,5 ⇒ số giây giữ đi theo (1 giây)', hang2()?.getAttribute('data-giu-cuoi') === '1'
      && (hang2()?.textContent ?? '').includes('giữ khung cuối 1 giây'), hang2()?.textContent ?? '');
    const oChu = [...doc.querySelectorAll('input[id^="mau-chu-"]')] as HTMLInputElement[];
    await act(async () => {
      goInput(win, oChu[0], 'Nguyễn Thị Phương Thảo'); goInput(win, oChu[1], 'Trần Hoàng Minh Khôi'); goInput(win, oChu[2], '24/09/2026');
    });
    check('giữ khung + đủ chữ ⇒ «Tạo dự án» SÁNG', !nutTao()?.disabled, `${nutTao()?.disabled} ${nutTao()?.title}`);
    await act(async () => { nutTao()?.click(); });
    await cho();
    await cho();
    const st = useStore.getState();
    const c5 = st.segments.find((x: { id: string }) => x.id === 'c5');
    const t1 = st.overlays.find((o: { id: string }) => o.id === 't1');
    check('dự án tạo ra: c5 đọc 26,5 → 27 rồi giữ cuối 1 giây, điểm đặt giữ nguyên', c5?.startTime === 26.5 && Math.abs((c5?.endTime ?? 0) - 27) < 1e-9
      && c5?.giuKhung?.cuoi === 1 && c5?.timelineStart === 10.9, JSON.stringify(c5 && { s: c5.startTime, e: c5.endTime, g: c5.giuKhung, t: c5.timelineStart }));
    check('tên dài ⇒ lớp chữ t1 mang hộp chữ HM-FC-19 (hopRong 364, tuCo 2)', t1?.text === 'Nguyễn Thị Phương Thảo & Trần Hoàng Minh Khôi'
      && t1?.hopRong === 364 && t1?.tuCo === 2, JSON.stringify(t1 && { text: t1.text, hop: t1.hopRong, tuCo: t1.tuCo }));
    const t2 = st.overlays.find((o: { id: string }) => o.id === 't2');
    check('lớp chữ ngắn (ngày) không bị gắn hộp', t2?.text === '24/09/2026' && t2?.hopRong === undefined, JSON.stringify(t2));
    engine.pickSources = goc.pick;
    engine.probe = goc.probe;
    await go();
  }

  console.log('\n─── C · LƯU LÀM MẪU');
  {
    useStore.setState({
      sources: [
        { id: 'S1', ref: { path: '/m/a.mp4', name: 'a.mp4', sizeBytes: 1 }, probe: null, url: null },
        { id: 'S2', ref: { path: '/m/b.mov', name: 'b.mov', sizeBytes: 1 }, probe: null, url: null },
      ],
      // S2 xuất hiện TRƯỚC S1 trên timeline ⇒ S2 là «Ô 1».
      segments: [seg('x1', undefined, 0, 2, 5), seg('x2', 'S2', 0, 2, 0)],
      overlays: duAn.overlays,
      csvFileName: '',
    });
    const go = await mount(React.createElement(ManLuuMau, { thuVien: THU_VIEN_MAU_RONG, onQuayLai: () => {}, onDaLuu: () => {} }));
    const tenO = [...doc.querySelectorAll('input[aria-label="Tên ô"]')] as HTMLInputElement[];
    check('nguồn theo thứ tự timeline, tên ô mặc định «Ô 1», «Ô 2»', tenO.map((x) => x.value).join() === 'Ô 1,Ô 2'
      && (chuHop().indexOf('b.mov') < chuHop().indexOf('a.mp4')), tenO.map((x) => x.value).join());
    check('ô chữ tìm thấy trong lớp chữ', chuHop().includes('Tên cô dâu · Tên chú rể · Ngày cưới'), chuHop());
    const nutLuu = () => nutTheoChu('Lưu mẫu');
    check('mặc định: «Lưu mẫu» sáng, chân hộp «2 ô · 3 ô chữ»', !!nutLuu() && !nutLuu()!.disabled && chuHop().includes('2 ô · 3 ô chữ'));
    const congTac = [...doc.querySelectorAll('button[aria-label="Ô"]')] as HTMLButtonElement[];
    await act(async () => { congTac.forEach((b) => b.click()); });
    check('tắt hết ô ⇒ nút MỜ + lý do', !!nutLuu()?.disabled && nutLuu()!.title === 'Đánh dấu ít nhất một nguồn là ô.', nutLuu()?.title);
    await act(async () => { congTac[0].click(); });
    const tenMau = doc.getElementById('mau-ten') as HTMLInputElement;
    await act(async () => { goInput(win, tenMau, '   '); });
    check('tên mẫu trống ⇒ nút MỜ + lý do', !!nutLuu()?.disabled && nutLuu()!.title === 'Đặt tên cho mẫu.', nutLuu()?.title);
    await go();
  }
} finally {
  await vite.close();
}

console.log(`\n${hong.length ? '✗' : '✓'} hộp «Mẫu dựng»: ${dem - hong.length}/${dem} phép xanh`);
if (hong.length) process.exit(1);
