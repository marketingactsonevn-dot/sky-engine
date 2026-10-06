/**
 * GATE `check:cut:encoder` — Ô CHỌN BỘ NÉN CÓ THẬT SỰ CHẠM TỚI FFMPEG KHÔNG.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * LỖ NÀY GATE SINH RA ĐỂ BỊT (đo được 30-31/08, không phải giả định)
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * `RenderSettings` khai chín trường; tới 31/08 chỉ bảy trường có đường ghi từ giao diện. Hai
 * trường còn lại được BA TẦNG ĐỌC mà không ai ghi:
 *   · `encoder` → `BulkRenderModal` hỏi `hardwareEncoder(...)` để in tên chip, `ffmpegArgs`
 *     dựng `-c:v` theo nó, con dấu clip băm nó vào ô 14;
 *   · `quality` → dựng `-crf` (CỐ Ý còn là mã chết, để cho mũi F8/F9 — xem cuối file).
 * Đúng hình dạng `useStore.cancelExport` đã gỡ hôm 30/08: giá trị được đọc khắp nơi, không ai
 * ghi, nên vĩnh viễn là mặc định và không ai nhận ra.
 *
 * Mũi ENCODER (31/08) nối `encoder` vào một `<select>` trong hộp thoại render. Cái gate này canh
 * đúng chỗ mà một lần «dọn dẹp» sau này sẽ cắt đứt mà không ai thấy: sợi dây từ Ô CHỌN xuống
 * ARGV. Xoá cái `<select>` đi thì `tsc` vẫn xanh, mọi gate cũ vẫn xanh, và app quay lại chạy
 * H.264 mãi mãi trong im lặng.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * BỐN TẦNG — và vì sao không tầng nào trùng gate đã có
 * ══════════════════════════════════════════════════════════════════════════════════════════
 *   A · DOM THẬT (jsdom). Ô chọn có mặt trong hộp thoại, bấm được, và cú bấm ĐI VÀO STORE. Kèm
 *       dòng chữ dưới ô phải đổi theo — đó là thứ Đại ca nhìn thấy để biết mình đang nén bằng gì.
 *   B · ARGV. Mỗi giá trị BÀY RA trong ô chọn phải sinh một ARGV KHÁC NHAU, chạy qua chính
 *       `hwEncoderCandidates` (native.ts) rồi `buildCutArgs` (ffmpegArgs.ts) — không chép luật.
 *       Đây là luật «không nối một cái nút không làm gì», dựng thành máy canh: thêm một mục vào
 *       ô chọn mà mục ấy đẻ ra đúng ARGV của mục khác là ĐỎ NGAY. Kèm ĐỐI CHỨNG ÂM đo được:
 *       `auto` và `h264` ra ARGV giống nhau TỪNG KÝ TỰ — lý do `h264` không được bày ra.
 *   C · LƯU BỀN. Giá trị ô chọn phải sống qua cả hai đường app đang lưu thiết lập: blob máy
 *       (`fastcut.settings.v1`) và file dự án (`projectSchema`). Không tầng nào của
 *       `check:cut:settings` đụng tới `encoder` (nó canh trackLinkage/autoSnapping).
 *   D · CON DẤU CLIP, ĐỌC TỪ MÀN HÌNH. Mũi F2 đã canh phần lõi trong `check:cut:condau` (đổi
 *       một trường ⇒ băng 17 clip stale). Tầng này hỏi câu tiếp theo, và là câu Đại ca thật sự
 *       gặp: sau khi cắt xong 17 clip, ĐỔI Ô CHỌN thì NÚT dưới hộp thoại có đổi từ «cắt» sang
 *       «Render changed (17)» không (nhãn 5.7; trước là RENDER_CUSTOM). Nếu app vẫn bảo file cũ còn khớp thì cả mũi này vô nghĩa.
 *
 * ⚠ GATE NÀY CÓ GỌI HÀM CON DẤU (để dựng trạng thái «vừa cắt xong»), nên nó là file thứ 11
 * trong máy đếm của `check:cut:condau` — con số ở đó đã nâng 10 → 11 kèm ghi chú. Đừng «sửa cho
 * xanh» bằng cách bỏ lời gọi ở đây: không có con dấu thì tầng D không dựng được trạng thái nào.
 *
 * ⚠ KHÔNG PHÁT BIỂU VỀ HÌNH DẠNG/PIXEL: jsdom không chạy layout (§I-bis mục 16). Chỗ đứng của ô chọn
 * trên màn hình vẫn phải một mắt người xem.
 *
 * PHÉP NGHỊCH ĐÃ CHẠY THẬT (31/08 — ghi lại để không ai phải đo lại):
 *   1. Restore `BulkRenderModal.tsx` to the version before the encoder selector ⇒ **15 red / 7 green**:
 *      cả A1 · A1-bis · A1-ter · A2 · A2-bis · A3-tiền-đề · A3 · A4 · A4-bis · B2 · D1 và bốn
 *      phép A5. Bảy phép còn xanh là B1 (ba đối chứng ARGV) và C2/C2-bis — ĐÚNG NHƯ PHẢI THẾ:
 *      `RenderSettings`, `ffmpegArgs`, `native.ts`, `settingsService`, `projectSchema` không đổi
 *      một dòng nào trong mũi này, nên tầng canh ENGINE không được đỏ theo tầng canh GIAO DIỆN.
 *      Nếu một ngày gỡ ô chọn mà B/C cũng đỏ thì hai tầng ấy đang canh nhầm chỗ.
 *      (C1 không chạy lần ấy: nó lặp theo DANH SÁCH MỤC BÀY RA, mà bản HEAD bày ra rỗng. Và D2
 *      xanh oan — nó là phép NGHỊCH của D1, không đứng một mình được. Cả hai chuyện ấy đúng ý:
 *      phép nghịch phải chết theo phép thuận, chứ không được tự sủa.)
 *   2. Thêm mục `h264` vào `LUA_CHON_BO_NEN` với `an: false` (tức bày nó ra) ⇒ **1 đỏ / 21 xanh**,
 *      đúng B2, in ra đúng cặp trùng «auto ≡ h264». Đây là phép chứng minh tầng B không phải
 *      trang trí: nó bắt được một mục thừa mà mắt người đọc diff sẽ cho qua.
 *
 * Chạy: npm run check:cut:encoder
 */

