/**
 * `trackingChoCaps()` — CHỮ HOA KHÔNG BAO GIỜ ĐƯỢC ĐẶT SÁT, và primitive tự lo lấy việc đó.
 * ═══════════════════════════════════════════════════════════════════════════════════════════════
 *
 * LUAT-GIAO-DIEN §1.4 mở đầu bằng, và đợt tề chỉnh 29/08 xếp nó đầu danh sách «ba thứ làm bản cũ trông nghiệp dư»:
 * *«Uppercase without tracking — the single most common tell.»* Ba trong chín token chữ nằm ở
 * tracking 0 hoặc âm vì nội dung THƯỜNG của chúng là văn xuôi — `text-caption` (0), `text-body-md`
 * (0), `text-title` (−0.005em). Khi chuỗi rơi vào chúng lại là CHỮ HOA, luật bảo dán thêm
 * `tracking-caps`.
 *
 * CHO TỚI 29/08 VIỆC ẤY LÀ VIỆC CỦA NGƯỜI GỌI, và đo được là người gọi quên: máy đo khuôn chạy
 * trên cả 4 workspace tìm thấy 4 chỗ chữ hoa đặt sát — nhãn MP3/M4A/WAV của `<SegmentedControl>`
 * trong Download, và hai nút của MiniMax mà bản dịch tiếng Việt viết hoa («TẢI VỀ»). Chỗ cuối là
 * điều đáng chú ý nhất: **người viết mã KHÔNG BIẾT chuỗi sẽ là chữ hoa** — nó phụ thuộc bản dịch,
 * và sẽ đổi khi từ điển đổi. Một luật mà người gọi không có cách nào tuân đúng là một luật sai
 * chỗ; nó phải nằm trong primitive.
 *
 * NÊN: `<Button>` và `<SegmentedControl>` tự soi nhãn của chính mình. Không đổi API, không đổi
 * hành vi, không đổi một chuỗi UI nào — chỉ thêm 0.04em khi và chỉ khi nhãn đã là chữ hoa.
 *
 * BA ĐIỀU KIỆN, và mỗi điều kiện chặn một loại nhầm:
 *   · phải là CHUỖI. `children` là React node thì không soi được, và đoán bừa còn tệ hơn bỏ qua.
 *   · phải có ÍT NHẤT HAI CHỮ CÁI. «A», «9:16», «1x» không phải chữ hoa — chúng là một ký tự hay
 *     một con số, và giãn chúng ra chỉ làm lệch tâm nút.
 *   · mọi chữ cái phải là HOA, so bằng locale `vi`. Tiếng Việt có dấu, và `toUpperCase()` không
 *     locale đổi «i» của tiếng Thổ sai — dùng `toLocaleUpperCase('vi')` cho khớp ngôn ngữ app.
 *     Phép `!== toLocaleLowerCase()` loại chuỗi KHÔNG CÓ chữ cái nào (số, ký hiệu), thứ mà phép
 *     «hoa === chính nó» một mình sẽ nhận nhầm là chữ hoa.
 *
 * KHÔNG dùng cho `text-label` / `text-label-xs` / `text-mono*`: bốn token ấy caps-native và tracking
 * dương của chúng là cố ý — dán `tracking-caps` lên chúng là HẠ 0.06em xuống 0.04em (index.css nói
 * thẳng điều này, và đợt 29/08 đã gỡ 60 chỗ vi phạm). Hai primitive dưới đây đều là `text-body-md`,
 * tức đúng nhóm ba token được phép nhận modifier.
 */

/**
 * MỘT PHÉP THỬ, HAI NGƯỜI DÙNG (mở rộng 29/08, mũi C).
 *
 * `laChuHoa()` là toàn bộ tri thức của file này. Hai hàm dưới nó chỉ dịch cùng một câu trả lời
 * sang hai thứ tiếng khác nhau của hệ token:
 *   · `trackingChoCaps()` — THÊM 0.04em cho ba token trung tính (`caption`/`body-md`/`title`).
 *   · `nhanTheoChu()`     — CHỌN giữa token nhãn viết-hoa (có giãn) và token nhãn viết-thường
 *                           (không giãn). Hai token `-lc` sinh 29/08; xem index.css.
 *
 * Viết phép thử hai lần là mở cửa cho hai câu trả lời khác nhau trên cùng một chuỗi — thứ mắt
 * đọc ra là «hai nhãn cạnh nhau chỉnh khác nhau», đúng lớp lỗi mà đợt này đang dọn.
 */
export function laChuHoa(nhan: unknown): boolean {
  if (typeof nhan !== 'string') return false;
  const chuCai = nhan.replace(/[^\p{L}]/gu, '');
  if (chuCai.length < 2) return false;
  if (chuCai !== chuCai.toLocaleUpperCase('vi')) return false;
  if (chuCai === chuCai.toLocaleLowerCase('vi')) return false;
  return true;
}

/** Trả về `'tracking-caps'` khi nhãn là chữ hoa, `undefined` khi không — dán thẳng vào `cn()`. */
export function trackingChoCaps(nhan: unknown): string | undefined {
  return laChuHoa(nhan) ? 'tracking-caps' : undefined;
}

