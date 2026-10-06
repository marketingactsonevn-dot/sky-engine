import { bienSong, type SongCoDau } from '../../core/song';
/**
 * KHỐI AUDIO — CHIA BĂNG, VÀ BAO FADE ÁP LÊN SÓNG (mũi D, 08/09/2026).
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO FILE NÀY RA ĐỜI
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Khối audio có hai luật hình mà `SongVe.tsx` một mình không trả lời được:
 *
 *   · «waveform chiếm 70–80 % chiều cao khối audio» — đây là một con số HÌNH HỌC của cả KHỐI,
 *       không phải của cái `<svg>`. `SongVe` luôn vẽ kín hộp nó được giao (cột kịch trần chạm cả
 *       hai mép — `phanTramCot(1) = 100`), nên «70–80 %» chỉ có nghĩa khi có ai đó CHIA khối
 *       thành hàng đầu + băng sóng. Phép chia ấy là `chiaKhoiAudio()` dưới đây: một hàm THUẦN,
 *       gate đo được, thay cho ba con số CSS rải trong JSX mà không máy nào canh.
 *
 *   · «vẽ fade trực quan LÊN waveform» — cần một bao fade tính theo ĐÚNG cột mà sóng đang vẽ.
 *       `baoSongCoFade()` làm việc ấy.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * BA QUYẾT ĐỊNH, VÀ VÌ SAO
 * ══════════════════════════════════════════════════════════════════════════════════════════
 *   1. BAO FADE LẤY TỪ `core/nhacMoc.baoFade`, KHÔNG CHÉP LẠI CÔNG THỨC. Đây là bài học 04/09
 *      («lỗi ③ của Boss»): lane vẽ `?? 1` trong khi `musicSteps`, khung xem trước, bảng Nhạc và
 *      con dấu clip đều `?? 0` — hình hứa một giây fade mà file ra không có một phần nghìn giây
 *      nào. MỘT hàm cho cả tai lẫn mắt là cách DUY NHẤT hai thứ ấy không trôi xa nhau. Ở đây
 *      `vaoSec`/`raSec` cũng KHÔNG có mặc định 1 — vắng là 0, đúng như mọi người tiêu thụ khác.
 *
 *   2. BAO FADE ĐỌC Ở GIỮA CỘT, không ở mép trái. Một cột phủ `SONG_BAR_PX` px thời gian; lấy
 *      mép trái thì fade-ra đọc cao hơn sự thật ở cột cuối, lấy mép phải thì fade-vào đọc cao
 *      hơn ở cột đầu. Giữa cột là số không thiên vị bên nào, sai số tối đa nửa cột (2 px).
 *
 *   3. MẢNG TRẢ VỀ ĐÁNH SỐ TỪ 0, KHÔNG TỪ `k0`. Ở zoom kịch trần `k0` lên tới hàng trăm nghìn;
 *      một mảng dài `k0 + soDiem` là vài MB cấp phát lại mỗi lần Boss nhích tay nắm fade. Nên
 *      mảng chỉ dài đúng cửa sổ, và chỗ vẽ bù lại bằng một phép TỊNH TIẾN `k0 * SONG_PITCH_PX`
 *      trên trục x. Hằng số ấy được ghim bằng `dichCuaSoPx()` để chỗ vẽ không tự tính lấy.
 */
import { baoFade, type DaiNhacMoc } from '../../core/nhacMoc';
import { mocTraiCot, SONG_BAR_PX, SONG_INSET_PX } from '../../core/song';

/* ════════════════════════════════════════════════════════════════════════════════════════════
 * §1 · CHIA BĂNG CỦA MỘT KHỐI AUDIO
 * ════════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * Hàng đầu khối (`Clip 02 · AUDIO   Detached   🔊 •••`) không được thấp hơn ngần này.
 *
 * 14 px là chiều cao một dòng `text-label-xs` cộng nét bao — dưới ngưỡng ấy thì hàng đầu không
 * còn là một hàng chữ, nó là một vệt. Hàng thông tin của clip VIDEO cao 22–28 px; khối audio
 * thấp hơn nhiều nên trần ở đây là 22, tức mép DƯỚI của khoảng ấy.
 */
