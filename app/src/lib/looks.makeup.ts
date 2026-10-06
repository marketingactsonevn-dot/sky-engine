/**
 * ════════════════════════════════════════════════════════════════════════════════════════════════
 * BA «LOOK» TRANG ĐIỂM MỘT CHẠM — Tự nhiên · Công sở · Dạ tiệc (mục S6-look, 08/09)
 * ════════════════════════════════════════════════════════════════════════════════════════════════
 *
 * MỘT LOOK LÀ MỘT BẢNG SỐ ĐÔNG CỨNG, KHÔNG PHẢI MỘT THUẬT TOÁN. Nó ghi đúng những thanh trượt mà
 * NGƯỜI DÙNG kéo được, không đụng một núm engine nào (`makeup_*` trong Trung tâm cấu hình giữ
 * nguyên), nên «bấm Dạ tiệc» và «kéo tay 17 thanh y hệt» ra CÙNG một tấm ảnh.
 *
 * ────────────────────────────────────────────────────────────────────────────────────────────────
 * SỐ NÀY LÀ SỐ MỚI, KHÔNG PHẢI SỐ BOSS ĐÃ DUYỆT 31/07
 * ────────────────────────────────────────────────────────────────────────────────────────────────
 * The Look chip row was HIDDEN by Boss order (B.1: not needed yet) and kept as a comment in
 * `MakeupPanel.tsx`, promising «reopening restores exactly what was approved». That promise could
 * not be kept: the approved numbers no longer exist anywhere — only the THREE NAMES survived. So
 * the table below is a NEWLY BUILT set. The machine proves it «really has an effect, in range, in
 * three increasing steps»; it does NOT prove «Natural looks natural» — that acceptance is Boss's
 * eye and is UNVERIFIED; `check:look:engine` exports 9 comparison frames for it.
 *
 * ────────────────────────────────────────────────────────────────────────────────────────────────
 * VÌ SAO SỐ NẰM Ở FILE .json BÊN CẠNH, KHÔNG NẰM THẲNG TRONG FILE NÀY
 * ────────────────────────────────────────────────────────────────────────────────────────────────
 * Vì có HAI phía đọc cùng bộ số: app (file này) và cổng engine `engine/tests/test_makeup_looks.py`
 * chạy `pipeline.apply` thật. Hai bảng số chép tay ở hai ngôn ngữ là hình dạng của đúng cái lỗi đã
 * trả giá 31/07 và được ghi lại trong `MakeupGroups` bên `params.py` — khai một chỗ, quên chỗ kia.
 * Một file JSON, hai người đọc, không có bản chép nào để trôi.
 *
 * ────────────────────────────────────────────────────────────────────────────────────────────────
 * BA LUẬT CỦA BẢNG SỐ (cổng `npm run check:look` canh cả ba)
 * ────────────────────────────────────────────────────────────────────────────────────────────────
 *  1. CẢ BA LOOK GHI CÙNG MỘT BỘ KHOÁ. Look không dùng phấn mắt thì ghi 0, chứ không BỎ TRỐNG
 *     khoá — bỏ trống nghĩa là giữ lại giá trị người dùng vừa kéo, và «bấm Tự nhiên» sẽ ra một
 *     kết quả khác nhau tuỳ ảnh trước đó đã bị nghịch gì. Một cú bấm không đoán trước được hậu
 *     quả thì không phải một look.
 *  2. KHÔNG LOOK NÀO CHẠM `makeup.enabled`, `makeup.hair.*`, `makeup.lens.*`, `makeup.faces`.
 *     · `enabled` là công tắc SO SÁNH có/không trang điểm (§D.23) — một look tự bật nó lên là
 *       cướp mất phép so sánh của người dùng.
 *     · Nhuộm tóc và lens là QUYẾT ĐỊNH RIÊNG về nhân dạng, không phải một phần của «trang điểm
 *       đi làm». Ai nhuộm tóc nâu hạt dẻ rồi bấm Dạ tiệc mà tóc về đen là mất việc đã làm.
 *     · `faces` là CẢ MẢNG bộ riêng từng mặt; ghi vào đó là phá luật «trùng index thì entry đầu
 *       tiên thắng» (`types.ts` §MakeupParams.faces). Look đi tới đúng một mặt bằng cách khác —
 *       xem `applyMakeupLook` bên `useStore.ts`.
 *  3. BA BẬC TĂNG DẦN: tổng biên độ natural < office < evening. Đây là thứ duy nhất về THẨM MỸ mà
 *     máy kiểm được, và nó bắt đúng một lỗi thật: chép nhầm hai cột số cho nhau.
 *
 * ────────────────────────────────────────────────────────────────────────────────────────────────
 * NHỮNG TRƯỜNG CỐ Ý KHÔNG CÓ TRONG BẢNG, VÀ VÌ SAO
 * ────────────────────────────────────────────────────────────────────────────────────────────────
 *  · MỌI trường `color`. Màu son / màu má / màu mi là lựa chọn của êkíp cho từng buổi chụp, và
 *    swatch mặc định trong TEMPLATE đã là màu hợp lý. Ghi đè màu nghĩa là look xoá mất tông son
 *    thương hiệu vừa hút từ ảnh sản phẩm (nút «From product photo», B.4).
 *  · `lips.spread` và `lips.gloss`. Hai trường này CHỈ có nghĩa khi `style='ombre'` và
 *    `finish='gloss'`; cả ba look đều ghi `style='full'` và không look nào chọn `gloss`, nên hai
 *    trường ấy chứng minh được là VÔ HIỆU — ghi thêm chúng chỉ làm bảng dài ra.
 *  · `lips.edge_soft`. Độ nhoè biên mask son là một tham số TAY NGHỀ (mặc định 35, đo theo IPD),
 *    không phải một thứ đổi theo dịp. Một look kéo nó về là một look phá cái viền son tự nhiên.
 *  · `mascara.lower_*` ghi 0 ở CẢ BA look — nhất quán với chốt của Boss về mi dưới: «làm luôn,
 *    tắt sẵn». Mi dưới là một cú kéo có chủ ý, không phải hệ quả phụ của một cú bấm.
 */
