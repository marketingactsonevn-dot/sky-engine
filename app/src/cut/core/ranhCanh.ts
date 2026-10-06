/**
 * RANH CẢNH · KHUNG ĐEN — phần THUẦN (HM-FC-21 + HM-AI-14, cụm C11).
 *
 * Không DOM, không store, không invoke: gate `scripts/cut/verify-quet-canh.ts` chạy chính các hàm
 * dưới đây dưới Node, trên số THẬT mà `cut.rs::quet_ranh_canh` trả về cho bốn clip lavfi (cùng khuôn
 * «một dữ liệu, hai phía» của `noiLaiNguon.ts`). Phần bẩn (gọi Rust, tiến độ, huỷ) ở
 * `services/goiYCatService.ts`; highlight gọi qua `services/quetService.ts`.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * RUST ĐO, TS QUYẾT
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Rust chạy ffmpeg một lượt decode, tách nhánh TRƯỚC `fps` (nhánh B đi mọi khung: `scdet` +
 * `blackdetect`) và trả về: khung có `mafd ≥ 3` VÀ `≥ 1,5 × nen` (hai sàn ỨNG VIÊN của Rust,
 * `RANH_MAFD_UNG_VIEN`/`RANH_TI_LE_UNG_VIEN`) kèm `nen` = trung vị mafd trong ±1 s (trừ khung trước
 * nó và ba khung sau), các mép đen, và «hết hình». Mọi NGƯỠNG QUYẾT ĐỊNH ở đây — đổi ngưỡng không
 * cần build lại Rust (miễn là không hạ dưới hai sàn ấy), và gate chạy được mà không cần ffmpeg.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * NGƯỠNG — ĐO 24/09, KHÔNG CHÉP TỪ ĐÂU
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Ngưỡng 27 của PySceneDetect (script nghiên cứu Concat) thuộc thang khác (HSV content, 0–255), KHÔNG
 * chuyển sang `scdet` (0–100) được — đặc tả 04 đã nói, và số đo xác nhận. Bộ đo (ffmpeg 8.1.2 ship
 * kèm app, `scale=160` như nhánh B):
 *
 *   · 4 file quay LIỀN (iPhone 4K HEVC, máy ảnh 4K HEVC, 2 stock 4K): điểm scdet cao nhất 3,0.
 *   · 4 file ĐÃ DỰNG (vlog, lookbook, promo): cắt thật điểm 4,2 … 37,5; 15/58 cắt có điểm 4,2 … 9,6 —
 *     dưới ngưỡng 10 mặc định của scdet, nên scdet «tự quyết» bỏ sót chúng.
 *   · Đèn flash TỔNG HỢP (1, 2, 3 khung sáng +0,6): gai tới 41,9 … 45 — cao hơn cắt thật mạnh nhất
 *     (37,5). Một ngưỡng tuyệt đối không bao giờ phân biệt được flash với cắt; phải bắt CẶP gai (vào
 *     đèn · ra đèn).
 *   · Lia máy TỔNG HỢP (cửa sổ lia 110 px/khung): mafd liên tục 5–30, điểm lẻ tới 20 — một ngưỡng
 *     tuyệt đối thấp bắt cả chục cắt giả; phải so với NỀN của chính đoạn ấy.
 *
 * Luật chốt (và kết quả trên đúng bộ đo ấy): gai = mafd ≥ 4 và ≥ 3 × nền; flash = hai gai cách nhau
 * ≤ 0,2 s (bỏ cả hai); cắt = gai không phải flash, có điểm scdet ≥ 4 và ≥ 3 × nền; hai cắt gần hơn
 * 0,4 s giữ cái mạnh hơn. File liền: 0/4 file có cắt; flash + lia tổng hợp: 0; đã dựng: 58 cắt
 * (A2 8 · Viral 13 · Lookbook 18 · Promo 19). Soi cặp khung trước/sau của 8 mốc A2: 8/8 là cắt
 * thật (precision trên một file). Recall — và precision/recall trên BĂNG CƯỚI THẬT có CSV làm đáp
 * án — CHƯA ĐO: không có đáp án trong tay; nợ ở `TRANG-THAI.md` §5 («Chất lượng gợi ý điểm cắt»).
 */
import type { UngVienCanh } from './chonCanh';
import type { VideoSegment } from '../types';
import { giayThuocTaiNguon } from './segmentQueries';
import type { VungLoiNguon } from './vungLoi';

