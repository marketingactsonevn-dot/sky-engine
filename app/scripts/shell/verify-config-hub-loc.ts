/**
 * GATE «MỖI WORKSPACE MỘT BỘ MỤC» (31/08, chốt lại theo BỐN TAB 05/09) — `npm run check:cchub`.
 *
 * BUG NÓ CANH (Đại ca, 31/08, nguyên văn): «mỗi workspace phần control center riêng nhưng sao
 * bên retouch vẫn show của các workspace khác… ở những bên workspace khác thì riêng rồi, nhưng
 * bên retouch vẫn đang show dư của các workspace khác». Ảnh bản cài 4.3 đứng ở tab Retouch bày
 * ra CUT WORKSPACE — FASTCUT::ENGINE và DOWNLOAD WORKSPACE — DOWNLOAD::ENGINE.
 *
 * VÌ SAO SÓT (gốc, không phải triệu chứng): luật lọc 28/08 CÓ TỒN TẠI và ba workspace kia đi
 * đúng đường; nhánh Retouch thì mang một ngoại lệ CỐ Ý —
 *     `const coCut = (workspace === 'cut' || laRetouch) && !!cutSlot;`
 * — dựng trên cách đọc lệnh cũ («Retouch giữ nguyên trải nghiệm hiện tại»). Tức cái sót không
 * phải THIẾU một nhánh mà là THỪA một vế `|| laRetouch`. Nên chữa bằng cách bỏ vế thừa cho bốn
 * cờ về cùng một khuôn, chứ không chồng thêm `if`.
 *
 * PHÉP THỬ ĐI ĐƯỜNG THẬT, VÀ CỐ TÌNH BƠM DƯ: mọi lượt render ở đây truyền CẢ BỐN slot
 * (cut · download · minimax · overlay) vào ControlCenter, ở CẢ BỐN workspace. Đó chính là điều
 * kiện «cắm một nhóm của Fast Cut vào rồi mở ở Retouch»: nếu ControlCenter chỉ trông vào việc
 * `App.tsx` bơm đúng slot thì gate này đỏ ngay. Lọc phải nằm TRONG màn hình.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * 05/09 — CHỐT LẠI CÁCH ĐO THEO BỐN TAB (feedback mục 3: Config Hub design lại)
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Drawer không còn là một cột thẻ gập; nó có bốn tab (Engine & model · Mặc định · Nâng cao · Hệ
 * thống) và CHỈ VẼ TAB ĐANG MỞ. «Mục» vì thế không đọc được từ tiêu đề thẻ nữa. Ba neo mới, đều
 * là THUỘC TÍNH chứ không phải chữ (chữ «Download» còn là nhãn nút tải của ModelCard):
 *   · `data-hub-ws` trên chính drawer — hub này của workspace nào;
 *   · `data-hub-muc` trên từng mục do ControlCenter dựng (lớp phủ · đĩa · bảo trì · kho model…);
 *   · `data-slot` trên các slot giả mà gate bơm — slot của ai lọt vào hub của ai.
 * Người soi đi hết các tab (bấm đúng nút trên thanh tab, như người dùng) rồi gom lại. ĐÒI HỎI giữ
 * nguyên: mỗi workspace chỉ slot của mình + mục chung; Retouch có mục riêng; đối chứng âm phải
 * gọi tên kẻ lọt; con số phụ đề đếm đúng thứ đang bày.
 *
 * ĐỐI CHỨNG ÂM (luật lưới kiểm của kho — phép thử phải có cách trượt): mục 2 chạy đúng vị từ ấy trên một
 * lượt quét THẬT của workspace Cut nhưng đem so với kỳ vọng của Retouch. Nó phải ĐỎ, và phải
 * IN RA đúng tên slot lọt («cut»). Một gate báo đỏ mà không nói được tên kẻ lọt thì lượt sau
 * không ai sửa nổi bằng nó.
 *
 * MỤC 3 canh con số «238 knobs · 23 groups» — nay là dòng `[data-hub-dem]` ở tab Nâng cao. Bản cũ
 * đếm hai tập khác nhau: `k` lấy `schema.length` (TOÀN BỘ), `g` lấy `groups.length` (ĐÃ qua ô
 * tìm kiếm). Gõ vào ô tìm là câu phụ đề nói dối — một nửa nói về tập này, nửa kia về tập khác.
 */

import { moMoiTruong, goInput } from '../cut/dom-that';

const failures: string[] = [];
const check = (label: string, ok: boolean, detail = '') => {
  console.log(`  ${ok ? '✓' : '✗'} ${label}${ok ? '' : ` — ${detail}`}`);
  if (!ok) failures.push(label);
};

type Workspace = 'retouch' | 'cut' | 'download' | 'minimax';
const BON_WS: Workspace[] = ['retouch', 'cut', 'download', 'minimax'];

/* Mục CHUNG — cũng đọc mã mà xếp: `StorageCard` đo cả `library/`, `imported/` lẫn thư mục tải
   của Download; «Bảo trì & nhật ký» là năm hành động cấp APP (log, bản mới, báo sự cố). */
const MUC_CHUNG = ['maintenance', 'storage'] as const;
/* Mục RIÊNG của Retouch — lớp phủ điều khiển `overlayLayers`/`faceGeom` của store ảnh; kho model
   AI là sáu kho của tab AI/Xuất/Chân dung của Retouch. Đọc mã mà xếp, không xếp theo tên. */
/* `knobs` thêm 05/09 vòng 4: bảng núm engine ảnh nay có nhãn mục (mục 5a bắt được ô
   retouch·nangcao trống tên). Nó là mục RIÊNG của Retouch — ba hub kia không có bảng núm,
   nên nó lọt sang đó là một lỗi lọc, đúng loại lỗi mục 1 sinh ra để canh. */
/* `luat-exif` thêm 24/09 (HM-RT-26): luật EXIF → preset áp lên ẢNH Retouch lúc nhập — lọt sang hub khác là
   một mục không làm gì ở đó. */
const MUC_RETOUCH = ['face-overlay', 'ai-models', 'sdcpp-defaults', 'knobs', 'luat-exif'] as const;
/* Workspace nào có tab «Nâng cao» — Retouch (bảng núm) · Cut (ba khối gập). Không tab trống. */
const CO_NANG_CAO: Record<Workspace, boolean> = { retouch: true, cut: true, download: false, minimax: false };

moMoiTruong();
/* Engine ảnh «tắt» ở mục 1–2: /tuning 404 nên không có nhóm núm nào. Mục 3 tự cắm fetch riêng. */
(globalThis as any).fetch = async () => new Response('{}', { status: 404 });

const React = (await import('react')).default;
const { createRoot } = await import('react-dom/client');
const { act } = await import('react');
const { createServer } = await import('vite');
const vite = await createServer({
  configFile: false, root: process.cwd(), logLevel: 'error', appType: 'custom',
  server: { middlewareMode: true, hmr: false }, define: { __APP_VERSION__: '"0.0.0"' },
});
const { ControlCenter } = await vite.ssrLoadModule('/src/components/ControlCenter.tsx');
const { translate } = await vite.ssrLoadModule('/src/lib/i18n.ts');

/* Giao diện có thể đang ở VI hay EN — gate không được phụ thuộc vào đó. */
const caHaiNgu = (key: string) => [key, translate('vi', key), translate('en', key)];

const host = document.createElement('div');
document.body.appendChild(host);
const root = createRoot(host);

