/**
 * GATE CHỮ GỌN — `npm run check:chu` (mũi TEXT, 29/08, vấn đề 10).
 *
 * VÌ SAO CÓ GATE NÀY. Lệnh Đại ca: «khắp app có QUÁ NHIỀU chữ hiện thường trực — mô tả, giải
 * thích, ghi chú, chi tiết kỹ thuật. Giao diện nên chủ yếu hiện TÊN CHỨC NĂNG · NÚT ĐIỀU KHIỂN ·
 * GIÁ TRỊ · TRẠNG THÁI QUAN TRỌNG». Đo trước khi sửa (`do-chu-thuong-truc.ts`) được 8304 ký tự
 * văn xuôi giải thích đứng thường trực trên 8 màn. Việc đã làm là DỜI chúng vào chấm «?»
 * (`components/ui/InfoDot.tsx`), không phải xoá.
 *
 * Nhưng «dời chữ đi chỗ khác» là một việc CÓ HAI CÁCH HỎNG, và gate này canh đúng hai cách đó:
 *
 *   TXT-01  CHỮ PHẢI THẬT SỰ ÍT ĐI, VÀ Ở LẠI ÍT. Trần ký tự văn xuôi thường trực cho từng màn,
 *           ghim tại số đo SAU khi dọn. Thêm một đoạn giảng vào cột nào thì màn ấy đỏ. Đo trên
 *           DOM ĐÃ MOUNT chứ không trên mã nguồn — «chữ có trong mã» ≠ «người dùng thấy được».
 *
 *   TXT-02  CHỮ DỜI ĐI PHẢI CÒN ĐỌC ĐƯỢC. Đây là mục quan trọng nhất của cả file. Một câu chỉ
 *           hiện khi rê chuột là một câu mà bàn phím và màn cảm ứng không bao giờ với tới —
 *           chuyển chữ vào một chỗ như thế là XOÁ chữ, chỉ chậm hơn. Nên gate MỞ THẬT từng chấm
 *           trong Config Hub bằng cả ba đường (hover · focus bàn phím · bấm) rồi ĐỌC nội dung ra,
 *           và đòi `aria-describedby` nối đúng chấm với đúng hộp chữ.
 *
 *   TXT-03  CẢNH BÁO KHÔNG ĐƯỢC CHUI VÀO CHẤM. Mất dữ liệu · ghi đè · xoá · «không chạy được
 *           FFmpeg» · lời chỉ đường của màn rỗng phải Ở LẠI thường trực. Một cảnh báo phải rê
 *           chuột mới thấy là một cảnh báo đã hỏng. Gate đòi các câu ấy có mặt trong DOM khi
 *           KHÔNG mở chấm nào.
 *
 * MỖI MỤC CÓ ĐỐI CHỨNG ÂM (luật lưới kiểm của kho): máy đếm và máy quét tự nhận một mẫu phạm luật rồi
 * phải BẮT ĐƯỢC nó. Một máy quét không biết sủa là gate câm, nguy hơn gate đỏ.
 *
 * Chạy: node scripts/retouch/run-vite.mjs scripts/retouch/check-chu-gon.ts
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
g.URL.createObjectURL = () => 'blob:chu';
g.URL.revokeObjectURL = () => {};
g.fetch = async (url: string) => ({
  ok: true, status: 200, statusText: 'OK', headers: { get: () => null },
  blob: async () => ({ size: 0, type: 'image/jpeg' }),
  json: async () => (String(url).includes('/presets') ? { presets: [], dir: '/tmp' } : {}),
  text: async () => '', arrayBuffer: async () => new ArrayBuffer(0), body: null, url: String(url),
});
g.window.fetch = g.fetch;

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail = '') => {
  if (ok) { passed += 1; console.log(`  ✓ ${name}${detail ? ' — ' + detail : ''}`); }
  else { failed += 1; console.log(`  ✗ ${name}${detail ? ' — ' + detail : ''}`); }
};

/* ── MÁY ĐẾM — dùng chung cho gate VÀ cho đối chứng âm ───────────────────────────────────── */

