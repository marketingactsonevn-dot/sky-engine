#!/usr/bin/env node
/**
 * SỐ PHIÊN BẢN — MỘT LỆNH NÂNG ĐỜI, MỘT CỔNG CANH LỆCH.
 *
 * Every installed build, the Download tab and downloaded updates share one version number. It lives
 * in **six separate places**: `app/package.json`, `app/src-tauri/tauri.conf.json`,
 * `app/src-tauri/Cargo.toml`, `app/src-tauri/Cargo.lock`, `engine/server/service.py` and
 * `app/src/lib/phienBan.ts`. A place missed in a manual bump does not complain: the header chip
 * reads `engine.version`, the Fast Cut header reads the TS constant, Info.plist and `updates.json`
 * read tauri.conf. Four numbers can disagree while the app runs fine, and the mismatch only shows
 * when support asks which build the user has.
 *
 * HAI VIỆC, MỘT FILE:
 *   node app/scripts/phien-ban.mjs            → KIỂM: sáu chỗ có khớp nhau không (dùng làm gate)
 *   node app/scripts/phien-ban.mjs 2.1.0      → NÂNG: sửa cả sáu chỗ rồi kiểm lại
 *   node app/scripts/phien-ban.mjs --minor    → NÂNG lên số phụ kế tiếp (2.0.0 → 2.1.0)
 *   node app/scripts/phien-ban.mjs --patch    → 2.1.0 → 2.1.1
 *
 * VÌ SAO KHÔNG BẮT `cut/core/version.ts` ĐỌC `__APP_VERSION__`: chú thích trong chính file đó đã
 * ghi lý do — các gate chạy bằng `tsx` không có `define` của Vite nên biến ấy `undefined`, và một
 * chip version `Vundefined` trong bản gate là thứ không ai phát hiện. Giữ hằng, nhưng có cổng canh.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const GOC = resolve(APP, '..');

/** Sáu nguồn sự thật + cách đọc/ghi từng chỗ. `nhan` là tên hiện trong báo lỗi. */
const NGUON = [
  {
    nhan: 'app/package.json',
    file: join(APP, 'package.json'),
    doc: (s) => JSON.parse(s).version,
    ghi: (s, v) => s.replace(/^(\s*"version":\s*")[^"]+(")/m, `$1${v}$2`),
  },
  {
    nhan: 'app/src-tauri/tauri.conf.json',
    file: join(APP, 'src-tauri', 'tauri.conf.json'),
    doc: (s) => JSON.parse(s).version,
    ghi: (s, v) => s.replace(/^(\s*"version":\s*")[^"]+(")/m, `$1${v}$2`),
  },
  {
    nhan: 'app/src-tauri/Cargo.toml',
    file: join(APP, 'src-tauri', 'Cargo.toml'),
    doc: (s) => s.match(/^version\s*=\s*"([^"]+)"/m)?.[1],
    ghi: (s, v) => s.replace(/^(version\s*=\s*")[^"]+(")/m, `$1${v}$2`),
  },
  {
    nhan: 'engine/server/service.py',
    file: join(GOC, 'engine', 'server', 'service.py'),
    doc: (s) => s.match(/^VERSION\s*=\s*"([^"]+)"/m)?.[1],
    ghi: (s, v) => s.replace(/^(VERSION\s*=\s*")[^"]+(")/m, `$1${v}$2`),
  },
  {
    // Cargo.lock cũng khai số của gói `retouch-engine` — không sửa cùng thì nó lệch một bản
    // mỗi lần nâng (2.5.0 mà lock còn 2.4.0), rồi lần `cargo` kế tự sync thành một diff mồ côi
    // rơi vào commit chẳng liên quan (mũi soát V2 đêm 27/08 vấp đúng ca này). Khớp đích danh
    // khối `name = "retouch-engine"` để không đụng version của dependency nào khác.
    nhan: 'app/src-tauri/Cargo.lock',
    file: join(APP, 'src-tauri', 'Cargo.lock'),
    doc: (s) => s.match(/name = "retouch-engine"\nversion = "([^"]+)"/)?.[1],
    ghi: (s, v) => s.replace(/(name = "retouch-engine"\nversion = ")[^"]+(")/, `$1${v}$2`),
  },
  {
    // Nguồn chung của mọi workspace (chip Header · chip Fast Cut · dấu dự án · telemetry) — sửa
    // số ở đây là mọi chỗ hiện số đổi theo.
    // `cut/core/version.ts` nay chỉ re-export — không còn số để canh, đừng thêm lại vào danh sách.
    nhan: 'app/src/lib/phienBan.ts',
    file: join(APP, 'src', 'lib', 'phienBan.ts'),
    doc: (s) => s.match(/APP_VERSION\s*=\s*'([^']+)'/)?.[1],
    ghi: (s, v) => s.replace(/(APP_VERSION\s*=\s*')[^']+(')/, `$1${v}$2`),
  },
];

const doc = () =>
  NGUON.map((n) => {
    const noiDung = readFileSync(n.file, 'utf8');
    return { ...n, noiDung, v: n.doc(noiDung) };
  });

/** `2.1.0` — ba số, không hậu tố. Khuôn hẹp vì Cargo và Info.plist đều kén. */
const HOP_LE = /^\d+\.\d+\.\d+$/;

const arg = process.argv[2];
const hienTai = doc();
const moc = hienTai[0].v;

if (arg === '--minor' || arg === '--patch') {
  const [a, b, c] = String(moc).split('.').map(Number);
  /* LUẬT ĐÁNH SỐ CỦA ĐẠI CA (23/08): «cứ mỗi file cài mới thì lên 2.2, 2.3…, hết 2.9 thì lên
     3.0». Tức số phụ chỉ chạy 0..9 rồi tràn sang số chính — KHÔNG có 2.10, vì tên bản cài là
     thứ người ta đọc và so bằng mắt («2.10» đứng cạnh «2.9» thì mắt đọc là nhỏ hơn). Số thứ ba
     giữ nguyên vai bản vá trong cùng một đời. */
  var muon = arg === '--minor'
    ? (b >= 9 ? `${a + 1}.0.0` : `${a}.${b + 1}.0`)
    : `${a}.${b}.${c + 1}`;
} else if (arg && !arg.startsWith('-')) {
  var muon = arg;
} else if (arg) {
  console.error(`✗ Không hiểu tham số «${arg}». Dùng: phien-ban.mjs [2.1.0 | --minor | --patch]`);
  process.exit(1);
}

if (typeof muon === 'string') {
  /* CHẶN SỐ LÙI (04/09): `vongdoi.rs` so số để báo bản mới; một số THẤP hơn số đang có làm mọi máy
     đã cài im lặng không bao giờ thấy bản mới. Đặt lại số là quyết định CÓ CHỦ ĐÍCH của Đại ca
     (6.1 → 2.0 ngày 04/09, kèm `seq` kỳ 2 trong manifest) — phải khai `CHO_PHEP_LUI=1` để đi qua. */
  const soCua = (v) => String(v).split('.').map((x) => parseInt(x, 10) || 0);
  const lui = (() => { const [a, b] = [soCua(moc), soCua(muon)]; for (let i = 0; i < 3; i++) { if ((b[i] ?? 0) !== (a[i] ?? 0)) return (b[i] ?? 0) < (a[i] ?? 0); } return false; })();
  if (lui && process.env.CHO_PHEP_LUI !== '1') {
    console.error(`✗ «${muon}» THẤP hơn số hiện tại ${moc} — máy đã cài sẽ không thấy bản mới. Cố ý đặt lại số thì chạy với CHO_PHEP_LUI=1 (và nâng KY_DANH_SO ở vongdoi.rs + sinh-updates-json.mjs).`);
    process.exit(1);
  }
  if (!HOP_LE.test(muon)) {
    console.error(`✗ «${muon}» không đúng khuôn X.Y.Z (Cargo và Info.plist đều từ chối hậu tố).`);
    process.exit(1);
  }
  for (const n of hienTai) {
    const sau = n.ghi(n.noiDung, muon);
    if (sau === n.noiDung && n.v !== muon) {
      console.error(`✗ Không thay được số trong ${n.nhan} — khuôn file đã đổi, sửa phien-ban.mjs.`);
      process.exit(1);
    }
    if (sau !== n.noiDung) writeFileSync(n.file, sau, 'utf8');
  }
  console.log(`▸ Nâng ${moc} → ${muon} ở ${NGUON.length} chỗ.`);
  console.log('  Nhớ: bản cài kế tiếp phải BUILD LẠI mới mang số mới (Info.plist + binary + engine).');
}

// ── Kiểm (chạy cả sau khi nâng lẫn khi gọi trần: đây là cổng gate) ───────────────────────────
const sau = doc();
const lech = sau.filter((n) => n.v !== sau[0].v);
const thieu = sau.filter((n) => !n.v);

if (thieu.length > 0) {
  for (const n of thieu) console.error(`✗ Không đọc được số phiên bản trong ${n.nhan}`);
  process.exit(1);
}
if (lech.length > 0) {
  console.error(`✗ Số phiên bản LỆCH NHAU — chip header, Info.plist và updates.json sẽ nói khác nhau:`);
  for (const n of sau) console.error(`    ${n.v.padEnd(10)} ${n.nhan}`);
  console.error(`  Chữa: node app/scripts/phien-ban.mjs ${sau[0].v}`);
  process.exit(1);
}
if (!HOP_LE.test(sau[0].v)) {
  console.error(`✗ «${sau[0].v}» không đúng khuôn X.Y.Z.`);
  process.exit(1);
}
console.log(`✓ Phiên bản: ${sau[0].v} — khớp ở cả ${NGUON.length} chỗ (app · tauri · cargo · engine · bốn workspace).`);
