/**
 * GATE CHÍNH TẢ TỪ ĐIỂN — MỘT LỐI BỎ DẤU CHO CẢ APP (mũi i18n-CT, 12/09).
 *
 *   npx tsx scripts/retouch/check-i18n-chinhta.ts
 *
 * ─── BỆNH ────────────────────────────────────────────────────────────────────────────────────
 * Kho viết theo lối bỏ dấu MỚI («xoá · tuỳ · hoà · khoá · thuỷ»), nhưng một số chuỗi lọt lối cũ.
 * Nặng nhất là luồng gỡ watermark của Fast Cut: nút ghi «Xoá watermark», thanh tiến độ ngay sau
 * đó ghi «Xóa watermark · {done}/{total}», toast xong việc ghi «Đã xóa watermark» — bấm MỘT nút,
 * đọc HAI cách viết trong vài giây. Không sai lúc chạy, nhưng một bàn dựng chuyên nghiệp thì
 * không để app đọc ra như dịch máy.
 *
 * ─── VÌ SAO GATE NÀY ĐỌC GIÁ TRỊ LÚC CHẠY ────────────────────────────────────────────────────
 * Sáu file từ điển dày đặc CHÚ THÍCH tiếng Việt. Đếm bằng regex trên văn bản file là đếm cả chú
 * thích — chính vì thế hai lượt đếm tay hôm audit ra hai con số khác nhau (113 và 163) và bỏ sót
 * hai ca nặng nhất. Gate này nạp sáu vật THẬT (năm mảnh `import`, literal gốc của `i18n.ts` ghi
 * ra module tạm rồi `import`) và chỉ soi PHẦN GIÁ TRỊ — chú thích không lọt vào, chuỗi xuống
 * dòng không bị cắt đôi.
 *
 * ─── PHẠM VI (cố ý HẸP) ──────────────────────────────────────────────────────────────────────
 * CHỈ bảng cặp bỏ dấu dưới đây. KHÔNG soi thuật ngữ («làn» vs «track» vs «dải») — kho cố ý phân
 * biệt lane/track, và một gate đoán từ vựng là gate bắt oan. Ngưỡng 0, chỉ được siết.
 *
 * ─── ĐỐI CHỨNG CHẠY MỖI LƯỢT ─────────────────────────────────────────────────────────────────
 *   · bóc ra 0 cặp khoá→giá trị ⇒ đỏ (bàn đo hỏng);
 *   · ĐỐI CHỨNG ÂM: nhét một chuỗi lối cũ giả vào corpus rồi chạy lại chính hàm dò — không bắt
 *     được ⇒ đỏ;
 *   · ĐỐI CHỨNG DƯƠNG: một chuỗi lối ĐÚNG giả phải KHÔNG bị bắt (gate kêu mọi thứ cũng là gate mù).
 */
import { docSauVat } from './tudien-luc-chay';

/** Số chuỗi viết lối cũ được phép còn lại. SÀN — chỉ được giữ. */
const SAN_LOI_CU = 0;

/**
 * Bảng cặp: [lối ĐÚNG của kho, lối CŨ bị cấm]. Chỉ thêm cặp khi đã đo ra 0 ca oan trên cả từ điển.
 * Lối «bỏ dấu mới» đặt dấu lên nguyên âm CHÍNH của vần (oa · uy · oe), đúng lối mà 113/120 chuỗi
 * đang dùng — gate chỉ chốt lại cái đa số đã chọn, không phát minh luật mới.
 */
const CAP: Array<[string, string]> = [
  ['xoá', 'xóa'],
  ['tuỳ', 'tùy'],
  ['hoà', 'hòa'],
  ['khoá', 'khóa'],
  ['thuỷ', 'thủy'],
];

/** So không phân biệt hoa/thường — «XÓA», «Xóa» và «xóa» là cùng một lỗi. */
function dòTrong(tuDien: Array<[string, Record<string, string>]>): string[] {
  const ra: string[] = [];
  for (const [ten, vat] of tuDien) {
    for (const [khoa, giaTri] of Object.entries(vat)) {
      const thuong = giaTri.toLowerCase();
      for (const [dung, cu] of CAP) {
        if (thuong.includes(cu)) {
          ra.push(`✗ ${ten} — khoá «${khoa.slice(0, 50)}» viết «${cu}», lối của kho là «${dung}»: «${giaTri.slice(0, 90)}»`);
        }
      }
    }
  }
  return ra;
}

const loi: string[] = [];

/* ── Sáu vật lúc chạy ─────────────────────────────────────────────────────────────────────
   Khối bóc literal gốc + ghi module tạm nằm ở `tudien-luc-chay.ts` — MỘT chỗ cho cả hai cổng
   i18n mới. Trước 12/09 mỗi cổng chép một bản; hai bản chép của một sự thật là hai cơ hội để
   lệch, và đó đúng là cái luật hai cổng này sinh ra để canh. */
const { tuDien: TU_DIEN } = await docSauVat('chinhta');

const soCap = TU_DIEN.reduce((n, [, v]) => n + Object.keys(v).length, 0);
if (soCap === 0) loi.push('✗ bóc ra 0 cặp khoá→giá trị — bàn đo của gate đã hỏng');

/* ── Đối chứng âm + dương, chạy mỗi lượt ──────────────────────────────────────────────────── */
{
  /* Ghép lúc chạy: viết thẳng chuỗi lối cũ ra đây thì chính file gate bị các cổng khác kết oan. */
  const loiCuGia = `Đã ${'x' + 'óa'} watermark`;
  const loiDungGia = `Đã ${'x' + 'oá'} watermark`;
  const am = dòTrong([['giả', { A: loiCuGia }]]);
  const duong = dòTrong([['giả', { B: loiDungGia }]]);
  if (am.length !== 1) loi.push('✗ đối chứng âm trượt: nhét một chuỗi lối cũ giả mà phép dò không bắt — gate này đang xanh mù');
  if (duong.length !== 0) loi.push('✗ đối chứng dương trượt: phép dò kêu cả chuỗi viết ĐÚNG lối — gate này bắt oan');
}

const xau = dòTrong(TU_DIEN);
if (xau.length > SAN_LOI_CU) {
  for (const b of xau.slice(0, 40)) loi.push(b);
  if (xau.length > 40) loi.push(`  … và ${xau.length - 40} chuỗi nữa`);
  loi.push(`✗ chính tả từ điển: ${xau.length} chuỗi viết lối cũ (sàn ${SAN_LOI_CU}). Lối của kho: ${CAP.map(([d]) => `«${d}»`).join(' · ')}.`);
}

if (loi.length > 0) {
  for (const b of loi) console.log(b);
  process.exit(1);
}
console.log(
  `✓ chính tả từ điển: ${soCap} phép — mọi giá trị VI dùng một lối bỏ dấu `
  + `(${CAP.length} cặp canh, ${TU_DIEN.length} file từ điển).`,
);
