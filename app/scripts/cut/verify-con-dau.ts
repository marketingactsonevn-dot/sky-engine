/**
 * GATE: CON DẤU CLIP CÓ NHỚ THIẾT LẬP TOÀN LÔ KHÔNG (ô 14).
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * LỖI GATE NÀY SINH RA ĐỂ BỊT — đo được trên bản 4.2.0, không phải giả định
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * `RenderSettings` (`src/cut/core/types.ts`) trước 30/08 KHÔNG xuất hiện trong bất kỳ lớp nào của
 * con dấu — không `segmentFingerprint`, không `exportSignature`. Nên sáu bước này chạy trọn, im
 * lặng, và kết thúc bằng một băng giao cho khách:
 *
 *   1. Đại ca cắt xong 17 clip → 17 file trên đĩa, 17 con dấu trong `cutFingerprints`.
 *   2. Đại ca đổi «FAST COPY» sang «FRAME EXACT» (hoặc đuôi file, hoặc encoder, hoặc CRF).
 *   3. Đại ca bấm RENDER.
 *   4. `pendingSegments` tính lại — con dấu Y HỆT, vì không ô nào nói về thiết lập lô.
 *   5. `PipelineBar` báo «file cũ còn khớp». KHÔNG GHI LẠI MỘT BYTE NÀO.
 *   6. Đại ca giao băng cắt theo thiết lập CŨ, và triệu chứng anh thấy là «app hỏng».
 *
 * Đúng cái bẫy đã trả giá một lần cho xoay/viền/bóng (`addInsDigestOf` ở `core/addInCoverage.ts`), ở tầng
 * cao hơn. Bịt bằng **ô 14** — `batchDigestOf`, đổ xuống TỪNG clip trước khi băm.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO PHẢI CÓ MÁY CANH, KHÔNG THỂ TRÔNG VÀO TRÍ NHỚ
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Ô 14 là loại mã KHÔNG AI THẤY khi nó biến mất: gỡ nó ra thì `tsc` xanh, mọi gate cũ xanh, giao
 * diện không đổi một pixel, và app chỉ nói dối vào đúng cái phút Đại ca sắp giao hàng. Sáu mũi
 * sau (F4 F5 F6 F9 F10 F12) đều mở hoặc đọc một ô trong con dấu, nên một lần «dọn dẹp» xoá nhầm
 * ở đây là sáu tính năng cùng sai theo.
 *
 * BỐN NHÓM PHÉP:
 *   A. ĐẾM — bao nhiêu ô trong con dấu, bao nhiêu file đọc con dấu. Số cứng, đổi là đỏ.
 *   B. PHỦ — bảng `RENDER_SETTINGS_DOI_BYTE` phải khai ĐỦ mọi trường của `RenderSettings`; thiếu
 *      trường nào thì IN RA TÊN trường ấy (không in được tên thì gate này vô dụng).
 *   C. CẶP XANH/ĐỎ TỰ SINH cho TỪNG trường của `RenderSettings` — không chép tay ba phép rồi
 *      quên trường thứ tư. Trường khai `true` ⇒ đổi nó một mình phải làm TOÀN BỘ clip stale;
 *      trường khai `false` ⇒ đổi nó một mình phải KHÔNG stale ai (phép NGHỊCH, canh chuyện nhét
 *      cả `RenderSettings` vào ô 14 — WS-FAST-CUT §4.5 cấm). Kèm C-bis (clip tự ghim `cutMode`) và
 *      C-ter (DÂY DẪN: người gọi có đưa thiết lập SỐNG vào không — `tsc` không bắt được kẻ
 *      truyền NHẦM, chỉ bắt được kẻ QUÊN).
 *   D. ĐỐI CHỨNG XANH — hai timeline giống hệt, cùng thiết lập ⇒ con dấu bằng nhau, không ai
 *      stale oan.
 * E–N canh từng ô theo clip; O là B + C cho `VideoSegment` — mọi trường của clip phải khai con dấu
 * biết nó qua cửa nào (`SEGMENT_TRUONG_CON_DAU`, bẫy K15).
 * T (A3, 25/09): con dấu CŨ thật (sinh trên cây bản cài 2.6) gặp chuỗi trộn lớp mặt nạ ĐÃ SỬA — đúng clip có lớp
 * hiệu chỉnh mang mặt nạ chờ render lại, mọi clip khác trùng từng byte.
 *
 * KHÔNG NẠP MODULE NÀO CỦA APP NGOÀI `core/` — cố ý, đo được 30/08: `src/cut/store/useStore.ts`
 * kéo theo một cây import đổi từng giờ, và trong một buổi nó gãy hai lần ngoài trình duyệt
 * (`import.meta.env.DEV` qua `cut/host.ts`, rồi `window is not defined` kể cả khi nạp qua vite),
 * làm đỏ 16 gate cùng lúc. Một gate canh ô 14 mà đỏ vì lane sóng âm của người khác là gate không
 * ai tin nữa — và gate không ai tin thì có người tắt. Nên phần «dây dẫn» soi MÃ NGUỒN.
 *
 * MẪU-SỐ-0 (luật repo): mỗi phép đếm đều tự kiểm mẫu khác rỗng trước khi so — một phép thử không
 * thể trượt thì tệ hơn là không có.
 *
 * BA PHÉP NGHỊCH ĐÃ CHẠY THẬT (30/08, không phải suy đoán — bài học cùng ngày: phép nghịch chạy
 * mà gate vẫn xanh nghĩa là gate canh nhầm chỗ):
 *
 *   1. Gỡ đúng dòng `batchDigestOf(settings)` khỏi `segmentFingerprint` ⇒ **7 đỏ / 33 xanh**:
 *      A(2) số ô 10 → 9 và ô cuối không còn là digest · C(4) mode · container · encoder · quality
 *      · C-bis clip ghim cutMode. **Năm phép nghịch của C VẪN XANH** (outputDir · concurrency ·
 *      writeManifest · overwrite · indexPrefix), D vẫn xanh. Nếu một ngày gỡ ô 14 mà ĐỎ CẢ CHÍN
 *      thì phép nghịch viết sai, và người sửa sẽ «chữa» bằng cách nhét trọn `RenderSettings` vào
 *      ô 14 — đúng cái WS-FAST-CUT §4.5 cấm.
 *   2. Thêm `pixelFormat` vào `RenderSettings` mà quên khai ở `RENDER_SETTINGS_DOI_BYTE` ⇒ nhóm B
 *      đỏ và IN RA TÊN: «QUÊN KHAI 1 trường: pixelFormat». `tsc` cũng đỏ ở 3 chỗ, cùng cái tên.
 *      Gate không in được tên trường thì gate ấy chưa dùng được.
 *   3. Đổi một lời gọi thành `pendingSegments(…, { ...cutSettings, encoder: 'auto' })` — tức ghim
 *      cứng đúng cái trường ô 14 sinh ra để canh ⇒ C-ter đỏ, in ra nguyên biểu thức. Bản đầu của
 *      C-ter chỉ hỏi «chuỗi có chứa chữ cutSettings không» và phép nghịch này CHẠY MÀ GATE VẪN
 *      XANH; nay nó đòi tham số cuối là ĐÚNG cái tên (cho phép tiền tố `state.`).
 */
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { addInsDigestOf, attachedAddInIds } from '../../src/cut/core/addInCoverage';
import {
  RENDER_SETTINGS_DOI_BYTE,
  O14_CHI_KHI_BAT,
  SEGMENT_TRUONG_CON_DAU,
  batchDigestOf,
  mergeOrderOf,
  pendingSegments,
  segmentFingerprint,
} from '../../src/cut/core/fingerprint';
import { MAT_NA_MAC_DINH } from '../../src/cut/core/matNa';
import { dinhDanhBamMat, dinhDanhDongDau } from '../../src/cut/core/banDoc';
import { KHOA_CHINH_MAU, KHOA_MIN_DA, PHIEN_BAN_TRON_MAT_NA_LOP } from '../../src/cut/engine/types';
import { DEFAULT_RENDER_SETTINGS } from '../../src/cut/core/types';
import type { RenderSettings } from '../../src/cut/core/types';
import type { MusicTrack, OverlayItem, VideoSegment } from '../../src/cut/types';
import { dangKyHieuUng } from '../../src/cut/hieuUng';
import { HIEU_UNG_THU } from './hieuUngThu';
import { CLIP_A3, CLIP_BI_ANH_HUONG, LOP_A3 } from './fixtures/conDauLopMatNaMau';

/* HM-KT-07: app chưa đăng ký hiệu ứng hình mới nào ⇒ trường `hieuUng` sẽ không bao giờ có một
   giá trị «khác gốc thật» cho khối O. Hiệu ứng THỬ của khung là giá trị ấy (và khối Q dùng nó). */
dangKyHieuUng(HIEU_UNG_THU);

const HERE = dirname(fileURLToPath(import.meta.url));
const APP = resolve(HERE, '..', '..');

let failed = 0;
let passed = 0;

