/**
 * GATE «ALBUM — LỖI GHI VÀ ĐUA HÀNG ĐỢI» — phần 3 của `npm run check:album` (06/09, audit
 * ASTRA-AUD-003 + ASTRA-AUD-004).
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO PHẢI CÓ MỘT GATE RIÊNG CHO ĐƯỜNG LỖI
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * `check-album-luong.ts` (69 phép) đi ĐƯỜNG SÁNG: đĩa luôn nhận, đĩa luôn trả, mỗi lúc chỉ một
 * lượt ghi. Cả hai lỗi audit tìm ra đều sống ở ngoài đường ấy và cả hai đều IM LẶNG:
 *
 *   AUD-003  ghi file quyển xong, ghi MỤC LỤC hỏng ⇒ `luuAlbum` vẫn trả `true` ⇒ màn hình nói
 *            «Đã lưu». Mở lại app: quyển nằm trên đĩa mà không có dòng nào trong «Tất cả
 *            album» — không còn cửa nào mở nó. Nặng hơn: mục lục đọc không được (quyền, JSON
 *            hỏng) bị coi như «kho rỗng», và lượt ghi ngay sau đó ĐÈ mục lục bằng đúng một
 *            dòng — xoá sổ danh mục của cả studio.
 *   AUD-004  hàng đợi ghi chỉ nối các lượt GHI với nhau, không nối với lượt ĐỌC; và một lượt
 *            xếp hàng đọc lại store lúc đến lượt nên nó ghi nhầm quyển khác.
 *
 * Nên đĩa giả ở đây có VAN: van lỗi ghi (theo tên file), van lỗi đọc (theo đường dẫn) và van
 * TRÌ HOÃN (giữ một lời gọi lại bằng một Promise mở, để dựng đúng thứ tự đua muốn kiểm).
 * Không đụng một byte nào ngoài `Map` trong RAM của chính tiến trình này.
 *
 * CAN GO RED — five negative controls were run for real:
 *   · `luuAlbum` bỏ kết quả `ghiChiMuc` + bỏ chốt «không nhớ gì thì không ghi»  ⇒ 7 ✗
 *   · `docChiMuc` trả `[]` khi đọc/parse hỏng (đúng hành vi cũ)                 ⇒ 6 ✗
 *   · `scheduleSave` xếp một hàm ĐỌC STORE lúc chạy thay vì chụp quyển          ⇒ 1 ✗ (LG-8)
 *   · bỏ `await chotLuuNgay(get)` trước `napAlbum` trong `moAlbum`              ⇒ 2 ✗ (LG-9)
 *   · `xoaAlbum` xoá thẳng, không nối vào `writeChain`                          ⇒ 2 ✗ (LG-10)
 *   · `nenChiMuc` về lại `doc ?? mucBiet` (mục lục đọc ra RỖNG = kho rỗng)     ⇒ 2 ✗ (LG-13,
 *     08/09 — đối chứng dương LG-13a vẫn XANH trong cùng lượt ấy, nên hai dấu ✗ là của app)
 *
 *   node scripts/retouch/run-vite.mjs scripts/retouch/check-album-loi.ts
 */
import { moMoiTruong } from '../cut/dom-that';

const { win } = moMoiTruong();
const g: any = globalThis;
g.localStorage = g.window.localStorage;

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail = ''): void => {
  if (ok) { passed += 1; console.log(`  ✓ ${name}${detail ? ` — ${detail}` : ''}`); }
  else { failed += 1; console.log(`  ✗ ${name}${detail ? ` — ${detail}` : ''}`); }
};
const nghi = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * ĐĨA GIẢ CÓ VAN
 * ════════════════════════════════════════════════════════════════════════════════════════ */
const dia = new Map<string, string>();
/** Tên file nào phải HỎNG khi ghi (`index.json`, `<id>.json`) — `null` = đĩa nhận hết. */
let vanLoiGhi: ((ten: string) => boolean) | null = null;
/** Đường dẫn nào phải HỎNG khi đọc — trả câu lỗi Rust, `null` = đọc bình thường. */
let vanLoiDoc: ((path: string) => string | null) | null = null;
/** Van TRÌ HOÃN: trả một Promise thì lời gọi nằm chờ nó xong mới chạm `Map`. */
let vanTre: ((cmd: string, khoa: string) => Promise<void> | null) | null = null;

