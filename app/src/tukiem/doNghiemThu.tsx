/**
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * NGHIỆM THU GOM — `?kichban=nghiemthu` (lô sau 3.5, 26/09, làn AC · TRANG-THAI §4.10)
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 *
 * Người lái: `scripts/tukiem/chay-do-nghiemthu.mjs`. MỘT trang, bốn nhánh (fixture `nhanh`) — mỗi nhánh là một ca
 * còn thiếu của sáu lô nghiệm thu mà không bàn đo sẵn có nào trả lời trên bản cài:
 *   · `vochung`  (lô vi)  chip phiên bản + dấu build ở cả ba workspace (D1 0.2) · Config Hub ở 1 024×700 · «Gom log»
 *                         ra .zip thật (D1 0.3 — người lái mở gói, tìm engine.log).
 *   · `album`    (lô iii) K10 mục lục ghi hỏng (người lái biến `index.json` thành THƯ MỤC trong hồ sơ tự kiểm) · K11
 *                         sửa A rồi sang B ngay / xoá quyển đang chờ lưu · T9 PDF có hồ sơ in (người lái đọc byte PDF).
 *   · `dlhuy`    (lô iv)  huỷ một lượt tải đang chạy + «Stop all» — nguồn loopback bóp băng thông của người lái.
 *   · `retouch`  (lô ii)  T7 khớp tông → ⌘Z → ⇧⌘Z → đổi ảnh → ⌘E → (lượt 2) mở lại: khung đang bày không đen, không
 *                         trống sau khung đầu, không phải khung của ảnh khác, khớp chữ ký khung đã chốt.
 * Ca phá chỉ trên hồ sơ/thư mục vứt đi của người lái. Nộp qua `tu_kiem_ket_qua` (không `console.log`, xem `doCove.tsx`).
 *
 * «KHUNG ĐEN/TRỐNG/CŨ» ĐO Ở ĐÂU: DOM của Viewer (hai `<img>` before/after + hộp `opacity-0` khi chưa có hình học) mỗi rAF,
 * và điểm ảnh của từng `after` mới (vẽ 16×16 sau `decode()`). Không phải ảnh compositor — chụp màn đòi quyền OS, lô này
 * không xin quyền mới. Ghi rõ trong bảng.
 */
import React from 'react';
import { createRoot } from 'react-dom/client';

import { App } from '../App';
import { TienTrinhMoCoiDialog } from '../components/TienTrinhMoCoiDialog';
import { initUiScale } from '../lib/uiScale';
import { getJob, setBaseUrl, thumb } from '../lib/api';
import { useStore } from '../store/useStore';
import { useAlbumStore } from '../store/useAlbumStore';
import { useStore as useDownloadStore } from '../download/store/useStore';
import { chayKhopTong, useKhopTong } from '../store/khopTong';
import { laKhungTam } from '../retouch/preview/usePreviewScheduler';
import { loadSessionFile, parseRetouchSessionDoc, RETOUCH_SESSION_FILE } from '../lib/sessionPersist';
import { dungAlbum, KHO_DUNG_SAN, type AlbumDoc } from '../lib/album';
import { xuatAlbum } from '../lib/albumExport';
import { toPlainParams } from '../lib/types';

type Hang = { phep: string; loi?: string; khongDo?: string } & Record<string, unknown>;
interface Fx {
  nhanh: 'workspaces' | 'vochung' | 'album' | 'dlhuy' | 'retouch' | 'mocoi';
  engineUrl?: string;
  nhipTim?: string;
  /** Cửa việc của người lái (`/lam?viec=…`): việc phải làm TỪ NGOÀI webview (đổi file trong hồ sơ). */
  lenh?: string;
  anh?: string[];
  xuat?: string;
  icc?: string;
  /** dlhuy */
  url?: string;
  outputDir?: string;
  /** retouch */
  pha?: 1 | 2;
  moc?: { chuKy: number[]; rgb: number[]; exposure: number };
}

const ngu = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
async function cho(dk: () => boolean, hanMs: number, buocMs = 50): Promise<boolean> {
  const t0 = performance.now();
  while (performance.now() - t0 < hanMs) {
    if (dk()) return true;
    await ngu(buocMs);
  }
  return dk();
}
async function tauriCore(): Promise<typeof import('@tauri-apps/api/core')> {
  return import(/* @vite-ignore */ '@tauri-apps/api/core');
}
/** Mời cửa sổ ra trước — CÓ HẠN (promise IPC có thể không bao giờ về khi màn khoá, xem `doRetouchHieuSuat.tsx`). */
async function danhThucCuaSo(): Promise<string> {
  const xong = (async () => {
    const w = await import(/* @vite-ignore */ '@tauri-apps/api/window');
    const cs = w.getCurrentWindow();
    await cs.show();
    await cs.unminimize();
    await cs.setFocus();
    return 'ok';
  })().catch((e: unknown) => `hỏng ${String(e)}`);
  return Promise.race([xong, ngu(8000).then(() => 'HẾT HẠN')]);
}
let URL_NHIP: string | undefined;
function nhip(moc: string): void {
  if (URL_NHIP) void fetch(`${URL_NHIP}?${encodeURIComponent(moc)}`).catch(() => {});
}
/** Nhờ người lái làm một việc từ ngoài webview; trả JSON của nó. */
async function lamNgoai(fx: Fx, viec: string, thamSo: Record<string, string> = {}): Promise<Record<string, unknown>> {
  if (!fx.lenh) throw new Error('fixture thiếu `lenh`');
  const q = new URLSearchParams({ viec, ...thamSo });
  const r = await fetch(`${fx.lenh}?${q}`);
  return (await r.json()) as Record<string, unknown>;
}
const nutCo = (chu: string, goc: ParentNode = document): HTMLButtonElement | null =>
  [...goc.querySelectorAll<HTMLButtonElement>('button')].find((b) => (b.textContent ?? '').includes(chu)) ?? null;
const nutNhan = (nhan: string, goc: ParentNode = document): HTMLButtonElement | null =>
  [...goc.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.getAttribute('aria-label') === nhan && b.getClientRects().length > 0) ?? null;
const hopHub = (): HTMLElement | null => document.querySelector<HTMLElement>('[role="dialog"][data-hub-ws]');

/* ── CHỮ KÝ ẢNH: 16×16 độ sáng (0..255) — đủ phân biệt «đen», «ảnh khác», «cùng khung»; không đủ để chấm chất lượng ── */
async function chuKyAnh(src: string | HTMLImageElement): Promise<number[] | null> {
  const img = typeof src === 'string' ? Object.assign(new Image(), { src }) : src;
  try { await img.decode(); } catch { return null; }
  if (!img.naturalWidth) return null;
  const c = document.createElement('canvas');
  c.width = 16; c.height = 16;
  const g = c.getContext('2d', { willReadFrequently: true });
  if (!g) return null;
  g.drawImage(img, 0, 0, 16, 16);
  const d = g.getImageData(0, 0, 16, 16).data;
  const ra: number[] = [];
  for (let i = 0; i < d.length; i += 4) ra.push(Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]));
  return ra;
}
const tb = (a: number[]): number => a.reduce((s, v) => s + v, 0) / Math.max(1, a.length);
/** Lệch trung bình tuyệt đối giữa hai chữ ký (0..255). */
const lech = (a: number[] | null, b: number[] | null): number =>
  !a || !b || a.length !== b.length ? 999 : Math.round(a.reduce((s, v, i) => s + Math.abs(v - b[i]), 0) / a.length * 10) / 10;
