/**
 * The timeline's zoom curve, in one place.
 *
 * Zoom is exponential, not linear. The prototype's mapping was `(zoom / 100) * 12 + 1`, which
 * bottoms out at about 1 pixel per second — so the studio's 65-minute master was 8,580 pixels wide
 * at the *most zoomed out* setting and could never be seen end to end. An exponential curve spans
 * "whole shoot in one screen" (well under 1 px/s) to "individual frames" across the same slider,
 * which is also what landing a trim on a specific frame needs.
 *
 * These constants were module-private to `Timeline.tsx` and reproduced by hand in
 * `useKeyboardShortcuts.ts` so that Shift+Z (ZOOM_TO_FIT) could reach the same answer — exactly the
 * two-places-one-answer this codebase warns about, with the fit going quietly wrong the moment the
 * curve was retuned. Both files import from here now.
 */

import { formatTimecode } from '../../core/timecode';

const ZOOM_UNIT_PPS = 0.08;
const ZOOM_BASE = 1.055;

/** An empty project still needs a ruler to look like a timeline. */
export const MIN_RULER_SEC = 60;

/** Breathing room left at the right edge when fitting, so the last clip is not flush to the frame. */
const FIT_PADDING_PX = 24;

export function zoomToPixelsPerSecond(zoom: number): number {
  return ZOOM_UNIT_PPS * Math.pow(ZOOM_BASE, zoom);
}

function pixelsPerSecondToZoom(pps: number): number {
  return Math.log(pps / ZOOM_UNIT_PPS) / Math.log(ZOOM_BASE);
}

/**
 * The zoom level at which `spanSec` fills `widthPx`, or null when that cannot be answered.
 *
 * Null rather than a number for a zero-width pane or an empty ruler: the arithmetic gives -Infinity
 * there, and `NaN` slips straight through the store's 2..200 clamp and blanks the scale.
 */
export function zoomToFitSpan(widthPx: number, spanSec: number): number | null {
  if (!(widthPx > FIT_PADDING_PX) || !(spanSec > 0)) return null;
  const zoom = pixelsPerSecondToZoom((widthPx - FIT_PADDING_PX) / spanSec);
  return Number.isFinite(zoom) ? Math.round(zoom) : null;
}

/* ════════════════════════════════════════════════════════════════════════════════════════════
 * TỰ VỪA KHUNG KHI TƯ LIỆU MỚI VÀO — mũi UX-THAO-TÁC, 30/08/2026
 * ════════════════════════════════════════════════════════════════════════════════════════════
 *
 * VÌ SAO CÓ HÀM NÀY, THAY VÌ VÀI DÒNG `if` TRONG `Timeline.tsx`: §I-bis 15/16 — jsdom KHÔNG chạy
 * layout, nên một gate dựng cả `<Timeline>` sẽ thấy `clientWidth = 0` và nhánh tự-vừa-khung
 * KHÔNG BAO GIỜ chạy; gate ấy sẽ XANH kể cả khi luật bị xoá sạch. Tách quyết định ra một hàm
 * THUẦN thì gate đo đúng cái luật, còn `Timeline.tsx` chỉ còn việc đưa số đo vào và ghi kết quả.
 * Đây cũng là lý do `zoomToFitSpan` từng được kéo về file này: một đáp án, nhiều người gọi.
 *
 * BỆNH ĐANG CHỮA, ĐO 30/08 TRÊN CHROME THẬT (dev server, cửa sổ 1440×900):
 *   · thả 3 video 6,016 s vào bản cài mới (zoom mặc định 40 ⇒ 0,681 px/s) → mỗi clip đáng 4,1 px;
 *     thẻ clip có bề rộng tối thiểu nên ba thẻ CHỒNG LÊN NHAU ở x = 160 / 164 / 168, thước trải
 *     5 phút cho 18 giây tư liệu. Không đọc được tên clip, không đặt được đầu đọc, tay trim
 *     3,2 px. Phải tự tìm nút VỪA KHUNG trước khi làm được bất cứ việc gì.
 *   · chiều ngược: `timelineZoom` là thiết lập NHỚ THEO MÁY, nên buổi sau mở ra với zoom của lô
 *     trước — lần này clip tràn ra ngoài khung. Một con số nhớ theo máy không thể đúng cho một
 *     tư liệu nó chưa từng thấy.
 *
 * LUẬT: tự vừa khung CHO TỚI KHI người dùng tự đổi zoom lần đầu trong dự án này, rồi im hẳn.
 * Nạp lần lượt nhiều file thì mỗi lần đều vừa khung (thước dài ra sau mỗi file); nhưng vừa phóng
 * to để tỉa một khớp cắt xong thì không cú thả nào được kéo tầm nhìn về nữa.
 *
 * CÁCH BIẾT «người dùng tự đổi» mà KHÔNG thêm cờ vào store (mũi này không đụng store): nhớ lại
 * đúng con số mà chính luật này vừa ghi. Zoom hiện tại khác con số ấy ⇒ nó đến từ cửa khác
 * (thanh trượt, nút ±, nút VỪA KHUNG, Shift+Z, ⌘+lăn) ⇒ nhả quyền.
 */
