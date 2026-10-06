/**
 * GATE ALBUM IN (mục 9, phiên 3).
 *
 *   npx tsx scripts/retouch/check-album.ts
 *
 * =================================================================================================
 * BẢY THỨ ĐƯỢC CANH, VÀ CẢ BẢY ĐỀU HỎNG IM LẶNG NẾU KHÔNG CÓ MÁY CANH
 * =================================================================================================
 *
 * 1. `albumPx()` — QUY ĐỔI cm + tràn lề + DPI ra pixel. Con số này quyết định khổ tờ giấy in ra.
 *    Sai một phép làm tròn là quyển album về từ nhà in lệch kích thước, và đó là lỗi phát hiện
 *    được ở giai đoạn duy nhất không sửa được nữa. Số đối chiếu lấy từ hồ sơ rủi ro §3 (đo
 *    23/08), KHÔNG lấy từ chính hàm bị kiểm.
 *
 * 2. `chiaTrang()` — N ảnh vào P trang. Trả `null` khi không chia được thay vì tự sửa số trang;
 *    một hàm tự sửa hộ là một hộp thoại nói dối người dùng về thứ họ sắp nhận.
 *
 * 3. `xepAnhVaoO()` / `chonBoCuc()` — ẢNH DỌC VÀO Ô DỌC. Đây là hành vi đích Đại ca đặt, và nó
 *    là thứ dễ «gần đúng» nhất: một phép tham lam vẫn cho ra kết quả TRÔNG hợp lý ở phần lớn ca.
 *    Gate dựng đúng ca mà tham lam sai (hai ảnh dọc, một ô dọc gắt một ô gần vuông).
 *
 * 4. `offsetCanhMat()` — MẶT KHÔNG BỊ CẮT CỤT, và ảnh KHÔNG hở mép ô. Hai điều kiện chọi nhau
 *    (kéo mặt vào giữa thì ảnh có thể trôi khỏi ô), nên phải kiểm CẢ HAI trên cùng một bộ ca.
 *    Đo bằng `tiLeMatBiCat` trên ĐÚNG hình học `cellRect`+`tileImageRect` mà engine sẽ dán.
 *
 * 5. `payloadTrang()` — mục job của một trang phải mang ĐÚNG khổ trang và ĐÚNG số ô có ảnh, và
 *    trang rỗng phải trả `null` (không xuất ra một tờ giấy trắng).
 *
 * 6. `parseAlbumDoc()` — cửa đọc khoan dung: file cũ/sứt không được kéo cả quyển xuống, và khổ
 *    trang phải LẤY LẠI từ khổ giấy chứ không tin số trong file.
 *
 * 8. `cellPreviewSize()` — KHỔ PREVIEW CỦA Ô LÀM TRÒN LÊN BỘI 64 (§C-37). Làm tròn từng pixel
 *    thì kéo mép cửa sổ một giây là hàng chục khoá đệm cho cùng một tấm ảnh; làm tròn XUỐNG thì
 *    xin bản nhỏ hơn mức cần rồi phóng lên — mất nét. Quét cạnh ô 150→1100 px (khổ thô ×1,6 phủ
 *    trọn dải kẹp 320–1600) phải ra đúng 21 nấc, mọi nấc là bội 64, và không nấc nào nhỏ hơn khổ thô.
 *
 * 7. KHOÁ `translate(getLang(), …)` — LỖ CỦA GATE CHUNG. `check:i18n` quét bằng biểu thức
 *    `translate\(\s*[^,()]+,` và lớp đó KHÔNG khớp «getLang()» (có ngoặc), nên mọi câu lỗi/toast
 *    của album là vô hình với nó: thiếu bản dịch thì studio Việt Nam nhận một câu tiếng Anh mà
 *    không cổng nào đỏ. Mũi B tự bịt cho đúng bốn file của mình.
 *
 * Đối chứng âm: bộ này chạy 0 phép thử thì chính nó đã hỏng → đỏ.
 */
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  KHO_DUNG_SAN,
  O_TOI_DA_MOI_TRANG,
  albumMm,
  albumPx,
  anhTrongAlbum,
  chiaTrang,
  chonBoCuc,
  chuyenTrang,
  datAnhVaoO,
  datBoCucTrang,
  doiChoAnh,
  dongBoKhoTrang,
  dungAlbum,
  gopHopMat,
  khoPx,
  offsetCanhMat,
  parseAlbumDoc,
  soORong,
  soTrangGoiY,
  themTrang,
  tiLeMatBiCat,
  xepAnhVaoO,
  xoaTrang,
  type AnhVao,
  type HopMat,
} from '../../src/lib/album';
import { ALBUM_LAYOUTS, COLLAGE_LAYOUTS, albumLayoutById } from '../../src/lib/layoutCatalog';
import { cellPreviewSize, cellRect, emptyTile, type CollagePhotoSource } from '../../src/lib/collage';
import { kiemTruocKhiXuat, payloadTrang, tenThuMucAlbum, tenTrang } from '../../src/lib/albumExport';
import { mucTuAlbum } from '../../src/lib/albumPersist';

let so = 0;
let hong = 0;

function ok(dieu: boolean, ten: string, chiTiet = ''): void {
  so += 1;
  if (dieu) {
    console.log(`  ✓ ${ten}${chiTiet ? ` — ${chiTiet}` : ''}`);
  } else {
    hong += 1;
    console.log(`  ✗ ${ten}${chiTiet ? ` — ${chiTiet}` : ''}`);
  }
}

function nhom(ten: string): void {
  console.log(ten);
}

