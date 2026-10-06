/**
 * CÂU LỆNH LÔ KHÔNG MỞ APP (HM-KT-21) — phần app của gate `check:lo:khongapp`.
 *
 * Hub dựng câu lệnh (`lib/loKhongApp.ts`) để Boss chép sang Terminal. Hai chỗ có thể hỏng mà không ai
 * thấy tới lúc Boss dán lệnh lúc nửa đêm:
 *   L1  BỌC NHÁY: `sh` tách câu lệnh ra đúng argv đã dựng — đường có dấu cách, nháy đơn, `$`, `\`,
 *       tiếng Việt, chuỗi rỗng. Có đối chứng dương: ghép bằng dấu cách trần phải bị bắt.
 *   L2  CỜ: parser THẬT của `engine/tools/sky_lo.py` (`dung_parser()`) đọc argv ấy ra đúng chế độ, thư
 *       mục, preset (đúng thứ tự), định dạng, chất lượng — tên cờ hai bên không lệch nhau.
 *   L3  `raNamTrongVao` — ca `canh` mà thư mục ra nằm trong thư mục vào (lệnh từ chối) Hub nói trước.
 *
 * Chạy: tsx scripts/retouch/check-lo-khong-app.ts   (npm run check:lo:khongapp chạy nó trước pytest)
 */
import { execFileSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { argvLenhLo, cauLenhLo, nhayShell, raNamTrongVao, type CauHinhLenhLo } from '../../src/lib/loKhongApp';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const PY = join(APP, '../engine/.venv/bin/python');
const LENH = join(APP, '../engine/tools/sky_lo.py');

let ok = 0;
let hong = 0;
function ket(ten: string, dat: boolean, chiTiet = ''): void {
  if (dat) ok += 1;
  else hong += 1;
  console.log(`  ${dat ? '✓' : '✗'} ${ten}${chiTiet ? ` — ${chiTiet}` : ''}`);
}

/** argv mà `sh` tách ra từ một câu lệnh (không chạy lệnh — chỉ `printf` từng đối số). `null` = sh báo lỗi cú pháp. */
function tachBangSh(cau: string): string[] | null {
  try {
    const ra = execFileSync('/bin/sh', ['-c', `set -- ${cau}; for a in "$@"; do printf '%s\\0' "$a"; done`],
      { stdio: ['ignore', 'pipe', 'ignore'] });
    return ra.toString('utf8').split('\0').slice(0, -1);
  } catch {
    return null;
  }
}

const CA: CauHinhLenhLo[] = [
  {
    python: '/Applications/Retouch Engine.app/Contents/Resources/engine/.venv/bin/python',
    lenh: '/Applications/Retouch Engine.app/Contents/Resources/engine/tools/sky_lo.py',
    cheDo: 'canh', vao: "/Volumes/THẺ 01/Buổi cô dâu O'Neil", ra: '/Users/boss/Desktop/Giao $KHACH `x` \\ne',
    presetIds: ['color/mau-nen-buoi-a', 'portrait/da-nhe-nu-55'], dinhDang: 'jpg', chatLuong: 92,
  },
  {
    python: '/x/.venv/bin/python', lenh: '/x/engine/tools/sky_lo.py', cheDo: 'xuat',
    vao: '/Ảnh/Ngoại cảnh', ra: '/tmp/ra', presetIds: [], dinhDang: 'tiff', chatLuong: 95,
  },
  {
    python: '/x/python', lenh: '/x/sky_lo.py', cheDo: 'xuat', vao: '/a', ra: '/b',
    presetIds: ['crop/khung-doc-4-5-nghieng'], dinhDang: 'png', chatLuong: 50,
  },
];

console.log('[L1] Bọc nháy — sh tách lại đúng argv');
for (const c of CA) {
  const argv = argvLenhLo(c);
  const tach = tachBangSh(cauLenhLo(c));
  ket(`${c.cheDo} · ${c.vao}`, JSON.stringify(tach) === JSON.stringify(argv), JSON.stringify((tach ?? []).slice(0, 5)));
}
ket('chuỗi rỗng vẫn là một đối số', JSON.stringify(tachBangSh(['a', '', 'b'].map(nhayShell).join(' '))) === '["a","","b"]');
ket("đối chứng dương: ghép trần bằng dấu cách bị bắt",
  JSON.stringify(tachBangSh(argvLenhLo(CA[0]).join(' '))) !== JSON.stringify(argvLenhLo(CA[0])));

console.log('[L2] Parser THẬT của sky_lo.py đọc đúng argv');
const MA_PY = [
  'import json, sys',
  `sys.path.insert(0, ${JSON.stringify(join(APP, '../engine/tools'))})`,
  'import sky_lo',
  'ra = []',
  'for argv in json.load(sys.stdin):',
  '    a = sky_lo.dung_parser().parse_args(argv[2:])',
  '    ra.append({k: v for k, v in vars(a).items() if k != "thu_muc_cau_hinh"})',
  'print(json.dumps(ra, ensure_ascii=False))',
].join('\n');
const docRa = JSON.parse(
  execFileSync(PY, ['-c', MA_PY], { input: JSON.stringify(CA.map(argvLenhLo)) }).toString('utf8'),
) as Record<string, unknown>[];
CA.forEach((c, i) => {
  const a = docRa[i];
  const vaoPy = Array.isArray(a.vao) ? (a.vao as string[])[0] : a.vao;
  ket(`${c.cheDo} · chế độ`, a.lenh === c.cheDo);
  ket(`${c.cheDo} · thư mục vào/ra`, vaoPy === c.vao && a.ra === c.ra);
  ket(`${c.cheDo} · preset đúng thứ tự`, JSON.stringify(a.preset ?? []) === JSON.stringify(c.presetIds));
  ket(`${c.cheDo} · định dạng`, a.dinh_dang === c.dinhDang);
  ket(`${c.cheDo} · chất lượng`, a.chat_luong === (c.dinhDang === 'jpg' ? c.chatLuong : 95));
});
ket('lệnh thật nằm ở đường Hub trỏ tới (tools/sky_lo.py)', execFileSync(PY, [LENH, '--help']).toString('utf8').includes('xuat'));

console.log('[L3] Thư mục ra nằm trong thư mục vào');
ket('trùng hẳn', raNamTrongVao('/a/b', '/a/b/'));
ket('thư mục con', raNamTrongVao('/a/b', '/a/b/ra'));
ket('tên cùng tiền tố KHÔNG phải con', !raNamTrongVao('/a/b', '/a/bc'));
ket('thư mục cha không phải con', !raNamTrongVao('/a/b', '/a'));
ket('ô trống không báo', !raNamTrongVao('', '/a'));

console.log(`\n${hong === 0 ? '✓' : '✗'} check-lo-khong-app: ${ok} ✓ · ${hong} ✗`);
process.exit(hong === 0 ? 0 : 1);
