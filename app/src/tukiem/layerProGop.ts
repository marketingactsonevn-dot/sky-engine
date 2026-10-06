/**
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * GỘP XUỐNG GIỮ HÌNH + ẢNH SINH RA SỐNG QUA LẦN MỞ LẠI — P9/P10 của bàn pixel LAYER-PRO (R01–R04, 24/09/2026)
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 *
 *   P9  · GIỮ HÌNH (quyết định Boss 24/09): đường SẢN PHẨM `gopXuongLop` trên ma trận 8 ca của nguyên mẫu kiểm
 *         độc lập (độ mờ lớp dưới 1/0,5/0,2/0 · cả hai 0,5 · độ đặc + bóng · mặt nạ · trên cắt theo dưới · chuỗi
 *         cắt) + ĐỐI CHỨNG ĐỤC (ca 1 — P7 vẫn giữ riêng). Thước: RGBA đã nhân alpha, LÕI = bỏ viền 3 px quanh
 *         mọi cạnh (nhiễu lấy mẫu lại của bản nung), ngưỡng 0 px lõi lệch > 3/255. Lớp gộp phải là MỘT lớp
 *         đục 1, Thường. Rồi năm họ vỡ hình đi qua CHÍNH hành động ấy: phải ném đúng câu lý do, doc giữ
 *         nguyên tham chiếu.
 *   P10 · BỀN (R03 + R01) trên CẢ canvas LẪN ảnh thường: gộp → đúng MỘT bước hoàn tác (lùi = hai lớp gốc, tới =
 *         lớp gộp còn vẽ được — không bị thu hồi) → tự-lưu phiên ghi `srcPath` → mở lại (asset:// như
 *         `convertFileSrc`) → xuất ra đúng hình → vòng lưu/mở THỨ HAI giữ nguyên đường dẫn. Engine từ chối
 *         `/import` ⇒ không gộp, doc + lịch sử nguyên. `.retouchdesign`: ảnh hợp lệ (kể cả MIME rỗng) lưu
 *         được; 404 / trang HTML / src rỗng / data: không phải ảnh ⇒ KHÔNG ra file, lời lỗi nêu tên lớp.
 *         Mở lại file dự án ⇒ ảnh nhúng có đường dẫn TRƯỚC khi mở.
 *
 * ENGINE GIẢ TRONG TRANG: `/import` ghi vào một Map (đĩa giả), `asset://localhost/<mã hoá>` đọc lại từ Map —
 * đúng hai cửa bản cài đi. `blob:`/`data:` đi `fetch` THẬT của một iframe cùng origin (bàn cân chặn `fetch`
 * của trang cho mọi URL không bắt đầu bằng '/'). Trả `fetch` cũ ở `finally`.
 */
import { gopRaster, gopXuongLop } from '../components/design/lopRieng';
import { giaiMaAnh } from '../components/design/nguonAnh';
import type { FabricMod } from '../components/design/napFabric';
import { xuatLopDesign } from '../components/design/xuat';
import { giuAnhCuaDoc, originFor } from '../lib/assetLibrary';
import { makeImage, makeShape, type DesignDoc, type DesignLayer } from '../lib/design';
import { lyDoKhongGop } from '../lib/designCay';
import { designBang } from '../lib/designLichSu';
import { makeMask } from '../lib/designLopPro';
import { guessFrame } from '../lib/designRender';
import { buildDesignSessionDoc, countLostSources, parseDesignSessionDoc, rehydrateDoc } from '../lib/designSession';
import { getLang, translate } from '../lib/i18n';
import { parseProjectFile, saveProjectFile } from '../lib/projectFile';
import { useDesignStore } from '../store/useDesignStore';
import { useStore } from '../store/useStore';
import type { Hang } from './layerProVanTay';

const W = 256;

/* ── ENGINE GIẢ ─────────────────────────────────────────────────────────────────────────────── */

/** Engine giả trong trang — `export` cho P11 (`gopBenGia.ts`, B-T1) dùng lại đúng hai cửa này. */
export interface SanGia {
  dia: Map<string, Blob>;
  hongImport: boolean;
  soImport: number;
  tra(): void;
}

