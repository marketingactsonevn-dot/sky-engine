/**
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * GATE `check:retouch:chondom` — LUẬT GHÉP ĐỐM CỦA APP PHẢI BẰNG LUẬT CỦA ENGINE (SPOT-01, 18/09)
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 *
 * `lib/chonDom.ts` LÀ một bản thứ hai của `engine/retouch/spotpick.py` — nó phải là: bấm một dấu
 * thì dấu đổi NGAY, không chờ lượt `/blemish/spots` xếp hàng sau `/preview` trên worker đơn của
 * engine. Cái cấm không phải bản thứ hai mà là bản thứ hai KHÔNG AI ĐO (cùng bài
 * `check:retouch:crop:toan`). Lệch ở đây nghĩa là: dấu trên màn nói «đã giữ» mà bản xuất vẫn xoá
 * — hoặc ngược lại — và không gì báo.
 *
 * ĐO GÌ:
 *   CD-01  `tachLoaiTru` = `parse_off` trên recipe lành lẫn recipe hỏng;
 *   CD-02  `ghepDom` = `match` trên 300 + 120 ca ngẫu nhiên CÓ HẠT GIỐNG (ứng viên dày, loại trừ
 *          trôi tâm trong/ngoài dung sai, khung dọc/ngang/vuông) + các ca biên dựng tay (hai ứng
 *          viên cùng lọt dung sai, hai loại trừ tranh một ứng viên, đúng-bằng-biên, ĐỐM TÍ HON
 *          quanh SÀN `SAN_KHOP`);
 *   CD-03  `trangThaiDom` = `classify` cho mọi loại × mọi tổ hợp trọng số;
 *   CD-04  `batTatDom`: bấm tắt rồi bấm bật trả recipe về ĐÚNG mảng cũ; ứng viên 'kept' không ghi gì.
 *   CD-05  RECIPE SỐNG SÓT: `blemish.spots_off` qua vòng ghi/đọc phiên (đường «reload»), qua cú đổi
 *          chip Nhóm chủ thể, và KHÔNG đi theo preset tab / «Đặt lại tab» / chép chỉnh sửa (toạ độ
 *          trên mặt của ảnh A không có nghĩa gì trên ảnh B); `toPlainParams` đưa nó lên dây.
 *   CD-06  SÀN DUNG SAI: hằng số `SAN_KHOP` hai bên phải BẰNG NHAU tới từng chữ số (18/09 — hai
 *          bản lệch sàn thì mọi ca ghép đốm nhỏ lệch theo mà CD-02 chỉ báo «lệch», không chỉ ra
 *          vì sao).
 *   CD-90  ĐỐI CHỨNG ĐỎ: một bản `ghepDom` CỐ Ý SAI (bỏ luật một-một) PHẢI lệch engine.
 *   CD-91  ĐỐI CHỨNG ĐỎ THỨ HAI (18/09): bản có luật một-một nhưng BỎ SÀN — đúng con bug mà lượt
 *          soi 18/09 bắt được — PHẢI lệch engine. Không có ca nào phân biệt được hai bản thì gate
 *          này mù trước cái sàn nó vừa canh.
 *
 * DÙNG:  npm run check:retouch:chondom      (cần `engine/.venv`; thiếu là ĐỎ, không «bỏ qua»)
 */
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  SAN_KHOP, TRAN_LOAI_TRU, bangDom, batTatDom, ghepDom, tachLoaiTru, trangThaiDom,
  type DomUngVien, type TrongSoDom,
} from '../../src/lib/chonDom';
import { buildRetouchSessionDoc, parseRetouchSessionDoc } from '../../src/lib/sessionPersist';
import {
  applySectionValues, applySubjectPreset, defaultParams, defaultSectionValues, hasSubjectGroupEdits,
  pickSectionValues, presetFor, toPlainParams, writeParam, type Photo,
} from '../../src/lib/types';

const GOC = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const PY = resolve(GOC, 'engine/.venv/bin/python');

let hong = 0;
function bao(ma: string, ok: boolean, chu: string): void {
  if (!ok) hong += 1;
  console.log(`  ${ok ? '✓' : '✗'} ${ma}  ${chu}`);
}

