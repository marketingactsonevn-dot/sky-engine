import { digestMatNa, matNaCuaClip, type MatNa } from '../core/matNa';
import { rasterMatNaTuDo } from '../core/matNaTuDo';
/**
 * LỚP XEM THỬ CÓ MÀU CHO KHUNG XEM LỚN — WebGL2 trên chính pixel của thẻ `<video>` (mũi XEM-THỬ, 04/09).
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO FILE NÀY TỒN TẠI, VÀ VÌ SAO NÓ KHÔNG PHẢI LÀ MỘT «TÍNH NĂNG THÊM»
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Đại ca thử bản dev và báo HAI lỗi — «núm chỉnh sáng/màu chỉ đổi ở thumbnail nhỏ, không vào
 * video ở canvas» và «chỉnh smooth skin không thấy khác». Cả hai là MỘT gốc, và gốc ấy đã được
 * ghi bằng chữ ở đầu `BangChonMau.tsx`: khung xem lớn là một thẻ `<video>` với một `<canvas>`
 * TRONG SUỐT đè lên, và cả `VideoPlayer.tsx` chỉ có ĐÚNG MỘT lời `drawImage` — vẽ ảnh overlay,
 * không bao giờ vẽ pixel của `<video>`. Pixel video không đi qua canvas, nên không có chỗ nào
 * để nhuộm màu.
 *
 * Chú thích cũ gọi đó là «kiến trúc, không phải thiếu công». Đúng — nhưng một kiến trúc làm
 * người dựng không nhìn được thứ mình vừa chỉnh là một kiến trúc phải đổi, không phải một sự
 * thật phải giải thích. File này đổi nó: một canvas THỨ HAI, đục, nằm DƯỚI canvas overlay và
 * TRÙNG KHÍT thẻ `<video>`, vẽ từng khung hình qua một shader WebGL2 làm đúng ba việc mà lượt
 * render thật làm, theo đúng thứ tự ấy.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * THỨ TỰ LÀ BẤT BIẾN, CHÉP TỪ `planAddIns` CHỨ KHÔNG TỰ ĐẶT
 * ══════════════════════════════════════════════════════════════════════════════════════════
 *     MỊN DA  →  CHÍN NÚM CHỈNH MÀU  →  LUT 3D
 * Đúng ba khối `if` cuối của `planAddIns` (engine/ffmpegArgs.ts). Mịn da đi TRƯỚC vì mặt nạ da
 * đọc Cb/Cr của khung CHƯA nhuộm; LUT đi CUỐI vì nó là «cái nhìn cuối». Đảo bất kỳ cặp nào ở
 * đây là dựng một lời nói dối tinh vi hơn cái lời nói dối cũ: người dựng vẫn thấy màu đổi, chỉ
 * là màu khác với file sẽ ra.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * XEM THỬ LÀ XẤP XỈ — VÀ CHỖ XẤP XỈ ĐƯỢC GHI RA, KHÔNG GIẤU
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Có MÁY ĐO thường trực: `npm run check:cut:xemthu:khop` (HM-FC-02 + HM-KT-03) dựng 50 ca qua
 * CHÍNH đường xuất (`buildExportPlan` → `buildCutArgs` → sidecar) và qua CHÍNH lớp này trong Chrome, so
 * bằng `psnr`/`ssim` của ffmpeg, sàn 49,9 dB theo từng kênh R·G·B. Lượt đầu nó bắt năm chỗ lệch thật mà
 * không mắt nào thấy — đã sửa, mỗi chỗ ghi cạnh dòng sửa: `eq` là số nguyên `process_c` chứ không phải
 * công thức tài liệu (`heSoEqNguyen`); `lut3d` và `blend=normal` 8-bit CẮT SÀN; `vf_curves` ghi bảng theo
 * lưới ô cắt và cắt sàn (`bangDuongCong`); từng mắt RGB ghi uint8; hộp `avgblur` là tổng số nguyên chia
 * sàn một lần và `gblur` là mờ MŨ đệ quy chứ không Gauss (`F_HOP_NGANG`, `F_MU_NGANG`). Sau sửa: 53–75 dB.
 * Những chỗ còn xấp xỉ, có chủ đích:
 *   1. YCbCr ↔ RGB. ffmpeg lọc thẳng trên mặt phẳng YUV của file; webview đưa cho ta RGB đã giải mã (và
 *      chroma 4:2:0 đã nội suy). Ta quay ngược về YCbCr bằng BT.709 dải hẹp (`rgbSangYuv`) — đúng cho
 *      footage HD, LỆCH cho footage SD gắn bt601. Vế `<video>` của gate đo cả chuỗi này: sàn ~44 dB.
 *   2. `gblur` ở đây là FIR của nhân mũ cắt ở 1e-3, không phải bộ đệ quy — khác nhau ở MÉP khung.
 *   3. Kích thước xem thử KẸP ở `CANH_DAI_TOI_DA` px cạnh dài. Nguồn lớn hơn ⇒ R của hộp mịn thành số
 *      lẻ (hộp tách hai lượt `F_HOP_TB`, tap ngoài lấy trọng số phần lẻ) và σ co theo tỉ lệ — gần đúng.
 *      Xem thử là để nhìn màu, không phải để soi nét.
 *   4. Bảng LUT nạp dạng RGBA8 (đỉnh lưới làm tròn 8-bit) — lệch ≤ nửa mức trước phép cắt sàn (LUT 54–58 dB).
 * Ô mẫu tĩnh của `BangChonMau` (đi qua CHÍNH ffmpeg) vẫn là NGUỒN SỰ THẬT CUỐI, và vì thế nó
 * không được xoá. Lớp này trả lời câu «màu này trông thế nào», ô mẫu trả lời câu «file ra đúng
 * màu gì».
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * ĐƯỜNG KHÔNG-HIỆU-ỨNG PHẢI RẺ ĐÚNG BẰNG 0
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * `thongSoXemThu()` trả `null` khi mọi núm bằng 0 và không có LUT. `null` ở đây KHÔNG phải «vẽ
 * một khung không đổi» mà là **không mount canvas, không xin context, không cấp một texture
 * nào** — thẻ `<video>` trần giữ nguyên đường phát của hôm qua. Đây là cùng cái luật «0 là
 * không có gì» mà `chuoiChinhMau` giữ cho argv, chỉ đổi chỗ áp dụng.
 */
import { BAN_KINH_CAU_TRUC, BAN_KINH_MIN_DA, DO_NHAY_MIN_DA, NGUONG_DA, TRAN_TRANG_DA, doLoiCauTruc, num } from '../engine/ffmpegArgs';
import { TRANG_DA_CO, duLieuTrangDaRgba } from '../engine/trangDaLut';
import { chinhMauCuaClip, lutCuongCuaClip, minDaCuaClip } from '../core/fingerprint';
import { napVanBanCube } from '../../lib/lutLibrary';
import { KHOA_CHINH_MAU } from '../engine/types';
import type { ChinhMau, MinDa } from '../engine/types';
import type { OverlayItem, Track, VideoSegment } from '../types';
import { lopDieuChinhDungDuoc } from '../core/lopDieuChinh';
import { lopPhuHienThi } from '../core/track';
import { attachedAddInIds, exportWindowsOf, isInsideExportWindows } from '../core/addInCoverage';
import { isOverlayVisibleAt } from './overlayStage';
/* Hiệu ứng hình MỚI (HM-KT-07): tầng xem thử do từng bản khai mang, sổ `hieuUng/` chọn cái vẽ được. */
import { hieuUngCuaClip, hieuUngVeDuoc, soHieuUng, type HieuUngAddIn, type NguCanhXemThu } from '../hieuUng';

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * A · THÔNG SỐ — MỘT HÀM THUẦN, VÀ NÓ LÀ CÁI CÔNG TẮC
 * ══════════════════════════════════════════════════════════════════════════════════════════ */

/** MỘT TẦNG nhuộm: đúng ba nhóm mà một clip — hay một lớp hiệu chỉnh — mang, theo thứ tự DA → MÀU → LUT. */
export interface TangXemThu {
  /** Chín núm chỉnh màu đã chuẩn hoá (`chinhMauCuaClip`), hay `null`. */
  mau: ChinhMau | null;
  /** Ba núm da đã chuẩn hoá (`minDaCuaClip`): mịn · đều màu · trắng, hay `null`. */
  da: MinDa | null;
  /** LUT đang chọn + cường độ 0…1, hay `null`. */
  lut: { id: string; cuong: number } | null;
}

/** Một LỚP HIỆU CHỈNH đang phủ đầu đọc: một tầng + độ mạnh (0, 1] để trộn lên hình bên dưới. */
export interface LopXemThu extends TangXemThu {
  matNa?: MatNa;
  doMo: number;
  /**
   * Hiệu ứng hình của LỚP (HM-FC-12 lát 3), theo bậc — vẽ SAU tầng màu + LUT của lớp, rồi cả lớp trộn theo độ
   * mạnh ở RGB (đúng `chuoiLopCoDa`: `format=gbrp` cuối nhánh). Vắng = lớp không mang hiệu ứng.
   */
  hieuUng?: HieuUngAddIn[];
}

/**
 * Cái mà lớp xem thử phải vẽ cho một khung: tầng của CLIP, rồi các LỚP HIỆU CHỈNH theo thứ tự mảng
 * `overlays` (13/09). Mọi trường `null` và không lớp nào ⇒ không có gì để vẽ cả.
 */
export interface ThongSoXemThu extends TangXemThu {
  lop?: LopXemThu[];
  /**
   * Hiệu ứng hình MỚI của clip (HM-KT-07) mà lớp này VẼ ĐƯỢC, theo bậc — vẽ SAU tầng clip và mọi lớp hiệu
   * chỉnh, đúng khe của `planAddIns`. Vắng = không hiệu ứng nào (khoá không xuất hiện ⇒ JSON y như trước).
   */
  hieuUng?: HieuUngAddIn[];
}

/**
 * Clip này có gì để xem thử không? `null` = KHÔNG — và người gọi phải hiểu `null` là «đừng tạo
 * context», chứ không phải «vẽ một khung trung tính».
 *
 * ĐI QUA `chinhMauCuaClip` / `minDaCuaClip` / `lutCuongCuaClip` chứ không đọc thẳng `clip.mau`:
 * một object toàn số 0 đọc từ file dự án cũ vẫn là `{}` khác `null`, và ba phép chuẩn hoá kia
 * là CHÍNH ba phép mà `resolveClipAddIns` dùng để dựng argv. Hai bản chép tay là hai chỗ để
 * «xem thử bật» và «file ra có mắt lọc» lệch nhau — đúng cái hạng lỗi mà cả file này đi chữa.
 */
export function thongSoXemThu(
  clip: Pick<VideoSegment, 'mau' | 'da' | 'lutId' | 'lutCuong' | 'hieuUng'> | null | undefined,
  /** Lớp hiệu chỉnh đang phủ đầu đọc (`lopXemThuTaiGiay`). Vắng/rỗng = hành vi trước 13/09. */
  lop?: readonly LopXemThu[] | null,
): ThongSoXemThu | null {
  const coLop = !!lop && lop.length > 0;
  if (!clip && !coLop) return null;
  const mau = clip ? chinhMauCuaClip(clip) : null;
  const da = clip ? minDaCuaClip(clip) : null;
  const cuong = clip ? lutCuongCuaClip(clip) : 0;
  const lut = clip?.lutId && cuong > 0 ? { id: clip.lutId, cuong } : null;
  /* Hiệu ứng mới: CÙNG `hieuUngCuaClip` của argv và con dấu ô 23, bớt những cái chưa có shader —
     `'chua-ve-duoc'` không được mount canvas chỉ để vẽ một khung y hệt (bảng thuộc tính nói ra). */
  const hieuUng = clip ? hieuUngVeDuoc(hieuUngCuaClip(clip)).map(({ dn, p }) => ({ id: dn.id, p })) : [];
  if (!mau && !da && !lut && !coLop && hieuUng.length === 0) return null;
  const ra: ThongSoXemThu = coLop ? { mau, da, lut, lop: [...lop] } : { mau, da, lut };
  return hieuUng.length > 0 ? { ...ra, hieuUng } : ra;
}

/**
 * LỚP HIỆU CHỈNH NÀO ĐANG PHỦ GIÂY `t` TRÊN THƯỚC (13/09 — Boss: «layer adjustment … ko hiển thị
 * preview áp dụng như thế nào … chỉnh LUT cũng đang chưa thấy áp dụng vào preview»).
 *
 * Bốn cửa, mỗi cửa là CHÍNH cửa mà file ra đi qua — không cửa nào tự đặt:
 *   1. hàng không ẩn         — `lopPhuHienThi` (cùng hàm của vòng vẽ overlay và của lô xuất);
 *   2. có gắn vào một clip   — `attachedAddInIds` (lớp mồ côi không nung, hợp đồng NO_CLIP);
 *   3. `t` nằm trên một clip SẼ ĐƯỢC GHI RA — `isInsideExportWindows` (clip bỏ tick không nung);
 *   4. `t` trong cửa sổ của lớp, và lớp «dùng được» — `lopDieuChinhDungDuoc` (tắt · độ mạnh · rỗng).
 * Thứ tự trả về = thứ tự mảng `overlays` = thứ tự `planAddIns` chồng các lớp.
 */
