/**
 * GATE `check:ai:goiy` (TAY-A24, 26/09) — «Thay vùng tô», ca xoá vật: KHÔNG câu lệnh ngầm, chỉ preset THẤY ĐƯỢC.
 *
 *   GY-01  Ô câu lệnh trống ⇒ nút Sinh khoá và bấm cũng KHÔNG có lượt `sdcpp_sinh_anh` nào (không ai điền hộ
 *          «plain background» sau lưng).
 *   GY-02  Preset «Xoá vật: gợi ý câu lệnh» chỉ có ở chế độ «Thay vùng tô» và ĐIỀN câu vào chính ô người dùng thấy.
 *   GY-03  Người dùng sửa câu ⇒ thân lệnh `sdcpp_sinh_anh` mang ĐÚNG chữ trong ô, từng ký tự — không thêm, không bớt.
 * Dựng `SinhAnhGroup` THẬT dưới StrictMode trong jsdom; cửa Tauri là vật giả GHI SỔ (`window.__TAURI_INTERNALS__`),
 * canvas/Image giả chỉ để đường chuẩn bị ảnh chạy tới lệnh — gate không đo pixel (việc của `check:sdcpp:day`).
 * Không chạy model nào.
 */
import { moMoiTruong, bamTrai } from '../cut/dom-that';

