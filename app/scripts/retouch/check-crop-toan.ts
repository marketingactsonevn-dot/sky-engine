/**
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * GATE `check:retouch:crop:toan` — MA TRẬN CHIẾU CỦA APP PHẢI BẰNG MA TRẬN CỦA ENGINE
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 *
 * VÌ SAO CÓ FILE NÀY. Audit Astra §17.5 A dặn đúng một câu về cách sửa RT-03: *«Cần phép chiếu từ
 * hình học thực hoặc phương án khác bảo toàn tọa độ… KHÔNG SỬA MÙ MỘT BẢN TOÁN HỌC THỨ HAI.»*
 * `lib/khungNet.ts` LÀ một bản thứ hai của `engine/retouch/geometry.py` — nó phải là, vì lớp phủ
 * cọ chạy trong webview và không có Python trong tay ở giữa một cú kéo. Cái audit cấm không phải
 * bản thứ hai, mà là bản thứ hai KHÔNG AI ĐO. Gate này là phép đo đó.
 *
 * PHÉP SO LÀ SO ĐIỂM, KHÔNG SO Ô MA TRẬN. Homography xác định tới một hệ số nhân: `point_matrix`
 * bên Python và `chieuNet` bên TS có thể trả hai ma trận khác nhau từng ô mà vẫn ánh xạ mọi điểm
 * về cùng chỗ. Cái ngoài đời cần đúng là CHỖ RƠI CỦA ĐIỂM, nên gate so đúng thứ ấy — 25 điểm
 * lưới trên mỗi ca, tính bằng PIXEL của khung ra, cộng khổ khung ra `output_size_exact`.
 *
 * ĐỐI CHỨNG ĐỎ (CT-90…92) không phải hình thức: cùng bộ ca đó chạy qua ba bản TS CỐ Ý SAI —
 * đảo dấu góc xoay, bỏ bước phối cảnh, bỏ bước lật — và cả ba PHẢI lệch quá ngưỡng. Không có
 * chúng thì một ngày nào đó `chieuNet` trả về ma trận đơn vị cho mọi thứ và gate vẫn xanh.
 *
 * DÙNG:  npm run check:retouch:crop:toan
 * Cần `engine/.venv` (cùng cửa với `check:autocrop`, `check:detect`…). Không có thì gate ĐỎ chứ
 * không «bỏ qua»: một phép kiểm tự tắt khi thiếu đồ nghề là một phép kiểm không bao giờ đỏ.
 */
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

import { chieuNet, type CropDeChieu, type KhoAnh } from '../../src/lib/khungNet';

const GOC = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const PY = resolve(GOC, 'engine/.venv/bin/python');

let hong = 0;
function bao(ma: string, ok: boolean, chu: string): void {
  if (!ok) hong += 1;
  console.log(`  ${ok ? '✓' : '✗'} ${ma}  ${chu}`);
}

/* ── LƯỚI CA ĐO ───────────────────────────────────────────────────────────────────────────────
   Mỗi hàng là một phép biến đổi Đại ca bấm được trên `CropPanel`, rồi các tổ hợp — thứ tự trong
   chuỗi engine chỉ lộ ra khi bật từ hai bước trở lên (xoay-rồi-lật ≠ lật-rồi-xoay). */
