/**
 * ĐỒNG HỒ MÀU THEO GIÂY cho các gate render thật (HM-KT-12, 24/09) — đồ nghề gate, KHÔNG vào app.
 *
 * Câu hỏi mà một nguồn màu phẳng không trả lời được: «khoảnh khắc này của file ra lấy từ GIÂY NÀO của
 * nguồn?». Gate tốc độ đo được file 2× dài 2 s, nhưng một file 2× lấy nhầm đoạn [1,5) thay vì [0,4) cũng
 * dài 2 s. Nguồn ở đây tự khai giờ của mình trên từng khung và trong tiếng:
 *
 *   HÌNH — mỗi giây nguyên một màu phẳng, mã hoá số giây theo cơ số 4 trên ba kênh (R = hàng đơn vị,
 *          G = hàng 4, B = hàng 16) ⇒ 64 giây phân biệt được. Bốn mức 32/96/160/224 cách nhau 64 và
 *          KHÔNG có mức 0/255: nền đen của gate (và màu kẹp trắng) rơi ra ngoài mọi mã, đọc về `null`
 *          chứ không đọc nhầm thành «giây 0». Ý lấy từ bài thử xuất của repo Concat (màu theo giây, đọc
 *          ngược có dung sai, tone giây lẻ — AGPL, viết lại); bản ấy nhân giây vào một kênh u8 nên tràn
 *          sau ~6 giây, bản này thì không.
 *   TIẾNG — tone 1 kHz CHỈ ở giây lẻ, dựng bằng `aevalsrc` nên mép bật/tắt đúng từng mẫu. Mép tone
 *          trong file ra đo được tới cỡ mili-giây, mịn hơn hẳn một khung hình — nên nó là thước bắt
 *          được lệch MỘT khung ở clip 2× (nửa khung ra), chỗ mép màu còn nằm trong một khung.
 *
 * Sống qua H.264 4:2:0: màu phẳng cả khung, bộ đọc chỉ lấy TRUNG BÌNH một vùng giữa (mặc định 1/4 giữa
 * khung; gate B-roll truyền hộp của lớp phủ) — mép khối và mép chroma không bao giờ vào phép đọc.
 *
 * Cửa phá cố ý (đối chứng dương, luật D.5): `SKY_DONG_HO_LECH=1` ⇒ `lechPhaThu()` trả về MỘT khung nguồn
 * (1/30 s). Mỗi gate cộng số ấy vào ĐẦU ĐỌC của đường nó thử (điểm vào clip, mép đọc B-roll, mép mảnh
 * nhóm gộp) khi DỰNG argv, còn kỳ vọng vẫn tính theo số thật ⇒ gate phải đỏ. Không đặt biến = 0, không
 * đổi gì. Gate chỉ ĐỌC file ra; argv của app không bị đồng hồ này chạm.
 */
import { spawnSync } from 'node:child_process';
import { join, resolve } from 'node:path';

const APP = resolve(import.meta.dirname, '..', '..');
const FFMPEG = join(APP, 'src-tauri', 'binaries', 'ffmpeg-aarch64-apple-darwin');

export const DONG_HO_FPS = 30;
/** Bốn mức mỗi kênh — cách 64, tránh 0 và 255 (xem đầu file). */
export const DONG_HO_MUC = [32, 96, 160, 224] as const;
/** Lệch lớn nhất (0…255, mỗi kênh) còn nhận là một mã: < nửa bước 64, rộng gấp ~4 lần sai số H.264 đo được. */
export const DONG_HO_DUNG_SAI = 20;
/** Số mã phân biệt — giây nguồn đọc về theo modulo số này. */
export const DONG_HO_CHU_KY = 64;

/** Màu (R, G, B) của giây nguyên `s` — CÙNG phép với biểu thức `geq` của `taoNguonDongHo`. */
export function mauCuaGiay(s: number): [number, number, number] {
  const m = ((Math.floor(s) % DONG_HO_CHU_KY) + DONG_HO_CHU_KY) % DONG_HO_CHU_KY;
  return [DONG_HO_MUC[m & 3], DONG_HO_MUC[(m >> 2) & 3], DONG_HO_MUC[(m >> 4) & 3]];
}

/** Đọc ngược một màu về số giây (mod 64); lệch quá dung sai ở bất kỳ kênh nào ⇒ `null`. */
export function giayCuaMau(r: number, g: number, b: number): number | null {
  let ma = 0;
  const heSo = [1, 4, 16];
  for (const [k, v] of [r, g, b].entries()) {
    let tot = 0;
    for (let i = 1; i < DONG_HO_MUC.length; i += 1) {
      if (Math.abs(v - DONG_HO_MUC[i]) < Math.abs(v - DONG_HO_MUC[tot])) tot = i;
    }
    if (Math.abs(v - DONG_HO_MUC[tot]) > DONG_HO_DUNG_SAI) return null;
    ma += tot * heSo[k];
  }
  return ma;
}

