/**
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * GÓI MẪU DỰNG QUA FILE THẬT CỦA BẢN CÀI — `?kichban=maugoi` (B-T5, 25/09)
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 *
 * Người lái: `scripts/tukiem/chay-do-maugoi.mjs` (gate `check:cut:maugoi:app`). Gate thuần `check:cut:mau`
 * đã đo luật gói bằng argv + sidecar; thứ nó KHÔNG chạm là đường native: `run_cut` chép thật qua IPC,
 * `save_text_file`/`read_text_file`/`doc_file_phien`/`source_ref_for_path`, `appDataDir` của Tauri, hộp
 * chữ đo bằng font thật của WKWebView, và lượt render `runBulkExport` thật. Trang này chạy BA LẦN MỞ APP,
 * mỗi lần một pha (`CauHinhMauGoi.pha`), với `HOME` người lái đặt vào một hồ sơ tạm:
 *
 *   xuat (hồ sơ A, mới tinh) — mở dự án mẫu qua `applyProjectDocument` (cửa MỞ DỰ ÁN), «Lưu làm mẫu» vào
 *        thư viện của hồ sơ A, «Xuất gói» ra thư mục người lái chỉ, đọc lại gói bằng `read_text_file`.
 *   [người lái: băm file gốc, DỜI chúng khỏi tầm với]
 *   nhap (hồ sơ B, mới tinh) — «Nhập gói» từ file gói; thư viện hồ sơ B đọc lại từ đĩa; mọi tài nguyên
 *        phải nằm trong `<appData B>/mau-dung/tai-nguyen/<id>/`.
 *   [người lái: DỜI luôn thư mục gói]
 *   dung (hồ sơ B, lần mở MỚI) — thư viện còn mẫu sau khởi động lại; lấp ô bằng tư liệu NGẮN hơn ô với
 *        «Giữ khung cuối» + tên khách dài; `taoDuAnTuMau` (cửa nút «Tạo từ mẫu»); render thật.
 *   [người lái: ffprobe/giải mã file ra; băm lại file gốc]
 *
 * Hộp chọn thư mục/file của hệ điều hành KHÔNG được lái (bản cài không bấm được hộp thoại): `xuatMauRaThuMuc`
 * và `nhapMauTuGoi` nhận đường thẳng — mọi thao tác file sau đó là cùng một đường với nút.
 *
 * AN TOÀN: trang so `appDataDir()` với `hoSo` TRƯỚC khi đọc/ghi thư viện — lệch là DỪNG (không bao giờ ghi
 * vào thư viện mẫu thật của Boss). KHÔNG `console.log`; kết quả nộp qua `tu_kiem_ket_qua`.
 */
import React from 'react';
import { createRoot } from 'react-dom/client';

import { App } from '../../App';
import { initUiScale } from '../../lib/uiScale';
import { useStore as useHostStore } from '../../store/useStore';
import { useStore } from '../store/useStore';
import { droppedSourceRefFromPath, readTextFile } from '../engine';
import { applyProjectDocument } from '../services/projectFile';
import { parseProjectDocument } from '../services/projectSchema';
import {
  docMau,
  docThuVien,
  doTuLieu,
  luuMauTuDuAn,
  nhapMauTuGoi,
  taiNguyenMatCuaMau,
  taoDuAnTuMau,
  TEN_FILE_THU_VIEN,
  xuatMauRaThuMuc,
} from '../services/mauDung';
import {
  cacOCuaMau,
  docGoiMau,
  DUOI_GOI_MAU,
  giuCuoiCuaMau,
  lyDoChan,
  taiNguyenCuaMau,
  tenTepAnToan,
  type DienMau,
} from '../core/mauDung';
import { beginBatch, endBatch, runBulkExport } from '../services/mediaExportService';
import { lopPhuHienThi, nhacNgheDuoc } from '../core/track';
import { boTriChuCua } from '../components/overlayStage';
import { coChuDinh } from '../core/coChu';
import {
  CHU_KHACH_MAU_GOI,
  duAnMauGoi,
  ID_NGUON_O,
  KHUNG_MAU_GOI,
  TEN_MAU_GOI,
  TEN_O_MAU_GOI,
  type CauHinhMauGoi,
} from './mauGoiKichBan';