/* __TAURI_INTERNALS__ phải có TRƯỚC mọi import của engine: `isDesktop` tính lúc import module, và
   `hwEncoderCandidates` hỏi Rust qua đúng cái cửa này. Không có nó thì gate đo bản WEB — bản
   không cắt được gì — rồi báo xanh. Cùng khuôn verify-render-that.ts. */
import { moMoiTruong } from './dom-that';
const { win } = moMoiTruong();

/** Đúng những gì `ffmpeg -encoders` của sidecar máy Mac studio in ra (đã đối chiếu 31/08). */
const CHIP_CUA_MAY = ['h264_videotoolbox', 'hevc_videotoolbox', 'libx264', 'libx265'];
win.__TAURI_INTERNALS__ = {
  invoke: async (cmd: string) => {
    if (cmd === 'hw_encoders') return CHIP_CUA_MAY;
    // Lệnh Rust nào khác lọt vào đây là gate đã đi lạc khỏi đường nó định đo — kêu lên, đừng
    // trả null rồi để component sống tiếp với một câu trả lời bịa.
    throw new Error(`gate không dựng lệnh Rust '${cmd}'`);
  },
};

import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { buildCutArgs } from '../../src/cut/engine/ffmpegArgs';
import { hwEncoderCandidates } from '../../src/cut/engine/native';
import { addInsDigestOf, attachedAddInIds } from '../../src/cut/core/addInCoverage';
import { mergeOrderOf, segmentFingerprint } from '../../src/cut/core/fingerprint';
import { DEFAULT_RENDER_SETTINGS } from '../../src/cut/core/types';
import type { ProbeResult, RenderSettings } from '../../src/cut/core/types';
import type { VideoSegment } from '../../src/cut/types';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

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

/** Số clip của băng mẫu — cùng con số bảng nghiệm thu mũi F2 dùng, để hai gate kể một chuyện. */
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

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * B · ARGV — chạy trước vì thuần, không cần DOM
 * ══════════════════════════════════════════════════════════════════════════════════════════ */

