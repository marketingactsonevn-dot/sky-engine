/**
 * HỢP ĐỒNG JSON CỦA MÔ HÌNH NGÔN NGỮ LOCAL (HM-AI-20, lát 1).
 *
 * =================================================================================================
 * FILE NÀY LÀ GÌ, VÀ VÌ SAO NÓ ĐI TRƯỚC CẢ BỘ CHẠY
 * =================================================================================================
 * Mô hình chữ của SKY là `Qwen3-4B-Instruct-2507-Q4_K_M.gguf` — CHÍNH file đã nằm trong kho Sinh ảnh
 * (text encoder của FLUX.2-klein, `lib/sdcpp/model.ts`). Không tải bản thứ hai, không họ model mới:
 * `MODEL_CHU` dưới đây đọc thẳng dòng ấy của danh sách trắng. Bộ chạy (sidecar llama.cpp dựng từ
 * nguồn ghim) CHƯA có trong bản cài — lát 1 chỉ nối kho + hợp đồng + nút ở trạng thái thật.
 *
 * Nhưng cái hợp đồng thì không cần bộ chạy mới viết được, và nó là phần đáng giữ nhất: một mô hình
 * 4B sẽ trả lời SAI — sai khuôn, sai ID, bịa số — và câu hỏi duy nhất là app có BIẾT nó sai không.
 * Pixelle-Video (Apache-2.0) cho thấy cái giá của việc không biết: bộ gán tư liệu của nó nhận đường
 * dẫn đầy đủ từ mô hình, đoán lại theo tên file khi lệch, và khi không đoán được thì CHỈ ghi một
 * dòng cảnh báo rồi gán tư liệu ĐẦU TIÊN (`pipelines/asset_based.py:388-391`) — người dùng nhận một
 * video sai mà không một chữ nào trên màn hình. SKY làm ngược lại:
 *   1. Gán bằng ID NGẮN (`a1`, `a2`…), không bằng đường dẫn — ít token, ít chỗ để mô hình «sửa» nhầm.
 *   2. Ép khuôn bằng JSON schema (llama.cpp dịch schema thành grammar) — `enum` của ID và của nhãn.
 *   3. VẪN KIỂM CỨNG sau khi parse (grammar không phải lưới an toàn: bản cắt ngang vì hết token, bản
 *      bộ chạy cũ bỏ qua schema): ID lạ · ID trùng · ID thiếu · nhãn ngoài bảng ⇒ TOÀN BỘ câu trả
 *      lời bị từ chối và lý do đi lên màn hình. KHÔNG có nhánh «gán tạm cái đầu tiên».
 *
 * Khuôn câu lệnh học từ `prompts/asset_script_generation.py:20-81` của Pixelle-Video (Apache-2.0):
 * tách «yêu cầu» / «dữ kiện» / «luật» / «khuôn đầu ra». Viết lại cho tiếng Việt và cho khuôn JSON.
 *
 * THUẦN: không Tauri, không React, không đĩa — gate `check:vlm:json` nạp thẳng bằng `tsx`.
 */

import { DANH_SACH_TRANG, type MucModel } from '../sdcpp/model';

/* ================================================================================================
 * MODEL CHỮ — MỘT DÒNG CỦA DANH SÁCH TRẮNG SINH ẢNH, KHÔNG PHẢI DÒNG THỨ HAI
 * ============================================================================================== */

/** Tiền tố tên file mô hình chữ. Bên Rust `chu_llm.rs` tra cùng dòng qua `sdcpp::trong_so_chu`. */
export const TIEN_TO_MODEL_CHU = 'Qwen3-4B-Instruct';

/**
 * Dòng danh sách trắng của mô hình chữ. Ném lúc nạp nếu ai đó gỡ Qwen khỏi bộ Sinh ảnh mà quên
 * đường chữ — thà gate đỏ còn hơn một nút «cần tải model» trỏ vào một file không ai tải.
 */
