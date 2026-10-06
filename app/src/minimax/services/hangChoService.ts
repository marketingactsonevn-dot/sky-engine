/**
 * HÀNG CHỜ SERVICE — cầu giữa sổ hàng chờ Rust và store (HM-AI-16 — quyết định 32f).
 *
 * «Tối xếp 5–10 cảnh, sáng có đủ clip để dựng.» Sổ, thợ, luật xác sống, bia mộ đều ở Rust
 * (`src-tauri/src/minimax/hangcho.rs`). File này KHÔNG giữ sổ thứ hai: store cầm một bản sao
 * CHỈ ĐỌC (`hangCho`), thay nguyên khối mỗi lần kênh `minimax://queue` phát hoặc một lệnh trả
 * về — mọi thay đổi đi qua lệnh Rust rồi về lại đây.
 *
 * Lượt mà thợ giao được sân khấu NHẬN qua `generateService.nhanLuotHangCho` — cùng thanh %, cùng
 * nút Dừng, cùng bản ghi lịch sử (`completeGenerate`) với nút Tạo. `WS-MINIMAX` dặn «đừng chắp vá
 * vào generateService»: nên service này không gọi `minimax_generate`, không đụng tai nghe event
 * generate, chỉ trao requestId cho đúng cửa mà generateService mở ra.
 *
 * NGOÀI VỎ TAURI: không có hàng chờ (không có thợ nào chạy thật) — mọi hành động trả mã
 * `NOT_DESKTOP`, UI mờ kèm lý do (luật «KHÔNG NÚT GIẢ»).
 */

import { useStore } from '../store/useStore';
import { validateRequest, type MiniMaxValidationCode } from '../core/validation';
import type { MiniMaxGenSnapshot } from '../core/types';
import * as host from '../host';
import type { MiniMaxQueue, MiniMaxQueueItem } from '../host';
import { dungRequest, ketCucHangCho, nhanLuotHangCho } from './generateService';

let daKhoiDong = false;

/** Trạng thái đã kết thúc của một mục — khớp `TrangThaiMuc::da_ket_thuc` bên Rust. */
export function mucDaKetThuc(m: MiniMaxQueueItem): boolean {
  return m.state === 'done' || m.state === 'failed' || m.state === 'cancelled' || m.state === 'interrupted';
}

/** Idempotent (khuôn `initGenerateService`). Workspace gọi lúc mở; ngoài vỏ thì không làm gì. */
export function initHangChoService(): void {
  if (daKhoiDong) return;
  daKhoiDong = true;
  if (!host.isTauri()) return;
  void host.onQueueEvent(apSo);
  // Webview nạp lại giữa đêm (dev) hay mở workspace lần đầu: hỏi sổ một lần — mục đang chạy (nếu
  // có) được sân khấu nhận lại, thanh % sống tiếp từ event kế.
  void host
    .queueList()
    .then(apSo)
    .catch((e) => console.error('[minimax] đọc hàng chờ hỏng:', host.errorCodeOf(e)));
}

/**
 * Áp MỘT bản sổ từ Rust: thay bản sao trong store, rồi trao lượt đang chạy (nếu có) cho sân khấu
 * và báo kết cục cho lượt sân khấu đang giữ nếu sổ nói nó đã xong mà kênh generate im lặng.
 * Xuất ra để gate diễn đúng đường event mà không cần Rust.
 */
export function apSo(q: MiniMaxQueue): void {
  useStore.getState().setHangCho(q);
  for (const m of q.items) {
    if (m.requestId === undefined) continue;
    if (m.state === 'running') {
      nhanLuotHangCho(m.requestId, m.snapshot as MiniMaxGenSnapshot, m.seed ?? null, m.startedAt ?? Date.now());
    } else if (mucDaKetThuc(m)) {
      ketCucHangCho(
        m.requestId,
        m.state as 'done' | 'failed' | 'cancelled' | 'interrupted',
        m.outputPath ?? null,
        m.errorCode ?? null,
      );
    }
  }
}

