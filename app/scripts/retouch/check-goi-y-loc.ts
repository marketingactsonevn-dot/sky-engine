/**
 * GATE `check:goiyloc` — GỢI Ý LỌC ẢNH phía app (HM-AI-04). Phía engine: `check:cull`.
 *
 *   A. `docGoiY` — cửa kiểm DUY NHẤT: cờ lạ bị bỏ, số không hữu hạn bị bỏ, sai hình ⇒ «chưa chấm».
 *   B. `datGoiY` CHỈ ghi `Photo.goiY`: cờ Giữ/Loại, `dirty`, `renderRev`, lịch sử undo 0 đổi
 *      (luật 🅥2 — máy gợi ý, Boss quyết). Bộ lọc `'goiY'` + số đếm `goiY`/`daCham`.
 *   C. Phiên Retouch: ảnh CHƯA chấm ⇒ tài liệu trùng từng byte với trước (không mọc khoá); có chấm
 *      ⇒ đi vào/ra file; `goiY` hỏng trong file ⇒ bỏ trường, giữ ảnh; `restoreSession` đắp lại.
 *   D. Lượt chấm (`useGoiYLocStore`) trên engine GIẢ: SSE 2 khung → huy hiệu; khung lỡ rơi được vá
 *      bằng `GET /cull/{id}`; ảnh engine bỏ qua được đếm; canvas không bị gửi đi.
 *   E. UI: engine thiếu cờ `goiYLoc` ⇒ mục không vẽ gì; có cờ ⇒ nút «Tìm ảnh nên xem lại»; đã chấm ⇒
 *      lựa chọn «Nên xem lại — N» bấm được; huy hiệu ô ảnh kể lý do.
 */
import { moMoiTruong } from '../cut/dom-that';

moMoiTruong();
const g: any = globalThis;
g.IS_REACT_ACT_ENVIRONMENT = true;
g.URL.createObjectURL = () => `blob:x/${Math.random()}`;
g.URL.revokeObjectURL = () => {};

let failed = 0;
let passed = 0;
function check(name: string, ok: boolean, detail = ''): void {
  if (ok) { passed += 1; console.log(`  ✓ ${name}${detail ? ' — ' + detail : ''}`); }
  else { failed += 1; console.log(`  ✗ ${name}${detail ? ' — ' + detail : ''}`); }
}

