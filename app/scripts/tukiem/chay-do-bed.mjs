#!/usr/bin/env node
/**
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * GATE `check:cut:bed:app` — DẢI TIẾNG TÁCH RA, ĐO TRONG WEBVIEW THẬT (mũi BED-APP, 04/09 tối)
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 *
 * VÌ SAO CÓ THÊM MỘT GATE NẶNG NỮA, TRONG KHI ĐÃ CÓ `check:cut:tachtieng` 134 PHÉP XANH.
 * Đại ca báo BA LẦN về cùng một vùng — «tách tiếng, kéo dải đi chỗ khác, bấm play thì tiếng vẫn
 * như chưa dời», và «phải bấm thêm nút unmute mới nghe». Ba lần ấy `check:cut:tachtieng` đều
 * XANH. Ba lần một gate xanh trong lúc bệnh còn nguyên KHÔNG phải bằng chứng mã đúng — nó là
 * bằng chứng gate ĐANG ĐO SAI CHỖ.
 *
 * Chỗ sai ấy có tên: gate cũ chạy trong **jsdom**, nơi `HTMLMediaElement.currentTime` là một Ô
 * NHỚ — gán xong đọc lại ra đúng số vừa gán, `readyState` do phép thử tự ép bằng 4, `play()`
 * không bao giờ bị từ chối, và không có một byte nào thật sự được đọc. Đường THẬT thì ngược
 * hẳn: bed tách ra trỏ vào CHÍNH file video qua `asset://` với `preload="metadata"`, nên gán
 * `currentTime` là một cú seek BẤT ĐỒNG BỘ, `play()` chạm chính sách autoplay, và WebKit có
 * quyền để đồng hồ đứng yên hàng trăm mili-giây sau khi đã bắn `playing`. Không cái nào trong
 * bốn cái ấy tồn tại trong jsdom, nên không cái nào từng bị đo.
 *
 * FILE NÀY LÀ CHỖ BỐN CÁI ẤY ĐƯỢC ĐO. Nó dùng lại NGUYÊN cơ chế `check:tukiem:app` (29/08):
 * `SKY_SELFTEST=1` ⇒ app không mở giao diện, nó lái webview `main` sang trang đo rồi nộp JSON
 * qua `tu_kiem_ket_qua`. Khác đúng một biến — `SKY_SELFTEST_TRANG` — trỏ trang đo vào CHÍNH
 * `index.html` của app, vì thứ phải đo là `VideoPlayer` THẬT + store THẬT (`src/cut/tukiem/
 * doBed.tsx`), không phải một `<video>` trần.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * FIXTURE PHẢI CÓ TIẾNG, VÀ PHẢI ĐỦ LỚN
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * · CÓ TIẾNG: `tachAmThanh` có CỬA 3 từ chối file không có luồng audio (`probe && !probe.audio`).
 *   Một fixture câm là gate xanh vì không có gì để đo — dạng nói dối tệ nhất. Video QA
 *   `Asset Use For Testing/__qa-demo.mov` KHÔNG có luồng audio, nên không dùng được ở đây;
 *   fixture được dựng tại chỗ bằng ffmpeg SIDECAR CỦA KHO (không phải ffmpeg của máy — cùng lẽ
 *   với `chay-tu-kiem.mjs`).
 * · ĐỦ LỚN + ĐỦ DÀI: cả món nợ nằm ở chỗ `<audio>` và `<video>` cùng đọc MỘT tài nguyên
 *   `asset://` nhiều trăm MB. Một fixture 6 giây nằm gọn trong cache của WebKit thì không tái
 *   hiện được cú khựng nào. 120 s · 1080p · 8 Mbps ≈ 120 MB là chỗ rẻ nhất còn giữ được hiện
 *   tượng (đo trên bản 232 MB: lệch đều −0,25 s; con số ngưỡng dưới lấy từ đó).
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO CÓ HAI ARM, VÀ VÌ SAO ARM NẶNG PHẢI CÓ ĐÚNG BA TÍNH CHẤT ẤY (05/09, mũi BED-NANG)
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * Arm `nhe` ở trên đo XANH ba lần trong lúc Đại ca vẫn báo bệnh. Đối chiếu với file THẬT Đại ca
 * dùng — 551 291 144 byte · 2:34,69 · H.264 Main **2160×3840** · **28 510 kb/s** · AAC LC 44,1
 * kHz — thì fixture ấy thiếu đúng ba thứ, và mỗi thứ là một cửa lỗi riêng:
 *
 *   ① KÍCH THƯỚC KHUNG 4K DỌC + BITRATE 28 Mbps. Bed tách ra trỏ vào CHÍNH file video, nên thẻ
 *      `<audio>` phải nuốt một luồng H.264 4K chỉ để lấy 200 kb/s tiếng. 1080p·8 Mbps là một
 *      bài dễ hơn ba lần rưỡi — nó không nói được gì về bài thật.
 *   ② `moov` NẰM Ở CUỐI FILE (KHÔNG faststart). Đây là chỗ arm cũ nói dối trắng trợn nhất: nó
 *      dựng bằng `-movflags +faststart`, tức bảng chỉ mục nằm ở đầu và `preload="metadata"` chỉ
 *      cần đọc byte đầu tiên. File thật của Đại ca có `moov` ở offset 551 158 740 — muốn biết
 *      file dài bao nhiêu, WebKit BẮT BUỘC phải nhảy tới cuối một file nửa GB. **Nếu `asset://`
 *      không phục vụ HTTP Range thì đúng ở đây nó gãy**, và triệu chứng là bed câm — đúng lời
 *      Đại ca. Một fixture faststart KHÔNG BAO GIỜ đi qua cửa ấy.
 *   ③ AAC 44,1 kHz (không phải 48 kHz). Rẻ, nhưng nó là cấu hình thật.
 *
 * Arm `nang` dựng đúng ba tính chất ấy: 60 s · 2160×3840 · 28 Mbps · AAC 44,1 kHz stereo ·
 * `moov` ở cuối ⇒ ~211 MB, mất ~14 s để ffmpeg sidecar đẻ ra. Nó KHÔNG được commit (đây là lý do
 * cả hai fixture đều bị xoá lúc xong, trừ khi gọi kèm `--giu`).
 *
 * DÙNG:
 *   SKY_APP_PATH="…/SKY Engine.app" node app/scripts/tukiem/chay-do-bed.mjs
 *   SKY_BED_BIN="…/target/debug/retouch-engine" node app/scripts/tukiem/chay-do-bed.mjs  (dev)
 *   … --giu   giữ lại sân tạm (fixture + JSON) để soi tay
 *
 * Mã thoát: 0 xanh · 1 có phép ✗ / người lái ném · 2 CHƯA ĐO — app không nộp kết quả (thoát sớm, treo tới hạn);
 * người lái in khám nghiệm (`khamNghiem`: mã/tín hiệu/thời gian sống, crash report, `log show` theo pid) ngay trước.
 */
import { spawn, spawnSync } from 'node:child_process';
import { closeSync, existsSync, mkdirSync, openSync, readSync, rmSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chanManHinhKhoa, docKetQua, kichHoatCuaSo, phiaTruoc } from './_manhinh.mjs';
import { chonBinary, giet, inBienNhan, khamNghiem, nhanNguoiChay, soHuu } from './_nguoilai.mjs';

chanManHinhKhoa('check:cut:bed:app'); // §L-13: màn khoá thì bản cài nộp kết quả RỖNG — dừng trước khi dựng gì

const APP_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const GIU = process.argv.includes('--giu');
/** `--giutieng=0|1` (sau 2.9): lật nút giữ đường tiếng (N72) cho cả lượt; vắng ⇒ mặc định bản phát hành. `0` là arm
 *  ĐỐI CHỨNG của bộ bù khởi động: đường tiếng nguội ⇒ bed khởi động trễ thật ⇒ phép «bộ bù còn sống» có kích thích. */
const GIU_TIENG = (() => { const a = process.argv.find((x) => x.startsWith('--giutieng=')); return a ? a.slice(11) !== '0' : null; })();

const FFMPEG = join(APP_DIR, 'src-tauri/binaries/ffmpeg-aarch64-apple-darwin');
const FFPROBE = join(APP_DIR, 'src-tauri/binaries/ffprobe-aarch64-apple-darwin');

