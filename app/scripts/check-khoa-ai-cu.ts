/**
 * GỠ KHOÁ API CŨ `retouch.externalAI` — `npm run check:khoa-ai-cu` (`TAY-A17`, Codex chốt 26/09 theo quyền Boss giao).
 *
 * Thẻ «AI ngoài» gỡ ở 4.4 nhưng khoá API người dùng từng điền vẫn nằm trong localStorage. Codex chọn thay Boss
 * (A): app gỡ đúng khoá ấy lúc khởi động. Cổng canh bốn điều trên một kho giả:
 *   1. khoá `retouch.externalAI` biến mất;
 *   2. ĐỐI CHỨNG ÂM — khoá khác, kể cả khoá TRÙNG TIỀN TỐ (`retouch.externalAI.v2`, `retouch.externalAIx`)
 *      và thiết lập/thư mục lưu, còn nguyên từng byte;
 *   3. giá trị KHÔNG bị đọc (`getItem` ném nếu bị gọi — không log, không chép đi đâu);
 *   4. `main.tsx` gọi nó (không có dòng ấy thì hàm đúng mà không ai chạy).
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { goKhoaAiNgoaiCu, KHOA_AI_NGOAI_CU } from '../src/lib/storage';

let loi = 0;
function bao(ten: string, ok: boolean, chiTiet = ''): void {
  console.log(`  ${ok ? '✓' : '✗'} ${ten}${ok || !chiTiet ? '' : ` — ${chiTiet}`}`);
  if (!ok) loi += 1;
}

const kho = new Map<string, string>([
  [KHOA_AI_NGOAI_CU, '{"provider":"x","apiKey":"gia-tri-thu"}'],
  ['retouch.externalAI.v2', 'giu'],
  ['retouch.externalAIx', 'giu'],
  ['retouch.uiScale', '1.1'],
  // Giá trị chỉ là byte phải còn nguyên (không mở đường nào) — không nướng đường tuyệt đối kiểu Unix (check:windows).
  ['fastcut.settings.v1', '{"outputDir":"~/Xuat"}'],
  ['download.settings.v1', '{"thuMucLuu":"~/Tai"}'],
]);
const truoc = new Map(kho);
let daDoc = false;
const gia = {
  removeItem: (k: string) => void kho.delete(k),
  getItem: () => {
    daDoc = true;
    throw new Error('không được đọc giá trị');
  },
};

goKhoaAiNgoaiCu(gia);
goKhoaAiNgoaiCu(gia); // lần khởi động sau: no-op
bao('A17-1 khoá retouch.externalAI đã gỡ', !kho.has(KHOA_AI_NGOAI_CU));
const conLai = [...truoc].filter(([k]) => k !== KHOA_AI_NGOAI_CU);
bao('A17-2 đối chứng âm: mọi khoá khác (kể cả trùng tiền tố) còn nguyên',
  conLai.every(([k, v]) => kho.get(k) === v) && kho.size === conLai.length,
  JSON.stringify([...kho.keys()]));
bao('A17-3 không đọc giá trị khoá', !daDoc);

const main = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../src/main.tsx'), 'utf8');
bao('A17-4 main.tsx gọi goKhoaAiNgoaiCu() lúc khởi động', /^goKhoaAiNgoaiCu\(\);$/m.test(main));

console.log(loi ? `✗ ${loi} phép đỏ` : '✓ 4 phép thử');
process.exitCode = loi ? 1 : 0;