/** ARGV THẬT của một lượt nén lại, đi đúng hai chặng mà `engine/native.ts` đi. */
async function argvCua(encoder: RenderSettings['encoder']): Promise<string> {
  const hw = (await hwEncoderCandidates(encoder))[0] ?? null;
  return buildCutArgs({
    inputPath: '/in.mp4',
    outputPath: '/out.mp4',
    start: 1,
    end: 3,
    mode: 'precise',
    settings: { encoder, quality: DEFAULT_RENDER_SETTINGS.quality, overwrite: true },
    probe: PROBE,
    hwEncoder: hw,
  }).join(' ');
}

/**
 * Những giá trị `RenderSettings['encoder']` cho phép — BÓC TỪ MÃ NGUỒN, không chép tay.
 *
 * Thêm một họ nén vào kiểu (VP9, AV1…) mà quên nghĩ tới ô chọn thì `tsc` đỏ ở
 * `LUA_CHON_BO_NEN`; còn ở đây, gate chạy bằng `tsx` (không typecheck) nên phải tự đi đọc.
 */
function giaTriEncoderTrongKieu(): string[] {
  const nguon = readFileSync(join(APP, 'src/cut/core/types.ts'), 'utf8');
  const dong = nguon.split('export interface RenderSettings {')[1]?.split('\n}')[0] ?? '';
  const m = dong.match(/\n\s*encoder:\s*([^;]+);/);
  return m ? [...m[1].matchAll(/'([a-z0-9]+)'/g)].map((x) => x[1]) : [];
}

