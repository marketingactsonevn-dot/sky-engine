/**
 * GATE `check:minimax:preset-bench` — BA BỘ SỐ PRESET PHẢI CÓ NGUỒN, VÀ NGUỒN PHẢI CÒN ĐÚNG.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * GATE NÀY CANH GÌ, VÀ VÌ SAO NÓ KHÔNG PHẢI BẢN THỨ HAI CỦA `check:minimax:ui-core`
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * `ui-core` đóng đinh GIÁ TRỊ: ba bộ số phải đúng chằn chặn. Nó bắt được sự TRÔI, nhưng nếu ai
 * đó sửa cả mã lẫn dòng gate trong cùng một lượt thì nó im lặng.
 *
 * Gate này canh thứ khác: canh CÁI ĐỨNG SAU con số.
 *   · Hai trường không lộ ra UI (`ditLayers`, `denoiseReuse`) phải bằng MẶC ĐỊNH CÔNG BỐ của
 *     engine — và «mặc định công bố» ở đây không phải một hằng chép tay, nó được đối chiếu với
 *     chính `presets.ts` qua hai hằng có tên, để một lượt sửa phải đụng vào cả hai chỗ có chú
 *     thích dẫn nguồn chứ không lặng lẽ đổi một con số trần.
 *   · Bộ số bị LOẠI (`layers 45`) phải THUA trong sổ đo. Không phải «tôi thấy nó tệ hơn» — sổ
 *     phải có hàng, và hàng phải nói ra điều đó.
 *   · `presets.ts` phải còn DẪN NGUỒN (H3_PARAMS_DEFAULT + dòng README) và phải còn NÓI THẲNG
 *     rằng chưa ai đo ở khổ thật. Một lượt sửa xoá mất câu «chưa ai đo» rồi thay bằng một con
 *     số phút bịa ra là đúng thứ gate này sinh ra để chặn.
 *   · Sổ đo phải nói về ĐÚNG engine đang ghim.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO GATE NÀY *KHÔNG* ĐÒI MỘT LƯỢT ĐO Ở KHỔ SẢN XUẤT — ĐỌC TRƯỚC KHI ĐỊNH THÊM VÀO
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Bản đầu của gate này (sáng 30/08) đòi mỗi bộ số phải có một lượt sinh thật ở 1344×768 · 124
 * khung đứng sau. Ý hay, đặt nhầm chỗ, vì hai lẽ:
 *
 *   ① Ba con số đang ship KHÔNG phải phát minh của app — chúng là mặc định công bố của engine,
 *      đọc được từ `h3.h`. Một con số có mã nguồn engine đứng sau không cần thêm một cái đồng hồ
 *      bấm giờ đứng sau nữa. Cái CẦN đo là «trên máy này mất bao lâu», và đó là câu hỏi về TRẢI
 *      NGHIỆM, không phải về tính đúng của tham số.
 *   ② Máy chạy gate là máy SẢN XUẤT của Đại ca. Một gate đòi hai tiếng GPU là một gate không ai
 *      chạy được, và một gate không ai chạy được thì bị gỡ khỏi `check:tatca` trong tuần —
 *      đúng cách một lưới an toàn chết mà không ai nhận ra.
 *
 * Nên bảng B (khổ thật) là TUỲ CHỌN: trống thì gate xanh và `presets.ts` phải nói ra là chưa
 * đo; có hàng thì gate soi khuôn của hàng ấy. Đường đổ số vào: `npm run minimax:do-preset`.
 */

import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  BENCH_A,
  BENCH_A_FRAMES,
  BENCH_A_HEIGHT,
  BENCH_A_WIDTH,
  BENCH_B,
  BENCH_B_FRAMES,
  BENCH_ENGINE_PIN,
  timHangA,
} from './preset-bench';
import {
  ENGINE_DEFAULT_DENOISE_REUSE,
  ENGINE_DEFAULT_DIT_LAYERS,
  ENGINE_DEFAULT_STEPS,
  PRESETS,
} from '../../src/minimax/core/presets';
import { isTemporalShape } from '../../src/minimax/core/timing';
import type { MiniMaxPreset } from '../../src/minimax/core/types';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const REPO = resolve(APP, '..');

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
   A · SỔ ĐO CÓ NÓI VỀ ĐÚNG ENGINE ĐANG CHẠY KHÔNG
   ══════════════════════════════════════════════════════════════════════════════════════════ */
