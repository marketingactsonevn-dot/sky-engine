/**
 * TỐI GÓC (vignette) — hiệu ứng hình mới đầu tiên của Fast Cut qua khung bản khai (HM-FC-12 lát 1).
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * MỘT CÔNG THỨC CHO BA NƠI: RETOUCH · FILE RA · KHUNG XEM
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Trường tối góc là CHÍNH `field()` của `engine/retouch/vignette.py` (toạ độ chuẩn hoá theo CẠNH DÀI,
 * siêu ê-líp số mũ nội suy log, bán kính nửa-hiệu-ứng theo nửa đường chéo, mép smoothstep) và phép áp
 * là CHÍNH `apply()` của nó: đổi sRGB → tuyến tính, nhân hệ số, trả về gamma (vì tối góc là THIẾU ÁNH
 * SÁNG — nhân trên gamma là vặn đường cong chứ không làm tối). Cùng bốn núm, cùng dải, cùng hằng
 * (`VIG_MAX_DARK` 0,82 · `VIG_MAX_LIGHT` 0,45 · số mũ 1,30…6,0 · mép 0,06…1,10) ⇒ «Tối góc −40» trên
 * ảnh cưới và trên clip cưới của cùng đám là MỘT look. Gate `check:cut:hieuung` đo file ra của ffmpeg
 * THẬT so với `vignette.apply` của engine THẬT trên cùng tấm xám.
 *
 * Núm thứ năm của Retouch (`highlights` — tha vùng sáng) KHÔNG có ở đây: nó đọc ĐỘ SÁNG của chính điểm
 * ảnh (ba kênh) trong khi mắt lọc dưới đây tra từng kênh riêng. Làm được, nhưng phải thêm một mặt phẳng
 * độ sáng vào `lut2` — để lượt sau nếu Boss cần.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * FFMPEG: MẶT NẠ DỰNG MỘT LẦN (`geq` + `loop`), ÁP BẰNG BẢNG HAI CHIỀU (`lut2`)
 * ══════════════════════════════════════════════════════════════════════════════════════════
 *   [vao] format=gbrp, split ─┬───────────────────────────────────────────────────────────────┐
 *                             └ trim 1 khung → xám → (lưới 1/k) geq w·255 → phóng → 3 mặt → loop ─┴→ lut2 → [ra]
 * · Trọng số `w` của mép (0…1) chỉ phụ thuộc VỊ TRÍ, nên `geq` chạy trên MỘT khung rồi `loop` — đúng khuôn
 *   mặt nạ clip (`chuoiMatNa`, `ffmpegArgs.ts`: +0,27 ms/khung thay vì ~+19 ms khi `geq` chạy mỗi khung).
 *   Khổ và nhịp suy từ chính luồng (`trim=end_frame=1`), không từ `probe`. Trên khổ lớn `geq` chạy trên lưới
 *   1/k rồi phóng song tuyến về đúng khổ (`heSoLuoiMatNa` — lý do và số đo ở đó).
 * · `lut2` tra bảng 256 × 256 (giá trị kênh × trọng số) dựng MỘT lần lúc mở đồ thị: sRGB → tuyến tính ×
 *   (1 + K·w) → sRGB, làm tròn. Không `geq` mỗi khung, không đổi không gian màu mỗi điểm ảnh.
 *   `shortest=1`: luồng mặt nạ là vô tận (`loop=-1`), đồ thị dừng theo luồng hình.
 * · Hai mặt phẳng `gbrp` (lut2 đòi hai đầu vào cùng định dạng, cùng số mặt phẳng) — ba kênh cùng một
 *   biểu thức nên thứ tự G·B·R của mặt phẳng không đổi gì.
 * · Nguyên phép của ffmpeg (đọc `vf_geq.c` / `vf_lut2.c` 8.1.2): `geq` ghi `ptr[x] = <double>` (cắt về 0)
 *   ⇒ biểu thức tự cộng 0,5 để thành làm tròn; `lut2` ghi `lut[..] = res` (cắt về 0, uint16) rồi
 *   `av_clip_uintp2` ⇒ biểu thức tự `clip(…+0.5,0,255)`. Dấu `;` của ngôn ngữ biểu thức (chuỗi tuần tự
 *   `st`/`ld` có thứ tự) nằm TRONG nháy đơn nên bộ tách filtergraph không cắt.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * XEM THỬ: CÙNG TRỌNG SỐ, CÙNG BẢNG
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Shader tính `w` bằng CÙNG biểu thức (hằng đi qua cùng `so` = `num`), lượng tử y như `geq`
 * (`floor(255w + 0,5)`), rồi tra CHÍNH bảng 256 × 256 mà `lut2` dựng — bảng dựng bằng JS double theo đúng
 * biểu thức argv (`bangToiGoc`). Sai khác duy nhất còn lại: `w` tính bằng float32 thay vì double, có thể
 * lệch một nấc trọng số ở ranh giới làm tròn (≤ 1 mức 8-bit trên kết quả). Gate C2 đo.
 *
 * Tham khảo: Concat `concat-effects/src/shader.rs` (vignette WGSL — AGPL-3, chỉ đọc ý «nhân theo khoảng
 * cách tới tâm», không chép dòng nào; SKY dùng công thức Retouch của chính mình).
 */
