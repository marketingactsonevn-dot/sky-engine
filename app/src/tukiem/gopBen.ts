/**
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * B-T1 · GỘP / NHẬP / MỞ LẠI APP — DỮ LIỆU THIẾT KẾ CÓ SỐNG QUA MỘT LẦN TẮT-MỞ THẬT KHÔNG (25/09/2026)
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 *
 * Lõi CHUNG của hai bàn đo, khác nhau đúng ở `MoiTruongGopBen`:
 *   · bản cài `?kichban=gopben` (`doGopBen.tsx`, người lái `scripts/tukiem/chay-do-gopben.mjs`): engine Python
 *     ĐÓNG GÓI THẬT (`/import`, `/matte`, `/preview`, `/jobs`), giao thức `asset:` thật, hồ sơ tự kiểm BỀN
 *     (`SKY_SELFTEST_HO_SO`) — lượt 1 và lượt 2 là HAI TIẾN TRÌNH app, khôi phục phiên đi đúng đường `<App>` mount;
 *   · bàn Chrome P11 (`gopBenGia.ts`, gate `check:design:layerpro:that`): engine giả của P10 — CHỨNG MINH logic
 *     trang (xanh trên mã hiện tại, đỏ trên mã hỏng) trước khi bản cài chạy nó. Không phải bằng chứng bản cài.
 *
 * LƯỢT 1 (`gopBenPha1`) — mọi thao tác qua CHÍNH hành động sản phẩm:
 *   G  · canvas hai lớp → hạ độ mờ lớp dưới 50 % (`updateLayer` như thanh trượt + chốt bước) → engine VẮNG ⇒ gộp
 *        không được, doc + lịch sử nguyên → GỘP (`gopXuongLop`, nút/menu) → HOÀN TÁC một bước về đúng hai lớp gốc
 *        → GỘP lại. Mỗi lượt gộp đúng MỘT bước; lõi ảnh 0 px lệch so với trước gộp; lớp gộp có file trên đĩa.
 *   TC · gộp bị TỪ CHỐI (hoà trộn có nền · lớp ẩn): ném đúng câu lý do, doc nguyên THAM CHIẾU, lịch sử nguyên,
 *        không một lượt `/import`.
 *   TN · ảnh chủ thể thật qua `/import` → «Tách nền (engine)» (`cutoutViaEngine`: `/matte` BiRefNet + hai `/preview`)
 *        → lớp ảnh đổi `src` như nút làm. File tách nền phải có trên đĩa, có alpha thật (nền trong, chủ thể đục).
 *   PSD· file `.psd` trên đĩa → `docDuongDan` (asset:) → `chuyenPsd` → `giuAnhCuaDoc` → `openProject` — đúng thân
 *        nút «Nhập PSD…» trừ hộp thoại hệ thống. Mỗi lớp ảnh có file.
 *   DA · lưu `.retouchdesign` của canvas đã gộp (bắt cú tải xuống — xem giới hạn) → mở lại ngay (R03).
 *        Lưu với một lớp trỏ file KHÔNG CÒN ⇒ không ra file, lời lỗi nêu tên lớp. Mở một file có ảnh nhúng HỎNG ⇒
 *        không mở gì, không ghi gì vào `imported/`, lời lỗi nêu tên lớp.
 *   H  · canvas có một ảnh mà người lái sẽ LÀM HỎNG file của nó giữa hai lượt.
 *   Cuối lượt: `design-session.json` TRÊN ĐĨA phải đã có đủ tài liệu với `srcPath` — trước khi tiến trình chết.
 *
 * LƯỢT 2 (`gopBenPha2`) — tiến trình mới, cùng hồ sơ: chờ `<App>` tự khôi phục; mọi lớp ảnh trỏ đúng file cũ,
 * 0 lớp mất nguồn, không toast «mất nguồn»; dựng lại mỗi tài liệu ⇒ 0 px lõi lệch so với ảnh dựng TRƯỚC khi thoát;
 * XUẤT thật (canvas gộp so pixel với ảnh trước khi thoát + đối chứng dương) · ba tài liệu còn lại xuất được ·
 * tài liệu có file hỏng ⇒ lượt xuất báo HỎNG nêu tên lớp, 0 file ra · lưu dự án của nó ⇒ không ra file · mở file
 * dự án đã lưu từ đĩa (Rust `read_text_file`) ⇒ lớp có file, đúng hình · mở file dự án hỏng từ đĩa ⇒ không mở gì.
 *
 * THƯỚC PIXEL: `lech` của P9/P10 — RGBA đã nhân alpha, LÕI bỏ viền 3 px quanh mọi cạnh, ngưỡng 3/255.
 * Hàng mang khoá `loi` = ĐỎ; `khongDo` = KHÔNG ĐO ĐƯỢC (thiếu model…) — người lái in ⊘, không bao giờ ✓.
 *
 * GIỚI HẠN ĐÃ BIẾT (ghi vào bảng, không giấu): hộp thoại hệ thống (Nhập PSD, Mở) không lái được — trang đi thẳng
 * vào thân hành động sau hộp thoại; cú tải `<a download>` của «Lưu dự án» bị bắt ở `HTMLAnchorElement.click` nên
 * lượt giao file cho WKWebView/Downloads KHÔNG được đo (đo nó là ghi vào ~/Downloads thật của Boss).
 */
import { gopXuongLop } from '../components/design/lopRieng';
import { napFabric, type FabricMod } from '../components/design/napFabric';
import { BO_VE_PSD } from '../components/design/psdVe';
import { xuatLopDesign } from '../components/design/xuat';
import { importPhoto } from '../lib/api';
import { giuAnhCuaDoc, originFor } from '../lib/assetLibrary';
import { makeImage, makeShape, type DesignDoc, type DesignLayer } from '../lib/design';
import { lyDoKhongGop } from '../lib/designCay';
import { designBang } from '../lib/designLichSu';
import { countLostSources, parseDesignSessionDoc, srcToPath } from '../lib/designSession';
import { getLang, translate } from '../lib/i18n';
import { parseProjectFile, saveProjectFile } from '../lib/projectFile';
import { chuyenPsd } from '../lib/psd/nhapPsd';
import type { CanvasSpec } from '../lib/types';
import { chotNgay } from '../store/designGhiLichSu';
import { useDesignStore } from '../store/useDesignStore';
import { useStore } from '../store/useStore';
import { PSD_GOPBEN } from './gopBenPsd';
import { batTaiXuong, lech } from './layerProGop';
import type { Hang } from './layerProVanTay';

