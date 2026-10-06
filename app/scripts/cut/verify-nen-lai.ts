/**
 * GATE «SẼ NÉN LẠI» — bật một hiệu ứng tiếng thì clip PHẢI thật sự được nén lại, và app phải
 * ĐẾM ĐÚNG bao nhiêu mảnh mất tốc độ đĩa.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * LỖI GATE NÀY SINH RA ĐỂ BỊT — «bật công tắc mà file ra không đổi»
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * `planAddIns` (engine/ffmpegArgs.ts) trả `null` khi clip không ảnh, không nhạc, không caption;
 * `buildCutArgs` đọc `null` là đi thẳng đường `-c copy`, KHÔNG dựng filtergraph nào. Trước mũi F4
 * (31/08) sáu bước dưới chạy trọn, im lặng, và không một exit code nào khác 0:
 *
 *   1. Đại ca nghe lại clip #4, thấy tiếng gió, bật «khử ồn · vừa».
 *   2. Hộp kiểm sáng lên. Bấm RENDER.
 *   3. `planAddIns` vẫn trả `null` — clip trơn, không add-in nào.
 *   4. Clip đi đường `-c copy`: không mắt lọc nào chạy.
 *   5. File ra Y HỆT file cũ, kích thước y hệt, exit code 0.
 *   6. Đại ca nghe lại và thấy tiếng gió vẫn còn — triệu chứng anh thấy là «app hỏng».
 *
 * ĐÂY LÀ ĐIỂM CHẾT CHUNG CỦA F4 (khử ồn), F6 (LUT), F10 (chống rung), F12 (phụ đề): cả bốn đều
 * là một hiệu ứng đặt lên clip mà KHÔNG phải một add-in. Cửa được nới MỘT LẦN ở F4; gate này
 * canh cái cửa ấy cho cả bốn. Mũi sau thêm hiệu ứng của mình vào bảng `HIEU_UNG` bên dưới —
 * không viết gate thứ hai.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * NỬA THỨ HAI: CÁI GIÁ PHẢI ĐẾM ĐƯỢC
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Nới cửa ra thì clip ấy bị ép sang `precise` ⇒ MẤT «tốc độ đĩa». Con số «17 mảnh nối ở tốc độ
 * đĩa, nhanh gấp 113 lần thời gian thực» chỉ còn đúng cho clip KHÔNG bật gì. Nếu app vẫn hứa con
 * số cũ thì Đại ca ngồi đợi và không hiểu vì sao — nên hộp RENDER phải nói «trong N mảnh, M mảnh
 * sẽ nén lại», và M phải BẰNG số clip có hiệu ứng. Nhóm B dưới đây đo đúng chữ M ấy, lấy từ
 * chính `buildExportPlan` mà hộp RENDER đọc.
 *
 * BỐN NHÓM PHÉP:
 *   A. CỬA — clip có hiệu ứng ⇒ `planAddIns` không `null`, argv rời khỏi `-c copy`, và mắt lọc
 *      thật sự có mặt trong `-filter_complex`.
 *   B. ĐẾM — `buildExportPlan().reencodeCount` bằng số clip có hiệu ứng, trên băng 17 mảnh.
 *   C. PHÉP NGHỊCH — ba ca KHÔNG được nới cửa (nguồn câm · tắt tiếng · không bật gì): nới oan là
 *      lấy mất tốc độ đĩa của clip không cần.
 *   D. DÂY DẪN — badge ENC trên thẻ clip nói CÙNG một câu với cửa.
 *   E. SỐNG QUA MỘT LẦN LƯU — nấc phải còn nguyên sau khi đóng và mở lại dự án. Soi mã nguồn, không nạp store:
 *      cùng lẽ với `verify-con-dau.ts` C-ter (nạp `store/useStore.ts` ngoài trình duyệt kéo theo
 *      một cây import đổi từng giờ, và một gate đỏ vì lane của người khác là gate không ai tin).
 *
 * Chạy: npx tsx scripts/cut/verify-nen-lai.ts   (nằm trong npm run check:cut)
 */
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { buildCutArgs } from '../../src/cut/engine/ffmpegArgs';
import { buildExportPlan } from '../../src/cut/services/mediaExportService';
import { buildProjectDocument, parseProjectDocument } from '../../src/cut/services/projectSchema';
import { DEFAULT_RENDER_SETTINGS } from '../../src/cut/core/types';
import type { ProbeResult } from '../../src/cut/core/types';
import type { ClipAddIns } from '../../src/cut/engine/types';
import type { VideoSegment } from '../../src/cut/types';

const HERE = dirname(fileURLToPath(import.meta.url));
const APP = resolve(HERE, '..', '..');

let failed = 0;
let passed = 0;
function check(label: string, ok: boolean, detail: string): void {
  if (ok) {
    passed += 1;
    console.log(`  ✓ ${label}`);
  } else {
    failed += 1;
    console.log(`  ✗ ${label} — ${detail}`);
  }
}

/**
 * Một đường `.cube` ĐÃ QUA DỌN SÂN, đúng hình dạng `cut::stage_lut_cube` trả về.
 *
 * KHÔNG phải `vendor/luts/seoul/Peach 01.cube`, và đó là cả điểm: đường trong kho có DẤU CÁCH,
 * còn đường đi vào filtergraph thì không được có. Gate `check:cut:lut` đo chính cái ranh giới ấy;
 * ở đây ta chỉ cần một đường đã sạch để hỏi câu của gate này — «bật màu thì clip có rời khỏi
 * `-c copy` không».
 */
