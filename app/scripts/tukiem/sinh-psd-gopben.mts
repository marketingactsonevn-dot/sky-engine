/**
 * Ghi PSD mẫu của bàn B-T1 ra đĩa — người lái `chay-do-gopben.mjs` gọi qua `tsx`. Nội dung là MỘT chủ
 * (`src/tukiem/gopBenPsd.ts`, bộ ghi `psdGhi.ts` của gate `check:design:psd`); file này chỉ là cái vòi ra đĩa.
 *
 *   node_modules/.bin/tsx scripts/tukiem/sinh-psd-gopben.mts <đường ra.psd>
 */
import { writeFileSync } from 'node:fs';
import { taoPsdGopBen } from '../../src/tukiem/gopBenPsd.ts';

const ra = process.argv[2];
if (!ra) {
  console.error('dùng: sinh-psd-gopben.mts <đường ra.psd>');
  process.exit(2);
}
const b = await taoPsdGopBen();
writeFileSync(ra, b);
console.log(`${ra} ${b.length} B`);
