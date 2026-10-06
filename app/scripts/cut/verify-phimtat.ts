/**
 * GATE `check:cut:phimtat` — SỔ PHÍM PHẢI LÀ BẢN SAO CỦA SỰ THẬT, KHÔNG PHẢI DANH SÁCH ƯỚC MƠ.
 *
 *   npx tsx scripts/cut/verify-phimtat.ts
 *
 * ═══════════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO CÓ GATE NÀY (mũi CHỌN-VÀ-PHÍM, 12/09)
 * ═══════════════════════════════════════════════════════════════════════════════════════════════
 * `src/lib/phimTat/dangKy.ts` tuyên bố ở đầu file: «Ai gỡ một handler thì phải gỡ dòng của nó ở
 * đây», và từng hứa có một cổng canh chiều ngược lại. Đếm bằng máy ngày 12/09: trong toàn bộ script
 * `check:*` của `app/package.json` KHÔNG có cổng nào làm việc ấy. Tức cái luật đứng sau cả bảng
 * phím của app — «bảng này là bản sao của sự thật» — chỉ được giữ bằng TRÍ NHỚ, trong khi chú thích thì nói với người sau rằng đã có người canh. Một chú
 * thích nói dối về cổng còn nguy hơn không có chú thích.
 *
 * Cái hại dựng lại được: một lượt sửa gỡ handler mà bỏ sót dòng sổ ⇒ bảng phím bày ra một hàng,
 * Boss gán cho nó một tổ hợp mình thích, bấm — không gì xảy ra, không thông báo. Tệ hơn: tổ hợp
 * ấy giờ đã bị một dòng CHẾT chiếm chỗ trong băng va chạm, mang tên một việc đã chết.
 *
 * ═══════════════════════════════════════════════════════════════════════════════════════════════
 * HAI VẾ, VÌ SỔ CÓ HAI QUYỂN VÀ HAI CÁCH TRA
 * ═══════════════════════════════════════════════════════════════════════════════════════════════
 * · VẾ A — `lib/phimTat/dangKy.ts` (chung · retouch · download · minimax). Bốn hook tra id bằng
 *   `case 'literal'`, nên phép hỏi đúng là «chuỗi id này có xuất hiện ở đâu trên cây mã ngoài hai
 *   file sổ không?».
 * · VẾ B — Fast Cut. KHÔNG tra được bằng cách ấy: `cutDinhNghia()` sinh id bằng `` `cut.${d.id}` ``
 *   nên chuỗi "cut.playPause" không tồn tại ở BẤT KỲ đâu trong `src/`. Quét một vế là mù đúng
 *   phạm vi LỚN NHẤT (30 trong 78 dòng) — và đúng phạm vi đã đẻ ra tiền lệ `showShortcuts` 07/09.
 *   Vế B vì thế so thẳng id của `SHORTCUT_DEFINITIONS` với nhãn `case '…'` trong switch của
 *   `useKeyboardShortcuts.ts`, HAI CHIỀU: id thiếu `case` là dòng chết, `case` thiếu id là mã mồ
 *   côi (một handler không phím nào với tới).
 *
 * ═══════════════════════════════════════════════════════════════════════════════════════════════
 * BA CÁI BẪY ĐÃ SẬP THẬT LÚC DỰNG GATE NÀY, VÀ CÁCH CHẶN
 * ═══════════════════════════════════════════════════════════════════════════════════════════════
 *  1. ĐỌC SỔ BẰNG `traVeTatCa()` LÀ SAI HAI LẦN. Hàm ấy XOÁ SẠCH tuỳ chỉnh phím của người dùng,
 *     và nó `window.dispatchEvent` không rào `typeof window` nên gọi từ node trần là ReferenceError.
 *     Gate này ĐỌC TĨNH bằng regex trên nguồn hai file sổ: không chạm `localStorage`, không cần
 *     jsdom, vài chục mili-giây, và quan trọng nhất — không đụng một bit nào của máy Boss.
 *  2. `PhimTatToanApp.tsx` KHÔNG ĐƯỢC LOẠI khỏi corpus. Cách hiểu tự nhiên «loại hai file trong
 *     components/phimtat/» làm gate ĐỎ OAN ở `chung.bangPhim`, vì handler THẬT của dòng ấy nằm
 *     trong chính `PhimTatToanApp.tsx`. Danh sách loại trừ đúng và duy nhất là hai file SỔ:
 *     `lib/phimTat/dangKy.ts` và `components/phimtat/HopPhimTat.tsx` (bảng vẽ, không phải handler).
 *  3. CHÚ THÍCH KHÔNG PHẢI HANDLER. `shortcutBindings.ts` nhắc chữ `chung.bangPhim` trong một khối
 *     chú thích; nhận nó là «có nơi đọc» thì gate xanh trên một dòng đã chết. Corpus vì thế được
 *     bóc chú thích trước khi quét — cùng phép `boChuThich` mà `verify-fc-state.ts` đã phải dựng
 *     vì đúng lý do ấy.
 *
 * ═══════════════════════════════════════════════════════════════════════════════════════════════
 * ĐỐI CHỨNG DƯƠNG CHẠY MỖI LƯỢT, TRONG CHÍNH SCRIPT (luật mẫu-số-0 của kho)
 * ═══════════════════════════════════════════════════════════════════════════════════════════════
 * Một cổng chỉ biết xanh là một cổng mù. Mỗi lượt chạy, gate tự gieo lỗi vào bản sao TRONG BỘ NHỚ
 * của dữ liệu nó vừa đọc và đòi chính biểu thức đo ấy phải ĐỎ:
 *   · một id bịa (`retouch.khongCoThat`) phải ra 0 nơi đọc;
 *   · một id thật phải ra ≥ 1 nơi đọc (đối chứng âm — chặn ca corpus rỗng);
 *   · một id Fast Cut bịa phải bị vế B kết là «dòng chết»;
 *   · một `case` bịa phải bị vế B kết là «mã mồ côi»;
 *   · sổ quét ra 0 dòng, hoặc switch quét ra 0 `case` ⇒ ĐỎ ngay (bàn đo hỏng, không phải mã hỏng).
 */

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const APP = resolve(HERE, '..', '..');
const SRC = join(APP, 'src');

