#!/usr/bin/env node
/**
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * NHỮNG CÁI CHỐT CỦA TẦNG RUST — gate `check:rust:khuon` (12/09, phát hiện C42 + C43; RK-05 24/09)
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 *
 * Gate này KHÔNG chữa hai món nợ dưới đây. Nó làm đúng một việc: **không cho chúng lớn thêm**.
 * Đó là hình thức trung thực duy nhất cho một món nợ đã đo được nhưng chưa tới lượt sửa — luật
 * kho «chỉ được siết, không được nới», và luật «ghi bẫy chưa phải đóng bẫy» đòi con số phải do
 * script sinh ra chứ không nằm trong một file .md.
 *
 * ──────────────────────────────────────────────────────────────────────────────────────────────
 * RK-01 + RK-03 · LỆNH TAURI ĐỒNG BỘ CÓ I/O ĐĨA ⇒ CHẠY TRÊN LUỒNG CHÍNH
 * ──────────────────────────────────────────────────────────────────────────────────────────────
 * Đọc thẳng mã sinh của macro (`tauri-macros-2.6.3/src/command/wrapper.rs`): lệnh khai `async fn`
 * đi qua `body_async` → `crate::async_runtime::spawn`; lệnh khai `fn` THUẦN đi qua `body_blocking`
 * sinh ra `let result = $path(args); kind.block(result, resolver);` — tức gọi INLINE trong thân
 * `on_message`. Trên macOS `on_message` chạy trong callback `WKURLSchemeHandler::start_task` của
 * wry (`wry-0.55.1/src/wkwebview/class/url_scheme_handler.rs`, không có dispatch nào), tức trên
 * LUỒNG CHÍNH. Một cú chặn dài ở đó là cả cửa sổ đứng hình, không spinner, không nút Huỷ.
 *
 * HAI THƯỚC, VÌ MỘT CÁI TRẦN CHỈ SO ĐƯỢC VỚI CHÍNH CÁI THƯỚC ĐÃ ĐO RA NÓ:
 *   · **RK-01 — thước MỘT TẦNG** (y bản cũ): chỉ nhìn thân CHÍNH lệnh. Trần 50 của bản 12/09 sáng
 *     đo bằng thước này; sau lượt gộp `kho_model` nó ra **23**, và trần hạ theo.
 *   · **RK-03 — thước ĐI THEO LỜI GỌI** (mới 12/09 chiều, chặt hơn hẳn): một lệnh chạm đĩa QUA
 *     một hàm khác của crate cũng bị kết tội, sâu tối đa 4 tầng. Nó sinh ra vì lượt gộp vừa dựng
 *     đúng cái bẫy ấy: `yolox_kho_san_sang` không còn chữ `fs::metadata` nào trong thân, nó gọi
 *     `kho_model::co_tren_dia`. Thước một tầng báo 23 — một con số ĐÚNG trên một thước MÙ. Thước
 *     mới báo **65**. Đây KHÔNG phải nới trần: hai chốt đo hai thứ, và cả hai chỉ được HẠ.
 *
 * ĐO ĐƯỢC GÌ, VÀ KHÔNG ĐO ĐƯỢC GÌ (12/09 chiều, bàn đo `rustc -O`, 9 lượt lấy trung vị, đối chứng
 * dương `sleep(120 ms)` → 128,5 ms trên cùng đồng hồ, đối chứng âm 1000 phép cộng → 0,000 ms):
 *   · `*_kho_san_sang` (1 `read_to_string` + 4 `metadata`) → **0,019 ms**
 *   · `*_dat_kho` (create_dir + thăm dò ghi + ghi atomic)  → **0,194 ms**
 *   · `*_mo_kho` (create_dir + spawn)                      → **1,326 ms**
 *   · `*_huy` KHI CÓ CON (`kill_group` + `kill` + `wait`)  → **131,636 ms ⟵ 7,9 KHUNG HÌNH**
 *   · `*_huy` khi chưa có con (chỉ cắm bia mộ)             → **0,000 ms**
 *
 * Ca `*_huy` KHÔNG cần một ổ SMB đã rớt để tái hiện — nó dài THEO THIẾT KẾ: `lenh::kill_group`
 * ngủ CỨNG 120 ms giữa TERM và KILL. Vì vậy 12/09 chiều đổi ĐÚNG bảy lệnh `*_huy` sang
 * `async` + `spawn_blocking` (`kho_model::huy_roi_luong`), không đổi 50 chữ ký một lượt: đó sẽ là
 * 50 cơ hội gây hồi quy để đổi lấy một thứ chưa ai đo được.
 *
 * **CÒN NỢ, KÈM SỐ:** ba phép trên đều dưới 16,7 ms (một khung 60 fps) — cái lớn nhất còn cách
 * ngưỡng 12 lần, cái nhỏ nhất 880 lần. Ca «kho trên ổ ngoài đã rớt» làm chúng dài thì **CHƯA
 * dựng lại được** trên máy đo (`mount | grep smb` rỗng), và luật kho nói chưa dựng lại được là
 * điều kiện DỪNG.
 *
 * ⚠️ BẪY ĐỌC ĐƯỢC TỪ BÀN ĐO: `kill_group` gửi tín hiệu cho `-pid`, nhưng chỗ spawn `curl` KHÔNG
 * gọi `.process_group(0)`, nên cả hai lượt `/bin/kill` trả «No such process» — 120 ms kia là một
 * giấc ngủ suông. **ĐÃ ĐÓNG 24/09 (HM-KT-01 mũi 1)**: curl đẻ qua `lenh_nhom`, dừng qua
 * `lenh::dung_nhom` (TERM nhóm → hỏi 5 ms → KILL → kiểm). Đo lại 20 lượt curl thật: `giet`
 * 133,0 ms → 7,6 ms trung vị; sd-cli huỷ trong pha nạp 134,4 ms → 7,6 ms. Bảng ④ ở trên là số
 * CŨ, giữ để thấy vì sao bảy lệnh `*_huy` đã sang `async` — vẫn đúng: dừng vẫn có thể chặn tới
 * 120 ms (con lờ TERM) + 250 ms (hạn kiểm).
 *
 * ──────────────────────────────────────────────────────────────────────────────────────────────
 * RK-02 · BẢY BẢN SAO CỦA CÙNG MỘT MÁY TẢI MODEL
 * ──────────────────────────────────────────────────────────────────────────────────────────────
 * `depth · esrgan · facerestore · gdino · sam · yolox` + phần tải của `sdcpp` MANG CÙNG một sự
 * thật «một model được tải, kiểm băm và công nhận thế nào» — đo 12/09 sáng: 81–85 % trùng nhau
 * sau khi chuẩn hoá tên riêng, và thân `*_dat_kho` của bốn họ trùng `yolox` TỪNG KÝ TỰ trừ chú
 * thích (`diff` ra 0 dòng lệch).
 *
 * **ĐÃ RÚT, 12/09 chiều (lệnh Boss):** máy tải nay sống MỘT LẦN ở `src/kho_model.rs`; bảy file họ
 * chỉ còn bảng `TRONG_SO`, hằng riêng, struct `Kho*` và vỏ lệnh. Đo lại: **7 bản sao → 1**, và
 * 4 595 dòng ở bảy file còn 3 120 (đã kể 648 dòng của `kho_model.rs`) — bớt 1 475 dòng.
 *
 * Trần nay là **1**: họ model thứ tám phải dùng máy CHUNG, không chép bản thứ hai.
 *
 * ──────────────────────────────────────────────────────────────────────────────────────────────
 * RK-04 · DÂY SINH TỬ CỦA ENGINE (§C-21 `docs/BAY-NATIVE.md`)
 * ──────────────────────────────────────────────────────────────────────────────────────────────
 * Engine Python chạy `--parent-watch` với stdin là một ỐNG mà tiến trình cha giữ đầu ghi: cha chết
 * kiểu gì (crash, `kill -9`) kernel cũng đóng ống, engine đọc được EOF và tự tắt. Thiếu MỘT trong
 * hai vế là engine 8–9 GB thành mồ côi giữ cổng. Hai chỗ spawn phải mang đủ cả hai: builder trong
 * `lib.rs` (`.args([… "server.serve" … "--parent-watch"])` + `.stdin(Stdio::piped())`) và
 * `scripts/dev.mjs` (`--parent-watch` + stdio `['pipe', …]`). Đọc mã đã bỏ chú thích.
 *
 * ──────────────────────────────────────────────────────────────────────────────────────────────
 * RK-05 · SPAWN KHÔNG NHÓM RIÊNG (HM-KT-01 · HM-AI-11, 24/09 — «một người trông tiến trình con»)
 * ──────────────────────────────────────────────────────────────────────────────────────────────
 * `lenh::dung_nhom` / `kill_group` chỉ với tới CHÁU khi con đứng đầu một nhóm riêng. Một `.spawn()`
 * không qua `lenh_nhom` (hay `process_group(0)`, hay một hàm dựng lệnh có nhóm như
 * `sdcpp::lenh_sd_cli`) là một chỗ cú Huỷ chỉ giết được con — đo 24/09 trên worker LaMa thật: giết
 * mỗi python thì encoder ffmpeg cháu sống thêm 343–396 ms ghi `.part`. Ba vế:
 *   · **RK-05 trần** — số spawn trần ngoài mã test. Đo 24/09: **10** (cut.rs ×4 · phude.rs ×2 ·
 *     waveform · watermark/dovung · download.rs curl cập nhật yt-dlp · minimax/download curl); cùng
 *     ngày, mũi 3 (mọi con của sổ `cut::Running` — cut.rs, phude.rs, waveform.rs — cộng
 *     watermark/dovung và curl cập nhật yt-dlp sang `lenh_nhom`) ⇒ **1** (minimax/download). CHỈ HẠ.
 *   · **RK-05 file đã chuyển** — `FILE_DA_CHUYEN` phải 0 spawn trần. Danh sách CHỈ ĐƯỢC THÊM.
 *   · **RK-05b** — lệnh `#[tauri::command]` ĐỒNG BỘ đi tới hàm dừng (`dung_nhom`/`kill_group`/
 *     `.dung()`, theo lời gọi ≤ 4 tầng): dừng CHẶN tới hạn TERM + hạn kiểm, tức chặn luồng chính
 *     (N-sexies-3). Chỉ đi theo lời gọi HÀM TỰ DO (không `self`) — bảng khớp theo TÊN nên đi
 *     theo method là trỏ oan (`chay(` closure → `ThoLama::chay`; `drop(guard)` → `Drop for ConNhom`).
 *     Đo 24/09: **1** — `watermark_cancel` (nợ có sẵn: trước lượt này nó đã `kill` + `wait` ngay
 *     trong thân; worker LaMa 45 MP mất 24–33 ms để kernel dọn). Mũi 3 cùng ngày: `watermark_cancel`
 *     và `cancel_cut` (ffmpeg 1080p ~14 ms trên luồng chính mỗi cú Huỷ) thành `async` +
 *     `spawn_blocking` ⇒ **0**. `minimax_cancel_download` chưa qua hàm dừng chung — RK-03 giữ nó. CHỈ HẠ.
 * Miễn trừ (mỗi dòng một lý do, bảng `MIEN_TRU_SPAWN`): `/usr/bin/open` bắn-rồi-quên; engine Python
 * ở `lib.rs` (dây stdin + `--parent-watch`, RK-04 — HM-KT-01 bước 6 giữ nó ngoài người trông).
 *
 * ──────────────────────────────────────────────────────────────────────────────────────────────
 * RK-06 · SPAWN SỐNG LÂU PHẢI VÀO SỔ TIẾN TRÌNH TRÊN ĐĨA (HM-KT-25)
 * ──────────────────────────────────────────────────────────────────────────────────────────────
 * App sập / Force Quit / `panic = "abort"` thì không có `RunEvent::Exit` nào dọn con. Đo 24/09 (cha
 * giả đẻ sidecar THẬT theo đúng cấu hình stdio rồi `kill -9` cha): curl tải model và ffmpeg xuất
 * clip SỐNG > 22 s (cả hai lờ SIGPIPE; ffmpeg xuất tiếp vào thư mục giao khách). Bản ghi trong
 * `appData/tien-trinh` là thứ DUY NHẤT cho lần mở sau biết con nào còn chạy. Chốt: mỗi hàm trong
 * `SPAWN_VAO_SO` phải còn tồn tại và thân còn `so_nhom::ghi(` (mã đã bỏ chú thích). Danh sách CHỈ
 * ĐƯỢC THÊM — đổi tên hàm thì sửa dòng, không xoá dòng.
 *
 * **RK-06b** (HM-KT-25 lượt 2) — RK-06 chỉ giữ những chỗ ĐÃ vào sổ; một spawn MỚI quên sổ
 * thì nó không thấy. Nên: MỌI `.spawn()` ngoài mã thử (trừ `MIEN_TRU_SPAWN`) phải nằm trong một hàm
 * (a) có `so_nhom::ghi(`, hoặc (b) trao con cho một cửa của `CUA_VAO_SO` (`ConNhom::nhan`,
 * `dang_ky_con`, `nhan_con`, `chay_va_theo_doi` — chuỗi cửa kiểm lại mỗi lượt), hoặc (c) có dòng
 * trong `KHONG_VAO_SO` kèm SỐ ĐO «app bị kill -9 thì con tự chết sau bao lâu». Dòng (c) không còn
 * khớp hàm nào đang spawn = đỏ (bảng không được giữ dòng chết để che một spawn mới cùng tên). Đo
 * lượt 2 (bàn đo cha giả `kill -9`, đối chứng dương là ffmpeg xuất clip — sống > 25 s): lượt đầu
 * của chốt này ĐỎ đúng 1 — curl cập nhật yt-dlp (`download.rs::update_ytdlp`) sống > 25 s sau cú
 * `kill -9`, ghi tiếp 1,2 → 30,7 MB — nay vào sổ. Hạt: theo HÀM, không theo từng spawn (probe ngắn
 * cùng hàm với một spawn đã vào sổ thì đi theo nó).
 *
 * ──────────────────────────────────────────────────────────────────────────────────────────────
 * ĐỐI CHỨNG ĐỎ — CHẠY MỖI LƯỢT, KHÔNG PHẢI MỘT LẦN LÚC DỰNG GATE
 * ──────────────────────────────────────────────────────────────────────────────────────────────
 * Một máy đếm hỏng cũng cho ra «không vượt trần». Nên trước khi nộp số, gate thả chính các bộ dò
 * của nó lên các mẩu mã GIẢ có đúng bệnh và đòi chúng bắt đúng số ca — không thừa, không thiếu:
 *   ① lệnh `fn` đồng bộ gọi thẳng `fs::read_to_string` (và lệnh `async` cùng việc phải đi qua);
 *   ② một file mang đủ BA dấu vân tay của máy tải (và một dấu vân tay thôi thì KHÔNG đủ kết tội);
 *   ③ lệnh chạm đĩa QUA MỘT LỜI GỌI — bẫy mà lượt gộp 12/09 vừa dựng lên, kèm đối chứng ÂM là
 *      một lệnh gọi hàm sạch;
 *   ③-bis hai thước phải KHÁC NHAU thật: thước một tầng phải BỎ QUA ca gián tiếp, nếu không hai
 *      chốt là một và trần 23 đang nói dối về thứ nó đo;
 *   ④ một `#[tauri::command]` nằm trong KHỐI CHÚ THÍCH không được đếm là lệnh, mà `"https://a//b"`
 *      trong chuỗi thì không được cắt cụt;
 *   ⑤ một builder spawn engine thiếu `--parent-watch` hoặc thiếu stdin piped phải bị bắt;
 *   ⑥ bộ dò spawn (RK-05) trên mẩu mã giả: bắt ĐÚNG hai spawn trần (chuỗi builder + biến `cmd`),
 *      tha ba spawn có nhóm (qua `lenh_nhom`, qua hàm dựng, qua `cmd.process_group(0)`), tha
 *      `open`, và KHÔNG đếm spawn trong `#[cfg(test)] mod` lẫn `#[cfg(all(test, …))] pub(crate) mod`
 *      (đồ nghề thử dùng chung); bộ dò RK-05b bắt đúng một lệnh đồng bộ.
 *   ⑦ bộ dò RK-06 trên mẩu mã giả: tha hàm CÓ `so_nhom::ghi(`, bắt hàm chỉ có chữ ấy trong CHÚ
 *      THÍCH, và bắt hàm đã biến mất — đúng hai ca, đúng tên.
 *   ⑧ bộ dò RK-06b trên mẩu mã giả: tha hàm có ghi sổ, hàm trao con qua cửa, hàm có dòng đã đo,
 *      `open`, spawn trong mod test; bắt hàm quên sổ và hàm chỉ có chữ ghi sổ trong CHÚ THÍCH; bắt
 *      dòng `KHONG_VAO_SO` đã chết — đúng ba ca, đúng tên.
 * Không bắt được ⇒ cả lượt bị vứt, không nộp con số nào.
 *
 * Chạy: node scripts/check-rust-khuon.mjs
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const GOC = join(APP, 'src-tauri', 'src');

/** TRẦN RK-01 — thước MỘT TẦNG. Đo 50 trước lượt gộp `kho_model`; trần đi theo số đo mới nhất.
 *  CHỈ ĐƯỢC HẠ, không bao giờ nâng. 24/09 22 → 21: `watermark_cancel` không còn `.wait()` trong
 *  thân (dời vào `watermark::giet_con`, HM-KT-01) — nợ KHÔNG đổi, RK-03 và RK-05b vẫn thấy nó.
 *  24/09 (HM-KT-01 mũi 3) 21 → 20: `cancel_cut` thành `async` + `spawn_blocking`. */
