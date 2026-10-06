/**
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * GATE `check:design:cove:that` — CỌ TAB THIẾT KẾ, ĐO TRÊN ĐƯỜNG CON TRỎ THẬT (mũi R3-CỌ, 05/09)
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 *
 * VÌ SAO CÓ THÊM MỘT GATE NỮA CHO CỌ, TRONG KHI ĐÃ CÓ `check:retouch:cove` (CV-01…CV-10).
 * Đại ca báo «bấm Brush không kích hoạt; bấm xong không vẽ được lên canvas» ở bản 2.4, trong khi
 * 2.3 vẽ được. Gate cũ XANH suốt cả hai bản. Nó không sai — nó đo SAI CHỖ:
 *
 *   · `check:retouch:cove` chạy trong **jsdom**, nơi `HTMLCanvasElement.prototype.getContext`
 *     trả `null`. `design/napFabric.ts` hỏi `coCanvas2D()` TRƯỚC khi `import('fabric')`, nên
 *     dưới jsdom `useFabric()` mãi mãi là `null`, `DesignOverlay` trả `null`, `CanvasSky` KHÔNG
 *     BAO GIỜ MOUNT. Gate cũ gắn thẳng `<PaintSurface>` vào một cây rút gọn của riêng nó — tức
 *     nó đo mặt vẽ TRONG PHÒNG THÍ NGHIỆM, không đo mặt vẽ ĐANG NẰM Ở ĐÂU trong app thật.
 *   · Mà hồi quy 2.4 nằm đúng ở chỗ ấy: mặt vẽ vẫn dựng, vẫn nhận đúng props, chỉ là nó nằm
 *     DƯỚI canvas Fabric nên con trỏ không bao giờ tới. Không có `elementFromPoint`, không có
 *     hit-test thật, thì không có phép thử nào của jsdom nhìn thấy được lớp bệnh này.
 *
 * NÊN GATE NÀY HỎI ĐÚNG BA CÂU JSDOM KHÔNG HỎI ĐƯỢC, TRONG CHROME THẬT:
 *   1. Bấm nút Brush THẬT (cùng `aria-label` người dùng bấm) có vào chế độ vẽ THẤY ĐƯỢC không —
 *      cọ bật, có layer vẽ được chọn, mặt vẽ có mặt, con trỏ đổi thành vòng cọ (`cursor: none`).
 *   2. `document.elementFromPoint` giữa khung có trả về ĐÚNG mặt vẽ không — tức cú bấm của
 *      người dùng có TỚI được mặt vẽ không. **Đây là phép đỏ trên mã 2.4 chưa sửa.**
 *   3. Bắn pointerdown/move/up THẬT vào phần tử mà hit-test trả về (KHÔNG phải vào `<svg>` tìm
 *      bằng querySelector — bắn thẳng vào mặt vẽ là tự trả lời hộ câu 2) rồi hỏi store: đúng
 *      MỘT nét, đúng MỘT bước hoàn tác, toạ độ đúng chỗ con trỏ đi qua, và ảnh KHÔNG bị pan,
 *      layer dưới nét KHÔNG bị kéo, selection KHÔNG đổi.
 *
 * RED CONTROL (same command, same 1440×900 window):
 *   · Fabric's upper canvas on top        → `elementFromPoint` = `canvas.upper-canvas` ⇒ 0 strokes · 0 undo steps ⇒ RED.
 *   · the DOM paint surface on top         → `elementFromPoint` = the paint `<svg>` ⇒ 1 stroke · 1 undo step ⇒ GREEN.
 *   · `zIndex: Z_LOP_DOM` (CanvasSky.tsx)  → same as the line above ⇒ GREEN.
 *
 * VÌ SAO KHÔNG DỰNG MỘT NGƯỜI LÁI CHROME THỨ HAI. `scripts/retouch/chrome/chay-ban-can.mjs` đã
 * có trọn phần khó (vite riêng cổng, hồ sơ Chrome tạm, CDP, dọn theo §O, `DO_CHROME_BIEU` để
 * chạy một biểu thức của riêng mình trên bàn đã dựng, và ĐỎ khi hàng nào mang khoá `loi`). Chép
 * lại 200 dòng CDP là dựng một bản sẽ lệch. File này chỉ là PHẦN CÂU HỎI; `chay-cove-that.mjs`
 * là mười dòng nối nó vào người lái sẵn có.
 *
 * ══ VÌ SAO FILE NÀY NẰM TRONG `src/` CHỨ KHÔNG TRONG `scripts/` ═══════════════════════════════
 * Vì cùng những câu hỏi này phải hỏi được ở HAI nơi, và hai nơi ấy phải hỏi CÙNG MỘT BỘ CÂU:
 *   · Chrome (gate `check:design:cove:that`) — nhanh, chạy mọi lượt sửa;
 *   · WKWebView TRONG BẢN CÀI (gate `check:design:cove:app`, qua `src/tukiem/doCove.tsx` +
 *     `SKY_SELFTEST_TRANG=/index.html?kichban=cove`) — chậm, chạy trước khi phát hành, và là nơi
 *     DUY NHẤT có đủ CSP của Tauri + asset protocol + bản build release. Bẫy §L đã ghi rằng ba
 *     thứ ấy đủ để lật ngược một kết luận, và lệnh vòng 3 nói thẳng: khởi động lại dev server
 *     không phải bằng chứng cho bản cài.
 * Chép bộ câu hỏi sang hai file là mua một bản sẽ lệch — đúng thứ `check:bancan` sinh ra để chặn.
 * Bản cài KHÔNG phình vì nó: `main.tsx` chỉ `import()` ĐỘNG khi có `?kichban=cove`, nên module
 * này là một chunk riêng mà bản thường không tải một byte nào — cùng đường `doBed` đã đi 04/09.
 *
 * CHẠY:  npm run check:design:cove:that     (Chrome, ~2 phút)
 *        npm run check:design:cove:app      (bản .app đã dựng, cần SKY_APP_PATH)
 */