/* `/private/tmp` chứ không `os.tmpdir()`: sổ quyền asset protocol (`tauri.conf.json →
   assetProtocol.scope`) khai `/private/tmp/**` TƯỜNG MINH. `$TEMP` cũng có trong sổ, nhưng nó
   phụ thuộc `TMPDIR` của tiến trình — một biến mà `open`, launchd và shell mỗi bên hiểu một
   kiểu. Một fixture ngoài scope là `asset://` trả 403, và triệu chứng của nó (bed câm) TRÔNG
   GIỐNG HỆT chính cái bệnh đang đi tìm. Không được để phép đo có cửa nói dối ấy. */
const SAN = '/private/tmp/sky-bed-do-gate';

/** Hạn của người gọi. Kịch bản đo mất ~28 s (4 pha: 2,5 + 4 + 4 + 15 s) + nạp app. */
const HAN_GIAY = Number(process.env.SKY_BED_TIMEOUT_S || 150);

/**
 * NGƯỠNG, VÀ TỪNG CON SỐ ĐẾN TỪ MỘT PHÉP ĐO THẬT (bản 232 MB, WKWebView, 6 lượt chạy).
 *
 * `LECH_TOI_DA` — bed chạy sau hình bao nhiêu thì còn chấp nhận được. ĐO ĐƯỢC: trung vị −0,13
 * đến −0,34 s tuỳ lượt, nhịp 1,00× (không lớn dần). 0,60 s cho đủ chỗ cho một máy đang bận mà
 * vẫn ĐỎ ngay khi sai số gấp đôi cái đang có — và xa hẳn ngưỡng «chưa dời» ở dưới.
 *
 * `KHONG_DOI_TOI_THIEU` — cú kéo 12 giây mà bed vẫn đọc chỗ cũ thì `bedCt` lệch ~12 s. Đòi > 2 s
 * là đòi một khoảng KHÔNG THỂ nhầm với sai số khởi động, tức phép này chỉ đỏ khi cú kéo thật sự
 * bị bỏ qua — đúng lời Đại ca, không phải một biến thể nhẹ hơn của nó.
 *
 * `LON_DAN_TOI_DA` — sai số phải ĐỨNG YÊN, không lớn dần. Đo trên lượt 15 giây: |lệch| đầu và
 * cuối chênh nhau ≤ 0,04 s. 0,25 s là trần rộng gấp sáu, nhưng vẫn bắt được một bed trôi.
 */
const LECH_TOI_DA = 0.6;
const KHONG_DOI_TOI_THIEU = 2;
const LON_DAN_TOI_DA = 0.25;

/**
 * `LECH_SAU_HOC_TOI_DA` — BED ĐÃ ĐƯỢC BÙ XONG CHƯA.
 *
 * `LECH_TOI_DA` ở trên hỏi «bed có lạc không» (0,6 s). Nó KHÔNG hỏi được câu thứ hai, và đó là
 * chỗ bệnh «bộ học bù một phần ba» sống suốt bốn ngày: bed lệch đều −0,22 s ở CẢ BỐN pha, xanh trọn vẹn dưới 0,6 s, trong
 * khi bộ học `AUDIO_START_LEAD_*` đáng lẽ phải kéo con số ấy về gần 0 sau vài lượt khởi động.
 * Một cổng chỉ biết «chưa lạc» là một cổng mù trước một bộ bù đã chết.
 *
 * ĐO ĐƯỢC trên `.app` 2.9 (mã TRƯỚC bản sửa bộ học), bốn pha liên tiếp cùng một phiên: lệch trung vị
 * −0,224 · −0,209 · −0,227 · −0,225 s. Bốn con số gần như bằng nhau chứng minh nó đỏ vì BỆNH chứ
 * không vì nhiễu.
 *
 * HAI CON SỐ, VÀ CON SỐ QUAN TRỌNG HƠN LÀ `LEAD_TOI_THIEU`.
 *
 * `LEAD_TOI_THIEU` — pha `chay-dai` (lượt khởi động THỨ TƯ) phải chạy với một `lead` ĐÁNG KỂ.
 * Đây là phép đo THẲNG vào cái bệnh ấy làm hỏng, và nó là phép ổn định nhất trong cả gate vì `lead`
 * là trung bình cộng dồn qua bốn lượt chứ không phải một lần đo. ĐO ĐƯỢC 08/09 trong WKWebView
 * thật, cùng một máy, cùng một buổi, chạy XEN KẼ hai bản để loại nhiễu máy, cả hai arm:
 *   · bản MỘT MẪU (trước sửa): lead 0,055 · 0,074 · 0,086 s — và có lượt còn ĐI LÙI
 *     (0,098 → 0,056 → 0,031 qua ba lượt liên tiếp);
 *   · bản CỬA SỔ  (sau sửa):   lead 0,313 · 0,333 s.
 * 0,15 s nằm giữa hai đám ấy, cách đám dưới 1,7 lần và đám trên 2,0 lần.
 *
 * `LECH_SAU_HOC_TOI_DA` — hệ quả tai người nghe được: sai số còn lại sau khi đã bù. ĐO ĐƯỢC ở
 * pha `chay-dai`: trước sửa 0,299 (nặng) · 0,349 (nhẹ); sau sửa 0,099 (nặng) · 0,106 (nhẹ).
 * 0,18 nằm giữa hai đám, cách mỗi bên khoảng 1,7 lần.
 *
 * VÌ SAO KHÔNG PHẢI 0,10 — nói thẳng, vì đây là chỗ dễ tự lừa nhất. Bản kế hoạch đoán 0,10 khi
 * tưởng độ trễ spin-up D là một HẰNG SỐ ~0,22 s. Đo ra thì KHÔNG: cùng một bed, cùng một phiên,
 * D của từng lượt khởi động đọc ra 0,04 · 0,20 · 0,29 · 0,32 · 0,34 · 0,40 s — chính file
 * `VideoPlayer.tsx` đã ghi cùng chuyện từ 31/08 («182 ms rồi 252 ms ở hai lượt liên tiếp»). Một
 * bộ đoán-trước-từ-quá-khứ KHÔNG THỂ bám sát hơn cái độ tản của chính đại lượng nó đoán; đòi
 * 0,10 là đòi một điều bất khả, và một ngưỡng bất khả thì hoặc bị nới dần, hoặc bị bỏ qua. Ngưỡng
 * ở đây canh SỰ THOÁI HOÁ (bộ bù chết lần nữa), KHÔNG phải canh «tai nghe có khớp không» — câu
 * ấy thuộc §L-10 và phải do tai Boss trả lời.
 *
 * KHÔNG ĐƯỢC NỚI HAI CON SỐ NÀY ĐỂ LẤY MÀU XANH. Đã thử một đường nới rồi bỏ, ghi lại kẻo người
 * sau thử lại: nới cửa sổ đo 800 → 1500 ms KHÔNG đổi gì (arm nặng 0,147 → 0,145 s), tức cửa sổ
 * không phải chỗ nghẽn. Đỏ ở đây thì sửa bộ ước lượng, không sửa dòng dưới.
 */
const LEAD_TOI_THIEU = 0.15;
const LECH_SAU_HOC_TOI_DA = 0.18;
/** Tỉ lệ mốc phải thật sự đang chạy. Không đòi 100%: mốc đầu mỗi pha chụp lúc còn `paused`. */
const TI_LE_CHAY = 0.9;

/**
 * `SEEKABLE_HUT_TOI_DA` — `seekable` của thẻ `<audio>` được phép ngắn hơn file bao nhiêu giây.
 *
 * VÌ SAO PHÉP NÀY ĐÁNG MỘT NGƯỠNG RIÊNG. Nó là cầu chì chống thoái hoá cho giả thuyết đắt nhất
 * mũi 05/09 đã đi kiểm: «`asset://` không phục vụ HTTP Range». Nếu một hôm nào đó nó thành thật
 * — Tauri đổi handler, hay ai đó tự viết một handler mới — thì `seekable` co lại (rỗng, hay chỉ
 * còn khúc đã tải), mọi cú `currentTime =` thành vô ích, và bed câm. ĐO ĐƯỢC hôm nay trên cả ba
 * nguồn (122 MB · 211 MB · 551 MB thật): `seekable` phủ TRỌN file ở MỌI mốc, hụt ≤ 0,03 s so với
 * độ dài ffprobe. 1,5 s là trần rộng gấp năm mươi lần cái hụt thật, nhưng nó ĐỎ ngay khi Range
 * chết — vì lúc ấy con số không hụt một giây, nó hụt cả file.
 */
