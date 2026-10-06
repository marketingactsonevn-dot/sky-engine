/**
 * LỜI CÓ SẴN ⇒ DÒNG PHỤ ĐỀ — dán kịch bản thành cue, và nhập `.srt`/`.ass` có sẵn (HM-FC-20).
 *
 * VẤN ĐỀ: lời thề, lời bài hát, lời dẫn MC thường ĐÃ CÓ CHỮ trước khi quay. Tới hôm nay cách duy nhất
 * để chúng thành phụ đề là chờ whisper nghe lại — và whisper nghe sai đúng thứ quan trọng nhất của một
 * đám cưới: tên riêng. File này cho hai cửa vào khác, cả hai đổ về CÙNG kiểu dữ liệu với cửa nghe
 * (`CuePhuDe[]` của `VideoSegment.subtitles`), nên lane, khung xem, `ass=` và con dấu (ô 13) không
 * phải biết dòng đến từ đâu:
 *
 *   (a) DÁN LỜI — tách câu, ngắt dòng 42 ký tự, mỗi dòng hiện một quãng = ký tự ÷ nhịp đọc, kẹp
 *       [1; 7] giây, xếp NỐI NHAU từ đầu phát. Mốc chỉ là ước lượng — người dựng kéo ô trên lane cho
 *       khớp tiếng (bước căn tự động theo whisper là việc sau).
 *   (b) NHẬP FILE — `.srt` đi qua CHÍNH `docSrt` (BOM, mốc sập, cue rỗng — y luật cửa nghe);
 *       `.ass`/`.ssa` đọc khối `[Events]` theo dòng `Format:` của chính file.
 *
 * HÀM THUẦN: không DOM, không store, không Tauri — gate `check:cut:kichban` chạy bằng `tsx`.
 *
 * HỌC TỪ: repo Concat, `panes/captions.rs` (`script_captions` · `sentences` · `wrap_caption`, AGPL-3.0)
 * — CHỈ lấy hằng số và luật tách câu: dấu `.`/`!`/`?` kết câu khi SAU NÓ là khoảng trắng hoặc hết
 * chuỗi (nên «3.5» và «e.g.» đứng liền), 42 ký tự một dòng, thời lượng kẹp [1; 7] giây, xếp nối từ
 * đầu phát. Viết lại theo cách SKY; khác Concat ở bốn chỗ, đều có phép thử:
 *   · ngắt dòng dùng CHÍNH `ngatDong` của hộp chữ (`core/chuHop.ts`) với thước «đếm ký tự» — một
 *     phép ngắt cho phụ đề khung xem, hộp chữ và lời dán; KHÔNG chặt đôi từ dài hơn dòng (luật
 *     của SKY), Concat thì chặt; và CÂN dòng (cùng số dòng, không đuôi mồ côi, không chẻ tên riêng,
 *     ưu tiên ngắt sau dấu phẩy), Concat tham lam;
 *   · dấu kết câu theo sau bởi ngoặc/nháy đóng («Có.» ) vẫn kết câu — Concat để dính sang câu sau;
 *   · chữ viết tắt hay gặp trong thiệp cưới («TP. Hồ Chí Minh», «Lm. Phêrô», «Q. 3») không bị cắt;
 *   · nhịp đọc mặc định 12 ký tự/giây cho tiếng Việt (Concat 14 cho tiếng Anh) — xem `CPS_MAC_DINH`.
 * Phản ví dụ đã soi: regex tách câu của Pixelle-Video (`utils/content_generators.py`) cắt «3.5».
 */

import { ngatDong } from './chuHop';
import { cueTuThuoc, dauCueCuaClip } from './phuDeLane';
import { rateCuaClip } from './tocDo';
import { doDaiDoanNguon } from './segmentQueries';
import type { VideoSegment } from '../types';
import type { CuePhuDe } from '../services/phuDeService';
import { KY_TU_MOT_DONG_PHU_DE, SAN_THOI_LUONG_CUE, catBom, docSrt } from '../services/phuDeService';

