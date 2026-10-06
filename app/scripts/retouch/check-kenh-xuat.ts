/**
 * GATE KHUÔN XUẤT THEO KÊNH (P2-A, 23/08).
 *
 *   npx tsx scripts/retouch/check-kenh-xuat.ts
 *
 * =================================================================================================
 * BA THỨ ĐƯỢC CANH, VÀ CẢ BA ĐỀU HỎNG IM LẶNG NẾU KHÔNG CÓ MÁY CANH
 * =================================================================================================
 *
 * 1. `khoKenh()` PHẢI TRÙNG TỪNG PHÉP LÀM TRÒN VỚI `_ep_ti_le` + `_fit_export` BÊN ENGINE.
 *    Hai bản là chủ đích (app phải nói TRƯỚC khổ file, mà app không chạy được Python), nhưng
 *    lệch một pixel là `design.load_layer` NÉM LỖI giữa lô — nó từ chối khi tỉ lệ khung lệch
 *    quá 0,5% thay vì kéo méo. Bộ kiểm chép công thức engine ở đây làm BÊN THỨ BA: nó phải
 *    khớp cả hai, nên sửa một bên là đỏ.
 *
 * 2. `locKhuonXuat()` — MỘT BẢN GHI HỎNG KHÔNG ĐƯỢC KÉO CẢ KHO XUỐNG. Kho sống ở localStorage
 *    của người dùng, đi qua các bản app, và tay người có thể sửa. Một `JSON.parse` thành công
 *    với hình sai mà làm hộp thoại Xuất trắng là mất cả tính năng vì một dòng rác.
 *
 * 3. `locThuMucCon()` — không `/`, không `..`. Engine kiểm lại lần hai ở `_jobs_post`, nhưng
 *    app phải lọc để người dùng THẤY ngay lúc gõ, chứ không phải nhận 400 sau khi bấm Xuất.
 *
 * Đối chứng âm: bộ này chạy 0 phép thử thì chính nó đã hỏng → đỏ.
 */
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  gopWatermark,
  khoKenh,
  kenhMoi,
  khoMacDinh,
  laMacDinh,
  locKhuonXuat,
  locThuMucCon,
  tenTiLe,
  type Kenh,
} from '../../src/lib/khuonXuat';
import type { DesignDoc, DesignLayer } from '../../src/lib/design';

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
 * 1 · `khoKenh` ↔ ENGINE
 * =============================================================================================== */

/**
 * BẢN CHÉP TAY của `_ep_ti_le` + `_fit_export` (engine/retouch/pipeline.py). Chép chứ không
 * import: đây là bên thứ ba, và một bên thứ ba gọi lại chính bên bị kiểm thì không kiểm gì cả.
 */
function engineKho(
  w: number,
  h: number,
  tiLe: number | null,
  kieuVua: 'cat' | 'vien',
  canhDai: number | null,
): { w: number; h: number } {
  // Python `round()` là làm tròn NGÂN HÀNG (0,5 → số chẵn); JS `Math.round` làm tròn LÊN.
  // Chúng chỉ khác nhau đúng ở .5 — và ở đó thì một pixel lệch vẫn nằm xa dưới ngưỡng 0,5%
  // của `load_layer`. Ghi ra đây để người sau không đi tìm một con ma.
  const r = (x: number) => Math.max(1, Math.round(x));
  let cw = r(w);
  let ch = r(h);
  if (tiLe !== null && tiLe > 0) {
    const cur = cw / ch;
    if (kieuVua === 'cat') {
      if (cur > tiLe) cw = r(ch * tiLe);
      else ch = r(cw / tiLe);
    } else if (cur > tiLe) {
      ch = r(cw / tiLe);
    } else {
      cw = r(ch * tiLe);
    }
  }
  if (canhDai !== null && canhDai > 0 && Math.max(cw, ch) > canhDai) {
    const k = canhDai / Math.max(cw, ch);
    cw = r(cw * k);
    ch = r(ch * k);
  }
  return { w: cw, h: ch };
}