/* =================================================================================================
 * 1 · albumPx / albumMm
 * =============================================================================================== */

nhom('albumPx() — cm + tràn lề + 300 DPI ra pixel');
{
  /* SỐ ĐỐI CHIẾU chép tay từ hồ sơ rủi ro §3 (đo 23/08). Chép chứ không tính lại bằng chính công
     thức đang kiểm: một bên thứ ba gọi lại hàm bị kiểm thì không kiểm gì cả. */
  const bang: [string, { rongCm: number; caoCm: number }, boolean, number, number][] = [
    ['20×30 một trang', { rongCm: 20, caoCm: 30 }, false, 2433, 3614],
    ['20×30 trải hai trang', { rongCm: 20, caoCm: 30 }, true, 4795, 3614],
    ['30×30 một trang', { rongCm: 30, caoCm: 30 }, false, 3614, 3614],
    ['30×30 trải hai trang', { rongCm: 30, caoCm: 30 }, true, 7157, 3614],
    ['30×45 một trang', { rongCm: 30, caoCm: 45 }, false, 3614, 5386],
    ['30×45 trải hai trang', { rongCm: 30, caoCm: 45 }, true, 7157, 5386],
  ];
  for (const [ten, kho, trai, w, h] of bang) {
    const r = albumPx(kho, trai, 3);
    ok(r.w === w && r.h === h, `${ten} = ${w}×${h}`, `${r.w}×${r.h}`);
  }

  ok(
    albumPx({ rongCm: 20, caoCm: 30 }, false, 0).w === 2362,
    'tràn lề 0 ⇒ 20 cm = 2362 px (không cộng gì)',
    String(albumPx({ rongCm: 20, caoCm: 30 }, false, 0).w),
  );
  const to = albumPx({ rongCm: 500, caoCm: 500 }, true, 3);
  ok(to.w <= 16384 && to.h <= 16384, 'khổ khổng lồ bị KẸP dưới trần 16384 của engine', `${to.w}×${to.h}`);

  const mm = albumMm({ rongCm: 30, caoCm: 45 }, false, 3);
  ok(mm.w === 306 && mm.h === 456, '30×45 cm + tràn 3 mm = 306 × 456 mm', `${mm.w}×${mm.h}`);
  /* KHỚP HAI CHIỀU: px ÷ (mm/25.4) phải ra đúng 300 DPI — engine `build_pdf` từ chối khi lệch
     quá 1 DPI, nên hai công thức này phải cùng một sự thật. */
  for (const [, kho, trai] of bang) {
    const p = albumPx(kho, trai, 3);
    const m = albumMm(kho, trai, 3);
    const dx = p.w / (m.w / 25.4);
    const dy = p.h / (m.h / 25.4);
    ok(
      Math.abs(dx - 300) < 1 && Math.abs(dy - 300) < 1,
      `px ↔ mm khớp 300 DPI (${kho.rongCm}×${kho.caoCm}${trai ? ' trải' : ''})`,
      `${dx.toFixed(2)} / ${dy.toFixed(2)}`,
    );
  }
}

/* =================================================================================================
 * 2 · chiaTrang
 * =============================================================================================== */

nhom('chiaTrang() — N ảnh vào P trang, giữ thứ tự');
{
  const p = chiaTrang(12, 6);
  ok(!!p && p.length === 6 && p.every((n) => n === 2), '12 ảnh / 6 trang = 2 ô mỗi trang', String(p));
  const q = chiaTrang(13, 6);
  ok(
    !!q && q.reduce((a, b) => a + b, 0) === 13 && q[0] === 3 && q[5] === 2,
    '13 ảnh / 6 trang: phần dư rải vào trang ĐẦU',
    String(q),
  );
  ok(chiaTrang(12, 2) === null, '12 ảnh / 2 trang ⇒ null (quá 4 ô một trang)');
  ok(chiaTrang(2, 5) === null, '2 ảnh / 5 trang ⇒ null (có trang rỗng)');
  ok(chiaTrang(0, 1) === null, '0 ảnh ⇒ null');
  ok(chiaTrang(4, 1) !== null, '4 ảnh / 1 trang ⇒ được (đúng trần một trang)');
  ok(O_TOI_DA_MOI_TRANG === 4, 'trần ô một trang = số ô của mẫu lớn nhất', String(O_TOI_DA_MOI_TRANG));
  ok(soTrangGoiY(12) === 4 && soTrangGoiY(0) === 1, 'gợi ý ~3 ảnh/trang, sàn 1', String(soTrangGoiY(12)));
}

/* =================================================================================================
 * 3 · hướng ảnh ↔ hướng ô
 * =============================================================================================== */

