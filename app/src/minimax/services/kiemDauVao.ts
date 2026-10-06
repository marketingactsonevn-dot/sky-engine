/**
 * ĐO LẠI FILE ĐẦU VÀO SAU MỖI LẦN ĐỔI TAB (26/09) — nửa «file mất» của việc giữ nháp theo tab.
 *
 * Từ 26/09 `setModeTab` CẤT khung đầu/cuối và khay tham chiếu thay vì xoá (xem store). Nháp cất
 * có thể nằm đó cả buổi, và trong lúc ấy file gốc bị dời/xoá ngoài Finder. Không đo lại thì bản
 * nháp trả về trỏ vào hư không, nút Tạo vẫn sáng, và h3 chỉ vấp khi mở ảnh — SAU khi đã nạp
 * model (hàng chục giây tới vài phút). Nên mỗi lần tab đổi, đo đúng các đường đang dùng bằng
 * `minimax_probe_outputs` (Rust `is_file`, lệnh sẵn có của badge «File not found»), gỡ file mất
 * khỏi nháp và NÓI ra tên nó (`dauVaoMat` → câu dưới nút Tạo). Không lặng lẽ, không đoán.
 *
 * Nghe `modeTab` qua `subscribe` chứ không đeo vào `ModeTabs`: «Use again», «Tiếp cảnh», cầu
 * Retouch cũng đổi tab — một tai nghe ở store bắt MỌI cửa, một handler ở nút chỉ bắt một cửa.
 * Ngoài vỏ Tauri (bản web, gate jsdom) không có đĩa để hỏi ⇒ không treo tai nghe.
 */
import * as host from '../host';
import { useStore } from '../store/useStore';

let daKhoiDong = false;

export function initKiemDauVao(): void {
  if (daKhoiDong) return;
  daKhoiDong = true;
  if (!host.isTauri()) return;
  useStore.subscribe((s, truoc) => {
    if (s.modeTab !== truoc.modeTab) void kiemDauVao();
  });
}

/** Đo các đường ĐANG DÙNG; file mất thì gỡ khỏi nháp (cả trường đang dùng lẫn nháp cất). `hoi`
    thay được để gate diễn không cần Rust. Lỗi IPC thì im — không đo được không phải bằng chứng mất. */
export async function kiemDauVao(
  hoi: (paths: string[]) => Promise<boolean[]> = host.probeOutputs,
): Promise<void> {
  const s = useStore.getState();
  const paths = [s.firstFramePath, s.lastFramePath, ...s.references.map((r) => r.path)].filter(
    (p): p is string => p !== null,
  );
  if (paths.length === 0) return;
  let con: boolean[];
  try {
    con = await hoi(paths);
  } catch (e) {
    console.error('[minimax] đo file đầu vào hỏng:', host.errorCodeOf(e));
    return;
  }
  useStore.getState().boDauVaoMat(paths.filter((_, i) => con[i] === false));
}
