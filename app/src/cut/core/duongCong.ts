/**
 * ĐƯỜNG CONG THAM SỐ — «mốc» của một giá trị đổi theo thời gian (FC-2 mũi B8, 11/09).
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * TỪ «KEYFRAME» KHÔNG XUẤT HIỆN Ở ĐÂY, VÀ ĐÓ LÀ MỘT LUẬT CHỨ KHÔNG PHẢI MỘT SỞ THÍCH
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Trong kho này chữ `keyframe` ĐÃ CÓ NGHĨA: nó là khung I của bộ nén — thứ `-g`, `force_key_frames`
 * và cả đường `-c copy` sống chết vì nó (cắt không rơi vào keyframe là clip ra hỏng đầu). Đặt tên
 * thứ hai cho cùng một chữ là dựng sẵn một cái bẫy cho người sửa: một hàm tên `keyframesOf` sẽ bị
 * đọc nhầm là «lấy danh sách khung I» đúng một lần, và lần ấy là một lần đủ.
 *
 * Nên ở đây: MỐC (`DiemMoc`) và ĐƯỜNG CONG (`DuongCong`).
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * MỐC TÍNH TỪ ĐẦU CHÍNH MÓN ẤY, KHÔNG TỪ ĐẦU DỰ ÁN
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * `tSec` = 0 là giây đầu của overlay / của dải nhạc, không phải giây 0 trên thước. Kéo món sang
 * phải ba giây thì KHÔNG một con số nào trong mảng mốc phải đổi. Chọn giờ tuyệt đối thì mỗi cú
 * kéo là một lượt viết lại toàn mảng, và mỗi lượt viết lại là một chỗ sai số làm tròn tích luỹ —
 * cùng lẽ đã đặt `AddInWindow` vào giờ của clip thay vì giờ của thước.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * BỐN KIỂU NỐI — BEZIER LÀ KIỂU THỨ TƯ (HM-FC-09)
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * `linear` · `hold` · `ease` phủ cái mà một mũi B-roll/nhạc cần: đi đều, giữ nguyên rồi nhảy, và
 * vào-ra mềm (smoothstep). `bezier` (+ bốn số `bz` kiểu CSS `cubic-bezier`) mở năm đường dựng sẵn
 * học từ OpenCut classic — mượt · chậm dần · nhanh dần · vào-ra · nảy — cho zoom Ken Burns, chữ bật,
 * logo trôi vào. Hình học của nó sống ở `bezierMoc.ts`: đoạn bezier = MƯỜI HAI KHÚC THẲNG qua các
 * điểm của đường thật, và khung xem lẫn ffmpeg đọc đúng mười hai khúc ấy. `ease` cũ KHÔNG đổi một
 * byte (không phải một bezier trá hình). Vẫn không có biên tập đồ thị hai tay cầm (FC-5).
 * Thêm kiểu KHÔNG phá dữ liệu cũ — `kieu` vắng đọc là `linear`; bản app trước HM-FC-09 mở file có
 * bezier thì đọc đoạn ấy thành `linear` (không vỡ, chỉ mất dáng — `PROJECT_VERSION` không nâng: trường
 * mới là tuỳ chọn, `docs/WS-FAST-CUT.md` §3.4 luật 2).
 */

import { nhoTheoThamChieu } from './nhoTheoThamChieu';
import { SO_KHUC_BEZIER, bangMau, chiaBezier, chuanBz, cucTriBezier, heSoBezier, type Bz } from './bezierMoc';

export type KieuNoiMoc = 'linear' | 'hold' | 'ease' | 'bezier';

export interface DiemMoc {
  /** Giây thứ mấy KỂ TỪ ĐẦU MÓN. Có thể ÂM từ 12/09 (mốc ngoài mép trái sống sót — xem `chuanHoa`). */
  tSec: number;
  giaTri: number;
  /** Cách đi TỪ mốc này TỚI mốc kế. Vắng = `linear`. Mốc cuối cùng không dùng tới. */
  kieu?: KieuNoiMoc;
  /** Chỉ khi `kieu === 'bezier'`: [x1, y1, x2, y2] (xem `bezierMoc.ts`). Thiếu/hỏng ⇒ đoạn đọc là `linear`. */
  bz?: Bz;
}

/**
 * KÊNH nào của một món được phép có đường cong.
 *
 * Danh sách này là một HỢP ĐỒNG VỚI FFMPEG, không phải một danh sách ước muốn: mỗi kênh ở đây
 * ứng với một tuỳ chọn mà ffmpeg thật sự nhận biểu thức `t` (đo trên sidecar của chính kho này,
 * bảng ở docs/WS-FAST-CUT-TIMELINE.md §7). `mo` (độ mờ) là ngoại lệ và nó được ghi thẳng ở đây để không
 * ai thêm nó vào nhánh biểu thức: `colorchannelmixer=aa` KHÔNG nhận `t` — nó phải đi đường
 * `enable=` từng cửa sổ (mũi B9 lớp B).
 */
export type KenhDuongCong = 'x' | 'y' | 'xoay' | 'co' | 'mo' | 'amLuong';

/*
 * CỠ (`heightPercent`) MỞ 11/09 TỐI — và khối chú thích cũ ở đây SAI Ở CẢ HAI VẾ, nên ghi lại
 * bằng số đo thật thay vì xoá lặng lẽ.
 *
 * NÓ TỪNG NÓI: «trần 35 % bề ngang là `force_original_aspect_ratio=decrease`, một tuỳ chọn không
 * nhận biểu thức, nên phải viết lại thành `min()` ở cả hai đầu; và khung xem trước phải MỌC THÊM
 * phép min ấy.»
 *
 * ĐO RA THÌ:
 *   · Khung xem trước ĐÃ CÓ SẴN phép min — `imageSize` (overlayStage.ts) và hai khối vẽ của
 *     VideoPlayer đều chạy `if (w > maxW) { w = maxW; h = w / aspect }`. Thứ nó thiếu chỉ là đọc
 *     phần trăm THEO GIỜ. Không phải mọc thêm gì.
 *   · `force_original_aspect_ratio` KHÔNG liên quan. Vật cản thật là `overlay`: nó ĐÓNG BĂNG
 *     `w`/`h` của lớp phủ ở KHUNG ĐẦU TIÊN và CẮT CỤT mọi khung lớn hơn — exit 0, không một
 *     cảnh báo. Đo bằng `x='w'` (cho mép trái khối chính là biến `w` mà overlay đang dùng):
 *     432 px ở mọi giây, trong khi `showinfo` ngay TRƯỚC overlay báo khổ đang lớn dần.
 *
 * ĐƯỜNG ĐI ĐƯỢC, đã đo chạy: scale động → `format=rgba` → `pad` về một HỘP CỐ ĐỊNH (nền
 * `black@0`) → `overlay` với công thức CŨ không đổi một ký tự, vì hộp cố định trả lại cho
 * `overlay` một `w`/`h` bất biến. Chi tiết và ba bẫy còn lại ở docs/WS-FAST-CUT-TIMELINE.md §7.
 */

/** Mọi kênh của MỘT món. Kênh vắng / mảng rỗng / đường phẳng = KHÔNG mắt lọc nào. */
export type DuongCong = Partial<Record<KenhDuongCong, DiemMoc[]>>;

/** Sai số coi hai giây là một mốc — 1 ms, dưới một khung ở mọi nhịp hình thực tế. */
const SAN_GIAY = 0.001;

function so(x: unknown, mac = 0): number {
  return typeof x === 'number' && Number.isFinite(x) ? x : mac;
}