export const SONG_DAU_MIN_PX = 14;
/** Trần hàng đầu: cao hơn nữa là ăn vào phần dành cho sóng (`SONG_PHU_MIN`). */
export const SONG_DAU_MAX_PX = 22;

/** Phần chiều cao khối mà băng sóng phải chiếm (sóng là nội dung chính của khối) — bất biến 70–80 %. */
export const SONG_PHU_MIN = 0.7;
export const SONG_PHU_MAX = 0.8;
/** Tỉ lệ NHẮM: chính giữa khoảng spec, để làm tròn về hai phía đều còn nằm trong khoảng. */
export const SONG_PHU_MUC = 0.75;

/**
 * Khối thấp hơn ngần này thì KHÔNG chia hàng đầu nữa — sóng lấy trọn.
 *
 * Con số ra từ chính hai ràng buộc trên, không phải chọn cho tròn: hàng đầu tối thiểu 14 px và
 * nó chỉ được chiếm `1 − SONG_PHU_MUC = 25 %`, nên khối phải cao ít nhất `14 / 0,25 = 56` px thì
 * hai đòi hỏi ấy mới cùng thoả. Dưới 56 px, cố nhét một hàng chữ vào sẽ đẩy sóng xuống dưới
 * 70 % — tức phá đúng luật 70–80 %. Bỏ hàng đầu thì mất chữ, nhưng luật bề rộng/chiều cao đã rõ
 * (xem `clipDoRong.ts`): hẹp/thấp thì ưu tiên nội dung, metadata tự ẩn.
 */
export const SONG_KHOI_MIN_PX = Math.ceil(SONG_DAU_MIN_PX / (1 - SONG_PHU_MUC));

export type BangKhoiAudio = {
  /** Chiều cao hàng đầu, px. 0 = khối quá thấp, không có hàng đầu. */
  caoDauPx: number;
  /** Chiều cao BĂNG SÓNG, px — đây là hộp mà `<SongVe>` được giao. */
  caoSongPx: number;
  /** Phần thừa dưới băng sóng, px. Chỉ khác 0 khi hàng đầu chạm trần. */
  caoDemPx: number;
  /** `caoSongPx / caoKhoiPx`. Bất biến: phải nằm trong [0,70; 0,80] khi `coDau`. */
  phu: number;
  /** Có hàng đầu không. */
  coDau: boolean;
};

/**
 * Chia một khối audio cao `caoKhoiPx` thành hàng đầu + băng sóng (+ đệm).
 *
 * ⚠️ CÁI ĐỆM KHÔNG PHẢI TRANG TRÍ. Không có nó thì khối cao (lane Audio kéo được
 * lên 120 px) sẽ có hàng đầu kẹp trần 22 px và sóng ăn nốt `98/120 = 81,7 %` — vượt trần `SONG_PHU_MAX`.
 * Đệm hút phần thừa ấy xuống đáy khối, nên tỉ lệ đứng yên ở ~75 % ở MỌI chiều cao.
 */
export function chiaKhoiAudio(caoKhoiPx: number): BangKhoiAudio {
  const H = Number.isFinite(caoKhoiPx) ? Math.max(0, Math.floor(caoKhoiPx)) : 0;
  if (H < SONG_KHOI_MIN_PX) {
    return { caoDauPx: 0, caoSongPx: H, caoDemPx: 0, phu: H > 0 ? 1 : 0, coDau: false };
  }
  const dau = Math.min(SONG_DAU_MAX_PX, Math.max(SONG_DAU_MIN_PX, Math.round((1 - SONG_PHU_MUC) * H)));
  // Ba cửa, theo đúng thứ tự: mức nhắm → chỗ còn lại thật sự có → trần `SONG_PHU_MAX`.
  let song = Math.min(Math.round(SONG_PHU_MUC * H), H - dau, Math.floor(SONG_PHU_MAX * H));
  if (song < 0) song = 0;
  return { caoDauPx: dau, caoSongPx: song, caoDemPx: H - dau - song, phu: song / H, coDau: true };
}

