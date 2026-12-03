/**
 * GATE GALLERY GIAO KHÁCH (mục 8, phiên 3).
 *
 *   npm run check:gallery        (chạy qua `run-vite.mjs` vì store đọc `import.meta.env`)
 *
 * =================================================================================================
 * NĂM THỨ ĐƯỢC CANH, VÀ CẢ NĂM ĐỀU HỎNG IM LẶNG NẾU KHÔNG CÓ MÁY CANH
 * =================================================================================================
 *
 * 1. **MÃ NGẮN ĐI VÀ VỀ.** `nenDaiStt` / `giaiNenDai` là một cặp; lệch nhau một ký tự là khách dán
 *    mã vào app và app gắn cờ lên SAI ảnh — đúng số lượng, sai tấm. Không có màn hình nào bắt được
 *    lỗi đó, vì kết quả trông hoàn toàn hợp lý.
 *
 * 2. **TRANG `file://` CHẠY JS THẬT.** Đo 23/08: `fetch()` bị chặn trên `file://` ở cả Chrome lẫn
 *    WebKit, nên dữ liệu phải đi bằng `gallery.js` + `<script src>`. Ai đổi sang `fetch` là trang
 *    TRẮNG trên máy khách nhưng vẫn chạy ngon trên máy dev (có server). Gate nạp trang bằng jsdom
 *    từ một `file://` THẬT, với `<script src>` thật, rồi BẤM thật.
 *
 * 3. **BA ĐƯỜNG TRẢ CÙNG MỘT CÂU TRẢ LỜI.** Mã ngắn trong ô chữ và nội dung file `.json` phải kê
 *    ra cùng một danh sách STT. Lệch nhau là hai khách gửi hai kiểu cho hai kết quả khác nhau.
 *
 * 4. **STT → photoId → CỜ GIỮ trên STORE THẬT.** Đây là cả tính năng: tick 3 tấm trên trang, nạp
 *    lại, đúng 3 tấm ấy mang cờ GIỮ — và ĐÚNG MỘT bước undo (luật RT-06).
 *
 * 5. **TỪ CHỐI FILE CỦA GALLERY KHÁC.** Hai gallery có cùng dãy STT 1..N; nhận bừa là gắn cờ lên
 *    sai buổi, và người dùng chỉ biết sau khi đã chỉnh xong.
 *
 * Đối chứng âm: bộ này chạy 0 phép thử thì chính nó đã hỏng → đỏ.
 */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
/* DOM TOÀN CỤC dựng TRƯỚC mọi `await import(...)` của store — cùng khuôn `verify-retouch.ts`:
   import tĩnh bị hoist, nên store phải được nạp SAU khi `window`/`document`/`localStorage` đã có
   mặt. DOM của trang gallery ở §4 là một jsdom RIÊNG (`JSDOM.fromFile`), luôn gọi qua `dom.window`
   nên hai cái không đụng nhau. */
import { moMoiTruong } from '../cut/dom-that';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import type { GalleryDoc } from '../../src/lib/gallery';

let so = 0;
let hong = 0;

function ok(dieu: boolean, ten: string, chiTiet = ''): void {
  so += 1;
  if (dieu) console.log(`  ✓ ${ten}${chiTiet ? ` — ${chiTiet}` : ''}`);
  else {
    hong += 1;
    console.log(`  ✗ ${ten}${chiTiet ? ` — ${chiTiet}` : ''}`);
  }
}
function nhom(ten: string): void {
  console.log(ten);
}

/**
 * TÁM ẢNH THẬT của `Demo/Ảnh Raw demo` — dùng ĐƯỜNG DẪN THẬT chứ không `/x/1.jpg` cho vui: khoá
 * của cả tính năng là `photoId` = đường dẫn tuyệt đối, và đường dẫn thật ở đây có dấu tiếng Việt
 * lẫn khoảng trắng (`Ảnh Raw demo`) — đúng thứ làm vỡ một phép nối chuỗi cẩu thả.
 *
 * ⚠️ **THƯ MỤC ẤY ĐÃ BỊ XOÁ 31/08/2026** (Đại ca dọn đĩa: `Demo/` · `prototype/` · `tmp/`).
 * Gate này VẪN ĐÚNG và vẫn xanh, vì nó chỉ **dựng chuỗi** rồi đo cách mã cắt/nối/mã hoá chúng —
 * không đọc một byte nào trên đĩa (đã xác nhận: `npm run check:gallery` xanh 86 phép sau khi
 * thư mục biến mất). Giá trị nằm ở HÌNH DẠNG tên file — dấu tiếng Việt, khoảng trắng, hai đuôi
 * `.JPG.jpg` — chứ không ở chỗ file có tồn tại hay không.
 *
 * ⇒ **Đừng đi tìm thư mục này, và đừng "sửa" đường dẫn cho nó trỏ vào chỗ có thật.** Đổi chuỗi là
 * mất đúng mấy cái bẫy mà gate sinh ra để canh.
 */
const GOC = '/Users/nguyenle/Documents/Code App/App Retouch Engine/Demo/Ảnh Raw demo';
const TAM_ANH = [
  'BCPP_03062026_L3_8.JPG',
  'BCPP_09072026_L1_12.JPG',
  'BCPP_16062026_L1_11.JPG',
  'BCPP_24062026_L1 - 22.JPG',   // ← có KHOẢNG TRẮNG và dấu gạch trong tên: đúng thứ làm vỡ URL
  'demo_train_1.JPG',
  'demo_train_10.JPG.jpg',       // ← hai đuôi: đúng thứ làm vỡ một phép cắt đuôi cẩu thả
  'demo_train_11.jpg.jpg',
  'demo_train_12.JPG',
].map((n) => `${GOC}/${n}`);

moMoiTruong();
{
  const g: any = globalThis;
  g.IS_REACT_ACT_ENVIRONMENT = true;
  g.fetch = async () => { throw new Error('no network'); };
  g.URL.createObjectURL = () => `blob:x/${Math.random()}`;
  g.URL.revokeObjectURL = () => {};
}