export interface TinhHinhVuaKhung {
  /** Dự án đang có tư liệu hay không (có segment, hoặc đã biết độ dài video). */
  coTuLieu: boolean;
  /** Bề rộng ĐO ĐƯỢC của khung cuộn timeline, px. 0 nghĩa là chưa đo — chưa có gì để vừa. */
  beRongKhung: number;
  /** Độ dài thước hiện tại, giây — CHÍNH con số nút VỪA KHUNG dùng. */
  rulerSec: number;
  /** Zoom đang có trong store. */
  zoomHienTai: number;
  /** Con số mà luật này ghi lần gần nhất; null khi chưa ghi lần nào trong dự án này. */
  zoomTaVuaGhi: number | null;
  /** Còn quyền tự vừa khung không (false sau khi người dùng tự đổi zoom). */
  conDuocTuVua: boolean;
  /**
   * DẤU VÂN TAY CỦA TƯ LIỆU ĐANG CÓ — «những file nào, mỗi file dài bao nhiêu».
   *
   * VÌ SAO PHẢI CÓ NÓ (mũi SỬA-TRIM 04/09 chiều, nửa còn lại của lỗi ① Đại ca báo: «thu gọn
   * đoạn video 1 xong nó TỰ ĐỘNG BUNG RA LẠI, và nhảy thanh timeline tùm lum chỗ»).
   *
   * NGUYÊN NHÂN THẬT, ĐO ĐƯỢC (jsdom, khung 1400 px, hai nguồn 120 s + 90 s, zoom tự vừa khung
   * = 82 ⇒ 6,453 px/s):
   *   · kéo mép phải clip 1 vào trong 20 s ⇒ thẻ được vẽ 645 px trong lúc kéo — ĐÚNG.
   *   · thả tay: store ghi đúng (endTime 120 → 100). Nhưng `rulerDuration` tụt 210 → 190 s, mà
   *     luật này lại nhận `rulerSec` làm CÒ SÚNG, nên nó vừa khung LẠI: zoom 82 → 84, pps tăng
   *     **11,3 %**, và thẻ được vẽ lại **718 px**. Tức 73 trên 129 px vừa cắt được TRẢ VỀ — mắt
   *     thấy đúng chữ «bung ra lại» — còn hàng thước, đầu đọc và mọi clip khác dời chỗ theo:
   *     «nhảy tùm lum».
   *
   * `rulerSec` là CÁI ĐỂ VỪA, không phải cái để BIẾT KHI NÀO CẦN VỪA. Nó đổi theo mọi cú trim,
   * xoá, dời clip, kéo overlay — tức luật «tự vừa khung khi tư liệu mới vào» đang nổ sau mỗi
   * thao tác dựng. Cò súng đúng là TƯ LIỆU: một file được thêm, hoặc một `ffprobe` vừa trả về
   * độ dài thật. Cả hai đổi dấu vân tay này; không thao tác dựng nào đổi nó.
   */
  dauVetTuLieu: string;
  /** Dấu vân tay của lô mà luật này đã vừa khung cho; null khi chưa vừa lần nào. */
  dauVetDaVua: string | null;
}

export interface QuyetDinhVuaKhung {
  /** Zoom cần ghi vào store, hoặc null khi không ghi gì lượt này. */
  zoomMoi: number | null;
  /** Quyền tự vừa khung SAU lượt này. */
  conDuocTuVua: boolean;
  /** Con số ghi-lần-cuối SAU lượt này. */
  zoomTaVuaGhi: number | null;
  /** Dấu vân tay đã-vừa-khung SAU lượt này. */
  dauVetDaVua: string | null;
}

export function quyetDinhTuVuaKhung(t: TinhHinhVuaKhung): QuyetDinhVuaKhung {
  /* Dự án rỗng trở lại (đóng hết nguồn, mở phiên mới) — NẠP LẠI quyền cho lô sau. Không có nhánh
     này thì đúng một lần dùng tay ở dự án A tắt luôn tự-vừa-khung của mọi dự án về sau, vì cả
     component lẫn store đều không unmount giữa hai lô. */
  if (!t.coTuLieu) {
    return { zoomMoi: null, conDuocTuVua: true, zoomTaVuaGhi: null, dauVetDaVua: null };
  }

  /* Zoom lệch khỏi con số ta ghi ⇒ tay người dùng đã chạm vào. Nhả, và nhả VĨNH VIỄN cho dự án
     này. `zoomTaVuaGhi === null` (chưa ghi lần nào) KHÔNG tính là người dùng đổi — đó là lượt
     đầu tiên, zoom hiện tại chỉ là con số mặc định/nhớ-theo-máy mà luật này sinh ra để chữa. */
  const daBiNguoiDungDoi = t.zoomTaVuaGhi !== null && t.zoomTaVuaGhi !== t.zoomHienTai;
  const conQuyen = t.conDuocTuVua && !daBiNguoiDungDoi;
  if (!conQuyen) {
    return {
      zoomMoi: null,
      conDuocTuVua: false,
      zoomTaVuaGhi: t.zoomTaVuaGhi,
      dauVetDaVua: t.dauVetDaVua,
    };
  }

  /* KHÔNG CÓ TƯ LIỆU MỚI THÌ KHÔNG VỪA KHUNG — xem `dauVetTuLieu`. Đây là cái chốt biến luật
     này từ «vừa khung sau mỗi lần thước đổi độ dài» (tức sau mỗi cú trim/xoá/dời) trở lại đúng
     lời hứa của chính nó: «tự vừa khung KHI TƯ LIỆU MỚI VÀO». */
  if (t.dauVetDaVua !== null && t.dauVetDaVua === t.dauVetTuLieu) {
    return {
      zoomMoi: null,
      conDuocTuVua: true,
      zoomTaVuaGhi: t.zoomTaVuaGhi,
      dauVetDaVua: t.dauVetDaVua,
    };
  }

  // Chưa đo được khung (lượt vẽ đầu, hoặc jsdom) thì chưa có gì để vừa — giữ nguyên quyền, và
  // KHÔNG đóng dấu vân tay: lô này vẫn còn nợ một cú vừa khung.
  const vua = zoomToFitSpan(t.beRongKhung, t.rulerSec);
  if (vua === null) {
    return {
      zoomMoi: null,
      conDuocTuVua: true,
      zoomTaVuaGhi: t.zoomTaVuaGhi,
      dauVetDaVua: t.dauVetDaVua,
    };
  }
  /* KẸP VỀ ĐÚNG DẢI MÀ STORE KẸP (`setTimelineZoom`: 2…200). Không có dòng này thì một master
     bốn tiếng cho ra zoom < 2, store kẹp về 2, và lượt sau luật thấy `zoomTaVuaGhi` (1) ≠
     `zoomHienTai` (2) rồi KẾT LUẬN SAI là «người dùng vừa đổi zoom» — tự nhả quyền, im lặng,
     không ai biết. Ghi đúng con số store sẽ giữ thì hai bên không bao giờ lệch. */
  const zoom = Math.max(2, Math.min(200, vua));
  /* Đóng dấu vân tay KỂ CẢ khi không phải ghi gì: lô này đã được vừa khung xong (zoom sẵn đúng
     rồi), nên cú trim tiếp theo không được coi là «tư liệu mới» chỉ vì thước ngắn đi. */
  if (zoom === t.zoomHienTai) {
    return {
      zoomMoi: null,
      conDuocTuVua: true,
      zoomTaVuaGhi: t.zoomTaVuaGhi,
      dauVetDaVua: t.dauVetTuLieu,
    };
  }
  return { zoomMoi: zoom, conDuocTuVua: true, zoomTaVuaGhi: zoom, dauVetDaVua: t.dauVetTuLieu };
}