/** Làm tròn về 4 chữ số — cùng độ chính xác `num()` của ffmpegArgs ghi ra argv. */
function tron(x: number): number {
  return Number(x.toFixed(4));
}

/**
 * DỌN MỘT MẢNG MỐC về dạng duy nhất dùng được: bỏ số hỏng, kẹp `tSec` ≥ 0, SẮP THEO GIÁY, và
 * hai mốc trùng giây thì mốc SAU thắng.
 *
 * «Mốc sau thắng» chứ không phải «mốc trước thắng», vì cách người ta tạo ra một cặp trùng giây
 * gần như luôn là: đã có một mốc ở giây 2, rồi đặt thêm một mốc nữa ở giây 2 — và cái vừa đặt là
 * cái họ muốn. Lấy cái trước là nút «thêm mốc» im lặng không làm gì.
 *
 * Gọi ở BIÊN ĐỌC (mở dự án) và trước mọi phép tính, không phải mỗi lần vẽ.
 */
export function chuanHoa(diem: readonly DiemMoc[] | null | undefined): DiemMoc[] {
  if (!Array.isArray(diem) || diem.length === 0) return [];
  const sach = diem
    .filter((d): d is DiemMoc => !!d && Number.isFinite(d.tSec) && Number.isFinite(d.giaTri))
    .map((d) => ({
      /* GIÂY ÂM ĐƯỢC SỐNG (12/09). Bản đầu kẹp `Math.max(0, …)`, và cái kẹp ấy là nửa sau của
         một lỗi PHÁ HUỶ DỮ LIỆU: tỉa mép trái dời mọi mốc sang trái, mốc nào lùi qua 0 bị dí về
         0 rồi gộp trùng giây ⇒ mất hẳn. Kéo trả mép về chỗ cũ KHÔNG lấy lại được.
         Mốc ở giây âm KHÔNG đổi một pixel nào của khung hình: `giaTriTai` GIỮ ở hai đầu, nên
         phần trong [0, độ dài] vẫn y nguyên — nó chỉ là bộ nhớ của cây kéo, đúng nếp Premiere và
         Resolve (keyframe ngoài mép sống sót, tỉa trả lại là hiện lại).
         Vẫn lọc `Number.isFinite`, vẫn sắp, vẫn gộp trùng giây — ba việc kia không đổi. */
      tSec: tron(d.tSec),
      giaTri: tron(d.giaTri),
      /* Mốc KHÔNG kiểu (ca thường gặp nhất) hỏi đúng MỘT phép so — đây là đường nóng của khung xem (mỗi
         kênh mỗi khung); `hold`/`ease` giữ biểu thức cũ; bezier đi `bezierSach` (HM-FC-09). */
      ...(d.kieu === undefined
        ? {}
        : d.kieu === 'hold' || d.kieu === 'ease'
          ? { kieu: d.kieu }
          : d.kieu === 'bezier'
            ? bezierSach(d.bz)
            : {}),
    }))
    // `index` là vế thứ hai cố ý: `sort` của JS ổn định, nên hai mốc cùng giây giữ nguyên thứ tự
    // tới, và vòng gộp dưới đây lấy cái CUỐI — tức cái đặt sau.
    .sort((a, b) => a.tSec - b.tSec);

  const ra: DiemMoc[] = [];
  for (const d of sach) {
    const cuoi = ra[ra.length - 1];
    if (cuoi && Math.abs(cuoi.tSec - d.tSec) < SAN_GIAY) ra[ra.length - 1] = d;
    else ra.push(d);
  }
  return ra;
}

/** Phần kiểu nối của một mốc `bezier` đã dọn — `{}` (tức `linear`) khi `bz` thiếu/hỏng. */
function bezierSach(raw: unknown): Pick<DiemMoc, 'kieu' | 'bz'> {
  const bz = chuanBz(raw);
  return bz ? { kieu: 'bezier', bz } : {};
}

/**
 * Hệ số đi từ 0 tới 1 theo kiểu nối của mốc `a` (mốc ĐẦU đoạn). `ease` là smoothstep — đạo hàm bằng 0
 * ở hai đầu. `bezier` nội suy trong bảng mười ba điểm (`bezierMoc.ts`) — có thể ra ngoài [0, 1]
 * («nảy» vượt đích rồi về).
 */
function heSo(u: number, a: DiemMoc): number {
  if (a.kieu === 'hold') return 0;
  if (a.kieu === 'ease') return u * u * (3 - 2 * u);
  if (a.kieu === 'bezier' && a.bz) return heSoBezier(u, a.bz);
  return u;
}

/**
 * GIÁ TRỊ TẠI GIÂY `tSec` — phép đọc mà khung xem trước dùng, và là ĐÚNG phép mà biểu thức gửi
 * cho ffmpeg dựng lại. Hai đường phải cho cùng một số, nếu không màn hình nói dối về file ra.
 *
 * NGOÀI HAI ĐẦU LÀ GIỮ, KHÔNG PHẢI NGOẠI SUY: trước mốc đầu giữ giá trị mốc đầu, sau mốc cuối giữ
 * giá trị mốc cuối. Ngoại suy tuyến tính ở đây là một overlay bay ra khỏi khung hình vì người
 * dựng đặt hai mốc rồi kéo dài món thêm mười giây — một hành vi không ai yêu cầu và không ai đoán
 * được.
 */
export function giaTriTai(diem: readonly DiemMoc[] | null | undefined, tSec: number, macDinh = 0): number {
  const ds = Array.isArray(diem) ? diem : [];
  if (ds.length === 0) return macDinh;
  if (ds.length === 1) return ds[0].giaTri;
  const t = so(tSec, 0);
  if (t <= ds[0].tSec) return ds[0].giaTri;
  const cuoi = ds[ds.length - 1];
  if (t >= cuoi.tSec) return cuoi.giaTri;

  for (let i = 0; i < ds.length - 1; i += 1) {
    const a = ds[i];
    const b = ds[i + 1];
    if (t < a.tSec || t > b.tSec) continue;
    const nhip = b.tSec - a.tSec;
    if (!(nhip > 0)) return b.giaTri;
    return a.giaTri + (b.giaTri - a.giaTri) * heSo((t - a.tSec) / nhip, a);
  }
  return cuoi.giaTri;
}

/**
 * ĐƯỜNG NÀY CÓ PHẲNG KHÔNG — tức có đáng dựng một mắt lọc không.
 *
 * Đây là cái cửa giữ cho một clip trơn vẫn `-c copy` được: dưới hai mốc, hoặc mọi mốc cùng một
 * giá trị, thì đường cong KHÔNG tồn tại với ffmpeg. Người dựng bấm «thêm mốc» hai lần mà chưa
 * vặn gì thì clip của họ chưa stale — đúng nếp mà lớp hiệu chỉnh và mặt nạ đã đặt.
 */
export function laPhang(diem: readonly DiemMoc[] | null | undefined): boolean {
  const ds = Array.isArray(diem) ? diem : [];
  if (ds.length < 2) return true;
  const dau = ds[0].giaTri;
  return ds.every((d) => Math.abs(d.giaTri - dau) < 1e-6);
}

