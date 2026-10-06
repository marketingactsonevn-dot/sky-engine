/**
 * CHỮ TRONG HỘP — xuống dòng theo bề rộng hộp + tự co cho vừa (HM-FC-19 + HM-AI-19).
 *
 * VẤN ĐỀ: lớp chữ tới hôm nay chỉ xuống dòng ở chỗ người dựng tự gõ Enter. Thẻ «Minh Anh & Quốc
 * Bảo» dựng cho khách này, sang khách «Nguyễn Thị Phương Thảo & Trần Hoàng Minh Khôi» là tràn mép
 * khung — phải sửa tay cỡ chữ và chỗ ngắt cho TỪNG phim. Nghề dựng làm việc ấy bằng HỘP CHỮ: một
 * bề rộng cố định, chữ tự xuống dòng ở ranh giới từ, và (tuỳ chọn) tự co cỡ cho vừa số dòng đã định.
 *
 * FILE NÀY LÀ HÀM THUẦN, không canvas, không DOM, không import gì của `components/` — đo chữ là
 * việc của người gọi (`doRong`), để `overlayStage.ts` (khung chọn, khung xem) và `textRender.ts`
 * (tấm PNG của file ra) gọi CÙNG một phép bố trí qua `boTriChuCua` và ra cùng một bộ dòng. Đó là
 * điều kiện «xem thử = xuất» của chữ trong hộp: chỗ ngắt dòng được quyết MỘT lần, trên khung chuẩn
 * 720 dòng, rồi hai đầu chỉ việc nhân tỉ lệ. Quyết lại ở cỡ vẽ của từng đầu (khung xem ~300 px cao,
 * file ra 2160) thì phép đo chữ không tuyến tính tuyệt đối theo cỡ có thể chọn khác một chữ ở câu
 * vắt đúng mép — khung xem hai dòng, file ra ba dòng.
 *
 * ĐƠN VỊ: `hopRong` là px trên KHUNG CHUẨN 720 DÒNG — cùng đơn vị với `fontSize` và `strokeWidth`
 * (hợp đồng «px@720» ở đầu `overlayStage.ts`). KHÔNG phải % bề ngang khung, dù đặc tả gợi ý thế:
 * chữ co giãn theo CHIỀU CAO khung, nên một hộp tính theo bề ngang sẽ cho clip 9:16 và clip 16:9 của
 * cùng một lớp hai chỗ ngắt dòng khác nhau; và đường nung chữ (`rasteriseCaptions`) chỉ biết chiều
 * cao khung của từng clip. Hộp px@720 ⇒ một bố trí cho mọi clip, file ra chỉ phóng tấm PNG.
 *
 * HỌC TỪ: Concat `wrap_line` (`concat-text/src/lib.rs:346-398`, AGPL-3.0 — chỉ đọc ý: thêm từ khi
 * còn vừa, từ không vừa đâu cả thì đứng riêng một dòng, không cắt giữa từ; hộp không bao giờ hẹp hơn
 * chữ, `:597-641`) và Pixelle-Video `autoFitFontSize` (`templates/1080x1920/video_default.html:
 * 197-247`, Apache-2.0 — tìm nhị phân cỡ chữ, dừng khi khoảng tìm ≤ 0,5 px). Viết lại theo cách SKY:
 * Pixelle chỉ co MỘT dòng `nowrap`; ở đây vòng tìm bọc cả phép ngắt dòng (thử cỡ → ngắt → đếm dòng).
 */

/** Sàn/trần bề rộng hộp, px@720. 40 ≈ hai chữ cái của cỡ 40; 2560 = hai lần bề ngang khung 16:9. */
export const HOP_RONG_MIN = 40;
export const HOP_RONG_MAX = 2560;

/** Tự co cho vừa mấy dòng — ba nấc; «tắt» là vắng trường. */
export const TU_CO_SO_DONG: readonly (1 | 2 | 3)[] = [1, 2, 3];

/**
 * Bước dừng của vòng tìm nhị phân, px@720. Pixelle dừng ở 0,5 px trên khung 1080×1920 của nó; ở đây
 * đơn vị là khung 720 nên 0,25 px@720 ≈ 0,375 px ở 1080 và 0,75 px ở 4K. Đi thêm một bậc không đổi
 * được gì mắt thấy — cỡ nhỏ hơn cỡ vừa khít tối đa 0,25 px@720.
 */
export const TU_CO_NAC = 0.25;

/** `hopRong` hợp lệ (số hữu hạn > 0) ⇒ kẹp về miền; còn lại ⇒ `null` = KHÔNG có hộp (hành vi cũ). */
export function hopRongCua(v: unknown): number | null {
  if (typeof v !== 'number' || !Number.isFinite(v) || v <= 0) return null;
  return Math.round(Math.min(HOP_RONG_MAX, Math.max(HOP_RONG_MIN, v)) * 10) / 10;
}

