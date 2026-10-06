/**
 * GATE CHỮ TRONG HỘP — `npm run check:cut:chuhop` (HM-FC-19 + HM-AI-19).
 *
 * Hộp chữ: `hopRong` (px@720) ⇒ chữ tự xuống dòng giữa các từ; `tuCo` (1–3 dòng) ⇒ cỡ tự co bằng tìm
 * nhị phân cho vừa. Bố trí quyết MỘT lần (`boTriChuCua`, overlayStage.ts) cho khung chọn, khung xem và
 * tấm PNG của file ra. Kiểu studio dựng sẵn + thẻ chữ mẫu có ô `{{…}}` ở `core/presetChu.ts`.
 *
 *   A · LÕI — `ngatDong` (một hàm với phụ đề), `boTriTrongHop` (không cắt giữa từ, không phóng to, vừa
 *       khít trong một nấc, dòng tự gõ được tôn trọng, sàn), bộ kiểm trường.
 *   B · BỐ TRÍ THẬT (node-canvas) — 40 ký tự trong hộp 60 % không tràn; 10 cặp tên dâu–rể có dấu với
 *       kiểu «Tên dâu rể»: một dòng, trong hộp; ĐỐI CHỨNG DƯƠNG tắt tự co ⇒ tên dài xuống dòng, bỏ hộp ⇒
 *       tràn khung; dấu không bị xén (mực không chạm mép PNG).
 *   C · IDENTITY vs the code tree BEFORE this item (tarball in `moc_truoc/`): PNG byte-identical (12 caption × 3
 *       khổ), con dấu, argv, đọc dự án — rồi đối chứng dương: bật hộp thì PNG/dấu ĐỔI.
 *   D · XEM THỬ = XUẤT — hộp khung chọn (stage 1920×1080) vs khổ tấm PNG nung ở 1080.
 *   E · CON DẤU · F · ĐỌC DỰ ÁN · G · TAY NẮM MÉP (hàm thuần) · H · INSPECTOR (DOM thật, tiếng Việt).
 *   I · RENDER THẬT (sidecar) — hộp mực trong khung ra khớp hộp khung chọn.
 *   J · THẺ MẪU CÓ Ô (HM-AI-19) — kiểu dựng sẵn → «lưu làm mẫu» → JSON → «Dùng mẫu» (`core/mauDung.ts`)
 *       với 10 cặp tên: ô nhập sinh theo token, hộp + tự co đi theo lớp qua lưu/mở/lấp, một dòng trong
 *       hộp, tấm PNG = khung chọn ±1 px; đối chứng dương tắt tự co / bỏ hộp; chữ đặc biệt không vào argv.
 *
 * RED ON THE OLD CODE: the tree before this item has no `core/chuHop.ts` ⇒ the gate cannot load. Deliberate breakage:
 * `CHU_HOP_PHA=1` bỏ hộp khỏi tấm PNG (rasteriser vẽ như lớp không hộp) ⇒ khối D, I, J phải đỏ.
 */