nhom('xepAnhVaoO() / chonBoCuc() — ảnh dọc vào ô dọc');
{
  const W = 3614;
  const H = 5386; // 30×45 dọc
  const doc: AnhVao = { photoId: 'doc', w: 5464, h: 8192 };
  const ngang: AnhVao = { photoId: 'ngang', w: 8192, h: 5464 };

  const hai = albumLayoutById('alb-2h'); // hai ô xếp chồng ⇒ cả hai ô NGANG trên trang dọc
  ok(hai.cells.length === 2, 'alb-2h có 2 ô');

  const lech = albumLayoutById('alb-2-lech'); // ô lớn trái (2/3 × 1) + ô hẹp phải (1/3 × 1)
  const xep = xepAnhVaoO([ngang, doc], lech.cells, W, H);
  ok(
    xep[1] === 0 || xep[0] === 1,
    'ảnh DỌC rơi vào ô hẹp bên phải của alb-2-lech',
    `xep=${xep.join(',')}`,
  );

  /* CA MÀ THAM LAM SAI: hai ảnh dọc với hai độ dọc khác nhau, hai ô cũng dọc khác nhau. Xếp tối
     ưu phải ghép «dọc gắt ↔ ô gắt»; tham lam gán ảnh đầu vào ô khớp nhất rồi ép ảnh sau vào ô
     còn lại. Dựng một bố cục hai ô có tỉ lệ chênh rõ để phép thử không thể hoà. */
  const cells = [
    { x: 0, y: 0, w: 0.25, h: 1 }, // rất dọc
    { x: 0.25, y: 0, w: 0.75, h: 1 }, // gần vuông
  ];
  const gat: AnhVao = { photoId: 'gat', w: 1000, h: 4000 };
  const nhe: AnhVao = { photoId: 'nhe', w: 1000, h: 1200 };
  const x2 = xepAnhVaoO([nhe, gat], cells, 1000, 1000);
  ok(x2[0] === 1 && x2[1] === 0, 'ảnh dọc GẮT vào ô dọc gắt, ảnh gần vuông vào ô gần vuông', String(x2));

  const bc4 = chonBoCuc([doc, doc, doc, doc], W, H);
  ok(bc4.count === 4, 'bốn ảnh ⇒ mẫu 4 ô', bc4.id);
  const bc1 = chonBoCuc([doc], W, H);
  ok(bc1.count === 1, 'một ảnh ⇒ mẫu 1 ô', bc1.id);
  const bcDoc = chonBoCuc([doc, doc, doc, doc], W, H);
  ok(
    bcDoc.id === 'alb-4-cot' || bcDoc.id === 'alb-4',
    'bốn ảnh DỌC trên trang dọc ⇒ bốn cột hoặc lưới, không phải mẫu có ô ngang bẹt',
    bcDoc.id,
  );

  /* KHO ALBUM PHẢI TÁCH KHO COLLAGE — nối vào nhau là bảng chọn của collage mọc thêm 11 ô. */
  const idCollage = new Set(COLLAGE_LAYOUTS.map((l) => l.id));
  ok(
    ALBUM_LAYOUTS.every((l) => !idCollage.has(l.id)),
    'không id album nào đụng id collage',
  );
  ok(
    ALBUM_LAYOUTS.every((l) => l.id.startsWith('alb-')),
    'mọi id album mang tiền tố alb-',
  );
  ok(
    ALBUM_LAYOUTS.every((l) => l.count === l.cells.length),
    'count khai đúng bằng số ô thật',
  );
  ok(albumLayoutById('khong-co-mau-nay').id === ALBUM_LAYOUTS[0]!.id, 'id lạ rơi về mẫu đầu, không undefined');
  for (const l of ALBUM_LAYOUTS) {
    const trot = l.cells.some((c) => c.x < 0 || c.y < 0 || c.x + c.w > 1.0001 || c.y + c.h > 1.0001);
    ok(!trot, `mẫu ${l.id} không có ô tràn ra ngoài khung 0..1`);
  }
}

/* =================================================================================================
 * 4 · canh mặt
 * =============================================================================================== */

