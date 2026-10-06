/**
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * «XEM THỬ ≡ FILE RA» TRONG WKWebView CỦA BẢN CÀI — `?kichban=xemthukhop` (R10, 24/09)
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 *
 * Người lái: `scripts/tukiem/chay-do-xemthu-khop.mjs` (gate `check:cut:xemthu:khop:app`). Cùng ma trận ca
 * (`scripts/cut/chrome/caXemThuKhop.ts`), cùng vế FILE RA và cùng thước (`scripts/cut/chrome/khopXuat.ts`) với gate Chrome
 * `check:cut:xemthu:khop` — chỉ vế XEM THỬ chạy ở đây: WebGL của WKWebView, bộ giải mã VideoToolbox, asset protocol thật.
 * Trang KHÔNG phán; nó dựng cảnh bằng `SanKhauKhop` (cùng file gate Chrome dùng) rồi hạ từng khung thành PNG qua
 * `stageCaptionPng` (lệnh `stage_caption_png` sẵn có) và nộp ĐƯỜNG file qua `tu_kiem_ket_qua` — người lái so bằng ffmpeg.
 *
 * Cấu hình là MỘT file JSON trên sân (`/private/tmp/…`, trong phạm vi asset protocol), nhánh giả `cauhinh` của
 * `SKY_SELFTEST_FIXTURE` trỏ tới nó: khung nguồn RGB24, file `.cube`, video tua, và cảnh của từng ca (đã tính sẵn ở Node
 * bằng `canhCuaCa`). Cảnh có tầng HOÀ TRỘN thì không đọc được ở đây (bộ ghép CSS không có cửa chụp trong WKWebView) —
 * trang ghi `boQua` cho ca ấy, người lái in ⊘ MỘT PHẦN.
 *
 * Nhịp: đếm rAF cả lượt + ghi lúc trang bị ẩn — màn khoá / cửa sổ bị che là WebKit không vẽ, người lái đọc «không đo
 * được» chứ không phán (§L-13).
 */
import { docCube, type CubeDaDoc, type NguonKhung, type ThongSoXemThu } from '../components/xemThuMau';
import type { MatNa } from '../core/matNa';
import type { OverlayItem } from '../types';
import { stageCaptionPng } from '../services/textRender';
import { SanKhauKhop, canvasTuRgb, tuaDungThe } from './sanKhauKhop';

/** Cảnh của một ca — hình `CanhXemThu` của `caXemThuKhop.ts` (không import file ấy: nó kéo hiệu ứng thử vào gói). */
interface Canh {
  now: number;
  thongSo: ThongSoXemThu;
  clipMatNa: MatNa | null;
  broll: Array<{ ov: OverlayItem; giayNguon: number; nho: boolean }>;
}

interface CauHinhKhop {
  w: number;
  h: number;
  khung: Record<string, { file: string; w: number; h: number }>;
  video: Record<string, string>;
  cubes: Record<string, string>;
  ca: Array<{ ten: string; canh: Canh; nen: string; broll: string[]; epTangMau?: boolean }>;
  tua: Array<{ ten: string; canh: Canh; nen: string; broll: string[]; tua: Array<{ the: string; giay: number; tu: number }> }>;
}

