/**
 * STORE CỦA THẺ «TỐC ĐỘ INTERNET» (DL-01, gói D) — một gương của adapter cho React.
 *
 * Adapter (`adapter.ts`) là máy trạng thái thuần; store này chỉ ĐẶT GƯƠNG: subscribe adapter, chép
 * trạng thái vào zustand để component đọc bằng selector hẹp (§I-bis-3), và cho hai lệnh
 * `batDau()`/`dung()`. Kết quả gần nhất SỐNG Ở TẦNG MODULE — đổi workspace rồi quay lại vẫn thấy
 * số vừa đo (brief §7.3: «chỉ giữ kết quả gần nhất trong phiên»); còn lượt ĐANG chạy thì
 * `dungKhiRoi()` huỷ khi workspace unmount — request/listener thật phải dừng, không được sống sau
 * lưng người dùng (§7.3 «khi đổi workspace/unmount, dừng request/listener thật»).
 *
 * Khung thật là iframe (`khungIframe.ts`); gate tiêm khung giả qua `_datAdapterChoPhepThu`.
 */
import { create } from 'zustand';
import { taoSpeedtestAdapter, type SpeedtestAdapter } from './adapter';
import { taoKhungIframe } from './khungIframe';
import { TRANG_THAI_TRONG, type TrangThaiSpeedtest } from './cauHinhDo';

interface SpeedtestStore extends TrangThaiSpeedtest {
  batDau: () => void;
  dung: () => void;
}

let adapter: SpeedtestAdapter | null = null;
let huyNghe: (() => void) | null = null;

function adapterHienTai(): SpeedtestAdapter {
  if (adapter === null) datAdapter(taoSpeedtestAdapter({ taoKhung: taoKhungIframe }));
  return adapter as SpeedtestAdapter;
}

function datAdapter(a: SpeedtestAdapter): void {
  if (huyNghe) huyNghe();
  adapter = a;
  huyNghe = a.subscribe((tt) => useSpeedtest.setState({ ...tt }));
  useSpeedtest.setState({ ...a.trangThai() });
}

export const useSpeedtest = create<SpeedtestStore>(() => ({
  ...TRANG_THAI_TRONG,
  loi: {},
  batDau: () => {
    adapterHienTai().start();
  },
  dung: () => {
    adapterHienTai().cancel();
  },
}));

/** Workspace Download unmount: lượt đang chạy phải chết theo — kết quả cũ thì giữ. */
export function dungSpeedtestKhiRoi(): void {
  if (adapter === null) return;
  const p = adapter.trangThai().phase;
  if (p === 'latency' || p === 'download' || p === 'upload') adapter.cancel();
}

/** Chỉ cho phép thử: thay adapter (khung giả), trả hàm trả lại adapter thật. */
export function _datAdapterChoPhepThu(a: SpeedtestAdapter): () => void {
  const cu = adapter;
  datAdapter(a);
  return () => {
    if (cu) datAdapter(cu);
    else {
      if (huyNghe) huyNghe();
      huyNghe = null;
      adapter = null;
      useSpeedtest.setState({ ...TRANG_THAI_TRONG, loi: {} });
    }
  };
}
