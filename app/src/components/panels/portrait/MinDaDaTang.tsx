/**
 * NHÓM «SKIN RETOUCHING» khi engine có cờ `skinCbdl` (HM-RT-21, 24/09) — thêm hàng «Cách làm mịn» (Tách tần số ·
 * Đa tầng) đầu nhóm. Chọn «Đa tầng» thì thanh chính (`skin.freq_sep`, CÙNG đường — một nguồn sự thật) đổi nhãn
 * thành «Làm mịn đa tầng» và hai thanh con High/Low Frequency (chỉ tách tần số đọc) nhường chỗ cho ba thanh cặp
 * tầng của `engine/retouch/cbdl.py`. Tách khỏi `PortraitPanel.tsx` (file lớn chung) để điểm móc bên đó chỉ là một
 * dòng chọn nhóm — cùng lệ `LamNetRld.tsx` của tab Màu.
 *
 * VẮNG CỜ THÌ GIẤU, không làm mờ: engine cũ `from_dict` bỏ qua khoá lạ ⇒ chọn «Đa tầng» mà ảnh vẫn tách tần số
 * (loại «nút câm»). Mặc định `freqsep` = hành vi cũ, trùng bit (gate `check:retouch:cbdl` cửa 1).
 *
 * CÙNG SỐ KHÔNG CÙNG ĐỘ MỊN — và không cố ép cho cùng. Đo 24/09 (`engine/bench/do_cbdl.py`, thước DoG độc lập):
 * ép tháp khớp tách tần số theo độ giảm đốm thì trần của nó chỉ còn ≈ 0,23 và mảng loang cỡ 4–8 mm gần như không
 * đổi — tức vứt đúng phần tách tần số không làm được. Nên lời «?» nói thẳng hai cách khác nhau ở đâu.
 */
import type { GroupDef, RowDef, SliderRowDef } from '../Group';

const METHOD_ROW: RowDef = {
  kind: 'choice',
  label: 'Smoothing Method',
  path: 'skin.smooth_method',
  default: 'freqsep',
  info: 'Frequency Separation splits skin into colour and texture at one size and smooths the colour layer — the method every earlier edit uses. Multi-scale splits it into six sizes instead: pores and fine texture stay untouched, blotches and small marks are evened out, and a separate slider handles broad uneven patches. Strong edges such as the nose, cheek contour and jaw line are kept. The two methods reach different sizes, so the same number does not look the same — set the slider again after switching.',
  options: [
    { value: 'freqsep', label: 'Frequency Separation', title: 'The method every earlier edit uses' },
    { value: 'cbdl', label: 'Multi-scale', title: 'Keeps pores, evens out blotches and patches separately' },
  ],
};

const NEST_CBDL: SliderRowDef[] = [
  {
    kind: 'slider',
    label: 'Fine Texture',
    path: 'skin.cbdl_fine',
    polarity: 'unipolar',
    default: 0,
    title: 'Pores, peach fuzz and fine skin texture — 0 keeps them exactly',
  },
  {
    kind: 'slider',
    label: 'Blotches',
    path: 'skin.cbdl_mid',
    polarity: 'unipolar',
    default: 70,
    title: 'Small marks, old acne marks and patches a few millimetres across',
  },
  {
    kind: 'slider',
    label: 'Broad Unevenness',
    path: 'skin.cbdl_coarse',
    polarity: 'unipolar',
    default: 30,
    title: 'Larger uneven patches of colour — face shape and shading are never flattened',
  },
];

function bienThe(nhom: GroupDef, cbdl: boolean): GroupDef {
  const rows = nhom.rows.map((row) =>
    cbdl && row.kind === 'slider' && row.path === 'skin.freq_sep'
      ? { ...row, label: 'Multi-scale Smoothing', nest: NEST_CBDL }
      : row,
  );
  return { ...nhom, rows: [METHOD_ROW, ...rows] };
}

const DEM = new WeakMap<readonly GroupDef[], readonly [readonly GroupDef[], readonly GroupDef[]]>();

/**
 * Bộ nhóm chân dung khi engine có cờ `skinCbdl`. `cbdl` = đang chọn «Đa tầng». Dựng MỘT lần cho mỗi bộ vào (hai
 * biến thể) — không dựng lại mỗi lượt render, và cùng `id` nhóm nên đổi phương pháp không đóng nhóm đang mở.
 */
export function nhomMinDaDaTang(groups: readonly GroupDef[], cbdl: boolean): readonly GroupDef[] {
  let hai = DEM.get(groups);
  if (!hai) {
    const dung = (c: boolean) => groups.map((g) => (g.id === 'skin' ? bienThe(g, c) : g));
    hai = [dung(false), dung(true)] as const;
    DEM.set(groups, hai);
  }
  return hai[cbdl ? 1 : 0];
}
