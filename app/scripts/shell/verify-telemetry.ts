/**
 * GATE TELEMETRY LỖI TỰ NGUYỆN (mục 15, 23/08) — `npm run check:telemetry`.
 *
 * ════════════════════════════════════════════════════════════════════════════════════════════
 * GATE NÀY CANH MỘT LỜI HỨA VỀ RIÊNG TƯ, KHÔNG CANH MỘT TÍNH NĂNG
 * ════════════════════════════════════════════════════════════════════════════════════════════
 * App này chạy trong studio ảnh cưới: ảnh khách và TÊN khách là thứ không được rời máy. Tính
 * năng «gửi báo cáo sự cố» là cái đường duy nhất trong app có hình dạng của một cú rò — nên nó
 * phải là cái đường được canh chặt nhất, và phải canh bằng máy chứ không bằng lời hứa trong
 * chú thích.
 *
 * BỐN LUẬT CẤM mà mọi phép thử dưới đây quy về:
 *   1. Không có TRƯỜNG LẠ trong báo cáo (`locBaoCao` dựng từ bản khai, không spread).
 *   2. Không có ĐƯỜNG DẪN ĐẦY ĐỦ ở bất kỳ chuỗi nào, ở bất kỳ độ sâu nào.
 *   3. Không có BYTE ẢNH (data: URI, khối base64 dài).
 *   4. Không có nội dung EXIF (khoá exif/makerNote/gps/serial… bị vứt, không phải bị rút gọn).
 *
 * MỖI PHÉP CÓ ĐỐI CHỨNG ÂM (luật lưới kiểm của kho): một phép thử phải có cách TRƯỢT. Ở đây
 * đối chứng âm quan trọng gấp đôi bình thường — một hàm lọc trả về «sạch» cho mọi thứ cũng qua
 * được mọi phép thử khẳng định.
 *
 * Chạy dưới `tsx` trần, không vite, không jsdom: mọi thứ nó gọi là hàm thuần. Đó cũng chính là
 * lý do luật lọc được viết ở `lib/telemetry.ts` chứ không rải trong component hay trong Rust.
 */

import {
  ENDPOINT_BAO_CAO,
  LOAI_SU_CO,
  TEN_TRUONG_BAO_CAO,
  TRUONG_BAO_CAO,
  TRUONG_CHI_TIET,
  TRUONG_MAY,
  duongGui,
  kiemBaoCao,
  locBaoCao,
  locDongLog,
  locNoiDungLog,
  locPhienJson,
  moTaTruong,
  nenHoiSuCo,
  rutGonDuong,
  rutGonTrongChuoi,
  tenGoiBaoCao,
  thuMucCuaAnh,
  tomTatSuCo,
  type DauVaoBaoCao,
  type LoaiSuCo,
  type SuCo,
} from '../../src/lib/telemetry';

const truot: string[] = [];
let soPhep = 0;
const check = (nhan: string, ok: boolean, chiTiet = ''): void => {
  soPhep += 1;
  console.log(`  ${ok ? '✓' : '✗'} ${nhan}${ok ? '' : ` — ${chiTiet}`}`);
  if (!ok) truot.push(nhan);
};

/** Một đường dẫn THẬT kiểu studio: tên chủ máy, tên hai người khách, ngày cưới, tên file máy ảnh. */
const ANH_1 = '/Users/thuy/Pictures/Cuoi Minh Anh - Quoc Bao 12-10/IMG_0417.CR2';
const ANH_2 = '/Users/thuy/Pictures/Cuoi Minh Anh - Quoc Bao 12-10/IMG_0418.CR2';
const ANH_3 = '/Volumes/SanDisk/Beauty Ngoc Diep 2026/DSC_9001.NEF';

const dauVao = (suCo: SuCo, duongAnh: readonly string[] = [ANH_1, ANH_2, ANH_3]): DauVaoBaoCao => ({
  suCo,
  phienBan: '2.1.0',
  build: 'a3f91c2 2026-08-23T21:40',
  may: { os: 'macos aarch64', macos: '15.3', chip: 'Apple M3 Max', ram: '137438953472 bytes', python312: 'co' },
  duongAnh,
});

