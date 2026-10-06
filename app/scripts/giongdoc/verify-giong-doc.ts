/**
 * GATE `check:tts:vi` (vế thuần + bộ đọc thật) — giọng đọc tiếng Việt HM-AI-21.
 *
 *   §A lời + tên file · §B thư mục dự án · §C lý do nút (thứ tự sửa) + i18n · §D xếp giọng ·
 *   §E hai đầu TS↔Rust (trần ký tự, kẹp tốc độ, mã lỗi, lệnh đăng ký, kịch bản nhúng) ·
 *   §F nối dây Timeline (MỘT đường đặt file lên lane, fade 0 cho lời) ·
 *   §G CHÍNH kịch bản `giong_doc.jxa.js` mà Rust nhúng, chạy thật bằng `/usr/bin/osascript` trên câu mẫu có dấu
 *      khó: WAV PCM 24-bit đúng tần số/số khung, có tiếng, giọng lạ ⇒ mã 2 KHÔNG file (bẫy `say` im lặng đọc
 *      bằng giọng mặc định), lời rỗng ⇒ mã 5, lời mở đầu «-» vẫn đọc, tốc độ 1,5 ngắn hơn 1,0, lời bắt đầu ở
 *      mẫu đầu (lý do fade 0).
 *
 * Đối chứng đỏ: trước mục này `core/giongDoc.ts` và kịch bản không có ⇒ gate không nạp nổi. Phá cố ý
 * `GIONG_PHA=1`: (a) kịch bản bỏ phép kiểm giọng, rơi về giọng mặc định như `say`; (b) tên file băm lời CHƯA
 * NFC ⇒ các phép tương ứng phải đỏ (gate in số phép đỏ).
 *
 * Máy không phải Mac / không có giọng tiếng Việt ⇒ §G BỎ QUA có lý do (in rõ), không tính là xanh.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  CAU_LY_DO_GIONG_DOC,
  FADE_GIONG_DOC_SEC,
  TOC_DO_MAX,
  TOC_DO_MIN,
  TRAN_KY_TU_LOI,
  cauLoiGiongDoc,
  chuanHoaLoi,
  demKyTu,
  duongGiongDoc,
  kepTocDo,
  kiemLoi,
  lyDoGiongDoc,
  nhanChatLuong,
  phanNhanGiong,
  tenFileGiongDoc,
  thuMucGiongDoc,
  tomTatLoi,
  vungGiong,
  xepGiong,
  type GiongMay,
} from '../../src/cut/core/giongDoc';
import { VI_MANH_CUT } from '../../src/lib/i18n.cut';
import { translate } from '../../src/lib/i18n';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const PHA = process.env.GIONG_PHA === '1';
const JXA_FILE = join(APP, 'src-tauri/src/giong_doc/giong_doc.jxa.js');
const RUST = readFileSync(join(APP, 'src-tauri/src/giong_doc.rs'), 'utf8');
const LIB_RS = readFileSync(join(APP, 'src-tauri/src/lib.rs'), 'utf8');
const CAU_MAU: string[] = JSON.parse(readFileSync(join(APP, 'scripts/giongdoc/cau-mau.json'), 'utf8')).cau;

let dem = 0;
let boQua = 0;
const hong: string[] = [];
function check(ten: string, ok: boolean, chiTiet = ''): void {
  dem += 1;
  console.log(`  ${ok ? '✓' : '✗'} ${ten}${ok ? '' : ` — ${chiTiet}`}`);
  if (!ok) hong.push(ten);
}
const muc = (s: string) => console.log(`\n${s}`);

/* Phá cố ý (b): tên file băm lời THÔ, không NFC — khuôn một bản chép tay quên chuẩn hoá. */
const tenFile = PHA
  ? (p: { loi: string; giongId: string; tocDo: number }) => tenFileGiongDoc({ ...p, loi: p.loi.normalize('NFD') === p.loi ? `${p.loi}\u0000` : p.loi })
  : tenFileGiongDoc;