/** `convertFileSrc` thật của @tauri-apps/api 2.x trên macOS. */
const convertFileSrc = (p: string): string => `asset://localhost/${encodeURIComponent(p)}`;

export function dungSanGia(): SanGia {
  const ifr = document.createElement('iframe');
  ifr.style.display = 'none';
  document.body.appendChild(ifr);
  const fetchThat = (ifr.contentWindow as Window).fetch.bind(ifr.contentWindow);
  const cu = window.fetch;
  const san: SanGia = {
    dia: new Map(),
    hongImport: false,
    soImport: 0,
    tra: () => {
      window.fetch = cu;
      ifr.remove();
    },
  };
  window.fetch = (async (url: RequestInfo | URL, init?: RequestInit) => {
    const u = String(typeof url === 'string' ? url : ((url as Request).url ?? url));
    if (u.endsWith('/import') && init?.method === 'POST') {
      san.soImport += 1;
      if (san.hongImport) return new Response('disk full', { status: 500 });
      const ten = decodeURIComponent(String((init.headers as Record<string, string>)['X-Filename'] ?? 'x.png'));
      const path = `/Users/p10/Library/Application Support/RetouchEngine/imported/${ten}`;
      san.dia.set(path, init.body as Blob);
      return new Response(JSON.stringify({ path, name: ten, bytes: (init.body as Blob).size }), { status: 200 });
    }
    if (u.startsWith('asset://localhost/')) {
      const path = decodeURIComponent(u.slice('asset://localhost/'.length));
      const b = san.dia.get(path);
      /* Như giao thức asset của Tauri: đọc đúng byte trên đĩa, MIME đoán theo đuôi — ở đây cố ý để RỖNG. */
      return b ? new Response(new Blob([b])) : new Response('', { status: 404 });
    }
    if (u.startsWith('blob:') || u.startsWith('data:') || u === '') return fetchThat(u === '' ? location.href : u, init);
    if (u.endsWith('/p10-404')) return new Response('', { status: 404 });
    if (u.endsWith('/p10-html')) return new Response('<!doctype html><title>app</title>', { status: 200, headers: { 'Content-Type': 'text/html' } });
    if (u.endsWith('/p10-mime-rong')) {
      const r = await fetchThat(await pngDataUrl());
      return new Response(new Blob([await r.arrayBuffer()]));
    }
    return cu(url as never, init);
  }) as typeof window.fetch;
  return san;
}

async function pngDataUrl(): Promise<string> {
  const c = document.createElement('canvas');
  c.width = 8;
  c.height = 8;
  const x = c.getContext('2d');
  if (x) {
    x.fillStyle = '#12ab34';
    x.fillRect(0, 0, 8, 8);
  }
  return c.toDataURL('image/png');
}

/* ── ĐO ─────────────────────────────────────────────────────────────────────────────────────── */

async function ve(F: FabricMod, doc: DesignDoc, w: number, h: number): Promise<Uint8ClampedArray> {
  const { blob } = await xuatLopDesign(F, doc, w, h, 4096);
  const bm = await createImageBitmap(blob);
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const c = cv.getContext('2d', { willReadFrequently: true });
  if (!c) throw new Error('canvas 2D');
  c.drawImage(bm, 0, 0);
  bm.close();
  const d = c.getImageData(0, 0, w, h).data;
  cv.width = 1;
  cv.height = 1;
  return d;
}

