/**
 * GATE MODEL MANAGER UI — `npm run check:minimax:model-ui`.
 *
 *   node scripts/retouch/run-vite.mjs scripts/minimax/verify-model-ui.ts
 *
 * Đo ModelPanel + SettingsPanel ĐÃ MOUNT trong jsdom (khuôn check:uxui — «chữ có trong mã» ≠
 * «người dùng thấy được»), NGOÀI vỏ Tauri: modelService rơi về chuyển-trạng-thái thuần, đúng
 * hành vi bản trình duyệt. Sáu nhóm phép thử:
 *
 *   1. THUẦN — cardStateFromWire (5 trạng thái đĩa → 7 mặt thẻ), formatEta của thẻ (`lib/formatEta`),
 *      diskWarning (400 GiB threshold), EMA tốc độ của modelService.
 *   2. STATUS → THẺ — applyModelStatus đổ ảnh chụp đĩa vào hai thẻ; job sống không bị status đè.
 *   3. VÒNG ĐỜI TẢI QUA EVENT — downloading (%+tốc độ+ETA+file n/m) → paused (giữ %) →
 *      verifying → installed; failed ra câu tiếng người + Retry, mã thô CHỈ trong title;
 *      cancelled về Not installed và tiến độ về 0.
 *   4. NÚT BẤM — DOWNLOAD/Pause/Resume/Cancel đổi mặt thẻ qua đường fallback ngoài vỏ.
 *   5. LICENSE + CẢNH BÁO ĐĨA — lời mời license hiện đúng thẻ, «Not now» đóng được; cảnh báo
 *      đĩa chỉ hiện khi SỐ ĐO nói thiếu, không hiện khi chưa có số đo.
 *   6. CẤU TRÚC — «không URL model nào hardcode trong component» (mission 04F): quét mọi file
 *      TS của src/minimax NGOÀI host.ts về https?://, huggingface; host.ts cũng KHÔNG được có
 *      URL (URL sống ở manifest + Rust). Có đối chứng âm theo luật lưới kiểm của kho.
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

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail = '') => {
  if (ok) { passed += 1; console.log(`  ✓ ${name}`); }
  else { failed += 1; console.log(`  ✗ ${name}${detail ? ' — ' + detail : ''}`); }
};

export async function main() {
  const { readdirSync, readFileSync, statSync } = await import('node:fs');
  const { join } = await import('node:path');

  /* Cùng bộ lọc ồn với verify-ui-shell: cảnh báo act() của môi trường test và «Not implemented»
     của jsdom không phải lỗi app — gate này cố ý mutate store TRỰC TIẾP (đúng đường event thật
     của modelService, vốn cũng đứng ngoài React) nên act() cằn nhằn là chuyện của khung test. */
  const errGoc = console.error;
  console.error = (...args: unknown[]) => {
    const dong = args.map(String).join(' ');
    if (/not wrapped in act|Not implemented|testing environment/i.test(dong)) return;
    errGoc(...args);
  };

  const React = await import('react');
  const { act } = React as any;
  const { createRoot } = await import('react-dom/client');
  const { translate, getLang } = await import('../../src/lib/i18n');
  const { useStore, cardStateFromWire } = await import('../../src/minimax/store/useStore');
  const { ModelPanel } = await import('../../src/minimax/components/ModelPanel');
  const { SettingsPanel } = await import('../../src/minimax/components/SettingsPanel');
  const { diskWarning, remainingBytes, DISK_WARN_FLOOR_BYTES } = await import('../../src/minimax/core/modelFormat');
  const { formatEta } = await import('../../src/lib/formatEta');
  const { capNhatTocDo, resetTocDo } = await import('../../src/minimax/services/modelService');
  const t = (s: string, vars?: Record<string, string | number>) => translate(getLang(), s, vars);

  const GB = 1_000_000_000;
  const st = () => useStore.getState();

  /* Ba xưởng dữ liệu dây — ĐÚNG khuôn serde của src-tauri/src/minimax/types.rs (PackageStatus
     có verified/partial riêng; ModelStatus mang cờ license + repo/revision; progress mang tên
     gói BÊN TRONG). Gate dựng tay từng ca từ đây để một field đổi tên là đỏ ngay tại chỗ. */
  const goi = (state: string, presentBytes = 0, totalBytes = 144 * GB) => ({
    state,
    totalBytes,
    verifiedBytes: presentBytes,
    partialBytes: 0,
    filesTotal: 20,
    filesDone: presentBytes > 0 ? 2 : 0,
  });
  const trangThai = (phan: { fl2va?: unknown; ref2va?: unknown; freeBytes?: number; modelRoot?: string } = {}) =>
    ({
      modelRoot: phan.modelRoot ?? '/Volumes/AI Models/MiniMax H3 Việt Nam',
      fl2va: phan.fl2va ?? goi('installed', 144 * GB),
      ref2va: phan.ref2va ?? goi('partial', 10 * GB),
      freeBytes: phan.freeBytes ?? 1_000 * GB,
      licenseAccepted: true,
      repo: 'MiniMaxAI/MiniMax-H3',
      revision: 'pinned-rev',
    }) as never;
  const tienDo = (pkg: string | null, downloaded: number, filesDone: number, total = 144 * GB) =>
    ({
      package: pkg,
      currentFile: 'Ref2VA/transformer/x.safetensors',
      fileDownloaded: 2 * GB,
      fileTotal: 9 * GB,
      packageDownloaded: downloaded,
      packageTotal: total,
      filesDone,
      filesTotal: 20,
    }) as never;

  /* ── 1 · TẦNG THUẦN ──────────────────────────────────────────────────────────────────────── */
  console.log('1 · cardStateFromWire · format · diskWarning · EMA tốc độ');
  {
    check('wire installed → thẻ ready', cardStateFromWire('installed') === 'ready');
    check('wire partial → thẻ paused (phần dở của phiên trước = «Tạm dừng», không nói dối «Chưa cài»)',
      cardStateFromWire('partial') === 'paused');
    check('wire invalid → thẻ error', cardStateFromWire('invalid') === 'error');
    check('wire verifying → thẻ verifying', cardStateFromWire('verifying') === 'verifying');
    check('wire notInstalled → thẻ notInstalled', cardStateFromWire('notInstalled') === 'notInstalled');

    check('formatEta 45 → 45s', formatEta(45) === '45s');
    check('formatEta 3700 → 1:01:40 (gói 144 GB đo bằng GIỜ là chuyện thường)', formatEta(3700) === '1:01:40', formatEta(3700));
    check('formatEta null/0 → «—» (không nói «0s còn lại» giữa lúc tải)', formatEta(null) === '—' && formatEta(0) === '—');

    check('remainingBytes trừ phần ĐÃ có (Task 6: additional = remaining, not full size)',
      remainingBytes(144 * GB, 20 * GB) === 124 * GB);
    check('ngưỡng cảnh báo là 400 GiB nhị phân đúng nguyên văn plan', DISK_WARN_FLOOR_BYTES === 400 * 1024 ** 3);
    check('đĩa dư dả → không cảnh báo', diskWarning(1_000 * GB, 144 * GB, 0) === false);
    check('tải xong sẽ tụt dưới 400 GiB → cảnh báo', diskWarning(500 * GB, 144 * GB, 0) === true);
    check('phần đã tải được trừ ra khỏi ước tính', diskWarning(500 * GB, 144 * GB, 120 * GB) === false);
    check('CHƯA CÓ SỐ ĐO → null, không bịa cảnh báo', diskWarning(null, 144 * GB, 0) === null
      && diskWarning(500 * GB, null, 0) === null);

    resetTocDo();
    check('EMA: nhịp đầu chưa có gì để đạo hàm → null', capNhatTocDo('fl2va', 0, 0) === null);
    check('EMA: nhịp hai ra tốc độ thô', capNhatTocDo('fl2va', 10_000_000, 1_000) === 10_000_000);
    const ema = capNhatTocDo('fl2va', 30_000_000, 2_000);
    check('EMA: nhịp ba trộn hệ số 0.3 (10M + 0.3·(20M−10M) = 13M)', ema === 13_000_000, String(ema));
    check('EMA: byte tụt (Rust retry file) → reset về null, không ra tốc độ âm',
      capNhatTocDo('fl2va', 5_000_000, 3_000) === null);
    resetTocDo();
  }

  /* ── MOUNT ModelPanel ────────────────────────────────────────────────────────────────────── */
  const host: HTMLElement = win.document.createElement('div');
  win.document.body.appendChild(host);
  const root = createRoot(host);
  await act(async () => { root.render(React.createElement(ModelPanel)); });
  const text = () => host.textContent ?? '';
  const nut = (chu: string) =>
    [...host.querySelectorAll<HTMLButtonElement>('button')].filter((b) => (b.textContent ?? '').trim() === chu);
  /* 04/09: «Tải về» đi qua `ConfirmDownloadDialog` — DialogShell portal lên `body`, nên nút và chữ
     của hộp phải tìm ở body chứ không ở `host`. */
  const chuBody = () => win.document.body.textContent ?? '';
  const nutBody = (chu: string) =>
    ([...win.document.body.querySelectorAll('button')] as HTMLButtonElement[]).filter((b) => (b.textContent ?? '').trim() === chu);

  /* ── 2 · STATUS → THẺ ────────────────────────────────────────────────────────────────────── */
  console.log('2 · applyModelStatus: ảnh chụp đĩa đổ vào thẻ, job sống không bị đè');
  {
    st().applyModelStatus(trangThai());
    await act(async () => {});
    check('fl2va installed → chip ĐÃ CÀI', text().includes(t('Installed')));
    check('ref2va partial → chip TẠM DỪNG + nút Tiếp tục (tải tiếp từ .part của phiên trước)',
      text().includes(t('Paused')) && nut(t('Resume')).length === 1);
    check('model root vào store (đường có dấu + khoảng trắng sống sót)',
      st().modelRoot === '/Volumes/AI Models/MiniMax H3 Việt Nam');
    check('freeBytes vào store', st().modelFreeBytes === 1_000 * GB);

    // Job sống: bộ tải đang tả ref2va → một status về muộn KHÔNG được đè mặt thẻ đang tải.
    st().applyModelDownloadEvent(
      { state: 'downloading', progress: tienDo('ref2va', 12 * GB, 1) }, null, null,
    );
    st().applyModelStatus(trangThai({ ref2va: goi('partial', 12 * GB) , freeBytes: 990 * GB }));
    check('status về muộn không đè thẻ đang tải (ref2va vẫn downloading)', st().ref2vaState === 'downloading');
    check('… nhưng byte/đĩa vẫn nhận (status là người đo đĩa)', st().ref2vaPresentBytes === 12 * GB);
  }

  /* ── 3 · VÒNG ĐỜI TẢI QUA EVENT ──────────────────────────────────────────────────────────── */
  console.log('3 · downloading %+tốc độ+ETA+file n/m → paused → verifying → installed; failed; cancelled');
  {
    st().applyModelDownloadEvent(
      { state: 'downloading', progress: tienDo('ref2va', 52 * GB, 3) } as never,
      40_000_000, 2_300,
    );
    await act(async () => {});
    check('chip ĐANG TẢI', text().includes(t('Downloading')));
    check('% thật từ byte (52/144 → 36%)', text().includes('36%'), text().slice(0, 200));
    check('tốc độ trên thẻ', text().includes('40.0 MB/s'));
    check('ETA trên thẻ', text().includes(t('about {eta} left', { eta: '38:20' })));
    check('file n/m trên thẻ', text().includes(t('file {done}/{total}', { done: 3, total: 20 })));
    check('nút Pause + Cancel', nut(t('Pause')).length === 1 && nut(t('Cancel')).length === 1);

    /* Progress «không địa chỉ» (package null ở nhịp poll đầu): rơi về dlPackage đang nhớ. */
    st().applyModelDownloadEvent(
      { state: 'downloading', progress: tienDo(null, 53 * GB, 3) } as never, 40_000_000, 2_270,
    );
    check('progress package=null rơi về dlPackage đang nhớ (37%)', st().dlPercent === 37 && st().ref2vaState === 'downloading');

    st().applyModelDownloadEvent(
      { state: 'paused', progress: tienDo('ref2va', 52 * GB, 3) } as never, null, null,
    );
    await act(async () => {});
    check('paused: chip TẠM DỪNG, GIỮ % («đứng ở đâu» phải thấy được)', text().includes(t('Paused')) && text().includes('36%'));
    /* 04/09: ModelCard bỏ hẳn ô tốc độ/ETA khi tạm dừng thay vì in «—» — con số cũ không được
       đóng băng trên màn. */
    check('paused: KHÔNG còn tốc độ/ETA đóng băng trong dòng số', !text().includes('MB/s') && !text().includes(t('about {eta} left', { eta: '38:20' })));
    check('paused: nút Resume + Cancel', nut(t('Resume')).length === 1 && nut(t('Cancel')).length === 1);

    st().applyModelDownloadEvent({ state: 'verifying', package: 'ref2va' } as never, null, null);
    await act(async () => {});
    check('verifying: chip + thanh vô định, KHÔNG nút (thẻ đang tự làm việc)',
      text().includes(t('Verifying…')) && nut(t('Pause')).length === 0 && nut(t('Cancel')).length === 0);

    st().applyModelDownloadEvent({ state: 'installed', package: 'ref2va' } as never, null, null);
    await act(async () => {});
    check('installed: chip ĐÃ CÀI, job đóng sổ', text().includes(t('Installed')) && st().dlPackage === null);
    check('installed: presentBytes nhảy lên tổng ngay, không đợi status kế', st().ref2vaPresentBytes === 144 * GB);

    // failed: a human sentence + Retry; the raw code lives ONLY in the title. Khuôn lỗi là
    // LoiModel { code, detail } của types.rs — gate dựng đúng khuôn dây.
    st().applyModelDownloadEvent(
      { state: 'downloading', progress: tienDo('ref2va', 52 * GB, 3) } as never, null, null,
    );
    st().applyModelDownloadEvent(
      { state: 'failed', package: 'ref2va', error: { code: 'DOWNLOAD_FAILED', detail: 'curl exit 56' } } as never,
      null, null,
    );
    await act(async () => {});
    check('failed: câu tiếng người về lượt tải đứt',
      text().includes(t('The download stopped before finishing — press Retry to continue from where it left off.')));
    check('failed: mã thô KHÔNG lên UI chính, chỉ trong title', !text().includes('DOWNLOAD_FAILED')
      && host.querySelector('[title="DOWNLOAD_FAILED"]') !== null);
    check('failed: nút Retry', nut(t('Retry')).length === 1);

    st().applyModelDownloadEvent({ state: 'cancelled', package: 'ref2va' } as never, null, null);
    await act(async () => {});
    check('cancelled: về Not installed (Rust đã xoá .downloads — tiến độ 0 là nói thật)',
      st().ref2vaState === 'notInstalled' && st().dlPercent === 0 && st().dlPackage === null);
  }

  /* ── 4 · NÚT BẤM (đường fallback ngoài vỏ Tauri — đúng hành vi bản trình duyệt) ──────────── */
  console.log('4 · Tải về (qua hộp xác nhận) → Pause → Resume → Cancel bằng click');
  {
    /* «Tải về» does NOT download at once — it opens `ConfirmDownloadDialog` first. License đã
       nhận (status nhóm 2) nên hộp không đòi tick; nút «Tải về» CUỐI trong body là của hộp. */
    await act(async () => { nut(t('Download'))[0]?.click(); });
    check('click Tải về (ref2va notInstalled) → hộp xác nhận mở, thẻ CHƯA đổi',
      st().ref2vaState === 'notInstalled' && chuBody().includes(t('Download {name}?', { name: t('Reference Pack') })));
    await act(async () => { nutBody(t('Download')).at(-1)?.click(); });
    check('xác nhận trong hộp → thẻ downloading', st().ref2vaState === 'downloading');
    await act(async () => { nut(t('Pause'))[0]?.click(); });
    check('click Pause → paused', st().ref2vaState === 'paused');
    await act(async () => { nut(t('Resume'))[0]?.click(); });
    check('click Resume → downloading', st().ref2vaState === 'downloading');
    await act(async () => { nut(t('Cancel'))[0]?.click(); });
    check('click Cancel → notInstalled', st().ref2vaState === 'notInstalled');
  }

  /* ── 5 · LICENSE + CẢNH BÁO ĐĨA ──────────────────────────────────────────────────────────── */
  console.log('5 · cổng license hiện đúng thẻ; cảnh báo đĩa theo số đo, không theo mặc định');
  {
    st().setLicensePrompt('fl2va');
    // Thẻ fl2va đang ready (installed từ nhóm 2) — ép về notInstalled để đúng ca «tải lần đầu».
    st().setPackageState('fl2va', 'notInstalled');
    await act(async () => {});
    /* 04/09: cổng license nay là chính `ConfirmDownloadDialog` (dòng giấy phép + ô tick «Tôi
       chấp nhận»); nút Tải về của hộp KHOÁ tới khi tick. */
    check('hộp xác nhận mở với dòng giấy phép + ô tick + hai nút',
      chuBody().includes(t('MiniMax H3 model license')) && chuBody().includes(t('I accept the license'))
      && nutBody(t('Not now')).length === 1 && nutBody(t('Download')).length >= 1);
    check('chưa tick giấy phép → nút Tải về của hộp KHOÁ', nutBody(t('Download')).at(-1)?.disabled === true);
    check('thẻ đang hỏi license KHÔNG chìa thêm nút Tải về (một câu hỏi một lúc)',
      nut(t('Download')).length === 1 /* chỉ còn của thẻ ref2va */);
    await act(async () => { nutBody(t('Not now'))[0]?.click(); });
    check('«Để sau» đóng lời mời, không ghi gì', st().licensePromptPkg === null);

    // Cảnh báo đĩa: 200 GB trống, cần ~144 GB → sau tải còn ~56 GB < 400 GiB → cảnh báo.
    st().applyModelStatus(trangThai({
      modelRoot: '/tmp/mm',
      fl2va: goi('notInstalled'),
      ref2va: goi('notInstalled'),
      freeBytes: 200 * GB,
    }));
    await act(async () => {});
    const cauCanhBao = t('Low disk space: after this pack the drive would drop below the 400 GB safety margin. You can still continue.');
    check('đĩa chật (số đo thật) → cảnh báo hiện, vẫn KHÔNG chặn nút Tải về',
      text().includes(cauCanhBao) && nut(t('Download')).length === 2);
    st().applyModelStatus(trangThai({
      modelRoot: '/tmp/mm',
      fl2va: goi('notInstalled'),
      ref2va: goi('notInstalled'),
      freeBytes: 2_000 * GB,
    }));
    await act(async () => {});
    check('đĩa rộng → cảnh báo biến mất', !text().includes(cauCanhBao));
  }

  /* ── 5b · SETTINGS — model location sống, «model nằm ngoài app», nút mở thư mục ──────────── */
  console.log('5b · SettingsPanel: đường dẫn thật, hai nút, lỗi busy tại chỗ');
  {
    const host2: HTMLElement = win.document.createElement('div');
    win.document.body.appendChild(host2);
    const root2 = createRoot(host2);
    await act(async () => { root2.render(React.createElement(SettingsPanel)); });
    const text2 = () => host2.textContent ?? '';
    const nut2 = (chu: string) =>
      [...host2.querySelectorAll<HTMLButtonElement>('button')].filter((b) => (b.textContent ?? '').trim() === chu);

    check('đường dẫn model THẬT từ store (không phải default) hiện trong ô mono',
      text2().includes('/tmp/mm'));
    /* ĐỔI KỲ VỌNG, KHÔNG XOÁ PHÉP (mũi TEXT, 29/08). Câu «model nằm ngoài app, nên cập nhật app
       không phải tải lại 144 GB» đã dời vào chấm «?» cạnh đường dẫn — nó trả lời một câu hỏi
       hỏi-MỘT-LẦN, không phải một cảnh báo và cũng không giải thích một control vắng mặt (đối
       chiếu: câu «engine đi theo bản cài» trong `EngineBlock` thì ĐÚNG là ca ấy, nên nó ở lại
       thường trực và `check:engineupdate` vẫn canh nó y như cũ).
       Phép này nay ĐÒI NHIỀU HƠN trước: không chỉ «chuỗi có trong DOM», mà «có một cái chấm mở
       ra được, và mở ra đúng câu ấy» — tức là chữ dời đi vẫn tới được tay người dùng. */
    const chamNgoaiApp = [...host2.querySelectorAll<HTMLElement>('button[aria-expanded]')]
      .filter((b) => b.getAttribute('aria-label') === t('Model folder'));
    await act(async () => {
      chamNgoaiApp[0]?.dispatchEvent(new win.MouseEvent('mouseover', { bubbles: true }));
    });
    const idNgoaiApp = chamNgoaiApp[0]?.getAttribute('aria-describedby') ?? '';
    const hopNgoaiApp = idNgoaiApp ? win.document.getElementById(idNgoaiApp) : null;
    check('câu «model nằm ngoài app» mở được từ chấm «?» cạnh đường dẫn',
      chamNgoaiApp.length === 1 && !!hopNgoaiApp
      && (hopNgoaiApp.textContent ?? '').includes(
        t('Model packs live outside the app, so an app update never re-downloads 144 GB.')));
    await act(async () => {
      chamNgoaiApp[0]?.dispatchEvent(new win.MouseEvent('mouseout', { bubbles: true }));
    });
    const nutDoi = nut2(t('Change…'))[0];
    const nutMo = nut2(t('Open folder'))[0];
    check('ngoài vỏ Tauri: nút đổi MỜ kèm lý do thật', !!nutDoi && nutDoi.disabled
      && nutDoi.title === t('Available in the desktop app.'));
    check('nút mở thư mục có mặt (chỉ được tận nơi «ngoài app» nằm đâu)', !!nutMo && nutMo.disabled);

    st().setModelRootError('MODEL_ROOT_BUSY');
    await act(async () => {});
    check('lỗi busy hiện TẠI CHỖ bằng tiếng người, mã thô trong title',
      text2().includes(t('A model pack is still unfinished — finish it or press Cancel before moving the model folder.'))
      && host2.querySelector('[title="MODEL_ROOT_BUSY"]') !== null);
    st().setModelRootError(null);
    root2.unmount();
    host2.remove();
  }

  /* ── 6 · CẤU TRÚC — không URL model hardcode trong bất kỳ file TS nào của src/minimax ────── */
  console.log('6 · quét URL model (mission 04F) + đối chứng âm');
  {
    const goc = join(process.cwd(), 'src', 'minimax');
    const MAU_URL: ReadonlyArray<[RegExp, string]> = [
      [/https?:\/\//, 'URL http(s)'],
      [/huggingface|hf\.co/i, 'host model'],
    ];
    const quet = (noiDung: string, ten: string): string[] => {
      const loi: string[] = [];
      for (const [mau, nhan] of MAU_URL) if (mau.test(noiDung)) loi.push(`${ten}: ${nhan}`);
      return loi;
    };
    const loi: string[] = [];
    let soFile = 0;
    const di = (dir: string) => {
      for (const ten of readdirSync(dir)) {
        const p = join(dir, ten);
        if (statSync(p).isDirectory()) { di(p); continue; }
        if (!/\.tsx?$/.test(p)) continue;
        soFile += 1;
        loi.push(...quet(readFileSync(p, 'utf8'), p.slice(goc.length + 1)));
      }
    };
    di(goc);
    check('có file để soi (walk không mù)', soFile >= 10, `${soFile} file`);
    check('KHÔNG một URL model/http nào trong src/minimax — kể cả host.ts (URL sống ở Rust/manifest)',
      loi.length === 0, loi.slice(0, 4).join(' · '));
    const bat = quet("const u = 'https://huggingface.co/MiniMaxAI/MiniMax-H3/resolve/x';", 'doi-chung');
    check('đối chứng âm: máy quét bắt URL vừa tiêm', bat.length >= 2, bat.join(' · '));
  }

  console.error = errGoc;
  console.log(`\n${passed} ✓ · ${failed} ✗`);
  if (failed > 0) throw new Error(`check:minimax:model-ui ĐỎ — ${failed} ca hỏng`);
  console.log('PASS MINIMAX_MODEL_UI_STATES');
  console.log('PASS MINIMAX_NO_MODEL_URL_IN_FRONTEND');
}
