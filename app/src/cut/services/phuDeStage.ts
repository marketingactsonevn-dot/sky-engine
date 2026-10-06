/**
 * GHI FILE `.ass` XUỐNG SÂN TẠM — nửa duy nhất của mũi F12 phải chạm đĩa.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * NÓ ĐỨNG GIỮA `lutStage.ts` VÀ `chongRungStage.ts`, VÀ CHỖ ĐỨNG ẤY QUYẾT ĐỊNH CẢ HÌNH DẠNG
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * `lutStage` CHÉP một file đã có trong kho. `chongRungStage` chỉ ĐẶT CHỖ cho một file mà lượt
 * ffmpeg thứ nhất sẽ ghi. Ở đây file **chưa tồn tại và cũng không ai khác ghi nó** — chính app
 * phải sinh nội dung (`sinhAss`) rồi hạ xuống đĩa. Nên hàm này là hàm duy nhất trong ba hàm
 * nhận NỘI DUNG làm tham số.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * KHÔNG LỆNH RUST MỚI — VÀ ĐÂY LÀ CHỖ DỄ ĐẺ RA MỘT CÁI NHẤT
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Ghi một file thì rất dễ nghĩ tới «một lệnh Rust mới, chép khuôn `stage_lut_cube`». Không cần:
 * `cut::save_text_file` đã ghi ATOMIC vào một thư mục cho trước (tmp cùng thư mục rồi rename —
 * `ghi_atomic_vao_thu_muc`, cut.rs), và `cut::stage_merge_dir` đã trả về đúng thư mục cần ghi
 * vào. Hai lệnh ấy đã nằm trong hợp đồng IPC, đã được kiểm, và sân tạm của chúng đã có HAI người
 * dọn (`clear_staged_merges` sau mỗi lô, `lib.rs` lúc app thoát). Một lệnh thứ ba chỉ để ghi
 * chữ vào một thư mục là: thêm một mục hợp đồng IPC, thêm một chỗ lệch với sân thật, thêm một
 * thư mục có thể không ai dọn. Đây đúng là lời khuyên `chongRungStage.ts` đã viết ra, và mũi này
 * nghe theo — lần thứ hai.
 *
 * TÊN FILE CHỈ CÓ `[a-z0-9_.]` — `sub_<số>.ass`, KHÔNG lấy theo id clip. Đường này đi thẳng vào
 * `-filter_complex` (`ass=<đường>`), nơi FFmpeg unescape giá trị tuỳ chọn HAI LẦN; một id clip
 * mang dấu cách hay dấu hai chấm không làm mất phụ đề, nó làm ffmpeg **bỏ CẢ CLIP**. Cùng bẫy,
 * cùng cách chữa như `.cube` của F6 và `.trf` của F10: dọn sân, không escape. `phuDeDungDuoc`
 * (engine/ffmpegArgs.ts) còn một cái lưới nữa sau đó — cái lưới ấy canh cả `TMPDIR` của MÁY
 * KHÁCH, thứ app không đặt tên được.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * SỔ NHỚ THEO **NỘI DUNG**, KHÔNG THEO CLIP — khác cả hai người anh, và có lý do
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Sổ của `lutStage` nhớ theo id (nội dung một `.cube` không đổi trong đời). Sổ của
 * `chongRungStage` nhớ theo clip (mỗi clip PHẢI có `.trf` riêng). Ở đây nội dung ĐỔI trong cùng
 * một phiên — Đại ca sửa một tên riêng rồi render lại — nên nhớ theo clip là trả về file CŨ và
 * giao khách băng có chữ SAI, đúng cái bẫy mà ô 13 con dấu sinh ra để chặn. Vì vậy khoá là
 * «nội dung + tỉ lệ khung» do người gọi dựng (`stagePlanPhuDe`), và một lần sửa chữ là một khoá
 * mới, một file mới. Phần thưởng đi kèm: 17 clip cùng một băng phụ đề chung một file.
 *
 * Sổ bị XOÁ cùng lúc với sân tạm (`quenSanPhuDe`), BẮT BUỘC chứ không phải dọn cho gọn: một sổ
 * còn nhớ đường cũ sau lượt `clear_staged_merges` trả về một đường KHÔNG CÒN FILE, và
 * `ass=<hư không>` giết cả clip. Gate `check:cut:phude:nung` canh đúng cặp ấy.
 */

