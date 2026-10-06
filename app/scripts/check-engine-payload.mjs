/**
 * CHỐT CHẶN TRƯỚC KHI ĐÓNG GÓI: gói engine trong bản cài KHÔNG ĐƯỢC CŨ HƠN mã engine.
 *
 * Vì sao phải có: `engine-payload/` là một BẢN SAO do `dong-goi-engine.sh` chép ra, còn tauri
 * build thì chỉ nhặt nguyên thư mục đó — nó không biết và không quan tâm bản sao chép từ bao
 * giờ. Ngày 03/08 đã dính thật: payload đóng lúc 06:54, `retouch/collage.py` sinh lúc trưa,
 * `.dmg` dựng xong đủ 771 MB, cài chạy ngon — và tính năng vừa viết KHÔNG TỒN TẠI trong bản
 * cài. Không một bước nào kêu một tiếng. File này là tiếng kêu đó.
 *
 * CÁCH SO — ĐỔI NGÀY 06/09 (ASTRA-AUD-008): so `sha256` TỪNG CẶP FILE trong đúng những cây mà
 * `dong-goi-engine.sh` chép nguyên. Trước đó cổng chỉ so MTIME MỚI NHẤT của hai cây, và phép ấy
 * vừa mù (cùng tên khác byte vẫn lọt) vừa ồn (sửa `engine/tests/` cũng đỏ). Lý lẽ đầy đủ + số
 * đo giá phải trả nằm ở khối bình luận ngay trên phép so, cuối file.
 * A missing payload also fails: an installer without an engine is the same silent failure
 * (§L-4 of `docs/BAY-VA-BAT-BIEN.md`).
 */