const laDen = (k: number[] | null): boolean => !!k && tb(k) < 6 && Math.max(...k) < 24;

/**
 * HỘP Ở CỬA SỔ HẸP (lô vi · K1/K8): hộp nằm trong cửa sổ, tiêu đề thấy được, không cuộn ngang tầng trang, và không nút nào
 * bị cắt khỏi cửa sổ mà KHÔNG nằm trong một vùng cuộn (không với tới được). Đọc hình học THẬT của WKWebView.
 */
function kiemHop(hop: HTMLElement | null, tieuDeChu: string): Record<string, unknown> {
  const W = document.documentElement.clientWidth;
  const H = document.documentElement.clientHeight;
  const r = hop?.getBoundingClientRect();
  const cuon = [...(hop?.querySelectorAll<HTMLElement>('*') ?? [])].filter((el) => {
    const cs = getComputedStyle(el);
    return /(auto|scroll)/.test(cs.overflowY) && el.scrollHeight > el.clientHeight + 1;
  });
  const tieuDe = [...(hop?.querySelectorAll<HTMLElement>('*') ?? [])].find((d) => (d.textContent ?? '').trim() === tieuDeChu && d.children.length === 0);
  const rT = tieuDe?.getBoundingClientRect();
  const catMat = [...(hop?.querySelectorAll<HTMLElement>('button') ?? [])].filter((b) => {
    const rb = b.getBoundingClientRect();
    if (!rb.width || !rb.height) return false;
    return (rb.bottom > H + 1 || rb.right > W + 1 || rb.top < -1) && !cuon.some((c) => c.contains(b));
  }).map((b) => (b.textContent || b.getAttribute('aria-label') || '?').trim().slice(0, 30));
  const loi: string[] = [];
  if (!hop) loi.push('không thấy hộp');
  if (r && (r.right > W + 1 || r.bottom > H + 1 || r.left < -1 || r.top < -1)) loi.push(`hộp tràn cửa sổ ${JSON.stringify([Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)])}`);
  if (!rT || rT.top < 0 || rT.bottom > H) loi.push(`tiêu đề «${tieuDeChu}» ra ngoài cửa sổ`);
  if (document.documentElement.scrollWidth > W + 1) loi.push('cuộn ngang tầng trang');
  if (catMat.length) loi.push(`nút bị cắt ngoài vùng cuộn: ${catMat.join(', ')}`);
  return { cuaSo: [W, H], hop: r && [Math.round(r.width), Math.round(r.height)], soVungCuon: cuon.length, ...(loi.length ? { loi: loi.join(' · ') } : {}) };
}

/* ═════════════════════════════════════════════ NHÁNH vochung ═════════════════════════════════════════════ */
async function checkWorkspaceNavigation(bang: Hang[]): Promise<void> {
  const choices = [['cut', 'Fast Cut'], ['download', 'Download'], ['retouch', 'Retouch']] as const;
  const buttons = () => Array.from(document.querySelectorAll<HTMLButtonElement>('.dock-workspaces button'));
  const labels = buttons().map((b) => b.textContent?.trim()).join(', ');
  if (labels !== 'Fast Cut, Retouch, Download') throw new Error('Unexpected workspace selector: ' + labels);
  for (const [id, label] of choices) {
    buttons().find((button) => button.textContent?.trim() === label)?.click();
    const selected = await cho(() => useStore.getState().workspace === id
      && buttons().find((b) => b.getAttribute('aria-pressed') === 'true')?.textContent?.trim() === label, 5_000);
    if (!selected) throw new Error('Could not switch to ' + label);
    bang.push({ phep: 'Open workspace through dock', workspace: label });
  }
}

async function nhanhVoChung(bang: Hang[]): Promise<void> {
  await checkWorkspaceNavigation(bang);
  const core = await tauriCore();
  const info = await core.invoke<{ version: string; build: string }>('app_build_info');
  const vNgan = `V${info.version.split('.').slice(0, 2).join('.')}`;
  bang.push({ phep: 'app_build_info (Rust) — nguồn so', ...info });
  /* Engine lên trước khi đọc chip: chip Retouch hiện số ENGINE, chưa nối thì chip đỏ và tooltip là câu lỗi. */
  const engineOk = await cho(() => useStore.getState().health !== null, 60_000, 200);
  for (const ws of ['retouch', 'cut', 'download'] as const) {
    useStore.getState().setWorkspace(ws);
    await cho(() => useStore.getState().workspace === ws, 5_000);
    await ngu(1_500);
    const chip = [...document.querySelectorAll<HTMLElement>('header *, [role="banner"] *')]
      .find((el) => /^V\d+\.\d+$/.test((el.textContent ?? '').trim()) && el.children.length <= 1 && el.getClientRects().length > 0);
    const chipChu = (chip?.textContent ?? '').trim();
    const chipTitle = chip?.closest('[title]')?.getAttribute('title') ?? '';
    const nut = document.querySelector<HTMLButtonElement>('.dock-utilities > button');
    nut?.click();

    const moHub = await cho(() => hopHub() !== null, 5_000);
    await ngu(400);
    const hub = hopHub();
    const dongBuild = [...(hub?.querySelectorAll<HTMLElement>('span') ?? [])].find((s) => /^build /.test((s.textContent ?? '').trim()));
    const build = (dongBuild?.textContent ?? '').trim();
    const loi: string[] = [];
    if (!moHub) loi.push('Config Hub không mở');
    if (ws !== 'download' && chipChu !== vNgan) loi.push(`chip «${chipChu}» ≠ ${vNgan}`);
    if (build !== `build ${info.build}`) loi.push(`dòng build «${build}» ≠ «build ${info.build}»`);
    if (ws === 'retouch' && engineOk && !chipTitle.includes(`build ${info.build}`)) loi.push(`tooltip chip thiếu dấu build: «${chipTitle}»`);
    bang.push({ phep: `About ở ${ws}: chip ${vNgan} + dấu build = app_build_info`, chip: chipChu, build, hubWs: hub?.dataset.hubWs, quaNut: !!nut, chipTitle: chipTitle.slice(0, 120), ...(loi.length ? { loi: loi.join(' · ') } : {}) });
    useStore.getState().setControlCenterOpen(false);
    await cho(() => hopHub() === null, 3_000);
  }

  /* ── Config Hub ở 1 024×700: đầu/chân cố định, thân cuộn trong, không cuộn ngang, không cắt nút (lô vi · K1–K9) ── */
  useStore.getState().setWorkspace('retouch');
  await ngu(800);
  await core.invoke('tu_kiem_dat_co_cua_so', { rong: 1024, cao: 700 });
  await cho(() => document.documentElement.clientWidth <= 1030, 5_000);
  await ngu(600);
  useStore.getState().setControlCenterOpen(true);
  await cho(() => hopHub() !== null, 5_000);
  await ngu(400);
  for (const tab of ['Engine & model', 'Defaults', 'Advanced', 'System']) {
    const nhom = document.querySelector('[aria-label="Config Hub sections"]');
    const nutTab = nhom ? nutCo(tab, nhom) : null;
    if (!nutTab) { bang.push({ phep: `Config Hub 1 024×700 · tab ${tab}`, khongDo: 'không có tab này ở workspace Retouch' }); continue; }
    nutTab.click();
    await ngu(500);
    const k = kiemHop(hopHub(), 'Config Hub');
    bang.push({ phep: `Config Hub 1 024×700 · tab ${tab}: vừa cửa sổ, thân cuộn trong, không cắt nút`, ...k });
  }

  /* ── «Collect logs to send» (tab System) — gói .zip thật trên Desktop của HOME tạm; người lái mở gói ── */
  const nhomTab = document.querySelector('[aria-label="Config Hub sections"]');
  if (nhomTab) nutCo('System', nhomTab)?.click();
  await ngu(500);
  const hub = hopHub();
  const nutLog = hub ? nutCo('Collect logs to send', hub) : null;
  nutLog?.click();
  const coKq = await cho(() => /Logs collected: |Could not collect logs/.test(hopHub()?.textContent ?? ''), 60_000, 200);
  const dong = [...(hopHub()?.querySelectorAll<HTMLElement>('span') ?? [])].find((s) => /Logs collected: |Could not collect logs/.test(s.textContent ?? ''));
  const chu = (dong?.getAttribute('title') ?? dong?.textContent ?? '').trim();
  const zip = /(\/\S.*?\.zip)/.exec(chu)?.[1] ?? null;
  bang.push({ phep: '«Collect logs to send» ⇒ một .zip (người lái mở gói)', nut: !!nutLog, zip, chu: chu.slice(0, 160), ...(!nutLog ? { loi: 'không có nút' } : !coKq || !zip ? { loi: `không có kết quả gom log: «${chu}»` } : {}) });
  useStore.getState().setControlCenterOpen(false);
  await core.invoke('tu_kiem_dat_co_cua_so', { rong: 1440, cao: 900 });
  await ngu(400);
}

