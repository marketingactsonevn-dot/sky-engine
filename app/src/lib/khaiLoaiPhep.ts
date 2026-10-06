/**
 * BẢN KHAI «LOẠI PHÉP» CỦA CHUỖI MÀU — FILE SINH, ĐỪNG SỬA TAY (HM-RT-25).
 *
 * Nguồn: `metadata=khai(...)` trên từng trường trong `engine/retouch/params.py` + chữ ký `color.apply`
 * (luật và từ vựng ở đầu `engine/retouch/khai_loai.py`). Sinh lại sau khi đổi trường một nhóm chuỗi màu:
 *
 *     cd app && ../engine/.venv/bin/python scripts/retouch/gen-khai-loai.py
 *
 * `npm run check:retouch:khai-loai` đỏ khi file này lệch nguồn. Người đọc: `lutKeo.laNhomMauLut` — chỉ trường
 * khai `diem` được đi đường khối LUT khi nó đổi; trường KHÔNG có ở đây (engine thêm mà chưa sinh lại) bị coi
 * như không gian: cú kéo đi khung nét — chậm, không bao giờ sai.
 */
export type LoaiPhep = 'diem' | 'khong_gian';

/** Nhóm của chuỗi màu (thứ tự chữ ký `color.apply`) → trường cấp 1 → loại phép. Nhóm lồng (dải HSL,
 *  bánh xe grading…) là `diem` khi MỌI trường lá của nó `diem`. */
export const KHAI_CHUOI_MAU: Readonly<Record<string, Readonly<Record<string, LoaiPhep>>>> = {
  color: {
    temperature: 'diem',
    tint: 'diem',
    exposure: 'diem',
    brilliance: 'khong_gian',
    contrast: 'diem',
    highlights: 'diem',
    shadows: 'diem',
    whites: 'diem',
    blacks: 'diem',
    texture: 'khong_gian',
    clarity: 'khong_gian',
    dehaze: 'khong_gian',
    vibrance: 'diem',
    saturation: 'diem',
    lut_path: 'diem',
    lut_amount: 'diem',
    saturation_skin_protect: 'diem',
    lut_stage: 'diem',
    local_highlights: 'khong_gian',
    local_shadows: 'khong_gian',
    toneeq_m8: 'khong_gian',
    toneeq_m6: 'khong_gian',
    toneeq_m4: 'khong_gian',
    toneeq_m2: 'khong_gian',
    toneeq_0: 'khong_gian',
  },
  levels: {
    in_black: 'diem',
    in_white: 'diem',
    gamma: 'diem',
    out_black: 'diem',
    out_white: 'diem',
    channel: 'diem',
    r: 'diem',
    g: 'diem',
    b: 'diem',
  },
  curve: {
    rgb: 'diem',
    r: 'diem',
    g: 'diem',
    b: 'diem',
    para_highlights: 'diem',
    para_lights: 'diem',
    para_darks: 'diem',
    para_shadows: 'diem',
    split_shadow: 'diem',
    split_mid: 'diem',
    split_highlight: 'diem',
    mode: 'diem',
  },
  hsl: {
    red: 'diem',
    orange: 'diem',
    yellow: 'diem',
    green: 'diem',
    aqua: 'diem',
    blue: 'diem',
    purple: 'diem',
    magenta: 'diem',
  },
  selective: {
    reds: 'diem',
    yellows: 'diem',
    greens: 'diem',
    cyans: 'diem',
    blues: 'diem',
    magentas: 'diem',
    whites: 'diem',
    neutrals: 'diem',
    blacks: 'diem',
    mode: 'diem',
  },
  grading: {
    shadows: 'diem',
    midtones: 'diem',
    highlights: 'diem',
    master: 'diem',
    blending: 'diem',
    balance: 'diem',
  },
  calibration: {
    shadow_tint: 'diem',
    red_hue: 'diem',
    red_sat: 'diem',
    green_hue: 'diem',
    green_sat: 'diem',
    blue_hue: 'diem',
    blue_sat: 'diem',
  },
};
