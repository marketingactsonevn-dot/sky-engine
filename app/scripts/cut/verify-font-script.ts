/**
 * GATE `check:cut:fontscript` — FONT NỘI DUNG «script» NHÚNG (TAY-A24, 26/09).
 *
 * Lỗi: họ «script» của chữ lên hình mở bằng Snell Roundhand của máy — nó CÓ glyph ư/ơ, nhưng vẽ chúng
 * RỜI NÉT: «Phương» ra «Phư ơ ng» (đo 26/09 bằng node-canvas cỡ 96: hai khe 10 px + 3 px). Quyết định:
 * nhúng MỘT font nội dung có giấy phép (Dancing Script, OFL, google/fonts ghim commit), giao diện giữ nguyên.
 *
 *   A · TỆP + NỐI DÂY — sha256 file font/OFL trùng ghi chú nguồn; `index.css` khai `@font-face` đúng họ, đúng
 *       file; chuỗi «script» của chữ lên hình MỞ bằng họ nhúng; preview phụ đề «script» cũng vậy (lane FA).
 *   B · PHỦ GLYPH — bảng `cmap` của chính file: đủ 146 chữ Việt dựng sẵn. Đối chứng: cùng bộ đọc trên Apple
 *       Chancery của máy phải báo THIẾU ư/ơ (bộ đọc biết nói «thiếu»).
 *   C · XUẤT THẬT «Phương» — rasteriser thật (`renderCaptionPng`) trên node-canvas đã đăng ký file font,
 *       `buildCutArgs` + ffmpeg sidecar, đọc khung ra, đếm KHE (cột không mực ≥ 2 px giữa mực của chữ):
 *       font nhúng ⇒ 0 khe; ĐỐI CHỨNG ĐỎ — chuỗi font CŨ (bỏ họ nhúng ⇒ Snell Roundhand) ⇒ ≥ 2 khe.
 *   D · PHỤ ĐỀ «script» ĐỐT THẬT (lane FA) — `.ass` mang font nhúng ở mục [Fonts] (`nhungFontNeuCan`), libass của
 *       sidecar đốt «Phương» ⇒ 0 khe; ĐỐI CHỨNG: Fontname cũ Snell ⇒ ≥ 2 khe; bỏ mục [Fonts] ⇒ rơi font khác;
 *       khung TRÙNG BYTE với `ass=…:fontsdir=` (giải mã đúng); phụ đề sans giữ `.ass` nguyên byte.
 *   E · ĐẬM «script» (F3, 26/09) — `.ass` mang thêm Bold TĨNH của thượng lưu (OFL, ghim commit + băm, tên giữ nguyên):
 *       libass `Bold -1` đốt TRÙNG BYTE với chính file Bold tĩnh ⇒ chọn mặt 700 thật, không đậm giả; ĐỐI CHỨNG ĐỎ — chỉ
 *       mang file thường (bản 3.5) ⇒ khác byte, mực đậm giả; phụ đề THƯỜNG trùng byte bản 3.5 (thêm Bold không đổi
 *       gì); `index.css` cho 700 đọc CÙNG file Bold ⇒ preview đậm ≡ bản đốt đậm; con dấu đậm «script» mang `b2`.
 *
 * Chỗ duy nhất khác app: bảng font (Pango thay WKWebView) — cùng file font nên cùng glyph, cùng nét nối.
 * Chạy: npm run check:cut:fontscript   (cần sidecar ffmpeg + node-canvas)
 */
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);
const APP = resolve(process.cwd());
const FFMPEG = join(APP, 'src-tauri', 'binaries', 'ffmpeg-aarch64-apple-darwin');
const FONT = join(APP, 'public', 'fonts', 'DancingScript.ttf');
const FONT_DAM = join(APP, 'public', 'fonts', 'DancingScript-Bold.ttf');
const OFL = join(APP, 'public', 'fonts', 'DancingScript-OFL.txt');
const NGUON = join(APP, 'public', 'fonts', 'DancingScript-NGUON.txt');
const work = mkdtempSync(join(tmpdir(), 'font-script-'));