/* ═══════════════════════════════════════════════ HẰNG ═══════════════════════════════════════════════ */

/**
 * NHỊP ĐỌC MẶC ĐỊNH — 12 ký tự/giây. ƯỚC LƯỢNG, có đo đối chiếu:
 *   · băng thử tiếng Việt 3 câu (11,4 s, giọng `say -v Linh`; mốc whisper turbo):
 *     riêng lúc NÓI 98 ký tự / 6,68 s = 14,7 ký tự/giây; tính cả quãng nghỉ giữa câu 98 / 11,18 s = 8,8.
 *   · Dòng dán xếp NỐI NHAU không khe, nên nhịp đúng phải gồm cả quãng nghỉ ⇒ nằm giữa hai số ấy;
 *     lời thề nói chậm hơn giọng đọc máy. 12 (Concat dùng 14 cho tiếng Anh).
 * Sai vài phần trăm không hại: mốc chỉ là chỗ bắt đầu để kéo cho khớp — nên panel có thanh «Nhịp đọc».
 */
export const CPS_MAC_DINH = 12;
export const CPS_MIN = 6;
export const CPS_MAX = 20;
/** Một dòng hiện ít nhất 1 giây (chữ ngắn không thành cái chớp), nhiều nhất 7 giây (dòng dài không treo). */
export const GIAY_DONG_MIN = 1;
export const GIAY_DONG_MAX = 7;
/**
 * Lời dài hơn phần clip còn lại ⇒ CO NHỊP cho vừa, nhưng không nhanh quá HAI LẦN nhịp đã chọn (12 ⇒ 24
 * ký tự/giây — trên mức đọc kịp của phụ đề). Cần co hơn thế ⇒ từ chối và nói ra, không đẻ dòng chớp.
 */
export const HE_SO_CO_TOI_THIEU = 0.5;

/** Mốc ghi vào cue làm tròn tới mili-giây — đúng độ phân giải của `.srt`, để «Lưu .srt» rồi nhập lại trùng từng byte. */
function tronMs(giay: number): number {
  return Math.round(giay * 1000) / 1000;
}

/** Số KÝ TỰ người đọc thấy: đếm code point trên chuỗi NFC («ệ» dựng sẵn và «ệ» tổ hợp cùng là 1). */
export function demKyTu(s: string): number {
  let n = 0;
  for (const _ of s.normalize('NFC')) n += 1;
  return n;
}

/* ═════════════════════════════════════════ (a) DÁN LỜI ═════════════════════════════════════════ */

/** Dấu kết câu có điều kiện (phải theo sau bởi khoảng trắng / hết chuỗi) và dấu kết câu CJK (luôn kết). */
const KET_CAU = new Set(['.', '!', '?', '…']);
const KET_CAU_CJK = new Set(['。', '！', '？']);
/** Ngoặc/nháy ĐÓNG được phép đứng giữa dấu kết câu và khoảng trắng: «Có.» · "Có." · (Có.) */
const DONG_NGOAC = new Set(['"', '\'', '”', '’', '»', ')', ']', '」', '』']);
/**
 * Chữ viết tắt kết bằng dấu chấm KHÔNG kết câu — bảng nhỏ, đúng những chữ hay gặp trong thiệp cưới và
 * lời dẫn lễ (địa chỉ, chức danh). Một chữ HOA đứng một mình («V.» trong «Nguyễn V. An») cũng là tắt.
 */
const VIET_TAT = new Set([
  'TP', 'Tp', 'TX', 'Q', 'P', 'H', 'X', 'Lm', 'LM', 'Gm', 'ĐC', 'Đc', 'TGM',
  'TS', 'ThS', 'PGS', 'GS', 'BS', 'KS', 'NXB', 'Mr', 'Mrs', 'Ms', 'Dr', 'St',
]);

function laKhoangTrang(ch: string | undefined): boolean {
  return ch === undefined || /\s/.test(ch);
}

/**
 * TÁCH CÂU một đoạn (một dòng người gõ). `.`/`!`/`?`/`…` kết câu chỉ khi sau nó (và sau các ngoặc
 * đóng dính liền) là khoảng trắng hoặc hết chuỗi ⇒ «3.5», «v1.2», «...» giữa chữ đứng liền.
 */
