/**
 * GATE `check:cut:relink:ui` — HỘP «TÌM LẠI FILE BỊ THIẾU» CHẠY THẬT (HM-FC-04).
 *
 *   npx tsx scripts/cut/verify-noi-lai-ui.ts
 *
 * `check:cut:relink` canh LUẬT (thuần) và Rust. Gate này canh DÂY: nút Open thật
 * (`projectFile.openProject`) → `moiNoiLaiNeuThieu` → hộp `HopNoiLaiNguon` thật trong jsdom → bấm
 * «Tìm trong thư mục…» → wrapper IPC thật (`engine/native.ts`) → bấm «Nối lại» → dự án được áp vào
 * store Fast Cut với ĐƯỜNG MỚI. Chỉ một thứ là giả: `window.__TAURI_INTERNALS__.invoke` — phía
 * Rust trả đúng fixture `fixtures/noi-lai-nguon.json` (mà `cargo test noilai_fixture_khop_hop_dong_ts`
 * đã chứng minh Rust trả thật).
 *
 * Sáu cảnh:
 *   1. Open → hộp hiện 6 dòng «Chưa tìm», nút chính TẮT → Tìm → 6 dòng nối được → Nối → store mang
 *      đường mới, toast nói đúng «6/6 file · 3 clip», probe chạy trên ĐƯỜNG MỚI (không đường cũ).
 *   2. IDENTITY: mọi file còn ⇒ không hộp, trả CHÍNH object `doc`, đúng MỘT lời gọi IPC.
 *   3. «Bỏ qua» ⇒ trả CHÍNH object `doc`, không toast nối lại.
 *   4. Không hộp nào gắn ⇒ trả `doc` mà KHÔNG gọi IPC (không một Promise chờ hộp ma).
 *   5. Đang quét: × và «Bỏ qua» khoá, «Dừng» gọi `cancel_cut` với ĐÚNG taskId của lượt quét; lượt
 *      quét bị huỷ không đổi dòng nào.
 *   6. Mơ hồ không gỡ được (probe hỏng) ⇒ ô chọn; chọn tay ⇒ chip «Đã chọn», nút chính bật, áp ra
 *      đúng đường đã chọn.
 */
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { moMoiTruong } from './dom-that';

const HERE = dirname(fileURLToPath(import.meta.url));
const APP = resolve(HERE, '..', '..');

let dem = 0;
const hong: string[] = [];
function check(ten: string, ok: boolean, chiTiet = ''): void {
  dem += 1;
  if (ok) console.log(`  ✓ ${ten}`);
  else {
    hong.push(`${ten}${chiTiet ? ` — ${chiTiet}` : ''}`);
    console.error(`  ✗ ${ten}${chiTiet ? ` — ${chiTiet}` : ''}`);
  }
}

const FX = JSON.parse(readFileSync(join(HERE, 'fixtures', 'noi-lai-nguon.json'), 'utf8')) as {
  ungVien: Array<{ ten: string; duong: string; sizeBytes: number }>;
  thoiLuong: Record<string, number>;
};
const V4 = JSON.parse(readFileSync(join(APP, 'scripts', 'dinhdang', 'fixtures', 'fastcut-project', 'v4.json'), 'utf8'));
const CU = '/Volumes/THE-CU';
const MOI = '/Volumes/SAO-LUU-2';
const NHAC_CUOI = 'Nhạc cưới.mp3'.normalize('NFC');

