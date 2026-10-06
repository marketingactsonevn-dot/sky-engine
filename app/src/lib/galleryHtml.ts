/**
 * DỰNG TRANG GIAO KHÁCH — `index.html` + `gallery.js` + `README.txt` (mục 8, phiên 3).
 *
 * ================================================================================================
 * BỐN LUẬT CỦA FILE NÀY ĐẾN TỪ MỘT PHÉP ĐO, KHÔNG PHẢI TỪ SỞ THÍCH
 * ================================================================================================
 * Đo thật 23/08 trên HAI bộ máy — Chrome (`--dump-dom`, `file://` thật) và WebKit
 * (`WKWebView.loadFileURL`, harness Swift). Kết quả trùng nhau ở cả tám phép thử, và bốn hệ quả
 * dưới đây là BẮT BUỘC: sai một cái là trang TRẮNG trên máy khách trong khi vẫn chạy ngon trên máy
 * dev (nơi có server). Đúng loại lỗi chỉ lộ ra ở nhà khách hàng.
 *
 *  1. **`fetch('data.json')` HỎNG trên `file://`** (Chrome: «Failed to fetch», WebKit: «Load
 *     failed»), `XMLHttpRequest` cũng hỏng. ⇒ dữ liệu gallery phải là `gallery.js` gán
 *     `window.__GALLERY__ = {...}`, nạp bằng `<script src>`. Ai viết `fetch` ở đây là giết cả
 *     tính năng.
 *  2. **KHÔNG `<script type="module">`** — module trên `file://` bị CORS chặn. Script CỔ ĐIỂN.
 *  3. **`<img src="anh/0001.jpg">` chạy bình thường** (ảnh không đi qua fetch) ⇒ lưới ảnh không
 *     phải làm gì đặc biệt.
 *  4. **`localStorage` chạy ở cả hai bộ máy NHƯNG phải bọc try/catch** — Safari chế độ riêng tư
 *     vẫn ném. Hỏng thì giữ trong RAM + một dòng nhắc khách đừng đóng tab trước khi bấm Xong.
 *
 * Và một thứ CHƯA chứng minh được: `<a download>` + blob trên `file://`. Vì thế trang có **BA**
 * đường trả kết quả, không chọn một: (a) tải file, (b) nút chép mã, (c) ô chữ hiện sẵn mã để bôi
 * đen chép tay. Đường (b)/(c) không bao giờ hỏng, và chúng cũng là lối thoát cho khách dùng điện
 * thoại — xem README.
 *
 * ================================================================================================
 * KHÔNG MỘT THƯ VIỆN NGOÀI NÀO
 * ================================================================================================
 * Không CDN, không font ngoài, không `<link>` ra internet. Thư mục gallery phải chạy được khi cắm
 * USB đưa tận tay khách, ở một quán cà phê không wifi. Toàn bộ CSS/JS nội tuyến hoặc nằm cạnh.
 *
 * ================================================================================================
 * HÀM THUẦN, KHÔNG DOM
 * ================================================================================================
 * File này chỉ NỐI CHUỖI. Không `document`, không `createElement` — nhờ đó gate chạy được trong
 * Node và đọc thẳng chuỗi ra, còn bản thân chuỗi thì được jsdom nạp từ `file://` để kiểm là JS
 * trong đó chạy thật.
 */

import type { GalleryDoc } from './gallery';

/* ================================================================================================
 * THOÁT CHUỖI — hai cửa, hai luật khác nhau
 * ============================================================================================== */

/** Chữ của người dùng đi vào THÂN HTML. Tên khách «An & Bình» không được thành một entity hỏng. */
function escHtml(s: string): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Bất kỳ dữ liệu nào đi vào một khối `<script>` NỘI TUYẾN.
 *
 * `JSON.stringify` thôi là CHƯA ĐỦ: một lời nhắn chứa đúng chữ `</script>` sẽ đóng thẻ script giữa
 * chừng và phần còn lại của dữ liệu đổ thẳng ra màn hình dưới dạng chữ — trang hỏng, và hỏng theo
 * kiểu người viết không bao giờ nghĩ tới khi thử với lời nhắn «Chúc mừng hai bạn». Đổi `<` thành
 * `<` là cách chuẩn: JSON hiểu, HTML parser không thấy dấu nhỏ hơn nào.
 */
