/**
 * GATE BỐ CỤC MINIMAX — `npm run check:minimax:layout`
 *
 *   node scripts/retouch/run-vite.mjs scripts/minimax/verify-layout.ts
 *
 * Canh ĐÚNG ba điểm Đại ca cho sửa ngày 28/08 và không canh gì khác:
 *
 *   6 · KHUNG XEM GIỮ TỈ LỆ — sân khấu preview mang `aspect-ratio` bằng đúng kích thước native
 *       của tỉ lệ đang chọn (5 tỉ lệ, 5 cặp số của `ASPECT_SIZES`), và KHÔNG đổi hình dạng qua
 *       bảy trạng thái preview.
 *   8 · CỘT CREATE NẰM BÊN PHẢI — preview là ô đầu của hàng, Create là ô cuối, hàng xuôi chiều.
 *   7 · TIẾN TRÌNH NÓI TIẾNG NGƯỜI (mũi MM-UI 28/08 — vấn đề 7 của Đại ca trên bản cài thật):
 *       thẻ Preview lúc đang chạy KHÔNG được mang một chữ nào của đường ống engine, với BẢY MÃ
 *       PHA THẬT mà `sky-h3-bridge` phát ra — và mã thô vẫn phải còn ở tooltip.
 *   8-bis · LƯỚI THUMBNAIL CỦA NGĂN (mũi MM-UI — vấn đề 8): thẻ nhỏ lại, hành động xuống khay
 *       hover, nấc Lịch sử thôi làm bảng chiếm trọn bề ngang. Nhóm phép nằm trong mục 9 dưới.
 *   9 · DẢI ĐÁY + NGĂN MỞ RỘNG — dải có thẻ; nút mũi tên mở ngăn; Esc, bấm-ra-ngoài và nút X
 *       đều đóng được. MỞ RỘNG 28/08 (mũi FOOTER, «cần design rõ đẹp như của bên retouch»):
 *       số thẻ · ô ảnh đều tăm tắp · khung letterbox mang đúng tỉ lệ từng video · hàng đầu một
 *       bậc control · badge đếm theo nấc · một loại thẻ cho cả hai nấc · khay hành động
 *       hover/focus · thẻ ma của trạng thái rỗng · lưới thẻ trong ngăn không còn răng cưa.
 *       ⚠ That whole group PINS CLASS/TOKEN INVARIANTS and MEASURES NO PIXELS (§I-bis mục 16) — see the
 *       warning block inside the group.
 *
 * VÌ SAO MOUNT THẲNG `MiniMaxWorkspace` CHỨ KHÔNG PHẢI `<App>` (khác `verify-ui-shell`): gate
 * này đo HÌNH HỌC CỦA MỘT WORKSPACE. Header chung, Control Center và ba workspace kia không góp
 * một pixel nào vào phép đo, nhưng chúng góp đủ đường vỡ để một gate bố cục đỏ vì lý do của
 * người khác. `verify-ui-shell` vẫn là gate mount-toàn-app; hai gate đứng ở hai tầng khác nhau.
 *
 * VÌ SAO «CREATE BÊN PHẢI» ĐO BẰNG THỨ TỰ DOM CHỨ KHÔNG BẰNG TOẠ ĐỘ X: jsdom KHÔNG chạy layout —
 * `getBoundingClientRect()` trả về toàn số 0 cho mọi phần tử, nên một phép «x của Create > x của
 * preview» ở đây là phép LUÔN ĐÚNG, tức một gate câm. Thứ tương đương đo được là cặp bất biến
 * sinh ra toạ độ đó: trong một hàng `display:flex` XUÔI CHIỀU, ô đứng sau trong DOM đứng bên
 * phải trên màn. Nên gate soi cả hai vế — thứ tự các ô, và hướng của hàng (không
 * `flex-row-reverse`, không `flex-col`). Vế nào hỏng cũng đủ để Create trôi về bên trái.
 *
 * MỖI MÁY QUÉT CÓ ĐỐI CHỨNG ÂM (luật lưới kiểm của kho): tiêm một khung sai tỉ lệ, một hàng
 * `flex-row-reverse` và một ngăn không chịu đóng — máy quét không sủa là gate câm, nguy hơn
 * gate đỏ.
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
g.URL.createObjectURL = () => 'blob:minimax-layout';
g.URL.revokeObjectURL = () => {};
/* Engine giả đứng yên — gate bố cục không hỏi mạng một câu nào. */
g.fetch = async () => ({
  ok: true, status: 200, statusText: 'OK', headers: { get: () => null },
  blob: async () => ({ size: 0, type: 'image/jpeg' }),
  json: async () => ({}), text: async () => '', arrayBuffer: async () => new ArrayBuffer(0),
  body: null, url: '',
});
g.window.fetch = g.fetch;

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail = '') => {
  if (ok) { passed += 1; console.log(`  ✓ ${name}${detail ? ' — ' + detail : ''}`); }
  else { failed += 1; console.log(`  ✗ ${name}${detail ? ' — ' + detail : ''}`); }
};

/* ── MÁY QUÉT THUẦN — gate và đối chứng âm dùng CHUNG một thân ─────────────────────────────── */

/** Tỉ lệ mà một khung ĐANG khai, đọc qua `getComputedStyle` (style inline → giá trị tính được). */
function tiLeCuaKhung(el: Element | null): string | null {
  if (el === null) return null;
  const raw = win.getComputedStyle(el as HTMLElement).aspectRatio ?? '';
  /* '1344 / 768' và '1344/768' là một; chuẩn hoá khoảng trắng rồi mới so. */
  const chuan = raw.replace(/\s+/g, '');
  return chuan === '' || chuan === 'auto' ? null : chuan;
}

/** Hàng có XUÔI CHIỀU không: `flex` và không bị đảo/dựng đứng. */
function hangXuoiChieu(el: Element | null): boolean {
  if (el === null) return false;
  const cls = (el as HTMLElement).className;
  const list = typeof cls === 'string' ? cls.split(/\s+/) : [];
  return list.includes('flex')
    && !list.some((c) => c === 'flex-row-reverse' || c === 'flex-col' || c === 'flex-col-reverse');
}

