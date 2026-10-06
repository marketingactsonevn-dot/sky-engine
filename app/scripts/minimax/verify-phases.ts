/**
 * GATE «TIẾN ĐỘ NÓI ĐÚNG VÒNG ĐỜI» — `npm run check:minimax:phases` (mũi H3 28/08).
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * LỜI KỂ CỦA ĐẠI CA, DIỄN LẠI BẰNG SỐ. Bản 3.3 vẽ «phần trăm của PHA HIỆN TẠI». Với ca thật
 * (1344×768 · 124 frame · Draft 10 bước) chuỗi event của bridge là:
 *
 *     denoise enqueue 10/10   → bản cũ vẽ 100%     ← «đã xong!»
 *     audio VAE        0/7    → bản cũ vẽ   0%     ← tụt về 0
 *     audio VAE        7/7    → bản cũ vẽ 100%     ← lại 100%, rồi ĐỨNG YÊN 3 phút 35
 *     (h3 giải mã video VAE — KHÔNG một event nào)
 *     error                                        ← «Nothing was saved»
 *
 * Đại ca đọc đúng như màn hình nói: 100% là xong. Nhưng lúc đó lượt render mới đi được ~82%
 * thời gian. Gate này giữ ba lời hứa, mỗi lời hứa là một cách bản cũ đã sai:
 *   A · thanh ĐƠN ĐIỆU — không bao giờ tụt.
 *   B · thanh KHÔNG chạm 100% trước sự kiện `done`.
 *   C · vòng đời có ĐỦ MẶT mọi pha h3 thật sự chạy, kể cả đoạn CÂM sau audio VAE.
 *
 * ĐỎ ĐƯỢC: xoá nấc `video VAE decode` khỏi bảng, bỏ `previous` khỏi `overallPercent`, hay nâng
 * `H3_PROGRESS_CAP` lên 100 — mỗi cái làm đỏ một tầng khác nhau.
 *
 * ⚠ Không một phép nào ở đây nói về pixel/hình dạng — đây là số học thuần (§I-bis mục 16).
 */
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { H3_PHASES, H3_PROGRESS_CAP, overallPercent, phaseIndex } from '../../src/minimax/core/phases';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const doc = (...p: string[]) => readFileSync(join(APP, ...p), 'utf8');

let dem = 0;
const hong: string[] = [];
const check = (nhan: string, dieu_kien: boolean, them = '') => {
  dem += 1;
  if (dieu_kien) console.log(`  ✓ ${nhan}`);
  else hong.push(`${nhan}${them ? ` — ${them}` : ''}`);
};

/* ── A · Bảng nấc: trọng số hợp lệ và đủ mặt vòng đời ──────────────────────────────────── */
const tong = H3_PHASES.reduce((s, p) => s + p.weight, 0);
check('tổng trọng số = 1 (sai số ≤ 0,5%)', Math.abs(tong - 1) < 0.005, `đang là ${tong}`);
check('mọi trọng số > 0', H3_PHASES.every((p) => p.weight > 0));
for (const can of ['prepare', 'text encoder', 'denoise enqueue', 'audio VAE', 'video VAE decode', 'FFmpeg']) {
  check(`vòng đời có nấc «${can}»`, phaseIndex(can) >= 0);
}
check('«denoise» và «denoise enqueue» là CÙNG một nấc (h3 phát cả hai)',
  phaseIndex('denoise') === phaseIndex('denoise enqueue') && phaseIndex('denoise') >= 0);
check('«preview VAE load» và «video VAE load» là CÙNG một nấc (hai nhánh loại trừ)',
  phaseIndex('preview VAE load') === phaseIndex('video VAE load') && phaseIndex('video VAE load') >= 0);
check('denoise là nấc NẶNG NHẤT (đo được ~74% thời gian)',
  H3_PHASES[phaseIndex('denoise enqueue')].weight === Math.max(...H3_PHASES.map((p) => p.weight)));
// Hai lượt THẬT, hai máy-trạng-thái khác nhau (28/08: 887,9 s · 29/08 máy sạch: 1057,0 s).
// Con số trong nhãn là của lượt máy sạch — lượt DUY NHẤT chạy xong và lưu được file.
check('audio VAE là một nấc NHẸ (đo được 0,6 giây / 1057 giây)',
  H3_PHASES[phaseIndex('audio VAE')].weight <= 0.01);
check('video VAE decode NẶNG hơn audio VAE (đo được 246,9 s so với 0,6 s)',
  H3_PHASES[phaseIndex('video VAE decode')].weight > H3_PHASES[phaseIndex('audio VAE')].weight * 10);

/* ── B · Chính chuỗi event của ca Đại ca ──────────────────────────────────────────────── */
type Ev = [string, number, number];
const CA_DAI_CA: Ev[] = [
  ['prepare', 0, 1], ['prepare', 1, 1],
  ['tokenizer', 0, 1], ['tokenizer', 1, 1],
  ['text encoder', 0, 50], ['text encoder', 50, 50],
  ['refine text', 0, 1],
  ['precompute AdaLN', 1, 50], ['precompute AdaLN', 50, 50],
  ['load transformer core', 1, 50], ['load transformer core', 50, 50],
  ['video VAE load', 0, 36], ['video VAE load', 36, 36],
  ...Array.from({ length: 11 }, (_, i) => ['denoise enqueue', i, 10] as Ev),
  ['denoise', 10, 10],
  ['audio VAE', 0, 7], ['audio VAE', 7, 7],
  ['video VAE decode', 0, 0],
  ['deliver frames', 1, 124], ['deliver frames', 124, 124],
  ['FFmpeg', 0, 124], ['FFmpeg', 124, 124],
];

