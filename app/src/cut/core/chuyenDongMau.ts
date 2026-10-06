/**
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * CHUYỂN ĐỘNG DỰNG SẴN CHO LỚP PHỦ — Vào · Ra · Lặp (HM-FC-10)
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * Tên dâu rể «nảy» vào, ngày cưới «trôi lên», logo studio «thở» suốt đoạn — bằng một cú chọn thay vì
 * đặt tay sáu mốc trên ba kênh.
 *
 * ÁP PRESET = GHI MỐC VÀO ĐƯỜNG CONG (quyết định 12 · cụm C14). Không có «tên preset» nào đi vào khung
 * xem hay file ra: preset chỉ là một cái máy VIẾT MỐC (`DiemMoc`) lên đúng các kênh sẵn có (x · y ·
 * xoay · co · mo). Luật «kênh đã có mốc thì đường cong là sự thật duy nhất» (`giaTriKenh`) vì thế giữ
 * nguyên — xem thử, xuất, con dấu, lát theo clip, bezier, cỡ chữ động đều đọc mốc như mọi mốc khác,
 * không một dòng nào ở `ffmpegArgs` / `VideoPlayer` phải biết preset tồn tại.
 *
 * `OverlayItem.chuyenDong` (kiểu `ChuyenDongLop` dưới đây) là BIÊN BẢN, không phải sự thật thứ hai:
 * «đã áp gì, dài bao nhiêu, cho lớp dài bao nhiêu». Nó phục vụ đúng ba việc của GIAO DIỆN — ô chọn
 * hiện đúng preset, hỏi «áp lại» khi lớp đổi độ dài, và biết kênh nào mốc do máy dựng (để dựng lại)
 * còn kênh nào người dựng đã sửa tay (để để yên). Không đi vào con dấu (không đổi một byte file ra).
 *
 * ── NỀN ────────────────────────────────────────────────────────────────────────────────────────
 * Mốc dựng từ GIÁ TRỊ TĨNH của lớp (`giaTriNen`: `positionX` · `positionY` · `rotationDeg` ·
 * `opacity` · `fontSize`/`heightPercent`). Trường tĩnh «chết» từ lúc kênh có mốc (luật 11/09), nên nó
 * giữ nguyên con số người dựng đặt trước khi áp — đúng cái nền cần. Tổ hợp: CỠ và ĐỘ MỜ NHÂN (hệ số
 * × nền), VỊ TRÍ và GÓC CỘNG (nền + độ lệch; x/y lệch theo % khung). Đặc tả gọi đây là tránh lỗi
 * «nối chung» của Concat: ở đó mọi khe đổ mốc vào CÙNG một track, hai khe chạm một kênh là mốc đan
 * nhau ra một đường không ai vẽ. Ở đây ba khe có ba CỬA SỔ rời nhau — Vào [0, a], Lặp [a, dài − b],
 * Ra [dài − b, dài] — nên không bao giờ hai khe cùng đổi một kênh ở cùng một giây.
 *
 * ── MỐC TAY THẮNG PRESET ───────────────────────────────────────────────────────────────────────
 * Kênh ĐÃ có mốc mà không phải mốc do máy dựng (mốc tay trước khi áp, hay mốc máy dựng rồi người
 * dựng sửa: đặt thêm, gỡ, đổi kiểu) ⇒ preset BỎ QUA kênh ấy, không đè. Giao diện nói kênh nào bị bỏ
 * và cho một nút «gỡ mốc tay rồi áp» (`ghiDe`). «Mốc do máy dựng» = mảng mốc TRÙNG KHÍT cái
 * `dungKenh` dựng lại từ biên bản + nền hiện tại (`kenhConNguyen`) — không cần sổ riêng nào.
 *
 * Kênh do máy dựng mà người dựng vặn núm / kéo trên sân khấu: ĐỔI NỀN rồi dựng lại (không chèn mốc
 * tay) — kéo cả tiêu đề đang «trượt vào» sang trái thì cả cú trượt đi theo (`dungLaiTheoNen`,
 * `datMocQuaNen`). Không có vế này thì một lớp có preset trượt là một lớp không kéo được.
 *
 * ── ĐỘ DÀI ĐỔI ⇒ HỎI «ÁP LẠI», KHÔNG TỰ CO ─────────────────────────────────────────────────────
 * Mốc tính từ đầu lớp. Tỉa mép phải: mốc đứng yên (cú «Ra» không còn ở cuối); tỉa mép trái: mốc dời
 * như mọi mốc (`doiGocMoc`) và biên bản dời theo (`tu`). Máy không tự co giãn — biên bản biết độ dài
 * cũ, giao diện hỏi, người dựng bấm «Áp lại» (một bước undo).
 *
 * ── NGUỒN ──────────────────────────────────────────────────────────────────────────────────────
 * Tham khảo Concat (AGPL-3.0) `src/crates/concat-project/src/animation.rs` — bảng hình dạng In/Out/
 * Combo/Loop và `animation_of` (In/Out chồng thì chia khe theo tỉ lệ; Loop lặp theo chu kỳ). VIẾT LẠI
 * theo cách SKY, không chép mã: (1) kiểu nối thuộc mốc TRÁI (SKY, `DiemMoc.kieu` là đoạn đi RA) chứ
 * không mốc đích (Concat `animate.rs`); (2) Ra = Vào chạy ngược (`guong`) — một bảng, không hai;
 * (3) Lặp nằm GIỮA Vào và Ra và số vòng làm tròn để vòng cuối KHÉP ĐÚNG nền (Concat cắt cụt vòng cuối
 * ở mép clip ⇒ nhảy); (4) biên độ chọn lại cho phim cưới (trôi 8 % thay 25 %, bồng bềnh 3 % thay 8 %,
 * lặp không đụng độ mờ — lát `enable=` của độ mờ có trần 240); (5) dáng đi dùng từ vựng SKY: `ease`
 * (smoothstep) và hai đường OpenCut «chậm dần»/«nhanh dần» (`BEZIER_DUNG_SAN`, HM-FC-09).
 */