/** Lệch RGBA đã nhân alpha: toàn ảnh và LÕI (bỏ viền 3 px quanh mọi cạnh của ảnh GỐC) — thước của nguyên mẫu 8/8. */
export function lech(a: Uint8ClampedArray, b: Uint8ClampedArray, w: number, h: number): { px: number; max: number; loiPx: number; loiMax: number } {
  const dPre = (i: number): number =>
    Math.max(
      Math.abs((a[i] * a[i + 3]) / 255 - (b[i] * b[i + 3]) / 255),
      Math.abs((a[i + 1] * a[i + 3]) / 255 - (b[i + 1] * b[i + 3]) / 255),
      Math.abs((a[i + 2] * a[i + 3]) / 255 - (b[i + 2] * b[i + 3]) / 255),
      Math.abs(a[i + 3] - b[i + 3]),
    );
  const vien = (x: number, y: number): boolean => {
    const i0 = (y * w + x) * 4;
    for (let dy = -3; dy <= 3; dy += 1) {
      for (let dx = -3; dx <= 3; dx += 1) {
        const i1 = (Math.min(h - 1, Math.max(0, y + dy)) * w + Math.min(w - 1, Math.max(0, x + dx))) * 4;
        if (Math.abs(a[i0 + 3] - a[i1 + 3]) > 8 || Math.abs(a[i0] - a[i1]) > 8 || Math.abs(a[i0 + 1] - a[i1 + 1]) > 8 || Math.abs(a[i0 + 2] - a[i1 + 2]) > 8) return true;
      }
    }
    return false;
  };
  let px = 0;
  let max = 0;
  let loiPx = 0;
  let loiMax = 0;
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const d = dPre((y * w + x) * 4);
      if (d > max) max = d;
      if (d <= 3) continue;
      px += 1;
      if (!vien(x, y)) {
        loiPx += 1;
        if (d > loiMax) loiMax = d;
      }
    }
  }
  return { px, max: Math.round(max), loiPx, loiMax: Math.round(loiMax) };
}

const hcn = (id: string, fill: string, size: number, extra: Partial<DesignLayer> = {}): DesignLayer =>
  ({ ...makeShape('rectangle'), id, name: id, fill, size, ...extra }) as DesignLayer;
const duoi = (o: Partial<DesignLayer> = {}): DesignLayer => hcn('duoi', '#0000ff', 0.6, o);
const tren = (o: Partial<DesignLayer> = {}): DesignLayer => hcn('tren', '#ff0000', 0.4, { dx: 0.25, ...o });

/* ── P9 ─────────────────────────────────────────────────────────────────────────────────────── */

