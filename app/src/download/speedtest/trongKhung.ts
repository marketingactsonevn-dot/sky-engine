/**
 * MÃ CHẠY TRONG IFRAME `/speedtest.html` — nơi DUY NHẤT import `@cloudflare/speedtest` (DL-01, gói D).
 *
 * Vì sao trong iframe (brief §7.3, khối «clearResourceTimings»): engine gọi
 * `performance.clearResourceTimings()` + `setResourceTimingBufferSize(1e4)` trên `performance`
 * của document nó chạy. Trong iframe cùng gốc, `performance` là của iframe — app không mất một
 * entry timing nào. Và huỷ = gỡ iframe: mọi `fetch` đang bay chết theo document, không cần
 * `destroy()` mà upstream không có.
 *
 * File này KHÔNG có React, KHÔNG có store: nó nhận một `CallbackKhung` từ cửa sổ cha
 * (`window.__skySpeedtestKhung.chay(cb)`) và chỉ gọi lại bốn hàm ấy. Không đọc gì của app.
 */
import SpeedTest from '@cloudflare/speedtest';
import { CAU_HINH_ENGINE, type CallbackKhung } from './cauHinhDo';

declare global {
  interface Window {
    __skySpeedtestKhung?: { chay: (cb: CallbackKhung) => void };
  }
}

function chay(cb: CallbackKhung): void {
  const engine = new SpeedTest({ ...CAU_HINH_ENGINE });
  let soMauDown = 0;
  let soMauUp = 0;
  engine.onResultsChange = ({ type }) => {
    if (type === 'latency' || type === 'download' || type === 'upload') cb.onPha(type);
    // Mẫu MỚI kể từ lần trước — engine giữ toàn bộ điểm, ta chỉ đẩy phần đuôi chưa gửi.
    if (type === 'download') {
      const diem = engine.results.getDownloadBandwidthPoints();
      for (; soMauDown < diem.length; soMauDown += 1) cb.onMau('download', diem[soMauDown].bps);
    } else if (type === 'upload') {
      const diem = engine.results.getUploadBandwidthPoints();
      for (; soMauUp < diem.length; soMauUp += 1) cb.onMau('upload', diem[soMauUp].bps);
    }
    /* TẠM TÍNH (13/09): CHÍNH ba getter tổng kết của engine, gọi giữa lượt — engine tính chúng trên
       những điểm đã có (p90 băng thông, trung vị ping; không điểm nào ⇒ 0 hoặc undefined). Không
       chép phép percentile sang app: con số tạm tính và con số chốt phải ra từ cùng một hàm. */
    const r = engine.results;
    const doc = (f: () => number | undefined): number | undefined => {
      try {
        const v = f();
        return typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : undefined;
      } catch {
        return undefined;
      }
    };
    let soPing = 0;
    try {
      soPing = (r.getUnloadedLatencyPoints() ?? []).length;
    } catch {
      soPing = 0;
    }
    cb.onTamTinh({
      download: doc(r.getDownloadBandwidth),
      upload: doc(r.getUploadBandwidth),
      latency: doc(r.getUnloadedLatency),
      soDiem: { latency: soPing, download: soMauDown, upload: soMauUp },
    });
  };
  engine.onError = (thongBao) => cb.onLoi(thongBao);
  engine.onFinish = (r) => {
    cb.onXong(
      { download: r.getDownloadBandwidth(), upload: r.getUploadBandwidth(), latency: r.getUnloadedLatency() },
      {
        down: r.getDownloadBandwidthPoints().map((d) => d.bps),
        up: r.getUploadBandwidthPoints().map((d) => d.bps),
      },
    );
  };
  engine.play();
}

window.__skySpeedtestKhung = { chay };
