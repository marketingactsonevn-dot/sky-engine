/**
 * W02 · HM-AI-26 + HM-AI-03 — VAD LỌC THEO VÙNG LỜI, KHÔNG CẮT TIẾNG. Gate `check:cut:phude:vad`.
 *
 * Hợp đồng (core/vungLoi.ts + `ngheRaChuChiTiet`):
 *   · MỘT chỗ đọc dòng `vad_segment_info` của whisper.cpp (`docKhucVad`) — `docBangVad` (mốc từ khi lượt nghe CẮT
 *     tiếng) và `docVungLoi` (vùng lời, giờ NGUỒN) cùng đọc qua nó;
 *   · lượt VAD-riêng (`--vad … -d 1`) → vùng lời; lượt nghe TRỌN băng không `--vad` → cue; `locTheoVungLoi` chỉ BỎ
 *     cue: mốc cue giữ lại = mốc lượt không VAD, 0 ms; không cắt im lặng rồi gọi đồng hồ đã cắt là giờ nguồn;
 *   · mốc từng từ lấy từ token của CHÍNH lượt nghe không VAD — không đổi giờ qua bảng VAD, không suy từ vùng lời;
 *   · mọi lượt sau chặng đầu mang `tiepNoi: true` (Huỷ đi qua R08 — `check:cut:phude:huy`).
 *
 * Data: `fixtures/phude-vung-loi/<tape>-{A,B}.srt` + `-vad.err` — CAPTURED from the app's whisper-cli v1.9.3 + turbo
 * q5_0: A = transcription WITHOUT `--vad`, B = WITH `--vad` (the pre-W02 audio-cut path), vad.err = stderr of the
 * VAD-only run. The real tapes' text is hashed.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { moMoiTruong } from './dom-that';
import { caiIpcNgheGia, type CanhNghe } from './ipcNgheGia';
import { docSrt, locAoGiac, type CuePhuDe } from '../../src/cut/services/phuDeService';
import { docKhucVad, docVungLoi, locTheoVungLoi, DEM_VUNG_LOI } from '../../src/cut/core/vungLoi';
import { docBangVad, docMocTuJson } from '../../src/cut/core/phuDeTheoTu';

const HERE = dirname(fileURLToPath(import.meta.url));
const FX = join(HERE, 'fixtures', 'phude-vung-loi');
const doc = (ten: string): string => readFileSync(join(FX, ten), 'utf8');

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail = ''): void => {
  if (ok) {
    passed += 1;
    console.log(`  ✓ ${name}${detail ? ` — ${detail}` : ''}`);
  } else {
    failed += 1;
    console.log(`  ✗ ${name}${detail ? ` — ${detail}` : ''}`);
  }
};

/** Bản `docBangVad` TRƯỚC W02 (đọc regex tại chỗ) — đối chiếu: đổi sang `docKhucVad` không được đổi một điểm nào. */
function docBangVadCu(stderr: string): Array<{ xuLy: number; goc: number }> {
  const re = /vad_segment_info: orig_start: ([\d.]+), orig_end: ([\d.]+), vad_start: ([\d.]+), vad_end: ([\d.]+)/g;
  const theoVad = new Map<number, [number, number, number, number]>();
  for (let m = re.exec(stderr); m; m = re.exec(stderr)) {
    const k = [m[1], m[2], m[3], m[4]].map((x) => Math.round(Number(x) * 100)) as [number, number, number, number];
    theoVad.set(k[2], k);
  }
  const khuc = [...theoVad.values()].sort((x, y) => x[2] - y[2]);
  const diem: Array<{ xuLy: number; goc: number }> = [];
  khuc.forEach(([oS, oE, vS, vE], i) => {
    diem.push({ xuLy: vS, goc: oS }, { xuLy: vE, goc: oE });
    const ke = khuc[i + 1];
    if (ke) diem.push({ xuLy: ke[2] - 10, goc: oE }, { xuLy: ke[2], goc: ke[0] });
  });
  diem.sort((x, y) => x.xuLy - y.xuLy);
  return diem.filter((d, i) => i === 0 || d.xuLy !== diem[i - 1].xuLy);
}