export function tachCau(doan: string): string[] {
  const kyTu = Array.from(doan);
  const ra: string[] = [];
  let dau = 0;
  const day = (den: number) => {
    const cau = kyTu.slice(dau, den).join('').trim();
    if (cau) ra.push(cau);
    dau = den;
  };
  for (let i = 0; i < kyTu.length; i += 1) {
    const ch = kyTu[i];
    if (KET_CAU_CJK.has(ch)) {
      day(i + 1);
      continue;
    }
    if (!KET_CAU.has(ch)) continue;
    // Gom dấu kết liền nhau («?!», «...») và ngoặc đóng dính sau chúng vào cùng câu.
    let j = i + 1;
    while (j < kyTu.length && (KET_CAU.has(kyTu[j]) || DONG_NGOAC.has(kyTu[j]))) j += 1;
    if (!laKhoangTrang(kyTu[j])) {
      i = j - 1;
      continue;
    }
    if (ch === '.' && j === i + 1) {
      // Chữ ngay trước dấu chấm: từ ranh khoảng trắng gần nhất tới dấu chấm.
      let k = i;
      while (k > dau && !laKhoangTrang(kyTu[k - 1])) k -= 1;
      const tu = kyTu.slice(k, i).join('');
      if (VIET_TAT.has(tu) || /^\p{Lu}$/u.test(tu)) continue;
    }
    day(j);
    i = j - 1;
  }
  day(kyTu.length);
  return ra;
}

/** Từ kết bằng dấu ngắt ý (phẩy, chấm phẩy, hai chấm, gạch) — chỗ ngắt cue tự nhiên nhất. */
const NGAT_Y = /[,;:…–—]$/u;
/** Từ mở bằng chữ HOA — hai từ hoa liền nhau là một TÊN RIÊNG («Nguyễn | Thị», «Hồ Chí | Minh»). */
const CHU_HOA = /^\p{Lu}/u;
/**
 * Trọng số của phép ngắt cân, đơn vị «ký tự lệch bình phương». Là THỨ TỰ ƯU TIÊN, không phải số đo:
 * chẻ đôi một tên riêng (400 = lệch 20 ký tự) tệ hơn gần như mọi độ lệch vừa một dòng; ngắt ngay sau
 * dấu phẩy (thưởng 100 = lệch 10 ký tự) đáng đổi lấy dòng hơi so le.
 */
const PHAT_CHE_TEN = 400;
const THUONG_NGAT_Y = 100;

/**
 * NGẮT CÂN — CÙNG SỐ DÒNG với phép ngắt tham lam 42 ký tự (`ngatDong`, như Concat), nhưng chỗ ngắt chọn
 * bằng quy hoạch động trên ranh giới từ: cực tiểu Σ(độ dài dòng − trung bình)² + phạt chẻ tên riêng −
 * thưởng ngắt sau dấu ngắt ý; mỗi dòng ≤ 42 (từ dài hơn đứng riêng, không chặt). Tham lam thuần để lại
 * đuôi mồ côi và chẻ tên: «…nhận em Nguyễn Thị Phương» / «Thảo…», «…lúc 3.5 giờ» / «chiều!» — một cue
 * 1 giây chỉ có một chữ. Không bao giờ nhiều cue hơn tham lam (tham lam là số dòng NHỎ NHẤT ở 42, và
 * chính cách ngắt tham lam là một nghiệm hợp lệ nên quy hoạch luôn có nghiệm).
 */
