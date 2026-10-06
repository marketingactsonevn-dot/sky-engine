/**
 * ════════════════════════════════════════════════════════════════════════════════════════════════
 * GATE ANIMATION — «app RẢNH thì phải ĐỨNG YÊN» (mũi S5-ANIMATION, 08/09) · `npm run check:animation`
 * ════════════════════════════════════════════════════════════════════════════════════════════════
 *
 * VÌ SAO PHẢI CÓ GATE NÀY KHI ĐÃ CÓ `check:pin`.
 * `check:pin` đếm `setInterval`/`setTimeout`/`rAF` trong **jsdom**, và chính nó thú nhận vùng mù
 * ở đầu `scripts/retouch/do-pin.ts`: jsdom không chạy cascade Tailwind nên `animate-spin` /
 * `animate-pulse` **vô hình** ở đó. Vùng mù ấy không phải giả thuyết — nó đã lớn lên trong im
 * lặng: sổ tay ngày 30/08 ghi «16 animate-spin + 5 animate-pulse, soát BẰNG TAY»; đếm lại hôm
 * nay (08/09) bằng `grep -rno "animate-spin" app/src | wc -l` ra **20**, `animate-pulse` ra **6
 * chỗ mã thật**. Tức 5 chỗ mới lặng lẽ vào trong mười ngày, đúng thứ sổ đã cảnh báo: «ai thêm một
 * spinner thường trực sẽ không bị ai chặn».
 *
 * Một animation CSS vô hạn lúc rảnh KHÔNG rẻ hơn một `setInterval`: nó bắt compositor thức dậy
 * mỗi khung hình, và trên máy pin nó là một cái quạt chạy suốt. Nên câu hỏi «lúc rảnh còn cái gì
 * đang quay» phải được hỏi ở nơi DUY NHẤT trả lời được: một trình duyệt thật, bằng
 * `document.getAnimations()`.
 *
 * ────────────────────────────────────────────────────────────────────────────────────────────────
 * BỐN PHÉP, VÀ VÌ SAO ĐÚNG BỐN PHÉP ẤY
 * ────────────────────────────────────────────────────────────────────────────────────────────────
 *   ANI-00  ĐỐI CHỨNG DƯƠNG CỦA MÁY ĐO, ĐI TRƯỚC MỌI PHÉP KHÁC. Tự thả HAI con mồi rồi đòi
 *           `document.getAnimations()` bắt được cả hai:
 *             · mồi Tailwind (`class="animate-spin"`) — chết nghĩa là cascade Tailwind không
 *               sống trên bàn cân, tức ba phép dưới đang đo một app KHÔNG CÓ CSS;
 *             · mồi CSS thuần (`@keyframes` tự chèn) — chết nghĩa là chính `getAnimations()` mù.
 *           Hai con mồi tách được hai bệnh ấy ra. Không có phép này thì «0 animation lúc rảnh»
 *           vì máy đo mù xanh y hệt «0 animation» vì app im — đúng chữ của `check-pin.ts` PIN-00,
 *           and §C-39 of `docs/BAY-NATIVE.md`: an uncomposited window returns all zeros that
 *           describe THE WINDOW and say nothing about the app.
 *           Phép này còn in `reduceMotion`: nếu môi trường tự khai `prefers-reduced-motion:
 *           reduce` thì khối `src/index.css` ép mọi animation về `0.01ms` + 1 vòng, và mồi sẽ
 *           `finished` chứ không `running` ⇒ ĐỎ ngay, không kịp sinh ra một bảng số xanh giả.
 *
 *   ANI-01  BỐN WORKSPACE RẢNH ⇒ 0 ANIMATION ĐANG CHẠY. `retouch` · `cut` · `download` ·
 *           `minimax` (KHÔNG phải 'design' — design là một SECTION trong retouch, xem
 *           `Workspace` ở `src/lib/types.ts`), cộng một chốt thứ năm là retouch§design vì bảng
 *           Thiết kế có spinner riêng. Mỗi hàng in kèm SỐ NODE DOM của workspace ấy: một
 *           workspace không mount được sẽ «im» một cách hoàn hảo, và không có cột node thì cái
 *           im ấy đội lốt màu xanh.
 *
 *   ANI-02  NGOẠI LỆ PHẢI CÓ TÊN, KHÔNG ĐƯỢC LỌC THEO CLASS. Danh sách miễn trừ lúc rảnh là
 *           RỖNG — kể cả `.progress-indeterminate`, animation duy nhất được phép sống qua
 *           `prefers-reduced-motion` (`src/index.css`, khối «Reduced motion»): nó chỉ được sống
 *           khi CÓ VIỆC ĐANG CHẠY, nên chỗ của nó là ANI-03 chứ không phải một suất miễn.
 *           Chip `motion-safe:animate-pulse` của `CutBrandStatus` chỉ nhấp khi FFmpeg THIẾU (và
 *           Download báo khi yt-dlp thiếu): phép này ĐẶT store về «hai công cụ có mặt» trước khi
 *           ANI-01 đo, và in ra đã đặt được hay chưa. Lọc thầm theo class là cách một gate tự
 *           làm mình mù ba tháng sau.
 *
 *   ANI-03  ĐỐI CHỨNG DƯƠNG Ở TẦNG APP — BẬN THÌ PHẢI CÓ. Lật một cờ bận THẬT của store
 *           (một mục hàng chờ Download ở trạng thái `downloading` ⇒ `QueueItemRow` vẽ
 *           `<Loader2 className="animate-spin">`) rồi đòi đếm được ≥ 1. Thiếu phép này thì một
 *           bộ lọc viết sai thành «luôn rỗng» sẽ xanh vĩnh viễn — cùng cái bẫy PIN-04 đã tả.
 *           ANI-00 chứng minh MÁY ĐO thấy được mồi của chính nó; ANI-03 chứng minh nó thấy được
 *           animation do MÃ APP đẻ ra, đi qua React + Tailwind thật. Hai câu khác nhau.
 *
 * ────────────────────────────────────────────────────────────────────────────────────────────────
 * BA ĐỐI CHỨNG ĐỎ ĐÃ CHẠY THẬT (08/09, cùng lệnh, Chrome `--headless=new`, cửa sổ 1440×900)
 * ────────────────────────────────────────────────────────────────────────────────────────────────
 * Một cổng phải ĐỎ ĐƯỢC ở cả ba đường nó có thể hỏng, không phải chỉ ở đường dễ nhất.
 *
 *   0 · MÃ SẠCH → 8 hàng XANH, exit 0. Node: retouch 1125 · retouch§design 439 · cut 481 ·
 *       download 224 · minimax 232; `dangChay` = 0 ở cả năm; ANI-03 = 4 (hai `spin`, hai
 *       `indeterminate`); `reduceMotion = false`, `tongAnim = 2` (đúng hai con mồi, tức app
 *       thật sự IM lúc ANI-00 chạy).
 *
 *   1 · APP MỌC MỘT SPINNER THƯỜNG TRỰC → ANI-01 phải đỏ.
 *       `PipelineBar.tsx:625` sửa `{spinning ? (` thành `{(spinning || true) ? (` (bốn chip
 *       bước của Fast Cut quay vĩnh viễn) ⇒ hàng `ANI-01 ranh · cut` ĐỎ: `dangChay 4`,
 *       `vinhVien 4`, node 481 → 487, `loi` chỉ đúng
 *       `svg.lucide-loader-circle.size-3.5.animate-spin ← span.flex.h-control-chip ←
 *       button.relative.flex ← nav.flex.items-stretch`, exit 1. Hoàn tác ⇒ XANH, node về 481.
 *       (Lượt đầu thử ở `Header.tsx:992` KHÔNG đỏ và đó là một bài học đáng giữ: nút «Kiểm tra
 *       lại» của engine không mount lúc rảnh, nên một đối chứng đỏ đặt ở đó chỉ chứng minh
 *       được rằng nó không chứng minh gì. Cột `node` là thứ nói ra điều ấy — 1125 y nguyên.)
 *
 *   2 · MÔI TRƯỜNG NÓI DỐI (`prefers-reduced-motion: reduce`) → ANI-00 phải đỏ TRƯỚC khi kịp in
 *       một bảng xanh. Chạy `CHROME_BIN=<bọc --force-prefers-reduced-motion>` ⇒ hàng duy nhất
 *       in ra là ANI-00 với `moiTailwind: khong-thay`, `moiThuan: khong-thay`,
 *       `reduceMotion: true`, `tongAnim: 0`, exit 1. Đây cũng là câu trả lời ĐO ĐƯỢC cho câu
 *       hỏi để ngỏ của kế hoạch: headless Chrome mặc định KHÔNG tự khai `reduce`.
 *
 *   3 · BỘ LỌC CỦA CHÍNH MÁY ĐO MÙ → ANI-03 phải đỏ. Sửa `dangChay()` thành
 *       `.filter(() => false)` ⇒ năm hàng ANI-01 vẫn XANH (xanh giả, đúng như dự đoán) nhưng
 *       `ANI-03 doi-chung-ban` ĐỎ với `dangChay 0` · `chiTiet '(rỗng)'`, exit 1. Đây là bằng
 *       chứng bằng số rằng năm ô xanh kia không phải xanh vì một `filter` viết sai.
 *
 * ────────────────────────────────────────────────────────────────────────────────────────────────
 * VÌ SAO FILE NÀY NẰM TRONG `scripts/` CHỨ KHÔNG TRONG `src/` (khác `src/tukiem/coveThat.ts`)
 * ────────────────────────────────────────────────────────────────────────────────────────────────
 * `coveThat.ts` phải ở `src/` vì cùng bộ câu hỏi ấy còn phải chạy trong WKWebView của BẢN CÀI.
 * Bộ câu hỏi ở đây thì không: nó hỏi về cascade CSS + compositor, và cả hai đã trả lời đủ trong
 * Chrome. Để nó ngoài `src/` là giữ cho bản cài không mọc thêm một byte nào vì một cái gate —
 * `tsconfig.json` vẫn hút `scripts` vào `npm run typecheck`, nên nó không mất người canh.
 *
 * CHẠY:  npm run check:animation        (Chrome thật, ~1 phút)
 */
