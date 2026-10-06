/**
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * SINH BẢNG «THANH CỘNG ĐƯỢC» — `src/lib/thanhCong.sinh.ts` (HM-RT-15)
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 *
 * DÁN CỘNG THÊM (và chỉnh đồng thời nhiều ảnh) cần biết, cho TỪNG trường số: nó có phải một THANH
 * TRƯỢT không, và thanh ấy kẹp ở đâu. Câu trả lời đã nằm sẵn trong bản khai thanh của các panel —
 * `{ kind: 'slider', path, polarity, min, max }` của `GroupDef`, `{ kind: 'pair', left, right, … }`,
 * và `<ValueSlider path=… polarity=… min=… max=…>` tự vẽ của ColorPanel. Viết tay một bảng thứ hai
 * là đẻ vật thứ hai mang cùng sự thật (luật D.8): ngày ai đó nới Exposure lên ±6 thì bảng tay vẫn
 * kẹp ±5 và «+0,3 EV cho 40 ảnh» cắt cụt im lặng.
 *
 * Nên bảng được SINH: script này đọc mã nguồn panel bằng trình phân tích TypeScript (KHÔNG chạy mã
 * panel — không React, không store), giải hằng/`.map()` đơn giản, rồi ghi file sinh. Gate
 * `check:retouch:dan-tuong-doi` gọi lại đúng hàm `sinhBang()` và đỏ khi file trên đĩa lệch mã panel.
 *
 * QUY ƯỚC DẢI MẶC ĐỊNH chép từ `SliderRow`/`PairSliderRow` (`Group.tsx`) và `ValueSlider`
 * (`ColorPanel.tsx`): `min ?? (bipolar ? −100 : 0)`, `max ?? 100`. Gate ghim ba dòng ấy trong mã
 * nguồn — quy ước đổi mà script không đổi theo là gate đỏ, không phải bảng lệch âm thầm.
 *
 * GIẢI ĐƯỢC: chuỗi/số literal · `-số` · hằng cấp file (`const P = { lipAmount: 'makeup.lips.amount' }`
 * → `P.lipAmount`) · biến của `.map((field) => …)` trên một mảng hằng (`HSL_FIELDS.map(field =>
 * path={`hsl.${hslBand}.${field.key}`})`) · biến của `.map((ch) => …)` trên một mảng CHUỖI — hằng cấp
 * file hoặc import từ `lib/types` (`BW_CHANNELS`; thiếu bước này `bw.${ch}` thành ký tự đại diện, trải
 * lên cả `bw.amount`/`bw.tint_*` và xung đột dải — đo 24/09 sau khi trộn HM-RT-05). Biến trạng thái
 * (`hslBand`) thành KÝ TỰ ĐẠI DIỆN, rồi được
 * trải trên các lá số của `defaultParams()` — «Saturation» của HSL phủ đủ tám dải.
 * KHÔNG GIẢI ĐƯỢC ⇒ thanh đó KHÔNG vào bảng ⇒ khi dán cộng nó được coi là trường «không cộng được»
 * (ghi khi ảnh nguồn có đổi) — an toàn, và được liệt kê ở dòng `KHONG_GIAI` cuối file sinh.
 *
 * DÙNG:  npm run sinh:retouch:thanh-cong        (ghi lại file sinh)
 *        tsx scripts/retouch/sinh-thanh-cong.ts --kiem   (chỉ so; lệch ⇒ thoát 1)
 */
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

/* CHỈ `types.ts` (thuần kiểu + hằng): `editClipboard.ts` import bảng sinh, nên script sinh import nó
   là con gà quả trứng — lần sinh đầu (hoặc bảng hỏng) sẽ không chạy nổi chính lệnh chữa. */
import { SECTION_SCOPE, defaultParams, sectionFieldPaths, type SectionId } from '../../src/lib/types';

/* Hằng của `types.ts` tra THEO TÊN (`mangChuoiTypes`) — chỉ những tên panel đã import, tức tên vốn đã
   có người dùng thật. Nạp bằng `await import` chứ không `import * as`: namespace đưa đi như giá trị làm
   `check:export-chet` coi cả `types.ts` là «dùng hết» và mù với export chết của file lớn nhất ấy. */
const TYPES = (await import('../../src/lib/types')) as Record<string, unknown>;

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
export const FILE_SINH = join(APP, 'src/lib/thanhCong.sinh.ts');
export const THU_MUC_PANEL = join(APP, 'src/components/panels');

