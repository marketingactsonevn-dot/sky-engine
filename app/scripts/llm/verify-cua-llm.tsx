/**
 * GATE `check:vlm:json` (vế DOM) — `useLlmSanSang` của `src/lib/llm/cuaLlm.ts` (HM-AI-20, lát 1).
 *
 * Dựng hook thật trong React thật (jsdom), vỏ Tauri GIẢ ở tầng `window.__TAURI_INTERNALS__.invoke` —
 * đúng chỗ `@tauri-apps/api/core` gọi xuống — để soi: bản không-cài không gọi IPC; bản cài hỏi đúng MỘT
 * lệnh `llm_san_sang`; lý do đi đúng thứ tự; vỏ Rust cũ (lệnh chưa có) KHÔNG treo ở «đang hỏi».
 * (Không có phép «tháo sớm»: React 19 không còn cảnh báo setState sau unmount, nên phép ấy không thể
 * trượt — một phép không thể trượt thì tệ hơn không có.)
 *
 * Đối chứng đỏ: trước mục này `cuaLlm.ts` không có ⇒ không nạp nổi.
 */
import { moMoiTruong } from '../cut/dom-that';
const { win } = moMoiTruong();

import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

let dem = 0;
const hong: string[] = [];
function check(ten: string, ok: boolean, chiTiet = ''): void {
  dem += 1;
  console.log(`  ${ok ? '✓' : '✗'} ${ten}${ok ? '' : ` — ${chiTiet}`}`);
  if (!ok) hong.push(ten);
}

