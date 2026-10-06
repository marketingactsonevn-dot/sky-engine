/**
 * ═════════════════════════════════════════════════════════════════════════════════════════════
 * MỘT DẢI ÂM THANH TẠI MỘT GIÂY TRÊN THƯỚC — MỘT công thức, hai người tiêu thụ (04/09, mũi AUDIO-3)
 * ═════════════════════════════════════════════════════════════════════════════════════════════
 *
 * ĐẠI CA BÁO LẦN THỨ BA VỀ CÙNG MỘT VÙNG: «di chuyển vị trí thanh audio đó đi chỗ khác […] bấm
 * play thì video vẫn play audio đúng vị trí cũ» và «núm đầu và cuối của audio kéo cũng không làm
 * tăng giảm âm lượng». Hai lần trước sửa được rồi hỏng lại, và lý do KHÔNG phải mã bị viết đè:
 *
 *   ĐƯỜNG PHÁT THỬ và ĐƯỜNG RENDER mỗi bên tự tính lấy «giây này thì dải đọc tới đâu trong file,
 *   và to nhỏ bao nhiêu». Hai công thức viết ở hai file, bằng hai thứ tiếng, không ai so được với
 *   ai. Chúng TÌNH CỜ khớp nhau ở đúng một ca — dải nằm khít trong clip, chưa dời đi đâu — và
 *   đó lại đúng là ca mà mọi gate cũ dựng ra để đo. Dời dải một cái là hai bên nói hai chuyện,
 *   mà không phép thử nào có chỗ để kêu.
 *
 * FILE NÀY LÀ CÂU TRẢ LỜI DUY NHẤT CHO VIỆC ẤY. Từ nay chỉ có MỘT công thức:
 *   · `mocNhac(dai, giây)`  — khung xem trước gọi, mỗi khung rAF một lần;
 *   · `latNhacTrongClip()`  — exporter gọi, để dựng `atrim`/`afade`/`adelay` của clip.
 * Và gate `check:cut:tachtieng §9` lấy MẪU cả hai tại N mốc thời gian rồi bắt chúng bằng nhau tới
 * 1e-9. Lệch một lần nữa là ĐỎ ngay tại chỗ, không đợi tới tai Đại ca.
 *
 * File PHẢI THUẦN (không React, không store, không engine) — luật mẫu-số-0 của repo: gate chạy
 * bằng tsx phải gọi được đúng bản mã production, chứ không phải một bản chép tay của nó.
 */

import { giayNguonTaiGiayClip, rateCuaClip } from './tocDo';

/** Thứ tối thiểu để trả lời được cả hai câu hỏi. Cả `MusicTrack` lẫn bed của nhóm gộp đều hợp. */
export interface DaiNhacMoc {
  /** VỊ TRÍ TRÊN THƯỚC (giây). Không phải điểm vào trong file — xem `sourceOffsetSec`. */
  startTime: number;
  /** ĐỘ DÀI TRÊN THƯỚC (giây) — bề rộng khối vẽ trên lane Audio. */
  duration: number;
  /** ĐIỂM VÀO TRONG FILE (giây). Đây là chỗ dễ gán chéo nhất của cả Fast Cut. */
  sourceOffsetSec?: number | null;
  /** 0–1 (exporter cho tới 4). */
  volume: number;
  fadeInSec?: number | null;
  fadeOutSec?: number | null;
  /**
   * ĐƯỜNG CONG ÂM LƯỢNG (FC-2 mũi B9). Mốc tính TỪ ĐẦU DẢI — cùng hệ quy chiếu với `baoFade`.
   *
   * Có mặt ở đây vì nếu không thì khung xem trước NGHE một đằng còn file ra một nẻo: `musicSteps`
   * khi có đường cong thì THAY hẳn núm `volume` bằng `volume='…':eval=frame`, trong khi hai phép
   * đọc của khung xem chỉ hỏi `dai.volume` tĩnh. Đây là file đặt MỘT-CÔNG-THỨC-DUY-NHẤT cho cả
   * hai đường (xem chú thích đầu file), nên đường cong phải đi qua đúng chỗ này.
   */
  duongCong?: { amLuong?: ReadonlyArray<{ tSec: number; giaTri: number; kieu?: string }> } | null;
  /**
   * TỐC ĐỘ CỦA DẢI — vắng = 1×. Chỉ dải tách từ clip đổi tốc độ mới có. Mọi số khác
   * của dải là giây THƯỚC; riêng phép «đọc tới đâu trong file» nhân `rate` — ba hàm dưới đây là
   * ba chỗ DUY NHẤT làm phép nhân ấy, và gate §9 bắt chúng bằng nhau.
   */
  tocDo?: { rate: number; giuCaoDo?: boolean } | null;
}

