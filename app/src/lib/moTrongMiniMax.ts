/**
 * CẦU RETOUCH → MINIMAX: ẢNH ĐÃ CHỈNH LÀM KHUNG ĐẦU F2V (HM-AI-18).
 *
 * «Ảnh cưới chuyển động» cho mạng xã hội ngay từ tấm đã chỉnh: Boss bấm một nút trong tab AI của
 * Retouch, engine xuất ảnh hiện tại (đã chỉnh, sRGB, KHÔNG lớp design) về ĐÚNG khổ F2V gần nhất,
 * cắt lấy mặt làm tâm; MiniMax nhận PNG làm khung đầu, đổi sang tab F2V; Boss tự gõ prompt và
 * tự bấm Generate (một lượt là 15–18 phút GPU — app không bao giờ tự bấm).
 * Ý UX tham khảo Pixelle-Video (Apache-2.0) `pixelle_video/pipelines/asset_based.py:693-705`.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO PHẢI CẮT ĐÚNG KHỔ TRƯỚC KHI GIAO — ĐÃ TRA MÃ h3 (pin `8974cc0`), KHÔNG ĐOÁN
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * `h3.c:1224-1230` đọc khung ĐẦU bằng `H3_IMAGE_FIT_STRETCH` (`h3_ffmpeg.c:183-185`:
 * `scale=W:H:flags=lanczos`, KHÔNG giữ tỉ lệ), còn khung CUỐI dùng `H3_IMAGE_FIT_COVER`. Tức một
 * ảnh dọc 2:3 thả vào F2V 16:9 (khổ mặc định) bị KÉO NGANG 2,63 lần ở khung 0 — mặt khách bè ra,
 * và «khung 0 luôn đúng bằng ảnh vào» (`docs/WS-MINIMAX.md` §3.2). Nên cầu này chọn khổ F2V GẦN
 * NHẤT với khung ảnh (`chonKho` phía MiniMax — bảng `ASPECT_SIZES` là một nguồn) và bắt engine
 * cắt đúng tỉ lệ ấy trước; phép kéo của h3 khi đó chỉ còn là phép thu đều hai chiều.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * RANH GIỚI WORKSPACE — cùng khuôn `lib/moTrongFastCut.ts` / `lib/dropRouter.ts`
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Retouch KHÔNG import `src/minimax/**`. MiniMax đăng ký MỘT cửa nhận ở đây (`datCuaNhanKhungDau`,
 * gỡ có kiểm danh tính như `registerDropZone`), ngay lúc module MiniMax nạp — store MiniMax sống
 * ở mức module nên cửa phải sống cả khi workspace CHƯA mount (Retouch đang mở). Retouch bơm vào
 * một CỬA XUẤT (`CuaXuatKhungDau`, vỏ app dựng — đã chốt ảnh + params lúc bấm, cùng lẽ
 * `captureKhoGoc` của HM-AI-09). File này chỉ điều phối: hỏi bận → đo khung → chọn khổ → xuất →
 * hỏi bận LẦN NỮA (sau `await`) → giao → đổi workspace. Cú đổi workspace cũng do bên gọi bơm vào
 * (`doiSangMiniMax`) — file này không import store vỏ app, để gate nạp nó bằng `tsx` được.
 * Gate `check:minimax:khungdau` đếm: không file Retouch nào import `minimax/`, MiniMax chỉ biết
 * cầu qua file này.
 */
/** Khổ F2V đích — `tiLe` là nhãn tỉ lệ của MiniMax (`'9:16'`…), hai số là khổ ra thật của h3. */
export interface KhoKhungDauF2V {
  tiLe: string;
  width: number;
  height: number;
}

/** Cửa nhận phía MiniMax — đăng ký một lần lúc module MiniMax nạp. */
export interface CuaNhanKhungDau {
  /** Đang có lượt sinh (hoặc đang huỷ) — cầu từ chối, không lặng lẽ thay đầu vào. */
  dangBan(): boolean;
  /** Khổ F2V gần nhất cho một khung `w × h` (px) — đọc bảng khổ của MiniMax, không chép. */
  chonKho(w: number, h: number): KhoKhungDauF2V;
  /** Đặt tab F2V + khổ + khung đầu = `path`. `'BUSY'` = từ chối, store không đổi. */
  nhan(path: string, kho: KhoKhungDauF2V): 'BUSY' | null;
}

let cuaNhan: CuaNhanKhungDau | null = null;

/** MiniMax gọi. Trả hàm gỡ — gỡ có KIỂM DANH TÍNH (bài học StrictMode của `registerDropZone`). */
export function datCuaNhanKhungDau(cua: CuaNhanKhungDau): () => void {
  cuaNhan = cua;
  return () => {
    if (cuaNhan === cua) cuaNhan = null;
  };
}

/**
 * Kế hoạch xuất một khung đầu — thuần, gate soi từng phép làm tròn.
 *
 * `canhChay` là khổ NẠP của lượt pipeline (`settings.maxLongEdge` + `fastResize`): đủ để SAU khi
 * engine cắt về `tiLe` còn ≥ khổ đích (dư 2% cho các phép làm tròn của `_load_size_for`), rồi
 * `_fit_export` của kênh thu ĐÚNG về khổ đích bằng INTER_AREA — và KHÔNG nhỏ hơn `NAP_TOI_THIEU`.
 * `null` = ảnh không lớn hơn khổ nạp ấy ⇒ chạy khổ gốc, không phóng (h3 tự phóng đều hai chiều khi
 * tỉ lệ đã khớp).
 */
