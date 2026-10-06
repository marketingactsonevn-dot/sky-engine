/**
 * GATE «CHIP BẬN KHÔNG ĐƯỢC NÓI DỐI» — `npm run check:chip:ban` (mũi E, 12/09).
 *
 * Chạy qua run-vite (Viewer kéo theo asset/css):
 *   node scripts/retouch/run-vite.mjs scripts/retouch/check-chip-ban.ts
 *   node scripts/retouch/run-vite.mjs scripts/retouch/check-chip-ban.ts --phachoi   (đối chứng dương)
 *
 * VÌ SAO CÓ GATE NÀY. Chip xám góc trên-trái khung xem Retouch chỉ bật khi bộ điều phối xem
 * trước bận quá 400 ms (`phase === 'rendering' | 'warming'`) — một vòng HTTP dựng proxy 1600 px,
 * CHƯA hề chạm đĩa. Nó từng gọi `t('Rendering')`, mà khoá ấy bị `i18n.cut.ts` khai lại thành
 * «Đang xuất» (mảnh cut spread SAU base nên thắng), nên người dựng đọc được «Đang xuất» trong
 * lúc không có byte nào ra đĩa: đi tìm file không thấy, hoặc không dám đóng app vì tưởng đang có
 * lượt xuất chạy. Cùng lúc ấy câu `aria-live` ngay dưới lại đọc «Đang dựng bản xem trước» — MỘT
 * trạng thái, HAI lời khai, mắt và tai nói khác nhau.
 *
 * Bảng số không bắt được ca này (typecheck xanh, i18n xanh — khoá nào cũng có bản VI), nên phép
 * thử phải là HÀNH VI: mount `<Viewer/>` thật, đẩy vào đúng hai pha bận, chờ chip hiện, rồi đọc
 * CHÍNH chữ trên màn hình cùng câu trình đọc màn hình đang đọc.
 *
 * BA CHỐT, dùng chung một thân `soiChip()` với đối chứng:
 *   1. chip phải CÓ CHỮ (chip rỗng thì mọi so sánh dưới đây xanh vô nghĩa);
 *   2. chip phải nói ĐÚNG CÂU mà `aria-live` đang đọc — một trạng thái một lời khai;
 *   3. chip bận KHÔNG được nói chuyện XUẤT FILE (cấm chữ «xuất»): lúc nó hiện, đường ghi đĩa
 *      chưa hề được gọi.
 *
 * ĐỐI CHỨNG DƯƠNG (`--phachoi`): dựng lại đúng con bug 12/09 (chip «Đang xuất» + aria «Đang dựng
 * bản xem trước») và ca chip rỗng, đòi `soiChip()` ĐỎ ở đúng chốt. Bàn đo không nhìn thấy bug thì
 * chính bàn đo là bug.
 *
 * NO MILLISECOND CHECKS (§P-9 of `docs/BAY-CHUNG.md`): 400 ms is the CODE's threshold, and the
 * gate never compares clocks — it loops with a bounded turn count until the chip appears, and is red
 * only when the bound runs out and the chip is still missing.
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
g.URL.createObjectURL = () => 'blob:chipban';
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

/* ── MÁY SOI — một thân duy nhất cho cả DOM thật lẫn bản phá ────────────────────────────────── */

/** Trả mảng mã lỗi rỗng = xanh. `chip` là chữ trên chip, `aria` là câu trình đọc màn hình đọc. */
export function soiChip(chip: string, aria: string): string[] {
  const loi: string[] = [];
  if (chip.trim() === '') loi.push('[1] chip bận không có chữ nào');
  if (chip.trim() !== aria.trim()) {
    loi.push(`[2] mắt và tai khai khác nhau: chip «${chip.trim()}» ≠ aria-live «${aria.trim()}»`);
  }
  if (/xuất/i.test(chip)) {
    loi.push(`[3] chip bận nói chuyện XUẤT FILE («${chip.trim()}») trong khi chưa có byte nào ra đĩa`);
  }
  return loi;
}

/** Chữ trên chip bận: hộp chứa chấm `animate-pulse` ở góc trên-trái khung xem. */
function docChip(root: Element): string | null {
  const cham = root.querySelector('.animate-pulse.rounded-full');
  // CORE-01 (18/09): chip «đang vá» dùng chấm TĨNH (ảnh đã lên, tay đã rảnh) nên nhận diện bằng `data-dang-va`.
  const hop = cham?.parentElement ?? root.querySelector('[data-dang-va]');
  return hop ? (hop.textContent ?? '') : null;
}

function docAria(root: Element): string {
  return root.querySelector('[aria-live="polite"]')?.textContent ?? '';
}

