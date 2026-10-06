/**
 * GATE CHIP VIỆC NỀN TRÊN HEADER — `npm run check:shell:chipnen` (HM-AI-02 + HM-KT-26).
 *
 *   npx tsx scripts/shell/verify-chip-viec-nen.tsx
 *
 * `check:shell:tientrinh` canh CÁI SỔ (Node thuần). Gate này canh ba thứ còn lại, trong jsdom:
 *
 *   A. CHIP VẼ ĐÚNG — rỗng thì không một node hiện hình; tối đa hai chip (một khi thanh hẹp), phần
 *      còn lại gộp «+N» mở ra danh sách đủ; phần trăm KHÔNG lọt vào vùng `aria-live`; việc
 *      `anTrongWorkspace` lặn khi đứng đúng workspace của nó.
 *   B. BẤM CHIP = ĐỔI WORKSPACE QUA CỬA CÓ CANH rồi mới `moLai`; cửa từ chối ⇒ `moLai` KHÔNG chạy;
 *      không có gì để làm ⇒ chip không phải nút.
 *   C. NHỊP VẼ (Profiler thật của React) — chip vẽ ≤ 1 lần mỗi nhịp mỗi ô; hook đếm của Header vẽ
 *      0 lần khi CHỈ phần trăm chạy. Đối chứng dương: bỏ nhịp thì số lượt vẽ phải tăng theo số lần
 *      ghi — không thì bộ đếm lượt vẽ là bộ đếm câm.
 *   D. BỐN GƯƠNG NGUỒN — MiniMax (sinh · phóng to · tải gói), sổ tải model, sd-cli, whisper:
 *      hàm thuần trạng-thái→câu, cộng một vòng đầu-cuối trên store THẬT (MiniMax, modelRegistry).
 *      Chip MiniMax đọc NGUYÊN `genPercent` (lệch 0 điểm với panel khi nguồn đứng yên một nhịp).
 *   E. DÂY NỐI — quét nguồn: mỗi gương thật sự được cắm ở đúng chỗ (có đối chứng âm cho máy quét).
 *
 * KHÔNG canh hình dạng (jsdom không chạy layout — §I-bis mục 16 của BAY-FAST-CUT).
 */
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type * as ReactNS from 'react';
import { bamTrai, moMoiTruong } from '../cut/dom-that';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

const hong: string[] = [];
let dem = 0;
function check(ten: string, ok: boolean, chiTiet = ''): void {
  dem += 1;
  console.log(`  ${ok ? '✓' : '✗'} ${ten}${ok ? '' : ` — ${chiTiet}`}`);
  if (!ok) hong.push(ten);
}
const cho = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const bocChuThich = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
const docNguon = (p: string) => bocChuThich(readFileSync(join(APP, p), 'utf8'));