const KHO: KhoAnh[] = [{ w: 5464, h: 8192 }, { w: 1200, h: 1600 }, { w: 4000, h: 3000 }];
const CA: Array<{ ten: string; crop: CropDeChieu }> = [
  { ten: 'rect thuần lệch tâm', crop: { rect: [0.2, 0.1, 0.5, 0.4] } },
  { ten: 'rect toàn khung', crop: { rect: [0, 0, 1, 1] } },
  { ten: 'xoay nấc 1', crop: { quarter_turns: 1, rect: [0.2, 0.1, 0.5, 0.4] } },
  { ten: 'xoay nấc 2', crop: { quarter_turns: 2, rect: [0.1, 0.25, 0.7, 0.5] } },
  { ten: 'xoay nấc 3', crop: { quarter_turns: 3 } },
  { ten: 'lật ngang', crop: { flip_h: true, rect: [0.2, 0.1, 0.5, 0.4] } },
  { ten: 'lật dọc', crop: { flip_v: true } },
  { ten: 'lật cả hai', crop: { flip_h: true, flip_v: true, rect: [0.05, 0.05, 0.6, 0.6] } },
  { ten: 'xoay tự do +7°', crop: { angle: 7, rect: [0.2, 0.1, 0.5, 0.4] } },
  { ten: 'xoay tự do −12,5°', crop: { angle: -12.5 } },
  { ten: 'xoay tự do 45°', crop: { angle: 45, rect: [0.25, 0.25, 0.5, 0.5] } },
  { ten: 'phối cảnh dọc +60', crop: { perspective_v: 60 } },
  { ten: 'phối cảnh dọc −100', crop: { perspective_v: -100, rect: [0.1, 0.1, 0.8, 0.8] } },
  { ten: 'phối cảnh ngang +35', crop: { perspective_h: 35, rect: [0.2, 0.1, 0.5, 0.4] } },
  { ten: 'phối cảnh hai núm', crop: { perspective_v: 40, perspective_h: -25 } },
  { ten: 'nấc + lật + rect', crop: { quarter_turns: 1, flip_h: true, rect: [0.2, 0.1, 0.5, 0.4] } },
  { ten: 'nấc + xoay tự do', crop: { quarter_turns: 3, angle: 5, rect: [0.15, 0.2, 0.6, 0.5] } },
  { ten: 'lật + phối cảnh + xoay', crop: { flip_v: true, perspective_v: 30, angle: -8 } },
  {
    ten: 'CẢ CHUỖI (nấc·lật·phối cảnh·xoay·rect)',
    crop: {
      quarter_turns: 1, flip_h: true, flip_v: true,
      perspective_v: 45, perspective_h: 20, angle: 6.5, rect: [0.12, 0.18, 0.55, 0.62],
    },
  },
];

/** 25 điểm lưới trong 0..1 — tránh đúng mép để không so nhau ở chỗ `clip` của hai bên. */
const DIEM: Array<[number, number]> = [];
for (const u of [0.02, 0.27, 0.5, 0.73, 0.98]) for (const v of [0.02, 0.27, 0.5, 0.73, 0.98]) DIEM.push([u, v]);

const PY_MA = `
import json, sys
sys.path.insert(0, ${JSON.stringify(resolve(GOC, 'engine'))})
import numpy as np
from retouch import geometry
from retouch.params import CropParams

ra = []
for ca in json.load(sys.stdin):
    p = CropParams(**ca["crop"])
    shape = (ca["h"], ca["w"])
    m = geometry.point_matrix(shape, p)
    ow, oh = geometry.output_size_exact(shape, p)
    pts = []
    for u, v in ca["pts"]:
        x, y = geometry._map_point(m, np.array([u * ca["w"], v * ca["h"]]))
        pts.append([float(x), float(y)])
    ra.append({"ow": int(ow), "oh": int(oh), "pts": pts})
json.dump(ra, sys.stdout)
`;

/** Bản TS CỐ Ý SAI — nguyên liệu của ba đối chứng đỏ. */
const BOP: Record<string, (c: CropDeChieu) => CropDeChieu> = {
  'CT-90 đảo dấu góc xoay': (c) => ({ ...c, angle: -(Number(c.angle) || 0) }),
  'CT-91 bỏ bước phối cảnh': (c) => ({ ...c, perspective_v: 0, perspective_h: 0 }),
  'CT-92 bỏ bước lật': (c) => ({ ...c, flip_h: false, flip_v: false }),
};

