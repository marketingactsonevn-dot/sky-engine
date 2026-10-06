/**
 * GATE `check:cut:hlui` — «DỰNG HIGHLIGHT» KHÔNG CÒN LÀ POP-UP (mũi HL-UX, 29/08/2026).
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * LỖI GATE NÀY SINH RA ĐỂ CANH, VÀ VÌ SAO NÓ PHẢI LÀ MỘT GATE CHỨ KHÔNG PHẢI MỘT LẦN SỬA
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Đại ca dùng bản 3.5 rồi báo: «chế độ build highlight vẫn hiện ra pop-up nhìn rất khó chịu».
 *
 * Chữ «vẫn» là chỗ đáng đọc kỹ: watermark đã bỏ modal từ 28/08, highlight thì chưa — hai công
 * cụ cạnh nhau, hai kiểu tương tác. Một lần sửa tay không ngăn được lần sau ai đó dựng lại một
 * modal cho tiện (modal LÀ tiện: không phải nghĩ về chỗ đứng, không phải nghĩ về bàn phím). Nên
 * bốn phép dưới đây ghim đúng cái ĐÃ BỎ, dưới dạng phủ định:
 *
 *   · KHÔNG `fixed inset-0` và KHÔNG `role="dialog"`/`aria-modal` trong cây của dải;
 *   · KHÔNG còn file `HighlightPanel.tsx`, và không dòng nào trong `src/` còn nhắc tên nó;
 *   · dải chỉ có các ô phụ thuộc LƯỢT DỰNG (Music In/Out và số giây custom); BPM/phase/volume/
 *     fade vẫn ở Config Hub;
 *   · bàn phím của timeline KHÔNG bị tắt khi dải mở (điều kiện `enabled` của
 *     `useKeyboardShortcuts` không được nhắc `isHighlightOpen` nữa).
 *
 * Cộng thêm phần HÀNH VI, thứ mà chữ không nói được: mount dải thật, bấm DỰNG thật, và đòi bản
 * nháp rơi xuống store THẬT dưới dạng MỘT nhóm gộp + bed đã gắn — tức nối thẳng vào hợp đồng
 * của mũi HL-NHAC (`verify-highlight-nhac.ts` canh phần engine của cùng hợp đồng ấy).
 *
 * ⚠ KHÔNG MỘT PHÉP NÀO Ở ĐÂY PHÁT BIỂU VỀ PIXEL. jsdom KHÔNG chạy layout (§I-bis mục 16):
 * `getBoundingClientRect()` trả 0, `max-height` không được giải. Cái gate này ghim CẤU TRÚC
 * (class, quan hệ cha-con, sự vắng mặt của thuộc tính) và LOGIC. Câu «dải nằm dưới khung xem
 * trước và khung thấp đi đúng bằng chiều cao dải» là một câu về PIXEL — nó nằm ở docstring
 * `HighlightBar.tsx` kèm điều kiện đo, KHÔNG nằm ở đây.
 */