/* ═══════════════════════════════ §A LỜI + TÊN FILE ═══════════════════════════════ */
muc('§A lời + tên file');
{
  const nfc = 'Người nghệ sĩ nhiếp ảnh';
  const nfd = nfc.normalize('NFD');
  check('NFD ≠ NFC về byte (đối chứng: phép dưới có nghĩa)', nfd !== nfc && nfd.length > nfc.length, `${nfd.length} vs ${nfc.length}`);
  check('chuanHoaLoi đưa NFD về NFC', chuanHoaLoi(nfd) === nfc);
  const a = tenFile({ loi: nfc, giongId: 'g', tocDo: 1 });
  const b = tenFile({ loi: nfd, giongId: 'g', tocDo: 1 });
  check('cùng lời (NFC/NFD) ⇒ CÙNG tên file', a === b, `${a} vs ${b}`);
  check('tên theo khuôn giong-doc-<chữ không dấu>-<8 hex>.wav', /^giong-doc-[a-z0-9-]+-[0-9a-f]{8}\.wav$/.test(a), a);
  check('phần chữ bỏ dấu đúng (ng/ngh/ư/ơ/đ)', a.startsWith('giong-doc-nguoi-nghe-si-nhiep-anh-'), a);
  check('đ → d', tenFileGiongDoc({ loi: 'Đà Lạt đẹp', giongId: 'g', tocDo: 1 }).startsWith('giong-doc-da-lat-dep-'));
  check('không bao giờ đuôi .dangtao.wav (Rust từ chối đích ấy)', !a.endsWith('.dangtao.wav'));
  check('đổi giọng ⇒ tên khác', a !== tenFile({ loi: nfc, giongId: 'h', tocDo: 1 }));
  check('đổi tốc độ ⇒ tên khác', a !== tenFile({ loi: nfc, giongId: 'g', tocDo: 1.2 }));
  check('đổi một dấu ⇒ tên khác (ngã ≠ hỏi)', tenFile({ loi: 'nghĩ', giongId: 'g', tocDo: 1 }) !== tenFile({ loi: 'nghỉ', giongId: 'g', tocDo: 1 }));
  check('lời chỉ có dấu câu ⇒ vẫn tên hợp lệ («loi»)', /^giong-doc-loi-[0-9a-f]{8}\.wav$/.test(tenFileGiongDoc({ loi: '…!!', giongId: 'g', tocDo: 1 })));
  check('chuanHoaLoi gom khoảng trắng, CRLF, dòng trống thừa', chuanHoaLoi('  a \t b\r\n\r\n\r\n\r\nc  ') === 'a b\n\nc');
  check('kiemLoi: rỗng', kiemLoi(chuanHoaLoi('  \n ')) === 'rong');
  check(`kiemLoi: ${TRAN_KY_TU_LOI} chữ «ệ» vẫn lọt (đếm ký tự, không đếm byte)`, kiemLoi('ệ'.repeat(TRAN_KY_TU_LOI)) === null);
  check(`kiemLoi: ${TRAN_KY_TU_LOI + 1} ⇒ quá dài`, kiemLoi('a'.repeat(TRAN_KY_TU_LOI + 1)) === 'qua-dai');
  check('demKyTu đếm điểm mã như Rust chars() (emoji = 1)', demKyTu('a😀') === 2);
  check('kepTocDo kẹp + NaN ⇒ 1', kepTocDo(9) === TOC_DO_MAX && kepTocDo(0) === TOC_DO_MIN && kepTocDo(Number.NaN) === 1);
  check('tomTatLoi cắt ở ranh chữ + «…»', tomTatLoi('Một ngày Đà Lạt chỉ có hai người đặt lịch chụp ngay trong tháng này', 20) === 'Một ngày Đà Lạt chỉ…');
}

/* ═══════════════════════════════ §B THƯ MỤC DỰ ÁN ═══════════════════════════════ */
muc('§B thư mục dự án');
{
  check('video nguồn ⇒ <thư mục video>/giong-doc', thuMucGiongDoc({ sourcePath: '/Volumes/SSD/Buoi 24-09/C0001.MP4', outputDir: '/x' }) === '/Volumes/SSD/Buoi 24-09/giong-doc');
  check('đường Windows giữ gạch ngược', thuMucGiongDoc({ sourcePath: 'D:\\Du an\\a.mp4' }) === 'D:\\Du an\\giong-doc');
  check('nguồn web: ⇒ rơi về thư mục xuất', thuMucGiongDoc({ sourcePath: 'web:a.mp4', outputDir: '/out/clips' }) === '/out/clips/giong-doc');
  check('không có video ⇒ thư mục xuất', thuMucGiongDoc({ sourcePath: null, outputDir: 'D:\\out' }) === 'D:\\out\\giong-doc');
  check('không có cả hai ⇒ null (không rơi về thư mục tạm)', thuMucGiongDoc({}) === null && thuMucGiongDoc({ sourcePath: 'a.mp4', outputDir: '' }) === null);
  check('duongGiongDoc ghép đúng gạch', duongGiongDoc('/a/giong-doc', 'x.wav') === '/a/giong-doc/x.wav' && duongGiongDoc('C:\\a', 'x.wav') === 'C:\\a\\x.wav');
}

