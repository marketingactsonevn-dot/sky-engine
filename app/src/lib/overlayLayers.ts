/**
 * BẢNG CÔNG TẮC CỦA LỚP PHỦ MẶT — dữ liệu thuần, không React, không JSX.
 *
 * 26/08 — tách ra khỏi `components/FaceOverlay.tsx` (1 370 dòng). Lý do KHÔNG phải thẩm mỹ:
 * `store/useStore.ts` cần `DEFAULT_OVERLAY_LAYERS` + kiểu `OverlayLayers` cho trường
 * `overlayLayers`, và để lấy chúng nó phải `import` ngược từ `store/` sang `components/` —
 * một cái tầng lộn ngược, và một file component 1 370 dòng bị kéo vào đồ thị phụ thuộc của
 * store mà 79 file đang import. Ở đây thì store, `OverlayControls`, `Viewer`,
 * `ReshapePanel` và chính `FaceOverlay` cùng lấy từ MỘT chỗ, và chỗ đó không kéo theo gì cả.
 *
 * KHÔNG đổi một dòng thân nào trong lượt tách — cả chú thích lẫn thứ tự bảng đi nguyên vẹn
 * sang đây, kể cả câu cảnh báo 04/08 ở `DEFAULT_OVERLAY_LAYERS` (đọc nó trước khi «dọn» bảng
 * mặc định lần nữa).
 *
 * `ContourKind` lấy từ `lib/api.ts` — hợp đồng với engine (`contour.KINDS`) sống ở đó.
 * `components/FaceOverlay.tsx` khai một bản `ContourKind` y hệt cho phần vẽ; hai bản là cùng
 * một union chuỗi nên TypeScript coi là một kiểu. Gộp hai bản là việc RIÊNG, chưa làm.
 */

import type { ContourKind } from './api';

/* ══════════════════════════════════════════════════════════════════════════════════════════
   LỚP BẬT/TẮT
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/** Mỗi id ở đây là MỘT công tắc trong `OverlayControls`. */
export type OverlayLayerId =
  | ContourKind
  | 'mesh'
  | 'tesselation'
  | 'key_skeleton'
  | 'key_mesh'
  | 'face_regions'
  | 'bbox'
  | 'seg'
  | 'moving'
  | 'support'
  | 'anchors';

export type OverlayLayers = Record<OverlayLayerId, boolean>;

export interface OverlayLayerDef {
  id: OverlayLayerId;
  label: string;
  hint: string;
  /** Nhóm hiển thị trong `OverlayControls`. */
  group: 'contour' | 'mesh' | 'points';
}

/**
 * Bảng CÔNG TẮC. Thứ tự ở đây là thứ tự hiện trên bảng điều khiển VÀ trong chú thích.
 *
 * Bốn contour đứng đầu vì đó là thứ người dùng bật/tắt nhiều nhất khi đang truy "mask có rò
 * sang tóc không" — và vì ba trong bốn cái đó là những đường mà `regions` của lưới KHÔNG có.
 */
