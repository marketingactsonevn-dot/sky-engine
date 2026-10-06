/**
 * GATE `check:lichsu:ui` — HỘP «CÁC BẢN ĐÃ LƯU» CHẠY THẬT (HM-KT-19).
 *
 *   npx tsx scripts/retouch/verify-lich-su-cau-hinh-ui.ts
 *
 * Phía engine (sổ JSONL, quay lại = bản mới, trần, đường dẫn) do pytest
 * `engine/tests/test_lich_su_cau_hinh.py` canh (`check:lichsu`). Gate này canh DÂY phía app:
 * nút đồng hồ thật → `LichSuCauHinh` thật → wrapper `lib/api.ts` thật → store Retouch thật /
 * `ControlCenter` thật. Chỉ `fetch` là giả — trả đúng khuôn mà pytest đã chứng minh engine trả.
 *
 * Hai khối, mỗi khối có đối chứng:
 *   A. PresetSection: mount KHÔNG gọi `/presets/history` (IDENTITY — không thêm request lúc vẽ);
 *      bấm đồng hồ ⇒ 3 dòng, bản «Đang dùng» + dòng «xoá» có nút TẮT, bản khác BẬT; bấm «Quay lại»
 *      bản 2 ⇒ POST `/presets/revert {id, ban: 2}` ⇒ preset trong store mang nội dung mới (vị trí
 *      giữ nguyên), toast ok, danh sách nạp lại. Engine trả lỗi ⇒ hộp in lỗi tại chỗ, store không đổi.
 *   B. ControlCenter › Nâng cao: nút đồng hồ trong cụm nút bảng núm ⇒ dòng mang NHÃN núm (không
 *      khoá thô) ⇒ «Quay lại» ⇒ POST `/tuning/revert` ⇒ `onSaved` nhận đúng `values` engine trả.
 *      Chân drawer KHÔNG mọc thêm nút (luật B4 — «Lưu» không được rơi xuống dòng hai).
 *
 * Nạp cây Retouch qua VITE (ssrLoadModule) — cùng lý do `verify-shell.ts`: store đọc
 * `import.meta.env.DEV` lúc import, tsx không có biến đó.
 */
import { moMoiTruong } from '../cut/dom-that';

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

moMoiTruong();

interface GoiFetch { method: string; path: string; body: unknown }
const nhatKy: GoiFetch[] = [];
type TraLoi = (goi: GoiFetch) => { status: number; body: unknown } | null;
let traLoi: TraLoi = () => null;
(globalThis as any).fetch = async (url: string, init?: RequestInit) => {
  const u = new URL(url, 'http://127.0.0.1:1');
  const goi: GoiFetch = {
    method: (init?.method ?? 'GET').toUpperCase(),
    path: u.pathname + u.search,
    body: typeof init?.body === 'string' ? JSON.parse(init.body) : null,
  };
  nhatKy.push(goi);
  const r = traLoi(goi) ?? { status: 404, body: { error: 'không có' } };
  return new Response(JSON.stringify(r.body), { status: r.status, headers: { 'Content-Type': 'application/json' } });
};

const React = (await import('react')).default;
const { createRoot } = await import('react-dom/client');
const { act } = await import('react');
const { createServer } = await import('vite');
const vite = await createServer({
  configFile: false, root: process.cwd(), logLevel: 'error', appType: 'custom',
  server: { middlewareMode: true, hmr: false }, define: { __APP_VERSION__: '"0.0.0"' },
});

const cho = async (n = 6) => {
  for (let i = 0; i < n; i += 1) {
    await act(async () => { await new Promise((r) => setTimeout(r, 5)); });
  }
};
const bam = async (el: Element | null | undefined) => {
  if (!el) throw new Error('không thấy phần tử để bấm');
  await act(async () => {
    (el as HTMLElement).dispatchEvent(new (window as any).MouseEvent('click', { bubbles: true }));
  });
  await cho();
};
const dongLichSu = (host: Element) => Array.from(host.querySelectorAll('[data-lich-su] [data-ban]'));
const nutCuaDong = (li: Element) => li.querySelector('button') as HTMLButtonElement;

const ban = (b: number, extra: Record<string, unknown> = {}) => ({
  ban: b, luc: `2026-09-24T0${b}:10:00`, nguon: 'luu', tuBan: null, khoaDoi: ['color.tint'], ten: 'Da sáng',
  quayLaiDuoc: true, hienTai: false, ...extra,
});