function kenh(p: Partial<Kenh>): Kenh {
  return {
    id: 'k',
    ten: 'k',
    canhDai: null,
    tiLe: null,
    kieuVua: 'cat',
    dinhDang: 'jpg',
    chatLuong: 92,
    jpegChroma: null,
    exifOut: 'copy',
    thuMucCon: '',
    watermark: null,
    ...p,
  };
}

nhom('khoKenh() ↔ công thức engine');
{
  // Khung nguồn: dọc, ngang, vuông, và một khung lẻ để bắt phép làm tròn.
  const khung: Array<[number, number]> = [
    [5464, 8192], [8192, 5464], [4000, 4000], [3007, 1993], [1080, 1920], [17, 11],
  ];
  const kenhs: Array<[number | null, 'cat' | 'vien', number | null]> = [
    [null, 'cat', 2048], [null, 'cat', null],
    [0.8, 'cat', 2048], [0.8, 'vien', 2048],
    [9 / 16, 'cat', 1920], [9 / 16, 'vien', 1920],
    [2 / 3, 'cat', 5315], [1, 'cat', 1080], [1, 'vien', 1080],
    [1.5, 'cat', null], [1.5, 'vien', null],
  ];
  let lech = 0;
  let mau = '';
  for (const [w, h] of khung) {
    for (const [tiLe, kieuVua, canhDai] of kenhs) {
      const a = khoKenh(w, h, kenh({ tiLe, kieuVua, canhDai }));
      const b = engineKho(w, h, tiLe, kieuVua, canhDai);
      if (a.w !== b.w || a.h !== b.h) {
        lech += 1;
        if (!mau) mau = `${w}×${h} · tỉ lệ ${tiLe} ${kieuVua} ${canhDai}: app ${a.w}×${a.h} ≠ ${b.w}×${b.h}`;
      }
    }
  }
  ok(lech === 0, `${khung.length * kenhs.length} tổ hợp khung × kênh khớp engine`, mau);

  // Không PHÓNG TO: ảnh nhỏ hơn khổ đích phải giữ nguyên — cùng luật `_fit_export`.
  const nho = khoKenh(800, 600, kenh({ canhDai: 4000 }));
  ok(nho.w === 800 && nho.h === 600, 'ảnh nhỏ hơn khổ đích KHÔNG bị phóng to', `${nho.w}×${nho.h}`);

  // CẮT thì mất pixel, VIỀN thì không — đây là toàn bộ khác biệt giữa hai kiểu vừa khung.
  const cat = khoKenh(3000, 2000, kenh({ tiLe: 1, kieuVua: 'cat' }));
  const vien = khoKenh(3000, 2000, kenh({ tiLe: 1, kieuVua: 'vien' }));
  ok(cat.w === 2000 && cat.h === 2000, 'cắt 1:1 từ 3000×2000 ⇒ 2000×2000', `${cat.w}×${cat.h}`);
  ok(vien.w === 3000 && vien.h === 3000, 'viền 1:1 từ 3000×2000 ⇒ 3000×3000', `${vien.w}×${vien.h}`);

  // Thứ tự KHÔNG đảo được: ép tỉ lệ TRƯỚC, thu cạnh dài SAU. Đảo lại thì 9:16 của một ảnh
  // ngang ra 1920×1080 (thu trước) thay vì 1080×1920 — sai hẳn khung, đúng cạnh dài.
  const story = khoKenh(6000, 4000, kenh({ tiLe: 9 / 16, kieuVua: 'cat', canhDai: 1920 }));
  ok(story.h === 1920 && story.w === 1080, 'ép tỉ lệ TRƯỚC rồi mới thu cạnh dài',
     `${story.w}×${story.h}`);
}

/* =================================================================================================
 * 2 · `locKhuonXuat` — một bản ghi hỏng không kéo cả kho xuống
 * =============================================================================================== */