import type { DinhNghiaHieuUng, GiaTriHieuUng } from './kieu';
import { conDauTheoThamSo } from './kieu';

/* Hằng của `engine/retouch/vignette.py` — chép số, GIỮ TÊN để grep ra cả hai bên. Đổi một bên là đổi
   look của hai workspace lệch nhau: gate `check:cut:hieuung` khối G đo file ra so `vignette.apply`. */
const VIG_MAX_DARK = 0.82;
const VIG_MAX_LIGHT = 0.45;
const ROUND_N_MIN = 1.3;
const ROUND_N_MAX = 6.0;
const FEATHER_MIN = 0.06;
const FEATHER_MAX = 1.1;

/** `_exponent(roundness)` của Retouch: nội suy trên thang LOG, đi qua đúng 2 ở giữa. */
function soMu(doTron: number): number {
  const r = Math.max(-1, Math.min(1, doTron / 100));
  const lo = Math.log(ROUND_N_MAX);
  const giua = Math.log(2);
  const hi = Math.log(ROUND_N_MIN);
  return Math.exp(r < 0 ? giua + (giua - lo) * r : giua + (hi - giua) * r);
}

/**
 * Ba hằng của trường, ĐÚNG chuỗi argv viết (qua `so`), để `geq`, shader và bảng JS đọc cùng số:
 * `n` số mũ siêu ê-líp · `mF` hệ số bán kính nửa-hiệu-ứng (× nửa đường chéo) · `sF` bề rộng mép (× nửa
 * đường chéo) · `K` biên độ hệ số sáng (âm = tối, dương = sáng).
 */
export function hangToiGoc(p: GiaTriHieuUng, so: (v: number) => string): { n: string; mF: string; sF: string; K: string; dauK: '+' | '-'; K_: string } {
  const a = Math.max(-1, Math.min(1, p.luong / 100));
  const K = so(a * (a < 0 ? VIG_MAX_DARK : VIG_MAX_LIGHT));
  return {
    n: so(soMu(p.doTron)),
    mF: so(0.15 + 0.85 * (p.diemGiua / 100)),
    sF: so(FEATHER_MIN + (FEATHER_MAX - FEATHER_MIN) * (p.doMem / 100)),
    K,
    /* Dấu và độ lớn tách riêng để argv viết `1-0.82*y/255` chứ không `1+-0.82*…` (cùng số, dễ đọc). */
    dauK: K.startsWith('-') ? '-' : '+',
    K_: K.replace(/^-/, ''),
  };
}

/** Biểu thức `geq` của trọng số mép ×255 (đã cộng 0,5 — `geq` cắt về 0). `X`,`Y`,`W`,`H` là biến của `geq`. */
function bieuThucTrongSo(h: ReturnType<typeof hangToiGoc>): string {
  return (
    'st(0,max(W,H));st(1,sqrt(W*W+H*H)/ld(0));' +
    `st(2,clip((pow(pow(abs((X-(W-1)/2)*2/ld(0)),${h.n})+pow(abs((Y-(H-1)/2)*2/ld(0)),${h.n}),1/${h.n})-ld(1)*${h.mF})/(ld(1)*${h.sF})+0.5,0,1));` +
    '255*ld(2)*ld(2)*(3-2*ld(2))+0.5'
  );
}