nhom('offsetCanhMat() — mặt trọn vẹn, ảnh không hở mép ô');
{
  const cell = { x: 0, y: 0, w: 0.5, h: 1 }; // ô DỌC hẹp
  const box = cellRect(cell, 3614, 5386, 0);
  const tile = { ...emptyTile(), photoId: 'p' };

  /* Ảnh NGANG 3:2 đặt vào ô dọc ⇒ cover cắt rất nhiều bề ngang. Mặt nằm lệch hẳn sang trái. */
  const mat: HopMat = { x0: 0.06, y0: 0.12, x1: 0.2, y1: 0.34 };
  const truoc = tiLeMatBiCat(tile, box, 8192, 5464, mat);
  const off = offsetCanhMat(tile, box, 8192, 5464, mat);
  const sau = tiLeMatBiCat({ ...tile, offset: off }, box, 8192, 5464, mat);
  ok(truoc > 0.3, 'chưa canh: mặt bị cắt mất phần lớn', `${(truoc * 100).toFixed(0)}%`);
  ok(sau === 0, 'canh xong: mặt TRỌN VẸN trong ô', `${(sau * 100).toFixed(1)}%`);

  /* Không được hở mép: ảnh cover phải còn phủ kín hộp ô sau khi dịch. */
  const bienX = Math.max(0, (8192 * (box.h / 5464) - box.w) / 2) / box.w;
  ok(Math.abs(off.x) <= bienX + 1e-9, 'offset X nằm trong biên phủ (không hở mép ô)', off.x.toFixed(4));

  /* Mặt ở GÓC DƯỚI PHẢI — chiều ngược lại, cùng phải trọn vẹn. */
  const mat2: HopMat = { x0: 0.8, y0: 0.66, x1: 0.95, y1: 0.9 };
  const off2 = offsetCanhMat(tile, box, 8192, 5464, mat2);
  ok(
    tiLeMatBiCat({ ...tile, offset: off2 }, box, 8192, 5464, mat2) === 0,
    'mặt ở góc dưới-phải cũng trọn vẹn sau khi canh',
  );

  /* HAI MẶT (cô dâu + chú rể) — gộp hộp rồi canh theo CỤM, không theo một cái đầu. */
  const cum = gopHopMat([
    { x0: 0.2, y0: 0.2, x1: 0.3, y1: 0.35 },
    { x0: 0.62, y0: 0.22, x1: 0.72, y1: 0.37 },
  ]);
  ok(!!cum && cum.x0 === 0.2 && cum.x1 === 0.72, 'gopHopMat bao trọn cả hai mặt', JSON.stringify(cum));
  /* Ô RỘNG: cụm lọt trọn ⇒ phải 0%. */
  const oRong = cellRect({ x: 0, y: 0, w: 1, h: 0.5 }, 3614, 5386, 0);
  const offRong = offsetCanhMat(tile, oRong, 8192, 5464, cum);
  ok(
    tiLeMatBiCat({ ...tile, offset: offRong }, oRong, 8192, 5464, cum) === 0,
    'cụm hai mặt lọt trọn vào ô rộng ⇒ mất 0%',
  );

  /* Ô DỌC HẸP: cụm RỘNG HƠN cả ô, nên mất một phần là điều KHÔNG TRÁNH ĐƯỢC về mặt hình học.
     Phép thử vì thế không đòi «mất ít», nó đòi «mất ĐÚNG MỨC TỐI THIỂU» — tức thuật toán đã dùng
     hết chỗ nó có. Mức tối thiểu tính độc lập ở đây: phần cụm nhìn thấy được nhiều nhất là
     min(1, bề rộng ô ÷ bề rộng cụm khi vẽ) × cùng thế theo chiều dọc. */
  const off3 = offsetCanhMat(tile, box, 8192, 5464, cum);
  const cat3 = tiLeMatBiCat({ ...tile, offset: off3 }, box, 8192, 5464, cum);
  const scaleCover = Math.max(box.w / 8192, box.h / 5464);
  const cumW = (cum!.x1 - cum!.x0) * 8192 * scaleCover;
  const cumH = (cum!.y1 - cum!.y0) * 5464 * scaleCover;
  const matToiThieu = 1 - Math.min(1, box.w / cumW) * Math.min(1, box.h / cumH);
  ok(
    Math.abs(cat3 - matToiThieu) < 0.01,
    'cụm hai mặt rộng hơn ô dọc ⇒ mất ĐÚNG mức tối thiểu hình học cho phép',
    `${(cat3 * 100).toFixed(1)}% vs tối thiểu ${(matToiThieu * 100).toFixed(1)}%`,
  );

  ok(
    offsetCanhMat(tile, box, 8192, 5464, null).x === 0,
    'không có mặt ⇒ offset {0,0} (không đoán bừa)',
  );
  ok(
    offsetCanhMat({ ...tile, fit: 'contain' }, box, 8192, 5464, mat).x === 0,
    'fit contain ⇒ offset {0,0} (tileImageRect cố ý bỏ qua offset ở chế độ đó)',
  );
  ok(offsetCanhMat(tile, box, null, null, mat).x === 0, 'chưa biết khổ file ⇒ offset {0,0}');

  /* Ô có TỈ LỆ ĐÚNG BẰNG ảnh: không còn chỗ nào để dịch, và hàm phải trả {0,0} chứ không NaN. */
  const oVua = cellRect({ x: 0, y: 0, w: 1, h: 1 }, 3000, 2000, 0);
  const offVua = offsetCanhMat(tile, oVua, 3000, 2000, mat);
  ok(
    Number.isFinite(offVua.x) && offVua.x === 0 && offVua.y === 0,
    'ảnh vừa khít ô ⇒ {0,0}, không NaN',
    JSON.stringify(offVua),
  );
}

/* =================================================================================================
 * 5 · dựng quyển + payload xuất
 * =============================================================================================== */

