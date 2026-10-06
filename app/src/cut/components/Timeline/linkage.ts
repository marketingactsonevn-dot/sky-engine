/**
 * How an add-in stands with respect to the clip it claims to belong to.
 *
 * In its own module rather than inside `Timeline.tsx` for two reasons: that file may export only a
 * component (a second export makes Vite Fast Refresh full-reload the page and drop the in-memory cut
 * list), and this rule decides whether the operator is warned that work is silently not being
 * exported — which makes it worth being able to test on its own.
 */

import type { VideoSegment } from '../../types';
import { displayDuration } from '../../core/segmentQueries';
// Sàn «đáng một lần re-encode» — MỘT nguồn duy nhất, dùng chung với `addInWindow` của exporter.
import { MIN_ADD_IN_WINDOW_SEC } from '../../core/addInCoverage';

/**
 *   • `owned`  — attached, and it still overlaps that clip's drawn window: linkage sống và nó
 *                được nung vào chính clip chủ.
 *   • `moved`  — attached, nhưng đã kéo khỏi chủ. NGHĨA ĐỔI TỪ 21/08 (Mũi O): exporter nung theo
 *                GIAO NHAU nên nó VẪN vào mọi clip nó đang đè — thứ mất là tính kéo-theo
 *                (linkage trỏ vào một clip nó không còn nằm trên). Badge cam giờ là cảnh báo
 *                linkage + một cú bấm chuyển chủ, không còn là «công bị mất».
 *   • `orphan` — attached to nothing at all. Vẫn KHÔNG được xuất (luật giao nhau chỉ nung add-in
 *                có gắn ít nhất một clip); the same one click fixes it.
 */
export type LinkState = 'owned' | 'moved' | 'orphan';

/**
 * `owned` requires BOTH an attachment and an overlap — đó là trạng thái «linkage đang nói thật».
 * Phép giao dưới đây dùng chung sàn `MIN_ADD_IN_WINDOW_SEC` với `addInWindow`
 * (core/addInCoverage.ts), là chính phép toán exporter dùng để quyết định nung, nên badge và file
 * ra không thể lệch nhau về một add-in chỉ chạm mép clip.
 */
export function linkStateOf(
  segments: VideoSegment[],
  ownerId: string | undefined,
  startSec: number,
  durationSec: number,
): LinkState {
  if (!ownerId) return 'orphan';
  const owner = segments.find((s) => s.id === ownerId);
  if (!owner) return 'orphan';

  const ownerEnd = owner.timelineStart + displayDuration(owner);
  const overlap =
    Math.min(ownerEnd, startSec + durationSec) - Math.max(owner.timelineStart, startSec);

  /* The same "worth a re-encode" floor `clipWindow` uses in the exporter, so the badge on screen
     and the decision in the render cannot disagree about an item that only just clips its owner's
     edge. NAY LÀ IMPORT, KHÔNG CÒN GÕ TRẦN (dọn 26/08): hai chú thích ngay trên đã tự khai là
     «dùng chung sàn 0,02 s» trong khi con số vẫn được chép tay ở đây — đúng cái cửa để một lần
     sửa `MIN_ADD_IN_WINDOW_SEC` bên exporter làm badge nói một đằng, file ra một nẻo. */
  return overlap > MIN_ADD_IN_WINDOW_SEC ? 'owned' : 'moved';
}

