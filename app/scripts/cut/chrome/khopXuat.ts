/**
 * VẾ NODE DÙNG CHUNG của «xem thử ≡ file ra» — ngưỡng, thước ffmpeg, khung nguồn, vế FILE RA (R10, 24/09).
 *
 * Trước đây nằm trong thân `do-xemthu-khop.ts` (file chạy cả gate lúc được nạp); biến thể `:app`
 * (`scripts/tukiem/chay-do-xemthu-khop.mjs`) phải dùng CÙNG ngưỡng, CÙNG thước, CÙNG vế file ra — hai bản chép là
 * hai chỗ để «Chrome xanh, bản cài xanh» nói về hai phép đo khác nhau. Nên chúng dời về đây, không đổi một con số;
 * gate Chrome và người lái bản cài cùng `import`. File này KHÔNG có tác dụng phụ lúc nạp.
 */
import { execFile, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

import { buildCutArgs } from '../../../src/cut/engine/ffmpegArgs';
import { vanBanCubeTrangDa } from '../../../src/cut/engine/trangDaLut';
import { DEFAULT_RENDER_SETTINGS } from '../../../src/cut/core/types';
import type { ProbeResult, RenderSettings } from '../../../src/cut/core/types';
import { buildExportPlan, stagePlanLuts, stagePlanMatNaTuDo, stagePlanTrangDa } from '../../../src/cut/services/mediaExportService';
import { khoTamChe } from '../../../src/cut/services/matNaTuDoStage';
import { rasterCheTuDo } from '../../../src/cut/core/matNaTuDo';
import { lutFilePath } from '../../../src/lib/lutLibrary';
import { DAI_CLIP, GIAY_DO, clipCuaCa, giayCuaCa, lopCuaCa, lopPhuCuaCa, type CaKhop, type HoCa } from './caXemThuKhop';

const HERE = dirname(fileURLToPath(import.meta.url));
export const APP = resolve(HERE, '..', '..', '..');
export const KHO = resolve(APP, '..');
const run = promisify(execFile);

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * NGƯỠNG — lấy từ SỔ, không nới (HM-KT-03 bước 7)
 * ══════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * dB tối thiểu của KÊNH TỆ NHẤT (R/G/B) và SSIM-Y tối thiểu, theo họ ca — vùng tự nhiên.
 *
 * The floor is 49.9 dB per channel + SSIM-Y 0.995 (`WS-FAST-CUT-XUAT.md` §4.5; `LUAT-GIAO-DIEN.md` §S item 3
 * «≥ 50 dB»). Never loosen it. Lượt đầu 24/09 trên mã cũ: 27 ca dưới sàn (phơi sáng −50 · 35,8 dB, tương phản 43–46,
 * bão hoà 38–47, lớp 43–45, mịn da 45,7–48,7…) — gate ĐỎ đúng chỗ, và năm chỗ lệch thật đã sửa trong
 * `xemThuMau.ts` (eq số nguyên · lut3d/blend cắt sàn · đường cong đúng lưới ghi · mắt RGB ghi 8-bit ·
 * hộp số nguyên + mờ mũ khổ đầy đủ). Sau sửa: thấp nhất 53,5 dB (nét 50), phần lớn 60–75 dB.
 * SSIM-Y: đo sau sửa thấp nhất 0,9981 ⇒ sàn 0,995.
 */
export const NGUONG_HO: Record<HoCa, { db: number; ssim: number }> = {
  san: { db: 49.9, ssim: 0.995 },
  mau: { db: 49.9, ssim: 0.995 },
  net: { db: 49.9, ssim: 0.995 },
  da: { db: 49.9, ssim: 0.995 },
  lut: { db: 49.9, ssim: 0.995 },
  lop: { db: 49.9, ssim: 0.995 },
  ghep: { db: 49.9, ssim: 0.995 },
  /* Hiệu ứng hình mới (HM-KT-07) — cùng sàn sổ: bản khai phải chép phép nguyên của mắt lọc ffmpeg. */
  hieuung: { db: 49.9, ssim: 0.995 },
  /* Hiệu ứng NGẪU NHIÊN (hạt phim, HM-FC-12): KHÔNG phán bằng PSNR — xem `NGUONG_THONG_KE`. Hàng này chỉ để
     bảng họ đủ khoá; nhánh đo riêng trong ④ không đọc nó. */
  hieuungTk: { db: 0, ssim: 0 },
  /* ── NĂM HỌ R10 (24/09) — mỗi họ mang ngưỡng ĐÃ LẬP của đúng đường nó đi qua, không số mới nào nới hơn ── */
  /* Lớp hiệu chỉnh CÓ mặt nạ: CÙNG shader (`LopXemThuMau`, nhánh trộn có mặt nạ) ⇒ cùng sàn sổ của họ `lop`. */
  matNaLop: { db: 49.9, ssim: 0.995 },
  /* B-roll / hoà trộn: file ra đi `overlay` (trộn αs ở YUV) — ngưỡng ĐÃ LẬP của đường ấy là 38 dB (`verify-hoa-tron.ts`
     `NGUONG_DB`, đo 24/09: 40,4–46,8 dB kênh tệ nhất). SSIM-Y giữ sàn 0,995 của gate này. */
  broll: { db: 38, ssim: 0.995 },
  hoaTron: { db: 38, ssim: 0.995 },
  /* Mặt nạ tự do của clip: tấm che là MỘT raster (`rasterCheTuDo`) cho cả hai đầu, nhưng file ra PHỦ nó bằng `overlay`
     (`chuoiMatNaTuDo` — trộn ở YUV 4:2:0) như B-roll ⇒ ngưỡng ĐÃ LẬP của đường `overlay`. */
  matNaClip: { db: 38, ssim: 0.995 },
  /* Nguồn 4K: phán theo SÀN CỦA PHÉP CO như vế 1080p (`NGUONG_1080_*`), không theo số tuyệt đối — hàng này chỉ để
     bảng họ đủ khoá (vế ⑫ không đọc nó). */
  kho4k: { db: 0, ssim: 0 },
};

/** Họ R10 — chạy ở vế ⑩ (ảnh 1280) / ⑫ (4K), KHÔNG ở vế ④ cũ (vế ấy chỉ vẽ tầng màu trần, không sân khấu). */
export const HO_R10: ReadonlySet<HoCa> = new Set<HoCa>(['matNaLop', 'broll', 'hoaTron', 'matNaClip', 'kho4k']);

/**
 * Họ `hieuungTk` (HM-FC-12): độ lệch chuẩn của hạt — RMS(khung − nguồn) ở vùng tự nhiên, trung bình ba kênh —
 * của xem thử phải nằm trong ±10 % của file ra (đặc tả HM-FC-12 «hạt: độ lệch chuẩn nhiễu xem thử/xuất trong
 * ±10 %»). Sàn «có thật»: file ra lệch nguồn ≥ 1,5 mức RMS. Đối chứng dương mỗi ca: xem thử vẽ lượng ×0,6
 * PHẢI trượt ra ngoài ±10 %.
 */
export const NGUONG_THONG_KE = { lech: 0.1, coThat: 1.5, phaHeSo: 0.6 };


/**
 * Ca MIỄN TRỪ CÓ TÊN — mỗi dòng một lý do đo được, không phải một lời xin nới. Rỗng từ 24/09: mọi ca qua
 * sàn sổ. Thêm một dòng ở đây là phải ghi số đo và lý do vật lý ngay trong `lyDo`.
 */
export const MIEN_TRU_CA: Record<string, { db: number; ssim?: number; lyDo: string }> = {};

/** File ra phải KHÁC nguồn ít nhất chừng này dB so với độ lệch xem thử (mục 6 đầu file). */
export const HIEU_UNG_TOI_THIEU_DB = 6;

/** Vùng bão hoà (`testsrc2`): cùng sàn sổ — với nguồn 4:4:4 không mất, màu bão hoà đi qua shader như mọi màu khác (đo: thấp nhất 51,2 dB). */
export const NGUONG_BAO_HOA = 49.9;

/**
 * Vế `<video>`: shader + BỘ GIẢI MÃ 4:2:0 của Chrome (nội suy chroma khác swscale). Sàn giải mã đo 24/09
 * 44,2 dB (ca 0 hiệu ứng), các ca 44,5–51. Ngưỡng 40 dB bắt lỗi THÔ ở đường phát thật — sai ma trận màu
 * (BT.601 thay BT.709 cho ~30 dB), lật khung, sai khổ — không bắt được sai số shader cỡ nhỏ (vế ảnh làm việc ấy).
 */
export const NGUONG_VIDEO_DB = 40;

/**
 * Vế 1080p (mục ⑨) — đường hằng ngày của app (footage 1080p/4K, khổ xem thử co về 1280): sàn của RIÊNG
 * phép co 1920 → 1280 (swscale song tuyến ↔ lấy mẫu song tuyến của `F_YUV`) và độ tụt tối đa của một ca so
 * với sàn ấy. Đo 24/09: sàn 46,4 dB; các ca 42,8–47,3 (tụt nhiều nhất 3,6 — «da + màu + LUT», vì R hộp
 * mịn lẻ đi nhánh tách hai lượt và σ co theo khổ). Ngưỡng: sàn ≥ 44 và mỗi ca ≥ sàn − 5 — canh HỒI QUY
 * của nhánh co, không hứa khớp tới từng bit (vế chính làm việc ấy ở khổ 1:1).
 */
export const NGUONG_1080_SAN = 44;
export const NGUONG_1080_DUOI_SAN = 5;

export const W = 1280;
export const H = 720;
/** RMS (mức 8-bit) giữa hai khung ở vùng tự nhiên, trung bình MSE ba kênh — suy từ CHÍNH `psnr` của ffmpeg. */
export async function rmsVung(a: string, b: string): Promise<number> {
  const ps = await psnrVung(a, b, 'tuNhien');
  const mse = [ps.r, ps.g, ps.b].map((db) => (Number.isFinite(db) ? (255 * 255) / 10 ** (db / 10) : 0));
  return Math.sqrt((mse[0] + mse[1] + mse[2]) / 3);
}
export const SIDECAR = process.env.CUT_FFMPEG ? resolve(process.env.CUT_FFMPEG) : join(APP, 'src-tauri', 'binaries', 'ffmpeg-aarch64-apple-darwin');
export const THUOC = spawnSync('ffmpeg', ['-hide_banner', '-version'], { encoding: 'utf8' }).status === 0 ? 'ffmpeg' : SIDECAR;
export const CHAN_DUNG = join(KHO, 'Asset Use For Testing', 'Test Image00001.png');
export async function ff(bin: string, args: string[]): Promise<string> {
  const { stderr } = await run(bin, ['-hide_banner', '-nostdin', ...args], { maxBuffer: 64 * 1024 * 1024 });
  return String(stderr ?? '');
}

export interface Psnr {
  r: number;
  g: number;
  b: number;
  /** Kênh tệ nhất — chỉ số chính. */
  min: number;
}

export interface SoKhop extends Psnr {
  /** SSIM trên Y BT.709 của vùng tự nhiên. */
  ssimY: number;
  /** PSNR vùng BÃO HOÀ (`testsrc2`) — ngưỡng riêng, xem `NGUONG_BAO_HOA`. */
  baoHoa: Psnr;
  /** PSNR cả khung — chỉ in, không phán. */
  khung: Psnr;
}

export const vaoRaw = (duong: string): string[] => ['-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${W}x${H}`, '-i', duong];

/**
 * HAI VÙNG, CÙNG MỘT SÀN. «Tự nhiên» = nửa trái (chân dung) + hai dải dưới bên phải (16 mức xám, 8 ô da),
 * ghép dọc thành 640×1080; «bão hoà» = `testsrc2` (màu gắt, mép sắc, dải chuyển). Tách ra để một lệch
 * chỉ lộ ở màu bão hoà (kẹp gamut, tràn biên của một phép RGB) không bị nửa kia pha loãng — lượt đầu
 * 24/09 trên nguồn 4:2:0 cho `testsrc2` 29–37 dB dù chân dung 43–52: đó là nội suy chroma 4:2:0, lý do
 * vế ảnh nay dùng nguồn 4:4:4 (xem `dungNguon`). Với nguồn 4:4:4, hai vùng chung sàn 49,9 dB.
 */
export const VUNG = {
  /* Nhãn trung gian mang hậu tố của từng đầu vào: filtergraph cấm hai nhãn trùng tên. */
  tuNhien: (h: string) => `split[p${h}][q${h}];[p${h}]crop=640:720:0:0[l${h}];[q${h}]crop=640:360:640:360[r${h}];[l${h}][r${h}]vstack`,
  baoHoa: () => 'crop=640:360:640:0',
  khung: () => 'null',
} as const;

/** PSNR từng kênh giữa hai khung RGB24 thô trong một vùng — bằng CHÍNH `psnr` của ffmpeg. */
export async function psnrVung(a: string, b: string, vung: keyof typeof VUNG): Promise<Psnr> {
  const cat = VUNG[vung];
  const ps = await ff(THUOC, [...vaoRaw(a), ...vaoRaw(b), '-lavfi', `[0]${cat('a')}[x];[1]${cat('b')}[y];[x][y]psnr`, '-f', 'null', '-']);
  const dong = ps.split('\n').find((d) => d.includes('PSNR')) ?? '';
  const so = (k: string): number => {
    const m = new RegExp(`\\b${k}:(inf|[\\d.]+)`).exec(dong);
    return !m ? Number.NaN : m[1] === 'inf' ? Number.POSITIVE_INFINITY : Number(m[1]);
  };
  const r = so('r');
  const g = so('g');
  const b2 = so('b');
  if (![r, g, b2].every((x) => !Number.isNaN(x))) throw new Error(`không đọc được PSNR r/g/b: ${ps.slice(-400)}`);
  return { r, g, b: b2, min: Math.min(r, g, b2) };
}

/** PSNR (vùng tự nhiên · vùng bão hoà · cả khung) + SSIM-Y vùng tự nhiên — thước của ffmpeg. */
export async function doKhop(a: string, b: string): Promise<SoKhop> {
  const yuv = 'scale=out_color_matrix=bt709:out_range=tv,format=yuv444p';
  const cat = VUNG.tuNhien;
  const [tuNhien, baoHoa, khung, ss] = await Promise.all([
    psnrVung(a, b, 'tuNhien'),
    psnrVung(a, b, 'baoHoa'),
    psnrVung(a, b, 'khung'),
    ff(THUOC, [...vaoRaw(a), ...vaoRaw(b), '-lavfi', `[0]${cat('a')},${yuv}[x];[1]${cat('b')},${yuv}[y];[x][y]ssim`, '-f', 'null', '-']),
  ]);
  const my = /SSIM Y:([\d.]+)/.exec(ss);
  if (!my) throw new Error(`không đọc được SSIM-Y: ${ss.slice(-400)}`);
  return { ...tuNhien, ssimY: Number(my[1]), baoHoa, khung };
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * KHUNG NGUỒN
 * ══════════════════════════════════════════════════════════════════════════════════════════ */

/** Tám màu da lấy mẫu (trung bình ô 8–12 px) từ ba ảnh chân dung của `Asset Use For Testing`, 24/09. */
export const MAU_DA = ['ECB8A5', 'E0AB95', 'D6A183', 'BB8467', 'B18468', 'D5A68D', 'E6C0B2', 'C87B78'];

/**
 * Dựng khung nguồn và HAI bản nén của nó, cùng khung RGB24 ffmpeg giải mã ở `GIAY_DO`. Trả `true` nếu có
 * chân dung thật. Mọi thứ bằng SIDECAR: cùng binary với lượt render, cùng bộ giải mã.
 *
 * VÌ SAO HAI BẢN (đo 24/09, lượt đầu dùng một bản 4:2:0 cho mọi thứ): khung RGB mà xem thử nhận là
 * chroma 4:2:0 ĐÃ NỘI SUY lên từng pixel, còn filtergraph lọc thẳng trên mặt phẳng 4:2:0 — và mọi nhánh
 * ép `format=yuv444p` (cụm da) nội suy bằng bộ co giãn khác bộ giải mã sang RGB. Trên cùng một shader
 * đúng, hai phép nội suy ấy đã kéo sàn xuống 52 dB và ca da xuống 43 dB: phép đo đo bộ nội suy chứ không
 * đo shader. Nên:
 *   · `nguon444.mp4` — H.264 4:4:4 KHÔNG MẤT (`-qp 0`), BT.709 dải hẹp: vế ẢNH (mang ngưỡng) đo đúng một
 *     câu — toán của shader có trùng toán của mắt lọc không.
 *   · `nguon.mp4` — H.264 4:2:0 như footage thật: vế `<video>` đo cả chuỗi (giải mã của Chrome + 4:2:0).
 * Hạt trên ô da chỉ nằm trên LUMA (`noise=c0s`): vân da thật là vân sáng tối, hạt màu từng pixel là thứ
 * 4:2:0 không chở nổi và sẽ lại đo bộ nội suy thay vì shader.
 */
export async function dungNguon(sanh: string): Promise<boolean> {
  const coChanDung = existsSync(CHAN_DUNG);
  const o = MAU_DA.map((m, i) => `color=c=0x${m}:s=160x120:d=1,format=gbrp[o${i}]`).join(';');
  const luoi = '0_0|w0_0|w0+w1_0|w0+w1+w2_0|0_h0|w0_h0|w0+w1_h0|w0+w1+w2_h0';
  const hatLuma = (muc: number) => `format=yuv444p,noise=c0s=${muc}:c0f=u,format=gbrp`;
  const trai = coChanDung
    ? '[0:v]scale=640:-2:flags=lanczos,crop=640:720:0:100,format=gbrp[trai]'
    /* Không có ảnh thật: bốn ô da lớn có hạt — nhánh mịn vẫn có vân để làm, chỉ không có mép tóc. */
    : `${MAU_DA.slice(0, 4).map((m, i) => `color=c=0x${m}:s=320x360:d=1,format=gbrp[t${i}]`).join(';')};[t0][t1][t2][t3]xstack=inputs=4:layout=0_0|w0_0|0_h0|w0_h0,${hatLuma(10)}[trai]`;
  const fc = [
    trai,
    'testsrc2=s=640x360:r=1:d=1,format=gbrp[ts]',
    "color=c=black:s=640x120:d=1,format=gbrp,geq=r='floor(X/40)*17':g='floor(X/40)*17':b='floor(X/40)*17'[xam]",
    o,
    `${MAU_DA.map((_, i) => `[o${i}]`).join('')}xstack=inputs=8:layout=${luoi},${hatLuma(12)}[da]`,
    '[ts][xam][da]vstack=inputs=3[phai]',
    '[trai][phai]hstack=inputs=2,format=rgb24[khung]',
  ].join(';');
  const khungPng = join(sanh, 'khung.png');
  await ff(SIDECAR, ['-y', '-loglevel', 'error', ...(coChanDung ? ['-i', CHAN_DUNG] : []), '-filter_complex', fc, '-map', '[khung]', '-frames:v', '1', khungPng]);
  const the = ['-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', '-movflags', '+faststart'];
  const nen = (pix: string, chat: string[], ra: string) =>
    ff(SIDECAR, ['-y', '-loglevel', 'error', '-loop', '1', '-framerate', '30', '-i', khungPng, '-t', String(DAI_CLIP),
      '-vf', `scale=out_color_matrix=bt709:out_range=tv,format=${pix}`, '-c:v', 'libx264', '-preset', 'medium', ...chat, '-g', '30', ...the, join(sanh, ra)]);
  await nen('yuv444p', ['-qp', '0'], 'nguon444.mp4');
  await nen('yuv420p', ['-crf', '12'], 'nguon.mp4');
  const giai = (vao: string, ra: string) =>
    ff(SIDECAR, ['-y', '-loglevel', 'error', '-ss', String(GIAY_DO), '-i', join(sanh, vao), '-frames:v', '1', '-vf', 'format=rgb24', '-f', 'rawvideo', join(sanh, ra)]);
  await giai('nguon444.mp4', 'nguon.rgb');
  await giai('nguon.mp4', 'nguon420.rgb');
  return coChanDung;
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * VẾ FILE RA — đường xuất THẬT
 * ══════════════════════════════════════════════════════════════════════════════════════════ */

export const settings: RenderSettings = { ...DEFAULT_RENDER_SETTINGS, outputDir: '/tmp/khong-ghi' };

/** `-filter_complex` + nhãn `-map` hình mà lô xuất thật sẽ đưa cho ffmpeg với ca này. */
export async function argvCuaCa(ca: CaKhop, sanh: string, nguon: string, kho: { w: number; h: number } = { w: W, h: H }): Promise<{ fc: string; nhan: string } | null> {
  const clip = clipCuaCa(ca);
  const plan = buildExportPlan({
    segments: [clip],
    settings,
    sourceName: 'nguon.mp4',
    addIns: { overlays: lopCuaCa(ca), musicTracks: [] },
    sourceDurationSec: DAI_CLIP,
  });
  const theoId = new Map([[clip.id, clip]]);
  /* DỌN SÂN như `cut::stage_lut_cube`: chép `.cube` của kho sang tên an toàn (đường kho có dấu cách). */
  let n = 0;
  await stagePlanLuts(plan, theoId, settings, async (id) => {
    const dich = join(sanh, `lut_${(n += 1)}.cube`);
    copyFileSync(lutFilePath(id), dich);
    return dich;
  });
  await stagePlanTrangDa(plan, theoId, settings, async () => {
    const dich = join(sanh, 'trangda_25.cube');
    writeFileSync(dich, vanBanCubeTrangDa());
    return dich;
  });
  const it = plan.items[0];
  if (!it?.addIns) return null;
  const argv = buildCutArgs({
    inputPath: nguon,
    outputPath: join(sanh, 'khong-ghi.mp4'),
    start: it.start,
    end: it.end,
    mode: it.mode,
    settings,
    probe: { video: { width: kho.w, height: kho.h } } as never,
    addIns: it.addIns,
  });
  const i = argv.indexOf('-filter_complex');
  const nhan = argv[argv.indexOf('-map') + 1];
  if (i < 0 || !nhan?.startsWith('[')) throw new Error(`${ca.ten}: argv không có filter_complex / nhãn map — ${argv.join(' ')}`);
  return { fc: argv[i + 1], nhan };
}

/**
 * Khung ffmpeg của ca ở `GIAY_DO` từ nguồn `vao`: `ra` = ngay sau filtergraph; `ra420` = sau thêm `yuv420p`
 * như encoder nhận (chỉ in, cho biết khoảng cách tới file mã hoá thật). `hau` tách tên file của hai nguồn.
 */
export async function thatCuaCa(
  ca: CaKhop,
  sanh: string,
  vao: string,
  hau: string,
  /** Nguồn khác khổ đo (vế 1080p): khổ probe cho argv + phép thu về khổ so, chèn trước `format=rgb24`. */
  khac?: { kho: { w: number; h: number }; thu: string },
): Promise<{ ra: string; ra420: string } | null> {
  const nguon = join(sanh, vao);
  const a = await argvCuaCa(ca, sanh, nguon, khac?.kho);
  if (!a) return null;
  const ra = join(sanh, `that${hau}_${ca.ten}.rgb`);
  const ra420 = join(sanh, `that${hau}420_${ca.ten}.rgb`);
  const chay = (duoi: string, dich: string) =>
    ff(SIDECAR, ['-y', '-loglevel', 'error', '-ss', String(GIAY_DO), '-i', nguon, '-frames:v', '1',
      '-filter_complex', `${a.fc};${a.nhan}${duoi}${khac?.thu ?? ''}format=rgb24[khop_ra]`, '-map', '[khop_ra]', '-f', 'rawvideo', dich]);
  await Promise.all([chay('', ra), chay('format=yuv420p,', ra420)]);
  return { ra, ra420 };
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * NĂM HỌ R10 — nguồn B-roll, nguồn TUA (mã khung), nguồn 4K, và vế FILE RA đầy đủ
 * ══════════════════════════════════════════════════════════════════════════════════════════ */

/** Số khung/giây của mọi nguồn đo — mã khung N ở giây N/30. */
export const FPS = 30;
export const KHO_4K = { w: 3840, h: 2160 } as const;

/**
 * MÃ KHUNG: tám ô nhị phân mang số thứ tự khung N (ô trái = bit 0), vẽ bằng `geq` trên một dải 640×40 rồi phủ lên khung
 * nguồn. Clip mang mã ở dải TRÊN của vùng bão hoà (y 0–40), B-roll ở dải DƯỚI nó (y 40–80) — hai dải không chồng
 * nhau nên mỗi phần tử `<video>` đọc được riêng. Vế TUA LÚC DỪNG so mã xem thử với mã file ra: tua sai khung là mã
 * khác, bất kể màu (vế ấy chỉ tin phép so trên vùng tự nhiên — mã nằm ngoài vùng ấy).
 */
export const DAI_MA = { x: 640, rong: 640, cao: 40, soO: 8, yClip: 0, yBroll: 40 } as const;

const dongMa = (y: number, hs: number) =>
  `color=c=black:s=${DAI_MA.rong}x${DAI_MA.cao}:r=${FPS}:d=${DAI_CLIP},format=gray,`
  + `geq=lum='if(mod(floor(N/pow(2,floor(X/${DAI_MA.rong / DAI_MA.soO}))),2),235,16)'`
  + `${hs === 1 ? '' : `,scale=${DAI_MA.rong * hs}:${DAI_MA.cao * hs}:flags=neighbor`},format=gbrp[ma];[nen][ma]overlay=${DAI_MA.x * hs}:${y * hs}`;

/**
 * Nguồn của năm họ R10 (cạnh `dungNguon`, dùng lại `khung.png` của nó):
 *   · `broll444.mp4` — B-roll 1280×720 4:4:4 KHÔNG mất (vế ảnh): khung nguồn xoay sắc độ + gamma — cùng bố cục vùng
 *     (chân dung trái · bão hoà · xám · da) để vùng đo giữ nghĩa, nhưng KHÁC clip ở mọi điểm;
 *   · `brollNho444.mp4` / `brollNhoTua.mp4` — 640×360 cắt từ vùng CHÂN DUNG (cùng xoay sắc độ) cho PiP 50 %: hộp vẽ trùng
 *     khổ file (không co giãn), và nội dung TỰ NHIÊN — PiP rơi vào vùng đo tự nhiên, còn mép bão hoà sắc qua `overlay`
 *     4:2:0 của file ra là thứ cột «4:2:0» của gate đã tách riêng, không phải thứ họ B-roll canh;
 *   · `tua.mp4` / `brollTua.mp4` — 4:2:0 30 fps mang MÃ KHUNG (vế tua lúc dừng);
 *   · `nguon4k.mp4` (4:4:4 không mất, vế ⑫) + `tua4k.mp4` (4:2:0 có mã, tua lúc dừng 4K).
 */
export async function dungNguonR10(sanh: string): Promise<void> {
  const khung = join(sanh, 'khung.png');
  const the = ['-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', '-movflags', '+faststart'];
  const nen = (vao: string[], fc: string, pix: string, chat: string[], ra: string) =>
    ff(SIDECAR, ['-y', '-loglevel', 'error', ...vao, '-filter_complex', `${fc},scale=out_color_matrix=bt709:out_range=tv,format=${pix}[ra]`,
      '-map', '[ra]', '-t', String(DAI_CLIP), '-r', String(FPS), '-c:v', 'libx264', '-preset', 'medium', ...chat, '-g', String(FPS), ...the, join(sanh, ra)]);
  const vaoKhung = ['-loop', '1', '-framerate', String(FPS), '-i', khung];
  const brollNen = '[0:v]format=gbrp,hue=h=120:s=1.1,eq=gamma=0.9';
  await Promise.all([
    nen(vaoKhung, `${brollNen}`, 'yuv444p', ['-qp', '0'], 'broll444.mp4'),
    nen(vaoKhung, `${brollNen},crop=640:360:0:180`, 'yuv444p', ['-qp', '0'], 'brollNho444.mp4'),
    nen(vaoKhung, `${brollNen},crop=640:360:0:180`, 'yuv420p', ['-crf', '12'], 'brollNhoTua.mp4'),
    nen(vaoKhung, `[0:v]format=gbrp[nen];${dongMa(DAI_MA.yClip, 1)}`, 'yuv420p', ['-crf', '12'], 'tua.mp4'),
    nen(vaoKhung, `${brollNen}[nen];${dongMa(DAI_MA.yBroll, 1)}`, 'yuv420p', ['-crf', '12'], 'brollTua.mp4'),
    nen(vaoKhung, `[0:v]scale=${KHO_4K.w}:${KHO_4K.h}:flags=lanczos,format=gbrp`, 'yuv444p', ['-qp', '0'], 'nguon4k.mp4'),
    nen(vaoKhung, `[0:v]scale=${KHO_4K.w}:${KHO_4K.h}:flags=lanczos,format=gbrp[nen];${dongMa(DAI_MA.yClip, 3)}`, 'yuv420p', ['-crf', '14'], 'tua4k.mp4'),
  ]);
}

/** Khung RGB24 của file `vao` ở giây `giay` (giải mã bằng sidecar) — đường file, nhớ theo tên. */
export async function khungTai(sanh: string, vao: string, giay: number, kho: { w: number; h: number } = { w: W, h: H }): Promise<string> {
  const ra = join(sanh, `k_${vao.replace(/\W/g, '_')}_${Math.round(giay * 1000)}.rgb`);
  if (existsSync(ra)) return ra;
  /* Chọn khung THEO SỐ (n = giây × FPS) chứ không `-ss`: `-ss` trên nguồn H.264 có thể đậu ở khung liền kề. */
  const n = Math.round(giay * FPS);
  await ff(SIDECAR, ['-y', '-loglevel', 'error', '-i', join(sanh, vao), '-vf', `select='eq(n,${n})',format=rgb24`, '-frames:v', '1',
    '-s', `${kho.w}x${kho.h}`, '-f', 'rawvideo', ra]);
  return ra;
}

/**
 * VẾ FILE RA của một ca R10: store → `buildExportPlan` (clip + lớp hiệu chỉnh + B-roll) → `stagePlanLuts` (clip, lớp VÀ
 * B-roll) → `stagePlanTrangDa` → `stagePlanMatNaTuDo` (tấm che bằng CHÍNH `rasterCheTuDo`, ghi PNG bằng sidecar thay cho
 * canvas của webview) → `buildCutArgs`. Giữ NGUYÊN phần vào của argv (mọi `-i`, kể cả B-roll), nối filtergraph thật +
 * chọn khung n = giây đo × 30 — khung ở ĐÚNG giờ của filtergraph (cửa sổ lớp, giờ B-roll), không phải `-ss` dời gốc.
 *
 * `thu` = phép thu về khổ đo (vế 4K), chèn trước `format=rgb24`. Trả đường RGB24, hay `null` khi đường xuất không dựng
 * mắt lọc nào (ca không đo được gì).
 */
export async function thatCuaCaR10(
  ca: CaKhop,
  sanh: string,
  o: { vao: string; broll?: string; brollNho?: string; kho?: { w: number; h: number }; thu?: string; hau?: string },
): Promise<{ ra: string; fc: string } | null> {
  const kho = o.kho ?? { w: W, h: H };
  const nguon = join(sanh, o.vao);
  const clip = clipCuaCa(ca);
  const overlays = lopPhuCuaCa(ca, o.broll ? join(sanh, o.broll) : undefined, o.brollNho ? join(sanh, o.brollNho) : undefined);
  const plan = buildExportPlan({ segments: [clip], settings, sourceName: o.vao, addIns: { overlays, musicTracks: [] }, sourceDurationSec: DAI_CLIP });
  const theoId = new Map([[clip.id, clip]]);
  let n = 0;
  await stagePlanLuts(plan, theoId, settings, async (id) => {
    const dich = join(sanh, `lut10_${(n += 1)}.cube`);
    copyFileSync(lutFilePath(id), dich);
    return dich;
  });
  await stagePlanTrangDa(plan, theoId, settings, async () => {
    const dich = join(sanh, 'trangda_25.cube');
    writeFileSync(dich, vanBanCubeTrangDa());
    return dich;
  });
  const probe = { video: { width: kho.w, height: kho.h } } as unknown as ProbeResult;
  await stagePlanMatNaTuDo(plan, theoId, settings, probe, async (m, pr) => {
    const { w, h } = khoTamChe(pr);
    const che = rasterCheTuDo(m, w, h);
    const rgba = Buffer.alloc(w * h * 4);
    for (let i = 0; i < che.length; i += 1) {
      rgba[i * 4] = rgba[i * 4 + 1] = rgba[i * 4 + 2] = che[i];
      rgba[i * 4 + 3] = 255;
    }
    const tho = join(sanh, `che_${ca.ten}.rgba`);
    const png = join(sanh, `che_${ca.ten}.png`);
    writeFileSync(tho, rgba);
    await ff(SIDECAR, ['-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${w}x${h}`, '-i', tho, '-frames:v', '1', png]);
    return png;
  });
  const it = plan.items[0];
  if (!it?.addIns) return null;
  const argv = buildCutArgs({
    inputPath: nguon, outputPath: join(sanh, 'khong-ghi.mp4'), start: it.start, end: it.end, mode: it.mode, settings,
    probe: probe as never, addIns: it.addIns,
  });
  const i = argv.indexOf('-filter_complex');
  if (i < 0) throw new Error(`${ca.ten}: argv không có filter_complex — ${argv.join(' ')}`);
  const nhan = argv.find((x, k) => argv[k - 1] === '-map' && x.startsWith('['));
  if (!nhan) throw new Error(`${ca.ten}: argv không có nhãn -map hình`);
  const cuoiVao = argv.findIndex((x) => x === '-filter_complex' || x === '-map');
  const vao = argv.slice(0, cuoiVao).filter((x) => x !== '-stats' && x !== '-hide_banner' && x !== '-y');
  const khungN = Math.round(giayCuaCa(ca) * FPS);
  const ra = join(sanh, `r10${o.hau ?? ''}_${ca.ten}.rgb`);
  await ff(SIDECAR, ['-y', '-loglevel', 'error', ...vao, '-filter_complex', `${argv[i + 1]};${nhan}select='eq(n,${khungN})',${o.thu ?? ''}format=rgb24[khop_ra]`,
    '-map', '[khop_ra]', '-frames:v', '1', '-f', 'rawvideo', ra]);
  return { ra, fc: argv[i + 1] };
}

/**
 * ĐỌC MÃ KHUNG ở dải `y` của một khung RGB24 1280×720: trung bình luma lõi (½ × ½) của từng ô, ngưỡng = giữa ô tối nhất
 * và sáng nhất. Trả `null` khi dải không đọc được (chênh sáng–tối < 60 mức — dải bị che/trộn).
 */
export function docMa(rgb: Uint8Array, y: number): number | null {
  const rongO = DAI_MA.rong / DAI_MA.soO;
  const tb: number[] = [];
  for (let o = 0; o < DAI_MA.soO; o += 1) {
    let tong = 0;
    let dem = 0;
    for (let yy = y + DAI_MA.cao / 4; yy < y + (DAI_MA.cao * 3) / 4; yy += 1) {
      for (let xx = DAI_MA.x + o * rongO + rongO / 4; xx < DAI_MA.x + (o + 1) * rongO - rongO / 4; xx += 1) {
        const k = (yy * W + xx) * 3;
        tong += 0.2126 * rgb[k] + 0.7152 * rgb[k + 1] + 0.0722 * rgb[k + 2];
        dem += 1;
      }
    }
    tb.push(tong / dem);
  }
  const lo = Math.min(...tb);
  const hi = Math.max(...tb);
  if (hi - lo < 60) return null;
  const giua = (lo + hi) / 2;
  return tb.reduce((so, v, o) => (v > giua ? so + 2 ** o : so), 0);
}

/** `docMa` từ file RGB24. */
export const docMaFile = (duong: string, y: number): number | null => docMa(new Uint8Array(readFileSync(duong)), y);

/** Khung RGB24 đã có trên đĩa → base64 cho trang đo. */
export const b64File = (duong: string): string => readFileSync(duong).toString('base64');