import { chuanHoa, coMoc, giaTriTai, type DiemMoc, type DuongCong, type KenhDuongCong } from './duongCong';
import { BEZIER_DUNG_SAN, type Bz } from './bezierMoc';
import { KENH_NUNG_CHU, KENH_NUNG_HINH } from './addInCoverage';
import { coChuTinh } from './coChu';
import { CO_MAC_DINH_PHAN_TRAM } from './coKhungHinh';
import { rotationOf } from '../components/overlayStage';
import type { OverlayItem } from '../types';

/* ══════════════════════════════════════════════════════════════════════════════════════════════
   KIỂU
   ══════════════════════════════════════════════════════════════════════════════════════════════ */

/** Ba khe. Thứ tự DỰNG là vào → lặp → ra (mốc trùng giây ở mép cửa sổ: khe sau thắng). */
export type KheChuyenDong = 'vao' | 'ra' | 'lap';
export const KHE_CHUYEN_DONG: readonly KheChuyenDong[] = ['vao', 'lap', 'ra'];

/** Một khe đã chọn: tên preset (id ổn định của bảng dưới) và số giây (Lặp: giây MỖI VÒNG). */
export interface MauDaChon {
  ten: string;
  giay: number;
}

/** Biên bản chuyển động của một lớp — xem khối đầu file: KHÔNG phải sự thật của khung xem/file ra. */
export interface ChuyenDongLop {
  vao?: MauDaChon;
  ra?: MauDaChon;
  lap?: MauDaChon;
  /** Độ dài lớp (giây) lúc mốc được dựng. */
  dai: number;
  /** Giây (từ đầu lớp) nơi bố cục bắt đầu — 0 lúc dựng; tỉa mép trái dời nó như dời mốc. Vắng = 0. */
  tu?: number;
}

/** Kênh mà preset được viết lên — mọi kênh của lớp phủ trừ `amLuong` (dải nhạc). */
export type KenhMau = Exclude<KenhDuongCong, 'amLuong'>;

/**
 * DÁNG ĐI của một đoạn (thuộc mốc TRÁI của đoạn): đều · êm (smoothstep, `ease`) · chậm dần / nhanh dần
 * (hai đường bezier dựng sẵn của HM-FC-09 — đúng bốn số, nên nút «Kiểu chuyển động» cạnh mỗi thanh
 * gọi đúng tên của chúng).
 */
type DangDi = 'deu' | 'em' | 'cham' | 'nhanh';
/** Một mốc của bảng: vị trí trong cửa sổ `u` ∈ [0, 1], giá trị (hệ số với co/mo, độ lệch với x/y/xoay), dáng đi. */
type MocMau = readonly [u: number, giaTri: number, dang?: DangDi];

export interface MauChuyenDong {
  /** Khoá ổn định (lưu trong file dự án, thuộc tính DOM, gate). */
  id: string;
  /** Nhãn — KHOÁ i18n tiếng Anh (bản Việt ở `lib/i18n.cut.ts`). */
  nhan: string;
  kenh: Partial<Record<KenhMau, readonly MocMau[]>>;
}

/* ══════════════════════════════════════════════════════════════════════════════════════════════
   BẢNG — viết lại theo cách SKY (xem «NGUỒN» ở đầu file). x/y: % khung; xoay: độ; co/mo: hệ số.
   ══════════════════════════════════════════════════════════════════════════════════════════════ */

