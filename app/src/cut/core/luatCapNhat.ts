/**
 * LUẬT CẬP NHẬT CLIP — MỘT CỬA cho mọi phép sửa clip hình của store Fast Cut (HM-KT-13).
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO CÓ FILE NÀY
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * Một clip có BA đại lượng gốc — `startTime`/`endTime` (giây NGUỒN, chỗ FFmpeg cắt) và `tocDo` —
 * và một chùm đại lượng SUY RA từ chúng: bề dài trên thước (đoạn nguồn / rate), đường cong biến đổi
 * (mốc tính bằng giây RA kể từ đầu clip), mép vẽ. Trước khi có file này mỗi cửa sửa clip tự suy lại phần của
 * nó: `updateSegment` dời gốc đường cong sau khi kẹp, `setSegmentTocDo` đổi nhịp đường cong,
 * `splitInto` dời gốc nửa sau bằng một công thức thứ ba — ba bản, ba chỗ để lệch. Và lỗi đã tái phát
 * ít nhất hai đợt đúng ở khe giữa các bản ấy (khối G 13/09: sáu chỗ quên chia tốc độ; khối I:
 * sáu chỗ nữa). Nay cả ba cửa gọi `apLuat`, và mỗi phép suy sống ĐÚNG MỘT LẦN trong bảng dưới.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * KHUNG: SUY RỒI ÉP, KÍCH HOẠT THEO TRƯỜNG
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * Học kiến trúc (không chép mã) từ OpenCut bản cũ — tag `pre-rewrite` @ 238750c0,
 * `apps/web/src/timeline/update-pipeline.ts` (MIT, © 2025-2026 OpenCut): mảng luật
 * `{ triggers, apply }`, chạy nhóm SUY trước (luật được phép NỚI tập trường đã đổi — đổi tốc độ kéo
 * theo đổi độ dài), rồi nhóm ÉP (chỉ kẹp bất biến). Khác OpenCut ở chỗ mô hình: OpenCut lưu
 * `duration` + `trimStart/trimEnd` nên luật tốc độ của nó TÍNH LẠI `duration`; SKY không lưu độ dài
 * nào — bề dài trên thước luôn suy từ `endTime − startTime` qua `rateCuaClip` (`segmentQueries.ts`),
 * nên luật SKY không bao giờ ghi một độ dài, chỉ ghi những thứ ĐO BẰNG giây ra (mốc đường cong).
 *
 * LÀM TRÒN / KẸP MỘT LẦN, Ở ĐẠI LƯỢNG GỐC: luật đầu bảng suy (`kep-nguon`) kẹp `startTime`/`endTime`
 * vào nguồn; mọi luật sau đọc số ĐÃ kẹp. Nhát tách cũng vậy: điểm cắt NGUỒN là đại lượng gốc (chỗ
 * FFmpeg cắt), dịch gốc đường cong của nửa sau suy từ nó chứ không từ giây thước người dùng bấm.
 *
 * KHÔNG ÉP fade hình/tiếng, chuyển cảnh, mốc ngoài mép theo độ dài mới — CÓ CHỦ Ý. Đường xuất đã kẹp
 * chúng lúc dựng argv (`sourceAudioSteps`, `planAddIns`, `kepChuyenCanh`), và kẹp ở store là PHÁ DỮ
 * LIỆU khi đổi ý: fade-ra 8 s trên clip 10 s, đặt 4× (2,5 s), trả về 1× — kẹp ở đây thì fade còn
 * 2,5 s. Cùng lý lẽ «mốc ngoài mép sống sót» của `chuanHoa` (duongCong.ts).
 *
 * PHẠM VI: chỉ clip HÌNH (`VideoSegment`). Nhạc, dải tiếng, luật câm/mở tiếng không đi qua đây.
 * Thước (vị trí trên track) cũng không — dồn khít / kéo add-in theo là việc CẤP TRACK của store
 * (`packTimeline`, `relayout`), vì một luật trên MỘT clip không nhìn thấy hàng xóm.
 *
 * Gate: `check:cut:luat` (scripts/cut/verify-luat-cap-nhat.ts) — khung, bảng luật, 10 000 ca ngẫu
 * nhiên cho bất biến «giây ra = giây nguồn / tốc độ», đối chứng dương gỡ từng luật.
 */

import type { VideoSegment } from '../types';
import { doiNhipBienDoi } from './bienDoiClip';
import { doiGocDuongCong } from './duongCong';
import { MIN_SEGMENT_SEC, doDaiDoanNguon, doDaiFootageTrenThuoc, exactTimelineDuration } from './segmentQueries';
import { chuanTocDo, giayClipTaiGiayNguon, giayRaTheoDuong, laTocDoThuong, rateCuaClip } from './tocDo';
import { chuanGiuKhung, doiNhipMocCoGiu, giayGiuCuoi, giayGiuDau } from './giuKhung';
import type { BienDoiClip } from './bienDoiClip';

