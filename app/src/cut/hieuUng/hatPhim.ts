/**
 * HẠT PHIM — hiệu ứng hình mới qua khung bản khai (HM-FC-12 lát 1).
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * FFMPEG `noise` TRÊN RIÊNG KÊNH SÁNG — hạt bạc là hạt SÁNG TỐI, không phải chấm màu
 * ══════════════════════════════════════════════════════════════════════════════════════════
 *   [vao] format=pix_fmts=yuv420p|yuv422p|yuv444p, noise=c0s=<sức>:c0f=t → [ra]
 * · `c0s` chỉ mặt phẳng Y: hạt màu từng điểm ảnh là nhiễu cảm biến rẻ tiền, và 4:2:0 của file ra cũng
 *   không chở nổi nó (cùng lẽ hạt luma của khung nguồn gate C2).
 * · DANH SÁCH định dạng, không ép một: luồng đã là YUV 8-bit (clip không LUT — ca thường) thì đi thẳng,
 *   không một phép đổi nào; luồng RGB (sau LUT / tối góc) thì ffmpeg chọn cái ít mất nhất (4:4:4). Đo 24/09
 *   (sidecar, 2 luồng mắt lọc): ép `yuv444p` tốn +8 ms/khung ở 4K chỉ để nội suy chroma lên rồi co lại;
 *   danh sách: +0 ms. (`noise` chỉ nhận mặt phẳng 8/16-bit — nguồn 10-bit bị hạ 8-bit ở khe này: nợ ghi sổ.)
 * · Phân bố GAUSS (không cờ `u`): `vf_noise.c` 8.1.2 sinh z Gauss (Marsaglia) × sức/√3, kẹp −128…127, CẮT
 *   về 0 thành số nguyên, cộng vào Y rồi `av_clip_uint8`. Cờ `t` = hạt mới mỗi khung (dịch bảng 5 120 số
 *   theo từng dòng); hạt giống mặc định 123457 ⇒ cùng clip xuất hai lần ra cùng hạt.
 * · SỨC THEO KHỔ: sức = làm tròn(lượng · 0,35 · H/1080) (≥ 1, ≤ 100). Hạt là một điểm ảnh; ở 4K, cùng sức
 *   thì hạt mịn gấp đôi khi xem vừa màn. Nhân theo H/1080 giữ độ «hạt» khi xem vừa khung như nhau ở mọi
 *   khổ — cùng lẽ Retouch quy mọi bán kính theo cạnh dài (`engine/retouch/noise.py`). Và phép ấy tự nhất
 *   quán giữa hai vế: file 4K sức 2k co về khổ xem 720p (trung bình 3 × 3 ⇒ độ lệch /3) ≈ khung xem vẽ
 *   sức 2k/3 — lớp xem thử dùng CHÍNH công thức với H = khổ xem của nó.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * XEM THỬ KHỚP THỐNG KÊ, KHÔNG KHỚP TỪNG HẠT — và nói ra như vậy
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Bộ số của `noise` (AVLFG) không chép được sang shader tới từng hạt, và cũng không cần: mắt thấy ĐỘ HẠT,
 * không thấy hạt thứ 1 234. Shader sinh CÙNG phân bố (Gauss × sức/√3, kẹp, cắt về 0, cộng vào Y 8-bit dải
 * hẹp BT.709, kẹp 0…255) từ một băm của (điểm ảnh, thời điểm khung). `khopXemThu: 'thongKe'` ⇒ gate C2 đo
 * ĐỘ LỆCH CHUẨN của hạt hai vế (±10 %), có đối chứng dương (sức ×1,5 phải trượt).
 *
 * GIÁ THẬT CỦA HẠT LÀ Ở BỘ NÉN, không ở mắt lọc (đo 24/09, testsrc2 120 khung, lượng 30): mắt lọc `noise` +0 ms/khung (đo `-f null`), nhưng file ra 1080p
 * libx264 3,9 → 42,5 MB và +80…127 ms/khung; 4K 14,7 → 250 MB, +400 ms/khung; VideoToolbox 1080p +0,5 ms,
 * 4K +27 ms. Nhiễu là entropy — bộ nén nào giữ nó cũng phải trả. Lời giải thích của núm NÓI RA điều này.
 *
 * Tham khảo: Concat `concat.film-grain/effect.toml` (AGPL-3 — chỉ đọc ý «noise cờ t», không chép; SKY chọn
 * Gauss chỉ-kênh-sáng thay cho `alls` + `u` đều cả ba kênh của nó).
 */