function ngatCan(cau: string): string[] {
  const thamLam = ngatDong([cau], KY_TU_MOT_DONG_PHU_DE, demKyTu);
  const n = thamLam.length;
  if (n < 2) return thamLam;
  const tu = cau.split(/\s+/).filter(Boolean);
  const m = tu.length;
  const tienTo = [0];
  for (const t of tu) tienTo.push(tienTo[tienTo.length - 1] + demKyTu(t));
  const doDai = (i: number, j: number) => tienTo[j] - tienTo[i] + (j - i - 1);
  const trungBinh = doDai(0, m) / n;
  /** Phạt/thưởng chỗ ngắt TRƯỚC từ `j` (giữa từ j−1 và j). */
  const phat = (j: number) =>
    NGAT_Y.test(tu[j - 1]) ? -THUONG_NGAT_Y : CHU_HOA.test(tu[j - 1]) && CHU_HOA.test(tu[j]) ? PHAT_CHE_TEN : 0;
  const chiPhi = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(Infinity));
  const tuDau = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(-1));
  chiPhi[0][0] = 0;
  for (let k = 1; k <= n; k += 1) {
    for (let j = 1; j <= m; j += 1) {
      for (let i = j - 1; i >= 0; i -= 1) {
        const d = doDai(i, j);
        if (j - i > 1 && d > KY_TU_MOT_DONG_PHU_DE) break;
        if (chiPhi[k - 1][i] === Infinity) continue;
        const c = chiPhi[k - 1][i] + (d - trungBinh) ** 2 + (j < m ? phat(j) : 0);
        if (c < chiPhi[k][j]) {
          chiPhi[k][j] = c;
          tuDau[k][j] = i;
        }
      }
    }
  }
  if (chiPhi[n][m] === Infinity) return thamLam;
  const ra: string[] = [];
  for (let k = n, j = m; k >= 1; k -= 1) {
    const i = tuDau[k][j];
    ra.unshift(tu.slice(i, j).join(' '));
    j = i;
  }
  return ra;
}

/** Một dòng phụ đề sinh từ lời dán: chữ + bao lâu nó nên ở trên hình (giây, CHƯA co). */
export interface DongKichBan {
  chu: string;
  giay: number;
}

/**
 * Lời dán ⇒ các dòng phụ đề. Xuống dòng người gõ là một chỗ ngắt họ muốn; trong một đoạn, mỗi câu
 * là một dòng; câu dài hơn `KY_TU_MOT_DONG_PHU_DE` ngắt ở ranh giới từ bằng `ngatDong` (thước đếm
 * ký tự), cân cho các dòng đều nhau (`ngatCan`). Thời lượng = ký tự ÷ `cps`, kẹp [`GIAY_DONG_MIN`; `GIAY_DONG_MAX`].
 */
export function dongTuKichBan(kichBan: string, cps: number = CPS_MAC_DINH): DongKichBan[] {
  const nhip = Number.isFinite(cps) ? Math.min(CPS_MAX, Math.max(CPS_MIN, cps)) : CPS_MAC_DINH;
  const ra: DongKichBan[] = [];
  for (const doan of kichBan.normalize('NFC').split(/\r\n|\r|\n/)) {
    for (const cau of tachCau(doan)) {
      for (const chu of ngatCan(cau)) {
        const giay = Math.min(GIAY_DONG_MAX, Math.max(GIAY_DONG_MIN, demKyTu(chu) / nhip));
        ra.push({ chu, giay });
      }
    }
  }
  return ra;
}

/**
 * Mốc bắt đầu (giờ cue: giờ NGUỒN tính từ đầu clip) cho lời dán: ĐẦU PHÁT nếu nó nằm trong thân clip
 * và còn chỗ cho ít nhất một dòng ngắn nhất đã co; không thì ĐẦU CLIP. Đổi trục qua `cueTuThuoc` —
 * cặp đổi cue ↔ thước duy nhất (`phuDeLane.ts`), không tự trừ `timelineStart`.
 */
export function diemBatDauKichBan(
  segment: VideoSegment,
  giayThuoc: number,
): { batDau: number; tuDauPhat: boolean; daiClip: number } {
  const daiClip = doDaiDoanNguon(segment);
  /* Gốc cue trên thước là `dauCueCuaClip` (đầu clip + phần GIỮ KHUNG đầu, HM-FC-07) — cùng gốc khung xem và
     `.ass` dùng; clip không giữ khung ⇒ `+ 0`, đúng `timelineClipStartOf` từng bit. */
  const g = cueTuThuoc(dauCueCuaClip(segment), rateCuaClip(segment), giayThuoc);
  const vua = Number.isFinite(g) && g >= 0 && g <= daiClip - GIAY_DONG_MIN * HE_SO_CO_TOI_THIEU;
  return { batDau: vua ? tronMs(g) : 0, tuDauPhat: vua, daiClip };
}

