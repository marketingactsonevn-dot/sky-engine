/**
 * GATE `check:minimax:do-preset` — CÔNG CỤ ĐO PHẢI CÒN AN TOÀN VÀ CÒN NÓI THẬT.
 *
 * Công cụ nó canh (`scripts/minimax/do-preset.ts`) là thứ DUY NHẤT trong repo có thể chiếm GPU
 * hàng giờ trên máy sản xuất của Đại ca. Gate này canh đúng ba điều, theo thứ tự quan trọng:
 *
 *   ① KHÔNG CỜ ⇒ KHÔNG ĐỐT GÌ. Chạy nó trần và đòi nó thoát 0 sau khi in ra «CHẠY KHÔ». Đây
 *      không phải phép soi chuỗi cho vui: nếu một lượt sửa nào đó lỡ đảo mặc định thành «chạy
 *      thật», gate này sẽ TREO (một lượt h3 mất hàng chục phút) thay vì xanh — nên nó có timeout
 *      cứng, và quá giờ là TRƯỢT chứ không phải chờ.
 *   ② BẢNG LỆNH IN RA PHẢI KHỚP `PRESETS`. Một công cụ đo mà đo bộ số khác bộ số app ship thì
 *      mọi con số nó in ra đều nói về một app không tồn tại — và không ai nhận ra, vì bảng vẫn
 *      đẹp. Đây là phép có răng nhất của gate này.
 *   ③ BỘ ĐỌC NHẬT KÝ PHẢI ĐỌC ĐÚNG. `docProfile` phân tích khuôn `h3 profile:` của
 *      `h3_gpu.m:190-194`. Nó cộng dồn nhiều mốc denoise trong một lượt — cộng nhầm thành lấy
 *      max là báo thiếu giây, và không ai kiểm được bằng mắt.
 *
 * KHÔNG chạy lượt sinh nào. Cả gate dưới một giây.
 */

import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { docProfile } from './do-preset';
import { PRESETS } from '../../src/minimax/core/presets';
import type { MiniMaxPreset } from '../../src/minimax/core/types';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const CONG_CU = join(APP, 'scripts', 'minimax', 'do-preset.ts');

let checks = 0;
const failures: string[] = [];
function check(ten: string, ok: boolean, chiTiet = ''): void {
  checks += 1;
  if (ok) console.log(`  ✓ ${ten}`);
  else {
    failures.push(`${ten}${chiTiet ? ` — ${chiTiet}` : ''}`);
    console.error(`  ✗ ${ten}${chiTiet ? ` — ${chiTiet}` : ''}`);
  }
}
function eq<T>(ten: string, thuc: T, mong: T): void {
  check(ten, JSON.stringify(thuc) === JSON.stringify(mong), `${JSON.stringify(thuc)} ≠ ${JSON.stringify(mong)}`);
}

const MUC: readonly MiniMaxPreset[] = ['draft', 'balanced', 'high'];

/* ══════════════════════════════════════════════════════════════════════════════════════════
   ① KHÔNG CỜ ⇒ KHÔNG ĐỐT GÌ
   ══════════════════════════════════════════════════════════════════════════════════════════ */
console.log('① Chạy trần thì phải KHÔ');
const kho = spawnSync('npx', ['tsx', CONG_CU], {
  cwd: APP,
  encoding: 'utf8',
  // TIMEOUT LÀ MỘT PHÉP THỬ, KHÔNG PHẢI MỘT TIỆN NGHI: mặc định mà lỡ thành «chạy thật» thì
  // lượt h3 sẽ mất hàng chục phút, và gate phải TRƯỢT vì quá giờ chứ không được ngồi đợi nó.
  timeout: 60_000,
});
check('Thoát mã 0', kho.status === 0, `mã ${kho.status} · ${(kho.stderr ?? '').slice(0, 300)}`);
check('KHÔNG bị cắt vì quá giờ (quá giờ ⇒ mặc định đã thành «chạy thật»)', kho.signal === null, `tín hiệu ${kho.signal}`);
const ra = kho.stdout ?? '';
check('In ra rành mạch «CHẠY KHÔ»', ra.includes('CHẠY KHÔ'));
check('Nói rõ KHÔNG lượt nào đã chạy', /Không lượt nào đã chạy/.test(ra));
check('Dạy đúng cách chạy thật', ra.includes('--that'));
check('Cảnh báo GPU đứng TRƯỚC bảng lệnh (đọc được trước khi kịp copy lệnh)',
  ra.indexOf('CHIẾM GPU 100%') >= 0 && ra.indexOf('CHIẾM GPU 100%') < ra.indexOf('CÁC LỆNH SẼ CHẠY'));
/* KHÔNG HỨA PHÚT. Chưa ai đo trên máy này; một con số phút in ra ở đây sẽ được lấy làm kế
   hoạch. Chặn cả «~N phút» lẫn «N giờ» — trừ câu kể lại chuyện đã xảy ra thật («HƠN HAI TIẾNG»). */
check('KHÔNG hứa một con số phút/giờ nào cho lượt sắp chạy', !/\d+\s*(phút|giờ)\b/.test(ra), /\d+\s*(phút|giờ)/.exec(ra)?.[0] ?? '');

/* ══════════════════════════════════════════════════════════════════════════════════════════
   ② BẢNG LỆNH KHỚP `PRESETS` — phép có răng nhất
   ══════════════════════════════════════════════════════════════════════════════════════════ */