/**
 * LÁT ĐƯỜNG CONG rơi vào khoảng [batDau, ketThuc] của món, ĐỔI GỐC về 0.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO PHẢI SINH THÊM HAI MỐC BIÊN
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Một overlay có mốc ở giây 0 và giây 10, cắt lấy đoạn [4, 7]. Nếu chỉ LỌC những mốc nằm trong
 * khoảng thì lát ấy KHÔNG CÒN MỐC NÀO — đường cong biến mất, và giá trị rơi về mặc định. Trên
 * màn hình overlay đang bay ngang khung hình; trong file ra nó đứng im. Không exit code nào khác 0.
 *
 * Nên hai đầu được ĐÓNG bằng hai mốc tổng hợp, mang đúng giá trị nội suy tại biên. Lát [4,7] vì
 * thế có mốc (0 ↦ giá trị tại giây 4) và (3 ↦ giá trị tại giây 7), và nó đi tiếp đúng chỗ nó
 * đang đi. Đây là cùng bài toán mà `latNhacTrongClip` đã giải cho fade của dải nhạc (mũi AUDIO-3):
 * hiệu ứng đi NGUYÊN VẸN rồi mới được CẮT, không phải tính lại từ hai câu hỏi nhị phân.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * MỐC BIÊN TỔNG HỢP SAI Ở HAI CA — VÀ CẢ HAI ĐỀU LÀ «MỐI GIẬT» TRONG FILE GIAO (HM-FC-32)
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Mốc biên tổng hợp đúng cho `linear` (cắt một đường thẳng vẫn là đường thẳng) và cho thân một
 * đoạn `hold`. Hai ca nó sai, cả hai đo qua đường xuất THẬT trước khi sửa:
 *
 *   ① ĐOẠN `ease` BỊ CẮT NGANG. Nửa còn lại KHÔNG còn là smoothstep trên khoảng ngắn hơn: dựng
 *     lại `3u² − 2u³` từ mốc biên tới mốc kế là vẽ một đường khác. x 50 → 90 kiểu ease từ giây 2
 *     tới giây 8 của thước, clip 4 s: giây 5 khung xem vẽ 70, lát cho 65,0 — lớn nhất 5,27 điểm %
 *     = 101 px ở 1920. Chữ/logo trôi êm trên màn hình, giật ở mối trong file giao khách.
 *     SỬA: đoạn ease KHÔNG PHẲNG bị cắt ngang giữ nguyên HAI MỐC GỐC — dời gốc như mọi mốc khác,
 *     nên mốc trái rơi vào giây ÂM, mốc phải rơi quá `ketThuc − batDau`. `giaTriTai` giữ ở hai
 *     đầu, nên phần TRONG lát đọc đúng đoạn gốc: lệch 0, không phải «ít». Không thêm kiểu, không
 *     thêm trường, không thêm nhánh biểu thức; cùng cơ chế đã cho mốc giây âm sống (`chuanHoa`,
 *     12/09). Biểu thức ra `(t--2)`: ffmpeg đọc `--` thành cộng (đo bằng sidecar; gate khối B so
 *     từng mẫu). Ý «chẻ mà giữ hình» học từ OpenCut classic (`apps/web/src/animation/keyframes.ts`,
 *     MIT) — nó chẻ Bezier bằng de Casteljau; ở đây không cần chẻ vì đường gốc đọc lại trọn vẹn.
 *
 *   ② BƯỚC NHẢY `hold` ĐẶT ĐÚNG MÉP CLIP — tìm ra bởi chính phép quét của mục này. Kéo đầu phát
 *     về mép clip rồi đặt mốc (thao tác tự nhiên nhất để «đổi chỗ ở nhát cắt»): mốc ấy rơi vào
 *     [a, a + SAN_GIAY], bị loại khỏi `trong`, và `giaTriTai(a)` đọc bậc CŨ vì đoạn hold giữ tới
 *     SÁT mốc kế. Lát đứng ở bậc cũ SUỐT clip: x hold 20 → nhảy 80 ở giây 4, clip hai của file
 *     ra vẽ 20 trong khi khung xem vẽ 80 — 60 điểm % = 1 152 px ở 1920. SỬA: mốc «tại» biên trái
 *     sau một đoạn hold có bước nhảy thật thì mốc biên mang giá trị ĐÃ NHẢY của chính mốc ấy.
 *
 * Lát không rơi vào hai ca ấy ra ĐÚNG TỪNG BYTE như trước — gate `check:cut:duongcong` khối C3
 * đem 3 000 đường ngẫu nhiên (một phần ba cố ý đặt biên sát mốc) so với luật cũ chép nguyên.
 * Hệ quả người đọc lát phải biết: lát CÓ THỂ mang mốc ngoài [0, dài lát]. Mọi người đọc hiện có đều
 * an toàn với điều ấy — biểu thức và `chuoiDoMoDong` đọc theo giờ; hộp `pad` của cỡ động lấy đỉnh
 * trên MỌI mốc, vẫn là cận trên đúng ở mọi giây kể cả khung ngoài cửa sổ.
 */
export function chiaKhiCat(
  diem: readonly DiemMoc[] | null | undefined,
  batDau: number,
  ketThuc: number,
): DiemMoc[] {
  const ds = chuanHoa(diem);
  if (ds.length === 0) return [];
  const a = Math.max(0, so(batDau, 0));
  const b = Math.max(a, so(ketThuc, 0));
  if (!(b > a)) return [];

  const trong = ds
    .filter((d) => d.tSec > a + SAN_GIAY && d.tSec < b - SAN_GIAY)
    .map((d) => ({ ...d, tSec: tron(d.tSec - a) }));

  // Kiểu nối của mốc biên TRÁI phải là kiểu của đoạn nó nằm giữa — không thì một đoạn `hold` bị
  // cắt ngang biến thành `linear` và giá trị bắt đầu trôi đúng ở chỗ nó phải đứng yên. Mang cả `bz`
  // (HM-FC-09) — chỉ còn tới đây khi đoạn bezier PHẲNG, nhưng một mốc «bezier» thiếu bz là rác.
  const kieuTai = (t: number): Pick<DiemMoc, 'kieu' | 'bz'> => {
    let m = ds[0];
    for (let i = ds.length - 1; i >= 0; i -= 1) if (ds[i].tSec <= t + SAN_GIAY) { m = ds[i]; break; }
    return m.kieu ? (m.bz ? { kieu: m.kieu, bz: m.bz } : { kieu: m.kieu }) : {};
  };

  const easeTrai = doanCongCatNgang(ds, a);
  const easePhai = doanCongCatNgang(ds, b);
  const nhay = bacNhayTaiBienTrai(ds, a);
  const dau: DiemMoc =
    easeTrai >= 0
      ? { ...ds[easeTrai], tSec: tron(ds[easeTrai].tSec - a) } // ca ①
      : {
          tSec: 0,
          giaTri: nhay >= 0 ? ds[nhay].giaTri : giaTriTai(ds, a), // ca ②
          ...kieuTai(a),
        };
  // Mốc cuối không dùng tới `kieu` (xem `DiemMoc`) — bỏ đi cho lát giống mốc biên tổng hợp cũ.
  const cuoi: DiemMoc =
    easePhai >= 0
      ? { tSec: tron(ds[easePhai + 1].tSec - a), giaTri: ds[easePhai + 1].giaTri } // ca ①
      : { tSec: tron(b - a), giaTri: giaTriTai(ds, b) };
  return chuanHoa([dau, ...trong, cuoi]);
}

/**
 * Ca ① — chỉ số `i` của đoạn [ds[i], ds[i+1]] kiểu CONG (`ease`, hay `bezier` từ HM-FC-09), KHÔNG
 * PHẲNG, mà giây `t` cắt NGANG thân (cách hai mốc hơn `SAN_GIAY`); −1 khi không có. `ds` đã chuẩn
 * hoá. Đoạn cong phẳng bị bỏ qua cố ý: cắt nó bằng mốc biên hay giữ mốc gốc cho cùng một hằng, nên
 * lát giữ đúng từng byte như trước. Bezier đi CÙNG luật với ease (giữ hai mốc gốc ⇒ lát đọc đúng
 * mười hai khúc của đoạn gốc, lệch 0) — không phải chẻ de Casteljau lúc xuất.
 */