export type TruongClip = keyof VideoSegment;

export interface NguCanhLuat {
  /**
   * Độ dài nguồn CỦA CLIP, giây — trần của phép kẹp `startTime`/`endTime`.
   *   · `> 0` — đã đo: kẹp trần + sàn.
   *   · `0`   — CHƯA đo: không kẹp trần (kẹp theo một trần đoán là chặt cụt clip của file chưa chép
   *             xong), vẫn kẹp sàn.
   *   · `null` — KHÔNG kẹp nguồn: chỉ nhát tách dùng. Hai nửa là hai lát của một đoạn đã kẹp, và
   *             người gọi đã giữ điểm cắt cách hai mép ≥ `MIN_SEGMENT_SEC` giây THƯỚC; kẹp lại theo
   *             giây NGUỒN sẽ nới nửa ngắn của clip 0,25× và làm hai nửa chồng footage lên nhau.
   */
  giayNguon: number | null;
}

export interface KetQuaLuat {
  clip: VideoSegment;
  /** Trường luật vừa đổi THÊM ngoài patch — nới tập kích hoạt cho các luật sau. */
  doiThem?: readonly TruongClip[];
}

export interface LuatCapNhat {
  /** Tên ngắn — gate và đối chứng dương gỡ đúng một luật theo tên. */
  ten: string;
  /** Có ít nhất một trường này trong tập «đã đổi» thì luật chạy. */
  kichHoat: readonly TruongClip[];
  /**
   * `clip` = clip ĐANG DỰNG (clip cũ ⊕ patch ⊕ các luật đứng trước); `clipCu` = clip trước khi sửa.
   * Trả clip mới — không bao giờ sửa tại chỗ.
   */
  ap(vao: { clip: VideoSegment; clipCu: VideoSegment; patch: Partial<VideoSegment>; ngs: NguCanhLuat }): KetQuaLuat;
}

export interface BangLuat {
  suy: readonly LuatCapNhat[];
  ep: readonly LuatCapNhat[];
}

/**
 * KẸP ĐIỂM VÀO/RA VÀO NGUỒN — đại lượng gốc, nên đứng ĐẦU bảng suy.
 *
 * **A row whose footage is not in this file is refused, not folded onto the tail.** When the log
 * describes a longer shoot than the loaded master, `limit - MIN_SEGMENT_SEC` is BELOW such a row's
 * own in-point, so clamping would propose an out before the in and then repair it by dragging the
 * in-point to the end of the file — a correctly named 0.2-second clip of the wrong footage, with a
 * plausible timecode on the card and nothing anywhere to say the log had been overwritten.
 *
 * Clamping is right for a trim that reaches past the end of real footage. It is wrong for a row that
 * was never in this file: the log is the deliverable, the app has no idea which scene the operator
 * meant, and `buildExportPlan` already refuses those rows by name at render time with a sentence
 * explaining the mismatch. So the patch is dropped and the row keeps what the log said.
 *
 * `giayNguon` 0 = chưa đo = không có trần: kẹp theo một trần đoán (`|| 3600`) chặt cụt clip của một
 * file chưa chép xong, và thẻ vẫn in một timecode trông hợp lý.
 *
 * The guard lives at the store's door rather than in the gesture because every caller can trip it —
 * the trim handles, the numeric in/out editor, and the Q/W keys.
 */
const kepNguon: LuatCapNhat = {
  ten: 'kep-nguon',
  kichHoat: ['startTime', 'endTime'],
  ap: ({ clip, clipCu, patch, ngs }) => {
    if (ngs.giayNguon === null) return { clip };
    if (patch.startTime === undefined && patch.endTime === undefined) return { clip };
    const limit = ngs.giayNguon > 0 ? ngs.giayNguon : Number.POSITIVE_INFINITY;
    // At or past the end of the loaded master: there is no footage to point at, so the retime half
    // of the patch is dropped and everything else in it still applies.
    if (clip.startTime >= limit) return { clip: { ...clip, startTime: clipCu.startTime, endTime: clipCu.endTime } };
    const start = Math.max(0, Math.min(clip.startTime, limit - MIN_SEGMENT_SEC));
    const end = Math.max(start + MIN_SEGMENT_SEC, Math.min(clip.endTime, limit));
    return { clip: { ...clip, startTime: start, endTime: end } };
  },
};