/* ═══════════════════════════════ §C LÝ DO NÚT + I18N ═══════════════════════════════ */
muc('§C lý do nút (thứ tự sửa) + i18n');
{
  const co = { hoTro: true, giong: [{ id: 'a', ten: 'A', ngonNgu: 'vi-VN', chatLuong: 1 }] };
  check('bản web thắng mọi thứ', lyDoGiongDoc(co, false, '/d') === 'ban-web' && lyDoGiongDoc(null, false, null) === 'ban-web');
  check('đang hỏi', lyDoGiongDoc(null, true, '/d') === 'dang-hoi');
  check('không phải Mac', lyDoGiongDoc({ hoTro: false, giong: [] }, true, '/d') === 'khong-ho-tro');
  check('Mac không có giọng Việt', lyDoGiongDoc({ hoTro: true, giong: [] }, true, '/d') === 'khong-co-giong');
  check('có giọng, chưa có thư mục', lyDoGiongDoc(co, true, null) === 'chua-co-thu-muc');
  check('đủ ⇒ null (bấm được)', lyDoGiongDoc(co, true, '/d') === null);
  const khoa = [
    ...Object.values(CAU_LY_DO_GIONG_DOC),
    ...['khong-co-giong', 'khong-co-khung', 'loi-rong', 'khong-ghi-duoc: x', 'khong-ghi-du', 'wav-hong', 'loi-qua-dai:5000', 'bo-doc-treo', 'bo-doc-hong: x'].map((m) => cauLoiGiongDoc(m).khoa),
    nhanChatLuong(1), nhanChatLuong(2), nhanChatLuong(3), 'Compact', 'Super-compact',
    ...['vnct', 'vnhn', 'vnsg'].map((v) => vungGiong(`vi-VN-u-sd-${v}`) ?? v),
  ];
  const thieu = khoa.filter((k) => translate('vi', k) === k);
  check(`mọi câu lý do/lỗi/bậc giọng có bản VI (${khoa.length} khoá)`, thieu.length === 0, thieu.join(' | '));
  const tuMang = Object.values(CAU_LY_DO_GIONG_DOC).filter((k) => VI_MANH_CUT[k]);
  check('câu lý do nằm ở mảnh Fast Cut (F.6 — một nhà)', tuMang.length === Object.keys(CAU_LY_DO_GIONG_DOC).length);
}

/* ═══════════════════════════════ §D XẾP GIỌNG ═══════════════════════════════ */
muc('§D xếp giọng');
{
  // Đúng hình danh sách đo trên máy Boss 24/09 (thứ tự máy trả), trộn lại cho chắc.
  const ds: GiongMay[] = [
    { id: 'com.apple.voice.super-compact.vi-VN.Linh', ten: 'Linh', ngonNgu: 'vi-VN', chatLuong: 1 },
    { id: 'com.apple.ttsbundle.gryphon-neural_vi-VN-C_vi-VN-u-sd-vnct_premium', ten: 'Voice 3', ngonNgu: 'vi-VN-u-sd-Vnct', chatLuong: 2 },
    { id: 'com.apple.voice.compact.vi-VN.Linh', ten: 'Linh', ngonNgu: 'vi-VN', chatLuong: 1 },
    { id: 'com.apple.ttsbundle.gryphon-neural_vi-VN-A_vi-VN_premium', ten: 'Voice 1', ngonNgu: 'vi-VN', chatLuong: 2 },
  ];
  const x = xepGiong(ds).map((g) => g.id);
  check('neural «nâng cao» trước, bản vùng sau bản trơn, siêu gọn cuối',
    x.join() === [ds[3].id, ds[1].id, ds[2].id, ds[0].id].join(), x.join(' > '));
  check('vùng: vi-VN-u-sd-Vnct ⇒ khoá «Can Tho» (VI «Cần Thơ»); không thẻ ⇒ null',
    vungGiong('vi-VN-u-sd-Vnct') === 'Can Tho' && translate('vi', 'Can Tho') === 'Cần Thơ' && vungGiong('vi-VN') === null);
  check('xepGiong không đổi mảng gốc', ds[0].id.includes('super-compact'));
  const nh = phanNhanGiong(ds);
  check('hai «Linh» trùng nhãn ⇒ hiện biến thể gọn / siêu gọn; giọng không trùng ⇒ không',
    nh.get(ds[2].id)?.bienThe === 'Compact' && nh.get(ds[0].id)?.bienThe === 'Super-compact' && nh.get(ds[3].id)?.bienThe === null && nh.get(ds[1].id)?.vung === 'Can Tho');
}

