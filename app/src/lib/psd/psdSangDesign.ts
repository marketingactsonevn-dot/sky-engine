/**
 * PSD → TÀI LIỆU TAB THIẾT KẾ + BÁO CÁO CHUYỂN ĐỔI — HM-RT-36, phần THUẦN.
 *
 * Nhận `TaiLieuPsd` (`docPsd.ts`) và một BỘ VẼ tiêm vào (`BoVePsd` — mã hoá PNG, tô đường vector; bản thật ở
 * `components/design/psdVe.ts`, gate jsdom tiêm bản giả), trả `CanvasSpec` + `DesignDoc` + `BaoCaoPsd`.
 * Người gọi mở kết quả bằng CỬA SẴN CÓ của file dự án: `useStore.openProject(spec, doc)` — canvas mới đúng
 * khổ PSD, doc đi qua `setDoc` (migrate + dọn lịch sử) như mọi dữ liệu ngoài. Không đẻ đường mở thứ hai.
 *
 * ÁNH XẠ (mỗi dòng một luật; lệch khỏi Photoshop ở đâu thì BÁO CÁO nói ra ở đó — «màn hình không nói dối»,
 * khuôn `PSDDocumentBuilder.swift` của Compositor, MIT, khối giấy phép ở `docPsd.ts`):
 *   · lớp điểm ảnh/chữ/smart object/hình → LỚP ẢNH (`ImageLayer`): hộp = hộp điểm ảnh trong file, toạ độ quy về
 *     neo + offset chuẩn hoá (`placeAt`), `size` = cạnh lớn / cạnh ngắn khung, bo góc 0, `catTheoHinh` bật
 *     (làm nền clipping thì cắt theo ALPHA như Photoshop, không theo hộp);
 *   · thư mục → `DesignGroup` lồng (`parentId`), mắt/khoá/đóng-mở giữ nguyên — cây trải phẳng bằng CHÍNH
 *     `designCay.apCay` (bất biến «cây con liền kề» đúng theo cấu trúc);
 *   · độ mờ → `opacity`, Fill → `fillOpacity` (tách riêng như Photoshop — LAYER-PRO), hoà trộn → 16 mode của
 *     SKY, cắt theo lớp dưới → `clipped` (kiểm lại bằng `clipBaseOf` — nền khác nghĩa thì bỏ + báo), khoá
 *     tất cả/vị trí/điểm ảnh → `locked/lockPos/lockPx`;
 *   · mặt nạ điểm ảnh (+ mặt nạ vector nếu có) → MẶT NẠ LỚP HM-RT-29 (`LayerMask` nền raster `anh`) — sửa/đảo/
 *     tắt/vẽ tiếp được như mọi mặt nạ SKY;
 *   · lớp tô màu đặc (có/không đường vector) → vẽ lại từ màu + đường (không tin điểm ảnh lưu kèm);
 *   · hiệu ứng lớp (`lfx2`/`lmfx`) đọc được tham số → giữ sống sang `LayerEffects` (bóng đổ `DrSh`, quầng ngoài `OrGl`,
 *     viền theo hình `FrFX` màu đặc, bóng trong `IrSh`, phủ màu `SoFi`, vát nổi `ebbl`); hiệu ứng chưa hỗ trợ hoặc
 *     trên thư mục → bỏ + vào báo cáo;
 *   · lớp chỉnh màu → BỎ (tab Thiết kế không có lớp chỉnh), độ mờ thư mục → nhân vào từng lớp con (gần đúng) — vào báo cáo.
 */
import {
  clipBaseOf,
  makeGlow,
  makeImage,
  nextGroupId,
  placeAt,
  type BlendMode,
  type DesignDoc,
  type DesignGroup,
  type DesignLayer,
  type ImageLayer,
} from '../design';
import { apCay, type NutCay } from '../designCay';
import { makeAlphaStroke, makeBevel, makeColorOverlay, makeInnerShadow, type LayerMask } from '../designLopPro';
import type { CanvasSpec } from '../types';
import {
  giaiAnhGhep,
  giaiDiemAnh,
  giaiMatNa,
  hopDuong,
  LoiPsd,
  type BanGhiPsd,
  type HopPsd,
  type MatNaVector,
  type TaiLieuPsd,
  type ThamSoHieuUngPsd,
} from './docPsd';

