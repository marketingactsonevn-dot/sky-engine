/**
 * BÀN ĐO «NĂM CẢNH HỘP XUẤT» — five scenes of the Export dialog, measured in real Chrome.
 *
 *   Terminal:    node scripts/retouch/chrome/chay-do-xuat.mjs
 *   Trình duyệt: mở http://localhost:5198/do-xuat.html rồi gọi `await XB.chay()`
 *
 * ================================================================================================
 * MÓN NỢ NÀY LÀ GÌ
 * ================================================================================================
 * The debt this bench paid: the Export dialog has five scenes GATED BEHIND the `/health` flag that
 * nobody had checked — multi-channel layout (`BangKenh`) · 16-bit TIFF · AI upscale · «Kèm design» ·
 * the exporting screen and the error screen — believed to be «impossible to build in a browser», so
 * browser state screenshots did not cover them. The question for human eyes: «does the right card
 * scroll at 1024×700, is any label clipped».
 *
 * HAI VẾ CỦA CÂU ẤY KHÔNG CÙNG MỘT SỰ THẬT, và đó là lý do file này tồn tại:
 *
 *   · «GÁC SAU CỜ» LÀ THẬT. Cả năm cảnh đứng sau một lượt `GET /health` (`kenhXuat`, `tiff16`,
 *     `upscale`), sau `GET /upscale`, sau `useDesignStore.docs`, hoặc sau một job đang chạy.
 *     Không engine ⇒ không cảnh nào mọc.
 *   · «KHÔNG DỰNG ĐƯỢC» LÀ SAI. Cả năm cửa ấy đi qua đúng `window.fetch` + một store zustand.
 *     Chặn `fetch` là dựng được cả năm, và `check-uxui.ts` (UX-09) đã làm đúng thế từ 27/08 cho
 *     hai màn job. Thứ THẬT SỰ thiếu là một máy đo có LAYOUT: UX-09/UX-16 chạy trong jsdom, nơi
 *     mọi `getBoundingClientRect()` trả 0 (§I-bis), nên chúng dựng được cảnh mà không đo được
 *     một pixel nào. And the question is exactly about pixels.
 *
 * Nên file này = engine giả của UX-09 + Chrome thật của `ban-can.tsx`, ghép lại và ghim ở đúng
 * cỡ cửa sổ Boss dùng (1024×700).
 *
 * ================================================================================================
 * ĐỐI CHỨNG DƯƠNG — VÌ SAO BẢNG NÀY CÓ BỐN HÀNG «dc-…»
 * ================================================================================================
 * §C-39 of `docs/BAY-NATIVE.md`: an uncomposited window makes WKWebView stall both
 * `requestAnimationFrame` and `requestVideoFrameCallback`, and every measurement becomes a measurement
 * OF THE WINDOW. The same class of bug appears here in another form: a layout instrument whose
 * stylesheet is dead, or whose element is not yet in the tree, prints `catNgang: 0` and `thanCuon: 0`
 * — «perfect» — for a box that does not exist. That zero looks exactly like the zero of a healthy layout.
 *
 * Nên mỗi lượt chạy tự châm bốn tác động mà hệ CHẮC CHẮN phải phản ứng, ĐO CÙNG LƯỢT CÙNG MÁY ĐO:
 *
 *   dc-css     bốn tính chất Tailwind đã tính (`--color-canvas`, `.flex`, `.overflow-hidden`,
 *              `.h-app-shell`) — stylesheet có sống không. Chép nguyên cách của `ban-can.tsx`.
 *   dc-cat     nhét một `<p class="truncate" style="width:24px">` chữ dài vào THÂN HỘP THẬT ⇒
 *              máy đếm nhãn-bị-cắt phải nhảy lên ≥ 1. Ra 0 ⇒ máy đếm mù ⇒ vứt cả lượt.
 *   dc-cuon    ép `max-height: 200px` lên chính hộp thoại ⇒ máy đo cuộn phải báo > 0 px bị
 *              giấu. Ra 0 ⇒ máy đo cuộn mù ⇒ vứt cả lượt.
 *   dc-tat-co  mở lại hộp với `/health` KHÔNG cờ nào ⇒ TIFF, «Phóng to», khuôn kênh phải BIẾN
 *              MẤT. Còn nguyên ⇒ engine giả không hề được đọc ⇒ mọi hàng trên là hàng của một
 *              cảnh khác.
 *
 * Ba hàng đầu là đối chứng của MÁY ĐO. Hàng thứ tư là đối chứng của CẢNH — nó trả lời «cái tôi
 * vừa đo có đúng là cảnh gác sau cờ không, hay là màn mặc định trông giống thế».
 *
 * ================================================================================================
 * ĐÚNG MỘT VẾ ĐƯỢC PHÉP ĐỎ — VÀ VÌ SAO CHIỀU CAO KHÔNG PHẢI VẾ ĐÓ
 * ================================================================================================
 * Đây gần như là một THƯỚC: nó in số. Bốn thứ làm nó ném — CSS chết, hai đối chứng dương ra 0,
 * cảnh không mọc — vì cả bốn biến mọi con số còn lại thành số của một app khác. Và đúng MỘT
 * luật nội dung được phép đỏ (canh ở người lái `chay-do-xuat.mjs`):
 *
 *   `catCam` = 0 — KHÔNG nhãn nào bị cắt mà không rê chuột đọc lại được.
 *
 * Vì sao chính nó: cắt-CÓ-`title` là một quyết định thiết kế đã có mặt khắp `ExportDialog`
 * (`sizeLine`, `upscaleLine`, `SettingRow` treo `title` cả hàng) — mất chỗ nhưng không mất chữ.
 * Cắt-KHÔNG-`title` là chữ bốc hơi: đo 08/09 trên khuôn «Giao khách đủ bộ», năm dòng cây kênh
 * mất 9–37% phần đuôi, mà phần đuôi đúng là «≈499 KB · kèm watermark · không thông tin máy ảnh»
 * — tức chính ba khác biệt mà khối ấy sinh ra để nói.
 *
 * CÒN CHIỀU CAO THÌ KHÔNG GÁC. Số đo được ở 1024×700: hộp CHẠM trần 644 và giấu 118 px (VI) /
 * 136 px (EN) khi lô chạy khuôn 5 kênh, 54 px khi TIFF + ×4 + Nâng cao mở. Đó là một con số
 * THẬT và nó nằm trong bảng — nhưng biến nó thành cổng đỏ là tự phong một ngưỡng chưa ai
 * duyệt, và cách duy nhất để xanh lại là bỏ bớt hàng khỏi cột trái. Việc ấy là mắt Boss.
 */