export interface MucThanh {
  path: string;
  min: number;
  max: number;
  /** Nhãn tiếng Anh của thanh (khoá từ điển) — `null` khi nhãn là biểu thức không giải được. */
  nhan: string | null;
  /** `file:dòng` của bản khai — để gate/diff chỉ thẳng chỗ. */
  nguon: string;
}

export interface KetQuaSinh {
  muc: MucThanh[];
  /** Bản khai thanh mà đường dẫn không giải được — không vào bảng, liệt kê cho người đọc. */
  khongGiai: string[];
  /** Cùng một đường khai hai dải khác nhau — lỗi của panel, script từ chối sinh. */
  xungDot: string[];
}

/* ── Lá số của cây tham số, trong phạm vi các tab CHÉP ĐƯỢC ─────────────────────────────────────
   Chỉ những lá này được cộng: thanh của tab AI/Design (không nằm trong `RetouchParams`) hay trường
   bị `except` (nét cọ, per-face) tự rơi ra ngoài. */
function laSoChepDuoc(): Map<string, number> {
  const goc = defaultParams() as unknown as Record<string, unknown>;
  const out = new Map<string, number>();
  const di = (node: unknown, path: string): void => {
    if (typeof node === 'number') out.set(path, node);
    else if (node && typeof node === 'object' && !Array.isArray(node)) {
      for (const [k, v] of Object.entries(node as Record<string, unknown>)) di(v, `${path}.${k}`);
    }
  };
  /* Tab CÓ tham số = tab có phạm vi không rỗng — đúng tập `COPYABLE_SECTIONS` (gate so hai tập). */
  const tabs = (Object.keys(SECTION_SCOPE) as SectionId[]).filter((s) => SECTION_SCOPE[s].length > 0);
  for (const s of tabs) {
    for (const p of sectionFieldPaths(s)) {
      const [g, f] = p.split('.');
      di((goc[g] as Record<string, unknown>)[f], p);
    }
  }
  return out;
}

/* ── Đọc một file panel ─────────────────────────────────────────────────────────────────────── */

/* Biến của `.map()`: một phần tử ĐỐI TƯỢNG (`HSL_FIELDS.map((field) => …)`) hoặc một phần tử CHUỖI
   (`BW_CHANNELS.map((ch) => path: `bw.${ch}`)` — HM-RT-05, 24/09). */
type MoiTruong = Map<string, ts.ObjectLiteralExpression | string>;
type PhanTu = ts.ObjectLiteralExpression | string;

/** Mảng CHUỖI hằng mà panel import từ `lib/types` (`BW_CHANNELS`) — đọc giá trị thật của module. */
function mangChuoiTypes(ten: string): string[] | undefined {
  const v = TYPES[ten];
  return Array.isArray(v) && v.length > 0 && v.every((x) => typeof x === 'string') ? (v as string[]) : undefined;
}
const DAI_DIEN = '\u0000*\u0000';

function boc(e: ts.Expression): ts.Expression {
  let x = e;
  while (ts.isParenthesizedExpression(x) || ts.isAsExpression(x) || ts.isSatisfiesExpression(x) || ts.isTypeAssertionExpression(x)) {
    x = x.expression;
  }
  return x;
}

function thuocTinh(obj: ts.ObjectLiteralExpression, ten: string): ts.Expression | undefined {
  for (const p of obj.properties) {
    if (ts.isPropertyAssignment(p) && (ts.isIdentifier(p.name) || ts.isStringLiteral(p.name)) && p.name.text === ten) {
      return p.initializer;
    }
  }
  return undefined;
}

class DocPanel {
  private readonly hang = new Map<string, ts.Expression>();
  /** Tên panel import từ `lib/types` — chỉ những tên này mới được tra giá trị thật của module. */
  private readonly tuTypes = new Set<string>();

  constructor(private readonly sf: ts.SourceFile) {
    /* Hằng CẤP FILE thôi — một `const rows` trong thân hàm này không được che `rows` của hàm kia. */
    for (const st of sf.statements) {
      if (ts.isImportDeclaration(st) && ts.isStringLiteral(st.moduleSpecifier) && /\/lib\/types$/.test(st.moduleSpecifier.text)) {
        const nb = st.importClause?.namedBindings;
        if (nb && ts.isNamedImports(nb)) for (const el of nb.elements) if (!el.isTypeOnly && !el.propertyName) this.tuTypes.add(el.name.text);
        continue;
      }
      if (!ts.isVariableStatement(st)) continue;
      for (const d of st.declarationList.declarations) {
        if (ts.isIdentifier(d.name) && d.initializer) this.hang.set(d.name.text, d.initializer);
      }
    }
  }

