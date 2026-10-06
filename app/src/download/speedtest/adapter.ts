/**
 * ADAPTER SPEEDTEST CỦA SKY — `start() · cancel() · subscribe() · dispose()` (DL-01, gói D, 10/09).
 *
 * Engine là `@cloudflare/speedtest` 1.14.0, nhưng adapter này KHÔNG biết engine: nó nói chuyện với
 * một `KhungSpeedtest` (`cauHinhDo.ts`) — trong app là một iframe cùng gốc (`khungIframe.ts`),
 * trong gate là một khung giả. Nhờ vậy máy trạng thái này đo được bằng jsdom/tsx mà không mạng.
 *
 * BỐN BẤT BIẾN, mỗi cái một câu của brief §7.3:
 *   · MỘT LƯỢT MỘT LÚC — `start()` khi đang chạy trả về mã lượt hiện tại, KHÔNG dựng khung thứ hai
 *     (bấm đúp không sinh hai engine).
 *   · CALLBACK CŨ BỊ BỎ — mỗi lượt một `runId`; mọi callback đều so mã trước khi đụng trạng thái.
 *     `cancel()`/`start()` mới đều tăng mã, nên khung cũ có nói gì cũng vào thinh không.
 *   · KHÔNG ĐOÁN — metric chưa có là `null`; số cuối lấy từ tổng kết của engine (percentile của
 *     nó), không lấy mẫu đỉnh; đổi đơn vị `bps / 1_000_000`.
 *   · CÓ TRẦN — `HAN_LUOT_MS` 40 s: hết hạn thì huỷ khung và chốt `partial` với những gì đã có.
 *     UI nhận tối đa ~4 cập nhật/giây (`NHIP_UI_MS`), mẫu sparkline trần `TRAN_MAU`.
 *
 * KẾT QUẢ MỘT PHẦN: Download xong mà Upload lỗi ⇒ Download còn, `loi.upload` ghi câu lỗi, pha
 * `partial`. Không có metric nào ⇒ `error`.
 */
import {
  HAN_LUOT_MS,
  NHIP_UI_MS,
  TRAN_MAU,
  TRANG_THAI_TRONG,
  bpsSangMbps,
  tienDoLuot,
  type CallbackKhung,
  type KhungSpeedtest,
  type SpeedTestPhase,
  type TrangThaiSpeedtest,
} from './cauHinhDo';

export interface TuyChonAdapter {
  taoKhung: () => KhungSpeedtest;
  hanMs?: number;
  nhipMs?: number;
  tranMau?: number;
  /** Đồng hồ — tiêm được để gate đo «đo lúc». */
  now?: () => number;
}

export interface SpeedtestAdapter {
  /** Bắt đầu một lượt; trả mã lượt. Đang chạy thì trả mã lượt đang chạy, không mở lượt mới. */
  start: () => number;
  /** Huỷ lượt đang chạy — khung bị gỡ ngay, giữ metric đã có, pha `cancelled`. Không chạy thì no-op. */
  cancel: () => void;
  subscribe: (cb: (tt: TrangThaiSpeedtest) => void) => () => void;
  /** Huỷ + gỡ mọi người nghe. Sau đó adapter vẫn dùng lại được (start mở lượt mới). */
  dispose: () => void;
  trangThai: () => TrangThaiSpeedtest;
}

const DANG_CHAY: ReadonlySet<SpeedTestPhase> = new Set(['latency', 'download', 'upload']);