/* ═══════════════════════════════ §E HAI ĐẦU TS ↔ RUST ═══════════════════════════════ */
muc('§E hai đầu TS ↔ Rust');
{
  const so = (ten: string) => Number(/pub const [A-Z_]+: [a-z0-9]+ = ([0-9_.]+);/.exec(RUST.split('\n').find((d) => d.includes(`pub const ${ten}:`)) ?? '')?.[1].replace(/_/g, '') ?? Number.NaN);
  check('TRAN_KY_TU Rust = TRAN_KY_TU_LOI TS', so('TRAN_KY_TU') === TRAN_KY_TU_LOI, `${so('TRAN_KY_TU')} vs ${TRAN_KY_TU_LOI}`);
  check('TOC_DO_MIN/MAX hai đầu trùng', so('TOC_DO_MIN') === TOC_DO_MIN && so('TOC_DO_MAX') === TOC_DO_MAX);
  check('Rust nhúng ĐÚNG file gate chạy', RUST.includes('include_str!("giong_doc/giong_doc.jxa.js")') && existsSync(JXA_FILE));
  check('lib.rs đăng ký cả hai lệnh', /giong_doc::giong_doc_danh_sach,/.test(LIB_RS) && /giong_doc::giong_doc_tao,/.test(LIB_RS) && /\bmod giong_doc;/.test(LIB_RS));
  const cua = readFileSync(join(APP, 'src/cut/engine/giongDoc.ts'), 'utf8');
  check("cửa TS gõ thẳng hai tên lệnh", cua.includes("invoke<DanhSachGiong>('giong_doc_danh_sach')") && cua.includes("invoke<KetQuaGiongDoc>('giong_doc_tao'"));
  // Mã lỗi Rust trả cho màn hình: mỗi mã phải có câu RIÊNG, trừ nhóm «không nên xảy ra» (đầu vào do TS dựng).
  const maRust = new Set([...RUST.replace(/#\[cfg\(test\)\][\s\S]*$/, '').matchAll(/"((?:khong|loi|bo|giong|toc|dich|wav)-[a-z-]+)/g)].map((m) => m[1]));
  const chung = cauLoiGiongDoc('ma-la').khoa;
  const duocChung = new Set(['giong-khong-hop-le', 'toc-do-khong-hop-le', 'dich-khong-hop-le', 'khong-ho-tro', 'bo-doc-hong']);
  const roi = [...maRust].filter((m) => !m.startsWith('giong-doc') && !duocChung.has(m) && cauLoiGiongDoc(m).khoa === chung);
  check(`mọi mã lỗi Rust có câu riêng (${maRust.size} mã)`, maRust.size >= 8 && roi.length === 0, roi.join(', '));
}

/* ═══════════════════════════════ §F NỐI DÂY TIMELINE ═══════════════════════════════ */
muc('§F nối dây Timeline');
{
  const boChuThich = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
  const tl = boChuThich(readFileSync(join(APP, 'src/cut/components/Timeline/Timeline.tsx'), 'utf8'));
  const hop = boChuThich(readFileSync(join(APP, 'src/cut/components/Timeline/GiongDocAi.tsx'), 'utf8'));
  const than = /const handleAddMusicFile = async \(\) => \{([\s\S]*?)\n  \};/.exec(tl)?.[1] ?? '';
  check('«Tệp âm thanh…» đi qua datFileAmThanhVaoLane (một đường)', than.includes('datFileAmThanhVaoLane(media, measured)') && !than.includes('addMusicTrack('), than.slice(0, 200));
  check('Timeline dựng MusicTrack đúng MỘT chỗ', (tl.match(/addMusicTrack\(track\)/g) ?? []).length === 1);
  check('hộp giọng đọc KHÔNG dựng dải riêng', !hop.includes('addMusicTrack') && !hop.includes('MusicTrack'));
  check('giọng đọc đặt với FADE_GIONG_DOC_SEC', /datFileAmThanhVaoLane\(media, giay, FADE_GIONG_DOC_SEC\)/.test(tl));
  check('fade của lời = 0', FADE_GIONG_DOC_SEC === 0);
  check('fade dải nhạc giữ 1 s (mặc định của tham số)', /fadeSec = 1\)/.test(tl));
}

/* ═══════════════════════════════ §G BỘ ĐỌC THẬT ═══════════════════════════════ */
muc('§G kịch bản JXA chạy thật (osascript)');

interface Wav { dinhDang: number; kenh: number; tanSo: number; bit: number; duLieu: Buffer }
function docWav(p: string): Wav | null {
  const b = readFileSync(p);
  if (b.toString('ascii', 0, 4) !== 'RIFF' || b.toString('ascii', 8, 12) !== 'WAVE') return null;
  let o = 12;
  let fmt: Omit<Wav, 'duLieu'> | null = null;
  while (o + 8 <= b.length) {
    const id = b.toString('ascii', o, o + 4);
    const n = b.readUInt32LE(o + 4);
    if (id === 'fmt ') fmt = { dinhDang: b.readUInt16LE(o + 8), kenh: b.readUInt16LE(o + 10), tanSo: b.readUInt32LE(o + 12), bit: b.readUInt16LE(o + 22) };
    if (id === 'data' && fmt) return { ...fmt, duLieu: b.subarray(o + 8, o + 8 + n) };
    o += 8 + n + (n % 2);
  }
  return null;
}
/** RMS (dBFS) của mẫu 24-bit mono trong [tu, den) giây. */
function rmsDb(w: Wav, tu = 0, den = Infinity): number {
  const bps = w.bit / 8;
  const a = Math.floor(tu * w.tanSo);
  const z = Math.min(Math.floor(Math.min(den, 1e9) * w.tanSo), w.duLieu.length / bps);
  let s = 0;
  for (let i = a; i < z; i += 1) {
    const v = w.duLieu.readIntLE(i * bps, bps) / 2 ** (w.bit - 1);
    s += v * v;
  }
  return 10 * Math.log10(s / Math.max(1, z - a) + 1e-20);
}

const kichBan = PHA
  // (a) phá: bỏ phép kiểm giọng — voiceWithIdentifier nil thì dùng giọng mặc định, như `say`.
  ? readFileSync(JXA_FILE, 'utf8')
      .replace('const giong = $.AVSpeechSynthesisVoice.voiceWithIdentifier(id);', "let giong = $.AVSpeechSynthesisVoice.voiceWithIdentifier(id);")
      .replace("if (!giong || giong.isNil()) bao(2, 'khong-co-giong: ' + id);", "if (!giong || giong.isNil()) giong = $.AVSpeechSynthesisVoice.voiceWithLanguage('vi-VN');")
  : readFileSync(JXA_FILE, 'utf8');
const chayJxa = (args: string[], stdin: string) =>
  spawnSync('/usr/bin/osascript', ['-l', 'JavaScript', '-e', kichBan, ...args], { input: stdin, encoding: 'utf8', timeout: 60_000 });

const tam = mkdtempSync(join(tmpdir(), 'sky-tts-vi-'));
try {
  if (process.platform !== 'darwin' || !existsSync('/usr/bin/osascript')) {
    boQua += 1;
    console.log('  ⤼ BỎ QUA §G — máy không phải macOS (không tính là xanh)');
  } else {
    const ds = chayJxa(['danh-sach'], '');
    let giong: GiongMay[] = [];
    try { giong = JSON.parse(ds.stdout).giong; } catch { /* in dưới */ }
    check('danh-sach: mã 0 + JSON đọc được', ds.status === 0 && Array.isArray(giong), `${ds.status} ${ds.stderr}`);
    if (giong.length === 0) {
      boQua += 1;
      console.log('  ⤼ BỎ QUA phần đọc — máy không có giọng tiếng Việt (không tính là xanh)');
    } else {
      check('mọi mã giọng qua bộ lọc ký tự của Rust', giong.every((g) => /^[A-Za-z0-9._-]{1,200}$/.test(g.id)), giong.map((g) => g.id).join());
      const tot = xepGiong(giong)[0];
      console.log(`    giọng thử: ${tot.ten} (${tot.id}, bậc ${tot.chatLuong})`);
      const cau = CAU_MAU[0];
      const dich = join(tam, 'a.wav');
      const t0 = performance.now();
      const r = chayJxa(['tao', tot.id, '1', dich], cau);
      const ms = performance.now() - t0;
      let kq: { khung: number; tanSo: number } | null = null;
      try { kq = JSON.parse(r.stdout); } catch { /* in dưới */ }
      check('tao: mã 0 + JSON {khung, tanSo}', r.status === 0 && !!kq && kq.khung > 0 && kq.tanSo > 0, `${r.status} ${r.stderr} ${r.stdout}`);
      const w = existsSync(dich) ? docWav(dich) : null;
      check('file là WAV đọc được', w !== null);
      if (w && kq) {
        check('PCM 24-bit mono (khuôn 1 hoặc mở rộng)', (w.dinhDang === 1 || w.dinhDang === 0xfffe) && w.bit === 24 && w.kenh === 1, JSON.stringify({ ...w, duLieu: w.duLieu.length }));
        check('tần số file = tần số Rust nhận', w.tanSo === kq.tanSo, `${w.tanSo} vs ${kq.tanSo}`);
        check('số khung file = số khung Rust nhận (độ dài dải đúng từng mẫu)', w.duLieu.length / 3 === kq.khung, `${w.duLieu.length / 3} vs ${kq.khung}`);
        const giay = kq.khung / kq.tanSo;
        check('độ dài hợp lý cho câu mẫu (2–15 s)', giay > 2 && giay < 15, giay.toFixed(2));
        const toan = rmsDb(w);
        check('có tiếng (RMS > −40 dBFS)', toan > -40, toan.toFixed(1));
        const dau = rmsDb(w, 0, 0.3);
        check(`lời bắt đầu ngay (RMS 0,3 s đầu ${dau.toFixed(1)} dB, cả file ${toan.toFixed(1)} dB) ⇒ fade-in 1 s sẽ đè chữ đầu`, dau > toan - 12, `${dau.toFixed(1)} vs ${toan.toFixed(1)}`);
        console.log(`    đọc ${giay.toFixed(2)} s tiếng trong ${ms.toFixed(0)} ms (RTF ${(ms / 1000 / giay).toFixed(2)}, gồm khởi động osascript)`);
      }

      const lanh = join(tam, 'la.wav');
      const la = chayJxa(['tao', 'com.khong.co.giong.nay', '1', lanh], 'Xin chào');
      check('giọng lạ ⇒ mã 2, KHÔNG có file (không rơi về giọng mặc định như `say`)', la.status === 2 && !existsSync(lanh), `mã ${la.status}, file ${existsSync(lanh)}`);
      const rong = chayJxa(['tao', tot.id, '1', join(tam, 'rong.wav')], '  \n ');
      check('lời rỗng ⇒ mã 5, không file', rong.status === 5 && !existsSync(join(tam, 'rong.wav')), String(rong.status));
      const gach = chayJxa(['tao', tot.id, '1', join(tam, 'gach.wav')], '-e xin chào');
      check('lời mở đầu «-» vẫn đọc (lời đi qua STDIN)', gach.status === 0 && existsSync(join(tam, 'gach.wav')), `${gach.status} ${gach.stderr}`);
      const saiDoiSo = chayJxa(['tao', tot.id], 'x');
      check('sai đối số ⇒ mã 64', saiDoiSo.status === 64, String(saiDoiSo.status));
      const khongGhi = chayJxa(['tao', tot.id, '1', '/khong/co/thu/muc/nay/x.wav'], 'xin chào');
      check('không ghi được ⇒ mã 4', khongGhi.status === 4, String(khongGhi.status));
      const nhanh = chayJxa(['tao', tot.id, String(TOC_DO_MAX), join(tam, 'nhanh.wav')], CAU_MAU[1]);
      const cham = chayJxa(['tao', tot.id, '1', join(tam, 'cham.wav')], CAU_MAU[1]);
      const kN = nhanh.status === 0 ? JSON.parse(nhanh.stdout).khung : 0;
      const kC = cham.status === 0 ? JSON.parse(cham.stdout).khung : 0;
      check(`tốc độ ${TOC_DO_MAX} ngắn hơn 1,0 rõ rệt (< 85 %)`, kN > 0 && kC > 0 && kN < kC * 0.85, `${kN} vs ${kC}`);
    }
  }
} finally {
  rmSync(tam, { recursive: true, force: true });
}

console.log(`\n${hong.length === 0 ? '✓' : '✗'} check:tts:vi (thuần + bộ đọc): ${dem - hong.length}/${dem} phép xanh${boQua ? ` · ${boQua} phần BỎ QUA` : ''}${PHA ? ' · CHẾ ĐỘ PHÁ CỐ Ý' : ''}`);
if (hong.length) {
  for (const h of hong) console.log(`  ✗ ${h}`);
  process.exit(1);
}
