/**
 * CHÍNH SÁCH KÉO THANH TRƯỢT CỦA RETOUCH — PHẦN LOGIC THUẦN, tách khỏi `usePreviewScheduler.ts` để
 * kiểm được bằng Node trần (không React, không store, không `import.meta`). Vì thế file này KHÔNG
 * import gì — thêm một import là mất đường chạy test ngoài trình duyệt.
 *
 * Mục tiêu (lệnh Boss 09/08): ảnh luôn SẮC NÉT khi kéo, không có khung mờ phóng to. Bộ điều phối
 * quyết theo NHÓM mà cú kéo đụng tới:
 *
 *   nhóm                                       khi KÉO                          khi BUÔNG / DỪNG TAY
 *   ─────────────────────────────────────────  ───────────────────────────────  ──────────────────────
 *   tone · blemish · wrinkle · heal · liquify  không vẽ gì, ảnh đứng yên nét    MỘT khung nét
 *     (`ADAPT_ON_RELEASE_GROUPS`)
 *   skin · reshape · makeup                    khung TẠM ở khổ tương tác         khung nét
 *     (`LIVE_DRAG_GROUPS`)
 *                                              (`khoTuongTac`), cờ «đang tinh
 *                                              chỉnh» bật; engine chưa sẵn neo
 *                                              thì trả khung nét
 *   nhóm màu (`lib/lutKeo.ts`)                 khối LUT 33³ áp lên khung nét     khung nét
 *                                              đang hiện; khung nét gần nhất
 *                                              cháy VÌ công thức (`kepMoi` ≥
 *                                              `KEP_TRAN`) ⇒ khung TẠM như kéo
 *                                              sống (neo «trước màu», làn Y
 *                                              25/09); không đủ điều kiện nào
 *                                              thì vẽ khung nét mỗi nhịp
 *   mọi nhóm còn lại                           khung nét, nhịp do debounce +     khung nét
 *                                              luật một-request-đang-bay
 *
 * «DỪNG TAY» do máy `SettleGate` canh: mọi cú kéo không tự vẽ khung nét (adapt, khung tạm) lên dây
 * một hạn chót `now + SETTLE_MS`; dừng quá hạn mà chưa buông thì bộ điều phối xin khung nét.
 * Bất biến (gate `check:retouch:settle` phát lại mỗi lượt: 6 kịch bản + 2 000 vệt fuzz trên đồng hồ
 * ảo, kèm bốn bản `SettleGate` cố ý sai phải bị bắt):
 *   1. MỌI sự kiện kéo cần-đanh-lại đều lên dây một hạn chót ở `now + SETTLE_MS`.
 *   2. Chỉ MỘT sự kiện kéo MỚI HƠN được dời hạn chót (dời, không xoá).
 *   3. Mọi lượt render khung nét (commit / open / tuning / chính lượt settle) tắt máy.
 *   ⇒ Sau sự kiện kéo CUỐI của một chuỗi, hoặc một `commit` đã xin khung nét, hoặc hạn chót nổ
 *      đúng `SETTLE_MS` và xin nó. Không có trạng thái đứng yên nào mà khung nét không được xin.
 */

/**
 * Dừng kéo bao lâu thì coi là «đã dừng» và xin bản nét. Hợp đồng cho 200–300 ms; lấy giữa:
 * ngắn hơn 200 là chen bản nét vào giữa một cú kéo còn sống, dài hơn 300 là bắt người vừa
 * dừng tay nhìn ảnh cũ lâu hơn cần thiết (với nhóm adapt-on-release ảnh đứng yên ở trạng
 * thái TRƯỚC cú kéo — càng phải đanh lại sớm).
 */
export const SETTLE_MS = 250;

/**
 * Nhóm tham số ADAPT-KHI-BUÔNG — hợp của `SECTION_SCOPE.portrait` + `SECTION_SCOPE.reshape`
 * TRỪ hai nhóm kéo-sống `skin`/`reshape` (19/09 — xem `LIVE_DRAG_GROUPS` ngay dưới)
 * bên `lib/types.ts` (bảng phạm-vi-tab là nguồn chân lý của «thanh nào thuộc tab nào»; chép
 * tay ở đây vì file này cấm import — ĐỔI BÊN ĐÓ PHẢI ĐỔI BÊN NÀY). `ReadonlySet<string>`
 * chứ không phải `GroupId` cũng vì lệnh cấm import đó; scheduler truyền `GroupId` vào khớp.
 *
 * `heal` và `liquify` nằm đây cho ĐỦ tab, nhưng thực tế hai công cụ cọ đó không sinh sự kiện
 * `drag` (nét cọ đi đường `commit`) — có mặt trong tập là vô hại và tự đúng nếu mai sau
 * chúng mọc thanh trượt kéo được.
 */
