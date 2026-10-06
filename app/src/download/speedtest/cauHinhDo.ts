/**
 * LỊCH ĐO + HỢP ĐỒNG ADAPTER (DL-01, gói D, 10/09) — thuần TypeScript, KHÔNG import engine.
 *
 * Tách khỏi `trongKhung.ts` (nơi duy nhất import `@cloudflare/speedtest`) để hai người đọc được mà
 * không cần engine: gate `check:download:speedtest` (chạy dưới tsx, cộng tổng byte và soi từng cờ)
 * và adapter ở tầng app (chỉ cần biết pha/đơn vị, không cần biết engine).
 *
 * Con số theo brief §7.3: «tối đa 128 MiB payload tổng và 40 giây; hiệu chỉnh xuống nếu benchmark
 * vẫn đủ dữ liệu». Lịch dưới ≈ 84,6 MB: mỗi nấc byte vài lượt, engine tự dừng một chiều khi một
 * request đã dài hơn `bandwidthFinishRequestDuration` (1 s) — đường dây nhanh thì đo nhanh, đường
 * chậm thì bị `bandwidthAbortRequestDuration` (8 s) chặn từng request, và adapter chặn cả lượt ở
 * `HAN_LUOT_MS`.
 */

/** Pha của một lượt đo — đúng hợp đồng brief §7.3. */
export type SpeedTestPhase =
  | 'idle'
  | 'latency'
  | 'download'
  | 'upload'
  | 'completed'
  | 'partial'
  | 'cancelled'
  | 'error';

/** Ba metric. `null` = CHƯA ĐO, không phải 0 (brief §7.2: «chưa đo là —»). */
export interface KetQuaSpeedtest {
  downloadMbps: number | null;
  uploadMbps: number | null;
  pingMs: number | null;
  /** Mẫu băng thông THẬT (Mbps) theo thứ tự thời gian — sparkline chỉ vẽ từ đây. Trần `TRAN_MAU`. */
  mauDown: number[];
  mauUp: number[];
  /** Lỗi theo TỪNG metric — một metric hỏng không biến cả thẻ thành khối đỏ. */
  loi: Partial<Record<'latency' | 'download' | 'upload', string>>;
}

export interface TrangThaiSpeedtest extends KetQuaSpeedtest {
  phase: SpeedTestPhase;
  /** Mã lượt — tăng mỗi `start()`; callback của lượt cũ bị bỏ. */
  runId: number;
  /** Epoch ms lúc lượt gần nhất KẾT THÚC (completed/partial), để dòng trạng thái nói «đo lúc». */
  doLuc: number | null;
  /**
   * SỐ TẠM TÍNH trong lúc đo (13/09 — Boss: «ko hiển thị tiến trình thông số khi đang test mà chỉ
   * hiện kết quả cuối»). Đây là CHÍNH phép tổng kết của engine (p90 băng thông, trung vị ping) chạy
   * trên những mẫu đã có tới giây này — engine trả nó giữa chừng, adapter chỉ chuyển đi. Không phải
   * mẫu đỉnh, không phải mẫu cuối, không phải một con số app tự bịa. Ba trường `…Mbps/pingMs` ở trên
   * VẪN chỉ nhận số của lượt tổng kết cuối — thẻ phân biệt được «đang tạm tính» với «đã chốt».
   */
  tamDownMbps: number | null;
  tamUpMbps: number | null;
  tamPingMs: number | null;
  /** Tiến độ cả lượt, 0…1, suy từ lịch đo (`tienDoLuot`). */
  tienDo: number;
}

export const TRANG_THAI_TRONG: TrangThaiSpeedtest = Object.freeze({
  phase: 'idle',
  runId: 0,
  doLuc: null,
  downloadMbps: null,
  uploadMbps: null,
  pingMs: null,
  mauDown: [],
  mauUp: [],
  loi: {},
  tamDownMbps: null,
  tamUpMbps: null,
  tamPingMs: null,
  tienDo: 0,
}) as TrangThaiSpeedtest;

