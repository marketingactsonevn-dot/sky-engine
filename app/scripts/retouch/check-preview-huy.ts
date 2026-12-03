/**
 * GATE «HUỶ HỢP TÁC `/preview`» (HM-KT-06) — phần app của `check:preview:huy` (phần engine là
 * `engine/tests/test_preview_huy.py`, chạy trước trong cùng lệnh).
 *
 *   npm run check:preview:huy
 *
 * Luật «khi nào bảo engine cắt lượt đang tính» là MỘT hàm thuần (`src/lib/huyPreview.ts`); gate này vét cạn nó:
 *   H1  ca 'nen' TRÙNG TỪNG CA với luật cắt việc nền 18/09 (`inflightNen && !job.background && !job.lamaPoll`) —
 *       HM-KT-06 chỉ THÊM lệnh cắt phía engine vào ca ấy, không được nới/siết nó.
 *   H2  ca 'keo' đúng một khuôn: khung KÉO nét (slot after, chưa chốt, không phải lượt hỏi LaMa) đang bay + khung CHỐT
 *       của người dùng xếp sau. Mọi khung kéo xếp sau khung kéo ⇒ KHÔNG cắt (giữa cú kéo, khung về vẫn được vẽ).
 *   H3  cờ engine đúng tên `/health.features` khai (`engine/server/service.py`), đọc bằng chữ — lệch tên là app im lặng
 *       không bao giờ cắt.
 * Hành vi TRONG bộ điều phối (có cờ: gửi `theHe` + `/preview-huy` + khung chốt bay ngay; không cờ: đường cũ từng bước)
 * nằm ở `check:dua` (HUY-01..04) — cùng engine giả, cùng cổng.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PREVIEW_HUY_FEATURE, cachHuyKhiXepHang, type LuotPreview } from '../../src/lib/huyPreview';

const KHO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
let dat = 0;
let hong = 0;
const kiem = (ten: string, ok: boolean, chiTiet = ''): void => {
  if (ok) dat += 1;
  else { hong += 1; console.log(`  ✗ ${ten}${chiTiet ? ' — ' + chiTiet : ''}`); }
};

const bool = [false, true];
const moiLuot: LuotPreview[] = [];
for (const background of bool) for (const lamaPoll of bool) for (const chot of bool)
  for (const slot of ['before', 'after'] as const) moiLuot.push({ background, lamaPoll, chot, slot });

// H1 + H2 — vét cạn 16 × 16 cặp (đang bay, mới).
let soNen = 0;
let soKeo = 0;
for (const dangBay of moiLuot) {
  for (const moi of moiLuot) {
    const ra = cachHuyKhiXepHang(dangBay, moi);
    const nenCu = dangBay.background && !moi.background && !moi.lamaPoll;
    const keoMong = !nenCu && !moi.background && !moi.lamaPoll && !!moi.chot
      && !dangBay.background && !dangBay.chot && !dangBay.lamaPoll && dangBay.slot === 'after';
    const mong = nenCu ? 'nen' : keoMong ? 'keo' : null;
    kiem(`H1/H2 ${JSON.stringify(dangBay)} ← ${JSON.stringify(moi)}`, ra === mong, `ra ${ra}, mong ${mong}`);
    if (ra === 'nen') soNen += 1;
    if (ra === 'keo') soKeo += 1;
  }
}
kiem('H1 · có ca «nen» (không rỗng vì luật hỏng)', soNen > 0, String(soNen));
kiem('H2 · có ca «keo»', soKeo > 0, String(soKeo));
// Ba ca đặt tên — đọc được bằng mắt khi gate đỏ.
const keo: LuotPreview = { background: false, slot: 'after', chot: false };
const chot: LuotPreview = { background: false, slot: 'after', chot: true };
kiem('H2 · kéo đang bay + chốt xếp sau ⇒ keo', cachHuyKhiXepHang(keo, chot) === 'keo');
kiem('H2 · kéo đang bay + KÉO xếp sau ⇒ không cắt (khung về vẫn được vẽ)', cachHuyKhiXepHang(keo, keo) === null);
kiem('H2 · CHỐT đang bay + chốt mới ⇒ không cắt (khung chốt không bao giờ bị cắt vì một khung khác)',
  cachHuyKhiXepHang(chot, chot) === null);
kiem('H2 · lượt hỏi LaMa xếp sau ⇒ không cắt', cachHuyKhiXepHang(keo, { ...chot, lamaPoll: true }) === null);

// H3 — tên cờ khớp chữ engine khai.
const service = readFileSync(join(KHO, 'engine', 'server', 'service.py'), 'utf8');
kiem(`H3 · /health.features khai "${PREVIEW_HUY_FEATURE}"`, service.includes(`"${PREVIEW_HUY_FEATURE}"`));
kiem('H3 · route POST /preview-huy có trong bảng route engine', service.includes('path == "/preview-huy"'));
const sched = readFileSync(join(KHO, 'app', 'src', 'retouch', 'preview', 'usePreviewScheduler.ts'), 'utf8');
kiem('H3 · bộ điều phối đọc luật từ MỘT nguồn (không chép tay điều kiện cắt việc nền)',
  sched.includes('cachHuyKhiXepHang(') && !sched.includes("if (inflightNen && !job.background && !job.lamaPoll)"));

console.log(`\n${hong === 0 ? '✓' : '✗'} check:preview:huy (app) — ${dat}/${dat + hong} phép`);
if (hong > 0) process.exit(1);