/* ================================================================================================
 * BỘ VẼ TIÊM VÀO
 * ============================================================================================== */

export interface BoVePsd {
  /** RGBA thẳng `w×h` → URL ảnh (blob:) cho lớp ảnh. */
  anh(rgba: Uint8ClampedArray, w: number, h: number): Promise<string>;
  /** Kênh phủ `w×h` (255 = hiện) → `data:` PNG cho `LayerMask.anh` (phải là data: — đi vào file dự án). */
  matNa(phu: Uint8Array, w: number, h: number): Promise<string>;
  /** Tô đường vector (px khung PSD) vào hộp `hop` → độ phủ 0..255 cỡ `hop.w×hop.h`. Thiếu ⇒ không vẽ được vector. */
  duong?(v: MatNaVector, hop: HopPsd): Uint8Array;
}

/* ================================================================================================
 * BÁO CÁO
 * ============================================================================================== */

export type MaBaoCao =
  | 'chu'
  | 'chuKhongDoc'
  | 'thongminh'
  | 'hieuUng'
  | 'vector'
  | 'vienVector'
  | 'toMau'
  | 'toAnh'
  | 'toBo'
  | 'chinh'
  | 'hoa'
  | 'hoaNhom'
  | 'doMoNhom'
  | 'matNaNhom'
  | 'cat'
  | 'catDoMo'
  | 'matNaVector'
  | 'matNaVectorBo'
  | 'rong'
  | 'hongLop'
  | 'phang'
  | 'icc'
  | 'trong';

/**
 * Câu của từng mã — CHÍNH là khoá i18n (câu tiếng Anh, bản Việt ở `i18n.retouch.ts`); `{tham số}` điền từ
 * `MucBaoCao.ts`. Một bảng: hộp báo cáo, gate và bản «Chép báo cáo» cùng đọc.
 * TÊN TÍNH NĂNG PHOTOSHOP (hiệu ứng `{ds}`, lớp chỉnh `{kieu}`, hoà trộn `{ten}`) GIỮ NGUYÊN tên tiếng Anh của
 * Photoshop, không dịch: người đọc báo cáo đối chiếu với bảng Layer Style/Adjustments của Photoshop đang mở cạnh
 * bên — «Bóng đổ» bắt họ dịch ngược mới tìm ra «Drop Shadow».
 */
export const CAU_BAO_CAO: Record<MaBaoCao, string> = {
  chu: 'Photoshop text became pixels and can no longer be retyped. The text was: «{chu}»',
  chuKhongDoc: 'Photoshop text became pixels and can no longer be retyped.',
  thongminh: 'The smart object became pixels — its contents can no longer be edited.',
  hieuUng: 'Layer effects were dropped ({ds}) — the look may differ from Photoshop.',
  vector: 'The vector shape became pixels.',
  vienVector: 'The stroke of the vector shape was dropped.',
  toMau: 'The solid colour fill became pixels.',
  toAnh: 'The gradient or pattern fill became pixels.',
  toBo: 'The gradient or pattern fill has no pixels in the file and was skipped.',
  chinh: 'Adjustment layer ({kieu}) is not supported and was skipped — colours may differ.',
  hoa: 'Blend mode «{ten}» is not supported — it is applied as Normal.',
  hoaNhom: 'Folder blend mode «{ten}» is not supported — the folder passes through.',
  doMoNhom: 'Folder opacity {pt}% was multiplied into every layer inside — where those layers overlap the result can differ.',
  matNaNhom: 'The folder mask is not supported and was dropped.',
  cat: 'Clipping to this base is not supported (a folder, an empty or a skipped layer) — clipping was dropped.',
  catDoMo: 'This layer is a clipping base at {pt}% opacity — Photoshop fades the clipped layers with it; here they keep their own opacity.',
  matNaVector: 'The vector mask became a pixel mask.',
  matNaVectorBo: 'The vector mask could not be drawn and was dropped.',
  rong: 'Empty layer — skipped.',
  hongLop: 'The pixel data of this layer is damaged — the layer was skipped.',
  phang: 'The file has no layers — it was imported as one picture.',
  icc: 'Embedded colour profile «{ten}» — the app treats pixels as sRGB, so colours may shift slightly.',
  trong: 'No layer could be imported.',
};

