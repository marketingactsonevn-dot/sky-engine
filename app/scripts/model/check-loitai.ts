/**
 * GATE `check:model:loitai` — MỖI MÃ LỖI TẢI MODEL MỘT CÂU, VÀ CÂU ẤY KHÔNG ĐƯỢC NÓI DỐI
 * (12/09, phát hiện C41).
 *
 * =================================================================================================
 * GATE NÀY CANH BA THỨ, VÀ THỨ THỨ HAI MỚI LÀ THỨ QUAN TRỌNG
 * =================================================================================================
 * ① **PHÂN NHÁNH**: năm mã lỗi của `kho_model.rs` phải ra NĂM câu khác nhau, mã lạ ra câu mặc định.
 * ② **KHÔNG NÓI DỐI**: hai ca mà bản trước 12/09 nói sai phải nói đúng bằng chữ.
 *     · `thieu-dung-luong` — Rust từ chối TRƯỚC khi chạy curl, chưa một byte nào được tải, nên câu
 *       KHÔNG được chứa «continue from where it left off».
 *     · `sai-bam` — `kho_model::tai` gọi `remove_file(&part)` NGAY TRƯỚC khi trả mã này, nên câu
 *       KHÔNG được hứa nối tiếp; nó phải nói «starts over / from the beginning».
 *   Gate ĐỌC THẲNG `kho_model.rs` để chứng minh dòng `remove_file` ấy còn đó — nếu ngày nào đó
 *   Rust đổi ý và GIỮ `.dangtai` lại, thì câu «tải lại từ đầu» mới là câu nói dối, và gate phải
 *   đỏ để người sửa biết mình vừa làm lệch hai đầu.
 * ③ **HỢP ĐỒNG HAI ĐẦU**: mọi tiền tố trong `TIEN_TO_LOI_TAI` phải có mặt thật trong
 *   `kho_model.rs`, và mọi `format!("…")` mã lỗi của `kho_model::tai` phải có nhánh ở bảng TS.
 *   Không có gate này thì đổi một đầu là câu lặng lẽ rơi về nhánh mặc định — tức quay đúng về
 *   cái bệnh mà `loiTaiCopy.ts` sinh ra để chữa, và không một lỗi biên dịch nào báo.
 *
 * NEGATIVE CONTROL (§P-12 of `docs/BAY-CHUNG.md` — the red control RUNS EVERY TIME, not once when
 * the gate was built): the gate runs its detector on a FAKE message table with the old bug (one message
 * for every code) and requires a catch. No catch ⇒ the whole run is discarded and no number is reported.
 */
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { TIEN_TO_LOI_TAI, loiTaiCopy, type LoiTaiCopy } from '../../src/lib/model/loiTaiCopy';
import { translate } from '../../src/lib/i18n';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const KHO_MODEL = readFileSync(join(APP, 'src-tauri', 'src', 'kho_model.rs'), 'utf8');

let dat = 0;
let truot = 0;
function check(nhan: string, ok: boolean, chiTiet = '') {
  if (ok) {
    dat += 1;
    console.log(`  ✓ ${nhan}`);
  } else {
    truot += 1;
    console.log(`  ✗ ${nhan}${chiTiet ? ` — ${chiTiet}` : ''}`);
  }
}

