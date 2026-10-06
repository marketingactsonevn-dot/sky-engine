/**
 * HỘP «VẪN CÒN CHẠY TỪ LẦN TRƯỚC» — gate `check:tientrinh:mocoi` (HM-KT-25).
 *
 * Nửa Rust (sổ trên đĩa, quét, dừng có kiểm, kill -9 app thật) do `cargo test so_nhom::` canh.
 * Gate này canh NỬA GIAO DIỆN — đúng ba lời hứa của quyết định 32b «hỏi trước khi giết»:
 *   · không có mồ côi ⇒ KHÔNG hiện gì (lần mở bình thường không được thấy một hộp nào);
 *   · có mồ côi ⇒ hỏi, và KHÔNG lệnh dừng nào đi ra trước khi người dùng bấm;
 *   · kết cục nói THẬT: dừng không sạch thì hộp ở lại và chỉ đúng dòng; file ffmpeg ghi dở thì kể tên;
 *   · hỏi đúng MỘT lần mỗi phiên trang (StrictMode dựng đôi effect).
 * Chạy trong jsdom với `__TAURI_INTERNALS__.invoke` GIẢ — sổ lệnh đã gọi là thứ được soi.
 *
 * ĐỐI CHỨNG DƯƠNG chạy MỖI LƯỢT (kịch bản 0): bản giả trả ba mồ côi thì hộp PHẢI hiện — nếu kịch
 * bản «rỗng ⇒ không hiện» xanh chỉ vì hộp không bao giờ hiện, phép ấy không nói được gì.
 *
 *   tsx scripts/check-tien-trinh-mo-coi.ts
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { bamTrai, goPhim, moMoiTruong } from './cut/dom-that';

/**
 * Khoá loại mà mã Rust SẢN PHẨM ghi vào sổ: chữ thứ hai của `so_nhom::ghi(&con, "…"` và chữ đầu
 * trong đối số của hai cửa nhận `Child` (`dang_ky_con(…)`, `chay_va_theo_doi(…)`). Bỏ chú thích `//`
 * và khối `#[cfg(test)]`/`#[cfg(all(test, …))] mod` (phép thử dùng khoá giả «thu», «thu-dung»).
 */
