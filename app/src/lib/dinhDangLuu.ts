/**
 * KHUNG ĐỊNH DẠNG LƯU DÙNG CHUNG — thang nâng từng bước + giữ trường lạ (HM-KT-04 · HM-FC-38,
 * cụm C18).
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO CÓ FILE NÀY
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * Mỗi file JSON SKY ghi ra đĩa (`.fastcut.json`, phiên Retouch, thiết kế, album, gallery, buổi
 * chụp, lịch sử MiniMax…) tự kiểm `version !== N` theo cách riêng. Hệ quả đọc được ngay trong mã:
 *   · nâng số version một lần là vứt mọi phiên dở của Boss — nên các định dạng chọn cách KHÔNG
 *     BAO GIỜ nâng (`sessionPersist.ts`: «VERSION VẪN LÀ 1, cố ý»), tức mọi trường mới phải là
 *     tuỳ chọn, và ngày nào cần đổi nghĩa một trường là ngày ấy không có đường nào an toàn;
 *   · bộ đọc là WHITELIST: bản cài cũ mở file của bản mới rồi lưu lại là rơi mọi trường nó không
 *     biết — không lỗi, không toast (đã xảy ra với 1.4 ↔ 2.x, xem `FASTCUT_SESSION_FILE`).
 * File này là MỘT cách làm cho cả hai chuyện, định dạng nào cũng dùng được:
 *
 *   1. THANG NÂNG — mỗi bước `v → v+1` là một hàm THUẦN trên object thô, có fixture riêng
 *      (`app/scripts/dinhdang/fixtures/<format>/v<N>.json`). Bảng bước là nguồn sự thật DUY
 *      NHẤT của «bản nào đọc được»: không còn mảng `PHIEN_BAN_CU_DOC_DUOC` đứng cạnh để lệch.
 *   2. TỪ CHỐI BẢN MỚI HƠN bằng một mã lỗi riêng (`ban-moi-hon`), để người gọi nói đúng câu
 *      («cập nhật app») và KHÔNG ghi đè file ấy.
 *   3. GIỮ TRƯỜNG LẠ — khoá bản này không biết được tách ra lúc đọc và đắp lại lúc ghi, khớp
 *      theo `id` với phần tử mảng. «Biết» là một danh sách khoá mà TSC ép phải đủ (`khoaBiet`):
 *      thêm một trường vào kiểu mà quên danh sách là đỏ ngay lúc biên dịch — vì một khoá biết
 *      mà bị coi là lạ sẽ HỒI SINH giá trị người dùng đã xoá (xoá LUT, lưu, mở lại: LUT về).
 *
 * LUẬT CHỈ-CỘNG (học ý từ ghi chú AGENTS trong thư mục migrations của OpenCut bản cũ, tag `pre-rewrite`, MIT): một bước nâng không xoá,
 * không đổi tên dữ liệu cũ trừ đúng cái nó chuyển chỗ; bước không đổi hình dạng vẫn là một hàm
 * (đồng nhất) có tên và có fixture — «bản 3 đọc được» phải là một dòng trong bảng, không là một
 * suy luận. Và: KHÔNG nâng version định dạng nào trước khi thang của nó có mặt ở đây.
 *
 * Tham khảo ý: từ chối bản mới — Concat `concat-project/src/doc.rs:138-143` (AGPL, chỉ học ý) và
 * Compositor `IO/ProjectStore.swift:142` (MIT); giữ trường lạ ở mọi struct — Concat `model.rs:158-160`
 * (AGPL, chỉ học ý). Không dòng mã nào chép từ các repo ấy.
 *
 * File THUẦN: không React, không DOM, không store, không i18n — gate node (`check:dinhdang`) và
 * `projectSchema.ts` (vốn bị luật import của nó trói) đều nhập được. Câu cho người đọc thuộc về
 * người gọi: ở đây chỉ có MÃ lỗi.
 */

/* ================================================================================================
 * LỖI — mã, không phải câu
 * ============================================================================================== */

/**
 * Bốn cách một file không đọc được. Người gọi dịch mã thành câu của vùng mình — Fast Cut đã có
 * sẵn bốn câu và phải giữ nguyên chữ (gate so từng byte bộ đọc cũ).
 *   `khong-phai-json`      — chữ không parse được.
 *   `khong-phai-tai-lieu`  — JSON nhưng không phải object.
 *   `sai-dinh-dang`        — object của định dạng khác, hoặc version hỏng/thấp hơn bậc thấp nhất.
 *   `ban-moi-hon`          — version LỚN HƠN bản hiện hành: file của bản cài mới hơn.
 */
export type MaLoiDinhDang = 'khong-phai-json' | 'khong-phai-tai-lieu' | 'sai-dinh-dang' | 'ban-moi-hon';

