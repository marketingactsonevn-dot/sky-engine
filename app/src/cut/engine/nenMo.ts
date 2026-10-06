/**
 * NỀN MỜ — MỘT filtergraph cho ba khách (cụm C12): clip ảnh (HM-AI-05), nhóm gộp nối nguồn
 * khác tỉ lệ (HM-FC-14 · HM-AI-29), và về sau ô mẫu dựng (HM-AI-25). Ba khách gọi ĐÚNG hàm
 * `chuoiNenMo`; không ai tự chép lại một bản `split → gblur → overlay` thứ hai.
 *
 * VÌ SAO NẰM Ở FILE RIÊNG CẠNH `ffmpegArgs.ts`: đây vẫn là tầng DỰNG ARGV (thuần, không DOM, không
 * `invoke`) — `ffmpegArgs.ts` import hai chuỗi ở đây vào khối chuẩn hoá nhóm gộp, còn clip ảnh gọi
 * `buildAnhClipArgs` ngay dưới. Tách file để ba khách thấy MỘT chỗ duy nhất của phép nền mờ, không chìm
 * trong file 3 500 dòng kia.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * HỌC Ở ĐÂU — Ý, KHÔNG PHẢI MÃ
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Pixelle-Video (Apache-2.0) `templates/1080x1920/image_blur_card.html:26-38`: nền là CHÍNH ẢNH ấy,
 * CSS `blur(24px) brightness(0.9) scale(1.1)` trên khuôn 1080 ngang, vẽ qua trình duyệt — không có
 * filtergraph nào để chép. OpenCut (MIT) `renderer/compositor/frame-descriptor.ts:152-158`: phủ kín
 * = `max(W/w, H/h)`, không làm tối. Ở đây viết lại bằng mắt lọc ffmpeg theo lối của kho.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * BA CON SỐ — ĐO 24/09 BẰNG SIDECAR THẬT (ảnh 45 MP của bộ thử, khung 1920×1080 và 1080×1920)
 * ══════════════════════════════════════════════════════════════════════════════════════════
 *  1. LÀM MỜ Ở TẤM NHỎ, KHÔNG Ở KHỔ THẬT. Tấm nền hạ về cạnh ngắn 135 px (`flags=area`), `gblur`
 *     ở đó, rồi phóng lại `bicubic`. So với `gblur` ở khổ thật (σ quy đổi tương đương): vùng nền
 *     PSNR 44,1 dB · SSIM 0,995, còn một lượt dựng clip 4 s 1920×1080 từ 1,58 s xuống 0,97 s. Chi
 *     phí nhánh nền vì thế KHÔNG đổi theo khổ ra — 4K cũng làm mờ trên đúng 135×240 điểm.
 *  2. σ = 5 TRÊN TẤM NHỎ ≈ 40 px Ở CẠNH NGẮN 1080 — không phải 24 px của Pixelle. Pixelle đặt nền
 *     dưới một thẻ ảnh cùng tỉ lệ; ở đây nền là ảnh DỌC phóng phủ một khung NGANG (×1,5 tới ×3), nên
 *     24 px để lại nguyên đôi môi và ngón tay đọc được trong dải nền (nhìn trên khung thật của bộ
 *     thử). 40 px tan chúng thành mảng màu. Đây là lựa chọn gu, ghi rõ là gu — đổi một hằng ở đây.
 *  3. TỐI 0,9 BẰNG PHÉP NHÂN, không bằng `eq=brightness`. CSS `brightness(0.9)` nhân R'G'B' với 0,9;
 *     YCbCr tuyến tính theo R'G'B', nên cùng phép ấy là `Y = 16 + 0,9·(Y−16)`, `C = 128 + 0,9·(C−128)`
 *     (`lutyuv` trên yuv444p 8-bit). `eq=brightness` là phép CỘNG — tối đều cả vùng đen lẫn vùng
 *     trắng, tức mất tương phản của nền thay vì tối nó đi.
 *  4. CÁI GIÁ Ở BỘ NÉN, KHÔNG Ở MẮT LỌC. Argv thật của nhóm gộp (libx264, `-threads 2`), mảnh 5 s
 *     từ master 2160×3840 vào nhóm ngang: 1920×1080 viền đen 2,4–2,9 s → nền mờ 4,6–6,2 s; 3840×2160
 *     7,7–9,2 s → 17–21 s (máy tải 11–19). Ba cách dựng nhánh nền (tách trước/sau phép co, bicubic
 *     hay bilinear) ra cùng một con số trong nhiễu — thứ tốn là x264 phải nén PHẦN TRỐNG nay là hình
 *     (dải đen gần như không tốn bit), tức mảnh ấy tốn như một khung đầy. Hộp RENDER nói ra «lâu
 *     gấp khoảng hai lần»; mảnh cùng tỉ lệ khung và mọi clip rời không trả giá này.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * ẢNH CHÍNH TRÙNG TỪNG ĐIỂM VỚI ĐƯỜNG VIỀN ĐEN
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Nhánh ảnh chính dùng ĐÚNG phép `scale` của viền đen (`chuoiVienDen`), và `overlay` (khổ ghép theo
 * encoder — `KhoGhep`) chép nguyên điểm ảnh chính lên nền. Nên bật nền mờ chỉ đổi PHẦN TRỐNG — mảnh đã cùng tỉ lệ khung
 * ra y hệt đường cũ (gate `check:cut:nenmo` so khung giải mã của hai đường).
 */

