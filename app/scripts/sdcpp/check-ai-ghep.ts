/**
 * GATE `check:ai:ghep` — TAB AI «THAY VÙNG TÔ» Ở KHỔ GỐC (HM-AI-09). Phần JS; phần engine là
 * `engine/tests/test_ai_ghep.py` (npm script chạy cả hai, JS trước).
 *
 * NĂM PHÉP, mỗi phép một thứ mất-là-mất-hẳn:
 *   G1 IDENTITY đường cũ — `planImageInput` sau khi tách `alignPlan` trùng từng số với bản 22/09 (bản
 *      sao nguyên văn ngay dưới) trên 4 096 bộ (khổ × edge × chế độ × viền); `paramsKhungDay` trùng
 *      khối params viết tay cũ của `App.tsx` ở cả hai nhánh fullFrame.
 *   G2 MỘT BỘ VẼ NÉT, HAI HỆ TOẠ ĐỘ — nét đổi sang hệ HỘP (`strokesInBox`) rồi vẽ bằng ĐÚNG
 *      `imageInputMask` phải trùng mặt nạ vẽ trên khung đầy đủ rồi cắt vùng hộp (cùng tỉ lệ ⇒ cùng lưới
 *      điểm ảnh). Phép phá: quên đổi bán kính ⇒ lệch hàng nghìn điểm.
 *   G3 KHUNG LÀM VIỆC THEO ẢNH ENGINE TRẢ — `planBoxInput` ném khi ảnh khác khổ engine khai hoặc vượt edge.
 *   G4 VÒNG ĐỜI qua cầu thật (`sinhAnh`, Tauri giả): hộp → stage ảnh/mặt nạ → sd-cli → ghép engine. Huỷ ở
 *      MỌI khoảnh (trong lúc dựng hộp, stage 1, stage 2, sd-cli, trong lúc ghép) và engine ghép lỗi ⇒ dọn
 *      đúng file của lượt, sổ nhả; thành công ⇒ trả file ghép của engine, các file trung gian đã dọn.
 *      `snapshot` (một lượt /preview thừa) KHÔNG được gọi ở đường khổ gốc; huỷ trong lúc dựng hộp thì
 *      không dựng canvas nào.
 *   G5 DÂY NỐI TĨNH — hai route có mặt ở cả `api.ts` lẫn `service.py`; panel chỉ gửi `khoGoc` khi
 *      «Thay vùng tô» + «Khổ gốc»; mặc định là khổ làm việc (đường cũ). Mỗi luật tĩnh bị bắn một bản mã
 *      ĐÃ PHÁ và phải bắt được (tự kiểm, cùng lệ `check:ai:vedia`).
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  imageInputMask, paramsKhungDay, planBoxInput, planImageInput, strokesInBox,
  type HopVung, type ImageInputMode,
} from '../../src/lib/sdcpp/imageInput';
import type { LocalMaskStroke } from '../../src/lib/types';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const doc = (p: string) => readFileSync(join(APP, p), 'utf8');
let phep = 0;
const ok = (c: unknown, msg: string) => { phep++; assert(c, msg); };

/* ── G1 · IDENTITY ─────────────────────────────────────────────────────────────────────────── */
/** Bản 22/09 của `planImageInput`, chép NGUYÊN VĂN làm chuẩn so. */
function planCu(width: number, height: number, edge: 512 | 1024, mode: ImageInputMode, expansion = .25) {
  if (!(width > 0 && height > 0 && Number.isFinite(width + height))) throw new Error('Invalid input image size');
  const border = mode === 'expand' ? Math.max(.1, Math.min(.5, expansion)) : 0;
  const scale = Math.min(1, edge / (Math.max(width, height) * (1 + border * 2)));
  const iw = Math.max(1, Math.round(width * scale)), ih = Math.max(1, Math.round(height * scale));
  const aligned = (n: number) => Math.min(edge, Math.max(256, Math.ceil(n / 64) * 64));
  const w = aligned(iw * (1 + border * 2)), h = aligned(ih * (1 + border * 2));
  return { width: w, height: h, x: Math.floor((w - iw) / 2), y: Math.floor((h - ih) / 2), imageWidth: iw, imageHeight: ih };
}
{
  const kho = [1, 7, 24, 255, 256, 257, 511, 512, 513, 640, 1023, 1024, 1025, 3000, 5464, 8192];
  for (const w of kho) for (const h of kho) for (const edge of [512, 1024] as const)
    for (const [mode, ex] of [['restyle', .25], ['masked', .25], ['expand', .1], ['expand', .5], ['expand', .33],
      ['expand', .9], ['expand', 0], ['masked', .5]] as [ImageInputMode, number][])
      ok(JSON.stringify(planImageInput(w, h, edge, mode, ex)) === JSON.stringify(planCu(w, h, edge, mode, ex)),
        `G1 planImageInput lệch bản cũ ở ${w}×${h} edge ${edge} ${mode} ${ex}`);
  /** Khối params viết tay cũ của `App.tsx::captureImageInput` (22/09), nguyên văn. */
  const paramsCu = (src: unknown, fullFrame: boolean) => {
    const params = JSON.parse(JSON.stringify(src));
    if (fullFrame) params.crop = { ...params.crop, rect: [0, 0, 1, 1], angle: 0, quarter_turns: 0,
      flip_h: false, flip_v: false, perspective_v: 0, perspective_h: 0, eye_alignment: false, subject_locate: false };
    return params;
  };
  const mau = [
    { crop: { rect: [.1, .2, .5, .6], angle: 3, quarter_turns: 1, flip_h: true, aspect: '4:5', perspective_v: 5 }, tone: { exposure: .3 } },
    { tone: { exposure: -1 }, local: { strokes: [{ group: 'ai:erase', radius: .02, points: [.1, .2] }] } },
    {},
  ];
  for (const m of mau) for (const ff of [true, false]) {
    ok(JSON.stringify(paramsKhungDay(m, ff)) === JSON.stringify(paramsCu(m, ff)), `G1 paramsKhungDay lệch khối cũ (fullFrame ${ff})`);
  }
  const goc = JSON.stringify(mau[0]); paramsKhungDay(mau[0]);
  ok(JSON.stringify(mau[0]) === goc, 'G1 paramsKhungDay không được sửa params của ảnh');
}

