/**
 * GATE `check:cut:phude:karaoke` — PHỤ ĐỀ NỔI THEO TỪNG TỪ (HM-FC-18).
 *
 * Mười khối:
 *   A · Đọc mốc từ đầu ra THẬT của whisper-cli (bản app, argv của `buildNgheArgs({ mocTu })`, 3 đoạn lời thề
 *       giọng `vi-VN` của máy — fixture `fixtures/phude-theo-tu/`): bảng đổi giờ VAD, gom token → từ, sai số so
 *       MỐC THẬT (marker `.word` của AVSpeechSynthesizer) — đặc tả đòi trung vị ≤ 150 ms.
 *   B · `mocTuCue`: khớp từ nghe ↔ từ hiện sau khi sửa chữ, chia đều theo ký tự, kẹp, trần tô, kéo ô trên lane.
 *   C · `sinhAss`: IDENTITY kiểu 'dong' (băm của cây trước mục), karaoke `\kf`, hiện dần `\t`.
 *   D · Con dấu (ô 13): 'dong' không đổi; mốc từ / kiểu / màu tô đổi file ra ⇒ đổi con dấu.
 *   E · Bộ đọc dự án: trường kiểu mở rộng + `tu` sống qua lưu → mở lại (ĐỎ trên cây trước mục — đo tay).
 *   F · Xem thử = xuất: mốc `\kf`/`\t` đọc ngược từ `.ass` ≡ `trangThaiTu` của khung xem; ngòi bút canvas.
 *   G · Argv + dây nối: `-dtw large.v3.turbo -nfa` chỉ khi bật; native/Rust giữ bảng VAD.
 *   H · ĐỐT THẬT bằng ffmpeg sidecar (libass): màu vùng chữ tại 5 mốc đúng trạng thái (bỏ qua nếu thiếu sidecar).
 *   J · Panel thật (jsdom, tiếng Việt): công tắc «Mốc từng từ», ô «Cách chữ hiện», câu thiếu mốc.
 *   I · Đo (không chấm).
 *
 * POSITIVE CONTROLS inside the gate: A reruns WITHOUT the VAD time shift (must be off by > 500 ms) and with the old
 * token timestamps (`offsets.from`, must be off by > 150 ms); B runs POSITION-based assignment (must be wrong after
 * one word is edited); F compares the pen with a ctx that lacks `clip` (must fall back to drawing the whole line).
 * Manual breakage checks: removing `docKieuMoRong` ⇒ E red; removing the VAD time shift ⇒ A red; swapping
 * Primary/Secondary ⇒ C + H red.
 */
import { moMoiTruong, bamTrai } from './dom-that';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const { win } = moMoiTruong();

let passed = 0;
let failed = 0;
const check = (ten: string, ok: boolean, chiTiet = ''): void => {
  if (ok) { passed += 1; console.log(`  ✓ ${ten}`); }
  else { failed += 1; console.log(`  ✗ ${ten}${chiTiet ? ` — ${chiTiet}` : ''}`); }
};
const HERE = fileURLToPath(new URL('.', import.meta.url));
const APP = join(HERE, '..', '..');
const FIX = join(HERE, 'fixtures', 'phude-theo-tu');
const FFMPEG = join(APP, 'src-tauri', 'binaries', 'ffmpeg-aarch64-apple-darwin');
const doc = (...p: string[]) => readFileSync(join(APP, ...p), 'utf8');
const bam16 = (s: string) => createHash('sha256').update(s).digest('hex').slice(0, 16);
const trungVi = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : NaN; };

/**
 * OUTPUT HASHES OF THE TREE BEFORE THIS ITEM (after HM-FC-20), captured by running the cases below on the old code
 * before any edit. The default 'dong' style must reproduce them exactly: `.ass` byte-identical, stamp
 * character-identical, listen argv byte-identical when word timing is off.
 * RE-PINNED: the boxed-outline two-layer ASS fix (`k3v2`: Layer 0 box + Layer 1 outlined text when `box && strokeWidth > 0`)
 * intentionally changed the `.ass` and stamp of boxed styles with outlines (`day`, `hop`); unboxed styles keep their original hashes.
 */
const BAM_CU: Record<string, string> = {
  'ass/vang/vang': '8469fca6b8897512', 'ass/vang/ngang': '8469fca6b8897512', 'ass/vang/doc': '74d4007cdbcf9f13',
  'ass/co/vang': '183665c14da9285a', 'ass/co/ngang': '183665c14da9285a', 'ass/co/doc': 'd8e3f1ca745ffe87',
  'ass/day/vang': '37e8ad1ded1fb5ea', 'ass/day/ngang': '37e8ad1ded1fb5ea', 'ass/day/doc': 'c8ac7566179542b9',
  'ass/hop/vang': '6e7a1cfd3dc41d43', 'ass/hop/ngang': '6e7a1cfd3dc41d43', 'ass/hop/doc': '3a38d81b83ff5d8e',
  'dau/vang/vang': '3c373cc11eca81ca', 'dau/vang/co': '61ebd8b7890a5f6c', 'dau/co/vang': '9f56c7ca44db0b69',
  'dau/co/co': 'e76ace424d6a8861', 'dau/day/vang': 'be559293a75c6580', 'dau/day/co': 'be559293a75c6580',
  'dau/hop/vang': 'e9d4ef7ec7533d59', 'dau/hop/co': '21e795fb08fec13d', 'dau/rong': 'cbe5cfdf7c2118a9',
  'nghe/0': '8908befc2601c89b', 'nghe/1': '92dbb666846cd194',
};