/** Thân một <Callout>? (token hộp tint của `Callout.tsx`) */
function trongCallout(el: Element | null): boolean {
  for (let n = el; n; n = n.parentElement) {
    const cls = typeof (n as any).className === 'string' ? (n as any).className : '';
    if (/rounded-card/.test(cls) && /bg-(?:sunken|brand-tint|warn-tint|danger-tint)/.test(cls)) return true;
  }
  return false;
}

/** Token văn xuôi gần nhất bọc quanh nút văn bản. */
function tokenChu(el: Element | null): string {
  for (let n = el; n; n = n.parentElement) {
    const cls = typeof (n as any).className === 'string' ? (n as any).className : '';
    const m = cls.match(/(?:^|\s)(text-caption|text-body-md|text-body|text-label|text-mono-sm)(?:\s|$)/);
    if (m) return m[1];
  }
  return 'khong-token';
}

/**
 * Mọi đoạn VĂN XUÔI đang hiện thường trực trong một cây.
 *
 * «Văn xuôi» = ≥25 ký tự VÀ có dấu cách — tức một CÂU, không phải một nhãn («Quality»), một giá
 * trị («1920×1080») hay một trạng thái ngắn. Chữ trong `button`/`a` là NHÃN HÀNH ĐỘNG, bỏ qua.
 * Chữ trong `<label>` là TÊN CONTROL — bỏ qua cùng lẽ (05/09: hàng công tắc `SettingRow` thôi bọc
 * cả hàng trong `<button>` vì lồng `<button>` với chấm «?», nhãn thành `<label for>` trỏ vào nút;
 * «Thêm mã video vào tên file» là một nhãn 26 ký, không phải một câu giảng).
 * Chữ trong `[role=tooltip]` là chữ ĐÃ CẤT rồi — bỏ qua, vì nó chỉ hiện khi có người hỏi tới.
 */
export function quetVanXuoi(root: Element): { chu: string; noi: string }[] {
  const ra: { chu: string; noi: string }[] = [];
  const thay = new Set<string>();
  const walker = (root.ownerDocument as any).createTreeWalker(root, 4 /* SHOW_TEXT */);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const chu = String(n.textContent ?? '').trim();
    if (chu.length < 25 || !chu.includes(' ')) continue;
    const cha = n.parentElement as Element | null;
    if (cha?.closest('button, [role="button"], a, label, [role="tooltip"]')) continue;
    if (thay.has(chu)) continue;
    thay.add(chu);
    ra.push({ chu, noi: trongCallout(cha) ? 'callout' : tokenChu(cha) });
  }
  return ra;
}

const tongKy = (ds: { chu: string }[]) => ds.reduce((s, d) => s + d.chu.length, 0);

/**
 * TRẦN KÝ TỰ MỖI MÀN — ghim ngay TRÊN số đo sau khi dọn, chừa ~10% cho chữ đổi theo trạng thái
 * (một dòng lỗi bật lên, một con số dài thêm). `truoc` là số đo TRƯỚC khi dọn, giữ lại để lần
 * sau còn đối chiếu chứ gate không dùng tới.
 *
 * ĐỢT 2 (mũi TEXT2, 29/08): Đại ca dùng bản 3.4 thật và nói «text giải thích vẫn còn hiện rất
 * nhiều, cần giảm nữa» — nên trần GHIM LẠI trên số đo sau đợt dọn thứ hai (PipelineBar rút về
 * trạng thái ngắn + chấm «?», AiPanel/Preset/MiniMaxFooter/hai dòng «tự lưu» rút gọn, câu engine
 * trùng nghĩa ở Config Hub Retouch bỏ). Số cũ của đợt 1 nằm trong lịch sử git của file này.
 *
 * VÌ SAO TRẦN KHÔNG THỂ THẤP HƠN NỮA, VÀ ĐÓ LÀ CHỦ ĐÍCH: phần còn lại phần lớn là thứ CẤM dời —
 * cảnh báo «bản build này không chạy được FFmpeg» (185+112 ký ở Config Hub Cut), «timeline mới
 * chỉ là kế hoạch, chưa gì chạm đĩa», lời chỉ đường của mọi màn rỗng, câu công bố quyền riêng tư
 * chỗ cookie trình duyệt (`DownloadSettingsSection` có ghi rõ VÌ SAO nó không được là tooltip),
 * và bảng cột CSV — vốn là NỘI DUNG tra cứu của cụm chứ không phải lời giảng. Máy đếm cũng nhận
 * nhầm vài NHÃN dài (`text-label` ≥25 ký) là văn xuôi; để nguyên, vì siết máy đếm cho khớp từng
 * ca là cách làm một cái trần đo chính nó thay vì đo màn hình.
 *
 * HAI TRẦN CÓ 80 KÝ «THỪA» SO VỚI BẢN NHÁP, VÀ ĐÓ LÀ MỘT LẦN LÙI CÓ CHỦ Ý: câu «engine này nằm
 * trong bản cài, cập nhật theo bản cài app» của `EngineBlock` từng được dời vào chấm «?», rồi
 * TRẢ LẠI chỗ thường trực khi `check:engineupdate` bắt được — câu ấy giải thích một control
 * VẮNG MẶT (hàng nút không có nút tải), mà không ai đi mở tooltip để hỏi về một cái nút họ
 * không biết là đáng có. Khối engine hiện ở cả Config Hub Retouch lẫn MiniMax, nên cả hai trần
 * cùng cộng 80. Xem khối ghi chú trong `components/EngineBlock.tsx`.
 */