const SEEKABLE_HUT_TOI_DA = 1.5;

/**
 * `DO_SAN_TOI_DA` — kéo dải lúc ĐANG DỪNG rồi đặt playhead vào giữa dải thì bed phải ĐỖ SẴN
 * đúng chỗ mới, TRƯỚC khi ai bấm play (the effect «đỗ sẵn bed khi transport đang DỪNG»).
 * ĐO ĐƯỢC: lệch 0,107 s (arm nặng 4K) và 0,082–0,116 s (các nguồn khác). 0,25 s là trần gấp
 * đôi, và vẫn cách xa 2 s của `KHONG_DOI_TOI_THIEU` — hai phép nói hai chuyện khác nhau.
 */
const DO_SAN_TOI_DA = 0.25;

function chet(msg) {
  throw new Error(msg);
}

function ff(args, ten) {
  const r = spawnSync(FFMPEG, args, { encoding: 'utf8' });
  if (r.status !== 0) chet(`ffmpeg hỏng khi dựng ${ten}: ${r.stderr || r.error}`);
}

/**
 * HAI ARM. Xem khối đầu file cho vì sao arm `nang` phải là 4K dọc · 28 Mbps · `moov` Ở CUỐI.
 * `ten` cũng là tên file, nên hai arm không bao giờ giẫm lên nhau trong sân tạm.
 */
const ARM = [
  {
    ten: 'nhe',
    nhan: 'NHẸ — 120 s · 1920×1080 · 8 Mbps · AAC 48 kHz · moov ở ĐẦU (faststart) ≈ 122 MB',
    args: [
      '-f', 'lavfi', '-i', 'testsrc2=s=1920x1080:r=30:d=120',
      '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000:duration=120',
      '-c:v', 'h264_videotoolbox', '-b:v', '8M', '-pix_fmt', 'yuv420p', '-g', '60',
      '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', '-t', '120',
    ],
  },
  {
    ten: 'nang',
    nhan: 'NẶNG — 60 s · 2160×3840 · 28 Mbps · AAC 44,1 kHz · moov Ở CUỐI ≈ 211 MB',
    args: [
      '-f', 'lavfi', '-i', 'testsrc2=s=2160x3840:r=30:d=60',
      '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=44100:duration=60',
      '-c:v', 'h264_videotoolbox', '-profile:v', 'main', '-b:v', '28M', '-pix_fmt', 'yuv420p',
      '-g', '60', '-c:a', 'aac', '-ar', '44100', '-ac', '2', '-b:a', '192k', '-t', '60',
      // CỐ Ý KHÔNG `+faststart`: `moov` phải nằm ở CUỐI, xem ② ở khối đầu file.
    ],
  },
];

/**
 * ARM THỨ BA — CHÍNH FILE CỦA ĐẠI CA, và chỉ khi nó có mặt (mũi TÁCH-THẬT, 05/09).
 *
 * `SKY_BED_FILE_THAT=/…/BCPP_….mp4 node app/scripts/tukiem/chay-do-bed.mjs`
 *
 * VÌ SAO KHÔNG GHIM CỨNG ĐƯỜNG DẪN. File ấy chỉ có trên máy Đại ca; ghim vào gate là gate ĐỎ
 * trên mọi máy khác vì một lý do không phải lỗi — đúng thứ làm người ta bắt đầu bỏ qua màu đỏ.
 * Hai arm dựng-tại-chỗ ở trên là hợp đồng thường ngày; arm này là lượt NGHIỆM THU, bật bằng tay.
 *
 * Nó KHÔNG dùng `dungFixture` (không dựng gì, không xoá gì — đây là file gốc của người dùng, và
 * `--giu` hay không thì nó cũng tuyệt đối không được đụng tới).
 */
const FILE_THAT = process.env.SKY_BED_FILE_THAT;
if (FILE_THAT) {
  if (!existsSync(FILE_THAT)) chet(`SKY_BED_FILE_THAT trỏ vào một file không có: ${FILE_THAT}`);
  ARM.push({
    ten: 'that',
    nhan: `THẬT — ${FILE_THAT} (${(statSync(FILE_THAT).size / 1e6).toFixed(1)} MB)`,
    fileCoSan: FILE_THAT,
  });
}

/** Dựng (hoặc dùng lại) fixture của một arm; trả về đường dẫn. */
function dungFixture(arm) {
  // Arm NGHIỆM THU: file có sẵn của người dùng — không dựng, không kiểm moov, không xoá.
  if (arm.fileCoSan) return arm.fileCoSan;
  const dich = join(SAN, `fixture-${arm.ten}.mp4`);
  if (!existsSync(dich)) ff(['-y', '-hide_banner', '-loglevel', 'error', ...arm.args, dich], dich);
  // ĐỐI CHỨNG: fixture PHẢI có luồng audio, không thì `tachAmThanh` từ chối ở CỬA 3 và cả bảng
  // số nói về một app không làm gì cả.
  const r = spawnSync(FFPROBE, ['-v', 'error', '-select_streams', 'a:0', '-show_entries',
    'stream=codec_type', '-of', 'csv=p=0', dich], { encoding: 'utf8' });
  if (!String(r.stdout).includes('audio')) chet(`fixture ${dich} KHÔNG có luồng audio`);
  // ĐỐI CHỨNG THỨ HAI, chỉ cho arm nặng: `moov` PHẢI ở cuối. Một ffmpeg đời sau tự bật
  // faststart là arm nặng lặng lẽ thành arm nhẹ — đúng kiểu nói dối gate này sinh ra để chặn.
  if (arm.ten === 'nang') {
    const nho = spawnSync(FFPROBE, ['-v', 'error', '-show_entries', 'format=duration',
      '-of', 'csv=p=0', dich], { encoding: 'utf8' });
    if (!Number(nho.stdout)) chet(`fixture ${dich} không đọc được độ dài`);
    if (viTriMoov(dich) < 0.5) chet(`fixture nặng ${dich} có moov Ở ĐẦU — mất cả lý do tồn tại của arm này`);
  }
  return dich;
}

/**
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * BED CÓ THẬT SỰ MỞ LOA KHÔNG — PHÉP DUY NHẤT NHÌN XUỐNG DƯỚI TẦNG DOM (05/09, mũi BED-NANG)
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * Ba mươi tám phép ở dưới đều đọc trạng thái DOM: `muted=false`, `volume=1`, `readyState=4`,
 * `currentTime` nhích đều 1,00×. KHÔNG phép nào trong số ấy chứng minh có một mẫu ra tới loa.
 * Đại ca nói KHÔNG NGHE GÌ; bảng số nói `audible=true`. Hai câu ấy CÙNG ĐÚNG ĐƯỢC nếu chỗ hỏng
 * nằm dưới tầng DOM — và đúng chỗ mù ấy là chỗ ba lần báo bệnh lọt qua.
 *
 * Đường nhìn xuống: `webkitAudioDecodedByteCount` đã bị WebKit đời nay gỡ (đo được: `null` ở
 * 100% mốc), và Web Audio thì không dùng được — `asset://` không kèm `crossorigin` nên
 * `createMediaElementSource` chỉ trả về im lặng, tức nó KHÔNG phân biệt được hai ca. Còn lại
 * đúng một đường sạch: **hỏi chính macOS**. Khi một tiến trình mở đường ra loa, `coreaudiod`
 * giữ một `PreventUserIdleSystemSleep` mang tên `com.apple.audio.<thiết bị>.context.…`. Đo
 * được hôm nay: một ngữ cảnh MỚI mọc ra 2,5 s sau khi app chạy, sống 28 s (đúng độ dài kịch
 * bản), rồi biến mất khi app thoát.
 *
 * PHÉP LÀ «MỌC THÊM MỘT ID MỚI», KHÔNG PHẢI «CÓ NGỮ CẢNH NÀO ĐÓ». Máy làm việc thật gần như
 * không bao giờ im: máy đo lúc viết dòng này đã sẵn ba ngữ cảnh (loa, micro, một AudioTap của
 * app ghi màn hình) chạy suốt 20 phút. Một phép kiểu «có ngữ cảnh loa» sẽ XANH vì hàng xóm, tức
 * một phép chết. `coreaudiod` cấp ngữ cảnh RIÊNG cho từng client — đo được: id mới mọc ra CẠNH
 * ba id cũ — nên so hiệu hai tập id là đường duy nhất chỉ đúng vào app đang đo.
 *
 * CẦU CHÌ: không đọc được `pmset` (máy không phải macOS, hay lệnh hỏng) thì phép TỰ BỎ QUA và
 * nói rõ vì sao — thà một dòng «không phán» còn hơn một vạch đỏ nói dối.
 */