/* ════════════════════════════════════════════════════════════════════════════════════════════
 * ĐIỂM NEO KHI PHÓNG TO / THU NHỎ — mũi SỬA-TRIM, 04/09/2026 chiều (lỗi ② của Đại ca)
 * ════════════════════════════════════════════════════════════════════════════════════════════
 *
 * LỜI ĐẠI CA: «cầm chỉnh kéo dãn hiển thị dài ngắn của timeline thì QUÁ NHẠY, nó nhảy tùm lum
 * lên rất khó chịu».
 *
 * HAI BỆNH RIÊNG BIỆT, ĐO ĐƯỢC, VÀ CHỈ MỘT TRONG HAI LÀ «NHẠY»:
 *
 * ① ĐỘ NHẠY. Đường cong zoom vốn ĐÃ là hàm mũ (xem đầu file):
 *
 *        pps(z) = ZOOM_UNIT_PPS · ZOOM_BASE^z          (0,08 · 1,055^z)
 *        ⇒ mỗi ĐƠN VỊ z nhân pps thêm 5,5 %;  +13 đơn vị = ×2 ;  −13 đơn vị = ÷2
 *
 *    Cái sai không nằm ở đường cong mà ở HỆ SỐ TRUYỀN của thanh trượt. `<input type=range>`
 *    trải thẳng (max−min) đơn vị lên bề rộng rãnh, nên:
 *
 *        hệ số phóng MỖI PIXEL CHUỘT = ZOOM_BASE ^ ((max − min) / bề rộng rãnh)
 *
 *    Thanh cũ: min 2, max 200, rãnh `w-24` = 96 px ⇒ 2,06 đơn vị/px ⇒ 1,055^2,06 = **+11,7 %
 *    mỗi pixel**. Một cái rung tay 3 px đổi thang đo 39 %. Đó là con số «quá nhạy».
 *
 * ② NHẢY TÙM LUM. Đổi `pixelsPerSecond` mà giữ nguyên `scrollLeft` là giữ nguyên PIXEL và vứt
 *    GIÂY: giây nằm ở mép trái khung nhìn nhảy sang chỗ khác, nên mọi clip trượt ngang màn hình
 *    dù không clip nào bị dời. Đây mới là thứ làm chóng mặt, và nó xảy ra ở CẢ SÁU cửa đổi zoom
 *    (thanh trượt, hai nút ±, ⌘+lăn, Shift+Z, nút VỪA KHUNG, luật tự-vừa-khung).
 *
 * VÌ SAO NEO ĐẶT Ở `pixelsPerSecond` CHỨ KHÔNG ĐẶT Ở TỪNG CỬA: sáu cửa là sáu chỗ tính, và sáu
 * chỗ tính thì sẽ lệch nhau (bài học `bladeCutSnap`). `pixelsPerSecond` là nơi DUY NHẤT mọi cửa
 * ấy hợp lưu, nên một hiệu ứng canh ở đó phủ hết sáu cửa bằng một luật.
 *
 * NEO LÀ GÌ, VÀ VÌ SAO KHÔNG PHẢI CON TRỎ: neo là **đầu đọc (REC) khi nó đang ở trong khung
 * nhìn, không thì là GIÂY CHÍNH GIỮA khung**. Con trỏ chuột nghe hấp dẫn (mọi NLE neo ⌘+lăn vào
 * con trỏ) nhưng nó chỉ có toạ độ thời gian ở ĐÚNG MỘT trong sáu cửa: kéo thanh trượt hay bấm ±
 * thì con trỏ đang nằm trên thanh công cụ, cách làn clip cả trăm pixel — neo vào nó là neo vào
 * một con số bịa. Đầu đọc thì luôn có nghĩa: nó chính là chỗ người dựng vừa đặt để soi mối cắt,
 * và giữ nó đứng yên là giữ đúng thứ họ đang nhìn. Khi đầu đọc ở ngoài khung thì thứ họ đang
 * nhìn là cái nằm giữa khung — nên đó là neo dự bị.
 */