function doanCongCatNgang(ds: readonly DiemMoc[], t: number): number {
  for (let i = 0; i < ds.length - 1; i += 1) {
    const a = ds[i];
    const b = ds[i + 1];
    if (a.tSec >= t - SAN_GIAY) return -1; // đã qua `t` — mốc sắp theo giây
    if (b.tSec <= t + SAN_GIAY) continue;
    return (a.kieu === 'ease' || a.kieu === 'bezier') && Math.abs(b.giaTri - a.giaTri) >= 1e-6 ? i : -1;
  }
  return -1;
}

/**
 * Ca ② — chỉ số của mốc «TẠI» biên trái (`a ≤ tSec ≤ a + SAN_GIAY`, đúng mốc mà `kieuTai` chọn)
 * khi đoạn NGAY TRƯỚC nó là `hold` với bước nhảy thật; −1 khi không. Chỉ ca này `giaTriTai(a)` đọc
 * nhầm bậc cũ: `giaTriTai` lấy đoạn ĐẦU TIÊN có `t ≤ mốc kế`, và hệ số `hold` là 0 ngay cả ở u = 1.
 * Mốc tại biên sau đoạn `linear`/`ease` thì `giaTriTai(a)` đã là giá trị của mốc (u = 1) hoặc lệch
 * dưới một mili-giây dốc — giữ nguyên như cũ để lát trùng từng byte.
 */
function bacNhayTaiBienTrai(ds: readonly DiemMoc[], a: number): number {
  for (let i = ds.length - 1; i > 0; i -= 1) {
    if (ds[i].tSec > a + SAN_GIAY) continue;
    /* Hỏi thẳng `giaTriTai(a)` có ra bậc cũ không, thay vì đoán lại luật chọn đoạn của nó: mốc
       CUỐI đúng tại `a` thì `giaTriTai` đã trả giá trị mốc cuối (cửa «sau mốc cuối là giữ») — lát
       cũ đúng, và báo «đổi» ở đó là bắt clip stale oan (phép quét C3 đã bắt đúng ca ấy). */
    return ds[i].tSec >= a && ds[i - 1].kieu === 'hold' && Math.abs(ds[i].giaTri - giaTriTai(ds, a)) >= 1e-6 ? i : -1;
  }
  return -1;
}

/*
 * `chuanHoa` NHỚ THEO THAM CHIẾU — chỉ cho `latKhacLuatCu`. Con dấu hỏi câu ấy cho MỌI cặp lớp phủ ×
 * clip trên MỖI lần store đổi (PipelineBar gọi lại cả băng khi kéo một lớp phủ), mà mảng mốc chỉ đổi
 * tham chiếu khi chính nó đổi (`datMoc`/`xoaMoc`/`doiGocMoc` đều dựng mảng mới; store không sửa tại
 * chỗ) — đúng hợp đồng của `nhoTheoThamChieu`. Đo 24/09 (máy đang tải ~20–30), băng 200 clip · 400
 * lớp phủ có đường cong, nửa số mốc ease: con dấu cả băng 5,8–6,2 ms mỗi lượt trước bản vá; chuẩn
 * hoá lại mỗi lần thì +2,0 ms, nhớ theo tham chiếu thì +0,5–0,8 ms. Kết quả CHỈ ĐỌC.
 */
const chuanHoaNho = nhoTheoThamChieu((tho: readonly DiemMoc[]): readonly DiemMoc[] => chuanHoa(tho));

/**
 * LÁT CỦA CỬA SỔ [batDau, ketThuc] (giây của món) CÓ KHÁC LUẬT CẮT TRƯỚC HM-FC-32 KHÔNG, ở một kênh
 * NUNG nào đó — tức file ra của clip ấy có đổi so với lần render trước bản vá không. Con dấu hỏi câu
 * này để clip đã render bằng lát cũ stale ĐÚNG MỘT lượt (xem `addInsDigestOf`). Cùng hai hàm dò
 * (`doanCongCatNgang`, `bacNhayTaiBienTrai`) và cùng phép kẹp hai biên mà `chiaKhiCat` dùng, nên
 * hai bên không thể trả lời khác nhau — gate khối C3 so hai câu trả lời trên 3 000 ca. Đoạn bezier
 * (HM-FC-09) cắt ngang cũng trả `true`: vô hại — con dấu của lớp ấy đã mang `bz`, clip bezier nào
 * cũng là clip mới.
 */
export function latKhacLuatCu(
  dc: DuongCong | null | undefined,
  kenhs: readonly KenhDuongCong[],
  batDau: number,
  ketThuc: number,
): boolean {
  if (!dc) return false;
  const a = Math.max(0, so(batDau, 0));
  const b = Math.max(a, so(ketThuc, 0));
  if (!(b > a)) return false;
  // CHỈ các kênh được nung — một kênh không bao giờ vào file ra (caption có `xoay` từ một file sửa
  // tay) mà làm clip stale là stale oan: đo 24/09 trên băng ngẫu nhiên 24 clip, đúng một ca.
  for (const kenh of kenhs) {
    const tho = dc[kenh];
    /* CỬA RẺ TRƯỚC, không cấp phát: con dấu chạy lại cho MỌI clip trên mỗi cú kéo lớp phủ
       (PipelineBar), và hai ca chỉ có thể xảy ra khi đường có mốc `ease`, `hold` hay `bezier` — đường
       toàn `linear` (mặc định) khỏi chuẩn hoá (sắp + dựng mảng mới). */
    if (!Array.isArray(tho) || tho.length < 2 || !tho.some((d) => d?.kieu !== undefined && d.kieu !== 'linear')) continue;
    const ds = chuanHoaNho(tho);
    if (doanCongCatNgang(ds, a) >= 0 || doanCongCatNgang(ds, b) >= 0 || bacNhayTaiBienTrai(ds, a) >= 0) return true;
  }
  return false;
}

/**
 * CON DẤU của mọi đường cong trên một món — chuỗi RỖNG khi không đường nào dựng mắt lọc.
 *
 * Rỗng-khi-phẳng là điều kiện để dự án cũ (và dự án mới chưa vặn gì) không stale một lượt vô cớ:
 * cùng hợp đồng mà `digestMatNa` và bản ghi lớp hiệu chỉnh đã ký.
 *
 * Kênh được SẮP THEO TÊN chứ không theo thứ tự khai báo của object: hai dự án giống hệt nhau mà
 * khác thứ tự khoá trong JSON phải cho cùng một con dấu, không thì mở-rồi-lưu-lại là cả kho stale.
 */
export function digestDuongCong(dc: DuongCong | null | undefined): string {
  if (!dc) return '';
  const phan: string[] = [];
  for (const kenh of Object.keys(dc).sort() as KenhDuongCong[]) {
    const ds = chuanHoa(dc[kenh]);
    if (laPhang(ds)) continue;
    phan.push(`${kenh}:${ds.map((d) => (d.bz ? dauMocBezier(d) : `${d.tSec}@${d.giaTri}${d.kieu ?? ''}`)).join(',')}`);
  }
  return phan.join(';');
}

/**
 * MỘT MỐC BEZIER trong con dấu: `giây@giá trịbezier(x1/y1/x2/y2)` — gạch chéo, không phẩy (phẩy là dấu
 * ngăn mốc). Mốc không bezier giữ NGUYÊN khuôn cũ ngay tại chỗ gọi (`giây@giá trị` + kiểu), từng ký tự
 * (HM-FC-09).
 */
function dauMocBezier(d: DiemMoc): string {
  return `${d.tSec}@${d.giaTri}${d.kieu ?? ''}(${d.bz!.join('/')})`;
}