import type { DinhNghiaHieuUng, GiaTriHieuUng } from './kieu';
import { conDauTheoThamSo } from './kieu';

/** Sức `noise` ở mốc 1080 dòng cho lượng 100. 35 ⇒ độ lệch chuẩn ~20 mức 8-bit: hạt phim đậm; lượng 15–30 là hạt nhẹ. */
const SUC_MOC_1080 = 0.35;

/** Sức `c0s` (số nguyên 1…100 — `noise` chỉ nhận nguyên) cho khung cao `cao` px. */
export function sucHat(p: GiaTriHieuUng, cao: number): number {
  const h = Number.isFinite(cao) && cao > 0 ? cao : 1080;
  return Math.max(1, Math.min(100, Math.round((p.luong * SUC_MOC_1080 * h) / 1080)));
}

const F_HAT = `#version 300 es
precision highp float;
precision highp int;
in vec2 uv; out vec4 ra;
uniform sampler2D anh;
uniform vec2 kho;
uniform float suc, giay;
/* Băm pcg3d (Jarzynski & Olano 2020) — ba số 32-bit độc lập từ (x, y, khung). */
uvec3 bam(uvec3 v){
  v = v * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v ^= v >> 16u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  return v;
}
void main(){
  vec3 c = texture(anh, uv).rgb;
  uvec3 h = bam(uvec3(uvec2(uv * kho), uint(floor(giay * 1000.0 + 0.5))));
  /* Box–Muller: cùng phân bố Gauss với vòng Marsaglia của vf_noise.c. */
  float u1 = (float(h.x >> 8u) + 0.5) / 16777216.0;
  float u2 = float(h.y >> 8u) / 16777216.0;
  float z = sqrt(-2.0 * log(u1)) * cos(6.283185307179586 * u2);
  int n = int(clamp(z * suc / sqrt(3.0), -128.0, 127.0));
  /* Y 8-bit dải hẹp BT.709 như mặt phẳng ffmpeg nhận; chỉ Y đổi ⇒ R, G, B cùng dịch ΔY · 255/219. */
  float y = 16.0 + 219.0 * dot(c, vec3(0.2126, 0.7152, 0.0722));
  float y8 = floor(y + 0.5);
  float yMoi = clamp(y8 + float(n), 0.0, 255.0);
  ra = vec4(clamp(c + (yMoi - y) / 219.0, 0.0, 1.0), 1.0);
}`;

export const HAT_PHIM: DinhNghiaHieuUng = {
  id: 'hatPhim',
  tenConDau: 'hatPhim',
  /* Dải «hạt» (300–399) của `DAI_BAC`: lớp CUỐI — hạt bạc nằm trên mọi phép tông, kể cả tối góc. */
  bac: 300,
  nhan: 'Grain',
  giaiThich: 'Film-like grain on brightness only, new on every frame. Grain is detail the encoder has to keep, so the file gets much larger and software encoding slower. The preview matches the file in how grainy it looks, not grain for grain.',
  khopXemThu: 'thongKe',
  thamSo: [{ khoa: 'luong', nhan: 'Amount', min: 0, max: 100, macDinh: 0, buoc: 1 }],
  laIdentity: (p) => p.luong === 0,
  ffmpeg: (p, ctx) => [`[${ctx.vao}]format=pix_fmts=yuv420p|yuv422p|yuv444p,noise=c0s=${sucHat(p, ctx.cao)}:c0f=t[${ctx.ra}]`],
  xemThu: {
    ma: F_HAT,
    dong: (p, ctx) => ({ suc: sucHat(p, ctx.cao), giay: ctx.giay }),
  },
  oConDau(p) {
    return conDauTheoThamSo(this, p);
  },
};
