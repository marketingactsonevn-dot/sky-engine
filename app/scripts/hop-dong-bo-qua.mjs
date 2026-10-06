/**
 * HỢP ĐỒNG «BỎ QUA» CỦA GATE — một dấu duy nhất để cổng cha tách BỎ QUA khỏi XANH.
 *
 * Một gate thiếu điều kiện tiên quyết (chưa dựng sidecar ffmpeg, chưa có sky-h3-bridge, chưa đóng
 * gói engine) được phép không đo — máy mới clone hay CI không có những thứ ấy. Nhưng trước đây nó
 * thoát 0 kèm một câu «bỏ qua» viết mỗi nơi một kiểu, và `check:tatca` đếm nó là ✓ có ≥ 1 phép:
 * một bảng «tất cả xanh» có thể mang năm gate chưa hề chạy.
 *
 * Hợp đồng:
 *   · Bỏ qua CẢ GATE: in đúng một dòng bắt đầu bằng `⊘ BỎ QUA — <lý do>` rồi thoát 0, trước khi đo
 *     bất cứ gì. Cổng cha đếm nó vào cột ⊘ riêng (không vào ✓, không vào ✗), không cộng phép, và
 *     không ghi nó vào sổ mốc từng gate.
 *   · Bỏ qua MỘT CA trong gate (các ca khác vẫn đo): in `⊘ BỎ QUA MỘT PHẦN — <lý do>`. Gate vẫn là
 *     ✓, cổng cha liệt kê nó ở cuối lượt để người đọc biết ca nào chưa được hỏi.
 * Thân `package.json` viết bằng shell thì `echo '⊘ BỎ QUA — …'` là đủ.
 *
 * Chỉ dùng cho điều kiện tiên quyết VẬT LÝ vắng mặt. Thiếu một file mã nguồn của chính app không
 * bao giờ là «bỏ qua» — đó là ĐỎ.
 */

export const DAU_BO_QUA = '⊘ BỎ QUA —';
export const DAU_BO_QUA_MOT_PHAN = '⊘ BỎ QUA MỘT PHẦN —';

/** Khớp dòng bỏ-qua-cả-gate trong output (đầu dòng, sau khi đã gọt mã màu). */
export const RE_BO_QUA = /^⊘ BỎ QUA —/m;
/** Khớp dòng bỏ-qua-một-ca. */
export const RE_BO_QUA_MOT_PHAN = /^⊘ BỎ QUA MỘT PHẦN —.*$/gm;

/** Bỏ qua cả gate: in dấu rồi thoát 0. Gọi TRƯỚC mọi phép đo, ngoài mọi khối try/finally. */
export function boQuaCaGate(lyDo) {
  console.log(`${DAU_BO_QUA} ${lyDo}`);
  process.exit(0);
}

/** Bỏ qua một ca: chỉ in dấu, gate chạy tiếp các ca còn lại. */
export function boQuaMotPhan(lyDo) {
  console.log(`${DAU_BO_QUA_MOT_PHAN} ${lyDo}`);
}
