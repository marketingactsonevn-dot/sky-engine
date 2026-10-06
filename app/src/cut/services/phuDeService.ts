/**
 * PHỤ ĐỀ TỰ ĐỘNG — đọc `.srt` do whisper-cli đẻ ra, sửa tay, rồi sinh `.ass` để ffmpeg đốt lên
 * hình. Hàm THUẦN, không I/O, không đụng Tauri: đó là thứ làm hai gate `check:cut:phude:doc` và
 * `check:cut:phude:nung` chạy được bằng `tsx` mà không cần mở app.
 *
 * ═══ HAI ĐỊNH DẠNG, MỖI CÁI MỘT VIỆC ═══
 *   · `.srt` là định dạng LÀM VIỆC — whisper xuất thẳng, người đọc được, LƯU vào file dự án. App
 *     hỏng thì Đại ca vẫn còn một file mở được bằng bất cứ thứ gì.
 *   · `.ass` là định dạng NUNG — app SINH ra ngay trước render, KHÔNG lưu, KHÔNG cho sửa tay. Nó
 *     phải là ASS chứ không phải SRT vì ba lẽ: SRT không mang kiểu chữ; ASS có `PlayResX/PlayResY`
 *     (xem khối `sinhAss` — đây là lẽ nặng nhất, và là thứ cứu video DỌC); ASS đặt được viền và
 *     bóng riêng biệt, đúng cặp `strokeWidth`/`strokeColor` + `shadow` mà `OverlayItem` đã có.
 *
 * ═══ SỐ ĐO THẬT 31/08 (máy này, PhoWhisper-medium f16, Metal) ═══
 * Băng thử: một đoạn tiếng Việt 14,1 giây có bốn tên riêng. whisper-cli chạy hết 1,355 s tổng
 * ⇒ **10,4× thời gian thực** ⇒ băng lễ 40 phút ≈ **3 phút 50 giây**. (Plan ghi 3–6 phút, suy từ
 * máy người khác; con số vừa đo nằm gọn trong khoảng ấy.)
 *
 * Và HAI điều đo được mà không tài liệu nào nói trước — cả hai đổi thiết kế của panel sửa tay:
 *   1. **PhoWhisper trả chữ THƯỜNG HẾT, không dấu câu, không viết hoa tên riêng.** Băng thử ra
 *      «nguyễn thị hồng ánh», «trần minh khoa», «phê lô» (đúng ra: Phêrô). Nghĩa là ô «Thay tất
 *      cả» KHÔNG chỉ để chữa lỗi nghe — nó là đường DUY NHẤT để viết hoa tên riêng cả băng, và
 *      nó phải tìm KHÔNG phân biệt hoa/thường mặc định, nếu không Đại ca gõ «Nguyễn» sẽ không
 *      khớp «nguyễn» nào cả.
 *   2. **Cue dài 0 giây có THẬT, không phải chuyện kể lại.** Cue #4 của băng thử là
 *      `00:00:14,140 --> 00:00:14,140`. Bộ lọc dưới đây là thứ bắt buộc, không phải đề phòng.
 */

/** Một dòng thoại. Giây, gốc là đầu clip (KHÔNG phải đầu timeline) — phụ đề đi liền tiếng của clip. */
export interface CuePhuDe {
  batDau: number;
  ketThuc: number;
  chu: string;
  /**
   * HM-FC-18 — MỐC TỪNG TỪ máy NGHE được (cùng giờ cue), chỉ có khi lượt nghe bật «Mốc từng từ» (`-dtw`).
   * Là thứ máy nghe, KHÔNG phải thứ đang hiện: sửa chữ cue thì `mocTuCue` (core/phuDeTheoTu.ts) khớp lại
   * từ nghe ↔ từ hiện. Vắng ⇒ chữ chạy đều theo ký tự. Chỉ cắn (vào `.ass` và con dấu) khi
   * `KieuPhuDe.theoTu` khác 'dong'.
   */
  tu?: TuPhuDe[];
}

/** Một từ nghe được: mốc ĐẦU từ (giây, giờ cue) + chữ máy nghe ra. Hết từ = mốc từ kế (xem `mocTuCue`). */
export interface TuPhuDe {
  batDau: number;
  chu: string;
}

/* Catalog font là DỮ LIỆU thuần (chỉ `isFontAvailable` mới chạm `document`, và có bọc try) —
   nhập vào đây không phá luật «không I/O, không Tauri» của file này. */
import { fontPhuDeTheoId } from '../../lib/fontCatalog';
import { HIEN_DAN_GIAY, mocTuCue } from '../core/phuDeTheoTu';
import type { VungLoiNguon } from '../core/vungLoi';

/**
 * Một cặp «tìm → thay» trong SỔ TÊN RIÊNG của dự án.
 *
 * VÌ SAO NÓ LƯU VÀO DỰ ÁN chứ không phải một lần gõ rồi thôi: cô dâu, chú rể, cha xứ, tên nhà thờ
 * lặp lại ở MỌI clip của cùng một băng, và lặp lại lần nữa khi quay ở cùng nhà thờ tháng sau. Còn
 * một công dụng thứ hai, rẻ mà mạnh: đẩy vế `thay` vào `--prompt` của whisper-cli để nó đoán đúng
 * NGAY TỪ ĐẦU, đỡ phải sửa.
 */
export interface TenRieng {
  tim: string;
  thay: string;
}

/** Kiểu chữ phụ đề — mượn NGUYÊN từ vựng của `OverlayItem` (types.ts), không đặt tên mới. */
export interface KieuPhuDe {
  /** px trên khung chuẩn CAO 720 — CÙNG đơn vị với `OverlayItem.fontSize`. Vắng = 34. */
  fontSize?: number;
  /** `#rrggbb`. Vắng = trắng. */
  color?: string;
  /** Bề dày viền, cùng đơn vị fontSize. Vắng = 2 (phụ đề trên nền sáng phải có viền mới đọc được). */
  strokeWidth?: number;
  /** `#rrggbb`. Vắng = đen. */
  strokeColor?: string;
  /** Bóng đổ — công tắc, y như `OverlayItem.shadow`. */
  shadow?: boolean;
  /** Canh lề. Vắng = 'center'. */
  align?: 'left' | 'center' | 'right';
  /** Họ chữ hệ thống. Vắng = sans. */
  fontFamily?: 'sans' | 'serif' | 'script';

  /* ═══ MỞ RỘNG 04/09 — TẤT CẢ tuỳ chọn; vắng = như cũ, và con dấu cũ KHÔNG đổi ═══
     Mỗi trường dưới đây có một ô trên dòng `Style:` của ASS; không trường nào «hứa suông». */
  /** Font từ `FONT_PHU_DE_VIET` (fontCatalog) — ƯU TIÊN hơn `fontFamily` khi cùng có mặt. */
  fontId?: string;
  /** ASS `Bold -1/0`. Vắng = không đậm (libass Bold 0 + preview weight 400 — xem `captionFontCss`). */
  bold?: boolean;
  /** ASS `Italic -1/0`. */
  italic?: boolean;
  /** Độ đục chữ 0..1 → byte alpha của `PrimaryColour`. Vắng = 1 (đặc). */
  opacity?: number;
  /** Vị trí khối chữ: ASS `Alignment = canLe + {duoi:0, giua:3, tren:6}`. Vắng = 'duoi'. */
  viTri?: 'duoi' | 'giua' | 'tren';
  /** `MarginV` — px@720, khoảng cách tới mép trên/dưới tuỳ `viTri`. Vắng = `LE_DOC_ASS` (36). */
  leDoc?: number;
  /** `MarginL`/`MarginR` — px@720. Vắng = `LE_NGANG_ASS` (40). */
  leNgang?: number;
  /** Hộp nền: ASS `BorderStyle 3` (hộp = `BackColour`, đệm = `Outline`). Vắng = không hộp. */
  box?: boolean;
  /** `#rrggbb` của hộp nền. Vắng = đen. */
  boxColor?: string;
  /** Độ đục hộp nền 0..1. Vắng = 0,5. */
  boxOpacity?: number;
  /** Độ sâu bóng (ô `Shadow`, px@720) — chỉ cắn khi `shadow` bật. Vắng = 2. */
  shadowDepth?: number;
  /**
   * HM-FC-18 — chữ hiện THEO LỜI: 'dong' cả dòng (như cũ) · 'karaoke' tô màu dần từng từ (`\kf`) ·
   * 'hienDan' từng từ hiện ra (`\t` alpha). Vắng = 'dong' ⇒ `.ass` và con dấu trùng từng byte bản cũ.
   */
  theoTu?: 'dong' | 'karaoke' | 'hienDan';
  /** Màu chữ ĐÃ NÓI của karaoke (`PrimaryColour`; chưa nói = `color` qua `SecondaryColour`). Vắng = vàng ấm. */
  mauTo?: string;
}

/**
 * Kiểu chữ HIỆU DỤNG — mọi trường đã điền, trừ `fontId` (vắng nghĩa là «dùng `fontFamily`»).
 * Đây là thứ DUY NHẤT `sinhAss`, preview và `digestPhuDe` đọc; ba người đọc, một hàm điền.
 */
export type KieuPhuDeHieuDung = Required<Omit<KieuPhuDe, 'fontId'>> & { fontId?: string };

/** Băng phụ đề của MỘT clip — trường mới trên `VideoSegment`, KHÔNG phải add-in nổi trên timeline. */
export interface BangPhuDe {
  cues: CuePhuDe[];
  kieu?: KieuPhuDe;
  tenRieng?: TenRieng[];
  /** Ngôn ngữ đã nghe (`vi`, `en`…). Chỉ để hiện lại cho người dùng, không vào con dấu. */
  ngonNgu?: string;
  /**
   * W02 — vùng lời mà lượt VAD-riêng của lần nghe gần nhất đã đo, GIỜ NGUỒN (`core/vungLoi.ts`). Gợi ý cắt
   * đọc lại nó (`store/goiYCat.ts::loiTheoDuong`) thay vì chạy thêm model. KHÔNG vào con dấu (`digestPhuDe`
   * không đọc — đổi nó không đổi một byte file ra). Vắng = lượt nghe không có VAD, hoặc dự án trước W02.
   */
  vungLoi?: VungLoiNguon;
}

/**
 * SÀN THỜI LƯỢNG MỘT CUE — 0,05 giây.
 *
 * Dưới sàn này thì cue là RÁC do `-ml` + `-sow` + `-osrt` của whisper đẻ ra: libass sẽ vẽ nó
 * nhấp nháy đúng một khung rồi biến mất, trên băng ĐÃ GIAO KHÁCH. Đo thật 31/08: băng thử 14 giây
 * đẻ ngay một cue `14,140 --> 14,140` (đúng 0 giây).
 *
 * Vì sao 0,05 chứ không phải 0: một cue 0,02 giây cũng vô nghĩa với mắt người (dưới một khung ở
 * 25 fps) nhưng KHÔNG bị bắt bởi phép so `> 0`. Sàn phải là một khoảng, không phải một điểm.
 */
export const SAN_THOI_LUONG_CUE = 0.05;

/** Bỏ BOM UTF-8 nếu có. Xem `docSrt` để biết vì sao đây là một hàm riêng chứ không một dòng inline. */
export function catBom(raw: string): string {
  return raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw;
}

function docMoc(s: string): number | null {
  // SRT: `00:01:02,345`. Chấp cả dấu chấm — vài công cụ ghi `.` thay `,` và libass đọc được cả hai.
  const m = /^(\d+):(\d{2}):(\d{2})[,.](\d{1,3})$/.exec(s.trim());
  if (!m) return null;
  return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) + Number(m[4].padEnd(3, '0')) / 1000;
}