const { createServer } = await import('vite');
const vite = await createServer({
  configFile: false,
  root: APP,
  logLevel: 'error',
  appType: 'custom',
  server: { middlewareMode: true, hmr: false },
  define: { __APP_VERSION__: '"0.0.0"' },
  /* Kho gom vite RIÊNG trong thư mục tạm — `node_modules` của worktree là symlink về kho chính. */
  cacheDir: process.env.SKY_VITE_CACHE || join(tmpdir(), 'sky-llm-cua-vite'),
});
try {
  const React = await import('react');
  const { act } = React;
  const { createRoot } = await import('react-dom/client');
  const { useLlmSanSang } = await vite.ssrLoadModule('/src/lib/llm/cuaLlm.ts');
  const doc = win.document as Document;

  const tt = (co_engine: boolean, co_model: boolean) => ({
    san_sang: co_engine && co_model, co_engine, co_model, model: 'Qwen3-4B-Instruct-2507-Q4_K_M.gguf', model_byte: 1, kho: '/k',
  });

  /** Dựng một component dò, ghi mọi lý do nó thấy qua các lần vẽ. */
  const chay = async (vo: null | ((cmd: string) => Promise<unknown>), giuMs = 30) => {
    const goi: string[] = [];
    if (vo === null) delete win.__TAURI_INTERNALS__;
    else win.__TAURI_INTERNALS__ = { invoke: (cmd: string) => { goi.push(cmd); return vo(cmd); } };
    const thay: (string | null)[] = [];
    function Do() {
      const r = useLlmSanSang();
      thay.push(r.lyDo);
      return null;
    }
    const host = doc.createElement('div');
    doc.body.appendChild(host);
    const root = createRoot(host);
    await act(async () => { root.render(React.createElement(Do)); });
    await act(async () => { await new Promise((r) => setTimeout(r, giuMs)); });
    await act(async () => root.unmount());
    host.remove();
    delete win.__TAURI_INTERNALS__;
    return { goi, thay };
  };

  const web = await chay(null);
  check('bản không-cài ⇒ «ban-web», KHÔNG gọi IPC', web.goi.length === 0 && web.thay.every((x) => x === 'ban-web'), JSON.stringify(web));

  const a = await chay(async () => tt(false, true));
  check('bản cài: hỏi đúng MỘT lệnh `llm_san_sang`', a.goi.join() === 'llm_san_sang', a.goi.join());
  check('… vẽ «đang hỏi» rồi «chưa có bộ chạy» (lát 1: Rust trả co_engine=false)',
    a.thay[0] === 'dang-hoi' && a.thay[a.thay.length - 1] === 'chua-co-bo-chay', a.thay.join());

  const b = await chay(async () => tt(false, false));
  check('thiếu CẢ hai ⇒ nói bộ chạy trước', b.thay[b.thay.length - 1] === 'chua-co-bo-chay', b.thay.join());

  const c = await chay(async () => tt(true, false));
  check('có bộ chạy, thiếu model ⇒ «thiếu model»', c.thay[c.thay.length - 1] === 'thieu-model', c.thay.join());

  const d = await chay(async () => tt(true, true));
  check('đủ ⇒ null (bấm được)', d.thay[d.thay.length - 1] === null, d.thay.join());

  const e = await chay(async () => { throw new Error('Command llm_san_sang not found'); });
  check('vỏ Rust cũ (lệnh chưa có) ⇒ «chưa có bộ chạy», KHÔNG treo ở «đang hỏi»',
    e.thay[e.thay.length - 1] === 'chua-co-bo-chay', e.thay.join());

  /* ── Lát 2 (24/09): `sinhGoiYChu` — đúng lệnh, đúng khuôn tham số, kết cục đúng ba nhánh ── */
  const { sinhGoiYChu, huySinhChu } = await vite.ssrLoadModule('/src/lib/llm/cuaLlm.ts');
  const goiLenh: { cmd: string; args: unknown }[] = [];
  const voSinh = (tra: (cmd: string) => unknown) => {
    win.__TAURI_INTERNALS__ = {
      invoke: async (cmd: string, args: unknown) => { goiLenh.push({ cmd, args }); return tra(cmd); },
    };
  };
  const daDien = { 'Tên dâu': 'Ngọc Lan', 'Ngày cưới': '12/10/2026' };
  voSinh(() => ({ noi_dung: '{"goiY": ["Ngọc Lan · 12/10/2026"]}', ly_do_dung: 'stop', so_token: 12, ms_nap: 400, ms_sinh: 300 }));
  const x = await sinhGoiYChu('Tiêu đề', daDien);
  const a0 = goiLenh[0] as { cmd: string; args: { yeuCau?: Record<string, unknown> } } | undefined;
  check('sinh: gọi đúng MỘT lệnh `llm_sinh` với tham số `yeuCau`', goiLenh.length === 1 && a0?.cmd === 'llm_sinh'
    && Object.keys(a0.args.yeuCau ?? {}).join() === 'he,nguoi,schema,toi_da_token', JSON.stringify(goiLenh));
  check('sinh: trả lời sạch ⇒ «xong» kèm gợi ý', x.loai === 'xong' && x.goiY[0] === 'Ngọc Lan · 12/10/2026', JSON.stringify(x));
  voSinh(() => { throw 'Cancelled'; });
  const h = await sinhGoiYChu('Tiêu đề', daDien);
  check('sinh: Rust trả «Cancelled» ⇒ «huy», không phải lỗi', h.loai === 'huy', JSON.stringify(h));
  voSinh(() => { throw 'chua-co-bo-chay'; });
  const l = await sinhGoiYChu('Tiêu đề', daDien);
  check('sinh: Rust từ chối ⇒ «loi» mang ĐÚNG mã', l.loai === 'loi' && l.ma === 'chua-co-bo-chay', JSON.stringify(l));
  goiLenh.length = 0;
  voSinh(() => null);
  await huySinhChu();
  check('huỷ: gọi đúng lệnh `llm_huy`', goiLenh.length === 1 && goiLenh[0].cmd === 'llm_huy', JSON.stringify(goiLenh));
  delete win.__TAURI_INTERNALS__;
} finally {
  await vite.close();
}

console.log(`\n${hong.length ? '✗' : '✓'} cửa chữ AI (useLlmSanSang): ${dem - hong.length}/${dem} phép xanh`);
if (hong.length) process.exit(1);
