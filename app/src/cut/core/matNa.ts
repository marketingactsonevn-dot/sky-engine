/**
 * HÌNH HỌC MẶT NẠ CỦA MỘT CLIP — thuần, một phép cho BA khách (FC-4 nửa hai, 11/09).
 *
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * TOẠ ĐỘ CHUẨN HOÁ 0…1 THEO KHUNG MEDIA, KHÔNG THEO VIEWPORT
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * Khung xem co giãn theo cửa sổ; file ra thì không. Lưu px của khung xem là mặt nạ trôi mỗi lần
 * đổi cỡ cửa sổ, và một dự án mở trên máy khác ra một khung khác. Mọi con số ở đây là TỈ LỆ của
 * chiều rộng/chiều cao MEDIA, nên ba khách — `geq` lúc xuất, lớp vẽ 2D lúc xem thử, và gate —
 * đọc CÙNG một phép rồi tự nhân với khổ của mình.
 *
 * BA KHÁCH, MỘT PHÉP. Đây là bài học đã trả giá ở `core/tocDo.ts` (FC-1) và `core/chuyenCanh.ts`
 * (FC-3): hai bản chép tay của cùng một công thức là hai chỗ để xem thử và file ra nói hai điều
 * khác nhau, và người dựng chỉ phát hiện lúc mở file trong Finder.
 *
 * `feather` LÀ TỈ LỆ THEO CHIỀU CAO MEDIA, không phải px: một mặt nạ vẽ trên proxy 720p và xuất
 * ở 4K phải có mép mềm CÙNG MỘT ĐỘ, không mềm gấp ba.
 */

import { diemTuDoCua, digestDiemTuDo } from './matNaTuDo';
import type { DiemTuDo } from './matNaTuDo';
import { digestChuoi, docChuoiMatNaNguoi } from './matNaNguoi';
import type { ChuoiMatNaNguoi } from './matNaNguoi';
import { docGoiYVat } from './matNaVat';
import type { GoiYVat } from './matNaVat';

/**
 * Sáu hình. Bốn hình học (`chuNhat` · `boGoc` · `elip` · `tuyenTinh`) đi biểu thức `geq`; `tuDo`
 * (Bezier, HM-FC-24) đi tấm alpha raster của `core/matNaTuDo.ts` — xem khối đầu file ấy; `nguoi`
 * (HM-AI-27) đi CHUỖI PNG theo thời gian do engine tách người (`core/matNaNguoi.ts`); `vat` (HM-AI-15 ≡
 * HM-FC-29) đi CÙNG hợp đồng chuỗi ấy, chuỗi do engine bám vật bằng SAM 2.1 từ các điểm người dựng chấm
 * (`core/matNaVat.ts`). Chỉ mặt nạ CLIP có `tuDo`/`nguoi`/`vat` — lớp phủ/lớp hiệu chỉnh không (xem
 * `services/projectSchema.ts`).
 */
export type HinhMatNa = 'chuNhat' | 'boGoc' | 'elip' | 'tuyenTinh' | 'tuDo' | 'nguoi' | 'vat';

/** Hình đi CHUỖI PNG theo giờ nguồn (engine tính) — một nhánh khung xem, một nhánh đường xuất cho cả hai. */
export const laMatNaChuoi = (hinh: HinhMatNa | undefined | null): hinh is 'nguoi' | 'vat' => hinh === 'nguoi' || hinh === 'vat';

export interface MatNa {
  hinh: HinhMatNa;
  /** Tâm, tỉ lệ 0…1 theo bề rộng/chiều cao media. */
  x: number;
  y: number;
  /** NỬA bề rộng và NỬA chiều cao, tỉ lệ 0…1. `tuyenTinh` chỉ đọc `x` và `xoay`. */
  rong: number;
  cao: number;
  /** Bo góc, tỉ lệ theo NỬA cạnh ngắn (0 = vuông, 1 = tròn hẳn). Chỉ `boGoc` đọc. */
  boGoc?: number;
  /** Mép mềm, tỉ lệ 0…0,5 theo chiều cao media. 0 = mép sắc. */
  feather: number;
  /** Đảo: giữ phần NGOÀI hình thay vì phần trong. */
  dao?: boolean;
  /**
   * Điểm neo + tay cầm của hình `tuDo` (≥ 3). Chỉ `tuDo` đọc; `x/y/rong/cao` khi ấy là hộp bao, giữ
   * để đổi ngược về hình cũ không nhảy — không vào con dấu, không vào raster.
   */
  diem?: DiemTuDo[];
  /**
   * Chuỗi mặt nạ NGƯỜI engine đã tách cho đoạn nguồn của clip (hình `nguoi`, HM-AI-27). VẮNG = đã chọn
   * «Người» mà chưa tách xong (hay tách hỏng): khung xem và file ra coi như KHÔNG mặt nạ, con dấu rỗng —
   * cùng luật `tuDo` thiếu PNG. `x/y/rong/cao` khi ấy chỉ giữ để đổi ngược về hình cũ không nhảy.
   */
  chuoi?: ChuoiMatNaNguoi;
  /**
   * Gợi ý của hình `vat` (HM-AI-15): các điểm chấm trên MỘT khung. VẮNG = đã chọn «Vật» mà chưa chấm. `chuoi`
   * của hình `vat` luôn là chuỗi của CHÍNH gợi ý này (luật ở `core/matNaVat.ts`).
   */
  goiY?: GoiYVat;
}

