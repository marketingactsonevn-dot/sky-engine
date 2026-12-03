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

export const KY_TU_MOT_DONG_PHU_DE = 42;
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
