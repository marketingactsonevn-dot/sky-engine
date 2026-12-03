/**
 * GATE `check:cut:phude:nung` — SINH `.ass`, định dạng NUNG.
 *
 * ⚠️ BURNED FOR REAL once, not only compared as strings: full ffmpeg (`-vf ass=…`) burned 1920×1080 and
 * 1080×1920 frames from `.ass` files produced by the function below, and «Đức Bà» came out with every
 * diacritic, no boxes, at the bottom of the frame in both ratios. This gate does not run ffmpeg (it must
 * run offline in tens of milliseconds); it guards the invariants the eye CANNOT see.
 *
 * BỐN LỖ ĐƯỢC BỊT:
 *   1. **THIẾU `PlayResX/PlayResY`** ⇒ libass lấy kích thước khung THẬT làm khung chuẩn, và cùng
 *      một băng phụ đề nung lên 1920×1080 với 1080×1920 ra chữ HAI CỠ khác nhau. Đây là lỗi im
 *      lặng nhất của cả mũi: file nào cũng có chữ, chỉ là cỡ sai — và chỉ lộ khi Đại ca xuất một
 *      bản dọc cho điện thoại sau khi đã duyệt bản ngang.
 *   2. **Cỡ chữ đổi đơn vị.** `PlayResY` phải là 720 vì `OverlayItem.fontSize` của app đã khai
 *      đơn vị «px trên khung chuẩn 720». Đổi số ấy là hai panel kiểu chữ nói hai thứ tiếng.
 *   3. **Chữ người dùng phá cấu trúc file.** `{` mở khối lệnh override của ASS; một cue chứa `{`
 *      là đổi kiểu cả dòng hoặc gãy file. Dấu `\\` cũng vậy (`\\N` là lệnh ngắt dòng THẬT ngay
 *      trong ô Text).
 *   4. **Cue rác lọt tới libass** ⇒ chữ nhấp nháy một khung trên băng đã giao khách.
 *
 * PHÉP NGHỊCH (phải đỏ được): bỏ hai dòng `PlayResX`/`PlayResY` khỏi `sinhAss` ⇒ khối A đỏ.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { docSrt, sinhAss, mauAss, ASS_PLAY_RES_Y, LE_DOC_ASS, LE_NGANG_ASS, MAC_DINH_KIEU_PHU_DE, SAN_THOI_LUONG_CUE, digestPhuDe } from '../../src/cut/services/phuDeService';
import { buildCutArgs } from '../../src/cut/engine/ffmpegArgs';
import { coDongPhuDe, coGianOPhuDe, cuaSoCue, keoOPhuDe, khoiPhuDeXuatDuoc, khoiTaiGiay, oPhuDeTrongTam } from '../../src/cut/core/phuDeLane';
import type { BangPhuDe, CuePhuDe, KieuPhuDe } from '../../src/cut/services/phuDeService';
import {
  coChuPhuDe,
  cuePhuDeTaiGiay,
  hinhHocPhuDe,
  kieuChuPhuDe,
  ngatDongPhuDe,
} from '../../src/cut/services/phuDeSanKhau';
import type { VideoSegment } from '../../src/cut/types';
import { parseProjectDocument } from '../../src/cut/services/projectSchema';
import type { ProbeResult } from '../../src/cut/core/types';
import type { ClipAddIns } from '../../src/cut/engine/types';

const HERE = dirname(fileURLToPath(import.meta.url));
const APP = resolve(HERE, '..', '..');
const doc = (...p: string[]) => readFileSync(join(APP, ...p), 'utf8');

let passed = 0;
let failed = 0;
function check(label: string, ok: boolean, detail = ''): void {
  if (ok) {
    passed += 1;
    console.log(`  ✓ ${label}`);
  } else {
    failed += 1;
    console.log(`  ✗ ${label} — ${detail}`);
  }
}

const CUES = [
  { batDau: 0, ketThuc: 2.5, chu: 'Hôm nay chúng ta có mặt tại nhà thờ Đức Bà' },
  { batDau: 5, ketThuc: 8, chu: 'Cha xứ Phêrô Nguyễn Văn Bình chủ sự' },
];

console.log('─── A · PlayResX/PlayResY — thứ cứu video DỌC');
{
  const ngang = sinhAss(CUES, { fontSize: 34 }, { rong: 1920, cao: 1080 });
  const doc = sinhAss(CUES, { fontSize: 34 }, { rong: 1080, cao: 1920 });

  check('có PlayResY', /^PlayResY: \d+$/m.test(ngang), 'thiếu PlayResY — libass sẽ lấy khung thật làm chuẩn');
  check('có PlayResX', /^PlayResX: \d+$/m.test(ngang), 'thiếu PlayResX');
  check(
    `PlayResY = ${ASS_PLAY_RES_Y} (cùng đơn vị với OverlayItem.fontSize)`,
    new RegExp(`^PlayResY: ${ASS_PLAY_RES_Y}$`, 'm').test(ngang) && new RegExp(`^PlayResY: ${ASS_PLAY_RES_Y}$`, 'm').test(doc),
    'hai tỉ lệ khai hai PlayResY khác nhau, hoặc khác 720',
  );
  check('PlayResX đi theo TỈ LỆ khung: 16:9 → 1280', /^PlayResX: 1280$/m.test(ngang), ngang.match(/^PlayResX: \d+$/m)?.[0] ?? '');
  check('PlayResX đi theo TỈ LỆ khung: 9:16 → 405', /^PlayResX: 405$/m.test(doc), doc.match(/^PlayResX: \d+$/m)?.[0] ?? '');
  check(
    'DÒNG STYLE của hai tỉ lệ GIỐNG HỆT nhau (cỡ chữ không phụ thuộc khung)',
    ngang.split('\n').find((d) => d.startsWith('Style:')) === doc.split('\n').find((d) => d.startsWith('Style:')),
    'cỡ chữ đang bị suy từ kích thước khung — đúng cái bệnh mà PlayRes sinh ra để chữa',
  );
  check('vắng kích thước khung ⇒ rơi về 16:9, không ném lỗi', /^PlayResX: 1280$/m.test(sinhAss(CUES)));
}

console.log('\n─── B · Cấu trúc file: một Style, đủ Dialogue, đúng mốc');
{
  const ass = sinhAss(CUES, { fontSize: 40, color: '#ffcc00', strokeWidth: 3, strokeColor: '#101010', shadow: true, align: 'left' });
  check('có [Script Info] · [V4+ Styles] · [Events]', ['[Script Info]', '[V4+ Styles]', '[Events]'].every((s) => ass.includes(s)));
  check('ĐÚNG 1 dòng Style (một băng phụ đề = một kiểu chữ)', ass.split('\n').filter((d) => d.startsWith('Style:')).length === 1);
  check('số dòng Dialogue = số cue', ass.split('\n').filter((d) => d.startsWith('Dialogue:')).length === CUES.length);
  check('mốc ASS đúng dạng h:mm:ss.cc', /Dialogue: 0,0:00:00\.00,0:00:02\.50,/.test(ass), ass.split('\n').find((d) => d.startsWith('Dialogue:')) ?? '');
  check('cỡ chữ vào đúng ô Fontsize', /^Style: SKY,[^,]+,40,/m.test(ass));
  check('viền dày 3 vào ô Outline', /,1,3,2,1,/.test(ass), ass.split('\n').find((d) => d.startsWith('Style:')) ?? '');
  check('bật bóng ⇒ ô Shadow khác 0', /,1,3,2,/.test(ass));
  check('tắt bóng ⇒ ô Shadow = 0 (phép nghịch)', /,1,2,0,2,/.test(sinhAss(CUES, {})), sinhAss(CUES, {}).split('\n').find((d) => d.startsWith('Style:')) ?? '');
  check('canh trái ⇒ Alignment = 1', /,3,2,1,40,40,36,1$/m.test(ass));
  check('canh giữa (mặc định) ⇒ Alignment = 2', /,2,0,2,40,40,36,1$/m.test(sinhAss(CUES, {})));
}

console.log('\n─── C · Màu: ASS đảo kênh BGR và alpha NGƯỢC');
{
  // Hai cái bẫy trong một dòng chuyển đổi — nếu ai đó «dọn dẹp» thành RGB thì chữ vàng ra chữ xanh.
  check('#ffcc00 (vàng) → &H0000CCFF& (BGR, đặc)', mauAss('#ffcc00', '#ffffff') === '&H0000CCFF&', mauAss('#ffcc00', '#ffffff'));
  check('#ffffff → &H00FFFFFF& (alpha 00 = ĐẶC, không phải trong suốt)', mauAss('#ffffff', '#000000') === '&H00FFFFFF&', mauAss('#ffffff', '#000000'));
  check('độ đục 0,5 → alpha 80', mauAss('#000000', '#000000', 0.5) === '&H80000000&', mauAss('#000000', '#000000', 0.5));
  check('màu rác → rơi về mặc định, không sinh file gãy', mauAss('xanh lá cây', '#ffffff') === '&H00FFFFFF&', mauAss('xanh lá cây', '#ffffff'));
}

console.log('\n─── D · Chữ của người dùng không được phá cấu trúc file');
{
  const ass = sinhAss([{ batDau: 0, ketThuc: 2, chu: 'giá {đặc biệt} 50\\N phần trăm\nhàng hai' }]);
  const dong = ass.split('\n').find((d) => d.startsWith('Dialogue:')) ?? '';
  check('`{` và `}` bị thoát ⇒ không mở khối lệnh override', dong.includes('\\{đặc biệt\\}'), dong);
  check('`\\` của người gõ bị đổi thành `/` ⇒ không thành lệnh \\N giả', !dong.includes('50\\N '), dong);
  check('xuống dòng THẬT thành `\\N` của ASS', dong.endsWith('\\Nhàng hai'), dong);
  check('MỘT dòng Dialogue cho một cue nhiều dòng (xuống dòng không tách cue)', ass.split('\n').filter((d) => d.startsWith('Dialogue:')).length === 1);
}

console.log('\n─── E · Cue RỖNG không tới được libass — nhưng cue CÓ CHỮ thì phải tới');
{
  /* Đường đi thật: whisper → docSrt (lọc + chữa mốc) → sinhAss. Phép này đi TRỌN đường ấy.
     📌 HỢP ĐỒNG ĐỔI 31/08 (mũi F16). Bản cũ đòi «chỉ còn ĐÚNG 1 dòng Dialogue» — tức một cue
     0 giây CÓ CHỮ cũng bị vứt. Đo lại trên băng thật (§5.10 `do-that-31-08.srt`) thì cue 0 giây
     mang một CÂU THẬT, và vứt nó là mất trắng một dòng thoại của Đại ca — đúng lỗi «3 khúc chỉ
     ra 1 khúc». Nay hai thứ ấy tách đôi, và khối này canh CẢ HAI chiều. */
  const ban =
    '1\n00:00:00,000 --> 00:00:02,000\nCó chữ\n\n' +
    '2\n00:00:02,000 --> 00:00:02,000\nCâu mốc sập\n\n' +
    '3\n00:00:03,000 --> 00:00:05,000\n   \n';
  const ass = sinhAss(docSrt(ban));
  check('cue RỖNG KHÔNG có mặt trong .ass (rác thật — libass sẽ vẽ một dòng trống nhấp nháy)', !/Dialogue:[^\n]*,\s*$/m.test(ass), ass);
  check('cue mốc sập CÓ CHỮ thì PHẢI có mặt — vứt nó là mất một câu Đại ca đã nói', ass.includes('Câu mốc sập'), ass);
  check('còn ĐÚNG 2 dòng Dialogue (giữ 2 cue có chữ, bỏ 1 cue rỗng)', ass.split('\n').filter((d) => d.startsWith('Dialogue:')).length === 2, ass);
  check(
    'mốc sập đã được chữa trước khi vào .ass — KHÔNG dòng nào có đuôi bằng đầu',
    !/Dialogue: 0,(\d:\d\d:\d\d\.\d\d),\1,/.test(ass),
    ass,
  );
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * G · ĐỐT LÊN HÌNH — mắt lọc `ass=` CÓ TRONG ĐƯỜNG RENDER (mũi F12, 31/08)
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Khối này bịt cái lỗ mà nửa đầu mũi phụ đề để lại: `sinhAss` sinh
 * đúng file, ffmpeg đầy đủ đốt được nó bằng tay, nhưng `ffmpegArgs.ts` KHÔNG có mắt `ass=` nào —
 * nên bảng phụ đề đầy chữ, nút render xanh, và file ra không một dòng nào. Đây là đúng hình
 * dạng bẫy mà F4/F6/F10 đã trả giá ba lần ở cửa `planAddIns`, và F12 là mũi thứ tư.
 */
