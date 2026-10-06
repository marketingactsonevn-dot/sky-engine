/**
 * GATE `check:tts:vi` (vế DOM) — menu «+» của lane Audio + hộp «Giọng đọc AI» trên `<Timeline>` THẬT (jsdom), vỏ
 * Tauri GIẢ ở `window.__TAURI_INTERNALS__` (đúng chỗ `@tauri-apps/api/core` gọi xuống). HM-AI-21, 24/09.
 *
 *   · «+» mở menu, KHÔNG mở hộp chọn file ngay; «Tệp âm thanh…» vẫn đi tới `pick_media` và đặt dải nhạc Y NHƯ
 *     TRƯỚC (fade 1 s, độ dài đo được, âm lượng 0,8, tại đầu phát) — IDENTITY của phép tách `datFileAmThanhVaoLane`.
 *   · «Giọng đọc AI…» mờ + lý do thật: bản web · không có giọng · chưa có thư mục; đủ thì bấm được.
 *   · Hộp: lời NFD ⇒ gửi Rust bản NFC; giọng tốt nhất chọn sẵn; đích = `<thư mục video>/giong-doc/giong-doc-…wav`;
 *     xong ⇒ MỘT dải mới: file Rust trả, độ dài = khung ÷ tần số, fade 0, chọn ngay, hộp đóng.
 *   · Dừng giữa chừng ⇒ `cancel_cut(cùng taskId)`, không khung lỗi, không dải. Lỗi ⇒ câu Việt, không dải.
 *
 * Đối chứng đỏ: trước mục này «+» gọi thẳng `pick_media` và không có menu ⇒ phép đầu đỏ; `GiongDocAi.tsx` không có
 * ⇒ không nạp nổi.
 */
import { moMoiTruong, bamTrai, goInput } from '../cut/dom-that';
const { win } = moMoiTruong();

type Goi = { cmd: string; args: Record<string, unknown> | undefined };
const goi: Goi[] = [];
let traLoi: (cmd: string, args: Record<string, unknown> | undefined) => Promise<unknown> = async () => null;
const voTauri = {
  invoke: (cmd: string, args?: Record<string, unknown>) => {
    goi.push({ cmd, args });
    return traLoi(cmd, args);
  },
  convertFileSrc: (p: string, proto = 'asset') => `${proto}://localhost/${encodeURIComponent(p)}`,
};
win.__TAURI_INTERNALS__ = voTauri;

/* Thẻ `<audio>` đo độ dài: jsdom không nạp media ⇒ thẻ giả trả 42 s cho mọi file. */
class AudioGia {
  duration = Number.NaN;
  preload = '';
  onloadedmetadata: (() => void) | null = null;
  onerror: (() => void) | null = null;
  set src(v: string) {
    if (!v) return;
    setTimeout(() => {
      this.duration = 42;
      this.onloadedmetadata?.();
    }, 0);
  }
}
(globalThis as unknown as { Audio: unknown }).Audio = AudioGia;
win.Audio = AudioGia;

let dem = 0;
const hong: string[] = [];
function check(ten: string, ok: boolean, chiTiet = ''): void {
  dem += 1;
  console.log(`  ${ok ? '✓' : '✗'} ${ten}${ok ? '' : ` — ${chiTiet}`}`);
  if (!ok) hong.push(ten);
}

const React = await import('react');
const { act } = React;
const { createRoot } = await import('react-dom/client');
const { useStore } = await import('../../src/cut/store/useStore');
const { Timeline } = await import('../../src/cut/components/Timeline/Timeline');
const { quenGiongMay } = await import('../../src/cut/engine/giongDoc');
const { tenFileGiongDoc } = await import('../../src/cut/core/giongDoc');

const doc = win.document as Document;
const nghi = (ms: number) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });

const GIONG = {
  hoTro: true,
  giong: [
    { id: 'com.apple.voice.compact.vi-VN.Linh', ten: 'Linh', ngonNgu: 'vi-VN', chatLuong: 1 },
    { id: 'com.apple.ttsbundle.gryphon-neural_vi-VN-A_vi-VN_premium', ten: 'Voice 1', ngonNgu: 'vi-VN', chatLuong: 2 },
  ],
};
let danhSach: unknown = GIONG;
let tao: (args: Record<string, unknown>) => Promise<unknown> = async (a) => ({ duong: a.dich, khung: 144_000, tanSo: 48_000 });
let chonFile: unknown = null;
traLoi = async (cmd, args) => {
  if (cmd === 'giong_doc_danh_sach') return danhSach;
  if (cmd === 'giong_doc_tao') return tao(args ?? {});
  if (cmd === 'pick_media') return chonFile;
  return null;
};

const st = useStore.getState();
st.clearAll();
st.setSourceRef({ path: '/tmp/buoi-24-09/C0001.MP4', name: 'C0001.MP4', sizeBytes: 1 });
st.loadSourceClip('C0001.MP4', 100);
st.setCurrentTime(12.5);

const host = doc.createElement('div');
doc.body.appendChild(host);
const root = createRoot(host);
await act(async () => {
  root.render(React.createElement(React.StrictMode, null, React.createElement(Timeline)));
});