async function tauriCore(): Promise<typeof import('@tauri-apps/api/core')> {
  return import(/* @vite-ignore */ '@tauri-apps/api/core');
}
async function tauriPath(): Promise<typeof import('@tauri-apps/api/path')> {
  return import(/* @vite-ignore */ '@tauri-apps/api/path');
}
const ngu = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
async function cho(dk: () => boolean, hanMs: number, buocMs = 100): Promise<boolean> {
  const t0 = performance.now();
  while (performance.now() - t0 < hanMs) {
    if (dk()) return true;
    await ngu(buocMs);
  }
  return dk();
}
async function danhThucCuaSo(): Promise<void> {
  try {
    const w = await import(/* @vite-ignore */ '@tauri-apps/api/window');
    const cs = w.getCurrentWindow();
    await cs.show();
    await cs.unminimize();
    await cs.setFocus();
  } catch {
    /* thiếu quyền thì chỉ mất một lời mời */
  }
}
const loiChu = (e: unknown): string => (e instanceof Error ? `${e.message}\n${e.stack ?? ''}` : String(e));

/*
 * localStorage KHÔNG chắc theo `HOME`: kho dữ liệu của WKWebView mở theo thư mục nhà của TÀI KHOẢN, không theo biến
 * môi trường. Mở dự án mẫu đổi `cutSettings` ⇒ host tự lưu `fastcut.settings.v1` (bộ mã hoá, chất lượng, số luồng…)
 * — chạy gate trên máy Boss mà không trả lại là ghi đè thiết lập thật của Boss. Chụp TOÀN BỘ trước khi mount, trả
 * lại TOÀN BỘ trước khi nộp kết quả (sau khi mọi hẹn giờ tự lưu đã chạy).
 */
function chupLocalStorage(): Map<string, string> | null {
  try {
    const m = new Map<string, string>();
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k !== null) m.set(k, localStorage.getItem(k) ?? '');
    }
    return m;
  } catch {
    return null;
  }
}
function traLocalStorage(anh: Map<string, string> | null): { traLai: boolean; soKhoa: number; doi: number; xoa: number } {
  if (!anh) return { traLai: false, soKhoa: 0, doi: 0, xoa: 0 };
  let doi = 0;
  let xoa = 0;
  try {
    const hienTai: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k !== null) hienTai.push(k);
    }
    for (const k of hienTai) {
      if (!anh.has(k)) {
        localStorage.removeItem(k);
        xoa += 1;
      }
    }
    for (const [k, v] of anh) {
      if (localStorage.getItem(k) !== v) {
        localStorage.setItem(k, v);
        doi += 1;
      }
    }
    return { traLai: true, soKhoa: anh.size, doi, xoa };
  } catch {
    return { traLai: false, soKhoa: anh.size, doi, xoa };
  }
}

type Buoc = Record<string, unknown>;

/** Tài nguyên thiết kế của một mẫu, dạng người lái đọc được. */
function moTaTaiNguyen(mau: ReturnType<typeof docMau>): { loai: string; duong: string }[] {
  return mau ? taiNguyenCuaMau(mau).map((t) => ({ loai: t.loai, duong: t.duong })) : [];
}