const seg = (id: string, tl: number, bo: Record<string, unknown>) => ({
  id, startTime: 0, endTime: 10, timelineStart: tl, tag: id, isRetained: true, isSource: false, color: '#2E90FA', cutMode: null, overlayIds: [], musicIds: [], ...bo,
});
const DU_AN_THO = JSON.stringify({
  format: 'fastcut-project',
  version: 4,
  savedAt: '2026-09-24T00:00:00.000Z',
  appVersion: '2.4.0',
  sources: [
    { id: 'nguon_A1', path: `${CU}/ngay-cuoi/cam-A/C0001.MP4`, name: 'C0001.MP4', sizeBytes: 3000 },
    { id: 'nguon_B1', path: `${CU}/ngay-cuoi/cam-B/C0001.MP4`, name: 'C0001.MP4', sizeBytes: 3100 },
    { id: 'nguon_A2', path: `${CU}/ngay-cuoi/cam-A/C0002.MP4`, name: 'C0002.MP4', sizeBytes: 2000 },
  ],
  csvFileName: null,
  segments: [
    seg('c1', 0, { overlayIds: ['ov_logo'], musicIds: ['mu_nen'] }),
    seg('c2', 10, { sourceId: 'nguon_B1', overlayIds: ['ov_logo'] }),
    seg('c3', 20, { sourceId: 'nguon_A2', musicIds: ['mu_cuoi'] }),
  ],
  overlays: [
    { id: 'ov_logo', type: 'image', startTime: 0, duration: 20, positionX: 90, positionY: 10, opacity: 1, text: 'logo.png', sourcePath: `${CU}/do-hoa/logo.png`, trackId: 'ov1' },
  ],
  musicTracks: [
    { id: 'mu_nen', title: 'nen', audioUrl: '', startTime: 0, duration: 10, volume: 1, isMuted: false, sourcePath: `${CU}/nhac/nen.mp3`, sourceDurationSec: 180, trackId: 'au1' },
    { id: 'mu_cuoi', title: 'Nhạc cưới', audioUrl: '', startTime: 20, duration: 10, volume: 1, isMuted: false, sourcePath: `${CU}/nhac/${NHAC_CUOI}`, trackId: 'au1' },
  ],
  tracks: [{ id: 'main', kind: 'main' }, { id: 'ov1', kind: 'overlay' }, { id: 'au1', kind: 'audio' }],
  cutSettings: V4.cutSettings,
  autoSnapping: true,
  mainTrackMagnet: true,
  previewFraming: '9:16',
});

/* ── Rust giả — một bảng lệnh, ghi sổ từng lời gọi ─────────────────────────────────────────── */
type Goi = { cmd: string; args: Record<string, unknown> };
const SO_GOI: Goi[] = [];
const goiCua = (cmd: string): Goi[] => SO_GOI.filter((g) => g.cmd === cmd);
let thieu: (duong: string[]) => string[] = (d) => d;
let quet: (args: Record<string, unknown>) => Promise<unknown> = async () => ({
  ungVien: FX.ungVien.map((u) => ({ ...u, duong: `${MOI}/${u.duong}` })),
  soMuc: 17,
  chamTran: false,
  daHuy: false,
  soThuMucLoi: 0,
});
let probeHong = false;
let pickMediaKq: ((kind: string) => { path: string; name: string; sizeBytes: number } | null) = () => null;
const probeJson = (path: string): string => {
  const rel = path.startsWith(`${MOI}/`) ? path.slice(MOI.length + 1) : '';
  const giay = FX.thoiLuong[rel] ?? 12;
  return JSON.stringify({ format: { duration: String(giay), size: '10', format_name: 'mov,mp4' }, streams: [{ index: 0, codec_type: 'video', codec_name: 'h264', width: 1920, height: 1080, r_frame_rate: '25/1' }] });
};

const { win } = moMoiTruong();
win.__TAURI_INTERNALS__ = {
  invoke: async (cmd: string, args: Record<string, unknown> = {}) => {
    SO_GOI.push({ cmd, args });
    switch (cmd) {
      case 'loc_file_thieu':
        return thieu(args.duong as string[]);
      case 'pick_output_dir':
        return MOI;
      case 'tim_file_theo_ten':
        return quet(args);
      case 'probe_source':
        if (probeHong) throw new Error('ffprobe hỏng (giả)');
        return probeJson(args.path as string);
      case 'pick_project_file':
        return { path: '/tmp/du-an.fastcut.json', name: 'du-an.fastcut.json', sizeBytes: 1 };
      case 'read_text_file':
        return DU_AN_THO;
      case 'ffmpeg_status':
        return { ok: true, path: '/usr/bin/ffmpeg', version: 'x' };
      case 'cancel_cut':
        return null;
      case 'pick_media':
        return pickMediaKq(String(args.kind ?? ''));
      default:
        return null;
    }
  },
  convertFileSrc: (p: string) => `asset://localhost/${encodeURIComponent(p)}`,
  transformCallback: () => 0,
};