export const MODEL_CHU: MucModel = (() => {
  const m = DANH_SACH_TRANG.find((x) => x.ten.startsWith(TIEN_TO_MODEL_CHU));
  if (!m) throw new Error(`hop-dong-llm: danh sách trắng Sinh ảnh không còn ${TIEN_TO_MODEL_CHU}`);
  return m;
})();

/* ================================================================================================
 * TRẠNG THÁI SẴN SÀNG — hình dạng trùng `LlmSanSang` bên Rust (`src-tauri/src/chu_llm.rs`)
 * ============================================================================================== */

export interface LlmSanSang {
  /** Có bộ chạy + có model + bản dựng có đường sinh ⇒ nút được bấm. */
  readonly san_sang: boolean;
  /** Bộ chạy chữ (sidecar llama.cpp) có trong bản cài này và bản dựng có đường gọi nó. */
  readonly co_engine: boolean;
  /** File model chữ có trong kho Sinh ảnh, ĐÚNG số byte của danh sách trắng. */
  readonly co_model: boolean;
  /** Tên file model (để câu nói ra được «thiếu cái gì»). */
  readonly model: string;
  readonly model_byte: number;
  /** Kho đang tra — kho Sinh ảnh (Config Hub Retouch › Model AI › Sinh ảnh). */
  readonly kho: string;
}

/**
 * Lý do nút chữ AI chưa bấm được, THEO THỨ TỰ SỬA: thứ chặn trước nói trước. Bộ chạy đứng TRƯỚC
 * model vì thiếu nó thì tải model cũng vô ích — mời Boss tải 7 GB cho một nút vẫn mờ là bẫy.
 */
export type LyDoLlm = 'ban-web' | 'dang-hoi' | 'chua-co-bo-chay' | 'thieu-model';

export function lyDoLlm(tt: LlmSanSang | null, trongVo: boolean): LyDoLlm | null {
  if (!trongVo) return 'ban-web';
  if (tt === null) return 'dang-hoi';
  if (!tt.co_engine) return 'chua-co-bo-chay';
  if (!tt.co_model) return 'thieu-model';
  return tt.san_sang ? null : 'chua-co-bo-chay';
}

/** Câu nói cho từng lý do — khoá tiếng Anh, i18n dịch (mảnh `i18n.hub.ts`). */
export const CAU_LY_DO_LLM: Readonly<Record<LyDoLlm, string>> = {
  'ban-web': 'Available in the desktop app.',
  'dang-hoi': 'Checking the local text model…',
  'chua-co-bo-chay': 'Needs the local text runtime (llama.cpp) — this build does not ship it yet.',
  'thieu-model': 'Needs the text model — download it in Config Hub (Retouch) › AI models › Image generation (sd.cpp).',
};

/**
 * Nhãn NGẮN cho chỗ chật (hàng số liệu của kho Sinh ảnh): câu dài nằm ở `title`. Một hàng số liệu mang
 * cả câu là thêm văn xuôi thường trực vào Config Hub — `check:chu` giữ trần chữ của hub, và trần ấy đúng.
 */
export const NHAN_LY_DO_LLM: Readonly<Record<LyDoLlm, string>> = {
  'ban-web': 'installed app only',
  'dang-hoi': 'checking…',
  'chua-co-bo-chay': 'Needs llama.cpp',
  'thieu-model': 'Text model missing',
};

/* ================================================================================================
 * LƯỚI PARSE AN TOÀN
 * ============================================================================================== */

export type LoiDoc =
  | { readonly ma: 'rong' }
  | { readonly ma: 'khong-thay-json' }
  /** Có `{` mở mà không đóng — mô hình dừng giữa chừng (hết token / bị huỷ). */
  | { readonly ma: 'bi-cat' }
  | { readonly ma: 'json-hong'; readonly chiTiet: string };

export type KetQuaDoc = { readonly ok: true; readonly giaTri: unknown } | { readonly ok: false; readonly loi: LoiDoc };

/** Khối suy nghĩ của họ Qwen3 (bản «thinking») — bản Instruct-2507 không in, nhưng lưới không đoán. */
const KHOI_NGHI = /<think>[\s\S]*?<\/think>/gi;