const TRAN_LENH_DONG_BO = 20;
/** TRẦN RK-03 — thước ĐI THEO LỜI GỌI (chặt hơn hẳn). CHỈ ĐƯỢC HẠ. 24/09 (HM-KT-01 mũi 3) 64 → 62:
 *  `cancel_cut` + `watermark_cancel` thành `async` + `spawn_blocking`. */
const TRAN_LENH_SAU = 62;
/** TRẦN RK-02 — số file mang máy tải model. CHỈ ĐƯỢC HẠ (rút mod chung), không bao giờ nâng. */
const TRAN_BAN_SAO = 1;
/** TRẦN RK-05 — số `.spawn()` KHÔNG nhóm riêng ngoài mã test. CHỈ ĐƯỢC HẠ. 24/09 mũi 3: 10 → 1
 *  (`cut.rs` ×4 · `phude.rs` ×2 · `waveform.rs` · `watermark/dovung.rs` · `download.rs` curl cập
 *  nhật yt-dlp sang `lenh_nhom`). Còn lại: `minimax/download.rs` curl — sổ riêng, gate
 *  `check:minimax:model-download` đối chiếu nguyên văn khối spawn. */
const TRAN_SPAWN_TRAN = 1;
/** RK-05 — file đã chuyển sang người trông: PHẢI 0 spawn trần. Danh sách CHỈ ĐƯỢC THÊM. */
const FILE_DA_CHUYEN = [
  'kho_model.rs', 'sdcpp.rs', 'watermark/lama.rs', 'minimax/bridge.rs',
  'cut.rs', 'phude.rs', 'waveform.rs', 'watermark/dovung.rs', 'download.rs',
];
/** TRẦN RK-05b — lệnh ĐỒNG BỘ đi tới hàm dừng tiến trình (chặn luồng chính). CHỈ ĐƯỢC HẠ. 24/09 mũi 3:
 *  1 → 0 (`watermark_cancel` thành `async` + `spawn_blocking`). */