import { COLLAGE_LAYOUTS } from '../lib/layoutCatalog';
import { makeCollageDoc } from '../lib/collage';
import { makeShape } from '../lib/design';
import { soBuocDesign } from '../lib/designLichSu';
import { setLang } from '../lib/i18n';
import { useDesignStore } from '../store/useDesignStore';
import { useStore } from '../store/useStore';

/** Một hàng kết quả. `loi` có mặt = cả lượt chạy ĐỎ (luật của `chay-ban-can.mjs`). */
export interface Hang {
  phep: string;
  [k: string]: unknown;
}


/* ── Nhãn của phần tử người dùng thật sự bấm/kéo ────────────────────────────────────────────
   CHÉP TỪ MÃ SẢN PHẨM, và đó là một rủi ro có tên: nhãn đổi mà quên đổi ở đây thì gate đỏ vì
   không tìm thấy nút — đỏ ồn còn hơn xanh giả, và câu «không thấy nút» chỉ thẳng vào chỗ lệch.
   Cùng hạng với ba hằng số chép của `check:tukiem`. Đặt ngôn ngữ EN cho đúng bản gốc của khoá. */
const NHAN_NUT_VE = 'Add a paint layer and start drawing';
const NHAN_MAT_VE = 'Drag to paint on the selected layer';

/* Hai cái chờ, tự chứa — KHÔNG mượn `window.BC` của bàn cân: file này còn phải chạy trong
   WKWebView của bản CÀI, nơi không có bàn cân nào. `sauKhiVe` là rAF (sắp vẽ) + `setTimeout 0`
   (đã vẽ), đúng nhịp một cú di chuột thật rơi vào. */
const nghi = (ms = 0): Promise<void> => new Promise((r) => setTimeout(r, ms));
const sauKhiVe = (): Promise<void> =>
  new Promise((r) => requestAnimationFrame(() => setTimeout(() => r(), 0)));

/** Đợi tới khi `hoi()` trả về thứ khác `null`, tối đa `han` ms. */
async function cho<T>(hoi: () => T | null, han = 4000): Promise<T | null> {
  const het = Date.now() + han;
  for (;;) {
    const v = hoi();
    if (v !== null) return v;
    if (Date.now() > het) return null;
    await nghi(60);
  }
}

/**
 * Mặt vẽ ĐANG NHÌN THẤY. Lấy cái có DIỆN TÍCH LỚN NHẤT chứ không phải cái ĐẦU TIÊN: khung xem
 * có thể dựng hơn một lớp phủ (so trước/sau, dải phim), và `querySelector` vớ phải một cái nằm
 * trong nhánh ẩn thì mọi phép đo sau đó đo một hộp 0×0 — bài học của lượt chạy đầu trong bản cài.
 */
