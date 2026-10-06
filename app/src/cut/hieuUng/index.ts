/**
 * SỔ HIỆU ỨNG VIDEO MỚI — nơi DUY NHẤT mọi đường của app hỏi «clip này mang hiệu ứng hình mới nào,
 * tham số gì» (HM-KT-07 Pha A). Kiểu và phép chuẩn hoá ở `kieu.ts`.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * MỘT PHÉP, SÁU KHÁCH — cùng nếp `chinhMauCuaClip`, chỉ là cho cả họ hiệu ứng mới một lần
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * `hieuUngCuaClip` là câu trả lời duy nhất cho: con dấu ô 23 (`conDauHieuUng`), `segmentNeedsReencode`,
 * `resolveClipAddIns` (dựng `ClipAddIns.hieuUng`), lớp xem thử (`thongSoXemThu`), bảng thuộc tính và
 * bộ đọc file dự án (`docHieuUngClip`). Không khách nào tự hỏi «núm nào coi như tắt» — bản khai trả
 * lời (`laIdentity`), sổ này hỏi hộ.
 *
 * THỨ TỰ TRONG ĐỒ THỊ = `bac` tăng dần, đọc từ sổ chứ không từ thứ tự khoá trong object của clip
 * (thứ tự khoá JSON không được đổi file ra lẫn con dấu).
 *
 * VỊ TRÍ CỦA CẢ KHE trong chuỗi lọc (`docs/WS-FAST-CUT-XUAT.md` §1, quyết định 17): SAU
 * `lut3d` của clip và SAU mọi lớp hiệu chỉnh, TRƯỚC biến đổi video chính / mặt nạ / phụ đề / chữ /
 * logo. Hiệu ứng hình là bước HOÀN THIỆN của hình đã chấm màu; đặt sau chữ là tối góc luôn logo studio.
 *
 * File này THUẦN (không DOM, không store) — gate chạy nó dưới Node. KHÔNG import
 * `engine/ffmpegArgs.ts` (người gọi đưa `num` vào) và KHÔNG import chạy thật `../types` (chỉ `import
 * type`), để `types.ts` và `core/fingerprint.ts` gọi được sổ này mà không mở vòng import.
 */
import type { VideoSegment } from '../types';
import {
  ID_HIEU_UNG_HOP_LE,
  giaTriDayDu,
  giaTriLuu,
  type DinhNghiaHieuUng,
  type GiaTriHieuUng,
  type HieuUngAddIn,
  type HieuUngClip,
  type NguCanhFfmpeg,
  type ShaderXemThu,
} from './kieu';
import { HAT_PHIM } from './hatPhim';
import { HALATION, QUANG_SANG } from './quang';
import { TOI_GOC } from './toiGoc';

export type {
  BangTraXemThu,
  DinhNghiaHieuUng,
  GiaTriHieuUng,
  HieuUngAddIn,
  HieuUngClip,
  LuotPhuXemThu,
  NguCanhFfmpeg,
  NguCanhXemThu,
  ShaderXemThu,
  ThamSoHieuUng,
} from './kieu';
export { conDauTheoThamSo, giaTriDayDu, giaTriLuu, giaTriMacDinh, kiemDinhNghia } from './kieu';

/**
 * BẢNG BẬC — mỗi hiệu ứng khai `bac` trong ĐÚNG MỘT dải. Dải chạy trước có số nhỏ hơn. Chép từ
 * `docs/WS-FAST-CUT-XUAT.md` §1 (khe «hiệu ứng hình»); đổi bảng ở đây thì đổi cả sổ ấy. Gate
 * `check:cut:hieuung` đỏ khi một bậc rơi ngoài mọi dải hay hai hiệu ứng trùng bậc.
 */
export const DAI_BAC: readonly { readonly ten: string; readonly tu: number; readonly den: number; readonly lyDo: string }[] = [
  {
    ten: 'anhSang',
    tu: 100,
    den: 199,
    lyDo: 'quầng / glow / halation đọc vùng SÁNG của hình đã chấm màu — đứng đầu khe, trước khi tối góc kéo mép xuống (quầng của đèn tiệc ở mép khung không bị tối góc nuốt trước khi kịp loang).',
  },
  {
    ten: 'khung',
    tu: 200,
    den: 299,
    lyDo: 'tối góc / viền: nhân theo VỊ TRÍ trên khung, lên hình đã có ánh sáng — chiều của máy quay (ống kính tối góc cả quầng sáng lọt vào nó).',
  },
  {
    ten: 'hat',
    tu: 300,
    den: 399,
    lyDo: 'hạt phim: lớp CUỐI — hạt bạc nằm trên mọi phép tông; đặt trước tối góc là hạt ở mép bị kéo tối theo và nhìn như bẩn chứ không như phim.',
  },
];

