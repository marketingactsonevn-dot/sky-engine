/**
 * GATE UX/UI — `npm run check:uxui` (mũi U, 27/08).
 *
 * VÌ SAO CÓ GATE NÀY. Đêm 27/08 mũi U quét jsdom toàn app và tìm được đúng MỘT lớp lỗi đo được:
 * 41 chip «bấm để gõ số» (Group/ColorPanel/LutPanel/DesignColorList) là nút CHỈ-CHỮ không mang
 * một class chiều cao/padding nào — vùng bấm ~16px, dưới chuẩn 24px, trên màn 4K là một mục tiêu
 * 12 điểm ảnh vật lý. Đã sửa bằng `py-1 -my-1` (nới vùng bấm, không xê dịch bố cục). Gate này
 * giữ cho lớp lỗi đó — và ba lời hứa UX rẻ nhất mà dễ vỡ nhất — không quay lại:
 *
 *   UX-01  MÀN RỖNG PHẢI CHỈ ĐƯỜNG. Mở workspace Retouch với 0 ảnh: phải có lời mời («Drop
 *          photos here» + câu mô tả), nút hành động («Choose Photos»), và dải phim phải nói
 *          «No photos yet» chứ không phải một dải trắng. Đo trên <App> THẬT đã mount — không
 *          phải trên chuỗi trong mã nguồn, vì «chữ có trong mã» ≠ «người dùng thấy được»
 *          (bài OverlayInspector 06/09: tính năng có trong mã mà người dùng không tới được).
 *   UX-02  KHÔNG NÚT CHỈ-CHỮ NÀO TRẦN vùng bấm — quét MỌI `button`/`[role=button]` của cả 9
 *          section: nút không con phần tử (chỉ chữ) phải mang class cỡ (h-…, size-…, p-…).
 *          Nút CÓ con phần tử tự cao theo ruột (Switch, Callout…) — ngoài lưới này, có chủ đích:
 *          jsdom không có layout engine nên «cao theo ruột» không đo được bằng số ở đây.
 *   UX-03  PHÂN CẤP HÀNH ĐỘNG: mỗi màn có ≥1 nút primary (bg-brand) và primary phải là THIỂU SỐ
 *          (≤25%) — «mọi nút đều nổi» nghĩa là không nút nào nổi.
 *   UX-04  MÀN RỖNG CỦA DOWNLOAD: hàng đợi 0 link phải hiện lời chào có chữ người (No links
 *          yet + cách dán link + ranh giới playlist), không phải khung trắng.
 *   UX-05  KỶ LUẬT BỀ NGANG: không phần tử nào trong DOM mang width cứng `w-[Npx]` > 640 —
 *          một hộp 700px cứng là thứ bẻ gãy cửa sổ 1100px sau khi trừ rail + panel.
 *   UX-06  MÀN RỖNG CỦA CUT (mũi D2, 27/08): mở workspace Fast Cut với 0 nguồn 0 clip — stage
 *          phải chỉ đường «Press LOAD_VIDEO to open the master» (VideoPlayer có hai dạng của
 *          cùng lời nhắn — bảng NO_SIGNAL hay một dòng — chuỗi này có trong cả hai; không khung
 *          trắng), PipelineBar bước 1 phải chỉ «Open the long video you want to cut up» (chữ nhìn
 *          thấy trên chip + câu đầy đủ trong `title` của thẻ đang sáng — dải focus dưới bốn thẻ
 *          BỎ 04/09 theo lệnh Đại ca), và cột phải trả lời được «đã ghi gì chưa» — từ 29/08 (mũi
 *          FC-SIDEBAR) câu ấy đo ở HAI tầng: tầng THƯỜNG TRỰC trên PipelineBar (04/09: chip «No
 *          file written yet» bỏ vì trùng, thay bằng dòng phụ thì-tương-lai của thẻ RENDER «No
 *          clips yet — nothing to write» + tooltip «only step that writes a file»), và câu dài
 *          «The timeline is a plan…» là CHỮ NHÌN THẤY ĐƯỢC ngay khi bung cột — không
 *          được nhét vào chấm «?», đúng luật của chính InfoDot. Đo trên CHÍNH <App>
 *          đã mount (setWorkspace('cut') qua store thật — cùng đường với toggle header), và DOM
 *          Cut rỗng cũng phải qua hai máy quét UX-02/UX-05. Toàn bộ chuỗi là khoá ĐÃ CÓ trong
 *          i18n.ts — gate này không thêm chữ nào vào app.
 *   UX-08  FOOTER RETOUCH GỌN (mũi F, 27/08): lệnh Đại ca «less chrome, fewer simultaneous
 *          icons, same or better capability». Before: 23 always-visible icons. Gate ghim TRẦN 13 icon (giảm ≥40%)
 *          và đo «capability không mất»: 6 lựa chọn lọc + 3 sắp xếp + đảo chiều sống trong
 *          popover «Lọc & sắp xếp» (bấm ĐỔI THẬT store), 5 sao sống trong popover nút Sao
 *          (bấm-lại-về-0 giữ nguyên), cờ Giữ/Loại vẫn thường trực, và các phím tắt P/X/U/G
 *          vẫn ăn. Đếm VIỆC (số icon, số lựa chọn, giá trị store) — không một phép đo giờ nào.
 *   UX-07  PHA LOADING CỦA RETOUCH (mũi F3, 27/08): ba trạng thái «engine chưa lên» phải có
 *          LỜI, không khoảng trắng câm — health đang hỏi (chip mang «Asking the engine…»),
 *          engine không gọi được (lời chẩn «engine offline» + nút Restart/Check again ngay trên
 *          header), và phiên lạnh treo (stage warming hiện «Analysing the face…» thay chỗ ảnh).
 *          Đo bằng cổng `/preview` treo vô hạn — trạng thái đứng yên, không chộp khung theo giờ.
 *   UX-09  HỘP XUẤT NÓI THẬT VỀ TÊN FILE + HUỶ TỨC THÌ (mũi UX 27/08, nối REL đợt 1): mount
 *          ExportDialog THẬT, chạy job giả trọn vòng (POST /jobs → SSE start/progress/done).
 *          Engine đổi tên «X (2).jpg» (`nameDeDup`) thì màn «Đã xuất» phải KÊ TÊN CUỐI THẬT
 *          chứ không chỉ đếm; lô không đổi tên thì câu ấy phải VẮNG (đối chứng âm); job treo
 *          thì màn tiến độ khai tên file đang chạy, và cú bấm Huỷ đổi lời NGAY TRONG NHỊP BẤM
 *          («ĐANG DỪNG…») — không đợi engine trả lời DELETE. Hai máy quét UX-02/UX-05 áp luôn
 *          cả hai màn của hộp (cài đặt 880px + tiến độ/đã xong), thứ lượt quét 9 section không
 *          với tới.
 *   UX-15  MÀN RỖNG CỦA TAB THIẾT KẾ (R-16 · 08/09): mở tab Thiết kế với 0 ảnh — trước bản này
 *          panel in đúng MỘT câu chữ mờ và KHÔNG nút nào, ngõ cụt duy nhất còn lại của app
 *          (`DesignPanel` không nhận một prop nào từ `App`). Gate đòi khối rỗng mang móc
 *          `data-thietke-trong="co-day"`, giữ nguyên câu chỉ đường, có ĐÚNG MỘT nút primary
 *          «Chọn ảnh» ĐẾM TRONG KHỐI (đếm cả màn là tự lừa: khung xem lúc 0 ảnh cũng đang bày
 *          một nút cùng nhãn — UX-01), và hai cú bấm phải ĂN THẬT: «Khung trống» mở được hộp
 *          «Tài liệu mới», «Chọn ảnh» mở đúng hộp chọn FILE chứ không phải hộp chọn THƯ MỤC
 *          (bẫy tên prop: `onOpenPhotos` của app là `pick('folder')`). Đối chứng âm: mount
 *          `<DesignPanel/>` TRẦN ⇒ móc ghi «chua-day» và không nút «Chọn ảnh» nào.
 *
 *   UX-16  Ô PHẠM VI CỦA HỘP XUẤT LÀ MỘT DÁNG CỦA HỆ, KHÔNG PHẢI MỘT Ô DỰNG TẠI CHỖ:
 *          mount ExportDialog có `scope`/`scopeCounts`/`scopeThumbs` — ba thứ mà
 *          UX-09 KHÔNG truyền, nên suốt từ 06/09 tới 08/09 cả ba ô phạm vi chưa từng được render
 *          trong bất kỳ cổng nào (khối ấy đứng sau `scope !== undefined && onScopeChange &&
 *          scopeCounts`). Đo trên DOM thật, jsdom, không cần layout: ba `role="radio"` trong một
 *          `radiogroup` có tên · mỗi ô có SÂN ẢNH `.bg-sunken.h-10` (phép chết nếu ai đó trả về
 *          `size="md"`) · ô có thumb bày đúng `<img object-cover>` còn ô chưa có thumb KHÔNG vẽ
 *          ô giả · ô 0 ảnh MỜ VÀ KHOÁ · badge số nằm TRONG sân ảnh · ô đang chọn mang HAI tín
 *          hiệu (viền+nền tint VÀ đĩa ✓ brand), ô nghỉ không mang cái nào (§MAUour).
 *
 * MỖI MỤC CÓ ĐỐI CHỨNG ÂM (luật lưới kiểm của kho): UX-02 và UX-05 tự tiêm một phần tử phạm luật vào DOM
 * rồi đòi máy quét BẮT ĐƯỢC nó — máy quét không biết sủa là gate câm, nguy hơn gate đỏ.
 *
 * Chạy qua run-vite (App import asset/css): node scripts/retouch/run-vite.mjs scripts/retouch/check-uxui.ts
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
g.URL.createObjectURL = () => 'blob:uxui';
g.URL.revokeObjectURL = () => {};
/* Engine giả «đứng yên»: gate này đo GIAO DIỆN, không đo dây engine — trả lời rỗng hợp lệ cho
   mọi lời hỏi để cây React sống mà không cần cổng điều khiển như check:muot.
   `treoPreview` (UX-07): bật lên là `/preview` TREO VÔ HẠN — mô phỏng «engine chưa lên» để đo
   màn hình pha LOADING đứng yên được, thay vì chộp một khung thoáng qua giữa hai lần fetch. */
let treoPreview = false;
/** Móc chặn của UX-09: trả một Response giả cho các đường `/jobs*` — null là nhường về mặc định.
    Nhận cả `init` vì cùng một URL `/jobs/{id}` mang HAI nghĩa (GET = hỏi trạng thái, DELETE =
    huỷ) và gate phải phân biệt được để đo nút Huỷ. */