function matVe(): SVGSVGElement | null {
  const ds = [...document.querySelectorAll<SVGSVGElement>(`svg[aria-label="${NHAN_MAT_VE}"]`)];
  if (!ds.length) return null;
  /* Đo qua CHA: WKWebView trả 0×0 cho chính `<svg>` (xem khối dài trong `veMotNet`), nên so diện
     tích bằng hộp của svg là so hai số 0 với nhau. */
  const dt = (e: SVGSVGElement): number => {
    const h = (e.parentElement ?? e).getBoundingClientRect();
    return h.width * h.height;
  };
  return ds.reduce((a, b) => (dt(b) > dt(a) ? b : a));
}

/** Chuỗi tổ tiên kèm hộp + display — câu trả lời cho «cái gì đang bằng 0, và từ tầng nào». */
function chuoiToTien(el: Element | null, muc = 6): string {
  const ra: string[] = [];
  let cur: Element | null = el;
  for (let i = 0; cur && i < muc; i += 1) {
    const h = cur.getBoundingClientRect();
    const cs = getComputedStyle(cur);
    const cls = (cur.getAttribute('class') ?? '').trim().split(/\s+/).slice(0, 3).join('.');
    ra.push(`${cur.tagName.toLowerCase()}${cls ? '.' + cls : ''}[${Math.round(h.width)}×${Math.round(h.height)} ${cs.display}/${cs.visibility}]`);
    cur = cur.parentElement;
  }
  return ra.join(' ← ');
}

/** Một sự kiện con trỏ THẬT ở toạ độ client — cùng hình dạng chuột người dùng bắn ra. */
function pe(loai: string, x: number, y: number, nut: number): PointerEvent {
  return new PointerEvent(loai, {
    bubbles: true,
    cancelable: true,
    composed: true,
    pointerId: 1,
    pointerType: 'mouse',
    isPrimary: true,
    clientX: x,
    clientY: y,
    buttons: nut,
    button: 0,
  });
}

function moTa(el: Element | null): string {
  if (!el) return '(không có gì)';
  const cls = el.getAttribute('class') ?? '';
  return `${el.tagName.toLowerCase()}${cls ? '.' + cls.trim().split(/\s+/).join('.') : ''}`;
}

/** Bật cọ bằng ĐÚNG cú bấm của người dùng: nút «thêm layer vẽ» trong bảng Thiết kế. */
async function bamNutVe(): Promise<HTMLElement | null> {
  const nut = await cho(() => document.querySelector<HTMLElement>(`[aria-label="${NHAN_NUT_VE}"]`));
  if (!nut) return null;
  nut.click();
  await nghi(400);
  await sauKhiVe();
  return nut;
}

interface KetQuaNet {
  /** Phần tử mà HIT-TEST trả về ở giữa khung — thứ thật sự nhận cú bấm. */
  oTren: string;
  toiMatVe: boolean;
  soNet: number;
  /** SỐ BƯỚC hoàn tác mà CHÍNH nét này đẻ ra — hiệu trước/sau, không phải chiều dài ngăn xếp. */
  buocUndo: number;
  /** Sai số toạ độ lớn nhất, tính theo % cạnh khung (0,01 = 1 % cạnh). */
  lechToaDo: number;
  /** Tách đầu/cuối: lệch ở ĐẦU là sai GỐC toạ độ, lệch ở CUỐI là sai THANG hoặc bị kẹp biên. */
  lechDau: number;
  lechCuoi: number;
  /**
   * Hộp mà CHÍNH `<svg>` mặt vẽ tự khai có TRÙNG hộp khung không. `useNetVe` đọc đúng con số
   * này để đặt gốc toạ độ và tính thang, nên nó lệch là nét rơi sai chỗ — và WKWebView đã trả
   * 0×0 ở đây thật (05/09). Đo riêng vì nó hỏng ĐƯỢC mà không kéo theo hàng nào khác đỏ.
   */
  hopSvgDung: boolean;
  /** Hình học đã chụp — để một hàng đỏ tự nói ra vì sao nó đỏ. */
  hinhHoc: string;
  panDoi: boolean;
  layerDuoiBiKeo: boolean;
  chonDoi: boolean;
}