/* ── G2 · MỘT BỘ VẼ, HAI HỆ TOẠ ĐỘ ─────────────────────────────────────────────────────────── */
const net = (points: number[], radius: number, erase = false): LocalMaskStroke =>
  ({ group: 'ai:erase', radius, points, erase, enabled: true });
/* Khung 1600×1200 ở 1024 ⇒ tỉ lệ 0,64; hộp 800×600 ở 512 ⇒ cũng 0,64, gốc hộp (400,300) ⇒ (256,192) nguyên. */
const HOP: HopVung = { frameWidth: 1600, frameHeight: 1200, x: 400, y: 300, w: 800, h: 600, imageWidth: 512, imageHeight: 384 };
const NET = [net([.4, .45, .5, .5, .55, .47], .02), net([.52, .5], .008, true), net([.33, .3], .015)];
function soLech(chuyen: (s: readonly LocalMaskStroke[], h: HopVung) => LocalMaskStroke[]) {
  const full = planImageInput(HOP.frameWidth, HOP.frameHeight, 1024, 'masked');
  const mFull = imageInputMask(full, 'masked', NET);
  const box = planBoxInput(HOP, 512, HOP.imageWidth, HOP.imageHeight);
  const mBox = imageInputMask(box, 'masked', chuyen(NET, HOP));
  let lech = 0, lon = 0, co = 0;
  for (let y = 0; y < box.imageHeight; y++) for (let x = 0; x < box.imageWidth; x++) {
    const a = mBox[(box.y + y) * box.width + box.x + x], b = mFull[(192 + y) * full.width + 256 + x];
    if (a !== b) lech++;
    if (Math.abs(a - b) > 1) lon++;
    if (a) co++;
  }
  return { lech, lon, co };
}
{
  const r = soLech(strokesInBox);
  ok(r.co > 2000, `G2 mặt nạ hộp gần như rỗng (${r.co}) — phép thử rỗng`);
  ok(r.lon === 0 && r.lech <= 4, `G2 mặt nạ hệ hộp lệch mặt nạ khung đầy đủ: ${r.lech} điểm (${r.lon} lệch > 1)`);
  const pha = soLech((s, h) => strokesInBox(s, h).map((x, i) => ({ ...x, radius: s[i].radius })));
  ok(pha.lon > 1000, `G2 TỰ KIỂM TRƯỢT: quên đổi bán kính mà chỉ lệch ${pha.lon} điểm — phép so mù`);
}

/* ── G3 · KHUNG THEO ẢNH ENGINE ────────────────────────────────────────────────────────────── */
{
  const p = planBoxInput(HOP, 512, 512, 384);
  ok(p.width === 512 && p.height === 384 && p.x === 0 && p.y === 0, 'G3 khung 512×384 phải vừa khít');
  const nho = planBoxInput({ ...HOP, imageWidth: 300, imageHeight: 200 }, 1024, 300, 200);
  ok(nho.width === 320 && nho.height === 256 && nho.x === 10 && nho.y === 28, 'G3 ảnh nhỏ phải đệm lên 64/256');
  assert.throws(() => planBoxInput(HOP, 512, 511, 384)); phep++;
  assert.throws(() => planBoxInput({ ...HOP, imageWidth: 1024, imageHeight: 768 }, 512, 1024, 768)); phep++;
}