/** Sàn giao nhau — CÙNG con số `MIN_ADD_IN_WINDOW_SEC` của `addInCoverage`, cố ý nhắc lại ở đây
 *  để file này thuần và không kéo theo `types.ts` của UI. Hai số lệch nhau sẽ ĐỎ ở gate §9. */
export const SAN_LAT_SEC = 0.02;

/** Tốc độ hiệu dụng của dải — cùng phép kẹp 0,25…4 của clip (`tocDo.ts`), vắng/hỏng = 1. */
function rateCuaDai(dai: DaiNhacMoc): number {
  return rateCuaClip({ tocDo: dai.tocDo ? { rate: dai.tocDo.rate, giuCaoDo: dai.tocDo.giuCaoDo !== false } : null });
}

const kep = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

/**
 * BAO FADE tại `cucBo` giây tính từ ĐẦU DẢI (không phải từ đầu clip).
 *
 * `?? 0` chứ không `?? 1`: dải KHÔNG có trường fade là chuyện thường ngày (mọi `.fastcut.json`
 * lưu trước hôm có fade mở lại đều thế — `projectSchema` chỉ gán khi số hợp lệ). Bài học 04/09
 * chiều: lane vẽ `?? 1` trong khi mọi người tiêu thụ khác `?? 0`, và hình hứa nhiều hơn tiếng.
 *
 * Đường dốc TUYẾN TÍNH vì `afade` mặc định `curve=tri`, tức cũng tuyến tính theo biên độ. Đổi
 * một bên mà quên bên kia là mở lại đúng lớp lỗi file này sinh ra để đóng.
 */
export function baoFade(dai: DaiNhacMoc, cucBo: number): number {
  const vao = Math.max(0, dai.fadeInSec ?? 0);
  const ra = Math.max(0, dai.fadeOutSec ?? 0);
  let g = 1;
  if (vao > 0 && cucBo < vao) g = Math.min(g, cucBo / vao);
  if (ra > 0 && cucBo > dai.duration - ra) g = Math.min(g, (dai.duration - cucBo) / ra);
  return kep(g, 0, 1);
}

/** Câu trả lời tại một giây trên thước. `amLuong` đã gồm `volume` của dải, CHƯA gồm fader preview. */
export interface MocNhac {
  /** Giây này có nằm trong khối vẽ của dải không. Ngoài khối = im, không phải nhỏ tiếng. */
  nghe: boolean;
  /** Giây thứ mấy TRONG FILE mà dải phải đang đọc. Vô nghĩa khi `nghe` false. */
  trongFile: number;
  /** 0–1 (hoặc tới 4 nếu người dựng đẩy `volume` lên). Vô nghĩa khi `nghe` false. */
  amLuong: number;
}

/**
 * GIÂY `giay` TRÊN THƯỚC ⇒ dải đọc tới đâu trong file, ở âm lượng nào.
 *
 * Ba dòng, và cả ba đều là chỗ đã từng gán chéo:
 *   `cucBo`     = giây − VỊ TRÍ TRÊN THƯỚC   (dời dải ⇒ số này dịch theo, đó là cả mục đích)
 *   `trongFile` = ĐIỂM VÀO TRONG FILE + cụcBộ
 *   `amLuong`   = volume × bao fade tại cụcBộ
 */
