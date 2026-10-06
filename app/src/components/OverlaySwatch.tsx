/**
 * Ô MẪU CỦA LỚP PHỦ — hai mẩu hình mà hàng công tắc của `OverlayControls` đặt cạnh nhãn: ô mẫu
 * một ký hiệu (`MarkSwatch`) và dải độ mờ theo độ tin cậy (`ConfidenceRamp`).
 *
 * TẠI SAO FILE NÀY KHÔNG CHỨA MỘT MÃ MÀU NÀO (yêu cầu của người dùng: «legend màu phải được sinh
 * từ cùng constants mà component đang dùng»). Một chú thích viết tay hỏng theo kiểu tệ nhất: nó
 * vẫn TRÔNG đúng — người đọc «lục = biên da» trong khi biên da đã đổi màu từ ba commit trước. Nên
 * ô mẫu không «đọc cùng một bảng» mà GỌI CÙNG MỘT HÀM VẼ với hình:
 *
 *      strokeAttrs(mark, opts)   ô mẫu nét dùng đúng thuộc tính SVG mà hình đang dùng
 *      pointMark(mark, x, y)     ô mẫu chấm là ĐÚNG phần tử JSX mà hình đang vẽ
 *
 * Đổi màu / nét đứt ở `FaceOverlay` là ô mẫu đổi theo trong cùng lần sửa.
 *
 * HIỆN KIỂU NÉT, KHÔNG CHỈ HIỆN MÀU: `estimated_full` mang hai kiểu nét trên cùng MỘT đường —
 * liền ở đoạn ĐO ĐƯỢC, đứt ở đoạn ƯỚC LƯỢNG (chỗ máy không đo được, không được dùng để kết luận).
 * Ô mẫu của loại đó vẽ nửa liền nửa đứt. Cùng lý do, độ mờ theo confidence mang thông tin nên có
 * dải riêng, vẽ bằng chính `confidenceOpacity()`.
 */
import { confidenceOpacity, pointMark, strokeAttrs } from './FaceOverlay';
import type { OverlayMark } from './FaceOverlay';

/* ── Ô MẪU ──────────────────────────────────────────────────────────────────────────────────
   36 × 16, khớp chiều cao `--spacing-control-micro` (20px) trừ 4px đệm, nên một hàng chú thích
   cao đúng bằng một chip và cột nhãn thẳng hàng với mọi hàng khác trong panel. */
const SW = 36;
const SH = 16;
const CY = SH / 2;

/**
 * Ô mẫu của một ký hiệu — hàng CÔNG TẮC của `OverlayControls` tự mang màu của nó.
 *
 * Glyph điểm vẽ BA lần, glyph vòng vẽ MỘT lần. Vì sao ba: trên ảnh, `mesh_points` là chấm bán
 * kính 1px — một chấm đơn độc trong ô mẫu gần như vô hình, và một ô mẫu vô hình dạy sai rằng lớp
 * đó "không có gì". Ba chấm là đúng thứ mắt thấy trên ảnh (một đám), vẫn giữ kích thước thật.
 */
export function MarkSwatch({ mark }: { mark: OverlayMark }) {
  return (
    <svg
      width={SW}
      height={SH}
      viewBox={`0 0 ${SW} ${SH}`}
      className="shrink-0 overflow-visible"
      aria-hidden="true"
    >
      {mark.glyph === 'stroke' ? (
        mark.dashEstimated ? (
          <>
            {/* Nửa trái LIỀN = đo được · nửa phải ĐỨT = ước lượng. Cùng một ô, vì trên hình
                chúng cũng là cùng một đường. */}
            <path d={`M1,${CY}H${SW / 2 - 1}`} {...strokeAttrs(mark)} />
            <path d={`M${SW / 2 + 1},${CY}H${SW - 1}`} {...strokeAttrs(mark, { estimated: true })} />
          </>
        ) : (
          <path d={`M1,${CY}H${SW - 1}`} {...strokeAttrs(mark)} />
        )
      ) : mark.glyph === 'ring' ? (
        pointMark(mark, SW / 2, CY, 'g')
      ) : (
        [SW / 2 - 9, SW / 2, SW / 2 + 9].map((x, k) => pointMark(mark, x, CY, k))
      )}
    </svg>
  );
}

/**
 * THANG ĐỘ MỜ. Ba nấc, vẽ bằng chính `confidenceOpacity()` mà hình đang dùng — nên nếu ai đổi
 * công thức (kể cả đổi cái sàn 0.30), thang này đổi theo trong cùng một lần sửa.
 */
const CONFIDENCE_STOPS = [1, 0.6, 0.2];

/** Dải tin cậy của đường viền ước lượng. */
export function ConfidenceRamp({ mark }: { mark: OverlayMark }) {
  return (
    <div className="flex items-center gap-2">
      <svg width={SW} height={SH} viewBox={`0 0 ${SW} ${SH}`} className="shrink-0" aria-hidden="true">
        {CONFIDENCE_STOPS.map((c, k) => (
          <path
            key={k}
            d={`M${1 + k * 12},${CY}h10`}
            {...strokeAttrs(mark, { confidence: c })}
          />
        ))}
      </svg>
      {/* MỘT DÒNG, KHÔNG PHẢI MỘT ĐOẠN (07/09 v8, lệnh Boss «ko show ra quá nhiều text giải
          thích»). Ba con số thô và câu dặn dài về `title` — người cần chúng là người đã rê chuột
          vào để hỏi, không phải người đang lướt qua bảng công tắc. */}
      <span
        className="min-w-0 flex-1 text-caption text-ink-soft"
        title={`${CONFIDENCE_STOPS.map((c) => c.toFixed(1)).join(' · ')} → ${CONFIDENCE_STOPS.map((c) => confidenceOpacity(c).toFixed(2)).join(' · ')}`}
      >
        Nhạt = máy ít chắc ở đoạn đó
      </span>
    </div>
  );
}
