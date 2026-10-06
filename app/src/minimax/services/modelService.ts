/**
 * MODEL SERVICE — the ONLY caller of host.ts for the model branch.
 *
 * Tầng bậc: component → service (file này) → host.ts (invoke/listen) → Rust. Component không
 * biết tên lệnh nào; store không biết Promise nào — service là chỗ duy nhất nơi hai thế giới
 * gặp nhau, đúng khuôn store-là-chủ-vòng-đời của Download.
 *
 * OUTSIDE THE TAURI SHELL (the 5174 browser build, the gates' jsdom, mmDemo): every action falls
 * back to a PURE STATE TRANSITION in the store — the mock behaviour, kept ON PURPOSE so all seven
 * card faces can be reviewed without network/Rust; not one byte goes anywhere. Inside the Tauri
 * shell it is the opposite: NO fake path at all — the card says only what Rust says.
 *
 * SPEED + ETA are derived HERE, not in Rust: Rust only polls the `.part` size at 4 Hz, and speed is
 * presentation. An EMA with factor 0.3 keeps the number from jittering with each poll while still
 * following a real network change; a new file or pack resets the samples — a byte delta between two
 * different files is a meaningless number.
 */

import { useStore } from '../store/useStore';
import type { MiniMaxPackageId } from '../core/types';
import * as host from '../host';
import type { MiniMaxModelDownloadEvent } from '../host';

/* ══════════════════════════════════════════════════════════════════════════════════════════
   TỐC ĐỘ/ETA — đạo hàm từ hai nhịp progress
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/** Hệ số EMA — 0.3 = nhịp mới chiếm 30%: đủ mượt ở 4 Hz, đủ nhạy khi mạng đổi hẳn. */
const EMA_ALPHA = 0.3;

let mauTruoc: { atMs: number; bytes: number; pkg: MiniMaxPackageId } | null = null;
let emaBps: number | null = null;

/** Tách hàm thuần-có-state-module để gate gọi thẳng được; `nowMs` tiêm từ ngoài cho test.
    Trả tốc độ EMA (byte/s) hoặc null khi chưa đủ hai nhịp để đạo hàm. */
export function capNhatTocDo(pkg: MiniMaxPackageId, packageDownloaded: number, nowMs: number): number | null {
  if (mauTruoc === null || mauTruoc.pkg !== pkg || packageDownloaded < mauTruoc.bytes) {
    // Nhịp đầu / đổi gói / byte tụt (Rust retry một file) — chưa có gì để đạo hàm.
    mauTruoc = { atMs: nowMs, bytes: packageDownloaded, pkg };
    emaBps = null;
    return null;
  }
  const dtMs = nowMs - mauTruoc.atMs;
  if (dtMs < 250) return emaBps; // hai event dồn cục — đợi nhịp thật, đừng chia cho ~0
  const bpsTho = ((packageDownloaded - mauTruoc.bytes) * 1000) / dtMs;
  emaBps = emaBps === null ? bpsTho : emaBps + EMA_ALPHA * (bpsTho - emaBps);
  mauTruoc = { atMs: nowMs, bytes: packageDownloaded, pkg };
  return emaBps;
}

