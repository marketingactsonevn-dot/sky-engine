/**
 * TỜ DUYỆT KHUNG + ẢNH BÌA NÉ KHUNG ĐEN (HM-FC-25).
 *
 * Công tắc «Tờ duyệt khung + ảnh bìa» trong hộp Xuất video (Nâng cao) cho mỗi clip GIAO XONG thêm
 * hai file BÊN CẠNH nó:
 *   · `<tên>_contact.jpg` — lưới 6 × 5 = 30 khung, mỗi ô rộng 320 px, lấy ở GIỮA 30 khoảng đều
 *     nhau của file ra. Để khách chọn cảnh/ảnh bìa trong một cái nhìn.
 *   · `<tên>_poster.jpg` — MỘT khung đầy đủ (cạnh ngắn ≤ 1080, không phóng to), KHÔNG BAO GIỜ đen:
 *     thử lần lượt điểm vào, +1 s (hay ¼ clip nếu clip ngắn), rồi giữa clip; khung đầu tiên không
 *     «chết» là bìa. Cả ba đều đen thì KHÔNG ghi bìa và nói ra — một ảnh bìa đen giao cho khách tệ
 *     hơn là không có ảnh bìa.
 *
 * Ý «thử vài mốc, bỏ khung chết» tham khảo Concat (AGPL-3.0) `src/crates/concat-host/src/media.rs`
 * (`poster_frame`, `is_dead`, `poster_moments`) — VIẾT LẠI theo cách SKY, không chép mã: Concat
 * giải mã khung trong tiến trình rồi tự đếm điểm ảnh; SKY để ffmpeg ĐO (`blackframe`) và TS QUYẾT,
 * đúng phân công «Rust/ffmpeg đo, TS quyết» của `core/ranhCanh.ts`. Lưới `tile` là ý của SKY.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * «KHUNG ĐEN» LÀ MỘT ĐỊNH NGHĨA, KHÔNG PHẢI HAI
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Lượt quét cảnh (`quet_ranh_canh`, `app/src-tauri/src/cut.rs`) đã định nghĩa khung đen cho nút
 * «Gợi ý cắt · Bỏ đầu/đuôi đen»: `blackdetect=…:pix_th=0.06:pic_th=0.98` — ≥ 98 % điểm ảnh tối hơn
 * 6 % dải sáng. Ảnh bìa dùng ĐÚNG hai số ấy (`DEN_PIX_TH`, `DEN_PIC_TH`); gate `check:cut:toduyet`
 * đọc chuỗi trong cut.rs và đỏ khi hai nơi lệch nhau. Nếu dùng luật «trung bình kênh sáng nhất
 * < 10/255» của Concat thì cùng một đoạn mở đầu sẽ là «đen» với nút gợi ý cắt mà «không đen» với
 * ảnh bìa (hoặc ngược lại) — hai sự thật về một chữ.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * ĐO TRÊN FILE RA, KHÔNG TRÊN NGUỒN
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Tờ duyệt và bìa được làm từ CHÍNH file vừa giao (sau LUT, lớp phủ, phụ đề, tốc độ, gộp nhóm…),
 * nên chúng không thể lệch với cái khách nhận — cùng lẽ «xem thử = xuất». Cái giá: lưới cần giải mã
 * trọn file ra một lần (đo 24/09 trên DSCF2109.MOV 4K HEVC 27 s: 3,7–4,3 s tường, ~41 s CPU, RSS
 * 1,3 GB). Vì thế lượt lưới đi qua cổng `hangDoi` (cổng `exclusive` của engine — MỘT lượt nặng một
 * lúc), còn hai lượt bìa chỉ giải mã một GOP quanh mốc. Mặc định TẮT: thêm file vào thư mục giao
 * khách là việc người dựng phải chủ động chọn.
 *
 * Mọi hàm dựng argv ở đây THUẦN (gate chạy dưới Node). `lamToDuyetAnhBia` là phần không thuần duy
 * nhất và nhận lệnh IPC qua tham số `goi` — engine truyền `invoke` của Tauri, gate truyền một bản
 * chạy sidecar ffmpeg thật.
 */