/** Một bước đo — cùng hình với `MeasurementConfig` của engine (chỉ hai họ ta dùng, không packetLoss). */
export type BuocDo =
  | { type: 'latency'; numPackets: number }
  | { type: 'download' | 'upload'; bytes: number; count: number };

/**
 * Lịch đo. Tổng byte tính bằng `tongByteLichDo()`; gate đòi ≤ `TRAN_BYTE`.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO CÓ NẤC 25 MB, VÀ VÌ SAO CÁC NẤC BÉ BỊ CẮT BỚT (12/09 — DL-C15)
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Engine chốt CON SỐ CUỐI bằng percentile 90 trên TOÀN BỘ mẫu của một chiều, gộp chung mọi cỡ gói
 * (`getBandwidth` trong `dist/speedtest.js`: `percentile(points…, bandwidthPercentile=.9)`). Lịch
 * cũ có 18 mẫu xuống mà 14 trong số đó là gói 0,1 MB và 1 MB — quá ngắn để TCP ra khỏi slow-start
 * — nên p90 rơi vào vùng mẫu RÁC và thẻ đọc THẤP MỘT NỬA đường truyền.
 *
 * ĐO THẬT 12/09 (curl keep-alive tới chính `speed.cloudflare.com/__down`, bps tính đúng công thức
 * của engine, p90 chốt bằng chính hàm `percentile()` chép từ dist):
 *     lịch CŨ , ba lượt → 168,8 · 133,4 · 144,0 Mbps
 *     lịch NÀY, ba lượt → 325,0 · 306,2 · 305,8 Mbps
 *     ĐỐI CHỨNG DƯƠNG (gói 25 MB, cùng phút, cùng host): 231 · 371 · 317 · 342 Mbps
 * ⇒ đường truyền thật ≥ 371 Mbps; lịch cũ hụt 60%, lịch này hụt 16%. Hơn GẤP ĐÔI.
 *
 * HAI LUẬT CỦA LỊCH, cả hai đều bị `check:download:speedtest` canh, đối chứng đỏ `--phachoi=lichcu`
 * dựng lại đúng lịch cũ để chứng minh bàn đo không mù:
 *   (1) NẤC LỚN NHẤT CHIỀU XUỐNG ≥ 25 MB. Đây mới là luật bắt được con bug: lịch cũ dừng ở 10 MB,
 *       và một gói 10 MB warm trên chính đường này chỉ đọc 132–210 Mbps trong khi gói 25 MB đọc
 *       231–371 — 10 MB vẫn còn nằm trong slow-start, nên p90 có rơi đúng vào dải 10 MB cũng chỉ
 *       là một con số sai được tính rất cẩn thận.
 *   (2) Chỉ số p90 `0.9·(n−1)` phải RƠI VÀO DẢI CỦA NẤC LỚN NHẤT (`0.9·(n−1) ≥ n − k`, `k` là số
 *       mẫu của nấc ấy) — điều kiện CẦN: thêm một nấc lớn mà đổ theo nó mười mẫu bé thì p90 lại
 *       tụt về vùng rác. Đây là chỗ đề xuất ban đầu của báo cáo C15 (8/4/2/2) trượt: đo thử ra
 *       196 Mbps, khá hơn 169 nhưng vẫn hụt 47%.
 *
 * NẤC LỚN KHÔNG TỐN GÌ CỦA ĐƯỜNG CHẬM: đọc trong dist, khi một bước xong mà request NGẮN NHẤT của
 * nó đã dài hơn `bandwidthFinishRequestDuration` (1 s) thì cả CHIỀU ấy bị đánh dấu `finished`, và
 * `case 'download'/'upload'` bỏ qua mọi bước còn lại của chiều đó (`if (msmResults.finished) …`).
 * Nên bậc thang 0,1 → 1 → 10 → 25 MB tự chặn: đường ~25 Mbps dừng ngay sau nấc 10 MB (3,2 s > 1 s)
 * và KHÔNG BAO GIỜ chạy tới nấc 25 MB. Nấc 10 MB phải còn đó để làm cái chốt ấy — bỏ nó đi là
 * đường 25 Mbps nhảy thẳng vào gói 25 MB và chạm `bandwidthAbortRequestDuration` (8 s).
 *
 * TỔNG PAYLOAD 84,6 MB (cũ 83,6 MB) — cố ý giữ nguyên cỡ để câu «Tốn khoảng 85 MB lưu lượng» trên
 * tooltip nút vẫn ĐÚNG. Đây là TRẦN, chỉ đường nhanh mới tiêu hết.
 */