/**
 * HIỆU ỨNG CÓ SẴN trong app. Thêm một hiệu ứng = một file trong thư mục này + MỘT dòng ở đây + ca
 * fixture ở `app/scripts/cut/fixtures/hieu_ung.json` (+ nhãn trong `i18n.cut.ts`). Gate vẫn đăng ký thêm
 * hiệu ứng THỬ (`app/scripts/cut/hieuUngThu.ts`) — mẫu đủ phần, đi hết đường ống độc lập với hiệu ứng thật.
 *
 * HM-FC-12: lát 1 tối góc (công thức Retouch) + hạt phim · lát 2 quầng sáng + halation.
 */
const HIEU_UNG_CO_SAN: readonly DinhNghiaHieuUng[] = [QUANG_SANG, HALATION, TOI_GOC, HAT_PHIM];

const soDangKy = new Map<string, DinhNghiaHieuUng>();
let theoBac: readonly DinhNghiaHieuUng[] = [];
const KHONG: readonly HieuUngAddIn[] = Object.freeze([]);

/**
 * Đăng ký một bản khai. App gọi đúng một lần cho mỗi hiệu ứng có sẵn (ngay dưới); gate gọi thêm với
 * hiệu ứng THỬ. Trùng id là lỗi của NGƯỜI VIẾT MÃ ⇒ ném (không phải dữ liệu người dùng).
 */
export function dangKyHieuUng(dn: DinhNghiaHieuUng): void {
  if (soDangKy.has(dn.id)) throw new Error(`hieuUng: id «${dn.id}» đã đăng ký`);
  soDangKy.set(dn.id, dn);
  theoBac = [...soDangKy.values()].sort((a, b) => a.bac - b.bac);
}
for (const dn of HIEU_UNG_CO_SAN) dangKyHieuUng(dn);

/** Mọi hiệu ứng đã đăng ký, theo `bac` tăng dần (= thứ tự trong filtergraph và trong bảng thuộc tính). */
export function soHieuUng(): readonly DinhNghiaHieuUng[] {
  return theoBac;
}

export function dinhNghiaHieuUng(id: string): DinhNghiaHieuUng | undefined {
  return soDangKy.get(id);
}

/**
 * HIỆU ỨNG MÀ CLIP NÀY THẬT SỰ MANG: id có trong sổ, tham số đã chuẩn hoá, bỏ mọi hiệu ứng ở identity,
 * theo `bac`. Rỗng ⇒ clip giữ `-c copy`, con dấu ô 23 rỗng, lớp xem thử không mount. Đường nóng: clip
 * không có trường (mọi clip hôm nay) trả ngay một mảng hằng, không cấp phát.
 */
export function hieuUngCuaClip(clip: Pick<VideoSegment, 'hieuUng'> | null | undefined): readonly HieuUngAddIn[] {
  const hu = clip?.hieuUng;
  if (!hu || theoBac.length === 0) return KHONG;
  const ra: HieuUngAddIn[] = [];
  for (const dn of theoBac) {
    const raw = hu[dn.id];
    if (!raw) continue;
    const p = giaTriDayDu(dn, raw);
    if (!dn.laIdentity(p)) ra.push({ id: dn.id, p });
  }
  return ra.length > 0 ? ra : KHONG;
}

/**
 * Cùng câu hỏi, cho một danh sách ĐÃ nằm trong `ClipAddIns` (sổ phiên, lô cũ): chuẩn hoá lại, bỏ id lạ
 * và identity, sắp theo `bac`. `planAddIns` hỏi hàm này trước cửa `return null` — KHÔNG NÉM.
 */
export function hieuUngDungDuoc(ds: readonly HieuUngAddIn[] | null | undefined): readonly HieuUngAddIn[] {
  if (!ds || ds.length === 0) return KHONG;
  const ra: HieuUngAddIn[] = [];
  for (const dn of theoBac) {
    const hu = ds.find((x) => x.id === dn.id);
    if (!hu) continue;
    const p = giaTriDayDu(dn, hu.p);
    if (!dn.laIdentity(p)) ra.push({ id: dn.id, p });
  }
  return ra.length > 0 ? ra : KHONG;
}

/**
 * Ô 23 CỦA CON DẤU CLIP (`core/fingerprint.ts`): `tenConDau:mẩu` của từng hiệu ứng, nối bằng `;`. RỖNG khi
 * clip không mang hiệu ứng nào (luật K15 — clip của mọi dự án cũ cho đúng chuỗi rỗng).
 */
export function conDauHieuUng(clip: Pick<VideoSegment, 'hieuUng'>): string {
  const ds = hieuUngCuaClip(clip);
  if (ds.length === 0) return '';
  return ds.map(({ id, p }) => {
    const dn = soDangKy.get(id) as DinhNghiaHieuUng;
    return `${dn.tenConDau}:${dn.oConDau(p)}`;
  }).join(';');
}

/**
 * Tiền tố nhãn của MỘT lần áp: `hu<lần áp>_<thứ tự trong lần áp>`. `lanAp` = 0 cho hiệu ứng của CLIP;
 * lớp hiệu chỉnh (pha sau) dùng số khác ⇒ cùng một hiệu ứng áp hai lần trong một đồ thị không đụng nhãn.
 */
export function tienToNhan(lanAp: number, thuTu: number): string {
  return `hu${lanAp}_${thuTu}`;
}

