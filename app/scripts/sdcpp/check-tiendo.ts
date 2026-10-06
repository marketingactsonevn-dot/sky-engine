/**
 * GATE `check:sdcpp:tiendo` — bộ đọc tiến độ của `sd-cli`.
 *
 * VÌ SAO GATE NÀY PHẢI TỒN TẠI: cả hai bẫy nó canh đều **không làm mã chạy sai**. Mã vẫn sinh ra
 * đúng tấm ảnh; chỉ có GIAO DIỆN NÓI DỐI. Đó là loại lỗi bộ kiểm thường không bắt được, và là lý
 * do bộ đọc được tách thành hàm thuần thay vì nằm lẫn trong vòng bơm.
 *
 * THE NEGATIVE CONTROL MUST PROVE IT GOES RED: changing `split(/[\r\n]/)` in `tiendo.ts` to `split('\n')`
 * makes the check «20 steps must update ≥ 15 times» go RED at once (it would update only once).
 */
import { BoDocTienDo, TRAN_KHI_CHUA_XONG } from '../../src/lib/sdcpp/tiendo';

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

/**
 * Giả lập ĐÚNG cách engine in: `printf("\r%s %i/%i - %s\033[K%s", …)` với `lf` rỗng ở mọi bước
 * trừ bước cuối (`src/core/util.cpp:526-533`). Không có `\n` nào ở giữa — đó là cả vấn đề.
 */
const nhipEngine = (buoc: number, tong: number, tocDo: string) =>
  `\r|${'='.repeat(buoc)}>${' '.repeat(Math.max(0, tong - buoc))}| ${buoc}/${tong} - ${tocDo}[K${buoc === tong ? '\n' : ''}`;

console.log('─── Bẫy 1 · tách bằng \\r, không phải \\n');
{
  const doc = new BoDocTienDo();
  // Cả 20 nhịp về trong MỘT khối byte — đúng ca xấu nhất: đọc theo dòng sẽ thấy đúng một dòng.
  const khoi = Array.from({ length: 20 }, (_, i) => nhipEngine(i + 1, 20, '1.23s/it')).join('');
  const ra = doc.nap(khoi);
  check(
    '20 bước trong một khối byte ⇒ sinh ≥ 15 nhịp cập nhật (không phải 1)',
    ra.length >= 15,
    `chỉ sinh ${ra.length} nhịp — bộ đọc đang tách theo dòng, thanh sẽ đứng im rồi nhảy phắt`,
  );
  check('sinh đúng 20 nhịp, không sót không thừa', ra.length === 20, `sinh ${ra.length}`);
}
{
  // Khối byte về CẮT NGANG giữa một nhịp — chuyện thường của stdout. Không được nuốt mất nhịp.
  const doc = new BoDocTienDo();
  const day = nhipEngine(1, 20, '1.20s/it') + nhipEngine(2, 20, '1.10s/it');
  const cat = Math.floor(day.length * 0.7);
  const a = doc.nap(day.slice(0, cat));
  const b = doc.nap(day.slice(cat));
  check('khối byte cắt ngang giữa nhịp ⇒ vẫn đủ 2 nhịp', a.length + b.length === 2, `${a.length}+${b.length}`);
}

console.log('\n─── Bẫy 1-bis · nhận CẢ HAI đơn vị (engine tự đổi ở util.cpp:544-549)');
{
  const doc = new BoDocTienDo();
  const r1 = doc.nap(nhipEngine(1, 20, '1.23s/it'));
  const r2 = doc.nap(nhipEngine(2, 20, '3.40it/s'));
  check('đọc được s/it', r1[0]?.pha === 'dang-chay' && (r1[0] as { donVi: string }).donVi === 's/it');
  check('đọc được it/s', r2[0]?.pha === 'dang-chay' && (r2[0] as { donVi: string }).donVi === 'it/s');
  check('lấy đúng con số tốc độ', (r2[0] as { tocDo: number }).tocDo === 3.4, String((r2[0] as { tocDo: number }).tocDo));
}

console.log('\n─── Bẫy 2 · «đang nạp model» là TRẠNG THÁI RIÊNG, không phải 0 %');
{
  const doc = new BoDocTienDo();
  check(
    'trước nhịp đầu tiên, trạng thái là nap-model (thanh bất định)',
    doc.hienTai().pha === 'nap-model',
    `đang là ${doc.hienTai().pha} — Đại ca sẽ thấy màn hình chết suốt lúc nạp 7 GB`,
  );
  // Bước 0 engine KHÔNG in gì (`if (step == 0) return;`) — nếu có ai in, cũng không được coi là chạy.
  doc.nap('load model from /Users/Shared/AI_LIBRARY/SKY_Engine/SDCPP/flux-2-klein-4b-Q8_0.gguf\n');
  check('dòng log không phải tiến độ KHÔNG làm đổi pha', doc.hienTai().pha === 'nap-model');
}

console.log('\n─── Luật §N-ter-3 · thanh ĐƠN ĐIỆU và không chạm 100 % trước sự kiện xong thật');
{
  const doc = new BoDocTienDo();
  doc.nap(nhipEngine(7, 20, '1.00s/it'));
  const lui = doc.nap(nhipEngine(3, 20, '1.00s/it'));
  check('nhịp lùi (bước 3 sau bước 7) bị bỏ qua — thanh không tụt', lui.length === 0, `sinh ${lui.length} nhịp`);
  const cuoi = doc.nap(nhipEngine(20, 20, '1.00s/it'));
  const pt = (cuoi[0] as { phanTram: number }).phanTram;
  check(
    `bước 20/20 vẫn bị chặn ở ${TRAN_KHI_CHUA_XONG} %, chưa được 100 %`,
    pt === TRAN_KHI_CHUA_XONG,
    `đang là ${pt} % — engine in 20/20 xong vẫn còn giải mã VAE và ghi file`,
  );
  const xong = doc.xong();
  check('chỉ SỰ KIỆN XONG THẬT mới mở khoá 100 %', xong.pha === 'xong' && xong.phanTram === 100);
  check('sau khi xong, nhịp lạc về không làm đổi trạng thái', doc.nap(nhipEngine(5, 20, '1s/it')).length === 0);
}

console.log('\n─── Ca hỏng của đầu vào (mẫu số 0 ⇒ chia cho 0 ⇒ thanh nhảy loạn)');
{
  const doc = new BoDocTienDo();
  check('nhịp `3/0` bị bỏ, không sinh NaN/Infinity', doc.nap('\r| 3/0 - 1.0s/it').length === 0);
}

console.log('');
if (truot > 0) {
  console.log(`✗ BỘ ĐỌC TIẾN ĐỘ NÓI DỐI: ${truot} phép thử trượt (${dat} đạt).`);
  console.log('  Xem app/src/lib/sdcpp/tiendo.ts — hai cái bẫy và bằng chứng dòng upstream ghi ở đầu file.');
  process.exit(1);
}
console.log(`✓ Bộ đọc tiến độ đúng — ${dat} phép thử: tách \\r · hai đơn vị · trạng thái nạp model riêng · đơn điệu · không 100 % sớm.`);