export function mocNhac(dai: DaiNhacMoc, giay: number): MocNhac {
  const cucBo = giay - dai.startTime;
  const nghe = cucBo >= 0 && cucBo < dai.duration;
  return {
    nghe,
    // Giây thước × rate — dải tách từ clip 2× đọc file nhanh gấp đôi. Ở 1× nhân 1 là phép chính xác.
    trongFile: (dai.sourceOffsetSec ?? 0) + giayNguonTaiGiayClip(cucBo, rateCuaDai(dai)),
    amLuong: nghe ? mucAmLuongTai(dai, cucBo) * baoFade(dai, cucBo) : 0,
  };
}

/**
 * MỨC ÂM LƯỢNG CỦA DẢI tại giây `giayTrongDai` — đường cong THAY núm tĩnh, không nhân thêm lên.
 *
 * Cùng luật mà `musicSteps` cài ở đường xuất: núm là chế độ TĨNH, mốc là chế độ ĐỘNG, một dải
 * chỉ ở một chế độ. Nhân hai thứ với nhau là kéo núm xuống 0,5 sẽ ép bẹp cả đường người dựng vừa
 * vẽ, và họ không có cách nào nhìn ra vì sao.
 */
function mucAmLuongTai(dai: DaiNhacMoc, giayTrongDai: number): number {
  const moc = dai.duongCong?.amLuong;
  if (!moc || moc.length < 2) return dai.volume;
  const ds = [...moc].sort((a, b) => a.tSec - b.tSec);
  const t = Math.max(0, giayTrongDai);
  if (t <= ds[0].tSec) return ds[0].giaTri;
  const cuoi = ds[ds.length - 1];
  if (t >= cuoi.tSec) return cuoi.giaTri;
  for (let i = 0; i < ds.length - 1; i += 1) {
    const a = ds[i];
    const b = ds[i + 1];
    if (t < a.tSec || t > b.tSec) continue;
    const nhip = b.tSec - a.tSec;
    if (!(nhip > 0)) return b.giaTri;
    const u = (t - a.tSec) / nhip;
    const he = a.kieu === 'hold' ? 0 : a.kieu === 'ease' ? u * u * (3 - 2 * u) : u;
    return a.giaTri + (b.giaTri - a.giaTri) * he;
  }
  return cuoi.giaTri;
}

/** LÁT của một dải rơi vào một clip — đúng bộ số mà `musicSteps` cần để dựng chuỗi lọc. */
export interface LatNhac {
  /** Giây-tương-đối-clip mà lát bắt đầu (0 = khung đầu clip) ⇒ `adelay`. */
  batDauTrenClip: number;
  /** Giây-tương-đối-clip mà lát kết thúc. */
  ketThucTrenClip: number;
  /** BAO NHIÊU GIÂY ĐẦU DẢI bị clip này cắt mất — 0 khi clip chứa đầu dải. */
  catDau: number;
  /** Độ dài lát (giây). */
  doDaiLat: number;
  /** Giây thứ mấy TRONG FILE mà lát bắt đầu đọc. */
  docTuFile: number;
}