import { useStore } from '../../src/store/useStore';
import { useStore as useCutStore } from '../../src/cut/store/useStore';
import { useStore as useDownloadStore } from '../../src/download/store/useStore';
import type { QueueItem } from '../../src/download/core/types';

/** Một hàng kết quả. `loi` có mặt = cả lượt chạy ĐỎ (luật của `chay-ban-can.mjs`). */
export interface Hang {
  phep: string;
  [k: string]: unknown;
}

const nghi = (ms = 0): Promise<void> => new Promise((r) => setTimeout(r, ms));
/** rAF (sắp vẽ) + `setTimeout 0` (đã vẽ) — đúng nhịp một khung hình thật đi qua. */
const sauKhiVe = (): Promise<void> =>
  new Promise((r) => requestAnimationFrame(() => setTimeout(() => r(), 0)));

/* ════════════════════════════════════════════════════════════════════════════════════════════════
 * MÁY ĐO
 * ══════════════════════════════════════════════════════════════════════════════════════════════ */

interface MoTaAnim {
  /** Tên `@keyframes` (CSSAnimation), tên thuộc tính (CSSTransition), hoặc `(script)`. */
  ten: string;
  loai: string;
  /** `true` = `iterations: Infinity` — thứ KHÔNG BAO GIỜ tự tắt. */
  vinhVien: boolean;
  ms: number;
  /** Đủ để nhảy thẳng tới chỗ mã: thẻ + class + chuỗi tổ tiên. */
  the: string;
  duong: string;
}