async function main(): Promise<void> {
  const React = await import('react');
  const { act } = await import('react');
  const { createRoot } = await import('react-dom/client');
  const pd = await import('../../src/cut/services/phuDeService');
  const tt = await import('../../src/cut/core/phuDeTheoTu');
  const lane = await import('../../src/cut/core/phuDeLane');
  const sk = await import('../../src/cut/services/phuDeSanKhau');
  const { paintCaption } = await import('../../src/cut/components/captionPaint');
  const { FONT_PHU_DE_VIET } = await import('../../src/lib/fontCatalog');
  const { useStore } = await import('../../src/cut/store/useStore');
  const { PhuDeInspector } = await import('../../src/cut/components/PhuDeInspector');
  const { translate } = await import('../../src/lib/i18n');
  const { buildProjectDocument, parseProjectDocument } = await import('../../src/cut/services/projectSchema');
  type CuePhuDe = import('../../src/cut/services/phuDeService').CuePhuDe;
  type KieuPhuDe = import('../../src/cut/services/phuDeService').KieuPhuDe;
  type VideoSegment = import('../../src/cut/types').VideoSegment;
  const dich = (k: string, p?: Record<string, string | number>) => translate('vi', k, p);
  const clip = (them: Partial<VideoSegment> = {}): VideoSegment =>
    ({ id: 'c1', startTime: 0, endTime: 60, timelineStart: 0, tag: 'c1', isRetained: true, overlayIds: [], musicIds: [], ...them } as VideoSegment);

  /* ═══ A ═══ */
  console.log('─── A · MỐC TỪ TỪ ĐẦU RA THẬT CỦA whisper-cli (3 đoạn lời thề, argv của app, có VAD)');
  interface MocThat { cau: string; moc: Array<[string, number]> }
  interface JsonNghe { transcription: Array<{ offsets: { from: number; to: number }; text: string; tokens: Array<{ text: string; offsets: { from: number }; t_dtw: number }> }> }
  const doan = ['p1', 'p2', 'p3'].map((ten) => ({
    ten,
    that: JSON.parse(readFileSync(join(FIX, `${ten}-moc-that.json`), 'utf8')) as MocThat,
    vad: readFileSync(join(FIX, `${ten}-vad.json`), 'utf8'),
    khongVad: readFileSync(join(FIX, `${ten}-khong-vad.json`), 'utf8'),
    stderr: readFileSync(join(FIX, `${ten}-vad.stderr.txt`), 'utf8'),
  }));
  /** Cue giả từ đoạn JSON (mốc đoạn = mốc `.srt` whisper ghi — cùng `t0`). */
  const cuesCua = (raw: string): CuePhuDe[] =>
    (JSON.parse(raw) as JsonNghe).transcription.map((s) => ({ batDau: s.offsets.from / 1000, ketThuc: s.offsets.to / 1000, chu: s.text.trim() }));
  /** Sai số (giây) của từng từ khớp được với mốc thật — ghép theo thứ tự trên `khoaTu` (dãy con chung dài nhất). */
  const saiSo = (that: MocThat, tu: Array<{ batDau: number; chu: string }>): number[] => {
    const a = that.moc.map(([w]) => tt.khoaTu(w));
    const b = tu.map((w) => tt.khoaTu(w.chu));
    const L = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
    for (let i = a.length - 1; i >= 0; i -= 1) for (let j = b.length - 1; j >= 0; j -= 1)
      L[i][j] = a[i] === b[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
    const ra: number[] = [];
    let i = 0; let j = 0;
    while (i < a.length && j < b.length) {
      if (a[i] === b[j]) { ra.push(tu[j].batDau - that.moc[i][1]); i += 1; j += 1; }
      else if (L[i + 1][j] >= L[i][j + 1]) i += 1; else j += 1;
    }
    return ra;
  };
  const tuCua = (raw: string, bang: ReturnType<typeof tt.docBangVad> | null) => {
    const tra = tt.docMocTuJson(raw, bang);
    return cuesCua(raw).flatMap((c) => tra(c) ?? []);
  };
  {
    const bang1 = tt.docBangVad(doan[0].stderr);
    check(`bảng VAD p1 dựng lại đúng 5 điểm như whisper.cpp in («Created time mapping table with 5 points»): ${JSON.stringify(bang1)}`,
      JSON.stringify(bang1) === JSON.stringify([{ xuLy: 0, goc: 80 }, { xuLy: 41, goc: 121 }, { xuLy: 51, goc: 121 }, { xuLy: 61, goc: 138 }, { xuLy: 1593, goc: 1670 }]));
    for (const d of doan) {
      const soDiem = /with (\d+) points/.exec(d.stderr)?.[1];
      check(`${d.ten}: số điểm bảng = số whisper.cpp in (${soDiem})`, String(tt.docBangVad(d.stderr).length) === soDiem);
    }
    check('stderr lặp dòng (Rust nối bảng + đuôi) ⇒ bảng không đổi', JSON.stringify(tt.docBangVad(doan[0].stderr + doan[0].stderr)) === JSON.stringify(bang1));
    // map_processed_to_original_time: trước/ sau / trúng điểm / nội suy chia nguyên
    check('doiGioVad: trước điểm đầu ⇒ gốc điểm đầu; sau điểm cuối ⇒ gốc điểm cuối; trúng điểm ⇒ đúng gốc',
      tt.doiGioVad(-5, bang1) === 80 && tt.doiGioVad(99999, bang1) === 1670 && tt.doiGioVad(61, bang1) === 138 && tt.doiGioVad(41, bang1) === 121);
    check('doiGioVad: trong khúc = dời thuần (0,61→1,38 · 10,00 s xử lý → 10,77 s gốc); quãng lặng chèn nén về một điểm',
      tt.doiGioVad(1000, bang1) === 1077 && tt.doiGioVad(46, bang1) === 121 && tt.doiGioVad(56, bang1) === 129);

    const tatCa: Record<string, number[]> = { vad: [], boVad: [], khongVad: [], tokenCu: [] };
    for (const d of doan) {
      const bang = tt.docBangVad(d.stderr);
      const vad = saiSo(d.that, tuCua(d.vad, bang));
      tatCa.vad.push(...vad);
      tatCa.boVad.push(...saiSo(d.that, tuCua(d.vad, null)));
      tatCa.khongVad.push(...saiSo(d.that, tuCua(d.khongVad, null)));
      // Mốc token CŨ (`offsets.from`, có sẵn nhờ `-ml`) — đối chứng: thứ đặc tả nghi ngờ.
      const cu = (JSON.parse(d.khongVad) as JsonNghe).transcription.flatMap((s) => {
        const ra: Array<{ batDau: number; chu: string }> = [];
        s.tokens.filter((t) => !t.text.startsWith('[_')).forEach((t, k) => {
          if (k === 0 || (t.text.startsWith(' ') && tt.khoaTu(t.text))) ra.push({ batDau: t.offsets.from / 1000, chu: t.text.trim() });
          else ra[ra.length - 1].chu += t.text.trim();
        });
        return ra;
      });
      tatCa.tokenCu.push(...saiSo(d.that, cu));
      check(`${d.ten}: ${vad.length}/${d.that.moc.length} từ khớp mốc thật, trung vị |sai| ${(trungVi(vad.map(Math.abs)) * 1000).toFixed(0)} ms ≤ 150 ms`,
        vad.length >= d.that.moc.length * 0.8 && trungVi(vad.map(Math.abs)) <= 0.15);
    }
    const tv = (k: string) => trungVi(tatCa[k].map(Math.abs)) * 1000;
    const p90 = (k: string) => { const s = tatCa[k].map(Math.abs).sort((a, b) => a - b); return s[Math.floor(s.length * 0.9)] * 1000; };
    const duoi150 = (tatCa.vad.filter((x) => Math.abs(x) <= 0.15).length / tatCa.vad.length) * 100;
    check(`CẢ BA ĐOẠN (${tatCa.vad.length} từ, ≥ 30 đặc tả đòi): trung vị ${tv('vad').toFixed(0)} ms · p90 ${p90('vad').toFixed(0)} ms · ${duoi150.toFixed(0)} % ≤ 150 ms`,
      tatCa.vad.length >= 30 && tv('vad') <= 150 && duoi150 >= 80);
    check(`ĐỐI CHỨNG: cùng JSON có VAD mà KHÔNG đổi giờ token ⇒ trung vị ${tv('boVad').toFixed(0)} ms (> 500 — whisper.cpp không đổi giờ token)`, tv('boVad') > 500);
    check(`ĐỐI CHỨNG: mốc token cũ \`offsets.from\` ⇒ trung vị ${tv('tokenCu').toFixed(0)} ms (> 150 — không dùng được)`, tv('tokenCu') > 150);
    check(`đổi giờ VAD ≈ không VAD trên cùng tiếng: ${tv('vad').toFixed(0)} ms vs ${tv('khongVad').toFixed(0)} ms (lệch ≤ 40 ms)`, Math.abs(tv('vad') - tv('khongVad')) <= 40);

    // Hai bẫy im lặng
    const tatDtw = doan[0].vad.replace(/"t_dtw":\d+/g, '"t_dtw":-1');
    check('JSON không có `t_dtw` (flash-attention nuốt `-dtw`) ⇒ KHÔNG cue nào nhận mốc từ', cuesCua(tatDtw).every((c) => tt.docMocTuJson(tatDtw, tt.docBangVad(doan[0].stderr))(c) === undefined));
    check('có VAD mà stderr không mang bảng ⇒ KHÔNG cue nào nhận mốc từ (lệch cả giây còn tệ hơn chia đều)', cuesCua(doan[0].vad).every((c) => tt.docMocTuJson(doan[0].vad, [])(c) === undefined));
    check('JSON hỏng ⇒ không ném, không mốc', tt.docMocTuJson('{hỏng', null)({ batDau: 0 }) === undefined);

    // Gom token tiếng Việt
    const gia = JSON.stringify({ transcription: [{ offsets: { from: 1000, to: 3000 }, text: ' Cô dâu Nguyễn, đẹp.', tokens: [
      { text: '[_BEG_]', t_dtw: -1 }, { text: ' C', t_dtw: 110 }, { text: 'ô', t_dtw: 120 }, { text: ' d', t_dtw: 130 }, { text: 'âu', t_dtw: 140 },
      { text: ' Ngu', t_dtw: 150 }, { text: 'y', t_dtw: 160 }, { text: 'ễ', t_dtw: 170 }, { text: 'n', t_dtw: 180 }, { text: ',', t_dtw: 185 },
      { text: ' đẹp', t_dtw: 200 }, { text: '.', t_dtw: 260 }, { text: '[_TT_150]', t_dtw: -1 }] }] });
    const g = tt.docMocTuJson(gia, null)({ batDau: 1 }) ?? [];
    check(`gom token: «Ngu»+«y»+«ễ»+«n»+«,» = một từ; token đặc biệt bỏ; chữ lấy từ \`text\` đoạn: ${JSON.stringify(g)}`,
      JSON.stringify(g.map((w) => w.chu)) === JSON.stringify(['Cô', 'dâu', 'Nguyễn,', 'đẹp.']));
    check('mốc: từ đầu đoạn = t_dtw − 0,10 s; từ sau = trung điểm (token cuối từ trước, token đầu từ này), làm tròn 10 ms',
      g[0]?.batDau === 1.0 && g[1]?.batDau === 1.25 && g[2]?.batDau === 1.45 && g[3]?.batDau === 1.93, JSON.stringify(g.map((w) => w.batDau)));
  }

  /* ═══ B ═══ */
  console.log('\n─── B · mocTuCue — sửa chữ, chia đều theo ký tự, kẹp, trần tô, kéo trên lane');
  {
    const nghe = [{ batDau: 1.0, chu: 'nguyễn' }, { batDau: 1.4, chu: 'thị' }, { batDau: 1.7, chu: 'hồng' }, { batDau: 2.1, chu: 'ánh' }];
    const cue: CuePhuDe = { batDau: 0.9, ketThuc: 3, chu: 'nguyễn thị hồng ánh', tu: nghe };
    const moc = (c: CuePhuDe) => tt.mocTuCue(c).map((w) => +w.batDau.toFixed(3));
    check('chữ khớp nguyên ⇒ mốc = mốc nghe', JSON.stringify(moc(cue)) === JSON.stringify([1, 1.4, 1.7, 2.1]));
    const hoa = { ...cue, chu: 'Nguyễn Thị Hồng Ánh,' };
    check('viết hoa tên riêng + thêm dấu phẩy (Thay tất cả) ⇒ GIỮ mọi mốc', JSON.stringify(moc(hoa)) === JSON.stringify([1, 1.4, 1.7, 2.1]));
    const doiTu: CuePhuDe = { batDau: 0, ketThuc: 4, chu: 'cha Phêrô chủ sự', tu: [{ batDau: 0.5, chu: 'cha' }, { batDau: 1.0, chu: 'phê' }, { batDau: 1.3, chu: 'lô' }, { batDau: 2.0, chu: 'chủ' }, { batDau: 2.6, chu: 'sự' }] };
    const m2 = moc(doiTu);
    check(`sửa «phê lô» → «Phêrô»: từ khác giữ mốc nghe, từ mới nằm giữa hai neo: ${JSON.stringify(m2)}`,
      m2[0] === 0.5 && m2[2] === 2 && m2[3] === 2.6 && m2[1] > 0.5 && m2[1] < 2);
    // ĐỐI CHỨNG: gán theo VỊ TRÍ (từ thứ k nhận mốc nghe thứ k) — «chủ» nhận mốc của «lô».
    const theoViTri = tt.tachTu(doiTu.chu).tu.map((_, k) => doiTu.tu![k].batDau);
    check(`ĐỐI CHỨNG gán theo vị trí ⇒ «chủ» lệch ${(Math.abs(theoViTri[2] - 2.0) * 1000).toFixed(0)} ms (phải > 500)`, Math.abs(theoViTri[2] - 2.0) > 0.5);
    const deu = tt.mocTuCue({ batDau: 10, ketThuc: 13, chu: 'ab abcd' });
    check(`không có mốc nghe ⇒ chia đều THEO KÝ TỰ (2 : 4 trong 3 s ⇒ 10 · 11): ${JSON.stringify(deu.map((w) => w.batDau))}`, deu[0].batDau === 10 && Math.abs(deu[1].batDau - 11) < 1e-9);
    const kep = tt.mocTuCue({ batDau: 5, ketThuc: 6, chu: 'một hai', tu: [{ batDau: 4.2, chu: 'một' }, { batDau: 7, chu: 'hai' }] });
    check(`mốc nghe ngoài cue ⇒ kẹp vào [đầu, cuối]: ${JSON.stringify(kep.map((w) => [w.batDau, w.ketThuc]))}`, kep[0].batDau === 5 && kep[1].batDau === 6 && kep.every((w) => w.ketThuc <= 6));
    const nghi = tt.mocTuCue({ batDau: 0, ketThuc: 9, chu: 'anh em', tu: [{ batDau: 0.2, chu: 'anh' }, { batDau: 5, chu: 'em' }] });
    check(`nghỉ 4,8 s giữa hai từ ⇒ từ đầu tô xong sau ${tt.TRAN_TO_TU} s rồi chờ: ${JSON.stringify(nghi.map((w) => [w.batDau, w.ketThuc]))}`,
      nghi[0].ketThuc === 1.2 && nghi[1].batDau === 5 && nghi[1].ketThuc === 6);
    const lui = tt.mocTuCue({ batDau: 0, ketThuc: 3, chu: 'a b c', tu: [{ batDau: 1, chu: 'a' }, { batDau: 0.5, chu: 'b' }, { batDau: 2, chu: 'c' }] });
    check('mốc nghe lùi ⇒ không bao giờ ra mốc lùi', lui.every((w, k) => k === 0 || w.batDau >= lui[k - 1].batDau));
    check('chữ rỗng ⇒ không từ nào', tt.mocTuCue({ batDau: 0, ketThuc: 1, chu: '   ' }).length === 0);
    const giuXuong = tt.tachTu('một hai\nba');
    check('tách từ giữ «\\n» người gõ ở `sau`', giuXuong.tu[1].sau === '\n' && giuXuong.tu.length === 3);
    // Lane
    const cues: CuePhuDe[] = [{ batDau: 1, ketThuc: 2, chu: 'xin chào', tu: [{ batDau: 1.1, chu: 'xin' }, { batDau: 1.5, chu: 'chào' }] }];
    const keo = lane.keoOPhuDe(cues, 0, 3, 10);
    check(`kéo CẢ Ô +2 s ⇒ mốc từ đi cùng: ${JSON.stringify(keo[0].tu)}`, keo[0].tu?.[0].batDau === 3.1 && keo[0].tu?.[1].batDau === 3.5);
    const gian = lane.coGianOPhuDe(cues, 0, 'cuoi', 2.5, 10);
    check('kéo MỘT MÉP ⇒ mốc từ đứng yên (lời vẫn nói ở chỗ cũ)', gian[0].tu?.[0].batDau === 1.1 && gian[0].ketThuc === 2.5);
  }

  /* ═══ C ═══ */
  console.log('\n─── C · sinhAss — IDENTITY kiểu «cả dòng», karaoke `\\kf`, hiện dần `\\t`');
  const CUES = [
    { batDau: 0, ketThuc: 2.5, chu: 'Hôm nay chúng ta có mặt tại nhà thờ Đức Bà' },
    { batDau: 3.004, ketThuc: 5.996, chu: 'dấu {ngoặc} và \\ chéo\nxuống dòng' },
    { batDau: 61.5, ketThuc: 3600.25, chu: 'Cô dâu Nguyễn Thị Hồng Ánh' },
  ];
  const KIEU: Record<string, KieuPhuDe | undefined> = {
    vang: undefined,
    co: { fontSize: 40 },
    day: { fontSize: 50, color: '#ffee00', strokeWidth: 3, strokeColor: '#112233', shadow: true, align: 'left', fontFamily: 'serif',
      fontId: FONT_PHU_DE_VIET[0]?.id, bold: true, italic: true, opacity: 0.8, viTri: 'tren', leDoc: 50, leNgang: 60, box: true,
      boxColor: '#ff0000', boxOpacity: 0.3, shadowDepth: 3 },
    hop: { box: true },
  };
  const KHUNG = { vang: undefined, ngang: { rong: 1920, cao: 1080 }, doc: { rong: 1080, cao: 1920 } };
  const DU_AN: Record<string, KieuPhuDe | null | undefined> = { vang: undefined, co: { fontSize: 30, italic: true } };
  {
    const lech: string[] = [];
    let so = 0;
    const coTu = CUES.map((c, i) => ({ ...c, tu: [{ batDau: c.batDau + 0.1 * i, chu: 'x' }] }));
    for (const [k, kieu] of Object.entries(KIEU)) for (const [f, khung] of Object.entries(KHUNG)) {
      so += 1;
      if (bam16(pd.sinhAss(CUES, kieu, khung)) !== BAM_CU[`ass/${k}/${f}`]) lech.push(`ass/${k}/${f}`);
      if (pd.sinhAss(coTu, kieu, khung) !== pd.sinhAss(CUES, kieu, khung)) lech.push(`ass/${k}/${f}+tu`);
      if (pd.sinhAss(CUES, { ...kieu, theoTu: 'dong' }, khung) !== pd.sinhAss(CUES, kieu, khung)) lech.push(`ass/${k}/${f}+dong`);
    }
    check(`IDENTITY: ${so} tổ hợp kiểu × khung — \`.ass\` trùng băm cây trước mục; cue mang \`tu\` hay \`theoTu: 'dong'\` không đổi một byte`, lech.length === 0, lech.join(', '));

    const kara = pd.sinhAss([{ batDau: 1, ketThuc: 4, chu: 'Anh hứa {mãi}', tu: [{ batDau: 1.2, chu: 'anh' }, { batDau: 1.6, chu: 'hứa' }, { batDau: 2.25, chu: 'mãi' }] }],
      { theoTu: 'karaoke', color: '#ffffff', mauTo: '#ff0000', opacity: 0.5 });
    const style = kara.split('\n').find((l) => l.startsWith('Style:'))!.split(',');
    check(`karaoke: PrimaryColour = màu ĐÃ NÓI (${style[3]}), SecondaryColour = màu chữ (${style[4]}), cùng alpha độ đục`,
      style[3] === '&H800000FF&' && style[4] === '&H80FFFFFF&');
    const dong = kara.split('\n').find((l) => l.startsWith('Dialogue:'))!;
    check(`karaoke: \`{\\k20}\` chờ tới từ đầu, \`\\kf\` = hiệu mốc làm tròn, ngoặc người gõ vẫn thoát: ${dong.slice(dong.lastIndexOf(',,') + 2)}`,
      dong.endsWith('{\\k20}{\\kf40}Anh {\\kf65}hứa {\\kf100}\\{mãi\\}'));
    const hien = pd.sinhAss([{ batDau: 1, ketThuc: 4, chu: 'Anh hứa', tu: [{ batDau: 1.2, chu: 'anh' }, { batDau: 1.6, chu: 'hứa' }] }], { theoTu: 'hienDan', opacity: 1 });
    const dH = hien.split('\n').find((l) => l.startsWith('Dialogue:'))!;
    check(`hiện dần (không hộp): mỗi từ trong suốt rồi \`\\t\` về alpha Style (1a 00 · 3a 00 · 4a 80): ${dH.slice(dH.lastIndexOf(',,') + 2)}`,
      dH.endsWith('{\\1a&HFF&\\3a&HFF&\\4a&HFF&\\t(200,350,\\1a&H00&\\3a&H00&\\4a&H80&)}Anh {\\1a&HFF&\\3a&HFF&\\4a&HFF&\\t(600,750,\\1a&H00&\\3a&H00&\\4a&H80&)}hứa'));
    const hienHopKhongVien = pd.sinhAss([{ batDau: 0, ketThuc: 2, chu: 'Anh hứa' }], { theoTu: 'hienDan', box: true, strokeWidth: 0 });
    check('hiện dần + hộp nền (viền 0): CHỈ đè `\\1a` (hộp đứng yên, chữ hiện dần)',
      /\{\\1a&HFF&\\t\(\d+,\d+,\\1a&H00&\)\}Anh /.test(hienHopKhongVien) && !/\\3a/.test(hienHopKhongVien));
    const hienHopCoVien = pd.sinhAss([{ batDau: 0, ketThuc: 2, chu: 'Anh hứa' }], { theoTu: 'hienDan', box: true });
    const d0 = hienHopCoVien.split('\n').find((l) => l.startsWith('Dialogue: 0,')) ?? '';
    const d1 = hienHopCoVien.split('\n').find((l) => l.startsWith('Dialogue: 1,')) ?? '';
    check('hiện dần + hộp nền + viền > 0: Layer 0 giữ hộp đứng yên trọn câu (không `\\3a`), Layer 1 hiện dần cả chữ lẫn viền',
      d0.endsWith(',,Anh hứa') && /\\1a&HFF&\\3a&HFF&/.test(d1));
    const vaoKara = pd.sinhAss([{ batDau: 0, ketThuc: 2, chu: 'Anh hứa' }], { theoTu: 'karaoke' });
    check('kiểu karaoke mà cue không có mốc ⇒ vẫn tô, chia đều theo ký tự (không rơi về dòng tĩnh)', /\{\\kf\d+\}Anh \{\\kf\d+\}hứa/.test(vaoKara));
    const csLech: number[] = [];
    for (let i = 0; i < 2000; i += 1) {
      const t = i * 1.7317 + 0.0049 * (i % 7);
      const m = /(\d+):(\d\d):(\d\d)\.(\d\d)/.exec(pd.sinhAss([{ batDau: t, ketThuc: t + 1, chu: 'a' }]).split('\n').find((l) => l.startsWith('Dialogue:'))!)!;
      const cs = ((+m[1] * 60 + +m[2]) * 60 + +m[3]) * 100 + +m[4];
      if (cs !== pd.csAss(t)) csLech.push(t);
    }
    check('csAss ≡ đúng số centi-giây `mocAss` ghi (2 000 mốc, kể cả chỗ kẹp «.99»)', csLech.length === 0, csLech.slice(0, 3).join(','));
  }

  /* ═══ D ═══ */
  console.log('\n─── D · CON DẤU (ô 13)');
  {
    const lech: string[] = [];
    for (const [k, kieu] of Object.entries(KIEU)) for (const [d, duAn] of Object.entries(DU_AN)) {
      if (bam16(pd.digestPhuDe({ cues: CUES, kieu }, duAn)) !== BAM_CU[`dau/${k}/${d}`]) lech.push(`dau/${k}/${d}`);
      const coTu = CUES.map((c) => ({ ...c, tu: [{ batDau: c.batDau, chu: 'x' }] }));
      if (pd.digestPhuDe({ cues: coTu, kieu }, duAn) !== pd.digestPhuDe({ cues: CUES, kieu }, duAn)) lech.push(`dau/${k}/${d}+tu`);
    }
    if (bam16(pd.digestPhuDe({ cues: [] }, null) + '|' + pd.digestPhuDe(null)) !== BAM_CU['dau/rong']) lech.push('dau/rong');
    check('kiểu «cả dòng»: con dấu trùng cây trước mục (8 tổ hợp + rỗng); mốc từ nằm im KHÔNG làm clip stale', lech.length === 0, lech.join(', '));
    const bang = (kieu: KieuPhuDe | undefined, tuA = 1.1) => ({ cues: [{ batDau: 1, ketThuc: 2, chu: 'xin chào', tu: [{ batDau: tuA, chu: 'xin' }] }], kieu });
    const dDong = pd.digestPhuDe(bang(undefined));
    const dKara = pd.digestPhuDe(bang({ theoTu: 'karaoke' }));
    check('bật karaoke ⇒ con dấu đổi', dKara !== dDong);
    check('karaoke: dời một mốc từ ⇒ con dấu đổi', pd.digestPhuDe(bang({ theoTu: 'karaoke' }, 1.3)) !== dKara);
    check('karaoke: đổi màu đã nói ⇒ con dấu đổi', pd.digestPhuDe(bang({ theoTu: 'karaoke', mauTo: '#00ff00' })) !== dKara);
    check('hiện dần ≠ karaoke', pd.digestPhuDe(bang({ theoTu: 'hienDan' })) !== dKara);
    check('mặc định DỰ ÁN là karaoke, clip im ⇒ đuôi theo từ có mặt; clip đặt «cả dòng» ⇒ đè được dự án',
      pd.digestPhuDe(bang(undefined), { theoTu: 'karaoke' }) === dKara && pd.digestPhuDe(bang({ theoTu: 'dong' }), { theoTu: 'karaoke' }) === dDong);
  }

  /* ═══ E ═══ */
  console.log('\n─── E · BỘ ĐỌC DỰ ÁN — kiểu mở rộng + mốc từ sống qua lưu → mở lại');
  {
    const kieuDay: KieuPhuDe = { fontSize: 44, bold: true, italic: true, opacity: 0.7, viTri: 'tren', leDoc: 60, leNgang: 80, box: true,
      boxColor: '#102030', boxOpacity: 0.4, shadowDepth: 4, fontId: FONT_PHU_DE_VIET[0]?.id, theoTu: 'karaoke', mauTo: '#ff8800' };
    const cues: CuePhuDe[] = [{ batDau: 1, ketThuc: 2.5, chu: 'xin chào', tu: [{ batDau: 1.05, chu: 'xin' }, { batDau: 1.6, chu: 'chào' }] }];
    const st = useStore.getState();
    st.clearAll();
    useStore.setState({ segments: [clip({ subtitles: { cues, kieu: kieuDay } })] });
    useStore.setState((s) => ({ cutSettings: { ...s.cutSettings, phuDeKieu: { italic: true, viTri: 'giua', theoTu: 'hienDan' } } }));
    const docLai = parseProjectDocument(JSON.stringify(buildProjectDocument(useStore.getState() as never)));
    const bangLai = docLai.segments[0].subtitles;
    const sapKhoa = (o: object | null | undefined) => JSON.stringify(Object.entries(o ?? {}).sort(([a], [b]) => a.localeCompare(b)));
    check(`kiểu CLIP (đậm, nghiêng, độ đục, vị trí, lề, hộp, bóng, font, karaoke, màu tô) còn nguyên: ${JSON.stringify(bangLai?.kieu)}`,
      sapKhoa(bangLai?.kieu) === sapKhoa(kieuDay));
    check(`mặc định DỰ ÁN còn nguyên: ${JSON.stringify(docLai.cutSettings.phuDeKieu)}`,
      JSON.stringify(docLai.cutSettings.phuDeKieu) === JSON.stringify({ italic: true, viTri: 'giua', theoTu: 'hienDan' }));
    check('mốc từng từ còn nguyên', JSON.stringify(bangLai?.cues) === JSON.stringify(cues));
    const hong = parseProjectDocument(JSON.stringify({ ...buildProjectDocument(useStore.getState() as never), segments: [{
      ...clip(), subtitles: { cues: [{ batDau: 0, ketThuc: 1, chu: 'a b', tu: [{ batDau: 'x', chu: 'a' }, { batDau: 0.5, chu: 'b' }, { batDau: -1, chu: 'c' }, null] }],
        kieu: { theoTu: 'nhay', mauTo: 'vàng', opacity: 7, viTri: 'trai', bold: 'co' } } }] }));
    check(`giá trị hỏng ⇒ bỏ đúng cái hỏng, giữ cái lành, không ném: ${JSON.stringify(hong.segments[0].subtitles)}`,
      JSON.stringify(hong.segments[0].subtitles) === JSON.stringify({ cues: [{ batDau: 0, ketThuc: 1, chu: 'a b', tu: [{ batDau: 0.5, chu: 'b' }] }] }));
    st.clearAll();
    useStore.setState((s) => ({ cutSettings: { ...s.cutSettings, phuDeKieu: null } }));
  }

  /* ═══ F ═══ */
  console.log('\n─── F · XEM THỬ = XUẤT');
  {
    // Đọc ngược `\k`/`\kf` của `.ass` ⇒ khoảng tô từng từ; so với `mocTuCue` mà khung xem dùng.
    const nghe = [{ batDau: 3.123, chu: 'anh' }, { batDau: 3.61, chu: 'xin' }, { batDau: 4.017, chu: 'nhận' }, { batDau: 6.9, chu: 'em' }];
    const cue: CuePhuDe = { batDau: 3.004, ketThuc: 8.2, chu: 'Anh xin nhận em làm vợ', tu: nghe };
    const ass = pd.sinhAss([cue], { theoTu: 'karaoke' });
    const text = ass.split('\n').find((l) => l.startsWith('Dialogue:'))!.split(',,').pop()!;
    let con = pd.csAss(cue.batDau);
    const tuAss: Array<[number, number]> = [];
    for (const m of text.matchAll(/\{\\(k|kf)(\d+)\}/g)) {
      if (m[1] === 'k') con += +m[2];
      else { tuAss.push([con / 100, (con + +m[2]) / 100]); con += +m[2]; }
    }
    const ds = tt.mocTuCue(cue);
    const lechMax = Math.max(...ds.map((w, k) => Math.max(Math.abs(w.batDau - tuAss[k][0]), Math.abs(w.ketThuc - tuAss[k][1]))));
    check(`karaoke: ${ds.length} từ — khoảng tô trong \`.ass\` ≡ khoảng tô khung xem, lệch tối đa ${(lechMax * 1000).toFixed(1)} ms (≤ 10 ms, làm tròn cs)`,
      tuAss.length === ds.length && lechMax <= 0.0100001);
    let saiTrangThai = 0;
    for (let i = 0; i <= 600; i += 1) {
      const t = cue.batDau + (i / 600) * (cue.ketThuc - cue.batDau);
      const xem = tt.trangThaiTu(ds, t, 'karaoke');
      xem.forEach((v, k) => {
        const [s, e] = tuAss[k];
        const ra = e > s ? Math.min(1, Math.max(0, (t - s) / (e - s))) : t >= s ? 1 : 0;
        if (Math.abs(v - ra) * Math.max(0.01, e - s) > 0.0100001) saiTrangThai += 1;
      });
    }
    check(`quét 601 mốc: trạng thái tô từng từ của khung xem ≡ libass (sai ≤ 10 ms thời gian): ${saiTrangThai} chỗ lệch`, saiTrangThai === 0);
    const hien = pd.sinhAss([cue], { theoTu: 'hienDan' });
    const moAss = [...hien.matchAll(/\\t\((\d+),(\d+),/g)].map((m) => [pd.csAss(cue.batDau) / 100 + +m[1] / 1000, +m[2] - +m[1]]);
    check('hiện dần: mốc `\\t` ≡ mốc từ của khung xem (≤ 10 ms), độ dài mờ → rõ = HIEN_DAN_GIAY',
      moAss.length === ds.length && moAss.every(([s, d], k) => Math.abs(s - ds[k].batDau) <= 0.0100001 && d === tt.HIEN_DAN_GIAY * 1000));

    // Ngòi bút canvas: ctx ghi lệnh; measureText = 10 px mỗi ký tự.
    const taoCtx = (coClip = true) => {
      const log: string[] = [];
      const ctx: Record<string, unknown> = {
        font: '', fillStyle: '', strokeStyle: '', lineWidth: 0, lineJoin: 'round', miterLimit: 2, textAlign: 'center', textBaseline: 'middle',
        shadowColor: '', shadowBlur: 0, shadowOffsetX: 0, shadowOffsetY: 0, globalAlpha: 0.8,
        measureText: (s: string) => ({ width: [...s].length * 10 }),
        beginPath: () => log.push('beginPath'), rect: (x: number, y: number, w: number, h: number) => log.push(`rect ${x},${y},${w},${h}`),
        fill: () => log.push('fill'),
        fillText(this: Record<string, unknown>, s: string, x: number, y: number) { log.push(`fill ${String(this.fillStyle)} a${String(this.globalAlpha)} ${String(this.textAlign)} ${s}@${x},${y}`); },
        strokeText(this: Record<string, unknown>, s: string, x: number, y: number) { log.push(`stroke ${s}@${x},${y}`); },
      };
      if (coClip) Object.assign(ctx, { save: () => log.push('save'), restore: () => log.push('restore'), clip: () => log.push('clip') });
      return { ctx: ctx as never, log };
    };
    const spec = { lines: ['Anh xin nhận', 'em làm vợ'], fontSizePx: 20, strokeWidthPx: 2, box: { x: 0, y: 0, w: 120, h: 50 }, padY: 0,
      style: { color: '#ffffff', pill: false, pillColor: '#000000', pillOpacity: 0, fontFamily: 'sans', strokeWidth: 1, strokeColor: '#000000', shadow: false, align: 'center' } } as const;
    const goc = taoCtx();
    paintCaption(goc.ctx, spec as never);
    const dongKieu = taoCtx();
    paintCaption(dongKieu.ctx, { ...spec, theoTu: undefined } as never);
    check('không `theoTu` ⇒ ngòi bút ra ĐÚNG chuỗi lệnh cũ', JSON.stringify(goc.log) === JSON.stringify(dongKieu.log));
    const vt = sk.veTheoTuPhuDe(cue, spec.lines, 3.61 + (4.017 - 3.61) / 2, { theoTu: 'karaoke', mauTo: '#ff0000' });
    const kara = taoCtx();
    paintCaption(kara.ctx, { ...spec, theoTu: vt ?? undefined } as never);
    const rect = kara.log.find((l) => l.startsWith('rect'));
    const soRect = (rect ?? '').slice(5).split(',').map(Number);
    check(`karaoke giữa từ «xin»: vùng tô dòng 1 từ mép trái dòng, rộng «Anh » + ½ «xin» = 55 px (${rect}); tô bằng màu đã nói`,
      soRect[0] === 0 && Math.abs(soRect[2] - 55) < 1e-6 && kara.log.includes('fill #ff0000 a0.8 center Anh xin nhận@60,10') && kara.log.includes('clip'));
    check('karaoke: dòng 2 (chưa tới) KHÔNG có vùng tô', kara.log.filter((l) => l.startsWith('rect')).length === 1);
    // Từ THỨ BA trở đi (lỗi soi mắt Chrome 24/09: tiền tố chèn hai dấu cách ⇒ tô/đặt từ trôi phải dần theo từng từ).
    const vt2 = sk.veTheoTuPhuDe(cue, spec.lines, 6.9 + 0.5, { theoTu: 'karaoke' });
    const kara2 = taoCtx();
    paintCaption(kara2.ctx, { ...spec, theoTu: vt2 ?? undefined } as never);
    const rect2 = kara2.log.filter((l) => l.startsWith('rect')).map((l) => l.slice(5).split(',').map(Number));
    const lam = tt.mocTuCue(cue)[4];
    const muon = 30 + 30 * ((7.4 - lam.batDau) / (lam.ketThuc - lam.batDau));
    check(`karaoke 7,4 s (từ thứ 5 «làm» đang tô, dòng 2): dòng 1 tô trọn ĐÚNG bề rộng dòng (120 px); dòng 2 từ mép trái 15 px, tô «em » + phần «làm» = ${muon.toFixed(2)} px: ${JSON.stringify(rect2.map((r) => r.map((v) => +v.toFixed(2))))}`,
      rect2.length === 2 && Math.abs(rect2[0][2] - 120) < 1e-6 && rect2[1][0] === 15 && Math.abs(rect2[1][2] - muon) < 1e-6);
    const vtH2 = sk.veTheoTuPhuDe({ ...cue, ketThuc: 30 }, ['a bb ccc dddd'], 29, { theoTu: 'hienDan' });
    const hien2 = taoCtx();
    paintCaption(hien2.ctx, { ...spec, lines: ['a bb ccc dddd'], theoTu: vtH2 ?? undefined } as never);
    const xTu = hien2.log.filter((l) => l.startsWith('fill #ffffff')).map((l) => Number(/@(-?[\d.]+),/.exec(l)?.[1]));
    check(`hiện dần: mép trái từng từ = bề rộng tiền tố «từ trước + MỘT dấu cách» (0 · 20 · 50 · 90 px, dòng 13 ký tự tâm 60): ${JSON.stringify(xTu)}`,
      JSON.stringify(xTu) === JSON.stringify([-5, 15, 45, 85]));
    const vtH = sk.veTheoTuPhuDe(cue, spec.lines, 3.61 + tt.HIEN_DAN_GIAY / 2, { theoTu: 'hienDan' });
    const hienCtx = taoCtx();
    paintCaption(hienCtx.ctx, { ...spec, theoTu: vtH ?? undefined } as never);
    const veTu = hienCtx.log.filter((l) => l.startsWith('fill #ffffff')).map((l) => l.replace(/a([\d.]+)/, (_, a: string) => `a${(+a).toFixed(3)}`));
    check(`hiện dần: chỉ vẽ từ đã tới, «xin» đang rõ dần (alpha ½ × 0,8), đúng chỗ trong dòng cả câu: ${JSON.stringify(veTu)}`,
      veTu.length === 2 && veTu[0] === 'fill #ffffff a0.800 left Anh@0,10' && veTu[1] === 'fill #ffffff a0.400 left xin@40,10');
    check('kiểu «cả dòng» ⇒ veTheoTuPhuDe trả null (khung xem vẽ như cũ)', sk.veTheoTuPhuDe(cue, spec.lines, 4, undefined) === null);
    const thieu = taoCtx(false);
    paintCaption(thieu.ctx, { ...spec, theoTu: vt ?? undefined } as never);
    check('ĐỐI CHỨNG: ctx thiếu `clip` ⇒ rơi về vẽ cả dòng (không vỡ)', JSON.stringify(thieu.log) === JSON.stringify(goc.log));
  }

  /* ═══ G ═══ */
  console.log('\n─── G · ARGV + DÂY NỐI');
  {
    const REQ = [
      { wavPath: '/t/a.wav', modelPath: '/m/x.bin', outPrefix: '/t/a' },
      { wavPath: '/t/a.wav', modelPath: '/m/x.bin', outPrefix: '/t/a', ngonNgu: 'en', tenRieng: [{ tim: 'a', thay: 'Ánh' }], vadModelPath: '/v.bin' },
    ];
    check('argv nghe KHÔNG bật mốc từ ⇒ trùng băm cây trước mục (2 ca)', REQ.every((r, i) => bam16(JSON.stringify(pd.buildNgheArgs(r))) === BAM_CU[`nghe/${i}`]) &&
      REQ.every((r) => JSON.stringify(pd.buildNgheArgs({ ...r, mocTu: false })) === JSON.stringify(pd.buildNgheArgs(r))));
    const a = pd.buildNgheArgs({ ...REQ[1], mocTu: true });
    const i = a.indexOf('-dtw');
    check(`bật mốc từ ⇒ \`-dtw ${pd.DTW_NGHE} -nfa\` đúng một lần, ngay sau \`-sns\`, trước \`--vad\`: ${a.slice(i - 1, i + 5).join(' ')}`,
      i > 0 && a[i - 1] === '-sns' && a[i + 1] === pd.DTW_NGHE && a[i + 2] === '-nfa' && a[i + 3] === '--vad' && a.filter((x) => x === '-dtw').length === 1);
    check(`preset DTW khớp model nghe (${pd.MODEL_NGHE.ten} ⇒ ${pd.DTW_NGHE})`, /large-v3-turbo/.test(pd.MODEL_NGHE.ten) && pd.DTW_NGHE === 'large.v3.turbo');
    const native = doc('src', 'cut', 'engine', 'native.ts');
    /* W02 (24/09): VAD mặc định LỌC theo vùng lời, lượt nghe không `--vad` ⇒ token đã ở giờ nguồn. Bảng VAD chỉ được
       dùng đổi giờ khi CHÍNH lượt nghe cắt tiếng (`vadNghe` — đường lùi); hành vi chạy thật ở `check:cut:phude:vad`. */
    check('native: lượt nghe chuyền `mocTu` vào argv, đọc bảng VAD từ stderr CHỈ khi chính lượt nghe cắt tiếng (`--vad`)',
      /mocTu: request\.mocTu/.test(native) && /docMocTuJson\(jsonTho, vadNghe \? docBangVad\(stderrNghe\) : null\)/.test(native) && /stderrNghe = await chayNghe\(undefined\)/.test(native));
    const rs = doc('src-tauri', 'src', 'phude.rs');
    check('Rust `nghe_ra_chu`: giữ ĐỦ dòng `vad_segment_info` (đuôi 8 000 ký tự mất đầu bảng ở băng dài)',
      /line\.contains\("vad_segment_info:"\)/.test(rs) && /Ok\(bang_vad \+ &duoi\)/.test(rs));
    const panel = doc('src', 'cut', 'components', 'PhuDeInspector.tsx');
    check('panel: vòng `.srt` lọc rác gắn lại mốc từ theo mốc đầu cue', /tuTheoMoc\.get\(Math\.round\(c\.batDau \* 1000\)\)/.test(panel));
  }

  /* ═══ H ═══ */
  console.log('\n─── H · ĐỐT THẬT (ffmpeg sidecar + libass) — màu vùng chữ tại 5 mốc');
  if (!existsSync(FFMPEG)) {
    console.log('  ⊘ BỎ QUA — chưa có sidecar ffmpeg');
  } else {
    const W = 960; const H = 540;
    const thu = mkdtempSync(join(tmpdir(), 'sky-karaoke-'));
    const cue: CuePhuDe = { batDau: 0, ketThuc: 6, chu: 'Anh hứa mãi', tu: [{ batDau: 0.2, chu: 'anh' }, { batDau: 2.2, chu: 'hứa' }, { batDau: 4.2, chu: 'mãi' }] };
    const kieuChung: KieuPhuDe = { fontSize: 90, color: '#ffffff', mauTo: '#ffd23f', strokeWidth: 2 };
    const khung = (kieu: KieuPhuDe, t: number): Buffer => {
      writeFileSync(join(thu, 'a.ass'), pd.sinhAss([cue], kieu, { rong: W, cao: H }));
      return execFileSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', `color=c=0x202020:s=${W}x${H}:d=7:r=25`,
        '-vf', 'ass=a.ass', '-ss', String(t), '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { cwd: thu, maxBuffer: W * H * 4 });
    };
    /** Cột có điểm ảnh VÀNG (màu đã nói) / TRẮNG (chưa nói) / CHỮ bất kỳ (khác nền) trong dải đáy khung. */
    const cot = (buf: Buffer) => {
      const vang = new Set<number>(); const trang = new Set<number>(); const chu = new Set<number>();
      for (let y = Math.floor(H * 0.6); y < H; y += 1) for (let x = 0; x < W; x += 1) {
        const o = (y * W + x) * 3; const r = buf[o]; const g = buf[o + 1]; const b = buf[o + 2];
        if (r > 200 && g > 150 && g < 235 && b < 140) vang.add(x);
        else if (r > 215 && g > 215 && b > 215) trang.add(x);
        if (Math.abs(r - 0x20) + Math.abs(g - 0x20) + Math.abs(b - 0x20) > 24) chu.add(x);
      }
      const mm = (s: Set<number>) => (s.size ? [Math.min(...s), Math.max(...s)] : [NaN, NaN]);
      return { vang: vang.size, trang: trang.size, chu: chu.size, vMm: mm(vang), tMm: mm(trang), cMm: mm(chu) };
    };
    try {
      const ds = tt.mocTuCue(cue);
      const MOC = [0.1, 0.7, 1.6, 3.6, 5.6];
      const K = MOC.map((t) => ({ t, xem: tt.trangThaiTu(ds, t, 'karaoke'), ra: cot(khung({ ...kieuChung, theoTu: 'karaoke' }, t)) }));
      console.log(`  · karaoke: ${K.map((k) => `${k.t}s vàng ${k.ra.vang} cột/trắng ${k.ra.trang} cột (khung xem ${k.xem.map((v) => v.toFixed(2)).join('·')})`).join(' | ')}`);
      check('0,1 s (chưa từ nào) — khung xem 0·0·0, file ra: không cột vàng nào', K[0].xem.every((v) => v === 0) && K[0].ra.vang === 0 && K[0].ra.trang > 0);
      check('0,7 s («Anh» tô dở) — khung xem ½·0·0, file ra: có vàng, và còn trắng TRONG phạm vi chữ «Anh»',
        K[1].xem[0] > 0.4 && K[1].xem[0] < 0.6 && K[1].ra.vang > 0 && K[1].ra.tMm[0] < K[2].ra.vMm[1]);
      check('1,6 s («Anh» xong, «hứa» chưa) — mọi cột vàng nằm TRÁI mọi cột trắng',
        K[2].xem.join() === '1,0,0' && K[2].ra.vang > 0 && K[2].ra.vMm[1] < K[2].ra.tMm[0]);
      check('3,6 s (hai từ xong) — vàng rộng hơn 1,6 s, vẫn nằm trái phần trắng',
        K[3].xem.join() === '1,1,0' && K[3].ra.vang > K[2].ra.vang && K[3].ra.vMm[1] < K[3].ra.tMm[0]);
      check('5,6 s (hết) — khung xem 1·1·1, file ra: không cột trắng nào', K[4].xem.join() === '1,1,1' && K[4].ra.trang === 0 && K[4].ra.vang > 0);
      const H2 = MOC.map((t) => ({ t, xem: tt.trangThaiTu(ds, t, 'hienDan'), ra: cot(khung({ ...kieuChung, theoTu: 'hienDan' }, t)) }));
      console.log(`  · hiện dần: ${H2.map((k) => `${k.t}s chữ ${k.ra.chu} cột ${JSON.stringify(k.ra.cMm)}`).join(' | ')}`);
      check('hiện dần 0,1 s — chưa từ nào: không điểm ảnh chữ (cả viền)', H2[0].ra.chu === 0 && H2[0].xem.every((v) => v === 0));
      check('hiện dần 1,6 s — chỉ «Anh»: mép phải chữ ≤ mép phải phần vàng karaoke cùng lúc (+4 px viền)',
        H2[2].ra.chu > 0 && H2[2].ra.cMm[1] <= K[2].ra.vMm[1] + 4 && H2[2].xem.join() === '1,0,0');
      check('hiện dần 3,6 s — «Anh hứa»: rộng hơn 1,6 s, chưa tới «mãi»', H2[3].ra.cMm[1] > H2[2].ra.cMm[1] && H2[3].ra.cMm[1] <= K[3].ra.vMm[1] + 4);
      check('hiện dần 5,6 s — đủ ba từ: cùng bề rộng với cả dòng tĩnh', Math.abs(H2[4].ra.cMm[1] - cot(khung(kieuChung, 5.6)).cMm[1]) <= 2);
    } finally {
      rmSync(thu, { recursive: true, force: true });
    }
  }

  /* ═══ J ═══ */
  console.log('\n─── J · PANEL THẬT (jsdom, tiếng Việt)');
  {
    win.Element.prototype.scrollIntoView = function () {};
    const st = useStore.getState();
    st.clearAll();
    const cues: CuePhuDe[] = [
      { batDau: 1, ketThuc: 2, chu: 'xin chào', tu: [{ batDau: 1.05, chu: 'xin' }, { batDau: 1.5, chu: 'chào' }] },
      { batDau: 3, ketThuc: 4, chu: 'cảm ơn' },
    ];
    useStore.setState((s) => ({ segments: [clip({ id: 's1', tag: 's1', subtitles: { cues } })], selectedSegmentId: 's1', currentTime: 0,
      cutSettings: { ...s.cutSettings, phuDeKieu: null } }));
    const host = win.document.createElement('div');
    win.document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () => { root.render(React.createElement(React.StrictMode, null, React.createElement(PhuDeInspector))); });
    const oMoc = host.querySelector('[data-phu-de-moc-tu]');
    const nutMoc = oMoc?.querySelector('button[aria-pressed]') as HTMLElement | null;
    check(`công tắc «${dich('Word timing')}» trong nhóm Phụ đề, TẮT khi kiểu là «cả dòng»`,
      !!nutMoc && (oMoc?.textContent ?? '').includes(dich('Word timing')) && nutMoc.getAttribute('aria-pressed') === 'false' && oMoc?.closest('[data-phu-de-nhom="nghe"]') !== null,
      `${String(!!nutMoc)} · «${oMoc?.textContent}» · ${nutMoc?.getAttribute('aria-pressed')} · ${String(oMoc?.closest('[data-phu-de-nhom="nghe"]') !== null)}`);
    const nhom = host.querySelector('[data-phu-de-theo-tu]');
    const nhan = [...(nhom?.querySelectorAll('button') ?? [])].map((b) => b.textContent);
    check(`ô «${dich('Words appear')}» ba lựa chọn tiếng Việt: ${JSON.stringify(nhan)}`,
      JSON.stringify(nhan) === JSON.stringify([dich('Whole line'), dich('Highlight as spoken'), dich('Reveal word by word')]));
    await act(async () => { bamTrai(win, [...nhom!.querySelectorAll('button')][1] as HTMLElement); });
    check('chọn «Tô màu dần» ⇒ kiểu clip ghi `theoTu: karaoke`', useStore.getState().segments[0].subtitles?.kieu?.theoTu === 'karaoke');
    const thieu = host.querySelector('[data-phu-de-thieu-moc-tu]')?.textContent ?? '';
    check(`1/2 dòng có mốc ⇒ câu nói thật + nút nghe lại: «${thieu.slice(0, 80)}…»`,
      thieu.includes(dich('{n} of {m} lines have word timing.', { n: 1, m: 2 })) && thieu.includes(dich('Listen again with word timing')));
    check('kiểu karaoke ⇒ công tắc «Mốc từng từ» tự BẬT (người chọn chữ chạy theo lời thì cần mốc)', (host.querySelector('[data-phu-de-moc-tu] button[aria-pressed]') as HTMLElement | null)?.getAttribute('aria-pressed') === 'true');
    check(`karaoke ⇒ hiện ô «${dich('Spoken color')}»`, (host.textContent ?? '').includes(dich('Spoken color')));
    await act(async () => { root.unmount(); });
    host.remove();
    st.clearAll();
  }

  /* ═══ I ═══ */
  console.log('\n─── I · ĐO (không chấm; máy đang chạy các làn khác)');
  {
    const lap = (n: number, f: () => void) => { const t0 = performance.now(); for (let i = 0; i < n; i += 1) f(); return (performance.now() - t0) / n; };
    const cau = 'Anh xin nhận em làm vợ và hứa sẽ giữ lòng chung thuỷ với em mãi mãi';
    const tu = tt.tachTu(cau).tu.map((w, k) => ({ batDau: k * 0.3, chu: w.chu.toLowerCase() }));
    const cue: CuePhuDe = { batDau: 0, ketThuc: 6, chu: cau, tu };
    const tMoc = lap(20000, () => tt.mocTuCue({ ...cue }));
    const dong = ['Anh xin nhận em làm vợ và hứa sẽ', 'giữ lòng chung thuỷ với em mãi mãi'];
    const tVe = lap(20000, () => sk.veTheoTuPhuDe(cue, dong, 2.5, { theoTu: 'karaoke' }));
    const bang800 = Array.from({ length: 800 }, (_, i) => ({ ...cue, batDau: i * 7, ketThuc: i * 7 + 6, tu: tu.map((w) => ({ ...w, batDau: w.batDau + i * 7 })) }));
    const tDong = lap(20, () => pd.sinhAss(bang800));
    const tKara = lap(20, () => pd.sinhAss(bang800, { theoTu: 'karaoke' }));
    const json = JSON.stringify({ transcription: Array.from({ length: 800 }, (_, i) => ({ offsets: { from: i * 7000, to: i * 7000 + 6000 }, text: ` ${cau}`,
      tokens: cau.split(' ').map((w, k) => ({ text: ` ${w}`, t_dtw: i * 700 + k * 30 })) })) });
    const tJson = lap(10, () => tt.docMocTuJson(json, null));
    const stderr = Array.from({ length: 1000 }, (_, i) => `whisper_vad: vad_segment_info: orig_start: ${(i * 3).toFixed(2)}, orig_end: ${(i * 3 + 2).toFixed(2)}, vad_start: ${(i * 2.2).toFixed(2)}, vad_end: ${(i * 2.2 + 2).toFixed(2)}`).join('\n');
    const tVad = lap(20, () => tt.docBangVad(stderr));
    console.log(`  · mocTuCue (16 từ, có mốc nghe): ${(tMoc * 1000).toFixed(2)} µs/lần · veTheoTuPhuDe mỗi khung (nhớ theo cue): ${(tVe * 1000).toFixed(2)} µs`);
    console.log(`  · sinhAss 800 cue: cả dòng ${tDong.toFixed(2)} ms · karaoke ${tKara.toFixed(2)} ms`);
    console.log(`  · docMocTuJson 800 đoạn × 16 từ (≈ 1,5 giờ lời): ${tJson.toFixed(1)} ms · docBangVad 1 000 khúc: ${tVad.toFixed(2)} ms`);
  }

  console.log(`\n${failed === 0 ? '✓' : '✗'} check:cut:phude:karaoke — ${passed} đạt, ${failed} trượt`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