/**
 * VẼ MỘT NÉT THẬT rồi soi hậu quả.
 *
 * Bắn vào `document.elementFromPoint(...)` chứ KHÔNG vào `<svg>` tìm sẵn: bắn thẳng vào mặt vẽ
 * là bỏ qua đúng cái tầng đang hỏng (hit-test), tức tự cho mình điểm. Bước 24 px để phép lọc
 * thưa của `useNetVe` (`step ≈ max(1,5 px, r×cạnh×0,12)`) không nuốt mẫu nào — nhờ vậy điểm
 * ĐẦU và điểm CUỐI đã lưu so thẳng được với chỗ con trỏ thật sự đi qua.
 *
 * `layerId` là LỚP VẼ CỦA CHÍNH LƯỢT NÀY, không phải «lớp vẽ đầu tiên tìm thấy». Bản đầu của
 * phép thử dùng `find(kind === 'paint')` và ba lượt sau đó đọc trúng nét của lượt TRƯỚC — bảng
 * đo khi ấy báo «nét lệch 2,24 % ở ui 0,80» trong khi app không hề lệch. Một phép đo đọc nhầm
 * đối tượng thì nó đang chấm điểm một cái khác; ghi lại đây vì cái bẫy này rẻ tiền và dễ tái diễn.
 */