function check(label: string, ok: boolean, detail: string): void {
  if (ok) {
    passed += 1;
    console.log(`  ✓ ${label}`);
  } else {
    failed += 1;
    console.log(`  ✗ ${label} — ${detail}`);
  }
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * SỐ CỨNG — đổi mã mà không đổi hai con số này là gate đỏ, cố ý.
 * ══════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * Số ô `segmentFingerprint` nối bằng `|`.
 * 9 ô cũ + ô 14 (thiết lập lô, 30/08) + ô 11 (khử ồn, 31/08) + ô 10 (LUT màu, 31/08)
 * + ô 12 (chống rung, 31/08) + ô 13 (phụ đề, 31/08) = 14.
 *
 * 📌 CHỖ NÀY VỪA ĐỎ THẬT, ghi lại để người sau khỏi ngờ: sáng 31/08 con số ở đây còn là 12 trong
 * khi `fingerprint.ts` đã có 13 ô (ô 12 chống rung vào trước, gate không đi kèm) — gate đỏ ngay
 * trên cây sạch. Đó đúng là việc con số cứng này sinh ra để làm; nó chỉ vô dụng nếu ai đó sửa nó
 * cho hết đỏ mà không thêm cặp phép của ô mới. Ô 13 dưới đây đi kèm hai phép ở khối G.
 */
// 04/09 — 14 → 16: ô 15 (fade tiếng gốc vào/ra) và ô 16 (âm lượng clip), P7. Mỗi ô đi
// kèm cặp phép của nó ở khối I và J dưới đây — không mở ô rỗng để dành.
// 04/09 (lệnh «làm hết transition») — 16 → 17: ô 17 fade HÌNH vào/ra, cặp phép ở khối K. Chuyển
// cảnh xfade KHÔNG mở ô: nó là chuyện của FILE GỘP nên đi vào roster của `mergeOrderOf` (ô 9) —
// khối L canh điều đó cho CẢ nhóm.
// 04/09 (lệnh «chỉnh màu giống CapCut») — 17 → 18: ô 18 CHÍN NÚM chỉnh màu, cặp phép ở khối M.
// 04/09 (lệnh «chỉnh beauty da cho người») — 18 → 19: ô 19 HAI NÚM mịn da, cặp phép ở khối N.
// 19 → 20: a separate cell for `segment.tiengTachSang` (§C-48 of `docs/BAY-FAST-CUT.md`).
//   WHY NOT SHARE THE `isMuted` CELL: `tachAmThanh` does not set `isMuted` (it records a structural
//   fact, not a flag). Without its own cell, a clip that was JUST split has exactly the stamp it had
//   before ⇒ the app says «old file still matches» and hands back a file that still has the original
//   audio — the exact case `isMuted` exists to block.
// 10/09 (FC-1, gói E) — 20 → 21: ô 21 TỐC ĐỘ CLIP (`digestTocDo`): `2.000p`/`0.500r`, RỖNG khi 1×.
//   Cặp phép ở `check:cut:tocdo` (khối C) — chính gate ấy đếm 21 ô và soi vị trí ô trước ô lô.
// 24/09 (HM-FC-07) — VẪN 22: giữ khung KHÔNG mở ô mới mà đi CHUNG ô 21 với tốc độ (`2.000p~giu1.000/0.500`),
//   cùng lẽ ô 22 (mặt nạ + biến đổi): clip không giữ khung giữ đúng con dấu cũ từng ký tự. Cặp phép ở
//   `check:cut:giukhung` (§C) và khối O ở đây (trường `giuKhung` khai 'o').
// 24/09 (HM-KT-07) — 22 → 23: ô 23 HIỆU ỨNG HÌNH MỚI (`conDauHieuUng`, sổ `cut/hieuUng/`) — cả họ hiệu
//   ứng khai qua sổ dùng MỘT ô, mỗi hiệu ứng một mẩu `tenConDau:…`. Cặp phép ở khối Q.
// 24/09 (HM-FC-36) — 23 → 24: ô 24 GHI ĐÈ DẢI MÀU NGUỒN (`daiMauHopLe(segment.daiMau)`). Cặp phép tự sinh ở
//   khối O theo lời khai 'o' (giá trị đối chứng `pc` ở bảng dưới) + khối vắng/lạ ở `check:cut:hdr`.
// 25/09 (A3) — VẪN 24: phiên bản chuỗi trộn của lớp hiệu chỉnh mang mặt nạ (`PHIEN_BAN_TRON_MAT_NA_LOP`) KHÔNG mở ô
//   mới — nó đi TRONG bản ghi lớp `adjust` của ô add-in (`mask=<hình>@v2`), cùng lệ `@che` của ô 22 và `@v2` của ô 11:
//   mở ô là mọi clip đổi chuỗi (luật K15). Cặp phép ở khối T.
const SO_O = 24;

/**
 * Số FILE đọc con dấu — `grep -rln "segmentFingerprint\|exportSignature\|pendingSegments" scripts src`.
 *
 * CHÍN = TÁM + CHÍNH FILE NÀY. Tám là con số đo được trước khi gate này ra đời (và là
 * tám chứ không phải bảy — bản đầu của §C.6 đếm sót một dòng trong chính danh sách nó in ra).
 * Gate tự đếm cả mình chứ không lọc mình ra: một phép đo tự bỏ mình khỏi mẫu là một phép đo có
 * ngoại lệ, và ngoại lệ nào rồi cũng có người thứ hai xin thêm.
 *
 * VÌ SAO GHIM: tám file ấy phải đi CÙNG NHAU. Thêm một ô mà bỏ quên một người gọi là hai nửa app
 * kể hai chuyện khác nhau về cùng một file trên đĩa — và `tsc` chỉ bắt được nếu ô mới là tham số
 * BẮT BUỘC (WS-FAST-CUT §4.4 luật 3). Con số này bắt nốt trường hợp có người mọc thêm một chỗ đọc mới mà
 * không ai biết.
 *
 * 31/08 — CHÍN → MƯỜI, và con số nhảy vì đúng lý do nó sinh ra để canh: mũi F13 (tắt tiếng clip
 * + tách âm thanh) thêm `scripts/cut/verify-tach-tieng.ts`, và file ấy ĐỌC THẬT `segmentFingerprint`
 * để khẳng định hai ô của mình (`isMuted` và `addIns.music`) làm clip stale. Người thứ mười có
 * quyền tồn tại; điều gate đòi là **có người nhìn thấy nó khi nó xuất hiện**.
 *
 * ⚠️ CẢNH BÁO CHO NGƯỜI SAU: cùng ngày, số này đã nhảy MỘT LẦN OAN vì một CHÚ THÍCH trong
 * `SegmentCard.tsx` nhắc tên hàm — máy đếm quét văn bản, không phân biệt lời gọi với lời kể.
 * Trước khi nâng con số, mở đúng file mới trong danh sách in ra và hỏi: nó GỌI hay chỉ NHẮC?
 * Chỉ nhắc thì viết lại chú thích, đừng nâng số — nâng số là làm cùn chính cái lưỡi này.
 *
 * 31/08 — MƯỜI → MƯỜI MỘT: mũi ENCODER thêm `scripts/cut/verify-encoder-ui.tsx`, và file ấy GỌI
 * THẬT `segmentFingerprint` (không phải nhắc trong chú thích — đã mở ra kiểm theo đúng lời cảnh
 * báo ngay trên). Nó dựng trạng thái «vừa cắt xong 17 clip» để hỏi câu mà gate này không hỏi:
 * đổi bộ nén TRÊN GIAO DIỆN thì hộp thoại render có đòi cắt lại đủ 17 clip không, hay vẫn bảo
 * file cũ còn khớp.
 */
// 31/08: 11 → 12 khi `services/phuDeService.ts` vào cây. File ấy KHÔNG gọi con dấu — nó ĐỊNH
// NGHĨA `digestPhuDe`, tức ô 13, và nhắc tên `segmentFingerprint` trong chú thích để người sửa
// nó biết mình đang sửa một mắt của con dấu. Phép đếm này cố ý đếm cả những chỗ chỉ NHẮC tên:
// một chỗ nhắc tên là một chỗ người ta sẽ sửa mà tưởng vô hại.
// 31/08 — 12 → 13: mũi F9 thêm `scripts/cut/verify-chat-luong.tsx`, và file ấy GỌI THẬT
// `segmentFingerprint` (đã mở ra kiểm theo đúng lời cảnh báo ngay trên — nó GỌI, không chỉ NHẮC).
// Nó dựng trạng thái «vừa cắt xong 17 clip» để hỏi câu gate này không hỏi: đổi NẤC CHẤT LƯỢNG
// TRÊN GIAO DIỆN thì hộp thoại render có đòi cắt lại đủ 17 clip không — «chỗ
// đau riêng của món ⑦»: `quality` là trường mà trước 31/08 không ô nhập nào ghi vào được, nên
// cái lỗ ấy chưa ai đụng phải bao giờ.
// 10/09 (FC-1): 13 → 14 — `verify-toc-do.ts` (gate `check:cut:tocdo`) đọc `segmentFingerprint` để chứng minh ô 21.
// 11/09 (FC-2 mũi B7): 15 → 16 — `verify-broll.ts` (gate `check:cut:broll`). ĐÃ MỞ RA KIỂM theo
// đúng lời cảnh báo trên: nó GỌI THẬT `segmentFingerprint`, hai lần, để chứng minh rằng kéo mép
// trái của một đoạn B-roll (`sourceInSec`) làm con dấu clip ĐỔI — tức clip đã cắt thành stale.
// Không có phép ấy thì người dựng kéo mép B-roll, bấm RENDER, và được báo «không có gì đổi».
// 11/09 tối: 16 → 17 — `verify-track.ts` (gate `check:cut:track`). ĐÃ MỞ RA KIỂM: nó GỌI THẬT
// `addInsDigestOf`, ở khối C4, để chứng minh rằng ẨN một hàng làm con dấu clip ĐỔI — tức clip
// phải cắt lại, vì file ra đã thật sự khác. Không có phép ấy thì ẩn một hàng xong bấm RENDER và
// được báo «không có gì đổi», trong khi lớp phủ đã biến khỏi kế hoạch xuất.
// 16/09: verify-bien-doi-clip.ts kiểm biến đổi video trong ô hình học hiện có.
// 24/09 (HM-AI-07): 18 → 19 — `verify-ken-burns.ts` (gate `check:cut:kenburns`). ĐÃ MỞ RA KIỂM: nó GỌI
// THẬT `segmentFingerprint` để chứng minh cờ `bienDoi.muot` đổi ô 22 khi nó đổi file ra (clip có
// chuyển động) và KHÔNG đổi khi không (clip đứng yên / có xoay) — cờ nằm TRONG `bienDoi`, cùng ô.
// 24/09 (HM-FC-24): 19 → 20 — `verify-mat-na-tu-do.ts` (nối vào `check:cut:matna`). ĐÃ MỞ RA KIỂM: nó GỌI
// THẬT `segmentFingerprint` (khối D) để chứng minh dời MỘT điểm của mặt nạ tự do làm clip stale, còn đổi hộp
// bao (không đổi pixel nào) thì không.
// 24/09 (HM-FC-34): 20 → 21 — `verify-dan.ts` (gate `check:cut:dan`). ĐÃ MỞ RA KIỂM: nó GỌI THẬT
// `segmentFingerprint` + `pendingSegments` (B6) để chứng minh clip DÁN ra «chờ cắt» còn clip gốc — kể cả clip
// bị ripple đẩy — không stale. Dán không thêm trường nào vào clip, không đổi ô nào.
// 24/09 (HM-FC-07): 21 → 22 — `verify-giu-khung.ts`
// (gate `check:cut:giukhung`). ĐÃ MỞ RA KIỂM: nó GỌI THẬT `segmentFingerprint` (§C: ô 21 không có mẩu `~giu`
// khi không giữ, đổi theo SỐ và theo ĐẦU) và `pendingSegments` (clip vừa được giữ khung ⇒ phải cắt lại).
// 24/09 (HM-FC-27): 22 → 23 — `verify-tieng-broll.ts` (gate `check:cut:tiengbroll`).
// ĐÃ MỞ RA KIỂM: nó GỌI THẬT `segmentFingerprint` (B11: bật tiếng B-roll ⇒ con dấu clip đổi — ô `tieng=` trong
// bản ghi overlay).
// 24/09 (HM-FC-15/36/16): 23 → 24 — `verify-hdr.ts` (gate `check:cut:hdr`). ĐÃ MỞ RA KIỂM: nó GỌI THẬT
// `segmentFingerprint` + `batchDigestOf` (khối F) để chứng minh ô 24 (ghi đè dải) vắng = null = lạ, tv ≠ pc ≠ vắng,
// và `giu10bit` đổi ô 14. Không mở ô cho HDR (suy tất định từ probe của nguồn).
// 24/09 (HM-AI-27): 24 → 25 — `verify-mat-na-nguoi.ts` (gate `check:cut:matnanguoi`). ĐÃ MỞ RA KIỂM: nó GỌI
// THẬT `segmentFingerprint` (khối B7) để chứng minh «Người» CHƯA tách không đổi con dấu (clip không stale oan)
// còn tách xong thì đổi — chuỗi nằm TRONG `matNa`, cùng ô 22, không thêm ô nào.
// 24/09 (R06): 25 → 26 — `verify-ban-doc-condau-ui.tsx` (nối vào `check:cut:reframe`). ĐÃ MỞ RA KIỂM: nó GỌI
// THẬT `segmentFingerprint` để đóng con dấu 17 clip bám mặt với định danh bộ dò (rỗng / X / Y) rồi đọc nút
// «Render changed (n)» trên hộp RENDER thật — mắt xích cuối của ô bám mặt (khối S ở đây canh phần thuần).
// 24/09 (HM-FC-08, tích hợp làn ht-thoigian): 26 → 27 — `verify-toc-do-ramp.ts` (gate `check:cut:tocdo:ramp`).
// ĐÃ MỞ RA KIỂM: nó GỌI THẬT `segmentFingerprint` (§C: ô 21 mang điểm đường tốc độ; preset khác ⇒ con dấu khác;
// đường phẳng ⇒ con dấu tốc độ hằng từng ký tự).
// 24/09 (HM-AI-15 · W08): 27 → 28 — `verify-mat-na-vat.ts` (gate `check:cut:matnavat`). ĐÃ MỞ RA KIỂM: nó GỌI THẬT
// `segmentFingerprint` (khối B5) để chứng minh «Vật» CHƯA bám không đổi con dấu, bám xong thì đổi, và khác «Người»
// cùng chuỗi — gợi ý + chuỗi nằm TRONG `matNa`, cùng ô 22, không thêm ô nào.
// 25/09 (A3): VẪN 28 — băng mẫu `fixtures/conDauLopMatNaMau.ts` chỉ khai clip/lớp (không gọi, không nhắc tên hàm con dấu), con
//   dấu cũ là JSON (`fixtures/con-dau-truoc-a3.json`), khối T nằm trong CHÍNH file này.
// 25/09 (W02 · vùng lời → gợi ý cắt): 28 → 29 — `verify-quet-canh-loi.ts` (gate `check:cut:quetcanh:loi`). ĐÃ MỞ RA
// KIỂM: nó GỌI THẬT `segmentFingerprint` (khối E) để chứng minh `BangPhuDe.vungLoi` KHÔNG đổi con dấu (ô 13 —
// `digestPhuDe` — không đọc trường ấy) kèm đối chứng đổi chữ cue thì đổi. Không thêm ô nào.
const SO_FILE_DOC = 29;

/** Số clip của timeline mẫu — đúng con số trong bảng nghiệm thu của mũi F2. */
const SO_CLIP = 17;

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * Dụng cụ
 * ══════════════════════════════════════════════════════════════════════════════════════════ */

/** Clip tối thiểu đủ cho ba hàm con dấu; trường khác không ai đọc trên đường này. */
function clip(id: string, thuTu: number): VideoSegment {
  return {
    id,
    tag: id,
    rawFileName: `${id}.mp4`,
    timelineStart: thuTu * 10,
    startTime: thuTu * 10,
    endTime: thuTu * 10 + 8,
    isRetained: true,
  } as VideoSegment;
}

const BANG_17 = Array.from({ length: SO_CLIP }, (_, i) => clip(`C${i + 1}`, i));

/** Con dấu của cả băng tại một bộ thiết lập — đúng hình dạng `markSegmentsCut` lưu lại. */
function dauCua(segs: VideoSegment[], settings: RenderSettings): Record<string, string> {
  const attached = attachedAddInIds(segs);
  return Object.fromEntries(
    segs.map((s) => [
      s.id,
      segmentFingerprint(s, mergeOrderOf(s, segs), addInsDigestOf(s, attached, [], []), settings),
    ]),
  );
}

/**
 * Giá trị KHÁC mặc định cho MỌI trường của `RenderSettings`.
 *
 * Kiểu là `RenderSettings` nguyên vẹn, không phải `Partial`: thêm một trường vào interface mà quên
 * cho nó một giá trị đối chứng ở đây là `tsc` đỏ ngay tại đây — cùng nếp với bảng
 * `RENDER_SETTINGS_DOI_BYTE`. Mỗi giá trị còn bị soi lại lúc chạy (phép «khác mặc định thật»):
 * một cặp thử mà hai vế bằng nhau thì không thể trượt, tức là mẫu-số-0.
 */
const GIA_TRI_KHAC: RenderSettings = {
  outputDir: '/Users/khac/thu-muc-khac',
  mode: 'precise',
  container: 'mkv',
  encoder: 'hevc',
  quality: 28,
  concurrency: 1,
  writeManifest: false,
  overwrite: false,
  indexPrefix: true,
  // Mũi F5 — mặc định BẬT, nên giá trị đối chứng là TẮT.
  chuanAmLuong: false,
  mucAmLuong: 'phatsong',
  // 04/09: mặc định phụ đề dự án — khai false ở bảng (ô 13 băm kiểu hiệu dụng theo clip có dòng).
  phuDeKieu: { fontSize: 44 },
  // C04 (12/09) — ba ô xuất mới. Mặc định cả ba là `null` («như nguồn»), nên giá trị đối chứng
  // phải là ba con số THẬT: cặp xanh/đỏ tự sinh của khối C sẽ chứng minh rằng đổi RIÊNG từng ô
  // làm TOÀN BỘ clip stale (cả ba khai `true` ở `RENDER_SETTINGS_DOI_BYTE`).
  khoHinhRa: 1080,
  fpsRa: 25,
  bitrateRa: 8,
  // HM-FC-14 — mặc định viền đen, đối chứng là nền mờ.
  nenKhacTiLe: 'mo',
  // HM-FC-25 — tuỳ chọn, vắng = tắt; đối chứng là BẬT. Khai `false` ở bảng (file thêm bên cạnh,
  // clip không đổi byte) ⇒ khối C tự sinh phép NGHỊCH: bật nó mà cả kho clip stale là sai.
  toDuyetAnhBia: true,
  // HM-AI-22 — mặc định giữ khung nguồn, đối chứng là bản dọc bám mặt.
  banDoc: 'bamMat',
  // HM-FC-16 — tuỳ chọn, vắng = tắt 10-bit; đối chứng là BẬT.
  giu10bit: true,
  // TAY-A3 — tuỳ chọn, vắng = giữ bố cục kênh; đối chứng là BẬT hạ stereo.
  haStereo: true,
};

const TEN_TRUONG = Object.keys(GIA_TRI_KHAC) as (keyof RenderSettings)[];

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * A · ĐẾM
 * ══════════════════════════════════════════════════════════════════════════════════════════ */

console.log('\n─── A · ĐẾM: bao nhiêu ô trong con dấu, bao nhiêu file đọc nó');
{
  /*
   * Đếm ô bằng chính chuỗi con dấu chứ không đọc mã nguồn: mã có thể đổi hình mà giữ nguyên nghĩa,
   * còn chuỗi thì không nói dối được. Clip mẫu không dính add-in nào (digest hai chuỗi rỗng) và
   * mọi giá trị còn lại đều là tên file / enum / JSON — không giá trị nào chứa `|`, nên đếm dấu
   * ngăn cách là đếm ô.
   */
  const chuoi = segmentFingerprint(
    BANG_17[0],
    undefined,
    addInsDigestOf(BANG_17[0], attachedAddInIds(BANG_17), [], []),
    DEFAULT_RENDER_SETTINGS,
  );
  const soO = chuoi.split('|').length;
  check(`segmentFingerprint nối đúng ${SO_O} ô`, soO === SO_O, `đếm được ${soO} — [${chuoi}]`);
  check(
    'ô cuối CHÍNH LÀ digest thiết lập lô (không phải một ô rỗng để dành)',
    chuoi.endsWith(batchDigestOf(DEFAULT_RENDER_SETTINGS)) &&
      batchDigestOf(DEFAULT_RENDER_SETTINGS).length > 2,
    `ô cuối = [${chuoi.split('|').at(-1)}]`,
  );
}

{
  const TEN_HAM = ['segmentFingerprint', 'exportSignature', 'pendingSegments'];
  const walk = (dir: string): string[] => {
    const out: string[] = [];
    for (const ten of readdirSync(dir)) {
      const p = join(dir, ten);
      if (statSync(p).isDirectory()) out.push(...walk(p));
      else if (/\.tsx?$/.test(p)) out.push(p);
    }
    return out;
  };
  const moiFile = [...walk(join(APP, 'src')), ...walk(join(APP, 'scripts'))];
  // MẪU-SỐ-0: quét không ra file nào nghĩa là phép đo hỏng, không phải repo sạch.
  check('quét được mã nguồn để đếm (mẫu khác rỗng)', moiFile.length > 100, `chỉ thấy ${moiFile.length} file`);
  const doc = moiFile.filter((p) => {
    const noiDung = readFileSync(p, 'utf8');
    return TEN_HAM.some((ten) => noiDung.includes(ten));
  });
  check(
    `đúng ${SO_FILE_DOC} file đọc con dấu`,
    doc.length === SO_FILE_DOC,
    `đếm được ${doc.length}:\n      ${doc.map((p) => p.slice(APP.length + 1)).join('\n      ')}`,
  );
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * B · PHỦ — bảng phân loại phải khai ĐỦ, và phải IN RA TÊN trường bị quên
 * ══════════════════════════════════════════════════════════════════════════════════════════ */

console.log('\n─── B · PHỦ: mọi trường của RenderSettings đều đã được phân loại');
{
  /*
   * `tsc` đã canh chuyện này (bảng là `Record<keyof RenderSettings, boolean>`), nhưng gate chạy
   * bằng `tsx` — KHÔNG typecheck. Nên đọc thẳng `core/types.ts` và tự đối chiếu: thiếu trường nào
   * thì in TÊN trường ấy ra. Một gate chỉ nói «có gì đó sai» thì người đọc log phải đi dò lại từ
   * đầu, và người vội sẽ bỏ qua.
   */
  const nguon = readFileSync(join(APP, 'src/cut/core/types.ts'), 'utf8');
  const than = nguon.split('export interface RenderSettings {')[1]?.split('\n}')[0] ?? '';
  const trongInterface = [...than.matchAll(/^ {2}([A-Za-z_]\w*)\??:/gm)].map((m) => m[1]);
  // MẪU-SỐ-0: không bóc được trường nào là bộ bóc hỏng (đổi hình dạng interface), không phải
  // interface rỗng — báo đỏ thay vì im lặng cho qua.
  check(
    'bóc được danh sách trường từ core/types.ts (mẫu khác rỗng)',
    trongInterface.length >= 5,
    `chỉ bóc được ${trongInterface.length} trường — bộ bóc đã lạc khỏi hình dạng interface`,
  );

  const daKhai = new Set(Object.keys(RENDER_SETTINGS_DOI_BYTE));
  const quenKhai = trongInterface.filter((t) => !daKhai.has(t));
  check(
    'không trường nào của RenderSettings bị quên trong RENDER_SETTINGS_DOI_BYTE',
    quenKhai.length === 0,
    `QUÊN KHAI ${quenKhai.length} trường: ${quenKhai.join(', ')} — mở src/cut/core/fingerprint.ts, ` +
      `khai mỗi tên ở RENDER_SETTINGS_DOI_BYTE là true (đổi byte file ra) hay false (không đổi)`,
  );
  const thuaKhai = [...daKhai].filter((t) => !trongInterface.includes(t));
  check(
    'không tên thừa trong bảng phân loại',
    thuaKhai.length === 0,
    `THỪA ${thuaKhai.length} tên không còn trong RenderSettings: ${thuaKhai.join(', ')}`,
  );

  // Bảng nói gì thì digest phải mang đúng thế — mapping không được lệch một chiều.
  const digest = batchDigestOf(DEFAULT_RENDER_SETTINGS);
  // `O14_CHI_KHI_BAT`: trường mở sau 2.6 vắng khỏi ô khi chưa bật, CÓ mặt khi bật (khối C đòi stale).
  const lech = TEN_TRUONG.filter(
    (t) => digest.includes(`"${t}"`) !== (RENDER_SETTINGS_DOI_BYTE[t] && !O14_CHI_KHI_BAT.has(t)),
  );
  const khiBat = [...O14_CHI_KHI_BAT].filter(
    (t) => !batchDigestOf({ ...DEFAULT_RENDER_SETTINGS, [t]: GIA_TRI_KHAC[t] }).includes(`"${t}"`),
  );
  check('trường O14_CHI_KHI_BAT vào ô 14 khi BẬT', khiBat.length === 0, `vắng khi bật: ${khiBat.join(', ')}`);
  check(
    'digest ô 14 mang ĐÚNG những trường bảng khai true, không hơn không kém',
    lech.length === 0,
    `lệch ở: ${lech.join(', ')} — digest = ${digest}`,
  );
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * C · CẶP XANH/ĐỎ TỰ SINH — một cặp cho MỖI trường của RenderSettings
 * ══════════════════════════════════════════════════════════════════════════════════════════ */

console.log('\n─── C · Đổi ĐÚNG MỘT thiết lập trên băng 17 clip đã cắt xong');
{
  const dauGoc = dauCua(BANG_17, DEFAULT_RENDER_SETTINGS);

  for (const truong of TEN_TRUONG) {
    // MẪU-SỐ-0 cho từng cặp: hai vế phải khác nhau thật, không thì phép thử không thể trượt.
    check(
      `[${truong}] giá trị đối chứng khác mặc định thật`,
      GIA_TRI_KHAC[truong] !== DEFAULT_RENDER_SETTINGS[truong],
      `cả hai đều là ${JSON.stringify(DEFAULT_RENDER_SETTINGS[truong])}`,
    );

    const doiMotThu = { ...DEFAULT_RENDER_SETTINGS, [truong]: GIA_TRI_KHAC[truong] };
    const stale = pendingSegments(BANG_17, dauGoc, [], [], doiMotThu);
    const doiByte = RENDER_SETTINGS_DOI_BYTE[truong];

    if (doiByte) {
      // ĐỎ: file trên đĩa được ghi bằng thiết lập cũ ⇒ TOÀN BỘ clip phải được ghi lại. Đòi đủ 17
      // chứ không chỉ «khác rỗng»: một ô canh nửa vời còn tệ hơn không canh.
      check(
        `[${truong}] đổi ⇒ TOÀN BỘ ${SO_CLIP} clip stale`,
        stale.length === SO_CLIP,
        `chỉ ${stale.length}/${SO_CLIP} clip stale — ô 14 không mang trường này`,
      );
    } else {
      // PHÉP NGHỊCH: trường không đổi byte file ra thì KHÔNG được stale ai. Đây là cái canh chuyện
      // nhét cả `RenderSettings` vào ô 14 — đổi thư mục ra mà bắt cắt lại 17 clip là phiền vô cớ,
      // và người sau sẽ gỡ ô 14 ra trong một lần dọn dẹp.
      check(
        `[${truong}] đổi ⇒ KHÔNG ai stale (phép nghịch)`,
        stale.length === 0,
        `${stale.length} clip stale oan — trường này không đổi một byte nào của file ra`,
      );
    }
  }
}

console.log('\n─── C-bis · Clip tự ghim cutMode: cắt lại THỪA là cố ý, ghim lại cho khỏi trôi');
{
  /*
   * `resolveCutMode` (services/mediaExportService.ts) trả `segment.cutMode` trước khi
   * nhìn `settings.mode`, nên về lý clip đã ghim không đổi byte khi lô đổi chế độ. Ô 14 là con dấu
   * của LÔ, không giải theo từng clip, nên nó vẫn stale. Chọn thế có chủ ý: thà cắt lại thừa còn
   * hơn giao file cắt theo thiết lập cũ — người thấy render thừa sẽ đi hỏi, file sai thì im lặng.
   * Ghim ở đây để lần sau ai đổi hành vi này thì đổi có ý thức, không phải đổi nhầm.
   */
  const ghim = BANG_17.map((s) => ({ ...s, cutMode: 'copy' }) as VideoSegment);
  const dauGhim = dauCua(ghim, DEFAULT_RENDER_SETTINGS);
  const stale = pendingSegments(ghim, dauGhim, [], [], {
    ...DEFAULT_RENDER_SETTINGS,
    mode: 'precise',
  });
  check(
    'clip ghim cutMode vẫn stale khi lô đổi mode (cắt thừa, an toàn)',
    stale.length === SO_CLIP,
    `${stale.length}/${SO_CLIP} — nếu ai đó vừa làm ô 14 giải theo từng clip thì sửa cả phép này`,
  );
}

console.log('\n─── C-ter · DÂY DẪN: người gọi có đưa THIẾT LẬP SỐNG vào con dấu không');
{
  /*
   * Ba nhóm trên gọi thẳng hàm thuần với thiết lập tự dựng, nên chúng KHÔNG thấy được cái lỗ này:
   * một người gọi truyền nhầm `DEFAULT_RENDER_SETTINGS` (hay một object dựng tại chỗ) thay vì
   * `cutSettings` sống thì `tsc` XANH — đúng kiểu — mà app thật vẫn báo «file cũ còn khớp» y như
   * trước khi có ô 14. Tham số bắt buộc chỉ bắt được người QUÊN, không bắt được người đưa NHẦM.
   *
   * VÌ SAO SOI MÃ NGUỒN CHỨ KHÔNG NẠP STORE THẬT: đo 30/08 — nạp `src/cut/store/useStore.ts`
   * ngoài trình duyệt là nạp cả cây import của nó, và cây ấy đang đổi từng giờ (mũi F1). Hôm nay
   * nó gãy hai lần liên tiếp: `import.meta.env.DEV` (qua `cut/host.ts` → `src/store/useStore.ts`),
   * rồi `window is not defined` kể cả khi nạp qua vite. Một gate canh ô 14 mà đỏ vì lane sóng âm
   * của người khác là gate không ai tin nữa — và gate không ai tin thì có người tắt.
   *
   * Phép này là phép TĨNH, không nạp module nào: đọc đúng dòng gọi và đòi thấy tên biến sống.
   */
  /*
   * `viTri` = chỉ số (từ 0) của tham số phải soi. Trước R06 (24/09) phép này đòi THAM SỐ CUỐI; R06 thêm
   * một tham số SAU thiết lập (định danh bám mặt), nên soi theo VỊ TRÍ — cùng độ chặt: tham số ở vị trí ấy
   * vẫn phải là ĐÚNG tên sống, không object dựng tại chỗ. Bốn dòng R06 cuối bảng canh chính tham số mới:
   * ba chỗ đếm «cũ» phải đưa định danh HIỆN TẠI của phiên, hộp RENDER phải đóng định danh ĐÃ DÙNG của
   * từng clip (quên là mọi clip bám mặt «cũ» mãi, hay tệ hơn: đóng định danh sống lên file rơi về giữa).
   */
  const DAY_DAN: ReadonlyArray<{ file: string; ham: string; viTri: number; phaiCo: string; viSao: string }> = [
    { file: 'src/cut/components/PipelineBar.tsx', ham: 'pendingSegments', viTri: 4, phaiCo: 'cutSettings',
      viSao: 'chip «file cũ còn khớp» ở thanh quy trình' },
    { file: 'src/cut/components/BangTomTatDuAn.tsx', ham: 'pendingSegments', viTri: 4, phaiCo: 'cutSettings',
      viSao: 'số clip stale trong bảng tóm tắt dự án' },
    { file: 'src/cut/components/BulkRenderModal.tsx', ham: 'pendingSegments', viTri: 4, phaiCo: 'cutSettings',
      viSao: 'danh sách clip RENDER pass 2 sẽ ghi lại' },
    { file: 'src/cut/components/BulkRenderModal.tsx', ham: 'segmentFingerprint', viTri: 3, phaiCo: 'settingsForRun',
      viSao: 'con dấu ĐÓNG BĂNG lúc cắt xong — phải là thiết lập lô NÀY thật sự cắt theo, ' +
        'không phải `cutSettings` sống (người dùng đổi thiết lập trong lúc «CLOSE — KEEP CUTTING»)' },
    { file: 'src/cut/store/useStore.ts', ham: 'exportSignature', viTri: 3, phaiCo: 'cutSettings',
      viSao: 'chữ ký lô nuôi cái tick CONFIRM' },
    { file: 'src/cut/components/PipelineBar.tsx', ham: 'pendingSegments', viTri: 5, phaiCo: 'dinhDanhHienTai',
      viSao: 'R06 — định danh bám mặt HIỆN TẠI của phiên (engine sống lại/đổi bộ dò ⇒ clip bám mặt «cũ»)' },
    { file: 'src/cut/components/BangTomTatDuAn.tsx', ham: 'pendingSegments', viTri: 5, phaiCo: 'dinhDanhHienTai',
      viSao: 'R06 — định danh bám mặt HIỆN TẠI của phiên' },
    { file: 'src/cut/components/BulkRenderModal.tsx', ham: 'pendingSegments', viTri: 5, phaiCo: 'dinhDanhHienTai',
      viSao: 'R06 — định danh bám mặt HIỆN TẠI của phiên' },
    { file: 'src/cut/components/BulkRenderModal.tsx', ham: 'segmentFingerprint', viTri: 4, phaiCo: 'dinhDanhDaDung(seg.id)',
      viSao: 'R06 — định danh bộ dò mà file CỦA CLIP NÀY thật sự được dựng bằng (plan đã qua sân), ' +
        'RỖNG khi rơi về giữa khung — không phải định danh sống' },
  ];

  for (const { file, ham, viTri, phaiCo, viSao } of DAY_DAN) {
    const nguon = readFileSync(join(APP, file), 'utf8');
    // Bóc TRỌN lời gọi bằng cách đếm ngoặc — regex một dòng không đọc nổi lời gọi xuống dòng.
    const loiGoi: string[] = [];
    let tu = nguon.indexOf(`${ham}(`);
    while (tu !== -1) {
      let sau = 0;
      let k = tu + ham.length;
      do {
        if (nguon[k] === '(') sau += 1;
        else if (nguon[k] === ')') sau -= 1;
        k += 1;
      } while (sau > 0 && k < nguon.length);
      loiGoi.push(nguon.slice(tu, k));
      tu = nguon.indexOf(`${ham}(`, k);
    }
    // MẪU-SỐ-0: không tìm thấy lời gọi nào thì phép thử không thể trượt — báo đỏ, đừng cho qua.
    check(
      `[${file}] có lời gọi ${ham}(...) để mà soi`,
      loiGoi.length > 0,
      'không thấy lời gọi nào — người gọi đã đổi tên hay dời đi, sửa bảng DAY_DAN',
    );
    /*
     * ĐÒI THAM SỐ CUỐI LÀ ĐÚNG CÁI TÊN ẤY, KHÔNG PHẢI «có chứa cái tên ấy». Bản đầu của phép này
     * chỉ hỏi `g.includes(phaiCo)` và phép nghịch CHẠY MÀ GATE VẪN XANH: đổi lời gọi thành
     * `{ ...cutSettings, encoder: 'auto' }` — tức ghim cứng encoder, đúng cái lỗ ô 14 sinh ra để
     * bịt — mà chuỗi vẫn «chứa» chữ cutSettings. Bài học 30/08: phép nghịch chạy mà gate vẫn xanh
     * nghĩa là gate canh nhầm chỗ.
     */
    const thamSoThu = (g: string): string => {
      // Bỏ chú thích TRƯỚC khi tách: một dấu phẩy nằm trong câu tiếng Việt của chú thích cũng cắt
      // đúng như một dấu phẩy thật, và bản đầu của phép này đã trượt vì đúng chuyện đó.
      const trong = g
        .slice(g.indexOf('(') + 1, g.length - 1)
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/\/\/[^\n]*/g, '');
      const phan: string[] = [];
      let sau = 0;
      let dau = 0;
      for (let k = 0; k < trong.length; k += 1) {
        const c = trong[k];
        if (c === '(' || c === '[' || c === '{') sau += 1;
        else if (c === ')' || c === ']' || c === '}') sau -= 1;
        else if (c === ',' && sau === 0) {
          phan.push(trong.slice(dau, k));
          dau = k + 1;
        }
      }
      phan.push(trong.slice(dau));
      const sach = phan.map((x) => x.trim()).filter((x) => x.length > 0);
      return sach[viTri] ?? '';
    };
    // Chấp nhận cả đường dẫn có tiền tố (`state.cutSettings`, `latest.cutSettings`) — vẫn là ĐỌC
    // trường sống ấy ra, khác hẳn một object dựng tại chỗ hay một hằng số chết.
    const dung = new RegExp(`^([A-Za-z_$][\\w$]*\\.)*${phaiCo.replace(/[().]/g, '\\$&')}$`);
    const thieu = loiGoi.filter((g) => !dung.test(thamSoThu(g)));
    check(
      `[${file}] mọi lời gọi ${ham}(...) nhận ĐÚNG \`${phaiCo}\` ở tham số thứ ${viTri + 1}`,
      loiGoi.length > 0 && thieu.length === 0,
      `${thieu.length}/${loiGoi.length} lời gọi truyền thứ khác — ${viSao}. Thiết lập chết ` +
        `(DEFAULT_RENDER_SETTINGS, hay một object dựng tại chỗ ghim cứng một trường) thì tsc vẫn ` +
        `xanh mà ô 14 vô dụng. Tham số ở vị trí ấy đang là: ` +
        `${JSON.stringify(thieu.map((g) => thamSoThu(g)).slice(0, 3))}`,
    );
  }
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * D · ĐỐI CHỨNG XANH — không ai được stale oan
 * ══════════════════════════════════════════════════════════════════════════════════════════ */

console.log('\n─── D · ĐỐI CHỨNG XANH: giống hệt nhau thì con dấu phải bằng nhau');
{
  const dauGoc = dauCua(BANG_17, DEFAULT_RENDER_SETTINGS);
  const khongDoiGi = pendingSegments(BANG_17, dauGoc, [], [], DEFAULT_RENDER_SETTINGS);
  check('cùng băng, cùng thiết lập ⇒ không ai stale', khongDoiGi.length === 0, `${khongDoiGi.length} clip stale oan`);

  // Hai clip giống hệt nhau ở mọi mặt (khác mỗi id, mà id không vào con dấu) ⇒ con dấu bằng nhau.
  const a = clip('A', 3);
  const b = { ...clip('B', 3), tag: 'A', rawFileName: 'A.mp4' } as VideoSegment;
  const hai = [a, b];
  const att = attachedAddInIds(hai);
  check(
    'hai clip giống hệt nhau ⇒ con dấu bằng nhau',
    segmentFingerprint(a, undefined, addInsDigestOf(a, att, [], []), DEFAULT_RENDER_SETTINGS) ===
      segmentFingerprint(b, undefined, addInsDigestOf(b, att, [], []), DEFAULT_RENDER_SETTINGS),
    'hai con dấu khác nhau — có gì đó ngoài nội dung clip lọt vào',
  );

  // Đổi hai thiết lập rồi trả lại y như cũ ⇒ con dấu về đúng chỗ cũ (digest không mang trạng thái).
  /* Trường TUỲ CHỌN (vắng = mặc định, cố ý không có trong DEFAULT_RENDER_SETTINGS — vd `nenKhacTiLe`,
     `toDuyetAnhBia`) «trả về như cũ» nghĩa là GỠ khoá, không phải giữ giá trị khác. */
  const veMacDinh = { ...GIA_TRI_KHAC, ...DEFAULT_RENDER_SETTINGS } as RenderSettings;
  for (const k of Object.keys(GIA_TRI_KHAC) as (keyof RenderSettings)[]) {
    if (!(k in DEFAULT_RENDER_SETTINGS)) delete veMacDinh[k];
  }
  const veCho = pendingSegments(BANG_17, dauGoc, [], [], veMacDinh);
  check('thiết lập trả về y như cũ ⇒ không ai stale', veCho.length === 0, `${veCho.length} clip stale oan`);
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * E · Ô 11 · KHỬ ỒN THEO CLIP (mũi F4, 31/08)
 * ══════════════════════════════════════════════════════════════════════════════════════════
 *
 * LỖI Ô NÀY SINH RA ĐỂ BỊT, và Đại ca nêu nó đầu danh sách: khử ồn ĐỔI BYTE file ra. Không có ô
 * thì sáu bước dưới chạy trọn, im lặng:
 *
 *   1. Đại ca cắt xong 17 clip.
 *   2. Nghe lại, thấy tiếng gió ở clip #4, bật «khử ồn · vừa» cho nó.
 *   3. Bấm RENDER.
 *   4. Con dấu của #4 Y HỆT — không ô nào nói về khử ồn.
 *   5. App báo «file cũ còn khớp», KHÔNG ghi lại một byte nào.
 *   6. Đại ca giao lại đúng file còn nguyên tiếng gió, và triệu chứng anh thấy là «app hỏng».
 *
 * BA PHÉP, và phép giữa là phép mà một ô kiểu boolean sẽ TRƯỢT:
 *   · tắt → «vừa» ⇒ ĐÚNG clip ấy stale, không ai khác;
 *   · «vừa» → «mạnh» ⇒ VẪN stale. `nr=12` và `nr=24` là hai file khác nhau. Một ô bật/tắt xanh
 *     ở phép trên rồi im lặng ở đây — đúng lúc Đại ca đang dò nấc bằng tai;
 *   · PHÉP NGHỊCH: không đổi gì ⇒ không ai stale (ô không tự nhiễu).
 */

console.log('\n─── E · Ô 11: đổi NẤC khử ồn có làm đúng clip ấy stale không');
{
  const dauGoc = dauCua(BANG_17, DEFAULT_RENDER_SETTINGS);

  const batVua = BANG_17.map((s, i) => (i === 3 ? ({ ...s, khuOn: 'vua' } as VideoSegment) : s));
  const staleVua = pendingSegments(batVua, dauGoc, [], [], DEFAULT_RENDER_SETTINGS);
  check(
    'tắt → «vừa» trên 1 clip ⇒ ĐÚNG 1 clip stale',
    staleVua.length === 1 && staleVua[0].id === 'C4',
    `${staleVua.length} clip stale (${staleVua.map((x) => x.id).join(',')}) — ô 11 không mang nấc khử ồn`,
  );

  // Con dấu ĐÃ LƯU mang nấc «vừa» (file trên đĩa được ghi ở nấc ấy); nay Đại ca kéo sang «mạnh».
  const dauVua = dauCua(batVua, DEFAULT_RENDER_SETTINGS);
  const batManh = BANG_17.map((s, i) => (i === 3 ? ({ ...s, khuOn: 'manh' } as VideoSegment) : s));
  const staleManh = pendingSegments(batManh, dauVua, [], [], DEFAULT_RENDER_SETTINGS);
  check(
    '«vừa» → «mạnh» ⇒ VẪN stale (ô digest cả NẤC, không chỉ bật/tắt)',
    staleManh.length === 1 && staleManh[0].id === 'C4',
    `${staleManh.length} clip stale — ô 11 đang là một ô bật/tắt, không phải một ô nấc`,
  );

  // MẪU-SỐ-0: ba nấc phải cho ba con dấu KHÁC NHAU, không thì hai phép trên không thể trượt.
  const dauCuaNac = (nac: 'nhe' | 'vua' | 'manh' | undefined) => {
    const c = { ...clip('X', 0), khuOn: nac } as VideoSegment;
    return segmentFingerprint(c, undefined, addInsDigestOf(c, attachedAddInIds([c]), [], []), DEFAULT_RENDER_SETTINGS);
  };
  const bonDau = new Set([dauCuaNac(undefined), dauCuaNac('nhe'), dauCuaNac('vua'), dauCuaNac('manh')]);
  check(
    'tắt · nhẹ · vừa · mạnh ⇒ BỐN con dấu khác nhau (mẫu khác rỗng)',
    bonDau.size === 4,
    `chỉ ${bonDau.size} con dấu khác nhau trên 4 nấc`,
  );

  // PHÉP NGHỊCH: clip chưa từng nghe tới khử ồn (mọi clip của mọi dự án cũ) không được stale oan
  // chỉ vì ô mới mọc ra — WS-FAST-CUT §4.4 luật 4, «update app không làm cả kho clip stale một lượt».
  const khongDoi = pendingSegments(BANG_17, dauGoc, [], [], DEFAULT_RENDER_SETTINGS);
  check(
    'clip chưa từng bật khử ồn ⇒ KHÔNG stale oan (phép nghịch)',
    khongDoi.length === 0,
    `${khongDoi.length} clip stale oan — ô 11 phải cho chuỗi RỖNG khi trường vắng`,
  );

  /* TAY-A22 (24/09): chuỗi khử ồn nay BÙ trễ `afftdn` ⇒ file ra của clip khử ồn ĐỔI dù NẤC không đổi. Con dấu lưu
     trước bản này mang ô 11 = đúng tên nấc (`vua`) — dựng lại nó từ con dấu mới bằng cách bỏ phần `@v…` của ô ấy.
     Mã cũ (ô = nấc trần) cho hai con dấu TRÙNG ⇒ clip giữ file muộn 25 ms mà app bảo «không có gì đổi». */
  const haiNac = BANG_17.map((s, i) => (i === 3 ? ({ ...s, khuOn: 'vua' } as VideoSegment) : i === 7 ? ({ ...s, khuOn: 'manh' } as VideoSegment) : s));
  const dauMoi = dauCua(haiNac, DEFAULT_RENDER_SETTINGS);
  const dauChuoiCu = Object.fromEntries(Object.entries(dauMoi).map(([id, d]) => [id, d.replace(/\|(nhe|vua|manh)@v\d+\|/, '|$1|')]));
  const staleChuoiCu = pendingSegments(haiNac, dauChuoiCu, [], [], DEFAULT_RENDER_SETTINGS);
  check(
    'con dấu render theo chuỗi khử ồn CŨ (chưa bù trễ) ⇒ ĐÚNG 2 clip khử ồn stale, 15 clip còn lại không',
    staleChuoiCu.length === 2 && staleChuoiCu.map((x) => x.id).sort().join(',') === 'C4,C8',
    `${staleChuoiCu.length} clip stale (${staleChuoiCu.map((x) => x.id).join(',')}) — ô 11 không mang phiên bản chuỗi khử ồn`,
  );
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * F · Ô 10 · LUT MÀU THEO CLIP (mũi F6, 31/08)
 * ══════════════════════════════════════════════════════════════════════════════════════════
 *
 * LỖI Ô NÀY SINH RA ĐỂ BỊT — cùng sáu bước với ô 11, chỉ đổi cái Đại ca bấm:
 *
 *   1. Đại ca cắt xong 17 clip.
 *   2. Xem lại trên màn hình đã cân màu, thấy clip #4 nguội quá, chọn `seoul/Peach 01`.
 *   3. Bấm RENDER.
 *   4. Con dấu của #4 Y HỆT — không ô nào nói về màu.
 *   5. App báo «file cũ còn khớp», KHÔNG ghi lại một byte nào.
 *   6. Đại ca giao lại đúng băng màu cũ, và triệu chứng anh thấy là «app hỏng».
 *
 * BỐN PHÉP, và phép THỨ HAI là phép mà một ô chỉ-mang-tên sẽ TRƯỢT:
 *   · không màu → có màu ⇒ ĐÚNG clip ấy stale;
 *   · cùng LUT, đổi CƯỜNG ĐỘ ⇒ VẪN stale. `all_opacity=0.4` và `=0.6` là hai file ra khác nhau,
 *     và cường độ là thứ Đại ca chỉnh NHIỀU LẦN sau khi đã chọn xong màu — một ô chỉ mang tên
 *     xanh ở lần chọn đầu rồi im lặng ở mọi lần kéo thanh sau;
 *   · đổi SANG MÀU KHÁC ở cùng cường độ ⇒ stale (ô không chỉ mang cường độ);
 *   · PHÉP NGHỊCH: clip chưa từng nghe tới màu ⇒ không stale oan (WS-FAST-CUT §4.4 luật 4).
 */

console.log('\n─── F · Ô 10: đổi MÀU hay CƯỜNG ĐỘ có làm đúng clip ấy stale không');
{
  const dauGoc = dauCua(BANG_17, DEFAULT_RENDER_SETTINGS);

  const doiMau = (i: number, them: Partial<VideoSegment>) =>
    BANG_17.map((s, j) => (j === i ? ({ ...s, ...them } as VideoSegment) : s));

  const batMau = doiMau(3, { lutId: 'seoul/Peach 01' });
  const staleMau = pendingSegments(batMau, dauGoc, [], [], DEFAULT_RENDER_SETTINGS);
  check(
    'không màu → có màu trên 1 clip ⇒ ĐÚNG 1 clip stale',
    staleMau.length === 1 && staleMau[0].id === 'C4',
    `${staleMau.length} clip stale (${staleMau.map((x) => x.id).join(',')}) — ô 10 không mang LUT`,
  );

  // Con dấu ĐÃ LƯU mang cường độ 0.4 (file trên đĩa ghi ở mức ấy); nay Đại ca kéo lên 0.6.
  const bon = doiMau(3, { lutId: 'seoul/Peach 01', lutCuong: 0.4 });
  const sau = doiMau(3, { lutId: 'seoul/Peach 01', lutCuong: 0.6 });
  const staleCuong = pendingSegments(sau, dauCua(bon, DEFAULT_RENDER_SETTINGS), [], [], DEFAULT_RENDER_SETTINGS);
  check(
    'cùng LUT, 40% → 60% ⇒ VẪN stale (ô digest CẢ CƯỜNG ĐỘ, không chỉ tên)',
    staleCuong.length === 1 && staleCuong[0].id === 'C4',
    `${staleCuong.length} clip stale — ô 10 đang là một ô chỉ-mang-tên, nên mọi lần kéo thanh ` +
      `cường độ sau khi chọn xong màu đều im lặng`,
  );

  const mauKhac = doiMau(3, { lutId: 'melanin/GB LUT_Caramel', lutCuong: 0.4 });
  const staleTen = pendingSegments(mauKhac, dauCua(bon, DEFAULT_RENDER_SETTINGS), [], [], DEFAULT_RENDER_SETTINGS);
  check(
    'cùng cường độ, đổi sang LUT khác ⇒ VẪN stale (ô không chỉ mang cường độ)',
    staleTen.length === 1 && staleTen[0].id === 'C4',
    `${staleTen.length} clip stale — ô 10 đang bỏ mất TÊN LUT`,
  );

  // MẪU-SỐ-0: bốn trạng thái phải cho bốn con dấu KHÁC NHAU, không thì ba phép trên không thể trượt.
  const dauCuaMau = (them: Partial<VideoSegment>) => {
    const c = { ...clip('X', 0), ...them } as VideoSegment;
    return segmentFingerprint(c, undefined, addInsDigestOf(c, attachedAddInIds([c]), [], []), DEFAULT_RENDER_SETTINGS);
  };
  const bonDau = new Set([
    dauCuaMau({}),
    dauCuaMau({ lutId: 'seoul/Peach 01' }),
    dauCuaMau({ lutId: 'seoul/Peach 01', lutCuong: 0.4 }),
    dauCuaMau({ lutId: 'melanin/GB LUT_Caramel', lutCuong: 0.4 }),
  ]);
  check(
    'không màu · Peach 100% · Peach 40% · Caramel 40% ⇒ BỐN con dấu khác nhau (mẫu khác rỗng)',
    bonDau.size === 4,
    `chỉ ${bonDau.size} con dấu khác nhau trên 4 trạng thái`,
  );

  // «Vắng cường độ» và «cường độ = 1» là CÙNG một file ra, nên chúng phải cho CÙNG một con dấu —
  // không thì mở một dự án cũ rồi chạm vào thanh trượt là clip stale mà file ra y hệt.
  check(
    'vắng cường độ ≡ cường độ 1 (cùng file ra ⇒ cùng con dấu)',
    dauCuaMau({ lutId: 'seoul/Peach 01' }) === dauCuaMau({ lutId: 'seoul/Peach 01', lutCuong: 1 }),
    'hai trạng thái cho cùng một file ra mà con dấu khác nhau — clip stale oan',
  );

  const khongDoi = pendingSegments(BANG_17, dauGoc, [], [], DEFAULT_RENDER_SETTINGS);
  check(
    'clip chưa từng chọn màu ⇒ KHÔNG stale oan (phép nghịch)',
    khongDoi.length === 0,
    `${khongDoi.length} clip stale oan — ô 10 phải cho chuỗi RỖNG khi trường vắng`,
  );
}

/*
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * G · Ô 13 — PHỤ ĐỀ: sửa một ký tự, và đổi cỡ chữ
 * ══════════════════════════════════════════════════════════════════════════════════════════
 *
 * LỖ ĐƯỢC BỊT — và đây là lỗ có hình dạng XẤU NHẤT trong cả bảng, vì nó nằm đúng giữa quy trình
 * thật của Đại ca:
 *   1. Bấm «Nghe ra chữ» trên băng lễ 40 phút, chờ ~4 phút.
 *   2. Mở bảng cue, thấy PhoWhisper trả «nguyễn thị hồng ánh» (đo thật 31/08: model trả chữ
 *      THƯỜNG hết, không viết hoa tên riêng).
 *   3. Gõ «Thay tất cả», sửa hết tên cô dâu, tên cha xứ, tên nhà thờ.
 *   4. Bấm RENDER.
 *   5. Không ô nào nói về nội dung dòng thoại ⇒ con dấu Y HỆT ⇒ app báo «file cũ còn khớp».
 *   6. Băng giao khách mang đúng cái tên viết sai mà Đại ca vừa ngồi sửa xong.
 *
 * HAI PHÉP, và mỗi phép bắt một nửa của ô:
 *   · sửa ĐÚNG MỘT KÝ TỰ trong một cue ⇒ clip ấy stale. Ô digest theo `id` hay theo SỐ CUE sẽ
 *     trượt phép này — số cue không đổi, id không đổi, chỉ có chữ đổi.
 *   · đổi CỠ CHỮ mà không đụng một chữ nào ⇒ vẫn stale. Ô chỉ digest nội dung sẽ trượt phép này.
 * Cộng một PHÉP NGHỊCH: clip chưa từng nghe ra chữ ⇒ không stale oan (WS-FAST-CUT §4.4 luật 4).
 */

console.log('\n─── G · Ô 13: sửa chữ hay đổi cỡ chữ phụ đề có làm đúng clip ấy stale không');
{
  const dauGoc = dauCua(BANG_17, DEFAULT_RENDER_SETTINGS);
  const cues = [
    { batDau: 0, ketThuc: 2, chu: 'nguyễn thị hồng ánh' },
    { batDau: 2, ketThuc: 4, chu: 'trần minh khoa' },
  ];
  const doiClip = (i: number, them: Partial<VideoSegment>) =>
    BANG_17.map((s, j) => (j === i ? ({ ...s, ...them } as VideoSegment) : s));

  const coPhuDe = doiClip(3, { subtitles: { cues } });
  const staleBat = pendingSegments(coPhuDe, dauGoc, [], [], DEFAULT_RENDER_SETTINGS);
  check(
    'không phụ đề → có phụ đề trên 1 clip ⇒ ĐÚNG 1 clip stale',
    staleBat.length === 1 && staleBat[0].id === 'C4',
    `${staleBat.length} clip stale (${staleBat.map((x) => x.id).join(',')}) — ô 13 không mang phụ đề`,
  );

  // MỘT ký tự: «nguyễn» → «Nguyễn». Số cue không đổi, mốc không đổi, id không đổi.
  const suaMotKyTu = doiClip(3, {
    subtitles: { cues: [{ ...cues[0], chu: 'Nguyễn thị hồng ánh' }, cues[1]] },
  });
  const staleChu = pendingSegments(
    suaMotKyTu,
    dauCua(coPhuDe, DEFAULT_RENDER_SETTINGS),
    [],
    [],
    DEFAULT_RENDER_SETTINGS,
  );
  check(
    'sửa ĐÚNG MỘT ký tự trong 1 cue ⇒ VẪN stale (ô digest NỘI DUNG, không digest id/số cue)',
    staleChu.length === 1 && staleChu[0].id === 'C4',
    `${staleChu.length} clip stale — ô 13 đang digest theo id hoặc theo số cue, nên mọi lần Đại ca ` +
      `sửa tên riêng bằng tay đều im lặng`,
  );

  // Không đụng một chữ nào — chỉ kéo cỡ chữ. File ra khác, con dấu phải khác.
  const doiCoChu = doiClip(3, { subtitles: { cues, kieu: { fontSize: 48 } } });
  const staleKieu = pendingSegments(
    doiCoChu,
    dauCua(coPhuDe, DEFAULT_RENDER_SETTINGS),
    [],
    [],
    DEFAULT_RENDER_SETTINGS,
  );
  check(
    'đổi CỠ CHỮ mà không đổi một chữ nào ⇒ VẪN stale (ô digest cả KIỂU CHỮ)',
    staleKieu.length === 1 && staleKieu[0].id === 'C4',
    `${staleKieu.length} clip stale — ô 13 chưa nhúng kiểu chữ`,
  );

  const khongDoi = pendingSegments(BANG_17, dauGoc, [], [], DEFAULT_RENDER_SETTINGS);
  check(
    'clip chưa từng nghe ra chữ ⇒ KHÔNG stale oan (phép nghịch)',
    khongDoi.length === 0,
    `${khongDoi.length} clip stale oan — ô 13 phải cho chuỗi RỖNG khi trường vắng`,
  );
}

/*
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * H · Ô 12 — CHỐNG RUNG: đổi NẤC (mũi F10, 31/08)
 * ══════════════════════════════════════════════════════════════════════════════════════════
 *
 * LỖ ĐƯỢC BỊT, và ở đây nó ĐẮT nhất trong cả bảng vì chống rung là món đắt nhất của cả spec:
 *   1. Đại ca bật «chống rung · vừa» cho cú lia cầm tay ở clip #4, chờ nó đo rồi cắt.
 *   2. Xem lại thấy vẫn còn rung, kéo lên «mạnh».
 *   3. Bấm RENDER.
 *   4. Không ô nào nói về chống rung ⇒ con dấu Y HỆT ⇒ app báo «file cũ còn khớp».
 *   5. Băng giao khách là bản nắn ở nấc VỪA, và Đại ca tin là bản MẠNH.
 *
 * Phép giữa là phép một ô kiểu boolean sẽ TRƯỢT, y như ô 11 — nhưng ở đây hậu quả nặng hơn một
 * bậc: ba nấc khác nhau cả `smoothing` LẪN `zoom`, tức hai file ra khác nhau cả về độ mượt lẫn
 * về KHUÔN HÌNH (mép bị nuốt 0 % · 1 % · 3 %). «File cũ còn khớp» ở đây nghĩa là giao một băng
 * có khung hình khác cái Đại ca vừa duyệt trên màn hình.
 */

console.log('\n─── H · Ô 12: đổi NẤC chống rung có làm đúng clip ấy stale không');
{
  const dauGoc = dauCua(BANG_17, DEFAULT_RENDER_SETTINGS);

  const batVua = BANG_17.map((s, i) => (i === 3 ? ({ ...s, chongRung: 'vua' } as VideoSegment) : s));
  const staleVua = pendingSegments(batVua, dauGoc, [], [], DEFAULT_RENDER_SETTINGS);
  check(
    'tắt → «vừa» trên 1 clip ⇒ ĐÚNG 1 clip stale',
    staleVua.length === 1 && staleVua[0].id === 'C4',
    `${staleVua.length} clip stale (${staleVua.map((x) => x.id).join(',')}) — ô 12 không mang nấc chống rung`,
  );

  // Con dấu ĐÃ LƯU mang nấc «vừa» (file trên đĩa được nắn ở nấc ấy); nay Đại ca kéo sang «mạnh».
  const dauVua = dauCua(batVua, DEFAULT_RENDER_SETTINGS);
  const batManh = BANG_17.map(
    (s, i) => (i === 3 ? ({ ...s, chongRung: 'manh' } as VideoSegment) : s),
  );
  const staleManh = pendingSegments(batManh, dauVua, [], [], DEFAULT_RENDER_SETTINGS);
  check(
    '«vừa» → «mạnh» ⇒ VẪN stale (ô digest cả NẤC, không chỉ bật/tắt)',
    staleManh.length === 1 && staleManh[0].id === 'C4',
    `${staleManh.length} clip stale — ô 12 đang là một ô bật/tắt, không phải một ô nấc`,
  );

  // MẪU-SỐ-0: bốn trạng thái phải cho bốn con dấu KHÁC NHAU, không thì hai phép trên không thể
  // trượt và chúng chỉ đang xanh vì may.
  const dauCuaNac = (nac: 'nhe' | 'vua' | 'manh' | undefined) => {
    const c = { ...clip('X', 0), chongRung: nac } as VideoSegment;
    return segmentFingerprint(
      c,
      undefined,
      addInsDigestOf(c, attachedAddInIds([c]), [], []),
      DEFAULT_RENDER_SETTINGS,
    );
  };
  const bonDau = new Set([
    dauCuaNac(undefined),
    dauCuaNac('nhe'),
    dauCuaNac('vua'),
    dauCuaNac('manh'),
  ]);
  check(
    'tắt · nhẹ · vừa · mạnh ⇒ BỐN con dấu khác nhau (mẫu khác rỗng)',
    bonDau.size === 4,
    `chỉ ${bonDau.size} con dấu khác nhau trên 4 nấc`,
  );

  // PHÉP NGHỊCH: clip chưa từng bật chống rung (mọi clip của mọi dự án cũ) không được stale oan
  // chỉ vì ô mới mọc ra — WS-FAST-CUT §4.4 luật 4.
  const khongDoi = pendingSegments(BANG_17, dauGoc, [], [], DEFAULT_RENDER_SETTINGS);
  check(
    'clip chưa từng bật chống rung ⇒ KHÔNG stale oan (phép nghịch)',
    khongDoi.length === 0,
    `${khongDoi.length} clip stale oan — ô 12 phải cho chuỗi RỖNG khi trường vắng`,
  );
}

/*
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * I · Ô 15 — FADE TIẾNG GỐC vào/ra
 * ══════════════════════════════════════════════════════════════════════════════════════════
 *
 * LỖ ĐƯỢC BỊT — cùng sáu bước với ô 11, chỉ đổi cái Đại ca kéo:
 *   1. Cắt xong 17 clip. 2. Kéo tay nắm fade ở đầu clip #4 lên 1 s. 3. Bấm RENDER.
 *   4. Không ô nào nói về fade ⇒ con dấu Y HỆT ⇒ «file cũ còn khớp». 5. Băng giao khách cụt tiếng
 *   ở mối nối, đúng cái Đại ca vừa sửa xong.
 *
 * Phép GIỮA là phép một ô boolean sẽ TRƯỢT: 1 s và 1,25 s là hai file ra khác nhau, và 0,25 s là
 * bước tay nắm bắt — thứ Đại ca chỉnh nhiều lần sau lần đầu. Ô mang CẢ HAI đầu, và cho chuỗi
 * RỖNG khi cả hai bằng 0 (luật K15): `tiengVao: 0` phải cho đúng con dấu mà «chưa từng đụng» cho.
 */

console.log('\n─── I · Ô 15: đặt / đổi FADE tiếng có làm đúng clip ấy stale không');
{
  const dauGoc = dauCua(BANG_17, DEFAULT_RENDER_SETTINGS);
  const doiClip = (i: number, them: Partial<VideoSegment>) =>
    BANG_17.map((s, j) => (j === i ? ({ ...s, ...them } as VideoSegment) : s));

  const batVao = doiClip(3, { tiengVao: 1 });
  const staleVao = pendingSegments(batVao, dauGoc, [], [], DEFAULT_RENDER_SETTINGS);
  check(
    'không fade → fade vào 1 s trên 1 clip ⇒ ĐÚNG 1 clip stale',
    staleVao.length === 1 && staleVao[0].id === 'C4',
    `${staleVao.length} clip stale (${staleVao.map((x) => x.id).join(',')}) — ô 15 không mang fade`,
  );

  // Con dấu ĐÃ LƯU mang «vào 1 s»; nay kéo thêm một bước 0,25 s.
  const dauVao = dauCua(batVao, DEFAULT_RENDER_SETTINGS);
  const staleBuoc = pendingSegments(doiClip(3, { tiengVao: 1.25 }), dauVao, [], [], DEFAULT_RENDER_SETTINGS);
  check(
    '1 s → 1,25 s ⇒ VẪN stale (ô digest CON SỐ, không chỉ bật/tắt)',
    staleBuoc.length === 1 && staleBuoc[0].id === 'C4',
    `${staleBuoc.length} clip stale — ô 15 đang là một ô bật/tắt`,
  );
  const staleRa = pendingSegments(doiClip(3, { tiengVao: 1, tiengRa: 2 }), dauVao, [], [], DEFAULT_RENDER_SETTINGS);
  check(
    'giữ vào 1 s, thêm ra 2 s ⇒ VẪN stale (ô mang CẢ HAI đầu)',
    staleRa.length === 1 && staleRa[0].id === 'C4',
    `${staleRa.length} clip stale — ô 15 chỉ mang một đầu`,
  );

  // MẪU-SỐ-0: bốn trạng thái phải cho bốn con dấu KHÁC NHAU.
  const dauCuaFade = (them: Partial<VideoSegment>) => {
    const c = { ...clip('X', 0), ...them } as VideoSegment;
    return segmentFingerprint(c, undefined, addInsDigestOf(c, attachedAddInIds([c]), [], []), DEFAULT_RENDER_SETTINGS);
  };
  const bonDau = new Set([
    dauCuaFade({}),
    dauCuaFade({ tiengVao: 1 }),
    dauCuaFade({ tiengRa: 1 }),
    dauCuaFade({ tiengVao: 1, tiengRa: 1 }),
  ]);
  check(
    'không · vào · ra · cả hai ⇒ BỐN con dấu khác nhau (mẫu khác rỗng)',
    bonDau.size === 4,
    `chỉ ${bonDau.size} con dấu khác nhau trên 4 trạng thái`,
  );

  // PHÉP NGHỊCH: clip chưa từng fade không stale oan; và 0 / null PHẢI cho đúng con dấu của vắng —
  // 0 không dựng `afade` nào, nên kéo lên rồi kéo về 0 không được bắt cắt lại (luật K15).
  const khongDoi = pendingSegments(BANG_17, dauGoc, [], [], DEFAULT_RENDER_SETTINGS);
  check(
    'clip chưa từng fade ⇒ KHÔNG stale oan (phép nghịch)',
    khongDoi.length === 0,
    `${khongDoi.length} clip stale oan — ô 15 phải cho chuỗi RỖNG khi trường vắng`,
  );
  check(
    'tiengVao 0 + tiengRa null ⇒ CÙNG con dấu với vắng (0 là «không fade»)',
    dauCuaFade({ tiengVao: 0, tiengRa: null }) === dauCuaFade({}),
    'ô 15 đang digest «0.00/0.00» thay vì chuỗi rỗng — kéo về 0 sẽ bắt cắt lại vô cớ',
  );
}

/*
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * J · Ô 16 — ÂM LƯỢNG CLIP (P7, 04/09)
 * ══════════════════════════════════════════════════════════════════════════════════════════
 *
 * Cùng bệnh với ô 15, cộng một bẫy riêng: 1 là «giữ nguyên» và KHÔNG dựng `volume=`, nên
 * `amLuong: 1` phải cho đúng con dấu của vắng — không thì kéo về 100 % là một lần cắt lại vô cớ.
 * Và số ngoài khoảng bị KẸP bằng cùng phép với argv (`amLuongCuaClip`): 5 và 2 là một file.
 */

console.log('\n─── J · Ô 16: đổi ÂM LƯỢNG clip có làm đúng clip ấy stale không');
{
  const dauGoc = dauCua(BANG_17, DEFAULT_RENDER_SETTINGS);
  const doiClip = (i: number, them: Partial<VideoSegment>) =>
    BANG_17.map((s, j) => (j === i ? ({ ...s, ...them } as VideoSegment) : s));

  const ha = doiClip(3, { amLuong: 0.8 });
  const staleHa = pendingSegments(ha, dauGoc, [], [], DEFAULT_RENDER_SETTINGS);
  check(
    '1 → 0,8 trên 1 clip ⇒ ĐÚNG 1 clip stale',
    staleHa.length === 1 && staleHa[0].id === 'C4',
    `${staleHa.length} clip stale (${staleHa.map((x) => x.id).join(',')}) — ô 16 không mang âm lượng`,
  );
  const dauHa = dauCua(ha, DEFAULT_RENDER_SETTINGS);
  const staleNua = pendingSegments(doiClip(3, { amLuong: 0.6 }), dauHa, [], [], DEFAULT_RENDER_SETTINGS);
  check(
    '0,8 → 0,6 ⇒ VẪN stale (ô digest CON SỐ)',
    staleNua.length === 1 && staleNua[0].id === 'C4',
    `${staleNua.length} clip stale — ô 16 đang là một ô bật/tắt`,
  );
  const veMot = doiClip(3, { amLuong: 1 });
  check(
    '0,8 → 1 ⇒ stale so với dấu 0,8 (file ra khác thật)',
    pendingSegments(veMot, dauHa, [], [], DEFAULT_RENDER_SETTINGS).length === 1,
    'kéo về 100 % mà app bảo «file cũ còn khớp» là giao lại băng ở 80 %',
  );
  check(
    'amLuong = 1 ⇒ CÙNG con dấu với vắng ⇒ 0 clip stale so với dấu gốc (K15)',
    pendingSegments(veMot, dauGoc, [], [], DEFAULT_RENDER_SETTINGS).length === 0,
    'ô 16 đang digest «1.00» thay vì chuỗi rỗng — mọi clip từng chạm slider sẽ stale oan',
  );

  const dauCuaAm = (amLuong: number | undefined) => {
    const c = { ...clip('X', 0), amLuong } as VideoSegment;
    return segmentFingerprint(c, undefined, addInsDigestOf(c, attachedAddInIds([c]), [], []), DEFAULT_RENDER_SETTINGS);
  };
  const bonDau = new Set([dauCuaAm(undefined), dauCuaAm(0.5), dauCuaAm(0.8), dauCuaAm(1.5)]);
  check(
    'vắng · 0,5 · 0,8 · 1,5 ⇒ BỐN con dấu khác nhau (mẫu khác rỗng)',
    bonDau.size === 4,
    `chỉ ${bonDau.size} con dấu khác nhau trên 4 mức`,
  );
  check(
    'amLuong 5 (ngoài khoảng) ⇒ cùng con dấu với 2 (kẹp cùng phép với argv)',
    dauCuaAm(5) === dauCuaAm(2),
    'con dấu và `sourceAudioSteps` kẹp khác nhau — con dấu bảo «đổi» mà argv bảo «giữ nguyên»',
  );
  const khongDoi = pendingSegments(BANG_17, dauGoc, [], [], DEFAULT_RENDER_SETTINGS);
  check(
    'clip chưa từng chạm âm lượng ⇒ KHÔNG stale oan (phép nghịch)',
    khongDoi.length === 0,
    `${khongDoi.length} clip stale oan — ô 16 phải cho chuỗi RỖNG khi trường vắng`,
  );
}

/*
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * K · Ô 17 — FADE HÌNH (dip-to-black, 04/09)
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Cùng hình dạng với ô 15, trên nhánh HÌNH: hai số, rỗng khi cả hai bằng 0. Tắt tiếng không liên
 * quan — một clip câm vẫn fade hình được, nên ô này phải đổi dù `isMuted` đứng yên.
 */

console.log('\n─── K · Ô 17: đặt / đổi FADE HÌNH có làm đúng clip ấy stale không');
{
  const dauGoc = dauCua(BANG_17, DEFAULT_RENDER_SETTINGS);
  const doiClip = (i: number, them: Partial<VideoSegment>) =>
    BANG_17.map((s, j) => (j === i ? ({ ...s, ...them } as VideoSegment) : s));

  const batVao = doiClip(3, { hinhVao: 1 });
  const staleVao = pendingSegments(batVao, dauGoc, [], [], DEFAULT_RENDER_SETTINGS);
  check(
    'không fade hình → fade vào 1 s trên 1 clip ⇒ ĐÚNG 1 clip stale',
    staleVao.length === 1 && staleVao[0].id === 'C4',
    `${staleVao.length} clip stale (${staleVao.map((x) => x.id).join(',')}) — ô 17 không mang fade hình`,
  );
  const dauVao = dauCua(batVao, DEFAULT_RENDER_SETTINGS);
  const staleBuoc = pendingSegments(doiClip(3, { hinhVao: 1.25 }), dauVao, [], [], DEFAULT_RENDER_SETTINGS);
  check(
    '1 s → 1,25 s ⇒ VẪN stale (ô digest CON SỐ)',
    staleBuoc.length === 1 && staleBuoc[0].id === 'C4',
    `${staleBuoc.length} clip stale — ô 17 đang là một ô bật/tắt`,
  );
  const staleRa = pendingSegments(doiClip(3, { hinhVao: 1, hinhRa: 2 }), dauVao, [], [], DEFAULT_RENDER_SETTINGS);
  check(
    'giữ vào 1 s, thêm ra 2 s ⇒ VẪN stale (ô mang CẢ HAI đầu)',
    staleRa.length === 1 && staleRa[0].id === 'C4',
    `${staleRa.length} clip stale — ô 17 chỉ mang một đầu`,
  );
  const dauCuaFadeHinh = (them: Partial<VideoSegment>) => {
    const c = { ...clip('X', 0), ...them } as VideoSegment;
    return segmentFingerprint(c, undefined, addInsDigestOf(c, attachedAddInIds([c]), [], []), DEFAULT_RENDER_SETTINGS);
  };
  const bonDau = new Set([
    dauCuaFadeHinh({}),
    dauCuaFadeHinh({ hinhVao: 1 }),
    dauCuaFadeHinh({ hinhRa: 1 }),
    dauCuaFadeHinh({ hinhVao: 1, hinhRa: 1 }),
  ]);
  check('không · vào · ra · cả hai ⇒ BỐN con dấu khác nhau (mẫu khác rỗng)', bonDau.size === 4, `chỉ ${bonDau.size}`);
  check(
    'fade HÌNH và fade TIẾNG cùng số ⇒ HAI con dấu khác nhau (hai ô riêng, không nhét chung)',
    dauCuaFadeHinh({ hinhVao: 1 }) !== dauCuaFadeHinh({ tiengVao: 1 }),
    'ô 17 đang trùng ô 15 — kéo fade hình rồi kéo fade tiếng về cùng số là app bảo «không đổi»',
  );
  check(
    'tắt tiếng + fade hình ⇒ VẪN stale so với chỉ tắt tiếng (hình không liên quan tới tiếng)',
    dauCuaFadeHinh({ isMuted: true, hinhVao: 1 }) !== dauCuaFadeHinh({ isMuted: true }),
    'ô 17 đang bị tắt tiếng thắng — clip câm vẫn fade hình được',
  );
  const khongDoi = pendingSegments(BANG_17, dauGoc, [], [], DEFAULT_RENDER_SETTINGS);
  check('clip chưa từng fade hình ⇒ KHÔNG stale oan (phép nghịch)', khongDoi.length === 0, `${khongDoi.length} stale oan`);
  check(
    'hinhVao 0 + hinhRa null ⇒ CÙNG con dấu với vắng (0 là «không fade»)',
    dauCuaFadeHinh({ hinhVao: 0, hinhRa: null }) === dauCuaFadeHinh({}),
    'ô 17 đang digest «0.00/0.00» thay vì chuỗi rỗng — kéo về 0 sẽ bắt cắt lại vô cớ',
  );
}

/*
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * L · CHUYỂN CẢNH xfade — nằm trong ROSTER nhóm (ô 9), stale CẢ nhóm
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Một mối nối đổi byte của cả FILE GỘP, không của riêng hai mảnh: nên nó phải làm mọi thành viên
 * stale (file gộp là một file, ghi lại là ghi lại cả). Đặt lên mảnh CHÓT thì kế hoạch bỏ qua ⇒
 * con dấu cũng phải bỏ qua, không thì stale oan cả nhóm vì một giá trị không dựng gì.
 */

console.log('\n─── L · Chuyển cảnh: đổi kiểu/giây ở một mối nối ⇒ CẢ nhóm stale; mảnh chót ⇒ không');
{
  const nhom = (them: Record<string, Partial<VideoSegment>> = {}) =>
    BANG_17.map((s, i) =>
      i < 3 ? ({ ...s, mergeGroupId: 'G', ...(them[s.id] ?? {}) } as VideoSegment) : s,
    );
  const goc = nhom();
  const dauGoc = dauCua(goc, DEFAULT_RENDER_SETTINGS);
  const co = nhom({ C1: { chuyenCanhRa: { kieu: 'fade', giay: 1 } } });
  const stale = pendingSegments(co, dauGoc, [], [], DEFAULT_RENDER_SETTINGS);
  check(
    'đặt fade 1 s C1→C2 ⇒ ĐÚNG 3 thành viên nhóm stale, 14 clip ngoài nhóm không',
    stale.length === 3 && stale.every((s) => s.mergeGroupId === 'G'),
    `${stale.length} stale (${stale.map((x) => x.id).join(',')})`,
  );
  const dauCo = dauCua(co, DEFAULT_RENDER_SETTINGS);
  check(
    'fade 1 s → dissolve 1 s ⇒ VẪN stale cả nhóm (roster mang KIỂU)',
    pendingSegments(nhom({ C1: { chuyenCanhRa: { kieu: 'dissolve', giay: 1 } } }), dauCo, [], [], DEFAULT_RENDER_SETTINGS).length === 3,
    'roster không mang kiểu chuyển cảnh',
  );
  check(
    'fade 1 s → fade 0,5 s ⇒ VẪN stale cả nhóm (roster mang GIÂY)',
    pendingSegments(nhom({ C1: { chuyenCanhRa: { kieu: 'fade', giay: 0.5 } } }), dauCo, [], [], DEFAULT_RENDER_SETTINGS).length === 3,
    'roster không mang giây chồng',
  );
  check(
    'chuyển cảnh trên mảnh CHÓT (C3) ⇒ 0 stale (kế hoạch bỏ qua ⇒ con dấu bỏ qua)',
    pendingSegments(nhom({ C3: { chuyenCanhRa: { kieu: 'fade', giay: 1 } } }), dauGoc, [], [], DEFAULT_RENDER_SETTINGS).length === 0,
    'mảnh chót không nối sang đâu mà vẫn stale — stale oan cả nhóm',
  );
  check(
    'clip NGOÀI nhóm mang chuyenCanhRa ⇒ 0 stale (không có file gộp nào để đổi)',
    pendingSegments(nhom({ C5: { chuyenCanhRa: { kieu: 'fade', giay: 1 } } }), dauGoc, [], [], DEFAULT_RENDER_SETTINGS).length === 0,
    'clip lẻ stale vì một chuyển cảnh không dựng được',
  );
  check(
    'kiểu LẠ (file sửa tay) ⇒ 0 stale, cùng con dấu với vắng',
    pendingSegments(nhom({ C1: { chuyenCanhRa: { kieu: 'zoom' as never, giay: 1 } } }), dauGoc, [], [], DEFAULT_RENDER_SETTINGS).length === 0,
    'một tên xfade không tồn tại làm stale — ffmpeg sẽ từ chối lệnh nối ấy',
  );
}

/*
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * M · CHÍN NÚM CHỈNH MÀU (ô 18) — mỗi núm một giá trị riêng, và 0 phải bằng VẮNG
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Cùng hình dạng bẫy ô 10 (LUT) và ô 11 (khử ồn) đã trả giá, nhân lên CHÍN lần: một ô kiểu
 * boolean xanh ở lần chạm đầu rồi im lặng ở mọi lần chỉnh sau — đúng lúc Đại ca đang dò «−8 hay
 * −12» bằng mắt. Và nửa còn lại quan trọng ngang: mọi núm 0 phải cho ĐÚNG chuỗi rỗng, không thì
 * riêng việc cập nhật app đã làm cả kho clip đã cắt stale một lượt (WS-FAST-CUT §4.4 luật 4).
 *
 * PHÉP NGHỊCH ĐÃ CHẠY THẬT: đổi `oChinhMau` thành `segment.mau ? 'co' : ''` ⇒ phép 2 và 3 dưới
 * đây đỏ, và câu lỗi in ra số con dấu đếm được.
 */
console.log('\n─── M · Chỉnh màu: chín núm, mỗi núm một con dấu; mọi núm 0 ⇒ rỗng');
{
  const dauMau = (mau: VideoSegment['mau']) => {
    const c = { ...clip('X', 0), mau } as VideoSegment;
    return segmentFingerprint(c, undefined, addInsDigestOf(c, attachedAddInIds([c]), [], []), DEFAULT_RENDER_SETTINGS);
  };
  const khong = dauMau(undefined);
  check(
    'mẫu khác rỗng: một núm khác 0 ⇒ con dấu KHÁC clip chưa đụng màu',
    dauMau({ phoiSang: 12 }) !== khong,
    'ô 18 không băm gì — Đại ca cân màu xong, bấm render, app bảo «file cũ còn khớp»',
  );
  const chinDau = new Set(KHOA_CHINH_MAU.map((k) => dauMau({ [k]: 20 })));
  check(
    `CHÍN núm ⇒ CHÍN con dấu khác nhau (mỗi núm một mắt lọc riêng)`,
    chinDau.size === KHOA_CHINH_MAU.length && !chinDau.has(khong),
    `chỉ ${chinDau.size}/${KHOA_CHINH_MAU.length} — hai núm đang băm ra cùng một chuỗi`,
  );
  check(
    'cùng một núm, hai giá trị ⇒ hai con dấu (băm GIÁ TRỊ, không phải cờ bật/tắt)',
    dauMau({ phoiSang: 12 }) !== dauMau({ phoiSang: 13 }),
    'kéo một nấc rồi bấm RENDER và app bảo «file cũ còn khớp» — đúng bệnh ô này sinh ra để chữa',
  );
  check(
    'mọi núm bằng 0 ⇒ CÙNG con dấu với vắng (phép nghịch: không stale oan)',
    dauMau({ phoiSang: 0, net: 0, sacAm: 0 }) === khong && dauMau(null) === khong,
    'ô 18 đang digest một object toàn số 0 — kéo lên rồi kéo trả về là một lần cắt lại vô cớ',
  );
  check(
    'hai núm cùng bộ, khai theo hai THỨ TỰ khác nhau ⇒ CÙNG con dấu',
    dauMau({ phoiSang: 10, net: 5 }) === dauMau({ net: 5, phoiSang: 10 } as VideoSegment['mau']),
    'ô 18 đang nối theo thứ tự khoá của object — hai file lưu cùng một bộ núm sẽ băm ra hai chuỗi',
  );
  check(
    'số ngoài dải bị kẹp về cùng một chỗ với số ở mép (999 ≡ 100)',
    dauMau({ phoiSang: 999 }) === dauMau({ phoiSang: 100 }),
    'một file dự án sửa tay đang cho ra một con dấu mà argv không thể mang',
  );
  const bang = BANG_17.map((s, i) => (i === 4 ? ({ ...s, mau: { baoHoa: -30 } } as VideoSegment) : s));
  const stale = pendingSegments(bang, dauCua(BANG_17, DEFAULT_RENDER_SETTINGS), [], [], DEFAULT_RENDER_SETTINGS);
  check(
    'chỉnh màu ĐÚNG MỘT clip trên băng 17 ⇒ đúng 1 clip stale, 16 clip kia không',
    stale.length === 1 && stale[0].id === 'C5',
    `${stale.length} clip stale (${stale.map((x) => x.id).join(',')})`,
  );
}

/*
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * N · HAI NÚM MỊN DA (ô 19) — cùng khuôn khối M, và cùng hai nửa của nó
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Nửa thứ nhất: núm phải băm GIÁ TRỊ, không phải một cờ «clip này có mịn da». «Mịn 40» và «mịn
 * 70» là hai file ra khác nhau (β và ngưỡng biên độ đều đổi — xem `chuoiMinDa`), và dò mức mịn
 * bằng mắt là ĐÚNG cái Đại ca sẽ làm với núm này.
 *
 * Nửa thứ hai: cả hai núm bằng 0 phải cho ĐÚNG chuỗi rỗng. Đây là nửa canh giữ lời hứa «đường
 * không-bật trùng BIT với hôm qua» — nếu ô 19 băm `{min:0}` khác vắng thì riêng việc mở app đã
 * làm cả kho clip đã cắt stale một lượt (WS-FAST-CUT §4.4 luật 4).
 *
 * PHÉP NGHỊCH ĐÃ CHẠY THẬT: đổi `oMinDa` thành `segment.da ? 'co' : ''` ⇒ phép 2 và 3 đỏ.
 */
console.log('\n─── N · Mịn da: hai núm, mỗi núm một con dấu; cả hai bằng 0 ⇒ rỗng');
{
  const dauDa = (da: VideoSegment['da']) => {
    const c = { ...clip('X', 0), da } as VideoSegment;
    return segmentFingerprint(c, undefined, addInsDigestOf(c, attachedAddInIds([c]), [], []), DEFAULT_RENDER_SETTINGS);
  };
  const khong = dauDa(undefined);
  check(
    'mẫu khác rỗng: «mịn da» khác 0 ⇒ con dấu KHÁC clip chưa đụng da',
    dauDa({ min: 40 }) !== khong,
    'ô 19 không băm gì — Đại ca làm mịn da xong, bấm render, app bảo «file cũ còn khớp»',
  );
  const haiDau = new Set(KHOA_MIN_DA.map((k) => dauDa({ [k]: 30 })));
  check(
    'HAI núm ⇒ HAI con dấu khác nhau (mỗi núm một chuỗi lọc riêng)',
    haiDau.size === KHOA_MIN_DA.length && !haiDau.has(khong),
    `chỉ ${haiDau.size}/${KHOA_MIN_DA.length} — hai núm đang băm ra cùng một chuỗi`,
  );
  check(
    'cùng một núm, hai giá trị ⇒ hai con dấu (băm GIÁ TRỊ, không phải cờ bật/tắt)',
    dauDa({ min: 40 }) !== dauDa({ min: 41 }),
    'kéo một nấc rồi bấm RENDER và app bảo «file cũ còn khớp» — đúng bệnh ô này sinh ra để chữa',
  );
  check(
    'cả hai núm bằng 0 ⇒ CÙNG con dấu với vắng (phép nghịch: không stale oan)',
    dauDa({ min: 0, deu: 0 }) === khong && dauDa(null) === khong,
    'ô 19 đang digest một object toàn số 0 — kéo lên rồi kéo trả về là một lần cắt lại vô cớ',
  );
  check(
    'hai núm cùng bộ, khai theo hai THỨ TỰ khác nhau ⇒ CÙNG con dấu',
    dauDa({ min: 60, deu: 20 }) === dauDa({ deu: 20, min: 60 } as VideoSegment['da']),
    'ô 19 đang nối theo thứ tự khoá của object — hai file lưu cùng một bộ núm sẽ băm ra hai chuỗi',
  );
  check(
    'số ngoài dải bị kẹp về cùng một chỗ với số ở mép (999 ≡ 100; −5 ≡ 0 ≡ vắng)',
    dauDa({ min: 999 }) === dauDa({ min: 100 }) && dauDa({ min: -5 }) === khong,
    'một file dự án sửa tay đang cho ra một con dấu mà argv không thể mang',
  );
  check(
    'ô 19 KHÔNG lẫn với ô 18: cùng con số đặt vào `mau` và vào `da` ⇒ hai con dấu khác nhau',
    dauDa({ min: 40 }) !==
      (() => {
        const c = { ...clip('X', 0), mau: { phoiSang: 40 } } as VideoSegment;
        return segmentFingerprint(c, undefined, addInsDigestOf(c, attachedAddInIds([c]), [], []), DEFAULT_RENDER_SETTINGS);
      })(),
    'hai cụm núm đang băm chung một ô — một lần nới ô 18 sẽ lặng lẽ nới luôn ô 19',
  );
  /* TAY-A5 rồi Q3 (26/09): công thức đổi CHỈ trên mức 50 ⇒ tên `min4` chỉ ở đó; ≤ 50 giữ `min2` (file trùng byte). */
  check(
    'Q3 · mịn 50 băm «min2:50» (file trùng 3.5), mịn 51 băm «min4:51» (cửa cấu trúc, khác cả `min3` của 3.5) — đối chứng hai phía',
    dauDa({ min: 50 }).includes('min2:50') && !dauDa({ min: 50 }).includes('min4') && dauDa({ min: 51 }).includes('min4:51') && !dauDa({ min: 51 }).includes('min3'),
    `50 ⇒ ${dauDa({ min: 50 }).split('|').find((o) => o.includes('min')) ?? '∅'} · 51 ⇒ ${dauDa({ min: 51 }).split('|').find((o) => o.includes('min')) ?? '∅'}`,
  );
  const bangDa = BANG_17.map((s, i) => (i === 7 ? ({ ...s, da: { min: 55 } } as VideoSegment) : s));
  const staleDa = pendingSegments(bangDa, dauCua(BANG_17, DEFAULT_RENDER_SETTINGS), [], [], DEFAULT_RENDER_SETTINGS);
  check(
    'mịn da ĐÚNG MỘT clip trên băng 17 ⇒ đúng 1 clip stale, 16 clip kia không',
    staleDa.length === 1 && staleDa[0].id === 'C8',
    `${staleDa.length} clip stale (${staleDa.map((x) => x.id).join(',')})`,
  );
}

/*
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * P · THỨ TỰ CHỒNG (HM-KT-24) — đổi thứ tự hai lớp ĐÈ NHAU phải làm đúng clip ấy stale
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * `addInsDigestOf` SORT bản ghi lớp phủ, nên kéo đổi thứ tự hai logo đang đè nhau rồi bấm RENDER
 * từng được trả lời «file cũ còn khớp» — trong khi byte file ra đã đổi (khung xem lẫn đường xuất
 * vẽ theo thứ tự mảng). Chạy trên mã trước 24/09: phép đầu ĐỎ (0 clip stale). Phép nghịch canh
 * phía kia: hai lớp KHÔNG đè nhau đổi thứ tự thì không clip nào bị cắt lại oan.
 */
console.log('\n─── P · Thứ tự chồng: đổi thứ tự hai lớp ĐÈ NHAU ⇒ đúng clip ấy stale');
{
  const logo = (id: string, startTime: number): OverlayItem =>
    ({ id, type: 'image', sourcePath: `/tmp/${id}.png`, startTime, duration: 4, positionX: 50, positionY: 50, opacity: 1 }) as unknown as OverlayItem;
  // C3 nằm [20,28): L1 [21,25) và L2 [22,26) ĐÈ nhau. C9 nằm [80,88): M1 [80,84) và M2 [84,88) nối đuôi, KHÔNG đè.
  const bang = BANG_17.map((s) =>
    s.id === 'C3' ? ({ ...s, overlayIds: ['L1', 'L2'] } as VideoSegment) : s.id === 'C9' ? ({ ...s, overlayIds: ['M1', 'M2'] } as VideoSegment) : s,
  );
  const [L1, L2, M1, M2] = [logo('L1', 21), logo('L2', 22), logo('M1', 80), logo('M2', 84)];
  const dauCo = (ovs: OverlayItem[]): Record<string, string> => {
    const attached = attachedAddInIds(bang);
    return Object.fromEntries(
      bang.map((s) => [s.id, segmentFingerprint(s, mergeOrderOf(s, bang), addInsDigestOf(s, attached, ovs, []), DEFAULT_RENDER_SETTINGS)]),
    );
  };
  const daCat = dauCo([L1, L2, M1, M2]);
  const doiDe = pendingSegments(bang, daCat, [L2, L1, M1, M2], [], DEFAULT_RENDER_SETTINGS);
  check(
    'đổi thứ tự hai logo ĐÈ NHAU trên C3 ⇒ đúng 1 clip stale (C3)',
    doiDe.length === 1 && doiDe[0].id === 'C3',
    `${doiDe.length} clip stale (${doiDe.map((x) => x.id).join(',')}) — con dấu không biết «ai trên ai dưới»`,
  );
  const doiKhongDe = pendingSegments(bang, daCat, [L1, L2, M2, M1], [], DEFAULT_RENDER_SETTINGS);
  check(
    'đổi thứ tự hai logo KHÔNG đè nhau trên C9 ⇒ 0 clip stale (phép nghịch)',
    doiKhongDe.length === 0,
    `${doiKhongDe.length} clip stale (${doiKhongDe.map((x) => x.id).join(',')}) — cắt lại oan`,
  );
  check(
    'không đổi gì ⇒ 0 clip stale (đối chứng xanh)',
    pendingSegments(bang, daCat, [L1, L2, M1, M2], [], DEFAULT_RENDER_SETTINGS).length === 0,
    'con dấu không tất định',
  );
}

console.log('\n─── Q · Chế độ hoà trộn (HM-FC-11): đổi chế độ của một lớp ⇒ đúng clip ấy stale; Normal ⇒ không ai');
{
  const lop = (id: string, startTime: number, them: Record<string, unknown> = {}): OverlayItem =>
    ({ id, type: 'image', sourcePath: `/tmp/${id}.png`, startTime, duration: 4, positionX: 50, positionY: 50, opacity: 1, ...them }) as unknown as OverlayItem;
  // C4 nằm [30,38) mang lớp LK (light leak); C9 [80,88) mang logo LG — không đè nhau.
  const bang = BANG_17.map((s) =>
    s.id === 'C4' ? ({ ...s, overlayIds: ['LK'] } as VideoSegment) : s.id === 'C9' ? ({ ...s, overlayIds: ['LG'] } as VideoSegment) : s,
  );
  const dauCo = (ovs: OverlayItem[]): Record<string, string> => {
    const attached = attachedAddInIds(bang);
    return Object.fromEntries(
      bang.map((s) => [s.id, segmentFingerprint(s, mergeOrderOf(s, bang), addInsDigestOf(s, attached, ovs, []), DEFAULT_RENDER_SETTINGS)]),
    );
  };
  const daCat = dauCo([lop('LK', 31), lop('LG', 81)]);
  const screen = pendingSegments(bang, daCat, [lop('LK', 31, { hoaTron: 'screen' }), lop('LG', 81)], [], DEFAULT_RENDER_SETTINGS);
  check('light leak Normal → Screen ⇒ đúng 1 clip stale (C4)', screen.length === 1 && screen[0].id === 'C4',
    `${screen.length} clip stale (${screen.map((x) => x.id).join(',')}) — con dấu không biết chế độ hoà trộn`);
  const daCatScreen = dauCo([lop('LK', 31, { hoaTron: 'screen' }), lop('LG', 81)]);
  const multiply = pendingSegments(bang, daCatScreen, [lop('LK', 31, { hoaTron: 'multiply' }), lop('LG', 81)], [], DEFAULT_RENDER_SETTINGS);
  check('Screen → Multiply ⇒ đúng 1 clip stale (C4)', multiply.length === 1 && multiply[0].id === 'C4', `${multiply.length} clip stale`);
  const veNormal = pendingSegments(bang, daCat, [lop('LK', 31, { hoaTron: undefined }), lop('LG', 81, { hoaTron: 'normal' })], [], DEFAULT_RENDER_SETTINGS);
  check('Normal ghi tường minh (`undefined` / `\'normal\'`) ⇒ 0 clip stale (lớp cũ không bị cắt lại oan)', veNormal.length === 0,
    `${veNormal.length} clip stale oan`);
}

console.log('\n─── R · Hộp chữ (HM-FC-19): bật/đổi hộp hay tự co của một lớp chữ ⇒ đúng clip ấy stale; vắng ⇒ không ai');
{
  const lop = (id: string, startTime: number, them: Record<string, unknown> = {}): OverlayItem =>
    ({ id, type: 'text', text: 'Minh Anh & Quốc Bảo', startTime, duration: 4, positionX: 50, positionY: 50, fontSize: 40, color: '#ffffff', opacity: 1, ...them }) as unknown as OverlayItem;
  // C4 [30,38) mang lớp chữ T1; C9 [80,88) mang T2 — không đè nhau.
  const bang = BANG_17.map((s) =>
    s.id === 'C4' ? ({ ...s, overlayIds: ['T1'] } as VideoSegment) : s.id === 'C9' ? ({ ...s, overlayIds: ['T2'] } as VideoSegment) : s,
  );
  const dauCo = (ovs: OverlayItem[]): Record<string, string> => {
    const attached = attachedAddInIds(bang);
    return Object.fromEntries(
      bang.map((s) => [s.id, segmentFingerprint(s, mergeOrderOf(s, bang), addInsDigestOf(s, attached, ovs, []), DEFAULT_RENDER_SETTINGS)]),
    );
  };
  const chiC4 = (ds: VideoSegment[]) => ds.length === 1 && ds[0].id === 'C4';
  const daCat = dauCo([lop('T1', 31), lop('T2', 81)]);
  const bat = pendingSegments(bang, daCat, [lop('T1', 31, { hopRong: 400 }), lop('T2', 81)], [], DEFAULT_RENDER_SETTINGS);
  check('bật hộp chữ trên T1 ⇒ đúng 1 clip stale (C4)', chiC4(bat), `${bat.length} clip stale (${bat.map((x) => x.id).join(',')}) — con dấu không biết hộp chữ`);
  const daCatHop = dauCo([lop('T1', 31, { hopRong: 400 }), lop('T2', 81)]);
  const rong = pendingSegments(bang, daCatHop, [lop('T1', 31, { hopRong: 420 }), lop('T2', 81)], [], DEFAULT_RENDER_SETTINGS);
  check('đổi bề rộng hộp 400 → 420 ⇒ đúng 1 clip stale (C4)', chiC4(rong), `${rong.length} clip stale`);
  const tuCo = pendingSegments(bang, daCatHop, [lop('T1', 31, { hopRong: 400, tuCo: 1 }), lop('T2', 81)], [], DEFAULT_RENDER_SETTINGS);
  check('bật tự co 1 dòng ⇒ đúng 1 clip stale (C4)', chiC4(tuCo), `${tuCo.length} clip stale`);
  const vang = pendingSegments(bang, daCat, [lop('T1', 31, { tuCo: 2 }), lop('T2', 81, { hopRong: 0 })], [], DEFAULT_RENDER_SETTINGS);
  check('tự co KHÔNG hộp / hộp 0 (đường xuất coi là vắng) ⇒ 0 clip stale (lớp cũ không bị cắt lại oan)', vang.length === 0,
    `${vang.length} clip stale oan`);
}

/*
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * O · MỌI TRƯỜNG CỦA CLIP ĐÃ ĐƯỢC PHÂN LOẠI (bẫy K15) — khuôn B + C, cho `VideoSegment`
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * `SO_O` chỉ đếm ô: thêm một hiệu ứng mới vào `VideoSegment` mà không mở ô thì khối A vẫn xanh,
 * và đó đúng là đường K15 xảy ra. `SEGMENT_TRUONG_CON_DAU` (core/fingerprint.ts) là
 * `Record<keyof VideoSegment, …>` nên `tsc` đòi một lời khai cho mỗi trường; khối này canh lần hai
 * lúc chạy (tsx không typecheck) và TỰ SINH phép cho từng trường theo đúng lời khai của nó:
 *   'o'                      đổi riêng nó ⇒ con dấu ĐỔI;
 *   'qua-addin' / 'qua-nhom' đổi riêng nó ⇒ con dấu ĐỔI khi có add-in giao clip / khi clip ở trong
 *                            nhóm gộp, và Y NGUYÊN khi không (tức nó không phải một ô — khai trung thực);
 *   'dinh-danh' / 'khong-doi-byte'  đổi riêng nó ⇒ con dấu Y NGUYÊN (phép nghịch).
 * `GIA_TRI_KHAC_CLIP` có kiểu đòi đủ mọi trường, nên trường mới cũng phải mang theo giá trị đối chứng.
 */
console.log('\n─── O · Mọi trường của VideoSegment đều đã khai con dấu biết nó qua cửa nào');
{
  const nguon = readFileSync(join(APP, 'src/cut/types.ts'), 'utf8');
  const than = nguon.split('export interface VideoSegment {')[1]?.split('\n}')[0] ?? '';
  const trongInterface = [...than.matchAll(/^ {2}([A-Za-z_]\w*)\??:/gm)].map((m) => m[1]);
  check(
    'bóc được danh sách trường từ src/cut/types.ts (mẫu khác rỗng)',
    trongInterface.length >= 30,
    `chỉ bóc được ${trongInterface.length} trường — bộ bóc đã lạc khỏi hình dạng interface`,
  );
  const daKhai = new Set(Object.keys(SEGMENT_TRUONG_CON_DAU));
  const quenKhai = trongInterface.filter((t) => !daKhai.has(t));
  check(
    'không trường nào của VideoSegment bị quên trong SEGMENT_TRUONG_CON_DAU',
    quenKhai.length === 0,
    `QUÊN KHAI ${quenKhai.length} trường: ${quenKhai.join(', ')} — mở src/cut/core/fingerprint.ts, khai ` +
      `mỗi tên ở SEGMENT_TRUONG_CON_DAU; đổi byte file ra mà chưa có ô thì mở ô (kèm cặp phép) trước`,
  );
  const thuaKhai = [...daKhai].filter((t) => !trongInterface.includes(t));
  check(
    'không tên thừa trong SEGMENT_TRUONG_CON_DAU',
    thuaKhai.length === 0,
    `THỪA ${thuaKhai.length} tên không còn trong VideoSegment: ${thuaKhai.join(', ')}`,
  );

  /* Một giá trị KHÁC gốc cho mọi trường. Clip gốc: 0–8 s, có tên file, giữ, không gì khác. */
  const GIA_TRI_KHAC_CLIP: { [K in keyof VideoSegment]-?: NonNullable<VideoSegment[K]> } = {
    id: 'KHAC',
    startTime: 1,
    endTime: 7,
    timelineStart: 50,
    sourceId: 'nguon-2',
    tag: 'Nhãn khác',
    notes: 'ghi chú',
    product: 'son',
    rawFileName: 'khac.mp4',
    csvRow: 42,
    isGroup: true,
    childRows: [3, 4],
    isSource: true,
    isRetained: false,
    color: '#ff0000',
    isMuted: true,
    tiengTachSang: 'dai-tieng-1',
    tiengVao: 1,
    tiengRa: 1,
    amLuong: 0.5,
    tocDo: { rate: 2, giuCaoDo: true },
    matNa: MAT_NA_MAC_DINH,
    hinhVao: 1,
    hinhRa: 1,
    chuyenCanhRa: { kieu: 'fade', giay: 1 },
    khuOn: 'vua',
    lutId: 'seoul/Peach 01',
    lutCuong: 0.5,
    mau: { phoiSang: 40 },
    da: { min: 40 },
    chongRung: 'vua',
    subtitles: { cues: [{ batDau: 0, ketThuc: 2, chu: 'xin chào' }] },
    cutMode: 'copy',
    overlayIds: [],
    musicIds: [],
    mergeGroupId: 'G2',
    bienDoi: { x: 60 },
    giuKhung: { dau: 1 },
    hieuUng: { thuNghiem: { heSo: 120 } },
    daiMau: 'pc',
  };
  /* Trường chỉ có nghĩa khi trường khác có mặt: cường độ LUT cần LUT; `tag` là tên file ra chỉ khi
     vắng `rawFileName` (ô 3 = `rawFileName ?? tag`). */
  const NEN: Partial<Record<keyof VideoSegment, Partial<VideoSegment>>> = {
    lutCuong: { lutId: 'seoul/Peach 01' },
    tag: { rawFileName: undefined },
  };

  /* Cảnh có add-in: một lớp chữ 0–2 s và một dải nhạc 0–8 s trên thước, cả hai gắn vào clip. */
  const OV = { id: 'OV', type: 'text', text: 'OV', startTime: 0, duration: 2, positionX: 50, positionY: 50, opacity: 1 } as OverlayItem;
  const MT = { id: 'MT', title: 'MT', audioUrl: 'x', startTime: 0, duration: 8, volume: 1, isMuted: false } as MusicTrack;
  const dauLe = (c: VideoSegment, coAddIn: boolean): string =>
    segmentFingerprint(
      c,
      mergeOrderOf(c, [c]),
      addInsDigestOf(c, attachedAddInIds([c]), coAddIn ? [OV] : [], coAddIn ? [MT] : []),
      DEFAULT_RENDER_SETTINGS,
    );
  /* Cảnh nhóm gộp: A·B·C cùng nhóm; đổi trường trên A, đọc con dấu của B. */
  const dauHangXom = (doiA: Partial<VideoSegment>): string => {
    const nhomSeg = ['A', 'B', 'C'].map((id, i) => ({ ...clip(id, i), mergeGroupId: 'G' }) as VideoSegment);
    nhomSeg[0] = { ...nhomSeg[0], ...doiA } as VideoSegment;
    const b = nhomSeg[1];
    return segmentFingerprint(b, mergeOrderOf(b, nhomSeg), addInsDigestOf(b, attachedAddInIds(nhomSeg), [], []), DEFAULT_RENDER_SETTINGS);
  };

  const truongs = Object.keys(SEGMENT_TRUONG_CON_DAU) as (keyof VideoSegment)[];
  for (const truong of truongs) {
    const cua = SEGMENT_TRUONG_CON_DAU[truong];
    const goc = { ...clip('X', 0), overlayIds: ['OV'], musicIds: ['MT'], ...NEN[truong] } as VideoSegment;
    const khac = { ...goc, [truong]: GIA_TRI_KHAC_CLIP[truong] } as VideoSegment;
    check(
      `[${truong}] giá trị đối chứng khác gốc thật`,
      JSON.stringify(goc[truong]) !== JSON.stringify(khac[truong]),
      `cả hai đều là ${JSON.stringify(goc[truong])}`,
    );
    if (cua === 'o') {
      check(
        `[${truong}] khai 'o' ⇒ đổi riêng nó thì con dấu ĐỔI`,
        dauLe(khac, true) !== dauLe(goc, true),
        'con dấu y nguyên — không ô nào đọc trường này: mở ô (kèm cặp phép) hoặc khai lại cho đúng',
      );
    } else if (cua === 'qua-addin') {
      check(
        `[${truong}] khai 'qua-addin' ⇒ có add-in giao clip thì con dấu ĐỔI`,
        dauLe(khac, true) !== dauLe(goc, true),
        'con dấu y nguyên — addInsDigestOf không thấy trường này',
      );
      check(
        `[${truong}] khai 'qua-addin' ⇒ không add-in nào thì con dấu Y NGUYÊN (không phải một ô)`,
        dauLe(khac, false) === dauLe(goc, false),
        'con dấu đổi dù không có add-in — trường này đang được đọc thẳng, khai lại là \'o\'',
      );
    } else if (cua === 'qua-nhom') {
      check(
        `[${truong}] khai 'qua-nhom' ⇒ đổi trên một thành viên thì con dấu của ANH EM cùng nhóm ĐỔI`,
        dauHangXom({ [truong]: GIA_TRI_KHAC_CLIP[truong] }) !== dauHangXom({}),
        'con dấu anh em y nguyên — mergeOrderOf không mang trường này vào roster',
      );
      check(
        `[${truong}] khai 'qua-nhom' ⇒ clip lẻ thì con dấu Y NGUYÊN (không phải một ô)`,
        dauLe(khac, false) === dauLe(goc, false),
        'con dấu đổi ngoài nhóm — trường này đang được đọc thẳng, khai lại là \'o\'',
      );
    } else {
      check(
        `[${truong}] khai '${cua}' ⇒ đổi riêng nó thì con dấu Y NGUYÊN (phép nghịch)`,
        dauLe(khac, true) === dauLe(goc, true),
        'con dấu đổi — trường này làm clip stale oan, hoặc nó thật sự đổi byte file ra: khai lại',
      );
    }
  }
}

/*
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Q · Ô 23 — HIỆU ỨNG HÌNH MỚI (HM-KT-07): mặc định ⇒ rỗng; mỗi núm một con dấu
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Cùng khuôn khối M/N (màu, da): «kéo lên rồi trả về» và «chưa từng đụng» là MỘT trạng thái; id mà bản
 * này không biết (bản cài mới hơn) không dựng mắt lọc nào nên cũng không được làm clip stale; thứ tự
 * khoá trong object không được đổi con dấu.
 */
console.log('\n─── Q · Ô 23: hiệu ứng hình mới — mặc định rỗng, mỗi núm một con dấu');
{
  const dau = (hieuUng: VideoSegment['hieuUng']): string => {
    const c = { ...clip('Q', 0), ...(hieuUng === undefined ? {} : { hieuUng }) } as VideoSegment;
    return segmentFingerprint(c, undefined, addInsDigestOf(c, attachedAddInIds([c]), [], []), DEFAULT_RENDER_SETTINGS);
  };
  const vang = dau(undefined);
  check('hieuUng: null ⇒ con dấu y như vắng', dau(null) === vang, 'null làm clip stale oan');
  check('hieuUng: {} ⇒ con dấu y như vắng', dau({}) === vang, '{} làm clip stale oan');
  check('mọi núm ở MẶC ĐỊNH ⇒ con dấu y như vắng', dau({ thuNghiem: { heSo: 100, nang: 0 } }) === vang, 'núm mặc định mở ô 23');
  check('id LẠ (bản cài mới hơn) ⇒ con dấu y như vắng', dau({ hieuUngLa: { muc: 40 } }) === vang, 'id lạ vào con dấu mà không dựng mắt lọc nào');
  check('đổi MỘT núm ⇒ con dấu ĐỔI', dau({ thuNghiem: { heSo: 120 } }) !== vang, 'ô 23 không thấy núm');
  check(
    'hai giá trị của cùng núm ⇒ hai con dấu',
    dau({ thuNghiem: { heSo: 120 } }) !== dau({ thuNghiem: { heSo: 121 } }),
    'ô 23 kiểu boolean — xanh ở lần bật đầu rồi im lặng ở mọi lần chỉnh sau',
  );
  check(
    'hai núm khác nhau cùng giá trị ⇒ hai con dấu',
    dau({ thuNghiem: { nang: 20 } }) !== dau({ thuNghiem: { heSo: 120, nang: 0 } }),
    'hai núm lẫn giá trị của nhau',
  );
  check(
    'thứ tự khoá trong object KHÔNG đổi con dấu',
    dau({ thuNghiem: { heSo: 120, nang: -10 } }) === dau({ thuNghiem: { nang: -10, heSo: 120 } }),
    'con dấu đọc theo Object.keys',
  );
  check(
    'số ngoài dải bị kẹp CÙNG phép với argv (heSo 999 ≡ 150)',
    dau({ thuNghiem: { heSo: 999 } }) === dau({ thuNghiem: { heSo: 150 } }),
    'con dấu và argv chuẩn hoá khác nhau',
  );
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * S · BẢN DỌC BÁM MẶT (R06) — con dấu mang định danh bộ dò; rơi về giữa khung không phải «xong»
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * The bug: three different trajectories (detector edge 960/640/1280) plus one run with the engine absent gave four
 * different argv but ONE stamp; a clip cut while the engine was absent, after the engine came back, gave RENDER
 * CHANGED with 0 clips. This block rebuilds exactly those two bugs from post-yard data (identity per item — the yard
 * itself is guarded by `check:cut:reframe`) and requires: centre fallback → recovered ⇒ pending cut; detector
 * changed ⇒ pending; unchanged ⇒ reuse; batch without face tracking ⇒ identical to the pre-fix stamps.
 */
console.log('\n─── S · BẢN DỌC BÁM MẶT: định danh bộ dò trong con dấu (R06)');
{
  const BAM: RenderSettings = { ...DEFAULT_RENDER_SETTINGS, banDoc: 'bamMat' };
  const X = 'a1b2c3d4e5f60718'; // bộ dò engine đang chạy
  const Y = '0f1e2d3c4b5a6978'; // engine thay bản: model / mediapipe / hằng lấy mẫu khác
  const ID_X = dinhDanhBamMat(X);
  const ID_Y = dinhDanhBamMat(Y);
  const RONG = dinhDanhBamMat(null);
  const dauBam = (segs: VideoSegment[], st: RenderSettings, dd: (id: string) => string) => {
    const att = attachedAddInIds(segs);
    return Object.fromEntries(
      segs.map((s) => [s.id, segmentFingerprint(s, mergeOrderOf(s, segs), addInsDigestOf(s, att, [], []), st, dd(s.id))]),
    );
  };
  const cho = (dau: Record<string, string>, st: RenderSettings, hienTai: string) =>
    pendingSegments(BANG_17, dau, [], [], st, hienTai).map((c) => c.id);
  const sha = (v: unknown) => createHash('sha256').update(JSON.stringify(v)).digest('hex').slice(0, 16);

  // S1 · K15 — sha of the 17 stamps measured on the code BEFORE the fix. A batch without face tracking must
  // reproduce them byte for byte, whether or not a detector identity is passed.
  for (const [ten, st, shaHead] of [
    ['mặc định', DEFAULT_RENDER_SETTINGS, 'fb3e32b9043b935e'],
    ['nền mờ (cắt giữa CỐ Ý, không bộ dò)', { ...DEFAULT_RENDER_SETTINGS, banDoc: 'nenMo' }, 'f6ce072aeeb79ebe'],
    ['tắt', { ...DEFAULT_RENDER_SETTINGS, banDoc: 'tat' }, '1146d9cd290b3027'],
  ] as const) {
    const goc = dauCua(BANG_17, st);
    check(`S1 lô ${ten}: 17 con dấu trùng HEAD (sha ${shaHead})`, sha(goc) === shaHead, `sha ${sha(goc)}`);
    check(
      `S1 lô ${ten}: định danh bộ dò KHÔNG chạm con dấu, đổi X → Y không ai chờ`,
      JSON.stringify(dauBam(BANG_17, st, () => ID_X)) === JSON.stringify(goc) && cho(goc, st, ID_Y).length === 0,
      'ô bám mặt lọt ra ngoài lô bám mặt ⇒ cập nhật engine làm cả kho clip thường stale oan',
    );
  }

  // S2 · hình dạng: lô bám mặt thêm ĐÚNG một ô, sau ô 14, và ô ấy là định danh (dấu ngăn ô không lọt vào).
  const o = segmentFingerprint(BANG_17[0], undefined, addInsDigestOf(BANG_17[0], attachedAddInIds(BANG_17), [], []), BAM, ID_X).split('|');
  check(
    `S2 lô bám mặt: ${SO_O + 1} ô, ô áp chót là digest lô, ô cuối «bm=${ID_X}»`,
    o.length === SO_O + 1 && o.at(-2) === batchDigestOf(BAM) && o.at(-1) === `bm=${ID_X}`,
    `${o.length} ô · cuối [${o.slice(-2).join(' | ')}]`,
  );
  check(
    'S2 định danh engine hỏng hình (có «|», chữ hoa, quá ngắn) ⇒ coi như RỖNG',
    dinhDanhBamMat('ab|cd1234') === RONG && dinhDanhBamMat('A1B2C3D4E5F60718') === RONG && dinhDanhBamMat('abc') === RONG &&
      ID_X !== RONG && ID_X.endsWith(`@${X}`),
    `${dinhDanhBamMat('ab|cd1234')} · ${ID_X}`,
  );

  // S3 · F4a — lô cắt lúc engine vắng: sân ghi định danh RỖNG cho mọi item ngang.
  const vang = dauBam(BANG_17, BAM, dinhDanhDongDau(BANG_17.map((c) => ({ segmentId: c.id, dinhDanhBamMat: RONG })), RONG));
  check(
    'S3 engine vắng SUỐT phiên ⇒ 0 clip chờ (cắt lại cũng chỉ ra đúng file giữa khung)',
    cho(vang, BAM, RONG).length === 0,
    cho(vang, BAM, RONG).join(','),
  );
  check(
    'S3 engine sống lại trong phiên (phiên biết bộ dò X) ⇒ 17/17 clip rơi-về-giữa CHỜ cắt lại',
    cho(vang, BAM, ID_X).length === SO_CLIP,
    `${cho(vang, BAM, ID_X).length}/${SO_CLIP} — trước R06 con số này là 0 (bàn f4 P5)`,
  );
  check(
    'S3 PHÉP NGHỊCH: đóng định danh SỐNG (X) lên file rơi-về-giữa ⇒ 0 clip chờ — đúng lỗi F4a, nên hộp RENDER phải đóng định danh CỦA ITEM',
    cho(dauBam(BANG_17, BAM, () => ID_X), BAM, ID_X).length === 0,
    'phép nghịch không tái hiện được lỗi ⇒ S3 canh nhầm chỗ',
  );
  // Lô trộn, engine sống (phiên biết X): C1–C8 bám mặt xong · C9–C12 lỗi riêng clip (rơi về giữa) ·
  // C13–C17 clip dọc (sân không ghi trường ⇒ định danh phiên lúc đóng dấu).
  const tron = BANG_17.map((c, i) =>
    i < 8 ? { segmentId: c.id, dinhDanhBamMat: ID_X } : i < 12 ? { segmentId: c.id, dinhDanhBamMat: RONG } : { segmentId: c.id },
  );
  const dauTron = dauBam(BANG_17, BAM, dinhDanhDongDau(tron, ID_X));
  check(
    'S3 lô trộn (8 bám mặt · 4 lỗi riêng clip · 5 dọc), engine sống ⇒ ĐÚNG 4 clip lỗi chờ',
    cho(dauTron, BAM, ID_X).join(',') === 'C9,C10,C11,C12',
    cho(dauTron, BAM, ID_X).join(','),
  );
  // Nhóm gộp: một mảnh rơi về giữa ⇒ cả nhóm (một file) mang định danh rỗng — mọi thành viên chờ.
  const nhom = dinhDanhDongDau([{ segmentId: 'G1', pieces: [{ segmentId: 'C1' }, { segmentId: 'C2' }], dinhDanhBamMat: RONG }], ID_X);
  check('S3 nhóm gộp: định danh item nhóm đổ xuống TỪNG thành viên', nhom('C1') === RONG && nhom('C2') === RONG && nhom('C3') === ID_X,
    `${nhom('C1')} · ${nhom('C3')}`);

  // S4 · F4b — đổi bộ dò ⇒ chờ; không đổi ⇒ dùng lại.
  const dauX = dauBam(BANG_17, BAM, () => ID_X);
  check('S4 bộ dò không đổi ⇒ 0 clip chờ (dùng lại file)', cho(dauX, BAM, ID_X).length === 0, cho(dauX, BAM, ID_X).join(','));
  check('S4 engine thay bộ dò X → Y ⇒ 17/17 chờ', cho(dauX, BAM, ID_Y).length === SO_CLIP, `${cho(dauX, BAM, ID_Y).length}`);
  check(
    'S4 phần APP của định danh đổi (phiên bản quỹ đạo phía app) ⇒ 17/17 chờ',
    cho(dauX, BAM, `q999.00000000@${X}`).length === SO_CLIP,
    `${cho(dauX, BAM, `q999.00000000@${X}`).length}`,
  );
  check(
    'S4 ĐỐI CHỨNG DƯƠNG: đổi endTime 0,001 s một clip ⇒ đúng 1 chờ (máy chờ không mù)',
    pendingSegments(BANG_17.map((c, i) => (i === 0 ? { ...c, endTime: c.endTime + 0.001 } : c)), dauX, [], [], BAM, ID_X).length === 1,
    'máy chờ mù với chính ô thời gian — mọi phép «0 chờ» ở trên vô nghĩa',
  );
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * T · LỚP HIỆU CHỈNH MANG MẶT NẠ (A3, 25/09) — con dấu CŨ của bản cài 2.6 gặp chuỗi trộn ĐÃ SỬA
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Lỗi (`BAY-FAST-CUT.md` §C-73): tới bản cài 2.6, lớp hiệu chỉnh mang mặt nạ xuất `maskedmerge` với mặt nạ
 * `format=gray` trần ⇒ CẢ khung ra đen trắng. R10 (bản 2.7) sửa CHUỖI, nhưng tham số của lớp không đổi nên con dấu
 * cũng không đổi: file đen trắng trên đĩa được báo «không có gì đổi». Nay bản ghi lớp mang `mask=…@v2`.
 * The old stamp here is REAL: generated by the stamp functions of the 2.6 install tree (recorded in the fixture as
 * `cay`) on the tape `fixtures/conDauLopMatNaMau.ts`, never rebuilt by hand from the new stamp (that would be
 * circular). Requires:
 *   · đúng những clip có lớp mặt nạ THẬT SỰ dựng `maskedmerge` chờ render lại — không hơn (lớp tắt, độ mạnh 0,
 *     mặt nạ phủ trọn, logo mang mặt nạ, mặt nạ của chính clip, lớp ngoài thước), không kém (LUT, da, một lớp qua
 *     hai clip);
 *   · clip không bị ảnh hưởng trùng TỪNG BYTE con dấu 2.6; clip bị ảnh hưởng chỉ khác đúng hậu tố phiên bản;
 *   · render lại một lần là hết chờ (không stale mãi).
 * Khớp «hậu tố ⇔ argv thật có `maskedmerge` của lớp» do `check:cut:dieuchinh` (khối I) canh — gate này không nạp
 * đường xuất (xem đầu file).
 */
console.log('\n─── T · LỚP HIỆU CHỈNH MANG MẶT NẠ: con dấu bản 2.6 gặp chuỗi trộn đã sửa (A3)');
{
  const cu = JSON.parse(readFileSync(join(HERE, 'fixtures', 'con-dau-truoc-a3.json'), 'utf8')) as {
    cay: string;
    dau: Record<string, string>;
  };
  const ids = CLIP_A3.map((c) => c.id);
  const khongAnh = ids.filter((id) => !CLIP_BI_ANH_HUONG.includes(id));
  const att = attachedAddInIds(CLIP_A3);
  const moi: Record<string, string> = Object.fromEntries(
    CLIP_A3.map((s) => [
      s.id,
      segmentFingerprint(s, mergeOrderOf(s, CLIP_A3), addInsDigestOf(s, att, LOP_A3, []), DEFAULT_RENDER_SETTINGS),
    ]),
  );
  const cho = (dau: Record<string, string>) =>
    pendingSegments(CLIP_A3, dau, LOP_A3, [], DEFAULT_RENDER_SETTINGS).map((c) => c.id);

  // MẪU-SỐ-0: con dấu cũ đủ clip, đủ ô; đáp án khác rỗng và không phải cả băng (không thì «đúng tập» là vô nghĩa).
  check(
    `T0 con dấu cũ (cây ${cu.cay}) đủ ${ids.length} clip × ${SO_O} ô; đáp án ${CLIP_BI_ANH_HUONG.length}/${ids.length}`,
    cu.cay === '617d5f7b' &&
      ids.every((id) => typeof cu.dau[id] === 'string' && cu.dau[id].split('|').length === SO_O) &&
      CLIP_BI_ANH_HUONG.length > 0 && khongAnh.length > 0,
    `cây ${cu.cay} · thiếu ${ids.filter((id) => typeof cu.dau[id] !== 'string').join(',')}`,
  );
  check(
    'T0 con dấu cũ KHÔNG mang phiên bản ở ô mask= của lớp (đúng là dấu trước bản sửa)',
    CLIP_BI_ANH_HUONG.every((id) => /"mask=[^"]*"/.test(cu.dau[id]) && !/"mask=[^"]*@v\d+"/.test(cu.dau[id])),
    CLIP_BI_ANH_HUONG.map((id) => cu.dau[id].match(/"mask=[^"]*"/)?.[0] ?? '∅').join(' · '),
  );

  const choCu = cho(cu.dau);
  check(
    `T1 con dấu 2.6 ⇒ ĐÚNG ${CLIP_BI_ANH_HUONG.length} clip có lớp mặt nạ chờ render lại (${CLIP_BI_ANH_HUONG.join('·')})`,
    choCu.join(',') === CLIP_BI_ANH_HUONG.join(','),
    `chờ [${choCu.join(',')}] — rỗng nghĩa là file đen trắng được báo «không có gì đổi» (lỗi A3)`,
  );
  const lech = khongAnh.filter((id) => moi[id] !== cu.dau[id]);
  check(
    `T2 ${khongAnh.length} clip KHÔNG qua \`maskedmerge\` của lớp (lớp trơn · tắt · độ mạnh 0 · mặt nạ phủ trọn · logo mặt nạ · mặt nạ clip · lớp ngoài thước) ⇒ con dấu TRÙNG TỪNG BYTE bản 2.6`,
    lech.length === 0,
    `lệch: ${lech.join(',')} — clip không liên quan bị stale oan`,
  );
  const hauTo = `@v${PHIEN_BAN_TRON_MAT_NA_LOP}"`;
  const chiHauTo = CLIP_BI_ANH_HUONG.filter(
    (id) => moi[id] !== cu.dau[id] && moi[id].includes(hauTo) && moi[id].split(hauTo).join('"') === cu.dau[id],
  );
  check(
    `T3 clip bị ảnh hưởng: con dấu mới = con dấu 2.6 + ĐÚNG hậu tố «@v${PHIEN_BAN_TRON_MAT_NA_LOP}» ở ô mask= của lớp, không ô nào khác đổi`,
    PHIEN_BAN_TRON_MAT_NA_LOP >= 2 && chiHauTo.length === CLIP_BI_ANH_HUONG.length,
    `đạt ${chiHauTo.length}/${CLIP_BI_ANH_HUONG.length} · A1 mới: ${(moi.A1 ?? '').match(/"mask=[^"]*"/)?.[0] ?? '∅'}`,
  );
  const sauRender = { ...cu.dau, ...Object.fromEntries(choCu.map((id) => [id, moi[id]])) };
  check('T4 render lại đúng các clip ấy (đóng dấu mới) ⇒ 0 clip chờ — không stale mãi', cho(sauRender).length === 0, cho(sauRender).join(','));
  const doiMatNa = LOP_A3.map((o) => (o.id === 'M_ELIP' && o.matNa ? { ...o, matNa: { ...o.matNa, rong: 0.21 } } : o));
  const choDoi = pendingSegments(CLIP_A3, moi, doiMatNa, [], DEFAULT_RENDER_SETTINGS).map((c) => c.id);
  check(
    'T5 ĐỐI CHỨNG DƯƠNG: trên dấu mới, nhích bề rộng mặt nạ lớp của A1 0,20 → 0,21 ⇒ đúng A1 chờ (máy chờ không mù với ô mask=)',
    choDoi.join(',') === 'A1',
    choDoi.join(','),
  );
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * U · ĐỔI BYTE KHÔNG ĐỔI THAM SỐ (fix2, 26/09) — lớp hiệu chỉnh da > 50 (TAY-A5) · chữ «script» nhúng (TAY-A24)
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Hai công thức đổi mà tham số lớp đứng yên: mịn da của LỚP > 50 (cùng `doLoiCauTruc` với ô 19 `min4` của clip) và chữ
 * họ «script» vẽ bằng Dancing Script nhúng thay Snell. Mốc CHỈ cho đúng lớp ấy — lớp ≤ 50 và họ khác giữ ĐÚNG chuỗi cũ
 * (khối T canh con dấu thật 2.6 cho phần còn lại). Đối chứng: chuỗi cũ viết tay đúng khuôn trước bản sửa.
 */
console.log('\n─── U · LỚP DA > 50 · CHỮ «script» NHÚNG: mốc chỉ cho đúng lớp đổi byte (fix2)');
{
  const seg = {
    id: 'U1', tag: 'U1', rawFileName: 'U1.mp4', timelineStart: 0, startTime: 0, endTime: 8, isRetained: true,
    overlayIds: ['L'], musicIds: [],
  } as VideoSegment;
  const lopU = (ov: Partial<OverlayItem>) =>
    ({ id: 'L', startTime: 0, duration: 8, positionX: 50, positionY: 50, opacity: 1, ...ov }) as OverlayItem;
  const ghi = (ov: Partial<OverlayItem>) => addInsDigestOf(seg, attachedAddInIds([seg]), [lopU(ov)], []).overlays;
  const da = (min: number) => ghi({ type: 'adjust', da: { min } });
  check(
    'U1 lớp da mịn 80 ⇒ ô «da:min80deu0trang0@min4» (Q3); mịn 50 ⇒ ô y chuỗi cũ «da:min50deu0trang0» (không mốc)',
    da(80).includes('"da:min80deu0trang0@min4"') && da(50).includes('"da:min50deu0trang0"') && !da(50).includes('@min'),
    `${da(80)} · ${da(50)}`,
  );
  const chu = (fontFamily?: OverlayItem['fontFamily']) => ghi({ type: 'text', text: 'Phương', fontSize: 40, fontFamily });
  check(
    'U2 chữ «script» ⇒ ô họ «script@fn»; sans · serif · vắng ⇒ ô họ y chuỗi cũ',
    chu('script').includes('"script@fn"') && chu('serif').endsWith('"serif"]') && chu('sans').endsWith('"sans"]') &&
      chu(undefined).endsWith(',null]'),
    `${chu('script')} · ${chu('serif')}`,
  );
  const dauVoi = (ov: Partial<OverlayItem>) =>
    segmentFingerprint(seg, undefined, addInsDigestOf(seg, attachedAddInIds([seg]), [lopU(ov)], []), DEFAULT_RENDER_SETTINGS);
  const cho = (ov: Partial<OverlayItem>, dau: string) =>
    pendingSegments([seg], { U1: dau }, [lopU(ov)], [], DEFAULT_RENDER_SETTINGS).length;
  const cu = (ov: Partial<OverlayItem>) => dauVoi(ov).replace('@min4"', '"').replace('"script@fn"', '"script"');
  check(
    'U3 dấu khuôn cũ ⇒ lớp da 80 và chữ «script» CHỜ render lại; lớp da 40 và chữ serif KHÔNG chờ (không stale oan)',
    cho({ type: 'adjust', da: { min: 80 } }, cu({ type: 'adjust', da: { min: 80 } })) === 1 &&
      cho({ type: 'text', text: 'A', fontFamily: 'script' }, cu({ type: 'text', text: 'A', fontFamily: 'script' })) === 1 &&
      cho({ type: 'adjust', da: { min: 40 } }, cu({ type: 'adjust', da: { min: 40 } })) === 0 &&
      cho({ type: 'text', text: 'A', fontFamily: 'serif' }, cu({ type: 'text', text: 'A', fontFamily: 'serif' })) === 0,
    'số clip chờ lệch — mốc thiếu (file cũ báo «khớp») hoặc thừa (stale oan)',
  );
}

console.log('');
if (failed > 0) {
  console.log(`✗ CON DẤU CLIP THỦNG: ${failed} phép thử trượt (${passed} đạt).`);
  console.log(
    '  Đọc lại docs/WS-FAST-CUT.md (mục con dấu clip) trước khi sửa: ô 14 chỉ mang thiết lập ĐỔI\n' +
      '  BYTE file ra. Nhét cả RenderSettings vào là đổi thư mục ra cũng bắt cắt lại cả băng.',
  );
  process.exit(1);
}
console.log(
  `✓ Con dấu clip nhớ thiết lập toàn lô — ${passed} phép thử: ${SO_O} ô · ${SO_FILE_DOC} file đọc ` +
    `con dấu · ${TEN_TRUONG.length} cặp xanh/đỏ tự sinh cho từng trường RenderSettings · ô 11 khử ` +
    `ồn · ô 10 LUT màu (tên + cường độ) · ô 12 chống rung (nấc) · ô 15 fade tiếng (vào/ra) · ` +
    `ô 16 âm lượng clip (số, 1 = vắng) · ô 17 fade hình (vào/ra) · ô 18 chỉnh màu (chín núm, ` +
    `rỗng khi mọi núm 0) · ô 19 nhóm da (ba núm — mịn băm tên «min2» từ khi đổi nhân 05/09 —, rỗng khi cả ba 0) · chuyển cảnh trong roster nhóm · ` +
    `${Object.keys(SEGMENT_TRUONG_CON_DAU).length} trường VideoSegment đã khai cửa con dấu · lớp hiệu chỉnh mang mặt nạ ` +
    `@v${PHIEN_BAN_TRON_MAT_NA_LOP} (con dấu 2.6 ⇒ đúng ${CLIP_BI_ANH_HUONG.length}/${CLIP_A3.length} clip chờ).`,
);
