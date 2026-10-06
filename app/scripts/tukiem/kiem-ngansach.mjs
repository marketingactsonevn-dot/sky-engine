#!/usr/bin/env node
/**
 * PHÉP THỬ TẤT ĐỊNH CỦA CÁC BẢNG NGÂN SÁCH JS (HM-KT-11) — phần `node` của `npm run check:ngansach`: bảng bản
 * cài (`retouch` · `cut` của `chay-do-hieusuat.mjs --check`) và bảng Fast Cut không cần bản cài (`mayCut` của
 * `scripts/cut/nganSachCut.ts`).
 *
 * Không dựng app, không bấm giờ: chấm những BIÊN NHẬN dựng tại chỗ từ chính bảng (`nganSach.mjs`), rồi gọi thật
 * `chay-do-hieusuat.mjs --kiem=<file>` như Boss sẽ gọi. Phủ:
 *   · mọi dòng: đúng bằng cơ sở ⇒ ✓; vượt trần / tụt sàn MỘT dòng ⇒ đúng dòng ấy ✗ (đối chứng dương TỪNG dòng);
 *   · thiếu khoá ⇒ ✗ «thiếu» (trang đo đổi tên trường mà bảng không theo thì đỏ);
 *   · nhận chế độ theo khoá đo, kịch bản chưa có bảng (dài / mối nối) ⇒ ⊘ chứ không ✓;
 *   · CLI: biên nhận đạt ⇒ thoát 0, một dòng vượt ⇒ 1, biên nhận rỗng ⇒ 1 (hàng rào `docKetQua` — «CHƯA ĐO»);
 *   · bốn biên nhận THẬT trong `fixtures/ngan-sach/` (vắng một file ⇒ ĐỎ): 2.3 ⇒ đạt (chính là cơ sở), 17/09 trước
 *     đợt chữa khựng (`cut-17-09-khung-giat.json`: tua 2,5 khung/s) và bản 2.0 (kéo Da 0 khung khi kéo) ⇒ ĐỎ — bảng
 *     bắt được hai hồi quy có thật trong lịch sử.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DIEU_KIEN_DO, HE_SO, NGAN_SACH, danhGia, layGiaTri, mayBan, mucCua, nhanCheDo } from './nganSach.mjs';

const DAY = dirname(fileURLToPath(import.meta.url));
let phep = 0;
const loi = [];
const P = (ten, dk, goiY = '') => {
  phep += 1;
  if (dk) console.log(`✓ ${ten}`);
  else { console.log(`✗ ${ten}${goiY ? ` — ${goiY}` : ''}`); loi.push(ten); }
};

/** Biên nhận giả: mỗi khoá của bảng mang đúng giá trị `gia(dòng)`; khoá số trong đường ⇒ mảng. */
function bienNhan(cheDo, gia = (d) => d.coSo, bo = null) {
  const buoc = {};
  for (const d of NGAN_SACH[cheDo]) {
    if (d.khoa === bo) continue;
    const phan = d.khoa.split('.');
    let o = buoc;
    phan.slice(0, -1).forEach((k, i) => {
      if (o[k] === undefined) o[k] = /^\d+$/.test(phan[i + 1]) ? [] : {};
      o = o[k];
    });
    o[phan.at(-1)] = gia(d);
  }
  return { buoc, giay: 1 };
}
const vuot = (d) => (d.kieu === 'toiDa' ? mucCua(d) * 1.01 + 0.1 : mucCua(d) * 0.99 - 0.01);

for (const cheDo of Object.keys(NGAN_SACH)) {
  const bang = NGAN_SACH[cheDo];
  P(`${cheDo}: có điều kiện đo của cơ sở`, typeof DIEU_KIEN_DO[cheDo] === 'string' && DIEU_KIEN_DO[cheDo].length > 20);
  P(`${cheDo}: bảng có dòng, khoá không trùng, cơ sở > 0 (phép đếm được = 0: «tối đa 0 lần»)`, bang.length > 0
    && new Set(bang.map((d) => d.khoa)).size === bang.length
    && bang.every((d) => d.viec && (d.coSo > 0 || (d.coSo === 0 && d.donVi === 'lần' && d.kieu === 'toiDa'))));
  const goc = bienNhan(cheDo);
  P(`${cheDo}: biên nhận dựng từ bảng được nhận đúng chế độ`, nhanCheDo(goc) === cheDo, `nhận ${nhanCheDo(goc)}`);
  P(`${cheDo}: mọi khoá đọc lại được đúng số`, bang.every((d) => layGiaTri(goc.buoc, d.khoa) === d.coSo));
  P(`${cheDo}: giá trị = cơ sở ⇒ cả ${bang.length} dòng đạt`, danhGia(goc, cheDo).every((d) => d.trangThai === 'dat'));
  P(`${cheDo}: giá trị ĐÚNG BẰNG trần/sàn ⇒ vẫn đạt (biên đóng)`,
    danhGia(bienNhan(cheDo, (d) => mucCua(d)), cheDo).every((d) => d.trangThai === 'dat'));
  for (const d of bang) {
    const kq = danhGia(bienNhan(cheDo, (x) => (x === d ? vuot(x) : x.coSo)), cheDo);
    const hong = kq.filter((x) => x.trangThai !== 'dat').map((x) => x.khoa);
    P(`${cheDo}: ${d.khoa} ${d.kieu === 'toiDa' ? 'vượt trần' : 'tụt sàn'} ⇒ đúng dòng ấy đỏ`,
      hong.length === 1 && hong[0] === d.khoa, `đỏ: ${hong.join(', ') || 'không dòng nào'}`);
  }
  const thieu = danhGia(bienNhan(cheDo, (d) => d.coSo, bang[0].khoa), cheDo).find((x) => x.khoa === bang[0].khoa);
  P(`${cheDo}: thiếu khoá ${bang[0].khoa} ⇒ «thiếu» (đỏ)`, thieu?.trangThai === 'thieu');
  P(`${cheDo}: giá trị không phải số hữu hạn ⇒ «thiếu»`, danhGia(bienNhan(cheDo, (d) => (d === bang[0] ? 'x' : d.coSo)), cheDo)[0].trangThai === 'thieu');
}
P('hệ số 2,5: trần = 2,5 × cơ sở, sàn = cơ sở ÷ 2,5', HE_SO === 2.5
  && mucCua({ kieu: 'toiDa', coSo: 100 }) === 250 && mucCua({ kieu: 'toiThieu', coSo: 100 }) === 40);
