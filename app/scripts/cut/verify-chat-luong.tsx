/**
 * GATE `check:cut:chatluong` — NẤC CHẤT LƯỢNG CÓ THẬT SỰ CHẠM TỚI FFMPEG KHÔNG.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * LỖ NÀY GATE SINH RA ĐỂ BỊT (đo được 30-31/08, không phải giả định)
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * `RenderSettings` khai chín trường. Tới sáng 31/08 hai trường được BA TẦNG ĐỌC mà KHÔNG AI GHI:
 * `encoder` (mũi ENCODER đã nối, gate `check:cut:encoder`) và `quality` — trường này. `quality`
 * dựng `-crf` ở `ffmpegArgs.encodeArgs`, bị con dấu lô băm vào ô 14, được hộp thoại render đọc
 * để đoán thời gian — mà không một `setCutSettings({ quality })` nào tồn tại trong cả app. Nó
 * đứng yên ở 20 suốt đời app. Mũi F9 (31/08) nối nó vào một `<select>` ba nấc.
 *
 * Gate này canh sợi dây từ Ô CHỌN xuống ARGV. Xoá cái `<select>` đi thì `tsc` vẫn xanh, mọi gate
 * cũ vẫn xanh, và app quay về nén ở đúng một mức mãi mãi trong im lặng.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * NĂM TẦNG — và chỗ nào KHÁC gate `check:cut:encoder`
 * ══════════════════════════════════════════════════════════════════════════════════════════
 *   A · DOM THẬT (jsdom). Ô chọn có mặt, bấm được, cú bấm ĐI VÀO STORE.
 *   B · ARGV. Mỗi nấc BÀY RA phải đẻ ra một ARGV KHÁC NHAU — trên CẢ HAI đường: phần mềm
 *       (`-crf`) và chip (`-q:v`). Đây là chỗ gate này khác hẳn gate encoder: nấc chất lượng đi
 *       vào HAI thang số khác nhau tuỳ máy, nên «khác nhau trên một đường» chưa đủ. Kèm tầng
 *       B3: dòng chữ trên MÀN HÌNH phải mang ĐÚNG cặp cờ+giá trị mà `buildCutArgs` vừa dựng —
 *       giao diện không được phép nói một đằng, argv chạy một nẻo.
 *   C · LƯU BỀN. Nấc sống qua blob máy (`fastcut.settings.v1`) và file dự án (`projectSchema`).
 *   D · CON DẤU CLIP, ĐỌC TỪ MÀN HÌNH: cắt xong 17 clip rồi ĐỔI NẤC ⇒ hộp thoại phải đòi cắt
 *       lại ĐỦ 17 clip. Rỗng là ĐỎ — đây là «chỗ đau riêng của món ⑦».
 *   E · KHÔNG NÚT GIẢ. ProRes 422 HQ ghi ở mức cố định và KHÔNG đọc `quality`. Ô chọn phải bị
 *       KHOÁ lúc ấy, và màn hình phải nói vì sao. Để nó bấm được là dựng một cái nút không làm
 *       gì — mà vì `quality` nằm trong ô 14, cú bấm vô nghĩa ấy còn làm CẢ BĂNG clip stale.
 *
 * ⚠ GATE NÀY CÓ GỌI HÀM CON DẤU (để dựng trạng thái «vừa cắt xong»), nên nó là file thứ 13 trong
 * máy đếm của `check:cut:condau` — con số ở đó đã nâng 12 → 13 kèm ghi chú. Đừng «sửa cho xanh»
 * bằng cách bỏ lời gọi ở đây: không có con dấu thì tầng D không dựng được trạng thái nào.
 *
 * ⚠ KHÔNG PHÁT BIỂU VỀ HÌNH DẠNG/PIXEL: jsdom không chạy layout (§I-bis mục 16).
 *
 * PHÉP NGHỊCH ĐÃ CHẠY THẬT (31/08 — ghi lại để không ai phải đo lại):
 *   1. GỠ HẲN ô chọn khỏi `BulkRenderModal.tsx` (mô phỏng một lần «dọn dẹp») ⇒ **17 đỏ / 10 xanh**:
 *      cả A1 · A1-bis · A1-ter · A2 · A2-bis · A2-ter · A2-quater · A3-tiền-đề · A3 · B3 · D1 ·
 *      E1 · E2 · E3 · A5 · A5-bis · C2. Mười phép còn xanh là B0 · B1 (hai đường) · B2 · B3-bis ·
 *      E0 · E0-bis · C1 (ba nấc) — ĐÚNG NHƯ PHẢI THẾ: `ffmpegArgs.ts`, `native.ts`,
 *      `settingsService`, `projectSchema` không đổi một dòng nào trong phép nghịch ấy, nên tầng
 *      canh ENGINE không được đỏ theo tầng canh GIAO DIỆN.
 *   2. Đổi dòng `hint` cho nó in `String(cutSettings.quality)` thay vì `coChatLuong.giaTri`
 *      (tức chép tay con số thay vì đọc argv) ⇒ **đúng 1 đỏ, B3**. Đây là phép chứng minh B3
 *      không phải trang trí: nó bắt được một dòng chữ nói dối trong khi file ra vẫn hoàn toàn
 *      đúng — thứ không gate nào khác trong repo nhìn thấy.
 *   3. Bỏ `!coChatLuong` khỏi `disabled` (tức mở khoá ô lúc ProRes) ⇒ **đúng 1 đỏ, E1**.
 *
 * Chạy: npm run check:cut:chatluong
 */