/* CSS TRƯỚC MỌI THỨ. Không có dòng này thì mọi class Tailwind là chữ suông và bảng đo là bảng
   của một app không có bố cục — cái giá đã đo được ở `ban-can.tsx` (53 lượt vẽ + màn lỗi). */
import '../../../src/index.css';

import type { ExportPhoto, ExportSettings } from '../../../src/components/ExportDialog';
import type { DesignDoc } from '../../../src/lib/design';

/* ================================================================================================
 * ENGINE GIẢ — MỘT CỬA `fetch`, ĐỌC HAI BIẾN
 * ============================================================================================== */

/** Cờ `/health.features` cảnh hiện tại công bố. Đổi giữa hai cảnh, hộp mở lại là đọc lại. */
let CO: string[] = [];
/** Tỉ lệ CÒN TRỌNG SỐ mà `GET /upscale` trả về — rỗng = có cờ nhưng chưa tải trọng số. */
let TYLE: number[] = [];
/** Khuôn khung SSE + trạng thái job cho hai cảnh màn-job. `null` = chưa cảnh nào cần job. */
let JOB: { id: string; khung: object[]; treo: boolean; cuoi: object } | null = null;

const jsonResp = (obj: object): Response =>
  ({
    ok: true, status: 200, statusText: 'OK', headers: { get: () => null },
    json: async () => obj, text: async () => JSON.stringify(obj), body: null,
  }) as unknown as Response;

/** Luồng SSE giả — đúng khuôn `data: …\n\n` mà `streamSse` của `lib/api` đọc (chép UX-09). */
function sse(frames: object[], treo: boolean): Response {
  return {
    ok: true, status: 200, statusText: 'OK', headers: { get: () => null },
    body: {
      getReader() {
        let i = 0;
        return {
          read: async () => {
            if (i < frames.length) {
              return {
                done: false,
                value: new TextEncoder().encode(`data: ${JSON.stringify(frames[i++])}\n\n`),
              };
            }
            /* `treo` = worker đang cày một ảnh 44.8 MP: read() không bao giờ resolve. Màn tiến
               độ khi đó ĐỨNG YÊN — đo một trạng thái tĩnh, không chộp khung theo đồng hồ. */
            if (treo) return new Promise<never>(() => {});
            return { done: true, value: undefined };
          },
          releaseLock: () => {},
          cancel: async () => {},
        };
      },
    },
  } as unknown as Response;
}

