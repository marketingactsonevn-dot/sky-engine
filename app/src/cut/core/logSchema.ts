/**
 * Schema nhật ký quay — cấu hình được.
 *
 * VÌ SAO: hôm nay «A = bắt đầu, B = kết thúc, F = tên file, dữ liệu từ hàng 3» nướng cứng trong
 * `csv.ts`; một log bỏ hàng tiêu đề dự án là mất hàng dữ liệu đầu tiên trong im lặng, một log
 * đảo cột là cắt sai footage với tên đúng. Schema này chỉ mô tả CÁCH ĐỌC — mọi phép đọc vẫn nằm
 * ở `csv.ts`, và `DEFAULT_LOG_SCHEMA` phải cho kết quả byte-identical với hôm nay trên fixture
 * `demo-raw-source-log.csv` (gate `check:cut:csv` canh).
 *
 * ĐẢO MÔ HÌNH 04/09 (lệnh Đại ca «tôi muốn CHỦ ĐỘNG set-up template của các cột log»): nguồn sự
 * thật về vị trí là `cot: LogCotSpec[]` — cột 1, cột 2, cột 3… mỗi cột một vai (hoặc «bỏ qua»)
 * và một tiêu đề. `columns` (Record vai → spec) vẫn còn NGUYÊN HÌNH cũ cho `csv.ts` và importer,
 * nhưng nay là DẪN XUẤT: `dungColumns(cot)` sinh ra nó, `fallbackIndex` chính là chỉ số trong
 * mảng. Không ai ghi vào `columns` nữa — có hai nguồn sự thật là có hai kết quả đọc log.
 *
 * Không có `t()` trong file này: tên vai/chữ cột là DỮ LIỆU, câu cho người đọc dựng ở nơi gọi.
 */

import { parseTimecode } from './timecode';
import { DATA_START_ROW } from './types';

export type LogRole = 'start' | 'end' | 'part' | 'product' | 'detail' | 'fileName';

/** Thứ tự cố định — cũng là thứ tự vẽ trong editor và trong Callout ánh xạ. */
export const LOG_ROLES: readonly LogRole[] = ['start', 'end', 'part', 'product', 'detail', 'fileName'];

export type LogDelimiter = 'auto' | ',' | ';' | '\t';

export interface LogColumnSpec {
  /**
   * Tên tiêu đề nhận ra vai này, VIẾT NHƯ TRONG FILE (giữ hoa/thường để còn sinh placeholder);
   * so khớp qua `normalizeHeader` nên «DETAIl INFOR» và «Detail Infor» là một.
   */
  aliases: string[];
  /** Thiếu vai bắt buộc là không đọc được gì — Áp dụng bị khoá. */
  required: boolean;
  format: 'timecode' | 'text';
  /** Cột theo VỊ TRÍ (0 = A) khi không dò được tiêu đề; `null` = không dùng vai này. */
  fallbackIndex: number | null;
}

/**
 * MỘT CỘT trong file, theo ĐÚNG thứ tự trái → phải (lệnh Đại ca 04/09).
 *
 * VÌ SAO đảo mô hình: bản 04/09 hỏi «vai này nằm ở cột nào», tức bắt người dùng đọc ngược file
 * của chính mình. Đại ca làm file Ở NGOÀI rồi mới nạp vào app, nên câu hỏi đúng là câu ngược
 * lại: «cột 1 của tôi là gì, cột 2 là gì». Mảng này là NGUỒN SỰ THẬT VỀ VỊ TRÍ — `fallbackIndex`
 * của mỗi vai chỉ là CHỈ SỐ trong mảng, sinh ra bởi `dungColumns()`, không ai gõ tay nữa.
 */
export interface LogCotSpec {
  /** Vai của cột; `null` = app BỎ QUA cột này (file thật hay có cột thừa: ghi chú, người quay…). */
  vai: LogRole | null;
  /**
   * Tiêu đề sẽ có ở HÀNG ĐẦU file — cũng là bí danh ĐẦU TIÊN của vai.
   * RỖNG mang nghĩa riêng: cột này KHÔNG dò theo tiêu đề, chỉ đi theo vị trí (file không tiêu đề).
   */
  tieuDe: string;
}