/* ════════════════════════════════════════════════════════════════════════════════════════════
 * §2 · BAO FADE ÁP LÊN SÓNG
 * ════════════════════════════════════════════════════════════════════════════════════════════ */

/** Bộ số tối thiểu để biết mỗi cột đang ở giây thứ mấy CỦA KHỐI, và fade dài bao nhiêu. */
export type FadeKhoi = {
  /** `music.fadeInSec ?? 0` — KHÔNG BAO GIỜ `?? 1`, xem quyết định 1 ở đầu file. */
  vaoSec: number;
  /** `music.fadeOutSec ?? 0`. */
  raSec: number;
  /** Độ dài khối TRÊN THƯỚC, giây (`music.duration`). Fade đo theo cái này, không theo file. */
  daiGiay: number;
  /** Bề rộng khối đang vẽ, px (`widthPx`) — CÙNG con số mà `soCotSong`/`giayTaiPixel` đang ăn. */
  rongPx: number;
};

/** Khối này có fade để vẽ không. Một câu hỏi, một chỗ trả lời. */
export function coFade(f: FadeKhoi | null | undefined): boolean {
  if (!f) return false;
  return (f.vaoSec > 0 || f.raSec > 0) && f.daiGiay > 0 && f.rongPx > 0;
}

/**
 * Giây thứ mấy TÍNH TỪ ĐẦU KHỐI mà cột `k` đang vẽ (đọc ở giữa cột — quyết định 2).
 *
 * Not the second in the FILE: fade is a property of the BLOCK on the ruler (`baoFade` takes `cucBo`
 * counted from `startTime`), while `giayTaiPixel` returns the second in the file. They are different
 * quantities and `sourceOffsetSec` is exactly where they differ — swapping them is the trap in
 * `docs/BAY-FAST-CUT.md` §C-47.
 */
export function giayCucBoCuaCot(k: number, rongPx: number, daiGiay: number): number {
  if (!(rongPx > 0)) return 0;
  return ((mocTraiCot(k) + SONG_BAR_PX / 2) / rongPx) * daiGiay;
}

/**
 * Bao hình ĐÃ NHÂN FADE cho cửa sổ `[k0, k0 + soDiem)`, đánh số TỪ 0 (quyết định 3).
 *
 * `null` = không có gì để vẽ thêm (chưa có sóng, hoặc khối không fade) ⇒ chỗ vẽ giữ nguyên một
 * đường như trước, không đẻ thêm một nút DOM nào.
 */
export function baoSongCoFade(bh: SongCoDau | null | undefined, k0: number, soDiem: number, f: FadeKhoi | null | undefined): SongCoDau | null {
  if (!bh || !(soDiem > 0) || !coFade(f) || !f) return null;
  const dai: DaiNhacMoc = { startTime: 0, duration: f.daiGiay, volume: 1,
    fadeInSec: Math.max(0, f.vaoSec), fadeOutSec: Math.max(0, f.raSec) };
  const max = new Float32Array(soDiem), min = new Float32Array(soDiem);
  for (let i = 0; i < soDiem; i++) {
    const k = k0 + i;
    if (k >= bh.length) continue;
    const gain = baoFade(dai, giayCucBoCuaCot(k, f.rongPx, f.daiGiay));
    const [top, bottom] = bienSong(bh, k);
    max[i] = top * gain;
    min[i] = -bottom * gain;
  }
  return { min, max, length: soDiem };
}

/**
 * Phép TỊNH TIẾN trục x mà chỗ vẽ phải đặt lên đường fade, vì mảng của nó đánh số từ 0.
 *
 * Cột 0 của mảng cửa sổ được `duongSong` neo ở `mocTraiCot(0) − SONG_INSET_PX/2 = 0`, còn đường
 * ĐẦY ĐỦ neo cột `k0` ở `mocTraiCot(k0) − SONG_INSET_PX/2 = k0 · SONG_PITCH_PX`. Hiệu đúng bằng
 * số dưới đây. Lệch một cột ở đây là hai đường rời nhau thấy bằng mắt ở đoạn KHÔNG fade — và
 * gate đo đúng chỗ ấy, chứ không đo bên trong vùng fade (bên trong thì chúng PHẢI rời nhau).
 */