async function main(): Promise<void> {
  const { win } = moMoiTruong();
  const React = await import('react');
  const { act } = React;
  const { createRoot } = await import('react-dom/client');
  const { createServer } = await import('vite');
  const vite = await createServer({
    configFile: false, root: APP, logLevel: 'error', appType: 'custom',
    server: { middlewareMode: true, hmr: false }, define: { __APP_VERSION__: '"0.0.0"' },
  });
  try {
    const i18n = await vite.ssrLoadModule('/src/lib/i18n.ts');
    i18n.setLang('en'); // khoá = câu tiếng Anh
    const So = await vite.ssrLoadModule('/src/lib/tienTrinhNen.ts');
    const { ChipTienTrinhNen, useSoViecNenHien } = await vite.ssrLoadModule('/src/components/ChipTienTrinhNen.tsx');

    const host = win.document.createElement('div');
    win.document.body.appendChild(host);
    const root = createRoot(host);
    const ve = async (node: ReactNS.ReactNode) => { await act(async () => { root.render(node); }); };
    const trong = async (fn: () => void) => { await act(async () => { fn(); }); };
    const vungLive = () => host.querySelector('[aria-live]') as HTMLElement | null;
    const chips = () => [...host.querySelectorAll('[data-tien-trinh-nen]')] as HTMLElement[];
    /* Đặt lại sổ KHI KHÔNG CÒN AI ĐANG NGHE: `_resetChoPhepThu` xoá cả người nghe, nên một chip
       đang mount mà bị reset dưới chân là một chip điếc — gỡ cây trước, dựng lại sau. */
    const datLai = async (tuy?: { nhipMs?: number }) => { await ve(null); So._resetChoPhepThu(tuy); };

    /* ═══ A. CHIP VẼ ĐÚNG ═══════════════════════════════════════════════════════════════════ */
    console.log('=== A. Chip vẽ đúng ===');
    So._resetChoPhepThu();
    await ve(<ChipTienTrinhNen workspace="retouch" doiWorkspace={() => true} />);
    const ngoai = host.firstElementChild as HTMLElement;
    check('sổ rỗng ⇒ khối chip ẩn (class hidden), không một nút', ngoai.className.includes('hidden') && host.querySelectorAll('button').length === 0);
    check('vùng aria-live CÓ MẶT ngay cả khi rỗng (lần hiện đầu mới được đọc)', vungLive() !== null);

    let moLaiW = 0;
    await trong(() => { So.batDau({ loai: 'watermark', nhan: 'Removing watermark · 1/4', phanTram: 25, workspace: 'cut', moLai: () => { moLaiW += 1; } }); });
    check('một việc ⇒ một chip, khối hết ẩn', chips().length === 1 && !ngoai.className.includes('hidden'));
    check('phần trăm KHÔNG nằm trong chữ của vùng live (chỉ ở thanh + title)', !/25|%/.test(vungLive()?.textContent ?? ''), vungLive()?.textContent ?? '');
    check('có thanh tiến độ mỏng cho việc có số thật', host.querySelector('[role="progressbar"]') !== null);

    await trong(() => {
      So.batDau({ loai: 'minimax', khoa: 'minimax-sinh', nhan: 'Rendering video', phanTram: 40, workspace: 'minimax', anTrongWorkspace: true });
      So.batDau({ loai: 'model', khoa: 'model-kho', nhan: 'Model download', phanTram: 5, workspace: 'retouch', moLai: () => undefined });
    });
    check('ba việc, thanh rộng ⇒ HAI chip + «+1»', chips().length === 2 && host.querySelector('[data-them-viec-nen]')?.getAttribute('data-them-viec-nen') === '1',
      `${chips().length} chip, +${host.querySelector('[data-them-viec-nen]')?.getAttribute('data-them-viec-nen')}`);
    check('thứ tự theo loại (watermark → minimax → model), không theo tiến độ',
      chips().map((c) => c.dataset.tienTrinhNen).join() === 'watermark,minimax');
    const nutThem = host.querySelector('[data-them-viec-nen]') as HTMLElement;
    check('nút «+N» nằm NGOÀI vùng live', !vungLive()?.contains(nutThem));
    await trong(() => { bamTrai(win, nutThem); });
    check('bấm «+N» ⇒ danh sách đủ ba dòng', host.querySelectorAll('[data-dong-viec-nen]').length === 3);
    await trong(() => { bamTrai(win, nutThem); });

    await ve(<ChipTienTrinhNen workspace="retouch" doiWorkspace={() => true} hep />);
    check('thanh hẹp ⇒ MỘT chip + «+2»', chips().length === 1 && host.querySelector('[data-them-viec-nen]')?.getAttribute('data-them-viec-nen') === '2');

    await ve(<ChipTienTrinhNen workspace="minimax" doiWorkspace={() => true} />);
    check('đứng ở MiniMax ⇒ chip «anTrongWorkspace» của MiniMax lặn', !chips().some((c) => c.dataset.khoa === 'minimax-sinh'));
    check('…và số «+N» đếm theo danh sách ĐÃ lọc (2 việc ⇒ 2 chip, không «+N»)', chips().length === 2 && host.querySelector('[data-them-viec-nen]') === null);

    /* ═══ B. BẤM CHIP ═══════════════════════════════════════════════════════════════════════ */
    console.log('=== B. Bấm chip = đổi workspace qua cửa có canh rồi mới mở lại ===');
    await datLai();
    const nhatKy: string[] = [];
    let choQua = true;
    const cua = (w: string) => { nhatKy.push(`cua:${w}`); return choQua; };
    await ve(<ChipTienTrinhNen workspace="retouch" doiWorkspace={cua} />);
    await trong(() => { So.batDau({ loai: 'watermark', nhan: 'W', phanTram: null, workspace: 'cut', moLai: () => nhatKy.push('moLai') }); });
    const nutChip = () => host.querySelector('[data-tien-trinh-nen] button') as HTMLElement | null;
    await trong(() => { bamTrai(win, nutChip()!); });
    check('cửa cho qua ⇒ đổi workspace TRƯỚC, moLai SAU', nhatKy.join() === 'cua:cut,moLai', nhatKy.join());
    nhatKy.length = 0;
    choQua = false;
    await trong(() => { bamTrai(win, nutChip()!); });
    check('cửa TỪ CHỐI (Cut đang render…) ⇒ moLai KHÔNG chạy', nhatKy.join() === 'cua:cut', nhatKy.join());
    await ve(<ChipTienTrinhNen workspace="cut" doiWorkspace={cua} />);
    nhatKy.length = 0;
    await trong(() => { bamTrai(win, nutChip()!); });
    check('đang đứng đúng workspace ⇒ không gõ cửa, chỉ moLai', nhatKy.join() === 'moLai', nhatKy.join());
    await trong(() => { So.xoaNgay(); So.batDau({ loai: 'minimax', khoa: 'minimax-phong', nhan: 'Upscaling video', phanTram: 10, workspace: 'minimax' }); });
    await ve(<ChipTienTrinhNen workspace="minimax" doiWorkspace={cua} />);
    check('không đổi workspace, không moLai ⇒ chip KHÔNG phải nút', chips().length === 1 && nutChip() === null);
    await ve(<ChipTienTrinhNen workspace="retouch" />);
    check('thiếu cửa đổi workspace ⇒ chip việc ở workspace khác cũng không phải nút', nutChip() === null);

    /* ═══ C. NHỊP VẼ ════════════════════════════════════════════════════════════════════════ */
    console.log('=== C. Nhịp vẽ (React Profiler) ===');
    const doNhip = async (nhipMs: number, soLan: number, cachMs: number) => {
      await datLai({ nhipMs });
      let veChip = 0;
      let veDem = 0;
      function DoDem() { useSoViecNenHien('retouch'); return null; }
      await ve(
        <>
          <React.Profiler id="chip" onRender={() => { veChip += 1; }}>
            <ChipTienTrinhNen workspace="retouch" doiWorkspace={() => true} />
          </React.Profiler>
          <React.Profiler id="dem" onRender={() => { veDem += 1; }}>
            <DoDem />
          </React.Profiler>
        </>,
      );
      let id = 0;
      await trong(() => { id = So.batDau({ loai: 'minimax', khoa: 'minimax-sinh', nhan: 'Rendering video', phanTram: 0, workspace: 'minimax' }); });
      veChip = 0; veDem = 0;
      const dau = Date.now();
      for (let i = 1; i <= soLan; i += 1) {
        await trong(() => { So.capNhat(id, { phanTram: i }); });
        if (cachMs > 0) await act(async () => { await cho(cachMs); }); // hẹn phát bù nổ TRONG act
      }
      await act(async () => { await cho(nhipMs + 30); }); // lượt phát bù cuối
      const troiMs = Date.now() - dau;
      return { veChip, veDem, troiMs, soCuoi: So.danhSachNen()[0]?.phanTram as number | undefined };
    };
    const coNhip = await doNhip(200, 60, 10);
    const tran = Math.ceil(coNhip.troiMs / 200) + 1;
    check(`60 phần trăm trong ~${coNhip.troiMs} ms, nhịp 200 ms ⇒ chip vẽ ≤ ${tran} lần`, coNhip.veChip <= tran, `vẽ ${coNhip.veChip}`);
    check('hook đếm của Header vẽ 0 lần khi CHỈ phần trăm chạy', coNhip.veDem === 0, `vẽ ${coNhip.veDem}`);
    check('số cuối không bị kẹt (60)', coNhip.soCuoi === 60, String(coNhip.soCuoi));
    const khongNhip = await doNhip(0, 60, 0);
    check('ĐỐI CHỨNG DƯƠNG: bỏ nhịp ⇒ chip vẽ theo từng lần ghi (≥ 60)', khongNhip.veChip >= 60, `vẽ ${khongNhip.veChip}`);
    check('…mà hook đếm của Header VẪN 0 (nó chỉ đổi khi số việc đổi)', khongNhip.veDem === 0, `vẽ ${khongNhip.veDem}`);
    console.log(`     (số đo: 60 lần ghi ⇒ chip vẽ ${coNhip.veChip} lần có nhịp 200 ms / ${khongNhip.veChip} lần bỏ nhịp; hook Header ${coNhip.veDem}/${khongNhip.veDem})`);
    {
      await datLai();
      let veDem = 0;
      function DoDem2() { useSoViecNenHien('retouch'); return null; }
      await ve(<React.Profiler id="dem2" onRender={() => { veDem += 1; }}><DoDem2 /></React.Profiler>);
      veDem = 0;
      await trong(() => { So.batDau({ loai: 'sdcpp', nhan: 'Generating image', phanTram: null }); });
      check('một việc MỌC RA ⇒ hook đếm của Header vẽ đúng 1 lần (đối chứng: nó không câm)', veDem === 1, `vẽ ${veDem}`);
    }

    /* ═══ D. BỐN GƯƠNG NGUỒN ════════════════════════════════════════════════════════════════ */
    await ve(null);
    console.log('=== D1. Gương MiniMax ===');
    const t = (k: string, v?: Record<string, string | number>) => i18n.translate('en', k, v);
    const MM = await vite.ssrLoadModule('/src/minimax/services/chipNen.ts');
    const coSo = {
      genStatus: 'idle', genPercent: 0, genPhase: null, upStatus: 'idle', upPercent: null, modeTab: 't2v',
      dlPackage: null, dlPercent: 0, fl2vaState: 'notInstalled', ref2vaState: 'notInstalled',
    };
    const c1 = MM.cauSinh({ ...coSo, genStatus: 'generating' }, t);
    check('sinh: chưa có nhịp tiến độ nào ⇒ spinner (null), không «0 %»', c1.chay?.phanTram === null);
    const c2 = MM.cauSinh({ ...coSo, genStatus: 'generating', genPhase: 'denoise', genPercent: 37 }, t);
    check('sinh: phần trăm ĐỌC NGUYÊN genPercent (không tính lại)', c2.chay?.phanTram === 37);
    check('sinh: lặn khi đứng ở MiniMax (sân khấu/dải đã in số ấy ở mọi tab)', c2.chay?.anTrongWorkspace === true && c2.chay?.workspace === 'minimax');
    check('sinh: completed/error/cancelled ⇒ ok/loi/dung',
      MM.cauSinh({ ...coSo, genStatus: 'completed' }, t).xong?.ketCuc === 'ok'
      && MM.cauSinh({ ...coSo, genStatus: 'error' }, t).xong?.ketCuc === 'loi'
      && MM.cauSinh({ ...coSo, genStatus: 'cancelled' }, t).xong?.ketCuc === 'dung');
    check('phóng to: chỉ lặn khi đứng ĐÚNG tab Phóng to',
      MM.cauPhong({ ...coSo, upStatus: 'running', upPercent: 12, modeTab: 'upscale' }, t).chay?.anTrongWorkspace === true
      && MM.cauPhong({ ...coSo, upStatus: 'running', upPercent: 12, modeTab: 't2v' }, t).chay?.anTrongWorkspace === false);
    check('phóng to: không đo được thời lượng nguồn ⇒ null', MM.cauPhong({ ...coSo, upStatus: 'running', upPercent: null }, t).chay?.phanTram === null);
    check('phóng to: KHÔNG có moLai (đổi tab sẽ xoá bản nháp của tab đang soạn)', MM.cauPhong({ ...coSo, upStatus: 'running', upPercent: 3 }, t).chay?.moLai === undefined);
    const dangTai = { ...coSo, dlPackage: 'fl2va', dlPercent: 33, fl2vaState: 'downloading' };
    check('tải gói: đang tải ⇒ chạy, số = dlPercent', MM.cauTai(dangTai, null, t, () => undefined).chay?.phanTram === 33);
    check('tải gói: nhịp giữa của cú huỷ (gói notInstalled, job chưa dọn) ⇒ im lặng',
      MM.cauTai({ ...dangTai, fl2vaState: 'notInstalled' }, dangTai, t, () => undefined) === null);
    check('tải gói: job dọn + gói notInstalled ⇒ «Download stopped»',
      MM.cauTai({ ...coSo, dlPackage: null, fl2vaState: 'notInstalled' }, dangTai, t, () => undefined).xong?.ketCuc === 'dung');
    check('tải gói: job dọn + gói ready ⇒ ok; error ⇒ loi',
      MM.cauTai({ ...coSo, fl2vaState: 'ready' }, dangTai, t, () => undefined).xong?.ketCuc === 'ok'
      && MM.cauTai({ ...coSo, fl2vaState: 'error' }, dangTai, t, () => undefined).xong?.ketCuc === 'loi');

    console.log('=== D2. Gương MiniMax — đầu-cuối trên store THẬT ===');
    So._resetChoPhepThu({ nhipMs: 40 });
    const { useStore: useMM } = await vite.ssrLoadModule('/src/minimax/store/useStore.ts');
    MM.initChipNenMiniMax();
    MM.initChipNenMiniMax(); // idempotent
    const oSinh = () => So.danhSachNen().find((x: { khoa: string }) => x.khoa === 'minimax-sinh');
    useMM.setState({ genStatus: 'generating', genPhase: null, genPercent: 0 });
    check('bấm Tạo ⇒ chip mọc ra ngay, spinner', oSinh()?.pha === 'chay' && oSinh()?.phanTram === null);
    let lechMax = 0;
    for (const p of [1, 3, 9, 17, 26, 40, 55, 73, 81, 90, 97, 99]) {
      useMM.setState({ genPhase: 'denoise', genPercent: p });
      await cho(50); // > một nhịp: nguồn đứng yên một nhịp thì chip phải bằng panel
      lechMax = Math.max(lechMax, Math.abs((oSinh()?.phanTram ?? -99) - useMM.getState().genPercent));
    }
    check('chip lệch panel ≤ 1 điểm khi nguồn đứng yên một nhịp (đo được: lệch tối đa)', lechMax <= 1, `lệch ${lechMax}`);
    useMM.setState({ prompt: 'gõ prompt không đánh thức gương' });
    useMM.setState({ genStatus: 'completed', genPercent: 100 });
    check('done ⇒ chip xong/ok', oSinh()?.pha === 'xong' && oSinh()?.ketCuc === 'ok');
    useMM.setState({ genStatus: 'idle' });
    check('về idle không xoá chip kết quả (nó tự ẩn sau 5 s)', oSinh()?.pha === 'xong');
    console.log(`     (số đo: lệch tối đa ${lechMax} điểm trên 12 mốc)`);

    console.log('=== D3. Gương sổ tải model ===');
    So._resetChoPhepThu({ nhipMs: 0 }); // đọc ảnh chụp danh sách ngay sau mỗi lần ghi — nhịp đã canh ở C
    const Mo = await vite.ssrLoadModule('/src/lib/chipNenModel.ts');
    const { useModelRegistry } = await vite.ssrLoadModule('/src/lib/modelRegistry.ts');
    check('họ → workspace của hub: whisper→cut, sdcpp→retouch',
      Mo.workspaceCuaHo('whisper') === 'cut' && Mo.workspaceCuaHo('sdcpp') === 'retouch');
    Mo.initChipNenModel();
    const oModel = () => So.danhSachNen().find((x: { khoa: string }) => x.khoa === 'model-kho');
    const reg = useModelRegistry.getState();
    reg.batDau({ ho: 'sdcpp', artifactId: 'flux2', viec: 'tai', taskId: 'x1', tong: 1000 });
    check('batDau ⇒ chip «Model download»', oModel()?.nhan === 'Model download' && oModel()?.workspace === 'retouch');
    reg.tienDo({ daTai: 420, trangThai: 'downloading' });
    check('tienDo ⇒ số = phanTram của sổ (42)', oModel()?.phanTram === 42, String(oModel()?.phanTram));
    reg.tienDo({ trangThai: 'verifying' });
    check('kiểm file ⇒ spinner (null)', oModel()?.phanTram === null && oModel()?.nhan === 'Verifying…');
    useModelRegistry.getState().ketThuc('xong');
    check('ketThuc("xong") ⇒ ✓ «Model downloaded»', oModel()?.pha === 'xong' && oModel()?.nhan === 'Model downloaded');
    useModelRegistry.getState().batDau({ ho: 'whisper', artifactId: 'w', viec: 'tai', taskId: 'x2', tong: 10 });
    useModelRegistry.getState().loiViec('mạng rớt');
    check('loiViec ⇒ chip đỏ mang câu lỗi', oModel()?.ketCuc === 'loi' && oModel()?.chiTiet === 'mạng rớt');
    useModelRegistry.getState().ketThuc(); // dọn trước lượt Thử lại — chỗ gọi không nói kết cục
    check('ketThuc() không kết cục sau lỗi ⇒ chip đỏ giữ nguyên tới hạn ẩn', oModel()?.ketCuc === 'loi');
    useModelRegistry.getState().batDau({ ho: 'yolox', artifactId: 'y', viec: 'doi-kho', taskId: 'x3', tong: 10 });
    check('dời kho ⇒ «Moving models»', oModel()?.nhan === 'Moving models' && oModel()?.pha === 'chay');
    useModelRegistry.getState().ketThuc();
    check('ketThuc() không kết cục khi đang chạy ⇒ chip biến, không bịa câu kết', oModel() === undefined);

    console.log('=== D4. Gương sd-cli + whisper ===');
    const Sd = await vite.ssrLoadModule('/src/lib/sdcpp/chipNen.ts');
    check('sd-cli: nạp model ⇒ spinner', Sd.cauSinhAnh({ pha: 'nap-model' }, t).chay?.phanTram === null);
    check('sd-cli: đang chạy ⇒ số của BoDocTienDo', Sd.cauSinhAnh({ pha: 'dang-chay', buoc: 2, tong: 4, phanTram: 50, tocDo: 1, donVi: 's/it' }, t).chay?.phanTram === 50);
    check('sd-cli: xong ⇒ ok; da-huy/dang-thoat ⇒ dung; khác ⇒ loi',
      Sd.cauSinhAnh({ pha: 'xong', phanTram: 100 }, t).xong?.ketCuc === 'ok'
      && Sd.cauLoiSinhAnh('da-huy', t).xong?.ketCuc === 'dung'
      && Sd.cauLoiSinhAnh('dang-thoat', t).xong?.ketCuc === 'dung'
      && Sd.cauLoiSinhAnh('khac', t).xong?.ketCuc === 'loi');
    So._resetChoPhepThu();
    const c = Sd.batChipSinhAnh('sinh-1');
    c.ve({ pha: 'nap-model' });
    c.ve({ pha: 'dang-chay', buoc: 1, tong: 4, phanTram: 25, tocDo: 1, donVi: 's/it' });
    check('sd-cli đầu-cuối: một ô riêng cho lượt, số 25', So.danhSachNen()[0]?.khoa === 'sdcpp:sinh-1' && So.danhSachNen()[0]?.phanTram === 25);
    c.hong('da-huy');
    check('sd-cli đầu-cuối: Huỷ ⇒ «Image generation stopped»', So.danhSachNen()[0]?.ketCuc === 'dung');

    So._resetChoPhepThu();
    const Pd = await vite.ssrLoadModule('/src/cut/services/chipNenPhuDe.ts');
    const { useStore: useCut } = await vite.ssrLoadModule('/src/cut/store/useStore.ts');
    let giua: { pha: string; phanTram: number | null } | undefined;
    const kq = await Pd.theoDoiNghe('phude-a', 'seg-7', async () => {
      giua = So.danhSachNen()[0];
      return 12;
    });
    check('whisper: trong lượt ⇒ chip chạy, spinner (ngoài vỏ không có kênh tiến độ)', giua?.pha === 'chay' && giua?.phanTram === null);
    check('whisper: promise về ⇒ kết quả trả nguyên + chip «Subtitles ready»', kq === 12 && So.danhSachNen()[0]?.nhan === 'Subtitles ready');
    So._resetChoPhepThu();
    let nem = '';
    await Pd.theoDoiNghe('phude-b', 'seg-7', async () => { throw new Error('cancelled by user'); }).catch((e: Error) => { nem = e.message; });
    check('whisper: Huỷ ⇒ ném lại nguyên lỗi + chip «dung»', nem === 'cancelled by user' && So.danhSachNen()[0]?.ketCuc === 'dung');
    So._resetChoPhepThu();
    let moLaiPd: (() => void) | undefined;
    await Pd.theoDoiNghe('phude-c', 'seg-9', async () => { moLaiPd = So.danhSachNen()[0]?.moLai; throw new Error('whisper exited 1'); }).catch(() => undefined);
    check('whisper: lỗi khác ⇒ chip đỏ', So.danhSachNen()[0]?.ketCuc === 'loi');
    moLaiPd?.();
    check('whisper: bấm chip ⇒ chọn đúng clip đang nghe', useCut.getState().selectedSegmentId === 'seg-9', String(useCut.getState().selectedSegmentId));
    check('whisper: trần 99 trước khi promise về', Pd.TRAN_NGHE === 99);

    /* ═══ E. DÂY NỐI (quét nguồn) ═══════════════════════════════════════════════════════════ */
    console.log('=== E. Dây nối ===');
    const day: [string, string, RegExp][] = [
      ['Header dùng CÙNG hook đếm với chip', 'src/components/Header.tsx', /useSoViecNenHien\(workspace\)/],
      ['Header truyền cửa đổi workspace có canh', 'src/components/Header.tsx', /doiWorkspace=\{\(w\) =>/],
      ['MiniMaxWorkspace cắm gương MiniMax', 'src/minimax/MiniMaxWorkspace.tsx', /initChipNenMiniMax\(\)/],
      ['main.tsx cắm gương sổ tải model', 'src/main.tsx', /initChipNenModel\(\)/],
      ['cửa sd-cli đi qua chip', 'src/lib/sdcpp/cuaSinhAnh.ts', /batChipSinhAnh\(id[,)]/],
      ['cửa sd-cli báo lỗi cho chip trước khi ném lại', 'src/lib/sdcpp/cuaSinhAnh.ts', /chip\.hong\(maLoi\(e\)\)/],
      ['PhuDeInspector bọc lượt nghe', 'src/cut/components/PhuDeInspector.tsx', /theoDoiNghe\(taskId, segment\.id,/],
      ['AiPanel ẩn chip sdcpp khi chính nó đang in tiến độ', 'src/components/panels/AiPanel.tsx', /datAn\(true, 'sdcpp'\)/],
      ['PhuDeInspector ẩn chip phude khi chính nó đang nghe', 'src/cut/components/PhuDeInspector.tsx', /datAn\(true, 'phude'\)/],
    ];
    for (const [ten, file, re] of day) check(ten, re.test(docNguon(file)));
    check('đối chứng âm máy quét: một mẫu không có thật thì KHÔNG khớp', !/initChipNenKhongCo\(\)/.test(docNguon('src/main.tsx')));
    check('đối chứng âm máy quét: dòng đã comment ra không được tính', !/useSoViecNenHien/.test(bocChuThich('// useSoViecNenHien(workspace)')));

    await act(async () => { root.unmount(); });
  } finally {
    await vite.close();
  }
}

main()
  .then(() => {
    console.log(`\n${hong.length === 0 ? '✓' : '✗'} chip việc nền: ${dem} phép thử, ${hong.length} hỏng.`);
    process.exit(hong.length ? 1 : 0);
  })
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
