/**
 * VÙNG LỜI — giữ mốc phụ đề MỊN khi dùng VAD: LỌC cue theo vùng lời thay vì CẮT tiếng (HM-AI-03, 24/09).
 * Hàm THUẦN: không I/O, không React — gate `check:cut:phude:vad` chạy bằng `tsx`.
 *
 * ═══ VÌ SAO ═══
 * Từ 04/09 lượt nghe bật `--vad` (Silero, model `TEN_MODEL_VAD` đóng kèm app) — cách DUY NHẤT tại whisper cho
 * 0 cue trên im lặng/nhạc. Cái giá: whisper chỉ nghe tiếng ĐÃ CẮT GHÉP (các khúc lời nối nhau, chèn 0,1 s
 * lặng), nên nó không còn thấy các quãng nghỉ giữa câu — cue gộp hai câu và vắt qua quãng nghỉ.
 * ĐO 24/09 (whisper-cli v1.9.3 + turbo q5_0 của app, cùng argv trừ `--vad`, qua CHÍNH bộ đọc + lọc của app;
 * đầu ra của các băng ấy lưu thành fixture `scripts/cut/fixtures/phude-vung-loi/`, canh bởi `check:cut:phude:vad`):
 *   · 3 băng có lời so được (viet3 04/09 · nói chuyện tiếng Việt 164 s · hội thảo tiếng Anh 180 s): 34/124
 *     cue của đường `--vad` GỘP ≥ 2 câu của đường không VAD (viet3 1/3: «…chú rể là» 3,05→9,76 s vắt qua
 *     quãng nghỉ 2 s); cặp cue 1–1 lệch mốc trung vị 0,14 s · p90 0,88 s · tối đa 6,64 s.
 *   · Băng hát tiếng Anh có nhạc (tiệc Giáng sinh): đường `--vad` ra 0 dòng (whisper bịa câu outro trên tiếng
 *     đã ghép, bộ lọc câu mẫu bỏ hết) — không VAD ra 9 dòng lời hát.
 * ⇒ Chế độ «lọc theo vùng lời»: MỘT lượt VAD-riêng (whisper-cli `--vad … -d 1`: Silero chạy trên cả băng,
 * giải mã dừng ngay ở «input is too short» — `buildVadRiengArgs`) lấy VÙNG LỜI; lượt nghe chính KHÔNG
 * `--vad` (mốc mịn); rồi bỏ cue không chạm vùng lời. Cue giữ lại mang ĐÚNG mốc của lượt không VAD, từng ms.
 *
 * MỘT chỗ đọc dòng `vad_segment_info` của whisper.cpp: `docKhucVad` — `docBangVad` (mốc từng từ, HM-FC-18)
 * và `docVungLoi` (lọc, HM-AI-03) cùng đọc qua nó.
 */
import type { CuePhuDe } from '../services/phuDeService';

/** Một khúc tiếng Silero tìm thấy, centi-giây (đúng `vad_segment_info` của whisper.cpp v1.9.3). */
export interface KhucVad {
  /** Giờ GỐC của khúc trong băng (orig_start / orig_end). */
  gocDau: number;
  gocCuoi: number;
  /** Giờ trên trục tiếng ĐÃ CẮT GHÉP (vad_start / vad_end). */
  vadDau: number;
  vadCuoi: number;
}

/**
 * Đọc các dòng `whisper_vad: vad_segment_info: orig_start: 5.31, orig_end: 7.36, vad_start: 3.37, vad_end: 5.42`
 * trong stderr của whisper-cli. whisper.cpp in `%.2f` của centi-giây / 100 ⇒ con số trên dòng là GIÂY (đo 24/09:
 * viet3.wav có lời ở 0,03–3,20 · 5,31–7,36 · 9,47–11,29 s — khớp tai nghe và khớp cue của lượt không VAD).
 * Dòng lặp (Rust `nghe_ra_chu` nối ĐỦ các dòng này lên trước đuôi stderr, đuôi có thể chứa lại vài dòng) ⇒ một
 * khúc; sắp theo giờ đã cắt ghép. Không có dòng nào ⇒ mảng rỗng.
 */
export function docKhucVad(stderr: string): KhucVad[] {
  const re = /vad_segment_info: orig_start: ([\d.]+), orig_end: ([\d.]+), vad_start: ([\d.]+), vad_end: ([\d.]+)/g;
  const theoVad = new Map<number, KhucVad>();
  for (let m = re.exec(stderr); m; m = re.exec(stderr)) {
    const [gocDau, gocCuoi, vadDau, vadCuoi] = [m[1], m[2], m[3], m[4]].map((x) => Math.round(Number(x) * 100));
    theoVad.set(vadDau, { gocDau, gocCuoi, vadDau, vadCuoi });
  }
  return [...theoVad.values()].sort((x, y) => x.vadDau - y.vadDau);
}