/** Hằng của nền mờ — MỘT chỗ; đổi gu ở đây là đổi cho cả ba khách. */
export const NEN_MO = {
  /** Cạnh ngắn của tấm nền lúc làm mờ (px). */
  canhNho: 135,
  /** σ của `gblur` trên tấm nhỏ ⇒ σ thật ≈ `sigmaNho × cạnh ngắn khung / canhNho` (≈ 40 px ở 1080). */
  sigmaNho: 5,
  /** Hệ số nhân R'G'B' của nền — CSS `brightness(0.9)`. */
  toi: 0.9,
} as const;

/** Số thập phân ffmpeg nhận — cùng phép `num` của `ffmpegArgs.ts` (không mũ, không số 0 thừa). */
function so(value: number): string {
  if (!Number.isFinite(value)) return '0';
  return String(Number(value.toFixed(4)));
}

/** Khổ chẵn ≥ 2 — yuv420p đòi cả hai cạnh chẵn. */
export function chan(n: number): number {
  return Math.max(2, Math.round(n / 2) * 2);
}

/**
 * VIỀN ĐEN — vừa khung (contain) rồi đệm đen. Chuỗi này là ĐÚNG từng byte khối chuẩn hoá nhóm gộp
 * đã phát từ 19/08; `ffmpegArgs.ts` nay gọi nó thay vì tự gõ, nên đường viền đen và nhánh ảnh chính
 * của nền mờ không thể lệch nhau về phép co.
 */
export function chuoiVienDen(w: number, h: number): string {
  return (
    `scale=w=${w}:h=${h}:force_original_aspect_ratio=decrease:force_divisible_by=2,` +
    `pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2:color=black`
  );
}

/** Khổ tấm nền nhỏ: cạnh ngắn = `NEN_MO.canhNho` (không vượt khổ khung), giữ tỉ lệ KHUNG. */
function khoTamNho(w: number, h: number): { w: number; h: number } {
  const ngan = Math.min(NEN_MO.canhNho, Math.min(w, h));
  return w <= h
    ? { w: ngan, h: Math.max(1, Math.round((ngan * h) / w)) }
    : { w: Math.max(1, Math.round((ngan * w) / h)), h: ngan };
}

/**
 * Khổ điểm ảnh của khung ghép: `yuv420` (8-bit — H.264/HEVC ra `-pix_fmt yuv420p`, nên không mất gì)
 * hay `yuv422p10` (ProRes 422 HQ ra `yuv422p10le`: ép ảnh chính qua 4:2:0 8-bit rồi mới nâng lại là mất
 * màu và độ sâu mà đường viền đen — `pad` giữ khổ gốc tới tận encoder — không mất).
 */
export type KhoGhep = 'yuv420' | 'yuv422p10';

/**
 * NỀN MỜ — các mắt lọc đưa nhãn `vao` ra nhãn `ra` ở ĐÚNG khổ `w×h`, khổ điểm ảnh `ghep`.
 *
 * `tien` là tiền tố nhãn trung gian (mỗi khách một tiền tố, để hai lần gọi trong một đồ thị không
 * trùng nhãn). Trả MẢNG chuỗi — người gọi `join(';')` cùng các mắt khác của nó.
 */
export function chuoiNenMo(
  vao: string,
  ra: string,
  w: number,
  h: number,
  tien: string,
  ghep: KhoGhep = 'yuv420',
): string[] {
  const nho = khoTamNho(w, h);
  const k = NEN_MO.toi;
  // Phép nhân R'G'B' viết trên YCbCr giới hạn 8-bit — xem con số 3 ở đầu file.
  const toi =
    `lutyuv=y=16+(val-16)*${so(k)}` +
    `:u=128+(val-128)*${so(k)}` +
    `:v=128+(val-128)*${so(k)}`;
  return [
    `[${vao}]split=2[${tien}_n0][${tien}_c0]`,
    `[${tien}_n0]scale=w=${nho.w}:h=${nho.h}:force_original_aspect_ratio=increase:flags=area,` +
      `crop=${nho.w}:${nho.h},format=yuv444p,gblur=sigma=${so(NEN_MO.sigmaNho)},${toi},` +
      `scale=w=${w}:h=${h}:flags=bicubic[${tien}_nen]`,
    `[${tien}_c0]scale=w=${w}:h=${h}:force_original_aspect_ratio=decrease:force_divisible_by=2[${tien}_chinh]`,
    `[${tien}_nen][${tien}_chinh]overlay=x=(W-w)/2:y=(H-h)/2:format=${ghep}[${ra}]`,
  ];
}