/* __TAURI_INTERNALS__ phải có TRƯỚC mọi import của engine — cùng lý do đã ghi ở
   verify-encoder-ui.tsx: không có nó thì gate đo bản WEB rồi báo xanh. */
import { moMoiTruong } from './dom-that';
const { win } = moMoiTruong();

/** Đúng những gì `ffmpeg -encoders` của sidecar GPL mới in ra (đối chiếu 31/08). */
const CHIP_CUA_MAY = ['h264_videotoolbox', 'hevc_videotoolbox', 'libx264', 'libx265'];
win.__TAURI_INTERNALS__ = {
  invoke: async (cmd: string) => {
    if (cmd === 'hw_encoders') return CHIP_CUA_MAY;
    throw new Error(`gate không dựng lệnh Rust '${cmd}'`);
  },
};

import { buildCutArgs, coChatLuongThuc } from '../../src/cut/engine/ffmpegArgs';
import type { HwEncoder } from '../../src/cut/engine/ffmpegArgs';
import { hwEncoderCandidates } from '../../src/cut/engine/native';
import { addInsDigestOf, attachedAddInIds } from '../../src/cut/core/addInCoverage';
import { mergeOrderOf, segmentFingerprint } from '../../src/cut/core/fingerprint';
import { DEFAULT_RENDER_SETTINGS } from '../../src/cut/core/types';
import type { ProbeResult, RenderSettings } from '../../src/cut/core/types';
import type { VideoSegment } from '../../src/cut/types';

let dem = 0;
const hong: string[] = [];
function check(ten: string, ok: boolean, chiTiet = ''): void {
  dem += 1;
  if (ok) console.log(`  ✓ ${ten}`);
  else {
    hong.push(ten);
    console.log(`  ✗ ${ten}${chiTiet ? ` — ${chiTiet}` : ''}`);
  }
}

/** Số clip của băng mẫu — cùng con số bảng nghiệm thu mũi F2 dùng, để các gate kể một chuyện. */
const SO_CLIP = 17;

function clip(id: string, thuTu: number): VideoSegment {
  return {
    id,
    tag: id,
    rawFileName: `${id}.mp4`,
    timelineStart: thuTu * 10,
    startTime: thuTu * 10,
    endTime: thuTu * 10 + 8,
    isRetained: true,
  } as VideoSegment;
}

const BANG = Array.from({ length: SO_CLIP }, (_, i) => clip(`C${i + 1}`, i));

const PROBE: ProbeResult = {
  durationSec: 600,
  startTimeSec: 0,
  sizeBytes: 1_000_000,
  formatName: 'mov,mp4',
  bitrateBps: 8_000_000,
  streams: [
    { index: 0, codecType: 'video', codecName: 'h264', width: 1920, height: 1080, fps: 30 },
    { index: 1, codecType: 'audio', codecName: 'aac' },
  ],
} as unknown as ProbeResult;

/** ARGV THẬT của một lượt nén lại ở nấc `crf`, trên đường có chip hay không có chip. */
function argvCua(crf: number, hw: HwEncoder | null): string {
  return buildCutArgs({
    inputPath: '/in.mp4',
    outputPath: '/out.mp4',
    start: 1,
    end: 3,
    mode: 'precise',
    settings: { encoder: 'auto', quality: crf, overwrite: true },
    probe: PROBE,
    hwEncoder: hw,
  }).join(' ');
}