const PROBE_NUNG: ProbeResult = {
  durationSec: 600,
  sizeBytes: 1_000_000_000,
  formatName: 'mov,mp4,m4a,3gp,3g2,mj2',
  bitrateBps: 16_000_000,
  streams: [],
  video: { index: 0, codecType: 'video', codecName: 'h264', width: 1920, height: 1080, fps: 30 },
  audio: { index: 1, codecType: 'audio', codecName: 'aac', channels: 2, sampleRate: 48000 },
};

/** Đường `.ass` ĐÃ DỌN SÂN, đúng hình dạng `donSanPhuDe` trả về. */
const ASS = '/tmp/scene-splitter-merge-4242/sub_0.ass';
/** Đường ĐÃ DỌN SÂN của một `.cube` và một `.trf`, để dựng ca «đủ bốn mắt lọc hình». */
const CUBE = '/tmp/scene-splitter-merge-4242/lut_000000.cube';
const TRF = '/tmp/scene-splitter-merge-4242/stab_0.trf';
/** Một caption ĐÃ RASTER — `planAddIns` chỉ nung caption nào có `pngPath`. */
const CAPTION_NUNG = {
  text: 'Nguyễn & Khoa',
  startSec: 0,
  endSec: 5,
  positionX: 50,
  positionY: 80,
  fontSize: 32,
  color: '#ffffff',
  opacity: 1,
  pngPath: '/tmp/scene-splitter-caption/cap_0.png',
};

const argvCua = (addIns: ClipAddIns | null) =>
  buildCutArgs({
    inputPath: '/nguon/master.mp4',
    outputPath: '/ra/clip.mp4',
    start: 10,
    end: 20,
    mode: 'copy' as const,
    settings: { encoder: 'auto' as const, quality: 20, overwrite: true },
    probe: PROBE_NUNG,
    hwEncoder: null,
    addIns,
  });
const doThi = (argv: string[]) =>
  argv.includes('-filter_complex') ? argv[argv.indexOf('-filter_complex') + 1] : '';

console.log('\n─── N · Dòng thoại dài KHÔNG được chạy ra ngoài khung DỌC');
{
  /* A measurement, not a precaution: both ratios were burned with full ffmpeg and frames extracted.
     `WrapStyle: 2` gave a perfect LANDSCAPE frame and a PORTRAIT frame that lost both ends of the line —
     9:16 `PlayResX` is 405 and a PhoWhisper line (`-ml 42`) is longer. The bug exists ONLY in portrait,
     so it slips through when reviewers look at landscape first. */
  const ass = sinhAss(CUES, { fontSize: 34 }, { rong: 1080, cao: 1920 });
  check(
    '`WrapStyle: 0` — libass TỰ xuống hàng và cân hai dòng',
    /^WrapStyle: 0$/m.test(ass),
    `${ass.split('\n').find((d) => d.startsWith('WrapStyle')) ?? 'thiếu hẳn WrapStyle'} — ` +
      `WrapStyle 2 nghĩa là «chỉ ngắt ở \\N», tức một dòng 44 ký tự chạy thẳng ra ngoài khung dọc`,
  );
  check(
    'ngắt CỨNG bằng `\\N` vẫn còn nguyên (WrapStyle chỉ quyết định lúc KHÔNG có \\N)',
    sinhAss([{ batDau: 0, ketThuc: 2, chu: 'hàng một\nhàng hai' }]).includes('hàng một\\Nhàng hai'),
    'đổi WrapStyle không được đụng tới dòng Đại ca đã tự ngắt tay',
  );
}

console.log('\n─── G · Bật phụ đề ⇒ file ra PHẢI đổi (cửa `planAddIns`)');
{
  const tron = argvCua(null);
  const co = argvCua({ phuDe: { soCue: 12, assPath: ASS } });

  check(
    'clip TRƠN vẫn đi đường `-c copy` (mẫu khác rỗng — nếu không phép dưới không thể trượt)',
    tron.includes('-c') && tron.includes('copy') && !tron.includes('-filter_complex'),
    tron.join(' '),
  );
  check(
    'clip CHỈ có phụ đề KHÔNG còn đi `-c copy` — cửa `planAddIns` đã nới cho mũi thứ tư',
    !doThi(co).includes('undefined') && co.includes('-filter_complex'),
    `argv = ${co.join(' ')} — đây là bẫy «công tắc sáng, file y hệt» mà F4/F6/F10 đã trả giá ba lần`,
  );
  check(
    'và filtergraph của nó CÓ mắt `ass=` trỏ đúng file đã dọn sân',
    doThi(co).includes(`ass=${ASS}`),
    doThi(co),
  );
}

console.log('\n─── H · Vị trí mắt `ass=`: sau chống rung, sau màu, TRƯỚC chữ tay');
{
  const day = doThi(
    argvCua({
      chongRung: { muc: 'manh', trfPath: TRF },
      lut: { id: 'seoul/Peach 01', cuongDo: 1, cubePath: CUBE },
      phuDe: { soCue: 3, assPath: ASS },
      text: [CAPTION_NUNG],
    }),
  );

  const iStab = day.indexOf('vidstabtransform');
  const iLut = day.indexOf('lut3d');
  const iAss = day.indexOf('ass=');
  const iOverlay = day.indexOf('overlay=');

  check(
    'ca thử có ĐỦ bốn mắt lọc (mẫu khác rỗng)',
    iStab >= 0 && iLut >= 0 && iAss >= 0 && iOverlay >= 0,
    `chuỗi = ${day} — thiếu một mắt thì phép thứ tự không thể trượt`,
  );
  check(
    '`ass=` đứng SAU `lut3d`',
    iLut >= 0 && iAss >= 0 && iLut < iAss,
    `chuỗi = ${day} — đốt chữ TRƯỚC khi nhuộm là nhuộm luôn chữ: Đại ca chọn #ffffff một lần ` +
      `cho cả băng mà mỗi clip ra một màu phụ đề khác, tuỳ LUT của clip ấy`,
  );
  check(
    '`ass=` đứng SAU `vidstabtransform`',
    iStab >= 0 && iAss >= 0 && iStab < iAss,
    `chuỗi = ${day} — đốt chữ trước khi nắn hình ⇒ phụ đề nghiêng và trôi theo từng cú giật máy quay`,
  );
  check(
    '`ass=` đứng TRƯỚC mọi `overlay` (chữ Đại ca KÉO TAY nằm trên chữ máy tự đặt ở đáy khung)',
    iAss >= 0 && iOverlay >= 0 && iAss < iOverlay,
    `chuỗi = ${day} — libass luôn đặt phụ đề ở đáy khung; chồng nhau thì thứ sửa được phải nằm trên`,
  );
  check(
    'nó nối đúng vào nhãn ra của `lut3d` và đẻ nhãn riêng (không cướp nhãn của vòng caption)',
    /\[vlut\]ass=[^;\]]+\[vsub\]/.test(day),
    `chuỗi = ${day}`,
  );
  check(
    'MỘT mắt lọc cho CẢ băng, không phải một `overlay` mỗi dòng',
    (day.match(/ass=/g) ?? []).length === 1,
    `chuỗi = ${day} — 400 dòng thoại qua đường PNG là 400 \`-i\` và 400 \`overlay\``,
  );
}