/**
 * Lát của `dai` nằm trong clip đặt tại `clipStart` trên thước, dài `clipDuration`.
 * `clipDuration` là độ dài TRÊN THƯỚC (giây RA — `exactTimelineDuration`), KHÔNG phải đoạn nguồn:
 * clip 0,5× nguồn 10 s phải hỏi bằng 20, không thì nhạc câm từ giây 10 (đo 13/09: −91 dB).
 *
 * ═══ VÌ SAO `catDau` PHẢI CÓ MẶT, VÀ VÌ SAO NÓ LÀ NỬA CÒN LẠI CỦA LỖI FADE ═══════════════════
 * Bản trước 04/09 tối KHÔNG mang con số này sang exporter. Thay vào đó nó hỏi hai câu nhị phân:
 * «clip có chứa ĐẦU dải không» ⇒ cho `fadeInSec`, ngược lại 0; «clip có chứa ĐUÔI dải không» ⇒
 * cho `fadeOutSec`, ngược lại 0. Lý lẽ ghi tại chỗ là đúng cho cái nó nhắm — đừng fade lên fade
 * xuống ở MỖI nhát cắt — nhưng hệ quả thì không ai đo: DỜI dải sang phải một chút là đuôi dải
 * thò ra khỏi clip, và fade-ra mà người dựng vừa kéo bị XOÁ TRẮNG khỏi file ra. Đo thật bằng
 * ffmpeg trên bed dời 3 s, fade-ra 4 s: RMS 19,5 s cuối = 0,0883 — phẳng lì tới mẫu cuối cùng,
 * đúng bằng khúc giữa. Trên lane thì gradient vẫn vẽ, khung xem trước vẫn vuốt nhỏ. Đó chính là
 * «núm cuối không có tác dụng» của Đại ca, và nó chỉ hiện ra SAU KHI DỜI — nên mọi gate cũ (đều
 * đo dải nằm khít clip) xanh trọn.
 *
 * Từ nay lát mang theo `catDau`: bao fade tính TRÊN CẢ DẢI rồi mới CẮT lấy phần thuộc clip này.
 * Fade không bao giờ mất, và cũng không bao giờ mọc lại ở mỗi nhát cắt — vì nó được cắt chứ
 * không được tính lại.
 */
export function latNhacTrongClip(
  dai: DaiNhacMoc,
  clipStart: number,
  clipDuration: number,
): LatNhac | null {
  const batDauTrenClip = Math.max(0, dai.startTime - clipStart);
  const ketThucTrenClip = Math.min(clipDuration, dai.startTime + dai.duration - clipStart);
  if (!(ketThucTrenClip > batDauTrenClip + SAN_LAT_SEC)) return null;
  const catDau = Math.max(0, clipStart - dai.startTime);
  return {
    batDauTrenClip,
    ketThucTrenClip,
    catDau,
    doDaiLat: ketThucTrenClip - batDauTrenClip,
    docTuFile: (dai.sourceOffsetSec ?? 0) + giayNguonTaiGiayClip(catDau, rateCuaDai(dai)),
  };
}

/**
 * NGƯỢC LẠI: từ một lát đã dựng, trả về mốc mà FILE RA sẽ có tại giây `giay` trên thước.
 *
 * Đây là thứ gate §9 đem so với `mocNhac`. Nó KHÔNG đọc `dai.startTime` — nó đọc đúng những con
 * số mà chuỗi lọc ffmpeg nhận (`docTuFile`, `batDauTrenClip`, `catDau`), nên nếu một ngày ai đó
 * sửa `latNhacTrongClip` lệch đi thì phép so sẽ ĐỎ, chứ không phải hai bên cùng sai một kiểu.
 */
export function mocTuLat(
  dai: DaiNhacMoc,
  lat: LatNhac,
  clipStart: number,
  giay: number,
): MocNhac {
  const trenClip = giay - clipStart;
  const nghe = trenClip >= lat.batDauTrenClip && trenClip < lat.ketThucTrenClip;
  // Giây thứ mấy trong LÁT (sau `adelay`), rồi quy về giây thứ mấy tính từ ĐẦU DẢI.
  const trongLat = trenClip - lat.batDauTrenClip;
  return {
    nghe,
    trongFile: lat.docTuFile + giayNguonTaiGiayClip(trongLat, rateCuaDai(dai)),
    amLuong: nghe ? mucAmLuongTai(dai, lat.catDau + trongLat) * baoFade(dai, lat.catDau + trongLat) : 0,
  };
}