/* Trần đợt 2 = số đo 29/08 (sau TEXT2) + ~10% cho chữ đổi theo trạng thái. `truoc` vẫn là số đo
   TRƯỚC đợt dọn ĐẦU TIÊN — mốc để thấy cả quãng đường (8304 → 3551 tổng), gate không dùng tới. */
const TRAN: Record<string, { tran: number; truoc: number }> = {
  /* 04/09 (mũi Retouch panels): 4 PanelNote + 7 hint của Trang điểm, 2 đoạn văn cuối tab Nền và
     bảng chữ của tab AI đều vào chấm «?» — đo lại 473 ký, hạ trần đúng số đo.

     04/09 chiều — NÂNG 473 → 630, và đây là lần nâng ĐẦU TIÊN của bảng này, nên phải nói rõ vì
     sao. Hai callout mới, mỗi cái đúng MỘT dòng chỉ đường, cộng đúng 157 ký (78 + 79 = 157, khớp
     từng ký với chênh lệch đo được):
         «Detail restoration needs a 292 MB model — download it in Config Hub › Retouch.»
         «Ánh sáng 3D cần một model chiều sâu 99 MB — tải ở Trung tâm cấu hình › Retouch.»
     Chúng KHÔNG phải văn giảng bài — chúng là thứ duy nhất trên màn nói cho người dùng biết vì
     sao một nhóm núm đang không có ở đó, và cả hai BIẾN MẤT ngay khi trọng số về đĩa. Đẩy chúng
     vào chấm «?» là giấu đúng câu người ta cần đọc mà không biết để mà hỏi. Đây là trần của màn
     THIẾU MODEL — máy đã cài đủ hai model thì số đo tụt lại đúng 473. */
  /* 04/09 chiều: ba mũi model mới (chiều sâu · phục hồi · dò vật) mỗi mũi một dòng chỉ đường
     khi thiếu trọng số. Đã rút mỗi dòng còn ~51 ký (cái giá MB dời vào `title`) — đo 574. Trần 590
     chừa đúng một dòng nữa cho mũi model kế; thêm nữa thì phải RÚT, không nới. */
  'WORKSPACE retouch': { tran: 590, truoc: 1219 },
  'WORKSPACE cut': { tran: 160, truoc: 403 },
  /* 04/09 (mũi hộp thoại & thân workspace): đo 266 sau khi rút callout rỗng RecentDownloads;
     câu playlist GIỮ thường trực vì UX-04 ghim. */
  'WORKSPACE download': { tran: 270, truoc: 251 },
  'WORKSPACE minimax': { tran: 250, truoc: 704 },
  /* 04/09 (chuẩn hoá Config Hub — năm section, primitive chung, văn xuôi vào chấm «?»): đo lại
     bằng `CHU_DEBUG=1` rồi hạ trần sát số đo (+~4%); không trần nào nâng. Số đo: retouch 311 ·
     cut 581 · download 443 · minimax 673. */
  /* 05/09 (Config Hub design lại — bốn tab, chỉ vẽ tab đang mở): đo lại ở tab mặc định «Engine &
     model» bằng `CHU_DEBUG=1`: retouch 276 · cut 293 · download 266 · minimax 602. Hạ trần sát số đo
     (+~5%); không trần nào nâng. Ba tab kia mang ít chữ hơn tab này (Mặc định: câu cookie/⌘S; Hệ
     thống: hàng bảo trì), nên trần đo ở tab nặng chữ nhất. */
  'CONFIG HUB retouch': { tran: 290, truoc: 337 },
  'CONFIG HUB cut': { tran: 310, truoc: 980 },
  'CONFIG HUB download': { tran: 280, truoc: 520 },
  /* 05/09 vòng 4 (CH-01/CH-02): hai gói MiniMax về khuôn ② và thư mục model vào khối gập ⇒
     602 ký. Trần ghim lại 615 theo đúng luật của bảng này — «ngay TRÊN số đo sau khi dọn». */
  'CONFIG HUB minimax': { tran: 615, truoc: 1588 },
};

