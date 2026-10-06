/**
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * GATE `check:retouch:dan-tuong-doi` — DÁN CỘNG THÊM + CHỈNH CÙNG LÚC NHIỀU ẢNH (HM-RT-15)
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 *
 * CÂU HỎI: «+0,3 EV cho 40 ảnh ngược sáng» có ra ĐÚNG `cũ + 0,3` (kẹp theo thanh) trên từng ảnh mà
 * không xoá chỉnh riêng của tấm nào; nhánh GÁN có còn y hệt bản cũ từng bit; và chế độ chỉnh cùng
 * lúc có lan đúng một cú nhả tay sang lô đang chọn, một bước ⌘Z?
 *
 *   A · BẢNG THANH SINH (`lib/thanhCong.sinh.ts`) khớp mã panel; quy ước dải ghim trong mã nguồn;
 *       ĐỐI CHỨNG DƯƠNG: nới Exposure lên ±6 trong một bản sao ColorPanel thì bảng phải đổi theo.
 *   B · LUẬT CỘNG THUẦN (`lib/danCong.ts` + `pasteEditsInto`): 40 ảnh, kẹp đơn/lưỡng cực, trường
 *       không cộng được, nét cọ, IDENTITY của nhánh gán trên 200 cây ngẫu nhiên so với bản sao hàm
 *       cũ. ĐỐI CHỨNG ĐỎ: bộ soát «cũ + 0,3» chạy trên kết quả GÁN phải bắt ≥ 39/40 ảnh sai.
 *   C · STORE: dán cộng một bước undo lô; đích tường minh; mốc «Open photo» khi bước lô là việc đầu
 *       tiên (lỗi đo được trên mã cũ 24/09: ⌘Z im lặng); chỉnh cùng lúc TẮT = đường cũ, BẬT = lan.
 *   D · UI (jsdom): hộp Chép có rãnh «Khi dán» + bản xem trước; menu chuột phải dải phim dán cộng
 *       đúng đích; chip «Đang chỉnh cùng lúc».
 *   E · PHA 2b — THANH «—» (App thật + store thật, jsdom): nhóm lệch ⇒ ô số «—»; KÉO cộng phần chênh,
 *       GÕ SỐ / NHẤP ĐÚP / ĐẶT LẠI NHÓM gán cho cả nhóm (một bước lô); thanh đang cùng số không nhấp
 *       nháy «—» giữa cú kéo; cặp L/R và thước răng cưa cùng hợp đồng; tắt chế độ ⇒ không «—» nào.
 *       (Luật thuần ở B11–B13, store ở C11.)
 *
 * DÙNG:  npm run check:retouch:dan-tuong-doi
 */
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { bamTrai, chuotPhai, goInput, goPhim, moMoiTruong, nhayDup } from '../cut/dom-that';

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
class IO { observe() {} unobserve() {} disconnect() {} }
g.window.IntersectionObserver = IO; g.IntersectionObserver = IO;
g.window.scrollTo = () => {};
g.fetch = async () => { throw new Error('no network'); };
g.window.fetch = g.fetch;
g.window.HTMLCanvasElement.prototype.getContext = () => null;
g.localStorage = g.window.localStorage;
g.Image = g.window.Image;
g.URL.createObjectURL = () => `blob:x/${Math.random()}`;
g.URL.revokeObjectURL = () => {};

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

let so = 0;
let hong = 0;
function bao(ten: string, ok: boolean, chiTiet = ''): void {
  so += 1;
  if (!ok) hong += 1;
  console.log(`  ${ok ? '✓' : '✗'} ${ten}${chiTiet ? ` — ${chiTiet}` : ''}`);
}

