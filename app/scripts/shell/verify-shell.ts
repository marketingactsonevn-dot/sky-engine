/**
 * GATE VỎ APP (22/08) — `npm run check:shell`. Canh ba tai nạn của đợt rà soát 21/08:
 *
 *   1. SH-01  Đóng cửa sổ giữa lô xuất phải HỎI TRƯỚC rồi mới flush/destroy; «Ở lại» không được
 *             đụng cửa sổ. Bản 20/08 đi preventDefault → flush → destroy rồi Rust mới hỏi sau khi
 *             cửa sổ đã biến mất (zombie không cửa sổ). Thử qua lõi thuần `flushOnCloseCore`.
 *   2. SH-03  Lý do engine hỏng phải thành câu + nút đúng: thiếu Python 3.12 → nút «Mở bộ cài»,
 *             KHÔNG phải Restart lặp vô tận; mã thoát đi vào câu.
 *   3. SH-07  Nút «Khởi động lại engine» của Control Center phải KHOÁ khi hộp thoại Xuất đang có
 *             lô (jsdom, qua đúng snapshot mà ExportDialog công bố).
 *
 * MỞ RỘNG 22/08 — SH-10 phần 3 «tự báo bản mới» (mục 4 và 5). Ba lời hứa của tính năng đó đều
 * là thứ vỡ IM LẶNG, nên phải có máy canh:
 *   4. Nhịp hỏi ≤1 lần mỗi ngày làm việc · «bỏ qua bản này» ăn CẢ dấu build (bốn DMG 21/08 cùng
 *      mang version 2.0.0) · nhãn dải báo là NGÀY chứ không phải hash.
 *   5. Dải báo chỉ hiện đúng lúc; «Bỏ qua» ghi xuống đĩa và giữ lời ở lần mở sau; **mạng lỗi
 *      lúc tự động thì IM LẶNG** — một dải đỏ «không hỏi được máy chủ cập nhật» cho người không
 *      hỏi gì cả là đúng thứ tính năng này phải tránh.
 *
 * MỞ RỘNG 23/08 (mũi Y):
 *   6. Lô dựng GALLERY cũng phải chặn cú đóng cửa sổ. SH-01 chỉ lo lô của hộp thoại Xuất và
 *      Cut/Download; lô gallery công bố trạng thái qua sổ riêng `galleryRunState.ts` mà Rust
 *      không biết, nên ⌘Q hay nút đỏ giữa một lô 300 ảnh giết engine không một câu hỏi và để
 *      lại thư mục gallery KHÔNG có `index.html`. Phép thử đi đúng dây thật: cờ gallery →
 *      `set_engine_busy` (bắt ngay tại cửa IPC) → `xuLyYeuCauDong` với bản mô phỏng
 *      `confirm_quit_if_busy` của lib.rs. Đối chứng âm hai đầu: chưa có lô và sau khi lô xong
 *      thì cú đóng phải đi THẲNG, không hỏi.
 *
 * Mỗi mục có ĐỐI CHỨNG ÂM (luật lưới kiểm của kho): phép thử phải có cách trượt.
 */

import { moMoiTruong } from '../cut/dom-that';

const failures: string[] = [];
const check = (label: string, ok: boolean, detail = '') => {
  console.log(`  ${ok ? '✓' : '✗'} ${label}${ok ? '' : ` — ${detail}`}`);
  if (!ok) failures.push(label);
};

