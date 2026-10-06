/**
 * GATE: THIẾT LẬP MÁY round-trip qua settingsService — sinh cho sửa 24/08 (trackLinkage).
 *
 * VÌ SAO PHẢI CÓ: `trackLinkage` (chip LINK) từng là toggle DUY NHẤT trong bộ ba CapCut không
 * được lưu ở đâu — người tắt LINK thấy nó lặng lẽ bật lại sau mỗi lần khởi động, và cú kéo đầu
 * tiên lôi overlay/nhạc theo clip ngoài ý muốn. Không gate nào dưới scripts/cut đụng tới
 * settingsService trước file này, nên trường tiếp theo bị bỏ quên cũng sẽ không ai thấy.
 *
 * Chạy thẳng trong Node: settingsService chỉ cần một `window.localStorage` — mock 20 dòng dưới
 * đây là đủ, không jsdom, không trình duyệt. `storage()` của service tự try/catch nên mock ném
 * lỗi cũng không sập (có phép thử riêng cho ca đó).
 *
 *   npx tsx scripts/cut/verify-settings-roundtrip.ts
 */

/* Mock TRƯỚC import service: service đọc `window.localStorage` lúc GỌI HÀM (không phải lúc load
   module), nhưng đặt sớm cho khỏi phụ thuộc thứ tự về sau. */
const kho = new Map<string, string>();
/* Nguyên mẫu là globalThis (window.setTimeout… như trình duyệt) + nghe sự kiện câm: khối «thiết lập
   DỰ ÁN» cuối file nạp store, mà store gắn nghe phím và hẹn giờ qua `window.` lúc load/dọn. */
(globalThis as Record<string, unknown>).window = Object.setPrototypeOf({
  localStorage: {
    getItem: (k: string) => kho.get(k) ?? null,
    setItem: (k: string, v: string) => void kho.set(k, String(v)),
    removeItem: (k: string) => void kho.delete(k),
  },
  addEventListener: () => {},
  removeEventListener: () => {},
}, globalThis);

import { DEFAULT_LOG_SCHEMA, dungSchema, logSchemaEquals } from '../../src/cut/core/logSchema';
import { loadSettings, saveSettings } from '../../src/cut/services/settingsService';
import { DEFAULT_RENDER_SETTINGS } from '../../src/cut/core/types';
import type { RenderSettings } from '../../src/cut/core/types';

const KHOA = 'fastcut.settings.v1';

let failed = 0;
let passed = 0;
function check(label: string, ok: boolean, detail: string): void {
  if (ok) {
    passed += 1;
    console.log(`  ✓ ${label}`);
  } else {
    failed += 1;
    console.log(`  ✗ ${label} — ${detail}`);
  }
}

console.log('\n─── LƯU rồi ĐỌC lại: cả ba toggle phải về đúng giá trị đã lưu');
{
  kho.clear();
  const ghiDuoc = saveSettings({
    cutSettings: { ...DEFAULT_RENDER_SETTINGS, quality: 23 },
    autoSnapping: false,
    trackLinkage: false,
    timelineZoom: 55,
    logSchema: DEFAULT_LOG_SCHEMA,
    logSchemaPresets: [],
    mauPresets: [],
  });
  const doc = loadSettings();
  check('saveSettings ghi được vào storage', ghiDuoc, 'trả false dù mock không ném');
  check('trackLinkage=false SỐNG SÓT qua round-trip (lỗi cũ: mất, mở app lại tự BẬT)',
    doc?.trackLinkage === false, `đọc ra ${doc?.trackLinkage}`);
  check('đối chứng: autoSnapping=false vẫn round-trip như trước', doc?.autoSnapping === false,
    `đọc ra ${doc?.autoSnapping}`);
  check('đối chứng: quality vẫn round-trip', doc?.cutSettings.quality === 23,
    `đọc ra ${doc?.cutSettings.quality}`);
}

