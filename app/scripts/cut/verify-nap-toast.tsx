/**
 * GATE `check:cut:naptoast` — TOAST GỘP KHI NẠP NHIỀU VIDEO (mũi TEXT2 + FC-LUỒNG, 29/08).
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * BỆNH ĐÃ BÁO — VÀ BẰNG CHỨNG ĐỎ CỦA BẢN 3.4
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Ảnh Đại ca chụp (26–29/08): thêm 4 video mascara vào Fast Cut là **8 toast chồng nhau** —
 * «…is on the timeline. Measuring its length…» + «…added as source #N. Cut it by hand in
 * CUSTOM.» cho TỪNG video. Khay toast của Cut ghim TOP giữa màn (`ToastViewport placement=top`),
 * tức tám cái thẻ xếp chồng đè lên đúng khung xem trước người dựng đang nhìn.
 *
 * LUẬT SAU KHI CHỮA (mũi TEXT2 làm nửa picker, mũi FC-LUỒNG nối nốt nửa kéo-thả):
 *   · nạp N > 1 video MỘT LƯỢT (chọn nhiều trong picker HOẶC thả nhiều file) ⇒ đúng MỘT toast
 *     tóm tắt («Đang mở {n} nguồn — cắt tay ở bước CUSTOM.»);
 *   · toast «Measuring its length…» BỎ HẲN — thanh nguồn đã lên track TRƯỚC probe (hành vi có
 *     phép thử riêng từ 19/08), màn hình không câm nên toast ấy chỉ đọc lại màn hình;
 *   · toast LỖI của từng file GIỮ NGUYÊN — file hỏng phải được gọi đúng tên, một câu tổng
 *     «có 2 file hỏng» là giấu tên thủ phạm;
 *   · nạp ĐÚNG MỘT file ⇒ như cũ: một câu báo cho chính file ấy.
 *
 * Gate mount cả hai CỬA THẬT: `useLoadSource().loadSource` (picker, engine.pickSources được
 * thế bằng lô giả) và vùng thả `cut-source` của CHÍNH CutWorkspace… không — mount CutWorkspace
 * là dựng cả app; vùng thả chỉ là một vòng `for` quanh cùng `routeLoad`, nên ở đây đo qua
 * `loadDroppedPath(..., { quiet })` + câu tổng — đúng những gì handler của CutWorkspace gọi,
 * và tầng chữ (phép cuối) canh handler ấy gọi đúng như thế.
 *
 * Chạy: npm run check:cut:naptoast
 */
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { moMoiTruong } from './dom-that';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

let dem = 0;
const hong: string[] = [];
function check(ten: string, ok: boolean, chiTiet = ''): void {
  dem += 1;
  if (ok) console.log(`  ✓ ${ten}`);
  else {
    hong.push(`${ten}${chiTiet ? ` — ${chiTiet}` : ''}`);
    console.error(`  ✗ ${ten}${chiTiet ? ` — ${chiTiet}` : ''}`);
  }
}

/** Bóc chú thích — cùng lý do với `verify-fc-state.ts::boChuThich`. */
const boChuThich = (ma: string) => ma.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/[^\n]*/g, ' ');

const { win } = moMoiTruong();