/** Một khung ứng viên THÔ — hình dạng `cut.rs::KhungCanh`. */
export interface KhungCanhTho {
  t: number;
  mafd: number;
  diem: number;
  nen: number;
}

/** Kết quả nhánh B của một file — hình dạng `cut.rs::RanhCanhTho`. */
export interface RanhCanhTho {
  khung: KhungCanhTho[];
  denVao: number[];
  denRa: number[];
  /** Số khung nhánh B đã đọc. 0 = nhánh B không chạy, KHÔNG phải «không có cảnh». */
  soKhung: number;
  /** Giây hết hình (pts khung cuối + một bước khung). */
  hetGiay: number;
}

/** Một điểm cắt cảnh gợi ý, giây trong file nguồn. */
export interface CatCanh {
  t: number;
  /** Điểm scdet của khung cắt — để giữ cái mạnh hơn khi hai cắt quá gần, và để hiện ra. */
  diem: number;
  /**
   * W02 — cắt này rơi GIỮA một vùng lời (người đang nói), theo `ganVungLoi`. BA trạng thái, cố ý:
   *   · `true`  — nằm trong phần VAD đã nghe và ở LÕI một vùng lời (cách hai mép > `BIEN_LOI_GIAY`);
   *   · `false` — nằm trong phần đã nghe, ngoài lõi mọi vùng lời;
   *   · vắng    — KHÔNG BIẾT (file chưa nghe, hoặc mốc ngoài đoạn đã nghe). Mọi gợi ý trước W02 vắng
   *               trường này và được đối xử y hệt cũ.
   */
  trongLoi?: boolean;
}

/** Một đoạn đen [tu, den) trong file nguồn, giây. */
export interface VungDen {
  tu: number;
  den: number;
}

/** Bộ ngưỡng — số đo ở đầu file. Gate ép từng số để chứng minh mỗi luật có việc để làm. */
export interface NguongRanh {
  /** Sàn mafd của một gai. */
  mafdToiThieu: number;
  /** Gai phải vượt nền của chính đoạn ấy bao nhiêu lần. */
  heSoNen: number;
  /** Nền nhỏ hơn số này thì coi bằng số này — đoạn đứng im tuyệt đối không biến mọi nhiễu thành gai. */
  nenSan: number;
  /** Sàn điểm scdet của một cắt. */
  diemToiThieu: number;
  /** Hai gai cách nhau không quá ngần này (giây) là đèn flash — bỏ cả hai. */
  flashGiay: number;
  /** Hai cắt gần hơn ngần này (giây) thì giữ cái mạnh hơn. */
  canhToiThieuGiay: number;
  /** Cắt nằm trong ngần này (giây) quanh một mép đen chính là mép ấy — không kể hai lần. */
  mepDenGiay: number;
  /** Đoạn đen bắt đầu trước mốc này (giây) là «đầu đen»; kết thúc sau hết hình − mốc này là «đuôi đen». */
  sanMepFileGiay: number;
}

export const NGUONG_RANH: Readonly<NguongRanh> = Object.freeze({
  mafdToiThieu: 4,
  heSoNen: 3,
  nenSan: 0.5,
  diemToiThieu: 4,
  flashGiay: 0.2,
  canhToiThieuGiay: 0.4,
  mepDenGiay: 0.12,
  sanMepFileGiay: 0.1,
});

const hopLe = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);

/**
 * Các đoạn đen, đã ghép cặp và kẹp vào [0, hết hình]. `denRa` ngắn hơn `denVao` một phần tử khi đen
 * kéo tới hết file (Rust không có khung nào để gắn `black_end`) ⇒ đoạn cuối kết thúc ở `hetGiay`.
 */
export function timVungDen(ranh: RanhCanhTho): VungDen[] {
  const het = hopLe(ranh.hetGiay) && ranh.hetGiay > 0 ? ranh.hetGiay : Number.POSITIVE_INFINITY;
  const vao = (ranh.denVao ?? []).filter(hopLe).slice().sort((a, b) => a - b);
  const ra = (ranh.denRa ?? []).filter(hopLe).slice().sort((a, b) => a - b);
  const kq: VungDen[] = [];
  let j = 0;
  for (const tu of vao) {
    while (j < ra.length && ra[j] <= tu) j += 1;
    const den = j < ra.length ? ra[j++] : het;
    if (!Number.isFinite(den)) continue;
    const a = Math.max(0, tu);
    const b = Math.min(het, den);
    if (b > a) kq.push({ tu: a, den: b });
  }
  return kq;
}