/**
 * CỜ MÀU BT.709 GẮN VÀO KHUNG, không vào cờ dòng lệnh. Đo 24/09 (sidecar 8.1.2): `-color_primaries
 * bt709 -color_trc bt709` ở phía encoder bị THUỘC TÍNH KHUNG đè — khung ra từ `scale` chỉ mang
 * `colorspace`, nên file ghi primaries/transfer «unknown» dù dòng lệnh đã xin. `setparams` đặt
 * thẳng lên khung thì libx264 ghi đủ bốn cờ (range tv · bt709 · bt709 · bt709).
 */
const CO_MAU_709 = 'setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv';

/** Hai cách lấp phần trống của clip ảnh — cùng tên giá trị với `RenderSettings.nenKhacTiLe`. */
export type KieuNen = 'den' | 'mo';

export interface AnhClipRequest {
  /** Ảnh ĐÃ CHUẨN HOÁ ở engine (xoay EXIF, ICC → sRGB, hạ khổ) — PNG sRGB 8-bit. */
  anhPath: string;
  outputPath: string;
  /** Khổ khung ra (sẽ về số chẵn). */
  width: number;
  height: number;
  fps: number;
  /** Độ dài clip, giây. */
  giay: number;
  nen: KieuNen;
}

/** Trần/sàn của clip ảnh — chặn ở tầng dựng argv, không tin người gọi. */
export const CLIP_ANH = {
  giayMin: 0.5,
  giayMax: 60,
  /**
   * CRF của clip ảnh. Đo 24/09 trên ảnh thật của bộ thử (3 ảnh khác nhau, 20 lượt dựng, máy đang tải nặng —
   * thời gian dựng là số TẠM): 4 s 1080×1920 trung vị 1,0 MB · dựng 1,2 s; 2160×3840 3,6 MB · 3,5 s. Ảnh
   * chính so với bản PNG đã chuẩn hoá (kênh Y, đã canh vị trí): 50,3–51,2 dB.
   */
  crf: 16,
} as const;

/**
 * ARGV DỰNG «CLIP ẢNH» — một ảnh tĩnh thành MP4 đúng khung, làm nguồn Fast Cut như mọi video khác.
 *
 * `-loop 1 -framerate fps -t giây` trước `-i`: ffmpeg lặp đúng một khung giải mã, đủ `fps × giây`
 * khung, không đọc lại file. Ảnh vào là PNG sRGB (engine đã chuẩn hoá) nên đổi sang YUV phải chọn ma
 * trận TƯỜNG MINH: mặc định của `scale` là BT.601, còn WKWebView và mọi trình phát coi video HD
 * không gắn cờ là BT.709 — lệch ma trận là da ngả xanh lục trên đúng loại ảnh của studio. Nên đổi
 * một lần ở đầu (`out_color_matrix=bt709`) và gắn cờ BT.709 lên khung (`CO_MAU_709`).
 *
 * GOP để MẶC ĐỊNH của x264 (một khung khoá cho clip ngắn): đo 24/09, 4 s 1080×1920 ở CRF 18 —
 * mặc định 0,76 MB · GOP 1 s 2,3 MB · all-intra 15,6 MB. Cắt copy trên clip này sẽ lùi về khung khoá, nên
 * clip ảnh được GHIM đường cắt chính xác lúc nạp (`services/anhThanhClip.ts`), không phải trả 20×
 * dung lượng cho all-intra.
 */
export function buildAnhClipArgs(r: AnhClipRequest): string[] {
  const w = chan(r.width);
  const h = chan(r.height);
  const fps = Math.min(120, Math.max(1, r.fps));
  const giay = Math.min(CLIP_ANH.giayMax, Math.max(CLIP_ANH.giayMin, r.giay));
  const chains = [`[0:v]scale=out_color_matrix=bt709:out_range=tv,format=yuv444p[anh]`];
  if (r.nen === 'mo') {
    chains.push(...chuoiNenMo('anh', 'khung', w, h, 'ca'));
    chains.push(`[khung]setsar=1,${CO_MAU_709}[v]`);
  } else {
    chains.push(`[anh]${chuoiVienDen(w, h)},format=yuv420p,setsar=1,${CO_MAU_709}[v]`);
  }
  return [
    '-y', '-hide_banner', '-loglevel', 'error', '-stats',
    '-loop', '1', '-framerate', so(fps), '-t', so(giay), '-i', r.anhPath,
    '-filter_complex', chains.join(';'),
    '-map', '[v]', '-an',
    '-c:v', 'libx264', '-preset', 'medium', '-tune', 'stillimage', '-crf', String(CLIP_ANH.crf),
    '-pix_fmt', 'yuv420p',
    '-r', so(fps),
    '-movflags', '+faststart',
    r.outputPath,
  ];
}