/**
 * ĐỌC `.srt` → danh sách cue ĐÃ LỌC RÁC.
 *
 * Ba việc, theo đúng thứ tự này:
 *   1. **Cắt BOM.** whisper ghi UTF-8 KHÔNG BOM. Nhưng nếu Đại ca mở file bằng một app ngoài rồi
 *      lưu lại, app ấy có thể thêm BOM — và khi ấy `﻿1` không còn khớp số thứ tự cue nào,
 *      nên **cả cue đầu tiên biến mất**. Mất một dòng thoại mà không một thông báo nào: đúng loại
 *      lỗi im lặng mà gate phải canh.
 *   2. **Tách khối theo dòng trống**, đọc mốc, gộp mọi dòng chữ còn lại bằng `\n`.
 *   3. **Lọc rác**: bỏ cue rỗng sau khi trim, và bỏ cue ngắn hơn `SAN_THOI_LUONG_CUE`.
 *
 * KHÔNG ném lỗi khi gặp khối hỏng — bỏ qua khối ấy và đi tiếp. Một file phụ đề 400 cue mà một
 * khối lỗi làm mất trắng 399 cue kia là đánh đổi tồi; người dùng thấy thiếu một dòng thì sửa tay
 * được, thấy bảng trống thì không.
 */
export function docSrt(raw: string): CuePhuDe[] {
  const text = catBom(raw).replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const cues: CuePhuDe[] = [];
  for (const khoi of text.split(/\n{2,}/)) {
    const dong = khoi.split('\n').filter((d, i) => !(i === 0 && /^\d+$/.test(d.trim())));
    if (dong.length < 2) continue;
    const moc = /^(.+?)\s*-->\s*(.+?)$/.exec(dong[0].trim());
    if (!moc) continue;
    const batDau = docMoc(moc[1]);
    const ketThuc = docMoc(moc[2]);
    if (batDau === null || ketThuc === null) continue;
    const chu = dong.slice(1).join('\n').trim();
    if (!chu) continue; // rác loại 1 — cue RỖNG. Cái này thì vẫn bị vứt.
    cues.push({ batDau, ketThuc, chu });
  }
  return vaMocSap(cues);
}

/**
 * CHỮA MỐC SẬP — cue CÓ CHỮ mà dài 0 giây thì KÉO ĐUÔI, không vứt.
 *
 * ⚠️ ĐÂY LÀ CHỖ SỬA MỘT LỖI MẤT CHỮ IM LẶNG (mũi F16, 31/08). Bản cũ viết
 * `if (ketThuc - batDau < SAN_THOI_LUONG_CUE) continue;` — nghĩa là một cue có ĐỦ CHỮ nhưng mốc
 * sập thì biến mất khỏi bảng, khỏi `.ass`, khỏi băng giao khách, **không một dòng thông báo nào**.
 *
 * Số đo trên chính file `do-that-31-08.srt` (băng thử 31/08):
 * whisper đẻ **5** khối → `docSrt` cũ giữ **4**. Câu bị nuốt là
 * «bình chủ sự thánh lễ hôn phối xin chúa chúc» — một câu THẬT, mất trắng. Bản trước đọc cue
 * `14,140 --> 14,140` ấy là «cue rác 0 giây» và bịt bằng cái sàn; đo lại thì nó KHÔNG rác, nó là
 * một câu có mốc hỏng. Sàn ấy bịt nhầm chỗ.
 *
 * Và đây chính là cơ chế của câu Đại ca báo «clip 3 khúc có voice mà chỉ ra được 1 khúc»: mỗi mốc
 * sập ăn mất một khúc. Đo thật trên clip ba khúc tiếng Việt (băng thử 11,4 s của mục «ĐỔI MODEL» dưới):
 * 3 khối → 2 dòng với model cũ.
 *
 * Luật chữa, theo đúng thứ tự:
 *   1. Kéo đuôi tới mốc BẮT ĐẦU của cue kế — đó là quãng cue này thật sự chiếm, whisper chỉ đánh
 *      sập cái ranh giới chứ không đánh sập nội dung.
 *   2. Không có cue kế (hoặc cue kế cũng cùng mốc — cả cụm sập) thì cho nó đúng
 *      `SAN_THOI_LUONG_CUE`. Một cue 0,05 giây là chớp mắt trên băng, NHƯNG nó còn TỒN TẠI trong
 *      bảng sửa tay để Đại ca đọc thấy và chữa. Còn chữ để chữa thì hơn mất chữ không biết đường mò.
 *
 * Đường chữa này là LƯỚI AN TOÀN, không phải đường chính: với model
 * `large-v3-turbo` (xem `MODEL_NGHE`) mốc ra đúng và không cue nào phải chữa — đo thật 3/3 dòng,
 * MẤT 0. Nó ở đây để canh ngày một model khác lại trả mốc hỏng.
 */
function vaMocSap(cues: CuePhuDe[]): CuePhuDe[] {
  return cues.map((c, i) => {
    if (c.ketThuc - c.batDau >= SAN_THOI_LUONG_CUE) return c;
    /* `?? Infinity` cho cue CUỐI là một cái bẫy đã sập một lần lúc viết dòng này: `Infinity` lọt
       qua phép so rồi thành đuôi cue, và một cue `--> Infinity` biến thành `NaN:NaN` trong file
       `.ass`. Cue cuối KHÔNG có mốc nào để mượn, nên nó phải rơi thẳng xuống sàn. */
    const keTiep = cues[i + 1]?.batDau;
    const muonDuoc = keTiep !== undefined && keTiep - c.batDau >= SAN_THOI_LUONG_CUE;
    return { ...c, ketThuc: muonDuoc ? keTiep : c.batDau + SAN_THOI_LUONG_CUE };
  });
}

function mocSrt(giay: number): string {
  const t = Math.max(0, giay);
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = Math.floor(t % 60);
  const ms = Math.round((t - Math.floor(t)) * 1000);
  const p = (n: number, w = 2) => String(n).padStart(w, '0');
  return `${p(h)}:${p(m)}:${p(s)},${p(ms, 3)}`;
}

/** GHI `.srt` — định dạng LÀM VIỆC, thứ được lưu vào dự án và giao được cho người khác. */
export function vietSrt(cues: CuePhuDe[]): string {
  return cues
    .map((c, i) => `${i + 1}\n${mocSrt(c.batDau)} --> ${mocSrt(c.ketThuc)}\n${c.chu}\n`)
    .join('\n');
}

function thoatRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * THAY TẤT CẢ — thứ Đại ca thật sự cần, không phải bảng cue.
 *
 * Sửa 400 cue bằng tay là không làm nổi; sửa «nguyên → Nguyễn» một lần là làm được. Hai quyết
 * định ở đây đều đến từ SỐ ĐO 31/08, không từ phỏng đoán:
 *
 *   · **Mặc định KHÔNG phân biệt hoa/thường** (`phanBietHoaThuong` vắng = false). PhoWhisper trả
 *     chữ thường hết — đo thật: «nguyễn thị hồng ánh». Nếu tìm mà phân biệt hoa/thường thì Đại ca
 *     gõ tên riêng theo phản xạ («Nguyễn») và ô này im lặng trả về 0 lần thay, trông y hệt như
 *     app hỏng.
 *   · **Trả về SỐ LẦN THAY**, không chỉ danh sách cue mới. Không có con số ấy thì «không khớp gì
 *     cả» và «đã thay 37 chỗ» hiện lên màn hình giống hệt nhau.
 *
 * KHÔNG dùng regex `\b` cho ranh giới từ: `\b` của JavaScript dựa trên `[A-Za-z0-9_]`, nên nó cắt
 * NGAY GIỮA chữ tiếng Việt có dấu («Nguyễn» → ranh giới sai ở «ễ»). Thay chuỗi con là đúng việc
 * đang cần, và người dùng gõ đủ chữ thì không có gì để cắt nhầm.
 */
export function thayTatCa(
  cues: CuePhuDe[],
  tim: string,
  thay: string,
  opts?: { phanBietHoaThuong?: boolean },
): { cues: CuePhuDe[]; soLanThay: number } {
  if (!tim) return { cues, soLanThay: 0 };
  const co = new RegExp(thoatRegex(tim), opts?.phanBietHoaThuong ? 'g' : 'gi');
  let soLanThay = 0;
  const moi = cues.map((c) => {
    const chu = c.chu.replace(co, () => {
      soLanThay += 1;
      return thay;
    });
    return chu === c.chu ? c : { ...c, chu };
  });
  return { cues: soLanThay > 0 ? moi : cues, soLanThay };
}

/**
 * Câu nhắc đẩy vào `--prompt` của whisper-cli.
 *
 * whisper dùng câu này làm ngữ cảnh của cửa sổ đầu tiên, nên tên riêng viết đúng trong đó có cơ
 * hội được đoán đúng NGAY, đỡ một lượt «Thay tất cả». Cắt ở 220 ký tự: prompt dài ăn vào ngân sách
 * token của chính đoạn tiếng đang nghe.
 */
export function nhacTenRieng(so: TenRieng[] | undefined): string {
  if (!so?.length) return '';
  return so
    .map((t) => t.thay.trim())
    .filter(Boolean)
    .join(', ')
    .slice(0, 220);
}

/* ══════════════════════════ SINH `.ass` — ĐỊNH DẠNG NUNG ══════════════════════════ */

/**
 * KHUNG CHUẨN CỦA FILE `.ass`: cao 720, rộng suy theo tỉ lệ khung thật.
 *
 * ĐÂY LÀ CHỖ CỨU VIDEO DỌC, và nó không phải một con số tuỳ tiện — nó là con số DUY NHẤT khớp với
 * phần còn lại của app: `OverlayItem.fontSize` đã khai đơn vị là «px trên khung chuẩn 720»
 * (`OverlayItem.fontSize` ở types.ts, và cả `captionFrameHeight.ts`). Khai `PlayResY: 720` nghĩa là số cỡ chữ Đại ca gõ
 * trong panel phụ đề và số cỡ chữ trong panel overlay LÀ CÙNG MỘT SỐ, đọc cùng một cách.
 *
 * Không khai PlayResX/PlayResY thì libass lấy kích thước khung THẬT làm khung chuẩn: cùng một
 * băng phụ đề nung lên 1920×1080 và 1080×1920 cho ra chữ hai cỡ khác nhau — bài học đúng loại này
 * app đã trả giá một lần ở `captionFrameHeight.ts`.
 */
export const ASS_PLAY_RES_Y = 720;

/**
 * ═══ BỐN MẶC ĐỊNH + HAI LỀ: MỘT NGUỒN SỰ THẬT CHO BA NGƯỜI ĐỌC (mũi F13, 31/08) ═══
 *
 * Ba chỗ phải nói CÙNG một con số về «phụ đề trông thế nào khi chưa ai chỉnh gì»:
 *   · `sinhAss` ngay dưới đây — thứ libass thật sự đốt lên băng;
 *   · `PhuDeInspector` — bốn ô panel hiện cho Đại ca xem;
 *   · `phuDeSanKhau` — chữ vẽ lên khung xem trước.
 *
 * Trước mũi này chỉ có hai chỗ đầu, và chúng đã là hai bản CHÉP TAY: chú thích `KIEU_MAC_DINH`
 * của panel viết thẳng ra rằng «bốn số này phải là đúng bốn số mà `sinhAss` rơi về; đổi một bên
 * mà quên bên kia là mở lại đúng cái lỗ ấy» — tức là đã biết trước cái bẫy mà vẫn để hai bản.
 * Thêm người đọc thứ BA là lúc phải trả nợ ấy, không phải lúc chép lần thứ ba.
 *
 * Hai lề đi cùng vì cùng lý do: khung xem trước phải đặt chữ cách đáy ĐÚNG bằng `MarginV` mà
 * dòng `Style:` khai, không thì preview nói một chỗ còn băng ra nằm chỗ khác.
 */