/** Kết quả đặt lời dán vào băng của một clip. */
export interface KetQuaDatKichBan {
  /** Băng MỚI (đã sắp theo mốc, không cue nào chồng cue nào). `null` khi không đặt được. */
  cues: CuePhuDe[] | null;
  soDongMoi: number;
  /** Cue cũ chồng lên quãng lời mới ⇒ bị thay (không bao giờ để hai dòng đè nhau — tường ① của lane). */
  soDongThay: number;
  /** 1 = đúng nhịp; < 1 = đã co nhịp cho vừa phần clip còn lại. */
  heSo: number;
  /** Tổng thời lượng lời theo nhịp đã chọn (chưa co) và quãng thật sự chiếm, giây. */
  tongGiay: number;
  batDau: number;
  ketThuc: number;
  /** Phần clip còn lại sau mốc bắt đầu, giây nguồn. */
  conLai: number;
  lyDo?: 'rong' | 'khongVua';
}

/**
 * Đặt các dòng NỐI NHAU từ `batDau`, trong thân clip `[0, daiClip]` (tường ② của lane). Lời dài hơn
 * phần còn lại ⇒ co nhịp đều (không dưới `HE_SO_CO_TOI_THIEU`, quá thế thì trả `khongVua`). Cue cũ
 * nào chồng lên quãng mới ⇒ thay; cue ngoài quãng giữ nguyên. Mốc tính từ TỔNG TIỀN TỐ (không cộng dồn
 * từng bước) nên tổng thời lượng đúng tới mili-giây, và cue sau bắt đầu ĐÚNG mốc cue trước kết thúc.
 */
export function datKichBan(
  cuCu: readonly CuePhuDe[],
  dong: readonly DongKichBan[],
  batDau: number,
  daiClip: number,
): KetQuaDatKichBan {
  const tongGiay = dong.reduce((s, d) => s + d.giay, 0);
  const conLai = Math.max(0, daiClip - batDau);
  const trong: KetQuaDatKichBan = {
    cues: null, soDongMoi: 0, soDongThay: 0, heSo: 1, tongGiay, batDau, ketThuc: batDau, conLai,
  };
  if (dong.length === 0) return { ...trong, lyDo: 'rong' };
  const heSo = tongGiay <= conLai ? 1 : conLai / tongGiay;
  if (heSo < HE_SO_CO_TOI_THIEU) return { ...trong, heSo, lyDo: 'khongVua' };

  const moi: CuePhuDe[] = [];
  let tienTo = 0;
  let mocTruoc = tronMs(batDau);
  for (const d of dong) {
    tienTo += d.giay;
    const moc = Math.min(daiClip, tronMs(batDau + tienTo * heSo));
    moi.push({ batDau: mocTruoc, ketThuc: moc, chu: d.chu });
    mocTruoc = moc;
  }
  const a = moi[0].batDau;
  const b = moi[moi.length - 1].ketThuc;
  const giu = cuCu.filter((c) => !(c.batDau < b && c.ketThuc > a));
  const cues = [...giu, ...moi].sort((x, y) => x.batDau - y.batDau);
  return {
    cues, soDongMoi: moi.length, soDongThay: cuCu.length - giu.length, heSo, tongGiay, batDau: a, ketThuc: b, conLai,
  };
}

/* ═════════════════════════════════════════ (b) NHẬP FILE ═════════════════════════════════════════ */

export type LoaiFilePhuDe = 'srt' | 'ass';

