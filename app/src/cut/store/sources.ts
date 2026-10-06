/**
 * MULTI-SOURCE (MŨI M, 20/08) — hàm THUẦN quanh danh sách nguồn.
 *
 * File .ts riêng chứ không nằm trong useStore.ts hay một component, vì hai luật đã trả giá:
 *   · Fast Refresh: hàm thuần chung sống trong file component là mỗi lần sửa mất cut list in-memory.
 *   · Store và service cùng cần `sourceOf` (SegmentCard đọc thumb theo nguồn của CLIP, exporter
 *     điền inputPath theo nguồn của CLIP) — hai bản chép tay là hai chỗ để lệch nhau đúng kiểu
 *     «31 file đúng tên sai footage» mà repo này sinh ra để chống.
 */

import { isTauri } from '../engine/native';
import type { ProbeResult } from '../core/types';
import type { SourceRef } from '../engine/types';
import type { VideoSegment } from '../types';

/**
 * Một nguồn đã nạp. `id` sinh từ `newId('nguon')`, KHÔNG dùng path làm id: path đổi khi người
 * dùng dời file rồi chọn lại, còn segment.sourceId đã ghi vào file dự án thì phải sống lâu hơn
 * chỗ đứng của file.
 */
export interface SourceEntry {
  id: string;
  ref: SourceRef;
  /** ffprobe của CHÍNH nguồn này — mỗi nguồn một sàn seek (startTimeSec) KHÁC NHAU. */
  probe: ProbeResult | null;
  /** URL phát được: `asset://` trên desktop, `blob:` trên web. Null khi chưa dựng/không dựng nổi. */
  url: string | null;
}

/**
 * ═══════════════════════════════════════════════════════════════════════════════════════════════
 * TRẦN SỐ NGUỒN — ĐÃ ĐO, 08/09/2026. TRƯỚC NGÀY ẤY CON SỐ 6 LÀ MỘT SỐ ĐẶT TẠM CHƯA AI ĐO.
 * ═══════════════════════════════════════════════════════════════════════════════════════════════
 *
 * Chú thích cũ ở đúng chỗ này tự khai: «chưa đo RAM thật … trần thật nằm ở UX danh sách». Nay đã
 * đo, trong WKWebView THẬT của bản dev, bằng `app/scripts/tukiem/chay-do-nguon.mjs`
 * (`?kichban=nguon` → `src/cut/tukiem/doNguon.tsx`), fixture 96 video 1080p dựng bằng ffmpeg
 * sidecar. Ba đối chứng dương xanh trong lượt lấy số (rAF có bắn · thước nhịp thấy một cú đốt
 * 150 ms · thước RAM nhận ra ĐÚNG tiến trình WebContent qua tín hiệu 256 MB):
 *
 *   số nguồn      6       12      24      48      96        96 nguồn + 384 clip
 *   RSS WebContent   536 MB  551     567     624     656 MB        810 MB
 *   thẻ <video> sống    1       1       1       1       1             1
 *   ghi store / nguồn  ~1 ms   ~1      ~1      ~1      ~1 ms         —
 *   ffprobe / nguồn    31 ms   33      31      28      32 ms         —
 *   dựng lại timeline  33 ms   34      32      44      52 ms        87 ms
 *   cuộn p50/p95    17/18   17/18   17/18   17/18   17/32 ms     17/23 ms
 *   khung rơi (>32ms)   0       0       0       0     4/88            0/88
 *
 * BA KẾT LUẬN, VÀ CHÚNG ĐỔI HẲN CÂU TRẢ LỜI:
 *   ① SỐ THẺ `<video>` KHÔNG TĂNG THEO SỐ NGUỒN. Đây là cái nghi ngờ đắt nhất («WebKit chỉ cho
 *      một số ít phần tử media sống cùng lúc») và nó KHÔNG áp vào đây: preview có ĐÚNG hai khe
 *      cố định (FC-09, `components/videoSlots.ts`) còn ô ảnh đi qua ĐÚNG MỘT thẻ worker singleton
 *      (`services/thumbnailService.ts`). Sáu nguồn hay chín mươi sáu nguồn thì cũng chừng ấy thẻ.
 *   ② MỘT NGUỒN TRÊN DESKTOP TỐN ~1,3 MB RSS (536 → 656 MB khi đi từ 6 lên 96). Đúng như dòng
 *      chú thích cũ đoán: desktop chỉ giữ path + probe. Cache ô ảnh thì có trần RIÊNG của nó
 *      (`TRAN_CACHE` = 200 mục, LRU) nên nó KHÔNG nhân theo số nguồn.
 *   ③ VẾT NẶNG ĐẦU TIÊN ĐO ĐƯỢC Ở KHOẢNG 96 NGUỒN, và nó nằm ở NHỊP CUỘN chứ không ở RAM:
 *      p95 đi từ 18 ms lên 32 ms và 4 trong 88 khung rớt dưới 30 fps. Tới 48 nguồn thì mọi cột
 *      đều phẳng. (Cắt 96 nguồn ấy thành 384 clip lại KHÔNG rơi khung nào — nên thứ nặng là số
 *      THANH NGUỒN cùng vẽ, không phải số clip.)
 *
 * NÊN: BẢN CÀI KHÔNG CÒN TRẦN CỨNG. Boss nói thẳng «tôi không muốn giới hạn như vậy», và số đo
 * không tìm ra một bức tường nào để bênh cho con số 6. Thay vào đó là một CẢNH BÁO MỀM khi vượt
 * vùng đã đo sạch — nói ra con số, không chặn tay.
 *
 * BẢN WEB THÌ GIỮ TRẦN, và giữ vì một lý do KHÁC hẳn — không phải vì rụt rè: ở đó mỗi nguồn là
 * một `objectURL` per-file sống trong chính tiến trình trang (`engine/web.ts`), `pickSources`
 * không có ffprobe nên độ dài phải đo bằng một thẻ `<video>` cho TỪNG file, và `maxSourceBytes`
 * của WebEngine nhỏ hơn hẳn. Đó là một hình thù chi phí khác, CHƯA ĐO — nên nó giữ nguyên con số
 * đã phát hành, và ghi rõ ở đây rằng nó vẫn đang chờ người đo.
 */