/* ──────────────────────────────── PHA XUẤT (hồ sơ A) ──────────────────────────────── */
async function phaXuat(fx: CauHinhMauGoi, buoc: Buoc): Promise<void> {
  if (!fx.goc || !fx.goiRoot) throw new Error('pha xuat cần `goc` + `goiRoot`');
  const truoc = await docThuVien();
  buoc.thuVienTruoc = { so: truoc.tv.mau.length, loi: truoc.loi };

  const doc = parseProjectDocument(JSON.stringify(duAnMauGoi(fx.goc, fx.kichThuoc)));
  buoc.moDuAn = await applyProjectDocument(doc);
  buoc.nguonDaProbe = await cho(() => {
    const s = useStore.getState().sources;
    return s.length === 2 && s.every((x) => x.probe !== null);
  }, 20_000, 150);

  const luu = await luuMauTuDuAn(TEN_MAU_GOI, [{ nguonId: ID_NGUON_O, ten: TEN_O_MAU_GOI, khung: { ...KHUNG_MAU_GOI } }]);
  if (!luu.ok) throw new Error(`«Lưu làm mẫu» hỏng: ${luu.loi} ${JSON.stringify(luu.params ?? {})}`);
  const muc = luu.tv.mau.find((m) => m.ten === TEN_MAU_GOI);
  if (!muc) throw new Error('thư viện sau khi lưu không có mẫu vừa lưu');
  const mau = docMau(muc);
  buoc.luu = { so: luu.tv.mau.length, id: muc.id, ten: muc.ten };
  buoc.oCuaMau = mau ? cacOCuaMau(mau).map((o) => ({ nguonId: o.nguonId, ten: o.ten, doDaiCan: o.doDaiCan, khung: o.khung ?? null })) : null;
  buoc.taiNguyenMau = moTaTaiNguyen(mau);

  const xuat = await xuatMauRaThuMuc(muc, fx.goiRoot);
  buoc.xuat = xuat;
  if (!xuat.ok) return;
  /* Đọc lại gói bằng ĐÚNG bộ đọc của nút «Nhập gói» (`read_text_file` + `docGoiMau`). */
  const { join } = await tauriPath();
  const goiJson = await join(xuat.duong, `${tenTepAnToan(muc.ten)}${DUOI_GOI_MAU}`);
  buoc.goiJson = goiJson;
  const goi = docGoiMau(await readTextFile(goiJson));
  const mauGoi = parseProjectDocument(goi.duAn);
  buoc.goi = {
    ten: goi.ten,
    taiNguyen: goi.taiNguyen,
    taiNguyenTrongDuAn: moTaTaiNguyen(mauGoi),
    duongO: mauGoi.sources.filter((s) => s.oTrong).map((s) => s.path),
  };
}

/* ──────────────────────────────── PHA NHẬP (hồ sơ B, mới) ──────────────────────────────── */
async function phaNhap(fx: CauHinhMauGoi, buoc: Buoc, appData: string): Promise<void> {
  if (!fx.goiJson) throw new Error('pha nhap cần `goiJson`');
  const truoc = await docThuVien();
  buoc.thuVienTruoc = { so: truoc.tv.mau.length, loi: truoc.loi };
  const nhap = await nhapMauTuGoi(fx.goiJson);
  buoc.nhap = nhap.ok ? { ok: true, ten: nhap.ten, soTep: nhap.soTep, id: nhap.id } : nhap;
  if (!nhap.ok) return;
  /* Đọc lại TỪ ĐĨA — không tin bản trong bộ nhớ mà hàm nhập trả về. */
  const sau = await docThuVien();
  const muc = sau.tv.mau.find((m) => m.id === nhap.id);
  const mau = muc ? docMau(muc) : null;
  const { join } = await tauriPath();
  buoc.thuVienSau = { so: sau.tv.mau.length, loi: sau.loi, coMuc: !!muc, docDuoc: !!mau };
  buoc.thuMucTaiNguyen = await join(appData, 'mau-dung', 'tai-nguyen', nhap.id);
  buoc.taiNguyenMau = moTaTaiNguyen(mau);
  buoc.thieu = mau ? (await taiNguyenMatCuaMau(mau)).map((t) => t.duong) : null;
}