export async function p9(F: FabricMod): Promise<Hang[]> {
  const san = dungSanGia();
  const bang: Hang[] = [];
  const PID = 'p9-gop-giu-hinh';
  const st = useDesignStore.getState;
  try {
    st().setFrame(W, W);
    const matNa = (): DesignLayer => {
      const l = duoi({ opacity: 0.5 });
      l.mask = { ...makeMask(), net: [{ mode: 'erase', pts: [0.1, 0.5, 0.9, 0.5], r: 0.12, color: '#000000', opacity: 1, soft: 0, tip: 'round' }] };
      return l;
    };
    const bongMo = (): DesignLayer => {
      const l = duoi({ opacity: 0.5, fillOpacity: 0.5 });
      l.fx.shadow = { on: true, color: '#000000', dx: 0, dy: 20, blur: 6, opacity: 0.9 };
      return l;
    };
    const ma: Array<[string, DesignLayer[]]> = [
      ['1 ĐỐI CHỨNG ĐỤC · dưới 1', [duoi(), tren()]],
      ['2 dưới mờ 0,5', [duoi({ opacity: 0.5 }), tren()]],
      ['3 dưới mờ 0,2', [duoi({ opacity: 0.2 }), tren()]],
      ['4 dưới mờ 0', [duoi({ opacity: 0 }), tren()]],
      ['5 cả hai mờ 0,5', [duoi({ opacity: 0.5 }), tren({ opacity: 0.5 })]],
      ['6 dưới độ đặc 0,5 + bóng, mờ 0,5', [bongMo(), tren()]],
      ['7 dưới có MẶT NẠ (nét ẩn) + mờ 0,5', [matNa(), tren()]],
      ['8 trên cắt theo dưới, dưới mờ 0,5', [duoi({ opacity: 0.5 }), tren({ clipped: true })]],
      ['9 chuỗi cắt: nền b0, dưới mờ 0,5 + trên cùng cắt', [hcn('b0', '#00ff00', 0.7), hcn('duoi', '#0000ff', 0.4, { dx: -0.1, clipped: true, opacity: 0.5 }), tren({ clipped: true })]],
    ];
    for (const [ten, layers] of ma) {
      st().setDoc(PID, { layers });
      const d0 = st().docs[PID];
      const truoc = await ve(F, d0, W, W);
      const kq = await gopXuongLop(PID, 'tren');
      const d1 = st().docs[PID];
      const sau = await ve(F, d1, W, W);
      const g = d1.layers.find((l) => l.id !== 'b0');
      const x = lech(truoc, sau, W, W);
      const motLop = d1.layers.length === layers.length - 1 && !!g && g.kind === 'image' && g.opacity === 1 && g.blend === 'normal';
      let matNaCoTacDung: boolean | undefined;
      if (ten.startsWith('7')) {
        const khongMatNa = await ve(F, { layers: [duoi({ opacity: 0.5 }), tren()] }, W, W);
        matNaCoTacDung = lech(truoc, khongMatNa, W, W).loiPx > 0;
      }
      bang.push({
        phep: `P9 giữ hình · ${ten}`,
        duong: kq.raster ? 'nung' : 'vector',
        lopGop: g ? `${g.kind} op ${g.opacity} ${g.blend}${g.clipped ? ' cắt' : ''}` : '—',
        loiPxLech: x.loiPx,
        loiMax: x.loiMax,
        toanPx: x.px,
        ...(matNaCoTacDung !== undefined ? { matNaCoTacDung } : {}),
        ...(x.loiPx > 0 || !motLop || matNaCoTacDung === false
          ? { loi: `lõi lệch ${x.loiPx} px (max ${x.loiMax}) · một lớp đục Thường: ${motLop}${matNaCoTacDung === false ? ' · ca mặt nạ vô nghĩa' : ''}` }
          : {}),
      });
      if (g && g.kind === 'image') URL.revokeObjectURL(g.src);
    }

    /* Năm họ vỡ hình đi qua ĐÚNG hành động sản phẩm: ném câu lý do (đã dịch), doc giữ nguyên tham chiếu. */
    const bi: Array<[string, DesignLayer[]]> = [
      ['F lớp trên ẩn', [duoi(), tren({ visible: false })]],
      ['G lớp dưới ẩn', [duoi({ visible: false }), tren()]],
      ['J dưới cắt, trên không', [hcn('b0', '#00ff00', 0.7), hcn('duoi', '#0000ff', 0.4, { dx: -0.1, clipped: true }), tren()]],
      ['K trên là nền của lớp cắt C', [duoi(), hcn('tren', '#ff0000', 0.3, { dx: 0.1 }), hcn('c', '#ffff00', 0.6, { dx: -0.1, clipped: true })]],
      ['D2 trên multiply trên nền xám', [hcn('nen', '#808080', 1), duoi(), tren({ blend: 'multiply' })]],
      ['E dưới multiply trên nền xám', [hcn('nen', '#808080', 1), duoi({ blend: 'multiply' }), tren()]],
    ];
    const hong: string[] = [];
    for (const [ten, layers] of bi) {
      st().setDoc(PID, { layers });
      const d0 = st().docs[PID];
      const lyDo = lyDoKhongGop(d0, 'tren');
      let nem = '';
      try {
        await gopXuongLop(PID, 'tren');
      } catch (e) {
        nem = e instanceof Error ? e.message : String(e);
      }
      const dung = !!lyDo && nem === translate(getLang(), lyDo) && st().docs[PID] === d0;
      if (!dung) hong.push(`${ten}: lyDo=${lyDo ?? 'null'} · ném=${nem || '(không ném)'} · doc ${st().docs[PID] === d0 ? 'nguyên' : 'ĐÃ ĐỔI'}`);
    }
    bang.push({
      phep: `P9 từ chối qua hành động sản phẩm · ${bi.length} ca vỡ hình (ẩn ×2, cắt ×2, hoà trộn có nền ×2): ném đúng lý do, doc nguyên`,
      soCa: bi.length,
      ...(hong.length ? { loi: hong.join(' | ') } : {}),
    });
    bang.push({ phep: 'P9 mỗi lượt gộp raster đi qua /import (ghi TRƯỚC khi đổi doc)', soImport: san.soImport, ...(san.soImport !== ma.length ? { loi: `/import ${san.soImport} lần cho ${ma.length} lượt gộp` } : {}) });
  } finally {
    san.tra();
  }
  return bang;
}