/** Câu lỗi ĐÚNG NHƯ RUST DỰNG — xem `albumPersist.laChuaCoFile`. */
const loiRust = (path: string, e: string, so: number): string =>
  `Could not read ${path}: ${e} (os error ${so})`;

win.__TAURI_INTERNALS__ = {
  invoke: async (cmd: string, args: any) => {
    if (cmd === 'plugin:path|resolve_directory') return '/tmp/sky';
    if (cmd === 'plugin:path|join') return (args?.paths ?? []).join('/');
    if (cmd === 'save_text_file') {
      const cho = vanTre?.(cmd, String(args.fileName));
      if (cho) await cho;
      if (vanLoiGhi?.(String(args.fileName))) {
        throw new Error(`Could not write ${args.fileName}: Permission denied (os error 13)`);
      }
      dia.set(`${args.directory}/${args.fileName}`, String(args.contents));
      return null;
    }
    if (cmd === 'read_text_file') {
      const cho = vanTre?.(cmd, String(args.path));
      if (cho) await cho;
      const loi = vanLoiDoc?.(String(args.path));
      if (loi) throw new Error(loi);
      const v = dia.get(args.path);
      if (v === undefined) throw new Error(loiRust(args.path, 'No such file or directory', 2));
      return v;
    }
    return null;
  },
  transformCallback: () => 0,
  unregisterCallback: () => {},
  convertFileSrc: (p: string) => p,
};

const THU_MUC = '/tmp/sky/sessions/album';
const duongChiMuc = `${THU_MUC}/index.json`;
const duongQuyen = (id: string): string => `${THU_MUC}/${id}.json`;
/** Bàn tay duy nhất được chạm thẳng vào `Map` — dựng bối cảnh, không phải kiểm. */
const datChiMuc = (raw: string): void => { dia.set(duongChiMuc, raw); };
const idTrongChiMuc = (): string[] => {
  const raw = dia.get(duongChiMuc);
  if (!raw) return [];
  try { return (JSON.parse(raw).muc ?? []).map((m: any) => String(m.id)); } catch { return ['<hỏng>']; }
};