export async function main() {
  const React = await import('react');
  const { act } = React as any;
  const { createRoot } = await import('react-dom/client');
  const { Viewer } = await import('../../src/components/Viewer');
  const { translate, getLang } = await import('../../src/lib/i18n');
  const t = (s: string) => translate(getLang(), s);

  const phaChoi = process.argv.includes('--phachoi');

  /* ── ĐỐI CHỨNG DƯƠNG ─────────────────────────────────────────────────────────────────────── */
  if (phaChoi) {
    console.log('PHÁ-01 · dựng lại con bug 12/09: chip «Đang xuất», aria «Đang dựng bản xem trước»');
    {
      const ket = soiChip('Đang xuất', 'Đang dựng bản xem trước');
      check('máy soi ĐỎ ở chốt [2] (hai lời khai)', ket.some((c) => c.startsWith('[2]')), ket.join(' | '));
      check('…và ĐỎ luôn ở chốt [3] (chip bận nói chuyện xuất file)', ket.some((c) => c.startsWith('[3]')));
    }
    console.log('PHÁ-02 · chip rỗng (ca xanh-vô-nghĩa)');
    {
      const ket = soiChip('', '');
      check('máy soi ĐỎ ở chốt [1] chứ không xanh', ket.some((c) => c.startsWith('[1]')), ket.join(' | '));
    }
    console.log('PHÁ-03 · đối chứng âm: cặp chữ ĐÚNG phải xanh');
    {
      const ket = soiChip('Đang dựng bản xem trước', 'Đang dựng bản xem trước');
      check('máy soi xanh cho cặp đúng (không phải cái gì cũng đỏ)', ket.length === 0, ket.join(' | '));
    }
    console.log(`\n${passed} ✓ · ${failed} ✗`);
    if (failed > 0) throw new Error(`check:chip:ban --phachoi ĐỎ — ${failed} ca hỏng`);
    return;
  }

  /* ── HAI PHA BẬN TRÊN CÂY REACT THẬT ─────────────────────────────────────────────────────── */
  const CA = [
    {
      ten: 'CHIP-01 · đang dựng bản xem trước (có ảnh cũ trên màn)',
      props: { previewState: { phase: 'rendering', since: Date.now() }, beforeUrl: 'blob:truoc' },
      cho: () => t('Rendering the preview'),
    },
    {
      ten: 'CHIP-02 · đang phân tích khuôn mặt (engine còn nguội, chưa có ảnh)',
      props: { previewState: { phase: 'warming' }, beforeUrl: null },
      cho: () => t('Analysing the face'),
    },
    {
      /* CORE-01 (18/09): khung đang hiện là BẢN TẠM (LaMa nền chưa về) — scheduler đã idle nhưng store khai
         `previewRefining`. Cùng hợp đồng với hai chip bận: có chữ, mắt = tai, không nói chuyện xuất file. */
      ten: 'CHIP-03 · đang vá chi tiết (khung tạm đã lên, engine còn vá — previewState idle)',
      props: { previewState: { phase: 'idle' }, refining: true, beforeUrl: 'blob:truoc', afterUrl: 'blob:sau' },
      cho: () => t('Refining details'),
    },
  ];

  for (const ca of CA) {
    console.log(ca.ten);
    const host: HTMLElement = win.document.createElement('div');
    win.document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () => { root.render(React.createElement(Viewer as any, ca.props as any)); });

    // Chờ chip hiện — quay vòng có TRẦN lượt, không so đồng hồ.
    let chip: string | null = null;
    for (let i = 0; i < 60 && chip === null; i += 1) {
      await act(async () => { await new Promise((r) => setTimeout(r, 25)); });
      chip = docChip(host);
    }
    check('chip bận có hiện ra (không có chip thì không đo được gì)', chip !== null, chip ?? 'vắng');

    const aria = docAria(host);
    const loi = soiChip(chip ?? '', aria);
    check('chip nói đúng câu aria-live đang đọc, và không nói chuyện xuất file',
      loi.length === 0, loi.length ? loi.join(' | ') : `«${(chip ?? '').trim()}»`);
    check('…và đúng câu mà trạng thái này PHẢI nói', (chip ?? '').trim() === ca.cho(),
      `${(chip ?? '').trim()} ⟂ ${ca.cho()}`);

    await act(async () => { root.unmount(); });
    host.remove();
  }

  // ĐỐI CHỨNG ÂM của CHIP-03: idle + KHÔNG vá ⇒ không chip nào, aria-live rỗng (chip không được đứng mãi).
  console.log('CHIP-04 · idle và không còn vá ⇒ không có chip, trình đọc màn hình im');
  {
    const host: HTMLElement = win.document.createElement('div');
    win.document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () => { root.render(React.createElement(Viewer as any, { previewState: { phase: 'idle' }, refining: false, beforeUrl: 'blob:truoc', afterUrl: 'blob:sau' } as any)); });
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    check('không chip, không câu aria', docChip(host) === null && docAria(host).trim() === '', `${docChip(host)} · «${docAria(host)}»`);
    await act(async () => { root.unmount(); });
    host.remove();
  }

  console.log(`\n${passed} ✓ · ${failed} ✗`);
  if (failed > 0) throw new Error(`check:chip:ban ĐỎ — ${failed} ca hỏng`);
}
