/**
 * ════════════════════════════════════════════════════════════════════════════════════════════════
 * GATE ĐỔI WORKSPACE — «danh sách dài KHÔNG được dựng trong khung hình đầu» (mũi MƯỢT-2, 30/08)
 * `npm run check:doiws`
 * ════════════════════════════════════════════════════════════════════════════════════════════════
 *
 * VÌ SAO GATE NÀY ĐẾM Ô DOM THEO TỪNG COMMIT, KHÔNG ĐO MILLIGIÂY. Cùng một luật với `check:pin`
 * của mũi PIN: một ngưỡng «đổi workspace phải dưới 40 ms» sẽ đỏ theo tải máy chứ không theo chất
 * lượng mã (§P-9 of `docs/BAY-CHUNG.md`). What can really be pinned is a COUNTABLE, DETERMINISTIC question:
 *
 *     «ở lượt vẽ ĐẦU của cú đổi workspace, danh sách dài có bao nhiêu ô trong DOM?»
 *
 * Trước mũi này: đủ 300 ô dải phim / 200 thẻ clip — tất cả nhét vào MỘT commit, đo trên Chrome
 * thật là 54–71 ms một cú. Sau: **0** ở lượt đầu, đủ ở lượt sau. The rule is `WS-RETOUCH.md` §B8.
 *
 * MÁY ĐO LÀ `React.Profiler`, và nó chụp DOM NGAY TRONG `onRender` — tức tại đúng khoảnh commit
 * ấy vừa vào DOM, trước khi commit kế kịp xảy ra. Không có cách nào khác nhìn được «lượt vẽ đầu»
 * từ bên ngoài: `await act(...)` xả tới trạng thái CUỐI, và trạng thái cuối thì trước và sau mũi
 * này giống hệt nhau — đó cũng chính là điều phải chứng minh (không ai mất ô nào cả).
 *
 * jsdom KHÔNG CÓ LAYOUT, và gate này không cần layout: nó đếm PHẦN TỬ, không đo pixel. Đây là lý
 * do phép ghim nằm được trong `check:tatca` trong khi con số ms phải ở lại `do:chrome`.
 *
 * ────────────────────────────────────────────────────────────────────────────────────────────────
 * TÁM PHÉP
 * ────────────────────────────────────────────────────────────────────────────────────────────────
 *   WS-00  ĐỐI CHỨNG ÂM CỦA CHÍNH MÁY ĐO. Vỏ `<HoanSauKhungDau hoan>` bọc một con đếm được:
 *          máy đo phải thấy ĐÚNG 2 commit, commit 1 có 0 con, commit 2 có 1 con. Không có phép
 *          này thì bảy phép dưới xanh vì máy đo mù cũng xanh y hệt xanh vì mã đúng.
 *   WS-01  CỬA ĐÓNG THÌ KHÔNG HOÃN, VÀ KHÔNG THÊM MỘT COMMIT NÀO. `hoan={false}` ⇒ ĐÚNG 1 commit
 *          và con có mặt ngay. Đây là phép đã BẮT ĐƯỢC một lỗi thật lúc dựng mũi: bản đầu viết
 *          `useDeferredValue(true, false)` rồi lọc ở `return`, cửa đóng vẫn sinh commit thứ hai
 *          (bàn cân đọc ra 4,00 → 5,50 lượt vẽ mỗi cú đổi). Bản vá thứ HAI — `initialValue={!hoan}`
 *          — cũng bị chính phép này bắt: React xếp lịch lượt deferred ở mount BẤT KỂ hai giá trị
 *          có bằng nhau hay không. Số 1 ở đây ghim bản vá thứ BA: cửa đóng thì `<VoHoan>` KHÔNG
 *          mount, tức hook không được gọi.
 *   WS-02  RETOUCH · LÔ LỚN (300 ảnh > ngưỡng 120): lượt vẽ ĐẦU của cú đổi có **0** ô dải phim.
 *   WS-03  RETOUCH · LÔ LỚN, KHÔNG MẤT GÌ: xả xong thì đủ 300 ô. Nửa sau bắt buộc của WS-02 —
 *          «0 ô ở lượt đầu» một mình cũng đúng với một dải phim hỏng hẳn.
 *   WS-04  RETOUCH · LÔ NHỎ (12 ảnh ≤ ngưỡng): lượt vẽ ĐẦU đã đủ 12 ô. Vừa chứng minh cửa đóng
 *          giữ nguyên hành vi cũ, vừa là đối chứng dương cho WS-02 (máy đo THẤY được ô ở commit
 *          đầu, nên số 0 của WS-02 là số thật chứ không phải điểm mù).
 *   WS-05  CUT · LÔ LỚN (200 clip > ngưỡng 60): lượt vẽ ĐẦU có **0** thẻ clip.
 *   WS-06  CUT · LÔ LỚN, KHÔNG MẤT GÌ: xả xong đủ 200 thẻ.
 *   WS-07  CUT · LÔ NHỎ (12 clip ≤ ngưỡng): lượt vẽ ĐẦU đã đủ 12 thẻ.
 *
 * ĐỎ ĐƯỢC — each of these three mutations turns the gate red:
 *   · gỡ vỏ `<HoanSauKhungDau>` khỏi ô `filmstrip` của `RetouchWorkspace.tsx`      ⇒ WS-02 đỏ.
 *   · gỡ vỏ ấy khỏi ô timeline của `CutWorkspace.tsx`                 ⇒ WS-05 đỏ.
 *   · cho `<HoanSauKhungDau>` gọi thẳng hook thay vì mount `<VoHoan>` ⇒ WS-01 đỏ (2 commit).
 *
 * Chạy qua run-vite (cây React thật kéo theo asset/CSS):
 *   node scripts/retouch/run-vite.mjs scripts/retouch/check-doi-workspace.ts
 */