const VAO: readonly MauChuyenDong[] = [
  { id: 'hien-dan', nhan: 'Fade up', kenh: { mo: [[0, 0, 'em'], [1, 1]] } },
  { id: 'phong-vao', nhan: 'Grow in', kenh: { co: [[0, 0.5, 'cham'], [1, 1]], mo: [[0, 0, 'cham'], [1, 1]] } },
  { id: 'thu-vao', nhan: 'Shrink in', kenh: { co: [[0, 1.6, 'cham'], [1, 1]], mo: [[0, 0, 'cham'], [1, 1]] } },
  { id: 'truot-len', nhan: 'Slide in from below', kenh: { y: [[0, 60, 'cham'], [1, 0]] } },
  { id: 'truot-xuong', nhan: 'Slide in from above', kenh: { y: [[0, -60, 'cham'], [1, 0]] } },
  { id: 'truot-trai', nhan: 'Slide in from the right', kenh: { x: [[0, 60, 'cham'], [1, 0]] } },
  { id: 'truot-phai', nhan: 'Slide in from the left', kenh: { x: [[0, -60, 'cham'], [1, 0]] } },
  { id: 'troi-len', nhan: 'Rise in', kenh: { y: [[0, 8, 'cham'], [1, 0]], mo: [[0, 0, 'em'], [1, 1]] } },
  /* «Nảy» — dáng `Pop` của Concat (khác `Bounce In`): đỉnh 1,15 ở 15 % khe, về 1 ở 25 %. Đặc tả đo đúng
     hai con số ấy trên file ra (0,5 s ⇒ 0,075 s và 0,125 s) — gate `check:cut:chuyendong` khối E. */
  { id: 'nay', nhan: 'Pop in', kenh: { co: [[0, 0, 'cham'], [0.15, 1.15, 'em'], [0.25, 1]], mo: [[0, 0, 'cham'], [0.15, 1]] } },
  { id: 'bat', nhan: 'Bounce in', kenh: { co: [[0, 0.3, 'cham'], [0.6, 1.12, 'em'], [0.8, 0.96, 'em'], [1, 1]], mo: [[0, 0, 'cham'], [0.3, 1]] } },
  { id: 'roi', nhan: 'Drop in', kenh: { y: [[0, -80, 'cham'], [0.7, 5, 'em'], [1, 0]], mo: [[0, 0, 'cham'], [0.2, 1]] } },
  { id: 'xoay-vao', nhan: 'Spin in', kenh: { xoay: [[0, -180, 'cham'], [1, 0]], co: [[0, 0.3, 'cham'], [1, 1]], mo: [[0, 0, 'cham'], [1, 1]] } },
];

/**
 * RA = VÀO CHẠY NGƯỢC (`guong`) — trừ «Trôi lên tan», vì chạy ngược «trôi lên» là CHÌM xuống, còn
 * một lời chào cuối đẹp hơn khi nó bay lên rồi tan. Hướng trượt đọc theo CHUYỂN ĐỘNG: «trượt lên ra»
 * là gương của «trượt từ trên xuống» (vào từ trên đi xuống ⇒ chạy ngược là đi lên).
 */
const RA_NGUON: ReadonlyArray<{ id: string; nhan: string; guong?: string; kenh?: MauChuyenDong['kenh'] }> = [
  { id: 'mo-dan', nhan: 'Fade away', guong: 'hien-dan' },
  { id: 'thu-nho', nhan: 'Shrink away', guong: 'phong-vao' },
  { id: 'phong-ra', nhan: 'Grow away', guong: 'thu-vao' },
  { id: 'truot-len-ra', nhan: 'Slide out upward', guong: 'truot-xuong' },
  { id: 'truot-xuong-ra', nhan: 'Slide out downward', guong: 'truot-len' },
  { id: 'truot-trai-ra', nhan: 'Slide out to the left', guong: 'truot-phai' },
  { id: 'truot-phai-ra', nhan: 'Slide out to the right', guong: 'truot-trai' },
  { id: 'troi-ra', nhan: 'Rise away', kenh: { y: [[0, 0, 'nhanh'], [1, -8]], mo: [[0, 1, 'em'], [1, 0]] } },
  { id: 'nay-ra', nhan: 'Pop out', guong: 'nay' },
  { id: 'bat-ra', nhan: 'Bounce out', guong: 'bat' },
  { id: 'xoay-ra', nhan: 'Spin out', guong: 'xoay-vao' },
];

/**
 * LẶP — MỘT vòng, mở và khép ĐÚNG nền (hệ số 1 / độ lệch 0), nên vòng nối vòng không giật. Toàn `em`
 * (smoothstep gốc của ffmpeg, không trải bezier 12 khúc) — lớp dài ba phút «thở» vài chục vòng mà biểu
 * thức vẫn ngắn. KHÔNG vòng nào đụng độ mờ: độ mờ động đi lát `enable=` có trần 240 lát mỗi clip.
 */
const LAP: readonly MauChuyenDong[] = [
  { id: 'tho', nhan: 'Breathe', kenh: { co: [[0, 1, 'em'], [0.5, 1.06, 'em'], [1, 1]] } },
  { id: 'nhip', nhan: 'Pulse', kenh: { co: [[0, 1, 'em'], [0.5, 1.1, 'em'], [1, 1]] } },
  { id: 'nhip-tim', nhan: 'Heartbeat', kenh: { co: [[0, 1, 'em'], [0.15, 1.12, 'em'], [0.3, 1, 'em'], [0.45, 1.08, 'em'], [0.6, 1], [1, 1]] } },
  { id: 'bong-benh', nhan: 'Float', kenh: { y: [[0, 0, 'em'], [0.5, -3, 'em'], [1, 0]] } },
  { id: 'dung-dua', nhan: 'Sway', kenh: { x: [[0, 0, 'em'], [0.25, 2, 'em'], [0.5, 0, 'em'], [0.75, -2, 'em'], [1, 0]] } },
  { id: 'lac-lu', nhan: 'Wobble', kenh: { xoay: [[0, 0, 'em'], [0.25, 5, 'em'], [0.5, 0, 'em'], [0.75, -5, 'em'], [1, 0]] } },
];