export interface LogSchema {
  id: string;
  name: string;
  /** Hàng tiêu đề (1-based) hoặc tự dò trong 5 hàng đầu. */
  headerRow: 'auto' | number;
  /** Hàng dữ liệu đầu (1-based) hoặc tự suy: ngay dưới tiêu đề. */
  dataStartRow: 'auto' | number;
  delimiter: LogDelimiter;
  /** THỨ TỰ CỘT — nguồn sự thật; sửa qua `datCot()`, đừng sửa rời. */
  cot: LogCotSpec[];
  /**
   * DẪN XUẤT từ `cot` (`dungColumns`), giữ nguyên hình dạng cũ để `csv.ts`/`validate.ts`/importer
   * không phải viết lại. MỘT CHIỀU: không ai được ghi thẳng vào đây, nếu không là hai nguồn sự thật.
   */
  columns: Record<LogRole, LogColumnSpec>;
}

export const DEFAULT_LOG_SCHEMA_ID = 'default';

/** Vai bắt buộc là hợp đồng của APP, không của file lưu: thiếu start/end là không cắt được gì. */
export const BAT_BUOC: Record<LogRole, boolean> = {
  start: true,
  end: true,
  part: false,
  product: false,
  detail: false,
  fileName: false,
};

export const DINH_DANG: Record<LogRole, 'timecode' | 'text'> = {
  start: 'timecode',
  end: 'timecode',
  part: 'text',
  product: 'text',
  detail: 'text',
  fileName: 'text',
};

/**
 * Bí danh GỐC của từng vai — tiêu đề EN của studio + bản VI, để file CÓ tiêu đề vẫn nhận đúng dù
 * Đại ca xếp cột theo thứ tự nào. Tiêu đề người dùng đặt (`cot[i].tieuDe`) luôn đứng TRƯỚC danh
 * sách này.
 */
export const ALIAS_GOC: Record<LogRole, readonly string[]> = {
  start: ['START', 'TC IN', 'IN', 'Time in', 'Bắt đầu', 'Vào', 'Từ'],
  end: ['END', 'TC OUT', 'OUT', 'Time out', 'Kết thúc', 'Ra', 'Đến'],
  part: ['PART', 'Step', 'Scene', 'Bước', 'Phần', 'Cảnh'],
  product: ['PRODUCT', 'Sản phẩm', 'SP'],
  detail: ['DETAIL INFOR', 'Detail info', 'Detail', 'Details', 'Description', 'Notes', 'Note', 'Chi tiết', 'Mô tả', 'Ghi chú'],
  fileName: ['File Name', 'Filename', 'Name', 'Output', 'Clip', 'Tên file', 'Tên'],
};

/** Hợp đồng gốc viết ra thành THỨ TỰ CỘT: A=START … F=File Name — `fallbackIndex` khi không dò được tiêu đề. */
export const DEFAULT_COT: readonly LogCotSpec[] = [
  { vai: 'start', tieuDe: 'START' },
  { vai: 'end', tieuDe: 'END' },
  { vai: 'part', tieuDe: 'PART' },
  { vai: 'product', tieuDe: 'PRODUCT' },
  { vai: 'detail', tieuDe: 'DETAIL INFOR' },
  { vai: 'fileName', tieuDe: 'File Name' },
];

/**
 * Sinh bảng VAI → CỘT từ thứ tự cột. Hàm THUẦN, một chiều — gate `check:cut:csv` canh.
 *
 *   · `fallbackIndex` = chỉ số trong `cot` (vai không có cột ⇒ `null`).
 *   · `aliases` = [tiêu đề người dùng đặt, …bí danh gốc], bỏ trùng theo `normalizeHeader`.
 *   · Tiêu đề rỗng ⇒ `aliases` RỖNG: cột chỉ đi theo vị trí, đúng ý «file tôi không có tiêu đề».
 *   · Một chữ đã là tiêu đề của cột KHÁC thì bị gỡ khỏi bí danh của vai này — hai vai một cột là
 *     cắt sai footage với tên đúng, thà không dò được.
 */
