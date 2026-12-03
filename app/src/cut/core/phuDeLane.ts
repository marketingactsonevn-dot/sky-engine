/**
 * HÀNG PHỤ ĐỀ TRÊN TIMELINE — biến `VideoSegment.subtitles` thành những ô đặt được lên thước.
 *
 * VÌ SAO CÓ FILE NÀY (mũi F13, 31/08 — lỗi ① Đại ca báo). Trước mũi này phụ đề chỉ sống trong
 * bảng ở cột phải: nhìn timeline KHÔNG biết clip nào đã nghe ra chữ, càng không biết dòng thoại
 * rơi vào giây nào. Mà phụ đề là thứ DUY NHẤT trong app có mốc thời gian riêng nằm bên trong một
 * clip — overlay và bed nhạc mang mốc TIMELINE nên timeline vẽ thẳng được; cue thì mang mốc
 * TƯƠNG ĐỐI CLIP (0 = khung đầu của clip, xem `CuePhuDe`). Phép cộng ấy phải sống ở MỘT chỗ, và
 * đây là chỗ ấy — hàm thuần, không React, để gate soi được mà không dựng DOM.
 *
 * ⚠️ HAI LUẬT ĐI THEO ĐƯỜNG ĐỐT, KHÔNG PHẢI THEO Ý ĐẸP MẮT — cả hai đều là «lane phải nói đúng
 * cái file ra sẽ có»:
 *   1. **Cue vượt quá đuôi clip thì KHÔNG vẽ.** Bộ lọc `ass=` chạy SAU khi clip đã bị cắt, nên
 *      một cue bắt đầu sau đuôi clip không bao giờ lên hình. Vẽ nó ra là hứa một dòng chữ không
 *      có thật. Cue vắt qua đuôi thì bị CẮT tại đuôi, đúng như libass sẽ làm.
 *   2. **Clip không xuất được (`isSource`/`isGroup`/bỏ tick) thì không có hàng phụ đề.** Cùng
 *      luật `exportWindowsOf` (addInCoverage.ts) đang dùng cho vệt mờ của overlay.
 *
 * Và một hệ quả CỐ Ý: nếu Đại ca trim lại clip SAU khi nghe, cue giữ nguyên mốc còn đầu clip
 * dịch đi — chữ sẽ lệch trên băng ra. Lane này vẽ đúng cái lệch ấy thay vì giấu nó; nhìn thấy
 * lệch là còn sửa được, không thấy thì chỉ phát hiện lúc đã giao khách.
 */

import type { VideoSegment } from '../types';
import type { KieuPhuDe } from '../services/phuDeService';
import type { CuePhuDe } from './srt';
import { SAN_THOI_LUONG_CUE } from './srt';
import { timelineClipStartOf } from './addInCoverage';
import { giayClipTaiGiayNguon, giayNguonTaiGiayClip, giayNguonTheoDuong, giayRaTheoDuong, rateCuaClip, type DiemTocDo } from './tocDo';
import { doDaiDoanNguon } from './segmentQueries';
import { doiMocTu } from './phuDeTheoTu';
import { giayGiuDau } from './giuKhung';

/**
 * GIÂY THƯỚC NƠI FOOTAGE CỦA CLIP BẮT ĐẦU — gốc của mọi mốc cue (HM-FC-07). Cue là giờ NGUỒN của
 * footage; clip giữ khung đầu thì footage (và lời nói) bắt đầu SAU phần giữ, nên chữ cũng thế — file ra
 * dời `.ass` đúng chừng ấy (`stagePlanPhuDe`). Không giữ ⇒ `+ 0`, đúng `timelineClipStartOf` từng bit.
 */
export function dauCueCuaClip(s: VideoSegment): number {
  return timelineClipStartOf(s) + giayGiuDau(s);
}

/*
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * CUE LÀ GIỜ NGUỒN — và đây là MỘT cặp đổi trục cue ↔ thước
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * Mốc cue tính từ đầu clip TRONG FILE NGUỒN: whisper nghe đúng đoạn `[startTime, endTime]` của
 * nguồn (`PhuDeInspector` gửi `startSec: segment.startTime`), và `ass=` đứng TRƯỚC `setpts=PTS/rate`
 * nên libass cũng đọc giờ nguồn. Đo bằng file thật (`check:cut:tocdo` khối J): cue [8,9] trên clip
 * 0,5× hiện ở giây RA [16,18], trên clip 2× ở [4, 4.5]. Chữ đi theo LỜI NÓI, và lời nói đi theo tốc
 * độ — nên dữ liệu đúng, đường đốt đúng; chỉ những chỗ đặt cue lên THƯỚC là quên chia `rate`.
 *
 * Trước 13/09 bốn chỗ tự cộng `đầu clip + cue` (lane, xem trước, kéo ô, nút mốc của bảng phụ đề):
 * clip 0,5× vẽ cue [8,9] ở thước [8,9] trong khi file hiện nó ở [16,18]. Nay cả bốn đi qua hai hàm
 * này. `rate` là CỦA CLIP (`rateCuaClip`), và cả hai hàm dùng CHÍNH ánh xạ của `tocDo.ts` — ở 1× chia
 * và nhân cho 1 là phép chính xác, nên mọi dự án chưa đụng tốc độ vẽ ra y từng bit như trước.
 */