export interface TinhHinhNeoZoom {
  /** px/giây TRƯỚC cú đổi zoom. */
  ppsCu: number;
  /** px/giây SAU cú đổi zoom. */
  ppsMoi: number;
  /** `scrollLeft` hiện tại của khung cuộn timeline, px. */
  scrollLeftPx: number;
  /** Bề rộng ĐO ĐƯỢC của khung cuộn, px. 0 = chưa đo ⇒ không neo được. */
  beRongKhung: number;
  /** Bề rộng NỘI DUNG (cả thước) SAU khi đổi thang đo, px — trần cuộn thật. */
  beRongNoiDung: number;
  /** Vị trí đầu đọc, giây. */
  playheadSec: number;
  /**
   * NEO ƯU TIÊN = CON TRỎ CHUỘT (mũi THAY-KHỐI 06/09, theo designcombo react-video-editor
   * `timeline.tsx` handleWheel «zoom-to-point: keep the content under the cursor at the same
   * screen position»). Chỉ cửa ⌘+lăn ghi được nó — cửa duy nhất trong sáu cửa mà con trỏ có toạ
   * độ thời gian thật (lý lẽ ở khối chú thích trên). `sec` = giây dưới con trỏ lúc lăn, `lechPx` =
   * con trỏ cách mép trái khung bao nhiêu px layout. Null/thiếu ⇒ neo REC-hoặc-giữa-khung như cũ.
   */
  neoConTro?: { sec: number; lechPx: number } | null;
}

export interface QuyetDinhNeoZoom {
  /** `scrollLeft` phải đặt lại thành con số này. */
  scrollLeftMoi: number;
  /** Giây được giữ đứng yên — gate in ra để nói rõ ai làm neo. */
  neoSec: number;
}

/**
 * `scrollLeft` mới để GIÂY LÀM NEO ở nguyên chỗ cũ trên màn hình.
 *
 *     traiSec  = scrollLeft / ppsCu
 *     phaiSec  = (scrollLeft + beRongKhung) / ppsCu
 *     neoSec   = playhead ∈ [traiSec, phaiSec] ? playhead : (traiSec + phaiSec) / 2
 *     lechPx   = neoSec · ppsCu − scrollLeft            (neo cách mép trái khung bao nhiêu px)
 *     scrollLeftMoi = neoSec · ppsMoi − lechPx          (giữ nguyên đúng khoảng cách ấy)
 *     rồi KẸP vào [0, beRongNoiDung − beRongKhung]
 *
 * Kẹp vì neo là một lời hứa CÓ ĐIỀU KIỆN: không giữ được một mốc ở giữa màn hình khi nó nằm cách
 * đuôi nội dung chưa tới nửa khung — trình duyệt tự kẹp mọi phép gán `scrollLeft` đúng như vậy, và
 * một hàm thuần nói khác trình duyệt là một hàm gate đo được còn màn hình thì không.
 *
 * Trả null khi không có gì để neo: chưa đo được khung, pps không hợp lệ, hoặc thang đo không đổi.
 */
export function neoKhiPhongTo(t: TinhHinhNeoZoom): QuyetDinhNeoZoom | null {
  if (!(t.beRongKhung > 0)) return null;
  if (!(t.ppsCu > 0) || !(t.ppsMoi > 0)) return null;
  if (!Number.isFinite(t.ppsCu) || !Number.isFinite(t.ppsMoi)) return null;
  if (t.ppsCu === t.ppsMoi) return null;

  const scrollLeft = Math.max(0, t.scrollLeftPx);
  const traiSec = scrollLeft / t.ppsCu;
  const phaiSec = (scrollLeft + t.beRongKhung) / t.ppsCu;
  const playhead = Number.isFinite(t.playheadSec) ? t.playheadSec : 0;
  // Con trỏ chỉ được làm neo khi nó thật sự nằm TRONG khung (lechPx ∈ [0, bề rộng]) — một toạ độ
  // ngoài khung là con số bịa, và neo vào nó là kéo cả timeline đi theo một chỗ không ai nhìn.
  const conTro = t.neoConTro;
  const coConTro =
    conTro != null &&
    Number.isFinite(conTro.sec) &&
    Number.isFinite(conTro.lechPx) &&
    conTro.lechPx >= 0 &&
    conTro.lechPx <= t.beRongKhung;
  const neoSec = coConTro
    ? conTro.sec
    : playhead >= traiSec && playhead <= phaiSec
      ? playhead
      : (traiSec + phaiSec) / 2;

  const lechPx = coConTro ? conTro.lechPx : neoSec * t.ppsCu - scrollLeft;
  const tranCuon = Math.max(0, t.beRongNoiDung - t.beRongKhung);
  const muon = neoSec * t.ppsMoi - lechPx;
  return { scrollLeftMoi: Math.max(0, Math.min(tranCuon, muon)), neoSec };
}

