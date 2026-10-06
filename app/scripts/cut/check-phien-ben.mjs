#!/usr/bin/env node
/**
 * GATE ĐỘ BỀN ĐƯỜNG GHI PHIÊN — `npm run check:phien:ben` (mũi E, 12/09).
 *
 * VÌ SAO CÓ THÊM GATE NÀY BÊN CẠNH `check:phien:atomic`. Gate atomic canh phần «hai bước»:
 * ghi tmp rồi rename, và dọn xác `.tmp-*`. Nó KHÔNG canh được — và không nên giả vờ canh —
 * phần ÉP XUỐNG ĐĨA. `rename` atomic về THỨ TỰ TÊN chứ không về DỮ LIỆU: thiếu `sync_all` thì
 * sau một cú mất điện, file phiên vẫn CÓ TÊN mà RUỘT CỤT, `parseProjectDocument` ném, app mở ra
 * trắng trơn, còn bản cũ đã bị rename phủ mất. Không có phép thử Rust nào dựng lại được cảnh
 * mất điện trên máy Boss, nên thứ canh được ở đây là NGUỒN và THỨ TỰ — và đó đúng là thứ vỡ im
 * lặng: ai đổi `File::create+write_all+sync_all` về lại `std::fs::write` thì cargo xanh, app
 * chạy y hệt, chỉ khác là độ bền đã đi mất.
 *
 * BỐN CHỐT (đều soi thân hàm `ghi_atomic_vao_thu_muc` trong `src-tauri/src/cut.rs`):
 *   1. nội dung đi qua `File::create(&tmp)` + `write_all(contents)` — không ghi thẳng một phát;
 *   2. có `sync_all()` trên file tmp, và nó đứng TRƯỚC `fs::rename` (so vị trí chuỗi, không chỉ
 *      đòi «có mặt» — đặt sau rename là vô nghĩa về độ bền mà vẫn lọt nếu chỉ đòi có mặt);
 *   3. có fsync THƯ MỤC sau rename (`File::open(dir)` + `sync_all`), và nuốt lỗi (`let _ =`);
 *   4. CHỐT KHÔNG PHÌNH: mọi `fs::rename` trong cut.rs phải nằm trong cửa ghi bền. Ngưỡng hôm
 *      nay là 0 chỗ ngoài cửa — con số này CHỈ ĐƯỢC GIẢM, thêm một đường rename mới là đỏ.
 *
 * ĐỐI CHỨNG DƯƠNG (`--phachoi`): tự tay dựng lại đúng bốn con bug trên một BẢN SAO trong bộ nhớ
 * của nguồn thật (không đụng file trên đĩa) và đòi mỗi bản phá làm ĐỎ đúng chốt của nó. Bàn đo
 * nào không nhìn thấy bug thì chính bàn đo ấy là bug — gate này chạy `--phachoi` là tự khai mắt.
 *
 * GIÁ CỦA THỨ GATE NÀY BẢO VỆ (đo bằng rustc -O, ghi vào chính thư mục phiên trên ổ APFS, trung
 * vị 40 lượt sau 3 lượt nguội): 97 KB 0,32 → 7,58 ms · 686 KB 0,47 → 7,57 ms · 1,6 MB 0,43 →
 * 8,27 ms. ~8 ms mỗi nhịp tự-lưu, chạy ngoài luồng webview. Số này nằm trong docstring của
 * `ghi_atomic_vao_thu_muc` để lần sau không ai phải đoán giá — và để không ai lấy cớ «chậm» mà
 * nới nhịp tự-lưu.
 */
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const DUONG_NGUON = join(APP, 'src-tauri', 'src', 'cut.rs');

/** Số chỗ `fs::rename` được phép nằm NGOÀI cửa ghi bền trong cut.rs. Chỉ được giảm. */
const TRAN_RENAME_NGOAI_CUA = 0;