console.log('\n─── I · Lưới cuối: đường `.ass` chưa dọn sân KHÔNG bao giờ lọt xuống ffmpeg');
{
  // `TMPDIR` là thư mục của HỆ, không của app: một máy khách có dấu cách trong đường tạm là ca
  // CÓ THẬT. `ass=` unescape hai lần y như `lut3d=file=`, và hỏng ở đây là ffmpeg bỏ CẢ CLIP.
  const banDau = argvCua({ phuDe: { soCue: 3, assPath: '/tmp/Ổ Đĩa Ngoài/sub 0.ass' } });
  check(
    'đường có DẤU CÁCH bị bỏ ⇒ clip về `-c copy`, không ném một filtergraph gãy vào ffmpeg',
    !banDau.includes('-filter_complex'),
    banDau.join(' '),
  );
  const chuaDon = argvCua({ phuDe: { soCue: 3 } });
  check(
    'phụ đề CHƯA dọn sân (`assPath` vắng) ⇒ không nén lại để chẳng đốt chữ nào',
    !chuaDon.includes('-filter_complex'),
    chuaDon.join(' '),
  );
  check(
    '`assPath` chỉ được vào chuỗi khi qua LƯỚI, không phải khi có mặt (đọc mã, không đoán)',
    /DUONG_ASS_AN_TOAN\.test\(phuDe\.assPath\)/.test(doc('src', 'cut', 'engine', 'ffmpegArgs.ts')),
    'ffmpegArgs.ts không còn phép kiểm đường `.ass` — xem `phuDeDungDuoc`',
  );
}

console.log('\n─── K · Phụ đề SỐNG QUA một lần đóng app (file dự án)');
{
  /* Đây là món nợ thứ hai của §5.10: trước hôm nay `projectSchema.ts` không đọc `subtitles`,
     nên nghe cả băng 40 phút rồi sửa tay 300 dòng, đóng app, mở lại là TRẮNG. Bộ ghi spread
     nguyên segment nên nửa GHI đã đúng sẵn; phép dưới đi trọn vòng ghi → đọc. */
  const clip = {
    id: 'c1',
    startTime: 0,
    endTime: 12,
    timelineStart: 0,
    tag: 'A1',
    isRetained: true,
    subtitles: {
      cues: [
        { batDau: 0, ketThuc: 2.5, chu: 'Cha xứ Phêrô chủ sự' },
        { batDau: 2.5, ketThuc: 2.5, chu: 'cue 0 giây — rác' },
        { batDau: 3, ketThuc: 5, chu: 'hàng thật thứ hai' },
      ],
      kieu: { fontSize: 40, color: '#ffcc00', fontFamily: 'serif', align: 'center' },
      tenRieng: [{ tim: 'phê lô', thay: 'Phêrô' }],
      ngonNgu: 'vi',
    },
  };
  const goi = (segment: Record<string, unknown>) =>
    JSON.stringify({
      format: 'fastcut-project',
      version: 2,
      savedAt: new Date().toISOString(),
      appVersion: '4.2.0',
      sources: [{ id: 's1', path: '/nguon/master.mp4', name: 'master.mp4', sizeBytes: 1 }],
      segments: [segment],
      overlays: [],
      musicTracks: [],
      settings: {},
    });

  const lai = parseProjectDocument(goi(clip)).segments[0];
  check('băng phụ đề SỐNG QUA vòng ghi → đọc', !!lai.subtitles, JSON.stringify(lai));
  check(
    'đúng NỘI DUNG từng dòng, không phải một băng rỗng cho có',
    lai.subtitles?.cues[0]?.chu === 'Cha xứ Phêrô chủ sự',
    JSON.stringify(lai.subtitles),
  );
  check(
    'cue 0 giây bị LỌC ở cửa vào — cùng sàn mà `docSrt` dùng, không phải một số chép tay',
    lai.subtitles?.cues.length === 2,
    JSON.stringify(lai.subtitles?.cues),
  );
  check('KIỂU CHỮ sống theo (cỡ + màu + họ chữ)', lai.subtitles?.kieu?.fontSize === 40 && lai.subtitles?.kieu?.color === '#ffcc00' && lai.subtitles?.kieu?.fontFamily === 'serif', JSON.stringify(lai.subtitles?.kieu));
  check('SỔ TÊN RIÊNG sống theo (không phải gõ lại cả sổ mỗi lần mở dự án)', lai.subtitles?.tenRieng?.[0]?.thay === 'Phêrô', JSON.stringify(lai.subtitles?.tenRieng));

  /* PHÉP NGHỊCH — file sửa tay / file của một bản app sau. Cái sai bị BỎ, cái lành ở lại, và
     KHÔNG ném: mở dự án ra thấy thiếu một dòng thì sửa được, thấy «file dự án hỏng» thì mất buổi. */
  const ban = parseProjectDocument(
    goi({
      ...clip,
      subtitles: {
        cues: [
          { batDau: 0, ketThuc: 2, chu: 'dòng lành' },
          { batDau: 'hai', ketThuc: 4, chu: 'mốc không phải số' },
          { batDau: 5, ketThuc: 7, chu: 12345 },
        ],
        kieu: { fontFamily: 'comic-sans-mọi-nơi', color: 'đỏ tươi', fontSize: 9000 },
      },
    }),
  ).segments[0];
  check('cue có mốc KHÔNG PHẢI SỐ bị bỏ (nếu không: `Dialogue: 0,NaN:NaN…`)', ban.subtitles?.cues.length === 1, JSON.stringify(ban.subtitles?.cues));
  check('họ chữ LẠ bị bỏ (libass không thấy tên font ⇒ rơi về mặc định IM LẶNG, chữ khác cỡ)', ban.subtitles?.kieu?.fontFamily === undefined, JSON.stringify(ban.subtitles?.kieu));
  check('màu KHÔNG phải `#rrggbb` bị bỏ, cỡ chữ ngoài miền nhìn được bị bỏ', ban.subtitles?.kieu?.color === undefined && ban.subtitles?.kieu?.fontSize === undefined, JSON.stringify(ban.subtitles?.kieu));
  check('một cue lành vẫn còn ⇒ bỏ cái sai, KHÔNG ném cả dự án', ban.subtitles?.cues[0]?.chu === 'dòng lành', JSON.stringify(ban.subtitles));
  check(
    'băng KHÔNG còn dòng nào ⇒ trả về vắng, không phải `{cues: []}` (ô 13 sẽ stale mãi mãi)',
    parseProjectDocument(goi({ ...clip, subtitles: { cues: [] } })).segments[0].subtitles === undefined,
    'một băng rỗng sống sót là mọi clip ấy stale sau mỗi lần mở dự án',
  );
}