export class LoiDinhDang extends Error {
  constructor(
    readonly ma: MaLoiDinhDang,
    /** Version ghi trong file — có khi `ma` là `ban-moi-hon`. */
    readonly banFile?: number,
  ) {
    super(ma);
    this.name = 'LoiDinhDang';
  }
}

/** Chữ → object thô. Ném `LoiDinhDang('khong-phai-json')` thay cho SyntaxError của JSON.parse. */
export function docJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw new LoiDinhDang('khong-phai-json');
  }
}

export function laRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/* ================================================================================================
 * THANG NÂNG
 * ============================================================================================== */

/** Một bậc `tu → tu + 1`. `doi` THUẦN: trả object mới, không sửa object vào. */
export interface BuocNang {
  tu: number;
  /** Một câu: bậc này đổi gì, của mũi nào, ngày nào — đọc trong mã và trong log gate. */
  viec: string;
  doi: (raw: Record<string, unknown>) => Record<string, unknown>;
}

export interface KhaiDinhDang {
  /** Nhãn `format` trong file — file JSON lạ chọn nhầm ra một câu, không ra một tài liệu hỏng. */
  format: string;
  hienHanh: number;
  /** Bậc thấp nhất trước, liền mạch tới `hienHanh - 1`. Rỗng ⇒ chỉ đọc đúng bản hiện hành. */
  buoc: readonly BuocNang[];
}

export interface DinhDang {
  readonly format: string;
  readonly hienHanh: number;
  /** Version thấp nhất còn đọc được (= `buoc[0].tu`, hoặc `hienHanh` khi không có bậc nào). */
  readonly thapNhat: number;
  readonly buoc: readonly BuocNang[];
  /**
   * Object thô (đã `JSON.parse`) → object thô ở bản hiện hành. Ném `LoiDinhDang`; bậc nâng ném
   * gì thì lọt nguyên ra (lỗi của bậc là lỗi của định dạng ấy, câu của nó do nó chọn).
   */
  nang(raw: unknown): { raw: Record<string, unknown>; nangCapTu?: number };
}

/**
 * Khai một định dạng. Bảng bậc hở (thiếu bậc giữa, trùng bậc, bậc cuối không chạm hiện hành) là
 * lỗi LẬP TRÌNH — ném ngay lúc nạp module, để mọi gate import định dạng ấy đỏ trước khi một file
 * thật nào kịp rơi vào khe.
 */
export function khaiDinhDang(khai: KhaiDinhDang): DinhDang {
  const { format, hienHanh, buoc } = khai;
  if (!Number.isInteger(hienHanh) || hienHanh < 1) {
    throw new Error(`[dinhDangLuu] ${format}: hienHanh phải là số nguyên ≥ 1`);
  }
  const thapNhat = buoc.length > 0 ? buoc[0].tu : hienHanh;
  buoc.forEach((b, i) => {
    if (b.tu !== thapNhat + i) {
      throw new Error(`[dinhDangLuu] ${format}: bậc thứ ${i + 1} phải đi từ v${thapNhat + i}, gặp v${b.tu}`);
    }
  });
  if (thapNhat + buoc.length !== hienHanh) {
    throw new Error(`[dinhDangLuu] ${format}: thang dừng ở v${thapNhat + buoc.length}, hiện hành là v${hienHanh}`);
  }

  return {
    format,
    hienHanh,
    thapNhat,
    buoc,
    nang(raw) {
      if (!laRecord(raw)) throw new LoiDinhDang('khong-phai-tai-lieu');
      if (raw.format !== format) throw new LoiDinhDang('sai-dinh-dang');
      const v = raw.version;
      if (typeof v !== 'number' || !Number.isFinite(v)) throw new LoiDinhDang('sai-dinh-dang');
      /* «Mới hơn» xét TRƯỚC «số nguyên»: đúng thứ tự bộ đọc Fast Cut cũ (4.5 là «bản mới hơn»,
         không phải «không phải file Fast Cut») — gate so từng byte câu lỗi ấy. */
      if (v > hienHanh) throw new LoiDinhDang('ban-moi-hon', v);
      if (!Number.isInteger(v) || v < thapNhat) throw new LoiDinhDang('sai-dinh-dang');
      let hienTai = raw;
      for (let tu = v; tu < hienHanh; tu += 1) {
        /* Gán `version` SAU bậc, trên object bậc trả về: khoá `version` đã có nên giữ nguyên chỗ
           trong thứ tự khoá — bậc đồng nhất trả lại đúng hình dạng vào, byte ra không đổi. */
        hienTai = { ...buoc[tu - thapNhat].doi(hienTai), version: tu + 1 };
      }
      return v < hienHanh ? { raw: hienTai, nangCapTu: v } : { raw: hienTai };
    },
  };
}

/* ================================================================================================
 * GIỮ TRƯỜNG LẠ
 * ============================================================================================== */

