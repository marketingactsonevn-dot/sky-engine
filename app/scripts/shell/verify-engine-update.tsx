/**
 * GATE KHỐI «ENGINE» CỦA BỐN CONFIG HUB — `npm run check:engineupdate` (mũi UPDATE, 28/08).
 *
 *   npx tsx scripts/shell/verify-engine-update.tsx
 *
 * ==========================================================================================
 * PHÉP NÀY CANH CÁI GÌ, VÀ CỐ Ý KHÔNG CANH CÁI GÌ
 * ==========================================================================================
 * CANH — bốn nhóm, tất cả đều là phép về SỰ CÓ MẶT / CHỮ / HÀNH VI:
 *
 *   1. **KHÔNG NÚT GIẢ.** `mode='withApp'` không bao giờ render một nút tải, kể cả khi chỗ gọi
 *      lỡ truyền `onUpdate`. Đây là bất biến gốc của mũi này: ba trong bốn engine KHÔNG tải nóng
 *      được, và một nút bấm vào không làm gì là thứ dạy người dùng thôi tin cả màn hình.
 *   2. **BỐN CHỖ CẮM CÒN NGUYÊN.** Bốn Config Hub đều thật sự dựng một `EngineBlock` — quét
 *      nguồn, vì một khối bị gỡ mất sẽ không làm phép nào khác đỏ.
 *   3. **HỢP ĐỒNG BÁO CÁO SAU TẢI.** `mode='hot'` có nút tải, có thanh tiến độ khi đang tải, và
 *      dòng báo cáo đứng LẠI trên màn hình (không phải toast) — đúng lệnh «cần có báo cáo là đã
 *      download». Cùng đó: dải «yêu cầu restart» chỉ mọc khi `restartNeeded`, không mọc mặc định.
 *   4. **PHIÊN BẢN KHÔNG NƯỚNG CỨNG.** Không file nào của mũi này chép một chuỗi phiên bản/
 *      revision vào mã; số phải đến từ IPC. Quét nguồn + đối chứng âm.
 *   5. **«KHÔNG TÌM THẤY» LÀ MỘT LỜI KHAI, KHÔNG PHẢI CHỖ ĐỔ MỌI CA IM LẶNG** (mũi DỌN 28/08).
 *      Khối MiniMax dựng NGOÀI vỏ Tauri — đúng cảnh bản dev web mà Đại ca nhìn thấy — phải nói
 *      «chỉ có trong bản cài» + một câu vì sao, chứ không nói «không tìm thấy» như thể engine
 *      hỏng. Chữ cũ vẫn là mặc định cho chỗ gọi không truyền `missingLabel` (đối chứng âm 3c).
 *
 * CỐ Ý KHÔNG CANH — **không một phép nào ở đây phát biểu về HÌNH DẠNG** (kích thước, tỉ lệ,
 * chồng lấn, tràn). jsdom KHÔNG chạy layout: `getBoundingClientRect()` trả 0 và `max-height`
 * không được giải, nên mọi phép về hình dạng chạy trên nó là phép NIỀM TIN — xem §I-bis mục 16
 * của `docs/BAY-FAST-CUT.md`, ghi lại sau khi 14/14 phép PASS mà mắt người bắt lỗi trong 30 giây.
 * Nếu ngày nào cần canh «bốn khối trông giống nhau» thì phải đo trong trình duyệt thật.
 *
 * MỖI MÁY QUÉT CÓ ĐỐI CHỨNG ÂM (luật lưới kiểm của kho): máy quét không sủa là gate câm, nguy hơn gate đỏ.
 */
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { moMoiTruong } from '../cut/dom-that';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

const failures: string[] = [];
let checks = 0;
function check(label: string, ok: boolean, detail = ''): void {
  checks += 1;
  console.log(`  ${ok ? '✓' : '✗'} ${label}${ok ? '' : ` — ${detail}`}`);
  if (!ok) failures.push(`${label}: ${detail}`);
}