const fetchGoc = window.fetch.bind(window);
window.fetch = (async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  if (url.includes('/health')) return jsonResp({ ok: true, missing: [], features: CO });
  if (url.includes('/upscale')) {
    return jsonResp({
      sanSang: TYLE.length > 0, kho: '/kho/upscale', tyLe: TYLE, tyLeHopLe: [2, 4],
      thieu: [], ep: 'CoreML', epUuTien: 'CoreML', tranPixelRa: 178_956_970,
      msMoiMpx: { '2': 3000, '4': 12500 }, napMs: 0,
    });
  }
  /* 400 (không phải 404) = engine MỚI có route dựng lớp design — xem `designLayerSupported`. */
  if (url.includes('/design/layer')) return { ...jsonResp({}), status: 400 } as Response;
  if (JOB && url.includes('/jobs')) {
    if (url.endsWith('/jobs') && init?.method === 'POST') {
      return jsonResp({ id: JOB.id, state: 'running', done: 0, total: 12, error: null, outputs: [] });
    }
    if (url.includes(`/jobs/${JOB.id}/events`)) return sse(JOB.khung, JOB.treo);
    if (url.includes(`/jobs/${JOB.id}`) && init?.method === 'DELETE') return jsonResp({ cancelled: true });
    if (url.includes(`/jobs/${JOB.id}`)) return jsonResp(JOB.cuoi);
  }
  /* Cửa lạ: KHÔNG nhường về mạng thật (§O — bàn đo không được châm tải lên máy sản xuất). */
  return jsonResp({});
}) as typeof window.fetch;
void fetchGoc;

/* ================================================================================================
 * MÁY ĐO — BỐN CON SỐ VÀ MỘT DANH SÁCH
 * ============================================================================================== */

const nghi = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** Chờ tới khi `hoi()` đúng, tối đa `hanMs`. Không bao giờ chờ mù theo đồng hồ. */
async function cho(hoi: () => boolean, hanMs: number, ten: string): Promise<void> {
  const het = Date.now() + hanMs;
  while (Date.now() < het) {
    if (hoi()) return;
    await nghi(25);
  }
  throw new Error(`Chờ quá ${hanMs} ms: ${ten}`);
}

function hopThat(): HTMLElement {
  const el = document.body.querySelector('[role="dialog"][aria-modal="true"]');
  if (!el) throw new Error('hộp Xuất không mọc ra — mọi phép đo dưới sẽ là phép đo về hư không');
  return el as HTMLElement;
}

/** Thân cuộn của vỏ hộp — con TRỰC TIẾP mang `overflow-y: auto` (xem `DialogShell`). */
function thanCuonEl(hop: HTMLElement): HTMLElement | null {
  return (
    ([...hop.children] as HTMLElement[]).find((e) => getComputedStyle(e).overflowY === 'auto') ?? null
  );
}

/**
 * NHÃN BỊ CẮT — phần tử có chữ mà bề rộng nội dung vượt khung VÀ khung ấy cắt.
 *
 * Hỏi `scrollWidth > clientWidth` chứ không đi tìm class `truncate`: một `min-w-0` thiếu ở cha
 * cắt chữ y hệt mà không mang class nào, và bản dịch dài mới là thứ làm chữ tràn — không phải
 * cái class. Ngưỡng 1px vì `scrollWidth` làm tròn lên.
 */
function nhanBiCat(goc: HTMLElement): { chu: string; cam: boolean }[] {
  const ra: { chu: string; cam: boolean }[] = [];
  for (const el of goc.querySelectorAll<HTMLElement>('*')) {
    if (el.scrollWidth <= el.clientWidth + 1) continue;
    const cs = getComputedStyle(el);
    if (cs.overflowX === 'visible') continue;
    const chu = (el.textContent ?? '').trim();
    if (!chu) continue;
    /* Chỉ kể phần tử SÁT chữ: cha của một chữ bị cắt cũng vượt khung, và kể cả cây là kể một
       lỗi năm lần. «Sát chữ» = không có con nào cũng đang bị cắt. */
    if ([...el.querySelectorAll<HTMLElement>('*')].some((c) => c.scrollWidth > c.clientWidth + 1)) continue;
    ra.push({
      chu: `${chu.slice(0, 44)} [${el.clientWidth}<${el.scrollWidth}]`,
      /* CÂM = bị cắt VÀ không một tổ tiên nào mang `title` ⇒ chữ MẤT HẲN, không rê chuột đọc
         lại được. Đây là vế duy nhất của phép đo này được phép đỏ: cắt-có-title là một quyết
         định thiết kế đã có mặt khắp file (`sizeLine`, `upscaleLine`, `SettingRow`), còn
         cắt-không-title là chữ bốc hơi. */
      cam: el.closest('[title]') === null,
    });
  }
  return ra;
}

interface SoDo {
  hopCao: number;
  tran: number;
  duCao: number;
  thanCuon: number;
  traiCao: number | null;
  phaiCao: number | null;
  catNgang: number;
  /** Trong số đó, bao nhiêu nhãn CÂM — cắt mà không rê chuột đọc lại được. Đây là vế đỏ. */
  catCam: number;
  catAi: string;
}

