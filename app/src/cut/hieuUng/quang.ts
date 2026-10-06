/**
 * QUẦNG SÁNG (glow) + HALATION — hai hiệu ứng «ánh sáng loang» qua khung bản khai (HM-FC-12 lát 2).
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * MỘT KHUÔN, HAI BẢN KHAI: lọc sáng → làm mờ → phủ «screen»
 * ══════════════════════════════════════════════════════════════════════════════════════════
 *   [vao] format=gbrp, split ─┬──────────────────────────────────────────────────────────────┐
 *                             └ (co 1/k) → lutrgb (lọc sáng / nhuộm) → boxblur r·3 → (phóng) ─┴→ blend screen → [ra]
 * · QUẦNG SÁNG (Pro-Mist, váy trắng, đèn tiệc): lọc sáng `val²/255` — vùng sáng đóng góp gần đủ, vùng tối
 *   gần như không — nên quầng loang quanh chỗ sáng mà bóng tối không bị bạc (screen cả hình như Concat
 *   `concat.glow` thì mọi vùng trung tông cũng sáng lên). Độ phủ tối đa 0,8.
 * · HALATION (phim): chỉ phần TRÊN NGƯỠNG của từng kênh, nhuộm đỏ cam (R 1 · G 0,4 · B 0,12) — ánh sáng mạnh
 *   xuyên lớp nhũ tương, dội đế phim, quay lại lớp đỏ. Ngưỡng là núm riêng. Đặc tả HM-FC-12 bước 4: ngưỡng
 *   sáng TRƯỚC khi làm mờ (song sinh ffmpeg của Concat thiếu ngưỡng — WGSL của nó có; ở SKY hai vế cùng có).
 * · Bậc: quầng 100, halation 110 (dải «ánh sáng» của `DAI_BAC`) — kính khuếch tán đứng TRƯỚC phim.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO `boxblur` ×3 CHỨ KHÔNG `gblur`
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * `gblur` là bộ lọc ĐỆ QUY (IIR) — chạy tuần tự dọc từng hàng, không chép sang shader được tới từng mức.
 * `boxblur` là trung bình hộp SỐ NGUYÊN (`vf_boxblur.c` 8.1.2: tổng trượt, `inv = (2¹⁶ + L/2)/L`,
 * `(S·inv + 2¹⁵) >> 16`, biên PHẢN XẠ `src[−k] = src[k−1]`, `power` lượt ngang rồi `power` lượt dọc, mỗi
 * lượt ghi 8-bit) — chép được NGUYÊN PHÉP sang shader, nên xem thử khớp file ra tới từng mức (gate C2). Ba
 * lượt hộp ≈ Gauss (định lý giới hạn trung tâm: độ lệch chuẩn √(3·((2r+1)²−1)/12) — r = 20 ⇒ σ ≈ 20).
 * Phủ `blend=all_mode=screen` 8-bit: `S = 255 − (255−A)(255−B)/255` (chia nguyên), `A + (S−A)·op` (op
 * float, gán uint8 = cắt) — shader chép đúng thế.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * GIÁ Ở 4K: LÀM MỜ TRÊN LƯỚI 1/k (cùng lẽ mặt nạ tối góc)
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Lô chạy mắt lọc với 2 luồng; `boxblur` không chia lát, và lượt DỌC trên khung 4K đi ngược bộ đệm (bước
 * nhảy 3 840 byte mỗi điểm): đo 24/09 `boxblur` ×3 đủ khổ 4K ≈ +500 ms/khung. Quầng là thứ tần thấp, nên
 * nhánh quầng co về lưới 1/k (k = làm tròn(H/540), `heSoLuoiMatNa` — 720p ⇒ 1: đủ khổ, không co, ca đo C2),
 * làm mờ với r/k, rồi phóng song tuyến về ĐÚNG khổ khung thước (`scale=w=rw:h=rh`, không tự tính khổ). Bán
 * kính lớn co thêm ×2 (`luoiQuang` — `boxblur` tốn theo số điểm). Xem thử làm mờ ĐỦ KHỔ khung xem
 * (`banKinhDuKho` — trùng argv khi file cũng k = 1). Phép PHÓNG đi qua nhãn yuv444p (xem `DOI_NHAN`):
 * phóng gbrp→gbrp trơn cho CÙNG từng byte nhưng đắt gấp ~4 lần ở 4K (đo 24/09).
 *
 * Tham khảo: Concat `concat.glow/effect.toml`, `concat.halation/effect.toml`, `src/shader.rs` (AGPL-3 — đọc ý
 * «split + blur + screen», «halation cần ngưỡng»; không chép dòng nào); OpenCut bản cũ `effects/definitions/
 * blur.ts` (MIT — ý «σ theo độ phân giải»).
 */