/** Tìm `}` khớp với `{` ở `dau`, tôn trọng chuỗi và ký tự thoát. -1 = không khớp (bị cắt). */
function timDong(s: string, dau: number): number {
  let sau = 0;
  let trongChuoi = false;
  let thoat = false;
  for (let i = dau; i < s.length; i++) {
    const c = s[i];
    if (trongChuoi) {
      if (thoat) thoat = false;
      else if (c === '\\') thoat = true;
      else if (c === '"') trongChuoi = false;
      continue;
    }
    if (c === '"') trongChuoi = true;
    else if (c === '{') sau++;
    else if (c === '}') {
      sau--;
      if (sau === 0) return i;
    }
  }
  return -1;
}

/**
 * Đọc câu trả lời thô của mô hình thành MỘT đối tượng JSON. Chịu được: khối `<think>`, rào
 * ```json, câu dẫn trước/sau, dấu `{` lạc trong câu dẫn. KHÔNG sửa JSON hỏng (không «vá dấu phẩy»):
 * một câu trả lời phải vá mới đọc được là câu trả lời không đáng tin.
 */
export function docJsonLlm(tho: string): KetQuaDoc {
  const s = tho.replace(KHOI_NGHI, '').trim();
  if (s === '') return { ok: false, loi: { ma: 'rong' } };
  let loiCuoi: string | null = null;
  let biCat = false;
  /* Chỉ `{` theo sau là `"` hoặc `}` mới là ỨNG VIÊN mở một đối tượng JSON: dấu `{` trong câu dẫn
     («mẫu {tên}») không làm hỏng lượt đọc. Ứng viên không đóng ⇒ DỪNG, báo «bị cắt» — không lùi vào
     đối tượng con bên trong (một `{id, nhan}` lẻ không phải câu trả lời). */
  const ungVien = /\{\s*["}]/g;
  for (let m = ungVien.exec(s), lan = 0; m !== null && lan < 32; m = ungVien.exec(s), lan++) {
    const dau = m.index;
    const cuoi = timDong(s, dau);
    if (cuoi === -1) {
      biCat = true;
      break;
    }
    try {
      const v: unknown = JSON.parse(s.slice(dau, cuoi + 1));
      if (v !== null && typeof v === 'object' && !Array.isArray(v)) return { ok: true, giaTri: v };
    } catch (e) {
      loiCuoi = e instanceof Error ? e.message : String(e);
    }
    ungVien.lastIndex = cuoi + 1; // không lùi vào con của một ứng viên hỏng
  }
  if (loiCuoi !== null) return { ok: false, loi: { ma: 'json-hong', chiTiet: loiCuoi } };
  if (biCat) return { ok: false, loi: { ma: 'bi-cat' } };
  return { ok: false, loi: { ma: 'khong-thay-json' } };
}

/* ================================================================================================
 * GÁN NHÃN THEO ID NGẮN — tên cảnh · nhãn culling · (lát sau) nhãn ảnh của VLM
 * ============================================================================================== */

export type JsonSchema = Readonly<Record<string, unknown>>;

/** ID ngắn thứ `i` (0-based): `a1`, `a2`… Chữ + số để mô hình không đọc nhầm thành một số đếm. */
export function idNgan(i: number): string {
  return `a${i + 1}`;
}

/** Schema ép khuôn `{ gan: [{ id, nhan }] }` — đúng `ids.length` mục, `id`/`nhan` là `enum`. */
export function schemaGanNhan(ids: readonly string[], nhan: readonly string[]): JsonSchema {
  return {
    type: 'object',
    properties: {
      gan: {
        type: 'array',
        minItems: ids.length,
        maxItems: ids.length,
        items: {
          type: 'object',
          properties: { id: { type: 'string', enum: [...ids] }, nhan: { type: 'string', enum: [...nhan] } },
          required: ['id', 'nhan'],
          additionalProperties: false,
        },
      },
    },
    required: ['gan'],
    additionalProperties: false,
  };
}

export interface LoiGan {
  /** ID mô hình trả mà không có trong danh sách đã đưa. */
  readonly la: readonly string[];
  /** ID xuất hiện hơn một lần. */
  readonly trung: readonly string[];
  /** ID đã đưa mà mô hình không trả. */
  readonly thieu: readonly string[];
  /** Nhãn ngoài bảng nhãn (kèm ID). */
  readonly nhanLa: readonly string[];
  /** Số mục sai hình (không phải `{id: chuỗi, nhan: chuỗi}`), hoặc -1 khi cả khung sai. */
  readonly hong: number;
}

export type KetQuaGan =
  | { readonly ok: true; readonly theoId: Readonly<Record<string, string>> }
  | { readonly ok: false; readonly loi: LoiGan };

/**
 * KIỂM CỨNG MỌI ID. Một lỗi bất kỳ ⇒ cả câu trả lời bị từ chối, trả ĐỦ các lỗi (để màn hình nói
 * được «mô hình bỏ sót 3 ảnh» chứ không chỉ «lỗi»). Không có nhánh đoán, không có nhánh mặc định.
 */
export function kiemGanNhan(v: unknown, ids: readonly string[], nhan: readonly string[]): KetQuaGan {
  const khungSai: LoiGan = { la: [], trung: [], thieu: [...ids], nhanLa: [], hong: -1 };
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return { ok: false, loi: khungSai };
  const gan = (v as { gan?: unknown }).gan;
  if (!Array.isArray(gan)) return { ok: false, loi: khungSai };
  const hopLe = new Set(ids);
  const bangNhan = new Set(nhan);
  const theoId: Record<string, string> = {};
  const la: string[] = [];
  const trung: string[] = [];
  const nhanLa: string[] = [];
  let hong = 0;
  for (const muc of gan) {
    const id = (muc as { id?: unknown } | null)?.id;
    const n = (muc as { nhan?: unknown } | null)?.nhan;
    if (typeof id !== 'string' || typeof n !== 'string') {
      hong++;
      continue;
    }
    if (!hopLe.has(id)) {
      la.push(id);
      continue;
    }
    if (Object.prototype.hasOwnProperty.call(theoId, id)) {
      if (!trung.includes(id)) trung.push(id);
      continue;
    }
    if (!bangNhan.has(n)) nhanLa.push(`${id}:${n}`);
    theoId[id] = n;
  }
  const thieu = ids.filter((id) => !Object.prototype.hasOwnProperty.call(theoId, id));
  if (la.length || trung.length || thieu.length || nhanLa.length || hong) {
    return { ok: false, loi: { la, trung, thieu, nhanLa, hong } };
  }
  return { ok: true, theoId };
}

/* ================================================================================================
 * GỢI Ý CHỮ CHO Ô CHỮ CỦA MẪU DỰNG (`{{Tiêu đề}}`…) — việc CHỈ cần chữ đầu tiên
 * ============================================================================================== */

/** Trần độ dài một gợi ý (ký tự). Ô chữ vẽ thành PNG một dòng — dài hơn là tràn khung. */
export const TRAN_GOI_Y_CHU = 60;
/**
 * Trần của SCHEMA = trần hiển thị + 1. llama.cpp dịch `maxLength` thành grammar và ÉP đóng chuỗi
 * khi chạm trần — câu dài bị cắt GIỮA CHỪNG mà vẫn là JSON hợp lệ (đo 24/09: 1/12 gợi ý, «…tại Đà
 * Lạt » đúng 60 ký tự). Trần schema dư một ký tự ⇒ chuỗi bị ép đóng dài hơn trần hiển thị ⇒ bộ
 * kiểm BỎ nó (`qua-dai`, đo trên chuỗi THÔ — cắt trắng trước là mất dấu cắt).
 */
export const TRAN_SCHEMA_GOI_Y_CHU = TRAN_GOI_Y_CHU + 1;
/** Số gợi ý mỗi lượt. */
export const SO_GOI_Y_CHU = 3;

export function schemaGoiYChu(so: number = SO_GOI_Y_CHU): JsonSchema {
  return {
    type: 'object',
    properties: {
      goiY: {
        type: 'array',
        minItems: 1,
        maxItems: so,
        items: { type: 'string', minLength: 1, maxLength: TRAN_SCHEMA_GOI_Y_CHU },
      },
    },
    required: ['goiY'],
    additionalProperties: false,
  };
}

export interface CauLenh {
  /** Lời hệ thống — vai + luật. */
  readonly he: string;
  /** Lời người dùng — dữ kiện + yêu cầu. */
  readonly nguoi: string;
}

/**
 * Câu lệnh gợi ý chữ cho ô `tenO`, dữ kiện = các ô ĐÃ điền (tên dâu–rể, ngày, nơi…). Mô hình chỉ
 * được dùng dữ kiện đã cho — không bịa tên, không bịa ngày (và `kiemGoiYChu` kiểm lại phần số).
 */
export function cauLenhGoiYChu(tenO: string, daDien: Readonly<Record<string, string>>, so: number = SO_GOI_Y_CHU): CauLenh {
  const duKien = Object.entries(daDien)
    .map(([k, v]) => [k.trim(), v.trim()] as const)
    .filter(([k, v]) => k !== '' && v !== '' && k !== tenO)
    .map(([k, v]) => `- ${k}: ${v}`);
  const he = [
    'Bạn viết chữ ngắn cho video cưới và chân dung của một studio ảnh Việt Nam.',
    '## Luật',
    `1. Viết đúng ${so} gợi ý khác nhau, mỗi gợi ý một dòng, tối đa ${TRAN_GOI_Y_CHU} ký tự.`,
    '2. Chỉ dùng tên, ngày, nơi chốn có trong phần Dữ kiện. Không bịa tên, không bịa ngày, không thêm số.',
    '3. Viết bằng tiếng Việt có dấu, trang nhã, không dùng biểu tượng cảm xúc, không dùng dấu ngoặc nhọn.',
    '## Khuôn đầu ra',
    'Chỉ trả về JSON: {"goiY": ["…", "…"]}',
  ].join('\n');
  const nguoi = [
    `## Ô cần viết: ${tenO.trim()}`,
    '## Dữ kiện',
    duKien.length > 0 ? duKien.join('\n') : '- (không có)',
  ].join('\n');
  return { he, nguoi };
}

export type LyDoBoGoiY = 'rong' | 'qua-dai' | 'nhieu-dong' | 'ngoac-nhon' | 'so-bia' | 'chu-ngoai' | 'trung';

/**
 * Âm tiết tiếng Việt khi bỏ dấu: phụ âm đầu? + vần + phụ âm cuối?. Chữ thuần ASCII không khớp khuôn
 * này (hoặc mang f/j/w/z — bảng chữ Việt không có) là chữ NGOẠI: Qwen 4B chêm tiếng Anh vào câu Việt
 * (đo 24/09: «Ngọc Lan và Minh Khang wed tại Đà Lạt»). Chữ có dấu Việt không cần xét — nhưng chữ
 * NGOÀI hệ Latin là ngoại ngay (đo 26/09 trên bộ chạy ghim: «…hóa thành lễ婚» — Qwen chêm chữ Hán).
 * VẦN KHÔNG CÓ TRONG CHÍNH TẢ VIỆT (L1, 27/09 — «ring» là mẫu lọt đã ghi sổ): sau i/y chỉ có «-nh», không «-ng»
 * (inh · uynh; «iêng» bỏ dấu là «-eng»); sau o/u không có «-ch»/«-nh» (oach · uych · oanh đều có a/y đứng trước).
 * Bắt «ring», «king», «thing», «much», «such»; đo trên đối chứng E11 (693 chữ Việt bỏ dấu của kho i18n): 0 chữ dính.
 * ponytail: chữ Anh trùng khuôn âm tiết Việt («day», «the», «me», «long», «song» — đều là âm tiết Việt thật khi bỏ
 * dấu) vẫn lọt; cần hơn thì thêm từ điển.
 */
const AM_TIET_KHONG_DAU =
  /^(ngh|ng|nh|ch|gh|gi|kh|ph|qu|th|tr|[bcdghklmnprstvx])?(oai|oay|oao|oeo|uay|uya|uye|uyu|uoi|uou|ieu|yeu|ai|ao|au|ay|eo|eu|ia|ie|iu|oa|oe|oi|oo|ua|ue|ui|uo|uu|uy|ye|[aeiouy])(ch|ng|nh|[cmnpt])?$/;
const VAN_SAI = /[iy]ng$|[ou][cn]h$/;

/** Chữ tắt Việt hay gặp trên chữ cưới: «Lan x Khang», «TP Đà Lạt» (review 26/09 — bị bỏ oan). */
const CHU_TAT = new Set(['x', 'tp']);

/** Chữ ngoại đầu tiên trong `chu` (bỏ qua chữ có trong dữ kiện — tên riêng Boss gõ — và chữ tắt), hoặc `null`. */
function chuNgoai(chu: string, tuDuKien: ReadonlySet<string>): string | null {
  for (const tu of chu.match(/\p{L}+/gu) ?? []) {
    const t = tu.toLowerCase();
    if (tuDuKien.has(t) || CHU_TAT.has(t)) continue;
    if (!/^\p{Script=Latin}+$/u.test(t) || (/^[a-z]+$/.test(t) && (!AM_TIET_KHONG_DAU.test(t) || VAN_SAI.test(t)))) return tu;
  }
  return null;
}

export type KetQuaGoiY =
  | { readonly ok: true; readonly goiY: readonly string[]; readonly bo: readonly { readonly chu: string; readonly lyDo: LyDoBoGoiY }[] }
  | { readonly ok: false; readonly lyDo: 'sai-khuon' | 'khong-con-goi-y'; readonly bo: readonly { readonly chu: string; readonly lyDo: LyDoBoGoiY }[] };

/**
 * Kiểm từng gợi ý. Gợi ý hỏng bị BỎ kèm lý do (không sửa); còn ≥ 1 gợi ý sạch thì dùng được.
 * «Số bịa»: mọi dãy chữ số trong gợi ý phải có mặt trong dữ kiện — một ngày cưới sai là lỗi nặng
 * nhất mà một dòng chữ trên video có thể mắc, và nó là lỗi mô hình nhỏ hay mắc nhất. «Chữ ngoại»:
 * chữ không dấu không phải âm tiết Việt và không có trong dữ kiện (`AM_TIET_KHONG_DAU`).
 */
export function kiemGoiYChu(v: unknown, daDien: Readonly<Record<string, string>>): KetQuaGoiY {
  const bo: { chu: string; lyDo: LyDoBoGoiY }[] = [];
  const ds = (v !== null && typeof v === 'object' && !Array.isArray(v)) ? (v as { goiY?: unknown }).goiY : undefined;
  if (!Array.isArray(ds)) return { ok: false, lyDo: 'sai-khuon', bo };
  // NFC trước khi tách chữ: dạng NFD tách «ạ» thành «a» + dấu rời ⇒ `\p{L}+` cắt giữa chữ, mẩu thừa bị coi là ngoại.
  const duKien = Object.values(daDien).join(' ').normalize('NFC');
  const soCoThat = new Set(duKien.match(/\d+/g) ?? []);
  const tuDuKien = new Set((duKien.match(/\p{L}+/gu) ?? []).map((t) => t.toLowerCase()));
  for (const t of [...tuDuKien]) tuDuKien.add(t[0]); // chữ đầu của tên: «L & K», «N ♥ K»
  const sach: string[] = [];
  for (const x of ds) {
    const chu = typeof x === 'string' ? x.trim().normalize('NFC') : '';
    if (chu === '') bo.push({ chu: String(x ?? ''), lyDo: 'rong' });
    else if (/[\r\n]/.test(chu)) bo.push({ chu, lyDo: 'nhieu-dong' });
    else if ([...String(x)].length > TRAN_GOI_Y_CHU) bo.push({ chu, lyDo: 'qua-dai' }); // chuỗi THÔ: xem TRAN_SCHEMA_GOI_Y_CHU
    else if (/[{}]/.test(chu)) bo.push({ chu, lyDo: 'ngoac-nhon' });
    else if ((chu.match(/\d+/g) ?? []).some((so) => !soCoThat.has(so))) bo.push({ chu, lyDo: 'so-bia' });
    else if (chuNgoai(chu, tuDuKien) !== null) bo.push({ chu, lyDo: 'chu-ngoai' });
    else if (sach.includes(chu)) bo.push({ chu, lyDo: 'trung' });
    else sach.push(chu);
  }
  if (sach.length === 0) return { ok: false, lyDo: 'khong-con-goi-y', bo };
  return { ok: true, goiY: sach, bo };
}

/* ================================================================================================
 * KHOÁ CACHE — (việc, phiên bản câu lệnh, đầu vào) với đầu vào mang (đường, mtime) khi có file
 * ============================================================================================== */

function ganThuTu(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(ganThuTu);
  if (v !== null && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    return Object.fromEntries(Object.keys(o).sort().map((k) => [k, ganThuTu(o[k])]));
  }
  return v;
}

/**
 * Khoá cache ỔN ĐỊNH: cùng dữ kiện ⇒ cùng khoá dù thứ tự khoá đối tượng khác nhau; đổi `mtimeMs` của
 * một ảnh, đổi phiên bản câu lệnh, hay đổi model ⇒ khoá khác (không trả kết quả của file cũ).
 */
export function khoaCacheLlm(viec: string, phienBanCauLenh: number, vao: unknown): string {
  return JSON.stringify([viec, phienBanCauLenh, MODEL_CHU.sha256.slice(0, 16), ganThuTu(vao)]);
}

/* ================================================================================================
 * HÀNG TUẦN TỰ — một lượt sinh chữ một lúc, và không chạy cùng việc nặng khác (h3 của MiniMax)
 * ============================================================================================== */

export class LoiHangLlm extends Error {
  constructor(readonly viecNang: string) {
    super(`llm-ban:${viecNang}`);
  }
}

/**
 * Mỗi lượt đợi lượt trước XONG (kể cả hỏng) rồi mới chạy. Ngay trước khi chạy, hỏi
 * `viecNangDangChay()` — trả tên việc nặng đang chiếm máy (h3 của MiniMax…) thì lượt này bị từ chối
 * bằng `LoiHangLlm`, KHÔNG đợi: RAM của 4B + của h3 cùng lúc là thứ không ai đo, và luật 32(d) xếp
 * sinh AI sau render.
 */
export class HangLlm {
  private duoi: Promise<unknown> = Promise.resolve();

  constructor(private readonly viecNangDangChay: () => string | null) {}

  chay<T>(viec: () => Promise<T>): Promise<T> {
    const lan = this.duoi.then(
      () => undefined,
      () => undefined,
    ).then(() => {
      const nang = this.viecNangDangChay();
      if (nang !== null) throw new LoiHangLlm(nang);
      return viec();
    });
    this.duoi = lan.catch(() => undefined);
    return lan;
  }
}

/* ================================================================================================
 * LÁT 2 (24/09) — HỢP ĐỒNG LỆNH SINH `llm_sinh` / `llm_huy` (`src-tauri/src/chu_llm.rs`)
 * ============================================================================================== */

/** Khuôn trùng `YeuCauLlm` bên Rust (serde, tên trường snake_case). Trần token Rust kẹp lại. */
export interface YeuCauLlm {
  readonly he: string;
  readonly nguoi: string;
  readonly schema: JsonSchema;
  readonly toi_da_token: number;
}

/** Khuôn trùng `KetQuaLlm` bên Rust. `noi_dung` là chữ THÔ — luôn qua `docJsonLlm` + bộ kiểm. */
export interface KetQuaLlm {
  readonly noi_dung: string;
  /** `stop` · `length` (chạm trần token — JSON có thể cụt, bộ kiểm sẽ từ chối). */
  readonly ly_do_dung: string;
  readonly so_token: number;
  readonly ms_nap: number;
  readonly ms_sinh: number;
}

/** Trần token của một lượt gợi ý chữ: 3 gợi ý × 60 ký tự tiếng Việt ≈ 90–140 token (đo 24/09: 46–87). */
export const TOKEN_GOI_Y_CHU = 256;

/** Yêu cầu gợi ý chữ cho ô `tenO` — ghép `cauLenhGoiYChu` + `schemaGoiYChu`, không tầng nào tự dựng lại. */
export function yeuCauGoiYChu(tenO: string, daDien: Readonly<Record<string, string>>): YeuCauLlm {
  const c = cauLenhGoiYChu(tenO, daDien);
  return { he: c.he, nguoi: c.nguoi, schema: schemaGoiYChu(), toi_da_token: TOKEN_GOI_Y_CHU };
}

/** Ô nhận gợi ý: ô RỖNG đầu tiên (thứ tự của mẫu), không có ô rỗng thì ô đầu tiên. */
export function oNhanGoiY(cacKhoa: readonly string[], chu: Readonly<Record<string, string>>): string | null {
  if (cacKhoa.length === 0) return null;
  return cacKhoa.find((k) => (chu[k] ?? '').trim() === '') ?? cacKhoa[0];
}

/** Kết cục một lượt gợi ý — `huy` KHÔNG phải lỗi (không câu đỏ). */
export type KetCucGoiY =
  | { readonly loai: 'xong'; readonly goiY: readonly string[]; readonly boDi: number }
  | { readonly loai: 'huy' }
  | { readonly loai: 'loi'; readonly ma: string };

/**
 * Đọc kết quả thô của `llm_sinh` thành kết cục: parse an toàn → kiểm từng gợi ý (số bịa, quá dài…).
 * THUẦN — gate `check:vlm:json` đưa chữ dán tay vào.
 */
export function ketCucGoiY(kq: KetQuaLlm, daDien: Readonly<Record<string, string>>): KetCucGoiY {
  const doc = docJsonLlm(kq.noi_dung);
  if (!doc.ok) return { loai: 'loi', ma: kq.ly_do_dung === 'length' ? 'het-token' : `json:${doc.loi.ma}` };
  const k = kiemGoiYChu(doc.giaTri, daDien);
  if (!k.ok) return { loai: 'loi', ma: k.lyDo };
  return { loai: 'xong', goiY: k.goiY, boDi: k.bo.length };
}

/** Lỗi IPC (chuỗi Rust) → kết cục. `Cancelled` là huỷ, không phải lỗi. */
export function ketCucTuLoi(loi: unknown): KetCucGoiY {
  const ma = typeof loi === 'string' ? loi : loi instanceof Error ? loi.message : String(loi);
  if (ma === 'Cancelled') return { loai: 'huy' };
  return { loai: 'loi', ma };
}

/** Câu (khoá tiếng Anh, bản VI ở mảnh `i18n.cut.ts`) cho một mã lỗi — mã lạ rơi về câu chung. */
export function cauLoiGoiY(ma: string): string {
  if (ma === 'chua-co-bo-chay') return CAU_LY_DO_LLM['chua-co-bo-chay'];
  if (ma === 'thieu-model') return CAU_LY_DO_LLM['thieu-model'];
  if (ma === 'llm-ban:minimax') return 'MiniMax is rendering a video — suggest text again when it finishes.';
  if (ma === 'llm-ban:dang-chay') return 'A suggestion is already being written.';
  if (ma.startsWith('bo-chay-chet-khi-nap')) return 'The local text runtime could not load the model.';
  if (ma === 'het-han-nap') return 'The local text model took too long to load.';
  if (ma === 'het-token' || ma.startsWith('json:') || ma === 'sai-khuon') return 'The model answered in the wrong shape — try again.';
  if (ma === 'khong-con-goi-y') return 'Every suggestion broke a rule (invented numbers, too long…) — try again.';
  return 'Could not write a suggestion — try again.';
}