/* ── 1. RÚT GỌN ĐƯỜNG DẪN — luật cấm số 2, ở dạng nguyên tử ──────────────────────────────── */
console.log('1. rutGonDuong — giữ tên thư mục cuối, bỏ phần trên');
{
  check('file trong thư mục khách → …/<thư mục cuối>/<tên file>',
    rutGonDuong(ANH_1) === '…/Cuoi Minh Anh - Quoc Bao 12-10/IMG_0417.CR2', rutGonDuong(ANH_1));
  check('THƯ MỤC khách → chỉ tên thư mục cuối',
    rutGonDuong('/Users/thuy/Pictures/Cuoi Minh Anh - Quoc Bao 12-10') === '…/Cuoi Minh Anh - Quoc Bao 12-10',
    rutGonDuong('/Users/thuy/Pictures/Cuoi Minh Anh - Quoc Bao 12-10'));
  check('ổ ngoài cũng rút (không có ngoại lệ cho /Volumes)',
    rutGonDuong(ANH_3) === '…/Beauty Ngoc Diep 2026/DSC_9001.NEF', rutGonDuong(ANH_3));
  check('đường Windows rút được',
    rutGonDuong('C:\\Users\\thuy\\Pictures\\Cuoi Minh Anh\\IMG_1.CR2') === '…/Cuoi Minh Anh/IMG_1.CR2',
    rutGonDuong('C:\\Users\\thuy\\Pictures\\Cuoi Minh Anh\\IMG_1.CR2'));
  check('~ rút được', rutGonDuong('~/Desktop/Khach VIP/a.jpg') === '…/Khach VIP/a.jpg',
    rutGonDuong('~/Desktop/Khach VIP/a.jpg'));

  // ĐỐI CHỨNG ÂM 1: đường HỆ ĐIỀU HÀNH phải đi ra NGUYÊN VĂN — rút nó là mất chẩn đoán mà không
  // giấu được gì (mọi máy macOS đều có đúng đường ấy).
  const fw = '/Library/Frameworks/Python.framework/Versions/3.12/bin/python3';
  check('ĐC ÂM: đường hệ điều hành KHÔNG bị rút', rutGonDuong(fw) === fw, rutGonDuong(fw));
  // ĐỐI CHỨNG ÂM 2: tên riêng chủ máy không bao giờ được sót lại.
  check('ĐC ÂM: mọi phép rút ở trên đều mất chữ «thuy»',
    ![ANH_1, ANH_2, '~/Desktop/Khach VIP/a.jpg'].some((p) => rutGonDuong(p).includes('thuy')));

  check('thuMucCuaAnh trả TÊN THƯ MỤC, không kèm tên file',
    thuMucCuaAnh(ANH_1) === 'Cuoi Minh Anh - Quoc Bao 12-10', thuMucCuaAnh(ANH_1));
}

