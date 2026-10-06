/**
 * CỬA NHẬN KHUNG ĐẦU TỪ RETOUCH (HM-AI-18) — nửa MiniMax của cầu `lib/moTrongMiniMax.ts`.
 *
 * Ba việc, cả ba đọc sự thật SẴN CÓ của MiniMax, không chép:
 *   · `chonKhoF2V` — khổ gần nhất trong `ASPECT_SIZES` (một nguồn với nút tỉ lệ + request). «Gần»
 *     đo bằng |ln(w/h) − ln(W/H)| — đối xứng giữa dọc và ngang: 2:3 cách 3:4 là 0,118, cách 9:16
 *     là 0,154 ⇒ 3:4. Hoà thì lấy khổ đứng trước theo `ASPECT_ORDER`.
 *   · `dangBan` — cùng câu hỏi với «Tiếp cảnh» (`genStatus` generating/cancelling).
 *   · `nhanKhungDauTuRetouch` — tab F2V (dọn tham chiếu theo luật `setModeTab`) + khổ + khung đầu.
 *     Khung cuối cũ bị XOÁ (tắt công tắc): nó thuộc bố cục trước, ghép với ảnh mới là hai chủ thể
 *     khác nhau ở hai đầu clip. KHÔNG tự bấm Generate.
 *
 * Đăng ký ở MỨC MODULE (`dangKyCauRetouch()` gọi ngay khi `MiniMaxWorkspace.tsx` nạp — tức lúc app
 * khởi động, vì `App.tsx` import tĩnh nó): Boss bấm nút ở Retouch khi workspace MiniMax CHƯA mount,
 * mà store MiniMax thì sống ở mức module — cửa nhận phải sống cùng nó.
 */
import { datCuaNhanKhungDau, type KhoKhungDauF2V } from '../../lib/moTrongMiniMax';
import { ASPECT_ORDER, ASPECT_SIZES } from '../core/presets';
import type { MiniMaxAspect } from '../core/types';
import { useStore } from '../store/useStore';

export function chonKhoF2V(w: number, h: number): KhoKhungDauF2V {
  const r = Math.log(w / h);
  let tot: MiniMaxAspect = ASPECT_ORDER[0]!;
  let lech = Infinity;
  for (const a of ASPECT_ORDER) {
    const s = ASPECT_SIZES[a];
    const d = Math.abs(r - Math.log(s.width / s.height));
    if (d < lech - 1e-9) {
      tot = a;
      lech = d;
    }
  }
  return { tiLe: tot, width: ASPECT_SIZES[tot].width, height: ASPECT_SIZES[tot].height };
}

function dangSinh(): boolean {
  const { genStatus } = useStore.getState();
  return genStatus === 'generating' || genStatus === 'cancelling';
}

function laTiLe(x: string): x is MiniMaxAspect {
  return (ASPECT_ORDER as readonly string[]).includes(x);
}

export function nhanKhungDauTuRetouch(path: string, kho: KhoKhungDauF2V): 'BUSY' | null {
  if (dangSinh()) return 'BUSY';
  if (!laTiLe(kho.tiLe)) throw new Error(`Unknown MiniMax aspect ${kho.tiLe}`);
  const st = useStore.getState();
  st.setModeTab('f2v');
  st.setWantEndFrame(false);
  st.setAspect(kho.tiLe);
  st.setFirstFrame(path);
  return null;
}

let daDangKy = false;

/** Gọi một lần ở mức module (idempotent — HMR nạp lại module thì đăng ký đè, không nhân đôi). */
export function dangKyCauRetouch(): void {
  if (daDangKy) return;
  daDangKy = true;
  datCuaNhanKhungDau({ dangBan: dangSinh, chonKho: chonKhoF2V, nhan: nhanKhungDauTuRetouch });
}