export const MAT_NA_MAC_DINH: MatNa = { hinh: 'elip', x: 0.5, y: 0.5, rong: 0.3, cao: 0.3, feather: 0.02 };

const kep = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Chuẩn hoá một mặt nạ đọc từ file dự án hay từ UI — hay `null` khi nó không che gì cả. */
export function matNaCuaClip(raw: MatNa | null | undefined): MatNa | null {
  if (!raw || typeof raw !== 'object') return null;
  /* `tuDo` thiếu điểm (file sửa tay, bản app cũ ghi dở) ⇒ rơi về elip cùng hộp — cùng lệ «hình lạ ⇒
     elip» ngay dưới, không ném, không nuốt im. */
  const diem = raw.hinh === 'tuDo' ? diemTuDoCua(raw.diem) : null;
  const hinh: HinhMatNa =
    raw.hinh === 'chuNhat' || raw.hinh === 'boGoc' || raw.hinh === 'elip' || raw.hinh === 'tuyenTinh' || raw.hinh === 'nguoi' ||
    raw.hinh === 'vat'
      ? raw.hinh
      : diem
        ? 'tuDo'
        : 'elip';
  const so = (v: unknown, macDinh: number) => (typeof v === 'number' && Number.isFinite(v) ? v : macDinh);
  const ra: MatNa = {
    hinh,
    x: kep(so(raw.x, 0.5), 0, 1),
    y: kep(so(raw.y, 0.5), 0, 1),
    rong: kep(so(raw.rong, 0.3), 0.005, 1),
    cao: kep(so(raw.cao, 0.3), 0.005, 1),
    feather: kep(so(raw.feather, 0), 0, 0.5),
  };
  if (hinh === 'boGoc') ra.boGoc = kep(so(raw.boGoc, 0.25), 0, 1);
  if (raw.dao === true) ra.dao = true;
  if (hinh === 'tuDo' && diem) ra.diem = diem;
  /* NGƯỜI: chuỗi sai hình dạng (file sửa tay, bản app sau) ⇒ bỏ chuỗi, GIỮ hình — bảng clip hiện «chưa
     tách» và mời tách lại, không lặng lẽ đổi sang elip. */
  if (hinh === 'nguoi') {
    const chuoi = docChuoiMatNaNguoi(raw.chuoi);
    if (chuoi) ra.chuoi = chuoi;
  }
  /* VẬT: gợi ý hỏng ⇒ «chưa chấm» (bỏ cả chuỗi — chuỗi không có gợi ý của nó là chuỗi không ai kiểm được). */
  if (hinh === 'vat') {
    const goiY = docGoiYVat(raw.goiY);
    if (goiY) {
      ra.goiY = goiY;
      const chuoi = docChuoiMatNaNguoi(raw.chuoi);
      if (chuoi) ra.chuoi = chuoi;
    }
  }
  /* MỘT MẶT NẠ PHỦ TRỌN KHUNG VÀ KHÔNG ĐẢO thì không che gì — trả `null` để nó không dựng mắt lọc
     nào, không vào con dấu, và clip giữ nguyên đường `-c copy`. Cùng luật «rỗng khi vắng» của mọi
     add-in khác (K15). */
  if (!ra.dao && ra.hinh !== 'tuyenTinh' && ra.rong >= 0.5 && ra.cao >= 0.5 && ra.x === 0.5 && ra.y === 0.5) {
    return ra.hinh === 'chuNhat' ? null : ra;
  }
  return ra;
}