/** Mã nào là MẤT/ĐỔI thật (đếm «lớp bị đổi») — `rong`/`phang`/`icc` chỉ là ghi chú. */
export const MA_THONG_TIN: ReadonlySet<MaBaoCao> = new Set<MaBaoCao>(['rong', 'phang', 'icc']);

export interface MucBaoCao {
  /** Tên lớp/thư mục trong PSD; '' = ghi chú cấp tài liệu. */
  lop: string;
  /** `stt` bản ghi trong file (−1 cấp tài liệu). */
  stt: number;
  ma: MaBaoCao;
  ts?: Record<string, string | number>;
  /** Danh sách tên hiệu ứng (tên Photoshop, không dịch) — UI ghép vào `{ds}`. */
  ds?: string[];
}

export interface BaoCaoPsd {
  tenFile: string;
  rong: number;
  cao: number;
  dpi: number;
  /** Số lớp đã vào tài liệu. */
  soLop: number;
  soNhom: number;
  /** Số bản ghi lớp bị bỏ (chỉnh màu, rỗng, không vẽ được). */
  soBo: number;
  muc: MucBaoCao[];
  /** Mili-giây: đọc cấu trúc / giải + mã hoá điểm ảnh — cho bàn đo. */
  msDoc?: number;
  msDung?: number;
}

export interface KetQuaNhapPsd {
  spec: CanvasSpec;
  doc: DesignDoc;
  baoCao: BaoCaoPsd;
}

/* ================================================================================================
 * HOÀ TRỘN
 * ============================================================================================== */

/** Khoá PSD → mode SKY (16 mode canvas 2D). Thiếu trong bảng = không hỗ trợ ⇒ Thường + báo cáo. */
export const HOA_PSD: Readonly<Record<string, BlendMode>> = {
  norm: 'normal',
  'mul ': 'multiply',
  scrn: 'screen',
  over: 'overlay',
  sLit: 'soft-light',
  dark: 'darken',
  lite: 'lighten',
  idiv: 'color-burn',
  'div ': 'color-dodge',
  hLit: 'hard-light',
  diff: 'difference',
  smud: 'exclusion',
  'hue ': 'hue',
  'sat ': 'saturation',
  colr: 'color',
  'lum ': 'luminosity',
};

/** Tên Photoshop của các khoá SKY không có — để báo cáo gọi đúng tên người dùng thấy trong Photoshop. */
export const TEN_HOA_PSD: Readonly<Record<string, string>> = {
  diss: 'Dissolve',
  lbrn: 'Linear Burn',
  lddg: 'Linear Dodge (Add)',
  vLit: 'Vivid Light',
  lLit: 'Linear Light',
  pLit: 'Pin Light',
  hMix: 'Hard Mix',
  fsub: 'Subtract',
  fdiv: 'Divide',
  dkCl: 'Darker Color',
  lgCl: 'Lighter Color',
};

/** Tên hiệu ứng lớp theo khoá bộ mô tả — đúng chữ trong hộp Layer Style của Photoshop. */
export const TEN_HIEU_UNG: Readonly<Record<string, string>> = {
  DrSh: 'Drop Shadow',
  IrSh: 'Inner Shadow',
  OrGl: 'Outer Glow',
  IrGl: 'Inner Glow',
  ebbl: 'Bevel & Emboss',
  FrFX: 'Stroke',
  SoFi: 'Color Overlay',
  GrFl: 'Gradient Overlay',
  patternFill: 'Pattern Overlay',
  ChFX: 'Satin',
  lrFX: 'Layer Style',
};

/** Tên kiểu lớp chỉnh — đúng chữ trong bảng Adjustments của Photoshop. */
export const TEN_CHINH: Readonly<Record<string, string>> = {
  levl: 'Levels',
  curv: 'Curves',
  'hue2': 'Hue/Saturation',
  'hue ': 'Hue/Saturation',
  expA: 'Exposure',
  grdm: 'Gradient Map',
  brit: 'Brightness/Contrast',
  blnc: 'Color Balance',
  nvrt: 'Invert',
  thrs: 'Threshold',
  post: 'Posterize',
  mixr: 'Channel Mixer',
  selc: 'Selective Color',
  blwh: 'Black & White',
  phfl: 'Photo Filter',
  vibA: 'Vibrance',
  clrL: 'Color Lookup',
};