/* ════════════════════════════════════════════════════════════════════════════════════════════
 * DẢI CỦA THANH TRƯỢT ZOOM — hẹp lại đúng phần DÙNG ĐƯỢC, để hạ hệ số truyền
 * ════════════════════════════════════════════════════════════════════════════════════════════
 *
 * Xem công thức ① ở trên: hệ số truyền chỉ có hai đòn bẩy — NỚI RÃNH hoặc HẸP DẢI. Rãnh nằm
 * trong một thanh công cụ đã chật (`w-24` → `w-40` là tất cả chỗ còn lại), nên phần lớn phải đến
 * từ dải. Và dải 2…200 thì phần lớn là **hành trình chết**:
 *
 *   · z = 2   ⇒ 0,089 px/s — thước tối thiểu 60 s vẽ ra 5 px. Không ai làm việc ở đây.
 *   · z = 200 ⇒ 3 548 px/s — một khung hình 30 fps rộng 118 px. Quá xa mức cần để bắt khung.
 *
 * DẢI THẬT là từ «cả dự án vừa khung» (dưới đó chỉ còn khoảng trắng) tới «thấy được từng khung
 * hình» (trên đó không thêm được thông tin nào):
 *
 *   · SÀN  = `zoomToFitSpan(bề rộng khung, thước)` — CHÍNH con số nút VỪA KHUNG cho ra, nên hai
 *     đầu thanh trượt và nút VỪA KHUNG không thể nói hai kiểu khác nhau.
 *   · TRẦN = `ZOOM_KHUNG_HINH` = 154 ⇒ 0,08·1,055^154 ≈ 305 px/s ⇒ một khung 30 fps ≈ 10 px:
 *     vừa đủ để đặt mép trim lên đúng một khung, không thừa.
 *
 * VÀ THANH TRƯỢT KHÔNG BAO GIỜ ĐƯỢC NÓI DỐI VỀ CON SỐ NÓ ĐANG GIỮ: `zoomHienTai` có thể nằm
 * ngoài dải ấy (⌘+lăn đẩy quá trần, master 4 tiếng bị store kẹp về 2), nên hai đầu luôn được nới
 * ra ôm lấy nó — núm nằm đúng chỗ, chỉ là dải hôm nay rộng hơn.
 *
 * Đo trên dự án 210 s, khung 1400 px: sàn 81, trần 154 ⇒ 73 đơn vị trên rãnh 160 px = 0,456
 * đơn vị/px ⇒ **+2,5 % mỗi pixel** (cũ: +11,7 %). Master 4 tiếng: sàn 2 ⇒ +5,1 %/px.
 */
export const ZOOM_KHUNG_HINH = 154;

/* ════════════════════════════════════════════════════════════════════════════════════════════
 * BƯỚC ZOOM CHO MỘT SỰ KIỆN ⌘+LĂN — theo quãng lăn thật, không theo dấu (mũi THAY-KHỐI 06/09)
 * ════════════════════════════════════════════════════════════════════════════════════════════
 *
 * Cũ: `timelineZoom − sign(deltaY) · 6` — mọi sự kiện lăn đều đáng 6 đơn vị = ×1,38 thang đo,
 * bất kể đó là một nấc bánh xe hay một trong ba mươi sự kiện nhỏ của một cú pinch trackpad
 * (Chrome/WebKit dịch pinch thành `wheel` + `ctrlKey` với `deltaY` LẺ, cỡ ±0,5…±5 mỗi sự kiện).
 * Pinch nhẹ vì thế nhảy từ «cả dự án» tới «từng khung hình» trong nửa giây.
 *
 * Tham chiếu: designcombo react-video-editor `timeline.tsx` handleWheel —
 *     isTouchScale = floor(deltaY) !== ceil(deltaY)      (deltaY lẻ ⇒ pinch trackpad)
 *     speed = isTouchScale ? 0.99 : 0.998 ; newZoom = oldZoom · speed ** deltaY
 * Thang đo của ta đã là mũ (`pps = 0,08 · 1,055^z`), nên «nhân speed^deltaY» quy về CỘNG
 * `deltaY · ln(speed)/ln(1,055)` đơn vị zoom: bánh xe −0,037 đơn vị/px lăn, pinch −0,187. Một nấc
 * bánh xe Chrome/mac (deltaY ≈ 100) ⇒ ≈ 3,7 đơn vị (×1,22) thay vì 6; một sự kiện pinch deltaY 2
 * ⇒ 0,37 ⇒ làm tròn về 1 đơn vị (×1,055) — là mức mịn nhất mà `timelineZoom` nguyên còn cho.
 *
 * Kẹp mỗi sự kiện trong ±`BUOC_LAN_TOI_DA` (= 6, đúng nấc nút ±) để một cú lăn quán tính mạnh
 * không ném thang đo đi cả dải; và không bao giờ trả 0 cho một `deltaY` khác 0 — người lăn phải
 * thấy gì đó xảy ra.
 */
/**
 * MỘT NẤC ZOOM CỦA MỘT CÚ BẤM — nguồn DUY NHẤT của con số 6 (mũi CHỌN-VÀ-PHÍM, 12/09).
 *
 * Trước mũi này số 6 nằm ở BA chỗ: hằng `BUOC_LAN_TOI_DA` dưới đây và hai literal `− 6` / `+ 6`
 * viết thẳng vào `onClick` của hai nút ± trên thanh công cụ timeline. Thêm hai phím `=` / `−`
 * theo kiểu chép tiếp là năm vật cùng mang một sự thật — đúng cái luật «có mấy vật cùng mang sự
 * thật này? hơn một là đi sửa gốc» cấm. Nay ba cửa bấm (hai nút + hai phím) và trần của một sự
 * kiện ⌘+lăn cùng đọc ĐÚNG một hằng, nên phím và nút không bao giờ lệch nấc được nữa.
 *
 * 6 đơn vị trên thang `pps = 0,08 · 1,055^z` = ×1,379, tức +37,9 % mỗi cú bấm.
 */
export const BUOC_ZOOM_NUT = 6;

export const BUOC_LAN_TOI_DA = BUOC_ZOOM_NUT;

