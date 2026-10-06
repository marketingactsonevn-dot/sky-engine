/**
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * GATE `check:retouch:chondom:hang` — HÀNG «SPOT MARKERS» KHÔNG ĐƯỢC ĐẾM NHẦM ẢNH (SPOT-01, 18/09)
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 *
 * VÌ SAO CÓ GATE NÀY. Hàng số dưới nút «Spot markers» (`panels/portrait/ChonDom.tsx`) ghép hai
 * thứ đến từ HAI NƠI KHÁC NHAU:
 *   · danh sách ỨNG VIÊN — bản trả về gần nhất của `POST /blemish/spots`, nằm trong
 *     `useChonDomStore` (trạng thái phiên, sống ngoài cây params);
 *   · danh sách LOẠI TRỪ — `params.blemish.spots_off` của ẢNH ĐANG MỞ.
 * Hai nguồn ấy đổi KHÔNG CÙNG LÚC. Lớp dấu trên khung xem tự gác bằng `shown.key === cacheKey`,
 * còn hàng này thì đọc thẳng store — và nó sống lâu hơn lớp dấu: panel Chân dung vẫn hiện khi chế
 * độ xem là before/split/ab, khi đang cắt, khi ảnh là canvas, những lúc `ChonDomOverlay` KHÔNG
 * mount nên không ai hỏi lại và không ai dọn.
 *
 * CON BUG 18/09 (lượt soi đối kháng bắt được): đổi ảnh ⇒ hàng ghép ứng viên của ảnh CŨ với loại
 * trừ của ảnh MỚI. Toạ độ của ảnh mới không rơi trúng đốm nào của ảnh cũ, nên MỌI loại trừ thành
 * «mồ côi» và hàng báo «n cần xem lại» — báo động giả trên một tấm ảnh chẳng có gì sai. Với lớp
 * dấu KHÔNG mount thì con số ấy đứng im vĩnh viễn. Bảng số không bắt được ca này (typecheck xanh,
 * `check:retouch:chondom` xanh — luật ghép vẫn đúng từng ô), nên phép thử phải là HÀNH VI: mount
 * hàng thật, đẩy store vào đúng cảnh ấy, rồi ĐỌC CHỮ trên màn.
 *
 * ĐO GÌ:
 *   HD-01  ảnh A, bản trả về của A ⇒ hàng nói đúng («n sẽ xoá · n giữ bằng tay»), KHÔNG «cần xem lại»;
 *   HD-02  ĐỔI SANG ẢNH B mà store còn bản trả về của A ⇒ hàng KHÔNG được báo «cần xem lại»;
 *   HD-03  lớp dấu KHÔNG mount (bản trả về đứng im) ⇒ vẫn không báo động giả, kể cả sau nhiều lượt;
 *   HD-04  `faces === 0` của ảnh A không được đọc thành «No face found» của ảnh B;
 *   HD-05  câu lỗi của ảnh A không được treo sang ảnh B;
 *   HD-90  ĐỐI CHỨNG ĐỎ: bản đọc store KHÔNG gác theo ảnh (đúng mã trước lượt soi) PHẢI báo
 *          «cần xem lại» ở HD-02 — bàn đo không nhìn thấy bug thì chính bàn đo là bug.
 *
 * DÙNG:  npm run check:retouch:chondom:hang
 */
import { moMoiTruong } from '../cut/dom-that';

const { win } = moMoiTruong();
const g: any = globalThis;
g.IS_REACT_ACT_ENVIRONMENT = true;
g.window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
g.matchMedia = g.window.matchMedia;
g.window.requestAnimationFrame = (cb: any) => setTimeout(() => cb(Date.now()), 0);
g.window.cancelAnimationFrame = (id: any) => clearTimeout(id);
g.requestAnimationFrame = g.window.requestAnimationFrame;
g.cancelAnimationFrame = g.window.cancelAnimationFrame;
class RO { observe() {} unobserve() {} disconnect() {} }
g.window.ResizeObserver = RO; g.ResizeObserver = RO;
g.localStorage = g.window.localStorage;

let hong = 0;
function bao(ma: string, ok: boolean, chu: string): void {
  if (!ok) hong += 1;
  console.log(`  ${ok ? '✓' : '✗'} ${ma}  ${chu}`);
}

/** Ứng viên giả — đủ trường của `BlemishSpot`, toạ độ ở hệ khung chuẩn hoá. */
function dom(x: number, y: number, r = 0.003): any {
  return { x, y, r, kind: 'freckle', score: 0.05, large: false, face: 0, state: 'remove' };
}