import { readdirSync, statSync, lstatSync, readlinkSync, existsSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ENGINE = resolve(APP, '..', 'engine');
const PAYLOAD_THAT = join(APP, 'src-tauri', 'engine-payload');

/* CỬA CHO ĐỐI CHỨNG (luật lưới kiểm của kho): trỏ CẢ cổng này vào một BẢN SAO của payload — bản đã bị
   bớt file, hoặc bản có file cùng tên khác byte — để chứng minh nó biết đỏ, mà không đụng một
   byte nào của gói thật. Máy CI/dev không bao giờ tự đặt biến này.
   06/09: trước đây biến này chỉ đổi hướng phép SO DANH SÁCH, nên không có cách nào dựng đối
   chứng cho phép so nội dung/tuổi — một cửa nửa vời là một cửa không dùng được. Nay nó đổi
   hướng TOÀN BỘ phần đọc gói. Xem `scripts/fixture-payload-cu.sh`. */
const PAYLOAD = process.env.CHECK_PAYLOAD_ROOT ?? PAYLOAD_THAT;


/**
 * BỘ BA ĐÍCH của máy đang dựng — Tauri đặt tên sidecar là `<tên>-<bộ ba><đuôi exe>`.
 *
 * Trước 26/08 bốn cái tên ở dưới chép cứng `-aarch64-apple-darwin`. Cổng này chạy trong
 * `beforeBuildCommand` của tauri.conf.json, nên trên máy Windows nó sẽ đòi bốn file mang tên
 * máy Mac, không thấy, và CHẾT — chặn đứng bản dựng Windows bằng một câu bảo đi chạy
 * `dong-goi-ffmpeg.sh` (một script bash). Suy tên từ chính máy đang chạy thì trên máy này kết
 * quả TRÙNG TỪNG KÝ TỰ với bốn chuỗi cũ, còn bên kia nó tự đúng.
 *
 * Bảng chép tay chứ không hỏi `rustc -vV`: cổng này phải chạy được TRƯỚC khi ai cài Rust, và
 * bốn dòng dưới là toàn bộ tổ hợp mà dự án này nhắm tới.
 */
function tenSidecar(stem) {
  const bang = {
    'darwin arm64': 'aarch64-apple-darwin',
    'darwin x64': 'x86_64-apple-darwin',
    'win32 x64': 'x86_64-pc-windows-msvc',
    'win32 arm64': 'aarch64-pc-windows-msvc',
  };
  const khoa = `${process.platform} ${process.arch}`;
  const boBa = bang[khoa];
  if (!boBa) {
    console.error(`✗ Chưa biết bộ ba đích cho «${khoa}» — thêm một dòng vào bảng trong ${'check-engine-payload.mjs'}.`);
    process.exit(1);
  }
  return `${stem}-${boBa}${process.platform === 'win32' ? '.exe' : ''}`;
}

/* «Có thư mục» chưa phải «có gói»: từ 15/08 thư mục `engine-payload/` được giữ TỒN TẠI (rỗng, chỉ
   một file ghi chú) để `cargo check` / `tauri dev` chạy được — `tauri-build` từ chối biên dịch khi
   đường dẫn khai ở `bundle.resources` không có thật. Nên phải nhìn vào bên trong: không có
   `server/serve.py` thì đó vẫn là cái vỏ rỗng, và bản cài dựng từ nó KHÔNG có engine. */
if (!existsSync(PAYLOAD) || !existsSync(join(PAYLOAD, 'server', 'serve.py'))) {
  console.error('✗ Chưa có gói engine (app/src-tauri/engine-payload/server/serve.py) — bản cài sẽ là cái vỏ rỗng.');
  console.error('  Chạy:  bash app/dong-goi-engine.sh');
  process.exit(1);
}

/* HAI BINARY FFMPEG KÈM APP (v2.0, 15/08) — cùng loại bẫy «bản cài là cái vỏ rỗng», nhưng cho workspace
   Fast Cut: `bundle.externalBin` khai `binaries/ffmpeg` + `binaries/ffprobe`, và Tauri sẽ CHẾT lúc đóng
   gói nếu thiếu file — nhưng chết với một câu tiếng Anh về «sidecar» không nói phải chạy gì. Nói ở đây,
   bằng đúng lệnh phải chạy. Đối chứng âm: đổi tên một file là mục này đỏ. */
const SIDECARS = [tenSidecar('ffmpeg'), tenSidecar('ffprobe')];
const missingSidecars = SIDECARS.filter((name) => !existsSync(join(APP, 'src-tauri', 'binaries', name)));
if (missingSidecars.length > 0) {
  console.error(`✗ Thiếu binary ffmpeg kèm app: ${missingSidecars.join(', ')} — bản cài sẽ không cắt được video trên máy không có Homebrew.`);
  console.error('  Chạy:  bash app/dong-goi-ffmpeg.sh');
  process.exit(1);
}

/* HAI BINARY CỦA WORKSPACE DOWNLOAD (16/08) — cùng loại bẫy, cho yt-dlp. Deno nằm trong danh sách
   BẮT BUỘC chứ không phải tuỳ chọn: thiếu nó thì bản cài tải được mọi trang TRỪ YouTube, và triệu
   chứng là một lỗi khó hiểu chứ không phải câu «thiếu deno» — đúng loại lỗi chỉ lộ ra ở máy người
   dùng. Đối chứng âm: đổi tên một file là mục này đỏ. */
const DOWNLOAD_SIDECARS = [tenSidecar('yt-dlp'), tenSidecar('deno')];
const missingDownload = DOWNLOAD_SIDECARS.filter((name) => !existsSync(join(APP, 'src-tauri', 'binaries', name)));
if (missingDownload.length > 0) {
  console.error(`✗ Thiếu binary của workspace Download: ${missingDownload.join(', ')} — bản cài sẽ không tải được video (YouTube gãy chắc chắn).`);
  console.error('  Chạy:  bash app/dong-goi-ytdlp.sh');
  process.exit(1);
}

/* BỘ NGHE CỦA MŨI PHỤ ĐỀ (31/08) — cùng khuôn hai khối trên, nhưng KHÁC MỘT ĐIỂM đáng ghi:
   ở đây chỉ BINARY là bắt buộc, MODEL thì không. Model `large-v3-turbo-q5_0` nặng 547 MiB (31/08 đổi từ PhoWhisper-medium 1,43 GiB), gấp 20
   lần ffmpeg; lệ MiniMax (weights sống ngoài .app) áp cho nó y nguyên, nên bản cài ra đời với
   một bộ nghe CHƯA CÓ MODEL là trạng thái ĐÚNG, không phải trạng thái thiếu — app tự tải lần
   dùng đầu. Gate `check:whisper:bundle` canh nốt chiều ngược lại: không byte model nào lọt vào
   bó cài. Đối chứng âm: đổi tên whisper-cli là mục này đỏ. */
const WHISPER_SIDECAR = tenSidecar('whisper-cli');
if (!existsSync(join(APP, 'src-tauri', 'binaries', WHISPER_SIDECAR))) {
  console.error(`✗ Thiếu bộ nghe của mũi phụ đề: ${WHISPER_SIDECAR} — bản cài sẽ không «Nghe ra chữ» được.`);
  console.error('  Chạy:  bash app/dong-goi-whisper.sh');
  process.exit(1);
}

/* SIDECAR PHẢI ĐÚNG BẢN, không chỉ TỒN TẠI (17/08): ffmpeg LGPL đầu tiên thiếu libmp3lame và
   «chỉ lấy âm thanh → MP3» gãy trên bản cài trong khi mọi gate đều xanh. Lock ghi sha256 của
   bản dựng lại có LAME — file trên đĩa lệch sha là một bản cũ/lạ lọt vào. Đối chứng âm: chép
   ffmpeg Homebrew đè lên là mục này đỏ. */
/* CẬP NHẬT 31/08 — CÓ HAI LOCK, PHẢI HỎI CÁI MỚI TRƯỚC.
   Từ 31/08 sidecar là bản GPL v3 ĐẦY ĐỦ (thêm x264/x265/vidstab/libass/zimg), ghi ở
   `ffmpeg-daydu.lock.json` mục `daDung.sha256DaCai`. Lock CŨ (`ffmpeg-sidecars.lock.json`)
   giữ nguyên làm giấy khai sinh của bản LGPL 17/08 — cố ý không sửa.
   VÌ SAO PHẢI VÁ CHỖ NÀY: mục này chỉ đọc lock CŨ, nên ngay sau khi cài bản đầy đủ nó ĐỎ và
   chặn `beforeBuildCommand` ⇒ KHÔNG dựng được bản cài. Tệ hơn: câu nó in ra bảo chạy
   `build-ffmpeg-lame-macos.sh`, tức là dựng LẠI bản LGPL — làm theo là ÂM THẦM XOÁ bản đầy đủ.
   Nay: lock nào có hash thì lấy lock ấy, ưu tiên bản mới; thông điệp lỗi trỏ đúng script. */
const LOCK_MOI = join(APP, 'src-tauri', 'binaries', 'ffmpeg-daydu.lock.json');
const LOCK_CU = join(APP, 'src-tauri', 'binaries', 'ffmpeg-sidecars.lock.json');
const docLock = (duong, lay) => {
  if (!existsSync(duong)) return null;
  const sha = lay(JSON.parse(readFileSync(duong, 'utf8')));
  return sha && Object.keys(sha).length ? sha : null;
};
const banMoi = docLock(LOCK_MOI, (l) => l.daDung?.sha256DaCai);
const wanted = banMoi ?? docLock(LOCK_CU, (l) => l.rebuilt?.sha256) ?? {};
const cachChua = banMoi
  ? 'bash app/src-tauri/binaries/build-ffmpeg-day-du-macos.sh --cai'
  : 'bash app/src-tauri/binaries/build-ffmpeg-lame-macos.sh';
for (const [name, sha] of Object.entries(wanted)) {
  const file = join(APP, 'src-tauri', 'binaries', name);
  if (!existsSync(file)) continue; // đã chết ở mục SIDECARS phía trên
  const got = createHash('sha256').update(readFileSync(file)).digest('hex');
  if (got !== sha) {
    console.error(`✗ ${name} trên đĩa KHÁC bản ghi trong lock ${banMoi ? 'ffmpeg-daydu' : 'ffmpeg-sidecars'}.json`);
    console.error(`    lock: ${sha}`);
    console.error(`    đĩa : ${got}`);
    console.error('  Một bản ffmpeg cũ/lạ (hoặc bản Homebrew) đã lọt vào — bản cài sẽ thiếu năng lực.');
    console.error(`  Chạy:  ${cachChua}`);
    process.exit(1);
  }
}

/* CONFIG ĐƯỢC ĐÓNG GÓI cũng phải tươi (17/08): SKIP ở trên loại 'config' khỏi các phép đi cả cây
   vì rác runtime, nhưng tuning.json/presets là thứ ĐƯỢC GÓI — sửa tuning sau lần gói cuối mà
   không gói lại là bản cài mang tuning cũ, âm thầm đúng kiểu lỗi 03/08.

   06/09: hai mục này KHÔNG còn so bằng mtime nữa; chúng đã nhập vào `CAY_CHEP_NGUYEN` phía dưới
   để đi chung một phép so BYTE. Vì sao phải đổi — bắt tận tay ngay hôm nay: chạy bộ kiểm engine
   là `_config_root()` (bản dev = `engine/config`) ghi lại `tuning.json` với ĐÚNG nội dung cũ.
   `git status` sạch, nội dung không lệch một byte, mtime thì mới hơn gói 58 phút ⇒ phép mtime
   ĐỎ và đòi gói lại 1,2 GB cho một thay đổi không tồn tại. */

/* TÊN APP TRONG TÀI LIỆU CÀI phải khớp productName (17/08): đổi tên thành SKY Engine mà tài liệu
   còn chỉ `xattr … "Retouch Engine.app"` là lệnh cứu hộ Gatekeeper trỏ vào một app không tồn tại. */
const conf = JSON.parse(readFileSync(join(APP, 'src-tauri', 'tauri.conf.json'), 'utf8'));
// 18/08: hướng dẫn cài gộp vào README của bộ cài. 28/08 (lệnh gộp docs): tài liệu cài là
// app/src-tauri/huong-dan-ban-cai.html — nguồn trực tiếp của HUONG DAN.rtfd trong DMG
// (make-dmg.sh đổi bằng textutil, hết đường vòng render-readme.mjs qua README.md).
const DOC = resolve(APP, 'src-tauri', 'huong-dan-ban-cai.html');
if (existsSync(DOC) && conf.productName) {
  const doc = readFileSync(DOC, 'utf8');
  if (!doc.includes(`${conf.productName}.app`)) {
    console.error(`✗ app/src-tauri/huong-dan-ban-cai.html không nhắc tới "${conf.productName}.app" — tài liệu cài đang nói về một app khác tên.`);
    process.exit(1);
  }
}

/* SO DANH SÁCH FILE (21/08, §3.8): phép mtime phía dưới chỉ biết «cây nào TƯƠI hơn» — nó MÙ với
   ca payload thiếu hẳn một file (ai đó xoá nhầm trong payload, hoặc file mới về bằng đường giữ
   nguyên mtime cũ như git checkout / rsync -t: mtime hai cây bằng nhau mà nội dung đã lệch).
   Chỉ so các cây dong-goi-engine.sh CHÉP NGUYÊN (cp -R): mã + models + presets. KHÔNG so .venv
   (script gói biến đổi nó có chủ đích: thay bin/ bằng mồi, vứt pip/setuptools/mlx-headers) —
   so nó là false-red vĩnh viễn. Cùng MỘT hàm walker + MỘT bộ loại cho cả hai bên, vì hai bộ
   loại lệch nhau chính là nguồn false-red duy nhất của phép này. */
// 06/09: thêm file config ĐƠN LẺ vào đây (trước nằm ở khối `PACKAGED_CONFIG` so bằng mtime).
// `gomDanhSach` đã biết nhận một gốc là FILE — nó trả `''`, và cả hai phép dưới hiểu quy ước ấy.
const CAY_CHEP_NGUYEN = ['retouch', 'server', 'tools', 'bootstrap.py', 'models',
                         'config/presets', 'config/tuning.json'];
// Đúng danh sách rác mà dong-goi-engine.sh vứt khỏi gói — nguồn cũng phải loại thì hai bên mới so được.
// HM-KT-19: `.lich-su` = sổ lịch sử preset của máy đóng gói — script gói vứt nó (`rm -rf`).
const RAC_GOI = (name) =>
  name === '__pycache__' || name === '.DS_Store' || name.endsWith('.pyc') || name.endsWith('.md')
  || name === '.lich-su';

function gomDanhSach(root) {
  const out = new Set();
  const st = existsSync(root) ? statSync(root) : null;
  if (!st) return out;
  if (st.isFile()) {
    out.add('');
    return out;
  }
  const walk = (dir, tuongDoi) => {
    for (const name of readdirSync(dir)) {
      if (RAC_GOI(name)) continue;
      const p = join(dir, name);
      const duong = tuongDoi ? `${tuongDoi}/${name}` : name;
      if (statSync(p).isDirectory()) walk(p, duong);
      else out.add(duong);
    }
  };
  walk(root, '');
  return out;
}

for (const cay of CAY_CHEP_NGUYEN) {
  const nguon = gomDanhSach(join(ENGINE, cay));
  const goi = gomDanhSach(join(PAYLOAD, cay));
  const thieu = [...nguon].filter((f) => !goi.has(f));
  const thua = [...goi].filter((f) => !nguon.has(f));
  if (thieu.length > 0 || thua.length > 0) {
    const inRa = (nhan, ds) =>
      ds.length > 0 &&
      console.error(`  ${nhan} (${ds.length}): ${ds.slice(0, 20).join(', ')}${ds.length > 20 ? ', …' : ''}`);
    console.error(`✗ Danh sách file lệch giữa engine/${cay} và gói — bản cài sẽ thiếu/thừa file so với mã.`);
    inRa('Gói THIẾU', thieu.map((f) => (f === '' ? cay : f)));
    inRa('Gói THỪA', thua.map((f) => (f === '' ? cay : f)));
    console.error('  Chạy:  bash app/dong-goi-engine.sh   rồi build lại.');
    process.exit(1);
  }
}

/* ═══════════════════════════════════════════════════════════════════════════════════════════
   SO TỪNG BYTE (06/09, ASTRA-AUD-008) — THAY CHO PHÉP SO MTIME TOÀN CÂY
   ═══════════════════════════════════════════════════════════════════════════════════════════
   Phép cũ ở đây so `newestMtime(engine/)` với `newestMtime(payload/)`. Nó hỏng theo HAI chiều,
   và cả hai chiều đều đã đo được ngày 06/09:

   ① MÙ. Nó hỏi «cây nào TƯƠI hơn», không hỏi «hai cây có GIỐNG NHAU không». Một file trong
      payload cùng tên mà khác byte vẫn lọt, miễn là có bất kỳ file nào khác trong payload mới
      hơn file nguồn mới nhất. Đường về thực tế không hiếm: khôi phục một file engine từ bản
      lưu bằng `tar -x` / `rsync -t` / `cp -p` là giữ NGUYÊN mtime cũ, nên nguồn «không tươi
      hơn» trong khi byte đã khác. Fixture `scripts/fixture-payload-cu.sh` dựng đúng ca ấy trên
      một BẢN CLONE của gói thật: phép mtime XANH, phép byte ĐỎ.

   ② ỒN. `newestMtime(ENGINE)` đi khắp `engine/` trừ `SKIP`, tức nó tính cả `engine/tests/`,
      `engine/baseline/` — những thứ `dong-goi-engine.sh` KHÔNG hề gói. Sửa một file test là
      cổng đỏ và bắt gói lại 1,2 GB cho một thay đổi không có mặt trong bản cài. Một cổng kêu
      oan là một cổng người ta học cách bỏ qua.

   PHÉP MỚI so `sha256` từng cặp file trong đúng những cây `dong-goi-engine.sh` chép nguyên —
   không hơn, không kém. Nó bao trọn cả hai ca của phép cũ (file mới hơn thì byte cũng khác) và
   nói ra ĐÚNG TÊN file lệch thay vì một con số phút.

   GIÁ PHẢI TRẢ, ĐO CHỨ KHÔNG ĐOÁN (06/09, máy này): mã 4,8 MB / 79 file → 5 ms; `models/`
   636 MB / 7 file → 266 ms. Đọc cả hai bên ≈ 0,54 s, đứng trước một lượt `tauri build` tính
   bằng phút. Vì con số ấy nhỏ nên KHÔNG dựng thêm cache/manifest: một tầng cache sai khoá lại
   đúng là loại lỗi cổng này sinh ra để bắt. Cắt bớt bằng `size` trước: khác cỡ thì khỏi băm.

   `.venv/` KHÔNG nằm trong phép byte này — script gói BIẾN ĐỔI nó có chủ đích (thay `bin/` bằng
   mồi, vứt pip/setuptools/mlx-headers) nên so nguyên trạng là false-red vĩnh viễn. Nó có phép
   RIÊNG ngay bên dưới: danh sách gói hai chiều + dòng ghim `bootstrap.py` + hình
   dạng mồi. Khối bình luận ở đó ghi rõ phần nào NAY ĐÃ canh và phần nào VẪN mù — đọc ở đó, đừng
   đoán ở đây. (Câu cũ chỗ này nói «đổi thư viện ở bootstrap.py mà quên gói lại thì cổng không
   bắt được» — SAI ngay từ lượt 06/09 sinh ra nó: `bootstrap.py` nằm trong `CAY_CHEP_NGUYEN` và
   đã được so byte.) */
const sha256 = (p) => createHash('sha256').update(readFileSync(p)).digest('hex');
const lech = [];
let daDoc = 0;
const t0 = Date.now();
let soFile = 0;
for (const cay of CAY_CHEP_NGUYEN) {
  const goc = join(ENGINE, cay);
  const goi = join(PAYLOAD, cay);
  for (const f of gomDanhSach(goc)) {
    // `gomDanhSach` trả `''` khi gốc là MỘT file (bootstrap.py) — khi đó chính nó là cặp cần so.
    const a = f === '' ? goc : join(goc, f);
    const b = f === '' ? goi : join(goi, f);
    const nhan = f === '' ? cay : `${cay}/${f}`;
    soFile += 1;
    const ca = statSync(a).size;
    const cb = statSync(b).size;
    daDoc += ca + cb;
    if (ca !== cb) {
      lech.push(`${nhan} (mã ${ca} B ≠ gói ${cb} B)`);
      continue;
    }
    if (sha256(a) !== sha256(b)) lech.push(`${nhan} (cùng cỡ, KHÁC nội dung)`);
  }
}
/* ─────────────────────────────────────────────────────────────────────────────────────────────
   `.venv` — CANH BẰNG DANH SÁCH GÓI + HÌNH DẠNG MỒI
   ─────────────────────────────────────────────────────────────────────────────────────────────
   Phép byte phía trên cố ý bỏ trắng cả cây `.venv` (578 MB, 39 gói Python) vì `dong-goi-engine.sh`
   BIẾN ĐỔI nó có chủ đích — so nguyên trạng là false-red vĩnh viễn. Nhưng «không so được từng
   byte» KHÔNG có nghĩa là «không hỏi được gì»: ba câu dưới đây hỏi được mà không đụng tới ba
   phép biến đổi ấy.

   BẪY BỊ CHẶN Ở ĐÂY — ca thật, mlx 19/08: ai đó `pip install` THẲNG vào `engine/.venv` (thêm
   một thư viện, hoặc nâng bản một thư viện) rồi QUÊN chạy `dong-goi-engine.sh`. Không một byte
   mã Python nào đổi, nên phép sha256 phía trên vẫn xanh, `git status` vẫn sạch, bản cài vẫn
   chạy… bằng bộ thư viện CŨ. Triệu chứng của mlx là im lặng nhất: `reshape.py` nuốt ImportError
   có chủ đích ⇒ thiếu mlx thì GPU path lặng lẽ rơi về CPU — không lỗi, chỉ chậm.

   MỘT MỆNH ĐỀ CŨ Ở ĐÂY LÀ SAI, xoá kèm lý do để không ai chép lại: khối này từng ghi «đổi thư
   viện ở bootstrap.py mà quên gói lại thì cổng KHÔNG bắt được». Sai từ chính lượt 06/09 sinh ra
   nó: `bootstrap.py` nằm TRONG `CAY_CHEP_NGUYEN` (dòng trên) và đã được so sha256 — sửa nó mà
   quên gói lại là ĐỎ ngay. Cái thật sự vô hình là `pip install` ở trên, thứ không để lại dấu
   vết nào trong mã.

   BỐN CÂU HỎI:
   ① DANH SÁCH GÓI, HAI CHIỀU (tên + bản) `engine/.venv` ↔ gói. Trừ đúng `pip` + `setuptools` —
      hai cái duy nhất script gói cố ý vứt (dong-goi-engine.sh:125-128). Đo 08/09: mã 39 mục,
      gói 38, lệch đúng một mục `pip` ⇒ phép này XANH hôm nay, không đẻ false-red.
   ② MỌI DÒNG GHIM trong `engine/bootstrap.py` phải có mặt TRONG GÓI, đúng bản. Khác câu ①: nâng
      numpy ở CẢ hai bên mà quên sửa dòng ghim thì ① xanh mà ② đỏ; và ngược lại. Ngưỡng «đọc
      được < 9 dòng ghim là đỏ» chặn ca ai đó định dạng lại danh sách khiến regex rỗng ⇒ phép
      im lặng xanh (một phép rỗng còn tệ hơn không có phép). Đổi số thư viện thì sửa ngưỡng ấy
      CÙNG LÚC.
   ③ HÌNH DẠNG MỒI — chính ba phép biến đổi có chủ đích, soi ngược lại: `bin/python3` phải là
      FILE THƯỜNG (mồi /bin/sh, dong-goi-engine.sh:96-116) chứ không phải lối tắt trỏ ra Python
      máy dev — trỏ ra ngoài là «Library not loaded», app chết câm; `bin/python` phải là LỐI TẮT
      TƯƠNG ĐỐI tới `python3` (:117) — hoặc một BẢN SAO đúng byte của nó, vì Tauri đi theo lối
      tắt khi chép resources vào `.app` (đo 08/09); `pyvenv.cfg` phải VẮNG (:71) vì lib.rs nhận
      ra payload bản cài bằng đúng chỗ vắng mặt của nó. Sai một trong ba là bản cài không khởi
      động nổi Python — mà mọi gate trên máy dev vẫn xanh, vì máy dev không chạy bằng gói.
   ④ MỒI TRỎ ĐÚNG CHỖ, không chỉ đúng hình dạng (thêm 08/09, sau khi đo bốn chỗ chép cứng
      «python3.12» trong `dong-goi-engine.sh`): `PYTHONPATH` trong mồi phải trỏ vào một
      `lib/pythonX.Y/site-packages` CÓ THẬT trong gói, phải cùng bản với framework mồi gọi, và
      bản Python hai bên (engine/.venv ↔ gói) phải là một. Lý lẽ đầy đủ nằm ngay trên hai phép
      ấy — đây là ca «mọi phép ở trên xanh mà bản cài vẫn chết câm» duy nhất còn sót.

   CÒN MÙ Ở ĐÂU (ghi thẳng, đừng để ai tưởng đã kín): BYTE bên trong từng file `site-packages`.
   Một wheel vá tay, hay một `.so` bị đè bằng bản khác cùng version, vẫn lọt. So byte cả cây đòi
   mô hình hoá được ba phép biến đổi trên — giá cao hơn nhiều lần cái nó bắt thêm.

   GIÁ, ĐO CHỨ KHÔNG ĐOÁN: đọc tên ~39 thư mục mỗi bên + một lượt regex trên bootstrap.py — vài
   ms bên cạnh 1,32 s của phép byte. Không cache, cùng lẽ với khối trên.

   HAI ĐƯỜNG SỬA khi câu ① đỏ, cả hai đều đúng, chọn theo ý định: (a) thư viện MỚI là thật →
   `bash app/dong-goi-engine.sh`; (b) chỉ là gói nháp cài thử (ipython, ruff…) → gỡ nó khỏi
   `engine/.venv` chứ đừng gói 1,2 GB theo. */
const laWin = process.platform === 'win32';
/** PEP 503: `scikit_image` và `scikit-image` là MỘT tên — không chuẩn hoá là hai bên đá nhau. */
const chuanTen = (s) => s.toLowerCase().replace(/[-_.]+/g, '-');

/** Đường tới `site-packages` của một cây engine. `null` = không thấy (gọi bên gọi lo, ĐỎ). */
function timSitePackages(goc) {
  const venv = join(goc, '.venv');
  // Windows: venv để thư viện ở `Lib\site-packages`, không có tầng `pythonX.Y`
  // (docs/BO-CAI-WINDOWS.md §3.1).
  if (laWin) {
    const p = join(venv, 'Lib', 'site-packages');
    return existsSync(p) ? p : null;
  }
  const lib = join(venv, 'lib');
  if (!existsSync(lib)) return null;
  // KHÔNG chép cứng `python3.12`: đợt nâng 3.9 → 3.12 (19/08) đã đổi con số này một lần rồi.
  for (const ten of readdirSync(lib).filter((n) => /^python3\.\d+$/.test(n)).sort()) {
    const p = join(lib, ten, 'site-packages');
    if (existsSync(p)) return p;
  }
  return null;
}

/** `mediapipe-1.0.0.dist-info` → Map { 'mediapipe' → '1.0.0' }. */
function goiThuVien(sp) {
  const ra = new Map();
  for (const n of readdirSync(sp)) {
    if (!n.endsWith('.dist-info')) continue;
    const than = n.slice(0, -'.dist-info'.length);
    const gach = than.lastIndexOf('-');
    if (gach <= 0) continue;
    ra.set(chuanTen(than.slice(0, gach)), than.slice(gach + 1));
  }
  return ra;
}

// pip/setuptools chỉ dùng lúc CÀI thư viện — dong-goi-engine.sh:125-128 vứt chúng có chủ đích.
const BO_QUA_GOI = new Set(['pip', 'setuptools']);
let soGoiVenv = 0;
let soGhim = 0;
const spMa = timSitePackages(ENGINE);
const spGoi = timSitePackages(PAYLOAD);
if (!spMa) lech.push('.venv: không thấy site-packages trong engine/.venv — venv dev chưa dựng hoặc hỏng (chạy engine/bootstrap.py)');
if (!spGoi) lech.push('.venv: không thấy site-packages trong gói — bản cài sẽ không import nổi cv2');
if (spMa && spGoi) {
  const maGoi = goiThuVien(spMa);
  const goiGoi = goiThuVien(spGoi);
  // Một site-packages không có nổi mươi mục .dist-info là dấu hiệu DÒ SAI ĐƯỜNG, không phải dấu
  // hiệu «venv rỗng» — và một phép rỗng thì xanh vĩnh viễn. Ngưỡng thấp hơn 39 thật nhiều để
  // không đỏ oan khi ai đó gỡ bớt thư viện có chủ đích.
  if (maGoi.size < 10 || goiGoi.size < 10) {
    lech.push(`.venv: chỉ đọc được ${maGoi.size} .dist-info bên mã và ${goiGoi.size} bên gói (chờ ~39) — đường dò site-packages nhiều khả năng sai`);
  }
  /* HAI BÊN PHẢI CÙNG BẢN PYTHON.
     `timSitePackages` cố ý tự dò `python3.*` ở MỖI BÊN (đợt nâng 3.9 → 3.12 ngày 19/08 đã đổi
     con số này một lần), nên hai bên khác bản Python vẫn so được tên+bản gói với nhau và VẪN
     XANH. Đó chính là lỗ: dựng lại `engine/.venv` bằng Python 3.13 rồi quên gói lại thì gói còn
     `lib/python3.12` với đúng bộ thư viện cũ — mọi phép ở trên xanh, mà mã Python trong gói nay
     chạy bằng một ABI khác với thứ máy dev đo. Hỏi thẳng một câu, đỡ phải suy từ tên gói. */
  const banPy = (p) => (p.match(/python3\.\d+/) ?? ['(không rõ)'])[0];
  if (!laWin && banPy(spMa) !== banPy(spGoi)) {
    lech.push(`.venv: engine/.venv chạy ${banPy(spMa)} còn gói mang ${banPy(spGoi)} — venv đã dựng lại bằng Python khác mà chưa gói lại (dong-goi-engine.sh chép cứng «python3.12» ở bốn chỗ: :95 :107 :125 :133)`);
  }
  const venvThieu = [];
  const venvThua = [];
  const venvLechBan = [];
  for (const [ten, ban] of maGoi) {
    if (BO_QUA_GOI.has(ten)) continue;
    soGoiVenv += 1;
    if (!goiGoi.has(ten)) venvThieu.push(`${ten}==${ban}`);
    else if (goiGoi.get(ten) !== ban) venvLechBan.push(`${ten}: mã ${ban} ≠ gói ${goiGoi.get(ten)}`);
  }
  for (const [ten, ban] of goiGoi) {
    if (BO_QUA_GOI.has(ten)) continue;
    if (!maGoi.has(ten)) venvThua.push(`${ten}==${ban}`);
  }
  const gonDS = (ds) => `${ds.slice(0, 8).join(', ')}${ds.length > 8 ? `, … (${ds.length} mục)` : ''}`;
  if (venvThieu.length > 0) lech.push(`.venv: gói THIẾU thư viện có trong engine/.venv — ${gonDS(venvThieu)}`);
  if (venvThua.length > 0) lech.push(`.venv: gói THỪA thư viện không còn trong engine/.venv — ${gonDS(venvThua)}`);
  if (venvLechBan.length > 0) lech.push(`.venv: lệch BẢN — ${gonDS(venvLechBan)}`);

  // ② Dòng ghim ở bootstrap.py phải có mặt trong GÓI, đúng bản.
  const nguonBootstrap = readFileSync(join(ENGINE, 'bootstrap.py'), 'utf8');
  const ghim = [...nguonBootstrap.matchAll(/"([A-Za-z0-9_.\-]+)==([^"]+)"/g)]
    .map((m) => [chuanTen(m[1]), m[2]]);
  if (ghim.length < 9) {
    lech.push(`.venv: chỉ đọc được ${ghim.length} dòng ghim «tên==bản» trong engine/bootstrap.py (phải ≥ 9) — danh sách REQUIREMENTS đã bị định dạng lại, phép này đang rỗng`);
  }
  // mlx chỉ được cài trên Apple Silicon — soi ĐÚNG điều kiện `REQUIREMENTS.append("mlx==…")` ở bootstrap.py
  // (`not IS_WINDOWS and platform.machine() == "arm64"`); quên bỏ nó là chặn đứng bản dựng Windows.
  const coMlx = !laWin && process.arch === 'arm64';
  for (const [ten, ban] of ghim) {
    if (ten === 'mlx' && !coMlx) continue;
    soGhim += 1;
    const trongGoi = goiGoi.get(ten);
    if (trongGoi === undefined) lech.push(`.venv: ${ten} được GHIM ở bootstrap.py (${ban}) nhưng KHÔNG có trong gói`);
    else if (trongGoi !== ban) lech.push(`.venv: ${ten} — bootstrap.py khai ${ban}, gói có ${trongGoi}`);
  }
}

// ③ Hình dạng mồi. Chỉ hỏi ở BÊN GÓI: cây dev vẫn là venv bình thường, hỏi nó là đỏ oan.
if (laWin) {
  // lib.rs::interpreter() trên Windows tìm đúng đường này (docs/BO-CAI-WINDOWS.md §3.1).
  if (!existsSync(join(PAYLOAD, '.venv', 'Scripts', 'python.exe'))) {
    lech.push('.venv/Scripts/python.exe vắng trong gói — bản cài Windows sẽ không chạy nổi engine (docs/BO-CAI-WINDOWS.md §3.1)');
  }
} else {
  const hinhDang = (duong) => { try { return lstatSync(join(PAYLOAD, '.venv', ...duong)); } catch { return null; } };
  const moi = hinhDang(['bin', 'python3']);
  if (!moi || !moi.isFile() || moi.isSymbolicLink()) {
    lech.push('.venv/bin/python3 trong gói KHÔNG phải file thường — phải là mồi /bin/sh (dong-goi-engine.sh:96-116); một lối tắt trỏ ra Python máy dev là «Library not loaded», app chết câm trên máy khách');
  } else {
    /* MỒI PHẢI TRỎ VÀO KHO THƯ VIỆN CÓ THẬT.
       BẪY BỊ CHẶN Ở ĐÂY: con số bản Python bị CHÉP CỨNG ở BỐN chỗ rời nhau trong
       `dong-goi-engine.sh` — đường xoá pip/setuptools (:125-128), đường xoá mlx-include (:133),
       `PYTHONPATH=$DIR/lib/python3.12/site-packages` của mồi (:107) và framework
       `Versions/3.12` (:102) — trong khi cây `.venv` thì được `cp -R` NGUYÊN TRẠNG (:67), tức
       nó mang bản Python nào là do MÁY DEV quyết, không do script. Dựng lại venv bằng 3.13 rồi
       gói lại: `cp -R` chép sang `lib/python3.13/`, ba lệnh `rm -rf …python3.12…` im lặng không
       xoá gì (chúng có `2>/dev/null || true`), còn mồi vẫn chỉ PYTHONPATH vào
       `lib/python3.12/site-packages` — MỘT THƯ MỤC KHÔNG TỒN TẠI. Bản cài khởi động Python
       sạch không thư viện, `import cv2` nổ ở câu đầu tiên; máy dev không thấy gì vì máy dev
       không chạy bằng gói. Đợt nâng 3.9 → 3.12 (19/08) đã phải sửa bốn chỗ ấy bằng tay đúng một
       lần rồi — lần sau không ai nhớ hết, nên hỏi bằng máy.
       Đọc RUỘT mồi chứ không so byte cả file: mồi được phép sửa (thêm biến, đổi câu báo lỗi),
       chỉ hai con số này là hợp đồng với cây `.venv` nằm cạnh nó. */
    const chuMoi = readFileSync(join(PAYLOAD, '.venv', 'bin', 'python3'), 'utf8');
    const khoMoi = chuMoi.match(/lib\/(python3\.\d+)\/site-packages/);
    const khungMoi = chuMoi.match(/Python\.framework\/Versions\/(3\.\d+)\//);
    if (!khoMoi) {
      lech.push('.venv/bin/python3: không đọc được dòng PYTHONPATH «lib/pythonX.Y/site-packages» trong mồi — mồi đã bị viết lại và phép này đang RỖNG (một phép rỗng xanh vĩnh viễn còn tệ hơn không có phép)');
    } else {
      if (!existsSync(join(PAYLOAD, '.venv', 'lib', khoMoi[1], 'site-packages'))) {
        let coGi = '(không đọc được .venv/lib)';
        try { coGi = readdirSync(join(PAYLOAD, '.venv', 'lib')).join(', ') || '(rỗng)'; } catch { /* giữ câu trên */ }
        lech.push(`.venv: mồi trỏ PYTHONPATH vào lib/${khoMoi[1]}/site-packages nhưng gói KHÔNG có thư mục đó (gói đang có: ${coGi}) — bản cài chạy Python SẠCH, «import cv2» nổ ngay câu đầu`);
      }
      if (khungMoi && `python${khungMoi[1]}` !== khoMoi[1]) {
        lech.push(`.venv: mồi gọi framework Python ${khungMoi[1]} nhưng nạp thư viện của ${khoMoi[1]} — sai ABI, cv2/numpy báo «incompatible» (dong-goi-engine.sh:102 và :107 phải cùng một con số)`);
      }
    }
  }
  // `bin/python` có HAI hình dạng ĐÚNG, và đây là chỗ dễ viết sai nhất trong cả khối này —
  // đo được 08/09 khi trỏ cổng vào `SKY Engine.app/Contents/Resources/engine`: trong
  // `engine-payload/` nó là LỐI TẮT `python3` (dong-goi-engine.sh:117), nhưng khi Tauri chép
  // resources vào `.app` thì bộ đóng gói ĐI THEO lối tắt và đẻ ra một BẢN SAO 1191 B. Cả hai
  // đều chạy đúng. Đòi cứng «phải là lối tắt» là false-red cho mọi lượt soi bên trong .app —
  // tức là giết chính cái cửa CHECK_PAYLOAD_ROOT sinh ra để đi qua.
  // Cái PHẢI chặn vẫn chặn: một lối tắt trỏ RA NGOÀI gói (về Python máy dev, hay /usr/bin/python3)
  // — trên máy khách nó trỏ vào hư không, hoặc tệ hơn: chạy bằng Python 3.9 của hệ thống với
  // site-packages cp312, «incompatible ABI».
  const loiTat = hinhDang(['bin', 'python']);
  if (!loiTat) {
    lech.push('.venv/bin/python vắng trong gói — dong-goi-engine.sh:117 dựng nó');
  } else if (loiTat.isSymbolicLink()) {
    let dich = '';
    try { dich = readlinkSync(join(PAYLOAD, '.venv', 'bin', 'python')); } catch { dich = '(không đọc được)'; }
    if (dich !== 'python3') {
      lech.push(`.venv/bin/python là lối tắt trỏ ra «${dich}» — phải trỏ TƯƠNG ĐỐI tới python3 trong chính gói (dong-goi-engine.sh:117); trỏ ra ngoài là bản cài chạy Python của máy dev`);
    }
  } else if (!loiTat.isFile()
             || readFileSync(join(PAYLOAD, '.venv', 'bin', 'python')).compare(
                  readFileSync(join(PAYLOAD, '.venv', 'bin', 'python3'))) !== 0) {
    lech.push('.venv/bin/python không phải lối tắt tới python3 mà cũng KHÔNG trùng byte với python3 — một thứ lạ đã thay chỗ mồi');
  }
  if (existsSync(join(PAYLOAD, '.venv', 'pyvenv.cfg'))) {
    lech.push('.venv/pyvenv.cfg CÒN trong gói — nó phải bị xoá (dong-goi-engine.sh:71); lib.rs nhận ra payload bản cài bằng đúng chỗ vắng mặt của nó');
  }
}

if (lech.length > 0) {
  // «chỗ» chứ không còn «file»: từ 08/09 mảng này gộp cả lỗi `.venv` (thiếu một GÓI Python, lệch
  // BẢN, hỏng hình dạng mồi) — những thứ không đếm được bằng file. Đếm sai đơn vị thì người đọc
  // log đi tìm nhầm thứ.
  console.error(`✗ Gói engine LỆCH so với mã engine ở ${lech.length} chỗ — bản cài sẽ chạy mã/thư viện cũ.`);
  console.error(`  ${lech.slice(0, 20).join('\n  ')}${lech.length > 20 ? `\n  … còn ${lech.length - 20} chỗ` : ''}`);
  console.error('  Chạy:  bash app/dong-goi-engine.sh   rồi build lại.');
  process.exit(1);
}
const giay = ((Date.now() - t0) / 1000).toFixed(2);
console.log(`✓ Gói engine: ${soFile} file khớp TỪNG BYTE với mã `
            + `(${(daDoc / 1073741824).toFixed(2)} GB đọc trong ${giay} s) — cho qua.`);
// In RIÊNG một dòng cho `.venv`: nó là phép DUY NHẤT canh 578 MB thư viện Python, và một phép
// không in gì ra là một phép không ai biết nó có chạy hay không.
console.log(`✓ .venv: ${soGoiVenv} gói Python khớp tên+bản (hai chiều), ${soGhim} dòng ghim `
            + `bootstrap.py đúng bản trong gói, mồi/pyvenv.cfg đúng hình dạng — cho qua.`);