let soPhep = 0;
const hong: string[] = [];
const check = (ten: string, ok: boolean, chiTiet = '') => {
  soPhep += 1;
  console.log(`  ${ok ? '✓' : '✗'} ${ten}${ok ? '' : ` — ${chiTiet}`}`);
  if (!ok) hong.push(ten);
};
const sha = (f: string) => createHash('sha256').update(readFileSync(f)).digest('hex');

/** Glyph của `cp` trong bảng `cmap` (Windows Unicode: 3/10 định dạng 12, rồi 3/1 hoặc 0/3 định dạng 4); 0 = thiếu. */
function glyphCua(buf: Buffer, cp: number): number {
  const soBang = buf.readUInt16BE(4);
  let cmap = -1;
  for (let i = 0; i < soBang; i++) if (buf.toString('latin1', 12 + i * 16, 16 + i * 16) === 'cmap') cmap = buf.readUInt32BE(20 + i * 16);
  if (cmap < 0) return 0;
  const bang: Record<string, number> = {};
  for (let i = 0; i < buf.readUInt16BE(cmap + 2); i++) {
    const r = cmap + 4 + i * 8;
    bang[`${buf.readUInt16BE(r)}/${buf.readUInt16BE(r + 2)}`] = cmap + buf.readUInt32BE(r + 4);
  }
  const t12 = bang['3/10'];
  if (t12 !== undefined && buf.readUInt16BE(t12) === 12) {
    for (let g = 0; g < buf.readUInt32BE(t12 + 12); g++) {
      const o = t12 + 16 + g * 12;
      const a = buf.readUInt32BE(o), b = buf.readUInt32BE(o + 4);
      if (cp >= a && cp <= b) return buf.readUInt32BE(o + 8) + cp - a;
    }
    return 0;
  }
  const t4 = bang['3/1'] ?? bang['0/3'];
  if (t4 === undefined || buf.readUInt16BE(t4) !== 4 || cp > 0xffff) return 0;
  const seg = buf.readUInt16BE(t4 + 6) / 2;
  const cuoi = t4 + 14, dau = cuoi + seg * 2 + 2, delta = dau + seg * 2, rOff = delta + seg * 2;
  for (let i = 0; i < seg; i++) {
    if (cp > buf.readUInt16BE(cuoi + i * 2)) continue;
    const d = buf.readUInt16BE(dau + i * 2);
    if (cp < d) return 0;
    const ro = buf.readUInt16BE(rOff + i * 2);
    if (ro === 0) return (cp + buf.readInt16BE(delta + i * 2)) & 0xffff;
    const g = buf.readUInt16BE(rOff + i * 2 + ro + (cp - d) * 2);
    return g === 0 ? 0 : (g + buf.readInt16BE(delta + i * 2)) & 0xffff;
  }
  return 0;
}

/** 146 chữ Việt dựng sẵn: 12 nguyên âm × 6 thanh, hoa + thường, và đ Đ. */
function chuViet(): string[] {
  const ra = new Set(['đ', 'Đ']);
  for (const v of 'aăâeêioôơuưy') for (const t of ['', '̀', '́', '̉', '̃', '̣'])
    for (const c of [v, v.toUpperCase()]) ra.add((c + t).normalize('NFC'));
  return [...ra];
}