function doHop(): SoDo {
  const hop = hopThat();
  const than = thanCuonEl(hop);
  const luoi = hop.querySelector('.grid');
  const cot = luoi ? ([...luoi.children] as HTMLElement[]) : [];
  const cat = nhanBiCat(hop);
  const tran = Math.round((0.92 * window.innerHeight) / 1);
  const hopCao = Math.round(hop.getBoundingClientRect().height);
  return {
    hopCao,
    tran,
    duCao: tran - hopCao,
    thanCuon: than ? than.scrollHeight - than.clientHeight : -1,
    traiCao: cot[0] ? Math.round(cot[0].getBoundingClientRect().height) : null,
    phaiCao: cot[1] ? Math.round(cot[1].getBoundingClientRect().height) : null,
    catNgang: cat.length,
    catCam: cat.filter((x) => x.cam).length,
    /* Kể tên những nhãn CÂM trước — chúng là thứ phải sửa; hết câm mới kể tới nhãn có title. */
    catAi: [...cat.filter((x) => x.cam), ...cat.filter((x) => !x.cam)]
      .slice(0, 3).map((x) => x.chu).join(' | '),
  };
}

/**
 * SOI CHI TIẾT MỘT CẢNH ĐANG TRÊN MÀN — hai câu mà bảng tóm tắt không trả lời được.
 *
 * (a) CỘT NÀO ĐẨY CHIỀU CAO. Lưới khai `items-stretch` nên hai cột LUÔN cao bằng nhau: đọc
 *     `traiCao`/`phaiCao` trong bảng là đọc chiều cao của HÀNG, không của cột. Câu «thẻ phải
 *     có cuộn không» chỉ trả lời được bằng chiều cao TỰ NHIÊN — nên ở đây tạm đặt
 *     `align-items: start`, đo, rồi trả lại nguyên trạng. Một can thiệp có hoàn tác, đo cùng
 *     lượt cùng máy đo.
 * (b) NHÃN NÀO BỊ CẮT, CẮT BAO NHIÊU, CÓ `title` ĐỠ KHÔNG. Một chuỗi `truncate` CÓ `title` là
 *     một quyết định thiết kế (rê chuột đọc được); một chuỗi bị cắt KHÔNG có `title` là chữ
 *     mất hẳn. Hai thứ ấy không được đếm chung một con số.
 */
function soi(): object {
  const hop = hopThat();
  const luoi = hop.querySelector('.grid') as HTMLElement | null;
  let traiTuNhien: number | null = null;
  let phaiTuNhien: number | null = null;
  if (luoi) {
    /* `align-self: stretch` NẰM TRÊN CHÍNH CỘT (`DialogColumn stretch`), nên đặt `align-items`
       ở lưới cha KHÔNG gỡ được — lượt đo đầu 08/09 mắc đúng bẫy đó và in ra hai con số bằng
       nhau y như cũ, trông rất giống một câu trả lời. Phải gỡ ở đứa con. */
    const cot = [...luoi.children] as HTMLElement[];
    const cu = cot.map((c) => c.style.alignSelf);
    for (const c of cot) c.style.alignSelf = 'start';
    void luoi.offsetHeight;
    traiTuNhien = cot[0] ? Math.round(cot[0].getBoundingClientRect().height) : null;
    phaiTuNhien = cot[1] ? Math.round(cot[1].getBoundingClientRect().height) : null;
    cot.forEach((c, i) => { c.style.alignSelf = cu[i] ?? ''; });
    void luoi.offsetHeight;
  }
  const cat: object[] = [];
  for (const el of hop.querySelectorAll<HTMLElement>('*')) {
    if (el.scrollWidth <= el.clientWidth + 1) continue;
    if (getComputedStyle(el).overflowX === 'visible') continue;
    const chu = (el.textContent ?? '').trim();
    if (!chu) continue;
    if ([...el.querySelectorAll<HTMLElement>('*')].some((c) => c.scrollWidth > c.clientWidth + 1)) continue;
    cat.push({
      chu: chu.slice(0, 60),
      rong: el.clientWidth,
      can: el.scrollWidth,
      matPhanTram: Math.round(((el.scrollWidth - el.clientWidth) / el.scrollWidth) * 100),
      /* `closest('[title]')` chứ không chỉ hỏi chính nó và cha: `SettingRow` treo `title` ở
         CẢ HÀNG còn chữ bị cắt là một `<span>` cháu — trình duyệt vẫn hiện tooltip khi rê lên
         span. Hỏi hẹp hơn là báo oan «chữ mất hẳn» cho một chỗ rê chuột đọc được, và một máy đo
         báo oan thì cái nó báo ĐÚNG cũng mất giá. */
      coTitle: el.closest('[title]') !== null,
    });
  }
  return { traiTuNhien, phaiTuNhien, cat };
}