export async function main() {
  const React = await import('react');
  const { act } = React as any;
  const { createRoot } = await import('react-dom/client');
  const { MiniMaxWorkspace } = await import('../../src/minimax/MiniMaxWorkspace');
  const { useStore: useMiniMax } = await import('../../src/minimax/store/useStore');
  type MiniMaxModeTab = import('../../src/minimax/store/useStore').MiniMaxModeTab;
  const { applyMockScenario } = await import('../../src/minimax/services/mockAdapter');
  const { ASPECT_ORDER, ASPECT_SIZES } = await import('../../src/minimax/core/presets');
  const { translate, getLang } = await import('../../src/lib/i18n');
  const t = (s: string) => translate(getLang(), s);
  /** Bản có biến — vài câu của mũi MM-UI ghép số vào chữ (`{t}` của đồng hồ ước lượng). */
  const tBien = (s: string, v: Record<string, string | number>) => translate(getLang(), s, v);

  const host: HTMLElement = win.document.createElement('div');
  win.document.body.appendChild(host);

  /* MỘT Ô NHẬP NGOÀI CÂY, ĐANG GIỮ TIÊU ĐIỂM TRƯỚC KHI WORKSPACE MOUNT. Mở một workspace KHÔNG
     được cướp tiêu điểm của ai — bug 12/09: effect tiêu điểm của dải đáy chạy cả lượt mount đầu
     tiên và ném tiêu điểm xuống nút mũi tên «Mở toàn bộ Thư viện», tức phần tử gần cuối DOM.
     Đo bằng một ô THẬT đang được focus chứ không bằng `body`: `body` là chỗ tiêu điểm rơi về
     khi không ai giữ, nên một phép so với `body` không phân biệt được «không cướp» với «cướp
     rồi lại rơi». */
  const oNgoai: HTMLInputElement = win.document.createElement('input');
  win.document.body.appendChild(oNgoai);
  oNgoai.focus();
  const root = createRoot(host);
  await act(async () => {
    root.render(React.createElement(MiniMaxWorkspace, { header: null }));
  });
  const tieuDiemSauMount = win.document.activeElement;
  const mm = () => useMiniMax.getState();
  const khung = () => host.querySelector('[data-minimax-preview-frame]');

  /* ── 6a · TỈ LỆ KHUNG XEM Ở CẢ NĂM TỈ LỆ ─────────────────────────────────────────────────── */
  console.log('6a · khung xem mang đúng tỉ lệ native của cả năm lựa chọn');
  {
    const lech: string[] = [];
    for (const aspect of ASPECT_ORDER) {
      await act(async () => { mm().setAspect(aspect); });
      const size = ASPECT_SIZES[aspect];
      const mong = `${size.width}/${size.height}`;
      const thay = tiLeCuaKhung(khung());
      if (thay !== mong) lech.push(`${aspect}: mong ${mong}, thấy ${thay}`);
    }
    check('năm tỉ lệ → năm aspect-ratio đúng bằng kích thước native (ASPECT_SIZES)',
      lech.length === 0, lech.join(' · '));

    /* Khung phải là hình dạng của FILE SẼ RA, không phải của cái nhãn: 16:9 ở đây là 1344×768
       (bội-32 của engine). Ghim luôn một cặp số để ai đổi presets mà quên chỗ này thì đỏ. */
    await act(async () => { mm().setAspect('16:9'); });
    check('16:9 lấy số THẬT 1344/768 chứ không phải 16/9 của cái nhãn',
      tiLeCuaKhung(khung()) === '1344/768', String(tiLeCuaKhung(khung())));
    await act(async () => { mm().setAspect('9:16'); });
    check('9:16 là khung DỌC (cao > rộng)', tiLeCuaKhung(khung()) === '768/1344');
    await act(async () => { mm().setAspect('1:1'); });
    check('1:1 là khung VUÔNG', tiLeCuaKhung(khung()) === '960/960');

    /* KHUÔN LETTERBOX — phép này sinh ra từ một bug THẬT lọt lưới jsdom (28/08). Bản trước dựng
       khung bằng `w-full` + `max-h-full` + aspect-ratio và tin rằng trình duyệt sẽ thu cả hai
       cạnh; ĐO TRÊN TRÌNH DUYỆT THẬT thì không: chọn 9:16 ở cửa sổ 1512×950 ra hộp 1060×498 —
       aspect-ratio khai đúng mà hộp vẫn NẰM NGANG, vì `w-full` ghim bề ngang trước rồi
       `max-h-full` cắt cụt chiều cao. jsdom không chạy layout nên mọi phép trên đây vẫn xanh.
       Chừng nào chưa có gate đo pixel trong WKWebView thật, đây là lưới rẻ mà đúng: cấm CHÍNH
       cặp class đã gây vỡ, và đòi bộ ba letterbox (absolute + inset-0 + margin auto). */
    const lopKhung = String((khung() as HTMLElement | null)?.className ?? '');
    /* Tách theo khoảng trắng chứ đừng regex `\bw-full\b` — ranh giới từ của JS coi dấu `-` là
       ranh nên nó khớp luôn `max-w-full`, và phép sẽ đỏ oan chính khuôn đúng (vấp 28/08). */
    const tokenKhung = lopKhung.split(/\s+/);
    check('khung xem KHÔNG mang `w-full` (cặp w-full + max-h-full làm vỡ tỉ lệ trên trình duyệt thật)',
      !tokenKhung.includes('w-full'), lopKhung);
    check('khung xem dùng khuôn letterbox: absolute + inset-0 + m-auto + max-h-full + max-w-full',
      /\babsolute\b/.test(lopKhung) && /\binset-0\b/.test(lopKhung) && /\bm-auto\b/.test(lopKhung)
      && /\bmax-h-full\b/.test(lopKhung) && /\bmax-w-full\b/.test(lopKhung), lopKhung);

    /* Đối chứng âm: máy quét phải phân biệt được một khung sai tỉ lệ với khung đúng. */
    const gia = win.document.createElement('div');
    gia.setAttribute('style', 'aspect-ratio: 4 / 3');
    check('đối chứng âm: máy quét đọc ra tỉ lệ SAI của một khung tiêm vào',
      tiLeCuaKhung(gia) === '4/3' && tiLeCuaKhung(gia) !== tiLeCuaKhung(khung()));
    check('đối chứng âm: khung không khai tỉ lệ thì máy quét trả null',
      tiLeCuaKhung(win.document.createElement('div')) === null);
  }

  /* ── 6b · KHUNG KHÔNG NHẢY QUA CÁC TRẠNG THÁI ────────────────────────────────────────────── */
  console.log('6b · bảy trạng thái preview, một hình dạng khung duy nhất');
  {
    await act(async () => { mm().setAspect('16:9'); });
    /* Bảy nhánh render của sân khấu (sáu trạng thái của spec + nhánh «có ảnh mốc» của
       Generating, vốn là nhánh hay làm hộp co giãn nhất ở bản cũ). */
    const trangThai: Array<[string, () => void | Promise<void>]> = [
      ['idle', () => applyMockScenario('idle')],
      ['generating', () => applyMockScenario('generating')],
      ['previewFrame', () => { applyMockScenario('generating'); mm().setPreviewPath('/tmp/x-0007.jpg'); }],
      ['cancelling', () => { applyMockScenario('generating'); mm().requestCancel(); }],
      ['completed', () => applyMockScenario('completed')],
      ['error', () => applyMockScenario('error')],
      ['cancelled', () => applyMockScenario('cancelled')],
    ];

    const chuKy: string[] = [];
    const thieuKhung: string[] = [];
    const thieuHang: string[] = [];
    for (const [ten, dat] of trangThai) {
      await act(async () => { await dat(); });
      const k = khung();
      if (k === null) { thieuKhung.push(ten); continue; }
      /* «Chữ ký» của khung = class + tỉ lệ. Hai thứ đó quyết định TRỌN hình học của nó; nội
         dung bên trong muốn đổi bao nhiêu cũng được, miễn đừng đổi cái khung. */
      chuKy.push(`${(k as HTMLElement).className}|${tiLeCuaKhung(k)}`);
      /* Nửa còn lại của lời hứa: hàng hành động cao CỐ ĐỊNH, kể cả trạng thái không có nút —
         hàng dưới co giãn thì khung phía trên cũng phải co theo dù nó có aspect-ratio. */
      const hang = [...host.querySelectorAll('div')].filter((d) =>
        d.className.split(/\s+/).includes('h-control-lg'));
      if (hang.length !== 1) thieuHang.push(`${ten}:${hang.length}`);
    }
    check('cả bảy trạng thái đều có khung xem (không nhánh nào vẽ trần)',
      thieuKhung.length === 0, thieuKhung.join(', '));
    check('khung giữ NGUYÊN class + tỉ lệ qua cả bảy trạng thái',
      new Set(chuKy).size === 1, `${new Set(chuKy).size} hình dạng khác nhau`);
    check('hàng hành động cao cố định (h-control-lg) có mặt ĐÚNG MỘT ở cả bảy trạng thái',
      thieuHang.length === 0, thieuHang.join(', '));

    /* Đối chứng âm: nếu một trạng thái đổi khung thì phép trên phải đỏ. */
    const chuKyGia = [...chuKy];
    chuKyGia[3] = 'khac-hoan-toan|1/1';
    check('đối chứng âm: đổi chữ ký một trạng thái là bộ đếm nhận ra ngay',
      new Set(chuKyGia).size === 2);
  }

  /* ── 7 · TIẾN TRÌNH NÓI TIẾNG NGƯỜI, KHÔNG NÓI TIẾNG ENGINE ──────────────────────────────
        VẤN ĐỀ 7 CỦA ĐẠI CA (bản cài SKY Engine 3.3 dùng thật): «giữa preview đang hiện chữ nội
        bộ của engine — text encoder, denoise, encoder, Audio VAE…».

        VÌ SAO GATE CŨ XANH SUỐT — VÀ ĐÂY LÀ PHẦN PHẢI ĐỌC: `mockAdapter` chỉ bơm hai mã
        `denoise` và `decode`; cả gate lẫn mock hỏi bằng CÙNG MỘT BỘ MÃ GIẢ, còn engine thật phát
        ra bộ khác hẳn. Tệ hơn, `decode` KHÔNG TỒN TẠI trong engine thật:
            strings src-tauri/binaries/sky-h3-bridge-aarch64-apple-darwin | grep -cx decode  →  0
        Đúng loại bug của `GENERATE_FAILED` (§N5 `BAY-NATIVE.md`), lần thứ hai trong một
        tuần. Nên nhóm phép này KHÔNG đi qua `applyMockScenario` để lấy mã: nó bơm thẳng BẢY
        CHUỖI ĐỌC TỪ BINARY. Đổi engine mà quên bảng dịch thì phép này đỏ, không phải người dùng
        phát hiện hộ. ────────────────────────────────────────────────────────────────────────── */
  console.log('7 · giữa khung xem không còn một chữ nào của đường ống engine');
  {
    /* ══ DANH SÁCH MÃ PHA — LẤY TỪ BẢNG, KHÔNG CHÉP TAY (sửa 29/08, mũi MM-UI) ══════════════
       Bản đầu của nhóm phép này chép tay BẢY chuỗi và tự khen là «đọc từ binary». Bảy là SAI:
           for s in …; do strings src-tauri/binaries/sky-h3-bridge-aarch64-apple-darwin \
                          | grep -cx "$s"; done
       trả về 1 cho **MƯỜI BỐN** chuỗi. Bảy mã bị bỏ sót — `refine text`, `precompute AdaLN`,
       `load transformer core`, `denoise enqueue`, `video VAE decode`, `deliver frames` — và
       trong đó `denoise enqueue` (73,0% thời gian một lượt thật) cùng `video VAE decode`
       (23,4%) gộp lại là **96,4% thời gian Đại ca ngồi nhìn màn hình**.

       Đây ĐÚNG LÀ §N5 lần thứ ba: một danh sách chép tay bao giờ cũng lệch khỏi thứ nó tả. Nên
       nay danh sách được SUY RA từ `core/phases.ts` — bảng mà mũi H3 dựng từ nhật ký một lượt
       chạy thật, và cũng chính là bảng `generateService` dùng để tính phần trăm. Một mã pha mới
       chỉ có thể vào app qua bảng ấy, mà vào bảng ấy là lập tức bị nhóm phép này hỏi tội. Hết
       cửa cho một danh sách thứ hai lệch pha. */
    const { H3_PHASES } = await import('../../src/minimax/core/phases');
    const PHA_THAT = H3_PHASES.flatMap((p) => [p.phase, ...(p.aliases ?? [])]);
    /* Chốt lại con số để người đọc log thấy phạm vi, và để bảng teo đi thì phép đỏ chứ không
       âm thầm kiểm ít hơn. 14 = 12 nấc + 2 mã anh em (`preview VAE load`, `denoise`). */
    check('danh sách mã pha suy ra từ `core/phases.ts` phủ ĐỦ 14 chuỗi engine thật của binary',
      PHA_THAT.length === 14, `${PHA_THAT.length} mã`);
    /* TỪ CẤM — chỉ cấm Ở VÙNG GIỮA CANVAS (thẻ Preview), KHÔNG cấm trong `title`/tooltip: thông
       tin kỹ thuật được phép SỐNG, chỉ không được phép CHIẾM CHỖ. Danh sách là chữ của đường ống
       khuếch tán + tên thành phần model; thêm cả tiếng Việt của chúng vì UI mặc định là tiếng Việt. */
    const TU_CAM = ['text encoder', 'encoder', 'decoder', 'denoise', 'denoising', 'khử nhiễu',
      'vae', 'dit', 'latent', 'tokenizer', 'ffmpeg', 'sigma', 'sampler', 'checkpoint'];

    /** Chữ NHÌN THẤY của một cây con — `textContent` không gồm `title`, đúng ranh giới ta cần. */
    const chuThay = (el: Element | null) => (el?.textContent ?? '').toLowerCase();
    /** Từ cấm nào xuất hiện trong một đoạn chữ. */
    const dinhTuCam = (chu: string) => TU_CAM.filter((tu) => chu.includes(tu));

    await act(async () => { applyMockScenario('generating'); });
    const dinh: string[] = [];
    const thieuNguoi: string[] = [];
    const matMaTho: string[] = [];
    /** Mã pha → chữ trên chip, giữ lại để hỏi tiếp «có mã nào rơi về câu chung không». */
    const chuChip = new Map<string, string>();
    for (const pha of PHA_THAT) {
      await act(async () => { mm().updateProgress(40, pha); });
      const giua = host.querySelector('[data-minimax-stage-center]');
      const chip = host.querySelector('[data-minimax-preview-step]');
      const dongNho = host.querySelector('[data-minimax-progress-line]');
      chuChip.set(pha, (chip?.textContent ?? '').trim());
      /* Vùng giữa canvas = khung xem + chip trạng thái đầu thẻ. Cả hai là chữ NGƯỜI ĐỌC ĐƯỢC
         không cần rê chuột, nên cả hai chịu chung một luật. */
      const bam = [...dinhTuCam(chuThay(host.querySelector('[data-minimax-preview-frame]'))),
        ...dinhTuCam(chuThay(chip))];
      if (bam.length > 0) dinh.push(`${pha} → ${bam.join('/')}`);
      if ((giua?.textContent ?? '').trim() === '' || (chip?.textContent ?? '').trim() === '') {
        thieuNguoi.push(pha);
      }
      /* «Đừng vứt thông tin — chuyển chỗ»: mã thô PHẢI còn đọc được ở tooltip của dòng nhỏ. */
      if (!((dongNho?.getAttribute('title') ?? '').includes(pha))) matMaTho.push(pha);
    }
    check('14 pha THẬT của engine: KHÔNG pha nào để lọt một từ đường ống ra vùng giữa canvas',
      dinh.length === 0, dinh.join(' · '));
    check('… và pha nào cũng có CÂU NGƯỜI (không nhánh nào để giữa khung hoặc chip câm)',
      thieuNguoi.length === 0, thieuNguoi.join(', '));
    check('mã thô KHÔNG bị vứt: nó nằm trong tooltip của dòng nhỏ dưới thanh tiến trình',
      matMaTho.length === 0, matMaTho.join(', '));

    /* ── CHIP PHẢI NÓI ĐƯỢC ĐANG LÀM GÌ, KHÔNG CHỈ «ĐANG LÀM» (thêm 29/08, mũi MM-UI) ────────
       Câu chung `Making your video…` là LƯỚI AN TOÀN cho mã lạ, không phải câu trả lời cho mã
       đã biết. Bản trước để SÁU trên mười bốn mã của chính bảng `H3_PHASES` rơi vào lưới ấy,
       trong đó có `denoise enqueue` (73,0% thời gian) và `video VAE decode` (23,4%) — tức chip
       nói «Đang tạo video…» suốt 96,4% lượt chạy, đúng lúc người dùng nhìn nó lâu nhất. «Không
       in chữ engine» mà đạt bằng cách không nói gì cả thì mới xong một nửa vấn đề 7.

       Mã trong BẢNG là mã ĐÃ BIẾT ⇒ phải có câu riêng. Mã ngoài bảng vẫn được rơi về câu chung
       (phép «mã pha LẠ» ngay dưới canh đúng điều ngược lại). */
    const chung = t('Making your video…');
    const roiLuoi = [...chuChip.entries()].filter(([, chu]) => chu === chung).map(([p]) => p);
    check('mọi mã pha ĐÃ BIẾT đều có câu riêng — không mã nào rơi về lưới an toàn «đang tạo video…»',
      roiLuoi.length === 0, `${roiLuoi.length}/14 rơi lưới: ${roiLuoi.join(', ')}`);
    /* Hai pha DÀI NHẤT phải nói hai việc KHÁC NHAU: chúng chiếm 96,4% thời gian, nên gán chung
       một câu là để người dùng nhìn một chữ không đổi suốt mười lăm phút — vẫn là vấn đề 7. */
    check('… và hai pha dài nhất (denoise 73,0% · video VAE decode 23,4%) nói HAI câu khác nhau',
      chuChip.get('denoise enqueue') !== chuChip.get('video VAE decode'),
      `${chuChip.get('denoise enqueue')} vs ${chuChip.get('video VAE decode')}`);

    /* Giữa khung KHÔNG ĐỔI CHỮ theo pha — nhánh «bỏ hẳn tên pha khỏi giữa canvas» mà Đại ca cho
       phép. Nếu ai đó trả tên pha về giữa khung thì tập này lớn hơn 1 và phép đỏ. */
    const chuGiua = new Set<string>();
    for (const pha of PHA_THAT) {
      await act(async () => { mm().updateProgress(40, pha); });
      chuGiua.add((host.querySelector('[data-minimax-stage-center]')?.textContent ?? '').trim());
    }
    check('giữa khung nói ĐÚNG MỘT câu ở cả bảy pha (không nhấp nháy chữ mỗi lần engine đổi bước)',
      chuGiua.size === 1, [...chuGiua].join(' | '));

    /* MÃ LẠ (engine nâng cấp, pha chưa ai dịch) phải rơi về câu người, KHÔNG rơi về chính nó —
       đây đúng là dòng `return phase ?? …` cũ, và là cửa mà năm pha kia đã chui qua. */
    await act(async () => { mm().updateProgress(40, 'super_resolution_latent_upsampler'); });
    check('mã pha LẠ rơi về câu người, không in nguyên văn ra màn hình',
      !chuThay(host.querySelector('[data-minimax-preview-frame]')).includes('latent')
      && !chuThay(host.querySelector('[data-minimax-preview-step]')).includes('latent'));

    /* ── ĐỒNG HỒ: «bao lâu nữa (nếu ước được)» — thứ hai trong bốn thứ Đại ca liệt kê ────────
       Ước lượng có NGƯỠNG (lượt đã chạy ≥4 s, phần trăm ≥5) nên một gate chạy trong một giây
       không tự nhiên thấy nó. Thay vì chờ thật, DỜI ĐỒNG HỒ MÁY: `Date.now` bị thay trong đúng
       một khối rồi trả lại. Đây là cách duy nhất kiểm được cả HAI vế — im lặng khi chưa đủ mẫu,
       và nói ra khi đủ — mà không tốn 4 giây tường. */
    const dongNhoChu = () => host.querySelector('[data-minimax-progress-line]')?.textContent ?? '';
    const oEta = () => host.querySelector('[data-minimax-eta]');
    /** «3:34» → 214 giây, để phép dưới so được bằng SỐ chứ không bằng chuỗi. */
    const giayCuaDongHo = (chu: string) => {
      const m = /(\d+):(\d{2})/.exec(chu);
      return m === null ? -1 : Number(m[1]) * 60 + Number(m[2]);
    };
    await act(async () => { mm().updateProgress(40, 'denoise'); });
    check('dòng nhỏ có phần trăm + đồng hồ đã chạy (hai trong bốn thứ Đại ca liệt kê)',
      dongNhoChu().includes('40%') && /\d+:\d{2}/.test(dongNhoChu()));
    check('CHƯA đủ mẫu thì KHÔNG đoán: ô ước lượng VẮNG MẶT ở nhịp đầu',
      oEta() === null, dongNhoChu());
    {
      const thatSu = Date.now;
      try {
        /* 30 giây sau khi bấm Tạo, thanh ở 41% — điều kiện tối thiểu để dám ước. */
        Date.now = () => thatSu() + 30_000;
        await act(async () => { mm().updateProgress(41, 'denoise'); });
        check('đủ mẫu (lượt chạy 30 s, 41%) thì ước lượng HIỆN RA, mang một con số đồng hồ thật',
          oEta() !== null && /\d+:\d{2}/.test(oEta()?.textContent ?? ''), dongNhoChu());
        /* Ghim ĐÚNG KHUÔN CÂU đang dùng. Bốn chữ «cho bước này» của bản 28/08 đã bỏ (29/08): khi
           `genPercent` thành phần trăm CẢ LƯỢT thì giữ chúng lại mới là nói dối. */
        check('… và câu ấy là câu «còn ~» của CẢ LƯỢT, không phải câu «cho bước này» của bản cũ',
          (oEta()?.textContent ?? '')
            === tBien('about {t} left', { t: (oEta()?.textContent ?? '').replace(/\D*(\d+:\d{2}).*/, '$1') }),
          oEta()?.textContent ?? '');
        check('ước lượng 30 s ở 41% ≈ 43 giây (daChay × (100−p) ÷ p), không phải một số bịa',
          Math.abs(giayCuaDongHo(oEta()?.textContent ?? '') - 43) <= 2,
          oEta()?.textContent ?? '');

        /* ══ PHÉP CHỐT — CHÍNH LƯỢT ĐO THẬT TRONG `core/phases.ts`, TẠI PHA ĐỔI ═════════════
           Đây là phép bắt được lỗi mà hai mũi gây ra khi gặp nhau (sửa 29/08): mũi H3 đổi
           `genPercent` sang phần trăm CẢ LƯỢT, còn ước lượng của mũi MM-UI vẫn chia thời gian
           TRONG PHA cho con số ấy. Tử số và mẫu số khác hệ quy chiếu.

           Dựng lại đúng khoảnh khắc trên nhật ký lượt 887,9 giây: `denoise` xong, engine sang
           `video VAE decode` (23,4% cuối). Lúc ấy lượt đã chạy 679,9 s, thanh ở 76%, và còn
           **208 giây** thật.
             · CÔNG THỨC ĐÚNG (cả lượt):  679,9 × 24 ÷ 76 = 214,7 s → «3:34», lệch 3% so với thật.
             · CÔNG THỨC CŨ (trong pha):  5 × 24 ÷ 76 = 1,6 s → «0:02» — SAI GẦN 100 LẦN, và sai
               đúng ở pha người dùng ngồi chờ lâu thứ nhì.
           Ngưỡng ≥ 3:00 tách hai kết quả ấy ra xa nhau, nên phép này KHÔNG THỂ xanh nếu ai đó
           trả phép chia về đo theo pha. Đổi pha cũng KHÔNG được làm ô ước lượng biến mất — mốc
           thời gian chỉ đặt một lần cho cả lượt. */
        Date.now = () => thatSu() + 679_900;
        await act(async () => { mm().updateProgress(76, 'video VAE decode'); });
        check('ĐỔI PHA không xoá ước lượng (mốc thời gian là của CẢ LƯỢT, không đặt lại theo pha)',
          oEta() !== null, dongNhoChu());
        check('tại pha đổi của lượt đo thật (679,9 s · 76%): ước ≈ 3:34, KHÔNG phải «0:02» kiểu cũ',
          giayCuaDongHo(oEta()?.textContent ?? '') >= 180, oEta()?.textContent ?? '');
      } finally {
        Date.now = thatSu;
      }
    }

    /* ĐỐI CHỨNG ÂM — bắt buộc, vì cả nhóm trên là những phép «không thấy gì»: một máy quét hỏng
       cũng «không thấy gì». Tiêm lại ĐÚNG hành vi cũ (in nguyên mã pha) và đòi máy quét sủa. */
    check('đối chứng âm: máy quét bắt được chuỗi engine nếu ai đó trả nó về giữa khung',
      dinhTuCam('text encoder').length > 0 && dinhTuCam('audio vae').length > 0
      && dinhTuCam('đang khử nhiễu…').length > 0);
    check('đối chứng âm: câu người hiện tại KHÔNG bị máy quét bắt oan',
      dinhTuCam('đang tạo video… đang dựng hình… đang lưu file video…').length === 0);

    await act(async () => { applyMockScenario('idle'); });
  }

  /* ── 7-bis · MỘT LƯỢT ĐANG CHẠY KHÔNG BAO GIỜ BIẾN MẤT VÌ NGƯỜI DÙNG ĐỔI TAB ─────────────
     Lỗi đo được 12/09: sân khấu preview là chỗ DUY NHẤT mang thanh %, đồng hồ và nút Dừng, mà
     `PreviewPanel` đổi trọn sân khấu sang `UpscaleStage` khi tab là Phóng to. Đổi tab giữa một
     lượt 15 phút là mất sạch bốn thứ ấy khỏi màn hình, và đường huỷ còn lại chỉ là một phím tắt.
     Phép đi theo CẢ BỐN tab chứ không riêng tab Phóng to: tab thứ năm ra đời là phép này đỏ ngay
     thay vì lặng lẽ quên như lần trước. Kèm đối chứng dương (idle ⇒ không có gì) và một phép
     chống-nói-hai-lần (ở tab có sân khấu thì dải KHÔNG được mọc thêm). */
  console.log('7-bis · đang chạy: ở CẢ BỐN tab đều còn đúng một thanh tiến độ và một nút Dừng');
  {
    const TAB_HET: MiniMaxModeTab[] = ['t2v', 'f2v', 'reference', 'upscale'];
    const thanh = () => [...host.querySelectorAll('[role="progressbar"]')];
    const nutDung = () =>
      [...host.querySelectorAll<HTMLButtonElement>('button')]
        .filter((b) => (b.textContent ?? '').trim() === t('Cancel'));
    const dai = () => host.querySelector('[data-minimax-run-banner]');

    await act(async () => { applyMockScenario('generating'); });
    const thieuThanh: string[] = [];
    const thieuNut: string[] = [];
    for (const tab of TAB_HET) {
      await act(async () => { mm().setModeTab(tab); });
      if (thanh().length !== 1) thieuThanh.push(`${tab}:${thanh().length}`);
      if (nutDung().length !== 1) thieuNut.push(`${tab}:${nutDung().length}`);
    }
    check('bốn tab × đang chạy: ĐÚNG MỘT thanh tiến độ trên màn ở mỗi tab (không mất, không nhân đôi)',
      thieuThanh.length === 0, thieuThanh.join(' · '));
    check('… và ĐÚNG MỘT nút Dừng gọi được ở mỗi tab (huỷ không phải đi tìm lại tab cũ)',
      thieuNut.length === 0, thieuNut.join(' · '));

    await act(async () => { mm().setModeTab('upscale'); });
    check('ở tab Phóng to, thứ giữ lời hứa là DẢI «đang render» (không phải sân khấu sinh)',
      dai() !== null);
    check('… dải nằm TRÊN lớp phủ z-30 của ngăn Thư viện (z-40) — cú bấm Dừng đầu tiên phải ăn',
      String((dai() as HTMLElement | null)?.className ?? '').split(/\s+/).includes('z-40'),
      String((dai() as HTMLElement | null)?.className ?? ''));
    check('… và nút Dừng của dải thật sự gọi được (không disabled)',
      nutDung()[0]?.disabled === false);

    await act(async () => { mm().setModeTab('t2v'); });
    check('CHỐNG NÓI HAI LẦN: ở tab có sân khấu sinh, dải KHÔNG mọc thêm',
      dai() === null);

    /* ĐỐI CHỨNG DƯƠNG — máy quét phải phân biệt được «đang chạy» với «đứng yên»: không có lượt
       nào thì cả bốn tab đều KHÔNG có thanh lẫn nút Dừng. Thiếu nhánh này thì một phép đếm hỏng
       cũng xanh y hệt. */
    await act(async () => { applyMockScenario('idle'); });
    const thuaThanh: string[] = [];
    for (const tab of TAB_HET) {
      await act(async () => { mm().setModeTab(tab); });
      if (thanh().length !== 0 || nutDung().length !== 0) thuaThanh.push(`${tab}:${thanh().length}/${nutDung().length}`);
    }
    check('đối chứng dương: KHÔNG có lượt nào thì bốn tab đều sạch thanh tiến độ lẫn nút Dừng',
      thuaThanh.length === 0, thuaThanh.join(' · '));
    await act(async () => { mm().setModeTab('t2v'); });
  }

  /* ── 8 · CỘT CREATE NẰM BÊN PHẢI ────────────────────────────────────────────────────────── */
  console.log('8 · hàng hai cột: sân khấu trước, Create sau (= Create bên phải)');
  {
    const create = host.querySelector('[data-minimax-create-column]');
    check('cột Create có mặt', create !== null);
    const hang = create?.parentElement ?? null;
    check('hàng hai cột là một hàng flex XUÔI CHIỀU (không reverse, không dựng đứng)',
      hangXuoiChieu(hang), hang === null ? 'không tìm ra hàng' : (hang as HTMLElement).className);

    const oCon = hang === null ? [] : [...hang.children];
    check('Create là ô CUỐI của hàng → nằm bên phải trên màn',
      oCon.length >= 2 && oCon[oCon.length - 1] === create, `${oCon.length} ô`);
    check('sân khấu preview là ô ĐẦU của hàng → chiếm phần giữa/bên trái',
      oCon.length >= 2 && oCon[0]?.contains(khung()) === true);
    /* 10/09 (gói C): cột dùng token `w-shell-panel-fluid` (clamp 280…360) — cùng một class với
       OptionsPanel của Download và panel Retouch, hết bộ ba `w-shell-panel max-w-2/5 lg:max-w-none`. */
    check('cột Create giữ đúng token bề ngang của mọi workspace (w-shell-panel-fluid)',
      (create as HTMLElement | null)?.className.split(/\s+/).includes('w-shell-panel-fluid') === true,
      (create as HTMLElement | null)?.className ?? '');

    /* Đối chứng âm: một hàng đảo chiều phải bị bắt — đó chính là cách «Create bên phải» hỏng
       mà không đổi một dòng DOM nào. */
    const hangGia = win.document.createElement('div');
    hangGia.className = 'flex min-h-0 flex-1 gap-5 flex-row-reverse';
    check('đối chứng âm: máy quét bắt hàng flex-row-reverse', !hangXuoiChieu(hangGia));
    hangGia.className = 'flex min-h-0 flex-1 gap-5';
    check('đối chứng dương: cùng hàng đó bỏ reverse thì lại hợp lệ', hangXuoiChieu(hangGia));
  }

  /* ── 11 · MỘT MẶT MÀN, MỘT HÀNH ĐỘNG CHÍNH — ĐẾM, KHÔNG TIN CHÚ THÍCH ────────────────────
     «Mỗi mặt màn chỉ một hành động chính» (brief §3) đang được BỐN component tự khai, và không
     vật nào biết ba vật kia tồn tại: `ExportBar` · `CreateAction` (hai nhánh) · `UpscaleStage`.
     Đó đúng là lý do bản sửa 11/09 bên sân khấu sinh KHÔNG tự chảy sang tab Phóng to, và tab
     Phóng to đứng ba nút xanh suốt một tháng. Một dòng chú thích chỉ GHI bẫy; phép đếm này mới
     ĐÓNG bẫy: quét cả bốn tab ở trạng thái «đã xong» và đòi ĐÚNG MỘT nút `bg-brand` trong thân
     workspace. EXPORT không phải xin miễn trừ thủ công — nó sống ở ổ `actions` của Header, tức
     NGOÀI cây mà gate này mount (`MiniMaxWorkspace` với `header: null`). */
  console.log('11 · bốn tab × trạng thái đã xong: đúng MỘT nút hành động chính trong thân');
  {
    const nutChinh = () => [...host.querySelectorAll<HTMLButtonElement>('button')]
      .filter((b) => String(b.className).split(/\s+/).includes('bg-brand'));

    await act(async () => { applyMockScenario('completed'); });
    const lech: string[] = [];
    for (const tab of ['t2v', 'f2v', 'reference'] as MiniMaxModeTab[]) {
      await act(async () => { mm().setModeTab(tab); });
      if (nutChinh().length !== 1) lech.push(`${tab}:${nutChinh().length}`);
    }
    check('ba tab SINH ở trạng thái đã xong: đúng một nút chính mỗi tab (bản sửa 11/09 còn đứng)',
      lech.length === 0, lech.join(' · '));
    check('… và nút ấy là nút hành động của cột Create, không phải một nút giữa sân khấu',
      nutChinh()[0]?.getAttribute('data-minimax-tao') === '',
      nutChinh()[0]?.textContent ?? '(không có)');

    await act(async () => {
      mm().setModeTab('upscale');
      mm().beginUpscale('/out/to.mp4', 2688, 1536);
      mm().completeUpscale({
        outputPath: '/out/to.mp4', sourceName: 'nguon.mp4', factor: 2,
        width: 2688, height: 1536, sourceWidth: 1344, sourceHeight: 768, seconds: 10,
      });
    });
    check('tab PHÓNG TO ở trạng thái đã xong cũng đúng MỘT nút chính (hết chênh lệch 3→2)',
      nutChinh().length === 1, `${nutChinh().length} nút bg-brand`);
    check('… và nút ấy là nút PHÓNG TO ở chân ghim (gate .app ghim nó phải sáng)',
      nutChinh()[0]?.getAttribute('aria-label') === t('Enlarge the video'),
      nutChinh()[0]?.getAttribute('aria-label') ?? '(không có)');

    /* ĐỐI CHỨNG ÂM: máy đếm phải BẮT được một nút chính thứ hai — không thì cả nhóm trên chỉ là
       một vòng lặp không bao giờ đỏ (đúng cách lỗi 11/09 trốn được cả tháng). */
    const nutGia = win.document.createElement('button');
    nutGia.className = 'bg-brand text-on-brand';
    host.appendChild(nutGia);
    check('đối chứng âm: tiêm một nút bg-brand thứ hai thì máy đếm sủa', nutChinh().length === 2);
    nutGia.remove();
    check('đối chứng dương: gỡ nút tiêm ra thì đếm về lại đúng 1', nutChinh().length === 1);

    await act(async () => { mm().resetUpscale(); mm().setModeTab('t2v'); applyMockScenario('idle'); });
  }

  /* ── 9 · DẢI ĐÁY + NGĂN MỞ RỘNG ─────────────────────────────────────────────────────────── */
  console.log('9 · dải đáy có thẻ; nút mũi tên mở ngăn; Esc · bấm ngoài · nút X đều đóng');
  {
    await act(async () => { applyMockScenario('historyLibrary'); });
    const dai = host.querySelector('[data-minimax-footer]');
    check('dải đáy có mặt và cao CỐ ĐỊNH (h-shell-strip)',
      dai !== null && (dai as HTMLElement).className.split(/\s+/).includes('h-shell-strip'));
    check('dải đáy đứng NGOÀI hàng hai cột (nó là dải ngang dưới đáy, không phải cột thứ ba)',
      dai !== null && dai.parentElement !== host.querySelector('[data-minimax-create-column]')?.parentElement);
    check('dải đáy vẽ thẻ nhỏ cho video đã sinh',
      host.querySelectorAll('[data-minimax-strip-card]').length >= 1,
      `${host.querySelectorAll('[data-minimax-strip-card]').length} thẻ`);
    check('thẻ nhỏ mang tên file + thời lượng + kích thước',
      (host.querySelector('[data-minimax-strip-card]')?.textContent ?? '').includes('terrace-243f.mp4'));

    /* ══ 9-THIẾT-KẾ (mũi FOOTER 28/08) — Đại ca: «cần design rõ đẹp như của bên retouch» ══════
       ⚠ ĐỌC TRƯỚC KHI TIN NHÓM PHÉP NÀY: nó GHIM BẤT BIẾN CLASS/TOKEN, nó KHÔNG ĐO PIXEL.
       jsdom không chạy layout (§I-bis mục 16 của `BAY-FAST-CUT.md`): `getBoundingClientRect()` trả 0
       và `max-height` không được giải, nên không phép nào dưới đây chứng minh được thẻ trên màn
       hình cao bao nhiêu hay khung letterbox ra hình gì. Cái chúng chứng minh là thứ SINH RA
       hình dạng ấy — đúng bộ class, đúng `aspect-ratio`, đúng số thẻ, đúng bậc control. The real
       shape on screen still needs human eyes.
       Vì sao vẫn đáng có: chính cặp `w-full` + `max-h-full` bị cấm dưới đây đã lọt 14/14 phép
       jsdom hôm 28/08 rồi bị mắt bắt trong 30 giây ở khung xem preview. Lưới rẻ mà đúng chỗ. */

    /** Bộ class của một phần tử, tách sẵn để hỏi «có token X không». */
    const lop = (el: Element | null) => String((el as HTMLElement | null)?.className ?? '').split(/\s+/);
    const theNho = () => [...host.querySelectorAll('[data-minimax-strip-card]')];

    check('SỐ THẺ khớp đúng số bản ghi (không nuốt, không nhân đôi)',
      theNho().length === mm().library.length, `${theNho().length} thẻ / ${mm().library.length} bản ghi`);

    /* KHUNG XEM ĐÚNG TỈ LỆ VIDEO — yêu cầu số một của đợt này. Mỗi thẻ có một ô ảnh ĐỀU NHAU
       (`w-24 h-full`) và bên trong là một khung mang tỉ lệ THẬT của video đó. */
    {
      const oAnh = [...host.querySelectorAll('[data-minimax-strip-tile]')];
      check('mỗi thẻ có ĐÚNG một ô ảnh', oAnh.length === theNho().length, `${oAnh.length} ô`);
      const oLech = oAnh.filter((o) => {
        const l = lop(o);
        return !(l.includes('w-24') && l.includes('h-full') && l.includes('relative'));
      });
      check('ô ảnh ĐỀU TĂM TẮP: mọi ô cùng khai `relative w-24 h-full` (bài học thumbnail của Filmstrip)',
        oLech.length === 0, `${oLech.length} ô lệch khuôn`);

      const khungThe = [...host.querySelectorAll('[data-minimax-strip-frame]')];
      check('mỗi ô ảnh có một khung letterbox bên trong', khungThe.length === oAnh.length);
      const saiTiLe = khungThe.filter((k) => {
        /* `data-minimax-strip-frame` mang «WxH» của chính bản ghi, nên phép này đối chiếu
           aspect-ratio ĐANG KHAI với kích thước THẬT của video — không phải với một hằng gõ tay. */
        const [w, h] = (k.getAttribute('data-minimax-strip-frame') ?? '').split('x');
        return tiLeCuaKhung(k) !== `${w}/${h}`;
      });
      check('khung của mỗi thẻ khai ĐÚNG tỉ lệ của chính video đó (16:9 và 9:16 cùng có mặt trong mẫu)',
        saiTiLe.length === 0, saiTiLe.map((k) => `${k.getAttribute('data-minimax-strip-frame')}→${tiLeCuaKhung(k)}`).join(' · '));
      check('… và mẫu THẬT SỰ trộn hai hướng khung (nếu không thì phép trên chứng minh được rất ít)',
        new Set(khungThe.map((k) => k.getAttribute('data-minimax-strip-frame'))).size >= 2);

      const hongKhuon = khungThe.filter((k) => {
        const l = lop(k);
        /* Tách theo khoảng trắng chứ đừng regex `\bw-full\b`: ranh giới từ của JS coi `-` là
           ranh nên nó khớp luôn `max-w-full` và phép đỏ oan chính khuôn đúng (vấp 28/08). */
        return l.includes('w-full')
          || !(l.includes('absolute') && l.includes('inset-0') && l.includes('m-auto')
            && l.includes('max-h-full') && l.includes('max-w-full'));
      });
      check('khung dùng khuôn letterbox §I-bis mục 15 (absolute+inset-0+m-auto+max-h/w-full) và KHÔNG mang `w-full`',
        hongKhuon.length === 0, hongKhuon.map((k) => String((k as HTMLElement).className)).join(' | '));
    }

    /* HÀNG ĐẦU MỘT BẬC CHIỀU CAO — «Mixed control heights on one row» là lỗi §3 của
       `LUAT-GIAO-DIEN.md`, và nó chính là 4px làm dải tràn khỏi con số 128 mà nó tự khai. */
    {
      const hangDau = dai?.firstElementChild ?? null;
      check('hàng đầu của dải khai đúng một bậc control (h-control-sm = 28)',
        lop(hangDau).includes('h-control-sm'), String((hangDau as HTMLElement | null)?.className ?? ''));
      const nutBung = host.querySelector('[data-minimax-footer-expand]');
      check('nút bung toàn màn ở CÙNG bậc 28 với segmented bên trái (không phải `md` 32)',
        lop(nutBung).includes('h-control-sm'), String((nutBung as HTMLElement | null)?.className ?? ''));
    }

    /* BADGE ĐẾM — một con số, không phải một câu văn, và nó phải ĐỔI THEO NẤC. */
    const chipDem = () => {
      const h = dai?.firstElementChild ?? null;
      /* Chip là span duy nhất trên hàng đầu mang `tabular-nums` — đó chính là thứ giữ cho 9→10
         không làm hàng nhích, nên dùng nó làm dấu là dùng đúng đặc điểm định nghĩa của nó. */
      return h === null ? null : h.querySelector('span.tabular-nums');
    };
    check('hàng đầu có badge đếm', chipDem() !== null);
    check('badge đếm nói đúng số mục của nấc đang chọn',
      (chipDem()?.textContent ?? '').trim() === String(mm().library.length),
      `badge «${chipDem()?.textContent?.trim()}» / ${mm().library.length} mục`);

    /* MỘT LOẠI THẺ CHO CẢ HAI NẤC — đổi nấc chỉ đổi CHỮ, không đổi hình dạng hàng. */
    const nacTheoChu = (chu: string) =>
      [...(dai?.querySelectorAll<HTMLButtonElement>('button') ?? [])]
        .find((b) => (b.textContent ?? '').trim() === chu) ?? null;
    {
      const chuKyLib = theNho().map((c) => String((c as HTMLElement).className));
      await act(async () => { nacTheoChu(t('History'))?.click(); });
      const chuKyHis = theNho().map((c) => String((c as HTMLElement).className));
      check('nấc Lịch sử vẽ ĐÚNG số thẻ ấy', chuKyHis.length === chuKyLib.length);
      check('hai nấc dùng CHUNG một hình dạng thẻ (đổi nấc không làm hàng nhảy hình)',
        new Set([...chuKyLib, ...chuKyHis]).size === 1,
        `${new Set([...chuKyLib, ...chuKyHis]).size} hình dạng`);
      check('nấc Lịch sử thay CHỮ chứ không thay thẻ: dòng một là prompt',
        (theNho()[0]?.textContent ?? '').includes('Golden hour drone shot'));
      check('badge đếm theo nấc Lịch sử',
        (chipDem()?.textContent ?? '').trim() === String(mm().history.length));
      await act(async () => { nacTheoChu(t('Library'))?.click(); });
      check('quay lại nấc Thư viện: dòng một là tên file',
        (theNho()[0]?.textContent ?? '').includes('terrace-243f.mp4'));
    }

    /* HÀNH ĐỘNG HIỆN KHI RÊ CHUỘT — ba nút, và chúng phải TRONG SUỐT + KHÔNG BẮT CHUỘT lúc nghỉ.
       `opacity-0` một mình là cái bẫy: nút vô hình vẫn nuốt cú bấm nhắm vào chữ bên dưới. */
    {
      const khay = theNho()[0]?.querySelector('[data-minimax-strip-reuse]')?.closest('div.absolute') ?? null;
      check('thẻ có khay hành động', khay !== null);
      const lk = lop(khay);
      check('khay lúc nghỉ vừa trong suốt vừa KHÔNG bắt chuột (opacity-0 + pointer-events-none)',
        lk.includes('opacity-0') && lk.includes('pointer-events-none'), lk.join(' '));
      check('khay hiện khi rê chuột VÀ khi tiêu điểm bàn phím rơi vào thẻ (đường của người dùng bàn phím)',
        lk.includes('group-hover:opacity-100') && lk.includes('focus-within:opacity-100')
        && lk.includes('group-hover:pointer-events-auto') && lk.includes('focus-within:pointer-events-auto'));
      check('đủ ba hành động: dùng lại tham số · mở thư mục · xoá',
        theNho().every((c) =>
          c.querySelector('[data-minimax-strip-reuse]') !== null
          && c.querySelector('[data-minimax-strip-folder]') !== null
          && (c.querySelector('[data-minimax-strip-delete]') !== null
            || c.querySelector('[data-minimax-strip-remove]') !== null)));
      /* Dữ liệu mẫu nay dựng library TỪ history (một id), nên mọi thẻ tra được lượt chạy của nó
         — nút «dùng lại» phải SỐNG. Bản fixture cũ dùng id khác nhau và nút này chết câm trong
         suốt bản demo; phép này là cái chốt để nó không chết lại. */
      check('nút «dùng lại tham số» SỐNG trên thẻ có bản ghi lượt chạy (fixture id phải khớp)',
        theNho().every((c) => c.querySelector<HTMLButtonElement>('[data-minimax-strip-reuse]')?.disabled === false));
    }

    /* FILE ĐÃ MẤT — nhánh này người dùng gặp thật (dời/xoá ngoài Finder) và nó phải KHÔNG làm
       thẻ đổi hình: cùng chiều cao, cùng khay, chỉ đổi CHỮ (đỏ) và đổi nút xoá thành nút gỡ. */
    {
      const idMat = mm().library[0]?.id ?? '';
      await act(async () => { mm().setMissingOutputs([idMat]); });
      const theMat = theNho()[0] ?? null;
      check('thẻ có file mất vẫn cao đúng khuôn cũ (không mọc thêm dòng cảnh báo)',
        String((theMat as HTMLElement | null)?.className ?? '') === String((theNho()[1] as HTMLElement | null)?.className ?? ''));
      check('thẻ nói thẳng file đã mất, bằng chữ đỏ trên chính dòng phụ',
        (theMat?.querySelector('.text-danger')?.textContent ?? '').includes(t('File missing')));
      check('nút xoá đổi thành nút GỠ BẢN GHI, và nó SỐNG (không hỏi lại: file vốn đã không còn)',
        theMat?.querySelector('[data-minimax-strip-delete]') === null
        && theMat?.querySelector<HTMLButtonElement>('[data-minimax-strip-remove]')?.disabled === false);
      const truoc = mm().history.length;
      await act(async () => { theMat?.querySelector<HTMLButtonElement>('[data-minimax-strip-remove]')?.click(); });
      check('bấm GỠ thì bản ghi mồ côi biến mất, không lỗi vòng lặp',
        mm().history.length === truoc - 1, `${truoc} → ${mm().history.length}`);
      await act(async () => { applyMockScenario('historyLibrary'); });
    }

    /* TRẠNG THÁI RỖNG — một THẺ MA đúng hình dạng thẻ thật + lời chỉ đường, không phải một câu
       chữ nhỏ lửng lơ. Phép này dùng kịch bản `idle` (history/library đều rỗng). */
    {
      await act(async () => { applyMockScenario('idle'); });
      check('dải rỗng: không còn thẻ nào', theNho().length === 0);
      const ma = host.querySelector('[data-minimax-strip-empty]');
      check('dải rỗng có THẺ MA thay chỗ', ma !== null);
      check('thẻ ma cao ĐÚNG bằng thẻ thật (h-14) — dải rỗng và dải đầy cùng một bố cục',
        lop(ma).includes('h-14') && lop(theNho()[0] ?? ma!).includes('h-14'));
      /* MŨI TEXT2 (29/08): hai câu chỉ đường của thẻ ma RÚT NGẮN (lời mời «tả video… bấm TẠO
         VIDEO» đã đứng giữa khung xem cùng màn) — gate ghim theo câu MỚI, ý phép thử giữ nguyên:
         thẻ ma phải mang lời chỉ đường, và Lịch sử phải có câu RIÊNG khác câu của Thư viện. */
      check('thẻ ma có LỜI CHỈ ĐƯỜNG, không chỉ một lời than',
        (ma?.textContent ?? '').includes(t('Every finished file lands here.')));
      check('badge đếm nói 0 chứ không biến mất (§I-10 khung không nhảy)',
        (chipDem()?.textContent ?? '').trim() === '0');
      await act(async () => { nacTheoChu(t('History'))?.click(); });
      check('nấc Lịch sử rỗng có lời chỉ đường RIÊNG (không dùng chung câu của Thư viện)',
        (host.querySelector('[data-minimax-strip-empty]')?.textContent ?? '')
          .includes(t('Every finished run is logged here, ready to reuse.')));
      await act(async () => { nacTheoChu(t('Library'))?.click(); });
      await act(async () => { applyMockScenario('historyLibrary'); });
    }

    /* ĐỐI CHỨNG ÂM CỦA CẢ NHÓM: máy quét phải BẮT được một khung tiêm sai khuôn — không thì mọi
       phép trên chỉ là một vòng lặp không bao giờ đỏ. */
    {
      const khungGia = win.document.createElement('div');
      khungGia.className = 'w-full max-h-full aspect-video';
      khungGia.setAttribute('style', 'aspect-ratio: 4 / 3');
      khungGia.setAttribute('data-minimax-strip-frame', '1344x768');
      const l = String(khungGia.className).split(/\s+/);
      check('đối chứng âm: khung tiêm mang `w-full` bị bắt',
        l.includes('w-full') && !l.includes('m-auto'));
      check('đối chứng âm: khung tiêm khai tỉ lệ KHÁC kích thước nó tự xưng bị bắt',
        tiLeCuaKhung(khungGia) !== '1344/768');
    }

    const nutMo = () => host.querySelector<HTMLButtonElement>('[data-minimax-footer-expand]');
    const ngan = () => host.querySelector('[data-minimax-library-drawer]');
    check('nút mũi tên có mặt, khai aria-expanded=false lúc đóng',
      nutMo() !== null && nutMo()?.getAttribute('aria-expanded') === 'false');
    check('chưa bấm thì KHÔNG có ngăn nào đang mở', ngan() === null);

    /* Mở → đóng bằng Esc. */
    await act(async () => { nutMo()?.click(); });
    check('bấm mũi tên → ngăn mở, là một dialog có nhãn', ngan() !== null
      && ngan()?.getAttribute('role') === 'dialog'
      && (ngan()?.getAttribute('aria-label') ?? '') !== '');
    /* ĐỔI KỲ VỌNG 28/08 (mũi MM-UI), KHÔNG XOÁ PHÉP: phép này vốn hỏi «trong ngăn có chữ Open»
       để chứng minh ngăn là bản ĐẦY ĐỦ chứ không phải bản sao thẻ nhỏ. Từ đợt vấn đề 8, bốn
       hành động là `IconButton` trong khay hover — chúng có TÊN KHẢ TRUY CẬP chứ không có nhãn
       chữ (đó chính là thứ dọn được cú tràn 89px). Nên phép giữ nguyên câu hỏi, đổi cách hỏi:
       mỗi bản ghi một thẻ, và hành động gọi được bằng `aria-label`. */
    check('ngăn mở ra chứa TRỌN thư viện (một thẻ cho mỗi bản ghi, hành động gọi được bằng tên khả truy cập)',
      (ngan()?.querySelectorAll('[data-minimax-library-card]').length ?? 0) === mm().library.length
      && [...(ngan()?.querySelectorAll('[data-minimax-library-open]') ?? [])]
        .every((b) => b.getAttribute('aria-label') === t('Open')));

    /* ══ NGĂN MỞ RỘNG — LƯỚI THUMBNAIL (mũi MM-UI 28/08, VẤN ĐỀ 8 CỦA ĐẠI CA) ═══════════════
       «Thẻ video trong Thư viện/Lịch sử quá to (đang chiếm trọn bề ngang, xấu và phí chỗ)».

       BỐN SỐ ĐO TRÊN TRÌNH DUYỆT THẬT trước khi sửa (Chrome 1512×950, `?mmDemo=historyLibrary`,
       `getBoundingClientRect` trong ngăn 1480×633) — jsdom KHÔNG lấy được chúng (§I-bis mục 16),
       nên chúng được ghi ở đây làm CỚ, còn phép bên dưới ghim BẤT BIẾN CLASS tương đương:
         · thẻ Thư viện 256×242 → hai bản ghi lấp 13,2% ngăn;
         · hàng nút trong thẻ: clientWidth 232 mà scrollWidth 321 → **89 px bị cắt cụt**, nhãn
           «Dùng lại» và nút «Xoá» tràn ra ngoài thẻ và bấm không tới. Đây là chữ «xấu»;
         · nấc Lịch sử: hàng 1440×41 — TRỌN bề ngang — và 0 thumbnail trong cả bảng.
       ĐO LẠI SAU KHI SỬA, cùng khổ cửa sổ: thẻ 160×126 (diện tích 61 952 → 20 160 px², **giảm
       67%**), scrollWidth == clientWidth == 160 (hết tràn), 8 thẻ một hàng thay vì 5, nấc Lịch
       sử 0 thẻ `<table>` và mọi thẻ mang thumbnail đúng tỉ lệ (1344×768 → hộp 160×91; 768×1344
       → hộp 55×96).

       PHÉP CŨ KHÔNG BỊ XOÁ, CHỈ ĐỔI KỲ VỌNG: «ô preview cao bằng nhau» và «khung đúng khuôn
       letterbox» vẫn còn nguyên — chúng là bài học của đợt FOOTER và vẫn đúng ở lưới mới. Cái
       thêm vào là ba phép mà bản cũ không có và vì thế không bắt được lỗi Đại ca thấy: thẻ có
       khuôn NHỎ CỐ ĐỊNH · không còn hàng nút trong dòng chảy (nguồn của cú tràn 89px) · hai nấc
       vẽ CÙNG một lưới. ─────────────────────────────────────────────────────────────────────── */
    {
      const theLon = [...(ngan()?.querySelectorAll('[data-minimax-library-card]') ?? [])];
      check('ngăn Thư viện là một LƯỚI thẻ (mỗi bản ghi một thẻ), không phải một hàng cuộn ngang',
        theLon.length === mm().library.length, `${theLon.length} thẻ`);
      check('lưới XUỐNG DÒNG để lấp chiều cao ngăn (flex-wrap), không cuộn ngang',
        String((theLon[0]?.parentElement as HTMLElement | null)?.className ?? '').split(/\s+/).includes('flex-wrap'));

      /* THUMBNAIL NHỎ GỌN — khuôn thẻ là `w-40` và ô ảnh `h-24`, khai CỐ ĐỊNH cho mọi thẻ. Đây
         là bất biến class thay cho con số 160×126 đo được ở trên. */
      const lechKhuon = theLon.filter((c) => !lop(c).includes('w-40'));
      check('mỗi thẻ mang khuôn thumbnail NHỎ CỐ ĐỊNH (`w-40`), không còn thẻ 256px kiểu cũ',
        lechKhuon.length === 0, `${lechKhuon.length} thẻ lệch khuôn`);
      const oAnhLon = [...(ngan()?.querySelectorAll('[data-minimax-library-tile]') ?? [])];
      check('mỗi thẻ có ĐÚNG một ô ảnh, cao CỐ ĐỊNH `h-24` cho cả video dọc lẫn ngang (hết răng cưa)',
        oAnhLon.length === theLon.length && oAnhLon.every((o) => lop(o).includes('h-24')),
        `${oAnhLon.length} ô`);

      /* NGUỒN CỦA CÚ TRÀN 89 PX: bốn nút CHỮ nằm trong dòng chảy của một thẻ hẹp. Nay hành động
         sống trong một khay `absolute` — một khay tuyệt đối KHÔNG THỂ nong thẻ ra, nên lỗi ấy
         không còn cửa tái diễn. Phép này canh đúng cái tính chất đó, không canh pixel. */
      const khayLon = theLon.map((c) => c.querySelector('[data-minimax-library-tray]'));
      check('mọi thẻ có khay hành động, và khay là `absolute` (không nong được thẻ → hết tràn nút)',
        khayLon.every((k) => k !== null && lop(k).includes('absolute')));
      check('khay lúc nghỉ vừa trong suốt vừa KHÔNG bắt chuột (opacity-0 + pointer-events-none)',
        khayLon.every((k) => lop(k).includes('opacity-0') && lop(k).includes('pointer-events-none')));
      check('khay hiện khi rê chuột VÀ khi tiêu điểm bàn phím rơi vào thẻ (đường của người dùng bàn phím)',
        khayLon.every((k) => lop(k).includes('group-hover:opacity-100') && lop(k).includes('focus-within:opacity-100')
          && lop(k).includes('group-hover:pointer-events-auto') && lop(k).includes('focus-within:pointer-events-auto')));
      check('không một thẻ nào còn hàng nút CHỮ trong dòng chảy (đúng thứ đã tràn 89px ở bản cũ)',
        theLon.every((c) => c.querySelector('div.h-control-sm') === null
          && [...c.querySelectorAll('button')].every((b) => b.closest('[data-minimax-library-tray]') !== null
            || b === c.querySelector('button'))));

      /* BỐN HÀNH ĐỘNG CŨ KHÔNG MẤT MỘT CÁI NÀO — chỉ đổi chỗ vào khay (lời Đại ca: «giữ mọi hành
         động sẵn có … trong khay hover»). */
      /* HM-AI-01 thêm hành động thứ năm «Mở trong Fast Cut» — năm nút `sm` (152 px) vẫn lọt thẻ `w-40`.
         ĐỔI KỲ VỌNG 26/09, KHÔNG XOÁ PHÉP: hành động thứ sáu «Tiếp cảnh» (182 px > 160) vào menu «…»
         cùng «Thư mục». Khay vẫn ĐÚNG năm nút; «Thư mục» không mất — phép dưới mở menu và đòi nó. */
      check('khay mỗi thẻ ĐÚNG năm nút: dùng lại · mở · Fast Cut · «…» · xoá(hoặc gỡ)',
        theLon.every((c) =>
          c.querySelector('[data-minimax-library-reuse]') !== null
          && c.querySelector('[data-minimax-library-open]') !== null
          && c.querySelector('[data-minimax-library-fastcut]') !== null
          && c.querySelector(`[data-minimax-library-tray] button[aria-label="${t('More actions')}"]`) !== null
          && (c.querySelector('[data-minimax-library-delete]') !== null
            || c.querySelector('[data-minimax-library-remove]') !== null)
          && (c.querySelector('[data-minimax-library-tray]')?.querySelectorAll('button').length ?? 0) === 5));

      /* MENU «…» — khuôn `HeaderOverflow` sẵn có (nút «…» + PopoverAnchor): hai mục có chữ, mục
         mờ nói lý do, Esc đóng MENU chứ không đóng NGĂN, tiêu điểm về nút «…». Hộp phải THOÁT
         khỏi thẻ: vỏ thẻ không được `overflow-hidden` (cắt cụt mọi hộp bật ra từ khay — kể cả
         hộp hỏi-xoá); bo góc + cắt tràn nằm ở nút chính. */
      {
        const the0 = theLon[0] as HTMLElement;
        const khay0 = the0.querySelector('[data-minimax-library-tray]');
        const nutThem = () => khay0?.querySelector<HTMLButtonElement>(`button[aria-label="${t('More actions')}"]`) ?? null;
        const mucMenu = (chu: string) =>
          [...(khay0?.querySelectorAll<HTMLButtonElement>('[role="dialog"] button') ?? [])]
            .find((b) => (b.textContent ?? '').trim() === chu) ?? null;
        check('vỏ thẻ KHÔNG cắt tràn (hộp từ khay thoát ra được); nút chính mới bo góc + cắt tràn',
          !lop(the0).includes('overflow-hidden')
            && lop(the0.querySelector('button')).includes('overflow-hidden') && lop(the0.querySelector('button')).includes('rounded-control'));
        check('nút «…» có tên khả truy cập + aria-haspopup, lúc đóng aria-expanded=false, cỡ `sm` như bốn nút kia',
          nutThem()?.getAttribute('aria-haspopup') === 'menu' && nutThem()?.getAttribute('aria-expanded') === 'false'
            && lop(nutThem()).includes('h-control-sm') && lop(khay0?.querySelector('button') ?? null).includes('h-control-sm'));
        await act(async () => { nutThem()?.focus(); nutThem()?.click(); });
        const tiep = mucMenu(t('Continue scene'));
        const thuMuc = mucMenu(t('Folder'));
        check('bấm «…» ⇒ menu mở, có «Tiếp cảnh» + «Thư mục» bằng CHỮ (không chỉ icon)',
          tiep !== null && thuMuc !== null && nutThem()?.getAttribute('aria-expanded') === 'true');
        check('ngoài vỏ desktop: «Tiếp cảnh» MỜ kèm lý do (không biến mất, không bấm được)',
          tiep?.disabled === true && tiep?.getAttribute('title') === t('Available in the desktop app.'));
        check('menu nằm TRONG khay ⇒ tiêu điểm trong menu vẫn giữ khay hiện (focus-within), không mờ dưới chính menu',
          khay0?.contains(tiep ?? null) === true);
        await act(async () => {
          win.document.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        });
        check('Esc đóng MENU, ngăn Thư viện VẪN MỞ (Esc không ăn hai tầng)', mucMenu(t('Folder')) === null && ngan() !== null);
        check('… tiêu điểm ở nút «…» (người dùng bàn phím không rơi về body)', win.document.activeElement === nutThem());
        await act(async () => { nutThem()?.click(); });
        await act(async () => { nutThem()?.click(); });
        check('bấm «…» lần hai ĐÓNG menu', mucMenu(t('Folder')) === null);
      }

      const khungLon = [...(ngan()?.querySelectorAll('[data-minimax-library-frame]') ?? [])];
      const oCao = khungLon.map((k) => String((k.parentElement as HTMLElement | null)?.className ?? ''));
      check('MỌI ô preview trong ngăn cao BẰNG NHAU (một chữ ký class duy nhất — hết răng cưa h-40/h-28)',
        new Set(oCao).size === 1, `${new Set(oCao).size} chiều cao khác nhau`);
      const saiLon = khungLon.filter((k) => {
        const [w, h] = (k.getAttribute('data-minimax-library-frame') ?? '').split('x');
        const l = String((k as HTMLElement).className).split(/\s+/);
        return tiLeCuaKhung(k) !== `${w}/${h}`
          || l.includes('w-full')
          || !(l.includes('absolute') && l.includes('inset-0') && l.includes('m-auto')
            && l.includes('max-h-full') && l.includes('max-w-full'));
      });
      check('khung trong ngăn: đúng tỉ lệ video + đúng khuôn letterbox §I-bis mục 15, không `w-full`',
        khungLon.length === theLon.length && saiLon.length === 0,
        saiLon.map((k) => k.getAttribute('data-minimax-library-frame')).join(' · '));
      check('… và mẫu THẬT SỰ trộn hai hướng khung (nếu không thì phép trên chứng minh được rất ít)',
        new Set(khungLon.map((k) => k.getAttribute('data-minimax-library-frame'))).size >= 2);

      /* NẤC LỊCH SỬ TRONG NGĂN: bảng 9 cột chiếm trọn bề ngang đã đi, và nó vẽ ĐÚNG lưới trên. */
      const nacNgan = (chu: string) =>
        [...(ngan()?.querySelectorAll<HTMLButtonElement>('button') ?? [])]
          .find((b) => (b.textContent ?? '').trim() === chu) ?? null;
      await act(async () => { nacNgan(t('History'))?.click(); });
      check('nấc Lịch sử trong ngăn KHÔNG còn <table> chiếm trọn bề ngang',
        (ngan()?.querySelectorAll('table').length ?? -1) === 0);
      const theSu = [...(ngan()?.querySelectorAll('[data-minimax-library-card]') ?? [])];
      check('nấc Lịch sử vẽ ĐÚNG một thẻ cho mỗi lượt chạy', theSu.length === mm().history.length);
      check('hai nấc dùng CHUNG một hình dạng thẻ (đổi nấc không làm ngăn nhảy hình)',
        new Set([...theLon, ...theSu].map((c) => String((c as HTMLElement).className))).size === 1);
      check('thẻ Lịch sử lấy PROMPT làm dòng chữ (thứ người ta quét mắt tìm), không lấy tên file',
        (theSu[0]?.textContent ?? '').includes('Golden hour drone shot'));
      /* «Đừng vứt thông tin — chuyển chỗ»: tám cột cũ phải còn đọc được, nay ở tooltip của thẻ. */
      /* Đọc tooltip của CẢ HAI thẻ: hai bản ghi mẫu cố ý khác mode/preset/khổ, nên gộp lại là
         phủ đủ mọi cột. Soi một thẻ thôi thì một cột hỏng vẫn có thể trốn. */
      const tip = theSu.map((c) => c.querySelector('button')?.getAttribute('title') ?? '').join(' ¦ ');
      check('tám cột của bảng cũ KHÔNG bị vứt — chúng ở tooltip của thẻ (mode·quality·size·length·seed·created·status)',
        [t('Text to Video'), t('Reference'), t('Balanced'), t('High'), '1344×768', '768×1344',
          '10.1s', '5.2s', t('Seed'), t('Completed')].every((x) => tip.includes(x)),
        tip);
      await act(async () => { nacNgan(t('Library'))?.click(); });
    }
    check('nút mũi tên đổi aria-expanded=true khi ngăn mở',
      nutMo()?.getAttribute('aria-expanded') === 'true');
    await act(async () => {
      win.document.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    check('Esc đóng ngăn', ngan() === null);

    /* Mở → đóng bằng cú bấm RA NGOÀI (lớp phủ trong suốt). */
    await act(async () => { nutMo()?.click(); });
    check('mở lại được sau khi đã đóng', ngan() !== null);
    const phu = host.querySelector<HTMLElement>('[data-minimax-library-scrim]');
    check('có lớp phủ bắt cú bấm ra ngoài', phu !== null);
    await act(async () => { phu?.click(); });
    check('bấm ra ngoài đóng ngăn', ngan() === null);

    /* ── TIÊU ĐIỂM: ĐI RỒI VỀ, VÀ KHÔNG BAO GIỜ TỰ ĐI LÚC MOUNT (bug 12/09) ─────────────────
       Vùng này trước đây KHÔNG có một phép nào hỏi `activeElement`, nên effect tiêu điểm của
       dải đáy cướp tiêu điểm mỗi lần mở workspace mà mọi gate vẫn xanh. Ba phép, kèm đối chứng
       dương ở hai cửa mở/đóng — nếu không thì phép «không cướp» có thể xanh chỉ vì tiêu điểm
       chẳng bao giờ đi đâu cả. */
    check('MỞ WORKSPACE KHÔNG CƯỚP TIÊU ĐIỂM: ô đang gõ ngoài cây vẫn giữ tiêu điểm sau mount',
      tieuDiemSauMount === oNgoai,
      `${(tieuDiemSauMount as HTMLElement | null)?.tagName ?? 'null'}`
      + ` ${(tieuDiemSauMount as HTMLElement | null)?.getAttribute('data-minimax-footer-expand') === ''
        ? '(đúng cái nút mũi tên của dải đáy!)' : ''}`);

    /* ĐƯỜNG CHUỘT: bấm nút mũi tên thì trình duyệt trao tiêu điểm cho chính nó (jsdom thì
       không, nên gate phải focus tay để diễn đúng đường người dùng). */
    await act(async () => { nutMo()?.focus(); nutMo()?.click(); });
    check('đối chứng dương: MỞ ngăn thì tiêu điểm vào nút Đóng (người dùng bàn phím không bị bỏ ngoài)',
      win.document.activeElement === host.querySelector('[data-minimax-drawer-close]'));
    await act(async () => {
      host.querySelector<HTMLButtonElement>('[data-minimax-drawer-close]')?.click();
    });
    check('nút X đóng ngăn', ngan() === null);
    check('… và ĐÓNG thì tiêu điểm TRẢ VỀ đúng nút mũi tên đã mở nó',
      win.document.activeElement === nutMo(),
      (win.document.activeElement as HTMLElement | null)?.tagName ?? 'null');

    /* ĐƯỜNG PHÍM TẮT: `usePhimTatMiniMax` gọi `nut.click()` mà KHÔNG focus nút — lúc ấy tiêu
       điểm đang ở chỗ Boss gõ dở, và đóng ngăn phải trả nó về ĐÚNG CHỖ ẤY, không ném xuống nút
       mũi tên ở cuối màn. Đây là thứ một cờ «đã từng mở» không làm được. */
    oNgoai.focus();
    await act(async () => { nutMo()?.click(); });
    await act(async () => {
      host.querySelector<HTMLButtonElement>('[data-minimax-drawer-close]')?.click();
    });
    check('mở bằng PHÍM TẮT rồi đóng: tiêu điểm về đúng chỗ đang gõ, không rơi xuống dải đáy',
      win.document.activeElement === oNgoai,
      (win.document.activeElement as HTMLElement | null)?.tagName ?? 'null');

    /* Mở → đóng bằng nút X (phép cũ, giữ nguyên — cửa đóng thứ ba vẫn phải đóng được). */
    await act(async () => { nutMo()?.click(); });
    await act(async () => {
      host.querySelector<HTMLButtonElement>('[data-minimax-drawer-close]')?.click();
    });
    check('nút X đóng ngăn (lượt hai — trạng thái không dính)', ngan() === null);

    /* Đối chứng âm: Esc khi ngăn ĐÃ đóng không được làm gì cả (và không được ném lỗi) — một
       tai nghe phím sống mãi là thứ sẽ nuốt Esc của màn hình khác. */
    let noLoi = true;
    try {
      await act(async () => {
        win.document.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      });
    } catch { noLoi = false; }
    check('đối chứng âm: Esc lúc ngăn đã đóng là vô hại', noLoi && ngan() === null);

    /* ── NGĂN LÀ MODAL (26/09): Tab QUẤN VÒNG trong ngăn; ⌘. — và CHỈ ⌘. — đi xuyên ngăn ──────
       jsdom không tự dời tiêu điểm khi Tab, nên phép diễn đúng phần bẫy làm: ở MÉP thì quấn, lạc
       ra ngoài thì kéo về, ở GIỮA thì không đụng (đối chứng: bẫy không nuốt mọi cú Tab). */
    await act(async () => { nutMo()?.focus(); nutMo()?.click(); });
    const tab = async (shift = false) => {
      const ev = new win.KeyboardEvent('keydown', { key: 'Tab', shiftKey: shift, bubbles: true, cancelable: true });
      await act(async () => { (win.document.activeElement ?? win.document.body).dispatchEvent(ev); });
      return ev;
    };
    {
      const cac = [...(ngan()?.querySelectorAll<HTMLElement>('button:not([disabled])') ?? [])];
      const dau = cac[0];
      const cuoi = cac[cac.length - 1];
      check('ngăn có ≥ 3 đích Tab (phép quấn vòng có nghĩa)', cac.length >= 3, String(cac.length));
      cuoi?.focus();
      await tab();
      check('Tab ở đích CUỐI ⇒ quấn về đích ĐẦU của ngăn', win.document.activeElement === dau);
      await tab(true);
      check('⇧Tab ở đích ĐẦU ⇒ quấn về đích CUỐI', win.document.activeElement === cuoi);
      const giua = cac[1];
      giua?.focus();
      const evGiua = await tab();
      check('đối chứng: Tab ở GIỮA ngăn không bị chặn (bẫy chỉ làm việc ở mép)',
        !evGiua.defaultPrevented && win.document.activeElement === giua);
      (win.document.activeElement as HTMLElement | null)?.blur();
      await tab();
      check('tiêu điểm lạc ra ngoài (body) ⇒ Tab kéo về trong ngăn', ngan()?.contains(win.document.activeElement) === true);
    }

    /* ⌘. xuyên ngăn: đếm lời gọi `requestCancel` (cửa đầu tiên của `cancelRun`) để bắt cả gửi đôi. */
    {
      const goc = mm().requestCancel;
      let soLan = 0;
      useMiniMax.setState({ requestCancel: () => { soLan += 1; goc(); } });
      const cmdChamTren = async (el: Element) => {
        const ev = new win.KeyboardEvent('keydown', { key: '.', code: 'Period', metaKey: true, bubbles: true, cancelable: true });
        await act(async () => { el.dispatchEvent(ev); });
        return ev;
      };
      await act(async () => { useMiniMax.setState({ genStatus: 'generating' }); });
      const ev1 = await cmdChamTren(ngan() ?? win.document.body);
      check('⌘. KHI NGĂN MỞ ⇒ huỷ đúng lượt đang chạy (generating → cancelling), phím được nhận',
        mm().genStatus === 'cancelling' && soLan === 1 && ev1.defaultPrevented);
      check('… ngăn vẫn mở (⌘. không phải phím đóng ngăn)', ngan() !== null);
      await cmdChamTren(ngan() ?? win.document.body);
      check('⌘. lần hai (đang cancelling) KHÔNG gửi lệnh huỷ thứ hai', soLan === 1 && mm().genStatus === 'cancelling');

      /* Đối chứng: lá chắn modal vẫn nguyên cho MỌI phím khác và cho MỌI hộp modal khác. */
      await act(async () => { useMiniMax.setState({ genStatus: 'generating' }); });
      const hopKhac = win.document.createElement('div');
      hopKhac.setAttribute('role', 'dialog');
      hopKhac.setAttribute('aria-modal', 'true');
      win.document.body.appendChild(hopKhac);
      await cmdChamTren(win.document.body);
      check('đối chứng: có THÊM một hộp modal khác (Control Center…) ⇒ ⌘. bị nhả, không huỷ',
        soLan === 1 && mm().genStatus === 'generating');
      hopKhac.remove();
      const oNhapTruoc = win.document.activeElement;
      const evL = new win.KeyboardEvent('keydown', { key: 'l', code: 'KeyL', metaKey: true, bubbles: true, cancelable: true });
      await act(async () => { (ngan() ?? win.document.body).dispatchEvent(evL); });
      check('đối chứng: phím khác (⌘L nhảy tới ô prompt) VẪN bị ngăn modal chặn',
        !evL.defaultPrevented && win.document.activeElement === oNhapTruoc);
      await act(async () => { useMiniMax.setState({ requestCancel: goc, genStatus: 'idle' }); });
    }
    await act(async () => { host.querySelector<HTMLButtonElement>('[data-minimax-drawer-close]')?.click(); });
    check('đóng ngăn sau phép modal', ngan() === null);
  }

  console.log(`\n${passed} ✓ · ${failed} ✗`);
  if (failed > 0) throw new Error(`check:minimax:layout ĐỎ — ${failed} ca hỏng`);
  console.log('PASS MINIMAX_PREVIEW_ASPECT_LOCKED');
  console.log('PASS MINIMAX_CREATE_COLUMN_RIGHT');
  console.log('PASS MINIMAX_FOOTER_LIBRARY_DRAWER');
}