export async function main(): Promise<void> {
  console.log('\n═══ ALBUM — LỖI GHI CÓ KIỂM SOÁT (AUD-003) VÀ ĐUA HÀNG ĐỢI (AUD-004)\n');

  const { useAlbumStore } = await import('../../src/store/useAlbumStore');
  const P = await import('../../src/lib/albumPersist');
  const { dungAlbum, KHO_DUNG_SAN, datAnhVaoO } = await import('../../src/lib/album');
  const st = () => useAlbumStore.getState();

  const kho = KHO_DUNG_SAN[0]!.kho;
  const quyen = (id: string, ten: string) => {
    const a = dungAlbum({
      ten, buoiId: null, kho, khoId: KHO_DUNG_SAN[0]!.id, traiHaiTrang: false, soTrang: 1,
      anh: [{ photoId: `p-${id}`, w: 6000, h: 4000 }],
    })!;
    return { ...a, id };
  };
  /** Dọn sạch giữa hai phép — đĩa giả, van và store về mốc không. */
  const datLai = (): void => {
    dia.clear();
    vanLoiGhi = null; vanLoiDoc = null; vanTre = null;
    useAlbumStore.setState({
      album: null, danhSach: [], daNapDanhSach: true, trangThaiLuu: 'chua-co', luuLuc: null,
      trangIdx: 0, oDangChon: null, canUndo: false, canRedo: false,
    });
  };

  /* ══════════════════════════════════════════════════════════════════════════════════════
   * LG-1..LG-6 — AUD-003: HỢP ĐỒNG LƯU HAI FILE
   * ════════════════════════════════════════════════════════════════════════════════════ */
  console.log('─── LG-1. Ghi quyển XONG + ghi MỤC LỤC hỏng ⇒ KHÔNG được báo thành công');
  datLai();
  vanLoiGhi = (ten) => ten === 'index.json';
  const a1 = quyen('aaa', 'Quyển A');
  const kq1 = await P.luuAlbum(a1, []);
  check('`luuAlbum` trả «loi-chi-muc», không phải thành công', kq1 === 'loi-chi-muc', String(kq1));
  check('file quyển VẪN nằm trên đĩa (bước 1 thật sự xong)', dia.has(duongQuyen('aaa')));
  check('mục lục KHÔNG có dòng nào (bước 2 thật sự hỏng)', !dia.has(duongChiMuc));

  console.log('─── LG-2. Cùng ca ấy đi qua store ⇒ dòng trạng thái không nói «Đã lưu»');
  datLai();
  vanLoiGhi = (ten) => ten === 'index.json';
  useAlbumStore.setState({ album: a1 });
  st().capNhat((a) => ({ ...datAnhVaoO(a, { trangIdx: 0, oIdx: 0 }, null), ten: 'A sửa' }));
  await nghi(1400);
  check('`trangThaiLuu` = «loi-chi-muc»', st().trangThaiLuu === 'loi-chi-muc', st().trangThaiLuu);
  check('KHÔNG phải «da-ghi», và `luuLuc` vẫn trống', st().trangThaiLuu !== 'da-ghi' && st().luuLuc === null);

  console.log('─── LG-3. Ghi QUYỂN hỏng ⇒ «loi», và mục lục không bị đụng tới');
  datLai();
  datChiMuc(JSON.stringify({ format: 'sky-album-index', version: 1, muc: [{ id: 'cu', ten: 'Cũ', buoiId: null, soTrang: 2, soAnh: 3, suaLuc: 5 }] }));
  vanLoiGhi = (ten) => ten === 'bbb.json';
  const kq3 = await P.luuAlbum(quyen('bbb', 'Quyển B'), []);
  check('`luuAlbum` trả «loi-album»', kq3 === 'loi-album', String(kq3));
  check('không ghi file quyển', !dia.has(duongQuyen('bbb')));
  check('mục lục cũ NGUYÊN VẸN (không mất dòng «cu»)', idTrongChiMuc().join() === 'cu', idTrongChiMuc().join());

  console.log('─── LG-4. Mục lục ĐỌC KHÔNG ĐƯỢC + app CÒN NHỚ danh mục ⇒ dựng lại ĐỦ dòng');
  datLai();
  datChiMuc('{"format":"sky-album-index","version":1,"muc":[]}');   // có file thật, nhưng...
  vanLoiDoc = (p) => (p === duongChiMuc ? loiRust(p, 'Permission denied', 13) : null);
  const nho = [
    { id: 'cu1', ten: 'Cưới Linh', buoiId: null, soTrang: 12, soAnh: 30, suaLuc: 9 },
    { id: 'cu2', ten: 'Kỷ yếu 12A', buoiId: null, soTrang: 8, soAnh: 20, suaLuc: 8 },
  ];
  const kq4 = await P.luuAlbum(quyen('moi', 'Quyển mới'), nho);
  check('`luuAlbum` trả «ok» (tự lành được thì không kêu oan)', kq4 === 'ok', String(kq4));
  check('mục lục dựng lại có CẢ BA quyển, không phải một',
    idTrongChiMuc().sort().join() === 'cu1,cu2,moi', idTrongChiMuc().join());

  console.log('─── LG-5. Mục lục ĐỌC KHÔNG ĐƯỢC + app KHÔNG nhớ gì ⇒ TUYỆT ĐỐI không ghi đè');
  datLai();
  const bytesCu = '{"format":"sky-album-index","version":1,"muc":[{"id":"cu9","ten":"Cũ 9","buoiId":null,"soTrang":4,"soAnh":9,"suaLuc":7}]}';
  datChiMuc(bytesCu);
  vanLoiDoc = (p) => (p === duongChiMuc ? loiRust(p, 'Permission denied', 13) : null);
  const kq5 = await P.luuAlbum(quyen('ccc', 'Quyển C'), []);
  check('`luuAlbum` trả «loi-chi-muc»', kq5 === 'loi-chi-muc', String(kq5));
  check('file quyển vẫn được ghi (không mất công người dùng)', dia.has(duongQuyen('ccc')));
  check('mục lục cũ còn NGUYÊN TỪNG BYTE', dia.get(duongChiMuc) === bytesCu);

  console.log('─── LG-6. Mục lục JSON HỎNG không được coi là «kho rỗng»');
  datLai();
  datChiMuc('{ĐÂY KHÔNG PHẢI JSON');
  const doc6 = await P.docChiMuc();
  check('`docChiMuc` nói «khong-doc-duoc», không trả []', doc6.trangThai === 'khong-doc-duoc', doc6.trangThai);
  const kq6 = await P.luuAlbum(quyen('ddd', 'Quyển D'), []);
  check('không nhớ gì ⇒ không đè lên file hỏng', dia.get(duongChiMuc) === '{ĐÂY KHÔNG PHẢI JSON' && kq6 === 'loi-chi-muc', String(kq6));
  const kq6b = await P.luuAlbum(quyen('ddd', 'Quyển D'), nho);
  check('còn nhớ ⇒ dựng lại mục lục đủ dòng', kq6b === 'ok' && idTrongChiMuc().sort().join() === 'cu1,cu2,ddd', idTrongChiMuc().join());

  console.log('─── LG-7. Chưa có mục lục (os error 2) VẪN là đường bình thường');
  datLai();
  const doc7 = await P.docChiMuc();
  check('`docChiMuc` nói «doc-duoc» + []', doc7.trangThai === 'doc-duoc' && doc7.muc?.length === 0, doc7.trangThai);
  check('`luuAlbum` lần đầu ⇒ «ok»', (await P.luuAlbum(quyen('eee', 'E'), [])) === 'ok');
  check('mục lục có đúng quyển vừa lưu', idTrongChiMuc().join() === 'eee', idTrongChiMuc().join());
  vanLoiDoc = (p) => (p === duongQuyen('eee') ? loiRust(p, 'Input/output error', 5) : null);
  let nem = '';
  try { await P.napAlbum('eee'); } catch (e) { nem = e instanceof Error ? e.message : String(e); }
  check('`napAlbum` NÉM lỗi đọc thật, không nói dối «không còn trên đĩa»', /os error 5/.test(nem), nem || '(không ném)');
  vanLoiDoc = null;
  check('`napAlbum` của quyển KHÔNG có ⇒ null như cũ', (await P.napAlbum('khong-co')) === null);

  /* ══════════════════════════════════════════════════════════════════════════════════════
   * LG-8..LG-11 — AUD-004: HÀNG ĐỢI GHI ĐỐI VỚI ĐỌC / CHUYỂN QUYỂN / XOÁ
   * ════════════════════════════════════════════════════════════════════════════════════ */
  console.log('─── LG-8. Timer ĐÃ NỔ + writer trước còn bận + THAY quyển ⇒ không mất cú sửa cuối');
  /* Đúng khe mà `chotLuuNgay` KHÔNG với tới: nó chỉ chụp khi timer chưa nổ. Ở đây timer đã nổ
     và lượt ghi đã nằm trong `writeChain` sau một writer đang kẹt; `datAlbum` thay quyển NGAY
     (đường đồng bộ, không chờ đĩa). Ai đọc store lúc đến lượt thì ghi nhầm quyển mới. */
  datLai();
  const A = quyen('aa8', 'A'); const B = quyen('bb8', 'B');
  await P.luuAlbum(A, []); await P.luuAlbum(B, []);
  useAlbumStore.setState({ album: A, danhSach: await P.napChiMuc() });
  let moKhoa: (() => void) | null = null;
  const khoa = new Promise<void>((r) => { moKhoa = r; });
  let lanGhi = 0;
  vanTre = (cmd) => (cmd === 'save_text_file' && lanGhi++ === 0 ? khoa : null);
  st().capNhat((a) => ({ ...a, ten: 'A đã sửa lần 1' }));   // lượt 1: nổ, vào hàng, kẹt ở van
  await nghi(1300);
  st().capNhat((a) => ({ ...a, ten: 'A ĐÃ SỬA LẦN CUỐI' })); // lượt 2: xếp sau lượt đang kẹt
  await nghi(1300);
  st().datAlbum(B);                                          // thay quyển NGAY, chưa mở van
  moKhoa!();
  await nghi(400);
  const trenDia8 = JSON.parse(dia.get(duongQuyen('aa8')) ?? '{}');
  check('đĩa giữ ĐÚNG cú sửa cuối của quyển A', trenDia8.ten === 'A ĐÃ SỬA LẦN CUỐI', String(trenDia8.ten));
  check('quyển đang mở là B', st().album?.id === 'bb8', String(st().album?.id));
  check('mục lục có cả hai quyển', idTrongChiMuc().sort().join() === 'aa8,bb8', idTrongChiMuc().join());

  console.log('─── LG-9. Sửa A → rời quyển → mở lại A ngay ⇒ đọc bản MỚI, không phải bản cũ');
  datLai();
  const A9 = quyen('aa9', 'A9');
  await P.luuAlbum(A9, []);
  useAlbumStore.setState({ album: A9, danhSach: await P.napChiMuc() });
  st().capNhat((a) => ({ ...a, ten: 'A9 SỬA MỚI NHẤT' }));
  // Ghi chậm 150 ms: bản cũ đọc song song với writer nên nhận về bản cũ.
  vanTre = (cmd) => (cmd === 'save_text_file' ? nghi(150) : null);
  st().dongAlbum();
  await st().moAlbum('aa9');
  check('quyển mở lại mang cú sửa cuối', st().album?.ten === 'A9 SỬA MỚI NHẤT', String(st().album?.ten));
  check('…và đĩa cũng vậy', JSON.parse(dia.get(duongQuyen('aa9')) ?? '{}').ten === 'A9 SỬA MỚI NHẤT');

  console.log('─── LG-10. Xoá quyển trong lúc lượt lưu của nó ĐANG BAY ⇒ quyển KHÔNG sống lại');
  /* Lượt ghi đã rời `setTimeout` và đang nằm trong `writeChain`, kẹt ở van. Lệnh xoá không đi
     chung hàng đợi ấy sẽ chạy TRƯỚC nó — rồi lượt ghi về đích và dựng lại cả file lẫn dòng mục
     lục của một quyển vừa bị xoá. */
  datLai();
  const A10 = quyen('aa10', 'A10');
  await P.luuAlbum(A10, []);
  useAlbumStore.setState({ album: A10, danhSach: await P.napChiMuc() });
  let moKhoa10: (() => void) | null = null;
  const khoa10 = new Promise<void>((r) => { moKhoa10 = r; });
  let lanGhi10 = 0;
  vanTre = (cmd) => (cmd === 'save_text_file' && lanGhi10++ === 0 ? khoa10 : null);
  st().capNhat((a) => ({ ...a, ten: 'A10 sửa' }));
  await nghi(1300);                                          // timer nổ, lượt ghi kẹt ở van
  const dangXoa = st().xoaAlbum('aa10');
  await nghi(50);
  moKhoa10!();
  await dangXoa;
  await nghi(200);
  check('mục lục KHÔNG còn dòng của quyển đã xoá', !idTrongChiMuc().includes('aa10'), idTrongChiMuc().join() || '(rỗng)');
  check('file quyển rỗng (đã xoá theo nghĩa của tầng này)', (dia.get(duongQuyen('aa10')) ?? '') === '');
  check('store bỏ quyển đang mở', st().album === null);

  console.log('─── LG-11. Hai lượt mở chồng nhau ⇒ quyển hiển thị là lượt BẤM SAU');
  datLai();
  const A11 = quyen('aa11', 'A11'); const B11 = quyen('bb11', 'B11');
  await P.luuAlbum(A11, []); await P.luuAlbum(B11, []);
  useAlbumStore.setState({ danhSach: await P.napChiMuc() });
  vanTre = (cmd, khoaDoc) =>
    (cmd === 'read_text_file' && khoaDoc === duongQuyen('aa11') ? nghi(250) : null);
  const moA = st().moAlbum('aa11');       // chậm 250 ms
  await nghi(10);
  const moB = st().moAlbum('bb11');       // nhanh — bấm SAU nhưng về TRƯỚC
  await Promise.all([moA, moB]);
  await nghi(50);
  check('quyển đang mở là B11 (lượt cũ về muộn im lặng ra về)', st().album?.id === 'bb11', String(st().album?.id));

  /* ── LG-12 · GHI HỎNG THÌ KHÔNG ĐƯỢC MẤT BẢN SỬA (08/09, audit Astra R2-002) ──────────────
     AUD-003 đã lo phần NÓI RA («Chưa lưu được»). Phần còn thiếu là phần GIỮ LẠI: `ghiDoc` gặp
     lỗi vẫn `return` bình thường, `chotLuuNgay` trả `Promise<void>`, nên `dongAlbum`/`moAlbum`/
     `datAlbum` không có cách nào biết ghi hỏng — chúng thay `album` trong bộ nhớ và xoá ngăn xếp
     undo. Ổ đầy giữa chừng = mất trọn công sửa, mà màn hình kế tiếp lại nói «Đã lưu».
     Bốn phép: cờ dựng lên · cửa rời quyển bị chặn · ghi lại được thì cờ hạ và rời được · và
     đường BỎ CHỦ ĐỘNG vẫn còn (không có nó thì người dùng kẹt trong quyển). */
  console.log('─── LG-12. Ghi hỏng ⇒ giữ bản sửa, chặn cửa rời quyển, và có đường thoát');
  datLai();
  const A12 = quyen('aa12', 'A12');
  await P.luuAlbum(A12, []);
  useAlbumStore.setState({ album: A12, danhSach: await P.napChiMuc(), loiGhi: null });

  vanLoiGhi = (ten) => ten.includes('aa12');           // ổ đầy: file quyển ghi không được
  st().capNhat((a) => ({ ...a, ten: 'A12 SỬA CHƯA LƯU' }));
  await nghi(1400);                                     // qua debounce 1000ms + lượt ghi
  vanLoiGhi = null;
  check('LG-12a · ghi hỏng ⇒ dựng cờ `loiGhi` đúng quyển', st().loiGhi?.id === 'aa12', String(st().loiGhi?.id));
  check('LG-12b · …và dòng trạng thái nói lỗi', st().trangThaiLuu === 'loi', String(st().trangThaiLuu));

  st().dongAlbum();
  check('LG-12c · ĐÓNG QUYỂN bị chặn — bản sửa còn nguyên trong bộ nhớ',
    st().album?.id === 'aa12' && st().album?.ten === 'A12 SỬA CHƯA LƯU', String(st().album?.ten));
  await st().moAlbum('aa12');
  check('LG-12d · MỞ QUYỂN KHÁC cũng bị chặn', st().album?.ten === 'A12 SỬA CHƯA LƯU', String(st().album?.ten));

  st().thuLuuLai();
  await nghi(200);
  check('LG-12e · «Thử lưu lại» ghi được ⇒ cờ hạ', st().loiGhi === null, JSON.stringify(st().loiGhi));
  check('LG-12f · …và bản sửa NẰM TRÊN ĐĨA', JSON.parse(dia.get(duongQuyen('aa12')) ?? '{}').ten === 'A12 SỬA CHƯA LƯU');
  st().dongAlbum();
  check('LG-12g · cờ hạ rồi thì rời quyển được', st().album === null, String(st().album?.id));

  /* ĐƯỜNG BỎ CHỦ ĐỘNG — không có nó thì một ổ đĩa hỏng thật sự sẽ nhốt người dùng trong quyển. */
  datLai();
  const B12 = quyen('bb12', 'B12');
  await P.luuAlbum(B12, []);
  useAlbumStore.setState({ album: B12, danhSach: await P.napChiMuc(), loiGhi: null });
  vanLoiGhi = (ten) => ten.includes('bb12');
  st().capNhat((a) => ({ ...a, ten: 'B12 SỬA' }));
  await nghi(1400);
  check('LG-12h · (dựng lại ca hỏng)', st().loiGhi?.id === 'bb12', String(st().loiGhi?.id));
  st().boThayDoiChuaGhi();
  st().dongAlbum();
  check('LG-12i · «Bỏ thay đổi» rồi thì rời được — không nhốt người dùng', st().album === null, String(st().album?.id));
  vanLoiGhi = null;

  /* ── LG-13 · MỤC LỤC ĐỌC RA RỖNG ≠ KHO RỖNG (AUD-003, đo lại trên bản cài) ─────────────────
     LG-1..LG-6 canh nhánh «đọc KHÔNG ĐƯỢC» (`kq.muc === null`). Còn một cửa vào nữa cho đúng
     cái hại ấy mà không nhánh nào chặn: mục lục ĐỔI TÊN / dời đi ⇒ `read_text_file` ném
     `os error 2` ⇒ `docChiMuc` trả `{doc-duoc, []}` — và `[]` KHÔNG phải `null` nên nó đi thẳng
     qua chốt «không nhớ gì thì không ghi», thành NỀN để ghi đè mục lục bằng một dòng.
     Đây đúng bước ĐẦU của phép thử tay K10 («đổi tên hoặc khoá quyền ghi file index»): nhánh
     khoá quyền xanh từ 06/09, nhánh đổi tên thì chưa ai chạy.
     Đo 08/09 trước khi sửa: app nhớ 3 quyển ⇒ mục lục còn **1** dòng, `luuAlbum` vẫn trả `'ok'`.
     Sau: 4 dòng. Đường xoá còn nặng hơn — nền `[]` lọc một id vẫn là `[]`, mục lục ghi RỖNG HẲN. */
  console.log('─── LG-13. Mục lục bị ĐỔI TÊN (os error 2) ⇒ dựng lại từ trí nhớ, không đè một dòng');
  const banDau = async () => {
    datLai();
    for (const id of ['n1', 'n2', 'n3']) await P.luuAlbum(quyen(id, id.toUpperCase()), await P.napChiMuc());
    return P.napChiMuc();                       // = `danhSach` mà store đang nhớ
  };
  /* ĐỐI CHỨNG DƯƠNG, cùng lượt cùng máy đo: mục lục còn nguyên thì con số PHẢI nhúc nhích 3 → 4.
     Ra 3 ở đây nghĩa là máy đo hỏng và cả khối LG-13 phải bị vứt, không phải app đúng. */
  let nho13 = await banDau();
  check('LG-13a · ĐC DƯƠNG — mục lục lành: lưu quyển thứ tư ⇒ 4 dòng',
    (await P.luuAlbum(quyen('n4', 'N4'), nho13)) === 'ok' && idTrongChiMuc().length === 4,
    `${idTrongChiMuc().length} dòng`);

  nho13 = await banDau();
  dia.delete(duongChiMuc);                      // = `mv index.json index.bak` bằng tay
  const kq13 = await P.luuAlbum(quyen('n5', 'N5'), nho13);
  check('LG-13b · LƯU: mục lục giữ đủ 3 quyển cũ + quyển mới (trước khi sửa: 1)',
    idTrongChiMuc().sort().join() === 'n1,n2,n3,n5', `${kq13} · ${idTrongChiMuc().join() || '(rỗng)'}`);

  nho13 = await banDau();
  dia.delete(duongChiMuc);
  await P.xoaAlbumTrenDia('n2', nho13);
  check('LG-13c · XOÁ: chỉ mất dòng của quyển bị xoá (trước khi sửa: mục lục rỗng hẳn)',
    idTrongChiMuc().sort().join() === 'n1,n3', idTrongChiMuc().join() || '(rỗng)');

  /* Ranh giới KHÔNG được nới: app không nhớ gì thì `[]` đúng là sự thật — kho mới tinh vẫn phải
     ghi được mục lục một dòng, nếu không thì quyển đầu tiên của một máy mới không vào danh sách. */
  datLai();
  check('LG-13d · kho MỚI TINH (app cũng nhớ rỗng) vẫn ghi mục lục một dòng',
    (await P.luuAlbum(quyen('n6', 'N6'), [])) === 'ok' && idTrongChiMuc().join() === 'n6',
    idTrongChiMuc().join() || '(rỗng)');

  console.log('\n' + '='.repeat(72));
  console.log(`${passed} ✓ · ${failed} ✗`);
  if (failed) {
    console.log('✗ ĐỎ: đường lỗi/đua của Album chưa đúng hợp đồng.');
    process.exitCode = 1;
  } else {
    console.log('✓ XANH: lưu hai file báo đúng sự thật, và hàng đợi ghi không nuốt cú sửa nào.');
  }
}