/* ═════════════════════════════════════════════ NHÁNH album ═════════════════════════════════════════════ */
async function docQuyen(thuMuc: string, id: string): Promise<AlbumDoc | 'rong' | null> {
  const core = await tauriCore();
  try {
    const t = await core.invoke<string>('read_text_file', { path: `${thuMuc}/${id}.json` });
    return t.trim() ? (JSON.parse(t) as AlbumDoc) : 'rong';
  } catch { return null; }
}
async function docMucLuc(thuMuc: string): Promise<string[] | string> {
  const core = await tauriCore();
  try {
    const t = await core.invoke<string>('read_text_file', { path: `${thuMuc}/index.json` });
    return (JSON.parse(t) as { muc: { id: string }[] }).muc.map((m) => m.id);
  } catch (e) { return `đọc hỏng: ${String(e).slice(0, 80)}`; }
}

async function nhanhAlbum(fx: Fx, bang: Hang[]): Promise<void> {
  const { appDataDir, join } = await import(/* @vite-ignore */ '@tauri-apps/api/path');
  const thuMuc = await join(await appDataDir(), 'sessions', 'album');
  const anh = fx.anh ?? [];
  if (anh.length < 4) throw new Error('fixture album cần ≥ 4 ảnh');
  const st = useStore.getState;
  st().restoreSession(parseRetouchSessionDoc(JSON.stringify({ format: 'retouch-session', version: 1, photos: anh.map((path) => ({ path, params: {} })), photoId: anh[0], selectedIds: [] })));
  await cho(() => st().photoIds.length === anh.length, 10_000);
  const kho = KHO_DUNG_SAN[0];
  const dung = (ten: string, ds: string[]): AlbumDoc => {
    const a = dungAlbum({ ten, buoiId: null, kho: kho.kho, khoId: kho.id, traiHaiTrang: false, soTrang: 2, anh: ds.map((photoId) => ({ photoId })) });
    if (!a) throw new Error(`dungAlbum trả null cho ${ten}`);
    return a;
  };
  const A = dung('Quyển A', anh.slice(0, 2));
  const B = dung('Quyển B', anh.slice(2, 4));
  const C = dung('Quyển C', [anh[0], anh[3]]);
  const al = useAlbumStore.getState;
  al().moManAlbum();
  await cho(() => al().daNapDanhSach, 10_000);
  for (const q of [A, B, C]) {
    al().datAlbum(q);
    await cho(() => al().trangThaiLuu === 'da-ghi', 10_000);
  }
  const muc0 = await docMucLuc(thuMuc);
  bang.push({ phep: 'dựng ba quyển A·B·C trên đĩa thật (hồ sơ tự kiểm)', thuMuc, mucLuc: muc0, ...(Array.isArray(muc0) && [A, B, C].every((q) => muc0.includes(q.id)) ? {} : { loi: `mục lục ${JSON.stringify(muc0)}` }) });

  /* K11a — sửa A rồi sang B NGAY (trước nhịp tự-lưu): cú sửa cuối của A nằm trong A, không rơi vào B */
  await al().moAlbum(A.id);
  al().capNhat((a) => ({ ...a, ten: 'A sửa cuối' }));
  await al().moAlbum(B.id);
  await ngu(2_500);
  const a1 = await docQuyen(thuMuc, A.id);
  const b1 = await docQuyen(thuMuc, B.id);
  const tenA = a1 && a1 !== 'rong' ? a1.ten : String(a1);
  const tenB = b1 && b1 !== 'rong' ? b1.ten : String(b1);
  bang.push({ phep: 'K11 · sửa A rồi mở B ngay ⇒ A trên đĩa mang cú sửa cuối, B không đổi, quyển đang mở là B', tenA, tenB, dangMo: al().album?.id === B.id ? 'B' : al().album?.ten,
    ...(tenA !== 'A sửa cuối' || tenB !== 'Quyển B' || al().album?.id !== B.id ? { loi: `A «${tenA}» · B «${tenB}» · đang mở ${al().album?.ten}` } : {}) });

  /* K11b — xoá quyển C trong lúc lượt lưu của nó còn chờ ⇒ không sống lại */
  await al().moAlbum(C.id);
  al().capNhat((a) => ({ ...a, ten: 'C sửa rồi xoá' }));
  await al().xoaAlbum(C.id);
  await ngu(2_500);
  const c1 = await docQuyen(thuMuc, C.id);
  const muc1 = await docMucLuc(thuMuc);
  const conC = Array.isArray(muc1) ? muc1.includes(C.id) : true;
  bang.push({ phep: 'K11 · xoá quyển đang chờ lưu ⇒ file rỗng, mục lục bỏ dòng, 2,5 s sau vẫn không sống lại', fileC: c1 === 'rong' ? 'rỗng' : c1 === null ? 'không có' : 'CÒN NỘI DUNG', mucLuc: muc1, danhSach: al().danhSach.map((m) => m.ten),
    ...(c1 !== 'rong' && c1 !== null ? { loi: 'file quyển C còn nội dung' } : conC ? { loi: 'mục lục còn C' } : al().danhSach.some((m) => m.id === C.id) ? { loi: 'danh sách còn C' } : {}) });

  /* K10 — mục lục GHI HỎNG thật: người lái thay `index.json` bằng một THƯ MỤC (rename tmp → index.json hỏng) */
  const hong = await lamNgoai(fx, 'chimuc-hong', { thuMuc });
  await al().moAlbum(A.id);
  al().capNhat((a) => ({ ...a, ten: 'A sau mục lục hỏng' }));
  const coLoi = await cho(() => al().trangThaiLuu === 'loi-chi-muc', 8_000, 100);
  await ngu(300);
  const chuManHinh = (document.body.textContent ?? '').includes('Saved to disk, but the album list was not updated');
  const a2 = await docQuyen(thuMuc, A.id);
  const b2 = await docQuyen(thuMuc, B.id);
  bang.push({ phep: 'K10 · mục lục ghi hỏng ⇒ «Saved to disk, but the album list was not updated»; quyển A đã ghi; quyển B còn nguyên', nguoiLai: hong, trangThaiLuu: al().trangThaiLuu, chuManHinh, dangMoManAlbum: al().dangMo,
    tenA: a2 && a2 !== 'rong' ? a2.ten : String(a2), tenB: b2 && b2 !== 'rong' ? b2.ten : String(b2),
    ...(hong.ok !== true ? { loi: `người lái không dựng được mục lục hỏng: ${JSON.stringify(hong)}` }
      : !coLoi ? { loi: `trạng thái lưu «${al().trangThaiLuu}», không phải loi-chi-muc` }
        : !chuManHinh ? { loi: 'màn hình không nói câu «Saved to disk, but the album list was not updated»' }
          : a2 === null || a2 === 'rong' || a2.ten !== 'A sau mục lục hỏng' ? { loi: 'file quyển A không mang bản sửa' }
            : b2 === null || b2 === 'rong' || b2.ten !== 'Quyển B' ? { loi: 'quyển B bị đụng' } : {}) });
  /* Lành lại: người lái trả `index.json` về file thường ⇒ «Thử lưu lại» dựng lại mục lục ĐỦ dòng (A + B) */
  const lanh = await lamNgoai(fx, 'chimuc-lanh', { thuMuc });
  al().thuLuuLai();
  const lanhOk = await cho(() => al().trangThaiLuu === 'da-ghi', 8_000, 100);
  const muc2 = await docMucLuc(thuMuc);
  bang.push({ phep: 'K10 · trả mục lục về thường + «Thử lưu lại» ⇒ đã ghi, mục lục có lại A và B', nguoiLai: lanh, trangThaiLuu: al().trangThaiLuu, mucLuc: muc2,
    ...(!lanhOk ? { loi: `trạng thái «${al().trangThaiLuu}»` } : !Array.isArray(muc2) || !muc2.includes(A.id) || !muc2.includes(B.id) ? { loi: `mục lục ${JSON.stringify(muc2)}` } : {}) });

  /* T9 — PDF album có hồ sơ in (Generic CMYK của hệ, chỉ đọc) và đối chứng không hồ sơ. Người lái đọc byte PDF. */
  const health = st().health as { features?: string[] } | null;
  const coCo = (health?.features ?? []).includes('iccNhung');
  const nguon: Record<string, { path: string; params: unknown }> = {};
  for (const id of anh.slice(0, 2)) nguon[id] = { path: id, params: toPlainParams(st().photos[id].params) };
  const aHienTai = al().album ?? A;
  const xuat = async (thuMucXuat: string, icc: string | null) => {
    try {
      const kq = await xuatAlbum(aHienTai, nguon, { thuMuc: thuMucXuat, lamPdf: true, dauCatMm: 0, icc: icc ? { path: icc, yDo: 'relative', bpc: true } : null });
      return { pdf: kq.pdf, boQua: kq.boQua, trang: kq.duongDanTrang.length };
    } catch (e) { return { loi: String(e).slice(0, 200) }; }
  };
  const coIcc = await xuat(`${fx.xuat}/co-icc`, fx.icc ?? null);
  const khongIcc = await xuat(`${fx.xuat}/khong-icc`, null);
  bang.push({ phep: 'T9 · /health có cờ iccNhung', features: (health?.features ?? []).filter((f) => /icc/i.test(f)), ...(coCo ? {} : { loi: 'engine không khai iccNhung' }) });
  bang.push({ phep: 'T9 · xuất PDF album CÓ hồ sơ in (người lái đọc /ICCBased · /OutputIntents)', ...coIcc, ...('loi' in coIcc ? { loi: coIcc.loi } : !coIcc.pdf ? { loi: 'không có PDF' } : {}) });
  bang.push({ phep: 'T9 · đối chứng: PDF KHÔNG hồ sơ in', ...khongIcc, ...('loi' in khongIcc ? { loi: khongIcc.loi } : !khongIcc.pdf ? { loi: 'không có PDF' } : {}) });
}