const q = <T extends Element>(s: string) => doc.querySelector(s) as T | null;
const nutCong = () => q<HTMLButtonElement>('[data-them-am]');
const mucGiong = () => q<HTMLButtonElement>('[data-giong-doc-ly-do]');
const hop = () => q<HTMLElement>('[data-giong-doc-hop]');
const soLan = (cmd: string) => goi.filter((g) => g.cmd === cmd).length;
const moMenu = async () => {
  await act(async () => { bamTrai(win, nutCong()!); });
  await nghi(20);
};

console.log('— menu «+» của lane Audio');
check('có nút «+» của lane Audio', Boolean(nutCong()));
goi.length = 0;
await moMenu();
check('bấm «+» mở MENU, không mở hộp chọn file', Boolean(q('[data-them-am-file]')) && soLan('pick_media') === 0, goi.map((g) => g.cmd).join());
check('menu có «Giọng đọc AI…» và nó hỏi giọng của máy', Boolean(mucGiong()) && soLan('giong_doc_danh_sach') === 1);
check('đủ giọng + có video ⇒ bấm được (không lý do)', mucGiong()?.getAttribute('data-giong-doc-ly-do') === '' && !mucGiong()?.disabled, mucGiong()?.getAttribute('data-giong-doc-ly-do') ?? 'không có mục');

chonFile = { path: '/tmp/nhac.mp3', name: 'nhac.mp3', sizeBytes: 1 };
const truocNhac = useStore.getState().musicTracks.length;
await act(async () => { bamTrai(win, q('[data-them-am-file]')!); });
await nghi(40);
const nhac = useStore.getState().musicTracks.at(-1);
check('«Tệp âm thanh…» ⇒ pick_media, menu đóng', soLan('pick_media') === 1 && !q('[data-them-am-file]'));
check('dải nhạc đặt Y NHƯ TRƯỚC (fade 1 s · 42 s đo được · 0,8 · tại đầu phát · tên file)',
  useStore.getState().musicTracks.length === truocNhac + 1 && !!nhac &&
  nhac.title === 'nhac.mp3' && nhac.sourcePath === '/tmp/nhac.mp3' && nhac.audioUrl === voTauri.convertFileSrc('/tmp/nhac.mp3') &&
  nhac.duration === 42 && nhac.sourceDurationSec === 42 && nhac.sourceOffsetSec === 0 && nhac.startTime === 12.5 &&
  nhac.volume === 0.8 && nhac.isMuted === false && nhac.fadeInSec === 1 && nhac.fadeOutSec === 1,
  JSON.stringify(nhac));

console.log('— hộp «Giọng đọc AI»');
await moMenu();
await act(async () => { bamTrai(win, mucGiong()!); });
await nghi(30);
check('mở hộp, menu đóng, hộp HỎI LẠI giọng (Boss có thể vừa thêm giọng)', Boolean(hop()) && !mucGiong() && soLan('giong_doc_danh_sach') === 2, String(soLan('giong_doc_danh_sach')));
const nutTao = () => q<HTMLButtonElement>('[data-giong-doc-tao]');
const oLoi = () => q<HTMLTextAreaElement>('#giong-doc-loi');
const oGiong = () => q<HTMLSelectElement>('#giong-doc-giong');
check('lời rỗng ⇒ nút Tạo mờ', Boolean(nutTao()?.disabled));
check('giọng «nâng cao» chọn sẵn', oGiong()?.value === GIONG.giong[1].id, oGiong()?.value);
const loiNfc = 'Một ngày Đà Lạt, chỉ có hai người.';
await act(async () => { goInput(win, oLoi()!, `  ${loiNfc.normalize('NFD')}  `); });
check('có lời ⇒ nút Tạo sáng', nutTao()?.disabled === false);
const truoc = useStore.getState().musicTracks.length;
goi.length = 0;
await act(async () => { bamTrai(win, nutTao()!); });
await nghi(30);
const g = goi.find((x) => x.cmd === 'giong_doc_tao')?.args ?? {};
const dichMong = `/tmp/buoi-24-09/giong-doc/${tenFileGiongDoc({ loi: loiNfc, giongId: GIONG.giong[1].id, tocDo: 1 })}`;
check('Rust nhận lời NFC đã gọt', g.loi === loiNfc, JSON.stringify(g.loi));
check('… giọng tốt nhất, tốc độ 1', g.giong === GIONG.giong[1].id && g.tocDo === 1, JSON.stringify(g));
check('… đích = <thư mục video>/giong-doc/<tên băm lời>', g.dich === dichMong, `${String(g.dich)} vs ${dichMong}`);
const moi = useStore.getState().musicTracks.at(-1);
check('xong ⇒ đúng MỘT dải mới, hộp đóng', useStore.getState().musicTracks.length === truoc + 1 && !hop());
check('dải mới: file Rust trả + URL asset + 3 s = 144 000 ÷ 48 000',
  !!moi && moi.sourcePath === dichMong && moi.audioUrl === voTauri.convertFileSrc(dichMong) && moi.duration === 3 && moi.sourceDurationSec === 3,
  JSON.stringify(moi));