/* ── G4 · VÒNG ĐỜI ─────────────────────────────────────────────────────────────────────────── */
async function vongDoi() {
  const { sinhAnh, soSinhAnh } = await import('../../src/lib/sdcpp/cuaSinhAnh');
  const g = globalThis as any;
  let active = '', stages = 0, runs = 0, cancelAt = '', ghepLoi = false, snapGoi = 0, ghepGoi = 0, raster = 0;
  let ghepReq: any = null;
  const removed: string[] = [];
  g.Image = class { naturalWidth = HOP.imageWidth; naturalHeight = HOP.imageHeight; async decode() {} };
  g.ImageData = class { constructor(public data: Uint8ClampedArray, public width: number, public height: number) {} };
  g.document = { createElement: () => (raster++, { width: 1, height: 1,
    getContext() { return { drawImage() {}, putImageData() {}, getImageData: (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4).fill(90) }) }; },
    toBlob(cb: (b: Blob) => void) { cb(new Blob([new Uint8Array([1])], { type: 'image/png' })); } }) };
  g.window = { __TAURI_EVENT_PLUGIN_INTERNALS__: { unregisterListener() {} }, __TAURI_INTERNALS__: {
    transformCallback: () => 1, unregisterCallback() {}, convertFileSrc: (p: string) => `asset:${p}`,
    async invoke(cmd: string, args: any) {
      if (cmd === 'plugin:event|listen') return 1;
      if (cmd === 'plugin:event|unlisten') return;
      if (cmd === 'ai_discard_result') { removed.push(args.staged); return true; }
      if (cmd === 'sdcpp_stage_png') { stages++; if (cancelAt === `stage${stages}`) soSinhAnh.huy(active); return `/san/sky-ai-input-${stages}.png`; }
      if (cmd === 'sdcpp_sinh_anh') {
        runs++; assert.equal(args.rong, 512); assert.equal(args.cao, 384); assert.equal(args.buoc, 4);
        assert.equal(args.anhVao, '/san/sky-ai-input-1.png'); assert.equal(args.matNa, '/san/sky-ai-input-2.png');
        if (cancelAt === 'engine') soSinhAnh.huy(active);
        return '/san/sky-ai-sinh.png';
      }
      throw new Error(`Unexpected ${cmd}`);
    } } };
  g.fetch = async () => { throw new Error('đường khổ gốc không được fetch ảnh sinh vào webview'); };
  const khoGoc = {
    async hop(strokes: readonly LocalMaskStroke[], edge: 512 | 1024) {
      assert.equal(edge, 512); assert.equal(strokes.length, NET.length);
      if (cancelAt === 'hop') soSinhAnh.huy(active);
      return { anh: new Blob([new Uint8Array([0])]), hop: HOP };
    },
    async ghep(req: any) {
      ghepGoi++; ghepReq = req;
      if (ghepLoi) throw new Error('engine ghép hỏng');
      if (cancelAt === 'ghep') soSinhAnh.huy(active);
      return '/san/sky-ai-ghep-1.png';
    },
  };
  const don = () => ({ prompt: 'x', imageInput: { mode: 'masked' as const, edge: 512 as const, strength: .75 as const,
    expansion: .25, strokes: NET, khoGoc, snapshot: async () => { snapGoi++; return new Blob([new Uint8Array([0])]); } } });
  const TRUNG = ['/san/sky-ai-input-1.png', '/san/sky-ai-input-2.png', '/san/sky-ai-sinh.png'];
  for (const moc of ['hop', 'stage1', 'stage2', 'engine', 'ghep', 'ghep-loi', 'xong']) {
    active = `ai09-${moc}`; cancelAt = moc; ghepLoi = moc === 'ghep-loi'; stages = runs = ghepGoi = raster = 0; removed.length = 0; ghepReq = null;
    if (moc === 'xong') {
      ok(await sinhAnh(active, don(), () => {}) === '/san/sky-ai-ghep-1.png', 'G4 thành công phải trả file ghép của engine');
      ok(JSON.stringify([...removed].sort()) === JSON.stringify([...TRUNG].sort()), `G4 file trung gian chưa dọn: ${removed}`);
      ok(ghepReq.sinh === '/san/sky-ai-sinh.png' && ghepReq.matNa === '/san/sky-ai-input-2.png', 'G4 ghép phải nhận đúng ảnh sinh + mặt nạ đã stage');
      ok(ghepReq.hop === HOP && ghepReq.plan.width === 512 && ghepReq.plan.imageHeight === 384, 'G4 ghép phải nhận hộp + khung của lượt');
    } else {
      await assert.rejects(sinhAnh(active, don(), () => {}), moc === 'ghep-loi' ? /engine ghép hỏng/ : /da-huy/);
      const mong = moc === 'hop' ? [] : moc === 'stage1' ? TRUNG.slice(0, 1) : moc === 'stage2' ? TRUNG.slice(0, 2)
        : moc === 'ghep' ? [...TRUNG, '/san/sky-ai-ghep-1.png'] : TRUNG;
      ok(JSON.stringify([...removed].sort()) === JSON.stringify([...mong].sort()), `G4 huỷ ở «${moc}» dọn sai: ${removed}`);
      if (['hop', 'stage1', 'stage2'].includes(moc)) ok(runs === 0, `G4 huỷ ở «${moc}» mà sd-cli vẫn chạy`);
      // Huỷ về trong lúc engine dựng khung 45 MP ⇒ không dựng canvas nào (phép phá «bỏ chốt sau hộp» đỏ ở đây).
      if (moc === 'hop') ok(raster === 0, `G4 huỷ ở «hop» mà vẫn raster ${raster} canvas`);
      if (moc !== 'ghep' && moc !== 'ghep-loi') ok(ghepGoi === 0, `G4 huỷ ở «${moc}» mà engine vẫn ghép`);
    }
    ok(soSinhAnh.dangChay() === false, `G4 sổ chưa nhả sau «${moc}»`);
  }
  ok(snapGoi === 0, `G4 đường khổ gốc gọi snapshot ${snapGoi} lần — một lượt /preview thừa`);
}