try {
  /* ── A · PresetSection ─────────────────────────────────────────────────────────────────── */
  console.log('A. Mục Preset — nút đồng hồ → hộp các bản → Quay lại');
  try {
    const { useStore } = await vite.ssrLoadModule('/src/store/useStore.ts');
    const { PresetSection } = await vite.ssrLoadModule('/src/components/panels/PresetSection.tsx');
    const pA = { id: 'color/khac', name: 'Khác', section: 'color', created: 'x', values: { 'color.tint': 9 } };
    const pB = { id: 'color/da-sang', name: 'Da sáng', section: 'color', created: 'x', values: { 'color.tint': 3 } };
    useStore.setState({ presets: [pA, pB], presetsState: 'ready', presetsError: null, presetsDir: '/tmp/p', toasts: [] });

    let dsBan = [ban(4, { nguon: 'xoa', quayLaiDuoc: false }), ban(3, { hienTai: true }), ban(2)];
    let revertLoi = false;
    traLoi = (g) => {
      if (g.method === 'GET' && g.path.startsWith('/presets/history')) return { status: 200, body: { id: 'color/da-sang', ban: dsBan, tran: 200 } };
      if (g.method === 'POST' && g.path === '/presets/revert') {
        if (revertLoi) return { status: 404, body: { error: 'preset «color/da-sang» không có bản 2' } };
        dsBan = [ban(5, { nguon: 'quay-lai', tuBan: 2, hienTai: true }), ...dsBan.map((d) => ({ ...d, hienTai: d.ban === 2 }))];
        return { status: 200, body: { saved: true, preset: { ...pB, values: { 'color.tint': 2 } } } };
      }
      return null;
    };

    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () => { root.render(React.createElement(PresetSection, { section: 'color' })); });
    await cho();
    check('mount KHÔNG gọi /presets/history (không thêm request lúc vẽ)', !nhatKy.some((g) => g.path.startsWith('/presets/history')),
      JSON.stringify(nhatKy));

    const nutDongHo = Array.from(host.querySelectorAll('button'))
      .filter((b) => /Các bản đã lưu của|Saved versions of/.test(b.getAttribute('aria-label') ?? ''));
    check('mỗi preset một nút đồng hồ (2 preset ⇒ 2 nút)', nutDongHo.length === 2, String(nutDongHo.length));
    await bam(nutDongHo[1]);
    const g1 = nhatKy.filter((g) => g.path.startsWith('/presets/history'));
    check('bấm đồng hồ «Da sáng» ⇒ GET /presets/history?id=color%2Fda-sang', g1.length === 1 && g1[0].path === '/presets/history?id=color%2Fda-sang', JSON.stringify(g1));
    let dong = dongLichSu(host);
    check('hộp hiện 3 dòng, mới → cũ', dong.map((d) => d.getAttribute('data-ban')).join(',') === '4,3,2', dong.map((d) => d.getAttribute('data-ban')).join(','));
    check('dòng «xoá» (bản 4) có nút TẮT', nutCuaDong(dong[0])?.disabled === true);
    check('bản «Đang dùng» (bản 3) có nút TẮT + chip', nutCuaDong(dong[1])?.disabled === true && /Đang dùng|In use/.test(dong[1].textContent ?? ''));
    check('bản 2 có nút BẬT (đối chứng: không phải mọi nút đều tắt)', nutCuaDong(dong[2])?.disabled === false);
    check('dòng mang giờ «24/09 02:10» + câu nguồn', /24\/09 02:10/.test(dong[2].textContent ?? '') && /đổi 1 mục|1 change/.test(dong[2].textContent ?? ''), dong[2].textContent ?? '');

    // Engine trả lỗi ⇒ hộp in lỗi tại chỗ, store không đổi.
    revertLoi = true;
    await bam(nutCuaDong(dong[2]));
    check('engine lỗi ⇒ hộp in lỗi tại chỗ, preset trong store KHÔNG đổi',
      /Không quay lại được|Could not restore/.test(host.querySelector('[data-lich-su]')?.textContent ?? '')
      && useStore.getState().presets[1].values['color.tint'] === 3,
      host.querySelector('[data-lich-su]')?.textContent ?? '');

    revertLoi = false;
    const truoc = nhatKy.length;
    dong = dongLichSu(host);
    await bam(nutCuaDong(dong[2]));
    const post = nhatKy.slice(truoc).find((g) => g.method === 'POST');
    check('«Quay lại» bản 2 ⇒ POST /presets/revert {id, ban: 2}',
      post?.path === '/presets/revert' && JSON.stringify(post?.body) === JSON.stringify({ id: 'color/da-sang', ban: 2 }), JSON.stringify(post));
    const ps = useStore.getState().presets;
    check('store: preset mang nội dung bản 2, GIỮ vị trí, preset khác không đụng',
      ps.length === 2 && ps[0].id === 'color/khac' && ps[1].id === 'color/da-sang' && ps[1].values['color.tint'] === 2 && ps[0].values['color.tint'] === 9,
      JSON.stringify(ps));
    const toasts = useStore.getState().toasts as Array<{ tone?: string; kind?: string; text?: string; message?: string }>;
    check('toast nói «đã quay về bản 2»', toasts.some((x) => /bản 2|version 2/.test(JSON.stringify(x))), JSON.stringify(toasts));
    dong = dongLichSu(host);
    check('danh sách nạp lại sau khi quay (4 dòng, bản 5 «quay lại bản 2» đang dùng)',
      dong.length === 4 && dong[0].getAttribute('data-ban') === '5' && /Quay lại bản 2|Back to version 2/.test(dong[0].textContent ?? ''),
      dong.map((d) => d.textContent).join(' | '));
    check('không một lời gọi nào tới /presets/revert thiếu `ban` số', nhatKy.filter((g) => g.path === '/presets/revert').every((g) => typeof (g.body as any)?.ban === 'number'));
    await act(async () => { root.unmount(); });
    host.remove();
  } catch (e) {
    check('khối A chạy hết', false, e instanceof Error ? e.message : String(e));
  }

  /* ── B · ControlCenter › Nâng cao ──────────────────────────────────────────────────────── */
  console.log('B. Trung tâm cấu hình › Nâng cao — lịch sử bảng núm');
  try {
    nhatKy.length = 0;
    const knob = { key: 'color_hi_from', label: 'Điểm bắt đầu vùng sáng', label_en: 'Highlight start', group: 'Màu', unit: '', help: '', min: -3, max: 3, step: 0.1, default: 0, kind: 'range' };
    let values: Record<string, number> = { color_hi_from: 2.5 };
    traLoi = (g) => {
      if (g.method === 'GET' && g.path === '/tuning') return { status: 200, body: { schema: [knob], values, groups: {} } };
      if (g.method === 'GET' && g.path === '/tuning/history') {
        return { status: 200, body: { tran: 200, ban: [
          { ...ban(3, { hienTai: true }), khoaDoi: ['color_hi_from'], ten: null },
          { ...ban(2), khoaDoi: ['color_hi_from'], ten: null },
          { ...ban(1, { nguon: 'goc' }), khoaDoi: [], ten: null },
        ] } };
      }
      if (g.method === 'POST' && g.path === '/tuning/revert') {
        values = { color_hi_from: 1.5 };
        return { status: 200, body: { saved: true, values } };
      }
      return null;
    };
    const { ControlCenter } = await vite.ssrLoadModule('/src/components/ControlCenter.tsx');
    const daLuu: Array<Record<string, unknown>> = [];
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () => {
      root.render(React.createElement(ControlCenter, { open: true, onClose: () => undefined, ipd: 100, onSaved: (v: Record<string, unknown>) => daLuu.push(v) }));
    });
    await cho(10);
    const nutTab = Array.from(host.querySelectorAll('button')).find((b) => /^(Nâng cao|Advanced)$/.test((b.textContent ?? '').trim()));
    await bam(nutTab);
    const nutDongHo = Array.from(host.querySelectorAll('button'))
      .find((b) => /Các bản đã lưu của bảng núm|Saved versions of the engine knobs/.test(b.getAttribute('aria-label') ?? '')) as HTMLButtonElement | undefined;
    check('tab Nâng cao có nút đồng hồ, BẬT khi bảng núm đã nạp', !!nutDongHo && !nutDongHo.disabled, String(nutDongHo?.disabled));
    const chanTruoc = host.querySelector('[data-hub-body]')?.nextElementSibling;
    check('nút đồng hồ nằm TRƯỚC vùng cuộn (cụm nút bảng núm), không ở chân drawer',
      !!nutDongHo && !(chanTruoc && chanTruoc.contains(nutDongHo)) && !host.querySelector('[data-hub-body]')?.contains(nutDongHo));
    await bam(nutDongHo);
    check('bấm ⇒ GET /tuning/history', nhatKy.some((g) => g.method === 'GET' && g.path === '/tuning/history'));
    const dong = dongLichSu(host);
    check('3 dòng, bản đang dùng tắt, bản 2 bật', dong.length === 3 && nutCuaDong(dong[0]).disabled && !nutCuaDong(dong[1]).disabled,
      dong.map((d) => d.textContent).join(' | '));
    check('gợi ý dòng mang NHÃN núm, không khoá thô', /Điểm bắt đầu vùng sáng|Highlight start/.test(dong[1].getAttribute('title') ?? '')
      && !/color_hi_from/.test(dong[1].getAttribute('title') ?? ''), dong[1].getAttribute('title') ?? '');
    check('bản «goc» nói «Trước khi có lịch sử»', /Trước khi có lịch sử|Before history started/.test(dong[2].textContent ?? ''));
    await bam(nutCuaDong(dong[1]));
    const post = nhatKy.find((g) => g.method === 'POST' && g.path === '/tuning/revert');
    check('«Quay lại» bản 2 ⇒ POST /tuning/revert {ban: 2}', JSON.stringify(post?.body) === JSON.stringify({ ban: 2 }), JSON.stringify(post));
    check('onSaved nhận ĐÚNG values engine trả (1.5)', daLuu.length === 1 && (daLuu[0] as any).color_hi_from === 1.5, JSON.stringify(daLuu));
    check('không PUT /tuning nào bắn kèm (quay lại không đi đường lưu thứ hai)', !nhatKy.some((g) => g.method === 'PUT'));
    await act(async () => { root.unmount(); });
    host.remove();
  } catch (e) {
    check('khối B chạy hết', false, e instanceof Error ? e.message : String(e));
  }
} finally {
  await vite.close();
}

console.log(`\n${hong.length === 0 ? '✓' : '✗'} check:lichsu:ui — ${dem - hong.length}/${dem} phép`);
if (hong.length > 0) process.exit(1);