  private doiTuong(e: ts.Expression, env: MoiTruong): ts.ObjectLiteralExpression | undefined {
    const x = boc(e);
    if (ts.isObjectLiteralExpression(x)) return x;
    if (ts.isIdentifier(x)) {
      const v = env.get(x.text);
      if (v !== undefined) return typeof v === 'string' ? undefined : v;
      return this.hang.has(x.text) ? this.doiTuong(this.hang.get(x.text)!, env) : undefined;
    }
    return undefined;
  }

  chuoi(e: ts.Expression | undefined, env: MoiTruong): string | undefined {
    if (!e) return undefined;
    const x = boc(e);
    if (ts.isStringLiteral(x) || ts.isNoSubstitutionTemplateLiteral(x)) return x.text;
    if (ts.isIdentifier(x)) {
      const v = env.get(x.text);
      if (typeof v === 'string') return v;
      return this.hang.has(x.text) ? this.chuoi(this.hang.get(x.text), env) : undefined;
    }
    if (ts.isPropertyAccessExpression(x)) {
      const obj = this.doiTuong(x.expression, env);
      return obj ? this.chuoi(thuocTinh(obj, x.name.text), env) : undefined;
    }
    /* `BW_LABEL[ch]` — bảng nhãn hằng tra bằng biến chuỗi của `.map()`. */
    if (ts.isElementAccessExpression(x)) {
      const obj = this.doiTuong(x.expression, env);
      const khoa = this.chuoi(x.argumentExpression, env);
      return obj && khoa !== undefined ? this.chuoi(thuocTinh(obj, khoa), env) : undefined;
    }
    return undefined;
  }

  /** Như `chuoi`, nhưng template literal được phép mang KÝ TỰ ĐẠI DIỆN ở chỗ không giải được. */
  mauDuong(e: ts.Expression | undefined, env: MoiTruong): string | undefined {
    if (!e) return undefined;
    const x = boc(e);
    if (ts.isTemplateExpression(x)) {
      let s = x.head.text;
      for (const span of x.templateSpans) s += (this.chuoi(span.expression, env) ?? DAI_DIEN) + span.literal.text;
      return s;
    }
    return this.chuoi(x, env);
  }

  so(e: ts.Expression | undefined, env: MoiTruong): number | undefined {
    if (!e) return undefined;
    const x = boc(e);
    if (ts.isNumericLiteral(x)) return Number(x.text);
    if (ts.isPrefixUnaryExpression(x) && x.operator === ts.SyntaxKind.MinusToken) {
      const v = this.so(x.operand, env);
      return v === undefined ? undefined : -v;
    }
    if (ts.isIdentifier(x)) return this.hang.has(x.text) ? this.so(this.hang.get(x.text), env) : undefined;
    if (ts.isPropertyAccessExpression(x)) {
      const obj = this.doiTuong(x.expression, env);
      return obj ? this.so(thuocTinh(obj, x.name.text), env) : undefined;
    }
    return undefined;
  }

  /**
   * Mọi tổ hợp biến `.map()` bao quanh một nút — `HSL_FIELDS.map((field) => …)` cho ra một môi
   * trường mỗi phần tử. Mảng không giải được ⇒ biến vắng mặt ⇒ chỗ dùng nó thành ký tự đại diện.
   */
  moiTruong(node: ts.Node): MoiTruong[] {
    let ra: MoiTruong[] = [new Map()];
    for (let p: ts.Node | undefined = node.parent; p; p = p.parent) {
      if (!(ts.isArrowFunction(p) || ts.isFunctionExpression(p))) continue;
      const call: ts.Node | undefined = p.parent;
      if (!call || !ts.isCallExpression(call) || call.arguments[0] !== p) continue;
      if (!ts.isPropertyAccessExpression(call.expression)) continue;
      if (!['map', 'flatMap', 'forEach'].includes(call.expression.name.text)) continue;
      const tham = p.parameters[0];
      if (!tham || !ts.isIdentifier(tham.name)) continue;
      const phanTu = this.mang(call.expression.expression);
      if (!phanTu || phanTu.length === 0) continue;
      const ten = tham.name.text;
      ra = ra.flatMap((env) => phanTu.map((obj) => new Map(env).set(ten, obj)));
    }
    return ra;
  }

