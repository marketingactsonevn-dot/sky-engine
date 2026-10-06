/**
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * GATE `check:design:covedom` — CỌ TAB THIẾT KẾ, HỎI HAI CÂU MÀ BA GATE CŨ KHÔNG HỎI (08/09)
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 *
 * BỆNH NÓ SINH RA ĐỂ CANH. Boss báo «Brush của tab Design KHÔNG vẽ được, trên cả ba loại tài
 * liệu». Căn nguyên: `CanvasSky` dọn bằng `host.replaceChildren()` — mà `host` là node của REACT
 * và React đang giữ trong đó LỚP DOM (mặt vẽ · gióng · thanh đo · pill · ô sửa chữ). Một lượt dọn
 * là cái div ấy bị bốc đi vĩnh viễn: React chỉ NHỚ node, không theo dõi DOM, nên không cắm lại.
 * `main.tsx` bọc `<App>` trong `React.StrictMode`, và StrictMode của BẢN DEV cố ý chạy
 * mount → cleanup → mount ⇒ mọi lần Boss mở `npm run desktop` là mặt vẽ chết ngay lượt dựng đầu.
 *
 * ══ VÌ SAO BA GATE CŨ ĐỀU XANH TRONG KHI APP HỎNG ═════════════════════════════════════════════
 * Không cái nào SAI; cả ba hỏi câu khác. Khoảng cách nằm ở ĐÚNG HAI CHỖ:
 *
 *   1. KHÔNG BÀN ĐO NÀO MOUNT `<App>` DƯỚI `StrictMode`, tức không bàn nào chạy qua lượt dọn.
 *      · `scripts/retouch/chrome/ban-can.tsx` ghi thẳng «KHÔNG StrictMode: nó vẽ hai lần mỗi
 *        commit trong dev và `veLai` sẽ nói dối gấp đôi» — đúng cho phép đo MƯỢT, nhưng
 *        `check:design:cove:that` mượn bàn ấy nên nó thừa hưởng luôn cái mù.
 *      · `src/tukiem/doCove.tsx` (`check:design:cove:app`) render `<App>` TRẦN.
 *      Mà chuyện gay hơn: lượt-dọn-của-StrictMode CHỈ CÓ trong bản dev của React. Nên tổ hợp
 *      «React dev + StrictMode» — đúng thứ `npm run desktop` chạy mỗi ngày — chưa từng có gate
 *      nào đi qua: gate Chrome chạy React dev NHƯNG không StrictMode, gate bản cài chạy
 *      StrictMode NHƯNG trên React release (nơi StrictMode không nhân đôi effect).
 *   2. BA GATE CŨ CHẤM ĐIỂM BẰNG STORE, KHÔNG BẰNG PIXEL. `check:design:cove:that` hỏi
 *      «`elementFromPoint` có trúng mặt vẽ · store có 1 nét · 1 bước undo · lệch < 1 %». Cả bốn
 *      câu ấy vẫn đúng được khi màn hình không hiện gì — và câu Boss hỏi là câu về MÀN HÌNH.
 *
 * NÊN FILE NÀY HỎI: (a) mặt vẽ CÓ TRONG DOM không, và LỚP DOM có còn là con của host không —
 * tức lượt dọn có ăn con của React không; (b) một nét THẬT có đắp được PIXEL lên canvas Fabric
 * không, cả lúc đang kéo (nháp) lẫn sau khi nhả (chốt).
 *
 * MANDATORY POSITIVE CONTROL, same run, same meter: changing a SHAPE layer's fill ⇒ pixels MUST
 * change. A 0 there means the ruler is broken (canvas not drawn, `getImageData` blocked, window not
 * painted — `docs/BAY-NATIVE.md` §C-39) ⇒ that row is RED as «meter broken», NEVER read as
 * «app is fine».
 *
 * SỐ ĐO 08/09 (Chrome thật, bàn `do-cove-dom.html`, cửa sổ 1440×900):
 *   · mã chưa vá  → matVe 0 · lopDomConCuaHost false · pxSau 0   ⇒ 3/3 hàng ĐỎ;
 *   · mã đã vá    → matVe 1 · lopDomConCuaHost true  · pxSau > 0 ⇒ 3/3 XANH.
 * Và trong WKWebView của bản dev (harness cửa sổ THẬT, blank canvas): trước vá 0 mặt vẽ, sau vá
 * nét đắp 13 066 pixel (đối chứng dương 51 076).
 *
 * CHẠY:  npm run check:design:covedom        (Chrome, ~1 phút)
 *
 * `motLuot`/`moTabThietKe` XUẤT RA để một harness ngoài (ví dụ WKWebView của bản dev, nơi không
 * có bàn cân nào bơm ảnh giả) chạy được ĐÚNG bộ câu hỏi này trên một tài liệu duy nhất — không
 * phải chép lại chúng thành một bản sẽ lệch.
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

/* Nhãn của phần tử người dùng thật sự bấm — CHÉP TỪ MÃ SẢN PHẨM, cùng rủi ro có tên đã ghi ở
   `coveThat.ts`: nhãn đổi mà quên đổi ở đây thì gate đỏ vì «không thấy nút», và đỏ ồn còn hơn
   xanh giả. Ngôn ngữ ép EN cho đúng bản gốc của khoá. */
