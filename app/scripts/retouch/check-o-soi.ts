/**
 * GATE «Ô SOI 1:1 — SỔ objectURL PHẢI CÂN» — `check:retouch:osoi` (12/09, phát hiện C58).
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * CÂU HỎI GATE NÀY HỎI
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * `useTile` là chỗ DUY NHẤT trong Retouch tự tay cầm `URL.createObjectURL`. Mỗi ô 1:1 là một blob
 * PNG vài MB, và trình duyệt KHÔNG thu hồi hộ: một objectURL không có ai `revokeObjectURL` là vài
 * MB nằm lại trong webview tới lúc đóng app. Đầu `src/lib/api.ts` đã ghi sẵn cái giá của lớp lỗi
 * này («Twenty-five sliders × one preview per release is a leak that runs out of memory inside a
 * session»), nên câu hỏi đo được là một con số nguyên:
 *
 *     SỐ LẦN createObjectURL  −  SỐ LẦN revokeObjectURL   ==  0   sau khi ô đã chết?
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * CON BUG ĐƯỢC DỰNG LẠI Ở ĐÂY (OS-02)
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * Nhánh dọn lúc unmount của `useTile` làm ba việc — clearTimeout, `dangBay.current?.ac.abort()`,
 * revoke `urlRef` — nhưng KHÔNG đặt `dangBay.current = null`. Nhánh `.then` thì gác bằng
 * `if (dangBay.current !== phien) return;`. Sau unmount `dangBay.current` VẪN LÀ `phien`, nên cửa
 * ấy MỞ.
 *
 * Khe thời gian có thật: `api.ts::tile()` chỉ resolve SAU `await response.blob()`, tức blob đã đọc
 * xong rồi mới tới lượt `.then` của hook chạy trong một microtask sau. `ac.abort()` bắn vào một
 * fetch ĐÃ HOÀN TẤT là lệnh rỗng. Thế là `.then` sinh một `createObjectURL` MỚI, gán vào `urlRef`
 * của một component đã chết — không còn ai cầm đường để revoke nó nữa.
 *
 * Kịch bản thật: Boss soi 1:1 một tấm 44,8 MP; đúng lúc ô về thì bấm đổi workspace sang Fast Cut,
 * `Viewer` unmount. Vài chục lượt như vậy trong một buổi soi da là vài trăm MB không ai đòi lại.
 *
 * Bàn đo tái dựng đúng khe ấy bằng cách CẦM TAY lời hứa của `fetch`: ô được xin, unmount, RỒI mới
 * nhả blob. Không mock `apiTile` — `fetch` bị thay, nên cả `api.ts::tile` chạy thật, kể cả nhánh
 * đọc `X-Retouch-Meta` và `await response.blob()`.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * ĐỐI CHỨNG DƯƠNG — CHẠY MỖI LƯỢT (OS-01), VÌ SỐ 0 CỦA MỘT MÁY ĐO HỎNG TRÔNG Y HỆT SỐ 0 ĐÚNG
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * Một bàn đo không bao giờ gọi tới `.then` cũng cho ra «0 rò». Nên TRƯỚC phép OS-02, gate chạy
 * ĐƯỜNG BÌNH THƯỜNG: mount → xin ô → nhả blob → đòi `createObjectURL` đã được gọi ĐÚNG 1 lần và
 * `state.url` có mặt. Ra 0 ở đó là máy đo chưa sống ⇒ cả lượt bị VỨT (ném lỗi), không nộp số.
 * Rồi mới unmount và đòi sổ cân — vế ấy canh luôn nhánh dọn vẫn revoke tấm ĐANG hiển thị.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * StrictMode — REQUIRED (§C-45 of `docs/BAY-CHUNG.md`)
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * `useTile` là một hook có nhánh dọn CHẠM `URL.revokeObjectURL`, tức đúng nhóm mà luật 08/09 bắt
 * mount dưới `React.StrictMode`. Lượt gắn → dọn → gắn lại của StrictMode chính là thứ hay làm sổ
 * lệch một đơn vị; OS-00 đòi chính lượt ấy không tự nó làm phép đếm sai (chưa xin ô nào thì sổ
 * phải còn trắng: 0 tạo · 0 thu).
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * SỐ ĐO — CÙNG MÁY, CÙNG LƯỢT (12/09)
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 *                                        BEFORE                    SAU
 *   OS-02 · tạo − thu sau unmount              1                    0
 *   OS-01 · tạo trên đường bình thường         1                    1   (đối chứng dương)
 *
 * Chạy: node scripts/retouch/run-vite.mjs scripts/retouch/check-o-soi.ts
 */
import { moMoiTruong } from '../cut/dom-that';

const { win } = moMoiTruong();
const g: any = globalThis;
g.IS_REACT_ACT_ENVIRONMENT = true;

/* ── SỔ objectURL ───────────────────────────────────────────────────────────────────────────
   Đếm trên CẢ HAI cửa (`globalThis.URL` và `window.URL`): mã chạy qua vite-ssr đọc `URL` toàn
   cục, còn jsdom mang một `URL` riêng — vá một cửa là đếm hụt mà không ai biết. */
let soTao = 0;
let soThu = 0;
const dangSong = new Set<string>();
let stt = 0;
const tao = (_blob: unknown): string => {
  stt += 1;
  soTao += 1;
  const u = `blob:sky-o-soi/${stt}`;
  dangSong.add(u);
  return u;
};
const thu = (u: string): void => {
  soThu += 1;
  dangSong.delete(u);
};
for (const doiTuong of [g.URL, win.URL]) {
  if (!doiTuong) continue;
  doiTuong.createObjectURL = tao;
  doiTuong.revokeObjectURL = thu;
}
const xoaSo = () => {
  soTao = 0;
  soThu = 0;
  dangSong.clear();
};