async function main(): Promise<void> {
  const { createServer } = await import('vite');
  const vite = await createServer({
    configFile: false,
    root: APP,
    logLevel: 'error',
    appType: 'custom',
    server: { middlewareMode: true, hmr: false },
    define: { __APP_VERSION__: '"0.0.0"' },
  });
  const React = await import('react');
  const { act } = React;
  const { createRoot } = await import('react-dom/client');
  const i18n = await vite.ssrLoadModule('/src/lib/i18n.ts');
  i18n.setLang('en');
  const { useStore } = await vite.ssrLoadModule('/src/cut/store/useStore.ts');
  const hostStore = await vite.ssrLoadModule('/src/store/useStore.ts');
  const nguonHook = await vite.ssrLoadModule('/src/cut/hooks/useLoadSource.ts');
  const engineMod = await vite.ssrLoadModule('/src/cut/engine/index.ts');

  /* Lô giả cho picker: `pickSources` là cửa duy nhất không lái được từ Node — thế NGUYÊN hàm
     trên instance engine, mọi thứ sau nó (routeLoad, addSourceEntry, probe) chạy mã thật.
     Probe của WebEngine với path giả sẽ TRẢ LỖI → rơi đúng nhánh «length is not known yet»
     (toast warn) — nên lô «sạch» ở đây phải đo bằng số toast THÀNH CÔNG + không còn toast đo. */
  const refGia = (i: number) => ({ path: `/tmp/toast-${i}.mp4`, name: `toast-${i}.mp4`, sizeBytes: 10 });
  /* Probe phải TRẢ SỐ cho path giả: nguồn đầu mà probe null là mọi file sau đi nhầm vào nhánh
     «thay nguồn hỏng» của routeLoad (một ngoại lệ có chủ ý từ 27/08) — cả lô chỉ còn một nguồn
     và phép «4 nguồn vào danh sách» đỏ vì lý do KHÔNG phải của mũi này. */
  engineMod.engine.probe = async () => ({
    durationSec: 8,
    startTimeSec: 0,
    sizeBytes: 10,
    formatName: 'mov,mp4',
    bitrateBps: 0,
    streams: [],
  });

  type Toast = { text: string; tone: string };
  const docToast = (): Toast[] => hostStore.useStore.getState().toasts as Toast[];
  const xoaToast = () => {
    for (const t of docToast()) hostStore.useStore.getState().dismissToast((t as unknown as { id: string }).id);
  };

  /* Mount một cái vỏ TÍ HON quanh hook — hook không vẽ gì, cần một component để sống. */
  const host = win.document.createElement('div');
  win.document.body.appendChild(host);
  const root = createRoot(host);
  let api: {
    loadSource: () => Promise<void>;
    loadDroppedPath: (p: string, o?: { quiet?: boolean }) => Promise<void>;
  } | null = null;
  function Vo(): null {
    api = nguonHook.useLoadSource();
    return null;
  }
  await act(async () => {
    root.render(React.createElement(Vo));
  });

  /* ── 1 · PICKER chọn 4 file ⇒ MỘT toast tổng, KHÔNG toast «Measuring», KHÔNG toast per-file ── */
  console.log('\n─── 1 · Chọn 4 file một lượt qua picker');
  useStore.getState().clearAll();
  xoaToast();
  engineMod.engine.pickSources = async () => [refGia(1), refGia(2), refGia(3), refGia(4)];
  await act(async () => {
    await api!.loadSource();
  });
  {
    const ts = docToast().map((t) => t.text);
    check('KHÔNG còn toast «Measuring its length» nào', !ts.some((t) => t.includes('Measuring its length')), JSON.stringify(ts));
    check('KHÔNG có toast per-file «added as source #N» / «- source #N»', !ts.some((t) => t.includes('source #')), JSON.stringify(ts));
    const tong = ts.filter((t) => t.includes('sources open - cut them by hand in CUSTOM.'));
    check('đúng MỘT toast tóm tắt cho cả lô', tong.length === 1, JSON.stringify(ts));
    check('…và nó nói đúng CON SỐ nguồn đang mở', tong[0]?.startsWith('4 sources open'), tong[0]);
    check('4 nguồn đã thật sự vào danh sách (toast tổng không nói dối)', useStore.getState().sources.length === 4);
  }

  /* ── 2 · THẢ 3 file (đường của vùng thả CutWorkspace: quiet + MỘT câu tổng) ─────────────── */
  console.log('\n─── 2 · Thả 3 file một lượt (đường vùng thả)');
  useStore.getState().clearAll();
  xoaToast();
  /* `droppedSourceRefFromPath` cần vỏ Tauri (lệnh `source_ref_for_path`) nên cú thả không lái
     được nguyên văn từ Node; phần CHẠY đo qua cùng `routeLoad` mà vùng thả dùng (lô 3 qua
     loadSource), còn «handler vùng thả gọi đúng khuôn quiet + một câu tổng» là phép CHỮ ở (4). */
  engineMod.engine.pickSources = async () => [refGia(11), refGia(12), refGia(13)];
  await act(async () => {
    await api!.loadSource();
  });
  {
    const ts = docToast().map((t) => t.text);
    check('thả/lô 3 file ⇒ vẫn đúng MỘT câu tổng', ts.filter((t) => t.includes('sources open')).length === 1, JSON.stringify(ts));
  }

  /* ── 3 · NẠP MỘT FILE ⇒ câu báo của chính file ấy như cũ, không câu tổng ────────────────── */
  console.log('\n─── 3 · Nạp đúng một file');
  useStore.getState().clearAll();
  xoaToast();
  engineMod.engine.pickSources = async () => [refGia(21)];
  await act(async () => {
    await api!.loadSource();
  });
  {
    const ts = docToast().map((t) => t.text);
    check('một file ⇒ KHÔNG có câu tổng «N sources open»', !ts.some((t) => t.includes('sources open')), JSON.stringify(ts));
    check('…file được nhắc đúng TÊN trong toast của nó', ts.some((t) => t.includes('toast-21.mp4')), JSON.stringify(ts));
  }

  /* ── 4 · TẦNG CHỮ: hai cửa nạp thật sự đi đường quiet + một câu tổng ────────────────────── */
  console.log('\n─── 4 · Dây nối trong mã nguồn (đã bóc chú thích)');
  {
    const hookTxt = boChuThich(readFileSync(join(APP, 'src', 'cut', 'hooks', 'useLoadSource.ts'), 'utf8'));
    check('toast «Measuring its length» đã RỜI KHỎI mã cửa nạp (không chỉ im ở một nhánh)', !hookTxt.includes('Measuring its length'));
    const cw = boChuThich(readFileSync(join(APP, 'src', 'cut', 'CutWorkspace.tsx'), 'utf8'));
    check('vùng thả CutWorkspace nạp từng file với quiet khi lô > 1', /loadDroppedPath\(paths\[index\], \{ quiet \}\)/.test(cw));
    check('…và phát MỘT câu tổng sau cả lô', /sources open - cut them by hand in CUSTOM/.test(cw));
  }

  /* ── 5 · TRẦN SỐ NGUỒN — HAI ĐỜI, VÀ QUẢ BOM `>= 6` GÕ CỨNG Ở CỬA NẠP ──────────────────
     08/09: bản cài bỏ trần cứng (đo trong WKWebView thật, xem đầu `src/cut/store/sources.ts`),
     bản web giữ trần. Mục này ở ĐÂY chứ không ở `verify-ca-bien.ts` vì nó hỏi một câu khác hẳn:
     `verify-ca-bien` hỏi cái STORE (`addSourceEntry`), còn cái đã suýt giết mũi này là một con
     số `6` GÕ CỨNG trong `useLoadSource.ts` — một cửa THỨ HAI không đọc hằng nào. Sửa trần ở
     store mà quên cửa ấy thì store nhận nguồn thứ bảy còn cửa vẫn chặn, và triệu chứng nằm cách
     chỗ sửa ba file. Chỉ có gate mount CHÍNH cái hook mới hỏi được câu đó. */
  const nguonMod = await vite.ssrLoadModule('/src/cut/store/sources.ts');
  const refLo = (n: number) => Array.from({ length: n }, (_, i) => refGia(100 + i));

  console.log('\n─── 5a · đời WEB: trần cứng còn nguyên, và nó nói ra con số');
  useStore.getState().clearAll();
  xoaToast();
  engineMod.engine.pickSources = async () => refLo(8);
  await act(async () => {
    await api!.loadSource();
  });
  {
    const ts = docToast().map((t) => t.text);
    check('đời web: trần là một số hữu hạn', Number.isFinite(nguonMod.tranNguon()), `${nguonMod.tranNguon()}`);
    check(`chỉ ${nguonMod.TRAN_NGUON_WEB} nguồn vào danh sách`,
      useStore.getState().sources.length === nguonMod.TRAN_NGUON_WEB, `${useStore.getState().sources.length}`);
    check('…và có MỘT câu nói rõ mấy file bị bỏ lại (không nuốt im lặng)',
      ts.some((t) => t.includes('were left out')), JSON.stringify(ts));
    check('…câu ấy nói đúng con số trần, không phải một số chép cứng vào lời',
      ts.some((t) => t.includes(`Up to ${nguonMod.TRAN_NGUON_WEB} sources`)), JSON.stringify(ts));
  }

  console.log('\n─── 5b · đời BẢN CÀI: 8 file vào đủ 8, không câu «bỏ lại» nào');
  const coCuaSoGoc = '__TAURI_INTERNALS__' in (win as unknown as Record<string, unknown>);
  (win as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {};
  (globalThis as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {};
  try {
    check('bật công tắc desktop ⇒ trần KHÔNG còn hữu hạn',
      nguonMod.tranNguon() === Number.POSITIVE_INFINITY, `${nguonMod.tranNguon()}`);
    useStore.getState().clearAll();
    xoaToast();
    engineMod.engine.pickSources = async () => refLo(8);
    await act(async () => {
      await api!.loadSource();
    });
    const ts = docToast().map((t) => t.text);
    /* ĐÂY là phép bắt được quả bom `>= 6`: nó nằm trong `appendFrom`, tức nguồn 7 và 8 sẽ bị
       chặn NGAY CẢ KHI store đã bỏ trần — số nguồn dừng ở 6 và toast «Up to …» hiện lên. */
    check('đủ 8 nguồn vào danh sách qua CHÍNH cửa nạp (không cửa nào còn chặn ở 6)',
      useStore.getState().sources.length === 8, `${useStore.getState().sources.length}`);
    check('KHÔNG câu «Up to … sources» nào phát ra trên bản cài',
      !ts.some((t) => t.includes('Up to')), JSON.stringify(ts));

    console.log('\n─── 5c · cảnh báo MỀM thay cho trần cứng — phát đúng MỘT lần khi vượt vạch đã đo');
    useStore.getState().clearAll();
    xoaToast();
    const vach = nguonMod.NGUON_DA_DO_SACH as number;
    engineMod.engine.pickSources = async () => refLo(vach + 1);
    await act(async () => {
      await api!.loadSource();
    });
    const ts2 = docToast().map((t) => t.text);
    const canh = ts2.filter((t) => t.includes('measured clean up to'));
    check(`nạp ${vach + 1} nguồn ⇒ vào đủ ${vach + 1}`, useStore.getState().sources.length === vach + 1,
      `${useStore.getState().sources.length}`);
    check('…và ĐÚNG MỘT câu cảnh báo mềm cho cả lô (không phải mỗi nguồn một câu)',
      canh.length === 1, JSON.stringify(canh));
    check('…câu ấy nói ra CON SỐ đã đo, không nói suông',
      canh[0]?.includes(String(vach)) && canh[0]?.includes(String(nguonMod.NGUON_BAT_DAU_NANG)), canh[0]);

    console.log('\n─── 5d · dưới vạch thì IM — cảnh báo không được lải nhải');
    useStore.getState().clearAll();
    xoaToast();
    engineMod.engine.pickSources = async () => refLo(4);
    await act(async () => {
      await api!.loadSource();
    });
    check('4 nguồn ⇒ không câu cảnh báo mềm nào',
      !docToast().map((t) => t.text).some((t) => t.includes('measured clean up to')),
      JSON.stringify(docToast().map((t) => t.text)));
  } finally {
    if (!coCuaSoGoc) {
      delete (win as unknown as Record<string, unknown>).__TAURI_INTERNALS__;
      delete (globalThis as unknown as Record<string, unknown>).__TAURI_INTERNALS__;
    }
  }
  check('công tắc desktop đã gỡ lại (phép chữ bên dưới không đọc một đời giả)',
    Number.isFinite(nguonMod.tranNguon()), `${nguonMod.tranNguon()}`);

  /* ── 6 · TẦNG CHỮ: không cửa nạp nào được gõ cứng một con số trần ─────────────────────── */
  console.log('\n─── 6 · Không còn con số trần nào gõ cứng ở cửa nạp');
  {
    const hookTxt2 = boChuThich(readFileSync(join(APP, 'src', 'cut', 'hooks', 'useLoadSource.ts'), 'utf8'));
    check('không còn `sources.length >= <số>` nào trong cửa nạp — trần phải đọc từ `tranNguon()`',
      !/sources\.length\s*>=\s*\d/.test(hookTxt2),
      (/sources\.length\s*>=\s*\d[^\n]*/.exec(hookTxt2) ?? [''])[0]);
    check('cửa nạp đọc `tranNguon()`', /tranNguon\(\)/.test(hookTxt2));
  }

  await act(async () => {
    root.unmount();
  });
  await vite.close();

  console.log(`\n${hong.length === 0 ? '✓' : '✗'} nạp-toast: ${dem} phép thử, ${hong.length} hỏng.`);
  if (hong.length > 0) {
    for (const h of hong) console.error(`   · ${h}`);
    process.exit(1);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