/** Trần CỨNG của bản WEB — con số đã phát hành, chưa đo, giữ nguyên có chủ ý (xem trên). */
export const TRAN_NGUON_WEB = 6;

/** Số nguồn đã đo SẠCH: tới đây mọi cột số đều phẳng (08/09). */
export const NGUON_DA_DO_SACH = 48;

/** Số nguồn đo được vết nặng ĐẦU TIÊN — nhịp cuộn p95 18 → 32 ms, 4/88 khung rơi (08/09). */
export const NGUON_BAT_DAU_NANG = 96;

/**
 * Trần số nguồn ĐANG HIỆU LỰC. `Infinity` trên bản cài (không trần cứng), `TRAN_NGUON_WEB` trên
 * bản web.
 *
 * HÀM chứ không phải hằng, và đó là chủ ý: một hằng chốt lúc nạp module thì gate chạy dưới `tsx`
 * (không có `window`) VĨNH VIỄN chỉ nhìn thấy nhánh web, tức luật của bản cài — nhánh Boss thật
 * sự dùng — không có cổng nào canh. Là hàm thì `verify-ca-bien.ts` dựng được cả hai đời bằng
 * cách gắn/gỡ `__TAURI_INTERNALS__`, và nó canh cả hai.
 */
export function tranNguon(): number {
  return isTauri() ? Number.POSITIVE_INFINITY : TRAN_NGUON_WEB;
}

/**
 * Nguồn của một clip. `sourceId === undefined` nghĩa là NGUỒN CHÍNH (sources[0]) — quy ước
 * tương thích ngược: mọi segment sinh trước Mũi M không mang trường này và phải tiếp tục trỏ
 * đúng vào master duy nhất của nó.
 */
export function sourceOf(
  sources: readonly SourceEntry[],
  segment: Pick<VideoSegment, 'sourceId'> | undefined,
): SourceEntry | null {
  return sourceEntryOf(sources, segment?.sourceId);
}

/**
 * BẢN ĐỒ id → nguồn, MEMO THEO THAM CHIẾU MẢNG (hiệu năng 04/09).
 *
 * `sources` là mảng bất biến của store: mọi đường ghi đều thay mảng mới, còn giữa hai lượt ghi
 * thì cùng một tham chiếu. Nên WeakMap khoá theo mảng là một memo ĐÚNG mà không cần thêm trường
 * dẫn xuất vào store (thêm trường là thêm một chỗ phải cập nhật ở MỖI đường ghi `sources`). Bảy
 * selector ô ảnh/sóng của SegmentCard × N thẻ từng gọi `.find` mỗi lượt store đổi; nay là một
 * `Map.get`. Trả THAM CHIẾU CÓ SẴN trong store — đúng luật `check:selectors` (React #185).
 */
const banDoNguon = new WeakMap<readonly SourceEntry[], Map<string, SourceEntry>>();

export function sourceById(sources: readonly SourceEntry[]): Map<string, SourceEntry> {
  let map = banDoNguon.get(sources);
  if (!map) {
    map = new Map();
    for (const entry of sources) map.set(entry.id, entry);
    banDoNguon.set(sources, map);
  }
  return map;
}

/**
 * Nguồn theo `sourceId` — cùng quy ước với `sourceOf` (thiếu id hoặc id lạ ⇒ nguồn chính),
 * nhưng nhận id nguyên thuỷ để selector không phải dựng object `{ sourceId }` tại chỗ.
 */
export function sourceEntryOf(
  sources: readonly SourceEntry[],
  sourceId: string | undefined,
): SourceEntry | null {
  if (sources.length === 0) return null;
  if (!sourceId) return sources[0];
  return sourceById(sources).get(sourceId) ?? sources[0];
}