async function veMotNet(photoId: string, layerId: string): Promise<KetQuaNet | { loi: string }> {
  const svg = matVe();
  if (!svg) return { loi: 'không dựng được mặt vẽ (svg[aria-label]) sau khi bật cọ' };
  /**
   * HỘP KHUNG LẤY TỪ PHẦN TỬ CHA, KHÔNG TỪ CHÍNH `<svg>` — sửa 05/09 sau lượt đo đầu trong bản
   * cài.
   *
   * WKWebView trả `getBoundingClientRect()` = 0×0 cho CHÍNH cái `<svg>` mặt vẽ, trong khi mọi tổ
   * tiên của nó đo được đàng hoàng (`div.pointer-events-none.absolute` = 494×659, canvas Fabric
   * anh em = 570×735). Chrome thì trả đúng hộp. Đó là chuyện của engine, không phải của app —
   * và một PHÉP ĐO không được phép phụ thuộc vào chỗ hai engine bất đồng: cha của mặt vẽ ĐÚNG
   * BẰNG khung vẽ (`left: LE, top: LE, width: drawW, height: drawH` trong `CanvasSky`), nên nó
   * là mốc quy chiếu đúng bằng định nghĩa và giống nhau ở cả hai engine.
   *
   * KHÔNG «chữa» chỗ này bằng cách sửa `MatVe.tsx`: cái mà app THẬT SỰ dùng để đổi toạ độ là
   * `useNetVe` (`e.currentTarget.getBoundingClientRect()`), và nếu con số ấy sai trong WKWebView
   * thì nét sẽ rơi sai chỗ — đúng thứ hàng `lech` bên dưới đo, trên STORE, sau khi kéo thật. Tức
   * phép thử vẫn hỏi được câu ấy, chỉ là hỏi bằng KẾT QUẢ chứ không bằng một phép đo trung gian
   * của riêng nó.
   */
  const cha = svg.parentElement;
  let hop = cha ? cha.getBoundingClientRect() : svg.getBoundingClientRect();
  for (let i = 0; i < 30 && (hop.width < 40 || hop.height < 40); i += 1) {
    await nghi(100);
    hop = cha ? cha.getBoundingClientRect() : svg.getBoundingClientRect();
  }
  if (hop.width < 40 || hop.height < 40) {
    const k = useDesignStore.getState().frame;
    return {
      loi:
        `khung vẽ không có bố cục: hộp cha ${Math.round(hop.width)}×${Math.round(hop.height)} · `
        + `khung store ${k ? `${Math.round(k.w)}×${Math.round(k.h)}` : 'null'} · `
        + `khung nhìn ${document.documentElement.clientWidth}×${document.documentElement.clientHeight} · `
        + `cây: ${chuoiToTien(svg)}`,
    };
  }

  /* Điểm ĐẦU lệch khỏi tâm để nét không trùng đường chéo — một nét lệch tâm bắt được cả lỗi
     «đúng hướng nhưng sai gốc». */
  const x0 = hop.left + hop.width * 0.3;
  const y0 = hop.top + hop.height * 0.35;
  const BUOC = 8;
  const DX = 24;
  const DY = 12;

  const tren = document.elementFromPoint(x0, y0);
  const dich = tren ?? svg;
  /* Hộp mà CHÍNH `<svg>` tự khai — ĐÂY là con số `useNetVe` dùng làm gốc toạ độ và làm thang,
     nên nó phải được in ra chứ không được tin: WKWebView từng trả 0×0 ở đúng ô này (05/09). */
  const hopSvg = svg.getBoundingClientRect();

  const s0 = useStore.getState();
  const d0 = useDesignStore.getState();
  const pan0 = JSON.stringify({ zoom: s0.zoom, pan: s0.pan });
  const chon0 = d0.selectedId;
  const hinh0 = JSON.stringify((d0.docs[photoId]?.layers ?? []).filter((l) => l.kind === 'shape'));
  /* NGĂN XẾP TRƯỚC KHI VẼ — «một nét một bước» là một HIỆU, không phải một chiều dài: ảnh này
     có thể đã mang nét của lượt đo trước. */
  const undo0 = soBuocDesign(useStore.getState().history, photoId);

  dich.dispatchEvent(pe('pointerdown', x0, y0, 1));
  for (let i = 1; i <= BUOC; i += 1) {
    const ev = pe('pointermove', x0 + i * DX, y0 + i * DY, 1);
    window.dispatchEvent(ev);
    await sauKhiVe();
  }
  window.dispatchEvent(pe('pointerup', x0 + BUOC * DX, y0 + BUOC * DY, 0));
  await nghi(250);

  const s1 = useStore.getState();
  const d1 = useDesignStore.getState();
  const lop = (d1.docs[photoId]?.layers ?? []).find((l) => l.id === layerId);
  const nets = lop && lop.kind === 'paint' ? lop.strokes : [];
  const cuoi = nets[nets.length - 1];

  /* TOẠ ĐỘ: `pts` là cặp đã chuẩn hoá theo khung, nên chỗ đúng của một điểm client (x, y) là
     ((x − hộp.trái) / hộp.rộng, (y − hộp.trên) / hộp.cao) — CÙNG một hộp cho cả hai vế, nên
     phép so này đúng ở mọi cỡ giao diện mà không phải biết `--ui-zoom` bằng bao nhiêu. */
  let lechDau = 1;
  let lechCuoi = 1;
  if (cuoi && cuoi.pts.length >= 4) {
    const mongDau = [(x0 - hop.left) / hop.width, (y0 - hop.top) / hop.height];
    const mongCuoi = [(x0 + BUOC * DX - hop.left) / hop.width, (y0 + BUOC * DY - hop.top) / hop.height];
    const that = cuoi.pts;
    lechDau = Math.max(Math.abs(that[0] - mongDau[0]), Math.abs(that[1] - mongDau[1]));
    lechCuoi = Math.max(Math.abs(that[that.length - 2] - mongCuoi[0]), Math.abs(that[that.length - 1] - mongCuoi[1]));
  }
  const lech = Math.max(lechDau, lechCuoi);
  const lam4 = (n: number): number => Math.round(n * 1e4) / 1e4;

  return {
    oTren: moTa(tren),
    toiMatVe: !!tren && (tren === svg || svg.contains(tren)),
    soNet: nets.length,
    buocUndo: soBuocDesign(useStore.getState().history, photoId) - undo0,
    lechToaDo: lam4(lech),
    lechDau: lam4(lechDau),
    lechCuoi: lam4(lechCuoi),
    hopSvgDung: Math.abs(hopSvg.width - hop.width) <= 2 && Math.abs(hopSvg.height - hop.height) <= 2,
    hinhHoc:
      `hộp cha ${Math.round(hop.width)}×${Math.round(hop.height)} @${Math.round(hop.left)},${Math.round(hop.top)} · `
      + `hộp svg ${Math.round(hopSvg.width)}×${Math.round(hopSvg.height)} · svg.clientW ${svg.clientWidth} · `
      + `attr ${svg.getAttribute('width')} · net ${cuoi ? cuoi.pts.length / 2 : 0} điểm`
      ,
    panDoi: JSON.stringify({ zoom: s1.zoom, pan: s1.pan }) !== pan0,
    layerDuoiBiKeo: JSON.stringify((d1.docs[photoId]?.layers ?? []).filter((l) => l.kind === 'shape')) !== hinh0,
    chonDoi: d1.selectedId !== chon0,
  };
}

