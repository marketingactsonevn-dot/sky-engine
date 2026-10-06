/**
 * SINH `updates.json` CHO BẢN VỪA DỰNG — bước ⑦ của `docs/PHAT-HANH.md`.
 *
 * VÌ SAO CÓ FILE NÀY: manifest có sáu trường, ba trong số đó (version · dấu build · sha256) đã
 * nằm sẵn trong bản vừa dựng và việc gõ tay chúng chỉ tạo cơ hội sai. Sai `build` thì hậu quả im
 * lặng đúng kiểu tệ nhất: app so NGÀY trong dấu build để quyết định có báo bản mới không, gõ
 * nhầm một chữ số là cả studio không bao giờ thấy dải báo — và không ai biết để mà sửa.
 *
 * CHẠY: `node app/scripts/sinh-updates-json.mjs "<đường dẫn .dmg>"`
 * (make-dmg.sh gọi sẵn ở cuối; chạy tay khi muốn sinh lại cho một file .dmg cũ.)
 *
 * ĐỂ LẠI GÌ CHO NGƯỜI: đúng một trường `url` — link chia sẻ của file .dmg trên Drive, thứ chỉ có
 * sau khi Đại ca kéo file lên. Script điền `"<DÁN LINK CHIA SẺ .DMG Ở ĐÂY>"` và **nói ra** ở
 * dòng cuối, thay vì để trống lặng lẽ rồi người dùng bấm «Tải về» ra một dải báo chết.
 */
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync, statSync, mkdtempSync, rmSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const dmg = process.argv[2];
if (!dmg || !existsSync(dmg)) {
  console.error('✗ Dùng: node app/scripts/sinh-updates-json.mjs "<đường dẫn .dmg>"');
  process.exit(1);
}

/** Version của bản dựng — nguồn sự thật là tauri.conf.json, cùng chỗ Info.plist lấy. */
const conf = JSON.parse(readFileSync(join(APP, 'src-tauri', 'tauri.conf.json'), 'utf8'));
const version = String(conf.version ?? '').trim();
if (!version) {
  console.error('✗ tauri.conf.json không có `version`.');
  process.exit(1);
}

/**
 * Dấu build lấy TỪ CHÍNH BINARY trong .dmg chứ không từ giờ hệ thống: file .dmg có thể được sinh
 * lại từ một .app dựng lúc khác, và thứ app đem đi so là chuỗi nằm trong binary.
 */
function dauBuild(duongDmg) {
  // Luôn đọc CHÍNH file được yêu cầu; volume cùng tên có thể thuộc một DMG khác đang mở.
  const vol = mkdtempSync(join(tmpdir(), 'sky-manifest-'));
  let mounted = false;
  try {
    execFileSync('/usr/bin/hdiutil', ['attach', duongDmg, '-readonly', '-noautoopen', '-mountpoint', vol, '-quiet']);
    mounted = true;
    const bin = join(vol, 'SKY Engine.app', 'Contents', 'MacOS', 'retouch-engine');
    if (!existsSync(bin)) return null;
    /* ĐỌC BINARY BẰNG NODE, KHÔNG GỌI `strings`: `/usr/bin/strings` là vỏ `xcrun` — trên máy chưa
       cài Command Line Tools nó bật hộp thoại đòi cài (đúng cái bẫy `/usr/bin/python3` đã trả giá
       19/08) hoặc thoát lỗi. `latin1` giữ nguyên từng byte thành ký tự nên regex ASCII chạy đúng
       trên dữ liệu nhị phân; binary ~30 MB nên đọc một lượt là được. */
    const raw = readFileSync(bin).toString('latin1');
    /* TÌM MỐC NGÀY TRƯỚC, RỒI LÙI LẤY TOKEN — không neo `\b` hai đầu.
       Trong binary các hằng chuỗi nằm sát nhau, không có byte 0 ngăn: đo thật ra
       "_HOMEnogit 2026-08-22T04:31CmdOrCtrl+Q". Cả hai đầu đều dính ký tự chữ nên mọi `\b`
       đều trượt và dấu build thành «không đọc được» (mất 20 phút mới thấy). Ngày thì có khuôn
       cứng, lùi lại một token là ra hash — cách này miễn nhiễm với hàng xóm. */
    const ng = raw.match(/20\d{2}-\d{2}-\d{2}T\d{2}:\d{2}/);
    if (!ng) return null;
    const truoc = raw.slice(Math.max(0, ng.index - 16), ng.index);
    if (!truoc.endsWith(' ')) return null;
    const tok = truoc.trimEnd().match(/(nogit|[0-9a-f]{7,12}\+?)$/);
    return tok ? `${tok[1]} ${ng[0]}` : null;
  } catch {
    return null;
  } finally {
    if (mounted) {
      try {
        execFileSync('/usr/bin/hdiutil', ['detach', vol, '-quiet']);
        mounted = false;
      } catch {
        /* volume có thể đã được nhả bởi người khác — không phải lỗi của bước này */
      }
    }
    // Không xoá đệ quy mountpoint nếu detach thất bại.
    if (!mounted) rmSync(vol, { recursive: true, force: true });
  }
}

const build = dauBuild(dmg);
const sha256 = createHash('sha256').update(readFileSync(dmg)).digest('hex');
const minMacos = String(conf.bundle?.macOS?.minimumSystemVersion ?? '13.3');
/* KỲ ĐÁNH SỐ — cùng hằng và cùng công thức với `vongdoi.rs::KY_DANH_SO`/`seq_cua`. Kỳ 2 bắt đầu
   04/09 khi số bản cài đặt lại 6.1 → 2.0; kỳ 3 bắt đầu 07/09 (2.9 → 1.2); **kỳ 4 bắt đầu 27/09** (3.5 → 1.1).
   `seq` trong manifest là thứ app so TRƯỚC khi so số, nên giữ kỳ cũ qua một lần đặt lại số là làm
   mọi máy đã cài im lặng không bao giờ thấy bản mới. Lý do đầy đủ ở `vongdoi.rs`. */
const KY_DANH_SO = 4;
const seqCua = (v) => {
  const [a = 0, b = 0, c = 0] = String(v).split('.').map((x) => Math.min(99, parseInt(x, 10) || 0));
  return KY_DANH_SO * 1_000_000 + a * 10_000 + b * 100 + c;
};
const seq = seqCua(version);

const manifest = {
  version,
  seq,
  ...(build ? { build } : {}),
  url: '<DÁN LINK CHIA SẺ .DMG Ở ĐÂY>',
  minMacos,
  sha256,
};

const out = join(dirname(dmg), 'updates.json');
writeFileSync(out, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');

const mb = (statSync(dmg).size / 1024 / 1024).toFixed(0);
console.log(`✓ ${out}`);
console.log(`  version ${version} · build ${build ?? '(KHÔNG ĐỌC ĐƯỢC — app sẽ không báo bản mới khi trùng version!)'}`);
console.log(`  dmg ${basename(dmg)} (${mb} MB) · sha256 ${sha256.slice(0, 16)}…`);
console.log('');
console.log('  CÒN MỘT VIỆC TAY: kéo .dmg lên thư mục Drive «SKY Engine Update», chuột phải →');
console.log('  Chia sẻ → Sao chép liên kết, dán vào trường "url" của updates.json, rồi kéo nốt');
console.log('  updates.json lên (ghi đè bản cũ). Không dán link thì dải báo mới không tải được gì.');
if (!build) process.exitCode = 2;