/**
 * CÓ VẼ HUY HIỆU LINK LÊN THẺ KHÔNG — luật hiển thị, tách khỏi luật trạng thái ngay trên.
 *
 * ĐỔI 05/09 THEO LỖI 2.3 CỦA ĐẠI CA. Nguyên văn: «Lớp chữ và ảnh hiện một liên kết tới clip nằm
 * dưới. Chúng phải là lớp timeline ĐỘC LẬP, như CapCut hay Premiere.» Ảnh gửi kèm: chip xanh
 * «🔗 #3 Clip 03» đóng trên thẻ overlay.
 *
 * BA TRẠNG THÁI, BA CÂU TRẢ LỜI KHÁC NHAU — và chỉ một trong ba còn đáng chiếm chỗ trên thẻ:
 *
 *   · `owned`  → KHÔNG VẼ. Từ 21/08 (Mũi O) exporter nung theo GIAO NHAU, nên quyền sở hữu
 *                (`overlayIds`) không còn quyết định overlay có vào file hay không — nó chỉ còn
 *                là dây kéo-theo. Một chip xanh đọc là «lớp này thuộc về Clip 03» trong khi lớp
 *                ấy thật sự đứng theo thời gian của chính nó là màn hình NÓI SAI về mô hình, và
 *                đó đúng là điều Đại ca đọc được từ nó. Sự gắn kết vẫn còn nguyên trong máy
 *                (exporter cần một mối để biết clip nào phải re-encode) — nó chỉ thôi giả vờ là
 *                một quan hệ người dùng phải quản.
 *   · `moved`  → CHỈ VẼ KHI LINKAGE ĐANG BẬT. Đây thuần tuý là lời cảnh báo về dây kéo-theo
 *                («lớp này không còn đi cùng clip nào»). LINKAGE tắt thì không có dây nào để
 *                đứt, nên câu ấy vô nghĩa; add-in vẫn được nung vào mọi clip nó đè.
 *   · `orphan` → LUÔN VẼ. Đây là câu duy nhất còn nói về FILE RA: không gắn clip nào thì không
 *                vào file nào. Một cảnh báo «công đang lặng lẽ không được xuất» là thứ cuối cùng
 *                được phép biến mất khỏi thẻ (cùng lẽ với `compact` của `LinkBadge`).
 */
export function hienHuyHieuLink(state: LinkState, linkageOn: boolean): boolean {
  if (state === 'orphan') return true;
  if (state === 'owned') return false;
  return linkageOn;
}

/* ══════════════════════════════════════════════════════════════════════════════════════════════
 * MỘT CHỖ HAI TỜ KHAI CHƯA KHỚP NHAU — GHI RA ĐỂ BOSS CHỐT, MŨI 08/09 CỐ Ý KHÔNG SỬA
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 *
 * Chú thích của `moved` ngay trên nói: «thứ mất là tính kéo-theo (linkage trỏ vào một clip nó
 * không còn nằm trên)». Nhưng `relayout()` bên `useStore.ts` thì KHÔNG hỏi câu ấy: nó dời MỌI
 * add-in mà một clip là chủ DUY NHẤT (`soleOwners` + `shiftLinked`), bất kể add-in ấy còn đè lên
 * clip hay đã bị người dựng mang đi nơi khác. Nên hôm nay, với LINKAGE BẬT:
 *
 *   · thẻ vẽ huy hiệu cam «lớp này không còn đi cùng clip nào»,
 *   · mà mọi cú dời clip (kéo, đổi thứ tự, xoá clip khép khe, magnet dồn) VẪN kéo nó đi theo.
 *
 * ĐO ĐƯỢC (`check:cut:keotieng` §6, dải tiếng tách của C2 mang tay sang mốc 300 s, tức KHÔNG còn
 * giao với clip chủ ⇒ trạng thái `moved`):
 *
 *     §6a LINKAGE TẮT (mặc định `trackLinkage: false`) — dời clip chủ 30 s ⇒ dải đứng yên  ✓
 *     §6b LINKAGE BẬT                                   — dời clip chủ 30 s ⇒ dải đi 30 s  ← đây
 *
 * VÌ SAO MŨI NÀY KHÔNG TỰ SỬA. Đường Boss thật sự chạy là §6a (LINKAGE tắt là mặc định, và là
 * quyết định 05/09), nên đây KHÔNG phải cái đang gây ra lỗi «tách tiếng rồi dời dải mà tiếng
 * không đi theo» — cái ấy là nam châm, đã dựng lại được và đã chữa ở `snapping.ts`. Còn sửa chỗ
 * này là ĐỔI CÁCH DỰNG PHIM cho người đã bật LINKAGE, nên nó phải là một lựa chọn có mặc định
 * giữ nguyên hành vi cũ, và Boss phải chốt trước. Một dòng đoán ở đây là đúng cái đã làm vùng
 * này hỏng ba lần.
 *
 * NẾU BOSS CHỐT SỬA, đây là hình dạng của bản sửa (một vế, trong `shiftLinked` của `useStore.ts`):
 * chỉ kéo theo add-in nào còn `linkStateOf(...) === 'owned'` — tức còn đè lên clip chủ. Lúc ấy
 * huy hiệu cam và hành vi nói cùng một câu, và dải người dựng đặt tay được để yên.
 * ═════════════════════════════════════════════════════════════════════════════════════════════ */