export const LICH_DO: readonly BuocDo[] = Object.freeze([
  { type: 'latency', numPackets: 20 },
  { type: 'download', bytes: 1e5, count: 3 },
  { type: 'download', bytes: 1e6, count: 2 },
  { type: 'download', bytes: 1e7, count: 1 },
  { type: 'download', bytes: 2.5e7, count: 2 },
  { type: 'upload', bytes: 1e5, count: 3 },
  { type: 'upload', bytes: 1e6, count: 2 },
  { type: 'upload', bytes: 1e7, count: 2 },
]);

/**
 * Chỉ số p90 của một chiều có rơi vào dải mẫu của NẤC LỚN NHẤT không — luật ở khối trên, viết
 * thành hàm để cả gate lẫn người đọc dùng chung MỘT phép tính.
 *
 * `null` = chiều ấy không có bước nào trong lịch (không phải «đạt»).
 */
export function nacLonNhat(lich: readonly BuocDo[], chieu: 'download' | 'upload'): number | null {
  const buoc = lich.filter((b): b is Extract<BuocDo, { bytes: number }> => b.type === chieu);
  return buoc.length === 0 ? null : Math.max(...buoc.map((b) => b.bytes));
}

/** Nấc lớn nhất CHIỀU XUỐNG phải ≥ ngần này — xem luật (1) ở khối trên, con số do đo mà ra. */
export const NAC_XUONG_TOI_THIEU = 2.5e7;

export function p90RoiVaoNacLon(lich: readonly BuocDo[], chieu: 'download' | 'upload'): boolean | null {
  const buoc = lich.filter((b): b is Extract<BuocDo, { bytes: number }> => b.type === chieu);
  if (buoc.length === 0) return null;
  const n = buoc.reduce((s, b) => s + b.count, 0);
  const nacLon = Math.max(...buoc.map((b) => b.bytes));
  const k = buoc.filter((b) => b.bytes === nacLon).reduce((s, b) => s + b.count, 0);
  return 0.9 * (n - 1) >= n - k;
}

/** Trần payload tổng của brief: 128 MiB. */
export const TRAN_BYTE = 128 * 1024 * 1024;
/** Trần thời gian một lượt (adapter tự chặn, không tin engine sẽ dừng). */
export const HAN_LUOT_MS = 40_000;
/** UI nhận cập nhật tối đa ~4 lần/giây. */
export const NHIP_UI_MS = 250;
/** Trần mẫu sparkline mỗi chiều. */
export const TRAN_MAU = 60;

export function tongByteLichDo(lich: readonly BuocDo[] = LICH_DO): number {
  return lich.reduce((s, b) => s + (b.type === 'latency' ? 0 : (b.bytes ?? 0) * (b.count ?? 0)), 0);
}

/**
 * Cấu hình đưa cho engine — MỌI cờ nói về dữ liệu/riêng tư đặt ở đây để gate soi được:
 *   · `autoStart: false` — chỉ chạy khi người dùng bấm (brief §7.3).
 *   · `logAimApiUrl: null` + `logMeasurementApiUrl: null` — KHÔNG gửi kết quả lên Cloudflare
 *     (mặc định của engine là gửi `__results`).
 *   · `includeCredentials: false` — không cookie.
 *   · không có bước `packetLoss` ⇒ không TURN, không WebRTC.
 *   · không đo loaded-latency (không được yêu cầu, tiết kiệm request).
 */