export function buocZoomTheoLan(deltaY: number): number {
  if (!Number.isFinite(deltaY) || deltaY === 0) return 0;
  const pinch = Math.floor(deltaY) !== Math.ceil(deltaY);
  const heSo = pinch ? 0.99 : 0.998;
  // ln(heSo) < 0: lăn xuống (deltaY > 0) là thu nhỏ, đúng chiều cũ (`− sign(deltaY) · 6`).
  const buoc = (Math.log(heSo) / Math.log(ZOOM_BASE)) * deltaY;
  const kep = Math.max(-BUOC_LAN_TOI_DA, Math.min(BUOC_LAN_TOI_DA, buoc));
  return Math.abs(kep) < 1 ? Math.sign(kep) : Math.round(kep);
}

export function daiThanhZoom(
  beRongKhung: number,
  rulerSec: number,
  zoomHienTai: number,
): { min: number; max: number } {
  const vua = zoomToFitSpan(beRongKhung, rulerSec);
  const san = Math.max(2, Math.min(200, vua ?? 2));
  const hienTai = Number.isFinite(zoomHienTai) ? zoomHienTai : san;
  return {
    min: Math.min(san, hienTai),
    max: Math.max(ZOOM_KHUNG_HINH, hienTai, Math.min(san, hienTai) + 1),
  };
}

/* ════════════════════════════════════════════════════════════════════════════════════════════
 * THƯỚC THÍCH NGHI VÀ BỐN MỨC ZOOM NGỮ NGHĨA — mũi TIMELINE-REDESIGN vùng C, 08/09/2026
 * Luật: zoom đổi LƯỢNG THÔNG TIN; khoảng vạch tự thích nghi, chữ KHÔNG được chồng nhau.
 * ════════════════════════════════════════════════════════════════════════════════════════════
 *
 * BỆNH CỦA BẢN CŨ, ĐỌC ĐƯỢC TRONG CHÍNH MÃ NÓ. `Timeline.tsx` chọn bước thước bằng
 *
 *     TICK_LADDER.find((step) => step * pps >= TICK_TARGET_PX)      // TICK_TARGET_PX = 96
 *
 * — MỘT con số 96 cho MỌI dạng nhãn. Nhưng nhãn KHÔNG cùng bề rộng: `0:00:30` là 7 ký tự,
 * `0:00:02.50` là 10, và một dự án dài hơn 10 giờ in `10:00:00` là 8. Chú thích cạnh con số ấy
 * còn khai «~57 px in Geist Mono» — mà `--font-mono` của `index.css:359` từ lâu đã là
 * `ui-monospace, 'SF Mono', …`, không còn Geist Mono nào. Tức 96 là một con số ĐO CHO MỘT PHÔNG
 * KHÔNG CÒN DÙNG, áp cho MỘT DẠNG NHÃN trong khi mã in ra ba dạng. Nó đủ rộng nên chưa vỡ ra
 * mắt, nhưng nó không phải một phép bảo đảm — chỉ là một khoảng dư may mắn.
 *
 * LUẬT MỚI: bề rộng cần có được TÍNH TỪ CHÍNH CHUỖI SẼ IN RA, không từ một hằng số:
 *
 *     canPx(bước) = LE_NHAN_THUOC_PX + độ_dài(nhãn của mốc XA NHẤT trên thước) · PX_MOI_KY_TU_MONO_SM
 *
 * `PX_MOI_KY_TU_MONO_SM` là một SỐ ĐO, không phải một ước lượng. Advance của phông được ĐỌC THẲNG TỪ
 * FILE PHÔNG trên máy này (bảng `hmtx`/`head` của `/System/Library/Fonts/SFNSMono.ttf`, 08/09):
 * 1266 / 2048 unitsPerEm = **0,6182 em** — `ui-monospace` trên macOS phân giải ra chính nó.
 * (Menlo, phông kế tiếp trong dãy `--font-mono`, đo được 1233/2048 = 0,6021 em — hẹp hơn, nên
 * lấy số của SF Mono là lấy số RỘNG HƠN, tức nghiêng về phía an toàn.)
 * Token `text-mono-sm` (`index.css:669`) đặt `font-size: 11px` + `letter-spacing: 0.01em`
 * ⇒ 11 × (0,6182 + 0,01) = 6,91 px mỗi ký tự. `H:MM:SS` = 7 ký tự = 48,4 px, KHÔNG phải 57.
 *
 * ĐỪNG ĐO CON SỐ NÀY BẰNG `getBoundingClientRect` TRONG MỘT TRÌNH DUYỆT LẠ. Đã thử 08/09 trong
 * ô duyệt của bàn làm việc: nó trả 4,71 px/ký tự — và cùng ô ấy đo Menlo ra 0,4214 em, Arial ra
 * 0,389 em, tức MỌI phông đều hẹp đi cùng một tỉ lệ vì môi trường ấy không có phông hệ thống và
 * thay bằng một phông khác. Một số đo từ một môi trường không có phông là một số đo về môi
 * trường ấy, không phải về app. File phông thì không nói dối.
 *
 * AND THE LABEL IS TAKEN AT THE FURTHEST MARK, not at 0: only the end of the ruler shows whether the
 * label jumps from `9:59:59` to `10:00:00`. Taking it at 0 measures the SHORTEST label and promises
 * space for the LONGEST — a ruler built from the formula of the thing it measures
 * (`docs/BAY-FAST-CUT.md` §C-47).
 *
 * ═══ VÌ SAO KHÔNG GIẢ ĐỊNH 30 fps (và luật N-quater-4 «tra được thì chặn, không tra
 * được thì ghi sổ, ĐỪNG BỊA») ═══
 *
 * Bậc thang «khung hình» CHỈ tồn tại khi engine đã probe ra fps thật
 * (`probe.streams[video].fps`, giải từ `r_frame_rate`). Không có fps ⇒ KHÔNG có nấc khung hình,
 * thước dừng ở nấc phần-giây. Bịa 30 fps ở đây là in ra `0:00:02:14` cho một nguồn 24 fps —
 * một con số SAI mà trông y hệt một con số đúng, và người dựng sẽ đặt mối cắt theo nó.
 *
 * NGƯỠNG «ĐÃ Ở MỨC KHUNG HÌNH» KHÔNG PHẢI SỐ MỚI: nó là chính lý lẽ đã viết cho
 * `ZOOM_KHUNG_HINH` ở trên — «một khung 30 fps ≈ 10 px: vừa đủ để đặt mép trim lên đúng một
 * khung». Viết lại thành điều kiện phụ thuộc fps: `pps / fps ≥ 10`. Ở 30 fps nó tái tạo đúng
 * `ZOOM_KHUNG_HINH`; ở 60 fps nó đòi zoom cao gấp đôi, đúng như phải thế.
 */

