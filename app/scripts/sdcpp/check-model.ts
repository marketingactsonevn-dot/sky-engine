/**
 * GATE `check:sdcpp:model` — danh sách trắng trọng số của tab Sinh ảnh: GIẤY PHÉP + CHỖ ĐỂ.
 *
 * Ảnh cưới là ảnh khách trả tiền. Tài liệu của sd.cpp có sẵn câu lệnh mẫu cho `FLUX.1-Kontext-dev`
 * (giấy phép PHI THƯƠNG MẠI, bản v1.1 loại trừ cả doanh thu gián tiếp) — ai tiện tay chép mẫu ấy
 * vào danh sách là app dính. Gate soi CẢ HAI bảng: bảng bày trên màn hình (`lib/sdcpp/model.ts`)
 * và bảng Rust thật sự tải (`TRONG_SO` ở `src-tauri/src/sdcpp.rs`) — `check:sdcpp:day` ghim hai bảng
 * khớp nhau từng tên/byte/SHA/URL, gate này ghim luật giấy phép trên cả hai.
 *
 * PHÉP NGHỊCH: thêm tay một dòng `flux1-kontext-dev…` vào `TRONG_SO` (hoặc vào bảng TS) ⇒ gate ĐỎ.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DANH_SACH_TRANG, KHO_CHUNG } from '../../src/lib/sdcpp/model';

const APP = dirname(dirname(dirname(fileURLToPath(import.meta.url))));

let dat = 0;
let truot = 0;
const check = (nhan: string, ok: boolean, chiTiet = '') => {
  if (ok) {
    dat += 1;
    console.log(`  ✓ ${nhan}`);
  } else {
    truot += 1;
    console.log(`  ✗ ${nhan} — ${chiTiet}`);
  }
};

/** Họ trọng số PHI THƯƠNG MẠI đã biết tên — mỗi mẫu một lý do đọc được trong câu lỗi. */
const PHI_THUONG_MAI: ReadonlyArray<readonly [RegExp, string]> = [
  [/kontext/i, 'FLUX.1-Kontext-dev: giấy phép phi thương mại (v1.1 loại trừ cả doanh thu gián tiếp)'],
];

console.log('─── Bảng giao diện (`lib/sdcpp/model.ts`): CHỈ Apache-2.0');
check('danh sách trắng không rỗng', DANH_SACH_TRANG.length > 0);
check(
  'mọi mục đều khai giấy phép apache-2.0',
  DANH_SACH_TRANG.every((m) => m.giayPhep === 'apache-2.0'),
  DANH_SACH_TRANG.map((m) => `${m.ten}=${m.giayPhep}`).join(', '),
);
for (const [mau, lyDo] of PHI_THUONG_MAI) {
  const trung = DANH_SACH_TRANG.filter((m) => mau.test(m.ten) || mau.test(m.khoHF));
  check(`không mục nào thuộc họ phi thương mại ${mau}`, trung.length === 0, `${lyDo} — ${trung.map((m) => m.ten).join(', ')}`);
}

console.log('\n─── Bảng Rust thật sự tải (`sdcpp.rs` · TRONG_SO)');
{
  const rust = readFileSync(join(APP, 'src-tauri', 'src', 'sdcpp.rs'), 'utf8');
  const i = rust.indexOf('static TRONG_SO');
  const bang = i < 0 ? '' : rust.slice(i, rust.indexOf('];', i) + 2);
  check('tìm thấy bảng TRONG_SO', bang.length > 0, 'đổi tên bảng thì sửa gate cùng lượt');
  const tenRust = [...bang.matchAll(/ten:\s*"([^"]+)"/g)].map((m) => m[1]);
  const urlRust = [...bang.matchAll(/url:\s*"([^"]+)"/g)].map((m) => m[1]);
  check('bảng Rust có đúng số dòng của bảng giao diện', tenRust.length === DANH_SACH_TRANG.length,
    `Rust ${tenRust.length} · TS ${DANH_SACH_TRANG.length}`);
  for (const [mau, lyDo] of PHI_THUONG_MAI) {
    const trung = [...tenRust, ...urlRust].filter((s) => mau.test(s));
    check(`Rust không tải họ phi thương mại ${mau}`, trung.length === 0, `${lyDo} — ${trung.join(', ')}`);
  }
}

console.log('\n─── Trọng số sống NGOÀI .app (lệ MiniMax)');
check('kho mặc định nằm dưới /Users/Shared, không dưới Resources/', KHO_CHUNG.startsWith('/Users/Shared/'), KHO_CHUNG);
check('kho mặc định xếp cạnh MiniMax-H3 trong AI_LIBRARY/SKY_Engine', KHO_CHUNG.includes('/AI_LIBRARY/SKY_Engine/'), KHO_CHUNG);

console.log('');
if (truot > 0) {
  console.log(`✗ CỬA MODEL THỦNG: ${truot} phép thử trượt (${dat} đạt).`);
  console.log('  Xem app/src/lib/sdcpp/model.ts (lý do giấy phép ở đầu file) và TRONG_SO ở src-tauri/src/sdcpp.rs.');
  process.exit(1);
}
console.log(`✓ Cửa model đứng vững — ${dat} phép thử: chỉ Apache-2.0 ở cả bảng giao diện lẫn bảng Rust · không họ phi thương mại · weights ngoài .app.`);