async function main() {
  console.log('CỔNG FONT NỘI DUNG «script» NHÚNG (TAY-A24)\n');
  const { FONT_SCRIPT_NHUNG } = await import('../../src/cut/components/thuocChu');
  const stage = await import('../../src/cut/components/overlayStage');

  /* ── A · TỆP + NỐI DÂY ─────────────────────────────────────────────────────────────────── */
  console.log('A · Tệp font, giấy phép, nối dây');
  const ghiChu = readFileSync(NGUON, 'utf8');
  check('sha256 DancingScript.ttf trùng ghi chú nguồn', ghiChu.includes(sha(FONT)), sha(FONT));
  check('sha256 OFL trùng ghi chú nguồn, và nó là SIL OFL 1.1', ghiChu.includes(sha(OFL)) && readFileSync(OFL, 'utf8').includes('SIL Open Font License, Version 1.1'));
  check('ghi chú ghim commit google/fonts (40 hex)', /google\/fonts\/[0-9a-f]{40}\//.test(ghiChu));
  check('sha256 DancingScript-Bold.ttf (tĩnh, F3) trùng ghi chú nguồn + ghim commit thượng lưu googlefonts/DancingScript (40 hex)',
    ghiChu.includes(sha(FONT_DAM)) && /googlefonts\/DancingScript\/[0-9a-f]{40}\/fonts\/ttf\/DancingScript-Bold\.ttf/.test(ghiChu), sha(FONT_DAM));
  /* Tên dành riêng của OFL («Dancing Script»): file KHÔNG sửa ⇒ bảng name giữ tên họ + kiểu gốc (UTF-16BE). */
  const u16 = (t: string) => Buffer.from(t, 'utf16le').swap16();
  const bufDam = readFileSync(FONT_DAM);
  check('Bold tĩnh giữ tên họ gốc «Dancing Script» + kiểu «Bold» trong bảng name (không phải font sửa đổi đổi tên)',
    bufDam.includes(u16('Dancing Script')) && bufDam.includes(u16('Bold')));
  const css = readFileSync(join(APP, 'src', 'index.css'), 'utf8');
  const matFonts = css.match(/@font-face\s*{[^}]*}/g)?.filter((k) => k.includes(`'${FONT_SCRIPT_NHUNG}'`)) ?? [];
  const matFont = matFonts.find((k) => k.includes("url('/fonts/DancingScript.ttf')")) ?? '';
  const matDam = matFonts.find((k) => k.includes("url('/fonts/DancingScript-Bold.ttf')")) ?? '';
  check(`index.css khai @font-face «${FONT_SCRIPT_NHUNG}» → /fonts/DancingScript.ttf cho 400–600`, /font-weight:\s*400 600;/.test(matFont), matFont || '(không có)');
  check('index.css: 700 đọc file Bold TĨNH (cùng file `.ass` mang cho libass) — không còn file biến thiên gánh 700',
    /font-weight:\s*700;/.test(matDam) && !/700/.test(matFont) && matFonts.length === 2, matFonts.join(' | '));
  const { FONT_NHUNG_ASS } = await import('../../src/cut/services/phuDeService');
  check('`.ass` mang ĐÚNG hai asset ấy (FONT_NHUNG_ASS ↔ @font-face)',
    FONT_NHUNG_ASS.length === 2 && FONT_NHUNG_ASS.every((f) => css.includes(`url('${f.url}')`) && existsSync(join(APP, 'public', f.url))));
  check('giao diện KHÔNG đổi: body vẫn Inter, không chỗ nào của UI gọi họ nhúng',
    /font-family:\s*'Inter'/.test(css) && css.split(FONT_SCRIPT_NHUNG).length === 3);
  check('chuỗi «script» của chữ lên hình MỞ bằng họ nhúng', stage.CAPTION_FONT_STACKS.script.startsWith(`"${FONT_SCRIPT_NHUNG}"`), stage.CAPTION_FONT_STACKS.script);
  check('sans/serif KHÔNG mang họ nhúng', !stage.CAPTION_FONT_STACKS.sans.includes(FONT_SCRIPT_NHUNG) && !stage.CAPTION_FONT_STACKS.serif.includes(FONT_SCRIPT_NHUNG));
  /* Lane FA: phụ đề «script» đốt bằng CÙNG file font nhúng (`.ass` mang mục `[Fonts]`) ⇒ preview mở họ nhúng. */
  const sanKhau = await import('../../src/cut/services/phuDeSanKhau');
  const cssPhuDe = sanKhau.fontCssPhuDe({ fontFamily: 'script' }, 720);
  check('preview phụ đề «script» mở bằng họ nhúng (cùng file font với bản đốt — khối D)', cssPhuDe.includes(`"${FONT_SCRIPT_NHUNG}", `), cssPhuDe);
  check('preview phụ đề sans KHÔNG mang họ nhúng', !sanKhau.fontCssPhuDe({ fontFamily: 'sans' }, 720).includes(FONT_SCRIPT_NHUNG));

  /* ── B · PHỦ GLYPH ─────────────────────────────────────────────────────────────────────── */
  console.log('\nB · Phủ glyph tiếng Việt (bảng cmap của chính file)');
  const chu = chuViet();
  const buf = readFileSync(FONT);
  const thieu = chu.filter((c) => glyphCua(buf, c.codePointAt(0)!) === 0);
  check(`${chu.length} chữ Việt dựng sẵn (ư ơ ă â ê ô đ × 6 thanh…) đều có glyph`, chu.length === 146 && thieu.length === 0, thieu.join(''));
  const thieuDam = chu.filter((c) => glyphCua(bufDam, c.codePointAt(0)!) === 0);
  check('Bold tĩnh: đủ 146 chữ Việt', thieuDam.length === 0, thieuDam.join(''));
  const CHANCERY = '/System/Library/Fonts/Supplemental/Apple Chancery.ttf';
  if (existsSync(CHANCERY)) {
    const thieuDC = ['ư', 'ơ', 'Ư', 'Ơ'].filter((c) => glyphCua(readFileSync(CHANCERY), c.codePointAt(0)!) === 0);
    check(`ĐỐI CHỨNG: bộ đọc trên Apple Chancery của máy báo THIẾU ${thieuDC.join('')} (bộ đọc biết nói «thiếu»)`,
      thieuDC.length === 4 && glyphCua(readFileSync(CHANCERY), 'a'.codePointAt(0)!) !== 0);
  } else console.log('  ⊘ đối chứng Apple Chancery bỏ qua — máy không có file');

  /* ── C · XUẤT THẬT «Phương» ────────────────────────────────────────────────────────────── */
  console.log('\nC · Xuất thật «Phương» — đếm khe giữa các chữ');
  let canvasMod: any = null;
  try { canvasMod = createRequire(join(APP, 'package.json'))('canvas'); } catch { /* không có */ }
  if (!canvasMod || !existsSync(FFMPEG)) {
    check('có node-canvas + sidecar ffmpeg để xuất thật', false, 'thiếu — không được coi là xanh');
    return;
  }
  canvasMod.registerFont(FONT, { family: FONT_SCRIPT_NHUNG });
  /* `boHoNhung`: đối chứng — mọi chuỗi font gửi vào canvas bị gỡ họ nhúng ⇒ đúng chuỗi CŨ (Snell Roundhand…). */
  let boHoNhung = false;
  const vaFont = (ctx: any) => {
    const moTa = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(ctx), 'font')!;
    Object.defineProperty(ctx, 'font', {
      configurable: true,
      get() { return moTa.get!.call(this); },
      set(v: string) { moTa.set!.call(this, boHoNhung ? String(v).replace(`"${FONT_SCRIPT_NHUNG}", `, '') : String(v)); },
    });
    return ctx;
  };
  (globalThis as any).OffscreenCanvas = class {
    c: any;
    constructor(w: number, h: number) { this.c = canvasMod.createCanvas(w, h); }
    get width() { return this.c.width; } set width(v: number) { this.c.width = v; }
    get height() { return this.c.height; } set height(v: number) { this.c.height = v; }
    getContext(t: string) { return vaFont(this.c.getContext(t)); }
    async convertToBlob() { return new Blob([this.c.toBuffer('image/png')], { type: 'image/png' }); }
  };
  const { renderCaptionPng } = await import('../../src/cut/services/textRender');
  const { buildCutArgs } = await import('../../src/cut/engine/ffmpegArgs');
  const W = 1280, H = 720;
  const SRC = join(work, 'den.mp4');
  await run(FFMPEG, ['-y', '-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', `color=black:size=${W}x${H}:rate=25:duration=2`,
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', SRC]);

  /** Khung giây 1 của `video` (xám) ⇒ các KHE (cột không mực ≥ 2 px giữa mực của chữ) + bề rộng mực. */
  const docKhung = async (video: string): Promise<{ khe: number[]; rong: number; sha: string }> => {
    const { stdout } = await run(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-ss', '1', '-i', video, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'gray', '-'],
      { encoding: 'buffer', maxBuffer: 16 * 1024 * 1024 });
    const px = stdout as unknown as Buffer;
    const cot = Array.from({ length: W }, (_, x) => { let s = 0; for (let y = 0; y < H; y++) if (px[y * W + x] > 96) s++; return s; });
    const muc = cot.flatMap((s, x) => (s > 0 ? [x] : []));
    const khe: number[] = [];
    let chay = 0;
    for (let x = muc[0] ?? 0; x <= (muc[muc.length - 1] ?? -1); x++) {
      if (cot[x] === 0) chay++;
      else { if (chay >= 2) khe.push(chay); chay = 0; }
    }
    return { khe, rong: muc.length ? muc[muc.length - 1] - muc[0] : 0, sha: createHash('sha256').update(px).digest('hex') };
  };
  const xuat = async (ten: string): Promise<{ khe: number[]; rong: number; png: string }> => {
    const png = join(work, `${ten}.png`);
    writeFileSync(png, await renderCaptionPng({ text: 'Phương', fontSize: 64, scale: 1.5, color: '#ffffff', opacity: 1, pill: false, fontFamily: 'script' }));
    const ra = join(work, `${ten}.mp4`);
    await run(FFMPEG, buildCutArgs({
      inputPath: SRC, outputPath: ra, start: 0, end: 2, mode: 'precise',
      settings: { encoder: 'h264', quality: 0, overwrite: true }, probe: null, hwEncoder: null,
      addIns: { text: [{ startSec: 0, endSec: 2, text: 'Phương', positionX: 50, positionY: 50, fontSize: 64, color: '#ffffff', opacity: 1, pngPath: png }] },
    } as never));
    return { ...(await docKhung(ra)), png };
  };
  const moi = await xuat('nhung');
  boHoNhung = true;
  const cu = await xuat('may');
  boHoNhung = false;
  check(`font nhúng: «Phương» rộng ${moi.rong} px, ${moi.khe.length} khe — liền nét`, moi.rong > 150 && moi.khe.length === 0, moi.khe.join(','));
  check(`ĐỐI CHỨNG ĐỎ: chuỗi font CŨ (Snell Roundhand) ⇒ ${cu.khe.length} khe [${cu.khe.join(', ')} px] — bàn đo thấy lỗi`,
    cu.rong > 150 && cu.khe.length >= 2, cu.khe.join(','));
  check('hai lượt vẽ KHÁC mặt chữ thật (PNG khác byte)', sha(moi.png) !== sha(cu.png));

  /* ── D · PHỤ ĐỀ «script» ĐỐT THẬT (lane FA) ────────────────────────────────────────────── */
  console.log('\nD · Phụ đề «script» đốt bằng libass — `.ass` mang font nhúng ở mục [Fonts]');
  const pd = await import('../../src/cut/services/phuDeService');
  const { nhungFontNeuCan } = await import('../../src/cut/services/phuDeStage');
  const CUE = [{ batDau: 0, ketThuc: 2, chu: 'Phương' }];
  let soLanDoc = 0;
  const docDia = async () => {
    soLanDoc += 1;
    return pd.FONT_NHUNG_ASS.map(({ ten, url }) => ({ ten, byte: new Uint8Array(readFileSync(join(APP, 'public', url))) }));
  };
  const assSans = pd.sinhAss(CUE, { fontSize: 96 }, { rong: W, cao: H });
  check('ĐỐI CHỨNG: phụ đề sans ⇒ `.ass` giữ nguyên từng byte, không đọc font',
    (await nhungFontNeuCan(assSans, docDia)) === assSans && soLanDoc === 0 && !pd.canFontNhung(assSans));
  const assScript = pd.sinhAss(CUE, { fontSize: 96, fontFamily: 'script' }, { rong: W, cao: H });
  const assMang = await nhungFontNeuCan(assScript, docDia);
  check(`«script» ⇒ Fontname «${pd.FONT_ASS_NHUNG}» + mục [Fonts] (${Math.round(assMang.length / 1024)} KB)`,
    pd.canFontNhung(assScript) && soLanDoc === 1 && assMang.startsWith(assScript) && assMang.includes('\n[Fonts]\nfontname: DancingScript.ttf\n')
      && assMang.includes('\nfontname: DancingScript-Bold.ttf\n'));
  /* Con dấu (ô 13): file ra của clip phụ đề «script» ĐỔI ⇒ con dấu đổi MỘT lần; họ khác / có fontId y nguyên. */
  const dau = (kieu?: object) => pd.digestPhuDe({ cues: CUE, kieu } as never);
  check('con dấu clip «script» mang mốc `fn` (hiện «cần render lại» một lần); sans/serif/fontId KHÔNG mang (không ai stale oan)',
    dau({ fontFamily: 'script' }).endsWith(',script|fn,,,,,,,,') && !dau().includes('|') && !dau({ fontFamily: 'serif' }).includes('|')
      && !dau({ fontFamily: 'script', bold: true }).includes('|,b') && dau({ fontFamily: 'script', bold: true }).includes('|fn,b'),
    [dau({ fontFamily: 'script' }), dau(), dau({ fontFamily: 'script', bold: true })].join(' · '));
  const dot = async (ten: string, noiDung: string, fontsDir?: string) => {
    const assPath = join(work, `${ten}.ass`);
    writeFileSync(assPath, noiDung);
    const ra = join(work, `${ten}.mp4`);
    const argv = buildCutArgs({
      inputPath: SRC, outputPath: ra, start: 0, end: 2, mode: 'precise',
      settings: { encoder: 'h264', quality: 0, overwrite: true }, probe: null, hwEncoder: null,
      addIns: { phuDe: { soCue: 1, assPath } },
    } as never);
    const fc = argv.indexOf('-filter_complex');
    if (fontsDir) argv[fc + 1] = argv[fc + 1].replace(`ass=${assPath}`, `ass=${assPath}:fontsdir=${fontsDir}`);
    if (fc < 0 || !argv[fc + 1].includes(`ass=${assPath}`)) throw new Error(`argv không có mắt ass= cho ${ten}`);
    await run(FFMPEG, argv);
    return docKhung(ra);
  };
  const phuDe = await dot('phude-nhung', assMang);
  check(`phụ đề «script» (đường thật: sinhAss → nhungFontNeuCan → buildCutArgs → libass): «Phương» rộng ${phuDe.rong} px, ${phuDe.khe.length} khe`,
    phuDe.rong > 150 && phuDe.khe.length === 0, phuDe.khe.join(','));
  const phuDeCu = await dot('phude-may', assScript.replace(`Style: SKY,${pd.FONT_ASS_NHUNG},`, 'Style: SKY,Snell Roundhand,'));
  check(`ĐỐI CHỨNG ĐỎ: Fontname cũ Snell Roundhand ⇒ ${phuDeCu.khe.length} khe [${phuDeCu.khe.join(', ')} px]`,
    phuDeCu.rong > 150 && phuDeCu.khe.length >= 2, phuDeCu.khe.join(','));
  const khongMang = await dot('phude-trong', assScript);
  check(`ĐỐI CHỨNG: cùng Fontname mà KHÔNG mục [Fonts] ⇒ libass rơi về font khác (${khongMang.khe.length} khe) — chính byte nhúng làm việc`,
    khongMang.sha !== phuDe.sha && khongMang.khe.length >= 2, khongMang.khe.join(','));
  const sanFont = join(work, 'fonts');
  mkdirSync(sanFont);
  copyFileSync(FONT, join(sanFont, 'DancingScript.ttf'));
  copyFileSync(FONT_DAM, join(sanFont, 'DancingScript-Bold.ttf'));
  const quaThuMuc = await dot('phude-fontsdir', assScript, sanFont);
  check('khung đốt TRÙNG BYTE với libass đọc thẳng file font (`ass=…:fontsdir=`) — giải mã [Fonts] đúng từng byte',
    quaThuMuc.sha === phuDe.sha && quaThuMuc.khe.length === 0);
  /* Bản 3.5: `.ass` chỉ mang file THƯỜNG — dựng lại đúng khuôn ấy để làm đối chứng. */
  const chiThuong = (ass: string) => pd.ghepFontNhung(ass, [{ ten: 'DancingScript.ttf', byte: new Uint8Array(readFileSync(FONT)) }]);
  const thuong35 = await dot('phude-thuong-35', chiThuong(assScript));
  check('phụ đề «script» THƯỜNG: mang thêm Bold ⇒ khung TRÙNG BYTE bản 3.5 (chỉ file thường) — Bold 0 vẫn chọn mặt thường',
    thuong35.sha === phuDe.sha);

  /* ── E · ĐẬM «script» (F3) ─────────────────────────────────────────────────────────────── */
  console.log('\nE · Phụ đề «script» ĐẬM — libass chọn mặt Bold TĨNH thật, không đậm giả');
  /** Số điểm ảnh mực (xám > 96) của khung giây 1. */
  const muc = async (video: string): Promise<number> => {
    const { stdout } = await run(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-ss', '1', '-i', video, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'gray', '-'],
      { encoding: 'buffer', maxBuffer: 16 * 1024 * 1024 });
    let n = 0;
    for (const v of stdout as unknown as Buffer) if (v > 96) n++;
    return n;
  };
  const assDam = pd.sinhAss(CUE, { fontSize: 96, fontFamily: 'script', bold: true }, { rong: W, cao: H });
  check('kiểu đậm ⇒ dòng Style mang Bold -1 (chữ đã lưu KHÔNG bị đổi, không tắt đậm)', /\nStyle: SKY,Dancing Script,[^\n]*,-1,0,0,0,100,100,/.test(assDam));
  const dam = await dot('phude-dam', await nhungFontNeuCan(assDam, docDia));
  /* Mốc: CHỈ file Bold tĩnh trong thư mục font, kiểu THƯỜNG (Bold 0) ⇒ libass chỉ có mặt 700, vẽ nó KHÔNG bôi đậm. */
  const sanDam = join(work, 'fonts-dam');
  mkdirSync(sanDam);
  copyFileSync(FONT_DAM, join(sanDam, 'DancingScript-Bold.ttf'));
  const mocTinh = await dot('phude-moc-tinh', assScript, sanDam);
  const damGia = await dot('phude-dam-35', chiThuong(assDam));
  const [mDam, mTinh, mGia, mThuong] = [await muc(join(work, 'phude-dam.mp4')), await muc(join(work, 'phude-moc-tinh.mp4')),
    await muc(join(work, 'phude-dam-35.mp4')), await muc(join(work, 'phude-nhung.mp4'))];
  check(`đậm (đường thật) TRÙNG BYTE với mặt Bold tĩnh vẽ thẳng ⇒ libass chọn mặt 700 thật — mực ${mDam} = ${mTinh}`,
    dam.sha === mocTinh.sha && dam.khe.length === 0, `${dam.sha.slice(0, 12)} ≠ ${mocTinh.sha.slice(0, 12)}`);
  check(`ĐỐI CHỨNG ĐỎ: bản 3.5 (chỉ file thường) đậm ⇒ KHÁC byte — đậm GIẢ (mực ${mGia} so thật ${mDam}, thường ${mThuong})`,
    damGia.sha !== dam.sha && mGia !== mDam && mDam > mThuong);
  const dauPd = (kieu?: object) => pd.digestPhuDe({ cues: CUE, kieu } as never);
  check('con dấu: đậm «script» mang `b2` (file đậm đổi một lần); đậm sans/serif GIỮ `b` (không ai stale oan)',
    dauPd({ fontFamily: 'script', bold: true }).includes('|fn,b2,') && dauPd({ bold: true }).includes('|,b,') && !dauPd({ bold: true }).includes('b2'),
    [dauPd({ fontFamily: 'script', bold: true }), dauPd({ bold: true })].join(' · '));
}

main()
  .catch((e) => { console.error(e); hong.push(String(e)); })
  .finally(() => {
    rmSync(work, { recursive: true, force: true });
    console.log(`\n${hong.length === 0 ? '✓ XANH' : '✗ ĐỎ'} — ${soPhep} phép`);
    process.exit(hong.length === 0 ? 0 : 1);
  });