/* ── 2. RÚT GỌN TRONG MỘT CÂU VĂN — nơi log của engine sống ──────────────────────────────── */
console.log('2. rutGonTrongChuoi + locDongLog — đường dẫn giữa câu, và cookie');
{
  const dong = `Traceback: cannot open ${ANH_1} (errno 13)`;
  const sach = rutGonTrongChuoi(dong);
  check('đường dẫn giữa câu bị rút', sach.includes('…/Cuoi Minh Anh - Quoc Bao 12-10/IMG_0417.CR2'), sach);
  check('… và phần trên biến mất', !sach.includes('/Users/thuy'), sach);
  check('phần còn lại của câu giữ nguyên', sach.startsWith('Traceback: cannot open ') && sach.endsWith(' (errno 13)'), sach);

  /* ĐÂY LÀ PHÉP QUAN TRỌNG NHẤT CỦA CẢ GATE: thư mục thật của studio CÓ DẤU CÁCH, và một biểu
     thức cấm dấu cách sẽ dừng ở `/Users/thuy` rồi để lại `…/thuy` — tức tên chủ máy vẫn nằm
     trong log. Phép này đã TRƯỢT một lần lúc dựng gate (23/08) và đó là lý do nó tồn tại. */
  const coCach = 'ERROR reading /Users/thuy Nguyen/Anh cuoi/Buoi chieu/DSC_1.NEF';
  check('tên chủ máy CÓ DẤU CÁCH cũng biến mất',
    !rutGonTrongChuoi(coCach).includes('thuy'), rutGonTrongChuoi(coCach));

  // ĐỐI CHỨNG ÂM: một URL http KHÔNG phải đường dẫn máy — cắt nó là làm hỏng log Download.
  const url = 'ERROR: unable to download https://www.youtube.com/watch/abc/def/ghi — timeout';
  check('ĐC ÂM: URL http đi ra nguyên văn', rutGonTrongChuoi(url) === url, rutGonTrongChuoi(url));

  // locDongLog phải chạy CẢ redactLine (DL-09) — hai cửa, không phải một.
  const cookie = `yt-dlp --cookies-from-browser safari:Profile1 -o ${ANH_1}`;
  const locCookie = locDongLog(cookie);
  check('locDongLog che cookie (cửa DL-09 vẫn nằm trong chuỗi)', locCookie.includes('[redacted]'), locCookie);
  check('locDongLog rút luôn đường dẫn trong cùng dòng', !locCookie.includes('/Users/thuy'), locCookie);

  // ĐỐI CHỨNG ÂM: một dòng sạch phải đi qua KHÔNG ĐỔI MỘT KÝ TỰ.
  const sachSan = '[2026-08-23 21:40:01] preview 1600px in 182 ms';
  check('ĐC ÂM: dòng không có gì để lọc đi qua nguyên văn', locDongLog(sachSan) === sachSan, locDongLog(sachSan));

  // Trần dòng: chỉ giữ đuôi.
  const nhieu = Array.from({ length: 50 }, (_, i) => `dong ${i}`).join('\n');
  check('locNoiDungLog chỉ giữ N dòng CUỐI', locNoiDungLog(nhieu, 10).split('\n').length === 10
    && locNoiDungLog(nhieu, 10).startsWith('dong 40'), locNoiDungLog(nhieu, 10).split('\n')[0]);
}

/* ── 3. LỌC FILE PHIÊN — giữ tham số, cắt nhận dạng, vứt ảnh và EXIF ─────────────────────── */
console.log('3. locPhienJson — giữ tham số, cắt đường dẫn, vứt byte ảnh và EXIF');
{
  const phien = JSON.stringify({
    format: 'retouch-session',
    version: 1,
    photos: [
      { path: ANH_1, rating: 3, cull: 'pick', params: { color: { temp: 12, tint: -4 }, portrait: { smooth: 40 } } },
      { path: ANH_3, rating: 0, cull: 'none', params: { color: { temp: 0 } }, exif: { Make: 'NIKON', BodySerialNumber: '3018842' } },
    ],
    photoId: ANH_1,
    thumbnail: `data:image/jpeg;base64,${'A'.repeat(2000)}`,
    selectedIds: [ANH_1],
    section: 'color',
  });
  const raSach = locPhienJson(phien);
  const doc = JSON.parse(raSach) as Record<string, unknown>;

  check('không còn một mẩu «/Users/thuy» nào', !raSach.includes('/Users/thuy'));
  check('không còn tên ổ ngoài «/Volumes/SanDisk»', !raSach.includes('/Volumes/SanDisk'));
  check('đường ảnh còn tên thư mục cuối để chẩn bệnh',
    raSach.includes('…/Cuoi Minh Anh - Quoc Bao 12-10/IMG_0417.CR2'));
  check('THAM SỐ giữ NGUYÊN (đây là thứ dev cần)',
    JSON.stringify((doc.photos as Array<Record<string, unknown>>)[0].params) === '{"color":{"temp":12,"tint":-4},"portrait":{"smooth":40}}',
    JSON.stringify((doc.photos as Array<Record<string, unknown>>)[0].params));
  check('khoá EXIF bị VỨT, không phải bị rút gọn',
    !('exif' in (doc.photos as Array<Record<string, unknown>>)[1]) && !raSach.includes('3018842'));
  check('thumbnail data: URI bị vứt', !('thumbnail' in doc) && !raSach.includes('data:image'));
  check('rating/cull/section — dữ liệu vô hại giữ nguyên',
    (doc.photos as Array<Record<string, unknown>>)[0].rating === 3 && doc.section === 'color');

  // ĐỐI CHỨNG ÂM: JSON hỏng KHÔNG được lọt nguyên văn vào gói (nửa đầu vẫn đủ đường dẫn).
  check('ĐC ÂM: JSON cụt ⇒ chuỗi rỗng, không kèm nguyên văn',
    locPhienJson(`{"photos":[{"path":"${ANH_1}"`) === '');
  // ĐỐI CHỨNG ÂM: một khối base64 dài không nằm trong data: URI cũng phải bị chặn.
  check('ĐC ÂM: khối base64 trần (không có tiền tố data:) cũng bị vứt',
    !locPhienJson(JSON.stringify({ anh: 'B'.repeat(900) })).includes('BBBB'));
}