/**
 * BIỂU THỨC `lum` CỦA `geq` — trả chuỗi cho một tấm mặt nạ TRẮNG/ĐEN đúng khổ media.
 *
 * `W`/`H` là hằng của `geq` (khổ khung), nên biểu thức KHÔNG cần biết số pixel: nó tự đúng ở mọi
 * độ phân giải, kể cả khi người dựng vẽ trên proxy rồi xuất 4K.
 *
 * Bốn hình, cùng một khuôn `if(<trong hình>, 255, 0)`; `dao` đảo hai nhánh. `feather` KHÔNG nằm
 * trong biểu thức — nó là `gblur=sigma` chạy SAU, vì làm mềm bằng `geq` là tính lại một hàm mũ
 * cho từng pixel từng khung, trong khi `gblur` chạy MỘT LẦN trên tấm mặt nạ tĩnh.
 */
export function bieuThucMatNa(m: MatNa): string {
  const cx = `(${m.x}*W)`;
  const cy = `(${m.y}*H)`;
  const hw = `(${m.rong}*W)`;
  const hh = `(${m.cao}*H)`;
  let trong: string;
  if (m.hinh === 'elip') {
    trong = `lte(pow((X-${cx})/${hw},2)+pow((Y-${cy})/${hh},2),1)`;
  } else if (m.hinh === 'chuNhat') {
    trong = `lte(abs(X-${cx}),${hw})*lte(abs(Y-${cy}),${hh})`;
  } else if (m.hinh === 'boGoc') {
    /* SDF chữ nhật bo góc: khoảng cách tới hình chữ nhật thu vào r, so với r. `r` đo theo NỬA
       cạnh NGẮN để một hình dẹt không bị bo méo. */
    const r = `(${m.boGoc ?? 0.25}*min(${hw},${hh}))`;
    trong = `lte(pow(max(0,abs(X-${cx})-${hw}+${r}),2)+pow(max(0,abs(Y-${cy})-${hh}+${r}),2),pow(${r},2))`;
  } else {
    // Tuyến tính / chia đôi: giữ nửa TRÁI của mép đứng tại `x`.
    trong = `lt(X,${cx})`;
  }
  return m.dao ? `if(${trong},0,255)` : `if(${trong},255,0)`;
}

/** `sigma` của `gblur` cho mép mềm, tính theo CHIỀU CAO media (px). 0 ⇒ không cần mắt lọc. */
export function sigmaFeather(m: MatNa, chieuCaoPx: number): number {
  const s = m.feather * Math.max(1, chieuCaoPx);
  return s >= 0.5 ? Math.round(s * 100) / 100 : 0;
}

/** Chuỗi ký tự vào CON DẤU — rỗng khi không có mặt nạ (luật K15: clip cũ không stale oan). */
export function digestMatNa(m: MatNa | null | undefined): string {
  const n = matNaCuaClip(m);
  if (!n) return '';
  const r = (v: number) => v.toFixed(4);
  /* TỰ DO: chỉ những gì vào raster — feather, đảo, dãy điểm. Hộp bao `x/y/rong/cao` KHÔNG vào (nó
     không đổi một pixel nào), nên chạm vào nó không bắt clip nén lại. Bốn hình cũ giữ nguyên chuỗi
     cũ từng ký tự — clip cũ không stale oan. */
  if (n.hinh === 'tuDo' && n.diem) return `tuDo:${r(n.feather)}${n.dao ? ',dao' : ''};${digestDiemTuDo(n.diem)}`;
  /* NGƯỜI: chỉ khi ĐÃ có chuỗi — «Người» chưa tách không đổi một pixel nào (K15). Khoá chuỗi mang nguồn +
     đoạn + thuật toán; hộp `x/y/rong/cao` không vào (không vẽ gì). */
  if (n.hinh === 'nguoi') return n.chuoi ? `nguoi:${r(n.feather)}${n.dao ? ',dao' : ''};${digestChuoi(n.chuoi)}` : '';
  /* VẬT: cùng luật — chưa chấm/chưa bám xong không đổi một pixel (K15). Khoá chuỗi đã mang gợi ý + thuật toán. */
  if (n.hinh === 'vat') return n.chuoi ? `vat:${r(n.feather)}${n.dao ? ',dao' : ''};${digestChuoi(n.chuoi)}` : '';
  return `${n.hinh}:${r(n.x)},${r(n.y)},${r(n.rong)},${r(n.cao)},${r(n.boGoc ?? 0)},${r(n.feather)}${n.dao ? ',dao' : ''}`;
}

