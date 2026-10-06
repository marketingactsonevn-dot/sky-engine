/**
 * LUẬT EXIF → PRESET TỰ ÁP KHI NHẬP ẢNH (HM-RT-26) — phần THUẦN: kiểu, khớp, kế hoạch, lưu.
 *
 * VIỆC. Mỗi luật = điều kiện trên thông số chụp (máy · SỐ SERI thân máy · ống · khoảng ISO / f / tiêu
 * cự · thư mục) → một bộ preset THEO TAB (tối đa một preset mỗi tab). Ảnh VỪA NHẬP (`addPhotos`) mà
 * chưa ai chỉnh thì luật khớp được áp, theo thứ tự danh sách, MỘT bước undo cho cả lượt nhập. Ví dụ
 * của Boss: máy phụ lệch màu tự cân; ISO ≥ 3200 tự bật khử nhiễu; thư mục «Ngoại cảnh» nhận preset
 * ngoài trời.
 *
 * Học từ RawTherapee «Dynamic Profile Rules» (GPL-3 — chỉ học ý, mã viết lại theo cách SKY):
 * `rtengine/dynamicprofile.{h,cc}` (điều kiện = khoảng số + chuỗi tuỳ chọn, `re:` là regex không phân
 * biệt hoa thường; luật khớp CHỒNG theo thứ tự) và `rtgui/thumbnail.cc` (chỉ áp cho ảnh CHƯA có hồ sơ
 * chỉnh). Ở RT mỗi luật trỏ MỘT hồ sơ; «preset theo tab» là phần SKY mở rộng — cùng khuôn preset tab mà
 * `applyTabPreset` đã dùng (`applySectionValues`, `SECTION_SCOPE`), không dựng đường áp thứ hai.
 *
 * BỐN LUẬT KHỚP (một chỗ, `luatKhop`):
 *   · chuỗi (máy, ống, thư mục): CHỨA, không phân biệt hoa thường, so sau khi chuẩn hoá Unicode NFC —
 *     đường dẫn macOS hay ở dạng NFD («Ngoại cảnh» gõ tay là NFC), không chuẩn hoá là thư mục tiếng
 *     Việt không bao giờ khớp. Tiền tố `re:` = biểu thức chính quy (cờ `iu`); regex hỏng ⇒ KHÔNG khớp.
 *   · seri: TRÙNG hẳn (bỏ khoảng trắng, không phân biệt hoa thường) — «chứa» với seri là hai thân
 *     máy khớp nhầm nhau (123 ⊂ 51234).
 *   · khoảng số: `tu ≤ x ≤ den`, vế nào trống là không chặn vế đó; ảnh THIẾU thông số mà luật có đặt
 *     khoảng ⇒ không khớp (không đoán).
 *   · thư mục: so với THƯ MỤC CHỨA ảnh (đường dẫn trừ tên file), không với tên file.
 *
 * CHỒNG: luật sau đè luật trước TRÊN CÙNG TAB (preset tab ghi trọn mọi trường của tab ⇒ «áp A rồi
 * B» = «áp B»); khác tab thì cộng dồn. Chip trên ảnh kể tên những luật CÒN góp ít nhất một tab.
 *
 * LƯU: localStorage `retouch.luatExif.v1` (cùng khuôn `retouch.exportPrefs.v1`) — cấu hình của MÁY
 * này, không vào phiên, không vào preset, không gửi engine. Bản ghi hỏng ⇒ danh sách rỗng (= hành vi
 * cũ), không bao giờ ném. Seri studio gõ vào luật nằm ở đây, KHÔNG đi vào `sessions/*.json`.
 */
import type { ThongSoChup } from './api';
import { applySectionValues, type RetouchParams, type SectionId, SECTION_SCOPE } from './types';

/** Điều kiện của một luật. Mọi trường TUỲ CHỌN; vắng/rỗng = không xét trường đó. */
export interface DieuKienLuat {
  /** Máy ảnh (Make + Model engine đã gộp, vd «Canon EOS R5m2»). Chứa / `re:`. */
  mayAnh?: string;
  /** Số seri thân máy — trùng hẳn. */
  seri?: string;
  /** Ống kính. Chứa / `re:`. */
  ongKinh?: string;
  isoTu?: number | null;
  isoDen?: number | null;
  fTu?: number | null;
  fDen?: number | null;
  /** Tiêu cự THẬT (mm) như EXIF ghi, không quy 35mm. */
  tieuCuTu?: number | null;
  tieuCuDen?: number | null;
  /** Thư mục chứa ảnh. Chứa / `re:`. */
  thuMuc?: string;
}

export interface LuatExif {
  id: string;
  ten: string;
  /** Tắt = giữ luật nhưng không áp (thử tắt một luật mà không phải xoá rồi khai lại). */
  bat: boolean;
  dieuKien: DieuKienLuat;
  /** Id preset tab (`TabPreset.id`, dạng `<tab>/<tên file>`), tối đa một mỗi tab. Id treo ⇒ bỏ qua. */
  presetIds: string[];
}