/** Đuôi file ⇒ loại. `.ssa` là ASS đời trước — cùng khối `[Events]`, cùng bộ đọc. */
export function loaiFilePhuDe(ten: string): LoaiFilePhuDe | null {
  const duoi = /\.([^.\\/]+)$/.exec(ten.trim())?.[1]?.toLowerCase();
  if (duoi === 'srt') return 'srt';
  if (duoi === 'ass' || duoi === 'ssa') return 'ass';
  return null;
}

export type BangMa = 'utf-8' | 'utf-16le' | 'utf-16be' | 'windows-1258';

/**
 * Byte ⇒ chữ. BOM UTF-16 ⇒ UTF-16; không thì UTF-8 NGHIÊM (byte hỏng là ném); hỏng ⇒ Windows-1258 —
 * bảng mã tiếng Việt của Windows mà phụ đề Việt đời cũ hay mang. Đọc UTF-8 lỏng thì mọi chữ có dấu
 * thành «�» mà không ai biết vì sao; nên bảng mã đã dùng được trả ra để panel nói.
 */
export function giaiMaFileChu(bytes: Uint8Array): { chu: string; bangMa: BangMa } {
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    return { chu: new TextDecoder('utf-16le').decode(bytes), bangMa: 'utf-16le' };
  }
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    return { chu: new TextDecoder('utf-16be').decode(bytes), bangMa: 'utf-16be' };
  }
  try {
    return { chu: new TextDecoder('utf-8', { fatal: true }).decode(bytes), bangMa: 'utf-8' };
  } catch {
    return { chu: new TextDecoder('windows-1258').decode(bytes), bangMa: 'windows-1258' };
  }
}

/**
 * Bỏ THẺ ĐỊNH DẠNG khỏi chữ một dòng `.srt`: `<i>`, `<b>`, `<u>`, `<s>`, `<font …>` và khối lệnh ASS
 * `{\an8}` mà vài công cụ nhét vào `.srt`. Giữ chúng là libass vẽ nguyên văn «<i>» lên băng giao khách
 * (`thoatAss` chỉ thoát `{`, không hiểu thẻ HTML). Chữ «<3» hay «a < b» không phải thẻ ⇒ giữ.
 */
export function boTheSrt(chu: string): string {
  return chu
    .replace(/<\/?(?:i|b|u|s)>/gi, '')
    .replace(/<\/?font(?:\s[^>]*)?>/gi, '')
    .replace(/\{\\[^}]*\}/g, '');
}

/**
 * Chữ của một ô Text ASS ⇒ chữ trần: bỏ khối lệnh `{…}` (và phần VẼ giữa `{\p1}` … `{\p0}` — đó là
 * đường vẽ vector, không phải chữ), `\N`/`\n` ⇒ xuống dòng, `\h` ⇒ khoảng trắng, `\{` `\}` ⇒ ngoặc
 * thật (đúng cách `thoatAss` của SKY ghi chúng — file SKY tự sinh nhập lại ra đúng chữ).
 */
export function chuTuAss(text: string): string {
  let ra = '';
  let dangVe = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === '\\' && i + 1 < text.length) {
      const sau = text[i + 1];
      if (sau === 'N' || sau === 'n') { if (!dangVe) ra += '\n'; i += 1; continue; }
      if (sau === 'h') { if (!dangVe) ra += ' '; i += 1; continue; }
      if (sau === '{' || sau === '}') { if (!dangVe) ra += sau; i += 1; continue; }
    }
    if (ch === '{') {
      const dong = text.indexOf('}', i + 1);
      if (dong < 0) break; // khối lệnh không đóng: libass bỏ cả phần sau — ta cũng vậy.
      const lenh = text.slice(i + 1, dong);
      const ve = /\\p(\d+)/.exec(lenh);
      if (ve) dangVe = Number(ve[1]) > 0;
      i = dong;
      continue;
    }
    if (!dangVe) ra += ch;
  }
  return ra;
}

/** `h:mm:ss.cc` của ASS ⇒ giây. Phần lẻ đọc như số thập phân (cc = phần trăm giây, nhiều chữ số hơn vẫn đúng). */
function docMocAss(s: string): number | null {
  const m = /^(\d+):(\d{1,2}):(\d{1,2})(?:[.,](\d+))?$/.exec(s.trim());
  if (!m) return null;
  return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) + (m[4] ? Number(`0.${m[4]}`) : 0);
}