const CUBE_DA_DON = '/tmp/scene-splitter-merge-1234/lut_000000.cube';

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * BẢNG HIỆU ỨNG — mũi sau thêm MỘT DÒNG ở đây, không viết gate thứ hai
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * `matLoc` là mảnh chữ PHẢI có mặt trong `-filter_complex`. Đòi chính chuỗi ấy chứ không chỉ
 * «filtergraph khác rỗng»: một cửa nới đúng mà mắt lọc rơi nhầm nhánh (ví dụ lọt vào `musicSteps`
 * của bed) vẫn cho một filtergraph khác rỗng, và bệnh ấy tai mới nghe ra.
 */
const HIEU_UNG: ReadonlyArray<{
  ten: string;
  datVao: Partial<VideoSegment>;
  matLoc: string;
  /**
   * Mắt lọc này phải nằm trên NHÁNH nào — `[0:a]` (tiếng gốc) hay `[0:v]` (hình).
   *
   * THÊM 31/08 CÙNG MŨI F6, và nó là một sửa lỗi chứ không phải một mở rộng: bản đầu của bảng
   * này ghim CỨNG `[0:a]` vào phép thứ ba, vì cả ba hiệu ứng đầu tiên đều là hiệu ứng TIẾNG.
   * F6 (LUT) là hiệu ứng HÌNH đầu tiên đi qua cửa ấy, nên một dòng LUT thêm vào bảng cũ sẽ trượt
   * phép thứ ba với một câu lỗi nói về nhánh tiếng — tức gate đỏ và chỉ sai chỗ. F10 (chống rung)
   * và F12 (phụ đề) cũng là hiệu ứng hình, nên cột này phục vụ cả hai mũi sau.
   */
  nhanh: 'am' | 'hinh';
  /** Ca này cần `addIns` nào ngoài `datVao` — LUT phải có đường `.cube` ĐÃ DỌN SÂN mới dựng được. */
  themAddIns?: ClipAddIns;
}> = [
  { ten: 'khử ồn · nhẹ', datVao: { khuOn: 'nhe' }, matLoc: 'afftdn=nr=6:nf=-45', nhanh: 'am' },
  { ten: 'khử ồn · vừa', datVao: { khuOn: 'vua' }, matLoc: 'afftdn=nr=12:nf=-45', nhanh: 'am' },
  { ten: 'khử ồn · mạnh', datVao: { khuOn: 'manh' }, matLoc: 'afftdn=nr=24:nf=-40', nhanh: 'am' },
  /*
   * LUT (mũi F6, 31/08). `datVao` là thứ Đại ca bấm trên giao diện (`lutId` + `lutCuong`), còn
   * `themAddIns` là thứ `stagePlanLuts` điền vào TRƯỚC khi lô chạy — hai vế cố ý tách rời, vì
   * chúng tách rời thật: `planAddIns` từ chối dựng `lut3d` cho một LUT chưa dọn sân, và nhóm B
   * dưới đây đo NỬA TRÊN (giao diện ⇒ plan) trong khi nhóm A đo NỬA DƯỚI (plan ⇒ argv).
   */
  {
    ten: 'LUT · 100%',
    datVao: { lutId: 'seoul/Peach 01' },
    themAddIns: { lut: { id: 'seoul/Peach 01', cuongDo: 1, cubePath: CUBE_DA_DON } },
    matLoc: `lut3d=file=${CUBE_DA_DON}`,
    nhanh: 'hinh',
  },
  {
    ten: 'LUT · 40% (trộn với hình gốc)',
    datVao: { lutId: 'melanin/GB LUT_Caramel', lutCuong: 0.4 },
    themAddIns: { lut: { id: 'melanin/GB LUT_Caramel', cuongDo: 0.4, cubePath: CUBE_DA_DON } },
    matLoc: 'blend=all_mode=normal:all_opacity=0.4',
    nhanh: 'hinh',
  },
  /*
   * FADE + ÂM LƯỢNG tiếng gốc (04/09, P7). `datVao` là trường trên clip (`tiengVao`…),
   * `themAddIns` là trường `SourceAudioFx` mà `resolveClipAddIns` dựng — hai tên khác nhau cố ý
   * (tên lưu tiếng Việt như `khuOn`, tên engine cùng họ với `MusicAddIn`), nên bảng khai cả hai.
   * `st=8` ở fade ra: `argvCua` cắt 10→20 s, dài 10 s, 10 − 2 = 8 — đo trên đồng hồ CLIP.
   */
  { ten: 'fade tiếng · vào 1 s', datVao: { tiengVao: 1 }, themAddIns: { fadeInSec: 1 }, matLoc: 'afade=t=in:st=0:d=1', nhanh: 'am' },
  { ten: 'fade tiếng · ra 2 s', datVao: { tiengRa: 2 }, themAddIns: { fadeOutSec: 2 }, matLoc: 'afade=t=out:st=8:d=2', nhanh: 'am' },
  { ten: 'âm lượng clip · 80 %', datVao: { amLuong: 0.8 }, themAddIns: { volume: 0.8 }, matLoc: 'volume=0.8', nhanh: 'am' },
  /*
   * FADE HÌNH dip-to-black (04/09, lệnh «làm hết transition»). Nhánh HÌNH, đứng SAU `[vbase]`;
   * `st=8` ở fade ra: clip 10 s, 10 − 2 = 8 trên đồng hồ clip — cùng số với fade tiếng.
   */
  { ten: 'fade hình · vào 1 s', datVao: { hinhVao: 1 }, themAddIns: { moHinh: { vaoSec: 1 } }, matLoc: 'fade=t=in:st=0:d=1', nhanh: 'hinh' },
  { ten: 'fade hình · ra 2 s', datVao: { hinhRa: 2 }, themAddIns: { moHinh: { raSec: 2 } }, matLoc: 'fade=t=out:st=8:d=2', nhanh: 'hinh' },
  /*
   * CHỈNH MÀU chín núm (mũi MÀU, 04/09). Nhánh HÌNH, và là mũi có ÍT bước dọn nhất: `datVao` và
   * `themAddIns` mang ĐÚNG cùng một object — không file để chép, không lượt đo để chạy trước.
   * HAI dòng chứ không một: `eq` và `curves` là hai đường khác nhau trong `mauSteps`, và một
   * bảng chỉ thử `eq` sẽ xanh nguyên trong khi bốn núm còn lại lặng lẽ rơi về `-c copy`.
   */
  {
    ten: 'chỉnh màu · phơi sáng +40',
    datVao: { mau: { phoiSang: 40 } },
    themAddIns: { chinhMau: { phoiSang: 40 } },
    matLoc: 'eq=brightness=0.12',
    nhanh: 'hinh',
  },
  {
    ten: 'chỉnh màu · vùng tối +25 (curves)',
    datVao: { mau: { vungToi: 25 } },
    themAddIns: { chinhMau: { vungToi: 25 } },
    matLoc: 'curves=master=0/0 0.25/0.3 0.75/0.75 1/1',
    nhanh: 'hinh',
  },
  /*
   * MỊN DA hai núm (mũi DA, 04/09). Nhánh HÌNH, và cùng khuôn cụm chỉnh màu ngay trên: `datVao`
   * và `themAddIns` mang ĐÚNG cùng một object.
   *
   * HAI dòng chứ không một, cùng lý do cụm màu phải có hai: núm «mịn» và núm «đều màu» đi hai
   * NHÁNH KHÁC NHAU trong `chuoiMinDa` (một dựng nhân làm mịn GPUPixel — hộp `avgblur` + kMin —,
   * một chỉ một `gblur` trên hai mặt phẳng màu), nên một bảng chỉ thử núm «mịn» sẽ xanh nguyên
   * trong khi núm «đều màu» một mình lặng lẽ rơi về `-c copy` — đúng cái bẫy cửa `planAddIns`
   * sinh ra để bịt.
   *
   * Số trong `matLoc` là số ĐÃ NHÂN theo chiều cao khung của `PROBE_CO_TIENG` (1080): k = 1080/1920
   * = 0,5625 ⇒ bán kính hộp R = round(12 × 0,5625) = 7 và σ màu = 9 × 0,5625 × 0,40 = 2,025. Ghim
   * số đã nhân chứ không số gốc là cách bảng này canh luôn cả phép chia theo khổ.
   */
  {
    ten: 'mịn da · 70',
    datVao: { da: { min: 70 } },
    themAddIns: { minDa: { min: 70 } },
    matLoc: 'avgblur=sizeX=7:sizeY=7',
    nhanh: 'hinh',
  },
  {
    ten: 'đều màu da · 40 (một mình, không kèm mịn)',
    datVao: { da: { deu: 40 } },
    themAddIns: { minDa: { deu: 40 } },
    matLoc: 'gblur=sigma=2.025:planes=6',
    nhanh: 'hinh',
  },
];

