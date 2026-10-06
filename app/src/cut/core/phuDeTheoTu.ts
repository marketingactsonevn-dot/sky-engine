/**
 * PHỤ ĐỀ NỔI THEO TỪNG TỪ (HM-FC-18) — mốc từng từ từ whisper `-dtw`, rồi tô màu dần (karaoke)
 * hoặc hiện dần từng từ. Hàm THUẦN: không I/O, không React — gate `check:cut:phude:karaoke` chạy bằng `tsx`.
 *
 * ═══ ĐO TRƯỚC KHI LÀM (điều kiện dừng của đặc tả) — số đo 24/09, whisper-cli v1.9.3 của app ═══
 *   · `-ojf` đã có `tokens[].offsets` (nhờ `-ml`), nhưng mốc ấy KHÔNG dùng được: token đầu mỗi đoạn dồn về
 *     đúng mốc đầu đoạn (7 token «Cô dâu là Nguyễ» cùng 5,320 s), sai số trung vị 250 ms trên giọng đọc
 *     có mốc thật, 0,4–3,7 s trên tiếng người thật.
 *   · `-dtw large.v3.turbo` cho `tokens[].t_dtw` (đơn vị 10 ms) — NHƯNG whisper.cpp tắt DTW IM LẶNG khi
 *     flash-attention bật (mặc định bật): stderr in «dtw_token_timestamps is not supported with flash_attn
 *     - disabling», JSON ra `t_dtw: -1`. Phải kèm `-nfa`. Đó là lý do cặp cờ ở `buildNgheArgs`.
 *   · Với `--vad` (app bật mặc định), whisper.cpp đổi giờ ĐOẠN về giờ gốc nhưng KHÔNG đổi giờ token:
 *     `t_dtw` nằm trên trục tiếng ĐÃ CẮT LẶNG — lệch −0,6…−1,0 s trên băng thử, vài giây trên băng thật.
 *     Bảng đổi giờ chỉ có trong stderr (`vad_segment_info`) ⇒ `docBangVad` + `doiGioVad` dựng lại ĐÚNG
 *     phép `map_processed_to_original_time` (src/whisper.cpp, v1.9.3). Thiếu bảng ⇒ KHÔNG ghi mốc từ.
 *   · Chọn ước lượng mốc đầu từ (giọng `vi-VN` của máy + mốc thật từ marker `.word` của AVSpeechSynthesizer,
 *     3 đoạn lời thề, 125 từ): `t_dtw` của token đầu từ TRỄ +144 ms; lấy TRUNG ĐIỂM giữa token cuối từ
 *     trước và token đầu từ này ⇒ trung vị 27 ms, 100 % ≤ 150 ms; từ đầu đoạn (không có từ trước) lấy
 *     `t_dtw − 0,10 s`. Trên tiếng người thật (mốc thật = chỗ tiếng bật lên sau quãng lặng ≥ 250 ms):
 *     trung vị 75–150 ms.
 *
 * Ý tưởng hộp-từng-từ học từ repo Concat (AGPL-3.0: crate chữ + RevealMap của shader — chia ĐỀU theo thời
 * gian, không bám lời thật); viết lại theo cách SKY, bám mốc token. `\kf` là chuẩn ASS công khai.
 *
 * MỘT NGUỒN SỰ THẬT cho cả hai đầu: `mocTuCue` → `sinhAss` (libass đốt ra file) VÀ `trangThaiTu`
 * (khung xem trước tô từ theo giờ). Không đầu nào tự tính mốc từ riêng.
 */
import type { CuePhuDe, TuPhuDe } from '../services/phuDeService';
import { docKhucVad } from './vungLoi';

/** Một từ tô tối đa bấy nhiêu giây: nghỉ dài hơn thì từ đứng tô xong rồi CHỜ, không bò chậm qua quãng lặng. */
export const TRAN_TO_TU = 1;
/** «Hiện dần»: mỗi từ mờ → rõ trong bấy nhiêu giây kể từ mốc của nó (\t của libass, alpha của canvas). */
export const HIEN_DAN_GIAY = 0.15;
/** Từ ĐẦU một đoạn whisper không có token trước để lấy trung điểm ⇒ lùi `t_dtw` bấy nhiêu (độ trễ đo được). */
export const LUI_TU_DAU_DOAN = 0.1;

/** Một từ ĐANG HIỆN (chữ cue hiện tại) + mốc hiệu dụng. `sau` = khoảng trắng/xuống dòng theo sau, giữ nguyên. */
export interface TuHieuDung {
  chu: string;
  sau: string;
  batDau: number;
  /** Hết tô (karaoke) — ≤ mốc từ kế, ≤ `batDau + TRAN_TO_TU`, ≤ cuối cue. */
  ketThuc: number;
}

