/**
 * GIỌNG ĐỌC TIẾNG VIỆT (HM-AI-21) — phần THUẦN: lời, tên file, thư mục, lý do nút, xếp giọng.
 *
 * Việc: Boss gõ lời quảng cáo gói chụp → máy đọc bằng giọng tiếng Việt của CHÍNH máy Mac → một FILE
 * WAV MỚI nằm trong THƯ MỤC DỰ ÁN (không phải sân tạm: mở lại dự án mai vẫn còn) → dải mới trên lane
 * Audio qua đúng đường «thêm file âm thanh» sẵn có (`Timeline.datFileAmThanhVaoLane`). Không tải gì,
 * không model mới, không đụng tiếng gốc/luật câm-mở (quyết định 2(d) «tạo FILE MỚI trên lane Audio»).
 * Bộ chạy + giấy phép: đầu `src-tauri/src/giong_doc.rs`.
 *
 * File này KHÔNG import Tauri/React — gate `check:tts:vi` nạp thẳng bằng `tsx`.
 */

/** Đổi khi cách đặt tên/đọc đổi ⇒ tên file đổi ⇒ không dùng lại nhầm file của phiên bản cũ. */
export const PHIEN_BAN_GIONG_DOC = 1;

/** Trần ký tự — PHẢI trùng `TRAN_KY_TU` của `giong_doc.rs` (gate so hai đầu). */
export const TRAN_KY_TU_LOI = 4000;

/** Kẹp hệ số tốc độ — PHẢI trùng `TOC_DO_MIN`/`TOC_DO_MAX` của `giong_doc.rs`. */
export const TOC_DO_MIN = 0.5;
export const TOC_DO_MAX = 1.5;

/** Thư mục con trong thư mục dự án. */
export const THU_MUC_CON_GIONG_DOC = 'giong-doc';

/**
 * Fade của dải giọng đọc: KHÔNG CÓ. Đo 24/09 (`silencedetect -45 dB`): cả ba giọng bắt đầu nói ở
 * mẫu ĐẦU TIÊN — fade-in 1 s mặc định của dải nhạc sẽ đè chữ đầu xuống dưới −9 dB. Nhạc nền thì
 * fade; lời thì không.
 */
export const FADE_GIONG_DOC_SEC = 0;

/** Một giọng tiếng Việt của máy — trùng `GiongMay` của Rust. */
export interface GiongMay {
  id: string;
  ten: string;
  ngonNgu: string;
  /** 1 mặc định · 2 nâng cao · 3 cao cấp. */
  chatLuong: number;
}

export interface DanhSachGiong {
  hoTro: boolean;
  giong: GiongMay[];
}

/** Kết quả của `giong_doc_tao` — trùng `KetQuaGiongDoc` của Rust. */
export interface KetQuaGiongDoc {
  duong: string;
  khung: number;
  tanSo: number;
}

/* ═════════════════════════════════════════════════════════════════════════════════════════════
 * LỜI
 * ═════════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * Chuẩn hoá lời trước khi đọc VÀ trước khi băm tên file — một lời, một dạng.
 *
 * NFC là chốt quan trọng nhất: chữ dán từ Finder/PDF/Zalo hay ở dạng TỔ HỢP (NFD — «ệ» thành
 * `e` + `̣` + `̂`). Hai dạng đọc ra giống nhau trên màn hình mà khác byte: không NFC thì cùng một lời
 * ra hai tên file, và đếm ký tự lệch (NFD dài gấp 2–3 lần).
 */
export function chuanHoaLoi(s: string): string {
  return s
    .normalize('NFC')
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t\u00a0]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export type LoiKhongDoc = 'rong' | 'qua-dai';

/** Đếm ký tự như Rust (`chars().count()` = điểm mã), trên lời ĐÃ chuẩn hoá. */
export function demKyTu(loi: string): number {
  return [...loi].length;
}

export function kiemLoi(loiDaChuanHoa: string): LoiKhongDoc | null {
  if (loiDaChuanHoa.length === 0) return 'rong';
  if (demKyTu(loiDaChuanHoa) > TRAN_KY_TU_LOI) return 'qua-dai';
  return null;
}

export function kepTocDo(x: number): number {
  if (!Number.isFinite(x)) return 1;
  return Math.min(TOC_DO_MAX, Math.max(TOC_DO_MIN, x));
}

/* ═════════════════════════════════════════════════════════════════════════════════════════════
 * TÊN FILE + THƯ MỤC
 * ═════════════════════════════════════════════════════════════════════════════════════════════ */

/** Bỏ dấu tiếng Việt (đ/Đ không phải dấu tổ hợp nên đổi tay). */
export function boDau(s: string): string {
  return s.normalize('NFD').replace(/\p{M}+/gu, '').replace(/đ/g, 'd').replace(/Đ/g, 'D');
}