function khoaLoaiTrongRust(): Set<string> {
  const goc = fileURLToPath(new URL('../src-tauri/src/', import.meta.url));
  const tep: string[] = [];
  const di = (d: string): void => {
    for (const ten of readdirSync(d)) {
      const p = join(d, ten);
      if (statSync(p).isDirectory()) di(p);
      else if (ten.endsWith('.rs') && ten !== 'tests.rs') tep.push(p);
    }
  };
  di(goc);
  const ra = new Set<string>();
  for (const p of tep) {
    let src = readFileSync(p, 'utf8').replace(/\/\/[^\n]*/g, '');
    for (;;) {
      const m = /#\[cfg\((?:all\()?test\b[^\]]*\]\s*(?:pub(?:\([^)]*\))?\s+)?mod\s+\w+\s*\{/.exec(src);
      if (!m) break;
      let k = m.index + m[0].length;
      for (let sau = 1; sau > 0 && k < src.length; k += 1) sau += src[k] === '{' ? 1 : src[k] === '}' ? -1 : 0;
      src = src.slice(0, m.index) + src.slice(k);
    }
    for (const m of src.matchAll(/\bso_nhom::ghi\(\s*&[^,]+,\s*"([a-z0-9-]+)"/g)) ra.add(m[1]);
    for (const m of src.matchAll(/\b(?:dang_ky_con|chay_va_theo_doi)\(([^;{]*?)"([a-z0-9-]+)"/g)) ra.add(m[2]);
  }
  return ra;
}

const { win } = moMoiTruong();
const g: any = globalThis;
g.IS_REACT_ACT_ENVIRONMENT = true;
g.window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
g.matchMedia = g.window.matchMedia;
g.localStorage = g.window.localStorage;

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail = ''): void => {
  if (ok) { passed += 1; console.log(`  ✓ ${name}${detail ? ` — ${detail}` : ''}`); }
  else { failed += 1; console.log(`  ✗ ${name}${detail ? ` — ${detail}` : ''}`); }
};
const nghi = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

const PHUT = 60_000;
const BAY_GIO = Date.now();
/* Tên sidecar THẬT mang đuôi bộ ba đích — ghép từ mảnh để `check:windows` không bắt nhầm dòng GIẢ
   này là «tên sidecar nướng cứng» (cùng mẹo ở `check-rust-khuon.mjs` đối chứng ⑥). */
const TEN_SIDECAR = 'ffmpeg-aarch64-' + 'apple-' + 'darwin';
const BA_MO_COI = [
  { pid: 4101, loai: 'xuat-video', ten: TEN_SIDECAR, chiTiet: '/Giao khach/Le cuoi/clip-03.mp4', batDauMs: BAY_GIO - 12 * PHUT, nhom: false },
  { pid: 4102, loai: 'tai-model', ten: 'curl', chiTiet: 'kho/SDCPP/flux.gguf.dangtai', batDauMs: BAY_GIO - 95 * PHUT, nhom: true },
  { pid: 4103, loai: 'lan-la', ten: 'khong-ro', chiTiet: '', batDauMs: BAY_GIO - 10_000, nhom: true },
];

/** Bản giả của ba lệnh Rust — mỗi kịch bản đặt `danhSach` + `ketQua`, rồi soi `daGoi`. */
let danhSach: unknown[] = [];
let ketQua: (pids: number[]) => unknown[] = (pids) => pids.map((pid) => ({ pid, sach: true, cach: 'term', ms: 3 }));
const daGoi: { cmd: string; args: any }[] = [];
win.__TAURI_INTERNALS__ = {
  invoke: async (cmd: string, args: any) => {
    daGoi.push({ cmd, args });
    if (cmd === 'tien_trinh_mo_coi') return danhSach;
    if (cmd === 'dung_tien_trinh_mo_coi') return ketQua(args?.pids ?? []);
    if (cmd === 'bo_qua_tien_trinh_mo_coi') return null;
    throw new Error(`lệnh lạ trong gate: ${cmd}`);
  },
  transformCallback: () => 0,
};

async function main(): Promise<void> {
  console.log('\n═══ HỘP TIẾN TRÌNH MỒ CÔI (HM-KT-25) — hỏi trước khi giết\n');
  const React = await import('react');
  const { act } = React as any;
  const { createRoot } = await import('react-dom/client');
  const { TienTrinhMoCoiDialog } = await import('../src/components/TienTrinhMoCoiDialog');
  const lib = await import('../src/lib/tienTrinhMoCoi');
  const i18n = await import('../src/lib/i18n');
  const t = (s: string, vars?: Record<string, string | number>): string => i18n.translate(i18n.getLang(), s, vars);

  const doc: Document = win.document;
  const hop = (): HTMLElement | null => doc.body.querySelector('[role="dialog"][aria-modal="true"]');
  const nut = (chu: string): HTMLButtonElement | undefined =>
    [...doc.body.querySelectorAll<HTMLButtonElement>('button')].find((b) => (b.textContent ?? '').trim() === chu);
  const lenh = (cmd: string) => daGoi.filter((x) => x.cmd === cmd);

  /** Dựng hộp trong StrictMode (như `main.tsx`), chờ lời hỏi về. */
  async function dung(): Promise<{ go: () => Promise<void> }> {
    lib.quenLoiHoiChoPhepThu();
    daGoi.length = 0;
    const host = doc.createElement('div');
    doc.body.appendChild(host);
    const root = createRoot(host);
    await act(async () => {
      root.render(React.createElement(React.StrictMode, null, React.createElement(TienTrinhMoCoiDialog)));
      await nghi(30);
    });
    return {
      go: async () => {
        await act(async () => { root.unmount(); });
        host.remove();
      },
    };
  }
  const bam = async (el: Element | undefined, ten: string): Promise<void> => {
    if (!el) { check(`tìm thấy nút «${ten}»`, false); return; }
    await act(async () => { bamTrai(win, el); await nghi(30); });
  };

  // ── 0 · ĐỐI CHỨNG DƯƠNG ──────────────────────────────────────────────────────────────────
  console.log('─── 0. Có ba mồ côi ⇒ hộp PHẢI hiện (đối chứng cho kịch bản 1)');
  danhSach = BA_MO_COI;
  let h = await dung();
  const moRa = hop();
  check('hộp hiện, là modal thật (nhả phím tắt nghiệp vụ)', !!moRa);
  check('hỏi sổ đúng MỘT lần dù StrictMode dựng đôi effect', lenh('tien_trinh_mo_coi').length === 1, `${lenh('tien_trinh_mo_coi').length} lần`);
  check('KHÔNG lệnh dừng / bỏ qua nào đi ra trước khi người dùng bấm',
    lenh('dung_tien_trinh_mo_coi').length === 0 && lenh('bo_qua_tien_trinh_mo_coi').length === 0);
  const chu = moRa?.textContent ?? '';
  check('tiêu đề + phụ đề đúng bản dịch', chu.includes(t('Still running from last time')) && chu.includes(t('{n} background task(s) outlived the app', { n: 3 })));
  check('mỗi mồ côi một dòng, nhãn loại đã dịch', chu.includes(t('Video render')) && chu.includes(t('Model download')));
  check('khoá loại LẠ rơi về nhãn chung, không hiện khoá thô', chu.includes(t('Background task')) && !chu.includes('lan-la'));
  check('file đang ghi hiện TÊN (không cả đường dẫn)', chu.includes('clip-03.mp4') && !chu.includes('/Giao khach/'));
  check('thời gian đã chạy: 12 phút · 1 giờ 35 phút · chưa tới một phút',
    chu.includes(t('{n} min', { n: 12 })) && chu.includes(t('{h} h {m} min', { h: 1, m: 35 })) && chu.includes(t('under a minute')));
  check('số tiến trình hiện để tra trong Activity Monitor', ['4101', '4102', '4103'].every((p) => chu.includes(p)));
  check('tên sidecar bỏ đuôi bộ ba đích (ffmpeg, không «…-aarch64-…»)', chu.includes('ffmpeg · ') && !chu.includes('aarch64'));

  // ── 2 · Dừng tất cả, cả ba sạch, có một file dở ⇒ hộp Ở LẠI kể tên file ───────────────────
  console.log('─── 2. «Dừng tất cả»: sạch cả ba, còn file ffmpeg ghi dở ⇒ nói tên file rồi mới đóng');
  await bam(nut(t('Stop all')), t('Stop all'));
  const d = lenh('dung_tien_trinh_mo_coi');
  check('một lệnh dừng mang đúng ba pid', d.length === 1 && JSON.stringify(d[0].args?.pids) === '[4101,4102,4103]', JSON.stringify(d[0]?.args));
  const sau = hop()?.textContent ?? '';
  check('hộp ở lại vì có file dở, kể đúng tên', !!hop() && sau.includes(t('These files were only half written. Delete them before delivering: {files}', { files: 'clip-03.mp4' })));
  check('mỗi dòng mang chip «Đã dừng»', (sau.match(new RegExp(t('Stopped'), 'g')) ?? []).length === 3);
  check('không báo lỗi khi cả ba sạch', !sau.includes(t('Still running')));
  await bam(nut(t('Done')), t('Done'));
  check('«Xong» đóng hộp', !hop());
  await h.go();

  // ── 3 · Một con không dừng được ⇒ nói thật, chỉ đúng dòng ─────────────────────────────────
  console.log('─── 3. Một con không dừng được ⇒ hộp ở lại, báo lỗi, đúng dòng');
  ketQua = (pids) => pids.map((pid) => ({ pid, sach: pid !== 4102, cach: pid === 4102 ? 'kill' : 'term', ms: 380 }));
  h = await dung();
  await bam(nut(t('Stop all')), t('Stop all'));
  const loi = hop()?.textContent ?? '';
  check('câu lỗi nói số con chưa dừng', loi.includes(t('{n} could not be stopped. Quit them in Activity Monitor (process numbers above).', { n: 1 })));
  check('đúng MỘT chip «Vẫn chạy»', (loi.match(new RegExp(t('Still running'), 'g')) ?? []).length === 1);
  check('dòng không dừng được VẪN giữ số tiến trình (câu lỗi chỉ tới nó)', loi.includes('4102'));
  await h.go();

  // ── 4 · Sạch cả, không file dở ⇒ đóng NGAY ───────────────────────────────────────────────
  console.log('─── 4. Sạch cả, không có file dở ⇒ việc đã xong, đóng ngay');
  danhSach = BA_MO_COI.slice(1);
  ketQua = (pids) => pids.map((pid) => ({ pid, sach: true, cach: 'term', ms: 4 }));
  h = await dung();
  await bam(nut(t('Stop all')), t('Stop all'));
  check('hộp tự đóng', !hop());
  await h.go();

  // ── 5 · «Để chạy tiếp» ⇒ gạch sổ, không dừng ai ──────────────────────────────────────────
  console.log('─── 5. «Để chạy tiếp» ⇒ gạch khỏi sổ, KHÔNG lệnh dừng nào');
  danhSach = BA_MO_COI;
  h = await dung();
  await bam(nut(t('Leave running')), t('Leave running'));
  const b = lenh('bo_qua_tien_trinh_mo_coi');
  check('một lệnh bỏ qua mang đúng ba pid, không lệnh dừng',
    b.length === 1 && JSON.stringify(b[0].args?.pids) === '[4101,4102,4103]' && lenh('dung_tien_trinh_mo_coi').length === 0);
  check('hộp đóng', !hop());
  await h.go();

  // ── 6 · Escape = chưa quyết ⇒ không lệnh nào, hỏi lại lần sau ───────────────────────────
  console.log('─── 6. Escape = chưa quyết ⇒ đóng, không gạch sổ, không dừng');
  h = await dung();
  await act(async () => { goPhim(win, hop() ?? doc.body, 'Escape'); await nghi(20); });
  check('hộp đóng', !hop());
  check('không lệnh dừng / bỏ qua nào', lenh('dung_tien_trinh_mo_coi').length === 0 && lenh('bo_qua_tien_trinh_mo_coi').length === 0);
  await h.go();

  // ── 1 · Sổ rỗng ⇒ không hiện gì ─────────────────────────────────────────────────────────
  console.log('─── 1. Sổ rỗng (lần mở bình thường) ⇒ KHÔNG hiện gì');
  danhSach = [];
  h = await dung();
  check('không có hộp nào', !hop());
  check('vẫn chỉ hỏi một lần', lenh('tien_trinh_mo_coi').length === 1);
  await h.go();

  // ── 7 · Không phải bản desktop ⇒ không gọi Rust ────────────────────────────────────────
  console.log('─── 7. Trình duyệt dev (không có Tauri) ⇒ không gọi Rust, không hiện gì');
  const tauri = win.__TAURI_INTERNALS__;
  delete win.__TAURI_INTERNALS__;
  danhSach = BA_MO_COI;
  h = await dung();
  check('không lệnh nào, không hộp nào', daGoi.length === 0 && !hop());
  await h.go();
  win.__TAURI_INTERNALS__ = tauri;

  // ── 8 · Mọi khoá loại Rust ghi vào sổ có nhãn đã dịch ─────────────────────────────────
  // Khoá lạ không vỡ hộp (kịch bản 0 — rơi về «Việc nền»), nên một chỗ spawn MỚI quên nhãn thì
  // không phép nào ở trên đỏ: Boss chỉ thấy «Việc nền» mà không biết là việc gì (HM-KT-25 lượt 2).
  console.log('─── 8. Mọi khoá loại mà Rust ghi vào sổ đều có nhãn + bản Việt');
  const khoa = khoaLoaiTrongRust();
  check('bộ dò thấy khoá loại trong mã Rust (đối chứng: có «xuat-video», «nghe», «sinh-anh», ≥ 10 khoá)',
    khoa.size >= 10 && ['xuat-video', 'nghe', 'sinh-anh', 'tai-model'].every((k) => khoa.has(k)), [...khoa].join(' · '));
  const thieu = [...khoa].filter((k) => !(k in lib.NHAN_LOAI));
  check('không khoá nào thiếu nhãn trong NHAN_LOAI', thieu.length === 0, thieu.length ? `thiếu: ${thieu.join(', ')}` : `${khoa.size} khoá`);
  const chuaDich = [...khoa].filter((k) => k in lib.NHAN_LOAI && i18n.translate('vi', lib.NHAN_LOAI[k]) === lib.NHAN_LOAI[k]);
  check('mọi nhãn có bản Việt', chuaDich.length === 0, chuaDich.join(', '));

  console.log(`\n${failed ? '✗' : '✓'} check:tientrinh:mocoi — ${passed}/${passed + failed} phép`);
  if (failed) process.exit(1);
}

void main().then(() => process.exit(failed ? 1 : 0)).catch((e) => {
  console.error(e);
  process.exit(1);
});