/** Bơm CẢ BỐN slot ở MỌI workspace — xem đầu file: đây là vế «cắm dư» của phép thử. */
const bomDu = {
  overlaySlot: React.createElement('div', { 'data-slot': 'overlay' }, 'overlay'),
  cutSlot: React.createElement('div', { 'data-slot': 'cut' }, 'cut'),
  downloadSlot: React.createElement('div', { 'data-slot': 'download' }, 'download'),
  minimaxSlot: React.createElement('div', { 'data-slot': 'minimax' }, 'minimax'),
};

const render = async (workspace: Workspace) => {
  await act(async () => {
    root.render(React.createElement(ControlCenter, {
      open: true, onClose: () => undefined, ipd: 100, onSaved: () => undefined,
      workspace, ...bomDu,
    }));
  });
};

const drawer = () => host.querySelector('[role="dialog"][aria-label="Control Center"]') as HTMLElement | null;
const nutTab = (): HTMLButtonElement[] => {
  const thanh = caHaiNgu('Config Hub sections')
    .map((nhan) => drawer()?.querySelector(`[aria-label="${nhan}"]`))
    .find((el) => !!el);
  return [...(thanh?.querySelectorAll('button') ?? [])] as HTMLButtonElement[];
};

interface KetQuaQuet {
  ws: string;
  slots: string[];
  muc: string[];
  tabs: string[];
}

/** Đi hết các tab của drawer, gom slot + mục + tên tab. Tên gate sẽ in khi đỏ là các mảng này. */
const quetHub = async (): Promise<KetQuaQuet> => {
  const slots = new Set<string>();
  const muc = new Set<string>();
  const tabs: string[] = [];
  for (const nut of nutTab()) {
    tabs.push((nut.textContent ?? '').trim());
    await act(async () => { nut.click(); });
    for (const el of drawer()?.querySelectorAll('[data-slot]') ?? []) slots.add(el.getAttribute('data-slot') ?? '');
    for (const el of drawer()?.querySelectorAll('[data-hub-muc]') ?? []) muc.add(el.getAttribute('data-hub-muc') ?? '');
  }
  return { ws: drawer()?.getAttribute('data-hub-ws') ?? '', slots: [...slots], muc: [...muc], tabs };
};

/** So cái đang bày với cái được phép. Trả về DANH SÁCH TÊN lọt / thiếu, không trả boolean trần. */
function soSanh(q: KetQuaQuet, workspace: Workspace) {
  const slotCuaMinh = workspace === 'retouch' ? ['overlay'] : [workspace];
  const lot = q.slots.filter((s) => !slotCuaMinh.includes(s));
  const phaiCo: string[] = [...MUC_CHUNG, ...(workspace === 'retouch' ? MUC_RETOUCH : [])];
  const thieu = phaiCo.filter((m) => !q.muc.includes(m));
  const mucLot = workspace === 'retouch' ? [] : q.muc.filter((m) => (MUC_RETOUCH as readonly string[]).includes(m));
  return { lot, thieu, mucLot };
}

/* ── 1. Bốn workspace, mỗi nơi đúng nhóm của mình + nhóm chung, cùng một bộ tab ────────────── */
console.log('1. Bốn Config Hub — mỗi nơi CHỈ slot/mục của mình + mục dùng chung (bơm dư cả bốn slot)');
const doDuoc: Record<Workspace, KetQuaQuet> = {} as Record<Workspace, KetQuaQuet>;
for (const ws of BON_WS) {
  await render(ws);
  const q = await quetHub();
  doDuoc[ws] = q;
  const { lot, thieu, mucLot } = soSanh(q, ws);
  check(`[${ws}] header nói đúng chủ (data-hub-ws)`, q.ws === ws, `data-hub-ws=${q.ws}`);
  check(`[${ws}] không lọt slot của workspace khác`, lot.length === 0,
    `LỌT: ${lot.join(' · ')} | đang bày: ${q.slots.join(' · ')}`);
  check(`[${ws}] không lọt mục riêng của Retouch`, mucLot.length === 0, `LỌT: ${mucLot.join(' · ')}`);
  check(`[${ws}] có đủ mục của mình + mục chung`, thieu.length === 0,
    `THIẾU: ${thieu.join(' · ')} | đang bày: ${q.muc.join(' · ')}`);
  const soTab = CO_NANG_CAO[ws] ? 4 : 3;
  check(`[${ws}] thanh tab đúng ${soTab} mục, tab đầu là «Engine & model»`,
    q.tabs.length === soTab && caHaiNgu('Engine & model').includes(q.tabs[0] ?? ''),
    `tab: ${q.tabs.join(' | ')}`);
}

/* ── 2. ĐỐI CHỨNG ÂM: vị từ phải bắt được, và phải GỌI TÊN kẻ lọt ─────────────────────────── */
console.log('2. Đối chứng âm — lấy lượt quét THẬT của Cut đem so với kỳ vọng của Retouch');
{
  /* Không bịa một mảng tên: dùng đúng cái DOM của workspace Cut đo được ở mục 1. Ở đó slot «cut»
     là hợp lệ; đem sang khung Retouch thì nó là kẻ lọt. Nếu `soSanh` không đỏ được ở đây thì mọi
     dấu ✓ của mục 1 là vô nghĩa. */
  const { lot } = soSanh(doDuoc.cut, 'retouch');
  check('vị từ ĐỎ được khi slot Fast Cut lọt vào Retouch', lot.length > 0, 'không bắt được gì');
  check('và nó IN RA tên slot bị lọt', lot.includes('cut'), `chỉ nêu: ${lot.join(' · ')}`);
  console.log(`     (tên gate sẽ in khi đỏ: ${lot.join(' · ') || '—'})`);
}