/* ── FETCH CẦM TAY ──────────────────────────────────────────────────────────────────────────
   `api.ts::tile` chạy THẬT; chỉ tầng mạng bị thay. `nhaO()` là cái van: gọi nó mới là lúc blob
   về. Không gọi = ô còn đang bay, đúng trạng thái cần cho khe microtask của OS-02. */
let moVan: ((r: unknown) => void) | null = null;
let soLanXin = 0;
const META = {
  x: 400, y: 300, w: 1536, h: 1152, frameWidth: 4000, frameHeight: 3000,
};
g.fetch = (_url: string, _init?: any) => {
  soLanXin += 1;
  return new Promise((resolve) => {
    moVan = () => resolve({
      ok: true,
      status: 200,
      statusText: 'OK',
      headers: { get: (t: string) => (t === 'X-Retouch-Meta' ? JSON.stringify(META) : null) },
      blob: async () => ({ size: 3_145_728, type: 'image/png' }),
    });
  });
};
/** Nhả blob rồi để mọi microtask của chuỗi `.then` chạy hết. */
async function nhaO(): Promise<void> {
  moVan?.(undefined);
  moVan = null;
  for (let i = 0; i < 8; i += 1) await Promise.resolve();
  await new Promise((r) => setTimeout(r, 0));
}

const loi: string[] = [];
let dat = 0;
const bao = (ma: string, ok: boolean, chiTiet: string) => {
  console.log(`  ${ok ? '✓' : '✗'} ${ma} — ${chiTiet}`);
  if (ok) dat += 1;
  else loi.push(`${ma}: ${chiTiet}`);
};

/** Hoãn của hook là 220 ms thật; chờ dư một chút rồi để React xả hàng đợi. */
const cho = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function main(): Promise<void> {
  const React = await import('react');
  const { createRoot } = await import('react-dom/client');
  const { act } = await import('react');
  const { useTile } = await import('../../src/retouch/preview/useTile');
  const { setBaseUrl } = await import('../../src/lib/api');
  setBaseUrl('http://127.0.0.1:9');

  let trangThai: any = null;
  const O = () => {
    trangThai = useTile({
      path: '/anh/demo_train_1.JPG',
      params: { exposure: 0.2 },
      view: [0.1, 0.1, 0.3, 0.3],
      frame: { w: 4000, h: 3000 },
      enabled: true,
    });
    return React.createElement('div', { 'data-url': trangThai.url ?? '' });
  };

  /** Một lượt: mount dưới StrictMode → chờ hoãn → (tuỳ) unmount → nhả blob. */
  async function motLuot(unmountTruocKhiVe: boolean) {
    xoaSo();
    soLanXin = 0;
    trangThai = null;
    const hop = win.document.createElement('div');
    win.document.body.appendChild(hop);
    const root = createRoot(hop);
    await act(async () => {
      root.render(React.createElement(React.StrictMode, null, React.createElement(O)));
    });
    const soSauMount = { tao: soTao, thu: soThu };
    await act(async () => { await cho(280); });
    if (unmountTruocKhiVe) await act(async () => { root.unmount(); });
    await act(async () => { await nhaO(); });
    return { root, hop, soSauMount };
  }

  console.log('Ô SOI 1:1 — SỔ objectURL');

  // ── OS-00 · StrictMode không tự làm sổ lệch ────────────────────────────────────────────────
  // (đo ngay sau mount, lúc chưa ô nào được xin: lượt gắn→dọn→gắn lại phải để sổ trắng)
  const binhThuong = await motLuot(false);
  bao(
    'OS-00',
    binhThuong.soSauMount.tao === 0 && binhThuong.soSauMount.thu === 0,
    `lượt mount/dọn/mount lại của StrictMode: tạo ${binhThuong.soSauMount.tao} · thu ${binhThuong.soSauMount.thu} (chờ 0 · 0)`,
  );

  // ── OS-01 · ĐỐI CHỨNG DƯƠNG: bàn đo có thấy đường bình thường không ────────────────────────
  const thayDuongThuong = soLanXin === 1 && soTao === 1 && typeof trangThai?.url === 'string' && trangThai.url !== null;
  bao(
    'OS-01',
    thayDuongThuong,
    `đường bình thường: ${soLanXin} lượt xin · ${soTao} objectURL · url=${String(trangThai?.url)}`,
  );
  if (!thayDuongThuong) {
    throw new Error('OS-01 đỏ ⇒ bàn đo không thấy cả đường bình thường; mọi số dưới đây vô nghĩa.');
  }
  // Dọn lúc unmount phải thu hồi tấm ĐANG hiển thị — vế kia của cùng một sổ.
  await act(async () => { binhThuong.root.unmount(); });
  bao(
    'OS-01b',
    soTao - soThu === 0,
    `unmount khi ô đang hiển thị: tạo ${soTao} − thu ${soThu} = ${soTao - soThu} (chờ 0)`,
  );
  binhThuong.hop.remove();

  // ── OS-02 · CON BUG: ô về ĐÚNG khe microtask sau unmount ───────────────────────────────────
  const dua = await motLuot(true);
  const du = soTao - soThu;
  bao(
    'OS-02',
    du === 0,
    `ô về sau unmount: tạo ${soTao} − thu ${soThu} = ${du} objectURL rò (chờ 0); còn sống: ${[...dangSong].join(', ') || 'không'}`,
  );
  dua.hop.remove();

  console.log(`\n${dat} ✓ · ${loi.length} ✗`);
  if (loi.length) throw new Error(`check:retouch:osoi ĐỎ — ${loi.length} ca hỏng:\n  ${loi.join('\n  ')}`);
}