import type { DinhNghiaHieuUng, GiaTriHieuUng, LuotPhuXemThu, NguCanhFfmpeg } from './kieu';
import { conDauTheoThamSo } from './kieu';
import { heSoLuoiMatNa } from './toiGoc';

/** Số lượt hộp mỗi chiều (`luma_power`) — 3 ⇒ gần Gauss. */
const SO_LUOT_HOP = 3;

/**
 * Ngưỡng bán kính (px trên lưới 1/k) từ đó nhánh quầng co thêm ×2 — chỉ khi đã co (k > 1).
 * `boxblur` không chia lát và tốn theo SỐ ĐIỂM (tổng trượt — không theo bán kính): đo 24/09 lưới 960×540 gbrp
 * ≈ 8,6 ms/khung, lưới 480×270 ≈ 2,3 ms — là phần đắt nhất còn lại của nhánh ở 1080p/4K. Quầng r ≥ 8 trên lưới
 * 540 dòng là thứ rất trơn (σ ≥ 8 điểm), co ×2 còn r ≥ 4 — phóng song tuyến không làm lộ lưới; bán kính nhỏ
 * giữ lưới 540 để quầng hẹp không bị phóng nhoè. Khổ ≤ ~810 dòng (k = 1 — khung xem, clip 720p) KHÔNG co gì:
 * đó là đường xem thử chép nguyên phép, gate C2 so tới từng mức.
 */
const R_CO_THEM = 8;

/** Lưới của nhánh quầng ở khổ cao `cao`: hệ số co k và bán kính hộp r (px trên lưới) = làm tròn(bk · (H/k) / 1080). */
export function luoiQuang(banKinh: number, cao: number): { k: number; r: number } {
  const h = Number.isFinite(cao) && cao > 0 ? cao : 1080;
  const rCua = (k: number) => Math.max(0, Math.round((banKinh * h) / k / 1080));
  const k0 = heSoLuoiMatNa(h);
  if (k0 === 1 || rCua(k0) < R_CO_THEM) return { k: k0, r: rCua(k0) };
  return { k: 2 * k0, r: rCua(2 * k0) };
}

/** Bán kính hộp (px) khi làm mờ ĐỦ KHỔ (lưới k = 1): làm tròn(bk · H / 1080) — khung xem luôn làm thế. */
export function banKinhDuKho(banKinh: number, cao: number): number {
  const h = Number.isFinite(cao) && cao > 0 ? cao : 1080;
  return Math.max(0, Math.round((banKinh * h) / 1080));
}

/** Một bộ «lọc sáng» theo kênh: biểu thức `lutrgb` (qua `so`) + CHÍNH phép ấy bằng JS cho bảng xem thử. */
interface LocSang {
  bieuThuc(kenh: 0 | 1 | 2, p: GiaTriHieuUng, so: (v: number) => string): string;
  giaTri(kenh: 0 | 1 | 2, v: number, p: GiaTriHieuUng, so: (v: number) => string): number;
}

/** Bảng 256 × 3 (hàng = kênh R·G·B) — `vf_lut.c`: double, `(int)` cắt về 0, kẹp 0…255. */
function bangLocSang(loc: LocSang, p: GiaTriHieuUng, so: (v: number) => string): Uint8Array {
  const b = new Uint8Array(256 * 3);
  for (let k = 0 as 0 | 1 | 2; k < 3; k = (k + 1) as 0 | 1 | 2) {
    for (let v = 0; v < 256; v++) b[k * 256 + v] = Math.max(0, Math.min(255, Math.trunc(loc.giaTri(k, v, p, so))));
  }
  return b;
}