export interface KeHoachXuatKhungDau {
  kho: KhoKhungDauF2V;
  /** w/h đích — `settings.kenh[0].tiLe`, engine cắt bám mặt (`_ep_ti_le` kiểu `'cat'`). */
  tiLe: number;
  /** Cạnh dài của file ra — `settings.kenh[0].maxLongEdge`. */
  canhDai: number;
  canhChay: number | null;
}

/** Dư cho phép làm tròn khổ nạp — thiếu một pixel là `_fit_export` không phóng, file ra hụt khổ. */
const HE_SO_DU = 1.02;

/**
 * Khổ nạp TỐI THIỂU của đường «Nhanh» = khổ «Vừa» của hộp thoại Xuất (`EXPORT_LONG_EDGE.medium`
 * ở `lib/designRender.ts` — gate `check:minimax:khungdau` ghim hai số bằng nhau; không import vì
 * file ấy kéo theo store vỏ app). Retouch chạy ở ĐÚNG khổ mà xuất thường ngày của Boss chạy, nên
 * khung đầu mang đúng «ảnh đã chỉnh» ấy. ĐO 24/09 (2 ảnh 44,8 MP, preset nữ, so với khổ gốc thu về
 * 864×1152): nạp 1322 (vừa đủ khổ) lệch mean 1,19–1,28/255 · p99 11/255; nạp 2560 lệch mean
 * 0,65–0,66/255 · p99 6/255, giá 7–8 s so với 16–55 s của khổ gốc (máy tải ~22).
 */
export const NAP_TOI_THIEU = 2560;

export function keHoachXuatKhungDau(w: number, h: number, kho: KhoKhungDauF2V): KeHoachXuatKhungDau {
  if (!(w > 0 && h > 0 && kho.width > 0 && kho.height > 0)) throw new Error('Invalid frame size');
  const tiLe = kho.width / kho.height;
  // Phần khung còn lại sau khi cắt về `tiLe` (px khổ gốc) — cùng hai nhánh với `_ep_ti_le`.
  const cw = w / h > tiLe ? h * tiLe : w;
  const s = kho.width / cw;
  const nap = s >= 1 ? null : Math.max(NAP_TOI_THIEU, Math.ceil(Math.max(w, h) * s * HE_SO_DU));
  return {
    kho,
    tiLe,
    canhDai: Math.max(kho.width, kho.height),
    canhChay: nap !== null && nap < Math.max(w, h) ? nap : null,
  };
}

/** Cửa XUẤT phía Retouch — vỏ app dựng, đã chốt ảnh + params ngay lúc bấm. */
export interface CuaXuatKhungDau {
  /** Khổ khung sau cắt/xoay của ảnh, px khổ gốc (`POST /render-size`). */
  khung(): Promise<{ w: number; h: number }>;
  /** Chạy một job một kênh theo kế hoạch, trả đường PNG engine đã ghi. */
  xuat(ke: KeHoachXuatKhungDau): Promise<string>;
}

export type MaLoiMoTrongMiniMax = 'CHUA_NOI' | 'BUSY' | 'KHUNG_HONG' | 'XUAT_HONG';

export type KetQuaMoTrongMiniMax =
  | { ok: true; path: string; kho: KhoKhungDauF2V }
  | { ok: false; code: MaLoiMoTrongMiniMax; chiTiet?: string };

let dangGui = false;

function loiChu(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/**
 * Bấm «Mở trong MiniMax». Không bao giờ ném — mọi ca trả mã cho UI dịch.
 * Chỉ đổi workspace khi MiniMax ĐÃ nhận khung đầu.
 */
export async function moAnhTrongMiniMax(
  cua: CuaXuatKhungDau,
  doiSangMiniMax: () => void,
): Promise<KetQuaMoTrongMiniMax> {
  const nhan = cuaNhan;
  if (!nhan) return { ok: false, code: 'CHUA_NOI' };
  // Hai cú bấm dồn chỉ ra MỘT lượt xuất; đang sinh thì từ chối TRƯỚC khi tốn một lượt xuất.
  if (dangGui || nhan.dangBan()) return { ok: false, code: 'BUSY' };
  dangGui = true;
  try {
    let khung: { w: number; h: number };
    try {
      khung = await cua.khung();
    } catch (e) {
      return { ok: false, code: 'KHUNG_HONG', chiTiet: loiChu(e) };
    }
    const kho = nhan.chonKho(khung.w, khung.h);
    let path: string;
    try {
      path = await cua.xuat(keHoachXuatKhungDau(khung.w, khung.h, kho));
    } catch (e) {
      return { ok: false, code: 'XUAT_HONG', chiTiet: loiChu(e) };
    }
    // Hỏi LẠI sau `await`: một lượt sinh có thể đã bắt đầu trong lúc engine xuất.
    const nhanSau = cuaNhan;
    if (!nhanSau) return { ok: false, code: 'CHUA_NOI' };
    if (nhanSau.nhan(path, kho) === 'BUSY') return { ok: false, code: 'BUSY' };
    doiSangMiniMax();
    return { ok: true, path, kho };
  } finally {
    dangGui = false;
  }
}