/**
 * ĐIỂM VÀO ĐỔI ⇒ DỜI GỐC ĐƯỜNG CONG BIẾN ĐỔI. Mốc tính bằng giây RA kể từ đầu clip, nên bớt Δ giây
 * nguồn ở đầu là mọi mốc lùi Δ / rate giây — không thì chuyển động trôi trên footage (FC-2, 11/09).
 *
 * Dịch đo bằng rate CŨ: đường cong trước luật đang ở hệ giây ra của clip cũ. Nếu cùng patch đổi cả
 * tốc độ, luật `toc-do` ĐỨNG SAU đổi nhịp phần đã dời — thứ tự trong bảng là một phần của luật.
 * `doiGocDuongCong` chỉ DỜI, không cắt (mốc ra ngoài mép sống sót — xem chú thích của nó).
 */
const gocDuongCong: LuatCapNhat = {
  ten: 'goc-duong-cong',
  kichHoat: ['startTime'],
  ap: ({ clip, clipCu }) => {
    if (!clip.bienDoi?.duongCong || clip.startTime === clipCu.startTime) return { clip };
    /* HM-FC-08: clip cũ có ĐƯỜNG tốc độ ⇒ dịch = giây RA của điểm vào mới trên ánh xạ CŨ (đúng chỗ khung ấy nằm
       trên thước — nửa sau của nhát cắt dời đúng L·x). Không ramp ⇒ đúng phép chia cũ. */
    const duongCu = clipCu.tocDo?.duong;
    const dich = duongCu
      ? giayRaTheoDuong(duongCu, doDaiDoanNguon(clipCu), clip.startTime - clipCu.startTime)
      : giayClipTaiGiayNguon(clip.startTime - clipCu.startTime, rateCuaClip(clipCu));
    return {
      clip: { ...clip, bienDoi: { ...clip.bienDoi, duongCong: doiGocDuongCong(clip.bienDoi.duongCong, dich, exactTimelineDuration(clip)) } },
      doiThem: ['bienDoi'],
    };
  },
};

/**
 * TỐC ĐỘ ĐỔI ⇒ chuẩn hoá trường `tocDo` + ĐỔI NHỊP đường cong.
 *
 * Chuẩn hoá: kẹp 0,25…4 (`tocDoHangSo`); 1× (hay `null`/vắng) ⇒ XOÁ hẳn trường, để file lưu không
 * mang rác và ô 21 của con dấu về rỗng — clip cũ không stale.
 * Đổi nhịp: mốc là giây RA; giây nguồn của một mốc = t × rate, nên giữ mốc trên CÙNG khung hình
 * nguồn là nhân t với rateCũ / rateMới.
 */
const tocDo: LuatCapNhat = {
  ten: 'toc-do',
  kichHoat: ['tocDo'],
  ap: ({ clip, clipCu }) => {
    /* HM-FC-08: `chuanTocDo` — không đường thì ĐÚNG `tocDoHangSo(rate, giuCaoDo)` như trước; có đường thì chuẩn hoá
       điểm, `rate` = trung bình (một nguồn sự thật: `rateCuaClip` tính lại từ đường), đường phẳng hạ về hằng. */
    const moi = clip.tocDo ? chuanTocDo(clip.tocDo) : null;
    let ra: VideoSegment;
    if (moi === null || laTocDoThuong(moi)) {
      const { tocDo: _bo, ...conLai } = clip;
      void _bo;
      ra = conLai as VideoSegment;
    } else {
      ra = { ...clip, tocDo: moi };
    }
    if (ra.bienDoi) {
      const dau = giayGiuDau(ra);
      ra = {
        ...ra,
        bienDoi: dau === 0 && giayGiuCuoi(ra) === 0
          ? doiNhipBienDoi(ra.bienDoi, rateCuaClip(clipCu) / rateCuaClip(ra))
          /* HM-FC-07: clip có giữ khung — phần giữ đầu không co giãn, phần footage co giãn, phần giữ cuối
             dời theo đuôi footage. Độ dài footage CŨ đo bằng rate cũ trên đoạn nguồn ĐÃ qua các luật trước. */
          : doiNhipBienDoiCoGiu(
              ra.bienDoi,
              dau,
              doDaiFootageTrenThuoc({ startTime: ra.startTime, endTime: ra.endTime, tocDo: clipCu.tocDo }),
              doDaiFootageTrenThuoc(ra),
            ),
      };
    }
    return { clip: ra, doiThem: ['bienDoi'] };
  },
};