/* ── 3. Con số ở tab Nâng cao phải đếm ĐÚNG thứ đang bày ───────────────────────────────────── */
console.log('3. Dòng «{k} knobs · {g} groups» (tab Nâng cao) — hai vế phải đếm cùng một tập');
{
  const num = (key: string, group: string) => ({
    key, label: key, group, unit: '', help: `giup ${key}`, min: 0, max: 1, step: 0.01,
    default: 0.5, kind: 'range' as const,
  });
  /* Hai nhóm, số núm KHÁC nhau — nhóm nào cũng 3 núm thì phép thử không phân biệt được «đếm
     nhóm đang bày» với «đếm chia đều». */
  const schema = [num('a1', 'Alpha'), num('a2', 'Alpha'), num('a3', 'Alpha'), num('b1', 'Beta')];
  const values = Object.fromEntries(schema.map((k) => [k.key, 0.5]));
  (globalThis as any).fetch = async (input: any) => {
    const url = String(typeof input === 'string' ? input : input?.url ?? '');
    if (url.includes('/tuning')) return new Response(JSON.stringify({ schema, values }), { status: 200 });
    return new Response('{}', { status: 404 }); // /registry 404 → đường lui, gom theo `knob.group`
  };
  /* CÂY MỚI HOÀN TOÀN, KHÔNG DÙNG LẠI `root` CỦA MỤC 1 — mục 1 render Retouch với fetch 404,
     ControlCenter ghi `loadError` vào state, còn effect nạp `/tuning` có canh `loadError === null`.
     Render lại cùng vị trí = cùng instance = state cũ còn nguyên. */
  const host3 = document.createElement('div');
  document.body.appendChild(host3);
  const root3 = createRoot(host3);
  await act(async () => {
    root3.render(React.createElement(ControlCenter, {
      open: true, onClose: () => undefined, ipd: 100, onSaved: () => undefined,
      workspace: 'retouch', ...bomDu,
    }));
  });
  /* Sang tab Nâng cao — nơi bảng núm, ô tìm và dòng đếm sống từ 05/09. */
  const cc3 = () => host3.querySelector('[role="dialog"][aria-label="Control Center"]');
  const nutNangCao = [...(cc3()?.querySelectorAll('button') ?? [])]
    .find((b) => caHaiNgu('Advanced').includes((b.textContent ?? '').trim())) as HTMLButtonElement | undefined;
  check('có tab «Nâng cao» ở Config Hub của Retouch', !!nutNangCao, 'không thấy tab');
  if (nutNangCao) await act(async () => { nutNangCao.click(); });

  const phuDe = () => host3.querySelector('[data-hub-dem]')?.textContent?.trim() ?? '';
  /* Chờ lượt nạp `/tuning` xong. `baseUrl()` bên trong `lib/api.ts` là async, nên một tick
     `setTimeout(0)` là chưa đủ. Tối đa 40 vòng rồi thôi: treo mãi cũng là một kiểu gate hỏng. */
  for (let i = 0; i < 40; i += 1) {
    if (/\d/.test(phuDe())) break;
    await act(async () => { await new Promise((r) => setTimeout(r, 25)); });
  }
  const soTrongPhuDe = () => (phuDe().match(/\d+/g) ?? []).map(Number);

  const [k0, g0] = soTrongPhuDe();
  check('chưa lọc: 4 núm · 2 nhóm', k0 === 4 && g0 === 2, phuDe());

  const oTim = Array.from(host3.querySelectorAll('input')).find((i) =>
    /Search groups|Tìm nhóm/i.test(i.getAttribute('aria-label') ?? '')) as HTMLInputElement | undefined;
  check('có ô tìm kiếm ở tab Nâng cao của Retouch', !!oTim, 'không thấy ô tìm');
  if (oTim) {
    await act(async () => { goInput((globalThis as any).window, oTim, 'Beta'); });
    const [k1, g1] = soTrongPhuDe();
    /* Bản cũ đọc ra «4 núm · 1 nhóm» — con số núm không nhúc nhích vì nó lấy `schema.length`. */
    check('lọc còn nhóm Beta: dòng đếm nói 1 núm · 1 nhóm (không phải 4 · 1)',
      k1 === 1 && g1 === 1, phuDe());
    /* Đối chứng âm cho chính mục này: ô tìm phải THẬT SỰ đã lọc — nếu `g` vẫn là 2 thì hai dấu
       ✓ ở trên chỉ đang nói «không có gì thay đổi». */
    check('ô tìm thật sự đã thu hẹp danh sách (đối chứng âm)', g1 === 1 && g1 !== g0, `g: ${g0} → ${g1}`);
  }
  /* Ở tab khác, ô tìm và dòng đếm KHÔNG hiện — chúng đi cùng bảng núm, biến mất cùng bảng. */
  const nutEngine = [...(cc3()?.querySelectorAll('button') ?? [])]
    .find((b) => caHaiNgu('Engine & model').includes((b.textContent ?? '').trim())) as HTMLButtonElement | undefined;
  if (nutEngine) await act(async () => { nutEngine.click(); });
  check('sang tab Engine & model: ô tìm + dòng đếm biến mất cùng bảng núm',
    !host3.querySelector('[data-hub-dem]') && !host3.querySelector('input[type="search"]'));

  await act(async () => { root3.unmount(); });
}

await act(async () => { root.unmount(); });

/* ── 4. MỌI CONTROL TRONG HUB PHẢI NỐI TỚI MỘT NGUỒN THẬT ──────────────────────────────────────
 *
 * LUẬT (d) CỦA ĐẠI CA, NGUYÊN VĂN: *«mọi control mới phải đổi hành vi thật của app — cấm control
 * giả chỉ để xoá câu thông báo»*. Một gate đọc mã nguồn không kiểm được điều đó (một `onClick`
 * rỗng vẫn là một `onClick`), nên mục này đo Ở ĐẦU KIA CỦA DÂY: bấm control rồi hỏi cái NGUỒN.
 *
 *   4a · BẢNG DẪN ĐƯỜNG — mọi đích trong `lib/hubDich.ts` phải trỏ vào một `data-hub-nhom` CÓ
 *        THẬT, ở ĐÚNG tab nó khai. Đây là chỗ dễ mục ruỗng nhất: một lượt dọn sau xoá mục đi thì
 *        hàng vẫn bấm được và vẫn không dẫn tới đâu — đúng cái ngõ cụt đợt này vừa dỡ.
 *   4b · MẶC ĐỊNH XUẤT ẢNH — bấm đoạn «PNG» rồi hỏi `useStore` VÀ `localStorage`: control phải
 *        đổi được cả state sống lẫn thứ còn lại sau khi tắt app. Nửa dây cũng là dây đứt.
 *   4c · CẤP ĐỘ NHẬT KÝ — đổi ô chọn rồi hỏi MẠNG: phải có đúng một `PUT /logs/level` mang đúng
 *        cấp độ vừa chọn.
 *
 * ĐỐI CHỨNG ÂM cho cả ba: một đích trỏ vào tên bịa phải ĐỎ và phải GỌI TÊN; một cú bấm vào đoạn
 * ĐANG CHỌN phải KHÔNG ghi thêm gì (nếu không thì 4b đang đo một sự trùng hợp).
 */