/** `MarginL`/`MarginR` của dòng `Style:` — đơn vị PlayResX. Chỉ cắn khi canh trái/phải, và khi wrap. */
export const LE_NGANG_ASS = 40;

/** `MarginV` — đáy khối chữ cách đáy khung bấy nhiêu đơn vị PlayResY. */
export const LE_DOC_ASS = 36;

export const MAC_DINH_KIEU_PHU_DE = {
  fontSize: 34,
  color: '#ffffff',
  /* VIỀN 2, KHÔNG PHẢI 0 — phụ đề chạy suốt băng nên nó sẽ đi qua váy cưới trắng, tường nhà thờ
     sáng, trời. Chữ trắng không viền biến mất ở đúng những cảnh ấy. */
  strokeWidth: 2,
  strokeColor: '#000000',
  shadow: false,
  align: 'center',
  fontFamily: 'sans',
  /* Mặc định của các trường MỞ RỘNG 04/09 — chọn sao cho «vắng hết» nung ra ĐÚNG file cũ từng
     byte: không đậm, không nghiêng, đặc, đáy khung, hai lề cũ, không hộp, bóng 2 như ô `Shadow: 2`
     cũ. Đó là điều kiện để con dấu của dự án cũ không đổi (WS-FAST-CUT §4.4 luật 4). */
  bold: false,
  italic: false,
  opacity: 1,
  viTri: 'duoi',
  leDoc: LE_DOC_ASS,
  leNgang: LE_NGANG_ASS,
  box: false,
  boxColor: '#000000',
  boxOpacity: 0.5,
  shadowDepth: 2,
  /* HM-FC-18 — 'dong' = cả dòng như mọi bản trước; `mauTo` chỉ cắn ở karaoke. Hai trường này KHÔNG vào
     `dauKieu` (đuôi riêng của `digestPhuDe`), nên dự án cũ giữ nguyên con dấu. */
  theoTu: 'dong',
  mauTo: '#ffd23f',
} as const satisfies Omit<KieuPhuDeHieuDung, 'fontId'>;

/**
 * KIỂU HIỆU DỤNG = mặc định app ← mặc định DỰ ÁN ← kiểu của CLIP — MỘT hàm thuần cho
 * `sinhAss`, preview (`phuDeSanKhau`) và `digestPhuDe`. Ba người đọc mà hai bản điền là hai bản
 * để lệch nhau: preview nói một chỗ, băng ra nằm chỗ khác.
 *
 * Từng trường một: clip nói thì nghe clip, clip im thì nghe dự án, cả hai im thì mặc định app.
 * RIÊNG cặp font (`fontId`/`fontFamily`) đi như MỘT ĐƠN VỊ: tầng nào nói về font trước (clip rồi
 * dự án) thì lấy trọn cặp của tầng ấy. Không thế thì clip chọn «serif» còn dự án chọn «Avenir
 * Next» ⇒ trộn hai tầng ra `fontId` của dự án thắng, tức clip vừa chọn xong lại bị ghi đè.
 */
export function kieuHieuDung(
  macDinh: Omit<KieuPhuDeHieuDung, 'fontId'> = MAC_DINH_KIEU_PHU_DE,
  duAn?: KieuPhuDe | null,
  clip?: KieuPhuDe | null,
): KieuPhuDeHieuDung {
  const lop = <K extends keyof Omit<KieuPhuDeHieuDung, 'fontId'>>(k: K): KieuPhuDeHieuDung[K] =>
    (clip?.[k] ?? duAn?.[k] ?? macDinh[k]) as KieuPhuDeHieuDung[K];
  const tangFont = [clip, duAn].find((t) => t?.fontId !== undefined || t?.fontFamily !== undefined);
  return {
    fontSize: lop('fontSize'),
    color: lop('color'),
    strokeWidth: lop('strokeWidth'),
    strokeColor: lop('strokeColor'),
    shadow: lop('shadow'),
    align: lop('align'),
    fontFamily: tangFont?.fontFamily ?? macDinh.fontFamily,
    ...(tangFont?.fontId ? { fontId: tangFont.fontId } : {}),
    bold: lop('bold'),
    italic: lop('italic'),
    opacity: lop('opacity'),
    viTri: lop('viTri'),
    leDoc: lop('leDoc'),
    leNgang: lop('leNgang'),
    box: lop('box'),
    boxColor: lop('boxColor'),
    boxOpacity: lop('boxOpacity'),
    shadowDepth: lop('shadowDepth'),
    theoTu: lop('theoTu'),
    mauTo: lop('mauTo'),
  };
}

/** Bù `Alignment` của ASS theo hàng: 1·2·3 đáy · 4·5·6 giữa · 7·8·9 đỉnh. */
export const BU_VI_TRI_ASS: Record<NonNullable<KieuPhuDe['viTri']>, number> = {
  duoi: 0,
  giua: 3,
  tren: 6,
};