export const OVERLAY_LAYERS: readonly OverlayLayerDef[] = [
  {
    /* Id GIỮ NGUYÊN 'anatomical_oval' cho tương thích state đã lưu, nhưng nguồn vẽ đã đổi:
       engine trả `face_boundary` — đường bao ôm trọn mặt ở mọi tư thế (phản hồi thật: oval
       giải phẫu "không ôm trọn được khuôn mặt" ở ảnh nghiêng). Engine cũ thiếu key đó thì
       rơi về oval giải phẫu như trước. */
    id: 'anatomical_oval',
    label: 'Face boundary',
    hint: 'Đường bao NGOÀI CÙNG của khuôn mặt — má xa camera theo silhouette đo được, vùng bị tóc/vật che theo hình giải phẫu. LUÔN ôm trọn mặt ở mọi tư thế.',
    group: 'contour',
  },
  {
    id: 'visible_skin',
    label: 'Visible skin boundary',
    hint: 'Biên da THẬT SỰ nhìn thấy, đo từ face parsing. Đã loại tóc, tay, kính và đã tách cổ khỏi cằm. Đây là đường DUY NHẤT dùng được để kiểm mask.',
    group: 'contour',
  },
  {
    id: 'hairline',
    label: 'Hairline',
    hint: 'Giao của mask da và mask tóc, không có landmark nào tham gia. Là các đoạn MỞ — một búi tóc rủ cắt nó thành nhiều mảnh.',
    group: 'contour',
  },
  {
    id: 'estimated_full',
    label: 'Face frame (skin-aware)',
    hint: 'Khung mặt chính dùng đúng viền production. Đoạn ĐO ĐƯỢC vẽ nét LIỀN, đoạn ƯỚC LƯỢNG vẽ nét ĐỨT.',
    group: 'contour',
  },
  {
    id: 'mesh',
    label: 'Mesh 478',
    hint: '478 điểm lưới + bảng cạnh CHÍNH THỨC của MediaPipe (FACEMESH), CỘNG vành mở rộng ra tới đường bao mặt. Vòng oval thô vẽ mờ để so; vành cam đậm mới là vòng bao trọn. Không có đường nào tự nối theo chỉ số.',
    group: 'mesh',
  },
  {
    /* LỚP 2 — KHUNG (chuẩn hai lớp, Đại ca duyệt 30/07): 160 điểm = đủ nguyên đỉnh các set
       chính thức, skeleton theo bộ phận; viền mặt là `key_frame.outline` engine đã CHIẾU lên
       đường bao (luật — không vẽ oval thô). Bảng tĩnh: keyframeTable.ts. */
    id: 'key_skeleton',
    label: 'Key frame — skeleton (160)',
    hint: 'Khung điểm quan trọng theo bộ phận: mắt/mày/mống/môi/mũi đủ vòng, viền mặt chiếu lên đường bao ôm trọn. Xương sống cho detect từng bộ phận.',
    group: 'mesh',
  },
  {
    id: 'key_mesh',
    label: 'Key frame — part mesh',
    hint: 'Lưới nội-bộ-phận 234 cạnh CỐ ĐỊNH theo id, đối xứng tuyệt đối, CỘNG vành mở rộng bao trọn mặt. Má/trán không có cạnh nội-bộ-phận — vùng đó là vai của lưới chi tiết 478 — nhưng vòng bao thì lớp nào cũng phải có.',
    group: 'mesh',
  },
  {
    /* BẢN ĐỒ 30 VÙNG (`faceregions.py`) — sản phẩm cuối của xương sống landmark: mỗi vùng
       retouch/reshape nhắm tới đều vẽ ra kiểm được. Mặc định TẮT vì 30 đa giác phủ kín mặt. */
    id: 'face_regions',
    label: 'Face regions (30)',
    hint: 'Bản đồ 30 vùng phục vụ chỉnh từng chi tiết: KHUNG (cam) · BỘ PHẬN theo landmark chính thức (hồng) · VÙNG DA ellipse thống kê (lá mạ, nét đứt). Audit 50 ảnh: ĐẠT 42 · khả nghi 8 · hỏng 0.',
    group: 'mesh',
  },
  {
    id: 'tesselation',
    label: 'Tesselation',
    hint: 'Toàn bộ lưới tam giác FACEMESH_TESSELATION (2556 cạnh), vẽ rất mờ làm nền. Bật khi cần soi topology / độ phủ của mesh; tắt mặc định vì nó phủ kín mặt.',
    group: 'mesh',
  },
  {
    id: 'bbox',
    label: 'Bounding box',
    hint: 'Hộp bao. Chỉ trả lời "máy có thấy mặt không"; mọi câu hỏi về độ chính xác thì contour trả lời tốt hơn.',
    group: 'mesh',
  },
  {
    id: 'seg',
    label: 'Segmentation',
    hint: 'Ranh giới tách nền (tóc / người). Đây là thứ trả lời "bóp hàm có kéo tóc không".',
    group: 'mesh',
  },
  {
    id: 'moving',
    label: 'Moving points',
    hint: 'Điểm điều khiển đang BỊ DỜI — nằm trong bán kính của một slider khác 0.',
    group: 'points',
  },
  {
    id: 'support',
    label: 'Support points',
    hint: 'Điểm GIỮ hình dạng: trong tập điều khiển nhưng không slider nào chạm tới.',
    group: 'points',
  },
  {
    id: 'anchors',
    label: 'Anchor ring',
    hint: 'Vòng neo quanh mặt, không bao giờ dời. Đây là thứ chặn nền bị kéo theo.',
    group: 'points',
  },
];

/** Mọi lớp TẮT. Dùng làm điểm xuất phát rồi bật thứ cần, thay vì gõ tay đủ mười khoá. */
export const OVERLAY_LAYERS_OFF: OverlayLayers = OVERLAY_LAYERS.reduce((acc, l) => {
  acc[l.id] = false;
  return acc;
}, {} as OverlayLayers);

export const OVERLAY_LAYERS_ALL: OverlayLayers = OVERLAY_LAYERS.reduce((acc, l) => {
  acc[l.id] = true;
  return acc;
}, {} as OverlayLayers);

/**
 * Mặc định khi bật lớp phủ: khung mặt skin-aware + lưới + hộp bao + các điểm điều khiển.
 *
 * `estimated_full` bật vì đây là đường duy nhất người dùng có thể đọc như "khung mặt". Endpoint
 * landmark chỉ chạy khi overlay bật, nên chi phí contour vẫn không nằm trên đường preview nóng.
 */
/**
 * BA LỚP BẬT SẴN, PHẦN CÒN LẠI TẮT — lệnh Đại ca 31/07 chiều: "default khi bật face overlay sẽ
 * chỉ mở sẵn Tesselation, Bounding Box, Support Point; những cái khác để ẩn, khi nào cần thì bật".
 *
 * VÌ SAO ÍT LẠI LÀ ĐÚNG: bảng nét có 27 dấu. Bản trước bật bảy lớp cùng lúc (khung ước lượng +
 * lưới 478 + hộp + ranh segment + ba loại điểm điều khiển), và bảy lớp chồng nhau trên một khuôn
 * mặt thì không lớp nào còn đọc được — người dùng bật overlay để KIỂM một thứ, chứ không phải để
 * xem tất cả cùng lúc. Ba lớp này trả lời đúng ba câu hỏi hay hỏi nhất và không giẫm nhau về
 * hình: `tesselation` = máy có phủ đúng khuôn mặt không (nền lưới mờ), `bbox` = bắt đúng mặt nào,
 * `support` = engine đang cầm những điểm nào để bóp.
 *
 * Nút "Mặc định" trong `OverlayControls` trả về đúng bộ này, nên đây là một nguồn sự thật duy
 * nhất — đổi ở đây là đổi cả trạng thái khởi động lẫn nút hoàn nguyên.
 */
/*
 * 04/08/2026 — em từng tắt cả ba lớp này theo một câu hiểu NHẦM: Đại ca bảo «tắt các cái đang
 * bọc gương mặt» là nói tới RÀNG BUỘC THẬT trong engine (contour neo viền lúc warp), không nói
 * tới lớp vẽ. Đã lùi lại nguyên trạng. Ai định "dọn" lần nữa thì đọc câu này trước.
 */
export const DEFAULT_OVERLAY_LAYERS: OverlayLayers = {
  ...OVERLAY_LAYERS_OFF,
  tesselation: true,
  bbox: true,
  support: true,
};
