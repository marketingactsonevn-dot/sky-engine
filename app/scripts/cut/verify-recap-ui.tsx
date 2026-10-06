/**
 * CỔNG: RECAP TRONG HỘP «BIẾN ẢNH THÀNH CLIP» TRÊN DOM THẬT (HM-AI-06) — nửa giao diện của
 * `check:cut:recap`. Nạp `HopClipAnh` qua vite (khuôn `verify-anh-clip-ui.tsx`), tiếng Việt bật, rồi soi:
 *   · IDENTITY: thả ≥ 2 ảnh ⇒ có hàng «Cách dựng» nhưng MẶC ĐỊNH «Từng clip» — nút «Tạo n clip», ô Độ dài
 *     như bản trước; thả MỘT ảnh ⇒ không có hàng ấy (đối chứng);
 *   · đổi sang «Recap theo nhạc» ⇒ tiêu đề đổi, Độ dài biến mất (độ dài suy từ nhịp), ba ô recap với mặc
 *     định Giờ chụp · Tự động · Xen kẽ, nút «Dựng recap» TẮT kèm lý do «Chọn bài nhạc trước.»;
 *   · chọn bài khi engine không trả lời và CHƯA gõ BPM ⇒ một câu nói đúng lý do, nút vẫn tắt;
 *   · có BPM gõ tay ở Config Hub (tham số highlight — cùng một bộ số) ⇒ lưới đều, chân hộp nói trước số ảnh ·
 *     nhịp mỗi ảnh · giây, nút bật; đổi «Nhịp mỗi ảnh» = 8 ⇒ ảnh thừa được báo trước;
 *   · bấm «Dựng recap» trên bản KHÔNG phải bản cài ⇒ ĐÚNG MỘT câu lỗi, không nguồn nào được thêm.
 *
 * Chạy: npx tsx scripts/cut/verify-recap-ui.tsx (nằm trong npm run check:cut:recap)
 */
import { moMoiTruong } from './dom-that';
const { win } = moMoiTruong();

import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

let dem = 0;
const hong: string[] = [];
function check(ten: string, ok: boolean, chiTiet = ''): void {
  dem += 1;
  console.log(`  ${ok ? '✓' : '✗'} ${ten}${ok ? '' : ` — ${chiTiet}`}`);
  if (!ok) hong.push(ten);
}

/* Web Audio giả: «giải mã» ra 30 giây im lặng ở tần số phân tích — đủ để biết bài dài bao nhiêu, còn
   engine (không có trong gate) từ chối dò nhịp ⇒ đi đúng đường lùi BPM gõ tay. */
win.OfflineAudioContext = class {
  constructor(_c: number, _l: number, public sampleRate: number) {}
  async decodeAudioData() {
    const n = 30 * this.sampleRate;
    return { numberOfChannels: 1, length: n, sampleRate: this.sampleRate, getChannelData: () => new Float32Array(n) };
  }
};