const GUONG_DANG: Record<DangDi, DangDi> = { deu: 'deu', em: 'em', cham: 'nhanh', nhanh: 'cham' };

/**
 * CHẠY NGƯỢC một dãy mốc: u → 1 − u, dãy đảo chiều, và dáng của đoạn [i, i+1] (thuộc mốc i) chuyển
 * sang mốc TRÁI mới — tức mốc cũ i+1 — lật gương (chậm dần ↔ nhanh dần; êm và đều tự đối xứng).
 */
function chayNguoc(ds: readonly MocMau[]): MocMau[] {
  const ra: MocMau[] = [];
  for (let j = ds.length - 1; j >= 0; j -= 1) {
    const dangDoan = j > 0 ? ds[j - 1][2] : undefined;
    ra.push(dangDoan ? [1 - ds[j][0], ds[j][1], GUONG_DANG[dangDoan]] : [1 - ds[j][0], ds[j][1]]);
  }
  return ra;
}

const RA: readonly MauChuyenDong[] = RA_NGUON.map((r) => {
  if (r.kenh) return { id: r.id, nhan: r.nhan, kenh: r.kenh };
  const goc = VAO.find((v) => v.id === r.guong)!;
  const kenh: MauChuyenDong['kenh'] = {};
  for (const k of Object.keys(goc.kenh) as KenhMau[]) kenh[k] = chayNguoc(goc.kenh[k]!);
  return { id: r.id, nhan: r.nhan, kenh };
});

const BANG: Record<KheChuyenDong, readonly MauChuyenDong[]> = { vao: VAO, ra: RA, lap: LAP };

/** Giây mặc định khi mới chọn một preset (Lặp: mỗi vòng). */
export const GIAY_MAC_DINH: Readonly<Record<KheChuyenDong, number>> = { vao: 0.8, ra: 0.8, lap: 2 };
/** Dải giây — thang của giao diện và phép kẹp khi đọc file. */
export const DAI_GIAY: Readonly<Record<KheChuyenDong, readonly [number, number]>> = {
  vao: [0.1, 5],
  ra: [0.1, 5],
  lap: [0.3, 10],
};
/**
 * TRẦN MỐC CỦA KHE LẶP trên một kênh. Bậc thang biểu thức của ffmpeg chết quá ~92 khúc (trần 100 tầng
 * lồng của `libavutil/eval.c`, đo 24/09 — HM-FC-09 bẫy 1), và lát theo clip của một kênh mang tối đa
 * (mốc + 2 mốc biên) khúc. 60 mốc lặp + tối đa 4 + 4 mốc Vào/Ra + 2 biên = 70 < 89 (trần của `ease`).
 * Lớp quá dài ⇒ ÍT VÒNG HƠN, mỗi vòng dài hơn (giao diện in số vòng và giây mỗi vòng thật).
 */
export const TRAN_MOC_LAP = 60;
/** Khe Lặp ngắn hơn thế (Vào + Ra đã ăn gần hết lớp) thì không dựng — một vòng 0,1 s là một cú giật. */
const LAP_TOI_THIEU = 0.2;
/** Cỡ không xuống dưới 1 (1 % khung · 1 px@720): `scale` của ffmpeg đọc 0 là «giữ khổ vào» ⇒ lớp BUNG. */
const SAN_CO = 1;

const KENH_NHAN: ReadonlySet<KenhMau> = new Set<KenhMau>(['co', 'mo']);

/* ══════════════════════════════════════════════════════════════════════════════════════════════
   TRA BẢNG
   ══════════════════════════════════════════════════════════════════════════════════════════════ */

/** Kênh mà một HỌ lớp phủ nung được ra file — cùng tập đường xuất và con dấu hỏi (`addInCoverage`). */
export function kenhCuaHo(ho: OverlayItem['type']): readonly KenhMau[] {
  if (ho === 'text') return KENH_NUNG_CHU as readonly KenhMau[];
  if (ho === 'image' || ho === 'video') return KENH_NUNG_HINH as readonly KenhMau[];
  return [];
}

/** Preset của một khe mà HỌ này dùng được — chữ không có «xoay» (PNG vẽ sẵn nghiêng, xem `KENH_CUA`). */
export function dsMau(khe: KheChuyenDong, ho: OverlayItem['type']): readonly MauChuyenDong[] {
  const duoc = kenhCuaHo(ho);
  if (duoc.length === 0) return [];
  return BANG[khe].filter((m) => (Object.keys(m.kenh) as KenhMau[]).every((k) => duoc.includes(k)));
}

