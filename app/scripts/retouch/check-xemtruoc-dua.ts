/**
 * GATE «PREVIEW ĐUA NHAU» — lưới hồi quy cho hai cửa chặn kết quả cũ của bộ điều phối `/preview`.
 *
 *   npm run check:dua
 *
 * VÌ SAO GATE NÀY TỒN TẠI (mũi F3, đêm 27/08): audit mũi S kết luận mã của
 * `usePreviewScheduler.ts` ĐÚNG — hai cửa `job.gen !== gen` và `job.photoId !== photoId` chặn
 * được kết quả lỗi thời — nhưng KHÔNG có phép thử nào tái hiện đúng ca race «request cũ về SAU
 * request mới». Chính doc đầu file đó cảnh báo: «một response có thể về xong ngay trước khi
 * abort() kịp chạy, và lúc đó signal vẫn sạch trong khi kết quả đã lỗi thời» — tức là ca duy
 * nhất mà `signal.aborted` KHÔNG cứu được, chỉ hai cửa kia cứu. Ai đó «dọn» hai cửa ấy đi
 * (vì trông thừa cạnh AbortController) thì typecheck vẫn xanh, app vẫn chạy, và lỗi chỉ hiện
 * dưới dạng «ảnh cũ nháy lên trên ảnh mới» — đúng loại hồi quy cần một cái lưới riêng.
 *
 * CÁCH MÔ PHỎNG RACE: mock `fetch` cho `/preview` treo trên một CỔNG mở được từ bài kiểm, và
 * CỐ Ý KHÔNG reject khi bị abort — chính là ca «response đã về trọn trước lúc abort» nói trên.
 * Bài kiểm mở các cổng theo THỨ TỰ ĐẢO (cái cũ về sau khi app đã xin cái mới) rồi khẳng định
 * trạng thái cuối là của request MỚI.
 *
 * MẤU CHỐT ĐO ĐƯỢC: `URL.createObjectURL` chỉ chạy SAU hai cửa chặn (xem `dispatch()`), nên
 * «kết quả cũ có bị vẽ không» đo được bằng danh sách tag các blob đã tạo URL — một response
 * lỗi thời mà tạo được objectURL là cửa đã vỡ, không cần đoán qua ảnh trên màn hình.
 *
 *   DUA-01  Đổi ảnh giữa lúc request đang bay (cửa `photoId` + `gen`): response của ảnh CŨ về
 *           SAU khi đã mở ảnh mới — không được vẽ, không được tạo objectURL, và ảnh mới vẫn
 *           nhận đúng khung của chính nó.
 *   DUA-02  Hai lượt kéo cùng ảnh đua nhau (bất biến MỘT-request-đang-bay + ô chờ sâu 1):
 *           3 giá trị kéo liên tiếp trong lúc request đầu còn bay → CHỈ 2 request tổng cộng
 *           (ghi đè ô chờ, không xếp hàng), request sau mang giá trị CUỐI (resnapshot lúc
 *           dispatch), và khung cuối trên màn hình là của request MỚI.
 *   SONG-01..03 (19/09) Kéo Da / Bóp mặt vẽ khung nét TRONG lúc kéo (bắn ngay, gom về giá trị mới nhất, chốt khi
 *           buông); kéo Nếp nhăn vẫn chờ buông. Xem `LIVE_DRAG_GROUPS` bên `draftTier.ts`.
 *   DUA-03  `cancel()` rồi xin lại TRÊN CÙNG ảnh (cửa `gen` đứng một mình, `photoId` không đổi):
 *           response cũ về sau cancel không được vẽ; lượt xin lại vẽ bình thường.
 *   PV-01..03 · TH-01..04 (rà soát vòng 1, 26/09) Before · prefetch · B′ mang `pipeline_version` của ẢNH (bản 7: chế độ
 *           giải mã là danh tính phiên nét — thiếu nó engine dựng hai phiên); ô dải phim `/thumb` mang bản công thức và
 *           được xin lại khi nâng cấp / ⌘Z nâng cấp; ⌘Z không đổi bản ⇒ không lượt `/thumb` nào (đối chứng).
 *   R2-01..05 (26/09, sau 3.5) Nâng/⌘Z/⌘⇧Z RAW đang mở ⇒ Before dựng lại theo LỚP GIẢI MÃ rồi After (đối chứng: ⌘Z không đổi
 *           bản ⇒ chỉ After); Before bản cũ còn bay lúc nâng ⇒ Before bản mới theo ngay; ô dải phim ĐẦU còn bay lúc đổi
 *           bản ⇒ vứt, xin lại đúng bản; hình học mặt khoá theo bản (đối chứng: cùng bản ⇒ một lượt).
 *
 * NO MILLISECOND CHECKS (§P-9 of `docs/BAY-CHUNG.md` — a randomly red gate is worse than no
 * gate): every ordering here is decided by gates the test holds, never by the clock; all waits are
 * bounded macrotask loops, never millisecond sleeps.
 */
import { moMoiTruong } from '../cut/dom-that';
const { win } = moMoiTruong();
const g: any = globalThis;
g.IS_REACT_ACT_ENVIRONMENT = true;
g.window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
g.matchMedia = g.window.matchMedia;
g.window.requestAnimationFrame = (cb: any) => setTimeout(() => cb(performance.now()), 0);
g.window.cancelAnimationFrame = (id: any) => clearTimeout(id);
g.requestAnimationFrame = g.window.requestAnimationFrame;
g.cancelAnimationFrame = g.window.cancelAnimationFrame;
class RO { observe() {} unobserve() {} disconnect() {} }
g.window.ResizeObserver = RO; g.ResizeObserver = RO;
class IO { observe() {} unobserve() {} disconnect() {} }
g.window.IntersectionObserver = IO; g.IntersectionObserver = IO;
g.window.scrollTo = () => {};
g.window.HTMLCanvasElement.prototype.getContext = () => null;
g.localStorage = g.window.localStorage;
g.Image = g.window.Image;

/* ── ENGINE GIẢ: mỗi lượt `/preview` treo trên một cổng riêng, bài kiểm mở theo thứ tự nó chọn ──
   CỐ Ý không nghe `signal`: đây chính là ca «response về trọn trước lúc abort» — ca duy nhất
   mà chỉ hai cửa gen/photoId cứu được. */
interface GoiPreview {
  body: { path?: string; params?: Record<string, any> };
  /** `meta` thêm vào `X-Retouch-Meta` của riêng khung này (vd. `{ lamaPending: true }`). */
  mo: (tag: string, meta?: Record<string, unknown>) => void;
}
const hangGoi: GoiPreview[] = [];
let tongPreview = 0;
/* CORE-01 (18/09): số `/preview` CÙNG LÚC chưa được trả lời — luật MỘT-request-đang-bay đo được bằng ĐỈNH của nó.
   Bản 1.9 xin ảnh «trước màu» B′ bằng một `apiPreview` bắn ngang ⇒ đỉnh = 2. */
let dangTreo = 0;
let dinhTreo = 0;
/* CORE-01: `GET /lama-wait` — engine giả GIỮ lượt chờ tới khi bài kiểm mở. CỐ Ý không reject khi bị abort (chỉ ghi
   `huy`): đúng ca «câu trả lời về trọn SAU khi app đã bỏ lượt chờ» — con dấu sở hữu `lamaAc` phải tự chặn. */
interface GoiCho { url: string; huy: boolean; mo: (tra: unknown) => void }
const goiCho: GoiCho[] = [];
let choCheDo: 'giu' | 'hong' = 'giu';

/* KHỔ ẢNH GỐC trong `X-Retouch-Meta` — engine THẬT luôn gửi nó, và từ 06/09 tối app CẦN nó:
   `lib/khungNet.ts` dựng ma trận chiếu từ khổ pixel (bước xoay nấc/lật đọc `w-1`, `h-1`), nên
   một ảnh chưa có `meta` là một ảnh app KHÔNG chiếu ngược được và cọ phải mượn khung gốc. Bản
   trước của engine giả trả `null` cho mọi header, tức nó dựng ra một ca không tồn tại ngoài đời
   rồi bắt hai phép RT-02/RT-03 phải đúng trong ca ấy. */
const META_GIA = JSON.stringify({
  path: '/tmp/dua/p1.JPG', name: 'p1.JPG', width: 4000, height: 3000,
  mp: 12, bytes: 1234, scale: 0.4, orientation: 1, faces: 1, ms: 5,
});

const taoResp = (tag: string, meta?: Record<string, unknown>) => ({
  ok: true, status: 200, statusText: 'OK',
  headers: { get: (h: string) => (String(h).toLowerCase() === 'x-retouch-meta' ? (meta ? JSON.stringify({ ...JSON.parse(META_GIA), ...meta }) : META_GIA) : null) },
  blob: async () => ({ size: 9, type: 'image/jpeg', tag }),
  json: async () => ({}),
  text: async () => '',
  arrayBuffer: async () => new ArrayBuffer(0),
  body: null,
});

/* `/preview-lut` (17/09, khối màu cho kéo màu) ghi sổ RIÊNG — để nó rơi vào `hangGoi` thì chỉ số của mọi
   ca phía sau bị chen. Mặc định trả NGAY một khối 33³ rỗng; `lutCheDo` cho ca hỏng và ca về muộn. */
const goiLut: { params?: Record<string, any> }[] = [];
let lutCheDo: 'ngay' | 'hong' | 'giu' = 'ngay';
const lutDangGiu: (() => void)[] = [];
/* Sổ RIÊNG của hai route không đi `/preview` mà review tích hợp 19/09 hỏi tới: lượt LÀM ẤM tầng tương tác (R3) và ô soi
   1:1 `POST /tile` của `Viewer` (R1). Trả ngay như mọi route phụ — chỉ đếm. */
const lamAmGoi: { path?: string; maxSize?: number; khoNet?: number }[] = [];
const tileGoi: string[] = [];
/* Rà soát vòng 1 (26/09): sổ `POST /thumb` — ô dải phim phải mang bản công thức của ảnh (`params.pipeline_version`). */
const thumbGoi: { path?: string; size?: number; params?: { pipeline_version?: number } }[] = [];
/* R2 (26/09): `thumbGiu` ⇒ `/thumb` TREO tới khi bài kiểm mở (`thumbCho`), thân mang tag `thumb-v<bản>` — ô ĐẦU còn bay lúc
   đổi bản công thức. Tắt (mặc định) ⇒ trả ngay như cũ. `lmGoi`: sổ `POST /landmarks` (hình học mặt theo bản). */
let thumbGiu = false;
const thumbCho: (() => void)[] = [];
const lmGoi: { path?: string; params?: { pipeline_version?: number } }[] = [];
/* HM-KT-06: sổ lệnh cắt `POST /preview-huy` — PHẢI bắt TRƯỚC nhánh `/preview` (chuỗi con), không thì lệnh cắt bị đếm
   như một khung và treo trên cổng. */
const huyGoi: { theHe?: number }[] = [];
/* 25/09 (giật slider 2.8): `POST /preview-alpha` — hệ số ghép của công thức THAY NỀN. Bắt TRƯỚC nhánh `/preview` (chuỗi
   con). `alphaCheDo`: 'lanh' = engine khai matte lạnh (`duoc:false`, thân rỗng) · 'ok' = trả 4×3 byte. */
const goiAlpha: { path?: string; maxSize?: number; params?: Record<string, any> }[] = [];
let alphaCheDo: 'lanh' | 'ok' = 'lanh';
g.fetch = (url: any, init?: any) => {
  const u = String(url);
  if (u.includes('/preview-alpha')) {
    goiAlpha.push(init?.body ? JSON.parse(String(init.body)) : {});
    const ok = alphaCheDo === 'ok';
    return Promise.resolve({
      ...taoResp(''),
      headers: { get: (h: string) => (String(h).toLowerCase() === 'x-retouch-meta' ? JSON.stringify(ok ? { duoc: true, w: 4, h: 3, ms: 1 } : { duoc: false, lyDo: 'matte-lanh', ms: 0 }) : null) },
      arrayBuffer: async () => (ok ? new Uint8Array([0, 0, 255, 255, 0, 128, 255, 255, 0, 0, 255, 255]).buffer : new ArrayBuffer(0)),
    });
  }
  if (u.includes('/preview-huy')) {
    huyGoi.push(init?.body ? JSON.parse(String(init.body)) : {});
    return Promise.resolve({ ...taoResp(''), json: async () => ({ huy: 1 }) });
  }
  if (u.includes('/lam-am-tuong-tac')) lamAmGoi.push(init?.body ? JSON.parse(String(init.body)) : {});
  if (u.endsWith('/thumb')) thumbGoi.push(init?.body ? JSON.parse(String(init.body)) : {});
  if (u.endsWith('/thumb') && thumbGiu) {
    const ban = thumbGoi[thumbGoi.length - 1]?.params?.pipeline_version;
    return new Promise((ok) => { thumbCho.push(() => ok(taoResp(`thumb-v${ban}`))); });
  }
  if (u.endsWith('/landmarks')) lmGoi.push(init?.body ? JSON.parse(String(init.body)) : {});
  if (u.includes('/tile')) tileGoi.push(u);
  if (u.includes('/preview-lut')) {
    goiLut.push(init?.body ? JSON.parse(String(init.body)) : {});
    const tra = () => ({
      ...taoResp(''),
      headers: { get: (h: string) => (String(h).toLowerCase() === 'x-retouch-meta' ? JSON.stringify({ n: 33, ms: 1 }) : null) },
      arrayBuffer: async () => new ArrayBuffer(33 * 33 * 33 * 3),
    });
    if (lutCheDo === 'hong') return Promise.reject(new Error('engine-chet'));
    if (lutCheDo === 'giu') return new Promise((ok) => { lutDangGiu.push(() => ok(tra())); });
    return Promise.resolve(tra());
  }
  if (u.includes('/lama-wait')) {
    if (choCheDo === 'hong') return Promise.reject(new Error('khong-co-route'));
    return new Promise((resolve) => {
      const muc: GoiCho = { url: u, huy: false, mo: (tra) => resolve({ ...taoResp(''), json: async () => tra }) };
      (init?.signal as AbortSignal | undefined)?.addEventListener('abort', () => { muc.huy = true; });
      goiCho.push(muc);
    });
  }
  if (u.includes('/preview')) {
    tongPreview += 1;
    dangTreo += 1;
    dinhTreo = Math.max(dinhTreo, dangTreo);
    return new Promise((resolve, reject) => {
      let daMo = false;
      const muc: any = {
        body: init?.body ? JSON.parse(String(init.body)) : {},
        huy: false,
        mo: (tag: string, meta?: Record<string, unknown>) => { if (!daMo) { daMo = true; dangTreo -= 1; } resolve(taoResp(tag, meta)); },
      };
      /* `fetch` THẬT reject ngay khi `abort()` — mô hình cũ không nối tín hiệu ấy nên một request bị huỷ
         vẫn "đang bay" mãi trong gate, và `finally` (nhả ô, rút ô chờ ra) không bao giờ chạy. Từ 18/09 tối
         có đường CẮT VIỆC NỀN (`xepHang`), nên thiếu cái này là gate không đo được chính cái nó phải đo. */
      (init?.signal as AbortSignal | undefined)?.addEventListener('abort', () => {
        if (daMo) return;
        daMo = true; dangTreo -= 1; muc.huy = true;
        reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
      });
      hangGoi.push(muc);
    });
  }
  // /thumb, /analyze, /presets… trả ngay — gate này chỉ điều khiển thứ tự của /preview.
  return Promise.resolve({
    ...taoResp(''),
    json: async () => (u.includes('/presets') ? { presets: [], dir: '/tmp' } : {}),
  });
};
g.window.fetch = g.fetch;

/* Sổ objectURL THEO TAG: createObjectURL chạy SAU hai cửa chặn, nên «tag cũ có trong sổ» ⇔
   «kết quả lỗi thời đã lọt qua cửa». Đây là phép đo chính của gate. */
const daTaoTag: string[] = [];
let demUrl = 0;
g.URL.createObjectURL = (b: any) => {
  const tag = (b && b.tag) || 'khac';
  daTaoTag.push(tag);
  demUrl += 1;
  return `blob:dua/${tag}/${demUrl}`;
};
const daThuHoi: string[] = [];
g.URL.revokeObjectURL = (url: string) => { daThuHoi.push(url); };
win.URL.createObjectURL = g.URL.createObjectURL;
win.URL.revokeObjectURL = g.URL.revokeObjectURL;

let passed = 0;
let failed = 0;
function check(name: string, ok: boolean, detail = ''): void {
  if (ok) { passed += 1; console.log(`  ✓ ${name}${detail ? ' — ' + detail : ''}`); }
  else { failed += 1; console.log(`  ✗ ${name}${detail ? ' — ' + detail : ''}`); }
}

const nghi = () => new Promise((r) => setTimeout(r, 0));
/** Waits for a condition with a TURN-bounded macrotask loop — never by the clock (§P-9 of `docs/BAY-CHUNG.md`). */
async function cho(dieuKien: () => boolean, lan = 4000): Promise<boolean> {
  for (let i = 0; i < lan; i += 1) {
    if (dieuKien()) return true;
    await nghi();
  }
  return dieuKien();
}
/**
 * Chờ điều kiện mà chỉ một TIMER THẬT của mã mới làm đúng được (việc rảnh 500 ms, hoãn ô soi 220 ms) — trần là HẠN
 * CHÓT, không phải số đo: xanh ngay khi điều kiện đúng, chỉ đỏ khi hết hạn mà vẫn vắng (cùng khuôn TUONG-04).
 */
async function choThat(dieuKien: () => boolean, hanMs: number): Promise<boolean> {
  const t0 = Date.now();
  while (Date.now() - t0 < hanMs) {
    if (dieuKien()) return true;
    await new Promise((r) => setTimeout(r, 20));
  }
  return dieuKien();
}