/** Reset mẫu tốc độ — gọi khi job dừng/huỷ/xong, và ở đầu mỗi ca test của gate. */
export function resetTocDo(): void {
  mauTruoc = null;
  emaBps = null;
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   KHỞI ĐỘNG — hỏi status một lần + treo tai nghe event, idempotent
   ══════════════════════════════════════════════════════════════════════════════════════════ */

let daKhoiDong = false;

/**
 * Gọi từ MiniMaxWorkspace lúc mount (StrictMode chạy effect hai lần → cờ idempotent, cùng bẫy
 * đã ghi ở initDownloadSettings). Ngoài Tauri là no-op tuyệt đối: thẻ giữ trạng thái store
 * (mặc định notInstalled, hoặc kịch bản mmDemo) — không bịa «checking» cho một câu không ai hỏi.
 */
export function initModelService(): void {
  if (daKhoiDong) return;
  daKhoiDong = true;
  if (!host.isTauri()) return;

  const st = useStore.getState();
  // «Đang hỏi Rust» là trạng thái thật của phiên — hai thẻ nói checking cho tới khi status về.
  st.setPackageState('fl2va', 'checking');
  st.setPackageState('ref2va', 'checking');

  void refreshModelStatus();
  void host.onModelDownload(onDownloadEvent);
}

/** Hỏi lại status — dùng ở khởi động, sau installed/cancelled/failed, sau đổi model root. */
export async function refreshModelStatus(): Promise<void> {
  if (!host.isTauri()) return;
  try {
    const status = await host.modelStatus();
    useStore.getState().applyModelStatus(status);
  } catch (e) {
    // Không hỏi được đĩa thì hai thẻ phải NÓI THẬT là hỏng, kèm mã thô cho tooltip — một thẻ
    // «Not installed» bịa sẽ mời người dùng tải đè lên một store 144 GB đang lành.
    const code = `MODEL_STATUS_FAILED: ${host.errorCodeOf(e)}`;
    const st = useStore.getState();
    st.setPackageError('fl2va', code);
    st.setPackageError('ref2va', code);
  }
}

function onDownloadEvent(evt: MiniMaxModelDownloadEvent): void {
  let speedBps: number | null = null;
  let etaSec: number | null = null;
  if (evt.state === 'downloading' && evt.progress.package !== null) {
    speedBps = capNhatTocDo(evt.progress.package, evt.progress.packageDownloaded, Date.now());
    // ETA từ phần CÒN LẠI của cả gói — người dùng chờ cả gói xong, không chờ từng shard.
    if (speedBps !== null && speedBps > 0 && evt.progress.packageTotal > 0) {
      etaSec = (evt.progress.packageTotal - evt.progress.packageDownloaded) / speedBps;
    }
  } else {
    resetTocDo();
  }
  useStore.getState().applyModelDownloadEvent(evt, speedBps, etaSec);
  // Ba kết cục chạm đĩa — hỏi lại status để freeBytes/presentBytes là số đo, không phải suy diễn.
  if (evt.state === 'installed' || evt.state === 'cancelled' || evt.state === 'failed') {
    void refreshModelStatus();
  }
}

/**
 * Ước tính trước khi tải (04/09) — nuôi `ConfirmDownloadDialog`: cần thêm bao nhiêu, còn bao nhiêu
 * sau khi tải. Ngoài vỏ Tauri hoặc Rust lỗi ⇒ `null`: hộp chỉ in cỡ gói, KHÔNG bịa số.
 */
export async function layUocTinh(pkg: MiniMaxPackageId): Promise<import('../host').MiniMaxDownloadEstimate | null> {
  if (!host.isTauri()) return null;
  try {
    return await host.downloadEstimate(pkg);
  } catch {
    return null;
  }
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   ACTIONS CỦA MODELPANEL — mỗi nút một hàm, lỗi về store chứ không nuốt
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * Bấm DOWNLOAD / Retry. Reject `LICENSE_ACCEPTANCE_REQUIRED` KHÔNG phải lỗi đỏ — đó là cổng
 * license lần đầu: thẻ bày lời chấp nhận, người dùng gật thì đi tiếp qua
 * `acceptLicenseThenDownload`.
 */
export async function downloadPackage(pkg: MiniMaxPackageId): Promise<void> {
  const st = useStore.getState();
  st.setPackageError(pkg, null);
  if (!host.isTauri()) {
    st.setPackageState(pkg, 'downloading'); // duyệt UI thuần ngoài vỏ — xem đầu file
    return;
  }
  try {
    await host.downloadPackage(pkg);
    // Không đổi thẻ ở đây: event `downloading` đầu tiên từ Rust là người đổi — một nguồn.
  } catch (e) {
    if (host.isLicenseRequired(e)) {
      // Attach the official URLs from the payload — the card shows the source for the user to check.
      st.setLicensePrompt(pkg, host.errorUrlsOf(e));
      return;
    }
    st.setPackageError(pkg, host.errorCodeOf(e));
  }
}

/** Người dùng gật license → ghi nhận (persist máy) rồi tải luôn — một cú bấm, không bắt bấm lại. */
export async function acceptLicenseThenDownload(pkg: MiniMaxPackageId): Promise<void> {
  const st = useStore.getState();
  st.setLicensePrompt(null);
  if (!host.isTauri()) {
    st.setPackageState(pkg, 'downloading');
    return;
  }
  try {
    await host.acceptModelLicense();
  } catch (e) {
    st.setPackageError(pkg, host.errorCodeOf(e));
    return;
  }
  await downloadPackage(pkg);
}

/** Đóng lời mời license mà không nhận — thẻ về nguyên trạng, không ghi gì xuống máy. */
export function dismissLicensePrompt(): void {
  useStore.getState().setLicensePrompt(null);
}

/**
 * `NO_ACTIVE_DOWNLOAD` KHÔNG PHẢI LỖI CỦA NGƯỜI DÙNG — nó là «đã ở trạng thái em muốn» (bug săn
 * được 28/08, mũi BUG-A).
 *
 * Hai nút Pause và Cancel là nút bấm được HAI LẦN: nhịp thứ hai tới nơi khi Rust đã về `Idle`,
 * và Rust — đúng phận sự — trả lỗi có kiểu. Bản trước ném thẳng mã ấy vào `setPackageError`, mà
 * hàm đó lật MẶT THẺ sang `error` kèm mã thô: một cú bấm đúp vào Cancel biến thẻ model đang
 * lành thành «Tải lỗi · NO_ACTIVE_DOWNLOAD», và lối ra duy nhất là bấm Retry để tải lại 134 GB.
 * Cùng đường mà `cancelRun` của generateService nuốt êm `NO_ACTIVE_JOB`.
 * Luật: `docs/BAY-NATIVE.md` §N4.
 */
const KHONG_CO_LUOT_TAI = 'NO_ACTIVE_DOWNLOAD';

export async function pauseDownload(pkg: MiniMaxPackageId): Promise<void> {
  const st = useStore.getState();
  if (!host.isTauri()) {
    st.setPackageState(pkg, 'paused');
    return;
  }
  try {
    await host.pauseDownload();
  } catch (e) {
    const code = host.errorCodeOf(e);
    // Đã dừng sẵn (bấm đúp) — trạng thái thật đến từ status, không phải một thẻ đỏ.
    if (code === KHONG_CO_LUOT_TAI) {
      void refreshModelStatus();
      return;
    }
    st.setPackageError(pkg, code);
  }
}

/**
 * Tải tiếp. HAI ĐƯỜNG có chủ đích: job sống đang paused (`dlPackage === pkg`) thì
 * `minimax_resume_download`; thẻ paused TỪ ĐĨA (`.part` của phiên trước, không job) thì bộ tải
 * chưa biết gói này — phải `minimax_download_package`, và Rust tự nối tiếp từ `.part` nhờ
 * `--continue-at -`. Cùng một nút với người dùng, hai lệnh với máy.
 */
export async function resumeDownload(pkg: MiniMaxPackageId): Promise<void> {
  const st = useStore.getState();
  if (!host.isTauri()) {
    st.setPackageState(pkg, 'downloading');
    return;
  }
  try {
    if (useStore.getState().dlPackage === pkg) await host.resumeDownload();
    else await host.downloadPackage(pkg);
  } catch (e) {
    if (host.isLicenseRequired(e)) {
      st.setLicensePrompt(pkg, host.errorUrlsOf(e));
      return;
    }
    st.setPackageError(pkg, host.errorCodeOf(e));
  }
}

/**
 * Bấm CANCEL. Hai điều PHẢI làm sau một cú huỷ thành công, và bản trước thiếu cả hai:
 *
 * 1. HỎI LẠI STATUS. Rust có HAI nhánh huỷ: gói đang tải thì worker phát `cancelled` (và
 *    `applyModelDownloadEvent` tự refresh), nhưng gói đang **Paused/Failed** thì worker đã
 *    thoát từ lâu — `huy()` dọn `.downloads/<gói>` NGAY TẠI CHỖ và KHÔNG phát event nào. Đo
 *    được: sau khi huỷ một gói đang tạm dừng, thẻ vẫn đứng nguyên mặt «Tạm dừng · 50 GB đã có»
 *    cho một sân đĩa đã trống trơn, và nút «Tải tiếp» hứa nối tiếp một thứ không còn tồn tại.
 * 2. NUỐT ÊM `NO_ACTIVE_DOWNLOAD` — xem `KHONG_CO_LUOT_TAI`.
 */
export async function cancelDownload(pkg: MiniMaxPackageId): Promise<void> {
  const st = useStore.getState();
  if (!host.isTauri()) {
    st.setPackageState(pkg, 'notInstalled');
    return;
  }
  try {
    await host.cancelDownload();
  } catch (e) {
    const code = host.errorCodeOf(e);
    if (code !== KHONG_CO_LUOT_TAI) {
      st.setPackageError(pkg, code);
      return;
    }
  }
  // Đường THÀNH CÔNG và đường «đã huỷ sẵn» chung một kết: gỡ sổ job rồi ĐO LẠI ĐĨA. Thứ tự
  // này bắt buộc — `applyModelStatus` không đè mặt thẻ của gói còn mang job, nên refresh trước
  // khi gỡ sổ là refresh vào hư không (xem `clearDownloadJob`).
  useStore.getState().clearDownloadJob();
  await refreshModelStatus();
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   ACTIONS CỦA SETTINGSPANEL — model root
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * Đổi chỗ để model: picker → validate/persist bên Rust → hỏi lại status. Picker trả null
 * (đóng tay trắng) là im lặng đúng phép; lỗi validate/busy thì hiện tại chỗ ở SettingsPanel
 * chứ không toast trôi — người dùng đang đứng ngay dòng đó.
 */
export async function chooseModelRoot(): Promise<void> {
  if (!host.isTauri()) return;
  const st = useStore.getState();
  st.setModelRootError(null);
  let picked: string | null;
  try {
    picked = await host.chooseModelRoot();
  } catch (e) {
    st.setModelRootError(host.errorCodeOf(e));
    return;
  }
  if (picked === null) return;
  try {
    // set trả LUÔN status mới (hợp đồng minimax.rs) — đổ thẳng, khỏi một roundtrip refresh.
    const status = await host.setModelRoot(picked);
    useStore.getState().applyModelStatus(status);
  } catch (e) {
    st.setModelRootError(host.errorCodeOf(e));
  }
}

/** Delete a downloaded pack. ModelCard has asked for confirmation; Rust guards BUSY while a pack is half-done. */
export async function deletePackage(pkg: MiniMaxPackageId): Promise<void> {
  if (!host.isTauri()) return;
  useStore.getState().setModelRootError(null);
  try {
    useStore.getState().applyModelStatus(await host.deletePackage(pkg));
  } catch (e) {
    useStore.getState().setModelRootError(host.errorCodeOf(e));
  }
}

/**
 * DỜI kho model (04/09): picker → Rust chép→kiểm→xoá nguồn → status mới. Tiến độ về qua
 * `minimax://model-move` cho ai muốn vẽ; lỗi hiện tại chỗ như `chooseModelRoot`.
 */
export async function moveModelRoot(
  veTienDo?: (p: host.MiniMaxModelMoveProgress) => void,
): Promise<void> {
  if (!host.isTauri()) return;
  const st = useStore.getState();
  st.setModelRootError(null);
  let picked: string | null;
  try {
    picked = await host.chooseModelRoot();
  } catch (e) {
    st.setModelRootError(host.errorCodeOf(e));
    return;
  }
  if (picked === null) return;
  const thoi = veTienDo ? await host.onModelMove(veTienDo) : null;
  try {
    useStore.getState().applyModelStatus(await host.moveModelRoot(picked));
  } catch (e) {
    useStore.getState().setModelRootError(host.errorCodeOf(e));
  } finally {
    thoi?.();
  }
}

/** Mở thư mục model trong Finder. Ngoài vỏ Tauri là no-op — nút bên UI đã tự mờ kèm lý do. */
export async function openModelFolder(): Promise<void> {
  if (!host.isTauri()) return;
  try {
    await host.openModelFolder();
  } catch (e) {
    useStore.getState().setModelRootError(host.errorCodeOf(e));
  }
}
