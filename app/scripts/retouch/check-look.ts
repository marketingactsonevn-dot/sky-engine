/**
 * ════════════════════════════════════════════════════════════════════════════════════════════════
 * GATE LOOK — ba «look» trang điểm một chạm (mục S6-look, 08/09) · `npm run check:look`
 * ════════════════════════════════════════════════════════════════════════════════════════════════
 *
 * VÌ SAO GATE NÀY TỒN TẠI, VÀ VÌ SAO NÓ KHÔNG DÁM HỨA QUÁ.
 *
 * A look is a table of NUMBERS. The machine CANNOT prove «Tự nhiên looks natural» — that is for Boss's
 * eyes, and the numbers in use are a NEW set, not the set approved earlier (whose spec no longer exists).
 * What this gate can guard is four MECHANICAL failure classes, each of which has really happened in
 * this repo:
 *
 *   · GÕ SAI KHOÁ ⇒ thanh im lặng. `makeup.lip.amount` (thiếu chữ s) biên dịch trót lọt vì số đến
 *     từ .json — TypeScript không kiểm «thừa khoá» cho kiểu suy ra từ JSON. Đúng lớp lỗi «ghi vào
 *     hư không» đã nuốt 24 thanh HSL trước khi `writeParam` được sửa.
 *   · HAI BẢNG SỐ TRÔI KHỎI NHAU. Bộ số này có HAI người đọc: app và `test_makeup_looks.py`. Gate
 *     đòi cả hai đọc CÙNG một file .json, không có bản chép nào.
 *   · LOOK ĂN LAN SANG THỨ KHÔNG PHẢI CỦA NÓ. Nhuộm tóc, lens, công tắc so-sánh `makeup.enabled`
 *     và mảng bộ-riêng-từng-mặt `makeup.faces` phải sống sót qua mọi cú bấm look.
 *   · TRANG ĐIỂM NHẦM NGƯỜI. Đang tinh chỉnh riêng «Người 2» mà look rơi vào bộ chung là hỏng cả
 *     hai người cùng lúc.
 *
 * ────────────────────────────────────────────────────────────────────────────────────────────────
 * MƯỜI PHÉP
 * ────────────────────────────────────────────────────────────────────────────────────────────────
 *   L-00  ĐỐI CHỨNG DƯƠNG — máy đo phải bắt được CHÍNH CÁI MỒI CỦA MÌNH. Dựng một look hỏng đủ
 *         kiểu (khoá gõ sai · giá trị ngoài biên · chạm `hair` · trùng bộ số) rồi đòi từng hàm
 *         kiểm ở dưới trả về lỗi. Thiếu phép này thì một hàm kiểm viết sai thành «luôn luôn
 *         đúng» sẽ cho cả gate màu xanh — loại gate nguy hiểm nhất trong kho.
 *   L-01  MỌI KHOÁ LÀ ĐƯỜNG THẬT, VÀ NẰM TRONG PHẠM VI TAB MAKEUP. Tra từng khoá vào cây
 *         `defaultParams()` (mirror `params.py`) và vào `sectionFieldPaths('makeup')`.
 *   L-02  MỌI GIÁ TRỊ HỢP LỆ: số thì 0..100 và cùng kiểu với mặc định; chuỗi thì thuộc tập giá
 *         trị của trường ấy (và chính mặc định của TEMPLATE phải nằm trong tập — bắt tập giá trị
 *         trôi khỏi `types.ts`).
 *   L-03  CẢ BA LOOK GHI CÙNG MỘT BỘ KHOÁ. Look bỏ trống một khoá = kết quả phụ thuộc thứ người
 *         dùng vừa nghịch ⇒ một cú bấm không đoán trước được.
 *   L-04  LOOK CÓ TÁC DỤNG: áp lên cây mặc định phải đổi ≥ 6 đường lá. Look rỗng ⇒ ĐỎ.
 *   L-05  BA LOOK KHÁC NHAU ĐÔI MỘT, và đúng ba mã `natural`/`office`/`evening`.
 *   L-06  BA BẬC TĂNG DẦN: tổng biên độ natural < office < evening.
 *   L-07  KHÔNG LOOK NÀO CHẠM `makeup.enabled` · `makeup.hair.*` · `makeup.lens.*` · `makeup.faces`.
 *   L-08  BA NHÃN CÓ BẢN VIỆT trong từ điển. `t(look.label)` gọi qua BIẾN nên `check:i18n:keys`
 *         (chỉ quét chuỗi literal) không với tới — chỗ canh là đây.
 *   L-09  STORE, ĐƯỜNG BỘ CHUNG: một cú bấm = MỘT bước undo · nhuộm tóc/lens/công tắc/faces sống
 *         sót từng bit · bấm lại đúng look đang dùng KHÔNG đẻ bước rỗng.
 *   L-10  STORE, ĐƯỜNG PER-FACE: bấm look khi đang chọn «Người 2» thì số rơi vào entry riêng của
 *         mặt index 1, và BỘ CHUNG không đổi một bit. Đối chứng: cùng cú bấm với `faceIndex=null`
 *         thì ngược lại — bộ chung đổi, `faces` rỗng nguyên.
 *
 * ĐỐI CHỨNG ĐỎ ĐÃ CHẠY THẬT (08/09): đổi `makeup.lips.amount` → `makeup.lip.amount` trong
 * `looks.makeup.json` ⇒ L-01 và L-03/L-04 đỏ; hoàn nguyên ⇒ xanh lại.
 *
 * Chạy: node scripts/retouch/run-vite.mjs scripts/retouch/check-look.ts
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
g.fetch = async () => { throw new Error('no network'); };
g.window.fetch = g.fetch;
g.localStorage = g.window.localStorage;
void win;

import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const APP = resolve(HERE, '..', '..');

let passed = 0;
let failed = 0;
function check(name: string, ok: boolean, detail = ''): void {
  if (ok) { passed += 1; console.log(`  ✓ ${name}${detail ? ' — ' + detail : ''}`); }
  else { failed += 1; console.log(`  ✗ ${name}${detail ? ' — ' + detail : ''}`); }
}

/** Một bảng số look như gate nhìn thấy — cố ý LỎNG hơn `MakeupLook` để nhận cả look hỏng của L-00. */
interface LookThu {
  id: string;
  label: string;
  values: Record<string, number | string>;
}

