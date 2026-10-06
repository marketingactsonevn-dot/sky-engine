/**
 * GATE CỘT CREATE CỦA MINIMAX — `npm run check:minimax:create`
 *
 *   node scripts/retouch/run-vite.mjs scripts/minimax/verify-create-column.ts
 *
 * Canh BỐN điểm Đại ca cho sửa ngày 28/08 mà chưa gate nào đứng canh trên DOM THẬT. Bốn điểm
 * kia (1 · 4 · 6 · 8 · 9 · 10) đã có nhà: `verify-ui-shell` (Control Center theo workspace +
 * header/Export) và `verify-layout` (tỉ lệ khung · cột phải · dải đáy). Gate này KHÔNG lấn sang
 * chúng — mỗi hành vi đúng một chỗ canh, hai chỗ canh một hành vi là hai chỗ để lệch nhau.
 *
 *   2 · XEM TRƯỚC THẬT — chọn ảnh xong thì THẤY tấm ảnh (`<img>`), không phải đọc tên file; và ô
 *       xem trước CÓ MẶT ngay từ lúc chưa chọn (khung không nhảy khi chọn xong).
 *   3 · MỘT TAB F2V — «Start Frame» + «Start + End» đã gộp; khung cuối là CÔNG TẮC bên trong,
 *       bật/tắt thêm/bớt đúng một ô và tắt thì XOÁ đường dẫn (không có khung cuối vô hình).
 *   5 · TAB UPSCALE CÓ MẶT VÀ NÓI THẬT — panel nhập sống thật, nút Generate MỜ KÈM LÝ DO, và
 *       KHÔNG một tham số sinh-video nào (tỉ lệ/chất lượng/seed) bị bày ra để hứa suông.
 *   7 · Ô NHẬP ĐỘ DÀI TUỲ Ý — bấm «Custom» mọc một ô gõ THẬT; gõ số hợp lệ thì store đổi theo;
 *       gõ bậy thì ô tự khai `aria-invalid` và nút Generate TỐI ĐI (không chạy con số cũ).
 *
 * VÌ SAO MOUNT THẲNG `MiniMaxWorkspace` (chép `verify-layout`): gate này đo RUỘT MỘT CỘT. Header
 * chung, Control Center và ba workspace kia không góp gì vào phép đo nhưng góp đủ đường vỡ.
 *
 * XEM TRƯỚC ĐO ĐƯỢC DƯỚI JSDOM VÌ ĐÂU: ngoài vỏ Tauri, `previewService` đi đường `api.thumb`
 * (POST /thumb → Blob → objectURL) — CHÍNH đường ô ảnh của filmstrip Retouch. Ở đây engine giả
 * trả một Blob ảnh, nên `<img>` phải mọc thật. Không stub `MediaThumb`: stub cái đang cần đo là
 * đo chính cái stub.
 *
 * MỖI MÁY QUÉT CÓ ĐỐI CHỨNG ÂM (luật lưới kiểm của kho): máy quét câm nguy hơn gate đỏ.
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

/* objectURL giả nhưng ĐẾM ĐƯỢC: điểm 2 hứa cả «hiện ảnh» lẫn «thu hồi URL khi đổi/gỡ», nên gate
   giữ sổ hai chiều thay vì tin lời chú thích của component. */
let soTao = 0;
let soThuHoi = 0;
g.URL.createObjectURL = () => { soTao += 1; return `blob:minimax-create-${soTao}`; };
g.URL.revokeObjectURL = () => { soThuHoi += 1; };

/* Engine giả — trả đúng một Blob ảnh cho `/thumb`, không đi mạng thật một byte nào. */
g.fetch = async () => ({
  ok: true, status: 200, statusText: 'OK', headers: { get: () => null },
  blob: async () => ({ size: 12, type: 'image/jpeg' }),
  json: async () => ({}), text: async () => '', arrayBuffer: async () => new ArrayBuffer(0),
  body: null, url: '',
});
g.window.fetch = g.fetch;

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail = '') => {
  if (ok) { passed += 1; console.log(`  ✓ ${name}${detail ? ' — ' + detail : ''}`); }
  else { failed += 1; console.log(`  ✗ ${name}${detail ? ' — ' + detail : ''}`); }
};