/**
 * VÙNG LỜI (giây, giờ gốc, sắp tăng) từ stderr của một lượt có `--vad`.
 *   · `null`  = KHÔNG biết (VAD không chạy, hoặc bản whisper-cli khác không in các dòng này) — người gọi
 *              KHÔNG được coi null là «không có lời»: không lọc gì cả.
 *   · `[]`    = VAD chạy xong và nói THẬT là không có lời («Final speech segments after filtering: 0» —
 *              dòng này nằm gần cuối stderr nên luôn còn trong đuôi 8 000 ký tự Rust giữ).
 */
export function docVungLoi(stderr: string): Array<[number, number]> | null {
  const khuc = docKhucVad(stderr);
  if (khuc.length > 0) {
    return khuc.map((k) => [k.gocDau / 100, k.gocCuoi / 100] as [number, number]).sort((x, y) => x[0] - y[0]);
  }
  return /Final speech segments after filtering: 0\b/.test(stderr) ? [] : null;
}

/**
 * ĐỆM quanh mỗi vùng lời khi xét «chạm» (giây). ĐO 24/09 trên 10 băng: mọi cue bịa ở ngoài vùng lời cách vùng
 * gần nhất ≥ 0,45 s (outro trên nhạc: 0,45 … 150 s; vòng lặp bịa trên băng nói chuyện: ≥ 2,2 s); cue lời THẬT
 * không chạm vùng nào chỉ có một — «ổn» cách 0,18 s (mốc cuối câu của whisper trễ hơn khúc Silero). 0,3 s giữ
 * được nó mà không đón lại cue bịa nào. Ngưỡng tỉ lệ chồng (cue phải nằm ≥ x % trong vùng lời) bị loại vì
 * cue thật có tỉ lệ 0,07 · 0,12 · 0,15 · 0,21 (câu dài, lời thưa) — lọc theo tỉ lệ là mất chữ thật.
 */
export const DEM_VUNG_LOI = 0.3;

/**
 * Lọc cue theo vùng lời: GIỮ cue chạm (khoảng mở) ít nhất một vùng lời nới `dem` mỗi phía; BỎ phần còn lại.
 * KHÔNG sửa mốc, không sửa chữ, giữ nguyên thứ tự và tham chiếu cue — lớp này chỉ BỎ.
 * `vung` phải sắp tăng, không chồng nhau (đúng thứ `docVungLoi` trả) ⇒ tìm nhị phân: O(n log m).
 */
export function locTheoVungLoi(
  cues: readonly CuePhuDe[],
  vung: ReadonlyArray<readonly [number, number]>,
  dem: number = DEM_VUNG_LOI,
): { giu: CuePhuDe[]; bo: CuePhuDe[] } {
  const giu: CuePhuDe[] = [];
  const bo: CuePhuDe[] = [];
  for (const c of cues) {
    /* Vùng ĐẦU TIÊN có cuối + đệm > đầu cue: vùng trước nó đã hết trước cue; vùng sau nó bắt đầu còn muộn hơn. */
    let lo = 0;
    let hi = vung.length;
    while (lo < hi) {
      const giua = (lo + hi) >> 1;
      if (vung[giua][1] + dem > c.batDau) hi = giua;
      else lo = giua + 1;
    }
    const v = vung[lo];
    (v && v[0] - dem < c.ketThuc ? giu : bo).push(c);
  }
  return { giu, bo };
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * W02 · VÙNG LỜI → GỢI Ý CẮT (25/09) — kết quả lượt VAD-riêng ĐƯỢC GIỮ LẠI, không đo lại
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Trước 25/09 `ngheRaChuChiTiet` đọc vùng lời, dùng nó lọc cue, rồi VỨT. Gợi ý cắt (`GoiYCat`,
 * core/ranhCanh.ts) vì thế không biết chỗ nào đang có người nói — dù app đã có con số ấy trong tay.
 * Nay lượt nghe trả `VungLoiNguon` (KetQuaNghe.vungLoi), băng phụ đề của clip GIỮ nó
 * (`BangPhuDe.vungLoi`, vào file dự án, KHÔNG vào con dấu — `digestPhuDe` không đọc trường này), và
 * gợi ý cắt đọc lại nó (`ganVungLoi`). Không có lượt model nào thêm: con số là của CHÍNH lượt VAD-riêng
 * phụ đề đã chạy.
 *
 * GIỜ NGUỒN TUYỆT ĐỐI, không tương đối clip như cue: cue lệch khi clip bị tỉa sau khi nghe (xem
 * `core/phuDeLane.ts`), còn vùng lời là sự thật về TIẾNG CỦA FILE ở giây ấy — tỉa, chẻ, nhân bản clip
 * không làm nó sai. `[tu, den]` là đoạn nguồn VAD đã nghe: ngoài đoạn ấy là KHÔNG BIẾT, không phải
 * «im lặng».
 */

/** Vùng lời một lượt nghe để lại — giây GIỜ NGUỒN. */
export interface VungLoiNguon {
  /** Đoạn nguồn lượt VAD đã nghe, `tu < den`. Ngoài đoạn này = không biết. */
  tu: number;
  den: number;
  /**
   * Vùng lời trong `[tu, den]`, sắp tăng, không chồng nhau. `[]` = VAD nói THẬT là đoạn ấy không có lời
   * (khác hẳn việc không có bản ghi nào — khi ấy trường vắng).
   */
  vung: Array<[number, number]>;
}

/** Làm tròn tới ms: số của whisper là centi-giây, cộng giây đầu clip thì đuôi float không mang nghĩa gì. */
const tronMs = (x: number): number => Math.round(x * 1000) / 1000;
const soHuuHan = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);