/** Dấu vân tay của CẢNH: cảnh nào không mọc thì con số của nó là con số của màn mặc định. */
function mocCanh(): string {
  const hop = hopThat();
  const chu = hop.textContent ?? '';
  const dau: string[] = [];
  if (/TIFF 16-bit/.test(chu)) dau.push('tiff');
  if (hop.querySelector('details')) dau.push('nangcao');
  const kenh = [...hop.querySelectorAll('p')].filter((p) => (p.textContent ?? '').startsWith('└'));
  if (kenh.length > 0) dau.push(`kenh${kenh.length}`);
  if (/Phóng to bằng AI|AI upscaling/.test(chu)) dau.push('phongto');
  if (/Làm nét đầu ra|Output sharpening/.test(chu)) dau.push('lamnet');   // HM-RT-03
  if (/Kèm design|Include design/.test(chu)) dau.push('design');
  if (hop.querySelector('.grid') === null) dau.push('manjob');
  return dau.join('+') || '(trống)';
}

/* ================================================================================================
 * TỰ KIỂM CỦA CHÍNH MÁY ĐO — chép cách của `ban-can.tsx`, cùng bốn tính chất
 * ============================================================================================== */

function tuKiemCSS(): string {
  const token = getComputedStyle(document.documentElement).getPropertyValue('--color-canvas').trim();
  const thu = (cls: string): { display: string; overflowX: string; height: string } => {
    const el = document.createElement('div');
    el.className = cls;
    el.style.position = 'fixed';
    el.style.left = '-9999px';
    el.style.top = '0';
    document.body.appendChild(el);
    const cs = getComputedStyle(el);
    const chup = { display: cs.display, overflowX: cs.overflowX, height: cs.height };
    el.remove();
    return chup;
  };
  const f = thu('flex').display;
  const o = thu('overflow-hidden').overflowX;
  const h = thu('h-app-shell').height;
  const thieu: string[] = [];
  if (!token) thieu.push('--color-canvas rỗng');
  if (f !== 'flex') thieu.push(`.flex ⇒ ${f}`);
  if (o !== 'hidden') thieu.push(`.overflow-hidden ⇒ ${o}`);
  if (!/^\d+(\.\d+)?px$/.test(h) || parseFloat(h) < 1) thieu.push(`.h-app-shell ⇒ ${h}`);
  if (thieu.length > 0) {
    throw new Error(
      'BÀN ĐO KHÔNG CÓ CSS — mọi số dính bố cục là số của một app khác. Kiểm dòng nhập ' +
        'src/index.css ở đầu ban-xuat.tsx. Hỏng: ' + thieu.join(' · '),
    );
  }
  return `${token} ${f} ${o} ${h}`;
}

/* ================================================================================================
 * LÔ ẢNH GIẢ — CA XẤU NHẤT CỦA MŨI UI-02, GIỮ NGUYÊN THAM SỐ ĐỂ SỐ SO ĐƯỢC
 * ============================================================================================== */

/** 12 ảnh · tên gốc 96 ký tự (K7) · 44,8 MP: đúng ca xấu nhất mà 2.7 đã đo (612 → 606 px). */
const SO_ANH = 12;
const TEN_DAI = 'buoi-chup-cuoi-an-binh-2026-09-08-studio-sky-engine-ban-goc-khong-nen-0001-final.JPG';

const ANH: ExportPhoto[] = Array.from({ length: SO_ANH }, (_, i) => ({
  id: `p${i}`,
  path: `/Users/nguyenle/Pictures/lo-thu/${i === 0 ? TEN_DAI : `DSC_${1000 + i}.JPG`}`,
  name: i === 0 ? TEN_DAI : `DSC_${1000 + i}.JPG`,
  mp: 44.8,
}));

/* Ảnh đại diện 1×1 cho ba ô phạm vi — objectURL thật của dải phim không có ở đây, mà ô phạm vi
   chỉ cần MỘT url ảnh giải mã được để `object-cover` chạy đúng đường của nó. */
const CHAM =
  'data:image/gif;base64,R0lGODlhAQABAIAAAP///wAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw==';

/** Một doc design có layer NHÌN THẤY ĐƯỢC — cửa duy nhất mở hàng «Kèm design». */
const DOC_CO_LOP = {
  layers: [{ id: 'l1', visible: true, kind: 'text', anchor: 'cc', dx: 0, dy: 0 }],
} as unknown as DesignDoc;

/* ================================================================================================
 * DỰNG MỘT CẢNH
 * ============================================================================================== */

type Lang = 'vi' | 'en';

interface Canh {
  ten: string;
  lang: Lang;
  co: string[];
  tyLe: number[];
  khuon: string | null;
  batDau: Partial<ExportSettings>;
  design: boolean;
  /**
   * DẤU VÂN TAY CẢNH NÀY PHẢI CÓ, kể từng cái — `mocCanh()` phải chứa đủ mới được đo.
   *
   * This guards against this bench's own trap: measuring RIGHT after opening measures the default screen
   * (the `/health` flags have not arrived after two awaits), and the default screen always «fits» because
   * it lacks exactly the rows that make the dialog taller. Wait on MARKERS, never on the clock.
   */
  dau: string[];
  /** Mở mọi `<details>` («Nâng cao») trước khi đo — ca xấu nhất, không phải ca mặc định. */
  moNangCao?: boolean;
  /** Bấm nút Xuất rồi chờ màn job hiện ra. */
  chayJob?: { khung: object[]; treo: boolean; cuoi: object };
}