/** Đầu đọc bị đẩy lệch bao nhiêu giây NGUỒN trong lượt phá cố ý (0 khi không đặt biến). */
export function lechPhaThu(): number {
  return process.env.SKY_DONG_HO_LECH === '1' ? 1 / DONG_HO_FPS : 0;
}

/**
 * Dựng nguồn đồng hồ `giay` giây, khổ `rong×cao`, 30 khung/giây, H.264 yuv420p + AAC 48 kHz (có tiếng
 * trừ khi `coTieng === false`). Mã giây của khung n là `floor(n/30)` — tính từ SỐ KHUNG (làm tròn
 * T·30) chứ không từ T thực, để khung 30k không rơi về giây k−1 vì sai số dấu phẩy động.
 */
export function taoNguonDongHo(ra: string, giay: number, opts: { rong?: number; cao?: number; coTieng?: boolean } = {}): void {
  const rong = opts.rong ?? 160;
  const cao = opts.cao ?? 120;
  const giayCuaKhung = `floor((floor(T*${DONG_HO_FPS}+0.5)+0.5)/${DONG_HO_FPS})`;
  const kenh = (heSo: number) =>
    `${DONG_HO_MUC[0]}+${DONG_HO_MUC[1] - DONG_HO_MUC[0]}*mod(floor(${giayCuaKhung}/${heSo}),4)`;
  const hinh = `color=c=black:s=16x16:r=${DONG_HO_FPS}:d=${giay},format=gbrp,`
    + `geq=r='${kenh(1)}':g='${kenh(4)}':b='${kenh(16)}',scale=${rong}:${cao}:flags=neighbor,format=yuv420p`;
  const args = ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', hinh];
  if (opts.coTieng !== false) {
    args.push('-f', 'lavfi', '-i', `aevalsrc='0.5*sin(2*PI*1000*t)*mod(floor(t),2)':s=48000:d=${giay}`);
  }
  args.push('-c:v', 'libx264', '-crf', '18', '-g', String(DONG_HO_FPS), '-pix_fmt', 'yuv420p');
  if (opts.coTieng !== false) args.push('-c:a', 'aac', '-b:a', '192k');
  args.push(ra);
  const p = spawnSync(FFMPEG, args, { encoding: 'utf8' });
  if (p.status !== 0) throw new Error(`dựng nguồn đồng hồ hỏng: ${p.stderr.slice(-400)}`);
}

/** Vùng đọc, tính bằng PHÂN SỐ của khung ra (0…1). Mặc định: 1/4 giữa khung. */
export type VungDoc = { x: number; y: number; w: number; h: number };
const VUNG_GIUA: VungDoc = { x: 0.375, y: 0.375, w: 0.25, h: 0.25 };

/**
 * Đọc từng khung của file ra (lấy mẫu đều 30 khung/giây từ giây 0) ⇒ mảng số giây nguồn (mod 64) hoặc
 * `null` cho khung không mang mã (nền, khung đang hoà). Màu là TRUNG BÌNH vùng đọc (`scale=1:1:area`).
 */
export function docGiayTungKhung(file: string, vung: VungDoc = VUNG_GIUA): Array<number | null> {
  const loc = `fps=${DONG_HO_FPS},crop=w=iw*${vung.w}:h=ih*${vung.h}:x=iw*${vung.x}:y=ih*${vung.y},`
    + 'scale=1:1:flags=area,format=rgb24';
  const p = spawnSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-i', file, '-an', '-vf', loc,
    '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 1 << 24 });
  if (p.status !== 0) throw new Error(`đọc khung hỏng: ${String(p.stderr).slice(-400)}`);
  const ra: Array<number | null> = [];
  for (let i = 0; i + 3 <= p.stdout.length; i += 3) ra.push(giayCuaMau(p.stdout[i], p.stdout[i + 1], p.stdout[i + 2]));
  return ra;
}

/**
 * So từng khung đọc được với kỳ vọng. `giayNguonTai(t)` trả giây nguồn (số thực) mà khoảnh khắc `t`
 * của file ra phải chiếu; `null` = lúc ấy KHÔNG được có mã (vd ngoài cửa sổ B-roll); `undefined` = không
 * so (vd trong cửa sổ chuyển cảnh, nơi hai nguồn đang hoà). Khung cách một mép giây nguyên (hay mép
 * bật/tắt) chưa tới `bienKhung` khung được bỏ qua — chỗ ffmpeg có quyền chọn khung trước hoặc sau mép;
 * mọi khung khác phải khớp ĐÚNG.
 */