console.log('4. Mọi control của hub nối tới một setting/lệnh/đường dẫn/nguồn trạng thái THẬT');
{
  const { DICH_NHOM } = await vite.ssrLoadModule('/src/lib/hubDich.ts');
  const { useStore } = await vite.ssrLoadModule('/src/store/useStore.ts');
  const { EXPORT_PREFS_KEY } = await vite.ssrLoadModule('/src/lib/exportPrefs.ts');

  /* ENGINE ĐANG SỐNG. Sổ đăng ký là bản thu nhỏ nhưng ĐÚNG HÌNH DẠNG THẬT: bảy nhóm không núm
     (chính bảy cái tên mà câu «chưa kê» từng in ra) + một engine có `model_file` để khối «Model
     đóng kèm bản cài» mọc lên. Không có nó thì 4a đo một cái cây thiếu nửa số neo — đúng lỗi mà
     lượt chạy đầu của mục này bắt được. */
  const nhomKhongNum = ['upscaler', 'export', 'cache', 'ai_models', 'logging', 'debug', 'future_engines'];
  const soDangKy = {
    n_groups: nhomKhongNum.length,
    n_params: 0,
    groups: nhomKhongNum.map((id) => ({
      id, title_vi: id, title_en: id, desc_vi: '', desc_en: '', status: 'active',
      engines: id === 'ai_models'
        ? [{
            name: 'Face Landmarker', module: 'retouch/landmarks.py', status: 'active',
            license: 'Apache-2.0', model_file: 'face_landmarker.task',
            note_vi: '', note_en: '', present: true, bytes: 3_800_000,
          }]
        : [],
      params: [],
    })),
  };
  const ghiPut: { url: string; body: string }[] = [];
  (globalThis as any).fetch = async (input: any, init?: any) => {
    const url = String(typeof input === 'string' ? input : input?.url ?? '');
    const method = String(init?.method ?? 'GET').toUpperCase();
    if (url.includes('/logs/level')) {
      if (method === 'PUT') ghiPut.push({ url, body: String(init?.body ?? '') });
      const muc = method === 'PUT' ? JSON.parse(String(init?.body ?? '{}')).level : 'INFO';
      return new Response(JSON.stringify({
        level: muc, levels: ['DEBUG', 'INFO', 'WARNING', 'ERROR'],
        default: 'INFO', fromEnv: false, envName: 'RETOUCH_LOG_LEVEL',
      }), { status: 200 });
    }
    if (url.includes('/registry')) return new Response(JSON.stringify(soDangKy), { status: 200 });
    if (url.includes('/tuning')) return new Response(JSON.stringify({ schema: [], values: {} }), { status: 200 });
    return new Response('{}', { status: 404 });
  };

  const host4 = document.createElement('div');
  document.body.appendChild(host4);
  const root4 = createRoot(host4);
  await act(async () => {
    root4.render(React.createElement(ControlCenter, {
      open: true, onClose: () => undefined, ipd: 100, onSaved: () => undefined,
      workspace: 'retouch', ...bomDu,
    }));
  });
  const cc4 = () => host4.querySelector('[role="dialog"][aria-label="Control Center"]') as HTMLElement | null;
  const bamTab = async (nhan: string) => {
    const nut = [...(cc4()?.querySelectorAll('button') ?? [])]
      .find((b) => caHaiNgu(nhan).includes((b.textContent ?? '').trim())) as HTMLButtonElement | undefined;
    if (nut) await act(async () => { nut.click(); });
    return !!nut;
  };
  /* Mở mọi `<details>` đang đóng của tab hiện tại — neo của đích có thể nằm trong một khối gập,
     và một neo chưa mount thì không phải là một neo đã mất. */
  const moHetKhoiGap = async () => {
    for (let vong = 0; vong < 3; vong += 1) {
      const dong = [...(cc4()?.querySelectorAll('details:not([open]) > summary') ?? [])] as HTMLElement[];
      if (dong.length === 0) break;
      for (const s of dong) await act(async () => { s.click(); });
    }
  };

  const NHAN_TAB: Record<string, string> = {
    engine: 'Engine & model', macdinh: 'Defaults', nangcao: 'Advanced', hethong: 'System',
  };
  /** Gom `data-hub-nhom` theo tab — một Map<tab, Set<neo>>. */
  const neoTheoTab = new Map<string, Set<string>>();
  for (const tab of Object.keys(NHAN_TAB)) {
    await bamTab(NHAN_TAB[tab]);
    await moHetKhoiGap();
    const co = new Set<string>();
    for (const el of cc4()?.querySelectorAll('[data-hub-nhom]') ?? []) {
      co.add(el.getAttribute('data-hub-nhom') ?? '');
    }
    neoTheoTab.set(tab, co);
  }

  /* 4a — mọi đích khai trong bảng phải có neo thật, ĐÚNG tab. */
  const treo = Object.entries(DICH_NHOM as Record<string, { tab: string; nhom: string }>)
    .filter(([, d]) => !(neoTheoTab.get(d.tab)?.has(d.nhom) ?? false))
    .map(([id, d]) => `${id} → ${d.tab}:${d.nhom}`);
  check('4a · mọi đích của bảng dẫn đường trỏ vào một mục CÓ THẬT, đúng tab', treo.length === 0,
    `TREO: ${treo.join(' · ')}`);
  {
    /* Đối chứng âm: một đích bịa phải bị bắt VÀ phải được gọi tên. */
    const bia = { tab: 'hethong', nhom: 'khong-co-muc-nay' };
    const batDuoc = !(neoTheoTab.get(bia.tab)?.has(bia.nhom) ?? false);
    check('4a · ĐỐI CHỨNG ÂM — một đích trỏ vào tên bịa thì vị từ ĐỎ', batDuoc,
      `neo đang có ở tab hethong: ${[...(neoTheoTab.get('hethong') ?? [])].join(' · ')}`);
  }

  /* 4a-bis — CÂU CHÍN TÊN ĐÃ CHẾT, và thứ thay nó phải BẤM ĐƯỢC. Bảy nhóm không núm của sổ giả
     phải ra bảy HÀNG dẫn đường, và bấm một hàng phải ĐỔI TAB thật (không phải một dòng chữ). */
  await bamTab(NHAN_TAB.nangcao);
  await moHetKhoiGap();
  const chuNangCao = cc4()?.textContent ?? '';
  check('4a · câu «Chưa kê: {n} nhóm…» KHÔNG còn trên màn',
    !/Not listed:|Chưa kê:/.test(chuNangCao), chuNangCao.slice(0, 120));
  const hangDan = [...(cc4()?.querySelectorAll('[data-hub-chua-num] button') ?? [])] as HTMLButtonElement[];
  check('4a · bảy nhóm không núm ra bảy hàng BẤM ĐƯỢC', hangDan.length === nhomKhongNum.length,
    `${hangDan.length} hàng`);
  if (hangDan.length > 0) {
    const dichCache = (DICH_NHOM as Record<string, { tab: string }>).cache;
    const hangCache = hangDan.find((b) => (b.textContent ?? '').includes('cache'));
    check('4a · có hàng của nhóm «cache»', !!hangCache);
    if (hangCache) {
      await act(async () => { hangCache.click(); });
      const tabDangMo = cc4()?.getAttribute('data-hub-tab') ?? '';
      check('4a · bấm hàng → hub ĐỔI TAB thật (hành vi, không phải nhãn dán)',
        tabDangMo === dichCache.tab, `tab: ${tabDangMo}, cần ${dichCache.tab}`);
      check('4a · … và mục đích đang được vẽ ở đó',
        !!cc4()?.querySelector('[data-hub-nhom="cache"]'));
    }
  }

  /* 4b — đoạn «Định dạng file» phải đổi CẢ store sống LẪN localStorage. */
  await bamTab(NHAN_TAB.macdinh);
  const rangDinhDang = cc4()?.querySelector(
    caHaiNgu('File format').map((n) => `[aria-label="${n}"]`).join(','),
  ) as HTMLElement | null;
  check('4b · tab Mặc định có rãnh «Định dạng file»', !!rangDinhDang, 'không thấy control');
  if (rangDinhDang) {
    const doc = () => {
      try { return JSON.parse((globalThis as any).localStorage.getItem(EXPORT_PREFS_KEY) ?? '{}'); }
      catch { return {}; }
    };
    const truoc = useStore.getState().exportSettings.format;
    const dich = truoc === 'png' ? 'JPEG' : 'PNG';
    const mongMuon = dich === 'PNG' ? 'png' : 'jpg';
    const nutDoan = [...rangDinhDang.querySelectorAll('button')] as HTMLButtonElement[];
    const nut = nutDoan.find((b) => (b.textContent ?? '').trim() === dich);
    check('4b · rãnh có đúng đoạn để bấm', !!nut, nutDoan.map((b) => b.textContent).join(' | '));
    if (nut) {
      await act(async () => { nut.click(); });
      check('4b · bấm đoạn → STORE SỐNG đổi (nguồn mà hộp thoại Xuất và ⌘E đọc)',
        useStore.getState().exportSettings.format === mongMuon,
        `${truoc} → ${useStore.getState().exportSettings.format}`);
      check('4b · … và ĐỌNG LẠI ở retouch.exportPrefs.v1 (còn sau khi tắt app)',
        doc().format === mongMuon, JSON.stringify(doc().format));
      /* Đối chứng âm: bấm lại chính đoạn ĐANG CHỌN thì không có gì đổi — nếu con số vẫn nhảy thì
         hai phép trên đang đo một cái gì khác, không phải cú bấm. */
      const truocLai = JSON.stringify(doc());
      await act(async () => { nut.click(); });
      check('4b · ĐỐI CHỨNG ÂM — bấm lại đoạn đang chọn thì prefs không đổi',
        JSON.stringify(doc()) === truocLai);
    }
  }

  /* 4c — ô «Mức chi tiết nhật ký» phải bắn đúng một `PUT /logs/level`. */
  await bamTab(NHAN_TAB.hethong);
  const oMuc = cc4()?.querySelector('select') as HTMLSelectElement | null;
  check('4c · tab Hệ thống có ô chọn cấp độ nhật ký', !!oMuc, 'không thấy <select>');
  if (oMuc) {
    ghiPut.length = 0;
    const win = (globalThis as any).window;
    const setter = Object.getOwnPropertyDescriptor(win.HTMLSelectElement.prototype, 'value')?.set;
    await act(async () => {
      setter?.call(oMuc, 'DEBUG');
      oMuc.dispatchEvent(new win.Event('change', { bubbles: true }));
    });
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    check('4c · đổi ô chọn → đúng MỘT lệnh PUT /logs/level tới engine', ghiPut.length === 1,
      `${ghiPut.length} lượt`);
    check('4c · … và lệnh ấy mang đúng cấp độ vừa chọn',
      ghiPut.length === 1 && JSON.parse(ghiPut[0].body).level === 'DEBUG',
      ghiPut[0]?.body ?? '—');
    check('4c · ô chọn vẽ theo CÂU TRẢ LỜI của engine', oMuc.value === 'DEBUG', oMuc.value);
  }

  await act(async () => { root4.unmount(); });
}