/* ── HỢP ĐỒNG VỚI MÔI TRƯỜNG ─────────────────────────────────────────────────────────────────── */

export interface KetQuaXuat {
  trangThai: string;
  loi: string | null;
  outputs: Array<{ output: string; width: number; height: number }>;
}

export interface MoiTruongGopBen {
  /** Nhãn ghi vào bảng: 'ban-cai' | 'ban-can-chrome'. */
  ten: string;
  /** Lượt 1 phải mở trên hồ sơ TRẮNG — đúng cho bản cài; bàn Chrome chạy sau P9/P10 nên không. */
  hoSoMoi: boolean;
  /** Một đường dẫn TUYỆT ĐỐI trong phạm vi `asset:` mà KHÔNG có file — phép thử «file đã mất» (người lái cấp). */
  duongKhongCo: string;
  convertFileSrc(path: string): string;
  /** Nội dung `design-session.json` trên ĐĨA (null = chưa có). */
  docPhien(): Promise<string | null>;
  /** Byte một file trên đĩa — bản cài: `nhapPsd.docDuongDan` (asset:). */
  docTep(path: string): Promise<Uint8Array>;
  /** File `.retouchdesign` ở đường dẫn → `File` — bản cài: `pick.droppedPaths` (lệnh Rust `read_text_file`). */
  moTepDuAn(path: string): Promise<File | null>;
  /** Cho engine «vắng» (true) rồi trả lại (false) — bản cài: `setBaseUrl` sang một cổng chết. */
  engineVang(vang: boolean): void;
  /** Xuất qua đường sản phẩm (`useStore.startExport`) ra thư mục tạm, chờ tới trạng thái cuối. */
  xuat(ids: string[]): Promise<KetQuaXuat>;
  /** «Tách nền (engine)» — bản cài: `DesignPanel.cutoutViaEngine`. */
  tachNen(src: string): Promise<string>;
  /**
   * Engine có tách được chủ thể ảnh này không — `null` = sẵn sàng, chuỗi = lý do KHÔNG (thiếu model, không thấy chủ
   * thể). Bản cài: `prepareMatte` (`ready:false` + `reason`). CHỈ ca này là ⊘; hỏng SAU khi matte đã sẵn (hai
   * `/preview`, dựng alpha, `giuAnhSinh` → `/import`) là ✗ — đó đúng là đường bền B-T1 phải canh. Vắng (bàn Chrome) =
   * không hỏi, mọi hỏng của `tachNen` là ✗.
   */
  sanSangTachNen?(path: string): Promise<string | null>;
  /** Số lượt `POST /import` đã đi (chỉ QUAN SÁT, không chặn). */
  soImport(): number;
  /** Nhịp tim tới người lái (một dòng mỗi chặng) — lượt treo phải nói được treo Ở ĐÂU. */
  nhip?(dong: string): void;
}

export interface MocGopBen {
  ids: { gop: string; tuChoi: string; tachNen: string; psd: string; duAn: string; hong: string };
  /** Khổ dựng của từng tài liệu (khổ canvas). */
  kho: Record<string, { w: number; h: number }>;
  /** Ảnh dựng TRƯỚC khi thoát (PNG dataURL) của từng tài liệu có ảnh. */
  anh: Record<string, string>;
  duongDan: { gop: string | null; tachNen: string | null; psd: string[]; duAn: string | null; hong: string | null };
  /** Nội dung `.retouchdesign` đã lưu từ canvas gộp + bản làm hỏng ảnh nhúng của nó. */
  duAnText: string | null;
  duAnHongText: string | null;
  /** «Tách nền» có chạy được không (thiếu model ⇒ ⊘, lượt 2 bỏ hàng pixel của nó). */
  tachNenDo: boolean;
}

/* ── ĐỒ NGHỀ ─────────────────────────────────────────────────────────────────────────────────── */

const ngu = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const loiCua = (e: unknown): string => (e instanceof Error ? e.message : String(e));
const main = useStore.getState;
const st = useDesignStore.getState;

/** Tên lớp «ẢNH SẼ HỎNG» — người lái ghi đè file của nó giữa hai lượt; lượt 2 tìm tên này trong lời lỗi. */
export const TEN_LOP_HONG = 'Anh se hong';
/** Tên lớp ảnh nhúng bị làm hỏng trong file dự án hỏng. */
export const TEN_LOP_NHUNG_HONG = 'Anh nhung hong';

async function giaiRgba(blob: Blob, w: number, h: number): Promise<Uint8ClampedArray> {
  const bm = await createImageBitmap(blob);
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const c = cv.getContext('2d', { willReadFrequently: true });
  if (!c) throw new Error('canvas 2D');
  c.drawImage(bm, 0, 0, w, h);
  bm.close();
  const d = c.getImageData(0, 0, w, h).data;
  cv.width = 1;
  cv.height = 1;
  return d;
}

/** Dựng doc ở khổ `w×h` qua ĐƯỜNG XUẤT của tab (`xuatLopDesign`) — cùng thước với P9/P10. */
async function ve(F: FabricMod, doc: DesignDoc, w: number, h: number): Promise<{ rgba: Uint8ClampedArray; blob: Blob }> {
  st().setFrame(w, h);
  const { blob } = await xuatLopDesign(F, doc, w, h, 4096);
  return { rgba: await giaiRgba(blob, w, h), blob };
}

function blobSangDataUrl(blob: Blob): Promise<string> {
  return new Promise((ok, loi) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result));
    r.onerror = () => loi(r.error ?? new Error('FileReader'));
    r.readAsDataURL(blob);
  });
}

/** Đọc một file trên đĩa QUA GIAO THỨC `asset:` rồi giải mã — «file có thật và là ảnh». */
async function docAnhDia(moi: MoiTruongGopBen, path: string): Promise<{ w: number; h: number; blob: Blob }> {
  const r = await fetch(moi.convertFileSrc(path));
  if (!r.ok) throw new Error(`HTTP ${r.status} ${path}`);
  const blob = await r.blob();
  const bm = await createImageBitmap(blob);
  const kq = { w: bm.width, h: bm.height, blob };
  bm.close();
  return kq;
}

/** RGBA phủ lên nền TRẮNG (nền canvas trắng của file xuất). */
function phuTrang(a: Uint8ClampedArray): Uint8ClampedArray {
  const o = new Uint8ClampedArray(a.length);
  for (let i = 0; i < a.length; i += 4) {
    const k = a[i + 3] / 255;
    o[i] = Math.round(a[i] * k + 255 * (1 - k));
    o[i + 1] = Math.round(a[i + 1] * k + 255 * (1 - k));
    o[i + 2] = Math.round(a[i + 2] * k + 255 * (1 - k));
    o[i + 3] = 255;
  }
  return o;
}

