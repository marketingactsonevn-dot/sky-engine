/**
 * RECAP TỰ RẢI ẢNH THEO NHỊP NHẠC (HM-AI-06) — phần THUẦN: thứ tự ảnh, số nhịp mỗi ảnh, bố cục
 * master, và HẠ xuống thành clip THẬT của timeline. Không DOM, không store, không đĩa — gate
 * `scripts/cut/verify-recap.ts` chạy đúng các hàm dưới đây dưới Node. Phần bẩn ở `services/recap.ts`.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * BA HỢP ĐỒNG
 * ══════════════════════════════════════════════════════════════════════════════════════════
 *  1. MỌI MỐC CẮT SINH TỪ MẢNG NHỊP DÒ ĐƯỢC (`nhip[]` của `/nhip`, hay lưới gõ tay `luoiNhipDeu` khi Boss
 *     gõ BPM) — không có phép «BPM × số đếm» nào ở đây (luật của `core/nhip.ts`: nhân BPM là dựng một lưới
 *     THỨ HAI rồi tin nó; trên bài rubato nó trượt pha — gate đo độ trượt ấy làm đối chứng dương).
 *  2. KỊCH BẢN KHÔNG ĐƯỢC LƯU. `keHoachRecap` là dữ liệu trung gian trong bộ nhớ; thứ sống lại là clip
 *     thường trên timeline (một nhóm gộp + một dải nhạc gắn vào nó) — sửa tiếp như mọi clip, xuất bằng
 *     đường xuất sẵn có. Không file kịch bản nào chạy song song với timeline để cãi nhau với nó.
 *  3. FILE RA ĐÚNG NHỊP TỚI TỪNG KHUNG. Mảnh cắt chính xác ra `ceil(T·fps)` khung với `T` = `-t` đã làm
 *     tròn mili-giây (đo 24/09 trên sidecar 8.1.2: `-t 1.266` ⇒ 38 khung, `-t 1.267` ⇒ 39 khung ở 30 fps).
 *     Đặt độ dài clip = hiệu hai mốc nhịp (như bản nháp highlight) là để MỖI mảnh làm tròn LÊN độc lập —
 *     trung bình nửa khung một mảnh, cộng dồn qua N ảnh (gate đo: 10 ảnh lệch tới 5 khung ở cuối). Ở đây
 *     mốc cắt i trên FILE RA là `F_i = round(mốc_i · fps)` khung, và mảnh i dài ĐÚNG `F_{i+1} − F_i` khung
 *     nhờ `cuaSoGiay` (độ dài mà `-t` 3 chữ số vẫn ra đúng số khung), và trong cửa sổ ấy chọn độ dài kéo mốc
 *     timeline về sát mốc khung (bù dồn) — khung xem và file ra lệch nhau dưới 1 ms ở 25/30/60 fps, vài
 *     chục ms sau 300 ảnh ở 29,97 fps (gate đo).
 *
 * Khuôn «bước có tên, lô báo lỗi ở cuối» học Ý từ Pixelle-Video (Apache-2.0,
 * `pixelle_video/pipelines/linear.py:34-161`); Pixelle KHÔNG dạy gì về khớp nhịp (độ dài cảnh của nó lấy
 * theo tiếng đọc — `services/frame_processor.py:188-239`). Logic nhịp là của SKY (`core/nhip.ts`).
 */
import { chiSoVaoNhac, NHIP_TOI_THIEU_MOT_CANH, type PhanTichNhac } from './nhip';
import { apKenBurns, dungKenBurns, kieuTheoThu, type HopChuan, type MucBienDo } from './kenBurns';
import type { MusicTrack, VideoSegment } from '../types';

/* ═══════════════════════════════ THỨ TỰ ẢNH ═══════════════════════════════ */

export type ThuTuRecap = 'gioChup' | 'thuTuChon';

/** Một ảnh vào recap. `chupLuc` = EXIF `DateTimeOriginal` nguyên văn engine trả (`'YYYY:MM:DD HH:MM:SS'`). */
export interface AnhRecap {
  duong: string;
  ten: string;
  chupLuc?: string | null;
}