/* ═════════════════════════════════════════════ NHÁNH dlhuy ═════════════════════════════════════════════ */
async function nhanhDlHuy(fx: Fx, bang: Hang[]): Promise<void> {
  if (!fx.url || !fx.outputDir) throw new Error('fixture dlhuy cần url + outputDir');
  useStore.getState().setWorkspace('download');
  await cho(() => useStore.getState().workspace === 'download', 5_000);
  const dl = useDownloadStore;
  await cho(() => dl.getState().ytdlp !== null, 15_000, 100);
  bang.push({ phep: 'yt-dlp sidecar của bản cài trả lời', ytdlp: dl.getState().ytdlp?.ok === true, ...(dl.getState().ytdlp?.ok ? {} : { loi: JSON.stringify(dl.getState().ytdlp) }) });
  dl.getState().setSettings({ outputDir: fx.outputDir, quality: 'best', subtitles: false, thumbnail: false });

  /* Ca 1 — nút huỷ TRÊN DÒNG giữa lúc đang tải */
  const huyMot = async (nhan: string, bam: (id: string) => boolean): Promise<void> => {
    const truoc = dl.getState().items.length;
    dl.getState().addUrls(`${fx.url}?luot=${nhan}`);
    await cho(() => dl.getState().items.length > truoc, 3_000);
    const id = dl.getState().items[dl.getState().items.length - 1]?.id;
    if (!id) throw new Error(`${nhan}: không có mục`);
    const ready = await cho(() => dl.getState().items.find((i) => i.id === id)?.state === 'ready', 60_000, 100);
    dl.getState().startItem(id);
    const dangTai = await cho(() => {
      const m = dl.getState().items.find((i) => i.id === id);
      return m?.state === 'downloading' && (m.downloadedBytes ?? 0) > 0;
    }, 30_000, 50);
    const m0 = dl.getState().items.find((i) => i.id === id);
    const dauHuy = await lamNgoai(fx, 'moc-huy', { nhan });
    const t0 = performance.now();
    const daBam = bam(id);
    const huyXong = await cho(() => dl.getState().items.find((i) => i.id === id)?.state === 'cancelled', 5_000, 10);
    const msUi = Math.round(performance.now() - t0);
    await ngu(1_500);
    const ngoai = await lamNgoai(fx, 'sau-huy', { nhan });
    const m1 = dl.getState().items.find((i) => i.id === id);
    const loi: string[] = [];
    if (!ready) loi.push('không tới ready');
    if (!dangTai) loi.push(`không vào đang tải (${m0?.state} ${m0?.downloadedBytes ?? 0} B)`);
    if (!daBam) loi.push('không bấm được nút huỷ');
    if (!huyXong) loi.push(`trạng thái sau huỷ «${m1?.state}»`);
    if (msUi > 300) loi.push(`UI về «cancelled» sau ${msUi} ms > 300`);
    if (dauHuy.ok !== true) loi.push(`lúc bấm huỷ người lái không thấy kết nối mở + thư mục task-* (đối chứng thước): ${JSON.stringify(dauHuy)}`);
    bang.push({ phep: `${nhan}: huỷ giữa lúc tải ⇒ dòng «cancelled» ≤ 300 ms (người lái xét: kết nối đóng, không .part, file cũ nguyên)`,
      msUi, byteLucHuy: m0?.downloadedBytes, trangThai: m1?.state, loiDong: m1?.error ?? null, dauHuy, ngoai, ...(loi.length ? { loi: loi.join(' · ') } : {}) });
  };
  await huyMot('huy-dong', (id) => {
    const hang = [...document.querySelectorAll<HTMLElement>('[data-download-item], li, [role="row"]')].find((el) => el.querySelector('button[aria-label="Cancel this download"]'));
    const n = hang?.querySelector<HTMLButtonElement>('button[aria-label="Cancel this download"]') ?? nutNhan('Cancel this download');
    void id;
    n?.click();
    return !!n;
  });
  await huyMot('dung-het', () => {
    const n = [...document.querySelectorAll<HTMLButtonElement>('button')].find((b) => (b.textContent ?? '').trim() === 'Stop all');
    n?.click();
    return !!n;
  });

  /* Q7 — tên video DÀI, chọn dòng: tiêu đề nhóm «Formats» còn nguyên, tên cắt «…» gọn trong thẻ — ở 1 440 và 1 024×640 */
  const tenDai = 'Le cuoi Anh Tuan va Ngoc Lan tai nha tho Duc Ba Sai Gon ngay mua thu nam hai nghin khong tram hai muoi sau ban day du';
  const truocQ7 = dl.getState().items.length;
  dl.getState().addUrls(fx.url.replace(/clip\.mp4$/, `${encodeURIComponent(tenDai)}.mp4`));
  await cho(() => dl.getState().items.length > truocQ7, 3_000);
  const idDai = dl.getState().items[dl.getState().items.length - 1]?.id;
  const readyDai = await cho(() => dl.getState().items.find((i) => i.id === idDai)?.state === 'ready', 60_000, 100);
  const hang = [...document.querySelectorAll<HTMLElement>('[aria-label]')].find((el) => el.getAttribute('aria-label') === dl.getState().items.find((i) => i.id === idDai)?.title);
  hang?.click();
  if (!hang && idDai) dl.getState().select(idDai);
  const core = await tauriCore();
  for (const [rong, cao] of [[1440, 900], [1024, 640]] as const) {
    await core.invoke('tu_kiem_dat_co_cua_so', { rong, cao });
    await cho(() => Math.abs(document.documentElement.clientWidth - rong) < 8, 5_000);
    await ngu(600);
    const h3 = [...document.querySelectorAll<HTMLElement>('h3')].find((h) => (h.textContent ?? '').trim() === 'Formats');
    const sec = h3?.closest('section');
    const meta = sec?.querySelector<HTMLElement>('[data-section-meta]');
    const rS = sec?.getBoundingClientRect();
    const rM = meta?.getBoundingClientRect();
    const loi: string[] = [];
    if (!readyDai) loi.push('mục tên dài không tới ready');
    if (!h3 || h3.getBoundingClientRect().width < 20 || h3.scrollWidth > h3.clientWidth + 1) loi.push(`chữ «Formats» bị cắt (rộng ${Math.round(h3?.getBoundingClientRect().width ?? 0)}, cần ${h3?.scrollWidth})`);
    if (!meta || !(meta.textContent ?? '').includes(tenDai.slice(0, 20))) loi.push('nhóm Formats không mang tên mục đang chọn');
    if (rS && rM && rM.right > rS.right + 1) loi.push(`tên tràn ra ngoài thẻ ${Math.round(rM.right - rS.right)} px`);
    if (meta && meta.scrollWidth <= meta.clientWidth) loi.push('tên dài mà không bị cắt «…» (thước không phân biệt)');
    if (document.documentElement.scrollWidth > document.documentElement.clientWidth + 1) loi.push('cuộn ngang tầng trang');
    bang.push({ phep: `Q7 · tên dài ở ${rong}×${cao}: «Formats» nguyên vẹn, tên cắt «…» trong thẻ`, h3Rong: Math.round(h3?.getBoundingClientRect().width ?? 0), metaCan: meta?.scrollWidth, metaCo: meta?.clientWidth, ...(loi.length ? { loi: loi.join(' · ') } : {}) });
  }
  await core.invoke('tu_kiem_dat_co_cua_so', { rong: 1440, cao: 900 });
}

