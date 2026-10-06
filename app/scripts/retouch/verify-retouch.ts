/**
 * GATE RETOUCH FRONT — chạy qua vite (`run-vite.mjs`) vì store đọc `import.meta.env`.
 *
 *   npm run check:retouch
 *
 * Mỗi ca là một bug ĐÃ TÁI HIỆN ĐỎ trước khi sửa (22/08); gate giữ cho nó không quay lại:
 *   RT-01  focus đang ở <input type=range> (vừa kéo thanh trượt) → ⌘Z, phím số vẫn phải ăn.
 *   RT-06  áp preset cho N ảnh = MỘT bước undo; ⌘Z trả lại cả lô, không nhảy ảnh, không cắt lịch sử cũ.
 *   RT-06b mốc «before» của một cú kéo là trạng thái TRƯỚC tick drag đầu (undo về 0, không về giá trị kéo).
 *   RT-06c hai ảnh xen kẽ: undo bước của ảnh B trả lại B, không áp ảnh chụp của A.
 *   PF-03  một khung preview về = MỘT lượt ghi store (applyAfter + idle gộp), idle→idle không ghi.
 *   PF-01  <App> không vẽ lại khi zoom/hoverSlider/previewState/toast đổi; dải phim không vẽ lại khi kéo.
 *   UX-11c CULL (22/08): ba cờ · lọc theo cờ · MỘT bước undo cho cả lô · lọc KHÔNG teo lô xuất ·
 *          cờ đi vào/ra tự-lưu phiên (kể cả file cũ chỉ có `flagged`) · lưới ảo hoá đếm đúng.
 *   V5     ĐỒNG BỘ CẢ LÔ (đợt 6, 25/08): chép Y HỆT thanh trượt lên MỌI ảnh đang hiện theo bộ
 *          lọc dải phim (không phải toàn kho) · chỉ nhóm được chọn đi theo · một bước undo trả
 *          cả lô · ảnh bị lọc khuất là đối chứng âm.
 *   V5     DỜI VẬT THỂ (RT-03, 18/09 — mode `move`): nút thứ sáu · cờ `healMove` RIÊNG (đối
 *          chứng chéo với `healNen`) · hai pha khoanh-rồi-kéo chốt đúng MỘT nét mang `offset` ·
 *          Esc giữa chừng không đụng `heal.strokes` · nhãn dòng nét «Dời» · đồng hồ LaMa.
 *   V4     XOÁ VẬT THỂ NỀN (đợt 6, 26/08 — mode `nen`): nút thứ năm của bộ heal · gate cờ
 *          `/health.features` (engine cũ âm thầm vá Telea cho mode lạ — nút phải MỜ khi thiếu
 *          cờ, đối chứng âm) · lasso nhả chuột là chốt MỘT nét đa giác (bấm-nhả tại chỗ = không
 *          nét, đối chứng âm) · khoá chéo Liquify phủ chế độ mới · «Độ loe mép» thay «Cỡ cọ» ·
 *          dòng nét mang đúng nhãn «Vật thể» · đồng hồ «Đang chạy…» đếm khi nét nen render ·
 *          câu nói-thẳng preview↔xuất hiện khi cầm nen, rút khi buông (mũi soát 26/08 đo lệch
 *          tông vùng vá lớn khổ xuất ~25/255 vs preview ~5/255 trên ảnh thật — không hứa suông).
 *   P2-B   BUỔI CHỤP (mục 7, phiên 2): cửa đọc thuần (ngày EXIF · ngày trong tên thư mục · thư
 *          mục chung · sổ hỏng một dòng vẫn cứu được phần còn lại) · «cull nhớ theo buổi» đóng
 *          rồi mở lại phải về · «buổi mất khuôn» (`khuonXuatId` treo) không ném và không tự xoá ·
 *          xoá buổi CHỈ xoá nhãn, không một tấm ảnh nào rời phiên · phiên CŨ không có `buoiId`
 *          mở lên chạy y hệt và `version` vẫn là 1.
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
g.fetch = async () => { throw new Error('no network'); };
g.window.fetch = g.fetch;
g.window.HTMLCanvasElement.prototype.getContext = () => null;
g.localStorage = g.window.localStorage;
g.Image = g.window.Image;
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
  const { useStore } = await import('../../src/store/useStore');
  const { useShortcuts } = await import('../../src/hooks/useShortcuts');

  /* ── RT-LIGHT ────────────────────────────────────────────────────────────────────────────
     Bảy thanh của hai nhóm `light` (Ánh sáng 3D) và `restore` (Phục hồi chi tiết) CÂM từ 04/09
     tới 05/09: hai nhóm vắng mặt ở `PARAM_GROUPS`/`TEMPLATE` nên `toPlainParams` rụng chúng —
     engine chưa từng nhận một giá trị, và `check:relight`/`check:facerestore` xanh suốt vì chỉ
     đo engine. Gate này đo ĐÚNG cái dây: mọi nhóm của TEMPLATE phải có tên trong PARAM_GROUPS,
     và một cú `writeParam` vào thanh mới phải SỐNG SÓT qua `toPlainParams`. Đối chứng dương:
     nhóm makeup thứ mười (`eyeliner`, cùng đợt) cũng phải lên dây. */
  console.log('RT-LIGHT · light / restore / eyeliner đi qua dây toPlainParams');
  {
    const T = await import('../../src/lib/types');
    /* `TEMPLATE` không export — `defaultParams()` là bản clone của nó, cùng bộ khoá. */
    /* Ba trường GỐC không phải nhóm: `subject`, `master_amount`, và `pipeline_version` (CORE-01b,
       19/09 — phiên bản ngữ nghĩa xử lý; ca RT-PHIENBAN ngay dưới canh riêng việc nó lên dây). */
    const GOC = new Set(['subject', 'master_amount', 'pipeline_version']);
    const groupsInTemplate = Object.keys(T.defaultParams()).filter((k) => !GOC.has(k));
    const thieu = groupsInTemplate.filter((g) => !(T.PARAM_GROUPS as readonly string[]).includes(g));
    check('mọi nhóm của TEMPLATE có tên trong PARAM_GROUPS', thieu.length === 0, thieu.join(', ') || 'đủ');
    const plain = T.toPlainParams(T.defaultParams()) as Record<string, Record<string, unknown>>;
    check('`light` lên dây với đủ 6 khoá, light_softness = 30 như engine',
      !!plain.light && Object.keys(plain.light).length === 6 && plain.light.light_softness === 30,
      JSON.stringify(plain.light));
    check('`restore` lên dây với đủ 2 khoá', !!plain.restore && Object.keys(plain.restore).length === 2,
      JSON.stringify(plain.restore));
    const p1 = T.writeParam(T.writeParam(T.defaultParams(), 'light.neutralize', 65), 'restore.face_detail', 40);
    const plain1 = T.toPlainParams(p1) as Record<string, Record<string, unknown>>;
    check('kéo «Làm dịu đèn có sẵn» 65 → engine nhận 65', plain1.light.neutralize === 65);
    check('kéo «Phục hồi mặt» 40 → engine nhận 40', plain1.restore.face_detail === 40);
    const scope = T.SECTION_SCOPE.portrait.map((e) => e.group);
    check('tab Chân dung sở hữu light + restore (Đặt lại tab / preset tab thấy chúng)',
      scope.includes('light') && scope.includes('restore'));
    const mk = plain.makeup as unknown as { eyeliner?: { amount_l: number; wing: number; color: unknown } };
    check('nhóm makeup thứ mười `eyeliner` lên dây (amount 0 · wing 0 · màu)',
      !!mk.eyeliner && mk.eyeliner.amount_l === 0 && mk.eyeliner.wing === 0 && Array.isArray(mk.eyeliner.color));
    /* MK-02 (18/09): nhóm thứ mười một `teeth` — mặc định 0/0, kéo thanh thì engine nhận đúng số,
       và đường PER-FACE (`makeup.faces.N.teeth.*`) ghi được: «chỉ răng người được chọn đổi». */
    const mkT = plain.makeup as unknown as { teeth?: { whiten: number; brighten: number } };
    check('nhóm makeup thứ mười một `teeth` lên dây (whiten 0 · brighten 0)',
      !!mkT.teeth && mkT.teeth.whiten === 0 && mkT.teeth.brighten === 0);
    const pT = T.writeParam(T.writeParam(T.defaultParams(), 'makeup.teeth.whiten', 40), 'makeup.teeth.brighten', 25);
    const plainT = (T.toPlainParams(pT) as unknown as { makeup: { teeth: { whiten: number; brighten: number } } }).makeup.teeth;
    check('kéo «Giảm ố vàng» 40 · «Độ sáng răng» 25 → engine nhận 40 · 25', plainT.whiten === 40 && plainT.brighten === 25);
    const boRieng = { ...T.defaultParams().makeup, index: 1 } as unknown as Record<string, unknown>;
    delete boRieng.faces;
    const pF = T.writeParam(T.writeParam(T.defaultParams(), 'makeup.faces', [boRieng] as never), 'makeup.faces.0.teeth.whiten', 60);
    const plainF = T.toPlainParams(pF) as unknown as { makeup: { teeth: { whiten: number }; faces: Array<{ index: number; teeth: { whiten: number } }> } };
    check('per-face: `makeup.faces.0.teeth.whiten` 60 tới engine, bộ chung vẫn 0',
      plainF.makeup.faces.length === 1 && plainF.makeup.faces[0].index === 1
      && plainF.makeup.faces[0].teeth.whiten === 60 && plainF.makeup.teeth.whiten === 0);
    /* MK-03 (18/09): nhóm thứ mười hai `eye` — bốn thanh mặc định 0, kéo thì engine nhận đúng số,
       và đường PER-FACE (`makeup.faces.N.eye.*`) ghi được. Hai bên RIÊNG nhau là chính tính năng. */
    const mkE = plain.makeup as unknown as {
      eye?: { white_l: number; white_r: number; bright_l: number; bright_r: number };
    };
    check('nhóm makeup thứ mười hai `eye` lên dây (bốn thanh = 0)',
      !!mkE.eye && mkE.eye.white_l === 0 && mkE.eye.white_r === 0
      && mkE.eye.bright_l === 0 && mkE.eye.bright_r === 0);
    const pE = T.writeParam(T.writeParam(T.defaultParams(), 'makeup.eye.white_l', 45),
      'makeup.eye.bright_r', 30);
    const plainE = (T.toPlainParams(pE) as unknown as {
      makeup: { eye: { white_l: number; white_r: number; bright_l: number; bright_r: number } };
    }).makeup.eye;
    check('kéo «Lòng trắng» TRÁI 45 · «Độ sáng mắt» PHẢI 30 → engine nhận đúng bên',
      plainE.white_l === 45 && plainE.white_r === 0 && plainE.bright_r === 30 && plainE.bright_l === 0,
      `${plainE.white_l}·${plainE.white_r}·${plainE.bright_l}·${plainE.bright_r}`);
    const boRiengE = { ...T.defaultParams().makeup, index: 1 } as unknown as Record<string, unknown>;
    delete boRiengE.faces;
    const pFE = T.writeParam(T.writeParam(T.defaultParams(), 'makeup.faces', [boRiengE] as never),
      'makeup.faces.0.eye.bright_l', 55);
    const plainFE = T.toPlainParams(pFE) as unknown as {
      makeup: { eye: { bright_l: number }; faces: Array<{ index: number; eye: { bright_l: number } }> };
    };
    check('per-face: `makeup.faces.0.eye.bright_l` 55 tới engine, bộ chung vẫn 0',
      plainFE.makeup.faces.length === 1 && plainFE.makeup.faces[0].eye.bright_l === 55
      && plainFE.makeup.eye.bright_l === 0);
    /* Đối chứng âm: một nhóm bịa không được có mặt — gate không tự xanh. */
    check('đối chứng âm: không có nhóm `bia_dat` trong dây', !('bia_dat' in plain));
  }

  /* ── RT-01 ─────────────────────────────────────────────────────────────────────────────── */
  console.log('RT-01 · phím tắt khi thanh trượt giữ focus');
  {
    let undo = 0;
    function Probe() {
      useShortcuts({ onUndo: () => { undo += 1; } });
      return React.createElement('div', null,
        React.createElement('input', { type: 'range', id: 'r', min: 0, max: 100 }),
        React.createElement('input', { type: 'text', id: 'txt' }),
        React.createElement('button', { id: 'b' }, 'x'));
    }
    const host = win.document.createElement('div');
    win.document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () => { root.render(React.createElement(Probe)); });
    useStore.setState({ workspace: 'retouch' } as any);
    const fireUndo = (target: any) => target.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'z', metaKey: true, bubbles: true, cancelable: true }));
    const fireDigit = (target: any, d: string) => target.dispatchEvent(new win.KeyboardEvent('keydown', { key: d, code: `Digit${d}`, bubbles: true, cancelable: true }));
    fireUndo(win.document.body);
    check('⌘Z focus=body → undo', undo === 1, `undo=${undo}`);
    const r = win.document.getElementById('r'); r.focus(); fireUndo(r);
    check('⌘Z focus=range → undo VẪN ăn', undo === 2, `undo=${undo}`);
    useStore.getState().setSection('color');
    fireDigit(r, '2');
    check('phím «2» focus=range → đổi tab', useStore.getState().section !== 'color', `section=${useStore.getState().section}`);
    const txt = win.document.getElementById('txt'); txt.focus(); fireUndo(txt);
    check('⌘Z focus=text → KHÔNG undo (vẫn là ô nhập)', undo === 2, `undo=${undo}`);
    useStore.getState().setSection('color');
    fireDigit(txt, '3');
    check('phím «3» focus=text → KHÔNG đổi tab', useStore.getState().section === 'color');
    await act(async () => { root.unmount(); });
    host.remove();
  }

  /* ── RT-01c · GÁN LẠI PHÍM THÌ LỆNH PHẢI CHẠY (08/09, audit Astra R2-005) ────────────────
   * Bảng phím 07/09 cho gán bất kỳ tổ hợp nào cho bất kỳ hành động nào, nhưng bộ điều phối lúc
   * ấy còn chia theo HÌNH DÁNG tổ hợp mặc định (`if (mod) {…}` / switch phím trần / `if
   * (shiftKey) return`). Hệ quả: gán xong, bấm, KHÔNG GÌ XẢY RA — và không một phép nào ở đây
   * bắt được, vì mọi ca cũ đều bấm đúng tổ hợp mặc định.
   *
   * Ba ca dưới là ba hình dáng mà bản cũ đánh rơi, mỗi ca một chiều:
   *   ① hành động «có ⌘» gán sang phím TRẦN     ② hành động phím trần gán sang có ⌘
   *   ③ hành động phím trần gán sang tổ hợp có ⇧
   * Ca ④ giữ chiều ngược lại: tổ hợp MẶC ĐỊNH vẫn phải chạy sau khi đã có bản gán khác — một
   * bản sửa «cho tổ hợp lạ chạy» mà làm chết tổ hợp quen thì tệ hơn lỗi ban đầu.
   */
  console.log('RT-01c · gán lại phím rồi lệnh phải chạy (R2-005)');
  {
    const { datPhim, traVeTatCa } = await import('../../src/lib/phimTat/dangKy');
    let undo = 0;
    let lichSu = 0;
    let xuat = 0;
    function Probe() {
      useShortcuts({
        onUndo: () => { undo += 1; },
        onToggleHistory: () => { lichSu += 1; },
        onExport: () => { xuat += 1; },
      });
      return null;
    }
    const host = win.document.createElement('div');
    win.document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () => { root.render(React.createElement(Probe)); });
    useStore.setState({ workspace: 'retouch' } as any);
    useStore.getState().removeAllPhotos();
    useStore.getState().addPhotos(['/gan/1.jpg']);
    useStore.getState().selectPhoto('/gan/1.jpg');
    const go = (init: any) => win.document.body.dispatchEvent(
      new win.KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }));

    // ① Undo (mặc định ⌘Z) → phím `Q` trần
    datPhim('retouch.undo', 'KeyQ');
    await act(async () => { go({ key: 'q', code: 'KeyQ' }); });
    check('① Undo gán phím TRẦN Q → chạy', undo === 1, `undo=${undo}`);

    // ② «Giữ» (mặc định P trần) → ⌘K. Cờ đi vào store nên đọc thẳng ở đó.
    datPhim('retouch.giu', 'Mod+KeyK');
    useStore.getState().setCull(['/gan/1.jpg'], 'none');
    await act(async () => { go({ key: 'k', code: 'KeyK', metaKey: true }); });
    check('② «Giữ» gán ⌘K → gắn cờ', useStore.getState().photos['/gan/1.jpg']?.cull === 'pick',
      `cull=${useStore.getState().photos['/gan/1.jpg']?.cull}`);

    // ③ Lịch sử (mặc định H trần) → ⇧H
    datPhim('retouch.lichSu', 'Shift+KeyH');
    await act(async () => { go({ key: 'H', code: 'KeyH', shiftKey: true }); });
    check('③ «Lịch sử» gán ⇧H → chạy', lichSu === 1, `lichSu=${lichSu}`);

    // ④ CHIỀU NGƯỢC LẠI: tổ hợp MẶC ĐỊNH của một dòng CHƯA gán lại vẫn phải chạy. Đo bằng
    //    một hành động thật (⌘E = Xuất ngay), không phải bằng một phép luôn-xanh.
    await act(async () => { go({ key: 'e', code: 'KeyE', metaKey: true }); });
    check('④ tổ hợp MẶC ĐỊNH ⌘E vẫn chạy sau khi ba dòng khác đã gán lại', xuat === 1, `xuat=${xuat}`);
    // …và một tổ hợp KHÔNG ai gán vẫn phải im.
    await act(async () => { go({ key: 'y', code: 'KeyY' }); });
    check('⑤ phím KHÔNG ai gán → không lệnh nào chạy',
      undo === 1 && lichSu === 1 && xuat === 1, `undo=${undo} lichSu=${lichSu} xuat=${xuat}`);

    /* ── ⑥ TỔ HỢP KHÔNG DÙNG ĐƯỢC BỊ TỪ CHỐI NGAY (audit §4.7) ─────────────────────────────
       Hai lớp, và cả hai là hỏng THẬT chứ không phải khó chịu: hệ điều hành giữ (⌘Q thoát app),
       và một dòng `coDinh` đã chiếm (gán `Digit5` cho Undo thì Undo chạy còn phím đổi tab số 5
       chết im, vì bảng điều phối trả lời hành động trước). Đối chứng ở cuối: một tổ hợp bình
       thường vẫn phải qua được — nếu không, `phimCam` đang chặn tất. */
    const { phimCam } = await import('../../src/lib/phimTat/dangKy');
    check('⑥a · ⌘Q bị từ chối (macOS giữ)', phimCam('Mod+KeyQ', 'retouch') !== null,
      String(phimCam('Mod+KeyQ', 'retouch')));
    check('⑥b · Digit5 bị từ chối (đổi tab đã chiếm)', phimCam('Digit5', 'retouch') !== null,
      String(phimCam('Digit5', 'retouch')));
    check('⑥c · ⇧3 bị từ chối (chấm sao đã chiếm)', phimCam('Shift+Digit3', 'retouch') !== null,
      String(phimCam('Shift+Digit3', 'retouch')));
    check('⑥d · ĐỐI CHỨNG — ⌘⌥K bình thường thì KHÔNG bị chặn',
      phimCam('Mod+Alt+KeyK', 'retouch') === null, String(phimCam('Mod+Alt+KeyK', 'retouch')));
    check('⑥e · ĐỐI CHỨNG — ⌘, của app KHÔNG bị coi là phím hệ',
      phimCam('Mod+Comma', 'retouch') === null, String(phimCam('Mod+Comma', 'retouch')));

    traVeTatCa('retouch');
    await act(async () => { root.unmount(); });
    host.remove();
  }

  /* ── RT-01b ────────────────────────────────────────────────────────────────────────────────
   * MODAL NHẢ BẢNG PHÍM (24/08). Màn Album là một lớp phủ toàn cửa sổ mang lịch sử RIÊNG; nó
   * phải khai `role="dialog" aria-modal="true"` (check:album canh thuộc tính ấy trong nguồn) để
   * `modalOpen()` của hook này nhả phím — không thì một cú ⌘Z gỡ CẢ HAI sổ lịch sử (album +
   * retouch, có thể là nguyên một lượt cull 300 tấm) và mũi tên lật trang KIÊM đổi ảnh, kéo theo
   * một cú /preview 45 MP không ai xin. Ca này ghim đúng cái cửa mà thuộc tính ấy dựa vào.
   */
  console.log('RT-01b · aria-modal nhả bảng phím Retouch (màn Album, hộp thoại…)');
  {
    let undo = 0;
    function Probe() {
      useShortcuts({ onUndo: () => { undo += 1; } });
      return null;
    }
    const host = win.document.createElement('div');
    win.document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () => { root.render(React.createElement(Probe)); });
    useStore.setState({ workspace: 'retouch' } as any);
    useStore.getState().removeAllPhotos();
    useStore.getState().addPhotos(['/modal/1.jpg', '/modal/2.jpg']);
    useStore.getState().selectPhoto('/modal/1.jpg');

    // Lớp phủ kiểu màn Album: role="dialog" + aria-modal — đúng selector mà modalOpen() hỏi.
    const phu = win.document.createElement('div');
    phu.setAttribute('role', 'dialog');
    phu.setAttribute('aria-modal', 'true');
    win.document.body.appendChild(phu);

    const fire = (init: any) =>
      win.document.body.dispatchEvent(new win.KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }));
    fire({ key: 'z', metaKey: true });
    check('⌘Z sau lưng modal → KHÔNG đụng lịch sử retouch', undo === 0, `undo=${undo}`);
    fire({ key: 'ArrowRight' });
    check('→ sau lưng modal → KHÔNG đổi ảnh trên dải phim',
      useStore.getState().photoId === '/modal/1.jpg', String(useStore.getState().photoId));

    // Đối chứng: gỡ modal là phím sống lại — không thì phép trên «xanh» vì phím chết hẳn.
    phu.remove();
    fire({ key: 'z', metaKey: true });
    check('gỡ modal → ⌘Z sống lại', undo === 1, `undo=${undo}`);
    fire({ key: 'ArrowRight' });
    check('gỡ modal → mũi tên đổi ảnh lại như thường',
      useStore.getState().photoId === '/modal/2.jpg', String(useStore.getState().photoId));

    useStore.getState().removeAllPhotos();
    await act(async () => { root.unmount(); });
    host.remove();
  }

  /* ── RT-PHIENBAN (CORE-01b, 19/09) — thứ tự chuỗi là DỮ LIỆU của công thức ─────────────────
     Luật (khối 1b `lib/types.ts`): công thức MỚI TINH mang bản hiện hành; dữ liệu ĐÃ LƯU thiếu
     trường ⇒ bản CŨ; mọi thao tác trên một ảnh GIỮ bản của ảnh; chỉ `upgradePipeline` đổi được nó;
     «đã chỉnh chưa» KHÔNG hỏi trường này. Mỗi vế kèm đối chứng — một ca chỉ «xanh» vì trường không
     tồn tại thì không canh được gì. */
  console.log('RT-PHIENBAN · pipeline_version: mới = bản hiện hành, đã lưu thiếu trường = bản cũ, dính theo ảnh');
  {
    const T = await import('../../src/lib/types');
    const SP = await import('../../src/lib/sessionPersist');
    const CUR = T.PIPELINE_VERSION_CURRENT;
    const LEG = T.PIPELINE_VERSION_LEGACY;
    check('bản hiện hành > bản cũ (đối chứng: nếu bằng nhau mọi ca dưới xanh vô nghĩa)', CUR > LEG, `${LEG} → ${CUR}`);
    check('công thức MỚI TINH mang bản hiện hành', T.defaultParams().pipeline_version === CUR);
    const wire = T.toPlainParams(T.defaultParams()) as Record<string, unknown>;
    check('trường lên DÂY (toPlainParams) — engine đọc nó, khoá plain mang nó', wire.pipeline_version === CUR, String(wire.pipeline_version));
    const wireCu = T.toPlainParams({ ...T.defaultParams(), pipeline_version: LEG }) as Record<string, unknown>;
    check('hai bản khác nhau ⇒ hai bản plain KHÁC nhau (khoá bộ điều phối không trúng chéo)',
      JSON.stringify(wire) !== JSON.stringify(wireCu));
    check('mergeParams({}) — dữ liệu đã lưu THIẾU trường ⇒ bản CŨ', T.mergeParams({}).pipeline_version === LEG);
    check('mergeParams giữ bản đã lưu', T.mergeParams({ pipeline_version: CUR }).pipeline_version === CUR);
    check('mergeParams: rác ⇒ bản CŨ (chiều an toàn)',
      T.mergeParams({ pipeline_version: 'rác' }).pipeline_version === LEG
      && T.mergeParams({ pipeline_version: true }).pipeline_version === LEG
      && T.mergeParams({ pipeline_version: -3 }).pipeline_version === LEG);
    check('bản lớn hơn app biết ⇒ bản mới nhất app biết', T.mergeParams({ pipeline_version: 99 }).pipeline_version === CUR);
    const docCu = SP.parseRetouchSessionDoc(JSON.stringify({
      format: 'retouch-session', version: 1, photoId: '/pb/cu.jpg', selectedIds: [], section: 'color',
      photos: [
        { path: '/pb/cu.jpg', params: { color: { exposure: 0.4 }, blemish: { blemish_amount: 55 } }, rating: 0 },
        { path: '/pb/cu-trang.jpg', params: {}, rating: 0 },
        { path: '/pb/moi.jpg', params: { color: { exposure: 0.4 }, pipeline_version: CUR }, rating: 0 },
      ],
    }));
    check('phiên CŨ (không có trường) mở lên = bản cũ; phiên mới giữ bản của nó',
      docCu.photos[0].params.pipeline_version === LEG && docCu.photos[2].params.pipeline_version === CUR,
      docCu.photos.map((p) => p.params.pipeline_version).join(','));

    useStore.getState().removeAllPhotos();
    useStore.setState({ workspace: 'retouch' } as any);
    useStore.getState().restoreSession(docCu);
    const st = () => useStore.getState();
    check('ảnh cũ CHƯA chỉnh gì KHÔNG sáng chấm «đã sửa» chỉ vì mang bản 1',
      st().photos['/pb/cu-trang.jpg'].dirty === false && T.isIdentityParams(st().photos['/pb/cu-trang.jpg'].params));
    check('… đối chứng: ảnh cũ CÓ chỉnh thì vẫn sáng chấm', st().photos['/pb/cu.jpg'].dirty === true);
    /* restoreSession nhận cả tài liệu dựng sẵn (thước đo) — trường thiếu phải được chuẩn hoá ngay cửa. */
    useStore.getState().removeAllPhotos();
    useStore.getState().restoreSession({ ...docCu, photos: [{ path: '/pb/tho.jpg', params: T.mergeParams({ color: { exposure: 0.2 } }), rating: 0, cull: 'none' }].map((p) => { const q = { ...p, params: { ...p.params } } as any; delete q.params.pipeline_version; return q; }), photoId: '/pb/tho.jpg' } as any);
    check('restoreSession chuẩn hoá params thô thiếu trường ⇒ bản cũ (số, không phải undefined)',
      st().photos['/pb/tho.jpg']?.params.pipeline_version === LEG, String(st().photos['/pb/tho.jpg']?.params.pipeline_version));

    useStore.getState().removeAllPhotos();
    useStore.getState().restoreSession(docCu);
    useStore.getState().selectPhoto('/pb/cu.jpg');
    /* DÍNH THEO ẢNH: ba thao tác thay CẢ CÂY bằng một cây mang bản KHÁC — xoá hết (defaultParams =
       bản mới), chip chủ thể, preset tab — đều phải giữ bản cũ của ảnh. */
    st().clearAllEdits();
    check('«xoá hết» trên ảnh cũ GIỮ bản cũ (defaultParams mang bản mới — cửa commitParams chặn)',
      st().photos['/pb/cu.jpg'].params.pipeline_version === LEG, String(st().photos['/pb/cu.jpg'].params.pipeline_version));
    check('… và «xoá hết» thật sự đã chạy (đối chứng: exposure về 0)', (st().photos['/pb/cu.jpg'].params as any).color.exposure === 0);
    st().setSubject('male' as any);
    st().setParam('color.exposure' as any, 0.3 as any, 'commit');
    await Promise.resolve();
    check('chip chủ thể + kéo thanh trên ảnh cũ vẫn bản cũ', st().photos['/pb/cu.jpg'].params.pipeline_version === LEG);

    /* NÂNG CẤP TƯỜNG MINH: một bước undo, đổi bản, ⌘Z trả bản cũ, ⇧⌘Z trả bản mới. */
    const hTruoc = st().history.length;
    const n = await st().upgradePipeline();
    check('upgradePipeline() nâng đúng MỘT ảnh (ảnh đang mở)', n === 1, `n=${n}`);
    check('… ảnh mang bản hiện hành', st().photos['/pb/cu.jpg'].params.pipeline_version === CUR);
    check('… thêm đúng MỘT bước undo', st().history.length === hTruoc + 1, `${hTruoc} → ${st().history.length}`);
    check('… số liệu thanh trượt không đổi (chỉ thứ tự đổi)', (st().photos['/pb/cu.jpg'].params as any).color.exposure === 0.3);
    check('nâng lần hai = không làm gì (0 ảnh, không bước rỗng)', (await st().upgradePipeline()) === 0 && st().history.length === hTruoc + 1);
    st().undo();
    check('⌘Z trả thứ tự CŨ', st().photos['/pb/cu.jpg'].params.pipeline_version === LEG);
    st().redo();
    check('⇧⌘Z trả thứ tự MỚI', st().photos['/pb/cu.jpg'].params.pipeline_version === CUR);
    st().clearAllEdits();
    check('ảnh đã nâng: «xoá hết» giữ bản MỚI (dính theo ảnh cả hai chiều)', st().photos['/pb/cu.jpg'].params.pipeline_version === CUR);

    /* ẢNH MỚI NHẬP mang bản hiện hành, và «AI edit» (engine dựng gợi ý bằng RetouchParams() = bản
       CŨ) không kéo nó về bản cũ. */
    useStore.getState().removeAllPhotos();
    st().addPhotos(['/pb/nhap-moi.jpg']);
    st().selectPhoto('/pb/nhap-moi.jpg');
    check('ảnh MỚI nhập mang bản hiện hành', st().photos['/pb/nhap-moi.jpg'].params.pipeline_version === CUR);
    useStore.setState((s: any) => ({ photos: { ...s.photos, '/pb/nhap-moi.jpg': { ...s.photos['/pb/nhap-moi.jpg'], analysis: { suggested: { subject: 'female', params: { ...T.toPlainParams(T.defaultParams()), pipeline_version: LEG, color: { exposure: 0.25 } } } } } } }));
    st().applySuggested();
    check('AI edit (gợi ý engine mang bản 1) KHÔNG kéo ảnh mới về bản cũ',
      st().photos['/pb/nhap-moi.jpg'].params.pipeline_version === CUR
      && (st().photos['/pb/nhap-moi.jpg'].params as any).color.exposure === 0.25,
      `v=${st().photos['/pb/nhap-moi.jpg'].params.pipeline_version}`);
    check('ảnh mới không có gì để nâng (upgradePipeline = 0)', (await st().upgradePipeline()) === 0);
    useStore.getState().removeAllPhotos();
  }

  /* ── RT-R1 (26/09) — NÂNG CÔNG THỨC GIỮ MAKEUP RIÊNG TỪNG MẶT Ở ĐÚNG NGƯỜI ───────────────────────────────────────
     Engine giả trả ĐÚNG kết quả `POST /faces/match` mà `engine/tests/test_ghep_mat.py` đo trên ảnh ghép 6 mặt FFHQ (luật
     cũ bỏ mặt IPD lớn nhất): mặt cũ 0/1/2 ⇒ mặt mới 1/2/3, mặt cũ 3 rơi. Mỗi vế kèm đối chứng. */
  console.log('RT-R1 · nâng công thức: chỉ số makeup riêng đi theo NGƯỜI; mặt rơi / mơ hồ / engine lỗi ⇒ ảnh không nâng');
  const { PIPELINE_VERSION_CURRENT: V } = await import('../../src/lib/types');   // bản đích = bản hiện hành (7 → 8 từ 27/09)
  {
    const T = await import('../../src/lib/types');
    const SP = await import('../../src/lib/sessionPersist');
    const st = () => useStore.getState();
    const SAU_MAT = { cu: 4, moi: 4, ghep: [1, 2, 3, null], lyDo: [null, null, null, 'mat'] };
    let traVe: Record<string, unknown> | ((body: any) => Record<string, unknown>) | 'nem' = SAU_MAT;
    const goi: any[] = [];
    let giu: (() => void) | null = null;
    let giuLan = false;
    const realFetch = g.fetch;
    g.fetch = async (url: unknown, init?: any) => {
      if (!String(url).endsWith('/faces/match')) throw new Error('no network');
      const body = JSON.parse(String(init?.body ?? '{}'));
      goi.push(body);
      if (giuLan) { giuLan = false; await new Promise<void>((ok) => { giu = ok; }); }
      if (traVe === 'nem') throw new Error('engine-chet');
      const kq = typeof traVe === 'function' ? traVe(body) : traVe;
      return { ok: true, status: 200, statusText: 'OK', headers: { get: () => null }, json: async () => kq, text: async () => JSON.stringify(kq) };
    };
    g.window.fetch = g.fetch;
    /* Bộ riêng = bản sao bộ chung + index, như `FaceStrip` tạo (`MakeupFaceParams`); son khác nhau để nhận ra NGƯỜI. */
    const chung = () => JSON.parse(JSON.stringify(T.toPlainParams(T.defaultParams()).makeup)) as any;
    const bo = (index: unknown, son: number) => {
      const b = chung();
      delete b.faces;
      return { ...b, index, lips: { ...b.lips, amount: son } };
    };
    const anh = (path: string, faces: any[]) => ({ path, params: { color: { exposure: 0.1 }, makeup: { faces }, pipeline_version: 6 }, rating: 0 });
    const moPhien = (photos: any[]) => {
      useStore.getState().removeAllPhotos();
      useStore.setState({ workspace: 'retouch', toasts: [] } as any);
      useStore.getState().restoreSession(SP.parseRetouchSessionDoc(JSON.stringify({
        format: 'retouch-session', version: 1, photoId: photos[0].path, selectedIds: [], section: 'makeup', photos })));
    };
    const idx = (id: string) => (st().photos[id].params.makeup.faces as any[]).map((f) => f.index);
    const son = (id: string) => (st().photos[id].params.makeup.faces as any[]).map((f) => f.lips.amount);
    const ban = (id: string) => st().photos[id].params.pipeline_version;
    /* Bước nâng từ mốc `tu` (bước đầu của một ảnh kèm mốc «Open photo» — không đếm mốc). */
    const buocNang = (tu: number) => st().history.slice(tu).filter((e: any) => e.label === 'upgrade pipeline').length;
    const canhBao = () => st().toasts.filter((x: any) => x.tone === 'warn').map((x: any) => String(x.text ?? x.message ?? ''));

    moPhien([anh('/r1/a.jpg', [bo(0, 11), bo(2, 22)])]);
    check('R1 · (tiền đề) phiên giữ makeup riêng + bản 6 qua đọc đĩa', JSON.stringify(idx('/r1/a.jpg')) === '[0,2]' && ban('/r1/a.jpg') === 6,
      `${JSON.stringify(idx('/r1/a.jpg'))} v${ban('/r1/a.jpg')}`);
    const h0 = st().history.length;
    const n1 = await st().upgradePipeline();
    check('R1-01 · mặt cũ 0/2 ⇒ mặt mới 1/3 (theo người), bộ son đi cùng, bản 7, MỘT bước undo',
      n1 === 1 && JSON.stringify(idx('/r1/a.jpg')) === '[1,3]' && JSON.stringify(son('/r1/a.jpg')) === '[11,22]'
      && ban('/r1/a.jpg') === V && buocNang(h0) === 1,
      `n=${n1} ${JSON.stringify(idx('/r1/a.jpg'))} ${JSON.stringify(son('/r1/a.jpg'))} v${ban('/r1/a.jpg')} bước nâng ${buocNang(h0)}`);
    check('R1-01 · hỏi engine đúng ảnh, đúng hai bản (6 → 7)',
      goi.length === 1 && goi[0].path === '/r1/a.jpg' && goi[0].from === 6 && goi[0].to === V, JSON.stringify(goi));
    check('R1-01 · (đối chứng dương) giữ chỉ số cũ là SAI người: mặt mới 0 ≠ mặt cũ 0', SAU_MAT.ghep[0] !== 0);
    st().undo();
    check('R1-02 · ⌘Z trả TRỌN công thức cũ: bản 6 + chỉ số 0/2', ban('/r1/a.jpg') === 6 && JSON.stringify(idx('/r1/a.jpg')) === '[0,2]');
    st().redo();
    check('R1-02 · ⌘⇧Z trả bản 7 + chỉ số 1/3', ban('/r1/a.jpg') === V && JSON.stringify(idx('/r1/a.jpg')) === '[1,3]');

    /* Mặt có bộ riêng RƠI khỏi 4 mặt mới ⇒ ảnh KHÔNG nâng, công thức giữ nguyên từng lá, không bước, một câu giải thích. */
    moPhien([anh('/r1/b.jpg', [bo(1, 11), bo(3, 33)])]);
    const pb0 = JSON.stringify(st().photos['/r1/b.jpg'].params);
    const hb = st().history.length;
    const nb = await st().upgradePipeline();
    check('R1-03 · mặt cũ 3 rơi ⇒ KHÔNG nâng: 0 ảnh, công thức nguyên từng lá, không bước undo',
      nb === 0 && JSON.stringify(st().photos['/r1/b.jpg'].params) === pb0 && st().history.length === hb, `n=${nb}`);
    check('R1-03 · một thông báo gọn nói lý do «không nằm trong 4 mặt»',
      canhBao().length === 1 && /not among the 4 faces|không nằm trong 4/.test(canhBao()[0] ?? ''), JSON.stringify(canhBao()));

    /* Mơ hồ ⇒ không nâng. Engine lỗi / cũ (404) ⇒ không nâng. */
    traVe = { cu: 4, moi: 4, ghep: [null, 2, 3, null], lyDo: ['mo_ho', null, null, 'mat'] };
    moPhien([anh('/r1/c.jpg', [bo(0, 11)])]);
    check('R1-04 · ghép mơ hồ ⇒ không nâng + câu «không ghép chắc chắn»',
      (await st().upgradePipeline()) === 0 && ban('/r1/c.jpg') === 6 && /matched safely|ghép chắc chắn/.test(canhBao()[0] ?? ''), JSON.stringify(canhBao()));
    traVe = 'nem';
    moPhien([anh('/r1/d.jpg', [bo(0, 11)])]);
    check('R1-05 · engine không trả lời ⇒ không nâng (chiều an toàn) + câu «chưa kiểm được»',
      (await st().upgradePipeline()) === 0 && ban('/r1/d.jpg') === 6 && /could not check|chưa kiểm được/.test(canhBao()[0] ?? ''), JSON.stringify(canhBao()));

    /* Entry TRƠ (chỉ số ngoài cả hai danh sách / rác) giữ nguyên; entry trơ ở luật cũ mà sẽ trúng mặt ở luật mới ⇒ chặn. */
    traVe = { cu: 3, moi: 4, ghep: [1, 2, 3], lyDo: [null, null, null] };
    moPhien([anh('/r1/e.jpg', [bo(0, 11), bo(9, 99), bo('rác', 77)])]);
    const ne = await st().upgradePipeline();
    check('R1-06 · entry trơ ở CẢ HAI luật giữ nguyên chỉ số, entry thật đi theo người',
      ne === 1 && JSON.stringify(idx('/r1/e.jpg')) === '[1,9,"rác"]', JSON.stringify(idx('/r1/e.jpg')));
    moPhien([anh('/r1/f.jpg', [bo(3, 33)])]);
    check('R1-06 · entry trơ ở luật cũ (3 ≥ 3 mặt) sẽ TRÚNG mặt mới 3 ⇒ không nâng (không tự áp bộ riêng cho ai)',
      (await st().upgradePipeline()) === 0 && ban('/r1/f.jpg') === 6);

    /* Ảnh KHÔNG có bộ riêng: không hỏi engine, nâng ngay trong lượt gọi (hành vi cũ). */
    traVe = 'nem';
    moPhien([anh('/r1/g.jpg', [])]);
    const g0 = goi.length;
    const hua = st().upgradePipeline();
    check('R1-07 · không bộ riêng ⇒ 0 lượt /faces/match, bản đổi NGAY (đồng bộ), kể cả khi engine chết',
      ban('/r1/g.jpg') === V && goi.length === g0 && (await hua) === 1);

    /* LÔ: một bước lô cho các ảnh nâng được; ảnh bị chặn đứng ngoài lô, nguyên từng lá; ⌘Z / ⌘⇧Z cả lô. */
    traVe = SAU_MAT;
    moPhien([anh('/r1/l1.jpg', [bo(2, 22)]), anh('/r1/l2.jpg', [bo(3, 33)]), anh('/r1/l3.jpg', [])]);
    const p2 = JSON.stringify(st().photos['/r1/l2.jpg'].params);
    const hl = st().history.length;
    const nl = await st().upgradePipeline(['/r1/l1.jpg', '/r1/l2.jpg', '/r1/l3.jpg']);
    const buoc = st().history[st().historyIndex] as any;
    check('R1-08 · lô 3 ảnh: 2 nâng (một bước LÔ), ảnh mặt rơi đứng ngoài nguyên từng lá',
      nl === 2 && buocNang(hl) === 1 && buoc?.batch?.length === 2 && JSON.stringify(st().photos['/r1/l2.jpg'].params) === p2
      && JSON.stringify(idx('/r1/l1.jpg')) === '[3]' && ban('/r1/l3.jpg') === V,
      `n=${nl} lô=${buoc?.batch?.length} ${JSON.stringify(idx('/r1/l1.jpg'))}`);
    check('R1-08 · lô có một ảnh bị chặn ⇒ đúng một câu cảnh báo', canhBao().length === 1, JSON.stringify(canhBao()));
    st().undo();
    check('R1-08 · ⌘Z bước lô ⇒ cả hai ảnh về bản 6 + chỉ số cũ', ban('/r1/l1.jpg') === 6 && ban('/r1/l3.jpg') === 6 && JSON.stringify(idx('/r1/l1.jpg')) === '[2]');
    st().redo();
    check('R1-08 · ⌘⇧Z ⇒ bản 7 + chỉ số mới', ban('/r1/l1.jpg') === V && JSON.stringify(idx('/r1/l1.jpg')) === '[3]');
    traVe = { cu: 4, moi: 4, ghep: [null, null, null, null], lyDo: ['mat', 'mat', 'mat', 'mat'] };
    moPhien([anh('/r1/m1.jpg', [bo(0, 1)]), anh('/r1/m2.jpg', [bo(1, 1)])]);
    await st().upgradePipeline(['/r1/m1.jpg', '/r1/m2.jpg']);
    check('R1-08 · hai ảnh bị chặn ⇒ MỘT câu gộp «2 photos»', canhBao().length === 1 && /^2 /.test(canhBao()[0] ?? ''), JSON.stringify(canhBao()));

    /* Chỉnh TRONG LÚC chờ engine: nâng áp lên công thức HIỆN TẠI (không đè cú chỉnh), vẫn một bước. */
    traVe = SAU_MAT;
    moPhien([anh('/r1/h.jpg', [bo(0, 11)])]);
    giuLan = true;
    const dangNang = st().upgradePipeline();
    for (let i = 0; i < 50 && !giu; i += 1) await Promise.resolve();
    st().setParam('color.exposure' as any, 0.4 as any, 'commit');
    (giu as unknown as (() => void) | null)?.();
    await dangNang;
    check('R1-09 · chỉnh trong lúc chờ engine: nâng giữ cú chỉnh (exposure 0,4) + chỉ số mới + bản 7',
      (st().photos['/r1/h.jpg'].params as any).color.exposure === 0.4 && JSON.stringify(idx('/r1/h.jpg')) === '[1]' && ban('/r1/h.jpg') === V);
    st().undo();
    check('R1-09 · ⌘Z bước nâng ⇒ về công thức NGAY TRƯỚC nâng (giữ cú chỉnh, bản 6, chỉ số cũ)',
      (st().photos['/r1/h.jpg'].params as any).color.exposure === 0.4 && JSON.stringify(idx('/r1/h.jpg')) === '[0]' && ban('/r1/h.jpg') === 6);

    g.fetch = realFetch;
    g.window.fetch = realFetch;
    useStore.getState().removeAllPhotos();
    useStore.setState({ toasts: [] } as any);
  }

  /* ── RT-06 ─────────────────────────────────────────────────────────────────────────────── */
  console.log('RT-06 · preset cho N ảnh = MỘT bước undo');
  {
    useStore.getState().removeAllPhotos();
    const s = useStore.getState();
    s.addPhotos(Array.from({ length: 100 }, (_, i) => `/x/IMG_${i}.jpg`));
    const ids = useStore.getState().photoIds;
    useStore.getState().selectPhoto(ids[0]);
    const st = useStore.getState();
    // RT-06b: kéo rồi nhả — mốc before phải là 0
    st.setParam('color.exposure' as any, 0.3 as any, 'drag');
    st.setParam('color.exposure' as any, 0.5 as any, 'drag');
    st.setParam('color.exposure' as any, 0.5 as any, 'commit');
    await Promise.resolve();
    st.setParam('color.contrast' as any, 30 as any, 'commit');
    await Promise.resolve();
    st.setParam('color.saturation' as any, 10 as any, 'commit');
    await Promise.resolve();
    const manual = useStore.getState().history.length;
    check('3 cú chỉnh tay = 4 mục (Open photo + 3)', manual === 4, `history=${manual}`);
    check('RT-06b mốc «Open photo» ghi trạng thái trước cú kéo', (useStore.getState().history[0].params as any).color.exposure === 0, JSON.stringify((useStore.getState().history[0].params as any).color.exposure));

    useStore.setState({ presets: [{ id: 'p1', name: 'Test', section: 'color', values: { 'color.exposure': 0.9 } } as any] });
    useStore.getState().selectAll();
    let writes = 0;
    const unsub = useStore.subscribe(() => { writes += 1; });
    useStore.getState().applyTabPresetToSelected('p1');
    unsub();
    const a = useStore.getState();
    check('100 ảnh nhận preset', ids.filter((id) => (a.photos[id].params as any).color.exposure === 0.9).length === 100);
    check('lịch sử thêm đúng MỘT mục lô', a.history.length === manual + 1 && !!a.history[a.historyIndex].batch, `history=${a.history.length}, batch=${a.history[a.historyIndex].batch?.length}`);
    check('bước chỉnh tay của ảnh #0 còn nguyên', a.history.some((e) => e.photoId === ids[0] && e.label === 'color.contrast'));
    check('ghi store ≤ 3 lượt cho cả lô (trước: ~200)', writes <= 3, `writes=${writes}`);
    a.undo();
    const b = useStore.getState();
    check('⌘Z: KHÔNG nhảy ảnh (vẫn ảnh #0)', b.photoId === ids[0], `photoIdx=${ids.indexOf(b.photoId!)}`);
    check('⌘Z: cả 100 ảnh về cũ', ids.filter((id) => (b.photos[id].params as any).color.exposure === 0.9).length === 0);
    check('⌘Z: ảnh #0 giữ chỉnh tay (exposure 0.5, contrast 30)', (b.photos[ids[0]].params as any).color.exposure === 0.5 && (b.photos[ids[0]].params as any).color.contrast === 30);
    b.redo();
    const c = useStore.getState();
    check('⇧⌘Z: cả 100 ảnh nhận lại preset', ids.filter((id) => (c.photos[id].params as any).color.exposure === 0.9).length === 100);
    c.undo();
    // RT-06c: xen kẽ hai ảnh
    useStore.getState().clearSelection();
    useStore.getState().selectPhoto(ids[1]);
    useStore.getState().setParam('color.contrast' as any, 55 as any, 'commit');
    await Promise.resolve();
    useStore.getState().undo();
    const d = useStore.getState();
    check('RT-06c undo bước của ảnh #1 trả lại #1, #0 không đổi', (d.photos[ids[1]].params as any).color.contrast === 0 && (d.photos[ids[0]].params as any).color.contrast === 30 && d.photoId === ids[1], `#1=${(d.photos[ids[1]].params as any).color.contrast} #0=${(d.photos[ids[0]].params as any).color.contrast} photo=${ids.indexOf(d.photoId!)}`);
    // Xoá ảnh trong lô: bước lô rụng đúng ảnh đó
    useStore.getState().redo(); // về lại bước của #1
    useStore.getState().selectAll();
    useStore.getState().applyTabPresetToSelected('p1');
    useStore.getState().clearSelection();
    useStore.getState().removePhoto(ids[5]);
    const e = useStore.getState();
    const batch = e.history[e.historyIndex].batch;
    check('xoá 1 ảnh: mục lô còn 99 ảnh, con trỏ giữ nguyên', !!batch && batch.length === 99 && !batch.some((it) => it.photoId === ids[5]), `batch=${batch?.length}`);
  }

  /* ── UX-02 ─────────────────────────────────────────────────────────────────────────────── */
  console.log('UX-02 · chip Nhóm chủ thể chỉ đụng nhóm chân dung');
  {
    const { hasSubjectGroupEdits, SUBJECT_GROUPS } = await import('../../src/lib/types');
    const st = useStore.getState();
    const id = st.photoId!;
    st.setParam('heal.strokes' as any, [{ id: 'h1', mode: 'spot', points: [[0.5, 0.5]], radius: 0.01 }] as any, 'commit');
    await Promise.resolve();
    st.setParam('color.exposure' as any, 0.42 as any, 'commit');
    await Promise.resolve();
    st.setParam('crop.rect' as any, { x: 0.1, y: 0.1, w: 0.8, h: 0.8 } as any, 'commit');
    await Promise.resolve();
    st.setParam('skin.freq_sep' as any, 77 as any, 'commit');
    await Promise.resolve();
    check('có chỉnh tay ở nhóm chân dung → panel sẽ hỏi', hasSubjectGroupEdits(useStore.getState().photos[id].params));
    st.setSubject('male' as any);
    const p = useStore.getState().photos[id].params as any;
    check('subject = male, nhóm da nhận preset male (freq_sep 28)', p.subject === 'male' && p.skin.freq_sep === 28, `freq_sep=${p.skin.freq_sep}`);
    check('nét vá Heal GIỮ NGUYÊN', Array.isArray(p.heal?.strokes) && p.heal.strokes.length === 1);
    check('màu + crop GIỮ NGUYÊN', p.color.exposure === 0.42 && p.crop.rect?.w === 0.8, `exposure=${p.color.exposure} crop=${JSON.stringify(p.crop.rect)}`);
    check('SUBJECT_GROUPS suy từ preset = blemish/wrinkle/skin/tone', [...SUBJECT_GROUPS].sort().join(',') === 'blemish,skin,tone,wrinkle', SUBJECT_GROUPS.join(','));
    check('sau khi áp preset: không còn chỉnh tay → chip kế tiếp không hỏi', !hasSubjectGroupEdits(useStore.getState().photos[id].params));
    useStore.getState().undo();
    check('⌘Z trả lại freq_sep 77 + subject cũ', (useStore.getState().photos[id].params as any).skin.freq_sep === 77);
  }

  /* ── RT-04 ─────────────────────────────────────────────────────────────────────────────── */
  console.log('RT-04 · thả đường dẫn: file ẩn bị loại');
  {
    const { droppedPaths } = await import('../../src/lib/pick');
    const r = await droppedPaths(['/Volumes/EXFAT/IMG_1.JPG', '/Volumes/EXFAT/._IMG_1.JPG', '/Volumes/EXFAT/.DS_Store']);
    check('._IMG_1.JPG và .DS_Store không vào lô', r.paths.length === 1 && r.paths[0].endsWith('/IMG_1.JPG'), JSON.stringify(r.paths));
  }

  /* ── PF-03 ─────────────────────────────────────────────────────────────────────────────── */
  console.log('PF-03 · một khung preview = một lượt ghi');
  {
    const st = useStore.getState();
    st._setPreviewState({ phase: 'rendering', since: 0 } as any);
    let writes = 0;
    const unsub = useStore.subscribe(() => { writes += 1; });
    st._applyAfter(st.photoId!, 'blob:x/1', 1, 100, true);
    check('_applyAfter(settle) = 1 lượt ghi, previewState idle', writes === 1 && useStore.getState().previewState.phase === 'idle', `writes=${writes}`);
    const idleRef = useStore.getState().previewState;
    st._setPreviewState({ phase: 'idle' });
    check('idle → idle không ghi, giữ tham chiếu', writes === 1 && useStore.getState().previewState === idleRef, `writes=${writes}`);
    unsub();
  }

  /* ── PF-01/02 ──────────────────────────────────────────────────────────────────────────── */
  console.log('PF-01/02 · <App> và dải phim không vẽ lại vì khoá tần số cao');
  {
    const { App } = await import('../../src/App');
    const host = win.document.createElement('div');
    win.document.body.appendChild(host);
    const root = createRoot(host);
    let commits = 0;
    const onRender = () => { commits += 1; };
    useStore.getState().removeAllPhotos();
    await act(async () => { root.render(React.createElement(React.Profiler, { id: 'app', onRender }, React.createElement(App))); });
    await act(async () => { useStore.getState().addPhotos(Array.from({ length: 20 }, (_, i) => `/tmp/anh/IMG_${i}.JPG`)); });
    await act(async () => { useStore.getState().selectPhoto(useStore.getState().photoIds[0]); });
    await act(async () => { useStore.getState().setSection('color'); });
    const st = useStore.getState();
    /* ĐO SỐ LƯỢT VẼ — PHẢI ĐỢI CÂY «YÊN» TRƯỚC KHI BẤM GIỜ (sửa 23/08).
       Bản cũ đặt `commits = 0` rồi chạy ngay: khi máy đang tải nặng (ba mũi workflow chạy song
       song hôm nay) thì một commit CÒN SÓT của thao tác TRƯỚC — toast tự tắt, hiệu ứng chậm một
       nhịp — rơi vào cửa sổ đếm và «toast ≤ 2 commit» đỏ với commits=4 dù mã lành. Gate đỏ 7/10
       lượt là gate không ai tin nữa, tức tệ hơn không có gate. Nay: đợi tối đa 10 vòng cho tới
       khi không còn commit nào trong một nhịp, RỒI mới đếm. Ngưỡng KHÔNG nới.

       31/08 — SIẾT LẠI, VÌ MỘT NHỊP IM KHÔNG CÓ NGHĨA LÀ ĐÃ YÊN. Bản 23/08 thoát ngay ở cửa sổ
       12 ms ĐẦU TIÊN không có commit. Nhưng đuôi async của thao tác trước không đi liền một mạch:
       nó là một CHUỖI (effect → setState → effect kế), và giữa hai mắt xích có những quãng dài
       hơn 12 ms khi máy bận. Cửa sổ đầu rơi đúng vào một quãng nghỉ giữa chuỗi ⇒ `doiYen` tưởng
       đã yên và trả về, rồi mắt xích SAU rơi vào cửa sổ đếm.

       Đo tận tay hôm nay (Profiler ghi từng commit, 300 lượt `setZoom` liên tiếp):
         · `setZoom` tốn ĐÚNG 1 commit — 300/300 lượt, kể cả lượt đổi đầu tiên sau khi mount;
         · con số 2 mà bản cũ vẫn đọc được KHÔNG phải giá của zoom: đó là 1 commit của zoom cộng
           MỘT mắt xích sót của `setRating` ngay trước đó. Bản cũ nuốt được mắt xích kia hay
           không là chuyện MAY RỦI — tuỳ nó rơi trong hay ngoài cửa sổ 12 ms đầu.
       Tức ngân sách «≤ 2» đang bị chính phép đo tiêu mất một nửa, và khi máy bận thì mắt xích
       thứ hai lọt nốt vào ⇒ `commits=3`, gate đỏ dù mã hoàn toàn lành. Sau khi siết, số đo là 1.

       Nay đòi BỐN cửa sổ 20 ms im LIÊN TIẾP (≈80 ms tĩnh) trước khi bấm giờ, trần 60 vòng. Đây
       là phép CÔ LẬP, không phải phép nới — ngưỡng vẫn là 2.
       ĐÃ THỬ ĐỐI CHỨNG (31/08): cấy tay một hồi quy thật vào `Viewer` — một `useEffect` theo
       `zoom` gọi `setState`, tức MỘT vòng vẽ phụ — số lên 2; cấy hai vòng thì lên 3 và gate ĐỎ
       đúng chữ «commits=3». Lưu ý cho người sau: thêm một NGƯỜI ĐĂNG KÝ `zoom` nữa thì số KHÔNG
       đổi, vì React gộp mọi subscriber vào cùng một commit — cái gate này đếm SỐ VÒNG VẼ nối
       đuôi, không đếm số component. */
    const doiYen = async () => {
      let yen = 0;
      for (let i = 0; i < 60 && yen < 4; i++) {
        commits = 0;
        await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
        yen = commits === 0 ? yen + 1 : 0;
      }
    };
    const measure = async (fn: () => void) => {
      await doiYen();
      commits = 0;
      await act(async () => fn());
      return commits;
    };
    // Dải phim: đếm qua ô thumbnail — đổi params của ảnh đang mở không được tạo mảng mới.
    const { makeFilmstripSelector } = await import('../../src/lib/filmstripList');
    const sel = makeFilmstripSelector();
    const before = sel(useStore.getState());
    await measure(() => st.setParam('color.exposure' as any, 0.7 as any, 'drag'));
    check('kéo thanh trượt: danh sách dải phim giữ tham chiếu', sel(useStore.getState()) === before);
    await measure(() => st.setRating(st.photoId!, 3 as any));
    check('chấm sao: danh sách dải phim đổi tham chiếu', sel(useStore.getState()) !== before);
    const zoomCommits = await measure(() => st.setZoom(1.7));
    const hoverCommits = await measure(() => st.setHoverSlider(['skin.smooth']));
    const toastCommits = await measure(() => { st.pushToast('ok', 'x'); });
    const paramCommits = await measure(() => st.setParam('color.exposure' as any, 0.8 as any, 'drag'));
    check('hover slider: 0 commit dưới <App> (không ai đăng ký khi tắt overlay)', hoverCommits === 0, `commits=${hoverCommits}`);
    check('zoom: chỉ stage vẽ lại (≤ 2 commit, không phải cả cây)', zoomCommits <= 2, `commits=${zoomCommits}`);
    check('toast: ≤ 2 commit', toastCommits <= 2, `commits=${toastCommits}`);
    check('kéo thanh trượt vẫn vẽ (>0 commit) — panel phải thấy giá trị', paramCommits > 0, `commits=${paramCommits}`);

    /* RT-05: engine không gọi được → khung xem nói đúng + có nút Khởi động lại; lý do thường → dòng phụ. */
    console.log('RT-05 · khung xem nói thật vì sao preview hỏng');
    await act(async () => { st._applyAfter(st.photoId!, 'blob:x/rt05', 1, 100, true); });
    await act(async () => { st._setPreviewState({ phase: 'error', message: 'The engine is not responding.', reason: 'unreachable' }); });
    const hasRestart = !!host.querySelector('[role="status"]') && /Restart engine|Khởi động lại engine/.test(host.textContent ?? '');
    check('status 0 → chip «Engine not responding» + nút Restart engine', hasRestart, (host.querySelector('[role="status"]')?.textContent ?? '').slice(0, 80));
    // Trong harness không có engine nên /health báo chết; đặt 'ok' để nhìn đúng nhánh «engine trả lỗi».
    await act(async () => { useStore.setState({ healthState: 'ok' } as any); st._setPreviewState({ phase: 'error', message: 'params.color.exposure: out of range' }); });
    /* ĐỢI CHỮ HIỆN RỒI HÃY PHÁN (sửa 23/08): `act()` xả xong hàng đợi React, nhưng dòng phụ này
       đi qua một effect đọc `healthState` nên có nhịp thứ hai; máy nhàn thì kịp trong cùng act,
       máy tải nặng thì chưa — đó là toàn bộ nguyên nhân «đỏ 7/10 lượt». Chờ có điều kiện (tối đa
       ~600 ms) thay vì đọc ngay: mã lành thì thấy ngay vòng đầu, mã hỏng vẫn đỏ đúng như trước. */
    let coLoiEngine = false;
    for (let i = 0; i < 30 && !coLoiEngine; i++) {
      coLoiEngine = (host.textContent ?? '').includes('params.color.exposure: out of range');
      /* ĐẶT LẠI 'ok' MỖI VÒNG (23/08, lượt sau) — đây mới là gốc của «đỏ 7/10 lượt», và nó KHÔNG
         phải chuyện chậm-nhanh. Vòng hỏi /health của store vẫn chạy nền trong harness, mà harness
         cho `fetch` ném luôn ⇒ mỗi lượt hỏi ghi đè `healthState = 'unreachable'`
         (useStore.ts:1483). Lúc đó Viewer.tsx:1274 tính `engineDown = true` nên
         `staleMessage = null` (dòng 1276) — dòng phụ BIẾN MẤT dù mã hoàn toàn đúng. Vì thế chờ
         LÂU HƠN làm tình hình TỆ ĐI: thử nới trần 600 ms → 3 s thì từ chập chờn thành đỏ 5/5.
         Giữ nguyên trần, chỉ dựng lại đúng tiền đề của phép thử trước mỗi lượt đọc. */
      if (!coLoiEngine) {
        await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
        // Dựng lại tiền đề NGAY TRƯỚC lượt đọc kế, không phải trước giấc ngủ: đặt rồi ngủ 20 ms là
        // chừa lại đúng 20 ms cho vòng /health chen vào lật ngược (vẫn đỏ 1/6 lượt khi thử kiểu ấy).
        await act(async () => {
          useStore.setState({ healthState: 'ok' } as any);
          st._setPreviewState({ phase: 'error', message: 'params.color.exposure: out of range' });
        });
      }
    }
    check('lỗi 4xx → dòng phụ mang lời của engine', coLoiEngine);
    await act(async () => { st._setPreviewState({ phase: 'idle' }); });
    await act(async () => { root.unmount(); });
    host.remove();
  }

  /* ── UX-06 ─────────────────────────────────────────────────────────────────────────────── */
  console.log('UX-06 · Shift-click chọn dải + ⌘A chọn mọi ảnh đang hiện');
  {
    useStore.getState().removeAllPhotos();
    useStore.getState().addPhotos(Array.from({ length: 12 }, (_, i) => `/x/R_${i}.jpg`));
    const ids = useStore.getState().photoIds;
    useStore.getState().selectPhoto(ids[2]);
    useStore.getState().selectRangeTo(ids[6]);
    let sel = useStore.getState().selectedIds;
    check('⇧click từ ảnh đang mở #2 tới #6 = 5 ảnh', sel.length === 5 && sel[0] === ids[2] && sel[4] === ids[6], sel.map((x) => ids.indexOf(x)).join(','));
    useStore.getState().selectRangeTo(ids[0]);
    sel = useStore.getState().selectedIds;
    check('⇧click ngược về #0 CỘNG dải, không thay', sel.length === 7, `n=${sel.length}`);
    // Lọc «đã gắn cờ»: ⌘A chỉ lấy ảnh đang hiện
    useStore.getState().clearSelection();
    // 22/08 (UX-11): `toggleFlag(id)` thành `togglePick([ids])`, bộ lọc `'flagged'` thành `'pick'`.
    useStore.getState().togglePick([ids[1], ids[9]]);
    useStore.getState().setStripFilter('pick');
    useStore.getState().selectAllVisible();
    sel = useStore.getState().selectedIds;
    check('⌘A khi lọc cờ = 2 ảnh có cờ, không phải 12', sel.length === 2 && sel.includes(ids[1]) && sel.includes(ids[9]), `n=${sel.length}`);
    useStore.getState().setStripFilter('all');
    // ⌘A qua bàn phím thật
    {
      let opened = 0;
      function Probe() { useShortcuts({ onOpenPhotos: () => { opened += 1; } }); return React.createElement('input', { id: 'kw', type: 'text' }); }
      const host = win.document.createElement('div'); win.document.body.appendChild(host);
      const root = createRoot(host);
      await act(async () => { root.render(React.createElement(Probe)); });
      useStore.getState().clearSelection();
      win.document.body.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'a', metaKey: true, bubbles: true, cancelable: true }));
      check('⌘A focus=body → chọn 12 ảnh', useStore.getState().selectedIds.length === 12, `n=${useStore.getState().selectedIds.length}`);
      useStore.getState().clearSelection();
      const kw = win.document.getElementById('kw'); kw.focus();
      kw.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'a', metaKey: true, bubbles: true, cancelable: true }));
      check('⌘A focus=text → KHÔNG chọn ảnh (ô nhập giữ phím)', useStore.getState().selectedIds.length === 0);
      check('đối chứng: hook vẫn sống (opened chưa gọi)', opened === 0);
      await act(async () => { root.unmount(); }); host.remove();
    }
  }

  /* ── UX-11 ─────────────────────────────────────────────────────────────────────────────── */
  console.log('UX-11 · ← → đổi ảnh khi focus không ở thanh trượt/dial, không ở tab Design');
  {
    function Probe() { useShortcuts({}); return React.createElement('div', null,
      React.createElement('input', { type: 'range', id: 'ar' }),
      React.createElement('div', { tabIndex: 0, id: 'dial' }),
      React.createElement('button', { id: 'thumb' }, 't')); }
    const host = win.document.createElement('div'); win.document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () => { root.render(React.createElement(Probe)); });
    const ids = useStore.getState().photoIds;
    useStore.getState().selectPhoto(ids[4]);
    useStore.getState().setSection('color');
    const arrow = (target: any, key: string) => target.dispatchEvent(new win.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    arrow(win.document.body, 'ArrowRight');
    check('→ focus=body → ảnh #5', useStore.getState().photoId === ids[5], `#${ids.indexOf(useStore.getState().photoId!)}`);
    arrow(win.document.getElementById('thumb'), 'ArrowLeft');
    check('← focus=button (ô dải phim) → ảnh #4', useStore.getState().photoId === ids[4]);
    arrow(win.document.getElementById('ar'), 'ArrowRight');
    check('→ focus=range → KHÔNG đổi ảnh (thanh trượt giữ mũi tên)', useStore.getState().photoId === ids[4]);
    arrow(win.document.getElementById('dial'), 'ArrowRight');
    check('→ focus=tabindex=0 (dial/crop) → KHÔNG đổi ảnh', useStore.getState().photoId === ids[4]);
    useStore.getState().setSection('design');
    arrow(win.document.body, 'ArrowRight');
    check('→ ở tab Design → KHÔNG đổi ảnh (nudge layer)', useStore.getState().photoId === ids[4]);
    useStore.getState().setSection('color');
    await act(async () => { root.unmount(); }); host.remove();
  }

  /* ── RT-09 ─────────────────────────────────────────────────────────────────────────────── */
  console.log('RT-09 · chép chỉnh sửa nhiều tab, dán lên lô = một bước undo, nét vẽ không đi theo');
  {
    const ids = useStore.getState().photoIds;
    useStore.getState().clearSelection();
    useStore.getState().selectPhoto(ids[0]);
    const st = useStore.getState();
    st.setParam('color.exposure' as any, 0.33 as any, 'commit'); await Promise.resolve();
    st.setParam('skin.freq_sep' as any, 61 as any, 'commit'); await Promise.resolve();
    st.setParam('crop.rect' as any, { x: 0.1, y: 0.1, w: 0.5, h: 0.5 } as any, 'commit'); await Promise.resolve();
    st.setParam('heal.strokes' as any, [{ id: 'h1', mode: 'spot', points: [[0.5, 0.5]], radius: 0.01 }] as any, 'commit'); await Promise.resolve();
    const { DEFAULT_COPY_SECTIONS } = await import('../../src/lib/editClipboard');
    check('mặc định chép mọi tab có tham số TRỪ crop', !DEFAULT_COPY_SECTIONS.includes('crop') && DEFAULT_COPY_SECTIONS.includes('portrait'));
    useStore.getState().copyEdits(DEFAULT_COPY_SECTIONS);
    const clip = useStore.getState().editClipboard;
    check('bảng chép có 6 tab, không có heal.strokes', !!clip && clip.sections.length === 6 && !('heal.strokes' in (clip.values.portrait ?? {})), JSON.stringify(Object.keys(clip?.values.portrait ?? {}).filter((k) => k.startsWith('heal'))));
    // ảnh #3 có nét vá riêng — dán không được xoá
    useStore.getState().selectPhoto(ids[3]);
    useStore.getState().setParam('heal.strokes' as any, [{ id: 'h9', mode: 'spot', points: [[0.2, 0.2]], radius: 0.02 }] as any, 'commit'); await Promise.resolve();
    useStore.getState().selectPhoto(ids[0]);
    useStore.getState().clearSelection();
    for (const i of [1, 2, 3, 4, 5]) useStore.getState().toggleSelected(ids[i], true);
    const before = useStore.getState().history.length;
    let writes = 0; const unsub = useStore.subscribe(() => { writes += 1; });
    const applied = useStore.getState().pasteEdits();
    unsub();
    const a = useStore.getState();
    check('dán lên 5 ảnh đã chọn', applied === 5 && [1, 2, 3, 4, 5].every((i) => (a.photos[ids[i]].params as any).color.exposure === 0.33 && (a.photos[ids[i]].params as any).skin.freq_sep === 61), `applied=${applied}`);
    check('crop KHÔNG đi theo (mặc định)', (a.photos[ids[1]].params as any).crop.rect == null || (a.photos[ids[1]].params as any).crop.rect.w !== 0.5, JSON.stringify((a.photos[ids[1]].params as any).crop.rect));
    check('nét vá của ảnh #3 còn nguyên (G2/§C-3)', (a.photos[ids[3]].params as any).heal.strokes?.[0]?.id === 'h9');
    check('một bước undo lô + ≤ 4 lượt ghi store', a.history.length === before + 1 && a.history[a.historyIndex].batch?.length === 5 && writes <= 4, `hist=${a.history.length - before} writes=${writes}`);
    a.undo();
    const b = useStore.getState();
    // Ảnh đang mở (#0, nguồn chép) KHÔNG nằm trong lô ⇒ undo đáp xuống ảnh đầu lô (#1) — đúng luật
    // «landing» của bước lô (historyLanding): khung xem phải cho thấy tấm vừa được trả lại.
    check('⌘Z trả cả 5 ảnh về cũ, khung xem đáp xuống ảnh đầu lô', [1, 2, 3, 4, 5].every((i) => (b.photos[ids[i]].params as any).color.exposure === 0) && b.photoId === ids[1], `exp=${[1,2,3,4,5].map((i)=>(b.photos[ids[i]].params as any).color.exposure).join(',')} photo=#${ids.indexOf(b.photoId!)}`);
    useStore.setState({ editClipboard: null } as any);
    const n0 = useStore.getState().pasteEdits();
    check('chưa chép mà dán → 0 ảnh + toast cảnh báo', n0 === 0 && useStore.getState().toasts.some((x) => x.tone === 'warn'));
  }

  /* ── UX-05 / RT-08 ─────────────────────────────────────────────────────────────────────── */
  console.log('UX-05 · thiết lập xuất nhớ qua phiên (localStorage)');
  {
    const { EXPORT_PREFS_KEY, loadExportPrefs, sanitizeExportPrefs } = await import('../../src/lib/exportPrefs');
    useStore.getState().setOutputDir('/Volumes/Giao/Album A');
    useStore.getState().setExportSettings({ size: 'full', format: 'png', fast: false } as any);
    const raw = JSON.parse(win.localStorage.getItem(EXPORT_PREFS_KEY) ?? 'null');
    check('setOutputDir/setExportSettings ghi localStorage', raw && raw.outputDir === '/Volumes/Giao/Album A' && raw.size === 'full' && raw.format === 'png' && raw.fast === false, JSON.stringify(raw));
    const back = loadExportPrefs();
    check('loadExportPrefs đọc lại đúng bộ', back.outputDir === '/Volumes/Giao/Album A' && back.size === 'full' && back.withDesign === true);
    const junk = sanitizeExportPrefs({ outputDir: 7, size: 'huge', quality: 'x', format: 'gif' });
    check('bản ghi hỏng rơi về mặc định từng trường', junk.outputDir === null && junk.size === 'medium' && junk.quality === 95 && junk.format === 'jpg');
    useStore.getState().setOutputDir(null);
    useStore.getState().setExportSettings({ size: 'medium', format: 'jpg', fast: true } as any);
  }

  /* ── UX-09 / RT-11 ─────────────────────────────────────────────────────────────────────── */
  console.log('UX-09 · toast lỗi DÍNH, toast ok tự tan; RT-11 · toast mang nút hành động');
  {
    useStore.setState({ toasts: [] } as any);
    const st = useStore.getState();
    const err = st.pushToast('error', 'boom');
    const ok = st.pushToast('ok', 'fine');
    let clicked = 0;
    const act2 = st.pushToast('ok', 'done', { action: { label: 'Open folder', onClick: () => { clicked += 1; } } });
    const soft = st.pushToast('error', 'soft', { sticky: false });
    await new Promise((r) => setTimeout(r, 6100));
    const live = useStore.getState().toasts.map((x) => x.id);
    check('sau 6 s: lỗi còn, ok đã tan', live.includes(err) && !live.includes(ok) && !live.includes(act2), live.join(','));
    check('lỗi truyền {sticky:false} cũng tự tan sau 6 s', !live.includes(soft), live.join(','));
    // nút hành động vẽ ra và bấm được
    const { ToastViewport } = await import('../../src/components/ToastViewport');
    const host = win.document.createElement('div'); win.document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () => { root.render(React.createElement(ToastViewport)); });
    await act(async () => { useStore.getState().pushToast('ok', 'Exported 3 photos to «Album A»', { action: { label: 'Open folder', onClick: () => { clicked += 1; } } }); });
    const btns = Array.from(host.querySelectorAll('button')) as HTMLButtonElement[];
    /* 05/09 (mục 1.5): nút «Mở thư mục» trên toast là IconButton — tên nằm ở `aria-label`, không
       còn ở textContent. Gate đọc CẢ HAI: hợp đồng là «có một nút riêng mang tên ấy», không
       phải «nút ấy in chữ». */
    const actionBtn = btns.find((b) =>
      /Open folder|Mở thư mục/.test(`${b.textContent ?? ''} ${b.getAttribute('aria-label') ?? ''}`));
    check('toast có nút «Mở thư mục» riêng (không lồng button)', !!actionBtn && !actionBtn.closest('button button'), btns.map((b) => b.textContent).join('|'));
    await act(async () => { actionBtn?.click(); });
    check('bấm nút: onClick chạy + toast tự đóng', clicked === 1 && !useStore.getState().toasts.some((x) => x.text.startsWith('Exported 3')), `clicked=${clicked}`);
    await act(async () => { root.unmount(); }); host.remove();
    useStore.setState({ toasts: [] } as any);
  }

  /* ── UX-12 ─────────────────────────────────────────────────────────────────────────────── */
  console.log('UX-12 · đang xuất lô vẫn đổi được workspace; hộp thoại Xuất không bị unmount');
  {
    const { App } = await import('../../src/App');
    const { setDialogExportRunning } = await import('../../src/lib/exportRunState');
    const host = win.document.createElement('div'); win.document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () => { root.render(React.createElement(App)); });
    useStore.setState({ workspace: 'retouch', toasts: [] } as any);
    // Lô ⌘E đang chạy trong store + hộp thoại Xuất báo đang có lô
    await act(async () => {
      useStore.setState({ job: { id: 'j1', state: 'running', done: 1, total: 10, outputs: [], skipped: [], transport: 'sse', frac: 0, stage: null, cancelling: false, currentPath: null, error: null } } as any);
      setDialogExportRunning(true);
    });
    const tab = (label: string) => (Array.from(host.querySelectorAll('button')) as HTMLButtonElement[]).find((b) => b.textContent?.trim() === label);
    await act(async () => { tab('Fast Cut')?.click(); });
    const ws = useStore.getState().workspace;
    check('đang xuất: bấm Fast Cut → sang Cut (trước: toast từ chối)', ws === 'cut' && !useStore.getState().toasts.some((x) => x.tone === 'warn'), `workspace=${ws} toasts=${useStore.getState().toasts.map((x) => x.text).join('|')}`);
    // Hộp thoại Xuất vẫn mounted ở Cut: mở nó (store) thì DOM phải có role=dialog
    await act(async () => { useStore.getState().setExportOpen(true); });
    /* Hỏi ở `document`, không ở `host`: từ 05/09 hộp Xuất đi qua `DialogShell`, và vỏ ấy
       `createPortal` lên `document.body`. Phép thử không đổi nghĩa — vẫn là «hộp có mọc ra
       không» — chỉ là hỏi đúng chỗ nó được vẽ. */
    check('ở Cut, ExportDialogHost vẫn sống (mở được hộp thoại)', win.document.body.querySelector('[role="dialog"][aria-modal="true"]') !== null);
    await act(async () => { useStore.getState().setExportOpen(false); });
    await act(async () => { tab('Retouch')?.click(); });
    check('quay lại Retouch', useStore.getState().workspace === 'retouch');
    await act(async () => { setDialogExportRunning(false); useStore.setState({ job: null } as any); });
    await act(async () => { root.unmount(); }); host.remove();
  }

  /* ── UX-11c · CULL ─────────────────────────────────────────────────────────────────────── */
  console.log('UX-11c · cờ giữ/loại: ba trạng thái, lọc, MỘT bước undo cho cả lô, không đụng lô xuất');
  {
    const { cullWalk, makeCullCounts, countCull, visiblePhotoIds } = await import('../../src/store/useStore');
    const st = () => useStore.getState();
    st().removeAllPhotos();
    st().addPhotos(Array.from({ length: 12 }, (_, i) => `/cull/C_${i}.jpg`));
    const ids = st().photoIds;

    /* (a) BA TRẠNG THÁI, và P/X không phải một công tắc hai chiều mà là hai lựa chọn. */
    check('mặc định mọi ảnh «chưa xét»', ids.every((id) => st().photos[id].cull === 'none'));
    st().togglePick([ids[0]]);
    check('P → giữ', st().photos[ids[0]].cull === 'pick', st().photos[ids[0]].cull);
    st().toggleReject([ids[0]]);
    check('X trên tấm đang GIỮ → loại thẳng (không phải về «chưa xét» rồi mới loại)', st().photos[ids[0]].cull === 'reject', st().photos[ids[0]].cull);
    st().toggleReject([ids[0]]);
    check('X lần nữa → gỡ về «chưa xét»', st().photos[ids[0]].cull === 'none');
    st().togglePick([ids[0]]);
    st().setCull([ids[0]], 'none');
    check('U (setCull none) → gỡ cờ', st().photos[ids[0]].cull === 'none');

    /* (b) LÔ = ĐANG CHỌN, không chọn gì thì tấm đang mở — một cửa `cullTargetIds`. */
    st().clearSelection();
    st().selectPhoto(ids[3]);
    check('không chọn gì: lô cull = tấm đang mở', st().cullTargetIds().join() === ids[3]);
    st().toggleSelected(ids[5], true);
    st().toggleSelected(ids[6], true);
    check('đang chọn 2: lô cull = 2 tấm đó, KHÔNG kèm tấm đang mở', st().cullTargetIds().length === 2, st().cullTargetIds().join());

    /* (c) MỘT BƯỚC UNDO CHO CẢ LÔ — bài học RT-06. */
    st().clearSelection();
    const cullStepsBefore = st().history.filter((e: any) => e.cull).length;
    st().setCull(ids.slice(0, 8), 'reject');
    const pushed = st().history.filter((e: any) => e.cull).length - cullStepsBefore;
    /* Đếm BƯỚC MANG CỜ, không đếm độ dài ngăn xếp: `pushCullHistory` có thể chèn thêm mốc
       «Open photo» khi ảnh chủ chưa có bước nào (mốc đó là chỗ để ⌘Z lùi VỀ, không phải một
       thao tác của người dùng) — đo độ dài thì con số nhảy theo việc ảnh chủ đã có lịch sử hay
       chưa, tức phép thử đo nhầm thứ. */
    check('gắn cờ 8 ảnh = ĐÚNG 1 bước cờ, không phải 8', pushed === 1, `pushed=${pushed}`);
    const lastStep: any = st().history[st().historyIndex];
    check('bước đó mang trước/sau của cả 8 ảnh', lastStep?.cull?.length === 8, `n=${lastStep?.cull?.length}`);
    check('8 ảnh đều mang cờ loại', ids.slice(0, 8).every((id) => st().photos[id].cull === 'reject'));
    st().undo();
    check('⌘Z một lần trả CẢ 8 ảnh về «chưa xét»', ids.slice(0, 8).every((id) => st().photos[id].cull === 'none'), ids.slice(0, 8).map((id) => st().photos[id].cull).join());
    st().redo();
    check('⌘⇧Z đưa CẢ 8 ảnh trở lại «loại»', ids.slice(0, 8).every((id) => st().photos[id].cull === 'reject'));
    st().undo();
    /* Lô không đổi gì thì KHÔNG đẻ bước rỗng. */
    const hIdle = st().history.length;
    st().setCull(ids.slice(0, 8), 'none'); // cả 8 đang là 'none' rồi
    check('gắn đúng cờ đang có = 0 bước mới (không mục lịch sử rỗng)', st().history.length === hIdle, `${hIdle}→${st().history.length}`);

    /* (d) BƯỚC CULL KHÔNG ĐƯỢC DÁN ĐÈ PARAMS — cái bẫy «kéo → X → nhả → ⌘Z ⌘Z».
       Không dùng UI: dựng đúng chuỗi bằng API store. */
    st().clearSelection();
    st().selectPhoto(ids[1]);
    st().setParam('color.exposure' as any, 0 as any, 'commit'); await Promise.resolve();
    const p0 = st().photos[ids[1]].params.color.exposure;
    st().setParam('color.exposure' as any, 0.5 as any, 'drag');   // kéo, chưa commit
    st().togglePick([ids[1]]);                                     // X/P giữa chừng
    st().setParam('color.exposure' as any, 0.9 as any, 'commit'); await Promise.resolve();
    st().undo(); // lùi bước tham số
    st().undo(); // lùi bước cờ — KHÔNG được kéo exposure về 0.5
    const after2 = st().photos[ids[1]].params.color.exposure;
    check('kéo→gắn cờ→nhả→⌘Z⌘Z: bước cờ KHÔNG dán lại params giữa chừng', after2 === p0, `exposure=${after2} (mốc ${p0})`);
    check('và cờ đã được gỡ đúng', st().photos[ids[1]].cull === 'none', st().photos[ids[1]].cull);

    /* (e) `cullWalk` — hàm thuần, đối chứng cả hai chiều + ảnh bị nhiều bước đụng. */
    const H: any[] = [
      { photoId: 'a', params: null, before: null, label: 'x', cull: [{ photoId: 'a', before: 'none', after: 'pick' }] },
      { photoId: 'a', params: null, before: null, label: 'y', cull: [{ photoId: 'a', before: 'pick', after: 'reject' }] },
    ];
    check('cullWalk lùi 1→-1: ảnh về trạng thái ĐẦU (bước xa nhất thắng)', cullWalk(H, 1, -1).get('a') === 'none', String(cullWalk(H, 1, -1).get('a')));
    check('cullWalk tiến -1→1: ảnh tới trạng thái CUỐI', cullWalk(H, -1, 1).get('a') === 'reject', String(cullWalk(H, -1, 1).get('a')));
    check('cullWalk: bước không mang cờ góp 0 lượt ghi', cullWalk([{ photoId: 'a' } as any], -1, 0).size === 0);

    /* (f) BỘ LỌC — năm chip, và lọc KHÔNG teo lô xuất. */
    st().clearSelection();
    st().setCull(ids.slice(0, 3), 'pick');
    st().setCull(ids.slice(3, 5), 'reject');
    st().setStripFilter('pick');
    check('lọc «Giữ» = 3', visiblePhotoIds(st()).length === 3, String(visiblePhotoIds(st()).length));
    st().setStripFilter('reject');
    check('lọc «Loại» = 2', visiblePhotoIds(st()).length === 2, String(visiblePhotoIds(st()).length));
    st().setStripFilter('unset');
    check('lọc «Chưa xét» = 7', visiblePhotoIds(st()).length === 7, String(visiblePhotoIds(st()).length));
    st().setStripFilter('all');
    check('lọc «Tất cả» = 12 và trả THẲNG photoIds (không sao chép)', visiblePhotoIds(st()) === st().photoIds);

    /* BẤT BIẾN: bộ lọc không đụng lô xuất. `editedIds` của hộp Xuất đọc `photoIds` thô. */
    st().selectPhoto(ids[7]);
    st().setParam('color.exposure' as any, 0.4 as any, 'commit'); await Promise.resolve();
    const dirtyAll = st().photoIds.filter((id) => st().photos[id].dirty).length;
    st().setStripFilter('pick'); // ảnh #7 KHÔNG mang cờ giữ ⇒ bị lọc khuất
    const dirtyWhileFiltered = st().photoIds.filter((id) => st().photos[id].dirty).length;
    check('đang lọc «Giữ»: lô «đã sửa» của hộp Xuất KHÔNG teo', dirtyWhileFiltered === dirtyAll && dirtyAll > 0, `${dirtyAll} → ${dirtyWhileFiltered}`);
    check('và ảnh bị lọc khuất vẫn nằm nguyên trong photoIds', st().photoIds.length === 12);
    st().setStripFilter('all');

    /* (g) SỐ ĐẾM — selector CÓ NHỚ phải trả đúng tham chiếu cũ khi không con số nào đổi. */
    const counts = makeCullCounts();
    const c1 = counts(st());
    check('đếm: 3 giữ · 2 loại · 7 chưa xét · 12 tất cả', c1.pick === 3 && c1.reject === 2 && c1.unset === 7 && c1.all === 12, JSON.stringify(c1));
    st().setZoom(1.4); // một lượt ghi store KHÔNG đụng cờ
    check('đếm: lượt ghi không đụng cờ → GIỮ NGUYÊN tham chiếu (không kéo dải phim vẽ lại)', counts(st()) === c1);
    st().togglePick([ids[9]]);
    check('đếm: gắn thêm một cờ → đổi tham chiếu', counts(st()) !== c1 && counts(st()).pick === 4);
    check('countCull đếm đúng trong một lô con', countCull(st().photos, ids.slice(0, 3), 'pick') === 3, String(countCull(st().photos, ids.slice(0, 3), 'pick')));

    /* (h) KHÔNG XOÁ FILE, KHÔNG XOÁ ẢNH — cờ chỉ là nhãn. */
    check('sau mọi thao tác cờ, thư viện vẫn đủ 12 ảnh', st().photoIds.length === 12);
    check('và mọi path còn nguyên', st().photoIds.every((id) => !!st().photos[id].path));

    /* (i) GỠ MỘT ẢNH ĐANG NẰM TRONG MỘT BƯỚC CỜ LÔ.
       `dropPhotosFromHistory` (lib/historyModel — ngoài vùng đợt này) KHÔNG biết tới trường
       `cull`, nên nó để lại những mục cờ trỏ vào một id đã biến mất. Ca này chốt rằng đường
       undo vẫn đi qua được: `applyHistory` bỏ qua id không còn ảnh thay vì ném. */
    st().clearSelection();
    // Chụp cờ TRƯỚC bước lô — mốc mà ⌘Z phải trả về, chứ không phải một hằng đoán bừa.
    const was0 = st().photos[ids[0]].cull;
    const was2 = st().photos[ids[2]].cull;
    st().setCull([ids[0], ids[1], ids[2]], 'reject');
    st().removePhoto(ids[1]);
    check('gỡ một ảnh trong lô cờ: thư viện còn 11', st().photoIds.length === 11, String(st().photoIds.length));
    let threw = '';
    try { st().undo(); } catch (e: any) { threw = String(e?.message ?? e); }
    check('⌘Z sau đó KHÔNG ném', threw === '', threw);
    check('hai ảnh còn sống được trả về ĐÚNG cờ trước bước lô',
      st().photos[ids[0]].cull === was0 && st().photos[ids[2]].cull === was2,
      `${st().photos[ids[0]].cull}/${st().photos[ids[2]].cull} (mốc ${was0}/${was2})`);
  }

  /* ── UX-11c · CỜ ĐI VÀO TỰ-LƯU PHIÊN ───────────────────────────────────────────────────── */
  console.log('UX-11c · cờ vào/ra file phiên, và file CŨ (chỉ có `flagged`) vẫn đọc được');
  {
    const { buildRetouchSessionDoc, parseRetouchSessionDoc } = await import('../../src/lib/sessionPersist');
    const st = useStore.getState();
    const doc = buildRetouchSessionDoc(st as any);
    const withFlag = doc.photos.filter((p) => p.cull !== 'none');
    check('ghi: cờ có mặt trong tài liệu phiên', withFlag.length > 0, `${withFlag.length} ảnh mang cờ`);
    const round = parseRetouchSessionDoc(JSON.stringify(doc));
    const same = round.photos.every((p, i) => p.cull === doc.photos[i].cull);
    check('đọc lại: cờ về đúng từng ảnh', same && round.photos.length === doc.photos.length);

    /* ĐƯỜNG LÙI: file của bản TRƯỚC 22/08 chỉ có `flagged: true`. Bản mới phải đọc nó thành
       `'pick'` chứ không vứt — nâng version là vứt phiên đang dở của Đại ca. */
    const legacy = JSON.stringify({
      format: 'retouch-session',
      version: 1,
      photos: [{ path: '/old/A.jpg', params: {}, rating: 2, flagged: true },
               { path: '/old/B.jpg', params: {}, rating: 0, flagged: false }],
      photoId: null, selectedIds: [], section: 'color',
    });
    const old = parseRetouchSessionDoc(legacy);
    check('file cũ: `flagged: true` → «giữ»', old.photos[0].cull === 'pick', old.photos[0].cull);
    check('file cũ: `flagged: false` → «chưa xét»', old.photos[1].cull === 'none', old.photos[1].cull);
    const junk = JSON.stringify({
      format: 'retouch-session', version: 1,
      photos: [{ path: '/old/C.jpg', params: {}, rating: 0, cull: 'ban-be-nao-do' }],
      photoId: null, selectedIds: [], section: 'color',
    });
    check('cờ lạ trong file → rơi về «chưa xét» (không lọt vào store một chuỗi không chip nào khớp)',
      parseRetouchSessionDoc(junk).photos[0].cull === 'none');
  }

  /* ── UX-11c · LƯỚI + ẢO HOÁ ────────────────────────────────────────────────────────────── */
  console.log('UX-11c · lưới: hình học, ảo hoá trên 200 ô, phím G');
  {
    const { gridGeometry, VIRTUALISE_FROM } = await import('../../src/components/GridView');
    /* Hình học là hàm thuần — kiểm bằng số, không cần DOM. */
    const g = gridGeometry(1000, 140, 100);
    check('1000px / ô 140 (gap 12) → 6 cột', g.cols === 6, `cols=${g.cols}`);
    check('100 ảnh / 6 cột → 17 hàng', g.rows === 17, `rows=${g.rows}`);
    check('ô giãn hết bề ngang: 6 ô + 5 gap = 1000', Math.round(g.cellW * 6 + 12 * 5) === 1000, `cellW=${g.cellW}`);
    /* Cửa tự vệ đã suy ra trước: khung hẹp hơn một ô KHÔNG được ra 0 cột (0 cột = Infinity hàng). */
    check('khung hẹp hơn một ô → 1 cột, KHÔNG phải 0', gridGeometry(60, 280, 10).cols === 1);
    check('không ảnh nào → 0 hàng, không NaN', gridGeometry(1000, 140, 0).rows === 0);
    check('ngưỡng ảo hoá là 200', VIRTUALISE_FROM === 200);

    /* Phím G qua bàn phím thật + hàng rào tab Thiết kế. */
    function Probe() { useShortcuts({}); return React.createElement('div', null); }
    const host = win.document.createElement('div'); win.document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () => { root.render(React.createElement(Probe)); });
    const key = (k: string) => win.document.body.dispatchEvent(new win.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
    useStore.setState({ workspace: 'retouch' } as any);
    useStore.getState().setSection('color');
    useStore.getState().setGridMode(false);
    key('g');
    check('G → bật lưới', useStore.getState().gridMode === true);
    key('g');
    check('G lần nữa → tắt lưới', useStore.getState().gridMode === false);
    /* Panel kính của dải phim phải tự đóng khi lưới bật — hai lưới chồng nhau vô nghĩa. */
    useStore.getState().setStripExpanded(true);
    useStore.getState().setGridMode(true);
    check('bật lưới → panel kính của dải phim tự đóng', useStore.getState().stripExpanded === false);
    useStore.getState().setGridMode(false);
    /* U ở tab Thiết kế thuộc về DesignPanel (thêm hình chữ nhật) — cull phải NHẢ phím. */
    /* Tấm CUỐI của thư viện, không phải chỉ số 11 viết cứng: ca «gỡ một ảnh trong lô cờ» ở
       khối trên vừa rút thư viện xuống 11 tấm, nên một chỉ số cứng là `undefined.cull`. */
    const ids2 = useStore.getState().photoIds;
    const last = ids2[ids2.length - 1];
    useStore.getState().clearSelection();
    useStore.getState().selectPhoto(last);
    useStore.getState().setCull([last], 'pick');
    useStore.getState().setSection('design');
    key('u');
    check('U ở tab Thiết kế → KHÔNG gỡ cờ (phím thuộc DesignPanel)', useStore.getState().photos[last].cull === 'pick');
    key('x');
    check('X ở tab Thiết kế → KHÔNG gắn cờ loại', useStore.getState().photos[last].cull === 'pick');
    key('g');
    check('G ở tab Thiết kế → KHÔNG bật lưới', useStore.getState().gridMode === false);
    useStore.getState().setSection('color');
    key('x');
    check('X ở tab Màu → gắn cờ loại (phím sống lại ngoài Thiết kế)', useStore.getState().photos[last].cull === 'reject');
    key('u');
    check('U ở tab Màu → gỡ cờ', useStore.getState().photos[last].cull === 'none');
    await act(async () => { root.unmount(); }); host.remove();
  }

  /* ── UX-11c · LƯỚI KHÔNG TỤT KHUNG HÌNH ────────────────────────────────────────────────
     Lệnh của đợt này nói thẳng: «dải phim hiện có memo rồi, lưới mới phải không tụt khung
     hình». Hai phép đo, cả hai bằng SỐ:
       1. 800 ảnh: lưới chỉ dựng số ô ĐANG THẤY, không phải 800.
       2. Kéo thanh trượt (mỗi tick 'drag' thay `photos` trong store) không kéo lưới vẽ lại. */
  console.log('UX-11c · lưới 800 ảnh: ảo hoá cắt số ô, và kéo thanh trượt không vẽ lại lưới');
  {
    const { GridView } = await import('../../src/components/GridView');
    const st = () => useStore.getState();
    st().removeAllPhotos();
    st().addPhotos(Array.from({ length: 800 }, (_, i) => `/big/B_${i}.jpg`));
    st().selectPhoto(st().photoIds[0]);
    st().setGridCell(140);

    /* jsdom trả `clientWidth/clientHeight = 0`, mà lớp ảo hoá chỉ bật khi đo được khung — nên
       ép hai số đó thành 1280×800 bằng đúng cửa mà `ResizeObserver` sẽ đọc. Không giả lập thì
       phép đo này chỉ chứng minh jsdom không có layout, chứ không chứng minh gì về lưới. */
    const proto = win.HTMLElement.prototype;
    const oldW = Object.getOwnPropertyDescriptor(proto, 'clientWidth');
    const oldH = Object.getOwnPropertyDescriptor(proto, 'clientHeight');
    Object.defineProperty(proto, 'clientWidth', { configurable: true, get() { return 1280; } });
    Object.defineProperty(proto, 'clientHeight', { configurable: true, get() { return 800; } });

    const host = win.document.createElement('div'); win.document.body.appendChild(host);
    const root = createRoot(host);
    let commits = 0;
    await act(async () => {
      root.render(React.createElement(React.Profiler, { id: 'grid', onRender: () => { commits += 1; } }, React.createElement(GridView)));
    });
    const cells = host.querySelectorAll('[role="listbox"] > div').length;
    check('800 ảnh: lưới dựng ≤ 200 ô (ảo hoá), không phải 800', cells > 0 && cells <= 200, `ô dựng = ${cells}/800`);

    commits = 0;
    await act(async () => { st().setParam('color.exposure' as any, 0.6 as any, 'drag'); });
    check('kéo thanh trượt: lưới 0 lượt vẽ lại (danh sách giữ tham chiếu)', commits === 0, `commits=${commits}`);

    commits = 0;
    await act(async () => { st().togglePick([st().photoIds[0]]); });
    check('gắn cờ một ô đang thấy: lưới CÓ vẽ lại (huy hiệu phải hiện ra)', commits > 0, `commits=${commits}`);

    await act(async () => { root.unmount(); }); host.remove();
    if (oldW) Object.defineProperty(proto, 'clientWidth', oldW);
    if (oldH) Object.defineProperty(proto, 'clientHeight', oldH);
    st().removeAllPhotos();
  }

  /* ── UX-11c · DẢI PHIM: popover lọc + hai nút cờ nhắm CẢ LÔ ───────────────────────────────
     Mũi F 27/08 gom thanh chip lọc + nút sắp xếp về MỘT nút «Lọc & sắp xếp» (less chrome, lệnh
     Đại ca) — 6 lựa chọn lọc vẫn là 6 radio trong MỘT radiogroup, chỉ dọn vào popover. Phép đo
     giữ nguyên từng câu; thêm đúng một cú mở popover trước khi đếm. */
  console.log('UX-11c · dải phim: 6 lựa chọn lọc trong popover bấm được, hai nút cờ ăn cả lô đang chọn');
  {
    const { App } = await import('../../src/App');
    const st = () => useStore.getState();
    st().removeAllPhotos();
    st().addPhotos(Array.from({ length: 6 }, (_, i) => `/strip/S_${i}.jpg`));
    const ids = st().photoIds;
    st().setStripFilter('all');
    st().setGridMode(false);
    st().selectPhoto(ids[0]);

    const host = win.document.createElement('div'); win.document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () => { root.render(React.createElement(App)); });
    useStore.setState({ workspace: 'retouch' } as any);

    /* Mở popover lọc trước — nút mang aria-label «Lọc & sắp xếp» (khoá `Filter & sort`). */
    const nutLoc = (Array.from(host.querySelectorAll('button')) as HTMLButtonElement[])
      .find((b) => /^(Filter & sort|Lọc & sắp xếp)$/.test(b.getAttribute('aria-label') ?? ''));
    check('footer có nút «Lọc & sắp xếp» (một nút thay 7 icon lọc+sắp cũ)', !!nutLoc);
    await act(async () => { nutLoc?.click(); });
    const chips = Array.from(host.querySelectorAll('[role="radiogroup"] [role="radio"]')) as HTMLButtonElement[];
    check('popover lọc có ĐÚNG 6 lựa chọn (all·chưa xét·giữ·loại·đã sửa·sao)', chips.length === 6, `n=${chips.length}`);
    check('mỗi lựa chọn có tên tiếng Việt đầy đủ trong aria-label (icon không phải là tên)',
      chips.every((c) => (c.getAttribute('aria-label') ?? '').length > 2),
      chips.map((c) => c.getAttribute('aria-label')).join(' | '));
    /* Hàng «Giữ» đứng thứ 3 theo `STRIP_FILTERS`. Bấm nó phải ĐỔI THẬT bộ lọc trong store —
       một hàng bấm rồi không xảy ra gì là đúng loại «nút câm» mà file Filmstrip đã cảnh báo.
       Popover CỐ Ý không tự đóng sau cú chọn (người cull nhảy qua lại Chưa xét ↔ Giữ), nên
       `chips[0]` vẫn sống cho cú bấm thứ hai. */
    await act(async () => { chips[2].click(); });
    check('bấm «Giữ» → store đổi bộ lọc', st().stripFilter === 'pick', st().stripFilter);
    await act(async () => { chips[0].click(); });
    check('bấm «Tất cả» → về all', st().stripFilter === 'all');
    /* Đóng popover lại để phần đo hai nút cờ bên dưới chạy trên footer «nghỉ» như người dùng. */
    await act(async () => { nutLoc?.click(); });

    /* HAI NÚT CỜ ĂN CẢ LÔ ĐANG CHỌN — khác nút sao ngay cạnh (nút sao chỉ ăn tấm đang mở). */
    st().clearSelection();
    await act(async () => { st().toggleSelected(ids[2], true); st().toggleSelected(ids[3], true); st().toggleSelected(ids[4], true); });
    const byLabel = (re: RegExp) =>
      (Array.from(host.querySelectorAll('button')) as HTMLButtonElement[])
        .find((b) => re.test(b.getAttribute('aria-label') ?? ''));
    const rejectBtn = byLabel(/^(Reject photo|Loại ảnh này)$/);
    check('dải phim có nút «Loại ảnh này»', !!rejectBtn);
    await act(async () => { rejectBtn?.click(); });
    const marked = ids.filter((id) => st().photos[id].cull === 'reject');
    check('bấm nút Loại khi đang chọn 3 tấm → ĐÚNG 3 tấm ăn cờ (không phải tấm đang mở)',
      marked.length === 3 && !marked.includes(ids[0]), `n=${marked.length} · gồm ${marked.map((x) => ids.indexOf(x)).join(',')}`);
    check('và đó vẫn là MỘT bước undo', (() => { const n = st().history.length; st().undo(); return ids.every((id) => st().photos[id].cull === 'none') && st().history.length === n; })());

    await act(async () => { root.unmount(); }); host.remove();
    st().removeAllPhotos();
  }

  /* ── P2-B · BUỔI CHỤP / KHÁCH (mục 7, phiên 2) ─────────────────────────────────────────
     Năm ca, mỗi ca là một lời hứa của tính năng mà hỏng thì hỏng IM LẶNG:
       1. cửa đọc/đoán thuần — ngày EXIF, ngày trong tên thư mục, thư mục chung, sổ hỏng một dòng;
       2. «cull nhớ theo buổi» — đóng buổi, mở lại, cờ phải về;
       3. «buổi mất khuôn» — `khuonXuatId` treo KHÔNG được ném và KHÔNG được tự xoá;
       4. xoá buổi CHỈ xoá nhãn — không một tấm ảnh nào rời phiên;
       5. bất biến di trú — phiên CŨ (không có `buoiId`) mở lên chạy y hệt, và version vẫn là 1. */
  console.log('P2-B · buổi chụp: cửa đọc thuần');
  {
    const B = await import('../../src/lib/buoiChup');
    check('chuanHoaNgay nhận ngày thật', B.chuanHoaNgay('2026-08-22') === '2026-08-22');
    check('chuanHoaNgay LOẠI ngày không tồn tại (2026-02-30)', B.chuanHoaNgay('2026-02-30') === null);
    check('chuanHoaNgay loại rác', B.chuanHoaNgay('hôm qua') === null && B.chuanHoaNgay(42) === null);
    check('ngayTuExif đọc khuôn EXIF hai-chấm', B.ngayTuExif('2026:08:22 10:11:12') === '2026-08-22');
    check('ngayTuExif bỏ qua chuỗi lạ', B.ngayTuExif('') === null && B.ngayTuExif(null) === null);
    check('ngayTuTenThuMuc · YYYY-MM-DD', B.ngayTuTenThuMuc('2026-08-22 Cuoi An Binh') === '2026-08-22');
    check('ngayTuTenThuMuc · DD-MM-YYYY (VN đọc ngày trước)', B.ngayTuTenThuMuc('22-08-2026 Cuoi') === '2026-08-22');
    check('ngayTuTenThuMuc · YYYYMMDD', B.ngayTuTenThuMuc('20260822_Cuoi_An_Binh') === '2026-08-22');
    check('doanTenKhach cắt ngày ở đầu, giữ dấu tiếng Việt',
      B.doanTenKhach('2026-08-22_Cuoi-An-Bình') === 'Cuoi An Bình', B.doanTenKhach('2026-08-22_Cuoi-An-Bình'));
    check('doanTenKhach: thư mục toàn ngày ⇒ rỗng (không bịa tên)', B.doanTenKhach('2026-08-22') === '');
    check('thuMucChung cắt theo ĐOẠN, không theo ký tự',
      B.thuMucChung(['/a/buoi-1/x.jpg', '/a/buoi-10/y.jpg']) === '/a',
      String(B.thuMucChung(['/a/buoi-1/x.jpg', '/a/buoi-10/y.jpg'])));
    check('thuMucChung một ảnh ⇒ thư mục chứa nó', B.thuMucChung(['/a/b/x.jpg']) === '/a/b');
    check('thuMucChung lô rỗng ⇒ null', B.thuMucChung([]) === null);

    // Khung sai thì NÉM; từng bản ghi sai thì bỏ bản ghi đó, cứu phần còn lại.
    let nem = false;
    try { B.parseBuoiChupDoc('{"format":"khong-phai","version":1,"buois":[]}'); } catch { nem = true; }
    check('parseBuoiChupDoc ném khi khung sai', nem);
    const doc = B.parseBuoiChupDoc(JSON.stringify({
      format: 'buoi-chup', version: 1, buoiId: 'b_2',
      buois: [
        { id: 'b_1', tenKhach: 'An Bình', ngayChup: 'rác', trangThai: 'lạ', cull: { '/a.jpg': 'pick', '/b.jpg': 'xxx' }, taoLuc: 1 },
        { tenKhach: 'Không id' },
        { id: 'b_2', tenKhach: 'Kỷ yếu 12A3', ngayChup: '2026-08-01', khuonXuatId: 'kx_khong_ton_tai', taoLuc: 2, suaLuc: 9 },
      ],
    }));
    check('sổ hỏng một dòng: cứu 2/3 bản ghi', doc.buois.length === 2, `n=${doc.buois.length}`);
    check('ngày rác ⇒ mặc định hợp lệ, KHÔNG vứt bản ghi', /^\d{4}-\d{2}-\d{2}$/.test(doc.buois[0].ngayChup));
    check('trạng thái lạ ⇒ «chua-chinh»', doc.buois[0].trangThai === 'chua-chinh');
    check('cờ cull lạ bị bỏ, cờ thật ở lại',
      doc.buois[0].cull['/a.jpg'] === 'pick' && doc.buois[0].cull['/b.jpg'] === undefined);
    check('P2-B ca 3 — khuonXuatId TREO vẫn được giữ nguyên, không ném, không tự xoá',
      doc.buois[1].khuonXuatId === 'kx_khong_ton_tai');
    check('buoiId trỏ đúng một buổi còn sống', doc.buoiId === 'b_2');
    const doc2 = B.parseBuoiChupDoc(JSON.stringify({ format: 'buoi-chup', version: 1, buoiId: 'b_ma', buois: [] }));
    check('buoiId trỏ vào buổi đã bị lọc ⇒ null (không kẹt ở một header rỗng)', doc2.buoiId === null);
  }

  console.log('P2-B · cull nhớ theo buổi: đóng buổi, mở lại, cờ phải về');
  {
    const st = () => useStore.getState();
    st().removeAllPhotos();
    useStore.setState({ buois: [], buoiId: null } as any);
    const paths = ['/buoi/A_1.jpg', '/buoi/A_2.jpg', '/buoi/A_3.jpg'];
    st().addPhotos(paths);
    const id = st().taoBuoi({ tenKhach: 'Cưới An-Bình', ngayChup: '2026-08-22', anhIds: paths });
    check('ảnh đang mở nhận nhãn buổi', paths.every((p) => st().photos[p].buoiId === id));

    st().setCull([paths[0]], 'pick');
    st().setCull([paths[2]], 'reject');
    /* `!` có căn cứ: buổi mang đúng `id` này vừa được taoBuoi() dựng vài dòng trên, và mọi phép
       dưới đây đều chạy TRƯỚC bất cứ lệnh xoá buổi nào — find() không thể trượt. Ca xoá buổi có
       phép riêng ở dưới, nó đọc lại sổ chứ không dùng closure này. (Cần từ 23/08, khi
       `scripts/` vào tsconfig: bảy chỗ dưới đây trước đó là TS2532 không ai thấy.) */
    const buoi = () => st().buois.find((b: any) => b.id === id)!;
    check('cờ chốt NGAY vào bản ghi buổi (không đợi nhịp tự-lưu)',
      buoi().cull[paths[0]] === 'pick' && buoi().cull[paths[2]] === 'reject',
      JSON.stringify(buoi().cull));
    check('ảnh chưa xét KHÔNG nằm trong bản ghi (thiếu khoá đã là «none»)',
      buoi().cull[paths[1]] === undefined);

    // «Đóng buổi A» = xoá hết ảnh khỏi phiên. Sổ buổi phải sống sót nguyên vẹn.
    st().removeAllPhotos();
    check('xoá hết ảnh KHÔNG xoá sổ buổi', st().buois.length === 1 && st().buoiId === id);
    // …rồi mở lại đúng thư mục ấy.
    st().addPhotos(paths);
    check('P2-B ca 2 — mở lại buổi: cờ giữ/loại về đúng từng tấm',
      st().photos[paths[0]].cull === 'pick' &&
      st().photos[paths[1]].cull === 'none' &&
      st().photos[paths[2]].cull === 'reject',
      paths.map((p) => st().photos[p].cull).join(','));

    // ⌘Z một bước cull phải gỡ cờ khỏi CẢ bản ghi buổi, không chỉ khỏi màn hình.
    st().setCull([paths[1]], 'pick');
    check('cờ mới vào sổ', buoi().cull[paths[1]] === 'pick');
    st().undo();
    check('⌘Z gỡ cờ khỏi ảnh VÀ khỏi sổ buổi (không thì lần mở sau nó sống lại)',
      st().photos[paths[1]].cull === 'none' && buoi().cull[paths[1]] === undefined,
      `anh=${st().photos[paths[1]].cull} · so=${JSON.stringify(buoi().cull)}`);

    /* Ca 4 — XOÁ BUỔI CHỈ XOÁ NHÃN. Đây là lời hứa nặng nhất của cả tính năng. */
    // Gieo một ghi chú khách vào buổi ĐANG MỞ trước đã (24/08): huy hiệu ghi chú phải rụng theo
    // buổi khi buổi bị xoá — gương của chonBuoi («đóng buổi A … huy hiệu của A phải biến khỏi
    // dải phim»), không thì dải phim bày ghi chú của một buổi vừa bị xoá sổ.
    const docGallery = {
      format: 'sky-gallery', version: 1, galleryId: 'g_gate_ca4', buoiId: id,
      tenKhach: 'Kỷ yếu 12A3', ngayChup: '2026-08-24', taoLuc: 0, thuMuc: '',
      anh: [{ photoId: paths[0], stt: 1, file: '0001.jpg', w: 160, h: 107 }],
      choTaiBanNho: false, soToiDa: null, loiNhan: '',
    } as const;
    st().napLuaChonKhach(docGallery as never, {
      format: 'sky-chon', version: 1, galleryId: 'g_gate_ca4', guiLuc: '',
      chon: [1], ghiChu: { '1': 'mắt nhắm — đổi tấm khác giúp em' },
    } as never);
    check('đối chứng: ghi chú khách đang bày trên dải phim', Object.keys(st().ghiChuKhach).length === 1,
      JSON.stringify(st().ghiChuKhach));
    const truoc = st().photoIds.length;
    st().xoaBuoi(id);
    check('P2-B ca 4 — xoá buổi: KHÔNG một tấm ảnh nào rời phiên', st().photoIds.length === truoc, `${st().photoIds.length}/${truoc}`);
    check('xoá buổi: nhãn rụng khỏi mọi ảnh', paths.every((p) => st().photos[p].buoiId === undefined));
    check('xoá buổi: cờ cull trên ảnh KHÔNG bị đụng', st().photos[paths[0]].cull === 'pick');
    check('xoá buổi đang mở ⇒ về «không buổi»', st().buoiId === null && st().buois.length === 0);
    check('xoá buổi đang mở: huy hiệu ghi chú của nó rời dải phim (24/08)',
      Object.keys(st().ghiChuKhach).length === 0, JSON.stringify(st().ghiChuKhach));

    // Đối chứng chiều kia: xoá một buổi KHÔNG mở thì bản đồ ghi chú đang bày phải còn nguyên —
    // lúc ấy nó là ghi chú CỦA BUỔI ĐANG MỞ, xoá oan là mất huy hiệu đang dùng.
    st().addPhotos(['/g/khac.jpg']);
    const buoiC = st().taoBuoi({ tenKhach: 'C', anhIds: ['/g/khac.jpg'] });
    const buoiD = st().taoBuoi({ tenKhach: 'D' });
    st().napLuaChonKhach({ ...docGallery, buoiId: buoiD, anh: [{ photoId: '/g/khac.jpg', stt: 1, file: '0001.jpg', w: 160, h: 107 }] } as never, {
      format: 'sky-chon', version: 1, galleryId: 'g_gate_ca4', guiLuc: '', chon: [], ghiChu: { '1': 'giữ nguyên nếp áo' },
    } as never);
    st().xoaBuoi(buoiC);
    check('xoá buổi KHÔNG mở: ghi chú của buổi đang mở còn nguyên',
      st().buoiId === buoiD && Object.keys(st().ghiChuKhach).length === 1, JSON.stringify(st().ghiChuKhach));
    st().xoaBuoi(buoiD);
    st().removeAllPhotos();
  }

  console.log('P2-B · bất biến di trú: phiên CŨ không có buoiId vẫn mở như thường');
  {
    const S = await import('../../src/lib/sessionPersist');
    const st = () => useStore.getState();
    st().removeAllPhotos();
    useStore.setState({ buois: [], buoiId: null } as any);

    // File của bản TRƯỚC tính năng này: không khoá `buoiId` nào, version 1.
    const cu = JSON.stringify({
      format: 'retouch-session', version: 1, photoId: '/cu/1.jpg', selectedIds: [], section: 'color',
      photos: [{ path: '/cu/1.jpg', rating: 0, cull: 'pick' }, { path: '/cu/2.jpg', rating: 0, flagged: true }],
    });
    const docCu = S.parseRetouchSessionDoc(cu);
    check('phiên cũ đọc được, đủ 2 ảnh', docCu.photos.length === 2);
    check('phiên cũ: không ảnh nào mang buoiId (thiếu = «không buổi»)',
      docCu.photos.every((p: any) => p.buoiId === undefined));
    check('phiên cũ: `flagged` vẫn quy về «pick» (đường lùi UX-11 không vỡ)', docCu.photos[1].cull === 'pick');
    st().restoreSession(docCu);
    check('khôi phục phiên cũ: ảnh không nhãn, app chạy như trước',
      st().photoIds.length === 2 && st().photos['/cu/1.jpg'].buoiId === undefined);

    // Và chiều ngược lại: dựng doc từ một phiên CÓ nhãn thì nhãn phải đi vào file, version GIỮ 1.
    st().removeAllPhotos();
    st().addPhotos(['/moi/1.jpg']);
    st().taoBuoi({ tenKhach: 'Kỷ yếu 12A3', anhIds: ['/moi/1.jpg'] });
    const docMoi = S.buildRetouchSessionDoc(st());
    check('doc mới: version VẪN là 1 (nâng số là vứt việc dở của Đại ca)', docMoi.version === 1);
    check('doc mới: nhãn buổi đi vào file', typeof (docMoi.photos[0] as any).buoiId === 'string');
    const vongLai = S.parseRetouchSessionDoc(JSON.stringify(docMoi));
    check('ghi rồi đọc lại: nhãn còn nguyên',
      (vongLai.photos[0] as any).buoiId === (docMoi.photos[0] as any).buoiId);

    st().removeAllPhotos();
    useStore.setState({ buois: [], buoiId: null } as any);
  }

  /* ── V5 · ĐỒNG BỘ MÀU CẢ LÔ (25/08) ────────────────────────────────────────────────────── */
  console.log('V5 · đồng bộ cả lô — chép Y HỆT thanh trượt lên mọi ảnh ĐANG HIỆN, một bước undo');
  {
    const { visiblePhotoIds } = await import('../../src/store/useStore');
    const st = () => useStore.getState();
    st().removeAllPhotos();
    st().addPhotos(Array.from({ length: 12 }, (_, i) => `/v5/SYNC_${i}.jpg`));
    const ids = st().photoIds;

    /* Photo #11 is flagged REJECT and the filter is «unset», so it is hidden from the filmstrip. «The whole
       batch» means every photo CURRENTLY VISIBLE under the filter — not the whole library — so #11 is the
       NEGATIVE CONTROL: if it changes, «whole batch» was misread as «whole library». */
    st().toggleReject([ids[11]]);
    st().setStripFilter('unset');
    const visible = visiblePhotoIds(st());
    check('lọc «chưa xét» bày 11 ảnh (lô ≥ 10), ảnh LOẠI khuất',
      visible.length === 11 && !visible.includes(ids[11]), `n=${visible.length}`);

    // Ảnh chuẩn #0: chỉnh HAI thanh màu + MỘT thanh chân dung — nhưng chỉ CHÉP nhóm MÀU,
    // để chứng minh «chọn nhóm thanh được chép» (hộp ⌘⇧C) vẫn là người gác cửa.
    st().selectPhoto(ids[0]);
    st().setParam('color.exposure' as any, 0.55 as any, 'commit'); await Promise.resolve();
    st().setParam('color.temperature' as any, 18 as any, 'commit'); await Promise.resolve();
    st().setParam('skin.freq_sep' as any, 77 as any, 'commit'); await Promise.resolve();
    st().copyEdits(['color']);
    const clip = st().editClipboard;
    check('bảng chép chỉ mang nhóm MÀU', !!clip && clip.sections.length === 1 && clip.sections[0] === 'color');

    /* Defaults of an UNTOUCHED photo — read from a fresh photo instead of hard-coding 0: if a default changes
       one day, this check must not silently lie (§P-16 of `docs/BAY-CHUNG.md`). */
    const defExp = (st().photos[ids[1]].params as any).color.exposure as number;
    const defTemp = (st().photos[ids[1]].params as any).color.temperature as number;

    st().clearSelection(); // đồng bộ CẢ LÔ không cần chọn ảnh — khác hẳn đường «dán cho ảnh chọn»
    const before11 = st().photos[ids[11]].params;
    const histBefore = st().history.length;
    let writes = 0; const unsub = useStore.subscribe(() => { writes += 1; });
    const t0 = performance.now();
    const applied = st().pasteEdits('visible');
    const ms = performance.now() - t0;
    unsub();
    const a = st();
    const doi = visible.filter((id) => id !== ids[0]); // 10 ảnh phải đổi; nguồn vốn đã đúng
    check('đồng bộ đổi đúng 10/11 ảnh đang hiện (nguồn đã đúng nên bỏ qua)', applied === 10, `applied=${applied}`);
    check('bộ số MÀU của MỌI ảnh đang hiện = đúng ảnh chuẩn',
      visible.every((id) => (a.photos[id].params as any).color.exposure === 0.55
        && (a.photos[id].params as any).color.temperature === 18),
      `exp=${visible.map((id) => (a.photos[id].params as any).color.exposure).join(',')}`);
    check('thanh CHÂN DUNG không đi theo (đối chứng chọn nhóm)',
      doi.every((id) => (a.photos[id].params as any).skin.freq_sep !== 77));
    check('ảnh bị lọc khuất KHÔNG bị đụng (đối chứng âm «cả lô ≠ cả kho»)',
      a.photos[ids[11]].params === before11);
    check('MỘT bước undo lô, nhãn «sync edits», ≤ 4 lượt ghi store',
      a.history.length === histBefore + 1
        && a.history[a.historyIndex].label === 'sync edits'
        && a.history[a.historyIndex].batch?.length === 10
        && writes <= 4,
      `hist=${a.history.length - histBefore} label=${a.history[a.historyIndex]?.label} writes=${writes}`);
    a.undo();
    const b = st();
    check('⌘Z MỘT bước trả CẢ LÔ về nguyên trạng, ảnh chuẩn giữ chỉnh sửa',
      doi.every((id) => (b.photos[id].params as any).color.exposure === defExp
        && (b.photos[id].params as any).color.temperature === defTemp)
        && (b.photos[ids[0]].params as any).color.exposure === 0.55,
      `exp=${doi.map((id) => (b.photos[id].params as any).color.exposure).join(',')}`);
    check('ảnh khuất vẫn nguyên sau undo', b.photos[ids[11]].params === before11);
    console.log(`  · đo: ${applied} ảnh đồng bộ trong ${ms.toFixed(1)} ms · ${writes} lượt ghi store`);

    /* «Tính năng có trong mã» ≠ «người dùng tới được nó» (bài OverlayInspector 06/09) —
       mount Filmstrip THẬT, tìm nút «Đồng bộ cả n» bằng chữ trên nút, bấm bằng click thật, đo
       lại params. Bảng chép vẫn còn trong store (chỉ nhóm MÀU) và lô vừa được undo về mặc định. */
    {
      const { Filmstrip } = await import('../../src/components/Filmstrip');
      const host = win.document.createElement('div');
      win.document.body.appendChild(host);
      const root = createRoot(host);
      const visNow = visiblePhotoIds(st());
      await act(async () => {
        root.render(React.createElement(Filmstrip, {
          photos: visNow.map((id) => st().photos[id]).filter(Boolean) as any,
          photoId: st().photoId,
          selectedIds: [],
          onSelect: () => {},
          onCopyEdits: () => {},
        }));
      });
      const chip = (Array.from(host.querySelectorAll('button')) as HTMLButtonElement[]).find((el) =>
        (el.textContent ?? '').includes('Đồng bộ cả'));
      check('nút «Đồng bộ cả n» hiện trên dải phim, số n = số ảnh đang hiện',
        !!chip && (chip.textContent ?? '').includes(String(visNow.length)), chip?.textContent ?? 'KHÔNG THẤY NÚT');
      /* Đo bằng historyINDEX chứ không phải history.LENGTH: ta vừa `undo()` nên con trỏ đứng
         trước một nhánh redo — bước mới sẽ CẮT nhánh đó rồi thế chỗ (luật `pushBatchHistory`),
         độ dài có thể không đổi dù bước mới đã vào. Đo length ở đây từng đỏ oan chính vì thế. */
      const idxTruoc = st().historyIndex;
      if (chip) await act(async () => { chip.click(); });
      const c = st();
      check('bấm nút thật → cả lô nhận đúng bộ số màu, một bước «sync edits»',
        visNow.every((id) => (c.photos[id].params as any).color.exposure === 0.55)
          && c.historyIndex === idxTruoc + 1
          && c.history[c.historyIndex].label === 'sync edits'
          && c.history[c.historyIndex].batch?.length === 10,
        `Δidx=${c.historyIndex - idxTruoc} label=${c.history[c.historyIndex]?.label}`);
      check('ảnh bị lọc khuất vẫn không bị đụng sau cú bấm thật', c.photos[ids[11]].params === before11);
      await act(async () => { root.unmount(); }); host.remove();
    }
    st().setStripFilter('all');
    st().removeAllPhotos();
  }

  /* ── V4 · XOÁ VẬT THỂ NỀN (đợt 6, 26/08 — mode `nen`) ────────────────────────────────────
   * Nút thứ năm của bộ heal đi ĐÚNG đường cũ (heal.strokes → replay lúc xuất qua toPlainParams)
   * nên phép thử ghim những chỗ MỚI: cờ gate `/health.features` — engine CŨ gặp `mode` lạ là âm
   * thầm rơi về Telea, cấm để nút sống khi thiếu cờ; thao tác KHOANH chốt nét ngay khi nhả
   * chuột (không có pha kéo — khác Patch); khoá chéo Liquify phủ cả chế độ mới; và «người dùng
   * tới được nó» — nút thật trên panel thật, bấm bằng click thật (bài OverlayInspector 06/09). */
  console.log('V4 · xoá vật thể nền (nen) — cờ engine, lasso chốt nét, nút thật trên panel');
  {
    const { useHealStore } = await import('../../src/store/useHealStore');
    const { useToolStore } = await import('../../src/store/useToolStore');
    const { HEAL_OBJECT_FEATURE } = await import('../../src/lib/healTools');
    const { HealOverlay } = await import('../../src/components/HealOverlay');
    const { PortraitPanel } = await import('../../src/components/panels/PortraitPanel');

    const hs = () => useHealStore.getState();

    /* a. store: cầm được, và khoá chéo cũ phủ chế độ mới. */
    hs().setTool('nen');
    check('cầm được công cụ nen', hs().tool === 'nen');
    useToolStore.getState().setLiquifyOn(true);
    check('cầm Liquify → công cụ nen buông (khoá chéo cũ phủ chế độ mới)', hs().tool === 'off', `tool=${hs().tool}`);
    useToolStore.getState().setLiquifyOn(false);

    /* b. LỚP VẼ: khoanh một vòng bằng sự kiện chuột thật → nhả là chốt MỘT nét `mode:'nen'`
       (không có pha kéo). jsdom không có PointerEvent — MouseEvent mang đúng tên sự kiện là đủ
       cho cả React lẫn listener mức window của lasso. */
    {
      /* `any` chứ không `any[] | null`: TS không thấy callback của React gán vào giữa hai lần
         đọc, sẽ thu hẹp về `never` ngay sau `ghi = null`. */
      let ghi: any = null;
      const hostOv = win.document.createElement('div');
      win.document.body.appendChild(hostOv);
      const rootOv = createRoot(hostOv);
      await act(async () => {
        rootOv.render(React.createElement(HealOverlay, {
          left: 0, top: 0, drawW: 200, drawH: 200,
          tool: 'nen', radius: 0.02, source: null,
          onSourceChange: () => {},
          strokes: [], onChange: (next: any[]) => { ghi = next; },
        } as any));
      });
      const svg = hostOv.querySelector('svg')!;
      const ev = (type: string, x: number, y: number) =>
        new win.MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0 });
      await act(async () => { svg.dispatchEvent(ev('pointerdown', 20, 20)); });
      await act(async () => {
        svg.dispatchEvent(ev('pointermove', 80, 20));
        svg.dispatchEvent(ev('pointermove', 80, 70));
        svg.dispatchEvent(ev('pointermove', 20, 70));
      });
      await act(async () => { svg.dispatchEvent(ev('pointerup', 20, 70)); });
      check('nhả chuột → chốt đúng MỘT nét mode `nen` (không cần pha kéo)',
        !!ghi && ghi.length === 1 && ghi[0].mode === 'nen' && ghi[0].enabled === true,
        ghi ? `mode=${ghi[0]?.mode} n=${ghi.length}` : 'KHÔNG có nét nào');
      check('nét mang ĐA GIÁC ≥ 3 đỉnh + bề rộng hoà biên đã chọn',
        !!ghi && ghi[0].points.length >= 6 && ghi[0].radius === 0.02
          && ghi[0].offset === undefined && ghi[0].source === undefined,
        ghi ? `dinh=${Math.floor(ghi[0].points.length / 2)} r=${ghi[0].radius}` : '');
      /* Đối chứng âm: bấm-nhả tại chỗ (chưa thành đa giác) thì KHÔNG chốt nét nào. */
      ghi = null;
      await act(async () => { svg.dispatchEvent(ev('pointerdown', 50, 50)); });
      await act(async () => { svg.dispatchEvent(ev('pointerup', 50, 50)); });
      check('bấm-nhả tại chỗ → không sinh nét (đối chứng âm lasso)', ghi === null);
      await act(async () => { rootOv.unmount(); });
      hostOv.remove();
    }

    /* c. panel thật + cờ engine. fetch giả trả `/health` theo kịch bản `features`; các đường
       khác ném như môi trường gốc. Trả lại fetch nguyên trạng ở cuối khối. */
    const realFetch = g.fetch;
    let features: string[] = [];
    g.fetch = async (url: unknown) => {
      if (String(url).includes('/health')) {
        return { ok: true, json: async () => ({ ok: true, features }) };
      }
      throw new Error('no network');
    };
    g.window.fetch = g.fetch;

    const params: Record<string, unknown> = {};
    const ctx = {
      get: (path: string) => params[path],
      set: (path: string, value: unknown) => { params[path] = value; },
    };
    const host = win.document.createElement('div');
    win.document.body.appendChild(host);
    const root = createRoot(host);
    const render = () => act(async () => { root.render(React.createElement(PortraitPanel, ctx as any)); });
    const nut = () =>
      host.querySelector('button[aria-label="Xoá vật thể nền"]') as HTMLButtonElement | null;

    useStore.getState()._setPreviewState({ phase: 'idle' });
    await render();
    check('nút «Xoá vật thể nền» có trên panel', !!nut());
    /* Effect đã hỏi /health (features rỗng) → nút phải MỜ. Đây là đối chứng âm của cả cái gate:
       nếu ai gỡ gate, phép này đỏ trước khi người dùng kịp nhận một vệt Telea đội lốt AI. */
    await act(async () => { await Promise.resolve(); });
    check('engine KHÔNG công bố cờ → nút mờ (đối chứng âm của gate)', !!nut() && nut()!.disabled);
    if (nut()) await act(async () => { nut()!.click(); });
    check('bấm nút mờ → không cầm được cọ', hs().tool === 'off', `tool=${hs().tool}`);

    /* Engine CÓ cờ → nút sống. Ép effect [phase] chạy lại bằng một nhịp rendering→idle. */
    features = [HEAL_OBJECT_FEATURE];
    await act(async () => { useStore.getState()._setPreviewState({ phase: 'rendering', since: performance.now() }); });
    await act(async () => { useStore.getState()._setPreviewState({ phase: 'idle' }); });
    await act(async () => { await Promise.resolve(); });
    await render();
    check('engine công bố cờ → nút sống', !!nut() && !nut()!.disabled);
    if (nut()) await act(async () => { nut()!.click(); });
    check('bấm nút thật → cầm công cụ nen', hs().tool === 'nen', `tool=${hs().tool}`);
    check('nút sáng (aria-pressed)', nut()?.getAttribute('aria-pressed') === 'true');

    /* d. đang cầm nen thì con số đổi TÊN thành «Độ loe mép» (hoà biên — nen không có cọ),
       và thang giữ nguyên 0.06 — không có thang riêng nào để mà lệch. */
    await render();
    const truot = host.querySelector('input[aria-label="Độ loe mép"]') as HTMLInputElement | null;
    check('thanh chỉnh mang tên «Độ loe mép» khi cầm nen', !!truot);
    check('… và giữ nguyên thang hoà biên 0.06', truot?.max === '0.06', `max=${truot?.max}`);

    /* d2. câu NÓI THẲNG preview↔xuất phải đứng cạnh cọ khi cầm nen — mũi soát 26/08 đo trên
       ảnh thật 45 MP: vùng vá khổ xuất lệch tông ~25/255 với vành trong khi khổ preview chỉ
       ~5/255. Bất biến A2 cho phép nói ra thay vì hứa suông — gỡ câu này là mở lại lời hứa
       suông, phép thử phải đỏ. Đối chứng âm ở cuối khối: buông cọ thì câu biến mất. */
    check('câu «ảnh xuất có thể khác … so với xem trước» hiện khi cầm nen',
      (host.textContent ?? '').includes('ảnh xuất có thể khác đôi chút về chi tiết và tông'));

    /* e. dòng nét mang đúng nhãn, và đồng hồ đếm khi nét nen đang render. */
    params['heal.strokes'] = [{ mode: 'nen', radius: 0.02, points: [0.1, 0.1, 0.4, 0.1, 0.4, 0.3], enabled: true }];
    await render();
    const dong = host.querySelector('[data-heal-stroke-list]')?.textContent ?? '';
    check('dòng nét hiện nhãn «Vật thể» (mode nen giữ đúng loại)', dong.includes('Vật thể'), dong.slice(0, 60));
    await act(async () => { useStore.getState()._setPreviewState({ phase: 'rendering', since: performance.now() }); });
    await render();
    check('nét nen đang render → đồng hồ «Đang chạy…» bật (tiến độ thật, không dự báo đứng yên)',
      (host.textContent ?? '').includes('Đang chạy…'));
    await act(async () => { useStore.getState()._setPreviewState({ phase: 'idle' }); });

    /* Đối chứng âm của d2: buông cọ nen thì câu preview↔xuất rút đi — câu này gắn với lúc
       CẦM công cụ, không phải một banner thường trực làm người dùng nhờn cảnh báo. */
    hs().setTool('off');
    await render();
    check('buông nen → câu preview↔xuất biến mất (đối chứng âm)',
      !(host.textContent ?? '').includes('ảnh xuất có thể khác đôi chút về chi tiết và tông'));
    await act(async () => { root.unmount(); });
    host.remove();
    g.fetch = realFetch;
    g.window.fetch = realFetch;
  }

  /* ── V5 · DỜI VẬT THỂ (RT-03, 18/09 — mode `move`) ───────────────────────────────────────
   * Nút thứ SÁU đi đúng đường cũ (heal.strokes → replay lúc xuất qua toPlainParams) nên phép thử
   * ghim ba chỗ MỚI, và chỗ nào cũng có một cách hỏng im lặng đứng sau:
   *   · CỜ RIÊNG `healMove`: engine có `healNen` mà chưa có `healMove` là chuyện bình thường (hai
   *     đường vào, hai bản). Gate chung một cờ ⇒ nút sống trên engine cũ ⇒ `mode` lạ rơi về
   *     `quick` và người dùng nhận một vệt Telea với vật vẫn nằm nguyên chỗ — nên có ĐỐI CHỨNG
   *     CHÉO: chỉ `healNen` thì nút Dời phải MỜ, chỉ `healMove` thì nút Xoá-nền phải MỜ.
   *   · CẢ HAI PHA (khoanh rồi kéo) chốt ĐÚNG MỘT nét `move` mang `offset` — khác `nen` chốt
   *     ngay lúc nhả, khác `patch` ở chính chữ `mode` (cùng dữ liệu, ngược chiều nghĩa).
   *   · Esc giữa chừng KHÔNG được đụng `heal.strokes`: huỷ một vòng khoanh là huỷ, không phải
   *     ghi một nét rỗng rồi bắt người dùng đi xoá. */
  console.log('V5 · dời vật thể (move) — cờ riêng, hai pha chốt một nét, Esc không ghi gì');
  {
    const { useHealStore } = await import('../../src/store/useHealStore');
    const { useToolStore } = await import('../../src/store/useToolStore');
    const { HEAL_MOVE_FEATURE, HEAL_OBJECT_FEATURE } = await import('../../src/lib/healTools');
    const { HealOverlay } = await import('../../src/components/HealOverlay');
    const { PortraitPanel } = await import('../../src/components/panels/PortraitPanel');

    const hs = () => useHealStore.getState();

    check('hai cờ heal là HAI chuỗi khác nhau', String(HEAL_MOVE_FEATURE) !== String(HEAL_OBJECT_FEATURE),
      `${HEAL_MOVE_FEATURE} vs ${HEAL_OBJECT_FEATURE}`);

    /* a. store + khoá chéo Liquify (cùng cửa với `nen`). */
    hs().setTool('move');
    check('cầm được công cụ move', hs().tool === 'move');
    useToolStore.getState().setLiquifyOn(true);
    check('cầm Liquify → công cụ move buông (khoá chéo cũ phủ chế độ mới)', hs().tool === 'off', `tool=${hs().tool}`);
    useToolStore.getState().setLiquifyOn(false);

    /* b. LỚP VẼ: khoanh → nhả (CHƯA có nét nào) → bấm TRONG vùng, kéo, nhả → đúng một nét `move`. */
    {
      let ghi: any = null;
      const hostOv = win.document.createElement('div');
      win.document.body.appendChild(hostOv);
      const rootOv = createRoot(hostOv);
      await act(async () => {
        rootOv.render(React.createElement(HealOverlay, {
          left: 0, top: 0, drawW: 200, drawH: 200,
          tool: 'move', radius: 0.02, source: null,
          onSourceChange: () => {},
          strokes: [], onChange: (next: any[]) => { ghi = next; },
        } as any));
      });
      const svg = hostOv.querySelector('svg')!;
      const ev = (type: string, x: number, y: number) =>
        new win.MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0 });
      /* Mỗi vòng khoanh của phép thử này phải BẮT ĐẦU NGOÀI vùng khoanh còn sót lại của ca
         trước: bấm vào TRONG vùng cũ là mở pha KÉO chứ không phải một vòng mới (đúng hành vi
         người dùng thấy), và ca sau sẽ đo nhầm nét của ca trước. */
      const khoanh = async (x0: number, y0: number) => {
        await act(async () => { svg.dispatchEvent(ev('pointerdown', x0, y0)); });
        await act(async () => {
          svg.dispatchEvent(ev('pointermove', x0 + 60, y0));
          svg.dispatchEvent(ev('pointermove', x0 + 60, y0 + 50));
          svg.dispatchEvent(ev('pointermove', x0, y0 + 50));
        });
        await act(async () => { svg.dispatchEvent(ev('pointerup', x0, y0 + 50)); });
      };
      await khoanh(20, 20);
      check('khoanh xong CHƯA chốt nét nào (move còn pha kéo — khác nen)', ghi === null);

      await act(async () => { svg.dispatchEvent(ev('pointerdown', 50, 45)); });
      await act(async () => { svg.dispatchEvent(ev('pointermove', 120, 95)); });
      await act(async () => { svg.dispatchEvent(ev('pointerup', 120, 95)); });
      check('kéo rồi nhả → chốt đúng MỘT nét mode `move`',
        !!ghi && ghi.length === 1 && ghi[0].mode === 'move' && ghi[0].enabled === true,
        ghi ? `mode=${ghi[0]?.mode} n=${ghi.length}` : 'KHÔNG có nét nào');
      check('nét mang ĐA GIÁC ≥ 3 đỉnh + vector kéo KHÁC 0 + bề rộng hoà biên đã chọn',
        !!ghi && ghi[0].points.length >= 6 && ghi[0].radius === 0.02
          && Array.isArray(ghi[0].offset) && ghi[0].offset.length === 2
          && (Math.abs(ghi[0].offset[0]) > 1e-4 || Math.abs(ghi[0].offset[1]) > 1e-4)
          && ghi[0].source === undefined,
        ghi ? `dinh=${Math.floor(ghi[0].points.length / 2)} offset=${JSON.stringify(ghi[0].offset)}` : '');

      /* Đối chứng âm 1: kéo gần như đứng yên = dời vật về chính chỗ nó = không nét nào. */
      ghi = null;
      await khoanh(20, 120);
      await act(async () => { svg.dispatchEvent(ev('pointerdown', 50, 145)); });
      await act(async () => { svg.dispatchEvent(ev('pointermove', 50, 145)); });
      await act(async () => { svg.dispatchEvent(ev('pointerup', 50, 145)); });
      check('kéo ~0 → không sinh nét (dời về chính chỗ nó là phép đồng nhất)', ghi === null);

      /* Đối chứng âm 2: Esc giữa chừng KHÔNG ghi gì — `onChange` không được gọi một lần nào. */
      ghi = null;
      await khoanh(120, 20);
      await act(async () => {
        win.document.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        win.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      });
      check('Esc sau khi khoanh → KHÔNG đụng heal.strokes (onChange im lặng)', ghi === null);
      await act(async () => { rootOv.unmount(); });
      hostOv.remove();
    }

    /* c. panel thật + hai cờ độc lập. */
    const realFetch = g.fetch;
    let features: string[] = [];
    g.fetch = async (url: unknown) => {
      if (String(url).includes('/health')) {
        return { ok: true, json: async () => ({ ok: true, features }) };
      }
      throw new Error('no network');
    };
    g.window.fetch = g.fetch;

    const params: Record<string, unknown> = {};
    const ctx = {
      get: (path: string) => params[path],
      set: (path: string, value: unknown) => { params[path] = value; },
    };
    const host = win.document.createElement('div');
    win.document.body.appendChild(host);
    const root = createRoot(host);
    const render = () => act(async () => { root.render(React.createElement(PortraitPanel, ctx as any)); });
    const nut = () => host.querySelector('button[aria-label="Dời vật thể"]') as HTMLButtonElement | null;
    const nutNen = () => host.querySelector('button[aria-label="Xoá vật thể nền"]') as HTMLButtonElement | null;
    /* Ép effect `[phase]` chạy lại: engine có thể dậy muộn hơn app, nên panel hỏi lại mỗi lượt rảnh. */
    const hoiLai = async () => {
      await act(async () => { useStore.getState()._setPreviewState({ phase: 'rendering', since: performance.now() }); });
      await act(async () => { useStore.getState()._setPreviewState({ phase: 'idle' }); });
      await act(async () => { await Promise.resolve(); });
      await render();
    };

    await act(async () => { hs().setTool('off'); });
    useStore.getState()._setPreviewState({ phase: 'idle' });
    await render();
    check('nút «Dời vật thể» có trên panel', !!nut());
    await act(async () => { await Promise.resolve(); });
    check('engine KHÔNG công bố cờ → nút Dời mờ (đối chứng âm của gate)', !!nut() && nut()!.disabled);
    if (nut()) await act(async () => { nut()!.click(); });
    check('bấm nút mờ → không cầm được công cụ move', hs().tool === 'off', `tool=${hs().tool}`);

    /* ĐỐI CHỨNG CHÉO — đây là chỗ một cái gate dùng chung cờ sẽ đỏ. */
    features = [HEAL_OBJECT_FEATURE];
    await hoiLai();
    check('chỉ có cờ healNen → nút Dời VẪN mờ (hai cờ độc lập)', !!nut() && nut()!.disabled);
    check('… mà nút Xoá-nền thì sống (đối chứng dương của cùng lượt hỏi)', !!nutNen() && !nutNen()!.disabled);
    features = [HEAL_MOVE_FEATURE];
    await hoiLai();
    check('chỉ có cờ healMove → nút Xoá-nền mờ', !!nutNen() && nutNen()!.disabled);
    check('… mà nút Dời sống', !!nut() && !nut()!.disabled);
    if (nut()) await act(async () => { nut()!.click(); });
    check('bấm nút thật → cầm công cụ move', hs().tool === 'move', `tool=${hs().tool}`);
    check('nút sáng (aria-pressed)', nut()?.getAttribute('aria-pressed') === 'true');

    /* Engine tụt cờ giữa chừng (đổi bản cài / engine dậy lại) → buông công cụ ngay. */
    features = [];
    await hoiLai();
    check('engine rút cờ healMove → buông công cụ move ngay', hs().tool === 'off', `tool=${hs().tool}`);

    /* d. con số là bề rộng HOÀ BIÊN khi cầm move (không có cọ nào), thang giữ nguyên. */
    features = [HEAL_MOVE_FEATURE];
    await hoiLai();
    await act(async () => { hs().setTool('move'); });
    await render();
    const truot = host.querySelector('input[aria-label="Độ loe mép"]') as HTMLInputElement | null;
    check('thanh chỉnh mang tên «Độ loe mép» khi cầm move', !!truot);
    check('… và giữ nguyên thang hoà biên 0.06', truot?.max === '0.06', `max=${truot?.max}`);
    check('câu «ảnh xuất có thể khác … so với xem trước» hiện khi cầm move (cũng đường LaMa)',
      (host.textContent ?? '').includes('ảnh xuất có thể khác đôi chút về chi tiết và tông'));
    check('câu nói thẳng GIỚI HẠN «cùng cỡ, cùng góc, cùng ánh sáng» đứng cạnh cọ',
      (host.textContent ?? '').includes('cùng cỡ, cùng góc, cùng ánh sáng'));

    /* e. dòng nét mang đúng nhãn, và đồng hồ đếm khi nét move đang render (nó chạy LaMa). */
    params['heal.strokes'] = [{
      mode: 'move', radius: 0.02, points: [0.1, 0.1, 0.4, 0.1, 0.4, 0.3], offset: [0.2, 0.05], enabled: true,
    }];
    await render();
    const dong = host.querySelector('[data-heal-stroke-list]')?.textContent ?? '';
    check('dòng nét hiện nhãn «Dời» (mode move giữ đúng loại)', dong.includes('Dời'), dong.slice(0, 60));
    await act(async () => { useStore.getState()._setPreviewState({ phase: 'rendering', since: performance.now() }); });
    await render();
    check('nét move đang render → đồng hồ «Đang chạy…» bật (LaMa lấp lỗ nguồn, phải chờ thật)',
      (host.textContent ?? '').includes('Đang chạy…'));
    await act(async () => { useStore.getState()._setPreviewState({ phase: 'idle' }); });

    await act(async () => { hs().setTool('off'); });
    await act(async () => { root.unmount(); });
    host.remove();
    g.fetch = realFetch;
    g.window.fetch = realFetch;
  }

  console.log(`\n${passed} ✓ · ${failed} ✗`);
  if (failed > 0) throw new Error(`check:retouch ĐỎ — ${failed} ca hỏng`);
}