/** Bỏ chú thích trước khi đọc mã: một dòng đã comment ra vẫn còn nguyên chữ để regex vớ phải. */
const bocChuThich = (text: string) =>
  text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');

async function main(): Promise<void> {
  const { win } = moMoiTruong();
  win.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
  (globalThis as any).matchMedia = win.matchMedia;

  const React = await import('react');
  const { act } = React;
  const { createRoot } = await import('react-dom/client');
  const { createServer } = await import('vite');
  const vite = await createServer({
    configFile: false, root: process.cwd(), logLevel: 'error', appType: 'custom',
    server: { middlewareMode: true, hmr: false }, define: { __APP_VERSION__: '"0.0.0"' },
  });
  const i18n = await vite.ssrLoadModule('/src/lib/i18n.ts');
  i18n.setLang('en'); // khoá = câu tiếng Anh; so chuỗi không phụ thuộc bản dịch
  const { EngineBlock } = await vite.ssrLoadModule('/src/components/EngineBlock.tsx');

  const host = win.document.createElement('div');
  win.document.body.appendChild(host);
  const root = createRoot(host);
  const render = async (node: React.ReactNode) => {
    await act(async () => { root.render(node); });
  };
  const text = () => host.textContent ?? '';
  const buttons = () => [...host.querySelectorAll('button')] as HTMLButtonElement[];
  const nhan = () => buttons().map((b) => b.textContent ?? '');
  /** Có một nút MỜI TẢI không — nhận theo CHỮ trên nút, đúng thứ người dùng đọc. */
  const coNutTai = () => nhan().some((s) => /^(Update|Cập nhật)/.test(s.trim()));

  /* ── 1 · KHÔNG NÚT GIẢ ─────────────────────────────────────────────────────────────────── */
  console.log('\n1 — engine đi theo bản cài KHÔNG được có nút tải');
  const chungWithApp = {
    engineName: 'Test engine', version: '1.2.3', mode: 'withApp' as const,
    checking: false, onCheck: () => {},
  };
  await render(<EngineBlock {...chungWithApp} />);
  check('withApp: KHÔNG có nút tải nào', !coNutTai(), `nút thấy được: ${nhan().join(' | ')}`);
  check('withApp: VẪN có nút kiểm bản mới', nhan().some((s) => /Check for a new/.test(s)), nhan().join(' | '));
  check('withApp: nói ra vì sao không có nút tải',
    text().includes('it updates with the app installer'), text().slice(0, 160));
  /* ĐỐI CHỨNG ÂM CỦA CHÍNH BẤT BIẾN NÀY: chỗ gọi khai `withApp` mà LỠ truyền `onUpdate` — nút
     vẫn không được mọc. Nếu ngày nào đó ai sửa `coNutTai` trong EngineBlock thành «hoặc», phép
     này là chỗ duy nhất lộ ra. */
  await render(<EngineBlock {...chungWithApp} onUpdate={() => {}} updateLabel="Update engine" />);
  check('withApp + lỡ truyền onUpdate: VẪN không mọc nút tải', !coNutTai(), nhan().join(' | '));

  /* ── ĐỐI CHỨNG ÂM CỦA MÁY QUÉT: mode 'hot' PHẢI làm `coNutTai()` kêu ──────────────────── */
  const chungHot = {
    engineName: 'yt-dlp', version: '2026.07.04', mode: 'hot' as const,
    checking: false, onCheck: () => {}, onUpdate: () => {},
  };
  await render(<EngineBlock {...chungHot} />);
  check('đối chứng âm: mode hot CÓ nút tải (máy quét không câm)', coNutTai(), nhan().join(' | '));

  /* ── 3 · HỢP ĐỒNG CỦA MODE 'hot' ───────────────────────────────────────────────────────── */
  console.log('\n3 — mode hot: tiến độ · báo cáo Ở LẠI · lỗi ra chữ người');
  await render(<EngineBlock {...chungHot} updating updatePercent={42} />);
  check('đang tải → có thanh tiến độ (role=progressbar)',
    host.querySelector('[role="progressbar"]') !== null);
  check('đang tải → nút tải bị khoá', buttons().some((b) => /^Updating/.test(b.textContent ?? '') && b.disabled));
  check('đang tải → nút kiểm cũng khoá (một lượt mạng một lúc)',
    buttons().find((b) => /Check for a new/.test(b.textContent ?? ''))?.disabled === true);

  const BAO_CAO = 'Downloaded yt-dlp 2026.08.20 — 34.9 MB written to /tmp/x';
  await render(<EngineBlock {...chungHot} report={BAO_CAO} />);
  check('tải xong → BÁO CÁO nằm lại trên màn hình (không phải toast)', text().includes(BAO_CAO), text().slice(0, 200));
  check('tải xong mà không bảo restart → KHÔNG mọc dải «Restart required»',
    !text().includes('Restart required'), text().slice(0, 200));

  await render(<EngineBlock {...chungHot} updateError="The downloaded file would not run." />);
  check('lỗi tải → hiện nguyên câu tiếng người của Rust',
    text().includes('The downloaded file would not run.'), text().slice(0, 200));

  console.log('\n3b — yêu cầu restart chỉ mọc khi được bảo, và nối vào hàm restart có sẵn');
  let daBamRestart = 0;
  await render(<EngineBlock {...chungHot} restartNeeded onRestart={() => { daBamRestart += 1; }} />);
  check('restartNeeded → hiện dải «Restart required»', text().includes('Restart required'));
  {
    const nut = buttons().find((b) => /^Restart engine/.test(b.textContent ?? ''));
    check('dải restart có nút bấm được', nut !== undefined && !nut.disabled);
    if (nut) {
      await act(async () => { nut.click(); });
      check('bấm nút restart → gọi đúng hàm chỗ gọi truyền vào', daBamRestart === 1, `đếm=${daBamRestart}`);
    }
  }

  console.log('\n3c — ba trạng thái của phiên bản: đang hỏi ≠ không thấy ≠ có số (§I-9)');
  await render(<EngineBlock {...chungWithApp} version={null} />);
  check('version=null → «checking…», KHÔNG phải «not found»',
    text().includes('checking…') && !text().includes('not found'), text().slice(0, 120));
  await render(<EngineBlock {...chungWithApp} version="" />);
  check('version="" → «not found»', text().includes('not found'), text().slice(0, 120));
  await render(<EngineBlock {...chungWithApp} version="7.1" />);
  check('version="7.1" → in ra đúng số', text().includes('7.1'));

  /* ── 3d · MŨI DỌN 28/08: «không có số» phải nói được VÌ SAO ─────────────────────────────
     Đại ca đọc «Runtime H3 — không tìm thấy» ở bản dev web và tưởng engine hỏng. Sự thật: bản
     web không có vỏ native để mà hỏi. Hai phép dưới đóng đinh cả hai chiều — chữ thay thế được
     dùng khi chỗ gọi truyền, và chữ cũ VẪN là mặc định khi không ai truyền (đối chứng âm ngay
     trên, phép «version="" → not found»). */
  console.log('\n3d — «không tìm thấy» chỉ dành cho ca THẬT SỰ đã đi tìm (mũi DỌN)');
  await render(<EngineBlock {...chungWithApp} version="" missingLabel="installed app only" />);
  check('missingLabel thay được chữ «not found»',
    text().includes('installed app only') && !text().includes('not found'), text().slice(0, 160));

  /* Và chính khối MiniMax — thứ Đại ca nhìn thấy — dựng trong jsdom (KHÔNG có
     `__TAURI_INTERNALS__`, đúng cảnh bản web): nó phải nói ra sự thật ấy chứ không nói «không
     tìm thấy». Đây là phép duy nhất trong repo đứng đúng chỗ Đại ca đứng. */
  {
    const { MiniMaxEngineBlock } = await vite.ssrLoadModule('/src/components/MiniMaxEngineBlock.tsx');
    await render(<MiniMaxEngineBlock />);
    const chu = text();
    check('MiniMax ngoài vỏ Tauri: KHÔNG in «not found»', !chu.includes('not found'), chu.slice(0, 220));
    check('MiniMax ngoài vỏ Tauri: in nhãn «installed app only»', chu.includes('installed app only'), chu.slice(0, 220));
    check('MiniMax ngoài vỏ Tauri: nói rõ vì sao (bản xem thử trong trình duyệt)',
      chu.includes('browser preview') && chu.includes('Nothing is missing on disk'), chu.slice(0, 320));
  }

  await act(async () => { root.unmount(); });
  /* ── 6 · MỘT LƯỢT KIỂM LÀ MỘT SỰ THẬT CÓ HẠN DÙNG (mũi BUG-B, 28/08) ────────────────────
   *
   * BUG NÓ CANH: `useKiemBanApp` hết hạn chỉ xoá `message`, để `found` mắc kẹt `true` tới hết
   * phiên. Ở chỗ cắm Retouch của Control Center (`restartNeeded={kiemBanApp.found}`) hậu quả
   * nhìn thấy được: sau 12 giây câu giải thích biến mất mà dải vàng «Cần khởi động lại» ở lại
   * mãi — kể cả SAU KHI người dùng đã bấm đúng nút khởi động lại trong chính dải đó.
   *
   * Phép thử đi qua ĐÚNG hình dạng chỗ cắm thật (`EngineBlock` nhận `checkResult`/`restartNeeded`
   * từ hook), nên nó nói về thứ NGƯỜI DÙNG THẤY chứ không về một biến nội bộ. Không đo pixel —
   * chỉ hỏi dải cảnh báo còn CÓ MẶT trong DOM hay không (§I-bis mục 16).
   *
   * Ba mốc là ba phép, và mốc giữa chính là đối chứng âm: nếu dải không bao giờ mọc thì phép
   * «dải đã rụng» sẽ xanh vì lý do sai. */
  console.log('\n6 — hết hạn: câu trả lời và cờ «có bản mới» phải rụng CÙNG NHAU');
  {
    const { useKiemBanApp } = await vite.ssrLoadModule('/src/lib/useKiemBanApp.ts');
    /* Giả đúng cửa mà `@tauri-apps/api/core` đi qua — không mock module, nên `checkUpdate()` của
       app được chạy thật tới sát mép IPC (cùng khuôn với `check:shell`). */
    (globalThis as any).window.__TAURI_INTERNALS__ = {
      invoke: async (cmd: string) => {
        if (cmd !== 'check_update') throw new Error(`lệnh lạ: ${cmd}`);
        return { state: 'available', currentVersion: '0.0.0', currentBuild: 'x',
                 latest: { version: '9.9.9', build: 'b 2026-08-28T10:00', url: 'https://sky.example/SKY.dmg' } };
      },
    };
    const HAN = 120; // ms — cùng cơ chế hẹn giờ, chỉ rút ngắn để gate không ngồi chờ 12 giây

    /* Chép ĐÚNG bộ dây của chỗ cắm Retouch trong `ControlCenter.tsx`. Lệch một dây ở đây là phép
       thử canh một màn hình không tồn tại. */
    function ChoCam() {
      const k: any = useKiemBanApp(HAN);
      return React.createElement(EngineBlock, {
        engineName: 'Retouch engine (Python + models)', version: '1.0.0', mode: 'withApp',
        checking: k.checking, checkResult: k.message, checkFound: k.found, onCheck: k.check,
        restartNeeded: k.found, onRestart: () => undefined,
        restartNote: 'note-khoi-dong-lai',
      });
    }
    /* ROOT RIÊNG: mục 3d ở trên đã `unmount()` cái root dùng chung — dựng tiếp lên nó là
       «Cannot update an unmounted root». Một root mới cũng khiến mục này đứng độc lập, chạy
       được kể cả khi ai đó xoá một mục phía trên. */
    const host6 = win.document.createElement('div');
    win.document.body.appendChild(host6);
    const root6 = createRoot(host6);
    const ve = async (node: React.ReactNode) => { await act(async () => { root6.render(node); }); };
    const chu = () => host6.textContent ?? '';
    const nut6 = () => [...host6.querySelectorAll('button')] as HTMLButtonElement[];

    await ve(React.createElement(ChoCam));
    const coDaiRestart = () => /Restart required|Cần khởi động lại/.test(chu());
    const coCauTraLoi = () => /is out|đã ra/.test(chu());

    check('6a. chưa bấm kiểm → không dải «cần khởi động lại», không câu trả lời',
      !coDaiRestart() && !coCauTraLoi(), chu().slice(0, 120));

    const nutKiem = nut6().find((b) => /Check for a new app build|Kiểm tra bản/.test(b.textContent ?? ''));
    await act(async () => { nutKiem!.click(); });
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    check('6b. vừa kiểm xong, CÓ bản mới → câu trả lời VÀ dải «cần khởi động lại» cùng hiện',
      coCauTraLoi() && coDaiRestart(), `cau=${coCauTraLoi()} dai=${coDaiRestart()}`);

    await act(async () => { await new Promise((r) => setTimeout(r, HAN + 80)); });
    check('6c. hết hạn → CẢ HAI cùng rụng (không để dải cảnh báo sống lâu hơn lời giải thích)',
      !coCauTraLoi() && !coDaiRestart(), `cau=${coCauTraLoi()} dai=${coDaiRestart()}`);

    await act(async () => { root6.unmount(); });
    delete (globalThis as any).window.__TAURI_INTERNALS__;
  }

  await vite.close();

  /* ── 2 · BỐN CHỖ CẮM CÒN NGUYÊN (quét nguồn) ───────────────────────────────────────────── */
  console.log('\n2 — bốn Config Hub đều còn dựng một EngineBlock');
  const CHO_CAM: Array<[string, string]> = [
    ['Retouch', 'src/components/ControlCenter.tsx'],
    ['Fast Cut', 'src/cut/components/CutSettingsSection.tsx'],
    ['Download', 'src/download/components/DownloadSettingsSection.tsx'],
    ['MiniMax', 'src/components/MiniMaxEngineBlock.tsx'],
  ];
  for (const [ten, duong] of CHO_CAM) {
    const src = bocChuThich(readFileSync(join(APP, duong), 'utf8'));
    check(`${ten}: ${duong} dựng <EngineBlock`, /<EngineBlock[\s/>]/.test(src));
  }
  /* Control Center phải CẮM khối MiniMax vào thẻ MiniMax — không thì file trên sống mồ côi. */
  {
    const cc = bocChuThich(readFileSync(join(APP, 'src/components/ControlCenter.tsx'), 'utf8'));
    check('Control Center cắm <MiniMaxEngineBlock /> vào thẻ MiniMax', /<MiniMaxEngineBlock\s*\/>/.test(cc));
  }
  /* ĐỐI CHỨNG ÂM cho máy quét chỗ cắm: một file KHÔNG có EngineBlock phải làm regex im. */
  {
    const laKhac = bocChuThich(readFileSync(join(APP, 'src/components/StorageCard.tsx'), 'utf8'));
    check('đối chứng âm: StorageCard.tsx KHÔNG khớp <EngineBlock (máy quét không sủa bừa)',
      !/<EngineBlock[\s/>]/.test(laKhac));
  }

  /* ── 4 · PHIÊN BẢN KHÔNG NƯỚNG CỨNG ────────────────────────────────────────────────────── */
  console.log('\n4 — phiên bản/revision phải đến từ IPC, không chép vào mã');
  const CAN_SACH = [
    'src/components/EngineBlock.tsx',
    'src/components/MiniMaxEngineBlock.tsx',
    'src/lib/useKiemBanApp.ts',
  ];
  /* Hai khuôn đủ để bắt cả hai cách nướng cứng đã từng xảy ra trong repo này: một chuỗi kiểu
     phiên bản (`'3.1.0'`, `'2026.07.04'`) và một băm git dài (revision pin của MiniMax). */
  const KHUON_PHIEN_BAN = /['"`]v?\d+\.\d+\.\d+['"`]|['"`]\d{4}\.\d{2}\.\d{2}['"`]/;
  const KHUON_BAM = /['"`][0-9a-f]{20,}['"`]/;
  for (const duong of CAN_SACH) {
    const src = bocChuThich(readFileSync(join(APP, duong), 'utf8'));
    check(`${duong}: không có chuỗi phiên bản nướng cứng`, !KHUON_PHIEN_BAN.test(src),
      src.match(KHUON_PHIEN_BAN)?.[0] ?? '');
    check(`${duong}: không có băm revision nướng cứng`, !KHUON_BAM.test(src),
      src.match(KHUON_BAM)?.[0] ?? '');
  }
  /* ĐỐI CHỨNG ÂM: hai khuôn trên phải BẮT được khi chuỗi thật sự có mặt. */
  check('đối chứng âm: khuôn phiên bản bắt được "3.1.0"', KHUON_PHIEN_BAN.test(`const v = '3.1.0';`));
  check('đối chứng âm: khuôn băm bắt được revision pin thật',
    KHUON_BAM.test(`const r = '42ed227ee7df40d41602854ae760620d6eb651fe';`));

  /* Nguồn của con số MiniMax phải là Rust: `pinnedRevision` đi qua `minimax_status`. */
  {
    const rs = readFileSync(join(APP, 'src-tauri/src/minimax.rs'), 'utf8');
    check('minimax.rs gửi `pinned_revision` lên UI (số đến từ Rust, không từ TS)',
      /pinned_revision:\s*model_manifest::PINNED_REVISION/.test(rs));
  }
  /* Và đường kiểm yt-dlp phải là một lệnh Rust thật, đã đăng ký. */
  {
    const dl = readFileSync(join(APP, 'src-tauri/src/download.rs'), 'utf8');
    const lib = readFileSync(join(APP, 'src-tauri/src/lib.rs'), 'utf8');
    check('download.rs có `pub async fn ytdlp_latest_version`', /pub async fn ytdlp_latest_version/.test(dl));
    check('lib.rs đăng ký `download::ytdlp_latest_version`', /download::ytdlp_latest_version/.test(lib));
    check('update_ytdlp trả BÁO CÁO (UpdateReport), không phải một chuỗi trần',
      /pub async fn update_ytdlp\([^)]*\)\s*->\s*Result<UpdateReport, String>/.test(dl));
    check('UpdateReport mang đủ ba câu trả lời: bản nào · bao nhiêu byte · ghi vào đâu',
      /pub version: String/.test(dl) && /pub bytes: u64/.test(dl) && /pub path: String/.test(dl));
  }

  console.log(`\n${failures.length === 0 ? '✓ ĐẠT' : '✗ TRƯỢT'} — ${checks - failures.length}/${checks} phép thử\n`);
  if (failures.length > 0) {
    for (const line of failures) console.error(`  ✗ ${line}`);
    process.exit(1);
  }
}

/* `.catch` chứ không `void main()` (28/08, mũi BUG-B): một lỗi NÉM giữa `main()` trước đây đi ra
   dưới dạng unhandledRejection, in stack rồi thoát — nhưng dòng tổng kết «✓ ĐẠT — n/n» KHÔNG in
   ra, và `check:tatca` chấm gate theo MÃ THOÁT nên chỉ có mã thoát mới cứu được nó. Bắt tường
   minh: lỗi thành một câu có nhãn và mã thoát 1 chắc chắn, không phụ thuộc cờ mặc định của Node. */
main().catch((e) => {
  console.error('✗ verify-engine-update ném giữa chừng:', e);
  process.exit(1);
});