nhom('locKhuonXuat() — kho hỏng vẫn dùng được');
{
  const mac = khoMacDinh();
  ok(mac.kenh.length === 5 && mac.khuon.length === 3,
     'bộ dựng sẵn: 5 kênh · 3 khuôn', `${mac.kenh.length}/${mac.khuon.length}`);
  ok(mac.kenh.every((k) => laMacDinh(k.id)) && mac.khuon.every((k) => laMacDinh(k.id)),
     'mọi id dựng sẵn mang tiền tố mac-dinh:');
  ok(mac.khuon.every((k) => !k.suaDuoc), 'khuôn dựng sẵn không sửa trực tiếp được');

  ok(locKhuonXuat(null).khuon.length === 3, 'kho rỗng/null ⇒ vẫn có bộ dựng sẵn');
  ok(locKhuonXuat('rác').khuon.length === 3, 'kho là chuỗi rác ⇒ vẫn có bộ dựng sẵn');

  const banGhi = {
    kenh: [
      null,                                            // rác
      { ten: 'không id' },                             // thiếu id ⇒ bỏ (không ai trỏ tới được)
      { id: 'k1', ten: 'Tốt', canhDai: 2048, tiLe: 0.8, kieuVua: 'cat', dinhDang: 'jpg',
        chatLuong: 90, jpegChroma: '444', thuMucCon: 'Web', watermark: null },
      { id: 'k2', canhDai: 'to', tiLe: -3, kieuVua: 'xiên', dinhDang: 'gif',
        chatLuong: 9999, jpegChroma: 'xx', thuMucCon: '../../etc', watermark: 5 },
    ],
    khuon: [
      { id: 'kx1', ten: 'Của tôi', kenhIds: ['k1', 'k2'], suaDuoc: false, taoLuc: 1 },
      { ten: 'không id' },
    ],
  };
  const kho = locKhuonXuat(banGhi);
  const k1 = kho.kenh.find((x) => x.id === 'k1');
  const k2 = kho.kenh.find((x) => x.id === 'k2');
  ok(!!k1 && !!k2, 'hai bản ghi có id sống sót, hai bản rác bị bỏ',
     `${kho.kenh.length - 5} kênh người dùng`);
  ok(k1?.chatLuong === 90 && k1?.jpegChroma === '444' && k1?.thuMucCon === 'Web',
     'bản ghi TỐT đi qua nguyên vẹn');
  ok(k2?.canhDai === null && k2?.tiLe === null && k2?.kieuVua === 'cat',
     'trường sai kiểu rơi về mặc định của RIÊNG nó, không kéo cả kênh');
  ok(k2?.dinhDang === 'jpg' && k2?.chatLuong === 100 && k2?.jpegChroma === null,
     'định dạng lạ ⇒ jpg · chất lượng bị kẹp về 100 · chroma lạ ⇒ null',
     `${k2?.dinhDang}/${k2?.chatLuong}`);
  ok(k2?.thuMucCon === 'etc' || k2?.thuMucCon === '',
     'thư mục con «../../etc» không còn đường trèo', JSON.stringify(k2?.thuMucCon));
  ok(k2?.watermark === null, 'watermark không phải doc ⇒ null');
  /* MŨI X (23/08) — MẶC ĐỊNH CỦA `exifOut` LÀ MỘT QUYẾT ĐỊNH, KHÔNG PHẢI MỘT CHI TIẾT.
     Kênh NGƯỜI DÙNG đã ghi trước mũi X không có trường này: nó phải về `copy` (hành vi cũ),
     vì một bản nâng cấp app không được lặng lẽ đổi nội dung file mà kênh ấy vẫn ghi ra. Kênh
     DỰNG SẴN thì ngược lại — bốn kênh web/social đi `sach` (ảnh rời khỏi studio), kênh In giữ
     `copy` (thợ lab đọc thông số chụp để căn màu). Đảo hai mặc định này là hoặc rò thông tin
     máy ảnh cho cả bộ giao khách, hoặc lấy mất công cụ làm việc của nhà in. */
  ok(k1?.exifOut === 'copy' && k2?.exifOut === 'copy',
     'bản ghi CŨ (thiếu exifOut) ⇒ copy — không đổi ngầm thứ kênh cũ vẫn ghi ra');
  {
    const co = locKhuonXuat({ kenh: [{ id: 'k3', exifOut: 'strip' }, { id: 'k4', exifOut: 'xx' }] });
    ok(co.kenh.find((x) => x.id === 'k3')?.exifOut === 'strip', 'exifOut hợp lệ đi qua nguyên vẹn');
    ok(co.kenh.find((x) => x.id === 'k4')?.exifOut === 'copy', 'exifOut lạ ⇒ copy, không phải strip');
  }
  {
    const web = mac.kenh.filter((k) => k.thuMucCon !== 'In 30x45');
    const inAnh = mac.kenh.find((k) => k.thuMucCon === 'In 30x45');
    ok(web.length === 4 && web.every((k) => k.exifOut === 'sach'),
       'bốn kênh web/social dựng sẵn mặc định «sach»',
       web.map((k) => `${k.ten}:${k.exifOut}`).join(' · '));
    ok(inAnh?.exifOut === 'copy', 'kênh IN dựng sẵn giữ «copy» — thợ lab cần thông số chụp');
    ok(kenhMoi('Kênh mới').exifOut === 'sach',
       'kênh MỚI người dùng dựng mặc định «sach» (một kênh mới là một kênh giao đi)');
  }
  ok(kho.khuon.find((x) => x.id === 'kx1')?.suaDuoc === true,
     'khuôn NGƯỜI DÙNG luôn sửa được (một khuôn không xoá nổi là một khuôn kẹt)');
  ok(kho.khuon.filter((x) => laMacDinh(x.id)).length === 3,
     'bộ dựng sẵn vẫn nguyên bên cạnh khuôn người dùng');
}

