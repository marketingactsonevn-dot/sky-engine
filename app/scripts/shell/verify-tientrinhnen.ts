/**
 * SỔ TIẾN TRÌNH NỀN (WM-02 · HM-AI-02 + HM-KT-26) — hợp đồng thời gian, mã lô và nhiều ô,
 * chạy dưới Node.
 *
 * Ba câu của brief §6.2 được ghim ở đây bằng máy, không bằng lời:
 *   · chip tự ẩn sau ĐÚNG hạn tính từ trạng thái terminal (5 s thật; test truyền 60 ms);
 *   · «timer batch cũ không được ẩn chip của batch mới» — lô mới thay chỗ, hẹn giờ cũ chết;
 *   · «Job ID/batch ID phải chặn callback cũ» — `ketThuc`/`capNhat` của id cũ là no-op.
 * Cộng cờ ẩn: panel mở thì người nghe thấy `null`, nhưng lô KHÔNG mất — mở ra lại thấy nguyên.
 *
 * SỔ NHIỀU Ô (§5–§11): hai loại việc không giẫm nhau; mã lô chặn callback cũ theo
 * TỪNG ô (không theo một mốc «lô mới nhất» chung); cờ ẩn theo loại; nhịp phát (không đổi thì
 * không phát, phần trăm ≤ 1 lần/nhịp mỗi ô, cửa sổ bị che thì chỉ ghi nợ); người ghi kiểu gương.
 * Các phép §5–§8 CHỈ dùng API cũ (thêm tham số `loai`), để chính gate này chạy được trên bản một
 * ô và ĐỎ ở đó — đối chứng dương đo 24/09: trên bản một ô 22/34 xanh, 12 ĐỎ (việc sau đè ô của việc
 * trước, cờ ẩn một loại giấu luôn loại kia, `xoaNgay()` xoá cả ô tải model; phần còn lại là hàm vắng).
 *
 * Mỗi nhóm bọc `try`: một hàm vắng mặt (bản cũ) là một phép ĐỎ có tên, không phải cả gate chết.
 *
 *     npx tsx scripts/shell/verify-tientrinhnen.ts
 */
import {
  _hienLaiChoPhepThu,
  _resetChoPhepThu,
  batDau,
  capNhat,
  danhSachNen,
  datAn,
  ketThuc,
  locTheoWorkspace,
  onDanhSachNen,
  onTienTrinhNen,
  taoNguoiGhiNen,
  tienTrinhNen,
  xoaNgay,
  type LoaiViecNen,
} from '../../src/lib/tienTrinhNen';

let dem = 0;
const hong: string[] = [];
function check(ten: string, ok: boolean, chiTiet = ''): void {
  dem += 1;
  console.log(`  [${ok ? 'xanh' : 'ĐỎ '}] ${ten}${chiTiet ? ' — ' + chiTiet : ''}`);
  if (!ok) hong.push(ten);
}
const cho = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
async function nhom(ten: string, fn: () => Promise<void> | void): Promise<void> {
  console.log(`=== ${ten} ===`);
  try {
    await fn();
  } catch (e) {
    check(`${ten}: chạy hết nhóm không ném`, false, String((e as Error)?.message ?? e));
  }
}
/* `loai` mới đi qua đúng tham số của API cũ — ép kiểu tại chỗ để bản một ô (không có union) nạp được. */
const L = (l: LoaiViecNen) => l;