export function lopXemThuTaiGiay(
  overlays: readonly OverlayItem[],
  tracks: readonly Track[],
  segments: readonly VideoSegment[],
  t: number,
): LopXemThu[] {
  if (!overlays.some((ov) => ov.type === 'adjust')) return [];
  if (!isInsideExportWindows(exportWindowsOf(segments), t)) return [];
  const gan = attachedAddInIds(segments).overlays;
  const ra: LopXemThu[] = [];
  for (const ov of lopPhuHienThi(overlays, tracks)) {
    if (ov.type !== 'adjust' || !gan.has(ov.id) || !isOverlayVisibleAt(ov, t)) continue;
    const lop = lopDieuChinhDungDuoc(ov);
    if (!lop) continue;
    ra.push({
      ...(lop.matNa ? { matNa: lop.matNa } : {}), mau: lop.mau, da: lop.da, lut: lop.lut && lop.lut.cuongDo > 0 ? { id: lop.lut.id, cuong: lop.lut.cuongDo } : null, doMo: lop.doMo,
      /* Khoá chỉ có khi lớp mang hiệu ứng vẽ được — lớp cũ cho đúng object như trước. */
      ...(hieuUngVeDuoc(lop.hieuUng).length > 0 ? { hieuUng: [...lop.hieuUng] } : {}),
    });
  }
  return ra;
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * B · ĐỌC FILE `.cube`
 * ══════════════════════════════════════════════════════════════════════════════════════════ */

/** Một LUT 3D đã đọc xong: cạnh `co`, và `du` là `co³` bộ RGBA8 theo thứ tự R chạy nhanh nhất. */
export interface CubeDaDoc {
  co: number;
  du: Uint8Array;
}

/**
 * Đọc một file `.cube` (Adobe Cube LUT) thành texture 3D RGBA8.
 *
 * **RGBA8 CHỨ KHÔNG PHẢI FLOAT, VÀ ĐÓ LÀ MỘT LỰA CHỌN CÓ LÝ**: `lut3d` của ffmpeg nhận và trả
 * pixel 8-bit, nên bảng 8-bit KHÔNG phải là chỗ mất chính xác so với đường thật — nó là cùng
 * độ mịn. Đổi lại, không phải xin `OES_texture_float_linear`, thứ WKWebView có thể từ chối.
 *
 * `null` khi file không đọc được: người gọi bỏ LUT, giữ nguyên phần còn lại. Mất màu ở xem thử
 * là chuyện nhìn thấy; ném ở đây là làm hỏng cả khung xem lớn vì một file kho.
 */
export function docCube(text: string): CubeDaDoc | null {
  let co = 0;
  let minR = 0;
  let maxR = 1;
  const gia: number[] = [];
  for (const dongTho of text.split('\n')) {
    const dong = dongTho.trim();
    if (!dong || dong.startsWith('#')) continue;
    if (dong.startsWith('LUT_3D_SIZE')) {
      co = Number.parseInt(dong.slice('LUT_3D_SIZE'.length).trim(), 10);
      continue;
    }
    if (dong.startsWith('DOMAIN_MIN')) {
      minR = Number.parseFloat(dong.split(/\s+/)[1] ?? '0');
      continue;
    }
    if (dong.startsWith('DOMAIN_MAX')) {
      maxR = Number.parseFloat(dong.split(/\s+/)[1] ?? '1');
      continue;
    }
    /* Mọi khoá chữ khác (TITLE, LUT_1D_SIZE, LUT_3D_INPUT_RANGE…) bỏ qua — dòng dữ liệu bắt đầu
       bằng chữ số hay dấu chấm/trừ. */
    if (!/^[-.\d]/.test(dong)) continue;
    const o = dong.split(/\s+/);
    if (o.length < 3) continue;
    gia.push(Number.parseFloat(o[0]), Number.parseFloat(o[1]), Number.parseFloat(o[2]));
  }
  if (!Number.isFinite(co) || co < 2 || co > 128) return null;
  if (gia.length < co * co * co * 3) return null;

  const dai = maxR - minR || 1;
  const du = new Uint8Array(co * co * co * 4);
  for (let i = 0; i < co * co * co; i += 1) {
    for (let c = 0; c < 3; c += 1) {
      const v = (gia[i * 3 + c] - minR) / dai;
      du[i * 4 + c] = Math.max(0, Math.min(255, Math.round(v * 255)));
    }
    du[i * 4 + 3] = 255;
  }
  return { co, du };
}

/**
 * Sổ nhớ `.cube` đã đọc trong phiên — một file `seoul` nặng 885 KB, đọc lại mỗi lần đổi clip là phí.
 *
 * KHÔNG có hàm «quên» nào đi kèm, và đó là một lựa chọn chứ không phải một thiếu sót: trần 8
 * bảng dưới đây đã chặn cái duy nhất phải chặn (một buổi cân màu thử vài chục LUT). Một hàm dọn
 * mà không ai gọi thì tệ hơn không có — nó nói dối rằng có ai đó đang dọn.
 */
const SO_CUBE = new Map<string, CubeDaDoc | null>();

/**
 * Nạp một `.cube` từ kho theo id. `null` khi không đọc được hay không phải bản Tauri.
 *
 * `convertFileSrc` chứ không `fetch(duongDan)`: webview từ chối `file://` thẳng, và giao thức
 * `asset:` đã bật sẵn trong `tauri.conf.json` (cùng đường mà `giaiMaAmThanh` đi).
 */
export async function napCubeTheoId(id: string): Promise<CubeDaDoc | null> {
  const daCo = SO_CUBE.get(id);
  if (daCo !== undefined) return daCo;
  let ket: CubeDaDoc | null = null;
  try {
    /* `napVanBanCube` chứ không tự nối đường kho: luật của gate `check:cut:lut` phép 1 — không
       file nào trong `src/cut/` được cầm đường `.cube` của kho, vì đường ấy mang dấu cách và
       một đường như thế lọt vào `lut3d=file=` là ffmpeg bỏ CẢ CLIP. Ra khỏi `lutLibrary` là
       VĂN BẢN, thứ không có cửa nào rơi vào filtergraph. */
    const van = await napVanBanCube(id);
    if (van) ket = docCube(van);
  } catch {
    ket = null;
  }
  /* TRẦN 8 BẢNG. Một `.cube` 64³ là 1 MB bộ nhớ JS, và một buổi cân màu Đại ca thử vài chục màu:
     một sổ không trần là vài chục MB giữ lại cho tới khi đóng app. Xoá cả sổ chứ không đuổi từng
     cái theo LRU — cái giá của một lượt đọc lại là ~100 ms một lần trong vài chục lượt. */
  if (SO_CUBE.size >= 8) SO_CUBE.clear();
  SO_CUBE.set(id, ket);
  return ket;
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * C · ĐƯỜNG CONG `curves=master` — DỰNG TRÊN CPU, KHÔNG TRONG SHADER
 * ══════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * 256 ô của `curves=master=0/0 0.25/a 0.75/b 1/1` — dựng MỘT LẦN mỗi lần đổi núm, trên CPU.
 *
 * Spline bậc ba TỰ NHIÊN (đạo hàm bậc hai bằng 0 ở hai đầu), giải hệ ba đường chéo — cùng phép nội suy
 * mặc định của `vf_curves`. Và (HM-FC-02 — gate `check:cut:xemthu:khop` bắt được) cùng CÁCH GHI
 * BẢNG của nó, hai chỗ mà phép «đánh giá spline tại i/255 rồi làm tròn» của bản trước bỏ sót:
 *   · mỗi đoạn bắt đầu ở ô `trunc(x_k · 255)` (0,25 → ô 63, 0,75 → ô 191) và đa thức được đánh giá theo
 *     khoảng cách tính TỪ Ô ẤY — không phải từ điểm neo thật;
 *   · giá trị ghi là `trunc(y · 255)` (ép double về int), không làm tròn.
 * Lệch cũ: Vùng tối ±50/±100 · 48,9–49,4 dB. Bảng này được tra bằng `texelFetch` trên RGB 8-bit (như
 * `vf_curves` tra trên mặt phẳng uint8), không lọc song tuyến giữa hai ô.
 */
export function bangDuongCong(diem: readonly (readonly [number, number])[]): Uint8Array {
  const n = diem.length;
  const x = diem.map((d) => d[0]);
  const y = diem.map((d) => d[1]);
  const h: number[] = [];
  for (let i = 0; i < n - 1; i += 1) h.push(x[i + 1] - x[i]);
  /* M[i] = đạo hàm bậc hai tại điểm neo i; M[0] = M[n−1] = 0. Khử xuôi rồi thế ngược (Thomas). */
  const M = new Array<number>(n).fill(0);
  const tren = new Array<number>(n).fill(0);
  for (let i = 1; i < n - 1; i += 1) M[i] = 6 * ((y[i + 1] - y[i]) / h[i] - (y[i] - y[i - 1]) / h[i - 1]);
  for (let i = 1; i < n; i += 1) {
    const duoi = i < n - 1 ? h[i - 1] : 0;
    const giua = i < n - 1 ? 2 * (h[i - 1] + h[i]) : 1;
    const mau = giua - duoi * tren[i - 1];
    const he = mau ? 1 / mau : 1;
    tren[i] = (i < n - 1 ? h[i] : 0) * he;
    M[i] = (M[i] - duoi * M[i - 1]) * he;
  }
  for (let i = n - 2; i >= 0; i -= 1) M[i] -= tren[i] * M[i + 1];

  const ghi = (v: number) => Math.max(0, Math.min(255, Math.trunc(v * 255)));
  const bang = new Uint8Array(256);
  for (let o = 0; o < Math.trunc(x[0] * 255); o += 1) bang[o] = ghi(y[0]);
  for (let k = 0; k < n - 1; k += 1) {
    const b = (y[k + 1] - y[k]) / h[k] - (h[k] * M[k]) / 2 - (h[k] * (M[k + 1] - M[k])) / 6;
    const c = M[k] / 2;
    const d = (M[k + 1] - M[k]) / (6 * h[k]);
    const dau = Math.trunc(x[k] * 255);
    for (let o = dau; o <= Math.trunc(x[k + 1] * 255); o += 1) {
      const t = (o - dau) / 255;
      bang[o] = ghi(y[k] + b * t + c * t * t + d * t * t * t);
    }
  }
  for (let o = Math.trunc(x[n - 1] * 255); o < 256; o += 1) bang[o] = ghi(y[n - 1]);
  return bang;
}

/**
 * Kelvin → hệ số RGB, chép công thức Tanner Helland mà `vf_colortemperature` dùng.
 *
 * Xuất ra để script đo gọi được cùng một phép — hai bản chép tay của một công thức là hai chỗ
 * để chúng lệch nhau, và ở đây chỗ lệch sẽ hiện ra dưới dạng «núm Nhiệt màu xem thử một đằng,
 * file ra một nẻo».
 */
export function kelvinRaRgb(k: number): [number, number, number] {
  const kk = k / 100;
  let r: number;
  let g: number;
  let b: number;
  if (kk <= 66) {
    r = 255;
    g = 99.4708025861 * Math.log(kk) - 161.1195681661;
  } else {
    r = 329.698727446 * Math.pow(kk - 60, -0.1332047592);
    g = 288.1221695283 * Math.pow(kk - 60, -0.0755148492);
  }
  if (kk >= 66) b = 255;
  else if (kk <= 19) b = 0;
  else b = 138.5177312231 * Math.log(kk - 10) - 305.0447927307;
  const kep = (v: number) => Math.max(0, Math.min(255, v)) / 255;
  return [kep(r), kep(g), kep(b)];
}

/**
 * HỆ SỐ NGUYÊN CỦA `eq` — đúng phép `process_c` của `vf_eq` (ffmpeg 8.1.2, bản sidecar) chứ không phải
 * công thức trong tài liệu (HM-FC-02 — gate `check:cut:xemthu:khop` bắt được).
 *
 * Với gamma = 1 và |contrast| < 7,9 (luôn đúng ở SKY), `vf_eq` KHÔNG dùng bảng `contrast·(v−0,5)+0,5+b`
 * mà dùng số nguyên: `pel = ((src · c) >> 12) + b` với `c = trunc(contrast·4096)` và
 * `b = trunc(trunc(100·brightness + 100)·511 / 200) − 128 − trunc(c / 32)`, kẹp 0…255. Mặt phẳng màu đi
 * CÙNG phép với contrast = saturation, brightness = 0. Và ba con số đi qua `av_clipf` — tức bị làm tròn
 * về FLOAT 32-bit trước khi nhân: −0,15 thành −0,150000006, `trunc(84,9999994)` = 84 chứ không 85.
 * Hai hệ quả mà bản «công thức tài liệu» của shader không có, đo trên sidecar (Y = 100):
 *   · brightness −0,15 ⇒ Y 58 (tài liệu: 62) — phơi sáng ÂM tối hơn xem thử 4 mức, cả khung;
 *   · contrast xoay quanh 132 chứ không 127,5; saturation 0 cho chroma 127 chứ không 128 (ám màu nhẹ).
 * Lệch cũ: phơi sáng −50 · 35,8 dB, tương phản ±50 · 43–44 dB, bão hoà +50 · 38 dB.
 *
 * `null` ở một kênh = `vf_eq` để nguyên kênh ấy (contrast 1 và brightness 0 — so trên số FLOAT, như nó).
 * Giá trị đọc lại từ CHÍNH chuỗi argv (`num`), vì đó là thứ ffmpeg nhận. Mọi shader làm toán nguyên khai
 * `precision highp int`: tích `src·c` lên tới ~3,1 triệu, còn `int` mặc định của ES 3.00 (mediump) chỉ
 * được bảo đảm ±2¹⁵ — GPU nào tôn trọng mediump sẽ tràn im lặng.
 */
export function heSoEqNguyen(mau: ChinhMau | null | undefined): { y: [number, number] | null; c: [number, number] | null } {
  const k = (v: number | undefined) => (typeof v === 'number' && Number.isFinite(v) ? v / 100 : 0);
  const kep = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
  const phoiSang = k(mau?.phoiSang);
  const tuongPhan = k(mau?.tuongPhan);
  const baoHoa = k(mau?.baoHoa);
  /* Núm = 0 ⇒ `mauSteps` không khai tuỳ chọn ấy ⇒ ffmpeg giữ mặc định (brightness 0 · contrast 1 · saturation 1). */
  const doc = (v: number, macDinh: number) => Math.fround(v === macDinh ? v : Number(num(v)));
  const sang = doc(phoiSang !== 0 ? kep(0.3 * phoiSang, -1, 1) : 0, 0);
  const tuong = doc(tuongPhan !== 0 ? kep(1 + 0.5 * tuongPhan, 0, 3) : 1, 1);
  const bao = doc(baoHoa !== 0 ? kep(1 + baoHoa, 0, 3) : 1, 1);
  const heSo = (c: number, b: number): [number, number] => {
    const ci = Math.trunc(c * 256 * 16);
    return [ci, Math.trunc((Math.trunc(100 * b + 100) * 511) / 200) - 128 - Math.trunc(ci / 32)];
  };
  return {
    y: tuong === 1 && sang === 0 ? null : heSo(tuong, sang),
    c: bao === 1 ? null : heSo(bao, 0),
  };
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * D · SHADER
 * ══════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * Cạnh dài tối đa của lớp xem thử, tính bằng pixel.
 *
 * 1280 chứ không phải khổ nguồn: hộp xem lớn trong app rộng chừng 700–900 px, nên 1280 đã hơn
 * một điểm ảnh màn cho mỗi điểm ảnh xem thử ở màn Retina thường gặp; còn tải một khung 4K lên
 * GPU mỗi 1/30 giây là **8,3 triệu điểm ảnh** đi qua bus cho một thứ không ai soi nét. Đây là
 * núm đầu tiên phải hạ nếu máy yếu, và hạ nó KHÔNG đổi màu — chỉ đổi độ nét.
 */
export const CANH_DAI_TOI_DA = 1280;

/** Nửa bề rộng tối đa của mọi vòng lặp làm mờ. Vòng lặp ES 3.00 chạy động được, nhưng có trần. */
const TAP_TOI_DA = 32;

/**
 * `nu` và số tap của `gblur` (steps = 1) cho một σ — đúng phép `set_params` của `vf_gblur`: σ đọc về
 * FLOAT, λ = σ²/2, `nu = (1 + 2λ − √(1 + 4λ)) / 2λ`, rồi ép `nu` về float. Nhân mũ `nu^k` cắt khi
 * dưới 1e-3 (σ ≤ ~5,3 px ở khổ xem thử ⇒ ≤ 27 tap). Đo 24/09 (M5 Max, 1280×720, «ba núm» da): cắt 1e-4
 * cho 60,3 dB · 0,50–0,58 ms/lượt; 1e-3 cho 60,2 dB · 0,41–0,44 ms; bản cũ (1/4 khổ, Gauss) 46,6 dB ·
 * 0,19–0,23 ms. Giữ 1e-3: gần như cùng độ khớp, bớt ~⅕ công.
 */
export function heSoGblur(sigma: number): { nu: number; n: number } {
  const s = Math.fround(sigma);
  if (!(s > 0)) return { nu: 0, n: 0 };
  const lambda = (s * s) / 2;
  const nu = Math.fround((1 + 2 * lambda - Math.sqrt(1 + 4 * lambda)) / (2 * lambda));
  if (!(nu > 0)) return { nu: 0, n: 0 };
  return { nu, n: Math.min(TAP_TOI_DA, Math.max(1, Math.ceil(Math.log(1e-3) / Math.log(nu)))) };
}

const DINH = `#version 300 es
in vec2 viTri;
out vec2 uv;
void main(){ uv = viTri * 0.5 + 0.5; gl_Position = vec4(viTri, 0.0, 1.0); }`;

/**
 * BT.709 DẢI HẸP — hai chiều, dùng chung cho mọi shader dưới đây.
 *
 * Y/Cb/Cr giữ ở thang 0…1 của 0…255 (tức 1.0 ⇔ 255) để mọi hằng số chép từ `ffmpegArgs.ts` —
 * `NGUONG_DA`, hằng 128, cửa biên độ T — đi thẳng vào mà không phải quy đổi. Một lần quy đổi
 * bằng tay giữa hai file là một lần để sai.
 *
 * BT.709 chứ không BT.601: Fast Cut ăn footage HD/4K, và mọi khung HD gắn bt709. Footage SD gắn
 * bt601 sẽ lệch — chỗ lệch ấy nằm trong báo cáo, không giấu trong mã.
 */
const MA_TRAN = `
vec3 rgbSangYuv(vec3 c){
  float y  = 0.2126*c.r + 0.7152*c.g + 0.0722*c.b;
  return vec3((16.0 + 219.0*y)/255.0,
              (128.0 + 224.0*((c.b - y)/1.8556))/255.0,
              (128.0 + 224.0*((c.r - y)/1.5748))/255.0);
}
vec3 yuvSangRgb(vec3 v){
  float y  = (v.x*255.0 - 16.0)/219.0;
  float pb = (v.y*255.0 - 128.0)/224.0;
  float pr = (v.z*255.0 - 128.0)/224.0;
  return clamp(vec3(y + 1.5748*pr, y - 0.1873*pb - 0.4681*pr, y + 1.8556*pb), 0.0, 1.0);
}`;

/**
 * Lượt 1 — khung `<video>` → YCbCr. Lật dọc ở ĐÂY, một lần, cho cả chuỗi (xem chú thích lớp).
 *
 * CO TỪ NGUỒN ≥ 2 LẦN KHỔ XEM THỬ = TRUNG BÌNH HỘP `soTap × soTap` điểm ảnh nguồn (R10, 24/09). Một lần lấy mẫu song
 * tuyến ở tỉ lệ 3:1 (4K → 1280) chỉ đọc 4 trong 9 điểm ảnh — răng cưa: gate «xem thử ≡ file ra» vế 4K đo sàn của phép co
 * 41,8 dB, dưới sàn 44 mà vế 1080p lập cho nhánh co. Với tỉ lệ nguyên n, tâm điểm ảnh ra rơi đúng giữa n × n tâm điểm ảnh
 * nguồn nên `soTap` lần đọc song tuyến tại các tâm ấy là hộp đúng. Tỉ lệ < 2 (1080p) giữ nguyên MỘT lần đọc như cũ.
 */
const F_YUV = `#version 300 es
precision highp float;
in vec2 uv; out vec4 ra; uniform sampler2D anh;
uniform int soTap; uniform vec2 buoc;
${MA_TRAN}
void main(){
  vec2 p = vec2(uv.x, 1.0 - uv.y);
  if (soTap <= 1) { ra = vec4(rgbSangYuv(texture(anh, p).rgb), 1.0); return; }
  vec3 tong = vec3(0.0);
  float lech = float(soTap - 1) * 0.5;
  for (int j = 0; j < 4; j++) {
    if (j >= soTap) break;
    for (int i = 0; i < 4; i++) {
      if (i >= soTap) break;
      tong += texture(anh, p + (vec2(float(i), float(j)) - lech) * buoc).rgb;
    }
  }
  ra = vec4(rgbSangYuv(tong / float(soTap * soTap)), 1.0);
}`;

/**
 * TRỘN MỘT LỚP HIỆU CHỈNH lên hình bên dưới theo độ mạnh (13/09) — `mix(dưới, trên, m)`, đúng phép
 * `blend=all_mode=normal` của `planAddIns`, và trộn Ở YCbCr như nó.
 *
 * ĐO RA MỚI BIẾT PHẢI Ở YCbCr (bàn đo WebGL2 thật so với khung ffmpeg dựng bằng `buildCutArgs`; nay
 * canh thường trực bởi `check:cut:xemthu:khop`): bản đầu trộn ở RGB — lý lẽ «đổi hệ màu là affine nên trộn
 * bên nào cũng vậy». Lý lẽ ấy quên phép KẸP: lớp Phơi sáng 60 ở độ mạnh 50 % đẩy da sáng quá 255 ở
 * RGB, bản RGB kẹp TRƯỚC rồi mới trộn (0,9 ⊕ 1,0 → 0,95) còn ffmpeg trộn YCbCr chưa kẹp rồi mới đổi
 * (0,9 ⊕ 1,2 → 1,05 → kẹp 1,0). Lệch TB 4,55/255 · p99 12. Nên cả chuỗi tầng giữ YCbCr, và chỉ lượt
 * ra màn mới đổi sang RGB — một lần, ở cuối, đúng như file ra.
 *
 * MẶT NẠ ĐO Ở GÓC ĐIỂM ẢNH, KHÔNG Ở TÂM (R10, 24/09): `geq` của file ra đọc X/W, Y/H với X, Y là CHỈ SỐ điểm ảnh
 * (`bieuThucAlphaMatNaLop`), còn `uv` là TÂM điểm ảnh. Lệch nửa điểm ảnh ấy làm mép SẮC (mép mềm 0) của mặt nạ lớp lật
 * cả một dải điểm ảnh: gate «xem thử ≡ file ra» ca «mnl-elip-mau» 42,8 dB — 919 điểm ảnh lệch, TẤT CẢ nằm trên đường elip.
 * Nên `alphaMask` trừ nửa điểm ảnh của khổ đang vẽ trước khi đo khoảng cách.
 */
const F_TRON = `#version 300 es
precision highp float;
in vec2 uv; out vec4 ra;
uniform sampler2D duoi, tren, texMask;
uniform float doMo, opF;
uniform bool tronRgb, raRgb, daTruoc;
uniform int hinhMask;
uniform vec2 tamMask, coMask;
uniform float mepMask, gocMask, daoMask;
float alphaMask() {
  if (hinhMask == 0) return 1.0;
  if (hinhMask == 5) return texture(texMask, vec2(uv.x, 1.0 - uv.y)).r;
  vec2 diemMask = vec2(uv.x, 1.0 - uv.y) - 0.5 / vec2(textureSize(duoi, 0));
  vec2 delta = abs(diemMask - tamMask);
  float d;
  if (hinhMask == 4) d = diemMask.x - tamMask.x;
  else if (hinhMask == 3) d = (length(delta / coMask) - 1.0) * min(coMask.x, coMask.y);
  else if (hinhMask == 2) {
    float r = gocMask * min(coMask.x, coMask.y);
    vec2 q = delta - coMask + r;
    d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
  } else d = max(delta.x - coMask.x, delta.y - coMask.y);
  float u = mepMask > 0.0 ? clamp(0.5 - d / (2.0 * mepMask), 0.0, 1.0) : (d <= 0.0 ? 1.0 : 0.0);
  float a = u * u * (3.0 - 2.0 * u);
  return mix(a, 1.0 - a, daoMask);
}
${MA_TRAN}
void main(){
  vec3 d = texture(duoi, uv).rgb;
  vec3 t = texture(tren, uv).rgb;
  if (hinhMask != 0) {
    /* CÓ MẶT NẠ = nhánh chỉnh (blend độ mạnh 8-bit, cắt sàn, ở miền mắt cuối — y hệt nhánh không mặt nạ dưới đây) rồi
       \`maskedmerge\` 8-bit ở yuv444p: \`b + ((o − b)·k + 128) >> 8\`, k = mặt nạ 8-bit (\`geq\` làm tròn). */
    vec3 d8m = floor((tronRgb ? yuvSangRgb(d) : d) * 255.0 + 0.5);
    vec3 t8m = floor(t * 255.0 + 0.5);
    vec3 mm = (daTruoc ? floor(d8m * opF + t8m * (1.0 - opF)) : floor(t8m * opF + d8m * (1.0 - opF))) / 255.0;
    vec3 o8 = floor((tronRgb ? rgbSangYuv(mm) : mm) * 255.0 + 0.5);
    vec3 b8 = floor(d * 255.0 + 0.5);
    float k8 = floor(alphaMask() * 255.0 + 0.5);
    ra = vec4((b8 + floor(((o8 - b8) * k8 + 128.0) / 256.0)) / 255.0, 1.0);
    return;
  }
  /* KHÔNG MẶT NẠ = \`blend=all_mode=normal\` 8-bit của ffmpeg (HM-FC-02): \`top·op + bottom·(1 − op)\`
     tính FLOAT rồi ép về uint8 — CẮT SÀN — ở MIỀN của mắt lọc cuối nhánh lớp (RGB khi nhánh kết bằng LUT /
     đường cong / nhiệt / sắc / rực, YCbCr khi kết bằng eq / nét / da), nhánh gốc được đổi sang miền ấy.
     Lớp có da ghép \`[gốc][đã xử lý]\` với op = 1 − độ mạnh (\`chuoiLopCoDa\`). \`opF\` là float32 ffmpeg đọc. */
  vec3 d8 = floor((tronRgb ? yuvSangRgb(d) : d) * 255.0 + 0.5);
  vec3 t8 = floor(t * 255.0 + 0.5);
  vec3 m = (daTruoc ? floor(d8 * opF + t8 * (1.0 - opF)) : floor(t8 * opF + d8 * (1.0 - opF))) / 255.0;
  ra = vec4(tronRgb && !raRgb ? rgbSangYuv(m) : m, 1.0);
}`;

/**
 * MỜ MŨ HAI PHÍA — thay cho `gblur` của ffmpeg (HM-FC-02). `gblur` mặc định (steps = 1) KHÔNG phải
 * Gauss: nó là bộ lọc đệ quy Alvarez–Mazorra một bậc chạy xuôi rồi ngược mỗi chiều, tức nhân HAI PHÍA
 * `nu^|k|` với `nu` giải từ σ (`heSoGblur`) — cùng phương sai σ² nhưng đỉnh nhọn hơn, đuôi dày hơn Gauss.
 * Bản cũ (FIR Gauss ±3σ trên ảnh thu 1/4) lệch cả HÌNH nhân lẫn độ phân giải: đo trắng da 100 · 48 dB,
 * đều màu 100 · 50,3 dB. Ở đây: nhân mũ cắt khi `nu^k` < 1e-3, KHỔ ĐẦY ĐỦ, lượt ngang giữ tổng ở dấu
 * phẩy tĩnh ×256 trong RGBA16UI (ffmpeg giữ float giữa hai chiều — làm tròn 8-bit ở giữa là lệch nửa mức),
 * lượt dọc làm tròn MỘT lần như `lrintf` của nó. `kenh` chọn mặt phẳng (mặt nạ: r · đều màu: g b).
 */
const F_MU_NGANG = `#version 300 es
precision highp float;
precision highp int;
in vec2 uv; out uvec4 ra; uniform sampler2D anh; uniform int n; uniform float nu; uniform vec3 kenh;
void main(){
  int w = textureSize(anh, 0).x;
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec3 goc = floor(texelFetch(anh, p, 0).rgb * 255.0 + 0.5);
  vec3 tong = goc; float can = 1.0; float wk = 1.0;
  for (int i = 1; i <= ${TAP_TOI_DA}; i++) {
    if (i > n) break;
    wk *= nu;
    tong += wk * (floor(texelFetch(anh, ivec2(min(p.x + i, w - 1), p.y), 0).rgb * 255.0 + 0.5)
                + floor(texelFetch(anh, ivec2(max(p.x - i, 0), p.y), 0).rgb * 255.0 + 0.5));
    can += 2.0 * wk;
  }
  ra = uvec4(uvec3(floor(mix(goc, tong / can, kenh) * 256.0 + 0.5)), 0u);
}`;

const F_MU_DOC = `#version 300 es
precision highp float;
precision highp int;
precision highp usampler2D;
in vec2 uv; out vec4 ra; uniform usampler2D tong; uniform int n; uniform float nu; uniform vec3 kenh;
void main(){
  int h = textureSize(tong, 0).y;
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec3 goc = vec3(texelFetch(tong, p, 0).rgb) / 256.0;
  vec3 s = goc; float can = 1.0; float wk = 1.0;
  for (int j = 1; j <= ${TAP_TOI_DA}; j++) {
    if (j > n) break;
    wk *= nu;
    s += wk * (vec3(texelFetch(tong, ivec2(p.x, min(p.y + j, h - 1)), 0).rgb)
             + vec3(texelFetch(tong, ivec2(p.x, max(p.y - j, 0)), 0).rgb)) / 256.0;
    can += 2.0 * wk;
  }
  ra = vec4(floor(mix(goc, s / can, kenh) + 0.5) / 255.0, 1.0);
}`;

/**
 * MẶT NẠ DA — sáu dốc của `NGUONG_DA`, nhân dồn, chép nguyên `chuoiMinDa`, ở KHỔ ĐẦY ĐỦ.
 *
 * `lut` của ffmpeg ghi `(int)res` kẹp 0…255 — CẮT SÀN; `blend=multiply` là `A·B/255` số nguyên — cũng
 * sàn. Mỗi dốc nhận đúng hai con số của chuỗi argv (`(val − đầu)·hệ số`, cả hai qua `num`) chứ không tự
 * tính lại 255/(cuối − đầu): `-36.4286` trong argv không phải −36,428571…. Dốc `yXuong` có chân LỚN HƠN
 * đỉnh (252 → 242), tức hệ số ÂM — phép rút gọn tay rất dễ đánh mất đúng dấu ấy (mất nó là mặt nạ nhận
 * cả vùng cháy trắng). Bản cũ dựng trên ảnh thu 1/4 (mặt nạ của trung bình ≠ trung bình của mặt nạ).
 */
const F_MATNA = `#version 300 es
precision highp float;
in vec2 uv; out vec4 ra; uniform sampler2D anh;
uniform vec2 dY1, dY2, dU1, dU2, dV1, dV2;
float doc(float v, vec2 d){ return clamp(floor((v - d.x) * d.y), 0.0, 255.0); }
void main(){
  vec3 p = floor(texture(anh, uv).rgb * 255.0 + 0.5);
  float y = floor(doc(p.x, dY1) * doc(p.x, dY2) / 255.0);
  float u = floor(doc(p.y, dU1) * doc(p.y, dU2) / 255.0);
  float v = floor(doc(p.z, dV1) * doc(p.z, dV2) / 255.0);
  ra = vec4(vec3(floor(floor(y * u / 255.0) * v / 255.0) / 255.0), 1.0);
}`;

/**
 * HỘP TRUNG BÌNH một chiều bán kính `r` (có thể LẺ) — nửa của `avgblur=sizeX=R:sizeY=R`.
 *
 * `avgblur` của ffmpeg là hộp đều 2R+1 tap (đo: xung 1 px lan 2R+1 px). Ở khổ xem thử, R nhân
 * theo tỉ lệ khổ ra một số lẻ; tap ngoài cùng lấy trọng số bằng PHẦN LẺ ấy để bán kính hiệu dụng
 * đúng bằng r chứ không nhảy bậc theo khổ — nhảy bậc là cùng núm «mịn 50» cho hai độ mịn ở hai
 * cỡ cửa sổ. CHỈ dùng khi r LẺ (khổ xem thử ≠ khổ nguồn): r nguyên đi `F_HOP_NGANG`/`F_HOP_DOC` — tổng
 * số nguyên, trùng từng bit `avgblur`; bản này làm tròn 8-bit giữa hai lượt nên lệch ±1 mức.
 */
const F_HOP_TB = `#version 300 es
precision highp float;
in vec2 uv; out vec4 ra; uniform sampler2D anh; uniform vec2 buoc; uniform float r;
void main(){
  int n = int(floor(r));
  float le = r - float(n);
  vec4 tong = texture(anh, uv); float can = 1.0;
  for (int i = 1; i <= ${TAP_TOI_DA}; i++) {
    if (i > n) break;
    tong += texture(anh, uv + buoc * float(i)) + texture(anh, uv - buoc * float(i));
    can += 2.0;
  }
  if (le > 0.001 && n < ${TAP_TOI_DA}) {
    float j = float(n + 1);
    tong += le * (texture(anh, uv + buoc * j) + texture(anh, uv - buoc * j));
    can += 2.0 * le;
  }
  ra = tong / can;
}`;

/**
 * HỘP TRUNG BÌNH SỐ NGUYÊN — đúng `avgblur` của ffmpeg khi khổ xem thử = khổ nguồn (HM-FC-02).
 *
 * `avgblur` cộng NGUYÊN cửa sổ (2R+1)² trên uint8 (mép lặp điểm biên) rồi CHIA SÀN MỘT lần. Bản tách hai
 * lượt `F_HOP_TB` làm tròn về 8-bit ở giữa VÀ ở cuối — lệch ±1 mức trên từng pixel da, và vì `kMin` đọc
 * |Y − mean| nên lệch ấy đi thẳng vào trọng số mịn (đo: mịn 100 · 46,2 dB ở 720p). Ở đây vẫn hai lượt
 * (công 2·(2R+1) lượt đọc như cũ — bản 2D một lượt đo được 0,56 ms thay vì 0,32), nhưng lượt ngang ghi
 * TỔNG vào đích số nguyên RGBA16UI (ES 3.0 bắt buộc vẽ được, không cần phần mở rộng float) và lượt dọc
 * cộng tiếp rồi chia sàn: đúng một phép làm tròn, đúng chỗ ffmpeg làm.
 */
const F_HOP_NGANG = `#version 300 es
precision highp float;
precision highp int;
in vec2 uv; out uvec4 ra; uniform sampler2D anh; uniform int n;
void main(){
  int w = textureSize(anh, 0).x;
  ivec2 p = ivec2(gl_FragCoord.xy);
  uvec3 tong = uvec3(0u);
  for (int i = 0; i <= ${2 * TAP_TOI_DA}; i++) {
    if (i > 2 * n) break;
    tong += uvec3(floor(texelFetch(anh, ivec2(clamp(p.x + i - n, 0, w - 1), p.y), 0).rgb * 255.0 + 0.5));
  }
  ra = uvec4(tong, 0u);
}`;

const F_HOP_DOC = `#version 300 es
precision highp float;
precision highp int;
precision highp usampler2D;
in vec2 uv; out vec4 ra; uniform usampler2D tong; uniform int n;
void main(){
  int h = textureSize(tong, 0).y;
  ivec2 p = ivec2(gl_FragCoord.xy);
  uvec3 s = uvec3(0u);
  for (int j = 0; j <= ${2 * TAP_TOI_DA}; j++) {
    if (j > 2 * n) break;
    s += texelFetch(tong, ivec2(p.x, clamp(p.y + j - n, 0, h - 1)), 0).rgb;
  }
  ra = vec4(vec3(s / uint((2 * n + 1) * (2 * n + 1))) / 255.0, 1.0);
}`;

/**
 * NHÁNH DA GỘP LẠI — nhân GPUPixel: `S + β·kMin·mask·(mean − S)` rồi «đều màu» trên chroma.
 *
 * Từng phép cắt uint8 của ffmpeg được giữ, KHÔNG rút gọn: `blend=difference` ghi |Y − mean| ra
 * uint8; `lut` CẮT SÀN khi ghi kMin·β (đo trên binary: 37,54 → 37); `blend=multiply` là
 * floor(A·B/255); `maskedmerge` là ((256 − m)·goc + m·mean + 128) >> 8, tức trọng số m/256 chứ
 * không m/255. Bỏ mấy phép ấy là xem thử ĐẸP HƠN file ra ở đúng những vùng gắt nhất — thứ tệ hơn
 * hẳn một xem thử xấu đều. `doNhay` = 500 (δ²/θ = 50/0,1 của GPUPixel, `DO_NHAY_MIN_DA`). Trên mức 50 thêm CỬA CẤU
 * TRÚC (Q3): `ctTex` = hộp R số nguyên của |hộp r(Y) − hộp R(Y)| (`F_LECH` trên hai hộp rồi CÙNG hai lượt hộp của
 * `avgblur`), `gCauTruc` = `doLoiCauTruc` — `lut2` hai đầu của `chuoiMinDa`, cũng cắt sàn. Mức ≤ 50 ⇒ `gCauTruc` = 0
 * ⇒ biểu thức y như cũ.
 */
const F_MIN = `#version 300 es
precision highp float;
in vec2 uv; out vec4 ra;
uniform sampler2D goc, tb, mn, mauDeu, ctTex;
uniform float beta255, doNhay, gCauTruc; uniform bool coMin, coDeu;
float u8(float v){ return floor(v * 255.0 + 0.5); }
void main(){
  vec3 s0 = u8(1.0) * texture(goc, uv).rgb;
  s0 = floor(s0 + 0.5);
  vec3 kq = s0;
  float mask = u8(texture(mn, uv).r);
  if (coMin) {
    vec3 tbv = floor(texture(tb, uv).rgb * 255.0 + 0.5);
    float d = abs(s0.x - tbv.x);
    float ct = floor(texture(ctTex, uv).r * 255.0 + 0.5);
    float kmin = gCauTruc > 0.0
      ? floor(beta255 / (1.0 + (doNhay * d * d + gCauTruc * ct * ct) / 65025.0))
      : floor(beta255 / (1.0 + doNhay * d * d / 65025.0));
    float w = floor(kmin * mask / 255.0);
    kq = floor(((256.0 - w) * s0 + w * tbv + 128.0) / 256.0);
  }
  if (coDeu) {
    vec2 c = floor(texture(mauDeu, uv).gb * 255.0 + 0.5);
    kq.yz = floor(((256.0 - mask) * kq.yz + mask * c + 128.0) / 256.0);
  }
  ra = vec4(kq / 255.0, 1.0);
}`;

/**
 * |Y(goc) − Y(tb)| ghi uint8 — đúng `blend=difference,extractplanes=y` của `chuoiMinDa` (Q3: goc = hộp nhỏ r, tb = hộp
 * R), để hộp của cửa cấu trúc đọc CÙNG số nguyên ffmpeg hộp lại.
 */
const F_LECH = `#version 300 es
precision highp float;
in vec2 uv; out vec4 ra; uniform sampler2D goc, tb;
void main(){
  float y = floor(texture(goc, uv).r * 255.0 + 0.5);
  float m = floor(texture(tb, uv).r * 255.0 + 0.5);
  ra = vec4(vec3(abs(y - m) / 255.0), 1.0);
}`;

/**
 * Nội suy TỨ DIỆN trong một bảng 3D — chung cho LUT màu (`F_CUOI`) và bảng trắng da (`F_TRANG`).
 *
 * VIẾT TAY chứ không `texture(bang, c)` với LINEAR: LINEAR là song tam tuyến (trilinear), còn
 * `lut3d` của ffmpeg mặc định tứ diện — hai phép khác nhau tới 2…3/255 ở vùng bão hoà.
 */
const TU_DIEN = `
vec3 dinh(sampler3D b, int n, ivec3 p){ return texelFetch(b, clamp(p, ivec3(0), ivec3(n - 1)), 0).rgb; }
vec3 tuDien(sampler3D b, int n, vec3 c){
  float N = float(n - 1);
  vec3 p = clamp(c, 0.0, 1.0) * N;
  ivec3 i = ivec3(floor(p));
  vec3 f = p - vec3(i);
  vec3 c000 = dinh(b, n, i), c111 = dinh(b, n, i + ivec3(1));
  if (f.r > f.g) {
    if (f.g > f.b)      return c000 + f.r*(dinh(b,n,i+ivec3(1,0,0))-c000) + f.g*(dinh(b,n,i+ivec3(1,1,0))-dinh(b,n,i+ivec3(1,0,0))) + f.b*(c111-dinh(b,n,i+ivec3(1,1,0)));
    else if (f.r > f.b) return c000 + f.r*(dinh(b,n,i+ivec3(1,0,0))-c000) + f.b*(dinh(b,n,i+ivec3(1,0,1))-dinh(b,n,i+ivec3(1,0,0))) + f.g*(c111-dinh(b,n,i+ivec3(1,0,1)));
    else                return c000 + f.b*(dinh(b,n,i+ivec3(0,0,1))-c000) + f.r*(dinh(b,n,i+ivec3(1,0,1))-dinh(b,n,i+ivec3(0,0,1))) + f.g*(c111-dinh(b,n,i+ivec3(1,0,1)));
  } else {
    if (f.b > f.g)      return c000 + f.b*(dinh(b,n,i+ivec3(0,0,1))-c000) + f.g*(dinh(b,n,i+ivec3(0,1,1))-dinh(b,n,i+ivec3(0,0,1))) + f.r*(c111-dinh(b,n,i+ivec3(0,1,1)));
    else if (f.b > f.r) return c000 + f.g*(dinh(b,n,i+ivec3(0,1,0))-c000) + f.b*(dinh(b,n,i+ivec3(0,1,1))-dinh(b,n,i+ivec3(0,1,0))) + f.r*(c111-dinh(b,n,i+ivec3(0,1,1)));
    else                return c000 + f.g*(dinh(b,n,i+ivec3(0,1,0))-c000) + f.r*(dinh(b,n,i+ivec3(1,1,0))-dinh(b,n,i+ivec3(0,1,0))) + f.b*(c111-dinh(b,n,i+ivec3(1,1,0)));
  }
}
/* \`lut3d\` của ffmpeg 8-bit (HM-FC-02): nhận RGB 8-bit (swscale đã làm tròn khi đổi sang gbrp) và
   GHI bằng \`av_clip_uintp2(v · 255)\` — ép float về int, tức CẮT SÀN chứ không làm tròn. Viết tay phép làm
   tròn của RGBA8 là lệch nửa mức ở MỌI pixel qua LUT (đo: LUT 51 dB, LUT 60 % 49,2 dB). */
vec3 lut3d8(sampler3D b, int n, vec3 c){
  return floor(clamp(tuDien(b, n, floor(c * 255.0 + 0.5) / 255.0), 0.0, 1.0) * 255.0) / 255.0;
}`;

/**
 * TRẮNG DA — bảng 25³ của GPUPixel qua tứ diện, trộn theo `mask · hệ số` — chép `chuoiMinDa`:
 * `lut3d` chạy trên RGB rồi `format=yuv444p`, mặt nạ nhân hệ số qua `lut` (cắt sàn), rồi
 * `maskedmerge` với trọng số m/256. Ra vẫn là YCbCr để chín núm màu đọc tiếp như mọi khi.
 */
const F_TRANG = `#version 300 es
precision highp float;
precision highp sampler3D;
in vec2 uv; out vec4 ra;
uniform sampler2D anh, mn;
uniform sampler3D bangTrang;
uniform float heSo; uniform int coTrangCanh;
${MA_TRAN}
${TU_DIEN}
void main(){
  vec3 v = floor(texture(anh, uv).rgb * 255.0 + 0.5);
  vec3 c = yuvSangRgb(v / 255.0);
  vec3 t = floor(rgbSangYuv(lut3d8(bangTrang, coTrangCanh, c)) * 255.0 + 0.5);
  float m = floor(floor(texture(mn, uv).r * 255.0 + 0.5) * heSo);
  ra = vec4(floor(((256.0 - m) * v + m * t + 128.0) / 256.0) / 255.0, 1.0);
}`;

/**
 * CHÍN NÚM CHỈNH MÀU — cùng công thức, cùng thứ tự, cùng dải kẹp với `mauSteps`.
 *
 * `eq` chạy trên YUV (đúng như `vf_eq`: `contrast*(v−0.5)+0.5+brightness` trên luma, `(c−128)·s
 * +128` trên hai mặt phẳng màu); bốn mắt giữa chạy trên RGB vì bốn mắt lọc ấy chỉ nhận RGB và
 * ffmpeg tự chèn phép đổi không gian màu. `raYuv` bật khi còn núm Nét phía sau — nét là phép
 * trên luma, nên nó cần đầu ra YUV; tắt khi không, để bớt đúng một lượt đổi qua đổi lại.
 */
const F_MAU = `#version 300 es
precision highp float;
precision highp int;
in vec2 uv; out vec4 ra;
uniform sampler2D anh, cong;
uniform bool coEqY, coEqC, coCong, coNhiet, coMix, coRuc, raYuv;
uniform ivec2 eqY, eqC;
uniform float ruc;
uniform vec3 nhiet, hsMix;
${MA_TRAN}
float sang3(vec3 c){ return 0.5 * (max(max(c.r,c.g),c.b) + min(min(c.r,c.g),c.b)); }
void main(){
  vec3 v = texture(anh, uv).rgb;
  /* \`eq\` = số nguyên của \`process_c\` (xem \`heSoEqNguyen\`): \`((src·c) >> 12) + b\`, kẹp 0…255, trên từng mặt phẳng. */
  if (coEqY) {
    int p = ((int(floor(v.x * 255.0 + 0.5)) * eqY.x) >> 12) + eqY.y;
    v.x = float(clamp(p, 0, 255)) / 255.0;
  }
  if (coEqC) {
    ivec2 p = ((ivec2(floor(v.yz * 255.0 + 0.5)) * eqC.x) >> 12) + eqC.y;
    v.yz = vec2(clamp(p, ivec2(0), ivec2(255))) / 255.0;
  }
  /* CHỈ \`eq\` VÀ ĐẦU RA YCbCr ⇒ KHÔNG đi vòng qua RGB (13/09). \`vf_eq\` chạy thẳng trên mặt phẳng YUV
     và trả YUV; một vòng YUV→RGB→YUV ở đây KẸP RGB giữa chừng — thứ ffmpeg không làm — và cái kẹp
     ấy lộ ra ngay khi một phép trộn (lớp hiệu chỉnh dưới 100 %) hay Nét đứng sau. */
  if (raYuv && !coCong && !coNhiet && !coMix && !coRuc) { ra = vec4(v, 1.0); return; }
  /* Mỗi mắt RGB của ffmpeg nhận và GHI mặt phẳng uint8 (HM-FC-02): đổi sang \`gbrp\` làm tròn;
     \`colortemperature\` và \`vibrance\` ghi bằng \`av_clip_uint8(float)\` — CẮT SÀN; \`colorchannelmixer\`
     ghi bằng \`lrintf\` — làm tròn. Giữ đúng từng chỗ ấy thay vì chạy cả chuỗi bằng float liền mạch. */
  vec3 c = floor(yuvSangRgb(v) * 255.0 + 0.5) / 255.0;
  if (coCong) {
    /* Tra ĐÚNG ô của RGB 8-bit (\`vf_curves\` tra trên uint8) — \`texture\` lọc song tuyến giữa hai ô. */
    ivec3 o = ivec3(floor(c * 255.0 + 0.5));
    c = vec3(texelFetch(cong, ivec2(o.r, 0), 0).r, texelFetch(cong, ivec2(o.g, 0), 0).r, texelFetch(cong, ivec2(o.b, 0), 0).r);
  }
  if (coNhiet) {
    /* NHÂN THẲNG hệ số Kelvin, KHÔNG trung bình với màu gốc: đã đo trên binary đóng kèm (xám
       128 ở 4050 K ra 154·125·101, đúng bằng phép nhân thẳng rồi giữ độ sáng). Một bước
       0.5*(n+c) viết thêm cho «nhẹ tay» làm núm Nhiệt màu xem thử chỉ mạnh bằng NỬA file ra —
       đo được 9,5/255 lệch trung bình. */
    vec3 n = c * nhiet;
    float l0 = sang3(c), l1 = sang3(n);
    if (l0 > 0.0 && l1 > 0.0) n *= l0 / l1;
    c = clamp(floor(n * 255.0), 0.0, 255.0) / 255.0;
  }
  if (coMix) c = clamp(floor(c * hsMix * 255.0 + 0.5), 0.0, 255.0) / 255.0;
  if (coRuc) {
    float bh = max(max(c.r,c.g),c.b) - min(min(c.r,c.g),c.b);
    float lum = c.r*0.212656 + c.g*0.715158 + c.b*0.072186;
    /* cf = 1 + I + |I|·bh, KHONG phai 1 + I·(1 - sign(I)·bh) như tài liệu vibrance mô tả. Đo
       trên chính binary đóng kèm (8 màu mẫu, ba mức cường độ, giải ngược hệ số): cường độ DƯƠNG
       nâng màu ĐÃ bão hoà MẠNH HƠN, cường độ ÂM hạ màu bão hoà mạnh hơn. Chép công thức trong tài liệu
       vào đây là lệch tới 1,8/255 trung bình và 49/255 ở đỉnh — nhìn ra được trên môi và áo màu. */
    float cf = 1.0 + ruc + abs(ruc) * bh;
    c = clamp(floor((vec3(lum) + (c - vec3(lum)) * cf) * 255.0), 0.0, 255.0) / 255.0;
  }
  ra = vec4(raYuv ? rgbSangYuv(c) : c, 1.0);
}`;

/**
 * Nửa một chiều của mắt làm mờ mà `unsharp=5:5:…:5:5:0` dùng, trên RIÊNG kênh luma.
 *
 * NHÂN BINOM [1 4 6 4 1]/16, KHÔNG PHẢI HỘP 1/5. Đo trên chính binary đóng kèm: một cột sáng
 * 188 trên nền 102, `unsharp=5:5:1:5:5:0`, giải ngược ra trọng số
 * [0,0581 · 0,2558 · 0,3721 · 0,2558 · 0,0581] — đúng [1 4 6 4 1]/16 trong sai số 8-bit, ở CẢ
 * hai chiều (đo lại sau `transpose` cho cùng con số). Một hộp đều 1/5 viết theo trí nhớ làm núm
 * Nét xem thử tạo quầng RỘNG hơn quầng thật, và quầng là đúng thứ người dựng nhìn khi kéo núm.
 */
const F_HOP = `#version 300 es
precision highp float;
in vec2 uv; out vec4 ra; uniform sampler2D anh; uniform vec2 buoc;
const float W[5] = float[5](0.0625, 0.25, 0.375, 0.25, 0.0625);
void main(){
  float s = 0.0;
  for (int i = -2; i <= 2; i++) s += W[i + 2] * texture(anh, uv + buoc * float(i)).x;
  ra = vec4(vec3(s), 1.0);
}`;

const F_CUOI = `#version 300 es
precision highp float;
precision highp sampler3D;
in vec2 uv; out vec4 ra;
uniform sampler2D anh, hop;
uniform sampler3D bang;
uniform bool coNet, coLut, vaoYuv, raYuv;
uniform float net, cuong; uniform int coLutCanh;
${MA_TRAN}
${TU_DIEN}
void main(){
  vec4 t = texture(anh, uv);
  vec3 c;
  if (vaoYuv) {
    vec3 v = t.rgb;
    if (coNet) v.x = clamp(v.x + (v.x - texture(hop, uv).x) * net, 0.0, 1.0);
    /* \`raYuv\` (13/09): tầng này còn một phép trộn lớp phía sau ⇒ giữ YCbCr, chưa kẹp RGB. */
    if (raYuv && !coLut) { ra = vec4(v, 1.0); return; }
    c = yuvSangRgb(v);
  } else {
    c = t.rgb;
  }
  if (coLut) {
    /* \`lut3d\` rồi \`blend=normal\` 8-bit của ffmpeg — cả hai CẮT SÀN khi ghi (xem \`lut3d8\`). */
    vec3 c8 = floor(c * 255.0 + 0.5);
    vec3 l8 = lut3d8(bang, coLutCanh, c8 / 255.0) * 255.0;
    c = (cuong >= 1.0 ? l8 : floor(l8 * cuong + c8 * (1.0 - cuong))) / 255.0;
  }
  ra = vec4(raYuv ? rgbSangYuv(c) : c, 1.0);
}`;

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * E · LỚP XEM THỬ
 * ══════════════════════════════════════════════════════════════════════════════════════════ */

/** Cái mà lớp này lấy pixel ra được: thẻ `<video>` lúc chạy thật, `<img>`/`<canvas>` lúc đo. */
export type NguonKhung = HTMLVideoElement | HTMLImageElement | HTMLCanvasElement;

/** Khổ THẬT của nguồn — ba loại phần tử khai ba tên khác nhau cho cùng một con số. */
function khoNguon(n: NguonKhung): { w: number; h: number } {
  if ('videoWidth' in n) return { w: n.videoWidth, h: n.videoHeight };
  if ('naturalWidth' in n) return { w: n.naturalWidth, h: n.naturalHeight };
  return { w: n.width, h: n.height };
}

interface Dich {
  tex: WebGLTexture;
  fbo: WebGLFramebuffer;
  w: number;
  h: number;
}

/**
 * Một lớp xem thử gắn vào MỘT canvas.
 *
 * **MỌI TÀI NGUYÊN ĐI QUA `nho()` HAY `dich()`**, và cả hai ghi vào một sổ. `huy()` duyệt sổ ấy
 * — không có nhánh «cái này chắc GPU tự dọn». Gate `check:muot` bấm loạn (đổi clip, đóng mở
 * workspace hàng trăm lượt) và một texture 4K rò mỗi lượt là vài trăm MB VRAM trong một phút.
 */
export class LopXemThuMau {
  private readonly gl: WebGL2RenderingContext;
  private readonly ct = new Map<string, WebGLProgram>();
  private readonly texRac: WebGLTexture[] = [];
  private readonly dichs = new Map<string, Dich>();
  private vao: WebGLVertexArrayObject | null = null;
  private dem: WebGLBuffer | null = null;

  private texVideo: WebGLTexture | null = null;
  /**
   * Bảng đường cong THEO TẦNG (13/09): `c` cho clip, `l0`, `l1`… cho từng lớp hiệu chỉnh — mỗi tầng
   * có vùng tối/vùng sáng riêng. 256 byte một bảng; cấp qua `nhoTex` nên `huy()` trả hết.
   */
  private readonly congs = new Map<string, WebGLTexture>();
  /**
   * LUT THEO ID (13/09): clip và từng lớp có thể mang LUT khác nhau cùng lúc. Id nào không còn tầng
   * nào dùng thì texture bị XOÁ ngay trong `datThongSo` — cùng lời hứa không rò của bản một-LUT.
   */
  private readonly luts = new Map<string, { tex: WebGLTexture; canh: number }>();
  /** Bảng trắng da 25³ — cấp LẦN ĐẦU núm trắng > 0, giữ tới `huy()` (62 KB VRAM, không đáng đuổi). */
  private texTrang: WebGLTexture | null = null;
  /**
   * Bảng tra của hiệu ứng mới (HM-KT-07), khoá `id|khoaBang`. Khoá nào thông số mới không còn dùng thì
   * XOÁ ngay trong `datThongSo` — cùng lời hứa không rò của LUT.
   */
  private readonly bangHu = new Map<string, WebGLTexture>();
  /** Texture mặt nạ tự do (`tuDo`) cho lớp điều chỉnh, khoá theo `digest:w:h` (trần 8 mục). */
  private readonly matNaTex = new Map<string, WebGLTexture>();

  private thongSo: ThongSoXemThu | null = null;
  private w = 0;
  private h = 0;
  private daHuy = false;

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    this.dungHinhHoc();
  }

  /**
   * Mở một context WebGL2 trên canvas, hay `null` nếu bản dựng này không có.
   *
   * `null` KHÔNG phải lỗi: bản web trong jsdom (mọi gate chạy qua đó) không có WebGL, và một
   * webview cũ có thể chỉ có WebGL1. Người gọi ẩn canvas và về lại thẻ `<video>` trần — mất màu
   * ở xem thử, không mất gì ở file ra.
   */
  static mo(canvas: HTMLCanvasElement): LopXemThuMau | null {
    let gl: WebGL2RenderingContext | null = null;
    try {
      gl = canvas.getContext('webgl2', {
        alpha: false,
        antialias: false,
        depth: false,
        stencil: false,
        premultipliedAlpha: false,
        preserveDrawingBuffer: false,
        powerPreference: 'default',
      }) as WebGL2RenderingContext | null;
    } catch {
      gl = null;
    }
    if (!gl || gl.isContextLost()) return null;
    const lop = new LopXemThuMau(gl);
    try {
      lop.dungHetChuongTrinh();
      return lop;
    } catch (e) {
      /* Shader hỏng ⇒ KHÔNG có lớp, chứ không phải một lớp vẽ ra khung đen. Người gọi thấy
         `null` và giữ nguyên thẻ `<video>` trần — cùng đường mà một webview không có WebGL2 đi. */
      lop.huy(false);
      console.error(e);
      return null;
    }
  }

  /** Dịch sẵn cả mười ba chương trình. Vài mili giây, đổi lấy việc shader hỏng lộ ra NGAY. */
  private dungHetChuongTrinh(): void {
    this.chuongTrinh('yuv', F_YUV);
    this.chuongTrinh('muNgang', F_MU_NGANG);
    this.chuongTrinh('muDoc', F_MU_DOC);
    this.chuongTrinh('matna', F_MATNA);
    this.chuongTrinh('hopTb', F_HOP_TB);
    this.chuongTrinh('hopNgang', F_HOP_NGANG);
    this.chuongTrinh('hopDoc', F_HOP_DOC);
    this.chuongTrinh('min', F_MIN);
    this.chuongTrinh('lech', F_LECH);
    this.chuongTrinh('trang', F_TRANG);
    this.chuongTrinh('mau', F_MAU);
    this.chuongTrinh('hop', F_HOP);
    this.chuongTrinh('cuoi', F_CUOI);
    this.chuongTrinh('tron', F_TRON);
    /* Shader của MỌI hiệu ứng mới đã đăng ký (HM-KT-07) dịch cùng lúc — hỏng là lộ ra NGAY, cùng luật. */
    for (const dn of soHieuUng()) {
      if (dn.xemThu === 'chua-ve-duoc') continue;
      this.chuongTrinh(`hu:${dn.id}`, dn.xemThu.ma);
      /* Lượt phụ (HM-FC-12 — làm mờ nhiều lượt của quầng sáng / halation): cùng luật dịch sớm. */
      for (const [ten, ma] of Object.entries(dn.xemThu.maPhu ?? {})) this.chuongTrinh(`hu:${dn.id}:${ten}`, ma);
    }
  }

  private dungHinhHoc(): void {
    const gl = this.gl;
    this.dem = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.dem);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
  }

  private chuongTrinh(ten: string, ma: string): WebGLProgram {
    const daCo = this.ct.get(ten);
    if (daCo) return daCo;
    const gl = this.gl;
    const dich = (loai: number, nguon: string): WebGLShader => {
      const s = gl.createShader(loai) as WebGLShader;
      gl.shaderSource(s, nguon);
      gl.compileShader(s);
      return s;
    };
    const vs = dich(gl.VERTEX_SHADER, DINH);
    const fs = dich(gl.FRAGMENT_SHADER, ma);
    const p = gl.createProgram() as WebGLProgram;
    gl.attachShader(p, vs);
    gl.attachShader(p, fs);
    gl.bindAttribLocation(p, 0, 'viTri');
    gl.linkProgram(p);
    /* NÓI TO KHI SHADER HỎNG. WebGL dịch shader IM LẶNG: một dấu chấm phẩy thiếu cho ra một
       chương trình không chạy, một canvas ĐEN, và không một dòng nào trong console — đúng cái
       hạng lỗi mà repo này bắt phải có máy canh. Ném chứ không `console.warn`: người gọi bắt
       được thì nó về lại thẻ `<video>` trần (mất màu xem thử), còn nuốt là để lại một khung
       đen mà không ai biết vì sao. */
    if (!gl.getShaderParameter(vs, gl.COMPILE_STATUS) || !gl.getShaderParameter(fs, gl.COMPILE_STATUS)) {
      const loi = `${gl.getShaderInfoLog(vs) ?? ''}${gl.getShaderInfoLog(fs) ?? ''}`;
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      gl.deleteProgram(p);
      throw new Error(`xemThuMau: shader «${ten}» không dịch được — ${loi}`);
    }
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      const loi = gl.getProgramInfoLog(p) ?? '';
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      gl.deleteProgram(p);
      throw new Error(`xemThuMau: chương trình «${ten}» không nối được — ${loi}`);
    }
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    this.ct.set(ten, p);
    return p;
  }

  private nhoTex(): WebGLTexture {
    const t = this.gl.createTexture() as WebGLTexture;
    this.texRac.push(t);
    return t;
  }

  /**
   * Một đích vẽ (texture + framebuffer) mang tên, cấp lại khi đổi khổ. `nguyen` = RGBA16UI (tổng số nguyên
   * của hộp trung bình — xem `F_HOP_NGANG`), lọc NEAREST vì texture số nguyên không lọc được; tên đích
   * số nguyên không bao giờ trùng tên đích RGBA8.
   */
  private dich(ten: string, w: number, h: number, nguyen = false): Dich {
    const gl = this.gl;
    const cu = this.dichs.get(ten);
    if (cu && cu.w === w && cu.h === h) return cu;
    if (cu) {
      gl.deleteTexture(cu.tex);
      gl.deleteFramebuffer(cu.fbo);
      this.dichs.delete(ten);
    }
    const tex = gl.createTexture() as WebGLTexture;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    if (nguyen) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16UI, w, h, 0, gl.RGBA_INTEGER, gl.UNSIGNED_SHORT, null);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, nguyen ? gl.NEAREST : gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, nguyen ? gl.NEAREST : gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const fbo = gl.createFramebuffer() as WebGLFramebuffer;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    const d: Dich = { tex, fbo, w, h };
    this.dichs.set(ten, d);
    return d;
  }

  private ganTex(p: WebGLProgram, ten: string, don: number, tex: WebGLTexture | null, ba = false): void {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0 + don);
    gl.bindTexture(ba ? gl.TEXTURE_3D : gl.TEXTURE_2D, tex);
    gl.uniform1i(gl.getUniformLocation(p, ten), don);
  }

  /* `_p` chỉ để chỗ gọi đọc ra «vẽ bằng chương trình nào» — GL lấy chương trình từ `useProgram`. */
  private ve1(_p: WebGLProgram, d: Dich | null): void {
    const gl = this.gl;
    if (d) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, d.fbo);
      gl.viewport(0, 0, d.w, d.h);
    } else {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, this.w, this.h);
    }
    gl.bindVertexArray(this.vao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /**
   * Đặt thông số mới. XOÁ texture LUT nào không còn tầng nào dùng — đó là chỗ rò duy nhất mà một
   * lớp xem thử sống lâu có thể có: `.cube` 64³ là 1 MB VRAM, và Đại ca đổi màu hàng trăm lượt
   * trong một buổi cân màu.
   *
   * `cube` là bảng của LUT CLIP (hợp đồng trước 13/09, gate `check:cut:xemtruoc` gọi đúng dạng
   * này); `cubeLop` là bảng của các lớp hiệu chỉnh theo id. Id nào chưa có bảng (đang nạp) thì tầng
   * ấy tạm vẽ không LUT, và lượt gọi kế tiếp — khi bảng về — cấp texture.
   */
  datThongSo(
    thongSo: ThongSoXemThu | null,
    cube: CubeDaDoc | null,
    cubeLop?: ReadonlyMap<string, CubeDaDoc | null> | null,
    giuLut = false,
  ): void {
    if (this.daHuy) return;
    this.thongSo = thongSo;
    const gl = this.gl;
    const can = new Map<string, CubeDaDoc>();
    if (thongSo?.lut && cube) can.set(thongSo.lut.id, cube);
    for (const lop of thongSo?.lop ?? []) {
      const c = lop.lut ? cubeLop?.get(lop.lut.id) : null;
      if (lop.lut && c) can.set(lop.lut.id, c);
    }
    for (const [id, cu] of this.luts) {
      if (can.has(id) || giuLut) continue;
      gl.deleteTexture(cu.tex);
      const i = this.texRac.indexOf(cu.tex);
      if (i >= 0) this.texRac.splice(i, 1);
      this.luts.delete(id);
    }
    for (const [id, c] of can) {
      if (this.luts.has(id)) continue;
      const t = this.nhoTex();
      gl.bindTexture(gl.TEXTURE_3D, t);
      gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA8, c.co, c.co, c.co, 0, gl.RGBA, gl.UNSIGNED_BYTE, c.du);
      gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE);
      this.luts.set(id, { tex: t, canh: c.co });
    }
    if (giuLut) {
      for (const [id, cu] of this.luts) {
        if (this.luts.size <= 8) break;
        if (can.has(id)) continue;
        gl.deleteTexture(cu.tex);
        const i = this.texRac.indexOf(cu.tex);
        if (i >= 0) this.texRac.splice(i, 1);
        this.luts.delete(id);
      }
    }
    this.datCong('c', thongSo?.mau);
    (thongSo?.lop ?? []).forEach((lop, i) => this.datCong(`l${i}`, lop.mau));
    /* Bảng tra hiệu ứng mới: giữ đúng khoá thông số này dùng, xoá phần còn lại (cấp lười ở `veHieuUng`). */
    if (this.bangHu.size > 0) {
      /* Của clip VÀ của mọi lớp hiệu chỉnh (HM-FC-12 lát 3) — một bảng dùng chung khi cùng khoá. */
      const canHu = new Set([thongSo?.hieuUng, ...(thongSo?.lop ?? []).map((l) => l.hieuUng)]
        .flatMap((ds) => hieuUngVeDuoc(ds).map(({ dn, p, shader }) => `${dn.id}|${shader.khoaBang?.(p) ?? ''}`)));
      for (const [khoa, tex] of this.bangHu) {
        if (canHu.has(khoa)) continue;
        gl.deleteTexture(tex);
        const i = this.texRac.indexOf(tex);
        if (i >= 0) this.texRac.splice(i, 1);
        this.bangHu.delete(khoa);
      }
    }
  }

  /** Bảng đường cong của một tầng — dựng lại mỗi lần đổi núm (256 byte, rẻ hơn giữ bộ nhớ đệm). */
  private datCong(khoa: string, mau: ChinhMau | null | undefined): void {
    const toi = (mau?.vungToi ?? 0) / 100;
    const sang = (mau?.vungSang ?? 0) / 100;
    if (toi === 0 && sang === 0) return;
    const gl = this.gl;
    /* Điểm neo đọc lại qua `num` — đúng chuỗi `mauSteps` ghi vào argv, đúng số `vf_curves` nhận. */
    const bang = bangDuongCong([
      [0, 0],
      [0.25, Number(num(Math.max(0, Math.min(1, 0.25 + 0.2 * toi))))],
      [0.75, Number(num(Math.max(0, Math.min(1, 0.75 + 0.2 * sang))))],
      [1, 1],
    ]);
    let tex = this.congs.get(khoa);
    if (!tex) {
      tex = this.nhoTex();
      this.congs.set(khoa, tex);
    }
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 256, 1, 0, gl.RED, gl.UNSIGNED_BYTE, bang);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }

  /** Khổ xem thử cho một khung nguồn — giữ đúng tỉ lệ, kẹp cạnh dài ở `CANH_DAI_TOI_DA`. */
  static khoXemThu(w: number, h: number): { w: number; h: number } {
    const he = Math.min(1, CANH_DAI_TOI_DA / Math.max(w, h));
    return { w: Math.max(2, Math.round(w * he)), h: Math.max(2, Math.round(h * he)) };
  }

  /**
   * Vẽ một khung. `false` = chưa vẽ được (chưa có khung, đã huỷ, không thông số) — người gọi để
   * canvas trong suốt và thẻ `<video>` bên dưới lo phần nhìn.
   *
   * NHẬN CẢ `<img>`/`<canvas>` chứ không riêng `<video>`, và đó KHÔNG phải nới tay cho vui: gate đo
   * sai số `check:cut:xemthu:khop` so ảnh canvas với một khung ffmpeg đã áp mắt lọc THẬT, và nó phải
   * đo CHÍNH hàm này. Một đường vẽ thứ hai «dành cho phép đo» là một
   * phép đo không nói gì về đường đang chạy.
   */
  ve(khung: NguonKhung, chieuCaoNguon?: number | null): boolean {
    if (this.daHuy || !this.thongSo) return false;
    const gl = this.gl;
    const kn = khoNguon(khung);
    const vw = kn.w;
    const vh = kn.h;
    if (!vw || !vh) return false;
    if ('readyState' in khung && khung.readyState < 2) return false;
    if ('seeking' in khung && khung.seeking) return false;

    const kho = LopXemThuMau.khoXemThu(vw, vh);
    const canvas = gl.canvas as HTMLCanvasElement;
    if (canvas.width !== kho.w || canvas.height !== kho.h) {
      canvas.width = kho.w;
      canvas.height = kho.h;
    }
    this.w = kho.w;
    this.h = kho.h;

    /* ── Lượt 1: khung <video> → YCbCr ở khổ xem thử ────────────────────────────────────── */
    if (!this.texVideo) {
      this.texVideo = this.nhoTex();
      gl.bindTexture(gl.TEXTURE_2D, this.texVideo);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    }
    gl.bindTexture(gl.TEXTURE_2D, this.texVideo);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, khung);

    const yuv = this.dich('yuv', kho.w, kho.h);
    const p = this.chuongTrinh('yuv', F_YUV);
    gl.useProgram(p);
    this.ganTex(p, 'anh', 0, this.texVideo);
    /* Hộp n × n khi nguồn ≥ 2 lần khổ xem thử (xem `F_YUV`); trần 4 — nguồn tới 5K. */
    gl.uniform1i(gl.getUniformLocation(p, 'soTap'), Math.min(4, Math.max(1, Math.floor(Math.min(vw / kho.w, vh / kho.h)))));
    gl.uniform2f(gl.getUniformLocation(p, 'buoc'), 1 / vw, 1 / vh);
    this.ve1(p, yuv);

    const kn2 = { kho, vh, chieuCaoNguon };
    const lop = (this.thongSo.lop ?? []).filter((l) => l.doMo > 0 && (!this.tangRong(l) || hieuUngVeDuoc(l.hieuUng).length > 0));
    const tangClip: TangXemThu = { mau: this.thongSo.mau, da: this.thongSo.da, lut: this.thongSo.lut };
    /* HIỆU ỨNG MỚI (HM-KT-07): có ⇒ phần «ra màn» của hai nhánh dưới ghi vào đích RGB `huVao`, rồi
       `veHieuUng` vẽ từng hiệu ứng theo bậc, cái cuối ra màn. Không có ⇒ `null` ⇒ đúng đường cũ. */
    const hu = hieuUngVeDuoc(this.thongSo.hieuUng);
    const raCuoi = hu.length > 0 ? 'huVao' : null;
    /* Thời điểm khung — hạt giống của hiệu ứng đổi theo khung (hạt phim, HM-FC-12); ảnh tĩnh = 0. */
    const giay = 'currentTime' in khung && Number.isFinite(khung.currentTime) ? khung.currentTime : 0;

    /* KHÔNG LỚP NÀO ⇒ đúng đường của trước 13/09: tầng clip vẽ thẳng ra màn, không một đích vẽ thêm,
       không một lượt trộn — clip không phủ lớp hiệu chỉnh nào không trả thêm một pixel công nào. */
    if (lop.length === 0) {
      const d = this.veTang('c', tangClip, yuv, raCuoi, kn2);
      if (d) this.veHieuUng(hu, d, kho, giay);
      return true;
    }

    /* ── CÓ LỚP: clip → (tầng lớp → trộn theo độ mạnh) × n → ra màn ──────────────────────────
       Đúng chuỗi \`planAddIns\`: màu của CLIP xong rồi mới tới lớp, lớp nào đứng trước trong mảng thì
       nhuộm trước. MỌI đích ở đây là YCbCr (xem \`F_TRON\`): tầng ghi ra YCbCr, phép trộn trộn YCbCr,
       và chỉ lượt ra màn đổi sang RGB. Tầng clip trống thì hình bên dưới là chính YCbCr của lượt 1 —
       không vẽ một lượt «không làm gì» nào. Hai đích \`tronA\`/\`tronB\` luân phiên để lượt i không đọc
       chính đích nó đang ghi. */
    let duoi: Dich = this.tangRong(tangClip) ? yuv : (this.veTang('c', tangClip, yuv, 'raClip', kn2, true) as Dich);
    /* Miền của \`duoi\`: YCbCr, trừ khi lớp CUỐI trộn ở RGB (khi ấy lượt ra màn đọc thẳng RGB — không vòng lại). */
    let duoiYuv = true;
    lop.forEach((l, i) => {
      const khoa = `l${(this.thongSo?.lop ?? []).indexOf(l)}`;
      const mask = matNaCuaClip(l.matNa);
      /* HIỆU ỨNG CỦA LỚP (HM-FC-12 lát 3): tầng ra RGB → hiệu ứng theo bậc → đích \`raLopHu\`; trộn ở RGB (argv ép
         \`format=gbrp\` cuối nhánh) và \`[gốc][đã xử lý]\` như lớp có da. Có mặt nạ ⇒ đổi lại YCbCr cho phép trộn mặt nạ. */
      const huLop = hieuUngVeDuoc(l.hieuUng);
      /* Không mặt nạ: trộn ở miền mắt lọc cuối. CÓ mặt nạ (R10, 24/09 — đo bằng `check:cut:xemthu:khop` họ `matNaLop`): độ
         mạnh vẫn trộn ở miền mắt cuối của nhánh chỉnh (`rgbMn`) như file ra, rồi `maskedmerge` ở YCbCr (nhánh `hinhMask` của
         `F_TRON`). Lớp có mặt nạ + hiệu ứng giữ đường YCbCr cũ (chưa có ca đo). */
      const rgb = !mask && (huLop.length > 0 || this.mienRgb(l));
      const rgbMn = !!mask && huLop.length === 0 && this.mienRgb(l);
      const cuoiCung = i === lop.length - 1;
      const tren = huLop.length > 0
        ? this.veHieuUngLop(huLop, this.veTang(khoa, l, duoi, 'raLop', kn2, false) as Dich, kho, giay, !!mask)
        : (this.veTang(khoa, l, duoi, 'raLop', kn2, !(rgb || rgbMn)) as Dich);
      const ra = this.dich(i % 2 === 0 ? 'tronA' : 'tronB', kho.w, kho.h);
      const pt = this.chuongTrinh('tron', F_TRON);
      gl.useProgram(pt);
      this.ganTex(pt, 'duoi', 0, duoi.tex);
      this.ganTex(pt, 'tren', 1, tren.tex);
      const doMo = Math.max(0, Math.min(1, l.doMo));
      /* \`[gốc][đã xử lý]\` với op = 1 − độ mạnh: lớp có da HAY có hiệu ứng (cùng \`chuoiLopCoDa\`). */
      const coDa = (l.da?.min ?? 0) > 0 || (l.da?.deu ?? 0) > 0 || (l.da?.trang ?? 0) > 0 || huLop.length > 0;
      gl.uniform1f(gl.getUniformLocation(pt, 'doMo'), doMo);
      gl.uniform1f(gl.getUniformLocation(pt, 'opF'), Math.fround(Number(num(coDa ? 1 - doMo : doMo))));
      gl.uniform1i(gl.getUniformLocation(pt, 'daTruoc'), coDa ? 1 : 0);
      gl.uniform1i(gl.getUniformLocation(pt, 'tronRgb'), rgb || rgbMn ? 1 : 0);
      gl.uniform1i(gl.getUniformLocation(pt, 'raRgb'), rgb && cuoiCung ? 1 : 0);
      duoiYuv = !(rgb && cuoiCung);
      const hinhCode = mask ? ({ chuNhat: 1, boGoc: 2, elip: 3, tuyenTinh: 4, tuDo: 5, nguoi: 0, vat: 0 }[mask.hinh]) : 0;
      gl.uniform1i(gl.getUniformLocation(pt, 'hinhMask'), hinhCode);
      if (hinhCode === 5 && mask) {
        const key = `${digestMatNa(mask)}:${kho.w}:${kho.h}`;
        let tex = this.matNaTex.get(key);
        if (!tex) {
          tex = this.nhoTex();
          const a = rasterMatNaTuDo(mask, kho.w, kho.h);
          const rgba = new Uint8Array(kho.w * kho.h * 4);
          for (let k = 0; k < a.length; k++) {
            const p = k * 4;
            rgba[p] = rgba[p + 1] = rgba[p + 2] = a[k];
            rgba[p + 3] = 255;
          }
          gl.bindTexture(gl.TEXTURE_2D, tex);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, kho.w, kho.h, 0, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
          this.matNaTex.set(key, tex);
          while (this.matNaTex.size > 8) {
            const oldKey = this.matNaTex.keys().next().value!;
            const oldTex = this.matNaTex.get(oldKey)!;
            gl.deleteTexture(oldTex);
            const idx = this.texRac.indexOf(oldTex);
            if (idx >= 0) this.texRac.splice(idx, 1);
            this.matNaTex.delete(oldKey);
          }
        }
        this.ganTex(pt, 'texMask', 2, tex);
      } else {
        this.ganTex(pt, 'texMask', 2, duoi.tex);
      }
      gl.uniform2f(gl.getUniformLocation(pt, 'tamMask'), mask?.x ?? .5, mask?.y ?? .5);
      gl.uniform2f(gl.getUniformLocation(pt, 'coMask'), mask?.rong ?? .5, mask?.cao ?? .5);
      gl.uniform1f(gl.getUniformLocation(pt, 'mepMask'), mask?.feather ?? 0);
      gl.uniform1f(gl.getUniformLocation(pt, 'gocMask'), mask?.boGoc ?? .25);
      gl.uniform1f(gl.getUniformLocation(pt, 'daoMask'), mask?.dao ? 1 : 0);
      this.ve1(pt, ra);
      duoi = ra;
    });

    /* Ra màn: chương trình \`cuoi\` với mọi cờ tắt và đầu vào YCbCr là đúng MỘT phép đổi sang RGB. */
    const pc = this.chuongTrinh('cuoi', F_CUOI);
    gl.useProgram(pc);
    this.ganTex(pc, 'anh', 0, duoi.tex);
    this.ganTex(pc, 'hop', 1, duoi.tex);
    this.ganTex(pc, 'bang', 2, null, true);
    gl.uniform1i(gl.getUniformLocation(pc, 'coNet'), 0);
    gl.uniform1i(gl.getUniformLocation(pc, 'coLut'), 0);
    gl.uniform1i(gl.getUniformLocation(pc, 'vaoYuv'), duoiYuv ? 1 : 0);
    gl.uniform1i(gl.getUniformLocation(pc, 'raYuv'), 0);
    gl.uniform1f(gl.getUniformLocation(pc, 'net'), 0);
    gl.uniform1f(gl.getUniformLocation(pc, 'cuong'), 0);
    gl.uniform1i(gl.getUniformLocation(pc, 'coLutCanh'), 2);
    const dHu = raCuoi ? this.dich(raCuoi, kho.w, kho.h) : null;
    this.ve1(pc, dHu);
    if (dHu) this.veHieuUng(hu, dHu, kho, giay);
    return true;
  }

  /**
   * KHE HIỆU ỨNG MỚI (HM-KT-07): mỗi hiệu ứng MỘT lượt toàn khung, theo bậc, từ đích RGB `vao`; cái cuối
   * ra màn. Hai đích `huA`/`huB` luân phiên để không lượt nào đọc chính đích nó ghi. Uniform chung: `anh`
   * (đơn vị 0), `kho` (px), `bang` (đơn vị 1, R8UI) khi bản khai có bảng tra; còn lại do `dong()` trả.
   */
  private veHieuUng(
    ds: ReturnType<typeof hieuUngVeDuoc>,
    vao: Dich,
    kho: { w: number; h: number },
    giay: number,
    /** Đích của hiệu ứng CUỐI — `null` = ra màn (khe của clip); một đích riêng cho hiệu ứng của lớp. */
    raCuoi: Dich | null = null,
  ): void {
    const gl = this.gl;
    const ctx: NguCanhXemThu = { rong: kho.w, cao: kho.h, so: num, giay };
    let nguon = vao;
    ds.forEach(({ dn, p, shader }, i) => {
      const ra = i === ds.length - 1 ? raCuoi : this.dich(i % 2 === 0 ? 'huA' : 'huB', kho.w, kho.h);
      /* Bảng tra cấp TRƯỚC khi gắn `anh`: `bindTexture` lúc cấp đè lên đơn vị texture ĐANG hoạt động —
         cấp sau `ganTex('anh', 0, …)` là thay khung vào bằng chính bảng tra (đo 24/09: 13,6 dB thay vì > 50). */
      let texBang: WebGLTexture | null = null;
      if (shader.bang) {
        const khoa = `${dn.id}|${shader.khoaBang?.(p) ?? ''}`;
        let tex = this.bangHu.get(khoa);
        if (!tex) {
          const b = shader.bang(p, ctx);
          tex = this.nhoTex();
          gl.bindTexture(gl.TEXTURE_2D, tex);
          gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8UI, b.rong, b.cao, 0, gl.RED_INTEGER, gl.UNSIGNED_BYTE, b.du);
          gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
          this.bangHu.set(khoa, tex);
        }
        texBang = tex;
      }
      const dong = shader.dong(p, ctx);
      /* LƯỢT PHỤ (HM-FC-12): chuỗi đích `huLA`/`huLB` luân phiên, lượt i đọc `truoc` = đầu ra lượt i−1 (lượt
         đầu đọc chính đầu vào). Không đụng `nguon` (lượt chính còn đọc nó) cũng không đụng `huA`/`huB`. */
      let truoc: Dich | null = null;
      (shader.luotPhu?.(p, ctx) ?? []).forEach((l, j) => {
        const dichPhu = this.dich(j % 2 === 0 ? 'huLA' : 'huLB', kho.w, kho.h);
        const pp = this.chuongTrinh(`hu:${dn.id}:${l.ten}`, shader.maPhu?.[l.ten] ?? '');
        gl.useProgram(pp);
        this.ganTex(pp, 'anh', 0, nguon.tex);
        if (texBang) this.ganTex(pp, 'bang', 1, texBang);
        this.ganTex(pp, 'truoc', 2, (truoc ?? nguon).tex);
        gl.uniform2f(gl.getUniformLocation(pp, 'kho'), kho.w, kho.h);
        for (const [ten, v] of Object.entries(dong)) gl.uniform1f(gl.getUniformLocation(pp, ten), v);
        for (const [ten, v] of Object.entries(l.nguyen ?? {})) gl.uniform1i(gl.getUniformLocation(pp, ten), v);
        this.ve1(pp, dichPhu);
        truoc = dichPhu;
      });
      const pr = this.chuongTrinh(`hu:${dn.id}`, shader.ma);
      gl.useProgram(pr);
      this.ganTex(pr, 'anh', 0, nguon.tex);
      if (texBang) this.ganTex(pr, 'bang', 1, texBang);
      if (truoc) this.ganTex(pr, 'truoc', 2, (truoc as Dich).tex);
      gl.uniform2f(gl.getUniformLocation(pr, 'kho'), kho.w, kho.h);
      for (const [ten, v] of Object.entries(dong)) gl.uniform1f(gl.getUniformLocation(pr, ten), v);
      this.ve1(pr, ra);
      if (ra) nguon = ra;
    });
  }

  /**
   * HIỆU ỨNG CỦA MỘT LỚP HIỆU CHỈNH (HM-FC-12 lát 3): từ đích RGB `vao` (tầng màu + LUT của lớp) qua từng hiệu
   * ứng theo bậc — CHÍNH `veHieuUng` của khe clip — vào đích `raLopHu` (RGB, như `format=gbrp` cuối nhánh
   * argv). `raYuv` (lớp có mặt nạ): thêm một lượt đổi sang YCbCr, miền của phép trộn mặt nạ trong `F_TRON`.
   */
  private veHieuUngLop(ds: ReturnType<typeof hieuUngVeDuoc>, vao: Dich, kho: { w: number; h: number }, giay: number, raYuv: boolean): Dich {
    const gl = this.gl;
    const ra = this.dich('raLopHu', kho.w, kho.h);
    this.veHieuUng(ds, vao, kho, giay, ra);
    if (!raYuv) return ra;
    const raYuvDich = this.dich('raLopHuYuv', kho.w, kho.h);
    const pc = this.chuongTrinh('cuoi', F_CUOI);
    gl.useProgram(pc);
    this.ganTex(pc, 'anh', 0, ra.tex);
    this.ganTex(pc, 'hop', 1, ra.tex);
    this.ganTex(pc, 'bang', 2, null, true);
    gl.uniform1i(gl.getUniformLocation(pc, 'coNet'), 0);
    gl.uniform1i(gl.getUniformLocation(pc, 'coLut'), 0);
    gl.uniform1i(gl.getUniformLocation(pc, 'vaoYuv'), 0);
    gl.uniform1i(gl.getUniformLocation(pc, 'raYuv'), 1);
    gl.uniform1f(gl.getUniformLocation(pc, 'net'), 0);
    gl.uniform1f(gl.getUniformLocation(pc, 'cuong'), 0);
    gl.uniform1i(gl.getUniformLocation(pc, 'coLutCanh'), 2);
    this.ve1(pc, raYuvDich);
    return raYuvDich;
  }

  /**
   * Nhánh lớp này KẾT bằng mắt lọc RGB không? Thứ tự mắt trong nhánh là DA → \`mauSteps\` → LUT, và
   * \`mauSteps\` là eq → curves → colortemperature → colorchannelmixer → vibrance → unsharp: \`lut3d\`, bốn mắt
   * giữa là RGB, còn \`eq\`, \`unsharp\` và cụm da là YCbCr. \`blend\` của ffmpeg trộn ở miền của mắt cuối ấy
   * (đo bằng \`-v debug\` trên sidecar: \`auto_scale\` đổi nhánh gốc sang \`gbrp\` khi nhánh lớp kết bằng
   * \`colortemperature\` hay \`lut3d\`).
   */
  private mienRgb(t: TangXemThu): boolean {
    if (t.lut && t.lut.cuong > 0 && this.luts.has(t.lut.id)) return true;
    const m = t.mau;
    const so = (v: number | undefined) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
    if (so(m?.net) > 0) return false;
    return so(m?.vungToi) !== 0 || so(m?.vungSang) !== 0 || so(m?.nhietMau) !== 0 || so(m?.sacAm) !== 0 || so(m?.ruc) !== 0;
  }

  /**
   * Tầng này có vẽ gì không — không núm da, không núm màu (kể cả Nét), không LUT CÓ BẢNG. Một LUT
   * còn đang nạp bảng thì tầng tạm coi là trống: vẽ nó ra là một lượt «chép nguyên» vô ích.
   */
  private tangRong(t: TangXemThu): boolean {
    const da = t.da;
    if ((da?.min ?? 0) > 0 || (da?.deu ?? 0) > 0 || (da?.trang ?? 0) > 0) return false;
    const m = t.mau;
    if (m && KHOA_CHINH_MAU.some((k) => typeof m[k] === 'number' && m[k] !== 0)) return false;
    return !(t.lut && t.lut.cuong > 0 && this.luts.has(t.lut.id));
  }

  /**
   * MỘT TẦNG: DA → CHÍN NÚM MÀU → NÉT + LUT, từ một đích YCbCr `vao`. Ghi ra `raTen` (và trả đích ấy),
   * hoặc thẳng ra màn khi `raTen` là `null` (khi ấy trả `null`). `raYuv` = đích ra là YCbCr (còn phép
   * trộn lớp phía sau); `false` = RGB cho màn — đường của trước 13/09.
   *
   * Thân hàm là NGUYÊN VĂN đường của trước 13/09 — chỉ đổi «tầng nào» từ `this.thongSo` sang tham số,
   * và đổi đầu vào từ đích `yuv` sang `vao`. Mọi đích trung gian dùng chung tên giữa các tầng: các
   * tầng chạy tuần tự, và đầu vào (`yuv` · `tronA`/`tronB`) lẫn đầu ra (`raClip` · `raLop`) của một tầng
   * không bao giờ trùng tên trung gian nào.
   */
  private veTang(
    khoa: string,
    tang: TangXemThu,
    vao: Dich,
    raTen: string | null,
    { kho, vh, chieuCaoNguon }: { kho: { w: number; h: number }; vh: number; chieuCaoNguon?: number | null },
    raYuvTang = false,
  ): Dich | null {
    const gl = this.gl;
    let p: WebGLProgram;
    let nguon = vao;

    /* ── Lượt 2…: NHÓM DA — mịn (GPUPixel) → đều màu → trắng ──────────────────────────── */
    const da = tang.da;
    const min = da?.min ?? 0;
    const deu = da?.deu ?? 0;
    const trang = da?.trang ?? 0;
    if (min > 0 || deu > 0 || trang > 0) {
      /* `k` chép nguyên `chuoiMinDa`: bán kính hộp và mọi σ định cỡ theo chiều cao THẬT của khung
         nguồn, không theo khổ xem thử — nếu không, cùng núm «mịn 50» cho hai kết quả ở hai khổ.
         Rồi mới quy về hệ toạ độ xem thử bằng `tyLe`. */
      const k = Math.max(0.35, Math.min(2, (chieuCaoNguon && Number.isFinite(chieuCaoNguon) ? chieuCaoNguon : vh || 1920) / 1920));
      const tyLe = kho.h / (vh || kho.h);
      /* Mờ mũ hai phía ở khổ đầy đủ (xem `F_MU_NGANG`): σ ĐÚNG chuỗi argv (`num`), quy về khổ xem thử. */
      const mu = (vao: Dich, raTen: string, sigmaArgv: number, kenh: readonly [number, number, number]): Dich => {
        const { nu, n } = heSoGblur(Number(num(sigmaArgv)) * tyLe);
        const tong = this.dich(`${raTen}Tong`, kho.w, kho.h, true);
        const ra = this.dich(raTen, kho.w, kho.h);
        const pn = this.chuongTrinh('muNgang', F_MU_NGANG);
        gl.useProgram(pn);
        this.ganTex(pn, 'anh', 0, vao.tex);
        gl.uniform1i(gl.getUniformLocation(pn, 'n'), n);
        gl.uniform1f(gl.getUniformLocation(pn, 'nu'), nu);
        gl.uniform3f(gl.getUniformLocation(pn, 'kenh'), kenh[0], kenh[1], kenh[2]);
        this.ve1(pn, tong);
        const pd = this.chuongTrinh('muDoc', F_MU_DOC);
        gl.useProgram(pd);
        this.ganTex(pd, 'tong', 0, tong.tex);
        gl.uniform1i(gl.getUniformLocation(pd, 'n'), n);
        gl.uniform1f(gl.getUniformLocation(pd, 'nu'), nu);
        gl.uniform3f(gl.getUniformLocation(pd, 'kenh'), kenh[0], kenh[1], kenh[2]);
        this.ve1(pd, ra);
        return ra;
      };

      /* Mặt nạ: sáu dốc ở khổ đầy đủ, rồi `gblur=sigma=8k` (mờ mũ). */
      const mnTho = this.dich('mnTho', kho.w, kho.h);
      p = this.chuongTrinh('matna', F_MATNA);
      gl.useProgram(p);
      this.ganTex(p, 'anh', 0, vao.tex);
      const dat = (ten: string, cap: readonly [number, number]) =>
        gl.uniform2f(gl.getUniformLocation(p, ten), Number(num(cap[0])), Number(num(255 / (cap[1] - cap[0]))));
      dat('dY1', NGUONG_DA.yLen);
      dat('dY2', NGUONG_DA.yXuong);
      dat('dU1', NGUONG_DA.cbLen);
      dat('dU2', NGUONG_DA.cbXuong);
      dat('dV1', NGUONG_DA.crLen);
      dat('dV2', NGUONG_DA.crXuong);
      this.ve1(p, mnTho);
      const mn = mu(mnTho, 'mn', 8 * k, [1, 0, 0]);

      /* `F_MIN` một lượt cho mỗi bước của `chuoiMinDa`: MỊN trên khung vào, rồi ĐỀU MÀU trên hình ĐÃ mịn
         (bản trước mờ chroma GỐC để bớt hai lượt vẽ — đúng gần đúng, nay đúng thứ tự). */
      const buocMin = (goc: Dich, tb: Dich | null, mauDeu: Dich | null, raTen: string, ct: Dich | null = null): Dich => {
        const ra = this.dich(raTen, kho.w, kho.h);
        const pm = this.chuongTrinh('min', F_MIN);
        gl.useProgram(pm);
        this.ganTex(pm, 'goc', 0, goc.tex);
        this.ganTex(pm, 'tb', 1, (tb ?? goc).tex);
        this.ganTex(pm, 'mn', 2, mn.tex);
        this.ganTex(pm, 'mauDeu', 3, (mauDeu ?? goc).tex);
        this.ganTex(pm, 'ctTex', 4, (ct ?? goc).tex);
        gl.uniform1f(gl.getUniformLocation(pm, 'beta255'), 255 * (min / 100));
        gl.uniform1f(gl.getUniformLocation(pm, 'doNhay'), DO_NHAY_MIN_DA);
        gl.uniform1f(gl.getUniformLocation(pm, 'gCauTruc'), ct ? doLoiCauTruc(min / 100) : 0);
        gl.uniform1i(gl.getUniformLocation(pm, 'coMin'), tb ? 1 : 0);
        gl.uniform1i(gl.getUniformLocation(pm, 'coDeu'), mauDeu ? 1 : 0);
        this.ve1(pm, ra);
        return ra;
      };

      let nguonDa: Dich = vao;
      if (min > 0) {
        /* Hộp trung bình ở KHỔ ĐẦY ĐỦ, bán kính = R của ffmpeg (đã làm tròn ở khổ nguồn) nhân
           tỉ lệ khổ — cùng con số `avgblur` nhận, không tự làm tròn lần hai. */
        const R = Math.max(1, Math.round(BAN_KINH_MIN_DA * k)) * tyLe;
        /* Một phép hộp cho mọi người dùng: trung bình của khung (`tb`, bán kính R) và hai hộp của cửa cấu trúc (Q3). */
        const hop = (nguonHop: Dich, raTen: string, R: number): Dich => {
          const ra = this.dich(raTen, kho.w, kho.h);
          if (Number.isInteger(R) && R <= TAP_TOI_DA) {
            /* Khổ xem thử = khổ nguồn ⇒ R nguyên ⇒ hộp số nguyên, trùng từng bit `avgblur`. */
            const tongNgang = this.dich(`${raTen}TongHop`, kho.w, kho.h, true);
            const pn = this.chuongTrinh('hopNgang', F_HOP_NGANG);
            gl.useProgram(pn);
            this.ganTex(pn, 'anh', 0, nguonHop.tex);
            gl.uniform1i(gl.getUniformLocation(pn, 'n'), R);
            this.ve1(pn, tongNgang);
            const pd = this.chuongTrinh('hopDoc', F_HOP_DOC);
            gl.useProgram(pd);
            this.ganTex(pd, 'tong', 0, tongNgang.tex);
            gl.uniform1i(gl.getUniformLocation(pd, 'n'), R);
            this.ve1(pd, ra);
          } else {
            const hopPro = this.chuongTrinh('hopTb', F_HOP_TB);
            const tam = this.dich(`${raTen}TamHop`, kho.w, kho.h);
            gl.useProgram(hopPro);
            this.ganTex(hopPro, 'anh', 0, nguonHop.tex);
            gl.uniform1f(gl.getUniformLocation(hopPro, 'r'), R);
            gl.uniform2f(gl.getUniformLocation(hopPro, 'buoc'), 1 / kho.w, 0);
            this.ve1(hopPro, tam);
            gl.useProgram(hopPro);
            this.ganTex(hopPro, 'anh', 0, tam.tex);
            gl.uniform1f(gl.getUniformLocation(hopPro, 'r'), R);
            gl.uniform2f(gl.getUniformLocation(hopPro, 'buoc'), 0, 1 / kho.h);
            this.ve1(hopPro, ra);
          }
          return ra;
        };
        const tb = hop(vao, 'tb', R);
        /* CỬA CẤU TRÚC (Q3) — chỉ trên mức 50, như `chuoiMinDa`: hộp nhỏ r (cùng làm tròn ở khổ nguồn), |Y nhỏ − Y tb|,
           rồi hộp R của hiệu ấy. */
        let ct: Dich | null = null;
        if (doLoiCauTruc(min / 100) > 0) {
          const nho = hop(vao, 'nho', Math.max(1, Math.round(BAN_KINH_CAU_TRUC * k)) * tyLe);
          const lech = this.dich('lech', kho.w, kho.h);
          const pl = this.chuongTrinh('lech', F_LECH);
          gl.useProgram(pl);
          this.ganTex(pl, 'goc', 0, nho.tex);
          this.ganTex(pl, 'tb', 1, tb.tex);
          this.ve1(pl, lech);
          ct = hop(lech, 'ct', R);
        }
        nguonDa = buocMin(vao, tb, null, 'da', ct);
      }
      if (deu > 0) {
        /* `gblur=sigma=9k·đều:planes=6` — chỉ U, V; luma không bị đụng một bit. */
        const mauDeu = mu(nguonDa, 'mauDeu', 9 * k * (deu / 100), [0, 1, 1]);
        nguonDa = buocMin(nguonDa, null, mauDeu, nguonDa === vao ? 'da' : 'daDeu');
      }

      if (trang > 0) {
        if (!this.texTrang) {
          const t = this.nhoTex();
          gl.bindTexture(gl.TEXTURE_3D, t);
          gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA8, TRANG_DA_CO, TRANG_DA_CO, TRANG_DA_CO, 0, gl.RGBA, gl.UNSIGNED_BYTE, duLieuTrangDaRgba());
          gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
          gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
          gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE);
          this.texTrang = t;
        }
        const raTrang = this.dich('trang', kho.w, kho.h);
        p = this.chuongTrinh('trang', F_TRANG);
        gl.useProgram(p);
        this.ganTex(p, 'anh', 0, nguonDa.tex);
        this.ganTex(p, 'mn', 1, mn.tex);
        this.ganTex(p, 'bangTrang', 2, this.texTrang, true);
        gl.uniform1f(gl.getUniformLocation(p, 'heSo'), TRAN_TRANG_DA * (trang / 100));
        gl.uniform1i(gl.getUniformLocation(p, 'coTrangCanh'), TRANG_DA_CO);
        this.ve1(p, raTrang);
        nguonDa = raTrang;
      }
      nguon = nguonDa;
    }

    /* ── CHÍN NÚM CHỈNH MÀU ─────────────────────────────────────────────────────────────── */
    const mau = tang.mau;
    const g = (v: number | undefined) => (typeof v === 'number' && Number.isFinite(v) ? v / 100 : 0);
    const net = Math.max(0, Math.min(1, g(mau?.net)));
    const coEq = g(mau?.phoiSang) !== 0 || g(mau?.tuongPhan) !== 0 || g(mau?.baoHoa) !== 0;
    const coCong = g(mau?.vungToi) !== 0 || g(mau?.vungSang) !== 0;
    const coNhiet = g(mau?.nhietMau) !== 0;
    const coMix = g(mau?.sacAm) !== 0;
    const coRuc = g(mau?.ruc) !== 0;
    const coMau = coEq || coCong || coNhiet || coMix || coRuc;
    /* Còn Nét phía sau, HOẶC tầng còn một phép trộn lớp phía sau (13/09) ⇒ chín núm ghi ra YCbCr. */
    let raYuv = net > 0 || raYuvTang;

    if (coMau) {
      const raMau = this.dich('mau', kho.w, kho.h);
      p = this.chuongTrinh('mau', F_MAU);
      gl.useProgram(p);
      this.ganTex(p, 'anh', 0, nguon.tex);
      this.ganTex(p, 'cong', 1, this.congs.get(khoa) ?? null);
      const u = (ten: string) => gl.getUniformLocation(p, ten);
      gl.uniform1i(u('coCong'), coCong ? 1 : 0);
      gl.uniform1i(u('coNhiet'), coNhiet ? 1 : 0);
      gl.uniform1i(u('coMix'), coMix ? 1 : 0);
      gl.uniform1i(u('coRuc'), coRuc ? 1 : 0);
      gl.uniform1i(u('raYuv'), raYuv ? 1 : 0);
      const eq = heSoEqNguyen(mau);
      gl.uniform1i(u('coEqY'), coEq && eq.y ? 1 : 0);
      gl.uniform1i(u('coEqC'), coEq && eq.c ? 1 : 0);
      gl.uniform2i(u('eqY'), eq.y?.[0] ?? 0, eq.y?.[1] ?? 0);
      gl.uniform2i(u('eqC'), eq.c?.[0] ?? 0, eq.c?.[1] ?? 0);
      const kel = kelvinRaRgb(Math.max(1000, Math.min(40000, 6500 - 3500 * g(mau?.nhietMau))));
      gl.uniform3f(u('nhiet'), kel[0], kel[1], kel[2]);
      const sa = g(mau?.sacAm);
      gl.uniform3f(
        u('hsMix'),
        Math.max(-2, Math.min(2, 1 + 0.12 * sa)),
        Math.max(-2, Math.min(2, 1 - 0.12 * sa)),
        Math.max(-2, Math.min(2, 1 + 0.12 * sa)),
      );
      gl.uniform1f(u('ruc'), Math.max(-2, Math.min(2, 0.8 * g(mau?.ruc))));
      this.ve1(p, raMau);
      nguon = raMau;
    } else {
      /* Không núm màu nào ⇒ nguồn vẫn đang là YCbCr (từ lượt 1 hay từ nhánh mịn da). */
      raYuv = true;
    }

    /* ── NÉT: hộp 5×5 tách hai chiều trên luma ──────────────────────────────────────────── */
    let hop: Dich | null = null;
    if (net > 0) {
      const tamH = this.dich('hopTam', kho.w, kho.h);
      hop = this.dich('hop', kho.w, kho.h);
      p = this.chuongTrinh('hop', F_HOP);
      gl.useProgram(p);
      this.ganTex(p, 'anh', 0, nguon.tex);
      gl.uniform2f(gl.getUniformLocation(p, 'buoc'), 1 / kho.w, 0);
      this.ve1(p, tamH);
      gl.useProgram(p);
      this.ganTex(p, 'anh', 0, tamH.tex);
      gl.uniform2f(gl.getUniformLocation(p, 'buoc'), 0, 1 / kho.h);
      this.ve1(p, hop);
    }

    /* ── LƯỢT CUỐI: nét + LUT → ra màn ──────────────────────────────────────────────────── */
    const lutTex = tang.lut ? this.luts.get(tang.lut.id) : undefined;
    const coLut = !!(lutTex && lutTex.canh > 1);
    p = this.chuongTrinh('cuoi', F_CUOI);
    gl.useProgram(p);
    this.ganTex(p, 'anh', 0, nguon.tex);
    this.ganTex(p, 'hop', 1, (hop ?? nguon).tex);
    this.ganTex(p, 'bang', 2, lutTex?.tex ?? null, true);
    gl.uniform1i(gl.getUniformLocation(p, 'coNet'), net > 0 ? 1 : 0);
    gl.uniform1i(gl.getUniformLocation(p, 'coLut'), coLut ? 1 : 0);
    gl.uniform1i(gl.getUniformLocation(p, 'vaoYuv'), raYuv ? 1 : 0);
    gl.uniform1i(gl.getUniformLocation(p, 'raYuv'), raYuvTang ? 1 : 0);
    gl.uniform1f(gl.getUniformLocation(p, 'net'), Math.max(0, Math.min(5, net)));
    gl.uniform1f(gl.getUniformLocation(p, 'cuong'), coLut ? Math.max(0, Math.min(1, tang.lut?.cuong ?? 1)) : 0);
    gl.uniform1i(gl.getUniformLocation(p, 'coLutCanh'), Math.max(2, lutTex?.canh ?? 0));
    const raDich = raTen ? this.dich(raTen, kho.w, kho.h) : null;
    this.ve1(p, raDich);
    return raDich;
  }

  /** Đã huỷ chưa — người gọi hỏi trước khi vẽ lại sau một lượt fuzz của `check:muot`. */
  get dangSong(): boolean {
    // 17/09: lớp dùng chung sống qua unmount ⇒ context có thể mất lúc KHÔNG ai nghe; hỏi thẳng GL.
    return !this.daHuy && !this.gl.isContextLost();
  }

  /** Trả mọi tài nguyên. Chỉ ép mất context khi canvas đã tháo khỏi DOM:
   * canvas còn sống (đổi nguồn / StrictMode) phải có thể mở renderer mới ngay. */
  huy(giaiPhongContext = true): void {
    if (this.daHuy) return;
    this.daHuy = true;
    const gl = this.gl;
    for (const d of this.dichs.values()) {
      gl.deleteTexture(d.tex);
      gl.deleteFramebuffer(d.fbo);
    }
    this.dichs.clear();
    for (const t of this.texRac) gl.deleteTexture(t);
    this.texRac.length = 0;
    for (const p of this.ct.values()) gl.deleteProgram(p);
    this.ct.clear();
    if (this.dem) gl.deleteBuffer(this.dem);
    if (this.vao) gl.deleteVertexArray(this.vao);
    this.dem = null;
    this.vao = null;
    this.texVideo = null;
    this.congs.clear();
    this.luts.clear();
    this.bangHu.clear();
    this.texTrang = null;
    if (giaiPhongContext) gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}