export function soKhung(
  doc: Array<number | null>,
  giayNguonTai: (t: number) => number | null | undefined,
  bienKhung = 0.5,
): { soKhung: number; soSo: number; soSai: number; chiTiet: string } {
  const sai: string[] = [];
  let soSo = 0;
  const gan = (x: number | null) => (x === null ? null : Math.floor(x));
  doc.forEach((v, i) => {
    const t = i / DONG_HO_FPS;
    const dt = bienKhung / DONG_HO_FPS;
    const truoc = giayNguonTai(Math.max(0, t - dt));
    const sau = giayNguonTai(t + dt);
    const mong = giayNguonTai(t);
    if (truoc === undefined || sau === undefined || mong === undefined) return;
    if (gan(truoc) !== gan(sau)) return; // sát mép — bỏ qua
    const mongMa = mong === null ? null : ((Math.floor(mong) % DONG_HO_CHU_KY) + DONG_HO_CHU_KY) % DONG_HO_CHU_KY;
    soSo += 1;
    if (v !== mongMa) sai.push(`khung ${i} (${t.toFixed(3)} s): đọc ${v} · mong ${mongMa}`);
  });
  return { soKhung: doc.length, soSo, soSai: sai.length, chiTiet: sai.slice(0, 4).join(' | ') };
}

/**
 * Mép bật/tắt của tone 1 kHz trong file ra (giây). Đường bao = RMS cửa sổ 1 ms trên tiếng mono 16 kHz;
 * mép là chỗ đường bao cắt nửa mức bật, và đứng yên ≥ 20 ms mới tính (gợn của `atempo` không đẻ mép giả).
 */
export function docMepTone(file: string): Array<{ t: number; bat: boolean }> {
  const TAN = 16000;
  const p = spawnSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-i', file, '-vn', '-ac', '1', '-ar', String(TAN),
    '-f', 'f32le', '-'], { maxBuffer: 1 << 26 });
  if (p.status !== 0) throw new Error(`đọc tiếng hỏng: ${String(p.stderr).slice(-400)}`);
  const buf = p.stdout;
  const mau = new Float32Array(buf.buffer, buf.byteOffset, Math.floor(buf.length / 4));
  const CUA = TAN / 1000;
  const bao: number[] = [];
  for (let i = 0; i + CUA <= mau.length; i += CUA) {
    let s = 0;
    for (let j = i; j < i + CUA; j += 1) s += mau[j] * mau[j];
    bao.push(Math.sqrt(s / CUA));
  }
  const dinh = bao.reduce((m, v) => Math.max(m, v), 0);
  const nguong = dinh / 2;
  const mep: Array<{ t: number; bat: boolean }> = [];
  let trangThai = (bao[0] ?? 0) > nguong;
  for (let i = 1; i < bao.length; i += 1) {
    const bat = bao[i] > nguong;
    if (bat === trangThai) continue;
    let yen = true;
    for (let j = i; j < Math.min(bao.length, i + 20); j += 1) if ((bao[j] > nguong) !== bat) { yen = false; break; }
    if (!yen) continue;
    mep.push({ t: i / 1000, bat });
    trangThai = bat;
  }
  return mep;
}

/** Mép tone MONG ĐỢI khi đoạn nguồn [dau, cuoi) phát ở tốc độ `rate` từ giây `lech` của file ra. */
export function mepToneMong(dau: number, cuoi: number, rate = 1, lech = 0): Array<{ t: number; bat: boolean }> {
  const ra: Array<{ t: number; bat: boolean }> = [];
  for (let k = Math.floor(dau) + 1; k < cuoi - 1e-9; k += 1) ra.push({ t: lech + (k - dau) / rate, bat: k % 2 === 1 });
  return ra;
}

/** Lệch mép tone còn nhận (ms): 0,6 lần độ dài MỘT khung nguồn trên thước ra ⇒ lệch một khung luôn trượt. */
export function dungSaiTone(rate = 1): number {
  return (0.6 * 1000) / DONG_HO_FPS / rate;
}

/**
 * So mép đo với mép mong: cùng số mép, cùng chiều, lệch lớn nhất (ms). Mép đo sát cuối file (`den` −
 * 30 ms, đuôi đệm của AAC) và mép — cả đo lẫn mong — nằm trong một cửa sổ `boQua` (vd cửa sổ
 * `acrossfade`, nơi tone tắt dần chứ không có mép) không tính.
 */
export function soMepTone(
  do_: Array<{ t: number; bat: boolean }>,
  mong: Array<{ t: number; bat: boolean }>,
  den: number,
  boQua: Array<[number, number]> = [],
): { ok: boolean; lechMaxMs: number; chiTiet: string } {
  const giu = (m: { t: number }) => !boQua.some(([a, b]) => m.t >= a && m.t <= b);
  const d = do_.filter((m) => m.t < den - 0.03 && giu(m));
  const g = mong.filter(giu);
  const viet = (a: Array<{ t: number; bat: boolean }>) => a.map((m) => `${m.bat ? '↑' : '↓'}${m.t.toFixed(3)}`).join(' ');
  if (d.length === 0 || d.length !== g.length || d.some((m, i) => m.bat !== g[i].bat)) {
    return { ok: false, lechMaxMs: Infinity, chiTiet: `đo ${viet(d)} · mong ${viet(g)}` };
  }
  const lechMaxMs = d.reduce((m, x, i) => Math.max(m, Math.abs(x.t - g[i].t) * 1000), 0);
  return { ok: true, lechMaxMs, chiTiet: d.map((m, i) => ((m.t - g[i].t) * 1000).toFixed(0)).join(' ') };
}