const NHAN_NUT_VE = 'Add a paint layer and start drawing';
const NHAN_MAT_VE = 'Drag to paint on the selected layer';
const NHAN_HOST = 'Design canvas';

const nghi = (ms = 0): Promise<void> => new Promise((r) => setTimeout(r, ms));
const sauKhiVe = (): Promise<void> =>
  new Promise((r) => requestAnimationFrame(() => setTimeout(() => r(), 0)));

/** Hộp vẽ của tab Thiết kế — node do `CanvasSky` sở hữu, cha của cả canvas Fabric lẫn lớp DOM. */
function hostVe(): HTMLElement | null {
  const ds = [...document.querySelectorAll<HTMLElement>(`[aria-label="${NHAN_HOST}"]`)];
  if (!ds.length) return null;
  const dt = (e: HTMLElement): number => {
    const h = e.getBoundingClientRect();
    return h.width * h.height;
  };
  return ds.reduce((a, b) => (dt(b) > dt(a) ? b : a));
}

/** Mặt vẽ đang nhìn thấy, TÌM TRONG HOST — không phải `querySelector` toàn tài liệu. */
function matVe(host: HTMLElement): SVGSVGElement | null {
  return host.querySelector<SVGSVGElement>(`svg[aria-label="${NHAN_MAT_VE}"]`);
}

/** Canvas nền của Fabric TRONG host — chỗ nét cọ thật sự được sơn ra. */
function canvasNen(host: HTMLElement): HTMLCanvasElement | null {
  return host.querySelector<HTMLCanvasElement>('canvas.lower-canvas');
}

/** Một sự kiện con trỏ ở toạ độ client — cùng hình dạng chuột người dùng bắn ra. */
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

/** Ảnh chụp toàn canvas, px thiết bị. `null` = không đọc được ⇒ hàng phải đỏ, không được đoán. */
function chup(cv: HTMLCanvasElement): Uint8ClampedArray | null {
  try {
    const c = cv.getContext('2d');
    if (!c || cv.width < 1 || cv.height < 1) return null;
    return c.getImageData(0, 0, cv.width, cv.height).data;
  } catch {
    return null;
  }
}

/**
 * Số pixel khác nhau giữa hai lần chụp. Ngưỡng 3/255 mỗi kênh: nhỏ hơn thì làm tròn màu và
 * antialias của chính engine cũng thành «đổi», lớn hơn thì một nét mảnh mờ lọt lưới.
 * `-1` = không so được (một trong hai lần chụp hỏng).
 */
