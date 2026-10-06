/**
 * MỞ MỘT FILE TRÊN ĐĨA LÀM NGUỒN FAST CUT — MỘT cơ chế cho mọi workspace khác (HM-AI-01).
 *
 * TRƯỚC FILE NÀY CÓ HAI CỬA cho cùng một việc: Download chuyển sang Cut rồi THỬ LẠI mỗi 50 ms
 * tối đa 2 s (`download/host.ts`, DL-08), còn cầu của Cut xếp HÀNG CHỜ và rút đúng lúc
 * CutWorkspace đăng ký vùng thả (`cut/host.ts`). MiniMax sắp thành khách thứ ba; chép thêm một
 * cửa nữa là ba luật cho một việc. Nay cả ba đi qua đây, theo khuôn HÀNG CHỜ THEO SỰ KIỆN MOUNT
 * (mount là sự kiện có thật để bám vào — hẹn giờ thì phải đoán Cut mount mất bao lâu, và bản 2 s
 * nói «Fast Cut chưa mở kịp» cho một lần mount chậm vốn vẫn sẽ tới).
 *
 * RANH GIỚI WORKSPACE KHÔNG ĐỔI (§I-7 of `docs/BAY-CHUNG.md`): file này ở
 * `lib/` — tầng dùng chung — nên Download và MiniMax gọi được mà không import `src/cut/**`. Cut
 * đọc hàng chờ qua cầu của nó (`cut/host.ts` → `takePendingSourcePaths`), không import thẳng.
 * Gate `check:cut:handoff` đếm: ngoài `src/cut/**`, `deliverToZone('cut-source'` chỉ nằm ở file này
 * (bên trong Cut chỉ nút MỞ VIDEO đưa ảnh vào vùng của chính nó — không đổi workspace, không xếp
 * hàng), và không file nào trong `src/minimax` / `src/download` import `cut/`.
 *
 * Luật định tuyến nguồn (thay khi trống, NỐI THÊM khi đã có) vẫn chỉ có MỘT bản: vùng
 * `cut-source` → `loadDroppedPath` → `routeLoad` trong Cut, y như một file thả từ Finder.
 */
import { useStore as useHostStore } from '../store/useStore';
import { deliverToZone } from './dropRouter';

/** Đường file chờ CutWorkspace mount — module-level, sống cùng registry vùng thả. */
const hangCho: string[] = [];

/** `bi-chan` = guard của bên gọi từ chối (bên gọi đã tự nói lý do) · `da-giao` = Cut đang mở,
    giao ngay · `xep-hang` = Cut chưa mount, file nằm chờ tới lúc vùng thả đăng ký. */
export type KetQuaMoTrongFastCut = 'bi-chan' | 'da-giao' | 'xep-hang';

/**
 * Chuyển sang Fast Cut rồi giao `path` cho vùng thả `cut-source`.
 *
 * `biChan` là GUARD CỦA BÊN GỌI (Download: «còn mục đang tải thì không rời»), truyền vào làm tham
 * số thay vì chép vào đây — mỗi workspace biết việc dở của mình, file này không biết. Trả `true`
 * = chặn; bên gọi tự nói câu của nó trước khi trả.
 */
export function moTrongFastCut(path: string, biChan?: () => boolean): KetQuaMoTrongFastCut {
  if (biChan?.()) return 'bi-chan';
  useHostStore.getState().setWorkspace('cut');
  if (deliverToZone('cut-source', { paths: [path], files: [], text: null })) return 'da-giao';
  if (!hangCho.includes(path)) hangCho.push(path);
  return 'xep-hang';
}

/** CutWorkspace (qua `cut/host.ts`) gọi NGAY SAU khi đăng ký vùng `cut-source`: trả và xoá hàng chờ. */
export function rutHangChoFastCut(): string[] {
  return hangCho.splice(0, hangCho.length);
}