import { toFFmpegTime } from '../core/timecode';
import { chuoiKhoHinhRa, parseProbeOutput } from './ffmpegArgs';

/** Lưới: 6 cột × 5 hàng = 30 ô — một tờ A4 ngang đọc được bằng mắt, cỡ ô vẫn nhận ra mặt người. */
export const TO_DUYET_COT = 6;
export const TO_DUYET_HANG = 5;
export const TO_DUYET_SO_O = TO_DUYET_COT * TO_DUYET_HANG;
/** Bề ngang một ô. 6 × 320 + 7 khe × 4 = 1 948 px — vừa màn laptop, vừa gửi qua chat không bị nén nát. */
export const TO_DUYET_O_RONG = 320;
/** Khe giữa các ô và lề ngoài (px, màu nền đen của `tile`) — không có khe thì hai cảnh giống nhau dính làm một. */
export const TO_DUYET_KHE = 4;
/** Cạnh ngắn tối đa của ảnh bìa — cùng luật «cạnh ngắn, không phóng to» của `chuoiKhoHinhRa`. */
export const ANH_BIA_CANH_NGAN = 1080;

/** Hai số của luật khung đen — PHẢI trùng `blackdetect` của lượt quét cảnh (cut.rs). Xem đầu file. */
export const DEN_PIX_TH = 0.06;
export const DEN_PIC_TH = 0.98;
/**
 * Ngưỡng luma TUYỆT ĐỐI mà `blackframe` so (`p < threshold`, thang 8-bit). `blackdetect` tính
 * ngưỡng dải hẹp là `16 + pix_th × (235 − 16)` = 29,14 → số nguyên 29 và đếm `p ≤ 29`; `blackframe`
 * đếm `p < 30` — cùng một tập điểm ảnh. File ra của Fast Cut là dải hẹp (tv), nên đây là nhánh đúng.
 */
export const DEN_NGUONG_LUMA = Math.floor(16 + DEN_PIX_TH * (235 - 16)) + 1;
/** `blackframe` báo `pblack` là PHẦN TRĂM NGUYÊN; ≥ 98 là khung đen (= `pic_th` 0,98). */
export const DEN_PHAN_TRAM = Math.round(DEN_PIC_TH * 100);

export const DUOI_TO_DUYET = '_contact.jpg';
export const DUOI_ANH_BIA = '_poster.jpg';

/** Tách đường file ra làm `thư mục + gốc tên` — hiểu cả `/` lẫn `\` (đường Windows). */
function tachDuong(duong: string): { thuMuc: string; goc: string } {
  const cat = Math.max(duong.lastIndexOf('/'), duong.lastIndexOf('\\'));
  const thuMuc = duong.slice(0, cat + 1);
  const ten = duong.slice(cat + 1);
  const cham = ten.lastIndexOf('.');
  return { thuMuc, goc: cham > 0 ? ten.slice(0, cham) : ten };
}

/** Tên file (không thư mục) — thứ đi vào manifest.json và nhật ký. */
export function tenCuoi(duong: string): string {
  const cat = Math.max(duong.lastIndexOf('/'), duong.lastIndexOf('\\'));
  return duong.slice(cat + 1);
}

/**
 * Hai đường file phụ của một clip. Gốc tên của clip đã DUY NHẤT trong lô (khoá trùng của
 * `placeStem`, core/naming.ts, so GỐC TÊN không kèm đuôi), nên `<gốc>_contact.jpg` của hai clip
 * không bao giờ đè nhau, và cũng không đè được clip nào (đuôi video ≠ `.jpg`).
 */
export function duongFilePhu(outputPath: string): { toDuyet: string; anhBia: string } {
  const { thuMuc, goc } = tachDuong(outputPath);
  return { toDuyet: `${thuMuc}${goc}${DUOI_TO_DUYET}`, anhBia: `${thuMuc}${goc}${DUOI_ANH_BIA}` };
}