export async function main() {
  const React = await import('react');
  const { act } = React;
  const { createRoot } = await import('react-dom/client');
  const { useStore, visiblePhotoIds, makeCullCounts } = await import('../../src/store/useStore');
  const { docGoiY, coGoiY } = await import('../../src/lib/goiYLoc');
  const { buildRetouchSessionDoc, parseRetouchSessionDoc } = await import('../../src/lib/sessionPersist');
  const { setBaseUrl } = await import('../../src/lib/api');
  const { useGoiYLocStore } = await import('../../src/store/useGoiYLocStore');
  const { GoiYBadge, GoiYLocMuc } = await import('../../src/components/GoiYLoc');
  const st = () => useStore.getState();

  console.log('A · docGoiY — cửa kiểm duy nhất');
  {
    const ok = docGoiY({ v: 1, mat: 2, co: ['mat-nham', 'la-lam', 'toi'], diem: { nham: 0.8, x: Number.NaN, y: 'a' } });
    check('cờ lạ bị bỏ, cờ biết giữ đúng thứ tự', JSON.stringify(ok?.co) === '["mat-nham","toi"]', JSON.stringify(ok));
    check('số không hữu hạn / không phải số bị bỏ', JSON.stringify(ok?.diem) === '{"nham":0.8}');
    check('sai hình ⇒ undefined', docGoiY(null) === undefined && docGoiY({ co: [] }) === undefined && docGoiY([1]) === undefined);
    check('co rỗng = đã chấm, KHÔNG có gợi ý', coGoiY(docGoiY({ v: 1, mat: 1, co: [], diem: {} })) === false);
  }

  console.log('B · datGoiY chỉ ghi nhãn của máy; bộ lọc + số đếm');
  st().removeAllPhotos();
  st().addPhotos(['/g/A.jpg', '/g/B.jpg', '/g/C.jpg', '/g/D.jpg']);
  const ids = st().photoIds;
  st().togglePick([ids[0]]);
  st().toggleReject([ids[1]]);
  {
    const truoc = ids.map((id) => ({ cull: st().photos[id].cull, dirty: st().photos[id].dirty, rev: st().photos[id].renderRev }));
    const lichSu = st().history.length;
    st().datGoiY({
      [ids[0]]: { v: 1, mat: 1, co: ['mat-nham'], diem: { nham: 0.8 } },
      [ids[1]]: { v: 1, mat: 1, co: [], diem: {} },
      [ids[2]]: { v: 1, mat: 1, co: ['mo-net', 'toi'], diem: {} },
      '/khong/co.jpg': { v: 1, mat: 0, co: ['toi'], diem: {} },
    });
    const sau = ids.map((id) => ({ cull: st().photos[id].cull, dirty: st().photos[id].dirty, rev: st().photos[id].renderRev }));
    check('cờ Giữ/Loại · dirty · renderRev KHÔNG đổi', JSON.stringify(truoc) === JSON.stringify(sau), JSON.stringify(sau));
    check('không thêm bước undo', st().history.length === lichSu, `${lichSu} → ${st().history.length}`);
    check('id lạ bị bỏ qua, không mọc ảnh', !st().photos['/khong/co.jpg'] && st().photoIds.length === 4);
    st().setStripFilter('goiY');
    const thay = visiblePhotoIds(st());
    check('lọc «Gợi ý» = đúng hai tấm có cờ', JSON.stringify(thay) === JSON.stringify([ids[0], ids[2]]), JSON.stringify(thay));
    st().setStripFilter('all');
    const dem = makeCullCounts()(st());
    check('đếm goiY = 2, daCham = 3', dem.goiY === 2 && dem.daCham === 3, JSON.stringify(dem));
  }

  console.log('C · phiên Retouch: vắng ⇒ trùng byte; có ⇒ vào/ra; hỏng ⇒ bỏ trường');
  {
    const doc = buildRetouchSessionDoc(st() as any);
    const anhD = doc.photos.find((p) => p.path === ids[3])!;
    check('ảnh CHƯA chấm không mọc khoá goiY', !('goiY' in anhD), JSON.stringify(Object.keys(anhD)));
    const text = JSON.stringify(doc);
    const lai = parseRetouchSessionDoc(text);
    check('gợi ý đi vào/ra file', JSON.stringify(lai.photos.map((p) => p.goiY?.co ?? null))
      === JSON.stringify([['mat-nham'], [], ['mo-net', 'toi'], null]));
    check('goiY không lọt vào túi trường lạ', !lai.truongLa, JSON.stringify(lai.truongLa ?? null));
    const hong = JSON.parse(text);
    hong.photos[0].goiY = { co: 'x' };
    const laiHong = parseRetouchSessionDoc(JSON.stringify(hong));
    check('goiY hỏng ⇒ bỏ trường, giữ ảnh', laiHong.photos.length === 4 && laiHong.photos[0].goiY === undefined);
    st().removeAllPhotos();
    st().restoreSession(lai);
    check('restoreSession đắp lại goiY + giữ cờ', st().photos[ids[0]]?.goiY?.co[0] === 'mat-nham' && st().photos[ids[0]]?.cull === 'pick');
  }

  console.log('D · lượt chấm trên engine giả (SSE + vá + bỏ qua)');
  {
    st().removeAllPhotos();
    st().addPhotos(['/h/1.jpg', '/h/2.jpg', '/h/3.jpg']);
    st().startBlankCanvas({ w: 100, h: 100, background: { type: 'white' } });
    const tatCa = st().photoIds;
    const gui: string[][] = [];
    const enc = new TextEncoder();
    setBaseUrl('http://engine.gia');
    g.fetch = async (url: string, init?: RequestInit) => {
      const u = new URL(url);
      if (u.pathname === '/cull' && init?.method === 'POST') {
        gui.push(JSON.parse(String(init.body)).paths);
        return new Response(JSON.stringify({ id: 'j1', state: 'queued', done: 0, total: 3, error: null, outputs: [], skipped: [] }), { status: 202 });
      }
      if (u.pathname === '/cull/j1/events') {
        const khung = [
          { type: 'start', jobId: 'j1', total: 3 },
          { type: 'progress', jobId: 'j1', done: 1, total: 3, path: '/h/1.jpg', goiY: { v: 1, mat: 1, co: ['mat-nham'], diem: {} } },
          { type: 'progress', jobId: 'j1', done: 2, total: 3, path: '/h/2.jpg' },
          { type: 'done', jobId: 'j1', state: 'done', error: null },
        ];
        return new Response(new ReadableStream({
          start(c) { for (const k of khung) c.enqueue(enc.encode(`data: ${JSON.stringify(k)}\n\n`)); c.close(); },
        }), { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
      }
      if (u.pathname === '/cull/j1') {
        // Khung của /h/3 «rơi» trên SSE — chỉ có trong outputs cuối.
        return new Response(JSON.stringify({
          id: 'j1', state: 'done', done: 3, total: 3, error: null,
          outputs: [{ path: '/h/1.jpg', goiY: { v: 1, mat: 1, co: ['mat-nham'], diem: {} } },
                    { path: '/h/3.jpg', goiY: { v: 1, mat: 1, co: ['chay'], diem: {} } }],
          skipped: [{ name: '2.jpg', path: '/h/2.jpg', error: 'ValueError' }],
        }), { status: 200 });
      }
      return new Response(JSON.stringify({ error: 'không có route' }), { status: 404 });
    };
    await useGoiYLocStore.getState().batDau(tatCa);
    const z = useGoiYLocStore.getState();
    check('chỉ gửi ảnh có file (canvas bị loại)', JSON.stringify(gui) === JSON.stringify([['/h/1.jpg', '/h/2.jpg', '/h/3.jpg']]), JSON.stringify(gui));
    check('trạng thái xong, đếm 1 ảnh bỏ qua', z.trangThai === 'xong' && z.boQua === 1 && z.done === 3, JSON.stringify({ t: z.trangThai, b: z.boQua, d: z.done }));
    check('khung SSE → goiY của ảnh 1', st().photos['/h/1.jpg']?.goiY?.co[0] === 'mat-nham');
    check('khung lỡ rơi được vá từ GET cuối (ảnh 3)', st().photos['/h/3.jpg']?.goiY?.co[0] === 'chay');
    check('ảnh engine bỏ qua vẫn «chưa chấm»', st().photos['/h/2.jpg']?.goiY === undefined);
    check('không đụng cờ Giữ/Loại', ['/h/1.jpg', '/h/3.jpg'].every((id) => st().photos[id].cull === 'none'));
  }

  console.log('E0 · danh sách dải phim có nhớ phải ĐỔI khi goiY đổi (không thì huy hiệu không bao giờ hiện)');
  {
    const { makeFilmstripSelector } = await import('../../src/lib/filmstripList');
    const sel = makeFilmstripSelector();
    const a = sel(st());
    check('không đổi gì ⇒ trả mảng CŨ', sel(st()) === a);
    st().datGoiY({ '/h/2.jpg': { v: 1, mat: 1, co: [], diem: {} } });
    const b = sel(st());
    check('goiY của một ảnh đổi ⇒ mảng MỚI, mang goiY mới', b !== a && b.find((p) => p.id === '/h/2.jpg')?.goiY?.v === 1);
  }

  console.log('E · UI: cờ engine · nút chấm · lựa chọn lọc · huy hiệu');
  {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    const dem = makeCullCounts()(st());
    await act(async () => { useStore.setState({ health: { ok: true, features: [] } as any }); });
    await act(async () => { root.render(React.createElement(GoiYLocMuc, { counts: dem })); });
    check('engine thiếu cờ goiYLoc ⇒ mục không vẽ gì', host.innerHTML === '', host.innerHTML.slice(0, 80));
    await act(async () => { useStore.setState({ health: { ok: true, features: ['goiYLoc'] } as any }); });
    await act(async () => { root.render(React.createElement(GoiYLocMuc, { counts: { ...dem } })); });
    const nut = [...host.querySelectorAll('button')].find((b) => /Find photos to review|Tìm ảnh nên xem lại/.test(b.textContent ?? ''));
    check('có cờ ⇒ nút «Tìm ảnh nên xem lại»', !!nut);
    check('câu «chỉ là gợi ý» luôn đứng dưới nút', /nothing is rejected automatically|máy không tự loại/.test(host.textContent ?? ''));
    const radio = host.querySelector('[role="radio"]') as HTMLButtonElement | null;
    check('đã chấm ⇒ lựa chọn «Nên xem lại — 2»', !!radio && /— 2$/.test(radio.getAttribute('aria-label') ?? ''), radio?.getAttribute('aria-label') ?? '');
    await act(async () => { radio?.click(); });
    check('bấm ⇒ bộ lọc dải phim = goiY', st().stripFilter === 'goiY');
    await act(async () => { st().setStripFilter('all'); });
    await act(async () => { root.render(React.createElement(GoiYLocMuc, { counts: { ...dem, daCham: 0, goiY: 0 } })); });
    check('chưa chấm tấm nào ⇒ KHÔNG có lựa chọn lọc (popover y như cũ)', !host.querySelector('[role="radio"]'));
    await act(async () => { root.render(React.createElement(GoiYBadge, { goiY: st().photos['/h/1.jpg'].goiY })); });
    const hh = host.querySelector('[role="img"]');
    check('huy hiệu ô ảnh kể lý do', /Eyes may be closed|Mắt có thể nhắm/.test(hh?.getAttribute('title') ?? ''), hh?.getAttribute('title') ?? '');
    await act(async () => { root.render(React.createElement(GoiYBadge, { goiY: st().photos['/h/2.jpg'].goiY })); });
    check('ảnh không cờ ⇒ không huy hiệu', !host.querySelector('[role="img"]'));
    await act(async () => { root.unmount(); });
  }

  console.log(`\n${passed} ✓ · ${failed} ✗`);
  if (failed > 0) throw new Error(`check:goiyloc ĐỎ — ${failed} ca hỏng`);
}