let truoc = 0;
let tut = 0;
let cham100 = 0;
let oDenoise10 = -1;
let oAudioHet = -1;
for (const [pha, xong, tong_pha] of CA_DAI_CA) {
  const nay = overallPercent(pha, xong, tong_pha, truoc);
  if (nay < truoc) tut += 1;
  if (nay >= 100) cham100 += 1;
  if (pha === 'denoise' && xong === 10) oDenoise10 = nay;
  if (pha === 'audio VAE' && xong === 7) oAudioHet = nay;
  truoc = nay;
}
check('A · thanh KHÔNG BAO GIỜ tụt qua cả chuỗi thật', tut === 0, `tụt ${tut} lần`);
check('B · thanh KHÔNG chạm 100% ở bất kỳ event nào trước `done`', cham100 === 0, `chạm ${cham100} lần`);
check('B2 · hết denoise KHÔNG phải 100% (bản cũ vẽ 100 ở đúng đây)',
  oDenoise10 > 0 && oDenoise10 < 90, `đang là ${oDenoise10}%`);
check('B3 · hết audio VAE vẫn còn đường đi (bản cũ vẽ 100 lần thứ hai)',
  oAudioHet < 90, `đang là ${oAudioHet}%`);
check('B4 · hết audio VAE KHÔNG nhảy về sau hết denoise (bản cũ: 100% → 14%)',
  oAudioHet >= oDenoise10, `${oDenoise10}% → ${oAudioHet}%`);
check('B5 · đoạn CÂM sau audio VAE vẫn còn ~1/5 chặng đường phía trước',
  100 - oAudioHet >= 15, `mới còn ${100 - oAudioHet}%`);
check('cuối chuỗi sát trần nhưng chưa 100', truoc === H3_PROGRESS_CAP, `đang là ${truoc}%`);

/* ── C · Pha LẠ (mode reference) không được kéo thanh đi đâu ──────────────────────────── */
const truocLa = overallPercent('denoise enqueue', 5, 10, 0);
check('C · pha lạ («Qwen vision») giữ nguyên nấc đang đứng',
  overallPercent('Qwen vision', 3, 9, truocLa) === truocLa);
check('C3 · pha LÙI VỀ TRƯỚC không kéo thanh lùi theo (h3 phát lại một pha sớm — mode\n'
  + '      reference chạy video/audio VAE encoder rồi mới tới text encoder)',
  overallPercent('text encoder', 0, 50, truocLa) === truocLa,
  `${truocLa}% → ${overallPercent('text encoder', 0, 50, truocLa)}%`);
check('C2 · pha KHÔNG ĐO ĐƯỢC (total 0) đứng ở đầu nấc, không bịa tỉ lệ',
  overallPercent('video VAE decode', 0, 0, 0) > 0 &&
  overallPercent('video VAE decode', 0, 0, 0) < overallPercent('deliver frames', 0, 124, 0));

/* ── D · Ba nơi một chữ: mã pha trong bảng phải là mã BRIDGE THẬT phát ra ─────────────── */
const mainC = doc('native', 'h3-bridge', 'main.c');
check('D · bridge C thật sự phát mốc «video VAE decode» cho đoạn câm của h3',
  mainC.includes('"video VAE decode"'));
// h3 có HAI cửa vào đoạn câm tuỳ `preview_denoise` (xem chú thích on_progress). Đặt mốc ở một
// cửa thôi là nhánh kia bị «video VAE load» ghi đè nhãn suốt 3 phút rưỡi — đo thật ở lượt
// nghiệm thu đầu, và đó là lý do phép này tồn tại.
check('D1b · mốc ấy đặt ở CẢ HAI cửa (sau audio VAE, và sau video VAE load khi audio đã xong)',
  (mainC.match(/"video VAE decode", 0, 0/g) ?? []).length >= 2 && mainC.includes('audio_vae_xong'));
check('D1c · cờ audio_vae_xong reset mỗi lượt (không nhớ lượt trước)',
  /atomic_store\(&TRANG_THAI\.audio_vae_xong, 0\)/.test(mainC));
check('D2 · bridge C thật sự phát tiến độ «deliver frames» của khung cuối',
  mainC.includes('"deliver frames"'));
const service = doc('src', 'minimax', 'services', 'generateService.ts');
check('D3 · generateService dùng overallPercent, KHÔNG còn phần trăm của riêng một pha',
  service.includes('overallPercent(') && !service.includes('(evt.completed / evt.total) * 100'));

console.log(`\n${hong.length === 0 ? '✓ ĐẠT' : '✗ TRƯỢT'} — ${dem - hong.length}/${dem} phép thử\n`);
if (hong.length > 0) {
  for (const d of hong) console.error(`  ✗ ${d}`);
  process.exit(1);
}
console.log('PASS MINIMAX_PROGRESS_TELLS_THE_WHOLE_LIFECYCLE');