const SO_CHUNG = join(SRC, 'lib', 'phimTat', 'dangKy.ts');
const SO_CUT = join(SRC, 'cut', 'shortcuts', 'shortcutBindings.ts');
const HOOK_CUT = join(SRC, 'cut', 'hooks', 'useKeyboardShortcuts.ts');
/** Hai file SỔ — và CHỈ hai file ấy. Xem bẫy 2 ở đầu file trước khi thêm bớt dòng nào ở đây. */
const LOAI_TRU = new Set([SO_CHUNG, join(SRC, 'components', 'phimtat', 'HopPhimTat.tsx')]);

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

/** Bóc chú thích — bẫy 3. Bóc thô chỉ có thể làm phép CHẶT hơn, không bao giờ lỏng hơn. */
function boChuThich(ma: string): string {
  return ma.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/[^\n]*/g, ' ');
}

function duyet(thuMuc: string): string[] {
  const ra: string[] = [];
  for (const ten of readdirSync(thuMuc)) {
    const p = join(thuMuc, ten);
    if (statSync(p).isDirectory()) ra.push(...duyet(p));
    else if (/\.tsx?$/.test(p)) ra.push(p);
  }
  return ra;
}

interface DongSo {
  id: string;
  coDinh: boolean;
}

/**
 * Mọi object literal `{ … id: '…' … }` của sổ chung.
 *
 * Các dòng ấy KHÔNG có ngoặc nhọn lồng nhau, nên `[^{}]*` là đủ và đúng — nó cũng chính là thứ
 * chặn regex ăn lan qua cả file.
 */
function docSoChung(ma: string): DongSo[] {
  const ra: DongSo[] = [];
  for (const m of boChuThich(ma).matchAll(/\{[^{}]*?\bid:\s*'([^']+)'[^{}]*?\}/g)) {
    ra.push({ id: m[1], coDinh: /\bcoDinh:\s*true\b/.test(m[0]) });
  }
  return ra;
}