/** Kết quả của một hành động: `null` = đã xong, chuỗi = mã lỗi (UI dịch thành một câu). */
export type KetQuaHangCho = string | null;

async function goi(f: () => Promise<MiniMaxQueue>): Promise<KetQuaHangCho> {
  if (!host.isTauri()) return 'NOT_DESKTOP';
  try {
    apSo(await f());
    return null;
  } catch (e) {
    const ma = host.errorCodeOf(e);
    console.error('[minimax] hàng chờ:', ma);
    return ma;
  }
}

/**
 * Lý do bản nháp hiện tại CHƯA thêm được làm cảnh nối từ `cha` — `null` = được. Cảnh nối bỏ qua
 * khung đầu/khung cuối/tham chiếu của bản nháp (khung đầu = khung cuối thật của cha, Rust trích
 * lúc tới lượt) và đi ĐÚNG khổ của cha (h3 kéo giãn khung đầu về khổ ra — khác khổ là méo).
 */
export function lyDoCanhNoi(cha: MiniMaxQueueItem | undefined): MiniMaxValidationCode | 'BAD_CHAIN' | null {
  if (cha === undefined || cha.state === 'failed' || cha.state === 'cancelled' || cha.state === 'interrupted') {
    return 'BAD_CHAIN';
  }
  const draft = useStore.getState().requestDraft();
  const codes = validateRequest({
    ...draft,
    mode: 'i2v',
    // Chỗ giữ cho luật «F2V phải có khung đầu» — khung thật do Rust điền lúc tới lượt.
    firstFramePath: '(khung cuối cảnh cha)',
    lastFramePath: null,
    references: [],
    width: cha.request.width,
    height: cha.request.height,
  });
  return codes[0] ?? null;
}

/**
 * «Thêm vào hàng chờ»: chụp bản nháp HIỆN TẠI (cùng hàm chụp của nút Tạo — `chupHienTai`, cùng
 * bộ dựng yêu cầu — `dungRequest`). Không đổi trạng thái sân khấu, không đụng bản nháp: Boss gõ
 * tiếp cảnh sau ngay được. `noiTu` = id mục cha ⇒ cảnh nối.
 */
export async function themVaoHangCho(noiTu: string | null = null): Promise<KetQuaHangCho> {
  if (!host.isTauri()) return 'NOT_DESKTOP';
  const st = useStore.getState();
  const draft = st.requestDraft();
  const chup = st.chupHienTai();
  if (noiTu === null) {
    const codes = validateRequest(draft);
    if (codes.length > 0) return codes[0];
    return goi(() => host.queueAdd(dungRequest(chup, draft), chup, null));
  }
  const cha = st.hangCho?.items.find((m) => m.id === noiTu);
  const lyDo = lyDoCanhNoi(cha);
  if (lyDo !== null || cha === undefined) return lyDo ?? 'BAD_CHAIN';
  const chupNoi: MiniMaxGenSnapshot = {
    ...chup,
    mode: 'i2v',
    width: cha.request.width,
    height: cha.request.height,
    firstFrameName: null,
    lastFrameName: null,
    references: [],
  };
  const request = dungRequest(chupNoi, { ...draft, mode: 'i2v', firstFramePath: null, lastFramePath: null, references: [] });
  return goi(() => host.queueAdd(request, chupNoi, noiTu));
}

export const chayHangCho = (run: boolean) => goi(() => host.queueRun(run));
export const huyMucHangCho = (id: string) => goi(() => host.queueCancel(id));
export const xoaMucHangCho = (id: string) => goi(() => host.queueRemove(id));
export const doiChoMucHangCho = (id: string, len: boolean) => goi(() => host.queueMove(id, len));
export const thuLaiMucHangCho = (id: string) => goi(() => host.queueRetry(id));