  /**
   * Phần tử của một mảng hằng: `HSL_FIELDS` hoặc `WB_GROUP.rows` (thuộc tính của một đối tượng hằng)
   * — đối tượng hoặc chuỗi literal; hoặc một mảng CHUỖI import từ `lib/types` (`BW_CHANNELS`).
   * Mảng lẫn thứ khác (số, biểu thức) ⇒ không giải — biến thành ký tự đại diện như trước.
   */
  private mang(e: ts.Expression): PhanTu[] | undefined {
    const x = boc(e);
    if (ts.isArrayLiteralExpression(x)) {
      const ra: PhanTu[] = [];
      for (const el of x.elements.map((y) => boc(y))) {
        if (ts.isObjectLiteralExpression(el)) ra.push(el);
        else if (ts.isStringLiteral(el) || ts.isNoSubstitutionTemplateLiteral(el)) ra.push(el.text);
      }
      return ra;
    }
    if (ts.isIdentifier(x)) {
      if (this.hang.has(x.text)) return this.mang(this.hang.get(x.text)!);
      return this.tuTypes.has(x.text) ? mangChuoiTypes(x.text) : undefined;
    }
    if (ts.isPropertyAccessExpression(x)) {
      const obj = this.doiTuong(x.expression, new Map());
      const v = obj ? thuocTinh(obj, x.name.text) : undefined;
      return v ? this.mang(v) : undefined;
    }
    return undefined;
  }

  dong(node: ts.Node): string {
    const { line } = this.sf.getLineAndCharacterOfPosition(node.getStart(this.sf));
    return `${relative(APP, this.sf.fileName)}:${line + 1}`;
  }
}

interface KhaiTho {
  mau: string;
  polarity: string | undefined;
  min: number | undefined;
  max: number | undefined;
  nhan: string | null;
  nguon: string;
}

/**
 * BẢNG «ĐI KÉ» — hằng cấp file dạng `{ 'nhóm.trường': 'nhóm.trường', … }` (khoá VÀ giá trị đều là
 * đường tham số). Khuôn duy nhất hôm nay là `BROW_THICK_TWIN` của ReshapePanel: MỘT thanh Thickness
 * ghi `brow_thick_lo_*` và `ctx.set` bọc ngoài ghi ké `brow_thick_up_*` cùng giá trị. Trường đi ké
 * không có bản khai thanh nào, nên thiếu bước này nó rơi vào «không cộng được» — và chỉnh đồng thời
 * sẽ CỘNG bờ dưới nhưng GÁN bờ trên, tách hai bờ mà UI cấm tách. Trường đi ké thừa kế dải của chủ.
 */
function docDiKe(sf: ts.SourceFile): Array<[chu: string, ke: string, nguon: string]> {
  const out: Array<[string, string, string]> = [];
  for (const st of sf.statements) {
    if (!ts.isVariableStatement(st)) continue;
    for (const d of st.declarationList.declarations) {
      const init = d.initializer ? boc(d.initializer) : undefined;
      if (!init || !ts.isObjectLiteralExpression(init) || init.properties.length === 0) continue;
      const cap: Array<[string, string]> = [];
      for (const p of init.properties) {
        if (!ts.isPropertyAssignment(p) || !ts.isStringLiteral(p.name)) break;
        const v = boc(p.initializer);
        if (!ts.isStringLiteral(v) || !p.name.text.includes('.') || !v.text.includes('.')) break;
        cap.push([p.name.text, v.text]);
      }
      if (cap.length !== init.properties.length) continue;
      const { line } = sf.getLineAndCharacterOfPosition(d.getStart(sf));
      for (const [chu, ke] of cap) out.push([chu, ke, `${relative(APP, sf.fileName)}:${line + 1}`]);
    }
  }
  return out;
}