async function main(): Promise<void> {
  /* ════════════════════════════════════════════════════════════════════════════════════════
   * A · Ô CHỌN TRONG HỘP THOẠI RENDER (DOM thật)
   * ════════════════════════════════════════════════════════════════════════════════════════ */
  console.log('\n═══ A · Ô CHỌN NẤC CHẤT LƯỢNG (DOM thật)');

  const { createServer } = await import('vite');
  const APP = new URL('../..', import.meta.url);
  const vite = await createServer({
    configFile: false,
    root: decodeURIComponent(APP.pathname).replace(/\/$/, ''),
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
  const { useStore } = await vite.ssrLoadModule('/src/cut/store/useStore.ts');
  const { BulkRenderModal } = await vite.ssrLoadModule('/src/cut/components/BulkRenderModal.tsx');

  const nguon = { path: '/tmp/master.mp4', name: 'master.mp4', sizeBytes: 1_000_000 };
  const dauCua = (settings: RenderSettings): { id: string; fingerprint: string }[] => {
    const attached = attachedAddInIds(BANG);
    return BANG.map((s) => ({
      id: s.id,
      fingerprint: segmentFingerprint(
        s,
        mergeOrderOf(s, BANG),
        addInsDigestOf(s, attached, [], []),
        settings,
      ),
    }));
  };

  const thietLapDau: RenderSettings = {
    ...DEFAULT_RENDER_SETTINGS,
    outputDir: '/tmp/clips',
    encoder: 'auto',
    mode: 'precise',
  };
  useStore.setState({
    segments: BANG,
    overlays: [],
    musicTracks: [],
    sourceRef: nguon,
    probe: PROBE,
    sources: [{ id: 'S1', ref: nguon, probe: PROBE, url: null }],
    cutSettings: thietLapDau,
    outputDir: thietLapDau.outputDir,
    outputDirProposed: false,
    cutConfirmed: true,
    cutCompletedAt: Date.now(),
    ffmpegAvailable: true,
    isBulkRenderOpen: true,
    issues: [],
  });
  useStore.getState().markSegmentsCut(dauCua(thietLapDau));

  const host = win.document.createElement('div');
  win.document.body.appendChild(host);
  const root = createRoot(host);
  await act(async () => {
    root.render(React.createElement(BulkRenderModal));
  });

  const oChon = () => win.document.getElementById('bulk-quality') as HTMLSelectElement | null;
  const mucBayRa = () => [...(oChon()?.options ?? [])].map((o: HTMLOptionElement) => o.value);
  const chuTrongHop = () => (win.document.body.textContent ?? '') as string;

  check('A1 · hộp thoại render có ô chọn chất lượng (#bulk-quality)', oChon() !== null,
    'không tìm thấy — `quality` lại là trường chỉ được đọc, đúng cái lỗ F9 sinh ra để bịt');
  check('A1-bis · nó là một <select> thật, không phải chữ chết',
    oChon()?.tagName.toLowerCase() === 'select', `thấy <${oChon()?.tagName.toLowerCase()}>`);
  check('A1-ter · nhãn <label for> trỏ đúng vào ô (bấm chữ là focus được)',
    win.document.querySelector('label[for="bulk-quality"]') !== null,
    'không có label nào trỏ vào #bulk-quality');

  const bayRa = mucBayRa().map((v) => Number(v));
  check('A2 · mọi nấc bày ra là số CRF hợp lệ (0–51, nguyên)',
    bayRa.length >= 3 && bayRa.every((v) => Number.isInteger(v) && v >= 0 && v <= 51),
    `bày ra [${mucBayRa().join(', ')}]`);
  check('A2-bis · ô chọn đang hiện đúng giá trị trong store (không phải ô trống)',
    oChon()?.value === String(DEFAULT_RENDER_SETTINGS.quality),
    `value = "${oChon()?.value}", store = ${DEFAULT_RENDER_SETTINGS.quality}`);
  check(
    'A2-ter · MẶC ĐỊNH của app phải là MỘT TRONG BA NẤC, không phải một giá trị lạ',
    bayRa.includes(DEFAULT_RENDER_SETTINGS.quality),
    `mặc định ${DEFAULT_RENDER_SETTINGS.quality} không nằm trong [${bayRa.join(', ')}] — mở app ` +
      `lên là thấy ngay «Tuỳ chỉnh», tức bảng nấc và mặc định đã lệch nhau`,
  );

  /*
   * NHÃN KHÔNG ĐƯỢC BÀY SỐ CRF TRẦN (spec: «không hiện số 0–51 cho Đại ca»). Trừ đúng một nhãn:
   * «Custom - CRF n», vì giá trị ngoài ba nấc thì không còn cách nào khác để nói ra.
   */
  const nhanBaNac = [...(oChon()?.options ?? [])]
    .filter((o: HTMLOptionElement) => !o.textContent?.includes('Custom'))
    .map((o: HTMLOptionElement) => o.textContent ?? '');
  check(
    'A2-quater · ba nhãn nấc KHÔNG bày số CRF trần ra màn hình',
    nhanBaNac.length >= 3 && nhanBaNac.every((n) => !/\d/.test(n)),
    `nhãn có số: [${nhanBaNac.filter((n) => /\d/.test(n)).join(' · ')}]`,
  );

  const bamChon = async (v: number): Promise<boolean> => {
    const sel = oChon();
    if (!sel) return false;
    await act(async () => {
      sel.value = String(v);
      sel.dispatchEvent(new win.Event('change', { bubbles: true }));
    });
    return true;
  };

  const nacKhac = bayRa.find((v) => v !== DEFAULT_RENDER_SETTINGS.quality) ?? -1;
  const daBam = await bamChon(nacKhac);
  check('A3-tien-de · có ô chọn để bấm (mọi phép dưới đây vô nghĩa nếu không)', daBam,
    'không có #bulk-quality — xem A1');
  check(
    `A3 · đổi ô chọn ⇒ store.cutSettings.quality = ${nacKhac} (ĐƯỜNG GHI, thứ trước hôm nay KHÔNG có)`,
    useStore.getState().cutSettings.quality === nacKhac,
    `store vẫn là ${useStore.getState().cutSettings.quality} — cú bấm không đi vào setCutSettings`,
  );

  /* ════════════════════════════════════════════════════════════════════════════════════════
   * B · ARGV — hai đường, và dòng chữ trên màn hình phải khớp argv
   * ════════════════════════════════════════════════════════════════════════════════════════ */
  console.log('\n═══ B · MỖI NẤC BÀY RA ĐẺ RA MỘT ARGV KHÁC NHAU — TRÊN CẢ HAI ĐƯỜNG');

  const chip = (await hwEncoderCandidates('auto'))[0] ?? null;
  check('B0 · mẫu khác rỗng: máy giả lập này CÓ chip (nếu không thì tầng chip không đo được gì)',
    chip !== null, 'hwEncoderCandidates trả rỗng cho CHIP_CUA_MAY');

  for (const [ten, hw] of [['PHẦN MỀM', null], ['CHIP', chip]] as const) {
    const argv = new Map<number, string>();
    for (const crf of bayRa) argv.set(crf, argvCua(crf, hw));
    const trung: string[] = [];
    const dsach = [...argv.entries()];
    for (let i = 0; i < dsach.length; i += 1)
      for (let j = i + 1; j < dsach.length; j += 1)
        if (dsach[i][1] === dsach[j][1]) trung.push(`${dsach[i][0]} ≡ ${dsach[j][0]}`);
    check(
      `B1 · ${ten}: ${bayRa.length} nấc ⇒ ${bayRa.length} ARGV KHÁC NHAU (luật «không nút nào không làm gì»)`,
      trung.length === 0,
      `TRÙNG: ${trung.join(' · ')} — hai nấc ấy ghi ra cùng một file, mà đổi giữa chúng vẫn làm ` +
        `cả băng clip stale (quality nằm trong ô 14 của con dấu)`,
    );
  }

  check(
    'B2 · ĐỐI CHỨNG: cùng một nấc, đường chip và đường phần mềm mang HAI cờ khác nhau ' +
      '(-crf không có nghĩa trên chip)',
    /(^| )-crf /.test(argvCua(bayRa[0], null)) && !/(^| )-crf /.test(argvCua(bayRa[0], chip)),
    `phần mềm = ${argvCua(bayRa[0], null)}\n      chip = ${argvCua(bayRa[0], chip)}`,
  );

  /*
   * B3 — PHÉP MẠNH NHẤT CỦA GATE: dòng chữ dưới ô chọn phải mang ĐÚNG cặp cờ+giá trị mà
   * `buildCutArgs` vừa dựng cho đúng nấc đang chọn. Đây là chỗ một bản «dọn dẹp» sẽ cắt đứt mà
   * không gate nào khác thấy: file ra vẫn đúng, chỉ dòng chữ là nói dối.
   */
  const nacDangChon = useStore.getState().cutSettings.quality;
  const co = coChatLuongThuc({ encoder: 'auto', quality: nacDangChon }, chip);
  check('B3-tien-de · coChatLuongThuc trả về một cặp cờ+giá trị (mẫu khác rỗng)', co !== null,
    'trả null cho encoder auto — engine không sinh cờ chất lượng nào?');
  check(
    `B3 · màn hình in ĐÚNG cờ argv sẽ mang («${co?.co} ${co?.giaTri}»), không phải một con số chép tay`,
    co !== null && chuTrongHop().includes(`${co.co} ${co.giaTri}`),
    `không thấy «${co?.co} ${co?.giaTri}» trên màn hình — hint đang tự bịa thay vì đọc argv`,
  );
  check(
    'B3-bis · và cặp ấy có mặt THẬT trong argv của buildCutArgs (hai nguồn phải kể một chuyện)',
    co !== null && argvCua(nacDangChon, chip).includes(`${co.co} ${co.giaTri}`),
    `argv = ${argvCua(nacDangChon, chip)}`,
  );

  /* ════════════════════════════════════════════════════════════════════════════════════════
   * D · CON DẤU CLIP, ĐỌC TỪ MÀN HÌNH — «chỗ đau riêng của món ⑦»
   * ════════════════════════════════════════════════════════════════════════════════════════ */
  console.log('\n═══ D · ĐỔI NẤC SAU KHI CẮT XONG ⇒ APP PHẢI ĐÒI CẮT LẠI TOÀN BỘ');
  check(
    `D1 · đổi nấc ⇒ hộp thoại đòi cắt lại ĐỦ ${SO_CLIP} clip (không phải «file cũ còn khớp»)`,
    chuTrongHop().includes(`Render changed (${SO_CLIP})`),
    `không thấy «Render changed (${SO_CLIP})» — con dấu lô đã hở ở trường quality, xem ô 14 trong ` +
      `core/fingerprint.ts (RENDER_SETTINGS_DOI_BYTE.quality) và gate check:cut:condau`,
  );

  await bamChon(DEFAULT_RENDER_SETTINGS.quality);
  check('D2 · ĐỐI CHỨNG: bấm về đúng nấc đã cắt ⇒ không còn clip nào bị đòi cắt lại',
    !chuTrongHop().includes('Render changed ('),
    'vẫn đòi cắt lại — stale bật mãi thì D1 không chứng minh được gì');

  /* ════════════════════════════════════════════════════════════════════════════════════════
   * E · KHÔNG NÚT GIẢ — ProRes không đọc `quality`
   * ════════════════════════════════════════════════════════════════════════════════════════ */
  console.log('\n═══ E · ProRes KHÔNG ĐỌC NẤC ⇒ Ô CHỌN PHẢI KHOÁ VÀ NÓI VÌ SAO');
  check(
    'E0 · tiền đề đo được: ProRes sinh ARGV GIỐNG HỆT nhau ở hai nấc khác nhau',
    buildCutArgs({
      inputPath: '/in.mp4', outputPath: '/out.mp4', start: 1, end: 3, mode: 'precise',
      settings: { encoder: 'prores', quality: bayRa[0], overwrite: true }, probe: PROBE, hwEncoder: null,
    }).join(' ') ===
      buildCutArgs({
        inputPath: '/in.mp4', outputPath: '/out.mp4', start: 1, end: 3, mode: 'precise',
        settings: { encoder: 'prores', quality: bayRa[bayRa.length - 1], overwrite: true }, probe: PROBE, hwEncoder: null,
      }).join(' '),
    'ProRes nay CÓ đọc quality — nếu engine vừa đổi thật thì mở khoá ô chọn ở BulkRenderModal.tsx',
  );
  check('E0-bis · và coChatLuongThuc trả null cho ProRes (đó là cách giao diện biết để khoá)',
    coChatLuongThuc({ encoder: 'prores', quality: 20 }, null) === null,
    `trả về ${JSON.stringify(coChatLuongThuc({ encoder: 'prores', quality: 20 }, null))}`);

  await act(async () => {
    useStore.getState().setCutSettings({ encoder: 'prores' });
  });
  check('E1 · chọn ProRes ⇒ ô nấc chất lượng bị KHOÁ (luật app cấm nút giả)',
    oChon()?.disabled === true, 'ô vẫn bấm được — mỗi cú bấm làm cả băng stale mà không đổi byte nào');
  check('E2 · và màn hình NÓI RA vì sao, không im lặng mờ đi',
    chuTrongHop().includes('ProRes 422 HQ writes at one fixed level'),
    'không thấy câu giải thích — một ô mờ không lời là một ô người dùng tưởng app hỏng');

  await act(async () => {
    useStore.getState().setCutSettings({ encoder: 'auto' });
  });
  check('E3 · ĐỐI CHỨNG: quay về Tự động ⇒ ô mở khoá lại',
    oChon()?.disabled === false, 'ô khoá vĩnh viễn thì E1 không chứng minh được gì');

  /* ════════════════════════════════════════════════════════════════════════════════════════
   * A5 · GIÁ TRỊ NGOÀI BA NẤC KHÔNG ĐƯỢC LÀM Ô CHỌN TRỐNG TRƠN
   * ════════════════════════════════════════════════════════════════════════════════════════ */
  console.log('\n═══ A5 · NẤC LẠ (từ file dự án / blob máy) VẪN PHẢI HIỆN RA');
  await act(async () => {
    useStore.getState().setCutSettings({ quality: 31 });
  });
  check('A5 · store mang 31 (ngoài ba nấc) ⇒ ô chọn vẫn hiện đúng nó, không trống',
    oChon()?.value === '31',
    `value = "${oChon()?.value}" — <select> có value không khớp option nào thì trình duyệt vẽ ô ` +
      `trắng, và người dùng không có cách nào biết mình đang giao khách ở mức nào`);
  check('A5-bis · và nhãn của nó NÓI RA con số (đây là chỗ duy nhất số trần được bày)',
    (oChon()?.selectedOptions?.[0]?.textContent ?? '').includes('31'),
    `nhãn = "${oChon()?.selectedOptions?.[0]?.textContent}"`);

  /* ════════════════════════════════════════════════════════════════════════════════════════
   * C · LƯU BỀN
   * ════════════════════════════════════════════════════════════════════════════════════════ */
  console.log('\n═══ C · NẤC SỐNG QUA LẦN MỞ SAU');
  {
    const dv = await vite.ssrLoadModule('/src/cut/services/settingsService.ts');
    const ps = await vite.ssrLoadModule('/src/cut/services/projectSchema.ts');
    for (const crf of bayRa) {
      dv.saveSettings({
        cutSettings: { ...DEFAULT_RENDER_SETTINGS, quality: crf },
        autoSnapping: true,
        trackLinkage: true,
        timelineZoom: 40,
      });
      check(`C1 · nấc ${crf} round-trip qua blob máy (fastcut.settings.v1)`,
        dv.loadSettings()?.cutSettings.quality === crf,
        `đọc ra ${dv.loadSettings()?.cutSettings.quality}`);
    }
    const doc = ps.parseProjectDocument(
      JSON.stringify({
        format: 'fastcut-project',
        version: 2,
        segments: [],
        sources: [],
        cutSettings: { ...DEFAULT_RENDER_SETTINGS, quality: bayRa[bayRa.length - 1] },
      }),
    );
    check(`C2 · nấc ${bayRa[bayRa.length - 1]} round-trip qua FILE DỰ ÁN`,
      doc.cutSettings.quality === bayRa[bayRa.length - 1],
      `đọc ra ${doc.cutSettings.quality}`);
    const rac = ps.parseProjectDocument(
      JSON.stringify({
        format: 'fastcut-project', version: 2, segments: [], sources: [],
        cutSettings: { quality: 'that-nhieu' },
      }),
    );
    check('C2-bis · ĐỐI CHỨNG: giá trị rác trong file dự án về mặc định, không lọt vào store',
      rac.cutSettings.quality === DEFAULT_RENDER_SETTINGS.quality,
      `lọt ra ${JSON.stringify(rac.cutSettings.quality)}`);
  }

  await act(async () => root.unmount());
  await vite.close();

  console.log(
    `\n${hong.length === 0 ? '✓' : '✗'} ${dem - hong.length}/${dem} phép xanh` +
      (hong.length ? `\n  ĐỎ: ${hong.join(' · ')}` : ''),
  );
  if (hong.length) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