/** Một lượt: mở tài liệu → bật cọ bằng nút thật → vẽ → chấm điểm. */
async function motLuot(ten: string, photoId: string, them: Record<string, unknown> = {}): Promise<Hang> {
  /* Layer HÌNH nằm dưới đường nét: nếu cú kéo lọt xuống Fabric thì nó sẽ DỜI cái này — đó là
     cách duy nhất phân biệt «nét không ra» với «nét không ra VÌ Fabric cướp cú kéo». */
  useDesignStore.getState().addLayer(photoId, makeShape('rectangle'));
  await nghi(200);
  const nut = await bamNutVe();
  if (!nut) return { phep: ten, loi: `không thấy nút «${NHAN_NUT_VE}» trong bảng Thiết kế`, ...them };
  const ds = useDesignStore.getState();
  const chon = ds.docs[photoId]?.layers.find((l) => l.id === ds.selectedId);
  if (!ds.brush.on || !chon || chon.kind !== 'paint') {
    return { phep: ten, loi: `bấm nút Brush không vào chế độ vẽ (on=${ds.brush.on}, layer=${chon?.kind ?? 'không có'})`, ...them };
  }
  const sv = matVe();
  const conTro = sv ? getComputedStyle(sv).cursor : '(không có mặt vẽ)';

  const kq = await veMotNet(photoId, chon.id);
  if ('loi' in kq) return { phep: ten, ...kq, ...them };

  const xau: string[] = [];
  if (!kq.toiMatVe) xau.push(`con trỏ KHÔNG tới mặt vẽ — hit-test trả về ${kq.oTren}`);
  if (kq.soNet !== 1) xau.push(`phải đúng 1 nét, đo được ${kq.soNet}`);
  if (kq.buocUndo !== 1) xau.push(`phải đúng 1 bước hoàn tác, đo được ${kq.buocUndo}`);
  if (!kq.hopSvgDung) xau.push(`hộp của <svg> mặt vẽ lệch hộp khung ⇒ useNetVe sẽ đổi toạ độ sai — ${kq.hinhHoc}`);
  if (kq.lechToaDo > 0.01) xau.push(`nét lệch đầu ${(kq.lechDau * 100).toFixed(2)} % · cuối ${(kq.lechCuoi * 100).toFixed(2)} % cạnh khung (trần 1 %) — ${kq.hinhHoc}`);
  if (kq.panDoi) xau.push('ảnh bị pan/zoom trong lúc vẽ');
  if (kq.layerDuoiBiKeo) xau.push('layer dưới nét bị kéo trong lúc vẽ');
  if (kq.chonDoi) xau.push('selection đổi trong lúc vẽ');
  if (conTro !== 'none') xau.push(`chế độ vẽ không thấy rõ: con trỏ trên mặt vẽ là «${conTro}», phải là «none» (vòng cọ tự vẽ)`);

  const hang: Hang = { phep: ten, oTren: kq.oTren, soNet: kq.soNet, undo: kq.buocUndo, lechDau: kq.lechDau, lechCuoi: kq.lechCuoi, hopSvg: kq.hopSvgDung, conTro, ...them };
  if (xau.length) hang.loi = xau.join(' · ');
  return hang;
}

/** Đặt cỡ giao diện bằng CHÍNH biến mà `index.css` đọc, rồi đợi bố cục lắng. */
async function datCoGiaoDien(z: number): Promise<void> {
  const root = document.documentElement.style;
  if (z === 1) root.removeProperty('--ui-zoom');
  else root.setProperty('--ui-zoom', z.toFixed(2));
  window.dispatchEvent(new Event('resize'));
  await nghi(500);
  await sauKhiVe();
}

/** Mở tab Thiết kế cho ảnh đang chọn và đợi khung công bố xong. */
async function moTabThietKe(): Promise<void> {
  useStore.getState().setWorkspace('retouch');
  useStore.getState().setSection('design');
  await nghi(700);
  await sauKhiVe();
}