/** Nguồn CÓ luồng tiếng — ca thường của mọi máy quay. */
const PROBE_CO_TIENG: ProbeResult = {
  durationSec: 600,
  sizeBytes: 1_000_000_000,
  formatName: 'mov,mp4,m4a,3gp,3g2,mj2',
  bitrateBps: 16_000_000,
  streams: [],
  video: { index: 0, codecType: 'video', codecName: 'h264', width: 1920, height: 1080, fps: 30 },
  audio: { index: 1, codecType: 'audio', codecName: 'aac', channels: 2, sampleRate: 48000 },
};
/** Nguồn KHÔNG có luồng tiếng — `[0:a]` trong filtergraph là lỗi cứng trên file này. */
const PROBE_CAM: ProbeResult = { ...PROBE_CO_TIENG, audio: undefined };

const SO_CLIP = 17;

function clip(id: string, thuTu: number, them: Partial<VideoSegment> = {}): VideoSegment {
  return {
    id,
    tag: id,
    rawFileName: `${id}.mp4`,
    timelineStart: thuTu * 10,
    startTime: thuTu * 10,
    endTime: thuTu * 10 + 8,
    isRetained: true,
    ...them,
  } as VideoSegment;
}

/** argv của MỘT clip, đi qua đúng cửa mà bản cài đi qua. */
function argvCua(addIns: ClipAddIns | null, probe: ProbeResult): string[] {
  return buildCutArgs({
    inputPath: '/nguon/master.mp4',
    outputPath: '/ra/clip.mp4',
    start: 10,
    end: 20,
    mode: 'copy',
    settings: { encoder: 'auto', quality: 20, overwrite: true },
    probe,
    hwEncoder: null,
    addIns,
  });
}

const laCopy = (argv: string[]) => argv.includes('-c') && argv[argv.indexOf('-c') + 1] === 'copy';
const doThi = (argv: string[]) =>
  argv.includes('-filter_complex') ? argv[argv.indexOf('-filter_complex') + 1] : '';

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * A · CỬA
 * ══════════════════════════════════════════════════════════════════════════════════════════ */