/** Cắt thân `ghi_atomic_vao_thu_muc`: từ chữ ký tới dấu `}` ở cột 0 đầu tiên. */
function thanGhiBen(nguon) {
  const sau = nguon.split('fn ghi_atomic_vao_thu_muc')[1];
  if (sau === undefined) return null;
  return sau.split('\n}')[0];
}

/**
 * Soi một bản nguồn, trả về mảng câu lỗi (rỗng = xanh). Tách hẳn khỏi I/O để `--phachoi` gọi
 * lại được trên bản đã phá mà không phải ghi file tạm nào.
 */
function soi(nguon) {
  const loi = [];
  const than = thanGhiBen(nguon);
  if (than === null) {
    return ['[1] không tìm thấy `ghi_atomic_vao_thu_muc` — cửa ghi phiên biến mất'];
  }

  // ── Chốt 1: nội dung đi qua create + write_all, không phải một phát fs::write ──────────
  const coCreate = than.includes('File::create(&tmp)');
  const coWriteAll = /write_all\(\s*contents\s*\)/.test(than);
  if (!coCreate || !coWriteAll) {
    loi.push(
      '[1] thân ghi không còn `File::create(&tmp)` + `write_all(contents)` — ghi thẳng một phát thì ' +
        'không còn tay cầm nào để gọi `sync_all` trước rename',
    );
  }

  // ── Chốt 2: sync_all trên tmp, và phải ĐỨNG TRƯỚC rename ──────────────────────────────
  const viTriRename = than.indexOf('std::fs::rename(&tmp, &path)');
  const viTriSync = than.indexOf('f.sync_all()');
  if (viTriRename < 0) {
    loi.push('[2] thân ghi không còn `std::fs::rename(&tmp, &path)` — mất luôn bước đổi tên atomic');
  } else if (viTriSync < 0) {
    loi.push(
      '[2] thân ghi không còn `f.sync_all()` trên file tmp — mất điện giữa chừng lại để lại file ' +
        'phiên CÓ TÊN mà ruột cụt',
    );
  } else if (viTriSync > viTriRename) {
    loi.push(
      '[2] `f.sync_all()` nằm SAU `rename` — ép đĩa sau khi đã đổi tên không cứu được ca «có tên, ' +
        'rỗng ruột»; phải sync tmp TRƯỚC rename',
    );
  }

  // ── Chốt 3: fsync thư mục sau rename, và phải nuốt lỗi ────────────────────────────────
  const mauFsyncDir = /let\s+_\s*=\s*std::fs::File::open\(dir\)\.and_then\(\|[a-z_]+\|\s*[a-z_]+\.sync_all\(\)\)/;
  const khopDir = nguon.match(mauFsyncDir) && than.match(mauFsyncDir);
  if (!khopDir) {
    loi.push(
      '[3] thiếu fsync THƯ MỤC nuốt lỗi sau rename (`let _ = std::fs::File::open(dir).and_then(|d| ' +
        'd.sync_all())`) — cái tên mới chưa chắc đã ra khỏi cache metadata',
    );
  } else if (viTriRename >= 0 && than.indexOf(khopDir[0]) < viTriRename) {
    loi.push('[3] fsync thư mục nằm TRƯỚC rename — nó phải chốt cái tên MỚI, tức sau rename');
  }

  // ── Chốt 4: không đẻ thêm đường rename ngoài cửa ghi bền ──────────────────────────────
  const tongRename = (nguon.match(/fs::rename\(/g) ?? []).length;
  const renameTrongCua = (than.match(/fs::rename\(/g) ?? []).length;
  const ngoaiCua = tongRename - renameTrongCua;
  if (ngoaiCua > TRAN_RENAME_NGOAI_CUA) {
    loi.push(
      `[4] có ${ngoaiCua} chỗ \`fs::rename\` trong cut.rs nằm NGOÀI cửa ghi bền (trần ${TRAN_RENAME_NGOAI_CUA}, ` +
        'chỉ được giảm) — đường ghi mới phải đi qua `ghi_atomic_vao_thu_muc`, đừng gõ lần thứ hai',
    );
  }

  return loi;
}

/* ── ĐỐI CHỨNG DƯƠNG: phá đúng bốn con bug, đòi gate đỏ đúng chốt ───────────────────────── */

const BAN_PHA = [
  {
    ten: 'ghi thẳng một phát (bỏ create+write_all+sync_all)',
    chot: '[1]',
    pha: (s) =>
      s.replace(
        /\(\|\| -> std::io::Result<\(\)> \{[\s\S]*?\}\)\(\)\n\s*\.map_err/,
        'std::fs::write(&tmp, contents).map_err',
      ),
  },
  {
    ten: 'còn sync_all nhưng ĐẶT SAU rename',
    chot: '[2]',
    pha: (s) => {
      const than = thanGhiBen(s);
      const thanMoi = than
        .replace('        f.sync_all()\n', '        Ok(())\n')
        .replace(
          '    let _ = std::fs::File::open(dir)',
          '    let _ = { let f = std::fs::File::open(&path); f.and_then(|f| f.sync_all()) };\n    let _ = std::fs::File::open(dir)',
        );
      return s.replace(than, thanMoi);
    },
  },
  {
    ten: 'bỏ fsync thư mục sau rename',
    chot: '[3]',
    pha: (s) => s.replace(/\n\s*let _ = std::fs::File::open\(dir\)\.and_then\(\|d\| d\.sync_all\(\)\);/, ''),
  },
  {
    ten: 'đẻ thêm một đường rename ngoài cửa ghi bền',
    chot: '[4]',
    pha: (s) =>
      `${s}\nfn duong_ghi_tat(a: &Path, b: &Path) {\n    let _ = std::fs::rename(a, b);\n}\n`,
  },
];

function chayPhaChoi(nguon) {
  let hong = 0;
  const goc = soi(nguon);
  if (goc.length > 0) {
    console.error('  ✗ đối chứng: nguồn THẬT phải xanh trước đã, nhưng đang đỏ:');
    for (const c of goc) console.error(`      ${c}`);
    hong += 1;
  } else {
    console.log('  ✓ đối chứng âm: nguồn thật xanh');
  }
  for (const b of BAN_PHA) {
    const phaXong = b.pha(nguon);
    if (phaXong === nguon) {
      console.error(`  ✗ đối chứng «${b.ten}»: KHÔNG phá được nguồn (mẫu thay không khớp) — bản phá vô nghĩa`);
      hong += 1;
      continue;
    }
    const ket = soi(phaXong);
    if (ket.some((c) => c.startsWith(b.chot))) {
      console.log(`  ✓ đối chứng dương «${b.ten}» → đỏ đúng chốt ${b.chot}`);
    } else {
      console.error(
        `  ✗ đối chứng dương «${b.ten}»: gate KHÔNG thấy — chốt ${b.chot} mù. Thu được: ${
          ket.length ? ket.join(' | ') : 'xanh'
        }`,
      );
      hong += 1;
    }
  }
  return hong;
}

/* ── CHẠY ───────────────────────────────────────────────────────────────────────────────── */

const nguon = readFileSync(DUONG_NGUON, 'utf8');
const phaChoi = process.argv.includes('--phachoi');

if (phaChoi) {
  const hong = chayPhaChoi(nguon);
  if (hong > 0) {
    console.error(`✗ check:phien:ben --phachoi — ${hong} lỗi`);
    process.exit(1);
  }
  console.log('✓ phien:ben --phachoi: 5 phép (1 đối chứng âm + 4 bản phá, mỗi bản đỏ đúng chốt của nó)');
  process.exit(0);
}

const loi = soi(nguon);
for (const c of loi) console.error(`  ✗ ${c}`);
if (loi.length > 0) {
  console.error(`✗ check:phien:ben — ${loi.length} lỗi`);
  process.exit(1);
}
console.log('✓ phien:ben: 4 phép (create+write_all · sync_all trước rename · fsync thư mục sau rename · 0 rename ngoài cửa)');