nhom('dungAlbum() + payloadTrang() — 12 ảnh, 6 trang, khổ 30×45');
{
  const anh: AnhVao[] = Array.from({ length: 12 }, (_, i) => ({
    photoId: `/a/${i}.jpg`,
    w: i % 3 === 0 ? 5464 : 8192,
    h: i % 3 === 0 ? 8192 : 5464,
  }));
  const mat: Record<string, HopMat> = Object.fromEntries(
    anh.map((a) => [a.photoId, { x0: 0.4, y0: 0.18, x1: 0.56, y1: 0.42 }]),
  );

  const al = dungAlbum({
    ten: 'Cưới An-Bình',
    buoiId: 'b_1',
    kho: { rongCm: 30, caoCm: 45 },
    khoId: '30x45',
    traiHaiTrang: false,
    soTrang: 6,
    anh,
    mat,
  });
  ok(!!al, 'dựng được quyển 6 trang');
  if (al) {
    ok(al.trang.length === 6, 'đúng 6 trang', String(al.trang.length));
    ok(anhTrongAlbum(al).length === 12, 'đủ 12 ảnh, không trùng', String(anhTrongAlbum(al).length));
    ok(soORong(al) === 0, 'không ô nào rỗng', String(soORong(al)));
    const px = khoPx(al);
    ok(
      al.trang.every((t) => t.doc.w === px.w && t.doc.h === px.h),
      'mọi trang mang đúng khổ pixel của quyển',
      `${px.w}×${px.h}`,
    );
    ok(
      al.trang.every((t) => t.doc.tiles.some((o) => o.offset.x !== 0 || o.offset.y !== 0)),
      'canh mặt ĐÃ chạy (có ô mang offset khác 0)',
    );

    /* THỨ TỰ ẢNH GIỮ NGUYÊN — album kể chuyện theo thời gian, hướng ảnh không được đổi trang. */
    ok(
      anhTrongAlbum(al).join('|') === anh.map((a) => a.photoId).join('|'),
      'thứ tự ảnh trong quyển ĐÚNG bằng thứ tự đưa vào',
    );

    const nguon: Record<string, CollagePhotoSource | undefined> = Object.fromEntries(
      anh.map((a) => [a.photoId, { path: a.photoId, params: {}, srcW: a.w, srcH: a.h }]),
    );
    const item = payloadTrang(al.trang[0]!, nguon);
    ok(!!item, 'trang 1 ra được mục job');
    if (item) {
      ok(item.w === px.w && item.h === px.h, 'mục job mang đúng khổ trang', `${item.w}×${item.h}`);
      ok(item.scale === 1, "quality 'canvas' ⇒ KHÔNG phóng canvas (khổ giấy là khổ đích)", String(item.scale));
      const c = (item.payload as { collage: { cells: unknown[]; quality: string } }).collage;
      ok(c.cells.length === al.trang[0]!.doc.tiles.filter((o) => o.photoId).length, 'đủ ô có ảnh');
      ok(c.quality === 'canvas', "quality gửi engine là 'canvas'", c.quality);
    }

    /* Trang RỖNG bị nhấc khỏi lô, không xuất ra một tờ giấy trắng. */
    const rong = themTrang(al, al.trang.length - 1);
    ok(payloadTrang(rong.trang[rong.trang.length - 1]!, nguon) === null, 'trang rỗng ⇒ null');
    const kiem = kiemTruocKhiXuat(rong, nguon);
    ok(kiem.trangRong.length === 1 && kiem.soTrangXuat === 6, 'kiểm trước khi xuất đếm đúng trang rỗng',
       `rỗng=${kiem.trangRong.length} xuất=${kiem.soTrangXuat}`);
    const thieu = kiemTruocKhiXuat(al, {});
    ok(thieu.anhMat.length === 12, 'ảnh biến mất khỏi thư viện được đếm ra, không nuốt', String(thieu.anhMat.length));

    /* Hoán vị hai ô: chỉ `photoId` đi, offset/zoom KHÔNG đi theo (ô khác khổ ⇒ ảnh trôi lệch). */
    const a0 = al.trang[0]!.doc.tiles[0]!.photoId;
    const a1 = al.trang[1]!.doc.tiles[0]!.photoId;
    const sau = doiChoAnh(al, { trangIdx: 0, oIdx: 0 }, { trangIdx: 1, oIdx: 0 });
    ok(
      sau.trang[0]!.doc.tiles[0]!.photoId === a1 && sau.trang[1]!.doc.tiles[0]!.photoId === a0,
      'doiChoAnh hoán vị đúng hai ô',
    );
    ok(
      sau.trang[0]!.doc.tiles[0]!.offset.x === 0 && sau.trang[0]!.doc.tiles[0]!.zoom === 1,
      'offset/zoom KHÔNG đi theo ảnh sang ô khác',
    );
    ok(sau !== al && al.trang[0]!.doc.tiles[0]!.photoId === a0, 'bản gốc KHÔNG bị sửa tại chỗ');

    /* Đổi bố cục: ảnh thừa rơi ra, và số ảnh rơi phải nói ra được TRƯỚC. */
    const mot = datBoCucTrang(al, 0, albumLayoutById('alb-1'));
    ok(mot.trang[0]!.doc.tiles.length === 1, 'đổi sang mẫu 1 ô ⇒ trang còn 1 ô', String(mot.trang[0]!.doc.tiles.length));

    ok(xoaTrang(mot, 0).trang.length === 5, 'xoá trang được');
    let motTrang = al;
    while (motTrang.trang.length > 1) motTrang = xoaTrang(motTrang, 0);
    ok(xoaTrang(motTrang, 0).trang.length === 1, 'KHÔNG bao giờ xoá xuống 0 trang');

    /* Đổi khổ giấy ⇒ mọi trang đồng bộ, `cells` chuẩn hoá nên bố cục không đổi. */
    const trai = dongBoKhoTrang({ ...al, traiHaiTrang: true });
    const pxTrai = khoPx({ ...al, traiHaiTrang: true });
    ok(
      trai.trang.every((t) => t.doc.w === pxTrai.w),
      'bật trải hai trang ⇒ mọi trang đổi khổ theo',
      `${pxTrai.w}×${pxTrai.h}`,
    );
    ok(
      trai.trang[0]!.doc.cells[0]!.w === al.trang[0]!.doc.cells[0]!.w,
      'bố cục KHÔNG đổi khi đổi khổ (toạ độ chuẩn hoá)',
    );
  }
}

/* =================================================================================================
 * 6 · đọc / ghi tài liệu
 * =============================================================================================== */