/**
 * Khoá sắp của giờ chụp EXIF: `'YYYYMMDDHHMMSS'`, hoặc `null` khi không đọc ra. Tự cắt chứ không `new
 * Date(...)` — khuôn EXIF có hai dấu hai chấm ở phần ngày và WebKit trả `Invalid Date` (bẫy đã ghi ở
 * `lib/buoiChup.ts::ngayTuExif`).
 */
export function khoaGioChup(chupLuc: unknown): string | null {
  if (typeof chupLuc !== 'string') return null;
  const m = /^(\d{4})[:\-/](\d{2})[:\-/](\d{2})[ T](\d{2}):(\d{2}):(\d{2})/.exec(chupLuc.trim());
  if (!m) return null;
  if (m[1] === '0000' || m[2] === '00' || m[3] === '00') return null; // máy chưa đặt giờ ghi toàn số 0
  return m.slice(1, 7).join('');
}

/**
 * XẾP THỨ TỰ. `thuTuChon` = đúng thứ tự Boss chọn/thả. `gioChup` = theo giờ chụp EXIF, sắp ỔN ĐỊNH (ảnh
 * chụp liên tiếp cùng một giây giữ thứ tự chọn — tên file máy ảnh đánh số tăng dần).
 *
 * Ảnh KHÔNG có giờ chụp (ảnh đã qua phần mềm xoá EXIF) không bị đẩy xuống cuối: nó ĐI THEO ảnh có giờ đứng
 * ngay trước nó trong thứ tự chọn (cụm), cụm dẫn đầu không có giờ thì đứng đầu. Hai thứ tự (EXIF và chọn)
 * mâu thuẫn là rủi ro đặc tả nêu — luật dính-theo-ảnh-trước giữ ảnh ấy gần chỗ Boss đặt nó.
 */
export function xepThuTuAnh<T extends AnhRecap>(anh: readonly T[], theo: ThuTuRecap): { anh: T[]; khongGio: number } {
  const khongGio = anh.filter((a) => khoaGioChup(a.chupLuc) === null).length;
  if (theo === 'thuTuChon' || khongGio === anh.length) return { anh: [...anh], khongGio };
  const cum: Array<{ khoa: string; thu: number; ds: T[] }> = [];
  anh.forEach((a, i) => {
    const k = khoaGioChup(a.chupLuc);
    if (k === null && cum.length > 0) cum[cum.length - 1].ds.push(a);
    else cum.push({ khoa: k ?? '', thu: i, ds: [a] });
  });
  cum.sort((a, b) => (a.khoa < b.khoa ? -1 : a.khoa > b.khoa ? 1 : a.thu - b.thu));
  return { anh: cum.flatMap((c) => c.ds), khongGio };
}

/* ═══════════════════════════════ NHỊP MỖI ẢNH ═══════════════════════════════ */

/** `tuDong` = trải kín bài bằng số nhịp CHẴN (2–8) mỗi ảnh; số cố định = mọi ảnh cùng số nhịp. */
export type NhipMoiAnh = 'tuDong' | 2 | 4 | 8;

/** Trần nhịp một ảnh: 8 nhịp (4 s ở 120 BPM) — dài hơn thì recap thành trình chiếu chậm. */
export const TRAN_NHIP_MOT_ANH = 8;

/** Đoạn nhạc Boss chọn (giây trong FILE nhạc). Vắng = cả bài. */
export interface KhoangNhac {
  vao: number;
  ra: number;
}

/**
 * Kẹp đoạn nhạc vào bài: `vao ∈ [0, T)`, `ra ∈ (vao, T]`; hỏng / rỗng ⇒ cả bài. Một chỗ duy nhất — hộp chọn,
 * lưới và dải nhạc cùng đọc kết quả của hàm này.
 */
export function kepKhoangNhac(khoang: KhoangNhac | null | undefined, T: number): KhoangNhac {
  if (!khoang || !Number.isFinite(khoang.vao) || !Number.isFinite(khoang.ra)) return { vao: 0, ra: T };
  const vao = Math.min(Math.max(0, khoang.vao), Math.max(0, T));
  const ra = Math.min(Math.max(vao, khoang.ra), T);
  return ra - vao > 1e-3 ? { vao, ra } : { vao: 0, ra: T };
}