export function dichCuaSoPx(k0: number): number {
  return mocTraiCot(k0) - SONG_INSET_PX / 2;
}

/* ═══════════════════════════════════════════════════════════════════════════════════════════════
 * THANG SỐ CỦA HAI Ô FADE TRONG MENU `•••` (09/09) — VÌ SAO NÓ PHẢI ĐỘNG
 * ═══════════════════════════════════════════════════════════════════════════════════════════════
 *
 * Boss báo 09/09: «khi kéo chỉnh cũng đang ko đồng bộ đc thông số vào ô fade in fade out bên
 * trong pop-over». Không phải cú kéo ghi hụt — nó ghi ĐÚNG; chỗ gãy là Ô HIỂN THỊ.
 *
 * HAI CON SỐ, HAI LƯỚI KHÁC NHAU, VÀ KHÔNG AI BẮC CẦU:
 *   · tay nắm kéo bắt theo `FADE_STEP_SEC = 0,25` ⇒ đẻ ra 0,25 · 0,75 · 1,25 · 1,75 …
 *   · hai `<select>` chỉ có năm `<option>`: `FADE_LADDER = [0 · 0,5 · 1 · 2 · 3]`.
 * Một `<select>` được điều khiển mà `value` KHÔNG khớp `<option>` nào thì trình duyệt không có
 * gì để tô đậm: WebKit rơi về mục đầu tiên. Đó chính là con «0.0s» Boss thấy sau khi vừa kéo
 * núm sang 1,25 — hình nói dối về một dữ liệu đã ghi đúng.
 *
 * VÀ ĐÂY KHÔNG PHẢI LỖI THIẾT KẾ CỦA THANG — chú thích ở chỗ gọi đã viết đúng chủ ý từ đầu:
 * «hai tay nắm kéo ở lại trên băng sóng cho SỐ LẺ NGOÀI THANG». Ý ấy đúng; chỉ là chưa ai dạy
 * ô chọn cách ĐỌC một số lẻ. Hàm này dạy nó, bằng cách rẻ nhất còn giữ nguyên năm nấc quen tay:
 * chèn thêm ĐÚNG một mục — giá trị đang có — khi nó chưa nằm trên thang.
 *
 * TRẢ VỀ CHÍNH `hienTai`, KHÔNG PHẢI MỘT BẢN LÀM TRÒN CỦA NÓ. React so `<option>` với `value`
 * bằng chuỗi (`String(1.25) === String(1.25)`), nên một bản làm tròn «cho đẹp» sẽ lại trượt
 * khớp — tức dựng lại đúng cái lỗi vừa chữa, chỉ nhỏ hơn một bậc.
 */
export const FADE_KHOP_EPS = 1e-6;

/** Thang gốc + (nếu cần) giá trị đang có. Luôn tăng dần, không trùng, không âm. */
export function thangFade(thang: readonly number[], hienTai: number): number[] {
  const ra = thang.filter((s) => Number.isFinite(s) && s >= 0);
  const co = Number.isFinite(hienTai) && hienTai >= 0 ? hienTai : 0;
  if (!ra.some((s) => Math.abs(s - co) < FADE_KHOP_EPS)) ra.push(co);
  return ra.sort((a, b) => a - b);
}

/**
 * Chữ của một nấc. Một chữ số thập phân cho mọi nấc quen tay («0.5s»), HAI khi bước 0,25 làm ra
 * một số mà một chữ số sẽ CẮT MẤT («1.25s» chứ không phải «1.2s» — một con số sai đọc thành đúng
 * là thứ tệ hơn cả không hiện gì).
 */
export function nhanFade(sec: number): string {
  const s = Number.isFinite(sec) ? Math.max(0, sec) : 0;
  return Math.abs(s * 10 - Math.round(s * 10)) < FADE_KHOP_EPS ? `${s.toFixed(1)}s` : `${s.toFixed(2)}s`;
}