function mocAss(giay: number): string {
  const t = Math.max(0, giay);
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = Math.floor(t % 60);
  const cs = Math.round((t - Math.floor(t)) * 100);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${h}:${p(m)}:${p(s)}.${p(Math.min(99, cs))}`;
}

/**
 * Mốc `giay` tính bằng centi-giây ĐÚNG như `mocAss` ghi ra (kể cả chỗ kẹp «.99» — 2,996 s ghi «2.99») —
 * `\kf` và `\t` của một từ đo TƯƠNG ĐỐI với mốc Start của dòng đã làm tròn, nên phải cùng phép làm tròn.
 */
export function csAss(giay: number): number {
  const t = Math.max(0, giay);
  return Math.floor(t) * 100 + Math.min(99, Math.round((t - Math.floor(t)) * 100));
}

/**
 * `#rrggbb` → `&HAABBGGRR&` của ASS.
 *
 * HAI cái bẫy trong một dòng chuyển đổi: ASS đảo thứ tự kênh (BGR chứ không RGB), và byte alpha
 * của nó là ĐỘ TRONG SUỐT ngược (00 = ĐẶC, FF = trong suốt hẳn) — ngược hẳn với mọi chỗ khác
 * trong app nơi 1 = đặc. Viết tay chỗ này ở nơi gọi là sai, nên nó nằm đúng một chỗ.
 */
export function mauAss(hex: string | undefined, macDinh: string, doDuc = 1): string {
  const h = /^#?([0-9a-fA-F]{6})$/.exec((hex ?? '').trim())?.[1] ?? macDinh.replace('#', '');
  const r = h.slice(0, 2);
  const g = h.slice(2, 4);
  const b = h.slice(4, 6);
  const a = Math.round((1 - Math.max(0, Math.min(1, doDuc))) * 255)
    .toString(16)
    .padStart(2, '0');
  return `&H${a}${b}${g}${r}`.toUpperCase() + '&';
}

/**
 * Tên họ TRONG file font nhúng `public/fonts/DancingScript.ttf` (bảng `name` id 1) — libass tra đúng tên này.
 * File `.ass` dùng nó thì MANG LUÔN file font ở mục `[Fonts]` (`ghepFontNhung`), nên máy khách không cần cài gì.
 */
export const FONT_ASS_NHUNG = 'Dancing Script';

const FONT_ASS: Record<NonNullable<KieuPhuDe['fontFamily']>, string> = {
  // sans/serif: font HỆ THỐNG, có sẵn trên mọi macOS, phủ đủ dấu tiếng Việt. ⚠️ CHƯA KHẢO trên máy
  // KHÁCH: libass không tìm thấy tên font thì rơi về font mặc định IM LẶNG và chữ ra khác cỡ. Đó là
  // lý do danh sách này KHOÁ ở ba lựa chọn đã kiểm, không mở ô gõ tự do.
  sans: 'Helvetica Neue',
  serif: 'Times New Roman',
  // script: font NHÚNG (lane FA 26/09, theo TAY-A24) — Snell Roundhand của máy vẽ ư/ơ rời nét («Phư ơ ng»).
  script: FONT_ASS_NHUNG,
};

/** `.ass` do `sinhAss` sinh có dùng font nhúng không (dòng `Style:` duy nhất của nó). */
export function canFontNhung(ass: string): boolean {
  return ass.includes(`\nStyle: SKY,${FONT_ASS_NHUNG},`);
}

/**
 * HAI file font nhúng của họ «script» — tên trong mục `[Fonts]` ↔ đường asset. Bold TĨNH (F3, 26/09) đi kèm để libass
 * chọn mặt 700 thật cho `Bold -1` (thiếu nó libass bôi đậm GIẢ mặt thường — 2 828 so 2 664 điểm mực); `Bold 0` vẫn
 * chọn mặt thường nên khung phụ đề thường không đổi byte (`check:cut:fontscript` D).
 */
export const FONT_NHUNG_ASS = [
  { ten: 'DancingScript.ttf', url: '/fonts/DancingScript.ttf' },
  { ten: 'DancingScript-Bold.ttf', url: '/fonts/DancingScript-Bold.ttf' },
] as const;

/**
 * Nối mục `[Fonts]` mang các file font vào cuối `.ass` — mã hoá «uuencode» RIÊNG của SSA: mỗi 3 byte ⇒ 4 ký tự
 * (6 bit + 33), đuôi 1/2 byte ⇒ 2/3 ký tự, dòng 80 ký tự; mỗi file một dòng `fontname:`. libass (ffmpeg bật
 * `extract_fonts`) nạp chúng như font nhúng; ĐO 26/09 trên sidecar: khung ra TRÙNG BYTE với `ass=…:fontsdir=<thư mục
 * có các file font>`.
 */
export function ghepFontNhung(ass: string, fonts: ReadonlyArray<{ ten: string; byte: Uint8Array }>): string {
  const khoi = fonts.map(({ ten, byte: ttf }) => {
    const kyTu: string[] = [];
    for (let i = 0; i < ttf.length; i += 3) {
      const n = Math.min(3, ttf.length - i);
      const v = (ttf[i] << 16) | ((ttf[i + 1] ?? 0) << 8) | (ttf[i + 2] ?? 0);
      for (let j = 0; j <= n; j += 1) kyTu.push(String.fromCharCode(((v >> (18 - 6 * j)) & 63) + 33));
    }
    const chuoi = kyTu.join('');
    const dong: string[] = [];
    for (let i = 0; i < chuoi.length; i += 80) dong.push(chuoi.slice(i, i + 80));
    return `fontname: ${ten}\n${dong.join('\n')}\n`;
  });
  return `${ass}\n[Fonts]\n${khoi.join('')}`;
}

const CAN_LE_ASS: Record<NonNullable<KieuPhuDe['align']>, number> = {
  // \an của ASS: 1·2·3 là hàng DƯỚI (trái · giữa · phải). Hàng giữa/đỉnh = cộng `BU_VI_TRI_ASS`
  // (04/09: ô «Vị trí» Dưới/Giữa/Trên — vẫn là ba hàng của libass, không phải X/Y).
  left: 1,
  center: 2,
  right: 3,
};

/**
 * Tên font ghi vào ô `Fontname` — `fontId` (đã đo có dấu Việt, xem `FONT_PHU_DE_VIET`) thắng
 * `fontFamily`. `probe` của catalog là tên family ĐƠN, đúng thứ libass tra qua CoreText/fontconfig
 * — không phải chuỗi CSS có fallback. Id lạ ⇒ rơi về họ chữ, không bao giờ ghi một tên libass
 * không tìm thấy (nó rơi về font mặc định IM LẶNG và chữ ra khác cỡ).
 */
export function tenFontAss(kieu: Pick<KieuPhuDeHieuDung, 'fontId' | 'fontFamily'>): string {
  const f = fontPhuDeTheoId(kieu.fontId);
  return f?.probe ?? FONT_ASS[kieu.fontFamily];
}

function thoatAss(chu: string): string {
  // `{` mở khối lệnh override của ASS, `\` mở escape — chữ của người dùng lọt vào là đổi kiểu cả
  // dòng hoặc gãy file. Xuống dòng thành `\N` (viết hoa: `\n` của ASS chỉ xuống dòng khi wrap).
  return chu
    // Dấu `\` bị ĐỔI THÀNH `/`, không escape: ASS không có cách escape dấu chéo ngược, và
    // `\N` `\n` `\h` là lệnh THẬT ngay trong ô Text (ngoài cả khối `{}`). Một dòng thoại chứa
    // `\N` do người gõ sẽ ngắt dòng ở chỗ không ai muốn. Phụ đề tiếng Việt không có dấu chéo
    // ngược, nên đổi là mất mát bằng không, còn giữ là một chỗ hỏng.
    .replace(/\\/g, '/')
    .replace(/\{/g, '\\{')
    .replace(/\}/g, '\\}')
    .replace(/\n/g, '\\N');
}

/**
 * SINH `.ass` từ băng phụ đề — một mắt lọc `ass=` duy nhất thay cho hàng trăm `-i png` + `overlay`.
 *
 * `khung` là kích thước THẬT của khung hình clip, chỉ để suy PlayResX theo tỉ lệ; cỡ chữ KHÔNG
 * phụ thuộc nó (xem `ASS_PLAY_RES_Y`). Vắng ⇒ 16:9.
 */
export function sinhAss(
  cues: CuePhuDe[],
  kieu?: KieuPhuDe,
  khung?: { rong?: number; cao?: number },
): string {
  const rong = khung?.rong && khung?.cao ? Math.round((ASS_PLAY_RES_Y * khung.rong) / khung.cao) : 1280;
  /* `kieu` được đọc như KIỂU CỦA CLIP đè lên mặc định app; người gọi đã gộp mặc định DỰ ÁN thì
     truyền kiểu hiệu dụng vào đây — `kieuHieuDung` của một kiểu đã đầy đủ trả về chính nó. Mọi
     mặc định đọc từ `MAC_DINH_KIEU_PHU_DE`, không viết số ở đây (xem chú thích của hằng ấy). */
  const k = kieuHieuDung(MAC_DINH_KIEU_PHU_DE, undefined, kieu);
  const co = k.fontSize;
  const vien = k.strokeWidth;
  const font = tenFontAss(k);
  const canLe = CAN_LE_ASS[k.align] + BU_VI_TRI_ASS[k.viTri];
  /* Hộp nền = `BorderStyle 3`: libass tô hộp sau chữ bằng OutlineColour (kênh 3, cả độ trong `\3a`),
     `Outline` là ĐỆM hộp; BackColour ở CẢ HAI chế độ chỉ là màu BÓNG.
     ĐO 24/09 (sidecar ffmpeg + libass của app, đốt lên nền xám): bản cũ đặt màu hộp vào BackColour
     ⇒ hộp ra đúng MÀU VIỀN đặc (21 051 điểm ảnh xanh dương cho kiểu hộp đỏ 30 % viền xanh); override
     `\3a&HFF&` trên một từ làm mất phần hộp sau từ ấy ⇒ hộp đi theo kênh 3. Khung xem
     (`kieuChuPhuDe` → pill) vẽ đúng boxColor@boxOpacity nên file ra phải theo nó.
     Không hộp (`BorderStyle 1`): OutlineColour = màu viền, BackColour = bóng đen 50 % — đúng từng
     byte như trước (IDENTITY, `check:cut:phude:nung` khối T ghim). */
  const kieuVien = k.box ? 3 : 1;
  const mauBong = mauAss('#000000', '#000000', 0.5);
  const mauKenh3 = k.box
    ? mauAss(k.boxColor, MAC_DINH_KIEU_PHU_DE.boxColor, k.boxOpacity)
    : mauAss(k.strokeColor, MAC_DINH_KIEU_PHU_DE.strokeColor);
  const dau = [
    '[Script Info]',
    '; Sinh bởi SKY Engine — Fast Cut / phụ đề. KHÔNG sửa tay file này: nó bị ghi đè mỗi lần render.',
    'ScriptType: v4.00+',
    /*
     * ══════════════════════════════════════════════════════════════════════════════════════
     * `WrapStyle: 0` — TỰ XUỐNG HÀNG. Đây là SỐ ĐO, không phải sở thích (đo 31/08, mũi F12).
     * ══════════════════════════════════════════════════════════════════════════════════════
     * Bản đầu khai `WrapStyle: 2` = «KHÔNG tự xuống hàng, chỉ ngắt ở `\N`». Đốt thật hai tỉ lệ
     * bằng ffmpeg đầy đủ rồi rút khung cho thấy hậu quả,
     * và nó chỉ lộ ra ở khung DỌC: `PlayResX` của 9:16 là **405** (16:9 là 1280), nên một dòng
     * thoại 44 ký tự — cỡ trung bình của PhoWhisper với `-ml 42` — dài hơn cả bề ngang khung.
     * Với WrapStyle 2 nó KHÔNG xuống hàng: nó chạy thẳng ra ngoài và mất cả hai đầu câu. Khung
     * ngang cùng băng ấy trông hoàn hảo, nên bản dọc là bản DUY NHẤT hỏng — đúng loại lỗi lọt
     * qua vì người duyệt xem bản ngang trước.
     *
     * `0` = ngắt THÔNG MINH: libass tự chia dòng và cân cho dòng TRÊN dài hơn dòng dưới, dáng
     * phụ đề mà mắt người quen đọc. `\N` do `thoatAss` sinh vẫn ngắt cứng đúng chỗ như trước —
     * WrapStyle chỉ quyết định cái gì xảy ra khi KHÔNG có `\N`, nên đổi số này không đụng một
     * dòng nào Đại ca đã tự ngắt tay.
     *
     * `1` (ngắt cuối dòng, không cân) cũng hết tràn nhưng đẻ ra một dòng dài kèm một dòng cụt
     * hai chữ — xấu hơn và không rẻ hơn.
     */
    'WrapStyle: 0',
    'ScaledBorderAndShadow: yes',
    `PlayResX: ${rong}`,
    `PlayResY: ${ASS_PLAY_RES_Y}`,
    '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour,' +
      ' Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline,' +
      ' Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    [
      'Style: SKY',
      font,
      String(co),
      /* PrimaryColour mang alpha theo `opacity` (00 = đặc — xem `mauAss`); SecondaryColour cùng
         màu khi không karaoke; OutlineColour = viền (không hộp) hoặc HỘP (hộp); BackColour = bóng.
         HM-FC-18 karaoke: libass vẽ âm tiết CHƯA tới giờ bằng Secondary, ĐÃ tô bằng Primary ⇒ Primary =
         `mauTo` (đã nói), Secondary = `color` (chưa nói). Kiểu khác giữ đúng hai ô cũ. */
      mauAss(k.theoTu === 'karaoke' ? k.mauTo : k.color, k.theoTu === 'karaoke' ? MAC_DINH_KIEU_PHU_DE.mauTo : MAC_DINH_KIEU_PHU_DE.color, k.opacity),
      mauAss(k.color, MAC_DINH_KIEU_PHU_DE.color, k.opacity),
      mauKenh3,
      mauBong,
      /* Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle. ASS ghi
         «bật» là -1 chứ không phải 1 — libass đọc 1 là «bật» luôn, nhưng Aegisub thì không. */
      `${k.bold ? -1 : 0},${k.italic ? -1 : 0},0,0,100,100,0,0,${kieuVien}`,
      String(vien),
      k.shadow ? String(k.shadowDepth) : '0',
      String(canLe),
      /* MarginL, MarginR, MarginV, Encoding — ba lề đọc chung với khung xem trước (`hinhHocPhuDe`). */
      `${k.leNgang},${k.leNgang},${k.leDoc},1`,
    ].join(','),
    '',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
  ];
  const than = cues.map(
    (c) =>
      `Dialogue: 0,${mocAss(c.batDau)},${mocAss(c.ketThuc)},SKY,,0,0,0,,${
        k.theoTu === 'dong' ? thoatAss(c.chu) : chuAssTheoTu(c, k, mauBong)
      }`,
  );
  return [...dau, ...than, ''].join('\n');
}

/**
 * HM-FC-18 — ô Text của một cue THEO TỪNG TỪ, từ CHÍNH `mocTuCue` mà khung xem trước đọc.
 *
 * Karaoke: `{\k<nghỉ>}` (âm tiết rỗng — chờ, không tô) rồi `{\kf<tô>}từ␠` cho từng từ; độ dài centi-giây
 * lấy HIỆU của mốc đã làm tròn (`csAss`) nên không trôi dồn qua cả dòng. Hiện dần: mỗi từ bắt đầu trong suốt
 * rồi `\t(mốc, mốc+150 ms)` về đúng alpha của dòng `Style:`. ĐÃ ĐỐT THẬT 24/09: ở `BorderStyle 3` libass
 * tô HỘP bằng kênh 3 (OutlineColour) — đè `\3a` theo từ là hộp cũng hiện dần từng mẩu, còn khung xem vẽ
 * hộp trọn. Nên khi có hộp chỉ đè `\1a` (hộp đứng yên, chữ hiện dần — đúng thứ khung xem vẽ).
 */
function chuAssTheoTu(cue: CuePhuDe, k: KieuPhuDeHieuDung, mauBong: string): string {
  const ds = mocTuCue(cue);
  if (ds.length === 0) return thoatAss(cue.chu);
  const goc = csAss(cue.batDau);
  const ra: string[] = [];
  if (k.theoTu === 'karaoke') {
    let con = goc;
    for (const w of ds) {
      const vao = Math.max(con, csAss(w.batDau));
      if (vao > con) ra.push(`{\\k${vao - con}}`);
      const het = Math.max(vao, csAss(w.ketThuc));
      ra.push(`{\\kf${het - vao}}${thoatAss(w.chu + w.sau)}`);
      con = het;
    }
    return ra.join('');
  }
  /* Alpha ĐÍCH đọc từ chính ba màu của dòng `Style:` (byte AA của `&HAABBGGRR&`) — không viết số lần hai. */
  const a1 = mauAss(k.color, MAC_DINH_KIEU_PHU_DE.color, k.opacity).slice(2, 4);
  const a3 = mauAss(k.strokeColor, MAC_DINH_KIEU_PHU_DE.strokeColor).slice(2, 4);
  const a4 = mauBong.slice(2, 4);
  const mo = Math.round(HIEN_DAN_GIAY * 1000);
  for (const w of ds) {
    const ms = Math.max(0, csAss(w.batDau) - goc) * 10;
    const tag = k.box
      ? `{\\1a&HFF&\\t(${ms},${ms + mo},\\1a&H${a1}&)}`
      : `{\\1a&HFF&\\3a&HFF&\\4a&HFF&\\t(${ms},${ms + mo},\\1a&H${a1}&\\3a&H${a3}&\\4a&H${a4}&)}`;
    ra.push(`${tag}${thoatAss(w.chu + w.sau)}`);
  }
  return ra.join('');
}