export function timMau(khe: KheChuyenDong, ten: string | undefined): MauChuyenDong | undefined {
  return ten ? BANG[khe].find((m) => m.id === ten) : undefined;
}

/* ══════════════════════════════════════════════════════════════════════════════════════════════
   NỀN
   ══════════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * GIÁ TRỊ TĨNH của một kênh — nền của preset, và là thứ mốc neo của `datMoc` mang (một hàm, hai người
 * dùng — trước HM-FC-10 nó sống riêng trong store). Chữ: cỡ = px@720 của ô «Cỡ chữ»; ảnh/B-roll: % khung.
 */
export function giaTriNen(ov: OverlayItem, kenh: KenhDuongCong): number {
  if (kenh === 'x') return ov.positionX;
  if (kenh === 'y') return ov.positionY;
  if (kenh === 'xoay') return rotationOf(ov);
  if (kenh === 'mo') return ov.opacity ?? 1;
  /* CỠ (HM-FC-33): chữ → px@720 của ô «Cỡ chữ»; ảnh/B-roll → % khung. Trước đây kênh này
     rơi xuống dòng cuối và neo mang số 1: bấm mốc cỡ ở giây 2 cho logo 30 % là logo co về 1 % ở
     giây 0 rồi lớn dần (đo 24/09 qua `datMoc`) — «ảnh đã đi mất» ngay khi chưa kéo gì. */
  if (kenh === 'co') return ov.type === 'text' ? coChuTinh(ov) : (ov.heightPercent ?? CO_MAC_DINH_PHAN_TRAM);
  return 1; // `amLuong` không sống trên lớp phủ — dải nhạc có đường riêng.
}

/** Bản vá trường tĩnh mang nền mới của một kênh. */
function vaNen(ov: OverlayItem, kenh: KenhMau, nen: number): Partial<OverlayItem> {
  if (kenh === 'x') return { positionX: nen };
  if (kenh === 'y') return { positionY: nen };
  if (kenh === 'xoay') return { rotationDeg: nen };
  if (kenh === 'mo') return { opacity: nen };
  return ov.type === 'text' ? { fontSize: nen } : { heightPercent: nen };
}

/* ══════════════════════════════════════════════════════════════════════════════════════════════
   BỐ CỤC
   ══════════════════════════════════════════════════════════════════════════════════════════════ */

const kep = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));
const tron4 = (x: number): number => Number(x.toFixed(4));

/**
 * CỬA SỔ của từng khe trong một lớp dài `dai`, tính từ `tu`. Vào [0, a], Ra [dai − b, dai]; Vào + Ra
 * dài quá lớp thì CHIA LỚP THEO TỈ LỆ hai số giây người dựng chọn (Vào 1,5 + Ra 0,5 trên lớp 1 s ⇒
 * 0,75 + 0,25). Khác Concat (`animation_of` kẹp từng khe về độ dài clip TRƯỚC khi chia ⇒ 0,67 + 0,33 —
 * tỉ lệ người dựng chọn bị méo). Lặp nằm giữa hai cửa ấy, và chỉ khi còn ≥ `LAP_TOI_THIEU`.
 */
export function cuaSoKhe(cd: ChuyenDongLop): Partial<Record<KheChuyenDong, readonly [number, number]>> {
  const dai = Math.max(0, cd.dai);
  const tu = cd.tu ?? 0;
  /* Giây KHÔNG kẹp theo `DAI_GIAY` ở đây — hai cửa vào (`apChuyenDong`, `docChuyenDong`) đã kẹp; đổi tốc
     độ B-roll co giãn biên bản ra ngoài dải và bố cục phải dựng lại ĐÚNG mốc đã co giãn. */
  let a = timMau('vao', cd.vao?.ten) ? Math.max(0, cd.vao!.giay) : 0;
  let b = timMau('ra', cd.ra?.ten) ? Math.max(0, cd.ra!.giay) : 0;
  if (a + b > dai && a + b > 0) {
    const ti = dai / (a + b);
    a *= ti;
    b *= ti;
  }
  const ra: Partial<Record<KheChuyenDong, readonly [number, number]>> = {};
  if (a > 0) ra.vao = [tu, tu + a];
  if (b > 0) ra.ra = [tu + dai - b, tu + dai];
  if (timMau('lap', cd.lap?.ten) && dai - a - b >= LAP_TOI_THIEU) ra.lap = [tu + a, tu + dai - b];
  return ra;
}

/**
 * SỐ VÒNG và giây mỗi vòng THẬT của khe Lặp: làm tròn số vòng để vòng cuối khép đúng mép khe Ra (không
 * cắt cụt giữa vòng), ít nhất một vòng, và không quá `TRAN_MOC_LAP` mốc trên kênh dày mốc nhất.
 */