/** Các điểm cắt cảnh — luật ở đầu file. Sắp theo thời gian. */
export function timCatCanh(ranh: RanhCanhTho, nguong: Readonly<NguongRanh> = NGUONG_RANH): CatCanh[] {
  const khung = (ranh.khung ?? []).filter(
    (k) => hopLe(k.t) && hopLe(k.mafd) && hopLe(k.diem) && hopLe(k.nen),
  );
  const nenCua = (k: KhungCanhTho) => Math.max(k.nen, nguong.nenSan);
  const gai = khung.filter(
    (k) => k.mafd >= nguong.mafdToiThieu && k.mafd >= nguong.heSoNen * nenCua(k),
  );
  gai.sort((a, b) => a.t - b.t);

  // Flash: gai nào có một gai khác trong ±flashGiay thì là một nửa của cặp vào-đèn/ra-đèn.
  const laFlash = gai.map(
    (k, i) =>
      (i > 0 && k.t - gai[i - 1].t <= nguong.flashGiay) ||
      (i + 1 < gai.length && gai[i + 1].t - k.t <= nguong.flashGiay),
  );

  const den = timVungDen(ranh);
  const trongHayMepDen = (t: number) =>
    den.some((d) => t > d.tu - nguong.mepDenGiay && t < d.den + nguong.mepDenGiay);

  const ungVien = gai.filter(
    (k, i) =>
      !laFlash[i] &&
      k.diem >= nguong.diemToiThieu &&
      k.diem >= nguong.heSoNen * nenCua(k) &&
      !trongHayMepDen(k.t),
  );

  // Hai cắt quá gần: giữ cái mạnh hơn (hoà thì cái trước). Tham lam theo điểm, rồi sắp lại.
  const theoDiem = ungVien.slice().sort((a, b) => b.diem - a.diem || a.t - b.t);
  const giu: KhungCanhTho[] = [];
  for (const k of theoDiem) {
    if (giu.every((g) => Math.abs(g.t - k.t) >= nguong.canhToiThieuGiay)) giu.push(k);
  }
  return giu.sort((a, b) => a.t - b.t).map((k) => ({ t: k.t, diem: k.diem }));
}