/* ═════════════════════════════════════════════ NHÁNH mocoi (H30) ═════════════════════════════════════════════ */
/**
 * Con mồ côi sau khi app chết giữa việc (H30 — cơ chế `so_nhom.rs`, chung cho render/tải/model). Ca dựng được KHÔNG cần
 * Fast Cut: một lượt tải yt-dlp (họ «tai-video» của sổ) đang chạy; người lái SIGKILL đúng pid app (không cả nhóm) ⇒ yt-dlp
 * sống tiếp với ppid 1. Lượt 2 cùng hồ sơ: hộp «Still running from last time» phải kê nó, «Stop all» phải dừng nó.
 */
async function nhanhMoCoi(fx: Fx, bang: Hang[]): Promise<void> {
  if (fx.pha === 1) {
    if (!fx.url || !fx.outputDir) throw new Error('fixture mocoi cần url + outputDir');
    useStore.getState().setWorkspace('download');
    const dl = useDownloadStore;
    await cho(() => dl.getState().ytdlp !== null, 15_000, 100);
    dl.getState().setSettings({ outputDir: fx.outputDir, quality: 'best', subtitles: false, thumbnail: false });
    dl.getState().addUrls(`${fx.url}?luot=mocoi`);
    await cho(() => dl.getState().items.length > 0, 3_000);
    const id = dl.getState().items[0]?.id;
    await cho(() => dl.getState().items[0]?.state === 'ready', 60_000, 100);
    if (id) dl.getState().startItem(id);
    const dangTai = await cho(() => (dl.getState().items[0]?.downloadedBytes ?? 0) > 0, 30_000, 50);
    bang.push({ phep: 'lượt 1: đang tải khi app bị giết', dangTai, ...(dangTai ? {} : { loi: 'không vào đang tải' }) });
    if (!dangTai) return; // nộp bảng đỏ bình thường — không xin giết app khi chẳng có con nào để mồ côi
    /* Người lái giết pid app ngay sau khi trả lời — trang không sống tới lúc nộp; người lái tự ghi hàng của lượt này. */
    await lamNgoai(fx, 'giet-app');
    await ngu(60_000);
    return;
  }
  const coHop = await cho(() => (document.body.textContent ?? '').includes('Still running from last time'), 30_000, 100);
  const hop = [...document.querySelectorAll<HTMLElement>('[role="dialog"]')].find((d) => (d.textContent ?? '').includes('Still running from last time'));
  const chuHop = (hop?.textContent ?? '').replace(/\s+/g, ' ').slice(0, 300);
  bang.push({ phep: 'H30 · mở lại cùng hồ sơ ⇒ hộp «Still running from last time» kê việc mồ côi', coHop, chuHop, ...(coHop ? {} : { loi: 'không có hộp tiến trình mồ côi' }) });
  const nutDung = hop ? nutCo('Stop all', hop) : null;
  nutDung?.click();
  const daDung = await cho(() => /Stopped|Done/.test(document.querySelector('[role="dialog"]')?.textContent ?? '') || !(document.body.textContent ?? '').includes('Still running from last time'), 15_000, 100);
  await ngu(800);
  const ngoai = await lamNgoai(fx, 'sau-mocoi');
  bang.push({ phep: 'H30 · «Stop all» ⇒ yt-dlp mồ côi chết thật (người lái pgrep), sổ tien-trinh sạch', nut: !!nutDung, daDung, ngoai,
    ...(!nutDung ? { loi: 'không có nút Stop all' } : ngoai.ok !== true ? { loi: `còn sót: ${JSON.stringify(ngoai)}` } : {}) });
}