/** Dán nhãn lại ba mặt phẳng (chép byte theo thứ tự mặt phẳng — không phép màu nào): gbrp ⇄ yuv444p. */
const DOI_NHAN = 'mergeplanes=map0s=0:map0p=0:map1s=0:map1p=1:map2s=0:map2p=2:format=';
const DOI_NHAN_444 = `${DOI_NHAN}yuv444p`;
const DOI_NHAN_GBRP = `${DOI_NHAN}gbrp`;

/** Chuỗi mắt lọc của khuôn quầng: lọc sáng → (co) → hộp ×3 → (phóng) → screen với độ phủ `doMo`. */
function chuoiQuang(loc: LocSang, p: GiaTriHieuUng, doMo: number, ctx: NguCanhFfmpeg): string[] {
  const { k, r } = luoiQuang(p.banKinh, ctx.cao);
  const lut = `lutrgb=r='${loc.bieuThuc(0, p, ctx.so)}':g='${loc.bieuThuc(1, p, ctx.so)}':b='${loc.bieuThuc(2, p, ctx.so)}'`;
  /* Kẹp bán kính theo khổ THẬT của mặt phẳng (`boxblur` từ chối 2r ≥ min(w,h) — khung nhỏ không được làm đỏ cả lô). */
  const hop = `boxblur=luma_radius='min(${r},(min(w,h)-1)/2)':luma_power=${SO_LUOT_HOP}`;
  const goc = ctx.nhan('goc');
  const mo = ctx.nhan('mo');
  const quang = ctx.nhan('quang');
  const phu = `[${goc}][${quang}]blend=all_mode=screen:all_opacity=${ctx.so(doMo)}[${ctx.ra}]`;
  if (k === 1) {
    return [`[${ctx.vao}]format=gbrp,split=2[${goc}][${mo}]`, `[${mo}]${lut},${hop}[${quang}]`, phu];
  }
  const thuoc = ctx.nhan('thuoc');
  const nho = ctx.nhan('nho');
  return [
    `[${ctx.vao}]format=gbrp,split=3[${goc}][${mo}][${thuoc}]`,
    /* Co TRƯỚC, lọc sáng SAU: khung xem cũng lọc sáng trên hình ĐÃ CO về khổ xem (≤ 1280), nên «co rồi mới
       lọc» ở lưới ~540 dòng gần khung xem hơn «lọc ở 4K rồi co» — và rẻ hơn một mắt lọc đủ khổ. */
    `[${mo}]scale=w='max(2,trunc(iw/${k}))':h='max(2,trunc(ih/${k}))':flags=area,${lut},${hop},${DOI_NHAN_444}[${nho}]`,
    /* PHÓNG QUA NHÃN yuv444p: swscale phóng gbrp→gbrp bằng đường ghi RGB chậm ở khổ ĐÍCH — đo 24/09 là phần
       đắt nhất của nhánh (4K: +79 → +20 ms/khung khi đổi, `-f null`, máy tải). Dán nhãn lại ba mặt phẳng G·B·R
       thành Y·U·V (chép byte, không phép màu) thì swscale đi đường co giãn YUV, rồi dán nhãn về gbrp. Ba mặt
       phẳng cùng khổ (4:4:4) ⇒ cùng bộ lọc song tuyến; gate G9 canh hai đường cho CÙNG từng byte. */
    `[${nho}][${thuoc}]scale=w=rw:h=rh:flags=bilinear,format=yuv444p,${DOI_NHAN_GBRP}[${quang}]`,
    phu,
  ];
}

/* ── Shader xem thử: lượt «lọc sáng» (bảng) · lượt hộp 1D (ngang/dọc) · lượt chính «screen» ─────────── */

const DAU = `#version 300 es
precision highp float;
precision highp int;
precision highp usampler2D;
in vec2 uv; out vec4 ra;`;

