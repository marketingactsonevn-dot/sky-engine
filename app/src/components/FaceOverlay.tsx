/**
 * KHUNG MẶT VẼ ĐÈ — để người dùng TỰ KIỂM được máy đã bắt đúng khuôn mặt hay chưa.
 *
 * =============================================================================================
 * VÌ SAO CÓ FILE NÀY
 * =============================================================================================
 * Trước đây engine chỉ trả về ẢNH. Khi một thanh bóp mặt cho kết quả lạ, người dùng không có
 * cách nào phân biệt hai nguyên nhân hoàn toàn khác nhau:
 *
 *      "máy dò sai khuôn mặt"        →  phải sửa bước dò
 *      "dò đúng nhưng bóp sai chỗ"   →  phải sửa bước bóp
 *
 * Không phân biệt được thì mọi phản hồi đều thành "AI không bắt được khung mặt", và người sửa
 * sẽ đi tìm ở sai tầng. Đo được trên repo này: bước dò HOÀN TOÀN đúng (478 điểm, khớp mặt), còn
 * bước bóp thì chỉ dùng 87 điểm chọn theo bước nhảy chỉ số.
 *
 * =============================================================================================
 * VÌ SAO FILE NÀY GIỮ BẢNG MÀU, CHỨ KHÔNG PHẢI MỖI CHỖ TỰ TÔ
 * =============================================================================================
 * Yêu cầu tường minh của người dùng: "Legend màu phải được sinh từ cùng constants mà component
 * đang dùng, không viết mô tả màu thủ công để tránh legend không khớp hình."
 *
 * Cách rẻ tiền là đặt một bảng hằng số rồi DẶN NHAU cùng đọc nó. Cách đó hỏng ngay lần đầu có
 * người thêm một nét mới: nét vẽ ra thì có, dòng chú thích thì quên. Nên ở đây đi xa hơn một
 * bước — legend và hình dùng CHUNG MỘT HÀM VẼ:
 *
 *      strokeAttrs(mark, opts)   →  thuộc tính SVG của MỌI nét (hình lẫn ô mẫu trong legend)
 *      pointMark(mark, x, y)     →  JSX của MỌI chấm/ô vuông/dấu cộng/vòng tròn
 *
 * Ô mẫu của hàng công tắc (`OverlaySwatch.tsx`) không biết `#00e576` là gì; nó gọi đúng hai hàm
 * trên với cùng bản ghi `OverlayMark`. Muốn legend lệch với hình thì phải sửa hàm vẽ để nó trả về hai kết quả khác
 * nhau cho cùng một đầu vào — tức là phải cố ý, không phải quên.
 *
 * Hệ quả thứ hai, cũng quan trọng như thế: mỗi thứ VẼ RA đều là một hàng trong `OVERLAY_MARKS`.
 * Hàng công tắc của `OverlayControls` duyệt chính mảng đó (`marksOfLayer`). Một nét không có
 * trong bảng thì không vẽ được, nên không thể có nét nào trên hình mà ô mẫu không giải thích.
 *
 * ĐÁNH ĐỔI ĐÃ BIẾT: file này xuất cả component lẫn hằng số, nên React Fast Refresh nạp lại toàn
 * bộ module khi sửa — mất state của app. Chấp nhận: tách bảng ra file riêng thì lại mở đúng cái
 * cửa mà yêu cầu ở trên muốn đóng (hai nguồn sự thật), và ba file lớp phủ này thuộc về nhau.
 *
 * =============================================================================================
 * MÀU LẤY TỪ ĐÂU
 * =============================================================================================
 * PHẦN KHUNG (panel, nhãn, công tắc) dùng design token của app: `bg-surface`, `text-ink-soft`,
 * `rounded-card`… — xem `src/index.css`. Không bịa token mới.
 *
 * PHẦN NÉT VẼ ĐÈ KHÔNG dùng token, và đó là quyết định chứ không phải lười. Token màu của app
 * chỉ có năm tông (brand / ink / ok / warn / danger), chỉnh cho chữ trên nền TRẮNG. Lớp phủ này
 * nằm trên ẢNH BẤT KỲ — `--color-brand` #1570EF đặt lên tóc đen là mất hút, và mười sáu loại
 * nét thì năm tông không đủ để phân biệt. Nên có một bảng màu riêng cho lớp phủ, với hai ràng
 * buộc: khác nhau rõ về ĐỘ SÁNG (phân biệt được cả khi in đen trắng) và không trùng tông da /
 * tông tóc nâu-đen của ảnh chân dung.
 *
 * BỐN MÀU CONTOUR CHÉP NGUYÊN TỪ ENGINE — `retouch/contour.py::CONTOUR_COLORS_RGB`. Ảnh gỡ lỗi
 * do `contour.render()` xuất ra và lớp phủ này phải cùng màu, nếu không thì đối chiếu hai thứ đó
 * là tự đánh lừa mình. Giá trị tại thời điểm chép:
 *
 *      anatomical_oval  (255, 196,   0)  #FFC400   hổ phách
 *      visible_skin     (  0, 229, 118)  #00E576   lục
 *      hairline         (  0, 176, 255)  #00B0FF   lam
 *      estimated_full   ( 34, 211, 238)  #22D3EE   cyan, khung mặt skin-aware
 *
 * Đổi màu bên Python thì phải đổi ở đây. Không có cách nào bắt TypeScript kiểm được điều đó —
 * ranh giới ngôn ngữ — nên nó được ghi ra thành lời ở đúng chỗ người sửa sẽ nhìn.
 */
import React, { useMemo } from 'react';
import type { FaceGeometry, LandmarkFace } from '../lib/api';
import {
  FACEMESH_FEATURES,
  FACEMESH_IRISES,
  FACEMESH_TESSELATION,
} from '../lib/facemeshConnections';
import type { FacemeshEdge } from '../lib/facemeshConnections';
import { KEY_MESH_EDGES, KEY_OUTLINE_IDS, KEY_POINTS, KEY_SKELETON } from '../lib/keyframeTable';
/* BẢNG CÔNG TẮC — dời sang `lib/overlayLayers.ts` ngày 26/08 để `store/useStore.ts` thôi phải
   import ngược từ `store/` sang `components/`. Dữ liệu y nguyên, xem đầu file đó. */
import { OVERLAY_LAYERS, OVERLAY_LAYERS_OFF } from '../lib/overlayLayers';
import type { OverlayLayerId, OverlayLayers } from '../lib/overlayLayers';

/* ══════════════════════════════════════════════════════════════════════════════════════════
   DỮ LIỆU CONTOUR — gương của `retouch/contour.py::Contour.as_dict()`
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/** Bốn loại đường của `contour.py`. Chuỗi PHẢI khớp `contour.KINDS`, test và server dựa vào nó. */
export type ContourKind = 'anatomical_oval' | 'visible_skin' | 'hairline' | 'estimated_full';

/**
 * Một CUNG liên tục cùng loại mép. Khớp `Segment` trong `contour.py`.
 *
 * `start`/`end` là chỉ số đỉnh, nửa mở, CÓ THỂ VÒNG QUA 0 — dùng `segmentIndices()`, đừng tự
 * cắt lát. Bản JSON KHÔNG mang `n_points`; số đỉnh lấy từ `points.length` của đường mẹ.
 */