/* ── 1. SH-01: thứ tự hỏi → flush → destroy ───────────────────────────────────────────────── */
console.log('1. flushOnCloseCore — thứ tự hỏi trước, flush sau');
{
  const { xuLyYeuCauDong } = await import('../../src/lib/flushOnCloseCore');
  const chay = async (traLoi: boolean | 'nem') => {
    const nhatKy: string[] = [];
    const kq = await xuLyYeuCauDong({
      preventDefault: () => nhatKy.push('preventDefault'),
      hoiTruocKhiThoat: async () => {
        nhatKy.push('hoi');
        if (traLoi === 'nem') throw new Error('command not found');
        return traLoi;
      },
      cacViec: [async () => { nhatKy.push('flush'); }],
      destroy: () => { nhatKy.push('destroy'); },
      tranMs: 50,
      setTimeout: (fn, ms) => setTimeout(fn, ms),
    });
    return { kq, nhatKy };
  };

  const oLai = await chay(false);
  check('«Ở lại»: không flush, không destroy, cửa sổ còn nguyên', oLai.kq === 'o-lai' && oLai.nhatKy.join('→') === 'preventDefault→hoi',
    oLai.nhatKy.join('→'));

  const thoat = await chay(true);
  check('«Thoát»: hỏi TRƯỚC flush, flush TRƯỚC destroy', thoat.kq === 'thoat' && thoat.nhatKy.join('→') === 'preventDefault→hoi→flush→destroy',
    thoat.nhatKy.join('→'));

  const nem = await chay('nem');
  check('lệnh hỏi ném lỗi → coi như đồng ý (không khoá cửa sổ)', nem.kq === 'thoat' && nem.nhatKy.includes('destroy'), nem.nhatKy.join('→'));

  // Đối chứng âm: flush treo quá trần vẫn phải destroy (lưới an toàn 3 s).
  const nhatKy: string[] = [];
  const t0 = Date.now();
  await xuLyYeuCauDong({
    preventDefault: () => undefined,
    hoiTruocKhiThoat: async () => true,
    cacViec: [() => new Promise<void>(() => undefined)],
    destroy: () => { nhatKy.push('destroy'); },
    tranMs: 60,
    setTimeout: (fn, ms) => setTimeout(fn, ms),
  });
  check('flush treo → destroy sau trần (lưới an toàn)', nhatKy.includes('destroy') && Date.now() - t0 < 1000, `${Date.now() - t0}ms`);
}

/* ── 2. SH-03: lý do → câu + nút ──────────────────────────────────────────────────────────── */
console.log('2. engineFailCopy — thiếu Python 3.12 là nút mở bộ cài, không phải Restart');
{
  const { engineFailCopy } = await import('../../src/lib/engineFailCopy');
  const py = engineFailCopy({ kind: 'no_python312', detail: '', code: 86 });
  check('no_python312 → nút chính «Open Python installer» + có «Check again»',
    py.action === 'open-installer' && py.retry && py.caption.includes('CAI PYTHON 3.12.pkg'), JSON.stringify(py));
  const ma = engineFailCopy({ kind: 'exited_before_ready', detail: '', code: 1 });
  check('exited_before_ready → mã thoát đi vào câu qua biến {code}',
    ma.action === 'restart' && ma.caption.includes('{code}') && ma.captionVars?.code === 1, JSON.stringify(ma));
  const none = engineFailCopy(null);
  check('không rõ lý do → «engine offline» + Restart (như cũ)', none.action === 'restart' && none.caption === 'engine offline', JSON.stringify(none));
}