/**
 * TỐC ĐỘ của clip cho phép đổi cue ↔ thước: một SỐ (tốc độ hằng — mọi clip trước HM-FC-08) hay một ĐƯỜNG tốc độ
 * kèm đoạn nguồn `S` (HM-FC-08, 24/09). File ra dời cue qua CHÍNH `giayRaTheoDuong` (`stagePlanPhuDe`), nên lane,
 * khung xem và file cùng một ánh xạ.
 */
export type TocDoCue = number | { duong: readonly DiemTocDo[]; S: number };

/** `TocDoCue` của một clip — không ramp ⇒ đúng `rateCuaClip(s)` như trước. */
export function tocDoCueCua(s: VideoSegment): TocDoCue {
  return s.tocDo?.duong ? { duong: s.tocDo.duong, S: doDaiDoanNguon(s) } : rateCuaClip(s);
}

/** Giây trên THƯỚC của một mốc cue (giờ nguồn tính từ đầu clip). */
export function thuocTuCue(dauClip: number, rate: TocDoCue, giayCue: number): number {
  if (typeof rate !== 'number') return dauClip + giayRaTheoDuong(rate.duong, rate.S, giayCue);
  return dauClip + giayClipTaiGiayNguon(giayCue, rate);
}

/** Ngược lại: giây trên THƯỚC ⇒ mốc cue (giờ nguồn tính từ đầu clip). Có thể âm/vượt đuôi — người gọi tự kẹp. */
export function cueTuThuoc(dauClip: number, rate: TocDoCue, giayThuoc: number): number {
  if (typeof rate !== 'number') return giayNguonTheoDuong(rate.duong, rate.S, giayThuoc - dauClip);
  return giayNguonTaiGiayClip(giayThuoc - dauClip, rate);
}

/** Một dòng thoại ĐÃ đặt lên thước timeline — sẵn sàng thành một ô, không phải tính thêm gì. */
export interface OPhuDe {
  /** Khoá React ổn định: clip + số thứ tự cue trong băng của clip ấy. */
  key: string;
  segmentId: string;
  /** Số thứ tự trong `bang.cues` — panel bên phải đánh số theo đúng thứ tự này. */
  chiSo: number;
  /** Giây trên TIMELINE (đã cộng đầu clip, đã kẹp vào thân clip). */
  batDau: number;
  ketThuc: number;
  chu: string;
  /**
   * Đầu clip trên thước, và thân clip dài bao nhiêu — HAI SỐ MÀ CÚ KÉO KHÔNG TỰ TÌM LẠI ĐƯỢC.
   *
   * `batDau`/`ketThuc` ở trên là mốc ĐÃ CỘNG đầu clip VÀ đã bị cắt tại đuôi, tức là số để VẼ.
   * Ngay khi ô này kéo được (mũi F14, 31/08) thì cú kéo phải đi ngược con đường ấy: nhận pixel
   * ⇒ giây timeline ⇒ trừ `dauClip` ⇒ giây TƯƠNG ĐỐI CLIP để ghi vào `cues`. Không mang hai số
   * này theo thì ô phải đi hỏi lại store giữa mỗi lần chuột nhúc nhích, hoặc tệ hơn: tự trừ bằng
   * một bản chép của `timelineClipStartOf` — đúng kiểu «bộ thứ hai» mà file này sinh ra để chống.
   */
  dauClip: number;
  daiClip: number;
  /** Tốc độ của clip — `daiClip` và mốc cue là giờ NGUỒN; đặt lên thước thì đi qua `thuocTuCue`. */
  rate: TocDoCue;
}

/** Clip này có đóng góp dòng nào lên lane không — cùng bộ lọc với `oPhuDeTrongTam`. */
function clipDungDuoc(s: VideoSegment): boolean {
  return !s.isSource && !s.isGroup && s.isRetained && s.endTime > s.startTime;
}