/** Bề rộng một ký tự của token `text-mono-sm`. Xem khối trên về nguồn gốc 6,91. */
export const PX_MOI_KY_TU_MONO_SM = 6.92;

/**
 * Lề của một ô nhãn thước: `pl-1.5` (6 px) của ô tick trong `Timeline.tsx` + 6 px khe thở giữa
 * đuôi nhãn này và vạch kế tiếp. Đổi `pl-1.5` mà quên con số này thì gate thước bắt được — nó
 * đọc lớp `pl-*` THẬT trên DOM chứ không hỏi hằng này.
 */
export const LE_NHAN_THUOC_PX = 12;

/** Một khung hình phải rộng bằng này thì thước mới được chuyển sang nhãn khung. Xem khối trên. */
export const PX_MOI_KHUNG_TOI_THIEU = 10;

/** Vạch PHỤ (không nhãn) hẹp hơn ngần này thì thành hoa văn, không còn là mốc đo. */
const KHE_VACH_PHU_PX = 8;

/** Bậc thang bước thước theo GIÂY. Nhãn `H:MM:SS`. */
const THANG_GIAY = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600];

/** Bậc thang DƯỚI một giây. Nhãn `H:MM:SS.s` / `H:MM:SS.ss` — số chữ số lẻ tính từ chính bước. */
const THANG_DUOI_GIAY = [0.1, 0.2, 0.25, 0.5];

/** Bậc thang theo KHUNG HÌNH (bội số khung). Nhãn `H:MM:SS:FF`. Chỉ dùng khi biết fps thật. */
const THANG_KHUNG = [1, 2, 5, 10, 15, 30, 60, 120];

/**
 * Bốn mức, ranh giới theo nhãn thước người dựng đọc được (không phải số tự nghĩ):
 *   · `xa`     — bước ≥ 30 s   (nhãn 0:00 / 0:30 / 1:00)
 *   · `thuong` — 1 s ≤ bước < 30 s (nhãn 0:00 / 0:05 / 0:10)
 *   · `gan`    — bước < 1 s    (nhãn 00:02.0 / 00:02.5)
 *   · `khung`  — bước tính bằng khung hình (nhãn khung / timecode)
 *
 * Mức được suy RA TỪ bước thước chứ không tính song song bằng một dải ngưỡng riêng: hai đường
 * tính cùng một thứ là hai chỗ để lệch nhau (bài học `bladeCutSnap` / `zoomToFitSpan`).
 */
export type MucZoom = 'xa' | 'thuong' | 'gan' | 'khung';

export interface BuocThuoc {
  /** Khoảng cách giữa hai vạch CHÍNH (có nhãn), giây. */
  buocGiay: number;
  /** Khoảng cách giữa hai vạch PHỤ (không nhãn), giây. 0 = lượt này không vẽ vạch phụ. */
  buocPhuGiay: number;
  /** Số chữ số lẻ của nhãn khi in theo giây. Bỏ qua khi `theoKhung`. */
  soLe: number;
  /** Nhãn in dạng `H:MM:SS:FF` theo fps thật. */
  theoKhung: boolean;
  muc: MucZoom;
}

/** Số chữ số lẻ đủ để hai nhãn cạnh nhau KHÁC nhau — 0,25 cần 2, 0,1 chỉ cần 1. */
function soLeCuaBuoc(buocGiay: number): number {
  if (buocGiay >= 1) return 0;
  return Math.abs(buocGiay * 10 - Math.round(buocGiay * 10)) < 1e-9 ? 1 : 2;
}

/**
 * `H:MM:SS:FF` — nghịch đảo ĐÚNG của nhánh SMPTE trong `core/timecode.ts` `parseTimecode`
 * (`h*3600 + m*60 + s + f/fps`, không drop-frame). Gate thước quay vòng chính cặp ấy: parse
 * chuỗi này lại phải ra đúng giây đã đưa vào, nên hai bên không thể trôi khỏi nhau trong im lặng.
 *
 * fps lẻ (29,97) vẫn chạy: phần khung được làm tròn theo fps THẬT, và khi nó tràn lên `round(fps)`
 * thì cộng sang giây — không có nhánh này thì `0:00:02:30` xuất hiện trên nguồn 29,97 fps.
 */
