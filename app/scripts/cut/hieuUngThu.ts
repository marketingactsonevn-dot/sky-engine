/**
 * HIỆU ỨNG THỬ của khung hiệu ứng video mới (HM-KT-07 Pha A) — KHÔNG vào app.
 *
 * App hôm nay chưa đăng ký hiệu ứng thật nào (`HIEU_UNG_CO_SAN` rỗng tới HM-FC-12), nên mọi đường của
 * khung — bộ đọc dự án, con dấu ô 23, `segmentNeedsReencode`, `resolveClipAddIns`, `planAddIns`, lớp xem
 * thử — sẽ không bao giờ chạy trong gate nếu không có một hiệu ứng để đi. File này là hiệu ứng ấy, và
 * cũng là MẪU ĐỦ PHẦN cho người viết hiệu ứng thật: mọi trường của `DinhNghiaHieuUng`, một bảng tra cho
 * shader, một nhãn trung gian đi qua `ctx.nhan`, con dấu theo tham số, identity ở mặc định.
 *
 * Gate nào cần thì gọi `dangKyHieuUng(HIEU_UNG_THU)`: `check:cut:hieuung`, `check:cut:condau` (khối O cần
 * một giá trị khác gốc thật cho trường `hieuUng`), `check:cut:xemthu:khop` (cả người lái lẫn trang đo).
 *
 * CÔNG THỨC: `lutrgb` với `val·K ± O` trên cả ba kênh — phép tính của ffmpeg nằm trọn trong một bảng 256
 * mức (`vf_lut.c`: `av_expr_eval` double rồi `av_clip((int)res, 0, 255)`, `(int)` là cắt về 0), nên
 * shader tra CHÍNH bảng ấy dựng bằng JS double ⇒ khớp từng mức; phép đo chỉ còn đo phép đổi YCbCr → RGB
 * trước nó (như mọi ca LUT của C2). Mắt `null` sau `lutrgb` không đổi pixel — nó chỉ bắt khung đi qua
 * một nhãn trung gian để gate soi được tiền tố `hu<lần>_<i>_…`.
 */
import type { DinhNghiaHieuUng, GiaTriHieuUng, NguCanhFfmpeg } from '../../src/cut/hieuUng';
import { conDauTheoThamSo } from '../../src/cut/hieuUng';

/** Hệ số và độ nâng ĐÚNG như argv viết (qua `so` = `num`), để bảng JS và `av_expr_eval` nhận cùng số. */
function heSo(p: GiaTriHieuUng, so: (v: number) => string): { k: number; o: number; bieuThuc: string } {
  const kChu = so(p.heSo / 100);
  const oChu = so(Math.abs(p.nang));
  const bieuThuc = `val*${kChu}${p.nang < 0 ? '-' : '+'}${oChu}`;
  return { k: Number(kChu), o: (p.nang < 0 ? -1 : 1) * Number(oChu), bieuThuc };
}

/** Bảng 256 mức của `lutrgb` — CHÍNH phép của `vf_lut.c` (double, cắt về 0, kẹp 0…255). */
export function bangLutRgbThu(p: GiaTriHieuUng, so: (v: number) => string): Uint8Array {
  const { k, o } = heSo(p, so);
  const bang = new Uint8Array(256);
  for (let v = 0; v < 256; v++) bang[v] = Math.max(0, Math.min(255, Math.trunc(v * k + o)));
  return bang;
}

const F_THU = `#version 300 es
precision highp float;
precision highp int;
precision highp usampler2D;
in vec2 uv; out vec4 ra;
uniform sampler2D anh;
uniform usampler2D bang;
float tra(float c) { return float(texelFetch(bang, ivec2(int(floor(c * 255.0 + 0.5)), 0), 0).r) / 255.0; }
void main(){
  vec3 c = texture(anh, uv).rgb;
  ra = vec4(tra(c.r), tra(c.g), tra(c.b), 1.0);
}`;

export const HIEU_UNG_THU: DinhNghiaHieuUng = {
  id: 'thuNghiem',
  tenConDau: 'thuNghiem',
  bac: 250,
  nhan: 'Test effect',
  thamSo: [
    { khoa: 'heSo', nhan: 'Gain', min: 50, max: 150, macDinh: 100, buoc: 1 },
    { khoa: 'nang', nhan: 'Lift', min: -50, max: 50, macDinh: 0, buoc: 1, haiCuc: true },
  ],
  laIdentity: (p) => p.heSo === 100 && p.nang === 0,
  ffmpeg: (p: GiaTriHieuUng, ctx: NguCanhFfmpeg) => {
    const { bieuThuc } = heSo(p, ctx.so);
    const giua = ctx.nhan('lut');
    return [`[${ctx.vao}]lutrgb=r='${bieuThuc}':g='${bieuThuc}':b='${bieuThuc}'[${giua}]`, `[${giua}]null[${ctx.ra}]`];
  },
  xemThu: {
    ma: F_THU,
    dong: () => ({}),
    bang: (p, ctx) => ({ rong: 256, cao: 1, du: bangLutRgbThu(p, ctx.so) }),
    khoaBang: (p) => `${p.heSo}/${p.nang}`,
  },
  oConDau(p) {
    return conDauTheoThamSo(this, p);
  },
};