/** Có bất cứ dòng thoại nào trên cả timeline không — quyết định lane hiện hay ẩn hẳn. */
export function coDongPhuDe(segments: readonly VideoSegment[]): boolean {
  for (const s of segments) {
    if (!clipDungDuoc(s)) continue;
    const cues = s.subtitles?.cues;
    if (!cues?.length) continue;
    const dai = doDaiDoanNguon(s);
    // Không dừng ở «có cues» — một băng mà MỌI cue đều nằm sau đuôi clip thì lane sẽ trống rỗng,
    // và một lane trống chiếm 32px chỉ để không nói gì là đúng thứ `laneMetrics.ts` vừa dọn đi.
    for (const c of cues) if (c.batDau < dai) return true;
  }
  return false;
}

/**
 * Mọi ô phụ đề nằm trong cửa sổ nhìn `[tuGiay, denGiay]` — cùng nếp ảo hoá mà lane overlay và
 * lane nhạc đang dùng (một băng lễ 40 phút có thể có 800 cue; vẽ hết là 800 nút DOM cho 20 cái
 * nhìn thấy).
 */
export function oPhuDeTrongTam(
  segments: readonly VideoSegment[],
  tuGiay: number,
  denGiay: number,
): OPhuDe[] {
  const ra: OPhuDe[] = [];
  for (const s of segments) {
    if (!clipDungDuoc(s)) continue;
    const cues = s.subtitles?.cues;
    if (!cues?.length) continue;
    const dauClip = dauCueCuaClip(s);
    // Giờ NGUỒN: luật 1 và phép cắt tại đuôi so trong hệ của cue; chỉ phép đặt lên thước chia rate.
    const daiClip = doDaiDoanNguon(s);
    const rate = tocDoCueCua(s);
    cues.forEach((c, i) => {
      if (!(c.batDau < daiClip)) return; // luật 1: cue sau đuôi clip không bao giờ lên hình
      const batDau = thuocTuCue(dauClip, rate, Math.max(0, c.batDau));
      const ketThuc = thuocTuCue(dauClip, rate, Math.min(daiClip, Math.max(c.ketThuc, c.batDau)));
      if (ketThuc < tuGiay || batDau > denGiay) return;
      ra.push({
        key: `${s.id}:${i}`,
        segmentId: s.id,
        chiSo: i,
        batDau,
        ketThuc,
        chu: c.chu,
        dauClip,
        daiClip,
        rate,
      });
    });
  }
  return ra;
}

/**
 * Băng phụ đề của một clip, ĐÃ kèm chỗ đứng của clip ấy trên thước — cái mà vòng vẽ preview cần.
 *
 * Vòng vẽ của `VideoPlayer` chạy ở nhịp màn hình và đọc mọi thứ qua ref, nên nó không được phép
 * quét `segments` (34 clip × mỗi khung) hay đọc store. Nó đọc mảng này, dựng lại chỉ khi cut list
 * đổi. Cùng nếp `exportWindowsOf` đã chọn cho vệt mờ của overlay.
 */
export interface KhoiPhuDe {
  segmentId: string;
  dauClip: number;
  /** Giờ NGUỒN — cùng hệ với mốc cue. */
  daiClip: number;
  /** Tốc độ của clip (vắng = 1× — mảng dựng tay trong gate cũ). */
  rate?: TocDoCue;
  cues: readonly CuePhuDe[];
  kieu?: KieuPhuDe;
}

export function khoiPhuDeXuatDuoc(segments: readonly VideoSegment[]): KhoiPhuDe[] {
  const ra: KhoiPhuDe[] = [];
  for (const s of segments) {
    if (!clipDungDuoc(s)) continue;
    const bang = s.subtitles;
    if (!bang?.cues?.length) continue;
    ra.push({
      segmentId: s.id,
      dauClip: dauCueCuaClip(s),
      daiClip: doDaiDoanNguon(s),
      rate: tocDoCueCua(s),
      cues: bang.cues,
      kieu: bang.kieu,
    });
  }
  return ra;
}

/**
 * Clip nào đang dưới đầu đọc, và GIÂY THỨ MẤY CỦA CLIP ẤY (giờ NGUỒN, qua `cueTuThuoc`) — cùng hệ với
 * mốc cue mà `cuePhuDeTaiGiay` so. Ngoài thân clip ⇒ `null`, vì `ass=` chỉ chạy trên chính clip ấy.
 */