function ngucanhLoa() {
  const r = spawnSync('/usr/bin/pmset', ['-g', 'assertions'], { encoding: 'utf8' });
  if (r.status !== 0) return null;
  const ra = new Set();
  for (const dong of String(r.stdout || '').split('\n')) {
    // Bắt theo TÊN đường ra audio, không theo tên thiết bị: loa trong, tai nghe, Bluetooth và
    // màn hình ngoài mỗi thứ một tên, và một gate đỏ vì Đại ca cắm tai nghe là một gate hỏng.
    const m = dong.match(/\[(0x[0-9a-f]+)\][^\n]*com\.apple\.audio\.[^\s"]*context/i);
    if (m) ra.add(m[1]);
  }
  return ra;
}

/** Vị trí atom `moov` tính theo tỉ lệ file (0 = đầu, ~1 = cuối). −1 nếu không thấy. */
function viTriMoov(duong) {
  const fd = openSync(duong, 'r');
  try {
    const tong = statSync(duong).size;
    const dem = Buffer.alloc(16);
    for (let off = 0; off < tong;) {
      if (readSync(fd, dem, 0, 16, off) < 8) break;
      const ten = dem.toString('latin1', 4, 8);
      let n = dem.readUInt32BE(0);
      if (n === 1) n = Number(dem.readBigUInt64BE(8));
      if (ten === 'moov') return off / tong;
      if (n <= 0) break;
      off += n;
    }
  } finally {
    closeSync(fd);
  }
  return -1;
}

function timBinary() {
  /* R09: SKY_APP_PATH thắng SKY_BED_BIN — chạy ĐÚNG bản cài được hỏi (`chonBinary`). ĐƯỜNG THẬT của `.app` (19/09 tối:
     LaunchServices giải `/tmp` → `/private/tmp`, phép kích hoạt cửa sổ bên dưới trượt nếu không) nay do `chonBinary` giải. */
  try {
    return chonBinary('check:cut:bed:app', { bien: ['SKY_BED_BIN'],
      goiY: 'gate này chỉ có nghĩa SAU `tauri build` (cùng cửa với check:bundle và check:tukiem:app).\n'
        + '  Ví dụ: SKY_APP_PATH="/private/tmp/sky-build/app/src-tauri/target/release/bundle/macos/SKY Engine.app"\n'
        + '  Đang dựng dở? SKY_BED_BIN="app/src-tauri/target/debug/retouch-engine" + `tauri dev` đang chạy.' });
  } catch (e) { return chet(e.message); }
}

/** Biên nhận của lượt chạy (R09) — gán trong `main`, nối vào dòng tổng kết. */
let bn = null;

async function main() {
  const { bin, app } = timBinary();
  bn = inBienNhan('check:cut:bed:app', app ? 'ban-cai' : 'binary-dev', bin);
  mkdirSync(SAN, { recursive: true });
  console.log(`▸ binary   ${bin}`);
  if (!app) console.log('⚠ KHÔNG chạy trên bản .app (SKY_BED_BIN) — CSP và asset protocol vẫn thật, bản build thì không');
  console.log(`▸ sân      ${SAN}`);

  /* MỖI ARM MỘT LƯỢT CHẠY APP RIÊNG. Không gộp hai nguồn vào một lượt: `tachAmThanh` chỉ đẻ ra
     một bed mỗi clip, và một webview đã nạp 211 MB rồi nạp tiếp 122 MB là đo cái thứ hai TRÊN
     LƯNG cái thứ nhất — đúng thứ nhiễu làm bảng số của arm sau vô nghĩa. */
  let tongDo = 0;
  khongPhanTong = 0;
  /* `SKY_BED_ARM=that` — chạy đúng một arm. Mỗi arm là một lượt khởi động app + 28 s kịch bản;
     lúc sửa đi sửa lại một mình arm nặng thì chờ hai arm kia là chờ không. Vắng = chạy cả ba. */
  const chon = process.env.SKY_BED_ARM;
  const dsArm = chon ? ARM.filter((a) => a.ten === chon) : ARM;
  if (chon && dsArm.length === 0) chet(`SKY_BED_ARM=${chon} không khớp arm nào (${ARM.map((a) => a.ten).join(', ')})`);
  for (const arm of dsArm) {
    const fixture = dungFixture(arm);
    console.log('');
    console.log(`════ ARM ${arm.ten.toUpperCase()} · ${arm.nhan}`);
    console.log(`▸ fixture  ${fixture}  (${(statSync(fixture).size / 1048576).toFixed(0)} MB, `
      + `moov ở ${(viTriMoov(fixture) * 100).toFixed(0)}% file)`);
    tongDo += await motArm(bin, arm, fixture);
  }

  if (!GIU) for (const arm of dsArm) {
    if (arm.fileCoSan) continue; // file gốc của Đại ca — không bao giờ xoá
    rmSync(join(SAN, `fixture-${arm.ten}.mp4`), { force: true });
  }
  console.log('');
  console.log(`check:cut:bed:app — ${dsArm.length} arm · ${tongDo} ✗${khongPhanTong ? ` · ${khongPhanTong} phép ⊘ KHÔNG PHÁN (thiếu kích thích — không tính xanh)` : ''}`
    + `${GIU_TIENG === null ? '' : ` · giữ tiếng ${GIU_TIENG ? 'BẬT' : 'TẮT'}`}${nhanNguoiChay(bn)}`);
  if (tongDo) process.exitCode = 1;
}

/** Số phép ⊘ KHÔNG PHÁN của cả lượt (mọi arm) — xem `khongPhan` trong `phan`. */
let khongPhanTong = 0;
/** Một lượt: chạy app với fixture của arm, đọc JSON, phán. Trả về số phép ✗. */
async function motArm(bin, arm, fixture) {
  const raJson = join(SAN, `ket-qua-${arm.ten}.json`);
  rmSync(raJson, { force: true });
  let con = null;
  /** Ngữ cảnh loa của macOS: mốc nền (trước khi spawn) và mọi id thấy được trong lúc chạy. */
  let nen = new Set();
  const trongLuc = new Set();

  try {
    const env = {
      ...process.env,
      SKY_SELFTEST: '1',
      SKY_SELFTEST_OUT: raJson,
      SKY_SELFTEST_TRANG: '/index.html?kichban=bed',
      SKY_SELFTEST_FIXTURE: JSON.stringify([{ nhanh: 'bed', path: fixture, ...(GIU_TIENG === null ? {} : { giuTieng: GIU_TIENG }) }]),
      SKY_SELFTEST_TIMEOUT_S: String(Math.max(60, HAN_GIAY - 20)),
      RUST_BACKTRACE: '1',
    };

    console.log(`▸ chạy     SKY_SELFTEST=1 SKY_SELFTEST_TRANG=/index.html?kichban=bed (hạn ${HAN_GIAY} s)`);
    // Nền PHẢI đọc trước khi spawn: sau đó thì không còn phân biệt được ngữ cảnh của ai nữa.
    nen = ngucanhLoa();
    const loi = [];
    con = soHuu(spawn(bin, [], { env, stdio: ['ignore', 'pipe', 'pipe'], detached: true }));
    con.stdout.on('data', (d) => loi.push(String(d)));
    con.stderr.on('data', (d) => loi.push(String(d)));

    const batDau = Date.now();
    let thoat = null;
    let kichHoat = null;
    // `.app` chứa binary này (null khi chạy `SKY_BED_BIN` của bản dev) — `timBinary` đã trả đường THẬT.
    const appCuaBin = bin.includes('.app/Contents/MacOS/') ? bin.slice(0, bin.indexOf('.app/Contents/MacOS/') + 4) : null;
    // Mã HAY tín hiệu (cùng khuôn người lái ramp): chết vì tín hiệu mà chỉ lấy mã thì `null` = trông y như «còn chạy».
    con.on('exit', (code, tin) => { thoat = code ?? tin; });
    while (Date.now() - batDau < HAN_GIAY * 1000) {
      if (existsSync(raJson)) break;
      if (thoat !== null) break;
      // Cửa sổ đã có ⇒ đưa lên trước MỘT lần (xem `kichHoatCuaSo`). Gate này đo pha «bed CHẠY ≥ 90 % mốc» bằng rAF của
      // trang: cửa sổ bị app khác che kín thì WebKit ngừng vẽ và pha ấy đỏ cho CẢ máy phát cũ lẫn mới (19/09 tối).
      if (kichHoat === null && appCuaBin && Date.now() - batDau > 1500) { kichHoat = kichHoatCuaSo(appCuaBin, { pid: con.pid }); console.log(`▸ kích hoạt cửa sổ: ${kichHoat}`); }
      for (const id of ngucanhLoa() ?? []) trongLuc.add(id);
      await new Promise((r) => setTimeout(r, 300));
    }
    await new Promise((r) => setTimeout(r, 400));

    /* Số đo của bàn này là các MẪU rAF trong `moc` — màn khoá/cửa sổ không vẽ thì bốn pha rỗng. */
    const kq = docKetQua(raJson, `check:cut:bed:app (arm ${arm.ten})`, (k) => Object.values(k.moc ?? {}).flat(), () => {
      console.error(loi.join(''));
      console.error(`  (chờ tối đa ${HAN_GIAY} s · mã thoát app: ${thoat})`);
      console.error(`  khám nghiệm (chỉ đọc):\n    ${khamNghiem(con, batDau).join('\n    ')}\n  phía trước lúc khám: ${phiaTruoc()?.ten ?? '?'}`);
    });
    return bang(kq, { thoat, log: loi.join(''), loaNen: nen, loaTrongLuc: trongLuc }, arm);
  } finally {
    giet(con);
    if (!GIU) { try { rmSync(raJson, { force: true }); } catch { /* kệ */ } }
  }
}

/** Trung vị — không phải trung bình: một mốc khựng đơn lẻ không được kéo cả phán quyết. */
const trungVi = (ds) => {
  if (!ds.length) return null;
  const s = [...ds].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
};

function bang(kq, phu, arm) {
  const phep = [];
  const P = (ten, ok, chiTiet) => phep.push({ ten, ok, chiTiet });
  /** Phép thiếu kích thích — in ⊘, KHÔNG tính xanh cũng không tính đỏ (tổng kết đếm riêng). */
  const khongPhan = [];

  if (!kq.ok) {
    console.error(JSON.stringify(kq, null, 2).slice(0, 4000));
    chet(`trang đo báo hỏng: ${kq.loi}`);
  }

  const mt = kq.moiTruong || {};
  const tach = kq.tach || {};
  const keo = kq.keo || {};
  const pha = kq.moc || {};
  const chay = (ds) => ds.filter((m) => m.bedPaused === false);

  console.log('');
  console.log('══ MÔI TRƯỜNG ĐO (trong webview của app) ═══════════════════════════════════════');
  console.log(`  engine           ${mt.webkit ? 'WebKit (WKWebView)' : 'KHÔNG PHẢI WebKit'}`);
  console.log(`  URL trang        ${mt.url}`);
  console.log(`  src nguồn        ${mt.srcNguon}`);
  console.log(`  giao thức        ${mt.giaoThuc}`);
  console.log(`  probe có tiếng   ${mt.probeCoTieng}   độ dài ${mt.probeDuration}s   rs hình ${mt.rsHinhTruocKhiPhat}`);
  console.log(`  mẫu rAF          ${mt.soMauRaf}`);
  console.log(`  giữ đường tiếng  ${mt.giuTieng === undefined ? '? (trang cũ)' : mt.giuTieng ? 'BẬT' : 'TẮT'}`);
  console.log(`  bed              startTime ${tach.bed?.startTime} · sourceOffsetSec ${tach.bed?.sourceOffsetSec} · duration ${tach.bed?.duration}`);
  console.log(`  clip sau tách    tiengTachSang = ${tach.clipTiengTachSang} · isMuted = ${tach.clipIsMuted}`);

  console.log('');
  console.log('══ BẢNG SỐ · mỗi pha một dòng ══════════════════════════════════════════════════');
  /* CỘT `lead` LÀ CỘT CỦA BỆNH BỘ HỌC. Trước đây bảng này chỉ có «lệch đầu», và người đọc phải
     SUY ra `lead` từ nó — một phép suy chỉ đúng khi mốc đầu pha tình cờ rơi trúng lúc bed đã đỗ
     mà chưa spin-up xong. Bốn ngày chẩn đoán sai đi ra từ đúng chỗ suy ấy. Nay `bedLead` được
     `MauDoBed` chép thẳng từ `leadsRef` của VideoPlayer, nên đọc là thấy bộ học đang ở đâu:
     `đầu→cuối` của một pha cho biết lượt khởi động ấy đã học thêm được bao nhiêu. */
  console.log('  pha           | n  | lead đầu→cuối  | lệch đầu | lệch trung vị | lệch cuối | audible | bed câm | video câm');
  console.log('  --------------|----|----------------|----------|---------------|-----------|---------|---------|----------');
  for (const [ten, ds] of Object.entries(pha)) {
    const c = chay(ds);
    const le = c.map((m) => m.bedCt - m.trongFile);
    const f = (v) => (typeof v === 'number' ? (v >= 0 ? '+' : '') + v.toFixed(3) : '  ?  ');
    const ld = c.map((m) => m.bedLead);
    console.log(`  ${ten.padEnd(13)} | ${String(c.length).padEnd(2)} `
      + `| ${`${f(ld[0])}→${f(ld[ld.length - 1])}`.padStart(14)} | ${f(le[0]).padStart(8)} `
      + `| ${f(trungVi(le)).padStart(13)} | ${f(le[le.length - 1]).padStart(9)} `
      + `| ${String(c.every((m) => m.audible === true)).padEnd(7)} `
      + `| ${String(c.some((m) => m.bedMuted === true || m.bedVolume === 0)).padEnd(7)} `
      + `| ${String(ds.every((m) => m.videoMuted === true && m.videoVolume === 0))}`);
  }
  console.log('');

  /* ── A · ĐO ĐÚNG CHỖ. Đứng đầu vì mọi số dưới đều vô nghĩa nếu phép này đỏ. ───────────────── */
  P('đi qua asset protocol thật (không blob, không file://)', mt.giaoThuc === 'asset:',
    `giao thức = ${mt.giaoThuc}, src = ${mt.srcNguon}`);
  P('chạy trong WKWebView, không phải Chrome', mt.webkit === true, `ua = ${mt.ua}`);
  P('fixture CÓ luồng audio (không thì CỬA 3 của tachAmThanh nuốt cả phép đo)',
    mt.probeCoTieng === true, `probe.audio = ${mt.probeCoTieng}`);

  /* ── B · TÁCH TIẾNG LÀM ĐỦ HAI NỬA (xem đầu `tachAmThanh`). ─────────────────────────────── */
  P('tách được', tach.daTach === true, JSON.stringify(tach.bed));
  /* Rule (§C-48 of `docs/BAY-FAST-CUT.md`, `WS-FAST-CUT-TIENG.md` §1.2): an audio split is the STRUCTURAL FACT
     `tiengTachSang` and does NOT set `isMuted` (an unmute button used to bring the original audio back). */
  P('nửa 2: clip mang tiengTachSang = bed vừa sinh (sự thật cấu trúc 08/09) — isMuted KHÔNG bị đụng',
    tach.clipTiengTachSang !== null && tach.clipTiengTachSang === tach.bed?.id && tach.clipIsMuted !== true, // isMuted chưa từng được đặt ⇒ undefined/null, không phải false
    `tiengTachSang = ${tach.clipTiengTachSang}, bed.id = ${tach.bed?.id}, isMuted = ${tach.clipIsMuted}`);
  /* CỐ Ý KHÔNG đòi `audioUrl === srcNguon`. Đó là kiến trúc HÔM NAY (bed trỏ thẳng vào file
     video), không phải điều gate này bảo vệ; mũi TÁCH-THẬT 05/09 đang đổi nó sang một file tiếng
     nhẹ trích sẵn, và một phép ghim kiến trúc cũ sẽ ĐỎ vào đúng ngày kiến trúc mới lên — đỏ vì
     mã đổi, không vì mã hỏng. Thứ phải đúng ở CẢ HAI kiến trúc: bed có một nguồn tiếng phát được,
     và nó đi qua `asset://` (blob hay `file://` là đo một app khác). */
  P('bed có nguồn tiếng phát được, qua asset://',
    typeof tach.bed?.audioUrl === 'string' && tach.bed.audioUrl.startsWith('asset:'),
    tach.bed?.audioUrl);
  P('điểm vào trong file = điểm vào của clip', tach.bed?.sourceOffsetSec === keo.clipVao,
    `sourceOffsetSec = ${tach.bed?.sourceOffsetSec}, clip vào ${keo.clipVao}`);

  /* ── B-bis · TIẾNG ĐÃ THÀNH MỘT TÀI SẢN RIÊNG (mũi TÁCH-THẬT, 05/09) ────────────────────────
   *
   * Bốn phép, và phép đầu là phép nặng nhất của cả gate: nếu `urlBed === urlNguon` thì lượt
   * trích KHÔNG HỀ XẢY RA, thẻ `<audio>` vẫn đang tua trong file video, và ba mươi mấy phép phía
   * dưới đang đo lại đúng kiến trúc cũ trong khi báo xanh cho kiến trúc mới — dạng nói dối đắt
   * nhất mà gate này từng mắc (xem đầu file: ba lần xanh trong lúc bệnh còn nguyên).
   *
   * `TRAN_TI_LE` — bản trích phải NHỎ HƠN HẲN file gốc, không chỉ «khác». Tiếng AAC 200 kb/s so
   * với hình 28 Mbps là ~0,7%; ngưỡng 25% là trần rộng gấp ba mươi lần, nhưng nó ĐỎ ngay nếu một
   * ngày nào đó nhánh lùi mã hoá lại cả hình, hay `-vn` rơi ra khỏi argv.
   */
  const tr = tach.trich || {};
  const cocNguon = mt.duongDan && existsSync(mt.duongDan) ? statSync(mt.duongDan).size : null;
  const TRAN_TI_LE = 0.25;
  console.log('══ LƯỢT TRÍCH TIẾNG ═══════════════════════════════════════════════════════════');
  console.log(`  pha ${tr.pha} · ${tr.ms} ms · ${tr.byte === null ? '?' : (tr.byte / 1e6).toFixed(2) + ' MB'}`
    + `${cocNguon ? ` / ${(cocNguon / 1e6).toFixed(1)} MB nguồn = ${((tr.byte ?? 0) / cocNguon * 100).toFixed(2)}%` : ''}`);
  console.log(`  bed đọc từ  ${tr.urlBed}`);
  console.log(`  nguồn hình  ${tr.urlNguon}`);
  if (tr.loi) console.log(`  lỗi         ${tr.loi}`);
  console.log('');
  P('lượt trích tiếng CHẠY XONG (pha = xong)', tr.pha === 'xong', `pha = ${tr.pha}, lỗi = ${tr.loi}`);
  P('bed KHÔNG còn đọc từ file video — nó đọc bản trích riêng',
    typeof tr.urlBed === 'string' && tr.urlBed !== tr.urlNguon,
    `bed = ${tr.urlBed} · nguồn = ${tr.urlNguon}`);
  P('bản trích đọc được qua asset:// và có byte thật', typeof tr.byte === 'number' && tr.byte > 1000,
    `byte = ${tr.byte}`);
  P(`bản trích nhẹ hơn nguồn ít nhất ${(1 - TRAN_TI_LE) * 100}%`,
    cocNguon === null || (typeof tr.byte === 'number' && tr.byte < cocNguon * TRAN_TI_LE),
    `${tr.byte} / ${cocNguon}`);

  /* ── C · GIẢ THUYẾT «NGHE TIẾNG GỐC». Nếu `<video>` còn kêu thì thứ Đại ca nghe được sau khi
     bấm unmute là tiếng gốc — nằm đúng chỗ cũ, đúng y triệu chứng «như chưa hề tách». Phép này
     đóng đinh nó ở MỌI mốc của MỌI pha, kể cả lúc bed đang câm. ─────────────────────────────── */
  for (const [ten, ds] of Object.entries(pha)) {
    const ho = ds.filter((m) => !(m.videoMuted === true && m.videoVolume === 0));
    P(`${ten}: <video> CÂM ở mọi mốc (tiếng gốc không lọt ra)`, ho.length === 0,
      ho.length ? `${ho.length}/${ds.length} mốc có tiếng gốc, đầu tiên t=${ho[0].t}` : '');
  }

  /* ── D · BED KHÔNG CÂM. «Không bấm unmute thì để playhead ở chỗ có audio cũng không nghe» —
     câu ấy được đóng đinh ở đây, từng vế một, chứ không chỉ ở hậu quả. ─────────────────────── */
  for (const [ten, ds] of Object.entries(pha)) {
    const c = chay(ds);
    const cam = c.filter((m) => m.audible !== true || m.bedMuted !== false || !(m.bedVolume > 0));
    P(`${ten}: bed NGHE ĐƯỢC ở mọi mốc đang chạy (audible · !muted · volume>0)`,
      c.length > 0 && cam.length === 0,
      cam.length ? `${cam.length}/${c.length} mốc câm — mốc đầu: ${JSON.stringify(cam[0])}`
        : `n = ${c.length}`);
    const loiEl = ds.filter((m) => m.bedLoi !== null);
    P(`${ten}: thẻ <audio> không báo lỗi`, loiEl.length === 0,
      loiEl.length ? `mã lỗi ${loiEl[0].bedLoi}` : '');
    P(`${ten}: bed thật sự CHẠY ở ≥${Math.round(TI_LE_CHAY * 100)}% số mốc`,
      c.length >= ds.length * TI_LE_CHAY, `${c.length}/${ds.length} mốc paused=false`);
  }
  const suKien = kq.suKien || [];
  P('play() được nhận (có sự kiện `playing`)', suKien.some((e) => e.ten === 'playing'),
    suKien.map((e) => e.ten).join(','));
  P('không có sự kiện `error` trên thẻ <audio>', !suKien.some((e) => e.ten === 'error'), '');

  /* ── D2 · `asset://` CÒN PHỤC VỤ RANGE KHÔNG (mũi BED-NANG 05/09) ─────────────────────────
     Giả thuyết đắt nhất của mũi 05/09: một `<audio>` phải TUA trong file 551 MB / 28,5 Mbps qua
     `asset://`; nếu giao thức ấy không phục vụ HTTP Range thì cú `currentTime = 13` phải kéo từ
     đầu file, seek treo hoặc bị từ chối ⇒ bed câm. ĐO XONG: KHÔNG PHẢI THẾ — Tauri 2.11.5
     (`src/protocol/asset.rs`) trả 206 + `Accept-Ranges: bytes`, và bằng chứng phía app là RSS
     của tiến trình Rust ĐỨNG YÊN ở 137 MB suốt lượt chạy trên file 551 MB (nhánh KHÔNG-range
     của handler ấy đọc trọn file vào một `Vec`, nên nó mà chạy thì RSS đã nhảy nửa GB).
     Phép dưới đây là chỗ đóng đinh kết luận ấy để nó không lặng lẽ thoái hoá: `seekable` của
     thẻ `<audio>` phải phủ TRỌN file ở MỌI mốc — mất Range là mất `seekable`. */
  const dai2 = (chuoi) => {
    if (!chuoi) return null;
    const cuoi = String(chuoi).split(',').pop().split('–').pop();
    const v = Number(cuoi);
    return Number.isFinite(v) ? v : null;
  };
  const doDai = mt.probeDuration ?? 0;
  const moiMoc = [...Object.values(pha).flat(), ...Object.values(kq.tinh || {})];
  const hutSeek = moiMoc.filter((m) => m.bedRs !== null
    && (dai2(m.bedSeekable) === null || doDai - dai2(m.bedSeekable) > SEEKABLE_HUT_TOI_DA));
  const rg = mt.range || {};
  console.log(`  hỏi thẳng asset:// «Range: bytes=100-199» → status ${rg.status} · `
    + `content-range ${rg.contentRange} · nhận ${rg.soByte} byte${rg.loi ? ` · lỗi ${rg.loi}` : ''}`);
  P('asset:// trả 206 Partial Content cho một Range request', rg.status === 206,
    `status = ${rg.status}, lỗi = ${rg.loi}`);
  P('asset:// trả ĐÚNG 100 byte đã xin, kèm Content-Range',
    rg.soByte === 100 && /^bytes 100-199\//.test(String(rg.contentRange)),
    `nhận ${rg.soByte} byte, content-range = ${rg.contentRange}`);

  P(`asset:// còn phục vụ Range — seekable phủ trọn ${doDai.toFixed(2)}s ở mọi mốc`,
    doDai > 0 && hutSeek.length === 0,
    hutSeek.length ? `${hutSeek.length}/${moiMoc.length} mốc có seekable = ${hutSeek[0].bedSeekable}`
      : `hụt tối đa ${Math.max(0, ...moiMoc.filter((m) => dai2(m.bedSeekable) !== null)
        .map((m) => doDai - dai2(m.bedSeekable))).toFixed(3)}s`);

  /* ── D3 · MỐC LÚC ĐANG DỪNG — chỗ lời khai của Đại ca sống, và chỗ mọi pha `dayMoc` mù ────
     «Kéo khi đang DỪNG» rồi «để playhead ở chỗ có audio cũng không nghe». Bốn pha đo bên trên
     chỉ chụp lúc ĐANG PHÁT, nên chúng không bao giờ nhìn thấy trạng thái mà cú bấm play của
     Đại ca THỪA HƯỞNG. Ba mốc tĩnh này là chỗ ấy. */
  const tinh = kq.tinh || {};
  console.log('══ MỐC LÚC ĐANG DỪNG ══════════════════════════════════════════════════════════');
  for (const [ten, m] of Object.entries(tinh)) {
    console.log(`  ${ten.padEnd(20)} rs=${m.bedRs} nw=${m.bedNetwork} err=${m.bedLoi} `
      + `ct=${m.bedCt} mong=${m.mong} vol=${m.bedVolume} muted=${m.bedMuted} `
      + `seekable=[${m.bedSeekable}] buffered=[${m.bedBuffered}] videoRs=${m.videoRs}`);
  }
  console.log('');
  P('sau-mount: `<video>` đã có metadata trước khi kịch bản bắt đầu',
    (tinh.sauMount?.videoRs ?? 0) >= 1, `videoRs = ${tinh.sauMount?.videoRs}`);
  P('sau-tach: thẻ <audio> của bed CÓ THẬT và không báo lỗi',
    tinh.sauTach?.bedRs !== null && tinh.sauTach?.bedLoi === null,
    `rs = ${tinh.sauTach?.bedRs}, err = ${tinh.sauTach?.bedLoi}`);
  P('sau-tach: bed KHÔNG bị câm sẵn (muted=false, volume>0) — trước cả cú play đầu tiên',
    tinh.sauTach?.bedMuted === false && tinh.sauTach?.bedVolume > 0,
    `muted = ${tinh.sauTach?.bedMuted}, volume = ${tinh.sauTach?.bedVolume}`);
  /* ĐÍCH ĐỖ LÀ `mong + lead`, KHÔNG PHẢI `mong` — và đây là SỬA VẾ SO SÁNH, KHÔNG nới ngưỡng.
     Chỗ đỗ sẵn bed cố ý ngắm TRƯỚC một quãng `lead` để lúc bấm play nó ĐÁP ĐÚNG trên hình chứ
     không đáp sau (xem `AUDIO_START_LEAD_MAX_SEC`). Trước 08/09 `lead` học được chưa tới 0,09 s
     nên phép này lọt dưới trần 0,25 s mà không ai để ý; bản sửa bộ học kéo `lead` về đúng ~0,17 s ở
     lượt khởi động thứ hai, và cộng với sai số đỗ thật (đo được 0,082–0,116 s) thì tổng vượt
     trần — ĐỎ OAN, vì bed đỗ ĐÚNG chỗ nó phải đỗ. `DO_SAN_TOI_DA` giữ nguyên 0,25 s; cái đổi là
     phép trừ nay trừ đi con số THẬT (`bedLead` do `MauDoBed` chép ra) chứ không phải một hằng
     đoán. `?? 0` là nhánh cho bản app cũ chưa có trường ấy — về đúng hành vi trước 08/09. */
  const sk = tinh.sauKeoDangDung;
  const skDich = sk == null || sk.mong === null ? null : sk.mong + (sk.bedLead ?? 0);
  P(`sau-keo-dang-dung: bed ĐỖ SẴN đúng chỗ mới khi còn DỪNG (|lệch so với mong+lead| ≤ ${DO_SAN_TOI_DA}s)`,
    sk != null && sk.bedCt !== null && skDich !== null
      && Math.abs(sk.bedCt - skDich) <= DO_SAN_TOI_DA,
    `ct = ${sk?.bedCt}, mong = ${sk?.mong}, lead = ${sk?.bedLead}, đích = ${skDich}`);
  P('sau-keo-dang-dung: bed KHÔNG còn đỗ ở chỗ trước khi kéo (lời Đại ca, đóng đinh lúc DỪNG)',
    sk != null && sk.bedCt !== null && sk.mong !== null
      && Math.abs(sk.bedCt - (sk.mong + keo.xa)) >= KHONG_DOI_TOI_THIEU,
    `ct = ${sk?.bedCt}, chỗ cũ = ${sk == null || sk.mong === null ? '?' : sk.mong + keo.xa}`);

  /* ── D4 · BED CÓ MỞ LOA KHÔNG (xem `ngucanhLoa`) ────────────────────────────────────────── */
  if (phu.loaNen === null) {
    console.log('  ⊘ KHÔNG PHÁN «bed mở loa»: không đọc được `pmset -g assertions` trên máy này.');
  } else {
    const moi = [...phu.loaTrongLuc].filter((id) => !phu.loaNen.has(id));
    console.log(`  ngữ cảnh audio-out: ${phu.loaNen.size} có sẵn trước lúc chạy → mọc thêm `
      + `${moi.length} trong lúc chạy${moi.length ? ` (${moi.join(', ')})` : ''}`);
    P('bed THẬT SỰ MỞ LOA — macOS mọc thêm một ngữ cảnh audio-out riêng trong lúc kịch bản chạy',
      moi.length > 0,
      'KHÔNG một ngữ cảnh audio-out nào mọc ra suốt lượt chạy, trong khi `currentTime` vẫn nhích '
      + 'và `volume=1`: bed đang diễn kịch câm — đúng lời Đại ca «để playhead ở chỗ có audio cũng '
      + 'không nghe». TRƯỚC KHI TIN: soi tay bằng `pmset -g assertions` trước và trong lúc chạy; '
      + 'một máy đang ghi/chia sẻ màn hình có thể làm coreaudiod gộp ngữ cảnh thay vì cấp mới.');
  }

  /* ── E · CHÍNH MÓN NỢ: BED ĐI THEO CÚ DỜI, KHÔNG Ở LẠI CHỖ CŨ. ─────────────────────────── */
  for (const [ten, doi] of [['sau', keo.sau], ['xa', keo.xa]]) {
    const c = chay(pha[ten] || []);
    const le = c.map((m) => m.bedCt - m.trongFile);
    const tv = trungVi(le.map(Math.abs));
    P(`${ten}: bed đọc ĐÚNG chỗ mới (|lệch| trung vị ≤ ${LECH_TOI_DA}s)`,
      tv !== null && tv <= LECH_TOI_DA, `|lệch| trung vị = ${tv?.toFixed(3)}s (dời ${doi}s)`);
    // «Nếu cú kéo bị bỏ qua» = bed vẫn đọc theo `startTime` cũ, tức lệch đúng bằng quãng đã kéo.
    const nhuChuaDoi = c.filter((m) => Math.abs(m.bedCt - (m.trongFile + doi)) < KHONG_DOI_TOI_THIEU);
    P(`${ten}: bed KHÔNG còn ở vị trí trước khi kéo (lời Đại ca, đóng đinh)`,
      c.length > 0 && nhuChuaDoi.length === 0,
      nhuChuaDoi.length ? `${nhuChuaDoi.length}/${c.length} mốc đọc như chưa dời ${doi}s` : '');
  }

  /* ── F · SAI SỐ PHẢI ĐỨNG YÊN. `AUDIO_RESYNC_SEC` là 2 GIÂY, tức mọi sai số dưới ngưỡng ấy
     KHÔNG BAO GIỜ được nắn khi đang chạy — nên «không lớn dần» là điều kiện sống còn, không
     phải một điều tốt-nếu-có. ────────────────────────────────────────────────────────────── */
  const dai = chay(pha.dai15 || []);
  if (dai.length > 4) {
    const dau = Math.abs(dai[0].bedCt - dai[0].trongFile);
    const cuoi = Math.abs(dai[dai.length - 1].bedCt - dai[dai.length - 1].trongFile);
    P(`chạy dài: sai số KHÔNG lớn dần (|cuối| − |đầu| ≤ ${LON_DAN_TOI_DA}s)`,
      cuoi - dau <= LON_DAN_TOI_DA,
      `đầu ${dau.toFixed(3)}s → cuối ${cuoi.toFixed(3)}s qua ${dai.length} mốc`);
    P(`chạy dài: |lệch| trung vị ≤ ${LECH_TOI_DA}s`,
      trungVi(dai.map((m) => Math.abs(m.bedCt - m.trongFile))) <= LECH_TOI_DA,
      `${trungVi(dai.map((m) => Math.abs(m.bedCt - m.trongFile)))?.toFixed(3)}s`);
    /* BA PHÉP, BA CÂU HỎI KHÁC NHAU — xem `LEAD_TOI_THIEU`. Phép trên hỏi «bed có lạc không»
       (0,6 s); hai phép dưới hỏi «bộ bù có còn sống không» và «nó bù tới đâu». Pha `chay-dai`
       là lượt khởi động THỨ TƯ của phiên (kịch bản chèn pause → play → chờ chốt trước nó, xem
       `doBed.tsx` §7), tức chỗ bộ học nửa-bước đã phải đi gần hết đường. */
    const tvDai = trungVi(dai.map((m) => Math.abs(m.bedCt - m.trongFile)));
    const ldDai = dai[dai.length - 1]?.bedLead;
    /* KÍCH THÍCH CỦA BỘ BÙ (sau 2.9). «lead ≥ 0,15 s» chỉ phán được khi bed THẬT SỰ khởi động trễ — độ trễ lúc CHƯA bù
       (pha `truoc`, lượt khởi động đầu, lead = 0) là số 08/09 dựa vào (0,20–0,40 s). Nút giữ đường tiếng WebAudio giữ
       đường tiếng nóng từ trước `play()` đầu ⇒ trễ ấy về ~0,00–0,02 s (a1 25/09) và bộ học ĐÚNG khi chỉ học ~0,01 s; đòi
       0,15 lúc ấy là đòi bù quá tay (bed chạy TRƯỚC hình). Không kích thích ⇒ ⊘ KHÔNG PHÁN (không tính xanh), và bộ bù
       được phán ở arm `--giutieng=0` (đường nguội, trễ thật). Có kích thích ⇒ phép cũ nguyên ngưỡng. */
    const truoc0 = chay(pha.truoc || []).map((m) => Math.abs(m.bedCt - m.trongFile));
    const treChuaBu = trungVi(truoc0);
    if (treChuaBu !== null && treChuaBu < LEAD_TOI_THIEU) {
      khongPhan.push(`chạy dài (lượt thứ TƯ): bộ bù CÒN SỐNG — ⊘ KHÔNG PHÁN: bed khởi động lúc chưa bù chỉ trễ `
        + `${treChuaBu.toFixed(3)} s (< ${LEAD_TOI_THIEU} s), không có gì để bù (lead = ${typeof ldDai === 'number' ? ldDai.toFixed(3) : ldDai} s)`
        + ` — phán ở arm \`--giutieng=0\``);
    } else P(`chạy dài (lượt thứ TƯ): bộ bù CÒN SỐNG — lead ≥ ${LEAD_TOI_THIEU}s`,
      typeof ldDai === 'number' && ldDai >= LEAD_TOI_THIEU,
      `lead = ${typeof ldDai === 'number' ? ldDai.toFixed(3) : ldDai}s sau BỐN lượt khởi động.`
      + ' Bộ học `AUDIO_START_LEAD_*` không đi được quá một phần ba quãng đường — đúng bệnh N3'
      + ' (bản một-mẫu đo được 0,047–0,086 s và có lượt còn ĐI LÙI). Xem cột `lead đầu→cuối` của'
      + ' bảng số ở trên: nó đứng yên là nó đã chết.');
    P(`chạy dài (lượt thứ TƯ): |lệch| trung vị ≤ ${LECH_SAU_HOC_TOI_DA}s — sai số khởi động đã bù`,
      tvDai !== null && tvDai <= LECH_SAU_HOC_TOI_DA,
      `|lệch| trung vị = ${tvDai?.toFixed(3)}s với lead = ${typeof ldDai === 'number' ? ldDai.toFixed(3) : ldDai}s`
      + ' — trước bản sửa N3 con số này là 0,225–0,239 s ở MỌI pha.');
  } else {
    P('chạy dài có đủ mốc để phán', false, `chỉ ${dai.length} mốc đang chạy`);
  }

  // Gate the native audio element, not only the model's desired timestamp.
  for (const rate of [3, 4]) {
    const run = kq.tocDoDuoi?.find((r) => r.rate === rate);
    const samples = run?.mau?.filter((m) => m.t >= 1000) ?? [];
    const live = samples.filter((m) => m.bedPaused === false && m.bedMuted === false && m.audible === true);
    P(`đuôi ${rate}×: đủ mẫu và phát liên tục ≥90%`, samples.length >= 25 && live.length / samples.length >= 0.9,
      `${live.length}/${samples.length} mẫu đang phát`);
    const delta = trungVi(live.map((m) => Math.abs(m.bedCt - m.mong) / rate));
    P(`đuôi ${rate}×: lệch trung vị ≤0,25s đồng hồ`, delta !== null && delta <= 0.25,
      `lệch=${delta}s`);
  }


  P('app tự thoát (không để tiến trình mồ côi, §O)', phu.thoat === 0 || phu.thoat === null,
    `mã thoát = ${phu.thoat}`);

  let do_ = 0;
  for (const p of phep) {
    console.log(`  ${p.ok ? '✓' : '✗'} ${p.ten}${p.ok ? '' : `\n      ${p.chiTiet}`}`);
    if (!p.ok) do_++;
  }
  for (const k of khongPhan) console.log(`  ⊘ ${k}`);
  khongPhanTong += khongPhan.length;
  console.log('');
  console.log(`  arm ${arm.ten} — ${phep.length} phép thử · ${do_} ✗`);
  if (do_) console.error('\n── stderr của app ──\n' + phu.log);
  return do_;
}

main().catch((e) => {
  // CHƯA ĐO (app không nộp kết quả) KHÔNG phải ✗ của một phép: mã 2 — khác 1 (✗) và 3 (⊘ không đo được), cùng mã
  // `chay-do-xemthu-khop` trả cho CHƯA ĐO; khám nghiệm đã in ngay trên. Không in ⊘: vòng thử lại «môi trường» không được nuốt nó.
  if (e?.name === 'ChuaDo') { console.error(e.message); process.exitCode = 2; return; }
  console.error(`✗ ${e && e.message ? e.message : e}`);
  process.exitCode = 1;
});