async function main(): Promise<void> {
  console.log('\n═══ B · MỖI MỤC BÀY RA PHẢI ĐẺ RA MỘT ARGV KHÁC NHAU');

  const trongKieu = giaTriEncoderTrongKieu();
  check(
    'bóc được danh sách giá trị encoder từ core/types.ts (mẫu khác rỗng)',
    trongKieu.length >= 3,
    `chỉ bóc được [${trongKieu.join(', ')}] — bộ bóc đã lạc khỏi hình dạng interface`,
  );

  const argv = new Map<string, string>();
  for (const e of trongKieu) argv.set(e, await argvCua(e as RenderSettings['encoder']));

  // ĐỐI CHỨNG ÂM, và là lý do ô chọn KHÔNG bày «H.264» ra: `auto` và `h264` là MỘT.
  check(
    'ĐỐI CHỨNG ÂM: auto và h264 ra ARGV giống nhau từng ký tự (nên h264 không được bày ra)',
    argv.get('auto') === argv.get('h264'),
    `hai chuỗi đã KHÁC nhau — nếu native.ts/ffmpegArgs.ts vừa tách chúng ra thật thì mở ` +
      `LUA_CHON_BO_NEN trong BulkRenderModal.tsx và bày 'h264' ra (an: false):\n` +
      `      auto = ${argv.get('auto')}\n      h264 = ${argv.get('h264')}`,
  );
  check(
    'ĐỐI CHỨNG DƯƠNG: hevc ra ARGV khác auto (nếu bằng nhau thì cả mũi này vô nghĩa)',
    argv.get('auto') !== argv.get('hevc'),
    `cả hai đều là ${argv.get('auto')}`,
  );
  check(
    'ARGV của hevc thật sự gọi bộ nén họ HEVC',
    /(-c:v (hevc_|libx265))/.test(argv.get('hevc') ?? ''),
    `${argv.get('hevc')}`,
  );

  /* ════════════════════════════════════════════════════════════════════════════════════════
   * A · DOM THẬT — hộp thoại render, ô chọn, cú bấm đi vào store
   * ════════════════════════════════════════════════════════════════════════════════════════ */
  console.log('\n═══ A · Ô CHỌN TRONG HỘP THOẠI RENDER (DOM thật)');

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
  const { useStore } = await vite.ssrLoadModule('/src/cut/store/useStore.ts');
  const { BulkRenderModal } = await vite.ssrLoadModule('/src/cut/components/BulkRenderModal.tsx');

  /* Trạng thái «đã cắt xong 17 clip»: đủ để hộp thoại vẽ ra nút cuối cùng — thứ tầng D đọc. */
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

  const oChon = () => win.document.getElementById('bulk-encoder') as HTMLSelectElement | null;
  const mucBayRa = () =>
    [...(oChon()?.options ?? [])].map((o: HTMLOptionElement) => o.value);

  check('A1 · hộp thoại render có ô chọn bộ nén (#bulk-encoder)', oChon() !== null,
    'không tìm thấy — `encoder` lại là trường chỉ được đọc');
  check('A1-bis · nó là một <select> thật, không phải chữ chết',
    oChon()?.tagName.toLowerCase() === 'select', `thấy <${oChon()?.tagName.toLowerCase()}>`);
  check('A1-ter · nhãn <label for> trỏ đúng vào ô (bấm chữ là focus được)',
    win.document.querySelector('label[for="bulk-encoder"]') !== null,
    'không có label nào trỏ vào #bulk-encoder');

  const bayRa = mucBayRa();
  check('A2 · mọi mục bày ra đều là giá trị hợp lệ của RenderSettings["encoder"]',
    bayRa.length > 0 && bayRa.every((v) => trongKieu.includes(v)),
    `bày ra [${bayRa.join(', ')}], kiểu cho phép [${trongKieu.join(', ')}]`);
  check('A2-bis · ô chọn đang hiện đúng giá trị trong store (không phải ô trống)',
    oChon()?.value === 'auto', `value = "${oChon()?.value}"`);

  /* B2 — phép mạnh nhất của gate, và nó phải đứng SAU khi biết ô chọn bày ra những gì. */
  const argvBayRa = bayRa.map((v) => [v, argv.get(v)] as const);
  const trung: string[] = [];
  for (let i = 0; i < argvBayRa.length; i += 1) {
    for (let j = i + 1; j < argvBayRa.length; j += 1) {
      if (argvBayRa[i][1] === argvBayRa[j][1]) trung.push(`${argvBayRa[i][0]} ≡ ${argvBayRa[j][0]}`);
    }
  }
  check(
    `B2 · ${bayRa.length} mục bày ra ⇒ ${bayRa.length} ARGV KHÁC NHAU (luật «không nút nào không làm gì»)`,
    trung.length === 0 && bayRa.length >= 2,
    trung.length > 0
      ? `TRÙNG: ${trung.join(' · ')} — hai mục ấy ghi ra cùng một file, mà đổi giữa chúng vẫn ` +
        `làm cả băng clip stale (encoder nằm trong ô 14). Bỏ bớt một mục, hoặc tách chúng ở engine.`
      : `chỉ bày ra ${bayRa.length} mục`,
  );

  /*
   * Cú bấm THẬT: đổi `value` rồi bắn `change` — đúng cách React đọc một `<select>`.
   *
   * Trả về false khi KHÔNG CÓ ô chọn, thay vì ném: một gate ném giữa chừng giấu mất mọi phép
   * đứng sau nó, và phép nghịch «gỡ ô chọn đi» là đúng lúc người sửa cần thấy ĐỦ danh sách đỏ.
   */
  const bamChon = async (v: string): Promise<boolean> => {
    const sel = oChon();
    if (!sel) return false;
    await act(async () => {
      sel.value = v;
      sel.dispatchEvent(new win.Event('change', { bubbles: true }));
    });
    return true;
  };

  const daBam = await bamChon('hevc');
  check('A3-tien-de · có ô chọn để bấm (mọi phép dưới đây vô nghĩa nếu không)', daBam,
    'không có #bulk-encoder — xem A1');
  check('A3 · đổi ô chọn ⇒ store.cutSettings.encoder đổi theo (ĐƯỜNG GHI, thứ trước đây không có)',
    useStore.getState().cutSettings.encoder === 'hevc',
    `store vẫn là "${useStore.getState().cutSettings.encoder}"`);

  /* A4 — dòng chữ dưới ô phải nói tên bộ nén THẬT. Đây là chỗ duy nhất trên màn hình chứng minh
     cú bấm đi tới tận engine, chứ không dừng ở store. */
  const chuTrongHop = () => (win.document.body.textContent ?? '') as string;
  check('A4 · dòng dưới ô chọn in đúng tên chip HEVC mà máy này sẽ dùng',
    chuTrongHop().includes('hevc_videotoolbox'),
    'không thấy tên chip nào — dòng hint không nghe theo ô chọn');
  check('A4-bis · và KHÔNG còn nhắc chip H.264 như lúc chưa bấm (đối chứng)',
    !chuTrongHop().includes('h264_videotoolbox'),
    'vẫn còn chữ h264_videotoolbox — hint không đổi theo');

  /* ════════════════════════════════════════════════════════════════════════════════════════
   * D · CON DẤU CLIP, ĐỌC TỪ MÀN HÌNH
   * ════════════════════════════════════════════════════════════════════════════════════════ */
  console.log('\n═══ D · ĐỔI BỘ NÉN SAU KHI CẮT XONG ⇒ APP PHẢI ĐÒI CẮT LẠI');
  check(
    `D1 · đổi bộ nén ⇒ hộp thoại đòi cắt lại ĐỦ ${SO_CLIP} clip (không phải «file cũ còn khớp»)`,
    chuTrongHop().includes(`Render changed (${SO_CLIP})`),
    `không thấy «Render changed (${SO_CLIP})» trên màn hình — con dấu lô đã hở, xem ô 14 trong ` +
      `core/fingerprint.ts và gate check:cut:condau`,
  );

  /* Đối chứng: quay lại đúng bộ nén đã cắt ⇒ không còn clip nào lỗi thời. Thiếu phép này thì D1
     có thể xanh chỉ vì hộp thoại LÚC NÀO CŨNG đòi cắt lại — tức stale vô nghĩa. */
  await bamChon('auto');
  check('D2 · ĐỐI CHỨNG: bấm về đúng bộ nén cũ ⇒ không còn clip nào bị đòi cắt lại',
    !chuTrongHop().includes('Render changed ('),
    'vẫn đòi cắt lại — stale bật mãi thì D1 không chứng minh được gì');

  /* A5 — giá trị ĐỜI CŨ ('h264'/'prores' từ file dự án hay blob máy) không được vẽ ra ô TRỐNG. */
  console.log('\n═══ A5 · GIÁ TRỊ ĐỜI CŨ KHÔNG ĐƯỢC LÀM Ô CHỌN TRỐNG TRƠN');
  for (const cu of trongKieu.filter((v) => !bayRa.includes(v))) {
    await act(async () => {
      useStore.getState().setCutSettings({ encoder: cu });
    });
    check(`A5 · store mang "${cu}" (đời cũ) ⇒ ô chọn vẫn hiện đúng nó, không trống`,
      oChon()?.value === cu,
      `value = "${oChon()?.value}" — <select> có value không khớp option nào thì trình duyệt vẽ ô ` +
        `trắng, người dùng không biết mình đang nén bằng gì`);
  }

  /* ════════════════════════════════════════════════════════════════════════════════════════
   * C · LƯU BỀN — cả hai đường app đang lưu thiết lập
   * ════════════════════════════════════════════════════════════════════════════════════════ */
  console.log('\n═══ C · GIÁ TRỊ SỐNG QUA LẦN MỞ SAU');
  {
    const dv = await vite.ssrLoadModule('/src/cut/services/settingsService.ts');
    const ps = await vite.ssrLoadModule('/src/cut/services/projectSchema.ts');
    for (const e of bayRa) {
      dv.saveSettings({
        cutSettings: { ...DEFAULT_RENDER_SETTINGS, encoder: e },
        autoSnapping: true,
        trackLinkage: true,
        timelineZoom: 40,
      });
      check(`C1 · "${e}" round-trip qua blob máy (fastcut.settings.v1)`,
        dv.loadSettings()?.cutSettings.encoder === e,
        `đọc ra "${dv.loadSettings()?.cutSettings.encoder}"`);
    }
    // Đường thứ hai: file dự án. `validateCutSettings` không export, nên đi qua cửa công khai.
    const doc = ps.parseProjectDocument(
      JSON.stringify({
        format: 'fastcut-project',
        version: 2,
        segments: [],
        sources: [],
        cutSettings: { ...DEFAULT_RENDER_SETTINGS, encoder: 'hevc' },
      }),
    );
    check('C2 · "hevc" round-trip qua FILE DỰ ÁN', doc.cutSettings.encoder === 'hevc',
      `đọc ra "${doc.cutSettings.encoder}"`);
    const rac = ps.parseProjectDocument(
      JSON.stringify({
        format: 'fastcut-project',
        version: 2,
        segments: [],
        sources: [],
        cutSettings: { encoder: 'av1-tuong-lai' },
      }),
    );
    check('C2-bis · ĐỐI CHỨNG: giá trị lạ trong file dự án về mặc định, không lọt vào store',
      rac.cutSettings.encoder === DEFAULT_RENDER_SETTINGS.encoder,
      `lọt ra "${rac.cutSettings.encoder}"`);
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