nhom('parseAlbumDoc() — cửa đọc khoan dung');
{
  const anh: AnhVao[] = [
    { photoId: '/a/1.jpg', w: 8192, h: 5464 },
    { photoId: '/a/2.jpg', w: 5464, h: 8192 },
  ];
  const al = dungAlbum({
    ten: 'Q',
    buoiId: null,
    kho: KHO_DUNG_SAN[0]!.kho,
    khoId: KHO_DUNG_SAN[0]!.id,
    traiHaiTrang: false,
    soTrang: 1,
    anh,
  })!;
  const lai = parseAlbumDoc(JSON.stringify(al));
  ok(lai.id === al.id && lai.trang.length === 1, 'đi-về nguyên vẹn', lai.id);
  ok(anhTrongAlbum(lai).join('|') === anhTrongAlbum(al).join('|'), 'ảnh trong ô còn nguyên');

  /* Khổ trang LẤY LẠI TỪ KHỔ GIẤY, không tin số trong file. */
  const beo = JSON.parse(JSON.stringify(al)) as Record<string, unknown>;
  (beo.trang as { doc: { w: number; h: number } }[])[0]!.doc.w = 999;
  const chua = parseAlbumDoc(JSON.stringify(beo));
  ok(chua.trang[0]!.doc.w === khoPx(al).w, 'doc.w sai trong file được CHỮA theo khổ giấy', String(chua.trang[0]!.doc.w));

  /* Một trang sứt không kéo cả quyển xuống. */
  const hai = dungAlbum({
    ten: 'Q2', buoiId: null, kho: KHO_DUNG_SAN[0]!.kho, khoId: null,
    traiHaiTrang: false, soTrang: 2, anh,
  })!;
  const sut = JSON.parse(JSON.stringify(hai)) as { trang: unknown[] };
  sut.trang[0] = { id: 'hong' }; // thiếu `doc`
  const conLai = parseAlbumDoc(JSON.stringify(sut));
  ok(conLai.trang.length === 1, 'một trang sứt bị bỏ, trang còn lại sống', String(conLai.trang.length));

  const nem = (fn: () => unknown, ten: string): void => {
    try {
      fn();
      ok(false, ten, 'KHÔNG ném — cửa này đang mở');
    } catch {
      ok(true, ten);
    }
  };
  nem(() => parseAlbumDoc('{'), 'JSON hỏng ⇒ ném');
  nem(() => parseAlbumDoc('{"format":"khac","version":1}'), 'format lạ ⇒ ném');
  nem(() => parseAlbumDoc(JSON.stringify({ ...al, trang: [] })), 'không trang nào đọc được ⇒ ném');
}

nhom('tên file / thư mục');
{
  ok(tenTrang(0, 6) === 'trang-001', 'trang đầu của quyển 6 trang = trang-001', tenTrang(0, 6));
  ok(tenTrang(9, 250) === 'trang-010', 'đệm 0 đủ rộng cho quyển 250 trang', tenTrang(9, 250));
  /* Sắp theo CHỮ phải ra đúng thứ tự trang — nhà in mở thư mục bằng Finder, không bằng app. */
  const ds = Array.from({ length: 12 }, (_, i) => tenTrang(i, 12));
  ok(
    [...ds].sort().join('|') === ds.join('|'),
    'sắp theo chữ = sắp theo trang (không có trang-10 đứng trước trang-2)',
  );
  ok(tenThuMucAlbum('Cưới An/Bình: 2026') === 'Cưới An Bình 2026', 'lọc ký tự cấm, GIỮ dấu tiếng Việt',
     tenThuMucAlbum('Cưới An/Bình: 2026'));
  ok(tenThuMucAlbum('   ') === 'Album', 'tên rỗng ⇒ «Album»');
}

/* =================================================================================================
 * 6b · ROUND-TRIP THUẦN: dựng → sửa → JSON → parse → y hệt (05/09, feedback 4.2 bước 6)
 *
 * Phần MÀN HÌNH của round-trip (bấm «‹», mở lại từ thẻ, đĩa giả) nằm ở `check-album-luong.ts`;
 * ở đây là tầng dữ liệu: mọi phép sửa của `lib/album.ts` đi qua `JSON.stringify` rồi
 * `parseAlbumDoc` phải trả về ĐÚNG ô/bố cục/thứ tự trang — kể cả ô vừa bị BỎ ảnh (`null`),
 * thứ mà một cửa đọc «khoan dung» rất dễ «sửa hộ» thành bỏ tile.
 * =============================================================================================== */

nhom('round-trip: dựng → bỏ ảnh khỏi ô → dời trang → JSON → parseAlbumDoc');
{
  const anh: AnhVao[] = Array.from({ length: 5 }, (_, i) => ({ photoId: `/rt/${i}.jpg`, w: 4000, h: 6000 }));
  const goc = dungAlbum({
    ten: 'RT', buoiId: 'b1', kho: { rongCm: 20, caoCm: 30 }, khoId: '20x30',
    traiHaiTrang: false, soTrang: 2, anh,
  });
  ok(!!goc, 'dựng được quyển 2 trang từ 5 ảnh');
  if (goc) {
    const v = { trangIdx: 0, oIdx: 0 };
    const sau = chuyenTrang(datBoCucTrang(datAnhVaoO(goc, v, null), 1, ALBUM_LAYOUTS[0]!), 0, 1);
    const hinh = (a: typeof sau) => a.trang.map((t) => ({ id: t.id, layout: t.doc.layoutId, o: t.doc.tiles.map((x) => x.photoId) }));
    const lai = parseAlbumDoc(JSON.stringify(sau));
    ok(JSON.stringify(hinh(lai)) === JSON.stringify(hinh(sau)), 'ô (kể cả ô đã BỎ ảnh = null), bố cục, thứ tự trang giữ nguyên qua JSON', JSON.stringify(hinh(lai)).slice(0, 80));
    ok(lai.trang[1]!.doc.tiles[0]!.photoId === null, 'ô đã bỏ ảnh vẫn là một ô RỖNG sau khi đọc lại (không bị «sửa hộ» thành mất ô)');
    ok(lai.id === sau.id && lai.buoiId === 'b1' && lai.ten === 'RT', 'id · buoiId · tên giữ nguyên');
    ok(soORong(lai) === soORong(sau), 'số ô rỗng hai bên bằng nhau', `${soORong(lai)}`);
    /* `datBoCucTrang` sang mẫu ít ô hơn thì ảnh dư RỤNG (hành vi 23/08, «giữ lại ảnh đã có theo
       thứ tự» tới hết ô) — nên số ảnh so với CHÍNH `sau`, không so với 5 ảnh đầu vào. */
    ok(anhTrongAlbum(lai).length === anhTrongAlbum(sau).length && anhTrongAlbum(sau).length < 5,
       'số ảnh sau khi đọc lại = trước khi ghi (và đã ít hơn 5 vì một ô bị bỏ)', `${anhTrongAlbum(lai).length}/${anhTrongAlbum(sau).length}`);
  }
}

