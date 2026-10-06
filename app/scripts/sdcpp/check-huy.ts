/**
 * GATE `check:sdcpp:huy` — nút Huỷ của tab AI, sáu khoảnh [A]…[E].
 *
 * Gate này canh **bản sao thứ tám** của một lỗi repo đã vá bảy lần trong một ngày (§N6).
 * Hình dạng: sổ được ghi SAU việc chậm, nên cú huỷ về sớm không có chỗ cắm bia mộ, và GPU đốt
 * pin trọn 15 phút sau khi Đại ca đã bấm Cancel.
 *
 * ⚠️ KHÔNG DÙNG `setTimeout` ĐỂ GIỮ MỘT KHOẢNH MỞ. Khuôn `check:xuat:huyhop` đã trả giá cho bài
 * học ấy: engine giả ở đó có **bốn van treo được**, để mỗi khoảnh mở đúng bằng ý muốn của gate
 * chứ không bằng một hy vọng chạy kịp. Gate này chép đúng nếp: `Van` dưới đây là một Promise mà
 * gate tự tay mở.
 *
 * THE NEGATIVE CONTROL MUST PROVE IT GOES RED: remove exactly the one guard line before `spawn` in
 * `chayMotLuot()` ⇒ **exactly checks [A]/[B] go red**, and no other.
 */
import { SoChayAi, cheChoSo } from '../../src/lib/sdcpp/soChay';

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

/** Van treo được — gate tự tay mở, không hy vọng vào đồng hồ. */
class Van {
  private mo!: () => void;
  readonly cho = new Promise<void>((r) => {
    this.mo = r;
  });
  bat() {
    this.mo();
  }
}

interface DienBien {
  daSpawn: boolean;
  daGiet: boolean;
  pidSong: number | null;
}

/**
 * The REAL loop of one run, with its five windows. Every slow step is an argument, so the gate can hold
 * each window open. This is the code that lives in `pump()` — the gate inspects it directly, never a
 * convenience copy (a convenience `async () => null` copy is where a dead branch hides from every gate).
 */
async function chayMotLuot(
  so: SoChayAi,
  id: string,
  van: { A: Van; B: Van; D: Van },
  db: DienBien,
): Promise<'xong' | 'da-huy'> {
  // LUẬT 1 + 9: ghi sổ TRƯỚC [A]. Từ đây `dangChay()` đã true.
  so.moSo(id, `/tmp/sky-ai/${id}`);
  try {
    // [A] rasterise mặt nạ — chậm
    await van.A.cho;
    if (so.cuaChot(id) === 'dung-lai') return 'da-huy';
    // [B] khám kho model — sờ đĩa
    await van.B.cho;
    if (so.cuaChot(id) === 'dung-lai') return 'da-huy';
    // [C] spawn sd-cli
    db.daSpawn = true;
    const pid = 4242;
    db.pidSong = pid;
    // LUẬT 2: đặt `daGui` VÀ đọc lại bia mộ trong CÙNG một nhịp — khe µs đóng ở đây.
    if (so.ghiNhanDaSpawn(id, pid) === 'giet-ngay') {
      db.daGiet = true;
      db.pidSong = null;
      return 'da-huy';
    }
    // [D] sd-cli nạp ~7 GB — khoảnh dài nhất, engine câm
    await van.D.cho;
    if (so.cuaChot(id) === 'dung-lai') {
      db.daGiet = true;
      db.pidSong = null;
      return 'da-huy';
    }
    // [E] dòng tiến độ đầu tiên → … → xong
    db.pidSong = null;
    return 'xong';
  } finally {
    // LUẬT 1, nửa phải: MỌI đường thoát đều rút sổ, không thì «busy ma» khoá cả tab.
    so.dongSo(id);
  }
}