/** PRNG có hạt — mọi lượt chạy cùng một bộ số, lỗi tái hiện được. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const tron = (v: number) => Math.round(v * 1e6) / 1e6;

export async function main() {
  const T = await import('../../src/lib/types');
  const E = await import('../../src/lib/editClipboard');
  const D = await import('../../src/lib/danCong');
  const { THANH_CONG } = await import('../../src/lib/thanhCong.sinh');
  const S = await import('./sinh-thanh-cong');
  /* Phép soi chữ bằng khoá TIẾNG ANH (khoá từ điển); mặc định app là tiếng Việt. Vế tiếng Việt
     được soi riêng ở D1d — chứng minh mảnh `i18n.retouch.ts` thật sự nối vào. */
  const I18N = await import('../../src/lib/i18n');
  I18N.setLang('en');

  const dat = (p: any, path: string, v: unknown) => T.writeParam(p, path as any, v as any);
  const doc = (p: any, path: string) => T.readParam(p, path as any) as any;

  /* ── A · BẢNG THANH SINH ─────────────────────────────────────────────────────────────────── */
  console.log('A · bảng «thanh cộng được» sinh từ bản khai panel');
  {
    const kq = S.sinhBang();
    const trenDia = readFileSync(S.FILE_SINH, 'utf8');
    bao('A1 thanhCong.sinh.ts khớp từng byte với mã panel hiện tại', S.vanBan(kq) === trenDia,
      S.vanBan(kq) === trenDia ? `${kq.muc.length} thanh` : 'chạy npm run sinh:retouch:thanh-cong');
    bao('A2 không đường nào khai hai dải khác nhau', kq.xungDot.length === 0, kq.xungDot.join(' | '));
    const muc = (p: string) => THANH_CONG[p];
    bao('A3 số thanh ≥ 250 và dải đúng các thanh mẫu',
      kq.muc.length >= 250
        && muc('color.exposure')?.min === -5 && muc('color.exposure')?.max === 5
        && muc('levels.gamma')?.min === 0.1 && muc('levels.gamma')?.max === 4
        && muc('skin.freq_sep')?.min === 0 && muc('skin.freq_sep')?.max === 100
        && muc('color.temperature')?.min === -100 && muc('color.temperature')?.max === 100
        && muc('curve.split_mid')?.min === 0.02 && muc('curve.split_mid')?.max === 0.98
        && muc('hsl.orange.saturation')?.min === -100,
      `n=${kq.muc.length}`);
    bao('A3b trường ĐI KÉ (Thickness ghi brow_thick_up_*) thừa kế dải của chủ',
      muc('reshape.brow_thick_up_l')?.min === muc('reshape.brow_thick_lo_l')?.min
        && muc('reshape.brow_thick_up_r')?.max === muc('reshape.brow_thick_lo_r')?.max);
    /* A3c — `.map()` trên mảng CHUỖI import từ lib/types (HM-RT-05 `BW_CHANNELS.map((ch) => path:
       `bw.${ch}`)`): trước bản sửa 24/09 biến `ch` thành ký tự đại diện, trải lên cả `bw.amount`/
       `bw.tint_*` và script TỪ CHỐI sinh (xung đột dải) — gate đỏ ngay sau lượt trộn. */
    bao('A3c `.map()` trên mảng chuỗi của lib/types: 6 kênh B&W đúng dải −200…300 + nhãn; bw.amount/tint giữ dải riêng',
      T.BW_CHANNELS.every((ch: string) => muc(`bw.${ch}`)?.min === -200 && muc(`bw.${ch}`)?.max === 300)
        && muc('bw.reds')?.nhan === 'Reds' && muc('bw.amount')?.max === 100 && muc('bw.tint_hue')?.max === 360
        && muc('bw.tint_sat')?.max === 100,
      `reds=[${muc('bw.reds')?.min}, ${muc('bw.reds')?.max}] amount=[${muc('bw.amount')?.min}, ${muc('bw.amount')?.max}]`);
    /* Quy ước dải mặc định mà script chép — ghim ngay trong mã nguồn ba renderer. */
    const group = readFileSync(join(APP, 'src/components/panels/Group.tsx'), 'utf8');
    const color = readFileSync(join(APP, 'src/components/panels/ColorPanel.tsx'), 'utf8');
    const dem = (s: string, x: string) => s.split(x).length - 1;
    bao('A4 quy ước `min ?? (bipolar ? −100 : 0)` · `max ?? 100` còn nguyên ở SliderRow/PairSliderRow/ValueSlider',
      dem(group, "def.min ?? (def.polarity === 'bipolar' ? -100 : 0)") === 2
        && dem(group, 'def.max ?? 100') === 2
        && dem(color, "min ?? (polarity === 'bipolar' ? -100 : 0)") === 1
        && dem(color, 'max ?? 100') === 1);
    const tabs = (Object.keys(T.SECTION_SCOPE) as any[]).filter((s) => T.SECTION_SCOPE[s as keyof typeof T.SECTION_SCOPE].length > 0);
    bao('A5 tab có tham số (SECTION_SCOPE) = COPYABLE_SECTIONS',
      tabs.length === E.COPYABLE_SECTIONS.length && tabs.every((s) => E.COPYABLE_SECTIONS.includes(s)), tabs.join(','));
    const ngoai = kq.muc.map((m) => m.path).filter((p) => /^(crop|heal|liquify)\.|^makeup\.faces|^background\.spots|^blemish\.spots_off/.test(p));
    bao('A6 không thanh nào thuộc bố cục/nét cọ/per-face', ngoai.length === 0, ngoai.join(','));
    /* ĐỐI CHỨNG DƯƠNG: đổi dải Exposure trong BẢN SAO ColorPanel ⇒ bảng phải đổi theo, và phép so A1
       phải bắt được. Không có vế này thì A1 có thể xanh chỉ vì script đọc sai file. */
    const fileColor = join(S.THU_MUC_PANEL, 'ColorPanel.tsx');
    const sua = color.replace("path: 'color.exposure',\n        polarity: 'bipolar',\n        default: 0,\n        min: -5,\n        max: 5,", "path: 'color.exposure',\n        polarity: 'bipolar',\n        default: 0,\n        min: -6,\n        max: 6,");
    const kqPha = S.sinhBang(new Map([[fileColor, sua]]));
    const expPha = kqPha.muc.find((m) => m.path === 'color.exposure');
    bao('A7 ĐỐI CHỨNG DƯƠNG: nới Exposure ±6 trong bản sao panel ⇒ bảng ra ±6 và lệch file trên đĩa',
      sua !== color && expPha?.min === -6 && expPha?.max === 6 && S.vanBan(kqPha) !== trenDia,
      `exposure=[${expPha?.min}, ${expPha?.max}]`);
  }

  /* ── B · LUẬT CỘNG THUẦN ─────────────────────────────────────────────────────────────────── */
  console.log('B · luật cộng (danCong.ts + pasteEditsInto)');
  {
    const rnd = mulberry32(1509);
    const nguon = dat(T.defaultParams(), 'color.exposure', 0.3);
    const clip = E.snapshotEdits(nguon, ['color'], 'mau.jpg', 'cong');
    const lo = Array.from({ length: 40 }, () => {
      let p = T.defaultParams();
      p = dat(p, 'color.exposure', Math.round((rnd() * 4 - 2) * 20) / 20);
      p = dat(p, 'color.contrast', Math.round(rnd() * 60 - 30));
      p = dat(p, 'hsl.orange.saturation', Math.round(rnd() * 40 - 20));
      return p;
    });
    /* Bộ soát «mỗi ảnh = cũ + 0,3 (kẹp ±5), mọi thanh khác đứng yên» — đếm số ảnh SAI. */
    const saiCong = (ket: any[]) => ket.filter((p, i) =>
      doc(p, 'color.exposure') !== tron(Math.max(-5, Math.min(5, doc(lo[i], 'color.exposure') + 0.3)))
      || doc(p, 'color.contrast') !== doc(lo[i], 'color.contrast')
      || doc(p, 'hsl.orange.saturation') !== doc(lo[i], 'hsl.orange.saturation')).length;
    const cong = lo.map((p) => E.pasteEditsInto(p, clip));
    bao('B1 40 ảnh ngược sáng: dán cộng ⇒ mỗi ảnh = exposure cũ + 0,3, contrast/HSL riêng giữ nguyên',
      saiCong(cong) === 0, `sai ${saiCong(cong)}/40`);
    const gan = lo.map((p) => E.pasteEditsInto(p, clip, 'gan'));
    bao('B1 ĐỐI CHỨNG ĐỎ: cùng bộ soát trên kết quả GÁN (hành vi cũ) phải bắt ≥ 39/40 ảnh sai',
      saiCong(gan) >= 39, `bắt ${saiCong(gan)}/40`);

    /* B2 kẹp — đơn cực, lưỡng cực, dải lẻ (gamma), trường đi ké. */
    let dich = T.defaultParams();
    dich = dat(dich, 'color.exposure', 4.9);
    dich = dat(dich, 'color.temperature', -95);
    dich = dat(dich, 'levels.gamma', 3.9);
    dich = dat(dich, 'skin.freq_sep', 90);
    dich = dat(dich, 'reshape.brow_thick_lo_l', 95);
    dich = dat(dich, 'reshape.brow_thick_up_l', 95);
    let src = T.defaultParams();
    src = dat(src, 'color.exposure', 0.3);
    src = dat(src, 'color.temperature', -20);
    src = dat(src, 'levels.gamma', 1.5);
    src = dat(src, 'skin.freq_sep', 20);
    src = dat(src, 'reshape.brow_thick_lo_l', 10);
    src = dat(src, 'reshape.brow_thick_up_l', 10);
    const clip2 = E.snapshotEdits(src, ['color', 'portrait', 'reshape'], 'x', 'cong');
    const k2 = E.pasteEditsInto(dich, clip2);
    bao('B2 kẹp theo dải thanh: exp 4,9+0,3→5 · temp −95−20→−100 · gamma 3,9+0,5→4 · mịn da 90+20→100 · Thickness hai bờ 95+10→100',
      doc(k2, 'color.exposure') === 5 && doc(k2, 'color.temperature') === -100 && doc(k2, 'levels.gamma') === 4
        && doc(k2, 'skin.freq_sep') === 100 && doc(k2, 'reshape.brow_thick_lo_l') === 100 && doc(k2, 'reshape.brow_thick_up_l') === 100,
      `${doc(k2, 'color.exposure')} · ${doc(k2, 'color.temperature')} · ${doc(k2, 'levels.gamma')} · ${doc(k2, 'skin.freq_sep')} · ${doc(k2, 'reshape.brow_thick_up_l')}`);

    /* B3 nguồn ở mặc định ⇒ đích đứng yên, và KHÔNG sinh cây mới. */
    const rong = E.snapshotEdits(T.defaultParams(), E.DEFAULT_COPY_SECTIONS, 'x', 'cong');
    const coChinh = dat(dat(T.defaultParams(), 'color.contrast', 25), 'skin.freq_sep', 40);
    bao('B3 bảng chép toàn mặc định + cộng ⇒ trả về ĐÚNG đối tượng cũ (không bước undo rỗng)',
      E.pasteEditsInto(coChinh, rong) === coChinh);
    bao('B3b cùng bảng ấy + GÁN ⇒ đặt lại tab (hành vi cũ, đối chứng)',
      doc(E.pasteEditsInto(coChinh, rong, 'gan'), 'color.contrast') === 0);

    /* B4 trường không cộng được: nguồn đổi ⇒ gán; nguồn để mặc định ⇒ đích giữ. */
    let src4 = T.defaultParams();
    src4 = dat(src4, 'color.lut_path', '/luts/film.cube');
    src4 = dat(src4, 'makeup.lips.color', [0.1, 0.2, 0.7]);
    src4 = dat(src4, 'skin.grain_match', false);
    let dich4 = T.defaultParams();
    dich4 = dat(dich4, 'curve.rgb', [0, 0, 0.5, 0.6, 1, 1]);
    dich4 = dat(dich4, 'noise.grain_kind', 'digital');
    const k4 = E.pasteEditsInto(dich4, E.snapshotEdits(src4, ['color', 'lut', 'makeup', 'portrait'], 'x', 'cong'));
    bao('B4 không cộng được: LUT/màu son/công tắc nguồn ĐÃ ĐỔI ⇒ gán; đường cong/grain_kind nguồn để mặc định ⇒ đích giữ',
      doc(k4, 'color.lut_path') === '/luts/film.cube' && JSON.stringify(doc(k4, 'makeup.lips.color')) === '[0.1,0.2,0.7]'
        && doc(k4, 'skin.grain_match') === false && JSON.stringify(doc(k4, 'curve.rgb')) === '[0,0,0.5,0.6,1,1]'
        && doc(k4, 'noise.grain_kind') === 'digital');

    /* B5 nét cọ + per-face không bao giờ đi theo (cả hai chế độ). */
    const net = [{ id: 'h1', mode: 'spot', points: [[0.5, 0.5]], radius: 0.01 }];
    const dich5 = dat(T.defaultParams(), 'heal.strokes', net);
    const src5 = dat(dat(T.defaultParams(), 'heal.strokes', []), 'skin.freq_sep', 30);
    const k5 = E.pasteEditsInto(dich5, E.snapshotEdits(src5, ['portrait'], 'x', 'cong'));
    bao('B5 nét vá của ảnh đích còn nguyên sau dán cộng tab Chân dung', (doc(k5, 'heal.strokes') as any[])?.[0]?.id === 'h1' && doc(k5, 'skin.freq_sep') === 30);

    /* B6 IDENTITY: nhánh GÁN (mặc định, và bảng chép KHÔNG có trường cheDo) trùng bản sao hàm cũ. */
    const cu = (p: any, c: any) => {
      let n = p;
      for (const s of c.sections) { const v = c.values[s]; if (v) n = T.applySectionValues(n, s, v); }
      return n;
    };
    const duong = Object.keys(THANH_CONG);
    let lech = 0;
    for (let i = 0; i < 200; i += 1) {
      let a = T.defaultParams();
      let b = T.defaultParams();
      for (let k = 0; k < 12; k += 1) {
        const pa = duong[Math.floor(rnd() * duong.length)];
        const t = THANH_CONG[pa];
        a = dat(a, pa, tron(t.min + rnd() * (t.max - t.min)));
        const pb = duong[Math.floor(rnd() * duong.length)];
        const tb = THANH_CONG[pb];
        b = dat(b, pb, tron(tb.min + rnd() * (tb.max - tb.min)));
      }
      const c = E.snapshotEdits(a, E.COPYABLE_SECTIONS, 'x');
      const { cheDo: _bo, ...khongCheDo } = c;
      const moi1 = JSON.stringify(E.pasteEditsInto(b, c));
      const moi2 = JSON.stringify(E.pasteEditsInto(b, khongCheDo as any));
      const goc = JSON.stringify(cu(b, c));
      if (moi1 !== goc || moi2 !== goc) lech += 1;
    }
    bao('B6 IDENTITY: 200 cặp cây ngẫu nhiên × 7 tab — nhánh gán (mặc định / bảng chép cũ không cheDo) trùng hàm cũ từng byte',
      lech === 0, `lệch ${lech}/200`);

    const legacy = { ...dat(T.defaultParams(), 'color.contrast', 10), pipeline_version: 1 } as any;
    const k7 = E.pasteEditsInto(legacy, clip);
    bao('B7 dán cộng giữ phiên bản xử lý của ảnh đích (ảnh cũ không đổi công thức)', k7.pipeline_version === 1);

    const tt = D.tomTatCong(E.snapshotEdits(dat(dat(dat(T.defaultParams(), 'color.exposure', 0.3), 'color.temperature', 12), 'color.lut_path', '/a.cube'), ['color', 'lut'], 'x'));
    bao('B8 bản xem trước: Exposure +0,3 · Temp +12 · 1 mục gán',
      tt.cong.length === 2 && tt.cong[0].nhan === 'Temp' && tt.cong[0].delta === 12 && tt.cong[1].nhan === 'Exposure' && tt.cong[1].delta === 0.3 && tt.gan === 1,
      JSON.stringify(tt));

    const p9 = dat(T.defaultParams(), 'color.exposure', 4.8);
    bao('B9 lanChinhSua: thanh cộng phần chênh + kẹp; công tắc gán; không đổi ⇒ cùng đối tượng',
      doc(D.lanChinhSua(p9, 'color.exposure', 0, 0.5), 'color.exposure') === 5
        && doc(D.lanChinhSua(p9, 'skin.grain_match', true, false), 'skin.grain_match') === false
        && D.lanChinhSua(p9, 'color.exposure', 0.2, 0.2) === p9
        && D.lanChinhSua(p9, 'skin.grain_match', false, true) === p9);
    bao('B9b đường được lan: màu/HSL/makeup chung có; crop · nét cọ · per-face · subject không',
      D.laDuongDongLoat('color.exposure') && D.laDuongDongLoat('hsl.orange.hue') && D.laDuongDongLoat('makeup.lips.amount')
        && !D.laDuongDongLoat('crop.angle') && !D.laDuongDongLoat('heal.strokes') && !D.laDuongDongLoat('makeup.faces.0.lips.amount')
        && !D.laDuongDongLoat('makeup.faces') && !D.laDuongDongLoat('subject') && !D.laDuongDongLoat('background.spots'));
    const hai = E.pasteEditsInto(E.pasteEditsInto(T.defaultParams(), clip), clip);
    bao('B10 dán cộng HAI lần = cộng HAI lần (hợp đồng nói thẳng, không «thông minh» ngầm)', doc(hai, 'color.exposure') === 0.6);

    /* B11 — pha 2b: `cach = 'gan'` (gõ số / nhấp đúp) ⇒ thanh GÁN đúng số, kẹp theo dải, bất kể mốc trước. */
    bao('B11 lanChinhSua gán: 4,8 ← gõ 0,2 (mốc trước = mốc sau) ⇒ 0,2 · gõ 9 ⇒ kẹp 5 · đã đúng số ⇒ cùng đối tượng · mặc định vẫn cộng',
      doc(D.lanChinhSua(p9, 'color.exposure', 0.2, 0.2, 'gan'), 'color.exposure') === 0.2
        && doc(D.lanChinhSua(p9, 'color.exposure', 0, 9, 'gan'), 'color.exposure') === 5
        && D.lanChinhSua(p9, 'color.exposure', 0, 4.8, 'gan') === p9
        && doc(D.lanChinhSua(p9, 'color.exposure', 0.2, 0.4), 'color.exposure') === 5
        && doc(D.lanChinhSua(dat(T.defaultParams(), 'color.exposure', -1), 'color.exposure', 0.2, 0.4), 'color.exposure') === -0.8
        && doc(D.lanChinhSua(p9, 'skin.grain_match', true, false, 'gan'), 'skin.grain_match') === false);

    /* B12 — MỘT định nghĩa nhóm cho store/chip/menu/thanh «—». */
    bao('B12 nhomDongLoat: ảnh mở đứng đầu, không trùng, giữ thứ tự chọn; không ảnh mở ⇒ đúng lô chọn',
      JSON.stringify(D.nhomDongLoat(['b', 'a', 'c', 'b'], 'a')) === '["a","b","c"]'
        && JSON.stringify(D.nhomDongLoat(['b', 'c'], null)) === '["b","c"]'
        && JSON.stringify(D.nhomDongLoat([], 'a')) === '["a"]');

    /* B13 — bộ đo «—»: đúng/sai, đường không lan, bảng nhớ xoá khi MỘT ảnh khác đổi tham chiếu. */
    {
      const bo = D.taoBoDoLech();
      const e = (v: number) => dat(T.defaultParams(), 'color.exposure', v);
      const a = e(0.3);
      const b = e(0.3);
      const k1 = [a, b];
      const r1 = bo(e(0.3), k1, 'color.exposure');
      const r2 = bo(e(0.5), k1, 'color.exposure'); // ảnh mở lệch, các ảnh khác cùng số
      const b2 = e(0.9);
      const r3 = bo(e(0.3), [a, b2], 'color.exposure'); // mảng mới, một ảnh đổi ⇒ bảng nhớ phải xoá
      const r4 = bo(e(0.3), [a, b2], 'color.contrast');
      const r5 = bo(dat(e(0.3), 'crop.angle', 5), [a, b2], 'crop.angle');
      const r6 = bo(e(0.3), [], 'color.exposure');
      const r7 = bo(e(0.3), [a, b], 'color.exposure'); // quay lại hai ảnh cùng số ⇒ hết «—»
      bao('B13 taoBoDoLech: cùng số ⇒ không · ảnh mở lệch ⇒ «—» · ảnh khác đổi tham chiếu ⇒ đo lại · crop/nhóm rỗng ⇒ không',
        !r1 && r2 && r3 && !r4 && !r5 && !r6 && !r7, [r1, r2, r3, r4, r5, r6, r7].map(Number).join(''));
    }
  }

  /* ── C · STORE ───────────────────────────────────────────────────────────────────────────── */
  console.log('C · store: dán cộng, đích tường minh, chỉnh cùng lúc');
  const { useStore } = await import('../../src/store/useStore');
  const st = () => useStore.getState();
  {
    /* C0 — lỗi đo trên mã cũ (24/09): bước lô là việc ĐẦU TIÊN của phiên ⇒ ⌘Z im lặng. */
    st().addPhotos(['/c0/1.jpg', '/c0/2.jpg', '/c0/3.jpg']);
    const ids = st().photoIds;
    st().selectPhoto(ids[0]);
    useStore.setState({ editClipboard: E.snapshotEdits(dat(T.defaultParams(), 'color.exposure', 0.3), ['color'], 'x') } as any);
    st().toggleSelected(ids[1], true);
    st().toggleSelected(ids[2], true);
    const n0 = st().pasteEdits();
    st().undo();
    bao('C0 dán là việc đầu tiên của phiên ⇒ ⌘Z vẫn trả 2 ảnh về 0 (mốc «Open photo» dưới bước lô)',
      n0 === 2 && doc(st().photos[ids[1]].params, 'color.exposure') === 0 && doc(st().photos[ids[2]].params, 'color.exposure') === 0,
      `dán ${n0} · sau ⌘Z ${doc(st().photos[ids[1]].params, 'color.exposure')}`);
    st().removeAllPhotos();
  }
  {
    st().addPhotos(Array.from({ length: 8 }, (_, i) => `/c/IMG_${i}.jpg`));
    const ids = st().photoIds;
    st().selectPhoto(ids[0]);
    st().setParam('color.exposure' as any, 0.3 as any, 'commit');
    await Promise.resolve();
    st().copyEdits(['color'], 'cong');
    bao('C1 hộp Chép chọn «Cộng thêm» ⇒ bảng chép mang cheDo=cong + toast nói CỘNG',
      st().editClipboard?.cheDo === 'cong' && st().toasts.some((x) => /ADD on top/.test(x.text)));
    const rieng = [-1, 0.5, 1.2, 4.9, -0.35];
    for (let i = 1; i <= 5; i += 1) {
      st().selectPhoto(ids[i]);
      st().setParam('color.exposure' as any, rieng[i - 1] as any, 'commit');
      await Promise.resolve();
    }
    st().selectPhoto(ids[0]);
    st().clearSelection();
    for (const i of [1, 2, 3, 4, 5]) st().toggleSelected(ids[i], true);
    const truoc = st().history.length;
    let ghi = 0;
    const huy = useStore.subscribe(() => { ghi += 1; });
    const n = st().pasteEdits();
    huy();
    const a = st();
    const ky = rieng.map((v) => tron(Math.min(5, v + 0.3)));
    const thuc = [1, 2, 3, 4, 5].map((i) => doc(a.photos[ids[i]].params, 'color.exposure'));
    bao('C2 ⌘⇧V theo cheDo của bảng ⇒ 5 ảnh = riêng + 0,3 (4,9 kẹp 5)', n === 5 && JSON.stringify(thuc) === JSON.stringify(ky), thuc.join(','));
    bao('C2b MỘT bước undo lô nhãn «paste edits add», ≤ 4 lượt ghi store',
      a.history.length === truoc + 1 && a.history[a.historyIndex].label === 'paste edits add' && a.history[a.historyIndex].batch?.length === 5 && ghi <= 4,
      `hist+${a.history.length - truoc} nhãn=${a.history[a.historyIndex]?.label} ghi=${ghi}`);
    a.undo();
    bao('C2c ⌘Z trả cả 5 ảnh về số riêng', JSON.stringify([1, 2, 3, 4, 5].map((i) => doc(st().photos[ids[i]].params, 'color.exposure'))) === JSON.stringify(rieng));
    const nGan = st().pasteEdits('selected', 'gan');
    bao('C3 menu chọn GÁN tường minh trên bảng chép «cộng» ⇒ 5 ảnh = đúng 0,3',
      nGan === 5 && [1, 2, 3, 4, 5].every((i) => doc(st().photos[ids[i]].params, 'color.exposure') === 0.3)
        && st().history[st().historyIndex].label === 'paste edits');
    st().undo();
    const truocChon = st().selectedIds.slice();
    const n4 = st().pasteEdits([ids[6]], 'cong');
    bao('C4 đích tường minh (chuột phải ảnh ngoài lô) ⇒ chỉ ảnh đó đổi, lô chọn giữ nguyên',
      n4 === 1 && doc(st().photos[ids[6]].params, 'color.exposure') === 0.3 && doc(st().photos[ids[1]].params, 'color.exposure') === -1
        && JSON.stringify(st().selectedIds) === JSON.stringify(truocChon));
    st().undo();
    const n5 = st().pasteEdits('visible', 'cong');
    bao('C5 «Cộng thêm cho cả lô» ⇒ nhãn «sync edits add», 7 ảnh cộng; ẢNH NGUỒN bị bỏ qua (không thành 0,6)',
      n5 === 7 && st().history[st().historyIndex].label === 'sync edits add' && doc(st().photos[ids[0]].params, 'color.exposure') === 0.3
        && doc(st().photos[ids[7]].params, 'color.exposure') === 0.3,
      `n=${n5} · nguồn=${doc(st().photos[ids[0]].params, 'color.exposure')}`);
    st().undo();
    const h5 = st().history.length;
    const n5b = st().pasteEdits([ids[0]], 'cong');
    bao('C5b dán cộng CHỈ lên ảnh nguồn ⇒ 0 ảnh, không bước undo, toast nói đó là ảnh nguồn',
      n5b === 0 && st().history.length === h5 && doc(st().photos[ids[0]].params, 'color.exposure') === 0.3
        && st().toasts.some((x) => x.tone === 'warn' && /IMG_0\.jpg is the photo these edits were copied from/.test(x.text)));
    const n5c = st().pasteEdits([ids[0]], 'gan');
    bao('C5c GÁN lên ảnh nguồn vẫn như cũ (đã đúng số ⇒ 0 ảnh, nhánh paramsEqual)', n5c === 0 && st().history.length === h5);

    /* C6 — chỉnh cùng lúc TẮT (mặc định) ⇒ đường cũ: chỉ ảnh đang mở đổi, bước thường. */
    bao('C6a chỉnh cùng lúc mặc định TẮT', st().chinhDongLoat === false);
    st().selectPhoto(ids[0]);
    st().clearSelection(); // toggleSelected ĐẢO: lô 1..5 của C2 còn nguyên thì bật 1,2,3 là TẮT chúng
    for (const i of [1, 2, 3]) st().toggleSelected(ids[i], true);
    const truoc6 = [1, 2, 3].map((i) => st().photos[ids[i]].params);
    st().setParam('color.contrast' as any, 20 as any, 'commit');
    await Promise.resolve();
    bao('C6b TẮT: kéo contrast trên ảnh đang mở KHÔNG lan, bước undo thường (không batch)',
      [1, 2, 3].every((i, k) => st().photos[ids[i]].params === truoc6[k]) && !st().history[st().historyIndex].batch
        && st().history[st().historyIndex].label === 'color.contrast');

    /* C7 — BẬT: cú kéo 0→0,2→0,5 rồi nhả ⇒ các ảnh chọn cộng 0,5 vào số RIÊNG; một bước lô. */
    st().setChinhDongLoat(true);
    const riengC7 = [1, 2, 3].map((i) => doc(st().photos[ids[i]].params, 'color.exposure'));
    const exp0 = doc(st().photos[ids[0]].params, 'color.exposure');
    const truoc7 = st().history.length;
    st().setParam('color.exposure' as any, (exp0 + 0.2) as any, 'drag');
    const giuaKeo = [1, 2, 3].map((i) => doc(st().photos[ids[i]].params, 'color.exposure'));
    st().setParam('color.exposure' as any, (exp0 + 0.5) as any, 'drag');
    st().setParam('color.exposure' as any, (exp0 + 0.5) as any, 'commit');
    await Promise.resolve();
    const sau7 = [1, 2, 3].map((i) => doc(st().photos[ids[i]].params, 'color.exposure'));
    bao('C7a giữa cú kéo các ảnh kia đứng yên (không việc nặng lúc kéo)', JSON.stringify(giuaKeo) === JSON.stringify(riengC7));
    bao('C7b nhả tay ⇒ mỗi ảnh chọn = số riêng + 0,5 (kẹp)',
      JSON.stringify(sau7) === JSON.stringify(riengC7.map((v) => tron(Math.min(5, v + 0.5)))), `${riengC7.join(',')} → ${sau7.join(',')}`);
    const h7 = st().history[st().historyIndex];
    bao('C7c MỘT bước lô (ảnh đang mở + 3 ảnh), nhãn là đường thanh',
      st().history.length === truoc7 + 1 && h7.batch?.length === 4 && h7.label === 'color.exposure', `batch=${h7.batch?.length}`);
    st().undo();
    bao('C7d ⌘Z trả cả 4 ảnh về trước cú kéo',
      doc(st().photos[ids[0]].params, 'color.exposure') === exp0
        && JSON.stringify([1, 2, 3].map((i) => doc(st().photos[ids[i]].params, 'color.exposure'))) === JSON.stringify(riengC7));

    /* C8 — công tắc gán; crop & nét cọ không lan. */
    st().setParam('skin.grain_match' as any, false as any, 'commit');
    await Promise.resolve();
    bao('C8a công tắc (không cộng được) ⇒ GÁN sang cả lô', [1, 2, 3].every((i) => doc(st().photos[ids[i]].params, 'skin.grain_match') === false));
    const crop1 = st().photos[ids[1]].params;
    st().setParam('crop.angle' as any, 7 as any, 'commit');
    await Promise.resolve();
    st().setParam('heal.strokes' as any, [{ id: 'z', mode: 'spot', points: [[0.1, 0.1]], radius: 0.01 }] as any, 'commit');
    await Promise.resolve();
    bao('C8b crop.angle và heal.strokes KHÔNG lan (bố cục/nét cọ là của từng tấm)',
      st().photos[ids[1]].params === crop1 && !st().history[st().historyIndex].batch);

    /* C9 — Thickness: hai lượt ghi (bờ dưới + bờ trên đi ké) trong CÙNG một lượt sự kiện ⇒ MỘT bước. */
    const truoc9 = st().history.length;
    const lo9 = [1, 2, 3].map((i) => doc(st().photos[ids[i]].params, 'reshape.brow_thick_lo_l'));
    st().setParam('reshape.brow_thick_lo_l' as any, 30 as any, 'commit');
    st().setParam('reshape.brow_thick_up_l' as any, 30 as any, 'commit');
    await Promise.resolve();
    bao('C9 hai khoá một cú nhả ⇒ MỘT bước lô, ảnh kia cộng CẢ hai bờ',
      st().history.length === truoc9 + 1
        && [1, 2, 3].every((i, k) => doc(st().photos[ids[i]].params, 'reshape.brow_thick_lo_l') === lo9[k] + 30
          && doc(st().photos[ids[i]].params, 'reshape.brow_thick_up_l') === doc(st().photos[ids[i]].params, 'reshape.brow_thick_lo_l')),
      `hist+${st().history.length - truoc9}`);

    /* C9b/C9c — một khoá của cặp đi ké KHÔNG đổi ảnh nào khác (đã kịch dải) còn khoá kia có ⇒ vẫn
       MỘT bước, và ⌘Z rồi ⌘⇧Z trả ảnh chủ về ĐÚNG trạng thái sau cú nhả (bước lô đọc `after` của
       từng phần tử, không đọc `params`). Hai bờ lệch nhau chỉ có ở phiên cũ / preset tay — hiếm,
       nhưng là chỗ bước thường và bước lô gặp nhau trong cùng một lượt sự kiện. */
    const datAnh = (id: string, lo: number, up: number) => useStore.setState((s) => ({
      photos: { ...s.photos, [id]: { ...s.photos[id], params: dat(dat(s.photos[id].params, 'reshape.brow_thick_lo_r', lo), 'reshape.brow_thick_up_r', up) } },
    }));
    const haiBo = (id: string) => [doc(st().photos[id].params, 'reshape.brow_thick_lo_r'), doc(st().photos[id].params, 'reshape.brow_thick_up_r')].join('/');
    for (const [chieu, lo, up] of [['b', 100, 50], ['c', 50, 100]] as const) {
      datAnh(ids[0], 0, 0);
      for (const i of [1, 2, 3]) datAnh(ids[i], lo, up);
      const truocB = st().history.length;
      st().setParam('reshape.brow_thick_lo_r' as any, 20 as any, 'commit');
      st().setParam('reshape.brow_thick_up_r' as any, 20 as any, 'commit');
      await Promise.resolve();
      const mot = st().history.length === truocB + 1 && st().history[st().historyIndex].batch?.length === 4;
      const sauKeo = [ids[0], ids[1]].map(haiBo).join(' ');
      st().undo();
      const sauUndo = [ids[0], ids[1]].map(haiBo).join(' ');
      st().redo();
      const sauRedo = [ids[0], ids[1]].map(haiBo).join(' ');
      const kyKeo = `20/20 ${Math.min(100, lo + 20)}/${Math.min(100, up + 20)}`;
      bao(`C9${chieu} ${chieu === 'b' ? 'khoá ĐẦU' : 'khoá SAU'} không đổi ảnh khác ⇒ MỘT bước lô 4 ảnh; ⌘Z/⌘⇧Z trả đúng hai bờ ảnh chủ`,
        mot && sauKeo === kyKeo && sauUndo === `0/0 ${lo}/${up}` && sauRedo === kyKeo,
        `hist+${st().history.length - truocB} · kéo ${sauKeo} · ⌘Z ${sauUndo} · ⌘⇧Z ${sauRedo}`);
    }

    /* C10 — ảnh đã kịch dải không vào bước. */
    st().setParam('color.exposure' as any, 5 as any, 'commit');
    await Promise.resolve();
    const truoc10 = st().history.length;
    st().setParam('color.whites' as any, 0 as any, 'commit'); // không đổi gì trên ảnh kia
    await Promise.resolve();
    bao('C10 cú chỉnh không đổi ảnh nào khác ⇒ bước thường, không lô rỗng',
      st().history.length === truoc10 + 1 && !st().history[st().historyIndex].batch);
    st().setChinhDongLoat(false);
  }

  /* ── C11 · pha 2b trong store: `lechNhom` + `setParam(…, 'gan')` ─────────────────────────────── */
  {
    st().removeAllPhotos();
    st().addPhotos(Array.from({ length: 4 }, (_, i) => `/c11/IMG_${i}.jpg`));
    const ids = st().photoIds;
    const datAnh = (id: string, path: string, v: unknown) => useStore.setState((s) => ({
      photos: { ...s.photos, [id]: { ...s.photos[id], params: dat(s.photos[id].params, path, v) } },
    }));
    datAnh(ids[1], 'color.exposure', 0.5);
    datAnh(ids[1], 'crop.angle', 4);
    st().selectPhoto(ids[0]);
    st().clearSelection();
    st().toggleSelected(ids[1], true);
    st().toggleSelected(ids[2], true);
    const exp = (i: number) => doc(st().photos[ids[i]].params, 'color.exposure');
    const con = (i: number) => doc(st().photos[ids[i]].params, 'color.contrast');
    bao('C11a chế độ TẮT ⇒ không thanh nào «—» dù các ảnh chọn lệch nhau', !st().lechNhom('color.exposure'));
    st().setChinhDongLoat(true);
    bao('C11b BẬT: exposure lệch ⇒ «—» · contrast cùng số ⇒ không · crop.angle lệch nhưng không lan ⇒ không',
      st().lechNhom('color.exposure') && !st().lechNhom('color.contrast') && !st().lechNhom('crop.angle'));
    /* Giữa cú kéo: ảnh mở đã đổi, các ảnh kia chỉ đổi lúc nhả ⇒ so trên mốc ĐÃ CHỐT. Đối chứng: cùng
       bộ đo so trên tham số ĐANG KÉO sẽ nói «—» — đó là cái nhấp nháy mà mốc chốt chặn. */
    st().setParam('color.contrast' as any, 30 as any, 'drag');
    const giua = st().lechNhom('color.contrast');
    const doSong = D.taoBoDoLech()(st().photos[ids[0]].params, [1, 2].map((i) => st().photos[ids[i]].params), 'color.contrast');
    st().setParam('color.contrast' as any, 30 as any, 'commit');
    await Promise.resolve();
    bao('C11c thanh cùng số KHÔNG «—» giữa cú kéo (đối chứng: so trên tick kéo thì có) · nhả ⇒ cả nhóm +30, vẫn không «—»',
      !giua && doSong && [0, 1, 2].every((i) => con(i) === 30) && con(3) === 0 && !st().lechNhom('color.contrast'),
      `giữa=${giua} đốiChứng=${doSong} sau=${[0, 1, 2, 3].map(con).join(',')}`);
    const truocG = st().history.length;
    st().setParam('color.exposure' as any, 0.7 as any, 'commit', 'gan');
    await Promise.resolve();
    const hG = st().history[st().historyIndex];
    bao('C11d GÕ 0,7 (`gan`) ⇒ cả 3 ảnh nhóm = 0,7 (ảnh ngoài nhóm đứng yên), MỘT bước lô, hết «—»',
      [0, 1, 2].every((i) => exp(i) === 0.7) && exp(3) === 0 && st().history.length === truocG + 1 && hG.batch?.length === 3
        && !st().lechNhom('color.exposure'),
      `${[0, 1, 2, 3].map(exp).join(',')} · batch=${hG.batch?.length}`);
    st().undo();
    bao('C11e ⌘Z ⇒ 0 · 0,5 · 0 như trước, «—» trở lại', exp(0) === 0 && exp(1) === 0.5 && exp(2) === 0 && st().lechNhom('color.exposure'));
    st().setParam('color.exposure' as any, 0 as any, 'commit', 'gan');
    await Promise.resolve();
    bao('C11f gán ĐÚNG số ảnh mở đang có (mốc trước = mốc sau) ⇒ ảnh lệch vẫn về số ấy — cộng thì 0 phần chênh, không đổi gì',
      [0, 1, 2].every((i) => exp(i) === 0) && st().history[st().historyIndex].batch?.length === 2);
    st().undo();
    st().setChinhDongLoat(false);
    const truocT = st().historyIndex; // sau ⌘Z còn một bước «làm lại» ⇒ đếm theo chỉ số, không theo độ dài
    st().setParam('color.exposure' as any, 0.2 as any, 'commit', 'gan');
    await Promise.resolve();
    bao('C11g TẮT + `gan` ⇒ đúng đường cũ: chỉ ảnh mở đổi, bước thường',
      exp(0) === 0.2 && exp(1) === 0.5 && exp(2) === 0 && st().historyIndex === truocT + 1 && !st().history[st().historyIndex].batch
        && st().history[st().historyIndex].label === 'color.exposure');
    st().removeAllPhotos();
  }

  /* ── D · UI ──────────────────────────────────────────────────────────────────────────────── */
  console.log('D · UI: hộp Chép «Khi dán», menu chuột phải dải phim, chip chỉnh cùng lúc');
  {
    const React = await import('react');
    const { act } = React;
    const { createRoot } = await import('react-dom/client');
    const { CopyEditsDialog } = await import('../../src/components/CopyEditsDialog');
    const { Filmstrip } = await import('../../src/components/Filmstrip');

    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    let nhan: any = null;
    const params = dat(T.defaultParams(), 'color.exposure', 0.3);
    await act(async () => {
      root.render(React.createElement(CopyEditsDialog, { open: true, onClose() {}, params, sourceName: 'mau.jpg', onCopy: (s: any, c: any) => { nhan = { s, c }; } }));
    });
    const nut = (chu: string) => Array.from(document.querySelectorAll('button')).find((b) => b.textContent?.trim() === chu) as HTMLButtonElement | undefined;
    const gan = nut('Set values');
    const cong = nut('Add on top');
    bao('D1a hộp Chép có rãnh «Khi dán», mặc định «Set values» (gán = hành vi cũ)',
      !!gan && !!cong && gan.getAttribute('aria-pressed') === 'true' && cong.getAttribute('aria-pressed') === 'false');
    await act(async () => { bamTrai(win, cong!); });
    const xemTruoc = document.body.textContent ?? '';
    bao('D1b chọn «Add on top» ⇒ bản xem trước «Exposure +0.3» hiện ngay trong hộp', /Exposure \+0\.3/.test(xemTruoc));
    const chep = Array.from(document.querySelectorAll('button')).find((b) => /^Copy \d+ tabs$/.test(b.textContent?.trim() ?? ''));
    await act(async () => { bamTrai(win, chep!); });
    bao('D1c bấm Chép ⇒ onCopy nhận cheDo=cong', nhan?.c === 'cong' && nhan.s.includes('color'), JSON.stringify(nhan));
    await act(async () => { I18N.setLang('vi'); });
    const vi = document.body.textContent ?? '';
    bao('D1d tiếng Việt: «Khi dán» · «Gán giá trị» · «Cộng thêm» từ mảnh i18n.retouch',
      /Khi dán/.test(vi) && /Gán giá trị/.test(vi) && /Cộng thêm/.test(vi));
    await act(async () => { I18N.setLang('en'); });
    await act(async () => { root.unmount(); });
    host.remove();

    /* Dải phim thật + store thật. */
    st().removeAllPhotos();
    st().addPhotos(Array.from({ length: 5 }, (_, i) => `/d/IMG_${i}.jpg`));
    const ids = st().photoIds;
    st().selectPhoto(ids[0]);
    st().setParam('color.exposure' as any, 0.3 as any, 'commit');
    await Promise.resolve();
    st().copyEdits(['color'], 'gan');
    st().clearSelection();
    st().toggleSelected(ids[1], true);
    st().toggleSelected(ids[2], true);
    st().selectPhoto(ids[3]);
    st().setParam('color.exposure' as any, -1 as any, 'commit');
    await Promise.resolve();
    st().selectPhoto(ids[0]);
    const host2 = document.createElement('div');
    document.body.appendChild(host2);
    const root2 = createRoot(host2);
    const ve = () => act(async () => {
      const s = st();
      root2.render(React.createElement(Filmstrip, {
        photos: s.photoIds.map((id) => s.photos[id]),
        photoId: s.photoId,
        selectedIds: s.selectedIds,
        onSelect() {},
        onCopyEdits() {},
      }));
    });
    await ve();
    const o = (id: string) => host2.querySelector(`[data-anh-id="${CSS.escape(id)}"]`)!;
    await act(async () => { chuotPhai(win, o(ids[1]).querySelector('button')!, { clientX: 100, clientY: 100 }); });
    const menu = document.querySelector('[role="dialog"][aria-label="Photo actions"]');
    bao('D2a chuột phải ô ảnh trong lô ⇒ menu «Photo actions» mở, có «Add edits on top of 2 photos» + «all 4 shown» (bỏ ảnh nguồn)',
      !!menu && /Add edits on top of 2 photos/.test(menu.textContent ?? '') && /Exposure \+0\.3/.test(menu.textContent ?? '')
        && /Add on top of all 4 shown/.test(menu.textContent ?? ''), menu?.textContent ?? '');
    await act(async () => { bamTrai(win, menu!.querySelector('[data-dan-cong]')!); });
    bao('D2b bấm «Dán cộng thêm» ⇒ 2 ảnh trong lô = 0,3 (từ 0), menu đóng',
      doc(st().photos[ids[1]].params, 'color.exposure') === 0.3 && doc(st().photos[ids[2]].params, 'color.exposure') === 0.3
        && !document.querySelector('[aria-label="Photo actions"]'));
    await ve();
    await act(async () => { chuotPhai(win, o(ids[3]).querySelector('button')!, { clientX: 100, clientY: 100 }); });
    const menu2 = document.querySelector('[role="dialog"][aria-label="Photo actions"]');
    bao('D2c chuột phải ảnh NGOÀI lô ⇒ đích là riêng ảnh đó («Add edits on top»)', !!menu2 && /Add edits on top(?! of)/.test(menu2.textContent ?? ''));
    await act(async () => { bamTrai(win, menu2!.querySelector('[data-dan-cong]')!); });
    bao('D2d ảnh ngoài lô: −1 + 0,3 = −0,7; ảnh trong lô không bị cộng lần hai',
      doc(st().photos[ids[3]].params, 'color.exposure') === -0.7 && doc(st().photos[ids[1]].params, 'color.exposure') === 0.3);
    await ve();
    await act(async () => { chuotPhai(win, o(ids[0]).querySelector('button')!, { clientX: 100, clientY: 100 }); });
    const muc0 = document.querySelector('[aria-label="Photo actions"] [data-dan-cong]') as HTMLButtonElement | null;
    bao('D2g chuột phải ẢNH NGUỒN ⇒ «Add edits on top» tắt, tooltip nói đó là ảnh nguồn',
      !!muc0 && muc0.disabled && /copied from/.test(muc0.title));
    await act(async () => { win.document.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
    /* D2h — chip dán trên dải phim đếm ảnh THẬT được cộng: lô chọn {nguồn, 1, 2} ⇒ «Add to 2». */
    await act(async () => {
      useStore.setState((s) => ({ editClipboard: { ...s.editClipboard!, cheDo: 'cong' } }));
      st().toggleSelected(ids[0], true);
    });
    await ve();
    const chipDan = Array.from(host2.querySelectorAll('button')).find((b) => /^Add to \d+$/.test(b.textContent?.trim() ?? ''));
    bao('D2h lô chọn có ảnh nguồn + bảng «cộng» ⇒ chip «Add to 2» (không phải 3)', chipDan?.textContent?.trim() === 'Add to 2', chipDan?.textContent ?? 'không thấy chip');
    await act(async () => {
      st().toggleSelected(ids[0], true);
      useStore.setState((s) => ({ editClipboard: { ...s.editClipboard!, cheDo: 'gan' } }));
    });
    /* D2e — chip «Đồng bộ cả n» LUÔN gán, kể cả khi bảng chép mang cách dán «cộng»: nó hứa «mọi
       ảnh cùng bộ số» (tooltip), và ảnh nguồn đang hiện không được bị cộng lần hai. */
    await act(async () => { useStore.setState((s) => ({ editClipboard: { ...s.editClipboard!, cheDo: 'cong' } })); });
    await ve();
    const truocDongBo = st().historyIndex;
    await act(async () => { bamTrai(win, host2.querySelector('[data-dong-bo-lo]')!); });
    bao('D2e bảng chép «cộng» + chip «Sync all 5» ⇒ GÁN: cả 5 ảnh đúng 0,3 (nguồn không thành 0,6), nhãn «sync edits»',
      ids.every((id) => doc(st().photos[id].params, 'color.exposure') === 0.3) && st().history[st().historyIndex].label === 'sync edits',
      ids.map((id) => doc(st().photos[id].params, 'color.exposure')).join(','));
    await act(async () => { st().undo(); });
    bao('D2f ⌘Z trả lô về trước đồng bộ', st().historyIndex === truocDongBo && doc(st().photos[ids[3]].params, 'color.exposure') === -0.7);
    await ve();
    await act(async () => { chuotPhai(win, o(ids[1]).querySelector('button')!, { clientX: 100, clientY: 100 }); });
    await act(async () => { bamTrai(win, document.querySelector('[data-dong-loat]')!); });
    await ve();
    const chip = host2.querySelector('[data-chip-dong-loat]');
    bao('D3a bật «Edit 3 photos together» ⇒ store bật + chip «Editing 3 together» THAY chip «2 selected» (không thêm bề ngang)',
      st().chinhDongLoat && !!chip && /Editing 3 together/.test(chip.textContent ?? '') && !/2 selected/.test(host2.textContent ?? ''),
      chip?.textContent ?? '');
    await act(async () => { bamTrai(win, chip!); });
    await ve();
    bao('D3b bấm chip ⇒ tắt chế độ, lô chọn GIỮ, chip «2 selected» trở lại',
      !st().chinhDongLoat && !host2.querySelector('[data-chip-dong-loat]') && st().selectedIds.length === 2 && /2 selected/.test(host2.textContent ?? ''));
    /* D3c — chuột phải CHỖ TRỐNG của dải (không phải ô ảnh) ⇒ không menu, không nuốt menu hệ thống. */
    let chan = false;
    const nghe = (e: Event) => { chan = e.defaultPrevented; };
    win.addEventListener('contextmenu', nghe);
    await act(async () => { chuotPhai(win, host2.firstElementChild!, { clientX: 5, clientY: 5 }); });
    win.removeEventListener('contextmenu', nghe);
    bao('D3c chuột phải chỗ trống của dải ⇒ không mở menu, không chặn menu hệ thống',
      !document.querySelector('[aria-label="Photo actions"]') && !chan);
    await act(async () => { chuotPhai(win, o(ids[4]).querySelector('button')!, { clientX: 100, clientY: 100 }); });
    const nutDong = document.querySelector('[data-dong-loat]') as HTMLButtonElement | null;
    bao('D3d mục «chỉnh cùng lúc» bật được khi có lô (ảnh mở + 2 ảnh chọn)', !!nutDong && !nutDong.disabled && /Edit 3 photos together/.test(nutDong.textContent ?? ''));
    await act(async () => { root2.unmount(); });
    host2.remove();
  }

  /* ── E · PHA 2b — THANH «—» TRÊN APP THẬT ────────────────────────────────────────────────────── */
  console.log('E · pha 2b: thanh «—» khi nhóm lệch nhau (App thật, store thật)');
  {
    const React = await import('react');
    const { act } = React;
    const { createRoot } = await import('react-dom/client');
    const { App } = await import('../../src/App');
    /* Engine «đứng yên» — gate đo GIAO DIỆN; trả lời rỗng hợp lệ để cây React sống (khuôn check:uxui). */
    const fetchCu = g.fetch;
    g.fetch = async (url: string) => ({
      ok: true, status: 200, statusText: 'OK', headers: { get: () => null },
      blob: async () => ({ size: 0, type: 'image/jpeg' }),
      json: async () => (String(url).includes('/presets') ? { presets: [], dir: '/tmp' } : {}),
      text: async () => '', arrayBuffer: async () => new ArrayBuffer(0), body: null, url: String(url),
    });
    g.window.fetch = g.fetch;

    st().removeAllPhotos();
    st().setChinhDongLoat(false);
    st().addPhotos(Array.from({ length: 3 }, (_, i) => `/e/IMG_${i}.jpg`));
    const ids = st().photoIds;
    const datAnh = (id: string, path: string, v: unknown) => useStore.setState((s) => ({
      photos: { ...s.photos, [id]: { ...s.photos[id], params: dat(s.photos[id].params, path, v) } },
    }));
    datAnh(ids[1], 'color.exposure', 0.5);
    st().selectPhoto(ids[0]);
    st().setSection('color');
    st().clearSelection();
    st().toggleSelected(ids[1], true);
    st().toggleSelected(ids[2], true);

    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () => { root.render(React.createElement(App)); });
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    const o = (nhan: string) => host.querySelector(`[role="button"][aria-label="Edit ${nhan}"]`) as HTMLElement | null;
    const thanh = (nhan: string) => host.querySelector(`input[type="range"][aria-label="${nhan}"]`) as HTMLInputElement | null;
    const exp = (i: number) => doc(st().photos[ids[i]].params, 'color.exposure');

    bao('E1 chế độ TẮT, ảnh chọn lệch nhau ⇒ Exposure hiện số của ảnh mở «0.00 EV», không «—» nào trên panel',
      o('Exposure')?.textContent === '0.00 EV' && !host.querySelector('[data-lech]'), o('Exposure')?.textContent ?? 'không thấy ô');
    await act(async () => { st().setChinhDongLoat(true); });
    const oE = o('Exposure');
    bao('E2 BẬT ⇒ Exposure «—» + câu giải thích nói cả hai hợp đồng + số ảnh; Contrast (cùng số) vẫn hiện «0»',
      oE?.textContent === '—' && oE.hasAttribute('data-lech') && /Photos differ here\. Dragging adds the change to all 3; typing a value or double-clicking sets them all\./.test(oE.title)
        && o('Contrast')?.textContent === '0' && !o('Contrast')?.hasAttribute('data-lech'),
      `${oE?.textContent} · ${oE?.title}`);

    /* E3 — GÕ SỐ vào ô «—»: ô mở RỖNG (placeholder «—»), Enter ⇒ cả nhóm nhận đúng số, một bước lô. */
    await act(async () => { bamTrai(win, o('Exposure')!); });
    const oGo = host.querySelector('input[aria-label="Exposure value"]') as HTMLInputElement | null;
    const rongVaGach = !!oGo && oGo.value === '' && oGo.placeholder === '—';
    await act(async () => { goInput(win, oGo!, '0.25'); });
    await act(async () => { goPhim(win, host.querySelector('input[aria-label="Exposure value"]')!, 'Enter'); });
    const hE3 = st().history[st().historyIndex];
    /* Việc đầu tiên của phiên ⇒ dưới bước lô có mốc «Open photo» (C0) — nên soi bước ĐỈNH, và E4 soi
       rằng MỘT ⌘Z trả đủ cả nhóm. */
    bao('E3 bấm ô «—» ⇒ ô gõ rỗng (placeholder «—»); gõ 0.25 ⏎ ⇒ cả 3 ảnh = 0,25, bước đỉnh là MỘT bước lô 3 ảnh, ô về «+0.25 EV»',
      rongVaGach && [0, 1, 2].every((i) => exp(i) === 0.25) && hE3.batch?.length === 3 && hE3.label === 'color.exposure'
        && o('Exposure')?.textContent === '+0.25 EV',
      `rỗng=${rongVaGach} · ${[0, 1, 2].map(exp).join(',')} · batch=${hE3.batch?.length} · ô=${o('Exposure')?.textContent}`);
    await act(async () => { st().undo(); });
    bao('E4 ⌘Z ⇒ 0 · 0,5 · 0 và ô trở lại «—»', exp(0) === 0 && exp(1) === 0.5 && exp(2) === 0 && o('Exposure')?.textContent === '—');

    /* E5 — NHẤP ĐÚP thanh (chuỗi chuột thật: hai cú bấm + dblclick) ⇒ cả nhóm về mặc định. */
    await act(async () => { nhayDup(win, thanh('Exposure')!); });
    bao('E5 nhấp đúp thanh «—» ⇒ cả 3 ảnh về mặc định 0 (không phải cộng 0 − 0 = 0 phần chênh), ô «0.00 EV»',
      [0, 1, 2].every((i) => exp(i) === 0) && o('Exposure')?.textContent === '0.00 EV', [0, 1, 2].map(exp).join(','));
    await act(async () => { st().undo(); });

    /* E6 — KÉO một thanh ĐANG cùng số: giữa cú kéo ô hiện số đang kéo (không nhấp nháy «—»); nhả ⇒ cộng. */
    const tC = thanh('Contrast')!;
    await act(async () => { tC.dispatchEvent(new win.PointerEvent('pointerdown', { bubbles: true, pointerId: 1 })); });
    await act(async () => { goInput(win, tC, '30'); });
    const giuaKeo = o('Contrast')?.textContent;
    const giuaLech = o('Contrast')?.hasAttribute('data-lech');
    await act(async () => { thanh('Contrast')!.dispatchEvent(new win.PointerEvent('pointerup', { bubbles: true, pointerId: 1 })); });
    const con = (i: number) => doc(st().photos[ids[i]].params, 'color.contrast');
    bao('E6 kéo Contrast 0→30: giữa cú kéo ô «+30» (không «—») · nhả ⇒ cả 3 ảnh = 30, Exposure vẫn «—»',
      giuaKeo === '+30' && !giuaLech && [0, 1, 2].every((i) => con(i) === 30) && o('Exposure')?.textContent === '—',
      `giữa=${giuaKeo} · ${[0, 1, 2].map(con).join(',')}`);
    /* E6b — KÉO trên thanh «—» = cộng phần chênh (giữ lệch). */
    const tE = thanh('Exposure')!;
    await act(async () => { tE.dispatchEvent(new win.PointerEvent('pointerdown', { bubbles: true, pointerId: 1 })); });
    await act(async () => { goInput(win, tE, '0.3'); });
    const giuaE = o('Exposure')?.textContent;
    await act(async () => { thanh('Exposure')!.dispatchEvent(new win.PointerEvent('pointerup', { bubbles: true, pointerId: 1 })); });
    bao('E6b kéo thanh «—» +0,3 ⇒ mỗi ảnh cộng 0,3 vào số RIÊNG (0,3 · 0,8 · 0,3), ô vẫn «—» cả lúc kéo lẫn sau',
      giuaE === '—' && exp(0) === 0.3 && exp(1) === 0.8 && exp(2) === 0.3 && o('Exposure')?.textContent === '—',
      `giữa=${giuaE} · ${[0, 1, 2].map(exp).join(',')}`);

    /* E7 — ĐẶT LẠI NHÓM «Tone» khi Exposure lệch ⇒ mọi ảnh về mặc định. */
    const nutDatLai = host.querySelector('button[aria-label="Reset Tone"]') as HTMLButtonElement | null;
    await act(async () => { bamTrai(win, nutDatLai!); });
    bao('E7 nút Đặt lại nhóm Tone ⇒ cả 3 ảnh Exposure 0 + Contrast 0 (gán, không cộng phần chênh)',
      !!nutDatLai && [0, 1, 2].every((i) => exp(i) === 0 && con(i) === 0), `${[0, 1, 2].map(exp).join(',')} / ${[0, 1, 2].map(con).join(',')}`);
    await act(async () => { st().undo(); });

    /* E8 — THƯỚC RĂNG CƯA (White Balance · ValueSlider): ảnh mở ĐÃ ở mặc định mà ảnh khác lệch ⇒ nhấp
       đúp vẫn phải kéo cả nhóm về mặc định (luật cũ «đã ở gốc thì thôi» bỏ sót đúng ca này). */
    await act(async () => { datAnh(ids[2], 'color.temperature', 20); });
    const oTemp = o('Temp');
    const thuoc = host.querySelector('[role="slider"][aria-label="Temp"]') as HTMLElement | null;
    const temp = (i: number) => doc(st().photos[ids[i]].params, 'color.temperature');
    const gachTemp = oTemp?.textContent === '—';
    await act(async () => { thuoc!.dispatchEvent(new win.MouseEvent('dblclick', { bubbles: true })); });
    bao('E8 Temp (thước) «—» · nhấp đúp khi ảnh mở đã ở 0 ⇒ ảnh lệch (20) cũng về 0, ô hết «—»',
      gachTemp && [0, 1, 2].every((i) => temp(i) === 0) && o('Temp')?.textContent === '0',
      `gạch=${gachTemp} · ${[0, 1, 2].map(temp).join(',')}`);

    /* E9 — CẶP L/R (tab Reshape): mỗi bên một ô «—» riêng; nhấp đúp ⇒ cả hai bên của cả nhóm về 0. */
    await act(async () => { datAnh(ids[1], 'reshape.jaw_l', 12); st().setSection('reshape'); });
    await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
    const jawL = thanh('Jaw left');
    const jawR = thanh('Jaw right');
    const chuBen = (el: Element | null) => el?.parentElement?.querySelector('.text-mono')?.textContent;
    const benL = chuBen(jawL);
    const benR = chuBen(jawR);
    const dataL = !!jawL?.hasAttribute('data-lech');
    const dataR = !!jawR?.hasAttribute('data-lech');
    await act(async () => { jawL!.dispatchEvent(new win.MouseEvent('dblclick', { bubbles: true })); });
    const jaw = (i: number) => doc(st().photos[ids[i]].params, 'reshape.jaw_l');
    bao('E9 cặp Jaw: bên L lệch ⇒ «—» + data-lech, bên R cùng số ⇒ «0»; nhấp đúp ⇒ jaw_l cả nhóm về 0, hết «—»',
      benL === '—' && dataL && benR === '0' && !dataR && [0, 1, 2].every((i) => jaw(i) === 0) && chuBen(thanh('Jaw left')) === '0',
      `L=${benL} R=${benR} · ${[0, 1, 2].map(jaw).join(',')}`);

    /* E10 — TẮT chế độ ⇒ không còn «—» nào dù nhóm vẫn lệch (IDENTITY của vỏ panel). */
    await act(async () => { datAnh(ids[1], 'reshape.jaw_l', 12); st().setSection('color'); });
    await act(async () => { st().setChinhDongLoat(false); });
    const soMo = `${exp(0) > 0 ? '+' : ''}${exp(0).toFixed(2)} EV`;
    bao('E10 TẮT ⇒ 0 phần tử data-lech dù nhóm vẫn lệch, Exposure hiện số ảnh mở',
      exp(1) !== exp(0) && !host.querySelector('[data-lech]') && o('Exposure')?.textContent === soMo,
      `${o('Exposure')?.textContent} (ảnh mở ${soMo}, ảnh 2 ${exp(1)})`);

    await act(async () => { root.unmount(); });
    host.remove();
    g.fetch = fetchCu;
    g.window.fetch = fetchCu;

    /* E11 — GHIM MÃ NGUỒN hai wrapper bọc `set` (dựng trong jsdom cần ảnh ≥ 2 mặt thật nên ghim chữ,
       như A4): per-face BỎ `nhom` (thanh per-face không được «—» theo bộ chung của nhóm) và chuyển
       tiếp `cach`; Thickness (đi ké) chuyển tiếp `cach` cho cả hai bờ. Thiếu chuyển tiếp ⇒ gõ số trên
       hai chỗ ấy rơi về «cộng» im lặng. */
    const makeup = readFileSync(join(APP, 'src/components/panels/MakeupPanel.tsx'), 'utf8');
    const reshape = readFileSync(join(APP, 'src/components/panels/ReshapePanel.tsx'), 'utf8');
    const than = makeup.slice(makeup.indexOf('function useFaceScopedCtx'), makeup.indexOf('function FaceStrip'));
    bao('E11 per-face bỏ `nhom` + chuyển tiếp `cach` (2 chỗ); Thickness chuyển tiếp `cach` cho cả hai bờ',
      /\n\s+nhom: undefined,/.test(than) && (than.match(/ctx\.set\(.*, value, phase, cach\);/g) ?? []).length === 2
        && (reshape.match(/ctx\.set\((?:path|twin), value, phase, cach\)/g) ?? []).length === 2);
  }

  console.log(`\n${hong === 0 ? '✓' : '✗'} check:retouch:dan-tuong-doi — ${so - hong}/${so} phép`);
  if (hong > 0) process.exitCode = 1;
}