/**
 * LƯỚI của recap: `[vào, …mốc nhịp trong (vào, ra)…, ra]` — hai biên của đoạn nhạc là hai biên thật (cùng quy
 * ước lưới In/Out của `HighlightBar`; mặc định cả bài: vào 0, ra = cuối bài). `b0` = chỉ số NHỊP MẠNH đầu tiên
 * trong lưới ấy (`chiSoVaoNhac`). Ảnh đầu phủ từ điểm vào tới hết nhịp thứ k tính từ b0: đoạn trước nhịp mạnh đầu
 * thuộc ảnh đầu, và mọi cú cắt sau đó rơi đúng nhịp, đúng pha ô nhịp. Mốc trong lưới là giây của FILE nhạc.
 */
export function luoiRecap(pt: PhanTichNhac, khoang?: KhoangNhac | null): { luoi: number[]; b0: number } {
  const T = pt.thoiLuong > 0 ? pt.thoiLuong : (pt.nhip.at(-1) ?? 0);
  const { vao, ra } = kepKhoangNhac(khoang, T);
  const trong = pt.nhip.filter((x) => x > vao + 1e-6 && x < ra - 1e-6);
  const luoi = [vao, ...trong, ra];
  // Nhịp mạnh TRÙNG điểm vào (lưới gõ tay pha 0, hay Boss đặt Nhạc vào đúng nhịp mạnh) ⇒ vào nhạc ngay mốc đầu.
  if (pt.nhipManh.some((x) => Math.abs(x - vao) <= 1e-6)) return { luoi, b0: 0 };
  const manh = pt.nhipManh.filter((x) => x > vao + 1e-6 && x < ra - 1e-6);
  const b0 = trong.length === 0 ? 0 : chiSoVaoNhac({ ...pt, nhip: luoi, nhipManh: manh.length ? manh : trong }, vao + 1e-6);
  return { luoi, b0: Math.max(0, b0) };
}

/**
 * CHIA NHỊP: `soAnh` ảnh trên `A` khoảng nhịp khả dụng ⇒ số nhịp mỗi ảnh (mảng dài = số ảnh DÙNG ĐƯỢC).
 *
 * `tuDong`: chia theo CẶP nhịp để cú cắt không rơi lệch pha giữa ô nhịp (3 hay 5 nhịp nghe «hụt»); mỗi ảnh
 * `2q` nhịp, `r` cặp dư rải đều (Bresenham) để recap lấp tới cuối bài; trần `TRAN_NHIP_MOT_ANH`. Không đủ
 * hai nhịp một ảnh ⇒ dùng `⌊A/2⌋` ảnh đầu, `boQua` nói ra phần còn lại (không cắt ảnh xuống dưới 2 nhịp —
 * `NHIP_TOI_THIEU_MOT_CANH`, cú nháy thì không ai kịp nhìn khuôn mặt).
 */
export function chiaNhip(soAnh: number, A: number, chon: NhipMoiAnh): { nhip: number[]; boQua: number } {
  const n = Math.max(0, Math.floor(soAnh));
  const kha = Math.max(0, Math.floor(A));
  if (n === 0 || kha < NHIP_TOI_THIEU_MOT_CANH) return { nhip: [], boQua: n };
  if (chon !== 'tuDong') {
    const dung = Math.min(n, Math.floor(kha / chon));
    return { nhip: Array(dung).fill(chon), boQua: n - dung };
  }
  const cap = Math.floor(kha / 2);
  if (cap < n) return { nhip: Array(cap).fill(2), boQua: n - cap };
  const q = Math.floor(cap / n);
  if (q >= TRAN_NHIP_MOT_ANH / 2) return { nhip: Array(n).fill(TRAN_NHIP_MOT_ANH), boQua: 0 };
  const r = cap - q * n;
  const nhip = Array.from({ length: n }, (_, j) =>
    2 * q + (Math.floor(((j + 1) * r) / n) > Math.floor((j * r) / n) ? 2 : 0));
  return { nhip, boQua: 0 };
}

/* ═══════════════════════════════ KẾ HOẠCH ═══════════════════════════════ */