/** Phần của `TabPreset` luật cần — khai hẹp để lib này không kéo cả `api.ts` vào bài kiểm thuần. */
export interface PresetChoLuat {
  id: string;
  name: string;
  section: string;
  values: Record<string, unknown>;
}

export interface BuocLuat {
  section: SectionId;
  presetId: string;
  presetTen: string;
  values: Record<string, unknown>;
  /** Tên luật đã chọn preset này (luật SAU CÙNG khớp có preset cho tab này). */
  luatTen: string;
}

export interface KeHoachLuat {
  /** Tên các luật còn góp ít nhất một tab, theo thứ tự danh sách. Rỗng ⇒ không áp gì. */
  tenLuat: string[];
  buoc: BuocLuat[];
}

export const LUAT_EXIF_KEY = 'retouch.luatExif.v1';
/** Trần số luật — danh sách dài hơn là cấu hình vượt khỏi thứ một người đọc lại được. */
export const TOI_DA_LUAT = 50;
/** Trần độ dài một chuỗi điều kiện (một regex tai hoạ không đáng giá cái giá khớp 300 ảnh). */
const TRAN_CHUOI = 200;

/* ═══════════════════════════════════════════════════════════════════════════════════ KHỚP ═══ */

const chuan = (s: string): string => s.normalize('NFC').toLowerCase().trim();

/** Chuỗi điều kiện là regex (`re:…`) — trả regex đã dựng, `null` nếu hỏng. Không phải regex ⇒ `undefined`. */
export function regexCua(mau: string): RegExp | null | undefined {
  const m = mau.trim();
  if (!m.toLowerCase().startsWith('re:')) return undefined;
  try {
    return new RegExp(m.slice(3).normalize('NFC'), 'iu');
  } catch {
    return null;
  }
}

/** Một điều kiện chuỗi: vắng ⇒ đạt; giá trị ảnh vắng ⇒ trượt; `re:` ⇒ regex; còn lại ⇒ CHỨA. */
function khopChuoi(mau: string | undefined, giaTri: string | undefined): boolean {
  if (!mau || !mau.trim()) return true;
  if (giaTri === undefined || giaTri === '') return false;
  const re = regexCua(mau);
  if (re === null) return false;
  if (re) return re.test(giaTri.normalize('NFC'));
  return chuan(giaTri).includes(chuan(mau));
}

function khopKhoang(tu: number | null | undefined, den: number | null | undefined, x: number | undefined): boolean {
  const coTu = typeof tu === 'number' && Number.isFinite(tu);
  const coDen = typeof den === 'number' && Number.isFinite(den);
  if (!coTu && !coDen) return true;
  if (typeof x !== 'number' || !Number.isFinite(x)) return false;
  return (!coTu || x >= (tu as number)) && (!coDen || x <= (den as number));
}

/** Thư mục chứa của một đường dẫn (bỏ tên file). Chấp cả `\` của Windows. */
export function thuMucCua(duong: string): string {
  const i = Math.max(duong.lastIndexOf('/'), duong.lastIndexOf('\\'));
  return i > 0 ? duong.slice(0, i) : '';
}

export function luatKhop(luat: LuatExif, exif: ThongSoChup, duong: string): boolean {
  const d = luat.dieuKien;
  const seri = d.seri?.trim();
  if (seri) {
    if (!exif.serial || chuan(exif.serial) !== chuan(seri)) return false;
  }
  return (
    khopChuoi(d.mayAnh, exif.camera) &&
    khopChuoi(d.ongKinh, exif.lens) &&
    khopChuoi(d.thuMuc, thuMucCua(duong)) &&
    khopKhoang(d.isoTu, d.isoDen, exif.iso) &&
    khopKhoang(d.fTu, d.fDen, exif.aperture) &&
    khopKhoang(d.tieuCuTu, d.tieuCuDen, exif.focal_mm)
  );
}

/** Luật có ĐIỀU KIỆN nào cần EXIF không (không ⇒ chỉ thư mục/không điều kiện: không phải hỏi engine). */
export function canExif(luat: LuatExif): boolean {
  const d = luat.dieuKien;
  return Boolean(
    d.mayAnh?.trim() || d.seri?.trim() || d.ongKinh?.trim() ||
    [d.isoTu, d.isoDen, d.fTu, d.fDen, d.tieuCuTu, d.tieuCuDen].some((v) => typeof v === 'number'),
  );
}

/** Luật có dùng được không: bật, có ít nhất một preset. */
export function luatCoHieuLuc(luat: LuatExif): boolean {
  return luat.bat && luat.presetIds.length > 0;
}

/** Preset → tab hợp lệ (tab có phạm vi tham số). `design`/`ai` rỗng phạm vi ⇒ không áp được. */
function tabCua(p: PresetChoLuat): SectionId | null {
  const s = p.section as SectionId;
  return s in SECTION_SCOPE && SECTION_SCOPE[s].length > 0 ? s : null;
}

