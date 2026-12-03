/*
 * MỞ MỘT FILE TRÊN ĐĨA LÀM NGUỒN FAST CUT — MỘT cơ chế cho mọi workspace khác (HM-AI-01).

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