/* ──────────────────────────────── PHA DÙNG (hồ sơ B, lần mở mới) ──────────────────────────────── */
async function phaDung(fx: CauHinhMauGoi, buoc: Buoc): Promise<void> {
  if (!fx.idMau || !fx.khach || !fx.outputDir) throw new Error('pha dung cần `idMau` + `khach` + `outputDir`');
  const tv = await docThuVien();
  const muc = tv.tv.mau.find((m) => m.id === fx.idMau);
  buoc.thuVien = { so: tv.tv.mau.length, loi: tv.loi, coMuc: !!muc };
  if (!muc) return;
  const mau = docMau(muc);
  if (!mau) throw new Error('mẫu nhập không đọc nổi sau khởi động lại');
  buoc.taiNguyenMau = moTaTaiNguyen(mau);
  buoc.thieu = (await taiNguyenMatCuaMau(mau)).map((t) => t.duong);

  const ref = await droppedSourceRefFromPath(fx.khach);
  if (!ref) throw new Error(`không thấy tư liệu khách ${fx.khach}`);
  const tl = await doTuLieu(ref);
  const o = cacOCuaMau(mau).find((x) => x.nguonId === ID_NGUON_O);
  if (!o) throw new Error('mẫu nhập mất ô');
  buoc.o = { doDaiCan: o.doDaiCan, doDaiKhach: tl.doDai };
  const coBan: DienMau = {
    o: { [ID_NGUON_O]: { duong: ref.path, ten: ref.name, sizeBytes: ref.sizeBytes, doDai: tl.doDai, diemVao: 0 } },
    chu: { ...CHU_KHACH_MAU_GOI },
  };
  /* Mặc định «chặn» (lát 1) phải chặn ô ngắn — đối chứng cho nhánh giữ khung bên dưới. */
  buoc.chanKhiMacDinh = lyDoChan(mau, coBan).map((x) => x.loai);
  const dien: DienMau = { ...coBan, khiNgan: 'giuKhung' };
  buoc.chanKhiGiu = lyDoChan(mau, dien).map((x) => x.loai);
  buoc.giuCuoiDuKien = [...giuCuoiCuaMau(mau, dien)];

  const tao = await taoDuAnTuMau(mau, dien, { nen: 'mo' });
  buoc.tao = tao.ok ? { ok: true, outcome: tao.outcome, giuCuoi: tao.giuCuoi, vuaChu: tao.vuaChu, soO: tao.soO } : tao;
  if (!tao.ok) return;
  await cho(() => useStore.getState().sources.every((x) => x.probe !== null), 20_000, 150);

  const st = useStore.getState();
  buoc.duAn = {
    sources: st.sources.map((s) => ({ id: s.id, path: s.ref.path, coProbe: s.probe !== null })),
    segments: st.segments.map((s) => ({ id: s.id, sourceId: s.sourceId ?? null, startTime: s.startTime, endTime: s.endTime,
      timelineStart: s.timelineStart, giuKhung: s.giuKhung ?? null })),
    overlays: st.overlays.map((v) => ({ id: v.id, type: v.type, sourcePath: v.sourcePath ?? null, text: v.text ?? null,
      hopRong: v.hopRong ?? null, tuCo: v.tuCo ?? null })),
    music: st.musicTracks.map((m) => ({ id: m.id, sourcePath: m.sourcePath ?? null })),
  };
  const chu = st.overlays.find((v) => v.type === 'text');
  const bt = chu ? boTriChuCua(chu, chu.text ?? '', coChuDinh(chu)) : null;
  buoc.boTriChu = bt ? { dong: bt.dong, co: bt.co, rongNoiDung: bt.rongNoiDung, tran: bt.tran, hopRong: chu?.hopRong ?? null } : null;

  /* RENDER — cùng yêu cầu mà hộp RENDER dựng (`BulkRenderModal`): nguồn chính, thư viện lớp/nhạc đã lọc hàng ẩn/câm. */
  const main = st.sources[0];
  let planJson = '';
  const ctrl = beginBatch();
  try {
    const kq = await runBulkExport({
      source: main.ref,
      segments: st.segments,
      settings: { ...st.cutSettings, outputDir: fx.outputDir, overwrite: true },
      probe: main.probe,
      sources: st.sources,
      addIns: { overlays: lopPhuHienThi(st.overlays, st.tracks), musicTracks: nhacNgheDuoc(st.musicTracks, st.tracks) },
      signal: ctrl.signal,
      onPlan: (p) => {
        planJson = JSON.stringify(p);
      },
    });
    buoc.render = {
      succeeded: kq.succeeded,
      failed: kq.failed,
      notRun: kq.notRun,
      cancelled: kq.cancelled,
      elapsedMs: kq.elapsedMs,
      outputDir: kq.outputDir,
      items: kq.plan.items.map((i) => ({ segmentId: i.segmentId, fileName: i.fileName, start: i.start, end: i.end, mode: i.mode,
        inputPath: i.inputPath ?? null, addInCount: i.addInCount, addInNotes: i.addInNotes, reencodeReason: i.reencodeReason ?? null })),
      outcomes: kq.outcomes.map((x) => ({ taskId: x.taskId, ok: x.ok, outputPath: x.outputPath ?? null, loi: x.errorMessage ?? null, note: x.note ?? null })),
    };
  } finally {
    endBatch(ctrl);
  }
  buoc.keHoachCoDuongGoc = planJson.includes(fx.gocDir);
  buoc.keHoachCoDuongGoi = !!fx.goiDir && planJson.includes(fx.goiDir);
  buoc.coKeHoach = planJson !== '';
}