P('máy bận: ngưỡng nửa số lõi, đúng biên', !mayBan(9, 18).ban && mayBan(9.01, 18).ban && mayBan(1, 18).moTa.includes('18 lõi'));
P('kịch bản dài / mối nối / lạ ⇒ không có bảng (null)', nhanCheDo({ buoc: { dai: {} } }) === null
  && nhanCheDo({ buoc: { R1: {} } }) === null && nhanCheDo({ buoc: { khac: 1 } }) === null);

/* ── CLI thật: `chay-do-hieusuat.mjs --kiem=<file>` ─────────────────────────────────────────────── */
const NGUOI_LAI = join(DAY, 'chay-do-hieusuat.mjs');
const san = mkdtempSync(join(tmpdir(), 'sky-kiem-ngansach-'));
const chay = (f) => spawnSync(process.execPath, [NGUOI_LAI, `--kiem=${f}`], { encoding: 'utf8', timeout: 30_000,
  env: { ...process.env, SKY_APP_PATH: '' } });
try {
  const ghi = (ten, kq) => { const f = join(san, ten); writeFileSync(f, typeof kq === 'string' ? kq : JSON.stringify(kq)); return f; };
  const dat = chay(ghi('dat.json', bienNhan('retouch')));
  P('CLI: biên nhận đạt ⇒ thoát 0, in bảng', dat.status === 0 && /ngân sách retouch: 17 đạt · 0 vượt/.test(dat.stdout), `${dat.status} ${dat.stderr}`);
  const d0 = NGAN_SACH.cut[0];
  const hong = chay(ghi('hong.json', bienNhan('cut', (d) => (d === d0 ? vuot(d) : d.coSo))));
  P('CLI: một dòng vượt ⇒ thoát 1', hong.status === 1 && hong.stdout.includes(`✗ ${d0.khoa}`), `${hong.status}`);
  const rong = chay(ghi('rong.json', '{}'));
  P('CLI: biên nhận rỗng ⇒ «CHƯA ĐO», thoát 1', rong.status === 1 && rong.stderr.includes('CHƯA ĐO'), `${rong.status} ${rong.stderr}`);
  const dai = chay(ghi('dai.json', { buoc: { dai: { soSua: 1 } } }));
  P('CLI: kịch bản dài ⇒ ⊘ BỎ QUA MỘT PHẦN, thoát 0', dai.status === 0 && dai.stdout.includes('⊘ BỎ QUA MỘT PHẦN'), `${dai.status}`);

  /* ── REAL receipts — copied byte for byte into `fixtures/ngan-sach/` from the receipts of install 2.3 and of a later
     measurement run. They are the table's own POSITIVE CONTROLS — the table must catch a real regression in both — so
     a missing file is RED, not ⊘: a control must never disappear silently. ─────────────────────────────────────────── */
  const BIEN_NHAN = join(DAY, 'fixtures', 'ngan-sach');
  const THAT = [
    ['retouch-2.3.json', 0, 'bản 2.3 (cơ sở) đạt'],
    ['cut-2.3.json', 0, 'bản 2.3 (cơ sở) đạt'],
    ['cut-17-09-khung-giat.json', 1, '17/09 trước đợt chữa khựng (tua 2,5 khung/s) ĐỎ'],
    ['retouch-2.0.json', 1, 'bản 2.0 (kéo Da 0 khung khi kéo) ĐỎ'],
  ];
  for (const [f, ma, ten] of THAT) {
    const duong = join(BIEN_NHAN, f);
    if (!existsSync(duong)) {
      P(`biên nhận thật ${f}: ${ten}`, false, `vắng \`${duong}\` — đối chứng dương của bảng đã mất`);
      continue;
    }
    const r = chay(duong);
    P(`biên nhận thật ${f}: ${ten}`, r.status === ma, `thoát ${r.status}`);
  }
} finally {
  rmSync(san, { recursive: true, force: true });
}

console.log(`${loi.length ? '✗' : '✓'} kiem-ngansach: ${phep} phép thử · ${loi.length} đỏ`);
process.exit(loi.length ? 1 : 0);