export interface KeHoachRecap {
  fps: number;
  /** Mốc cắt trên recap (giây, 0 = điểm vào của đoạn nhạc), dài `soAnh + 1`. `bien[i] + luoi[0]` là một phần tử của lưới. */
  bien: number[];
  /** `round(bien · fps)` — mốc cắt tính bằng KHUNG trên file ra (hợp đồng 3). */
  khung: number[];
  /** Số nhịp của từng ảnh dùng được. */
  nhipMoiAnh: number[];
  /** Số ảnh không vừa bài nhạc (đuôi danh sách) — phải nói ra. */
  boQua: number;
  /** Ảnh cuối kéo tới hết bài (nhịp chót đã dùng) — dải nhạc dài trọn bài. */
  denHetBai: boolean;
}

/**
 * Số giây ĐẶT cho một clip dài `soKhung` khung sao cho đường cắt chính xác ra ĐÚNG `soKhung` khung:
 * `-t` được in 3 chữ số (`toFFmpegTime`) và mảnh ra `ceil(T·fps)` khung — nên lấy bội mili-giây LỚN NHẤT
 * còn NHỎ HƠN `soKhung/fps`. «Nhỏ hơn hẳn» chứ không «≤»: ffmpeg so dấu thời gian khung theo cơ số của
 * luồng, và mốc rơi TRÙNG khung cuối là chỗ hai bộ làm tròn cãi nhau. Kẹp dưới: > (soKhung−1)/fps
 * (mọi fps < 500).
 */
export function giayChoKhung(soKhung: number, fps: number): number {
  const ms = (soKhung * 1000) / fps;
  const duoi = Math.ceil(ms - 1e-6) - 1;
  return Math.max(1, duoi) / 1000;
}

/**
 * CỬA SỔ độ dài timeline của một clip `soKhung` khung mà đường cắt chính xác vẫn ra ĐÚNG ngần ấy khung:
 * từ `giayChoKhung` (dưới hẳn một mili-giây) tới số thực LỚN NHẤT mà `-t` in 3 chữ số vẫn ≤ soKhung/fps
 * (đo 24/09: `-t` TRÙNG mốc khung — 1.280 ở 25 fps, 1.000/2.000 ở 30 fps — vẫn ra đúng số khung, vì ffmpeg
 * giữ khung có dấu thời gian NHỎ HƠN hẳn `-t`). `haRecap` chọn trong cửa sổ này độ dài kéo mốc timeline
 * về gần mốc khung nhất (bù dồn) — nếu không, mỗi clip hụt tới 1 ms và khung xem trôi 300 ms sau 300 ảnh.
 */
export function cuaSoGiay(soKhung: number, fps: number): { lo: number; hi: number } {
  const lo = giayChoKhung(soKhung, fps);
  const mMax = Math.floor((soKhung * 1000) / fps + 1e-6);
  return { lo, hi: Math.max(lo, (mMax + 0.45) / 1000) };
}

/**
 * KẾ HOẠCH RECAP: lưới nhịp + số ảnh + lựa chọn ⇒ mốc cắt. Trả `null` khi lưới không đủ cho lấy một ảnh.
 */
export function keHoachRecap(
  luoi: readonly number[],
  b0: number,
  soAnh: number,
  chon: NhipMoiAnh,
  fps: number,
): KeHoachRecap | null {
  const L = luoi.length - 2;                // chỉ số nhịp THẬT cuối cùng (luoi.at(-1) là cuối bài)
  if (L < 1 || b0 < 0 || b0 >= L || !(fps > 0)) return null;
  const { nhip, boQua } = chiaNhip(soAnh, L - b0, chon);
  if (nhip.length === 0) return null;
  const idx: number[] = [0];
  let b = b0;
  for (const k of nhip) {
    b += k;
    idx.push(b);
  }
  // Còn ≤ 1 nhịp sau mốc chót ⇒ ảnh cuối ôm tới hết bài (đuôi nhạc không bị cắt cụt giữa nốt).
  const denHetBai = L - b <= 1;
  if (denHetBai) idx[idx.length - 1] = luoi.length - 1;
  const bien = idx.map((i) => luoi[i]);
  // Trục recap bắt đầu ở ĐIỂM VÀO của đoạn nhạc (mốc đầu lưới): mọi mốc là HIỆU hai phần tử lưới (luật nhip.ts).
  const goc = bien[0];
  const bienTuong = bien.map((x) => x - goc);
  return {
    fps,
    bien: bienTuong,
    khung: bienTuong.map((x) => Math.round(x * fps)),
    nhipMoiAnh: nhip,
    boQua,
    denHetBai,
  };
}