import LOOKS_JSON from './looks.makeup.json';

/** Ba mã look. Đây là thứ đi vào store và vào lịch sử undo, KHÔNG phải nhãn hiển thị. */
export type MakeupLookId = 'natural' | 'office' | 'evening';

export interface MakeupLook {
  id: MakeupLookId;
  /**
   * Chuỗi tiếng Anh HIỆN TRÊN CHIP — nó cũng chính là khoá từ điển (luật i18n: khoá là câu tiếng
   * Anh trên màn). Bản Việt nằm ở mảnh `i18n.retouch.ts`; cổng `check:look` đòi cả ba khoá phải
   * có mặt ở đó, nếu không chip sẽ nói tiếng Anh giữa một panel tiếng Việt.
   */
  label: string;
  /**
   * `"đường tham số đầy đủ" → giá trị`. Đường ĐẦY ĐỦ (`makeup.lips.amount`) chứ không phải đường
   * rút gọn (`lips.amount`): grep một khoá ra đúng mọi nơi nó được nhắc.
   *
   * KHÔNG khai kiểu là `Record<ParamPath, …>`, và đó là một GIỚI HẠN THẬT phải nói ra chứ không
   * giấu: số đến từ một file .json, mà kiểu suy ra từ JSON không được TypeScript kiểm «thừa khoá»
   * (luật freshness chỉ áp cho object literal viết thẳng trong .ts). Khai `ParamPath` ở đây sẽ
   * cho một cảm giác an toàn SAI — gõ `makeup.lip.amount` vẫn biên dịch trót lọt. Người canh
   * đúng chỗ ấy là cổng `npm run check:look` phép 1: nó tra từng khoá vào `sectionFieldPaths`
   * + `TEMPLATE` và ĐỎ với một khoá không tồn tại (đối chứng đỏ đã chạy thật).
   */
  values: Readonly<Record<string, number | string>>;
}

/**
 * Tiền tố bắt buộc của mọi khoá. Không phải kiểm tra thừa: `applyMakeupLook` đổi đích sang bộ
 * riêng của một khuôn mặt bằng cách CẮT tiền tố này ra và ghép lại thành
 * `makeup.faces.<slot>.…`. Một khoá lọt vào bảng mà không mang tiền tố này thì phép cắt ấy sinh
 * ra một đường rác, ghi vào hư không — đúng lớp lỗi «ghi vào khoá rác» mà `writeParam` đã trả giá
 * một lần với 24 thanh HSL.
 */
export const MAKEUP_LOOK_PREFIX = 'makeup.';

/**
 * `id` trong JSON là `string` với TypeScript; hẹp về `MakeupLookId` ngay tại CỬA VÀO, một lần, để
 * mọi nơi gọi phía sau nhận đúng ba mã. Cổng `check:look` phép 4 kiểm rằng ba mã ấy đúng là ba mã
 * này và không trùng nhau — phép hẹp kiểu ở đây không tự nó chứng minh được điều đó.
 */
export const MAKEUP_LOOKS: readonly MakeupLook[] = LOOKS_JSON.looks.map((l) => ({
  id: l.id as MakeupLookId,
  label: l.label,
  values: l.values as Readonly<Record<string, number | string>>,
}));

/**
 * Bốn nhánh mà không look nào được phép ghi vào — luật 2 ở đầu file, viết ra thành dữ liệu để cổng
 * đọc được chứ không phải một câu văn trong comment.
 */
export const MAKEUP_LOOK_CAM: readonly string[] = [
  'makeup.enabled',
  'makeup.hair.',
  'makeup.lens.',
  'makeup.faces',
];