function doiNhipBienDoiCoGiu(b: BienDoiClip, dau: number, daiCu: number, daiMoi: number): BienDoiClip {
  if (!b.duongCong) return b;
  const dc = Object.fromEntries(
    Object.entries(b.duongCong).map(([k, p]) => [k, p?.map((m) => ({ ...m, tSec: doiNhipMocCoGiu(m.tSec, dau, daiCu, daiMoi) }))]),
  );
  return { ...b, duongCong: dc };
}

/**
 * GIỮ KHUNG ĐỔI (HM-FC-07) ⇒ chuẩn hoá trường + DỜI GỐC đường cong theo phần giữ ĐẦU.
 *
 * Chuẩn hoá qua `chuanGiuKhung` (kẹp 0…10 s, làm tròn ms; cả hai đầu 0 ⇒ XOÁ trường — phần `~giu…`
 * của ô 21 con dấu biến mất, file lưu không mang rác). Đường cong NEO vào footage (cùng luật với `goc-duong-cong`): thêm Δ giây
 * giữ đầu là footage bắt đầu muộn Δ giây trên thước, nên mọi mốc lùi về sau Δ — không thì chuyển động
 * đang canh một cử chỉ trên hình trôi sang phần đứng hình. Giữ CUỐI không dời gì (footage không nhích).
 */
const giuKhungLuat: LuatCapNhat = {
  ten: 'giu-khung',
  kichHoat: ['giuKhung'],
  ap: ({ clip, clipCu }) => {
    const moi = chuanGiuKhung(clip.giuKhung);
    let ra: VideoSegment;
    if (!moi) {
      const { giuKhung: _bo, ...conLai } = clip;
      void _bo;
      ra = conLai as VideoSegment;
    } else {
      ra = { ...clip, giuKhung: moi };
    }
    const them = giayGiuDau(ra) - giayGiuDau(clipCu);
    if (them !== 0 && ra.bienDoi?.duongCong) {
      ra = { ...ra, bienDoi: { ...ra.bienDoi, duongCong: doiGocDuongCong(ra.bienDoi.duongCong, -them, exactTimelineDuration(ra)) } };
      return { clip: ra, doiThem: ['bienDoi'] };
    }
    return { clip: ra };
  },
};

/**
 * THƯỚC KHÔNG ÂM — mép trái một clip không bao giờ nằm trước giây 0 (cùng luật `moveSegment` kẹp
 * `-earliest`, và luật `startTime ≥ 0` của OpenCut). Hôm nay không cửa nào gửi số âm; luật ở đây để
 * cửa thứ n+1 không phải tự nhớ.
 */
const thuocKhongAm: LuatCapNhat = {
  ten: 'thuoc-khong-am',
  kichHoat: ['timelineStart'],
  ap: ({ clip }) => (clip.timelineStart < 0 ? { clip: { ...clip, timelineStart: 0 } } : { clip }),
};

/** THỨ TỰ LÀ LUẬT: kẹp gốc → dời gốc đường cong (hệ rate cũ) → giữ khung (dời theo phần giữ đầu) → đổi nhịp theo rate mới. */
export const BANG_LUAT: BangLuat = Object.freeze({
  suy: Object.freeze([kepNguon, gocDuongCong, giuKhungLuat, tocDo]),
  ep: Object.freeze([thuocKhongAm]),
});

/**
 * ÁP MỘT PATCH LÊN MỘT CLIP qua bảng luật — cửa duy nhất mà `updateSegment`, `setSegmentTocDo` và
 * nhát tách của store dùng.
 *
 * Tập «đã đổi» khởi đầu = các khoá có mặt trong patch (có mặt, kể cả mang `undefined` — «xoá tốc độ»
 * là `{ tocDo: undefined }`). Patch không chạm trường kích hoạt nào (đổi tên, KEEP, màu, LUT…) ra
 * đúng `{ ...clipCu, ...patch }` như trước khi có file này.
 */
export function apLuat(
  clipCu: VideoSegment,
  patch: Partial<VideoSegment>,
  ngs: NguCanhLuat,
  bang: BangLuat = BANG_LUAT,
): VideoSegment {
  let clip: VideoSegment = { ...clipCu, ...patch };
  const daDoi = new Set<TruongClip>(Object.keys(patch) as TruongClip[]);
  for (const luat of bang.suy) {
    if (!luat.kichHoat.some((t) => daDoi.has(t))) continue;
    const kq = luat.ap({ clip, clipCu, patch, ngs });
    clip = kq.clip;
    for (const t of kq.doiThem ?? []) daDoi.add(t);
  }
  for (const luat of bang.ep) {
    if (!luat.kichHoat.some((t) => daDoi.has(t))) continue;
    clip = luat.ap({ clip, clipCu, patch, ngs }).clip;
  }
  return clip;
}