export function dungColumns(cot: readonly LogCotSpec[]): Record<LogRole, LogColumnSpec> {
  const daDatTen = new Set(cot.map((c) => normalizeHeader(c.tieuDe)).filter((k) => k.length > 0));
  const columns = {} as Record<LogRole, LogColumnSpec>;
  for (const vai of LOG_ROLES) {
    const i = cot.findIndex((c) => c.vai === vai);
    const tieuDe = i < 0 ? '' : cot[i].tieuDe.trim();
    const rieng = normalizeHeader(tieuDe);
    const aliases: string[] = [];
    if (tieuDe) {
      const thay = new Set<string>();
      for (const a of [tieuDe, ...ALIAS_GOC[vai]]) {
        const k = normalizeHeader(a);
        if (!k || thay.has(k)) continue;
        if (k !== rieng && daDatTen.has(k)) continue;
        thay.add(k);
        aliases.push(a);
      }
    }
    columns[vai] = {
      aliases,
      required: BAT_BUOC[vai],
      format: DINH_DANG[vai],
      fallbackIndex: i < 0 ? null : i,
    };
  }
  return columns;
}

/** Chốt một schema từ khung + thứ tự cột — CỬA DUY NHẤT sinh ra `columns`. */
export function dungSchema(khung: Omit<LogSchema, 'columns'>): LogSchema {
  const cot = khung.cot.map((c) => ({ vai: c.vai, tieuDe: c.tieuDe }));
  return { ...khung, cot, columns: dungColumns(cot) };
}

/** Đổi thứ tự cột của một schema — mọi nút trong editor đi qua đây, không ai chạm `columns`. */
export function datCot(schema: LogSchema, cot: readonly LogCotSpec[]): LogSchema {
  return dungSchema({ ...schema, cot: cot.map((c) => ({ vai: c.vai, tieuDe: c.tieuDe })) });
}

/**
 * Hợp đồng hôm nay. Giá trị PHẢI byte-identical với bản 04/09 viết tay (gate canh trên fixture
 * `demo-raw-source-log.csv`): `DEFAULT_COT` + `ALIAS_GOC` dựng lại đúng sáu `LogColumnSpec` cũ.
 */
export const DEFAULT_LOG_SCHEMA: LogSchema = dungSchema({
  id: DEFAULT_LOG_SCHEMA_ID,
  name: 'Default',
  headerRow: 'auto',
  dataStartRow: 'auto',
  delimiter: 'auto',
  cot: DEFAULT_COT.map((c) => ({ ...c })),
});

/** Số hàng đầu file được dò tiêu đề — quá 5 là log đã hỏng hơn mức app nên đoán. */
export const HEADER_SCAN_ROWS = 5;

/** trim · NFC · gộp khoảng trắng · thường — hai bàn phím gõ «Bắt đầu» ra hai dãy byte khác nhau. */
export function normalizeHeader(text: string): string {
  return text.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();
}