export interface ContourSegmentJson {
  edge: string;
  start: number;
  end: number;
  /** true = ĐO ĐƯỢC từ ảnh · false = ƯỚC LƯỢNG → vẽ nét đứt. */
  visible: boolean;
  confidence: number;
  side: string;
}

/** Khớp `Contour.as_dict(shape=(h, w))` — `points` đã chuẩn hoá 0..1 theo khổ ảnh xem trước. */
export interface ContourJson {
  kind: ContourKind;
  /** Câu giải thích do engine gắn kèm (`contour.KIND_DOC`). Legend ưu tiên câu này nếu có. */
  note?: string;
  closed: boolean;
  points: number[][];
  theta?: number[];
  radius_ipd?: number[];
  confidence: number[];
  visible: boolean[];
  edge?: string[];
  segments: ContourSegmentJson[];
  mean_confidence?: number;
  visible_fraction?: number;
}

/** Khớp `ContourSet.as_dict()`. `hairline` là NHIỀU đoạn MỞ, không phải một vòng kín. */
export interface ContourSetJson {
  /**
   * ENGINE BÁO HỎNG. Có trường này thì KHÔNG có trường contour nào khác — đừng đọc chúng.
   *
   * Trước đây engine trả thẳng `null` khi khối contour ném lỗi, và `null` không phân biệt được
   * "máy thiếu model" với "một hàm vừa có bug"; lớp cam thì lặng lẽ rơi về `anatomical_oval` nên
   * bug hiện ra y hệt "lỗi cũ quay lại". Giờ engine nói ra tên lỗi (pipeline.landmark_overlay),
   * và khối vẽ dưới kiểm trường này TRƯỚC khi đụng vào dữ liệu.
   */
  error?: string;
  /** Mất ĐÚNG lớp khung (keyframe) — phần lõi bên dưới vẫn dùng được bình thường. */
  key_frame_error?: string;
  /** Mất ĐÚNG bản đồ 30 vùng — phần lõi và lớp khung vẫn dùng được bình thường. */
  face_regions_error?: string;
  anatomical_oval: ContourJson;
  visible_skin: ContourJson;
  hairline: ContourJson[];
  estimated_full: ContourJson;
  /** Đường bao NGOÀI CÙNG — max(oval giải phẫu, khung ước lượng), làm trơn; LUÔN ôm trọn mặt
   *  ở mọi tư thế. Optional vì engine cũ chưa trả — lúc đó lớp cam rơi về anatomical_oval. */
  face_boundary?: ContourJson;
  /**
   * VIỀN MẶT CHIẾU — nguồn DUY NHẤT được phép vẽ vòng quanh mặt (luật `keyframe.py`).
   *
   * `outline`  36 neo, thứ tự khớp KEY_OUTLINE_IDS (= thứ tự VÒNG của FACEMESH_FACE_OVAL),
   *            nên mọi lớp thay thẳng toạ độ theo id mà topology vẫn là bảng chính thức.
   * `ring`     VÀNH MỞ RỘNG: vòng bao DÀY đi đúng trên `face_boundary`, neo tại 36 điểm trên.
   *            Nối thẳng 36 neo là đa giác 36 cạnh và dây cung của nó cắt vào trong mặt —
   *            đo được tới 0.22·IPD ở `demo_train_48`. Optional vì engine cũ chưa trả.
   */
  key_frame?: {
    outline_ids: number[];
    outline: number[][];
    ring?: number[][];
    ring_anchors?: number[];
  };
  /**
   * Bản đồ 30 vùng mặt (`faceregions.py`) — 3 nhóm: khung · bộ phận · vùng da. Toạ độ đa giác
   * đã chuẩn hoá theo ảnh RENDER (đi qua đúng đường `nrm` của payload, xem pipeline.py).
   */
  face_regions?: {
    regions: Record<
      string,
      { group: 'khung' | 'bo_phan' | 'vung_da'; polygon: number[][]; closed?: boolean; desc?: string }
    >;
  };
  ipd_px?: number;
  face_width_px?: number;
  near_side?: string;
  sources?: string[];
  quality?: Record<string, unknown>;
}

/**
 * Chỉ số đỉnh của một cung, đã giải quyết trường hợp vòng qua điểm nối.
 *
 * Bản dịch nguyên văn của `Segment.indices()`. Chỗ dễ sai: `end == start` KHÔNG phải cung rỗng
 * mà là cung trọn vòng — nên `% n || n`, đúng như Python.
 */