/** Món này có kênh nào thật sự động không — cửa «có đáng dựng mắt lọc không» cho cả món. */
export function coDuongCong(dc: DuongCong | null | undefined): boolean {
  return digestDuongCong(dc) !== '';
}

/**
 * CON DẤU THEO MẮT XUẤT — «file ra sẽ khác đi hay không», KHÔNG phải «có cần mắt lọc không».
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO PHẢI CÓ HÀM THỨ HAI BÊN CẠNH `digestDuongCong` — một lỗi ĐO ĐƯỢC
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Hai cửa đang trả lời hai câu khác nhau về cùng một dữ liệu, và cửa con dấu trả lời câu CŨ:
 *
 *   · Cửa XUẤT (`hangCuaKenh`, `engine/ffmpegArgs.ts`) theo luật 11/09 — **kênh đã có mốc thì
 *     đường cong là sự thật duy nhất, trường tĩnh chết**. Kênh có mốc mà phẳng ⇒ lấy GIÁ TRỊ
 *     CỦA MỐC và đè lên `positionX`/`opacity`/…
 *   · Cửa CON DẤU (`digestDuongCong` ngay trên) theo luật CŨ: phẳng ⇒ bỏ hẳn, không một byte.
 *
 * Mà trường tĩnh đã chết từ lúc kênh có mốc (`OverlayInspector` chỉ còn ghi vào mốc), nên nó vẫn
 * mang con số CŨ trong con dấu. Hệ quả: **san một đường cong phẳng về một hằng MỚI là một thay
 * đổi VÔ HÌNH với sổ «clip nào còn phải cắt lại» của store.**
 *
 * Dựng lại được, đo bằng script gọi thẳng sổ ấy + `buildCutArgs`:
 *   digest của «không mốc» và digest của «mốc phẳng ở 90» in ra CHUỖI GIỐNG HỆT
 *     ["o2","0.000","4.000","image",50,50,null,18,1,…]
 *   trong khi argv đổi từ `overlay=x=(W*0.5-w/2)` sang `overlay=x=(W*0.9-w/2)`.
 *   Sổ clip-còn-phải-cắt = **0 clip**. Đối chứng dương: đường thật sự cong ⇒ 1 clip; kéo núm khi
 *   CHƯA có mốc ⇒ 1 clip. Tức bàn đo có mắt, và đúng ca này thì nó mù.
 *
 * *(Chú thích này CỐ Ý không viết thẳng tên hàm ấy: máy đếm của `check:cut:condau` quét văn bản
 * và không phân biệt lời GỌI với lời KỂ — một cái tên nằm trong chú thích là một người đọc GIẢ,
 * và nâng `SO_FILE_DOC` vì nó là làm cùn chính cái lưỡi ấy. Cảnh báo có sẵn trong gate.)*
 *
 * Cái Boss gặp: logo đang ở X = 50 % đã render xong; đặt hai mốc rồi kéo cả hai lên 90; màn hình
 * vẽ logo ở 90 %; bấm RENDER thì app báo **«không có gì thay đổi»** và file trên đĩa giữ nguyên
 * logo ở 50 %. Không lỗi, không log. Với kênh `mo` còn nặng hơn: mờ 20 % trên màn, file giao đi
 * vẫn ĐỤC 100 %.
 *
 * VÌ SAO KHÔNG SỬA THẲNG `digestDuongCong`: nó còn một việc khác — trả lời «có đáng dựng mắt lọc
 * không» (`coDuongCong`). Hợp đồng `-c copy` và luật argv-trùng-từng-byte cho clip không đụng tới
 * dựa vào chính câu trả lời ấy. Hai câu hỏi khác nhau thì phải là hai hàm; gộp lại là đẻ ra con
 * bug đối xứng ở chiều kia.
 *
 * GIÁ: clip nào ĐANG mang lớp phủ có mốc sẽ stale MỘT lượt sau bản vá này. Kho của Boss chưa có
 * mốc nào (FC-2 vừa ra tối 11/09) nên không clip nào đổi.
 */
export function dauHieuXuat(dc: DuongCong | null | undefined): string {
  if (!dc) return '';
  const phan: string[] = [];
  for (const kenh of Object.keys(dc).sort() as KenhDuongCong[]) {
    const ds = chuanHoa(dc[kenh]);
    // KHÔNG có mốc ⇒ trường tĩnh còn sống ⇒ ô cũ trong bản ghi đã mang nó rồi. Hỏi `coMoc`,
    // KHÔNG hỏi `laPhang` — đúng cái phân biệt mà `hangCuaKenh` bên đường xuất đang dùng.
    if (!coMoc(ds)) continue;
    phan.push(
      laPhang(ds)
        ? `${kenh}=${ds[0].giaTri}` // phẳng: vẫn là sự thật, chỉ là một hằng — và hằng ấy phải vào dấu
        : `${kenh}:${ds.map((d) => (d.bz ? dauMocBezier(d) : `${d.tSec}@${d.giaTri}${d.kieu ?? ''}`)).join(',')}`,
    );
  }
  return phan.join(';');
}

/**
 * BIỂU THỨC `t` CHO FFMPEG — bậc thang `if(lt(t,…),…)` lồng nhau, không xuống dòng, không dấu cách.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * KHÔNG DẤU CÁCH, KHÔNG DẤU NHÁY, KHÔNG PHẨY TRẦN — BA ĐIỀU KIỆN SỐNG CÒN
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Chuỗi này đi vào một giá trị tuỳ chọn trong `-filter_complex`, nơi dấu phẩy là dấu ngăn MẮT LỌC
 * và dấu hai chấm là dấu ngăn THAM SỐ. Người gọi phải bọc nó trong dấu nháy đơn (xem `chuoiMatNaHinh`,
 * `enableExpr` — cùng nếp), và vì thế biểu thức này TUYỆT ĐỐI không được chứa dấu nháy đơn của
 * chính nó. Nó cũng không chứa dấu cách: một số build tokenise theo dấu cách trước khi parse.
 *
 * NGOÀI HAI ĐẦU LÀ GIỮ, y như `giaTriTai` — bậc đầu và bậc cuối là hằng số. Hai hàm phải cho cùng
 * một số tại mọi giây; đó là thứ gate `check:cut:duongcong` đem so bằng ffmpeg thật.
 *
 * `tSec` ở đây đã là GIỜ CỦA NHÁNH mà biểu thức sẽ sống (người gọi nhân `rate` trước nếu cần) —
 * hàm này không biết gì về tốc độ clip, và cố ý không biết.
 */
export function bieuThucDuongCong(diem: readonly DiemMoc[] | null | undefined, macDinh = 0): string {
  /* Đoạn bezier (HM-FC-09) trải thành ĐÚNG mười hai khúc thẳng mà khung xem nội suy (`moRongBezier`)
     rồi dựng thành CÂY (`bieuThucCay` — lý do ở đó). Không bezier ⇒ cùng mảng ⇒ bậc thang dưới đây,
     chuỗi trùng từng byte với trước mũi. */
  const goc = chuanHoa(diem);
  const ds = moRongBezier(goc);
  if (ds.length === 0) return sotc(macDinh);
  if (ds.length === 1) return sotc(ds[0].giaTri);
  if (ds !== goc) return bieuThucCay(ds);

  // Dựng TỪ TRONG RA: bậc cuối là hằng số của mốc cuối, rồi bọc dần ngược về đầu.
  let bieuThuc = sotc(ds[ds.length - 1].giaTri);
  for (let i = ds.length - 2; i >= 0; i -= 1) {
    const a = ds[i];
    const b = ds[i + 1];
    const nhip = b.tSec - a.tSec;
    let doan: string;
    if (!(nhip > 0) || a.kieu === 'hold') {
      doan = sotc(a.giaTri);
    } else {
      const u = `((t-${sotc(a.tSec)})/${sotc(nhip)})`;
      const heSoBt = a.kieu === 'ease' ? `(${u}*${u}*(3-2*${u}))` : u;
      doan = `(${sotc(a.giaTri)}+${sotc(b.giaTri - a.giaTri)}*${heSoBt})`;
    }
    bieuThuc = `if(lt(t,${sotc(b.tSec)}),${doan},${bieuThuc})`;
  }
  // Trước mốc đầu: giữ giá trị mốc đầu.
  return `if(lt(t,${sotc(ds[0].tSec)}),${sotc(ds[0].giaTri)},${bieuThuc})`;
}