export function khoiTaiGiay(
  khoi: readonly KhoiPhuDe[],
  giayTimeline: number,
): { khoi: KhoiPhuDe; giayTrongClip: number } | null {
  for (const k of khoi) {
    const giayTrongClip = cueTuThuoc(k.dauClip, k.rate ?? 1, giayTimeline);
    if (giayTrongClip >= 0 && giayTrongClip < k.daiClip) return { khoi: k, giayTrongClip };
  }
  return null;
}

/*
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * SỬA MỐC BẰNG CHUỘT — kéo cả ô, kéo hai mép (mũi F14, 31/08)
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * Đại ca báo nguyên văn: «phần layer add vào timeline cũng đang bị cố định cứng, ko di chuyển hay
 * custom hiển hiện ngắn lại hay dài ra đc, cũng cần prefer cách mà capcut làm». Trước mũi này ô
 * phụ đề là một cái NÚT: bấm thì đưa đầu đọc tới đó, hết — mốc chỉ đổi được bằng cách xoá cả băng
 * rồi nghe lại.
 *
 * BA LUẬT, và cả ba đều là luật của ĐƯỜNG ĐỐT chứ không phải ý đẹp mắt:
 *
 *   ① **Không hai cue chồng mốc.** libass vẽ hai `Dialogue` cùng giờ CHỒNG LÊN NHAU ở cùng một
 *      chỗ đáy khung — hai dòng chữ đè nhau, không đọc được dòng nào. Cửa sổ hợp lệ của một cue
 *      vì thế là `[hàng xóm trước kết thúc, hàng xóm sau bắt đầu]`, chặn ngay trong phép toán chứ
 *      không phải dọn dẹp sau.
 *   ② **Không kéo ra ngoài THÂN CLIP.** `ass=` chạy SAU khi clip đã cắt (luật 1 ở đầu file), nên
 *      giây thứ 12 của một clip dài 10 giây là một dòng chữ không bao giờ lên hình. Kẹp `[0, dài
 *      clip]` giữ nguyên đúng luật ấy — lane đang vẽ đúng nó, nay tay người cũng không phá được nó.
 *   ③ **Sàn thời lượng dùng lại `SAN_THOI_LUONG_CUE`,** không chép một con số thứ hai. Cùng cái
 *      sàn mà `docSrt` lọc cue rác của whisper: nếu 0,05 s là quá ngắn để đáng vẽ khi MÁY đẻ ra
 *      nó, thì nó cũng quá ngắn khi TAY co nó lại.
 *
 * VÌ SAO Ở ĐÂY, HÀM THUẦN, KHÔNG PHẢI TRONG COMPONENT: cùng lý lẽ mở đầu file — gate soi được mà
 * không dựng DOM, và bốn nhánh kẹp dưới đây là chỗ để sai nhiều nhất của cả mũi. Phần NAM CHÂM
 * (hít vào mép clip / đầu đọc) KHÔNG ở đây: nó đã có sẵn ở `Timeline/snapping.ts`
 * (`collectSnapEdges` + `snapItem`/`snapEdge` + `SNAP_THRESHOLD_PX`), và bộ ấy làm việc bằng mốc
 * TIMELINE. Người gọi hút trước ở hệ timeline rồi đổi về mốc cue bằng `cueTuThuoc` (trừ `dauClip`,
 * nhân `rate` — 13/09) mới đưa vào đây — hai việc, hai chỗ, không đẻ bộ nam châm thứ hai.
 *
 * 📌 MỐC HÀNG XÓM CÓ CẦN LÀM NAM CHÂM KHÔNG — cố ý KHÔNG. Chúng đã là bức TƯỜNG CỨNG của luật ①:
 * kéo tới sát hàng xóm là dừng ở đúng mốc ấy, không sớm hơn một phần nghìn giây. Thêm chúng vào
 * bộ mốc hít nữa là hai cơ chế cùng làm một việc ở cùng một điểm, và cái thứ hai chỉ tạo ra một
 * vùng 8px mà ô nhảy trước khi tường chặn.
 */

/** Thay đúng một phần tử, giữ nguyên mảng cũ — store so sánh tham chiếu để biết có gì đổi. */
function thayCue(cues: readonly CuePhuDe[], chiSo: number, moi: CuePhuDe): CuePhuDe[] {
  const ra = cues.slice();
  ra[chiSo] = moi;
  return ra;
}