/* ── P10 ────────────────────────────────────────────────────────────────────────────────────── */

export function batTaiXuong(): { lay(): string | null; tra(): void } {
  const goc = HTMLAnchorElement.prototype.click;
  let href: string | null = null;
  HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) {
    href = this.href;
  };
  return {
    lay: () => href,
    tra: () => {
      HTMLAnchorElement.prototype.click = goc;
    },
  };
}

async function motChu(F: FabricMod, san: SanGia, loai: 'canvas' | 'ảnh thường'): Promise<Hang[]> {
  const bang: Hang[] = [];
  const main = useStore.getState;
  const st = useDesignStore.getState;
  const layers = [duoi({ opacity: 0.5 }), tren()];
  let pid: string;
  if (loai === 'canvas') {
    main().openProject({ w: W, h: W, background: { type: 'transparent' } }, { layers });
    pid = main().photoId ?? '';
  } else {
    pid = main().photoIds.find((id) => main().photos[id]?.kind !== 'canvas') ?? '';
    if (pid) {
      /* Ảnh giả của bàn cân mang meta 0×0 — cho nó khổ thật 3000×2000 (3:2, KHÁC khung vuông của canvas) để
         `guessFrame` ra khổ file thật như trên máy. */
      const p = main().photos[pid];
      if (p?.meta) useStore.setState((s) => ({ photos: { ...s.photos, [pid]: { ...p, meta: { ...p.meta!, width: 3000, height: 2000, mp: 6, scale: 1 } } } }));
      main().selectPhoto(pid);
      /* Khung xem của bàn cân có thể đặt lại `frame` sau khi chọn ảnh — chờ hai nhịp vẽ rồi mới đặt khung đo. */
      await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));
      st().setDoc(pid, { layers });
    }
  }
  if (!pid) return [{ phep: `P10 ${loai}`, loi: 'bàn cân không có tài liệu để thử (N ảnh = 0?)' }];
  const w = W;
  const h = loai === 'canvas' ? W : Math.round((W * 2) / 3);
  st().setFrame(w, h);
  const g0 = guessFrame(pid);
  const d0 = st().docs[pid];
  const truoc = await ve(F, d0, w, h);

  /* (a) engine từ chối /import ⇒ không gộp, doc + lịch sử nguyên. */
  san.hongImport = true;
  const lsTruoc = main().history.length;
  let nemHong = '';
  try {
    await gopXuongLop(pid, 'tren');
  } catch (e) {
    nemHong = e instanceof Error ? e.message : String(e);
  }
  san.hongImport = false;
  const nguyen = st().docs[pid] === d0 && main().history.length === lsTruoc;
  bang.push({
    phep: `P10 ${loai} · /import hỏng ⇒ không gộp, doc + lịch sử nguyên`,
    nem: nemHong.slice(0, 80),
    ...(nemHong && nguyen ? {} : { loi: `ném «${nemHong}» · doc/lịch sử ${nguyen ? 'nguyên' : 'ĐÃ ĐỔI'}` }),
  });

  /* (b) gộp thật: đúng MỘT bước; lùi = hai lớp gốc; tới = lớp gộp còn vẽ đúng (không bị thu hồi). */
  const ls0 = main().history.length;
  await gopXuongLop(pid, 'tren');
  const dGop = st().docs[pid];
  /* Bước Thiết kế mới (mục có `design`) — mục «Open photo» nền do ngăn xếp tự chèn cho ảnh chưa có bước nào không tính. */
  const buoc = main().history.slice(ls0).filter((e) => !!e.design).length;
  const lopGop = dGop.layers[0];
  const x0 = lech(truoc, await ve(F, dGop, w, h), w, h);
  main().undo();
  const lui = designBang(st().docs[pid], d0);
  main().redo();
  const toi = designBang(st().docs[pid], dGop);
  const x1 = lech(truoc, await ve(F, st().docs[pid], w, h), w, h);
  const path = originFor(lopGop.kind === 'image' ? lopGop.src : '')?.path ?? null;
  bang.push({
    phep: `P10 ${loai} · gộp = 1 bước hoàn tác; lùi = hai lớp gốc; tới = lớp gộp vẽ lại đúng hình`,
    khung: `${w}×${h} · file ${g0?.fullLongEdge ?? '?'}`,
    buoc,
    lui,
    toi,
    loiPxSauGop: x0.loiPx,
    loiPxSauLamLai: x1.loiPx,
    coDuongDan: !!path,
    ...(buoc === 1 && lui && toi && x0.loiPx === 0 && x1.loiPx === 0 && path ? {} : { loi: 'bước/lùi/tới/hình/đường dẫn sai' }),
  });

  /* (c) tự-lưu phiên → mở lại (asset://) → xuất; rồi vòng THỨ HAI. */
  const snap = (docs: Record<string, DesignDoc>) => ({ photos: main().photos, photoIds: main().photoIds, photoId: pid, docs: { [pid]: docs[pid] } });
  const moLai = (docs: Record<string, DesignDoc>): { doc: DesignDoc; srcPath: unknown; lost: number } => {
    const ghi = JSON.stringify(buildDesignSessionDoc(snap(docs)));
    const doc = rehydrateDoc(parseDesignSessionDoc(ghi).docs[pid], convertFileSrc);
    return { doc, srcPath: (JSON.parse(ghi).docs[pid].layers[0] as { srcPath?: unknown }).srcPath, lost: countLostSources({ [pid]: doc }) };
  };
  const v1 = moLai(st().docs);
  const x2 = lech(truoc, await ve(F, v1.doc, w, h), w, h);
  const v2 = moLai({ [pid]: v1.doc });
  const x3 = lech(truoc, await ve(F, v2.doc, w, h), w, h);
  bang.push({
    phep: `P10 ${loai} · phiên → mở lại → xuất, hai vòng: đường dẫn nguyên, 0 lớp mất nguồn, đúng hình`,
    srcPath1: String(v1.srcPath).slice(-40),
    vong2Nguyen: v2.srcPath === v1.srcPath,
    lost: v1.lost + v2.lost,
    loiPxVong1: x2.loiPx,
    loiPxVong2: x3.loiPx,
    ...(v1.srcPath === path && v2.srcPath === path && v1.lost + v2.lost === 0 && x2.loiPx === 0 && x3.loiPx === 0 ? {} : { loi: `srcPath ${String(v1.srcPath)} → ${String(v2.srcPath)} · lost ${v1.lost + v2.lost} · lõi ${x2.loiPx}/${x3.loiPx}` }),
  });
  return bang;
}