/** Chuỗi tổ tiên gọn — trả lời «cái đang quay nằm ở góc nào của màn». */
function duongDan(el: Element | null, muc = 4): string {
  const ra: string[] = [];
  let cur: Element | null = el;
  for (let i = 0; cur && i < muc; i += 1) {
    const cls = (cur.getAttribute('class') ?? '').trim().split(/\s+/).slice(0, 2).join('.');
    const dat = [...cur.attributes].find((a) => a.name.startsWith('data-'));
    ra.push(`${cur.tagName.toLowerCase()}${cls ? '.' + cls : ''}${dat ? `[${dat.name}]` : ''}`);
    cur = cur.parentElement;
  }
  return ra.join(' ← ');
}

function moTa(a: Animation): MoTaAnim {
  const eff = a.effect as KeyframeEffect | null;
  const el = (eff?.target ?? null) as Element | null;
  const t = eff?.getTiming();
  const lap = t?.iterations ?? 1;
  /* `animationName` / `transitionProperty` chỉ có trên hai lớp con; `in` là cách hỏi không cần
     `instanceof` (an toàn cả khi trình duyệt chưa khai lớp con ra global). */
  const ten =
    'animationName' in a
      ? String((a as unknown as { animationName: string }).animationName)
      : 'transitionProperty' in a
        ? `transition:${String((a as unknown as { transitionProperty: string }).transitionProperty)}`
        : '(script)';
  return {
    ten,
    loai: a.constructor.name,
    vinhVien: lap === Infinity,
    ms: typeof t?.duration === 'number' ? Math.round(t.duration) : -1,
    the: el
      ? `${el.tagName.toLowerCase()}.${String(el.getAttribute('class') ?? '(khong-class)').trim().split(/\s+/).slice(0, 4).join('.')}`
      : '(khong-the)',
    duong: duongDan(el?.parentElement ?? null),
  };
}

