/**
 * GATE `check:ai:hoso` — §7 «Detect → select → erase» of `docs/WS-RETOUCH-AI.md` still describes what the code does.
 *
 * Gates that read CODE (`check:sam`, `check:ground`, `check:detect`) stay green when the doc stops describing the
 * mechanism. A gate that only greps the doc is fake: it stays green forever. So every number is read from the CODE
 * first and then looked up in §7, and the gate fails in both directions (code changed without the doc, or the doc
 * trimmed without the code). It reads only the §7 slice (from `## 7 ·` to the next `## `), never the whole file.
 *
 * Checks:
 *   1. §7 exists.
 *   2. §7 names the seven pieces of the path: `VungChonOverlay`, `ListRow`, `aiErase`, `gotMatNa`, `/detect`,
 *      `/ground`, `/segment`.
 *   3. The box cap `TRAN_TRAN_HOP` in `engine/retouch/segment_anything.py` appears in §7 (1.6 or 1,6).
 *   4. The three model-store sizes (MB) in `app/src/lib/i18n.retouch.ts` appear in §7.
 *   5. `_chon_phuong_an` still keeps two separate rules (point ⇒ area, box ⇒ IoU inside the box).
 *   6. «Rộng hơn»/«Hẹp hơn» (`t('Wider')`/`t('Tighter')`) exist in `AiPanel.tsx` and in §7.
 *   7. «Tìm gì?» (`t('Find what?')`) exists in `AiPanel.tsx` and in §7.
 * It never pins line numbers of `AiPanel.tsx`: only measured numbers and identifiers, which force a doc change.
 *
 * Negative controls (each must turn the gate red): delete the ⑤ «two rules» block from §7 · set
 * `TRAN_TRAN_HOP = 1.8` (check 3) · change one MB size in `i18n.retouch.ts` (check 4) · merge the two rules into
 * `argmax(dien_tich)` (check 5). If the `TRAN_TRAN_HOP` control cannot turn it red, the gate is only counting words
 * and must be thrown away.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const APP = dirname(dirname(dirname(fileURLToPath(import.meta.url))));
const GOC = dirname(APP);

let dat = 0;
let truot = 0;
const check = (nhan: string, ok: boolean, chiTiet = '') => {
  if (ok) {
    dat += 1;
    console.log(`  ✓ ${nhan}`);
  } else {
    truot += 1;
    console.log(`  ✗ ${nhan} — ${chiTiet}`);
  }
};

const doc = (duong: string): string => readFileSync(join(GOC, duong), 'utf8');

const SPEC = doc('docs/WS-RETOUCH-AI.md');
const SAM = doc('engine/retouch/segment_anything.py');
const PANEL = doc('app/src/components/panels/AiPanel.tsx');
const I18N = doc('app/src/lib/i18n.retouch.ts');

/* ── 1 · §7 CÓ THẬT, VÀ CẮT LẤY ĐÚNG VÙNG ĐO ─────────────────────────────────────────────
   Mọi phép sau đều soi trong VÙNG NÀY chứ không soi cả file: chữ «1,6» hay «ListRow» rơi vãi ở
   mục khác là chuyện thường — đo cả file thì gate xanh nhờ may mắn. Vùng = từ heading `## 7 ·`
   tới heading `## ` kế tiếp. */
console.log('\n─── 1 · §7 có thật trong `docs/WS-RETOUCH-AI.md`');
const dauMuc = SPEC.indexOf('\n## 7 ·');
check('`docs/WS-RETOUCH-AI.md` có heading `## 7 ·`', dauMuc >= 0,
  'N21 nói §4 chưa tả dò→chọn→xoá; mục ấy phải tồn tại thì mới có gì để canh');
const cuoiMuc = dauMuc >= 0 ? SPEC.indexOf('\n## ', dauMuc + 1) : -1;
const VUNG = dauMuc >= 0 ? SPEC.slice(dauMuc, cuoiMuc >= 0 ? cuoiMuc : SPEC.length) : '';