/* ═════════════════════════════════════════════ NHÁNH retouch ═════════════════════════════════════════════ */
interface SoKhung { khung: number; trong: number; den: number; lachAnh: number; dsDen: string[]; dsLach: string[]; daCoHinh: boolean }
/**
 * MÁY QUAY KHUNG — mỗi rAF: có ít nhất MỘT `<img>` before/after đã giải mã trong hộp ảnh đang hiện (hộp không `opacity-0`)?
 * Không ⇒ khung TRỐNG (chỉ đếm sau khung có hình đầu tiên). Mỗi `after` mới: chữ ký 16×16 sau `decode()` ⇒ ĐEN? và src ấy có
 * phải của ẢNH KHÁC (từng là after/before của một photoId khác) không ⇒ LẠC ẢNH.
 */
function batMayQuay(): { doc: () => SoKhung; dat: () => void } {
  const s: SoKhung = { khung: 0, trong: 0, den: 0, lachAnh: 0, dsDen: [], dsLach: [], daCoHinh: false };
  const urlCua = new Map<string, string>();
  useStore.subscribe((st) => {
    for (const id of st.photoIds) {
      const p = st.photos[id];
      if (p?.afterUrl) urlCua.set(p.afterUrl, id);
      if (p?.beforeUrl) urlCua.set(p.beforeUrl, id);
    }
  });
  let dung = false;
  const lap = () => {
    if (dung) return;
    const after = document.querySelector<HTMLImageElement>('img[alt="The photo after retouching"]');
    const before = document.querySelector<HTMLImageElement>('img[alt="The photo before retouching"]');
    const hop = (after ?? before)?.parentElement;
    const coHinh = !!hop && !hop.classList.contains('opacity-0')
      && [after, before].some((i) => !!i && i.complete && i.naturalWidth > 0);
    if (coHinh) s.daCoHinh = true;
    if (s.daCoHinh) { s.khung += 1; if (!coHinh) s.trong += 1; }
    requestAnimationFrame(lap);
  };
  requestAnimationFrame(lap);
  const quanSat = new MutationObserver((ds) => {
    for (const d of ds) {
      const el = d.target;
      if (!(el instanceof HTMLImageElement) || el.alt !== 'The photo after retouching' || !el.src) continue;
      const src = el.src;
      const idHien = useStore.getState().photoId;
      const cua = urlCua.get(src);
      if (cua && idHien && cua !== idHien) { s.lachAnh += 1; s.dsLach.push(`${cua.split('/').pop()} khi đang mở ${idHien.split('/').pop()}`); }
      void chuKyAnh(el).then((k) => { if (laDen(k)) { s.den += 1; s.dsDen.push(`${src.slice(-12)} tb ${k ? Math.round(tb(k)) : '?'}`); } });
    }
  });
  quanSat.observe(document.documentElement, { subtree: true, attributes: true, attributeFilter: ['src'], childList: true });
  return { doc: () => ({ ...s, dsDen: s.dsDen.slice(0, 5), dsLach: s.dsLach.slice(0, 5) }), dat: () => { dung = true; quanSat.disconnect(); } };
}

/** Chờ khung CHỐT của ảnh đang mở: pha idle, `afterUrl` không phải khung tạm, không đổi trong `yenMs`. Trả chữ ký của nó. */
async function choChot(hanMs = 90_000, yenMs = 800): Promise<{ ok: boolean; url: string | null; chuKy: number[] | null; ms: number }> {
  const t0 = performance.now();
  let urlTruoc: string | null = null;
  let tDoi = performance.now();
  const ok = await cho(() => {
    const st = useStore.getState();
    const p = st.photoId ? st.photos[st.photoId] : null;
    const url = p?.afterUrl ?? null;
    if (url !== urlTruoc) { urlTruoc = url; tDoi = performance.now(); }
    return !!url && !laKhungTam(url) && st.previewState.phase === 'idle' && performance.now() - tDoi >= yenMs;
  }, hanMs, 50);
  const img = document.querySelector<HTMLImageElement>('img[alt="The photo after retouching"]');
  const chuKy = img && img.src === urlTruoc ? await chuKyAnh(img) : urlTruoc ? await chuKyAnh(urlTruoc) : null;
  return { ok, url: urlTruoc, chuKy, ms: Math.round(performance.now() - t0) };
}
const bamPhim = (key: string, shift = false): void => {
  window.dispatchEvent(new KeyboardEvent('keydown', { key, code: `Key${key.toUpperCase()}`, metaKey: true, shiftKey: shift, bubbles: true, cancelable: true }));
};
const duongThang = (rgb: number[] | undefined): boolean => JSON.stringify(rgb ?? []) === JSON.stringify([0, 0, 1, 1]);