/* ═══════════════════════════════ MASTER ═══════════════════════════════ */

/** Dư mỗi đầu khe ảnh trong master (giây) — chỗ để Boss kéo mép clip dài ra mà vẫn còn đúng ảnh ấy. */
export const DU_KHE_GIAY = 0.5;

export interface KheMaster {
  /** Khung đầu khe trong master. */
  dau: number;
  /** Số khung của khe = dư + khung của ảnh + dư. */
  soKhung: number;
  /** Số khung ảnh chiếm trên file ra (`khung[i+1] − khung[i]`). */
  khungRa: number;
}

/** Bố cục master: mỗi ảnh một khe `dư + khungRa + dư`, nối liền. */
export function boCucMaster(ke: KeHoachRecap): { khe: KheMaster[]; du: number; tongKhung: number } {
  const du = Math.max(1, Math.round(DU_KHE_GIAY * ke.fps));
  const khe: KheMaster[] = [];
  let dau = 0;
  for (let i = 0; i + 1 < ke.khung.length; i++) {
    const khungRa = ke.khung[i + 1] - ke.khung[i];
    const soKhung = du + khungRa + du;
    khe.push({ dau, soKhung, khungRa });
    dau += soKhung;
  }
  return { khe, du, tongKhung: dau };
}

/**
 * Giây `-t` cho MẢNH khe khi dựng master (`buildAnhClipArgs`): `-t` phía ĐẦU VÀO của ảnh lặp (`-loop 1
 * -framerate fps -t g -i`) làm tròn GẦN NHẤT — đo 24/09 (8.1.2, 30 fps): g·fps = 89,499 ⇒ 89 khung,
 * 89,001 ⇒ 89, 90,000 ⇒ 90, 90,501 ⇒ 91 — KHÁC `-t` phía đầu ra của đường cắt (làm tròn LÊN, xem
 * `giayChoKhung`). Nên ở đây đặt ĐÚNG `soKhung/fps`; `so()` in 4 chữ số lệch ≤ 0,0015 khung, không đổi phép
 * làm tròn. Gate đọc số khung từng mảnh và của master bằng ffprobe.
 */
export function giayKhe(soKhung: number, fps: number): number {
  return soKhung / fps;
}

/** Giây GIỮA ảnh i trong master — chỗ dò mặt (mọi khung trong khe là cùng một ảnh). */
export function giayGiuaKhe(k: KheMaster, fps: number): number {
  return (k.dau + k.soKhung / 2) / fps;
}

/* ═══════════════════════════════ HẠ XUỐNG TIMELINE ═══════════════════════════════ */

export type ChuyenDongRecap = 'khong' | 'xenKe';

export interface YeuCauHaRecap {
  ke: KeHoachRecap;
  khe: readonly KheMaster[];
  du: number;
  /** Ảnh theo đúng thứ tự recap (đã cắt còn `ke.nhipMoiAnh.length`). */
  anh: readonly AnhRecap[];
  /** Id NGUỒN master (đã thêm vào store trong cùng giao dịch). */
  nguonId: string;
  /** Giây timeline đặt ảnh đầu (đuôi nội dung hiện có, 0 khi trống). */
  t0: number;
  nhomId: string;
  nhacId: string;
  chuyenDong: ChuyenDongRecap;
  bienDo: MucBienDo;
  /** Vùng mặt từng ảnh (toạ độ khung), `null` = không dò/không thấy ⇒ neo giữa khung. */
  vung?: ReadonlyArray<HopChuan | null>;
  /** Thông tin dải nhạc — cùng các trường bản nháp highlight ghi. */
  nhac: {
    tieuDe: string;
    audioUrl: string;
    duong?: string;
    doDaiBai: number;
    amLuong: number;
    fadeVao: number;
    fadeRa: number;
    bpm: number;
    luoi: readonly number[];
  };
}

/**
 * HẠ: kế hoạch + bố cục ⇒ clip THẬT (một nhóm gộp, cắt chính xác, nhạc gắn) + một dải nhạc.
 *
 * `startTime/endTime` là chỗ cắt trong MASTER (đầu khe + dư), `timelineStart` là chỗ vẽ — hai nguồn khác
 * nhau, không gán chéo (bất biến 1 của `dungNhapHighlight`). Clip dài `giayChoKhung(khungRa)` và nối
 * liền nhau (nhóm gộp là một khối liền kề). Ken Burns ghi MỐC vào đường cong (C14) qua đúng hai hàm thuần
 * của HM-AI-07 — xen kẽ vào gần · lia → · lùi xa · lia ←.
 */