console.log('\n─── A · CỬA: clip TRƠN có hiệu ứng thì rời khỏi -c copy và mang đúng mắt lọc');
{
  // MẪU-SỐ-0: bảng rỗng thì cả nhóm A không thể trượt.
  check('bảng HIEU_UNG khác rỗng', HIEU_UNG.length > 0, 'không có hiệu ứng nào để thử');

  // ĐỐI CHỨNG: cùng clip, KHÔNG hiệu ứng ⇒ vẫn phải là `-c copy`. Không có vế này thì «rời khỏi
  // -c copy» có thể đúng vì một lý do chẳng liên quan gì tới hiệu ứng.
  const goc = argvCua(null, PROBE_CO_TIENG);
  check('clip trơn KHÔNG hiệu ứng vẫn -c copy (đối chứng)', laCopy(goc), `argv = ${goc.join(' ')}`);

  for (const { ten, datVao, matLoc, nhanh, themAddIns } of HIEU_UNG) {
    const addIns: ClipAddIns = { ...(datVao as ClipAddIns), ...themAddIns };
    const argv = argvCua(addIns, PROBE_CO_TIENG);
    check(
      `[${ten}] argv RỜI KHỎI -c copy`,
      !laCopy(argv),
      'vẫn là stream copy — cửa planAddIns chưa nới, bật công tắc mà file ra không đổi',
    );
    check(
      `[${ten}] filtergraph mang ĐÚNG mắt lọc \`${matLoc}\``,
      doThi(argv).includes(matLoc),
      `filter_complex = [${doThi(argv)}]`,
    );
    /*
     * Mắt lọc phải nằm ĐÚNG NHÁNH của nó, và phép này là phép khó trượt oan nhất trong nhóm:
     * một cửa nới đúng mà mắt lọc rơi nhầm nhánh vẫn cho một filtergraph khác rỗng.
     *
     *   · nhánh ÂM — chuỗi bắt đầu từ `[0:a]`. Rơi vào `musicSteps` của bed thì gate
     *     `check:cut:hlnhac` đỏ, và câu trả lời KHÔNG phải sửa gate mà là đi tìm mắt lọc đã lọt
     *     vào nhánh nhạc.
     *   · nhánh HÌNH — chuỗi bắt nguồn từ `[0:v]setpts=…[vbase]`, nên phép ở đây là: `[vbase]`
     *     phải có mặt, và mắt lọc phải nằm SAU nó. Một `lut3d` đứng trước `setpts` là một mắt lọc
     *     chạy trên đồng hồ của file gốc chứ không của clip; một `lut3d` đứng SAU vòng caption
     *     thì nhuộm luôn logo studio — phép «trước caption» đứng riêng ở `check:cut:lut`.
     */
    const doThiStr = doThi(argv);
    const viTriLoc = doThiStr.indexOf(matLoc);
    const ok =
      nhanh === 'am' ?
        new RegExp(`\\[0:a\\][^;]*${matLoc.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`).test(doThiStr)
      : doThiStr.includes('[0:v]setpts=PTS-STARTPTS[vbase]') &&
        viTriLoc > doThiStr.indexOf('[vbase]');
    check(
      `[${ten}] mắt lọc nằm trong NHÁNH ${nhanh === 'am' ? 'TIẾNG GỐC `[0:a]`' : 'HÌNH, sau `[vbase]`'}`,
      ok,
      `mắt lọc lọt ra ngoài nhánh của nó — filter_complex = [${doThiStr}]`,
    );
  }
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * B · ĐẾM — con số hộp RENDER nói ra
 * ══════════════════════════════════════════════════════════════════════════════════════════ */

console.log('\n─── B · ĐẾM: «trong 17 mảnh, N mảnh sẽ nén lại» phải bằng số clip có hiệu ứng');
{
  const planCua = (segs: VideoSegment[]) =>
    buildExportPlan({
      segments: segs,
      settings: DEFAULT_RENDER_SETTINGS,
      sourceName: 'master.mp4',
      addIns: { overlays: [], musicTracks: [] },
      sourceDurationSec: PROBE_CO_TIENG.durationSec,
    });

  const bangTron = Array.from({ length: SO_CLIP }, (_, i) => clip(`C${i + 1}`, i));
  const planTron = planCua(bangTron);
  check(
    `băng ${SO_CLIP} mảnh trơn ⇒ 0 mảnh nén lại, ${SO_CLIP} mảnh copy (đối chứng)`,
    planTron.reencodeCount === 0 && planTron.copyCount === SO_CLIP,
    `nén lại ${planTron.reencodeCount}, copy ${planTron.copyCount}`,
  );

  // ĐÚNG MỘT clip bật «vừa» — con số nghiệm thu của mũi F4.
  const motManh = bangTron.map((s, i) => (i === 3 ? clip(s.id, i, { khuOn: 'vua' }) : s));
  const planMot = planCua(motManh);
  check(
    'bật «vừa» trên 1 clip trong 17 ⇒ hộp RENDER nói ĐÚNG «1 mảnh sẽ nén lại»',
    planMot.reencodeCount === 1 && planMot.copyCount === SO_CLIP - 1,
    `nén lại ${planMot.reencodeCount}, copy ${planMot.copyCount} — con số này là thứ Đại ca đọc ` +
      `trước khi quyết có bấm render hay không`,
  );
  const item = planMot.items.find((it) => it.segmentId === 'C4');
  check(
    'đúng CLIP ẤY bị nén lại, không phải một clip khác',
    item?.mode === 'precise',
    `C4 ở chế độ ${item?.mode ?? 'KHÔNG CÓ TRONG PLAN'}`,
  );
  check(
    'lý do nén lại nói ra KHỬ ỒN, không phải «the batch is set to FRAME EXACT»',
    (item?.reencodeReason ?? '').toLowerCase().includes('noise'),
    `lý do đang là: ${JSON.stringify(item?.reencodeReason)} — một câu đúng ngữ pháp và sai sự ` +
      `thật làm người dựng đi sửa nhầm chỗ`,
  );

  // Ba clip, ba nấc khác nhau ⇒ vẫn phải đếm đủ ba.
  const baManh = bangTron.map((s, i) =>
    i === 0 ? clip(s.id, i, { khuOn: 'nhe' })
    : i === 8 ? clip(s.id, i, { khuOn: 'vua' })
    : i === 16 ? clip(s.id, i, { khuOn: 'manh' })
    : s,
  );
  const planBa = planCua(baManh);
  check(
    '3 clip ở 3 nấc khác nhau ⇒ đếm đủ 3 mảnh nén lại',
    planBa.reencodeCount === 3,
    `đếm được ${planBa.reencodeCount}`,
  );

  /*
   * LUT (mũi F6) đi qua ĐÚNG con đường ấy, và phép này đo NỬA TRÊN của mũi: từ cái Đại ca bấm
   * (`lutId` trên clip) tới con số hộp RENDER nói ra — KHÔNG cần `cubePath`, vì lượt dọn sân
   * chạy sau khi plan đã được dựng. Nếu `resolveClipAddIns` quên `lut` thì `burnsIn` là false,
   * clip đi đường copy, và Đại ca bấm màu rồi nhận lại file y hệt.
   */
  const motMau = bangTron.map((s, i) => (i === 6 ? clip(s.id, i, { lutId: 'seoul/Peach 01' }) : s));
  const planMau = planCua(motMau);
  check(
    'bật MÀU trên 1 clip trong 17 ⇒ hộp RENDER nói ĐÚNG «1 mảnh sẽ nén lại»',
    planMau.reencodeCount === 1 && planMau.copyCount === SO_CLIP - 1,
    `nén lại ${planMau.reencodeCount}, copy ${planMau.copyCount}`,
  );
  const itemMau = planMau.items.find((it) => it.segmentId === 'C7');
  check(
    'đúng CLIP CÓ MÀU bị nén lại, và plan mang theo cái LUT',
    itemMau?.mode === 'precise' && itemMau?.addIns?.lut?.id === 'seoul/Peach 01',
    `C7 ở chế độ ${itemMau?.mode ?? 'KHÔNG CÓ TRONG PLAN'}, lut = ${JSON.stringify(itemMau?.addIns?.lut)}`,
  );
  check(
    'lý do nén lại NÊU TÊN LUT, không phải «the batch is set to FRAME EXACT»',
    (itemMau?.reencodeReason ?? '').includes('seoul/Peach 01'),
    `lý do đang là: ${JSON.stringify(itemMau?.reencodeReason)} — khi 5 clip mang 5 màu, câu hữu ` +
      `ích là màu NÀO đang làm clip này chậm`,
  );
  check(
    'cường độ vắng ⇒ plan nhận 1 (áp trọn), không phải 0 hay undefined',
    itemMau?.addIns?.lut?.cuongDo === 1,
    `cuongDo = ${JSON.stringify(itemMau?.addIns?.lut?.cuongDo)} — vắng mà thành 0 là bấm một màu ` +
      `rồi không thấy gì xảy ra`,
  );

  // Màu + khử ồn trên hai clip khác nhau ⇒ đếm đủ hai, không nuốt nhau.
  const mauVaOn = bangTron.map((s, i) =>
    i === 2 ? clip(s.id, i, { lutId: 'film-luts/bw/kodak_tri-x_400', lutCuong: 0.6 })
    : i === 11 ? clip(s.id, i, { khuOn: 'vua' })
    : s,
  );
  check(
    '1 clip có màu + 1 clip khử ồn ⇒ đếm đủ 2 mảnh nén lại',
    planCua(mauVaOn).reencodeCount === 2,
    `đếm được ${planCua(mauVaOn).reencodeCount}`,
  );

  /* FADE / ÂM LƯỢNG (04/09) đo NỬA TRÊN như LUT: từ `tiengVao`/`amLuong` trên clip tới con số hộp
     RENDER — nếu `resolveClipAddIns` quên chép fade sang `SourceAudioFx` thì `burnsIn` là false,
     clip đi đường copy, và Đại ca kéo tay nắm rồi nhận lại file y hệt. */
  const motFade = bangTron.map((s, i) => (i === 5 ? clip(s.id, i, { tiengVao: 0.5, tiengRa: 1 }) : s));
  const planFade = planCua(motFade);
  const itemFade = planFade.items.find((it) => it.segmentId === 'C6');
  check(
    'fade tiếng trên 1 clip trong 17 ⇒ «1 mảnh sẽ nén lại», plan mang đúng hai số',
    planFade.reencodeCount === 1 &&
      itemFade?.mode === 'precise' &&
      itemFade?.addIns?.fadeInSec === 0.5 &&
      itemFade?.addIns?.fadeOutSec === 1,
    `nén lại ${planFade.reencodeCount}, C6 = ${JSON.stringify(itemFade?.addIns)}`,
  );
  check(
    'lý do nén lại nói ra FADE/ÂM LƯỢNG, không phải «the batch is set to FRAME EXACT»',
    /faded|volume/.test(itemFade?.reencodeReason ?? ''),
    `lý do đang là: ${JSON.stringify(itemFade?.reencodeReason)}`,
  );
  const motAm = bangTron.map((s, i) => (i === 9 ? clip(s.id, i, { amLuong: 0.7 }) : s));
  const itemAm = planCua(motAm).items.find((it) => it.segmentId === 'C10');
  check(
    'âm lượng 0,7 trên 1 clip ⇒ chính clip ấy precise và plan mang volume 0,7',
    itemAm?.mode === 'precise' && itemAm?.addIns?.volume === 0.7,
    `C10 = ${itemAm?.mode}, addIns = ${JSON.stringify(itemAm?.addIns)}`,
  );
  // PHÉP NGHỊCH: `amLuong: 1` và fade 0 là «mặc định» — không được lấy mất tốc độ đĩa.
  const macDinh = bangTron.map((s, i) => (i === 9 ? clip(s.id, i, { amLuong: 1, tiengVao: 0, tiengRa: 0 }) : s));
  check(
    'amLuong 1 + fade 0 ⇒ 0 mảnh nén lại (không nới oan)',
    planCua(macDinh).reencodeCount === 0,
    `đếm được ${planCua(macDinh).reencodeCount} — volume=1 không dựng mắt lọc nào`,
  );
  // TẮT TIẾNG thắng fade: không có tiếng để fade, clip câm vẫn copy.
  const camFade = bangTron.map((s, i) => (i === 9 ? clip(s.id, i, { isMuted: true, tiengVao: 1, amLuong: 0.5 }) : s));
  check(
    'tắt tiếng + fade/âm lượng ⇒ 0 mảnh nén lại (tắt tiếng thắng)',
    planCua(camFade).reencodeCount === 0,
    `đếm được ${planCua(camFade).reencodeCount}`,
  );
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * C · PHÉP NGHỊCH — ba ca KHÔNG được nới cửa
 * ══════════════════════════════════════════════════════════════════════════════════════════ */

console.log('\n─── C · PHÉP NGHỊCH: ba ca phải GIỮ tốc độ đĩa');
{
  // 1. Nguồn KHÔNG có luồng tiếng. `[0:a]` là lỗi CỨNG trên file này, và khử ồn trên một file
  //    câm không làm gì được — nên nó không được lấy đi tốc độ đĩa của clip ấy.
  const cam = argvCua({ khuOn: 'vua' }, PROBE_CAM);
  check(
    'nguồn KHÔNG có tiếng ⇒ vẫn -c copy, không filtergraph nào',
    laCopy(cam) && doThi(cam) === '',
    `argv = ${cam.join(' ')} — [0:a] trên file câm là lỗi cứng, không phải một lượt render chậm`,
  );

  // 2. Tắt tiếng THẮNG khử ồn: `-an` bỏ hẳn tiếng gốc, lọc một thứ sắp bị vứt là trả tiền nén
  //    lại để nhận đúng cái file câm mà đường copy đã cho không.
  const tatTieng = argvCua({ khuOn: 'manh', muteSource: true }, PROBE_CO_TIENG);
  check(
    'clip TẮT TIẾNG + khử ồn ⇒ vẫn -c copy và vẫn -an',
    laCopy(tatTieng) && tatTieng.includes('-an') && doThi(tatTieng) === '',
    `argv = ${tatTieng.join(' ')}`,
  );

  // 3. Không bật gì ⇒ không ai bị nén lại. Đây là vế giữ cho cả gate khỏi trở thành «cứ nới là
  //    xanh»: một `planAddIns` trả về non-null cho MỌI clip cũng qua được nhóm A.
  const khongBat = argvCua({}, PROBE_CO_TIENG);
  check(
    'addIns rỗng ⇒ vẫn -c copy (không nới oan)',
    laCopy(khongBat) && doThi(khongBat) === '',
    `argv = ${khongBat.join(' ')} — nới oan là lấy mất tốc độ đĩa của clip không cần`,
  );

  /* 4. LUT CHƯA DỌN SÂN (mũi F6). `resolveClipAddIns` mô tả cái LUT trước khi có ai chép file —
        cùng khuôn với caption chưa có `pngPath`. Nới cửa cho một LUT không có đường là bắt clip
        nén lại vài phút để sinh ra ĐÚNG những byte mà đường copy cho không: mắt lọc không dựng
        được thì file ra không đổi một pixel nào. */
  const chuaDon = argvCua({ lut: { id: 'seoul/Peach 01', cuongDo: 1 } }, PROBE_CO_TIENG);
  check(
    'LUT CHƯA dọn sân (không `cubePath`) ⇒ vẫn -c copy',
    laCopy(chuaDon) && doThi(chuaDon) === '',
    `argv = ${chuaDon.join(' ')} — nén lại để không áp màu nào là tệ hơn cả không làm gì`,
  );

  /* 5. CƯỜNG ĐỘ 0. «0%» nghĩa là không màu; `blend=all_opacity=0` là trả trọn tiền encode để
        nhận lại đúng khung hình gốc. */
  const cuongKhong = argvCua(
    { lut: { id: 'seoul/Peach 01', cuongDo: 0, cubePath: CUBE_DA_DON } },
    PROBE_CO_TIENG,
  );
  check(
    'LUT ở cường độ 0 ⇒ vẫn -c copy',
    laCopy(cuongKhong) && doThi(cuongKhong) === '',
    `argv = ${cuongKhong.join(' ')}`,
  );
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * D · DÂY DẪN — badge ENC trên thẻ clip nói CÙNG một câu với cửa
 * ══════════════════════════════════════════════════════════════════════════════════════════ */

console.log('\n─── D · DÂY DẪN: thẻ clip có đeo dấu «sẽ nén lại» không');
{
  /*
   * `SegmentCard.tsx` tự dựng lại luật re-encode (`needsReencode`) từ hai selector đếm — nó KHÔNG
   * gọi `planAddIns`, và không thể gọi: nó không cầm probe. Nên hai bản luật ấy chỉ đi cùng nhau
   * bằng cách có người canh. Badge im lặng trên một clip đang bị nén lại là đúng cái làm con số
   * «nhanh gấp 113 lần thời gian thực» thành một lời hứa app không giữ được.
   *
   * Soi MÃ NGUỒN, không nạp store — cùng lẽ với verify-con-dau.ts C-ter.
   */
  const nguon = readFileSync(join(APP, 'src/cut/components/Timeline/SegmentCard.tsx'), 'utf8');
  check(
    '[SegmentCard.tsx] đọc được mã nguồn (mẫu khác rỗng)',
    nguon.length > 1000,
    `chỉ đọc được ${nguon.length} ký tự`,
  );
  const than = nguon.split('const needsReencode =')[1]?.split(';')[0] ?? '';
  check(
    '[SegmentCard.tsx] bóc được biểu thức needsReencode',
    than.length > 0,
    'không thấy `const needsReencode =` — đổi tên hay dời đi thì sửa phép này cùng lượt',
  );
  check(
    '[SegmentCard.tsx] needsReencode có tính tới khử ồn',
    /khuOn/i.test(than),
    `biểu thức đang là: ${than.trim()} — thiếu khử ồn thì thẻ clip không đeo badge ENC trong khi ` +
      `clip ấy đang thật sự bị nén lại`,
  );
  check(
    '[SegmentCard.tsx] needsReencode có tính tới LUT màu',
    /lut/i.test(than),
    `biểu thức đang là: ${than.trim()} — thiếu LUT thì thẻ clip không đeo badge ENC trong khi ` +
      `clip ấy đang thật sự bị nén lại`,
  );

  /*
   * `segmentNeedsReencode` (src/cut/types.ts) là CÂU TRẢ LỜI KHI MÙ — dùng cho caller không cầm
   * thư viện add-in. Nó cũng phải biết về khử ồn, vì khử ồn KHÔNG phụ thuộc thư viện nào: một
   * caller mù nói «copy» cho một clip đang bật khử ồn là nói sai chắc chắn, không phải nói dè dặt.
   */
  const nguonTypes = readFileSync(join(APP, 'src/cut/types.ts'), 'utf8');
  const thanHam = nguonTypes.split('export function segmentNeedsReencode')[1]?.split('\n}')[0] ?? '';
  check(
    '[types.ts] bóc được thân segmentNeedsReencode',
    thanHam.length > 0,
    'không thấy hàm — sửa phép này cùng lượt với chỗ đổi tên',
  );
  check(
    '[types.ts] segmentNeedsReencode có tính tới khử ồn',
    /khuOn/.test(thanHam),
    'câu-trả-lời-khi-mù bỏ sót khử ồn',
  );
  check(
    '[types.ts] segmentNeedsReencode có tính tới fade / âm lượng tiếng gốc (04/09)',
    /tiengGocCoHieuUng/.test(thanHam),
    'câu-trả-lời-khi-mù bỏ sót fade/âm lượng — `afade`/`volume=` là mắt lọc thật, không cần thư viện',
  );
  check(
    '[types.ts] segmentNeedsReencode có tính tới LUT màu',
    /lutId/.test(thanHam),
    'câu-trả-lời-khi-mù bỏ sót LUT — `lut3d` không cần thư viện add-in nào và không cần probe, ' +
      'nên nói «copy» cho một clip có màu là nói SAI chắc chắn, không phải nói dè dặt',
  );
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * E · SỐNG QUA MỘT LẦN LƯU
 * ══════════════════════════════════════════════════════════════════════════════════════════
 *
 * VÌ SAO PHÉP NÀY Ở ĐÂY chứ không ở một gate schema riêng: nó là CÙNG MỘT BỆNH với cả gate này —
 * «Đại ca bật một nấc rồi không có gì xảy ra». Bật «vừa» cho mười clip, lưu dự án, hôm sau mở ra
 * và mười nấc ấy biến mất là đúng cái triệu chứng ấy, chỉ chậm hơn một ngày. Máy phải canh cùng
 * chỗ với cái cửa, không thì nửa hợp đồng này có người canh và nửa kia không.
 *
 * Kèm phép nghịch: một tên nấc LẠ (file bị sửa tay, hay một bản app sau đổi tên nấc) phải bị BỎ,
 * không được chép nguyên — `THAM_SO_KHU_ON` tra bằng khoá, và một khoá ngoài bảng cho `undefined`
 * rồi lặng lẽ không lọc gì, tức file dự án nói một đằng file ra một nẻo.
 */

console.log('\n─── E · SỐNG QUA MỘT LẦN LƯU: nấc còn nguyên sau khi đóng và mở lại dự án');
{
  const anh = buildProjectDocument({
    segments: [clip('C1', 0, { khuOn: 'vua' })],
    overlays: [],
    musicTracks: [],
    tracks: [],
    cutSettings: DEFAULT_RENDER_SETTINGS,
    sources: [],
    autoSnapping: false,
    mainTrackMagnet: false,
  } as never);
  const chu = JSON.stringify(anh);
  check('bộ ghi đưa nấc vào file dự án', chu.includes('"khuOn":"vua"'), `file ghi ra: ${chu.slice(0, 300)}`);

  const mo = parseProjectDocument(chu);
  check(
    'mở lại ⇒ nấc còn nguyên là «vừa»',
    (mo.segments[0] as { khuOn?: string }).khuOn === 'vua',
    `đọc lại được: ${JSON.stringify((mo.segments[0] as { khuOn?: string }).khuOn)}`,
  );

  /* LUT sống qua một lần lưu — cùng bệnh, cùng chỗ canh (mũi F6). Bật màu cho mười clip, lưu dự
     án, hôm sau mở ra và mười màu biến mất là đúng triệu chứng «bật một thứ rồi không có gì xảy
     ra», chỉ chậm hơn một ngày. */
  const anhMau = buildProjectDocument({
    segments: [clip('C1', 0, { lutId: 'seoul/After Hours 01', lutCuong: 0.6 })],
    overlays: [],
    musicTracks: [],
    tracks: [],
    cutSettings: DEFAULT_RENDER_SETTINGS,
    sources: [],
    autoSnapping: false,
    mainTrackMagnet: false,
  } as never);
  const chuMau = JSON.stringify(anhMau);
  const moMau = parseProjectDocument(chuMau).segments[0] as { lutId?: string; lutCuong?: number };
  check(
    'mở lại ⇒ id LUT (CÓ DẤU CÁCH) và cường độ còn nguyên',
    moMau.lutId === 'seoul/After Hours 01' && moMau.lutCuong === 0.6,
    `đọc lại được: ${JSON.stringify(moMau)}`,
  );

  const mauLa = JSON.parse(chuMau);
  mauLa.segments[0].lutId = 'seoul/Khong Co That 99';
  const moMauLa = parseProjectDocument(JSON.stringify(mauLa)).segments[0] as { lutId?: string };
  check(
    'một id LUT KHÔNG có trong kho bị BỎ, không chép nguyên (phép nghịch)',
    moMauLa.lutId === undefined,
    `chép nguyên ${JSON.stringify(moMauLa.lutId)} — `+
      `\`lut3d=file=<hư không>\` KHÔNG im lặng như bên Retouch: ffmpeg bỏ CẢ CLIP và đỏ nguyên ` +
      `dòng render, nên thà mở dự án ra thấy clip mất màu`,
  );

  /* MỊN DA sống qua một lần lưu (mũi DA 04/09) — cùng bệnh, cùng chỗ canh. Và cùng phép KẸP:
     `projectSchema` đọc qua CHÍNH `minDaCuaClip` mà con dấu ô 19 dùng, nên một file sửa tay mang
     `{ min: 999, deu: 0 }` phải về đúng `{ min: 100 }` — nếu không thì mở dự án lên là cả kho clip
     đã cắt stale oan một lượt, vì con dấu băm một object mà argv không thể mang. */
  const anhDa = buildProjectDocument({
    segments: [clip('C1', 0, { da: { min: 70, deu: 30 } })],
    overlays: [],
    musicTracks: [],
    tracks: [],
    cutSettings: DEFAULT_RENDER_SETTINGS,
    sources: [],
    autoSnapping: false,
    mainTrackMagnet: false,
  } as never);
  const chuDa = JSON.stringify(anhDa);
  const moDa = parseProjectDocument(chuDa).segments[0] as { da?: { min?: number; deu?: number } };
  check(
    'mở lại ⇒ hai núm mịn da còn nguyên',
    moDa.da?.min === 70 && moDa.da?.deu === 30,
    `đọc lại được: ${JSON.stringify(moDa.da)}`,
  );
  const daLa = JSON.parse(chuDa);
  daLa.segments[0].da = { min: 999, deu: 0, khoaLa: 5 };
  const moDaLa = parseProjectDocument(JSON.stringify(daLa)).segments[0] as { da?: Record<string, number> };
  check(
    'số hỏng và khoá lạ bị DỌN: {min:999, deu:0, khoaLa:5} → {min:100} (phép nghịch)',
    moDaLa.da !== undefined && moDaLa.da.min === 100 && moDaLa.da.deu === undefined &&
      moDaLa.da.khoaLa === undefined,
    `đọc lại được: ${JSON.stringify(moDaLa.da)} — con dấu đang băm một object mà argv không mang được`,
  );

  /* FADE / ÂM LƯỢNG sống qua một lần lưu (04/09) — và KẸP: một số hỏng do sửa tay (fade 500 s trên
     clip 8 s, âm lượng 9) phải về đúng cái `sourceAudioSteps` sẽ làm, không thì file lưu nói một
     đằng file ra một nẻo. */
  const anhTieng = buildProjectDocument({
    segments: [clip('C1', 0, { tiengVao: 0.75, tiengRa: 2, amLuong: 0.8 })],
    overlays: [],
    musicTracks: [],
    tracks: [],
    cutSettings: DEFAULT_RENDER_SETTINGS,
    sources: [],
    autoSnapping: false,
    mainTrackMagnet: false,
  } as never);
  const chuTieng = JSON.stringify(anhTieng);
  const moTieng = parseProjectDocument(chuTieng).segments[0] as {
    tiengVao?: number;
    tiengRa?: number;
    amLuong?: number;
  };
  check(
    'mở lại ⇒ fade vào/ra và âm lượng còn nguyên',
    moTieng.tiengVao === 0.75 && moTieng.tiengRa === 2 && moTieng.amLuong === 0.8,
    `đọc lại được: ${JSON.stringify(moTieng)}`,
  );
  const tiengHong = JSON.parse(chuTieng);
  tiengHong.segments[0].tiengVao = 500;
  tiengHong.segments[0].tiengRa = -3;
  tiengHong.segments[0].amLuong = 9;
  const moHong = parseProjectDocument(JSON.stringify(tiengHong)).segments[0] as {
    tiengVao?: number;
    tiengRa?: number;
    amLuong?: number;
  };
  check(
    'số hỏng bị KẸP: fade 500 s → 8 s (độ dài clip), fade âm → bỏ, âm lượng 9 → 2 (phép nghịch)',
    moHong.tiengVao === 8 && moHong.tiengRa === undefined && moHong.amLuong === 2,
    `đọc lại được: ${JSON.stringify(moHong)} — chép nguyên là \`afade\` với st âm hay \`volume=9\``,
  );

  const banSuaTay = JSON.parse(chu);
  banSuaTay.segments[0].khuOn = 'CUC-MANH';
  const moLa = parseProjectDocument(JSON.stringify(banSuaTay));
  check(
    'một tên nấc LẠ bị BỎ, không chép nguyên (phép nghịch)',
    (moLa.segments[0] as { khuOn?: string }).khuOn === undefined,
    `chép nguyên ${JSON.stringify((moLa.segments[0] as { khuOn?: string }).khuOn)} — bảng tham số ` +
      `tra bằng khoá, khoá ngoài bảng cho undefined rồi lặng lẽ không lọc gì`,
  );
}

console.log('');
if (failed > 0) {
  console.log(`✗ CỬA «SẼ NÉN LẠI» THỦNG: ${failed} phép thử trượt (${passed} đạt).`);
  console.log(
    '  Đọc `planAddIns` (src/cut/engine/ffmpegArgs.ts) trước khi sửa. Trả nó về `null` cho một\n' +
      '  clip chỉ-có-hiệu-ứng là đưa lại đúng cái bẫy «bật công tắc mà file ra không đổi» — thứ\n' +
      '  chỉ có tai người bắt được, sau khi đã render cả băng.',
  );
  process.exit(1);
}
console.log(
  `✓ Bật hiệu ứng là clip thật sự được nén lại, và app đếm đúng — ${passed} phép thử: ` +
    `${HIEU_UNG.length} hiệu ứng (tiếng + hình) · băng ${SO_CLIP} mảnh · 5 phép nghịch giữ tốc độ ` +
    `đĩa · nấc, màu, fade và âm lượng sống qua một lần lưu.`,
);