/**
 * MẮT LỌC của cả khe hiệu ứng cho `planAddIns`: từ `[vao]`, qua từng hiệu ứng theo `bac`, tới nhãn trả
 * về. Danh sách rỗng ⇒ không chain nào, nhãn = `vao` (người gọi không đổi nhãn). `so` = `num` của
 * `engine/ffmpegArgs.ts`. `cao` = chiều cao khung (px) — `NguCanhFfmpeg.cao`; mặc định 1080 cho gate và
 * fixture (mốc «k · H/1080» của các bản khai là 1).
 */
export function chuoiHieuUng(
  ds: readonly HieuUngAddIn[],
  vao: string,
  so: (v: number) => string,
  lanAp = 0,
  cao = 1080,
): { chains: string[]; nhan: string } {
  const dung = hieuUngDungDuoc(ds);
  const chains: string[] = [];
  let nhan = vao;
  dung.forEach(({ id, p }, i) => {
    const dn = soDangKy.get(id) as DinhNghiaHieuUng;
    const tien = tienToNhan(lanAp, i);
    const ctx: NguCanhFfmpeg = { vao: nhan, ra: tien, nhan: (ten) => `${tien}_${ten}`, so, cao };
    const cum = dn.ffmpeg(p, ctx);
    if (cum.length === 0) return;
    chains.push(...cum);
    nhan = tien;
  });
  return { chains, nhan };
}

/** Một hiệu ứng lớp xem thử VẼ ĐƯỢC: bản khai + tham số chuẩn hoá + shader. */
export interface HieuUngVeDuoc {
  readonly dn: DinhNghiaHieuUng;
  readonly p: GiaTriHieuUng;
  readonly shader: ShaderXemThu;
}

/** Phần xem thử vẽ được của một danh sách — bỏ hiệu ứng `'chua-ve-duoc'` (bảng thuộc tính nói ra). */
export function hieuUngVeDuoc(ds: readonly HieuUngAddIn[] | null | undefined): HieuUngVeDuoc[] {
  return hieuUngDungDuoc(ds).flatMap(({ id, p }) => {
    const dn = soDangKy.get(id) as DinhNghiaHieuUng;
    return dn.xemThu === 'chua-ve-duoc' ? [] : [{ dn, p, shader: dn.xemThu }];
  });
}

/**
 * BỘ ĐỌC FILE DỰ ÁN cho `VideoSegment.hieuUng`. Id đã biết: chuẩn hoá qua CHÍNH `giaTriDayDu` rồi chỉ
 * giữ núm khác mặc định (ở identity ⇒ bỏ hẳn id). Id lạ (bản cài mới hơn): GIỮ, chỉ lọc số hữu hạn —
 * không dựng gì, không vào con dấu, nhưng lưu lại y nguyên. Rỗng ⇒ `undefined` (không đẻ khoá rác).
 */
export function docHieuUngClip(raw: unknown): HieuUngClip | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const ra: Record<string, Readonly<Record<string, number>>> = {};
  for (const [id, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!v || typeof v !== 'object' || Array.isArray(v) || !ID_HIEU_UNG_HOP_LE.test(id)) continue;
    const dn = soDangKy.get(id);
    if (dn) {
      const luu = giaTriLuu(dn, giaTriDayDu(dn, v));
      if (luu) ra[id] = luu;
      continue;
    }
    const sach = Object.fromEntries(
      Object.entries(v as Record<string, unknown>).filter(([, x]) => typeof x === 'number' && Number.isFinite(x)),
    ) as Record<string, number>;
    if (Object.keys(sach).length > 0) ra[id] = sach;
  }
  return Object.keys(ra).length > 0 ? ra : undefined;
}

/**
 * ĐẶT MỘT NÚM (bảng thuộc tính → `updateSegment`). Trả map MỚI, hay `null` khi không còn gì: kéo núm
 * về mặc định phải cho CÙNG trạng thái với chưa từng đụng (con dấu ô 23 rỗng, file dự án không khoá
 * rác). Id lạ trong map giữ nguyên.
 */
export function datNumHieuUng(
  hu: HieuUngClip | null | undefined,
  id: string,
  khoa: string,
  gia: number,
): HieuUngClip | null {
  const dn = soDangKy.get(id);
  if (!dn) return hu && Object.keys(hu).length > 0 ? hu : null;
  const luu = giaTriLuu(dn, giaTriDayDu(dn, { ...(hu?.[id] ?? {}), [khoa]: gia }));
  const conLai = Object.fromEntries(Object.entries(hu ?? {}).filter(([k]) => k !== id));
  const moi = luu ? { ...conLai, [id]: luu } : conLai;
  return Object.keys(moi).length > 0 ? moi : null;
}

/** Bỏ MỘT hiệu ứng khỏi clip (nút «đặt lại» của nhóm con). `null` khi không còn gì. */
export function boHieuUng(hu: HieuUngClip | null | undefined, id: string): HieuUngClip | null {
  const moi = Object.fromEntries(Object.entries(hu ?? {}).filter(([k]) => k !== id));
  return Object.keys(moi).length > 0 ? moi : null;
}