/**
 * NHƯ TRÊN, NHƯNG CÓ MỘT ĐƯỜNG LUI CHO NỘI DUNG KHÔNG PHẢI CHUỖI (29/08, mũi C).
 *
 * `<StatRow value>` nhận `ReactNode`: chuỗi thì ĐO được, node thì không. Trước đây chỗ gọi khai
 * bằng prop `caps` cho CẢ HAI ca — tức một lời khai có thể sai ngay ở ca đo được. Nay đo thắng
 * lời khai khi đo được, và lời khai chỉ còn giữ đúng ca đo không tới.
 *
 * Hàm này ở ĐÂY chứ không viết thẳng trong StatRow, và đó không phải chuyện gọn gàng: luật T8
 * của `check:tokens` cấm mọi chuỗi `tracking-caps` gõ cứng dưới `components/ui/`, vì một
 * primitive không biết trước nhãn của mình. `capsTracking.ts` là ngoại lệ DUY NHẤT — nơi chuỗi
 * ấy được sinh ra — nên mọi đường sinh ra nó phải đi qua đây.
 */
export function trackingChoCapsHoacKhai(noiDung: unknown, khai: boolean): string | undefined {
  if (typeof noiDung === 'string') return trackingChoCaps(noiDung);
  return khai ? 'tracking-caps' : undefined;
}

/**
 * CHỌN TOKEN NHÃN THEO CHÍNH CHUỖI — `text-label` / `text-label-xs` khi viết hoa, bản `-lc`
 * không giãn khi không.
 *
 * VÌ SAO PHẢI CHỌN LÚC CHẠY, KHÔNG CHỌN LÚC VIẾT MÃ. Nhãn đến từ `t()`, và cùng một chỗ gọi có
 * thể HOA ở tiếng Anh mà THƯỜNG ở tiếng Việt (hoặc ngược lại) — «STATUS»/«Trạng thái». Một token
 * gõ cứng ở chỗ gọi chỉ đúng được một trong hai ngôn ngữ, và cái sai thì im lặng.
 *
 * KHÔNG PHẢI CHUỖI ⇒ GIỮ NGUYÊN TOKEN VIẾT-HOA. `children` là một React node thì không soi được;
 * đoán bừa còn tệ hơn giữ nguyên hành vi đã có từ trước.
 *
 * ⚠ BỐN TÊN CLASS PHẢI VIẾT NGUYÊN VĂN TRONG BẢNG DƯỚI, KHÔNG ĐƯỢC GHÉP CHUỖI. Bản đầu của hàm
 * này trả về `` `text-${co}-lc` `` — đúng về logic và HỎNG HOÀN TOÀN trên thực tế: Tailwind v4
 * sinh CSS bằng cách QUÉT VĂN BẢN mã nguồn tìm tên class, nên một tên chỉ tồn tại lúc chạy thì
 * KHÔNG CÓ luật CSS nào cả. Đo được ngay: chip `text-label-xs-lc` render ở 13px (thừa kế từ
 * <body>) thay vì 10px, và không một gate nào đỏ — `chu` tha 13px vì 13 là một bậc hợp lệ. Đây
 * là lỗi im lặng đúng nghĩa: class đúng tên, phần tử sai cỡ. Bảng chữ nguyên văn dưới đây là
 * thứ khiến bốn tên ấy có mặt trong mã nguồn cho máy quét của Tailwind thấy.
 */
const TOKEN_NHAN = {
  label: { hoa: 'text-label', thuong: 'text-label-lc' },
  'label-xs': { hoa: 'text-label-xs', thuong: 'text-label-xs-lc' },
} as const;

export function nhanTheoChu(
  nhan: unknown,
  co: 'label' | 'label-xs' = 'label',
  classNguoiGoi?: string,
): string {
  const cap = TOKEN_NHAN[co];
  /* HAI CỬA «CỨ COI LÀ CHỮ HOA», và mỗi cửa là một hồi quy ĐO ĐƯỢC của chính đợt này:
       · `uppercase` do người gọi khai — chuỗi nguồn viết thường nhưng CSS render nó thành hoa.
         Chip «Chưa ghi file nào» của Timeline: nguồn thường, màn hình hoa, và bản đầu của hàm
         này chọn token không-giãn ⇒ chữ hoa đặt sát, đúng «tell» §1.4.
       · KHÔNG PHẢI CHUỖI — một React node thì không soi được. Giữ nguyên hành vi có từ trước
         (token viết-hoa) chứ không đoán: `<Switch name={<span>…NAM CHÂM…</span>}>` của Timeline
         mất hết tracking ngay khi bản đầu đoán bừa là «không hoa».
     Cả hai đều là lỗi IM LẶNG với người viết mã và HIỆN RÕ với con mắt — nên chúng phải nằm
     trong phép thử, không nằm trong lời dặn. */
  if (classNguoiGoi !== undefined && /(?:^|[\s:])uppercase(?:$|\s)/.test(classNguoiGoi)) return cap.hoa;
  if (typeof nhan !== 'string') return cap.hoa;
  return laChuHoa(nhan) ? cap.hoa : cap.thuong;
}
