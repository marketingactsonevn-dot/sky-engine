/**
 * MÁY ĐO CHỮ GIẢI THÍCH THƯỜNG TRỰC — bước (1) của vấn đề 10.
 *
 * Không sửa gì. Chỉ mount 8 màn THẬT rồi đếm ký tự văn xuôi giải thích đang hiện thường trực,
 * để biết chỗ nào nặng nhất trước khi đụng vào một dòng nào.
 *
 * ĐỊNH NGHĨA «chữ giải thích»: một nút văn bản nằm trong phần tử mang token văn xuôi phụ của app
 * (`text-caption`) hoặc trong thân một <Callout>, VÀ dài ≥ 25 ký tự có dấu cách — tức là một CÂU,
 * không phải một nhãn («Quality»), một giá trị («1920×1080») hay một trạng thái («Đang chạy»).
 * Đo trên DOM ĐÃ MOUNT chứ không trên mã nguồn: «chữ có trong mã» ≠ «người dùng thấy được».
 *
 * Chạy: node scripts/retouch/run-vite.mjs scripts/retouch/do-chu-thuong-truc.ts
 */
import { moMoiTruong } from '../cut/dom-that';
const { win } = moMoiTruong();
const g: any = globalThis;
g.IS_REACT_ACT_ENVIRONMENT = true;
g.window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
g.matchMedia = g.window.matchMedia;
g.window.requestAnimationFrame = (cb: any) => setTimeout(() => cb(performance.now()), 0);
g.window.cancelAnimationFrame = (id: any) => clearTimeout(id);
g.requestAnimationFrame = g.window.requestAnimationFrame;
g.cancelAnimationFrame = g.window.cancelAnimationFrame;
class RO { observe() {} unobserve() {} disconnect() {} }
g.window.ResizeObserver = RO; g.ResizeObserver = RO;
class IO { observe() {} unobserve() {} disconnect() {} }
g.window.IntersectionObserver = IO; g.IntersectionObserver = IO;
g.window.scrollTo = () => {};
g.window.HTMLCanvasElement.prototype.getContext = () => null;
g.localStorage = g.window.localStorage;
g.Image = g.window.Image;
g.URL.createObjectURL = () => 'blob:do';
g.URL.revokeObjectURL = () => {};
g.fetch = async (url: string) => ({
  ok: true, status: 200, statusText: 'OK', headers: { get: () => null },
  blob: async () => ({ size: 0, type: 'image/jpeg' }),
  json: async () => (String(url).includes('/presets') ? { presets: [], dir: '/tmp' } : {}),
  text: async () => '', arrayBuffer: async () => new ArrayBuffer(0), body: null, url: String(url),
});
g.window.fetch = g.fetch;

/** Một đoạn văn xuôi đã đo được. */
interface Doan { chu: string; noi: string }

/** Phần tử này có phải thân một Callout không (token hộp tint của Callout.tsx)? */
function trongCallout(el: Element | null): boolean {
  for (let n = el; n; n = n.parentElement) {
    const cls = typeof (n as any).className === 'string' ? (n as any).className : '';
    if (/rounded-card/.test(cls) && /bg-(?:sunken|brand-tint|warn-tint|danger-tint)/.test(cls)) return true;
  }
  return false;
}

/** Token văn xuôi gần nhất bọc quanh nút văn bản — dùng để BIẾT đoạn ấy sống bằng class nào. */
function tokenChu(el: Element | null): string {
  for (let n = el; n; n = n.parentElement) {
    const cls = typeof (n as any).className === 'string' ? (n as any).className : '';
    const m = cls.match(/(?:^|\s)(text-caption|text-body-md|text-body|text-label|text-mono-sm)(?:\s|$)/);
    if (m) return m[1];
  }
  return 'khong-token';
}