/** `run-vite.mjs` gọi ĐÚNG hàm này (`await mod.main?.()`) rồi mới đóng module runner. */
export async function main(): Promise<void> {
  console.log('\n══ GATE HÀNG «SPOT MARKERS» ĐẾM ĐÚNG ẢNH — check:retouch:chondom:hang ══');

  const React = await import('react');
  const { act } = React as any;
  const { createRoot } = await import('react-dom/client');
  const { HangChonDom } = await import('../../src/components/panels/portrait/ChonDom');
  const { useChonDomStore } = await import('../../src/store/useChonDomStore');
  const { useStore } = await import('../../src/store/useStore');
  const { defaultParams, writeParam } = await import('../../src/lib/types');
  const { translate, getLang } = await import('../../src/lib/i18n');
  const t = (s: string) => translate(getLang(), s);

  /* Hai ảnh. A: không loại trừ nào. B: BA đốm giữ bằng tay — và cả ba đều hợp lệ trên ảnh B. */
  const OFF_B = [0.31, 0.44, 0.003, 0.52, 0.38, 0.003, 0.64, 0.51, 0.003];
  const mkParams = (off: number[]) => {
    let p = writeParam(defaultParams(), 'blemish.blemish_amount', 60);
    p = writeParam(p, 'blemish.spots_off', off as never);
    return p;
  };
  const anhA: any = { id: 'A', path: '/kho/a.jpg', params: mkParams([]), rating: 0, cull: 'none' };
  const anhB: any = { id: 'B', path: '/kho/b.jpg', params: mkParams(OFF_B), rating: 0, cull: 'none' };

  /* Bản trả về của ẢNH A: 12 ứng viên nằm ở một vùng KHÁC hẳn ba loại trừ của ảnh B. */
  const kqA = {
    w: 1066, h: 1598, faces: 1, rev: 'aaa', ms: 1, coordinate_space: 'x', orphans: [],
    spots: Array.from({ length: 12 }, (_, i) => dom(0.10 + i * 0.004, 0.12 + i * 0.004)),
  };
  /* Bản trả về của ẢNH B: 9 ứng viên, BA trong số đó đúng chỗ ba loại trừ ⇒ 0 mồ côi. */
  const kqB = {
    w: 1066, h: 1598, faces: 1, rev: 'bbb', ms: 1, coordinate_space: 'x', orphans: [],
    spots: [dom(0.31, 0.44), dom(0.52, 0.38), dom(0.64, 0.51),
      ...Array.from({ length: 6 }, (_, i) => dom(0.70 + i * 0.01, 0.20 + i * 0.01))],
  };

  await act(async () => {
    useStore.setState({ photos: { A: anhA, B: anhB }, photoIds: ['A', 'B'], photoId: 'A' } as any);
    useChonDomStore.setState({ bat: true, ketQua: null, anh: null, dangDo: false, loi: null });
  });

  /* `ctx` tối thiểu — hàng chỉ đọc năm lá của nhóm `blemish` từ ẢNH ĐANG MỞ. */
  const ctx: any = {
    get: (k: string) => {
      const s = useStore.getState() as any;
      const p = s.photos[s.photoId].params;
      const [gid, key] = k.split('.');
      return p[gid][key];
    },
    set: () => {},
  };

  const host = win.document.createElement('div');
  win.document.body.appendChild(host);
  const root = createRoot(host);
  await act(async () => { root.render(React.createElement(HangChonDom, { ctx, disabled: false })); });

  const doc = (): string => host.querySelector('[aria-live="polite"]')?.textContent ?? '';
  const XEM_LAI = t('{n} to review').replace('{n}', '').trim();
  const coXemLai = () => XEM_LAI.length > 0 && doc().includes(XEM_LAI);

  /* ── HD-01 — ảnh A với bản trả về của chính nó ─────────────────────────────────────────── */
  await act(async () => { useChonDomStore.getState().datKetQua('/kho/a.jpg', kqA as any); });
  const chuA = doc();
  bao('HD-01', chuA.includes(t('{n} to remove').replace('{n}', '12')) && !coXemLai(),
    `ảnh A (12 ứng viên, 0 loại trừ) ⇒ «${chuA}»`);

  /* ── HD-02 — ĐỔI SANG ẢNH B, store còn bản trả về của A ────────────────────────────────── */
  await act(async () => { useStore.setState({ photoId: 'B' } as any); });
  const chuB = doc();
  bao('HD-02', !coXemLai(),
    `đổi sang ảnh B (3 đốm giữ tay, đều hợp lệ) trong lúc store còn bản trả về của A ⇒ «${chuB}»`
    + ' — không được có «cần xem lại»');
  bao('HD-02b', chuB.includes(t('{n} kept by hand').replace('{n}', '3')),
    `vẫn nói đúng số đốm giữ tay của ảnh B (đọc từ params, không từ store) ⇒ «${chuB}»`);

  /* ĐỐI CHỨNG DƯƠNG: khi bản trả về ĐÚNG của ảnh B về tới, hàng phải đếm được — nếu không thì
     hai phép trên xanh chỉ vì hàng câm, chứ không vì nó gác đúng. */
  await act(async () => { useChonDomStore.getState().datKetQua('/kho/b.jpg', kqB as any); });
  const chuB1 = doc();
  bao('HD-02c', chuB1.includes(t('{n} to remove').replace('{n}', '6')) && !coXemLai(),
    `bản trả về của chính ảnh B về tới ⇒ «${chuB1}» (9 ứng viên − 3 đã tắt tay = 6 sẽ xoá, 0 mồ côi)`);

  /* ── HD-03 — lớp dấu KHÔNG mount: bản trả về đứng im qua nhiều lượt đổi ảnh ─────────────── */
  let xau = 0;
  for (const id of ['A', 'B', 'A', 'B']) {
    await act(async () => { useStore.setState({ photoId: id } as any); });
    if (id === 'B' && coXemLai()) xau += 1;
  }
  bao('HD-03', xau === 0,
    `qua 4 lượt đổi ảnh mà KHÔNG ai cập nhật store (lớp dấu không mount) — ${xau} lượt báo động giả`);

  /* ── HD-04 — «No face found» của ảnh A không được đọc sang ảnh B ────────────────────────── */
  await act(async () => {
    useStore.setState({ photoId: 'A' } as any);
    useChonDomStore.getState().datKetQua('/kho/a.jpg', { ...kqA, faces: 0, spots: [] } as any);
  });
  const khongMat = doc();
  await act(async () => { useStore.setState({ photoId: 'B' } as any); });
  const chuB2 = doc();
  bao('HD-04', khongMat.includes(t('No face found')) && !chuB2.includes(t('No face found')),
    `ảnh A không mặt ⇒ «${khongMat}»; đổi sang ảnh B ⇒ «${chuB2}»`);

  /* ── HD-05 — câu lỗi của ảnh A không treo sang ảnh B ────────────────────────────────────── */
  await act(async () => {
    useStore.setState({ photoId: 'A' } as any);
    useChonDomStore.getState().datKetQua('/kho/a.jpg', null);
    useChonDomStore.getState().datLoi('ECONNREFUSED');
  });
  const loiA = doc();
  await act(async () => { useStore.setState({ photoId: 'B' } as any); });
  const chuB3 = doc();
  bao('HD-05', loiA.includes(t('Spot list request failed')) && !chuB3.includes(t('Spot list request failed')),
    `lỗi ở ảnh A ⇒ «${loiA}»; đổi sang ảnh B ⇒ «${chuB3}»`);

  /* ── HD-90 — ĐỐI CHỨNG ĐỎ: bản KHÔNG gác theo ảnh (mã trước lượt soi 18/09) ─────────────── */
  const { bangDom } = await import('../../src/lib/chonDom');
  const khongGac = bangDom(
    kqA.spots as any, OFF_B, { acne_weight: 100, freckle_weight: 100, remove_moles: false },
    kqA.w, kqA.h,
  );
  bao('HD-90', khongGac.moCoi.length === 3,
    `đối chứng đỏ: ghép ứng viên ảnh A với loại trừ ảnh B cho ${khongGac.moCoi.length} mồ côi`
    + ' (phải = 3 — đó ĐÚNG là con số báo động giả mà hàng từng in ra)');

  await act(async () => { root.unmount(); });
  console.log(hong === 0 ? '\n  ✓ XANH\n' : `\n  ✗ ĐỎ — ${hong} phép hỏng\n`);
  process.exit(hong === 0 ? 0 : 1);
}

/* KHÔNG gọi `main()` ở tầng module: `run-vite.mjs` đóng module runner ngay khi thân module chạy
   xong, nên một `void main()` trần chết giữa chừng ở lượt `await import` đầu tiên — và chết ÊM,
   tiến trình vẫn ra mã 0 sau đúng một dòng tiêu đề. Đó là «xanh vì câm», đúng thứ gate này đi
   bắt. `main` ném thì run-vite để lỗi nổi lên và mã thoát khác 0. */