const trim = (k: string): string => k.trim() || k;

/* ================================================================================================
 * CÂY TẠM
 * ============================================================================================== */

interface NhomTam {
  bg: BanGhiPsd | null;
  con: NutTam[];
}
type NutTam = { loai: 'lop'; bg: BanGhiPsd } | { loai: 'nhom'; tam: NhomTam };

/** Dựng cây từ dãy bản ghi (dưới → trên): dấu đóng mở một thư mục, bản ghi thư mục khép nó. */
export function dungCayPsd(lop: readonly BanGhiPsd[]): NutTam[] {
  const goc: NhomTam = { bg: null, con: [] };
  const ngan: NhomTam[] = [goc];
  for (const bg of lop) {
    if (bg.laDauDong) {
      ngan.push({ bg: null, con: [] });
    } else if (bg.laNhom) {
      const tam = ngan.length > 1 ? (ngan.pop() as NhomTam) : { bg: null, con: [] };
      tam.bg = bg;
      ngan[ngan.length - 1].con.push({ loai: 'nhom', tam });
    } else {
      ngan[ngan.length - 1].con.push({ loai: 'lop', bg });
    }
  }
  /* File hỏng: dấu đóng không có thư mục khép ⇒ trải con của nó ra cha (không mất lớp nào). */
  while (ngan.length > 1) {
    const tam = ngan.pop() as NhomTam;
    ngan[ngan.length - 1].con.push(...tam.con);
  }
  return goc.con;
}

/* ================================================================================================
 * CHUYỂN
 * ============================================================================================== */

export interface TuyChonNhap {
  tenFile: string;
  /** Tiến độ theo bản ghi lớp. */
  tienDo?: (xong: number, tong: number) => void;
}