async function tauriCore(): Promise<typeof import('@tauri-apps/api/core')> {
  return import(/* @vite-ignore */ '@tauri-apps/api/core');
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

async function pngCua(rgb: Uint8Array, w: number, h: number): Promise<Uint8Array> {
  const c = canvasTuRgb(rgb, w, h);
  const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/png'));
  if (!blob) throw new Error('canvas không cho PNG');
  return new Uint8Array(await blob.arrayBuffer());
}

export async function chayDoXemThuKhop(): Promise<void> {
  const core = await tauriCore();
  const nop = (kq: unknown) => core.invoke('tu_kiem_ket_qua', { json: JSON.stringify(kq) });
  let nhipRaf = 0;
  let lanAn = 0;
  const demRaf = (): void => {
    nhipRaf += 1;
    if (document.visibilityState === 'hidden') lanAn += 1;
    requestAnimationFrame(demRaf);
  };
  requestAnimationFrame(demRaf);
  const t0 = performance.now();
  try {
    await danhThucCuaSo();
    const cauHinh = await core.invoke<{ fixtures: unknown }>('tu_kiem_cau_hinh');
    const ds = Array.isArray(cauHinh.fixtures) ? (cauHinh.fixtures as Array<{ nhanh?: string; path?: string }>) : [];
    const duong = ds.find((f) => f.nhanh === 'cauhinh')?.path;
    if (!duong) throw new Error('SKY_SELFTEST_FIXTURE thiếu nhánh `cauhinh`');
    const ch = (await (await fetch(core.convertFileSrc(duong))).json()) as CauHinhKhop;

    const san = new SanKhauKhop(document.body);
    if (!san.songDuoc) throw new Error('WKWebView không mở được WebGL2 (LopXemThuMau.mo trả null)');
    san.datKho(ch.w, ch.h);
    const gl = document.createElement('canvas').getContext('webgl2');
    const ext = gl?.getExtension('WEBGL_debug_renderer_info');
    const gpu = gl && ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : '?';

    const cubes = new Map<string, CubeDaDoc | null>();
    for (const [id, p] of Object.entries(ch.cubes)) {
      const c = docCube(await (await fetch(core.convertFileSrc(p))).text());
      cubes.set(id, c);
      san.napCubeBroll(id, c);
    }
    const khung = new Map<string, { khung: NguonKhung; w: number; h: number }>();
    for (const [ten, k] of Object.entries(ch.khung)) {
      const rgb = new Uint8Array(await (await fetch(core.convertFileSrc(k.file))).arrayBuffer());
      if (rgb.length !== k.w * k.h * 3) throw new Error(`khung ${ten}: ${rgb.length} byte ≠ ${k.w}×${k.h}×3`);
      khung.set(ten, { khung: canvasTuRgb(rgb, k.w, k.h), w: k.w, h: k.h });
    }
    for (const [ten, p] of Object.entries(ch.video)) {
      const v = document.createElement('video');
      v.muted = true;
      v.playsInline = true;
      v.preload = 'auto';
      /* Asset protocol là KHÁC nguồn với trang — như `VideoPlayer`, thẻ phải xin CORS thì WebGL mới đọc được khung. */
      v.crossOrigin = 'anonymous';
      v.style.cssText = 'position:fixed;left:0;top:760px;width:160px;height:90px';
      document.body.appendChild(v);
      v.src = core.convertFileSrc(p);
      await new Promise<void>((ok, thoi) => {
        v.addEventListener('loadeddata', () => ok(), { once: true });
        v.addEventListener('error', () => thoi(new Error(`<video> ${ten} không giải mã được: ${v.error?.code} ${v.error?.message ?? ''}`)), { once: true });
      });
      khung.set(ten, { khung: v, w: v.videoWidth, h: v.videoHeight });
    }

    const veMot = async (canh: Canh, nen: string, broll: string[], epTangMau = false): Promise<{ png?: string; soTang: number; loiBroll: number }> => {
      const n = khung.get(nen);
      if (!n) throw new Error(`không có khung nền ${nen}`);
      const r = san.ve({
        now: canh.now, thongSo: canh.thongSo, clipMatNa: canh.clipMatNa,
        broll: canh.broll.map((b, i) => {
          const k = khung.get(broll[i] ?? '');
          if (!k) throw new Error(`không có khung B-roll ${broll[i]}`);
          return { ov: b.ov, khung: k.khung, w: k.w, h: k.h };
        }),
      }, n.khung, n.h, cubes, epTangMau);
      if (r.soTang > 0) return { soTang: r.soTang, loiBroll: san.loiBroll };
      const rgb = san.docRgb();
      return { png: await stageCaptionPng(await pngCua(rgb, ch.w, ch.h)), soTang: 0, loiBroll: san.loiBroll };
    };

    const ca: Array<{ ten: string; png?: string; boQua?: string; loiBroll: number }> = [];
    for (const c of ch.ca) {
      const r = await veMot(c.canh, c.nen, c.broll, c.epTangMau === true);
      ca.push({ ten: c.ten, ...(r.png ? { png: r.png } : { boQua: `${r.soTang} tầng hoà trộn — bộ ghép CSS không đọc được trong WKWebView` }), loiBroll: r.loiBroll });
    }
    const tua: Array<{ ten: string; png?: string; boQua?: string; rvfc: boolean[] }> = [];
    for (const t of ch.tua) {
      const rvfc: boolean[] = [];
      for (const b of t.tua) {
        const k = khung.get(b.the);
        if (!k || !(k.khung instanceof HTMLVideoElement)) throw new Error(`không có thẻ video ${b.the}`);
        rvfc.push((await tuaDungThe(k.khung, b.giay, b.tu)).rvfc);
      }
      const r = await veMot(t.canh, t.nen, t.broll);
      tua.push({ ten: t.ten, ...(r.png ? { png: r.png } : { boQua: `${r.soTang} tầng hoà trộn` }), rvfc });
    }
    await nop({
      ok: true, gpu, ca, tua,
      nhip: { raf: nhipRaf, ms: Math.round(performance.now() - t0), lanAn, hienThi: document.visibilityState, coFocus: document.hasFocus() },
    });
  } catch (e) {
    await nop({ ok: false, loi: String(e instanceof Error ? e.message : e), nhip: { raf: nhipRaf, ms: Math.round(performance.now() - t0), lanAn } });
  }
}