export function vongLap(cd: ChuyenDongLop): { soVong: number; chuKy: number } | null {
  const cua = cuaSoKhe(cd).lap;
  const mau = timMau('lap', cd.lap?.ten);
  if (!cua || !mau) return null;
  const dai = cua[1] - cua[0];
  const giay = Math.max(0.05, cd.lap!.giay);
  const mocMoiVong = Math.max(1, ...Object.values(mau.kenh).map((ds) => ds!.filter((m) => m[0] < 1).length));
  const soVong = Math.max(1, Math.min(Math.round(dai / giay), Math.floor(TRAN_MOC_LAP / mocMoiVong)));
  return { soVong, chuKy: dai / soVong };
}

function kieuCua(dang: DangDi | undefined): Pick<DiemMoc, 'kieu' | 'bz'> {
  if (dang === 'em') return { kieu: 'ease' };
  if (dang === 'cham' || dang === 'nhanh') {
    const bz: Bz = BEZIER_DUNG_SAN.find((p) => p.id === (dang === 'cham' ? 'ease-out' : 'ease-in'))!.bz;
    return { kieu: 'bezier', bz };
  }
  return {};
}

/** Các kênh mà biên bản đụng tới (trong tập kênh của họ lớp). */
export function kenhCuaBienBan(cd: ChuyenDongLop | undefined, ho: OverlayItem['type']): KenhMau[] {
  if (!cd) return [];
  const duoc = kenhCuaHo(ho);
  const ra = new Set<KenhMau>();
  for (const khe of KHE_CHUYEN_DONG) {
    const mau = timMau(khe, cd[khe]?.ten);
    if (!mau) continue;
    for (const k of Object.keys(mau.kenh) as KenhMau[]) if (duoc.includes(k)) ra.add(k);
  }
  return [...ra];
}

/**
 * DỰNG MỐC CỦA MỘT KÊNH từ biên bản và nền — hàm DUY NHẤT viết mốc preset. Mảng đã `chuanHoa`
 * (mốc trùng giây ở mép cửa sổ: khe dựng SAU thắng — nó mang dáng của đoạn kế). Rỗng khi không khe
 * nào đụng kênh này.
 */
export function dungKenh(cd: ChuyenDongLop, kenh: KenhMau, nen: number): DiemMoc[] {
  const cua = cuaSoKhe(cd);
  const vong = vongLap(cd);
  const nhan = KENH_NHAN.has(kenh);
  const giaTri = (v: number): number => {
    const g = nhan ? nen * v : nen + v;
    return kenh === 'co' ? Math.max(SAN_CO, g) : g;
  };
  const tho: DiemMoc[] = [];
  const them = (ds: readonly MocMau[], tu: number, dai: number) => {
    for (const [u, v, dang] of ds) tho.push({ tSec: tron4(tu + u * dai), giaTri: giaTri(v), ...kieuCua(dang) });
  };
  for (const khe of KHE_CHUYEN_DONG) {
    const w = cua[khe];
    const ds = timMau(khe, cd[khe]?.ten)?.kenh[kenh];
    if (!w || !ds) continue;
    if (khe !== 'lap') {
      them(ds, w[0], w[1] - w[0]);
      continue;
    }
    for (let c = 0; c < (vong?.soVong ?? 0); c += 1) them(ds, w[0] + c * vong!.chuKy, vong!.chuKy);
  }
  return chuanHoa(tho);
}

/* ══════════════════════════════════════════════════════════════════════════════════════════════
   MỐC DO MÁY DỰNG — «CÒN NGUYÊN»
   ══════════════════════════════════════════════════════════════════════════════════════════════ */

function trungKhit(a: readonly DiemMoc[], b: readonly DiemMoc[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    const p = a[i];
    const q = b[i];
    // 5e-4 s: tỉa trái dời mốc qua `chuanHoa` (tròn 4 chữ số) một lần nữa — hai phép tròn lệch ≤ 1e-4.
    if (Math.abs(p.tSec - q.tSec) > 5e-4 || Math.abs(p.giaTri - q.giaTri) > 1e-3) return false;
    if ((p.kieu ?? '') !== (q.kieu ?? '')) return false;
    if ((p.bz ?? []).join() !== (q.bz ?? []).join()) return false;
  }
  return true;
}

/**
 * KÊNH DO MÁY DỰNG MÀ CHƯA AI SỬA: kênh biên bản đụng tới, và mảng mốc hiện tại TRÙNG KHÍT cái
 * `dungKenh` dựng lại từ biên bản + nền hiện tại. Kênh ngoài tập này mà có mốc là MỐC TAY.
 */
export function kenhConNguyen(ov: OverlayItem): Set<KenhMau> {
  return new Set(kenhCuaBienBan(ov.chuyenDong, ov.type).filter((k) => conNguyen(ov, k)));
}

/** Một kênh: có biên bản, có mốc, và mốc trùng khít cái máy dựng lại (không kiểm kênh có trong biên bản). */
function conNguyen(ov: OverlayItem, k: KenhMau): boolean {
  const cd = ov.chuyenDong;
  if (!cd) return false;
  const co = chuanHoa(ov.duongCong?.[k]);
  return coMoc(co) && trungKhit(co, dungKenh(cd, k, giaTriNen(ov, k)));
}