const BANG_LOI = ['viet3', 'noi-chuyen-vi', 'hoi-thao-en'];
const BANG_HAT = 'hat-tieng-anh';
const BANG_KHONG_LOI = ['nhac-gia', 'im-lang', 'recap-yep'];
const TAT_CA = [...BANG_LOI, BANG_HAT, ...BANG_KHONG_LOI];
const mocKey = (c: CuePhuDe) => `${Math.round(c.batDau * 1000)}-${Math.round(c.ketThuc * 1000)}`;
/** Cue của `b` phủ trung điểm ≥ 2 cue của `a` = một cue GỘP hai câu. */
const soGop = (a: CuePhuDe[], b: CuePhuDe[]) =>
  b.filter((x) => a.filter((y) => (y.batDau + y.ketThuc) / 2 >= x.batDau && (y.batDau + y.ketThuc) / 2 <= x.ketThuc).length >= 2)
    .length;

async function main(): Promise<void> {
  console.log('\n═══ W02 · VAD LỌC THEO VÙNG LỜI (HM-AI-03) + MỘT CHỖ ĐỌC BẢNG VAD (HM-AI-26)\n');

  /* ── 1 · Bộ đọc bảng VAD ─────────────────────────────────────────────────────────────────── */
  const errViet3 = doc('viet3-vad.err');
  const v3 = docVungLoi(errViet3);
  check(
    'docVungLoi: dòng `vad_segment_info` là GIÂY giờ nguồn (viet3: 0,03–3,20 · 5,31–7,36 · 9,47–11,29)',
    JSON.stringify(v3) === JSON.stringify([[0.03, 3.2], [5.31, 7.36], [9.47, 11.29]]),
    JSON.stringify(v3),
  );
  check(
    'docKhucVad: bảng lặp (Rust nối đủ bảng + đuôi stderr có thể chứa lại) ⇒ mỗi khúc một lần',
    docKhucVad(errViet3 + errViet3).length === 3,
  );
  check('docVungLoi: «Final speech segments after filtering: 0» ⇒ [] (VAD nói thật: không có lời)', JSON.stringify(docVungLoi(doc('im-lang-vad.err'))) === '[]');
  check('docVungLoi: không có dòng VAD nào ⇒ null (KHÔNG biết — không được hiểu là «không có lời»)', docVungLoi('whisper_print_timings: total') === null);
  const lech = TAT_CA.filter((t) => JSON.stringify(docBangVad(doc(`${t}-vad.err`))) !== JSON.stringify(docBangVadCu(doc(`${t}-vad.err`))));
  check(`docBangVad qua docKhucVad = bản đọc cũ, từng điểm, trên ${TAT_CA.length} bảng VAD thật`, lech.length === 0, lech.join(', '));

  /* ── 2 · Lọc theo vùng lời trên băng chụp thật ───────────────────────────────────────────── */
  let tongGiu = 0;
  let mocLech = 0;
  for (const ten of TAT_CA) {
    const A = docSrt(doc(`${ten}-A.srt`));
    const vung = docVungLoi(doc(`${ten}-vad.err`)) ?? [];
    const { giu, bo } = locTheoVungLoi(A, vung);
    tongGiu += giu.length;
    const khoaA = new Set(A.map((c) => `${mocKey(c)}|${c.chu}`));
    mocLech += giu.filter((c) => !khoaA.has(`${mocKey(c)}|${c.chu}`)).length;
    const dungThuTu = giu.every((c, i) => i === 0 || A.indexOf(c) > A.indexOf(giu[i - 1]));
    check(`[${ten}] lớp vùng lời chỉ BỎ: giữ ${giu.length}/${A.length}, bỏ ${bo.length}; cue giữ là CHÍNH cue lượt không VAD, đúng thứ tự`, giu.length + bo.length === A.length && giu.every((c) => A.includes(c)) && dungThuTu);
  }
  check(`mốc cue giữ lại lệch 0 ms so với lượt không VAD (${tongGiu} cue, 7 băng)`, mocLech === 0 && tongGiu > 0, `${mocLech} cue lệch`);

  for (const ten of BANG_LOI) {
    const A = docSrt(doc(`${ten}-A.srt`));
    const B = locAoGiac(docSrt(doc(`${ten}-B.srt`))).cues;
    const C = locAoGiac(locTheoVungLoi(A, docVungLoi(doc(`${ten}-vad.err`)) ?? []).giu).cues;
    /* «Gộp» đo so với CHÍNH lượt không VAD: whisper đôi khi tự ra một cue phủ hai câu (hoi-thao-en: 1) — lớp lọc chỉ
       bỏ nên không thể gộp THÊM; đường cắt tiếng cũ thì gộp vì whisper nghe tiếng đã ghép. */
    check(
      `[${ten}] đường mới không gộp thêm câu nào (${soGop(A, C)} = lượt không VAD ${soGop(A, A)}) — đường cắt tiếng cũ ${soGop(A, B)}; số dòng ${C.length} (cũ ${B.length})`,
      soGop(A, C) <= soGop(A, A) && C.length >= B.length,
    );
  }
  {
    const A = docSrt(doc(`${BANG_HAT}-A.srt`));
    const B = locAoGiac(docSrt(doc(`${BANG_HAT}-B.srt`))).cues;
    const C = locAoGiac(locTheoVungLoi(A, docVungLoi(doc(`${BANG_HAT}-vad.err`)) ?? []).giu).cues;
    check(`[${BANG_HAT}] băng hát có nhạc: đường mới giữ ${C.length} dòng lời — đường cắt tiếng cũ còn ${B.length}`, C.length > B.length);
  }
  for (const ten of BANG_KHONG_LOI) {
    const A = docSrt(doc(`${ten}-A.srt`));
    const vung = docVungLoi(doc(`${ten}-vad.err`)) ?? [];
    const { giu } = locTheoVungLoi(A, vung);
    const cuoi = locAoGiac(giu).cues;
    /* ĐỐI CHỨNG DƯƠNG của lớp vùng lời: không lọc thì lượt không VAD mang cue bịa vào (A ≥ 4 cue trên mỗi băng). */
    check(
      `[${ten}] không lời: 0 cue sau cả hai lớp (như đường cũ); lớp vùng lời một mình đã bỏ ${A.length - giu.length}/${A.length} cue bịa của lượt không VAD`,
      cuoi.length === 0 && A.length >= 4 && giu.length * 3 <= A.length,
    );
  }
  check(`đệm vùng lời giữ nguyên số đo 24/09 (${DEM_VUNG_LOI} s)`, DEM_VUNG_LOI === 0.3);

  /* ── 3 · Đường gọi thật của `ngheRaChuChiTiet` (IPC giả mang stderr/SRT đã chụp) ───────── */
  const { win } = moMoiTruong();
  const { ngheRaChuChiTiet } = await import('../../src/cut/engine/native');
  const A3 = doc('viet3-A.srt');
  /* JSON `-ojf` nhỏ cho mốc từng từ: t_dtw (centi-giây) là giờ của lượt nghe KHÔNG VAD = giờ nguồn. */
  const json = JSON.stringify({
    transcription: [
      { offsets: { from: 5320, to: 7240 }, text: ' Cô dâu là Nguyễn Thị Hồng Ánh.', tokens: [
        { text: ' Cô', t_dtw: 545 }, { text: ' dâu', t_dtw: 575 }, { text: ' là', t_dtw: 600 }, { text: ' Nguyễn', t_dtw: 625 },
        { text: ' Thị', t_dtw: 650 }, { text: ' Hồng', t_dtw: 675 }, { text: ' Ánh.', t_dtw: 700 },
      ] },
    ],
  });
  let canh: CanhNghe = { srtVad: doc('viet3-B.srt'), srtKhongVad: A3, stderrVad: errViet3, jsonKhongVad: json, jsonVad: json };
  const so = caiIpcNgheGia(win, () => canh);
  const yeuCau = {
    taskId: 'vad-gate',
    inputPath: '/nguon/viet3.mp4',
    startSec: 0,
    endSec: 12,
    modelPath: '/kho/ggml-large-v3-turbo-q5_0.bin',
    vadModelPath: '/res/whisper/ggml-silero-v6.2.0.bin',
    mocTu: true,
  };
  const lenhNghe = () => so.filter((g) => g.cmd === 'nghe_ra_chu').map((g) => g.args.args as string[]);

  const kq = await ngheRaChuChiTiet(yeuCau);
  const nghe = lenhNghe();
  check(
    'mặc định: lượt VAD-riêng (`--vad … -d 1`, không ghi file) rồi lượt nghe KHÔNG `--vad` — không cắt tiếng',
    nghe.length === 2 && nghe[0].includes('--vad') && nghe[0].includes('-d') && !nghe[0].includes('-osrt') && !nghe[1].includes('--vad'),
    nghe.map((a) => (a.includes('--vad') ? 'vad-rieng' : 'nghe')).join(' → '),
  );
  const ketQuaMong = locAoGiac(locTheoVungLoi(docSrt(A3), v3 ?? []).giu).cues;
  check(
    'cue ra = cue lượt không VAD sau lọc vùng lời — mốc giờ NGUỒN từng ms; locVungLoi · dungVad báo đúng',
    JSON.stringify(kq.cues.map(mocKey)) === JSON.stringify(ketQuaMong.map(mocKey)) && kq.locVungLoi === true && kq.dungVad === true && kq.soCueNgoaiLoi === 0,
    kq.cues.map(mocKey).join(' '),
  );
  const cueTu = kq.cues.find((c) => Math.round(c.batDau * 1000) === 5320);
  const tuNguon = docMocTuJson(json, null)({ batDau: 5.32 }) ?? [];
  const tuDoiGio = docMocTuJson(json, docBangVad(errViet3))({ batDau: 5.32 }) ?? [];
  check(
    'mốc từng từ lấy từ token của lượt không VAD, KHÔNG đổi giờ qua bảng VAD (khác hẳn bản đổi giờ)',
    !!cueTu?.tu && JSON.stringify(cueTu.tu) === JSON.stringify(tuNguon) && JSON.stringify(tuNguon) !== JSON.stringify(tuDoiGio) &&
      cueTu.tu.every((w) => w.batDau >= cueTu.batDau - 0.2 && w.batDau <= cueTu.ketThuc),
    `${cueTu?.tu?.map((w) => w.batDau).join(' ')} · nếu đổi giờ: ${tuDoiGio.map((w) => w.batDau).join(' ')}`,
  );
  const chang = so.filter((g) => ['run_cut', 'do_am_luong', 'nghe_ra_chu'].includes(g.cmd));
  check(
    'Huỷ đi qua R08: chặng đầu (`run_cut`) là chặng mở, mọi chặng sau mang `tiepNoi: true`',
    chang[0]?.cmd === 'run_cut' && chang[0].args.tiepNoi === undefined && chang.slice(1).every((g) => g.args.tiepNoi === true),
    chang.map((g) => `${g.cmd}${g.args.tiepNoi ? '+' : ''}`).join(' → '),
  );

  /* Băng có tiếng ồn ngoài vùng lời: cue bịa của lượt không VAD bị lớp vùng lời bỏ, đếm ra `soCueNgoaiLoi`. */
  so.length = 0;
  canh = { srtVad: doc('noi-chuyen-vi-B.srt'), srtKhongVad: doc('noi-chuyen-vi-A.srt'), stderrVad: doc('noi-chuyen-vi-vad.err') };
  const kqN = await ngheRaChuChiTiet({ ...yeuCau, mocTu: false });
  const vN = docVungLoi(doc('noi-chuyen-vi-vad.err')) ?? [];
  const boN = locTheoVungLoi(docSrt(doc('noi-chuyen-vi-A.srt')), vN).bo.length;
  check(`[noi-chuyen-vi] soCueNgoaiLoi = số cue lớp vùng lời bỏ (${boN})`, kqN.soCueNgoaiLoi === boN && boN > 0, `${kqN.soCueNgoaiLoi}`);

  /* VAD nói không có lời ⇒ 0 cue, KHÔNG giải mã. */
  so.length = 0;
  canh = { srtVad: '', srtKhongVad: doc('im-lang-A.srt'), stderrVad: doc('im-lang-vad.err') };
  const kqI = await ngheRaChuChiTiet(yeuCau);
  check(
    '[im-lang] vùng lời rỗng ⇒ 0 cue, khongCoLoiNoi, không có lượt giải mã nào sau lượt VAD-riêng',
    kqI.cues.length === 0 && kqI.khongCoLoiNoi && lenhNghe().length === 1 && !so.some((g) => g.cmd === 'read_text_file'),
  );

  /* VAD-riêng hỏng (thiếu model) ⇒ nghe không VAD, nói thật dungVad:false — không thử thêm lượt `--vad` hỏng nữa. */
  so.length = 0;
  canh = { srtVad: '', srtKhongVad: A3, stderrVad: '', vadHong: true };
  const kqH = await ngheRaChuChiTiet(yeuCau);
  check(
    'VAD-riêng hỏng ⇒ một lượt nghe không `--vad`, dungVad:false, locVungLoi:false, cue vẫn ra',
    lenhNghe().length === 2 && !lenhNghe()[1].includes('--vad') && kqH.dungVad === false && kqH.locVungLoi === false && kqH.cues.length === 3,
  );

  /* VAD-riêng chạy mà không in bảng (bản whisper-cli khác) ⇒ đường cắt tiếng cũ, mốc từ đổi giờ qua bảng của lượt ấy. */
  so.length = 0;
  canh = { srtVad: doc('viet3-B.srt'), srtKhongVad: A3, stderrVad: 'whisper_print_timings: total time = 9 ms\n' };
  const kqK = await ngheRaChuChiTiet(yeuCau);
  check(
    'VAD-riêng không in bảng ⇒ lùi về lượt nghe `--vad` (đường cũ), locVungLoi:false',
    lenhNghe().length === 2 && lenhNghe()[1].includes('--vad') && kqK.dungVad === true && kqK.locVungLoi === false,
  );

  /* `vadModelPath: null` = tắt VAD: không lượt VAD-riêng, không lọc. */
  so.length = 0;
  canh = { srtVad: '', srtKhongVad: A3, stderrVad: errViet3 };
  const kqT = await ngheRaChuChiTiet({ ...yeuCau, vadModelPath: null });
  check('vadModelPath:null ⇒ đúng một lượt nghe không `--vad`, không lọc vùng lời', lenhNghe().length === 1 && !lenhNghe()[0].includes('--vad') && kqT.dungVad === false && !kqT.locVungLoi);

  /* ── 4 · HM-AI-26: một tên model VAD trong app/src/cut ─────────────────────────────────────── */
  const { TEN_MODEL_VAD } = await import('../../src/cut/engine/native');
  const SRC = join(HERE, '..', '..', 'src', 'cut');
  const tep: string[] = [];
  const di = (d: string) => {
    for (const x of readdirSync(d)) {
      const p = join(d, x);
      if (statSync(p).isDirectory()) di(p);
      else if (/\.tsx?$/.test(x)) tep.push(p);
    }
  };
  di(SRC);
  const RE_TEN = /ggml-silero-v[\d.]+\.bin/g;
  const tenLa = (chu: string) => (chu.match(RE_TEN) ?? []).filter((x) => x !== TEN_MODEL_VAD);
  const sai = tep.flatMap((p) => tenLa(readFileSync(p, 'utf8')).map((x) => `${p.slice(SRC.length + 1)}: ${x}`));
  check(`chỉ một tên model VAD trong app/src/cut (${TEN_MODEL_VAD}) — ${tep.length} file`, sai.length === 0 && tep.length > 50, sai.join(', '));
  check('đối chứng dương: chú thích nhắc `ggml-silero-v5.1.2.bin` thì phép trên bắt được', tenLa('/* model ggml-silero-v5.1.2.bin */').length === 1);

  console.log(`\n${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
}

void main().catch((e) => {
  console.error(e);
  process.exit(1);
});