async function nhanhRetouch(fx: Fx, bang: Hang[], moc: Record<string, unknown>): Promise<void> {
  const st = useStore.getState;
  const anh = fx.anh ?? [];
  const [A, B] = anh;
  const may = batMayQuay();
  const ghiMay = (phep: string, truoc: SoKhung) => {
    const sau = may.doc();
    const d = { khung: sau.khung - truoc.khung, trong: sau.trong - truoc.trong, den: sau.den - truoc.den, lachAnh: sau.lachAnh - truoc.lachAnh };
    const loi = [d.trong ? `${d.trong} khung TRỐNG` : '', d.den ? `${d.den} khung ĐEN (${sau.dsDen.join(', ')})` : '', d.lachAnh ? `${d.lachAnh} khung của ẢNH KHÁC (${sau.dsLach.join(', ')})` : ''].filter(Boolean);
    bang.push({ phep: `${phep} — không khung trống/đen/lạc ảnh`, ...d, ...(loi.length ? { loi: loi.join(' · ') } : {}) });
  };

  if (fx.pha === 2) {
    /* ── LƯỢT 2: tiến trình mới, cùng hồ sơ — <App> tự khôi phục phiên đã lưu ở lượt 1 ── */
    const t0 = performance.now();
    const coPhien = await cho(() => !!st().photos[A], 30_000, 100);
    const p = st().photos[A];
    const truoc = may.doc();
    const chot = await choChot();
    const dauTien = Math.round(performance.now() - t0);
    const lechMoc = lech(chot.chuKy, fx.moc?.chuKy ?? null);
    const rgb = p?.params.curve.rgb;
    bang.push({ phep: 'mở lại: phiên khôi phục ảnh A với đường cong + phơi sáng của lượt 1', coPhien, photoId: st().photoId?.split('/').pop(), rgb, exposure: p?.params.color.exposure,
      ...(!coPhien ? { loi: 'không khôi phục ảnh A' } : JSON.stringify(rgb) !== JSON.stringify(fx.moc?.rgb) ? { loi: `đường cong ${JSON.stringify(rgb)} ≠ lượt 1 ${JSON.stringify(fx.moc?.rgb)}` } : p.params.color.exposure !== fx.moc?.exposure ? { loi: 'phơi sáng lệch' } : {}) });
    bang.push({ phep: 'mở lại: khung chốt khớp chữ ký khung đã chốt ở lượt 1 (lệch ≤ 3/255)', ms: dauTien, lechMoc, tbSang: chot.chuKy ? Math.round(tb(chot.chuKy)) : null, ...(!chot.ok ? { loi: 'không chốt được khung' } : lechMoc > 3 ? { loi: `lệch ${lechMoc}` } : {}) });
    await ngu(1_500);
    const yen = st().photos[A]?.afterUrl === chot.url;
    bang.push({ phep: 'mở lại: 1,5 s sau khi chốt không có khung muộn đè lên', yen, ...(yen ? {} : { loi: 'afterUrl đổi sau khi đã chốt' }) });
    ghiMay('mở lại (từ khung đầu tới chốt)', { ...truoc, khung: 0, trong: 0, den: 0, lachAnh: 0 });
    may.dat();
    return;
  }

  /* ── LƯỢT 1 ── */
  /* ĐỐI CHỨNG THƯỚC (chạy trong chính WKWebView này): ảnh đen ⇒ «đen»; dốc xám ⇒ không đen, lệch với chính nó 0, với
     bản đảo > 50. Sai một vế thì mọi hàng «không khung đen/cũ» phía sau là thước hỏng. */
  const veThu = (f: (x: number) => number): string => {
    const c = document.createElement('canvas'); c.width = 64; c.height = 64;
    const g = c.getContext('2d');
    for (let x = 0; x < 64; x += 1) { const v = f(x); if (g) { g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(x, 0, 1, 64); } }
    return c.toDataURL('image/png');
  };
  const kDen = await chuKyAnh(veThu(() => 0));
  const kDoc = await chuKyAnh(veThu((x) => 30 + x * 3));
  const kDao = await chuKyAnh(veThu((x) => 219 - x * 3));
  const thuocOk = laDen(kDen) && !laDen(kDoc) && lech(kDoc, kDoc) === 0 && lech(kDoc, kDao) > 50;
  bang.push({ phep: 'đối chứng thước: đen ⇒ «đen» · dốc xám ⇒ không · lệch(dốc, dốc)=0 · lệch(dốc, đảo)>50', laDen: laDen(kDen), lechDao: lech(kDoc, kDao), ...(thuocOk ? {} : { loi: 'thước chữ ký hỏng' }) });
  const doc = { format: 'retouch-session', version: 1, selectedIds: [], photoId: A,
    photos: [{ path: A, params: { color: { exposure: -0.6 } } }, { path: B, params: {} }] };
  st().restoreSession(parseRetouchSessionDoc(JSON.stringify(doc)));
  st().selectPhoto(A);
  const c0 = await choChot();
  bang.push({ phep: 'mở ảnh A (phơi sáng −0,6) ⇒ khung chốt', ms: c0.ms, tbSang: c0.chuKy ? Math.round(tb(c0.chuKy)) : null, ...(!c0.ok || !c0.chuKy ? { loi: 'không chốt' } : laDen(c0.chuKy) ? { loi: 'khung chốt ĐEN' } : {}) });
  /* ĐỐI CHỨNG máy quay: giấu hộp ảnh (`opacity-0`, đúng lớp Viewer dùng khi chưa có hình học) trong ~5 khung ⇒ máy quay
     PHẢI đếm được khung trống; trả lớp về như cũ. */
  {
    const hop = document.querySelector<HTMLImageElement>('img[alt="The photo after retouching"]')?.parentElement;
    const truoc = may.doc().trong;
    hop?.classList.add('opacity-0');
    for (let i = 0; i < 5; i += 1) await new Promise((r) => requestAnimationFrame(() => r(null)));
    hop?.classList.remove('opacity-0');
    await new Promise((r) => requestAnimationFrame(() => r(null)));
    const dem = may.doc().trong - truoc;
    bang.push({ phep: 'đối chứng máy quay: giấu hộp ảnh 5 khung ⇒ đếm được khung trống', dem, ...(hop && dem >= 3 ? {} : { loi: `máy quay mù (đếm ${dem}, hộp ${!!hop})` }) });
  }

  /* T7 — khớp tông theo ảnh mẫu B: MỘT bước lịch sử, đường cong RGB đổi */
  let may0 = may.doc();
  useKhopTong.getState().setMau(B);
  const nutKhop = document.querySelector<HTMLButtonElement>('[data-khop-tong-nut]');
  const lsTruoc = st().historyIndex;
  if (nutKhop && !nutKhop.disabled) nutKhop.click(); else await chayKhopTong();
  await cho(() => !useKhopTong.getState().ban && st().historyIndex !== lsTruoc, 60_000, 100);
  const c1 = await choChot();
  const rgbKhop = st().photos[A]?.params.curve.rgb;
  const note = useKhopTong.getState().note;
  bang.push({ phep: 'T7 · «Match» với ảnh mẫu cùng buổi ⇒ đúng một bước lịch sử, đường cong RGB không còn thẳng', quaNut: !!nutKhop && !nutKhop.disabled, buocLichSu: st().historyIndex - lsTruoc, rgb: rgbKhop, note: note?.ma ?? null, lechSoVoiTruoc: lech(c0.chuKy, c1.chuKy),
    ...(st().historyIndex - lsTruoc !== 1 ? { loi: `${st().historyIndex - lsTruoc} bước lịch sử (note ${note?.ma})` } : duongThang(rgbKhop) ? { loi: 'đường cong vẫn thẳng' } : !c1.ok ? { loi: 'không chốt' } : {}) });
  ghiMay('khớp tông', may0);

  /* ⌘Z — lùi đúng một bước, khung về đúng khung trước khớp */
  may0 = may.doc();
  bamPhim('z');
  await cho(() => duongThang(st().photos[A]?.params.curve.rgb), 5_000);
  const c2 = await choChot();
  bang.push({ phep: '⌘Z ⇒ đường cong thẳng lại, khung chốt ≡ khung trước khớp (lệch ≤ 3)', lech: lech(c2.chuKy, c0.chuKy), ms: c2.ms, ...(!duongThang(st().photos[A]?.params.curve.rgb) ? { loi: 'đường cong không về thẳng' } : lech(c2.chuKy, c0.chuKy) > 3 ? { loi: `khung CŨ/lệch: ${lech(c2.chuKy, c0.chuKy)}` } : {}) });
  ghiMay('⌘Z', may0);

  /* ⇧⌘Z — làm lại */
  may0 = may.doc();
  bamPhim('z', true);
  await cho(() => !duongThang(st().photos[A]?.params.curve.rgb), 5_000);
  const c3 = await choChot();
  bang.push({ phep: '⇧⌘Z ⇒ đường cong khớp quay lại, khung chốt ≡ khung sau khớp (lệch ≤ 3)', lech: lech(c3.chuKy, c1.chuKy), ...(JSON.stringify(st().photos[A]?.params.curve.rgb) !== JSON.stringify(rgbKhop) ? { loi: 'đường cong không về bản khớp' } : lech(c3.chuKy, c1.chuKy) > 3 ? { loi: `lệch ${lech(c3.chuKy, c1.chuKy)}` } : {}) });
  ghiMay('⇧⌘Z', may0);

  /* Đổi sang B rồi về A — khung của A quay lại đúng, không khung của B chen vào lúc về */
  may0 = may.doc();
  st().selectPhoto(B);
  await choChot();
  st().selectPhoto(A);
  const c4 = await choChot();
  bang.push({ phep: 'A → B → A ⇒ khung chốt của A ≡ khung sau khớp', lech: lech(c4.chuKy, c1.chuKy), ...(lech(c4.chuKy, c1.chuKy) > 3 ? { loi: `lệch ${lech(c4.chuKy, c1.chuKy)}` } : {}) });
  ghiMay('A → B → A', may0);

  /* Hộp Xuất ảnh ở 1 024×700 (lô vi · K1/K8): vừa cửa sổ, không nút nào bị cắt ngoài vùng cuộn */
  st().setOutputDir(fx.xuat ?? null);
  const core = await tauriCore();
  await core.invoke('tu_kiem_dat_co_cua_so', { rong: 1024, cao: 700 });
  await cho(() => document.documentElement.clientWidth <= 1030, 5_000);
  st().setExportOpen(true);
  await cho(() => document.querySelector('[role="dialog"][aria-modal="true"]') !== null, 5_000);
  await ngu(700);
  const hopXuat = document.querySelector<HTMLElement>('[role="dialog"][aria-modal="true"]');
  const tieuDeXuat = hopXuat?.getAttribute('aria-labelledby') ? document.getElementById(hopXuat.getAttribute('aria-labelledby') ?? '')?.textContent?.trim() ?? '' : '';
  bang.push({ phep: 'hộp Xuất ảnh ở 1 024×700: vừa cửa sổ, tiêu đề thấy, không nút bị cắt ngoài vùng cuộn', tieuDe: tieuDeXuat, ...kiemHop(hopXuat, tieuDeXuat) });
  st().setExportOpen(false);
  await cho(() => document.querySelector('[role="dialog"][aria-modal="true"]') === null, 5_000);
  await core.invoke('tu_kiem_dat_co_cua_so', { rong: 1440, cao: 900 });
  await ngu(500);

  /* ⌘E — xuất A thật; file ra so với khung chốt (chữ ký 16×16, ảnh xuất đọc qua `/thumb` của engine) */
  await st().startExport([A]);
  const xong = await cho(() => { const j = st().job; return !!j && ['done', 'failed', 'cancelled'].includes(j.state); }, 180_000, 200);
  const job = st().job;
  let duong: string | null = null;
  try { duong = job ? (await getJob(job.id, true)).outputs?.[0]?.output ?? null : null; } catch { /* rơi xuống */ }
  /* Đọc file xuất qua `/thumb` của engine (blob cùng gốc ⇒ canvas không bị «bẩn»; `asset:` là gốc khác). */
  let kXuat: number[] | null = null;
  if (duong) {
    try {
      const u = URL.createObjectURL(await thumb(duong, 256));
      kXuat = await chuKyAnh(u);
      URL.revokeObjectURL(u);
    } catch { /* kXuat null ⇒ hàng đỏ nói rõ */ }
  }
  bang.push({ phep: '⌘E xuất A ⇒ file thật, không đen, khớp khung chốt (lệch ≤ 6/255 — preview là bản thu nhỏ)', trangThai: job?.state, duong, lech: lech(kXuat, c1.chuKy), tbSang: kXuat ? Math.round(tb(kXuat)) : null,
    ...(!xong || job?.state !== 'done' ? { loi: `lô «${job?.state}» ${job?.error ?? ''}` } : !kXuat ? { loi: 'không đọc được file xuất' } : laDen(kXuat) ? { loi: 'file xuất ĐEN' } : lech(kXuat, c1.chuKy) > 6 ? { loi: `file xuất lệch khung chốt ${lech(kXuat, c1.chuKy)}` } : {}) });

  /* Phiên đã lưu xuống đĩa với đường cong khớp — điều kiện của lượt 2 */
  let phienOk = false;
  for (let i = 0; i < 40 && !phienOk; i += 1) {
    const t = await loadSessionFile(RETOUCH_SESSION_FILE);
    phienOk = !!t && JSON.stringify(parseRetouchSessionDoc(t).photos.find((p) => p.path === A)?.params.curve.rgb) === JSON.stringify(rgbKhop);
    if (!phienOk) await ngu(250);
  }
  bang.push({ phep: 'phiên Retouch tự lưu xuống đĩa mang đường cong khớp', phienOk, ...(phienOk ? {} : { loi: 'retouch-session.json không có đường cong khớp sau 10 s' }) });
  Object.assign(moc, { chuKy: c1.chuKy, rgb: rgbKhop, exposure: st().photos[A]?.params.color.exposure });
  may.dat();
}