/* NGHĨA MỚI 05/09 (feedback mục 2.3) — ghi đè hợp đồng 24/08 ở đúng một vế. Đại ca: «Lớp chữ và
   ảnh phải là lớp timeline độc lập, như CapCut hay Premiere, không tự động phụ thuộc vào một clip
   nguồn.» Vậy máy CHƯA TỪNG lưu LINK (blob đời cũ thiếu trường, hoặc chưa có blob) mở ra phải TẮT.
   Vế «không lật ngược ý người dùng» vẫn đứng: ai đã lưu true thì đọc ra true — phép ở dưới. */
console.log('\n─── Blob ĐỜI CŨ (chưa có trackLinkage) đọc ra TẮT — nghĩa mới 05/09; đã lưu thì giữ');
{
  kho.clear();
  kho.set(KHOA, JSON.stringify({ cutSettings: {}, autoSnapping: false, timelineZoom: 40 }));
  const doc = loadSettings();
  check('blob thiếu trường ⇒ trackLinkage mặc định FALSE (2.3: overlay là lớp độc lập)',
    doc?.trackLinkage === false, `đọc ra ${doc?.trackLinkage}`);
  check('đối chứng: autoSnapping của blob cũ vẫn được tôn trọng', doc?.autoSnapping === false,
    `đọc ra ${doc?.autoSnapping}`);

  // Người đã BẬT LINK và lưu (blob 24/08→05/09) thì mở lại vẫn BẬT — mặc định mới không lật ý đã lưu.
  kho.clear();
  kho.set(KHOA, JSON.stringify({ cutSettings: {}, autoSnapping: true, trackLinkage: true, timelineZoom: 40 }));
  check('blob đã lưu trackLinkage=true ⇒ vẫn đọc ra true (không lật ngược ý người dùng)',
    loadSettings()?.trackLinkage === true, `đọc ra ${loadSettings()?.trackLinkage}`);
}

console.log('\n─── Giá trị RÁC không được lọt vào store');
{
  kho.clear();
  // Blob sửa tay/hỏng: trường đúng tên nhưng sai kiểu — validation phải quy về mặc định.
  kho.set(KHOA, JSON.stringify({ cutSettings: {}, autoSnapping: 'yes', trackLinkage: 'no', timelineZoom: 40 }));
  const doc = loadSettings();
  check('trackLinkage sai kiểu ⇒ về mặc định false (05/09), không phải chuỗi "no"', doc?.trackLinkage === false,
    `đọc ra ${JSON.stringify(doc?.trackLinkage)}`);
  check('autoSnapping sai kiểu ⇒ về true', doc?.autoSnapping === true,
    `đọc ra ${JSON.stringify(doc?.autoSnapping)}`);

  kho.clear();
  kho.set(KHOA, '{không phải json');
  check('blob hỏng ⇒ null, không ném', loadSettings() === null, 'không trả null');
}