/* ══ ĐỐI CHỨNG ĐỎ — bộ dò có bắt được ĐÚNG cái bệnh cũ không ════════════════════════════════ */
const CAU_CU = 'The download stopped before finishing — press Retry to continue from where it left off.';
const BANG_GIA = (_ma: string | null): LoiTaiCopy => ({ caption: CAU_CU, nhanh: 'khac' });
/* ⚠️ BẢN ĐẦU CỦA KHỐI NÀY LÀ MỘT TAUTOLOGY, và người soi bắt được (12/09). Nó viết
   `BANG_GIA = () => ({ caption: CAU_CU })` rồi kiểm `cauGia.size !== 1` và
   `BANG_GIA(...).caption.includes('left off')` — cả hai vế ĐÚNG THEO CẤU TẠO của chính hằng vừa
   viết, nên «đối chứng đỏ» ấy không bao giờ đỏ được dù bộ dò có mù hoàn toàn.

   Đối chứng ĐÚNG phải chạy CHÍNH BỘ PHÉP của cổng lên bảng GIẢ và đòi chúng TRƯỢT. Dưới đây là
   ba phép đắt nhất của cổng (năm mã ra năm câu · đĩa đầy không hứa «tiếp tục» · sai băm không hứa
   «tiếp tục») đem chạy lên bảng một-câu-cho-cả-năm của bản trước 12/09. */
{
  const MA_GIA = ['thieu-dung-luong:1:2', 'sai-bam: a.onnx', 'thieu-byte:a:1:2', 'tai-that-bai: a', 'khong-chay-duoc-curl: x'];
  const batDuoc = [
    new Set(MA_GIA.map((m) => BANG_GIA(m).caption)).size === 5,      // «năm câu» — bảng giả chỉ có 1
    !BANG_GIA('thieu-dung-luong:1:2').caption.includes('left off'),  // «đĩa đầy không hứa tiếp tục»
    !BANG_GIA('sai-bam: a').caption.includes('left off'),            // «sai băm không hứa tiếp tục»
  ];
  const soTruot = batDuoc.filter((x) => !x).length;
  if (soTruot !== 3) {
    console.error('✗ check:model:loitai — ĐỐI CHỨNG ĐỎ TRƯỢT: ba phép đắt nhất của cổng chạy lên\n' +
      `  bảng MANG BỆNH CŨ mà chỉ ${soTruot}/3 phép đỏ. Bàn đo mù ⇒ vứt cả lượt.`);
    process.exit(1);
  }
  console.log(`  ✓ đối chứng đỏ: ba phép đắt nhất đều ĐỎ trên bảng mang bệnh cũ (${soTruot}/3)`);
}

console.log('\n─── ① PHÂN NHÁNH — năm mã, năm câu, và mã lạ có câu mặc định');
const MA_THU: Array<[string, LoiTaiCopy['nhanh']]> = [
  ['thieu-dung-luong:1000000:6966031438', 'thieu-dung-luong'],
  ['sai-bam: flux-2-klein-4b-Q8_0.gguf', 'sai-bam'],
  ['thieu-byte:vocab.txt:11:231508', 'thieu-byte'],
  ['tai-that-bai: yolox_s.onnx', 'mang'],
  ['khong-chay-duoc-curl: No such file', 'bo-tai-khong-chay'],
];
for (const [ma, nhanh] of MA_THU) {
  check(`«${ma.split(':')[0]}» rơi vào nhánh ${nhanh}`, loiTaiCopy(ma, 1).nhanh === nhanh, loiTaiCopy(ma, 1).nhanh);
}
const cauRieng = new Set(MA_THU.map(([ma]) => loiTaiCopy(ma, 6_966_031_438).caption));
check('năm mã ra NĂM câu khác nhau (bệnh cũ: một câu cho cả năm)', cauRieng.size === 5, `${cauRieng.size} câu`);
check('mã lạ ra câu mặc định', loiTaiCopy('mot-ma-chua-ai-thay', 1).nhanh === 'khac');
check('không có lỗi (null) cũng ra câu mặc định, không nổ', loiTaiCopy(null).caption === CAU_CU);
check('chuỗi rỗng cũng ra câu mặc định', loiTaiCopy('   ').caption === CAU_CU);

