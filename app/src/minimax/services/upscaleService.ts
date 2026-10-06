/**
 * UPSCALE SERVICE — người DUY NHẤT gọi host.ts cho nhánh phóng to (mũi UPSCALE 28/08).
 *
 * Cùng tầng bậc generateService/historyService: component → service → host.ts → Rust → ffmpeg.
 * Component không biết tên lệnh; store không biết Promise.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * ĐƯỜNG NÀY KHÔNG ĐỤNG H3 — và ngoài vỏ Tauri thì nó KHÔNG GIẢ VỜ CHẠY
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * generateService cố ý giữ một máy trạng thái mock ngoài vỏ Tauri (để duyệt UI
 * không cần 288 GB model). Nhánh này KHÔNG chép thói quen đó: một lượt phóng to giả sẽ kết thúc
 * bằng một bản ghi Thư viện trỏ vào một file KHÔNG TỒN TẠI — tức thẻ «File not found» sinh ra
 * từ chính app. Ngoài vỏ, nút đã mờ kèm lý do; ở đây chỉ đứng yên.
 *
 * TIẾN ĐỘ LÀ SỐ ĐO THẬT: dòng `time=` của FFmpeg chia cho thời lượng nguồn đo bằng ffprobe.
 * Không đo được thời lượng thì phần trăm là `null` và UI vẽ thanh KHÔNG XÁC ĐỊNH — thà nói
 * «đang chạy, chưa biết bao lâu» còn hơn một con số đắp từ phỏng đoán (§I-bis mục 11 của `docs/BAY-FAST-CUT.md`).
 */

import { secondsFromMicros, upscalePercent } from '../core/upscale';
import { tenFileCuaPath } from '../core/history';
import * as host from '../host';
import type { MiniMaxUpscaleEvent } from '../host';
import type { MiniMaxUpscaleEngine } from '../core/types';
import { useStore } from '../store/useStore';
import { refreshMissingOutputs } from './historyService';

let daKhoiDong = false;
/** taskId của lượt ĐANG chạy — event mang id lạ (job đời trước) bị bỏ, cùng luật generate. */
let viecDangChay: string | null = null;
/**
 * KẾT CỤC VỀ SỚM HƠN LỜI RESOLVE CỦA LỆNH IPC — cùng cái bẫy `ketCucVeSom` của generateService,
 * và ở nhánh này nó DỄ SẬP HƠN: Rust `spawn_blocking` khởi động ffmpeg NGAY rồi mới trả
 * `NhanPhongTo` về dây IPC, mà một lượt trượt sớm (file hỏng, hết chỗ đĩa) chết trong vài mili
 * giây — nhanh hơn cả chuyến khứ hồi của lời hồi đáp. Lúc đó `viecDangChay` còn là `null`, event
 * bị bỏ, và UI kẹt ở «đang phóng to» vĩnh viễn. Giữ lại MỘT event, `startUpscale` đối chiếu id
 * rồi phát lại.
 */
let ketCucVeSom: MiniMaxUpscaleEvent | null = null;
/**
 * ĐANG GỬI LỆNH — chốt cho cú BẤM ĐÚP.
 *
 * `upStatus` chỉ sang `running` SAU khi lời hồi đáp IPC về, nên giữa hai nhịp bấm nhanh cả hai
 * đều thấy `idle` và cả hai đều gửi. Rust ghi sổ job ngay trong lệnh thứ nhất nên lệnh thứ hai
 * bị từ chối `BUSY` — và cú từ chối đó lại rơi vào `failUpscale`, tức sân khấu nhảy sang «lỗi»
 * trong khi lượt thứ nhất đang chạy ngon lành. Cờ này chặn nhịp thứ hai trước khi nó rời JS.
 */
let dangGuiLenh = false;
/** Ảnh chụp đầu vào của lượt đang chạy: bản ghi Thư viện cần các số này lúc CHỐT, mà lúc đó
    người dùng có thể đã đổi file nguồn trong panel rồi. Chụp một lần khi job được nhận. */