console.log('\n─── Template cột log (mô hình `cot`, 04/09) sống sót qua storage');
{
  kho.clear();
  // Template Đại ca tự đặt: cột A là ghi chú (app bỏ qua), rồi mới tới bắt đầu/kết thúc.
  const rieng = dungSchema({
    id: 'daica', name: 'Đại ca', headerRow: 'auto', dataStartRow: 'auto', delimiter: ',',
    cot: [{ vai: null, tieuDe: 'Ghi chú' }, { vai: 'start', tieuDe: 'Vào' }, { vai: 'end', tieuDe: 'Ra' }],
  });
  saveSettings({
    cutSettings: DEFAULT_RENDER_SETTINGS,
    autoSnapping: true,
    trackLinkage: true,
    timelineZoom: 40,
    logSchema: rieng,
    logSchemaPresets: [rieng],
    /* Preset MÀU đi cùng đường settings máy. Một preset thật ở đây chứ không `[]` —
       file này tồn tại vì «trường tiếp theo bị bỏ quên cũng sẽ không ai thấy», và một mảng rỗng
       round-trip thành công kể cả khi cả trường bị quên ở `saveSettings`. */
    mauPresets: [
      { id: 'mau_test', ten: 'Cưới trong nhà', lutId: null, lutCuong: null, mau: { phoiSang: 8, vungToi: 28 } },
    ],
  });
  const doc = loadSettings();
  check('thứ tự cột tự đặt round-trip nguyên vẹn',
    doc !== null && logSchemaEquals(doc.logSchema, rieng), JSON.stringify(doc?.logSchema.cot));
  check('vị trí (fallbackIndex) dựng lại đúng từ `cot`, không đọc từ blob',
    doc?.logSchema.columns.start.fallbackIndex === 1 && doc?.logSchema.columns.end.fallbackIndex === 2,
    JSON.stringify(doc?.logSchema.columns.start.fallbackIndex));
  check('preset cũng round-trip', doc?.logSchemaPresets.length === 1, `${doc?.logSchemaPresets.length} preset`);
  check('preset MÀU (N9) round-trip nguyên tên và nguyên chín núm',
    doc?.mauPresets.length === 1 && doc.mauPresets[0].ten === 'Cưới trong nhà' &&
      doc.mauPresets[0].mau?.phoiSang === 8 && doc.mauPresets[0].mau?.vungToi === 28,
    JSON.stringify(doc?.mauPresets));

  // Blob ĐỜI CŨ: chỉ có `columns`, chưa có `cot` — phải suy ra được, không được vỡ.
  kho.clear();
  kho.set(KHOA, JSON.stringify({
    cutSettings: {}, autoSnapping: true, trackLinkage: true, timelineZoom: 40,
    logSchema: {
      id: 'cu', name: 'Cũ', headerRow: 'auto', dataStartRow: 'auto', delimiter: 'auto',
      columns: {
        start: { aliases: ['START'], required: true, format: 'timecode', fallbackIndex: 1 },
        end: { aliases: ['END'], required: true, format: 'timecode', fallbackIndex: 2 },
        part: { aliases: [], required: false, format: 'text', fallbackIndex: null },
        product: { aliases: [], required: false, format: 'text', fallbackIndex: null },
        detail: { aliases: [], required: false, format: 'text', fallbackIndex: null },
        fileName: { aliases: [], required: false, format: 'text', fallbackIndex: null },
      },
    },
  }));
  const cu = loadSettings();
  check('blob đời cũ (chưa có `cot`) suy ra được thứ tự cột',
    JSON.stringify(cu?.logSchema.cot.map((c) => c.vai)) === JSON.stringify([null, 'start', 'end']),
    JSON.stringify(cu?.logSchema.cot));
}

/* HM-FC-05 · HÍT NHỊP: khoá chỉ được ghi khi TẮT — blob của máy chưa từng tắt giữ nguyên từng byte
   (không mọc khoá mới), và false phải sống qua round-trip. */
console.log('\n─── HM-FC-05 · hít nhịp: vắng = bật, chỉ ghi khi tắt');
{
  const goc = {
    cutSettings: { ...DEFAULT_RENDER_SETTINGS }, autoSnapping: true, trackLinkage: false, timelineZoom: 40,
    logSchema: DEFAULT_LOG_SCHEMA, logSchemaPresets: [], mauPresets: [],
  };
  kho.clear();
  saveSettings(goc);
  const khongKhoa = kho.get(KHOA) ?? '';
  kho.clear();
  saveSettings({ ...goc, hitNhip: true });
  check('hít nhịp BẬT ⇒ blob trùng từng byte với blob không có trường (không mọc khoá)',
    kho.get(KHOA) === khongKhoa && !khongKhoa.includes('hitNhip'), (kho.get(KHOA) ?? '').slice(0, 200));
  check('blob không có trường ⇒ đọc ra vắng (= bật)', loadSettings()?.hitNhip === undefined, `${loadSettings()?.hitNhip}`);
  kho.clear();
  saveSettings({ ...goc, hitNhip: false });
  check('hít nhịp TẮT sống qua round-trip', loadSettings()?.hitNhip === false, `${loadSettings()?.hitNhip}`);
}