/**
 * TẬP GIÁ TRỊ của các trường CHUỖI mà look được phép ghi.
 *
 * Chép tay từ `LipStyle` / `LipFinish` bên `lib/types.ts` — kiểu TypeScript bị xoá sạch lúc chạy
 * nên không đọc được bằng mã. Chống trôi bằng cách khác, ở L-02: chính GIÁ TRỊ MẶC ĐỊNH của
 * TEMPLATE phải nằm trong tập. Ai đổi tên một finish bên `types.ts` mà quên bảng này thì mặc định
 * mới sẽ không nằm trong tập cũ ⇒ ĐỎ.
 */
const TAP_CHUOI: Record<string, readonly string[]> = {
  'makeup.lips.style': ['full', 'ombre'],
  'makeup.lips.finish': ['tint', 'matte', 'gloss', 'velvet'],
};

/** Bốn nhánh cấm — đọc từ chính module app để gate và app không giữ hai danh sách. */
let CAM: readonly string[] = [];

/** Đọc một đường nhiều đoạn trong cây params. `undefined` = đường không tồn tại. */
function docSau(root: unknown, path: string): unknown {
  let node: any = root;
  for (const seg of path.split('.')) {
    if (node === null || typeof node !== 'object') return undefined;
    if (!(seg in node)) return undefined;
    node = node[seg];
  }
  return node;
}

/** Liệt kê mọi ĐƯỜNG LÁ của một nhánh (mảng tính là một lá — `faces` không phải chỗ look đụng). */
function laCua(node: unknown, prefix: string, out: string[] = []): string[] {
  if (node === null || typeof node !== 'object' || Array.isArray(node)) { out.push(prefix); return out; }
  for (const [k, v] of Object.entries(node as Record<string, unknown>)) laCua(v, prefix ? `${prefix}.${k}` : k, out);
  return out;
}

/* ── BỐN HÀM KIỂM. Tách ra thành hàm CHÍNH LÀ ĐỂ L-00 gọi lại được chúng với một look hỏng. ── */

/** L-01 — trả về danh sách khoá sai (không tồn tại trong cây, hoặc ngoài phạm vi tab makeup). */
function khoaSai(look: LookThu, mau: unknown, phamVi: ReadonlySet<string>): string[] {
  const xau: string[] = [];
  for (const path of Object.keys(look.values)) {
    const doan = path.split('.');
    if (doan.length < 3 || docSau(mau, path) === undefined) { xau.push(path); continue; }
    if (!phamVi.has(`${doan[0]}.${doan[1]}`)) xau.push(path);
  }
  return xau;
}

/** L-02 — trả về danh sách khoá có giá trị không hợp lệ. */
function giaTriSai(look: LookThu, mau: unknown): string[] {
  const xau: string[] = [];
  for (const [path, value] of Object.entries(look.values)) {
    const mac = docSau(mau, path);
    if (mac === undefined) continue; // đã bị khoaSai() tính rồi, không đếm hai lần
    if (typeof value !== typeof mac) { xau.push(`${path}: kiểu ${typeof value} ≠ ${typeof mac}`); continue; }
    if (typeof value === 'number') {
      if (!Number.isFinite(value) || value < 0 || value > 100) xau.push(`${path}: ${value} ngoài 0..100`);
    } else {
      const tap = TAP_CHUOI[path];
      if (!tap) xau.push(`${path}: trường chuỗi chưa khai tập giá trị trong gate`);
      else if (!tap.includes(value)) xau.push(`${path}: «${value}» ngoài [${tap.join(' · ')}]`);
    }
  }
  return xau;
}