/** `tuCo` hợp lệ ∈ {1, 2, 3} ⇒ số dòng; còn lại ⇒ `null` = không tự co. */
export function tuCoCua(v: unknown): 1 | 2 | 3 | null {
  return v === 1 || v === 2 || v === 3 ? v : null;
}

/**
 * NGẮT DÒNG THAM LAM theo bề rộng đo được — MỘT hàm cho phụ đề (`ngatDongPhuDe` là tên cũ của chính
 * hàm này, nay sống ở đây) và cho lớp chữ trong hộp.
 *
 * Dòng người dựng tự gõ vẫn ngắt CỨNG đúng chỗ: hàm nhận các dòng đã tách sẵn và chỉ chia nhỏ dòng
 * nào còn quá rộng. Một TỪ dài hơn cả bề ngang cho phép thì để nó tràn chứ không cắt giữa từ — một chữ
 * bị chặt đôi trông như app hỏng chứ không như một cảnh báo. Khoảng trắng liền nhau gộp một.
 */
export function ngatDong(
  dongGoc: readonly string[],
  beRongToiDa: number,
  doBeRong: (s: string) => number,
): string[] {
  if (!(beRongToiDa > 0)) return [...dongGoc];
  const ra: string[] = [];
  for (const dong of dongGoc) {
    const tu = dong.split(/\s+/).filter(Boolean);
    if (tu.length === 0) continue;
    let hienTai = tu[0];
    for (let i = 1; i < tu.length; i += 1) {
      const thu = `${hienTai} ${tu[i]}`;
      if (doBeRong(thu) <= beRongToiDa) hienTai = thu;
      else {
        ra.push(hienTai);
        hienTai = tu[i];
      }
    }
    ra.push(hienTai);
  }
  return ra;
}

/** Kết quả bố trí một lớp chữ trong hộp — mọi số tính trên khung chuẩn 720 dòng. */
export interface BoTriHop {
  /** Các dòng SẼ VẼ — chỗ ngắt đã quyết, hai đầu không ngắt lại. */
  dong: string[];
  /** Cỡ chữ px@720 sẽ vẽ — bằng cỡ vào, hoặc nhỏ hơn khi tự co. */
  co: number;
  /** Bề rộng vùng chữ px@720 = max(hộp, dòng rộng nhất) — hộp không bao giờ hẹp hơn chữ. */
  rongNoiDung: number;
  /** Vẫn tràn (quá số dòng hoặc có từ rộng hơn hộp) dù đã co tới sàn — hoặc không bật tự co. */
  tran: boolean;
}

/**
 * Bố trí chữ trong hộp: ngắt theo từ ở cỡ `coGoc`; bật tự co (`soDong`) thì tìm nhị phân cỡ LỚN
 * NHẤT trong [`coSan`, `coGoc`] mà chữ nằm gọn — không quá `soDong` dòng (dòng tự gõ thì tính
 * `max(soDong, số dòng tự gõ)`: người dựng đã chủ ý xuống ba dòng thì «vừa 1 dòng» nghĩa là mỗi dòng
 * của họ không phải ngắt thêm) và không từ nào rộng hơn hộp. Chữ vừa sẵn ở cỡ gốc ⇒ một lượt ngắt,
 * không vòng tìm nào. Không bao giờ PHÓNG to: cỡ gốc là trần.
 *
 * `doRong(chuoi, co)` = bề rộng px@720 của chuỗi khi vẽ ở cỡ `co` px@720 — người gọi lo font.
 */
export function boTriTrongHop(
  dongGoc: readonly string[],
  coGoc: number,
  beRong: number,
  soDong: number | null,
  coSan: number,
  doRong: (chuoi: string, co: number) => number,
): BoTriHop {
  const thu = (co: number) => {
    const dong = ngatDong(dongGoc, beRong, (s) => doRong(s, co));
    const rongNhat = dong.reduce((m, d) => Math.max(m, doRong(d, co)), 0);
    const tran = rongNhat > beRong || (soDong !== null && dong.length > Math.max(soDong, dongGoc.length));
    return { dong, rongNhat, tran };
  };
  const ket = (co: number, kq: ReturnType<typeof thu>): BoTriHop => ({
    dong: kq.dong,
    co,
    rongNoiDung: Math.max(beRong, kq.rongNhat),
    tran: kq.tran,
  });

  const goc = thu(coGoc);
  if (soDong === null || !goc.tran) return ket(coGoc, goc);

  const san = Math.min(coSan, coGoc);
  const oSan = thu(san);
  // Co tới sàn vẫn không vừa (một từ dài hơn cả hộp ở cỡ nhỏ nhất): dừng ở sàn, NÓI là tràn.
  if (oSan.tran) return ket(san, oSan);
  let thap = san;
  let kqThap = oSan;
  let cao = coGoc;
  while (cao - thap > TU_CO_NAC) {
    const giua = (thap + cao) / 2;
    const kq = thu(giua);
    if (kq.tran) cao = giua;
    else {
      thap = giua;
      kqThap = kq;
    }
  }
  return ket(thap, kqThap);
}