/**
 * CÙNG ĐƯỜNG, DỰNG THÀNH CÂY NHỊ PHÂN `if(lt(t,giữa),<nửa trái>,<nửa phải>)` — chỉ cho đường có đoạn
 * bezier đã trải (HM-FC-09).
 *
 * VÌ SAO KHÔNG DÙNG BẬC THANG: bộ parse biểu thức của ffmpeg (`libavutil/eval.c`) chặn độ lồng ở 100
 * tầng, và bậc thang lồng MỖI khúc một tầng. Đo 24/09 trên sidecar 8.1.2 (`overlay=x='(W*(…)/100-w/2)'`):
 * 92 khúc thẳng parse được, 93 thì chết «Missing ')' or too many args»; `ease` 89. Mười hai khúc mỗi
 * đoạn bezier ⇒ quá bảy đoạn là render chết. Cây lồng log₂(số khúc) tầng: 20 mốc bezier = 228 khúc
 * = 9 tầng. Ffmpeg đánh giá `if` lười (chỉ nhánh được chọn), nên mỗi khung còn so ~8 lần thay vì
 * trung bình nửa bậc thang.
 *
 * GIÁ TRỊ Y NHƯ BẬC THANG: cùng các phép so `lt(t,b)` trên cùng mép (đã làm tròn), cùng từng mảnh.
 * Một khác biệt cố ý: độ dài khúc lấy từ HAI MÉP ĐÃ LÀM TRÒN chứ không từ hiệu chưa làm tròn — mẫu
 * bezier dày ở chỗ dốc có khúc < 0,05 ms, mà `sotc` của hiệu ấy là «0» ⇒ `(t−a)/0` = NaN đúng ở
 * khung rơi vào khe 0,1 ms giữa hai mép. Tính trên mép đã tròn thì khúc có bề rộng 0 không bao giờ
 * được chọn, và hai khúc kề nhau gặp nhau đúng ở mép (liền, không bậc).
 */
function bieuThucCay(ds: readonly DiemMoc[]): string {
  const mep = ds.map((d) => sotc(d.tSec));
  // Mảnh k đúng khi mep[k−1] ≤ t < mep[k]: mảnh 0 là «trước mốc đầu», mảnh cuối là «từ mốc cuối».
  const manh: string[] = [sotc(ds[0].giaTri)];
  for (let i = 0; i < ds.length - 1; i += 1) {
    const a = ds[i];
    const b = ds[i + 1];
    const nhip = Number(mep[i + 1]) - Number(mep[i]);
    if (!(nhip > 0) || a.kieu === 'hold') {
      manh.push(sotc(a.giaTri));
      continue;
    }
    const u = `((t-${mep[i]})/${sotc(nhip)})`;
    const heSoBt = a.kieu === 'ease' ? `(${u}*${u}*(3-2*${u}))` : u;
    manh.push(`(${sotc(a.giaTri)}+${sotc(b.giaTri - a.giaTri)}*${heSoBt})`);
  }
  manh.push(sotc(ds[ds.length - 1].giaTri));
  const cay = (tu: number, den: number): string => {
    if (tu === den) return manh[tu];
    const giua = (tu + den) >> 1;
    return `if(lt(t,${mep[giua]}),${cay(tu, giua)},${cay(giua + 1, den)})`;
  };
  return cay(0, manh.length - 1);
}

/**
 * CÙNG ĐƯỜNG, LUÔN DỰNG CÂY — cho đường DÀI do máy sinh (quỹ đạo bản dọc bám mặt, HM-AI-22): bậc thang
 * chết ở ~92 khúc (giới hạn lồng 100 của `eval.c`, xem trên), quỹ đạo một clip dài có thể hơn thế. Giá trị
 * y như `bieuThucDuongCong` (cùng `giaTriTai` phía khung xem); đường người dựng giữ bậc thang cũ.
 */
export function bieuThucDuongCongCay(diem: readonly DiemMoc[] | null | undefined, macDinh = 0): string {
  const ds = moRongBezier(chuanHoa(diem));
  if (ds.length === 0) return sotc(macDinh);
  if (ds.length === 1) return sotc(ds[0].giaTri);
  return bieuThucCay(ds);
}

/** Số cho biểu thức: thập phân trần, không mũ, không số 0 thừa — cùng luật `num()` của argv. */
function sotc(x: number): string {
  if (!Number.isFinite(x)) return '0';
  return String(Number(x.toFixed(4)));
}

/**
 * GIÁ TRỊ CỦA MỘT KÊNH tại giây `tSec` (tính từ đầu món), hoặc `macDinh` khi kênh vắng/phẳng.
 *
 * Đây là cửa DUY NHẤT mà khung xem trước được phép đi qua để hỏi «vẽ ở đâu, mờ bao nhiêu, nghiêng
 * mấy độ». Đường xuất đi qua `bieuThucDuongCong` — một hàm khác, cùng một phép nội suy — và gate
 * `check:cut:duongcong` đem HAI đường ấy so với nhau bằng ffmpeg thật tại nhiều giây. Nếu ai đó
 * sửa một trong hai mà quên cái kia, phép so ấy đỏ; không có phép so ấy thì màn hình và file ra
 * trôi khỏi nhau mà không một exit code nào khác 0.
 */
export function giaTriKenh(
  dc: DuongCong | null | undefined,
  kenh: KenhDuongCong,
  tSec: number,
  macDinh: number,
): number {
  /* ═══ HỎI `coMoc`, KHÔNG HỎI `laPhang` — sửa 11/09 tối sau lượt soi ═══════════════════════
     Bản đầu hỏi `laPhang` và trả `macDinh` (trường tĩnh) cho một đường HẰNG. Sai, và sai theo
     một kiểu tốn kém: từ lúc kênh có mốc, núm KHÔNG bao giờ ghi vào trường tĩnh nữa (xem
     `ghiKenh` của OverlayInspector), nên trường tĩnh đóng băng ở giá trị của lần đặt mốc đầu.
     Một đường hai mốc cùng bằng 90 vì thế cho ra 50 — giá trị tĩnh cũ — trên CẢ màn hình lẫn
     file ra, trong khi ô số trong bảng vẫn đọc 90.
     LUẬT ĐÚNG, một câu: KÊNH ĐÃ CÓ MỐC THÌ ĐƯỜNG CONG LÀ SỰ THẬT DUY NHẤT; trường tĩnh chết.
     `laPhang` từ nay chỉ còn trả lời MỘT câu hẹp hơn: «có cần một BIỂU THỨC không, hay một
     hằng số là đủ» — xem `hangCuaKenh` trong ffmpegArgs.ts. */
  const diem = dc?.[kenh];
  if (!coMoc(diem)) return macDinh;
  return giaTriTai(chuanHoa(diem), tSec, macDinh);
}