/** Cột mặc định khi file thiếu dòng `Format:` của `[Events]` — đúng khuôn v4+ mà `sinhAss` ghi. */
const COT_ASS_MAC_DINH = ['layer', 'start', 'end', 'style', 'name', 'marginl', 'marginr', 'marginv', 'effect', 'text'];

/**
 * ĐỌC `.ass`/`.ssa` ⇒ cue (chưa chuẩn hoá chồng mốc — xem `chuanHoaCueNhap`). Chỉ dòng `Dialogue:`
 * trong `[Events]`; `Comment:` bỏ. Ô Text là ô CUỐI và được chứa dấu phẩy ⇒ tách đúng (số cột − 1) lần.
 * Không ném: dòng hỏng bị bỏ, dòng lành đi tiếp (cùng luật `docSrt`).
 */
export function docAss(raw: string): CuePhuDe[] {
  const text = catBom(raw).replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const ra: CuePhuDe[] = [];
  let trongEvents = false;
  let cot = COT_ASS_MAC_DINH;
  for (const dong of text.split('\n')) {
    const d = dong.trim();
    if (/^\[.*\]$/.test(d)) {
      trongEvents = d.toLowerCase() === '[events]';
      continue;
    }
    if (!trongEvents) continue;
    const hai = d.indexOf(':');
    if (hai < 0) continue;
    const loai = d.slice(0, hai).trim().toLowerCase();
    const than = d.slice(hai + 1).replace(/^\s+/, '');
    if (loai === 'format') {
      cot = than.split(',').map((c) => c.trim().toLowerCase());
      continue;
    }
    if (loai !== 'dialogue') continue;
    const o: string[] = [];
    let con = than;
    for (let k = 0; k < cot.length - 1; k += 1) {
      const p = con.indexOf(',');
      if (p < 0) break;
      o.push(con.slice(0, p));
      con = con.slice(p + 1);
    }
    o.push(con);
    if (o.length !== cot.length) continue;
    const batDau = docMocAss(o[cot.indexOf('start')] ?? '');
    const ketThuc = docMocAss(o[cot.indexOf('end')] ?? '');
    const iText = cot.indexOf('text');
    if (batDau === null || ketThuc === null || iText < 0) continue;
    const chu = chuTuAss(o[iText]).split('\n').map((x) => x.trim()).filter(Boolean).join('\n');
    if (!chu) continue;
    ra.push({ batDau, ketThuc, chu });
  }
  return ra;
}

/**
 * CHUẨN HOÁ băng nhập về đúng luật của lane (`phuDeLane.ts`): sắp theo mốc; cue CÙNG mốc bắt đầu
 * (ASS hay có hai dòng cùng giờ — trên/dưới, hay nhân lớp hiệu ứng) ⇒ GỘP một cue (trùng chữ ⇒ giữ
 * một); cue chồng cue sau ⇒ cắt đuôi tại mốc cue sau (tường ①). Chữ về NFC. Cue ngắn hơn
 * `SAN_THOI_LUONG_CUE` được kéo tới sàn (cùng sàn với `docSrt`, không vứt chữ).
 */
export function chuanHoaCueNhap(cues: readonly CuePhuDe[]): CuePhuDe[] {
  const sach = cues
    .filter((c) => Number.isFinite(c.batDau) && Number.isFinite(c.ketThuc) && c.batDau >= 0)
    .map((c) => ({
      batDau: c.batDau,
      ketThuc: Math.max(c.ketThuc, c.batDau + SAN_THOI_LUONG_CUE),
      chu: c.chu.normalize('NFC').trim(),
    }))
    .filter((c) => c.chu)
    .sort((x, y) => x.batDau - y.batDau || x.ketThuc - y.ketThuc);
  const ra: CuePhuDe[] = [];
  for (const c of sach) {
    const truoc = ra[ra.length - 1];
    if (truoc && c.batDau < truoc.ketThuc) {
      if (c.batDau - truoc.batDau < SAN_THOI_LUONG_CUE) {
        const dongDaCo = truoc.chu.split('\n');
        const them = c.chu.split('\n').filter((x) => !dongDaCo.includes(x));
        ra[ra.length - 1] = {
          batDau: truoc.batDau,
          ketThuc: Math.max(truoc.ketThuc, c.ketThuc),
          chu: them.length ? `${truoc.chu}\n${them.join('\n')}` : truoc.chu,
        };
        continue;
      }
      ra[ra.length - 1] = { ...truoc, ketThuc: c.batDau };
    }
    ra.push(c);
  }
  return ra;
}