let goDon: (() => void) | null = null;

async function moCanh(canh: Canh): Promise<void> {
  const React = await import('react');
  const { createRoot } = await import('react-dom/client');
  const { ExportDialog, DEFAULT_EXPORT_SETTINGS } = await import('../../../src/components/ExportDialog');
  const { setLang } = await import('../../../src/lib/i18n');
  const { useDesignStore } = await import('../../../src/store/useDesignStore');

  goDon?.();
  CO = canh.co;
  TYLE = canh.tyLe;
  JOB = canh.chayJob ? { id: `n57-${canh.ten}`, ...canh.chayJob } : null;
  setLang(canh.lang);
  useDesignStore.setState({
    docs: canh.design ? Object.fromEntries(ANH.map((a) => [a.id, DOC_CO_LOP])) : {},
  });

  const goc = document.createElement('div');
  document.body.appendChild(goc);
  const root = createRoot(goc);
  goDon = () => {
    root.unmount();
    goc.remove();
    goDon = null;
  };

  /* Thiết lập ĐI QUA STATE THẬT: hộp đọc `settings` rồi báo ngược qua `onSettingsChange`, nên
     một cú `patchSettings` bên trong (hiệu ứng tự rơi khỏi TIFF khi vắng cờ) vẫn ăn — đó chính
     là hành vi phải đo, không phải một prop đóng băng. */
  function Vo(): React.ReactElement {
    const [st, setSt] = React.useState<ExportSettings>({ ...DEFAULT_EXPORT_SETTINGS, ...canh.batDau });
    const goiY = React.useMemo(() => ({ khuonXuatId: canh.khuon }), []);
    return React.createElement(ExportDialog, {
      open: true,
      onClose: () => {},
      photos: ANH,
      outputDir: '/Users/nguyenle/Pictures/Giao khach/Cuoi An-Binh 2026-09-08',
      onOutputDirChange: () => {},
      scope: 'selected' as const,
      onScopeChange: () => {},
      scopeCounts: { current: 1, selected: SO_ANH, edited: 300 },
      scopeThumbs: { current: [CHAM], selected: [CHAM], edited: [CHAM] },
      keptOnly: true,
      onKeptOnlyChange: () => {},
      keptCount: SO_ANH,
      keptTotal: 300,
      settings: st,
      onSettingsChange: setSt,
      goiYBuoi: goiY,
    });
  }
  root.render(React.createElement(Vo));

  /* Chờ FONT rồi mới đo: Inter dùng `font-display: block`, đo trước khi file về là đo một bố
     cục chưa có mặt chữ và mọi bề rộng nhãn sẽ đổi ngay sau đó. */
  try {
    await document.fonts.ready;
  } catch {
    /* không có Font Loading API — mất một điều kiện chờ, không mất phép đo */
  }
  await cho(() => document.body.querySelector('[role="dialog"]') !== null, 5_000, 'hộp mọc ra');
  /* `/health` + `/upscale` là hai lượt await; chờ tới khi CẢNH mọc đủ DẤU chứ không ngủ một
     con số — xem chú thích của `Canh.dau`. «Nâng cao» phải mở TRƯỚC khi soi dấu vì chính nó
     là một dấu, mà `<details>` chỉ tồn tại ở nhánh không-khuôn. */
  const duDau = (): boolean => {
    if (canh.moNangCao) for (const d of hopThat().querySelectorAll('details')) d.open = true;
    const moc = mocCanh();
    return canh.dau.every((x) => moc.split('+').includes(x));
  };
  await cho(duDau, 5_000, `cảnh «${canh.ten}» mọc đủ dấu [${canh.dau.join(' ')}]`);
  if (canh.chayJob) {
    const hop = hopThat();
    const chan = hop.lastElementChild as HTMLElement;
    const nut = [...chan.querySelectorAll('button')].pop();
    if (!nut) throw new Error('không thấy nút Xuất ở chân hộp');
    nut.click();
    await cho(() => hopThat().querySelector('.grid') === null, 5_000, 'màn job thay chỗ màn cài đặt');
  }
  /* Một nhịp bố cục nữa cho `@container` + ảnh 1×1 đã giải mã. */
  await nghi(80);
}

/* ================================================================================================
 * KHUNG SSE CỦA HAI MÀN JOB
 * ============================================================================================== */

const KHUNG_DANG_CHAY: object[] = [
  { type: 'start', jobId: 'x', t: 0, total: SO_ANH },
  { type: 'progress', jobId: 'x', t: 1, index: 0, path: ANH[0]!.path, phase: 'done', done: 1, total: SO_ANH,
    output: { source: ANH[0]!.path, output: '/out/a.jpg', width: 2560, height: 1707, bytes: 2_100_000, ms: 900 } },
  { type: 'progress', jobId: 'x', t: 2, index: 1, path: ANH[1]!.path, phase: 'tick', frac: 0.4, stage: 'retouch' },
];