/* ══════════════════════════════════════════════════════════════════════════════════════════════
   ÁP · DỰNG LẠI · ĐỔI NỀN — ba cửa store gọi (`apChuyenDong`, `updateOverlay`, `datMoc`)
   ══════════════════════════════════════════════════════════════════════════════════════════════ */

export type ChonChuyenDong = Partial<Record<KheChuyenDong, MauDaChon | null>>;

function ghiKenh(dc: DuongCong, kenh: KenhMau, moc: DiemMoc[]): void {
  if (coMoc(moc)) dc[kenh] = moc;
  else delete dc[kenh];
}

/**
 * ÁP (hoặc ÁP LẠI, khi `chon` rỗng) — trả bản vá `{ duongCong, chuyenDong }`, hoặc `null` khi không
 * có gì đổi (người gọi khỏi ghi một bước undo rỗng). Bố cục đặt lại cho ĐỘ DÀI HIỆN TẠI, từ giây 0.
 *
 *   · Kênh biên bản MỚI đụng tới: dựng từ nền — nếu kênh trống, hay do máy dựng và còn nguyên, hay
 *     `ghiDe` (gỡ mốc tay rồi áp). Kênh có mốc tay ⇒ để yên (mốc tay thắng).
 *   · Kênh biên bản CŨ đụng mà biên bản mới thôi đụng, còn nguyên ⇒ gỡ hết mốc (về trường tĩnh = nền).
 */
export function apChuyenDong(ov: OverlayItem, chon: ChonChuyenDong, tuyChon: { ghiDe?: boolean } = {}): Partial<OverlayItem> | null {
  if (kenhCuaHo(ov.type).length === 0) return null;
  const cu = ov.chuyenDong;
  const moi: ChuyenDongLop = { dai: ov.duration };
  for (const khe of KHE_CHUYEN_DONG) {
    const c = khe in chon ? chon[khe] : cu?.[khe];
    if (c && timMau(khe, c.ten) && Number.isFinite(c.giay)) moi[khe] = { ten: c.ten, giay: kep(c.giay, ...DAI_GIAY[khe]) };
  }
  const coKhe = KHE_CHUYEN_DONG.some((k) => moi[k]);
  const nguyen = kenhConNguyen(ov);
  const kenhMoi = kenhCuaBienBan(coKhe ? moi : undefined, ov.type);
  const kenhCu = kenhCuaBienBan(cu, ov.type);
  const dc: DuongCong = { ...ov.duongCong };
  for (const k of new Set([...kenhCu, ...kenhMoi])) {
    const coTay = coMoc(ov.duongCong?.[k]) && !nguyen.has(k);
    if (coTay && !tuyChon.ghiDe) continue;
    ghiKenh(dc, k, kenhMoi.includes(k) ? dungKenh(moi, k, giaTriNen(ov, k)) : []);
  }
  const vaDc = Object.keys(dc).length > 0 ? dc : undefined;
  const vaCd = coKhe ? moi : undefined;
  if (JSON.stringify(vaDc) === JSON.stringify(ov.duongCong) && JSON.stringify(vaCd) === JSON.stringify(cu)) return null;
  return { duongCong: vaDc, chuyenDong: vaCd };
}

/**
 * ĐỔI NỀN QUA TRƯỜNG TĨNH (cửa `updateOverlay`: kéo thân trên sân khấu, tay xoay, ô số khi kênh còn
 * tĩnh…). Kênh do máy dựng CÒN NGUYÊN theo nền cũ mà nền đổi ⇒ dựng lại theo nền mới. `null` khi
 * không có gì để dựng lại. `ovMoi` là lớp SAU bản vá (kể cả mốc/biên bản đã dời vì tỉa trái).
 */
export function dungLaiTheoNen(ovCu: OverlayItem, ovMoi: OverlayItem): Partial<OverlayItem> | null {
  const cd = ovMoi.chuyenDong;
  if (!ovCu.chuyenDong || !cd) return null;
  let dc: DuongCong | null = null;
  // Hỏi «nền có đổi không» TRƯỚC (một phép so mỗi kênh) — đây là cửa của MỌI `updateOverlay` (mỗi pixel
  // một cú kéo pill trên thước), chỉ dựng lại khi nền thật sự đổi.
  for (const k of kenhCuaBienBan(ovCu.chuyenDong, ovCu.type)) {
    const nen = giaTriNen(ovMoi, k);
    if (nen === giaTriNen(ovCu, k) || !conNguyen(ovCu, k)) continue;
    dc ??= { ...ovMoi.duongCong };
    ghiKenh(dc, k, dungKenh(cd, k, nen));
  }
  return dc ? { duongCong: dc } : null;
}