/**
 * Các mốc thử làm bìa, theo THỨ TỰ ưu tiên, tính trong file ra: điểm vào · +1 s (clip dưới 4 s thì
 * ¼ clip — +1 s trên clip 2 s đã là giữa clip) · giữa clip. Bỏ mốc trùng nhau trong một khung 30p.
 */
export function mocUngVienAnhBia(thoiLuong: number): number[] {
  const d = Number.isFinite(thoiLuong) && thoiLuong > 0 ? thoiLuong : 0;
  const tho = [0, Math.min(1, d / 4), d / 2];
  const moc: number[] = [];
  for (const t of tho) {
    if (moc.every((m) => Math.abs(m - t) >= 1 / 30)) moc.push(t);
  }
  return moc;
}

/**
 * LƯỢT ĐO một mốc: giải mã MỘT khung tại `atSec` và để `blackframe` in phần trăm điểm ảnh đen của
 * nó (`amount=0` ⇒ in cho MỌI khung, kể cả khung sáng). Không ghi byte nào (`-f null -`), chạy qua
 * `do_am_luong` — lệnh «chạy argv, trả stderr» sẵn có (đường đo năng lượng tiếng của bộ nghe cũng
 * dùng nó), cùng sổ `Running` nên STOP giết được.
 *
 * KHÔNG thu nhỏ trước khi đo: thu nhỏ trung bình hoá một dòng chữ sáng mảnh trên nền đen thành xám
 * mờ, tức đổi chính câu trả lời. Một khung 4K qua `blackframe` là vài mili giây.
 */
export function argsDoKhungDen(inputPath: string, atSec: number): string[] {
  return [
    '-hide_banner',
    '-nostdin',
    '-ss',
    toFFmpegTime(atSec),
    '-i',
    inputPath,
    '-map',
    '0:v:0',
    '-frames:v',
    '1',
    '-vf',
    `blackframe=amount=0:threshold=${DEN_NGUONG_LUMA}`,
    '-f',
    'null',
    '-',
  ];
}

/**
 * `pblack` của khung ĐẦU TIÊN mà `blackframe` báo. Filter xử lý thêm một khung sau `-frames:v 1`
 * (đo 24/09: in `frame:0` rồi `frame:1`), nên chỉ lấy dòng đầu. Không có dòng nào (mốc nằm sau hết
 * hình, file không giải mã được) ⇒ `null`.
 */
export function docPhanTramDen(chu: string): number | null {
  const khop = /\bframe:\s*\d+\s+pblack:\s*(\d+)/.exec(chu);
  if (!khop) return null;
  const so = Number(khop[1]);
  return Number.isFinite(so) ? so : null;
}

/** Khung «chết» — không dùng làm bìa. Không đo được cũng coi như chết: bìa phải là khung ĐÃ ĐO sáng. */
export function laKhungChet(phanTramDen: number | null): boolean {
  return phanTramDen === null || phanTramDen >= DEN_PHAN_TRAM;
}

/** Ảnh bìa: một khung tại `atSec`, cạnh ngắn ≤ 1080 (không phóng to), JPEG chất lượng cao. */
export function argsAnhBia(inputPath: string, atSec: number, outputPath: string, ghiDe: boolean): string[] {
  return [
    ghiDe ? '-y' : '-n',
    '-hide_banner',
    '-nostdin',
    '-loglevel',
    'error',
    '-ss',
    toFFmpegTime(atSec),
    '-i',
    inputPath,
    '-map',
    '0:v:0',
    '-frames:v',
    '1',
    '-vf',
    chuoiKhoHinhRa(ANH_BIA_CANH_NGAN)!,
    '-q:v',
    '2',
    '-update',
    '1',
    // Đường ra LUÔN là đối số cuối — `spawn_and_track` (cut.rs) lấy `args.last()` làm file để
    // tạo thư mục cha, so trước/sau và dọn file dở.
    outputPath,
  ];
}