/* =================================================================================================
 * 3 · `locThuMucCon` — một tầng, không trèo
 * =============================================================================================== */

nhom('locThuMucCon() — một tầng, không trèo ra ngoài');
{
  const ca: Array<[string, (s: string) => boolean]> = [
    ['Web', (s) => s === 'Web'],
    ['In 30x45', (s) => s === 'In 30x45'],
    ['Web/2048', (s) => !s.includes('/')],
    ['../../etc', (s) => !s.includes('/') && s !== '..'],
    ['..', (s) => s === ''],
    ['.', (s) => s === ''],
    ['.hidden', (s) => !s.startsWith('.')],
    ['a\\b', (s) => !s.includes('\\')],
    ['   ', (s) => s === ''],
  ];
  for (const [vao, dung] of ca) {
    const ra = locThuMucCon(vao);
    ok(dung(ra), `«${vao}» ⇒ «${ra}»`);
  }
}

/* =================================================================================================
 * 4 · `gopWatermark` — layer kênh nằm TRÊN, id không đụng nhau
 * =============================================================================================== */

nhom('gopWatermark() — kênh nằm trên ảnh, id không đụng');
{
  const lop = (id: string): DesignLayer =>
    ({ id, name: id, kind: 'text', content: id, visible: true } as unknown as DesignLayer);
  const docAnh: DesignDoc = { layers: [lop('a'), lop('trung')] };
  const docKenh: DesignDoc = { layers: [lop('trung'), lop('b')] };

  const gop = gopWatermark(docAnh, docKenh);
  ok(gop !== null && gop.layers.length === 4, 'bốn layer đi vào bản gộp',
     String(gop?.layers.length));
  ok(new Set(gop!.layers.map((l) => l.id)).size === 4,
     'id KHÔNG đụng nhau sau khi gộp (một id trùng là một layer biến mất trong im lặng)',
     gop!.layers.map((l) => l.id).join(','));
  ok(gop!.layers[0]!.id === 'a' && gop!.layers[3]!.id === 'kx:b',
     'layer của KÊNH nằm TRÊN layer của ảnh (layers[0] là dưới cùng)');

  ok(gopWatermark(null, null) === null, 'hai doc rỗng ⇒ null (không dựng lớp nào)');
  ok(gopWatermark(docAnh, null) === docAnh,
     'kênh không watermark ⇒ trả THẲNG doc của ảnh, không nhân bản vô ích');
  const chiKenh = gopWatermark(null, docKenh);
  ok(chiKenh !== null && chiKenh.layers.length === 2 && chiKenh.layers.every((l) => l.id.startsWith('kx:')),
     'ảnh không design ⇒ chỉ layer kênh, vẫn đổi tên id');
}