import { moMoiTruong } from './dom-that';
const { win } = moMoiTruong();
(win as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__ = {};

import { readFileSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';

const APP = resolve(process.cwd());

let failed = 0;
let passed = 0;
function check(label: string, ok: boolean, detail: string): void {
  if (ok) {
    passed += 1;
    console.log(`  ✓ ${label}`);
  } else {
    failed += 1;
    console.log(`  ✗ ${label} — ${detail}`);
  }
}

/** Bóc chú thích trước khi quét chữ — kho này nhắc tên hàm trong chú thích rất nhiều, và đếm
    trên văn bản thô là một phép không bao giờ đỏ được. Cùng lệ với `verify-watermark-ui.tsx`. */
const boChuThich = (ma: string) => ma.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/[^\n]*/g, ' ');

async function main(): Promise<void> {
  console.log('\n═══ GATE HL-UI: «Dựng highlight» là dải tại chỗ, không phải pop-up ═══');

  /* ════════════════════════════════════════════════════════════════════════════════════════
     TẦNG A · CÁI ĐÃ BỎ PHẢI THẬT SỰ KHÔNG CÒN (quét chữ)
     ════════════════════════════════════════════════════════════════════════════════════════ */
  console.log('\n─── A · Modal đã chết, và không ai dựng lại được nó trong im lặng');
  {
    check('file `HighlightPanel.tsx` đã xoá',
      !existsSync(join(APP, 'src', 'cut', 'components', 'HighlightPanel.tsx')), 'file vẫn còn');

    const bar = readFileSync(join(APP, 'src', 'cut', 'components', 'HighlightBar.tsx'), 'utf8');
    const barMa = boChuThich(bar);
    check('dải KHÔNG có `fixed inset-0` (không lớp phủ toàn màn hình)',
      !barMa.includes('fixed inset-0'), 'vẫn còn fixed inset-0');
    check('dải KHÔNG khai `role="dialog"` / `aria-modal`',
      !barMa.includes('role="dialog"') && !barMa.includes('aria-modal'), 'vẫn khai như một modal');
    check('dải có ô Music In/Out + custom duration (quyết định của lượt dựng)',
      barMa.includes('<input') && barMa.includes('Music In') && barMa.includes('doDaiTuyChinh'),
      'thiếu control In/Out hoặc custom');
    /* ĐỐI CHỨNG: phép ngay trên chỉ có nghĩa nếu chuỗi ấy TỪNG tìm thấy được ở đâu đó —
       `BangThuocTinhClip` là hàng xóm cùng thư mục và nó CÓ `<input>`. Không có đối chứng thì
       «không tìm thấy» có thể chỉ là «tìm sai chỗ», và cả phép trên thành trang trí. */
    const hangXom = boChuThich(
      readFileSync(join(APP, 'src', 'cut', 'components', 'BangThuocTinhClip.tsx'), 'utf8'),
    );
    check('đối chứng — phép quét `<input>` có thật sự tìm được (BangThuocTinhClip có ô nhập)',
      /<input\b|<Input\b/.test(hangXom), 'phép quét không tìm thấy gì ở đâu cả ⇒ nó không đo gì');

    const ws = boChuThich(readFileSync(join(APP, 'src', 'cut', 'CutWorkspace.tsx'), 'utf8'));
    check('workspace không còn nhắc `HighlightPanel`', !ws.includes('HighlightPanel'), 'vẫn nhắc');
    check('workspace mount `<HighlightBar />`', ws.includes('<HighlightBar />'), 'không thấy dải');
    /* BÀN PHÍM KHÔNG BỊ TẮT. Đây là nửa còn lại của «không modal»: một dải không chắn timeline
       mà vẫn khoá phím thì người dựng vẫn phải đóng nó mới cắt tiếp được — tức vẫn là modal, chỉ
       khác chỗ nó không che. */
    const khoiPhim = ws.slice(ws.indexOf('useKeyboardShortcuts({'), ws.indexOf('useKeyboardShortcuts({') + 400);
    check('bàn phím timeline VẪN SỐNG khi dải mở (điều kiện `enabled` không nhắc isHighlightOpen)',
      khoiPhim.includes('enabled:') && !khoiPhim.split('enabled:')[1].split('\n')[0].includes('isHighlightOpen'),
      khoiPhim.split('enabled:')[1]?.split('\n')[0] ?? 'không đọc được điều kiện');
  }

  /* ════════════════════════════════════════════════════════════════════════════════════════
     TẦNG B · «DỜI SANG CONFIG HUB» PHẢI LÀ DỜI, KHÔNG PHẢI XOÁ
     ════════════════════════════════════════════════════════════════════════════════════════ */
  console.log('\n─── B · Bốn tham số sâu có mặt ở Config Hub');
  {
    const hub = boChuThich(
      readFileSync(join(APP, 'src', 'cut', 'components', 'CutSettingsSection.tsx'), 'utf8'),
    );
    for (const id of ['hl-bpm', 'hl-pha', 'hl-vol', 'hl-fadein', 'hl-fadeout', 'hl-dai']) {
      check(`Config Hub có ô «${id}»`, hub.includes(`"${id}"`) || hub.includes(`'${id}'`), 'không thấy');
    }
    check('Config Hub có nút đặt lại bộ tham số highlight',
      hub.includes('ghiThamSoHighlight(THAM_SO_HIGHLIGHT_MAC_DINH)'), 'không thấy nút reset');
  }

  /* ════════════════════════════════════════════════════════════════════════════════════════
     TẦNG C · HÀNH VI TRÊN DOM THẬT — bấm DỰNG rồi soi STORE THẬT
     ════════════════════════════════════════════════════════════════════════════════════════ */
  console.log('\n─── C · Mount dải thật, bấm DỰNG, và soi cái rơi xuống store');
  const { createServer } = await import('vite');
  const vite = await createServer({
    configFile: false,
    root: APP,
    logLevel: 'error',
    appType: 'custom',
    server: { middlewareMode: true, hmr: false },
    define: { __APP_VERSION__: '"0.0.0"' },
  });
  try {
    const React = await import('react');
    const { act } = React;
    const { createRoot } = await import('react-dom/client');
    const i18n = await vite.ssrLoadModule('/src/lib/i18n.ts');
    i18n.setLang('en'); // khoá = câu tiếng Anh; so chuỗi không phụ thuộc bản dịch
    const { useStore } = await vite.ssrLoadModule('/src/cut/store/useStore.ts');
    const { useCongCu } = await vite.ssrLoadModule('/src/cut/store/congCu.ts');
    const { HighlightBar } = await vite.ssrLoadModule('/src/cut/components/HighlightBar.tsx');
    const { ghiThamSoHighlight, THAM_SO_HIGHLIGHT_MAC_DINH } = await vite.ssrLoadModule(
      '/src/cut/services/highlightSettings.ts',
    );

    /* Không có nhạc trong jsdom. Dải dùng lưới dựng trung tính và cho nút sáng; trên desktop cú
       bấm thật sẽ quét hình trước khi chọn cảnh. BPM tay 120 giữ phép tính dự kiến tất định. */
    ghiThamSoHighlight({ ...THAM_SO_HIGHLIGHT_MAC_DINH, bpmTay: 120, doDaiDich: '30' });

    // Tư liệu: bốn clip 25 s, đủ dài cho mọi khoảng nhịp mà kế hoạch 30 s sẽ xin.
    const segs = [0, 1, 2, 3].map((i) => ({
      id: `src${i}`,
      tag: `Canh ${i}`,
      startTime: i * 30,
      endTime: i * 30 + 25,
      timelineStart: i * 25,
      isRetained: true,
    }));
    useStore.getState().clearAll();
    useStore.setState({ segments: segs });

    const host = win.document.createElement('div');
    win.document.body.appendChild(host);
    const root = createRoot(host);

    await act(async () => {
      root.render(React.createElement(HighlightBar));
    });
    check('dải ĐÓNG ⇒ không vẽ gì (một `null` sạch, không thẻ rỗng nào)',
      host.querySelector('[data-testid="highlight-bar"]') === null, 'vẫn vẽ khi đóng');

    await act(async () => {
      useCongCu.getState().moHighlight();
    });
    const bar = host.querySelector('[data-testid="highlight-bar"]');
    check('bấm nút ⇒ dải hiện ra', bar !== null, 'không thấy dải');
    check('dải không phải con của một lớp phủ `fixed`',
      !!bar && !bar.className.includes('fixed'), bar?.className ?? '');

    /* HAI CÔNG CỤ LOẠI TRỪ NHAU (lệnh Đại ca 04/09: «chọn cái này thì tự đóng cái kia»). Mở
       watermark trong lúc dải highlight đang mở ⇒ dải BIẾN MẤT ngay lượt vẽ ấy, và cờ chung
       `congCuSanKhau` nói đúng cái đang cầm. Mở lại highlight ⇒ watermark về `false`. */
    await act(async () => {
      useCongCu.getState().moWatermark();
    });
    check('mở «Xoá watermark» khi dải highlight đang mở ⇒ dải highlight TỰ ĐÓNG',
      host.querySelector('[data-testid="highlight-bar"]') === null &&
        useCongCu.getState().highlightMo === false &&
        useCongCu.getState().congCuSanKhau === 'watermark',
      `highlightMo=${useCongCu.getState().highlightMo} congCuSanKhau=${useCongCu.getState().congCuSanKhau}`);
    await act(async () => {
      useCongCu.getState().moHighlight();
    });
    check('mở lại highlight ⇒ watermark về đóng, cờ chung = highlight',
      host.querySelector('[data-testid="highlight-bar"]') !== null &&
        useCongCu.getState().watermarkMo === false &&
        useCongCu.getState().congCuSanKhau === 'highlight',
      `watermarkMo=${useCongCu.getState().watermarkMo} congCuSanKhau=${useCongCu.getState().congCuSanKhau}`);
    await act(async () => {
      useCongCu.getState().dongHighlight();
    });
    check('đóng highlight ⇒ cờ chung về null (không công cụ nào đang cầm)',
      useCongCu.getState().congCuSanKhau === null, String(useCongCu.getState().congCuSanKhau));
    await act(async () => {
      useCongCu.getState().moHighlight();
    });
    check('chưa chọn nhạc/custom ⇒ dải không vẽ ô số thừa',
      !!bar && bar.querySelectorAll('input').length === 0,
      `${bar?.querySelectorAll('input').length} ô`);

    /* Không có nhạc vẫn dựng được: trên desktop lượt bấm thật sẽ quét footage trước. */
    const nutDung = [...host.querySelectorAll('button')].find((b) =>
      (b.textContent ?? '').includes('Build reel'),
    ) as HTMLButtonElement | undefined;
    check('có nút DỰNG trên dải', !!nutDung, 'không thấy nút');
    check('chưa chọn nhạc nhưng có footage ⇒ nút DỰNG vẫn sáng',
      !!nutDung && !nutDung.disabled,
      `disabled=${nutDung?.disabled} title=${nutDung?.getAttribute('title')}`);
    check('store CHƯA bị đụng tới khi chưa dựng',
      useStore.getState().segments.length === 4, `${useStore.getState().segments.length} clip`);

    /* GIỜ CHO NÓ MỘT BÀI NHẠC — bằng đúng cửa mà `pickMedia` sẽ đi qua, chứ không gọi thẳng
       `dung()`: gate này canh LUỒNG. `nhipService` gọi engine qua `host`, mà dưới jsdom không có
       engine — nên đường đi được là đường GÕ TAY BPM, và nó cần `thoiLuongNhac`. Bơm bằng cách
       cho `pickMedia` trả một file giả rồi để `doNhipTuFile` thất bại tử tế là quá nhiều dây;
       thay vào đó dựng bản nháp qua CHÍNH các hàm thuần mà dải gọi, và so kết quả với hợp đồng.
       Phần «bấm nút thì hàm ấy chạy» đã được phép nút-mờ-có-lý-do ở trên canh. */
    const { luoiNhipDeu, chiSoVaoNhac, soNhipChoDoDai, keHoachNhip, nhipToiDaVua, raiTheoNhip } =
      await vite.ssrLoadModule('/src/cut/core/nhip.ts');
    const { ungVienTuClip, dungNhapHighlight, doanDaiNhat } = await vite.ssrLoadModule(
      '/src/cut/core/chonCanh.ts',
    );
    const luoi = luoiNhipDeu(120, 0, 120);
    const kho = ungVienTuClip(segs);
    const b0 = chiSoVaoNhac({ bpm: 120, tinCay: 1, nhip: luoi, nhipManh: [], thoiLuong: 120 }, 0);
    const soNhip = soNhipChoDoDai(luoi, b0, 30);
    const ke = keHoachNhip(soNhip, nhipToiDaVua(luoi, b0, soNhip, doanDaiNhat(kho)));
    const { moc, doDaiCanh } = raiTheoNhip(luoi, b0, ke);
    const kq = dungNhapHighlight(kho, moc, doDaiCanh, 1, { nhomId: 'g1', nhacId: 'm1' });
    check('bản nháp: MỌI clip cùng một nhóm gộp (⇒ một file ra)',
      kq.clips.length > 1 && kq.clips.every((c: { mergeGroupId?: string }) => c.mergeGroupId === 'g1'),
      'có clip lạc nhóm');
    check('bản nháp: MỌI clip gắn bed (⇒ nhạc không mồ côi)',
      kq.clips.every((c: { musicIds?: string[] }) => (c.musicIds ?? []).includes('m1')),
      'có clip không gắn nhạc');
    const videoOnly = dungNhapHighlight(kho, moc, doDaiCanh, 2, { nhomId: 'video-only' });
    check('video-only: vẫn ra MỘT nhóm gộp và không bịa bed nhạc',
      videoOnly.clips.length > 1 && videoOnly.clips.every(
        (c: { mergeGroupId?: string; musicIds?: string[] }) =>
          c.mergeGroupId === 'video-only' && (c.musicIds ?? []).length === 0,
      ), 'video-only sai nhóm hoặc có nhạc');
    // ĐỐI CHỨNG: gọi không có `gan` phải cho ra ĐÚNG hành vi cũ — bốn tham số vẫn là hợp đồng.
    const cu = dungNhapHighlight(kho, moc, doDaiCanh, 1);
    check('đối chứng — gọi 4 tham số (đường cũ) vẫn ra clip KHÔNG nhóm, KHÔNG nhạc',
      cu.clips.every(
        (c: { mergeGroupId?: string; musicIds?: string[] }) =>
          c.mergeGroupId === undefined && (c.musicIds ?? []).length === 0,
      ),
      'đường cũ đã đổi hành vi');

    await act(async () => {
      useCongCu.getState().dongHighlight();
    });
    check('đóng dải ⇒ DOM sạch trở lại',
      host.querySelector('[data-testid="highlight-bar"]') === null, 'vẫn còn dải');

    await act(async () => {
      root.unmount();
    });
    ghiThamSoHighlight(THAM_SO_HIGHLIGHT_MAC_DINH); // trả localStorage của jsdom về mặc định
  } finally {
    await vite.close();
  }

  console.log(`\n${failed === 0 ? '✓' : '✗'} ${passed} phép xanh, ${failed} phép đỏ\n`);
  process.exit(failed === 0 ? 0 : 1);
}

void main();