/** Lượt phụ 1: tra bảng lọc sáng 256×3 — CHÍNH bảng `lutrgb`. */
const F_LOC = `${DAU}
uniform sampler2D anh;
uniform usampler2D bang;
void main(){
  ivec3 c = ivec3(round(texelFetch(anh, ivec2(gl_FragCoord.xy), 0).rgb * 255.0));
  ra = vec4(float(texelFetch(bang, ivec2(c.r, 0), 0).r), float(texelFetch(bang, ivec2(c.g, 1), 0).r),
            float(texelFetch(bang, ivec2(c.b, 2), 0).r), 255.0) / 255.0;
}`;

/**
 * Lượt phụ hộp 1D — NGUYÊN PHÉP `blur8` của `vf_boxblur.c`: tổng cửa sổ 2r+1 với biên phản xạ
 * (`q<0 ⇒ −q−1`, `q≥len ⇒ 2·len−q−1`), `inv = (65536 + L/2)/L`, `(S·inv + 32768) >> 16`. Khung xem lật dọc so
 * với ảnh — biên phản xạ đối xứng hai đầu nên lật không đổi gì.
 */
const F_HOP = `${DAU}
uniform sampler2D truoc;
uniform int r, doc;
void main(){
  ivec2 kt = textureSize(truoc, 0);
  ivec2 p = ivec2(gl_FragCoord.xy);
  int len = doc == 1 ? kt.y : kt.x;
  int x = doc == 1 ? p.y : p.x;
  int L = 2 * r + 1;
  int inv = (65536 + L / 2) / L;
  ivec3 S = ivec3(0);
  for (int i = -r; i <= r; i++) {
    int q = x + i;
    q = q < 0 ? -q - 1 : (q >= len ? 2 * len - q - 1 : q);
    S += ivec3(round(texelFetch(truoc, doc == 1 ? ivec2(p.x, q) : ivec2(q, p.y), 0).rgb * 255.0));
  }
  ra = vec4(vec3((S * inv + 32768) >> 16) / 255.0, 1.0);
}`;

/** Lượt chính: `blend=all_mode=screen` 8-bit của `blend_modes.c` — chia nguyên, độ phủ float, cắt về 0. */
const F_PHU = `${DAU}
uniform sampler2D anh, truoc;
uniform float doMo;
void main(){
  ivec2 p = ivec2(gl_FragCoord.xy);
  ivec3 A = ivec3(round(texelFetch(anh, p, 0).rgb * 255.0));
  ivec3 B = ivec3(round(texelFetch(truoc, p, 0).rgb * 255.0));
  ivec3 S = 255 - ((255 - A) * (255 - B)) / 255;
  ra = vec4(floor(vec3(A) + vec3(S - A) * doMo) / 255.0, 1.0);
}`;

/** Chuỗi lượt phụ: lọc sáng, rồi `SO_LUOT_HOP` lượt ngang, rồi `SO_LUOT_HOP` lượt dọc (thứ tự của `boxblur`). */
function luotQuang(p: GiaTriHieuUng, rong: number, cao: number): LuotPhuXemThu[] {
  /* Khung xem làm mờ ĐỦ KHỔ (không co lưới) ⇒ bán kính của lưới k = 1 — trùng argv khi file cũng k = 1 (khổ
     ≤ ~810 dòng). KHÔNG dùng `luoiQuang(…, cao).r`: khung xem DỌC 720×1280 có cao 1280 ⇒ lưới của argv là 1/2
     mà khung xem không co, quầng sẽ hẹp còn một nửa. Kẹp như argv: `min(r, (min(w,h)−1)/2)` rồi cắt về 0. */
  const r = Math.trunc(Math.min(banKinhDuKho(p.banKinh, cao), (Math.min(rong, cao) - 1) / 2));
  const luot: LuotPhuXemThu[] = [{ ten: 'loc' }];
  if (r > 0) {
    for (let i = 0; i < SO_LUOT_HOP; i++) luot.push({ ten: 'hop', nguyen: { r, doc: 0 } });
    for (let i = 0; i < SO_LUOT_HOP; i++) luot.push({ ten: 'hop', nguyen: { r, doc: 1 } });
  }
  return luot;
}