type ThieuKhoa<T, K extends readonly PropertyKey[]> = Exclude<keyof T, K[number]>;
/** `unknown` khi đủ khoá; thiếu thì đòi một thuộc tính mà mảng không thể có — tsc nêu TÊN khoá thiếu. */
type KiemDuKhoa<T, K extends readonly PropertyKey[]> = [ThieuKhoa<T, K>] extends [never]
  ? unknown
  : { 'THIẾU KHOÁ (thêm vào danh sách khoaBiet)': ThieuKhoa<T, K> };

/**
 * TẬP KHOÁ BẢN NÀY BIẾT cho kiểu `T` — tsc ép danh sách ĐỦ và ĐÚNG:
 *   `khoaBiet<VideoSegment>()(['id', 'startTime', …])`
 * thiếu một khoá của `T` ⇒ lỗi biên dịch nêu tên khoá ấy; thừa/gõ sai ⇒ lỗi biên dịch.
 * Nhờ vậy «khoá biết» không phải một bản chép tay đứng cạnh kiểu — nó LÀ kiểu, đọc lúc chạy.
 */
export function khoaBiet<T>() {
  return <const K extends readonly (keyof T & string)[]>(khoa: K & KiemDuKhoa<T, K>): ReadonlySet<string> =>
    new Set<string>(khoa);
}

/** Các khoá một object mang mà bản này KHÔNG biết. `undefined` khi không có — đường thường không cấp phát. */
export type TruongLa = Record<string, unknown>;

export function tachTruongLa(raw: unknown, biet: ReadonlySet<string>): TruongLa | undefined {
  if (!laRecord(raw)) return undefined;
  let la: TruongLa | undefined;
  for (const khoa of Object.keys(raw)) {
    if (biet.has(khoa)) continue;
    (la ??= {})[khoa] = raw[khoa];
  }
  return la;
}

/**
 * Tách trường lạ của từng phần tử một mảng thô, khớp theo `id` (chuỗi khác rỗng). Phần tử không
 * có id thì không khớp lại được lúc ghi — bỏ qua (nó cũng không sống qua bộ đọc của định dạng nào).
 */
export function tachTruongLaTheoId(raw: unknown, biet: ReadonlySet<string>): Map<string, TruongLa> | undefined {
  if (!Array.isArray(raw)) return undefined;
  let ra: Map<string, TruongLa> | undefined;
  for (const phanTu of raw) {
    if (!laRecord(phanTu) || typeof phanTu.id !== 'string' || !phanTu.id) continue;
    const la = tachTruongLa(phanTu, biet);
    if (la) (ra ??= new Map()).set(phanTu.id, la);
  }
  return ra;
}

/**
 * Đắp trường lạ lên object bản này vừa dựng. Không có gì để đắp ⇒ trả CHÍNH `obj` (IDENTITY
 * từng byte cho mọi file không mang trường lạ). Khoá bản này biết KHÔNG BAO GIỜ lấy từ trường lạ,
 * kể cả khi `obj` vắng khoá ấy — vắng là người dùng đã xoá, và xoá phải còn là xoá sau khi lưu.
 * Trường lạ đứng SAU mọi khoá biết: thứ tự khoá của phần biết không đổi.
 */
export function dapTruongLa<T extends object>(obj: T, la: TruongLa | undefined, biet: ReadonlySet<string>): T {
  if (!la) return obj;
  let ra: Record<string, unknown> | undefined;
  for (const khoa of Object.keys(la)) {
    if (biet.has(khoa) || khoa in obj) continue;
    (ra ??= { ...(obj as Record<string, unknown>) })[khoa] = la[khoa];
  }
  return (ra as T | undefined) ?? obj;
}

export function dapTruongLaTheoId<T extends { id: string }>(
  mang: T[],
  la: Map<string, TruongLa> | undefined,
  biet: ReadonlySet<string>,
): T[] {
  if (!la || la.size === 0) return mang;
  return mang.map((phanTu) => dapTruongLa(phanTu, la.get(phanTu.id), biet));
}

/* ================================================================================================
 * GIỮ TRƯỜNG LẠ THEO MẪU — cho cây sâu mà mọi khoá biết đều CÓ MẶT (params Retouch)
 * ============================================================================================== */