/* ── 3. SH-07: Control Center khoá nút khởi động lại khi đang xuất ───────────────────────── */
console.log('3. ControlCenter — nút khởi động lại engine khoá khi hộp thoại Xuất đang có lô');
{
  moMoiTruong();
  // fetch giả: /tuning, /registry… đều 404 — drawer hiện «không đọc được bảng núm» nhưng chân
  // drawer (nơi có nút khởi động lại) vẫn vẽ. Không gõ vào engine thật.
  (globalThis as any).fetch = async () => new Response('{}', { status: 404 });
  const React = (await import('react')).default;
  const { createRoot } = await import('react-dom/client');
  const { act } = await import('react');
  /* Nạp cây Retouch qua VITE (ssrLoadModule) chứ không qua tsx: `store/useStore.ts` đọc
     `import.meta.env.DEV` ngay lúc import và tsx không có biến đó. Vite là đúng trình nạp mà app
     dùng; react/react-dom vẫn externalize về cùng một bản trong node_modules nên hook không
     «hai React». */
  const { createServer } = await import('vite');
  const vite = await createServer({
    configFile: false, root: process.cwd(), logLevel: 'error', appType: 'custom',
    server: { middlewareMode: true, hmr: false }, define: { __APP_VERSION__: '"0.0.0"' },
  });
  const { ControlCenter } = await vite.ssrLoadModule('/src/components/ControlCenter.tsx');
  const { setDialogExportSnapshot } = await vite.ssrLoadModule('/src/lib/exportRunState.ts');

  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);
  const render = async () => {
    await act(async () => {
      root.render(React.createElement(ControlCenter, { open: true, onClose: () => undefined, ipd: 100, onSaved: () => undefined }));
    });
  };
  const nutRestart = () =>
    Array.from(host.querySelectorAll('button')).find((b) => /Khởi động lại engine|Restart engine|Đang khởi động lại|Restarting/.test(b.getAttribute('aria-label') ?? '')) as HTMLButtonElement | undefined;

  await render();
  /* 05/09 (Config Hub design lại, feedback mục 3): drawer có BỐN TAB, chỉ vẽ tab đang mở. Năm hàng
     bảo trì (khởi động lại · log · báo sự cố · kiểm bản mới) sống ở tab «Hệ thống», cặp «Khôi phục
     mặc định»/«Lưu» ở tab «Nâng cao» cùng bảng núm. Gate đi đúng đường người dùng: bấm cái nút trên
     thanh tab rồi soi y như cũ — không một phép hành vi nào đổi, chỉ đổi chỗ đứng của người soi. */
  const bamTab = async (re: RegExp) => {
    const nut = Array.from(host.querySelectorAll('button'))
      .find((b) => re.test((b.textContent ?? '').trim())) as HTMLButtonElement | undefined;
    if (!nut) throw new Error(`check:shell — không thấy tab ${re} trên thanh tab của Config Hub`);
    await act(async () => { nut.click(); });
  };
  await bamTab(/^(Hệ thống|System)$/);
  check('nút khởi động lại có mặt khi không xuất', !!nutRestart() && !nutRestart()!.disabled, nutRestart() ? 'disabled' : 'không thấy nút');

  await act(async () => {
    setDialogExportSnapshot({ state: 'running', done: 3, total: 40, frac: 0.2 });
  });
  check('đang xuất 40 ảnh → nút khởi động lại DISABLED + tooltip nói vì sao',
    !!nutRestart()?.disabled && /xuất|export/i.test(nutRestart()?.getAttribute('title') ?? ''), `disabled=${nutRestart()?.disabled} title=${nutRestart()?.getAttribute('title')}`);

  // Đối chứng âm: lô xong → mở khoá lại, không phải đóng/mở drawer.
  await act(async () => {
    setDialogExportSnapshot({ state: 'done', done: 40, total: 40, frac: 1 });
  });
  check('lô xong → nút mở khoá lại', !!nutRestart() && !nutRestart()!.disabled, `disabled=${nutRestart()?.disabled}`);

  const nutLog = Array.from(host.querySelectorAll('button')).filter((b) => /log/i.test(b.getAttribute('aria-label') ?? ''));
  check('hai nút hỗ trợ log (mở thư mục · gom để gửi) có mặt ở chân drawer', nutLog.length === 2, `${nutLog.length} nút`);

  // SH-10 phần 3: nút tay «Kiểm tra bản mới» đứng cùng hàng hỗ trợ và KHÔNG bị lô xuất khoá —
  // hỏi một URL không giết được gì, khác hẳn nút khởi động lại engine ngay cạnh nó.
  const nutUpdate = Array.from(host.querySelectorAll('button')).find((b) =>
    /Kiểm tra bản mới|Check for updates|Đang hỏi máy chủ|Asking the server/.test(b.getAttribute('aria-label') ?? ''),
  ) as HTMLButtonElement | undefined;
  check('nút «Kiểm tra bản mới» có mặt ở chân drawer và không bị lô xuất khoá',
    !!nutUpdate && !nutUpdate.disabled, nutUpdate ? 'disabled' : 'không thấy nút');

  /* ── 3-bis (28/08, mũi BUG-B): CHÂN DRAWER PHẢI XUỐNG DÒNG, KHÔNG ĐẨY NÚT RA KHỎI CỬA SỔ ──
   *
   * ⚠ PHÉP NÀY KHÔNG ĐO PIXEL — jsdom không chạy layout (§I-bis mục 16 của
   * `docs/BAY-FAST-CUT.md`), `getBoundingClientRect()` ở đây trả 0. Nó ghim **bất biến SINH
   * RA hình dạng** (class + cấu trúc DOM), còn con số thật đo bằng trình duyệt và đã chép vào
   * chú thích tại chỗ trong `ControlCenter.tsx`.
   *
   * BUG NÓ CANH (đo trên trình duyệt thật, cửa sổ 1512×950, giao diện tiếng Việt, trạng thái
   * `clean`): hàng chân drawer cần **437 px** trong một ô chứa **400 px**; nút «Lưu» chạy quá
   * mép cửa sổ **13 px**. Bấm «Khôi phục mặc định» một cái để lên trạng thái hỏi-lại thì hàng
   * cần **519 px** và HAI nút — «Kiểm tra bản mới» + «Lưu» — ra khỏi cửa sổ hẳn (32 px và
   * 95 px). Không một gate jsdom nào thấy được, vì tất cả đều PASS trên một hàng tràn 119 px.
   *
   * ĐỐI CHỨNG ÂM: cùng vị từ chạy trên HÀNG TIÊU ĐỀ của drawer — hàng đó KHÔNG được có
   * `flex-wrap` (nó là một dòng cố định). Vị từ nào cũng nói «có» thì nó không phân biệt được
   * gì, và một phép thử không phân biệt được gì là một gate câm. */
  {
    /* Cặp «Khôi phục mặc định»/«Lưu» chỉ hiện ở tab «Nâng cao» — nơi có bảng núm mà chúng ghi. */
    await bamTab(/^(Nâng cao|Advanced)$/);
    const drawer = host.querySelector('[role="dialog"][aria-modal="true"]') as HTMLElement | null;
    const hangChan = drawer?.lastElementChild as HTMLElement | undefined;
    const hangDau = drawer?.firstElementChild as HTMLElement | undefined;
    const nutLuu = Array.from(host.querySelectorAll('button')).find(
      (b) => /^(Lưu|Save)$/.test((b.textContent ?? '').trim()),
    ) as HTMLButtonElement | undefined;
    const cumLuu = nutLuu?.parentElement ?? null;

    check('chân drawer là hàng có `flex-wrap` (nút không bị đẩy ra ngoài cửa sổ)',
      !!hangChan?.classList.contains('flex-wrap'), `class=${hangChan?.className ?? '—'}`);
    check('cụm «chỉ báo lưu + nút Lưu» là MỘT phần tử mang `ml-auto` (xuống dòng cùng nhau, dán mép phải)',
      !!cumLuu && cumLuu !== hangChan && cumLuu.classList.contains('ml-auto'),
      cumLuu === hangChan ? 'nút Lưu nằm thẳng trong hàng chân — sẽ mồ côi khi xuống dòng' : `class=${cumLuu?.className ?? '—'}`);
    check('ĐỐI CHỨNG ÂM: hàng tiêu đề drawer KHÔNG có `flex-wrap` (vị từ phân biệt được)',
      !!hangDau && !hangDau.classList.contains('flex-wrap'), `class=${hangDau?.className ?? '—'}`);
  }

  await act(async () => { root.unmount(); });

  /* ── 4. SH-10 phần 3: quyết định thuần của «tự báo bản mới» ─────────────────────────────── */
  console.log('4. lib/updates — nhịp hỏi, «bỏ qua bản này», nhãn ngày');
  {
    const u = await vite.ssrLoadModule('/src/lib/updates.ts');
    const GIO = 60 * 60 * 1000;
    check('chưa hỏi bao giờ → hỏi', u.nenHoiTuDong(null, 1_000_000) === true);
    check('hỏi cách đây 21 h → hỏi lại', u.nenHoiTuDong(0, 21 * GIO) === true);
    // Đối chứng âm: 19 h chưa tới nhịp — nếu vế này cũng true thì hằng 20 h vô nghĩa.
    check('hỏi cách đây 19 h → CHƯA hỏi lại (nhịp ≤1 lần/ngày làm việc)', u.nenHoiTuDong(0, 19 * GIO) === false);
    check('mốc ở tương lai (đồng hồ máy bị chỉnh lùi) → hỏi, không kẹt vĩnh viễn',
      u.nenHoiTuDong(99 * GIO, 1 * GIO) === true);

    // «Bỏ qua» phải ăn CẢ dấu build: bốn DMG 21/08 đều mang version 2.0.0.
    const a = { version: '2.0.0', build: 'aaa 2026-08-21T22:26' };
    const b = { version: '2.0.0', build: 'bbb 2026-08-25T21:40' };
    check('bỏ qua đúng bản đã bỏ qua', u.daBoQua(u.khoaBoQua(a), a) === true);
    check('cùng version nhưng dựng lại sau → VẪN báo (khoá ăn cả dấu build)', u.daBoQua(u.khoaBoQua(a), b) === false);
    check('chưa bỏ qua gì → không chặn', u.daBoQua(null, a) === false);

    check('nhãn là NGÀY dựng, không phải hash', u.ngayGonTuBuild('8d7010b 2026-08-25T21:40') === '25/08',
      String(u.ngayGonTuBuild('8d7010b 2026-08-25T21:40')));
    check('dấu build không có ngày → rơi về số phiên bản',
      u.ngayGonTuBuild('nogit') === null && u.nhanBanMoi({ version: '2.0.1', build: 'nogit', url: '' }) === '2.0.1');
  }

  /* ── 5. SH-10 phần 3: dải báo chỉ hiện khi ĐÚNG lúc, và biến mất theo ý người dùng ──────── */
  console.log('5. UpdateBanner — hiện/không hiện, «Bỏ qua bản này», im lặng khi mạng lỗi');
  {
    const u = await vite.ssrLoadModule('/src/lib/updates.ts');
    const { UpdateBanner } = await vite.ssrLoadModule('/src/components/UpdateBanner.tsx');

    const BAN = {
      version: '2.0.1',
      build: 'a1b2c3d 2026-08-25T21:40',
      notes: 'https://sky.example/ghi-chu.html',
      url: 'https://sky.example/SKY.dmg',
      minMacos: '13.3',
      sha256: '3f2a',
    };
    /* Giả đúng cửa mà `@tauri-apps/api/core` đi qua (`core.js:202`) — không mock module, nên
       đường dây invoke của app được đi thật tới sát mép IPC. */
    let soLanHoi = 0;
    const catTauri = (tra: () => unknown) => {
      (globalThis as any).window.__TAURI_INTERNALS__ = {
        invoke: async (cmd: string) => {
          if (cmd !== 'check_update') throw new Error(`lệnh lạ: ${cmd}`);
          soLanHoi += 1;
          return tra();
        },
      };
    };
    const veBang = async () => {
      const h = document.createElement('div');
      document.body.appendChild(h);
      const r = createRoot(h);
      await act(async () => { r.render(React.createElement(UpdateBanner)); });
      // Lệnh IPC là một promise: nhường một vòng microtask cho `.then` rồi mới soi DOM.
      await act(async () => { await Promise.resolve(); await Promise.resolve(); });
      return { h, r };
    };

    window.localStorage.clear();
    catTauri(() => ({ state: 'available', currentVersion: '2.0.0', currentBuild: 'old 2026-08-22T04:31', latest: BAN }));
    let { h, r } = await veBang();
    check('có bản mới → dải báo hiện, in NGÀY và số phiên bản',
      /25\/08/.test(h.textContent ?? '') && /2\.0\.1/.test(h.textContent ?? ''), JSON.stringify(h.textContent));
    check('mốc hỏi được ghi lại (nhịp ≤1 lần/ngày)', window.localStorage.getItem(u.LAST_CHECK_KEY) !== null);
    const nut = (re: RegExp) =>
      Array.from(h.querySelectorAll('button')).find((x) => re.test(`${x.textContent ?? ''} ${x.getAttribute('aria-label') ?? ''}`));
    check('ba đường ra: xem ghi chú · tải về · bỏ qua bản này',
      !!nut(/ghi chú|notes/i) && !!nut(/Tải về|Download/i) && !!nut(/Bỏ qua|Skip/i));

    await act(async () => { nut(/Bỏ qua|Skip/i)!.click(); });
    check('bấm «Bỏ qua bản này» → dải biến mất VÀ lời hứa được ghi xuống đĩa',
      (h.textContent ?? '') === '' && window.localStorage.getItem(u.SKIP_KEY) === u.khoaBoQua(BAN),
      `dom=${JSON.stringify(h.textContent)} kho=${window.localStorage.getItem(u.SKIP_KEY)}`);
    await act(async () => { r.unmount(); });

    // Mở lại app: cùng bản đó KHÔNG được nhắc nữa. (Mốc hỏi xoá đi để lượt hỏi vẫn chạy —
    // phép thử này canh cửa «đã bỏ qua», không phải cửa nhịp.)
    window.localStorage.removeItem(u.LAST_CHECK_KEY);
    ({ h, r } = await veBang());
    check('mở lại app → bản đã bỏ qua không nhắc nữa', (h.textContent ?? '') === '', JSON.stringify(h.textContent));
    await act(async () => { r.unmount(); });

    // Nhịp: mốc vừa ghi xong ⇒ lượt mount kế KHÔNG được gõ cửa máy chủ lần nữa.
    window.localStorage.clear();
    window.localStorage.setItem(u.LAST_CHECK_KEY, String(Date.now()));
    const truoc = soLanHoi;
    ({ h, r } = await veBang());
    check('đã hỏi trong hôm nay → mount lại KHÔNG hỏi mạng lần nữa', soLanHoi === truoc, `${soLanHoi - truoc} lượt hỏi thừa`);
    await act(async () => { r.unmount(); });

    // Mạng lỗi lúc TỰ ĐỘNG: im lặng tuyệt đối — không dải, không ném ra ngoài cây React.
    window.localStorage.clear();
    catTauri(() => { throw new Error('curl: (6) Could not resolve host'); });
    ({ h, r } = await veBang());
    check('mạng lỗi lúc tự động → im lặng, không dải báo', (h.textContent ?? '') === '', JSON.stringify(h.textContent));
    await act(async () => { r.unmount(); });

    // Đối chứng âm cho ba phép trên: `state` khác `available` cũng không được vẽ gì.
    window.localStorage.clear();
    catTauri(() => ({ state: 'current', currentVersion: '2.0.1', currentBuild: 'x', latest: BAN }));
    ({ h, r } = await veBang());
    check('đang chạy bản mới nhất → không dải báo', (h.textContent ?? '') === '', JSON.stringify(h.textContent));
    await act(async () => { r.unmount(); });

    /* SEAM 15/08 × 22/08 (24/08): App.tsx render ba nhánh workspace là ba cây KHÁC KIỂU, nên đổi
       workspace là Header (và UpdateBanner trong nó) UNMOUNT. State trong component chết theo,
       còn LAST_CHECK_KEY đã ghi nên lượt mount lại bị chính nhịp 20 h chặn — dải «có bản mới»
       biến mất tới hôm sau chỉ vì một cú bấm tab. Banner phải sống qua remount bằng cache CẤP
       MODULE, và KHÔNG được tốn thêm một lượt hỏi mạng nào (nhịp 20 h là bất biến).
       LƯU Ý THỨ TỰ: bốn phép dưới để cache module ở trạng thái «✕ đã bấm» — mọi phép mount
       UpdateBanner thêm vào sau này phải đứng TRƯỚC khối này, hoặc tự biết cache còn dấu cũ. */
    window.localStorage.clear();
    catTauri(() => ({ state: 'available', currentVersion: '2.0.0', currentBuild: 'old 2026-08-22T04:31', latest: BAN }));
    ({ h, r } = await veBang());
    check('(chuẩn bị) dải hiện trước cú đổi workspace', /2\.0\.1/.test(h.textContent ?? ''), JSON.stringify(h.textContent));
    await act(async () => { r.unmount(); });          // đổi workspace = Header unmount
    const hoiTruocRemount = soLanHoi;
    ({ h, r } = await veBang());                      // quay lại = Header mount lại, mốc 20 h còn tươi
    check('đổi workspace rồi quay lại → dải VẪN hiện (vẽ từ cache cấp module)',
      /2\.0\.1/.test(h.textContent ?? ''), JSON.stringify(h.textContent));
    check('… và mount lại KHÔNG tốn thêm lượt hỏi mạng (nhịp 20 h nguyên vẹn)',
      soLanHoi === hoiTruocRemount, `${soLanHoi - hoiTruocRemount} lượt hỏi thừa`);

    // ✕ «đóng cho PHIÊN NÀY» phải giữ lời QUA remount y hệt: không được để cú đổi workspace
    // «mở lại» thứ người dùng vừa đóng — lời hứa hai-nút của chính doc UpdateBanner.
    const nutX = nut(/Đóng dải báo|Dismiss/i);
    check('nút ✕ có mặt trên dải sau remount', !!nutX, 'không thấy nút ✕');
    if (nutX) await act(async () => { nutX.click(); }); // thiếu nút thì phép trên đã đỏ — đừng crash cả gate
    check('bấm ✕ → dải đóng cho phiên này', (h.textContent ?? '') === '', JSON.stringify(h.textContent));
    await act(async () => { r.unmount(); });
    ({ h, r } = await veBang());
    check('✕ giữ lời QUA cú đổi workspace — dải không tái xuất trong phiên',
      (h.textContent ?? '') === '', JSON.stringify(h.textContent));
    await act(async () => { r.unmount(); });

    delete (globalThis as any).window.__TAURI_INTERNALS__;
  }

  /* ── 6. Mũi Y: lô dựng gallery cũng phải chặn cú đóng cửa sổ ────────────────────────────── */
  console.log('6. gallery — ⌘Q giữa lô dựng gallery phải HỎI, không giết ngang');
  {
    const { xuLyYeuCauDong } = await vite.ssrLoadModule('/src/lib/flushOnCloseCore.ts');
    const ers = await vite.ssrLoadModule('/src/lib/exportRunState.ts');
    const grs = await vite.ssrLoadModule('/src/lib/galleryRunState.ts');

    /* Cửa IPC giả đặt ĐÚNG chỗ `@tauri-apps/api/core` đọc (`core.js:202`) — không mock module,
       nên `pushNativeBusy` đi thật tới sát mép invoke, kể cả cú `await import()` của nó. */
    const nhatKyBusy: boolean[] = [];
    (globalThis as any).window.__TAURI_INTERNALS__ = {
      invoke: async (cmd: string, args: any) => {
        if (cmd !== 'set_engine_busy') throw new Error(`lệnh lạ: ${cmd}`);
        nhatKyBusy.push(!!args.busy);
        return null;
      },
    };
    /* Gương của `UiBusy` bên Rust: giá trị CUỐI mà frontend đã báo. */
    const busyRust = () => nhatKyBusy.length > 0 && nhatKyBusy[nhatKyBusy.length - 1];
    const doiBusy = async (mong: boolean) => {
      for (let i = 0; i < 200 && busyRust() !== mong; i += 1) {
        await new Promise((r) => setTimeout(r, 5));
      }
      return busyRust() === mong;
    };

    /* Bản mô phỏng `confirm_quit_if_busy` (lib.rs): KHÔNG bận → true NGAY, không hộp thoại; bận
       → hiện hộp thoại và trả theo nút người dùng bấm. Đếm `soLanHoiNguoiDung` là cách DUY NHẤT
       phân biệt «đóng thẳng» với «hỏi rồi bấm Thoát» — hai ca đó cùng ra kết quả 'thoat'. */
    let soLanHoiNguoiDung = 0;
    const dongCuaSo = async (nutBam: 'Thoát' | 'Ở lại') => {
      const nhatKy: string[] = [];
      const kq = await xuLyYeuCauDong({
        preventDefault: () => nhatKy.push('preventDefault'),
        hoiTruocKhiThoat: async () => {
          if (!busyRust()) return true;
          soLanHoiNguoiDung += 1;
          return nutBam === 'Thoát';
        },
        cacViec: [async () => { nhatKy.push('flush'); }],
        destroy: () => { nhatKy.push('destroy'); },
        tranMs: 50,
        setTimeout: (fn: () => void, ms: number) => setTimeout(fn, ms),
      });
      return { kq, nhatKy };
    };

    // ĐỐI CHỨNG ÂM đầu bài: chưa có lô nào → đóng THẲNG, không một câu hỏi.
    const truocLo = await dongCuaSo('Ở lại');
    check('chưa có lô gallery → đóng THẲNG, không hỏi',
      truocLo.kq === 'thoat' && soLanHoiNguoiDung === 0 && truocLo.nhatKy.includes('destroy'),
      `${truocLo.kq} · ${soLanHoiNguoiDung} lượt hỏi · ${truocLo.nhatKy.join('→')}`);

    grs.datDangChayGallery(true);
    check('bật lô gallery → Rust được báo bận (set_engine_busy true)',
      await doiBusy(true), JSON.stringify(nhatKyBusy));

    const giuaLo = await dongCuaSo('Ở lại');
    check('⌘Q giữa lô gallery → HỎI trước; «Ở lại» không đụng cửa sổ, không flush',
      giuaLo.kq === 'o-lai' && soLanHoiNguoiDung === 1 && !giuaLo.nhatKy.includes('destroy'),
      `${giuaLo.kq} · ${soLanHoiNguoiDung} lượt hỏi · ${giuaLo.nhatKy.join('→')}`);

    const thoatThat = await dongCuaSo('Thoát');
    check('… bấm «Thoát» thì vẫn thoát được (hỏi ≠ khoá cửa sổ)',
      thoatThat.kq === 'thoat' && soLanHoiNguoiDung === 2
        && thoatThat.nhatKy.join('→') === 'preventDefault→flush→destroy',
      `${soLanHoiNguoiDung} lượt hỏi · ${thoatThat.nhatKy.join('→')}`);

    // Cờ gallery chỉ nói với Rust: cửa đổi workspace đã tự đọc `dangChayGallery()`, cộng cả hai
    // chỗ là đếm đúp — đúng lý do `setStoreJobRunning` cũng đứng ngoài `isDialogExportRunning`.
    check('cờ gallery KHÔNG rò sang isDialogExportRunning (chống đếm đúp)',
      ers.isDialogExportRunning() === false);

    // Hai lô chồng nhau: gallery xong mà hộp thoại Xuất còn chạy thì VẪN phải bận.
    ers.setDialogExportRunning(true);
    grs.datDangChayGallery(false);
    check('gallery xong nhưng hộp thoại Xuất còn lô → VẪN bận (gộp bằng OR, không phải cờ cuối thắng)',
      busyRust() === true, JSON.stringify(nhatKyBusy));
    ers.setDialogExportRunning(false);
    check('hết mọi lô → Rust được báo hết bận', await doiBusy(false), JSON.stringify(nhatKyBusy));

    /* ĐỐI CHỨNG ÂM cuối bài: hết bận thì cú đóng đi THẲNG trở lại — cờ không kẹt. So với SỐ ĐẾM
       NGAY TRƯỚC chứ không với hằng 2: phép thử phải đứng được một mình, không mượn lịch sử của
       mấy phép trên (chúng đỏ thì phép này cũng đỏ theo, và đó là một phép thử nói dối). */
    const hoiTruocDo = soLanHoiNguoiDung;
    const sauLo = await dongCuaSo('Ở lại');
    check('sau khi mọi lô xong → đóng THẲNG trở lại (cờ không kẹt)',
      sauLo.kq === 'thoat' && soLanHoiNguoiDung === hoiTruocDo && sauLo.nhatKy.includes('destroy'),
      `${sauLo.kq} · ${soLanHoiNguoiDung - hoiTruocDo} lượt hỏi thừa`);

    delete (globalThis as any).window.__TAURI_INTERNALS__;
  }

  await vite.close();
}

if (failures.length > 0) {
  console.error(`\n✗ ${failures.length} phép thử trượt: ${failures.join(' · ')}`);
  process.exit(1);
}
console.log('\n✓ check:shell xanh.');