/**
 * MỘT CHẶNG NÉM KHÔNG ĐƯỢC NUỐT CẢ BẢNG: chặng ném ⇒ một hàng ĐỎ mang tên chặng + ngăn xếp, các chặng sau vẫn chạy
 * (lượt bản cài mà chết giữa chừng thì mất luôn MỐC của lượt 2 — một dòng «ném» không nói được chặng nào xanh).
 */
async function doan(bang: Hang[], ten: string, viec: () => Promise<void>): Promise<void> {
  try {
    await viec();
  } catch (e) {
    bang.push({ phep: `${ten} · NÉM giữa chặng`, loi: String(e instanceof Error ? (e.stack ?? e.message) : e).slice(0, 400) });
  }
}

/** Bước Thiết kế mới kể từ chỉ số `i0` (mục «Open photo» nền ngăn xếp tự chèn không tính). */
function soBuoc(i0: number): number {
  return main().history.slice(i0 + 1, main().historyIndex + 1).filter((e) => !!(e as { design?: unknown }).design).length;
}

/** Mở một canvas qua cửa `openProject` (cửa của file dự án / PSD) — trả id MỚI. */
async function moCanvas(spec: CanvasSpec, doc: DesignDoc): Promise<string> {
  const truoc = new Set(main().photoIds);
  await ngu(4); // id canvas mang dấu mili-giây — hai canvas trong cùng 1 ms trùng id
  main().openProject(spec, doc);
  const id = main().photoId;
  if (!id || truoc.has(id)) throw new Error('openProject không mở canvas mới');
  return id;
}

const hcn = (id: string, fill: string, size: number, extra: Partial<DesignLayer> = {}): DesignLayer =>
  ({ ...makeShape('rectangle'), id, name: id, fill, size, ...extra }) as DesignLayer;