/** Kẹp vào `[tu, den]`, bỏ khúc rỗng, sắp, gộp khúc chồng/chạm — một khuôn cho cả hai cửa vào. */
function chuanVung(vung: Iterable<readonly [number, number]>, tu: number, den: number): Array<[number, number]> {
  const ra: Array<[number, number]> = [];
  const sap = [...vung]
    .map(([a, b]) => [tronMs(Math.max(tu, a)), tronMs(Math.min(den, b))] as [number, number])
    .filter(([a, b]) => b > a)
    .sort((x, y) => x[0] - y[0] || x[1] - y[1]);
  for (const [a, b] of sap) {
    const cuoi = ra[ra.length - 1];
    if (cuoi && a <= cuoi[1]) cuoi[1] = Math.max(cuoi[1], b);
    else ra.push([a, b]);
  }
  return ra;
}

/**
 * Vùng lời của `docVungLoi` (giờ WAV — WAV bắt đầu đúng ở `startSec` của nguồn: `buildTachWavArgs` đặt
 * `-ss` trước `-i`, tua chính xác khi có giải mã) ⇒ giờ nguồn. `null` khi không biết đoạn đã nghe
 * (`endSec ≤ startSec`: lượt nghe khi ấy đọc tới hết file mà app không biết hết ở đâu).
 */
export function vungLoiNguonTuLuotNghe(
  vungWav: ReadonlyArray<readonly [number, number]>,
  startSec: number,
  endSec: number,
): VungLoiNguon | null {
  if (!soHuuHan(startSec) || !soHuuHan(endSec) || !(endSec > startSec)) return null;
  const tu = tronMs(Math.max(0, startSec));
  const den = tronMs(endSec);
  if (!(den > tu)) return null;
  return {
    tu,
    den,
    vung: chuanVung(
      vungWav.filter(([a, b]) => soHuuHan(a) && soHuuHan(b)).map(([a, b]) => [a + startSec, b + startSec] as [number, number]),
      tu,
      den,
    ),
  };
}

/**
 * ĐỌC `vungLoi` từ file dự án (`projectSchema.docBangPhuDe`) — luật chung của bộ đọc ấy: bỏ cái sai, giữ
 * cái đúng, KHÔNG ném. Vỏ hỏng (`tu`/`den` không phải số, `den ≤ tu`, `vung` không phải mảng) ⇒ `null`: một
 * bản ghi không biết mình phủ đoạn nào thì không được nói «chỗ này có/không có lời». Khúc hỏng ⇒ bỏ khúc ấy.
 */
export function docVungLoiNguon(raw: unknown): VungLoiNguon | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const { tu, den, vung } = raw as Record<string, unknown>;
  if (!soHuuHan(tu) || !soHuuHan(den) || tu < 0 || !(den > tu) || !Array.isArray(vung)) return null;
  const lanh = vung.filter(
    (v): v is [number, number] => Array.isArray(v) && v.length === 2 && soHuuHan(v[0]) && soHuuHan(v[1]),
  );
  return { tu: tronMs(tu), den: tronMs(den), vung: chuanVung(lanh, tu, den) };
}