/** Tách chữ cue thành từ + khoảng trắng theo sau (giữ `\n` người gõ). `dau` = khoảng trắng mở đầu. */
export function tachTu(chu: string): { dau: string; tu: Array<{ chu: string; sau: string }> } {
  const dau = /^\s*/.exec(chu)?.[0] ?? '';
  const tu: Array<{ chu: string; sau: string }> = [];
  const re = /(\S+)(\s*)/g;
  re.lastIndex = dau.length;
  for (let m = re.exec(chu); m; m = re.exec(chu)) tu.push({ chu: m[1], sau: m[2] });
  return { dau, tu };
}

/** Khoá so từ: NFC, chữ thường, bỏ dấu câu — «Ánh,» khớp «ánh». Chỉ chữ/số Unicode còn lại. */
export function khoaTu(s: string): string {
  return s.normalize('NFC').toLocaleLowerCase('vi').replace(/[^\p{L}\p{N}]/gu, '');
}

/** Trọng số chia thời gian của một từ = số ký tự NFC (≥ 1) — «chia đều theo ký tự» của đặc tả. */
function trongSo(s: string): number {
  return Math.max(1, [...s.normalize('NFC')].length);
}

/**
 * KHỚP từ nghe ↔ từ hiện bằng dãy con chung dài nhất trên `khoaTu` (≤ vài chục từ một cue ⇒ O(n·m) rẻ).
 * Trả chỉ số từ nghe cho từng từ hiện, hoặc -1.
 */
function khopTu(hien: string[], nghe: string[]): number[] {
  const n = hien.length;
  const m = nghe.length;
  const L: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) {
      L[i][j] = hien[i] && hien[i] === nghe[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
    }
  }
  const ra = new Array<number>(n).fill(-1);
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (hien[i] && hien[i] === nghe[j]) {
      ra[i] = j;
      i += 1;
      j += 1;
    } else if (L[i + 1][j] >= L[i][j + 1]) i += 1;
    else j += 1;
  }
  return ra;
}

/**
 * MỐC HIỆU DỤNG của từng từ ĐANG HIỆN trong cue — hàm DUY NHẤT mà `sinhAss` và khung xem trước đọc.
 *
 *   1. Từ hiện khớp được một từ nghe (`khoaTu` bằng nhau, theo thứ tự) ⇒ lấy mốc nghe. Sửa chữ cue (viết hoa
 *      tên riêng, «Thay tất cả», sửa một từ nghe sai) chỉ làm rơi mốc của đúng từ bị đổi.
 *   2. Từ không khớp ⇒ chia đều THEO KÝ TỰ giữa hai mốc neo hai bên (đầu cue / cuối cue làm neo biên).
 *      Cue không có `tu` (nhập .srt, dán lời, nghe không bật mốc từ) ⇒ cả cue chia đều theo ký tự.
 *   3. Kẹp trong [đầu cue, cuối cue], không lùi; hết tô = min(mốc từ kế, mốc + TRAN_TO_TU, cuối cue).
 */
export function mocTuCue(cue: Pick<CuePhuDe, 'batDau' | 'ketThuc' | 'chu' | 'tu'>): TuHieuDung[] {
  const { tu: hien } = tachTu(cue.chu);
  const n = hien.length;
  if (n === 0) return [];
  const a = cue.batDau;
  const b = Math.max(cue.ketThuc, a);
  const kep = (x: number) => Math.min(b, Math.max(a, x));

  const moc = new Array<number | undefined>(n).fill(undefined);
  const nghe = (cue.tu ?? []).filter((w) => Number.isFinite(w.batDau) && typeof w.chu === 'string');
  if (nghe.length > 0) {
    const cap = khopTu(hien.map((w) => khoaTu(w.chu)), nghe.map((w) => khoaTu(w.chu)));
    let truoc = a;
    for (let i = 0; i < n; i += 1) {
      if (cap[i] < 0) continue;
      const t = kep(nghe[cap[i]].batDau);
      // Mốc nghe lùi (hiếm — DTW luôn tiến) ⇒ bỏ neo ấy, để từ ấy chia đều như từ không khớp.
      if (t < truoc) continue;
      moc[i] = t;
      truoc = t;
    }
  }

  // Lấp từ không có neo: giữa neo trái (từ li, mốc tL) và neo phải (từ ri, mốc tR), các từ li..ri-1 chia
  // [tL, tR] theo ký tự. Neo biên: trái = đầu cue (li = -1, trọng số 0), phải = cuối cue (ri = n).
  const ra = new Array<number>(n);
  let li = -1;
  let tL = a;
  for (let k = 0; k <= n; k += 1) {
    if (k < n && moc[k] === undefined) continue;
    const tR = k < n ? (moc[k] as number) : b;
    const tu0 = Math.max(0, li);
    let tong = 0;
    for (let q = tu0; q < k; q += 1) tong += trongSo(hien[q].chu);
    let tich = 0;
    for (let q = tu0; q < k; q += 1) {
      ra[q] = q === li ? tL : tong > 0 ? tL + ((tR - tL) * tich) / tong : tL;
      tich += trongSo(hien[q].chu);
    }
    if (k < n) {
      ra[k] = tR;
      li = k;
      tL = tR;
    }
  }

  return hien.map((w, k) => {
    const batDau = kep(ra[k]);
    const ke = k + 1 < n ? kep(ra[k + 1]) : b;
    return { chu: w.chu, sau: w.sau, batDau, ketThuc: Math.max(batDau, Math.min(ke, batDau + TRAN_TO_TU, b)) };
  });
}