/** Ảnh «chủ thể» cho Tách nền: nền xám dốc nhẹ, một khối elip đỏ sẫm có vùng sáng — nổi bật cho BiRefNet. */
async function taoAnhChuThe(): Promise<Blob> {
  const cv = document.createElement('canvas');
  cv.width = 512;
  cv.height = 384;
  const c = cv.getContext('2d');
  if (!c) throw new Error('canvas 2D');
  const g = c.createLinearGradient(0, 0, 0, 384);
  g.addColorStop(0, '#ececec');
  g.addColorStop(1, '#cfcfcf');
  c.fillStyle = g;
  c.fillRect(0, 0, 512, 384);
  c.fillStyle = 'rgba(0,0,0,0.18)';
  c.beginPath();
  c.ellipse(262, 350, 120, 18, 0, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = '#8a1c1c';
  c.beginPath();
  c.ellipse(256, 196, 118, 146, 0, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = '#c0443a';
  c.beginPath();
  c.ellipse(222, 150, 40, 56, -0.4, 0, Math.PI * 2);
  c.fill();
  const b = await new Promise<Blob | null>((ok) => cv.toBlob(ok, 'image/png'));
  cv.width = 1;
  cv.height = 1;
  if (!b) throw new Error('toBlob');
  return b;
}

/** Ảnh ô cờ xanh — nội dung RIÊNG (băm khác mọi ảnh khác) cho lớp «sẽ hỏng». */
async function taoAnhO(): Promise<Blob> {
  const cv = document.createElement('canvas');
  cv.width = 96;
  cv.height = 96;
  const c = cv.getContext('2d');
  if (!c) throw new Error('canvas 2D');
  for (let y = 0; y < 96; y += 12) {
    for (let x = 0; x < 96; x += 12) {
      c.fillStyle = (x + y) % 24 === 0 ? '#1f8a3a' : '#e8f5e9';
      c.fillRect(x, y, 12, 12);
    }
  }
  const b = await new Promise<Blob | null>((ok) => cv.toBlob(ok, 'image/png'));
  cv.width = 1;
  cv.height = 1;
  if (!b) throw new Error('toBlob');
  return b;
}

/**
 * Làm HỎNG ảnh nhúng đầu tiên của một file dự án: byte base64 HỢP LỆ nhưng không phải ảnh (đúng ca «file sửa
 * tay/truyền hỏng»), đổi tên lớp để lời lỗi phải nêu đúng nó. Thuần — người lái cũng ghi bản này ra đĩa.
 */
export function lamHongDuAn(txt: string): string {
  const j = JSON.parse(txt) as { design: { layers: Array<{ kind: string; src?: string; name?: string }> } };
  const l = j.design.layers.find((x) => x.kind === 'image' || x.kind === 'logo');
  if (!l) throw new Error('file dự án không có lớp ảnh để làm hỏng');
  l.src = `data:image/png;base64,${btoa('day khong phai anh PNG - B-T1')}`;
  l.name = TEN_LOP_NHUNG_HONG;
  return JSON.stringify(j);
}

/** Mở một file dự án theo ĐÚNG trình tự cửa mở của `useShootImport.ts`: parse → `giuAnhCuaDoc` → `openProject`. */
async function moDuAn(f: File): Promise<string> {
  const { spec, doc } = await parseProjectFile(f);
  await giuAnhCuaDoc(doc, 'project');
  return moCanvas(spec, doc);
}

const duongCuaLop = (l: DesignLayer | undefined): string | null =>
  l && (l.kind === 'image' || l.kind === 'logo') ? (originFor(l.src)?.path ?? srcToPath(l.src)) : null;

const lopAnh = (doc: DesignDoc | undefined): DesignLayer[] =>
  (doc?.layers ?? []).filter((l) => l.kind === 'image' || l.kind === 'logo');

/* ── LƯỢT 1 ─────────────────────────────────────────────────────────────────────────────────── */

export async function gopBenPha1(moi: MoiTruongGopBen, dauVao: { psd: string }): Promise<{ bang: Hang[]; moc: MocGopBen }> {
  const F = await napFabric();
  if (!F) throw new Error('napFabric() trả null — không có canvas 2D thật');
  const bang: Hang[] = [];
  const moc: MocGopBen = {
    ids: { gop: '', tuChoi: '', tachNen: '', psd: '', duAn: '', hong: '' },
    kho: {},
    anh: {},
    duongDan: { gop: null, tachNen: null, psd: [], duAn: null, hong: null },
    duAnText: null,
    duAnHongText: null,
    tachNenDo: false,
  };

  if (moi.hoSoMoi) {
    const n = main().photoIds.length;
    bang.push({
      phep: 'L1 · hồ sơ tự kiểm TRẮNG lúc mở lần một (không tài liệu nào sót từ lượt trước)',
      soTaiLieu: n,
      ...(n ? { loi: `hồ sơ không trắng: ${n} tài liệu — người lái phải dùng hồ sơ mới mỗi lượt` } : {}),
    });
  }

  /* G · GỘP ─────────────────────────────────────────────────────────────────────────────────── */
  moi.nhip?.('G gộp');
  const W = 256;
  const specGop: CanvasSpec = { w: W, h: W, background: { type: 'white' } };
  const gop = await moCanvas(specGop, { layers: [hcn('duoi', '#0000ff', 0.6), hcn('tren', '#ff0000', 0.4, { dx: 0.25 })] });
  moc.ids.gop = gop;
  moc.kho[gop] = { w: W, h: W };
  st().setFrame(W, W);
  const iMo = main().historyIndex;
  st().updateLayer(gop, 'duoi', { opacity: 0.5 });
  chotNgay();
  const buocMo = soBuoc(iMo);
  const d0 = st().docs[gop];
  const truoc = (await ve(F, d0, W, W)).rgba;

  /* Engine VẮNG giữa cú gộp: ảnh gộp không ghi được ⇒ KHÔNG gộp, doc + lịch sử nguyên. */
  await doan(bang, 'G1', async () => {
    const i0 = main().historyIndex;
    const n0 = main().history.length;
    let nem = '';
    moi.engineVang(true);
    try {
      await gopXuongLop(gop, 'tren');
    } catch (e) {
      nem = loiCua(e);
    } finally {
      moi.engineVang(false);
    }
    const nguyen = st().docs[gop] === d0 && main().historyIndex === i0 && main().history.length === n0;
    bang.push({
      phep: 'G1 · engine vắng lúc gộp ⇒ ném, doc nguyên THAM CHIẾU, lịch sử nguyên (không bước rỗng)',
      nem: nem.slice(0, 100),
      ...(nem && nguyen ? {} : { loi: `ném «${nem}» · doc/lịch sử ${nguyen ? 'nguyên' : 'ĐÃ ĐỔI'}` }),
    });
  });

  /* Gộp → hoàn tác → gộp. */
  await doan(bang, 'G2', async () => {
    const i1 = main().historyIndex;
    const kq1 = await gopXuongLop(gop, 'tren');
    const buoc1 = soBuoc(i1);
    const g1 = st().docs[gop];
    const x1 = lech(truoc, (await ve(F, g1, W, W)).rgba, W, W);
    main().undo();
    const lui = designBang(st().docs[gop], d0);
    const i2 = main().historyIndex;
    const kq2 = await gopXuongLop(gop, 'tren');
    const buoc2 = soBuoc(i2);
    const g2 = st().docs[gop];
    const lop = g2.layers[0];
    const path = duongCuaLop(lop);
    const r2 = await ve(F, g2, W, W);
    const x2 = lech(truoc, r2.rgba, W, W);
    let dia = '';
    try {
      if (path) {
        const a = await docAnhDia(moi, path);
        dia = `${a.w}×${a.h}`;
      }
    } catch (e) {
      dia = `HỎNG ${loiCua(e)}`;
    }
    const motLop = g2.layers.length === 1 && lop?.kind === 'image' && lop.opacity === 1 && lop.blend === 'normal';
    const dung = buocMo === 1 && kq1.raster && kq2.raster && buoc1 === 1 && lui && buoc2 === 1 && motLop && x1.loiPx === 0 && x2.loiPx === 0 && !!path && !!dia && !dia.startsWith('HỎNG');
    bang.push({
      phep: 'G2 · độ mờ 50 % (1 bước) → gộp (1 bước) → hoàn tác về đúng 2 lớp gốc → gộp (1 bước): lớp gộp đục/Thường, lõi 0 px lệch, file trên đĩa giải mã được',
      buocDoMo: buocMo,
      buocGop: [buoc1, buoc2],
      raster: [kq1.raster, kq2.raster],
      luiVeGoc: lui,
      loiPx: [x1.loiPx, x2.loiPx],
      file: path ? path.split('/').pop() : null,
      dia,
      ...(dung ? {} : { loi: 'bước/lùi/hình/đường dẫn sai — xem các cột' }),
    });
    moc.duongDan.gop = path;
    moc.anh[gop] = await blobSangDataUrl(r2.blob);
  });

  /* TC · TỪ CHỐI BẢO THỦ ─────────────────────────────────────────────────────────────────────── */
  moi.nhip?.('TC từ chối');
  await doan(bang, 'TC', async () => {
    const tc = await moCanvas(
      { w: 128, h: 128, background: { type: 'white' } },
      {
        layers: [
          hcn('nen', '#808080', 1),
          hcn('duoi', '#0000ff', 0.6),
          hcn('tren', '#ff0000', 0.4, { dx: 0.25, blend: 'multiply' }),
          hcn('a', '#00ff00', 0.3, { dy: 0.2 }),
          hcn('b', '#ffff00', 0.3, { dy: 0.25, visible: false }),
        ],
      },
    );
    moc.ids.tuChoi = tc;
    const hong: string[] = [];
    for (const [ten, id] of [
      ['trên multiply trên nền xám', 'tren'],
      ['lớp trên ẩn', 'b'],
    ] as const) {
      const d = st().docs[tc];
      const i0 = main().historyIndex;
      const n0 = main().history.length;
      const imp0 = moi.soImport();
      const lyDo = lyDoKhongGop(d, id);
      let nem = '';
      try {
        await gopXuongLop(tc, id);
      } catch (e) {
        nem = loiCua(e);
      }
      const dung = !!lyDo && nem === translate(getLang(), lyDo) && st().docs[tc] === d && main().historyIndex === i0 && main().history.length === n0 && moi.soImport() === imp0;
      if (!dung) hong.push(`${ten}: lyDo=${lyDo ?? 'null'} · ném=${nem || '(không ném)'} · doc ${st().docs[tc] === d ? 'nguyên' : 'ĐỔI'} · import +${moi.soImport() - imp0}`);
    }
    bang.push({
      phep: 'TC · gộp bị từ chối (hoà trộn có nền · lớp ẩn) qua hành động sản phẩm: đúng câu lý do, doc nguyên tham chiếu, lịch sử nguyên, 0 lượt /import',
      soCa: 2,
      ...(hong.length ? { loi: hong.join(' | ') } : {}),
    });
  });

  /* TN · TÁCH NỀN ───────────────────────────────────────────────────────────────────────────── */
  moi.nhip?.('TN tách nền');
  await doan(bang, 'TN', async () => {
    const up = await importPhoto(new File([await taoAnhChuThe()], 'gopben-chu-the.png', { type: 'image/png' }));
    const srcGoc = moi.convertFileSrc(up.path);
    const spec: CanvasSpec = { w: 384, h: 288, background: { type: 'white' } };
    const tn = await moCanvas(spec, { layers: [{ ...makeImage(srcGoc, 512 / 384), id: 'anh', name: 'Anh chu the', radius: 0, size: 1.2 }] });
    moc.ids.tachNen = tn;
    moc.kho[tn] = { w: spec.w, h: spec.h };
    let next = '';
    let loiTach = '';
    const t0 = performance.now();
    /* ⊘ CHỈ khi engine nói nó KHÔNG tách được (thiếu model / không thấy chủ thể). Bản trước coi MỌI cú ném của
       `tachNen` là ⊘ — một lỗi thật ở hai `/preview` hay ở `giuAnhSinh → /import` (chính đường bền B-T1 canh) thành
       «không đo được», gate thoát 3 thay vì 1. Hỏi lỗi của chính câu hỏi matte cũng là ✗ (engine sống mà không trả lời). */
    let chuaSan: string | null = null;
    try {
      chuaSan = moi.sanSangTachNen ? await moi.sanSangTachNen(up.path) : null;
    } catch (e) {
      loiTach = `hỏi matte ném: ${loiCua(e)}`;
    }
    if (!chuaSan && !loiTach) {
      try {
        next = await moi.tachNen(srcGoc);
      } catch (e) {
        loiTach = loiCua(e);
      }
    }
    const ms = Math.round(performance.now() - t0);
    if (!next) {
      /* Lượt 2 vẫn soi lớp ảnh GỐC (đã qua /import) dù lượt này ⊘ hay ✗. */
      bang.push({
        phep: 'TN · Tách nền (engine) thật: lớp tách nền có file, alpha thật',
        ms,
        ...(chuaSan
          ? { khongDo: `engine không tách được chủ thể: ${chuaSan.slice(0, 160)}` }
          : { loi: `tách nền HỎNG (không phải ca «engine không tách được»): ${loiTach.slice(0, 200)}` }),
      });
      moc.duongDan.tachNen = up.path;
      moc.anh[tn] = await blobSangDataUrl((await ve(F, st().docs[tn], spec.w, spec.h)).blob);
    } else {
      const i0 = main().historyIndex;
      st().updateLayer(tn, 'anh', { src: next });
      chotNgay();
      const buoc = soBuoc(i0);
      const path = duongCuaLop(st().docs[tn].layers[0]);
      let trong = 0;
      let duc = 0;
      let dia = '';
      try {
        if (!path) throw new Error('lớp tách nền không có đường dẫn');
        const a = await docAnhDia(moi, path);
        dia = `${a.w}×${a.h}`;
        const px = await giaiRgba(a.blob, a.w, a.h);
        for (let i = 3; i < px.length; i += 4) {
          if (px[i] < 16) trong += 1;
          else if (px[i] > 240) duc += 1;
        }
        const n = px.length / 4;
        trong = Math.round((trong / n) * 1000) / 1000;
        duc = Math.round((duc / n) * 1000) / 1000;
      } catch (e) {
        dia = `HỎNG ${loiCua(e)}`;
      }
      const dung = buoc === 1 && !!path && !dia.startsWith('HỎNG') && trong >= 0.05 && duc >= 0.05;
      bang.push({
        phep: 'TN · Tách nền (engine) thật (/matte + 2 /preview) → lớp đổi src (1 bước): file trên đĩa, alpha thật (≥ 5 % trong suốt, ≥ 5 % đục)',
        ms,
        buoc,
        file: path ? path.split('/').pop() : null,
        dia,
        tiLeTrong: trong,
        tiLeDuc: duc,
        ...(dung ? {} : { loi: 'tách nền không bền / không có alpha thật — xem các cột' }),
      });
      moc.tachNenDo = true;
      moc.duongDan.tachNen = path;
      moc.anh[tn] = await blobSangDataUrl((await ve(F, st().docs[tn], spec.w, spec.h)).blob);
    }
  });

  /* PSD ─────────────────────────────────────────────────────────────────────────────────────── */
  moi.nhip?.('PSD');
  await doan(bang, 'PSD', async () => {
    const bytes = await moi.docTep(dauVao.psd);
    const kq = await chuyenPsd({ ten: PSD_GOPBEN.ten, bytes }, BO_VE_PSD);
    const imp0 = moi.soImport();
    await giuAnhCuaDoc(kq.doc, 'psd');
    const psd = await moCanvas(kq.spec, kq.doc);
    moc.ids.psd = psd;
    moc.kho[psd] = { w: kq.spec.w, h: kq.spec.h };
    const anh = lopAnh(st().docs[psd]);
    const paths = anh.map(duongCuaLop);
    const hongDia: string[] = [];
    for (const p of paths) {
      try {
        if (!p) throw new Error('không đường dẫn');
        await docAnhDia(moi, p);
      } catch (e) {
        hongDia.push(loiCua(e));
      }
    }
    const dung = anh.length >= 2 && paths.every((p) => !!p) && hongDia.length === 0 && moi.soImport() - imp0 >= anh.length;
    bang.push({
      phep: 'PSD · file .psd trên đĩa → asset: → chuyenPsd → giuAnhCuaDoc → openProject: mọi lớp ảnh có file giải mã được',
      kho: `${kq.spec.w}×${kq.spec.h}`,
      soLopAnh: anh.length,
      soImport: moi.soImport() - imp0,
      ...(dung ? {} : { loi: `lớp ảnh ${anh.length} · có đường dẫn ${paths.filter(Boolean).length} · hỏng ${hongDia.join('; ')}` }),
    });
    moc.duongDan.psd = paths.filter((p): p is string => !!p);
    moc.anh[psd] = await blobSangDataUrl((await ve(F, st().docs[psd], kq.spec.w, kq.spec.h)).blob);
  });

  /* H · ẢNH SẼ HỎNG (người lái ghi đè file giữa hai lượt) ─────────────────────────────────────── */
  moi.nhip?.('H ảnh sẽ hỏng');
  await doan(bang, 'H', async () => {
    const up = await importPhoto(new File([await taoAnhO()], 'gopben-se-hong.png', { type: 'image/png' }));
    const hong = await moCanvas(
      { w: 128, h: 128, background: { type: 'white' } },
      { layers: [{ ...makeImage(moi.convertFileSrc(up.path), 1), id: 'se-hong', name: TEN_LOP_HONG, radius: 0, size: 0.8 }] },
    );
    moc.ids.hong = hong;
    moc.kho[hong] = { w: 128, h: 128 };
    moc.duongDan.hong = up.path;
    let dia = '';
    try {
      const a = await docAnhDia(moi, up.path);
      dia = `${a.w}×${a.h}`;
    } catch (e) {
      dia = `HỎNG ${loiCua(e)}`;
    }
    bang.push({ phep: 'H · canvas có ảnh qua /import (file sẽ bị làm hỏng giữa hai lượt): lúc này file còn lành', dia, ...(dia.startsWith('HỎNG') ? { loi: dia } : {}) });
  });

  /* DA · FILE DỰ ÁN ─────────────────────────────────────────────────────────────────────────── */
  moi.nhip?.('DA file dự án');
  const tai = batTaiXuong();
  try {
    /* Lưu khi một lớp trỏ file KHÔNG CÒN (asset: thật trả lỗi) ⇒ không ra file, lời lỗi nêu tên lớp. */
    await doan(bang, 'DA1', async () => {
      const truocLuu = tai.lay();
      let nem = '';
      try {
        await saveProjectFile(specGop, {
          layers: [
            { ...makeImage(moi.convertFileSrc(moc.duongDan.hong ?? ''), 1), name: 'Hinh tot' },
            { ...makeImage(moi.convertFileSrc(moi.duongKhongCo), 1), name: 'Anh da mat' },
          ],
        });
      } catch (e) {
        nem = loiCua(e);
      }
      const khongFile = tai.lay() === truocLuu;
      bang.push({
        phep: 'DA1 · lưu dự án khi một lớp trỏ file ĐÃ MẤT (asset: thật) ⇒ không ra file, lời lỗi nêu đúng lớp ấy',
        nem: nem.slice(0, 100),
        ...(nem.includes('Anh da mat') && !nem.includes('Hinh tot') && khongFile ? {} : { loi: `ném «${nem}» · file ${khongFile ? 'không' : 'CÓ'}` }),
      });
    });
    /* Lưu canvas gộp → mở lại ngay (R03: ảnh nhúng qua /import TRƯỚC khi mở). */
    await doan(bang, 'DA2', async () => {
      const truocLuu = tai.lay();
      await saveProjectFile(specGop, st().docs[gop]);
      const href = tai.lay();
      const txt = href && href !== truocLuu ? await (await fetch(href)).text() : '';
      const srcs = txt ? (JSON.parse(txt).design.layers as Array<{ src?: string }>).map((l) => String(l.src ?? '').slice(0, 15)) : [];
      moc.duAnText = txt || null;
      moc.duAnHongText = txt ? lamHongDuAn(txt) : null;
      const imp0 = moi.soImport();
      const duAn = await moDuAn(new File([txt], 'gopben.retouchdesign', { type: 'application/json' }));
      moc.ids.duAn = duAn;
      moc.kho[duAn] = { w: W, h: W };
      const path = duongCuaLop(lopAnh(st().docs[duAn])[0]);
      const x = lech(truoc, (await ve(F, st().docs[duAn], W, W)).rgba, W, W);
      const dung = srcs.length === 1 && srcs[0].startsWith('data:image/') && !!path && moi.soImport() - imp0 === 1 && x.loiPx === 0;
      bang.push({
        phep: 'DA2 · lưu .retouchdesign canvas gộp (ảnh nhúng data:image) → mở lại: ảnh nhúng qua /import TRƯỚC khi mở, đúng hình (lõi 0 px)',
        srcs: srcs.join(' · '),
        soImport: moi.soImport() - imp0,
        loiPx: x.loiPx,
        ...(dung ? {} : { loi: `srcs ${srcs.length} · đường dẫn ${path ? 'có' : 'KHÔNG'} · lõi ${x.loiPx}` }),
      });
      moc.duongDan.duAn = path;
      moc.anh[duAn] = moc.anh[gop];
    });
    /* Mở một file có ảnh nhúng HỎNG ⇒ không mở gì, không ghi gì vào `imported/`, lời lỗi nêu tên lớp. */
    await doan(bang, 'DA3', async () => {
      const ids0 = main().photoIds.length;
      const imp0 = moi.soImport();
      let nem = '';
      try {
        await moDuAn(new File([moc.duAnHongText ?? '{}'], 'gopben-hong.retouchdesign', { type: 'application/json' }));
      } catch (e) {
        nem = loiCua(e);
      }
      const dung = nem.includes(TEN_LOP_NHUNG_HONG) && main().photoIds.length === ids0 && moi.soImport() === imp0;
      bang.push({
        phep: 'DA3 · mở .retouchdesign có ảnh nhúng HỎNG (base64 hợp lệ, byte không phải ảnh) ⇒ không mở, 0 lượt /import, lời lỗi nêu tên lớp',
        nem: nem.slice(0, 110),
        canvasMoi: main().photoIds.length - ids0,
        soImport: moi.soImport() - imp0,
        ...(dung ? {} : { loi: `ném «${nem || '(không ném — báo THÀNH CÔNG)'}» · canvas mới ${main().photoIds.length - ids0} · /import +${moi.soImport() - imp0}` }),
      });
    });
  } finally {
    tai.tra();
  }

  /* PHIÊN TRÊN ĐĨA — trước khi tiến trình chết ───────────────────────────────────────────────── */
  moi.nhip?.('P phiên trên đĩa');
  await doan(bang, 'P', async () => {
    const ids = Object.values(moc.ids).filter(Boolean);
    const t0 = performance.now();
    let lyDo = 'chưa đọc';
    let du = false;
    while (performance.now() - t0 < 20_000) {
      const txt = await moi.docPhien();
      if (txt) {
        try {
          const p = parseDesignSessionDoc(txt);
          const thieu = ids.filter((id) => !p.canvases.some((c) => c.id === id));
          const matNguon = ids.flatMap((id) =>
            (p.docs[id]?.layers ?? []).filter((l) => {
              if (l.kind !== 'image' && l.kind !== 'logo') return false;
              const s = l as unknown as { srcPath?: unknown; srcLost?: unknown };
              return typeof s.srcPath !== 'string' || !s.srcPath || s.srcLost === true;
            }),
          );
          const gopPath = (p.docs[moc.ids.gop]?.layers[0] as unknown as { srcPath?: string } | undefined)?.srcPath ?? null;
          lyDo = `thiếu ${thieu.length} tài liệu · ${matNguon.length} lớp không srcPath · gộp ${gopPath === moc.duongDan.gop ? 'đúng file' : `SAI (${String(gopPath)})`}`;
          du = thieu.length === 0 && matNguon.length === 0 && gopPath === moc.duongDan.gop;
        } catch (e) {
          lyDo = `phiên không đọc được: ${loiCua(e)}`;
        }
      }
      if (du) break;
      await ngu(250);
    }
    bang.push({
      phep: `P · design-session.json TRÊN ĐĨA đã có đủ ${ids.length} tài liệu, mọi lớp ảnh có srcPath — TRƯỚC khi tiến trình chết`,
      ms: Math.round(performance.now() - t0),
      lyDo,
      ...(du ? {} : { loi: lyDo }),
    });
  });

  return { bang, moc };
}

/* ── LƯỢT 2 ─────────────────────────────────────────────────────────────────────────────────── */

export async function gopBenPha2(moi: MoiTruongGopBen, dauVao: { moc: MocGopBen; duAn: string; duAnHong: string }): Promise<Hang[]> {
  const F = await napFabric();
  if (!F) throw new Error('napFabric() trả null — không có canvas 2D thật');
  const { moc } = dauVao;
  const bang: Hang[] = [];
  const ids = Object.values(moc.ids).filter(Boolean);

  /* K · KHÔI PHỤC ──────────────────────────────────────────────────────────────────────────── */
  moi.nhip?.('K khôi phục');
  const t0 = performance.now();
  while (performance.now() - t0 < 60_000) {
    if (ids.every((id) => main().photos[id] && (st().docs[id]?.layers.length ?? 0) > 0)) break;
    await ngu(200);
  }
  const coMat = ids.filter((id) => main().photos[id] && (st().docs[id]?.layers.length ?? 0) > 0);
  const docsCuaTa: Record<string, DesignDoc> = {};
  for (const id of coMat) docsCuaTa[id] = st().docs[id];
  const mat = countLostSources(docsCuaTa);
  const duoiMat = translate(getLang(), 'Design session restored: {n} images or logos lost their source file.', { n: '§' }).split('§')[1] ?? '';
  const toastMat = main().toasts.filter((t) => duoiMat && t.text.includes(duoiMat)).length;
  bang.push({
    phep: `K · mở lại (tiến trình mới, cùng hồ sơ): <App> tự khôi phục đủ ${ids.length} tài liệu, 0 lớp mất nguồn, không toast «mất nguồn»`,
    ms: Math.round(performance.now() - t0),
    khoiPhuc: `${coMat.length}/${ids.length}`,
    lopMatNguon: mat,
    toastMatNguon: toastMat,
    ...(coMat.length === ids.length && mat === 0 && toastMat === 0 ? {} : { loi: `khôi phục ${coMat.length}/${ids.length} · mất nguồn ${mat} · toast ${toastMat}` }),
  });

  /* B · BỀN + ĐÚNG HÌNH ─────────────────────────────────────────────────────────────────────── */
  moi.nhip?.('B bền + đúng hình');
  const soi: Array<[string, string, string[]]> = [
    ['gộp', moc.ids.gop, moc.duongDan.gop ? [moc.duongDan.gop] : []],
    [moc.tachNenDo ? 'tách nền' : 'ảnh gốc (tách nền không chạy ở lượt 1)', moc.ids.tachNen, moc.duongDan.tachNen ? [moc.duongDan.tachNen] : []],
    ['PSD', moc.ids.psd, moc.duongDan.psd],
    ['dự án mở lại', moc.ids.duAn, moc.duongDan.duAn ? [moc.duongDan.duAn] : []],
  ];
  for (const [ten, id, mong] of soi) {
    await doan(bang, `B · ${ten}`, async () => {
    const doc = st().docs[id];
    const kho = moc.kho[id];
    if (!doc || !kho || !moc.anh[id]) {
      bang.push({ phep: `B · ${ten}: tài liệu khôi phục`, loi: 'không có tài liệu / khổ / ảnh mốc' });
      return;
    }
    const lop = lopAnh(doc);
    const that = lop.map((l) => (l.kind === 'image' || l.kind === 'logo' ? srcToPath(l.src) : null));
    const dungFile = that.length === mong.length && that.every((p) => !!p && mong.includes(p));
    const hongDia: string[] = [];
    for (const p of that) {
      try {
        if (!p) throw new Error('không đường dẫn');
        await docAnhDia(moi, p);
      } catch (e) {
        hongDia.push(loiCua(e).slice(0, 80));
      }
    }
    const mocRgba = await giaiRgba(await (await fetch(moc.anh[id])).blob(), kho.w, kho.h);
    const x = lech(mocRgba, (await ve(F, doc, kho.w, kho.h)).rgba, kho.w, kho.h);
    bang.push({
      phep: `B · ${ten}: mọi lớp ảnh trỏ ĐÚNG file của lượt 1, file giải mã được, dựng lại lõi 0 px lệch so với ảnh trước khi thoát`,
      soLopAnh: lop.length,
      loiPx: x.loiPx,
      loiMax: x.loiMax,
      ...(dungFile && hongDia.length === 0 && x.loiPx === 0 ? {} : { loi: `file ${dungFile ? 'đúng' : `SAI (${that.map((p) => p?.split('/').pop()).join(',')})`} · hỏng ${hongDia.join('; ')} · lõi ${x.loiPx}` }),
    });
    });
  }

  /* X · XUẤT THẬT ───────────────────────────────────────────────────────────────────────────── */
  moi.nhip?.('X xuất');
  await doan(bang, 'X1', async () => {
    const W = moc.kho[moc.ids.gop]?.w ?? 256;
    const kq = await moi.xuat([moc.ids.gop]);
    let so: { loiPx: number; tiLe: number; doiChung: number } | null = null;
    let loiDoc = '';
    if (kq.trangThai === 'done' && kq.outputs.length === 1) {
      try {
        const a = await docAnhDia(moi, kq.outputs[0].output);
        const ra = phuTrang(await giaiRgba(a.blob, W, W));
        const mong = phuTrang(await giaiRgba(await (await fetch(moc.anh[moc.ids.gop])).blob(), W, W));
        const trang = phuTrang(new Uint8ClampedArray(W * W * 4));
        const x = lech(mong, ra, W, W);
        const dc = lech(trang, ra, W, W);
        so = { loiPx: x.loiPx, tiLe: x.loiPx / (W * W), doiChung: dc.loiPx / (W * W) };
      } catch (e) {
        loiDoc = loiCua(e);
      }
    }
    const dung = kq.trangThai === 'done' && kq.outputs.length === 1 && !!so && so.tiLe <= 0.005 && so.doiChung >= 0.05;
    bang.push({
      phep: 'X1 · XUẤT canvas gộp sau khi mở lại (engine /jobs thật, PNG): 1 file, pixel khớp ảnh trước khi thoát (≤ 0,5 % lõi lệch); đối chứng dương «mất lớp» ≥ 5 %',
      trangThai: kq.trangThai,
      soFile: kq.outputs.length,
      ...(so ? { tiLeLech: Math.round(so.tiLe * 10000) / 10000, doiChung: Math.round(so.doiChung * 1000) / 1000 } : {}),
      ...(dung ? {} : { loi: `trạng thái ${kq.trangThai} · ${kq.loi ?? ''} · ${loiDoc}`.slice(0, 200) }),
    });
  });
  await doan(bang, 'X2', async () => {
    const cacId = [moc.ids.tachNen, moc.ids.psd, moc.ids.duAn];
    const kq = await moi.xuat(cacId);
    const hong: string[] = [];
    for (const o of kq.outputs) {
      try {
        const a = await docAnhDia(moi, o.output);
        if (!(a.w > 0 && a.h > 0)) hong.push(`${o.output}: 0 px`);
      } catch (e) {
        hong.push(loiCua(e).slice(0, 80));
      }
    }
    const dung = kq.trangThai === 'done' && kq.outputs.length === cacId.length && hong.length === 0;
    bang.push({
      phep: 'X2 · XUẤT tách nền + PSD + dự án mở lại trong MỘT lô: đủ 3 file, cả 3 giải mã được',
      trangThai: kq.trangThai,
      soFile: kq.outputs.length,
      kho: kq.outputs.map((o) => `${o.width}×${o.height}`).join(' · '),
      ...(dung ? {} : { loi: `trạng thái ${kq.trangThai} · ${kq.loi ?? ''} · ${hong.join('; ')}`.slice(0, 220) }),
    });
  });

  /* H · FILE ĐÃ BỊ LÀM HỎNG GIỮA HAI LƯỢT ──────────────────────────────────────────────────── */
  moi.nhip?.('H file hỏng');
  await doan(bang, 'H1/H2', async () => {
    const kq = await moi.xuat([moc.ids.hong]);
    const dung = kq.trangThai !== 'done' && kq.outputs.length === 0 && (kq.loi ?? '').includes(TEN_LOP_HONG);
    bang.push({
      phep: 'H1 · xuất tài liệu có file ảnh bị HỎNG trên đĩa ⇒ lượt xuất KHÔNG báo xong, 0 file, lời lỗi nêu tên lớp',
      trangThai: kq.trangThai,
      soFile: kq.outputs.length,
      loiXuat: (kq.loi ?? '').slice(0, 120),
      ...(dung ? {} : { loi: `trạng thái ${kq.trangThai} · ${kq.outputs.length} file · «${kq.loi ?? ''}»`.slice(0, 200) }),
    });
    const tai = batTaiXuong();
    try {
      const truoc = tai.lay();
      let nem = '';
      const spec = main().photos[moc.ids.hong]?.canvas ?? { w: 128, h: 128, background: { type: 'white' as const } };
      try {
        await saveProjectFile(spec, st().docs[moc.ids.hong]);
      } catch (e) {
        nem = loiCua(e);
      }
      const khongFile = tai.lay() === truoc;
      bang.push({
        phep: 'H2 · lưu dự án tài liệu có file HỎNG ⇒ không ra file, lời lỗi nêu tên lớp',
        nem: nem.slice(0, 100),
        ...(nem.includes(TEN_LOP_HONG) && khongFile ? {} : { loi: `ném «${nem}» · file ${khongFile ? 'không' : 'CÓ'}` }),
      });
    } finally {
      tai.tra();
    }
  });

  /* DA · FILE DỰ ÁN TỪ ĐĨA (cửa mở của bản cài: `read_text_file`) ───────────────────────────── */
  moi.nhip?.('DA dự án từ đĩa');
  await doan(bang, 'DA4', async () => {
    const f = await moi.moTepDuAn(dauVao.duAn);
    let loi = '';
    let loiPx = -1;
    let path: string | null = null;
    try {
      if (!f) throw new Error('không đọc được file dự án trên đĩa');
      const id = await moDuAn(f);
      path = duongCuaLop(lopAnh(st().docs[id])[0]);
      const kho = moc.kho[moc.ids.gop];
      const mocRgba = await giaiRgba(await (await fetch(moc.anh[moc.ids.gop])).blob(), kho.w, kho.h);
      loiPx = lech(mocRgba, (await ve(F, st().docs[id], kho.w, kho.h)).rgba, kho.w, kho.h).loiPx;
    } catch (e) {
      loi = loiCua(e);
    }
    bang.push({
      phep: 'DA4 · mở .retouchdesign ĐÃ LƯU ở lượt 1 từ ĐĨA sau khi mở lại app: lớp ảnh có file, đúng hình (lõi 0 px)',
      loiPx,
      ...(!loi && path && loiPx === 0 ? {} : { loi: `${loi} · đường dẫn ${path ? 'có' : 'KHÔNG'} · lõi ${loiPx}` }),
    });
  });
  await doan(bang, 'DA5', async () => {
    const ids0 = main().photoIds.length;
    const imp0 = moi.soImport();
    let nem = '';
    try {
      const f = await moi.moTepDuAn(dauVao.duAnHong);
      if (!f) throw new Error('không đọc được file dự án hỏng trên đĩa');
      await moDuAn(f);
    } catch (e) {
      nem = loiCua(e);
    }
    const dung = nem.includes(TEN_LOP_NHUNG_HONG) && main().photoIds.length === ids0 && moi.soImport() === imp0;
    bang.push({
      phep: 'DA5 · mở .retouchdesign có ảnh nhúng HỎNG từ ĐĨA ⇒ không mở gì, 0 lượt /import, lời lỗi nêu tên lớp',
      nem: nem.slice(0, 110),
      ...(dung ? {} : { loi: `ném «${nem || '(không ném — báo THÀNH CÔNG)'}» · canvas mới ${main().photoIds.length - ids0} · /import +${moi.soImport() - imp0}` }),
    });
  });

  return bang;
}