function jsData(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    // U+2028/U+2029: hợp lệ trong JSON nhưng là XUỐNG DÒNG với parser JS — một lời nhắn khách dán
    // từ Word có thể chứa chúng, và khi ấy `gallery.js` thành lỗi cú pháp, trang trắng.
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

/* ================================================================================================
 * BẢN KHÁCH CỦA TÀI LIỆU — chỗ DUY NHẤT quyết định khách được biết gì
 * ============================================================================================== */

/** Đúng những trường trang web cần. KHÔNG có `photoId`, KHÔNG có `buoiId`, KHÔNG có `thuMuc`. */
export interface GalleryChoKhach {
  galleryId: string;
  tenKhach: string;
  ngayChup: string;
  loiNhan: string;
  choTaiBanNho: boolean;
  soToiDa: number | null;
  /** Băm mật khẩu (xem `bamMatKhau`) hoặc `''` = không có rèm. */
  matKhau: string;
  anh: Array<{ stt: number; file: string; w: number; h: number }>;
}

/**
 * `GalleryDoc` (studio) → `GalleryChoKhach`.
 *
 * MỘT HÀM RIÊNG, và mọi đường ghi ra đĩa đều phải đi qua nó. Nếu chỗ dựng `gallery.js` tự lấy
 * `doc.anh` rồi «nhớ bỏ photoId», thì cái «nhớ» ấy sẽ hỏng đúng vào ngày ai đó thêm một trường mới
 * vào `AnhGallery`. Ở đây hình dạng bản khách được LIỆT KÊ ra, nên một trường mới của bản studio
 * mặc định KHÔNG rò sang khách — phải cố ý thêm mới có.
 */
export function locChoKhach(doc: GalleryDoc, matKhauBam: string): GalleryChoKhach {
  return {
    galleryId: doc.galleryId,
    tenKhach: doc.tenKhach,
    ngayChup: doc.ngayChup,
    loiNhan: doc.loiNhan,
    choTaiBanNho: doc.choTaiBanNho,
    soToiDa: doc.soToiDa,
    matKhau: matKhauBam,
    anh: doc.anh
      .slice()
      .sort((a, b) => a.stt - b.stt)
      .map((a) => ({ stt: a.stt, file: a.file, w: a.w, h: a.h })),
  };
}

/** `gallery.js` — MỘT lệnh gán. Xem luật 1 ở đầu file vì sao dữ liệu không nằm trong `.json`. */
export function dungGalleryJs(khach: GalleryChoKhach): string {
  return (
    '/* SKY Engine — du lieu gallery. KHONG SUA TAY.\n' +
    '   File nay duoc nap bang <script src>, KHONG phai bang fetch: trang chay tu file://\n' +
    '   va fetch() bi chan o ca Chrome lan Safari (do that 23/08). */\n' +
    'window.__GALLERY__ = ' +
    jsData(khach) +
    ';\n'
  );
}

/* ================================================================================================
 * TRANG
 * ============================================================================================== */

/**
 * CSS nội tuyến. Ba ràng buộc:
 *   · **không font ngoài** — `system-ui` có mặt trên mọi máy khách, và một font tải về từ Google là
 *     một trang hỏng khi không có mạng;
 *   · **`color-scheme` + `prefers-color-scheme`** — khách mở máy ban đêm không bị chói;
 *   · **lưới `auto-fill minmax`** — cùng một trang chạy đúng trên màn 27" và trên iPhone dọc mà
 *     không cần một media query nào cho lưới.
 */
const CSS = `
:root{--nen:#faf9f7;--the:#fff;--muc:#1c1a17;--nhat:#6b6560;--vien:#e6e2dc;--nhan:#b08d57;--nhanMuc:#fff}
@media (prefers-color-scheme:dark){
  :root{--nen:#17161a;--the:#201f24;--muc:#f2efe9;--nhat:#a09a93;--vien:#33313a;--nhan:#c9a227;--nhanMuc:#17161a}
}
*{box-sizing:border-box}
html,body{margin:0;padding:0}
body{background:var(--nen);color:var(--muc);font:16px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;
  -webkit-text-size-adjust:100%}
header{position:sticky;top:0;z-index:5;background:var(--the);border-bottom:1px solid var(--vien);
  padding:12px 16px;display:flex;flex-wrap:wrap;gap:8px 16px;align-items:center}
h1{font-size:18px;margin:0;font-weight:600}
.ngay{color:var(--nhat);font-size:14px}
.dem{margin-left:auto;font-variant-numeric:tabular-nums;font-size:14px;color:var(--nhat)}
.dem b{color:var(--muc);font-size:16px}
button{font:inherit;cursor:pointer}
.nut{background:var(--nhan);color:var(--nhanMuc);border:0;border-radius:10px;padding:10px 16px;font-weight:600}
.nut.phu{background:transparent;color:var(--muc);border:1px solid var(--vien)}
.nut:disabled{opacity:.45;cursor:default}
.loinhan{margin:0;padding:12px 16px;color:var(--nhat);font-size:15px;max-width:70ch}
main{padding:12px 16px 96px}
#luoi{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:10px}
.o{position:relative;padding:0;border:0;background:var(--the);border-radius:12px;overflow:hidden;
  box-shadow:0 1px 2px rgba(0,0,0,.08);display:block;width:100%}
.o img{display:block;width:100%;height:auto;background:var(--vien)}
.o .stt{position:absolute;left:6px;top:6px;background:rgba(0,0,0,.55);color:#fff;font-size:12px;
  padding:1px 6px;border-radius:999px;font-variant-numeric:tabular-nums}
.o.chon{outline:3px solid var(--nhan);outline-offset:-3px}
.tick{position:absolute;right:6px;bottom:6px;width:32px;height:32px;border-radius:999px;border:0;
  background:rgba(255,255,255,.9);color:#1c1a17;font-size:17px;line-height:32px;text-align:center;padding:0}
.o.chon .tick{background:var(--nhan);color:var(--nhanMuc)}
.cochu{position:absolute;left:6px;bottom:6px;background:rgba(0,0,0,.55);color:#fff;font-size:12px;
  padding:1px 6px;border-radius:999px}
#hop{position:fixed;inset:0;z-index:20;background:rgba(0,0,0,.92);display:none;
  grid-template-rows:1fr auto;padding:8px}
#hop.mo{display:grid}
#hopAnh{min-height:0;display:flex;align-items:center;justify-content:center}
#hopAnh img{max-width:100%;max-height:100%;object-fit:contain}
#hopDuoi{color:#fff;display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:8px 4px}
#hopDuoi textarea{flex:1 1 240px;min-height:44px;border-radius:10px;border:1px solid #555;
  background:#111;color:#fff;padding:8px;font:inherit;font-size:15px}
.dieuhuong{position:absolute;top:50%;transform:translateY(-50%);background:rgba(0,0,0,.45);color:#fff;
  border:0;font-size:28px;width:48px;height:64px;border-radius:10px}
#truoc{left:8px}#sau{right:8px}
#xong{position:fixed;left:0;right:0;bottom:0;z-index:10;background:var(--the);
  border-top:1px solid var(--vien);padding:10px 16px;display:flex;gap:10px;align-items:center;
  flex-wrap:wrap;justify-content:flex-end}
#khoa{position:fixed;inset:0;z-index:30;background:var(--nen);display:none;
  flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:24px;text-align:center}
#khoa.mo{display:flex}
#khoa input{font:inherit;padding:10px 12px;border-radius:10px;border:1px solid var(--vien);
  background:var(--the);color:var(--muc);min-width:220px}
#bang{position:fixed;inset:0;z-index:25;background:rgba(0,0,0,.5);display:none;
  align-items:center;justify-content:center;padding:16px}
#bang.mo{display:flex}
.the{background:var(--the);border-radius:16px;padding:20px;max-width:560px;width:100%;
  max-height:90vh;overflow:auto}
.the h2{margin:0 0 8px;font-size:17px}
.the p{color:var(--nhat);font-size:14px;margin:8px 0}
.the textarea{width:100%;min-height:96px;font:13px/1.45 ui-monospace,SFMono-Regular,Menlo,monospace;
  border-radius:10px;border:1px solid var(--vien);background:var(--nen);color:var(--muc);padding:10px}
.hang{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}
.canhbao{background:#fff3cd;color:#5c4600;border-radius:10px;padding:8px 12px;font-size:14px;margin:8px 16px}
@media (prefers-color-scheme:dark){.canhbao{background:#3a3320;color:#f0e3b8}}
@media (max-width:520px){
  #luoi{grid-template-columns:repeat(auto-fill,minmax(110px,1fr));gap:8px}
  header{padding:10px 12px}
  h1{font-size:16px}
}
`;

/**
 * JS của trang. Viết bằng NỐI CHUỖI, không dùng template literal của JS bên trong — file này đã
 * nằm trong một template literal của TypeScript, và một `\${` lọt vào là chuỗi bị nội suy sai ngay
 * lúc build mà TypeScript không kêu một tiếng.
 *
 * Bốn hành vi mà đoạn này phải giữ đúng, cả bốn đều là hợp đồng với khách:
 *   1. tick chọn phải phản hồi TỨC THÌ (không đợi ảnh to tải xong) — khách lướt 300 tấm bằng ngón
 *      tay, một cú tick trễ 200 ms là một cú tick họ bấm lại lần nữa và hoá ra bỏ chọn;
 *   2. lựa chọn được nhớ liên tục vào localStorage, nhưng KHÔNG BAO GIỜ được ném ra ngoài (Safari
 *      riêng tư ném ngay lần `setItem` đầu);
 *   3. mã ngắn phải LUÔN hiện sẵn trong ô chữ — không phụ thuộc nút bấm, không phụ thuộc clipboard;
 *   4. đóng tab giữa chừng không mất gì: mọi thay đổi ghi ngay, không có nút «Lưu».
 */
const JS = `
(function(){
  var G = window.__GALLERY__;
  var $ = function(id){ return document.getElementById(id); };
  if(!G || !G.anh || !G.anh.length){
    $('trong').hidden = false;
    return;
  }

  /* ── THOÁT CHUỖI ──────────────────────────────────────────────────────────────────────────
     Tên file do KHÁCH ĐẶT — «An & Bình.jpg» hay tệ hơn là «"><img onerror=…>» — đi thẳng vào
     innerHTML nên PHẢI escape. Hàm này là bản runtime của escHtml ở galleryHtml.ts; cùng năm phép
     thay thế, cùng thứ tự, để phép nghịch «tên file chứa dấu ngoặc» ra cùng kết quả ở cả hai
     tầng. a.stt là Number (JSON.parse trả về Number) nên không cần escape. */
  function _e(s){
    return String(s)
      .replace(/\u0026/g,'\u0026amp;').replace(/</g,'\u0026lt;').replace(/>/g,'\u0026gt;')
      .replace(/"/g,'\u0026quot;').replace(/'/g,'\u0026#39;');
  }

  /* ── TRÍ NHỚ ─────────────────────────────────────────────────────────────────────────────
     localStorage chạy trên file:// ở cả Chrome lẫn WebKit (đo 23/08), nhưng Safari CHẾ ĐỘ RIÊNG
     TƯ vẫn ném ngay lần setItem đầu tiên. Hỏng thì giữ trong RAM và NÓI RA — im lặng ở đây nghĩa
     là khách chọn 80 tấm, đóng nhầm tab, mất sạch, và không hiểu vì sao. */
  var KHOA = 'sky-gallery-' + G.galleryId;
  var nhoDuoc = true;
  function doc(){
    try { var s = localStorage.getItem(KHOA); return s ? JSON.parse(s) : null; }
    catch(e){ nhoDuoc = false; return null; }
  }
  function ghi(){
    try { localStorage.setItem(KHOA, JSON.stringify({ chon: chon, ghiChu: ghiChu })); }
    catch(e){ if(nhoDuoc){ nhoDuoc = false; $('canhbao').hidden = false; } }
  }

  var cu = doc() || {};
  var chon = Array.isArray(cu.chon) ? cu.chon.slice() : [];
  var ghiChu = (cu.ghiChu && typeof cu.ghiChu === 'object') ? cu.ghiChu : {};
  if(!nhoDuoc) $('canhbao').hidden = false;

  var soAnh = G.anh.length;
  var chiSo = {};
  for(var i=0;i<G.anh.length;i++) chiSo[G.anh[i].stt] = i;

  function daChon(stt){ return chon.indexOf(stt) >= 0; }

  /* ── LƯỚI ────────────────────────────────────────────────────────────────────────────────
     Dựng MỘT LẦN bằng chuỗi HTML rồi gắn một handler duy nhất trên lưới (uỷ quyền sự kiện):
     300 phần tử × 2 listener là 600 listener trên một trang khách có thể đang chạy bằng iPhone
     đời cũ. Một handler đọc data-stt thì rẻ bằng không.
     width/height trên <img> là để trình duyệt chừa ĐÚNG chỗ trước khi ảnh về — thiếu nó thì lưới
     nhảy loạn suốt lúc cuộn, và cú tick của khách rơi vào tấm bên cạnh. */
  var html = [];
  for(var k=0;k<G.anh.length;k++){
    var a = G.anh[k];
    var fe = _e(a.file);
    html.push(
      '<button class="o" type="button" data-stt="' + a.stt + '">' +
        '<img loading="lazy" decoding="async" alt="' + a.stt + '" src="thumb/' + fe + '"' +
          (a.w && a.h ? ' width="' + a.w + '" height="' + a.h + '"' : '') + '>' +
        '<span class="stt">' + a.stt + '</span>' +
        '<span class="cochu" data-chu="' + a.stt + '" hidden>ghi chú</span>' +
        '<span class="tick">✓</span>' +
      '</button>'
    );
  }
  var luoi = $('luoi');
  luoi.innerHTML = html.join('');

  function oCua(stt){ return luoi.querySelector('.o[data-stt="' + stt + '"]'); }

  function veMotO(stt){
    var el = oCua(stt);
    if(!el) return;
    if(daChon(stt)) el.classList.add('chon'); else el.classList.remove('chon');
    var c = el.querySelector('[data-chu]');
    if(c) c.hidden = !(ghiChu[stt] && String(ghiChu[stt]).trim());
  }

  function veDem(){
    $('dem').innerHTML = 'Đã chọn <b>' + chon.length + '</b> / ' + soAnh +
      (G.soToiDa ? ' (tối đa ' + G.soToiDa + ')' : '');
    $('nutXong').disabled = false;
  }

  function datChon(stt, bat){
    var at = chon.indexOf(stt);
    if(bat && at < 0){
      if(G.soToiDa && chon.length >= G.soToiDa){
        alert('Anh/chị đã chọn đủ ' + G.soToiDa + ' tấm. Bỏ bớt một tấm rồi chọn tấm này nhé.');
        return;
      }
      chon.push(stt);
    } else if(!bat && at >= 0){
      chon.splice(at,1);
    } else { return; }
    chon.sort(function(x,y){ return x-y; });
    veMotO(stt); veDem(); ghi(); veMaNgan();
  }

  luoi.addEventListener('click', function(ev){
    var el = ev.target;
    while(el && el !== luoi && !el.classList.contains('o')) el = el.parentNode;
    if(!el || el === luoi) return;
    var stt = parseInt(el.getAttribute('data-stt'), 10);
    /* Bấm vào dấu ✓ = chọn nhanh; bấm vào ảnh = xem to. Hai việc khác nhau trên cùng một ô, và
       khách nào cũng đoán ra được mà không cần hướng dẫn. */
    if(ev.target && ev.target.classList && ev.target.classList.contains('tick')){
      datChon(stt, !daChon(stt));
    } else {
      moHop(stt);
    }
  });

  /* ── XEM TO ──────────────────────────────────────────────────────────────────────────── */
  var sttDangXem = null;
  function moHop(stt){
    sttDangXem = stt;
    var a = G.anh[chiSo[stt]];
    if(!a) return;
    $('hopImg').src = 'anh/' + a.file;
    $('hopImg').alt = 'Ảnh ' + stt;
    $('hopSo').textContent = stt + ' / ' + soAnh;
    $('hopChu').value = ghiChu[stt] || '';
    $('hop').classList.add('mo');
    veNutGiu();
    var tai = $('hopTai');
    if(tai){ tai.href = 'anh/' + a.file; tai.setAttribute('download', a.file); }
    document.body.style.overflow = 'hidden';
  }
  function dongHop(){
    $('hop').classList.remove('mo');
    $('hopImg').removeAttribute('src');
    document.body.style.overflow = '';
    sttDangXem = null;
  }
  function veNutGiu(){
    var b = $('hopGiu');
    var co = daChon(sttDangXem);
    b.textContent = co ? '✓ Đang giữ' : 'Giữ tấm này';
    b.className = co ? 'nut' : 'nut phu';
  }
  function buoc(d){
    if(sttDangXem === null) return;
    var at = chiSo[sttDangXem];
    var moi = G.anh[at + d];
    if(moi) moHop(moi.stt);
  }
  $('hopGiu').addEventListener('click', function(){
    datChon(sttDangXem, !daChon(sttDangXem));
    veNutGiu();
  });
  $('hopChu').addEventListener('input', function(){
    var v = this.value;
    if(v && v.trim()) ghiChu[sttDangXem] = v.slice(0,500); else delete ghiChu[sttDangXem];
    veMotO(sttDangXem); ghi();
  });
  $('truoc').addEventListener('click', function(){ buoc(-1); });
  $('sau').addEventListener('click', function(){ buoc(1); });
  $('hopDong').addEventListener('click', dongHop);
  document.addEventListener('keydown', function(ev){
    if($('bang').classList.contains('mo') && ev.key === 'Escape'){ $('bang').classList.remove('mo'); return; }
    if(!$('hop').classList.contains('mo')) return;
    if(ev.target && (ev.target.tagName === 'TEXTAREA' || ev.target.tagName === 'INPUT')){
      if(ev.key === 'Escape') ev.target.blur();
      return;
    }
    if(ev.key === 'Escape') dongHop();
    else if(ev.key === 'ArrowLeft') buoc(-1);
    else if(ev.key === 'ArrowRight') buoc(1);
    else if(ev.key === ' '){ ev.preventDefault(); datChon(sttDangXem, !daChon(sttDangXem)); veNutGiu(); }
  });

  /* ── XONG: BA ĐƯỜNG TRẢ ───────────────────────────────────────────────────────────────────
     (a) tải file .json — đường đẹp nhất NHƯNG chưa chứng minh được trên file://;
     (b) nút chép mã — clipboard API có mặt ở cả hai bộ máy, và còn một đường lui execCommand;
     (c) ô chữ hiện sẵn mã — không phụ thuộc thứ gì cả, khách bôi đen chép tay là xong.
     Ba đường cùng lúc, không phải ba lựa chọn: khách bấm được cái nào thì bấm. */
  function maNgan(){
    var d = [], i = 0;
    while(i < chon.length){
      var dau = chon[i], cuoi = dau;
      while(i + 1 < chon.length && chon[i+1] === cuoi + 1){ i++; cuoi = chon[i]; }
      d.push(dau === cuoi ? String(dau) : (dau + '-' + cuoi));
      i++;
    }
    return 'SKY1:' + G.galleryId.slice(0,6) + ':' + d.join(',');
  }
  function veMaNgan(){
    var o = $('maNgan');
    if(o) o.value = maNgan();
  }
  function noiDungFile(){
    return JSON.stringify({
      format: 'sky-chon', version: 1, galleryId: G.galleryId,
      guiLuc: new Date().toISOString(), chon: chon, ghiChu: ghiChu
    }, null, 1);
  }
  /* MOT CUA SAU CO CHU DICH, va no co hai cong dung that:
     - BO KIEM (scripts/retouch/check-gallery.ts) nap trang nay bang jsdom tu file:// roi bam
       that; no can doc duoc noi dung file ma nut Tai se ghi ra, ma <a download> thi khong kiem
       duoc o dau ca (xem khoi dau galleryHtml.ts);
     - HO TRO KHACH: may khach chan tai file thi bao ho mo Console go __SKY_CHON__() roi chep
       ca doan - duong thu tu, khong can nut nao.
     Khong lo gi them: noi dung nay chinh la thu nut Tai ghi ra. */
  window.__SKY_CHON__ = noiDungFile;
  $('nutXong').addEventListener('click', function(){
    veMaNgan();
    var soChu = 0; for(var k in ghiChu){ if(ghiChu[k]) soChu++; }
    $('tomTat').textContent = 'Anh/chị đã chọn ' + chon.length + ' tấm' +
      (soChu ? ' và ghi chú ' + soChu + ' tấm.' : '.');
    $('nhacGhiChu').hidden = soChu === 0;
    $('bang').classList.add('mo');
  });
  $('bangDong').addEventListener('click', function(){ $('bang').classList.remove('mo'); });

  $('nutChep').addEventListener('click', function(){
    var o = $('maNgan');
    o.focus(); o.select();
    var xong = function(){ $('nutChep').textContent = '✓ Đã chép'; setTimeout(function(){
      $('nutChep').textContent = 'Chép mã'; }, 1800); };
    if(navigator.clipboard && navigator.clipboard.writeText){
      navigator.clipboard.writeText(o.value).then(xong, function(){
        /* Clipboard API từ chối (một số bản WebKit đòi cử chỉ người dùng «tươi» hơn) — rơi về
           execCommand trên vùng chữ ĐÃ bôi đen. Đường này cũ nhưng không bao giờ hỏng. */
        try { document.execCommand('copy'); xong(); } catch(e){}
      });
    } else {
      try { document.execCommand('copy'); xong(); } catch(e){}
    }
  });

  $('nutTai').addEventListener('click', function(){
    var ten = 'lua-chon-' + (G.tenKhach ? G.tenKhach.replace(/[^\\p{L}\\p{N} _-]/gu,'').trim().replace(/\\s+/g,'-') : 'gallery') + '.json';
    try {
      var blob = new Blob([noiDungFile()], { type: 'application/json' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url; a.download = ten;
      document.body.appendChild(a);
      a.click();
      setTimeout(function(){ URL.revokeObjectURL(url); a.parentNode.removeChild(a); }, 1000);
    } catch(e){
      alert('Máy này không cho trang tự tải file xuống. Anh/chị dùng nút «Chép mã» bên cạnh nhé — nội dung giống hệt.');
    }
  });

  /* ── RÈM MẬT KHẨU ────────────────────────────────────────────────────────────────────────
     FNV-1a 32-bit, y hệt bản TypeScript ở lib/gallery.ts (bamMatKhau). Hai bản phải cho cùng
     kết quả nên cả hai đều phải đơn giản đến mức chép tay không sai được.
     ĐÂY LÀ MỘT TẤM RÈM, KHÔNG PHẢI MỘT CÁI KHOÁ — ảnh vẫn nằm trong thư mục anh/, ai mở Finder
     cũng thấy. README nói thẳng điều đó, và hộp thoại bên app cũng vậy. */
  function bam(mk){
    var s = mk + '::' + G.galleryId, h = 0x811c9dc5;
    for(var i=0;i<s.length;i++){ h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
    return (h >>> 0).toString(16);
  }
  function moKhoa(){
    $('khoa').classList.remove('mo');
    document.body.style.overflow = '';
    try { sessionStorage.setItem(KHOA + '-mo', '1'); } catch(e){}
  }
  if(G.matKhau){
    var daMo = false;
    try { daMo = sessionStorage.getItem(KHOA + '-mo') === '1'; } catch(e){}
    if(!daMo){
      $('khoa').classList.add('mo');
      document.body.style.overflow = 'hidden';
      $('khoaNut').addEventListener('click', function(){
        var mk = $('khoaO').value || '';
        // padStart không có trên Safari rất cũ; tự đệm để phép so không lệch vì một số 0 đầu.
        var b = bam(mk); while(b.length < 8) b = '0' + b;
        if(b === G.matKhau) moKhoa();
        else { $('khoaLoi').hidden = false; $('khoaO').select(); }
      });
      $('khoaO').addEventListener('keydown', function(ev){ if(ev.key === 'Enter') $('khoaNut').click(); });
    }
  }

  /* Vẽ trạng thái đã nhớ từ lần trước — cuối cùng, sau khi mọi handler đã sẵn sàng. */
  for(var j=0;j<G.anh.length;j++) veMotO(G.anh[j].stt);
  veDem();
  veMaNgan();
})();
`;

export interface GalleryHtmlOptions {
  /** Bản đã lọc — người gọi phải đi qua `locChoKhach`, không tự dựng. */
  khach: GalleryChoKhach;
}

/**
 * `index.html` đầy đủ. Một file, một `<script src="gallery.js">` cho dữ liệu, một `<script>` nội
 * tuyến cho hành vi — đúng hai thẻ script, cả hai đều CỔ ĐIỂN (xem luật 2 đầu file).
 */
export function dungGalleryHtml(opts: GalleryHtmlOptions): string {
  const k = opts.khach;
  const tieuDe = k.tenKhach ? `Ảnh của ${k.tenKhach}` : 'Ảnh chọn';
  return `<!doctype html>
<html lang="vi">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="color-scheme" content="light dark">
<title>${escHtml(tieuDe)}</title>
<style>${CSS}</style>
</head>
<body>

<div id="khoa">
  <h1>${escHtml(tieuDe)}</h1>
  <p>Nhập mật khẩu studio đã gửi cho anh/chị.</p>
  <input id="khoaO" type="password" autocomplete="off" aria-label="Mật khẩu">
  <p id="khoaLoi" hidden style="color:#c0392b">Mật khẩu chưa đúng.</p>
  <button class="nut" id="khoaNut" type="button">Mở</button>
</div>

<header>
  <h1>${escHtml(tieuDe)}</h1>
  ${k.ngayChup ? `<span class="ngay">${escHtml(k.ngayChup)}</span>` : ''}
  <span class="dem" id="dem"></span>
</header>

${k.loiNhan ? `<p class="loinhan">${escHtml(k.loiNhan)}</p>` : ''}

<p class="canhbao" id="canhbao" hidden>
  Trình duyệt này không cho trang ghi nhớ lựa chọn. Anh/chị đừng đóng tab trước khi bấm
  «Xong — gửi lựa chọn» nhé.
</p>

<p class="loinhan" id="trong" hidden>Gallery này chưa có ảnh nào.</p>

<main>
  <div id="luoi"></div>
</main>

<div id="xong">
  <span class="ngay">Bấm vào ảnh để xem to · bấm dấu ✓ để giữ nhanh</span>
  <button class="nut" id="nutXong" type="button">Xong — gửi lựa chọn</button>
</div>

<div id="hop">
  <div id="hopAnh">
    <img id="hopImg" alt="">
    <button class="dieuhuong" id="truoc" type="button" aria-label="Ảnh trước">‹</button>
    <button class="dieuhuong" id="sau" type="button" aria-label="Ảnh sau">›</button>
  </div>
  <div id="hopDuoi">
    <span id="hopSo"></span>
    <button class="nut phu" id="hopGiu" type="button">Giữ tấm này</button>
    <textarea id="hopChu" placeholder="Ghi chú cho tấm này (ví dụ: sáng hơn một chút)"></textarea>
    ${k.choTaiBanNho ? '<a class="nut phu" id="hopTai" href="#" download>Tải ảnh này</a>' : ''}
    <button class="nut phu" id="hopDong" type="button">Đóng</button>
  </div>
</div>

<div id="bang">
  <div class="the">
    <h2>Gửi lựa chọn về cho studio</h2>
    <p id="tomTat"></p>
    <p>Có ba cách, anh/chị dùng cách nào tiện nhất — nội dung như nhau:</p>
    <div class="hang">
      <button class="nut" id="nutChep" type="button">Chép mã</button>
      <button class="nut phu" id="nutTai" type="button">Tải file lựa chọn</button>
    </div>
    <p>1. Bấm «Chép mã» rồi dán vào Zalo gửi studio. 2. Hoặc bôi đen dòng dưới đây và chép tay.
       3. Hoặc bấm «Tải file lựa chọn» rồi gửi file đó.</p>
    <textarea id="maNgan" readonly spellcheck="false" aria-label="Mã lựa chọn"></textarea>
    <p id="nhacGhiChu" hidden><b>Lưu ý:</b> mã ngắn chỉ mang danh sách ảnh, KHÔNG mang ghi chú.
       Anh/chị có ghi chú thì gửi thêm bằng «Tải file lựa chọn», hoặc nhắn trực tiếp cho studio.</p>
    <div class="hang">
      <button class="nut phu" id="bangDong" type="button">Quay lại chọn tiếp</button>
    </div>
  </div>
</div>

<script src="gallery.js"></script>
<script>${JS}</script>
</body>
</html>
`;
}

/**
 * `README.txt` đặt cạnh `index.html`.
 *
 * VÌ SAO BẮT BUỘC PHẢI CÓ, và vì sao nó nói thẳng chuyện điện thoại: rủi ro lớn nhất của cả tính
 * năng là khách nhận zip qua Zalo trên iPhone, giải nén trong Files rồi bấm `index.html` — thường
 * rơi vào Quick Look, không đảm bảo chạy JS và không có chỗ tải file kết quả về. Hợp đồng của tính
 * năng này là **gallery giao cho MÁY TÍNH**; hứa hơn thế là hứa một thứ chưa đo được.
 */
export function dungReadme(doc: GalleryDoc, coMatKhau: boolean): string {
  const dong = [
    'ALBUM CHON ANH — ' + (doc.tenKhach || 'khach') + (doc.ngayChup ? ' — ' + doc.ngayChup : ''),
    '',
    'CACH MO',
    '  1. Giai nen ca thu muc nay ra mot cho (Desktop chang han) — dung mo thang trong file zip.',
    '  2. Bam dup vao "index.html". Trang se mo bang trinh duyet.',
    '  3. Bam vao anh de xem to, bam dau ✓ de giu tam do.',
    '  4. Chon xong bam "Xong — gui lua chon", roi lam theo mot trong ba cach tren man hinh.',
    '',
    'NEN DUNG MAY TINH',
    '  Trang nay lam cho MAY TINH (Windows/macOS, Chrome hoac Safari deu chay).',
    '  Tren dien thoai, mo file HTML tu trong Files/Zalo thuong roi vao che do xem nhanh —',
    '  co the khong bam chon duoc va khong tai file ket qua ve duoc. Neu buoc phai dung dien',
    '  thoai: chon anh xong bam "Chep ma" roi dan vao Zalo gui studio — cach do luon chay.',
    '',
    'MA NGAN LA GI',
    '  Mot dong chu kieu  SKY1:xxxxxx:3-7,12,20-31  — do la danh sach so thu tu anh da chon.',
    '  Studio dan dong do vao phan mem la ra dung nhung tam anh nay.',
    '  Ma ngan KHONG mang ghi chu; muon gui ghi chu thi dung nut "Tai file lua chon".',
    '',
    'THU MUC NAY CO GI',
    '  index.html   trang de chon anh',
    '  gallery.js   danh sach anh (khong sua tay)',
    '  anh/         anh xem to',
    '  thumb/       anh nho cho luoi',
  ];
  if (coMatKhau) {
    dong.push(
      '',
      'MAT KHAU',
      '  Trang co hoi mat khau truoc khi hien anh. Day chi la mot tam rem cho nguoi mo nham,',
      '  KHONG phai ma hoa: file anh van nam trong thu muc anh/ va ai mo thu muc cung thay.',
    );
  }
  dong.push('', 'Tao boi SKY Engine.', '');
  return dong.join('\n');
}
