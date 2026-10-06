/**
 * GATE `check:cut:quetcanh:loi` — W02 · VÙNG LỜI → GỢI Ý CẮT (25/09).
 *
 *   npx tsx scripts/cut/verify-quet-canh-loi.ts
 *
 * Trước 25/09 lượt VAD-riêng của «Nghe ra chữ» đo vùng lời, lọc cue, rồi VỨT con số; gợi ý cắt (`GoiYCat`) không
 * có trường nào về lời — nên «Chẻ theo cảnh» chẻ cả giữa câu đang nói. Gate này canh phần tích hợp:
 *
 *   A · HỢP ĐỒNG KIỂU (thuần): `vungLoiNguonTuLuotNghe` đổi giờ WAV → giờ NGUỒN; `docVungLoiNguon` bỏ cái sai
 *       không ném; `gomLoi` hợp nhiều lượt nghe; `trongLoiTai` BA trạng thái (không biết ≠ không có lời);
 *       `ganVungLoi` IDENTITY khi không có lời; `mocCanChe('canh')` bỏ cắt giữa lời, không đụng mép đen.
 *   B · LƯỢT NGHE TRẢ VÙNG LỜI (`ngheRaChuChiTiet`, IPC giả mang stderr THẬT của whisper-cli): có ở đường lọc
 *       vùng lời (kể cả «không có lời»), VẮNG ở mọi đường không có bảng VAD — KHÔNG thêm lượt model nào.
 *   C · ĐẦU-CUỐI trên store THẬT: bấm «Transcribe speech» của `PhuDeInspector` thật (jsdom) ⇒ băng của clip mang
 *       `vungLoi` ⇒ `apGoiYCat('canh')` với ranh cảnh THẬT (`fixtures/quet-canh/canh.json`: cắt 7,0 s) không chẻ ở
 *       7,0 (giữa khúc lời 5,31–7,36 s của viet3) ⇒ 4 mảnh thay vì 5, `soBoQuaLoi: 1`, MỘT ⌘Z. Hai dữ liệu thật
 *       ghép thành MỘT kịch bản tổng hợp — không phải một băng quay thật. Soát cửa ghi băng: «Use project default»
 *       (nút thật) bỏ đúng `kieu`, `vungLoi` đi nguyên.
 *   D · KHÔNG DỮ LIỆU = Y HỆT CŨ: không lời / lời của file khác / lời của đoạn khác (không biết) ⇒ cùng tham chiếu
 *       bảng, cùng kết quả từng ký tự (`{"soNhat":4,"soBoDen":2}`), cùng 5 mảnh.
 *   E · DỰ ÁN: file dự án 2.7 (`fixtures/quet-canh/du-an-2.7-phu-de.fastcut.json`, do CHÍNH bộ ghi 2.7 sinh) đọc ra
 *       không có `vungLoi`; bản mới lưu → mở lại giữ `vungLoi` và gợi ý vẫn né lời sau «khởi động lại»; bản hỏng
 *       bỏ đúng cái hỏng; con dấu (`digestPhuDe` + `segmentFingerprint`) KHÔNG đổi khi thêm `vungLoi`.
 *   F · ĐỐI CHỨNG: gỡ `vungLoi` ⇒ 7,0 lại bị chẻ (dữ liệu lời là thứ làm khác); `bien = 0` ⇒ cắt sát mép lời bị
 *       gọi là giữa lời (biên có việc để làm).
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { moMoiTruong } from './dom-that';
import { caiIpcNgheGia, type CanhNghe } from './ipcNgheGia';

const HERE = dirname(fileURLToPath(import.meta.url));
const FX_LOI = join(HERE, 'fixtures', 'phude-vung-loi');
const FX_CANH = join(HERE, 'fixtures', 'quet-canh');
const docLoi = (ten: string): string => readFileSync(join(FX_LOI, ten), 'utf8');

let passed = 0;
let failed = 0;
function check(label: string, ok: boolean, detail = ''): void {
  if (ok) {
    passed += 1;
    console.log(`  ✓ ${label}`);
  } else {
    failed += 1;
    console.log(`  ✗ ${label}${detail ? ` — ${detail}` : ''}`);
  }
}
const js = (x: unknown): string => JSON.stringify(x);
const cho = async (n = 12): Promise<void> => {
  for (let i = 0; i < n; i += 1) await new Promise((r) => setTimeout(r, 0));
};

async function main(): Promise<void> {
  const { win } = moMoiTruong();
  win.Element.prototype.scrollIntoView = function () {};
  win.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener: () => {} };

  const React = await import('react');
  const { act } = React;
  const { createRoot } = await import('react-dom/client');
  const vl = await import('../../src/cut/core/vungLoi');
  const rc = await import('../../src/cut/core/ranhCanh');
  const { apGoiYCat, goiYKemLoi, loiTheoDuong, mocGoiYTrenTimeline, useGoiYCat } = await import('../../src/cut/store/goiYCat');
  const { useStore } = await import('../../src/cut/store/useStore');
  const { ngheRaChuChiTiet } = await import('../../src/cut/engine/native');
  const { PhuDeInspector } = await import('../../src/cut/components/PhuDeInspector');
  const { MODEL_NGHE, digestPhuDe } = await import('../../src/cut/services/phuDeService');
  const { VI_MANH_CUT } = await import('../../src/lib/i18n.cut');
  const { buildProjectDocument, parseProjectDocument } = await import('../../src/cut/services/projectSchema');
  const { segmentFingerprint } = await import('../../src/cut/core/fingerprint');
  const { addInsDigestOf } = await import('../../src/cut/core/addInCoverage');
  const { DEFAULT_RENDER_SETTINGS } = await import('../../src/cut/core/types');
  type VideoSegment = import('../../src/cut/types').VideoSegment;
  type SourceEntry = import('../../src/cut/store/sources').SourceEntry;
  type GoiYCat = import('../../src/cut/core/ranhCanh').GoiYCat;

  const errViet3 = docLoi('viet3-vad.err');
  const vungViet3 = vl.docVungLoi(errViet3) ?? [];
  const CANH = rc.goiYTuRanh((JSON.parse(readFileSync(join(FX_CANH, 'canh.json'), 'utf8')) as { ranh: import('../../src/cut/core/ranhCanh').RanhCanhTho }).ranh);

  /* ══════════════════════════════════════════════════════════════════════════════════════
   * A · HỢP ĐỒNG KIỂU
   * ══════════════════════════════════════════════════════════════════════════════════════ */
  console.log('A · hợp đồng kiểu (core/vungLoi.ts + core/ranhCanh.ts)');
  const v20 = vl.vungLoiNguonTuLuotNghe(vungViet3, 20, 32);
  check(
    'vungLoiNguonTuLuotNghe: vùng lời viet3 (giờ WAV) + clip bắt đầu ở 20 s ⇒ giờ NGUỒN 20,03–23,2 · 25,31–27,36 · 29,47–31,29',
    js(v20) === js({ tu: 20, den: 32, vung: [[20.03, 23.2], [25.31, 27.36], [29.47, 31.29]] }),
    js(v20),
  );
  check(
    'kẹp vào đoạn đã nghe (clip 0–9,52 s: khúc 9,47–11,29 ⇒ 9,47–9,52) · endSec ≤ startSec ⇒ null (không biết đoạn)',
    js(vl.vungLoiNguonTuLuotNghe(vungViet3, 0, 9.52)?.vung) === js([[0.03, 3.2], [5.31, 7.36], [9.47, 9.52]]) &&
      vl.vungLoiNguonTuLuotNghe(vungViet3, 5, 5) === null && vl.vungLoiNguonTuLuotNghe(vungViet3, 5, Number.NaN) === null,
  );
  check('VAD nói «không có lời» ⇒ bản ghi `vung: []` (biết là không có — khác vắng)', js(vl.vungLoiNguonTuLuotNghe([], 0, 60)) === js({ tu: 0, den: 60, vung: [] }));
  const hongVo = [null, 7, [], { tu: 'x', den: 5, vung: [] }, { tu: 5, den: 5, vung: [] }, { tu: -1, den: 5, vung: [] }, { tu: 0, den: 5 }, { tu: 0, den: 5, vung: 'x' }];
  check(`docVungLoiNguon: ${hongVo.length} vỏ hỏng ⇒ null, không ném`, hongVo.every((x) => vl.docVungLoiNguon(x) === null));
  const donDep = vl.docVungLoiNguon({ tu: 0, den: 10, vung: [[4, 6], 'x', [1, 'y'], [5, 7], [-3, 1], [9, 12], [3, 3], [8.0004, 8.9]] });
  check(
    'docVungLoiNguon: bỏ khúc hỏng/rỗng, kẹp vào [tu, den], sắp, gộp khúc chồng, làm tròn ms',
    js(donDep) === js({ tu: 0, den: 10, vung: [[0, 1], [4, 7], [8, 8.9], [9, 10]] }),
    js(donDep),
  );
  check('docVungLoiNguon(bản lành) = chính nó (đọc lại không trôi)', js(vl.docVungLoiNguon(v20)) === js(v20));

  const loi = rc.gomLoi([
    { tu: 0, den: 5, vung: [[1, 2]] },
    { tu: 4, den: 9, vung: [[1.8, 3], [6, 8]] },
  ]);
  check(
    'gomLoi: hai lượt nghe chồng nhau ⇒ HỢP đoạn đã nghe và hợp vùng lời (khúc ngoài đoạn của nó bị kẹp)',
    js(loi) === js({ daNghe: [{ tu: 0, den: 9 }], vung: [{ tu: 1, den: 2 }, { tu: 6, den: 8 }] }),
    js(loi),
  );
  check('gomLoi: không bản ghi / bản ghi hỏng ⇒ null', rc.gomLoi([]) === null && rc.gomLoi([{ tu: 3, den: 3, vung: [] }]) === null);
  const L = rc.gomLoi([{ tu: 0, den: 10, vung: [[2, 5]] }])!;
  const bang3 = [rc.trongLoiTai(L, 3.5), rc.trongLoiTai(L, 1), rc.trongLoiTai(L, 2.05), rc.trongLoiTai(L, 4.95), rc.trongLoiTai(L, 12)];
  check(
    `trongLoiTai BA trạng thái: lõi lời ⇒ true · lặng ⇒ false · sát mép (≤ ${rc.BIEN_LOI_GIAY} s) ⇒ false · ngoài đoạn đã nghe ⇒ undefined`,
    js(bang3) === js([true, false, false, false, undefined]),
    js(bang3),
  );

  const G0: GoiYCat = { cat: [{ t: 2, diem: 9 }, { t: 7, diem: 8 }], den: [{ tu: 3, den: 4 }], dauDen: 0, duoiDen: null, hetGiay: 12, soKhung: 300 };
  const G0chup = js(G0);
  check('ganVungLoi IDENTITY: không lời (null · undefined · daNghe rỗng) ⇒ CHÍNH object vào', rc.ganVungLoi(G0, null) === G0 && rc.ganVungLoi(G0, undefined) === G0 && rc.ganVungLoi(G0, { daNghe: [], vung: [] }) === G0);
  const L2 = rc.gomLoi([{ tu: 0, den: 8, vung: [[6, 7.5]] }])!;
  const G1 = rc.ganVungLoi(G0, L2);
  check(
    'ganVungLoi: 7 s giữa lời ⇒ trongLoi:true · 2 s lặng ⇒ false · `loi` gắn kèm · object vào KHÔNG bị sửa',
    js(G1.cat) === js([{ t: 2, diem: 9, trongLoi: false }, { t: 7, diem: 8, trongLoi: true }]) && G1.loi === L2 && js(G0) === G0chup,
    js(G1.cat),
  );
  const L3 = rc.gomLoi([{ tu: 5, den: 8, vung: [] }])!;
  check('ganVungLoi gắn lại tính TỪ ĐẦU (cờ cũ không dính): 2 s ngoài đoạn đã nghe ⇒ vắng cờ', js(rc.ganVungLoi(G1, L3).cat) === js([{ t: 2, diem: 9 }, { t: 7, diem: 8, trongLoi: false }]));
  check(
    'mocCanChe(canh): chưa gắn lời ⇒ đúng mepGoiY (đường cũ) · có lời ⇒ bỏ 7 s, GIỮ mép đen 3 · 4',
    js(rc.mocCanChe(G0, 'canh')) === js(rc.mepGoiY(G0)) && js(rc.mocCanChe(G1, 'canh')) === js([2, 3, 4]),
    js(rc.mocCanChe(G1, 'canh')),
  );
  check('mocCanChe(dauDuoi) và vungDenCanBo không đổi khi có lời', js(rc.mocCanChe(G1, 'dauDuoi')) === js(rc.mocCanChe(G0, 'dauDuoi')) && js(rc.vungDenCanBo(G1, 'canh')) === js(rc.vungDenCanBo(G0, 'canh')));
  check('mepGoiY (thước · nam châm · highlight) vẫn có mốc giữa lời — đánh dấu, không giấu', js(rc.mepGoiY(G1)) === js(rc.mepGoiY(G0)));

  /* ══════════════════════════════════════════════════════════════════════════════════════
   * B · LƯỢT NGHE TRẢ VÙNG LỜI
   * ══════════════════════════════════════════════════════════════════════════════════════ */
  console.log('B · ngheRaChuChiTiet trả vungLoi (IPC giả, stderr whisper-cli thật)');
  const A3 = docLoi('viet3-A.srt');
  let canh: CanhNghe = { srtVad: docLoi('viet3-B.srt'), srtKhongVad: A3, stderrVad: errViet3 };
  const so = caiIpcNgheGia(win, () => canh);
  const yeuCau = {
    taskId: 'loi-gate',
    inputPath: '/nguon/viet3.mp4',
    startSec: 20,
    endSec: 32,
    modelPath: '/kho/ggml-large-v3-turbo-q5_0.bin',
    vadModelPath: '/res/whisper/ggml-silero-v6.2.0.bin',
  };
  const soLuotModel = () => so.filter((g) => g.cmd === 'nghe_ra_chu').length;
  const kq = await ngheRaChuChiTiet(yeuCau);
  check('đường lọc vùng lời ⇒ kq.vungLoi = vùng lời GIỜ NGUỒN của chính lượt VAD-riêng', kq.locVungLoi === true && js(kq.vungLoi) === js(v20), js(kq.vungLoi));
  check('KHÔNG thêm lượt model: vẫn đúng 2 lượt whisper-cli (VAD-riêng + nghe) như trước W02', soLuotModel() === 2, `${soLuotModel()}`);
  so.length = 0;
  canh = { srtVad: '', srtKhongVad: docLoi('im-lang-A.srt'), stderrVad: docLoi('im-lang-vad.err') };
  const kqI = await ngheRaChuChiTiet(yeuCau);
  check('VAD nói «không có lời» ⇒ vungLoi `vung: []` (1 lượt model, không giải mã)', js(kqI.vungLoi) === js({ tu: 20, den: 32, vung: [] }) && soLuotModel() === 1, js(kqI.vungLoi));
  so.length = 0;
  canh = { srtVad: '', srtKhongVad: A3, stderrVad: '', vadHong: true };
  const kqH = await ngheRaChuChiTiet(yeuCau);
  canh = { srtVad: docLoi('viet3-B.srt'), srtKhongVad: A3, stderrVad: 'whisper_print_timings: total time = 9 ms\n' };
  const kqK = await ngheRaChuChiTiet(yeuCau);
  canh = { srtVad: '', srtKhongVad: A3, stderrVad: errViet3 };
  const kqT = await ngheRaChuChiTiet({ ...yeuCau, vadModelPath: null });
  check(
    'không có bảng VAD (VAD hỏng · whisper-cli không in bảng · VAD tắt) ⇒ KHÔNG có khoá vungLoi',
    ![kqH, kqK, kqT].some((k) => 'vungLoi' in k) && kqH.cues.length > 0 && kqT.cues.length > 0,
  );

  /* ══════════════════════════════════════════════════════════════════════════════════════
   * C · ĐẦU-CUỐI: panel thật → băng → gợi ý cắt
   * ══════════════════════════════════════════════════════════════════════════════════════ */
  console.log('C · đầu-cuối: «Transcribe speech» (PhuDeInspector thật) → băng mang vungLoi → «Chẻ theo cảnh» né lời');
  const DUONG = '/Volumes/THE/canh.mp4';
  const NGUON: SourceEntry[] = [
    { id: 'n1', ref: { path: DUONG, name: 'canh.mp4', sizeBytes: 1 }, probe: { durationSec: 9.52 } as SourceEntry['probe'], url: null },
    { id: 'n2', ref: { path: '/Volumes/THE/khac.mp4', name: 'khac.mp4', sizeBytes: 1 }, probe: { durationSec: 20 } as SourceEntry['probe'], url: null },
  ];
  const clip = (them: Partial<VideoSegment> = {}): VideoSegment =>
    ({
      id: 'c1', startTime: 0, endTime: 9.52, timelineStart: 0, tag: 'c1', sourceId: 'n1', isRetained: true,
      color: '#7a5af8', cutMode: null, overlayIds: [], musicIds: [], ...them,
    }) as VideoSegment;
  const gieo = (segs: VideoSegment[]) => {
    useStore.getState().clearAll();
    useStore.setState({ sources: NGUON, segments: segs, selectedSegmentId: segs[0]?.id ?? null, undoStack: [], redoStack: [], currentTime: 0 });
  };
  const BANG = new Map([[DUONG, CANH]]);
  check('ranh cảnh thật canh.json: đúng MỘT cắt ở 7,0 s + đen [3,4) và [9, hết)', CANH.cat.length === 1 && Math.abs(CANH.cat[0].t - 7) < 0.05 && CANH.den.length === 2);

  gieo([clip()]);
  canh = { srtVad: docLoi('viet3-B.srt'), srtKhongVad: A3, stderrVad: errViet3 };
  const ipcNghe = win.__TAURI_INTERNALS__.invoke;
  win.__TAURI_INTERNALS__.invoke = async (cmd: string, args: Record<string, unknown> = {}) =>
    cmd === 'whisper_status' ? { co_bo_nghe: true, duong_bo_nghe: '/bin/whisper-cli', kho_model: '/kho', model_co: [[MODEL_NGHE.ten, 1]] } : ipcNghe(cmd, args);
  so.length = 0;
  const host = win.document.createElement('div');
  win.document.body.appendChild(host);
  const root = createRoot(host);
  await act(async () => {
    root.render(React.createElement(PhuDeInspector));
    await cho();
  });
  const nutNghe = host.querySelector('[data-testid="nghe-ra-chu"]') as HTMLButtonElement | null;
  check('panel thật có nút «Transcribe speech», bật (bộ nghe có model)', !!nutNghe && !nutNghe.disabled, `${String(!!nutNghe)} · disabled=${String(nutNghe?.disabled)}`);
  await act(async () => {
    nutNghe?.click();
    await cho(40);
  });
  const bangSauNghe = useStore.getState().segments[0]?.subtitles;
  const vungMong = vl.vungLoiNguonTuLuotNghe(vungViet3, 0, 9.52);
  check(
    'sau lượt nghe: băng của clip mang cue VÀ vungLoi giờ nguồn của chính lượt ấy (2 lượt model, không thêm)',
    (bangSauNghe?.cues.length ?? 0) > 0 && js(bangSauNghe?.vungLoi) === js(vungMong) && soLuotModel() === 2,
    `${bangSauNghe?.cues.length} cue · ${js(bangSauNghe?.vungLoi)} · ${soLuotModel()} lượt`,
  );
  /* Soát cửa ghi băng (review 25/09): «Use project default» từng dựng lại băng từ BA trường kể tên
     (cues · tenRieng · ngonNgu) ⇒ vungLoi rụng im lặng. Nút thật, băng thật: đặt một kiểu riêng rồi bấm. */
  await act(async () => {
    const s0 = useStore.getState().segments[0];
    useStore.getState().updateSegment(s0.id, { subtitles: { ...s0.subtitles!, kieu: { fontSize: 40 } } });
    await cho();
  });
  const nhanMacDinh = ['Use project default', VI_MANH_CUT['Use project default']];
  const nutMacDinh = ([...host.querySelectorAll('button')] as HTMLButtonElement[]).find((b) =>
    nhanMacDinh.includes((b.textContent ?? '').trim()),
  );
  check('panel thật có nút «Use project default», bật khi clip có kiểu riêng', !!nutMacDinh && !nutMacDinh.disabled);
  await act(async () => {
    nutMacDinh?.click();
    await cho();
  });
  const bangSauMacDinh = useStore.getState().segments[0]?.subtitles;
  check(
    '«Use project default» bỏ ĐÚNG kiểu riêng — cue, ngôn ngữ và vungLoi đi nguyên',
    !!bangSauMacDinh && !('kieu' in bangSauMacDinh) && js(bangSauMacDinh.cues) === js(bangSauNghe?.cues) &&
      bangSauMacDinh.ngonNgu === bangSauNghe?.ngonNgu && js(bangSauMacDinh.vungLoi) === js(vungMong),
    js(bangSauMacDinh && { ...bangSauMacDinh, cues: bangSauMacDinh.cues.length }),
  );
  await act(async () => {
    root.unmount();
  });
  host.remove();

  const truoc = useStore.getState();
  const bangLoi = goiYKemLoi(BANG, truoc.segments, truoc.sources);
  check('goiYKemLoi: có lời ⇒ bảng MỚI, cắt 7,0 mang trongLoi:true', bangLoi !== BANG && bangLoi.get(DUONG)?.cat[0].trongLoi === true, js(bangLoi.get(DUONG)?.cat));
  check('bảng gốc (của lượt quét) KHÔNG bị sửa — lời gắn lúc dùng, không lúc quét', BANG.get(DUONG) === CANH && !('trongLoi' in CANH.cat[0]) && !('loi' in CANH));
  const kqLoi = apGoiYCat('canh', BANG);
  const sau = useStore.getState();
  const manh = sau.segments.map((s) => [s.startTime, s.endTime, s.isRetained]);
  check(
    '«Chẻ theo cảnh»: chẻ 3 · 4 · 9, KHÔNG chẻ 7,0 (giữa lời) ⇒ 4 mảnh, 2 mảnh đen bỏ tick',
    sau.segments.length === 4 && js(sau.segments.map((s) => s.startTime)) === js([0, 3, 4, 9]) && js(sau.segments.map((s) => s.isRetained)) === js([true, false, true, false]),
    js(manh),
  );
  check('kết quả nói thật: {soNhat:3, soBoDen:2, soBoQuaLoi:1}', js(kqLoi) === js({ soNhat: 3, soBoDen: 2, soBoQuaLoi: 1 }), js(kqLoi));
  check('MỘT bước hoàn tác', sau.undoStack.length === truoc.undoStack.length + 1, `${truoc.undoStack.length} → ${sau.undoStack.length}`);
  useStore.getState().undo();
  const ve = useStore.getState().segments;
  check('⌘Z ⇒ về đúng clip cũ, băng + vungLoi còn nguyên', ve.length === 1 && js(ve[0].subtitles?.vungLoi) === js(vungMong));
  useGoiYCat.getState().ghiKetQua(BANG);
  const namCham = mocGoiYTrenTimeline(useGoiYCat.getState().theoDuong, ve, NGUON);
  check('nam châm vẫn có mốc 7,0 (mốc giữa lời được ĐÁNH DẤU, không bị giấu)', namCham.some((m) => Math.abs(m - 7) < 0.05), js(namCham));
  useGoiYCat.getState().xoaHet();

  /* ══════════════════════════════════════════════════════════════════════════════════════
   * D · KHÔNG DỮ LIỆU = Y HỆT CŨ
   * ══════════════════════════════════════════════════════════════════════════════════════ */
  console.log('D · không dữ liệu lời ⇒ y hệt trước W02');
  const CU = js({ soNhat: 4, soBoDen: 2 });
  const chay = (segs: VideoSegment[]) => {
    gieo(segs);
    const s0 = useStore.getState();
    const bang = goiYKemLoi(BANG, s0.segments, s0.sources);
    const k = apGoiYCat('canh', BANG);
    return { bang, k: js(k), manh: js(useStore.getState().segments.filter((s) => s.sourceId === 'n1').map((s) => [s.startTime, s.endTime, s.isRetained])) };
  };
  const MANH_CU = js([[0, 3, true], [3, 4, false], [4, 7, true], [7, 9, true], [9, 9.52, false]]);
  const khong = chay([clip()]);
  check(`clip không băng phụ đề ⇒ CHÍNH bảng, kết quả ${CU} từng ký tự, 5 mảnh cũ`, khong.bang === BANG && khong.k === CU && khong.manh === MANH_CU, `${khong.k} ${khong.manh}`);
  const coBangKhongLoi = chay([clip({ subtitles: { cues: [{ batDau: 0.5, ketThuc: 2, chu: 'xin chào' }] } })]);
  check('băng phụ đề CŨ (không vungLoi — dự án trước W02) ⇒ y hệt', coBangKhongLoi.bang === BANG && coBangKhongLoi.k === CU && coBangKhongLoi.manh === MANH_CU, coBangKhongLoi.k);
  const fileKhac = chay([
    clip(),
    clip({ id: 'c2', sourceId: 'n2', startTime: 0, endTime: 20, timelineStart: 9.52, subtitles: { cues: [{ batDau: 0.5, ketThuc: 2, chu: 'x' }], vungLoi: { tu: 0, den: 20, vung: [[0, 20]] } } }),
  ]);
  check('lời của FILE KHÁC ⇒ file này y hệt (cùng tham chiếu bảng, không khoá soBoQuaLoi)', fileKhac.bang === BANG && fileKhac.k === CU && fileKhac.manh === MANH_CU, fileKhac.k);
  const doanKhac = chay([clip({ subtitles: { cues: [{ batDau: 0.5, ketThuc: 2, chu: 'x' }], vungLoi: vl.vungLoiNguonTuLuotNghe(vungViet3, 0, 5)! } })]);
  check(
    'lời chỉ biết cho [0, 5] ⇒ 7,0 là KHÔNG BIẾT, vẫn chẻ như cũ (5 mảnh); soBoQuaLoi: 0 vì có dữ liệu',
    doanKhac.manh === MANH_CU && doanKhac.k === js({ soNhat: 4, soBoDen: 2, soBoQuaLoi: 0 }),
    `${doanKhac.k} ${doanKhac.manh}`,
  );
  check('loiTheoDuong rỗng khi không clip nào có vungLoi', loiTheoDuong([clip()], NGUON).size === 0);

  /* ══════════════════════════════════════════════════════════════════════════════════════
   * E · DỰ ÁN + CON DẤU
   * ══════════════════════════════════════════════════════════════════════════════════════ */
  console.log('E · file dự án (2.7 → mới → mở lại) và con dấu');
  const cu27 = readFileSync(join(FX_CANH, 'du-an-2.7-phu-de.fastcut.json'), 'utf8');
  const doc27 = parseProjectDocument(cu27);
  const seg27 = doc27.segments.find((s) => s.subtitles);
  check(
    'dự án 2.7 (bộ ghi 2.7 sinh) mở ra: băng phụ đề nguyên, KHÔNG có khoá vungLoi',
    !!seg27 && (seg27.subtitles?.cues.length ?? 0) > 0 && !('vungLoi' in (seg27.subtitles ?? {})),
    js(seg27?.subtitles),
  );
  const cu27Raw = (JSON.parse(cu27) as { segments: Array<{ subtitles?: unknown }> }).segments.find((s) => s.subtitles)?.subtitles;
  check('băng đọc ra = băng trong file 2.7, từng ký tự', js(seg27?.subtitles) === js(cu27Raw), `${js(seg27?.subtitles)} vs ${js(cu27Raw)}`);
  useStore.getState().clearAll();
  useStore.setState({ sources: doc27.sources.map((s) => ({ id: s.id, ref: { path: s.path, name: s.name, sizeBytes: s.sizeBytes }, url: null })) as SourceEntry[], segments: doc27.segments });
  const ghiLai27 = parseProjectDocument(JSON.stringify(buildProjectDocument(useStore.getState() as never)));
  check('dự án 2.7 lưu lại bằng bản mới ⇒ vẫn không đẻ khoá vungLoi', ghiLai27.segments.every((s) => !s.subtitles || !('vungLoi' in s.subtitles)));

  gieo([clip({ subtitles: { cues: [{ batDau: 0.5, ketThuc: 2, chu: 'xin chào' }], ngonNgu: 'vi', vungLoi: vungMong! } })]);
  const luu = JSON.stringify(buildProjectDocument(useStore.getState() as never));
  const moLai = parseProjectDocument(luu);
  check('lưu → mở lại: vungLoi đi qua file dự án nguyên vẹn', js(moLai.segments[0].subtitles?.vungLoi) === js(vungMong), js(moLai.segments[0].subtitles?.vungLoi));
  useStore.getState().clearAll();
  useStore.setState({ sources: NGUON, segments: moLai.segments, undoStack: [], redoStack: [] });
  const kqMoLai = apGoiYCat('canh', BANG);
  check('sau «khởi động lại» (mở lại từ file): «Chẻ theo cảnh» vẫn né lời — soBoQuaLoi:1, không lượt model nào', js(kqMoLai) === js({ soNhat: 3, soBoDen: 2, soBoQuaLoi: 1 }), js(kqMoLai));
  const hong = parseProjectDocument(
    JSON.stringify({
      ...JSON.parse(luu),
      segments: [{ ...JSON.parse(luu).segments[0], subtitles: { cues: [{ batDau: 0, ketThuc: 1, chu: 'a' }], vungLoi: { tu: 'x', den: 5, vung: [[1, 2]] } } }],
    }),
  );
  check('vungLoi hỏng trong file sửa tay ⇒ bỏ trường, giữ băng, không ném', js(hong.segments[0].subtitles) === js({ cues: [{ batDau: 0, ketThuc: 1, chu: 'a' }] }), js(hong.segments[0].subtitles));

  const bangKhong = { cues: [{ batDau: 0.5, ketThuc: 2, chu: 'xin chào' }] };
  const bangCo = { ...bangKhong, vungLoi: vungMong! };
  check('digestPhuDe (ô 13 con dấu) KHÔNG đổi khi băng có vungLoi', digestPhuDe(bangKhong) === digestPhuDe(bangCo) && digestPhuDe(bangKhong) !== '');
  const dau = (s: VideoSegment) => segmentFingerprint(s, undefined, addInsDigestOf(s, { overlays: new Set(), music: new Set() }, [], []), DEFAULT_RENDER_SETTINGS);
  check('segmentFingerprint của clip KHÔNG đổi khi băng có vungLoi (không clip nào stale oan)', dau(clip({ subtitles: bangKhong })) === dau(clip({ subtitles: bangCo })));
  check('đối chứng: đổi CHỮ của cue thì con dấu đổi (phép trên không so hai hằng)', dau(clip({ subtitles: bangKhong })) !== dau(clip({ subtitles: { cues: [{ batDau: 0.5, ketThuc: 2, chu: 'khác' }] } })));

  /* ══════════════════════════════════════════════════════════════════════════════════════
   * F · ĐỐI CHỨNG
   * ══════════════════════════════════════════════════════════════════════════════════════ */
  console.log('F · đối chứng');
  const goLoi = chay([clip({ subtitles: { cues: [{ batDau: 0.5, ketThuc: 2, chu: 'x' }] } })]);
  const coLoi = chay([clip({ subtitles: { cues: [{ batDau: 0.5, ketThuc: 2, chu: 'x' }], vungLoi: vungMong! } })]);
  check('cùng clip, cùng ranh cảnh: gỡ vungLoi ⇒ 7,0 bị chẻ (5 mảnh); gắn lại ⇒ không (4 mảnh)', goLoi.manh === MANH_CU && coLoi.manh !== MANH_CU && coLoi.k.includes('"soBoQuaLoi":1'));
  const Lmep = rc.gomLoi([{ tu: 0, den: 10, vung: [[2, 5]] }])!;
  check(`biên có việc: cắt ở 4,95 s (cách mép 0,05 s) ⇒ biên ${rc.BIEN_LOI_GIAY} s nói «không giữa lời», biên 0 nói «giữa lời»`, rc.trongLoiTai(Lmep, 4.95) === false && rc.trongLoiTai(Lmep, 4.95, 0) === true);

  useStore.getState().clearAll();
  console.log(`\n${failed === 0 ? '✓' : '✗'} check:cut:quetcanh:loi — ${passed} đạt, ${failed} trượt`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