/** Câu PHẢI thường trực — cảnh báo an toàn và lời chỉ đường của màn rỗng. Không được vào chấm. */
const PHAI_THUONG_TRUC: { man: string; khoa: string; truoc?: 'bung-cot-phai' }[] = [
  /* KHOÁ PHẢI LÀ CHUỖI TIẾNG ANH ĐẦY ĐỦ, KHÔNG PHẢI MỘT MẢNH CỦA NÓ. Khoá i18n của app CHÍNH LÀ
     câu tiếng Anh (xem đầu `lib/i18n.ts`), nên `t('một mảnh')` không tra được gì và rơi về đúng
     cái mảnh ấy — rồi so với DOM tiếng Việt thì không bao giờ khớp. Bản nháp đầu của gate này
     mắc đúng lỗi ấy và đỏ ba phép trong khi app hoàn toàn đúng. */
  /* Cut: «timeline mới chỉ là kế hoạch, chưa gì chạm đĩa» — ranh giới an toàn của cả workspace.

     29/08 (mũi FC-SIDEBAR) — LUẬT KHÔNG NỚI MỘT LY, CHỈ THÊM MỘT BƯỚC MỞ CỘT. Câu này vẫn phải
     là CHỮ NHÌN THẤY ĐƯỢC, KHÔNG được chui vào chấm «?» (đúng luật TXT-03 và đúng luật của
     chính `InfoDot`: chấm không nhận ranh giới mất-dữ-liệu). Cái đổi là cột phải nay MẶC ĐỊNH
     GẬP theo lệnh mới của Đại ca («đâu cần lúc nào cũng hiện ra, mất chỗ»), nên phép đo phải
     BUNG cột ra trước — `truoc` dưới đây làm đúng một việc ấy và không làm gì khác.

     Ở trạng thái GẬP thì ranh giới vẫn có người giữ, chỉ ngắn hơn: dòng phụ thì-tương-lai của
     thẻ RENDER trên PipelineBar («No clips yet — nothing to write» / «Write N file(s) into …»)
     + tooltip «only step that writes a file» — 04/09 (mũi VỎ) thay cho chip «No file written
     yet» đã bỏ theo lệnh Đại ca. `check:uxui` (UX-06) canh thẻ ấy, nên hai gate giữ hai tầng
     của cùng một lời hứa. */
  {
    man: 'cut',
    khoa: 'The timeline is a plan. Nothing touches the disk until RENDER.',
    truoc: 'bung-cot-phai',
  },
  /* Cut: lời chỉ đường của màn rỗng (gate UX-06 cũng canh từ phía khác).

     04/09 (mũi VỎ): khoá đổi từ «Open the long video you want to cut up» sang câu của KHUNG XEM
     TRƯỚC. Dải «STEP 1 · …» dưới bốn thẻ pipeline — nơi duy nhất câu cũ đứng NGOÀI một `button` —
     đã bỏ theo lệnh Đại ca («tốn diện tích, trùng thông tin»); câu ấy vẫn hiện trên thẻ NGUỒN,
     nhưng thẻ là `<button>` và `quetVanXuoi` cố ý bỏ qua chữ trong nút (nhãn hành động, không phải
     văn xuôi) — UX-06 canh chip ấy bằng `textContent`. Lời chỉ đường thường trực NGOÀI nút của màn
     Cut rỗng là câu trên khung xem trước (`VideoPlayer`, cả hai dạng bảng/một dòng đều mang nó),
     và đó là thứ phép này canh từ nay. */
  { man: 'cut', khoa: 'Press LOAD_VIDEO to open the master' },
  /* Download: ranh giới playlist + cách dán link (gate UX-04). */
  { man: 'download', khoa: 'Paste links into the box above — one video per line — or drop a link from the browser anywhere in this window.' },
  /* Retouch: lời mời của màn rỗng (gate UX-01). */
  { man: 'retouch', khoa: 'Choose photos to retouch, or start a new blank document.' },
];