/** 0 → A … 25 → Z, 26 → AA — chữ cột như Sheets/Excel hiện. */
export function colLetter(index: number): string {
  let n = Math.max(0, Math.floor(index));
  let out = '';
  do {
    out = String.fromCharCode(65 + (n % 26)) + out;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return out;
}

export interface RoleResolution {
  role: LogRole;
  /** Chỉ số cột (0 = A) hoặc null khi vai không có cột. */
  index: number | null;
  /** Chữ cột để in trong câu lỗi; «—» khi không có cột. */
  letter: string;
  via: 'header' | 'position' | 'none';
  /** Chữ tiêu đề thật trong file, khi `via === 'header'`. */
  header?: string;
}

export interface ColumnResolution {
  /** Hàng tiêu đề (1-based) hoặc null khi không dò thấy. */
  headerRow: number | null;
  /** Hàng dữ liệu đầu (1-based). */
  dataStartRow: number;
  delimiter: string;
  roles: Record<LogRole, RoleResolution>;
  /** Vai bắt buộc không có cột — đỏ, khoá Áp dụng. */
  missingRequired: LogRole[];
  /** Vai bắt buộc khớp theo VỊ TRÍ chứ không theo tiêu đề — vàng: có thể đúng, có thể không. */
  positionalRequired: LogRole[];
}

function aliasSet(spec: LogColumnSpec): Set<string> {
  return new Set(spec.aliases.map(normalizeHeader).filter((a) => a.length > 0));
}

/** Gán vai cho từng ô của MỘT hàng theo bí danh; mỗi ô tối đa một vai, mỗi vai tối đa một ô. */
function matchHeaderRow(cells: string[], schema: LogSchema): Map<LogRole, number> {
  const sets = new Map(LOG_ROLES.map((r) => [r, aliasSet(schema.columns[r])] as const));
  const found = new Map<LogRole, number>();
  cells.forEach((cell, index) => {
    const key = normalizeHeader(cell);
    if (!key) return;
    for (const role of LOG_ROLES) {
      if (found.has(role)) continue;
      if (sets.get(role)!.has(key)) {
        found.set(role, index);
        return;
      }
    }
  });
  return found;
}

/**
 * Tìm cột cho từng vai trong các hàng đã tách ô.
 *
 *   1. Hàng tiêu đề: `schema.headerRow` số ⇒ dùng đúng hàng ấy; `'auto'` ⇒ hàng đầu tiên trong
 *      5 hàng đầu có ≥ 2 vai khớp bí danh (một từ trùng ngẫu nhiên không đủ để tin).
 *   2. Vai không khớp tiêu đề ⇒ rơi về `fallbackIndex`, trừ khi cột ấy đã thuộc vai khác theo
 *      tiêu đề (hai vai một cột là cắt sai footage — thà báo thiếu).
 *   3. Hàng dữ liệu đầu: số ⇒ đúng số; `'auto'` ⇒ ngay dưới tiêu đề; không có tiêu đề ⇒ hàng đầu
 *      tiên mà ô bắt đầu VÀ ô kết thúc đều đọc ra timecode, không có thì hàng 3 như hôm nay.
 */
export function resolveColumns(rows: string[][], schema: LogSchema, delimiter = ','): ColumnResolution {
  let headerIndex: number | null = null;
  let matched = new Map<LogRole, number>();

  if (typeof schema.headerRow === 'number') {
    headerIndex = Math.max(0, Math.floor(schema.headerRow) - 1);
    matched = matchHeaderRow(rows[headerIndex] ?? [], schema);
  } else {
    const limit = Math.min(HEADER_SCAN_ROWS, rows.length);
    for (let i = 0; i < limit; i += 1) {
      const m = matchHeaderRow(rows[i] ?? [], schema);
      if (m.size >= 2) {
        headerIndex = i;
        matched = m;
        break;
      }
    }
  }

  const claimed = new Set(matched.values());
  const roles = {} as Record<LogRole, RoleResolution>;
  for (const role of LOG_ROLES) {
    const byHeader = matched.get(role);
    if (byHeader !== undefined) {
      roles[role] = {
        role,
        index: byHeader,
        letter: colLetter(byHeader),
        via: 'header',
        header: (rows[headerIndex!] ?? [])[byHeader]?.trim(),
      };
      continue;
    }
    const fb = schema.columns[role].fallbackIndex;
    if (fb === null || fb < 0 || claimed.has(fb)) {
      roles[role] = { role, index: null, letter: '—', via: 'none' };
    } else {
      roles[role] = { role, index: fb, letter: colLetter(fb), via: 'position' };
    }
  }

  let dataStartRow: number;
  if (typeof schema.dataStartRow === 'number') {
    dataStartRow = Math.max(1, Math.floor(schema.dataStartRow));
  } else if (headerIndex !== null) {
    dataStartRow = headerIndex + 2;
  } else {
    dataStartRow = DATA_START_ROW;
    const si = roles.start.index;
    const ei = roles.end.index;
    if (si !== null && ei !== null) {
      const limit = Math.min(HEADER_SCAN_ROWS, rows.length);
      for (let i = 0; i < limit; i += 1) {
        const r = rows[i] ?? [];
        if (parseTimecode((r[si] ?? '').trim()) !== null && parseTimecode((r[ei] ?? '').trim()) !== null) {
          dataStartRow = i + 1;
          break;
        }
      }
    }
  }

  const missingRequired = LOG_ROLES.filter((r) => schema.columns[r].required && roles[r].index === null);
  const positionalRequired = LOG_ROLES.filter(
    (r) => schema.columns[r].required && roles[r].via === 'position',
  );

  return {
    headerRow: headerIndex === null ? null : headerIndex + 1,
    dataStartRow,
    delimiter,
    roles,
    missingRequired,
    positionalRequired,
  };
}

/** Chữ cột/hàng cho câu lỗi khi người gọi chưa có resolution (validate/naming gọi rời). */
export function lettersOf(resolution?: ColumnResolution | null): {
  start: string;
  end: string;
  part: string;
  fileName: string;
  dataStartRow: number;
} {
  const r = resolution ?? resolveColumns([], DEFAULT_LOG_SCHEMA);
  return {
    start: r.roles.start.letter,
    end: r.roles.end.letter,
    part: r.roles.part.letter,
    fileName: r.roles.fileName.letter,
    dataStartRow: r.dataStartRow,
  };
}

/** Dấu ngăn thật của một schema — «tự động» ghi ra file thì phải là một ký tự cụ thể. */
export function delimiterOf(schema: LogSchema): string {
  return schema.delimiter === 'auto' ? ',' : schema.delimiter;
}

/** Ghép một hàng CSV: ô chứa dấu ngăn/nháy/xuống dòng phải được bọc, không thì file mẫu tự hỏng. */
function noiHang(cells: string[], delim: string): string {
  return cells
    .map((v) => (v.includes(delim) || v.includes('"') || v.includes('\n') ? `"${v.replace(/"/g, '""')}"` : v))
    .join(delim);
}

/** Hai hàng dữ liệu mẫu — đủ để thấy một clip nối tiếp clip trước, không nhiều hơn. */
const MAU_HANG: readonly Record<LogRole, string>[] = [
  {
    start: '0:00:00',
    end: '0:00:30',
    part: 'Intro',
    product: '-',
    detail: 'Before/after',
    fileName: 'PROJECT_L1 Intro - Before/after',
  },
  {
    start: '0:00:30',
    end: '0:01:10',
    part: 'Step 1',
    product: 'Serum',
    detail: 'Apply',
    fileName: 'PROJECT_L1 Step 1 - Apply',
  },
];

/** Hàng tiêu đề mẫu sinh từ THỨ TỰ CỘT — cho placeholder ô dán và cho file mẫu tải về. */
export function schemaSampleHeader(schema: LogSchema): string {
  const delim = delimiterOf(schema);
  return noiHang(
    schema.cot.map((c) => c.tieuDe.trim() || (c.vai ? ALIAS_GOC[c.vai][0] : '')),
    delim,
  );
}

/** Hàng dữ liệu mẫu đi cùng `schemaSampleHeader`, cùng thứ tự cột; cột bị bỏ qua để trống. */
export function schemaSampleRow(schema: LogSchema, thuTu = 0): string {
  const mau = MAU_HANG[Math.min(Math.max(0, thuTu), MAU_HANG.length - 1)];
  return noiHang(
    schema.cot.map((c) => (c.vai ? mau[c.vai] : '')),
    delimiterOf(schema),
  );
}

/**
 * FILE MẪU tải về — mấu chốt của lệnh «tôi sẽ làm các file ở ngoài».
 *
 * Ghi ra ĐÚNG cái template đang đặt, kể cả hàng tiêu đề nằm ở hàng 2 và dữ liệu bắt đầu ở hàng 4:
 * các hàng trước được chèn RỖNG, để Đại ca mở file lên là thấy hình dạng app sẽ đọc, không phải
 * đoán. Mở bằng Excel/Sheets, gõ đè lên hai hàng mẫu, lưu lại — nạp vào là khớp.
 */
export function sinhFileMau(schema: LogSchema): string {
  const delim = delimiterOf(schema);
  const rong = Math.max(1, schema.cot.length);
  const hangTrong = () => noiHang(Array.from({ length: rong }, () => ''), delim);

  const dong: string[] = [];
  const dongTieuDe = typeof schema.headerRow === 'number' ? Math.max(1, Math.floor(schema.headerRow)) : 1;
  while (dong.length < dongTieuDe - 1) dong.push(hangTrong());
  dong.push(schemaSampleHeader(schema));

  const dongDau =
    typeof schema.dataStartRow === 'number'
      ? Math.max(dongTieuDe + 1, Math.floor(schema.dataStartRow))
      : dongTieuDe + 1;
  while (dong.length < dongDau - 1) dong.push(hangTrong());
  for (let i = 0; i < MAU_HANG.length; i += 1) dong.push(schemaSampleRow(schema, i));

  return `${dong.join('\n')}\n`;
}

/**
 * Đọc THỨ TỰ CỘT thẳng từ file người dùng chọn («Dò từ file…»).
 *
 * Trả về một `cot` dài đúng bằng hàng tiêu đề của file — mọi cột đều có mặt, kể cả cột app không
 * hiểu (vai `null`), vì bỏ sót một cột là lệch mọi cột sau nó. `null` = không hàng nào trong 5
 * hàng đầu trông giống tiêu đề; nơi gọi giữ nguyên template đang có.
 */
export function doCotTuFile(rows: string[][], schema: LogSchema): LogCotSpec[] | null {
  const vaiCua = (text: string, daDung: Set<LogRole>): LogRole | null => {
    const k = normalizeHeader(text);
    if (!k) return null;
    // Tiêu đề trong template hiện tại thắng trước, rồi mới tới bí danh gốc EN/VI.
    for (const bo of [schema.columns, null]) {
      for (const vai of LOG_ROLES) {
        if (daDung.has(vai)) continue;
        const ds = bo ? bo[vai].aliases : ALIAS_GOC[vai];
        if (ds.some((a) => normalizeHeader(a) === k)) return vai;
      }
    }
    return null;
  };

  const limit = Math.min(HEADER_SCAN_ROWS, rows.length);
  const quet = typeof schema.headerRow === 'number' ? [Math.max(0, Math.floor(schema.headerRow) - 1)] : Array.from({ length: limit }, (_, i) => i);
  for (const i of quet) {
    const cells = rows[i];
    if (!cells) continue;
    const daDung = new Set<LogRole>();
    const cot = cells.map((c) => {
      const vai = vaiCua(c, daDung);
      if (vai) daDung.add(vai);
      return { vai, tieuDe: c.trim() };
    });
    if (daDung.size >= 2) return cot;
  }
  return null;
}

const DELIMITERS: readonly LogDelimiter[] = ['auto', ',', ';', '\t'];

function rowRule(value: unknown): 'auto' | number | null {
  if (value === 'auto') return 'auto';
  if (typeof value === 'number' && Number.isFinite(value) && value >= 1 && value <= 1000) {
    return Math.floor(value);
  }
  return null;
}

/** Trần số cột — 702 = ZZ, quá đó là blob hỏng chứ không phải bảng tính. */
const TRAN_COT = 702;

/**
 * ĐƯỜNG DI TRÚ: schema đời 04/09 (chỉ có `columns`) → thứ tự cột.
 *
 * Vai nào có `fallbackIndex` thì ngồi đúng ô ấy, khoảng trống thành cột «bỏ qua», `tieuDe` lấy
 * `aliases[0]` — bí danh đầu chính là chữ người dùng (hoặc mặc định) đã chọn. Hai vai từng trỏ
 * cùng một cột (mô hình cũ cho phép) thì vai sau bị đẩy xuống cuối: mất chỗ còn hơn mất vai.
 * Bí danh RỖNG ⇒ `tieuDe` rỗng ⇒ vẫn chỉ đọc theo vị trí, đúng như hôm qua.
 */
export function cotTuColumns(columns: Record<LogRole, LogColumnSpec>): LogCotSpec[] {
  const cot: LogCotSpec[] = [];
  const day: LogCotSpec[] = [];
  const dungDuoc = LOG_ROLES.filter((r) => {
    const fb = columns[r].fallbackIndex;
    return fb !== null && fb >= 0 && fb < TRAN_COT;
  }).sort((a, b) => (columns[a].fallbackIndex ?? 0) - (columns[b].fallbackIndex ?? 0));

  for (const vai of dungDuoc) {
    const i = columns[vai].fallbackIndex as number;
    const spec: LogCotSpec = { vai, tieuDe: columns[vai].aliases[0] ?? '' };
    if (i < cot.length && cot[i].vai !== null) {
      day.push(spec);
      continue;
    }
    while (cot.length <= i) cot.push({ vai: null, tieuDe: '' });
    cot[i] = spec;
  }
  cot.push(...day);
  return cot.length > 0 ? cot : DEFAULT_COT.map((c) => ({ ...c }));
}

/**
 * Đọc một schema từ blob (localStorage/preset) — sai kiểu ở đâu thì lấy mặc định ở đó, hỏng
 * cả khung thì null. Không bao giờ ném: blob hỏng không được làm app trắng màn.
 *
 * `columns` trong blob KHÔNG được tin: nó là dẫn xuất. Có `cot` thì đọc `cot`; không có (file dự
 * án/cài đặt đời trước) thì suy ra từ `columns` rồi dựng lại — một chiều, luôn.
 */
export function normalizeLogSchema(raw: unknown): LogSchema | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  if (typeof o.id !== 'string' || !o.id || typeof o.name !== 'string') return null;

  let cot: LogCotSpec[] | null = null;
  if (Array.isArray(o.cot)) {
    const daCoVai = new Set<LogRole>();
    cot = o.cot.slice(0, TRAN_COT).map((c) => {
      const x = (c && typeof c === 'object' ? c : {}) as Record<string, unknown>;
      const tieuDe = typeof x.tieuDe === 'string' ? x.tieuDe.trim() : '';
      const thô = typeof x.vai === 'string' ? (x.vai as LogRole) : null;
      // Một vai chỉ được ở MỘT cột: bản xuất hiện sau thành cột bỏ qua, không im lặng ghi đè.
      const vai = thô && LOG_ROLES.includes(thô) && !daCoVai.has(thô) ? thô : null;
      if (vai) daCoVai.add(vai);
      return { vai, tieuDe };
    });
    if (cot.length === 0) cot = null;
  }

  if (!cot) {
    const cols = (o.columns && typeof o.columns === 'object' ? o.columns : {}) as Record<string, unknown>;
    const columns = {} as Record<LogRole, LogColumnSpec>;
    for (const role of LOG_ROLES) {
      const d = DEFAULT_LOG_SCHEMA.columns[role];
      const c = (cols[role] && typeof cols[role] === 'object' ? cols[role] : {}) as Record<string, unknown>;
      const aliases = Array.isArray(c.aliases)
        ? c.aliases.filter((a): a is string => typeof a === 'string').map((a) => a.trim()).filter(Boolean)
        : [...d.aliases];
      const fb = c.fallbackIndex;
      columns[role] = {
        aliases,
        required: d.required,
        format: d.format,
        fallbackIndex:
          fb === null
            ? null
            : typeof fb === 'number' && Number.isFinite(fb) && fb >= 0 && fb < TRAN_COT
              ? Math.floor(fb)
              : d.fallbackIndex,
      };
    }
    cot = cotTuColumns(columns);
  }

  return dungSchema({
    id: o.id,
    name: o.name,
    headerRow: rowRule(o.headerRow) ?? 'auto',
    dataStartRow: rowRule(o.dataStartRow) ?? 'auto',
    delimiter: DELIMITERS.includes(o.delimiter as LogDelimiter) ? (o.delimiter as LogDelimiter) : 'auto',
    cot,
  });
}

/** So hai schema theo NỘI DUNG (bỏ id/name) — «Đặt lại» chỉ sáng khi thật sự khác mặc định. */
export function logSchemaEquals(a: LogSchema, b: LogSchema): boolean {
  if (a.headerRow !== b.headerRow || a.dataStartRow !== b.dataStartRow || a.delimiter !== b.delimiter) {
    return false;
  }
  return (
    a.cot.length === b.cot.length &&
    a.cot.every((c, i) => c.vai === b.cot[i].vai && c.tieuDe.trim() === b.cot[i].tieuDe.trim())
  );
}