export async function main() {
  const React = await import('react');
  const { act } = React as any;
  const { createRoot } = await import('react-dom/client');
  const { MiniMaxWorkspace } = await import('../../src/minimax/MiniMaxWorkspace');
  const { useStore: useMiniMax } = await import('../../src/minimax/store/useStore');
  const { DURATION_PRESETS_S, frameCountForSeconds } = await import('../../src/minimax/core/timing');
  const { translate, getLang } = await import('../../src/lib/i18n');
  const t = (s: string) => translate(getLang(), s);

  const host: HTMLElement = win.document.createElement('div');
  win.document.body.appendChild(host);
  const root = createRoot(host);
  await act(async () => {
    root.render(React.createElement(MiniMaxWorkspace, { header: null }));
  });
  const mm = () => useMiniMax.getState();
  /** Cột Create — mọi phép của gate này soi TRONG nó, không soi cả workspace. */
  const cot = () => host.querySelector<HTMLElement>('[data-minimax-create-column]');
  const chuCot = () => cot()?.textContent ?? '';
  const nutTheoChu = (chu: string) =>
    [...(cot()?.querySelectorAll<HTMLButtonElement>('button') ?? [])]
      .filter((b) => (b.textContent ?? '').trim() === chu);
  /** Nút Generate — tra bằng `aria-label` vì chữ trên mặt nó đổi theo trạng thái chạy. */
  const nutGenerate = () =>
    cot()?.querySelector<HTMLButtonElement>(`button[aria-label="${t('Generate the video')}"]`) ?? null;
  /** Nút của tab Phóng to — nút RIÊNG, aria-label riêng (mũi UPSCALE 28/08). */
  const nutPhongTo = () =>
    cot()?.querySelector<HTMLButtonElement>(`button[aria-label="${t('Enlarge the video')}"]`) ?? null;
  /** Đợi effect bất đồng bộ của `MediaThumb` (promise `/thumb`) lắng xuống. */
  const nghiMotNhip = async () => {
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
  };

  /* ── 3 · MỘT TAB F2V, KHUNG CUỐI LÀ CÔNG TẮC ───────────────────────────────────────────── */
  console.log('3 · bốn tab · F2V gộp hai ca cũ · công tắc khung cuối');
  {
    const thanhTab = cot()?.querySelector(`[aria-label="${t('Generation mode')}"]`) ?? null;
    const nhan = thanhTab
      ? [...thanhTab.querySelectorAll('button')].map((b) => (b.textContent ?? '').trim())
      : [];
    check('đúng BỐN tab, đúng thứ tự T2V · F2V · Reference · Upscale',
      nhan.join(' | ') === [t('T2V'), t('F2V'), t('Reference'), t('Upscale')].join(' | '),
      nhan.join(' | '));
    check('KHÔNG còn tab «Start + End» — hai tab cũ đã gộp làm một (điểm 3)',
      !nhan.includes('Start + End') && !nhan.includes(t('Start + End')));

    await act(async () => { mm().setModeTab('f2v'); });
    check('tab F2V ứng đúng mode engine i2v (UI đổi tên, serde không đổi)', mm().mode === 'i2v');
    check('F2V bày ô FRAME ĐẦU', chuCot().includes(t('Start frame')));
    check('… và CHƯA bày ô FRAME CUỐI khi công tắc còn tắt', !chuCot().includes(t('End frame')));

    const congTac = () => cot()?.querySelector<HTMLButtonElement>('button[role="switch"]') ?? null;
    check('công tắc «thêm khung cuối» đứng ngay trong cột, khai role=switch',
      !!congTac() && congTac()?.getAttribute('aria-checked') === 'false');
    await act(async () => { congTac()?.click(); });
    check('bật công tắc: mọc ĐÚNG ô FRAME CUỐI, không nhảy tab',
      chuCot().includes(t('End frame')) && mm().modeTab === 'f2v');

    await act(async () => { mm().setLastFrame('/cuoi.png'); });
    await nghiMotNhip();
    await act(async () => { congTac()?.click(); });
    check('tắt công tắc: ô biến mất VÀ đường dẫn bị xoá (không có khung cuối vô hình)',
      !chuCot().includes(t('End frame')) && mm().lastFramePath === null);

    /* Đối chứng âm: máy dò phải phân biệt được «không có ô» với «có ô». */
    await act(async () => { congTac()?.click(); });
    check('đối chứng âm: bật lại thì máy dò thấy ô ngay', chuCot().includes(t('End frame')));
    await act(async () => { congTac()?.click(); });
  }

  /* ── 2 · XEM TRƯỚC THẬT ────────────────────────────────────────────────────────────────── */
  console.log('2 · thumbnail thật cho khung neo và khay tham chiếu');
  {
    await act(async () => { mm().setModeTab('f2v'); mm().setFirstFrame(null); });
    await nghiMotNhip();
    const oXem = () => cot()?.querySelectorAll('img') ?? ([] as unknown as NodeListOf<HTMLImageElement>);
    check('chưa chọn ảnh: CHƯA có <img> nào (nhưng ô rỗng vẫn giữ chỗ — xem phép kế)',
      oXem().length === 0);
    check('… ô xem trước rỗng vẫn có mặt, kèm câu «chưa chọn» (khung không nhảy khi chọn xong)',
      chuCot().includes(t('No image chosen')));

    const taoTruoc = soTao;
    await act(async () => { mm().setFirstFrame('/anh/dau.png'); });
    await nghiMotNhip();
    const anh = cot()?.querySelector('img') ?? null;
    check('chọn ảnh xong: MỘT <img> thật mọc trong ô khung đầu (điểm 2)', !!anh);
    check('… src là URL webview hiện được (blob của /thumb), không phải đường dẫn đĩa trần',
      (anh?.getAttribute('src') ?? '').startsWith('blob:'), anh?.getAttribute('src') ?? '(không có)');
    check('… alt/title mang TÊN FILE để máy đọc màn hình nói được cái gì đang hiện',
      (anh?.getAttribute('alt') ?? '').includes('dau.png'), anh?.getAttribute('alt') ?? '');
    check('… và tên file vẫn hiện bằng chữ cạnh ô (ảnh KHÔNG thay chữ, nó thêm vào)',
      chuCot().includes('dau.png'));
    check('có đúng một lượt sinh objectURL cho một tấm ảnh', soTao === taoTruoc + 1,
      `${taoTruoc} → ${soTao}`);

    /* Đổi ảnh: URL cũ PHẢI được thu hồi — nửa còn lại của lời hứa vòng đời ở MediaThumb. */
    const thuHoiTruoc = soThuHoi;
    await act(async () => { mm().setFirstFrame('/anh/khac.png'); });
    await nghiMotNhip();
    check('đổi ảnh: objectURL của tấm cũ được THU HỒI (không rò blob)',
      soThuHoi > thuHoiTruoc, `${thuHoiTruoc} → ${soThuHoi}`);
    check('… và ô hiện tên tấm MỚI', chuCot().includes('khac.png'));

    /* Khay tham chiếu dùng CHUNG `MediaThumb` — điểm 2 hứa cho cả ba chỗ chọn file. */
    await act(async () => { mm().setModeTab('reference'); });
    await nghiMotNhip();
    check('sang Reference: khay rỗng, chưa có <img> nào',
      (cot()?.querySelectorAll('img').length ?? -1) === 0);
    await act(async () => { mm().addReference('image', 'ref-a.png', '/anh/ref-a.png'); });
    await nghiMotNhip();
    check('thẻ tham chiếu ảnh cũng có <img> thật, không chỉ tên file',
      (cot()?.querySelector('img')?.getAttribute('src') ?? '').startsWith('blob:'));
    check('… thẻ vẫn mang token thứ tự «Picture 1» (ảnh không nuốt mất thứ tự)',
      chuCot().includes(t('Picture {n}').replace('{n}', '1')));

    /* Đối chứng âm: gỡ thẻ đi thì <img> phải biến mất — máy dò không được đếm rác DOM cũ. */
    await act(async () => {
      for (const r of mm().references) mm().removeReference(r.id);
    });
    await nghiMotNhip();
    check('đối chứng âm: gỡ tham chiếu thì <img> biến khỏi cột',
      (cot()?.querySelectorAll('img').length ?? -1) === 0);
  }

  /* ── 2b · NHÁP THEO TAB TRÊN CỘT THẬT (26/09) — đi-về giữa tab thì ô ảnh còn nguyên; file mất
        thì cột NÓI tên nó (không để ô trống lặng lẽ) ─────────────────────────────────────────── */
  console.log('2b · đổi tab giữ khung đã chọn; file mất được nói ra');
  {
    await act(async () => { mm().setModeTab('f2v'); mm().setFirstFrame('/anh/giu.png'); });
    await act(async () => { mm().setModeTab('reference'); });
    await act(async () => { mm().setModeTab('f2v'); });
    await nghiMotNhip();
    check('F2V → Reference → F2V: ô khung đầu vẫn hiện tấm đã chọn', chuCot().includes('giu.png'));
    const bao = () => cot()?.querySelector('[data-minimax-dau-vao-mat]') ?? null;
    check('đối chứng: chưa có file mất thì KHÔNG có câu báo', bao() === null);
    await act(async () => { mm().boDauVaoMat(['/anh/giu.png']); });
    await nghiMotNhip();
    check('file trong nháp đã mất ⇒ ô về «chưa chọn» VÀ câu dưới nút Tạo nói TÊN file',
      chuCot().includes(t('No image chosen')) && (bao()?.textContent ?? '').includes('giu.png'),
      bao()?.textContent ?? '(không có câu báo)');
    check('… nút Tạo mờ (không còn khung đầu)', nutGenerate()?.disabled === true);
    await act(async () => { mm().setFirstFrame('/anh/moi.png'); });
    check('chọn file mới ⇒ câu báo cũ tắt', bao() === null);
    await act(async () => { mm().setFirstFrame(null); });
  }

  /* ── 4 · KHAY THAM CHIẾU CHẶN ĐÚNG TRẦN 12 CỦA ENGINE, VÀ NÓI RA NÓ ────────────────────────
     Lỗi đo được 12/09: `MAX_REFERENCES` sống ở validation và ở câu báo lỗi dưới nút Tạo nhưng
     KHÔNG có mặt trong chính khay — bốn nút «Thêm» sáng suốt tới tấm thứ 15. Người dùng nạp đủ
     15 thẻ, màn hình nói «xong rồi», rồi mới thấy nút Tạo mờ ở chân cột và phải tự đếm tự xoá.
     Phép đi kèm ĐỐI CHỨNG DƯƠNG ở 11 (chưa tới trần thì vẫn mời) và một phép gỡ-thì-sáng-lại:
     một trạng thái mờ không gỡ được là một lỗi khác, tệ hơn. */
  console.log('4 · khay tham chiếu: bộ đếm n/12 và bốn nút Thêm tắt đúng lúc chạm trần');
  {
    const { MAX_REFERENCES } = await import('../../src/minimax/core/presets');
    await act(async () => { mm().setModeTab('reference'); });
    const NHAN_THEM = [t('Image'), t('Video'), t('Audio'), t('Video + Audio')];
    const nutThem = () => NHAN_THEM.map((chu) => nutTheoChu(chu)[0] ?? null);
    /* NGOÀI VỎ TAURI, ba trong bốn nút vốn đã mờ vì «trình duyệt không chọn được loại file này»
       (xem `canPickOnePath`). Nên phép đo phải nhìn ĐÚNG những nút MỜI ĐƯỢC ở trạng thái chưa
       đầy — nếu không, một gate xanh cũng chẳng chứng minh gì về trần 12. */
    const nutMoiDuoc = () => nutThem().filter((b) => b !== null && !b.disabled) as HTMLButtonElement[];
    const CAU_TRAN = t('The engine takes at most {max} references — remove some.')
      .replace('{max}', String(MAX_REFERENCES));

    check('khay RỖNG vẫn hiện bộ đếm «0/12» (không ẩn — ẩn rồi hiện là hàng tiêu đề nhảy chỗ)',
      chuCot().includes(`0/${MAX_REFERENCES}`));
    check('bốn nút Thêm đều có mặt (mờ vì môi trường thì vẫn phải đứng đó, §I-10)',
      nutThem().every((b) => b !== null));

    await act(async () => {
      for (let i = 1; i <= MAX_REFERENCES - 1; i += 1) mm().addReference('image', `r${i}.png`, `/ref/r${i}.png`);
    });
    await nghiMotNhip();
    const soMoiO11 = nutMoiDuoc().length;
    check(`ĐỐI CHỨNG DƯƠNG · ${MAX_REFERENCES - 1} tham chiếu (chưa tới trần): bộ đếm nói «${MAX_REFERENCES - 1}/${MAX_REFERENCES}»`,
      chuCot().includes(`${MAX_REFERENCES - 1}/${MAX_REFERENCES}`));
    check('… và nút Thêm chọn được VẪN MỜI (không tắt sớm một nấc) — có ít nhất một nút như thế',
      soMoiO11 > 0, `${soMoiO11} nút còn mời`);

    await act(async () => { mm().addReference('image', 'r12.png', '/ref/r12.png'); });
    await nghiMotNhip();
    check(`chạm trần ${MAX_REFERENCES}: bộ đếm nói «${MAX_REFERENCES}/${MAX_REFERENCES}»`,
      chuCot().includes(`${MAX_REFERENCES}/${MAX_REFERENCES}`));
    check('… CẢ BỐN nút Thêm tắt (khay không nhận nổi tấm thứ 13, nên đừng mời)',
      nutMoiDuoc().length === 0, `còn ${nutMoiDuoc().length} nút sáng`);
    check('… nút vừa tắt KÈM LÝ DO, và là ĐÚNG CÂU mà chân cột đang nói (một luật, một giọng)',
      nutThem().some((b) => (b?.title ?? '') === CAU_TRAN),
      nutThem().map((b) => b?.title ?? '(không có)').join(' ¦ '));
    check('… khay dừng đúng ở trần, không nhận thêm',
      mm().references.length === MAX_REFERENCES, `${mm().references.length}`);

    await act(async () => { mm().removeReference(mm().references[0].id); });
    await nghiMotNhip();
    check('gỡ một thẻ: nút Thêm SÁNG LẠI đủ như cũ (trạng thái mờ phải gỡ được, không dính)',
      nutMoiDuoc().length === soMoiO11, `${nutMoiDuoc().length} / mong ${soMoiO11}`);
    check(`… và bộ đếm lùi về «${MAX_REFERENCES - 1}/${MAX_REFERENCES}»`,
      chuCot().includes(`${MAX_REFERENCES - 1}/${MAX_REFERENCES}`));

    await act(async () => {
      for (const r of [...mm().references]) mm().removeReference(r.id);
      mm().setModeTab('t2v');
    });
    await nghiMotNhip();
  }

  /* ── 5 · TAB PHÓNG TO CÓ MẶT VÀ NÓI THẬT NÓ LÀM GÌ ─────────────────────────────────────
     SỬA 28/08 (mũi UPSCALE): mode này nay CHẠY THẬT bằng ffmpeg đóng kèm, nên ba phép cũ
     («câu chưa nối engine», «nút Generate mờ», «title nói chưa có engine») đã hết hạn cùng
     câu chữ mà chúng canh. Thứ thay chúng không phải là ít phép hơn mà là phép KHÓ HƠN: mode
     này phải nói ra rằng nó KHÔNG PHẢI AI, và nút của nó phải là nút RIÊNG chứ không phải nút
     Generate đổi nhãn — hai đường đời khác nhau đeo chung một tên là chỗ sửa nhầm sau này. ── */
  console.log('5 · Phóng to: panel thật · nói thẳng không phải AI · nút riêng, mờ kèm lý do');
  {
    const modeTruoc = mm().mode;
    await act(async () => { mm().setModeTab('upscale'); });
    await nghiMotNhip();
    check('tab Upscale VÀO ĐƯỢC (không disable) và panel nhập của nó hiện ra',
      mm().modeTab === 'upscale' && chuCot().includes(t('Source video')) && chuCot().includes(t('Scale')));
    check('mode engine GIỮ NGUYÊN — tab này không có mode h3 nào, không bịa một mode',
      mm().mode === modeTruoc, `${modeTruoc} → ${mm().mode}`);
    check('câu «KHÔNG PHẢI AI» đứng NGAY trong panel, trước mọi ô nhập',
      chuCot().includes(t('This enlarges the picture with an image algorithm (Lanczos + light sharpening). It is not AI — no new detail is invented.')));
    check('câu «chưa nối engine» đã biến hẳn khỏi cột (mode này chạy rồi)',
      !chuCot().includes('not connected to the engine') && !chuCot().includes('chưa nối engine'));

    check('nút GENERATE của lượt sinh KHÔNG có mặt ở tab này (nút riêng, không đổi nhãn)',
      nutGenerate() === null);
    const nutTo = nutPhongTo();
    check('nút PHÓNG TO có mặt', !!nutTo);
    /* Ngoài vỏ Tauri (gate chạy trong jsdom) mode này KHÔNG giả vờ chạy được: không có ffmpeg
       để gọi, và một lượt giả sẽ đẻ ra bản ghi Thư viện trỏ vào file không tồn tại. */
    check('… và MỜ vì đây không phải bản desktop', !!nutTo && nutTo.disabled);
    check('… mờ KÈM LÝ DO thật trong title (nút mờ câm = nút hỏng)',
      (nutTo?.title ?? '') === t('Available in the desktop app.'), nutTo?.title ?? '');

    check('KHÔNG bày tham số sinh-video ở tab này (tỉ lệ · độ dài · chất lượng · bộ nhớ · seed)',
      ![t('Aspect ratio'), t('Duration'), t('Quality'), t('Memory'), t('Seed')]
        .some((s) => chuCot().includes(s)),
      [t('Aspect ratio'), t('Duration'), t('Quality'), t('Memory'), t('Seed')]
        .filter((s) => chuCot().includes(s)).join(' · '));
    check('KHÔNG có thanh tiến độ giả nào khi chưa lượt nào chạy',
      (cot()?.querySelectorAll('[role="progressbar"]').length ?? -1) === 0);

    /* Chọn nguồn: state sống thật (không phải một ô trang trí), và mức phóng đổi được. */
    await act(async () => { mm().setUpscaleSource('/phim/nguon.mp4'); });
    await nghiMotNhip();
    check('chọn video nguồn: tên file hiện trên panel và sống trong store',
      chuCot().includes('nguon.mp4') && mm().upscaleSourcePath === '/phim/nguon.mp4');
    check('nguồn Upscale KHÔNG dùng chung trường với khung neo F2V (không mang lậu dữ liệu)',
      mm().firstFramePath === null);
    /* CHƯA ĐO ĐƯỢC KHỔ THÌ KHÔNG KHOE KHỔ: ngoài vỏ Tauri không có ffprobe, nên panel phải nói
       «đang đọc» chứ không được nhân nhẩm một con số «sẽ ra bao nhiêu» từ hư không. */
    check('chưa đo được khổ nguồn → panel nói «đang đọc», KHÔNG khoe khổ ra',
      chuCot().includes(t('Reading the video…')) && !chuCot().includes(' px → '));
    const nut4x = nutTheoChu('4×')[0];
    await act(async () => { nut4x?.click(); });
    check('đổi mức phóng sang 4× ăn vào store', mm().upscaleFactor === 4);

    /* Đối chứng âm: rời tab thì panel phải BIẾN MẤT khỏi cây, không chỉ mờ đi. */
    await act(async () => { mm().setModeTab('t2v'); });
    await nghiMotNhip();
    check('đối chứng âm: rời tab thì panel Upscale rút khỏi cây',
      !chuCot().includes(t('Source video')));
  }

  /* ── 7 · Ô NHẬP ĐỘ DÀI TUỲ Ý ───────────────────────────────────────────────────────────── */
  console.log('7 · Custom Duration: ô gõ thật, số bậy thì chặn Generate');
  {
    /* DỌN ĐƯỜNG CHO PHÉP ĐO: nút Generate có NHIỀU cớ để mờ (chưa có prompt · gói model chưa
       cài · độ dài sai). Muốn đo được đúng cớ «độ dài sai» thì hai cớ kia phải được gỡ trước —
       không gỡ thì mọi phép «nút mờ» ở dưới đều xanh vì lý do của người khác, tức gate câm. */
    await act(async () => {
      mm().setModeTab('t2v');
      mm().setPrompt('mot cau lenh that');
      mm().setPackageState('fl2va', 'ready');
    });
    await nghiMotNhip();
    check('bối cảnh sạch: đủ prompt + đủ gói model thì Generate SÁNG (nền của bốn phép dưới)',
      nutGenerate()?.disabled === false);
    const oGo = () =>
      cot()?.querySelector<HTMLInputElement>(`input[aria-label="${t('Seconds, 1–15')}"]`) ?? null;
    check('mặc định (đang đứng ở một mốc sẵn): CHƯA có ô gõ nào — thanh mốc là đủ',
      DURATION_PRESETS_S.includes(mm().durationSec) ? oGo() === null : true);

    const nutCustom = nutTheoChu(t('Custom'))[0];
    check('nấc «Custom» có mặt trên thanh độ dài', !!nutCustom);
    await act(async () => { nutCustom?.click(); });
    check('bấm Custom: mọc một Ô NHẬP THẬT (điểm 7)', !!oGo());
    check('… ô đứng HÀNG RIÊNG kèm đơn vị «giây» ngoài ô (không bắt xoá chữ để gõ)',
      chuCot().includes(t('seconds')));

    /* Gõ một con số hợp lệ — store phải đổi theo đúng con số ấy. */
    const go = async (chu: string) => {
      const el = oGo();
      if (el === null) return;
      const setter = Object.getOwnPropertyDescriptor(win.HTMLInputElement.prototype, 'value')?.set;
      setter?.call(el, chu);
      await act(async () => { el.dispatchEvent(new win.Event('input', { bubbles: true })); });
    };
    await go('7');
    check('gõ «7»: store nhận đúng 7 giây', mm().durationSec === 7, String(mm().durationSec));
    check('… ô KHÔNG tự khai sai khi số hợp lệ',
      oGo()?.getAttribute('aria-invalid') === 'false' || oGo()?.getAttribute('aria-invalid') === null);
    /* Số frame của ĐÚNG 7 giây theo khuôn temporal 5+17n — không phải một con số bất kỳ: đây là
       chỗ duy nhất nói cho người gõ biết con số họ vừa gõ ra bao nhiêu frame thật. */
    const frame7 = frameCountForSeconds(7);
    check('… và hàng phụ nói ra số frame THẬT của con số vừa gõ',
      chuCot().includes(t('{frames} frames').replace('{frames}', String(frame7))),
      `mong ${frame7} frames`);

    /* Gõ bậy — ô tự khai sai và Generate TỐI ĐI. Giữ con số cũ mà chạy là dối người dùng. */
    await go('99');
    check('gõ «99» (ngoài 1–15): ô tự khai aria-invalid',
      oGo()?.getAttribute('aria-invalid') === 'true', oGo()?.getAttribute('aria-invalid') ?? '');
    check('… nút Generate TỐI ĐI, không chạy con số hợp lệ cũ',
      nutGenerate()?.disabled === true);
    check('… và hàng phụ đổi sang câu tiếng người thay vì một số frame vô nghĩa',
      chuCot().includes(t('Between {min} and {max} seconds.').replace('{min}', '1').replace('{max}', '15')));

    await go('');
    check('xoá trắng ô để gõ lại là trạng thái HỢP LỆ của bàn phím (ô không bị store sửa dưới tay)',
      oGo()?.value === '');

    await go('10');
    check('gõ lại «10»: Generate sáng trở lại', mm().durationSec === 10 && nutGenerate()?.disabled === false);

    /* Đối chứng âm: bấm về một mốc sẵn thì ô gõ phải rút đi, không nằm lại làm control thứ hai. */
    const nutMoc = nutTheoChu('5s')[0];
    await act(async () => { nutMoc?.click(); });
    check('đối chứng âm: chọn lại một mốc sẵn thì ô gõ rút khỏi cây',
      oGo() === null && mm().durationSec === 5);
  }

  console.log(`\n${passed} ✓ · ${failed} ✗`);
  if (failed > 0) throw new Error(`check:minimax:create ĐỎ — ${failed} ca hỏng`);
  console.log('PASS MINIMAX_FRAME_THUMBNAILS');
  console.log('PASS MINIMAX_F2V_SINGLE_TAB');
  console.log('PASS MINIMAX_UPSCALE_HONEST_MODE');
  console.log('PASS MINIMAX_CUSTOM_DURATION_INPUT');
}