export async function chay(): Promise<Hang[]> {
  const bang: Hang[] = [];
  const truocLang = document.documentElement.lang;
  setLang('en');
  await nghi(300);

  try {
    /* ── 1 · ẢNH ĐƠN, cỡ giao diện 1,00 ────────────────────────────────────────────────────── */
    const anhId = useStore.getState().photoIds[0];
    if (!anhId) return [{ phep: '0 boi-canh', loi: 'bàn cân không có ảnh nào' }];
    useStore.getState().selectPhoto(anhId);
    await moTabThietKe();
    bang.push(await motLuot('1 anh-don · ui 1,00', anhId, { ui: 1 }));

    /* ── 2 · CỠ GIAO DIỆN 0,80 và 1,25 ────────────────────────────────────────────────────────
       Lỗi cũ «cọ lệch theo --ui-zoom, vá bốn lần» sống đúng ở đây: `clientX` là px CLIENT còn
       số trong `<svg>` là px BỐ CỤC. Hai cỡ này là hai đầu Đại ca thật sự chạy. */
    for (const z of [0.8, 1.25]) {
      await datCoGiaoDien(z);
      useDesignStore.getState().setBrush({ on: false });
      await nghi(200);
      bang.push(await motLuot(`2 anh-don · ui ${z.toFixed(2).replace('.', ',')}`, anhId, { ui: z }));
    }
    await datCoGiaoDien(1);

    /* ── 3 · ẢNH PHÓNG TO HƠN KHUNG NHÌN ──────────────────────────────────────────────────────
       `zoom = 3` đưa tấm ảnh vượt hẳn khung xem: khi ấy mặt vẽ to hơn ô cuộn, và mọi phép trừ
       toạ độ phải vẫn nói cùng một thứ tiếng. */
    useDesignStore.getState().setBrush({ on: false });
    useStore.getState().setZoom(3);
    await nghi(600);
    bang.push(await motLuot('3 anh-phong-to (zoom 3×)', anhId, { ui: 1, zoom: 3 }));
    useStore.getState().setZoom(1);
    await nghi(300);

    /* ── 4 · BLANK CANVAS ─────────────────────────────────────────────────────────────────── */
    const canvasId = useStore.getState().startBlankCanvas({ w: 1200, h: 1600, background: { type: 'color', color: '#ffffff' } });
    await nghi(900);
    await moTabThietKe();
    bang.push(await motLuot('4 blank-canvas', canvasId, { ui: 1 }));

    /* ── 5 · COLLAGE ──────────────────────────────────────────────────────────────────────────
       `startCollage` mở tab CẮT (bảng bố cục sống ở đó), nên phải sang tab Thiết kế bằng tay —
       đúng thao tác người dùng làm khi muốn vẽ lên một collage. */
    const collageId = useStore.getState().startCollage(makeCollageDoc(COLLAGE_LAYOUTS[0], { w: 1600, h: 1200 }, []));
    await nghi(900);
    await moTabThietKe();
    bang.push(await motLuot('5 collage', collageId, { ui: 1 }));

    bang.push(await nhipUndoRedoEsc('6 undo · redo · escape', collageId));
    return bang;
  } finally {
    setLang(truocLang === 'en' ? 'en' : 'vi');
    document.documentElement.style.removeProperty('--ui-zoom');
  }
}

/**
 * HOÀN TÁC / LÀM LẠI BẰNG PHÍM THẬT + ESCAPE BUÔNG CỌ — chạy NGAY SAU một lượt vẽ trên `photoId`.
 *
 * Ba thứ đi chung một hàng vì chúng là một chuỗi: vẽ xong → ⌘Z → ⌘⇧Z → Esc. Bắn `keydown` THẬT
 * lên `window` (đúng chỗ `useShortcuts` nghe — từ HM-KT-15 là người nghe DUY NHẤT của ⌘Z, ngăn
 * xếp chung) chứ không gọi thẳng `useStore.undo`:
 * gọi thẳng là bỏ qua chính đường phím đang phải canh.
 */