/**
 * KÊNH NÀY ĐÃ Ở CHẾ ĐỘ MỐC CHƯA — câu hỏi của GIAO DIỆN, khác câu hỏi của đường xuất.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * «CÓ MỐC» KHÔNG PHẢI «CÓ CONG», VÀ NHẦM HAI CÁI LÀ MỘT LỖI CÓ THẬT
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Bấm «đặt mốc» lần đầu sinh ra HAI mốc CÙNG GIÁ TRỊ (mốc neo + mốc tại đầu phát) — đúng ý người
 * dựng: «ghim giá trị này lại, tí nữa tôi đổi». Theo `laPhang` thì đó là một đường PHẲNG, và
 * `laPhang` nói đúng: hai mốc bằng nhau KHÔNG dựng mắt lọc nào, nên clip vẫn `-c copy` được và
 * con dấu không nhúc nhích. Đường xuất phải hỏi đúng câu ấy.
 *
 * Nhưng nếu GIAO DIỆN cũng hỏi `laPhang` thì cái núm X vừa bấm mốc xong lại ghi vào trường TĨNH,
 * và cái mốc người ta vừa đặt thành vô nghĩa — bấm một nút rồi nút thứ hai không biết nút thứ
 * nhất đã bấm. Nên giao diện hỏi câu này: «kênh này đã có mốc chưa».
 */
export function coMoc(diem: readonly DiemMoc[] | null | undefined): boolean {
  return Array.isArray(diem) && diem.length >= 2;
}

/**
 * DỜI GỐC CỦA MỘT ĐƯỜNG CONG khi mép TRÁI của món bị kéo (FC-2, sửa 11/09 tối).
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO PHẢI CÓ HÀM NÀY — một lỗi đo được bằng số
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Mốc tính TỪ ĐẦU MÓN (xem đầu file). Kéo mép trái là DỜI cái đầu ấy — nên mọi mốc phải lùi
 * đúng bấy nhiêu, không thì cả đường cong TRÔI trên thước.
 *
 * Đo thật: lớp phủ đặt ở giây 10, dài 8 s, mốc x đi 0 → 100. Tại giây 14 trên thước, x = 50.
 * Kéo mép trái sang phải 2 giây — một thao tác KHÔNG đụng gì tới giây 14 — thì cùng chỗ ấy
 * thành x = 25. Không lỗi, không cảnh báo; chỉ là mọi thứ đã đặt xong bỗng sai chỗ.
 *
 * `dich > 0` (tỉa vào trong): dùng `chiaKhiCat` để hai đầu được ĐÓNG bằng mốc biên mang giá trị
 * nội suy — cùng phép mà lát theo clip dùng, không đẻ bản chép thứ hai.
 * `dich < 0` (kéo ra ngoài, món dài thêm): chỉ dời mốc; phần đầu mới tự giữ giá trị mốc đầu,
 * vì `giaTriTai` đã «giữ» ở hai đầu chứ không ngoại suy.
 */
export function doiGocMoc(diem: readonly DiemMoc[] | null | undefined, dich: number, daiMoi: number): DiemMoc[] {
  const ds = chuanHoa(diem);
  if (ds.length === 0 || Math.abs(dich) < SAN_GIAY) return ds;
  /* CHỈ DỜI, KHÔNG CẮT — sửa 12/09, và đây là cả bản vá.
     Bản đầu gọi `chiaKhiCat` cho nhánh `dich > 0`. `chiaKhiCat` là một phép HUỶ HOẠI: mốc rơi
     ngoài lát bị vứt, thay bằng hai mốc biên nội suy. Nhưng kéo mép trái là một cử chỉ LIÊN TỤC
     — mỗi pixel chuột là một `updateOverlay` và một lượt cắt nữa — nên đổi ý giữa chừng là mất
     hẳn. Đo được qua cửa store thật:
        trước            [{0,0},{2,20},{4,40},{10,100}]
        kéo mép trái +5s [{0,50},{5,100}]          ← hai mốc giữa đã chết
        kéo trả về chỗ cũ[{5,50},{10,100}]         ← và hai mốc còn lại nằm SAI GIÂY
     Kết quả người dùng thấy: năm giây đầu lớp phủ ĐỨNG IM ở 50 % thay vì bay từ 0, không lỗi,
     không cảnh báo, và ⌘Z không cứu được nếu đã nhả chuột giữa chừng.
     Một phép TRỪ dùng cho cả hai chiều là đủ, vì `chuanHoa` nay cho giây âm sống. Phép CẮT thật
     sự chỉ còn ĐÚNG MỘT chỗ dùng đúng: `congChoCuaSo` bên đường xuất, nơi lát là tạm thời và
     không bao giờ ghi ngược vào store.
     `daiMoi` giữ trong chữ ký vì người gọi đang truyền nó và vì nó là tài liệu của ý định; hàm
     không cần tới nó nữa. */
  void daiMoi;
  return chuanHoa(ds.map((d) => ({ ...d, tSec: d.tSec - dich })));
}