/**
 * Tờ duyệt: 30 khung lấy ở GIỮA 30 khoảng đều nhau của file ra.
 *
 * `fps=30/D` TRẦN, không `-ss`. Với nhịp T = D/30, `fps` (làm tròn `near`) giữ cho nhịp k khung
 * CUỐI CÙNG có pts < (k + ½)·T — tức đúng TÂM khoảng thứ k, lệch sớm một khung. Đo 24/09 bằng
 * `showinfo` + checksum trên clip 10 s @30p: nhịp 3 ⇒ khung 1,133 s, nhịp 28 ⇒ 9,467 s, nhịp 29 ⇒
 * 9,8 s; đủ 30 khung. Không lấy mép vì khung 0 là chỗ hay đen nhất (đoạn mở, fade-in) và khung chót
 * là chỗ hay đen thứ nhì.
 *
 * ⚠️ ĐỪNG thêm `-ss D/60` «để vào tâm». Bản đầu của mục này làm thế và DỜI HAI LẦN: mẫu rơi về
 * CUỐI mỗi khoảng, còn nhịp cuối mất hẳn (29 khung + một ô trống) — gate `check:cut:toduyet` khối C
 * đỏ đúng ở phép «3 ô đầu đen» (đo ra 2 ô đen + ô cuối trống).
 *
 * Thiếu khung (thời lượng trong header dài hơn hình thật) thì `tile` vẫn xả tấm dở lúc hết luồng
 * (đo: 10 khung vào lưới 6×5 ⇒ vẫn ra file), ô trống là màu nền.
 */
export function argsToDuyet(inputPath: string, thoiLuong: number, outputPath: string, ghiDe: boolean): string[] {
  const d = Math.max(0.001, thoiLuong);
  return [
    ghiDe ? '-y' : '-n',
    '-hide_banner',
    '-nostdin',
    '-loglevel',
    'error',
    '-i',
    inputPath,
    '-map',
    '0:v:0',
    '-vf',
    `fps=${TO_DUYET_SO_O}/${d.toFixed(6)},scale=${TO_DUYET_O_RONG}:-2,` +
      `tile=${TO_DUYET_COT}x${TO_DUYET_HANG}:padding=${TO_DUYET_KHE}:margin=${TO_DUYET_KHE}`,
    '-frames:v',
    '1',
    '-q:v',
    '3',
    '-update',
    '1',
    outputPath,
  ];
}

/** Kết quả phần phụ của MỘT clip. Clip vẫn giao dù phần này hỏng — nó chỉ mang lời kể. */
export interface KetQuaToDuyet {
  /** Tên file tờ duyệt đã ghi (không thư mục). Vắng = không ghi được — lý do ở `loi`. */
  toDuyet?: string;
  /** Tên file ảnh bìa đã ghi. */
  anhBia?: string;
  /** Giây (trong file ra) của khung được chọn làm bìa. */
  giayAnhBia?: number;
  /** Mọi mốc đã thử đều đen ⇒ CỐ Ý không ghi bìa. */
  khongCoBia?: boolean;
  /** Mốc đã thử và `pblack` đo được — để nhật ký kể được vì sao chọn mốc ấy. */
  daThu?: Array<{ giay: number; phanTramDen: number | null }>;
  /** Câu lỗi của phần hỏng (ffmpeg, huỷ tay…). */
  loi?: string[];
}

/** Một lệnh IPC — `invoke` của Tauri trong app, một bản chạy sidecar trong gate. */
export type GoiLenh = <T>(cmd: string, args: Record<string, unknown>) => Promise<T>;