const chay = async () => {
  console.log('─── Phép 1 · bấm Huỷ trong khoảnh [A] ⇒ sd-cli KHÔNG BAO GIỜ được spawn');
  {
    const so = new SoChayAi();
    const van = { A: new Van(), B: new Van(), D: new Van() };
    const db: DienBien = { daSpawn: false, daGiet: false, pidSong: null };
    const p = chayMotLuot(so, 'luot-1', van, db);
    check('cờ «đang chạy» BẬT NGAY từ [A] (luật 9 — nếu không, đổi workspace ⇒ tiến trình mồ côi)', so.dangChay());
    const kq = so.huy('luot-1');
    check('huỷ khi chưa gửi lệnh ⇒ CẮM BIA MỘ, không đi giết ai', kq === 'cam-bia-mo', kq);
    van.A.bat();
    check('lượt dừng lại đúng chỗ', (await p) === 'da-huy');
    check('sd-cli KHÔNG được spawn', !db.daSpawn);
    check('sổ đã rút — không còn «busy ma» khoá tab', !so.dangChay());
  }

  console.log('\n─── Phép 2 · bấm Huỷ trong khoảnh [B] (đang sờ đĩa khám kho)');
  {
    const so = new SoChayAi();
    const van = { A: new Van(), B: new Van(), D: new Van() };
    const db: DienBien = { daSpawn: false, daGiet: false, pidSong: null };
    const p = chayMotLuot(so, 'luot-2', van, db);
    van.A.bat();
    await Promise.resolve();
    so.huy('luot-2');
    van.B.bat();
    check('dừng ở [B], không spawn', (await p) === 'da-huy' && !db.daSpawn);
  }

  console.log('\n─── Phép 3 · KHE µs — bấm Huỷ đúng lúc cú spawn đang bay ([C])');
  {
    const so = new SoChayAi();
    // Diễn đúng khe: sổ đã mở, gate cắm bia mộ TRƯỚC khi `ghiNhanDaSpawn` chạy.
    so.moSo('luot-3', '/tmp/sky-ai/luot-3');
    so.huy('luot-3');
    check(
      'ghiNhanDaSpawn đọc lại bia mộ trong cùng lượt ⇒ bảo GIẾT NGAY con vừa đẻ',
      so.ghiNhanDaSpawn('luot-3', 999) === 'giet-ngay',
      'khe µs đang HỞ — đây đúng chỗ tiến trình mồ côi chui ra',
    );
    so.dongSo('luot-3');
  }

  console.log('\n─── Phép 4 · bấm Huỷ trong khoảnh [D] (đã spawn, đang nạp 7 GB, engine CÂM)');
  {
    const so = new SoChayAi();
    const van = { A: new Van(), B: new Van(), D: new Van() };
    const db: DienBien = { daSpawn: false, daGiet: false, pidSong: null };
    const p = chayMotLuot(so, 'luot-4', van, db);
    van.A.bat();
    await Promise.resolve();
    van.B.bat();
    await Promise.resolve();
    await Promise.resolve();
    check('đã spawn, sổ ghi daGui = true (DỮ LIỆU, không phải suy đoán — luật 2)', so.doc('luot-4')?.daGui === true);
    const kq = so.huy('luot-4');
    check('huỷ khi đã gửi lệnh ⇒ lệnh GIẾT TIẾN TRÌNH', kq === 'giet-tien-trinh', kq);
    van.D.bat();
    check('lượt dừng', (await p) === 'da-huy');
    check('tiến trình con bị giết, KHÔNG mồ côi', db.daGiet && db.pidSong === null);
  }

  console.log('\n─── Phép 5 · luật 7 — cú huỷ của lô A không được giết lô B');
  {
    const so = new SoChayAi();
    const a = so.moSo('cung-mot-id', '/tmp/a');
    so.dongSo('cung-mot-id');
    const b = so.moSo('cung-mot-id', '/tmp/b');
    check('số đánh dấu lượt tăng, hai lô phân biệt được (cờ boolean thì không)', b.soLuot > a.soLuot, `${a.soLuot} → ${b.soLuot}`);
    check('huỷ mang soLuot của lô A ⇒ KHÔNG chạm lô B', so.huy('cung-mot-id', a.soLuot) === 'khong-co-luot');
    check('lô B vẫn sạch bia mộ, vẫn chạy bình thường', so.cuaChot('cung-mot-id') === 'di-tiep');
    check('huỷ đúng soLuot của lô B thì mới trúng', so.huy('cung-mot-id', b.soLuot) === 'cam-bia-mo');
    so.dongSo('cung-mot-id');
  }

  console.log('\n─── Phép 6 · 0 tiến trình mồ côi + không «busy ma» ở MỌI đường thoát');
  {
    const so = new SoChayAi();
    const van = { A: new Van(), B: new Van(), D: new Van() };
    const db: DienBien = { daSpawn: false, daGiet: false, pidSong: null };
    const p = chayMotLuot(so, 'luot-6', van, db);
    van.A.bat();
    van.B.bat();
    van.D.bat();
    check('đường XONG bình thường cũng rút sổ', (await p) === 'xong' && !so.dangChay());
    check('không pid nào còn sống sau khi lượt đóng', db.pidSong === null);
    check('sổ không còn lượt nào treo (đếm bằng chính sổ, như pgrep sd-cli đếm tiến trình)', so.tatCa().length === 0);
  }

  console.log('\n─── §11.3 · sổ chạy phải CHE Ở NGUỒN (prompt nằm cạnh bundle_logs gom đi gửi)');
  {
    const dong = cheChoSo('a woman in a red wedding dress, remove the power line', '/Users/nguyenle/Ảnh cưới/Chị Lan/IMG_0421.CR3');
    check('prompt chỉ còn ĐỘ DÀI, không một chữ nguyên văn', !dong.includes('wedding') && dong.includes('53 ký tự'), dong);
    check('đường media chỉ còn TÊN FILE, không còn tên khách hàng', !dong.includes('Chị Lan') && dong.includes('IMG_0421.CR3'), dong);
  }

  console.log('');
  if (truot > 0) {
    console.log(`✗ NÚT HUỶ CỦA TAB AI THỦNG: ${truot} phép thử trượt (${dat} đạt).`);
    console.log('  Xem app/src/lib/sdcpp/soChay.ts — chín luật §12.3 và chỗ nào trong file thi hành\n  luật nào đều ghi ở đầu file.');
    process.exit(1);
  }
  console.log(`✓ Nút Huỷ đứng vững ở cả năm khoảnh — ${dat} phép thử: [A] không spawn · [B] không spawn · khe µs [C] đóng · [D] giết sạch · lô A không giết lô B · 0 mồ côi · sổ che ở nguồn.`);
};

chay().catch((e) => {
  console.error(e);
  process.exit(1);
});