const KHUNG_LOI: object[] = [
  { type: 'start', jobId: 'x', t: 0, total: SO_ANH },
  { type: 'progress', jobId: 'x', t: 1, index: 0, path: ANH[0]!.path, phase: 'done', done: 1, total: SO_ANH,
    output: { source: ANH[0]!.path, output: '/out/a.jpg', width: 2560, height: 1707, bytes: 2_100_000, ms: 900 } },
  { type: 'progress', jobId: 'x', t: 2, index: 1, path: ANH[1]!.path, phase: 'skipped',
    skipped: { name: 'DSC_1001.JPG', error: 'cv2.imread trả None — file hỏng hoặc không đọc được' } },
  { type: 'progress', jobId: 'x', t: 3, index: 2, path: ANH[2]!.path, phase: 'skipped',
    skipped: { name: 'DSC_1002.JPG', error: 'RuntimeError: mediapipe không dò được mặt nào' } },
  { type: 'done', jobId: 'x', t: 4, state: 'failed',
    error: 'RuntimeError: Không ghi được: /Users/nguyenle/Pictures/Giao khach/Cuoi An-Binh 2026-09-08 — hết dung lượng đĩa' },
];

/* ================================================================================================
 * BẢNG
 * ============================================================================================== */

const CO_DU = ['kenhXuat', 'tiff16', 'upscale', 'outName', 'jpegChroma', 'exifOut', 'collage', 'canvas',
  'lamNetXuat'];
const KHUON_5_KENH = 'mac-dinh:giao-khach';

function canhCaiDat(ten: string, lang: Lang, mo: Partial<Canh>): Canh {
  return {
    ten, lang, co: CO_DU, tyLe: [2, 4], khuon: null, batDau: {}, design: true,
    dau: ['tiff', 'phongto', 'design', 'nangcao'], ...mo,
  };
}

/** Ca dùng KHUÔN: khuôn nhiều kênh nuốt cả cụm «Định dạng & khổ», nên TIFF/phóng to/Nâng cao
 *  KHÔNG được có mặt — chúng nằm trong nhánh `else` của `dungKhuon`. */
const DAU_KHUON = ['kenh5', 'design'];

const DANH_SACH: Canh[] = [
  /* ── «CẢ NĂM CÙNG LÚC» KHÔNG TỒN TẠI, và đó là phát hiện đầu tiên của lượt này: khuôn nhiều
     kênh và TIFF/phóng to là HAI NHÁNH của cùng một `if (dungKhuon)`. Nên ca xấu nhất phải đo
     là hai nhánh ấy, mỗi nhánh ở cả hai bản dịch (bản Anh dài chữ hơn ở đa số nhãn). */
  canhCaiDat('khuon5kenh', 'vi', { khuon: KHUON_5_KENH, dau: DAU_KHUON }),
  canhCaiDat('khuon5kenh', 'en', { khuon: KHUON_5_KENH, dau: DAU_KHUON }),
  /* HM-RT-03: cùng nhánh một-kênh còn có hàng «Làm nét đầu ra» + dòng trạng thái dài nhất
     của nó («bỏ qua khi phóng to AI») — nên ca xấu nhất của nhánh này mang luôn mức In. */
  canhCaiDat('tiff+x4+nangcao', 'vi', { batDau: { format: 'tiff', upscale: 4, lamNetXuat: 'in' },
    moNangCao: true, dau: ['tiff', 'phongto', 'lamnet', 'design', 'nangcao'] }),
  canhCaiDat('tiff+x4+nangcao', 'en', { batDau: { format: 'tiff', upscale: 4, lamNetXuat: 'in' },
    moNangCao: true, dau: ['tiff', 'phongto', 'lamnet', 'design', 'nangcao'] }),
  /* ── CẢNH 5a/5b: hai màn job. Vỏ đổi sang khổ `md` (512) nên chúng là một bố cục khác hẳn. */
  canhCaiDat('dang-xuat', 'vi', { khuon: KHUON_5_KENH, dau: DAU_KHUON,
    chayJob: { khung: KHUNG_DANG_CHAY, treo: true,
      cuoi: { id: 'x', state: 'running', done: 1, total: SO_ANH, error: null, outputs: [] } } }),
  canhCaiDat('man-loi', 'vi', {
    chayJob: { khung: KHUNG_LOI, treo: false,
      cuoi: { id: 'x', state: 'failed', done: 1, total: SO_ANH,
        error: 'RuntimeError: Không ghi được — hết dung lượng đĩa', outputs: [] } } }),
];

