/**
 * NGƯỜI GHI LỊCH SỬ THIẾT KẾ (HM-KT-15) — phần CÓ TRẠNG THÁI: nghe `useDesignStore`,
 * gom thay đổi theo CỬ CHỈ, chốt thành bước trong ngăn xếp chung của `useStore`.
 *
 * ============================================================================================
 * MỘT CỬA: NGHE DOC ĐỔI, KHÔNG BẮT 30 ACTION TỰ ĐẨY BƯỚC
 * ============================================================================================
 * `useDesignStore` có ~30 action đổi doc (kéo, gõ chữ, gom thư mục, dán style, gộp xuống…). Bắt
 * từng cái tự gọi «đẩy bước» là 30 chỗ phải nhớ, và action thứ 31 viết sau này sẽ quên. Ở đây
 * nghe MỘT chỗ: doc của ảnh nào đổi tham chiếu thì đó là việc của người dùng — trừ bốn đường VÒNG
 * ĐỜI (mở dự án/collage, khôi phục phiên, gỡ ảnh, xoá hết) và chính lượt áp lịch sử, bốn đường ấy
 * tự khai qua `ngoaiLichSu` trong store.
 *
 * ============================================================================================
 * MỘT CỬ CHỈ = MỘT BƯỚC (ý «giao dịch lồng» của Compositor, «gộp theo cử chỉ» của Concat)
 * ============================================================================================
 *   · GIỮ CHUỘT: từ `pointerdown` tới `pointerup` mọi thay đổi dồn vào MỘT bước — kéo layer 60
 *     khung, xoay, kéo tay nắm, kéo thanh trượt Properties, kéo-thả trong bảng Layer. Chốt ở một
 *     macrotask SAU `pointerup` để thay đổi của chính cú nhả (neo lại lúc thả, `click`) vào cùng
 *     bước. Trong lúc giữ không ghi gì vào `useStore` — khung kéo nóng chỉ tốn một lượt dò tham chiếu.
 *   · QUÁN TÍNH SAU KHI NHẢ: bước vừa chốt còn MỞ cho gộp (như gõ chữ) — thước hất-thả trượt tiếp
 *     vài chục khung rAF sau lượt chốt, phần trượt cùng khoá vào đúng bước ấy (gate B3b).
 *   · GÕ CHỮ: phím gõ trong ô nhập không cắt bước, nên các lần gõ liền nhau vào CÙNG layer/CÙNG
 *     loại việc gộp vào bước đang mở (khoá gộp = ảnh + loại + layer). Rời ô (`focusout`), bấm chuột,
 *     hay một phím ngoài ô nhập là NIÊM bước: lần sửa sau là bước mới.
 *   · Nhiều lượt `set` trong một handler (gom + chọn, gộp + xoá) chốt chung ở microtask cuối lượt.
 *   · Phím giữ lặp (`repeat`) không niêm: giữ ← để nhích là một bước «Di chuyển», không 30.
 *
 * ============================================================================================
 * BỎ BƯỚC KHÔNG ĐỔI GÌ — trước khi chạm ngăn xếp
 * ============================================================================================
 * Kéo đi rồi kéo về đúng chỗ, gõ rồi xoá về chữ cũ, patch trùng giá trị: `designBang` nói «không
 * đổi» ⇒ không đẩy gì, NHÁNH LÀM LẠI CÒN NGUYÊN (Compositor `DocumentHistory.end`). Gộp vào bước
 * đang mở mà kết quả về lại doc trước bước ⇒ gỡ luôn bước ấy.
 */
import { designBang, nhanBuoc, phanLoaiBuoc, type MaBuoc } from '../lib/designLichSu';
import type { DesignDoc } from '../lib/design';
import type { HistoryDesignItem } from '../lib/types';
import { dangNgoaiLichSu, useDesignStore } from './useDesignStore';