export const CAU_HINH_ENGINE = Object.freeze({
  autoStart: false,
  logAimApiUrl: null,
  logMeasurementApiUrl: null,
  includeCredentials: false,
  measureDownloadLoadedLatency: false,
  measureUploadLoadedLatency: false,
  bandwidthFinishRequestDuration: 1000,
  bandwidthAbortRequestDuration: 8000,
  measurements: LICH_DO as BuocDo[],
});

/**
 * TIẾN ĐỘ MỘT LƯỢT, 0…1 (13/09). Ba chặng theo đúng thứ tự engine chạy — Ping · Tải xuống · Tải lên —
 * với TRỌNG SỐ 10 · 45 · 45: ping là 20 gói bé xíu, hai chiều băng thông mới là phần người dùng
 * đứng chờ. Trong một chặng: số điểm đã có / số điểm lịch đo hứa (`LICH_DO`, không một con số gõ
 * tay thứ hai).
 *
 * CHẶNG ĐÃ QUA TÍNH LÀ ĐỦ, dù thiếu điểm: engine tự bỏ các nấc lớn của một chiều khi đường chậm
 * (xem khối lịch đo ở trên) — đường 25 Mbps không bao giờ chạy tới nấc 25 MB, và một thanh tiến độ
 * đếm điểm thô sẽ đứng ở 70 % rồi nhảy thẳng sang chặng sau.
 */
export function tienDoLuot(
  pha: SpeedTestPhase,
  soDiem: { latency: number; download: number; upload: number },
  lich: readonly BuocDo[] = LICH_DO,
): number {
  if (pha === 'completed' || pha === 'partial') return 1;
  const du = (loai: 'latency' | 'download' | 'upload') =>
    lich.reduce((s, b) => s + (b.type !== loai ? 0 : b.type === 'latency' ? b.numPackets : b.count), 0);
  const phan = (loai: 'latency' | 'download' | 'upload') => {
    const n = du(loai);
    return n > 0 ? Math.min(1, Math.max(0, soDiem[loai] / n)) : 1;
  };
  const thuTu = ['latency', 'download', 'upload'] as const;
  const trongSo = { latency: 0.1, download: 0.45, upload: 0.45 } as const;
  const i = thuTu.indexOf(pha as (typeof thuTu)[number]);
  if (i < 0) return 0;
  let tong = 0;
  thuTu.forEach((loai, j) => {
    tong += trongSo[loai] * (j < i ? 1 : j === i ? phan(loai) : 0);
  });
  return Math.min(1, Math.max(0, tong));
}

/** bps → Mbps, đúng `bps / 1_000_000` (brief §7.3) — KHÔNG phải MiB, KHÔNG phải MB/s. Một chữ số lẻ. */
export function bpsSangMbps(bps: number): number {
  return Math.round((bps / 1_000_000) * 10) / 10;
}

/** Hộp thoại giữa app và iframe — engine ở bên kia, app chỉ nhận số. */
export interface CallbackKhung {
  onPha: (pha: 'latency' | 'download' | 'upload') => void;
  /** Một mẫu băng thông vừa đo xong (bps, engine tính). */
  onMau: (chieu: 'download' | 'upload', bps: number) => void;
  /** Engine báo xong: tổng kết (bps/ms; `undefined` = không đo được) + mọi mẫu. */
  onXong: (tomTat: { download?: number; upload?: number; latency?: number }, mau: { down: number[]; up: number[] }) => void;
  onLoi: (thongBao: string) => void;
  /**
   * TẠM TÍNH giữa lượt (13/09): tổng kết engine trên các mẫu tới lúc này (bps/ms; `undefined` = chưa
   * có mẫu dùng được) + số điểm đã có của từng chặng để adapter suy tiến độ.
   */
  onTamTinh: (tam: { download?: number; upload?: number; latency?: number; soDiem: { latency: number; download: number; upload: number } }) => void;
}

/** Một «khung» chạy engine: iframe thật trong app, khung giả trong gate. `huy()` phải giết mọi request. */
export interface KhungSpeedtest {
  chay: (cb: CallbackKhung) => void;
  huy: () => void;
}