/** L-07 — trả về danh sách khoá chạm vào bốn nhánh cấm. */
function khoaCam(look: LookThu): string[] {
  return Object.keys(look.values).filter((p) => CAM.some((c) => (c.endsWith('.') ? p.startsWith(c) : p === c || p.startsWith(`${c}.`))));
}

/** L-06 — tổng biên độ, bản độc lập của gate (không gọi hàm app: gate không được dùng chung lỗi). */
function tong(look: LookThu): number {
  let s = 0;
  for (const [p, v] of Object.entries(look.values)) {
    if (typeof v !== 'number') continue;
    const f = p.slice(p.lastIndexOf('.') + 1);
    if (['amount', 'amount_l', 'amount_r', 'lower_l', 'lower_r'].includes(f)) s += v;
  }
  return s;
}

export async function main(): Promise<void> {
  const { MAKEUP_LOOKS, MAKEUP_LOOK_CAM, MAKEUP_LOOK_PREFIX } = await import('../../src/lib/looks.makeup');
  const { defaultParams, sectionFieldPaths } = await import('../../src/lib/types');
  CAM = MAKEUP_LOOK_CAM;

  const looks = MAKEUP_LOOKS as unknown as readonly LookThu[];
  const mau = defaultParams();
  const phamVi = new Set(sectionFieldPaths('makeup'));

  console.log('L-00 · đối chứng dương — máy đo phải bắt được chính cái mồi của mình');
  {
    const moi: LookThu = {
      id: 'moi', label: 'Moi',
      values: {
        'makeup.lip.amount': 20,            // gõ thiếu chữ s  → khoaSai
        'makeup.lips.amount': 300,          // ngoài 0..100     → giaTriSai
        'makeup.lips.finish': 'chrome',     // finish không có  → giaTriSai
        'makeup.hair.amount': 40,           // nhánh cấm        → khoaCam
        'color.exposure': 10,               // ngoài phạm vi tab → khoaSai
      },
    };
    check('khoaSai() bắt được khoá gõ sai + khoá ngoài tab',
      khoaSai(moi, mau, phamVi).length === 2, khoaSai(moi, mau, phamVi).join(' · '));
    check('giaTriSai() bắt được số ngoài biên + chuỗi lạ',
      giaTriSai(moi, mau).length === 2, giaTriSai(moi, mau).join(' · '));
    check('khoaCam() bắt được nhánh cấm', khoaCam(moi).length === 1, khoaCam(moi).join(' · '));
    check('tong() cộng đúng lượng, bỏ qua chuỗi', tong(moi) === 300 + 40 + 20, String(tong(moi)));
    /* Và chiều ngược lại: ba look THẬT phải sạch với chính bốn hàm ấy — một hàm kiểm «luôn báo
       lỗi» cũng làm L-00 xanh, nên phải đóng cả hai đầu. */
    check('ba look thật sạch với cả bốn hàm kiểm',
      looks.every((l) => khoaSai(l, mau, phamVi).length === 0 && giaTriSai(l, mau).length === 0 && khoaCam(l).length === 0));
  }

  console.log('L-01 · mọi khoá là đường thật và nằm trong phạm vi tab Makeup');
  for (const l of looks) {
    const xau = khoaSai(l, mau, phamVi);
    check(`${l.id}: ${Object.keys(l.values).length} khoá, đủ ≥6 và đúng đường`,
      Object.keys(l.values).length >= 6 && xau.length === 0, xau.join(' · '));
    check(`${l.id}: mọi khoá mang tiền tố «${MAKEUP_LOOK_PREFIX}»`,
      Object.keys(l.values).every((p) => p.startsWith(MAKEUP_LOOK_PREFIX)));
  }

  console.log('L-02 · mọi giá trị trong biên / trong tập');
  for (const l of looks) {
    const xau = giaTriSai(l, mau);
    check(`${l.id}: giá trị hợp lệ`, xau.length === 0, xau.join(' · '));
  }
  for (const [path, tap] of Object.entries(TAP_CHUOI)) {
    const mac = docSau(mau, path);
    check(`tập giá trị «${path}» còn khớp TEMPLATE`, typeof mac === 'string' && tap.includes(mac), String(mac));
  }

  console.log('L-03 · cả ba look ghi CÙNG một bộ khoá');
  {
    const chuan = Object.keys(looks[0].values).slice().sort().join('|');
    for (const l of looks.slice(1)) {
      check(`${l.id} cùng bộ khoá với ${looks[0].id}`, Object.keys(l.values).slice().sort().join('|') === chuan);
    }
  }

  console.log('L-04 · look có tác dụng — áp lên cây mặc định phải đổi ≥6 đường lá');
  for (const l of looks) {
    const truoc = defaultParams();
    const sau = defaultParams() as unknown as Record<string, unknown>;
    for (const [p, v] of Object.entries(l.values)) {
      const doan = p.split('.');
      let node: any = sau;
      for (const s of doan.slice(0, -1)) node = node?.[s];
      if (node) node[doan[doan.length - 1]] = v;
    }
    const doi = laCua(truoc.makeup, 'makeup').filter((p) => JSON.stringify(docSau(truoc, p)) !== JSON.stringify(docSau(sau, p)));
    check(`${l.id}: đổi ${doi.length} đường lá`, doi.length >= 6, doi.length < 6 ? doi.join(' · ') : '');
  }

  console.log('L-05 · ba look khác nhau đôi một, đúng ba mã');
  {
    check('đúng 3 look', looks.length === 3, String(looks.length));
    check('đúng ba mã natural/office/evening',
      looks.map((l) => l.id).slice().sort().join(',') === 'evening,natural,office', looks.map((l) => l.id).join(','));
    for (let i = 0; i < looks.length; i += 1) {
      for (let j = i + 1; j < looks.length; j += 1) {
        check(`${looks[i].id} ≠ ${looks[j].id}`,
          JSON.stringify(looks[i].values) !== JSON.stringify(looks[j].values));
      }
    }
  }

  console.log('L-06 · ba bậc tăng dần');
  {
    const t = Object.fromEntries(looks.map((l) => [l.id, tong(l)]));
    check('natural < office < evening', t.natural < t.office && t.office < t.evening,
      `${t.natural} < ${t.office} < ${t.evening}`);
  }

  console.log('L-07 · không look nào chạm công tắc / tóc / lens / faces');
  for (const l of looks) {
    const xau = khoaCam(l);
    check(`${l.id}: không chạm nhánh cấm`, xau.length === 0, xau.join(' · '));
  }

  console.log('L-08 · ba nhãn có bản Việt trong từ điển');
  {
    const { VI_MANH_RETOUCH } = await import('../../src/lib/i18n.retouch');
    for (const l of looks) {
      const vi = VI_MANH_RETOUCH[l.label];
      check(`«${l.label}» có bản Việt`, typeof vi === 'string' && vi.length > 0 && vi !== l.label, String(vi));
    }
  }

  const React = await import('react');
  const { act } = React;
  const { useStore } = await import('../../src/store/useStore');

  /** Mở một ảnh trống và trả về id của nó. */
  async function moAnh(path: string): Promise<string> {
    await act(async () => {
      useStore.getState().removeAllPhotos();
      useStore.getState().addPhotos([path]);
      useStore.getState().selectPhoto(path);
    });
    return path;
  }
  const P = () => useStore.getState().photos[useStore.getState().photoId as string].params;

  console.log('L-09 · store, đường bộ chung — một bước undo, và tóc/lens/công tắc sống sót');
  {
    const id = await moAnh('/look/1.jpg');
    /* Dựng một trạng thái CÓ THỨ ĐỂ MẤT: nhuộm tóc 80, lens 60, công tắc TẮT. Đo trên một cây
       mặc định thì mọi phép «không đụng tóc» đều xanh vì tóc vốn đã 0 — đúng cái bẫy gate câm. */
    await act(async () => {
      useStore.getState().setParam('makeup.hair.amount', 80, 'commit');
      useStore.getState().setParam('makeup.lens.amount_l', 60, 'commit');
      useStore.getState().setParam('makeup.enabled', false, 'commit');
    });
    const truoc = JSON.parse(JSON.stringify(P()));
    const nSu = useStore.getState().history.length;

    await act(async () => { useStore.getState().applyMakeupLook('evening', null); });
    const sau = P();
    check('một cú bấm = đúng MỘT bước lịch sử', useStore.getState().history.length === nSu + 1,
      `${nSu} → ${useStore.getState().history.length}`);
    check('nhãn bước là «Look Evening»',
      useStore.getState().history[useStore.getState().history.length - 1].label === 'Look Evening');
    check('son đã lên 55', sau.makeup.lips.amount === 55, String(sau.makeup.lips.amount));
    check('nhuộm tóc GIỮ NGUYÊN 80', sau.makeup.hair.amount === 80, String(sau.makeup.hair.amount));
    check('lens GIỮ NGUYÊN 60', sau.makeup.lens.amount_l === 60, String(sau.makeup.lens.amount_l));
    check('công tắc makeup GIỮ NGUYÊN tắt', sau.makeup.enabled === false, String(sau.makeup.enabled));
    check('mảng faces vẫn rỗng', Array.isArray(sau.makeup.faces) && sau.makeup.faces.length === 0);
    check('mọi nhóm NGOÀI makeup không đổi một bit',
      JSON.stringify({ ...sau, makeup: null }) === JSON.stringify({ ...truoc, makeup: null }));

    const n2 = useStore.getState().history.length;
    await act(async () => { useStore.getState().applyMakeupLook('evening', null); });
    check('bấm lại đúng look đang dùng KHÔNG đẻ bước rỗng', useStore.getState().history.length === n2,
      `${n2} → ${useStore.getState().history.length}`);

    await act(async () => { useStore.getState().undo(); });
    check('⌘Z trả lại nguyên trạng trước cú bấm', JSON.stringify(P()) === JSON.stringify(truoc));
    void id;
  }

  console.log('L-10 · store, đường per-face — look rơi vào ĐÚNG người đang chọn');
  {
    await moAnh('/look/2.jpg');
    const chungTruoc = JSON.parse(JSON.stringify(P().makeup));
    await act(async () => { useStore.getState().applyMakeupLook('office', 1); });
    const m = P().makeup;
    check('sinh đúng MỘT entry riêng', Array.isArray(m.faces) && m.faces.length === 1, String(m.faces?.length));
    check('entry mang index = 1', m.faces[0]?.index === 1, String(m.faces[0]?.index));
    check('số rơi vào entry riêng (son 32)', m.faces[0]?.lips.amount === 32, String(m.faces[0]?.lips.amount));
    check('entry riêng KHÔNG chứa faces lồng nhau', !('faces' in (m.faces[0] as object)));
    check('BỘ CHUNG không đổi một bit',
      JSON.stringify({ ...m, faces: null }) === JSON.stringify({ ...chungTruoc, faces: null }),
      `chung.lips.amount=${m.lips.amount}`);

    /* ĐỐI CHỨNG: cùng cú bấm ấy với faceIndex = null phải đi ngược lại — bộ chung đổi, faces rỗng. */
    await moAnh('/look/3.jpg');
    await act(async () => { useStore.getState().applyMakeupLook('office', null); });
    const m2 = P().makeup;
    check('đối chứng · faceIndex=null ⇒ bộ chung đổi', m2.lips.amount === 32, String(m2.lips.amount));
    check('đối chứng · faceIndex=null ⇒ faces vẫn rỗng', m2.faces.length === 0, String(m2.faces.length));

    /* Bấm look thứ hai cho CÙNG người: phải ghi vào entry đã có, không đẻ entry thứ hai (trùng
       index thì `makeup.for_face` lấy entry ĐẦU — entry thứ hai là một bộ ma, ghi được mà không
       bao giờ có tác dụng). */
    await moAnh('/look/4.jpg');
    await act(async () => { useStore.getState().applyMakeupLook('office', 1); });
    await act(async () => { useStore.getState().applyMakeupLook('evening', 1); });
    const m3 = P().makeup;
    check('bấm look thứ hai cho cùng người KHÔNG đẻ entry thứ hai', m3.faces.length === 1, String(m3.faces.length));
    check('entry ấy mang số của look mới (son 55)', m3.faces[0]?.lips.amount === 55, String(m3.faces[0]?.lips.amount));
  }

  console.log('L-12 · dây từ CHIP tới store — bấm chip THẬT trên panel đã mount');
  {
    /* Vì sao phải có phép này dù L-09 đã xanh: L-09 gọi thẳng action của store, tức nó chứng minh
       CÁI ĐỘNG CƠ chạy chứ không chứng minh CÓ AI NỐI DÂY TỚI NÓ. Đúng bài học «chữ có trong mã ≠
       người dùng thấy được» (UX-01): hàng chip này vừa nằm trong comment suốt hơn một tháng, và
       một cú `git revert` vụng về là nó về lại dạng comment mà mọi phép trên vẫn xanh. */
    const { createRoot } = await import('react-dom/client');
    const { MakeupPanel } = await import('../../src/components/panels/MakeupPanel');
    const { readParam } = await import('../../src/lib/types');
    const { bamTrai } = await import('../cut/dom-that');
    const { getLang, translate } = await import('../../src/lib/i18n');

    await moAnh('/look/5.jpg');
    /* Một cú chỉnh mồi TRƯỚC khi đo lịch sử: ảnh chưa có bước nào thì `pushHistory` tự chèn thêm
       mốc «Open photo», nên cú bấm đầu tiên của một ảnh mới sinh HAI mục chứ không phải một —
       đúng theo thiết kế, không phải lỗi. Đo sau mốc ấy thì con số «một cú bấm = một bước» mới là
       con số về look. `contour = 5` không trùng bộ số của look nào ⇒ không chip nào sáng oan. */
    await act(async () => { useStore.getState().setParam('makeup.contour.amount', 5, 'commit'); });

    const host = g.document.createElement('div');
    g.document.body.appendChild(host);
    const root = createRoot(host);
    /* VỎ CÓ ĐĂNG KÝ STORE — chép đúng cách `App.tsx` nuôi panel (`photo` là một selector của
       store, nên store đổi là panel vẽ lại). Truyền một `get` đọc thẳng `getState()` mà không
       đăng ký gì thì panel KHÔNG BAO GIỜ vẽ lại, và phép «chip có sáng lên không» sẽ đỏ vì máy đo
       chứ không vì app. */
    const Vo = (): unknown => {
      const params = useStore((s) => (s.photoId ? s.photos[s.photoId]?.params : undefined));
      return React.createElement(MakeupPanel as never, {
        get: (p: string) => (params ? readParam(params, p as never) : undefined),
        set: (p: string, v: never, phase: never) => useStore.getState().setParam(p as never, v, phase),
      } as never);
    };
    await act(async () => { root.render(React.createElement(Vo as never)); });

    const nhan = looks.map((l) => translate(getLang(), l.label));
    const chip = (ten: string) => [...host.querySelectorAll('[role="button"]')]
      .find((e) => (e.textContent || '').trim() === ten) as HTMLElement | undefined;

    check('ba chip look có mặt trên panel đã mount', nhan.every((n) => chip(n) !== undefined), nhan.join(' · '));
    check('chưa bấm gì thì KHÔNG chip nào đang sáng',
      nhan.every((n) => chip(n)?.getAttribute('aria-pressed') === 'false'));

    const daTiec = chip(nhan[2]);
    const nSu = useStore.getState().history.length;
    await act(async () => { if (daTiec) bamTrai(win, daTiec); });
    check('bấm chip «Dạ tiệc» ⇒ params đổi thật', P().makeup.lips.amount === 55, String(P().makeup.lips.amount));
    check('…và đúng MỘT bước lịch sử', useStore.getState().history.length === nSu + 1);
    check('…và chính chip ấy sáng lên', chip(nhan[2])?.getAttribute('aria-pressed') === 'true');
    check('…hai chip kia vẫn tắt',
      chip(nhan[0])?.getAttribute('aria-pressed') === 'false' && chip(nhan[1])?.getAttribute('aria-pressed') === 'false');

    /* Bàn phím: chip là NÚT, không phải một mảng chữ bấm được bằng chuột. */
    await moAnh('/look/6.jpg');
    await act(async () => {});
    const tuNhien = chip(nhan[0]);
    await act(async () => {
      tuNhien?.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    });
    check('phím Enter trên chip cũng áp look', P().makeup.lips.amount === 18, String(P().makeup.lips.amount));

    /* ── L-13 · MK-02 (18/09) — nhóm «Làm trắng răng» CÓ MẶT trên tab Môi đã mount, kéo được, hoàn
       tác được, đặt lại được, và look KHÔNG đụng tới nó. Cùng panel đang mount ở trên: chữ có
       trong mã ≠ người dùng thấy được, nên đo trên DOM thật chứ không grep nguồn. */
    console.log('L-13 · nhóm răng trên tab Môi — DOM thật → store → hoàn tác → đặt lại');
    {
      const ten = (en: string) => translate(getLang(), en);
      /* Thanh của panel này là `RulerStrip` (`role="slider"`, không phải <input type=range>) — lái
         bằng BÀN PHÍM như người dùng trợ năng: Shift+→ = +10 và mỗi phím là một `commit`. */
      const thanh = (en: string) => [...host.querySelectorAll('[role="slider"]')]
        .find((e) => e.getAttribute('aria-label') === ten(en)) as HTMLElement | undefined;
      const keo = async (el: HTMLElement, nhip: number) => {
        for (let i = 0; i < nhip; i += 1) {
          await act(async () => {
            el.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'ArrowRight', shiftKey: true, bubbles: true, cancelable: true }));
          });
        }
      };
      check('tiêu đề nhóm «Teeth Whitening» hiện trên tab Môi', (host.textContent || '').includes(ten('Teeth Whitening')));
      const vang = thanh('Yellow Reduction');
      const sang = thanh('Teeth Brightness');
      check('hai thanh «Yellow Reduction» · «Teeth Brightness» có mặt', !!vang && !!sang);
      check('mặc định cả hai = 0', P().makeup.teeth.whiten === 0 && P().makeup.teeth.brighten === 0);
      const sonTruoc = P().makeup.lips.amount;
      if (vang && sang) {
        await keo(vang, 4);
        await keo(sang, 2);
      }
      check('kéo thanh ⇒ store nhận 40 · 20', P().makeup.teeth.whiten === 40 && P().makeup.teeth.brighten === 20,
        `${P().makeup.teeth.whiten} · ${P().makeup.teeth.brighten}`);
      await act(async () => { useStore.getState().undo(); });
      check('hoàn tác một bước ⇒ «Độ sáng răng» lùi về 10, «Giảm ố vàng» còn 40',
        P().makeup.teeth.brighten === 10 && P().makeup.teeth.whiten === 40,
        `${P().makeup.teeth.whiten} · ${P().makeup.teeth.brighten}`);
      await act(async () => { useStore.getState().redo(); });
      check('làm lại ⇒ 20 quay về', P().makeup.teeth.brighten === 20);
      /* Look KHÔNG ghi vào răng: bấm «Dạ tiệc» sau khi đã chỉnh răng thì răng giữ nguyên. */
      await act(async () => { const c = chip(nhan[2]); if (c) bamTrai(win, c); });
      check('bấm look sau khi chỉnh răng ⇒ răng giữ 40 · 20', P().makeup.teeth.whiten === 40 && P().makeup.teeth.brighten === 20);
      const datLai = [...host.querySelectorAll('button')]
        .find((b) => b.getAttribute('aria-label') === translate(getLang(), 'Reset {title}', { title: ten('Teeth Whitening') })) as HTMLElement | undefined;
      check('nút «Đặt lại» của nhóm răng có mặt', !!datLai);
      const sonSauLook = P().makeup.lips.amount;
      await act(async () => { if (datLai) bamTrai(win, datLai); });
      check('đặt lại nhóm ⇒ cả hai về 0', P().makeup.teeth.whiten === 0 && P().makeup.teeth.brighten === 0);
      check('…và KHÔNG đụng son (đặt lại đúng nhóm)', P().makeup.lips.amount === sonSauLook && sonSauLook !== sonTruoc,
        `${sonTruoc} → ${sonSauLook} → ${P().makeup.lips.amount}`);
    }

    /* ── L-14 · MK-03 (18/09) — nhóm «Trong mắt» trên tab MẮT. Cùng bài của L-13, thêm một bước:
       phải BẤM SANG TAB thật thì mới thấy nó — tức phép này cũng canh luôn đường tab→TabBody. Hai
       thanh ở đây là thanh ĐÔI (mỗi bên một số), nên phép quan trọng nhất là «kéo bên trái thì
       bên phải KHÔNG nhúc nhích»: đó chính là tính năng, không phải một chi tiết. */
    console.log('L-14 · nhóm mắt trên tab Mắt — bấm tab → DOM thật → hai bên riêng → hoàn tác → đặt lại');
    {
      const ten = (en: string) => translate(getLang(), en);
      const keoMat = async (el: HTMLElement, nhip: number) => {
        for (let i = 0; i < nhip; i += 1) {
          await act(async () => {
            el.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'ArrowRight', shiftKey: true, bubbles: true, cancelable: true }));
          });
        }
      };
      const tabMat = [...host.querySelectorAll('[role="tab"]')]
        .find((e) => e.getAttribute('aria-label') === ten('Eyes')) as HTMLElement | undefined;
      check('chip tab «Mắt» có mặt', !!tabMat);
      await act(async () => { if (tabMat) bamTrai(win, tabMat); });
      check('tiêu đề nhóm «Eye Clarity» hiện sau khi bấm sang tab Mắt',
        (host.textContent || '').includes(ten('Eye Clarity')));
      /* Thanh ĐÔI: hai `role="slider"` mang cùng nhãn nhóm + hậu tố bên. Lấy theo thứ tự xuất hiện
         trong DOM (trái trước phải — cùng quy ước với Eyeshadow/Mascara đã chạy từ đợt 4). */
      const nhanTrai = ten('{label} left').replace('{label}', ten('Eye White'));
      const thanhMat = [...host.querySelectorAll('[role="slider"]')]
        .filter((e) => {
          const l = e.getAttribute('aria-label') || '';
          return l === nhanTrai || l === ten('{label} right').replace('{label}', ten('Eye White'));
        }) as HTMLElement[];
      check('thanh đôi «Eye White» có ĐỦ HAI bên', thanhMat.length === 2, String(thanhMat.length));
      check('mặc định bốn thanh mắt = 0',
        P().makeup.eye.white_l === 0 && P().makeup.eye.white_r === 0
        && P().makeup.eye.bright_l === 0 && P().makeup.eye.bright_r === 0);
      /* Mặc định hai bên KHOÁ CHUNG (`PairRow.linked`, ảnh này không nghiêng > 8°) — kéo một bên
         là cả hai đi. Đó là hành vi đã có của mọi thanh đôi trong panel; phép dưới canh đúng nó. */
      if (thanhMat[0]) await keoMat(thanhMat[0], 3);
      check('kéo thanh «Lòng trắng» ⇒ cả hai bên nhận 30 (mặc định khoá chung)',
        P().makeup.eye.white_l === 30 && P().makeup.eye.white_r === 30,
        `${P().makeup.eye.white_l} · ${P().makeup.eye.white_r}`);
      /* MỞ KHOÁ rồi kéo lại: chỉ bên TRÁI đi. Đây mới là thứ công cụ «Brightness L/R» đòi, và
         là lý do nhóm này dùng thanh đôi chứ không phải thanh đơn. */
      /* Nút khoá PHẢI lấy trong ĐÚNG cụm này: tab Mắt có bốn thanh đôi (mascara trên, phấn mắt,
         rồi hai thanh của nhóm này), và `querySelectorAll('button')` trả nút của cụm ĐẦU TIÊN —
         bấm nhầm nó là mở khoá mascara rồi ngồi hỏi vì sao thanh mắt vẫn đi đôi (đã sập thật). */
      let to: HTMLElement | null = thanhMat[0] ?? null;
      let moKhoa: HTMLElement | undefined;
      for (let i = 0; i < 6 && to && !moKhoa; i += 1) {
        to = to.parentElement;
        moKhoa = (to?.querySelector('button') as HTMLElement | null) ?? undefined;
      }
      check('nút mở khoá của CHÍNH cụm «Lòng trắng» có mặt',
        moKhoa?.getAttribute('aria-label') === ten('Unlink left and right'),
        String(moKhoa?.getAttribute('aria-label')));
      await act(async () => { if (moKhoa) bamTrai(win, moKhoa); });
      if (thanhMat[0]) await keoMat(thanhMat[0], 2);
      check('đã mở khoá: kéo bên TRÁI ⇒ 50, bên PHẢI đứng yên 30 (hai mắt riêng)',
        P().makeup.eye.white_l === 50 && P().makeup.eye.white_r === 30,
        `${P().makeup.eye.white_l} · ${P().makeup.eye.white_r}`);
      await act(async () => { useStore.getState().undo(); });
      check('hoàn tác một bước ⇒ bên trái lùi về 40, bên phải vẫn 30',
        P().makeup.eye.white_l === 40 && P().makeup.eye.white_r === 30,
        `${P().makeup.eye.white_l} · ${P().makeup.eye.white_r}`);
      await act(async () => { useStore.getState().redo(); });
      check('làm lại ⇒ 50 quay về', P().makeup.eye.white_l === 50);
      const datLaiMat = [...host.querySelectorAll('button')]
        .find((b) => b.getAttribute('aria-label') === translate(getLang(), 'Reset {title}', { title: ten('Eye Clarity') })) as HTMLElement | undefined;
      check('nút «Đặt lại» của nhóm mắt có mặt', !!datLaiMat);
      const sonTruocMat = P().makeup.lips.amount;
      await act(async () => { if (datLaiMat) bamTrai(win, datLaiMat); });
      check('đặt lại nhóm ⇒ bốn thanh mắt về 0',
        P().makeup.eye.white_l === 0 && P().makeup.eye.white_r === 0
        && P().makeup.eye.bright_l === 0 && P().makeup.eye.bright_r === 0);
      check('…và KHÔNG đụng son (đặt lại đúng nhóm)', P().makeup.lips.amount === sonTruocMat);
    }

    await act(async () => { root.unmount(); });
    host.remove();
  }

  console.log('L-11 · engine đọc CÙNG một file số, không có bản chép thứ hai');
  {
    const json = JSON.parse(readFileSync(resolve(APP, 'src/lib/looks.makeup.json'), 'utf8'));
    check('file .json có đủ ba look', Array.isArray(json.looks) && json.looks.length === 3);
    check('số trong .json khớp từng bit với bộ app đang chạy',
      JSON.stringify(json.looks.map((l: LookThu) => l.values)) === JSON.stringify(looks.map((l) => l.values)));
    const py = readFileSync(resolve(APP, '..', 'engine/tests/test_makeup_looks.py'), 'utf8');
    check('cổng engine trỏ vào ĐÚNG file ấy', py.includes('looks.makeup.json'));
    check('cổng engine KHÔNG chép số vào chính nó',
      !/"makeup\.lips\.amount"\s*:\s*\d/.test(py));
  }

  console.log(`\n${passed} ✓ · ${failed} ✗`);
  if (failed > 0) throw new Error(`check:look — ${failed} phép ĐỎ`);
}