/**
 * CON DẤU của băng phụ đề — Ô 13 của `segmentFingerprint`.
 *
 * ⚠️ BĂM NỘI DUNG, KHÔNG BĂM ID. Đây là chỗ mà một mũi tương tự đã trả giá hai lần (ô 10 LUT, ô 11
 * khử ồn): băm id thì con dấu XANH ở lần bật đầu rồi IM LẶNG ở mọi lần sửa sau — đúng lúc Đại ca
 * đang sửa tên riêng bằng tay, và app sẽ bảo «file cũ còn khớp» rồi giao khách một băng có chữ sai.
 *
 * Băm CẢ HAI nửa và cặp ấy là bắt buộc:
 *   · nội dung dòng + mốc thời gian — sửa một ký tự phải đổi con dấu;
 *   · kiểu chữ — đổi cỡ chữ mà không đổi một chữ nào cũng phải đổi con dấu, vì file ra khác.
 *
 * Chuỗi RỖNG khi không có phụ đề: clip của mọi dự án cũ phải cho đúng chuỗi rỗng, không thì riêng
 * việc cập nhật app đã làm cả kho clip stale một lượt (WS-FAST-CUT §4.4 luật 4).
 */
export function digestPhuDe(
  bang: BangPhuDe | null | undefined,
  macDinhDuAn?: KieuPhuDe | null,
): string {
  if (!bang?.cues.length) return '';
  const dong = bang.cues
    .map((c) => `${c.batDau.toFixed(2)}-${c.ketThuc.toFixed(2)}:${c.chu}`)
    .join('␟');
  const goc = `${bang.cues.length}#${bam(dong)}#${dauKieu(bang.kieu, macDinhDuAn)}`;
  /* HM-FC-18 — ĐUÔI THEO TỪ, chỉ nối khi kiểu hiệu dụng là karaoke/hiện dần: khi ấy mốc từng từ đổi file
     ra. Kiểu 'dong' ⇒ đúng chuỗi cũ từng ký tự (mốc từ nằm im trong dự án không làm clip nào stale). Băm
     MỐC NGHE (`tu`) chứ không băm kết quả `mocTuCue`: kết quả ấy là hàm thuần của (cue, tu), cue đã băm ở trên. */
  const hd = kieuHieuDung(MAC_DINH_KIEU_PHU_DE, macDinhDuAn, bang.kieu);
  if (hd.theoTu === 'dong') return goc;
  const tu = bang.cues
    .map((c) => (c.tu ?? []).map((w) => `${w.batDau.toFixed(2)}:${w.chu}`).join(' '))
    .join('␟');
  return `${goc}#${hd.theoTu}${hd.theoTu === 'karaoke' ? `@${hd.mauTo}` : ''}:${bam(tu)}`;
}

/**
 * Nửa KIỂU CHỮ của con dấu — băm kiểu HIỆU DỤNG (clip đè dự án), nhưng viết sao cho dự án cũ cho
 * ra ĐÚNG chuỗi cũ từng ký tự (04/09, luật «trường vắng ⇒ digest cũ không đổi»):
 *
 *   · Bảy trường cũ ghi «clip ?? dự án ?? ''» — y hệt cách cũ ghi «clip ?? ''» khi dự án chưa
 *     đặt gì. Ghi giá trị ĐÃ ĐIỀN mặc định app (34, #ffffff…) là đổi con dấu của MỌI clip có phụ
 *     đề ngay lần mở app đầu tiên sau cập nhật: cả kho stale một lượt vì không ai làm gì.
 *   · Các trường MỚI chỉ được viết ra khi khác mặc định app, và cả đuôi ấy chỉ được NỐI VÀO khi có
 *     ít nhất một trường như thế. Bật đậm rồi tắt lại ⇒ đuôi biến mất ⇒ đúng con dấu cũ.
 *   · Cặp font đọc qua `kieuHieuDung` vì nó đi như một đơn vị (xem hàm ấy).
 *
 * Đổi mặc định DỰ ÁN khi clip im lặng ⇒ con dấu đổi ⇒ clip stale ⇒ nút render sáng: đó là lý do
 * hàm nhận `macDinhDuAn` thay vì chỉ băm `bang.kieu`.
 */
function dauKieu(clip: KieuPhuDe | undefined, duAn: KieuPhuDe | null | undefined): string {
  const lop = <K extends keyof KieuPhuDe>(k: K) => clip?.[k] ?? duAn?.[k];
  const hd = kieuHieuDung(MAC_DINH_KIEU_PHU_DE, duAn, clip);
  const md = MAC_DINH_KIEU_PHU_DE;
  const cu = [
    lop('fontSize') ?? '',
    lop('color') ?? '',
    lop('strokeWidth') ?? '',
    lop('strokeColor') ?? '',
    hd.shadow ? 's' : '',
    lop('align') ?? '',
    hd.fontId ? '' : (lop('fontFamily') ?? ''),
  ].join(',');
  const khac = <T>(v: T, macDinh: T): string => (v === macDinh ? '' : String(v));
  const moi = [
    /* `fn` (lane FA): họ «script» đốt bằng font NHÚNG thay Snell Roundhand ⇒ file ra của đúng những clip ấy đổi,
       con dấu đổi MỘT lần — cùng lẽ mốc `k3` dưới. `fontId` thắng họ chữ nên clip có `fontId` không mang mốc. */
    hd.fontId ?? (hd.fontFamily === 'script' ? 'fn' : ''),
    /* `b2` (F3): đậm «script» nhúng đốt bằng mặt Bold TĨNH thay đậm giả ⇒ file ra của đúng những clip ấy đổi một lần. */
    hd.bold ? (!hd.fontId && hd.fontFamily === 'script' ? 'b2' : 'b') : '',
    hd.italic ? 'i' : '',
    khac(hd.opacity, md.opacity),
    khac(hd.viTri, md.viTri),
    khac(hd.leDoc, md.leDoc),
    khac(hd.leNgang, md.leNgang),
    /* `k3`: hộp tô bằng kênh 3 thay cho BackColour ⇒ file ra của MỌI clip bật hộp đổi, nên
       con dấu của đúng những clip ấy phải đổi MỘT lần để chúng hiện «cần render lại». Clip không hộp
       không mang mốc này ⇒ con dấu y nguyên. */
    hd.box ? `x${hd.boxColor}@${hd.boxOpacity}k3` : '',
    hd.shadow ? khac(hd.shadowDepth, md.shadowDepth) : '',
  ];
  return moi.some(Boolean) ? `${cu}|${moi.join(',')}` : cu;
}

/**
 * Băm chuỗi 32-bit (FNV-1a).
 *
 * VÌ SAO KHÔNG NHÉT NGUYÊN VĂN 400 dòng thoại vào con dấu: `segmentFingerprint` được so sánh cho
 * MỌI clip ở mỗi lần vẽ lại PipelineBar; một chuỗi vài chục nghìn ký tự nhân 31 clip là thứ người
 * ta sẽ thấy giật. VÌ SAO KHÔNG dùng crypto: hàm này phải THUẦN và ĐỒNG BỘ (con dấu được tính
 * trong render của React), còn `crypto.subtle.digest` là async. Đây không phải chữ ký bảo mật —
 * nó chỉ cần trả lời «có đổi không», và va băm giữa hai bản nháp của cùng một băng là chuyện
 * 1/4 tỉ, còn hậu quả nhẹ hơn hẳn cái giá của việc không băm.
 */
function bam(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(36);
}

/* ═════════════════════ ARGV — dựng Ở ĐÂY, không dựng bên Rust ═════════════════════
 *
 * Cùng nếp `run_cut` và `do_am_luong`: MỘT chỗ duy nhất biết cách dựng lệnh, và chỗ ấy nằm bên TS
 * để gate chạy được dưới Node mà không cần mở app. Rust chỉ lo tiến trình con, tiến độ và huỷ.
 */

/**
 * TÁCH TIẾNG RA WAV 16 kHz MONO — chặng [1] của đường phụ đề.
 *
 * Ba tham số này KHÔNG phải sở thích, chúng là hợp đồng của whisper.cpp: model được huấn luyện
 * trên phổ mel 16 kHz đơn kênh, và đưa vào 48 kHz stereo thì whisper.cpp tự hạ mẫu — chậm hơn và
 * thêm một chỗ để sai. `pcm_s16le` vì đó là thứ nó đọc thẳng, không giải nén.
 *
 * `-vn` bỏ hình từ đầu ống: một băng lễ 40 phút 4K mà không bỏ hình thì ffmpeg giải mã cả video
 * để rồi vứt đi — mất nhiều phút cho không.
 */
export function buildTachWavArgs(req: {
  inputPath: string;
  outputPath: string;
  start: number;
  end: number;
}): string[] {
  const args = ['-hide_banner', '-y'];
  // `-ss` TRƯỚC `-i` (fast seek) như mọi đường cắt khác của app; `-t` chứ không `-to` vì `-to`
  // sau fast seek đo từ gốc file, không từ chỗ đã nhảy tới — một cái bẫy đã có người sập.
  if (req.start > 0) args.push('-ss', req.start.toFixed(3));
  args.push('-i', req.inputPath);
  const dai = req.end - req.start;
  if (dai > 0) args.push('-t', dai.toFixed(3));
  args.push('-vn', '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le', req.outputPath);
  return args;
}

/**
 * KÝ TỰ TỐI ĐA MỘT DÒNG PHỤ ĐỀ — 42, chuẩn phụ đề phát sóng (cỡ một cái liếc mắt).
 *
 * MỘT số cho HAI cửa đẻ dòng: `-ml` của whisper (`buildNgheArgs` ngay dưới) và phép ngắt lời dán tay
 * (`core/kichBanPhuDe.ts`, HM-FC-20). Dòng dán và dòng máy nghe phải cùng một khuôn — hai số là
 * hai kiểu dòng trên cùng một băng.
 */
export const KY_TU_MOT_DONG_PHU_DE = 42;

/**
 * LƯỢT NGHE — chặng [2].
 *
 * `-ml 42 -sow` là cặp PHẢI CÓ: không bật thì whisper trả những dòng dài 15 giây tràn hết màn
 * hình, không ai đọc kịp. `-ml` giới hạn 42 ký tự một dòng (chuẩn phụ đề), `-sow` cắt theo TỪ chứ
 * không giữa chữ. Cái giá của cặp này là cue rác — xem `SAN_THOI_LUONG_CUE`, và bộ lọc ở `docSrt`
 * là thứ trả cái giá ấy.
 *
 * `-pp` (in tiến độ) là thứ nuôi thanh tiến độ và nút Huỷ: thiếu nó thì một băng 40 phút là gần
 * 4 phút màn hình đứng im, không phân biệt được với app treo.
 *
 * `--prompt` nhận SỔ TÊN RIÊNG của dự án — whisper lấy câu ấy làm ngữ cảnh cửa sổ đầu, nên tên
 * riêng viết đúng trong đó có cơ hội được đoán đúng NGAY, đỡ một lượt «Thay tất cả».
 *
 * ═══ 04/09 — LỚP [1] CHẶN ẢO GIÁC: bốn cờ ngưỡng + VAD (xem khối «CHẶN ẢO GIÁC» dưới) ═══
 * `-nth/-et/-lpt` ghim TƯỜNG MINH đúng mặc định của whisper-cli 1.9.3 (`--help`: 0.60 · 2.40 ·
 * -1.00) — để một bản build khác không lặng lẽ đổi số; `-sns` (suppress non-speech tokens) là cờ
 * MỚI THẬT SỰ: whisper.cpp mặc định `false`, còn OpenAI Whisper gốc mặc định BẬT. ĐO THẬT 04/09:
 * bốn cờ này KHÔNG bớt một cue ảo giác nào (model tự tin 0,89–1,00 vào câu bịa), chỉ `--vad` mới
 * cho 0 cue — nên chúng ở đây là NỀN, không phải lời hứa; lớp [3] `locAoGiac` mới là lưới thật.
 */
