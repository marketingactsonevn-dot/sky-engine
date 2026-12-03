/** Gate nối trọn tab Sinh ảnh: kho TS/Rust, tải model, lưu ảnh và hợp đồng IPC. */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DANH_SACH_TRANG, KHO_CHUNG } from '../../src/lib/sdcpp/model';
import { translate } from '../../src/lib/i18n';

const APP = dirname(dirname(dirname(fileURLToPath(import.meta.url))));
const read = (p: string) => readFileSync(join(APP, p), 'utf8');
const rust = read('src-tauri/src/sdcpp.rs');
/* MÁY TẢI DỌN SANG `kho_model.rs` (12/09, gộp C43): bảy họ model dùng CHUNG một vòng tải, nên hai
   phép dưới đây phải soi ở đó chứ không ở `sdcpp.rs`. Soi tiếp ở `sdcpp.rs` là một gate xanh trên
   một file không còn giữ sự thật ấy — đúng loại đồng hồ chờ mà repo này cấm. Thêm luôn phép
   «sdcpp có UỶ QUYỀN cho máy chung», để lượt sau ai đó chép lại vòng tải vào `sdcpp.rs` là đỏ. */
const khoModel = read('src-tauri/src/kho_model.rs');
const lib = read('src-tauri/src/lib.rs');
const cua = read('src/lib/sdcpp/cuaSinhAnh.ts');
const panel = read('src/components/panels/AiPanel.tsx');
const aive = read('src-tauri/src/aive.rs');

let passed = 0;
let failed = 0;
function check(name: string, ok: boolean, detail = ''): void {
  if (ok) { passed += 1; console.log(`  ✓ ${name}`); }
  else { failed += 1; console.log(`  ✗ ${name}${detail ? ` — ${detail}` : ''}`); }
}

console.log('\n═══ GATE SDCPP: DÂY HOÀN CHỈNH ═══');
check('KHO_CHUNG Rust khớp TS từng chữ', rust.includes(`const KHO_CHUNG: &str = "${KHO_CHUNG}";`));
for (const m of DANH_SACH_TRANG) {
  check(`Rust ghim tên ${m.ten}`, rust.includes(`"${m.ten}"`));
  check(`Rust ghim byte ${m.ten}`, rust.includes(m.byte.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '_')) || rust.includes(String(m.byte)));
  check(`Rust ghim SHA-256 ${m.ten}`, rust.includes(m.sha256));
  check(`Rust ghim URL ${m.ten}`, rust.includes(`https://huggingface.co/${m.khoHF}/resolve/main/${m.duongHF}`));
}

for (const cmd of ['sdcpp_tai_trong_so', 'sdcpp_luu_anh']) {
  check(`JS gọi ${cmd}`, cua.includes(`'${cmd}'`));
  check(`Rust có lệnh ${cmd}`, new RegExp(`pub (?:async )?fn ${cmd}\\b`).test(rust));
  check(`lib.rs đăng ký ${cmd}`, lib.includes(`sdcpp::${cmd},`));
}
check('bộ tải CHUNG có resume .dangtai + --continue-at',
  khoModel.includes('.dangtai') && khoModel.includes('--continue-at'));
check('bộ tải CHUNG kiểm SHA-256 trước khi đổi tên',
  read('src-tauri/src/model_files.rs').includes('/usr/bin/shasum') && khoModel.includes('crate::model_files::sha256_file as bam_sha256') && khoModel.includes('sai-bam')
  && khoModel.indexOf('bam_sha256(&part)') < khoModel.indexOf('std::fs::rename(&part, &dich)'));
check('sdcpp UỶ QUYỀN cho máy tải chung, không giữ bản sao thứ hai',
  rust.includes('kho_model::tai(') && !rust.includes('--continue-at'));