/** Biểu thức `lut2` (x = giá trị kênh, y = trọng số ×255): sRGB → tuyến tính × (1 + K·y/255) → sRGB, làm tròn. */
function bieuThucApDung(h: ReturnType<typeof hangToiGoc>): string {
  return (
    'st(0,x/255);' +
    `st(0,if(lte(ld(0),0.04045),ld(0)/12.92,pow((ld(0)+0.055)/1.055,2.4))*(1${h.dauK}${h.K_}*y/255));` +
    'clip(255*if(lte(ld(0),0.0031308),ld(0)*12.92,1.055*pow(ld(0),1/2.4)-0.055)+0.5,0,255)'
  );
}

/**
 * BẢNG 256 × 256 mà `lut2` dựng từ `bieuThucApDung` — CHÍNH phép ấy bằng JS double (`av_expr_eval` là
 * double, `pow` là `pow` của C), rồi cắt về 0 như phép gán `uint16` của `vf_lut2.c`. Hàng = trọng số
 * (0…255), cột = giá trị kênh. Hàng 0 (tâm khung) PHẢI là hàm đồng nhất — gate kiểm.
 */
export function bangToiGoc(p: GiaTriHieuUng, so: (v: number) => string): Uint8Array {
  const K = Number(hangToiGoc(p, so).K);
  const bang = new Uint8Array(256 * 256);
  for (let y = 0; y < 256; y++) {
    const g = 1 + (K * y) / 255;
    for (let x = 0; x < 256; x++) {
      const c = x / 255;
      const lin = (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)) * g;
      const ra = 255 * (lin <= 0.0031308 ? lin * 12.92 : 1.055 * Math.pow(lin, 1 / 2.4) - 0.055) + 0.5;
      bang[y * 256 + x] = Math.trunc(Math.max(0, Math.min(255, ra)));
    }
  }
  return bang;
}

/**
 * Hệ số lưới của `geq`: trường tính trên lưới 1/k rồi phóng song tuyến về khổ thật. `geq` thông dịch biểu
 * thức cho TỪNG điểm, và lô xuất chạy mắt lọc với 2 luồng (`-filter_threads 2`): đo 24/09 trên sidecar, mặt
 * nạ đủ khổ 4K tốn ~5 s MỖI CLIP (+47 ms/khung trên clip 4 s). Trường là hàm trơn (mép mềm nhất 0,06 nửa
 * đường chéo ≈ 130 px ở 4K) nên lưới 1/k ≤ ~540 dòng phóng lên lệch ≤ 1 nấc trọng số. k = làm tròn(H/540):
 * 720p ⇒ 1 (đủ khổ — ca đo C2), 1080p ⇒ 2, 4K ⇒ 4.
 */
export function heSoLuoiMatNa(cao: number): number {
  return Math.max(1, Math.round((Number.isFinite(cao) && cao > 0 ? cao : 1080) / 540));
}

const F_TOI_GOC = `#version 300 es
precision highp float;
precision highp int;
precision highp usampler2D;
in vec2 uv; out vec4 ra;
uniform sampler2D anh;
uniform usampler2D bang;
uniform vec2 kho;
uniform float mu, giua, mem;
/* Trọng số mép: CHÍNH biểu thức geq của argv (toạ độ tâm điểm ảnh, chuẩn hoá theo cạnh dài). Khung xem
   lật dọc so với ảnh — trường đối xứng hai trục nên không đổi gì. */
int trongSo(){
  float L = max(kho.x, kho.y);
  float nd = sqrt(kho.x*kho.x + kho.y*kho.y) / L;
  vec2 xy = abs((uv * kho - 0.5 - (kho - 1.0) * 0.5) * 2.0 / L);
  xy = max(xy, vec2(1e-12));
  float d = pow(pow(xy.x, mu) + pow(xy.y, mu), 1.0 / mu);
  float t = clamp((d - nd * giua) / (nd * mem) + 0.5, 0.0, 1.0);
  return int(floor(255.0 * t * t * (3.0 - 2.0 * t) + 0.5));
}
float tra(float c, int w){ return float(texelFetch(bang, ivec2(int(floor(c * 255.0 + 0.5)), w), 0).r) / 255.0; }
void main(){
  vec3 c = texture(anh, uv).rgb;
  int w = trongSo();
  ra = vec4(tra(c.r, w), tra(c.g, w), tra(c.b, w), 1.0);
}`;