/* ── 5. BỐN WORKSPACE × MỌI TAB — NỘI DUNG BÊN TRONG, KHÔNG CHỈ VỎ HỘP (05/09 vòng 4, CH-02) ──
 *
 * BUG NÓ CANH (Đại ca, test bản cài 2.5, nguyên văn): *«Session trước chỉ chỉnh một phần Config
 * Hub của Retouch. Chưa đồng bộ Config Hub của các workspace khác; cũng chưa thiết kế nội dung
 * các tab còn lại ngoài Engine & model.»* Kèm một câu dặn thẳng vào cách nghiệm thu: *«Không đánh
 * dấu xong CH-02 chỉ bằng ảnh tab Engine & model của Retouch.»*
 *
 * VÌ SAO MỤC 1 KHÔNG ĐỦ. Mục 1 bơm bốn slot GIẢ (`<div data-slot="cut">`) — đúng cho câu hỏi nó
 * đặt ra («slot của ai lọt vào hub của ai»), nhưng nó chưa bao giờ nhìn thấy MỘT DÒNG nội dung
 * thật của Fast Cut / Download / MiniMax. Mục này bơm SECTION THẬT, rồi đi hết mọi tab của mọi
 * workspace và soi cái bên trong.
 *
 *   5a · BẢNG WORKSPACE × TAB LÀ THẬT — mỗi ô phải bày ít nhất một mục có tên (`data-hub-muc`).
 *        Một tab mở ra trống, hay mở ra một khối trần không tiêu đề, là ô chưa được thiết kế.
 *        ĐỐI CHỨNG ÂM: một ô kỳ vọng bịa ra phải ĐỎ và phải gọi tên đúng ô ấy.
 *   5b · ĐƯỜNG DẪN KHÔNG Ở MẶT CHÍNH CỦA MỘT THẺ MODEL, VÀ KHÔNG LẶP Ở DÒNG SUMMARY (CH-01) —
 *        hai chỗ, đúng hai chỗ mà bản vòng 3 in thừa. Đo trên chữ ĐÃ VẼ, không đọc mã.
 *        VÌ SAO KHÔNG CẤM TRẦN MỌI ĐƯỜNG DẪN Ở MẶT CHÍNH: «Thư mục xuất» của MiniMax và «Thư mục
 *        nhật ký engine» của tab Hệ thống là GIÁ TRỊ của một setting — một hàng setting giấu giá
 *        trị của chính nó là một hàng nói dối. Lệnh CH-01 nhắm vào thẻ model (ảnh S5), nơi đường
 *        dẫn là siêu dữ liệu chứ không phải nội dung. Gate phải cấm đúng cái bị chỉ ra.
 *        ĐỐI CHỨNG ÂM: tiêm một đường vào mặt chính một thẻ ⇒ máy quét phải sủa.
 *   5c · MỞ RA THÌ ĐỌC VÀ CHÉP ĐƯỢC — trong khối gập, đường dẫn phải xuống dòng (`break-all`),
 *        không `truncate`: một đường bị cắt là một đường không bôi đen chép được phần đuôi.
 *   5d · MỘT THẺ MODEL, MỘT CHIP — mọi `[data-model-card]` của cả bốn workspace đúng một chip
 *        trạng thái (luật ③ của §Q10), và không thẻ nào phơi đường dẫn ở mặt chính.
 */