/* ── 2 · BẢY TÊN ĐỊNH DANH — «tả cơ chế» chứ không «nhắc tên» ────────────────────────────────
   Bảy cái tên này là bảy mảnh của đường dò→chọn→xoá. Thiếu một mảnh thì mục ấy lại tụt về đúng
   trạng thái cũ: một dòng bảng nhắc tên, không ai tra được cơ chế. */
console.log('\n─── 2 · §7 tả đủ bảy mảnh của đường dò → chọn → xoá');
const TEN = ['VungChonOverlay', 'ListRow', 'aiErase', 'gotMatNa', '/detect', '/ground', '/segment'];
const thieuTen = TEN.filter((t) => !VUNG.includes(t));
check(`§7 nhắc đủ bảy tên (${TEN.join(' · ')})`, thieuTen.length === 0,
  `thiếu: ${thieuTen.join(', ')}`);

/* ── 3 · TRẦN HỘP — CON SỐ ĐỌC TỪ MÃ, KHÔNG GÕ TAY VÀO GATE ────────────────────────────────
   Đây là phép đắt nhất của cả file, và là phép duy nhất trả lời được câu «sổ có còn ĐÚNG không»
   thay vì «sổ có còn DÀI không». `TRAN_TRAN_HOP` là biên giới giữa «vật này, rộng hơn» và «một
   vật KHÁC» — ai chỉnh nó là chỉnh hành vi Boss nhìn thấy, nên §7 phải đổi theo.
   The doc may write the number with a decimal point (1.6, English) or a comma (1,6). */
console.log('\n─── 3 · Trần hộp: số trong mã = số trong sổ (hai chiều)');
const mTran = /^TRAN_TRAN_HOP\s*=\s*([\d.]+)/m.exec(SAM);
check('`segment_anything.py` còn khai `TRAN_TRAN_HOP`', mTran !== null,
  'hằng số biến mất ⇒ luật hộp đã đổi ⇒ §7 chắc chắn sai');
if (mTran) {
  const soVi = mTran[1].replace('.', ',');
  const coSo = (s: string) => new RegExp(`(?<![\\d.,])${s.replace('.', '\\.')}(?![\\d])`).test(VUNG);
  check(`§7 ghi đúng trần hộp \`${mTran[1]}\` (đọc từ mã)`, coSo(mTran[1]) || coSo(soVi),
    `mã đang là ${mTran[1]}; §7 không có chuỗi «${soVi}» — sửa sổ, đừng sửa gate`);
}

/* ── 4 · BA CON SỐ MB — cùng luật hai chiều ────────────────────────────────────────────────
   Ba câu «thiếu trọng số» là thứ Boss đọc khi một nút không bấm được. Đổi model (36 → 40 MB) mà
   sổ vẫn ghi số cũ là hồ sơ nói dối về **cái Boss sắp tải**. Đọc từ `i18n.retouch.ts` — nguồn
   sự thật của chính ba câu ấy — rồi soi vào §7. */
console.log('\n─── 4 · Ba cỡ kho trọng số: số trong câu i18n = số trong sổ');
const KHOA_MB: readonly [string, string][] = [
  ['YOLOX (dò vật thể)', 'Object finding needs a'],
  ['SAM (chỉ để chọn)', 'Point-to-select needs a'],
  ['GDINO (tìm theo mô tả)', 'Finding by description needs a'],
];
for (const [ten, khoa] of KHOA_MB) {
  const dong = I18N.split('\n').find((d) => d.includes(khoa));
  const mb = dong ? /(\d+)\s*MB/.exec(dong) : null;
  if (mb === null) {
    check(`đọc được cỡ kho ${ten} từ \`i18n.retouch.ts\``, false,
      `không thấy «${khoa}» kèm số MB — câu i18n đã đổi, xem lại cả phép này lẫn §7`);
  } else {
    check(`§7 ghi đúng ${ten} = ${mb[1]} MB (đọc từ i18n)`, VUNG.includes(`${mb[1]} MB`),
      `câu i18n nói ${mb[1]} MB, §7 không có chuỗi ấy`);
  }
}

