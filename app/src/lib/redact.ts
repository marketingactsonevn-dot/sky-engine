/**
 * CHE THỨ KHÔNG ĐƯỢC PHÉP NẰM TRONG LOG (DL-09, 22/08).
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO FILE NÀY TỒN TẠI, VÀ VÌ SAO NÓ TỒN TẠI *TRƯỚC* KHI CÓ CHỖ RÒ
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Từ hôm nay app biết đọc cookie đăng nhập của trình duyệt. Cookie là CHÌA KHOÁ TÀI KHOẢN: một
 * dòng log mang nó là một dòng người dùng sẽ vô tư dán vào chat hỗ trợ, gửi kèm gói log (SH-11),
 * hoặc để nguyên trong `~/Library/Logs`. Không có cú rò nào là «nhỏ» ở đây — mất phiên YouTube
 * hay Facebook của một studio là mất cả kênh.
 *
 * Đã rà 22/08 và ĐÚNG LÀ hôm nay chưa có chỗ nào in argv ra log:
 *   · `download.rs` — không có `eprintln!` nào chở `args`; nó chỉ in đường dẫn binary, số file
 *     bung sẵn, và tên codec lúc chuyển mã. Đã grep `args` toàn file.
 *   · `explainDownloadError` — trả về câu CỐ ĐỊNH lấy từ một bảng viết tay, không bao giờ nối
 *     chuỗi thô của yt-dlp vào câu trả về.
 *   · `logTail` — 200 dòng CUỐI của stdout/stderr yt-dlp. Đây là cửa duy nhất còn hở, vì nội
 *     dung của nó do yt-dlp quyết, không do app.
 *
 * Nên đây KHÔNG phải một bản vá cho một lỗi đã có; nó là cái chốt cho cửa vừa mở. Hai lời mời rò
 * mà nó đóng, cả hai đều đến từ yt-dlp chứ không từ app:
 *   1. yt-dlp in lại chính dòng lệnh của mình trong vài ca lỗi và trong `--verbose` — nếu ngày
 *      mai ai đó thêm `-v` để soi một bệnh, `--cookies-from-browser safari` sẽ đi thẳng vào log.
 *   2. Vài extractor in URL nội bộ kèm token phiên (`&sig=`, `?token=`, `Authorization=`) trong
 *      câu lỗi — với một phiên ĐÃ ĐĂNG NHẬP, những token đó thay được cho cookie.
 *
 * HÀM THUẦN, KHÔNG I/O, KHÔNG BIẾT REACT — có phép thử trong `scripts/download/check-core.ts`.
 * Che ở tầng này (core) chứ không ở component: `logTail` chảy vào STORE rồi mới ra màn hình, ra
 * clipboard («Sao chép log»), và ra gói log; che ở một chỗ hiển thị là bỏ sót hai chỗ kia.
 */

/**
 * Chuỗi thay thế. Cố ý ĐỌC ĐƯỢC: người dùng phải thấy app đã giấu một thứ, không phải thấy một
 * dòng log cụt và tưởng yt-dlp im lặng.
 *
 * TIẾNG ANH VÀ KHÔNG QUA `t()`, cố ý: nó được nhét vào GIỮA một dòng log tiếng Anh nguyên văn của
 * yt-dlp, chứ không phải một câu app nói với người dùng. Một mẩu tiếng Việt kẹp giữa
 * «ERROR: [youtube] …» đọc như log bị hỏng; và một chuỗi log đổi theo ngôn ngữ máy thì không tra
 * cứu được khi Đại ca gửi log sang cho người khác đọc.
 */
export const REDACTED = '[redacted]';

/**
 * Những cờ mà GIÁ TRỊ ĐỨNG SAU là bí mật. Khai theo tên cờ chứ không theo giá trị: giá trị thì
 * mỗi máy một khác, còn tên cờ thì cố định trong `ytdlpArgs.ts`.
 *
 * `--cookies-from-browser` chở tên trình duyệt (không phải bí mật) NHƯNG cú pháp đầy đủ của
 * yt-dlp là `BROWSER[+KEYRING][:PROFILE][::CONTAINER]` — tức là nó có thể chở tên hồ sơ và tên
 * container, thứ đã là dữ liệu riêng tư. Che cả cụm là rẻ và không mất gì: app đã biết mình vừa
 * truyền trình duyệt nào, log không cần nhắc lại.
 */
const SECRET_FLAGS: readonly string[] = Object.freeze([
  '--cookies-from-browser',
  '--cookies',
  '--username',
  '--password',
  '--video-password',
  '--ap-password',
  '--netrc-cmd',
  '--add-header',
]);