export async function p10(F: FabricMod): Promise<Hang[]> {
  const san = dungSanGia();
  const bang: Hang[] = [];
  try {
    bang.push(...(await motChu(F, san, 'canvas')));
    bang.push(...(await motChu(F, san, 'ảnh thường')));

    /* R01 · `.retouchdesign`: ảnh đọc được thành ảnh thì lưu (kể cả MIME rỗng); không thì KHÔNG ra file. */
    const spec = { w: W, h: W, background: { type: 'transparent' as const } };
    const anh = (ten: string, src: string): DesignLayer => ({ ...makeImage(src, 1), name: ten });
    const tai = batTaiXuong();
    try {
      const hopLe = await saveProjectFile(spec, { layers: [anh('Ảnh MIME rỗng', '/p10-mime-rong'), anh('Ảnh data', await pngDataUrl())] })
        .then(() => tai.lay())
        .catch((e: unknown) => `NÉM ${String(e)}`);
      const txt = hopLe && !hopLe.startsWith('NÉM') ? await (await fetch(hopLe)).text() : '';
      const srcs = txt ? (JSON.parse(txt).design.layers as Array<{ src: string }>).map((l) => l.src.slice(0, 15)) : [];
      /* Mở lại đúng file ấy: mọi ảnh nhúng phải giải mã được (đường `parseProjectFile` → objectURL → `<img>`). */
      let moLaiDuoc = 0;
      if (txt) {
        const mo = await parseProjectFile(new File([txt], 'hop-le.retouchdesign'));
        for (const l of mo.doc.layers) {
          if (l.kind !== 'image') continue;
          const ok = await giaiMaAnh(l.src).then(() => true, () => false);
          if (ok) moLaiDuoc += 1;
          URL.revokeObjectURL(l.src);
        }
      }
      bang.push({
        phep: 'P10 R01 · lưu file dự án: ảnh hợp lệ (cả MIME rỗng như asset://) nhúng thành data:image, mở lại giải mã được',
        srcs: srcs.join(' · '),
        moLaiDuoc,
        ...(srcs.length === 2 && srcs.every((x) => x.startsWith('data:image/')) && moLaiDuoc === 2 ? {} : { loi: String(hopLe).slice(0, 160) }),
      });
      const hong: Array<[string, string]> = [
        ['Logo 404', '/p10-404'],
        ['Trang HTML 200', '/p10-html'],
        ['Lớp mất nguồn (src rỗng)', ''],
        ['Nhúng hỏng cũ', 'data:text/html;base64,PCFkb2N0eXBlIGh0bWw+'],
      ];
      for (const [ten, src] of hong) {
        const truocLuu = tai.lay();
        let nem = '';
        try {
          await saveProjectFile(spec, { layers: [anh('Hình tốt', await pngDataUrl()), anh(ten, src)] });
        } catch (e) {
          nem = e instanceof Error ? e.message : String(e);
        }
        const khongFile = tai.lay() === truocLuu;
        bang.push({
          phep: `P10 R01 · ${ten} ⇒ không ra file, lời lỗi nêu tên lớp`,
          nem: nem.slice(0, 90),
          ...(nem.includes(ten) && !nem.includes('Hình tốt') && khongFile ? {} : { loi: `ném «${nem}» · file ${khongFile ? 'không' : 'CÓ'}` }),
        });
      }

      /* R03 · mở lại file dự án: ảnh nhúng ghi qua /import TRƯỚC khi mở ⇒ tự-lưu phiên có đường dẫn. */
      await saveProjectFile(spec, { layers: [anh('Ảnh nhúng', await pngDataUrl())] });
      const url = tai.lay();
      const txt2 = url ? await (await fetch(url)).text() : '{}';
      const mo = await parseProjectFile(new File([txt2], 'p10.retouchdesign'));
      const truocImport = san.soImport;
      await giuAnhCuaDoc(mo.doc, 'project');
      const l0 = mo.doc.layers[0];
      const pathMo = originFor(l0.kind === 'image' ? l0.src : '')?.path ?? null;
      bang.push({
        phep: 'P10 R03 · mở .retouchdesign: ảnh nhúng có đường dẫn TRƯỚC khi mở (không còn «mất nguồn» sau khởi động lại)',
        soImport: san.soImport - truocImport,
        ...(pathMo && san.dia.has(pathMo) ? {} : { loi: 'ảnh nhúng không qua /import' }),
      });
      san.hongImport = true;
      const mo2 = await parseProjectFile(new File([txt2], 'p10.retouchdesign'));
      const nemMo = await giuAnhCuaDoc(mo2.doc, 'project').then(
        () => '',
        (e: unknown) => String(e),
      );
      san.hongImport = false;
      bang.push({ phep: 'P10 R03 · /import hỏng lúc mở dự án ⇒ ném (người gọi không mở gì)', ...(nemMo ? {} : { loi: 'không ném' }) });
    } finally {
      tai.tra();
    }

    /* Đối chứng: đường nung mặc định (không `luu`) KHÔNG đi /import — bàn P7 và các bàn đo cũ không đụng đĩa. */
    const truoc = san.soImport;
    const g = await gopRaster('khong-co-anh', tren(), duoi());
    URL.revokeObjectURL(g.src);
    bang.push({ phep: 'P10 gopRaster mặc định (bàn đo) không ghi đĩa', ...(san.soImport === truoc ? {} : { loi: 'gopRaster tự ghi /import' }) });
  } finally {
    san.tra();
  }
  return bang;
}
