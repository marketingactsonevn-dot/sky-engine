/**
 * NHÓM «LÀM NÉT» khi engine có cờ `sharpenRld` (HM-RT-20) — thêm «Cách làm nét» (Chuẩn · Khử nhoè), dòng
 * trạng thái «soi 1:1» khi đang Khử nhoè, và hai thanh Ngưỡng · Khống chế quầng. Tách khỏi `ColorPanel.tsx` (file
 * lớn chung) để điểm móc bên đó chỉ là một dòng chọn nhóm — cùng lệ `TongCucBo.tsx` / `ChinhCucBo.tsx`.
 *
 * VẮNG CỜ THÌ GIẤU, không làm mờ: engine cũ `from_dict` bỏ qua khoá lạ ⇒ ba núm kéo được mà không đổi pixel (loại
 * «thanh câm»). Mặc định `usm` + 0 + 0 = hành vi cũ, trùng bit (gate engine `check:retouch:sharpen:rld` cửa 1).
 *
 * VÌ SAO CÓ DÒNG «SOI 1:1». Khử nhoè gỡ độ nhoè của ỐNG KÍNH, đo bằng điểm ảnh của ẢNH GỐC (`sharpen.sigma_rl`):
 * σ 1 px của file 45 MP là 0,2 px trên khung xem 1600 — dưới mức một lưới điểm ảnh vẽ được, engine trả nguyên
 * khung. Bản xuất thu về khổ xem cũng trông như thế (đo: `test_sharpen_rld.py` cửa 7), nên khung xem KHÔNG nói dối
 * — nhưng người dùng kéo thanh mà khung đứng im thì phải được nói vì sao và xem ở đâu: nút «1:1» của khung xem
 * dựng ô bằng đúng chuỗi của bản xuất (`/tile`). App không có khái niệm «cần 1:1» nào khác — không bịa tên mới.
 *
 * Hai thanh Bán kính / Chi tiết GIỮ nhãn, đổi lời rê chuột khi Khử nhoè: bán kính thành bề rộng vết nhoè ống kính
 * (pixel ẢNH GỐC, không phải phần khung), chi tiết thành số lượt giải chập (10…50). Cùng `path` ⇒ một nguồn sự thật.
 */
import { useT } from '../../lib/i18n';
import type { GroupDef, RowDef } from './Group';

const METHOD_ROW: RowDef = {
  kind: 'choice',
  label: 'Sharpen Method',
  path: 'sharpen.method',
  default: 'usm',
  info: 'Standard draws a contrast rim along every edge, sized as a share of the frame — the method every earlier edit uses. Deconvolution undoes the blur of the lens itself, measured in the original photo’s own pixels: lashes, brows, lace and rings come back crisp with a thinner halo. That blur is far smaller than one preview pixel, so the preview barely changes — judge it at 1:1.',
  options: [
    { value: 'usm', label: 'Standard', title: 'The method every earlier edit uses' },
    { value: 'rld', label: 'Deconvolution', title: 'Undoes lens blur — judge it at 1:1' },
  ],
};

function Soi11() {
  const t = useT();
  return (
    <p className="text-caption text-ink-soft" data-lam-net-soi="1:1">
      {t('Works on the original’s own pixels — check it at 1:1.')}
    </p>
  );
}

const SOI_ROW: RowDef = { kind: 'custom', id: 'lam-net-soi-11', render: () => <Soi11 /> };

const THRESHOLD_ROW: RowDef = {
  kind: 'slider',
  label: 'Threshold',
  path: 'sharpen.threshold',
  polarity: 'unipolar',
  default: 0,
  title: 'Leaves the faintest detail alone — sensor noise, fine skin texture',
  info: 'Detail weaker than this level is not sharpened at all; just above it, sharpening fades in gradually so there is no hard boundary. Use it when sharpening makes skin look gritty or lifts noise in dark areas. 0 is off.',
};

const HALO_ROW: RowDef = {
  kind: 'slider',
  label: 'Halo Control',
  path: 'sharpen.halo',
  polarity: 'unipolar',
  default: 0,
  title: 'Keeps edges from overshooting into bright or dark rims',
  info: 'After sharpening, no pixel may end up brighter than the brightest, or darker than the darkest, of its neighbours before sharpening — the overshoot that shows as a white rim around dark hair is cut back by this share. Edges stay just as steep; fine texture gets a little less punch. Standard method only: on Deconvolution it would undo exactly what deconvolution restores.',
  disabledWhen: (get) => get('sharpen.method') === 'rld',
};

/** Lời rê chuột của hai thanh cũ khi Khử nhoè — cùng `path`, cùng dải, chỉ khác nghĩa đơn vị. */
const TITLE_RL: Readonly<Record<string, string>> = {
  'sharpen.radius': 'Width of the lens blur to undo, in pixels of the original photo',
  'sharpen.detail': 'More passes recover finer detail and take longer to export',
};

function bienThe(nhom: GroupDef, rl: boolean): GroupDef {
  const cu = nhom.rows.map((row) =>
    rl && row.kind === 'slider' && TITLE_RL[row.path] ? { ...row, title: TITLE_RL[row.path] } : row,
  );
  return { ...nhom, rows: [METHOD_ROW, ...(rl ? [SOI_ROW] : []), ...cu, THRESHOLD_ROW, HALO_ROW] };
}

const DEM = new WeakMap<readonly GroupDef[], readonly [readonly GroupDef[], readonly GroupDef[]]>();

/**
 * Bộ nhóm Chi tiết (Làm nét · Khử nhiễu · Hạt) khi engine có cờ `sharpenRld`. `rl` = đang chọn Khử nhoè. Dựng MỘT
 * lần cho mỗi bộ vào (hai biến thể) — không dựng lại mỗi lượt render, và cùng `id` nhóm nên đổi cách không đóng
 * nhóm đang mở.
 */
export function nhomChiTietLamNet(groups: readonly GroupDef[], rl: boolean): readonly GroupDef[] {
  let hai = DEM.get(groups);
  if (!hai) {
    const dung = (r: boolean) => groups.map((g) => (g.id === 'sharpen' ? bienThe(g, r) : g));
    hai = [dung(false), dung(true)] as const;
    DEM.set(groups, hai);
  }
  return hai[rl ? 1 : 0];
}