function khac(a: Uint8ClampedArray | null, b: Uint8ClampedArray | null): number {
  if (!a || !b || a.length !== b.length) return -1;
  let n = 0;
  for (let i = 0; i < a.length; i += 4) {
    if (
      Math.abs(a[i] - b[i]) > 3
      || Math.abs(a[i + 1] - b[i + 1]) > 3
      || Math.abs(a[i + 2] - b[i + 2]) > 3
      || Math.abs(a[i + 3] - b[i + 3]) > 3
    ) n += 1;
  }
  return n;
}

/** Mở tab Thiết kế cho ảnh đang chọn và đợi khung công bố xong. */
export async function moTabThietKe(): Promise<void> {
  useStore.getState().setWorkspace('retouch');
  useStore.getState().setSection('design');
  await nghi(700);
  await sauKhiVe();
}

/**
 * MỘT LƯỢT: mở tài liệu → bấm NÚT THẬT → soi DOM → vẽ nét THẬT → đếm PIXEL → đối chứng dương.
 *
 * Layer HÌNH thêm trước là hai việc trong một: (1) nó là ĐỐI CHỨNG DƯƠNG ở cuối lượt (đổi màu tô
 * thì pixel bắt buộc đổi); (2) nếu cú kéo lọt xuống Fabric thì nó bị DỜI — cách duy nhất phân
 * biệt «nét không ra» với «nét không ra VÌ Fabric cướp cú kéo».
 */