/* ═════════════════════════════════════════════ LỐI VÀO ═════════════════════════════════════════════ */
export async function chayDoNghiemThu(): Promise<void> {
  const core = await tauriCore();
  const t0 = performance.now();
  const bang: Hang[] = [];
  const moc: Record<string, unknown> = {};
  let loi: string | null = null;
  const moiTruong: Record<string, unknown> = { url: location.href };
  try {
    const cauHinh = await core.invoke<{ fixtures: unknown }>('tu_kiem_cau_hinh');
    const fx = (Array.isArray(cauHinh.fixtures) ? cauHinh.fixtures[0] : null) as Fx | null;
    if (!fx?.nhanh) throw new Error('SKY_SELFTEST_FIXTURE thiếu `nhanh`');
    URL_NHIP = fx.nhipTim;
    nhip(`trang chạy · nhánh ${fx.nhanh}`);
    if (fx.engineUrl) setBaseUrl(fx.engineUrl);
    const host = document.getElementById('root') ?? document.body.appendChild(document.createElement('div'));
    moiTruong.cuaSo = await danhThucCuaSo();
    initUiScale();
    (await import('../lib/i18n')).setLang('en');
    /* Máy quay của nhánh retouch lượt 2 phải bắt từ TRƯỚC khi <App> khôi phục phiên — dựng nó trước mount là việc
       của `nhanhRetouch`, nên mount ở đây chỉ khi không phải lượt 2. */
    const mount = () => {
      /* `mocoi` lượt 2: hộp «Still running from last time» sống NGOÀI <App> như ở main.tsx — ngã rẽ tự kiểm không dựng nó. */
      const cay = fx.nhanh === 'mocoi'
        ? React.createElement(React.Fragment, null, React.createElement(App), React.createElement(TienTrinhMoCoiDialog))
        : React.createElement(App);
      createRoot(host).render(React.createElement(React.StrictMode, null, cay));
      return cho(() => host.querySelectorAll('*').length >= 50, 20_000);
    };
    if (fx.nhanh === 'retouch' && fx.pha === 2) {
      const chay = nhanhRetouch(fx, bang, moc);
      moiTruong.mount = await mount();
      await core.invoke('tu_kiem_dat_co_cua_so', { rong: 1440, cao: 900 }).catch(() => {});
      await chay;
    } else {
      moiTruong.mount = await mount();
      await core.invoke('tu_kiem_dat_co_cua_so', { rong: 1440, cao: 900 }).catch(() => {});
      await ngu(800);
      nhip('mount xong');
      if (fx.nhanh === 'workspaces') {
        await checkWorkspaceNavigation(bang);
        if (fx.engineUrl && !await cho(() => useStore.getState().health !== null, 20_000, 100)) {
          throw new Error('Retouch did not connect to the supplied engine');
        }
      } else if (fx.nhanh === 'vochung') await nhanhVoChung(bang);
      else if (fx.nhanh === 'album') await nhanhAlbum(fx, bang);
      else if (fx.nhanh === 'dlhuy') await nhanhDlHuy(fx, bang);
      else if (fx.nhanh === 'retouch') await nhanhRetouch(fx, bang, moc);
      else if (fx.nhanh === 'mocoi') await nhanhMoCoi(fx, bang);
    }
    moiTruong.engineOk = useStore.getState().health !== null;
  } catch (e) {
    loi = e instanceof Error ? `${e.message}\n${e.stack ?? ''}` : String(e);
  }
  nhip('nộp');
  const kq = { ok: loi === null, loi, bang, moc, moiTruong, giay: Math.round((performance.now() - t0) / 100) / 10 };
  try {
    await core.invoke('tu_kiem_ket_qua', { json: JSON.stringify(kq) });
  } catch (e) {
    console.error('[NGHIEMTHU] không nộp được kết quả', e);
  }
}