async function main(): Promise<void> {
  console.log('\n══ GATE MA TRẬN CHIẾU = MA TRẬN ENGINE — check:retouch:crop:toan ══');
  if (!existsSync(PY)) {
    bao('CT-00', false, `không có ${PY} — gate cần engine/.venv (cùng cửa check:autocrop)`);
    process.exit(1);
  }

  const donHang = CA.flatMap((ca) => KHO.map((k) => ({
    ten: `${ca.ten} · ${k.w}×${k.h}`, crop: ca.crop, w: k.w, h: k.h, pts: DIEM,
  })));
  const r = spawnSync(PY, ['-c', PY_MA], {
    input: JSON.stringify(donHang), encoding: 'utf8', maxBuffer: 64 << 20,
  });
  if (r.status !== 0) {
    bao('CT-00', false, `python lỗi: ${(r.stderr || '').trim().split('\n').slice(-4).join(' | ')}`);
    process.exit(1);
  }
  const mong = JSON.parse(r.stdout) as Array<{ ow: number; oh: number; pts: number[][] }>;
  bao('CT-00', mong.length === donHang.length,
    `engine trả ${mong.length}/${donHang.length} ca (python ${PY.replace(GOC, '.')})`);

  /* ── CT-01…: từng ca một, đo bằng PIXEL của khung ra ───────────────────────────────────
     HAI NGƯỠNG, không một. Chuỗi 1-2-4-5 (nấc · lật · xoay tự do · cắt) chạy cùng công thức
     trong double ở cả hai bên nên nó phải khớp BIT-EXACT — nới ngưỡng cho nhóm này là tự bịt
     mắt mình. Bước 3 thì không thể: `_perspective` giải hệ 8 ẩn qua `cv2.getPerspectiveTransform`
     với hệ số điều kiện ~1e8 trên khung 8192px, nên phép khử Gauss của TS và phép khử LU của
     OpenCV lệch nhau ở bậc 1e-5 px — một phần trăm nghìn pixel, tức 8 bậc dưới thứ mắt thấy.

     Ngưỡng nhóm affine là 1e-9 px chứ không phải 0 tuyệt đối: `numpy` nhân ba ma trận theo thứ
     tự kết hợp khác `nhan()` ở đây, nên hai bên lệch NỬA ULP của khung 8192px (đo được 9,1e-13
     px). Ngưỡng 1e-9 rộng gấp ngàn lần cái nhiễu ấy và vẫn hẹp hơn bốn bậc so với nhiễu của
     nhóm xạ ảnh — một bước bị bỏ, một dấu bị đảo đều lệch hàng NGHÌN pixel (xem CT-90…92). */
  let lechAffine = 0;
  let lechXaAnh = 0;
  let lechKho = 0;
  for (let i = 0; i < donHang.length; i += 1) {
    const d = donHang[i];
    const c = chieuNet(d.crop, { w: d.w, h: d.h });
    if (!c) { bao(`CT-${i}`, false, `${d.ten} — chieuNet trả null`); continue; }
    lechKho = Math.max(lechKho, Math.abs(c.ra.w - mong[i].ow), Math.abs(c.ra.h - mong[i].oh));
    let lech = 0;
    for (let j = 0; j < DIEM.length; j += 1) {
      const px = DIEM[j][0] * d.w;
      const py = DIEM[j][1] * d.h;
      const w = c.m[6] * px + c.m[7] * py + c.m[8];
      const x = (c.m[0] * px + c.m[1] * py + c.m[2]) / w;
      const y = (c.m[3] * px + c.m[4] * py + c.m[5]) / w;
      lech = Math.max(lech, Math.hypot(x - mong[i].pts[j][0], y - mong[i].pts[j][1]));
    }
    if (c.deu) lechAffine = Math.max(lechAffine, lech);
    else lechXaAnh = Math.max(lechXaAnh, lech);
  }
  bao('CT-01', lechAffine < 1e-9,
    `nấc · lật · xoay tự do · cắt — ${donHang.length} ca × ${DIEM.length} điểm khớp `
    + `geometry.point_matrix() tới ${lechAffine.toExponential(1)} px (nửa ulp của khung 8192px)`);
  bao('CT-01b', lechXaAnh < 1e-3,
    `phối cảnh (xạ ảnh): lệch tối đa ${lechXaAnh.toExponential(2)} px — nhiễu của hai phép giải hệ `
    + '8 ẩn, dưới ngưỡng 1e-3 px');
  bao('CT-02', lechKho === 0,
    `khổ khung ra khớp geometry.output_size_exact() từng pixel (lệch tối đa ${lechKho} px)`);

  /* ── ĐỐI CHỨNG ĐỎ ───────────────────────────────────────────────────────────────────── */
  for (const [ma, bop] of Object.entries(BOP)) {
    let lech = 0;
    for (let i = 0; i < donHang.length; i += 1) {
      const d = donHang[i];
      const c = chieuNet(bop(d.crop), { w: d.w, h: d.h });
      if (!c) continue;
      for (let j = 0; j < DIEM.length; j += 1) {
        const [px, py] = [DIEM[j][0] * d.w, DIEM[j][1] * d.h];
        const w = c.m[6] * px + c.m[7] * py + c.m[8];
        const x = (c.m[0] * px + c.m[1] * py + c.m[2]) / w;
        const y = (c.m[3] * px + c.m[4] * py + c.m[5]) / w;
        lech = Math.max(lech, Math.hypot(x - mong[i].pts[j][0], y - mong[i].pts[j][1]));
      }
    }
    bao(ma, lech > 10, `bản cố ý sai lệch ${lech.toFixed(1)} px — phép so THẬT SỰ bắt được lỗi`);
  }

  /* ── VÒNG TRÒN KHÉP KÍN: đi rồi về phải trùng ───────────────────────────────────────── */
  const { raDiem, veDiem, netRa, netVe } = await import('../../src/lib/khungNet');
  let lechVong = 0;
  for (const ca of CA) {
    const c = chieuNet(ca.crop, { w: 4000, h: 3000 });
    if (!c) continue;
    for (const [u, v] of DIEM) {
      const [a, b] = raDiem(c, u, v);
      const [u2, v2] = veDiem(c, a, b);
      lechVong = Math.max(lechVong, Math.abs(u2 - u), Math.abs(v2 - v));
    }
    const net = [{ radius: 0.05, points: [0.45, 0.3, 0.3, 0.22], offset: [0.02, -0.01], source: [0.4, 0.4] }];
    const lai = netVe(netRa(net, c), c);
    lechVong = Math.max(lechVong, Math.abs(lai[0].radius - 0.05));
    for (let i = 0; i < 4; i += 1) lechVong = Math.max(lechVong, Math.abs(lai[0].points[i] - net[0].points[i]));
    for (let i = 0; i < 2; i += 1) {
      lechVong = Math.max(lechVong, Math.abs((lai[0].offset ?? [])[i] - net[0].offset[i]));
      lechVong = Math.max(lechVong, Math.abs((lai[0].source ?? [])[i] - net[0].source[i]));
    }
  }
  bao('CT-03', lechVong < 1e-9,
    `đi rồi về (điểm · nét · bán kính · offset · source): lệch tối đa ${lechVong.toExponential(1)}`);

  /* ── HAI CA BÁM MẶT PHẢI TRẢ null, KHÔNG ĐƯỢC ĐOÁN ──────────────────────────────────── */
  const bamMat = chieuNet({ rect: [0.2, 0.1, 0.5, 0.4], eye_alignment: true }, { w: 4000, h: 3000 }) === null
    && chieuNet({ rect: [0.2, 0.1, 0.5, 0.4], subject_locate: true }, { w: 4000, h: 3000 }) === null
    && chieuNet({ rect: [0.2, 0.1, 0.5, 0.4] }, { w: 0, h: 0 }) === null;
  bao('CT-04', bamMat,
    'eye_alignment · subject_locate · khổ ảnh chưa biết ⇒ null (app KHÔNG đoán góc đo từ khuôn mặt)');

  console.log('');
  if (hong) {
    console.error(`✗ ${hong} phép ĐỎ — ma trận chiếu của app đã rời khỏi engine`);
    process.exit(1);
  }
  console.log('✓ ma trận chiếu của app = ma trận của engine trên toàn lưới ca (kèm 3 đối chứng đỏ)');
}

void main();