console.log('A · Sổ đo còn nói về engine đang ghim không');
{
  const pin = readFileSync(join(REPO, 'app', 'vendor', 'h3-metal', 'PINNED_COMMIT.txt'), 'utf8').trim();
  /* NÂNG PIN MÀ QUÊN ĐO LẠI thì gate đỏ ở đây, và nó đỏ ĐÚNG: mọi con số dưới đây nói về một
     engine không còn chạy nữa. Lối ra không phải sửa hằng — là đo lại rồi mới sửa. */
  eq('Sổ đo và app cùng một pin engine', BENCH_ENGINE_PIN, pin);
  check('Bảng A có đủ hàng để so (≥ 12 lượt sinh thật)', BENCH_A.length >= 12, `đang có ${BENCH_A.length}`);
  check(
    'Khổ bảng A là khổ THẬT của engine (hai cạnh bội 32)',
    BENCH_A_WIDTH % 32 === 0 && BENCH_A_HEIGHT % 32 === 0,
  );
  /* Số khung lệch khuôn `5+17n` là lượt đo KHÔNG HỢP LỆ — engine tự làm tròn, nên con số ghi
     trong sổ sẽ không phải con số đã chạy, và cả bảng thành vô nghĩa. */
  check(`Số khung bảng A (${BENCH_A_FRAMES}) nằm đúng khuôn temporal 5+17n`, isTemporalShape(BENCH_A_FRAMES));
  check(`Số khung bảng B (${BENCH_B_FRAMES}) nằm đúng khuôn temporal 5+17n`, isTemporalShape(BENCH_B_FRAMES));
  check(
    'Mọi hàng bảng A đều có SSIM, trừ ĐÚNG MỘT hàng làm mốc hội tụ',
    BENCH_A.filter((r) => r.ssimVsOracle === null).length === 1,
  );
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   B · BA BỘ SỐ ĐANG SHIP: ĐÚNG MẶC ĐỊNH CÔNG BỐ, VÀ CÓ HÀNG TRONG SỔ
   ══════════════════════════════════════════════════════════════════════════════════════════ */
console.log('\nB · Ba bộ số đang ship có nguồn không');
for (const m of MUC) {
  const p = PRESETS[m];
  /* THESE TWO FIELDS HAVE NO UI CONTROL (technical flags are never exposed), so users CANNOT fix
     them if they are wrong — which is why they are nailed to the engine defaults instead of
     varying «per level». The user's control is the STEP COUNT, through the three level names. */
  eq(`${m} · ditLayers = mặc định công bố (${ENGINE_DEFAULT_DIT_LAYERS})`, p.ditLayers, ENGINE_DEFAULT_DIT_LAYERS);
  eq(`${m} · denoiseReuse = mặc định công bố (${ENGINE_DEFAULT_DENOISE_REUSE})`, p.denoiseReuse, ENGINE_DEFAULT_DENOISE_REUSE);
  const hang = timHangA(p.steps, p.ditLayers, p.denoiseReuse);
  check(
    `${m} · bộ {${p.steps} · l${p.ditLayers} · r${p.denoiseReuse}} CÓ một lượt sinh thật trong sổ`,
    hang !== undefined,
    'không hàng nào trong preset-bench.ts khớp ba số này — đo rồi thêm hàng, hoặc chọn một bộ đã đo',
  );
}
eq('Balanced đứng ĐÚNG số bước mặc định công bố', PRESETS.balanced.steps, ENGINE_DEFAULT_STEPS);
check(
  'Thứ bậc số bước còn nguyên: draft < balanced < high',
  PRESETS.draft.steps < PRESETS.balanced.steps && PRESETS.balanced.steps < PRESETS.high.steps,
);
check(
  'CẢ BA mức chạy đủ số block DiT — Draft mới dự đoán được bản thật',
  MUC.every((m) => PRESETS[m].ditLayers === ENGINE_DEFAULT_DIT_LAYERS),
);

/* ══════════════════════════════════════════════════════════════════════════════════════════
   C · BỘ BỊ LOẠI PHẢI THUA TRONG SỔ — không phải thua trong lời kể
   ══════════════════════════════════════════════════════════════════════════════════════════ */
console.log('\nC · Bộ layers 45 (bản 4.1) có thật sự thua không');
{
  const l45 = BENCH_A.filter((r) => r.ditLayers === 45 && r.ssimVsOracle !== null);
  const l50 = BENCH_A.filter((r) => r.ditLayers === 50 && r.ssimVsOracle !== null);
  check('Sổ có ít nhất 3 hàng layers 45 (một điểm đo không kết luận được gì)', l45.length >= 3, `đang có ${l45.length}`);

  /* ĐÂY LÀ PHÉP QUAN TRỌNG NHẤT CỦA CẢ GATE. Nó không hỏi «l45 tệ hơn bao nhiêu» — nó hỏi
     «tăng số bước ở l45 có mua được gì không». Trả lời: KHÔNG. Đó mới là thứ chứng minh l45 đi
     một QUỸ ĐẠO KHÁC chứ không phải cùng quỹ đạo thô hơn, và là thứ khiến Draft ở l45 không
     dự đoán được bản thật. Biên độ 0,01 rộng rãi có chủ ý: phép này phải bắt HÌNH DẠNG đường
     cong, không bắt một chữ số thập phân. */
  const bien45 = Math.max(...l45.map((r) => r.ssimVsOracle as number)) - Math.min(...l45.map((r) => r.ssimVsOracle as number));
  check(
    'Ở layers 45, tăng số bước KHÔNG mua được chất (biên độ SSIM < 0,01 trên cả dải bước)',
    bien45 < 0.01,
    `biên độ đo được ${bien45.toFixed(4)}`,
  );
  /* Còn ở l50 thì đường cong PHẢI bò lên — nếu nó cũng phẳng thì luận điểm trên vô nghĩa (cả
     hai phẳng nghĩa là thước đo hỏng, không phải l45 hỏng). Phép này là đối chứng của phép kia. */
  const bien50 = Math.max(...l50.map((r) => r.ssimVsOracle as number)) - Math.min(...l50.map((r) => r.ssimVsOracle as number));
  check(
    'Ở layers 50, tăng số bước CÓ mua được chất (đường cong bò lên) — đối chứng của phép trên',
    bien50 > 0.02,
    `biên độ đo được ${bien50.toFixed(4)}`,
  );
  /* Và so trực tiếp ở CÙNG số bước, CÙNG reuse — một lượt một biến. */
  const cap = l45
    .map((a) => ({ a, b: BENCH_A.find((r) => r.ditLayers === 50 && r.steps === a.steps && r.denoiseReuse === a.denoiseReuse) }))
    .filter((c): c is { a: typeof l45[number]; b: typeof l50[number] } => c.b !== undefined);
  check('Sổ có ít nhất một cặp l45 ↔ l50 chỉ khác ĐÚNG MỘT biến', cap.length >= 1, `đang có ${cap.length} cặp`);
  check(
    'Mọi cặp so được: l50 gần bản hội tụ hơn l45',
    cap.every((c) => (c.b.ssimVsOracle as number) > (c.a.ssimVsOracle as number)),
    cap.map((c) => `s${c.a.steps}r${c.a.denoiseReuse}: l45 ${c.a.ssimVsOracle} vs l50 ${c.b.ssimVsOracle}`).join(' · '),
  );
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   D · `presets.ts` CÒN DẪN NGUỒN KHÔNG, VÀ CÒN TRUNG THỰC KHÔNG
   ══════════════════════════════════════════════════════════════════════════════════════════ */
console.log('\nD · presets.ts còn dẫn nguồn và còn nói thật không');
{
  const nguon = readFileSync(join(APP, 'src', 'minimax', 'core', 'presets.ts'), 'utf8');
  check('Dẫn H3_PARAMS_DEFAULT (nguồn ①, mã engine)', nguon.includes('H3_PARAMS_DEFAULT'));
  check('Dẫn đúng dòng README 176 (nguồn ②, văn bản công bố)', /README\D{0,40}dòng 176|dòng 176/.test(nguon));
  check('Dẫn dòng README 118 — lý do draft không được reuse 2', /dòng 118/.test(nguon));
  check('Cảnh báo rằng bảng «Default» của README là bẫy (nó ghi l45/r2)', /mâu thuẫn|bẫy/.test(nguon));
  check('Nói ra VÌ SAO bỏ layers 45 (không để lại một lượt sửa câm)', /QUỸ ĐẠO KHÁC/.test(nguon));
  check('Trỏ về sổ đo để người sau tra được', nguon.includes('preset-bench.ts'));

  /* PHÉP CHỐNG BỊA SỐ. Chừng nào bảng B còn trống thì `presets.ts` PHẢI nói ra là chưa ai đo ở
     khổ thật. Ngày ai đó thay câu ấy bằng «chậm hơn khoảng 3 phút» mà không đổ số vào bảng B,
     gate đỏ ngay tại đây. Người dùng lấy con số của app làm kế hoạch; một con số bịa là một
     lời hứa bị bội. */
  if (BENCH_B.length === 0) {
    check(
      'Bảng B trống ⇒ presets.ts PHẢI nói thẳng «chưa ai đo» ở khổ thật',
      /CHƯA AI ĐO|chưa ai đo/.test(nguon),
    );
    check(
      'Bảng B trống ⇒ presets.ts trỏ người đọc tới công cụ tự đo',
      nguon.includes('minimax:do-preset'),
    );
  } else {
    /* Có số rồi thì soi khuôn: mọi hàng phải nói về một mức có thật và ba số phải khớp mức ấy. */
    for (const h of BENCH_B) {
      const p = PRESETS[h.muc];
      check(
        `Bảng B · hàng ${h.muc} khớp bộ số đang ship`,
        h.steps === p.steps && h.ditLayers === p.ditLayers && h.denoiseReuse === p.denoiseReuse,
        `sổ {${h.steps}·l${h.ditLayers}·r${h.denoiseReuse}} ≠ ship {${p.steps}·l${p.ditLayers}·r${p.denoiseReuse}}`,
      );
      check(`Bảng B · hàng ${h.muc} có denoise ≤ tổng (số vô lý thì bảng hỏng)`, h.denoiseS <= h.wallS);
    }
  }
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   ĐỐI CHỨNG ÂM — gate phải có răng
   ══════════════════════════════════════════════════════════════════════════════════════════ */
console.log('\nĐỐI CHỨNG ÂM');
{
  /* Nếu `timHangA` trả về một hàng cho MỌI bộ số thì phép B mất nghĩa hoàn toàn — nó sẽ xanh cả
     khi ai đó ship một bộ chưa ai chạy bao giờ. Chốt bằng một bộ chắc chắn không tồn tại. */
  check('Một bộ số chưa ai đo phải KHÔNG tìm thấy hàng', timHangA(777, 50, 1) === undefined);
  check('Một bộ số có thật phải tìm thấy hàng', timHangA(20, 50, 1) !== undefined);
}

console.log(
  failures.length === 0 ? `\n✓ ĐẠT — ${checks}/${checks} phép thử` : `\n✗ TRƯỢT — ${checks - failures.length}/${checks} phép thử`,
);
for (const f of failures) console.error(`  ✗ ${f}`);
if (failures.length > 0) process.exit(1);
console.log('PASS MINIMAX_PRESET_BENCH');