console.log('\n─── L · Sổ dọn sân `.ass`: nhớ theo NỘI DUNG, và quên đúng lúc');
{
  const stage = doc('src', 'cut', 'services', 'phuDeStage.ts');
  const xuat = doc('src', 'cut', 'services', 'mediaExportService.ts');
  check('[phuDeStage.ts] đọc được mã nguồn (mẫu khác rỗng)', stage.length > 500, `${stage.length} ký tự`);
  check(
    '[phuDeStage.ts] KHÔNG đẻ lệnh Rust mới — mượn `stage_merge_dir` + `save_text_file`',
    stage.includes("invoke<string>('stage_merge_dir')") && stage.includes("'save_text_file'") && !/invoke<[^>]*>\('stage_(?!merge_dir)/.test(stage),
    'một lệnh IPC thứ ba chỉ để ghi chữ vào một thư mục là thêm một sân không ai dọn',
  );
  check(
    '[mediaExportService.ts] khoá sổ mang CON DẤU NỘI DUNG (`digestPhuDe`), không mang id clip',
    /ghi\(\s*`\$\{digestPhuDe\(bang, macDinhDuAn\)\}/.test(xuat),
    'nhớ theo clip là sửa một tên riêng rồi render lại vẫn ra file CŨ — băng giao khách có chữ sai',
  );
  check(
    '[mediaExportService.ts] khoá sổ mang cả TỈ LỆ KHUNG (cùng lời thoại, khung dọc ≠ khung ngang)',
    /digestPhuDe\(bang, macDinhDuAn\)\}@\$\{khung\.rong/.test(xuat),
    'hai tỉ lệ dùng chung một `.ass` là PlayResX sai một bên ⇒ chữ sai cỡ, đúng bệnh khối A canh',
  );
  check(
    '[mediaExportService.ts] gọi `quenSanPhuDe()` ở lượt dọn cuối lô',
    xuat.includes('quenSanPhuDe()'),
    'sổ sống lâu hơn thư mục ⇒ lô sau nạp `ass=<file đã bị xoá>` ⇒ ffmpeg bỏ cả clip',
  );
  check(
    '[mediaExportService.ts] lượt ghi `.ass` chạy TRƯỚC `onPlan`',
    xuat.indexOf('stagePlanPhuDe(plan') < xuat.indexOf('request.onPlan?.(plan)') &&
      xuat.indexOf('stagePlanPhuDe(plan') > 0,
    'announce trước rồi mới ghi là báo cho Đại ca một con số app không giữ',
  );
  check(
    '[mediaExportService.ts] nhóm gộp nhận MỘT CÂU, không im lặng bỏ qua',
    xuat.includes('cauChuaLamNhomGop') && /Take the clip out of the group to burn its subtitles/.test(xuat),
    'bỏ qua im lặng ở nhóm gộp là đúng cái bẫy cửa `planAddIns` được nới để chữa',
  );
}

console.log('\n─── M · Khối chỉnh kiểu chữ trên panel: có mặt, và KHÔNG hứa thứ `ass=` không làm được');
{
  const panel = doc('src', 'cut', 'components', 'PhuDeInspector.tsx');
  /* Cả gốc LẪN mảnh: chữ mới của Fast Cut ghi vào `i18n.cut.ts` từ 04/09, đọc mỗi `i18n.ts` là
     tra hụt đúng những khoá vừa thêm. */
  const tuDien = doc('src', 'lib', 'i18n.ts') + doc('src', 'lib', 'i18n.cut.ts');
  check('[PhuDeInspector.tsx] đọc được mã nguồn (mẫu khác rỗng)', panel.length > 2000, `${panel.length} ký tự`);
  for (const [ten, dau] of [
    ['cỡ chữ', 'data-phu-de-font-size'],
    ['họ chữ', 'data-phu-de-font'],
    ['độ dày viền', 'data-phu-de-stroke'],
    ['canh lề', 'data-phu-de-align'],
  ] as const) {
    check(`có ô ${ten} ghi vào \`kieu\``, panel.includes(dau), `thiếu ${dau} — trường ${ten} chỉ sống trong con dấu mà không ai đặt được`);
  }
  check(
    'có ô màu chữ và ô đổ bóng',
    /ghiKieu\(\{ color: hex \}\)/.test(panel) && /ghiKieu\(\{ shadow:/.test(panel),
    'thiếu màu chữ hoặc đổ bóng',
  );
  /* 04/09: «vị trí» nay là thứ `ass=` LÀM ĐƯỢC — Dưới/Giữa/Trên qua `Alignment` +
     `MarginV` — nên panel PHẢI có ô ấy, và vẫn KHÔNG được hứa một ô positionX/Y tự do. */
  check(
    'có ô VỊ TRÍ Dưới/Giữa/Trên (`data-phu-de-vi-tri`) ghi vào `kieu.viTri`, KHÔNG phải positionX/Y',
    panel.includes('data-phu-de-vi-tri') && /ghiKieu\(\{ viTri:/.test(panel) && !/ghiKieu\(\{\s*position/.test(panel),
    'thiếu ô vị trí, hoặc panel đang hứa một thứ mắt lọc `ass=` không làm được',
  );
  check(
    'họ chữ là Ô CHỌN KHOÁ (ba họ chung + tập `FONT_PHU_DE_VIET` có dấu tiếng Việt), không ô gõ tự do',
    panel.includes('FONT_PHU_DE_VIET') && panel.includes('<Select') && !/kieu\.fontFamily.*<Input/s.test(panel),
    'một ô gõ tự do ở đây là chữ ra khác cỡ trên băng đã giao mà không gate nào đỏ',
  );
  /* ═══ MỘT NGUỒN SỰ THẬT CHO MẶC ĐỊNH — sửa F13 (31/08) ═══
     Phép cũ đọc ba con SỐ trong mã panel (`fontSize: 34`…). Nó bắt được đúng một nửa cái bẫy:
     panel chép sai. Nửa còn lại — `sinhAss` đổi mặc định mà panel không biết — nó không bao giờ
     bắt được, vì nó không hề đọc `sinhAss`. Nay bốn số ấy sống ở `MAC_DINH_KIEU_PHU_DE` và cả
     hai bên cùng đọc, nên phép thử đổi thành hai câu MẠNH HƠN: (a) panel không được chép tay
     nữa, (b) file `.ass` sinh ra khi Đại ca chưa chỉnh gì phải MANG ĐÚNG bốn số ấy — đo trên
     chuỗi ra thật, không đo trên mã nguồn. */
  check(
    'panel ĐỌC mặc định chung, không chép tay bốn số',
    /KIEU_MAC_DINH = MAC_DINH_KIEU_PHU_DE/.test(panel) && !/fontSize: 34/.test(panel),
    'chép tay là hai bản để lệch nhau — panel nói «chưa có viền» trong khi file ra CÓ viền 2px',
  );
  {
    const styleTrong = sinhAss([{ batDau: 0, ketThuc: 1, chu: 'a' }])
      .split('\n')
      .find((d) => d.startsWith('Style: SKY'))!;
    const o = styleTrong.split(',');
    check(
      'băng CHƯA CHỈNH GÌ nung ra đúng bốn mặc định + hai lề của `MAC_DINH_KIEU_PHU_DE`',
      o[2] === String(MAC_DINH_KIEU_PHU_DE.fontSize) &&
        o[3] === mauAss(MAC_DINH_KIEU_PHU_DE.color, '#ffffff') &&
        o[16] === String(MAC_DINH_KIEU_PHU_DE.strokeWidth) &&
        o[5] === mauAss(MAC_DINH_KIEU_PHU_DE.strokeColor, '#000000') &&
        styleTrong.endsWith(`,${LE_NGANG_ASS},${LE_NGANG_ASS},${LE_DOC_ASS},1`),
      `dòng Style rơi về số khác hằng chung: ${styleTrong}`,
    );
  }
  check(
    'kiểu chữ ghi vào `bang.kieu` (nửa sau ô 13 con dấu), KHÔNG thành một trường riêng trên clip',
    /ghiBang\(\{ \.\.\.bang, kieu: \{ \.\.\.bang\.kieu/.test(panel),
    'tách khỏi băng là đổi cỡ chữ mà con dấu không đổi ⇒ app bảo «file cũ còn khớp»',
  );
  /*
   * PHÉP THỬ NÀY TỪNG CANH MỘT CÁI XÁC. Nó hỏi từ điển có câu «Three system
   * fonts checked for Vietnamese accents…» không; panel đã đổi lời thành «Fonts checked for
   * Vietnamese accents on this Mac…» và chuyển sang mảnh `i18n.cut.ts`, nhưng phép vẫn XANH vì
   * câu cũ còn nằm chết trong `i18n.ts`. Tức là nó canh đúng thứ KHÔNG ai hiện lên màn hình, và
   * giữ một khoá mồ côi sống chỉ để làm vừa lòng chính nó.
   *
   * Nay lấy THẲNG câu panel đang hiện rồi mới tra từ điển: đổi lời mà quên bản dịch là đỏ ngay,
   * và câu hỏi không thể cũ đi theo thời gian nữa.
   */
  const tuKhoiFont = panel.slice(panel.indexOf("label={t('Font')}"));
  const cauFont = /info=\{t\('((?:[^'\\]|\\.)+)'\)\}/.exec(tuKhoiFont);
  check(
    'chuỗi giải thích ô chọn font (chữ panel ĐANG hiện) có bản dịch tiếng Việt trong từ điển',
    cauFont !== null && tuDien.includes(cauFont[1]),
    cauFont === null
      ? 'không tìm thấy `info={t(…)}` của ô chọn font — panel đổi khuôn, cập nhật phép thử'
      : `thiếu bản dịch ⇒ hiện nguyên tiếng Anh giữa panel tiếng Việt: «${cauFont[1].slice(0, 60)}»`,
  );
}

// ══════════════════════════════════════════════════════════════════════════════════════════
console.log('\n─── O · HÀNG PHỤ ĐỀ TRÊN TIMELINE (mũi F13 — lỗi ① Đại ca báo)');
// ══════════════════════════════════════════════════════════════════════════════════════════
{
  const clip = (over: Partial<VideoSegment>): VideoSegment =>
    ({
      id: 'x',
      startTime: 0,
      endTime: 10,
      timelineStart: 0,
      tag: 'A1',
      isRetained: true,
      ...over,
    }) as VideoSegment;

  const bang = (cues: Array<[number, number, string]>) => ({
    cues: cues.map(([batDau, ketThuc, chu]) => ({ batDau, ketThuc, chu })),
  });

  /* ĐẦU CLIP KHÔNG PHẢI GỐC THƯỚC — phép nặng nhất của khối này. Cue mang mốc TƯƠNG ĐỐI CLIP;
     quên cộng `timelineStart` là mọi dòng thoại của clip thứ hai trở đi vẽ chồng lên clip đầu,
     mà băng thử một-clip-tại-gốc thì không bao giờ lộ ra. */
  const hai = [
    clip({ id: 'c1', timelineStart: 0, endTime: 10, subtitles: bang([[1, 2, 'một']]) }),
    clip({ id: 'c2', timelineStart: 100, endTime: 10, subtitles: bang([[1, 2, 'hai']]) }),
  ];
  const o = oPhuDeTrongTam(hai, 0, 1000);
  check(
    'cue cộng ĐẦU CLIP, không đứng ở gốc thước',
    o.length === 2 && o[0].batDau === 1 && o[1].batDau === 101,
    JSON.stringify(o.map((x) => x.batDau)),
  );

  /* Luật 1 của file: `ass=` chạy SAU khi clip đã cắt. */
  const trim = [clip({ id: 'c1', endTime: 4, subtitles: bang([[1, 2, 'trong'], [3.5, 6, 'vắt'], [5, 6, 'ngoài']]) })];
  const oTrim = oPhuDeTrongTam(trim, 0, 1000);
  check(
    'cue SAU đuôi clip biến mất, cue VẮT qua đuôi bị cắt tại đuôi',
    oTrim.length === 2 && oTrim[1].chu === 'vắt' && oTrim[1].ketThuc === 4,
    JSON.stringify(oTrim),
  );

  check(
    'clip bỏ tick / thanh nguồn / section header KHÔNG đóng góp dòng nào',
    oPhuDeTrongTam(
      [
        clip({ id: 'a', isRetained: false, subtitles: bang([[1, 2, 'x']]) }),
        clip({ id: 'b', isSource: true, subtitles: bang([[1, 2, 'x']]) }),
        clip({ id: 'c', isGroup: true, subtitles: bang([[1, 2, 'x']]) }),
      ],
      0,
      1000,
    ).length === 0,
    'lane hứa chữ trên một clip không có mặt trong bất kỳ file ra nào',
  );

  check(
    'cửa sổ nhìn cắt bớt (ảo hoá) — băng 800 cue không vẽ 800 nút DOM',
    oPhuDeTrongTam([clip({ id: 'c1', endTime: 100, subtitles: bang([[1, 2, 'a'], [50, 51, 'b'], [90, 91, 'c']]) })], 45, 60)
      .map((x) => x.chu)
      .join('') === 'b',
    'ảo hoá hỏng',
  );

  check(
    'MỌI cue nằm sau đuôi clip ⇒ `coDongPhuDe` FALSE (lane không hiện một dải rỗng)',
    coDongPhuDe([clip({ id: 'c1', endTime: 3, subtitles: bang([[5, 6, 'ngoài']]) })]) === false &&
      coDongPhuDe([clip({ id: 'c1', endTime: 3, subtitles: bang([[1, 2, 'trong']]) })]) === true,
    'lane chiếm 32px để không nói gì',
  );
}

// ══════════════════════════════════════════════════════════════════════════════════════════
console.log('\n─── P · CHỮ TRÊN KHUNG XEM TRƯỚC KHỚP CHỮ SẼ ĐỐT (mũi F13 — lỗi ② Đại ca báo)');
// ══════════════════════════════════════════════════════════════════════════════════════════
{
  const cues = [
    { batDau: 0, ketThuc: 2, chu: 'câu một' },
    { batDau: 2, ketThuc: 4, chu: 'câu hai' },
  ];
  /* NỬA MỞ. Tại đúng mốc nối, cue SAU phải thắng — không thì mối nối nhấp nháy một khung chữ cũ,
     và đó là loại lỗi chỉ thấy khi phát chứ không thấy khi tua. */
  check(
    'cue tại giây: nửa mở [batDau, ketThuc) — mốc nối thuộc về cue SAU',
    cuePhuDeTaiGiay(cues, 0)?.chu === 'câu một' &&
      cuePhuDeTaiGiay(cues, 2)?.chu === 'câu hai' &&
      cuePhuDeTaiGiay(cues, 4) === null,
    'nhấp nháy ở mối nối',
  );

  const khoi = khoiPhuDeXuatDuoc([
    { id: 'c1', startTime: 0, endTime: 10, timelineStart: 100, tag: 'A', isRetained: true, subtitles: { cues } } as VideoSegment,
  ]);
  const tai = khoiTaiGiay(khoi, 102.5);
  check(
    'đầu đọc trên thước → giây thứ mấy CỦA CLIP (phép trừ duy nhất đổi hai hệ mốc)',
    tai?.giayTrongClip === 2.5 && khoiTaiGiay(khoi, 99) === null && khoiTaiGiay(khoi, 110) === null,
    JSON.stringify(tai),
  );

  /* Bốn mặc định của preview PHẢI là bốn mặc định của `sinhAss` — cùng hằng, đo lại ở đây vì đây
     là chỗ chúng đi vào PIXEL. `pill: false` vì ASS BorderStyle 1 không vẽ nền. */
  const kieuTrong = kieuChuPhuDe(undefined);
  check(
    'kiểu chữ preview rơi về ĐÚNG mặc định chung, và KHÔNG vẽ pill (ASS BorderStyle 1 không có nền)',
    kieuTrong.pill === false &&
      kieuTrong.color === MAC_DINH_KIEU_PHU_DE.color &&
      kieuTrong.strokeWidth === MAC_DINH_KIEU_PHU_DE.strokeWidth &&
      kieuTrong.strokeColor === MAC_DINH_KIEU_PHU_DE.strokeColor &&
      kieuTrong.align === MAC_DINH_KIEU_PHU_DE.align,
    JSON.stringify(kieuTrong),
  );

  /* `PlayResY` = 720 nên khung 720px ⇒ tỉ lệ 1: con số Đại ca gõ trong panel LÀ số px trên khung
     chuẩn, ở cả hai đầu. Khung 1440 ⇒ gấp đôi. */
  check(
    'cỡ chữ preview = cỡ chữ panel × (chiều cao khung / PlayResY)',
    coChuPhuDe(undefined, ASS_PLAY_RES_Y) === MAC_DINH_KIEU_PHU_DE.fontSize &&
      coChuPhuDe({ fontSize: 50 }, ASS_PLAY_RES_Y * 2) === 100,
    'preview và libass vẽ hai cỡ chữ khác nhau',
  );

  /* Hàm đo giả: mỗi ký tự nửa em. Đủ để soi HÌNH HỌC, và cố ý không phụ thuộc font máy — gate
     phải cho cùng một kết quả trên máy khách. */
  const do_ = (fs: number) => (chuoi: string) => chuoi.length * fs * 0.5;
  const khung = { x: 0, y: 0, width: 1280, height: 720 }; // tỉ lệ 1: mọi số ASS đọc thẳng ra px
  const hh = hinhHocPhuDe(khung, 'abc', undefined, kieuTrong, do_(MAC_DINH_KIEU_PHU_DE.fontSize));
  check(
    'ĐÁY khung: mép dưới khối chữ cách đáy đúng MarginV — libass neo \\an 1·2·3 ở hàng dưới',
    hh !== null && Math.abs(hh.box.y + hh.box.h - (khung.height - LE_DOC_ASS)) < 1e-9,
    JSON.stringify(hh?.box),
  );
  check(
    'canh giữa ⇒ hộp giữa khung',
    hh !== null && Math.abs(hh.box.x + hh.box.w / 2 - khung.width / 2) < 1e-9,
    JSON.stringify(hh?.box),
  );
  const trai = hinhHocPhuDe(khung, 'abc', undefined, { ...kieuTrong, align: 'left' }, do_(34));
  const phai = hinhHocPhuDe(khung, 'abc', undefined, { ...kieuTrong, align: 'right' }, do_(34));
  check(
    'canh trái/phải đứng cách mép đúng MarginL/MarginR của dòng `Style:`',
    trai !== null &&
      phai !== null &&
      Math.abs(trai.box.x - LE_NGANG_ASS) < 1e-9 &&
      Math.abs(khung.width - (phai.box.x + phai.box.w) - LE_NGANG_ASS) < 1e-9,
    JSON.stringify([trai?.box.x, phai?.box.x]),
  );

  /* WrapStyle 0 — §5.11 ④: một dòng PhoWhisper (-ml 42) dài hơn cả PlayResX của khung DỌC, nên
     preview phải xuống hàng ở đúng những câu libass sẽ xuống hàng. Không khớp từng chữ (nói rõ ở
     đầu `phuDeSanKhau.ts`), nhưng SỐ DÒNG thì phải khớp. */
  check(
    'ngắt dòng: câu dài hơn bề ngang cho phép thì xuống hàng, câu ngắn thì không',
    ngatDongPhuDe(['aa bb cc dd'], 5, (x) => x.length).join('|') === 'aa bb|cc dd' &&
      ngatDongPhuDe(['aa bb'], 100, (x) => x.length).join('|') === 'aa bb' &&
      ngatDongPhuDe(['motchudaihoncakhung'], 5, (x) => x.length).join('|') === 'motchudaihoncakhung',
    'preview một dòng / băng ra hai dòng — đúng cái lỗi FC-06 đã trả giá một lần',
  );

  /* Khung DỌC. `hinhHocPhuDe` dùng tỉ lệ theo CHIỀU CAO, y như libass với PlayResY cố định — nên
     bản dọc phải ra cùng cỡ chữ với bản ngang, không nhỏ đi theo bề ngang. */
  const doc = hinhHocPhuDe({ x: 0, y: 0, width: 405, height: 720 }, 'abc', undefined, kieuTrong, do_(34));
  check(
    'khung DỌC: cỡ chữ và lề dưới y hệt khung ngang (bẫy PlayResX của §5.11 ④)',
    doc !== null && hh !== null && doc.fontSizePx === hh.fontSizePx && Math.abs(doc.box.y - hh.box.y) < 1e-9,
    JSON.stringify([doc?.fontSizePx, hh?.fontSizePx]),
  );
}

// ══════════════════════════════════════════════════════════════════════════════════════════
console.log('\n─── Q · NỐI DÂY: <Timeline> THẬT có vẽ hàng phụ đề ra không');
// ══════════════════════════════════════════════════════════════════════════════════════════
/* Khối O đo TOÁN, khối này đo MÀN HÌNH. Cần cả hai và không cái nào thay được cái nào: Đại ca
   báo «chưa hiện layer caption vào timeline» — một hàm thuần trả đúng mảng ô mà JSX quên vẽ thì
   vẫn là đúng cái lỗi ấy. Cùng khuôn nối dây mà `verify-tach-tieng.ts` §7 đã dựng cho lane Audio. */
{
  const { moMoiTruong } = await import('./dom-that');
  const { win } = moMoiTruong();
  const React = await import('react');
  const { act } = React;
  const { createRoot } = await import('react-dom/client');
  const { useStore } = await import('../../src/cut/store/useStore');
  const { Timeline } = await import('../../src/cut/components/Timeline/Timeline');

  const st = useStore.getState();
  st.clearAll();
  st.setVideoSource('blob:http://localhost/A', 'nguon-A.mp4', 600);
  const clipTron = {
    id: 'c1',
    startTime: 0,
    endTime: 30,
    timelineStart: 0,
    tag: 'C1',
    isRetained: true,
    overlayIds: [],
    musicIds: [],
  };
  useStore.setState({ segments: [clipTron] as never });

  const host = win.document.createElement('div');
  win.document.body.appendChild(host);
  const root = createRoot(host);
  await act(async () => {
    root.render(React.createElement(Timeline));
  });

  const nhan = () => host.querySelector('[data-lane-label="phude"]') as HTMLElement | null;
  const lane = () => host.querySelector('[data-lane="phude"]') as HTMLElement | null;
  const oCue = () => Array.from(host.querySelectorAll('[data-phu-de-o]')) as HTMLElement[];

  /* CHƯA NGHE RA CHỮ ⇒ KHÔNG CÓ HÀNG NÀO. Đây là nửa «đừng ăn mất pixel của khung xem trước»
     của quyết định ẩn-hẳn; không có phép này thì một hàng rỗng lặng lẽ quay lại. */
  check('clip chưa có phụ đề ⇒ KHÔNG có hàng phụ đề (0 px, không phải dải rỗng 32 px)',
    nhan() === null && lane() === null);

  await act(async () => {
    useStore.getState().updateSegment('c1', {
      subtitles: {
        cues: [
          { batDau: 1, ketThuc: 3, chu: 'dòng một' },
          { batDau: 4, ketThuc: 6, chu: 'dòng hai' },
          { batDau: 40, ketThuc: 42, chu: 'sau đuôi clip' },
        ],
      },
    } as never);
  });

  check('nghe ra chữ ⇒ hàng phụ đề HIỆN RA (đúng lỗi ① Đại ca báo)',
    Boolean(nhan()) && Boolean(lane()));
  /* Cùng bài học của lane Overlay và lane Audio: hai cột grid lệch một pixel là MỌI nhãn phía
     dưới trỏ nhầm lane. Đã tái phát thật hai lần trong file này (19→24/08 và 31/08). */
  check('nhãn cao ĐÚNG bằng lane (hai cột không được shear)',
    Boolean(lane()) && nhan()?.style.height === lane()?.style.height,
    `nhãn=${nhan()?.style.height} lane=${lane()?.style.height}`);
  check('hàng cao 32 px — không đắt hơn một lane đang thu mình', lane()?.style.height === '32px', `lane=${lane()?.style.height}`);
  check('vẽ ĐÚNG hai ô — dòng nằm sau đuôi clip không được vẽ ra',
    oCue().length === 2 && oCue()[0].textContent === 'dòng một',
    `${oCue().length} ô: ${oCue().map((e) => e.textContent).join(' | ')}`);

  /* XOÁ PHỤ ĐỀ ⇒ HÀNG BIẾN MẤT. Một hàng còn nằm lại sau khi thứ làm nó hiện ra đã đi là 32px
     trống ăn vào khung xem trước — đúng thứ `laneMetrics.ts` viết ra để chống. */
  await act(async () => {
    useStore.getState().updateSegment('c1', { subtitles: null } as never);
  });
  check('xoá phụ đề ⇒ hàng biến mất hẳn', nhan() === null && lane() === null);

  root.unmount();
  host.remove();
}


// ══════════════════════════════════════════════════════════════════════════════════════════
console.log('\n─── R · KÉO ĐƯỢC / CO GIÃN ĐƯỢC ô phụ đề (mũi F14 — «layer add vào timeline bị cố định cứng»)');
// ══════════════════════════════════════════════════════════════════════════════════════════
/* Đại ca báo nguyên văn: «phần layer add vào timeline cũng đang bị cố định cứng, ko di chuyển hay
   custom hiển hiện ngắn lại hay dài ra đc». Khối này chia đôi đúng như khối O/Q đã chia: nửa đầu
   đo TOÁN (bốn bức tường kẹp), nửa sau đo MÀN HÌNH (chuột thật, store thật) — một hàm kẹp đúng mà
   JSX quên nối dây thì vẫn đúng cái lỗi Đại ca báo, và ngược lại. */
{
  const c = (batDau: number, ketThuc: number, chu = 'x'): CuePhuDe => ({ batDau, ketThuc, chu });

  /* ─── bốn bức tường ─── */
  const ba = [c(1, 3, 'một'), c(4, 6, 'hai'), c(7, 9, 'ba')];

  check(
    'KÉO CẢ Ô: câu dời chỗ, thời lượng KHÔNG đổi (đây là cử chỉ chính, làm trước theo lệnh)',
    (() => {
      const r = keoOPhuDe(ba, 1, 4.5, 20);
      return r[1].batDau === 4.5 && r[1].ketThuc === 6.5 && r[0].batDau === 1 && r[2].batDau === 7;
    })(),
    JSON.stringify(keoOPhuDe(ba, 1, 4.5, 20)),
  );

  check(
    'TƯỜNG HÀNG XÓM: kéo sang phải hết cỡ thì dừng ở đúng mốc hàng xóm SAU, không chồng một phần nghìn giây',
    (() => {
      const r = keoOPhuDe(ba, 1, 99, 20);
      return r[1].ketThuc === 7 && r[1].batDau === 5;
    })(),
    JSON.stringify(keoOPhuDe(ba, 1, 99, 20)[1]),
  );
  check(
    'TƯỜNG HÀNG XÓM phía trước: dừng ở mốc kết thúc của hàng xóm TRƯỚC',
    keoOPhuDe(ba, 1, -99, 20)[1].batDau === 3,
    JSON.stringify(keoOPhuDe(ba, 1, -99, 20)[1]),
  );

  /* Cùng luật 1 của file `phuDeLane.ts`: `ass=` chạy SAU khi clip đã cắt, nên một câu đặt ở giây
     thứ 21 của clip dài 20 giây là một dòng chữ KHÔNG BAO GIỜ lên hình. Lane đã từ chối vẽ nó từ
     mũi F13; nay tay người cũng không đẩy được nó ra đấy. */
  check(
    'TƯỜNG ĐUÔI CLIP: câu cuối không kéo được ra ngoài thân clip (giữ nguyên luật cắt-tại-đuôi của lane)',
    (() => {
      const r = keoOPhuDe(ba, 2, 99, 20);
      return r[2].ketThuc === 20 && r[2].batDau === 18;
    })(),
    JSON.stringify(keoOPhuDe(ba, 2, 99, 20)[2]),
  );
  check(
    'TƯỜNG GỐC CLIP: câu đầu không lùi được về trước khung đầu tiên',
    keoOPhuDe(ba, 0, -5, 20)[0].batDau === 0 && keoOPhuDe(ba, 0, -5, 20)[0].ketThuc === 2,
    JSON.stringify(keoOPhuDe(ba, 0, -5, 20)[0]),
  );

  /* ─── hai mép ─── */
  check(
    'CO GIÃN MÉP ĐẦU: chỉ `batDau` đổi, mép cuối đứng im',
    (() => {
      const r = coGianOPhuDe(ba, 1, 'dau', 3.5, 20);
      return r[1].batDau === 3.5 && r[1].ketThuc === 6;
    })(),
    JSON.stringify(coGianOPhuDe(ba, 1, 'dau', 3.5, 20)[1]),
  );
  check(
    'CO GIÃN MÉP CUỐI: chỉ `ketThuc` đổi, mép đầu đứng im',
    (() => {
      const r = coGianOPhuDe(ba, 1, 'cuoi', 6.8, 20);
      return r[1].batDau === 4 && r[1].ketThuc === 6.8;
    })(),
    JSON.stringify(coGianOPhuDe(ba, 1, 'cuoi', 6.8, 20)[1]),
  );
  check(
    'hai mép cũng đụng tường hàng xóm và tường đuôi clip, y như cả ô',
    coGianOPhuDe(ba, 1, 'dau', -99, 20)[1].batDau === 3 &&
      coGianOPhuDe(ba, 1, 'cuoi', 99, 20)[1].ketThuc === 7 &&
      coGianOPhuDe(ba, 2, 'cuoi', 99, 20)[2].ketThuc === 20,
    'mép kéo xuyên tường',
  );

  /* SÀN DÙNG LẠI, KHÔNG CHÉP SỐ. Phép này đọc thẳng `SAN_THOI_LUONG_CUE` chứ không viết 0.05:
     nếu ai đó đổi sàn ở `phuDeService.ts` thì hai bên phải đi cùng nhau, và một phép thử ghim con
     số cứng sẽ ĐỎ oan trong khi mã vẫn đúng — hoặc tệ hơn, XANH oan khi mã đã lệch. */
  check(
    'SÀN THỜI LƯỢNG = `SAN_THOI_LUONG_CUE` của `docSrt`, không phải một con số thứ hai',
    coGianOPhuDe(ba, 1, 'dau', 99, 20)[1].batDau === 6 - SAN_THOI_LUONG_CUE &&
      coGianOPhuDe(ba, 1, 'cuoi', -99, 20)[1].ketThuc === 4 + SAN_THOI_LUONG_CUE,
    JSON.stringify([coGianOPhuDe(ba, 1, 'dau', 99, 20)[1], coGianOPhuDe(ba, 1, 'cuoi', -99, 20)[1]]),
  );

  check(
    'cue ĐẦU và cue CUỐI lấy hai đầu clip làm hàng xóm (không đọc ra ngoài mảng)',
    (() => {
      const dau = cuaSoCue(ba, 0, 20);
      const cuoi = cuaSoCue(ba, 2, 20);
      return dau.lo === 0 && dau.hi === 4 && cuoi.lo === 6 && cuoi.hi === 20;
    })(),
    JSON.stringify([cuaSoCue(ba, 0, 20), cuaSoCue(ba, 2, 20)]),
  );

  /* MẢNG CŨ KHÔNG ĐƯỢC SỬA TẠI CHỖ. zustand so sánh THAM CHIẾU; sửa tại chỗ là React không vẽ
     lại — ô đứng im dưới ngón tay và Đại ca lại báo «vẫn cố định cứng». Còn tệ hơn: ảnh chụp của
     `beginHistoryTransaction` giữ chính mảng ấy, nên Undo sẽ khôi phục về mốc MỚI. */
  check(
    'KHÔNG sửa mảng cũ tại chỗ — zustand và Undo đều so tham chiếu',
    (() => {
      const goc = [c(1, 3), c(4, 6)];
      const r = keoOPhuDe(goc, 0, 2, 20);
      return r !== goc && goc[0].batDau === 1 && goc[0].ketThuc === 3 && r[0].batDau === 2;
    })(),
    'kéo một ô là hỏng cả ảnh chụp hoàn tác',
  );

  /* ─── HAI LỜI HỨA NẶNG NHẤT CỦA MŨI NÀY ─── */

  /* ⚠️ Ô 13 CON DẤU. «Đổi mốc là đổi file ra» — kéo xong mà con dấu không đổi thì Đại ca bấm
     render và app bảo «file cũ còn khớp», rồi giao khách băng có chữ chạy sai giờ. Không cần mở
     ô mới: `digestPhuDe` đã băm `batDau`/`ketThuc` từ mũi F11 — phép này là chỗ GHIM lời hứa ấy
     lại, vì mũi F14 là mũi đầu tiên cho phép tay người đổi hai số đó. */
  check(
    'ĐỔI MỐC ⇒ ô 13 con dấu ĐỔI (kéo xong là clip stale, nút render sáng lên)',
    digestPhuDe({ cues: keoOPhuDe(ba, 1, 4.5, 20) }) !== digestPhuDe({ cues: ba }) &&
      digestPhuDe({ cues: coGianOPhuDe(ba, 1, 'cuoi', 6.8, 20) }) !== digestPhuDe({ cues: ba }),
    'kéo xong app vẫn bảo «file cũ còn khớp»',
  );

  /* ⚠️ SỐNG QUA LƯU/MỞ DỰ ÁN. Cùng vòng ghi → đọc của khối K, nhưng trên mốc SỬA TAY: nửa đọc
     (`docBangPhuDe`) ép kiểu số, nên một mốc lẻ như 4,5 phải ra nguyên vẹn chứ không bị làm tròn
     hay bị bộ lọc cue-rác nuốt mất. */
  check(
    'mốc SỬA TAY sống qua lưu → mở dự án',
    (() => {
      const cues = coGianOPhuDe(keoOPhuDe(ba, 1, 4.5, 20), 1, 'cuoi', 6.75, 20);
      const lai = parseProjectDocument(
        JSON.stringify({
          format: 'fastcut-project',
          version: 2,
          savedAt: new Date().toISOString(),
          appVersion: '4.6.0',
          sources: [{ id: 's1', path: '/nguon/master.mp4', name: 'master.mp4', sizeBytes: 1 }],
          segments: [{ id: 'c1', startTime: 0, endTime: 20, timelineStart: 0, tag: 'A1', isRetained: true, subtitles: { cues } }],
          overlays: [],
          musicTracks: [],
          settings: {},
        }),
      ).segments[0];
      return lai.subtitles?.cues[1]?.batDau === 4.5 && lai.subtitles?.cues[1]?.ketThuc === 6.75;
    })(),
    'kéo xong đóng app là mất công',
  );
}

// ══════════════════════════════════════════════════════════════════════════════════════════
console.log('\n─── S · CHUỘT THẬT trên ô phụ đề: kéo · co giãn · nam châm · một mục hoàn tác');
// ══════════════════════════════════════════════════════════════════════════════════════════
/* Gắn thẳng `PhuDeChip` chứ không mount cả `<Timeline>`: pps của Timeline do bề rộng khung cửa
   quyết định, mà jsdom trả bề rộng 0 ⇒ một cú kéo 80px không quy ra giây nào kiểm được. Ở đây
   pps = 40 (1 giây = 40 px) nên mọi con số dưới đây đọc thẳng ra được. Cùng nếp mà
   `verify-tach-tieng.ts` §7 đã dùng cho `SegmentCard`. Khối Q ở trên đã lo phần «Timeline có
   thật sự vẽ ô ra không». */
{
  const { moMoiTruong, keoTha, xoaNhatKyCapture } = await import('./dom-that');
  const { win } = moMoiTruong();
  const React = await import('react');
  const { act } = React;
  const { createRoot } = await import('react-dom/client');
  const { useStore } = await import('../../src/cut/store/useStore');
  const { PhuDeChip } = await import('../../src/cut/components/Timeline/Timeline');

  const PPS = 40;
  const host = win.document.createElement('div');
  win.document.body.appendChild(host);
  const root = createRoot(host);

  const clipNen = {
    id: 'c1', startTime: 0, endTime: 30, timelineStart: 0,
    tag: 'C1', isRetained: true, overlayIds: [], musicIds: [],
  };

  /** Nạp băng phụ đề vào store rồi vẽ ô thứ `chiSo` — `o` LẤY TỪ `oPhuDeTrongTam`, không bịa tay. */
  const dat = async (cues: CuePhuDe[], chiSo = 0, them: Record<string, unknown> = {}) => {
    const st = useStore.getState();
    st.clearAll();
    st.setVideoSource('blob:http://localhost/A', 'nguon-A.mp4', 600);
    useStore.setState({
      segments: [{ ...clipNen, subtitles: { cues } }] as never,
      autoSnapping: false,
      currentTime: 0,
      undoStack: [],
      redoStack: [],
      ...them,
    } as never);
    const o = oPhuDeTrongTam(useStore.getState().segments, 0, 1e6)[chiSo];
    await act(async () => {
      root.render(React.createElement(PhuDeChip, { o, pixelsPerSecond: PPS, isSelected: false, onPick: () => undefined }));
    });
    return o;
  };
  const cuesTrongStore = () => useStore.getState().segments[0].subtitles?.cues ?? [];
  const than = () => host.querySelector('[data-phu-de-o]') as HTMLElement;
  const mep = (ten: 'dau' | 'cuoi') => host.querySelector(`[data-phu-de-mep="${ten}"]`) as HTMLElement | null;

  await dat([{ batDau: 5, ketThuc: 7, chu: 'câu thử' }]);
  check('ô rộng ⇒ CÓ hai tay nắm hai mép (thứ Đại ca kéo để câu ngắn lại hay dài ra)',
    Boolean(mep('dau')) && Boolean(mep('cuoi')));

  /* KÉO CẢ Ô — 80 px @ 40 pps = đúng 2 giây. Đây là phép trung tâm của cả mũi: trước hôm nay ô
     là một `<button>` không có một handler chuột nào ngoài `onClick`. */
  xoaNhatKyCapture();
  await act(async () => { keoTha(win, than(), 100, 180); });
  check('KÉO THÂN Ô 80px @40pps ⇒ câu dời ĐÚNG +2,0 giây trong store (không còn «cố định cứng»)',
    cuesTrongStore()[0].batDau === 7 && cuesTrongStore()[0].ketThuc === 9,
    JSON.stringify(cuesTrongStore()[0]));

  await dat([{ batDau: 5, ketThuc: 7, chu: 'câu thử' }]);
  xoaNhatKyCapture();
  await act(async () => { keoTha(win, mep('cuoi')!, 100, 160); });
  check('KÉO MÉP CUỐI 60px ⇒ câu hiện LÂU HƠN 1,5 giây, mép đầu đứng im',
    cuesTrongStore()[0].batDau === 5 && cuesTrongStore()[0].ketThuc === 8.5,
    JSON.stringify(cuesTrongStore()[0]));

  await dat([{ batDau: 5, ketThuc: 7, chu: 'câu thử' }]);
  xoaNhatKyCapture();
  await act(async () => { keoTha(win, mep('dau')!, 100, 140); });
  check('KÉO MÉP ĐẦU 40px ⇒ câu hiện MUỘN HƠN 1,0 giây, mép cuối đứng im',
    cuesTrongStore()[0].batDau === 6 && cuesTrongStore()[0].ketThuc === 7,
    JSON.stringify(cuesTrongStore()[0]));

  /* ⚠️ NAM CHÂM PHẢI LÀ BỘ CHUNG, KHÔNG PHẢI BỘ THỨ HAI. Đầu đọc ở giây 10 là một mốc trong
     `collectSnapEdges`; kéo tới 9,9 (lệch 4px < ngưỡng 8px) phải HÍT về đúng 10,000. Nếu ai đó
     mai này viết một bộ nam châm riêng cho lane phụ đề, phép này vẫn xanh — nhưng phép NGAY SAU
     (tắt công tắc SNAP) sẽ đỏ, vì chỉ bộ chung mới nghe công tắc ấy. Cặp này phải đi liền nhau. */
  await dat([{ batDau: 5, ketThuc: 7, chu: 'câu thử' }], 0, { autoSnapping: true, currentTime: 10 });
  xoaNhatKyCapture();
  await act(async () => { keoTha(win, than(), 100, 100 + 4.9 * PPS); });
  check('NAM CHÂM CHUNG: kéo tới 9,9 s thì HÍT vào đầu đọc ở 10,000 s (mốc của `collectSnapEdges`)',
    cuesTrongStore()[0].batDau === 10,
    JSON.stringify(cuesTrongStore()[0]));

  await dat([{ batDau: 5, ketThuc: 7, chu: 'câu thử' }], 0, { autoSnapping: false, currentTime: 10 });
  xoaNhatKyCapture();
  await act(async () => { keoTha(win, than(), 100, 100 + 4.9 * PPS); });
  check('TẮT công tắc SNAP ⇒ KHÔNG hít — đúng bộ nam châm chung, không phải một bộ riêng của lane này',
    Math.abs(cuesTrongStore()[0].batDau - 9.9) < 1e-9,
    JSON.stringify(cuesTrongStore()[0]));

  /* MỘT CÚ KÉO = MỘT MỤC HOÀN TÁC. `keoTha` bắn 4 nhịp `pointermove`, mỗi nhịp một `updateSegment`.
     Không có `beginHistoryDrag` bọc lại thì Đại ca phải bấm Undo bốn lần để lùi một cú kéo — và ở
     chuột thật là sáu mươi lần. */
  await dat([{ batDau: 5, ketThuc: 7, chu: 'câu thử' }]);
  const truoc = useStore.getState().undoStack.length;
  xoaNhatKyCapture();
  await act(async () => { keoTha(win, than(), 100, 180); });
  check('MỘT cú kéo = ĐÚNG MỘT mục hoàn tác, dù chuột bắn bốn nhịp',
    useStore.getState().undoStack.length === truoc + 1,
    `${truoc} → ${useStore.getState().undoStack.length}`);
  await act(async () => { useStore.getState().undo(); });
  check('Undo trả câu về đúng mốc trước cú kéo',
    cuesTrongStore()[0].batDau === 5 && cuesTrongStore()[0].ketThuc === 7,
    JSON.stringify(cuesTrongStore()[0]));

  /* NẮM MỘT CÂU = CHỌN LUÔN CLIP CỦA NÓ, nhưng KHÔNG dời đầu đọc. Panel «Phụ đề» đọc
     `selectedSegmentId`; không chọn thì kéo câu của clip này mà bảng bên kia hiện clip khác. Còn
     đầu đọc thì phải đứng yên: nó là một mốc trong `collectSnapEdges`, dời nó tới đúng chỗ mình
     sắp kéo là tự dựng một nam châm ngay tại điểm xuất phát. */
  await dat([{ batDau: 5, ketThuc: 7, chu: 'câu thử' }], 0, { currentTime: 3, selectedSegmentId: null });
  xoaNhatKyCapture();
  await act(async () => { keoTha(win, than(), 100, 180); });
  check('nắm một câu ⇒ CHỌN clip của nó (panel bên phải theo kịp) mà KHÔNG dời đầu đọc',
    useStore.getState().selectedSegmentId === 'c1' && useStore.getState().currentTime === 3,
    `${useStore.getState().selectedSegmentId} · t=${useStore.getState().currentTime}`);

  /* ⚠️ CHỮ TRÊN KHUNG XEM TRƯỚC PHẢI ĐI THEO MỐC MỚI NGAY, không đợi render. Đường đi là
     `segments` → `khoiPhuDeXuatDuoc` (useMemo theo `segments`) → `khoiPhuDeRef` → vòng vẽ
     (vòng vẽ lớp phủ của `VideoPlayer.tsx`). Cửa ghi của cú kéo là `updateSegment`, tức mảng `segments` MỚI mỗi
     lần ⇒ memo tính lại ⇒ ref đổi ⇒ `wakeDrawRef` đánh thức. Phép này đo hai đầu của đường ấy:
     tại giây cũ KHÔNG còn chữ, tại giây mới CÓ. */
  await dat([{ batDau: 5, ketThuc: 7, chu: 'câu thử' }]);
  xoaNhatKyCapture();
  await act(async () => { keoTha(win, than(), 100, 180); });
  {
    const khoi = khoiPhuDeXuatDuoc(useStore.getState().segments);
    const taiGiay = (giay: number) => {
      const k = khoiTaiGiay(khoi, giay);
      return k ? cuePhuDeTaiGiay(k.khoi.cues, k.giayTrongClip)?.chu ?? null : null;
    };
    check('KHUNG XEM TRƯỚC đi theo mốc mới NGAY: giây 6 hết chữ, giây 8 có chữ (không đợi render)',
      taiGiay(6) === null && taiGiay(8) === 'câu thử',
      JSON.stringify([taiGiay(6), taiGiay(8)]));
  }

  /* Ô QUÁ HẸP THÌ BỎ TAY NẮM. Hai tay nắm 6px phủ kín một ô 8px và cú «kéo cả ô» — cử chỉ chính —
     biến mất hẳn. 0,1 giây @ 40 pps = 4 px. */
  await dat([{ batDau: 5, ketThuc: 5.1, chu: 'câu chớp' }]);
  check('ô quá hẹp ⇒ BỎ hai tay nắm, giữ lại cú kéo cả ô (không thì ô 4px không nắm được nữa)',
    mep('dau') === null && mep('cuoi') === null && Boolean(than()));

  root.unmount();
  host.remove();
}

console.log('\n─── T · HỘP NỀN đốt đúng màu: libass tô hộp bằng KÊNH 3 (OutlineColour), không phải BackColour (24/09)');
{
  /* Đo 24/09 bằng sidecar + libass của app: `BorderStyle 3` tô hộp bằng OutlineColour (và `\3a`); BackColour
     chỉ là màu bóng. Bản cũ đặt màu hộp vào BackColour ⇒ file ra hộp MÀU VIỀN đặc, khung xem (pill) thì
     đúng boxColor@boxOpacity ⇒ xem thử ≠ xuất cho mọi clip bật «Hộp nền». */
  const CUE_T = [{ batDau: 0, ketThuc: 2, chu: 'a' }];
  const dongStyle = (k?: KieuPhuDe) => sinhAss(CUE_T, k).split('\n').find((l) => l.startsWith('Style:')) ?? '';
  const kieuHop = { box: true, boxColor: '#ff0000', boxOpacity: 0.3, strokeColor: '#0000ff', fontSize: 60 } as KieuPhuDe;
  const tr = dongStyle(kieuHop).split(','); // Style: SKY · font · cỡ · Primary · Secondary · Outline(5) · Back(6) · … · BorderStyle(15)
  check('hộp bật ⇒ OutlineColour (kênh 3) = màu hộp @ độ đục hộp (&HB30000FF&)',
    tr[5] === mauAss('#ff0000', MAC_DINH_KIEU_PHU_DE.boxColor, 0.3), tr[5]);
  check('hộp bật ⇒ BackColour chỉ là màu bóng (đen 50 %), không mang màu hộp', tr[6] === '&H80000000&', tr[6]);
  check('hộp bật ⇒ BorderStyle 3, Outline vẫn là đệm hộp (= bề dày viền)', tr[15] === '3' && tr[16] === String(MAC_DINH_KIEU_PHU_DE.strokeWidth), `${tr[15]} · ${tr[16]}`);
  /* IDENTITY without a box — string PINNED from the code before the box fix, measured in the same run. */
  check('KHÔNG hộp (mặc định) ⇒ dòng Style trùng từng byte mã cũ',
    dongStyle(undefined) === 'Style: SKY,Helvetica Neue,34,&H00FFFFFF&,&H00FFFFFF&,&H00000000&,&H80000000&,0,0,0,0,100,100,0,0,1,2,0,2,40,40,36,1',
    dongStyle(undefined));
  check('KHÔNG hộp (viền xanh lá 3, bóng 4) ⇒ trùng từng byte mã cũ',
    dongStyle({ strokeColor: '#00ff00', strokeWidth: 3, shadow: true, shadowDepth: 4 } as KieuPhuDe) ===
      'Style: SKY,Helvetica Neue,34,&H00FFFFFF&,&H00FFFFFF&,&H0000FF00&,&H80000000&,0,0,0,0,100,100,0,0,1,3,4,2,40,40,36,1');
  /* Con dấu: file ra của clip hộp ĐỔI ⇒ con dấu của đúng clip ấy phải đổi một lần; clip khác y nguyên. */
  const bangT = (kieu?: KieuPhuDe) => ({ cues: CUE_T, kieu }) as unknown as BangPhuDe;
  check('con dấu clip KHÔNG hộp y nguyên mã cũ (không ai stale oan)',
    digestPhuDe(bangT()) === '1#787d5f#,,,,,,' && digestPhuDe(bangT({ box: false } as KieuPhuDe)) === '1#787d5f#,,,,,,',
    digestPhuDe(bangT()));
  check('con dấu clip CÓ hộp KHÁC mã cũ ⇒ clip hộp đã render trước bản vá hiện «cần render lại» đúng một lần',
    digestPhuDe(bangT({ box: true, boxColor: '#ff0000', boxOpacity: 0.3 } as KieuPhuDe)) !== '1#787d5f#,,,,,,|,,,,,,,x#ff0000@0.3,',
    digestPhuDe(bangT({ box: true, boxColor: '#ff0000', boxOpacity: 0.3 } as KieuPhuDe)));
  /* Đốt THẬT (theo nếp `check:cut:render-that`): sidecar vắng ⇒ bỏ qua, không đỏ oan. */
  const FFMPEG = join(APP, 'src-tauri', 'binaries', 'ffmpeg-aarch64-apple-darwin');
  if (!existsSync(FFMPEG)) {
    console.log(`  ⊘ BỎ QUA phép đốt thật — thiếu sidecar ${FFMPEG}`);
  } else {
    const san = mkdtempSync(join(tmpdir(), 'sky-phude-hop-'));
    try {
      const dotVaDem = (tenFile: string, kieu: KieuPhuDe) => {
        writeFileSync(join(san, tenFile), sinhAss([{ batDau: 0, ketThuc: 5, chu: 'HỘP NỀN PHỤ ĐỀ' }], kieu, { rong: 1280, cao: 720 }));
        const raw = execFileSync(FFMPEG, ['-v', 'error', '-f', 'lavfi', '-i', 'color=c=0x808080:s=1280x720:d=1',
          '-vf', `ass=${join(san, tenFile)}`, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1'], { maxBuffer: 16 * 1024 * 1024 });
        let hop = 0, dung = 0, xanhDuong = 0;
        for (let i = 0; i + 2 < raw.length; i += 3) {
          const r = raw[i], g = raw[i + 1], b = raw[i + 2];
          if (Math.abs(r - 128) < 4 && Math.abs(g - 128) < 4 && Math.abs(b - 128) < 4) continue;
          if (r > 235 && g > 235 && b > 235) continue;
          hop += 1;
          if (Math.abs(r - 166) <= 12 && Math.abs(g - 90) <= 12 && Math.abs(b - 90) <= 12) dung += 1;
          if (b > 200 && r < 40 && g < 40) xanhDuong += 1;
        }
        return { hop, dung, xanhDuong };
      };
      /* 1. Hộp KHÔNG viền (`strokeWidth: 0`): một lớp BorderStyle 3 ⇒ chỉ hộp ĐỎ 30 %, không điểm xanh dương. */
      const khongVien = dotVaDem('khong-vien.ass', { ...kieuHop, strokeWidth: 0 });
      check('đốt thật (hộp, viền 0): hộp ra ĐỎ 30 % trên nền xám (≥ 75 % điểm ảnh hộp ≈ 166·90·90), không điểm màu viền',
        khongVien.hop > 2000 && khongVien.dung / khongVien.hop >= 0.75 && khongVien.xanhDuong === 0,
        `${khongVien.dung}/${khongVien.hop} điểm đúng màu · ${khongVien.xanhDuong} điểm xanh dương`);
      /* 2. Hộp CÓ viền (`strokeWidth: 2`): hai lớp ASS (Layer 0 hộp + Layer 1 chữ có viền thật) ⇒
         vừa giữ được nền hộp ĐỎ 30 % vừa đốt ra VIỀN CHỮ xanh dương quanh nét chữ. */
      const coVien = dotVaDem('co-vien.ass', kieuHop);
      check('đốt thật (hộp + viền > 0): có CẢ nền hộp ĐỎ 30 % (> 10 000 điểm) LẪN viền chữ XANH DƯƠNG (> 1 000 điểm)',
        coVien.dung > 10000 && coVien.xanhDuong > 1000,
        `${coVien.dung}/${coVien.hop} điểm hộp đỏ · ${coVien.xanhDuong} điểm viền xanh dương`);
    } finally {
      rmSync(san, { recursive: true, force: true });
    }
  }
}

console.log('');
if (failed > 0) {
  console.log(`✗ NUNG PHỤ ĐỀ THỦNG: ${failed} phép thử trượt (${passed} đạt).`);
  console.log('  Đọc `sinhAss` trong app/src/cut/services/phuDeService.ts. Bất biến nặng nhất:\n  PlayResY = 720, KHÔNG suy từ kích thước khung — xem khối chú thích ASS_PLAY_RES_Y.');
  process.exit(1);
}
console.log(`✓ Nung phụ đề đúng khuôn — ${passed} phép thử: PlayResX/Y · một Style · màu BGR alpha ngược · thoát chữ người dùng · cue rác bị chặn · mắt \`ass=\` CÓ trong đường render và đúng vị trí · phụ đề sống qua file dự án · sổ dọn sân nhớ theo nội dung · khối kiểu chữ trên panel · WrapStyle 0 cứu khung dọc · hàng phụ đề trên timeline · chữ trên khung xem trước khớp chữ đốt ra.`);