/* Bộ sinh số có hạt giống (mulberry32) — hai lượt chạy phải ra CÙNG bộ ca. */
function rng(hat: number): () => number {
  let a = hat >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const lam6 = (v: number) => Math.round(v * 1e6) / 1e6;

type Ba = { x: number; y: number; r: number };
interface CaGhep { ten: string; w: number; h: number; cands: Ba[]; off: Ba[] }

function caNgauNhien(): CaGhep[] {
  const rd = rng(18092026);
  const KHO: Array<[number, number]> = [[1066, 1598], [5464, 8192], [4000, 3000], [2000, 2000]];
  const out: CaGhep[] = [];
  for (let k = 0; k < 300; k += 1) {
    const [w, h] = KHO[k % KHO.length];
    const n = 5 + Math.floor(rd() * 60);
    const cands: Ba[] = [];
    for (let i = 0; i < n; i += 1) {
      /* Dồn vào một vùng mặt hẹp để có nhiều cặp SÁT NHAU — chỗ luật một-một thật sự làm việc. */
      cands.push({ x: lam6(0.4 + rd() * 0.12), y: lam6(0.3 + rd() * 0.12), r: lam6(0.0006 + rd() * 0.006) });
    }
    const off: Ba[] = [];
    const m = Math.floor(rd() * 8);
    for (let j = 0; j < m; j += 1) {
      const c = cands[Math.floor(rd() * n)];
      const troi = rd() < 0.8 ? 0.9 : 2.5;    // đa số trôi TRONG dung sai, một phần ra ngoài (mồ côi)
      const goc = rd() * Math.PI * 2;
      off.push({
        x: lam6(c.x + Math.cos(goc) * c.r * troi * rd()),
        y: lam6(c.y + Math.sin(goc) * c.r * troi * rd()),
        r: lam6(c.r * (0.6 + rd() * 0.8)),
      });
    }
    out.push({ ten: `ngẫu nhiên #${k}`, w, h, cands, off });
  }
  return out;
}

/**
 * BĂNG THỨ HAI (18/09, cùng lượt thêm `SAN_KHOP`) — ĐỐM TÍ HON và trôi XA.
 *
 * Băng đầu sinh `r` từ 0,0006 và trôi tối đa 2,5·r ≈ 0,0015: sau khi có sàn, gần như mọi ca ấy
 * đều KHỚP, nên một mình nó không còn nuôi đủ loại trừ MỒ CÔI cho CD-02b, và cũng không có ca
 * nào nằm ở đúng vùng sàn làm việc. Băng này bù hai thứ đó:
 *   · `r` quanh cỡ đo được ở khổ 1600 (0,0005–0,0012 — tức 0,8–1,9 px) — vùng mà `max(r)` một
 *     mình không đủ với tới độ trôi 0,000561–0,000593 đo giữa khổ xem và khổ xuất;
 *   · một nửa số loại trừ trôi XA HẲN (4–12× sàn) ⇒ mồ côi thật, sàn nào cũng không cứu.
 */
function caTiHon(): CaGhep[] {
  const rd = rng(20260918);
  const KHO: Array<[number, number]> = [[1066, 1598], [5464, 8192], [3000, 2000]];
  const out: CaGhep[] = [];
  for (let k = 0; k < 120; k += 1) {
    const [w, h] = KHO[k % KHO.length];
    const n = 6 + Math.floor(rd() * 30);
    const cands: Ba[] = [];
    for (let i = 0; i < n; i += 1) {
      cands.push({ x: lam6(0.35 + rd() * 0.2), y: lam6(0.28 + rd() * 0.2), r: lam6(0.0005 + rd() * 0.0007) });
    }
    const off: Ba[] = [];
    const m = 1 + Math.floor(rd() * 6);
    for (let j = 0; j < m; j += 1) {
      const c = cands[Math.floor(rd() * n)];
      /* Trôi TUYỆT ĐỐI (không nhân với r) — đúng cách bộ dò trôi giữa hai khổ: quanh sàn với
         một nửa, xa hẳn với nửa kia. */
      const troi = rd() < 0.5 ? SAN_KHOP * (0.2 + rd() * 1.6) : SAN_KHOP * (4 + rd() * 8);
      const goc = rd() * Math.PI * 2;
      off.push({
        x: lam6(c.x + Math.cos(goc) * troi),
        y: lam6(c.y + Math.sin(goc) * troi),
        r: lam6(c.r * (0.6 + rd() * 0.8)),
      });
    }
    out.push({ ten: `tí hon #${k}`, w, h, cands, off });
  }
  return out;
}

const CA_BIEN: CaGhep[] = [
  { ten: 'hai ứng viên cùng lọt dung sai', w: 1000, h: 1000,
    cands: [{ x: 0.5, y: 0.5, r: 0.01 }, { x: 0.508, y: 0.5, r: 0.01 }], off: [{ x: 0.501, y: 0.5, r: 0.01 }] },
  { ten: 'hai loại trừ tranh một ứng viên', w: 1000, h: 1000,
    cands: [{ x: 0.5, y: 0.5, r: 0.01 }], off: [{ x: 0.503, y: 0.5, r: 0.01 }, { x: 0.499, y: 0.5, r: 0.01 }] },
  { ten: 'đúng bằng biên dung sai (d = r)', w: 1000, h: 1000,
    cands: [{ x: 0.5, y: 0.5, r: 0.0125 }], off: [{ x: 0.5125, y: 0.5, r: 0.0125 }] },
  { ten: 'khung dọc 2:3 — lệch theo x', w: 1000, h: 1500,
    cands: [{ x: 0.509, y: 0.5, r: 0.008 }], off: [{ x: 0.5, y: 0.5, r: 0.008 }] },
  { ten: 'khung dọc 2:3 — lệch theo y', w: 1000, h: 1500,
    cands: [{ x: 0.5, y: 0.509, r: 0.008 }], off: [{ x: 0.5, y: 0.5, r: 0.008 }] },
  { ten: 'không loại trừ', w: 1000, h: 1500, cands: [{ x: 0.5, y: 0.5, r: 0.008 }], off: [] },
  { ten: 'không ứng viên', w: 1000, h: 1500, cands: [], off: [{ x: 0.5, y: 0.5, r: 0.008 }] },

  /* ── SÀN DUNG SAI `SAN_KHOP` (18/09) — bốn ca ôm lấy đúng con số 0,0015 ────────────────────
     Số thật đo trên demo_train_19 (phiên xem 1600 ↔ phiên xuất 8192, ĐƠN VỊ CẠNH DÀI): bán kính
     đốm nhỏ nhất 0,000524, trôi tâm giữa hai khổ 0,000561–0,000593, cặp ứng viên gần nhau nhất
     0,004681. KHUNG VUÔNG ở đây để lệch theo x ĐÚNG BẰNG khoảng cách cạnh dài (kx = ky = 1) —
     méo theo tỉ lệ khung đã có hai ca «khung dọc 2:3» ngay trên canh rồi. */
  { ten: 'đốm tí hon, trôi đúng cỡ đo được (không sàn thì RƠI)', w: 1000, h: 1000,
    cands: [{ x: 0.5, y: 0.5, r: 0.000524 }], off: [{ x: 0.500593, y: 0.5, r: 0.000524 }] },
  { ten: 'đốm tí hon, trôi ĐÚNG BẰNG sàn', w: 1000, h: 1000,
    cands: [{ x: 0.5, y: 0.5, r: 0.0005 }], off: [{ x: 0.5 + SAN_KHOP, y: 0.5, r: 0.0005 }] },
  { ten: 'đốm tí hon, trôi VỪA QUÁ sàn ⇒ mồ côi', w: 1000, h: 1000,
    cands: [{ x: 0.5, y: 0.5, r: 0.0005 }], off: [{ x: 0.5 + SAN_KHOP * 1.02, y: 0.5, r: 0.0005 }] },
  /* Sàn KHÔNG được với sang đốm kề bên: cặp gần nhất thật cách 0,004681 — 3,1× sàn. Loại trừ
     đặt đúng tâm A phải ăn A và CHỈ A. */
  { ten: 'sàn không với sang hàng xóm (cặp gần nhất thật, 0,004681)', w: 1000, h: 1000,
    cands: [{ x: 0.5, y: 0.5, r: 0.0005 }, { x: 0.504681, y: 0.5, r: 0.0005 }],
    off: [{ x: 0.5, y: 0.5, r: 0.0005 }] },
];

const RECIPE: unknown[][] = [
  [], [0.1, 0.2], [0.1, 0.2, 0], [0.1, 0.2, -1], [0.1, 0.2, 0.01, 0.3],
  [0.1, 0.2, 0.01, 0.4, 0.5, 0.02], [0.5, 0.5, 0.004, 0.25, 0.75, 0.0009, 0.9, 0.1, 0.03],
];

const LOAI: DomUngVien['kind'][] = ['acne', 'freckle', 'mole', 'spot'];
const TRONG_SO: TrongSoDom[] = [
  { acne_weight: 100, freckle_weight: 100, remove_moles: false },
  { acne_weight: 0, freckle_weight: 100, remove_moles: false },
  { acne_weight: 100, freckle_weight: 0, remove_moles: true },
  { acne_weight: 0, freckle_weight: 0, remove_moles: true },
  { acne_weight: 0.4, freckle_weight: 0, remove_moles: false },
];

const PY_MA = `
import json, sys
sys.path.insert(0, ${JSON.stringify(resolve(GOC, 'engine'))})
from retouch import spotpick
from retouch.params import BlemishParams
d = json.load(sys.stdin)
ra = {
  "parse": [[list(t) for t in spotpick.parse_off(f)] for f in d["recipe"]],
  "match": [spotpick.match([(c["x"], c["y"], c["r"]) for c in ca["cands"]],
                           [(o["x"], o["y"], o["r"]) for o in ca["off"]], (ca["h"], ca["w"]))
            for ca in d["ca"]],
  "classify": [[[spotpick.classify(k, ch, BlemishParams(blemish_amount=50, **p)) for ch in (-1, 0)]
                for k in d["loai"]] for p in d["trong_so"]],
  "san": spotpick.SAN_KHOP,
  "tran": spotpick.MAX_OFF,
}
json.dump(ra, sys.stdout)
`;

function main(): void {
  console.log('\n══ GATE LUẬT GHÉP ĐỐM = LUẬT ENGINE — check:retouch:chondom ══');
  if (!existsSync(PY)) {
    bao('CD-00', false, `không có ${PY} — gate cần engine/.venv`);
    process.exit(1);
  }
  const ca = [...CA_BIEN, ...caNgauNhien(), ...caTiHon()];
  const r = spawnSync(PY, ['-c', PY_MA], {
    input: JSON.stringify({ recipe: RECIPE, ca, loai: LOAI, trong_so: TRONG_SO }),
    encoding: 'utf8', maxBuffer: 64 << 20,
  });
  if (r.status !== 0) {
    bao('CD-00', false, `python lỗi: ${(r.stderr || '').trim().split('\n').slice(-4).join(' | ')}`);
    process.exit(1);
  }
  const mong = JSON.parse(r.stdout) as {
    parse: number[][][]; match: number[][]; classify: string[][][]; san: number; tran: number;
  };
  bao('CD-00', mong.match.length === ca.length, `engine trả ${mong.match.length}/${ca.length} ca ghép`);

  /* CD-01 */
  let lechParse = 0;
  RECIPE.forEach((f, i) => {
    const ts = tachLoaiTru(f).map((o) => [o.x, o.y, o.r]);
    if (JSON.stringify(ts) !== JSON.stringify(mong.parse[i])) lechParse += 1;
  });
  bao('CD-01', lechParse === 0, `tachLoaiTru = parse_off trên ${RECIPE.length} recipe (lệch ${lechParse})`);

  /* CD-02 */
  let lechGhep = 0;
  let soCap = 0;
  let soMoCoi = 0;
  let viDu = '';
  ca.forEach((c, i) => {
    const ts = ghepDom(c.cands, c.off, c.w, c.h);
    soCap += ts.filter((j) => j >= 0).length;
    soMoCoi += c.off.length - ts.filter((j) => j >= 0).length;
    if (JSON.stringify(ts) !== JSON.stringify(mong.match[i])) {
      lechGhep += 1;
      if (!viDu) viDu = ` — ví dụ «${c.ten}»: TS ${JSON.stringify(ts)} ≠ PY ${JSON.stringify(mong.match[i])}`;
    }
  });
  bao('CD-02', lechGhep === 0,
    `ghepDom = match trên ${ca.length} ca (${soCap} cặp ghép, ${soMoCoi} loại trừ mồ côi) — lệch ${lechGhep}${viDu}`);
  bao('CD-02b', soCap > 300 && soMoCoi > 50,
    `bộ ca có làm việc thật: ${soCap} cặp ghép > 300 và ${soMoCoi} mồ côi > 50`);

  /* CD-03 */
  let lechTt = 0;
  TRONG_SO.forEach((p, a) => LOAI.forEach((k, b) => [-1, 0].forEach((ch, c) => {
    if (trangThaiDom(k, ch, p) !== mong.classify[a][b][c]) lechTt += 1;
  })));
  bao('CD-03', lechTt === 0,
    `trangThaiDom = classify trên ${TRONG_SO.length * LOAI.length * 2} tổ hợp (lệch ${lechTt})`);

  /* CD-04 — vòng bấm tắt/bật trên một bảng thật */
  const p0 = TRONG_SO[0];
  /* TÌM THEO TÊN, KHÔNG THEO CHỈ SỐ (18/09): `ca[10]` từng trỏ vào một ca ngẫu nhiên, rồi lượt
     thêm bốn ca biên «sàn dung sai» đẩy nó sang một ca hai-ứng-viên và CD-04b đỏ vì không còn
     ứng viên «kept» nào. Cùng bài với chính tính năng này: danh tính phải là thứ KHÔNG trôi khi
     danh sách dài ra. Cần ≥ 8 ứng viên để có đủ bốn loại. */
  const caBam = ca.find((c) => c.ten.startsWith('ngẫu nhiên') && c.cands.length >= 8);
  if (!caBam) {
    bao('CD-04', false, 'không tìm được ca ngẫu nhiên nào có ≥ 8 ứng viên');
    process.exit(1);
  }
  const ds: DomUngVien[] = caBam.cands.map((c, i) => ({
    ...c, kind: LOAI[i % 4], score: 0.05, large: false, face: 0, state: 'remove',
  }));
  /* Loại trừ có sẵn đặt XA cụm ứng viên (cụm nằm ở x 0,40–0,52 · y 0,30–0,42): nó phải là MỒ CÔI
     để phép «bấm tắt ⇒ đúng MỘT đốm sang off» đo đúng cú bấm chứ không đo nó. */
  const flat0 = [0.18, 0.72, 0.002];
  const b0 = bangDom(ds, flat0, p0, 1066, 1598);
  const iXoa = b0.trangThai.findIndex((x) => x === 'remove');
  const iGiu = b0.trangThai.findIndex((x) => x === 'kept');
  const tat = batTatDom(flat0, b0, iXoa, ds[iXoa]);
  const b1 = tat ? bangDom(ds, tat, p0, 1066, 1598) : null;
  const bat = tat && b1 ? batTatDom(tat, b1, iXoa, ds[iXoa]) : null;
  bao('CD-04', !!tat && !!b1 && b1.trangThai[iXoa] === 'off'
    && JSON.stringify(bat) === JSON.stringify(flat0)
    && b1.trangThai.filter((x) => x === 'off').length === 1,
    'bấm tắt ⇒ đúng MỘT đốm sang «off»; bấm lại ⇒ recipe về đúng mảng cũ (loại trừ có sẵn không bị đụng)');
  bao('CD-04b', iGiu >= 0 && batTatDom(flat0, b0, iGiu, ds[iGiu]) === null,
    'ứng viên «kept» (nốt ruồi khi Face Mole Removal tắt) không ghi gì vào recipe');

  /* CD-05 — recipe sống sót */
  const OFF = [0.702195, 0.419704, 0.001264, 0.647685, 0.382415, 0.005218];
  let pr = writeParam(defaultParams(), 'blemish.blemish_amount', 60);
  pr = writeParam(pr, 'blemish.spots_off', OFF as never);
  const day = (toPlainParams(pr).blemish as { spots_off?: unknown }).spots_off;
  bao('CD-05a', JSON.stringify(day) === JSON.stringify(OFF), '`toPlainParams` đưa spots_off lên dây (/preview · /tile · /jobs)');
  const anh = { id: 'a', path: '/x/a.jpg', params: pr, rating: 0, cull: 'none' } as unknown as Photo;
  const doc = buildRetouchSessionDoc({ photos: { a: anh }, photoIds: ['a'], photoId: 'a', selectedIds: [], section: 'portrait' } as never);
  const lai = parseRetouchSessionDoc(JSON.stringify(doc));
  bao('CD-05b', JSON.stringify(lai.photos[0]?.params.blemish.spots_off) === JSON.stringify(OFF)
    && lai.photos[0]?.params.blemish.blemish_amount === 60,
    'vòng ghi/đọc phiên (đường «reload») giữ nguyên spots_off');
  const chip = applySubjectPreset(pr, 'male');
  bao('CD-05c', JSON.stringify(chip.blemish.spots_off) === JSON.stringify(OFF) && chip.blemish.spots_off !== pr.blemish.spots_off,
    'đổi chip Nhóm chủ thể giữ spots_off (bản chép riêng, không dùng chung mảng)');
  bao('CD-05d', hasSubjectGroupEdits(writeParam(presetFor('female'), 'blemish.spots_off', OFF as never)) === false,
    'spots_off một mình KHÔNG làm chip hỏi «ghi đè chỉnh sửa?» (mảng so tham chiếu là luôn khác)');
  bao('CD-05e', !('blemish.spots_off' in pickSectionValues(pr, 'portrait')) && ('blemish.blemish_amount' in pickSectionValues(pr, 'portrait')),
    'preset tab / chép chỉnh sửa KHÔNG mang spots_off (nhưng vẫn mang blemish_amount)');
  const datLai = applySectionValues(pr, 'portrait', defaultSectionValues('portrait'));
  bao('CD-05f', JSON.stringify(datLai.blemish.spots_off) === JSON.stringify(OFF) && datLai.blemish.blemish_amount === 0,
    '«Đặt lại tab» trả các thanh về mặc định mà KHÔNG xoá đốm giữ tay (hàng Spot markers có nút riêng)');

  /* CD-06 — hai hằng số của hợp đồng phải BẰNG NHAU (sàn dung sai + trần số loại trừ). */
  bao('CD-06', mong.san === SAN_KHOP && mong.tran === TRAN_LOAI_TRU,
    `SAN_KHOP: TS ${SAN_KHOP} = PY ${mong.san} · MAX_OFF: TS ${TRAN_LOAI_TRU} = PY ${mong.tran}`);

  /* CD-90 — ĐỐI CHỨNG ĐỎ: bỏ luật một-một (mọi ứng viên trong dung sai đều bị ăn). */
  const ghepSai = (c: CaGhep): number[] => c.cands.map((cd) => {
    const L = Math.max(c.w, c.h);
    return c.off.findIndex((o) =>
      Math.hypot((cd.x - o.x) * c.w / L, (cd.y - o.y) * c.h / L) <= Math.max(o.r, cd.r, SAN_KHOP));
  });
  const lechSai = ca.filter((c, i) => JSON.stringify(ghepSai(c)) !== JSON.stringify(mong.match[i])).length;
  bao('CD-90', lechSai > 0,
    `đối chứng đỏ: bản bỏ luật một-một lệch engine ở ${lechSai}/${ca.length} ca (phải > 0)`);

  /* CD-91 — ĐỐI CHỨNG ĐỎ THỨ HAI (18/09): ĐÚNG bản trước lượt soi — có luật một-một, KHÔNG có
     sàn. Nó phải lệch engine, nếu không thì bộ ca của gate này mù trước cái sàn nó vừa canh. */
  const ghepKhongSan = (c: CaGhep): number[] => {
    const chu = new Array<number>(c.cands.length).fill(-1);
    const L = Math.max(c.w, c.h);
    const cap: Array<[number, number, number]> = [];
    c.off.forEach((o, j) => c.cands.forEach((cd, i) => {
      const d = Math.hypot((cd.x - o.x) * c.w / L, (cd.y - o.y) * c.h / L);
      if (d <= Math.max(o.r, cd.r)) cap.push([d, j, i]);
    }));
    cap.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);
    const daDung = new Array<boolean>(c.off.length).fill(false);
    for (const [, j, i] of cap) {
      if (daDung[j] || chu[i] >= 0) continue;
      daDung[j] = true;
      chu[i] = j;
    }
    return chu;
  };
  const lechSan = ca.filter((c, i) => JSON.stringify(ghepKhongSan(c)) !== JSON.stringify(mong.match[i]));
  bao('CD-91', lechSan.length > 0,
    `đối chứng đỏ: bản BỎ SÀN lệch engine ở ${lechSan.length}/${ca.length} ca (phải > 0)`
    + (lechSan[0] ? ` — ví dụ «${lechSan[0].ten}»` : ''));

  console.log(hong === 0 ? '\n  ✓ XANH\n' : `\n  ✗ ĐỎ — ${hong} phép hỏng\n`);
  process.exit(hong === 0 ? 0 : 1);
}

main();