/**
 * MỌI ANIMATION ĐANG CHẠY, KỂ CẢ TRANSITION.
 *
 * KHÔNG lọc bớt transition: một `transition` kẹt cũng là một thứ đang bắt compositor thức, và
 * lọc nó đi là mở sẵn một cửa hậu. Transition chỉ sống 150 ms trong app này (`duration-150`),
 * nên sau `sauKhiVe()` + 600 ms lắng thì nó đã `finished` — thứ còn sót lại sau ngần ấy là thứ
 * đáng hỏi.
 */
function dangChay(): MoTaAnim[] {
  return document
    .getAnimations()
    .filter((a) => a.playState === 'running')
    .map(moTa);
}

/** Đợi cây React commit xong + cascade áp xong + transition của cú đổi vỏ chạy hết. */
async function lang(ms = 600): Promise<void> {
  await sauKhiVe();
  await nghi(ms);
  await sauKhiVe();
}

/* ════════════════════════════════════════════════════════════════════════════════════════════════
 * ANI-00 · ĐỐI CHỨNG DƯƠNG CỦA MÁY ĐO
 * ══════════════════════════════════════════════════════════════════════════════════════════════ */

const KEYFRAMES_MOI = 'sky-moi-do-animation';

/**
 * Thả hai con mồi, hỏi máy đo có thấy không, rồi dọn sạch.
 *
 * Mồi phải NẰM TRONG CÂY và không `display:none` — animation CSS không chạy trên phần tử không
 * có hộp. `position:fixed` + đẩy ra ngoài màn để nó không chen vào bố cục của chính app đang đo
 * (cùng mẹo `tuKiemCSS()` của bàn cân dùng).
 */
async function doiChungMayDo(): Promise<Hang> {
  const style = document.createElement('style');
  style.textContent = `@keyframes ${KEYFRAMES_MOI} { from { opacity: 1 } to { opacity: 0.2 } }`;
  document.head.append(style);

  const thu = (chuan: (el: HTMLElement) => void): HTMLElement => {
    const el = document.createElement('div');
    el.style.position = 'fixed';
    el.style.left = '-9999px';
    el.style.top = '0';
    el.style.width = '8px';
    el.style.height = '8px';
    chuan(el);
    document.body.append(el);
    return el;
  };

  const moiTailwind = thu((el) => { el.className = 'animate-spin'; });
  const moiThuan = thu((el) => { el.style.animation = `${KEYFRAMES_MOI} 4s linear infinite`; });

  try {
    await lang(120);
    const ds = document.getAnimations();
    const bat = (el: HTMLElement): Animation | undefined =>
      ds.find((a) => (a.effect as KeyframeEffect | null)?.target === el);
    const tw = bat(moiTailwind);
    const tt = bat(moiThuan);
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const xau: string[] = [];
    if (tw?.playState !== 'running') {
      xau.push(
        `mồi Tailwind (.animate-spin) không chạy — playState=${tw?.playState ?? 'KHÔNG THẤY'}`
        + '; cascade Tailwind chết trên bàn cân ⇒ mọi số dưới là số của một app KHÔNG CÓ CSS',
      );
    }
    if (tt?.playState !== 'running') {
      xau.push(
        `mồi CSS thuần (@keyframes tự chèn) không chạy — playState=${tt?.playState ?? 'KHÔNG THẤY'}`
        + '; chính document.getAnimations() mù ⇒ vứt cả lượt đo (§C-39 of docs/BAY-NATIVE.md)',
      );
    }
    if (reduce) {
      xau.push(
        'môi trường tự khai prefers-reduced-motion: reduce ⇒ index.css ép mọi animation về'
        + ' 0.01ms/1 vòng, «0 animation lúc rảnh» là XANH GIẢ. Sửa ở NGƯỜI LÁI (cờ Chrome /'
        + ' Emulation.setEmulatedMedia), KHÔNG sửa ở app.',
      );
    }
    return {
      phep: 'ANI-00 doi-chung-may-do',
      moiTailwind: tw?.playState ?? 'khong-thay',
      moiThuan: tt?.playState ?? 'khong-thay',
      reduceMotion: reduce,
      tongAnim: ds.length,
      ...(xau.length ? { loi: xau.join(' · ') } : {}),
    };
  } finally {
    moiTailwind.remove();
    moiThuan.remove();
    style.remove();
  }
}