async function nhipUndoRedoEsc(ten: string, photoId: string): Promise<Hang> {
  /* ĐẾM TỔNG NÉT CỦA MỌI LỚP VẼ, và chấm bằng HIỆU chứ không bằng số tuyệt đối.
     Bản đầu đếm nét của «lớp vẽ đầu tiên tìm thấy» — nhưng mỗi lượt `motLuot` tạo MỘT lớp vẽ
     mới, còn ⌘Z lùi nét MỚI NHẤT (bước trên đỉnh ngăn xếp chung, không theo lớp). Nên
     nó đo lớp thứ nhất trong khi cú ⌘Z gỡ nét của lớp thứ ba, rồi báo «⌘Z không chạy» cho một
     app chạy đúng. Cùng cái bẫy «đọc nhầm đối tượng» đã cắn một lần ở `veMotNet`. */
  const dem = (): number =>
    (useDesignStore.getState().docs[photoId]?.layers ?? [])
      .reduce((n, l) => n + (l.kind === 'paint' ? l.strokes.length : 0), 0);
  const phim = (k: string, mod: boolean, shift: boolean): void => {
    window.dispatchEvent(
      new KeyboardEvent('keydown', { key: k, code: k === 'z' ? 'KeyZ' : 'Escape', metaKey: mod, shiftKey: shift, bubbles: true, cancelable: true }),
    );
  };
  const truoc = dem();
  phim('z', true, false);
  await nghi(250);
  const sauUndo = dem();
  phim('z', true, true);
  await nghi(250);
  const sauRedo = dem();
  phim('Escape', false, false);
  await nghi(250);
  const conCam = useDesignStore.getState().brush.on;
  const xau: string[] = [];
  if (truoc < 1) xau.push(`trước ⌘Z phải có ít nhất 1 nét, có ${truoc}`);
  if (sauUndo !== truoc - 1) xau.push(`⌘Z phải gỡ đúng 1 nét (${truoc} → ${truoc - 1}), đo được ${sauUndo}`);
  if (sauRedo !== truoc) xau.push(`⌘⇧Z phải dựng lại đúng nét ấy (→ ${truoc}), đo được ${sauRedo}`);
  if (conCam) xau.push('Escape không buông cọ');
  return { phep: ten, truoc, sauUndo, sauRedo, conCam, ...(xau.length ? { loi: xau.join(' · ') } : {}) };
}

/**
 * ══ BỘ CÂU HỎI CHO BẢN CÀI ═════════════════════════════════════════════════════════════════════
 * Cùng `motLuot`, cùng `nhipUndoRedoEsc` với gate Chrome — khác đúng hai chỗ, và cả hai đều là
 * ĐIỀU KIỆN CỦA MÔI TRƯỜNG chứ không phải một phép thử dễ hơn:
 *   · TÀI LIỆU LÀ BLANK CANVAS, không phải ảnh. Chế độ tự kiểm CỐ Ý không spawn engine Python
 *     (§K12 — chạy engine trong một `.app` đã ký làm vỡ seal của nó), nên không có `/preview`:
 *     một tấm ảnh thật sẽ không bao giờ có khung để vẽ lên. `startBlankCanvas` không gọi engine
 *     một lần nào — nó là tài liệu DUY NHẤT hỏi được câu này trong bản cài, và nó cũng là một
 *     trong ba chế độ Đại ca đòi kiểm.
 *   · KHÔNG có nhánh collage/ảnh-phóng-to: hai nhánh ấy đã có gate Chrome canh mỗi lượt sửa.
 *     Bản cài trả lời câu «CSP + asset protocol + build release có làm đổi kết luận không», và
 *     câu ấy chỉ cần MỘT đường đi qua trọn vẹn là đủ.
 */
export async function chayBanCai(): Promise<Hang[]> {
  const bang: Hang[] = [];
  setLang('en');
  await nghi(300);
  const canvasId = useStore.getState().startBlankCanvas({ w: 1200, h: 1600, background: { type: 'color', color: '#ffffff' } });
  await nghi(1200);
  await moTabThietKe();
  bang.push(await motLuot('1 blank-canvas · ui 1,00', canvasId, { ui: 1 }));
  for (const z of [0.8, 1.25]) {
    await datCoGiaoDien(z);
    useDesignStore.getState().setBrush({ on: false });
    await nghi(200);
    bang.push(await motLuot(`2 blank-canvas · ui ${z.toFixed(2).replace('.', ',')}`, canvasId, { ui: z }));
  }
  await datCoGiaoDien(1);
  bang.push(await nhipUndoRedoEsc('3 undo · redo · escape', canvasId));
  return bang;
}