/* ── 4. BỐN LOẠI SỰ CỐ — mỗi loại một báo cáo, tóm tắt đúng ──────────────────────────────── */
console.log('4. bốn loại sự cố giả lập — mỗi loại một báo cáo, tóm tắt đúng');
{
  const caGia: Record<LoaiSuCo, SuCo> = {
    'engine-chet': { loai: 'engine-chet', luc: 1_787_000_000_000, chiTiet: { maThoat: -9, daTungReady: true } },
    'webview-sap': { loai: 'webview-sap', luc: 1_787_000_000_000, chiTiet: { daNapLai: true } },
    'lo-xuat-hong': {
      loai: 'lo-xuat-hong',
      luc: 1_787_000_000_000,
      chiTiet: { daXong: 137, tong: 300, loi: `Không ghi được ${ANH_1}` },
    },
    'ngoai-le-front': {
      loai: 'ngoai-le-front',
      luc: 1_787_000_000_000,
      chiTiet: { loi: 'TypeError: x is undefined', nguon: 'ErrorBoundary' },
    },
  };

  check('bảng ca giả phủ ĐỦ bốn loại đã khai', LOAI_SU_CO.every((l) => l in caGia));

  for (const loai of LOAI_SU_CO) {
    const bc = locBaoCao(dauVao(caGia[loai]));
    const viPham = kiemBaoCao(bc);
    check(`[${loai}] báo cáo SẠCH theo bốn luật cấm`, viPham.length === 0, viPham.join(' · '));
    check(`[${loai}] loại trong báo cáo đúng`, bc.loai === loai, bc.loai);
    check(`[${loai}] tóm tắt không rỗng và không lộ khuôn thô`,
      bc.tomTat.length > 20 && !bc.tomTat.includes('[object Object]') && !bc.tomTat.includes('{'), bc.tomTat);
    check(`[${loai}] TRƯỜNG của báo cáo đúng bằng bản khai`,
      JSON.stringify(Object.keys(bc).sort()) === JSON.stringify([...TEN_TRUONG_BAO_CAO].sort()),
      Object.keys(bc).join(','));
  }

  // Tóm tắt phải mang đúng con số của từng ca — «có một câu» chưa đủ, câu phải NÓI ĐÚNG.
  check('tóm tắt engine mang mã thoát', tomTatSuCo(caGia['engine-chet']).includes('-9'));
  check('tóm tắt lô xuất mang «137/300»', tomTatSuCo(caGia['lo-xuat-hong']).includes('137/300'));
  check('tóm tắt webview nói tới nạp lại', tomTatSuCo(caGia['webview-sap']).includes('nạp lại'));
  check('tóm tắt front mang câu lỗi', tomTatSuCo(caGia['ngoai-le-front']).includes('TypeError'));
  /* ĐC ÂM cho tóm tắt: chi tiết RỖNG (sự cố bắt được nhưng không đọc nổi số nào) vẫn phải ra một
     câu tiếng người, không phải «mã thoát undefined». */
  for (const loai of LOAI_SU_CO) {
    const cauTrong = tomTatSuCo({ loai, luc: 0, chiTiet: {} });
    check(`ĐC ÂM: [${loai}] chi tiết rỗng vẫn ra câu sạch, không «undefined»`,
      cauTrong.length > 20 && !cauTrong.includes('undefined'), cauTrong);
  }

  // Câu lỗi của lô xuất CÓ chứa một đường dẫn thật — nó phải bị rút TRƯỚC khi vào báo cáo.
  const bcLo = locBaoCao(dauVao(caGia['lo-xuat-hong']));
  check('đường dẫn trong câu lỗi của lô xuất đã bị rút', !JSON.stringify(bcLo).includes('/Users/thuy'), bcLo.tomTat);

  // Đếm ảnh + tên thư mục: một con số và vài cái TÊN, không phải một danh sách đường dẫn.
  check('soAnh là một con số đúng', bcLo.soAnh === 3, String(bcLo.soAnh));
  check('thuMuc chỉ có tên thư mục cuối, không trùng lặp',
    JSON.stringify(bcLo.thuMuc) === JSON.stringify(['Cuoi Minh Anh - Quoc Bao 12-10', 'Beauty Ngoc Diep 2026']),
    JSON.stringify(bcLo.thuMuc));
}