/** Dời gốc MỌI kênh của một đường cong. Trả `undefined` khi không còn kênh nào. */
export function doiGocDuongCong(dc: DuongCong | null | undefined, dich: number, daiMoi: number): DuongCong | undefined {
  if (!dc) return undefined;
  const ra: DuongCong = {};
  let co = false;
  for (const kenh of Object.keys(dc) as KenhDuongCong[]) {
    const moc = doiGocMoc(dc[kenh], dich, daiMoi);
    if (!coMoc(moc)) continue;
    ra[kenh] = moc;
    co = true;
  }
  return co ? ra : undefined;
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   BEZIER (HM-FC-09) — năm hàm cho người gọi ngoài: trải khúc, cực trị, chèn mốc, đoạn tại giây,
   đổi kiểu đoạn. Hình học một đoạn ở `bezierMoc.ts`; ở đây chỉ là «đoạn nào, của mảng nào».
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * TRẢI MỌI ĐOẠN BEZIER thành các mốc `linear` qua đúng mười ba điểm mẫu — cùng bảng mà `giaTriTai`
 * nội suy, nên đường trải và đường gốc là MỘT đường (trừ làm tròn 4 chữ số khi ghi biểu thức).
 * Không có bezier ⇒ trả CHÍNH mảng vào (không cấp phát, chuỗi biểu thức trùng từng byte với trước).
 * `ds` phải đã chuẩn hoá. Kết quả KHÔNG đi qua `chuanHoa` lần nữa: các mốc trải có thể cách nhau
 * dưới 1 ms (mẫu dày ở chỗ dốc) và phép gộp trùng giây sẽ nuốt chúng.
 */
export function moRongBezier(ds: readonly DiemMoc[]): readonly DiemMoc[] {
  if (!ds.some((d, i) => d.kieu === 'bezier' && d.bz && i < ds.length - 1)) return ds;
  const ra: DiemMoc[] = [];
  for (let i = 0; i < ds.length; i += 1) {
    const a = ds[i];
    const b = ds[i + 1];
    if (!b || a.kieu !== 'bezier' || !a.bz) {
      ra.push(a);
      continue;
    }
    const { u, y } = bangMau(a.bz);
    const nhip = b.tSec - a.tSec;
    const bien = b.giaTri - a.giaTri;
    for (let k = 0; k < SO_KHUC_BEZIER; k += 1) {
      ra.push({ tSec: a.tSec + nhip * u[k], giaTri: a.giaTri + bien * y[k] });
    }
  }
  return ra;
}

/**
 * GIÁ TRỊ NHỎ NHẤT / LỚN NHẤT mà đường đi qua — ở mốc, và ở các điểm mẫu của đoạn bezier (đường gấp
 * khúc chỉ đạt cực trị ở đỉnh). Đường không bezier ⇒ đúng min/max của mốc như mọi phép «đỉnh» cũ.
 *
 * VÌ SAO CẦN: «nảy» đi QUÁ mốc đích rồi mới về. Hộp `pad` cỡ động dựng theo đỉnh mà chỉ nhìn mốc là
 * hộp nhỏ hơn nội dung ở chỗ vượt — «Padded dimensions cannot be smaller than input», render chết;
 * tấm PNG chữ vẽ ở đỉnh-theo-mốc thì chỗ vượt phải PHÓNG bitmap (mờ). Mọi phép «đỉnh của kênh» đi
 * qua hàm này.
 */
export function cucTriDuongCong(ds: readonly DiemMoc[]): { thap: number; cao: number } {
  let thap = Number.POSITIVE_INFINITY;
  let cao = Number.NEGATIVE_INFINITY;
  for (let i = 0; i < ds.length; i += 1) {
    const a = ds[i];
    if (a.giaTri < thap) thap = a.giaTri;
    if (a.giaTri > cao) cao = a.giaTri;
    const b = ds[i + 1];
    if (!b || a.kieu !== 'bezier' || !a.bz) continue;
    const bien = b.giaTri - a.giaTri;
    const { thap: y0, cao: y1 } = cucTriBezier(a.bz);
    for (const y of [y0, y1]) {
      const v = a.giaTri + bien * y;
      if (v < thap) thap = v;
      if (v > cao) cao = v;
    }
  }
  return { thap, cao };
}

/** Đường có đoạn bezier nào đi RA NGOÀI khoảng [min mốc, max mốc] không — cửa của các phép kẹp mới. */
export function coVuotMoc(ds: readonly DiemMoc[]): boolean {
  if (!ds.some((d) => d.kieu === 'bezier')) return false;
  let thap = Number.POSITIVE_INFINITY;
  let cao = Number.NEGATIVE_INFINITY;
  for (const d of ds) {
    thap = Math.min(thap, d.giaTri);
    cao = Math.max(cao, d.giaTri);
  }
  const ct = cucTriDuongCong(ds);
  return ct.thap < thap - 1e-9 || ct.cao > cao + 1e-9;
}

/**
 * CHỈ SỐ ĐOẠN chứa giây `tSec`: đoạn [ds[i], ds[i+1]] với ds[i].tSec ≤ t < ds[i+1].tSec (đầu phát
 * đứng ĐÚNG một mốc ⇒ đoạn đi RA từ mốc ấy — kiểu nối thuộc về mốc đầu đoạn). −1 khi t ở ngoài mọi
 * đoạn (trước mốc đầu, từ mốc cuối trở đi) hay đường chưa đủ hai mốc. Sai số `SAN_GIAY` như mọi chỗ.
 */
export function doanTai(ds: readonly DiemMoc[], tSec: number): number {
  for (let i = ds.length - 2; i >= 0; i -= 1) {
    if (ds[i].tSec <= tSec + SAN_GIAY) return tSec < ds[i + 1].tSec - SAN_GIAY ? i : -1;
  }
  return -1;
}

/** Kiểu nối muốn ghi: `undefined` = `linear`; `bezier` phải kèm `bz`. */
export type KieuNoiChon = { kieu?: Exclude<KieuNoiMoc, 'linear'>; bz?: Bz };

/**
 * ĐỔI KIỂU của đoạn chứa giây `tSec` (xem `doanTai`) — trả mảng mới đã chuẩn hoá, hoặc `null` khi
 * không có đoạn nào ở đó hay kiểu không đổi (người gọi khỏi ghi lịch sử một bước rỗng).
 */
export function doiKieuDoan(diem: readonly DiemMoc[] | null | undefined, tSec: number, chon: KieuNoiChon): DiemMoc[] | null {
  const ds = chuanHoa(diem);
  const i = doanTai(ds, tSec);
  if (i < 0) return null;
  const { kieu: _k, bz: _b, ...goc } = ds[i];
  const moi: DiemMoc = chon.kieu === 'bezier' ? { ...goc, kieu: 'bezier', bz: chon.bz } : chon.kieu ? { ...goc, kieu: chon.kieu } : goc;
  const ra = chuanHoa(ds.map((d, j) => (j === i ? moi : d)));
  return JSON.stringify(ra[i]) === JSON.stringify(ds[i]) ? null : ra;
}

/**
 * CHÈN / ĐẶT LẠI MỘT MỐC tại giây `tSec` — phép mà nút mốc, núm ở chế độ mốc và tay nắm cỡ cùng đi.
 *
 * Hai việc mà «thêm mốc rồi `chuanHoa`» (cách cũ) không làm, cả hai chỉ chạm đường có `kieu`:
 *   · ĐẶT LẠI một mốc đang có (cùng giây): mốc mới THỪA KẾ kiểu nối của mốc cũ. Cách cũ để mốc mới
 *     không có `kieu` thắng ⇒ kéo núm ở một mốc «vào-ra» là âm thầm biến đoạn ấy thành đi đều.
 *   · CHÈN giữa một đoạn BEZIER: chẻ bằng de Casteljau (`chiaBezier`) — nửa trái giữ dáng trên mốc
 *     đầu đoạn, mốc mới mang nửa phải. Đặt mốc đúng giá trị đang vẽ thì đường thật không đổi hình.
 * `sanThay` > 0 (panel biến đổi clip: 1/60 s) ⇒ bỏ mọi mốc cách `tSec` ≤ `sanThay` trước khi chèn —
 * đúng phép lọc cũ của chỗ gọi ấy. Mặc định 0 ⇒ để `chuanHoa` gộp trùng giây như cũ.
 * Đường không `kieu` nào ⇒ ra ĐÚNG mảng mà cách cũ ra (IDENTITY; gate `check:cut:bezier`).
 */
export function chenMoc(
  diem: readonly DiemMoc[] | null | undefined,
  tSec: number,
  giaTri: number,
  sanThay = 0,
): DiemMoc[] {
  const tho = Array.isArray(diem) ? diem : [];
  const giu = sanThay > 0 ? tho.filter((p) => Math.abs(p.tSec - tSec) > sanThay) : tho;
  const moi: DiemMoc = { tSec, giaTri };
  if (!tho.some((d) => d?.kieu)) return chuanHoa([...giu, moi]);

  const ds = chuanHoa(tho);
  const t = tron(tSec);
  // ① đặt lại: mốc cũ gần nhất trong cửa gộp của `chuanHoa` (hay trong `sanThay`).
  const cua = Math.max(sanThay, SAN_GIAY);
  let cu = -1;
  ds.forEach((d, i) => {
    if (Math.abs(d.tSec - t) < cua + 1e-9 && (cu < 0 || Math.abs(d.tSec - t) < Math.abs(ds[cu].tSec - t))) cu = i;
  });
  if (cu >= 0) {
    const { tSec: _t, giaTri: _g, ...kieu } = ds[cu];
    return chuanHoa([...(sanThay > 0 ? chuanHoa(giu) : ds), { ...moi, ...kieu }]);
  }
  // ② chèn giữa một đoạn bezier: chẻ.
  const i = doanTai(ds, t);
  const a = ds[i];
  const b = ds[i + 1];
  if (i >= 0 && a.kieu === 'bezier' && a.bz && b.tSec > a.tSec) {
    const hai = chiaBezier(a.bz, (t - a.tSec) / (b.tSec - a.tSec));
    const [trai, phai] = hai ?? [a.bz, a.bz];
    return chuanHoa([...ds.map((d, j) => (j === i ? { ...d, bz: trai } : d)), { ...moi, kieu: 'bezier', bz: phai }]);
  }
  return chuanHoa([...giu, moi]);
}