import { moMoiTruong } from '../cut/dom-that';

const { win } = moMoiTruong();
const g: any = globalThis;
g.IS_REACT_ACT_ENVIRONMENT = true;
g.window.matchMedia = () => ({
  matches: false,
  addEventListener() {},
  removeEventListener() {},
  addListener() {},
  removeListener() {},
});
g.matchMedia = g.window.matchMedia;
g.URL.createObjectURL = () => 'blob:doiws';
g.URL.revokeObjectURL = () => {};

/* ENGINE GIẢ — gate này không hỏi engine điều gì; nó chỉ không được để một lời gọi thật thoát ra
   máy đang sản xuất (§O). `/presets` phải trả ĐÚNG HÌNH, nếu không `<PresetSection>` ném lúc
   mount và cả cây Retouch biến mất — khi ấy «0 ô dải phim» xanh vì lý do hoàn toàn khác. */
g.fetch = async (url: string) => {
  const u = String(url);
  return {
    ok: true,
    status: 200,
    statusText: 'OK',
    headers: { get: () => 'application/json' },
    json: async () => (u.includes('/presets') ? { presets: [], dir: '/tmp' } : {}),
    text: async () => '',
    blob: async () => ({ size: 0, type: 'image/jpeg' }),
    body: null,
    url: u,
  };
};

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail = ''): void => {
  if (ok) {
    passed += 1;
    console.log(`  ✓ ${name}${detail ? ` — ${detail}` : ''}`);
  } else {
    failed += 1;
    console.log(`  ✗ ${name}${detail ? ` — ${detail}` : ''}`);
  }
};

/** Ô của dải phim Retouch — mỗi thumbnail là một `role="option"` (xem `ThumbButton`). */
const demO = (host: HTMLElement): number => host.querySelectorAll('[role="option"]').length;
/** Thẻ clip của timeline Cut — `data-seg-id` là neo bàn cân Chrome cũng dùng. */
const demThe = (host: HTMLElement): number => host.querySelectorAll('[data-seg-id]').length;

