/**
 * THE APP-WIDE MODEL DOWNLOAD LEDGER (Config Hub).
 *
 * VÌ SAO LÀ MỘT STORE CHỨ KHÔNG PHẢI `useState` TRONG THẺ: `FoldCard` đóng thì thân KHÔNG MOUNT,
 * và Trung tâm cấu hình đóng là cả cây ModelCard biến mất. Một lượt tải 574 MB (whisper) hay
 * 7 GB (sd.cpp) giữ tiến độ trong component là rời tab một cái là mất số — promise vẫn chạy
 * nhưng không ai còn nghe. Nên tiến độ sống ở đây; ModelCard chỉ ĐỌC.
 *
 * MỘT VIỆC MỘT LÚC CHO CẢ APP: `ho !== null` nghĩa là đang bận — mọi nút Xoá/Đổi/Dời của cả ba
 * họ khoá theo cờ này (Rust cũng có `DANG_BAN` riêng của từng module; đây là tầng UI để không
 * bắt người dùng bấm rồi nhận câu lỗi). MiniMax có bộ tải riêng trong store của nó (`dlPackage`)
 * — chỗ gọi hỏi cả hai khi cần biết «có gì đang tải không».
 *
 * Trường PHẲNG, mỗi selector trả một nguyên thuỷ — luật `check:selectors`.
 */
import { create } from 'zustand';

/**
 * `esrgan` = trọng số phóng to AI của Retouch (04/09) — họ thứ tư.
 * `yolox`  = trọng số dò vật thể của Retouch (04/09) — họ thứ NĂM, cùng một sổ tải.
 * `depth`  = model chiều sâu của Retouch (04/09) — họ thứ SÁU, dùng cho hai núm ánh sáng 3D.
 * `sam`    = trọng số chọn vùng SAM 2.1 của Retouch (04/09 chiều) — họ thứ TÁM. Bốn file trong
 *            một lượt tải, nên `fileXong`/`fileTong` của sổ này thật sự có việc để làm.
 * `gdino`  = trọng số dò theo mô tả Grounding DINO tiny (05/09) — họ thứ CHÍN, hai file (ONNX
 *            719 MB + `vocab.txt`), kho riêng `GDINO` để dời độc lập vì nó to nhất trong các kho Retouch.
 *
 * Cùng sổ chứ không cùng KHO: mỗi họ có `*-settings.json` riêng và dời được độc lập (xem đầu
 * `src-tauri/src/yolox.rs`). Sổ này chỉ trả lời «app đang bận tải cái gì», và câu ấy phải là MỘT
 * cho cả app — nếu không thì hai thẻ cùng cho bấm Tải và hai `curl` cùng ghi vào một ổ.
 */
export type HoModel = 'whisper' | 'sdcpp' | 'minimax' | 'esrgan' | 'yolox' | 'depth'
  | 'facerestore' | 'sam' | 'gdino';
export type ViecModel = 'tai' | 'doi-kho';
export type TrangThaiViec = 'downloading' | 'paused' | 'verifying' | 'moving' | 'failed';
export type KetCuoiViec = 'xong' | 'huy';

export interface ModelRegistryState {
  ho: HoModel | null;
  artifactId: string | null;
  viec: ViecModel | null;
  trangThai: TrangThaiViec | null;
  /** Mã để huỷ (task id whisper, id lượt tải sd.cpp). */
  taskId: string | null;
  phanTram: number | null;
  daTai: number;
  tong: number;
  tocDoBps: number | null;
  etaSec: number | null;
  fileXong: number;
  fileTong: number;
  loi: string | null;
  /** Đổi mỗi khi một việc KẾT THÚC (xong/lỗi/huỷ) — thẻ dùng làm cớ hỏi lại trạng thái đĩa. */
  nhipKetThuc: number;
  /**
   * Việc VỪA kết thúc bằng gì — `xong` · `huy`, `null` khi chỗ gọi không nói (dọn sổ trước lượt
   * Thử lại). Chip việc nền (HM-AI-02, `lib/chipNenModel.ts`) đọc nó để nói «Đã tải model» thay vì
   * im lặng biến mất; chỉ ĐÚNG chỗ gọi mới biết promise của nó về vì xong hay vì bị huỷ.
   */
  ketCuoi: KetCuoiViec | null;

