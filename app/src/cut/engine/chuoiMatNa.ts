/**
 * MẶT NẠ CỦA CLIP thành chuỗi lọc — MỘT phép ghép cho cả năm hình (FC-4 + HM-FC-24).
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * «TẤM CHE» — thứ duy nhất khác nhau giữa các hình
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * Mọi hình đều quy về một tấm XÁM cùng khổ khung: 255 = phủ đen kín, 0 = giữ nguyên hình. Khung xem
 * làm đúng phép ấy (canvas nằm TRÊN `<video>` nên nó chỉ biết «phủ đen»), và file ra cũng vậy:
 *   · bốn hình học (elip · chữ nhật · bo góc · chia đôi): `geq` của `bieuThucMatNa` (đảo nhánh ⇒ che)
 *     trên MỘT khung, mép mềm `gblur` σ = feather·H — đúng biểu thức và σ của bản trước;
 *   · hình tự do: PNG do `stagePlanMatNaTuDo` vẽ bằng `rasterCheTuDo` (core/matNaTuDo.ts) — CHÍNH hàm
 *     khung xem tô.
 * Phần ghép (`chuoiPhuChe`) dùng chung: một hệ, hai nguồn tấm che.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * CHUỖI GHÉP — mỗi mắt một lý do đã đo (sidecar ffmpeg 8.1.2, 24/09)
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 *   [vào] split=2 → [mn_v] đường chính (không đổi định dạng) · [mn_ref]
 *   [mn_ref] trim=end_frame=1, drawbox đen, split=2      MỘT khung đen cùng khổ, cùng định dạng nguồn
 *                                                        (khổ suy từ video, không từ `probe` — kể cả khi
 *                                                        probe vắng hay nói dối).
 *   <tấm che> → [mn_che] (xám)                           xem hai nguồn ở trên
 *   [khung đen][che] alphamerge                          tấm đen mang alpha = che (một khung)
 *   [mn_v][tấm] overlay=0:0                              khung tĩnh ⇒ `overlay` lặp khung cuối cho mọi khung
 *                                                        video (eof_action=repeat); nhịp, số khung, PTS theo
 *                                                        video — kể cả VFR, kể cả `-copyts` — và DỪNG khi
 *                                                        video hết.
 *
 * WHY NOT `maskedmerge` (the earlier chain; measured with production argv):
 *   · CHROMA: the `maskedmerge` mask must have the video's format (yuv420p), and the old chain built
 *     it with Cb = Cr = 128 ⇒ `maskedmerge` blended chroma 50 % with black even in the KEPT area: red
 *     254·0·0 came out 165·37·37 while the preview stayed pure red. `overlay` with alpha averages alpha
 *     for the chroma planes itself — within 0.72 of an 8-bit level of `a·source + (1 − a)·black` on Y/U/V.
 *   · COST: `drawbox t=fill` on EVERY frame to get the black base: 1080p 1.37 → 8.29 ms/frame, 4K 4.44 →
 *     44.28 (filtergraph only). Here it runs ONCE.
 *   · NO END: `loop=-1` + `maskedmerge` runs forever without `-t` (the app path always has `-t`, but a
 *     hand-copied argv for measuring hangs).
 *
 * CANH THƯƠNG LƯỢNG ĐỊNH DẠNG: `split` ép mọi nhánh về CÙNG một định dạng (bẫy đã gặp ở
 * `engine/chuoiHoaTron.ts`). Ở đây nhánh xám tách khỏi `split` bởi `drawbox` (nhận định dạng riêng) —
 * đo 24/09: bỏ hay thêm `scale=iw:ih` trước `format=gray` thì đường chính vẫn yuv420p, sắc độ trùng nguồn.
 * Gate `check:cut:matna` đo sắc độ bên trong ở cả năm hình (nguồn đỏ) — đổi chuỗi mà đường chính thành
 * xám thì các phép ấy đỏ.
 */
import { bieuThucMatNa, sigmaFeather } from '../core/matNa';
import type { MatNa } from '../core/matNa';

/** Cùng phép `num` của ffmpegArgs.ts (4 chữ số, bỏ số 0 thừa) — σ ghi y như bản 11/09. */
const so = (v: number): string => (Number.isFinite(v) ? String(Number(v.toFixed(4))) : '0');

/**
 * Ghép một tấm che lên hình. `dungChe(khungDen)` dựng các mắt ra `[mn_che]` (xám, cùng khổ); nó nhận
 * nhãn một khung đen cùng khổ để suy khổ (không phải để đọc pixel).
 */
export function chuoiPhuChe(vao: string, ra: string, dungChe: (khungDen: string) => string[]): string[] {
  return [
    `[${vao}]split=2[mn_v][mn_ref]`,
    `[mn_ref]trim=end_frame=1,drawbox=x=0:y=0:w=iw:h=ih:color=black@1:t=fill,split=2[mn_d1][mn_d2]`,
    ...dungChe('mn_d1'),
    `[mn_d2][mn_che]alphamerge[mn_phu]`,
    `[mn_v][mn_phu]overlay=0:0[${ra}]`,
  ];
}