const cho = async (n = 6): Promise<void> => {
  for (let i = 0; i < n; i += 1) await new Promise((r) => setTimeout(r, 0));
};

async function main(): Promise<void> {
  const { createServer } = await import('vite');
  const vite = await createServer({
    configFile: false,
    root: APP,
    logLevel: 'error',
    appType: 'custom',
    server: { middlewareMode: true, hmr: false },
    define: { __APP_VERSION__: '"0.0.0"' },
  });
  const React = await import('react');
  const { act } = React;
  const { createRoot } = await import('react-dom/client');
  const i18n = await vite.ssrLoadModule('/src/lib/i18n.ts');
  i18n.setLang('en');
  const engineMod = await vite.ssrLoadModule('/src/cut/engine/index.ts');
  const { useStore } = await vite.ssrLoadModule('/src/cut/store/useStore.ts');
  const hostStore = await vite.ssrLoadModule('/src/store/useStore.ts');
  const projectFile = await vite.ssrLoadModule('/src/cut/services/projectFile.ts');
  const schema = await vite.ssrLoadModule('/src/cut/services/projectSchema.ts');
  const svc = await vite.ssrLoadModule('/src/cut/services/noiLaiService.ts');
  const { HopNoiLaiNguon } = await vite.ssrLoadModule('/src/cut/components/HopNoiLaiNguon.tsx');

  check('môi trường giả là DESKTOP (isDesktop) — không thì cả gate đo nhánh web', engineMod.isDesktop === true);

  type Toast = { id: string; text: string };
  const docToast = (): string[] => (hostStore.useStore.getState().toasts as Toast[]).map((t) => t.text);
  const xoaToast = (): void => {
    for (const t of hostStore.useStore.getState().toasts as Toast[]) hostStore.useStore.getState().dismissToast(t.id);
  };
  const hop = (): HTMLElement | null => win.document.querySelector('[data-hop-noi-lai]');
  const hang = (): HTMLElement[] => [...win.document.querySelectorAll('[data-noi-lai-hang]')] as HTMLElement[];
  const nut = (chu: string): HTMLButtonElement | undefined =>
    ([...win.document.querySelectorAll('button')] as HTMLButtonElement[]).find((b) => (b.textContent ?? '').trim() === chu);
  const nutX = (): HTMLButtonElement | null => win.document.querySelector('button[aria-label="Skip relinking"]');

  const host = win.document.createElement('div');
  win.document.body.appendChild(host);
  const root = createRoot(host);
  await act(async () => {
    root.render(React.createElement(HopNoiLaiNguon));
  });

  /* ── 1 · Nút Open thật: hộp → tìm → nối → store mang đường mới ─────────────────────────── */
  console.log('\n─── 1 · Open → tìm trong thư mục → nối lại 6 file');
  {
    xoaToast();
    SO_GOI.length = 0;
    let xong = false;
    let p: Promise<void> = Promise.resolve();
    await act(async () => {
      p = projectFile.openProject().then(() => {
        xong = true;
      });
      await cho();
    });
    check('hộp hiện ra, openProject CHỜ người dựng (chưa xong)', hop() !== null && !xong);
    check('6 dòng, dòng nào cũng «Not searched»', hang().length === 6 && hang().every((h) => (h.textContent ?? '').includes('Not searched')), `${hang().length}`);
    const ap0 = nut('Relink 0 file(s)');
    check('nút chính TẮT khi chưa nối được file nào', ap0?.disabled === true, String(ap0?.textContent));
    check('dòng C0001 của máy A nói «1 clip(s)», logo «2 clip(s)»', (() => {
      const a = hang().find((h) => h.getAttribute('data-noi-lai-hang') === `${CU}/ngay-cuoi/cam-A/C0001.MP4`);
      const l = hang().find((h) => h.getAttribute('data-noi-lai-hang') === `${CU}/do-hoa/logo.png`);
      return (a?.textContent ?? '').includes('1 clip(s)') && (l?.textContent ?? '').includes('2 clip(s)');
    })());

    await act(async () => {
      (win.document.querySelector('[data-noi-lai-tim]') as HTMLButtonElement).click();
      await cho(12);
    });
    const tim = goiCua('tim_file_theo_ten')[0];
    check('Rust được hỏi đúng thư mục đã chọn', tim?.args.thuMuc === MOI, JSON.stringify(tim?.args));
    check('tên gửi Rust gồm cả dạng NFD của «Nhạc cưới.mp3»', (tim?.args.ten as string[] | undefined)?.includes(NHAC_CUOI.normalize('NFD')) === true);
    check('chỉ hai ứng viên nen.mp3 được probe (gỡ hoà bằng thời lượng)', goiCua('probe_source').length === 2, JSON.stringify(goiCua('probe_source').map((g) => g.args.path)));
    const found = hang().filter((h) => /Found|By name/.test(h.textContent ?? ''));
    check('cả 6 dòng nối được (4 «Found» + 2 «By name»)', found.length === 6, hang().map((h) => h.textContent).join(' | '));
    check('tóm tắt chân hộp: «Found 6/6 file(s) · 3 clip(s) use them»', (hop()?.textContent ?? '').includes('Found 6/6 file(s) · 3 clip(s) use them'));

    SO_GOI.length = 0;
    await act(async () => {
      nut('Relink 6 file(s)')?.click();
      await p;
      await cho();
    });
    check('openProject xong, hộp đóng', xong && hop() === null);
    const st = useStore.getState();
    check(
      'store Fast Cut mang ĐƯỜNG MỚI cho 3 nguồn',
      st.sources.map((s: { ref: { path: string } }) => s.ref.path).join('|') === ['ngay-cuoi/cam-A/C0001.MP4', 'ngay-cuoi/cam-B/C0001.MP4', 'ngay-cuoi/cam-A/C0002.MP4'].map((d) => `${MOI}/${d}`).join('|'),
      st.sources.map((s: { ref: { path: string } }) => s.ref.path).join(' | '),
    );
    check('lớp logo + hai dải nhạc mang đường mới', st.overlays[0]?.sourcePath === `${MOI}/do-hoa/logo.png` && st.musicTracks[0]?.sourcePath === `${MOI}/nhac/nen.mp3` && st.musicTracks[1]?.sourcePath === `${MOI}/nhac/${NHAC_CUOI.normalize('NFD')}`);
    const probeCu = goiCua('probe_source').filter((g) => String(g.args.path).startsWith(CU));
    check('probe lúc áp chạy trên đường MỚI, không một lần nào trên đường cũ', goiCua('probe_source').length >= 3 && probeCu.length === 0, JSON.stringify(goiCua('probe_source').map((g) => g.args.path)));
    check('không một mục ⌘Z nào (nạp dự án là điểm bắt đầu)', st.undoStack.length === 0);
    const ts = docToast();
    check('toast nói đúng «Relinked 6 of 6 missing file(s) - 3 clip(s) use them.»', ts.includes('Relinked 6 of 6 missing file(s) - 3 clip(s) use them.'), JSON.stringify(ts));
    check('toast mở dự án là câu THÀNH CÔNG (nguồn đọc được), không phải «Source not found»', ts.some((t) => t.startsWith('Project du-an.fastcut.json opened')) && !ts.some((t) => t.includes('not found')), JSON.stringify(ts));
  }

  const docMau = () => schema.parseProjectDocument(DU_AN_THO);

  /* ── 2 · IDENTITY: không thiếu gì ⇒ không hộp, trả chính doc ─────────────────────────────── */
  console.log('\n─── 2 · Mọi file còn nguyên');
  {
    SO_GOI.length = 0;
    thieu = () => [];
    const d = docMau();
    let ra: unknown = null;
    await act(async () => {
      ra = await svc.moiNoiLaiNeuThieu(d, 'x');
    });
    check('trả CHÍNH object doc', ra === d);
    check('không hộp nào hiện', hop() === null);
    check('đúng MỘT lời gọi IPC (loc_file_thieu), không gì khác', SO_GOI.length === 1 && SO_GOI[0].cmd === 'loc_file_thieu', JSON.stringify(SO_GOI.map((g) => g.cmd)));
    thieu = (x) => x;
  }

  /* ── 3 · Bỏ qua ⇒ đúng đường cũ ─────────────────────────────────────────────────────────── */
  console.log('\n─── 3 · Bỏ qua');
  {
    xoaToast();
    const d = docMau();
    let ra: unknown = null;
    let p: Promise<void> = Promise.resolve();
    await act(async () => {
      p = svc.moiNoiLaiNeuThieu(d, 'x').then((r: unknown) => {
        ra = r;
      });
      await cho();
    });
    check('hộp hiện', hop() !== null);
    await act(async () => {
      nut('Skip')?.click();
      await p;
    });
    check('«Skip» ⇒ trả CHÍNH object doc, hộp đóng', ra === d && hop() === null);
    check('không toast nối lại', !docToast().some((t) => t.startsWith('Relinked')));
  }

  /* ── 4 · Không hộp nào gắn ⇒ không IPC, không chờ ───────────────────────────────────────── */
  console.log('\n─── 4 · Không hộp nào gắn');
  {
    await act(async () => {
      root.render(React.createElement('div'));
    });
    SO_GOI.length = 0;
    const d = docMau();
    const ra = await svc.moiNoiLaiNeuThieu(d, 'x');
    check('trả CHÍNH doc, KHÔNG một lời gọi IPC', ra === d && SO_GOI.length === 0, JSON.stringify(SO_GOI.map((g) => g.cmd)));
    await act(async () => {
      root.render(React.createElement(HopNoiLaiNguon));
    });
  }

  /* ── 5 · Đang quét: khoá cửa đóng, Dừng gọi cancel_cut đúng task ─────────────────────────── */
  console.log('\n─── 5 · Đang quét → Dừng');
  {
    let traQuet: (v: unknown) => void = () => undefined;
    quet = () => new Promise((r) => {
      traQuet = r;
    });
    const d = docMau();
    let ra: unknown = null;
    let p: Promise<void> = Promise.resolve();
    await act(async () => {
      p = svc.moiNoiLaiNeuThieu(d, 'x').then((r: unknown) => {
        ra = r;
      });
      await cho();
    });
    SO_GOI.length = 0;
    await act(async () => {
      (win.document.querySelector('[data-noi-lai-tim]') as HTMLButtonElement).click();
      await cho();
    });
    const taskId = goiCua('tim_file_theo_ten')[0]?.args.taskId as string | undefined;
    check('đang quét: × khoá, «Skip» khoá, nút chính khoá', nutX()?.disabled === true && nut('Skip')?.disabled === true && nut('Relink 0 file(s)')?.disabled === true);
    // Trong `act` + chờ: kiểm NGAY sau dispatch là kiểm trước khi React kịp vẽ lại — phép mù (đã
    // đo: bỏ `closeDisabled` mà phép cũ vẫn xanh).
    await act(async () => {
      win.document.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await cho();
    });
    check('Escape KHÔNG đóng hộp khi đang quét', hop() !== null);
    await act(async () => {
      nut('Stop')?.click();
      await cho();
    });
    const huy = goiCua('cancel_cut')[0];
    check('«Stop» gọi cancel_cut với ĐÚNG taskId của lượt quét', typeof taskId === 'string' && huy?.args.taskId === taskId, `${taskId} vs ${JSON.stringify(huy?.args)}`);
    await act(async () => {
      traQuet({ ungVien: [], soMuc: 256, chamTran: false, daHuy: true, soThuMucLoi: 0 });
      await cho();
    });
    check('lượt bị huỷ không đổi dòng nào (vẫn «Not searched»)', hang().length === 6 && hang().every((h) => (h.textContent ?? '').includes('Not searched')));
    check('dòng trạng thái nói «Search stopped»', (hop()?.textContent ?? '').includes('Search stopped - 256 items checked in'));
    await act(async () => {
      nutX()?.click();
      await p;
    });
    check('× (khi hết quét) = Bỏ qua ⇒ trả CHÍNH doc', ra === d && hop() === null);
    quet = async () => ({ ungVien: FX.ungVien.map((u) => ({ ...u, duong: `${MOI}/${u.duong}` })), soMuc: 17, chamTran: false, daHuy: false, soThuMucLoi: 0 });
  }

  /* ── 6 · Mơ hồ không gỡ được ⇒ chọn tay ─────────────────────────────────────────────────── */
  console.log('\n─── 6 · Mơ hồ → chọn tay');
  {
    probeHong = true;
    thieu = (x) => x.filter((p) => p.endsWith('/nen.mp3'));
    const d = docMau();
    let ra: { musicTracks: Array<{ sourcePath?: string }> } | null = null;
    let p: Promise<void> = Promise.resolve();
    await act(async () => {
      p = svc.moiNoiLaiNeuThieu(d, 'x').then((r: typeof ra) => {
        ra = r;
      });
      await cho();
    });
    await act(async () => {
      (win.document.querySelector('[data-noi-lai-tim]') as HTMLButtonElement).click();
      await cho(12);
    });
    const sel = win.document.querySelector('[data-noi-lai-hang] select') as HTMLSelectElement | null;
    check('probe hỏng ⇒ dòng nen.mp3 «Pick one» + ô chọn 2 ứng viên', !!sel && sel.options.length === 3 && (hang()[0]?.textContent ?? '').includes('Pick one'), String(hang()[0]?.textContent));
    check('máy KHÔNG tự chọn: nút chính tắt', nut('Relink 0 file(s)')?.disabled === true);
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(win.HTMLSelectElement.prototype, 'value')?.set;
      setter?.call(sel, `${MOI}/nhac-cu/nen.mp3`);
      sel?.dispatchEvent(new win.Event('change', { bubbles: true }));
      await cho();
    });
    check('chọn tay ⇒ chip «Chosen», nút «Relink 1 file(s)» bật', (hang()[0]?.textContent ?? '').includes('Chosen') && nut('Relink 1 file(s)')?.disabled === false);
    await act(async () => {
      nut('Relink 1 file(s)')?.click();
      await p;
    });
    const raDoc = ra as { musicTracks: Array<{ sourcePath?: string }> } | null;
    check('áp ra ĐÚNG đường người dựng chọn', raDoc?.musicTracks[0]?.sourcePath === `${MOI}/nhac-cu/nen.mp3`, JSON.stringify(raDoc?.musicTracks[0]?.sourcePath));
    probeHong = false;
    thieu = (x) => x;
  }

  /* ── 7 · Chọn file thủ công từng dòng (không cần quét thư mục) ──────────────────────────── */
  console.log('\n─── 7 · Chọn file thủ công từng dòng');
  {
    xoaToast();
    SO_GOI.length = 0;
    const logoCu = `${CU}/do-hoa/logo.png`;
    const logoTay = '/Volumes/TAY/logo-moi.png';
    thieu = (x) => x.filter((p) => p === logoCu);
    pickMediaKq = (kind) => (kind === 'image' ? { path: logoTay, name: 'logo-moi.png', sizeBytes: 42 } : null);
    const d = docMau();
    let ra: { overlays: Array<{ sourcePath?: string }> } | null = null;
    let p: Promise<void> = Promise.resolve();
    await act(async () => {
      p = svc.moiNoiLaiNeuThieu(d, 'x').then((r: typeof ra) => {
        ra = r;
      });
      await cho();
    });
    const nutChon = win.document.querySelector(`[data-noi-lai-chon="${logoCu}"]`) as HTMLButtonElement | null;
    check('có nút «Pick file…» ngay trên dòng thiếu', !!nutChon && nutChon.disabled === false);
    await act(async () => {
      nutChon?.click();
      await cho();
    });
    const goiPick = goiCua('pick_media')[0];
    check('chọn tay gọi pick_media đúng loại image cho logo', goiPick?.args.kind === 'image', JSON.stringify(goiPick?.args));
    check('dòng đổi chip «Chosen», hiện đường mới, nút chính bật', (hang()[0]?.textContent ?? '').includes('Chosen') && (hang()[0]?.textContent ?? '').includes(logoTay) && nut('Relink 1 file(s)')?.disabled === false);
    await act(async () => {
      nut('Relink 1 file(s)')?.click();
      await p;
    });
    check('áp ra ĐÚNG đường vừa chọn tay', (ra as { overlays: Array<{ sourcePath?: string }> } | null)?.overlays[0]?.sourcePath === logoTay);
    pickMediaKq = () => null;
    thieu = (x) => x;
  }

  /* ── 8 · Nối lại giữa phiên (moNoiLaiGiuaPhien) ─────────────────────────────────────────── */
  console.log('\n─── 8 · Nối lại giữa phiên');
  {
    xoaToast();
    // 8a · Đủ file ⇒ không mở hộp, báo toast gọn
    thieu = () => [];
    let so = -1;
    await act(async () => {
      so = await svc.moNoiLaiGiuaPhien();
      await cho();
    });
    check('giữa phiên đủ file ⇒ trả 0, không hộp, báo toast đủ file', so === 0 && hop() === null && docToast().includes('All project files are present on disk.'), JSON.stringify(docToast()));

    // 8b · Mất 1 nguồn chính + 1 logo giữa phiên ⇒ nối tại chỗ, probe lại nguồn, giữ 1 bước ⌘Z
    xoaToast();
    SO_GOI.length = 0;
    const stTruoc = useStore.getState();
    const nguonCu = stTruoc.sources[0].ref.path as string;
    const logoCu = stTruoc.overlays[0].sourcePath as string;
    const nguonMoi = '/Volumes/SSD-MOI/C0001-relinked.MP4';
    const logoMoi = '/Volumes/SSD-MOI/logo-relinked.png';
    thieu = (x) => x.filter((p) => p === nguonCu || p === logoCu);
    pickMediaKq = (kind) =>
      kind === 'video'
        ? { path: nguonMoi, name: 'C0001-relinked.MP4', sizeBytes: 3000 }
        : kind === 'image'
          ? { path: logoMoi, name: 'logo-relinked.png', sizeBytes: 100 }
          : null;

    let soNoi = 0;
    let p: Promise<void> = Promise.resolve();
    await act(async () => {
      p = svc.moNoiLaiGiuaPhien().then((n: number) => {
        soNoi = n;
      });
      await cho();
    });
    check('giữa phiên thiếu file ⇒ mở hộp đúng 2 dòng', hop() !== null && hang().length === 2, `${hang().length}`);
    await act(async () => {
      (win.document.querySelector(`[data-noi-lai-chon="${nguonCu}"]`) as HTMLButtonElement | null)?.click();
      await cho();
    });
    await act(async () => {
      (win.document.querySelector(`[data-noi-lai-chon="${logoCu}"]`) as HTMLButtonElement | null)?.click();
      await cho();
    });
    SO_GOI.length = 0;
    await act(async () => {
      nut('Relink 2 file(s)')?.click();
      await p;
      await cho(10);
    });
    const stSau = useStore.getState();
    check('nối giữa phiên trả 2, hộp đóng', soNoi === 2 && hop() === null);
    check(
      'store cập nhật tại chỗ: nguồn chính + gương preview + logo mang đường & URL mới',
      stSau.sources[0]?.ref.path === nguonMoi &&
        stSau.sourceRef?.path === nguonMoi &&
        String(stSau.videoUrl).includes(encodeURIComponent(nguonMoi)) &&
        stSau.overlays[0]?.sourcePath === logoMoi &&
        String(stSau.overlays[0]?.contentUrl).includes(encodeURIComponent(logoMoi)),
    );
    check('probe chạy lại trên đường nguồn MỚI', goiCua('probe_source').some((g) => g.args.path === nguonMoi), JSON.stringify(goiCua('probe_source')));
    check('ghi đúng 1 bước undo «Relink missing files» và ⌘Z trả lại đường cũ', stSau.historyLabel === 'Relink missing files' && stSau.undoStack.length >= 1);
    await act(async () => {
      useStore.getState().undo();
      await cho();
    });
    const stUndo = useStore.getState();
    check('⌘Z sau nối giữa phiên phục hồi đường nguồn & logo cũ', stUndo.sources[0]?.ref.path === nguonCu && stUndo.overlays[0]?.sourcePath === logoCu);
    pickMediaKq = () => null;
    thieu = (x) => x;
  }

  await act(async () => {
    root.unmount();
  });
  await vite.close();

  console.log(`\n${hong.length === 0 ? '✓' : '✗'} check:cut:relink:ui — ${dem} phép thử, ${hong.length} hỏng.`);
  if (hong.length > 0) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