/* THIẾT LẬP DỰ ÁN (`cutSettings` trong `.fastcut.json`) — hố «ghi bằng spread, đọc bằng whitelist» đã
   rơi bốn lần (lần tư: `haStereo`/`giu10bit` lưu, mở lại là TẮT). `Required<RenderSettings>` bắt khoá
   mới phải có mặt ở đây từ lúc typecheck; mỗi khoá một giá trị KHÁC mặc định. Nửa sau: mở B (không khoá)
   ngay sau A (bật) phải ra VẮNG — `applyProjectDocument` từng TRỘN vào store nên B thừa công tắc của A. */
console.log('\n─── Thiết lập DỰ ÁN: lưu → mở lại đủ mọi khoá; mở B sau A không thừa khoá tuỳ chọn của A');
{
  const { useStore } = await import('../../src/cut/store/useStore');
  const { buildProjectDocument, parseProjectDocument } = await import('../../src/cut/services/projectSchema');
  const { applyProjectDocument } = await import('../../src/cut/services/projectFile');
  const du: Required<RenderSettings> = {
    outputDir: '/o', mode: 'precise', container: 'mkv', encoder: 'hevc', quality: 23, concurrency: 2,
    writeManifest: false, overwrite: false, indexPrefix: true, chuanAmLuong: false, mucAmLuong: 'phatsong',
    phuDeKieu: null, khoHinhRa: 1080, fpsRa: 25, bitrateRa: 12, nenKhacTiLe: 'mo', toDuyetAnhBia: true,
    banDoc: 'nenMo', giu10bit: true, haStereo: true,
  };
  const st = useStore.getState();
  st.clearAll();
  st.setCutSettings(du);
  const docA = parseProjectDocument(JSON.stringify(buildProjectDocument(useStore.getState())));
  const lech = (Object.keys(du) as (keyof RenderSettings)[]).filter((k) => docA.cutSettings[k] !== du[k]);
  check('lưu → mở lại: MỌI khoá thiết lập về đúng giá trị đã lưu (haStereo, giu10bit…)', lech.length === 0,
    lech.map((k) => `${k}=${String(docA.cutSettings[k])}`).join(' '));
  await applyProjectDocument(docA);
  check('mở A: store mang haStereo/giu10bit = true', useStore.getState().cutSettings.haStereo === true && useStore.getState().cutSettings.giu10bit === true,
    JSON.stringify(useStore.getState().cutSettings));
  const thoB = JSON.parse(JSON.stringify(buildProjectDocument(useStore.getState())));
  for (const k of ['haStereo', 'giu10bit', 'banDoc', 'nenKhacTiLe', 'toDuyetAnhBia']) delete thoB.cutSettings[k];
  thoB.cutSettings.outputDir = '';
  await applyProjectDocument(parseProjectDocument(JSON.stringify(thoB)));
  const sau = useStore.getState().cutSettings;
  const thua = ['haStereo', 'giu10bit', 'banDoc', 'nenKhacTiLe', 'toDuyetAnhBia'].filter((k) => sau[k as keyof RenderSettings] !== undefined);
  check('mở B (file không mang khoá tuỳ chọn) ngay sau A: khoá VẮNG, không thừa của A', thua.length === 0, thua.join(' '));
  check('đối chứng: B để trống thư mục ⇒ thư mục máy giữ nguyên', sau.outputDir === '/o', sau.outputDir);
}

console.log('');
if (failed > 0) {
  console.log(`✗ Thiết lập máy KHÔNG round-trip: ${failed} phép thử trượt (${passed} đạt).`);
  process.exit(1);
}
console.log(`✓ Thiết lập máy round-trip đủ cả trackLinkage — ${passed} phép thử, kèm blob đời cũ và blob rác.`);