/**
 * Kế hoạch áp cho MỘT ảnh: luật khớp theo thứ tự, luật sau đè luật trước cùng tab.
 * Preset treo (đã xoá) hoặc tab không áp được ⇒ bỏ qua preset đó, luật vẫn xét các preset khác.
 */
export function keHoachLuat(
  ds: readonly LuatExif[],
  presets: readonly PresetChoLuat[],
  exif: ThongSoChup,
  duong: string,
): KeHoachLuat {
  const theoId = new Map(presets.map((p) => [p.id, p]));
  const theoTab = new Map<SectionId, BuocLuat>();
  for (const luat of ds) {
    if (!luatCoHieuLuc(luat) || !luatKhop(luat, exif, duong)) continue;
    for (const id of luat.presetIds) {
      const p = theoId.get(id);
      const tab = p ? tabCua(p) : null;
      if (!p || !tab) continue;
      theoTab.set(tab, { section: tab, presetId: p.id, presetTen: p.name, values: p.values, luatTen: luat.ten });
    }
  }
  const buoc = [...theoTab.values()];
  const gop = new Set(buoc.map((b) => b.luatTen));
  return { tenLuat: [...new Set(ds.filter((l) => gop.has(l.ten)).map((l) => l.ten))], buoc };
}

/** Áp kế hoạch lên một cây tham số — MỘT đường với `applyTabPreset` (`applySectionValues` từng tab). */
export function apKeHoach(params: RetouchParams, buoc: readonly BuocLuat[]): RetouchParams {
  return buoc.reduce((p, b) => applySectionValues(p, b.section, b.values), params);
}

/* ═════════════════════════════════════════════════════════════════════════════ LƯU / ĐỌC ═══ */

const soHoacNull = (v: unknown): number | null =>
  typeof v === 'number' && Number.isFinite(v) ? v : null;
const chuoiGon = (v: unknown): string | undefined =>
  typeof v === 'string' && v.trim() ? v.slice(0, TRAN_CHUOI) : undefined;

/** Đọc khoan dung một mảng luật (từ localStorage hay từ bất kỳ đâu). Mục hỏng bị bỏ, không ném. */
export function locDsLuat(raw: unknown): LuatExif[] {
  if (!Array.isArray(raw)) return [];
  const out: LuatExif[] = [];
  const daCo = new Set<string>();
  for (const x of raw) {
    if (!x || typeof x !== 'object') continue;
    const o = x as Record<string, unknown>;
    const id = typeof o.id === 'string' && o.id ? o.id : null;
    if (!id || daCo.has(id)) continue;
    const dk = (o.dieuKien && typeof o.dieuKien === 'object' ? o.dieuKien : {}) as Record<string, unknown>;
    const presetIds = Array.isArray(o.presetIds)
      ? [...new Set(o.presetIds.filter((p): p is string => typeof p === 'string' && p.length > 0))]
      : [];
    daCo.add(id);
    out.push({
      id,
      ten: typeof o.ten === 'string' && o.ten.trim() ? o.ten.trim().slice(0, 60) : id,
      bat: o.bat !== false,
      dieuKien: {
        mayAnh: chuoiGon(dk.mayAnh), seri: chuoiGon(dk.seri), ongKinh: chuoiGon(dk.ongKinh),
        thuMuc: chuoiGon(dk.thuMuc),
        isoTu: soHoacNull(dk.isoTu), isoDen: soHoacNull(dk.isoDen),
        fTu: soHoacNull(dk.fTu), fDen: soHoacNull(dk.fDen),
        tieuCuTu: soHoacNull(dk.tieuCuTu), tieuCuDen: soHoacNull(dk.tieuCuDen),
      },
      presetIds,
    });
    if (out.length >= TOI_DA_LUAT) break;
  }
  return out;
}

export function docLuatExif(): LuatExif[] {
  try {
    const raw = window.localStorage.getItem(LUAT_EXIF_KEY);
    return raw ? locDsLuat(JSON.parse(raw)) : [];
  } catch {
    return []; // localStorage bị cấm / JSON hỏng — mất nhớ, không mất chức năng (= hành vi cũ)
  }
}

export function ghiLuatExif(ds: readonly LuatExif[]): void {
  try {
    if (ds.length === 0) window.localStorage.removeItem(LUAT_EXIF_KEY);
    else window.localStorage.setItem(LUAT_EXIF_KEY, JSON.stringify(ds));
  } catch {
    /* hết chỗ / bị cấm — luật vẫn sống trong phiên này */
  }
}

/** Một luật mới rỗng (không điều kiện, không preset ⇒ chưa có hiệu lực cho tới khi chọn preset). */
export function luatMoi(ten: string, id = `luat-${Date.now().toString(36)}`): LuatExif {
  return { id, ten, bat: true, dieuKien: {}, presetIds: [] };
}