export async function psdSangDesign(t: TaiLieuPsd, ve: BoVePsd, tc: TuyChonNhap): Promise<KetQuaNhapPsd> {
  const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
  const W = t.rong;
  const H = t.cao;
  const muc: MucBaoCao[] = [];
  const bao = (bg: BanGhiPsd | null, ma: MaBaoCao, ts?: MucBaoCao['ts'], ds?: string[]): void => {
    muc.push({ lop: bg ? bg.ten : '', stt: bg ? bg.stt : -1, ma, ...(ts ? { ts } : {}), ...(ds ? { ds } : {}) });
  };
  if (t.icc && !/srgb/i.test(t.icc)) bao(null, 'icc', { ten: t.icc });

  let soLop = 0;
  let soNhom = 0;
  let soBo = 0;
  const tongLop = t.lop.filter((b) => !b.laNhom && !b.laDauDong).length;
  let daXong = 0;
  /** id lớp SKY ↔ bản ghi — cho bước kiểm clipping. */
  const idTheoStt = new Map<number, string>();

  const daTaoBlob: string[] = [];
  const veTheoDoi: BoVePsd = {
    ...ve,
    anh: async (rgba, w, h) => {
      const src = await ve.anh(rgba, w, h);
      if (src.startsWith('blob:')) daTaoBlob.push(src);
      return src;
    },
  };

  /* ── File phẳng: một lớp từ ảnh ghép ── */
  const coLop = t.coVungLop && t.lop.some((b) => !b.laNhom && !b.laDauDong);
  let cay: NutCay[] = [];
  try {
    if (!coLop) {
      const rgba = await giaiAnhGhep(t);
      if (rgba) {
        const src = await veTheoDoi.anh(rgba, W, H);
        const l = lopAnh(src, { x: 0, y: 0, w: W, h: H }, W, H, tenGoc(tc.tenFile));
        cay = [{ loai: 'lop', id: l.id, layer: l }];
        soLop = 1;
        bao(null, 'phang');
      }
    } else {
      const tam = dungCayPsd(t.lop);
      const di = async (ds: readonly NutTam[], heSo: number): Promise<NutCay[]> => {
        const ra: NutCay[] = [];
        for (const n of ds) {
          if (n.loai === 'nhom') {
            const bg = n.tam.bg as BanGhiPsd;
            if (bg.hoa !== 'pass' && bg.hoa !== 'norm') bao(bg, 'hoaNhom', { ten: TEN_HOA_PSD[bg.hoa] ?? trim(bg.hoa) });
            if (bg.doMo < 255) bao(bg, 'doMoNhom', { pt: Math.round((bg.doMo / 255) * 100) });
            if (bg.matNa || (bg.matNaVector && !bg.matNaVector.tat)) bao(bg, 'matNaNhom');
            if (bg.hieuUng.length) bao(bg, 'hieuUng', undefined, bg.hieuUng.map((k) => TEN_HIEU_UNG[k] ?? k));
            const g: DesignGroup = { id: nextGroupId(), name: bg.ten, collapsed: bg.nhomDong };
            if (!bg.hien) g.visible = false;
            if (bg.khoa.tatCa) g.locked = true;
            const con = await di(n.tam.con, heSo * (bg.doMo / 255));
            if (con.length) {
              soNhom += 1;
              ra.push({ loai: 'nhom', id: g.id, nhom: g, con });
            }
            continue;
          }
          const bg = n.bg;
          const l = await motLop(t, bg, veTheoDoi, heSo, bao);
          daXong += 1;
          tc.tienDo?.(daXong, tongLop);
          if (!l) {
            soBo += 1;
            continue;
          }
          idTheoStt.set(bg.stt, l.id);
          soLop += 1;
          ra.push({ loai: 'lop', id: l.id, layer: l });
        }
        return ra;
      };
      cay = await di(tam, 1);

      /* Clipping: nền theo Photoshop = anh em gần nhất phía DƯỚI không bị cắt, CÙNG thư mục. Nền của SKY =
         `clipBaseOf` trên mảng phẳng. Hai câu trả lời phải là MỘT lớp; khác (nền là thư mục, lớp rỗng, lớp chỉnh
         đã bỏ, hay lớp bị cắt đứng đáy thư mục) ⇒ bỏ cắt + báo cáo. */
      const nenPsd = new Map<string, number | null>();
      const xetCat = (ds: readonly NutTam[]): void => {
        let nen: BanGhiPsd | null = null;
        for (const n of ds) {
          if (n.loai === 'nhom') {
            xetCat(n.tam.con);
            nen = n.tam.bg;
            continue;
          }
          const id = idTheoStt.get(n.bg.stt);
          if (n.bg.cat) {
            if (id) nenPsd.set(id, nen ? nen.stt : null);
          } else {
            nen = n.bg;
          }
        }
      };
      xetCat(tam);
      if (nenPsd.size) {
        const tamDoc = apCay({ layers: [] }, cay);
        const sai = new Set<string>();
        const khongNen = new Set<string>();
        for (const [id, sttNen] of nenPsd) {
          const nenSky = clipBaseOf(tamDoc.layers, id);
          const muonId = sttNen === null ? undefined : idTheoStt.get(sttNen);
          if (!nenSky || !muonId || nenSky.id !== muonId) sai.add(id);
          /* Không có nền nào phía dưới trong thư mục: Photoshop vẽ lớp như thường — bỏ cờ, KHÔNG phải mất mát. */
          if (sttNen === null) khongNen.add(id);
        }
        /* Nền cắt HỢP LỆ mà độ mờ < 100%: Photoshop áp độ mờ của nền cho CẢ nhóm cắt; SKY vẽ mặt nạ cắt đặc (bản
           mặt nạ không mang độ mờ) nên lớp bị cắt giữ độ mờ riêng — nói ra, một lần cho mỗi nền. */
        const nenDaBao = new Set<number>();
        for (const [id, sttNen] of nenPsd) {
          if (sai.has(id) || sttNen === null || nenDaBao.has(sttNen)) continue;
          const nen = t.lop[sttNen];
          if (nen.doMo < 255) {
            nenDaBao.add(sttNen);
            bao(nen, 'catDoMo', { pt: Math.round((nen.doMo / 255) * 100) });
          }
        }
        if (sai.size) {
          const bgTheoId = new Map([...idTheoStt].map(([stt, id]) => [id, t.lop[stt]]));
          const sua = (ds: NutCay[]): NutCay[] =>
            ds.map((n) => {
              if (n.loai === 'nhom') return { ...n, con: sua(n.con) };
              if (!sai.has(n.id)) return n;
              if (!khongNen.has(n.id)) bao(bgTheoId.get(n.id) ?? null, 'cat');
              return { ...n, layer: { ...n.layer, clipped: false } };
            });
          cay = sua(cay);
        }
      }
    }

    const doc = apCay({ layers: [] }, cay);
    if (!doc.layers.length) bao(null, 'trong');
    const t1 = typeof performance !== 'undefined' ? performance.now() : 0;
    return {
      spec: { w: W, h: H, background: { type: 'transparent' } },
      doc,
      baoCao: { tenFile: tc.tenFile, rong: W, cao: H, dpi: t.dpi, soLop, soNhom, soBo, muc, msDung: Math.round(t1 - t0) },
    };
  } catch (err) {
    if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
      for (const u of daTaoBlob) URL.revokeObjectURL(u);
    }
    throw err;
  }
}