let bocJobs: ((url: string, init?: RequestInit) => object | null) | null = null;
g.fetch = async (url: string, init?: RequestInit) => {
  if (bocJobs) {
    const rieng = bocJobs(String(url), init);
    if (rieng) return rieng;
  }
  if (treoPreview && String(url).includes('/preview')) return new Promise(() => {});
  return traLoiRong(url);
};
const traLoiRong = async (url: string) => ({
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

/* ── MÁY QUÉT — hai hàm thuần, gate và đối chứng âm dùng CHUNG một thân ─────────────────────── */

/** Class «có cỡ»: token control của LUAT-GIAO-DIEN, h-… hay size-… số, hoặc padding dọc (py/p).
    `py-1 -my-1` của chip gõ số đi qua cửa `py-\d` — đúng chủ đích: padding LÀ vùng bấm. */
const CO_CO =
  /(?:^|\s)(?:h-control-\w+|w-control-\w+|size-\d|h-\d|min-h-\d|h-full|py-\d|p-\d|py-px|p-px)/;

/** Nút CHỈ-CHỮ (không con phần tử) mà class không khai một cỡ nào ⇒ vùng bấm = chiều cao chữ. */
function quetNutTran(root: Element): string[] {
  const loi: string[] = [];
  for (const b of root.querySelectorAll<HTMLElement>('button, [role="button"]')) {
    const cls = typeof b.className === 'string' ? b.className : '';
    if (b.children.length === 0 && !CO_CO.test(cls)) {
      loi.push((b.getAttribute('aria-label') ?? b.textContent ?? '?').trim().slice(0, 48));
    }
  }
  return loi;
}

/** Width cứng quá trần trong DOM đang sống — `w-[700px]` là hộp không nhường ai ở cửa sổ hẹp. */
function quetWidthCung(root: Element, tranPx: number): string[] {
  const loi: string[] = [];
  for (const el of root.querySelectorAll<HTMLElement>('*')) {
    const cls = typeof el.className === 'string' ? el.className : '';
    for (const m of cls.matchAll(/(?:^|\s)(?:min-)?w-\[(\d+)px\]/g)) {
      if (Number(m[1]) > tranPx) loi.push(`${m[0].trim()} <${el.tagName.toLowerCase()}>`);
    }
  }
  return loi;
}

/**
 * ════════════════════════════════════════════════════════════════════════════════════════════════
 * CHỜ THEO TRẠNG THÁI, KHÔNG CHỜ THEO ĐỒNG HỒ (12/09 — truy «check:uxui đỏ ngẫu nhiên»)
 * ════════════════════════════════════════════════════════════════════════════════════════════════
 *
 * VÌ SAO HÀM NÀY RA ĐỜI. Cổng này từng ĐỎ MỘT LƯỢT TRONG MƯỜI BỐN («120 ✓ · 8 ✗»), rồi mười ba
 * lượt sau — kể cả một lượt chạy LẠNH với kho vite riêng — đều «128 ✓ · 0 ✗». Lượt đỏ ấy không
 * được ghi log nên tên tám phép hỏng đã mất. Đọc lại mã tìm nguồn PHI TẤT ĐỊNH thì chỉ có đúng
 * một khuôn: HAI cú `setTimeout` cố định (30 ms ở UX-06, 50 ms ở UX-09) đứng thay cho câu hỏi
 * «trạng thái đã tới chưa». Chú thích tại chỗ tự khai «50 ms là đệm rộng, không phải phép đo giờ
 * nào» — nhưng một cái đệm mà phép thử phía sau phụ thuộc vào chính là một phép đo giờ, chỉ giấu
 * tên. Dưới một lượt GC, một lượt nạp module chậm, hay một lõi đang bận, `start()` của
 * `ExportDialog` (POST /jobs → mở luồng SSE → đọc khung → commit React) không kịp về trong 50 ms.
 *
 * SỐ KHỚP, và đó là bằng chứng mạnh nhất có được mà không tái hiện được lượt đỏ: đếm đúng những
 * phép treo vào cú ngủ ấy — UX-09 (a) 3 + (b) 1 + (c) 4 = **8**, bằng đúng con số «8 ✗» đã báo.
 * Không một phép nào khác trong 128 phép của cổng này phụ thuộc thời gian.
 *
 * THIS IS NOT A RETRY THAT HIDES FAILURES (§P-9 of `docs/BAY-CHUNG.md` forbids exactly that). Phép thử không đổi một chữ, ngưỡng
 * không nới: nếu trạng thái KHÔNG BAO GIỜ tới thì hàm này trả `-1` và cổng ĐỎ với một câu nói
 * thẳng «HẾT TRẦN», thay vì tám phép hỏng không ai biết vì sao. Cái bỏ đi là canh bạc với đồng
 * hồ; cái thêm vào là một con số ĐO ĐƯỢC (bao nhiêu ms mới tới) in ra mỗi lượt.
 *
 * Trả về: số ms đã chờ, hoặc `-1` nếu hết trần.
 */
async function choDen(act: any, dieuKien: () => boolean, tranMs = 5_000): Promise<number> {
  const t0 = Date.now();
  for (;;) {
    if (dieuKien()) return Date.now() - t0;
    if (Date.now() - t0 >= tranMs) return -1;
    // Một macrotask ngắn: nhường cho microtask của fetch/SSE và cho lượt commit của React.
    await act(async () => { await new Promise((r) => setTimeout(r, 5)); });
  }
}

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

  console.log('UX-00 · đối chứng cho phép CHỜ THEO TRẠNG THÁI (nó phải biết nói «không tới»)');
  {
    const khongBaoGio = await choDen(act, () => false, 200);
    check('điều kiện KHÔNG BAO GIỜ đúng ⇒ trả -1 (hết trần), không âm thầm đi tiếp', khongBaoGio === -1, `${khongBaoGio}`);
    const ngay = await choDen(act, () => true, 200);
    check('điều kiện ĐÃ đúng ⇒ về ngay, không ngủ oan', ngay >= 0 && ngay < 100, `${ngay} ms`);
  }
  const st = () => useStore.getState() as any;

  /* ── UX-01 · màn rỗng Retouch phải chỉ đường ─────────────────────────────────────────────── */
  console.log('UX-01 · màn rỗng Retouch: lời mời + nút hành động + dải phim có chữ');
  {
    if (st().photoIds.length > 0) st().removeAllPhotos();
    await act(async () => {});
    const text = host.textContent ?? '';
    check('có tiêu đề mời («Drop photos here»)', text.includes(t('Drop photos here')));
    check('có dòng mô tả dưới tiêu đề (không đứng trơ trọi)',
      text.includes(t('Choose photos to retouch, or start a new blank document.')));
    const nutChon = [...host.querySelectorAll<HTMLElement>('button')]
      .filter((b) => (b.textContent ?? '').includes(t('Choose Photos')));
    check('nút «Choose Photos» có mặt và là primary (bg-brand)',
      nutChon.length > 0 && nutChon.some((b) => /(?:^|\s)bg-brand(?:\s|$)/.test(b.className)),
      `${nutChon.length} nút`);
    check('dải phim rỗng cũng nói thành chữ («No photos yet…»)',
      text.includes(t('No photos yet — choose a folder to start.')));
  }

  /* ── UX-02 + UX-03 + UX-05 · quét cả 9 section với ảnh đang mở ───────────────────────────── */
  console.log('UX-02/03/05 · quét nút trần, phân cấp primary, width cứng — 9 section + màn rỗng');
  {
    /* Màn rỗng quét trước (nút của màn mời cũng phải đúng chuẩn). */
    let nutTran = quetNutTran(host).map((s) => `[rỗng] ${s}`);
    let widthCung = quetWidthCung(host, 640).map((s) => `[rỗng] ${s}`);
    const phanCap: string[] = [];

    st().addPhotos(['/tmp/uxui/IMG_0001.JPG', '/tmp/uxui/IMG_0002.JPG']);
    await act(async () => {});
    st().selectPhoto(st().photoIds[0]);
    await act(async () => {});

    for (const sec of ['color', 'portrait', 'makeup', 'reshape', 'lut', 'bg', 'crop', 'design', 'ai'] as const) {
      st().setSection(sec);
      await act(async () => {});
      nutTran = nutTran.concat(quetNutTran(host).map((s) => `[${sec}] ${s}`));
      widthCung = widthCung.concat(quetWidthCung(host, 640).map((s) => `[${sec}] ${s}`));
      const nut = [...host.querySelectorAll<HTMLElement>('button, [role="button"]')];
      const primary = nut.filter((b) => /(?:^|\s)bg-brand(?:\s|$)/.test(String(b.className)));
      if (primary.length === 0) phanCap.push(`[${sec}] 0 nút primary`);
      if (primary.length > nut.length * 0.25) {
        phanCap.push(`[${sec}] ${primary.length}/${nut.length} primary — mọi nút đều nổi là không nút nào nổi`);
      }
    }

    check('UX-02: không nút CHỈ-CHỮ nào thiếu class cỡ (vùng bấm ≥ chuẩn)', nutTran.length === 0,
      nutTran.length ? `${nutTran.length} nút trần: ${nutTran.slice(0, 4).join(' · ')}` : '0 nút trần trên 9 section');
    check('UX-03: mỗi màn có ≥1 nút primary và primary là thiểu số (≤25%)', phanCap.length === 0,
      phanCap.slice(0, 3).join(' · '));
    check('UX-05: không width cứng nào > 640px trong DOM', widthCung.length === 0,
      widthCung.slice(0, 4).join(' · '));

    /* ĐỐI CHỨNG ÂM — tiêm một nút phạm luật + một hộp 900px, máy quét PHẢI bắt được cả hai. */
    const moi = win.document.createElement('div');
    moi.innerHTML = '<button class="text-mono">7</button><div class="w-[900px]">x</div>';
    host.appendChild(moi);
    check('đối chứng âm: máy quét bắt nút chỉ-chữ trần vừa tiêm', quetNutTran(host).length === 1);
    check('đối chứng âm: máy quét bắt hộp w-[900px] vừa tiêm', quetWidthCung(host, 640).length === 1);
    moi.remove();
  }

  /* ── UX-06 · màn rỗng Fast Cut phải chỉ đường, không khung trắng ─────────────────────────── */
  console.log('UX-06 · màn rỗng Cut: stage chỉ đường, pipeline chỉ đường, cột nói «chưa ghi gì»');
  {
    /* Vào Cut qua CHÍNH store host — cùng đường với toggle trên header, không mount riêng lẻ
       CutWorkspace (mount riêng thì Header/PipelineBar chung không có mặt, màn đo không phải màn
       người dùng thấy). Store Cut chưa ai đụng trong gate này nên đây đúng là «mở app lần đầu,
       bấm sang Fast Cut»: 0 nguồn · 0 clip · 0 file đã ghi. */
    st().setWorkspace('cut');
    await act(async () => {});
    /* CHỜ TRẠNG THÁI, không chờ đồng hồ — xem `choDen`. Bản cũ ngủ cứng 30 ms. */
    const choCut = await choDen(act, () => (host.textContent ?? '').includes(t('Press LOAD_VIDEO to open the master')));
    check('UX-06 · màn Cut dựng xong trong trần (chờ theo trạng thái, không theo đồng hồ)',
      choCut >= 0, choCut >= 0 ? `${choCut} ms` : 'HẾT TRẦN 5 s');
    const text = host.textContent ?? '';
    /* KHÔNG đòi bảng «[!] NO_SIGNAL»: VideoPlayer có HAI dạng của cùng lời nhắn (bảng Callout khi
       stage đủ cao, MỘT DÒNG khi stage quá lùn — xem `stageMessageLine` của nó), jsdom không có
       layout nên stage đo ra 0 px và dạng một-dòng được chọn. Thứ gate ghim là LỜI CHỈ ĐƯỜNG —
       chuỗi «Press LOAD_VIDEO…» có mặt trong CẢ HAI dạng, nên phép dưới phủ cả hai. */
    check('stage không im lặng: chỉ việc đầu tiên («Press LOAD_VIDEO to open the master»)',
      text.includes(t('Press LOAD_VIDEO to open the master')));
    /* 04/09 (mũi VỎ): dải focus dưới bốn thẻ ĐÃ BỎ theo lệnh Đại ca («tốn diện tích, trùng thông
       tin»), nên câu ngắn chỉ còn MỘT chỗ hiện chữ — chip detail của thẻ NGUỒN — và câu dài sống ở
       `title` của chính thẻ ấy (tooltip + mô tả cho trình đọc màn hình). Phép đếm «≥2» cũ (chip +
       dải; mũi soát VS2 27/08) vì thế thành HAI phép: chữ nhìn thấy có câu ngắn, và thẻ đang là
       `aria-current="step"` mang nguyên văn câu dài trong `title` — xoá chip hay xoá tooltip đều
       đỏ. Câu dài đo bằng khoá ĐẦY ĐỦ, không đo tiền tố (luật đầu `check-chu-gon.ts`). */
    check('PipelineBar bước 1 chỉ đường mở nguồn (chip detail là CHỮ NHÌN THẤY)',
      text.includes(t('Open the long video you want to cut up')));
    {
      const theSang = host.querySelector('nav [aria-current="step"]');
      check('…và thẻ đang sáng mang câu đầy đủ trong `title` (tooltip thay cho dải đã bỏ 04/09)',
        theSang !== null && theSang.getAttribute('title') === t(
          'Open the long video you want to cut up — it lands on the timeline as one bar, and nothing is ever written back to it.',
        ));
    }
    /* ══ HAI PHÉP DƯỚI ĐÂY ĐÃ ĐỔI CHỖ ĐO — 29/08, mũi FC-SIDEBAR. ĐỌC KỸ TRƯỚC KHI SỬA. ═══════
       LỜI HỨA KHÔNG ĐỔI MỘT CHỮ: người dựng phải biết «đã cắt được gì chưa» mà không phải hỏi ai
       — chính câu Đại ca báo hồi ấy («nhập CSV là nó đã chia sẵn ra từng đoạn rồi, tôi không biết
       đã cắt được gì chưa»). Cái ĐỔI là NƠI lời hứa ấy được giữ.

       Cột phải nay MẶC ĐỊNH GẬP theo lệnh mới của Đại ca («đâu cần lúc nào cũng hiện ra, mất
       chỗ») — nên hỏi `text.includes(...)` trên màn Cut rỗng là hỏi một cột không có mặt, và một
       phép như thế không đo lời hứa, nó đo một chỗ ở cũ. Lời hứa nay đứng ở hai tầng:

         (a) THƯỜNG TRỰC, không phải mở gì: trên PipelineBar. 04/09 (mũi VỎ) chip «No file
             written yet» BỎ theo lệnh Đại ca («trùng thông tin chỗ khác đã có»); người giữ tầng
             này nay là THẺ RENDER — dòng phụ của nó nói bằng thì tương lai khi chưa ghi («No
             clips yet — nothing to write» / «Write N file(s) into …») và chỉ đổi sang «N file(s)
             in …» khi ĐÃ ghi; `title` của thẻ nói thẳng «this is the only step that writes a
             file». Màn rỗng đo đúng hai thứ ấy: dòng phụ là chữ nhìn thấy, tooltip nguyên văn.
         (b) ĐẦY ĐỦ, cách một cú bấm: câu dài nằm trong chấm «?» của hàng ĐÃ GHI trong bản tóm
             tắt dự án. Phép (b) vì thế BUNG CỘT rồi BẤM chấm ấy và đòi thấy nguyên câu — mạnh
             hơn `includes` cũ, vì nó chứng minh câu ấy tới TAY người dùng được, không chỉ có mặt
             đâu đó trong DOM. Ai xoá câu ấy đi là đỏ. ═══════════════════════════════════════ */
    check('lời hứa «chưa ghi gì» đứng THƯỜNG TRỰC trên thẻ RENDER của PipelineBar (không cần mở cột nào)',
      text.includes(t('No clips yet — nothing to write')));
    {
      const cauRender = t(
        'Nothing to write yet: the timeline has no clips on it. Import a shooting log, or press SPLIT on the timeline to cut them by hand — then come back here, because this is the only step that writes a file.',
      );
      const theRender = Array.from(host.querySelectorAll('nav button'))
        .find((b) => b.getAttribute('title') === cauRender);
      check('…và tooltip thẻ RENDER nói đây là bước DUY NHẤT ghi file (nguyên văn, không tiền tố)',
        theRender !== undefined);
    }
    {
      const nutBung = host.querySelector(`button[aria-label="${t('Expand the sidebar')}"]`);
      check('cột phải MẶC ĐỊNH GẬP, và có nút bung nhìn thấy được', nutBung !== null);
      if (nutBung) {
        await act(async () => {
          (nutBung as HTMLButtonElement).dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
        });
      }
      check('bung cột ⇒ ranh giới an toàn là CHỮ NHÌN THẤY ĐƯỢC, không nằm trong chấm «?»',
        (host.textContent ?? '').includes(
          t('The timeline is a plan. Nothing touches the disk until RENDER.'),
        ));
      /* Chấm «?» vẫn phải còn — nó giữ phần SỰ VIỆC (thư mục đích, số file, số clip đã cũ), thứ
         hỏi một lần rồi thôi. Ranh giới mất-dữ-liệu thì ở ngoài, phép ngay trên canh điều đó. */
      check('…và chấm «?» của hàng ĐÃ GHI vẫn còn, giữ phần sự việc',
        host.querySelector(`button[aria-label="${t('About what is on disk')}"]`) !== null);
    }
    const nutTranCut = quetNutTran(host);
    check('UX-02 áp cả màn Cut rỗng: không nút chỉ-chữ trần', nutTranCut.length === 0,
      nutTranCut.length ? nutTranCut.slice(0, 4).join(' · ') : '');
    const widthCungCut = quetWidthCung(host, 640);
    check('UX-05 áp cả màn Cut rỗng: không width cứng > 640px', widthCungCut.length === 0,
      widthCungCut.slice(0, 4).join(' · '));
  }

  /* ── UX-07 · LOADING của Retouch: engine chưa lên thì mỗi pha phải có LỜI ────────────────── */
  console.log('UX-07 · LOADING Retouch: health chưa về / engine chết / phiên lạnh treo — không khoảng trắng câm');
  {
    /* Mũi F3 27/08: đêm nay đã đo màn RỖNG (UX-01/04/06) và màn LỖI (stage unreadable/timeout
       có gate riêng), còn pha LOADING chưa ai đo. Ba trạng thái, đo trên CHÍNH <App> đã mount. */
    st().setWorkspace('retouch');
    await act(async () => {});

    /* (a) `/health` CHƯA trả lời (healthState 'checking' — đúng trạng thái khởi động app):
       chip phiên bản không được la ó (đây không phải lỗi) nhưng phải MANG LỜI trong tooltip —
       «Asking the engine…» là câu duy nhất nói cho người rê chuột biết app đang làm gì. */
    useStore.setState({ healthState: 'checking' });
    await act(async () => {});
    check('health chưa về: chip header mang lời «Asking the engine…» (tooltip), không câm',
      host.querySelector(`[title="${t('Asking the engine…')}"]`) !== null);

    /* (b) engine KHÔNG GỌI ĐƯỢC: header phải chẩn bệnh bằng chữ + đưa nút hành động ngay tại
       chỗ — người dùng không phải tự đoán «app treo hay engine chết». */
    useStore.setState({ healthState: 'unreachable' });
    await act(async () => {});
    const textDo = host.textContent ?? '';
    check('unreachable: header nói thẳng bệnh («engine offline»)', textDo.includes(t('engine offline')));
    check('unreachable: có nút hành động (Restart engine / Check again) ngay cạnh lời chẩn',
      [...host.querySelectorAll<HTMLElement>('button')].some((b) =>
        (b.textContent ?? '').includes(t('Restart engine')) || (b.textContent ?? '').includes(t('Check again'))));
    useStore.setState({ healthState: 'ok' });

    /* (c) MỞ ẢNH trong lúc `/preview` treo (phiên lạnh không bao giờ trả lời): §3.3 cho phép
       stage trống Ở PHA warming — nhưng phải kèm MỘT DÒNG CHỮ. Đo bằng cổng treo thật
       (`treoPreview`) thay vì chộp khung giữa hai lần fetch: trạng thái đứng yên, phép đo
       không phụ thuộc đồng hồ (§P-9 of `docs/BAY-CHUNG.md`). */
    treoPreview = true;
    st().addPhotos(['/tmp/uxui/IMG_TREO.JPG']);
    await act(async () => {});
    st().selectPhoto(st().photoIds[st().photoIds.length - 1]);
    await act(async () => {});
    check('phiên lạnh treo: đúng pha warming (pha DUY NHẤT stage được phép trống — §3.3)',
      st().previewState.phase === 'warming', st().previewState.phase);
    check('…và stage KHÔNG câm: một dòng «Analysing the face…» thay chỗ ảnh',
      (host.textContent ?? '').includes(t('Analysing the face…')));
    treoPreview = false;
  }

  /* ── UX-08 · FOOTER RETOUCH GỌN — ít icon hơn, không mất một chức năng nào ───────────────── */
  console.log('UX-08 · footer Retouch: ≤13 icon thường trực, lọc/sắp/sao sống trong popover, phím tắt còn ăn');
  {
    /* Trạng thái thừa hưởng từ UX-07: 3 ảnh trong kho, IMG_TREO đang mở, workspace retouch.
       Đưa footer về thế «nghỉ» chuẩn: không lọc, không sắp, không chọn lô. */
    st().setStripFilter('all');
    st().setStripSort('added', false);
    st().clearSelection();
    st().setGridMode(false);
    await act(async () => {});

    const strip = host.querySelector('[role="listbox"][aria-orientation="horizontal"]');
    const footer = strip?.parentElement as HTMLElement | null;
    check('tìm thấy footer (vỏ của dải thumbnail)', !!footer);
    if (!footer) throw new Error('UX-08: không tìm thấy footer — các phép sau không đo được');

    /* Icon «thường trực» = svg trong footer, TRỪ những svg thuộc dải thumbnail (mỗi ô ảnh mang
       icon riêng và số ô đổi theo số ảnh — đếm chúng là đo kho ảnh, không phải đo chrome). */
    const demIcon = () =>
      Array.from(footer.querySelectorAll('svg')).filter((s) => !s.closest('[role="listbox"]')).length;

    const soIcon = demIcon();
    check('≤13 icon thường trực (trước mũi F là 23 — giảm ≥40%, bản chụp scratchpad-wf)',
      soIcon <= 13, `đếm được ${soIcon}`);
    /* Đối chứng âm của máy đếm (luật lưới kiểm của kho): tiêm thêm một svg vào footer, số phải nhích 1 —
       máy đếm không biết nhích là mọi phép «≤13» ở trên xanh rỗng. */
    {
      const svgTiem = win.document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      footer.appendChild(svgTiem);
      check('đối chứng âm: máy đếm icon thấy svg vừa tiêm', demIcon() === soIcon + 1);
      svgTiem.remove();
    }
    check('footer nghỉ KHÔNG bày sẵn radiogroup lọc (6 lựa chọn đã vào popover)',
      footer.querySelector('[role="radiogroup"]') === null);

    /* (a) POPOVER «LỌC & SẮP XẾP» — mọi chức năng của thanh chip + nút sắp cũ phải gọi được. */
    const timNut = (nhan: string) =>
      (Array.from(footer.querySelectorAll('button')) as HTMLButtonElement[])
        .find((b) => (b.getAttribute('aria-label') ?? '') === nhan);
    const nutLoc = timNut(t('Filter & sort'));
    check('có đúng MỘT nút «Lọc & sắp xếp»', !!nutLoc);
    await act(async () => { nutLoc?.click(); });
    const radios = Array.from(footer.querySelectorAll('[role="radiogroup"] [role="radio"]')) as HTMLButtonElement[];
    check('mở popover: đủ 6 lựa chọn lọc (radio) — không rơi mất lựa chọn nào', radios.length === 6, `n=${radios.length}`);
    check('mỗi lựa chọn lọc mang SỐ ĐẾM thường trực trong nhãn («… — n»)',
      radios.every((r) => / — \d+$/.test(r.getAttribute('aria-label') ?? '')));
    await act(async () => { radios[2]?.click(); });
    check('bấm «Giữ» trong popover → store lọc thật', st().stripFilter === 'pick', st().stripFilter);
    check('popover KHÔNG tự đóng sau cú chọn lọc (người cull còn nhảy qua lại)',
      footer.querySelector('[role="radiogroup"]') !== null);
    const hangSap = (Array.from(footer.querySelectorAll('[role="menu"] [role="menuitemradio"]')) as HTMLButtonElement[]);
    check('cụm sắp xếp đủ 3 lựa chọn trong CÙNG popover', hangSap.length === 3, `n=${hangSap.length}`);
    await act(async () => { hangSap.find((r) => (r.textContent ?? '').includes(t('File name')))?.click(); });
    check('bấm «Tên file» → store sắp thật', st().stripSort === 'name', st().stripSort);
    const hangDao = footer.querySelector('[role="menuitemcheckbox"]') as HTMLButtonElement | null;
    await act(async () => { hangDao?.click(); });
    check('bấm «Đảo chiều» → store đảo thật', st().stripSortDesc === true);
    /* Badge phải ĐẾM RÕ: lọc ≠ all (1) + sắp ≠ mặc định (1) = «2» trên góc nút. */
    const badge = nutLoc?.parentElement?.querySelector('span[aria-hidden="true"]');
    check('badge trên nút Lọc đếm rõ 2 tiêu chí đang bật', (badge?.textContent ?? '') === '2',
      `badge=«${badge?.textContent ?? '∅'}»`);
    /* Escape đóng popover — cùng đường useDismiss với mọi popover của dải. */
    await act(async () => {
      win.document.body.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    });
    check('Escape đóng popover lọc', footer.querySelector('[role="radiogroup"]') === null);
    st().setStripFilter('all');
    st().setStripSort('added', false);
    await act(async () => {});

    /* (b) NÚT SAO — 5 sao sống trong popover, hành vi bấm-lại-về-0 giữ nguyên. */
    const idMo = st().photoId ?? st().photoIds[st().photoIds.length - 1];
    const nutSao = timNut(t('Rating'));
    check('có đúng MỘT nút Sao thay hàng 5 sao thường trực', !!nutSao);
    await act(async () => { nutSao?.click(); });
    const sao = (Array.from(footer.querySelectorAll('button')) as HTMLButtonElement[])
      .filter((b) => /(Rate \d star|Chấm \d sao)/.test(b.getAttribute('aria-label') ?? ''));
    check('popover sao bày đủ 5 sao', sao.length === 5, `n=${sao.length}`);
    await act(async () => { sao[2]?.click(); });
    check('bấm sao thứ 3 → ảnh đang mở nhận 3 sao', st().photos[idMo]?.rating === 3,
      `rating=${st().photos[idMo]?.rating}`);
    const badgeSao = nutSao?.parentElement?.querySelector('span[aria-hidden="true"]');
    check('nút Sao khai trạng thái không cần mở: badge «3»', (badgeSao?.textContent ?? '') === '3');
    await act(async () => { sao[2]?.click(); });
    check('bấm lại đúng sao đang bật → về 0 (hành vi cũ giữ nguyên)', (st().photos[idMo]?.rating ?? 0) === 0);
    await act(async () => { nutSao?.click(); });

    /* (c) CỜ GIỮ/LOẠI vẫn thường trực (segmented) và vẫn toggle được bằng chuột. */
    const nutLoai = timNut(t('Reject photo'));
    check('cờ «Loại» vẫn thường trực trên footer', !!nutLoai);
    await act(async () => { nutLoai?.click(); });
    check('bấm «Loại» → tấm đang mở ăn cờ', st().photos[idMo]?.cull === 'reject', st().photos[idMo]?.cull);
    await act(async () => { nutLoai?.click(); });
    check('bấm lại → gỡ cờ (toggle như phím X)', (st().photos[idMo]?.cull ?? 'none') === 'none');

    /* (d) PHÍM TẮT SỐNG NGUYÊN — dọn icon không được dọn mất phím (§7). */
    const goPhim = (key: string) =>
      win.document.body.dispatchEvent(new win.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    await act(async () => { goPhim('x'); });
    check('phím X vẫn loại ảnh', st().photos[idMo]?.cull === 'reject');
    await act(async () => { goPhim('p'); });
    check('phím P vẫn giữ ảnh', st().photos[idMo]?.cull === 'pick');
    await act(async () => { goPhim('u'); });
    check('phím U vẫn gỡ cờ', (st().photos[idMo]?.cull ?? 'none') === 'none');
    await act(async () => { goPhim('g'); });
    check('phím G vẫn bật lưới', st().gridMode === true);
    await act(async () => { goPhim('g'); });
    check('phím G lần nữa vẫn tắt lưới', st().gridMode === false);
  }

  await act(async () => { root.unmount(); });
  host.remove();

  /* ── UX-04 · hàng đợi Download rỗng phải chào bằng chữ người ─────────────────────────────── */
  console.log('UX-04 · Download: hàng đợi 0 link hiện lời chào, không phải khung trắng');
  {
    const { QueueCard } = await import('../../src/download/components/QueueCard');
    const hostDl: HTMLElement = win.document.createElement('div');
    win.document.body.appendChild(hostDl);
    const rootDl = createRoot(hostDl);
    await act(async () => { rootDl.render(React.createElement(QueueCard)); });
    const text = hostDl.textContent ?? '';
    /* 10/09 (gói B, brief §4.2): tiêu đề màn rỗng là lời mời «Paste a link to start», không còn «No links yet». */
    check('có tiêu đề «Paste a link to start»', text.includes(t('Paste a link to start')));
    check('có lời chỉ đường dán link', text.includes(
      t('Paste links into the box above — one video per line — or drop a link from the browser anywhere in this window.')));
    check('nói trước ranh giới playlist (không để người dùng thử rồi mới biết)', text.includes(
      t('The app downloads single videos. A playlist or channel link is refused with a note, never downloaded.')));
    check('nút trong thẻ hàng đợi rỗng cũng đạt chuẩn vùng bấm', quetNutTran(hostDl).length === 0);
    await act(async () => { rootDl.unmount(); });
    hostDl.remove();
  }

  /* ── UX-09 · Hộp Xuất: khai TÊN CUỐI khi engine đổi « (2)», và Huỷ phản hồi TỨC THÌ ───────── */
  console.log('UX-09 · ExportDialog: tên file đã đổi « (2)» phải LÊN MÀN HÌNH, Huỷ phải trả lời ngay');
  {
    /* VÌ SAO CÓ MỤC NÀY (mũi UX 27/08, nối REL đợt 1). Engine nay tự đếm «X (2).jpg» khi thư mục
       ra đã có file trùng tên (`_dat_cho_xuat`) và khai lại qua `JobOutput.nameDeDup`. Đường ⌘E
       đã nói điều đó qua toast (useStore), nhưng HỘP THOẠI XUẤT — nơi người dùng đứng nhìn cả lô
       — thì màn «EXPORTED» chưa từng nhắc: người dùng đi tìm «ANH.jpg» trong khi file thật mang
       tên khác. Gate mount ExportDialog THẬT, cho nó chạy một job giả trọn vòng (POST /jobs →
       SSE start/progress/done) rồi đòi TÊN CUỐI xuất hiện trong DOM — «chữ có trong outputs» ≠
       «người dùng thấy được» (bài OverlayInspector).

       ĐỎ ĐƯỢC ĐÃ CHỨNG MINH: viết gate TRƯỚC khi sửa ExportDialog — lượt chạy đầu hai phép
       «tên cuối»/«câu đếm» đỏ thật (log lượt 27/08), sửa xong mới xanh. Đối chứng âm nằm ngay
       trong mục (b): lô KHÔNG đổi tên thì câu ấy PHẢI VẮNG — callout in vô điều kiện là gate bắt. */
    const { ExportDialog } = await import('../../src/components/ExportDialog');

    const jsonResp = (obj: object) => ({
      ok: true, status: 200, statusText: 'OK', headers: { get: () => null },
      json: async () => obj, text: async () => JSON.stringify(obj), body: null,
    });
    /* Fake SSE stream — exactly the `data: …\n\n` frame shape that `streamSse` in lib/api reads. `treo` is a
       «runs forever» job: read() after the last frame returns a Promise that never resolves, sitting still like
       a worker grinding a 44.8 MP photo — a static state, never a timed frame grab (§P-9 of `docs/BAY-CHUNG.md`). */
    const sse = (frames: object[], treo = false) => ({
      ok: true, status: 200, statusText: 'OK', headers: { get: () => null },
      body: {
        getReader() {
          let i = 0;
          return {
            read: async () => {
              if (i < frames.length) {
                return { done: false, value: new TextEncoder().encode(`data: ${JSON.stringify(frames[i++])}\n\n`) };
              }
              if (treo) return new Promise<never>(() => {});
              return { done: true, value: undefined };
            },
            releaseLock: () => {},
            cancel: async () => {},
          };
        },
      },
    });

    /**
     * Mount một ExportDialog thật, bấm nút Xuất, chờ job giả `id` chạy hết đường của nó.
     *
     * `dauHieu` là TRẠNG THÁI ĐÍCH của lô — cái mà mọi phép phía sau đọc. Chờ theo nó thay cho
     * cú ngủ 50 ms cũ (xem `choDen`): lô xong là đi tiếp ngay, lô không bao giờ xong là ĐỎ với
     * một câu nói thẳng thay vì tám phép hỏng vô danh.
     */
    const chayLo = async (id: string, output: object | null, treo = false) => {
      bocJobs = (url, init) => {
        if (url.endsWith('/jobs') && init?.method === 'POST') {
          return jsonResp({ id, state: 'running', done: 0, total: 1, error: null, outputs: [] });
        }
        if (url.includes(`/jobs/${id}/events`)) {
          return treo
            ? sse([{ type: 'start', total: 1 }, { type: 'progress', phase: 'start', path: '/tmp/uxui/ANH.JPG' }], true)
            : sse([
                { type: 'start', total: 1 },
                { type: 'progress', phase: 'done', path: '/tmp/uxui/ANH.JPG', done: 1, total: 1, output },
                { type: 'done', state: 'done', error: null },
              ]);
        }
        if (url.includes(`/jobs/${id}`) && init?.method === 'DELETE') return jsonResp({ cancelled: true });
        if (url.includes(`/jobs/${id}`)) {
          return jsonResp(
            treo
              ? { id, state: 'running', done: 0, total: 1, error: null, outputs: [] }
              : { id, state: 'done', done: 1, total: 1, error: null, outputs: output ? [output] : [] },
          );
        }
        return null;
      };
      const mountX: HTMLElement = win.document.createElement('div');
      win.document.body.appendChild(mountX);
      const rootX = createRoot(mountX);
      await act(async () => {
        rootX.render(React.createElement(ExportDialog, {
          open: true,
          onClose: () => {},
          photos: [{ id: 'p1', path: '/tmp/uxui/ANH.JPG', name: 'ANH.JPG' }],
        }));
      });
      /* TỪ 05/09 HỘP XUẤT ĐI QUA `DialogShell`, và vỏ ấy `createPortal` lên `document.body` (để
         không hộp nào bị `overflow:hidden` của panel cha cắt). Nên `mountX` rỗng và mọi phép quét
         phải hỏi GỐC THẬT của hộp. Đây là chỗ dễ câm nhất của cả gate: một `mountX` rỗng làm mọi
         `check(... .length === 0)` xanh mà chẳng quét gì — nên có phép «hộp có mọc ra không» ngay
         dưới, đứng canh chính cái câm ấy. */
      const hostX =
        (win.document.body.querySelector('[role="dialog"][aria-modal="true"]') as HTMLElement | null) ?? mountX;
      check(`[${id}] hộp Xuất mọc ra thật (portal lên body) — nếu không, mọi phép quét dưới là câm`,
        hostX !== mountX);
      /* Màn CÀI ĐẶT của hộp (rộng nhất — max-w-[880px]) qua hai máy quét UX-02/UX-05 ngay tại
         đây: hộp không nằm trong 9 section nên lượt quét toàn app không thấy nó. */
      const nutTranCaiDat = quetNutTran(hostX);
      check(`[${id}] UX-02 áp màn cài đặt hộp Xuất: không nút chỉ-chữ trần`, nutTranCaiDat.length === 0,
        nutTranCaiDat.slice(0, 4).join(' · '));
      const widthCungCaiDat = quetWidthCung(hostX, 640);
      check(`[${id}] UX-05 áp màn cài đặt hộp Xuất: không width cứng > 640px`, widthCungCaiDat.length === 0,
        widthCungCaiDat.slice(0, 4).join(' · '));
      const nutXuat = [...hostX.querySelectorAll<HTMLButtonElement>('button')]
        .find((b) => (b.textContent ?? '') === t('Export 1 photo'));
      check(`[${id}] màn cài đặt có nút «XUẤT 1 ẢNH» bấm được`, !!nutXuat && !nutXuat.disabled);
      await act(async () => { nutXuat?.click(); });
      /* `start()` đi qua vài lượt await (POST /jobs → mở luồng SSE → đọc khung → commit React).
         Bản cũ ngủ CỨNG 50 ms ở đây và mọi phép dưới cược vào cái đệm ấy — nguồn phi tất định
         duy nhất của cả cổng (xem `choDen`). Nay chờ đúng TRẠNG THÁI ĐÍCH:
           · lô thường  ⇒ tiêu đề hộp đã về «Đã xuất»;
           · lô treo    ⇒ màn tiến độ đã khai tên file đang chạy. */
      const dauHieu = treo
        /* Lô TREO: không đợi được chữ «Đã xuất» (nó không bao giờ tới — đó là cả kịch bản). Dấu
           hiệu đúng là hộp đã RỜI màn cài đặt: nút «XUẤT 1 ẢNH» biến mất, màn tiến độ thế chỗ.
           KHÔNG dùng chuỗi «ANH.JPG» — tên ấy đã có sẵn trên màn cài đặt, tức điều kiện đúng
           ngay từ trước cú bấm và phép chờ thành vô nghĩa. */
        ? () => ![...hostX.querySelectorAll<HTMLButtonElement>('button')]
            .some((b) => (b.textContent ?? '') === t('Export 1 photo'))
        : () => (hostX.textContent ?? '').includes(t('Exported'));
      const choLo = await choDen(act, dauHieu);
      check(`[${id}] lô giả tới TRẠNG THÁI ĐÍCH trong trần (không cược vào đồng hồ)`,
        choLo >= 0, choLo >= 0 ? `${choLo} ms` : 'HẾT TRẦN 5 s');
      const dong = async () => { await act(async () => { rootX.unmount(); }); mountX.remove(); bocJobs = null; };
      return { hostX, dong };
    };

    /* (a) LÔ CÓ ĐỔI TÊN — engine khai `nameDeDup: 2`, màn «EXPORTED» phải kê TÊN CUỐI THẬT. */
    {
      const raDoiTen = {
        source: '/tmp/uxui/ANH.JPG', output: '/tmp/uxui/out/ANH_retouched (2).jpg',
        width: 8, height: 8, bytes: 1000, ms: 5, nameDeDup: 2,
      };
      const { hostX, dong } = await chayLo('ux9a', raDoiTen);
      /* Hai máy quét UX-02/UX-05 áp CẢ hộp thoại Xuất (mũi rà «responsive 1100×700» §9): hộp
         nằm ngoài 9 section nên lượt quét đầu không thấy nó — một `w-[900px]` cứng hay một nút
         chỉ-chữ trần trong hộp này sẽ sống sót nếu không quét ở đây. Quét thêm ở màn ĐÃ XONG
         (nhiều nút + callout nhất); màn cài đặt đã qua chính hai máy này bên trong `chayLo`. */
      const nutTranXuat = quetNutTran(hostX);
      check('UX-02 áp cả hộp Xuất: không nút chỉ-chữ trần', nutTranXuat.length === 0,
        nutTranXuat.slice(0, 4).join(' · '));
      const widthCungXuat = quetWidthCung(hostX, 640);
      check('UX-05 áp cả hộp Xuất: không width cứng > 640px', widthCungXuat.length === 0,
        widthCungXuat.slice(0, 4).join(' · '));
      const text = hostX.textContent ?? '';
      /* 04/09: tiêu đề hộp là câu thường («Đã xuất»), gate đọc đúng khoá mới. */
      check('job giả chạy trọn vòng: tiêu đề về «Đã xuất»', text.includes(t('Exported')));
      check('TÊN CUỐI THẬT lên màn hình («ANH_retouched (2).jpg») — không bắt người dùng đi tìm tên cũ',
        text.includes('ANH_retouched (2).jpg'));
      check('…kèm câu ĐẾM + VÌ SAO («1 file mang tên « (2)»…»)',
        text.includes(translate(getLang(), '{n} renamed with “ (2)” — the folder already had files with those names', { n: 1 })));
      await dong();
    }

    /* (b) ĐỐI CHỨNG ÂM — lô KHÔNG đổi tên thì câu ấy phải VẮNG: callout in vô điều kiện
       (hoặc đọc nhầm trường) là phép này bắt được ngay. */
    {
      const raNguyen = {
        source: '/tmp/uxui/ANH.JPG', output: '/tmp/uxui/out/ANH_retouched.jpg',
        width: 8, height: 8, bytes: 1000, ms: 5,
      };
      const { hostX, dong } = await chayLo('ux9b', raNguyen);
      const text = hostX.textContent ?? '';
      check('đối chứng âm: lô không đổi tên → KHÔNG có câu « (2)» nào', text.includes(t('Exported'))
        && !text.includes(translate(getLang(), '{n} renamed with “ (2)” — the folder already had files with those names', { n: 0 }).slice(2)));
      await dong();
    }

    /* (c) HUỶ PHẢI TRẢ LỜI NGAY — mũi rà «tiến độ dài» (§9): job treo (worker đang cày), màn
       tiến độ phải khai TÊN FILE đang chạy, và cú bấm Huỷ phải đổi lời NGAY TRONG NHỊP BẤM
       («ĐANG DỪNG…» + câu «worker chỉ kiểm giữa hai ảnh») — không đợi engine trả lời DELETE. */
    {
      const { hostX, dong } = await chayLo('ux9c', null, true);
      const text = hostX.textContent ?? '';
      check('tiến độ dài khai TÊN FILE đang chạy («ANH.JPG»)', text.includes('ANH.JPG'));
      const nutHuy = [...hostX.querySelectorAll<HTMLButtonElement>('button')]
        .find((b) => (b.textContent ?? '') === t('Cancel'));
      check('màn tiến độ có nút Huỷ', !!nutHuy);
      await act(async () => { nutHuy?.click(); });
      const sauHuy = hostX.textContent ?? '';
      check('bấm Huỷ → phản hồi TỨC THÌ: nút thành «Đang dừng…»', sauHuy.includes(t('Stopping…')));
      check('…và nói thật điều sẽ xảy ra («ảnh đang ghi vẫn ghi xong»)', sauHuy.includes(
        t('Stopping. The worker only checks between photos, so the one being written now will still finish and be saved.')));
      await dong();
    }
  }

  /* ── UX-16 · Ô PHẠM VI: một dáng của hệ (`PresetCard size="photo"`), không phải ô tại chỗ ── */
  console.log('UX-16 · hộp Xuất: ba ô phạm vi có SÂN ẢNH, ảnh thật khi có, mờ-khoá khi 0 ảnh, hai tín hiệu khi chọn');
  {
    /* VÌ SAO CÓ MỤC NÀY. Khối ô phạm vi trong `ExportDialog` đứng sau điều
       kiện `scope !== undefined && onScopeChange && scopeCounts`, mà UX-09 chỉ truyền
       `open`/`onClose`/`photos` — nên CẢ BA Ô CHƯA TỪNG ĐƯỢC RENDER trong một cổng nào. Vùng mù
       trọn vẹn: lượt bê khối từ `ExportDialog` vào `PresetCard size="photo"` có thể đánh rơi
       sân ảnh, đánh rơi tấm ảnh, hay đánh rơi khoá của ô 0 ảnh mà `tsc` và mọi cổng cũ vẫn xanh.

       CÁI BẪY LỚN NHẤT mà mục này canh là phép (c): `children` của `PresetCard` phải được rút
       TƯỜNG MINH khỏi `...rest`. Để nguyên thì nó rơi vào `...rest` rồi bị chính JSX children của
       `<button>` đè — ảnh biến mất, không lỗi, không cảnh báo, `tsc` xanh.

       ĐỎ ĐƯỢC ĐÃ CHẠY THẬT, ba lượt, số đo 08/09:
         · đổi `size="photo"` → `size="md"` trong `ThePhamVi`  ⇒ 4 phép đỏ (16b sân ảnh 3/3 ô ·
           16c ảnh biến mất · 16e badge ra khỏi sân · 16f mất đĩa ✓).
         · bỏ `disabled={the.n === 0}`                          ⇒ 1 phép đỏ (16d, ô 0 ảnh hết khoá).
         · để `children` lọt lại vào `...rest` của `PresetCard` ⇒ 1 phép đỏ (16c) — và ĐÚNG một
           mình phép ấy: `tsc`, `check:tokens` và cả 124 phép còn lại của gate này đều xanh.
         · gõ ngược MỘT dấu ở đuôi dùng chung (`size === 'photo'` thay `!==`) ⇒ 3 phép đỏ (16g:
           năm dáng cũ mất số · mất ✓ · và `photo` hoá ra có hai bộ). */
    const { ExportDialog } = await import('../../src/components/ExportDialog');

    const mount15: HTMLElement = win.document.createElement('div');
    win.document.body.appendChild(mount15);
    const root15 = createRoot(mount15);
    await act(async () => {
      root15.render(React.createElement(ExportDialog, {
        open: true,
        onClose: () => {},
        photos: [],
        scope: 'current',
        scopeCounts: { current: 1, selected: 2, edited: 0 },
        /* CHỈ ô «ảnh đang mở» có thumb — hai ô kia là đối chứng «không vẽ ô giả». */
        scopeThumbs: { current: ['blob:ux15'] },
        onScopeChange: () => {},
      }));
    });
    // Hộp portal lên `body` (xem khối UX-09) — hỏi ở GỐC THẬT, không hỏi ở chỗ mount.
    const goc15 =
      (win.document.body.querySelector('[role="dialog"][aria-modal="true"]') as HTMLElement | null) ?? mount15;
    check('UX-16 hộp Xuất mọc ra thật (portal lên body) — nếu không, mọi phép dưới là câm',
      goc15 !== mount15);

    const nhom = goc15.querySelector(`[role="radiogroup"][aria-label="${t('Photos to export')}"]`);
    const oPhamVi = [...(nhom?.querySelectorAll<HTMLButtonElement>('[role="radio"]') ?? [])];
    check('UX-16a nhóm «Ảnh sẽ xuất» có ĐÚNG ba ô role=radio', oPhamVi.length === 3,
      `đếm được: ${oPhamVi.length}`);

    /* Tìm theo NHÃN chứ không theo thứ tự — thứ tự đổi được, cái ô nói gì thì không. */
    const oTheo = (nhan: string) => oPhamVi.find((b) => (b.textContent ?? '').includes(nhan));
    const oMo = oTheo(t('Current photo'));
    const oChon = oTheo(t('Selected'));
    const oSua = oTheo(t('Edited'));
    check('UX-16a …và ba ô ấy là «ảnh đang mở» · «đang chọn» · «đã sửa»', !!oMo && !!oChon && !!oSua);

    /* (b) SÂN ẢNH — phép CHẾT nếu ai đó trả ô về `size="md"` (một hàng 40px không có sân nào). */
    const thieuSan = oPhamVi.filter((b) => b.querySelector('.bg-sunken.h-10') === null).length;
    check('UX-16b mỗi ô có SÂN ẢNH `.bg-sunken.h-10` (dáng `photo`, không phải một hàng chữ)',
      thieuSan === 0, `${thieuSan}/3 ô không có sân`);

    /* (c) ẢNH THẬT KHI CÓ — và KHÔNG VẼ Ô GIẢ khi chưa có. Đây là phép canh bẫy `children`. */
    const anh = oMo?.querySelector('img');
    check('UX-16c ô có thumb bày ĐÚNG tấm ảnh ấy, phủ kín sân (`object-cover`)',
      !!anh && anh.getAttribute('src') === 'blob:ux15'
        && (anh.getAttribute('class') ?? '').includes('object-cover'),
      `src=${anh?.getAttribute('src') ?? 'KHÔNG CÓ <img> NÀO'}`);
    check('UX-16c đối chứng âm: ô CHƯA có thumb không vẽ ô giả — không một <img> nào',
      oChon?.querySelector('img') === null && oSua?.querySelector('img') === null);

    /* (d) 0 ẢNH THÌ MỜ VÀ KHOÁ — luật «không nút giả» của 2.6, giữ từng chữ. */
    check('UX-16d ô «đã sửa» 0 ảnh: MỜ, KHOÁ, và aria-checked=false',
      oSua?.disabled === true && oSua?.getAttribute('aria-checked') === 'false',
      `disabled=${oSua?.disabled} aria-checked=${oSua?.getAttribute('aria-checked')}`);
    check('UX-16d …còn hai ô có ảnh thì KHÔNG khoá', oMo?.disabled === false && oChon?.disabled === false);

    /* (e) BADGE SỐ NẰM TRONG SÂN ẢNH — không phải một con số ở mép phải của một hàng chữ. */
    const badge = (b: HTMLButtonElement | undefined) =>
      b?.querySelector('.bg-sunken.h-10 .tabular-nums')?.textContent?.trim();
    check('UX-16e badge số in đúng 1 · 2 · 0, và nằm TRONG sân ảnh',
      badge(oMo) === '1' && badge(oChon) === '2' && badge(oSua) === '0',
      `nhận được: ${badge(oMo)} · ${badge(oChon)} · ${badge(oSua)}`);

    /* (f) TRẠNG THÁI CHỌN LÀ HAI TÍN HIỆU (§MAU: màu một mình không bao giờ đủ). */
    const lopMo = oMo?.getAttribute('class') ?? '';
    check('UX-16f ô đang chọn mang viền + nền tint…',
      lopMo.includes('border-brand-line') && lopMo.includes('bg-brand-tint'), lopMo.slice(0, 90));
    check('UX-16f …VÀ một đĩa ✓ brand trong sân ảnh — hai tín hiệu, không phải một',
      oMo?.querySelector('.bg-sunken.h-10 .bg-brand') !== null && oMo?.querySelector('svg') !== null);
    check('UX-16f đối chứng âm: ô đang NGHỈ không mang đĩa ✓ nào',
      oChon?.querySelector('.bg-brand') === null && oSua?.querySelector('.bg-brand') === null);

    await act(async () => { root15.unmount(); });
    mount15.remove();

    /* (g) NĂM DÁNG CŨ KHÔNG ĐƯỢC ĂN THEO — đây là phép canh cái bẫy đắt nhất của lượt sửa ấy.
       Bước bê khối sửa ĐUÔI DÙNG CHUNG của `PresetCard` (`value !== undefined && size !== 'photo'`
       và `selected && tick && size !== 'photo'`). Gõ ngược MỘT dấu ở đó — `===` thay `!==` — là
       `sm`·`md`·`stack`·`card`·`rail` mất con số ở mép phải VÀ mất dấu ✓ cùng lúc, tức bốn hộp
       (Tài liệu mới · Ghép ảnh · Album · Xuất album) hỏng một lượt mà `tsc` vẫn xanh. Trước 08/09
       không cổng nào mount `PresetCard` để hỏi hai thứ ấy — mount thẳng primitive, rẻ nhất. */
    const { PresetCard } = await import('../../src/components/ui');
    const DANG_CU = ['sm', 'md', 'stack', 'card', 'rail'] as const;
    const mount16g: HTMLElement = win.document.createElement('div');
    win.document.body.appendChild(mount16g);
    const root16g = createRoot(mount16g);
    await act(async () => {
      root16g.render(React.createElement(
        'div',
        null,
        ...DANG_CU.map((co) => React.createElement('div', { key: co, 'data-co': co },
          React.createElement(PresetCard, { size: co, label: co, value: 7, selected: true, onClick: () => {} }))),
        React.createElement('div', { key: 'photo', 'data-co': 'photo' },
          React.createElement(PresetCard, { size: 'photo', label: 'photo', value: 7, selected: true, onClick: () => {} })),
      ));
    });
    const oCo = (co: string) => mount16g.querySelector(`[data-co="${co}"]`) as HTMLElement;
    const matSo = DANG_CU.filter((co) =>
      oCo(co).querySelector('.text-title.tabular-nums')?.textContent?.trim() !== '7');
    check('UX-16g năm dáng cũ vẫn in CON SỐ ở mép phải (đuôi dùng chung không bị `photo` cướp)',
      matSo.length === 0, `mất số ở: ${matSo.join(' · ') || '—'}`);
    const matTick = DANG_CU.filter((co) => oCo(co).querySelector('svg.text-brand') === null);
    check('UX-16g …và vẫn mọc DẤU ✓ khi chọn', matTick.length === 0,
      `mất ✓ ở: ${matTick.join(' · ') || '—'}`);
    /* Chiều ngược lại — `photo` KHÔNG được đi qua đuôi ấy, nếu không nó có HAI con số và HAI ✓. */
    check('UX-16g đối chứng đảo vai: dáng `photo` KHÔNG dùng đuôi chung — số và ✓ chỉ nằm trong sân ảnh',
      oCo('photo').querySelector('.text-title.tabular-nums') === null
        && oCo('photo').querySelector('svg.text-brand') === null
        && oCo('photo').querySelector('.bg-brand svg') !== null);
    await act(async () => { root16g.unmount(); });
    mount16g.remove();
  }

  /* ── UX-13 · HỘP XUẤT KHÔNG ĐƯỢC LÀ NGÕ CỤT (mũi UX-THAO-TÁC, 30/08) ────────────────────── */
  console.log('UX-13 · hộp Xuất: lô rỗng phải mang theo ĐƯỜNG RA, không chỉ một câu than');
  {
    /* BỆNH, ĐO 30/08 TRÊN CHROME THẬT (dev server, 56 ảnh của một buổi chụp đã nạp, chưa chọn
       tấm nào, chưa chỉnh tấm nào): bấm «Thiết lập xuất ảnh» → hộp mở ở phạm vi mặc định «Đã
       sửa» = 0 → màn hình nói «0 ảnh · ước tính 0 s–0 s», callout vàng «Lô này chưa có ảnh
       nào…», nút chính TẮT mang nhãn «XUẤT 0 ẢNH». Cách đó 40 px, tooltip của nút XUẤT trên
       header đang tự khai «Xuất 1 ảnh ngay (⌘E) — 2560 px → Desktop». Hai câu trả lời trái nhau
       cho cùng một câu hỏi, trên cùng một màn hình.

       Đường thoát CŨ tốn 3 bước: đóng hộp → chọn ảnh ở dải phim → mở lại hộp. Đường MỚI tốn 1
       cú bấm, ngay trong callout. Đo lại sau bản vá trên chính Chrome ấy: bấm «Xuất ảnh đang
       mở» → nút chính đổi thành «XUẤT 1 ẢNH» và callout biến mất.

       Ba phép dưới đây gồm HAI đối chứng âm — nút phải VẮNG khi không có ảnh nào mở, và khi
       phạm vi đã là «ảnh đang mở» (lúc ấy lô rỗng vì lý do khác, nút sẽ không làm được gì). */
    const { ExportDialog } = await import('../../src/components/ExportDialog');
    const NHAN_RA = t('Export the open photo');

    const dungHop = async (
      scope: 'current' | 'selected' | 'edited',
      scopeCounts: { current: number; selected: number; edited: number },
    ) => {
      const mountX: HTMLElement = win.document.createElement('div');
      win.document.body.appendChild(mountX);
      const rootX = createRoot(mountX);
      const daDoi: string[] = [];
      await act(async () => {
        rootX.render(React.createElement(ExportDialog, {
          open: true,
          onClose: () => {},
          photos: [],                       // LÔ RỖNG — đúng cái ca đang canh
          scope,
          scopeCounts,
          onScopeChange: (s: string) => daDoi.push(s),
        }));
      });
      // Hộp portal lên `body` (xem khối UX-09 trên) — hỏi ở đó, không hỏi ở chỗ mount.
      const hostX =
        (win.document.body.querySelector('[role="dialog"][aria-modal="true"]') as HTMLElement | null) ?? mountX;
      const nut = [...hostX.querySelectorAll<HTMLButtonElement>('button')]
        .find((b) => (b.textContent ?? '').trim() === NHAN_RA);
      return { hostX: mountX, goc: hostX, rootX, nut, daDoi };
    };

    // (a) CA THẬT: 56 ảnh mở, 1 tấm đang xem, phạm vi mặc định «đã sửa» = 0.
    {
      const { hostX, goc, rootX, nut, daDoi } = await dungHop('edited', { current: 1, selected: 0, edited: 0 });
      check('lô rỗng vẫn nói ra bằng chữ người', (goc.textContent ?? '').includes(
        t('No photos in this batch. Select photos in the filmstrip, or edit one first.')));
      check('…và callout mang theo ĐƯỜNG RA một cú bấm', !!nut);
      await act(async () => { nut?.click(); });
      check('bấm đường ra → hộp chuyển phạm vi sang ẢNH ĐANG MỞ', daDoi.join(',') === 'current',
        `nhận được: [${daDoi.join(',')}]`);
      await act(async () => { rootX.unmount(); });
      hostX.remove();
    }

    // (b) ĐỐI CHỨNG ÂM 1: không có ảnh nào mở ⇒ nút phải VẮNG (bấm vào cũng chẳng ra ảnh nào).
    {
      const { hostX, rootX, nut } = await dungHop('edited', { current: 0, selected: 0, edited: 0 });
      check('đối chứng âm: chưa mở ảnh nào → KHÔNG bày nút đường ra', !nut);
      await act(async () => { rootX.unmount(); });
      hostX.remove();
    }

    // (c) ĐỐI CHỨNG ÂM 2: đã ở phạm vi «ảnh đang mở» mà lô vẫn rỗng ⇒ nút vô nghĩa, phải VẮNG.
    {
      const { hostX, rootX, nut } = await dungHop('current', { current: 0, selected: 0, edited: 0 });
      check('đối chứng âm: đang ở phạm vi «ảnh đang mở» → KHÔNG bày nút đường ra', !nut);
      await act(async () => { rootX.unmount(); });
      hostX.remove();
    }
  }

  /* ── UX-14 · POPOVER TRÊN HỘP THOẠI + HÀNG CÔNG TẮC (mũi RÀ Retouch 05/09, R-01 · R-03) ─────
     R-01: bảng màu mở TRONG «Tài liệu mới», gõ Escape ⇒ cả hộp biến mất (đo Chrome thật: một cú
     Escape, `[role=dialog]` = 0). Vỏ nghe capture, popover chặn bằng React `onKeyDown` chạy sau.
     Luật mới: popover vào CÙNG sổ ngăn xếp (`useNganXep`) — Escape thứ nhất đóng popover, Escape
     thứ hai mới đóng hộp. Đo trên DOM THẬT với vỏ thật + bảng màu thật + chấm «?» thật.
     R-03: `SettingRow` công tắc từng là `<button>` bọc `InfoDot` (`<button>` thật) — HTML cấm, React
     in console đỏ, và cú bấm «?» nổi bọt lên `onToggle` ⇒ «Xuất nhanh» lật mỗi lần hỏi «vì sao». */
  console.log('UX-14 · popover trong hộp thoại ăn Escape TRƯỚC hộp; hàng công tắc không lồng <button>');
  {
    const { DialogShell } = await import('../../src/components/ui/DialogShell');
    const { ColorPickerPopover } = await import('../../src/components/ColorPickerPopover');
    const { SettingRow } = await import('../../src/components/ui/SettingRow');
    const doc = win.document;
    const escape = async () => {
      await act(async () => {
        doc.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      });
    };
    const hopModal = () => doc.body.querySelector('[role="dialog"][aria-modal="true"]') as HTMLElement | null;
    const popoverTrongHop = () => hopModal()?.querySelector('[role="dialog"]:not([aria-modal])') ?? null;

    // (a) BẢNG MÀU trong hộp: Escape #1 chỉ đóng bảng màu; Escape #2 mới đóng hộp.
    {
      let dongHop = 0;
      const mount14: HTMLElement = doc.createElement('div');
      doc.body.appendChild(mount14);
      const root14 = createRoot(mount14);
      await act(async () => {
        root14.render(React.createElement(
          DialogShell,
          { title: 'Hộp thử', onClose: () => { dongHop += 1; }, closeLabel: 'Đóng' },
          React.createElement(ColorPickerPopover, { value: '#4f46e5', onChange: () => undefined }),
        ));
      });
      const nutMau = hopModal()?.querySelector('button[aria-haspopup="dialog"]') as HTMLButtonElement | null;
      check('hộp thử mount có nút mở bảng màu', !!nutMau);
      await act(async () => { nutMau?.click(); });
      check('bấm nút → bảng màu mở TRONG hộp (role=dialog không aria-modal)', !!popoverTrongHop());
      await escape();
      check('Escape #1 → bảng màu đóng…', !popoverTrongHop());
      check('…mà hộp thoại VẪN CÒN, onClose chưa gọi', !!hopModal() && dongHop === 0, `onClose=${dongHop}`);
      check('…và tiêu điểm trả về nút mở bảng màu', doc.activeElement === nutMau);
      await escape();
      check('Escape #2 → hộp thoại nhận phím, onClose gọi đúng 1 lần', dongHop === 1, `onClose=${dongHop}`);
      await act(async () => { root14.unmount(); });
      mount14.remove();
    }

    // (b) CHẤM «?» GHIM trong hộp — cùng sổ, cùng thứ tự.
    {
      let dongHop = 0;
      const mount14: HTMLElement = doc.createElement('div');
      doc.body.appendChild(mount14);
      const root14 = createRoot(mount14);
      await act(async () => {
        root14.render(React.createElement(
          DialogShell,
          { title: 'Hộp thử', onClose: () => { dongHop += 1; }, closeLabel: 'Đóng' },
          React.createElement(SettingRow, { label: 'Xuất nhanh', info: 'Vì sao', on: true, onToggle: () => undefined }),
        ));
      });
      const cham = hopModal()?.querySelector('button[aria-expanded]') as HTMLButtonElement | null;
      await act(async () => { cham?.click(); });
      check('bấm «?» → tooltip ghim (role=tooltip trên body)', !!doc.body.querySelector('[role="tooltip"]'));
      await escape();
      check('Escape #1 → hộp còn, onClose chưa gọi', !!hopModal() && dongHop === 0, `onClose=${dongHop}`);
      /* Sau Escape tooltip CÓ THỂ còn hiện — vì tiêu điểm trở về chấm và hợp đồng InfoDot là
         «focus → mở». Bằng chứng ghim đã nhả là RỜI TIÊU ĐIỂM thì tắt (còn ghim thì blur không tắt). */
      check('…tiêu điểm trở về chấm «?»', doc.activeElement === cham);
      await act(async () => { cham?.blur(); });
      check('…và ghim đã nhả: rời tiêu điểm là tooltip tắt', !doc.body.querySelector('[role="tooltip"]'));
      await escape();
      check('Escape #2 → hộp đóng', dongHop === 1, `onClose=${dongHop}`);
      await act(async () => { root14.unmount(); });
      mount14.remove();
    }

    // (c) ĐỐI CHỨNG: không popover nào mở thì MỘT Escape đóng hộp ngay (sổ không kẹt thẻ nào).
    {
      let dongHop = 0;
      const mount14: HTMLElement = doc.createElement('div');
      doc.body.appendChild(mount14);
      const root14 = createRoot(mount14);
      await act(async () => {
        root14.render(React.createElement(
          DialogShell,
          { title: 'Hộp thử', onClose: () => { dongHop += 1; }, closeLabel: 'Đóng' },
          React.createElement(ColorPickerPopover, { value: '#4f46e5', onChange: () => undefined }),
        ));
      });
      await escape();
      check('đối chứng: bảng màu ĐÓNG → một Escape là hộp nhận ngay (không thẻ nào kẹt trong sổ)', dongHop === 1, `onClose=${dongHop}`);
      await act(async () => { root14.unmount(); });
      mount14.remove();
    }

    // (d) SettingRow công tắc + «?»: không `<button>` lồng `<button>`, bấm «?» KHÔNG lật công tắc.
    {
      let lat = 0;
      const loiLong: string[] = [];
      const errCu = console.error;
      console.error = (...a: unknown[]) => { loiLong.push(a.map(String).join(' ')); };
      const mount14: HTMLElement = doc.createElement('div');
      doc.body.appendChild(mount14);
      const root14 = createRoot(mount14);
      try {
        await act(async () => {
          root14.render(React.createElement(SettingRow, { label: 'Xuất nhanh', info: 'Vì sao', on: true, onToggle: () => { lat += 1; } }));
        });
      } finally {
        console.error = errCu;
      }
      check('SettingRow công tắc + info: KHÔNG có `button button` trong DOM', mount14.querySelector('button button') === null);
      check('…và React không in «cannot be a descendant of <button>»',
        !loiLong.some((s) => /cannot be a descendant|validateDOMNesting/i.test(s)), loiLong[0]?.slice(0, 80) ?? '');
      const cham = mount14.querySelector('button[aria-expanded]') as HTMLButtonElement | null;
      const congTac = mount14.querySelector('button[aria-pressed]') as HTMLButtonElement | null;
      check('có chấm «?» và có nút công tắc, là HAI nút anh em', !!cham && !!congTac && !congTac!.contains(cham!));
      await act(async () => { cham?.click(); });
      check('bấm «?» → công tắc KHÔNG lật', lat === 0, `onToggle=${lat}`);
      await act(async () => { congTac?.click(); });
      check('bấm công tắc → lật đúng một lần', lat === 1, `onToggle=${lat}`);
      check('nút công tắc nhận tên qua <label for> vì nhãn chữ đứng ngoài nút',
        !!congTac?.id && mount14.querySelector(`label[for="${congTac.id}"]`)?.textContent?.trim() === 'Xuất nhanh');
      await act(async () => { root14.unmount(); });
      mount14.remove();
    }
  }

  /* ── UX-15 · MÀN RỖNG TAB THIẾT KẾ PHẢI CÓ ĐƯỜNG RA (mũi R-16 · 08/09) ────────────────────
     BỆNH ĐÃ SỬA: `DesignPanel` không nhận một prop nào từ `App`, nên nhánh `!photoId` của nó chỉ
     là một thẻ `<p>` — vào tab Thiết kế khi chưa mở ảnh là đọc một câu rồi hết đường, phải tự mò
     sang khung xem. Mọi màn rỗng khác của app (UX-01/04/06) đều chỉ được bước tiếp theo.
     ĐO TRÊN `<App>` THẬT, mount MỚI: host của UX-01…UX-08 đã unmount ở trên, và mount lại chính
     là cách duy nhất đo được «mở app lần đầu rồi bấm sang tab Thiết kế». */
  console.log('UX-15 · màn rỗng tab Thiết kế: móc gate + một nút primary + HAI cú bấm ăn thật');
  {
    const doc = win.document;
    /* Store là singleton, đã bị bảy mục trên bỏ ảnh vào — dọn tay về thế «app vừa mở». */
    useStore.setState({ healthState: 'ok' });
    if (st().photoIds.length) st().removeAllPhotos();
    st().setWorkspace('retouch');
    st().setSection('design');
    const host15: HTMLElement = doc.createElement('div');
    doc.body.appendChild(host15);
    const root15 = createRoot(host15);
    await act(async () => { root15.render(React.createElement(App)); });
    await act(async () => {});

    const khoi = host15.querySelector('[data-thietke-trong]') as HTMLElement | null;
    check('tab Thiết kế 0 ảnh: khối rỗng CÓ móc gate và ĐÃ nối dây từ App',
      khoi?.getAttribute('data-thietke-trong') === 'co-day',
      khoi ? String(khoi.getAttribute('data-thietke-trong')) : 'KHÔNG có [data-thietke-trong] nào');
    check('…và vẫn giữ NGUYÊN câu chỉ đường cũ (không đổi lời, không thêm khoá i18n)',
      (host15.textContent ?? '').includes(t('Open a photo to start designing.')));

    /* Đếm TRONG KHỐI chứ không đếm cả màn: lúc 0 ảnh, khung xem cũng đang bày một nút primary
       «Chọn ảnh» của riêng nó (UX-01) — đếm cả màn thì phép thử này xanh cả khi panel vẫn trống
       trơn, tức một cổng mù. */
    const nutKhoi = khoi ? [...khoi.querySelectorAll<HTMLElement>('button')] : [];
    const primary = nutKhoi.filter((b) => /(?:^|\s)bg-brand(?:\s|$)/.test(String(b.className)));
    check('…có ĐÚNG MỘT nút primary trong khối, và nó là «Chọn ảnh» (Q3: một câu + một primary)',
      primary.length === 1 && (primary[0]?.textContent ?? '').includes(t('Choose Photos')),
      `${primary.length} primary / ${nutKhoi.length} nút trong khối`);

    /* (a) DÂY «Tạo mới từ đầu»: bấm phải MỞ ĐƯỢC hộp «Tài liệu mới». Một prop chết cũng vẽ ra
       đủ hai cái nút — chỉ cú bấm có kết quả quan sát được mới chứng minh dây tới App còn sống. */
    const moiMenu = nutKhoi.find((b) => b.getAttribute('aria-haspopup') === 'menu') as HTMLButtonElement | undefined;
    check('…có nút mồi «Tạo mới từ đầu» đứng cạnh (popover)', !!moiMenu);
    await act(async () => { moiMenu?.click(); });
    const mucTrong = [...(khoi?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? [])]
      .find((b) => (b.textContent ?? '').includes(t('Blank Canvas')));
    check('…menu bung ra có mục «Khung trống» và mục ấy KHÔNG bị khoá', !!mucTrong && !mucTrong.disabled);
    await act(async () => { mucTrong?.click(); });
    const hop = doc.body.querySelector('[role="dialog"][aria-modal="true"]') as HTMLElement | null;
    check('bấm «Khung trống» → hộp «Tài liệu mới» MỞ THẬT (dây onStartBlank sống)',
      !!hop && (hop.textContent ?? '').includes(t('New Document')),
      hop ? '' : 'không có [role=dialog][aria-modal] nào trên body');
    await act(async () => {
      doc.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    });
    check('…Escape đóng hộp, màn về lại chỗ cũ',
      !doc.body.querySelector('[role="dialog"][aria-modal="true"]'));

    /* (b) DÂY «Chọn ảnh», VÀ NÓ PHẢI MỞ ĐÚNG HỘP. Đây là bẫy đắt nhất của mũi này: sổ nợ ghi tên
       `onOpenPhotos`, mà `onOpenPhotos` của app là `pick('folder')` — bê nguyên tên là được một
       nút ghi «Chọn ảnh» nhưng mở hộp chọn THƯ MỤC, lệch thầm với nút cùng nhãn ở khung xem.
       Đường web của `pickFiles` dựng `<input type="file">` rồi `.click()` (`lib/pick.ts`), và
       đường thư mục dựng cùng thẻ ấy NHƯNG bật `webkitdirectory`. Vá tạm `click` của prototype
       để ĐẾM + đọc cờ ấy, trả lại ngay sau cú bấm; jsdom không mở hộp nào cả. */
    const clickCu = win.HTMLInputElement.prototype.click;
    let demInput = 0;
    let laThuMuc: boolean | null = null;
    win.HTMLInputElement.prototype.click = function (this: any) {
      demInput += 1;
      laThuMuc = Boolean(this.webkitdirectory);
    };
    try {
      await act(async () => { primary[0]?.click(); });
    } finally {
      win.HTMLInputElement.prototype.click = clickCu;
    }
    check('bấm «Chọn ảnh» → có mở hộp chọn file (dây onPickPhotos sống)', demInput === 1, `click=${demInput}`);
    check('…và là hộp chọn FILE, KHÔNG phải hộp chọn THƯ MỤC (bẫy onOpenPhotos = pick(\'folder\'))',
      laThuMuc === false, `webkitdirectory=${laThuMuc}`);
    /* `chooseWithInput` để lại thẻ input trong body (Promise của nó không bao giờ giải quyết vì
       không ai chọn file) — dọn, kẻo mục sau quét phải rác của mục này. */
    for (const el of [...doc.body.querySelectorAll('input[type="file"]')]) el.remove();

    /* (c) Hai máy quét chung áp luôn màn này — bản sửa không được mở lỗ mới. */
    const nutTran15 = quetNutTran(host15);
    check('UX-02 áp cả màn rỗng Thiết kế: không nút chỉ-chữ trần', nutTran15.length === 0,
      nutTran15.slice(0, 4).join(' · '));
    const width15 = quetWidthCung(host15, 640);
    check('UX-05 áp cả màn rỗng Thiết kế: không width cứng > 640px', width15.length === 0,
      width15.slice(0, 4).join(' · '));

    /* (d) ĐỐI CHỨNG ÂM tự tiêm — mount `<DesignPanel/>` TRẦN, không một prop nào (đúng thế mà
       app đang ở trước bản sửa). Máy quét phải phân biệt được «đã nối dây» với «panel trần»;
       nếu không thì nó xanh chỉ vì đếm nhầm nút của khung xem. */
    const { DesignPanel } = await import('../../src/components/panels/DesignPanel');
    const mount15: HTMLElement = doc.createElement('div');
    doc.body.appendChild(mount15);
    const rootTran = createRoot(mount15);
    await act(async () => { rootTran.render(React.createElement(DesignPanel as any)); });
    const khoiTran = mount15.querySelector('[data-thietke-trong]');
    check('đối chứng âm: `<DesignPanel/>` mount TRẦN → móc ghi «chua-day»',
      khoiTran?.getAttribute('data-thietke-trong') === 'chua-day',
      khoiTran ? String(khoiTran.getAttribute('data-thietke-trong')) : 'không có móc');
    check('đối chứng âm: …và panel trần KHÔNG bày nút «Chọn ảnh» nào',
      [...mount15.querySelectorAll<HTMLElement>('button')].every((b) => !(b.textContent ?? '').includes(t('Choose Photos'))));
    await act(async () => { rootTran.unmount(); });
    mount15.remove();

    await act(async () => { root15.unmount(); });
    host15.remove();
  }

  console.log(`\n${passed} ✓ · ${failed} ✗`);
  if (failed > 0) throw new Error(`check:uxui ĐỎ — ${failed} ca hỏng`);
}