/* HM-AI-23 — MỘT CHỖ ĐĂNG KÝ CON. Tới 24/09 `sdcpp.rs` giữ một bản chép tay của
   `kho_model::dang_ky_con` thiếu đúng lệnh giết: huỷ rơi vào khe sau spawn thì trả `da-huy` mà
   sd-cli vẫn sống (đo: 45,3 ms tới SIGPIPE, rồi zombie tới khi app thoát). Phép hành vi là
   `cargo test huy_sau_spawn_truoc_dang_ky_giet_ca_con_lan_chau`; hai phép dưới giữ HÌNH để bản
   chép thứ ba không mọc lại. Soi mã đã bỏ dòng chú thích (chú thích ở đây gọi thẳng tên hàm). */
{
  const ma = rust.replace(/^\s*\/\/.*$/gm, '');
  check('sd-cli vào sổ QUA `kho_model::dang_ky_con` (giết con khi mộ đã cắm), không tự `con.insert`',
    ma.includes('kho_model::dang_ky_con(') && !/\.con\.insert\(/.test(ma));
  const i = ma.indexOf('fn lenh_sd_cli(');
  const than = i < 0 ? '' : ma.slice(i, ma.indexOf('\n}\n', i));
  check('lệnh spawn sd-cli dựng NHÓM RIÊNG — điều kiện để `kill_group` trúng (N-sexies-6)',
    than.includes('process_group(0)') && ma.includes('lenh_sd_cli(&sd, &args)'));
}
/* Ba luật của máy tải CHUNG (`kho_model::tai`) — trước đây chỉ được canh trên một bộ lập kế hoạch TS
   mà app không chạy; nay canh thẳng trên hàm Rust đang tải. */
{
  const i = khoModel.indexOf('pub async fn tai(');
  const than = i < 0 ? '' : khoModel.slice(i, khoModel.indexOf('\n}\n', i));
  const iBam = than.indexOf('return Err(format!("sai-bam:');
  const iThieu = than.indexOf('return Err(format!("thieu-byte:');
  check('BĂM SAI ⇒ xoá `.dangtai` rồi mới báo lỗi (lần sau tải lại từ đầu, không nối vào rác)',
    iBam > 0 && than.lastIndexOf('std::fs::remove_file(&part)', iBam) > than.lastIndexOf('bam_sha256(&part)', iBam));
  check('THIẾU BYTE ⇒ chỉ xoá khi DÀI HƠN file thật; ngắn hơn thì GIỮ để lần sau tiếp tục',
    iThieu > 0 && /if nhan > muc\.byte \{\s*let _ = std::fs::remove_file\(&part\);\s*\}\s*return Err\(format!\("thieu-byte:/.test(than));
  check('cửa HUỶ đứng TRƯỚC mỗi lần spawn curl (cú huỷ rơi vào khe giữa hai file chặn được file kế)',
    // 24/09 (HM-KT-01): lệnh curl dựng ở `lenh_curl` (để máy đo cú Huỷ đẻ curl qua ĐÚNG cấu hình) —
    // chỗ SPAWN trong `tai` là lời gọi `lenh_curl(`; khuôn cũ `lenh("…curl")` vẫn được nhận.
    than.indexOf('l.mo.remove(&id_tai)') > 0 && than.indexOf('l.mo.remove(&id_tai)') < than.search(/lenh(?:_nhom)?\("[^"]*curl"\)|lenh_curl\(/));
}
check('bộ tải phát tiến độ cho UI', rust.includes('sdcpp-tai') && cua.includes("listen<TienDoTaiTrongSo>('sdcpp-tai'"));
/* 04/09: nút Tải chuyển lên thẻ model dùng chung của Trung tâm cấu hình (`ModelCard`), panel AI
   chỉ còn nói «chưa cài» và trỏ lên hub — nên tra ở ModelCard + từ điển mảnh hub. */
const modelCard = read('src/components/model/ModelCard.tsx');
const tuDienRetouch = read('src/lib/i18n.retouch.ts');
/* 12/09 — HỎI CÂU THẬT, KHÔNG HỎI KHOÁ NẰM Ở FILE NÀO.
   Phép cũ đòi `'Download':` phải nằm TRONG `i18n.hub.ts`. Lượt dọn «một khoá, một nhà» (12/09,
   `check:i18n:vacham`) dời khoá ấy sang mảnh khác — khoá VẪN dịch ra «Tải về», nhưng phép cũ
   đỏ. Một cổng ghim ĐƯỜNG ĐI của sự thật thay vì ghim CHÍNH sự thật thì mỗi lượt dọn kiến trúc
   là một lượt đỏ oan, và đỏ oan dạy người ta nới cổng.
   Nay hỏi bằng `translate` — CHÍNH hàm app chạy: nút có chữ Việt hay không. Chặt hơn phép cũ:
   phép cũ vẫn xanh nếu ai đó khai `'Download': 'Download'`. */
check('thẻ model có nút Tải, và nó nói tiếng Việt',
  modelCard.includes("t('Download')") && translate('vi', 'Download') === 'Tải về',
  `translate(vi,'Download') = ${JSON.stringify(translate('vi', 'Download'))}`);
check('panel có Giữ bản này / Keep This One cho ảnh sinh', panel.includes("t('Keep This One')") && tuDienRetouch.includes("'Keep This One': 'Giữ bản này'"));
check('dọn sân tạm gồm cả JPG và PNG',
  aive.includes('eq_ignore_ascii_case("jpg")') && aive.includes('eq_ignore_ascii_case("png")'));

console.log(`\n${failed === 0 ? '✓' : '✗'} ${passed} phép xanh, ${failed} phép đỏ\n`);
process.exit(failed === 0 ? 0 : 1);