export async function motLuot(ten: string, photoId: string): Promise<Hang> {
  useDesignStore.getState().addLayer(photoId, makeShape('rectangle'));
  await nghi(250);

  const nut = document.querySelector<HTMLElement>(`[aria-label="${NHAN_NUT_VE}"]`);
  if (!nut) return { phep: ten, loi: `không thấy nút «${NHAN_NUT_VE}» trong bảng Thiết kế` };
  nut.click();
  await nghi(400);
  await sauKhiVe();

  const ds = useDesignStore.getState();
  const chon = ds.docs[photoId]?.layers.find((l) => l.id === ds.selectedId);
  if (!ds.brush.on || !chon || chon.kind !== 'paint') {
    return { phep: ten, loi: `bấm nút Brush không vào chế độ vẽ (on=${ds.brush.on}, layer=${chon?.kind ?? 'không có'})` };
  }

  const host = hostVe();
  if (!host) return { phep: ten, loi: 'không thấy hộp vẽ (`[aria-label="Design canvas"]`) — CanvasSky chưa mount' };

  /* CÂU HỎI 1 — MẶT VẼ CÓ TRONG DOM KHÔNG, và LỚP DOM có còn là CON của host không.
     Đây là chỗ `host.replaceChildren()` giết cọ: cái div lớp DOM bị bốc khỏi host, mặt vẽ theo
     nó ra khỏi tài liệu, còn store/brush/selection thì vẫn đúng y như lúc app chạy tốt. */
  const svg = matVe(host);
  const conHost = [...host.children].map((n) => n.tagName.toLowerCase() + '.' + ((n.getAttribute('class') ?? '').trim().split(/\s+/)[0] || '·')).join(' + ');
  const lopDomConCuaHost = !!svg && !!svg.closest('div')?.parentElement && host.contains(svg);
  if (!svg) {
    return {
      phep: ten,
      matVe: 0,
      lopDomConCuaHost: false,
      conHost,
      loi:
        'MẶT VẼ KHÔNG CÓ TRONG DOM dù cọ đã bật và layer vẽ đang chọn — lớp DOM của React đã bị '
        + `bốc khỏi hộp vẽ (lượt dọn của CanvasSky). Con của host lúc này: ${conHost}`,
    };
  }

  const cv = canvasNen(host);
  if (!cv) return { phep: ten, loi: `không thấy canvas nền của Fabric trong hộp vẽ — con của host: ${conHost}` };

  /* Nét lệch tâm, bước 24 px để phép lọc thưa của `useNetVe` không nuốt mẫu nào. */
  const hop = (svg.parentElement ?? svg).getBoundingClientRect();
  if (hop.width < 40 || hop.height < 40) {
    return { phep: ten, loi: `khung vẽ không có bố cục: ${Math.round(hop.width)}×${Math.round(hop.height)}` };
  }
  const x0 = hop.left + hop.width * 0.3;
  const y0 = hop.top + hop.height * 0.35;
  const BUOC = 8;
  const DX = 24;
  const DY = 12;

  const truoc = chup(cv);
  const tren = document.elementFromPoint(x0, y0);
  const dich = tren ?? svg;
  const undo0 = soBuocDesign(useStore.getState().history, photoId);

  dich.dispatchEvent(pe('pointerdown', x0, y0, 1));
  let pxKeo = -1;
  for (let i = 1; i <= BUOC; i += 1) {
    window.dispatchEvent(pe('pointermove', x0 + i * DX, y0 + i * DY, 1));
    await sauKhiVe();
    /* Đo GIỮA cú kéo: bản nháp đi một đường khác bản chốt (`SkyVe.datNhap` vẽ thẳng trong
       `_render`, không qua bitmap), nên nó hỏng được riêng — «vẽ xong mới thấy nét» là một lỗi
       thật, và nó vô hình với mọi phép đo chỉ nhìn lúc nhả tay. */
    if (i === BUOC - 1) {
      await nghi(60);
      pxKeo = khac(truoc, chup(cv));
    }
  }
  window.dispatchEvent(pe('pointerup', x0 + BUOC * DX, y0 + BUOC * DY, 0));
  await nghi(350);
  await sauKhiVe();

  const pxSau = khac(truoc, chup(cv));
  const d1 = useDesignStore.getState();
  const lop = (d1.docs[photoId]?.layers ?? []).find((l) => l.id === chon.id);
  const soNet = lop && lop.kind === 'paint' ? lop.strokes.length : 0;
  const buocUndo = soBuocDesign(useStore.getState().history, photoId) - undo0;

  /* ĐỐI CHỨNG DƯƠNG — một tác động mà hệ CHẮC CHẮN phản ứng, đo bằng CHÍNH cái thước vừa dùng. */
  const hinh = (d1.docs[photoId]?.layers ?? []).find((l) => l.kind === 'shape');
  const a = chup(cv);
  let pxDoiChung = -1;
  if (hinh) {
    useDesignStore.getState().updateLayer(photoId, hinh.id, { fill: '#ff0000' } as never);
    await nghi(450);
    await sauKhiVe();
    pxDoiChung = khac(a, chup(cv));
  }

  const xau: string[] = [];
  if (pxDoiChung <= 0) xau.push(`MÁY ĐO HỎNG: đối chứng dương (đổi màu hình) chỉ đổi ${pxDoiChung} pixel — cả hàng này vô nghĩa, không được đọc là app đúng`);
  if (!lopDomConCuaHost) xau.push(`mặt vẽ không còn nằm trong hộp vẽ — con của host: ${conHost}`);
  if (soNet !== 1) xau.push(`phải đúng 1 nét trong store, đo được ${soNet}`);
  if (buocUndo !== 1) xau.push(`phải đúng 1 bước hoàn tác, đo được ${buocUndo}`);
  if (pxSau <= 0 && pxDoiChung > 0) xau.push(`nét vào store nhưng KHÔNG RA PIXEL trên canvas (đổi ${pxSau} pixel sau khi nhả tay)`);
  if (pxKeo <= 0 && pxDoiChung > 0) xau.push(`nét NHÁP không hiện trong lúc kéo (đổi ${pxKeo} pixel giữa cú kéo) — người vẽ không thấy gì cho tới khi nhả tay`);

  const hang: Hang = { phep: ten, matVe: 1, lopDomConCuaHost, soNet, undo: buocUndo, pxKeo, pxSau, pxDoiChung };
  if (xau.length) hang.loi = xau.join(' · ');
  return hang;
}