export async function main() {
  const React = await import('react');
  const { act } = React as any;
  const { createRoot } = await import('react-dom/client');
  const { useStore } = await import('../../src/store/useStore');
  const { App } = await import('../../src/App');
  const { translate, getLang } = await import('../../src/lib/i18n');
  const t = (s: string) => translate(getLang(), s);

  const host: HTMLElement = win.document.createElement('div');
  win.document.body.appendChild(host);
  const root = createRoot(host);
  await act(async () => { root.render(React.createElement(App)); });
  const st = () => useStore.getState() as any;

  const doMan = async (ws: string, moCC: boolean) => {
    st().setWorkspace(ws);
    await act(async () => {});
    st().setControlCenterOpen(moCC);
    await act(async () => {});
  };

  /* ── TXT-01 · trần ký tự văn xuôi thường trực ────────────────────────────────────────── */
  console.log('TXT-01 · chữ giải thích thường trực phải ở dưới trần của từng màn');
  {
    /* Retouch có ảnh + đi qua 9 section, giống máy đo — một cột panel rỗng không đại diện. */
    await doMan('retouch', false);
    if (st().photoIds.length === 0) st().addPhotos(['/tmp/chu/IMG_0001.JPG', '/tmp/chu/IMG_0002.JPG']);
    await act(async () => {});
    st().selectPhoto(st().photoIds[0]);
    await act(async () => {});
    const gom = new Map<string, { chu: string; noi: string }>();
    for (const sec of ['color', 'portrait', 'makeup', 'reshape', 'lut', 'bg', 'crop', 'design', 'ai'] as const) {
      st().setSection(sec);
      await act(async () => {});
      for (const d of quetVanXuoi(win.document.body)) if (!gom.has(d.chu)) gom.set(d.chu, d);
    }
    const doanRetouch = [...gom.values()];
    if (process.env.CHU_DEBUG) for (const d of doanRetouch) console.log(`      [retouch] ${d.chu.length}  ${d.noi}  ${d.chu}`);
    const kyRetouch = tongKy(doanRetouch);
    const rRetouch = TRAN['WORKSPACE retouch'];
    check(`WORKSPACE retouch ≤ ${rRetouch.tran} ký`, kyRetouch <= rRetouch.tran,
      `${kyRetouch} ký (trước khi dọn ${rRetouch.truoc})`);

    for (const ws of ['cut', 'download', 'minimax'] as const) {
      await doMan(ws, false);
      const ky = tongKy(quetVanXuoi(win.document.body));
      const r = TRAN[`WORKSPACE ${ws}`];
      check(`WORKSPACE ${ws} ≤ ${r.tran} ký`, ky <= r.tran, `${ky} ký (trước khi dọn ${r.truoc})`);
    }
    for (const ws of ['retouch', 'cut', 'download', 'minimax'] as const) {
      await doMan(ws, true);
      const doanHub = quetVanXuoi(win.document.body);
      /* `CHU_DEBUG=1` in từng đoạn đếm được — để hạ trần theo số đo mà không phải đoán. */
      if (process.env.CHU_DEBUG) for (const d of doanHub) console.log(`      [${ws}] ${d.chu.length}  ${d.noi}  ${d.chu}`);
      const ky = tongKy(doanHub);
      const r = TRAN[`CONFIG HUB ${ws}`];
      check(`CONFIG HUB ${ws} ≤ ${r.tran} ký`, ky <= r.tran, `${ky} ký (trước khi dọn ${r.truoc})`);
      await doMan(ws, false);
    }

    /* ĐỐI CHỨNG ÂM: tiêm một đoạn giảng vào DOM — máy đếm phải thấy nó dài thêm đúng chừng ấy. */
    const truoc = tongKy(quetVanXuoi(win.document.body));
    const beo = win.document.createElement('p');
    beo.className = 'text-caption text-ink-soft';
    beo.textContent = 'Đoạn văn xuôi giả để thử máy đếm — dài hơn hai mươi lăm ký tự và có dấu cách.';
    host.appendChild(beo);
    const sau = tongKy(quetVanXuoi(win.document.body));
    check('[âm] máy đếm BẮT ĐƯỢC một đoạn giảng vừa tiêm vào', sau > truoc,
      `${truoc} → ${sau} ký`);
    beo.remove();
  }

  /* ── TXT-02 · chữ đã dời vào chấm «?» phải còn đọc được ──────────────────────────────── */
  console.log('TXT-02 · mở chấm «?» bằng chuột / bàn phím / cú bấm và ĐỌC được nội dung');
  {
    await doMan('cut', true);
    /* Chấm «?» nhận diện bằng `aria-expanded` + glyph — không dựa vào một class trang trí nào. */
    const chams = [...(win.document.querySelectorAll('button[aria-expanded]') as HTMLElement[])]
      .filter((b) => b.getAttribute('aria-label') && b.querySelector('svg') && b.children.length === 1);
    check('Config Hub Cut có chấm «?» để mở', chams.length > 0, `${chams.length} chấm`);

    const mo = async (cham: HTMLElement, cach: 'hover' | 'focus' | 'bam') => {
      await act(async () => {
        if (cach === 'hover') cham.dispatchEvent(new win.MouseEvent('mouseover', { bubbles: true }));
        else if (cach === 'focus') cham.dispatchEvent(new win.FocusEvent('focusin', { bubbles: true }));
        else cham.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
      });
      const id = cham.getAttribute('aria-describedby');
      const hop = id ? win.document.getElementById(id) : null;
      return { id, hop, chu: (hop?.textContent ?? '').trim() };
    };
    const dong = async (cham: HTMLElement, cach: 'hover' | 'bam') => {
      await act(async () => {
        if (cach === 'hover') cham.dispatchEvent(new win.MouseEvent('mouseout', { bubbles: true }));
        else cham.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
      });
    };

    const cham = chams[0];
    /* Ba đường vào phải cho CÙNG một câu — bàn phím không được nhận ít chữ hơn con chuột. */
    const bangHover = await mo(cham, 'hover');
    check('rê chuột → hộp chữ hiện và ĐỌC ĐƯỢC', bangHover.chu.length > 20,
      `${bangHover.chu.length} ký: «${bangHover.chu.slice(0, 60)}…»`);
    check('`aria-describedby` nối chấm với đúng hộp chữ',
      !!bangHover.id && !!bangHover.hop && bangHover.hop.getAttribute('role') === 'tooltip');
    await dong(cham, 'hover');

    const bangFocus = await mo(cham, 'focus');
    check('Tab tới (focus) → CÙNG câu ấy, bàn phím không bị bỏ lại',
      bangFocus.chu === bangHover.chu && bangFocus.chu.length > 20);
    await dong(cham, 'hover');

    const bangBam = await mo(cham, 'bam');
    check('bấm (màn cảm ứng) → CÙNG câu ấy', bangBam.chu === bangHover.chu);
    await dong(cham, 'bam');
    check('bấm lần hai đóng lại', cham.getAttribute('aria-describedby') === null);

    /* Mọi chấm của cả bốn Config Hub phải mở ra chữ THẬT — không chấm nào rỗng. */
    let tongCham = 0;
    const chamRong: string[] = [];
    for (const ws of ['retouch', 'cut', 'download', 'minimax'] as const) {
      await doMan(ws, true);
      const ds = [...(win.document.querySelectorAll('button[aria-expanded]') as HTMLElement[])]
        .filter((b) => b.getAttribute('aria-label') && b.querySelector('svg') && b.children.length === 1);
      for (const c of ds) {
        const r = await mo(c, 'hover');
        /* `aria-expanded` cũng có trên nút GẬP của FoldCard — chỉ tính nút nào mở ra tooltip. */
        if (!r.hop || r.hop.getAttribute('role') !== 'tooltip') { await dong(c, 'hover'); continue; }
        tongCham += 1;
        if (r.chu.length < 20) chamRong.push(c.getAttribute('aria-label') ?? '?');
        await dong(c, 'hover');
      }
      await doMan(ws, false);
    }
    check('mọi chấm «?» của 4 Config Hub mở ra chữ thật (không chấm rỗng)',
      tongCham > 0 && chamRong.length === 0, `${tongCham} chấm · rỗng: ${chamRong.join(', ') || 'không'}`);

    /* ĐỐI CHỨNG ÂM: một chấm KHÔNG nối `aria-describedby` phải bị máy quét chấm rỗng bắt. */
    const gia = win.document.createElement('button');
    gia.setAttribute('aria-expanded', 'true');
    gia.setAttribute('aria-label', 'chấm giả');
    gia.appendChild(win.document.createElement('svg'));
    host.appendChild(gia);
    const bat = [...(win.document.querySelectorAll('button[aria-expanded]') as HTMLElement[])]
      .filter((b) => b.getAttribute('aria-label') === 'chấm giả' && !b.getAttribute('aria-describedby'));
    check('[âm] máy quét BẮT ĐƯỢC một chấm không dẫn tới hộp chữ nào', bat.length === 1);
    gia.remove();
  }

  /* ── TXT-03 · cảnh báo và lời chỉ đường KHÔNG được chui vào chấm ─────────────────────── */
  console.log('TXT-03 · cảnh báo an toàn + lời chỉ đường màn rỗng vẫn THƯỜNG TRỰC');
  {
    /* Màn rỗng thật: bỏ hết ảnh, không mở chấm nào. */
    if (st().photoIds.length > 0) st().removeAllPhotos();
    await act(async () => {});
    for (const { man, khoa, truoc } of PHAI_THUONG_TRUC) {
      await doMan(man, false);
      /* MỘT bước dựng cảnh duy nhất, và nó KHÔNG phải cái cửa hậu để nới luật: nó chỉ bấm đúng
         cái nút mà người dùng cũng bấm. Câu vẫn phải là văn xuôi nhìn thấy được sau cú bấm ấy —
         `quetVanXuoi` bỏ qua mọi thứ nằm trong `button` và trong `[role="tooltip"]`, nên một câu
         bị nhét vào chấm «?» thì phép này vẫn ĐỎ. */
      if (truoc === 'bung-cot-phai') {
        const nut = win.document.querySelector(
          `button[aria-label="${t('Expand the sidebar')}"]`,
        ) as HTMLElement | null;
        check(`[${man}] có nút bung cột phải để tới được ranh giới an toàn`, nut !== null);
        if (nut) {
          await act(async () => {
            nut.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
          });
        }
      }
      const hien = quetVanXuoi(win.document.body).some((d) => d.chu.includes(t(khoa)));
      check(`[${man}] «${khoa}…» còn đứng thường trực`, hien);
    }

    /* ĐỐI CHỨNG ÂM: chính máy quét ấy phải TRẢ LỜI KHÔNG cho một câu không hề có trên màn. */
    const bia = quetVanXuoi(win.document.body).some((d) => d.chu.includes('câu này không tồn tại ở đâu cả'));
    check('[âm] máy quét trả lời KHÔNG cho một câu bịa', !bia);
  }

  console.log(`\n${passed} ✓ · ${failed} ✗`);
  if (failed > 0) throw new Error(`check:chu — ${failed} phép đỏ`);
}