export function taoSpeedtestAdapter(tuyChon: TuyChonAdapter): SpeedtestAdapter {
  const hanMs = tuyChon.hanMs ?? HAN_LUOT_MS;
  const nhipMs = tuyChon.nhipMs ?? NHIP_UI_MS;
  const tranMau = tuyChon.tranMau ?? TRAN_MAU;
  const now = tuyChon.now ?? (() => Date.now());

  let tt: TrangThaiSpeedtest = { ...TRANG_THAI_TRONG, loi: {} };
  let khung: KhungSpeedtest | null = null;
  let henHan: ReturnType<typeof setTimeout> | null = null;
  let henNhip: ReturnType<typeof setTimeout> | null = null;
  let lanPhatCuoi = 0;
  const nguoiNghe = new Set<(t: TrangThaiSpeedtest) => void>();

  const phatNgay = () => {
    lanPhatCuoi = now();
    if (henNhip !== null) {
      clearTimeout(henNhip);
      henNhip = null;
    }
    for (const cb of nguoiNghe) cb(tt);
  };
  /** Phát theo nhịp: gộp mọi mẫu tới trong `nhipMs` thành một lần vẽ. */
  const phatTheoNhip = () => {
    const tre = nhipMs - (now() - lanPhatCuoi);
    if (tre <= 0) {
      phatNgay();
      return;
    }
    if (henNhip === null) henNhip = setTimeout(phatNgay, tre);
  };

  const goKhung = () => {
    if (henHan !== null) {
      clearTimeout(henHan);
      henHan = null;
    }
    const k = khung;
    khung = null;
    if (k) k.huy();
  };

  const dangChay = () => DANG_CHAY.has(tt.phase);

  /** Chốt lượt `id` ở pha terminal — chỉ khi nó vẫn là lượt hiện tại. */
  const chot = (id: number, pha: 'completed' | 'partial' | 'cancelled' | 'error', them: Partial<TrangThaiSpeedtest> = {}) => {
    if (id !== tt.runId) return;
    goKhung();
    tt = { ...tt, ...them, phase: pha, doLuc: pha === 'completed' || pha === 'partial' ? now() : tt.doLuc };
    phatNgay();
  };

  /**
   * CHỐT VỚI NHỮNG GÌ ĐÃ CÓ khi engine sẽ không bao giờ báo xong — lỗi kết nối, hoặc hết hạn (13/09).
   *
   * Soát chéo 13/09 đo ra hai lỗi của bản đầu: (a) hết hạn chỉ đếm ba số CHỐT (mà chỉ `onXong` điền),
   * nên một lượt đang hiện Ping 14 ms · Tải xuống 62,5 Mbps lật sang «Không đo được» cả ba — trong khi
   * bấm Stop một giây trước thì giữ được số; (b) `onLoi` chỉ ghi lỗi rồi để lượt «chạy» tiếp, mà đọc
   * `dist/speedtest.js` thì lỗi kết nối ở pha ping/tải xuống/tải lên là LỖI CHẾT: engine đặt `#failed`,
   * tự `pause()` và không bao giờ gọi `onFinish` — thẻ đếm giây suông tới 40 s.
   *
   * Luật chốt: chặng nào ĐÃ QUA (engine đã sang pha sau) thì số tạm tính của nó là tổng kết của engine
   * trên TRỌN lịch của chặng ấy ⇒ được lên làm số chốt. Chặng đang chạy thì chưa trọn ⇒ không lên,
   * ghi lỗi `lyDo`. Chặng chưa tới ⇒ `not-measured`. Lỗi đã ghi trước đó không bị đè.
   */
  const chotDoDang = (id: number, lyDo: string) => {
    if (id !== tt.runId || !dangChay()) return;
    const thuTu = ['latency', 'download', 'upload'] as const;
    const iPha = thuTu.indexOf(tt.phase as (typeof thuTu)[number]);
    const daQua = (p: (typeof thuTu)[number]) => thuTu.indexOf(p) < iPha;
    const pingMs = tt.pingMs ?? (daQua('latency') ? tt.tamPingMs : null);
    const downloadMbps = tt.downloadMbps ?? (daQua('download') ? tt.tamDownMbps : null);
    const uploadMbps = tt.uploadMbps;
    const loi = { ...tt.loi };
    const ghiLoi = (p: (typeof thuTu)[number], co: boolean) => {
      if (co || loi[p]) return;
      loi[p] = thuTu.indexOf(p) === iPha ? lyDo : 'not-measured';
    };
    ghiLoi('latency', pingMs !== null);
    ghiLoi('download', downloadMbps !== null);
    ghiLoi('upload', uploadMbps !== null);
    const soCo = [pingMs, downloadMbps, uploadMbps].filter((x) => x !== null).length;
    chot(id, soCo > 0 ? 'partial' : 'error', { pingMs, downloadMbps, uploadMbps, loi });
  };

  const start = (): number => {
    if (dangChay()) return tt.runId;
    const id = tt.runId + 1;
    // Lượt mới xoá kết quả cũ NGAY — một con số của lượt trước đứng cạnh «Đang đo ping…» là số nói dối.
    tt = { ...TRANG_THAI_TRONG, loi: {}, runId: id, phase: 'latency', doLuc: tt.doLuc };
    /** Số điểm mới nhất engine báo — để một cú đổi pha tính lại tiến độ mà không đợi mẫu kế. */
    let soDiem = { latency: 0, download: 0, upload: 0 };
    const cb: CallbackKhung = {
      onPha: (pha) => {
        if (id !== tt.runId) return;
        if (tt.phase !== pha) {
          tt = { ...tt, phase: pha, tienDo: Math.max(tt.tienDo, tienDoLuot(pha, soDiem)) };
          phatNgay();
        }
      },
      onTamTinh: (tam) => {
        if (id !== tt.runId || !dangChay()) return;
        soDiem = tam.soDiem;
        const co = (x: number | undefined): x is number => typeof x === 'number' && Number.isFinite(x) && x > 0;
        tt = {
          ...tt,
          tamDownMbps: co(tam.download) ? bpsSangMbps(tam.download) : tt.tamDownMbps,
          tamUpMbps: co(tam.upload) ? bpsSangMbps(tam.upload) : tt.tamUpMbps,
          tamPingMs: co(tam.latency) ? Math.round(tam.latency * 10) / 10 : tt.tamPingMs,
          /* KHÔNG LÙI: engine đổi pha trước khi báo điểm của pha mới, nên một lượt tính lại có thể
             ra số nhỏ hơn một nhịp — thanh tiến độ đi lùi là thứ mắt bắt được ngay. */
          tienDo: Math.max(tt.tienDo, tienDoLuot(tt.phase, tam.soDiem)),
        };
        phatTheoNhip();
      },
      onMau: (chieu, bps) => {
        if (id !== tt.runId || !Number.isFinite(bps) || bps <= 0) return;
        const mbps = bpsSangMbps(bps);
        if (chieu === 'download') tt = { ...tt, mauDown: [...tt.mauDown, mbps].slice(-tranMau) };
        else tt = { ...tt, mauUp: [...tt.mauUp, mbps].slice(-tranMau) };
        phatTheoNhip();
      },
      onXong: (tomTat, mau) => {
        if (id !== tt.runId) return;
        const loi = { ...tt.loi };
        const co = (x: number | undefined): x is number => typeof x === 'number' && Number.isFinite(x) && x > 0;
        /* Metric CÓ số tổng kết thì không được mang lỗi: một `onXong` tới muộn sau `chotDoDang` (lỗi
           kết nối đã chốt sớm và ghi `not-measured` cho chặng chưa tới) phải xoá đúng những lỗi ấy,
           không thì ô hiện «Không đo được» cạnh chính con số vừa đo. */
        if (co(tomTat.download)) delete loi.download;
        if (co(tomTat.upload)) delete loi.upload;
        if (co(tomTat.latency)) delete loi.latency;
        if (!co(tomTat.download) && !loi.download) loi.download = 'not-measured';
        if (!co(tomTat.upload) && !loi.upload) loi.upload = 'not-measured';
        if (!co(tomTat.latency) && !loi.latency) loi.latency = 'not-measured';
        const ket: Partial<TrangThaiSpeedtest> = {
          downloadMbps: co(tomTat.download) ? bpsSangMbps(tomTat.download) : null,
          uploadMbps: co(tomTat.upload) ? bpsSangMbps(tomTat.upload) : null,
          pingMs: co(tomTat.latency) ? Math.round(tomTat.latency * 10) / 10 : null,
          mauDown: mau.down.filter((b) => b > 0).map(bpsSangMbps).slice(-tranMau),
          mauUp: mau.up.filter((b) => b > 0).map(bpsSangMbps).slice(-tranMau),
          loi,
        };
        const soCo = [ket.downloadMbps, ket.uploadMbps, ket.pingMs].filter((x) => x !== null).length;
        chot(id, soCo === 3 ? 'completed' : soCo > 0 ? 'partial' : 'error', { ...ket, tienDo: soCo > 0 ? 1 : tt.tienDo });
      },
      onLoi: (thongBao) => {
        if (id !== tt.runId) return;
        // Ghi lỗi vào ĐÚNG metric của pha đang đo, rồi CHỐT NGAY: engine đã tự dừng và sẽ không báo
        // xong (xem `chotDoDang`). Một `onXong` lỡ tới sau vẫn được nhận — `chot` chỉ so mã lượt.
        const pha = tt.phase;
        if (pha === 'latency' || pha === 'download' || pha === 'upload') {
          tt = { ...tt, loi: { ...tt.loi, [pha]: thongBao } };
          chotDoDang(id, thongBao);
        }
      },
    };
    khung = tuyChon.taoKhung();
    henHan = setTimeout(() => {
      // Hết hạn: chốt với những gì đã có — kể cả tổng kết của các chặng ĐÃ QUA (xem `chotDoDang`).
      // Mẫu lẻ vẫn KHÔNG bao giờ làm «kết quả» (brief: số cuối từ aggregation).
      chotDoDang(id, 'timeout');
    }, hanMs);
    phatNgay();
    try {
      khung.chay(cb);
    } catch (e) {
      chot(id, 'error', { loi: { latency: String(e), download: String(e), upload: String(e) } });
    }
    return id;
  };

  const cancel = () => {
    if (!dangChay()) return;
    // Tăng mã TRƯỚC khi gỡ khung: callback rơi ra trong lúc gỡ đã là của lượt cũ.
    const idCu = tt.runId;
    tt = { ...tt, runId: idCu + 1 };
    goKhung();
    tt = { ...tt, phase: 'cancelled' };
    phatNgay();
  };

  return {
    start,
    cancel,
    subscribe: (cb) => {
      nguoiNghe.add(cb);
      return () => {
        nguoiNghe.delete(cb);
      };
    },
    dispose: () => {
      cancel();
      goKhung();
      if (henNhip !== null) {
        clearTimeout(henNhip);
        henNhip = null;
      }
      nguoiNghe.clear();
    },
    trangThai: () => tt,
  };
}