export const TOI_GOC: DinhNghiaHieuUng = {
  id: 'toiGoc',
  tenConDau: 'toiGoc',
  /* Dải «khung» (200–299) của `DAI_BAC`: sau quầng sáng, trước hạt. */
  bac: 200,
  nhan: 'Vignette',
  giaiThich: 'Darkens or lightens the corners to lead the eye to the middle. Same formula as Vignette in the photo workspace, so a clip and a photo from the same wedding match.',
  numMoCong: 'luong',
  thamSo: [
    { khoa: 'luong', nhan: 'Amount', min: -100, max: 100, macDinh: 0, buoc: 1, haiCuc: true },
    { khoa: 'diemGiua', nhan: 'Midpoint', min: 0, max: 100, macDinh: 50, buoc: 1 },
    { khoa: 'doTron', nhan: 'Roundness', min: -100, max: 100, macDinh: 0, buoc: 1, haiCuc: true },
    { khoa: 'doMem', nhan: 'Feather', min: 0, max: 100, macDinh: 50, buoc: 1 },
  ],
  /* Chỉ `luong` mở cổng (như `vignette.touched`): ba núm kia chỉ TẠO HÌNH cho một trường nhân với 0. */
  laIdentity: (p) => p.luong === 0,
  ffmpeg: (p, ctx) => {
    const h = hangToiGoc(p, ctx.so);
    const hinh = ctx.nhan('hinh');
    const nen = ctx.nhan('nen');
    const matNa = ctx.nhan('matna');
    const w = bieuThucTrongSo(h);
    const t = bieuThucApDung(h);
    const k = heSoLuoiMatNa(ctx.cao);
    /* Một mặt phẳng xám cho `geq` (một lần tính mỗi điểm, không ba), rồi `mergeplanes` CHÉP nó vào ba mặt
       phẳng gbrp — chép byte, không đổi hệ màu. */
    const baMat = 'mergeplanes=map0s=0:map0p=0:map1s=0:map1p=0:map2s=0:map2p=0:format=gbrp';
    const lap = 'loop=loop=-1:size=1:start=0,setpts=N/FRAME_RATE/TB';
    const dungMatNa =
      k === 1
        ? [`[${nen}]trim=end_frame=1,setpts=PTS-STARTPTS,format=gray,geq=lum='${w}',${baMat},${lap}[${matNa}]`]
        : [
            `[${nen}]trim=end_frame=1,setpts=PTS-STARTPTS,format=gray,split=2[${ctx.nhan('nho')}][${ctx.nhan('thuoc')}]`,
            `[${ctx.nhan('nho')}]scale=w='max(2,trunc(iw/${k}))':h='max(2,trunc(ih/${k}))',geq=lum='${w}'[${ctx.nhan('luoi')}]`,
            /* Phóng về ĐÚNG khổ của khung thước (`rw`/`rh` của đầu vào tham chiếu) — không tự tính khổ, nên
               khổ lẻ / probe vắng không bao giờ làm `lut2` từ chối vì lệch khổ. */
            `[${ctx.nhan('luoi')}][${ctx.nhan('thuoc')}]scale=w=rw:h=rh:flags=bilinear,${baMat},${lap}[${matNa}]`,
          ];
    return [
      `[${ctx.vao}]format=gbrp,split=2[${hinh}][${nen}]`,
      ...dungMatNa,
      `[${hinh}][${matNa}]lut2=c0='${t}':c1='${t}':c2='${t}':shortest=1[${ctx.ra}]`,
    ];
  },
  xemThu: {
    ma: F_TOI_GOC,
    dong: (p, ctx) => {
      const h = hangToiGoc(p, ctx.so);
      return { mu: Number(h.n), giua: Number(h.mF), mem: Number(h.sF) };
    },
    bang: (p, ctx) => ({ rong: 256, cao: 256, du: bangToiGoc(p, ctx.so) }),
    /* Bảng chỉ phụ thuộc biên độ K. */
    khoaBang: (p) => String(p.luong),
  },
  oConDau(p) {
    return conDauTheoThamSo(this, p);
  },
};