/**
 * Ô 22 của con dấu CLIP (mặt nạ của CHÍNH clip — `core/fingerprint.ts`).
 *
 * Bốn hình cũ mang hậu tố `@che` (HM-FC-24): chuỗi ghép đổi từ `maskedmerge` sang «tấm che»
 * (`engine/chuoiMatNa.ts`) — bản cũ làm phai sắc độ 50 % bên trong mặt nạ (đỏ 254·0·0 ra 165·37·37),
 * tức file ra ĐỔI byte, nên clip có mặt nạ đã cắt bằng bản cũ phải stale MỘT lần để được cắt lại đúng
 * màu (luật con dấu: byte file ra đổi ⇒ con dấu đổi). Clip không mặt nạ vẫn chuỗi rỗng. Hình tự do là
 * chuỗi mới sẵn, không cần hậu tố.
 *
 * LỚP PHỦ / LỚP HIỆU CHỈNH KHÔNG dùng hàm này: mặt nạ của chúng đi `core/matNaLop.ts` và giữ `digestMatNa`.
 * Lớp phủ (logo) bộ dựng không đổi ⇒ chuỗi y nguyên (không stale oan clip mang logo có mặt nạ). Lớp HIỆU CHỈNH thì
 * chuỗi trộn đã đổi ở R10 ⇒ bản ghi của nó nối `@v<PHIEN_BAN_TRON_MAT_NA_LOP>` (`addInsDigestOf`, A3 25/09).
 */
export function digestMatNaClip(m: MatNa | null | undefined): string {
  const d = digestMatNa(m);
  return d && !d.startsWith('tuDo:') && !d.startsWith('nguoi:') && !d.startsWith('vat:') ? `${d}@che` : d;
}

/**
 * VẼ ĐƯỜNG BAO của mặt nạ vào một `Path2D` đang mở, trong hệ toạ độ MÀN HÌNH.
 *
 * Người gọi (`VideoPlayer`) đã `rect()` cả khung hình trước đó rồi tô `evenodd`, nên hàm này chỉ
 * cần thêm ĐƯỜNG BAO của phần GIỮ LẠI: `evenodd` tự khoét nó ra khỏi hình chữ nhật ngoài.
 *
 * `dao` không xử ở đây mà ở người gọi — vì «đảo» với luật `evenodd` là BỎ đường bao đi (tô kín
 * phần trong) chứ không phải vẽ một đường khác. Hàm nhận đúng một việc: hình gì, ở đâu, to bao nhiêu.
 *
 * Ở ĐÂY CHỨ KHÔNG Ở TRONG COMPONENT: nó là bản dịch sang canvas của CHÍNH biểu thức `geq` ngay
 * trên, và hai thứ ấy phải sống cạnh nhau để không ai sửa một cái mà quên cái kia — đó là cả lý
 * do file này tồn tại.
 */
export function veHinhMatNa(
  ctx: { moveTo: (x: number, y: number) => void; lineTo: (x: number, y: number) => void; rect: (x: number, y: number, w: number, h: number) => void; ellipse: (x: number, y: number, rx: number, ry: number, rot: number, a0: number, a1: number, ccw?: boolean) => void; roundRect?: (x: number, y: number, w: number, h: number, r: number) => void; closePath: () => void },
  m: MatNa,
  rect: { x: number; y: number; width: number; height: number },
): void {
  const cx = rect.x + m.x * rect.width;
  const cy = rect.y + m.y * rect.height;
  const hw = m.rong * rect.width;
  const hh = m.cao * rect.height;
  if (m.hinh === 'elip') {
    ctx.ellipse(cx, cy, hw, hh, 0, 0, Math.PI * 2, true);
    return;
  }
  if (m.hinh === 'tuyenTinh') {
    // Nửa TRÁI của mép đứng tại `x` — cùng vế `lt(X, cx)` của biểu thức `geq`.
    ctx.rect(rect.x, rect.y, cx - rect.x, rect.height);
    return;
  }
  if (m.hinh === 'boGoc' && typeof ctx.roundRect === 'function') {
    const r = (m.boGoc ?? 0.25) * Math.min(hw, hh);
    ctx.roundRect(cx - hw, cy - hh, hw * 2, hh * 2, r);
    ctx.closePath();
    return;
  }
  ctx.rect(cx - hw, cy - hh, hw * 2, hh * 2);
}