check('dải lời KHÔNG fade (fade-in 1 s sẽ đè chữ đầu)', moi?.fadeInSec === 0 && moi?.fadeOutSec === 0, `${moi?.fadeInSec}/${moi?.fadeOutSec}`);
check('dải lời tại đầu phát, âm lượng như dải nhạc, được chọn ngay', moi?.startTime === 12.5 && moi?.volume === 0.8 && useStore.getState().selectedMusicTrackId === moi?.id);
check('tên dải = «Giọng đọc · <vài chữ đầu>»', moi?.title === `Giọng đọc · ${loiNfc}`, moi?.title);

console.log('— dừng giữa chừng / lỗi');
let nhaRa: ((v: unknown) => void) | null = null;
let tuChoi: ((e: unknown) => void) | null = null;
tao = () => new Promise((ok, thoi) => { nhaRa = ok; tuChoi = thoi; });
await moMenu();
await act(async () => { bamTrai(win, mucGiong()!); });
await nghi(20);
await act(async () => { goInput(win, oLoi()!, 'Xin chào'); });
const truocDung = useStore.getState().musicTracks.length;
goi.length = 0;
await act(async () => { bamTrai(win, nutTao()!); });
await nghi(10);
const taskId = goi.find((x) => x.cmd === 'giong_doc_tao')?.args?.taskId;
const nutDung = [...doc.querySelectorAll('[data-giong-doc-hop] button')].find((b) => b.textContent === 'Dừng') as HTMLButtonElement | undefined;
check('đang tạo ⇒ nút «Dừng» + lời khoá', Boolean(nutDung) && oLoi()?.disabled === true);
await act(async () => { bamTrai(win, nutDung!); });
await nghi(10);
const huy = goi.find((x) => x.cmd === 'cancel_cut');
check('Dừng ⇒ cancel_cut CÙNG taskId', !!huy && huy.args?.taskId === taskId && typeof taskId === 'string', JSON.stringify(huy));
await act(async () => { tuChoi?.('Cancelled'); });
await nghi(10);
check('«Cancelled» ⇒ không khung lỗi, hộp còn mở với lời cũ, không dải', !q('[data-giong-doc-hop] [role="alert"]') && !doc.body.textContent?.includes('Không tạo được') && Boolean(hop()) && oLoi()?.value === 'Xin chào' && useStore.getState().musicTracks.length === truocDung);
void nhaRa;

tao = async () => { throw 'khong-co-giong'; };
await act(async () => { bamTrai(win, nutTao()!); });
await nghi(20);
check('lỗi ⇒ câu Việt tại chỗ, không dải', (hop()?.textContent ?? '').includes('Giọng này không còn trên máy Mac') && useStore.getState().musicTracks.length === truocDung, hop()?.textContent?.slice(0, 200));
const nutHuy = [...doc.querySelectorAll('[data-giong-doc-hop] button')].find((b) => b.textContent === 'Huỷ') as HTMLButtonElement | undefined;
await act(async () => { bamTrai(win, nutHuy!); });
await nghi(10);
check('Huỷ (lúc rảnh) đóng hộp', !hop());

console.log('— lý do khi chưa bấm được');
const lyDoMenu = async () => {
  quenGiongMay();
  await moMenu();
  const l = mucGiong()?.getAttribute('data-giong-doc-ly-do') ?? 'không có mục';
  const mo = mucGiong()?.disabled;
  await act(async () => { doc.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
  await nghi(10);
  return { l, mo };
};
danhSach = { hoTro: true, giong: [] };
let r = await lyDoMenu();
check('Mac không có giọng Việt ⇒ «khong-co-giong», mờ', r.l === 'khong-co-giong' && r.mo === true, JSON.stringify(r));
danhSach = GIONG;
useStore.setState({ sourceRef: null, outputDir: '', cutSettings: { ...useStore.getState().cutSettings, outputDir: '' } } as never);
r = await lyDoMenu();
check('không video, không thư mục xuất ⇒ «chua-co-thu-muc»', r.l === 'chua-co-thu-muc' && r.mo === true, JSON.stringify(r));
useStore.getState().setCutSettings({ outputDir: '/out/clips' });
r = await lyDoMenu();
check('có thư mục xuất ⇒ bấm được', r.l === '' && r.mo === false, JSON.stringify(r));
delete win.__TAURI_INTERNALS__;
goi.length = 0;
r = await lyDoMenu();
check('bản web ⇒ «ban-web», mờ, KHÔNG gọi IPC', r.l === 'ban-web' && r.mo === true && soLan('giong_doc_danh_sach') === 0, JSON.stringify(r));
win.__TAURI_INTERNALS__ = voTauri;

await act(async () => root.unmount());
host.remove();

console.log(`\n${hong.length === 0 ? '✓' : '✗'} check:tts:vi (DOM): ${dem - hong.length}/${dem} phép xanh`);
if (hong.length) {
  for (const h of hong) console.log(`  ✗ ${h}`);
  process.exit(1);
}
process.exit(0);