import { FONT_NHUNG_ASS, canFontNhung, ghepFontNhung } from './phuDeService';

/** khoá nội dung → đường `.ass` đã ghi, trong phiên này. Xem khối cuối chú thích đầu file. */
const SO_DA_GHI = new Map<string, string>();

/**
 * FONT NHÚNG CHO PHỤ ĐỀ «script» (lane FA 26/09) — `.ass` MANG các file font ở mục `[Fonts]`, không lệnh Rust mới,
 * không `fontsdir`: byte đọc từ CHÍNH các asset `index.css` nạp cho khung xem (`FONT_NHUNG_ASS`: thường + Bold tĩnh,
 * F3), nên preview và bản đốt cùng file font ở cả hai độ đậm. Họ khác ⇒ trả nguyên văn, không đọc gì (argv/byte cũ
 * y nguyên). `doc` là khe tiêm cho gate (đọc file từ đĩa); đọc hỏng ⇒ ném ⇒ `stagePlanPhuDe` báo trên hàng clip.
 */
type FontNhung = ReadonlyArray<{ ten: string; byte: Uint8Array }>;
let fontNhung: Promise<FontNhung> | null = null;
function docFontNhung(): Promise<FontNhung> {
  fontNhung ??= Promise.all(
    FONT_NHUNG_ASS.map(async ({ ten, url }) => {
      const r = await fetch(url);
      if (!r.ok) throw new Error(`The subtitle font could not be read (${r.status}).`);
      return { ten, byte: new Uint8Array(await r.arrayBuffer()) };
    }),
  ).catch((e) => { fontNhung = null; throw e; });
  return fontNhung;
}
export async function nhungFontNeuCan(
  noiDung: string,
  doc: () => Promise<FontNhung> = docFontNhung,
): Promise<string> {
  return canFontNhung(noiDung) ? ghepFontNhung(noiDung, await doc()) : noiDung;
}

/**
 * Ghi một `.ass` xuống sân tạm và trả về đường AN TOÀN của nó.
 *
 * Ném khi không xin được sân tạm hay không ghi được (không phải bản Tauri, ổ đầy, quyền). Người
 * gọi — `stagePlanPhuDe` — bắt và biến thành một câu trên hàng của clip, chứ không để cả lô đỏ
 * vì một clip: mất phụ đề một clip thì nhìn là thấy, mất cả lô render thì mất cả buổi.
 *
 * `khoa` phải đổi khi NỘI DUNG đổi — xem khối «SỔ NHỚ THEO NỘI DUNG» đầu file.
 */
export async function donSanPhuDe(khoa: string, noiDung: string): Promise<string> {
  const daCo = SO_DA_GHI.get(khoa);
  if (daCo) return daCo;

  const { invoke } = await import(/* @vite-ignore */ '@tauri-apps/api/core');
  const san = await invoke<string>('stage_merge_dir');
  // Số thứ tự lấy từ CỠ SỔ, không từ khoá: tên file phải an toàn cho filtergraph, còn khoá thì
  // mang cả chữ của người dùng. Sổ chỉ lớn dần trong một phiên nên số không đụng nhau.
  const ten = `sub_${SO_DA_GHI.size}.ass`;
  const duong = await invoke<string | null>('save_text_file', {
    fileName: ten,
    contents: await nhungFontNeuCan(noiDung),
    directory: san,
  });
  /* `save_text_file` trả `null` khi NGƯỜI DÙNG bỏ hộp thoại lưu — nhánh ấy chỉ chạy khi không
     truyền `directory`. Ở đây luôn có `directory`, nên `null` nghĩa là hợp đồng đã đổi dưới
     chân mình; ném ra để clip về đường copy chứ đừng dựng `ass=null`. */
  if (!duong) throw new Error('The subtitle file was not written to the staging folder.');

  SO_DA_GHI.set(khoa, duong);
  return duong;
}

/**
 * Quên mọi đường đã ghi. GỌI CÙNG LƯỢT với `clear_staged_merges`, không sớm hơn, không muộn hơn.
 *
 * Xem khối «SỔ NHỚ THEO NỘI DUNG» đầu file: sổ sống lâu hơn thư mục là một đường trỏ vào file đã
 * bị xoá, và đó là ca duy nhất mũi này giết được một clip sau khi đã làm đúng mọi thứ khác.
 */
export function quenSanPhuDe(): void {
  SO_DA_GHI.clear();
}