const { createServer } = await import('vite');
const vite = await createServer({
  configFile: false,
  root: APP,
  logLevel: 'error',
  appType: 'custom',
  cacheDir: mkdtempSync(join(tmpdir(), 'sky-recap-ui-vite-')),
  server: { middlewareMode: true, hmr: false },
  define: { __APP_VERSION__: '"0.0.0"' },
});
try {
  const React = await import('react');
  const { act } = React;
  const { createRoot } = await import('react-dom/client');
  const i18n = await vite.ssrLoadModule('/src/lib/i18n.ts');
  i18n.setLang('vi');
  const { useStore } = await vite.ssrLoadModule('/src/cut/store/useStore.ts');
  const { useStore: useHostStore } = await vite.ssrLoadModule('/src/store/useStore.ts');
  const { HopClipAnh } = await vite.ssrLoadModule('/src/cut/components/HopClipAnh.tsx');
  const { engine } = await vite.ssrLoadModule('/src/cut/engine/index.ts');
  const hl = await vite.ssrLoadModule('/src/cut/services/highlightSettings.ts');

  const doc = win.document as Document;
  const nut = (chu: string) =>
    [...doc.querySelectorAll('button')].find((b) => (b.textContent ?? '').trim() === chu) as HTMLButtonElement | undefined;
  const hopChu = () => doc.querySelector('[role="dialog"]')?.textContent ?? '';
  const chan = () => doc.querySelector('[data-recap-tomtat]')?.textContent ?? '';
  const doi = async (ms = 40) => { await act(async () => { await new Promise((r) => setTimeout(r, ms)); }); };

  engine.pickMedia = async () => ({ name: 'bai-cuoi.mp3', url: 'data:audio/mpeg;base64,AAAA', sizeBytes: 3 });

  const mo = async (anh: string[]) => {
    useStore.setState({ previewFraming: '9:16', sources: [], segments: [], musicTracks: [], undoStack: [], redoStack: [] });
    const host = doc.createElement('div');
    doc.body.appendChild(host);
    const root = createRoot(host);
    const dong = { n: 0 };
    await act(async () => {
      root.render(React.createElement(HopClipAnh, { anh, onDong: () => { dong.n += 1; }, napNguon: async () => {} }));
    });
    return { root, host, dong, xong: async () => { await act(async () => root.unmount()); host.remove(); } };
  };

  console.log('\n─── U · IDENTITY: mặc định vẫn là «Từng clip»');
  {
    const h = await mo(['/a/1.jpg', '/a/2.jpg', '/a/3.jpg']);
    check('thả 3 ảnh ⇒ có hàng «Cách dựng» (Từng clip · Recap theo nhạc)', hopChu().includes('Cách dựng') && !!nut('Từng clip') && !!nut('Recap theo nhạc'));
    check('mặc định «Từng clip»: nút «Tạo 3 clip», ô Độ dài, tiêu đề cũ', nut('Từng clip')?.getAttribute('aria-pressed') === 'true'
      && !!nut('Tạo 3 clip') && !!doc.getElementById('clip-anh-giay') && hopChu().includes('Biến ảnh thành clip'));
    check('chưa có ô nào của recap', !doc.querySelector('[data-recap-nhac]') && !nut('Dựng recap'));
    await h.xong();
    const m = await mo(['/a/1.jpg']);
    check('đối chứng: thả MỘT ảnh ⇒ không có hàng «Cách dựng»', !nut('Recap theo nhạc') && !!nut('Tạo 1 clip'));
    await m.xong();
  }

  console.log('\n─── V · chế độ recap');
  {
    hl.ghiThamSoHighlight({ ...hl.THAM_SO_HIGHLIGHT_MAC_DINH, bpmTay: 0 });
    const h = await mo(['/a/1.jpg', '/a/2.jpg', '/a/3.jpg', '/a/4.jpg', '/a/5.jpg', '/a/6.jpg']);
    await act(async () => { nut('Recap theo nhạc')?.click(); });
    check('tiêu đề «Recap ảnh theo nhạc», câu giải thích mới', hopChu().includes('Recap ảnh theo nhạc') && hopChu().includes('cắt đúng nhịp bài nhạc'));
    check('ô Độ dài biến mất (độ dài suy từ nhịp)', !doc.getElementById('clip-anh-giay'));
    check('mặc định Giờ chụp · Tự động · Xen kẽ', nut('Giờ chụp')?.getAttribute('aria-pressed') === 'true'
      && nut('Tự động')?.getAttribute('aria-pressed') === 'true' && nut('Xen kẽ')?.getAttribute('aria-pressed') === 'true');
    const dung = () => nut('Dựng recap');
    check('«Dựng recap» TẮT khi chưa có bài, lý do «Chọn bài nhạc trước.»', !!dung()?.disabled && dung()?.title === 'Chọn bài nhạc trước.', dung()?.title);
    check('hàng nhạc: «Chưa chọn bài» + nút «Chọn bài…»', hopChu().includes('Chưa chọn bài') && !!nut('Chọn bài…'));

    await act(async () => { nut('Chọn bài…')?.click(); });
    await doi(80);
    check('engine không trả lời + chưa gõ BPM ⇒ nói đúng lý do + lối ra (gõ BPM ở Config Hub)', hopChu().includes('Engine không trả lời nên không dò được nhịp')
      && hopChu().includes('Hoặc gõ BPM ở Config Hub'),
      hopChu().slice(0, 400));
    check('… nút vẫn tắt', !!dung()?.disabled);

    hl.ghiThamSoHighlight({ ...hl.THAM_SO_HIGHLIGHT_MAC_DINH, bpmTay: 120 });
    await act(async () => { nut('Đổi…')?.click(); });
    await doi(80);
    check('có BPM gõ tay ⇒ hàng nhạc nói «BPM gõ tay ở Config Hub: 120»', hopChu().includes('BPM gõ tay ở Config Hub: 120'), hopChu().slice(0, 300));
    // 30 s ở 120 BPM, lưới tay pha 0: nhịp mạnh ĐẦU trùng giây 0 ⇒ b0 = 0, nhịp thật cuối 29,5 s ⇒ 59 khoảng nhịp
    // ⇒ 6 ảnh × 8 (trần) = 48 nhịp ⇒ hết ở 24,0 s.
    check('chân hộp nói trước: «6 ảnh · 8 nhịp mỗi ảnh · 24,0 giây · 1080×1920»', chan().includes('6 ảnh · 8 nhịp mỗi ảnh · 24,0 giây') && chan().includes('1080×1920'), chan());
    check('«Dựng recap» bật', !!dung() && !dung()!.disabled);
    await act(async () => { nut('2')?.click(); });
    check('đổi Nhịp mỗi ảnh = 2 ⇒ «6 ảnh · 2 nhịp mỗi ảnh · 6,0 giây» (12 nhịp)', chan().includes('6 ảnh · 2 nhịp mỗi ảnh · 6,0 giây'), chan());
    await act(async () => { nut('8')?.click(); });
    check('8 nhịp: 6 ảnh vẫn vừa 59 nhịp (không câu «bỏ ảnh»)', !hopChu().includes('sẽ bị bỏ'));
    // Đoạn nhạc: Nhạc vào 10 (trùng nhịp mạnh) ⇒ lưới từ 10 s, còn 39 nhịp ⇒ 4 ảnh × 8 (hết ở 26 s ⇒ 16 giây) + 2 ảnh bỏ.
    const oVao = doc.getElementById('recap-nhac-vao') as HTMLInputElement | null;
    const oRa = doc.getElementById('recap-nhac-ra') as HTMLInputElement | null;
    check('hai ô «Nhạc vào / Nhạc ra», mặc định 0 → 30', oVao?.value === '0' && oRa?.value === '30', `${oVao?.value}/${oRa?.value}`);
    const go = async (o: HTMLInputElement | null, v: string) => {
      await act(async () => {
        const dat = Object.getOwnPropertyDescriptor(win.HTMLInputElement.prototype, 'value')!.set!;
        dat.call(o, v);
        o?.dispatchEvent(new win.Event('input', { bubbles: true }));
      });
      await act(async () => { o?.dispatchEvent(new win.FocusEvent('focusout', { bubbles: true })); o?.blur(); });
    };
    await go(oVao, '10');
    check('Nhạc vào 10 ⇒ chân hộp «4 ảnh · 8 nhịp mỗi ảnh · 16,0 giây» + báo 2 ảnh không vừa', chan().includes('4 ảnh · 8 nhịp mỗi ảnh · 16,0 giây')
      && hopChu().includes('2 ảnh không vừa bài này'), chan());
    await go(oVao, '25');
    await go(oRa, '20');
    check('vào ≥ ra ⇒ câu «Nhạc vào phải nhỏ hơn Nhạc ra…» + nút tắt', hopChu().includes('Nhạc vào phải nhỏ hơn Nhạc ra') && !!dung()?.disabled);
    await go(oVao, '0');
    await go(oRa, '30');
    check('sửa lại cả bài ⇒ hết câu lỗi, nút bật, về «6 ảnh · 8 nhịp mỗi ảnh · 24,0 giây»', !hopChu().includes('Nhạc vào phải nhỏ hơn')
      && !dung()?.disabled && chan().includes('6 ảnh · 8 nhịp mỗi ảnh · 24,0 giây'), chan());
    await h.xong();

    // Nhiều ảnh hơn bài chứa ⇒ báo trước ảnh thừa.
    const nhieu = await mo(Array.from({ length: 12 }, (_, i) => `/a/${i}.jpg`));
    await act(async () => { nut('Recap theo nhạc')?.click(); });
    await act(async () => { nut('Chọn bài…')?.click(); });
    await doi(80);
    await act(async () => { nut('8')?.click(); });
    check('12 ảnh × 8 nhịp trên 59 nhịp ⇒ báo trước «5 ảnh không vừa bài này và sẽ bị bỏ»', hopChu().includes('5 ảnh không vừa bài này'), hopChu().slice(0, 500));
    await act(async () => { nut('Tự động')?.click(); });
    check('Tự động: 12 ảnh trải kín bài (4–6 nhịp), không bỏ ảnh', chan().includes('12 ảnh · 4–6 nhịp mỗi ảnh') && !hopChu().includes('sẽ bị bỏ'), chan());

    const toastTruoc = (useHostStore.getState().toasts ?? []).length;
    await act(async () => { nut('Dựng recap')?.click(); });
    await doi(60);
    const moi = ((useHostStore.getState().toasts ?? []) as unknown[]).slice(toastTruoc).map((x) => JSON.stringify(x));
    check('bản không-cài: ĐÚNG MỘT câu lỗi «Clip ảnh cần bản cài»', moi.filter((x) => x.includes('Clip ảnh cần bản cài') || x.includes('Photo clips need the desktop app')).length === 1
      && moi.length === 1, moi.join(' | '));
    check('không nguồn, không clip, không nhạc nào được thêm', useStore.getState().sources.length === 0 && useStore.getState().segments.length === 0
      && useStore.getState().musicTracks.length === 0);
    check('hộp vẫn mở để Boss đọc lỗi (không tự đóng)', nhieu.dong.n === 0);
    await nhieu.xong();
    hl.ghiThamSoHighlight({ ...hl.THAM_SO_HIGHLIGHT_MAC_DINH });
  }
} finally {
  await vite.close();
}

console.log(`\n${hong.length === 0 ? '✓' : '✗'} recap trong hộp «Biến ảnh thành clip»: ${dem - hong.length}/${dem} phép`);
if (hong.length) {
  for (const h of hong) console.log(`   ✗ ${h}`);
  process.exitCode = 1;
}