/**
 * TRẠNG THÁI từng từ tại `giay` (giờ cue) — 0..1. Karaoke: phần đã tô của từ; hiện dần: độ rõ của từ.
 * Khung xem trước đọc đúng hàm này trên đúng `mocTuCue` mà `sinhAss` đã đổi ra `\kf` / `\t` (lệch ≤ 10 ms
 * do ASS làm tròn centi-giây — gate đo).
 */
export function trangThaiTu(ds: readonly TuHieuDung[], giay: number, kieu: 'karaoke' | 'hienDan'): number[] {
  return ds.map((w) => {
    if (kieu === 'hienDan') return Math.min(1, Math.max(0, (giay - w.batDau) / HIEN_DAN_GIAY));
    const dai = w.ketThuc - w.batDau;
    if (!(dai > 0)) return giay >= w.batDau ? 1 : 0;
    return Math.min(1, Math.max(0, (giay - w.batDau) / dai));
  });
}

/** Dời mốc từ theo cue (kéo cả ô trên lane): lời trong ô đi cùng ô. Làm tròn ms như mọi mốc cue. */
export function doiMocTu(tu: readonly TuPhuDe[], lech: number): TuPhuDe[] {
  return tu.map((w) => ({ ...w, batDau: Math.round((w.batDau + lech) * 1000) / 1000 }));
}

/* ═══════════════════ ĐỌC MỐC TỪ TỪ ĐẦU RA CỦA whisper-cli (`-ojf` + `-dtw`) ═══════════════════ */

/** Một điểm của bảng đổi giờ VAD — centi-giây, y như `vad_time_mapping` của whisper.cpp. */
export interface DiemVad {
  xuLy: number;
  goc: number;
}

/** Quãng lặng whisper.cpp chèn giữa hai khúc tiếng khi cắt VAD (`silence_samples = 0.1 * SR`) — cs. */
const LANG_CHEN_CS = 10;

/**
 * Dựng lại BẢNG ĐỔI GIỜ VAD từ stderr của whisper-cli — đúng thứ tự dựng của whisper.cpp v1.9.3
 * (`whisper_vad` … «Created time mapping table»): mỗi khúc cho (vad_start→orig_start), (vad_end→orig_end);
 * giữa hai khúc có quãng lặng 10 cs: (vad_start kế − 10 → orig_end), (vad_start kế → orig_start kế).
 * Sắp theo giờ đã xử lý, bỏ điểm trùng giờ xử lý. Không có dòng nào ⇒ mảng rỗng.
 */
export function docBangVad(stderr: string): DiemVad[] {
  /* Dòng `vad_segment_info` đọc ở MỘT chỗ (`docKhucVad`, core/vungLoi.ts — lặp ⇒ một khúc, sắp theo giờ cắt ghép). */
  const khuc = docKhucVad(stderr);
  const diem: DiemVad[] = [];
  khuc.forEach(({ gocDau: oS, gocCuoi: oE, vadDau: vS, vadCuoi: vE }, i) => {
    diem.push({ xuLy: vS, goc: oS }, { xuLy: vE, goc: oE });
    const ke = khuc[i + 1];
    if (ke) diem.push({ xuLy: ke.vadDau - LANG_CHEN_CS, goc: oE }, { xuLy: ke.vadDau, goc: ke.gocDau });
  });
  diem.sort((x, y) => x.xuLy - y.xuLy);
  return diem.filter((d, i) => i === 0 || d.xuLy !== diem[i - 1].xuLy);
}