/** Quét mọi nút văn bản của một cây, giữ lại những đoạn ĐÚNG là văn xuôi giải thích. */
export function quetVanXuoi(root: Element): Doan[] {
  const ra: Doan[] = [];
  const thay = new Set<string>();
  const walker = (root.ownerDocument as any).createTreeWalker(root, 4 /* SHOW_TEXT */);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const chu = String(n.textContent ?? '').trim();
    if (chu.length < 25 || !chu.includes(' ')) continue;
    const cha = n.parentElement as Element | null;
    /* Chữ trong nút bấm là NHÃN HÀNH ĐỘNG, không phải giải thích — bỏ qua. */
    if (cha?.closest('button, [role="button"], a')) continue;
    const nguon = trongCallout(cha) ? 'callout' : tokenChu(cha);
    if (thay.has(chu)) continue;
    thay.add(chu);
    ra.push({ chu, noi: nguon });
  }
  return ra;
}

const tongKy = (ds: Doan[]) => ds.reduce((s, d) => s + d.chu.length, 0);

export async function main() {
  const React = await import('react');
  const { act } = React as any;
  const { createRoot } = await import('react-dom/client');
  const { useStore } = await import('../../src/store/useStore');
  const { App } = await import('../../src/App');

  const host: HTMLElement = win.document.createElement('div');
  win.document.body.appendChild(host);
  const root = createRoot(host);
  await act(async () => { root.render(React.createElement(App)); });
  const st = () => useStore.getState() as any;

  const bang: { man: string; soDoan: number; soKy: number; doan: Doan[] }[] = [];

  /* Gom nhiều lượt quét vào MỘT dòng bảng, khử trùng theo chữ — một màn có nhiều tab/section
     thì tổng của màn là hợp của mọi tab, không phải của riêng tab đang mở. */
  const gom = (man: string, mang: Doan[][]) => {
    const thay = new Map<string, Doan>();
    for (const ds of mang) for (const d of ds) if (!thay.has(d.chu)) thay.set(d.chu, d);
    const doan = [...thay.values()];
    bang.push({ man, soDoan: doan.length, soKy: tongKy(doan), doan });
  };
  const quet = () => quetVanXuoi(win.document.body);

  /* ── RETOUCH: có ảnh, đi qua cả 9 section của rail ─────────────────────────────────────── */
  st().setWorkspace('retouch');
  st().setControlCenterOpen(false);
  await act(async () => {});
  st().addPhotos(['/tmp/do/IMG_0001.JPG', '/tmp/do/IMG_0002.JPG']);
  await act(async () => {});
  st().selectPhoto(st().photoIds[0]);
  await act(async () => {});
  {
    const luot: Doan[][] = [];
    for (const sec of ['color', 'portrait', 'makeup', 'reshape', 'lut', 'bg', 'crop', 'design', 'ai'] as const) {
      st().setSection(sec);
      await act(async () => {});
      luot.push(quet());
    }
    gom('WORKSPACE retouch (9 section)', luot);
  }

  for (const ws of ['cut', 'download', 'minimax'] as const) {
    st().setWorkspace(ws);
    st().setControlCenterOpen(false);
    await act(async () => {});
    gom(`WORKSPACE ${ws}`, [quet()]);
  }

  for (const ws of ['retouch', 'cut', 'download', 'minimax'] as const) {
    st().setWorkspace(ws);
    await act(async () => {});
    st().setControlCenterOpen(true);
    await act(async () => {});
    gom(`CONFIG HUB ${ws}`, [quet()]);
    st().setControlCenterOpen(false);
    await act(async () => {});
  }

  console.log('\n══ BẢNG KÝ TỰ CHỮ GIẢI THÍCH THƯỜNG TRỰC ══');
  for (const r of bang) console.log(`${String(r.soKy).padStart(6)} ký · ${String(r.soDoan).padStart(3)} đoạn · ${r.man}`);
  console.log(`${String(bang.reduce((s, r) => s + r.soKy, 0)).padStart(6)} ký · TỔNG (có trùng giữa các màn)`);

  console.log('\n══ CHI TIẾT ══');
  for (const r of bang) {
    if (!r.doan.length) continue;
    console.log(`\n── ${r.man} (${r.soKy} ký) ──`);
    for (const d of r.doan.sort((a, b) => b.chu.length - a.chu.length)) {
      console.log(`  [${String(d.chu.length).padStart(3)}·${d.noi}] ${d.chu.slice(0, 150)}`);
    }
  }
}