/**
 * Che GIÁ TRỊ đứng sau các cờ bí mật trong một mảng argv.
 *
 * Trả về MẢNG MỚI — không sửa tại chỗ: người gọi (một ngày nào đó) rất có thể truyền vào chính
 * mảng args sắp đưa cho `Command::args`, và một hàm «che để in» mà làm hỏng lệnh sắp chạy là cái
 * bẫy tệ nhất trong họ này.
 *
 * KHÔNG dùng ở đường chạy thật hôm nay (không chỗ nào in argv) — nó có mặt để chỗ in argv ĐẦU
 * TIÊN trong tương lai đã có sẵn một hàm đúng để gọi, thay vì phải nghĩ lại từ đầu.
 */
export function redactArgs(args: readonly string[]): string[] {
  const out = [...args];
  for (let i = 0; i < out.length; i += 1) {
    // Dạng `--cờ=giá-trị` cũng phải bắt: yt-dlp nhận cả hai cú pháp.
    const eq = out[i].indexOf('=');
    if (eq > 0 && SECRET_FLAGS.includes(out[i].slice(0, eq))) {
      out[i] = `${out[i].slice(0, eq)}=${REDACTED}`;
      continue;
    }
    if (SECRET_FLAGS.includes(out[i]) && i + 1 < out.length) {
      out[i + 1] = REDACTED;
      i += 1;
    }
  }
  return out;
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   MỘT DÒNG LOG
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/** `--cờ <giá trị>` hoặc `--cờ=<giá trị>` nằm GIỮA một câu văn xuôi của yt-dlp. */
const FLAG_IN_TEXT = new RegExp(
  `(${SECRET_FLAGS.map((f) => f.replace(/-/g, '\\-')).join('|')})(\\s*=\\s*|\\s+)(\\S+)`,
  'gi',
);

/**
 * Tham số truy vấn mang bí mật phiên trong một URL.
 *
 * DANH SÁCH NÀY CỐ Ý NGẮN VÀ CỤ THỂ. Che theo kiểu «tham số nào trông đáng ngờ» sẽ nuốt mất
 * `id`, `v`, `t` — đúng những thứ khiến một dòng log còn đọc được để chẩn bệnh. Một log đã che
 * hết mọi thứ thì bằng không có log, và lúc đó người ta sẽ tắt tính năng che.
 */
const SECRET_PARAMS = /\b((?:sig|signature|token|access_token|id_token|auth|authorization|session|sessionid|sid|pot|cookie|key|api_key|apikey|password|passwd|pwd)=)([^&\s"'<>]+)/gi;

/**
 * `Cookie: …` / `Set-Cookie: …` / `Authorization: …` khi yt-dlp in nguyên một header ra.
 * Che TOÀN BỘ phần còn lại của dòng — một header cookie không có dấu hiệu kết thúc đáng tin nào
 * (nó chứa cả `;` lẫn `,` lẫn khoảng trắng), nên cắt «vừa đủ» là cắt hụt.
 */
const SECRET_HEADER = /\b((?:set-)?cookie|authorization|x-api-key|proxy-authorization)\s*:\s*.*$/gi;

/**
 * Che một dòng log. Dòng không có gì để che đi ra y nguyên từng ký tự.
 *
 * BA PHÉP THAY CHẠY NỐI TIẾP, KHÔNG PHẢI MỘT REGEX GỘP: một dòng lỗi thật có thể vừa nhắc tên cờ
 * vừa kèm URL có token (yt-dlp hay in cả hai trong cùng câu «… caused by <urlopen error …>»), và
 * một biểu thức gộp thì chỉ khớp được cái đầu tiên.
 */
export function redactLine(line: string): string {
  let out = line.replace(FLAG_IN_TEXT, (_m, flag: string, sep: string) =>
    `${flag}${sep.includes('=') ? '=' : ' '}${REDACTED}`,
  );
  out = out.replace(SECRET_PARAMS, (_m, name: string) => `${name}${REDACTED}`);
  out = out.replace(SECRET_HEADER, (_m, name: string) => `${name}: ${REDACTED}`);
  return out;
}

/**
 * Che cả một khối log. `undefined` vào thì `undefined` ra — store phân biệt «không có log» với
 * «log rỗng», và một `[]` thay cho `undefined` là dòng hàng đợi mọc ra nút «Xem log» mở vào
 * khoảng không (điều kiện vẽ nút là `(item.logTail?.length ?? 0) > 0`).
 */
export function redactLines(lines: readonly string[] | undefined): string[] | undefined {
  if (lines === undefined) return undefined;
  return lines.map(redactLine);
}