export async function main() {
  const { useStore, attachPreviewScheduler } = await import('../../src/store/useStore');
  const { createPreviewScheduler } = await import('../../src/retouch/preview/usePreviewScheduler');

  // Đúng cách <App> mount nó: MỘT instance, nối vào store. Gate lái store bằng action thật
  // (selectPhoto / setParam / cancelPreview) để đi qua đúng dây mà màn hình đi.
  const sched = createPreviewScheduler();
  const detach = attachPreviewScheduler(sched);
  const st = () => useStore.getState();

  st().addPhotos(['/tmp/dua/p1.JPG', '/tmp/dua/p2.JPG']);
  const [p1, p2] = st().photoIds;

  /* ── DUA-01 · đổi ảnh giữa lúc request đang bay — ảnh cũ về SAU không đè ảnh mới ───────── */
  console.log('DUA-01 · response của ảnh CŨ về sau khi đã sang ảnh mới → bị vứt, ảnh mới toàn vẹn');
  {
    st().selectPhoto(p1); // → request #1: before của p1, đang treo trên cổng
    await cho(() => hangGoi.length >= 1);
    const truoc = tongPreview;

    st().selectPhoto(p2); // cancel() + xin before p2 — nhưng #1 còn bay nên p2 chỉ nằm Ô CHỜ
    // Mở cổng #1 BÂY GIỜ: response ảnh cũ về sau khi người dùng đã sang ảnh mới — đúng ca
    // «signal sạch mà kết quả đã lỗi thời». Mock không reject theo abort là cố ý (xem đầu file).
    hangGoi[0].mo('CU1');
    // #1 bị vứt → release → ô chờ (before p2) mới được dispatch thành request #2.
    await cho(() => hangGoi.length >= 2);
    hangGoi[1].mo('MOI1');
    await cho(() => st().photos[p2]?.beforeUrl !== null);

    check('kết quả lỗi thời KHÔNG tạo objectURL (hai cửa gen/photoId chặn trước createObjectURL)',
      !daTaoTag.includes('CU1'), `tag đã tạo: [${daTaoTag.join(', ')}]`);
    check('ảnh cũ p1 không bị vẽ lén sau khi đã rời nó (beforeUrl/afterUrl vẫn trống)',
      st().photos[p1].beforeUrl === null && st().photos[p1].afterUrl === null);
    check('ảnh mới p2 nhận đúng khung của CHÍNH NÓ',
      String(st().photos[p2].beforeUrl).includes('/MOI1/'),
      String(st().photos[p2].beforeUrl));
    check('sang ảnh giữa chừng tốn đúng 1 request mới (ô chờ sâu 1, không xếp hàng)',
      tongPreview - truoc === 1, `${tongPreview - truoc} request`);
    // `after` của p2 là ALIAS của before (params mặc định) — không thêm request nào.
    check('previewState về idle sau khi khung mới lên màn', st().previewState.phase === 'idle',
      st().previewState.phase);
    st().cancelPreview(); // dọn timer idle (analyze/prefetch) để ca sau không bị chen request nền
  }

  /* ── DUA-02 · hai lượt kéo cùng ảnh đua nhau — khung cuối phải là giá trị MỚI ─────────── */
  console.log('DUA-02 · kéo 3 giá trị trong lúc request đầu còn bay → 2 request, khung cuối = giá trị cuối');
  {
    st().selectPhoto(p1); // mở lại p1 (selectPhoto p2 ở ca trước đã xoá url của nó)
    await cho(() => hangGoi.length >= 3);
    hangGoi[2].mo('NEN2');
    await cho(() => st().photos[p1]?.beforeUrl !== null && st().previewState.phase === 'idle');
    const truoc = tongPreview;
    const goc = hangGoi.length;

    // Kéo thanh Exposure (nhóm color = realtime, không phải adapt-khi-buông) 3 nấc liên tiếp.
    st().setParam('color.exposure', 0.3, 'drag');
    await cho(() => hangGoi.length >= goc + 1); // debounce 40 ms trôi → request A bay (params 0.3)
    st().setParam('color.exposure', 0.5, 'drag');
    st().setParam('color.exposure', 0.8, 'drag');
    // KHÔNG chờ đồng hồ ở đây: dù debounce của hai cú kéo sau đã trôi hay chưa, luật
    // một-request-đang-bay bảo đảm không có fetch nào mới chừng nào A chưa về — giá trị giữa
    // chỉ được GHI ĐÈ vào ô chờ. Phép đếm ngay dưới chính là bất biến đó.
    check('bất biến MỘT-request-đang-bay: kéo thêm 2 nấc khi A còn bay KHÔNG bắn thêm request nào',
      tongPreview - truoc === 1, `${tongPreview - truoc} request đang bay`);

    hangGoi[goc].mo('KHUNG-A'); // A về → được vẽ (thế hệ cấp lúc dispatch), rồi giá trị cuối mới bay
    await cho(() => hangGoi.length >= goc + 2);
    check('request A chụp params tại lúc DISPATCH (0.3), request B resnapshot giá trị CUỐI (0.8)',
      hangGoi[goc].body.params?.color?.exposure === 0.3 &&
      hangGoi[goc + 1].body.params?.color?.exposure === 0.8,
      `A=${hangGoi[goc].body.params?.color?.exposure} · B=${hangGoi[goc + 1].body.params?.color?.exposure}`);

    hangGoi[goc + 1].mo('KHUNG-B');
    await cho(() => String(st().photos[p1].afterUrl).includes('/KHUNG-B/'));
    check('khung CUỐI trên màn hình là của request MỚI (B đè A, không phải ngược lại)',
      String(st().photos[p1].afterUrl).includes('/KHUNG-B/'), String(st().photos[p1].afterUrl));
    check('3 nấc kéo → đúng 2 request tổng (ô chờ ghi đè, giá trị giữa 0.5 không ai xin)',
      tongPreview - truoc === 2, `${tongPreview - truoc} request`);
    st().cancelPreview();
  }

  /* ── DUA-03 · cancel rồi xin lại TRÊN CÙNG ảnh — cửa `gen` đứng một mình ───────────────── */
  console.log('DUA-03 · cancel() giữa chừng, xin lại cùng ảnh: response cũ về SAU không được vẽ');
  {
    const goc = hangGoi.length;
    const urlTruoc = String(st().photos[p1].afterUrl);
    st().setParam('color.exposure', 0.9, 'commit'); // commit → request C bay ngay, đang treo
    await cho(() => hangGoi.length >= goc + 1);

    st().cancelPreview(); // gen += 1 — từ giờ C là rác, dù photoId không hề đổi
    st().setParam('color.exposure', 1.0, 'commit'); // C còn giữ ô bay → lượt này nằm Ô CHỜ

    hangGoi[goc].mo('CU3'); // C về muộn — phải bị cửa `gen` vứt dù photoId vẫn khớp
    await cho(() => hangGoi.length >= goc + 2); // release của C rút ô chờ → request D bay
    check('response cũ về sau cancel KHÔNG tạo objectURL (cửa gen chặn khi photoId không đổi)',
      !daTaoTag.includes('CU3'), `tag đã tạo: [${daTaoTag.join(', ')}]`);
    check('khung cũ vẫn đứng yên trong lúc chờ (ảnh cũ ở lại tới khi có ảnh mới — §I-3)',
      String(st().photos[p1].afterUrl) === urlTruoc);

    hangGoi[goc + 1].mo('MOI3');
    await cho(() => String(st().photos[p1].afterUrl).includes('/MOI3/'));
    check('lượt xin lại sau cancel vẽ bình thường — cancel không «giết nhầm» thế hệ mới',
      String(st().photos[p1].afterUrl).includes('/MOI3/'), String(st().photos[p1].afterUrl));
    check('request D mang giá trị của lượt xin lại (1.0), không phải của lượt đã huỷ (0.9)',
      hangGoi[goc + 1].body.params?.color?.exposure === 1.0,
      `D=${hangGoi[goc + 1].body.params?.color?.exposure}`);
    st().cancelPreview();
  }

  /* ══════════════════════════════════════════════════════════════════════════════════════
     DUA-04/05/06 · CỌ × CROP — cờ `skipCrop` THẬT trong body `/preview` (RT-02 + RT-03, 06/09)
     ══════════════════════════════════════════════════════════════════════════════════════
     Đại ca báo HAI triệu chứng, và chúng là MỘT gốc — biểu thức `skipCropNow()` của scheduler:

       RT-02  «Crop theo size và Auto Crop sau Analyze/Apply trông như không áp dụng khi một
              brush từ tab khác vẫn đang được giữ; nhả brush thì crop hiện đúng.»
       RT-03  «Crop ảnh sang size khác, sang tab có brush và bật brush thì ảnh quay về khung gốc.»

     Bản trước hỏi ba cờ store TRẦN («có cọ nào đang cầm không») — không hỏi cọ ở tab nào, không
     hỏi phép cắt có chiếu ngược được không. Gate này đo ĐÚNG cái cờ đi trên dây: `skipCrop` nằm
     trong body `/preview` thật, không phải một biến nội bộ nào đó của bài kiểm.

     BA CA LÀ MỘT BỘ PHÂN BIỆT, không phải ba lần khẳng định cùng một điều: ca 05 đòi `false`
     (cọ + crop chiếu được ⇒ GIỮ khung đã cắt) còn ca 05b đòi `true` (cùng cây cọ ấy, nhưng crop
     có `angle` nên app không chiếu ngược được ⇒ vẫn phải mượn khung chưa cắt). Ai làm `skipCrop`
     thành hằng số theo chiều nào cũng đỏ một trong hai. */
  console.log('DUA-04/05/06 · cọ × crop: đổi tab tự nhả cọ, và cọ KHÔNG bắt khung về ảnh gốc');
  {
    const { useHealStore } = await import('../../src/store/useHealStore');
    const { useToolStore } = await import('../../src/store/useToolStore');
    const { useDesignStore } = await import('../../src/store/useDesignStore');

    /** Cờ `skipCrop` của lượt `/preview` KẾ TIẾP mà store phát ra. */
    const xinKhung = async (): Promise<boolean | undefined> => {
      const goc = hangGoi.length;
      st().requestPreview({ kind: 'commit', changed: new Set(['crop']) as any });
      await cho(() => hangGoi.length > goc);
      const yeu = hangGoi[hangGoi.length - 1];
      yeu.mo('CROP');
      return (yeu.body as any).skipCrop;
    };

    st().cancelPreview();
    st().selectPhoto(p1);
    await cho(() => hangGoi.length > 0);
    hangGoi[hangGoi.length - 1].mo('MO');
    /* CẮT THẬT: khác tỉ lệ gốc và LỆCH TÂM — đúng ca Đại ca dặn kiểm lại. */
    st().setParam('crop.rect', [0.2, 0.1, 0.5, 0.4] as any, 'commit');
    st().setSection('crop');
    st().setCropEditing(false);
    await cho(() => hangGoi.length > 0);
    while (hangGoi.some((g) => !(g as any).__mo)) {
      const g0 = hangGoi.find((g) => !(g as any).__mo)!;
      (g0 as any).__mo = true;
      g0.mo('X');
      await nghi();
    }

    /* ── DUA-04 · cầm cọ ở tab Chân dung rồi sang tab Cắt ⇒ cọ phải TỰ NHẢ ──────────────── */
    st().setSection('portrait');
    useHealStore.getState().setTool('quick');
    st().setParam('heal.strokes' as any, [{ mode: 'quick', radius: 0.02, points: [0.5, 0.5], enabled: true }] as any, 'commit');
    const netTruoc = JSON.stringify((st().photos[p1].params as any).heal.strokes);
    st().setSection('crop');
    check('RT-02 · đổi tab NHẢ cọ vá (Heal By Hand) — không phải bấm tay',
      useHealStore.getState().tool === 'off', `tool=${useHealStore.getState().tool}`);
    check('RT-02 · nhả cọ KHÔNG xoá nét đã vẽ',
      JSON.stringify((st().photos[p1].params as any).heal.strokes) === netTruoc);
    st().setCropEditing(false);
    check('RT-02 · sau khi nhả cọ + Apply crop, `/preview` KHÔNG còn xin khung chưa cắt',
      (await xinKhung()) === false, 'skipCrop phải là false');

    /* ── DUA-04b · bốn cây cọ còn lại cũng phải nhả ─────────────────────────────────────── */
    st().setSection('reshape');
    useToolStore.getState().setLiquifyOn(true);
    st().setSection('color');
    check('RT-02 · đổi tab nhả cọ Reshape By Hand', !useToolStore.getState().liquifyOn);
    st().setSection('bg');
    st().setBgSpotPick(true);
    st().setSection('color');
    check('RT-02 · đổi tab nhả cọ Brush leftovers (Background)', !st().bgSpotPick);
    st().setSection('design');
    useDesignStore.getState().setBrush({ on: true });
    st().setSection('color');
    check('RT-02 · đổi tab nhả cọ Design', !useDesignStore.getState().brush.on);
    st().setSection('ai');
    useToolStore.getState().setMaskGroup('ai:erase');
    st().setSection('color');
    check('RT-02 · đổi tab nhả cọ Take Brush (AI)', useToolStore.getState().maskGroup === null);
    check('RT-02 · quay lại tab cũ KHÔNG tự bật lại cọ vừa nhả',
      (() => { st().setSection('ai'); return useToolStore.getState().maskGroup === null; })());

    /* ── DUA-05 · crop chiếu được + cầm cọ ở CHÍNH tab của nó ⇒ GIỮ khung đã cắt ────────── */
    st().setSection('portrait');
    useHealStore.getState().setTool('quick');
    check('RT-03 · crop thuần rect + đang cầm cọ ⇒ `skipCrop` = false (khung GIỮ ảnh đã cắt)',
      (await xinKhung()) === false, 'skipCrop phải là false');

    /* ── DUA-05a2 · CÓ BIẾN ĐỔI mà vẫn giữ khung đã cắt — phần audit §17.5 A đòi ──────────── */
    st().setParam('crop.flip_h' as any, true as any, 'commit');
    st().setParam('crop.angle', 7 as any, 'commit');
    while (hangGoi.some((g) => !(g as any).__mo)) {
      const g0 = hangGoi.find((g) => !(g as any).__mo)!;
      (g0 as any).__mo = true;
      g0.mo('X');
      await nghi();
    }
    check('RT-03 · crop LẬT NGANG + XOAY 7° + cầm cọ ⇒ `skipCrop` = false (khung GIỮ ảnh đã cắt)',
      (await xinKhung()) === false, 'skipCrop phải là false — app dựng được ma trận cho ca này');

    /* ── DUA-05b · ĐỐI CHỨNG: ca app KHÔNG dựng được ma trận ⇒ vẫn skipCrop ─────────────────
       06/09 TỐI: ca đối chứng ĐỔI. `crop.angle` nay chiếu ngược được (ma trận dựng từ đúng chuỗi
       `geometry.point_matrix`, xem `lib/khungNet.ts` + gate `check:retouch:crop:toan`), nên nó
       không còn là đối chứng nữa. Ca còn lại là BÁM MẶT: `eye_alignment` cộng một góc do
       MediaPipe đo ở khổ chuẩn 1024px, app không có phép đo ấy và không được phép đoán. */
    st().setParam('crop.angle', 3 as any, 'commit');
    st().setParam('crop.eye_alignment' as any, true as any, 'commit');
    while (hangGoi.some((g) => !(g as any).__mo)) {
      const g0 = hangGoi.find((g) => !(g as any).__mo)!;
      (g0 as any).__mo = true;
      g0.mo('X');
      await nghi();
    }
    check('RT-03 · crop BÁM MẮT thì cọ VẪN mượn khung chưa cắt (`skipCrop` = true)',
      (await xinKhung()) === true, 'skipCrop phải là true — đây là ca app không dựng được ma trận');
    useHealStore.getState().setTool('off');
    st().cancelPreview();
  }

  /* ── DUA-LUT (17/09) — nhánh KÉO MÀU BẰNG KHỐI của `request()`: bất biến MỚI của đường xem trước ──
     Đã có khung nét của ảnh (`paramsDaVe`) + Before cùng khung cắt ⇒ kéo nhóm màu điểm-tới-điểm KHÔNG
     bắn request khung nét; xin khối `f_cũ` MỘT lần rồi `f_mới` mỗi bước; commit = đúng một request,
     khung nét về thì LUT bỏ; thanh KHÔNG GIAN vẫn đi đường khung nét. ĐƯỜNG LÙI (R3): tay ngừng mà
     không commit ⇒ tự ra khung nét; khối về MUỘN sau khi đổi ảnh ⇒ không hồi sinh lớp phủ; request
     khối HỎNG ⇒ bắn khung nét ngay và đường LUT nghỉ. */
  console.log('DUA-LUT · kéo nhóm màu bằng khối: 0 request khung nét khi kéo · commit bỏ LUT · tay ngừng tự chốt · về muộn không hồi sinh · hỏng thì lùi');
  {
    const { docLutKeo, lutDungDuoc } = await import('../../src/lib/lutKeo');
    const moHet = async (): Promise<void> => {
      while (hangGoi.some((x) => !(x as any).__mo)) {
        const g0 = hangGoi.find((x) => !(x as any).__mo)!;
        (g0 as any).__mo = true;
        g0.mo('X');
        await nghi();
      }
    };
    const ngu = (ms: number) => new Promise((r) => setTimeout(r, ms));
    // về khung cắt mặc định để Before/After CÙNG KHUNG (ca RT-03 phía trên để lại crop bám mắt)
    st().setParam('crop.eye_alignment' as any, false as any, 'commit');
    st().setParam('crop.angle', 0 as any, 'commit');
    st().setParam('heal.strokes' as any, [] as any, 'commit'); // nét heal của ca trước ⇒ scheduler sẽ đòi B′ (ca riêng bên dưới)
    st().setParam('color.exposure', 0.4, 'commit'); // một khung nét với công thức KHÁC mặc định
    for (let k = 0; k < 6; k += 1) { await cho(() => hangGoi.some((x) => !(x as any).__mo), 60); await moHet(); }
    await cho(() => st().previewState.phase === 'idle');
    const p = () => st().photos[st().photoId as string];
    check('DUA-LUT · điều kiện nền: có Before, After khác Before', !!p().beforeUrl && !!p().afterUrl && p().afterUrl !== p().beforeUrl,
      JSON.stringify({ b: p().beforeUrl, a: p().afterUrl }));

    const truoc = tongPreview;
    const lutTruoc = goiLut.length;
    st().setParam('color.temperature', 10, 'drag');
    st().setParam('color.temperature', 20, 'drag');
    st().setParam('color.temperature', 30, 'drag');
    await cho(() => docLutKeo() !== null);
    await nghi();
    check('DUA-LUT · kéo nhóm màu khi ĐÃ có khung nét: KHÔNG bắn request khung nét nào',
      tongPreview - truoc === 0, `${tongPreview - truoc} request khung nét`);
    const ds = goiLut.slice(lutTruoc);
    const cu = ds.filter((b) => b.params?.color?.exposure === 0.4 && (b.params?.color?.temperature ?? 0) === 0);
    check('DUA-LUT · khối `f_cũ` (công thức của KHUNG ĐANG HIỆN) xin ĐÚNG MỘT lần cả phiên (làm ấm lúc rảnh HOẶC bước kéo đầu), còn lại là giá trị đang kéo',
      cu.length <= 1 && goiLut.filter((b) => b.params?.color?.exposure === 0.4 && (b.params?.color?.temperature ?? 0) === 0).length === 1 &&
        ds.filter((b) => (b.params?.color?.temperature ?? 0) !== 0).every((b) => [10, 20, 30].includes(b.params?.color?.temperature)),
      JSON.stringify(ds.map((b) => b.params?.color?.temperature)));
    check('DUA-LUT · khối về ⇒ sổ mang HAI khối 33³ của đúng ảnh + đúng cặp Before/After đang hiện',
      docLutKeo()?.photoId === st().photoId && docLutKeo()?.khoiCu.length === 107811 && docLutKeo()?.khoiMoi.length === 107811 &&
        docLutKeo()?.nenAfterUrl === p().afterUrl && docLutKeo()?.nenBeforeUrl === p().beforeUrl);
    st().setParam('color.temperature', 30, 'commit');
    await cho(() => tongPreview - truoc === 1);
    check('DUA-LUT · commit = ĐÚNG MỘT request khung nét', tongPreview - truoc === 1, `${tongPreview - truoc}`);
    check('R5 · khung của commit mang `chot: true` (engine cho LaMa nền bắt đầu ngay, khỏi chờ 1,5 s lặng)',
      (hangGoi[hangGoi.length - 1].body as any).chot === true, JSON.stringify((hangGoi[hangGoi.length - 1].body as any).chot));
    check('DUA-LUT · LUT còn ĐỨNG trong lúc khung nét chưa về (không chớp về màu cũ)', docLutKeo() !== null);
    await moHet();
    await cho(() => docLutKeo() === null);
    check('DUA-LUT · khung nét của commit về ⇒ LUT bỏ', docLutKeo() === null);

    // R3 · tay NGỪNG mà không commit (Curve/HSL/grading, huỷ con trỏ): xấp xỉ không được đứng mãi
    await cho(() => st().previewState.phase === 'idle');
    const t3 = tongPreview;
    st().setParam('color.contrast', 12, 'drag');
    await cho(() => docLutKeo() !== null);
    check('R3 · đang kéo: chưa có request khung nét', tongPreview - t3 === 0);
    await ngu(750);
    check('R3 · ngừng ~0,6 s KHÔNG commit ⇒ scheduler TỰ bắn đúng một khung nét', tongPreview - t3 === 1, `${tongPreview - t3}`);
    await moHet();
    await cho(() => docLutKeo() === null);
    check('R3 · khung nét tự chốt về ⇒ LUT bỏ', docLutKeo() === null);

    // R3 · khối về MUỘN sau khi đã đổi ảnh: không hồi sinh lớp phủ lỗi thời
    await cho(() => st().previewState.phase === 'idle');
    lutCheDo = 'giu';
    st().setParam('color.contrast', 25, 'drag');
    await cho(() => lutDangGiu.length > 0);
    const anhCu = st().photoId;
    st().selectPhoto(st().photoIds.find((id) => id !== anhCu) as string);
    while (lutDangGiu.length) { lutDangGiu.shift()!(); await nghi(); }
    await ngu(30);
    check('R3 · khối của ảnh CŨ về sau khi đã sang ảnh khác ⇒ sổ vẫn rỗng', docLutKeo() === null);
    lutCheDo = 'ngay';
    await moHet();
    st().selectPhoto(anhCu as string);
    for (let k = 0; k < 4; k += 1) { await cho(() => hangGoi.some((x) => !(x as any).__mo), 60); await moHet(); }
    await cho(() => st().previewState.phase === 'idle');

    const t2 = tongPreview;
    st().setParam('color.clarity' as any, 20 as any, 'drag');
    await cho(() => tongPreview > t2);
    check('R5 · khung KÉO của thanh không gian mang `chot: false` (giữ cổng lặng — đang giữa chuỗi kéo)',
      (hangGoi[hangGoi.length - 1].body as any).chot === false, JSON.stringify((hangGoi[hangGoi.length - 1].body as any).chot));
    check('DUA-LUT · thanh KHÔNG GIAN (clarity) vẫn đi đường khung nét — khối không biểu diễn được',
      tongPreview - t2 === 1 && docLutKeo() === null, `${tongPreview - t2} request`);
    await moHet();
    await cho(() => st().previewState.phase === 'idle');

    /* B′ — công thức DỜI PIXEL sau màu (bóp mặt): Δf phải tra vào ảnh «trước màu» ĐÃ dời hình, không phải
       Before của Viewer. Scheduler xin B′ NGAY khi khung nét của công thức ấy lên (làm ấm lúc rảnh): một
       `/preview` KHÔNG mang nhóm màu; cú kéo kế đi đường khối với `nenBeforeUrl` = B′. */
    const t5 = hangGoi.length;
    dinhTreo = dangTreo; // CORE-01: đo ĐỈNH số `/preview` cùng bay trong đúng ca có B′
    st().setParam('reshape.jaw_l' as any, 40 as any, 'commit');
    for (let k = 0; k < 5; k += 1) { await cho(() => hangGoi.some((x) => !(x as any).__mo), 60); await moHet(); }
    await cho(() => st().previewState.phase === 'idle');
    const moiGoi = hangGoi.slice(t5).map((x) => x.body.params ?? {});
    const goiNen = moiGoi.filter((q) => !('color' in q) && 'reshape' in q);
    check('B′ · khung nét của công thức có bóp mặt lên ⇒ xin B′ ĐÚNG MỘT lần (crop/heal/reshape/liquify, KHÔNG có nhóm màu/da)',
      goiNen.length === 1 && !('skin' in (goiNen[0] as object)), JSON.stringify(moiGoi.map((q) => Object.keys(q).length)));
    check('PV-03 · B′ mang `pipeline_version` của ảnh (cùng phiên nét + cùng luật hình học với After)',
      goiNen.length === 1 && (goiNen[0] as any).pipeline_version === p().params.pipeline_version,
      JSON.stringify({ nen: (goiNen[0] as any)?.pipeline_version, anh: p().params.pipeline_version }));
    check('CORE-01 · B′ đi QUA bộ điều phối: không lúc nào có hai `/preview` cùng bay',
      dinhTreo <= 1, `đỉnh ${dinhTreo} request cùng bay`);
    {
      const bNen = hangGoi.slice(t5).map((x) => x.body as any).find((b) => !('color' in (b.params ?? {})) && 'reshape' in (b.params ?? {}));
      const bAfter = hangGoi.slice(t5).map((x) => x.body as any).find((b) => 'color' in (b.params ?? {}));
      check('CORE-01 · B′ mang `khongDem` (engine không cho nó đè ô đệm K=1 của After); khung After thì KHÔNG',
        bNen?.khongDem === true && bAfter?.khongDem === undefined && bNen?.skipCrop === false,
        JSON.stringify({ nen: bNen?.khongDem, after: bAfter?.khongDem }));
    }
    /* CORE-01 · ca PHÂN BIỆT của luật một-request: B′ CÒN BAY mà người dùng chốt một thanh. Bản 1.9: B′ là
       `apiPreview` bắn ngang, ô đang-bay trống ⇒ khung chốt bay SONG SONG (đỉnh 2 — đo ở đầu
       `usePreviewScheduler.ts`: song song là chậm CẢ HAI). Bản đầu 18/09: B′ vào ô đang-bay, khung chốt XẾP
       HÀNG sau nó — đỉnh về 1 nhưng cú chốt ăn trọn một lượt B′ (ĐO `evidence/C/p3/do11_gia_cua_B2.json`:
       121,8 ms ở 1600 px, 224,3 ms ở 2600 px) cộng thẳng vào ngân sách 600 ms. Nay: người dùng cần ô thì
       việc NỀN bị CẮT (`xepHang`) — đỉnh vẫn 1, mà khung chốt bắt đầu ngay. */
    {
      const gocB = hangGoi.length;
      st().setParam('reshape.jaw_l' as any, 41 as any, 'commit'); // bộ hình học mới ⇒ B′ mới sau khung chốt
      await cho(() => hangGoi.length === gocB + 1);
      (hangGoi[gocB] as any).__mo = true;
      hangGoi[gocB].mo('X');
      await cho(() => hangGoi.length === gocB + 2); // B′ đang bay, CHƯA mở
      const b2 = hangGoi[gocB + 1] as any;
      dinhTreo = dangTreo;
      st().setParam('color.exposure', 0.45, 'commit');
      await nghi(); await nghi();
      check('CORE-01 · chốt một thanh trong lúc B′ còn bay ⇒ B′ bị CẮT và khung chốt bay NGAY (đỉnh 1; bản 1.9: 2)',
        dinhTreo === 1 && b2.huy === true && hangGoi.length === gocB + 3 &&
          'color' in ((hangGoi[gocB + 2] as any).body.params ?? {}),
        `đỉnh ${dinhTreo} · B′ huỷ ${b2.huy} · ${hangGoi.length - gocB} request`);
      for (let k = 0; k < 5; k += 1) { await cho(() => hangGoi.some((x) => !(x as any).__mo), 60); await moHet(); }
      await cho(() => st().previewState.phase === 'idle');
      check('CORE-01 · …và khung chốt vẫn tới (giá trị cuối lên màn)',
        hangGoi.slice(gocB).some((x) => x.body.params?.color?.exposure === 0.45), '');
      check('CORE-01 · B′ bị cắt ⇒ dấu «đang xin» được nhả, không kẹt vĩnh viễn',
        sched.soDo().nenTruocDangXin === 0, JSON.stringify(sched.soDo()));
    }
    const t6 = tongPreview;
    st().setParam('color.temperature', 9, 'drag');
    await cho(() => docLutKeo() !== null);
    check('B′ · cú kéo màu kế đi đường KHỐI ngay (0 request khung nét), Δf tra vào B′ chứ không phải Before của Viewer',
      tongPreview - t6 === 0 && !!docLutKeo() && docLutKeo()?.nenBeforeUrl !== p().beforeUrl && String(docLutKeo()?.nenBeforeUrl).startsWith('blob:'),
      JSON.stringify({ req: tongPreview - t6, nen: docLutKeo()?.nenBeforeUrl, before: p().beforeUrl }));
    st().setParam('color.temperature', 9, 'commit');
    for (let k = 0; k < 3; k += 1) { await cho(() => hangGoi.some((x) => !(x as any).__mo), 60); await moHet(); }
    await cho(() => st().previewState.phase === 'idle');

    /* REVIEW 17/09 · khung chốt của thanh A về GIỮA cú kéo LUT của thanh B: nó mang giá trị B CŨ — không được tắt
       lưới «tay ngừng» theo nó (bản đầu tắt ⇒ màn hình đứng ở giá trị cũ, không còn ai hẹn gì). */
    await cho(() => st().previewState.phase === 'idle');
    {
      const t5 = tongPreview;
      st().setParam('color.exposure', 0.5, 'commit'); // khung chốt của A — CHƯA mở
      await cho(() => tongPreview - t5 === 1);
      st().setParam('color.contrast', 20, 'drag'); // kéo B bằng LUT trong lúc khung A còn bay
      await cho(() => docLutKeo() !== null);
      check('REVIEW · kéo B trong lúc khung chốt của A còn bay: vẫn đi đường LUT (chưa thêm request khung nét)', tongPreview - t5 === 1, `${tongPreview - t5}`);
      await moHet(); // khung A về: exposure 0,5 · contrast CŨ
      await nghi();
      await ngu(750);
      const cuoi = hangGoi[hangGoi.length - 1].body as any;
      check('REVIEW · khung A (giá trị B cũ) về giữa cú kéo ⇒ lưới «tay ngừng» VẪN bắn một khung nét mang giá trị B MỚI',
        tongPreview - t5 === 2 && cuoi.params?.color?.contrast === 20, `${tongPreview - t5} request · contrast cuối ${cuoi.params?.color?.contrast}`);
      check('REVIEW · khung «tay ngừng» KHÔNG mang `chot` (tay còn đè: không mở cổng lặng LaMa giữa cú kéo)', cuoi.chot !== true, JSON.stringify(cuoi.chot));
      await moHet();
      await cho(() => docLutKeo() === null);
      await cho(() => st().previewState.phase === 'idle');
    }

    /* REVIEW 17/09 · VÒNG ĐUỔI LaMa không được chen vào cú kéo LUT: bản đầu cứ 400 ms bắn một `/preview` `chot=true`
       mang giá trị GIỮA cú kéo (đường LUT không giữ `inflight`/`debounceTimer` bận nên luật nhường cũ không thấy). */
    {
      const t6 = tongPreview;
      st().setParam('color.exposure', 0.6, 'commit');
      await cho(() => tongPreview - t6 === 1);
      const gChot = hangGoi[hangGoi.length - 1];
      (gChot as any).__mo = true;
      gChot.mo('X', { lamaPending: true }); // khung chốt khai LaMa còn nợ ⇒ vòng đuổi lên dây (400 ms)
      await cho(() => st().previewState.phase === 'idle');
      const t6b = tongPreview;
      for (let k = 1; k <= 6; k += 1) { st().setParam('color.temperature', 30 + k, 'drag'); await ngu(200); } // 1,2 s kéo LUT liên tục
      check('REVIEW · 1,2 s kéo LUT sau một khung `lamaPending`: vòng đuổi KHÔNG bắn request khung nét nào giữa cú kéo',
        tongPreview - t6b === 0, `${tongPreview - t6b} request chen vào`);
      st().setParam('color.temperature', 36, 'commit');
      await cho(() => tongPreview - t6b === 1);
      check('REVIEW · buông ⇒ đúng một khung chốt (`chot: true`, mang giá trị cuối)',
        tongPreview - t6b === 1 && (hangGoi[hangGoi.length - 1].body as any).chot === true && hangGoi[hangGoi.length - 1].body.params?.color?.temperature === 36,
        `${tongPreview - t6b}`);
      await moHet();
      await cho(() => docLutKeo() === null);
      await cho(() => st().previewState.phase === 'idle');
    }

    /* ══ CORE-01 (18/09) · ĐẨY «LaMa XONG» + TRẠNG THÁI «ĐANG VÁ» ═══════════════════════════════════════════════
       Engine khai `lamaMoc` ⇒ app NGỦ trên `/lama-wait` thay vì hỏi mỗi 400 ms; được đánh thức thì xin khung ghép
       NGAY; lượt hỏi trúng ô còn treo (`khongDoi`) KHÔNG đổi `afterUrl`; suốt lúc ấy store khai `previewRefining`
       dù `previewState` đã idle; đổi ảnh thì lượt chờ bị huỷ và câu trả lời về muộn không châm được gì. */
    {
      const moGoi = (tag: string, meta?: Record<string, unknown>): void => {
        const g0 = hangGoi[hangGoi.length - 1];
        (g0 as any).__mo = true;
        g0.mo(tag, meta);
      };
      await cho(() => st().previewState.phase === 'idle');
      const c0 = goiCho.length;
      const t7 = tongPreview;
      st().setParam('color.exposure', 0.65, 'commit');
      await cho(() => tongPreview - t7 === 1);
      moGoi('TAM', { lamaPending: true, lamaMoc: 7 });
      await cho(() => goiCho.length === c0 + 1);
      check('CORE-01 · khung tạm (lamaPending + lamaMoc) ⇒ app NGỦ trên `/lama-wait?moc=7` — đúng một lượt',
        goiCho.length === c0 + 1 && /[?&]moc=7(&|$)/.test(goiCho[c0].url), goiCho[c0]?.url);
      check('CORE-01 · bản tạm KHÔNG đóng vai bản xong: previewState idle NHƯNG previewRefining = true',
        st().previewState.phase === 'idle' && st().previewRefining === true,
        JSON.stringify({ pha: st().previewState.phase, va: st().previewRefining }));
      const urlTam = String(p().afterUrl);
      await ngu(650); // > LAMA_POLL_MS: bản 1.9 đã bắn ít nhất một lượt hỏi ở đây
      check('CORE-01 · trong lúc ngủ chờ: KHÔNG có lượt hỏi 400 ms nào (0 request khung nét)',
        tongPreview - t7 === 1, `${tongPreview - t7 - 1} lượt hỏi chen vào`);

      goiCho[c0].mo({ moc: 8, changed: true }); // trạm nền vừa ghi xong MỘT ô (có thể của mặt/ảnh khác)
      await cho(() => tongPreview - t7 === 2);
      const bHoi = hangGoi[hangGoi.length - 1].body as any;
      check('CORE-01 · được đánh thức ⇒ xin khung ghép NGAY: `lamaPoll: true`, KHÔNG `chot`, cùng công thức',
        tongPreview - t7 === 2 && bHoi.lamaPoll === true && bHoi.chot === false && bHoi.params?.color?.exposure === 0.65,
        JSON.stringify({ lamaPoll: bHoi.lamaPoll, chot: bHoi.chot }));
      const tagTruoc = daTaoTag.length;
      moGoi('RONG', { lamaPending: true, lamaMoc: 8, khongDoi: true }); // ô vẫn treo: engine trả thân rỗng
      await cho(() => goiCho.length === c0 + 2);
      check('CORE-01 · lượt hỏi trúng ô còn treo (`khongDoi`) ⇒ KHÔNG đổi afterUrl, KHÔNG tạo objectURL, vẫn «đang vá»',
        String(p().afterUrl) === urlTam && daTaoTag.length === tagTruoc && st().previewRefining === true,
        JSON.stringify({ url: p().afterUrl, tag: daTaoTag.slice(tagTruoc) }));
      check('CORE-01 · …và ngủ tiếp với số-đời MỚI (`moc=8`), không quay vòng trên số cũ',
        goiCho.length === c0 + 2 && /[?&]moc=8(&|$)/.test(goiCho[c0 + 1].url), goiCho[c0 + 1]?.url);

      goiCho[c0 + 1].mo({ moc: 9, changed: true });
      await cho(() => tongPreview - t7 === 3);
      moGoi('GHEP', { lamaPending: false, lamaMoc: 9 });
      await cho(() => String(p().afterUrl).includes('/GHEP/'));
      check('CORE-01 · khung ghép về ⇒ lên màn, previewRefining tắt, không còn lượt chờ nào mới',
        String(p().afterUrl).includes('/GHEP/') && st().previewRefining === false && goiCho.length === c0 + 2,
        JSON.stringify({ url: p().afterUrl, va: st().previewRefining, cho: goiCho.length - c0 }));

      // ĐỔI ẢNH GIỮA LÚC NGỦ CHỜ: lượt chờ bị huỷ (AbortController), cờ tắt, câu trả lời về MUỘN không châm được gì.
      const t8 = tongPreview;
      st().setParam('color.exposure', 0.66, 'commit');
      await cho(() => tongPreview - t8 === 1);
      moGoi('TAM2', { lamaPending: true, lamaMoc: 9 });
      await cho(() => goiCho.length === c0 + 3);
      const anhDangMo = st().photoId as string;
      st().selectPhoto(st().photoIds.find((id) => id !== anhDangMo) as string);
      check('CORE-01 · đổi ảnh ⇒ lượt `/lama-wait` của ảnh cũ bị HUỶ và previewRefining tắt ngay',
        goiCho[c0 + 2].huy === true && st().previewRefining === false,
        JSON.stringify({ huy: goiCho[c0 + 2].huy, va: st().previewRefining }));
      await moHet();
      for (let k = 0; k < 3; k += 1) { await cho(() => hangGoi.some((x) => !(x as any).__mo), 60); await moHet(); }
      await cho(() => st().previewState.phase === 'idle');
      const t9 = tongPreview;
      goiCho[c0 + 2].mo({ moc: 10, changed: true }); // về MUỘN, sau khi đã sang ảnh khác
      await ngu(60);
      check('CORE-01 · câu trả lời `/lama-wait` của ảnh CŨ về muộn ⇒ không bắn request nào (con dấu sở hữu chặn)',
        tongPreview - t9 === 0, `${tongPreview - t9} request`);
      st().selectPhoto(anhDangMo);
      for (let k = 0; k < 4; k += 1) { await cho(() => hangGoi.some((x) => !(x as any).__mo), 60); await moHet(); }
      await cho(() => st().previewState.phase === 'idle');

      // ROUTE HỎNG (engine lạ): lùi về vòng hỏi 400 ms — đúng hành vi trước 1.9, cờ «đang vá» vẫn đúng.
      choCheDo = 'hong';
      const t10 = tongPreview;
      st().setParam('color.exposure', 0.67, 'commit');
      await cho(() => tongPreview - t10 === 1);
      moGoi('TAM3', { lamaPending: true, lamaMoc: 10 });
      await cho(() => st().previewRefining === true);
      await ngu(650);
      check('CORE-01 · `/lama-wait` hỏng ⇒ vòng hỏi 400 ms tự gánh (có lượt `lamaPoll` sau ~0,4 s)',
        tongPreview - t10 === 2 && (hangGoi[hangGoi.length - 1].body as any).lamaPoll === true, `${tongPreview - t10} request`);
      moGoi('GHEP3', { lamaPending: false });
      await cho(() => st().previewRefining === false);
      check('CORE-01 · khung đủ về qua đường lùi ⇒ previewRefining tắt', st().previewRefining === false && String(p().afterUrl).includes('/GHEP3/'));
      choCheDo = 'giu';
      await cho(() => st().previewState.phase === 'idle');
    }

    // R3 · request khối HỎNG: bắn khung nét NGAY cho giá trị đang kéo, đường LUT nghỉ (để CUỐI khối — nó đóng đường LUT 3 s)
    lutCheDo = 'hong';
    const t4 = tongPreview;
    st().setParam('color.exposure', 0.7, 'drag');
    await cho(() => tongPreview - t4 === 1);
    check('R3 · `/preview-lut` hỏng ⇒ lùi NGAY về đường khung nét (đúng một request, mang giá trị đang kéo)',
      tongPreview - t4 === 1 && hangGoi[hangGoi.length - 1].body.params?.color?.exposure === 0.7,
      `${tongPreview - t4} request`);
    check('R3 · sau lỗi: không có lớp phủ, và đường LUT đang NGHỈ', docLutKeo() === null && lutDungDuoc() === false);
    lutCheDo = 'ngay';
    await moHet();
    st().cancelPreview();
  }

  /* ── CORE-01 · R2 TỒN DƯ (18/09) — KHUNG CHÁY VÌ CÔNG THỨC THÌ KHÔNG ĐI ĐƯỜNG LUT ────────────────────
     Lớp LUT dựng khung tạm bằng `After_cũ + Δf(B′)`. Ở pixel `After_cũ` đã chạm trần, thông tin đã mất và
     phép cộng không dựng lại được — đo trên công thức TRỘN của Boss (có bóp mặt), ảnh «Photos Big Size»:
     cú kéo GỠ KẸP (2,16 % pixel kẹp DO CÔNG THỨC) lệch TB 12,97 · p99 32,2 TRONG vùng kẹp và THẤY ĐƯỢC ở
     ảnh cắt khớp (môi đỏ gắt hơn, quầng đỏ trên môi trên: `evidence/C/p2/r2dai/exposure_kep__kep0.png`),
     trong khi cú kéo 0,35 % thì không phân biệt được.

     THƯỚC ĐO PHẢI LÀ `kepMoi`, KHÔNG PHẢI `kep` TUYỆT ĐỐI (sửa 18/09 tối, `p3/do10_kep_ba_thuoc.json`):
     ảnh thật nền trắng/áo trắng cháy sẵn từ máy ảnh có 12–48 % kẹp tuyệt đối, và ba trên tám ảnh thật với
     công thức Boss vượt trần 1 % tuyệt đối trong khi phần cháy DO CÔNG THỨC chỉ 0,13–0,90 %. Ca thứ ba
     dưới đây khoá đúng cái đó lại: `kep` cao chót vót + `kepMoi` thấp ⇒ VẪN đi đường LUT.

     Khối tự dựng tiền đề của mình: gỡ bóp mặt của khối B′ ở trên (để nền «trước màu» là chính `beforeUrl`,
     không phải một job B′ phải chờ), rồi CHỨNG MINH đường LUT đang sống trước khi dùng nó làm đối chứng. */
  console.log('CORE-01 · R2 — khung cháy VÌ công thức ⇒ kéo màu KHÔNG đi lớp LUT (khung tạm «trước màu» từ bản 4, khung nét dưới bản 4)');
  {
    let kepGia = 0.003;                       // kẹp DO CÔNG THỨC — dưới trần 1 %
    let kepTuyetDoiGia = 0.004;               // kẹp tuyệt đối — mặc định đi cùng, ca 3 tách hẳn ra
    const moHetR2 = async (): Promise<void> => {
      while (hangGoi.some((x) => !(x as any).__mo)) {
        const g = hangGoi.find((x) => !(x as any).__mo)!;
        (g as any).__mo = true;
        g.mo('R2', { kep: kepTuyetDoiGia, kepMoi: kepGia });
        await cho(() => true, 30);
      }
    };
    const { docLutKeo, lutDungDuoc } = await import('../../src/lib/lutKeo');
    /** Một cú kéo bốn bước rồi đợi đường nào đó đáp — trả về số khối LUT và số khung nét phát sinh. */
    const keoBonBuoc = async (goc: number): Promise<{ lut: number; net: number }> => {
      const l0 = goiLut.length; const r0 = tongPreview;
      for (let k = 1; k <= 4; k += 1) { st().setParam('color.exposure', goc + k * 0.02, 'drag'); await cho(() => true, 20); }
      await cho(() => goiLut.length > l0 || tongPreview > r0, 1500);
      return { lut: goiLut.length - l0, net: tongPreview - r0 };
    };
    /** Chốt một giá trị và vét sạch hàng đợi — đưa `kepMoi` hiện hành vào khung `after` đang hiện. */
    const chot = async (gt: number): Promise<void> => {
      st().setParam('color.exposure', gt, 'commit');
      for (let k = 0; k < 4; k += 1) { await cho(() => hangGoi.some((x) => !(x as any).__mo), 60); await moHetR2(); }
      await cho(() => st().previewState.phase === 'idle');
      await cho(() => docLutKeo() === null, 1500);
    };

    st().cancelPreview();
    await cho(() => st().previewState.phase === 'idle');
    // TIỀN ĐỀ: khối B′ ở trên để lại `reshape.jaw_l = 41`, tức `canNenRieng` ⇒ nền «trước màu» phải là một
    // job B′ riêng. Khối này không đo vòng đời B′ (khối trên đo rồi) mà đo LUẬT KẸP, nên gỡ bóp mặt ra để
    // nền là chính `beforeUrl` — bằng không đối chứng dương đo nhầm «B′ chưa về» thành «luật kẹp chặn».
    st().setParam('reshape.jaw_l' as any, 0 as any, 'commit');
    await chot(0.5);
    // TIỀN ĐỀ 2: ca R3 «request khối HỎNG» ngay phía trên cho đường LUT NGHỈ 3 s (`NGHI_SAU_LOI_MS`).
    // Không đợi hết giấc ấy thì đối chứng dương đo nhầm giấc ngủ của R3 thành luật kẹp của R2 — đúng
    // cái làm khối này ĐỎ suốt từ lúc ra đời.
    await cho(() => lutDungDuoc(), 4000);
    const pR2 = () => st().photos[st().photoId as string];
    check('CORE-01 · R2 · tiền đề: có Before, After khác Before, đường LUT RẢNH và DÙNG ĐƯỢC',
      !!pR2().beforeUrl && !!pR2().afterUrl && pR2().afterUrl !== pR2().beforeUrl && docLutKeo() === null && lutDungDuoc(),
      JSON.stringify({ b: !!pR2().beforeUrl, a: !!pR2().afterUrl, khac: pR2().afterUrl !== pR2().beforeUrl, dung: lutDungDuoc() }));

    const a = await keoBonBuoc(0.5);
    check('CORE-01 · R2 · đối chứng dương: cháy do công thức 0,3 % ⇒ cú kéo màu VẪN đi lớp LUT',
      a.lut > 0, `lut +${a.lut} · preview +${a.net}`);

    kepGia = 0.031; kepTuyetDoiGia = 0.035;   // 3,1 % DO CÔNG THỨC — trên trần: khung đã cháy vì công thức
    await chot(0.58);
    const b = await keoBonBuoc(0.58);
    check('CORE-01 · R2 · cháy do công thức 3,1 % ⇒ KHÔNG xin khối LUT nào, đi khung preview (tạm/nét — TUONG-10)',
      b.lut === 0 && b.net > 0, `lut +${b.lut} · preview +${b.net}`);
    await moHetR2();
    await cho(() => st().previewState.phase === 'idle');

    // CA BA — cái mà luật cũ (kẹp TUYỆT ĐỐI) làm hỏng. Ảnh thật nền trắng: 40 % khung chạm trần, nhưng
    // chẳng pixel nào cháy VÌ công thức. Δf tính đúng ở đấy vì B′ cũng đã 1,0. Phải đi đường LUT.
    kepGia = 0.002; kepTuyetDoiGia = 0.40;
    await chot(0.66);
    const c = await keoBonBuoc(0.66);
    check('CORE-01 · R2 · nền trắng cháy SẴN 40 % (kẹp tuyệt đối) nhưng do công thức chỉ 0,2 % ⇒ VẪN đi lớp LUT',
      c.lut > 0, `kep 0,40 · kepMoi 0,002 ⇒ lut +${c.lut} · preview +${c.net}`);
    await moHetR2();
    await cho(() => st().previewState.phase === 'idle');

    // Engine cũ không khai `kepMoi` ⇒ không được chặn mù (hành vi trước 18/09).
    kepGia = undefined as unknown as number; kepTuyetDoiGia = 0.40;
    await chot(0.74);
    const d = await keoBonBuoc(0.74);
    check('CORE-01 · R2 · engine cũ (không khai `kepMoi`) ⇒ không chặn, đi lớp LUT như trước 18/09',
      d.lut > 0, `lut +${d.lut} · preview +${d.net}`);
    await moHetR2();
    await cho(() => st().previewState.phase === 'idle');
    st().cancelPreview();
  }

  /* ── GHEP-01..05 · KÉO MÀU TRÊN CÔNG THỨC THAY NỀN (25/09 — giật slider 2.8) ────────────────────────────────────
     Trước 25/09 `needsMatte` đẩy MỌI cú kéo màu của công thức đổi nền sang khung nét (đo trên công thức thật của Boss: 1
     khung/~1,4 s). Nay phép ghép TUYẾN TÍNH (`lutGhepDuoc`) đi lớp LUT nhân Δf với hệ số ghép `/preview-alpha` của ĐÚNG
     khung đang hiện. Canh: (01) matte lạnh ⇒ vẫn khung nét, không LUT; (02) matte nóng ⇒ hệ số xin SẴN sau khung nét,
     cú kéo KHÔNG bắn khung nét nào và bản ghi LUT mang hệ số 4×3 · (03) commit ⇒ đúng MỘT khung nét, LUT bỏ; (04) khử ám
     `spill` bật ⇒ phép ghép đọc màu ⇒ khung nét, KHÔNG xin hệ số; (05) nền `keep` ⇒ LUT như cũ, bản ghi không có hệ số. */
  console.log('GHEP-01..05 · kéo màu trên công thức thay nền: LUT × hệ số ghép khi phép ghép tuyến tính, khung nét khi không');
  {
    const { docLutKeo } = await import('../../src/lib/lutKeo');
    const ngu = (ms: number) => new Promise((r) => setTimeout(r, ms));
    const moHet = async (): Promise<void> => {
      while (hangGoi.some((x) => !(x as any).__mo)) {
        const g0 = hangGoi.find((x) => !(x as any).__mo)!;
        (g0 as any).__mo = true;
        g0.mo('X');
        await nghi();
      }
    };
    const yen = async (): Promise<void> => {
      for (let k = 0; k < 6; k += 1) { await cho(() => hangGoi.some((x) => !(x as any).__mo), 60); await moHet(); }
      await cho(() => st().previewState.phase === 'idle');
      await cho(() => docLutKeo() === null);
    };
    const pA = () => st().photos[st().photoId as string];
    const datMatte = (ms: number) => useStore.setState({ matteResults: { ...st().matteResults, [pA().path]: { ready: true, cached: true, ms } as any } });
    await yen();
    datMatte(1);
    alphaCheDo = 'lanh';
    st().setParam('background.mode' as any, 'color' as any, 'commit');
    await yen();
    // 01 — matte LẠNH: engine khai `duoc:false` ⇒ kéo màu đi khung nét, không dựng lớp LUT nào.
    {
      const a0 = goiAlpha.length; const t0 = tongPreview;
      for (let k = 1; k <= 4; k += 1) { st().setParam('color.temperature', 40 + k, 'drag'); await ngu(60); }
      await cho(() => tongPreview > t0, 1500);
      check('GHEP-01 · thay nền + matte LẠNH ⇒ kéo màu đi KHUNG NÉT (không lớp LUT)', docLutKeo() === null && tongPreview > t0,
        `${tongPreview - t0} request · lut ${docLutKeo() !== null}`);
      check('GHEP-01 · hệ số ghép lạnh được NHỚ theo khoá — không hỏi lại mỗi nấc thanh', goiAlpha.length - a0 <= 1, `${goiAlpha.length - a0} lượt /preview-alpha`);
      st().setParam('color.temperature', 44, 'commit');
      await yen();
    }
    // 02/03 — matte NÓNG (trạng thái matte đổi ⇒ khoá đổi ⇒ xin lại): hệ số xin SẴN sau khung nét, cú kéo thuần LUT.
    {
      alphaCheDo = 'ok';
      datMatte(2);
      st().setParam('color.tint', 3, 'commit');
      await yen();
      await cho(() => goiAlpha.length > 0 && goiAlpha[goiAlpha.length - 1].params?.color?.tint === 3, 1500);
      await ngu(30);
      const cuoiAlpha = goiAlpha[goiAlpha.length - 1];
      check('GHEP-02 · khung nét của công thức thay nền về ⇒ hệ số ghép xin SẴN (đúng ảnh, đúng khổ nonce, công thức ĐANG HIỆN)',
        cuoiAlpha?.path === pA().path && cuoiAlpha?.maxSize === st().previewNonce && cuoiAlpha?.params?.background?.mode === 'color',
        JSON.stringify({ path: cuoiAlpha?.path, maxSize: cuoiAlpha?.maxSize, nonce: st().previewNonce }));
      const t1 = tongPreview;
      st().setParam('color.temperature', 50, 'drag');
      st().setParam('color.temperature', 55, 'drag');
      await cho(() => docLutKeo() !== null, 1500);
      await nghi();
      const l = docLutKeo();
      check('GHEP-02 · kéo màu trên thay nền + matte NÓNG: KHÔNG bắn khung nét, lớp LUT mang hệ số ghép 4×3',
        tongPreview - t1 === 0 && !!l?.alpha && l.alpha.w === 4 && l.alpha.h === 3 && l.alpha.data.length === 12 && l.alpha.data[2] === 255,
        `${tongPreview - t1} request · alpha ${JSON.stringify(l?.alpha ? { w: l.alpha.w, h: l.alpha.h } : null)}`);
      st().setParam('color.temperature', 55, 'commit');
      await cho(() => tongPreview - t1 === 1);
      check('GHEP-03 · buông ⇒ ĐÚNG MỘT khung nét `chot`, mang giá trị cuối', tongPreview - t1 === 1 &&
        (hangGoi[hangGoi.length - 1].body as any).chot === true && hangGoi[hangGoi.length - 1].body.params?.color?.temperature === 55, `${tongPreview - t1}`);
      await moHet();
      await cho(() => docLutKeo() === null);
      check('GHEP-03 · khung nét về ⇒ lớp LUT bỏ', docLutKeo() === null);
      await yen();
    }
    // 04 — khử ám `spill` bật: phép ghép ĐỌC màu của F ⇒ không tuyến tính ⇒ khung nét, và không xin hệ số nào.
    {
      st().setParam('background.spill' as any, 30 as any, 'commit');
      await yen();
      const a0 = goiAlpha.length; const t0 = tongPreview;
      for (let k = 1; k <= 4; k += 1) { st().setParam('color.temperature', 60 + k, 'drag'); await ngu(60); }
      await cho(() => tongPreview > t0, 1500);
      check('GHEP-04 · thay nền + khử ám (phép ghép đọc màu) ⇒ khung nét, KHÔNG lớp LUT, KHÔNG xin hệ số ghép',
        docLutKeo() === null && tongPreview > t0 && goiAlpha.length === a0, `${tongPreview - t0} request · ${goiAlpha.length - a0} /preview-alpha`);
      st().setParam('color.temperature', 64, 'commit');
      await yen();
    }
    // 04b — khung ĐANG HIỆN còn nền trắng, công thức vừa về `keep` (khung chốt chưa về) ⇒ kéo màu KHÔNG đi LUT (Δf α≡1 sẽ
    // nhuộm tấm trắng đang hiện); khung chốt về rồi mới được LUT.
    {
      st().setParam('background.spill' as any, 0 as any, 'commit');
      await yen();
      const t0 = tongPreview;
      st().setParam('background.mode' as any, 'keep' as any, 'commit');
      await cho(() => tongPreview - t0 === 1);
      st().setParam('color.temperature', 66, 'drag');
      await ngu(60);
      check('GHEP-04b · đổi nền trắng → keep, khung chốt CHƯA về, kéo màu ngay ⇒ KHÔNG lớp LUT (nền khung đang hiện ≠ nền đang kéo)',
        docLutKeo() === null, `lut ${docLutKeo() !== null}`);
      st().setParam('color.temperature', 66, 'commit');
      await yen();
    }
    // 05 — về nền `keep`: đường LUT cũ, bản ghi KHÔNG mang hệ số (α ≡ 1, trùng phép trước 25/09).
    {
      await yen();
      const a0 = goiAlpha.length; const t0 = tongPreview;
      st().setParam('color.temperature', 70, 'drag');
      await cho(() => docLutKeo() !== null, 1500);
      await nghi();
      check('GHEP-05 · nền keep ⇒ đường LUT như trước 25/09: không khung nét, bản ghi không có hệ số ghép, không xin /preview-alpha',
        tongPreview - t0 === 0 && docLutKeo() !== null && !docLutKeo()?.alpha && goiAlpha.length === a0,
        `${tongPreview - t0} request · alpha ${String(!!docLutKeo()?.alpha)} · ${goiAlpha.length - a0} /preview-alpha`);
      st().setParam('color.temperature', 70, 'commit');
      await yen();
    }
  }

  /* ── CORE-01 · F — SỔ THEO `photoId` CỦA BỘ ĐIỀU PHỐI CÓ TRẦN ─────────────────────────────────────────────
     Bản 1.9: `paramsDaVe` (công thức — kèm nét cọ — của khung đang hiện, theo ảnh) chỉ LỚN LÊN: duyệt N ảnh là N bộ
     nằm lại tới lúc tắt app. Nay store báo `quen()` khi ảnh rời LRU ba-ảnh của preview hoặc bị gỡ. */
  console.log('CORE-01 · F — sổ theo photoId của bộ điều phối được cắt tỉa khi ảnh rời LRU / bị gỡ');
  {
    const moHet = async (): Promise<void> => {
      while (hangGoi.some((x) => !(x as any).__mo)) {
        const g0 = hangGoi.find((x) => !(x as any).__mo)!;
        (g0 as any).__mo = true;
        g0.mo('F');
        await nghi();
      }
    };
    const moAnh = async (id: string, gt: number): Promise<void> => {
      st().selectPhoto(id);
      st().setParam('color.exposure', gt, 'commit');
      for (let k = 0; k < 5; k += 1) { await cho(() => hangGoi.some((x) => !(x as any).__mo), 60); await moHet(); }
      await cho(() => st().previewState.phase === 'idle');
    };
    st().cancelPreview();
    st().addPhotos(['/tmp/dua/p3.JPG', '/tmp/dua/p4.JPG']);
    const [, , p3, p4] = st().photoIds;
    await moAnh(p1, 0.21); await moAnh(p2, 0.22); await moAnh(p3, 0.23);
    const baAnh = sched.soDo().paramsDaVe;
    await moAnh(p4, 0.24); // p1 rời LRU ba-ảnh ⇒ afterUrl của nó bị thu hồi ⇒ công thức «đang hiện» của nó hết nghĩa
    check('CORE-01 · F · đi qua 4 ảnh: `paramsDaVe` đứng ở ≤ 3 (bản 1.9: 4, rồi N)',
      baAnh === 3 && sched.soDo().paramsDaVe === 3 && st().photos[p1].afterUrl === null,
      JSON.stringify({ baAnh, sau: sched.soDo() }));
    st().removePhoto(p4);
    for (let k = 0; k < 4; k += 1) { await cho(() => hangGoi.some((x) => !(x as any).__mo), 60); await moHet(); }
    await cho(() => st().previewState.phase === 'idle');
    st().removePhoto(p3);
    for (let k = 0; k < 4; k += 1) { await cho(() => hangGoi.some((x) => !(x as any).__mo), 60); await moHet(); }
    check('CORE-01 · F · gỡ ảnh ⇒ sổ của ảnh ấy đi theo (không còn mục nào của p3/p4)',
      sched.soDo().paramsDaVe <= 2 && sched.soDo().nenTruocDangXin === 0, JSON.stringify(sched.soDo()));
    st().cancelPreview();
  }

  /* ── SONG-01..03 · KÉO SỐNG Da / Bóp mặt (19/09, audit 2.0 mục B) ─────────────────────────────────────────
     Bản 2.0: kéo Da/Bóp mặt KHÔNG render khung nào tới lúc buông (`khungKhiKeo = 0`, thay đổi đầu tiên ~3,1 s). Nay:
     sự kiện đầu bắn NGAY; request đang bay ⇒ các nấc sau chỉ ghi đè ô chờ; khung trung gian VẼ ra trước khi buông và
     mang `chot: false`; nhóm nặng (`wrinkle`) vẫn adapt-khi-buông. Measured by ORDER, never by the clock
     (§P-9 of `docs/BAY-CHUNG.md`). */
  console.log('SONG-01..03 · kéo Da/Bóp mặt vẽ khung nét trong lúc kéo; nếp nhăn vẫn chờ buông');
  {
    const moHet = async (tag: string): Promise<void> => {
      for (let k = 0; k < 6; k += 1) {
        await cho(() => hangGoi.some((x) => !(x as any).__mo), 40);
        for (const x of hangGoi) if (!(x as any).__mo) { (x as any).__mo = true; x.mo(tag); }
        await nghi();
      }
      await cho(() => st().previewState.phase === 'idle');
    };
    st().cancelPreview();
    st().selectPhoto(p1);
    await moHet('S0');
    const vaiNhip = async (n = 3): Promise<void> => { for (let k = 0; k < n; k += 1) await nghi(); };

    // SONG-01 · Da
    let truoc = tongPreview;
    let goc = hangGoi.length;
    st().setParam('skin.textured_smoothing', 41, 'drag');
    await vaiNhip(); // vài macrotask ≪ đuôi debounce 40–90 ms của đường cũ
    check('SONG-01 · kéo Da: sự kiện ĐẦU bắn request NGAY (không đợi đuôi debounce)',
      tongPreview - truoc === 1, `${tongPreview - truoc} request sau 3 macrotask`);
    st().setParam('skin.textured_smoothing', 44, 'drag');
    st().setParam('skin.textured_smoothing', 47, 'drag');
    st().setParam('skin.textured_smoothing', 50, 'drag');
    await vaiNhip();
    check('SONG-01 · 3 nấc thêm khi request đầu còn bay ⇒ 0 request mới (ô chờ sâu 1, không xếp hàng khung cũ)',
      tongPreview - truoc === 1 && dinhTreo <= 1, `${tongPreview - truoc} request · đỉnh treo ${dinhTreo}`);
    hangGoi[goc].mo('SONG-A');
    await cho(() => hangGoi.length >= goc + 2);
    check('SONG-01 · khung trung gian ĐÃ VẼ trước khi buông (afterUrl = khung A)',
      String(st().photos[p1].afterUrl).includes('/SONG-A/'), String(st().photos[p1].afterUrl));
    check('SONG-01 · request kế mang giá trị MỚI NHẤT (50, không phải 44/47) và `chot: false`',
      hangGoi[goc + 1]?.body.params?.skin?.textured_smoothing === 50 && (hangGoi[goc + 1]?.body as any).chot === false,
      `A=${hangGoi[goc].body.params?.skin?.textured_smoothing} · B=${hangGoi[goc + 1]?.body.params?.skin?.textured_smoothing} · chot=${(hangGoi[goc + 1]?.body as any)?.chot}`);
    st().setParam('skin.textured_smoothing', 52, 'commit');
    hangGoi[goc + 1].mo('SONG-B');
    await cho(() => hangGoi.length >= goc + 3);
    check('SONG-01 · buông ⇒ khung CHỐT mang giá trị cuối và `chot: true` (hội tụ về khung chính xác)',
      hangGoi[goc + 2]?.body.params?.skin?.textured_smoothing === 52 && (hangGoi[goc + 2]?.body as any).chot === true,
      JSON.stringify({ v: hangGoi[goc + 2]?.body.params?.skin?.textured_smoothing, chot: (hangGoi[goc + 2]?.body as any)?.chot }));
    await moHet('SONG-C');
    check('SONG-01 · khung cuối trên màn hình là khung CHỐT', String(st().photos[p1].afterUrl).includes('/SONG-C/'), String(st().photos[p1].afterUrl));

    // SONG-02 · Bóp mặt
    truoc = tongPreview;
    st().setParam('reshape.jaw_l' as any, 60, 'drag');
    await vaiNhip();
    check('SONG-02 · kéo Bóp mặt: sự kiện đầu bắn request NGAY', tongPreview - truoc === 1, `${tongPreview - truoc} request`);
    st().setParam('reshape.jaw_l' as any, 55, 'commit');
    await moHet('SONG-D');

    // SONG-03 · Nếp nhăn — đối chứng âm: VẪN adapt-khi-buông
    truoc = tongPreview;
    st().setParam('wrinkle.forehead' as any, 30, 'drag');
    st().setParam('wrinkle.forehead' as any, 40, 'drag');
    await vaiNhip();
    check('SONG-03 · kéo Nếp nhăn (đầu vào LaMa) VẪN không bắn request nào giữa cú kéo',
      tongPreview - truoc === 0, `${tongPreview - truoc} request`);
    st().setParam('wrinkle.forehead' as any, 40, 'commit');
    await vaiNhip();
    check('SONG-03 · buông Nếp nhăn ⇒ đúng một khung chốt', tongPreview - truoc === 1, `${tongPreview - truoc} request`);
    await moHet('SONG-E');
    st().cancelPreview();
  }

  /* ── HUY-01..04 · HM-KT-06 — khung CHỐT không chờ khung kéo lỗi thời khi engine khai `previewHuy` ─────────
     Kéo Da (nhóm kéo-sống — cùng khuôn SONG-01, không đi đường LUT) một nấc ⇒ khung kéo A bay (chưa mở cổng); buông tay
     ⇒ khung chốt B xếp sau A. Có cờ: app gửi `theHe` với mọi `/preview`, bắn
     `/preview-huy {theHe: A}`, bỏ A (không vẽ) và B bay NGAY — không chờ A. Không cờ (engine cũ): không `theHe`, không
     lệnh cắt, B chỉ bay sau khi A về và A được vẽ — đúng đường cũ từng bước. */
  console.log('HUY · HM-KT-06 — khung chốt không chờ khung kéo lỗi thời (engine khai previewHuy); engine cũ giữ đường cũ');
  {
    const healthCu = st().health;
    const datCo = (co: boolean) => useStore.setState({
      health: { ...(healthCu ?? {}), ok: true, features: co ? ['previewHuy'] : [] } as any,
    });
    const moHet = async (tag: string): Promise<void> => {   // cùng khuôn SONG-01: mở mọi cổng còn treo tới khi rảnh
      for (let k = 0; k < 6; k += 1) {
        await cho(() => hangGoi.some((x) => !(x as any).__mo), 40);
        for (const x of hangGoi) if (!(x as any).__mo) { (x as any).__mo = true; x.mo(tag); }
        await nghi();
      }
      await cho(() => st().previewState.phase === 'idle');
    };
    const kich = async (co: boolean, v0: number, tag: string) => {
      datCo(co);
      st().cancelPreview();
      st().selectPhoto(p1);
      await moHet(`MO-${tag}`);
      const goc = hangGoi.length;
      const huy0 = huyGoi.length;
      st().setParam('skin.textured_smoothing', v0, 'drag');   // Da = nhóm kéo-sống: nấc đầu bắn khung NGAY
      await cho(() => hangGoi.length >= goc + 1);
      const A: any = hangGoi[goc];
      st().setParam('skin.textured_smoothing', v0 + 3, 'commit');
      await cho(() => hangGoi.length >= goc + 2, co ? 4000 : 400);
      return { goc, huy0, A };
    };

    // HUY-01/02 · có cờ
    {
      const { goc, huy0, A } = await kich(true, 61, 'CO');
      const B: any = hangGoi[goc + 1];
      check('HUY-01 · có cờ: khung kéo A mang `theHe` (số thế hệ) và `chot` false',
        typeof A?.body?.theHe === 'number' && A.body.theHe > 0 && A.body.chot === false,
        `theHe=${A?.body?.theHe} chot=${A?.body?.chot}`);
      check('HUY-01 · buông tay ⇒ đúng MỘT `/preview-huy` mang ĐÚNG số của A',
        huyGoi.length - huy0 === 1 && huyGoi[huyGoi.length - 1]?.theHe === A?.body?.theHe,
        `${huyGoi.length - huy0} lệnh · theHe=${huyGoi[huyGoi.length - 1]?.theHe}`);
      check('HUY-01 · khung chốt B bay NGAY (A chưa mở cổng, đã bị bỏ) với giá trị cuối + `chot` true + số mới hơn',
        !!B && A.huy === true && B.body.chot === true && B.body.params?.skin?.textured_smoothing === 64
          && B.body.theHe > A.body.theHe,
        `B=${B ? JSON.stringify({ chot: B.body.chot, v: B.body.params?.skin?.textured_smoothing, theHe: B.body.theHe }) : 'chưa bay'} · A.huy=${A?.huy}`);
      if (A) A.__mo = true;
      A?.mo('A-MUON');           // engine vẫn trả A muộn (ca «về trọn trước lúc abort») — không được vẽ
      if (B) B.__mo = true;
      B?.mo('B-CHOT');
      await cho(() => String(st().photos[p1]?.afterUrl).includes('/B-CHOT/'));
      check('HUY-02 · khung A bị cắt KHÔNG được vẽ; khung trên màn là khung chốt B',
        !daTaoTag.includes('A-MUON') && String(st().photos[p1]?.afterUrl).includes('/B-CHOT/'),
        String(st().photos[p1]?.afterUrl));
      await moHet('HUY-DON1');
    }

    // HUY-03 · không cờ (engine cũ) — đường cũ nguyên vẹn
    {
      const { goc, huy0, A } = await kich(false, 71, 'KHONG');
      check('HUY-03 · không cờ: không `theHe`, không `/preview-huy`, khung chốt CHỜ khung kéo (chỉ 1 request đang bay)',
        A?.body?.theHe === undefined && huyGoi.length === huy0 && hangGoi.length === goc + 1 && A.huy !== true,
        `theHe=${A?.body?.theHe} · ${huyGoi.length - huy0} lệnh · ${hangGoi.length - goc} request`);
      if (A) A.__mo = true;
      A?.mo('A-CU');
      await cho(() => hangGoi.length >= goc + 2);
      const B: any = hangGoi[goc + 1];
      if (B) B.__mo = true;
      B?.mo('B-CU');
      await cho(() => String(st().photos[p1]?.afterUrl).includes('/B-CU/'));
      await moHet('HUY-DON2');
      check('HUY-03 · không cờ: A về được VẼ như cũ rồi B chốt theo sau',
        daTaoTag.includes('A-CU') && !!B && B.body.chot === true && B.body.theHe === undefined,
        `tag: ${daTaoTag.slice(-3).join(', ')}`);
    }

    // HUY-04 · cancel() (đổi ảnh / mở Xuất) khi có cờ ⇒ bảo engine thôi tính lượt đang bay
    {
      datCo(true);
      const huy0 = huyGoi.length;
      const goc = hangGoi.length;
      st().setParam('skin.textured_smoothing', 80, 'commit');
      await cho(() => hangGoi.length >= goc + 1);
      const C: any = hangGoi[goc];
      st().cancelPreview();
      await cho(() => huyGoi.length > huy0, 200);   // lệnh cắt bắn-rồi-quên: `fetch` chạy sau `await baseUrl()`
      check('HUY-04 · cancel() với lượt đang bay ⇒ `/preview-huy` đúng số của lượt ấy',
        huyGoi.length - huy0 === 1 && huyGoi[huyGoi.length - 1]?.theHe === C?.body?.theHe,
        `${huyGoi.length - huy0} lệnh · theHe=${huyGoi[huyGoi.length - 1]?.theHe}/${C?.body?.theHe}`);
      await moHet('HUY-DON3');
    }
    useStore.setState({ health: healthCu });
  }

  /* ── TUONG-01..08 · INTERACTIVE FRAME while dragging Skin / Face shaping (B1) ──────────────────────────────────
     Khung KÉO xin khung tạm (`tuongTac` = khổ tạm, `maxSize` vẫn khổ nét); engine khai `meta.tuongTac` > 0 cho khung tạm.
     Hợp đồng: khung tạm KHÔNG BAO GIỜ đứng như khung xong (cờ «đang tinh chỉnh» bật khi nó lên màn), buông ⇒ khung NÉT
     (không xin tạm) và cờ tắt; dừng tay chưa buông ⇒ máy «đanh lại» xin khung nét sau `SETTLE_MS`; engine rơi về khung
     nét (`tuongTac` 0) thì khung ấy là khung thật; công tắc `retouch.tuongTac = 0` ⇒ không job nào xin tạm (đường 2.1).
     Thứ tự do cổng quyết; riêng TUONG-04 chờ một timer thật (250 ms) bằng vòng có trần lượt — không đo độ dài nào.
     Review tích hợp 19/09: TUONG-07 (R3 — engine khai rơi về khung nét ⇒ làm ấm lại lúc rảnh, chờ timer rảnh 500 ms
     bằng `choThat`), TUONG-08 (R4 — huỷ/mở Xuất lúc khung tạm đang hiện ⇒ cờ giữ + đúng một khung chốt nét xin lại). */
  /* URL khung tạm / khung nét THẬT (bộ điều phối vừa giao) — VIEW-TT-01 dùng lại sau khi bộ điều phối đã dỡ. */
  let urlTamR1 = '';
  let urlNetR1 = '';
  console.log('TUONG-01..08 · khung tương tác: xin khổ tạm khi kéo, gắn nhãn tạm, buông/dừng tay ⇒ khung nét');
  {
    const { khoTuongTac } = await import('../../src/lib/draftTier');
    const moHet = async (tag: string, meta?: Record<string, unknown>): Promise<void> => {
      for (let k = 0; k < 6; k += 1) {
        await cho(() => hangGoi.some((x) => !(x as any).__mo), 40);
        for (const x of hangGoi) if (!(x as any).__mo) { (x as any).__mo = true; x.mo(tag, meta); }
        await nghi();
      }
      await cho(() => st().previewState.phase === 'idle');
    };
    const vaiNhip = async (n = 3): Promise<void> => { for (let k = 0; k < n; k += 1) await nghi(); };
    st().cancelPreview();
    st().selectPhoto(p1);
    await moHet('T0');
    const nonce = st().previewNonce;
    const khoMong = khoTuongTac(nonce) + (nonce & 1);

    // TUONG-01 · khung kéo Da xin khổ tạm, khổ nét giữ nguyên
    let goc = hangGoi.length;
    st().setParam('skin.textured_smoothing', 61, 'drag');
    await vaiNhip();
    const b1 = hangGoi[goc]?.body as any;
    check('TUONG-01 · khung KÉO Da xin khung tạm (`tuongTac` = khổ tạm < khổ nét, `maxSize` = khổ nét)',
      !!b1 && khoMong > 0 && b1.tuongTac === khoMong && b1.maxSize === nonce && b1.tuongTac < b1.maxSize,
      JSON.stringify({ tuongTac: b1?.tuongTac, maxSize: b1?.maxSize, mong: khoMong, nonce }));

    // TUONG-02 · khung tạm lên màn KÈM cờ «đang tinh chỉnh» (không bao giờ đứng như khung xong)
    hangGoi[goc].mo('TT-A', { tuongTac: 1100 });
    await cho(() => String(st().photos[p1].afterUrl).includes('/TT-A/'));
    // TUONG-01b (25/09 — giật slider 2.8) · kéo MAKEUP cũng xin khung tạm, bắn NGAY (không debounce/cửa sổ rtt)
    {
      const gm = hangGoi.length;
      st().setParam('makeup.lips.amount' as any, 41 as any, 'drag');
      await vaiNhip();
      const bm = hangGoi[gm]?.body as any;
      check('TUONG-01b · khung KÉO Makeup xin khung tạm ngay (`tuongTac` = khổ tạm, `maxSize` = khổ nét)',
        !!bm && bm.tuongTac === khoMong && bm.maxSize === nonce && bm.params?.makeup?.lips?.amount === 41,
        JSON.stringify({ tuongTac: bm?.tuongTac, maxSize: bm?.maxSize, v: bm?.params?.makeup?.lips?.amount }));
      hangGoi[gm]?.mo('TT-M', { tuongTac: 1100 });
      await cho(() => String(st().photos[p1].afterUrl).includes('/TT-M/'));
      st().setParam('makeup.lips.amount' as any, 41 as any, 'commit');
      await moHet('TT-MN');
      /* TUONG-11 (làn R, 26/09 — feedback sau 3.3 §A1) · bước kéo mang ĐÚNG params của khung đang hiện (thước chỉ đổi
         giá trị mỗi vài pointermove) ⇒ KHÔNG xin khung nào (bản trước dựng lại y hệt, chiếm lượt engine của giá trị kế). */
      const g11 = hangGoi.length;
      st().setParam('skin.textured_smoothing', 61, 'drag');
      await vaiNhip();
      st().setParam('skin.textured_smoothing', 61, 'drag');
      await vaiNhip();
      check('TUONG-11 · khung NÉT cùng params đang hiện ⇒ đúng MỘT khung tạm (dựng sẵn tầng tạm), bước trùng kế không xin',
        hangGoi.length === g11 + 1 && (hangGoi[g11]?.body as any)?.tuongTac === khoMong,
        `${String(hangGoi.length - g11)} request`);
      hangGoi[g11]?.mo('TT-M0', { tuongTac: 0 });   // engine rơi về khung nét (chưa ghế) — vẫn không xin lại cùng params
      await cho(() => String(st().photos[p1].afterUrl).includes('/TT-M0/'));
      st().setParam('skin.textured_smoothing', 61, 'drag');
      await vaiNhip();
      check('TUONG-11 · khung tạm cùng params đã xin (engine trả nét) ⇒ bước trùng không xin nữa', hangGoi.length === g11 + 1,
        `${String(hangGoi.length - g11)} request`);
      // Đối chứng dương: giá trị ĐỔI ⇒ xin khung tạm như thường.
      st().setParam('skin.textured_smoothing', 62, 'drag');
      await vaiNhip();
      check('TUONG-11 · (đối chứng dương) giá trị đổi ⇒ một khung tạm được xin',
        hangGoi.length === g11 + 2 && (hangGoi[g11 + 1]?.body as any)?.tuongTac === khoMong,
        `${String(hangGoi.length - g11)} request`);
      hangGoi[hangGoi.length - 1].mo('TT-A', { tuongTac: 1100 });
      await cho(() => String(st().photos[p1].afterUrl).includes('/TT-A/'));
      const g11b = hangGoi.length;
      st().setParam('skin.textured_smoothing', 62, 'drag');   // khung TẠM của 62 đang hiện ⇒ cũng không xin
      await vaiNhip();
      check('TUONG-11 · khung TẠM cùng params đang hiện ⇒ bước kéo trùng không xin khung', hangGoi.length === g11b,
        `${String(hangGoi.length - g11b)} request`);
    }
    await cho(() => String(st().photos[p1].afterUrl).includes('/TT-A/'));
    check('TUONG-02 · khung tạm đã vẽ và store nói «đang tinh chỉnh» (idle + refining = bản tạm)',
      String(st().photos[p1].afterUrl).includes('/TT-A/') && st().previewRefining === true,
      `afterUrl=${String(st().photos[p1].afterUrl)} · refining=${st().previewRefining} · pha=${st().previewState.phase}`);

    // TUONG-03 · buông ⇒ khung NÉT (không xin tạm, `chot`), về thì cờ tắt và khung cuối là khung nét
    goc = hangGoi.length;
    st().setParam('skin.textured_smoothing', 63, 'commit');
    await vaiNhip();
    const b3 = hangGoi[goc]?.body as any;
    check('TUONG-03 · buông ⇒ khung CHỐT không xin tạm, mang giá trị cuối',
      !!b3 && b3.tuongTac === undefined && b3.chot === true && b3.params?.skin?.textured_smoothing === 63,
      JSON.stringify({ tuongTac: b3?.tuongTac, chot: b3?.chot, v: b3?.params?.skin?.textured_smoothing }));
    await moHet('TT-NET');
    check('TUONG-03 · khung nét về ⇒ hết «đang tinh chỉnh», khung cuối là khung nét',
      st().previewRefining === false && String(st().photos[p1].afterUrl).includes('/TT-NET/'),
      `refining=${st().previewRefining} · afterUrl=${String(st().photos[p1].afterUrl)}`);

    // TUONG-04 · dừng tay CHƯA buông ⇒ máy «đanh lại» xin khung nét của đúng giá trị cuối (khung tạm không đọng)
    goc = hangGoi.length;
    st().setParam('reshape.jaw_l' as any, 70, 'drag');
    await vaiNhip();
    hangGoi[goc]?.mo('TT-B', { tuongTac: 1100 });
    const coNet = await (async () => {
      const t0 = Date.now();
      while (Date.now() - t0 < 5000) {
        if (hangGoi.length > goc + 1) return true;
        await new Promise((r) => setTimeout(r, 20));
      }
      return false;
    })();
    const b4 = hangGoi[goc + 1]?.body as any;
    check('TUONG-04 · dừng tay (không buông) ⇒ khung NÉT được xin cho giá trị cuối (không `tuongTac`)',
      // khung AFTER thật (không phải B′ nền `khongDem` chỉ mang crop/heal/reshape/liquify — thứ bản cũ tự xin sau mọi
      // khung nét có bóp mặt, và thứ đã làm ca này XANH GIẢ trên mã cũ lúc dựng gate)
      coNet && !!b4 && b4.tuongTac === undefined && b4.khongDem !== true && b4.params?.skin !== undefined
        && b4.params?.reshape?.jaw_l === 70,
      JSON.stringify({ coNet, tuongTac: b4?.tuongTac, khongDem: b4?.khongDem, jaw: b4?.params?.reshape?.jaw_l }));
    await moHet('TT-NET2');
    check('TUONG-04 · khung nét «đanh lại» về ⇒ hết «đang tinh chỉnh»', st().previewRefining === false,
      `refining=${st().previewRefining}`);
    st().setParam('reshape.jaw_l' as any, 70, 'commit');
    await moHet('TT-NET3');

    // TUONG-05 · engine RƠI về khung nét (`tuongTac` 0) giữa cú kéo ⇒ đó là khung THẬT, không nhãn tạm
    goc = hangGoi.length;
    st().setParam('skin.textured_smoothing', 66, 'drag');
    await vaiNhip();
    hangGoi[goc]?.mo('TT-ROI', { tuongTac: 0 });
    await cho(() => String(st().photos[p1].afterUrl).includes('/TT-ROI/'));
    check('TUONG-05 · khung kéo mà engine trả khung NÉT (`tuongTac` 0) không bật «đang tinh chỉnh»',
      String(st().photos[p1].afterUrl).includes('/TT-ROI/') && st().previewRefining === false,
      `refining=${st().previewRefining}`);
    st().setParam('skin.textured_smoothing', 66, 'commit');
    await moHet('TT-NET4');

    // TUONG-06 · đối chứng: công tắc TẮT ⇒ kéo Da xin khung nét như 2.1 (không `tuongTac`)
    win.localStorage.setItem('retouch.tuongTac', '0');
    goc = hangGoi.length;
    st().setParam('skin.textured_smoothing', 68, 'drag');
    await vaiNhip();
    const b6 = hangGoi[goc]?.body as any;
    check('TUONG-06 · công tắc `retouch.tuongTac = 0` ⇒ khung kéo KHÔNG xin tạm (đường kéo sống 2.1)',
      !!b6 && b6.tuongTac === undefined, JSON.stringify({ tuongTac: b6?.tuongTac }));
    st().setParam('skin.textured_smoothing', 68, 'commit');
    await moHet('TT-NET5');
    win.localStorage.removeItem('retouch.tuongTac');

    // TUONG-07 · R3 (review tích hợp 19/09) — engine KHAI rơi về khung nét (`tuongTac` 0: phiên tương tác đã bị đuổi
    // khỏi sổ) ⇒ khoá làm ấm của ảnh phải quên, lần rảnh kế LÀM ẤM LẠI. Giữ khoá = mọi cú kéo sau đi khung nét mãi.
    sched.quen?.([p1]); // khoá làm ấm của p1 về trắng ⇒ lần rảnh kế CHẮC CHẮN làm ấm (đối chứng dương của thước)
    st().setParam('skin.textured_smoothing', 70, 'commit');
    await moHet('TT-NET6');
    let demAm = lamAmGoi.length;
    const amDau = await choThat(() => lamAmGoi.length > demAm, 3000);
    check('TUONG-07 · (đối chứng dương) rảnh sau khung nét ⇒ một lượt làm ấm tầng tương tác cho đúng ảnh',
      amDau && lamAmGoi[lamAmGoi.length - 1]?.path === '/tmp/dua/p1.JPG' && lamAmGoi[lamAmGoi.length - 1]?.maxSize === khoMong,
      JSON.stringify({ amDau, path: lamAmGoi[lamAmGoi.length - 1]?.path, maxSize: lamAmGoi[lamAmGoi.length - 1]?.maxSize,
        mong: khoMong }));
    goc = hangGoi.length;
    st().setParam('skin.textured_smoothing', 72, 'drag');
    await vaiNhip();
    const b7 = hangGoi[goc]?.body as any;
    hangGoi[goc]?.mo('TT-ROI2', { tuongTac: 0 });
    await cho(() => String(st().photos[p1].afterUrl).includes('/TT-ROI2/'));
    st().setParam('skin.textured_smoothing', 72, 'commit');
    await moHet('TT-NET7');
    demAm = lamAmGoi.length;
    const amLai = await choThat(() => lamAmGoi.length > demAm, 3000);
    check('TUONG-07 · khung kéo xin tạm mà engine khai `tuongTac` 0 ⇒ lần rảnh kế LÀM ẤM LẠI (khoá đã quên)',
      !!b7 && b7.tuongTac === khoMong && amLai, JSON.stringify({ tuongTac: b7?.tuongTac, amLai, lamAm: lamAmGoi.length }));

    // TUONG-08 · R4 — khung TẠM trên màn + khung chốt NÉT đang bay ⇒ mở Xuất (`cancelPreview`): cờ «đang tinh chỉnh»
    // GIỮ (khung tạm không đứng như khung xong) và ĐÚNG MỘT khung chốt nét được xin lại cho giá trị cuối.
    goc = hangGoi.length;
    st().setParam('skin.textured_smoothing', 74, 'drag');
    await vaiNhip();
    hangGoi[goc]?.mo('TT-C', { tuongTac: 1100 });
    await cho(() => String(st().photos[p1].afterUrl).includes('/TT-C/'));
    urlTamR1 = String(st().photos[p1].afterUrl);
    st().setParam('skin.textured_smoothing', 75, 'commit');
    await vaiNhip();
    const chotBay = hangGoi[goc + 1] as any;
    st().cancelPreview(); // đúng dây `onJobStarted` của hộp Xuất
    await vaiNhip();
    check('TUONG-08 · huỷ (mở Xuất) lúc khung tạm đang hiện ⇒ VẪN «đang tinh chỉnh» (khung tạm không đứng như khung xong)',
      st().previewRefining === true && String(st().photos[p1].afterUrl).includes('/TT-C/'),
      `refining=${st().previewRefining} · afterUrl=${String(st().photos[p1].afterUrl)}`);
    const b8 = hangGoi[goc + 2]?.body as any;
    check('TUONG-08 · …và ĐÚNG MỘT khung chốt NÉT được xin lại (khung chốt đang bay đã bị huỷ), mang giá trị cuối',
      !!chotBay && chotBay.body?.chot === true && chotBay.huy === true && !!b8 && b8.tuongTac === undefined
        && b8.chot === true && b8.params?.skin?.textured_smoothing === 75 && hangGoi.length === goc + 3,
      JSON.stringify({ huy: chotBay?.huy, tuongTac: b8?.tuongTac, chot: b8?.chot, v: b8?.params?.skin?.textured_smoothing,
        soGoi: hangGoi.length - goc }));
    await moHet('TT-NET8');
    urlNetR1 = String(st().photos[p1].afterUrl);
    check('TUONG-08 · khung nét về ⇒ hết «đang tinh chỉnh», khung cuối là khung nét',
      st().previewRefining === false && urlNetR1.includes('/TT-NET8/'), `refining=${st().previewRefining} · ${urlNetR1}`);
    // Đối chứng: huỷ khi khung NÉT đang hiện ⇒ không xin thêm gì, không «đang tinh chỉnh» (đường 2.1 giữ nguyên).
    let truoc8 = tongPreview;
    st().cancelPreview();
    await vaiNhip(6);
    check('TUONG-08 · (đối chứng) huỷ khi khung NÉT đang hiện ⇒ không xin khung nào, không «đang tinh chỉnh»',
      tongPreview === truoc8 && st().previewRefining === false, `${tongPreview - truoc8} request · refining=${st().previewRefining}`);
    // Đối chứng: ĐỔI ẢNH lúc khung tạm đang hiện ⇒ cờ theo ảnh MỚI, không xin khung nét nào cho ảnh cũ.
    goc = hangGoi.length;
    st().setParam('skin.textured_smoothing', 77, 'drag');
    await vaiNhip();
    hangGoi[goc]?.mo('TT-D', { tuongTac: 1100 });
    await cho(() => String(st().photos[p1].afterUrl).includes('/TT-D/'));
    truoc8 = hangGoi.length;
    st().selectPhoto(p2);
    await vaiNhip();
    check('TUONG-08 · (đối chứng) đổi ảnh khi khung tạm đang hiện ⇒ không «đang tinh chỉnh», không xin khung cho ảnh cũ',
      st().previewRefining === false && hangGoi.slice(truoc8).every((x) => x.body.path !== '/tmp/dua/p1.JPG'),
      `refining=${st().previewRefining} · ${hangGoi.slice(truoc8).map((x) => x.body.path).join(',')}`);
    await moHet('P2-MO');
    // TUONG-09 · sau 3.0 §1 — engine giữ MỘT phiên tương tác (`_TRAN_PHIEN_TUONG_TAC = 1`): làm ấm p2 là đuổi phiên của
    // p1. Quay lại p1 ⇒ lần rảnh kế phải LÀM ẤM LẠI p1; khoá cũ của p1 còn giữ = cú kéo đầu tiên sau A→B→A rơi khung nét.
    const amP2 = await choThat(() => lamAmGoi[lamAmGoi.length - 1]?.path === '/tmp/dua/p2.JPG', 3000);
    check('TUONG-09 · (đối chứng dương) rảnh trên p2 ⇒ làm ấm tầng tương tác cho p2', amP2,
      JSON.stringify(lamAmGoi.slice(-2).map((x) => x.path)));
    const demA = lamAmGoi.length;
    st().selectPhoto(p1);
    await moHet('P1-MO');
    const amLaiP1 = await choThat(() => lamAmGoi.slice(demA).some((x) => x.path === '/tmp/dua/p1.JPG'), 3000);
    check('TUONG-09 · A→B→A: quay lại p1 ⇒ làm ấm LẠI p1 (ghế duy nhất của engine đã thuộc p2)', amLaiP1,
      JSON.stringify(lamAmGoi.slice(demA).map((x) => x.path)));

    // A7 (quyết định 26/09) · kéo tay cầm crop mang ĐÚNG params của khung đang hiện, cùng cử chỉ, cùng matte ⇒ không xin
    // khung. Đối chứng dương cùng khuôn: matte đổi (phụ thuộc ngoài params) ⇒ xin; khung CHỐT cùng params ⇒ luôn xin.
    {
      const r = [0.12, 0.1, 0.78, 0.8];
      let gA = hangGoi.length;
      st().setParam('crop.rect', r as any, 'drag');
      await choThat(() => hangGoi.length > gA, 1500);
      hangGoi[hangGoi.length - 1]?.mo('A7-1');
      await cho(() => String(st().photos[p1].afterUrl).includes('/A7-1/'));
      gA = hangGoi.length;
      st().setParam('crop.rect', r as any, 'drag');
      await choThat(() => hangGoi.length > gA, 600);
      check('A7 · kéo crop trùng params đang hiện, cùng cử chỉ, cùng matte ⇒ không xin khung', hangGoi.length === gA,
        `${String(hangGoi.length - gA)} request`);
      useStore.setState({ matteResults: { ...st().matteResults, [st().photos[p1].path]: { ready: true, cached: true, ms: 7 } as any } });
      st().setParam('crop.rect', r as any, 'drag');
      await choThat(() => hangGoi.length > gA, 1500);
      check('A7 · (đối chứng) matte đổi ⇒ kéo crop cùng params VẪN xin khung', hangGoi.length === gA + 1,
        `${String(hangGoi.length - gA)} request`);
      hangGoi[hangGoi.length - 1]?.mo('A7-2');
      await cho(() => String(st().photos[p1].afterUrl).includes('/A7-2/'));
      gA = hangGoi.length;
      st().setParam('crop.rect', r as any, 'commit');
      await choThat(() => hangGoi.length > gA, 1500);
      check('A7 · (đối chứng) khung CHỐT cùng params ⇒ luôn xin', hangGoi.length === gA + 1, `${String(hangGoi.length - gA)} request`);
      await moHet('A7-3');
    }

    // TUONG-10 · làn Y (25/09 — feedback sau 3.0 §2): khung nét CHÁY VÌ công thức (`kepMoi` 3,1 % ≥ trần 1 %) + kéo phơi
    // sáng ⇒ KHÔNG khối LUT nào (cửa kẹp giữ nguyên), khung kéo xin khung TẠM (`tuongTac`) bắn ngay và GIỮ đường tạm qua
    // khung tạm của chính nó; dừng tay ⇒ khung NÉT «đanh lại» mang giá trị cuối. Đối chứng dương: `kepMoi` 0,3 % ⇒ lớp LUT
    // (như R2); công tắc `retouch.tuongTac = 0` ⇒ khung nét, vẫn không LUT.
    {
      const { docLutKeo, lutDungDuoc } = await import('../../src/lib/lutKeo');
      // Nền «trước màu» phải là chính `beforeUrl` (không chờ job B′ — cùng tiền đề khối R2): gỡ bóp mặt TUONG-04 để lại.
      st().setParam('reshape.jaw_l' as any, 0 as any, 'commit');
      await moHet('T10-0', { kepMoi: 0.003 });
      await choThat(() => lutDungDuoc() && docLutKeo() === null, 4000);
      let l0 = goiLut.length;
      goc = hangGoi.length;
      st().setParam('color.exposure', 0.52, 'drag');
      await cho(() => goiLut.length > l0, 1500);
      check('TUONG-10 · (đối chứng dương) kepMoi 0,3 % ⇒ kéo phơi sáng đi lớp LUT, không xin khung tạm',
        goiLut.length > l0 && hangGoi.slice(goc).every((x) => (x.body as any).tuongTac === undefined),
        `lut +${goiLut.length - l0} · tạm ${hangGoi.slice(goc).filter((x) => (x.body as any).tuongTac !== undefined).length}`);
      st().setParam('color.exposure', 0.52, 'commit');
      await moHet('T10-CHAY', { kepMoi: 0.031 });            // khung nét mới: cháy VÌ công thức 3,1 %
      await cho(() => docLutKeo() === null, 1500);

      l0 = goiLut.length;
      goc = hangGoi.length;
      st().setParam('color.exposure', 0.4, 'drag');
      await vaiNhip();
      const k1 = hangGoi[goc]?.body as any;
      hangGoi[goc]?.mo('T10-TAM', { tuongTac: 1100 });
      await cho(() => String(st().photos[p1].afterUrl).includes('/T10-TAM/'));
      const tinhChinh = st().previewRefining;
      const goc2 = hangGoi.length;
      st().setParam('color.exposure', 0.3, 'drag');
      await vaiNhip();
      const k2 = hangGoi[goc2]?.body as any;
      check('TUONG-10 · kepMoi 3,1 % + kéo phơi sáng ⇒ KHÔNG khối LUT, khung kéo xin khung tạm ngay, «đang tinh chỉnh»',
        goiLut.length === l0 && !!k1 && k1.tuongTac === khoMong && k1.maxSize === nonce && k1.params?.color?.exposure === 0.4
          && tinhChinh,
        JSON.stringify({ lut: goiLut.length - l0, tuongTac: k1?.tuongTac, mong: khoMong, v: k1?.params?.color?.exposure, tinhChinh }));
      check('TUONG-10 · khung tạm đã vẽ ⇒ bước kéo kế VẪN xin khung tạm (khung tạm không xoá `kepMoi` của khung nét)',
        goiLut.length === l0 && !!k2 && k2.tuongTac === khoMong && k2.params?.color?.exposure === 0.3,
        JSON.stringify({ lut: goiLut.length - l0, tuongTac: k2?.tuongTac, v: k2?.params?.color?.exposure }));
      hangGoi[goc2]?.mo('T10-TAM2', { tuongTac: 1100 });
      const coNet = await choThat(() => hangGoi.length > goc2 + 1, 5000);
      const k3 = hangGoi[goc2 + 1]?.body as any;
      check('TUONG-10 · dừng tay (không buông) ⇒ khung NÉT «đanh lại» (không `tuongTac`) mang giá trị cuối',
        coNet && !!k3 && k3.tuongTac === undefined && k3.khongDem !== true && k3.params?.color?.exposure === 0.3,
        JSON.stringify({ coNet, tuongTac: k3?.tuongTac, khongDem: k3?.khongDem, v: k3?.params?.color?.exposure }));
      await moHet('T10-NET', { kepMoi: 0.031 });
      check('TUONG-10 · khung nét «đanh lại» về ⇒ hết «đang tinh chỉnh», vẫn không khối LUT nào',
        st().previewRefining === false && goiLut.length === l0, `refining=${st().previewRefining} · lut +${goiLut.length - l0}`);

      win.localStorage.setItem('retouch.tuongTac', '0');
      goc = hangGoi.length;
      st().setParam('color.exposure', 0.25, 'drag');
      await cho(() => hangGoi.length > goc, 1500);
      const k4 = hangGoi[goc]?.body as any;
      check('TUONG-10 · công tắc `retouch.tuongTac = 0` ⇒ khung NÉT (không `tuongTac`), vẫn không khối LUT',
        !!k4 && k4.tuongTac === undefined && k4.params?.color?.exposure === 0.25 && goiLut.length === l0,
        JSON.stringify({ tuongTac: k4?.tuongTac, v: k4?.params?.color?.exposure, lut: goiLut.length - l0 }));
      st().setParam('color.exposure', 0.25, 'commit');
      await moHet('T10-NET2', { kepMoi: 0.031 });
      win.localStorage.removeItem('retouch.tuongTac');
    }
    st().cancelPreview();
  }

  /* ── PV · TH (rà soát vòng 1, 26/09) — job ẢNH GỐC mang `pipeline_version` của ẢNH; ô dải phim theo bản công thức ──
     Từ bản 7 chế độ giải mã (BAN7/RAW_VAI/SAU16) là DANH TÍNH phiên nét bên engine: Before/prefetch gửi `{}` ⇒ engine
     đọc bản 1 ⇒ HAI phiên nét mỗi ảnh (đo: +0,75–1,0 s After lúc mở, +87 MB) và prefetch làm ấm nhầm phiên (engine:
     `test_raw_vaisang.py` V9). `/thumb` nhận `params` (làn FC) ⇒ app gửi bản của ảnh, và xin lại ô khi bản đổi. */
  console.log('PV · TH — Before / prefetch / ô dải phim mang bản công thức của ảnh');
  {
    st().cancelPreview();
    const [a, b] = st().photoIds;
    const pa = st().photos[a].path;
    const pb = st().photos[b].path;
    check('TH-01 · ô dải phim nạp lúc thêm ảnh mang bản công thức của ảnh',
      thumbGoi.some((x) => x.path === pa && x.params?.pipeline_version === st().photos[a].params.pipeline_version),
      JSON.stringify(thumbGoi.filter((x) => x.path === pa)));
    // Ảnh kế (b) mang công thức bản 6 (phiên cũ): prefetch phải mang ĐÚNG bản của b, không phải của ảnh đang mở.
    // Cả hai về lạnh (không khung) ⇒ mở a đi đường Before, rảnh xong prefetch b.
    useStore.setState((s) => ({ photos: { ...s.photos,
      [a]: { ...s.photos[a], beforeUrl: null, afterUrl: null },
      [b]: { ...s.photos[b], params: { ...s.photos[b].params, pipeline_version: 6 }, beforeUrl: null, afterUrl: null } } }));
    const goc = hangGoi.length;
    st().selectPhoto(a);
    const moMoi = async (): Promise<void> => {
      for (const x of hangGoi.slice(goc)) if (!(x as any).__mo) { (x as any).__mo = true; x.mo('PV'); await nghi(); }
    };
    let nen: GoiPreview | undefined;
    for (let i = 0; i < 250 && !nen; i += 1) {   // hạn chót 5 s cho việc rảnh THẬT (prefetch hẹn 1 200 ms sau khi rảnh)
      await moMoi();
      await new Promise((r) => setTimeout(r, 20));
      nen = hangGoi.slice(goc).find((x) => x.body.path === pb);
    }
    const truoc = hangGoi.slice(goc).find((x) => x.body.path === pa && (x.body as any).khongDem === true);
    check('PV-01 · Before (ảnh gốc) mang `pipeline_version` của ảnh, không nhóm chỉnh nào',
      !!truoc && truoc.body.params?.pipeline_version === st().photos[a].params.pipeline_version && !('color' in (truoc.body.params ?? {})),
      JSON.stringify(truoc?.body.params));
    check('PV-02 · prefetch ảnh kế mang bản CỦA ẢNH ẤY (6), không nhóm chỉnh nào',
      JSON.stringify(nen?.body.params) === JSON.stringify({ pipeline_version: 6 }), JSON.stringify(nen?.body.params));
    await moMoi();
    st().cancelPreview();

    // TH-02/03: ảnh bản 6 có ô → nâng cấp ⇒ xin lại ô với bản 7, THAY ô cũ khi ô mới về; ⌘Z ⇒ xin lại với bản 6.
    st().addPhotos(['/tmp/dua/p3.JPG']);
    const c = st().photoIds[st().photoIds.length - 1];
    const pc = st().photos[c].path;
    await cho(() => !!st().photos[c].thumbUrl);
    useStore.setState((s) => ({ photos: { ...s.photos, [c]: { ...s.photos[c], params: { ...s.photos[c].params, pipeline_version: 6 }, thumbUrl: null } } }));
    void st().loadThumbs();
    await cho(() => !!st().photos[c].thumbUrl);
    st().selectPhoto(c);
    const n0 = thumbGoi.length;
    const url0 = st().photos[c].thumbUrl as string;
    const { PIPELINE_VERSION_CURRENT } = await import('../../src/lib/types');
    st().upgradePipeline();
    await cho(() => st().photos[c].thumbUrl !== url0);
    const lanNang = thumbGoi.slice(n0).filter((x) => x.path === pc);
    check('TH-02 · nâng cấp công thức ⇒ ô dải phim xin lại ĐÚNG MỘT lần với bản mới, ô cũ thu hồi khi ô mới về',
      lanNang.length === 1 && lanNang[0].params?.pipeline_version === PIPELINE_VERSION_CURRENT && st().photos[c].thumbUrl !== url0 && daThuHoi.includes(url0),
      JSON.stringify(lanNang));
    const n1 = thumbGoi.length;
    const url1 = st().photos[c].thumbUrl as string;
    st().undo();
    await cho(() => st().photos[c].thumbUrl !== url1);
    const lanLui = thumbGoi.slice(n1).filter((x) => x.path === pc);
    check('TH-03 · ⌘Z bước nâng cấp ⇒ ô xin lại với bản cũ (6)',
      lanLui.length === 1 && lanLui[0].params?.pipeline_version === 6, JSON.stringify(lanLui));
    const n2 = thumbGoi.length;
    st().setParam('color.exposure', 0.2, 'commit');
    st().undo();
    for (let i = 0; i < 20; i += 1) await nghi();
    check('TH-04 · (đối chứng) ⌘Z một bước KHÔNG đổi bản ⇒ không lượt `/thumb` nào',
      thumbGoi.length === n2, `${thumbGoi.length - n2} lượt`);
    st().cancelPreview();
  }

  /* ── R2 (26/09, feedback sau 3.5) — MỘT danh tính công thức/giải mã cho Before · After · ô dải phim · hình học mặt ────
     Bản ≥ 7 giải mã RAW/16-bit khác bản 1–6 (engine: `test_nang_cap_phien.py` — Before bản 7 ≠ bản 6, 6→7→6→7 = hai
     phiên). Trước R2: chữ ký Before chỉ là crop ⇒ nâng RAW đang mở giữ Before giải mã cũ; Before/ô dải phim ĐẦU còn bay lúc
     đổi bản thắng bản hiện hành; hình học mặt (thứ tự chip Makeup = `FaceMakeup.index`) khoá theo ảnh, không theo bản. */
  console.log('R2 · nâng/⌘Z công thức: Before theo lớp giải mã; Before · ô dải phim · hình học mặt đang bay lệch bản không thắng');
  {
    const { PIPELINE_VERSION_CURRENT: V } = await import('../../src/lib/types');   // bản đích = bản hiện hành (7 → 8 từ 27/09)
    st().cancelPreview();
    const moTiep = async (tag: string): Promise<GoiPreview | undefined> => {
      await cho(() => hangGoi.some((y) => !(y as any).__mo), 80);   // lượt kế có thể còn nằm debounce/microtask
      const x = hangGoi.find((y) => !(y as any).__mo);
      if (!x) return undefined;
      (x as any).__mo = true;
      x.mo(tag);
      await cho(() => true, 30);
      return x;
    };
    const moHetR = async (tag: string): Promise<any[]> => {
      const ra: any[] = [];
      for (let x = await moTiep(tag); x; x = await moTiep(tag)) ra.push(x.body);
      return ra;
    };
    const hinh = (ds: any[]) => JSON.stringify(ds.map((b) => [b.khongDem ? 'B' : 'A', b.params?.pipeline_version]));
    const datBan = (id: string, ban: number) => useStore.setState((s) => ({ photos: { ...s.photos,
      [id]: { ...s.photos[id], params: { ...s.photos[id].params, color: { ...s.photos[id].params.color, exposure: 0.2 }, pipeline_version: ban } } } }));

    /* (a) RAW bản 6 ĐANG MỞ, Before + After đã trên màn ⇒ Nâng cấp. */
    st().addPhotos(['/tmp/dua/r2a.CR3']);
    const a = st().photoIds[st().photoIds.length - 1];
    datBan(a, 6);
    st().selectPhoto(a);
    await moHetR('R2A-MO');
    const before6 = st().photos[a].beforeUrl as string;
    check('R2 · (tiền đề) ảnh bản 6 đang mở có Before + After riêng', !!before6?.includes('R2A-MO') && !!st().photos[a].afterUrl && st().photos[a].afterUrl !== before6,
      `${before6} · ${st().photos[a].afterUrl}`);
    let luonCo = true;
    const boNghe = useStore.subscribe((s) => { if (!s.photos[a]?.beforeUrl || !s.photos[a]?.afterUrl) luonCo = false; });
    const g0 = hangGoi.length;
    await st().upgradePipeline();
    await moHetR('R2A-V7');
    boNghe();
    const nang = hangGoi.slice(g0).map((x) => x.body as any);
    check('R2-01 · nâng RAW đang mở ⇒ Before bản 7 (khongDem, không nhóm chỉnh) TRƯỚC, rồi After bản 7',
      hinh(nang) === `[["B",${V}],["A",${V}]]` && !('color' in (nang[0]?.params ?? {})), hinh(nang));
    check('R2-01 · Before mới THAY Before cũ khi về — không khoảnh khắc trống, Before cũ được thu hồi',
      luonCo && !!st().photos[a].beforeUrl?.includes('R2A-V7') && daThuHoi.includes(before6), `${st().photos[a].beforeUrl}`);
    const g1 = hangGoi.length;
    st().undo();
    await moHetR('R2A-U');
    check('R2-02 · ⌘Z bước nâng ⇒ Before + After về bản 6', hinh(hangGoi.slice(g1).map((x) => x.body)) === '[["B",6],["A",6]]',
      hinh(hangGoi.slice(g1).map((x) => x.body)));
    const g2 = hangGoi.length;
    st().redo();
    await moHetR('R2A-R');
    check('R2-02 · ⌘⇧Z ⇒ Before + After bản 7', hinh(hangGoi.slice(g2).map((x) => x.body)) === `[["B",${V}],["A",${V}]]`,
      hinh(hangGoi.slice(g2).map((x) => x.body)));
    st().setParam('color.exposure', 0.25, 'commit');
    await moHetR('R2A-C');
    const g3 = hangGoi.length;
    st().undo();
    await moHetR('R2A-C2');
    check('R2-02 · (đối chứng) ⌘Z một bước KHÔNG đổi bản ⇒ chỉ After, không dựng lại Before',
      hinh(hangGoi.slice(g3).map((x) => x.body)) === `[["A",${V}]]`, hinh(hangGoi.slice(g3).map((x) => x.body)));

    /* (b) Before bản 6 CÒN BAY lúc bấm Nâng cấp (ngay sau mở ảnh) ⇒ nó về sau, không được là Before cuối. */
    st().addPhotos(['/tmp/dua/r2b.CR3']);
    const b = st().photoIds[st().photoIds.length - 1];
    datBan(b, 6);
    const gb = hangGoi.length;
    st().selectPhoto(b);
    await cho(() => hangGoi.length > gb);
    const bay = hangGoi[gb];
    check('R2-03 · (tiền đề) Before bản 6 đang bay', (bay?.body as any)?.khongDem === true && bay.body.params?.pipeline_version === 6);
    await st().upgradePipeline();
    (bay as any).__mo = true;
    bay.mo('R2B-CU');
    await cho(() => true, 30);
    const sauB = await moHetR('R2B-V7');
    check('R2-03 · Before cũ về SAU khi nâng ⇒ Before bản 7 đi NGAY sau nó, After bản 7 cuối; Before cuối là bản 7',
      hinh(sauB) === `[["B",${V}],["A",${V}]]` && !!st().photos[b].beforeUrl?.includes('R2B-V7') && !!st().photos[b].afterUrl?.includes('R2B-V7'),
      `${hinh(sauB)} · ${st().photos[b].beforeUrl}`);

    /* (c) ô dải phim ĐẦU TIÊN còn bay khi bản đổi (hai chiều: 7 → 6 như phiên cũ nạp, rồi 6 → 7 nâng cấp). */
    thumbGiu = true;
    const t0 = thumbGoi.length;
    st().addPhotos(['/tmp/dua/r2c.CR3']);
    const c = st().photoIds[st().photoIds.length - 1];
    const pc = st().photos[c].path;
    await cho(() => thumbCho.length > 0);
    datBan(c, 6);
    thumbCho.shift()?.();
    await cho(() => thumbCho.length > 0);
    await st().upgradePipeline([c]);
    thumbCho.shift()?.();
    await cho(() => thumbCho.length > 0);
    thumbCho.shift()?.();
    await cho(() => !!st().photos[c].thumbUrl);
    thumbGiu = false;
    const banThumb = thumbGoi.slice(t0).filter((x) => x.path === pc).map((x) => x.params?.pipeline_version);
    const thuHoiThumb = daThuHoi.filter((u) => u.includes('/thumb-v')).length;
    check('R2-04 · ô đầu còn bay lúc đổi bản ⇒ ô lệch bản bị vứt (thu hồi), xin lại bản hiện hành: 7 → 6 → 7',
      JSON.stringify(banThumb) === `[${V},6,${V}]` && !!st().photos[c].thumbUrl?.includes(`/thumb-v${V}/`) && thuHoiThumb >= 2,
      `${JSON.stringify(banThumb)} · ${st().photos[c].thumbUrl} · thu hồi ${thuHoiThumb}`);

    /* (d) hình học mặt (dải chip Makeup đọc chỉ số theo luật mặt của CÔNG THỨC) theo bản. */
    st().selectPhoto(a);
    await moHetR('R2A-L');
    const l0 = lmGoi.length;
    await st().loadFaceGeom();
    await st().loadFaceGeom();
    check('R2-05 · (đối chứng) hỏi hình học hai lần cùng bản ⇒ một lượt /landmarks', lmGoi.length === l0 + 1, `${lmGoi.length - l0}`);
    datBan(a, 6);   // cùng ảnh, đổi bản (⌘Z bước nâng đi đúng đường này — `applyHistory` ghi params)
    await st().loadFaceGeom();
    check('R2-05 · đổi bản ⇒ hình học mặt xin lại với bản 6', lmGoi.length === l0 + 2 && lmGoi[lmGoi.length - 1].params?.pipeline_version === 6,
      JSON.stringify(lmGoi.slice(l0).map((x) => x.params?.pipeline_version)));

    /* (e) KHÔNG TRẢ GIÁ cho ca thường: ảnh bản 7 (mọi ảnh mới nhập) được prefetch Before lúc rảnh ⇒ mở nó đi thẳng After —
       chữ ký lớp giải mã phải trùng giữa Before nền (không crop) và chữ ký cần lúc mở. */
    st().cancelPreview();
    st().addPhotos(['/tmp/dua/r2e1.CR3', '/tmp/dua/r2e2.CR3']);
    const [e1, e2] = st().photoIds.slice(-2);
    await cho(() => !!st().photos[e2].thumbUrl);
    st().selectPhoto(e1);
    await moHetR('R2E-MO');
    let nenE: GoiPreview | undefined;
    await choThat(() => { nenE = hangGoi.find((x) => !(x as any).__mo && x.body.path === st().photos[e2].path); return !!nenE; }, 5000);
    await moHetR('R2E-NEN');
    check('R2-06 · (tiền đề) Before nền của ảnh kế mang bản 7, ảnh kế có Before', nenE?.body.params?.pipeline_version === V && !!st().photos[e2].beforeUrl,
      JSON.stringify(nenE?.body.params));
    const ge = hangGoi.length;
    st().selectPhoto(e2);
    await moHetR('R2E-MO2');
    check('R2-06 · mở ảnh bản 7 đã prefetch ⇒ KHÔNG dựng lại Before, chỉ After', hinh(hangGoi.slice(ge).map((x) => x.body)) === `[["A",${V}]]`,
      hinh(hangGoi.slice(ge).map((x) => x.body)));
    st().cancelPreview();
  }

  sched.dispose();
  detach();

  /* ── VIEW-TT-01 · R1 (review tích hợp 19/09) — khung TẠM không đổi thang hình học của khung xem ──────────────────
     Khung tạm là khung nét THU 0,62×. `Viewer` đo khổ bitmap đang hiện làm `natural` ⇒ bản trước đổi thang cả cụm
     hình học theo từng khung kéo: nút 100% và trần phóng tụt còn 0,62×, `vuotProxy` bật ở mức phóng khung nét chưa
     cần ⇒ `useTile` bắn `POST /tile` khổ gốc rồi bỏ dở. `Viewer` THẬT, ảnh giả mang khổ theo URL (jsdom không giải mã
     blob), tờ giấy 800×600; URL tạm/nét là URL THẬT bộ điều phối vừa giao ở TUONG-08 (sổ `laKhungTam`). */
  console.log('VIEW-TT-01 · khung tạm đang hiện: nút 100% và ô soi 1:1 vẫn theo khổ khung NÉT');
  {
    const React = await import('react');
    const { act } = React as any;
    const { createRoot } = await import('react-dom/client');
    const { Viewer } = await import('../../src/components/Viewer');
    const { laKhungTam } = await import('../../src/retouch/preview/usePreviewScheduler');
    check('VIEW-TT-01 · (tiền đề) URL tạm/nét lấy từ TUONG-08 đúng loại trong sổ khung tạm',
      laKhungTam(urlTamR1) && !laKhungTam(urlNetR1), `${urlTamR1} · ${urlNetR1}`);
    const nonceCu = st().previewNonce;
    const khoAnh = new Map<string, [number, number]>([[urlNetR1, [1800, 1200]], [urlTamR1, [1116, 744]]]);
    class AnhGia {
      onload: null | (() => void) = null;
      onerror: null | (() => void) = null;
      naturalWidth = 0;
      naturalHeight = 0;
      set src(v: string) {
        const k = khoAnh.get(v);
        if (!k) return;
        this.naturalWidth = k[0];
        this.naturalHeight = k[1];
        setTimeout(() => this.onload?.(), 0);
      }
    }
    const anhCu = g.Image;
    const anhCuWin = win.Image;
    g.Image = AnhGia;
    (win as any).Image = AnhGia;
    const moTaCu = {
      clientWidth: Object.getOwnPropertyDescriptor(win.Element.prototype, 'clientWidth'),
      clientHeight: Object.getOwnPropertyDescriptor(win.Element.prototype, 'clientHeight'),
    };
    for (const [ten, v] of [['clientWidth', 800], ['clientHeight', 600]] as const) {
      Object.defineProperty(win.Element.prototype, ten, { configurable: true, get: () => v });
    }
    let zoomBao: number | null = null;
    const host = win.document.createElement('div');
    win.document.body.appendChild(host);
    const root = createRoot(host);
    const ve = async (afterUrl: string, zoom: number): Promise<void> => {
      await act(async () => {
        root.render(React.createElement(Viewer as any, {
          previewState: { phase: 'idle' }, refining: false, beforeUrl: urlNetR1, afterUrl, viewMode: 'after',
          zoom, onZoomChange: (z: number) => { zoomBao = z; },
          photoPath: '/tmp/dua/p1.JPG', photoParams: { skin: { textured_smoothing: 75 } },
          sourceWidth: 6000, sourceHeight: 4000, proxySize: 1800,
        }));
      });
      for (let k = 0; k < 6; k += 1) await act(async () => { await nghi(); });
    };
    const bam100 = async (): Promise<number | null> => {
      const nut = [...host.querySelectorAll('button')].find((b) => /^\d+%$/.test((b.textContent ?? '').trim()));
      zoomBao = null;
      await act(async () => { nut?.dispatchEvent(new win.MouseEvent('click', { bubbles: true })); });
      return zoomBao;
    };
    // Khung nét 1800×1200 của ảnh 6000×4000 trên tờ 800 px: 1:1 = 6000 / 800 = 7,5× fit. Khung tạm 1116 px: 4,65×.
    await ve(urlNetR1, 1);
    const moc = await bam100();
    check('VIEW-TT-01 · (đối chứng dương) khung NÉT đang hiện: nút 100% đưa tới 1:1 = 7,5× fit',
      moc !== null && Math.abs(moc - 7.5) < 0.01, String(moc));
    await ve(urlTamR1, 1);
    const tam = await bam100();
    check('VIEW-TT-01 · khung TẠM đang hiện: nút 100% VẪN là 1:1 thật 7,5× (không tụt về 4,65× của bitmap 0,62×)',
      tam !== null && Math.abs(tam - 7.5) < 0.01, String(tam));
    // 2× fit: khung nét CHƯA bị kéo giãn (800 × 2 = 1600 < 1800 px) ⇒ ô soi tắt; khung tạm không được bật nó.
    const tileTruoc = tileGoi.length;
    await ve(urlTamR1, 2);
    await act(async () => { await new Promise((r) => setTimeout(r, 600)); }); // > hoãn 220 ms của `useTile`
    check('VIEW-TT-01 · khung TẠM ở 2× fit KHÔNG bật ô soi 1:1 (không `POST /tile` khổ gốc)',
      tileGoi.length === tileTruoc, `${tileGoi.length - tileTruoc} lượt /tile`);
    // Đối chứng dương của thước `/tile`: 2,5× fit trên khung nét (2000 > 1800 px) ⇒ ô soi bật.
    await ve(urlNetR1, 2.5);
    let coTile = false;
    await act(async () => { coTile = await choThat(() => tileGoi.length > tileTruoc, 3000); await nghi(); });
    check('VIEW-TT-01 · (đối chứng dương) khung NÉT ở 2,5× fit ⇒ ô soi 1:1 bật', coTile, `${tileGoi.length - tileTruoc} lượt /tile`);
    await act(async () => { root.unmount(); });
    host.remove();
    for (const ten of ['clientWidth', 'clientHeight'] as const) {
      const cu = moTaCu[ten];
      if (cu) Object.defineProperty(win.Element.prototype, ten, cu);
      else delete (win.Element.prototype as any)[ten];
    }
    g.Image = anhCu;
    (win as any).Image = anhCuWin;
    useStore.setState({ previewNonce: nonceCu });
  }

  // 16/09: quay lại ảnh nhiều chỉnh sửa phải giữ khung đã dựng trong lúc làm mới.
  const ids = st().photoIds.slice(0, 2);
  st().selectPhoto(ids[0]);
  st()._applyAfter(ids[0], 'blob:retained-edits', 1, 0, true);
  st().selectPhoto(ids[1]);
  st().selectPhoto(ids[0]);
  check('quay lại ảnh giữ preview đã chỉnh, không trở về ảnh gốc/trống',
    st().photos[ids[0]].afterUrl === 'blob:retained-edits');
  check('preview giữ lại đang làm mới, không warming che khung cũ', st().previewState.phase === 'rendering');

  // Duyệt album lớn không giữ vô hạn bitmap; thumb là chủ sở hữu riêng.
  const extra = ['lru-c', 'lru-d', 'lru-e'];
  const template = st().photos[ids[0]];
  useStore.setState({ photos: { ...st().photos, ...Object.fromEntries(extra.map(id => [id, { ...template, id, beforeUrl: null, afterUrl: null, thumbUrl: `blob:thumb-${id}` }])) } });
  for (const id of extra) { st().selectPhoto(id); st()._applyAfter(id, `blob:edited-${id}`, 1, 0, true); }
  check('giữ không quá ba ảnh preview sau khi đi qua năm ảnh', Object.values(st().photos).filter(p => p.afterUrl || p.beforeUrl).length <= 3);
  check('ảnh bị đẩy ra khỏi LRU đã thu hồi URL hiệu chỉnh', daThuHoi.includes('blob:retained-edits') && !st().photos[ids[0]].afterUrl);
  check('LRU không thu hồi thumb của album', extra.every(id => st().photos[id].thumbUrl === `blob:thumb-${id}` && !daThuHoi.includes(`blob:thumb-${id}`)));

  console.log(`\n${passed} ✓ · ${failed} ✗`);
  if (failed > 0) throw new Error(`check:dua ĐỎ — ${failed} ca hỏng`);
}