/* ════════════════════════════════════════════════════════════════════════════════════════════════
 * ANI-02 · NGOẠI LỆ CÓ TÊN — đặt bối cảnh «hai công cụ CÓ MẶT» trước khi đo rảnh
 * ══════════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * DANH SÁCH MIỄN TRỪ LÚC RẢNH — CỐ Ý RỖNG.
 *
 * Để ở đây, có tên, để lần sau ai cần một suất miễn thì phải VIẾT TÊN NÓ RA cùng lý do, chứ
 * không lặng lẽ thêm một `.filter(cls => !cls.includes(...))` vào `dangChay()`. Một gate lọc
 * theo class là một gate tự bịt mắt mình.
 */
const MIEN_TRU_LUC_RANH: { ten: string; viSao: string }[] = [];

/** Hai công cụ sidecar CÓ MẶT — nếu không đặt được thì phải nói ra, không được đoán. */
function datCongCuCoMat(): Hang {
  const ghiChu: string[] = [];
  try {
    useCutStore.setState({ ffmpegAvailable: true });
  } catch (e) {
    ghiChu.push(`không đặt được cut.ffmpegAvailable: ${String(e)}`);
  }
  try {
    useDownloadStore.setState({
      ytdlp: { ok: true, version: '2099.01.01', path: '/tmp/yt-dlp' } as never,
    });
  } catch (e) {
    ghiChu.push(`không đặt được download.ytdlp: ${String(e)}`);
  }
  const cut = useCutStore.getState().ffmpegAvailable;
  const dl = useDownloadStore.getState().ytdlp;
  return {
    phep: 'ANI-02 ngoai-le-co-ten',
    mienTru: MIEN_TRU_LUC_RANH.length,
    ffmpegAvailable: String(cut),
    ytdlpOk: String(dl?.ok ?? null),
    ...(ghiChu.length ? { bo_qua: ghiChu.join(' · ') } : {}),
  };
}

/* ════════════════════════════════════════════════════════════════════════════════════════════════
 * ANI-01 · BỐN WORKSPACE RẢNH
 * ══════════════════════════════════════════════════════════════════════════════════════════════ */

type Cho = { ten: string; ws: 'retouch' | 'cut' | 'download' | 'minimax'; section?: 'design' };

const CHO_RANH: Cho[] = [
  { ten: 'retouch', ws: 'retouch' },
  { ten: 'retouch§design', ws: 'retouch', section: 'design' },
  { ten: 'cut', ws: 'cut' },
  { ten: 'download', ws: 'download' },
  { ten: 'minimax', ws: 'minimax' },
];

async function doMotCho(c: Cho, goc: HTMLElement): Promise<Hang> {
  const st = useStore.getState();
  st.setWorkspace(c.ws);
  if (c.section) useStore.getState().setSection(c.section);
  await lang(900);

  const ds = dangChay();
  const node = goc.querySelectorAll('*').length;
  const hang: Hang = {
    phep: `ANI-01 ranh · ${c.ten}`,
    node,
    dangChay: ds.length,
    vinhVien: ds.filter((a) => a.vinhVien).length,
  };
  const xau: string[] = [];
  /* NODE = 0 KHÔNG PHẢI LÀ «IM», NÓ LÀ «KHÔNG CÓ GÌ ĐỂ ĐO». Không có phép này thì một workspace
     không mount được sẽ xanh một cách hoàn hảo — đúng bài học «!! CUT SAP» của bàn cân 30/08. */
  if (node < 50) xau.push(`workspace không mount (chỉ ${node} node) ⇒ số 0 ở đây là RÁC, không phải kết quả`);
  if (ds.length > 0) {
    hang.chiTiet = ds.map((a) => `${a.ten}@${a.the}${a.vinhVien ? ' [VÔ HẠN]' : ` [${a.ms}ms]`}`).join(' | ');
    xau.push(
      `${ds.length} animation còn chạy lúc RẢNH: `
      + ds.map((a) => `«${a.ten}» trên ${a.the}${a.vinhVien ? ' (vô hạn)' : ` (${a.ms} ms)`} · ${a.duong}`).join(' ;; '),
    );
  }
  if (xau.length) hang.loi = xau.join(' · ');
  return hang;
}