console.log('\n─── ② KHÔNG NÓI DỐI — hai ca mà bản trước 12/09 nói sai');
{
  const dayDia = loiTaiCopy('thieu-dung-luong:1000000:6966031438');
  check('đĩa đầy KHÔNG hứa «tiếp tục từ chỗ đang dở»', !dayDia.caption.includes('left off'), dayDia.caption);
  check('đĩa đầy nói ĐÚNG hai con số Rust vừa đo',
    dayDia.captionVars?.conLai === '7.0 GB' && dayDia.captionVars?.trong === '1.0 MB',
    JSON.stringify(dayDia.captionVars));

  const saiBam = loiTaiCopy('sai-bam: a.onnx', 6_966_031_438);
  check('sai băm KHÔNG hứa «tiếp tục từ chỗ đang dở»', !saiBam.caption.includes('left off'), saiBam.caption);
  check('sai băm NÓI RÕ là tải lại từ đầu',
    /starts over|from the beginning/.test(saiBam.caption), saiBam.caption);
  check('sai băm nói đúng con số phải tải lại', saiBam.captionVars?.tong === '7.0 GB');
  check('sai băm KHÔNG có cỡ bộ vẫn ra câu đúng nghĩa',
    /from the beginning/.test(loiTaiCopy('sai-bam: a.onnx').caption));

  // Câu «tải lại từ đầu» chỉ ĐÚNG chừng nào Rust còn xoá bản tải dở. Đọc thẳng mã để biết.
  const than = KHO_MODEL.slice(KHO_MODEL.indexOf('pub async fn tai('));
  const iBam = than.indexOf('bam_sha256(&part)?');
  const iXoa = than.indexOf('remove_file(&part)', iBam);
  const iTra = than.indexOf('sai-bam', iBam);
  check('Rust VẪN xoá `.dangtai` ngay trước khi trả `sai-bam` (nếu không, câu TS thành lời nói dối)',
    iBam > 0 && iXoa > iBam && iTra > iXoa, `bam=${iBam} xoa=${iXoa} tra=${iTra}`);

  const thieuByte = loiTaiCopy('thieu-byte:a:1:2');
  check('thiếu byte VẪN nói «tiếp tục từ chỗ đang dở» — ở đây đó là câu ĐÚNG',
    thieuByte.caption.includes('left off'), thieuByte.caption);
  check('Rust GIỮ `.dangtai` ở ca thiếu byte (chỉ xoá khi part DÀI HƠN file thật)',
    /if nhan > muc\.byte \{\s*\n\s*let _ = std::fs::remove_file\(&part\);/.test(KHO_MODEL));
}

console.log('\n─── ③ HỢP ĐỒNG HAI ĐẦU — TS và Rust không được trôi khỏi nhau');
for (const tt of TIEN_TO_LOI_TAI) {
  const goc = tt.replace(/:$/, '');
  check(`Rust còn sinh mã «${goc}»`, KHO_MODEL.includes(`"${goc}`) || KHO_MODEL.includes(`format!("${goc}`),
    'không thấy trong kho_model.rs');
}
{
  // Chiều ngược: mọi mã lỗi «có dấu hai chấm/khoảng trắng» mà `tai()` sinh ra phải có nhánh TS.
  const than = KHO_MODEL.slice(KHO_MODEL.indexOf('pub async fn tai('), KHO_MODEL.indexOf('pub enum KetQuaHuy'));
  const sinh = [...than.matchAll(/format!\("([a-z-]+)[:"]/g)].map((m) => m[1]);
  const boQua = new Set(['khong-tao-duoc-kho', 'khong-xoa-duoc-file-sai', 'khong-doi-ten-duoc', 'join', 'wait']);
  const thieuNhanh = [...new Set(sinh)]
    .filter((m) => !boQua.has(m))
    .filter((m) => loiTaiCopy(`${m}: x`).nhanh === 'khac');
  check('mọi mã lỗi `tai()` sinh ra đều có nhánh riêng ở bảng TS', thieuNhanh.length === 0,
    `thiếu nhánh: ${thieuNhanh.join(', ')}`);
}

console.log('\n─── ④ BẢN DỊCH — mọi câu mới phải có tiếng Việt, và biến thế phải được thế');
for (const [ma] of MA_THU) {
  const c = loiTaiCopy(ma, 6_966_031_438);
  const vi = translate('vi', c.caption, c.captionVars);
  check(`«${c.nhanh}» có bản Việt`, vi !== c.caption || c.caption === CAU_CU, vi);
  check(`«${c.nhanh}» không còn dấu {…} chưa thế`, !/\{[a-zA-Z]+\}/.test(vi), vi);
}

console.log('');
if (truot > 0) {
  console.log(`✗ check:model:loitai ĐỎ — ${truot} phép trượt (${dat} đạt).`);
  console.log('  Bảng câu: app/src/lib/model/loiTaiCopy.ts · mã lỗi: app/src-tauri/src/kho_model.rs');
  process.exit(1);
}
console.log(`✓ check:model:loitai — ${dat} phép · 5 mã lỗi, 5 câu · 2 ca nói dối đã đóng · hợp đồng TS↔Rust khớp`);