export function buildNgheArgs(req: {
  wavPath: string;
  modelPath: string;
  outPrefix: string;
  ngonNgu?: string;
  tenRieng?: TenRieng[];
  /**
   * Đường model Silero VAD dạng ggml. CÓ ⇒ `--vad`: whisper chỉ nghe những khúc Silero bảo là có tiếng người.
   * Tên file là hằng `TEN_MODEL_VAD` (engine/native.ts) — model ĐÓNG KÈM app (`resources/whisper/`), không
   * tải; `ngheRaChuChiTiet` truyền nó MẶC ĐỊNH từ 04/09 (đo: cách DUY NHẤT cho 0 cue trên im lặng · nhạc tổng
   * hợp · Clip 01 của Đại ca). Hàm này chỉ dựng argv: vắng ⇒ không có `--vad`. Cái giá của cắt tiếng là mốc
   * thô / câu gộp (đo lại 24/09) — chế độ «lọc theo vùng lời» (HM-AI-03, core/vungLoi.ts) tránh nó.
   */
  vadModelPath?: string;
  /**
   * HM-FC-18 — ghi MỐC TỪNG TỪ (`-dtw <preset> -nfa`) cho phụ đề nổi theo từ. Vắng/false ⇒ argv trùng
   * từng byte bản cũ. `-nfa` là BẮT BUỘC chứ không phải tuỳ ý: whisper.cpp v1.9.3 tắt DTW im lặng khi
   * flash-attention bật (mặc định). Đo 24/09: lượt nghe chậm thêm 0–19 %, và chữ nghe ra có thể khác
   * đôi chỗ so với lượt không cờ (tắt flash-attention đổi phép tính) — nên đây là lựa chọn, không mặc định.
   */
  mocTu?: boolean;
}): string[] {
  const args = [
    '-m', req.modelPath,
    '-f', req.wavPath,
    // Cờ ngôn ngữ — MẶC ĐỊNH `vi`, đọc từ hằng chung chứ không chép chuỗi 'vi' lần thứ hai.
    // whisper-cli mặc định của CHÍNH NÓ là `en` (xem `--help`), nên bỏ cờ này đi là mọi băng cưới
    // Việt Nam bị nghe bằng tiếng Anh. Cờ phải luôn có mặt.
    '-l', req.ngonNgu ?? NGON_NGU_MAC_DINH,
    // ⚠️ TUYỆT ĐỐI KHÔNG THÊM `-tr` / `--translate`. Đại ca báo «nghe và dịch chưa đúng» và ngờ
    // app đang dịch; đo lại thì không (`"translate": false` trong file JSON đo 31/08) — nhưng câu
    // hỏi ấy đáng được một chốt chứ không phải một lần trả lời miệng. Phụ đề đám cưới phải CHÉP
    // ĐÚNG LỜI NÓI: khách xem lại băng lễ của chính mình, không xem bản dịch. `-tr` bật lên là
    // mọi lời tiếng Việt ra tiếng Anh mà không ai bấm gì cả. Gate khối R canh đúng dòng này.
    '-osrt',
    // `-ojf` ghi THÊM file `.json` đầy đủ (`transcription[].tokens[].p`) CẠNH `.srt`. `.srt` vẫn là
    // hợp đồng đọc cue — JSON chỉ nuôi lớp lọc tin cậy (`docTinCayJson`); thiếu JSON thì lớp ấy
    // tự bỏ qua, hai lớp kia vẫn chạy. Cùng một lượt decode, không tốn thêm giây nào.
    '-ojf',
    '-of', req.outPrefix,
    '-ml', String(KY_TU_MOT_DONG_PHU_DE),
    '-sow',
    '-pp',
    '-nth', String(NGUONG_NGHE.khongLoi),
    '-et', String(NGUONG_NGHE.entropy),
    '-lpt', String(NGUONG_NGHE.logprob),
    '-sns',
  ];
  if (req.mocTu) args.push('-dtw', DTW_NGHE, '-nfa');
  if (req.vadModelPath) args.push(...coVad(req.vadModelPath));
  const nhac = nhacTenRieng(req.tenRieng);
  if (nhac) args.push('--prompt', nhac);
  return args;
}

/** Cờ VAD của whisper-cli — MỘT chỗ, cho cả lượt nghe (`buildNgheArgs`) lẫn lượt VAD-riêng: hai lượt phải
 *  thấy CÙNG vùng lời (đo 24/09: bảng `vad_segment_info` của hai lượt trùng từng dòng trên 10 băng). */
function coVad(vadModelPath: string): string[] {
  return ['--vad', '-vm', vadModelPath, '-vt', String(NGUONG_NGHE.vad)];
}

/**
 * LƯỢT VAD-RIÊNG (HM-AI-03) — whisper-cli chỉ để Silero tìm VÙNG LỜI, không giải mã chữ.
 *
 * `-d 1` (1 ms) là cái then: whisper.cpp v1.9.3 chạy VAD trên CẢ băng (in bảng `vad_segment_info` ra stderr,
 * `docVungLoi` đọc), rồi `whisper_full_with_state` thấy đoạn cần giải mã < 100 ms và TRẢ 0 ngay («input is
 * too short», src/whisper.cpp) — không một cửa sổ 30 s nào được giải mã, không file ra (không `-osrt`), mã thoát 0.
 * Đo 24/09 (máy đang chạy các làn khác): 0,4–0,5 s cho băng 11 s, 1,4–2,5 s cho băng 3 phút, 13 s cho băng 40 phút
 * — phần lớn là nạp model whisper (~0,23 s) + Silero trên cả băng; KHÔNG phụ thuộc lượng lời.
 * Không sidecar mới: đây chính là whisper-cli đã ký, đã ghim (`whisper.lock.json`), cùng model VAD.
 * CỐ Ý không có `-l`: mặc định `en` của whisper-cli không DÒ ngôn ngữ (`-l auto` sẽ giải mã 30 s đầu để dò,
 * TRƯỚC chốt «input is too short»).
 */
export function buildVadRiengArgs(req: { wavPath: string; modelPath: string; vadModelPath: string }): string[] {
  return ['-m', req.modelPath, '-f', req.wavPath, ...coVad(req.vadModelPath), '-d', '1'];
}

/* ═════════════════════ CHẶN ẢO GIÁC — BA LỚP, LỚP NÀO CŨNG CÓ PHÉP THỬ (04/09) ═════════════════════
 *
 * LỖI ĐẠI CA BÁO: «tải 1 video không có voice, chỉ có nhạc không lời, nhưng nó tự động list ra
 * một loạt text subtitle không có trong video» — ảnh chụp: 8 dòng luân phiên «Hãy subscribe cho
 * kênh Ghiền Mì Gõ» / «không bỏ lỡ những video hấp dẫn» tại 1:00 · 1:15 · 1:29 · 1:45 · 1:59 …
 *
 * ĐO LẠI TRÊN MÁY NÀY (04/09, `ggml-large-v3-turbo-q5_0`, ĐÚNG argv của app):
 *   · 60 s im lặng số (anullsrc)       → 4 cue  «Hãy subscribe cho kênh La La School Để / không bỏ lỡ…»
 *   · 150 s nhạc tổng hợp (aevalsrc)   → 10 cue, vẫn hai câu ấy
 *   · Clip 01.mp4 của Đại ca (52 s)    → 4 cue  «Hãy subscribe cho kênh Ghiền Mì Gõ Để / không bỏ lỡ…»
 *   · viet3.wav (lời thật, 3 câu)      → 3 cue đúng, không thừa
 * Đây là câu outro YouTube mà Whisper HỌC THUỘC từ phụ đề tiếng Việt lúc huấn luyện: cửa sổ 30 s
 * không có lời thì decoder rơi về «câu có xác suất cao nhất khi không có gì để nghe».
 *
 * VÌ SAO KHÔNG CHỈ CHỈNH CỜ: xác suất token của cue ảo giác đo được 0,89–1,00 (file `-ojf`) — model
 * TỰ TIN. `is_no_speech` của whisper.cpp (src/whisper.cpp:7622, v1.9.3) đòi ĐỒNG THỜI
 * `no_speech_prob > nth` VÀ `avg_logprob < lpt`; vế sau không bao giờ đúng với câu tự tin. Thử
 * `-lpt -0.5`, `-lpt -0.2`, `-nth 0.3`, `-nf`, `-mc 0`: KHÔNG biến thể nào bớt một cue. Chỉ
 * `--vad` (Silero) cho 0/0/0 — nên cùng ngày VAD được BẬT MẶC ĐỊNH bằng model đóng kèm app (`TEN_MODEL_VAD`,
 * engine/native.ts), không phải tải.
 *
 *   [1] Cờ whisper-cli — `buildNgheArgs` ở trên: nền, và VAD (cắt tiếng, hoặc lượt VAD-riêng + lọc
 *       theo vùng lời — `buildVadRiengArgs`, HM-AI-03).
 *   [2] Đo NĂNG LƯỢNG trước khi nghe — `buildDoNangLuongArgs` + `imLangHoanToan`: băng câm hẳn thì
 *       KHÔNG cho whisper đoán — 0 cue và một câu nói thật. Nhạc không lời KHÔNG bị lớp này bắt
 *       (đo: đỉnh -2 dB) — nhạc là việc của [3] và của VAD.
 *   [3] Lọc SAU — `locAoGiac`: câu mẫu · lặp ≥ 3 · tin cậy thấp. Lớp này bắt được đúng lỗi Đại ca báo.
 */

/**
 * Ngưỡng whisper-cli, ghim TƯỜNG MINH. Ba số đầu là đúng mặc định của bản 1.9.3 đóng gói
 * (`whisper-cli --help`: `-nth 0.60 · -et 2.40 · -lpt -1.00`); ghim để bản build sau không lặng
 * lẽ đổi, và để gate đọc được từ MỘT chỗ.
 */
export const NGUONG_NGHE = {
  /** `-nth`: `no_speech_prob` trên mức này (VÀ logprob dưới `logprob`) ⇒ cửa sổ bị coi là không lời. */
  khongLoi: 0.6,
  /** `-et`: entropy cửa sổ trên mức này ⇒ decoder thử lại ở nhiệt độ cao hơn. */
  entropy: 2.4,
  /** `-lpt`: logprob trung bình dưới mức này ⇒ lượt decode coi là hỏng. */
  logprob: -1.0,
  /** `-vt`: ngưỡng Silero VAD — chỉ cắn khi có `vadModelPath`. */
  vad: 0.5,
} as const;

/* ── LỚP [2] · ĐO NĂNG LƯỢNG — qua `do_am_luong` của Rust (ffmpeg, trả stderr), không lệnh mới ── */