/**
 * BỐN HÌNH HỌC: tấm che = `geq` của biểu thức ĐẢO (che = không giữ), mép mềm `gblur` σ theo chiều cao
 * NGUỒN. `gblur=sigma` không nhận biểu thức nên feather quy ra pixel ở đây; `frameHeight` là con số
 * `chuoiMinDa` đã dùng (probe vắng ⇒ 1920) — một quy ước, không phải hai.
 */
export function chuoiMatNaHinh(m: MatNa, vao: string, ra: string, frameHeight: number): string[] {
  const che = bieuThucMatNa({ ...m, dao: !m.dao });
  const sigma = sigmaFeather(m, frameHeight);
  const mo = sigma > 0 ? `,gblur=sigma=${so(sigma)}` : '';
  return chuoiPhuChe(vao, ra, (den) => [`[${den}]format=gray,geq=lum='${che}'${mo}[mn_che]`]);
}

/**
 * HÌNH TỰ DO: tấm che là PNG `-i` số `chiSoAnh` (sau ảnh · caption · B-roll — `planAddIns` cấp).
 * PNG RGBA của canvas ⇒ `format=gray` giữ nguyên 0…255 (đo: 0·85·170·255 vào, ra y vậy); `scale=rw:rh`
 * theo khung đen kéo tấm về khung THẬT khi PNG vẽ theo `probe` lệch (nguồn xoay), cùng khổ thì không đổi.
 */
export function chuoiMatNaTuDo(chiSoAnh: number, vao: string, ra: string): string[] {
  return chuoiPhuChe(vao, ra, (den) => [`[${chiSoAnh}:v]format=gray[mn_p]`, `[mn_p][${den}]scale=rw:rh[mn_che]`]);
}

/**
 * HÌNH NGƯỜI (HM-AI-27): tấm che là CHUỖI PNG theo thời gian, `-i` số `chiSoAnh` (cùng chỗ PNG tự do —
 * `planAddIns` cấp, mỗi clip chỉ một hình). Engine ghi 255 = NGƯỜI, nên «giữ người» là `negate` (che =
 * 255 − người), «đảo» là che = người.
 *
 * GIỜ: đầu vào ảnh mang `-framerate fps -start_number k0` (xem `core/matNaNguoi.ts` › `dauVaoXuat`);
 * `settb=AVTB` trước `setpts` để dời `lech` giây không bị làm tròn về lưới 1/fps; mẫu đầu ghim ở 0 để khung
 * đầu của clip luôn có tấm che. `overlay` (framesync mặc định) giữ mẫu gần nhất ≤ khung video — nhịp,
 * số khung, PTS theo VIDEO, và hết chuỗi thì giữ mẫu cuối (clip tỉa rộng ra ngoài đoạn đã tính).
 *
 * MÉP MỀM ở KHỔ CHUỖI (`gblur` σ = feather·cao PNG) TRƯỚC khi phóng — khung xem làm ĐÚNG phép ấy trên cùng
 * tấm PNG (`components/veCheNguoi.ts`). Làm mềm sau khi phóng lên 4K là trả giá gblur 4K mỗi khung.
 *
 * NỀN ĐEN: dựng từ chính tấm che (`lut=c0=0`, xám 0) rồi `alphamerge` — một khung đen MỖI mẫu (10/s ở
 * khổ PNG), không phải `drawbox` trên mỗi khung video khổ gốc. Đo 24/09 (sidecar 8.1.2, nguồn yuv420p đỏ):
 * vùng che ra RGB 0·0·0, vùng giữ ra 0·0·254 như nguồn — sắc độ không phai (gate `check:cut:matnanguoi`).
 */
export function chuoiMatNaNguoi(
  chiSoAnh: number,
  vao: string,
  ra: string,
  m: Pick<MatNa, 'feather' | 'dao'>,
  lech: number,
  caoChuoi: number,
): string[] {
  const sigma = m.feather * Math.max(1, caoChuoi);
  const mo = sigma >= 0.5 ? `,gblur=sigma=${so(sigma)}` : '';
  const dao = m.dao ? '' : ',negate';
  // `lech` âm (clip bắt đầu TRƯỚC đoạn đã tính) viết thành phép cộng — không để `T--0.05` cho bộ đọc biểu thức.
  const doi = lech < 0 ? `T+${so(-lech)}` : `T-${so(lech)}`;
  return [
    `[${vao}]split=2[mn_v][mn_ref]`,
    `[mn_ref]trim=end_frame=1[mn_r]`,
    `[${chiSoAnh}:v]format=gray,settb=AVTB,setpts='if(eq(N,0),0,${doi})/TB'${dao}${mo}[mn_m]`,
    `[mn_m][mn_r]scale=rw:rh[mn_che]`,
    `[mn_che]split=2[mn_c1][mn_c2]`,
    `[mn_c1]lut=c0=0[mn_den]`,
    `[mn_den][mn_c2]alphamerge[mn_phu]`,
    `[mn_v][mn_phu]overlay=0:0[${ra}]`,
  ];
}