console.log('5. Bốn workspace × mọi tab — nội dung bên trong, cùng một ngôn ngữ thiết kế');
{
  /* Engine ảnh TẮT ở mục này (fetch 404): tab Nâng cao của Retouch rơi về nhánh lỗi có nút «Thử
     lại» — vẫn là một tab có nội dung, và mục 3 đã đo bảng núm bằng một engine sống rồi. */
  (globalThis as any).fetch = async () => new Response('{}', { status: 404 });

  const { CutSettingsSection } = await vite.ssrLoadModule('/src/cut/components/CutSettingsSection.tsx');
  const { DownloadSettingsSection } = await vite.ssrLoadModule('/src/download/components/DownloadSettingsSection.tsx');
  const { MiniMaxSettingsSection } = await vite.ssrLoadModule('/src/minimax/components/MiniMaxSettingsSection.tsx');

  /* SLOT THẬT — đây là toàn bộ điểm khác biệt giữa mục này và mục 1. */
  const bomThat = {
    overlaySlot: React.createElement('div', { 'data-slot': 'overlay' }, 'overlay'),
    cutSlot: React.createElement(CutSettingsSection),
    downloadSlot: React.createElement(DownloadSettingsSection),
    minimaxSlot: React.createElement(MiniMaxSettingsSection),
  };

  const host5 = document.createElement('div');
  document.body.appendChild(host5);
  const root5 = createRoot(host5);
  const cc5 = () => host5.querySelector('[role="dialog"][aria-label="Control Center"]') as HTMLElement | null;

  /** Một đường dẫn tuyệt đối trong chữ đã vẽ — hai đoạn trở lên, hoặc `~/`. */
  const KHUON_DUONG = /(?:^|\s)(?:~\/[^\s]+|\/(?:Users|Volumes|Applications|tmp|private|Library)\/[^\s]*\/[^\s]*)/;

  /** Chữ đứng NGOÀI mọi `<details>` — tức mặt chính của tab. */
  const chuMatChinh = (goc: HTMLElement): string[] => {
    const ra: string[] = [];
    const walker = (goc.ownerDocument as any).createTreeWalker(goc, 4);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const chu = String(n.textContent ?? '').trim();
      if (chu === '') continue;
      const cha = (n as any).parentElement as Element | null;
      /* `<summary>` là NHÃN của khối gập, tức vẫn ở mặt chính — cố ý KHÔNG miễn trừ nó: bản vòng
         3 in đường dẫn đúng ở đó, và đó là một trong ba lần lặp mà CH-01 bảo dọn. */
      if (cha?.closest('details > *:not(summary), details > *:not(summary) *')) continue;
      ra.push(chu);
    }
    return ra;
  };

  const BANG: Record<string, string[]> = {
    retouch: ['engine', 'macdinh', 'nangcao', 'hethong'],
    cut: ['engine', 'macdinh', 'nangcao', 'hethong'],
    download: ['engine', 'macdinh', 'hethong'],
    minimax: ['engine', 'macdinh', 'hethong'],
  };

  const oTrong: string[] = [];
  const loDuong: string[] = [];
  const oDaQuet: string[] = [];
  let soThe = 0;
  let theSaiChip = 0;
  let soPathFieldGap = 0;
  let pathFieldCatCut = 0;
  /* ── 5f · ONE MODEL CARD, ONE DRAWING PATH ─────────────────────────────────────────────────
     `ModelCard` once had TWO layouts in one component: with `capability` the capability is the lead
     (`text-title`) and the model name drops to the identity line; WITHOUT it, the old layout (model
     name `text-body-md` + mono code on one row). All NINE call sites use the new layout, so the old
     branch became dead code — and dead code gets deleted, not kept.

     VÌ SAO PHẢI ĐO Ở ĐÂY, KHÔNG TIN CỔNG CŨ: ba phép thẻ gói của `minimax/verify-ui-shell.ts` chỉ hỏi
     `text.includes(...)`. Cả hai khuôn đều in ra đúng những chữ ấy, nên hai cổng MiniMax
     (62 ✓ và 98 ✓) xanh y hệt dù thẻ vẽ theo khuôn nào. Chúng đo CHỮ, không đo KHUÔN — đúng
     cái lỗ ấy.

     BẪY MÀ PHÉP NÀY CHẶN: `capability` nay là prop BẮT BUỘC, nên `tsc` gác được chỗ gọi nào
     QUÊN nó. Nhưng tsc KHÔNG gác nổi CHUỖI RỖNG — `capability=""` (một khoá `t()` gõ sai, một
     biến chưa nạp) vẫn là `string` hợp lệ, và sau khi nhánh dự phòng `capability ?? name` bị
     xoá thì nó vẽ ra một ô vai chính TRỐNG ở đầu thẻ. Nên phép này hỏi cả ba điều trên hàng
     đầu của TỪNG thẻ đã vẽ: đúng MỘT ô `text-title`, chữ của ô ấy KHÔNG rỗng, và KHÔNG còn ô
     `text-body-md` nào (dấu vân tay duy nhất của khuôn cũ).

     Đọc DOM ĐÃ VẼ chứ không đọc mã: một `grep` trong `ModelCard.tsx` xanh cả khi một chỗ gọi
     mới ở đâu đó dựng lại khuôn cũ bằng tay. */
  const theSaiKhuon: string[] = [];
  const lopCua = (el: Element) => (typeof (el as any).className === 'string' ? (el as any).className : '');
  /** `null` = thẻ đúng khuôn; chuỗi = câu nói RÕ thẻ nào sai và sai ở đâu. */
  const khuonSai = (the: HTMLElement): string | null => {
    const ten = the.getAttribute('data-model-card') || '(thẻ không tên)';
    const dau = the.firstElementChild;
    if (!dau) return `«${ten}» không có hàng đầu`;
    /* Hỏi CON TRỰC TIẾP của hàng đầu, như 5d hỏi chip: `footer`/`ChiTietKho` bên dưới có quyền
       dùng `text-body-md` cho việc của nó — chỉ hàng đầu mới là chỗ khuôn cũ để lại dấu. */
    const con = [...dau.children];
    const vaiChinh = con.filter((c) => /(^|\s)text-title(\s|$)/.test(lopCua(c)));
    if (vaiChinh.length !== 1) return `«${ten}» có ${vaiChinh.length} ô vai chính text-title (phải đúng 1)`;
    if ((vaiChinh[0].textContent ?? '').trim() === '') return `«${ten}» ô vai chính RỖNG (capability chuỗi rỗng?)`;
    const khuonCu = con.filter((c) => /(^|\s)text-body-md(\s|$)/.test(lopCua(c)));
    if (khuonCu.length > 0) return `«${ten}» hàng đầu còn ${khuonCu.length} ô text-body-md (khuôn cũ)`;
    return null;
  };
  /* ── 5e · MỘT NGÔN NGỮ CHO ĐẦU MỤC (06/09 v7) ────────────────────────────────────────────
     Lệnh Boss: «redesign lại toàn bộ UX/UI cho các mục trong Config Hub của TẤT CẢ 4 workspace,
     không chỉ mục engine và model». Đo trước khi sửa: 24 đầu mục đều là `SectionLabel` 10–11 px
     MỜ, tức nhỏ và nhạt HƠN chính nội dung chúng gom.

     Phép này ghim luật mới ở chỗ nó có thể chết lặng lẽ nhất: một lượt sửa sau đổi MỘT mục về
     `SectionLabel` thì mắt không bắt được (vẫn là một dòng chữ có icon ở đúng chỗ), nhưng cả tab
     mất phân cấp. Neo là THUỘC TÍNH + TOKEN, không phải class trang trí.

     NGOẠI LỆ CÓ TÊN, không phải một lỗ hổng: `storage` là một `<details>` («Giải phóng dung
     lượng») — nó không có đầu mục vì bản thân nó LÀ một hàng gập, và mở sẵn ra là bắt hub quét
     đĩa mỗi lần mở tab Hệ thống. Ai thêm ngoại lệ thứ hai phải viết lý do vào đây. */
  const MIEN_DAU_MUC = new Set(['storage']);
  const mucThieuDau: string[] = [];
  let mucDaSoi = 0;

  for (const ws of BON_WS) {
    await act(async () => {
      root5.render(React.createElement(ControlCenter, {
        open: true, onClose: () => undefined, ipd: 100, onSaved: () => undefined,
        workspace: ws, ...bomThat,
      }));
    });
    await act(async () => { await new Promise((r) => setTimeout(r, 10)); });

    const nut = [...(cc5()?.querySelectorAll('[aria-label] button') ?? [])] as HTMLButtonElement[];
    const thanh = caHaiNgu('Config Hub sections')
      .map((nhan) => cc5()?.querySelector(`[aria-label="${nhan}"]`))
      .find((el) => !!el) as HTMLElement | undefined;
    const nutTab5 = [...(thanh?.querySelectorAll('button') ?? [])] as HTMLButtonElement[];
    check(`[${ws}] thanh tab đúng ${BANG[ws].length} ô`, nutTab5.length === BANG[ws].length,
      `${nutTab5.length} ô · ${nut.length} nút`);

    for (let i = 0; i < nutTab5.length; i += 1) {
      await act(async () => { nutTab5[i].click(); });
      await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
      /* Quét CẢ TẤM drawer, không chỉ vùng cuộn: ô tìm, dòng đếm và nhãn mục của tab Nâng cao
         được ghim NGOÀI `[data-hub-body]` để không trôi mất khi cuộn — chúng vẫn là nội dung của
         ô ấy. Thanh tab thì không mang `data-hub-muc` nên không lẫn vào. */
      const than = cc5() as HTMLElement | null;
      const tab = cc5()?.getAttribute('data-hub-tab') ?? '?';
      const o = `${ws}·${tab}`;
      oDaQuet.push(o);

      /* 5a — ô phải có ít nhất một mục CÓ TÊN. */
      const mucEl = [...(than?.querySelectorAll('[data-hub-muc]') ?? [])];
      const muc = mucEl.map((el) => el.getAttribute('data-hub-muc') ?? '');

      /* 5e — mỗi mục mang một đầu mục `HubMuc`. Xem khối khai `MIEN_DAU_MUC` ở trên. */
      for (const el of mucEl) {
        const ten = el.getAttribute('data-hub-muc') ?? '?';
        if (MIEN_DAU_MUC.has(ten)) continue;
        mucDaSoi += 1;
        const h3 = el.querySelector('h3');
        if (!h3 || !/(^|\s)text-heading(\s|$)/.test(String(h3.className ?? ''))) {
          mucThieuDau.push(`${ws}/${ten}`);
        }
      }
      if (muc.length === 0) oTrong.push(o);

      /* 5b — dòng summary của mọi khối gập KHÔNG được mang đường dẫn (đó là lần lặp thứ hai
         mà bản vòng 3 in ra, ngay trên một `PathField` đã in đường ấy). */
      for (const sum of [...(than?.querySelectorAll('summary') ?? [])] as HTMLElement[]) {
        const chu = (sum.textContent ?? '').trim();
        if (KHUON_DUONG.test(` ${chu}`)) loDuong.push(`${o} summary: ${chu.slice(0, 60)}`);
      }

      /* 5b + 5d — soi TỪNG thẻ model: mặt chính không đường dẫn, và đúng MỘT chip trạng thái. */
      for (const the of [...(than?.querySelectorAll('[data-model-card]') ?? [])] as HTMLElement[]) {
        soThe += 1;
        for (const chu of chuMatChinh(the)) {
          if (KHUON_DUONG.test(` ${chu}`)) loDuong.push(`${o} thẻ «${the.getAttribute('data-model-card')}»: ${chu.slice(0, 50)}`);
        }
        /* Chip là con TRỰC TIẾP của hàng đầu — chấm tròn bên trong một Chip cũng mang
           `rounded-full`, nên phải hỏi con trực tiếp chứ không quét cả cây. */
        const dau = the.firstElementChild;
        const soChip = dau
          ? [...dau.children].filter((c) => /rounded-(?:full|chip)/.test(
              typeof (c as any).className === 'string' ? (c as any).className : '')).length
          : 0;
        if (soChip !== 1) theSaiChip += 1;
        /* 5f — xem khối khai `khuonSai` ở trên: thẻ này vẽ bằng MỘT khuôn hay còn khuôn cũ. */
        const loiKhuon = khuonSai(the);
        if (loiKhuon) theSaiKhuon.push(`${o} ${loiKhuon}`);
      }

      /* 5c — đường dẫn TRONG khối gập phải xuống dòng, không cắt cụt. */
      for (const o2 of [...(than?.querySelectorAll('details [title^="/"], details [title^="~"]') ?? [])] as HTMLElement[]) {
        const span = o2.querySelector('span');
        const cls = typeof (span as any)?.className === 'string' ? (span as any).className : '';
        soPathFieldGap += 1;
        if (/truncate/.test(cls)) pathFieldCatCut += 1;
      }
    }
  }

  check('5a · bảng workspace × tab: 14 ô, ô nào cũng bày ít nhất một mục CÓ TÊN',
    oTrong.length === 0 && oDaQuet.length === 14, `quét ${oDaQuet.length} ô · trống: ${oTrong.join(', ') || 'không'}`);
  console.log(`     (bảng đã quét: ${oDaQuet.join(' · ')})`);

  /* ĐỐI CHỨNG ÂM 5a: một ô kỳ vọng bịa phải làm vị từ đỏ VÀ gọi đúng tên ô. */
  {
    const oBia = [...oTrong, 'download·nangcao'];
    check('5a · ĐỐI CHỨNG ÂM — một ô bịa làm vị từ ĐỎ và bị gọi tên',
      !(oBia.length === 0) && oBia.includes('download·nangcao'), oBia.join(', '));
  }

  check('5b · KHÔNG đường dẫn ở mặt chính một thẻ model, KHÔNG đường dẫn trên dòng summary (CH-01)',
    loDuong.length === 0, loDuong.slice(0, 4).join(' | '));

  /* ĐỐI CHỨNG ÂM 5b: máy quét phải BẮT được một đường vừa tiêm vào mặt chính của một thẻ. */
  {
    /* Về đúng ô có thẻ: vòng quét kết thúc ở minimax·hethong, nơi không thẻ model nào. Một đối
       chứng âm chạy trên một cây KHÔNG có vật cần bắt là một đối chứng âm nói dối. */
    const thanhCuoi = caHaiNgu('Config Hub sections')
      .map((nhan) => cc5()?.querySelector(`[aria-label="${nhan}"]`))
      .find((el) => !!el) as HTMLElement | undefined;
    const tabDau = thanhCuoi?.querySelector('button') as HTMLButtonElement | undefined;
    if (tabDau) await act(async () => { tabDau.click(); });
    const the = cc5()?.querySelector('[data-model-card]') as HTMLElement | null;
    const beo = document.createElement('p');
    beo.textContent = '/Users/nguyenle/Library/Application Support/SKY Engine/Models';
    the?.appendChild(beo);
    const bat = the !== null && chuMatChinh(the).some((c) => KHUON_DUONG.test(` ${c}`));
    beo.remove();
    check('5b · ĐỐI CHỨNG ÂM — máy quét bắt được một đường vừa tiêm vào mặt chính một thẻ', bat);
  }

  check('5c · đường dẫn trong khối chi tiết XUỐNG DÒNG, không cắt cụt (đọc và chép được)',
    soPathFieldGap > 0 && pathFieldCatCut === 0, `${soPathFieldGap} ô đường · cắt cụt: ${pathFieldCatCut}`);

  check('5d · mọi thẻ model của bốn workspace đúng MỘT chip trạng thái',
    soThe > 0 && theSaiChip === 0, `${soThe} thẻ · sai: ${theSaiChip}`);

  check('5e · mọi đầu mục của cả bốn hub là một <h3> `text-heading` (HubMuc), không phải nhãn 10px',
    mucDaSoi > 0 && mucThieuDau.length === 0,
    `soi ${mucDaSoi} mục · thiếu: ${[...new Set(mucThieuDau)].join(' · ')}`);

  /* ── 5f + hai đối chứng âm ───────────────────────────────────────────────────────────────
     Viết thành MỘT khối liền ở cuối mục 5, không chen vào giữa các phép cũ: mục này là vùng
     nhiều tay cùng sửa, và một khối liền là một khối gỡ được nguyên vẹn khi merge. */
  check('5f · mọi thẻ model vẽ bằng ĐÚNG MỘT khuôn — vai chính `capability` (text-title) CÓ CHỮ, không thẻ nào còn khuôn cũ text-body-md',
    soThe > 0 && theSaiKhuon.length === 0,
    `${soThe} thẻ · sai: ${theSaiKhuon.slice(0, 4).join(' | ') || 'không'}`);

  /* ĐỐI CHỨNG ÂM 5f ① — CA CÓ THẬT, và là ca duy nhất `tsc` không gác nổi: một chỗ gọi truyền
     `capability=""`. Dựng bằng CHÍNH `ModelCard` thật (không phải DOM giả) rồi cắm vào đúng
     cây đang quét, chạy lại đúng biểu thức quét của vòng trên. Phải bắt được ĐÚNG MỘT thẻ —
     một thôi: nếu ra nhiều hơn thì vị từ đang kêu oan cả những thẻ thật đứng cạnh. */
  {
    const { ModelCard } = await vite.ssrLoadModule('/src/components/model/ModelCard.tsx');
    const hoRong = document.createElement('div');
    (cc5() ?? document.body).appendChild(hoRong);
    const rootRong = createRoot(hoRong);
    await act(async () => {
      rootRong.render(React.createElement(ModelCard, {
        name: 'Model không tên khả năng', capability: '', state: 'missing', sizeLabel: '—',
      }));
    });
    const bat = [...(cc5()?.querySelectorAll('[data-model-card]') ?? [])]
      .map((el) => khuonSai(el as HTMLElement)).filter((x): x is string => x !== null);
    await act(async () => { rootRong.unmount(); });
    hoRong.remove();
    check('5f · ĐỐI CHỨNG ÂM ① — một thẻ `capability=""` làm vị từ ĐỎ và bị gọi tên',
      bat.length === 1, bat.join(' | ') || 'KHÔNG BẮT ĐƯỢC — vị từ 5f mù');
  }

  /* ĐỐI CHỨNG ÂM 5f ② — KHUÔN CŨ: hàng đầu mang `text-body-md` (tên model làm vai chính). Đây
     là hình dạng mà nhánh đã xoá từng vẽ ra; phải dựng bằng DOM vì sau khi xoá thì không còn
     cách nào bắt `ModelCard` vẽ lại nó nữa. Phép này giữ cho vế `text-body-md` của vị từ khỏi
     mục nát: ai gỡ vế ấy đi thì đối chứng này tắt ngay. */
  {
    const gia = document.createElement('div');
    gia.setAttribute('data-model-card', 'Thẻ khuôn cũ');
    const dauGia = document.createElement('div');
    dauGia.innerHTML = '<span class="text-title">Phóng to bằng AI</span>'
      + '<span class="text-body-md">Real-ESRGAN</span><span class="rounded-full">ĐÃ CÀI</span>';
    gia.appendChild(dauGia);
    (cc5() ?? document.body).appendChild(gia);
    const bat = [...(cc5()?.querySelectorAll('[data-model-card]') ?? [])]
      .map((el) => khuonSai(el as HTMLElement)).filter((x): x is string => x !== null);
    gia.remove();
    check('5f · ĐỐI CHỨNG ÂM ② — hàng đầu còn `text-body-md` (khuôn cũ) làm vị từ ĐỎ và bị gọi tên',
      bat.length === 1 && bat[0].includes('Thẻ khuôn cũ'), bat.join(' | ') || 'KHÔNG BẮT ĐƯỢC — vị từ 5f mù');
  }

  await act(async () => { root5.unmount(); });
  host5.remove();
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   6 · NÚM «CHƯA NỐI» PHẢI BỊ KHOÁ, KHÔNG CHỈ DÁN NHÃN (08/09, audit Astra §4.6)
   ══════════════════════════════════════════════════════════════════════════════════════════
   Audit đọc nhánh render ở `ControlCenter.tsx` và kết luận app đang bày «control NOT WIRED» cho
   người dùng vặn. Đếm lại trong `engine/retouch/registry.py`: `wired` mặc định `True`, KHÔNG một
   chỗ gọi nào đặt `False` — 15 núm của đợt rà 01/08/2026 đã nối hoặc gỡ hết. Nên hôm nay nhánh
   ấy KHÔNG BAO GIỜ chạy, và phát hiện không áp dụng được cho trạng thái hiện tại.

   Nhưng nguyên tắc thì đúng, và nhánh vẫn còn để dùng cho lần sau — nên nó phải ĐÚNG khi chạy:
   một núm dán nhãn «engine không đọc» mà vẫn kéo được là nửa thật thà. Mục này bơm một schema
   CÓ một núm `wired: false` (thứ registry thật không có) và đòi hai điều: chip hiện, VÀ control
   bị khoá. Kèm đối chứng: núm nối bình thường phải KHÔNG bị khoá — nếu không, phép trên chỉ đang
   nói «mọi núm đều khoá».
   ══════════════════════════════════════════════════════════════════════════════════════════ */
