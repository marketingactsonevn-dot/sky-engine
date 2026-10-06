#!/usr/bin/env node
/**
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * CỤM GỘP KHÔNG ĐƯỢC BỎ SÓT GATE NÀO — gate `check:cum` (12/09)
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO CÓ FILE NÀY.
 *
 * `check:tatca` TỰ NHẶT mọi khoá `check:*` lá từ `package.json`, nên một gate mới không bao giờ
 * rơi khỏi cổng cha. Nhưng các CỤM GỘP — `check:cut`, `check:download`, `check:minimax` — thì
 * chép tay: một chuỗi `npm run … && npm run …` dài hàng chục mắt xích. Không ai canh chúng.
 *
 * Đo 12/09: `check:cut` có 60 mắt xích cho 74 gate lá. Trừ 13 khoá miễn trừ (chỉ có nghĩa sau
 * `tauri build`, hoặc cần dev server sống), **vẫn còn năm gate lá không nằm trong chuỗi**:
 *   check:cut:presetmau · check:cut:songfade · check:cut:thuoc · check:cut:theclip · check:cut:keotieng
 * `check:download` sót 1 (trừ miễn trừ), `check:minimax` sót 2.
 *
 * HẬU QUẢ không phải là gate mất — cổng cha vẫn chạy chúng. Hậu quả là **NIỀM TIN SAI**: người
 * đang sửa Fast Cut chạy `npm run check:cut`, thấy xanh, và tin rằng mình đã hỏi hết mọi câu về
 * Fast Cut. Năm gate kia im lặng. Đó đúng là cái mà đầu `check-tatca.mjs` gọi là gate mồ côi,
 * chỉ khác tầng: mồ côi khỏi CỤM chứ không mồ côi khỏi cổng cha.
 *
 * VÌ SAO KHÔNG TỰ SINH CHUỖI THAY VÌ CANH NÓ. Vì thứ tự trong cụm là thông tin: `typecheck` phải
 * đứng đầu (nó đỏ thì mọi gate sau vô nghĩa), gate rẻ đứng trước gate đắt. Một chuỗi tự sinh mất
 * thứ tự ấy. Nên: người viết vẫn xếp tay, máy chỉ hỏi «còn sót ai không».
 *
 * ĐỐI CHỨNG ĐỎ — `node scripts/check-cum.mjs --phachoi`: gỡ một mắt xích khỏi bản sao TRONG BỘ
 * NHỚ của `package.json` và đòi gate phải đỏ đúng khoá ấy.
 */
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MIEN_TRU as BANG_MIEN_TRU, TRUNG as BANG_TRUNG } from './cong-cha-mien-tru.mjs';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(readFileSync(join(APP, 'package.json'), 'utf8'));
const scripts = { ...pkg.scripts };
const phachoi = process.argv.includes('--phachoi');

/* MIEN_TRU của cổng cha cũng là miễn trừ của cụm: một gate chỉ có nghĩa sau `tauri build` thì
   không thể nằm trong một chuỗi người ta chạy giữa lúc đang gõ mã. `TRUNG` — gate nằm TRỌN trong
   một gate khác. Cả hai đọc từ CHÍNH chủ của chúng, `cong-cha-mien-tru.mjs`. */
const MIEN_TRU = new Set(Object.keys(BANG_MIEN_TRU));
const TRUNG = new Set(Object.keys(BANG_TRUNG));

const laCum = (cmd) => /\bnpm run\b/.test(cmd);
const cumGop = Object.keys(scripts).filter(
  (k) => /^check:[a-z0-9-]+$/.test(k) && k !== 'check:tatca' && laCum(scripts[k]),
);

if (phachoi) {
  /* Gỡ MỘT mắt xích thật khỏi bản sao TRONG BỘ NHỚ (đĩa không bị đụng) và đòi gate đỏ đúng khoá
     ấy. Cắt theo `&&` rồi ghép lại — bản đầu tôi cắt bằng regex nối chuỗi và nó không khớp gì,
     nên «đối chứng» đi qua trong im lặng: đúng cái bẫy «bàn đo chưa chạm vật». */
  const c = cumGop.find((k) => (scripts[k].match(/npm run check:/g) ?? []).length > 1);
  const mat = scripts[c].split('&&').map((x) => x.trim()).filter((x) => /^npm run check:/.test(x));
  const bo = mat[mat.length - 1];
  scripts[c] = scripts[c]
    .split('&&')
    .map((x) => x.trim())
    .filter((x) => x !== bo)
    .join(' && ');
  console.log(`(đối chứng: đã gỡ \`${bo}\` khỏi \`${c}\` trong bộ nhớ)`);
}

let phep = 0;
const thieuTatCa = [];
for (const cum of cumGop) {
  const vung = cum.slice('check:'.length);
  const la = Object.keys(scripts).filter(
    (k) => k.startsWith(`check:${vung}:`) && !laCum(scripts[k]) && !MIEN_TRU.has(k) && !TRUNG.has(k),
  );
  const chuoi = new Set(
    scripts[cum].split('&&').map((s) => s.trim().replace(/^npm run /, '').split(/\s/)[0]),
  );
  for (const k of la) {
    phep += 1;
    if (!chuoi.has(k)) thieuTatCa.push({ cum, k });
  }
}

if (thieuTatCa.length) {
  const chu = phachoi ? '✓ đối chứng --phachoi' : '✗ check:cum';
  console[phachoi ? 'log' : 'error'](
    `${chu} — ${thieuTatCa.length} gate lá không nằm trong cụm của nó (${phep} phép):`,
  );
  for (const { cum, k } of thieuTatCa) {
    console[phachoi ? 'log' : 'error'](`   ${k}  →  thiếu trong \`${cum}\``);
  }
  if (phachoi) process.exit(0);
  console.error(
    '\nCổng cha VẪN chạy chúng — cái hỏng ở đây là NIỀM TIN: ai chạy cụm rồi thấy xanh sẽ tưởng',
  );
  console.error('mình đã hỏi hết. Thêm mắt xích vào cụm (đặt đúng chỗ theo giá tiền), đừng nới cổng.');
  process.exit(1);
}

if (phachoi) {
  console.error('✗ ĐỐI CHỨNG KHÔNG LÀM CỔNG ĐỎ — gate này MÙ với con bug nó sinh ra để canh');
  process.exit(1);
}
console.log(`✓ check:cum — ${phep} phép · ${cumGop.length} cụm: mọi gate lá đều có mặt trong cụm của nó`);