function banKhaiQuang(o: {
  id: string;
  bac: number;
  nhan: string;
  giaiThich: string;
  loc: LocSang;
  doMoToiDa: number;
  thamSoThem: DinhNghiaHieuUng['thamSo'];
  banKinhMacDinh: number;
}): DinhNghiaHieuUng {
  const doMo = (p: GiaTriHieuUng) => (p.luong / 100) * o.doMoToiDa;
  return {
    id: o.id,
    tenConDau: o.id,
    bac: o.bac,
    nhan: o.nhan,
    giaiThich: o.giaiThich,
    numMoCong: 'luong',
    thamSo: [
      { khoa: 'luong', nhan: 'Amount', min: 0, max: 100, macDinh: 0, buoc: 1 },
      { khoa: 'banKinh', nhan: 'Radius', min: 2, max: 60, macDinh: o.banKinhMacDinh, buoc: 1 },
      ...o.thamSoThem,
    ],
    laIdentity: (p) => p.luong === 0,
    ffmpeg: (p, ctx) => chuoiQuang(o.loc, p, doMo(p), ctx),
    xemThu: {
      ma: F_PHU,
      maPhu: { loc: F_LOC, hop: F_HOP },
      /* Độ phủ ĐÚNG chuỗi argv viết (qua `so`) — `blend` đọc double rồi ép float, uniform cũng float. */
      dong: (p, ctx) => ({ doMo: Number(ctx.so(doMo(p))) }),
      bang: (p, ctx) => ({ rong: 256, cao: 3, du: bangLocSang(o.loc, p, ctx.so) }),
      khoaBang: (p) => o.thamSoThem.map((ts) => p[ts.khoa]).join('/') || '-',
      luotPhu: (p, ctx) => luotQuang(p, ctx.rong, ctx.cao),
    },
    oConDau(p) {
      return conDauTheoThamSo(this, p);
    },
  };
}

/** Quầng sáng: lọc sáng `val²/255` ở cả ba kênh. */
const LOC_QUANG: LocSang = {
  bieuThuc: () => 'val*val/255',
  giaTri: (_k, v) => (v * v) / 255,
};

/** Hệ số nhuộm của halation theo kênh R·G·B — đỏ cam. */
const NHUOM_HALATION = [1, 0.4, 0.12] as const;

/** Ngưỡng 8-bit của halation: núm 0…100 ⇒ 128…240. */
export function nguongHalation(p: GiaTriHieuUng): number {
  return Math.round(128 + 1.12 * p.nguong);
}

const LOC_HALATION: LocSang = {
  bieuThuc: (k, p, so) => {
    const T = nguongHalation(p);
    return `clip((val-${T})*255/${255 - T},0,255)*${so(NHUOM_HALATION[k])}`;
  },
  giaTri: (k, v, p, so) => {
    const T = nguongHalation(p);
    return Math.max(0, Math.min(255, ((v - T) * 255) / (255 - T))) * Number(so(NHUOM_HALATION[k]));
  },
};

export const QUANG_SANG: DinhNghiaHieuUng = banKhaiQuang({
  id: 'quangSang',
  bac: 100,
  nhan: 'Glow',
  giaiThich: 'A soft bloom around the bright parts, like a diffusion filter: white dresses and party lights glow while shadows stay deep. Radius is measured on a 1080-line frame and scales with the video. Adds export time, most on 4K.',
  loc: LOC_QUANG,
  doMoToiDa: 0.8,
  thamSoThem: [],
  banKinhMacDinh: 20,
});

export const HALATION: DinhNghiaHieuUng = banKhaiQuang({
  id: 'halation',
  bac: 110,
  nhan: 'Halation',
  giaiThich: 'The red-orange halo film leaves around strong highlights. Only what is brighter than the threshold bleeds. Adds export time, most on 4K.',
  loc: LOC_HALATION,
  doMoToiDa: 1,
  thamSoThem: [{ khoa: 'nguong', nhan: 'Threshold', min: 0, max: 100, macDinh: 60, buoc: 1 }],
  banKinhMacDinh: 30,
});