  batDau(args: { ho: HoModel; artifactId: string; viec: ViecModel; taskId: string; tong: number }): void;
  tienDo(args: { daTai?: number; phanTram?: number | null; fileXong?: number; fileTong?: number; trangThai?: TrangThaiViec }): void;
  datTrangThai(trangThai: TrangThaiViec): void;
  loiViec(loi: string): void;
  /** Rút việc khỏi sổ. `ket` tuỳ chọn — vắng thì chip biến mất không kèm câu kết. */
  ketThuc(ket?: KetCuoiViec): void;
}

const RONG = {
  ho: null, artifactId: null, viec: null, trangThai: null, taskId: null,
  phanTram: null, daTai: 0, tong: 0, tocDoBps: null, etaSec: null, fileXong: 0, fileTong: 0, loi: null,
  ketCuoi: null,
} as const;

/* Tốc độ = đạo hàm hai nhịp, làm mượt EMA 0.3 — cùng công thức modelService của MiniMax. Giữ
   ngoài store để mỗi nhịp tiến độ không ghi thêm hai trường chỉ để tính. */
let mauTruoc: { atMs: number; bytes: number } | null = null;
let ema: number | null = null;
function tocDo(bytes: number, nowMs: number): number | null {
  if (mauTruoc === null || bytes < mauTruoc.bytes) {
    mauTruoc = { atMs: nowMs, bytes };
    ema = null;
    return null;
  }
  const dt = nowMs - mauTruoc.atMs;
  if (dt < 250) return ema;
  const tho = ((bytes - mauTruoc.bytes) * 1000) / dt;
  ema = ema === null ? tho : ema + 0.3 * (tho - ema);
  mauTruoc = { atMs: nowMs, bytes };
  return ema;
}

export const useModelRegistry = create<ModelRegistryState>((set, get) => ({
  ...RONG,
  nhipKetThuc: 0,

  batDau({ ho, artifactId, viec, taskId, tong }) {
    mauTruoc = null;
    ema = null;
    set({
      ...RONG, ho, artifactId, viec, taskId, tong,
      trangThai: viec === 'doi-kho' ? 'moving' : 'downloading',
      phanTram: 0,
    });
  },

  tienDo({ daTai, phanTram, fileXong, fileTong, trangThai }) {
    const s = get();
    if (s.ho === null) return;
    const tong = s.tong;
    const da = daTai ?? (phanTram != null && tong > 0 ? Math.round((phanTram / 100) * tong) : s.daTai);
    const pt = phanTram !== undefined ? phanTram : tong > 0 ? Math.min(100, Math.round((da / tong) * 100)) : s.phanTram;
    const bps = tocDo(da, Date.now());
    const eta = bps !== null && bps > 0 && tong > da ? (tong - da) / bps : null;
    set({
      daTai: da, phanTram: pt, tocDoBps: bps, etaSec: eta,
      fileXong: fileXong ?? s.fileXong, fileTong: fileTong ?? s.fileTong,
      trangThai: trangThai ?? s.trangThai,
    });
  },

  datTrangThai(trangThai) {
    if (get().ho === null) return;
    set({ trangThai, tocDoBps: null, etaSec: null });
  },

  loiViec(loi) {
    set({ trangThai: 'failed', loi, tocDoBps: null, etaSec: null });
  },

  ketThuc(ket) {
    mauTruoc = null;
    ema = null;
    set((s) => ({ ...RONG, nhipKetThuc: s.nhipKetThuc + 1, ketCuoi: ket ?? null }));
  },
}));