export async function main(): Promise<void> {
  const {
    bamMatKhau, doiChieuLuaChon, giaiNenDai, nenDaiStt, parseGalleryDoc,
    stringifyGalleryDoc, tenFileAnh, tenThuMucGallery, uocTinhMb, uocTinhPhut, taoIdGallery,
  } = await import('../../src/lib/gallery');
  const { dungGalleryHtml, dungGalleryJs, dungReadme, locChoKhach } = await import('../../src/lib/galleryHtml');
  const { khopGallery, phanTichLuaChon, timGalleryKhop } = await import('../../src/lib/galleryNap');

  /* =============================================================================================
   * 1 · MÃ NGẮN — nén, giãn, đi-về
   * =========================================================================================== */
  nhom('1 · mã ngắn (nén dải STT)');
  {
    ok(nenDaiStt([3, 4, 5, 6, 7, 12, 20, 21]) === '3-7,12,20-21', 'dải liên tiếp gom lại',
       nenDaiStt([3, 4, 5, 6, 7, 12, 20, 21]));
    ok(nenDaiStt([]) === '', 'không chọn tấm nào ⇒ chuỗi rỗng (một câu trả lời hợp lệ)');
    ok(nenDaiStt([5, 3, 4, 4]) === '3-5', 'chưa sắp + có trùng vẫn ra dải đúng', nenDaiStt([5, 3, 4, 4]));

    // ĐI-VỀ trên một lô 80/300 kiểu thật: cụm liền nhau xen số lẻ.
    const chon: number[] = [];
    for (let i = 1; i <= 300; i += 1) if (i % 7 === 0 || (i > 100 && i < 160)) chon.push(i);
    const ma = nenDaiStt(chon);
    const ve = giaiNenDai(ma);
    ok(ve.length === chon.length && ve.every((n, i) => n === chon[i]),
       'đi-về trùng khít trên lô kiểu thật', `${chon.length} tấm → ${ma.length} ký tự`);
    ok(ma.length < 400, 'mã vừa MỘT tin nhắn Zalo (< 400 ký tự)', `${ma.length} ký tự`);

    ok(giaiNenDai('3-7, 12 ; 20-21').join(',') === '3,4,5,6,7,12,20,21',
       'khoan dung: khoảng trắng, chấm phẩy');
    ok(giaiNenDai('3–7').join(',') === '3,4,5,6,7', 'khoan dung: gạch dài iOS tự sửa');
    let nem = false;
    try { giaiNenDai('3-7,abc'); } catch { nem = true; }
    ok(nem, 'đoạn không đọc được thì NÉM, không nuốt (nuốt = mất mấy tấm khách đã chọn)');
  }

  /* =============================================================================================
   * 2 · TÊN FILE / TÊN THƯ MỤC / ƯỚC TÍNH / BĂM
   * =========================================================================================== */
  nhom('2 · tên file, thư mục, ước tính, băm mật khẩu');
  {
    ok(tenFileAnh(1) === '0001' && tenFileAnh(300) === '0300', 'STT → tên bốn chữ số');
    const ten = tenThuMucGallery('Cưới An/Bình', '2026-08-23');
    ok(!ten.includes('/'), 'dấu / trong tên khách bị lọc (nó là một tầng thư mục mới)', ten);
    ok(ten.includes('Cưới'), 'GIỮ dấu tiếng Việt — studio phải tìm lại được thư mục của mình', ten);
    ok(tenThuMucGallery('', '2026-08-23') === 'Gallery 2026-08-23', 'tên khách rỗng vẫn ra tên đọc được');

    /* Bảng KB/ảnh là số ĐO THẬT qua đường của app (engine chép cả EXIF + ICC sang file xuất —
       ~31 KB/file, tức 76% dung lượng một tấm thumb 320). Gate ghim khoảng để một lần ai đó đổi
       bảng bằng số Pillow trần thì đỏ ngay: hai phép đo lệch nhau 25% trên cả thư mục. */
    const mb = uocTinhMb(300, 1600);
    ok(mb > 70 && mb < 80, '300 ảnh @1600 ≈ 75 MB (đo thật 23/08, đã kể EXIF+ICC)', `${mb} MB`);
    const mbSach = uocTinhMb(300, 1600, true);
    ok(mbSach > 55 && mbSach < 63 && mbSach < mb, '300 ảnh @1600 khi đã gỡ MakerNote (`exifOut: sach`) ≈ 59 MB', `${mbSach} MB`);
    ok(uocTinhMb(300, 1200) < mb && uocTinhMb(300, 1200, true) < mbSach, '«bản nhẹ» 1200 nhẹ hơn thật ở cả hai chế độ', `${uocTinhMb(300, 1200)} / ${uocTinhMb(300, 1200, true)} MB`);
    const { taoKenhGallery } = await import('../../src/lib/galleryXuat');
    const [kXemNet, kThumbNet] = taoKenhGallery(1600, { coExifOut: true, coLamNetXuat: true, lamNetXuat: 'web' });
    ok(
      kXemNet.exifOut === 'sach' && kThumbNet.exifOut === 'sach' && kXemNet.lamNetXuat === 'web' && kThumbNet.lamNetXuat === undefined,
      'taoKenhGallery gắn `exifOut: sach` cho cả hai kênh và `lamNetXuat: web` CHỈ cho ảnh xem',
      JSON.stringify({ xem: kXemNet.lamNetXuat, thumb: kThumbNet.lamNetXuat }),
    );
    const [kXemTat] = taoKenhGallery(1200, { coExifOut: true, coLamNetXuat: true, lamNetXuat: 'tat' });
    ok(kXemTat.lamNetXuat === undefined, 'lamNetXuat=tat không gửi trường làm nét xuống engine');
    ok(uocTinhPhut(300) >= 15 && uocTinhPhut(300) <= 30,
       '300 ảnh ≈ 20 phút máy chạy (đo thật p50 3,3–6,7 s/ảnh)', `${uocTinhPhut(300)} phút`);
    ok(uocTinhPhut(1) === 1, 'một tấm vẫn làm tròn lên 1 phút, không ra 0');

    const a = bamMatKhau('123', 'g_abc');
    ok(a === bamMatKhau('123', 'g_abc'), 'băm ổn định');
    ok(a !== bamMatKhau('123', 'g_xyz'), 'cùng mật khẩu, khác gallery ⇒ khác băm');
    ok(a.length === 8, 'băm ra 8 ký tự hex', a);
  }

  /* =============================================================================================
   * 3 · CỬA ĐỌC TÀI LIỆU
   * =========================================================================================== */
  nhom('3 · cửa đọc GalleryDoc');
  const galleryId = taoIdGallery();
  const doc: GalleryDoc = {
    format: 'sky-gallery', version: 1, galleryId, buoiId: null,
    tenKhach: 'Cưới An & Bình', ngayChup: '2026-08-23', taoLuc: Date.now(), thuMuc: '',
    anh: TAM_ANH.map((p, i) => ({ photoId: p, stt: i + 1, file: `${tenFileAnh(i + 1)}.jpg`, w: 1600, h: 1067 })),
    choTaiBanNho: true, soToiDa: null, loiNhan: 'Anh chị chọn giúp em những tấm ưng ý nhé.',
  };
  {
    const lai = parseGalleryDoc(stringifyGalleryDoc(doc));
    ok(lai.anh.length === 8 && lai.anh[0]!.photoId === TAM_ANH[0], 'ghi rồi đọc lại trùng khít');
    ok(lai.galleryId === galleryId, 'galleryId sống sót');

    // Một dòng rác KHÔNG được kéo cả bảng tra xuống.
    const raw = JSON.parse(stringifyGalleryDoc(doc));
    raw.anh[3] = { stt: 'bốn' };
    const cuu = parseGalleryDoc(JSON.stringify(raw));
    ok(cuu.anh.length === 7, 'một mục ảnh hỏng ⇒ bỏ ĐÚNG mục đó, cứu 7 mục còn lại', String(cuu.anh.length));

    let nem = false;
    try { parseGalleryDoc('{"format":"khac"}'); } catch { nem = true; }
    ok(nem, 'file lạ ⇒ NÉM một câu đã dịch');
  }

  /* =============================================================================================
   * 4 · TRANG `file://` — nạp thật, bấm thật
   * =========================================================================================== */
  nhom('4 · trang file:// (jsdom, <script src> thật)');
  const thuMuc = join(tmpdir(), `sky-gallery-gate-${Date.now()}`);
  let maTuTrang = '';
  let jsonTuTrang = '';
  {
    mkdirSync(join(thuMuc, 'anh'), { recursive: true });
    mkdirSync(join(thuMuc, 'thumb'), { recursive: true });
    const tenDoc = `0001.jpg\"><img data-xss=\"da-chay\" src=x>`;
    const khachGoc = locChoKhach({ ...doc, thuMuc }, bamMatKhau('mo-cua', galleryId));
    const khach = {
      ...khachGoc,
      anh: khachGoc.anh.map((a, i) => i === 0 ? { ...a, file: tenDoc } : a),
    };
    writeFileSync(join(thuMuc, 'gallery.js'), dungGalleryJs(khach), 'utf8');
    writeFileSync(join(thuMuc, 'index.html'), dungGalleryHtml({ khach }), 'utf8');
    writeFileSync(join(thuMuc, 'README.txt'), dungReadme(doc, true), 'utf8');
    // File ảnh giả: jsdom không giải mã ảnh, nhưng thư mục phải có đúng hình dạng thật.
    for (const a of doc.anh) {
      writeFileSync(join(thuMuc, 'anh', a.file), '');
      writeFileSync(join(thuMuc, 'thumb', a.file), '');
    }

    const html = readFileSync(join(thuMuc, 'index.html'), 'utf8');
    /* HAI PHÉP THỬ TĨNH — chúng canh đúng hai luật của `file://`, và cả hai đều rẻ hơn nhiều so
       với việc phát hiện ra trên máy khách. */
    ok(!/\bfetch\s*\(/.test(html), 'trang KHÔNG dùng fetch (bị chặn trên file:// ở cả hai bộ máy)');
    ok(!/type\s*=\s*"module"/.test(html), 'không có <script type="module"> (CORS chặn trên file://)');
    ok(!/https?:\/\//.test(html.replace(/https?:\/\/[^"'\s]*(?=[^"']*(-->|\*\/))/g, '')) ||
       !/<(script|link|img)[^>]+https?:/i.test(html),
       'không kéo một tài nguyên ngoài nào (thư mục phải chạy khi không có mạng)');
    ok(!html.includes(GOC), 'KHÔNG có một đường dẫn máy studio nào trong trang giao khách');
    const js = readFileSync(join(thuMuc, 'gallery.js'), 'utf8');
    ok(!js.includes(GOC) && !js.includes('photoId'), 'gallery.js chỉ mang STT + tên file, không mang photoId');

    const { JSDOM, VirtualConsole } = await import('jsdom');
    // Ảnh giả rỗng làm jsdom kêu «Could not load img» — tiếng ồn, không phải lỗi của trang.
    const vc = new VirtualConsole();
    vc.on('jsdomError', () => {});
    const dom = await JSDOM.fromFile(join(thuMuc, 'index.html'), {
      runScripts: 'dangerously',
      resources: 'usable',
      url: pathToFileURL(join(thuMuc, 'index.html')).href,
      virtualConsole: vc,
    });
    const win = dom.window as unknown as {
      document: Document;
      __GALLERY__?: unknown;
      __SKY_CHON__?: () => string;
      close: () => void;
    };
    // `<script src>` chạy bất đồng bộ qua resource loader — chờ nó xong.
    await new Promise<void>((r) => {
      if (win.document.readyState === 'complete') r();
      else win.document.addEventListener('DOMContentLoaded', () => r());
    });
    await new Promise((r) => setTimeout(r, 200));

    const d = win.document;
    ok(Boolean(win.__GALLERY__), 'gallery.js nạp được bằng <script src> trên file://');
    ok(d.querySelectorAll('#luoi .o').length === 8, 'lưới dựng đủ 8 ô',
       String(d.querySelectorAll('#luoi .o').length));
    const anhDau = d.querySelector('#luoi .o img') as HTMLImageElement | null;
    ok(
      !d.querySelector('[data-xss="da-chay"]') && anhDau?.getAttribute('src') === `thumb/${tenDoc}`,
      'tên file có dấu nháy không thể chèn thẻ HTML lạ vào gallery',
      anhDau?.outerHTML ?? 'thiếu img',
    );
    ok(d.getElementById('khoa')?.classList.contains('mo') === true, 'rèm mật khẩu che trang lúc mở');

    // Mở rèm bằng mật khẩu ĐÚNG (bản băm bên trang phải cho cùng kết quả với bản TypeScript).
    (d.getElementById('khoaO') as HTMLInputElement).value = 'sai';
    (d.getElementById('khoaNut') as HTMLElement).click();
    ok(d.getElementById('khoa')?.classList.contains('mo') === true, 'mật khẩu sai KHÔNG mở rèm');
    (d.getElementById('khoaO') as HTMLInputElement).value = 'mo-cua';
    (d.getElementById('khoaNut') as HTMLElement).click();
    ok(d.getElementById('khoa')?.classList.contains('mo') === false,
       'mật khẩu đúng mở rèm — hai bản FNV-1a (TS và JS trong trang) cho cùng kết quả');

    // TICK 3 TẤM: 2, 5, 6 — bấm vào dấu ✓ của ô, đúng như khách làm.
    for (const stt of [2, 5, 6]) {
      const o = d.querySelector(`#luoi .o[data-stt="${stt}"] .tick`) as HTMLElement | null;
      o?.click();
    }
    ok(d.querySelectorAll('#luoi .o.chon').length === 3, 'ba ô mang dấu đã chọn',
       String(d.querySelectorAll('#luoi .o.chon').length));
    ok((d.getElementById('dem')?.textContent ?? '').includes('3'), 'bộ đếm nói «đã chọn 3»',
       d.getElementById('dem')?.textContent ?? '');

    // GHI CHÚ cho tấm 5 — mở xem to rồi gõ vào ô, đúng đường của khách.
    (d.querySelector('#luoi .o[data-stt="5"] img') as HTMLElement).click();
    const oChu = d.getElementById('hopChu') as HTMLTextAreaElement;
    oChu.value = 'Tấm này sáng hơn chút nhé';
    oChu.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
    ok(
      (d.querySelector('#luoi .o[data-stt="5"] [data-chu]') as HTMLElement | null)?.hidden === false,
      'ô có ghi chú hiện dấu «ghi chú»',
    );

    // XONG → mã ngắn hiện sẵn trong ô chữ (đường trả (c), đường không bao giờ hỏng).
    (d.getElementById('nutXong') as HTMLElement).click();
    maTuTrang = (d.getElementById('maNgan') as HTMLTextAreaElement).value;
    ok(/^SKY1:[a-z0-9_]{6}:/.test(maTuTrang), 'ô chữ hiện sẵn mã ngắn', maTuTrang);
    ok(maTuTrang.endsWith(':2,5-6'), 'mã ngắn nén đúng ba tấm đã tick', maTuTrang);

    jsonTuTrang = win.__SKY_CHON__ ? win.__SKY_CHON__() : '';
    ok(jsonTuTrang.length > 0, 'nội dung file lựa chọn dựng được từ chính trang');

    /* localStorage — HAI KẾT CỤC, và cả hai đều phải đúng.
       Chrome và WebKit CHO phép localStorage trên file:// (đo 23/08). jsdom thì KHÔNG: origin của
       file:// là «opaque» nên nó ném `SecurityError` — tức jsdom ở đây mô phỏng đúng ca Safari CHẾ
       ĐỘ RIÊNG TƯ, ca duy nhất thật sự nguy hiểm. Nên gate kiểm theo cái nó gặp:
         · nhớ được  ⇒ nội dung phải có mặt ngay lúc tick, không đợi nút Lưu nào;
         · không nhớ ⇒ trang KHÔNG được chết, và phải BẬT dải nhắc «đừng đóng tab». */
    let nho: string | null = null;
    let nhoDuoc = true;
    try {
      nho = dom.window.localStorage.getItem(`sky-gallery-${galleryId}`);
    } catch {
      nhoDuoc = false;
    }
    if (nhoDuoc) {
      ok((nho ?? '').includes('"chon"'), 'lựa chọn được nhớ vào localStorage ngay lúc tick');
    } else {
      ok(d.getElementById('canhbao')?.hasAttribute('hidden') === false,
         'localStorage bị chặn (Safari riêng tư) ⇒ trang vẫn chạy và BẬT dải nhắc «đừng đóng tab»');
      ok(maTuTrang.endsWith(':2,5-6'), 'và lựa chọn vẫn đúng khi chỉ giữ trong RAM');
    }

    win.close();
  }

  /* =============================================================================================
   * 5 · CHIỀU VỀ — hai đường vào, một kết quả
   * =========================================================================================== */
  nhom('5 · đọc lựa chọn (file JSON và mã ngắn)');
  {
    const tuMa = phanTichLuaChon(maTuTrang);
    const tuFile = phanTichLuaChon(jsonTuTrang);
    ok(tuMa.laMaNgan && !tuFile.laMaNgan, 'phân biệt được hai đường vào');
    ok(tuMa.lua.chon.join(',') === '2,5,6' && tuFile.lua.chon.join(',') === '2,5,6',
       'HAI đường trả cùng một danh sách STT', `${tuMa.lua.chon} / ${tuFile.lua.chon}`);
    ok(Object.keys(tuMa.lua.ghiChu).length === 0, 'mã ngắn KHÔNG chở ghi chú (trang nói thẳng điều đó)');
    ok(tuFile.lua.ghiChu['5']?.includes('sáng hơn') === true, 'file JSON chở ghi chú của tấm 5',
       JSON.stringify(tuFile.lua.ghiChu));

    ok(khopGallery(doc, tuMa) && khopGallery(doc, tuFile), 'cả hai khớp đúng gallery');

    // TỪ CHỐI GALLERY KHÁC — cùng dãy STT, khác id.
    const khac: GalleryDoc = { ...doc, galleryId: taoIdGallery() };
    ok(!khopGallery(khac, tuFile), 'file của gallery khác bị TỪ CHỐI (cùng STT, khác id)');
    ok(timGalleryKhop([khac, doc], tuFile) === doc, 'tìm đúng gallery trong sổ nhiều cái');

    const { photoIds, sttLa, ghiChu } = doiChieuLuaChon(doc, tuFile.lua);
    ok(photoIds.length === 3 && photoIds[0] === TAM_ANH[1], 'STT → đúng đường dẫn ảnh', photoIds[0]);
    ok(sttLa.length === 0, 'không có STT lạ');
    ok(ghiChu[TAM_ANH[4]!]?.includes('sáng hơn') === true, 'ghi chú khoá theo photoId');

    // STT lạ (khách sửa tay mã) phải ĐẾM ĐƯỢC, không nuốt.
    const bua = phanTichLuaChon(`SKY1:${galleryId.slice(0, 6)}:2,5,6,99`);
    ok(doiChieuLuaChon(doc, bua.lua).sttLa.join(',') === '99', 'STT không có trong gallery ⇒ kê ra');
  }

  /* =============================================================================================
   * 6 · STORE THẬT — ba tấm mang cờ GIỮ, MỘT bước undo
   * =========================================================================================== */
  nhom('6 · nạp vào store thật');
  {
    const { useStore } = await import('../../src/store/useStore');
    const st = () => useStore.getState();
    useStore.setState({ buois: [], buoiId: null, ghiChuKhach: {} } as never);
    st().removeAllPhotos();
    st().addPhotos(TAM_ANH);
    ok(st().photoIds.length === 8, 'thư viện có 8 tấm', String(st().photoIds.length));

    const truoc = st().historyIndex;
    const ket = st().napLuaChonKhach(doc, phanTichLuaChon(jsonTuTrang).lua);
    const giu = st().photoIds.filter((id) => st().photos[id]?.cull === 'pick');
    ok(giu.length === 3, 'ĐÚNG 3 tấm mang cờ GIỮ', String(giu.length));
    ok(giu.includes(TAM_ANH[1]!) && giu.includes(TAM_ANH[4]!) && giu.includes(TAM_ANH[5]!),
       'và đúng BA TẤM khách đã tick (2, 5, 6)');
    ok(ket.daGiu === 3 && ket.khongCon === 0 && ket.soGhiChu === 1, 'bốn con số báo về đúng',
       JSON.stringify(ket));
    ok(st().ghiChuKhach[TAM_ANH[4]!]?.includes('sáng hơn') === true, 'ghi chú vào store để dải phim vẽ');

    /* MỘT BƯỚC CHO CẢ LÔ (luật RT-06): bước trên đỉnh lịch sử phải mang CẢ BA mục cull, chứ
       không phải ba bước liền nhau. Không so `historyIndex` cộng đúng 1 — trên một thư viện vừa
       nạp, `pushCullHistory` còn chèn mốc «Open photo» trước bước thật (xem ghi chú ở đó), nên
       một phép so chỉ số sẽ đỏ oan ở đúng ca dùng thường gặp nhất. */
    const dinh = st().history[st().historyIndex];
    ok(dinh?.cull?.length === 3, 'MỘT bước lịch sử mang cả ba mục cờ (luật RT-06)',
       `${truoc} → ${st().historyIndex}, cull=${dinh?.cull?.length}`);
    st().undo();
    const conGiu = st().photoIds.filter((id) => st().photos[id]?.cull === 'pick');
    ok(conGiu.length === 0, 'một cú ⌘Z trả lại tất cả', String(conGiu.length));

    // ẢNH ĐÃ RỜI THƯ VIỆN: phải ĐẾM ĐƯỢC, không im lặng.
    st().removePhoto(TAM_ANH[1]!);
    const ket2 = st().napLuaChonKhach(doc, phanTichLuaChon(jsonTuTrang).lua);
    ok(ket2.khongCon === 1 && ket2.daGiu === 2, 'ảnh không còn trong thư viện được kê ra bằng SỐ',
       JSON.stringify(ket2));

    // GHI CHÚ ĐI VÀO BUỔI để sống qua đêm.
    const bid = st().taoBuoi({ tenKhach: 'Cưới An & Bình', anhIds: st().photoIds });
    st().napLuaChonKhach({ ...doc, buoiId: bid }, phanTichLuaChon(jsonTuTrang).lua);
    const buoi = st().buois.find((b) => b.id === bid);
    ok(Object.keys(buoi?.ghiChuKhach ?? {}).length === 1, 'ghi chú được chốt vào sổ buổi chụp',
       JSON.stringify(buoi?.ghiChuKhach));
    ok((buoi?.galleryIds ?? []).length === 0, 'nạp lựa chọn KHÔNG tự thêm galleryId (đó là việc của lúc xuất)');
    st().nhoGallery(bid, galleryId);
    ok((st().buois.find((b) => b.id === bid)?.galleryIds ?? []).includes(galleryId),
       'nhoGallery ghi id vào buổi');
  }

  /* =============================================================================================
   * 6c · LỰA CHỌN CỦA KHÁCH KHI BUỔI CỦA GALLERY KHÔNG MỞ — seam phiên 2 (cull) / phiên 3 (nạp)
   * ===========================================================================================
   * Đường dùng thật của tính năng: file trả lời đến sau HAI TUẦN, lúc studio đang mở buổi khác.
   * `setCull` chỉ chốt vào sổ của buổi ĐANG MỞ, nên nếu `napLuaChonKhach` không chốt thêm vào sổ
   * của chính buổi của gallery thì cờ chỉ sống trong RAM — và cú `chonBuoi` mở lại buổi ấy dán
   * đè cờ CŨ từ sổ lên, lặng lẽ xoá đúng thứ tính năng này sinh ra để chở. Trước 24/08 đây là
   * bug thật (đỏ cả hai phép dưới); gate giữ cho nó không quay lại.
   */
  nhom('6c · nạp lựa chọn khi buổi của gallery KHÔNG mở (chéo buổi)');
  {
    const { useStore } = await import('../../src/store/useStore');
    const st = () => useStore.getState();
    useStore.setState({ buois: [], buoiId: null, ghiChuKhach: {} } as never);
    st().removeAllPhotos();
    st().addPhotos(TAM_ANH);
    const buoiA = st().taoBuoi({ tenKhach: 'Cưới An & Bình', anhIds: st().photoIds });
    // Mở buổi KHÁC — đúng trạng thái «hai tuần sau, đang làm việc khác».
    const buoiB = st().taoBuoi({ tenKhach: 'Kỷ yếu 12A3' });
    ok(st().buoiId === buoiB && buoiB !== buoiA, 'đối chứng: buổi đang mở KHÔNG phải buổi của gallery');

    const ket = st().napLuaChonKhach({ ...doc, buoiId: buoiA }, phanTichLuaChon(jsonTuTrang).lua);
    ok(ket.daGiu === 3, 'nạp chéo buổi vẫn báo gắn được 3 tấm', JSON.stringify(ket));
    const soA = () => st().buois.find((b) => b.id === buoiA);
    ok(
      soA()?.cull[TAM_ANH[1]!] === 'pick' &&
        soA()?.cull[TAM_ANH[4]!] === 'pick' &&
        soA()?.cull[TAM_ANH[5]!] === 'pick',
      'cờ GIỮ được CHỐT vào sổ của chính buổi của gallery (không chỉ RAM)',
      JSON.stringify(soA()?.cull ?? {}),
    );

    // Mở buổi A: `chonBuoi` dán cờ TỪ SỔ lên ảnh — sổ thiếu thì 45 tấm khách chọn bốc hơi ở đây.
    st().chonBuoi(buoiA);
    const giu = st().photoIds.filter((id) => st().photos[id]?.cull === 'pick');
    ok(giu.length === 3, 'mở lại buổi của gallery: 3 cờ GIỮ của khách còn nguyên', String(giu.length));

    /* RESTORE exactly the state §8 expects (7 photos, all unreadable because the gate has no engine):
       this block touched the library, so it must rebuild and WAIT FOR A STABLE STATE — never measure
       early: a randomly red gate is worse than no gate (§P-9 of `docs/BAY-CHUNG.md`). */
    useStore.setState({ buois: [], buoiId: null, ghiChuKhach: {} } as never);
    st().removeAllPhotos();
    st().addPhotos(TAM_ANH.filter((p) => p !== TAM_ANH[1]));
    for (
      let i = 0;
      i < 200 && !st().photoIds.every((p) => st().photos[p]?.error?.kind === 'unreadable');
      i += 1
    ) {
      await new Promise((r) => setTimeout(r, 10));
    }
    ok(st().photoIds.length === 7 && st().photoIds.every((p) => st().photos[p]?.error?.kind === 'unreadable'),
       'đối chứng: thư viện dựng lại cho §8 — 7 tấm, đều «chưa đọc được»');
  }

  /* =============================================================================================
   * 6b · MỤC LỤC GALLERY CẤP MÁY — lỗ hổng «xuất khi chưa mở buổi nào»
   * =========================================================================================== */
  nhom('6b · mục lục gallery (localStorage)');
  {
    const { docMucLucGallery, GALLERY_MUC_LUC_KEY } = await import('../../src/lib/galleryPersist');
    const g: any = globalThis;
    g.localStorage.removeItem(GALLERY_MUC_LUC_KEY);
    ok(docMucLucGallery().length === 0, 'chưa xuất gì ⇒ mục lục rỗng, không ném');
    g.localStorage.setItem(GALLERY_MUC_LUC_KEY, JSON.stringify(['g1', 'g2', 7, '']));
    ok(docMucLucGallery().join(',') === 'g1,g2', 'mục lục lọc phần tử sai kiểu / rỗng');
    g.localStorage.setItem(GALLERY_MUC_LUC_KEY, 'KHÔNG PHẢI JSON');
    ok(docMucLucGallery().length === 0, 'mục lục hỏng ⇒ rỗng, KHÔNG ném (mất mục lục ≠ mất gallery)');
    g.localStorage.removeItem(GALLERY_MUC_LUC_KEY);
  }

  /* =============================================================================================
   * 7 · BUỔI ĐỜI CŨ vẫn đọc được (cửa khoan dung, KHÔNG nâng version)
   * =========================================================================================== */
  nhom('7 · sổ buổi đời cũ');
  {
    const { locBuoiChup, parseBuoiChupDoc } = await import('../../src/lib/buoiChup');
    const cu = locBuoiChup({ id: 'b1', tenKhach: 'Cũ', ngayChup: '2026-01-01', taoLuc: 1, suaLuc: 1 });
    ok(cu !== null && Array.isArray(cu.galleryIds) && cu.galleryIds.length === 0,
       'buổi không có `galleryIds` đọc thành mảng rỗng');
    ok(cu !== null && cu.ghiChuKhach !== undefined && Object.keys(cu.ghiChuKhach).length === 0,
       'buổi không có `ghiChuKhach` đọc thành bảng rỗng');
    const d = parseBuoiChupDoc(JSON.stringify({
      format: 'buoi-chup', version: 1, buoiId: null,
      buois: [{ id: 'b2', tenKhach: 'X', galleryIds: ['g1', 'g1', ''], ghiChuKhach: { '/a.jpg': ' hi ', '/b.jpg': 7 } }],
    }));
    ok(d.buois[0]!.galleryIds!.join(',') === 'g1', 'galleryIds bỏ trùng + bỏ rỗng');
    ok(d.buois[0]!.ghiChuKhach!['/a.jpg'] === 'hi' && !('/b.jpg' in d.buois[0]!.ghiChuKhach!),
       'ghiChuKhach: trim, và bỏ giá trị sai kiểu TỪNG CÁI');
    ok(d.version === 1, 'version VẪN là 1 — hai trường mới không nâng số');
  }

  /* =============================================================================================
   * 8 · HAI HỘP THOẠI MOUNT ĐƯỢC THẬT
   * ===========================================================================================
   * Vì sao một phép thử «chỉ mount»: `tsc` xanh không chứng minh được rằng một component render
   * nổi — một primitive gọi sai prop (`<Switch checked>` thay vì `<Switch on>`), một selector
   * dựng object, một hook đặt sau `return null` đều nổ ở LƯỢT RENDER ĐẦU và không ở đâu khác.
   * Hai hộp này treo trên header, tức người dùng gặp chúng trước cả khi hiểu tính năng là gì.
   */
  nhom('8 · hai hộp thoại render được');
  {
    const React = await import('react');
    const { act } = React;
    const { createRoot } = await import('react-dom/client');
    const { GalleryDialog } = await import('../../src/components/GalleryDialog');
    const { NapLuaChonDialog } = await import('../../src/components/NapLuaChonDialog');
    const { useStore } = await import('../../src/store/useStore');

    const g: any = globalThis;
    const host = g.document.createElement('div');
    g.document.body.appendChild(host);
    const root = createRoot(host);
    /* TỪ 05/09 HAI HỘP NÀY ĐI QUA `DialogShell`, và vỏ ấy `createPortal` lên `document.body` —
       đúng thứ khiến không hộp nào bị `overflow:hidden` của panel cha cắt. Nên chữ của hộp KHÔNG
       nằm trong `host` nữa; gate đọc ở gốc thật của hộp. Phép thử không đổi nghĩa một chữ: vẫn là
       «cái người dùng nhìn thấy», chỉ là hỏi đúng chỗ nó được vẽ ra. */
    const mat = (): HTMLElement =>
      (g.document.body.querySelector('[role="dialog"][aria-modal="true"]') as HTMLElement | null) ?? host;

    let noGallery = '';
    try {
      await act(async () => { root.render(React.createElement(GalleryDialog, { onClose: () => {} })); });
    } catch (e) { noGallery = e instanceof Error ? e.message : String(e); }
    ok(noGallery === '', 'GalleryDialog render không ném', noGallery);
    ok(mat().textContent?.includes('Giao khách') === true, 'và nó hiện tiếng Việt',
       (mat().textContent ?? '').slice(0, 30));

    /* ENGINE KHÔNG CHẠY TRONG GATE ⇒ `addPhotos` đánh dấu cả 7 tấm là `unreadable` (nó thử xin
       `/thumb` và không tới được). Đó CHÍNH LÀ ca «màn hình câm» đáng sợ nhất của hộp này: bốn lô
       đếm 0, nút mờ, không một chữ nào nói tại sao. Gate ghim câu giải thích ấy phải có mặt. */
    ok((mat().textContent ?? '').includes('chưa đọc được'),
       'engine không chạy ⇒ hộp NÓI RA lý do lô rỗng, không câm (§I-9)');

    // Bỏ cờ hỏng rồi render lại: lô phải hiện đúng số tấm + MB + phút.
    await act(async () => {
      useStore.setState((s0) => {
        const photos = { ...s0.photos };
        for (const id of s0.photoIds) photos[id] = { ...photos[id]!, error: null };
        return { photos };
      });
    });
    const chip = (mat().textContent ?? '').match(/\d+ tấm · khoảng [\d.]+ MB · khoảng \d+ phút/)?.[0] ?? '';
    ok(chip.startsWith('7 tấm'), 'ảnh đọc được ⇒ chip nói đủ SỐ TẤM · MB · PHÚT', chip);

    let noNap = '';
    try {
      await act(async () => { root.render(React.createElement(NapLuaChonDialog, { onClose: () => {} })); });
    } catch (e) { noNap = e instanceof Error ? e.message : String(e); }
    ok(noNap === '', 'NapLuaChonDialog render không ném', noNap);
    ok(mat().textContent?.includes('Nạp lựa chọn của khách') === true, 'và nó hiện tiếng Việt');

    await act(async () => { root.unmount(); });
    useStore.setState({ buois: [], buoiId: null, ghiChuKhach: {} } as never);
  }

  /* =============================================================================================
   * 8b · PHẠM VI MẶC ĐỊNH (§5.1) + ESCAPE — hai lỗ của phiên 3, tái hiện ĐỎ 24/08 rồi giữ lại
   * ===========================================================================================
   * · Mặc định phải theo đủ BA nấc mà chính chú thích trong hộp hứa: đang chọn → GIỮ → cả dải.
   *   Nấc GIỮ từng bị bỏ: studio cull 300 tấm còn 80, mở «Giao khách» là hộp chỉa vào cả 300.
   * · Escape phải đóng hộp — lệ modal của cả app (BuoiChupDialog.tsx ghi thành văn), và bảng
   *   phím tắt hứa «Esc — đóng hộp thoại đang mở»; hai hộp gallery từng là hai modal DUY NHẤT
   *   không nghe Escape (tệ hơn: aria-modal đã tắt luôn mọi phím khác của app).
   */
  nhom('8b · phạm vi mặc định GIỮ + Escape đóng hộp');
  {
    const React = await import('react');
    const { act } = React;
    const { createRoot } = await import('react-dom/client');
    const { GalleryDialog } = await import('../../src/components/GalleryDialog');
    const { NapLuaChonDialog } = await import('../../src/components/NapLuaChonDialog');
    const { useStore } = await import('../../src/store/useStore');
    const g: any = globalThis;

    // Thư viện ĐÃ CULL, KHÔNG chọn tấm nào — trạng thái chuẩn sau một lượt P/X trên ảnh đang mở.
    useStore.getState().removeAllPhotos();
    useStore.getState().addPhotos(TAM_ANH);
    /* WAIT until the failed /thumb calls (the gate has no engine) have marked the photos unreadable BEFORE
       removing — removing early lets the error mark come back behind our back and the KEEP batch counts 0
       (wait for a stable state: §P-9 of `docs/BAY-CHUNG.md`). */
    for (
      let i = 0;
      i < 200 && !useStore.getState().photoIds.every((p) => useStore.getState().photos[p]?.error?.kind === 'unreadable');
      i += 1
    ) {
      await new Promise((r) => setTimeout(r, 10));
    }
    useStore.setState((s0) => {
      const photos: typeof s0.photos = { ...s0.photos };
      for (const id of s0.photoIds) photos[id] = { ...photos[id]!, error: null };
      photos[TAM_ANH[2]!] = { ...photos[TAM_ANH[2]!]!, cull: 'pick' };
      return { photos, selectedIds: [] };
    });

    const host = g.document.createElement('div');
    g.document.body.appendChild(host);
    let root = createRoot(host);
    let dongGallery = 0;
    await act(async () => {
      root.render(React.createElement(GalleryDialog, { onClose: () => { dongGallery += 1; } }));
    });
    /* Cùng lý do mục 8: hộp portal lên `body`, nên hỏi `body` chứ không hỏi `host`. */
    const daBam = () =>
      Array.from(g.document.body.querySelectorAll('button[aria-pressed="true"]')).map(
        (b) => (b as HTMLElement).textContent ?? '',
      );
    ok(daBam().some((chu) => chu.startsWith('Giữ (') || chu.startsWith('Giữ lại (')),
       'không chọn gì + có ảnh GIỮ ⇒ mặc định là lô GIỮ (bộ studio muốn giao)', daBam().join(' | '));

    await act(async () => {
      g.document.body.dispatchEvent(
        new g.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
      );
    });
    ok(dongGallery === 1, 'Escape đóng GalleryDialog (lệ modal của cả app)', String(dongGallery));
    await act(async () => { root.unmount(); });

    // Đối chứng: đang CHỌN thì lô chọn vẫn thắng nấc GIỮ. Mount MỚI — mặc định chốt lúc mở.
    useStore.setState({ selectedIds: [TAM_ANH[0]!] } as never);
    root = createRoot(host);
    await act(async () => { root.render(React.createElement(GalleryDialog, { onClose: () => {} })); });
    ok(daBam().some((chu) => chu.startsWith('Đang chọn (')),
       'đang chọn ⇒ lô CHỌN vẫn đứng trước nấc GIỮ', daBam().join(' | '));
    await act(async () => { root.unmount(); });

    // NapLuaChonDialog: cùng lệ Escape (hộp này không có pha chạy dài nên không cần chốt gì).
    let dongNap = 0;
    root = createRoot(host);
    await act(async () => {
      root.render(React.createElement(NapLuaChonDialog, { onClose: () => { dongNap += 1; } }));
    });
    await act(async () => {
      g.document.body.dispatchEvent(
        new g.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
      );
    });
    ok(dongNap === 1, 'Escape đóng NapLuaChonDialog', String(dongNap));
    await act(async () => { root.unmount(); });

    // 8c · Engine hỗ trợ `exifOut` + `lamNetXuat`: hiện bộ chọn Làm nét đầu ra (mặc định Web) và chip MB sạch.
    const oldFetch = g.fetch;
    g.fetch = async (url: string) => {
      if (String(url).includes('/health')) {
        return {
          ok: true,
          status: 200,
          text: async () => JSON.stringify({ ok: true, version: '2.1.0', features: ['kenhXuat', 'outName', 'exifOut', 'lamNetXuat'] }),
          json: async () => ({ ok: true, version: '2.1.0', features: ['kenhXuat', 'outName', 'exifOut', 'lamNetXuat'] }),
        };
      }
      throw new Error('no network');
    };
    try {
      useStore.setState({ selectedIds: [] } as never);
      root = createRoot(host);
      await act(async () => {
        root.render(React.createElement(GalleryDialog, { onClose: () => {} }));
        await new Promise((r) => setTimeout(r, 30));
      });
      const text = g.document.body.querySelector('[role="dialog"][aria-modal="true"]')?.textContent ?? '';
      ok(text.includes('Làm nét đầu ra') && daBam().includes('Web'), '8c GalleryDialog hiện bộ chọn Làm nét đầu ra mặc định Web khi engine có cờ `lamNetXuat`', daBam().join(' | '));
      const mbCleanExpected = uocTinhMb(1, 1600, true);
      ok(text.includes(`khoảng ${mbCleanExpected} MB`), '8c chip MB dùng ước tính đã gỡ MakerNote khi engine có `exifOut`', text.match(/khoảng [\d.]+ MB/)?.[0] ?? '');
      await act(async () => { root.unmount(); });
    } finally {
      g.fetch = oldFetch;
    }

    host.remove();
    useStore.setState({ buois: [], buoiId: null, ghiChuKhach: {}, selectedIds: [] } as never);
    useStore.getState().removeAllPhotos();
  }

  rmSync(thuMuc, { recursive: true, force: true });

  console.log('='.repeat(72));
  if (so === 0) {
    console.log('✗ không chạy phép thử nào — chính gate này đã hỏng');
    process.exit(1);
  }
  console.log(hong === 0 ? `✓ gallery giao khách: ${so} phép thử` : `✗ ${hong}/${so} phép thử ĐỎ`);
  process.exit(hong === 0 ? 0 : 1);
}