console.log('\n② Lệnh sẽ chạy phải đo ĐÚNG bộ số app ship');
{
  // Mỗi mức đúng MỘT dòng lệnh, và dòng ấy phải mang đúng ba con số của mức ấy.
  const dongLenh = ra.split('\n').filter((d) => d.includes('--steps'));
  eq('Có đúng ba dòng lệnh (ba mức, không thừa không thiếu)', dongLenh.length, 3);
  for (let i = 0; i < MUC.length; i++) {
    const m = MUC[i];
    const p = PRESETS[m];
    const d = dongLenh[i] ?? '';
    check(`${m} · đo đúng ${p.steps} bước`, new RegExp(`--steps ${p.steps}\\b`).test(d), d.slice(0, 160));
    check(`${m} · đo đúng ${p.ditLayers} lớp`, new RegExp(`--layers ${p.ditLayers}\\b`).test(d));
    check(`${m} · đo đúng reuse ${p.denoiseReuse}`, new RegExp(`--reuse ${p.denoiseReuse}\\b`).test(d));
    check(`${m} · file ra mang tên mức (bảng và file khớp nhau khi xem lại)`, d.includes(`${m}-`));
  }
  /* SEED CỐ ĐỊNH — khác seed là khác video, và khi ấy hai hàng của bảng không so được với nhau.
     Đây là loại lỗi làm cả một phiên đo hai tiếng thành vô nghĩa mà bảng vẫn in ra đẹp đẽ. */
  check('Mọi lượt dùng CÙNG một seed', dongLenh.every((d) => /--seed 42\b/.test(d)));
  check('Mọi lượt bật hồ sơ thời gian (không có nó thì không có cột denoise)', dongLenh.every((d) => d.includes('--profile')));
  check('Mọi lượt đo ở CÙNG khổ và CÙNG số khung', dongLenh.every((d) => /--width 1344 .*--height 768 .*--frames 124/.test(d)));
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   ③ BỘ ĐỌC NHẬT KÝ — khuôn nguyên văn h3_gpu.m:190-194
   ══════════════════════════════════════════════════════════════════════════════════════════ */
console.log('\n③ Đọc nhật ký hồ sơ');
{
  const nhatKy = [
    'h3: loading weights',
    'h3 profile: H3 DiT                  Euler denoise  wall= 120.500s encode=  1.000s wait=  2.000s root-gpu= 90.000s peak= 41.250GiB alloc=  1.000GiB submissions=10 direct=0 linear=0 conv=0 attention=0',
    'h3 profile: H3 DiT                  Euler denoise  wall=  30.250s encode=  1.000s wait=  2.000s root-gpu= 20.000s peak= 39.000GiB alloc=  1.000GiB submissions=10 direct=0 linear=0 conv=0 attention=0',
    'h3 profile: video VAE decoder       decode         wall= 225.000s encode=  1.000s wait=  2.000s root-gpu=200.000s peak= 52.500GiB alloc=  1.000GiB submissions=10 direct=0 linear=0 conv=0 attention=0',
    'h3: done',
  ].join('\n');
  const d = docProfile(nhatKy);
  /* CỘNG DỒN, không lấy max. Lấy max ở đây sẽ ra 120,5 — báo thiếu 30 giây, và không ai phát
     hiện được bằng mắt vì con số vẫn «trông đúng». (Hai nhãn denoise của engine nằm ở hai đường
     thực thi THAY THẾ nhau, `h3_dit.c:2783` và `:2982`, nên cộng dồn không đội số.) */
  eq('Giây denoise CỘNG DỒN qua mọi mốc (120,5 + 30,25)', d.denoiseS, 150.75);
  eq('Giây giải mã video đọc đúng', d.vaeDecodeS, 225);
  eq('Đỉnh bộ nhớ GPU lấy MAX qua mọi mốc', d.peakGib, 52.5);
  eq('Nhật ký không có dòng hồ sơ nào ⇒ ba số 0, không nổ', docProfile('h3: hello\nh3: bye'), {
    denoiseS: 0, vaeDecodeS: 0, peakGib: 0,
  });
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   ④ ĐƯỜNG HUỶ — §O: cuối lượt không được còn tiến trình mồ côi
   ══════════════════════════════════════════════════════════════════════════════════════════ */
console.log('\n④ Ctrl-C phải cắt sạch');
{
  const src = readFileSync(CONG_CU, 'utf8');
  check('Có bắt SIGINT', src.includes("process.on('SIGINT'"));
  check('SIGTERM trước (để engine kịp đóng Metal context)', src.includes("'SIGTERM'"));
  check('SIGKILL sau, nếu còn sống (không có nó thì h3 ăn GPU tiếp sau khi terminal đóng)', src.includes("'SIGKILL'"));
  check('Dạy người dùng cách tự kiểm lại', src.includes('pgrep'));
  check('Một lượt chết KHÔNG kéo theo chạy lại cả loạt', /bỏ qua, loạt vẫn đi tiếp/.test(src));
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   ĐỐI CHỨNG ÂM — gate phải có răng
   ══════════════════════════════════════════════════════════════════════════════════════════ */
console.log('\nĐỐI CHỨNG ÂM');
{
  // Nếu `docProfile` trả về số cho một dòng KHÔNG phải dòng hồ sơ thì phép ③ mất nghĩa: nó sẽ
  // xanh cả khi bộ đọc bắt nhầm mọi dòng có chữ «wall=».
  const bay = docProfile('random log wall= 999.000s peak= 999.000GiB Euler denoise');
  eq('Dòng KHÔNG bắt đầu bằng «h3 profile:» phải bị bỏ qua', bay, { denoiseS: 0, vaeDecodeS: 0, peakGib: 0 });
}

console.log(
  failures.length === 0 ? `\n✓ ĐẠT — ${checks}/${checks} phép thử` : `\n✗ TRƯỢT — ${checks - failures.length}/${checks} phép thử`,
);
for (const f of failures) console.error(`  ✗ ${f}`);
if (failures.length > 0) process.exit(1);
console.log('PASS MINIMAX_DO_PRESET');