/**
 * Sàn «câm hẳn» — ĐỈNH (`max_volume`) không vượt mức này ⇒ băng không có gì để nghe.
 *
 * Số đo 04/09 (ffmpeg `volumedetect`, WAV 16 kHz mono do `buildTachWavArgs` tách):
 *   · im lặng số:        mean -91,0 · max -91,0 dB
 *   · viet3.wav (lời):   mean -19,2 · max  -0,6 dB
 *   · nhạc tổng hợp:     mean -12,7 · max  -2,0 dB   ← KHÔNG bị bắt, cố ý: đo năng lượng không
 *   · Clip 01 (nhạc):    mean -13,0 · max  -0,6 dB      phân biệt được nhạc với lời.
 * -50 dB nằm xa cả hai phía: lời mic cài áo yếu nhất cũng đỉnh trên -35 dB; tiếng ồn nền phòng
 * thu thường dưới -60 dB. Đo ĐỈNH chứ không đo trung bình: một câu duy nhất trong 40 phút im lặng
 * vẫn phải được nghe.
 */
export const SAN_IM_LANG_DB = -50;

/** Argv ffmpeg cho lượt đo: đọc hết WAV, không ghi byte nào. `-nostats` vì không cần dòng tiến độ cho một file vài MB. */
export function buildDoNangLuongArgs(wavPath: string): string[] {
  return ['-hide_banner', '-nostats', '-i', wavPath, '-af', 'volumedetect', '-f', 'null', '-'];
}

export interface NangLuongTieng {
  meanDb: number;
  maxDb: number;
}

/** Đọc `mean_volume` / `max_volume` từ stderr của `volumedetect`. `null` khi không thấy đủ hai số — người gọi KHÔNG được coi null là im lặng. */
export function docNangLuong(stderr: string): NangLuongTieng | null {
  const mean = /mean_volume:\s*(-?[\d.]+|-inf)\s*dB/.exec(stderr);
  const max = /max_volume:\s*(-?[\d.]+|-inf)\s*dB/.exec(stderr);
  if (!mean || !max) return null;
  const so = (s: string): number => (s === '-inf' ? -Infinity : Number(s));
  const kq = { meanDb: so(mean[1]), maxDb: so(max[1]) };
  return Number.isNaN(kq.meanDb) || Number.isNaN(kq.maxDb) ? null : kq;
}

/** `true` CHỈ khi có số đo và đỉnh ở dưới sàn. Không đo được ⇒ `false` ⇒ vẫn nghe (lưới phụ không được nuốt băng). */
export function imLangHoanToan(so: NangLuongTieng | null): boolean {
  return so !== null && so.maxDb <= SAN_IM_LANG_DB;
}

/* ── LỚP [3] · LỌC SAU — thuần, chạy được dưới Node ───────────────────────────────────────── */

/** Một câu xuất hiện (sau chuẩn hoá) từ chừng này lần trong MỘT băng ⇒ vòng lặp ảo giác, bỏ hết. */
export const SO_LAN_LAP_AO_GIAC = 3;

/** Cue ngắn hơn chừng này TỪ thì luật lặp KHÔNG xét: «Dạ.», «Vâng ạ.», «Cảm ơn.» lặp ba lần trong một lễ là chuyện thường. */
export const SO_TU_TOI_THIEU_XET_LAP = 3;

/** Tin cậy trung bình (`tokens[].p` của `-ojf`) dưới mức này ⇒ bỏ. Đo 04/09: lời thật 0,97–0,99; cue ảo giác 0,89–1,00 — nên lớp này bắt CHỮ NHIỄU, không bắt outro. */
export const SAN_TIN_CAY = 0.5;

/**
 * Một câu mẫu ảo giác. `mau` viết ở dạng ĐÃ chuẩn hoá (chữ thường, không dấu câu — dấu tiếng
 * Việt GIỮ). Mặc định khớp CHUỖI CON; `caCau: true` chỉ khớp khi cả cue LÀ câu ấy (cho phép thêm
 * tối đa 3 từ đuôi) — dành cho câu ngắn mà người thật cũng nói («Hẹn gặp lại»).
 */
export interface CauAoGiac {
  mau: string;
  caCau?: boolean;
}

/**
 * DANH SÁCH CÂU ẢO GIÁC — thêm vào đây khi Đại ca gặp câu mới; mỗi dòng một câu, có lý do.
 *
 * Cả danh sách là những câu Whisper học thuộc từ phụ đề YouTube/phim; chúng KHÔNG PHẢI lời trong
 * một băng lễ cưới hay một clip sản phẩm. Câu nào người thật có thể nói thì đặt `caCau` để chỉ
 * bỏ khi cả cue là đúng câu ấy.
 */
export const CAU_AO_GIAC: ReadonlyArray<CauAoGiac> = [
  // ── Outro YouTube tiếng Việt — ảnh Đại ca 04/09 và ba băng đo cùng ngày ──
  { mau: 'hãy subscribe cho kênh' },
  { mau: 'subscribe cho kênh' },
  { mau: 'ghiền mì gõ' }, // tên kênh — ra trên Clip 01 của Đại ca
  { mau: 'la la school' }, // tên kênh — ra trên im lặng số và nhạc tổng hợp
  { mau: 'không bỏ lỡ những video hấp dẫn' },
  { mau: 'đăng ký kênh' },
  { mau: 'cảm ơn các bạn đã theo dõi' },
  { mau: 'cảm ơn các bạn đã xem' },
  { mau: 'hẹn gặp lại các bạn trong' }, // «… trong video/tập sau»
  { mau: 'hẹn gặp lại', caCau: true }, // «Hẹn gặp lại ở nhà thờ Đức Bà» là câu THẬT — chỉ bỏ khi cue là mỗi câu này
  { mau: 'xin chào và hẹn gặp lại' },
  // ── Outro tiếng Anh ──
  { mau: 'thanks for watching' },
  { mau: 'thank you for watching' },
  { mau: 'subscribe to' },
  { mau: 'like and subscribe' },
  { mau: 'please subscribe' },
  { mau: 'see you in the next video' },
  { mau: 'see you next time', caCau: true },
  // ── Chữ ký phụ đề in sẵn trong dữ liệu huấn luyện ──
  { mau: 'phụ đề bởi' },
  { mau: 'subtitles by' },
  { mau: 'amara org' }, // «Subtitles by the Amara.org community» — dấu chấm đã bị chuẩn hoá thành khoảng trắng
];