/* =================================================================================================
 * 7 · KHOÁ `translate(getLang(), …)` — LỖ CỦA `check:i18n`, và mũi B tự bịt
 * =============================================================================================== */

nhom('i18n — mọi khoá translate(getLang(), …) của luồng album đều có bản VI');
{
  /* Gate `check:i18n` quét `translate(<lang>, '…')` bằng biểu thức `translate\(\s*[^,()]+,` — lớp
     `[^,()]+` KHÔNG khớp «getLang()» vì chuỗi đó có ngoặc. Nên mọi câu lỗi/toast của album đi qua
     dạng ấy là VÔ HÌNH với gate chung: thiếu bản dịch thì app hiện nguyên văn tiếng Anh cho một
     studio Việt Nam, và không một cổng nào đỏ. Bịt ngay tại đây, cho đúng những file của mũi B. */
  const goc = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
  const tuDien = readFileSync(join(goc, 'src', 'lib', 'i18n.ts'), 'utf8');
  const khoa = new Set<string>();
  for (const m of tuDien.matchAll(
    /^ {2}(?:'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)"|([A-Za-z_]\w*)):/gm,
  )) {
    khoa.add((m[1] ?? m[2] ?? m[3] ?? '').replace(/\\'/g, "'"));
  }
  ok(khoa.size > 500, 'đọc được từ điển VI (đối chứng âm: đọc trượt thì mọi phép dưới vô nghĩa)', String(khoa.size));

  const canQuet = [
    join(goc, 'src', 'lib', 'albumExport.ts'),
    join(goc, 'src', 'store', 'useAlbumStore.ts'),
    join(goc, 'src', 'lib', 'album.ts'),
    join(goc, 'src', 'lib', 'albumPersist.ts'),
  ];
  let dem = 0;
  const thieu: string[] = [];
  for (const f of canQuet) {
    const src = readFileSync(f, 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/^[ \t]*\/\/.*$/gm, '');
    for (const m of src.matchAll(/\btranslate\(\s*getLang\(\)\s*,\s*'((?:[^'\\]|\\.)+)'/g)) {
      dem += 1;
      const k = m[1]!.replace(/\\'/g, "'");
      if (!khoa.has(k)) thieu.push(`${f.split('/').pop()}: ${k}`);
    }
  }
  ok(dem > 0, 'quét ra được lời gọi translate(getLang(), …) trong mã album', String(dem));
  ok(thieu.length === 0, 'mọi khoá ấy đều có mục trong từ điển VI', thieu.join(' · '));
}

/* =================================================================================================
 * 8 · HỢP ĐỒNG «MỘT LÔ MỘT LÚC» + UiBusy CỦA LÔ ALBUM — seam 23/08, tái hiện 24/08
 * =================================================================================================
 * Lô album là lô engine-ghi-file-thật THỨ TƯ (sau ⌘E · hộp thoại Xuất · gallery), và nó từng vô
 * hình với cả ba tầng chốt: không UiBusy (⌘Q giết engine giữa 30 trang không một câu hỏi), không
 * cửa chặn hai chiều (⌘E xếp lô thứ hai sau lưng album trong im lặng), không khoá restart. Hợp
 * đồng tự ghi ở `exportRunState.ts`: «mọi lô nào ĐANG khiến engine ghi file thật đều phải quy về
 * đúng một bit này». Các phép dưới là hợp đồng NGUỒN (grep) — cùng kiểu các phép tĩnh của gate
 * này; phần hành vi (cờ → set_engine_busy) do `check:shell` mục 6 canh cho khuôn chung.
 */

nhom('hợp đồng một-lô-một-lúc + UiBusy của lô album');
{
  const goc = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
  const docNguon = (p: string): string => {
    try {
      return readFileSync(join(goc, p), 'utf8');
    } catch {
      return ''; // file chưa tồn tại ⇒ mọi phép dưới đỏ CÓ LỜI, không ném sập cả gate
    }
  };

  const xuat = docNguon('src/lib/albumExport.ts');
  ok(/datDangChayAlbum\(true\)/.test(xuat) && /finally\s*\{\s*datDangChayAlbum\(false\);\s*\}/.test(xuat),
     'xuatAlbum giơ cờ album và HẠ trong finally (cờ kẹt true = app «bận» mãi mãi)');

  const soAlbum = docNguon('src/lib/albumRunState.ts');
  ok(/setAlbumRunning\(/.test(soAlbum) && /import \{ setAlbumRunning \} from '\.\/exportRunState'/.test(soAlbum),
     'albumRunState là NGƯỜI GHI DUY NHẤT nối tiếp xuống exportRunState (một người ghi mỗi tầng)');

  const runState = docNguon('src/lib/exportRunState.ts');
  ok(/dialogExportRunning \|\| storeJobRunning \|\| galleryRunning \|\| albumRunning/.test(runState),
     'pushNativeBusy gộp đủ BỐN cờ bằng OR (dialog · ⌘E · gallery · album)');

  // Bốn cửa vào lô phải thấy NHAU: ba cửa cũ thấy album, cửa album thấy ba lô cũ.
  ok(/dangChayAlbum\(\)/.test(docNguon('src/store/useStore.ts')),
     'useStore.startExport (⌘E) chặn khi lô album đang chạy');
  ok(/dangChayAlbum\(\)/.test(docNguon('src/components/GalleryDialog.tsx')),
     'GalleryDialog.batDau chặn khi lô album đang chạy');
  ok(/dangChayAlbum\(\)/.test(docNguon('src/components/ExportDialog.tsx')),
     'ExportDialog.start chặn khi lô album đang chạy');
  const albumDlg = docNguon('src/components/album/AlbumExportDialog.tsx');
  ok(/isDialogExportRunning\(\)/.test(albumDlg) && /dangChayGallery\(\)/.test(albumDlg),
     'AlbumExportDialog.batDau chặn khi lô ⌘E / hộp Xuất / gallery đang chạy');

  /* Màn album phải là MODAL thật (`aria-modal`): thiếu nó là cả bảng phím Retouch sống sau lưng
     màn album — một cú ⌘Z gỡ HAI sổ lịch sử (album + retouch, có thể là nguyên một lượt cull 300
     tấm) trong một lần bấm. Cùng lệ với ShortcutsOverlay: lớp phủ toàn cửa sổ khai aria-modal
     để `useShortcuts`/Viewer/DesignPanel cùng nhả phím. */
  const screen = docNguon('src/components/album/AlbumScreen.tsx');
  ok(/role="dialog"[\s\S]{0,120}aria-modal="true"|aria-modal="true"[\s\S]{0,120}role="dialog"/.test(
       screen.split('THANH TRÊN')[0] ?? screen),
     'AlbumScreen khai role="dialog" aria-modal="true" ở gốc (nhả bảng phím Retouch)');
}

/* ── ẢNH BÌA TRONG MỤC LỤC ───────────────────────────────────────────────────────────────────
   Bìa phải là ô ĐẦU TIÊN CÓ ẢNH theo thứ tự trang→ô, và trường phải KHÔNG BẮT BUỘC: mọi
   `index.json` ghi trước 08/09 không có nó, và một quyển rỗng cũng không có bìa. Ca đọc-file-cũ
   là ca dễ quên nhất, nên nó có phép riêng ở đây. */
nhom('mucTuAlbum() — ảnh bìa cho màn «Tất cả album»');
{
  const anhB: AnhVao[] = Array.from({ length: 5 }, (_, i) => ({ photoId: `/bia/${i}.jpg`, w: 4000, h: 6000 }));
  const q = dungAlbum({
    ten: 'Quyển có bìa', buoiId: null,
    kho: { rongCm: 20, caoCm: 30 }, khoId: '20x30',
    traiHaiTrang: false, soTrang: 2, anh: anhB,
  });
  ok(!!q, 'dựng được quyển để lấy bìa');
  if (q) {
    const m = mucTuAlbum(q);
    const dauTien = q.trang[0]?.doc.tiles.find((o) => o.photoId)?.photoId;
    ok(!!m.bia, 'mục lục có trường `bia`', JSON.stringify(m.bia));
    ok(m.bia === dauTien, 'bìa = ô ĐẦU TIÊN có ảnh của trang đầu', `${m.bia} vs ${dauTien}`);
    ok(m.soAnh === 5, 'đếm ảnh KHÔNG bị lượt tìm bìa làm sai', String(m.soAnh));
  }

  // Quyển KHÔNG ảnh: không có bìa, và trường phải VẮNG chứ không phải chuỗi rỗng.
  const rong = dungAlbum({
    ten: 'Quyển rỗng', buoiId: null,
    kho: { rongCm: 20, caoCm: 30 }, khoId: '20x30',
    traiHaiTrang: false, soTrang: 1, anh: [],
  });
  ok(rong === null || mucTuAlbum(rong).bia === undefined,
    'quyển không ảnh ⇒ KHÔNG có trường bìa (không phải chuỗi rỗng)');
}

nhom('\n8. cellPreviewSize — khổ preview của ô làm tròn LÊN bội 64 (§C-37)');
{
  const nac = new Set<number>();
  let loi = '';
  for (let w = 150; w <= 1100; w += 1) {
    /* Ô chiếm trọn khung vuông ⇒ khổ thô = kẹp(320…1600, w × 1,6) — cùng công thức của hàm. */
    const kho = cellPreviewSize({ x: 0, y: 0, w: 1, h: 1 }, w, w);
    const tho = Math.min(1600, Math.max(320, w * 1.6));
    nac.add(kho);
    if (!loi && (kho < tho || kho % 64 !== 0 || kho > 1600)) loi = `w=${w}: thô ${tho} → ${kho}`;
  }
  ok(nac.size === 21, 'dải 320–1600 ra đúng 21 nấc (không phải một khổ cho mỗi pixel)', String(nac.size));
  ok(loi === '', 'mọi nấc là bội 64, ≥ khổ thô, ≤ trần 1600', loi || 'đủ');
}

console.log('='.repeat(72));
if (so === 0) {
  console.log('✗ không chạy phép thử nào — chính gate này đã hỏng');
  process.exit(1);
}
console.log(hong === 0 ? `✓ album in: ${so} phép thử` : `✗ ${hong}/${so} phép thử ĐỎ`);
process.exit(hong === 0 ? 0 : 1);