export function segmentIndices(seg: ContourSegmentJson, n: number): number[] {
  if (n <= 0) return [];
  const k = (((seg.end - seg.start) % n) + n) % n || n;
  const out: number[] = [];
  for (let i = 0; i < k; i += 1) out.push((((seg.start + i) % n) + n) % n);
  return out;
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   BẢNG NÉT — NGUỒN SỰ THẬT DUY NHẤT CHO CẢ HÌNH LẪN LEGEND
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * Hình dạng của một dấu. Legend và lớp phủ vẽ CÙNG glyph này qua cùng một hàm.
 *
 *   'stroke'  đường / đa giác / hình chữ nhật — mọi thứ chỉ có nét viền
 *   'dot'     chấm tròn đặc
 *   'square'  ô vuông rỗng
 *   'cross'   dấu cộng
 *   'ring'    vòng tròn rỗng (mống mắt, bán kính ảnh hưởng của slider)
 */
export type GlyphKind = 'stroke' | 'dot' | 'square' | 'cross' | 'ring';

export type OverlayMarkId =
  | ContourKind
  | 'key_skeleton'
  | 'key_points'
  | 'key_mesh'
  | 'fr_khung'
  | 'fr_bo_phan'
  | 'fr_vung_da'
  | 'key_mesh_rim'
  | 'mesh_points'
  | 'fm_features'
  | 'fm_rim'
  | 'tesselation'
  | 'iris'
  | 'bbox'
  | 'seg_hair'
  | 'seg_body'
  | 'moving'
  | 'support'
  | 'anchors'
  | 'slider_zone'
  | 'slider_points'
  | 'slider_dead';

export interface OverlayMark {
  id: OverlayMarkId;
  /**
   * Công tắc điều khiển dấu này. `'slider'` = luôn vẽ khi có thanh trượt đang chạm, không có
   * công tắc — tắt nó đi thì chế độ "thanh này bóp vào đâu" mất luôn ý nghĩa.
   */
  layer: OverlayLayerId | 'slider';
  label: string;
  hint: string;
  /** MÀU. Đây là chỗ DUY NHẤT một màu của lớp phủ được viết ra. */
  color: string;
  glyph: GlyphKind;
  /** Bề rộng nét, tính bằng PIXEL MÀN HÌNH (mọi nét đều `non-scaling-stroke`). */
  width: number;
  /** Bán kính / nửa cạnh của glyph điểm, pixel màn hình. */
  size?: number;
  /** `strokeDasharray` của biến thể THƯỜNG. Có giá trị = dấu này vốn đã là nét đứt. */
  dash?: string;
  /**
   * `strokeDasharray` của phần ƯỚC LƯỢNG. CHỈ dấu nào có trường này mới được vẽ đứt khi
   * `segment.visible === false` — nên legend chỉ cần hiện ô mẫu "liền | đứt" cho đúng những dấu
   * có trường này, và không thể có nét đứt nào trên hình mà legend không nói tới.
   */
  dashEstimated?: string;
  /** Độ mờ nền của dấu, TRƯỚC khi nhân với confidence. */
  opacity?: number;
  /** Màu tô bên trong (chỉ glyph 'dot'), và viền tương phản cho chấm nằm trên ảnh sáng. */
  outline?: string;
}

/**
 * MƯỜI SÁU DẤU. Mỗi thứ vẽ ra màn hình là một hàng ở đây và chỉ một hàng.
 *
 * Bốn hàng đầu là bốn màu chép từ `contour.py` (xem đầu file). Các hàng còn lại giữ nguyên
 * giá trị đang chạy của lớp phủ cũ, chỉ đổi từ class Tailwind sang hex: một class như
 * `stroke-cyan-300` không đọc được từ JS, nên legend không thể sinh ra ô mẫu từ nó — mà "legend
 * sinh từ chính bảng mà hình đang dùng" chính là yêu cầu của file này.
 *
 * LỚP MESH VẼ THEO BẢNG CẠNH CHÍNH THỨC (`facemeshConnections.ts`, trích từ package
 * mediapipe của engine), KHÔNG tự nối điểm theo chỉ số nữa. Bản trước nối `f.contours`
 * (bảng giải phẫu của `anatomy.CONTOURS`) và `f.regions` thành polyline — hai nguồn đó
 * cho các đường zigzag chéo qua mặt vì thứ tự đỉnh không phải thứ tự hình học của mọi
 * nhóm, và người dùng đọc mớ đó là "máy dò sai". Ba dấu `fm_*`/`tesselation` thay thế:
 * mỗi CẠNH của bảng chuẩn là một đoạn thẳng riêng, đúng như MediaPipe công bố.
 */
export const OVERLAY_MARKS: readonly OverlayMark[] = [
  {
    id: 'anatomical_oval',
    layer: 'anatomical_oval',
    label: 'Anatomical oval',
    hint: 'Cấu trúc giải phẫu — KHÔNG phải biên da nhìn thấy.',
    color: '#ffc400',
    glyph: 'stroke',
    width: 2,
  },
  {
    id: 'visible_skin',
    layer: 'visible_skin',
    label: 'Visible skin boundary',
    hint: 'Biên da đo được. Đường duy nhất dùng để kiểm mask.',
    color: '#00e576',
    glyph: 'stroke',
    width: 1.5,
  },
  {
    id: 'hairline',
    layer: 'hairline',
    label: 'Hairline',
    hint: 'Giao da × tóc. Nhiều đoạn MỞ, không phải vòng kín.',
    color: '#00b0ff',
    glyph: 'stroke',
    width: 2.5,
  },
  {
    id: 'estimated_full',
    layer: 'estimated_full',
    label: 'Face frame (skin-aware)',
    hint: 'Nét liền = đo được · nét đứt = ước lượng.',
    color: '#22d3ee',
    glyph: 'stroke',
    width: 3.5,
    dashEstimated: '6 5',
  },
  {
    id: 'mesh_points',
    layer: 'mesh',
    label: '478 mesh points',
    hint: 'Để thấy mật độ và độ phủ, không phải để đọc từng điểm.',
    color: '#67e8f9',
    glyph: 'dot',
    width: 0,
    size: 1,
    opacity: 0.5,
  },
  {
    id: 'fm_features',
    layer: 'mesh',
    label: 'Feature contours (FACEMESH)',
    hint: 'Mắt, mày, môi, mũi — vẽ đúng từng cạnh của bảng FACEMESH chính thức (16+8 mỗi mắt/mày, 40 môi, 25 mũi), không phải đa giác tự nối.',
    color: '#6ee7b7',
    glyph: 'stroke',
    width: 1,
  },
  /* `fm_oval` (vòng oval THÔ) và `fm_spoke` (nan nối thô → đã chiếu) ĐÃ GỠ 31/07 chiều theo
     lệnh Đại ca. Chúng là dụng cụ chẩn đoán của lần sửa vành mở rộng: vẽ ra chính cái sai để
     đối chiếu. Sai sửa xong thì hai mục này chỉ còn là hai dòng chú giải cho thứ không ai
     muốn nhìn — và luật đầu `retouch/keyframe.py` vốn cấm hiển thị vòng oval thô.
     Độ thụt vẫn đo được bằng máy: `test_landmark_coverage.py --only bang`. */
  {
    id: 'fm_rim',
    layer: 'mesh',
    label: 'Vành mở rộng (ra tới đường bao)',
    hint: 'Vòng bao THẬT của lớp 1: 36 id FACEMESH_FACE_OVAL đã CHIẾU lên `face_boundary`, cung giữa hai neo đi theo chính đường bao đo được. Hụt 0.000·IPD trên cả 16 ảnh demo.',
    color: '#fb923c',
    glyph: 'stroke',
    width: 2.5,
  },
  {
    id: 'key_skeleton',
    layer: 'key_skeleton',
    label: 'Key skeleton',
    hint: 'Đường bộ phận của lớp KHUNG 160 điểm; viền mặt đã chiếu lên đường bao.',
    color: '#34d399',
    glyph: 'stroke',
    width: 2,
  },
  {
    id: 'key_points',
    layer: 'key_skeleton',
    label: 'Key points (160)',
    hint: 'Điểm quan trọng — id chính thức MediaPipe, đủ nguyên đỉnh, không rút thưa.',
    color: '#ffffff',
    glyph: 'dot',
    width: 0,
    size: 2,
    outline: '#1f2937',
  },
  {
    /* MÀU PHẢI KHÁC `key_skeleton`. Hai lớp từng dùng chung #34d399, nên bật riêng lớp này rồi
       không thấy vòng quanh mặt thì nó đọc ra như "cùng một lớp bị mất viền" — đúng cách báo
       lỗi đã nhận được. Tách màu để hai công tắc nói được hai câu khác nhau. */
    id: 'key_mesh',
    layer: 'key_mesh',
    label: 'Key part mesh',
    hint: 'Lưới nội-bộ-phận cố định, đối xứng theo bảng id (234 cạnh).',
    color: '#a78bfa',
    glyph: 'stroke',
    width: 1,
    opacity: 0.7,
  },
  {
    id: 'key_mesh_rim',
    layer: 'key_mesh',
    label: 'Vành mở rộng (part mesh)',
    hint: 'Vòng bao của lớp KHUNG — cùng một `key_frame.ring` với lớp 1, nên hai lớp không thể lệch nhau trên màn hình. 36 cạnh oval trong bảng cũng vẽ ở toạ độ đã chiếu.',
    color: '#c4b5fd',
    glyph: 'stroke',
    width: 2.5,
  },
  {
    id: 'fr_khung',
    layer: 'face_regions',
    label: 'Region — khung',
    hint: 'Viền mặt của bản đồ vùng (face_oval + trán/cằm/thái dương theo boundary).',
    color: '#fb923c',
    glyph: 'stroke',
    width: 2,
    opacity: 0.9,
  },
  {
    id: 'fr_bo_phan',
    layer: 'face_regions',
    label: 'Region — bộ phận',
    hint: 'Mắt, mày, mống, mũi, môi — đa giác từ landmark chính thức (SKELETON lớp 2).',
    color: '#f472b6',
    glyph: 'stroke',
    width: 1.5,
    opacity: 0.9,
  },
  {
    id: 'fr_vung_da',
    layer: 'face_regions',
    label: 'Region — vùng da',
    hint: 'Má, trán, cằm, mũi-má, quầng mắt… — ellipse thống kê của masks.py, nét đứt vì là vùng ƯỚC LƯỢNG chứ không phải đường đo.',
    color: '#a3e635',
    glyph: 'stroke',
    width: 1.5,
    dash: '5 4',
    opacity: 0.8,
  },
  {
    id: 'tesselation',
    layer: 'tesselation',
    label: 'Tesselation',
    hint: '2556 cạnh lưới tam giác FACEMESH_TESSELATION, làm nền rất mờ.',
    color: '#67e8f9',
    glyph: 'stroke',
    width: 1,
    opacity: 0.16,
  },
  {
    id: 'iris',
    layer: 'mesh',
    label: 'Iris (no-deform)',
    hint: 'Cạnh FACEMESH_IRISES quanh mống mắt + vòng bán kính CẤM biến dạng: con ngươi to theo mí là dấu hiệu lộ liễu nhất của ảnh đã chỉnh.',
    color: '#fcd34d',
    glyph: 'ring',
    width: 1.25,
    size: 5,
  },
  {
    id: 'bbox',
    layer: 'bbox',
    label: 'Bounding box',
    hint: 'Chỉ trả lời "máy có thấy mặt không".',
    color: '#e879f9',
    glyph: 'stroke',
    width: 1,
    dash: '6 4',
    opacity: 0.7,
  },
  {
    id: 'seg_hair',
    layer: 'seg',
    label: 'Segmentation · hair',
    hint: 'Vùng tóc nằm ngay cạnh đường hàm — đo được 29–40% dịch chuyển của nhóm viền mặt rơi vào đây.',
    color: '#facc15',
    glyph: 'stroke',
    width: 1,
    opacity: 0.4,
  },
  {
    id: 'seg_body',
    layer: 'seg',
    label: 'Segmentation · body',
    hint: 'Các lớp tách nền còn lại. Bối cảnh, không phải chủ thể.',
    color: '#94a3b8',
    glyph: 'stroke',
    width: 1,
    opacity: 0.25,
  },

  {
    id: 'moving',
    layer: 'moving',
    label: 'Moving',
    hint: 'Điểm điều khiển đang bị dời.',
    color: '#fb7185',
    glyph: 'dot',
    width: 1,
    size: 3.5,
    outline: '#0f172a',
  },
  {
    id: 'support',
    layer: 'support',
    label: 'Support',
    hint: 'Điểm giữ hình dạng — phần lớn chấm trên màn hình là loại này, không phải loại bị kéo.',
    color: '#cbd5e1',
    glyph: 'square',
    width: 1,
    size: 2,
    opacity: 0.7,
  },
  {
    id: 'anchors',
    layer: 'anchors',
    label: 'Anchor',
    hint: 'Không bao giờ dời.',
    color: '#c4b5fd',
    glyph: 'cross',
    width: 1.25,
    size: 3,
  },

  {
    id: 'slider_zone',
    layer: 'slider',
    label: 'Slider reach',
    hint: 'Bán kính ảnh hưởng của thanh trượt đang chạm.',
    color: '#7dd3fc',
    glyph: 'ring',
    width: 1.5,
    size: 7,
    dash: '4 3',
  },
  {
    id: 'slider_points',
    layer: 'slider',
    label: 'Points in reach',
    hint: 'Điểm điều khiển thật sự nằm trong bán kính.',
    color: '#7dd3fc',
    glyph: 'dot',
    width: 1,
    size: 3,
    outline: '#0f172a',
  },
  {
    id: 'slider_dead',
    layer: 'slider',
    label: 'Dead slider',
    hint: 'Tâm vùng chuyển ĐỎ khi không có điểm điều khiển nào: thanh đó kéo cũng không đổi gì.',
    color: 'var(--color-danger)',
    glyph: 'dot',
    width: 0,
    size: 3.5,
  },
];

/** Tra cứu theo id. `OVERLAY_MARKS` là mảng vì THỨ TỰ là thứ legend hiển thị. */
export const MARK: Record<OverlayMarkId, OverlayMark> = OVERLAY_MARKS.reduce((acc, m) => {
  acc[m.id] = m;
  return acc;
}, {} as Record<OverlayMarkId, OverlayMark>);

/** Các dấu thuộc một công tắc, giữ nguyên thứ tự bảng. Legend nhóm theo hàm này. */
export function marksOfLayer(layer: OverlayLayerId | 'slider'): OverlayMark[] {
  return OVERLAY_MARKS.filter((m) => m.layer === layer);
}

/**
 * confidence → ĐỘ MỜ. Đoạn không chắc thì mờ hơn.
 *
 * Sàn 0.30 chứ không phải 0: một đoạn confidence 0.05 (`EDGE_UNKNOWN` bên engine) mà vẽ trong
 * suốt hoàn toàn thì đọc ra là "chỗ này không có viền", trong khi sự thật là "có viền, máy không
 * dám chắc". Hai câu đó dẫn tới hai hành động khác nhau, nên đoạn yếu phải NHÌN THẤY ĐƯỢC mà vẫn
 * nhạt hơn hẳn đoạn chắc.
 */
export function confidenceOpacity(confidence: number | undefined): number {
  if (confidence === undefined || Number.isNaN(confidence)) return 1;
  const c = Math.min(Math.max(confidence, 0), 1);
  return 0.3 + 0.7 * c;
}

export interface StrokeOptions {
  /** true = đoạn ƯỚC LƯỢNG → dùng `dashEstimated` nếu dấu này có khai báo. */
  estimated?: boolean;
  /** 0..1. Nhân vào `opacity` của dấu. Bỏ trống = coi như 1. */
  confidence?: number;
}

/**
 * Kiểu trả về của `strokeAttrs`.
 *
 * Khai riêng chứ KHÔNG dùng `React.SVGProps<SVGPathElement>`: kiểu đó mang theo `ref` gắn với
 * một loại phần tử cụ thể, nên spread cùng một kết quả lên <path> rồi lên <polygon> là lỗi kiểu
 * — trong khi "một hàm cho mọi hình" chính là thứ khiến legend không thể lệch với hình. Danh
 * sách dưới đây chỉ gồm thuộc tính TRÌNH BÀY, hợp lệ trên mọi hình SVG.
 */
export interface StrokeAttrs {
  fill: 'none';
  stroke: string;
  strokeWidth: number;
  strokeDasharray: string | undefined;
  strokeOpacity: number;
  strokeLinecap: 'round';
  strokeLinejoin: 'round';
  vectorEffect: 'non-scaling-stroke';
}

/**
 * Thuộc tính SVG của MỘT NÉT. Hình gọi hàm này, legend cũng gọi ĐÚNG hàm này.
 *
 * `vector-effect: non-scaling-stroke` là bắt buộc chứ không phải trang trí: `drawW/drawH` đã gồm
 * mức zoom, nên không có nó thì ở zoom 4× đường 1px dày thành 4px và lưới che mất chính khuôn
 * mặt mà nó đang mô tả. Trong legend nó vô hại (tỉ lệ 1:1), nên một hàm dùng được cho cả hai.
 */
export function strokeAttrs(mark: OverlayMark, opts: StrokeOptions = {}): StrokeAttrs {
  const dash = opts.estimated && mark.dashEstimated ? mark.dashEstimated : mark.dash;
  return {
    fill: 'none',
    stroke: mark.color,
    strokeWidth: mark.width,
    strokeDasharray: dash,
    strokeOpacity: (mark.opacity ?? 1) * confidenceOpacity(opts.confidence),
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    vectorEffect: 'non-scaling-stroke',
  };
}

/**
 * JSX của MỘT DẤU ĐIỂM tại (x, y). Hình gọi hàm này, legend cũng gọi ĐÚNG hàm này.
 *
 * `r` để đè bán kính khi dữ liệu quyết định kích thước (mống mắt, bán kính slider) — legend thì
 * luôn dùng `mark.size` nên ô mẫu có cỡ ổn định.
 */
export function pointMark(
  mark: OverlayMark,
  x: number,
  y: number,
  key: React.Key,
  r?: number,
  opts: StrokeOptions = {},
): React.ReactElement {
  const size = r ?? mark.size ?? 3;
  const alpha = (mark.opacity ?? 1) * confidenceOpacity(opts.confidence);
  switch (mark.glyph) {
    case 'dot':
      return (
        <circle
          key={key}
          cx={x}
          cy={y}
          r={size}
          fill={mark.color}
          fillOpacity={alpha}
          stroke={mark.outline}
          strokeWidth={mark.outline ? mark.width : undefined}
          vectorEffect="non-scaling-stroke"
        />
      );
    case 'square':
      return (
        <rect
          key={key}
          x={x - size}
          y={y - size}
          width={size * 2}
          height={size * 2}
          {...strokeAttrs(mark, opts)}
        />
      );
    case 'cross':
      return (
        <path
          key={key}
          d={`M${x - size},${y}h${size * 2}M${x},${y - size}v${size * 2}`}
          {...strokeAttrs(mark, opts)}
        />
      );
    case 'ring':
      return <circle key={key} cx={x} cy={y} r={size} {...strokeAttrs(mark, opts)} />;
    case 'stroke':
    default:
      // Một dấu 'stroke' không có dạng điểm; vẽ một gạch ngắn để không bao giờ trả về rỗng.
      return (
        <path key={key} d={`M${x - size},${y}h${size * 2}`} {...strokeAttrs(mark, opts)} />
      );
  }
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   COMPONENT
   ══════════════════════════════════════════════════════════════════════════════════════════ */

export interface FaceOverlayProps {
  /** Hình học hộp ảnh trên màn hình, cùng nguồn với `CropOverlay`. */
  left: number;
  top: number;
  drawW: number;
  drawH: number;
  faces: LandmarkFace[];
  /** Ranh giới tách nền (tóc / người / da mặt), dạng đa giác. */
  seg?: Record<string, number[][][]>;
  /**
   * Bốn đường của `contour.extract()`, MỘT phần tử cho MỖI khuôn mặt, cùng thứ tự với `faces`.
   * Toạ độ phải là 0..1 của ảnh xem trước — server gọi `ContourSet.as_dict(shape=(h, w))`.
   * Không truyền = bốn lớp contour im lặng không vẽ gì, kể cả khi công tắc đang bật.
   */
  contours?: (ContourSetJson | null | undefined)[];
  /**
   * Lớp nào đang bật. Không truyền = KHÔNG vẽ lớp nào (`OVERLAY_LAYERS_OFF`) — đó là cách
   * `App.tsx` tắt khung mặt: `layers={s.faceOverlay ? s.overlayLayers : undefined}`.
   *
   * Ở đây từng có prop `showMesh?: boolean` mang hợp đồng CŨ, kèm nhánh dự phòng
   * `layers ?? (showMesh ? DEFAULT_OVERLAY_LAYERS : OVERLAY_LAYERS_OFF)` và một lời hẹn:
   * «khi không còn người gọi nào thiếu `layers` thì xoá cả prop lẫn nhánh». Điều kiện ấy đã
   * đúng, và đã kiểm chứ không đoán (30/08): `Viewer.tsx:1616` là NGƯỜI GỌI DUY NHẤT, nó
   * truyền cả hai, và hai giá trị luôn đi cùng dấu vì cùng sinh từ một cờ ở `App.tsx:1842`
   * (`showFaceMesh={s.faceOverlay}` bên cạnh `overlayLayers={s.faceOverlay ? … : undefined}`).
   * Nên `layers === undefined` KÉO THEO `showMesh === false`, và nhánh dự phòng chỉ có đường
   * ra `OVERLAY_LAYERS_OFF` — đúng thứ `layers ?? OVERLAY_LAYERS_OFF` trả về. Gỡ không đổi
   * một pixel nào; nhánh `DEFAULT_OVERLAY_LAYERS` thì chưa từng chạy.
   */
  layers?: OverlayLayers;
  /**
   * Các thanh trượt đang được chạm. Là DANH SÁCH chứ không phải một tên, vì một hàng trong
   * panel thường là một CẶP trái/phải (`jaw_l` + `jaw_r`) và người dùng cần thấy cả hai vùng —
   * đúng lúc đó họ mới nhận ra hai bên không đối xứng.
   */
  activeSlider: string[];
}

function poly(pts: number[][], w: number, h: number): string {
  return pts.map(([x, y]) => `${(x * w).toFixed(1)},${(y * h).toFixed(1)}`).join(' ');
}

/**
 * MỘT TẬP CẠNH FACEMESH thành MỘT <path>.
 *
 * Mỗi cạnh là một cặp "M…L…" riêng — KHÔNG nối cạnh nọ với cạnh kia: bảng cạnh của MediaPipe
 * là TẬP không thứ tự, và chính phép "tự nối các điểm cho liền" (bản cũ nối `f.contours` và
 * `f.regions` theo thứ tự mảng) là nguồn sinh ra các đường zigzag chéo mặt mà người dùng đọc
 * thành "máy dò sai".
 *
 * Cả tập gom vào MỘT <path> thay vì một <line> mỗi cạnh: tesselation có 2556 cạnh, và 2556
 * phần tử DOM là đủ làm giật khung hình khi zoom/pan. `useMemo` theo (edges, mesh) nên khi chỉ
 * pan (w, h đổi) mới phải dựng lại chuỗi — vẫn rẻ, một lần ghép chuỗi trên mảng có sẵn.
 */
function EdgeSet({
  edges,
  mesh,
  mark,
  w,
  h,
  at,
}: {
  edges: readonly FacemeshEdge[];
  mesh: number[][];
  mark: OverlayMark;
  w: number;
  h: number;
  /**
   * ĐỔI TOẠ ĐỘ theo id, KHÔNG đổi topology. Dùng cho 36 id của FACEMESH_FACE_OVAL: bảng cạnh
   * vẫn là bảng chính thức, chỉ vị trí đỉnh lấy bản đã CHIẾU lên `face_boundary` thay vì toạ
   * độ mesh thô. Đây là cách giữ được cùng lúc hai luật đối nhau — "topology từ bảng chính
   * thức" và "viền mặt cấm dùng oval thô".
   */
  at?: ReadonlyMap<number, number[]>;
}) {
  const d = useMemo(() => {
    const parts: string[] = [];
    for (const [a, b] of edges) {
      const p = at?.get(a) ?? mesh[a];
      const q = at?.get(b) ?? mesh[b];
      // Payload cũ chỉ có 468 điểm (không refine iris): bỏ cạnh thiếu đầu mút thay vì vẽ bậy.
      if (!p || !q) continue;
      parts.push(
        `M${(p[0] * w).toFixed(1)},${(p[1] * h).toFixed(1)}L${(q[0] * w).toFixed(1)},${(q[1] * h).toFixed(1)}`,
      );
    }
    return parts.join('');
  }, [edges, mesh, w, h, at]);
  if (!d) return null;
  return <path d={d} {...strokeAttrs(mark)} />;
}

/**
 * Một CUNG của contour thành `d` của <path>.
 *
 * NỐI THÊM ĐỈNH ĐẦU CỦA CUNG KẾ TIẾP. Hai lý do, lý do thứ hai là một lỗi đã đo được:
 *
 *   1. Không nối thì giữa hai cung liền kề hở đúng một cạnh, và đường viền trông như đứt quãng
 *      ở chỗ nó liền lạc — người dùng đọc khe hở đó là "máy mất dấu ở đây", một phát hiện sai
 *      do cách vẽ tạo ra.
 *
 *   2. CUNG MỘT ĐỈNH. Bản đầu của hàm này bỏ qua mọi cung có dưới 2 đỉnh, nghe như một trường
 *      hợp biên vô hại. Đo trên ảnh thật (`BCPP_09072026_L1_12.JPG`, 934×1400): `estimated_full`
 *      có 23 cung, trong đó 6 cung dài đúng 1 đỉnh — và HAI TRONG BA cung ƯỚC LƯỢNG của ảnh đó
 *      (37→38 và 41→42) chính là cung một đỉnh. Bỏ qua chúng thì hai chỗ máy KHÔNG đo được lại
 *      hiện ra liền mạch, vì cung liền trước đã nối qua. Tức là đúng thứ mà quy ước nét đứt sinh
 *      ra để ngăn. Nên phải nối TRƯỚC rồi mới xét đủ 2 đỉnh hay chưa.
 */
function segmentPath(
  points: number[][],
  idx: number[],
  w: number,
  h: number,
  closed: boolean,
): string {
  if (!idx.length) return '';
  const n = points.length;
  const last = idx[idx.length - 1];
  // Đường MỞ thì đỉnh cuối cùng không có đỉnh kế — `-1` nghĩa là không nối.
  const join = closed || last + 1 < n ? (last + 1) % n : -1;
  const all = join >= 0 ? [...idx, join] : idx;
  if (all.length < 2) return '';
  return all
    .map((i, k) => {
      const p = points[i];
      if (!p) return '';
      return `${k === 0 ? 'M' : 'L'}${(p[0] * w).toFixed(1)},${(p[1] * h).toFixed(1)}`;
    })
    .join('');
}

/** Vẽ MỘT đường contour: mỗi cung một <path>, độ mờ theo confidence, nét đứt theo `visible`. */
function ContourPath({
  contour,
  mark,
  w,
  h,
  prefix,
}: {
  contour: ContourJson;
  mark: OverlayMark;
  w: number;
  h: number;
  prefix: string;
}) {
  const n = contour.points.length;
  if (n < 2) return null;

  // Không có `segments` (server cũ, hoặc đường quá ngắn để cắt cung) thì vẫn phải vẽ được: rơi
  // về MỘT cung phủ cả đường, confidence lấy trung bình. Thà một đường đúng-độ-mờ-trung-bình
  // còn hơn không có đường nào.
  const segs: ContourSegmentJson[] =
    contour.segments && contour.segments.length
      ? contour.segments
      : [
          {
            edge: 'unknown',
            start: 0,
            end: contour.closed ? 0 : n,
            visible: true,
            confidence: contour.mean_confidence ?? 1,
            side: 'both',
          },
        ];

  return (
    <>
      {segs.map((s, k) => {
        const idx = segmentIndices(s, n);
        const d = segmentPath(contour.points, idx, w, h, contour.closed);
        if (!d) return null;
        return (
          <path
            key={`${prefix}${k}`}
            d={d}
            {...strokeAttrs(mark, { estimated: !s.visible, confidence: s.confidence })}
          />
        );
      })}
    </>
  );
}

export function FaceOverlay({
  left,
  top,
  drawW,
  drawH,
  faces,
  seg,
  contours,
  layers,
  activeSlider,
}: FaceOverlayProps) {
  // Nét vẽ tính bằng PIXEL MÀN HÌNH, không theo hệ toạ độ ảnh — xem `strokeAttrs`.
  const box = useMemo(
    () => ({ position: 'absolute' as const, left, top, width: drawW, height: drawH }),
    [left, top, drawW, drawH],
  );

  // Vắng `layers` = không vẽ lớp nào. Xem chú thích ở `FaceOverlayProps.layers` để biết vì sao
  // nhánh dự phòng theo `showMesh` đã gỡ 30/08 mà không đổi một pixel.
  const on: OverlayLayers = useMemo(() => layers ?? OVERLAY_LAYERS_OFF, [layers]);

  const anyLayer = OVERLAY_LAYERS.some((l) => on[l.id]);
  if (!faces.length || (!anyLayer && !activeSlider.length)) return null;

  return (
    <svg
      className="pointer-events-none absolute"
      style={box}
      viewBox={`0 0 ${Math.max(drawW, 1)} ${Math.max(drawH, 1)}`}
      aria-hidden
    >
      {/* RANH GIỚI TÁCH NỀN. Vẽ TRƯỚC khuôn mặt và rất mờ: nó là bối cảnh, không phải chủ thể. */}
      {on.seg && seg
        ? Object.entries(seg).map(([name, polys]) =>
            polys.map((pts, k) => (
              <polygon
                key={`${name}${k}`}
                points={poly(pts, drawW, drawH)}
                {...strokeAttrs(name === 'hair' ? MARK.seg_hair : MARK.seg_body)}
              />
            )),
          )
        : null}

      {faces.map((f, i) => {
        const hits = activeSlider
          .map((k) => f.sliders?.[k])
          .filter((z): z is NonNullable<typeof z> => Boolean(z));
        /* `cs.error` = engine dựng contour hỏng và ĐÃ NÓI RA (xem `ContourSetJson.error`). Bản
           lỗi CHỈ có trường `error`, nên phải loại ở đây: khối vẽ bên dưới gọi thẳng
           `cs.hairline.map(...)`, và một `{error}` lọt qua là màn hình trắng chứ không phải một
           lớp phủ thiếu. Loại xong thì mọi thứ hành xử đúng như thời engine trả `null`. */
        const csRaw = contours?.[i] ?? null;
        const cs = csRaw && !csRaw.error ? csRaw : null;

        /* ═══ VÀNH MỞ RỘNG — dựng MỘT LẦN, dùng cho CẢ lớp 1 và lớp 2 ═══════════════════════
           Lỗi phải sửa hai lần mới hết: "Mesh 478" và "Key frame — part mesh" đều kết thúc ở
           vòng oval THÔ của MediaPipe, thứ mà luật ở đầu `keyframe.py` cấm hiển thị. Đo trên
           16 ảnh demo (engine/tests/test_landmark_coverage.py chạy lại đúng phép đo này): vòng
           thô thụt vào trong mép mặt ở 16.9–61.7% số tia, sâu nhất 0.50·IPD — tức nửa khoảng
           cách hai đồng tử, ở cung trán và má xa camera.

           Hai thứ dựng ra ở đây:
             `rimAt`  id oval → toạ độ ĐÃ CHIẾU. Đưa vào `EdgeSet.at` thì bảng cạnh vẫn nguyên
                      là bảng chính thức của MediaPipe, chỉ đỉnh dời ra mép mặt thật.
             `rimD`   vành DÀY (`key_frame.ring`) — đi trên chính `face_boundary`, nên hụt 0.
                      Không có `ring` (engine cũ) thì lùi về đa giác 36 neo; không có cả
                      `key_frame` thì hai lớp đành vẽ như trước và CHƯA bao trọn.

           `KEY_OUTLINE_IDS` khớp thứ tự VÒNG của FACEMESH_FACE_OVAL — kiểm bằng máy trong
           test, nên phép thay toạ độ theo id là hợp lệ cho cả hai bảng cạnh. */
        const kf = cs?.key_frame;
        const rimAt: Map<number, number[]> | undefined = kf
          ? new Map(
              (kf.outline_ids ?? KEY_OUTLINE_IDS).map((id, k) => [id, kf.outline[k]] as const)
                .filter((e): e is readonly [number, number[]] => Boolean(e[1])),
            )
          : undefined;
        const rimPts = kf ? (kf.ring?.length ? kf.ring : kf.outline) : null;
        const rimD =
          rimPts && rimPts.length > 2
            ? `${rimPts
                .map((q, k) => `${k === 0 ? 'M' : 'L'}${(q[0] * drawW).toFixed(1)},${(q[1] * drawH).toFixed(1)}`)
                .join('')}Z`
            : '';

        return (
          <g key={i}>
            {/* HỘP BAO. Mảnh và mờ, vẽ trước mọi thứ thuộc về khuôn mặt. */}
            {on.bbox ? (
              <rect
                x={f.bbox[0][0] * drawW}
                y={f.bbox[0][1] * drawH}
                width={(f.bbox[1][0] - f.bbox[0][0]) * drawW}
                height={(f.bbox[1][1] - f.bbox[0][1]) * drawH}
                {...strokeAttrs(MARK.bbox)}
              />
            ) : null}

            {/* LƯỚI TAM GIÁC NỀN — vẽ TRƯỚC mọi nét mesh khác vì nó là bối cảnh, rất mờ. */}
            {on.tesselation ? (
              <EdgeSet
                edges={FACEMESH_TESSELATION}
                mesh={f.mesh}
                mark={MARK.tesselation}
                w={drawW}
                h={drawH}
              />
            ) : null}

            {on.mesh ? (
              <>
                {/* BẢNG CẠNH CHÍNH THỨC của MediaPipe (`facemeshConnections.ts`): oval mặt,
                    mắt / mày / môi / mũi, mống mắt. KHÔNG còn polyline tự nối từ `f.contours`
                    hay `f.regions` — hai nguồn đó vẽ zigzag vì thứ tự đỉnh của chúng không
                    phải thứ tự hình học ở mọi nhóm. Cạnh vẽ trước, chấm vẽ sau để chấm nổi
                    lên trên như ảnh chuẩn tham chiếu. */}
                {/* VÒNG OVAL THÔ + NAN VÀNH: ĐÃ GỠ KHỎI LỚP NÀY (lệnh Đại ca 31/07 chiều —
                    "bạn vẫn giữ cái đường line cũ bị lỗi lúc trước và nối ra ngoài, tôi ko
                    muốn như vầy").

                    Vì sao gỡ chứ không chỉ làm mờ thêm: hai thứ đó là DỤNG CỤ CHẨN ĐOÁN của
                    lần sửa — chúng vẽ ra chính cái sai (oval MediaPipe thụt vào trong mép mặt
                    tới 0.50·IPD) để đối chiếu với cái đúng. Sai đã sửa xong thì để lại chỉ còn
                    là nhiễu: người dùng bật "Mesh 478" là muốn thấy LƯỚI MẶT, không phải thấy
                    lịch sử một cái bug. Và luật ở đầu `retouch/keyframe.py` vốn CẤM hiển thị
                    vòng oval thô — giữ nó ở đây là mỗi ngày lại mời người đọc nhầm nó là viền.

                    To re-check the inset without eyeballing it:
                    `engine/tests/test_landmark_coverage.py --only bang` prints the full table of
                    %rays short and the max shortfall in IPD. The old drawing code for these two
                    layers no longer exists; rebuild from that table if needed. */}
                {/* VÀNH MỞ RỘNG — vòng bao thật của lớp 1, và là vòng DUY NHẤT lớp này vẽ. */}
                {rimD ? <path d={rimD} {...strokeAttrs(MARK.fm_rim)} /> : null}
                <EdgeSet
                  edges={FACEMESH_FEATURES}
                  mesh={f.mesh}
                  mark={MARK.fm_features}
                  w={drawW}
                  h={drawH}
                />
                <EdgeSet
                  edges={FACEMESH_IRISES}
                  mesh={f.mesh}
                  mark={MARK.iris}
                  w={drawW}
                  h={drawH}
                />
                {/* 478 điểm lưới — mờ, chỉ để thấy mật độ và độ phủ. */}
                {f.mesh.map(([x, y], k) =>
                  pointMark(MARK.mesh_points, x * drawW, y * drawH, `p${k}`),
                )}
                {/* Mống mắt: vùng CẤM biến dạng — xem `MaskCache.protect`. */}
                {f.iris.map((ir, k) =>
                  pointMark(MARK.iris, ir.c[0] * drawW, ir.c[1] * drawH, `i${k}`, ir.r * drawW),
                )}
              </>
            ) : null}

            {/* ── LỚP 2 — KHUNG 160 điểm. Lưới nội-bộ-phận vẽ trước, skeleton đè lên, chấm
                   trên cùng. Viền mặt lấy THẲNG từ `key_frame.outline` (engine đã chiếu lên
                   đường bao) — id oval trong bảng chỉ dùng cho các bộ phận trong. ────────── */}
            {on.key_mesh ? (
              <>
                {/* 234 cạnh nội-bộ-phận. TRONG ĐÓ CÓ ĐỦ 36 cạnh vòng oval (kiểm máy: mọi đỉnh
                    bậc 2, đúng một chu trình 36 đỉnh, trùng khít FACEMESH_FACE_OVAL) — nên lớp
                    này KHÔNG thiếu viền, nó vẽ viền ở toạ độ THÔ. `at` dời đúng 36 đỉnh đó ra
                    đường bao; các cạnh mắt/mày/mũi/môi không đụng tới. */}
                <EdgeSet
                  edges={KEY_MESH_EDGES as unknown as readonly FacemeshEdge[]}
                  mesh={f.mesh}
                  mark={MARK.key_mesh}
                  w={drawW}
                  h={drawH}
                  at={rimAt}
                />
                {rimD ? <path d={rimD} {...strokeAttrs(MARK.key_mesh_rim)} /> : null}
              </>
            ) : null}
            {on.key_skeleton ? (
              <>
                {Object.entries(KEY_SKELETON).map(([g, parts]) =>
                  parts.map((part, pi) => {
                    if (g === 'face_oval') return null; // viền mặt vẽ từ outline đã chiếu
                    const d = part.ids
                      .map((id, k) => {
                        const q = f.mesh[id];
                        return q ? `${k === 0 ? 'M' : 'L'}${(q[0] * drawW).toFixed(1)},${(q[1] * drawH).toFixed(1)}` : '';
                      })
                      .join('');
                    if (!d) return null;
                    return (
                      <path
                        key={`ks-${g}-${pi}`}
                        d={part.closed ? `${d}Z` : d}
                        {...strokeAttrs(MARK.key_skeleton)}
                      />
                    );
                  }),
                )}
                {/* CÙNG `rimD` với hai lớp trên — trước đây lớp này nối thẳng 36 neo, và dây
                    cung của đa giác 36 cạnh còn cắt vào trong tới 0.22·IPD (demo_train_48). */}
                {rimD ? <path d={rimD} {...strokeAttrs(MARK.key_skeleton)} /> : null}
                {KEY_POINTS.map(({ id }) => {
                  const oi = cs?.key_frame ? KEY_OUTLINE_IDS.indexOf(id) : -1;
                  const q = oi >= 0 && cs?.key_frame ? cs.key_frame.outline[oi] : f.mesh[id];
                  return q ? pointMark(MARK.key_points, q[0] * drawW, q[1] * drawH, `kp${id}`) : null;
                })}
              </>
            ) : null}

            {/* ── BẢN ĐỒ 30 VÙNG — mỗi vùng một đa giác, màu theo NHÓM (khung/bộ phận/vùng da).
                   Toạ độ đã qua `nrm` của payload nên nhân thẳng drawW/H như key_frame. Vẽ
                   TRƯỚC bốn contour để các đường đo được vẫn nằm trên (luật chồng lớp). ───── */}
            {on.face_regions && cs?.face_regions
              ? Object.entries(cs.face_regions.regions).map(([name, reg]) => {
                  if (!reg.polygon?.length) return null;
                  const mark =
                    reg.group === 'khung'
                      ? MARK.fr_khung
                      : reg.group === 'bo_phan'
                        ? MARK.fr_bo_phan
                        : MARK.fr_vung_da;
                  const d = reg.polygon
                    .map((q, k) => `${k === 0 ? 'M' : 'L'}${(q[0] * drawW).toFixed(1)},${(q[1] * drawH).toFixed(1)}`)
                    .join('');
                  return <path key={`fr-${name}`} d={reg.closed === false ? d : `${d}Z`} {...strokeAttrs(mark)} />;
                })
              : null}

            {/* BỐN LOẠI CONTOUR của `contour.py`, vẽ SAU lưới.
                ═══════════════════════════════════════════════════════════════════════════════
                THỨ TỰ CHỒNG LỚP LÀ ĐO ĐƯỢC, KHÔNG PHẢI TUỲ Ý:  giải phẫu → ước lượng → chân
                tóc → biên da. Tức là ĐƯỜNG NÀO ĐO ĐƯỢC THÌ NẰM TRÊN.

                Vì sao: trên `BCPP_09072026_L1_12.JPG`, `hairline` (lam) và `estimated_full`
                (hồng) trùng nhau gần như toàn bộ cung trán — đúng như phải thế, vì ở cung đó thứ
                nằm ngoài da CHÍNH LÀ tóc. Bản đầu vẽ hồng sau cùng và lam biến mất hoàn toàn
                khỏi ảnh; người dùng bật công tắc "Hairline" mà không thấy gì sẽ kết luận máy
                không tách được tóc — sai, và sai theo hướng khiến họ đi sửa nhầm chỗ.

                Đường trên cùng là `visible_skin` vì đó là đường DUY NHẤT dùng được để kiểm mask
                (xem `contour.KIND_DOC`). Cái được kiểm phải là cái nhìn rõ nhất. */}
            {cs ? (
              <>
                {on.anatomical_oval ? (
                  <ContourPath
                    contour={cs.face_boundary ?? cs.anatomical_oval}
                    mark={MARK.anatomical_oval}
                    w={drawW}
                    h={drawH}
                    prefix={`ca${i}`}
                  />
                ) : null}
                {on.estimated_full ? (
                  <ContourPath
                    contour={cs.estimated_full}
                    mark={MARK.estimated_full}
                    w={drawW}
                    h={drawH}
                    prefix={`ce${i}`}
                  />
                ) : null}
                {on.hairline
                  ? cs.hairline.map((c, k) => (
                      <ContourPath
                        key={`ch${k}`}
                        contour={c}
                        mark={MARK.hairline}
                        w={drawW}
                        h={drawH}
                        prefix={`ch${i}_${k}_`}
                      />
                    ))
                  : null}
                {on.visible_skin ? (
                  <ContourPath
                    contour={cs.visible_skin}
                    mark={MARK.visible_skin}
                    w={drawW}
                    h={drawH}
                    prefix={`cv${i}`}
                  />
                ) : null}
              </>
            ) : null}

            {/* BA LOẠI ĐIỂM ĐIỀU KHIỂN. Không phân biệt được chúng thì nhìn lớp phủ sẽ tưởng mọi
                chấm đều bị kéo — trong khi phần lớn là điểm GIỮ hình. Vẽ theo thứ tự "ít đáng
                chú ý trước": support → anchor → moving, để chấm đang bị dời nằm trên cùng. */}
            {on.support
              ? f.support.map(([x, y], k) =>
                  pointMark(MARK.support, x * drawW, y * drawH, `s${k}`),
                )
              : null}
            {on.anchors
              ? f.anchors.map(([x, y], k) =>
                  pointMark(MARK.anchors, x * drawW, y * drawH, `a${k}`),
                )
              : null}
            {on.moving
              ? f.moving.map(([x, y], k) => pointMark(MARK.moving, x * drawW, y * drawH, `m${k}`))
              : null}

            {hits.map((hit, hi) => (
              <g key={hi}>
                {/* Bán kính ảnh hưởng của thanh đang chạm. */}
                {pointMark(
                  MARK.slider_zone,
                  hit.center[0] * drawW,
                  hit.center[1] * drawH,
                  `z${hi}`,
                  hit.radius * drawW,
                )}
                {/* ĐIỂM ĐIỀU KHIỂN THẬT SỰ nằm trong bán kính. Đây là phần đáng nhìn nhất:
                    không có điểm nào = thanh trượt đó không làm gì cả, dù vòng tròn vẫn hiện. */}
                {hit.points.map(([x, y], k) =>
                  pointMark(MARK.slider_points, x * drawW, y * drawH, `hp${k}`),
                )}
                {/* Tâm vùng. ĐỎ khi không có điểm điều khiển nào. */}
                {pointMark(
                  hit.count === 0 ? MARK.slider_dead : MARK.slider_points,
                  hit.center[0] * drawW,
                  hit.center[1] * drawH,
                  `c${hi}`,
                  3.5,
                )}
              </g>
            ))}
          </g>
        );
      })}
    </svg>
  );
}

export type { FaceGeometry };