/**
 * ĐẶT GIÁ TRỊ TẠI ĐẦU PHÁT lên một kênh do máy dựng còn nguyên (cửa `datMoc`: núm Inspector khi kênh
 * có mốc, tay nắm cỡ trên sân khấu) ⇒ ĐỔI NỀN sao cho đường đi qua đúng giá trị ấy tại giây ấy, rồi
 * dựng lại — không chèn mốc tay. Kênh nhân (co, mo): nền mới = giá trị / hệ số tại giây ấy; hệ số gần 0
 * (đáy một cú hiện dần) thì không suy được nền ⇒ `null` (store đi đường mốc tay như cũ). Kênh cộng:
 * nền dời đúng bằng độ chênh.
 */
export function datMocQuaNen(ov: OverlayItem, kenh: KenhDuongCong, tSec: number, giaTri: number): Partial<OverlayItem> | null {
  const cd = ov.chuyenDong;
  if (!cd || kenh === 'amLuong' || !kenhCuaBienBan(cd, ov.type).includes(kenh) || !conNguyen(ov, kenh)) return null;
  const nen = giaTriNen(ov, kenh);
  const hienTai = giaTriTai(chuanHoa(ov.duongCong?.[kenh]), tSec, nen);
  let nenMoi: number;
  if (KENH_NHAN.has(kenh)) {
    const heSo = nen !== 0 ? hienTai / nen : 0;
    if (!(Math.abs(heSo) >= 0.05)) return null;
    nenMoi = giaTri / heSo;
  } else {
    nenMoi = nen + (giaTri - hienTai);
  }
  if (kenh === 'mo') nenMoi = kep(nenMoi, 0, 1);
  if (kenh === 'co') nenMoi = Math.max(SAN_CO, nenMoi);
  if (!Number.isFinite(nenMoi)) return null;
  const va = vaNen(ov, kenh, tron4(nenMoi));
  const moi = { ...ov, ...va };
  return { ...va, duongCong: { ...ov.duongCong, [kenh]: dungKenh(cd, kenh, giaTriNen(moi, kenh)) } };
}

/** Tỉa mép trái `dich` giây: biên bản dời như mốc (`doiGocMoc`). */
export function doiGocChuyenDong(cd: ChuyenDongLop | undefined, dich: number): ChuyenDongLop | undefined {
  if (!cd) return undefined;
  return { ...cd, tu: tron4((cd.tu ?? 0) - dich) };
}

/** Đổi tốc độ B-roll co giãn mốc theo `tiLe` — biên bản co giãn cùng (vẫn «còn nguyên», không hỏi áp lại). */
export function coGianChuyenDong(cd: ChuyenDongLop | undefined, tiLe: number): ChuyenDongLop | undefined {
  if (!cd || !(tiLe > 0)) return cd;
  const ra: ChuyenDongLop = { dai: cd.dai * tiLe, ...(cd.tu ? { tu: cd.tu * tiLe } : {}) };
  for (const khe of KHE_CHUYEN_DONG) if (cd[khe]) ra[khe] = { ten: cd[khe]!.ten, giay: cd[khe]!.giay * tiLe };
  return ra;
}

/* ══════════════════════════════════════════════════════════════════════════════════════════════
   TRẠNG THÁI CHO GIAO DIỆN · ĐỌC FILE
   ══════════════════════════════════════════════════════════════════════════════════════════════ */

export interface TrangThaiChuyenDong {
  /** Độ dài/gốc lớp đã khác lúc dựng ⇒ hỏi «Áp lại». */
  lechDoDai: boolean;
  /** Kênh biên bản đụng mà đang mang mốc tay (preset để yên). */
  boQua: KenhMau[];
  vong: { soVong: number; chuKy: number } | null;
}

export function trangThaiChuyenDong(ov: OverlayItem): TrangThaiChuyenDong | null {
  const cd = ov.chuyenDong;
  if (!cd) return null;
  const nguyen = kenhConNguyen(ov);
  return {
    lechDoDai: Math.abs(cd.dai - ov.duration) > 1e-3 || Math.abs(cd.tu ?? 0) > 1e-3,
    boQua: kenhCuaBienBan(cd, ov.type).filter((k) => !nguyen.has(k) && coMoc(ov.duongCong?.[k])),
    vong: vongLap(cd),
  };
}

/** Biên bản đọc từ file dự án — dọn, bỏ khe lạ (preset của bản app sau), `undefined` khi không còn gì. */
export function docChuyenDong(raw: unknown): ChuyenDongLop | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>;
  if (typeof r.dai !== 'number' || !Number.isFinite(r.dai) || r.dai <= 0) return undefined;
  const ra: ChuyenDongLop = { dai: r.dai };
  if (typeof r.tu === 'number' && Number.isFinite(r.tu) && r.tu !== 0) ra.tu = r.tu;
  for (const khe of KHE_CHUYEN_DONG) {
    const k = r[khe] as Record<string, unknown> | undefined;
    if (!k || typeof k.ten !== 'string' || !timMau(khe, k.ten)) continue;
    if (typeof k.giay !== 'number' || !Number.isFinite(k.giay)) continue;
    ra[khe] = { ten: k.ten, giay: kep(k.giay, ...DAI_GIAY[khe]) };
  }
  return KHE_CHUYEN_DONG.some((k) => ra[k]) ? ra : undefined;
}