export function nhanKhungHinh(sec: number, fps: number): string {
  const total = Number.isFinite(sec) && sec > 0 ? sec : 0;
  const tran = Math.max(1, Math.round(fps));
  let giay = Math.floor(total + 1e-9);
  let khung = Math.round((total - giay) * fps);
  if (khung >= tran) {
    khung -= tran;
    giay += 1;
  }
  const pad = (n: number) => String(n).padStart(2, '0');
  const h = Math.floor(giay / 3600);
  const m = Math.floor((giay % 3600) / 60);
  const s = giay % 60;
  return `${h}:${pad(m)}:${pad(s)}:${pad(khung)}`;
}

/** Nhãn của MỘT mốc thước, theo dạng mà `chonBuocThuoc` vừa chọn. */
export function nhanThuoc(sec: number, buoc: BuocThuoc, fps: number | null): string {
  if (buoc.theoKhung && fps && fps > 0) return nhanKhungHinh(sec, fps);
  return dinhDangGiay(sec, buoc.soLe);
}

/**
 * `H:MM:SS[.f…]` — GỌI THẲNG `core/timecode.ts` `formatTimecode`, không chép lại phép của nó.
 *
 * Nó là hàm mà cả app đã in mốc thời gian bằng (`csvService.formatSecondsToTimecode` chỉ là một
 * lớp bọc mỏng của chính nó), và nó đã mang sẵn bản vá «làm tròn MỘT LẦN trên thang đã nhân» —
 * bản chép tay ở đây sẽ là chỗ để lỗi 12,999 → «0:00:12.100» sống lại ở riêng hàng thước.
 * `core/timecode.ts` không import gì cả nên nó không kéo theo cây phụ thuộc nào.
 */
function dinhDangGiay(sec: number, soLe: number): string {
  return formatTimecode(sec, soLe);
}

/** Bề rộng tối thiểu một ô nhãn phải có, px — tính từ CHÍNH chuỗi sẽ in ra. */
function canPx(nhan: string): number {
  return LE_NHAN_THUOC_PX + nhan.length * PX_MOI_KY_TU_MONO_SM;
}

/**
 * Bước thước thích nghi cho một thang đo.
 *
 * @param pps      px mỗi giây đang vẽ.
 * @param fps      fps THẬT của nguồn đang xem, hoặc null khi chưa probe được (⇒ không có nấc khung).
 * @param rulerSec độ dài thước, giây — dùng để lấy nhãn DÀI NHẤT sẽ in ra (xem khối chú thích).
 */
export function chonBuocThuoc(pps: number, fps: number | null, rulerSec: number): BuocThuoc {
  const thang = Number.isFinite(pps) && pps > 0 ? pps : 0;
  const dai = Number.isFinite(rulerSec) && rulerSec > 0 ? rulerSec : 0;
  const coFps = fps != null && Number.isFinite(fps) && fps > 0;

  /* NẤC KHUNG HÌNH — chỉ mở khi CÓ fps thật VÀ một khung đã đủ rộng để bấm vào (xem
     `PX_MOI_KHUNG_TOI_THIEU`). Hai điều kiện, không phải một: fps mà zoom còn xa thì nhãn khung
     chỉ là ba chữ số nhảy loạn, không giúp đặt mối cắt. */
  if (coFps && thang / (fps as number) >= PX_MOI_KHUNG_TOI_THIEU) {
    const mauKhung: BuocThuoc = { buocGiay: 0, buocPhuGiay: 0, soLe: 0, theoKhung: true, muc: 'khung' };
    for (const soKhung of THANG_KHUNG) {
      const buocGiay = soKhung / (fps as number);
      const rong = buocGiay * thang;
      const mocCuoi = dai > 0 ? Math.floor(dai / buocGiay) * buocGiay : 0;
      if (rong >= canPx(nhanKhungHinh(mocCuoi, fps as number))) {
        const buocPhu = 1 / (fps as number);
        return {
          ...mauKhung,
          buocGiay,
          // Vạch phụ = ĐÚNG MỘT KHUNG. Đây là thứ làm cho «zoom rất gần» có nghĩa: mỗi vạch nhỏ
          // là một khung hình, nên mắt đọc được ranh giới khung mà không cần nhãn cho từng cái.
          buocPhuGiay: soKhung > 1 && buocPhu * thang >= KHE_VACH_PHU_PX ? buocPhu : 0,
        };
      }
    }
  }

  for (const buocGiay of [...THANG_DUOI_GIAY, ...THANG_GIAY]) {
    const soLe = soLeCuaBuoc(buocGiay);
    const rong = buocGiay * thang;
    const mocCuoi = dai > 0 ? Math.floor(dai / buocGiay) * buocGiay : 0;
    if (rong < canPx(dinhDangGiay(mocCuoi, soLe))) continue;
    return {
      buocGiay,
      buocPhuGiay: buocVachPhu(buocGiay, thang),
      soLe,
      theoKhung: false,
      muc: buocGiay < 1 ? 'gan' : buocGiay >= 30 ? 'xa' : 'thuong',
    };
  }

  const cuoi = THANG_GIAY[THANG_GIAY.length - 1];
  return { buocGiay: cuoi, buocPhuGiay: 0, soLe: 0, theoKhung: false, muc: 'xa' };
}

/** Vạch phụ chia bước chính thành 5 / 4 / 2 phần — phần đầu tiên còn đủ rộng để đọc được. */
function buocVachPhu(buocGiay: number, pps: number): number {
  for (const chia of [5, 4, 2]) {
    if ((buocGiay / chia) * pps >= KHE_VACH_PHU_PX) return buocGiay / chia;
  }
  return 0;
}