function tenGoc(tenFile: string): string {
  return tenFile.replace(/\.psd$/i, '') || 'PSD';
}

/** Lớp ảnh SKY phủ đúng hộp `hop` (px khung `W×H`). */
function lopAnh(src: string, hop: HopPsd, W: number, H: number, ten: string): ImageLayer {
  const cx = hop.x + hop.w / 2;
  const cy = hop.y + hop.h / 2;
  return {
    ...makeImage(src, hop.w / hop.h),
    name: ten,
    radius: 0,
    size: Math.max(hop.w, hop.h) / Math.min(W, H),
    ...placeAt(cx, cy, W, H),
    catTheoHinh: true,
  };
}

type Bao = (bg: BanGhiPsd | null, ma: MaBaoCao, ts?: MucBaoCao['ts'], ds?: string[]) => void;

/**
 * Một bản ghi lớp (không thư mục) → lớp ảnh SKY, hoặc `null` khi bỏ (đã báo cáo). Kênh HỎNG của MỘT lớp (`LoiPsd`
 * lúc giải) chỉ bỏ lớp ấy + báo `hongLop` — không vứt cả mẫu 40 lớp vì một lớp (đo 24/09: ImageIO của macOS ghi
 * hỏng kênh lớp khi một hàng PackBits chỉ còn 2 byte; ảnh ghép cùng file vẫn lành).
 */
async function motLop(t: TaiLieuPsd, bg: BanGhiPsd, ve: BoVePsd, heSo: number, bao: Bao): Promise<DesignLayer | null> {
  try {
    return await motLopTho(t, bg, ve, heSo, bao);
  } catch (e) {
    if (!(e instanceof LoiPsd)) throw e;
    bao(bg, 'hongLop');
    return null;
  }
}