function docFile(file: string, nguon: string, khongGiai: string[], diKe: Array<[string, string, string]>): KhaiTho[] {
  const sf = ts.createSourceFile(file, nguon, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  diKe.push(...docDiKe(sf));
  const doc = new DocPanel(sf);
  const out: KhaiTho[] = [];

  const them = (mau: string | undefined, polarity: string | undefined, min: number | undefined, max: number | undefined, nhan: string | null, nguon: string) => {
    if (mau === undefined) {
      khongGiai.push(nguon);
      return;
    }
    out.push({ mau, polarity, min, max, nhan, nguon });
  };

  const di = (node: ts.Node): void => {
    /* Bản khai hàng của `GroupDef` — `{ kind: 'slider' | 'pair', … }`, ở đâu trong file cũng được
       (mảng hằng, hàm dựng nhóm có điều kiện, `nest`). */
    if (ts.isObjectLiteralExpression(node)) {
      const kind = doc.chuoi(thuocTinh(node, 'kind'), new Map());
      if (kind === 'slider' || kind === 'pair') {
        for (const env of doc.moiTruong(node)) {
          const polarity = doc.chuoi(thuocTinh(node, 'polarity'), env);
          const min = doc.so(thuocTinh(node, 'min'), env);
          const max = doc.so(thuocTinh(node, 'max'), env);
          const nhan = doc.chuoi(thuocTinh(node, 'label'), env) ?? null;
          const nguon = doc.dong(node);
          if (kind === 'slider') {
            them(doc.mauDuong(thuocTinh(node, 'path'), env), polarity, min, max, nhan, nguon);
          } else {
            them(doc.mauDuong(thuocTinh(node, 'left'), env), polarity, min, max, nhan, nguon);
            them(doc.mauDuong(thuocTinh(node, 'right'), env), polarity, min, max, nhan, nguon);
          }
        }
      }
    }
    /* Thanh tự vẽ — mọi thẻ JSX mang CẢ `path` lẫn `polarity` (ValueSlider của ColorPanel). */
    if (ts.isJsxSelfClosingElement(node) || ts.isJsxOpeningElement(node)) {
      const attrs = new Map<string, ts.Expression | undefined>();
      for (const a of node.attributes.properties) {
        if (!ts.isJsxAttribute(a) || !ts.isIdentifier(a.name)) continue;
        const init = a.initializer;
        attrs.set(a.name.text, !init ? undefined : ts.isStringLiteral(init) ? init : ts.isJsxExpression(init) ? init.expression : undefined);
      }
      if (attrs.has('path') && attrs.has('polarity')) {
        for (const env of doc.moiTruong(node)) {
          them(
            doc.mauDuong(attrs.get('path'), env),
            doc.chuoi(attrs.get('polarity'), env),
            doc.so(attrs.get('min'), env),
            doc.so(attrs.get('max'), env),
            doc.chuoi(attrs.get('label'), env) ?? null,
            doc.dong(node),
          );
        }
      }
    }
    ts.forEachChild(node, di);
  };
  di(sf);
  return out;
}

function fileTrongThuMuc(dir: string): string[] {
  const out: string[] = [];
  for (const ten of readdirSync(dir).sort()) {
    const p = join(dir, ten);
    if (statSync(p).isDirectory()) out.push(...fileTrongThuMuc(p));
    else if (ten.endsWith('.tsx')) out.push(p);
  }
  return out;
}

/**
 * Đọc mọi panel và dựng bảng. Thuần — không ghi đĩa; gate gọi thẳng hàm này. `ghiDe` (đường tuyệt
 * đối → mã nguồn) thay nội dung một file panel — đường cho ĐỐI CHỨNG DƯƠNG của gate (nới một dải
 * trong bản sao ColorPanel thì bảng phải đổi theo), không ai khác dùng.
 */
export function sinhBang(ghiDe?: ReadonlyMap<string, string>): KetQuaSinh {
  const la = laSoChepDuoc();
  const khongGiai: string[] = [];
  const xungDot: string[] = [];
  const bang = new Map<string, MucThanh>();
  const diKe: Array<[string, string, string]> = [];

  for (const file of fileTrongThuMuc(THU_MUC_PANEL)) {
    for (const k of docFile(file, ghiDe?.get(file) ?? readFileSync(file, 'utf8'), khongGiai, diKe)) {
      /* Quy ước dải của `SliderRow`/`PairSliderRow`/`ValueSlider` — gate ghim ba dòng nguồn ấy. */
      const min = k.min ?? (k.polarity === 'bipolar' ? -100 : 0);
      const max = k.max ?? 100;
      let khop: string[];
      if (k.mau.includes(DAI_DIEN)) {
        const re = new RegExp(
          '^' + k.mau.split(DAI_DIEN).map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('[^.]+') + '$',
        );
        khop = [...la.keys()].filter((p) => re.test(p));
      } else {
        khop = la.has(k.mau) ? [k.mau] : [];
      }
      for (const path of khop) {
        const cu = bang.get(path);
        if (cu && (cu.min !== min || cu.max !== max)) {
          xungDot.push(`${path}: [${cu.min}, ${cu.max}] ở ${cu.nguon} ≠ [${min}, ${max}] ở ${k.nguon}`);
          continue;
        }
        if (!cu) bang.set(path, { path, min, max, nhan: k.nhan, nguon: k.nguon });
      }
    }
  }
  for (const [chu, ke, nguon] of diKe) {
    const m = bang.get(chu);
    if (!m || !la.has(ke)) continue;
    const cu = bang.get(ke);
    if (cu && (cu.min !== m.min || cu.max !== m.max)) {
      xungDot.push(`${ke}: [${cu.min}, ${cu.max}] ở ${cu.nguon} ≠ dải của chủ ${chu} [${m.min}, ${m.max}] (đi ké ở ${nguon})`);
      continue;
    }
    if (!cu) bang.set(ke, { path: ke, min: m.min, max: m.max, nhan: m.nhan, nguon });
  }
  const muc = [...bang.values()].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  return { muc, khongGiai, xungDot };
}

/** Văn bản file sinh — tất định (sắp theo đường), để gate so từng byte. */
export function vanBan(kq: KetQuaSinh): string {
  const dong = kq.muc.map(
    (m) => `  '${m.path}': { min: ${m.min}, max: ${m.max}, nhan: ${m.nhan === null ? 'null' : JSON.stringify(m.nhan)} },`,
  );
  return [
    '/**',
    ' * BẢNG «THANH CỘNG ĐƯỢC» — FILE SINH, ĐỪNG SỬA TAY (HM-RT-15).',
    ' *',
    ' * Sinh bởi `npm run sinh:retouch:thanh-cong` (`scripts/retouch/sinh-thanh-cong.ts`) từ CHÍNH bản khai',
    ' * thanh trượt của các panel Retouch (`path` · `polarity` · `min` · `max` · `label`). Một trường số có',
    ' * mặt ở đây ⇔ nó là một THANH TRƯỢT của tab chép được ⇒ dán cộng / chỉnh đồng thời CỘNG phần chênh',
    ' * rồi kẹp vào `[min, max]` của đúng thanh ấy. Trường vắng mặt là trường «không cộng được» (xem',
    ' * `lib/danCong.ts`). Gate `check:retouch:dan-tuong-doi` đỏ khi file này lệch mã panel — sửa panel',
    ' * xong thì chạy lại lệnh sinh, đừng sửa ở đây.',
    ' */',
    '',
    'export interface ThanhCong {',
    '  readonly min: number;',
    '  readonly max: number;',
    '  /** Nhãn tiếng Anh của thanh (khoá từ điển) — `null` khi panel dựng nhãn bằng biểu thức. */',
    '  readonly nhan: string | null;',
    '}',
    '',
    `/** ${kq.muc.length} thanh. */`,
    'export const THANH_CONG: Readonly<Record<string, ThanhCong>> = {',
    ...dong,
    '};',
    '',
  ].join('\n');
}

const laChinh = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (laChinh) {
  const kq = sinhBang();
  if (kq.xungDot.length > 0) {
    console.error('✗ Cùng một đường khai hai dải khác nhau — sửa panel trước:');
    for (const x of kq.xungDot) console.error('   ' + x);
    process.exit(1);
  }
  const moi = vanBan(kq);
  let cu = '';
  try {
    cu = readFileSync(FILE_SINH, 'utf8');
  } catch {
    /* chưa có file — lần sinh đầu */
  }
  if (process.argv.includes('--kiem')) {
    console.log(cu === moi ? `✓ thanhCong.sinh.ts khớp mã panel (${kq.muc.length} thanh)` : '✗ thanhCong.sinh.ts LỆCH mã panel — chạy npm run sinh:retouch:thanh-cong');
    process.exit(cu === moi ? 0 : 1);
  }
  if (cu !== moi) writeFileSync(FILE_SINH, moi);
  console.log(`${cu === moi ? '= không đổi' : '✎ đã ghi'} ${relative(APP, FILE_SINH)} — ${kq.muc.length} thanh`);
  console.log(`  bản khai không giải được đường (không vào bảng): ${kq.khongGiai.length}`);
  for (const k of kq.khongGiai) console.log('   · ' + k);
}