const TRAN_LENH_DUNG_DONG_BO = 0;
/** RK-05 · miễn trừ — mỗi dòng một lý do. `cau` khớp CÂU spawn; `ham` khớp thân hàm bao nó. */
const MIEN_TRU_SPAWN = [
  { cau: /"\/usr\/bin\/open"/, ly_do: '`open` bắn-rồi-quên: nhờ LaunchServices rồi thoát ngay; thứ được mở không phải con của app' },
  { nhan: 'lib.rs', ham: /"server\.serve"/, ly_do: 'engine Python: dây stdin + `--parent-watch` (RK-04), HM-KT-01 bước 6 giữ ngoài người trông' },
];
/** RK-06 — chỗ spawn SỐNG LÂU đã vào sổ tiến trình trên đĩa: `[file, hàm, vì sao]`. CHỈ ĐƯỢC THÊM. */
const SPAWN_VAO_SO = [
  ['lenh.rs', 'nhan', '`ConNhom::nhan` — curl của bảy họ model (`kho_model`) + sd-cli'],
  ['cut.rs', 'spawn_and_track', 'ffmpeg xuất clip (+ phóng to MiniMax) — lờ SIGPIPE, xuất tiếp sau khi app chết'],
  ['cut.rs', 'do_am_luong_blocking', 'ffmpeg đo âm lượng cả băng'],
  ['cut.rs', 'quet_blocking', 'ffmpeg quét chuyển động cả băng'],
  ['phude.rs', 'chay_va_theo_doi', 'curl bộ nghe + whisper-cli — không có dòng nào ở RunEvent::Exit'],
  ['minimax/download.rs', 'tai_mot_file', 'curl gói model MiniMax (stdio null)'],
  ['download.rs', 'probe_url', 'yt-dlp đọc link'],
  ['download.rs', 'spawn_and_track', 'yt-dlp tải (+ ffmpeg cháu)'],
  ['download.rs', 'convert_neu_khong_xem_duoc', 'ffmpeg chuyển mã (stdio null)'],
  ['download.rs', 'update_ytdlp', 'curl cập nhật yt-dlp — --progress-bar vào ống, sống > 25 s sau kill -9 (RK-06b lượt đầu)'],
];
const GHI_SO = /\bso_nhom::ghi\s*\(/;
/** RK-06b — cửa vào sổ nhận `Child` từ hàm spawn: `[file, hàm, lời gọi ở chỗ spawn, dấu hiệu thân cửa
 *  phải còn]`. Chuỗi: `dang_ky_con` → `ConNhom::nhan` → `so_nhom::ghi`. */
const CUA_VAO_SO = [
  ['lenh.rs', 'nhan', 'ConNhom::nhan', GHI_SO],
  ['kho_model.rs', 'dang_ky_con', 'dang_ky_con', /\bConNhom::nhan\s*\(/],
  ['sdcpp.rs', 'nhan_con', 'nhan_con', /\bdang_ky_con\s*\(/],
  ['phude.rs', 'chay_va_theo_doi', 'chay_va_theo_doi', GHI_SO],
];
/** RK-06b — hàm spawn KHÔNG vào sổ: `[file, hàm, vì sao — SỐ ĐO]`. Bàn đo 24/09 (HM-KT-25 lượt 2): cha giả
 *  đẻ con với ĐÚNG argv + stdio + nhóm như hàm ấy, `kill -9` cha, hỏi kernel mỗi 5 ms (độ phân giải
 *  ~25 ms vì hỏi qua `ps`); đối chứng dương ffmpeg xuất clip sống > 25 s. Thêm dòng = phải có số đo.
 *  Thước: sổ dành cho con còn ĐỐT tài nguyên (CPU/GPU/mạng/đĩa) sau khi app chết. Con tự chết khi ghi
 *  vào ống đã gãy thì không cần sổ; con treo I/O thì đứng yên (như dòng `run_capture_within`) — cùng
 *  đúng cho ba dòng ffmpeg/worker đọc file bên dưới nếu nguồn nằm trên ổ mạng treo. */
const KHONG_VAO_SO = [
  ['cut.rs', 'run_capture_within', 'ffprobe/ffmpeg hỏi nhanh: tự xong ≤ 63 ms dù cha chết; ca nguồn treo (ổ mạng — dựng bằng FIFO) sống > 25 s nhưng đứng ở open(), trạng thái S, 0,0% CPU, không ghi file'],
  ['minimax/bridge.rs', 'ensure_started', 'sky-h3-bridge: EOF stdin = thoát (main.c §8.6) — đo lúc rảnh chết ≤ 31 ms; giữa generate: cờ huỷ + SIGPIPE ở event kế (đọc mã, chưa đo — không có model)'],
  ['watermark/dovung.rs', 'chay_lay_byte', 'ffmpeg rút MỘT khung ra ống stdout: tự xong/EPIPE ≤ 250 ms'],
  ['watermark/lama.rs', 'spawn', 'worker LaMa: BrokenPipe ở progress kế ⇒ tự dọn hai ffmpeg cháu + `.part` rồi thoát — worker ≤ 276 ms, cháu ≤ 68 ms, không để file'],
  ['waveform.rs', 'extract', 'ffmpeg đổ PCM ra ống stdout: EPIPE ≤ 29 ms'],
];
/** RK-06b — `moiSpawn` (đã có `tenHam`/`thanHam`) → `{ sot: spawn quên sổ, thua: dòng KHONG_VAO_SO chết }`. */
function spawnNgoaiSo(ds, khongVaoSo) {
  const cua = new RegExp(`${GHI_SO.source}|\\b(?:${CUA_VAO_SO.map(([, , goi]) => goi).join('|')})\\s*\\(`);
  const sot = [];
  const dung = new Set();
  for (const x of ds) {
    if (x.mienTru || cua.test(x.thanHam)) continue;
    const k = khongVaoSo.find(([f, h]) => f === x.nhan && h === x.tenHam);
    if (k) dung.add(k);
    else sot.push(x);
  }
  return { sot, thua: khongVaoSo.filter((k) => !dung.has(k)) };
}
/** RK-06 — `nguon` = [[nhan, src đã bỏ chú thích]] → các dòng của `ds` bị hỏng (mất hàm / mất ghi). */
function thieuSo(nguon, ds) {
  const ra = [];
  for (const [nhan, ten, lyDo] of ds) {
    const src = nguon.find(([n]) => n === nhan)?.[1];
    const ham = src ? moiHam(boModTest(src)).find((h) => h.ten === ten) : undefined;
    if (!ham) ra.push({ nhan, ten, lyDo, loi: 'không còn hàm này' });
    else if (!GHI_SO.test(ham.body)) ra.push({ nhan, ten, lyDo, loi: 'thân không còn `so_nhom::ghi(`' });
  }
  return ra;
}
/** RK-05b — dấu hiệu «đi tới hàm dừng tiến trình». */
const DUNG = [/\bdung_nhom\s*\(/, /\bkill_group\s*\(/, /\.dung\(\)/];

/* Dấu hiệu «chạm đĩa» trong thân một lệnh. Cố ý KHÔNG có `Command::new`/`spawn` — spawn một tiến
   trình con là việc rời tay, không chặn; cái chặn là `.wait()`, và nó có trong danh sách. */
const IO = [
  /\bfs::metadata\b/, /\bfs::read\b/, /\bfs::read_to_string\b/, /\bfs::write\b/, /\bfs::copy\b/,
  /\bfs::remove_file\b/, /\bfs::remove_dir_all\b/, /\bfs::rename\b/, /\bfs::create_dir(_all)?\b/,
  /\bread_dir\b/, /\.exists\(\)/, /\.is_file\(\)/, /\.is_dir\(\)/, /\.wait\(\)/,
  /\bFile::(open|create)\b/, /\bOpenOptions\b/,
];

/** Ba dấu vân tay của máy tải model — phải có ĐỦ CẢ BA mới tính là một bản sao. */
const VAN_TAY = [/\bbam_sha256\b/, /\.dangtai\b/, /\bfn dong_het\b/];

function moiFileRs(d, ra = []) {
  for (const ten of readdirSync(d)) {
    const p = join(d, ten);
    if (statSync(p).isDirectory()) moiFileRs(p, ra);
    else if (ten.endsWith('.rs')) ra.push(p);
  }
  return ra;
}

/**
 * BỎ CHÚ THÍCH DÒNG, GIỮ NGUYÊN CHUỖI (12/09 — vá một chỗ MÙ của chính bàn đo này).
 *
 * Bản trước chỉ bỏ `//` trong THÂN hàm, nên một câu văn xuôi như «một `#[tauri::command]` khai
 * `fn` chạy trên luồng chính» trong khối chú thích bị đếm là MỘT LỆNH THẬT — đo được: 178 lệnh
 * báo ra trong khi `grep` trên mã thật chỉ có 177, và con số phình thêm theo mỗi chú thích mới.
 * Một lệnh ma còn tệ hơn một con số sai: cửa `sig` nhảy tới hàm THẬT phía dưới, nên cùng một lệnh
 * bị đếm HAI lần, và nếu nó chạm đĩa thì trần bị ăn hai suất.
 *
 * Cắt thô bằng `/\/\/.*$/` thì `"https://…"` trong bảng trọng số mất đuôi — nên chỉ cắt khi số
 * dấu `"` đứng trước là CHẴN (tức đang ở ngoài chuỗi).
 */
function boChuThich(src) {
  return src
    .split('\n')
    .map((dong) => {
      let trongChuoi = false;
      for (let i = 0; i < dong.length; i += 1) {
        const c = dong[i];
        if (c === '\\') { i += 1; continue; }
        if (c === '"') { trongChuoi = !trongChuoi; continue; }
        if (!trongChuoi && c === '/' && dong[i + 1] === '/') return dong.slice(0, i);
      }
      return dong;
    })
    .join('\n');
}

/** Thân hàm bắt đầu ở dấu `{` chỉ số `i`, cắt bằng đếm ngoặc. */
function than(src, i) {
  let sau = 0;
  for (let k = i; k < src.length; k += 1) {
    if (src[k] === '{') sau += 1;
    else if (src[k] === '}') {
      sau -= 1;
      if (sau === 0) return src.slice(i, k + 1);
    }
  }
  return src.slice(i);
}

/**
 * MỌI hàm trong một file (không chỉ lệnh) → `{ ten, body }`.
 *
 * Vì sao cần: từ 12/09 bảy họ model gọi máy chung `kho_model::*`, nên một lệnh ĐỒNG BỘ chạm đĩa
 * không còn chứa chữ `fs::metadata` nào trong thân nó — nó gọi `kho_model::co_tren_dia`. Bàn đo
 * chỉ nhìn một tầng sẽ báo 25 thay vì con số thật, và một cái trần hạ trên một bàn đo mù còn tệ
 * hơn không hạ. Nên bộ dò đi THEO LỜI GỌI (xem `chamDiaSau`).
 */
function moiHam(src) {
  const ra = [];
  const re = /\b(?:pub\s+(?:\([^)]*\)\s*)?)?(?:async\s+)?fn\s+([A-Za-z0-9_]+)/g;
  let m;
  while ((m = re.exec(src))) {
    const mo = src.indexOf('{', m.index + m[0].length);
    if (mo < 0) continue;
    ra.push({ ten: m[1], body: than(src, mo) });
  }
  return ra;
}

/** Mọi lệnh `#[tauri::command]` trong một file nguồn (đã bỏ chú thích). */
function lenhTrong(src, nhan) {
  const ra = [];
  const re = /#\[tauri::command([^\]]*)\]/g;
  let m;
  while ((m = re.exec(src))) {
    const thuocTinh = m[1] ?? '';
    const sau = src.slice(m.index + m[0].length);
    const sig = sau.match(/^[\s\S]{0,400}?\b(pub\s+)?(async\s+)?fn\s+([A-Za-z0-9_]+)/);
    if (!sig) continue;
    const laAsync = Boolean(sig[2]) || /\basync\b/.test(thuocTinh);
    const mo = sau.indexOf('{', sig.index + sig[0].length);
    const body = mo < 0 ? '' : than(sau, mo);
    ra.push({
      nhan,
      ten: sig[3],
      dong: src.slice(0, m.index).split('\n').length,
      laAsync,
      body,
      coSpawnBlocking: /spawn_blocking/.test(body),
    });
  }
  return ra;
}

/**
 * MỘT THÂN HÀM CÓ CHẠM ĐĨA KHÔNG — kể cả khi nó chạm QUA một hàm khác của chính crate này.
 *
 * `bang` là bản đồ tên hàm → thân. Đi sâu tối đa `SAU_TOI_DA` tầng: đủ cho đường
 * `lệnh → kho_model::kho_dang_dung → fs::read_to_string`, và có chặn vòng lặp bằng `daXet`.
 * `spawn_blocking` ở BẤT KỲ tầng nào KHÔNG được coi là gỡ tội cho tầng trên: một `metadata` chạy
 * trước cú `spawn_blocking` vẫn chặn luồng chính. Chỉ thân của CHÍNH lệnh mới được gỡ tội, đúng
 * như bản trước — nới rộng chỗ này là nới ngưỡng.
 */
const SAU_TOI_DA = 4;
function chamDiaSau(body, bang, sau = 0, daXet = new Set()) {
  if (IO.some((r) => r.test(body))) return true;
  if (sau >= SAU_TOI_DA) return false;
  const goi = body.matchAll(/\b([A-Za-z0-9_]+)\s*\(/g);
  for (const g of goi) {
    const ten = g[1];
    if (daXet.has(ten) || !bang.has(ten)) continue;
    daXet.add(ten);
    if (chamDiaSau(bang.get(ten), bang, sau + 1, daXet)) return true;
  }
  return false;
}

function viPham(ds, bang) {
  return ds.filter((l) => !l.laAsync && !l.coSpawnBlocking && chamDiaSau(l.body, bang));
}

/**
 * BỘ DÒ MỘT TẦNG — Y NGUYÊN bản trước 12/09: chỉ nhìn thân CHÍNH lệnh, không đi theo lời gọi.
 *
 * Vì sao GIỮ nó song song với bộ dò mới: trần RK-01 = 50 được đo bằng bộ dò này, và một cái trần
 * chỉ so được với chính cái thước đã đo ra nó. Bỏ nó đi rồi đặt trần mới trên thước mới là **nới
 * ngưỡng bằng cách đổi thước** — thứ luật kho cấm. Nên: RK-01 giữ thước cũ và trần chỉ HẠ;
 * RK-03 là thước MỚI, chặt hơn, với trần riêng. Không chốt nào lỏng đi.
 */
function viPhamMotTang(ds) {
  return ds.filter((l) => !l.laAsync && !l.coSpawnBlocking && IO.some((r) => r.test(l.body)));
}

/* ══ ĐỐI CHỨNG ĐỎ ① — bộ dò lệnh có sống không ══════════════════════════════════════════════ */
const MA_GIA_XAU = `
#[tauri::command]
pub fn gia_dong_bo_cham_dia(app: AppHandle) -> String {
    std::fs::read_to_string("/tmp/x").unwrap_or_default()
}
#[tauri::command]
pub async fn gia_async_cham_dia(app: AppHandle) -> String {
    tauri::async_runtime::spawn_blocking(|| std::fs::read_to_string("/tmp/x")).await.unwrap().unwrap_or_default()
}
#[tauri::command]
pub fn gia_dong_bo_sach() -> u32 { 7 }
`;
const BANG_GIA_1 = new Map(moiHam(MA_GIA_XAU).map((h) => [h.ten, h.body]));
const doiChung1 = viPham(lenhTrong(boChuThich(MA_GIA_XAU), 'ĐỐI-CHỨNG'), BANG_GIA_1);
if (doiChung1.length !== 1 || doiChung1[0].ten !== 'gia_dong_bo_cham_dia') {
  console.error('✗ check:rust:khuon — ĐỐI CHỨNG ĐỎ ① TRƯỢT: bộ dò lệnh bắt được ' +
    `${doiChung1.length} ca (chờ đúng 1: gia_dong_bo_cham_dia). Bàn đo hỏng ⇒ vứt cả lượt.`);
  process.exit(1);
}

/* ══ ĐỐI CHỨNG ĐỎ ② — bộ dò bản sao có sống không ═══════════════════════════════════════════ */
const MA_GIA_BAN_SAO = 'fn bam_sha256(p: &Path) {} \n let part = format!("{ten}.dangtai");\n fn dong_het(l: &mut So) {}';
if (!VAN_TAY.every((r) => r.test(MA_GIA_BAN_SAO))) {
  console.error('✗ check:rust:khuon — ĐỐI CHỨNG ĐỎ ② TRƯỢT: ba dấu vân tay không khớp mẩu mã giả.');
  process.exit(1);
}
if (VAN_TAY.every((r) => r.test('fn bam_sha256(p: &Path) {}'))) {
  console.error('✗ check:rust:khuon — ĐỐI CHỨNG ĐỎ ② TRƯỢT: một dấu vân tay đã đủ kết tội ⇒ bộ dò quá rộng.');
  process.exit(1);
}

/* ══ ĐỐI CHỨNG ĐỎ ③ — bộ dò có ĐI THEO LỜI GỌI không (mới 12/09) ════════════════════════════
   Đây là bẫy mà lượt gộp `kho_model` vừa dựng lên: lệnh sạch trên bề mặt, đĩa nằm sau MỘT lời
   gọi. Bàn đo không bắt được ca này thì con số 25 là con số của một cái đồng hồ chờ. Kèm đối
   chứng ÂM ở cùng mẩu mã: một lệnh gọi hàm KHÔNG chạm đĩa phải đi qua sạch. */
const MA_GIA_GIAN_TIEP = `
fn doc_ho_no(p: &Path) -> String { std::fs::read_to_string(p).unwrap_or_default() }
fn dem_suong() -> u32 { 42 }
#[tauri::command]
pub fn gia_cham_dia_qua_ham(app: AppHandle) -> String { doc_ho_no(Path::new("/tmp/x")) }
#[tauri::command]
pub fn gia_sach_qua_ham() -> u32 { dem_suong() }
`;
const BANG_GIA_3 = new Map(moiHam(MA_GIA_GIAN_TIEP).map((h) => [h.ten, h.body]));
const doiChung3 = viPham(lenhTrong(boChuThich(MA_GIA_GIAN_TIEP), 'ĐỐI-CHỨNG'), BANG_GIA_3);
if (doiChung3.length !== 1 || doiChung3[0].ten !== 'gia_cham_dia_qua_ham') {
  console.error('✗ check:rust:khuon — ĐỐI CHỨNG ĐỎ ③ TRƯỢT: bộ dò bắt được ' +
    `${doiChung3.length} ca (chờ đúng 1: gia_cham_dia_qua_ham) ⇒ nó KHÔNG đi theo lời gọi, ` +
    'hoặc nó kết tội cả hàm sạch. Bàn đo mù ⇒ vứt cả lượt, không nộp con số nào.');
  process.exit(1);
}

/* ══ ĐỐI CHỨNG ĐỎ ③-bis — HAI THƯỚC PHẢI KHÁC NHAU THẬT ═════════════════════════════════════
   Nếu `viPhamMotTang` cũng bắt được ca gián tiếp thì hai chốt là một, và trần 23 đang nói dối về
   thứ nó đo. Đòi: thước một tầng BẮT ca trực tiếp và BỎ QUA ca gián tiếp. */
const motTangTrucTiep = viPhamMotTang(lenhTrong(boChuThich(MA_GIA_XAU), 'ĐỐI-CHỨNG'));
const motTangGianTiep = viPhamMotTang(lenhTrong(boChuThich(MA_GIA_GIAN_TIEP), 'ĐỐI-CHỨNG'));
if (motTangTrucTiep.length !== 1 || motTangGianTiep.length !== 0) {
  console.error('✗ check:rust:khuon — ĐỐI CHỨNG ĐỎ ③-bis TRƯỢT: thước một tầng bắt ' +
    `${motTangTrucTiep.length} ca trực tiếp (chờ 1) và ${motTangGianTiep.length} ca gián tiếp ` +
    '(chờ 0) ⇒ hai chốt không còn đo hai thứ khác nhau.');
  process.exit(1);
}

/* ══ ĐỐI CHỨNG ĐỎ ④ — bộ bỏ chú thích có giữ nguyên chuỗi không ═════════════════════════════ */
const MA_GIA_CHU_THICH = `
/// một \`#[tauri::command]\` khai \`fn\` chạy trên luồng chính — CÂU VĂN, không phải lệnh.
#[tauri::command]
pub fn gia_that(app: AppHandle) -> &'static str { "https://vi.du/a//b" }
`;
const sachGia = boChuThich(MA_GIA_CHU_THICH);
if (lenhTrong(sachGia, 'ĐỐI-CHỨNG').length !== 1) {
  console.error('✗ check:rust:khuon — ĐỐI CHỨNG ĐỎ ④ TRƯỢT: lệnh trong khối chú thích vẫn bị đếm.');
  process.exit(1);
}
if (!sachGia.includes('https://vi.du/a//b')) {
  console.error('✗ check:rust:khuon — ĐỐI CHỨNG ĐỎ ④ TRƯỢT: bộ bỏ chú thích cắt cả URL trong chuỗi.');
  process.exit(1);
}

/* ══ RK-04 · DÂY SINH TỬ — bộ đọc builder spawn engine ══════════════════════════════════════
   Trả về đoạn mã của CÂU LỆNH chứa `"server.serve"`: từ chữ `command` gần nhất phía trước tới dấu
   `;` kết câu. `null` = không thấy chỗ spawn (đổi tên module / đổi cấu trúc ⇒ sửa gate cùng lượt). */
function builderEngine(src) {
  const i = src.indexOf('"server.serve"');
  if (i < 0) return null;
  const dau = src.lastIndexOf('command', i);
  const cuoi = src.indexOf(';', i);
  return dau < 0 || cuoi < 0 ? null : src.slice(dau, cuoi);
}
const DAY_SINH_TU = (b) => b !== null && b.includes('"--parent-watch"') && /\.stdin\(\s*Stdio::piped\(\)\s*\)/.test(b);

/* ══ ĐỐI CHỨNG ĐỎ ⑤ — bộ đọc dây sinh tử có bắt được ca thiếu một vế không ═════════════════ */
{
  const du = 'command\n .args(["-m", "server.serve", "--parent-watch"])\n .stdin(Stdio::piped())\n .stdout(Stdio::piped());';
  const thieuCo = du.replace(', "--parent-watch"', '');
  const thieuOng = du.replace('.stdin(Stdio::piped())', '.stdin(Stdio::null())');
  if (!DAY_SINH_TU(builderEngine(du)) || DAY_SINH_TU(builderEngine(thieuCo)) || DAY_SINH_TU(builderEngine(thieuOng))) {
    console.error('✗ check:rust:khuon — ĐỐI CHỨNG ĐỎ ⑤ TRƯỢT: bộ đọc dây sinh tử không phân biệt đủ/thiếu vế.');
    process.exit(1);
  }
}

/* ══ RK-05 · BỘ DÒ SPAWN ════════════════════════════════════════════════════════════════════
   Làm việc trên mã ĐÃ bỏ chú thích. Khối `#[cfg(test)] mod …` / `#[cfg(all(test, …))] mod …` bị
   thay bằng khoảng trắng (giữ số dòng): phép thử được đẻ tiến trình trần để làm đối chứng. */
function boModTest(src) {
  // `pub(crate) mod thu` (đồ nghề thử dùng chung của `lenh.rs`, 24/09) cũng là mã thử.
  const re = /#\[cfg\((?:all\()?test\b[^\]]*\]\s*(?:pub(?:\([^)]*\))?\s+)?mod\s+\w+\s*\{/g;
  const cat = [];
  let m;
  while ((m = re.exec(src))) {
    const mo = src.indexOf('{', m.index + m[0].length - 1);
    cat.push([m.index, mo + than(src, mo).length]);
  }
  let ra = src;
  for (const [a, b] of cat.reverse()) ra = ra.slice(0, a) + ra.slice(a, b).replace(/[^\n]/g, ' ') + ra.slice(b);
  return ra;
}

/** Hàm dựng lệnh CÓ nhóm riêng: trả `Command` và thân có `process_group(0)` hoặc `lenh_nhom(`. */
function hamDungNhom(src) {
  const ra = new Set();
  const re = /\bfn\s+([A-Za-z0-9_]+)\s*(?:<[^>]*>)?\s*\([^)]*\)\s*->\s*(?:std::process::)?Command\s*\{/g;
  let m;
  while ((m = re.exec(src))) {
    const body = than(src, m.index + m[0].length - 1);
    if (/process_group\(\s*0\s*\)|\blenh_nhom\s*\(/.test(body)) ra.add(m[1]);
  }
  return ra;
}

/** Mọi `.spawn()` trong một file → `{ dong, cau, coNhom, mienTru }`. `dungNhom` = tên hàm dựng có
 *  nhóm của CẢ crate (một hàm dựng ở file này có thể được gọi từ file khác). */
function spawnTrong(srcGoc, nhan, dungNhom) {
  const src = boModTest(srcGoc);
  const ra = [];
  const tenDung = [...dungNhom, 'lenh_nhom'];
  const coDung = new RegExp(`\\b(?:${tenDung.join('|')})\\s*\\(|\\.process_group\\(\\s*0\\s*\\)`);
  let i = -1;
  while ((i = src.indexOf('.spawn()', i + 1)) >= 0) {
    // Đầu CÂU: `;` gần nhất, hoặc một `{`/`}` đứng cuối dòng (mở/đóng khối).
    let k = i - 1;
    for (; k >= 0; k -= 1) {
      const c = src[k];
      if (c === ';') break;
      if ((c === '{' || c === '}') && /^[ \t]*\n/.test(src.slice(k + 1, k + 40))) break;
    }
    const cau = src.slice(k + 1, i + 8);
    // Thân hàm bao quanh (tới chỗ spawn): cho ca `cmd.spawn()` dựng lệnh ở câu trước.
    let dauHam = -1;
    let tenHam = '';
    for (const m of src.slice(0, i).matchAll(/\bfn\s+([A-Za-z0-9_]+)/g)) {
      dauHam = m.index;
      tenHam = m[1];
    }
    const ham = dauHam < 0 ? '' : src.slice(dauHam, i);
    // Trọn thân hàm (RK-06b): lời ghi sổ đứng SAU chỗ spawn.
    const thanHam = dauHam < 0 ? '' : than(src, src.indexOf('{', dauHam));
    const bien = cau.match(/(?:^|[^.\w)])([A-Za-z_][A-Za-z0-9_]*)\s*\.spawn\(\)$/);
    let coNhom = coDung.test(cau);
    if (!coNhom && bien) {
      const v = bien[1];
      coNhom = new RegExp(`\\b${v}\\s*\\.process_group\\(\\s*0\\s*\\)`).test(ham)
        || new RegExp(`\\b${v}\\s*=\\s*(?:crate::lenh::)?(?:${tenDung.join('|')})\\s*\\(`).test(ham);
    }
    const mt = MIEN_TRU_SPAWN.find((x) => (!x.nhan || x.nhan === nhan)
      && (!x.cau || x.cau.test(cau)) && (!x.ham || x.ham.test(ham)));
    const gon = cau.replace(/\s+/g, ' ').trim();
    ra.push({ nhan, dong: src.slice(0, i).split('\n').length, ten: `«${gon.slice(0, 60)}»`, cau: gon, coNhom, mienTru: mt?.ly_do ?? null, tenHam, thanHam });
  }
  return ra;
}
const spawnTran = (ds) => ds.filter((x) => !x.coNhom && !x.mienTru);

function dungSau(body, bang, sau = 0, daXet = new Set()) {
  if (DUNG.some((r) => r.test(body))) return true;
  if (sau >= SAU_TOI_DA) return false;
  // CHỈ đi theo lời gọi HÀM TỰ DO (không có `.` đứng trước): bảng `bang` khớp theo TÊN, nên đi theo
  // `.spawn()`/`.kill()` là trỏ oan vào `ThoLama::spawn`/`ThoLama::kill` — đo 24/09: 24 lệnh bị kết
  // tội, 21 trong số đó là trỏ oan kiểu ấy. Lời gọi `.dung()` đã nằm thẳng trong `DUNG`.
  for (const g of body.matchAll(/(?<![.\w])([A-Za-z0-9_]+)\s*\(/g)) {
    const ten = g[1];
    if (daXet.has(ten) || !bang.has(ten)) continue;
    daXet.add(ten);
    if (dungSau(bang.get(ten), bang, sau + 1, daXet)) return true;
  }
  return false;
}
const lenhDungDongBo = (ds, bang) => ds.filter((l) => !l.laAsync && !l.coSpawnBlocking && dungSau(l.body, bang));

/** HÀM TỰ DO (không nhận `self`) → thân. Bộ dò RK-05b chỉ đi theo bảng này: một lời gọi trần
 *  `ten(` không thể trúng một method — mà bảng khớp theo TÊN thì `chay(` (closure ở `vongdoi.rs`)
 *  trỏ oan vào `ThoLama::chay`, `drop(guard)` trỏ oan vào `impl Drop for ConNhom`. */
function hamTuDo(src) {
  const ra = [];
  const re = /\bfn\s+([A-Za-z0-9_]+)\s*(?:<[^>]*>)?\s*\(([^)]*)\)/g;
  let m;
  while ((m = re.exec(src))) {
    if (/\bself\b/.test(m[2])) continue;
    const mo = src.indexOf('{', m.index + m[0].length);
    if (mo >= 0) ra.push({ ten: m[1], body: than(src, mo) });
  }
  return ra;
}

/* ══ ĐỐI CHỨNG ĐỎ ⑥ — bộ dò spawn (RK-05) và bộ dò lệnh-dừng-đồng-bộ (RK-05b) ═══════════════ */
{
  // Đường `open` ghép từ hai mảnh: viết liền thì `check:windows` bắt dòng mã GIẢ này là «đường Unix
  // nướng cứng» trong mã sản phẩm (đo 24/09). Bộ dò RK-05 chỉ nhìn chuỗi SAU khi ghép.
  const OPEN = '"/usr/' + 'bin/open"';
  const MA = `
fn a() { let c = lenh("/x").arg("y").spawn(); }
fn b() { let c = lenh_nhom("/x").spawn(); }
fn dung_lenh(p: &Path) -> Command { let mut c = lenh(p); c.process_group(0); c }
fn c() { let k = dung_lenh(&p).spawn(); }
fn d() { let mut cmd = lenh("/x"); cmd.process_group(0); let k = cmd.spawn(); }
fn e() { let mut cmd = lenh("/x"); let k = cmd.spawn(); }
fn f() { let _ = Command::new(${OPEN}).arg("x").spawn(); }
fn g(c: &mut Child) { dung_nhom(c, Duration::ZERO); }
#[tauri::command]
pub fn gia_huy_dong_bo() { g(&mut x) }
#[tauri::command]
pub async fn gia_huy_async() { g(&mut x) }
#[cfg(test)]
mod tests {
    fn t() { let c = lenh("/x").spawn(); }
}
#[cfg(all(test, unix))]
pub(crate) mod thu {
    pub fn de() { let c = lenh("/x").spawn(); }
}
`;
  const ds = spawnTrong(MA, 'ĐỐI-CHỨNG', hamDungNhom(MA));
  const tran = spawnTran(ds).map((x) => x.dong).join(',');
  const bang6 = new Map(hamTuDo(MA).map((h) => [h.ten, h.body]));
  const dd = lenhDungDongBo(lenhTrong(MA, 'ĐỐI-CHỨNG'), bang6);
  if (ds.length !== 6 || tran !== '2,7' || ds.filter((x) => x.mienTru).length !== 1
    || dd.length !== 1 || dd[0].ten !== 'gia_huy_dong_bo') {
    console.error('✗ check:rust:khuon — ĐỐI CHỨNG ĐỎ ⑥ TRƯỢT: bộ dò spawn thấy ' +
      `${ds.length} spawn (chờ 6, mod test không đếm), trần ở dòng [${tran}] (chờ 2,7), ` +
      `${ds.filter((x) => x.mienTru).length} miễn trừ (chờ 1); RK-05b bắt ${dd.map((l) => l.ten).join(',') || 'không gì'} ` +
      '(chờ đúng gia_huy_dong_bo). Bàn đo hỏng ⇒ vứt cả lượt.');
    process.exit(1);
  }
}

/* ══ ĐỐI CHỨNG ĐỎ ⑦ — bộ dò RK-06 (sổ tiến trình trên đĩa) ══════════════════════════════════ */
{
  const MA = boChuThich(`
fn co_so() { let c = lenh("/x").spawn(); let _ve = crate::so_nhom::ghi(&c, "x", ""); }
fn chi_chu_thich() { let c = lenh("/x").spawn(); // so_nhom::ghi(&c, "x", "")
}
#[cfg(test)]
mod tests {
    fn mat_ham() { let _ve = so_nhom::ghi(&c, "x", ""); }
}
`);
  const bat = thieuSo([['GIA.rs', MA]], [['GIA.rs', 'co_so', ''], ['GIA.rs', 'chi_chu_thich', ''], ['GIA.rs', 'mat_ham', '']])
    .map((x) => x.ten).join(',');
  if (bat !== 'chi_chu_thich,mat_ham') {
    console.error(`✗ check:rust:khuon — ĐỐI CHỨNG ĐỎ ⑦ TRƯỢT: bộ dò RK-06 bắt [${bat}] (chờ chi_chu_thich,mat_ham — ` +
      'hàm có ghi sổ phải được tha, chữ trong chú thích và hàm chỉ còn trong mod test không được tính). Bàn đo hỏng ⇒ vứt cả lượt.');
    process.exit(1);
  }
}

/* ══ ĐỐI CHỨNG ĐỎ ⑧ — bộ dò RK-06b (mọi spawn: vào sổ, hoặc có số đo) ═════════════════════════ */
{
  const OPEN = '"/usr/' + 'bin/open"'; // ghép hai mảnh — lý do ở ⑥
  const MA = boChuThich(`
fn co_ghi() { let c = lenh_nhom("/x").spawn()?; let _ve = crate::so_nhom::ghi(&c, "x", ""); c.wait(); }
fn qua_cua(led: &L) { let c = lenh_nhom("/x").spawn()?; dang_ky_con(led, "id", c, "tai-model", "")?; }
fn da_do() { let c = lenh_nhom("/x").spawn(); }
fn quen() { let c = lenh_nhom("/x").spawn(); }
fn chi_chu_thich() { let c = lenh_nhom("/x").spawn(); // so_nhom::ghi(&c, "x", "")
}
fn mo() { let _ = Command::new(${OPEN}).arg("x").spawn(); }
#[cfg(test)]
mod tests {
    fn t() { let c = lenh("/x").spawn(); }
}
`);
  const { sot, thua } = spawnNgoaiSo(spawnTrong(MA, 'GIA.rs', hamDungNhom(MA)), [['GIA.rs', 'da_do', ''], ['GIA.rs', 'khong_con', '']]);
  const bat = [...sot.map((x) => x.tenHam), ...thua.map(([, h]) => h)].join(',');
  if (bat !== 'quen,chi_chu_thich,khong_con') {
    console.error(`✗ check:rust:khuon — ĐỐI CHỨNG ĐỎ ⑧ TRƯỢT: bộ dò RK-06b bắt [${bat}] (chờ quen,chi_chu_thich,khong_con — ` +
      'hàm có ghi sổ / trao con qua cửa / có dòng đã đo / `open` / mod test phải được tha; hàm quên sổ, chữ ghi sổ trong chú ' +
      'thích và dòng bảng đã chết phải bị bắt). Bàn đo hỏng ⇒ vứt cả lượt.');
    process.exit(1);
  }
}

/* ══ ĐO THẬT ════════════════════════════════════════════════════════════════════════════════ */
const files = moiFileRs(GOC);
let tatCaLenh = [];
const bang = new Map();
const banSao = [];
const nguon = [];
const dungNhomCrate = new Set();
const bangTuDo = new Map();
for (const f of files) {
  const src = boChuThich(readFileSync(f, 'utf8'));
  const nhan = relative(GOC, f);
  nguon.push([nhan, src]);
  for (const t of hamDungNhom(boModTest(src))) dungNhomCrate.add(t);
  tatCaLenh = tatCaLenh.concat(lenhTrong(src, nhan));
  for (const h of moiHam(src)) if (!bang.has(h.ten)) bang.set(h.ten, h.body);
  for (const h of hamTuDo(src)) if (!bangTuDo.has(h.ten)) bangTuDo.set(h.ten, h.body);
  if (VAN_TAY.every((r) => r.test(src))) banSao.push(nhan);
}
const moiSpawn = nguon.flatMap(([nhan, src]) => spawnTrong(src, nhan, dungNhomCrate));

const xau = viPham(tatCaLenh, bang);
const xauMotTang = viPhamMotTang(tatCaLenh);
const dongBo = tatCaLenh.filter((l) => !l.laAsync).length;

const loi = [];
console.log(`  · ${tatCaLenh.length} lệnh #[tauri::command] · ${dongBo} khai \`fn\` đồng bộ`);

function chot(ma, ten, ds, tran, them) {
  if (ds.length > tran) {
    loi.push(`${ma}: ${ds.length} ${ten}, TRẦN là ${tran}. ` +
      `Danh sách: ${ds.map((l) => `${l.nhan}:${l.dong} ${l.ten}`).join(', ')}`);
    console.log(`  ✗ ${ma} — ${ds.length} ${ten} (trần ${tran})`);
  } else {
    const chu = ds.length < tran ? ' — HẠ ĐƯỢC TRẦN, sửa hằng trong file này' : '';
    console.log(`  ✓ ${ma} — ${ds.length}/${tran} ${ten}${chu}${them ?? ''}`);
  }
}

chot('RK-01', 'lệnh đồng bộ chạm đĩa (thước MỘT TẦNG)', xauMotTang, TRAN_LENH_DONG_BO);
chot('RK-03', 'lệnh đồng bộ chạm đĩa (thước ĐI THEO LỜI GỌI)', xau, TRAN_LENH_SAU);

if (banSao.length > TRAN_BAN_SAO) {
  loi.push(`RK-02: ${banSao.length} bản sao máy tải model, TRẦN là ${TRAN_BAN_SAO} — ${banSao.join(' · ')}. ` +
    'Họ model thứ tám phải dùng máy tải CHUNG (`kho_model.rs`), không chép bản thứ tám.');
  console.log(`  ✗ RK-02 — ${banSao.length} bản sao máy tải model (trần ${TRAN_BAN_SAO})`);
} else {
  const chu = banSao.length < TRAN_BAN_SAO ? ' — HẠ ĐƯỢC TRẦN, sửa hằng trong file này' : '';
  console.log(`  ✓ RK-02 — ${banSao.length}/${TRAN_BAN_SAO} bản sao máy tải model${chu} (${banSao.join(' · ')})`);
}

{
  const b = builderEngine(boChuThich(readFileSync(join(GOC, 'lib.rs'), 'utf8')));
  const dev = readFileSync(join(APP, 'scripts', 'dev.mjs'), 'utf8').replace(/^\s*\/\/.*$/gm, '');
  const iDev = dev.indexOf("'server.serve'");
  const cauDev = iDev < 0 ? '' : dev.slice(dev.lastIndexOf('run(', iDev), dev.indexOf(');', iDev));
  const devDu = cauDev.includes("'--parent-watch'") && /\[\s*'pipe'/.test(cauDev);
  if (DAY_SINH_TU(b) && devDu) {
    console.log('  ✓ RK-04 — engine spawn mang đủ `--parent-watch` + stdin piped ở lib.rs và dev.mjs');
  } else {
    loi.push(`RK-04: dây sinh tử thiếu vế — lib.rs ${b === null ? 'không thấy builder "server.serve"' : DAY_SINH_TU(b) ? 'đủ' : 'THIẾU'}` +
      ` · dev.mjs ${devDu ? 'đủ' : 'THIẾU'} (--parent-watch + stdin ống)`);
    console.log('  ✗ RK-04 — dây sinh tử của engine thiếu vế');
  }
}

{
  const tran = spawnTran(moiSpawn);
  const coNhom = moiSpawn.filter((x) => x.coNhom).length;
  const mien = moiSpawn.filter((x) => !x.coNhom && x.mienTru).length;
  chot('RK-05', `spawn KHÔNG nhóm riêng (${coNhom} có nhóm · ${mien} miễn trừ · ${moiSpawn.length} tổng)`,
    tran, TRAN_SPAWN_TRAN);
  const sot = tran.filter((x) => FILE_DA_CHUYEN.includes(x.nhan));
  const thieuFile = FILE_DA_CHUYEN.filter((f) => !nguon.some(([n]) => n === f));
  if (sot.length || thieuFile.length) {
    loi.push(`RK-05: file ĐÃ CHUYỂN sang người trông còn spawn trần — ${sot.map((x) => `${x.nhan}:${x.dong} «${x.cau.slice(0, 80)}»`).join(' · ')}` +
      (thieuFile.length ? ` · file trong FILE_DA_CHUYEN không còn tồn tại: ${thieuFile.join(', ')} (đổi tên thì sửa danh sách, không xoá dòng)` : '') +
      '. Đẻ qua `lenh::lenh_nhom` (hoặc một hàm dựng lệnh có `process_group(0)`).');
    console.log(`  ✗ RK-05 — ${sot.length} spawn trần trong file đã chuyển`);
  } else {
    console.log(`  ✓ RK-05 — ${FILE_DA_CHUYEN.length} file đã chuyển, 0 spawn trần (${FILE_DA_CHUYEN.join(' · ')})`);
  }
  chot('RK-05b', 'lệnh đồng bộ đi tới hàm dừng tiến trình', lenhDungDongBo(tatCaLenh, bangTuDo), TRAN_LENH_DUNG_DONG_BO);
}

{
  const hong = thieuSo(nguon, SPAWN_VAO_SO);
  if (hong.length) {
    loi.push(`RK-06: chỗ spawn sống lâu RƠI KHỎI sổ tiến trình trên đĩa — ${hong.map((x) => `${x.nhan}::${x.ten} (${x.loi}; ${x.lyDo})`).join(' · ')}. ` +
      'Gọi `crate::so_nhom::ghi(&child, loai, chi_tiet)` ngay sau spawn và giữ vé tới khi con xong (đổi tên hàm thì sửa SPAWN_VAO_SO, không xoá dòng).');
    console.log(`  ✗ RK-06 — ${hong.length}/${SPAWN_VAO_SO.length} chỗ spawn sống lâu rơi khỏi sổ tiến trình`);
  } else {
    console.log(`  ✓ RK-06 — ${SPAWN_VAO_SO.length}/${SPAWN_VAO_SO.length} chỗ spawn sống lâu có ghi sổ tiến trình trên đĩa`);
  }
}

{
  // Chuỗi cửa: mỗi cửa còn tồn tại và thân còn trao tiếp — không thì hàm spawn «qua cửa» thật ra rơi sổ.
  const gay = CUA_VAO_SO.filter(([nhan, ten, , dau]) => {
    const src = nguon.find(([n]) => n === nhan)?.[1];
    const ham = src ? moiHam(boModTest(src)).find((h) => h.ten === ten) : undefined;
    return !ham || !dau.test(ham.body);
  });
  const { sot, thua } = spawnNgoaiSo(moiSpawn, KHONG_VAO_SO);
  const tinh = moiSpawn.filter((x) => !x.mienTru).length;
  if (gay.length || sot.length || thua.length) {
    loi.push('RK-06b: spawn ngoài sổ tiến trình trên đĩa — ' + [
      ...sot.map((x) => `${x.nhan}:${x.dong} trong \`${x.tenHam}\` không ghi sổ, không trao con qua cửa nào, không có dòng đã đo`),
      ...thua.map(([f, h]) => `dòng KHONG_VAO_SO «${f}::${h}» không còn khớp hàm nào đang spawn — xoá dòng`),
      ...gay.map(([f, h]) => `cửa ${f}::${h} gãy (mất hàm hoặc thân không còn trao tiếp)`),
    ].join(' · ') + '. Spawn mới: `crate::so_nhom::ghi(&child, loai, chi_tiet)` ngay sau spawn (+ dòng SPAWN_VAO_SO, nhãn ' +
      '`NHAN_LOAI`), HOẶC đo «kill -9 app thì con chết sau bao lâu» rồi ghi số vào KHONG_VAO_SO.');
    console.log(`  ✗ RK-06b — ${sot.length} spawn quên sổ · ${thua.length} dòng đo đã chết · ${gay.length} cửa gãy`);
  } else {
    console.log(`  ✓ RK-06b — ${tinh}/${tinh} spawn (ngoài miễn trừ) vào sổ hoặc có số đo (${KHONG_VAO_SO.length} dòng đã đo · ${CUA_VAO_SO.length} cửa)`);
  }
}

if (loi.length) {
  console.error(`\n✗ check:rust:khuon ĐỎ — ${loi.length} chốt bị vượt:`);
  for (const d of loi) console.error(`  ${d}`);
  process.exit(1);
}
console.log(`✓ check:rust:khuon — 9 chốt · 9 đối chứng đỏ · ${files.length} file .rs`);