async function motLopTho(t: TaiLieuPsd, bg: BanGhiPsd, ve: BoVePsd, heSo: number, bao: Bao): Promise<DesignLayer | null> {
  const W = t.rong;
  const H = t.cao;
  if (bg.loai === 'chinh') {
    bao(bg, 'chinh', { kieu: TEN_CHINH[bg.khoaChinh ?? ''] ?? trim(bg.khoaChinh ?? '?') });
    return null;
  }

  /* ── Điểm ảnh + hộp ── */
  let rgba: Uint8ClampedArray | null = null;
  let hop: HopPsd = bg.hop;
  /** Đường vector đã «nướng» vào điểm ảnh (lớp tô) — không lặp lại ở mặt nạ. */
  let vectorDaNuong = false;
  const vec = bg.matNaVector && !bg.matNaVector.tat ? bg.matNaVector : null;

  if ((bg.loai === 'to' || bg.loai === 'vector') && bg.kieuTo === 'mau' && bg.mauTo) {
    /* Tô màu đặc: vẽ LẠI từ màu (+ đường) — không tin điểm ảnh lưu kèm (có file lưu rỗng, có file đã cắt). */
    if (vec && ve.duong) {
      const hb = vec.dao ? { x: 0, y: 0, w: W, h: H } : hopDuong(vec);
      const hc = hb ? giao(hb, { x: 0, y: 0, w: W, h: H }) : null;
      if (!hc) {
        bao(bg, 'rong');
        return null;
      }
      const phu = ve.duong(vec, hc);
      rgba = toMau(bg.mauTo, hc.w, hc.h, phu, vec.dao);
      hop = hc;
      vectorDaNuong = true;
      bao(bg, 'vector');
      if (bg.vienVector) bao(bg, 'vienVector');
    } else if (vec) {
      // Không bộ vẽ đường: dùng điểm ảnh của file nếu có.
      rgba = await giaiDiemAnh(t, bg);
      if (rgba) bao(bg, 'vector');
    } else {
      hop = { x: 0, y: 0, w: W, h: H };
      rgba = toMau(bg.mauTo, W, H, null, false);
      bao(bg, 'toMau');
    }
  } else {
    rgba = await giaiDiemAnh(t, bg);
    if (rgba) {
      if (bg.loai === 'chu') {
        if (bg.chu) bao(bg, 'chu', { chu: bg.chu.length > 160 ? `${bg.chu.slice(0, 160)}…` : bg.chu });
        else bao(bg, 'chuKhongDoc');
      } else if (bg.loai === 'thongminh') {
        bao(bg, 'thongminh');
      } else if (bg.loai === 'to' || bg.loai === 'vector') {
        bao(bg, bg.loai === 'vector' ? 'vector' : 'toAnh');
      }
    } else if (bg.loai === 'to' || bg.loai === 'vector') {
      bao(bg, 'toBo');
      return null;
    }
  }
  if (!rgba || hop.w <= 0 || hop.h <= 0) {
    bao(bg, 'rong');
    return null;
  }
  const daChuyen = new Set(bg.thamSoHieuUng?.daChuyen ?? []);
  const biBo = bg.hieuUng.filter((k) => !daChuyen.has(k));
  if (biBo.length) bao(bg, 'hieuUng', undefined, biBo.map((k) => TEN_HIEU_UNG[k] ?? k));

  /* ── Mặt nạ: người dùng × vector (nếu chưa nướng) → MỘT mặt nạ HM-RT-29 phủ đúng hộp lớp ── */
  let mask: LayerMask | undefined;
  const nguoiDung = bg.matNa;
  const coVector = vec && !vectorDaNuong;
  if (nguoiDung || coVector) {
    const n = hop.w * hop.h;
    const phu = new Uint8Array(n).fill(255);
    let batMatNa = false;
    let tatHet = true;
    if (nguoiDung) {
      const xam = await giaiMatNa(t, bg);
      const m = nguoiDung.hop;
      for (let y = 0; y < hop.h; y++) {
        const py = hop.y + y - m.y;
        for (let x = 0; x < hop.w; x++) {
          const px = hop.x + x - m.x;
          const v = xam && px >= 0 && py >= 0 && px < m.w && py < m.h ? xam[py * m.w + px] : nguoiDung.macDinh;
          phu[y * hop.w + x] = v;
        }
      }
      batMatNa = true;
      if (!nguoiDung.tat) tatHet = false;
    }
    if (coVector && vec) {
      if (ve.duong) {
        const cv = ve.duong(vec, hop);
        for (let i = 0; i < n; i++) {
          const v = vec.dao ? 255 - cv[i] : cv[i];
          phu[i] = Math.round((phu[i] * v) / 255);
        }
        batMatNa = true;
        tatHet = false;
        bao(bg, 'matNaVector');
      } else {
        bao(bg, 'matNaVectorBo');
      }
    }
    if (batMatNa) {
      mask = { on: !tatHet, nen: 'an', dao: false, net: [], anh: await ve.matNa(phu, hop.w, hop.h) };
    }
  }

  /* ── Hoà trộn ── */
  let blend: BlendMode = 'normal';
  const hoa = HOA_PSD[bg.hoa];
  if (hoa) blend = hoa;
  else if (bg.hoa !== 'pass') bao(bg, 'hoa', { ten: TEN_HOA_PSD[bg.hoa] ?? trim(bg.hoa) });

  const src = await ve.anh(rgba, hop.w, hop.h);
  const l: ImageLayer = {
    ...lopAnh(src, hop, W, H, bg.ten),
    opacity: Math.min(1, Math.max(0, (bg.doMo / 255) * heSo)),
    blend,
    visible: bg.hien,
    locked: bg.khoa.tatCa,
  };
  if (bg.doDac < 255) l.fillOpacity = bg.doDac / 255;
  if (bg.khoa.viTri) l.lockPos = true;
  if (bg.khoa.diemAnh) l.lockPx = true;
  if (bg.cat) l.clipped = true;
  if (mask) l.mask = mask;
  if (bg.thamSoHieuUng) apHieuUngPsd(l, bg.thamSoHieuUng);
  return l;
}