export async function main(): Promise<void> {
  const React = await import('react');
  const { act } = React as any;
  const { createRoot } = await import('react-dom/client');
  const { useStore } = await import('../../src/store/useStore');
  const { useStore: useCut } = await import('../../src/cut/store/useStore');
  const { App } = await import('../../src/App');
  const { HoanSauKhungDau, NGUONG_ANH_HOAN, NGUONG_CLIP_HOAN } = await import(
    '../../src/components/HoanSauKhungDau'
  );

  /* ── WS-00 + WS-01 · MÁY ĐO VÀ CHÍNH CÁI VỎ, ĐO RIÊNG ─────────────────────────────────────
     Đo vỏ một mình trước khi đo nó trong app: nếu vỏ sai thì hai phép này nói thẳng ra là vỏ
     sai, thay vì để năm phép dưới đỏ chung một đống và người sau phải đoán. */
  for (const hoan of [true, false]) {
    const host: HTMLElement = win.document.createElement('div');
    win.document.body.appendChild(host);
    const root = createRoot(host);
    const chup: number[] = [];
    await act(async () => {
      root.render(
        React.createElement(
          React.Profiler,
          { id: 'vo', onRender: () => chup.push(host.querySelectorAll('i').length) },
          React.createElement(HoanSauKhungDau, {
            hoan,
            children: React.createElement('i', { key: 'con' }),
          }),
        ),
      );
    });
    if (hoan) {
      console.log('─── WS-00. Đối chứng âm: máy đo thấy được hai pha của chính cái vỏ');
      check('cửa MỞ ⇒ đúng 2 commit', chup.length === 2, `commit = ${chup.length} [${chup}]`);
      check('cửa MỞ ⇒ commit 1 có 0 con, commit 2 có 1 con',
        chup[0] === 0 && chup[chup.length - 1] === 1, `[${chup}]`);
    } else {
      console.log('─── WS-01. Cửa ĐÓNG: không hoãn, và KHÔNG thêm một commit nào');
      check('cửa ĐÓNG ⇒ đúng 1 commit (ghim việc KHÔNG mount <VoHoan>, tức không gọi hook)',
        chup.length === 1, `commit = ${chup.length} [${chup}]`);
      check('cửa ĐÓNG ⇒ con có mặt ngay lượt đầu', chup[0] === 1, `[${chup}]`);
    }
    await act(async () => { root.unmount(); });
    host.remove();
  }

  /* ── BÀN CHUNG CHO NĂM PHÉP CÒN LẠI ────────────────────────────────────────────────────── */
  const host: HTMLElement = win.document.createElement('div');
  win.document.body.appendChild(host);
  const root = createRoot(host);

  /** Sổ chụp theo từng commit. `null` = đang không ghi (bật đúng quanh cú đổi cần soi). */
  let so: { o: number; the: number }[] | null = null;
  const onRender = (): void => {
    if (so) so.push({ o: demO(host), the: demThe(host) });
  };
  await act(async () => {
    root.render(React.createElement(React.Profiler, { id: 'app', onRender }, React.createElement(App)));
  });
  const st = () => useStore.getState() as any;

  /** Đổi workspace và trả về sổ chụp của TỪNG commit trong cú đổi ấy. */
  const doi = async (w: string): Promise<{ o: number; the: number }[]> => {
    so = [];
    await act(async () => { st().setWorkspace(w); });
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    const ra = so;
    so = null;
    return ra;
  };

  const napAnh = async (n: number): Promise<void> => {
    st().removeAllPhotos();
    await act(async () => {});
    st().addPhotos(Array.from({ length: n }, (_, i) => `/doiws/IMG_${String(i).padStart(4, '0')}.JPG`));
    await act(async () => {});
    st().selectPhoto(st().photoIds[0]);
    await act(async () => {});
  };

  const napClip = async (n: number): Promise<void> => {
    useCut.setState({
      segments: Array.from({ length: n }, (_, i) => ({
        id: `seg-${i}`, tag: `Clip ${i + 1}`, product: '-',
        startTime: i * 4, endTime: i * 4 + 4, timelineStart: i * 4,
        isRetained: true, color: '#4f46e5', sourceId: 'src-doiws', overlayIds: [], musicIds: [],
      })) as never,
      videoDuration: n * 4 as never,
      undoStack: [] as never,
      redoStack: [] as never,
    });
    await act(async () => {});
  };

  /* ── WS-02 · WS-03 · RETOUCH, LÔ LỚN ───────────────────────────────────────────────────── */
  console.log(`─── WS-02/03. Retouch · 300 ảnh (> ngưỡng ${NGUONG_ANH_HOAN}): dải phim vào lượt SAU`);
  await napAnh(300);
  await napClip(0);
  {
    await doi('cut');
    const s = await doi('retouch');
    check('lượt vẽ ĐẦU của cú đổi: 0 ô dải phim',
      s.length > 0 && s[0].o === 0, `commit = ${s.map((x) => x.o).join(' → ')}`);
    check('xả xong: đủ 300 ô — không mất tấm nào',
      s.length > 0 && s[s.length - 1].o === 300, `cuối = ${s[s.length - 1]?.o}`);
    check('phải có ≥ 2 commit (chẻ được thật, không phải một commit im lặng)',
      s.length >= 2, `commit = ${s.length}`);
  }

  /* ── WS-04 · RETOUCH, LÔ NHỎ — đối chứng dương ─────────────────────────────────────────── */
  console.log(`─── WS-04. Retouch · 12 ảnh (≤ ngưỡng ${NGUONG_ANH_HOAN}): KHÔNG hoãn, y như trước mũi`);
  await napAnh(12);
  {
    await doi('cut');
    const s = await doi('retouch');
    check('lượt vẽ ĐẦU đã đủ 12 ô (cửa đóng ⇒ đường mã cũ)',
      s.length > 0 && s[0].o === 12, `commit = ${s.map((x) => x.o).join(' → ')}`);
  }

  /* ── WS-05 · WS-06 · WS-07 · CUT ───────────────────────────────────────────────────────── */
  console.log(`─── WS-05/06. Cut · 200 clip (> ngưỡng ${NGUONG_CLIP_HOAN}): timeline vào lượt SAU`);
  await napClip(200);
  {
    await doi('retouch');
    const s = await doi('cut');
    check('lượt vẽ ĐẦU của cú đổi: 0 thẻ clip',
      s.length > 0 && s[0].the === 0, `commit = ${s.map((x) => x.the).join(' → ')}`);
    check('xả xong: đủ 200 thẻ — không mất clip nào',
      s.length > 0 && s[s.length - 1].the === 200, `cuối = ${s[s.length - 1]?.the}`);
  }

  console.log(`─── WS-07. Cut · 12 clip (≤ ngưỡng ${NGUONG_CLIP_HOAN}): KHÔNG hoãn`);
  await napClip(12);
  {
    await doi('retouch');
    const s = await doi('cut');
    check('lượt vẽ ĐẦU đã đủ 12 thẻ (cửa đóng ⇒ đường mã cũ)',
      s.length > 0 && s[0].the === 12, `commit = ${s.map((x) => x.the).join(' → ')}`);
  }

  // Exercise the workspace navigator. A pending download must survive a refused switch.
  const clickTab = async (label: string) => {
    const button = Array.from(host.querySelectorAll<HTMLButtonElement>('.dock-workspaces button')).find((b) => b.textContent?.trim() === label);
    if (!button) throw new Error('Missing workspace tab: ' + label);
    await act(async () => button.click());
  };
  const { useStore: downloads } = await import('../../src/download/store/useStore');
  await clickTab('Download');
  check('Dock opens the download queue', st().workspace === 'download' && host.querySelector('[data-download-o-link]') !== null);
  await act(async () => downloads.setState({ waitingIds: ['queued-in-test'] }));
  await clickTab('Retouch');
  check('Pending download keeps its workspace and queue', st().workspace === 'download' && downloads.getState().waitingIds.length === 1);
  const openCommands = async () => {
    const button = host.querySelector<HTMLButtonElement>('.studio-status button');
    if (!button) throw new Error('Missing command palette trigger');
    await act(async () => button.click());
  };
  const chooseCommand = async (path: string) => {
    const row = Array.from(document.querySelectorAll<HTMLButtonElement>('.studio-commands [role="option"]'))
      .find((b) => b.querySelector('code')?.textContent === path);
    if (!row) throw new Error('Missing command ' + path);
    await act(async () => row.click());
  };
  await openCommands();
  await chooseCommand('~/sky/cut');
  check('Command palette honours the active download guard', st().workspace === 'download' && downloads.getState().waitingIds.length === 1);
  await act(async () => downloads.setState({ waitingIds: [] }));
  await clickTab('Retouch');
  check('Retouch restores its filmstrip after leaving Download', st().workspace === 'retouch' && demO(host) === 12);
  await clickTab('Fast Cut');
  check('Fast Cut restores its timeline after the round trip', st().workspace === 'cut' && demThe(host) === 12);

  await openCommands();
  await chooseCommand('~/sky/retouch');
  check('Console count follows the new workspace and its restored library',
    st().workspace === 'retouch' && host.querySelector('.studio-count')?.textContent?.includes('12') === true);
  console.log(`\n${passed} ✓ · ${failed} ✗`);
  if (failed > 0) throw new Error(`check:doiws ĐỎ — ${failed} phép hỏng`);
  console.log('✓ XANH: đổi workspace không dựng danh sách dài trong khung hình đầu, và không mất ô nào.');
}