/** Kết quả nhập một file phụ đề vào MỘT clip. */
export interface KetQuaNhapFile {
  loai: LoaiFilePhuDe;
  bangMa: BangMa;
  /** Cue đã chuẩn hoá, ĐÃ đặt vào thân clip (giờ cue). Rỗng ⇒ file không có dòng nào dùng được. */
  cues: CuePhuDe[];
  /** Mốc trong file tính theo FILE NGUỒN (không phải đầu clip) ⇒ đã dời về đầu clip. */
  theoGioNguon: boolean;
  /** Dòng nằm ngoài thân clip ⇒ không nhập (file trên đĩa vẫn còn đủ). */
  soNgoaiClip: number;
}

/** Giữ phần cue nằm trong `[0, daiClip]`, cắt mép; phần còn lại ngắn hơn sàn ⇒ bỏ. */
function vaoThanClip(cues: readonly CuePhuDe[], daiClip: number): CuePhuDe[] {
  const ra: CuePhuDe[] = [];
  for (const c of cues) {
    const batDau = Math.max(0, c.batDau);
    const ketThuc = Math.min(daiClip, c.ketThuc);
    if (ketThuc - batDau >= SAN_THOI_LUONG_CUE) ra.push(batDau === c.batDau && ketThuc === c.ketThuc ? c : { ...c, batDau, ketThuc });
  }
  return ra;
}

/**
 * NHẬP một file phụ đề vào clip `segment`. Mốc trong file mặc định tính từ ĐẦU CLIP — đúng quy ước
 * của nút «Lưu .srt» (lưu rồi nhập lại là trùng từng byte). Nhưng file làm cho CẢ video nguồn (clip cắt
 * từ giữa băng lễ) thì mốc tính từ đầu file nguồn: khi ĐỌC THEO GIỜ NGUỒN đặt được NHIỀU dòng vào thân
 * clip hơn đọc theo đầu clip, file được dời về đầu clip — và panel nói ra điều ấy (một ⌘Z là về).
 * Hoà thì giữ quy ước đầu clip.
 */
export function nhapFilePhuDe(
  tenFile: string,
  bytes: Uint8Array,
  segment: Pick<VideoSegment, 'startTime' | 'endTime'>,
): KetQuaNhapFile | null {
  const loai = loaiFilePhuDe(tenFile);
  if (!loai) return null;
  const { chu, bangMa } = giaiMaFileChu(bytes);
  const tho =
    loai === 'srt'
      ? docSrt(chu).map((c) => ({ ...c, chu: boTheSrt(c.chu).split('\n').map((x) => x.trim()).filter(Boolean).join('\n') }))
      : docAss(chu);
  const cues = chuanHoaCueNhap(tho);
  const daiClip = doDaiDoanNguon(segment);
  const theoClip = vaoThanClip(cues, daiClip);
  const lech = segment.startTime;
  const theoNguon =
    lech > 0
      ? vaoThanClip(cues.map((c) => ({ ...c, batDau: tronMs(c.batDau - lech), ketThuc: tronMs(c.ketThuc - lech) })), daiClip)
      : theoClip;
  const theoGioNguon = theoNguon.length > theoClip.length;
  const chon = theoGioNguon ? theoNguon : theoClip;
  return { loai, bangMa, cues: chon, theoGioNguon, soNgoaiClip: cues.length - chon.length };
}