export const ADAPT_ON_RELEASE_GROUPS: ReadonlySet<string> = new Set([
  // tab Portrait Retouching
  'tone',
  'blemish',
  'wrinkle',
  'heal',
  // tab Facial Reshape
  'liquify',
]);

/**
 * Nhóm KÉO SỐNG (19/09, audit 2.0 mục B) — `skin` và `reshape` RỜI tập adapt-khi-buông.
 *
 * Đo trên bản cài 2.0 (bài `--retouch`, ảnh 8192×5464, khổ 1800): kéo Da / Bóp mặt 2,9 s mà
 * `khungKhiKeo = 0` — thay đổi đầu tiên hiện ra ~3,07–3,15 s sau khi bắt đầu kéo, tức SAU khi buông.
 * Chính sách 09/08 có hai vế: «sắc nét khi kéo» và «không vẽ gì khi kéo». Vế đầu GIỮ; vế sau bỏ cho
 * hai nhóm này, vì một khung nét của chúng rẻ và KHÔNG đụng suy luận nặng nào: đo engine ấm 19/09
 * cùng ảnh — Da 171–175 ms/khung (bước da 15 ms, phần còn
 * lại là các bước SAU nó phải chạy lại vì ảnh vào đổi), Bóp mặt 135–142 ms/khung (bước warp 130 ms).
 * Mặt nạ, dò mặt, LaMa đều nằm TRƯỚC hai bước này trong chuỗi và trúng ô đệm.
 *
 * Các nhóm còn lại của tab Portrait (`wrinkle`/`blemish`/`heal`/`tone`) VẪN adapt-khi-buông: kéo
 * chúng là đổi đầu vào của LaMa/vá — một khung trung gian là một lượt suy luận nặng mỗi nấc (lỗi
 * «LaMa-mỗi-khung-nháp» đã kê ở báo cáo nhap600 §4). Lệnh FINISH-2.0: không bật suy luận nặng ở mọi
 * sự kiện con trỏ.
 *
 * Bộ điều phối (`request()`): kéo nhóm sống ⇒ bắn NGAY sự kiện đầu (không đuôi debounce), rồi luật
 * MỘT-request-đang-bay + ô chờ sâu 1 (job `resnapshot` lúc dispatch) gom mọi nấc về giá trị MỚI NHẤT —
 * engine làm đúng một khung tại một thời điểm, không bao giờ xếp hàng khung cũ. Buông ⇒ khung `commit`
 * như mọi nhóm; `gen`/`photoId` vẫn chặn kết quả lỗi thời. Gate: `check:dua` ca SONG-01..03.
 */
/*
 * MAKEUP vào tập (25/09 — giật slider 2.8). Đo trên bản cài 2.8, công thức thật của Boss (ảnh 8192×5464, bản 6, khổ nét
 * 1800): kéo «Son» 1,5 s chỉ hiện ĐÚNG MỘT khung nét, khung đầu ~1,35 s, mỗi khung ~620–660 ms engine — makeup đi luật
 * «mọi nhóm còn lại» (debounce + cửa sổ theo rtt ~650 ms) và mỗi khung nét chạy lại cả chuỗi SAU makeup (phục hồi tóc
 * ~420 ms). Neo «trước da» của engine vốn đã hợp lệ cho cú kéo makeup (`khoa_truoc_da` đặt skin VÀ makeup về mặc định,
 * `Session.diem_neo_cho`) — chỉ app chưa xin. Nay makeup đi đúng đường khung tạm của Da: bắn ngay, khung tạm khổ
 * tương tác từ neo, buông/dừng tay ⇒ khung nét. Không suy luận nặng nào ở mỗi nấc (mặt nạ son/mắt/tóc nằm trong ô
 * đệm của phiên nháp, dựng một lần lúc làm ấm).
 */
export const LIVE_DRAG_GROUPS: ReadonlySet<string> = new Set(['skin', 'reshape', 'makeup']);