export function haRecap(r: YeuCauHaRecap): { clips: VideoSegment[]; nhac: MusicTrack; doDai: number } {
  const clips: VideoSegment[] = [];
  let t = r.t0;
  const fps = r.ke.fps;
  r.khe.forEach((k, i) => {
    // Độ dài trong cửa sổ «đúng số khung», kéo mốc timeline kế về đúng mốc khung trên file ra (bù dồn).
    const { lo, hi } = cuaSoGiay(k.khungRa, fps);
    const giay = Math.min(hi, Math.max(lo, r.t0 + r.ke.khung[i + 1] / fps - t));
    // Đầu mảnh: bội mili-giây ≤ khung đầu (xem `giayChoKhung`) — `-ss` in 3 chữ số.
    const vao = Math.floor(((k.dau + r.du) * 1000) / fps + 1e-6) / 1000;
    const a = r.anh[i];
    let bienDoi: VideoSegment['bienDoi'];
    if (r.chuyenDong === 'xenKe') {
      const { kieu, huong } = kieuTheoThu('xenKe', i);
      bienDoi = apKenBurns(undefined, dungKenBurns({ kieu, huong, bienDo: r.bienDo, giay, vung: r.vung?.[i] ?? null }));
    }
    clips.push({
      id: `${r.nhomId}_${String(i + 1).padStart(3, '0')}`,
      tag: `RC${String(i + 1).padStart(2, '0')} · ${a?.ten ?? ''}`.trim(),
      sourceId: r.nguonId,
      startTime: vao,
      endTime: vao + giay,
      timelineStart: t,
      isRetained: true,
      overlayIds: [],
      musicIds: [r.nhacId],
      mergeGroupId: r.nhomId,
      // Master nén GOP khe-một-khung-khoá ⇒ cắt copy lùi về đầu khe (sai mảnh); ghim precise như clip ảnh.
      cutMode: 'precise',
      ...(bienDoi ? { bienDoi } : {}),
      /* Mở và kết bằng HÌNH hiện dần / tối dần theo ĐÚNG hai số fade của dải nhạc — một bộ số cho nhạc lẫn
         hình. Fade hình không đổi thời lượng (`hinhVao/hinhRa`), nên mọi mốc cắt vẫn đúng khung. Các mối nối
         bên trong cắt thẳng trên nhịp: chuyển cảnh `xfade` rút ngắn nhóm đúng số giây chồng (xem
         `VideoSegment.chuyenCanhRa`) — khung xem vẽ clip nối tiếp nên nhịp trên timeline sẽ trôi khỏi file ra. */
      ...(i === 0 && r.nhac.fadeVao > 0 ? { hinhVao: Math.round(Math.min(r.nhac.fadeVao, giay / 2) * 1000) / 1000 } : {}),
      ...(i === r.khe.length - 1 && r.nhac.fadeRa > 0 ? { hinhRa: Math.round(Math.min(r.nhac.fadeRa, giay / 2) * 1000) / 1000 } : {}),
    });
    t += giay;
  });
  const doDai = t - r.t0;
  const nhac: MusicTrack = {
    id: r.nhacId,
    title: r.nhac.tieuDe,
    audioUrl: r.nhac.audioUrl,
    sourcePath: r.nhac.duong,
    startTime: r.t0,
    duration: doDai,
    // Đọc từ ĐIỂM VÀO của đoạn nhạc (mốc đầu lưới = giây trong file nhạc; cả bài ⇒ 0).
    sourceOffsetSec: r.nhac.luoi[0] ?? 0,
    sourceDurationSec: r.nhac.doDaiBai,
    volume: r.nhac.amLuong,
    isMuted: false,
    fadeInSec: r.nhac.fadeVao,
    fadeOutSec: r.nhac.fadeRa,
    bpm: r.nhac.bpm,
    nhip: [...r.nhac.luoi],
  };
  return { clips, nhac, doDai };
}