/** Hai cửa `useStore` mở cho người ghi — người ghi không import `useStore` (vòng import). */
export interface CuaLichSu {
  /** Ảnh đang mở — chủ của bước khi nó nằm trong bước (⌘Z sau đó không nhảy ảnh). */
  anhDangMo(): string | null;
  /** Đẩy MỘT bước design mới; trả phần tử bước vừa đẩy (null nếu không đẩy — ảnh không có trong thư viện). */
  day(items: HistoryDesignItem[], label: string): object | null;
  /**
   * Gộp vào bước `buoc` nếu nó còn là bước ĐANG ĐỨNG và nối tiếp đúng (after của nó === before của
   * phần mới). Trả bước sau khi gộp (object mới), `'bo'` nếu gộp xong về lại như trước bước (đã gỡ
   * bước), hoặc null nếu không gộp được.
   */
  gop(buoc: object, items: HistoryDesignItem[], label: string): object | 'bo' | null;
}

let cua: CuaLichSu | null = null;
/** Thay đổi chưa chốt — theo ảnh: `before` là doc lúc đầu, `after` là doc mới nhất. */
const cho = new Map<string, { before: DesignDoc | null; after: DesignDoc | null }>();
let henVi = false;
/** Đang giữ chuột (một cử chỉ đang mở). */
let giu = false;
/** Đã nhả chuột, chờ macrotask chốt — thay đổi của chính cú nhả còn vào cùng bước. */
let dangNha = false;
/** Bước đang MỞ cho gộp (gõ chữ liền mạch, quán tính sau cú kéo): phần tử bước + khoá gộp. */
let mo: { buoc: object; khoa: string } | null = null;
/** Nhãn đặt trước cho lượt chốt kế tiếp (Quay về phương án — diff không đọc ra được ý ấy). */
let nhanKe: string | null = null;
/** Bước vừa chốt gần nhất — cho nút «Hoàn tác» trên toast. */
let vuaChot: object | null = null;

/** Chỉ cho gate: tắt bỏ-no-op để làm đối chứng dương. */
let thuTatBoNoop = false;
/** Số mục doc sau lượt ghi gần nhất — để biết khi nào phải dò chiều «mục bị gỡ». */
let soKhoa = 0;
/**
 * MỐC CỬ CHỈ (lối `begin`/`end` của Compositor): `docs` lúc `pointerdown`. Trong lúc giữ chuột
 * người nghe KHÔNG dò gì mỗi khung (chỉ bật `coDoi`) — cả cú kéo được đối chiếu MỘT lần với mốc
 * này khi chốt. Đo 24/09 (200 ảnh có doc): dò mỗi khung +11 µs/khung; đối chiếu một lần ≈ 0.
 */
let goc: Readonly<Record<string, DesignDoc>> | null = null;
/** Mục bị đường vòng đời thay GIỮA cử chỉ — mốc của chúng nhảy theo (không tính là việc người dùng). */
const gocSua = new Map<string, DesignDoc | undefined>();
let coDoi = false;

function ghiCho(photoId: string, before: DesignDoc | null, after: DesignDoc | null): void {
  const c = cho.get(photoId);
  if (c) c.after = after;
  else cho.set(photoId, { before, after });
}

function henChot(): void {
  if (henVi) return;
  henVi = true;
  queueMicrotask(() => {
    henVi = false;
    if (!giu && !dangNha) chot();
  });
}

/** Đối chiếu mốc cử chỉ với doc hiện tại — dồn phần khác vào `cho`, dời mốc tới hiện tại. */
function doiChieuCuChi(): void {
  if (!goc || !coDoi) return;
  const nay = useDesignStore.getState().docs;
  const truoc = (k: string): DesignDoc | undefined => (gocSua.has(k) ? gocSua.get(k) : goc![k]);
  for (const k in nay) {
    const t = truoc(k);
    if (nay[k] !== t) ghiCho(k, t ?? null, nay[k]);
  }
  for (const k in goc) if (!(k in nay) && !gocSua.has(k)) ghiCho(k, goc[k], null);
  for (const [k, v] of gocSua) if (v && !(k in nay)) ghiCho(k, v, null);
  goc = nay;
  gocSua.clear();
  coDoi = false;
}