/**
 * Độ dài nguồn của MỘT clip — cho phép kẹp trim theo đúng file mà clip trỏ vào, thay vì theo
 * gương `videoDuration` (gương chỉ nói về nguồn đang preview; kẹp clip nguồn B bằng độ dài
 * nguồn A là đúng cái lỗi «cắt footage không tồn tại» mặc áo mới). 0 = chưa đo, nghĩa là
 * KHÔNG kẹp trần — cùng quy ước với luật `kep-nguon` (`core/luatCapNhat.ts`, qua `apLuat`).
 */
export function sourceDurationOf(
  sources: readonly SourceEntry[],
  segment: Pick<VideoSegment, 'sourceId'> | undefined,
  fallback: number,
): number {
  const entry = sourceOf(sources, segment);
  if (!entry) return fallback;
  // Segment không mang sourceId và entry là nguồn chính: gương videoDuration có thể biết nhiều
  // hơn probe (probe hỏng nhưng <video> đo được) — giữ fallback khi probe chưa có số.
  const measured = entry.probe?.durationSec ?? 0;
  if (Number.isFinite(measured) && measured > 0) return measured;
  return entry === sources[0] ? fallback : 0;
}

/**
 * Các clip trong `ids` có nằm trọn trên MỘT nguồn không. Nuôi luật «phase 1 chưa gộp xuyên
 * nguồn»: concat copy chỉ hợp lệ khi «cùng source ⇒ cùng codec sẵn» (luật đồng nhất codec ở engine/nhomGop.ts),
 * còn khác nguồn cùng khổ + ép precise là thí nghiệm của phase sau.
 */
export function segmentsShareSource(
  segments: readonly VideoSegment[],
  ids: readonly string[],
): boolean {
  const muon = new Set(ids);
  const keys = new Set<string>();
  for (const seg of segments) {
    // '' đại diện nguồn chính — undefined và sources[0].id là MỘT nguồn, không được đếm hai.
    if (muon.has(seg.id)) keys.add(seg.sourceId ?? '');
  }
  return keys.size <= 1;
}

/**
 * Chuẩn hoá khoá nguồn để so «cùng nguồn»: id thật, hoặc '' cho nguồn chính. Dùng chung giữa
 * `segmentsShareSource` và chỗ hiển thị, để hai nơi không tự bịa hai quy ước.
 */
export function sourceKeyOf(segment: Pick<VideoSegment, 'sourceId'>, mainId: string | null): string {
  if (!segment.sourceId) return '';
  return segment.sourceId === mainId ? '' : segment.sourceId;
}

/**
 * NHỮNG NGUỒN CÒN ĐƯỢC MỘT SEGMENT TRỎ VÀO — hợp đồng cho mọi bảng liệt kê «các clip của dự án».
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO CÓ HÀM NÀY (FC-STATE 3+4, 28/08 — dùng chung với mũi FC-UX)
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Đại ca báo: xoá hết clip mà «Remove Watermark vẫn thấy clip đã xoá». Hộp thoại ấy
 * (`components/WatermarkPanel.tsx`) liệt kê thẳng `sources` — và `sources` là DANH SÁCH FILE ĐÃ
 * MỞ, không phải danh sách clip của dự án. Hai thứ ấy trùng nhau cho tới lúc ai đó xoá clip.
 *
 * `deleteSegment` nay tự gỡ nguồn mồ côi (`goNguonMoCoi` trong `useStore.ts`), nên hai danh sách
 * lại trùng nhau ở đường XOÁ. Hàm này là **cái lưới thứ hai**: bất kỳ đường nào trong tương lai
 * bỏ segment mà quên gỡ nguồn (mở dự án lỗi, undo/redo lệch, một action mới) thì bảng liệt kê
 * vẫn không bày ra một video mà timeline đã quên. Rẻ hơn nhiều so với việc mỗi bảng tự nghĩ ra
 * quy ước riêng — đó chính là cách hai danh sách trôi ra xa nhau lần đầu.
 *
 * Cùng luật sở hữu với `sourceOf`/`removeSource`: segment không mang `sourceId` thuộc `sources[0]`.
 *
 * ⚠ TRẢ MẢNG MỚI ⇒ **KHÔNG được gọi thẳng trong một selector zustand** (§I-bis-3 và gate
 * `check:selectors`: mảng mới mỗi lượt so tham chiếu = vòng render vô hạn, lỗi React #185 đã làm
 * sập Fast Cut 20/08). Cách dùng đúng: lấy `sources` và `segments` bằng hai selector nguyên thuỷ
 * rồi bọc `useMemo(() => sourcesInUse(sources, segments), [sources, segments])`.
 */
export function sourcesInUse(
  sources: readonly SourceEntry[],
  segments: readonly VideoSegment[],
): SourceEntry[] {
  if (sources.length === 0) return [];
  const mainId = sources[0].id;
  const conTro = new Set(segments.map((s) => s.sourceId ?? mainId));
  return sources.filter((e) => conTro.has(e.id));
}