nhom('tenTiLe() — khoá tiếng Anh, KHÔNG phải câu tiếng Việt cứng');
{
  ok(tenTiLe(null) === 'Keep the frame', 'null ⇒ khoá «Keep the frame»', tenTiLe(null));
  ok(tenTiLe(0.8) === '4:5', '0.8 ⇒ 4:5', tenTiLe(0.8));
  ok(tenTiLe(9 / 16) === '9:16', '0.5625 ⇒ 9:16', tenTiLe(9 / 16));
  ok(tenTiLe(1.234) === '1.234', 'tỉ lệ ngoài bảng ⇒ con số, không ném', tenTiLe(1.234));
}

/* =================================================================================================
 * 5 · ESCAPE HAI TẦNG HỘP THOẠI — hộp sửa khuôn KHÔNG được kéo sập hộp Xuất bên dưới
 * =================================================================================================
 * KhuonXuatDialog mount TRONG cây của ExportDialog và nằm TRÊN nó — không có luật «ai trả lời
 * phím Escape» thì một cú Escape đóng cả hai tầng, trái thẳng lời hứa ngay trên điểm mount
 * («Đóng nó là quay lại đúng lô đang chuẩn bị»). Tái hiện đỏ 24/08.
 *
 * BẢN VÁ CŨ là một guard `!moKhoDialog` chép tay trong ExportDialog — tức MỖI cặp hộp lồng nhau
 * phải tự nhớ guard, và cặp thứ hai sẽ quên. Từ 05/09 luật ấy nằm trong `DialogShell`: vỏ giữ
 * một sổ ngăn xếp (`NGAN_XEP`) và handler Escape nhả ngay khi thẻ của chính nó KHÔNG đứng cuối
 * sổ. Gate đổi chỗ canh theo — vẫn canh ĐÚNG điều kiện ấy, chỉ là canh nó ở nơi nó thật sự sống.
 * Gate này kiểm hợp đồng NGUỒN (nó không dựng DOM).
 */