let anhChupLuot: {
  sourceName: string;
  factor: 2 | 4;
  engine: MiniMaxUpscaleEngine;
  width: number;
  height: number;
  sourceWidth: number;
  sourceHeight: number;
  seconds: number;
} | null = null;

export function initUpscaleService(): void {
  if (daKhoiDong) return;
  daKhoiDong = true;
  if (!host.isTauri()) return;
  void host.onUpscaleEvent(onEvent);
}

function onEvent(evt: MiniMaxUpscaleEvent): void {
  // Chưa biết id của lượt đang bay mà một KẾT CỤC đã về → cất lại (xem `ketCucVeSom`). Chỉ cất
  // kết cục, không cất progress: một dòng tiến độ lạc mất thì không ai thấy, một kết cục lạc
  // mất thì UI đứng hình.
  if (
    viecDangChay === null &&
    (evt.type === 'done' || evt.type === 'cancelled' || evt.type === 'error')
  ) {
    ketCucVeSom = evt;
    return;
  }
  if (evt.taskId !== viecDangChay) return;
  const st = useStore.getState();
  switch (evt.type) {
    case 'progress':
      st.updateUpscaleProgress(upscalePercent(evt.outUs, evt.totalUs), evt.speed);
      return;
    case 'done': {
      viecDangChay = null;
      const chup = anhChupLuot;
      anhChupLuot = null;
      // Không có ảnh chụp (không thể xảy ra qua `startUpscale`, nhưng event là dữ liệu ngoài)
      // thì vẫn phải thoát khỏi trạng thái «đang chạy» — dựng bản ghi từ chính event.
      st.completeUpscale({
        outputPath: evt.outputPath,
        sourceName: chup?.sourceName ?? tenFileCuaPath(evt.outputPath),
        factor: chup?.factor ?? 2,
        width: evt.width,
        height: evt.height,
        sourceWidth: chup?.sourceWidth ?? evt.width,
        sourceHeight: chup?.sourceHeight ?? evt.height,
        seconds: chup?.seconds ?? 0,
        // Không có ảnh chụp ⇒ KHÔNG tự phong «AI»: nhãn trung thực mặc định là Lanczos.
        engine: chup?.engine ?? 'lanczos',
      });
      // File vừa ghi chắc chắn còn trên đĩa, nhưng lượt probe cũ không biết về nó — đo lại để
      // thẻ mới không đeo nhầm badge «File not found» của bộ id cũ.
      void refreshMissingOutputs();
      return;
    }
    case 'cancelled':
      viecDangChay = null;
      anhChupLuot = null;
      st.markUpscaleCancelled();
      return;
    case 'error':
      viecDangChay = null;
      anhChupLuot = null;
      console.error(`[minimax] phóng to lỗi ${evt.code}: ${evt.message}`);
      st.failUpscale(evt.code);
      return;
  }
}

/**
 * Khám video nguồn vừa chọn. Gọi ngay sau `setUpscaleSource` — panel không được bày con số
 * khổ-ra nào trước khi có kết quả này.
 *
 * ĐỐI CHIẾU LẠI ĐƯỜNG DẪN SAU `await`: người dùng bấm «Đổi…» hai lần liên tiếp thì hai lượt
 * probe cùng bay, và lượt về sau chưa chắc là lượt của file đang chọn.
 */
/**
 * Hỏi Rust năng lực phóng to AI (HM-AI-30) — có model compact + engine Python chưa. Gọi lúc panel
 * Phóng to mở. Lỗi IPC (vỏ Rust cũ chưa có lệnh) ⇒ coi như KHÔNG có: nói thật «chưa bấm được AI»,
 * không treo ở «đang hỏi». Ngoài vỏ Tauri: không hỏi, lựa chọn AI mờ (không có máy giả).
 */