/** Gợi ý điểm cắt của MỘT file nguồn — thứ timeline vẽ và các nút áp. */
export interface GoiYCat {
  /** Cắt cảnh (không kể mép đen). */
  cat: CatCanh[];
  /** Mọi đoạn đen, kể cả đầu/đuôi. */
  den: VungDen[];
  /** Giây kết thúc đoạn ĐEN ĐẦU FILE; 0 = file không mở bằng đen. */
  dauDen: number;
  /** Giây bắt đầu đoạn ĐEN ĐUÔI FILE; `null` = file không kết bằng đen. */
  duoiDen: number | null;
  /** Hết hình theo lượt quét. */
  hetGiay: number;
  /** Số khung nhánh B đã đọc — mẫu số, để giao diện không nói «0 cảnh» về một lượt không chạy. */
  soKhung: number;
  /**
   * W02 — lời đã biết của file (gom từ các lượt nghe phụ đề, `gomLoi`). CHỈ `ganVungLoi` đặt trường này,
   * lúc DÙNG gợi ý — lượt quét không bao giờ ghi nó, bảng `useGoiYCat` không bao giờ mang nó. Vắng = không có
   * dữ liệu lời ⇒ mọi đường đọc gợi ý chạy y hệt trước W02.
   */
  loi?: LoiCuaFile;
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * W02 · VÙNG LỜI TRONG GỢI Ý CẮT — hợp đồng kiểu + một phép gắn
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Nguồn dữ liệu DUY NHẤT: vùng lời mà lượt VAD-riêng của «Nghe ra chữ» đã đo (`VungLoiNguon`,
 * core/vungLoi.ts), băng phụ đề của clip giữ lại. Không chạy thêm model nào: file chưa nghe thì không có
 * dữ liệu, và gợi ý giữ nguyên như cũ (IDENTITY — `ganVungLoi` trả CHÍNH object vào).
 *
 * Luật dùng: cắt cảnh rơi giữa lời bị ĐÁNH DẤU (thước vẽ mờ, hộp đếm riêng) và «Chẻ theo cảnh» KHÔNG chẻ ở
 * đó (`mocCanChe`) — chẻ một câu đang nói làm đứt lời ở mảnh bỏ tick. Mép đen không bị ảnh hưởng: luật đen
 * là chuyện của HÌNH. Nam châm và dải highlight vẫn đọc mọi mốc như cũ.
 */

/** Lời đã biết của MỘT file — giờ nguồn. */
export interface LoiCuaFile {
  /** Các đoạn nguồn VAD đã nghe (hợp, sắp tăng, không chồng). Ngoài chúng = không biết. */
  daNghe: VungDen[];
  /** Vùng lời (hợp, sắp tăng, không chồng), luôn nằm trong `daNghe`. */
  vung: VungDen[];
}

/**
 * BIÊN MÉP VÙNG LỜI (giây): cắt cách mép một vùng lời không quá ngần này KHÔNG tính là «giữa lời».
 * SUY RA, CHƯA ĐO trên băng thật: Silero của whisper-cli v1.9.3 nới mỗi khúc 30 ms (`--vad-speech-pad-ms`,
 * `--help` của bản đóng kèm) + mốc cắt cảnh lượng tử theo khung (≤ 41,7 ms ở 24p) + làm tròn centi-giây
 * của bảng VAD ⇒ ~77 ms; lấy 0,1 s. Một cú cắt đúng cuối câu vì thế không bị gọi là cắt giữa lời.
 */
export const BIEN_LOI_GIAY = 0.1;

/** Hợp các đoạn `[tu, den)` (sắp, gộp chồng/chạm). */
function hopDoan(doan: VungDen[]): VungDen[] {
  const sap = doan.filter((d) => hopLe(d.tu) && hopLe(d.den) && d.den > d.tu).sort((a, b) => a.tu - b.tu || a.den - b.den);
  const ra: VungDen[] = [];
  for (const d of sap) {
    const cuoi = ra[ra.length - 1];
    if (cuoi && d.tu <= cuoi.den) cuoi.den = Math.max(cuoi.den, d.den);
    else ra.push({ tu: d.tu, den: d.den });
  }
  return ra;
}

/**
 * GOM các bản ghi vùng lời của một file (mỗi clip đã nghe một bản, có thể chồng nhau) thành `LoiCuaFile`.
 * `null` khi không có bản ghi nào. Hai lượt nghe chồng nhau mà nói khác nhau (hiếm — cùng model, cùng tiếng)
 * ⇒ hợp: một bên nghe thấy lời là có lời.
 */
export function gomLoi(banGhi: Iterable<VungLoiNguon>): LoiCuaFile | null {
  const daNghe: VungDen[] = [];
  const vung: VungDen[] = [];
  for (const b of banGhi) {
    if (!(hopLe(b.tu) && hopLe(b.den) && b.den > b.tu)) continue;
    daNghe.push({ tu: b.tu, den: b.den });
    for (const [a, z] of b.vung) vung.push({ tu: Math.max(a, b.tu), den: Math.min(z, b.den) });
  }
  if (daNghe.length === 0) return null;
  return { daNghe: hopDoan(daNghe), vung: hopDoan(vung) };
}

/** Giây `t` có nằm GIỮA lời không: `true`/`false` khi `t` trong phần đã nghe, `undefined` khi không biết. */
export function trongLoiTai(loi: LoiCuaFile, t: number, bien: number = BIEN_LOI_GIAY): boolean | undefined {
  if (!loi.daNghe.some((d) => t >= d.tu && t <= d.den)) return undefined;
  return loi.vung.some((v) => t > v.tu + bien && t < v.den - bien);
}

/**
 * GẮN lời vào một gợi ý: mỗi cắt cảnh mang `trongLoi` (ba trạng thái, xem `CatCanh`), gợi ý mang `loi`.
 * IDENTITY: không có lời (`null`/vắng) ⇒ trả CHÍNH object vào, từng tham chiếu. Gắn lại một gợi ý đã gắn thì
 * tính lại từ đầu (không cộng dồn cờ cũ).
 */
export function ganVungLoi(goiY: GoiYCat, loi: LoiCuaFile | null | undefined): GoiYCat {
  if (!loi || loi.daNghe.length === 0) return goiY;
  const cat = goiY.cat.map((c) => {
    const { trongLoi: _cu, ...goc } = c;
    const tl = trongLoiTai(loi, c.t);
    return tl === undefined ? goc : { ...goc, trongLoi: tl };
  });
  return { ...goiY, cat, loi };
}

export function goiYTuRanh(ranh: RanhCanhTho, nguong: Readonly<NguongRanh> = NGUONG_RANH): GoiYCat {
  const den = timVungDen(ranh);
  const het = hopLe(ranh.hetGiay) ? ranh.hetGiay : 0;
  const dau = den.find((d) => d.tu <= nguong.sanMepFileGiay);
  const duoi = den.find((d) => het > 0 && d.den >= het - nguong.sanMepFileGiay && d !== dau);
  return {
    cat: timCatCanh(ranh, nguong),
    den,
    dauDen: dau ? dau.den : 0,
    duoiDen: duoi ? duoi.tu : null,
    hetGiay: het,
    soKhung: hopLe(ranh.soKhung) ? ranh.soKhung : 0,
  };
}

/**
 * Các MÉP gợi ý (giây NGUỒN, đã sắp, không trùng): cắt cảnh + hai mép của mọi đoạn đen, bỏ 0 và
 * hết hình (mép file không phải một gợi ý).
 */
export function mepGoiY(goiY: GoiYCat): number[] {
  const tap = new Set<number>();
  for (const c of goiY.cat) tap.add(c.t);
  for (const d of goiY.den) {
    if (d.tu > 0) tap.add(d.tu);
    if (d.den < goiY.hetGiay) tap.add(d.den);
  }
  return [...tap].sort((a, b) => a - b);
}

/**
 * Mép gợi ý → giây TIMELINE, qua MỌI clip đang dùng nguồn ấy (một mép có thể hiện hai lần nếu hai
 * clip cùng phủ nó — đúng như nó đang thật sự ở hai chỗ trên timeline). `khoaNguon(seg)` là quy
 * ước khoá nguồn của người gọi (`sourceKeyOf`). Mép nằm sát mép clip (< 1 khung 25p) bị bỏ: nó
 * trùng mép clip mà bộ nam châm đã có.
 */
export function mocTrenTimeline(
  goiYTheoNguon: ReadonlyMap<string, GoiYCat>,
  segments: readonly VideoSegment[],
  khoaNguon: (seg: VideoSegment) => string,
): number[] {
  if (goiYTheoNguon.size === 0) return [];
  const ra: number[] = [];
  const mepTheoNguon = new Map<string, number[]>();
  for (const [k, g] of goiYTheoNguon) mepTheoNguon.set(k, mepGoiY(g));
  for (const seg of segments) {
    if (seg.isGroup) continue;
    const mep = mepTheoNguon.get(khoaNguon(seg));
    if (!mep || mep.length === 0) continue;
    for (const t of mep) {
      if (t <= seg.startTime + 0.04 || t >= seg.endTime - 0.04) continue;
      ra.push(giayThuocTaiNguon(seg, t));
    }
  }
  return ra;
}

/**
 * HIGHLIGHT (HM-AI-14 phần 1): cắt ứng viên theo CẢNH THẬT thay vì cửa cố định.
 *
 * Mỗi ứng viên của một nguồn đã quét được thu biên về đúng cảnh chứa TÂM của nó (giữa hai mép gợi ý
 * liền kề, giao với biên cũ) — nên cảnh nháp đặt quanh tâm không bao giờ vắt qua một cú cắt cảnh
 * hay một đoạn đen. Tâm rơi vào đoạn đen, hoặc cảnh còn lại ngắn hơn `canhToiThieu`, thì ứng viên bị
 * BỎ — một khoảnh khắc highlight không bao giờ là khung đen.
 *
 * IDENTITY: nguồn không có trong map (chưa quét ranh, quét lỗi, bản web) ⇒ ứng viên của nó giữ
 * NGUYÊN THAM CHIẾU; map rỗng ⇒ trả CHÍNH mảng vào. Cùng hạt giống + dữ liệu chưa quét thì bản nháp
 * y hệt cũ (gate `verify-highlight` + `verify-quet-canh` canh).
 */
export function apRanhCanh(
  ungVien: UngVienCanh[],
  goiYTheoNguon: ReadonlyMap<string, GoiYCat>,
  canhToiThieu: number,
): UngVienCanh[] {
  if (goiYTheoNguon.size === 0) return ungVien;
  const mepTheoNguon = new Map<string, number[]>();
  for (const [k, g] of goiYTheoNguon) mepTheoNguon.set(k, mepGoiY(g));
  const ra: UngVienCanh[] = [];
  for (const uv of ungVien) {
    const khoa = uv.sourceId ?? '';
    const goiY = goiYTheoNguon.get(khoa);
    const mep = mepTheoNguon.get(khoa);
    if (!goiY || !mep) {
      ra.push(uv);
      continue;
    }
    if (goiY.den.some((d) => uv.tam >= d.tu && uv.tam < d.den)) continue; // tâm trong đen
    let tu = uv.start;
    let den = uv.end;
    for (const m of mep) {
      if (m <= uv.tam) tu = Math.max(tu, m);
      else {
        den = Math.min(den, m);
        break;
      }
    }
    if (den - tu + 1e-9 < canhToiThieu) continue;
    ra.push(tu === uv.start && den === uv.end ? uv : { ...uv, start: tu, end: den });
  }
  return ra;
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * TIMELINE (HM-FC-21): «Chẻ theo cảnh» và «Bỏ đầu/đuôi đen» — hai kế hoạch, MỘT đường áp
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Cả hai nút đều là «chẻ ở vài mốc NGUỒN, rồi bỏ tick các mảnh đen». Khác nhau đúng một câu: mốc
 * nào được chẻ, và vùng đen nào được tính. Nên kế hoạch là dữ liệu (`mocCanChe` + `vungDenCanBo`)
 * còn đường áp (`store/goiYCat.ts::apGoiYCat`) chỉ có một — không có bản chép thứ hai của luật
 * tách tên / màu / tốc độ: nó đi qua CHÍNH `splitSegmentAt` của store.
 */

/**
 * `canh` = chẻ ở mọi mép gợi ý (cắt cảnh + hai mép mọi đoạn đen) — TRỪ cắt cảnh giữa lời (W02, `trongLoi`);
 * `dauDuoi` = chỉ mép đen đầu/đuôi.
 */
export type CheDoChe = 'canh' | 'dauDuoi';

/** Mốc NGUỒN (giây) cần chẻ, đã sắp, không trùng. `dauDuoi` bỏ qua mọi cắt cảnh và đoạn đen giữa. */
export function mocCanChe(goiY: GoiYCat, cheDo: CheDoChe): number[] {
  if (cheDo === 'canh') {
    /* W02: cắt giữa lời không được chẻ. Không cắt nào mang cờ (mọi gợi ý chưa gắn lời) ⇒ đúng đường cũ. */
    if (!goiY.cat.some((c) => c.trongLoi === true)) return mepGoiY(goiY);
    return mepGoiY({ ...goiY, cat: goiY.cat.filter((c) => c.trongLoi !== true) });
  }
  const ra: number[] = [];
  if (goiY.dauDen > 0 && (goiY.hetGiay <= 0 || goiY.dauDen < goiY.hetGiay)) ra.push(goiY.dauDen);
  if (goiY.duoiDen !== null && goiY.duoiDen > 0 && goiY.duoiDen > goiY.dauDen) ra.push(goiY.duoiDen);
  return ra;
}

/**
 * Vùng đen mà kế hoạch được phép BỎ TICK: mọi đoạn đen (`canh`) hay chỉ đầu/đuôi (`dauDuoi`).
 *
 * Đen ĐẦU được nới về 0 và đen ĐUÔI được nới tới vô cùng: `goiYTuRanh` nhận «đầu đen» khi đoạn đen
 * bắt đầu trong `sanMepFileGiay` đầu file, và đuôi file theo probe có thể dài hơn khung cuối vài chục
 * ms — không nới thì mảnh đầu [0, dauDen) hụt vài khung và không bao giờ được bỏ.
 */
export function vungDenCanBo(goiY: GoiYCat, cheDo: CheDoChe): VungDen[] {
  const ra: VungDen[] = [];
  for (const d of goiY.den) {
    const laDau = goiY.dauDen > 0 && d.den === goiY.dauDen;
    const laDuoi = goiY.duoiDen !== null && d.tu === goiY.duoiDen;
    if (cheDo === 'dauDuoi' && !laDau && !laDuoi) continue;
    ra.push({ tu: laDau ? 0 : d.tu, den: laDuoi ? Number.POSITIVE_INFINITY : d.den });
  }
  return ra;
}

/** Dung sai «nằm trọn trong đoạn đen» — nửa khung 30p: mốc chẻ và mép đen là cùng một số, trừ lẻ float. */
export const DEN_DUNG_SAI_GIAY = 1 / 60;

/** Đoạn nguồn [tu, den) có nằm TRỌN trong một vùng đen không — mảnh ấy là mảnh để bỏ tick. */
export function laDoanDen(vung: readonly VungDen[], tu: number, den: number): boolean {
  if (!(den > tu)) return false;
  return vung.some((d) => tu >= d.tu - DEN_DUNG_SAI_GIAY && den <= d.den + DEN_DUNG_SAI_GIAY);
}