nhom('Escape hai tầng — sổ ngăn xếp của DialogShell');
{
  const goc = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
  const doc = (p: string): string => readFileSync(join(goc, 'src', p), 'utf8');
  const vo = doc(join('components', 'ui', 'DialogShell.tsx'));
  const src = doc(join('components', 'ExportDialog.tsx'));
  const khuon = doc(join('components', 'KhuonXuatDialog.tsx'));

  /* (a) VỎ CÓ SỔ, và handler Escape NHẢ khi mình không đứng cuối sổ. Hai phép rời nhau: một sổ
     không ai đọc, hay một phép đọc không có sổ, đều là không guard gì. */
  /* ⚠ HÌNH DẠNG SỔ ĐÃ ĐỔI 06/09 (vòng 6, «một sổ hai quyền»): thẻ từ `string` thành object
     `TheNgan { the, giuTieuDiem }`, và chủ của phím Escape nay hỏi qua `dinhSo()`. Ba phép dưới
     giữ NGUYÊN ba câu hỏi cũ, chỉ đổi chỗ nhìn — đây đúng bẫy §C-30 «gate đọc mã nguồn bằng biểu
     thức chính quy»: mã đổi dáng thì gate đỏ dù hành vi còn đúng, nên khi sửa phải sửa về phía
     hình dạng MỚI, tuyệt đối không nới biểu thức cho nó dễ khớp. */
  ok(/const NGAN_XEP: TheNgan\[\] = \[\];/.test(vo), 'DialogShell giữ sổ ngăn xếp hộp đang mở');
  ok(/NGAN_XEP\.push\(\{ the: tieuDeId, giuTieuDiem: true \}\)[\s\S]{0,400}?NGAN_XEP\.splice\(at, 1\)/.test(vo),
     'vào sổ khi mở, RA sổ khi đóng (một thẻ kẹt lại là mọi hộp sau đó câm phím Escape)');
  ok(/if \(e\.key !== 'Escape'\) return;\s*\n\s*if \(dinhSo\(\)\?\.the !== tieuDeId\) return;/.test(vo),
     'chỉ hộp TRÊN CÙNG trả lời Escape — hộp dưới nhả phím');

  /* MỘT SỔ, HAI QUYỀN (06/09). Escape đi theo ĐỈNH sổ (`dinhSo`), Tab đi theo thẻ GIỮ TIÊU ĐIỂM
     trên cùng (`dinhGiuTieuDiem`). Hai hàm tra khác nhau là toàn bộ nội dung bản vá — gộp lại làm
     một là một tooltip đã ghim lấy mất ranh giới modal của hộp bên dưới. Hành vi có phép DOM thật
     ở `check:hop:tieudiem`; ở đây canh cho hai đường tra không lặng lẽ nhập lại làm một. */
  ok(/const dinhSo = \(\): TheNgan \| undefined => NGAN_XEP\[NGAN_XEP\.length - 1\];/.test(vo),
     'chủ phím Escape = đỉnh sổ, bất kể loại lớp');
  ok(/function dinhGiuTieuDiem\(\): TheNgan \| undefined \{[\s\S]{0,400}?if \(NGAN_XEP\[i\]\.giuTieuDiem\) return NGAN_XEP\[i\];/.test(vo),
     'chủ phím Tab = thẻ GIỮ TIÊU ĐIỂM trên cùng, bỏ qua lớp chỉ-nhận-Escape đè lên');
  /* Đếm LỜI GỌI, không đếm chữ: bản đầu của phép này đếm chuỗi `giuTieuDiem: true` trong cả file
     và đỏ oan vì chính dòng chú thích ngay trên lời gọi cũng mang chuỗi ấy. Ở đây cân ngoặc để
     đếm đối số ở tầng ngoài cùng — closure `() => …` truyền vào `onEscape` có ngoặc riêng của nó,
     một phép `split(',')` sẽ đếm sai ngay lời gọi đầu tiên. */
  const demDoiSo = (ma: string, ten: string): number[] => {
    const ra: number[] = [];
    let i = ma.indexOf(`${ten}(`);
    while (i >= 0) {
      let sau = 0;
      let n = 1;
      let j = i + ten.length + 1;
      for (; j < ma.length && sau >= 0; j += 1) {
        const c = ma[j];
        if (c === '(' || c === '[' || c === '{') sau += 1;
        else if (c === ')' && sau === 0) break;
        else if (c === ')' || c === ']' || c === '}') sau -= 1;
        else if (c === ',' && sau === 0) n += 1;
      }
      ra.push(n);
      i = ma.indexOf(`${ten}(`, j);
    }
    return ra;
  };
  const goiCoCo = ([] as string[])
    .concat(...['ColorPickerPopover.tsx', join('ui', 'ConfirmPopover.tsx'), join('ui', 'InfoDot.tsx')]
      .map((t) => (demDoiSo(doc(join('components', t)), 'useNganXep').some((n) => n >= 3) ? [t] : [])));
  ok(goiCoCo.length === 0,
     `không popover nào tự bật cờ giữ tiêu điểm${goiCoCo.length ? ` — ${goiCoCo.join(', ')}` : ''}`);

  /* (b) HỘP KHUÔN khai mình nằm TRÊN. Nó mount SAU nên đã đứng cuối sổ; `layer="top"` là vế
     THẤY ĐƯỢC của cùng lời khai đó (z-60 trên z-50) — thiếu nó thì hộp đúng là hộp nhận phím
     nhưng lại nằm khuất dưới hộp Xuất. */
  ok(/layer="top"/.test(khuon), 'KhuonXuatDialog khai layer="top" (z-60 trên hộp Xuất)');

  /* (c) HỘP XUẤT KHÔNG còn handler Escape riêng nào. Một bản chép tay còn sót là một cái đóng
     thứ hai mà sổ ngăn xếp không biết tới. */
  ok(!/'Escape'/.test(src), 'ExportDialog KHÔNG tự nghe Escape nữa — vỏ lo, và lo cho cả hai tầng');

  /* (d) §N6-quater: Escape là MỘT trong bốn đường ra khỏi hộp, và cả bốn phải đi qua `dongHop` —
     đóng hộp giữa khúc `starting` mà chỉ gọi `onClose()` là bỏ rơi một job engine sắp được gửi.
     Bốn đường ấy nay LÀ MỘT: `onClose` của vỏ. Ba đường kia (nút Huỷ · dấu × · bấm nền) có phép
     DOM thật ở `check:xuat:huyhop`. */
  ok(/<DialogShell[\s\S]{0,2600}?onClose=\{dongHop\}/.test(src),
     'cả bốn đường ra của hộp Xuất đi qua `dongHop` (đóng giữa khúc chậm = một cú dừng)');

  /* (e) POPOVER MỞ TRÊN HỘP CŨNG VÀO SỔ (05/09, R-01). Bệnh: bảng màu trong «Tài liệu mới» mở,
     Escape ⇒ cả hộp biến mất — vỏ nghe ở capture, popover chặn bằng React `onKeyDown` chạy SAU.
     Một cơ chế: vỏ xuất `useNganXep(open, onEscape)`; ba primitive mở được trên hộp (bảng màu ·
     PopoverAnchor · chấm «?» ghim) đều gọi nó. Thiếu một là bệnh quay lại ở đúng primitive ấy.
     Phép DOM thật (Escape thứ nhất đóng popover, thứ hai mới đóng hộp) ở `check:uxui` UX-14. */
  ok(/export function useNganXep\(open: boolean, onEscape\?: \(\) => void, giuTieuDiem = false\): void/.test(vo),
     'DialogShell xuất `useNganXep` — popover đăng ký vào CÙNG sổ với hộp');
  ok(/if \(dinhSo\(\)\?\.the !== the\) return;\s*\n\s*e\.stopPropagation\(\);\s*\n\s*escRef\.current\?\.\(\);/.test(vo),
     'hook chỉ trả lời Escape khi thẻ của popover đứng CUỐI sổ');
  for (const [tep, ten] of [
    [join('components', 'ColorPickerPopover.tsx'), 'ColorPickerPopover'],
    [join('components', 'ui', 'ConfirmPopover.tsx'), 'PopoverAnchor'],
    [join('components', 'ui', 'InfoDot.tsx'), 'InfoDot'],
  ] as const) {
    ok(/useNganXep\(/.test(doc(tep)), `${ten} vào sổ ngăn xếp qua \`useNganXep\``);
  }
  ok(!/onKeyDown=\{\(e\) => \{\s*if \(e\.key === 'Escape' && open\)/.test(doc(join('components', 'ColorPickerPopover.tsx'))),
     'ColorPickerPopover KHÔNG còn chặn Escape bằng React onKeyDown (đường chạy sau capture, vô hiệu)');

  /* (f) POPOVER NHỎ CANH THEO KHUNG CẮT (05/09, R-02): «Buổi chụp» ở 1024px mọc ở x = −19 vì
     `right-0 w-64` cứng. Sửa bằng CÙNG phép đo của ColorPickerPopover (`khungCat`, nay ở `ui/`),
     đo một lần lúc mở, lật `left-0` khi trái thiếu mà phải đủ — không đẻ cách đo thứ hai. */
  const neo = doc(join('components', 'ui', 'ConfirmPopover.tsx'));
  ok(/import \{ khungCat \} from '\.\/khungCat';/.test(neo), 'PopoverAnchor đo bằng `khungCat` dùng chung');
  ok(/canhTrai \? 'left-0' : 'right-0'/.test(neo), 'PopoverAnchor lật left-0/right-0 theo phép đo, không còn `right-0` cứng');
  ok(/import \{ khungCat \} from '\.\/ui\/khungCat';/.test(doc(join('components', 'ColorPickerPopover.tsx'))),
     'ColorPickerPopover dùng CÙNG `khungCat` ấy (một phép đo, hai popover)');
}

console.log('='.repeat(72));
if (so === 0) {
  console.log('✗ không chạy phép thử nào — chính gate này đã hỏng');
  process.exit(1);
}
console.log(hong === 0 ? `✓ khuôn xuất theo kênh: ${so} phép thử` : `✗ ${hong}/${so} phép thử ĐỎ`);
process.exit(hong === 0 ? 0 : 1);