async function main(): Promise<number> {
  await nhom('1. Vòng đời một lô: bắt đầu → cập nhật → xong → tự ẩn sau hạn', async () => {
    _resetChoPhepThu();
    const thay: (string | null)[] = [];
    onTienTrinhNen((tt) => thay.push(tt ? `${tt.pha}:${tt.nhan}` : null));
    const id1 = batDau({ loai: 'watermark', nhan: 'Xóa watermark · 0/2', phanTram: 0 });
    capNhat(id1, { nhan: 'Xóa watermark · 1/2', phanTram: 50 });
    check('đang chạy: người nghe thấy nhãn mới nhất', tienTrinhNen()?.nhan === 'Xóa watermark · 1/2');
    ketThuc(id1, { nhan: 'Đã xóa watermark', ketCuc: 'ok' }, 60);
    check('terminal: pha xong, phần trăm 100', tienTrinhNen()?.pha === 'xong' && tienTrinhNen()?.phanTram === 100);
    await cho(30);
    check('30 ms sau terminal vẫn CÒN (chưa tới hạn)', tienTrinhNen() !== null);
    await cho(60);
    check('quá hạn ⇒ tự ẩn', tienTrinhNen() === null);
    check('người nghe nhận đủ chuỗi: chạy → chạy → xong → null', JSON.stringify(thay) === JSON.stringify([
      'chay:Xóa watermark · 0/2', 'chay:Xóa watermark · 1/2', 'xong:Đã xóa watermark', null,
    ]), JSON.stringify(thay));
  });

  await nhom('2. Mã lô: callback của lô CŨ không đụng được lô MỚI', async () => {
    _resetChoPhepThu();
    const idA = batDau({ loai: 'watermark', nhan: 'A', phanTram: null });
    ketThuc(idA, { nhan: 'A xong', ketCuc: 'ok' }, 40); // hẹn giờ ẩn A sau 40 ms
    const idB = batDau({ loai: 'watermark', nhan: 'B', phanTram: null }); // lô mới thay chỗ NGAY
    check('lô mới thay lô cũ ngay cả khi cũ đang chờ ẩn', tienTrinhNen()?.nhan === 'B' && idB > idA);
    await cho(70); // qua hạn của A
    check('hẹn giờ của A KHÔNG ẩn mất B', tienTrinhNen()?.nhan === 'B');
    capNhat(idA, { nhan: 'A muộn' });
    check('capNhat của id cũ là no-op', tienTrinhNen()?.nhan === 'B');
    ketThuc(idA, { nhan: 'A muộn xong', ketCuc: 'ok' }, 10);
    check('ketThuc của id cũ là no-op', tienTrinhNen()?.nhan === 'B' && tienTrinhNen()?.pha === 'chay');
    ketThuc(idB, { nhan: 'B xong', ketCuc: 'loi' }, 20);
    await cho(40);
    check('B tự ẩn theo hẹn giờ của CHÍNH nó', tienTrinhNen() === null);
  });

  await nhom('3. Cờ ẩn: panel mở ⇒ chip null, lô vẫn còn', () => {
    _resetChoPhepThu();
    const thay3: (string | null)[] = [];
    onTienTrinhNen((tt) => thay3.push(tt ? tt.nhan : null));
    const idC = batDau({ loai: 'watermark', nhan: 'C', phanTram: 10 });
    datAn(true);
    check('ẩn ⇒ người đọc thấy null', tienTrinhNen() === null);
    capNhat(idC, { nhan: 'C 2/3', phanTram: 66 });
    datAn(false);
    check('hiện lại ⇒ thấy nhãn ĐÃ cập nhật trong lúc ẩn', tienTrinhNen()?.nhan === 'C 2/3' && tienTrinhNen()?.phanTram === 66);
    check('datAn cùng giá trị không phát thừa', (() => { const n = thay3.length; datAn(false); return thay3.length === n; })());
    xoaNgay();
    check('xoaNgay ⇒ null ngay, không chờ', tienTrinhNen() === null);
  });

  await nhom('4. Đối chứng âm: ketThuc trên sổ trống là no-op, không ném', () => {
    _resetChoPhepThu();
    let nem = false;
    try { ketThuc(999, { nhan: 'ma', ketCuc: 'ok' }, 5); capNhat(999, { nhan: 'ma' }); } catch { nem = true; }
    check('không ném, sổ vẫn trống', !nem && tienTrinhNen() === null);
  });

  await nhom('5. Hai LOẠI việc cùng chạy: việc sau không đè chip việc trước', () => {
    _resetChoPhepThu();
    batDau({ loai: 'watermark', nhan: 'W', phanTram: 10 });
    batDau({ loai: L('minimax'), nhan: 'M', phanTram: 3 });
    check('watermark vẫn là W sau khi MiniMax mở lô', tienTrinhNen('watermark')?.nhan === 'W',
      `thấy ${tienTrinhNen('watermark')?.nhan ?? 'null'}`);
    check('MiniMax đọc ra M', tienTrinhNen(L('minimax'))?.nhan === 'M');
    const ds = danhSachNen();
    check('danh sách có ĐÚNG hai mục, theo thứ tự loại', ds.length === 2 && ds[0].nhan === 'W' && ds[1].nhan === 'M',
      JSON.stringify(ds.map((x) => x.nhan)));
  });

  await nhom('6. Mã lô chặn callback cũ THEO TỪNG Ô — lô của loại khác không làm lô này thành «cũ»', async () => {
    _resetChoPhepThu();
    const idW = batDau({ loai: 'watermark', nhan: 'W 0/4', phanTram: 0 });
    const idM = batDau({ loai: L('minimax'), nhan: 'M', phanTram: null });
    capNhat(idW, { nhan: 'W 2/4', phanTram: 50 });
    check('capNhat của W SAU khi M mở lô vẫn tới W', tienTrinhNen('watermark')?.nhan === 'W 2/4',
      `thấy ${tienTrinhNen('watermark')?.nhan ?? 'null'}`);
    check('…và không rơi nhầm vào M', tienTrinhNen(L('minimax'))?.nhan === 'M');
    ketThuc(idW, { nhan: 'W xong', ketCuc: 'ok' }, 30);
    check('ketThuc của W không đụng M', tienTrinhNen(L('minimax'))?.pha === 'chay');
    await cho(60);
    check('hẹn giờ ẩn của W KHÔNG ẩn M', tienTrinhNen(L('minimax'))?.nhan === 'M');
    check('W đã tự ẩn đúng hạn của nó', tienTrinhNen('watermark') === null);
    // Lô W MỚI mở; hẹn giờ/callback của lô W CŨ (idW) không được đụng nó.
    const idW2 = batDau({ loai: 'watermark', nhan: 'W2', phanTram: null });
    capNhat(idW, { nhan: 'W cũ muộn' });
    check('capNhat của lô W cũ không đụng lô W mới', tienTrinhNen('watermark')?.nhan === 'W2' && idW2 > idM);
    ketThuc(idM, { nhan: 'M xong', ketCuc: 'loi' }, 20);
    check('M terminal bằng id của chính nó', tienTrinhNen(L('minimax'))?.pha === 'xong');
  });

  await nhom('7. Cờ ẩn THEO LOẠI: panel của loại này mở không giấu loại khác', () => {
    _resetChoPhepThu();
    batDau({ loai: 'watermark', nhan: 'W', phanTram: null });
    batDau({ loai: L('sdcpp'), nhan: 'S', phanTram: null });
    datAn(true, L('sdcpp'));
    check('ẩn sdcpp ⇒ sdcpp đọc null', tienTrinhNen(L('sdcpp')) === null);
    check('…watermark VẪN hiện', tienTrinhNen('watermark')?.nhan === 'W', `thấy ${tienTrinhNen('watermark')?.nhan ?? 'null'}`);
    check('danh sách chỉ còn W', danhSachNen().map((x) => x.nhan).join() === 'W');
    datAn(false, L('sdcpp'));
    check('hiện lại sdcpp', tienTrinhNen(L('sdcpp'))?.nhan === 'S');
  });

  await nhom('8. xoaNgay() không id (chữ ký cũ) chỉ dọn ô watermark — không xoá việc của người khác', () => {
    _resetChoPhepThu();
    batDau({ loai: 'watermark', nhan: 'W', phanTram: null });
    batDau({ loai: L('model'), nhan: 'Tải', phanTram: 5 });
    xoaNgay();
    check('watermark đã dọn', tienTrinhNen('watermark') === null);
    check('ô tải model còn nguyên', tienTrinhNen(L('model'))?.nhan === 'Tải', `thấy ${tienTrinhNen(L('model'))?.nhan ?? 'null'}`);
  });

  await nhom('9. Cùng loại, KHÁC khoá (MiniMax sinh + phóng to) là hai ô', () => {
    _resetChoPhepThu();
    batDau({ loai: 'minimax', khoa: 'minimax-sinh', nhan: 'Sinh', phanTram: 40 });
    batDau({ loai: 'minimax', khoa: 'minimax-phong', nhan: 'Phóng', phanTram: 10 });
    check('hai mục cùng hiện', danhSachNen().length === 2);
    check('thứ tự trong cùng loại = lô cũ trước', danhSachNen().map((x) => x.nhan).join() === 'Sinh,Phóng');
  });

  await nhom('10. Nhịp phát: không đổi thì không phát; phần trăm ≤ 1 lần/nhịp mỗi ô; chữ phát ngay', async () => {
    _resetChoPhepThu({ nhipMs: 100 });
    let phat = 0;
    onDanhSachNen(() => { phat += 1; });
    const id = batDau({ loai: 'minimax', nhan: 'M', phanTram: 0 });
    phat = 0;
    for (let i = 0; i < 50; i += 1) capNhat(id, { phanTram: 0.2 }); // làm tròn = 0 = không đổi
    check('50 lần ghi cùng giá trị (sau làm tròn) ⇒ 0 lần phát', phat === 0, `phát ${phat}`);
    await cho(120); // qua một nhịp kể từ batDau
    for (let i = 1; i <= 60; i += 1) capNhat(id, { phanTram: i });
    const ngay = phat;
    await cho(160);
    check('60 phần trăm liên tiếp trong một nhịp ⇒ ≤ 2 lần phát (một ngay + một bù)', ngay <= 1 && phat <= 2, `ngay ${ngay}, tổng ${phat}`);
    check('lần phát bù mang số CUỐI (60), không kẹt ở số giữa', danhSachNen()[0]?.phanTram === 60);
    const truoc = phat;
    capNhat(id, { nhan: 'M · bước 2' });
    check('đổi chữ ⇒ phát NGAY', phat === truoc + 1);
    // Đối chứng dương: nhịp 0 thì 60 giá trị khác nhau là 60 lần phát — bộ đếm phát là bộ đếm thật.
    _resetChoPhepThu({ nhipMs: 0 });
    let phat0 = 0;
    onDanhSachNen(() => { phat0 += 1; });
    const id0 = batDau({ loai: 'minimax', nhan: 'M', phanTram: 0 });
    phat0 = 0;
    for (let i = 1; i <= 60; i += 1) capNhat(id0, { phanTram: i });
    check('đối chứng dương: bỏ nhịp ⇒ 60 lần phát', phat0 === 60, `phát ${phat0}`);
  });

  await nhom('11. Cửa sổ bị che (§A-13): phần trăm chỉ ghi nợ, hiện lại thì trả MỘT lần', async () => {
    let che = true;
    _resetChoPhepThu({ nhipMs: 0, biChe: () => che });
    let phat = 0;
    onDanhSachNen(() => { phat += 1; });
    const id = batDau({ loai: 'phude', nhan: 'Nghe', phanTram: 0 });
    phat = 0;
    for (let i = 1; i <= 40; i += 1) capNhat(id, { phanTram: i });
    await cho(20);
    check('che cửa sổ: 40 phần trăm mới ⇒ 0 lần phát', phat === 0, `phát ${phat}`);
    check('…nhưng sổ ĐÃ ghi số mới (người đọc đồng bộ thấy 40)', tienTrinhNen('phude')?.phanTram === 40);
    che = false;
    _hienLaiChoPhepThu();
    check('hiện lại ⇒ trả nợ đúng MỘT lần', phat === 1, `phát ${phat}`);
    _hienLaiChoPhepThu();
    check('hiện lại lần nữa (không nợ) ⇒ không phát thêm', phat === 1);
  });

  await nhom('12. Người ghi kiểu gương + lọc theo workspace', async () => {
    _resetChoPhepThu();
    let phat = 0;
    onDanhSachNen(() => { phat += 1; });
    const g = taoNguoiGhiNen('minimax', 'minimax-sinh');
    g.chay({ nhan: 'Đang tạo video', phanTram: 5, workspace: 'minimax', anTrongWorkspace: true });
    g.chay({ nhan: 'Đang tạo video', phanTram: 5, workspace: 'minimax', anTrongWorkspace: true });
    g.chay({ nhan: 'Đang tạo video', phanTram: 5, workspace: 'minimax', anTrongWorkspace: true });
    check('ba lần chay cùng khung ⇒ một lô, một lần phát', phat === 1 && danhSachNen().length === 1, `phát ${phat}`);
    check('đang theo', g.dangTheo());
    check('đứng ở MiniMax ⇒ lọc mất (panel đã hiện ở đó)', locTheoWorkspace(danhSachNen(), 'minimax').length === 0);
    check('đứng ở Retouch ⇒ còn', locTheoWorkspace(danhSachNen(), 'retouch').length === 1);
    check('không lọc gì ⇒ trả lại CHÍNH mảng (giữ tham chiếu)', locTheoWorkspace(danhSachNen(), 'cut') === danhSachNen());
    g.xong({ nhan: 'Video đã xong', ketCuc: 'ok' }, 30);
    check('xong ⇒ pha xong, thôi theo', danhSachNen()[0]?.pha === 'xong' && !g.dangTheo());
    g.xong({ nhan: 'lần hai', ketCuc: 'loi' });
    check('xong lần hai là no-op', danhSachNen()[0]?.nhan === 'Video đã xong');
    g.chay({ nhan: 'Lượt mới', phanTram: 0, workspace: 'minimax' });
    check('chay sau xong ⇒ lô MỚI thay ô (hẹn ẩn cũ chết)', danhSachNen()[0]?.pha === 'chay' && danhSachNen()[0]?.nhan === 'Lượt mới');
    await cho(50);
    check('hẹn ẩn của lô trước không xoá lô mới', danhSachNen().length === 1);
    g.bo();
    check('bo ⇒ chip biến ngay', danhSachNen().length === 0 && !g.dangTheo());
  });

  console.log(`\n${dem - hong.length}/${dem} phép xanh${hong.length ? ' — ĐỎ: ' + hong.join(' · ') : ''}`);
  return hong.length ? 1 : 0;
}

main().then((c) => process.exit(c));