/**
 * KHUNG TƯƠNG TÁC (B1, 19/09 — feedback PRO-NEXT §4 B1) — khổ của khung TẠM trong lúc kéo Da / Bóp mặt.
 *
 * Kéo sống 2.1 vẽ khung NÉT mỗi nấc: bản cài 13/17 khung trong cú kéo 2,9 s, khung đầu 295/203 ms — dưới xa «≤ 100 ms
 * khung đầu, ảnh liên tục». Đo engine ấm 19/09 (ảnh 8192×5464, khổ nét 1800): hạ khổ PHIÊN không đủ (phiên thường @1000
 * vẫn 85/93 ms/khung) vì phần lớn giá là việc TRƯỚC điểm kéo chạy lại + phí cố định của bóp mặt. Engine nay dựng khung
 * tạm từ ĐIỂM NEO của phiên nét (mọi bước trước điểm kéo — kể cả LaMa/phục hồi — lấy nguyên, chỉ thu khổ) trên một
 * phiên nháp ấm sẵn (`pipeline.render_tuong_tac`): @1189 px Da 65–81 ms, Bóp mặt 70–81 ms; khung tạm lệch khung nét
 * thu cùng khổ PSNR 41,7–41,9 dB (TB 1,3/255).
 *
 * HỢP ĐỒNG với người dùng (chính sách «ảnh nét khi kéo» 09/08 vẫn là cái đích): khung tạm hiện TRONG lúc kéo, luôn đi
 * kèm cờ «đang tinh chỉnh» (`previewRefining`) — không bao giờ đứng như khung xong; BUÔNG (commit) hoặc DỪNG TAY >
 * `SETTLE_MS` (máy «đanh lại») ⇒ khung NÉT đúng giá trị cuối. Engine thiếu neo/phiên ấm thì tự trả khung nét
 * (`meta.tuongTac = 0`) — hành vi 2.1 nguyên vẹn.
 *
 * Draft size / sharp size ratio: the LARGEST size that still kept the first frame ≤ 100 ms on the measuring
 * machine. localStorage switch `retouch.tuongTac`: '0'/'off' = tier off (control: drag live at the sharp
 * size), a number 0.3–0.95 = another ratio.
 */
export const TUONG_TAC_TI_LE = 0.62;
export const TUONG_TAC_KEY = 'retouch.tuongTac';
/** Dưới khổ này khung tạm mờ tới mức không đáng đổi lấy tốc độ — và khổ nét nhỏ vốn đã nhanh. */
export const TUONG_TAC_MIN = 720;

/** Tỉ lệ khổ tạm từ giá trị localStorage thô. Thuần — rác/thiếu ⇒ mặc định; '0'/'off' ⇒ 0 (tắt). */
export function tiLeTuongTacFrom(raw: string | null | undefined): number {
  if (raw == null || raw === '') return TUONG_TAC_TI_LE;
  const t = raw.trim().toLowerCase();
  if (t === '0' || t === 'off') return 0;
  const n = Number.parseFloat(t);
  return Number.isFinite(n) && n >= 0.3 && n <= 0.95 ? n : TUONG_TAC_TI_LE;
}

/**
 * Khổ khung tạm (CHẴN, chưa cộng bit chẵn-lẻ tuning) cho khổ nét `nonce`, hoặc 0 = không có tầng tương tác (tắt, hoặc
 * khổ nét đã nhỏ tới mức khổ tạm không nhỏ hơn nó).
 */
export function khoTuongTac(nonce: number, tiLe: number = TUONG_TAC_TI_LE): number {
  if (!(tiLe > 0)) return 0;
  const net = nonce - (nonce & 1);
  const kho = Math.max(TUONG_TAC_MIN, Math.round((net * tiLe) / 2) * 2);
  return kho < net ? kho : 0;
}

/** Cú kéo CHỈ đụng nhóm kéo-sống (một nhóm lạ trong tập ⇒ không, rơi về luật cũ của nhóm ấy). */
export function keoSong(changed: Iterable<string>): boolean {
  let co = false;
  for (const g of changed) {
    if (!LIVE_DRAG_GROUPS.has(g)) return false;
    co = true;
  }
  return co;
}

/**
 * Cú kéo đụng tập nhóm này có phải adapt-khi-buông không. MỘT nhóm adapt trong tập là đủ
 * (kéo hiếm khi đụng nhiều nhóm — chỉ undo/preset, mà chúng đi đường `commit`): nghi ngờ
 * thì đứng yên sắc nét, vì chính sách sinh ra để trị «kéo thì ảnh MỜ».
 */
export function adaptOnRelease(changed: Iterable<string>): boolean {
  for (const g of changed) if (ADAPT_ON_RELEASE_GROUPS.has(g)) return true;
  return false;
}