/* ════════════════════════════════════════════════════════════════════════════════════════════════
 * ANI-03 · ĐỐI CHỨNG DƯƠNG Ở TẦNG APP
 * ══════════════════════════════════════════════════════════════════════════════════════════════ */

const ID_MOI_TAI = 'sky-moi-ani-03';

/**
 * Lật một cờ BẬN THẬT rồi đòi đếm được ≥ 1 animation.
 *
 * Dựng thẳng một `QueueItem` vào store thay vì gọi `addUrls()`: `addUrls` kéo theo `probePump()`
 * đi hỏi yt-dlp, mà trên bàn cân `fetch` là engine giả — mục sẽ rơi sang `failed` giữa chừng và
 * đối chứng dương biến thành một hàng đỏ vì lý do chẳng liên quan. Hình dạng `QueueItem` là hình
 * dạng THẬT, và đường vẽ (`QueueItemRow` → `<Loader2 className="animate-spin">`) là đường THẬT.
 */
async function doiChungBan(goc: HTMLElement): Promise<Hang> {
  const truoc = useDownloadStore.getState().items;
  const moi: QueueItem = {
    id: ID_MOI_TAI,
    url: 'https://example.invalid/doi-chung-ani-03',
    source: 'other' as QueueItem['source'],
    title: 'đối chứng dương ANI-03',
    state: 'downloading',
    percent: null,
    settings: null,
  } as QueueItem;
  try {
    useStore.getState().setWorkspace('download');
    useDownloadStore.setState({ items: [...truoc, moi], selectedId: ID_MOI_TAI });
    await lang(900);
    const ds = dangChay();
    const node = goc.querySelectorAll('*').length;
    const hang: Hang = {
      phep: 'ANI-03 doi-chung-ban',
      node,
      dangChay: ds.length,
      chiTiet: ds.map((a) => `${a.ten}@${a.the}`).join(' | ') || '(rỗng)',
    };
    if (ds.length < 1) {
      hang.loi =
        'một mục hàng chờ ĐANG TẢI mà không đếm được animation nào — máy đo (hoặc bộ lọc'
        + ' `dangChay`) đang trả rỗng một cách vô điều kiện, nên mọi ô XANH của ANI-01 là vô'
        + ' nghĩa. Cùng cái bẫy PIN-04 canh.';
    }
    return hang;
  } finally {
    useDownloadStore.setState({ items: truoc, selectedId: null });
    await nghi(200);
  }
}

/* ════════════════════════════════════════════════════════════════════════════════════════════════
 * LƯỢT CHẠY
 * ══════════════════════════════════════════════════════════════════════════════════════════════ */

export async function chay(): Promise<Hang[]> {
  const bang: Hang[] = [];
  const goc = document.getElementById('root');
  if (!goc) return [{ phep: 'ANI-00 doi-chung-may-do', loi: 'không thấy #root — bàn cân chưa dựng app' }];

  const wsTruoc = useStore.getState().workspace;

  /* THE INSTRUMENT'S POSITIVE CONTROL RUNS FIRST. If it is red, every number below describes THE WINDOW,
     not the app — return at once instead of printing a nice but wrong table (§C-39 of `docs/BAY-NATIVE.md`). */
  const kq00 = await doiChungMayDo();
  bang.push(kq00);
  if (kq00.loi) return bang;

  bang.push(datCongCuCoMat());

  try {
    for (const c of CHO_RANH) bang.push(await doMotCho(c, goc));
    bang.push(await doiChungBan(goc));
    /* BIÊN LAI MỘT DÒNG CHO `check:tatca`. Người lái chuyển thẳng mọi `console.log` mở đầu bằng
       «BC » ra terminal, và `scripts/check-tatca.mjs` (`demPhep`/`bienLai`) đọc «N phép» + dòng
       `✓` cuối cùng. Không có dòng này thì một cổng tám phép bị ghi sổ là «1 phép» — con số ấy
       đi thẳng vào tổng của cả kho và làm sai chính cái sổ đang đếm công. */
    if (!bang.some((h) => h.loi)) {
      console.log(`BC   ✓ ${bang.length} phép — app rảnh: 0 animation chạy ở cả ${CHO_RANH.length} chỗ`);
    }
    return bang;
  } finally {
    useStore.getState().setWorkspace(wsTruoc);
  }
}