/* ── 5. KHÔNG CÓ TRƯỜNG LẠ LỌT VÀO — luật cấm số 1, cả hai lớp ───────────────────────────── */
console.log('5. bản khai là cửa duy nhất — trường lạ không có đường vào');
{
  const ban: SuCo = {
    loai: 'lo-xuat-hong',
    luc: 1_787_000_000_000,
    chiTiet: {
      daXong: 5,
      tong: 10,
      // Ba thứ KHÔNG có tên trong `TRUONG_CHI_TIET['lo-xuat-hong']` — kể cả một khoá HỢP LỆ của
      // loại sự cố KHÁC. Cả ba phải rơi ra ngoài.
      duongAnhDayDu: ANH_1,
      exif: 'Make=NIKON',
      maThoat: 86,
    } as Record<string, string | number | boolean>,
  };
  const bc = locBaoCao(dauVao(ban));
  check('trường chi tiết lạ bị bỏ', !('duongAnhDayDu' in bc.chiTiet) && !('exif' in bc.chiTiet), JSON.stringify(bc.chiTiet));
  check('khoá hợp lệ của LOẠI KHÁC cũng bị bỏ', !('maThoat' in bc.chiTiet), JSON.stringify(bc.chiTiet));
  check('khoá đúng loại thì giữ', bc.chiTiet.daXong === 5 && bc.chiTiet.tong === 10);

  const mayBan = locBaoCao({
    ...dauVao(ban),
    may: { os: 'macos', hostname: 'MacBook cua Thuy', user: 'thuy', chip: 'M3' } as Record<string, string>,
  });
  check('trường máy lạ (hostname/user) không có đường vào',
    Object.keys(mayBan.may).every((k) => TRUONG_MAY.includes(k)) && !JSON.stringify(mayBan.may).includes('Thuy'),
    JSON.stringify(mayBan.may));
  check('trường máy thiếu thì thành «—», không thành undefined', mayBan.may.python312 === '—');

  // ĐỐI CHỨNG ÂM cho chính gate: `kiemBaoCao` phải BẮT được một báo cáo cố ý bẩn — không thì mọi
  // phép «SẠCH» ở mục 4 chỉ chứng minh rằng hàm kiểm luôn trả rỗng.
  const sach = locBaoCao(dauVao(ban));
  const bunA = { ...sach, biDanh: 'trường lạ' };
  const bunB = { ...sach, tomTat: `Không ghi được ${ANH_1}` };
  const bunC = { ...sach, chiTiet: { ...sach.chiTiet, exif: 'Make=NIKON' } };
  const bunD = { ...sach, thuMuc: [`data:image/jpeg;base64,${'A'.repeat(600)}`] };
  const bunE = { ...sach, loai: 'chuyen-la' };
  const bunF = (() => { const x = { ...sach } as Record<string, unknown>; delete x.build; return x; })();
  check('ĐC ÂM: trường lạ bị bắt', kiemBaoCao(bunA).some((v) => v.includes('biDanh')), kiemBaoCao(bunA).join('·'));
  check('ĐC ÂM: đường dẫn đầy đủ trong tomTat bị bắt', kiemBaoCao(bunB).some((v) => v.includes('đường dẫn đầy đủ')), kiemBaoCao(bunB).join('·'));
  check('ĐC ÂM: khoá EXIF bị bắt', kiemBaoCao(bunC).some((v) => v.includes('EXIF')), kiemBaoCao(bunC).join('·'));
  check('ĐC ÂM: byte ảnh bị bắt', kiemBaoCao(bunD).some((v) => v.includes('byte ảnh')), kiemBaoCao(bunD).join('·'));
  check('ĐC ÂM: loại sự cố lạ bị bắt', kiemBaoCao(bunE).some((v) => v.includes('loại sự cố')), kiemBaoCao(bunE).join('·'));
  check('ĐC ÂM: thiếu trường bị bắt', kiemBaoCao(bunF).some((v) => v.includes('thiếu trường')), kiemBaoCao(bunF).join('·'));
  check('ĐC ÂM: một thứ không phải object bị bắt', kiemBaoCao('xin chao').length > 0);
}