/** Chốt mọi thay đổi đang chờ thành một bước (hoặc gộp vào bước đang mở). */
export function chot(): void {
  doiChieuCuChi();
  if (!cho.size) return;
  const items: HistoryDesignItem[] = [];
  for (const [photoId, { before, after }] of cho) {
    if (thuTatBoNoop || !designBang(before, after)) items.push({ photoId, before, after });
  }
  cho.clear();
  const nhanDat = nhanKe;
  nhanKe = null;
  if (!items.length || !cua) return;

  const dang = cua.anhDangMo();
  const chinh = items.find((it) => it.photoId === dang) ?? items[0];
  const loai = phanLoaiBuoc(chinh.before, chinh.after);
  const ma: MaBuoc = items.length > 1 ? 'apall' : loai.ma;
  const label = nhanDat ?? nhanBuoc(ma, items.length > 1 ? items.length : loai.n, items.length > 1 ? '' : loai.ten);
  const khoa = `${items.map((it) => it.photoId).join(',')}|${ma}|${loai.ids.join(',')}`;

  if (!nhanDat && mo && mo.khoa === khoa) {
    const r = cua.gop(mo.buoc, items, label);
    if (r === 'bo') {
      mo = null;
      vuaChot = null;
      return;
    }
    if (r) {
      mo = { buoc: r, khoa };
      vuaChot = r;
      return;
    }
  }
  const buoc = cua.day(items, label);
  vuaChot = buoc;
  /* Bước vừa chốt — kể cả bước của một cú kéo — còn MỞ cho gộp tới khi một cú bấm/phím thật NIÊM
     nó. Vì sao cả bước cử chỉ: thước `RulerStrip` hất-thả còn trượt vài chục khung rAF SAU lượt
     chốt ở macrotask; phần trượt cùng khoá (cùng ảnh, cùng loại việc, cùng layer) phải vào đúng
     bước ấy — thử tay Chrome 24/09 thấy bản niêm-ngay đẻ hai bước «Xoay» và ⌘Z chỉ lùi phần trượt.
     Hai cú kéo liền nhau vẫn là hai bước: cú sau mở bằng `pointerdown`, và `pointerdown` niêm. */
  mo = buoc && !nhanDat ? { buoc, khoa } : null;
}

/** Chốt rồi NIÊM — lần sửa kế tiếp chắc chắn là bước mới. Gọi trước mọi thao tác ngăn xếp khác. */
export function niem(): void {
  chot();
  mo = null;
}

/** Nhãn cho lượt chốt kế tiếp (đường «Quay về phương án»). */
export function datNhanKeTiep(label: string): void {
  niem();
  nhanKe = label;
}

/**
 * Chốt ngay và trả bước vừa chốt — cho nút «Hoàn tác» trên toast (gộp xuống / xoá thư mục): bấm
 * khi bước ấy còn là bước đang đứng thì đi ĐÚNG ⌘Z, không đẻ bước «khôi phục» thứ hai.
 */
export function chotNgay(): object | null {
  // Xoá mốc trước: lượt này không đổi gì (xoá một thư mục không còn) thì trả null, không trả bước CŨ.
  vuaChot = null;
  niem();
  return vuaChot;
}

/* ── Nghe cử chỉ ─────────────────────────────────────────────────────────────────────────────── */

function laONhap(el: EventTarget | null): boolean {
  if (typeof HTMLElement === 'undefined' || !(el instanceof HTMLElement)) return false;
  if (el.isContentEditable) return true;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}

const PHIM_BO = new Set(['Shift', 'Meta', 'Control', 'Alt', 'CapsLock', 'Fn']);