const { win } = moMoiTruong();
const g: any = globalThis;
g.IS_REACT_ACT_ENVIRONMENT = true;
g.window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
g.matchMedia = g.window.matchMedia;
class RO { observe() {} unobserve() {} disconnect() {} }
g.window.ResizeObserver = RO; g.ResizeObserver = RO;
g.localStorage = g.window.localStorage;
g.fetch = async () => ({ ok: true, status: 200, json: async () => ({}), blob: async () => new Blob([new Uint8Array([0])]), headers: { get: () => null } });
g.window.fetch = g.fetch;
g.URL.createObjectURL = () => 'blob:goiy/1';
g.URL.revokeObjectURL = () => {};
win.URL.createObjectURL = g.URL.createObjectURL;
win.URL.revokeObjectURL = g.URL.revokeObjectURL;
/* Canvas/Image giả tối thiểu (khuôn `check-image-input.ts`): đủ để `prepareImageInput` chạy tới lệnh sinh. */
class AnhGia { naturalWidth = 256; naturalHeight = 256; src = ''; async decode() {} }
g.Image = AnhGia; win.Image = AnhGia;
g.ImageData = class { constructor(public data: Uint8ClampedArray, public width: number, public height: number) {} };
win.HTMLCanvasElement.prototype.getContext = function () {
  return { drawImage() {}, putImageData() {}, getImageData: (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4).fill(50) }) };
};
win.HTMLCanvasElement.prototype.toBlob = function (cb: (b: Blob) => void) { cb(new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' })); };

/* ── CỬA TAURI GIẢ, GHI SỔ ── */
const soLenh: { lenh: string; args: any }[] = [];
win.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener() {} };
win.__TAURI_INTERNALS__ = {
  transformCallback: () => 1, unregisterCallback() {}, convertFileSrc: (p: string) => `asset:${p}`,
  async invoke(lenh: string, args: any) {
    soLenh.push({ lenh, args });
    if (lenh === 'sdcpp_kho_san_sang') return { san_sang: true, co_engine: true, thieu: [], kho: '/tmp/kho' };
    if (lenh === 'plugin:event|listen') return 1;
    if (lenh === 'sdcpp_stage_png') return `/tmp/goiy/stage-${soLenh.length}.png`;
    if (lenh === 'sdcpp_sinh_anh') return '/tmp/goiy/raw.png';
    return null;
  },
};

let passed = 0;
let failed = 0;
function check(name: string, ok: boolean, detail = ''): void {
  if (ok) passed += 1; else failed += 1;
  console.log(`  ${ok ? '✓' : '✗'} ${name}${detail ? ' — ' + detail : ''}`);
}
const nghi = () => new Promise((r) => setTimeout(r, 0));
async function cho(dk: () => boolean, lan = 2000): Promise<boolean> {
  for (let i = 0; i < lan; i += 1) { if (dk()) return true; await nghi(); }
  return dk();
}

export async function main() {
  const React = (await import('react')).default;
  const { act } = await import('react');
  const { createRoot } = await import('react-dom/client');
  const { SinhAnhGroup } = await import('../../src/components/panels/AiPanel');
  const { translate, getLang } = await import('../../src/lib/i18n');
  const { datNet, AI_ERASE_GROUP } = await import('../../src/lib/aiErase');
  const t = (s: string, v?: Record<string, string | number>) => translate(getLang(), s, v);

  console.log('\n══ GATE CÂU LỆNH XOÁ VẬT THẤY ĐƯỢC — check:ai:goiy (TAY-A24) ══');
  datNet([{ group: AI_ERASE_GROUP, radius: 0.2, points: [0.5, 0.5], erase: false, enabled: true } as any]);
  const port: any = {
    photoPath: '/tmp/goiy/a.jpg', photoName: 'a.jpg', width: 256, height: 256, thumbUrl: null, holding: false,
    onHold() {}, onImageFullFrame() {}, captureImageInput: () => async () => new Blob([new Uint8Array([0])]),
    radius: 0.05, onRadius() {}, radiusMin: 0.01, radiusMax: 0.3, onKept() {},
  };
  const host = win.document.createElement('div');
  win.document.body.appendChild(host);
  const root = createRoot(host);
  await act(async () => {
    root.render(React.createElement(React.StrictMode, null, React.createElement(SinhAnhGroup as any, { t, port })));
  });
  const o = () => host.querySelector('#sky-sinh-prompt') as HTMLTextAreaElement;
  // Tiêu đề nhóm cũng là một nút «Sinh ảnh» (bấm là GẬP nhóm) — nút Sinh là nút CUỐI mang chữ ấy.
  const nutSinh = () => [...host.querySelectorAll('button')].filter((b) => b.textContent?.startsWith(t('Generate Image'))).pop() as HTMLButtonElement;
  const nutGoiY = () => [...host.querySelectorAll('button')].find((b) => b.textContent === t('Remove object: suggest a prompt')) as HTMLButtonElement | undefined;
  await cho(() => soLenh.some((x) => x.lenh === 'sdcpp_kho_san_sang'));
  await act(async () => { await nghi(); });

  check('GY-02 · chế độ Văn bản → ảnh: KHÔNG có preset xoá vật', !nutGoiY());
  const chon = host.querySelector('select') as HTMLSelectElement;
  await act(async () => { chon.value = 'masked'; chon.dispatchEvent(new win.Event('change', { bubbles: true })); });

  check('GY-01 · «Thay vùng tô», ô trống ⇒ ô trống thật (không câu mặc định nào điền sẵn)', o().value === '', JSON.stringify(o().value));
  check('GY-01 · ô trống ⇒ nút Sinh khoá', nutSinh()?.disabled === true);
  await act(async () => { nutSinh().click(); await nghi(); });
  check('GY-01 · bấm Sinh khi ô trống ⇒ KHÔNG có lượt sdcpp_sinh_anh', !soLenh.some((x) => x.lenh === 'sdcpp_sinh_anh'));

  check('GY-02 · «Thay vùng tô» có preset xoá vật', !!nutGoiY());
  await act(async () => { bamTrai(win, nutGoiY()!); });
  const goiY = o().value;
  check('GY-02 · preset ĐIỀN câu vào chính ô (thấy được, không rỗng)', goiY.trim().length > 0, JSON.stringify(goiY));

  const suaThanh = `${goiY}, warm light`;
  const datGiaTri = Object.getOwnPropertyDescriptor(win.HTMLTextAreaElement.prototype, 'value')!.set!;
  await act(async () => { datGiaTri.call(o(), suaThanh); o().dispatchEvent(new win.Event('input', { bubbles: true })); });
  check('GY-03 · câu sửa được — ô giữ đúng chữ người dùng gõ', o().value === suaThanh);
  check('GY-03 · ô có chữ ⇒ nút Sinh mở', nutSinh()?.disabled === false);
  await act(async () => { bamTrai(win, nutSinh()); });
  await cho(() => soLenh.some((x) => x.lenh === 'sdcpp_sinh_anh'));
  const lenh = soLenh.filter((x) => x.lenh === 'sdcpp_sinh_anh');
  check('GY-03 · đúng MỘT lượt sinh', lenh.length === 1, `${lenh.length}`);
  check('GY-03 · thân lệnh mang ĐÚNG chữ trong ô, từng ký tự', lenh[0]?.args?.prompt === o().value,
    `${JSON.stringify(lenh[0]?.args?.prompt)} vs ô ${JSON.stringify(o().value)}`);
  const thua = soLenh.filter((x) => x.lenh !== 'sdcpp_sinh_anh' && JSON.stringify(x.args ?? {}).includes('background'));
  check('GY-03 · không lệnh nào khác mang chữ nền nào', thua.length === 0, thua.map((x) => x.lenh).join(', '));

  await act(async () => { root.unmount(); });
  console.log(`\n${passed} qua · ${failed} trượt`);
  if (failed) throw new Error(`check:ai:goiy — ${failed} phép trượt`);
}