/**
 * Cây như `RetouchParams` không có «khoá biết mà vắng»: bộ đọc luôn dựng đủ từ mặc định rồi đắp
 * lên, nên một khoá vắng không bao giờ có nghĩa «người dùng đã xoá». Với cây ấy, «biết» chính là
 * HÌNH DẠNG của cây mặc định — không cần danh sách khoá, và đi được mọi tầng:
 *   · khoá không có trong mẫu ⇒ trường lạ, giữ NGUYÊN giá trị;
 *   · khoá có trong mẫu và cả hai phía là object ⇒ đi xuống, trường lạ con (nếu có) giữ dưới
 *     cùng tên khoá.
 * Lá mảng (nét cọ…) là giá trị, không đi xuống. Lúc đắp, cùng luật đọc ngược: tên có trong mẫu ⇒
 * đi xuống; không có ⇒ gán nếu object bản này dựng chưa có khoá ấy.
 *
 * Mẫu được BIÊN DỊCH một lần (`bienDichMau`): đường nóng là phiên 1 000 ảnh × 263 lá params — đo
 * 24/09 trên máy tải nặng: tra thuộc tính trên object mẫu 5,8–6,5 ms/1 000 ảnh, tra `Set` biên dịch
 * 4,8–5,1 ms, chỉ duyệt khoá (không tra) 0,5 ms. Đường tắt «trùng thứ tự» (xem `tachTheoMauNhanh`)
 * đưa ca thường — file do cùng bản ghi — về gần mức chỉ-duyệt.
 */
export interface MauKhoa {
  /** Khoá của tầng này theo ĐÚNG thứ tự mẫu — đường tắt «trùng thứ tự ⇒ trùng tập» ở `tachTheoMauNhanh`. */
  thuTu: readonly string[];
  khoa: ReadonlySet<string>;
  con: ReadonlyMap<string, MauKhoa>;
}

export function bienDichMau(mau: Record<string, unknown>): MauKhoa {
  const con = new Map<string, MauKhoa>();
  const thuTu = Object.keys(mau);
  for (const khoa of thuTu) {
    const v = mau[khoa];
    if (laRecord(v)) con.set(khoa, bienDichMau(v));
  }
  return { thuTu, khoa: new Set(thuTu), con };
}

export function tachTruongLaTheoMau(raw: unknown, mau: MauKhoa): TruongLa | undefined {
  return laRecord(raw) ? tachTheoMauNhanh(raw, mau) : undefined;
}

function tachTheoMauNhanh(raw: Record<string, unknown>, mau: MauKhoa): TruongLa | undefined {
  /* ĐƯỜNG TẮT CHÍNH XÁC: file do CÙNG một bản mẫu ghi thì khoá ra đúng thứ tự mẫu (params luôn dựng
     từ `defaultParams()` rồi spread — thứ tự khoá không đổi). Khoá trùng TỪNG VỊ TRÍ và cùng số
     lượng ⇒ tập khoá trùng tuyệt đối ⇒ tầng này không có gì lạ; chỉ còn đi xuống các tầng con. So
     chuỗi khoá JSON (đã intern) gần như so con trỏ — rẻ hơn `Set.has` cả chục lần. Lệch một vị trí
     là rơi về đường tra đầy đủ bên dưới, nên đúng với MỌI file, không chỉ file cùng bản. */
  const thuTu = mau.thuTu;
  let i = 0;
  let trungThuTu = true;
  for (const khoa in raw) {
    if (khoa !== thuTu[i]) {
      trungThuTu = false;
      break;
    }
    i += 1;
  }
  if (trungThuTu && i === thuTu.length) {
    let laCon: TruongLa | undefined;
    for (const [khoa, mauCon] of mau.con) {
      const giaTri = raw[khoa];
      if (!laRecord(giaTri)) continue;
      const con = tachTheoMauNhanh(giaTri, mauCon);
      if (con) (laCon ??= {})[khoa] = con;
    }
    return laCon;
  }
  let la: TruongLa | undefined;
  // `raw` là object JSON.parse vừa dựng (không prototype lạ) — `for…in` chỉ gặp khoá riêng của nó,
  // và không cấp phát mảng khoá như `Object.keys`.
  for (const khoa in raw) {
    if (!mau.khoa.has(khoa)) {
      (la ??= {})[khoa] = raw[khoa];
      continue;
    }
    const mauCon = mau.con.get(khoa);
    if (mauCon === undefined) continue; // lá của mẫu: số/chuỗi/mảng — không đi xuống
    const giaTri = raw[khoa];
    if (!laRecord(giaTri)) continue;
    const con = tachTheoMauNhanh(giaTri, mauCon);
    if (con) (la ??= {})[khoa] = con;
  }
  return la;
}

export function dapTruongLaTheoMau<T>(obj: T, la: TruongLa | undefined, mau: MauKhoa): T {
  if (!la || !laRecord(obj)) return obj;
  const ra: Record<string, unknown> = { ...obj };
  for (const khoa of Object.keys(la)) {
    if (mau.khoa.has(khoa)) {
      const mauCon = mau.con.get(khoa);
      if (mauCon && laRecord(la[khoa])) ra[khoa] = dapTruongLaTheoMau(ra[khoa], la[khoa] as TruongLa, mauCon);
    } else if (!(khoa in ra)) {
      ra[khoa] = la[khoa];
    }
  }
  return ra as T;
}