export async function chayDoMauGoi(): Promise<void> {
  const core = await tauriCore();
  const t0 = performance.now();
  const buoc: Buoc = {};
  const loiCuaSo: string[] = [];
  let pha = '?';
  const anhLS = chupLocalStorage();
  try {
    const cauHinh = await core.invoke<{ fixtures: unknown }>('tu_kiem_cau_hinh');
    const fx = (Array.isArray(cauHinh.fixtures) ? cauHinh.fixtures[0] : null) as CauHinhMauGoi | null;
    if (!fx || fx.nhanh !== 'maugoi' || !fx.hoSo || !fx.gocDir) throw new Error('SKY_SELFTEST_FIXTURE cần {nhanh:"maugoi", pha, hoSo, gocDir, …}');
    pha = fx.pha;

    window.addEventListener('error', (e) => loiCuaSo.push(`error: ${e.message}`));
    window.addEventListener('unhandledrejection', (e) => loiCuaSo.push(`rejection: ${String((e as PromiseRejectionEvent).reason)}`));

    /* AN TOÀN TRƯỚC HẾT: thư viện mẫu nằm ở `<appData>/mau-dung/`. appData phải thuộc hồ sơ tạm. */
    const { appDataDir, join } = await tauriPath();
    const appData = await appDataDir();
    buoc.appData = appData;
    buoc.thuVienFile = await join(appData, 'mau-dung', TEN_FILE_THU_VIEN);
    if (!appData.startsWith(`${fx.hoSo.replace(/\/+$/, '')}/`)) {
      throw new Error(`appDataDir ${appData} KHÔNG nằm trong hồ sơ tạm ${fx.hoSo} — dừng trước khi chạm thư viện mẫu thật`);
    }

    /* mount <App> THẬT dưới StrictMode (cùng khuôn doTocDo/doWmNen) — thư viện, gói và render chạy trong app sống. */
    const host = document.getElementById('root') ?? document.body.appendChild(document.createElement('div'));
    await danhThucCuaSo();
    initUiScale();
    createRoot(host).render(React.createElement(React.StrictMode, null, React.createElement(App)));
    buoc.mount = await cho(() => host.querySelectorAll('*').length >= 50, 20_000);
    await ngu(600);
    useHostStore.getState().setWorkspace('cut');
    await cho(() => useHostStore.getState().workspace === 'cut', 5_000);
    await ngu(800);

    if (fx.pha === 'xuat') await phaXuat(fx, buoc);
    else if (fx.pha === 'nhap') await phaNhap(fx, buoc, appData);
    else if (fx.pha === 'dung') await phaDung(fx, buoc);
    else throw new Error(`pha lạ: ${String(fx.pha)}`);
  } catch (e) {
    buoc.loi = loiChu(e);
  }
  buoc.loiCuaSo = loiCuaSo;
  /* Hẹn giờ tự lưu thiết lập của host là 300 ms sau thay đổi cuối — chờ quá nó rồi mới trả localStorage. */
  await ngu(1_200);
  buoc.localStorage = traLocalStorage(anhLS);
  try {
    await core.invoke('tu_kiem_ket_qua', { json: JSON.stringify({ pha, buoc, giay: Math.round((performance.now() - t0) / 100) / 10, moiTruong: { url: location.href } }) });
  } catch {
    /* người lái sẽ báo «bản cài không ghi file kết quả» */
  }
}