/* ── 6. BẢN KHAI PHẢI GIẢI THÍCH ĐƯỢC — chống «thêm trường rồi quên viết lý do» ──────────── */
console.log('6. mọi trường đều liệt kê được VÀ giải thích được');
{
  const bc = locBaoCao(dauVao({ loai: 'webview-sap', luc: Date.now(), chiTiet: { daNapLai: true } }));
  check('mọi trường trong báo cáo có một câu lý do trong TRUONG_BAO_CAO',
    Object.keys(bc).every((k) => typeof TRUONG_BAO_CAO[k] === 'string' && TRUONG_BAO_CAO[k].length > 20),
    Object.keys(bc).filter((k) => !(TRUONG_BAO_CAO[k]?.length > 20)).join(','));
  check('bản khai không thừa dòng nào (mỗi câu lý do có một trường thật)',
    TEN_TRUONG_BAO_CAO.every((k) => k in bc), TEN_TRUONG_BAO_CAO.filter((k) => !(k in bc)).join(','));
  check('moTaTruong() in đủ chín dòng cho người dùng đọc',
    moTaTruong().split('\n').length === TEN_TRUONG_BAO_CAO.length, String(moTaTruong().split('\n').length));
  check('mỗi loại sự cố có một bản khai chi tiết riêng',
    LOAI_SU_CO.every((l) => Array.isArray(TRUONG_CHI_TIET[l]) && TRUONG_CHI_TIET[l].length > 0));
}

/* ── 7. «ĐỪNG HỎI NỮA» VÀ ĐƯỜNG GỬI ─────────────────────────────────────────────────────── */
console.log('7. «đừng hỏi nữa» được nhớ · không có endpoint thì rơi về .zip');
{
  check('có sự cố + chưa tắt ⇒ HỎI', nenHoiSuCo(false, true) === true);
  check('có sự cố + ĐÃ tắt ⇒ im lặng', nenHoiSuCo(true, true) === false);
  check('ĐC ÂM: không có sự cố ⇒ không hỏi dù chưa tắt', nenHoiSuCo(false, false) === false);
  check('ĐC ÂM: không có sự cố + đã tắt ⇒ vẫn không hỏi', nenHoiSuCo(true, false) === false);

  check('KHÔNG có endpoint nào được cắm sẵn (bất biến: app không tự gửi)', ENDPOINT_BAO_CAO === null);
  check('không có endpoint ⇒ đường gửi là .zip', duongGui(null) === 'zip');
  check('ĐC ÂM: cắm https:// thì hàm biết đổi đường', duongGui('https://vi-du.test/bao-cao') === 'endpoint');
  check('ĐC ÂM: http:// (không TLS) KHÔNG được coi là endpoint', duongGui('http://vi-du.test') === 'zip');

  const ten = tenGoiBaoCao(new Date(2026, 7, 23, 21, 40));
  check('tên gói mang ngày giờ, không đè nhau', ten === 'SKY-Engine-su-co-20260823-2140', ten);
}

/* ── KẾT ─────────────────────────────────────────────────────────────────────────────────── */
if (truot.length > 0) {
  console.error(`\n✗ ${truot.length}/${soPhep} phép thử trượt: ${truot.join(' · ')}`);
  process.exit(1);
}
console.log(`\n✓ check:telemetry xanh — ${soPhep} phép thử.`);