/* ================================================================================================
 * LaMa VỀ MUỘN — hằng số cho vòng xin-lại (hợp đồng meta `lamaPending` với agent engine)
 * ==============================================================================================
 * Engine trả `lamaPending: true` trong `X-Retouch-Meta` khi khung vừa gửi CHƯA có lớp LaMa
 * (inpaint còn tính dở ở nền). App thấy true sau MỘT KHUNG NÉT → tự xin lại sau `LAMA_POLL_MS`
 * — khung LaMa về là thay êm, người dùng không phải đụng thanh trượt để «mồi». Trần
 * `LAMA_CHASE_MAX_MS` để một engine kẹt không biến app thành máy hỏi vô hạn 2,5 lần/giây.
 */

/** Thấy `lamaPending: true` thì chờ bao lâu rồi xin lại. ~400 ms: đủ thưa để không tranh
 *  worker với thao tác thật, đủ dày để khung LaMa về muộn nhất ~400 ms sau khi engine xong. */
export const LAMA_POLL_MS = 400;

/** Đuổi tối đa bao lâu cho MỘT đợt pending liên tục. Quá trần thì thôi — lượt render do
 *  người dùng châm ngòi kế tiếp (nếu engine vẫn khai pending) KHÔNG mở lại đợt đã quá hạn;
 *  đợt mới chỉ mở sau khi đã thấy một khung `lamaPending` false/vắng mặt. */
export const LAMA_CHASE_MAX_MS = 30_000;

/**
 * CORE-01 (18/09) — MỘT LƯỢT CHỜ `GET /lama-wait` dài tối đa bao lâu. Engine (khai `lamaMoc` trong meta) cho
 * app NGỦ trên đúng sự kiện «trạm LaMa nền vừa ghi xong» thay vì hỏi lại mỗi `LAMA_POLL_MS`: biên lai 1.9 đo
 * 0–400 ms trễ thuần do lượng tử hoá nhịp hỏi (1,43 ↔ 1,95 s cùng một công thức) + hai khung hỏi vô ích mỗi cú
 * buông. 5 s = trần phía engine (`service.Handler._LAMA_WAIT_TRAN_MS`): hết hạn mà chưa có gì thì chờ lượt nữa,
 * cho tới `LAMA_CHASE_MAX_MS`. Engine cũ không khai `lamaMoc` ⇒ vòng hỏi 400 ms chạy y như trước.
 */
export const LAMA_WAIT_MS = 5_000;

/**
 * MÁY «ĐANH LẠI» — ba sự kiện, một bất biến (xem bảng đầu file).
 *
 * Máy phục vụ HAI khách: (a) cú kéo adapt-khi-buông — ảnh đứng yên, dừng tay là phải có khung
 * nét; (b) cú kéo đi khung TẠM của tầng tương tác — khung tạm không được đứng như khung xong.
 *
 * Scheduler cầm timer thật (`setTimeout`); máy này chỉ cầm HẠN CHÓT, để (a) một timer cũ
 * quên clear không bắn nhầm được (`due` so hạn chót thật), và (b) toàn bộ bất biến kiểm
 * được bằng đồng hồ ảo trong Node mà không giả lập timer của trình duyệt — `check:retouch:settle`.
 */
export class SettleGate {
  private deadline: number | null = null;

  /** Sự kiện kéo cần-đanh-lại. Trả về hạn chót tuyệt đối để scheduler đặt timer. */
  drag(now: number): number {
    this.deadline = now + SETTLE_MS;
    return this.deadline;
  }

  /** Một lượt render khung NÉT vừa được xin (commit/open/tuning/settle) — máy về nghỉ. */
  sharp(): void {
    this.deadline = null;
  }

  /**
   * Timer nổ. Trả `true` đúng khi hạn chót NÀY còn là hạn chót thật — một timer cũ bị dời
   * bởi cú kéo mới hơn (scheduler đã `clearTimeout`, đây là lưới thứ hai) nổ sớm sẽ thấy
   * hạn chót nằm ở tương lai và trả `false` mà KHÔNG tắt máy: hạn thật vẫn chờ timer thật.
   * Dung sai 5 ms vì `setTimeout` được phép nổ sớm hơn vài ms khi trình duyệt kẹp nhịp.
   */
  due(now: number): boolean {
    if (this.deadline === null) return false;
    if (now + 5 < this.deadline) return false;
    this.deadline = null;
    return true;
  }

  /** Đang có hạn chót treo? — cho test khẳng định «không có trạng thái kẹt». */
  armed(): boolean {
    return this.deadline !== null;
  }
}
