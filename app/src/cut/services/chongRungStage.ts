/**
 * CHỖ ĐỂ GHI FILE `.trf` — nửa duy nhất của mũi F10 phải chạm đĩa.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * NÓ KHÁC `lutStage.ts` Ở ĐÚNG MỘT ĐIỂM, VÀ ĐIỂM ẤY LÀ CẢ HÌNH DẠNG CỦA MŨI NÀY
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * `lutStage` CHÉP một file đã có trong kho sang sân tạm. Ở đây không có gì để chép: `.trf` là
 * thứ **chưa tồn tại** — nó sẽ được lượt ĐO (`vidstabdetect`, argv ở `buildDoRungArgs`) ghi ra
 * ngay trước lượt CẮT của chính clip ấy. Nên hàm này chỉ **đặt chỗ**: xin đường sân tạm, đẻ một
 * cái tên an toàn, trả về. Không có lệnh Rust mới nào, và đó là chủ ý — xem khối dưới.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * KHÔNG LỆNH RUST MỚI, KHÔNG SÂN TẠM MỚI, KHÔNG NGƯỜI DỌN MỚI
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * KHÔNG thêm một lệnh Rust mới theo khuôn `stage_concat_list` (cut.rs), vì `stage_merge_dir` đã trả về
 * đúng thư mục ấy, đã có người tạo nó, và đã có hai người dọn nó (`clear_staged_merges` sau mỗi lô, `lib.rs` lúc app thoát). Một
 * lệnh Rust thứ hai chỉ để nối thêm một cái tên vào một đường dẫn là: thêm một mục vào hợp đồng
 * IPC (`check:cut:ipc`), thêm một chỗ có thể lệch với sân thật, và thêm một thư mục có thể
 * không ai dọn. Đây đúng là lời khuyên `lutStage.ts` đã viết ra, và mũi này nghe theo.
 *
 * TÊN FILE CHỈ CÓ `[a-z0-9_.]` — `stab_<số>.trf`, KHÔNG lấy theo id clip. Đường này đi thẳng vào
 * một filtergraph (`result=` của `vidstabdetect`, `input=` của `vidstabtransform`), nơi FFmpeg
 * unescape giá trị tuỳ chọn HAI LẦN; một id clip mang dấu cách hay dấu hai chấm không làm mất
 * cái chống rung, nó làm ffmpeg **bỏ CẢ CLIP**. Cùng bẫy, cùng cách chữa như `.cube` của F6:
 * dọn sân, không escape. `chongRungDungDuoc` (engine/ffmpegArgs.ts) còn một cái lưới nữa sau đó.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * NHỚ THEO PHIÊN — VÀ Ở ĐÂY SỔ NHỚ LÀ THỨ GIỮ CHO HAI LƯỢT NÓI VỀ CÙNG MỘT FILE
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * `SO_DA_DAT` nhớ khoá → đường đã đặt. Nó KHÔNG phải để tiết kiệm I/O như sổ của `lutStage`
 * (đặt một cái tên thì tốn gì): nó ở đây để cùng một clip, hỏi hai lần trong một lô, nhận về
 * CÙNG một đường. Hai đường khác nhau nghĩa là lượt ĐO ghi vào file A còn lượt CẮT đọc file B —
 * và file B không tồn tại, nên ffmpeg bỏ cả clip.
 *
 * Sổ bị XOÁ cùng lúc với sân tạm (`quenSanChongRung`), BẮT BUỘC chứ không phải dọn cho gọn: một
 * sổ còn nhớ đường cũ sau lượt `clear_staged_merges` trả về một đường KHÔNG CÒN FILE, và
 * `vidstabtransform=input=<hư không>` giết cả clip. Gate `check:cut:chongrung` canh đúng cặp ấy.
 */

/** khoá clip (hoặc mảnh) → đường `.trf` đã đặt chỗ, trong phiên này. Xem khối cuối chú thích. */
const SO_DA_DAT = new Map<string, string>();

/**
 * Đặt chỗ cho một file `.trf` và trả về đường AN TOÀN của nó.
 *
 * Ném khi không xin được sân tạm (không phải bản Tauri, ổ đầy). Người gọi —
 * `stagePlanChongRung` — bắt và biến thành một câu trên hàng của clip, chứ không để cả lô đỏ vì
 * một clip: mất chống rung một clip thì nhìn là thấy, mất cả lô render thì mất cả buổi.
 *
 * `khoa` phải là DUY NHẤT cho mỗi clip (và mỗi mảnh của nhóm gộp) trong lô: hai clip dùng chung
 * một `.trf` là clip thứ hai bị nắn theo chuyển động của clip thứ nhất — một lỗi KHÔNG đỏ gate
 * nào và chỉ lộ ra bằng hình trôi sai hướng trên băng đã giao.
 */
export async function donSanChongRung(khoa: string): Promise<string> {
  const daCo = SO_DA_DAT.get(khoa);
  if (daCo) return daCo;

  const { invoke } = await import(/* @vite-ignore */ '@tauri-apps/api/core');
  const san = await invoke<string>('stage_merge_dir');
  // Số thứ tự lấy từ CỠ SỔ, không từ khoá: tên file phải an toàn cho filtergraph, và một id clip
  // là chuỗi tuỳ ý người dùng đặt tên. Sổ chỉ lớn dần trong một phiên nên số không đụng nhau.
  const duong = `${san.replace(/\/+$/, '')}/stab_${SO_DA_DAT.size}.trf`;
  SO_DA_DAT.set(khoa, duong);
  return duong;
}

/**
 * Quên mọi đường đã đặt. GỌI CÙNG LƯỢT với `clear_staged_merges`, không sớm hơn, không muộn hơn.
 *
 * Xem khối «NHỚ THEO PHIÊN» đầu file: sổ sống lâu hơn thư mục là một đường trỏ vào file đã bị
 * xoá, và đó là ca duy nhất mũi này giết được một clip sau khi đã làm đúng mọi thứ khác.
 */
export function quenSanChongRung(): void {
  SO_DA_DAT.clear();
}