export interface YeuCauToDuyet {
  /** CÙNG taskId với clip — nút STOP của hàng ấy giết được cả lượt phụ (sổ `Running` khoá theo id). */
  taskId: string;
  /** File ra vừa ghi xong. */
  outputPath: string;
  /** `settings.overwrite` — cùng luật đè với chính clip. */
  ghiDe: boolean;
  /** Cổng xếp hàng cho lượt NẶNG (lưới giải mã trọn file) — engine truyền cổng `exclusive`. */
  hangDoi?: <T>(chay: () => Promise<T>) => Promise<T>;
  signal?: AbortSignal;
}

function cauLoi(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Làm tờ duyệt + ảnh bìa cho MỘT clip đã giao. KHÔNG BAO GIỜ NÉM: mọi hỏng hóc thành `loi`, vì
 * clip đã nằm trên đĩa và đúng — một tờ duyệt hỏng không được phép biến hàng xanh thành đỏ.
 *
 * Thứ tự: đo thời lượng file ra (`probe_source` — chính phép khám của app) → bìa (rẻ: một GOP mỗi
 * mốc) → lưới (đắt: trọn file, qua `hangDoi`). Huỷ tay giữa chừng thì dừng ngay, không thử bước sau.
 */
export async function lamToDuyetAnhBia(goi: GoiLenh, yeuCau: YeuCauToDuyet): Promise<KetQuaToDuyet> {
  const { taskId, outputPath, ghiDe, signal } = yeuCau;
  const hangDoi = yeuCau.hangDoi ?? (<T>(chay: () => Promise<T>) => chay());
  const kq: KetQuaToDuyet = {};
  const loi: string[] = [];
  const daHuy = (e?: unknown) => signal?.aborted === true || (e !== undefined && /cancel/i.test(cauLoi(e)));

  let thoiLuong = 0;
  try {
    const probe = parseProbeOutput(await goi<string>('probe_source', { path: outputPath }));
    thoiLuong = probe?.durationSec ?? 0;
  } catch (error) {
    loi.push(`could not read the clip's length: ${cauLoi(error)}`);
  }
  if (!(thoiLuong > 0)) {
    if (loi.length === 0) loi.push("could not read the clip's length");
    return { loi };
  }

  const { toDuyet, anhBia } = duongFilePhu(outputPath);

  // ── Ảnh bìa ────────────────────────────────────────────────────────────────────────────────────
  const daThu: NonNullable<KetQuaToDuyet['daThu']> = [];
  try {
    for (const giay of mocUngVienAnhBia(thoiLuong)) {
      if (daHuy()) throw new Error('Cancelled');
      const phanTramDen = docPhanTramDen(
        await goi<string>('do_am_luong', { taskId, args: argsDoKhungDen(outputPath, giay) }),
      );
      daThu.push({ giay, phanTramDen });
      if (laKhungChet(phanTramDen)) continue;
      if (daHuy()) throw new Error('Cancelled');
      await goi<number>('run_cut', { taskId, args: argsAnhBia(outputPath, giay, anhBia, ghiDe) });
      kq.anhBia = tenCuoi(anhBia);
      kq.giayAnhBia = giay;
      break;
    }
    if (!kq.anhBia) kq.khongCoBia = true;
  } catch (error) {
    loi.push(`cover image: ${cauLoi(error)}`);
    if (daHuy(error)) return { ...kq, daThu, loi };
  }
  kq.daThu = daThu;

  // ── Tờ duyệt ───────────────────────────────────────────────────────────────────────────────────
  try {
    if (daHuy()) throw new Error('Cancelled');
    await hangDoi(() => {
      // Cùng chốt với lượt cắt: STOP rơi đúng lúc đang XẾP HÀNG sau cổng thì không spawn nữa.
      if (daHuy()) throw new Error('Cancelled');
      return goi<number>('run_cut', { taskId, args: argsToDuyet(outputPath, thoiLuong, toDuyet, ghiDe) });
    });
    kq.toDuyet = tenCuoi(toDuyet);
  } catch (error) {
    loi.push(`contact sheet: ${cauLoi(error)}`);
  }

  if (loi.length > 0) kq.loi = loi;
  return kq;
}