/**
 * CỬA SỔ HỢP LỆ của cue thứ `chiSo` — luật ① và ② gộp thành một cặp số.
 *
 * `hi` bị `Math.max(lo, …)` bọc lại cho dữ liệu méo (dự án cũ, hoặc một cue vắt qua đuôi clip sau
 * khi Đại ca trim lại clip): cửa sổ ÂM sẽ đẻ ra `NaN`/mốc đảo ngược ở mọi phép kẹp bên dưới, mà
 * mốc đảo ngược thì đi thẳng vào `.ass` thành `Dialogue` không bao giờ hiện.
 */
export function cuaSoCue(
  cues: readonly CuePhuDe[],
  chiSo: number,
  daiClip: number,
): { lo: number; hi: number } {
  const lo = chiSo > 0 ? Math.max(0, cues[chiSo - 1].ketThuc) : 0;
  const hi = chiSo < cues.length - 1 ? Math.min(daiClip, cues[chiSo + 1].batDau) : daiClip;
  return { lo, hi: Math.max(lo, hi) };
}

/**
 * KÉO CẢ Ô — dời cả câu sớm hơn hay muộn hơn, giữ nguyên nó dài bao lâu.
 *
 * `batDauMoi` là mốc TƯƠNG ĐỐI CLIP đã hút nam châm xong. Trả về mảng cue MỚI (không sửa tại chỗ).
 *
 * ⚠️ THỜI LƯỢNG BỊ CO LẠI KHI CỬA SỔ HẸP HƠN CÂU. Với dữ liệu lành thì không bao giờ xảy ra — cue
 * hiện đang nằm gọn trong cửa sổ của chính nó nên cửa sổ luôn rộng ít nhất bằng nó. Nó chỉ cắn ở
 * ca méo: một cue vắt QUA đuôi clip (Đại ca trim clip ngắn lại SAU khi nghe — hệ
 * quả cố ý). Ở ca ấy, thà co câu về đúng cái lane đang vẽ còn hơn ném nó về giây 0 hay để phép trừ
 * ra số âm: cú kéo đầu tiên CHỐT lại đúng những gì mắt đang thấy.
 */
export function keoOPhuDe(
  cues: readonly CuePhuDe[],
  chiSo: number,
  batDauMoi: number,
  daiClip: number,
): CuePhuDe[] {
  const cue = cues[chiSo];
  if (!cue) return cues.slice();
  const { lo, hi } = cuaSoCue(cues, chiSo, daiClip);
  const dai = Math.max(0, Math.min(Math.max(SAN_THOI_LUONG_CUE, cue.ketThuc - cue.batDau), hi - lo));
  const batDau = Math.min(Math.max(batDauMoi, lo), hi - dai);
  /* HM-FC-18: mốc từng từ đi CÙNG ô — kéo cả câu là «lời này nói ở chỗ mới»; kéo một mép (dưới) thì không. */
  const tu = cue.tu ? { tu: doiMocTu(cue.tu, batDau - cue.batDau) } : {};
  return thayCue(cues, chiSo, { ...cue, ...tu, batDau, ketThuc: batDau + dai });
}

/**
 * KÉO MỘT MÉP — câu hiện lâu hơn hay ngắn lại, mép kia đứng yên.
 *
 * Mép ĐỨNG YÊN vẫn được kẹp lại trước khi kẹp mép đang kéo, và thứ tự ấy là bắt buộc: nếu mép kia
 * đang nằm ngoài cửa sổ (dữ liệu méo, xem `cuaSoCue`) thì lấy nó làm chặn cho mép này là chuyển
 * cái méo sang bên lành. Kẹp nó trước ⇒ cả hai mép ra khỏi hàm này đều nằm trong cửa sổ, luôn.
 */
export function coGianOPhuDe(
  cues: readonly CuePhuDe[],
  chiSo: number,
  mep: 'dau' | 'cuoi',
  giayMoi: number,
  daiClip: number,
): CuePhuDe[] {
  const cue = cues[chiSo];
  if (!cue) return cues.slice();
  const { lo, hi } = cuaSoCue(cues, chiSo, daiClip);
  if (mep === 'dau') {
    const ketThuc = Math.min(Math.max(cue.ketThuc, lo + SAN_THOI_LUONG_CUE), hi);
    const batDau = Math.max(lo, Math.min(giayMoi, ketThuc - SAN_THOI_LUONG_CUE));
    return thayCue(cues, chiSo, { ...cue, batDau, ketThuc });
  }
  const batDau = Math.max(lo, Math.min(cue.batDau, hi - SAN_THOI_LUONG_CUE));
  const ketThuc = Math.min(hi, Math.max(giayMoi, batDau + SAN_THOI_LUONG_CUE));
  return thayCue(cues, chiSo, { ...cue, batDau, ketThuc });
}