/** Hàng «dc-css» + nhịp rAF — gọi ĐẦU TIÊN, trước khi có một con số bố cục nào ra đời. */
async function dcCss(): Promise<object> {
  const css = tuKiemCSS();
  /* Is rAF alive — the Chrome form of §C-39 of `docs/BAY-NATIVE.md`: old headless or an uncomposited
     window stalls it. This instrument does NOT rely on rAF (layout is synchronous), so the number is for
     READING, not gating — but a 0 here next to a «perfect» table makes the whole table suspect. */
  let nhip = 0;
  const dem = (): void => { nhip += 1; requestAnimationFrame(dem); };
  requestAnimationFrame(dem);
  await nghi(200);
  return { ca: 'dc-css', lang: '', moc: css, ghiChu: `rAF ${nhip} nhịp/200ms · ${innerWidth}×${innerHeight}` };
}

/** Mở cảnh thứ `i` của bảng rồi đo nó. Tách ra để người lái chụp ảnh màn giữa hai cảnh. */
async function canhSo(i: number): Promise<object> {
  const canh = DANH_SACH[i];
  if (!canh) throw new Error(`không có cảnh số ${i}`);
  await moCanh(canh);
  return { ca: canh.ten, lang: canh.lang, moc: mocCanh(), ...doHop() };
}

async function doiChung(): Promise<object[]> {
  const bang: object[] = [];
  /* ── ĐỐI CHỨNG DƯƠNG 2 & 3: châm thẳng vào một cảnh cài đặt thật ───────────────────────── */
  {
    /* Dựng lại một cảnh cài đặt (cảnh cuối là màn job, không có hai cột để châm). */
    await moCanh(canhCaiDat('dc', 'vi', { batDau: { format: 'tiff', upscale: 4 }, moNangCao: true }));
    const truoc = doHop();
    const hop = hopThat();
    const than = thanCuonEl(hop)!;

    const moi = document.createElement('p');
    moi.className = 'truncate';
    moi.style.width = '24px';
    moi.textContent = 'MOT CAU RAT DAI DE CHUNG MINH MAY DEM NHAN BI CAT CO SUA';
    than.appendChild(moi);
    const sauCat = doHop();
    moi.remove();
    bang.push({
      ca: 'dc-cat', lang: '', moc: 'nhét 1 nhãn chắc chắn bị cắt',
      catNgang: sauCat.catNgang, catCam: 0,
      ghiChu: `${truoc.catNgang} → ${sauCat.catNgang} (phải TĂNG)`,
    });
    if (sauCat.catNgang <= truoc.catNgang) {
      throw new Error('ĐỐI CHỨNG DƯƠNG HỎNG: máy đếm nhãn-bị-cắt không thấy một nhãn chắc chắn bị cắt — vứt cả lượt');
    }

    hop.style.maxHeight = '200px';
    await nghi(30);
    const sauCuon = doHop();
    hop.style.maxHeight = '';
    await nghi(30);
    bang.push({
      ca: 'dc-cuon', lang: '', moc: 'ép hộp còn 200px',
      thanCuon: sauCuon.thanCuon, ghiChu: `${truoc.thanCuon} → ${sauCuon.thanCuon} px bị giấu (phải > 0)`,
    });
    if (sauCuon.thanCuon <= 0) {
      throw new Error('ĐỐI CHỨNG DƯƠNG HỎNG: máy đo cuộn không thấy một hộp bị ép còn 200px — vứt cả lượt');
    }
  }

  /* ── ĐỐI CHỨNG CỦA CẢNH: không cờ nào ⇒ cả ba cửa phải ĐÓNG ─────────────────────────────── */
  {
    await moCanh({
      ten: 'dc-tat-co', lang: 'vi', co: [], tyLe: [], khuon: KHUON_5_KENH,
      batDau: { format: 'tiff', upscale: 4 }, design: false, dau: [],
    });
    const so = doHop();
    const moc = mocCanh();
    bang.push({ ca: 'dc-tat-co', lang: 'vi', moc, ...so, ghiChu: 'phải VẮNG tiff/kenh/phongto/lamnet/design' });
    if (/tiff|kenh|phongto|lamnet|design/.test(moc)) {
      throw new Error(`ĐỐI CHỨNG CẢNH HỎNG: bỏ hết cờ /health mà cảnh vẫn mọc «${moc}» — engine giả không được đọc`);
    }
  }

  goDon?.();
  return bang;
}

/** Cả bảng trong một lời gọi — đường dùng từ console trình duyệt. */
async function chay(): Promise<object[]> {
  const bang: object[] = [await dcCss()];
  for (let i = 0; i < DANH_SACH.length; i += 1) bang.push(await canhSo(i));
  bang.push(...(await doiChung()));
  return bang;
}

const XB = {
  chay, dcCss, canhSo, doiChung, soi, soCanh: DANH_SACH.length,
  moCanh, doHop, mocCanh, canhCaiDat, KHUON_5_KENH, CO_DU,
};
(globalThis as unknown as { XB: typeof XB }).XB = XB;
export default XB;