function rgbHex([r, g, b]: [number, number, number]): string {
  const hex = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return `#${hex(r)}${hex(g)}${hex(b)}`;
}

function bongDxDy(goc: number, khoangCach: number): { dx: number; dy: number } {
  const rad = (goc * Math.PI) / 180;
  const kep = (v: number) => Math.round(Math.max(-120, Math.min(120, v)) * 10) / 10;
  return { dx: kep(-Math.cos(rad) * khoangCach), dy: kep(Math.sin(rad) * khoangCach) };
}

function lamTronPx(v: number, min: number, max: number): number {
  return Math.round(Math.max(min, Math.min(max, v)) * 10) / 10;
}

/** Ánh xạ tham số hiệu ứng đọc từ `lfx2`/`lmfx` vào khối `fx` sống của lớp SKY Design. */
function apHieuUngPsd(layer: ImageLayer, ts: ThamSoHieuUngPsd): void {
  const fx = layer.fx;
  if (ts.bongDo) {
    const { dx, dy } = bongDxDy(ts.bongDo.goc, ts.bongDo.khoangCach);
    fx.shadow = {
      on: true,
      color: rgbHex(ts.bongDo.mau),
      dx,
      dy,
      blur: lamTronPx(ts.bongDo.nhoe, 0, 160),
      opacity: Math.round(Math.max(0, Math.min(1, ts.bongDo.doMo)) * 1000) / 1000,
    };
  }
  if (ts.quangNgoai) {
    fx.glow = makeGlow({
      on: true,
      color: rgbHex(ts.quangNgoai.mau),
      blur: lamTronPx(ts.quangNgoai.nhoe, 0, 160),
      opacity: Math.round(Math.max(0, Math.min(1, ts.quangNgoai.doMo)) * 1000) / 1000,
    });
  }
  if (ts.vien) {
    fx.alphaStroke = makeAlphaStroke({
      on: true,
      color: rgbHex(ts.vien.mau),
      width: lamTronPx(ts.vien.day, 1, 120),
      pos: ts.vien.viTri,
      opacity: Math.round(Math.max(0, Math.min(1, ts.vien.doMo)) * 1000) / 1000,
    });
  }
  if (ts.bongTrong) {
    const { dx, dy } = bongDxDy(ts.bongTrong.goc, ts.bongTrong.khoangCach);
    fx.innerShadow = makeInnerShadow({
      on: true,
      color: rgbHex(ts.bongTrong.mau),
      dx,
      dy,
      blur: lamTronPx(ts.bongTrong.nhoe, 0, 120),
      opacity: Math.round(Math.max(0, Math.min(1, ts.bongTrong.doMo)) * 1000) / 1000,
    });
  }
  if (ts.phuMau) {
    fx.overlay = makeColorOverlay({
      on: true,
      color: rgbHex(ts.phuMau.mau),
      opacity: Math.round(Math.max(0, Math.min(1, ts.phuMau.doMo)) * 1000) / 1000,
    });
  }
  if (ts.vatNoi) {
    fx.bevel = makeBevel({
      on: true,
      size: lamTronPx(ts.vatNoi.co, 1, 100),
      angle: ((Math.round(ts.vatNoi.goc) % 360) + 360) % 360,
      depth: Math.round(Math.max(0.05, Math.min(1, ts.vatNoi.doSau)) * 1000) / 1000,
    });
  }
}

function giao(a: HopPsd, b: HopPsd): HopPsd | null {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  const x1 = Math.min(a.x + a.w, b.x + b.w);
  const y1 = Math.min(a.y + a.h, b.y + b.h);
  return x1 > x && y1 > y ? { x, y, w: x1 - x, h: y1 - y } : null;
}

/** RGBA màu đặc; `phu` (tuỳ chọn) là alpha theo điểm (đảo khi `dao`). */
function toMau(mau: [number, number, number], w: number, h: number, phu: Uint8Array | null, dao: boolean): Uint8ClampedArray {
  const n = w * h;
  const out = new Uint8ClampedArray(n * 4);
  for (let i = 0; i < n; i++) {
    out[4 * i] = mau[0];
    out[4 * i + 1] = mau[1];
    out[4 * i + 2] = mau[2];
    out[4 * i + 3] = phu ? (dao ? 255 - phu[i] : phu[i]) : 255;
  }
  return out;
}