/**
 * TIỀN ĐỀ CỦA CẢ GATE, HỎI BẰNG HÀNH VI (thêm sau lượt phản biện 08/09).
 *
 * Ba câu bên dưới chỉ có nghĩa khi cây React ĐÃ THẬT SỰ đi qua một lượt DỌN — đó là chỗ lỗi
 * sống. Trước đây tiền đề ấy chỉ được canh bằng CHỮ (regex trên `main.tsx` + `ban-can.tsx`), mà
 * mắt xích đưa `nghiemngat=1` tới trang lại nằm ở `chay-ban-can.mjs` — file dùng chung, ngoài
 * tầm canh. Dựng lại được: bỏ một dòng ở đó ⇒ bàn mount TRẦN ⇒ gate XANH 3/3 trong khi lỗi COVE
 * đang nằm nguyên trong mã, số đo không lệch một chữ so với lượt sạch.
 * Nay bàn đo đếm lượt dọn bằng một component sống trong chính cây StrictMode
 * (`ban-can.tsx` → `window.__SO_LUOT_DON__`); 0 nghĩa là MÁY ĐO MÙ, và máy đo mù phải ĐỎ.
 *
 * Xuất ra cho harness ngoài (WKWebView của bản dev) gọi được cùng câu hỏi — ở đó `main.tsx` phải
 * gieo dấu tương đương trước khi tin bảng đo.
 */
export function kiemTraTienDe(): string | null {
  const n = (window as unknown as { __SO_LUOT_DON__?: number }).__SO_LUOT_DON__;
  if (typeof n !== 'number') {
    return 'bàn đo KHÔNG gieo dấu `__SO_LUOT_DON__` — không có cách nào biết cây đã đi qua lượt dọn của StrictMode hay chưa; cả bảng đo dưới đây vô nghĩa (xem `ban-can.tsx`, nhánh `?nghiemngat=1`)';
  }
  if (n < 1) {
    return `cây React KHÔNG đi qua lượt DỌN nào (đếm được ${n}) — bàn mount TRẦN hoặc chạy trên React release, tức gate này đang hỏi một câu KHÁC câu nó tưởng. Nhiều khả năng \`nghiemngat=1\` không tới trang: xem dòng nối \`DO_CHROME_QUERY\` vào URL trong \`chay-ban-can.mjs\``;
  }
  return null;
}

export async function chay(): Promise<Hang[]> {
  /* ĐỐI CHỨNG DƯƠNG CỦA CHÍNH MÁY ĐO, hỏi TRƯỚC mọi phép: không có lượt dọn thì không có bệnh
     để bắt, và một bảng xanh ở đây chỉ là một lời nói dối đẹp đẽ. */
  const thieuTienDe = kiemTraTienDe();
  if (thieuTienDe) return [{ phep: '0 tien-de', loi: thieuTienDe }];

  const bang: Hang[] = [];
  const truocLang = document.documentElement.lang;
  setLang('en');
  await nghi(300);

  try {
    /* ── 1 · ẢNH ĐƠN ───────────────────────────────────────────────────────────────────────── */
    const anhId = useStore.getState().photoIds[0];
    if (!anhId) return [{ phep: '0 boi-canh', loi: 'bàn đo không có ảnh nào' }];
    useStore.getState().selectPhoto(anhId);
    await moTabThietKe();
    bang.push(await motLuot('1 anh-don', anhId));

    /* ── 2 · BLANK CANVAS ──────────────────────────────────────────────────────────────────── */
    useDesignStore.getState().setBrush({ on: false });
    const canvasId = useStore.getState().startBlankCanvas({ w: 1200, h: 1600, background: { type: 'color', color: '#ffffff' } });
    await nghi(900);
    await moTabThietKe();
    bang.push(await motLuot('2 blank-canvas', canvasId));

    /* ── 3 · COLLAGE ───────────────────────────────────────────────────────────────────────── */
    useDesignStore.getState().setBrush({ on: false });
    const collageId = useStore.getState().startCollage(makeCollageDoc(COLLAGE_LAYOUTS[0], { w: 1600, h: 1200 }, []));
    await nghi(900);
    await moTabThietKe();
    bang.push(await motLuot('3 collage', collageId));

    return bang;
  } finally {
    setLang(truocLang === 'en' ? 'en' : 'vi');
  }
}