/* ── 5 · HAI LUẬT CÒN TÁCH TRONG MÃ ────────────────────────────────────────────────────────
   §7 ⑤ hứa với người đọc rằng CHẤM và HỘP đi hai luật khác nhau. Ai gộp về một luật (một dòng
   `return int(np.argmax(dien_tich))` là đủ) thì lời hứa ấy thành lời nói dối mà không gate nào
   kêu — `check:sam` vẫn xanh vì mặt nạ vẫn ra mặt nạ. Nên phép này soi THÂN HÀM, không soi cả
   file: chú thích của chính hàm ấy có viết cả hai cụm, và một gate đọc chú thích là gate mù. */
console.log('\n─── 5 · `_chon_phuong_an` còn HAI luật tách nhau (không phải một)');
const dauHam = SAM.indexOf('def _chon_phuong_an');
const than = dauHam >= 0
  ? SAM.slice(SAM.indexOf('"""', SAM.indexOf('"""', dauHam) + 3) + 3, SAM.indexOf('\ndef ', dauHam + 5))
  : '';
check('thân `_chon_phuong_an` còn CẢ nhánh diện tích LẪN nhánh iou-trong-hộp',
  /np\.argmax\(dien_tich\)/.test(than) && /np\.argmax\(diem\[hop_le\]\)/.test(than),
  'hai luật đã gộp làm một ⇒ §7 ⑤ đang nói dối; sửa SỔ trước rồi mới bàn tiếp');

/* ── 6-7 · HAI CỬA THOÁT CÒN SỐNG, VÀ SỔ CÒN CHỈ ĐÚNG CHÚNG ────────────────────────────────
   «Rộng hơn»/«Hẹp hơn» là cửa thoát của luật CHẤM (sai phía rộng thì cọ chữa được), ô «Tìm gì?»
   là đường vào thứ hai của danh sách. Cả hai đều đo hai đầu: nút còn trong mã VÀ sổ còn tả nó —
   gỡ nút mà quên sổ, hay dọn sổ mà quên nút, đều đỏ. */
console.log('\n─── 6 · Hai nút phương án còn sống, và §7 còn tả chúng');
check('`AiPanel.tsx` còn `t(\'Wider\')` + `t(\'Tighter\')` và §7 nhắc «Rộng hơn»/«Hẹp hơn»',
  PANEL.includes("t('Wider')") && PANEL.includes("t('Tighter')")
  && VUNG.includes('Rộng hơn') && VUNG.includes('Hẹp hơn'),
  'nút hoặc mô tả đã mất một đầu');

console.log('\n─── 7 · Ô «Tìm gì?» còn sống, và §7 còn tả nó');
check('`AiPanel.tsx` còn `t(\'Find what?\')` và §7 nhắc «Tìm gì?»',
  PANEL.includes("t('Find what?')") && VUNG.includes('Tìm gì?'),
  'ô GDINO hoặc mô tả của nó đã mất một đầu');

const tong = dat + truot;
console.log(
  truot === 0
    ? `\n✓ Hồ sơ tab AI khớp mã — ${tong} phép thử: §7 có thật · bảy mảnh đủ tên · trần hộp và `
      + 'ba cỡ kho đọc TỪ MÃ rồi soi vào sổ · hai luật còn tách · hai cửa thoát còn sống.\n'
    : `\n✗ ${truot}/${tong} phép ĐỎ — sổ và mã đã lệch. Sửa §7 của docs/WS-RETOUCH-AI.md (hoặc mã), `
      + 'KHÔNG sửa gate.\n',
);
process.exit(truot === 0 ? 0 : 1);