/** Chuẩn hoá để so: NFC → chữ thường → mọi dấu câu/ký hiệu thành khoảng trắng → gộp khoảng trắng. Dấu tiếng Việt GIỮ NGUYÊN (là chữ, không phải dấu câu). */
export function chuanHoaChu(chu: string): string {
  return chu
    .normalize('NFC')
    .toLowerCase()
    .replace(/[\p{P}\p{S}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function khopCauMau(chuan: string): boolean {
  const soTu = chuan.split(' ').length;
  return CAU_AO_GIAC.some(({ mau, caCau }) => {
    const m = chuanHoaChu(mau);
    if (!caCau) return chuan.includes(m);
    return chuan === m || (chuan.startsWith(`${m} `) && soTu <= m.split(' ').length + 3);
  });
}

export type LyDoAoGiac = 'cauMau' | 'lap' | 'tinCayThap';

export interface KetQuaLocAoGiac {
  /** Cue còn lại. Không bỏ gì thì trả ĐÚNG mảng vào (không sinh rác cho React). */
  cues: CuePhuDe[];
  soBo: number;
  lyDo: Record<LyDoAoGiac, number>;
  /** Từng cue bị bỏ kèm lý do — để bảng sửa tay hiện «đã bỏ» khi mũi inspector nối. */
  daBo: Array<{ cue: CuePhuDe; lyDo: LyDoAoGiac }>;
}

/**
 * LỌC ẢO GIÁC — lớp [3]. Mỗi cue bị bỏ vì ĐÚNG MỘT lý do, xét theo thứ tự: câu mẫu → lặp → tin cậy.
 *
 * `tinCay` là hàm tra xác suất trung bình của cue (từ `docTinCayJson`); vắng, hoặc trả `undefined`
 * cho một cue, thì cue ấy KHÔNG bị xét tin cậy — thiếu số đo không bao giờ là lý do để bỏ chữ.
 */
export function locAoGiac(
  cues: CuePhuDe[],
  tinCay?: (cue: CuePhuDe) => number | undefined,
): KetQuaLocAoGiac {
  const chuan = cues.map((c) => chuanHoaChu(c.chu));
  const dem = new Map<string, number>();
  for (const s of chuan) dem.set(s, (dem.get(s) ?? 0) + 1);

  const lyDo: Record<LyDoAoGiac, number> = { cauMau: 0, lap: 0, tinCayThap: 0 };
  const daBo: KetQuaLocAoGiac['daBo'] = [];
  const giu: CuePhuDe[] = [];
  cues.forEach((cue, i) => {
    const s = chuan[i];
    let ly: LyDoAoGiac | null = null;
    if (khopCauMau(s)) {
      ly = 'cauMau';
    } else if ((dem.get(s) ?? 0) >= SO_LAN_LAP_AO_GIAC && s.split(' ').length >= SO_TU_TOI_THIEU_XET_LAP) {
      ly = 'lap';
    } else {
      const p = tinCay?.(cue);
      if (p !== undefined && p < SAN_TIN_CAY) ly = 'tinCayThap';
    }
    if (ly) {
      lyDo[ly] += 1;
      daBo.push({ cue, lyDo: ly });
    } else {
      giu.push(cue);
    }
  });
  return { cues: daBo.length ? giu : cues, soBo: daBo.length, lyDo, daBo };
}

/**
 * Đọc file `.json` của `-ojf` → hàm tra tin cậy theo mốc BẮT ĐẦU (ms) của cue.
 *
 * VÌ SAO khớp theo mốc chứ không theo thứ tự: `.srt` và `.json` cùng đi từ một danh sách segment
 * của whisper, nhưng `docSrt` vứt cue rỗng — chỉ số lệch một là mọi cue sau nhận nhầm số của cue
 * trước. `offsets.from` (ms) của JSON và mốc SRT cùng sinh từ một `t0`, nên chúng bằng nhau
 * từng mili giây. Token đặc biệt (`[_BEG_]`, `[_TT_…]`) không tính — chúng luôn ~1,0 và kéo
 * trung bình lên.
 *
 * JSON hỏng/thiếu ⇒ hàm trả `undefined` cho mọi cue ⇒ `locAoGiac` bỏ qua lớp tin cậy.
 */
export function docTinCayJson(raw: string): (cue: CuePhuDe) => number | undefined {
  const theoMoc = new Map<number, number>();
  try {
    const j = JSON.parse(catBom(raw)) as {
      transcription?: Array<{ offsets?: { from?: number }; tokens?: Array<{ text?: string; p?: number }> }>;
    };
    for (const doan of j.transcription ?? []) {
      const from = doan.offsets?.from;
      if (typeof from !== 'number') continue;
      const ps = (doan.tokens ?? [])
        .filter((t) => typeof t.p === 'number' && !(t.text ?? '').startsWith('[_'))
        .map((t) => t.p as number);
      if (ps.length) theoMoc.set(Math.round(from), ps.reduce((a, b) => a + b, 0) / ps.length);
    }
  } catch {
    /* JSON hỏng ⇒ không có số tin cậy; hai lớp lọc kia vẫn chạy. */
  }
  return (cue) => theoMoc.get(Math.round(cue.batDau * 1000));
}

/** Khoá i18n (tiếng Anh, bản Việt ở `i18n.cut.ts`) — inspector gọi `t(kq.thongBao, { n: kq.soCueBoAoGiac })`. */
export const THONG_BAO_KHONG_LOI_NOI = 'No speech was found in this clip.';
export const THONG_BAO_BO_AO_GIAC = 'Dropped {n} line(s) that looked like hallucinated text.';
/** HM-AI-03 — chế độ lọc theo vùng lời bỏ N dòng nằm ngoài tiếng người (`KetQuaNghe.soCueNgoaiLoi`). */
export const THONG_BAO_NGOAI_VUNG_LOI = 'Dropped {n} line(s) outside the detected speech.';

/**
 * KẾT QUẢ MỘT LƯỢT NGHE — thứ `ngheRaChuChiTiet` (native.ts) trả về. Bảng sửa tay đọc `cues`;
 * mọi trường khác là để UI NÓI THẬT: bỏ bao nhiêu dòng, vì sao, băng có câm không.
 */
export interface KetQuaNghe {
  /** Cue ĐÃ LỌC — thứ vào bảng và vào `.ass`. */
  cues: CuePhuDe[];
  /** `.srt` THÔ whisper ghi (rỗng khi băng câm — whisper không chạy). Để so, để gỡ lỗi. */
  srtTho: string;
  /** Lớp [2] bắt: băng câm hẳn, whisper KHÔNG được chạy, `cues` rỗng. */
  khongCoLoiNoi: boolean;
  /** Số đo lớp [2]; `null` khi lượt đo hỏng (khi ấy vẫn nghe). */
  nangLuong: NangLuongTieng | null;
  /** Lớp [3]: «đã bỏ N dòng nghi là ảo giác». */
  soCueBoAoGiac: number;
  lyDoBo: Record<LyDoAoGiac, number>;
  daBo: KetQuaLocAoGiac['daBo'];
  /** Khoá i18n cho dòng phụ của panel — `null` khi không có gì đáng nói. */
  thongBao: string | null;
  /** VAD (Silero) có tham gia lượt này không — cắt tiếng (`--vad` ở lượt nghe) HOẶC lọc theo vùng lời. */
  dungVad: boolean;
  /**
   * HM-AI-03 — lượt này đã LỌC theo vùng lời (lượt VAD-riêng + nghe trọn không `--vad`), không cắt tiếng.
   * Vắng/false = đường cũ. `soCueNgoaiLoi`: số cue bị bỏ vì không chạm vùng lời nào (trước lớp lọc câu bịa).
   */
  locVungLoi?: boolean;
  soCueNgoaiLoi?: number;
  /**
   * W02 — vùng lời lượt VAD-riêng vừa đo, đổi về GIỜ NGUỒN (`vungLoiNguonTuLuotNghe`). Chỉ có khi `locVungLoi`
   * (kể cả khi VAD nói «không có lời» — `vung: []`) và đoạn đã nghe biết được (`endSec > startSec`). Người gọi
   * cất nó vào `BangPhuDe.vungLoi`.
   */
  vungLoi?: VungLoiNguon;
}

/**
 * TRẠNG THÁI BỘ NGHE — bản sao TS của `TrangThaiNghe` bên `src-tauri/src/phude.rs`.
 *
 * Hai bên không có gì ràng buộc nhau lúc biên dịch (đúng cái lỗ mà `check:cut:ipc` sinh ra để
 * canh ở tầng TÊN LỆNH); kiểu này ít nhất làm chỗ gọi phải gõ đúng tên trường.
 */
export interface TrangThaiBoNghe {
  co_bo_nghe: boolean;
  duong_bo_nghe: string;
  kho_model: string;
  /** [tên file, số byte] — RỖNG là trạng thái ĐÚNG của một bản cài mới, không phải trạng thái lỗi. */
  model_co: Array<[string, number]>;
}

/**
 * MODEL ĐƯỢC CHỌN — PhoWhisper-medium, ggml f16.
 *
 * VÌ SAO MEDIUM chứ không large (Đại ca chốt «model vừa, đủ để tôi sửa tay»): bảng WER của VinAI
 * cho medium 8,27 / large 8,14 trên Common Voice tiếng Việt — gấp đôi kích thước đổi lấy CHƯA TỚI
 * NỬA ĐIỂM. Và medium (8,27) đánh bại Whisper large-v3 GỐC (13,74) bằng một model nhỏ hơn một nửa.
 *
 * VÌ SAO KHÔNG PHẢI BẢN q5_0 500 MB: không có bản lượng tử hoá sẵn nào của PhoWhisper trên kho
 * công khai, và tự lượng tử hoá thì file ra là của MÁY NÀY — không ghim sha256 cho máy khác được.
 * 1,5 GiB tải một lần, và đó là bản f16 đầy đủ chứ không phải bản đã cắt.
 *
 * sha256 ĐÃ ĐO THẬT 31/08 sau khi tải trọn file (khớp `x-linked-etag` mà HuggingFace khai — LFS
 * oid của họ chính là sha256 nội dung).
 */
/**
 * Preset đầu chú ý (alignment heads) của `-dtw` — PHẢI khớp kiến trúc `MODEL_NGHE` (turbo = `large.v3.turbo`;
 * preset sai là mốc từ rác mà không lỗi nào). Đổi model nghe thì đổi dòng này cùng lượt (gate
 * `check:cut:phude:karaoke` canh cặp này).
 */
export const DTW_NGHE = 'large.v3.turbo';

export const MODEL_NGHE = {
  ten: 'ggml-large-v3-turbo-q5_0.bin',
  url: 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-large-v3-turbo-q5_0.bin',
  sha256: '394221709cd5ad1f40c46e6031ca61bce88931e6e088c188294c6d5a55ffa7e2',
  soByte: 574041195,
  nhan: 'Whisper large-v3-turbo (q5_0)',
} as const;

/**
 * ═══ 31/08 (mũi F16) — ĐỔI MODEL, VÀ VÌ SAO ĐỔI ═══
 *
 * Đại ca báo: «nghe và dịch chưa đúng, text nhìn kì lắm, ko ra tiếng anh cũng ko ra tiếng việt»,
 * ảnh chụp bảng hiện đúng một dòng `ispiaŕd baiũ sky.` cho một clip 10 giây tiếng Việt.
 *
 * KHÔNG PHẢI lỗi cờ ngôn ngữ và KHÔNG PHẢI app đang dịch — `buildNgheArgs` đã truyền `-l vi` từ
 * đầu và chưa bao giờ có `-tr`; JSON của lượt đo thật 31/08 in rõ
 * `"language": "vi", "translate": false`. Cả hai giả thuyết ấy đã bị loại bằng số đo.
 *
 * LỖI LÀ Ở MODEL: **PhoWhisper-medium không trả được mốc thời gian dùng được.** VinAI tinh chỉnh
 * nó để CHÉP CHỮ, nên các token mốc của Whisper gốc hỏng theo. whisper.cpp không có ranh giới để
 * cắt đoạn ⇒ nó gộp cả clip làm một, rồi trôi tiếp vào phần đệm im lặng của cửa sổ 30 giây và
 * đẻ ra chữ phiên âm bừa — đúng cái mớ chữ lai Đại ca thấy.
 *
 * ĐO THẬT trên MÁY NÀY, clip ba khúc tiếng Việt cách nhau 2 giây im lặng
 * (băng thử 11,4 giây, dựng bằng giọng `say -v Linh`), cùng một argv:
 *
 * | Model | Dòng ra | Mốc | Chữ |
 * |-------|---------|-----|-----|
 * | PhoWhisper-medium (cũ) | 3 khối → **2** dòng sau lọc | 0,04→11,45 · 11,45→11,45 · 11,45→**30,00** (quá đuôi clip) | thường hết, thêm chữ ma «my» |
 * | large-v3-turbo-q5_0 (nay) | 3 khối → **3** dòng | 0,00→3,08 · 5,32→7,24 · 9,50→11,18 — ĐÚNG ba khúc | có hoa, có dấu câu, ĐÚNG cả «Nguyễn Thị Hồng Ánh» · «Trần Minh Khoa» · «Đức Bà» |
 *
 * Bật `--vad` KHÔNG cứu được PhoWhisper (đã thử trên cùng băng: vẫn gộp,
 * và còn đẻ thêm «donald trump»). Vì hỏng nằm ở token mốc của model, không ở cách cắt tiếng đưa
 * vào. Nên (31/08) KHÔNG thêm model VAD để chữa MỐC. Bốn ngày sau VAD vẫn vào app, vì lý do KHÁC — chặn câu
 * bịa trên nhạc — dưới dạng model 885 KB ĐÓNG KÈM (`TEN_MODEL_VAD`), không phải một file phải tải.
 *
 * VÌ SAO ĐỔI LUÔN, KHÔNG ĐỢI ĐẠI CA DUYỆT (Đại ca dặn «đừng tự đổi nếu phải tải thêm nhiều GB»):
 * bản mới **NHẸ HƠN và NHANH HƠN**, không có gì để đánh đổi —
 *   · dung lượng **1 533 763 076 → 574 041 195 byte** (1,43 GiB → 547 MiB): tải **ÍT ĐI 62 %**;
 *   · tốc độ, cùng clip, đo hai lượt mỗi bên: **748 ms → 387 ms** ⇒ **nhanh gấp 1,94×**
 *     ⇒ băng lễ 40 phút từ ≈3 ph 50 s xuống còn ≈**2 phút**.
 * Đây đúng là `ggml-large-v3-turbo-q5_0` từng được ghi làm ĐƯỜNG LUI cho ô «chuyển PhoWhisper
 * trục trặc». Nay nó không còn là đường lui, nó là đường chính — vì đo ra nó thắng ở cả ba mặt.
 *
 * 📌 Lựa chọn ban đầu là PhoWhisper, theo bảng WER của VinAI (medium 8,27 vs large-v3 gốc 13,74). Bảng ấy
 * không sai, nhưng nó đo **tỉ lệ sai từ trên câu đã cắt sẵn** — nó KHÔNG đo khả năng tự cắt đoạn,
 * mà đó lại chính là thứ phụ đề cần. Và `turbo` không phải `large-v3` của bảng ấy.
 *
 * sha256 ĐO THẬT sau khi tải trọn file, khớp `x-linked-etag` HuggingFace khai — cùng cách xác
 * minh mà bản ghim cũ đã dùng.
 *
 * ⚠️ Model cũ KHÔNG tự bị xoá: nó nằm ở `appDataDir/whisper-models/`, Đại ca xoá tay khi rảnh để
 * lấy lại 1,43 GiB. App không đụng vào file của người dùng.
 */

/**
 * BA LỰA CHỌN NGÔN NGỮ NGHE — mặc định **tiếng Việt**, vì đây là studio ảnh cưới Việt Nam.
 *
 * `auto` để whisper tự đoán. Nó là lựa chọn TỆ NHẤT cho clip ngắn và clip ồn: model đoán nhầm rồi
 * phiên âm bừa sang ngôn ngữ nó đoán — nên nó đứng CUỐI danh sách và không bao giờ là mặc định.
 * Đo thật với `-l auto` trên clip ba khúc: turbo đoán đúng tiếng Việt và ra y hệt `-l vi` — nhưng
 * đó là clip sạch 11 giây, không phải bảo chứng.
 */
export const NGON_NGU_NGHE = ['vi', 'en', 'auto'] as const;
export type NgonNguNghe = (typeof NGON_NGU_NGHE)[number];

/** Mặc định tiếng Việt. MỘT nguồn sự thật cho cả panel lẫn `buildNgheArgs`. */
export const NGON_NGU_MAC_DINH: NgonNguNghe = 'vi';