import { moMoiTruong, bamTrai } from './dom-that';
import { execFile, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const { win } = moMoiTruong();
const SAN = mkdtempSync(join(tmpdir(), 'sky-chuhop-'));
let soPng = 0;
win.__TAURI_INTERNALS__ = {
  invoke: async (cmd: string, args: { bytes?: number[] }) => {
    if (cmd === 'stage_caption_png') {
      const p = join(SAN, `cap-${(soPng += 1)}.png`);
      writeFileSync(p, Buffer.from(args.bytes ?? []));
      return p;
    }
    throw new Error(`lệnh giả không biết: ${cmd}`);
  },
};

/**
 * The tree BEFORE this item: it has the code of the items merged before it, but no text box. Not the tree right
 * before HM-FC-10 on the item's own branch: that tree lacks other items' code, so comparing bytes with it would
 * also measure other people's changes. Pinning with the new code is blind — it must be a real old tree. A later
 * change to the text path (textRender/addInCoverage/ffmpegArgs) makes block C differ because of THAT change: rerun
 * with `CHU_HOP_GOC=<a tree that has that change but no text box>` and regenerate the tarball (command in
 * `moc_truoc/NGUON.md`).
 *
 * The default old tree is `moc_truoc/moc-chuhop-truoc.tar.gz`: the import closure of the 5 block-C modules (91 files)
 * copied from that tree, pinned by sha256 — it never reads Git history. Missing / broken / sha mismatch / missing
 * file ⇒ block C RED, never skipped.
 */
const GOC = process.env.CHU_HOP_GOC;
const MOC_SHA = '21774126f8e67908289617ea9e62f6f810e50b69960b3844edb85a0a0e3e54f3';
const run = promisify(execFile);
/** Phép phá cố ý: đường xuất «quên» hộp (mô tả caption mất `hopRong`/`tuCo`) ⇒ D, I, J phải đỏ. */
const PHA = process.env.CHU_HOP_PHA === '1';
const boHop = <T,>(ds: T[]): T[] =>
  PHA ? ds.map((t) => { const { hopRong: _h, tuCo: _t, ...con } = t as { hopRong?: unknown; tuCo?: unknown }; return con as T; }) : ds;
let passed = 0;
let failed = 0;
const check = (ten: string, ok: boolean, chiTiet = ''): void => {
  if (ok) { passed += 1; console.log(`  ✓ ${ten}`); }
  else { failed += 1; console.log(`  ✗ ${ten}${chiTiet ? ` — ${chiTiet}` : ''}`); }
};
const HERE = fileURLToPath(new URL('.', import.meta.url));
const APP = join(HERE, '..', '..');
const FFMPEG = join(APP, 'src-tauri', 'binaries', 'ffmpeg-aarch64-apple-darwin');

/** 10 cặp tên có dấu, dài/ngắn — ca đo của HM-AI-19. */
const CAP_TEN: ReadonlyArray<[string, string]> = [
  ['An', 'Bảo'],
  ['Minh Anh', 'Quốc Bảo'],
  ['Nguyễn Thị Phương Thảo', 'Trần Hoàng Minh Khôi'],
  ['Huỳnh Ngọc Diễm Quỳnh', 'Lê Nguyễn Đức Trường'],
  ['Tôn Nữ Thị Ỷ Lan', 'Nguyễn Phước Bửu Chánh'],
  ['Hà', 'Vũ'],
  ['Phạm Thị Ngọc Hường', 'Đặng Quang Huy'],
  ['Trương Thị Mỹ Duyên', 'Võ Trọng Nghĩa'],
  ['Công Tằng Tôn Nữ Khánh Ngọc', 'Âu Dương Kiệt'],
  ['Lý', 'Nguyễn Thượng Hoàng Đăng Khoa'],
];

async function main(): Promise<void> {
  /* node-canvas thay OffscreenCanvas của webview (cùng khuôn verify-co-chu G2): thước đo chữ và
     rasteriser chạy thật. `-apple-system` bỏ khỏi chuỗi font vì Pango không đọc tên ấy. */
  let canvasMod: any = null;
  try { canvasMod = createRequire(join(APP, 'package.json'))('canvas'); } catch { /* không có */ }
  if (canvasMod) {
    const vaFont = (ctx: any) => {
      const moTa = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(ctx), 'font')!;
      Object.defineProperty(ctx, 'font', { configurable: true, get() { return moTa.get!.call(this); }, set(v: string) { moTa.set!.call(this, String(v).replace('-apple-system, ', '')); } });
      return ctx;
    };
    (globalThis as any).OffscreenCanvas = class {
      c: any;
      constructor(w: number, h: number) { this.c = canvasMod.createCanvas(w, h); }
      get width() { return this.c.width; } set width(v: number) { this.c.width = v; }
      get height() { return this.c.height; } set height(v: number) { this.c.height = v; }
      // `drawImage(OffscreenCanvas giả)` (nhánh mặt nạ của rasteriser) ⇒ trao canvas node thật bên trong.
      getContext(t: string) {
        const ctx = vaFont(this.c.getContext(t));
        const ve = ctx.drawImage.bind(ctx);
        ctx.drawImage = (anh: any, ...r: number[]) => ve(anh?.c ?? anh, ...r);
        return ctx;
      }
      async convertToBlob() { return new Blob([this.c.toBuffer('image/png')], { type: 'image/png' }); }
    };
  }

  const React = await import('react');
  const { act } = React;
  const { createRoot } = await import('react-dom/client');
  const hop = await import('../../src/cut/core/chuHop');
  const { ngatDongPhuDe } = await import('../../src/cut/services/phuDeSanKhau');
  const stage = await import('../../src/cut/components/overlayStage');
  const { datLaiThuocChu } = await import('../../src/cut/components/thuocChu');
  const { PRESET_CHU, banVaPresetChu } = await import('../../src/cut/core/presetChu');
  const { renderCaptionPng, rasteriseCaptions, khoAnhPng } = await import('../../src/cut/services/textRender');
  const { resolveClipAddIns } = await import('../../src/cut/services/mediaExportService');
  const { buildCutArgs } = await import('../../src/cut/engine/ffmpegArgs');
  const { addInsDigestOf } = await import('../../src/cut/core/addInCoverage');
  const { buildProjectDocument, parseProjectDocument } = await import('../../src/cut/services/projectSchema');
  const { useStore } = await import('../../src/cut/store/useStore');
  const { OverlayInspector } = await import('../../src/cut/components/OverlayInspector');
  const { DEFAULT_RENDER_SETTINGS } = await import('../../src/cut/core/types');
  const { MAT_NA_MAC_DINH } = await import('../../src/cut/core/matNa');
  const { translate } = await import('../../src/lib/i18n');
  type OverlayItem = import('../../src/cut/types').OverlayItem;
  type VideoSegment = import('../../src/cut/types').VideoSegment;
  datLaiThuocChu();

  const chu = (them: Partial<OverlayItem> = {}): OverlayItem => ({
    id: 'tc', type: 'text', text: 'Xin chào', startTime: 0, duration: 4, positionX: 50, positionY: 50,
    fontSize: 40, color: '#ffffff', opacity: 1, ...them,
  });
  const clip = (them: Partial<VideoSegment> = {}): VideoSegment =>
    ({ id: 'c1', startTime: 0, endTime: 4, timelineStart: 0, tag: 'c1', isRetained: true, overlayIds: [], musicIds: [], ...them } as VideoSegment);
  const thuVien = (ds: OverlayItem[]) => ({ overlays: ds, musicTracks: [], attachedOverlayIds: new Set(ds.map((o) => o.id)) });
  const dich = (k: string) => translate('vi', k);

  console.log('─── A · LÕI (core/chuHop.ts)');
  {
    check('`ngatDongPhuDe` của phụ đề CHÍNH LÀ `ngatDong` (một phép ngắt, không bản chép thứ hai)', ngatDongPhuDe === hop.ngatDong);
    const len = (x: string) => x.length;
    check('ngắt tham lam: «aa bb cc dd» bề 5 ⇒ aa bb | cc dd; từ dài hơn hộp đứng riêng, không cắt',
      hop.ngatDong(['aa bb cc dd'], 5, len).join('|') === 'aa bb|cc dd' &&
      hop.ngatDong(['x motchudaihoncakhung y'], 5, len).join('|') === 'x|motchudaihoncakhung|y');
    // Thước giả: mỗi ký tự rộng 0,5 em.
    const thuoc = (s: string, co: number) => s.length * co * 0.5;
    const ngan = hop.boTriTrongHop(['Minh Anh'], 40, 400, 1, 12, thuoc);
    check('chữ vừa sẵn ⇒ GIỮ cỡ gốc (không phóng to, không vòng tìm)', ngan.co === 40 && ngan.dong.length === 1 && !ngan.tran);
    let soLanDo = 0;
    const demThuoc = (s: string, co: number) => { soLanDo += 1; return thuoc(s, co); };
    const dai = hop.boTriTrongHop(['Nguyen Thi Phuong Thao & Tran Hoang Minh Khoi'], 40, 400, 1, 12, demThuoc);
    const vuaKhit = (co: number) => hop.boTriTrongHop(['Nguyen Thi Phuong Thao & Tran Hoang Minh Khoi'], co, 400, 1, co, thuoc);
    check(`tự co 1 dòng: ${dai.co.toFixed(3)} px@720, một dòng, rộng ${thuoc(dai.dong[0], dai.co).toFixed(1)} ≤ 400`,
      dai.dong.length === 1 && thuoc(dai.dong[0], dai.co) <= 400 && !dai.tran);
    // Thước CỐ ĐỊNH 0,5 px@720 (điều kiện dừng của đặc tả), không đọc `TU_CO_NAC` — nới hằng ấy thì phép này đỏ.
    check(`vừa KHÍT: cỡ + 0,5 px@720 đã tràn (tìm nhị phân dừng ≤ 0,5 px; nấc hiện hành ${hop.TU_CO_NAC})`,
      vuaKhit(dai.co + 0.5).tran && !vuaKhit(dai.co).tran && hop.TU_CO_NAC <= 0.5);
    console.log(`    (đo) tìm nhị phân 40 → 12 px@720: ${soLanDo} lần đo chữ`);
    const hai = hop.boTriTrongHop(['Nguyen Thi Phuong Thao & Tran Hoang Minh Khoi'], 40, 400, 2, 12, thuoc);
    check(`tự co 2 dòng ⇒ cỡ lớn hơn 1 dòng (${hai.co.toFixed(2)} > ${dai.co.toFixed(2)}), ≤ 2 dòng`, hai.co > dai.co && hai.dong.length <= 2);
    const tuGo = hop.boTriTrongHop(['Minh Anh', '&', 'Quoc Bao'], 40, 400, 1, 12, thuoc);
    check('dòng tự gõ được tôn trọng: 3 dòng Enter + «vừa 1 dòng» ⇒ không co (mỗi dòng đã một dòng)', tuGo.co === 40 && tuGo.dong.length === 3 && !tuGo.tran);
    const quaSan = hop.boTriTrongHop(['Mottuthatladaivaokhongthengatduoc'], 40, 100, 1, 12, thuoc);
    check('co tới sàn vẫn không vừa ⇒ dừng ở SÀN và báo tràn (không co xuống 0)', quaSan.co === 12 && quaSan.tran);
    const khongCo = hop.boTriTrongHop(['Nguyen Thi Phuong Thao & Tran Hoang Minh Khoi'], 40, 400, null, 12, thuoc);
    check('không tự co ⇒ giữ cỡ, xuống nhiều dòng, mỗi dòng ≤ hộp', khongCo.co === 40 && khongCo.dong.length > 1 && khongCo.dong.every((d) => thuoc(d, 40) <= 400));
    check('bộ kiểm trường: hộp vắng/NaN/0/âm/chuỗi ⇒ null; 99 999 ⇒ trần; tự co chỉ nhận 1·2·3',
      [undefined, NaN, 0, -5, '300'].every((v) => hop.hopRongCua(v) === null) && hop.hopRongCua(99999) === hop.HOP_RONG_MAX &&
      hop.hopRongCua(3) === hop.HOP_RONG_MIN && hop.tuCoCua(2) === 2 && [0, 4, '1', 1.5].every((v) => hop.tuCoCua(v) === null));
  }

  if (!canvasMod) {
    console.log('⊘ BỎ QUA MỘT PHẦN — khối B–I: không có node-canvas');
    return;
  }

  console.log('\n─── B · BỐ TRÍ THẬT (node-canvas)');
  const beRongDong = (s: string, co: number, family: 'sans' | 'serif' | 'script' = 'sans') => {
    const ctx = new (globalThis as any).OffscreenCanvas(1, 1).getContext('2d');
    ctx.font = stage.captionFontCss(co, family);
    return ctx.measureText(s).width as number;
  };
  {
    const bonMuoi = 'Chúc mừng hạnh phúc Minh Anh và Quốc Bảo'; // 40 ký tự
    const hop60 = Math.round(0.6 * 1280);
    const khong = stage.boTriChuCua({ hopRong: hop60 }, bonMuoi, 72)!;
    const co1 = stage.boTriChuCua({ hopRong: hop60, tuCo: 1 }, bonMuoi, 72)!;
    const rongMot = beRongDong(bonMuoi, 72);
    check(`40 ký tự, cỡ 72: KHÔNG hộp rộng ${rongMot.toFixed(0)} px@720 > hộp 60 % (${hop60}) — ca đo có nghĩa`, bonMuoi.length === 40 && rongMot > hop60);
    check(`…hộp 60 % ⇒ ${khong.dong.length} dòng, dòng rộng nhất ${Math.max(...khong.dong.map((d) => beRongDong(d, 72))).toFixed(0)} ≤ ${hop60}`,
      khong.dong.length >= 2 && khong.dong.every((d) => beRongDong(d, 72) <= hop60));
    check(`…hộp 60 % + vừa 1 dòng ⇒ cỡ ${co1.co.toFixed(2)}, một dòng rộng ${beRongDong(co1.dong[0], co1.co).toFixed(1)} ≤ ${hop60}`,
      co1.dong.length === 1 && beRongDong(co1.dong[0], co1.co) <= hop60 && co1.co < 72);

    const kieu = PRESET_CHU.find((p) => p.id === 'tenDauRe')!;
    const va = banVaPresetChu({ text: '' }, kieu, 16 / 9, dich);
    check(`kiểu «Tên dâu rể» điền chữ mẫu có ô bằng tiếng Việt: «${va.text}»`, va.text === '{{Tên cô dâu}} & {{Tên chú rể}}');
    const hopKieu = va.hopRong!;
    let dongMot = 0, trongHop = 0, xuongDong = 0, tranKhung = 0;
    const vet: string[] = [];
    for (const [a, b] of CAP_TEN) {
      const ten = va.text!.replace('{{Tên cô dâu}}', a).replace('{{Tên chú rể}}', b);
      const bt = stage.boTriChuCua({ ...va }, ten, kieu.fontSize)!;
      if (bt.dong.length === 1) dongMot += 1;
      if (Math.max(...bt.dong.map((d) => beRongDong(d, bt.co, 'script'))) <= hopKieu + 1e-6) trongHop += 1;
      const tat = stage.boTriChuCua({ hopRong: hopKieu, fontFamily: 'script' }, ten, kieu.fontSize)!;
      if (tat.dong.length > 1) xuongDong += 1;
      if (beRongDong(ten, kieu.fontSize, 'script') > 1280) tranKhung += 1;
      vet.push(`${ten.length}kt→${bt.co.toFixed(1)}`);
    }
    console.log(`    (đo) 10 cặp tên, hộp ${hopKieu} px@720, cỡ gốc ${kieu.fontSize}: ${vet.join(' · ')}`);
    check(`10 cặp tên dâu–rể, tự co 1 dòng: ${dongMot}/10 một dòng, ${trongHop}/10 trong hộp`, dongMot === 10 && trongHop === 10);
    check(`ĐỐI CHỨNG DƯƠNG — tắt tự co: ${xuongDong}/10 cặp xuống dòng (vỡ thiết kế một dòng)`, xuongDong >= 4);
    check(`ĐỐI CHỨNG DƯƠNG — bỏ hộp (hành vi cũ): ${tranKhung}/10 cặp rộng hơn cả khung 1280`, tranKhung >= 3);

    // DẤU KHÔNG BỊ XÉN: mực không chạm mép tấm PNG (dấu chồng Ỷ, Ễ, Ợ nằm trọn trong ảnh).
    let sach = 0;
    const mepXau: string[] = [];
    for (const [a, b] of CAP_TEN) {
      const ten = va.text!.replace('{{Tên cô dâu}}', a).replace('{{Tên chú rể}}', b);
      const png = await renderCaptionPng({ text: ten, fontSize: kieu.fontSize, color: '#ffffff', opacity: 1, scale: 1.5, pill: false, fontFamily: 'script', shadow: true, hopRong: hopKieu, tuCo: 1 });
      const img = await canvasMod.loadImage(Buffer.from(png));
      const c = canvasMod.createCanvas(img.width, img.height);
      const cx = c.getContext('2d');
      cx.drawImage(img, 0, 0);
      const d = cx.getImageData(0, 0, img.width, img.height).data;
      const hangCo = (y: number) => { for (let x = 0; x < img.width; x++) if (d[(y * img.width + x) * 4 + 3] > 8) return true; return false; };
      const cotCo = (x: number) => { for (let y = 0; y < img.height; y++) if (d[(y * img.width + x) * 4 + 3] > 8) return true; return false; };
      if (!hangCo(0) && !hangCo(img.height - 1) && !cotCo(0) && !cotCo(img.width - 1)) sach += 1;
      else mepXau.push(ten);
    }
    check(`dấu không bị xén: ${sach}/10 tấm PNG (1080p) có mực cách cả bốn mép`, sach === 10, mepXau.join(' | '));
  }

  const nguonC = GOC ?? 'moc_truoc/moc-chuhop-truoc.tar.gz';
  console.log(`\n─── C · IDENTITY so với cây mã trước mục (${nguonC})`);
  const CAPTION_CU: Array<Record<string, unknown>> = [
    { text: 'Xin chào', fontSize: 40, color: '#ffffff', opacity: 1 },
    { text: 'Cô dâu\nChú rể', fontSize: 48, color: '#fde047', opacity: 1 },
    { text: 'Nguyễn Thị Phương Thảo', fontSize: 56, color: '#ffffff', opacity: 1, pill: false, strokeWidth: 3, strokeColor: '#ffffff', shadow: true },
    { text: 'Dòng một dài hơn\nhai', fontSize: 36, color: '#111111', opacity: 1, align: 'left', pillColor: '#ffffff', pillOpacity: 0.9 },
    { text: 'Ngắn\nDòng hai dài hơn nhiều', fontSize: 36, color: '#ffffff', opacity: 1, align: 'right', fontFamily: 'serif' },
    { text: 'Minh Anh & Quốc Bảo', fontSize: 64, color: '#ffffff', opacity: 1, fontFamily: 'script', pill: false, shadow: true },
    { text: 'Nghiêng', fontSize: 40, color: '#ffffff', opacity: 1, rotationDeg: 30 },
    { text: 'Pill đỏ', fontSize: 40, color: '#ffffff', opacity: 1, pillColor: '#be123c', pillOpacity: 0.5 },
    { text: 'Tít rất rất lớn ở khổ 4K', fontSize: 200, color: '#ffffff', opacity: 1 },
    { text: 'Có mặt nạ', fontSize: 40, color: '#ffffff', opacity: 1, matNa: MAT_NA_MAC_DINH },
    { text: 'Ỷ Lan · Ễnh · Ợ', fontSize: 44, color: '#ffffff', opacity: 1, pill: false, strokeWidth: 2 },
    { text: 'Mờ nửa', fontSize: 40, color: '#ffffff', opacity: 0.5 },
  ];
  let cu: Record<string, any> | null = null;
  try {
    const goc = join(SAN, 'cu');
    mkdirSync(goc, { recursive: true });
    if (GOC) {
      execFileSync('/bin/sh', ['-c', `git -C "${APP}" archive ${GOC} src | tar -x -C "${goc}"`]);
    } else {
      const moc = join(HERE, 'moc_truoc', 'moc-chuhop-truoc.tar.gz');
      const sha = createHash('sha256').update(readFileSync(moc)).digest('hex');
      if (sha !== MOC_SHA) throw new Error(`${moc} lệch sha256 ghi ở moc_truoc/NGUON.md (${sha})`);
      execFileSync('tar', ['-xzf', moc, '-C', goc]);
    }
    symlinkSync(join(APP, 'node_modules'), join(goc, 'node_modules'));
    writeFileSync(join(goc, 'package.json'), readFileSync(join(APP, 'package.json')));
    writeFileSync(join(goc, 'tsconfig.json'), readFileSync(join(APP, 'tsconfig.json')));
    cu = {
      textRender: await import(join(goc, 'src/cut/services/textRender.ts')),
      export: await import(join(goc, 'src/cut/services/mediaExportService.ts')),
      args: await import(join(goc, 'src/cut/engine/ffmpegArgs.ts')),
      dau: await import(join(goc, 'src/cut/core/addInCoverage.ts')),
      schema: await import(join(goc, 'src/cut/services/projectSchema.ts')),
    };
  } catch (e) {
    check(`khối C dựng được cây mã cũ (${nguonC})`, false, (e as Error).message);
  }
  if (cu) {
    let trung = 0, tong = 0;
    const lech: string[] = [];
    for (const [i, c] of CAPTION_CU.entries()) {
      for (const scale of [1, 1.5, 3]) {
        tong += 1;
        const moi = Buffer.from(await renderCaptionPng({ ...c, scale } as never));
        const cuBytes = Buffer.from(await cu.textRender.renderCaptionPng({ ...c, scale }));
        if (moi.equals(cuBytes)) trung += 1; else lech.push(`#${i}@${scale}`);
      }
    }
    check(`PNG caption KHÔNG hộp trùng TỪNG BYTE mã cũ: ${trung}/${tong} (12 caption × khổ 720 · 1080 · 2160)`, trung === tong, lech.join(' '));

    const dsOv: OverlayItem[] = CAPTION_CU.map((c, i) => ({ ...chu({ id: `o${i}`, startTime: i * 0.3 }), ...(c as Partial<OverlayItem>) }));
    const seg = clip({ overlayIds: dsOv.map((o) => o.id) });
    const gan = { overlays: new Set(dsOv.map((o) => o.id)), music: new Set<string>() };
    const dauMoi = addInsDigestOf(seg, gan, dsOv, []);
    const dauCu = cu.dau.addInsDigestOf(seg, gan, dsOv, []);
    // Khác biệt CỐ Ý duy nhất so với mã cũ: chữ họ «script» mang dấu `script@fn` (font Dancing Script đi kèm, 26/09) —
    // bỏ đúng dấu ấy rồi mới so, và buộc dấu ấy CÓ trên lớp script (caption «Minh Anh & Quốc Bảo»).
    const dauMoiTho = JSON.stringify(dauMoi);
    check('con dấu 12 lớp chữ không hộp trùng mã cũ (trừ dấu script@fn cố ý)', dauMoiTho.replaceAll('script@fn', 'script') === JSON.stringify(dauCu));
    check('lớp chữ họ script mang dấu script@fn (font đi kèm)', dauMoiTho.includes('script@fn'));
    const moTaMoi = resolveClipAddIns(seg, thuVien(dsOv) as never).addIns?.text ?? [];
    const moTaCu = cu.export.resolveClipAddIns(seg, thuVien(dsOv)).addIns?.text ?? [];
    check('TextAddIn (mô tả caption) trùng mã cũ — không mọc khoá `hopRong`/`tuCo`',
      JSON.stringify(moTaMoi) === JSON.stringify(moTaCu) && moTaMoi.every((t: object) => !('hopRong' in t) && !('tuCo' in t)));
    const settings = { ...DEFAULT_RENDER_SETTINGS, outputDir: '/tmp/chuhop', mode: 'precise' as const, encoder: 'h264' as const, quality: 26 };
    const vao = { inputPath: '/tmp/in.mp4', outputPath: '/tmp/o.mp4', start: 0, end: 4, mode: 'precise', settings, probe: { video: { width: 1920, height: 1080 } }, addIns: { text: moTaMoi.map((t, i) => ({ ...t, pngPath: `/tmp/c${i}.png` })) } };
    check('argv clip mang 12 caption trùng từng byte mã cũ', JSON.stringify(buildCutArgs(vao as never)) === JSON.stringify(cu.args.buildCutArgs(vao)));
    useStore.getState().clearAll();
    for (const o of dsOv) useStore.getState().addOverlay(o);
    const vanBan = JSON.stringify(buildProjectDocument(useStore.getState()));
    check('đọc dự án (12 lớp chữ) trùng mã cũ', JSON.stringify(parseProjectDocument(vanBan)) === JSON.stringify(cu.schema.parseProjectDocument(vanBan)));

    // ĐỐI CHỨNG DƯƠNG: phép so ở trên BẮT ĐƯỢC khác biệt — bật hộp thì PNG và dấu đổi.
    const coHop = Buffer.from(await renderCaptionPng({ ...CAPTION_CU[2], scale: 1.5, hopRong: 300 } as never));
    const khongHop = Buffer.from(await cu.textRender.renderCaptionPng({ ...CAPTION_CU[2], scale: 1.5 }));
    check('ĐỐI CHỨNG DƯƠNG: cùng caption + hộp 300 ⇒ PNG KHÁC mã cũ (phép so byte không mù)', !coHop.equals(khongHop));
    const dsHop = dsOv.map((o, i) => (i === 2 ? { ...o, hopRong: 300 } : o));
    check('ĐỐI CHỨNG DƯƠNG: một lớp có hộp ⇒ con dấu KHÁC mã cũ', JSON.stringify(addInsDigestOf(seg, gan, dsHop, [])) !== JSON.stringify(dauCu));
  }

  console.log('\n─── D · XEM THỬ = XUẤT (khung chọn 1920×1080 vs tấm PNG nung ở 1080)');
  {
    const khung = { x: 0, y: 0, width: 1920, height: 1080 };
    const ca: Array<[string, Partial<OverlayItem>]> = [
      ['hộp 3 dòng, không co', { text: 'Chúc mừng hạnh phúc Minh Anh và Quốc Bảo trăm năm', fontSize: 48, hopRong: 420 }],
      ['hộp + tự co 1 dòng', { text: 'Nguyễn Thị Phương Thảo & Trần Hoàng Minh Khôi', fontSize: 64, hopRong: 700, tuCo: 1, fontFamily: 'script', pill: false, shadow: true }],
      ['lower third canh trái, pill', { text: 'Huỳnh Ngọc Diễm Quỳnh', fontSize: 34, hopRong: 640, tuCo: 1, align: 'left', pillOpacity: 0.6 }],
      ['hộp rộng hơn chữ + viền', { text: 'Hà & Vũ', fontSize: 40, hopRong: 600, strokeWidth: 3, pill: false }],
      ['từ dài hơn hộp (tràn có báo)', { text: 'Siêuđạitừkhôngngắtđượcgì ở đây', fontSize: 40, hopRong: 120 }],
    ];
    let lechMax = 0;
    const vet: string[] = [];
    for (const [ten, them] of ca) {
      const ov = chu(them);
      const b = stage.overlayBox(ov, khung, (fs) => stage.estimateTextWidth(ov.text!, fs), null)!;
      const moTa = boHop(resolveClipAddIns(clip({ overlayIds: [ov.id] }), thuVien([ov]) as never).addIns?.text ?? []);
      const { captions } = await rasteriseCaptions(moTa, 1080);
      const kho = captions[0] ? khoAnhPng(new Uint8Array(readFileSync(captions[0].pngPath))) : null;
      const dw = kho ? kho.w - b.w : Infinity;
      const dh = kho ? kho.h - b.h : Infinity;
      lechMax = Math.max(lechMax, Math.abs(dw), Math.abs(dh));
      vet.push(`${ten}: khung ${b.w.toFixed(1)}×${b.h.toFixed(1)} · PNG ${kho?.w}×${kho?.h}`);
    }
    for (const v of vet) console.log(`    (đo) ${v}`);
    // Đặc tả: bề cao khối chữ xem thử vs xuất ±1 px. Lệch còn lại là đệm PNG làm tròn px nguyên (cùng như chữ không hộp).
    check(`5 ca: khổ PNG = hộp khung chọn ±1 px (lệch lớn nhất ${lechMax.toFixed(2)} px)`, lechMax <= 1);
    const ov = chu({ text: 'Chúc mừng hạnh phúc Minh Anh và Quốc Bảo trăm năm', fontSize: 48, hopRong: 420 });
    const bt = stage.boTriChuStage(ov)!;
    const b = stage.overlayBox(ov, khung, () => 0, null)!;
    const kyVong = stage.captionBlockHeight(48 * 1.5, bt.dong.length) + 2 * stage.captionPad(48 * 1.5).padY;
    check(`hộp khung chọn cao đúng ${bt.dong.length} dòng của bố trí chung (${b.h.toFixed(2)} = ${kyVong.toFixed(2)})`, Math.abs(b.h - kyVong) < 1e-6);
  }

  console.log('\n─── E · CON DẤU');
  {
    const gan = { overlays: new Set(['tc']), music: new Set<string>() };
    const seg = clip({ overlayIds: ['tc'] });
    const dau = (o: OverlayItem) => addInsDigestOf(seg, gan, [o], []).overlays;
    const a = dau(chu({ hopRong: 600 }));
    check('lớp có hộp ⇒ ô nhãn `hop=600:0`', a.includes('"hop=600:0"'), a);
    check('đổi bề rộng hộp ⇒ con dấu ĐỔI', dau(chu({ hopRong: 601 })) !== a);
    check('bật tự co ⇒ con dấu ĐỔI (`hop=600:2`)', dau(chu({ hopRong: 600, tuCo: 2 })).includes('"hop=600:2"'));
    check('tự co mà KHÔNG hộp ⇒ không ô nào (vô nghĩa, không nung)', !dau(chu({ tuCo: 2 })).includes('hop='));
    check('ảnh mang `hopRong` lạc ⇒ không ô nào', !dau({ ...chu(), type: 'image', text: 'l.png', sourcePath: '/tmp/l.png', hopRong: 300 } as OverlayItem).includes('hop='));
    const f = JSON.parse(dau(chu({ hopRong: 600, duongCong: { x: [{ tSec: 0, giaTri: 10 }, { tSec: 4, giaTri: 90 }] } })) || '[]') as unknown[];
    check('ô `hop=` đứng TRƯỚC ô đường cong (ô đường cong vẫn là ô cuối)', f.indexOf('hop=600:0') >= 0 && f.indexOf('hop=600:0') < f.length - 1);
  }

  console.log('\n─── F · ĐỌC DỰ ÁN');
  {
    useStore.getState().clearAll();
    useStore.getState().addOverlay(chu({ id: 'f1', hopRong: 640, tuCo: 1 }));
    useStore.getState().addOverlay(chu({ id: 'f2' }));
    const doc = JSON.parse(JSON.stringify(buildProjectDocument(useStore.getState())));
    const mo = parseProjectDocument(JSON.stringify(doc));
    const f1 = mo.overlays.find((o) => o.id === 'f1');
    const f2 = mo.overlays.find((o) => o.id === 'f2');
    check('lưu → mở: hộp 640 + tự co 1 giữ nguyên; lớp không hộp không mọc khoá', f1?.hopRong === 640 && f1?.tuCo === 1 && !!f2 && !('hopRong' in f2) && !('tuCo' in f2));
    const rac = (h: unknown, t: unknown) => {
      const d2 = JSON.parse(JSON.stringify(doc));
      const o = d2.overlays.find((x: { id: string }) => x.id === 'f1');
      o.hopRong = h; o.tuCo = t;
      return parseProjectDocument(JSON.stringify(d2)).overlays.find((x) => x.id === 'f1')!;
    };
    const r1 = rac(99999, 5);
    const r2 = rac('rộng', 2);
    check('file sửa tay: hộp 99 999 ⇒ trần; tự co 5 ⇒ bỏ; hộp rác ⇒ bỏ CẢ tự co', r1.hopRong === hop.HOP_RONG_MAX && r1.tuCo === undefined && r2.hopRong === undefined && r2.tuCo === undefined);
  }

  console.log('\n─── G · TAY NẮM MÉP (keoBeRongHop)');
  {
    const khung = { x: 0, y: 0, width: 1280, height: 720 };
    const box = { x: 400, y: 300, w: 300, h: 60 };
    const e = stage.keoBeRongHop(box, khung, 'e', { x: 800, y: 330 }, { padXStage: 20 })!;
    check(`kéo mép PHẢI ra 100 px ⇒ hộp = 400 − 2·20 = 360 px@720, mép TRÁI đứng yên (tâm ${e.positionX?.toFixed(3)} %)`,
      e.hopRong === 360 && Math.abs((e.positionX! / 100) * 1280 - (400 + 200)) < 1e-6);
    const w = stage.keoBeRongHop(box, khung, 'w', { x: 500, y: 330 }, { padXStage: 20 })!;
    check('kéo mép TRÁI vào 100 px ⇒ hộp 160, mép PHẢI đứng yên', w.hopRong === 160 && Math.abs((w.positionX! / 100) * 1280 - (700 - 100)) < 1e-6);
    const s = stage.keoBeRongHop(box, khung, 'e', { x: 750, y: 330 }, { padXStage: 20, anchorCentre: true })!;
    check('giữ Shift ⇒ neo tâm: hộp 2·200 − 40 = 360, KHÔNG đổi vị trí', s.hopRong === 360 && s.positionX === undefined);
    const hep = stage.keoBeRongHop(box, khung, 'e', { x: 380, y: 330 }, { padXStage: 20 })!;
    check('kéo qua mép đối diện ⇒ kẹp về sàn hộp, không âm', hep.hopRong === hop.HOP_RONG_MIN);
    const k = stage.keoBeRongHop(box, { ...khung, height: 1440, width: 2560 }, 'e', { x: 800, y: 330 }, { padXStage: 20, heSoCo: 0.5 })!;
    check('khung 1440 dòng + cỡ động ½ ⇒ px stage đổi về px@720 đúng hai phép chia', k.hopRong === Math.round((400 / 0.5 - 40) / 2));
  }

  console.log('\n─── H · INSPECTOR (DOM thật, tiếng Việt)');
  {
    win.Element.prototype.scrollIntoView = function () {};
    const s = useStore.getState();
    s.clearAll();
    s.addOverlay(chu({ id: 'h1', text: 'Minh Anh & Quốc Bảo', duration: 10 }));
    s.addOverlay(chu({ id: 'h2', text: '', duration: 10 }));
    const host = win.document.createElement('div');
    win.document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () => { useStore.getState().setSelectedOverlayId('h1'); });
    await act(async () => { root.render(React.createElement(React.StrictMode, null, React.createElement(OverlayInspector))); });
    const ovOf = (id: string) => useStore.getState().overlays.find((o) => o.id === id)!;
    const nhom = host.querySelector('[data-overlay-nhom="hopchu"]');
    check(`nhóm «Hộp chữ» có mặt, tiếng Việt: «${nhom?.textContent?.slice(0, 60)}…»`, !!nhom && /Hộp chữ/.test(nhom.textContent ?? '') && /Kiểu có sẵn/.test(nhom.textContent ?? ''));
    check('chưa bật ⇒ không thanh bề rộng, không ô tự co', !host.querySelector('[data-hopchu-rong]') && !host.querySelector('[data-hopchu-tuco]'));
    const nut = host.querySelector('[data-hopchu-bat]') as HTMLElement;
    await act(async () => { bamTrai(win, nut); });
    const rongBat = ovOf('h1').hopRong ?? 0;
    const rongChu = beRongDong('Minh Anh & Quốc Bảo', 40);
    check(`bật ⇒ hộp = dòng dài nhất lúc ấy (${rongBat} ≈ ${rongChu.toFixed(1)}) ⇒ không nhảy hình`, rongBat >= rongChu && rongBat - rongChu < 1);
    check('bật ⇒ hiện thanh «Bề rộng hộp» + ô «Tự co cho vừa»', !!host.querySelector('input[type="range"][data-hopchu-rong]') && /Tự co cho vừa/.test(host.textContent ?? ''));
    const nut2 = [...host.querySelectorAll('[data-hopchu-tuco] button')].find((b) => b.textContent === '2 dòng') as HTMLElement | undefined;
    await act(async () => { if (nut2) bamTrai(win, nut2); });
    check('bấm «2 dòng» ⇒ tuCo = 2', ovOf('h1').tuCo === 2, String(ovOf('h1').tuCo));
    await act(async () => { bamTrai(win, host.querySelector('[data-hopchu-bat]') as HTMLElement); });
    check('tắt ⇒ gỡ CẢ hộp lẫn tự co (lớp về đúng hành vi cũ)', ovOf('h1').hopRong === undefined && ovOf('h1').tuCo === undefined);

    await act(async () => { useStore.getState().setSelectedOverlayId('h2'); });
    const chon = host.querySelector('select[data-hopchu-kieu]') as HTMLSelectElement;
    const tuyChon = [...chon.querySelectorAll('option')].map((o) => o.textContent);
    check(`ô «Kiểu có sẵn» liệt kê 5 kiểu tiếng Việt: ${tuyChon.slice(1).join(' · ')}`, JSON.stringify(tuyChon.slice(1)) === JSON.stringify(['Tiêu đề', 'Dải tên cuối khung', 'Tên dâu rể', 'Ngày cưới', 'Địa điểm']));
    const setter = Object.getOwnPropertyDescriptor(win.HTMLSelectElement.prototype, 'value')!.set!;
    await act(async () => { setter.call(chon, 'tenDauRe'); chon.dispatchEvent(new win.Event('change', { bubbles: true })); });
    const h2 = ovOf('h2');
    check(`chọn «Tên dâu rể» trên lớp rỗng ⇒ chữ mẫu có ô + script 64 + hộp + vừa 1 dòng: «${h2.text}»`,
      h2.text === '{{Tên cô dâu}} & {{Tên chú rể}}' && h2.fontFamily === 'script' && h2.fontSize === 64 && (h2.hopRong ?? 0) > 0 && h2.tuCo === 1);
    check('ô kiểu tự về «Chọn kiểu…» (kiểu là một cú bấm, không phải trạng thái)', (host.querySelector('select[data-hopchu-kieu]') as HTMLSelectElement).value === '');
    await act(async () => { useStore.getState().updateOverlay('h2', { text: 'Tên đã gõ' }); });
    const chon2 = host.querySelector('select[data-hopchu-kieu]') as HTMLSelectElement;
    await act(async () => { setter.call(chon2, 'ngayCuoi'); chon2.dispatchEvent(new win.Event('change', { bubbles: true })); });
    check('áp kiểu lên lớp ĐÃ có chữ ⇒ giữ chữ người dựng, đổi kiểu', ovOf('h2').text === 'Tên đã gõ' && ovOf('h2').fontFamily === 'serif');
    await act(async () => { root.unmount(); });
    host.remove();
  }

  console.log('\n─── J · THẺ CHỮ MẪU CÓ Ô (HM-AI-19): kiểu dựng sẵn → lưu làm mẫu → «Dùng mẫu» với 10 cặp tên');
  {
    const { cacOChu, danhDauMau, lapMau, lyDoChan } = await import('../../src/cut/core/mauDung');
    const lopKieu = (id: string, kieuId: string): OverlayItem => {
      const p = PRESET_CHU.find((x) => x.id === kieuId)!;
      return { ...chu({ id, text: '', duration: 5 }), ...banVaPresetChu({ text: '' }, p, 16 / 9, dich) } as OverlayItem;
    };
    useStore.getState().clearAll();
    for (const o of [lopKieu('j-ten', 'tenDauRe'), lopKieu('j-ngay', 'ngayCuoi'), lopKieu('j-noi', 'diaDiem')]) useStore.getState().addOverlay(o);
    // Mẫu là MỘT file dự án bình thường (không trường thứ ba nào): đi một vòng JSON như thư viện mẫu lưu nó.
    const mau = parseProjectDocument(JSON.stringify(danhDauMau(buildProjectDocument(useStore.getState()), [])));
    const cacO = cacOChu(mau);
    check(`ô nhập sinh theo TOKEN của chữ mẫu: ${cacO.join(' · ')}`, JSON.stringify(cacO) === JSON.stringify(['Tên cô dâu', 'Tên chú rể', 'Ngày cưới', 'Địa điểm']));
    check('ô chữ còn trống ⇒ «Dùng mẫu» bị chặn (máy không tự chọn giá trị)', lyDoChan(mau, { o: {}, chu: {} }).filter((l) => l.loai === 'thieuChu').length === 4);
    const tenMau = mau.overlays.find((o) => o.id === 'j-ten')!;
    check(`hộp + tự co đi theo lớp qua lưu làm mẫu (hộp ${tenMau.hopRong}, vừa ${tenMau.tuCo} dòng)`, (tenMau.hopRong ?? 0) > 0 && tenMau.tuCo === 1);

    const khung = { x: 0, y: 0, width: 1920, height: 1080 };
    const NGAY = 'Chủ nhật, ngày 12 tháng 10 năm 2026';
    const NOI = 'Trung tâm Hội nghị Tiệc cưới Phú Nhuận Palace';
    let motDong = 0, trongHop = 0, khopPng = 0, xuongDong = 0, tranKhung = 0, lechMax = 0;
    for (const [a, b] of CAP_TEN) {
      const doc = lapMau(mau, { o: {}, chu: { 'Tên cô dâu': a, 'Tên chú rể': b, 'Ngày cưới': NGAY, 'Địa điểm': NOI } }).doc;
      const ten = doc.overlays.find((o) => o.id === 'j-ten')!;
      const bt = stage.boTriChuStage(ten)!;
      if (ten.text === `${a} & ${b}` && bt.dong.length === 1) motDong += 1;
      if (Math.max(...bt.dong.map((d) => beRongDong(d, bt.co, 'script'))) <= (ten.hopRong ?? 0) + 1e-6) trongHop += 1;
      // XEM THỬ = XUẤT cho từng khách: hộp khung chọn (stage 1080) vs khổ tấm PNG nung ở 1080.
      const hopStage = stage.overlayBox(ten, khung, (fs) => stage.estimateTextWidth(ten.text!, fs), null)!;
      const moTa = boHop(resolveClipAddIns(clip({ overlayIds: [ten.id] }), thuVien([ten]) as never).addIns?.text ?? []);
      const { captions } = await rasteriseCaptions(moTa, 1080);
      const kho = captions[0] ? khoAnhPng(new Uint8Array(readFileSync(captions[0].pngPath))) : null;
      const lech = kho ? Math.max(Math.abs(kho.w - hopStage.w), Math.abs(kho.h - hopStage.h)) : Infinity;
      lechMax = Math.max(lechMax, lech);
      if (lech <= 1) khopPng += 1;
      // ĐỐI CHỨNG DƯƠNG trên chính lớp đã lấp: tắt tự co ⇒ xuống dòng; bỏ hộp (hành vi cũ) ⇒ tràn khung.
      if (stage.boTriChuStage({ ...ten, tuCo: undefined })!.dong.length > 1) xuongDong += 1;
      if (beRongDong(ten.text!, ten.fontSize ?? 0, 'script') > 1280) tranKhung += 1;
    }
    check(`10 khách: ${motDong}/10 một dòng đúng tên đã điền, ${trongHop}/10 trong hộp`, motDong === 10 && trongHop === 10);
    check(`10 khách: tấm PNG = hộp khung chọn ±1 px ở ${khopPng}/10 (lệch lớn nhất ${lechMax.toFixed(2)} px)`, khopPng === 10);
    check(`ĐỐI CHỨNG DƯƠNG — tắt tự co: ${xuongDong}/10 khách xuống dòng`, xuongDong >= 4);
    check(`ĐỐI CHỨNG DƯƠNG — bỏ hộp: ${tranKhung}/10 khách rộng hơn cả khung 1280`, tranKhung >= 3);

    // Ngày + địa điểm dài: cùng luật, một dòng trong hộp của kiểu.
    const doc0 = lapMau(mau, { o: {}, chu: { 'Tên cô dâu': 'An', 'Tên chú rể': 'Bảo', 'Ngày cưới': NGAY, 'Địa điểm': NOI } }).doc;
    const phu = ['j-ngay', 'j-noi'].map((id) => doc0.overlays.find((o) => o.id === id)!);
    check(`ngày «${NGAY}» + địa điểm dài: một dòng, trong hộp (cỡ ${phu.map((o) => stage.boTriChuStage(o)!.co.toFixed(1)).join(' · ')})`,
      phu.every((o) => { const bt = stage.boTriChuStage(o)!; return bt.dong.length === 1 && !bt.tran; }));

    // Chữ khách là DỮ LIỆU: nháy đơn, %, hai chấm, gạch ngược, ngoặc nhọn đi thẳng vào tấm PNG, không bao giờ vào argv
    // (chữ SKY vẽ thành PNG, không qua `drawtext` ⇒ không có chỗ nào cần thoát ký tự).
    const la = "Thảo 'Bé' 100%: C:\\ {x}";
    const docLa = lapMau(mau, { o: {}, chu: { 'Tên cô dâu': la, 'Tên chú rể': '{{Tên chú rể}}', 'Ngày cưới': NGAY, 'Địa điểm': NOI } }).doc;
    const tenLa = docLa.overlays.find((o) => o.id === 'j-ten')!;
    const moTaLa = resolveClipAddIns(clip({ overlayIds: [tenLa.id] }), thuVien([tenLa]) as never).addIns?.text ?? [];
    const { captions: capLa } = await rasteriseCaptions(moTaLa, 1080);
    const vaoLa = { inputPath: '/tmp/in.mp4', outputPath: '/tmp/o.mp4', start: 0, end: 4, mode: 'precise', settings: { ...DEFAULT_RENDER_SETTINGS, outputDir: '/tmp/chuhop' }, probe: { video: { width: 1920, height: 1080 } }, addIns: { text: capLa } };
    const argvLa = JSON.stringify(buildCutArgs(vaoLa as never));
    check('chữ khách có ký tự đặc biệt ⇒ lớp giữ NGUYÊN VĂN (thay một lượt, «{{…}}» điền vào không bị thay lần hai), argv không chứa chữ',
      tenLa.text === `${la} & {{Tên chú rể}}` && capLa.length === 1 && !argvLa.includes('100%') && !argvLa.includes("'Bé'"));
  }

  await renderThat({ resolveClipAddIns, buildCutArgs, stage, chu, clip, thuVien });

  console.log('\n─── HIỆU NĂNG (đo, không chấm)');
  {
    datLaiThuocChu();
    const ov = chu({ text: 'Nguyễn Thị Phương Thảo & Trần Hoàng Minh Khôi', fontSize: 64, hopRong: 700, tuCo: 1, fontFamily: 'script' });
    let t0 = performance.now();
    stage.boTriChuStage(ov);
    const lanDau = performance.now() - t0;
    t0 = performance.now();
    for (let i = 0; i < 10000; i++) stage.boTriChuStage(ov);
    const nho = (performance.now() - t0) / 10000;
    const khong = chu({ text: 'Nguyễn Thị Phương Thảo & Trần Hoàng Minh Khôi', fontSize: 64 });
    t0 = performance.now();
    for (let i = 0; i < 10000; i++) stage.boTriChuStage(khong);
    const tat = (performance.now() - t0) / 10000;
    console.log(`    (đo) bố trí lần đầu (tự co, node-canvas) ${lanDau.toFixed(2)} ms · gọi lại (nhớ) ${(nho * 1000).toFixed(2)} µs · lớp không hộp ${(tat * 1000).toFixed(3)} µs`);
  }
}