export async function loadUpscaleAiStatus(): Promise<void> {
  if (!host.isTauri()) {
    useStore.getState().setUpscaleAiStatus(false, false);
    return;
  }
  try {
    const tt = await host.upscaleAiStatus();
    useStore.getState().setUpscaleAiStatus(tt.coModel, tt.coEngine);
  } catch (e) {
    console.error('[minimax] hỏi năng lực phóng to AI hỏng:', host.errorCodeOf(e));
    useStore.getState().setUpscaleAiStatus(false, false);
  }
}

export async function probeUpscaleSource(path: string): Promise<void> {
  if (!host.isTauri()) return;
  try {
    const p = await host.upscaleProbe(path);
    if (useStore.getState().upscaleSourcePath !== path) return;
    useStore.getState().setUpscaleProbe({
      width: p.width,
      height: p.height,
      durationUs: p.durationUs,
      hasAudio: p.audioCodec !== null,
    });
  } catch (e) {
    if (useStore.getState().upscaleSourcePath !== path) return;
    useStore.getState().setUpscaleProbe(null, host.errorCodeOf(e));
  }
}

/**
 * Bấm PHÓNG TO. Nút đã tự khoá (chưa có nguồn · chưa đo xong · mức vượt trần · đang bận), đây
 * là lưới cuối: thiếu điều kiện thì đứng yên, không đổi state — nút mờ đã là lời giải thích.
 */
export async function startUpscale(): Promise<void> {
  const st = useStore.getState();
  const sourcePath = st.upscaleSourcePath;
  if (sourcePath === null) return;
  if (st.upStatus === 'running' || st.upStatus === 'cancelling') return;
  if (dangGuiLenh) return; // cú bấm đúp — xem `dangGuiLenh`
  if (!host.isTauri()) return; // ngoài vỏ: KHÔNG có máy trạng thái giả — xem doc đầu file

  dangGuiLenh = true;
  try {
    ketCucVeSom = null;
    const nhan = await host.upscaleStart(sourcePath, st.upscaleFactor, st.upscaleEngine);
    viecDangChay = nhan.taskId;
    anhChupLuot = {
      sourceName: tenFileCuaPath(sourcePath),
      factor: st.upscaleFactor,
      engine: st.upscaleEngine,
      width: nhan.width,
      height: nhan.height,
      sourceWidth: nhan.sourceWidth,
      sourceHeight: nhan.sourceHeight,
      seconds: secondsFromMicros(nhan.durationUs),
    };
    useStore.getState().beginUpscale(nhan.outputPath, nhan.width, nhan.height);
    // Kết cục đã về trong lúc promise còn trên dây? Phát lại cho ĐÚNG lượt này. Phải gọi SAU
    // `beginUpscale`: các action chốt (`completeUpscale`/`markUpscaleCancelled`) đều từ chối
    // hành động khi trạng thái chưa phải `running` — gọi trước là event bị nuốt lần thứ hai.
    // Ép kiểu vì TS còn giữ narrowing `null` từ trước `await` — handler event đã có thể ghi đè
    // giữa chừng. Cùng một dòng, cùng một lý do với `generateService`.
    const som = ketCucVeSom as MiniMaxUpscaleEvent | null;
    ketCucVeSom = null;
    if (som !== null && som.taskId === nhan.taskId) onEvent(som);
  } catch (e) {
    ketCucVeSom = null;
    useStore.getState().failUpscale(host.errorCodeOf(e));
  } finally {
    dangGuiLenh = false;
  }
}

/** Bấm Huỷ: UI sang `cancelling` NGAY, lệnh xuống Rust; `cancelled` chỉ đến từ event khi
    ffmpeg thật sự dừng VÀ file cụt đã bị dọn. */
export async function cancelUpscale(): Promise<void> {
  const st = useStore.getState();
  st.requestUpscaleCancel();
  if (!host.isTauri()) return;
  try {
    await host.upscaleCancel();
  } catch (e) {
    // NO_ACTIVE_JOB = job vừa chốt trước cú bấm — trạng thái thật đến qua event, nuốt êm.
    console.error('[minimax] huỷ phóng to hỏng:', host.errorCodeOf(e));
  }
}
