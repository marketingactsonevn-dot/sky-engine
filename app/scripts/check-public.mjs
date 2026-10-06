#!/usr/bin/env node
/**
 * `app/public/` KHÔNG ĐƯỢC CHỞ RÁC VÀO BẢN CÀI — `npm run check:public`
 *
 * Luật và lý do ở đầu `public-sach.mjs`. Gate này là người gác trong `check:tatca`; `vite build`
 * gác lần hai ngay lúc dựng (`vite.config.ts`), nên một file lạ không thể lọt qua cả hai.
 *
 * ĐỐI CHỨNG ĐỎ — `node scripts/check-public.mjs --phachoi`: soát lại với một danh sách git GIẢ
 * thiếu một file đang được theo dõi, và đòi gate thấy đúng file ấy.
 */
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { boQuaCaGate } from './hop-dong-bo-qua.mjs';
import { soatPublic } from './public-sach.mjs';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..');

if (process.argv.includes('--phachoi')) {
  const that = soatPublic(APP, { theoDoi: new Set() });
  if (that.length === 0) {
    console.error('✗ ĐỐI CHỨNG --phachoi: danh sách git rỗng mà gate không thấy file nào — gate MÙ');
    process.exit(1);
  }
  console.log(`✓ đối chứng --phachoi: danh sách git rỗng ⇒ gate đỏ ${that.length} mục (vd. ${that[0].duong})`);
  process.exit(0);
}

const loi = soatPublic(APP);
if (loi === null) boQuaCaGate('check:public — máy không có `git` chạy được để lấy danh sách file theo dõi');
if (loi.length) {
  console.error(`✗ check:public — ${loi.length} mục trong app/public/ sẽ chui vào bản cài:`);
  for (const { duong, vi } of loi) console.error(`   public/${duong} — ${vi}`);
  console.error('\nDời file đo/QA ra ngoài app/ (ví dụ «Asset Use For Testing/»); đừng nới gate.');
  process.exit(1);
}
console.log('✓ check:public — mọi mục trong app/public/ là file git theo dõi, không liên kết mềm');