/** `map_processed_to_original_time` của whisper.cpp — nội suy tuyến tính, chia NGUYÊN như C++ (cs). */
export function doiGioVad(cs: number, bang: readonly DiemVad[]): number {
  if (bang.length === 0) return cs;
  if (cs <= bang[0].xuLy) return bang[0].goc;
  const cuoi = bang[bang.length - 1];
  if (cs >= cuoi.xuLy) return cuoi.goc;
  let lo = 0;
  let hi = bang.length - 1;
  while (lo < hi) {
    const giua = (lo + hi) >> 1;
    if (bang[giua].xuLy < cs) lo = giua + 1;
    else hi = giua;
  }
  const tren = bang[lo];
  if (tren.xuLy === cs) return tren.goc;
  const duoi = bang[lo - 1];
  const dx = tren.xuLy - duoi.xuLy;
  if (dx === 0) return duoi.goc;
  return duoi.goc + Math.trunc(((cs - duoi.xuLy) * (tren.goc - duoi.goc)) / dx);
}

interface TokenJson {
  text?: string;
  t_dtw?: number;
}

/**
 * Đọc `.json` (`-ojf`) của một lượt nghe có `-dtw` → hàm tra MỐC TỪNG TỪ theo mốc BẮT ĐẦU (ms) của cue —
 * cùng cách khớp `.srt` ↔ `.json` của `docTinCayJson` (mốc đoạn JSON và mốc SRT cùng sinh từ một `t0`).
 *
 * Gom token thành từ: token mở bằng dấu cách = từ mới (tiếng Việt: một âm tiết), token dính = phần tiếp
 * («Ngu»+«y»+«ễ»+«n»), token chỉ có dấu câu dính vào từ trước, token đặc biệt `[_…]` bỏ.
 * `bangVad`: `null` = lượt nghe KHÔNG bật VAD (giờ token đã là giờ gốc); mảng RỖNG = có VAD mà không đọc
 * được bảng ⇒ không trả mốc nào (mốc lệch cả giây còn tệ hơn chia đều). JSON hỏng / không có `t_dtw` ⇒
 * hàm trả `undefined` cho mọi cue.
 */
export function docMocTuJson(raw: string, bangVad: readonly DiemVad[] | null): (cue: Pick<CuePhuDe, 'batDau'>) => TuPhuDe[] | undefined {
  const theoMoc = new Map<number, TuPhuDe[]>();
  const tra = (cue: Pick<CuePhuDe, 'batDau'>) => theoMoc.get(Math.round(cue.batDau * 1000));
  if (bangVad && bangVad.length === 0) return tra;
  const doi = (cs: number) => (bangVad ? doiGioVad(cs, bangVad) : cs);
  let j: { transcription?: Array<{ offsets?: { from?: number }; text?: string; tokens?: TokenJson[] }> };
  try {
    j = JSON.parse(raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw);
  } catch {
    return tra;
  }
  for (const doan of j.transcription ?? []) {
    const from = doan.offsets?.from;
    if (typeof from !== 'number') continue;
    const tu: Array<{ chu: string; dau: number; cuoi: number }> = [];
    let dauDoan = true;
    for (const tk of doan.tokens ?? []) {
      const x = tk.text ?? '';
      if (x.startsWith('[_')) continue;
      if (typeof tk.t_dtw !== 'number' || tk.t_dtw < 0) continue;
      const cs = doi(tk.t_dtw);
      const moi = dauDoan || (x.startsWith(' ') && khoaTu(x) !== '') || tu.length === 0;
      if (moi) tu.push({ chu: x.trim(), dau: cs, cuoi: cs });
      else {
        const w = tu[tu.length - 1];
        w.chu += x.trimEnd();
        w.cuoi = cs;
      }
      dauDoan = false;
    }
    /* Chữ của từ lấy từ `text` của ĐOẠN khi số từ khớp: token là mảnh byte BPE, một ký tự có dấu có thể
       bị chẻ giữa hai token (JSON khi ấy mang «�»); `text` của đoạn luôn là UTF-8 trọn. */
    const chuDoan = (doan.text ?? '').trim().split(/\s+/).filter(Boolean);
    const dungChuDoan = chuDoan.length === tu.length;
    const ra: TuPhuDe[] = [];
    tu.forEach((w, k) => {
      const chu = (dungChuDoan ? chuDoan[k] : w.chu).normalize('NFC');
      if (!chu) return;
      const cs = k === 0 ? w.dau - LUI_TU_DAU_DOAN * 100 : (tu[k - 1].cuoi + w.dau) / 2;
      ra.push({ batDau: Math.max(0, Math.round(cs)) / 100, chu });
    });
    if (ra.length > 0) theoMoc.set(Math.round(from), ra);
  }
  return tra;
}
