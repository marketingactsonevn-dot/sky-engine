/**
 * «DÙNG LẠI THAM SỐ» — MỘT NGUỒN cho cả ba chỗ mời người dùng chạy lại một lượt cũ.
 *
 * VÌ SAO TÁCH RA (28/08, mũi FOOTER): logic này sinh ra trong `HistoryPanel` và ở đó nó là một
 * handler dài 8 dòng gọi 8 setter. Đợt này dải đáy VÀ thẻ trong ngăn Thư viện cũng phải mời
 * «dùng lại» được (lệnh Đại ca: hover hiện hành động — mở thư mục · xoá · dùng lại tham số).
 * Chép cái handler ấy ra hai chỗ nữa là ba bản của cùng một phép khôi phục: ngày ai đó thêm một
 * trường vào bản ghi (ví dụ khung cuối của F2V), hai bản sẽ âm thầm khôi phục THIẾU, và người
 * dùng chạy lại ra một video khác mà không hiểu vì sao. Một hàm, ba chỗ gọi.
 *
 * VÌ SAO NẰM Ở `services/` CHỨ KHÔNG PHẢI `core/`: nó GHI vào store. `core/` trong workspace này
 * là tầng thuần (types · presets · timing · validation) và không file nào ở đó import store —
 * giữ đúng ranh ấy thì mọi phép của `core/` còn chạy được ngoài React. `services/` vốn đã là
 * tầng «đụng store» (historyService · generateService · modelService).
 *
 * VÌ SAO `useStore.getState()` CHỨ KHÔNG PHẢI HOOK: đây là một HÀNH ĐỘNG do cú bấm châm ngòi,
 * không phải một phép đăng ký. Gọi qua getState thì component không phải nhớ đăng ký 8 setter
 * (mỗi setter là một selector nữa, và selector thừa là lượt vẽ thừa). Cùng đường mà
 * `historyService`/`mockAdapter` đã đi.
 *
 * KHÔNG KHÔI PHỤC REFERENCE/ANCHOR — cố ý, đúng luật privacy §21 đã ghi ở đầu `HistoryPanel`:
 * bản ghi chỉ giữ TÊN HIỂN THỊ của file tham chiếu, không giữ đường đĩa. Giả vờ khôi phục được
 * là dựng một khay tham chiếu trỏ vào hư không.
 */
import { ASPECT_SIZES } from '../core/presets';
import { actualSecondsForFrames, frameCountForSeconds, MINIMAX_FPS } from '../core/timing';
import type { MiniMaxAspect, MiniMaxHistoryItem } from '../core/types';
import { useStore } from '../store/useStore';

/** width×height → aspect của UI; bản ghi lạ (file sửa tay) thì trả null và người gọi bỏ qua. */
export function aspectForSize(width: number, height: number): MiniMaxAspect | null {
  for (const [aspect, size] of Object.entries(ASPECT_SIZES)) {
    if (size.width === width && size.height === height) return aspect as MiniMaxAspect;
  }
  return null;
}

/**
 * frames → durationSec sao cho chọn lại đúng SỐ FRAME cũ.
 *
 * Số tròn chỉ được nhận khi nó TÁI LẬP đúng số frame — nếu không thì giữ số lẻ trung thực. Một
 * «10 giây» làm tròn mà ra 241 frame thay vì 243 là một lượt chạy KHÁC đội lốt lượt cũ.
 */
export function durationForFrames(frames: number): number {
  const tron = Math.round(actualSecondsForFrames(frames));
  if (tron > 0 && frameCountForSeconds(tron) === frames) return tron;
  return Math.round(((frames - 0.5) / MINIMAX_FPS) * 100) / 100;
}

/**
 * Dựng lại TRỌN bối cảnh của một lượt chạy vào cụm Create: prompt · mode · quality · seed ·
 * memory mode · aspect (suy từ width×height) · duration (suy từ frames).
 *
 * Aspect KHÔNG khớp bảng thì để nguyên tỉ lệ đang chọn thay vì ép bừa một cái gần đúng — người
 * dùng nhìn thấy tỉ lệ mình đang có, không phải một tỉ lệ do máy đoán hộ.
 */
export function applyRunAgain(item: MiniMaxHistoryItem): void {
  const st = useStore.getState();
  st.setMode(item.mode);
  st.setPrompt(item.prompt);
  st.setPreset(item.preset);
  st.setSeed(item.seed);
  st.setMemoryMode(item.memoryMode);
  const aspect = aspectForSize(item.width, item.height);
  if (aspect !== null) st.setAspect(aspect);
  st.setDurationSec(durationForFrames(item.frames));
}

/**
 * «TIẾP CẢNH» (HM-AI-01) — dựng lượt KẾ của một chuỗi cảnh: `applyRunAgain` (prompt ·
 * chất lượng · seed · bộ nhớ · khổ · độ dài của lượt cũ — cùng MỘT hàm khôi phục, không bản
 * thứ hai) rồi đặt tab F2V với KHUNG ĐẦU = khung cuối thật của video vừa xong (PNG do Rust
 * trích, `services/tiepCanh.ts`). Không bấm sinh: người dùng xem lại rồi tự bấm Generate.
 *
 * KHUNG CUỐI (ảnh neo đích) ĐANG ĐẶT trong nháp F2V được GIỮ: hồ sơ I3 (`docs/WS-MINIMAX.md`) đo
 * được có khung cuối thì 6 bước vẫn giữ chủ thể — một chuỗi cảnh neo cùng một ảnh đích là ca dùng
 * thật, bắt chọn lại ảnh ấy mỗi cảnh là phạt người dùng. Từ 26/09 không cần nhớ tay khung cuối
 * nữa: đổi tab cất/trả nháp F2V nguyên bộ (`setModeTab`), nên `setMode('i2v')` đã trả nó về —
 * kể cả khi người dùng đang đứng ở tab khác lúc bấm.
 */
export function applyContinueFromLastFrame(item: MiniMaxHistoryItem, framePath: string): void {
  applyRunAgain(item);
  const st = useStore.getState();
  st.setMode('i2v');
  st.setFirstFrame(framePath);
}