/* ── G5 · DÂY NỐI TĨNH (+ tự kiểm) ─────────────────────────────────────────────────────────── */
const apiTs = doc('src/lib/api.ts');
const service = readFileSync(join(APP, '..', 'engine', 'server', 'service.py'), 'utf8');
const panel = doc('src/components/panels/AiPanel.tsx');
const editor = doc('src/retouch/RetouchWorkspace.tsx');
const port = doc('src/retouch/aiErasePort.ts');
const luat: Array<[string, (s: { api: string; sv: string; panel: string; app: string; editor: string }) => boolean]> = [
  ['route /ai/hop hai đầu', (s) => /request\('\/ai\/hop'/.test(s.api) && /path == "\/ai\/hop":\s*\n\s*return self\._ai_hop\(\)/.test(s.sv)],
  ['route /ai/ghep hai đầu', (s) => /json<[^>]*>\('\/ai\/ghep'/.test(s.api) && /path == "\/ai\/ghep":\s*\n\s*return self\._ai_ghep\(\)/.test(s.sv)],
  ['panel chỉ gửi khoGoc khi masked + goc', (s) => /khoGoc: mode === 'masked' && ketQua === 'goc' \? port\.captureKhoGoc\?\.\(\) : undefined/.test(s.panel)],
  ['mặc định là khổ làm việc', (s) => /useState<'lam-viec' \| 'goc'>\('lam-viec'\)/.test(s.panel)],
  ['Retouch nối ảnh hiện tại với đường ghép khổ gốc', (s) => s.editor.includes('aiErase={createAiErasePort(photo,') && /captureKhoGoc: \(\) => \{[\s\S]{0,300}?paramsKhungDay\(photo\.params\)[\s\S]{0,200}?aiHopVung[\s\S]{0,100}?aiGhepVung/.test(s.app)],
];
const that = { api: apiTs, sv: service, panel, app: port, editor };
const pha: Array<[number, typeof that]> = [
  [0, { ...that, sv: that.sv.replace('return self._ai_hop()', 'return self._tile()') }],
  [1, { ...that, api: that.api.replace("('/ai/ghep'", "('/ai/ghep2'") }],
  [2, { ...that, panel: that.panel.replace("mode === 'masked' && ketQua === 'goc' ?", "ketQua === 'goc' ?") }],
  [3, { ...that, panel: that.panel.replace("('lam-viec');", "('goc');") }],
  [4, { ...that, app: that.app.replace('paramsKhungDay(photo.params);', 'JSON.parse(JSON.stringify(photo.params));') }],
];
for (const [i, s] of pha) ok(!luat[i][1](s), `G5 TỰ KIỂM TRƯỢT: luật «${luat[i][0]}» không bắt được bản mã đã phá`);
for (const [ten, f] of luat) ok(f(that), `G5 ${ten}`);

vongDoi().then(() => {
  console.log(`✓ check:ai:ghep (JS) — ${phep} phép: G1 identity planImageInput/paramsKhungDay · G2 mặt nạ hệ hộp = hệ khung ·`
    + ' G3 khung theo ảnh engine · G4 vòng đời 7 khoảnh · G5 dây nối + 5 phép phá.');
}).catch((e) => { console.error(e); process.exitCode = 1; });