function ganNghe(): void {
  if (typeof window === 'undefined') return;
  /* CAPTURE trên window: chạy TRƯỚC mọi handler của app, nên bước cũ chốt trước khi cú bấm
     mới kịp đổi gì (⌘Z niêm xong mới lùi — lùi đúng bước vừa làm, kể cả khi nó đang chờ). */
  window.addEventListener(
    'pointerdown',
    () => {
      niem();
      giu = true;
      goc = useDesignStore.getState().docs;
      gocSua.clear();
      coDoi = false;
    },
    true,
  );
  const nha = (): void => {
    if (!giu) return;
    giu = false;
    dangNha = true;
    window.setTimeout(() => {
      dangNha = false;
      // `chot`, không `niem`: bước của cú kéo còn mở cho phần trượt quán tính (xem đầu file).
      chot();
      goc = null;
    }, 0);
  };
  window.addEventListener('pointerup', nha, true);
  window.addEventListener('pointercancel', nha, true);
  // Nhả chuột NGOÀI cửa sổ có thể không về `pointerup` — cửa sổ mất tiêu điểm thì coi như nhả.
  window.addEventListener('blur', nha);
  window.addEventListener(
    'keydown',
    (e) => {
      if (giu || e.repeat || PHIM_BO.has(e.key) || laONhap(e.target)) return;
      niem();
    },
    true,
  );
  window.addEventListener(
    'focusout',
    (e) => {
      if (laONhap(e.target)) niem();
    },
    true,
  );
}

/**
 * Gắn người ghi — `useStore` gọi MỘT lần lúc dựng store. Lần gọi sau (HMR, gate dựng lại) chỉ
 * thay cửa, không nghe đôi.
 */
let daGan = false;
export function ganGhiLichSuDesign(c: CuaLichSu): void {
  cua = c;
  if (daGan) return;
  daGan = true;
  ganNghe();
  useDesignStore.subscribe((s, p) => {
    if (s.docs === p.docs) return;
    if (dangNgoaiLichSu()) {
      /* Đường vòng đời vừa thay doc dưới chân: phần đang chờ của các ảnh ấy không còn nối tiếp
         được, bước đang mở cũng vậy. Giữa một cử chỉ thì mốc của chúng nhảy theo. */
      let n = 0;
      for (const k in s.docs) {
        n += 1;
        if (s.docs[k] === p.docs[k]) continue;
        cho.delete(k);
        if (goc) gocSua.set(k, s.docs[k]);
      }
      for (const k in p.docs) {
        if (k in s.docs) continue;
        cho.delete(k);
        if (goc) gocSua.set(k, undefined);
      }
      soKhoa = n;
      mo = null;
      return;
    }
    /* ĐƯỜNG NÓNG (mỗi khung kéo): đang có mốc cử chỉ ⇒ chỉ bật cờ, đối chiếu một lần lúc chốt. */
    if (goc) {
      coDoi = true;
      return;
    }
    /* Ngoài cử chỉ (gõ phím, handler một lượt): MỘT vòng dò tham chiếu. Chiều ngược (mục doc bị GỠ)
       chỉ dò khi số mục giảm — action người dùng không gỡ mục nào (gỡ chỉ có ở `dropDocs`/
       `apTuLichSu`, đều là đường vòng đời ở trên). */
    let n = 0;
    for (const k in s.docs) {
      n += 1;
      if (s.docs[k] !== p.docs[k]) ghiCho(k, p.docs[k] ?? null, s.docs[k]);
    }
    if (n < soKhoa) for (const k in p.docs) if (!(k in s.docs)) ghiCho(k, p.docs[k], null);
    soKhoa = n;
    henChot();
  });
}

/** Chỉ cho gate `check:design:undo`: bật/tắt đối chứng dương + đọc trạng thái. */
export const __thuGhiLichSu = {
  tatBoNoop(v: boolean): void {
    thuTatBoNoop = v;
  },
  dangCho(): number {
    return cho.size;
  },
  dangGiu(): boolean {
    return giu || dangNha;
  },
};