async function main(): Promise<void> {
  console.log('\n═══ SỔ PHÍM ↔ HANDLER: mọi dòng bày ra phải có việc thật ═══');

  const maSoChung = readFileSync(SO_CHUNG, 'utf8');
  const maSoCut = readFileSync(SO_CUT, 'utf8');
  const maHook = boChuThich(readFileSync(HOOK_CUT, 'utf8'));

  /* ── CORPUS: cả cây `src/`, đã bóc chú thích, trừ hai file sổ ───────────────────────────── */
  const corpus = duyet(SRC)
    .filter((f) => !LOAI_TRU.has(f))
    .map((f) => ({ f, ma: boChuThich(readFileSync(f, 'utf8')) }));

  console.log('\n─── §0 · đối chứng dương: bàn đo có thấy gì không\n');
  check('[đối chứng dương] corpus có file để quét', corpus.length > 50, `${corpus.length} file`);

  /* ══════════════════════════════════════════════════════════════════════════════════════════
     VẾ A · chung · retouch · download · minimax — mỗi id phải grep ra ≥ 1 nơi đọc
     ══════════════════════════════════════════════════════════════════════════════════════════ */
  console.log('\n─── §A · sổ chung: mọi id gán được phải có handler đang sống\n');
  const dongChung = docSoChung(maSoChung);
  check('[đối chứng dương] đọc được sổ chung', dongChung.length >= 40, `${dongChung.length} dòng`);

  /** `cut.*` đi vế B (id sinh động), `coDinh` không gán được nên không có ô nào để bấm hụt. */
  const canCanh = dongChung.filter((d) => !d.coDinh && !d.id.startsWith('cut.'));
  check('[đối chứng dương] có dòng để canh sau khi bỏ `coDinh` và `cut.*`',
    canCanh.length >= 30, `${canCanh.length} dòng`);

  const noiDoc = (id: string): string[] =>
    corpus.filter(({ ma }) => ma.includes(id)).map(({ f }) => relative(APP, f));

  const chet: string[] = [];
  for (const d of canCanh) {
    const noi = noiDoc(d.id);
    if (noi.length === 0) chet.push(d.id);
  }
  check(`A1 · cả ${canCanh.length} dòng gán được của sổ chung đều có nơi đọc`,
    chet.length === 0, chet.length ? `dòng CHẾT: ${chet.join(', ')}` : '');

  /* ══════════════════════════════════════════════════════════════════════════════════════════
     VẾ B · Fast Cut — sổ ↔ `case` trong switch, HAI CHIỀU
     ══════════════════════════════════════════════════════════════════════════════════════════ */
  console.log('\n─── §B · sổ Fast Cut ↔ switch của useKeyboardShortcuts, hai chiều\n');
  const idCut = [...boChuThich(maSoCut).matchAll(/\{\s*id:\s*'([^']+)'\s*,\s*group:/g)].map((m) => m[1]);
  const caseCut = [...maHook.matchAll(/case\s+'([A-Za-z0-9_]+)'\s*:/g)].map((m) => m[1]);
  check('[đối chứng dương] đọc được sổ Fast Cut', idCut.length >= 30, `${idCut.length} id`);
  check('[đối chứng dương] đọc được switch của hook', caseCut.length >= 30, `${caseCut.length} case`);

  const tapCase = new Set(caseCut);
  const tapId = new Set(idCut);
  const thieuCase = idCut.filter((id) => !tapCase.has(id));
  const moCoi = caseCut.filter((c) => !tapId.has(c));
  check(`B1 · cả ${idCut.length} id trong SHORTCUT_DEFINITIONS đều có \`case\` trong switch`,
    thieuCase.length === 0, thieuCase.length ? `dòng CHẾT: ${thieuCase.join(', ')}` : '');
  check(`B2 · cả ${caseCut.length} \`case\` của switch đều có dòng trong sổ`,
    moCoi.length === 0, moCoi.length ? `mã MỒ CÔI: ${moCoi.join(', ')}` : '');

  /* ══════════════════════════════════════════════════════════════════════════════════════════
     §C · ĐỐI CHỨNG — gieo lỗi vào bản sao trong bộ nhớ, đòi chính biểu thức trên phải ĐỎ
     ══════════════════════════════════════════════════════════════════════════════════════════ */
  console.log('\n─── §C · đối chứng: bàn đo có mắt không\n');
  check('C1 · [đối chứng DƯƠNG] một id BỊA không có nơi đọc nào ⇒ phép A1 thấy nó chết',
    noiDoc('retouch.khongCoThat').length === 0);
  check('C2 · [đối chứng ÂM] một id THẬT vẫn có nơi đọc ⇒ phép A1 không kết oan cả làng',
    canCanh.length > 0 && noiDoc(canCanh[0].id).length >= 1,
    `${canCanh[0]?.id} → ${noiDoc(canCanh[0]?.id ?? '').join(', ') || '(không thấy)'}`);
  check('C3 · [đối chứng DƯƠNG] một id Fast Cut BỊA ⇒ vế B kết là dòng chết',
    [...idCut, 'phimKhongCoThat'].filter((id) => !tapCase.has(id)).join(',') === 'phimKhongCoThat');
  check('C4 · [đối chứng DƯƠNG] một `case` BỊA ⇒ vế B kết là mã mồ côi',
    [...caseCut, 'caseKhongCoThat'].filter((c) => !tapId.has(c)).join(',') === 'caseKhongCoThat');

  /* ══════════════════════════════════════════════════════════════════════════════════════════
     §D · HÀNH VI THẬT CỦA BA PHÍM MŨI NÀY ĐỤNG TỚI — phép thử hành vi ĐẦU TIÊN của bảng phím
     ══════════════════════════════════════════════════════════════════════════════════════════
     Cả sổ Fast Cut trước 12/09 KHÔNG có một phép thử hành vi nào: gate cut chỉ bấm Escape. Thêm
     một dòng vào một vùng trần là nuôi lỗi tái phát, nên lượt này để lại một bàn đo bấm PHÍM
     THẬT trên DOM thật (jsdom) — `useKeyboardShortcuts` gắn listener ở pha CAPTURE trên `window`,
     nên một `KeyboardEvent` dựng đúng `code` là đi hết đường như ngón tay Boss.

     ĐỐI CHỨNG ĐỎ ĐÃ CHẠY THẬT 12/09 (gieo lỗi, chạy lại, đọc số, hoàn nguyên): bỏ nhánh
     `event.repeat` của hai case zoom ⇒ D5 ĐỎ, thang đo ra 68 thay vì 50 (ba nấc thay vì không
     nấc nào); trả `toggleKeep` về `if (state.selectedSegmentId)` ⇒ D2 ĐỎ, sáu clip vẫn GIỮ
     nguyên (V im lặng khi đi bằng bàn phím). 16/18. */
  console.log('\n─── §D · bấm phím thật trên DOM thật\n');
  {
    const { moMoiTruong } = await import('./dom-that');
    const { win } = moMoiTruong();
    const React = await import('react');
    const { act } = React;
    const { createRoot } = await import('react-dom/client');
    /* QUA VITE, KHÔNG QUA `import()` TRẦN: cây import của `useKeyboardShortcuts` chạm
       `services/projectFile` → `src/store/useStore.ts` (store Retouch), file ấy đọc
       `import.meta.env.DEV` lúc import và Node trần ném «Cannot read properties of undefined
       (reading 'DEV')» — gate chết trước phép đầu tiên. Cùng đường mà `verify-hop-render.tsx`
       và `verify-encoder-ui.tsx` đã đi. React/ReactDOM vẫn nạp trần: vite externalise chúng nên
       hai đường trỏ về CÙNG một instance. */
    const { createServer } = await import('vite');
    const vite = await createServer({
      configFile: false,
      root: APP,
      logLevel: 'error',
      appType: 'custom',
      /* `ws: false` ngoài `hmr: false`: đây là MÁY ĐANG LÀM VIỆC của Boss và dev server thật có
         thể đang giữ cổng 24678 — bản không có dòng này in «Port 24678 is already in use» giữa
         bảng kết quả. Gate không được chạm một cổng nào của người khác. */
      server: { middlewareMode: true, hmr: false, ws: false },
      define: { __APP_VERSION__: '"0.0.0"' },
      /* Cache RA NGOÀI `node_modules/.vite` (HM-FC-34): trong worktree làn, `node_modules` là liên kết về
         kho chính — thiếu dòng này thì mỗi lượt gate ghi lại `.vite/deps` của kho chính (đo: mtime đổi đúng
         phút chạy gate). Cùng khuôn `verify-hop-render.tsx`. */
      cacheDir: process.env.SKY_VITE_CACHE || join(tmpdir(), 'sky-phimtat-vite'),
    });
    try {
      const { useStore } = await vite.ssrLoadModule('/src/cut/store/useStore.ts');
      const { useKeyboardShortcuts } = await vite.ssrLoadModule('/src/cut/hooks/useKeyboardShortcuts.ts');
      const S = () => useStore.getState();

      const Vo = () => {
        const ref = React.useRef<HTMLDivElement>(null);
        useKeyboardShortcuts({ enabled: true, timelinePaneRef: ref });
        return React.createElement('div', { ref });
      };
      const host = win.document.createElement('div');
      win.document.body.appendChild(host);
      const root = createRoot(host);
      await act(async () => {
        root.render(React.createElement(React.StrictMode, null, React.createElement(Vo)));
      });

      const bamPhim = async (code: string, repeat = false) => {
        await act(async () => {
          win.dispatchEvent(new win.KeyboardEvent('keydown', {
            code, key: code, bubbles: true, cancelable: true, repeat,
          }));
        });
      };
      const dungLo = () => {
        useStore.setState({
          segments: Array.from({ length: 6 }, (_, i) => ({
            id: `k-${i}`, tag: `Clip ${i + 1}`, startTime: i * 4, endTime: i * 4 + 4,
            timelineStart: i * 4, isRetained: true, overlayIds: [], musicIds: [],
            isSource: false, sourceId: 'nguon-k',
          })),
          selectedSegmentIds: [], selectedSegmentId: null, selectionAnchorId: null,
          selectedOverlayId: null, selectedMusicTrackId: null,
          undoStack: [], redoStack: [], currentTime: 0, timelineZoom: 50,
        });
      };
      const giu = (id: string) => S().segments.find((x: { id: string }) => x.id === id)?.isRetained;
      const co = () => JSON.stringify(S().segments.map((x: { id: string; isRetained: boolean }) => `${x.id}:${x.isRetained}`));

      dungLo();
      check('[đối chứng dương] bàn phím đã gắn và dàn cảnh dựng được 6 clip', S().segments.length === 6);

      dungLo();
      S().chonSegmentTheoKhung(['k-1', 'k-2', 'k-3', 'k-4'], false);
      await bamPhim('KeyV');
      check('D1 · quây 4 clip rồi bấm V ⇒ CẢ BỐN đổi cờ GIỮ/BỎ, trong MỘT mục hoàn tác',
        [giu('k-1'), giu('k-2'), giu('k-3'), giu('k-4')].every((x) => x === false) && S().undoStack.length === 1,
        `${co()} · undo ${S().undoStack.length}`);

      dungLo();
      S().setCurrentTime(9);
      await bamPhim('KeyV');
      check('D2 · KHÔNG chọn gì, đầu phát đứng trên clip thứ ba ⇒ V ăn vào ĐÚNG clip ấy (phím hết hứa suông)',
        giu('k-2') === false && giu('k-1') === true && giu('k-3') === true, co());

      dungLo();
      S().chonSegmentTheoKhung(['k-1', 'k-2', 'k-3'], false);
      await bamPhim('Delete');
      check('D3 · Delete với 3 clip đang chọn ⇒ mất cả ba, một mục hoàn tác (cùng cửa `xoaVungChon` với nút và menu)',
        S().segments.length === 3 && S().undoStack.length === 1,
        `còn ${S().segments.length} · undo ${S().undoStack.length}`);

      dungLo();
      await bamPhim('Equal');
      const sauPhongTo = S().timelineZoom;
      await bamPhim('Minus');
      const sauThuNho = S().timelineZoom;
      check('D4 · `=` phóng to đúng MỘT nấc 6 (cùng nấc hai nút ±), `−` thu nhỏ đúng một nấc',
        sauPhongTo === 56 && sauThuNho === 50, JSON.stringify({ sauPhongTo, sauThuNho }));

      dungLo();
      await bamPhim('Equal', true);
      await bamPhim('Equal', true);
      await bamPhim('Equal', true);
      check('D5 · GIỮ phím `=` (event.repeat) KHÔNG bơm thang đo — một cú bấm là một nấc',
        S().timelineZoom === 50, `${S().timelineZoom}`);

      await act(async () => { root.unmount(); });
      host.remove();
    } finally {
      // Luật kho: mọi việc nền phải có người đóng. Vite giữ watcher + worker, không đóng là rò.
      await vite.close();
    }
  }

  console.log(
    `\n${hong.length === 0 ? '✓' : '✗'} SỔ PHÍM — ${dem - hong.length}/${dem} phép thử` +
      ` (${canCanh.length} dòng sổ chung · ${idCut.length} dòng Fast Cut)` +
      (hong.length ? `\n\nĐỎ:\n  · ${hong.join('\n  · ')}` : ''),
  );
  if (hong.length) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