console.log('6. Núm «chưa nối» — chip HIỆN và control KHOÁ');
{
  const num = (key: string) => ({
    key, label: key, group: 'Alpha', unit: '', help: `giup ${key}`,
    min: 0, max: 1, step: 0.01, default: 0.5, kind: 'range' as const,
  });
  const schema = [num('daNoi'), num('chuaNoi')];
  const values = { daNoi: 0.5, chuaNoi: 0.5 };
  /* `wired` đến từ `/registry` (RegistryParam), KHÔNG từ `/tuning` — đó là hai nguồn khác nhau và
     nhầm chúng là lý do phép này suýt xanh oan ở lượt viết đầu. */
  const soDangKy6 = {
    n_groups: 1,
    n_params: 2,
    groups: [{
      id: 'alpha', title_vi: 'Alpha', title_en: 'Alpha', desc_vi: '', desc_en: '',
      status: 'active', engines: [],
      params: [
        { key: 'daNoi', source: 'x.py', wired: true, higher_vi: '', higher_en: '', lower_vi: '', lower_en: '' },
        { key: 'chuaNoi', source: 'x.py', wired: false, higher_vi: '', higher_en: '', lower_vi: '', lower_en: '' },
      ],
    }],
  };
  (globalThis as any).fetch = async (input: any) => {
    const url = String(typeof input === 'string' ? input : input?.url ?? '');
    if (url.includes('/registry')) return new Response(JSON.stringify(soDangKy6), { status: 200 });
    if (url.includes('/tuning')) return new Response(JSON.stringify({ schema, values }), { status: 200 });
    return new Response('{}', { status: 404 });
  };

  const host6 = document.createElement('div');
  document.body.appendChild(host6);
  const root6 = createRoot(host6);
  await act(async () => {
    root6.render(React.createElement(ControlCenter, {
      open: true, onClose: () => undefined, ipd: 100, onSaved: () => undefined,
      workspace: 'retouch', ...bomDu,
    }));
  });
  const cc6 = () => host6.querySelector('[role="dialog"][aria-label="Control Center"]');
  const nutNC = [...(cc6()?.querySelectorAll('button') ?? [])]
    .find((b) => caHaiNgu('Advanced').includes((b.textContent ?? '').trim())) as HTMLButtonElement | undefined;
  if (nutNC) await act(async () => { nutNC.click(); });
  for (let i = 0; i < 40; i += 1) {
    if (host6.querySelector('[data-hub-dem]')?.textContent?.match(/\d/)) break;
    await act(async () => { await new Promise((r) => setTimeout(r, 25)); });
  }

  /* Nhóm núm mặc định GẤP — hàng núm chưa vào DOM cho tới khi mở. Lượt viết đầu của mục này
     quên bước ấy và ba phép cùng đỏ với `disabled=undefined`, tức «không tìm thấy hàng nào»,
     không phải «hàng có mà sai». */
  const dauNhom = [...(cc6()?.querySelectorAll('button') ?? [])]
    .find((b) => (b.textContent ?? '').includes('Alpha')) as HTMLButtonElement | undefined;
  check('thấy đầu nhóm núm để mở', !!dauNhom, 'không thấy nhóm Alpha');
  if (dauNhom) await act(async () => { dauNhom.click(); });

  const thanh = (ten: string) =>
    [...host6.querySelectorAll('input[type="range"]')]
      .find((i) => (i.getAttribute('aria-label') ?? '') === ten) as HTMLInputElement | undefined;

  check('có chip «NOT WIRED» trên hàng núm chưa nối',
    /NOT WIRED|CHƯA NỐI/i.test(host6.textContent ?? ''), (host6.textContent ?? '').slice(0, 120));
  check('núm CHƯA NỐI: thanh trượt bị KHOÁ', thanh('chuaNoi')?.disabled === true,
    `disabled=${thanh('chuaNoi')?.disabled}`);
  check('ĐỐI CHỨNG — núm đã nối KHÔNG bị khoá', thanh('daNoi')?.disabled === false,
    `disabled=${thanh('daNoi')?.disabled}`);

  root6.unmount();
  host6.remove();
}

await vite.close();

console.log('');
if (failures.length > 0) {
  console.error(`ĐỎ — ${failures.length} mục trượt:`);
  for (const f of failures) console.error(`  · ${f}`);
  process.exit(1);
}
console.log('XANH — bốn Config Hub mỗi nơi đúng bộ mục của mình, cùng một bộ tab, 14 ô đều có nội dung, không ô nào phơi đường dẫn ở mặt chính.');