/** FNV-1a 32 bit — đủ để tách hai lời khác nhau trong một thư mục, không cần crypto. */
function fnv1a(s: string): string {
  let h = 0x811c9dc5;
  for (const b of new TextEncoder().encode(s)) {
    h ^= b;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

/**
 * `giong-doc-<5 chữ đầu không dấu>-<băm 8 hex>.wav`. Băm gồm phiên bản + giọng + tốc độ + lời ⇒
 * cùng lời cùng giọng cùng tốc độ = cùng tên (bấm lại không đẻ file thứ hai); đổi một thứ = tên mới
 * (không ghi đè file mà một dải khác đang dùng). Phần chữ chỉ để Boss nhận ra file trong Finder.
 */
export function tenFileGiongDoc(p: { loi: string; giongId: string; tocDo: number }): string {
  const loi = chuanHoaLoi(p.loi);
  const chu = boDau(loi).toLowerCase().match(/[a-z0-9]+/g) ?? [];
  let slug = '';
  for (const w of chu.slice(0, 5)) {
    const moi = slug ? `${slug}-${w}` : w;
    if (moi.length > 32) break;
    slug = moi;
  }
  const bam = fnv1a(`${PHIEN_BAN_GIONG_DOC}|${p.giongId}|${kepTocDo(p.tocDo).toFixed(2)}|${loi}`);
  return `giong-doc-${slug || 'loi'}-${bam}.wav`;
}

function coDuongThat(p: string | null | undefined): p is string {
  return !!p && !p.startsWith('web:');
}

/** Ghép đường theo đúng kiểu gạch của chính nó — cùng lẽ `proposeOutputDir`. */
function ghep(thuMuc: string, ten: string): string {
  const sep = thuMuc.includes('\\') && !thuMuc.includes('/') ? '\\' : '/';
  return thuMuc.endsWith(sep) ? `${thuMuc}${ten}` : `${thuMuc}${sep}${ten}`;
}

/**
 * THƯ MỤC DỰ ÁN của giọng đọc:
 *   1. có video nguồn thật ⇒ `<thư mục video>/giong-doc` — cạnh footage của buổi quay, đi theo khi
 *      Boss chép cả buổi sang ổ khác;
 *   2. không có (dự án Mẫu dựng/recap chỉ ảnh) ⇒ `<thư mục xuất>/giong-doc`;
 *   3. không có cả hai ⇒ `null` — nút nói «mở video hoặc chọn thư mục xuất trước», KHÔNG rơi về một
 *      thư mục tạm mà lần mở sau không còn.
 */
export function thuMucGiongDoc(p: { sourcePath?: string | null; outputDir?: string | null }): string | null {
  if (coDuongThat(p.sourcePath)) {
    const cat = Math.max(p.sourcePath.lastIndexOf('/'), p.sourcePath.lastIndexOf('\\'));
    if (cat > 0) return `${p.sourcePath.slice(0, cat)}${p.sourcePath[cat]}${THU_MUC_CON_GIONG_DOC}`;
  }
  if (coDuongThat(p.outputDir)) return ghep(p.outputDir, THU_MUC_CON_GIONG_DOC);
  return null;
}

export function duongGiongDoc(thuMuc: string, ten: string): string {
  return ghep(thuMuc, ten);
}

/** Tên dải: vài chữ đầu của lời (UI ghép thêm nhãn «Giọng đọc»). */
export function tomTatLoi(loi: string, tran = 36): string {
  const mot = chuanHoaLoi(loi).replace(/\s+/g, ' ');
  if ([...mot].length <= tran) return mot;
  return `${[...mot].slice(0, tran).join('').replace(/\s+\S*$/, '')}…`;
}

/* ═════════════════════════════════════════════════════════════════════════════════════════════
 * GIỌNG
 * ═════════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * Tên vùng của thẻ Unicode `-u-sd-vn??` (ISO 3166-2:VN) — khoá i18n (tên tiếng Anh), UI dịch qua `t()`;
 * bản Việt ở `lib/i18n.cut.ts`. Thẻ lạ ⇒ in mã (không dịch).
 */
const VUNG: Readonly<Record<string, string>> = { vnct: 'Can Tho', vnhn: 'Hanoi', vnsg: 'Ho Chi Minh City' };

export function vungGiong(ngonNgu: string): string | null {
  const m = /-u-sd-([a-z0-9]+)/i.exec(ngonNgu);
  if (!m) return null;
  const k = m[1].toLowerCase();
  return VUNG[k] ?? k.toUpperCase();
}

/** Khoá i18n (tiếng Anh) của bậc chất lượng. */
export function nhanChatLuong(q: number): string {
  if (q >= 3) return 'Premium';
  if (q === 2) return 'Enhanced';
  return 'Basic';
}

/**
 * Biến thể gói giọng đọc từ mã (`com.apple.voice.compact.…` / `….super-compact.…`) — khoá i18n. Đo 24/09: hai
 * «Linh» cùng tên cùng bậc mà ra file KHÁC nhau (85 684 vs 85 173 khung cho cùng một câu) ⇒ là hai giọng thật,
 * phải phân biệt được trong ô chọn.
 */
export function bienTheGiong(id: string): string | null {
  if (id.includes('.super-compact.')) return 'Super-compact';
  if (id.includes('.compact.')) return 'Compact';
  return null;
}

/**
 * Nhãn ô chọn giọng, dạng khoá để UI dịch: [tên, bậc, vùng?, biến thể?]. Biến thể CHỈ hiện khi hai giọng
 * trùng mọi phần còn lại — không bày chữ kỹ thuật khi không cần.
 */
export interface NhanGiong {
  ten: string;
  /** Khoá i18n của bậc chất lượng. */
  bac: string;
  /** Khoá i18n của vùng (`vungGiong`); thẻ lạ thì là mã in hoa, `t()` trả nguyên. */
  vung: string | null;
  /** Khoá i18n của biến thể — chỉ khi trùng nhãn. */
  bienThe: string | null;
}

export function phanNhanGiong(ds: readonly GiongMay[]): Map<string, NhanGiong> {
  const goc = (g: GiongMay) => `${g.ten}|${nhanChatLuong(g.chatLuong)}|${vungGiong(g.ngonNgu) ?? ''}`;
  const dem = new Map<string, number>();
  for (const g of ds) dem.set(goc(g), (dem.get(goc(g)) ?? 0) + 1);
  return new Map(ds.map((g) => [g.id, {
    ten: g.ten,
    bac: nhanChatLuong(g.chatLuong),
    vung: vungGiong(g.ngonNgu),
    bienThe: (dem.get(goc(g)) ?? 0) > 1 ? bienTheGiong(g.id) : null,
  }]));
}

/** Giọng tốt trước; cùng bậc thì bản «vi-VN» trơn trước bản vùng, bản gọn trước bản siêu gọn. */
export function xepGiong(ds: readonly GiongMay[]): GiongMay[] {
  const phat = (g: GiongMay) => (g.id.includes('super-compact') ? 1 : 0);
  return [...ds].sort(
    (a, b) =>
      b.chatLuong - a.chatLuong ||
      Number(vungGiong(a.ngonNgu) !== null) - Number(vungGiong(b.ngonNgu) !== null) ||
      phat(a) - phat(b) ||
      a.ten.localeCompare(b.ten) ||
      a.id.localeCompare(b.id),
  );
}

/* ═════════════════════════════════════════════════════════════════════════════════════════════
 * LÝ DO NÚT — «KHÔNG NÚT GIẢ»
 * ═════════════════════════════════════════════════════════════════════════════════════════════ */

export type LyDoGiongDoc = 'ban-web' | 'dang-hoi' | 'khong-ho-tro' | 'khong-co-giong' | 'chua-co-thu-muc';

/**
 * Lý do nút giọng đọc CHƯA bấm được, theo THỨ TỰ SỬA: bản web (không có máy đọc) → đang hỏi máy →
 * máy không phải Mac → Mac không có giọng tiếng Việt → chưa có thư mục dự án. `null` = bấm được.
 */
export function lyDoGiongDoc(tt: DanhSachGiong | null, trongVo: boolean, thuMuc: string | null): LyDoGiongDoc | null {
  if (!trongVo) return 'ban-web';
  if (tt === null) return 'dang-hoi';
  if (!tt.hoTro) return 'khong-ho-tro';
  if (tt.giong.length === 0) return 'khong-co-giong';
  if (thuMuc === null) return 'chua-co-thu-muc';
  return null;
}

/** Câu lý do (khoá i18n tiếng Anh) — cho `title` của nút và dòng cảnh báo trong hộp. */
export const CAU_LY_DO_GIONG_DOC: Readonly<Record<LyDoGiongDoc, string>> = {
  'ban-web': 'AI voice-over needs the desktop app: it uses the voices of this Mac.',
  'dang-hoi': 'Checking the Vietnamese voices of this Mac…',
  'khong-ho-tro': 'AI voice-over uses the voices of macOS — this computer is not a Mac.',
  'khong-co-giong': 'This Mac has no Vietnamese voice. Add one in System Settings › Accessibility › Spoken Content › System Voice › Manage Voices.',
  'chua-co-thu-muc': 'Load a video or choose an output folder first — the voice file is saved next to the project.',
};

/** Mã lỗi của Rust → khoá i18n. Mã lạ ⇒ câu chung + mã thô (người sửa cần đọc được nó). */
export function cauLoiGiongDoc(ma: string): { khoa: string; chiTiet?: string } {
  if (ma === 'khong-co-giong') return { khoa: 'That voice is no longer on this Mac. Pick another one.' };
  if (ma === 'khong-co-khung' || ma === 'loi-rong') return { khoa: 'The voice produced no sound for this text.' };
  if (ma.startsWith('khong-ghi-duoc')) return { khoa: 'Could not write the voice file into the project folder.', chiTiet: ma };
  if (ma === 'khong-ghi-du' || ma === 'wav-hong') return { khoa: 'The voice file came out incomplete.' };
  if (ma.startsWith('loi-qua-dai')) return { khoa: 'The text is too long.' };
  if (ma === 'bo-doc-treo') return { khoa: 'The voices of this Mac did not answer.' };
  return { khoa: 'Could not make the voice-over.', chiTiet: ma };
}