/* ═══ I · RENDER THẬT ══════════════════════════════════════════════════════════════════════ */
async function renderThat(d: Record<string, any>): Promise<void> {
  console.log('\n─── I · RENDER THẬT (sidecar ffmpeg, khung 1280×720)');
  // Hợp đồng `hop-dong-bo-qua.mjs`: dấu ở ĐẦU dòng, không thụt — cổng cha liệt kê ca chưa được hỏi.
  if (!existsSync(FFMPEG)) { console.log('⊘ BỎ QUA MỘT PHẦN — khối I: chưa có sidecar ffmpeg'); return; }
  const W = 1280;
  const H = 720;
  const nen = join(SAN, 'nen.mp4');
  await run(FFMPEG, ['-y', '-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', `color=c=black:s=${W}x${H}:r=30:d=2`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', nen]);
  const { rasteriseCaptions } = await import('../../src/cut/services/textRender');
  const { DEFAULT_RENDER_SETTINGS } = await import('../../src/cut/core/types');
  const settings = { ...DEFAULT_RENDER_SETTINGS, outputDir: SAN, mode: 'precise' as const, encoder: 'h264' as const, quality: 0 };
  // Hộp 420 px@720 canh TRÁI, pill tắt: mép trái của mực phải nằm ở mép trái hộp khung chọn (+ đệm).
  const ov = d.chu({ text: 'Chúc mừng hạnh phúc Minh Anh và Quốc Bảo trăm năm', fontSize: 40, hopRong: 420, align: 'left', pill: false, positionX: 40, positionY: 50 });
  const moTa = boHop(d.resolveClipAddIns(d.clip({ overlayIds: [ov.id], endTime: 2 }), d.thuVien([ov])).addIns?.text ?? []);
  const { captions } = await rasteriseCaptions(moTa as never, H);
  const ra = join(SAN, 'hop.mp4');
  await run(FFMPEG, d.buildCutArgs({ inputPath: nen, outputPath: ra, start: 0, end: 2, mode: 'precise', settings, probe: { video: { width: W, height: H } }, addIns: { text: captions } }));
  const { stdout } = await run(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-ss', '1', '-i', ra, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'gray', '-'],
    { encoding: 'buffer', maxBuffer: 1 << 24 } as never) as unknown as { stdout: Buffer };
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (stdout[y * W + x] <= 128) continue;
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  const khung = { x: 0, y: 0, width: W, height: H };
  const b = d.stage.overlayBox(ov, khung, () => 0, null);
  const bt = d.stage.boTriChuStage(ov);
  const { padX } = d.stage.captionPad(bt.co);
  const trai = b.x + padX;
  console.log(`    (đo) mực file ra x ${x0}…${x1} · y ${y0}…${y1} · hộp khung chọn x ${b.x.toFixed(1)}…${(b.x + b.w).toFixed(1)} · y ${b.y.toFixed(1)}…${(b.y + b.h).toFixed(1)} · ${bt.dong.length} dòng`);
  check(`mép trái mực (${x0}) = mép trái vùng chữ khung chọn (${trai.toFixed(1)}) ±3 px`, Math.abs(x0 - trai) <= 3);
  check(`mực nằm trong hộp khung chọn (±2 px) — ${bt.dong.length} dòng, không tràn phải hộp ${(b.x + b.w).toFixed(1)}`,
    x1 <= b.x + b.w + 2 && y0 >= b.y - 2 && y1 <= b.y + b.h + 2 && bt.dong.length >= 3);
}

main()
  .catch((error) => { failed += 1; console.error(error); })
  .finally(() => {
    try { rmSync(SAN, { recursive: true, force: true }); } catch { /* tạm */ }
    console.log(`\n${failed === 0 ? '✓' : '✗'} check:cut:chuhop — ${passed} phép xanh, ${failed} đỏ`);
    process.exit(failed === 0 ? 0 : 1);
  });
