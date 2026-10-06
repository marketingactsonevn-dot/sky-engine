/**
 * GATE LỚP HIỆU CHỈNH — `npm run check:cut:dieuchinh` (FC-4, 11/09).
 *
 * Lớp hiệu chỉnh hứa bốn điều mà chỉ một phép thử mới giữ được:
 *   ① lớp áp lên COMPOSITE của hình bên dưới, TRONG phạm vi thời gian của nó — không nhuộm chữ,
 *      không đụng tiếng, không tràn ra ngoài cửa sổ;
 *   ② `opacity = 0` là IDENTITY — không phải «gần như không đổi», mà là argv trùng TỪNG BYTE;
 *   ③ thêm lớp KHÔNG đổi số file xuất (10 output vẫn 10 output), và chỉ clip GIAO nó mới stale;
 *   ④ lớp sống sót một vòng lưu-mở, kể cả cái TÊN của nó.
 *
 * Sáu khối:
 *   A · LƯU-MỞ: lớp + tên + bốn núm + độ mờ đi qua `buildProjectDocument` → `parseProjectDocument`.
 *   B · SỐ FILE + STALE: 10 clip, lớp phủ clip 4–6 ⇒ 10 item, đúng 3 clip đổi con dấu.
 *   C · IDENTITY: `opacity = 0` · `tat = true` · lớp rỗng ⇒ argv y hệt clip không có lớp nào.
 *   D · ARGV: cửa sổ `enable=` đúng, và ×rate trên clip 2× (nhánh hình đọc giờ NGUỒN).
 *   E · Z-ORDER: hai lớp ⇒ đúng thứ tự mảng `overlays`, không có trường `z` thứ hai.
 *   F · RENDER THẬT (khi có sidecar): độ sáng đổi TRONG cửa sổ, KHÔNG đổi ngoài cửa sổ.
 */
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

import { buildCutArgs } from '../../src/cut/engine/ffmpegArgs';
import { DEFAULT_RENDER_SETTINGS } from '../../src/cut/core/types';
import type { RenderSettings } from '../../src/cut/core/types';
import { buildExportPlan, resolveClipAddIns, stagePlanLuts, stagePlanTrangDa } from '../../src/cut/services/mediaExportService';
import { buildProjectDocument, parseProjectDocument } from '../../src/cut/services/projectSchema';
import { addInsDigestOf } from '../../src/cut/core/addInCoverage';
import { attachedAddInIds } from '../../src/cut/core/addInCoverage';
import { useStore } from '../../src/cut/store/useStore';
import type { OverlayItem, VideoSegment } from '../../src/cut/types';
import { PHIEN_BAN_TRON_MAT_NA_LOP } from '../../src/cut/engine/types';
import { CLIP_A3, CLIP_BI_ANH_HUONG, LOP_A3 } from './fixtures/conDauLopMatNaMau';

const run = promisify(execFile);
let passed = 0;
let failed = 0;
function check(ten: string, ok: boolean, chiTiet = ''): void {
  if (ok) {
    passed += 1;
    console.log(`  ✓ ${ten}`);
  } else {
    failed += 1;
    console.log(`  ✗ ${ten}${chiTiet ? ` — ${chiTiet}` : ''}`);
  }
}

const settings: RenderSettings = { ...DEFAULT_RENDER_SETTINGS, outputDir: '/tmp/dc', mode: 'copy' };

const clip = (id: string, timelineStart: number, dai: number, them: Partial<VideoSegment> = {}): VideoSegment => ({
  id,
  startTime: timelineStart,
  endTime: timelineStart + dai,
  timelineStart,
  tag: id,
  isRetained: true,
  overlayIds: [],
  musicIds: [],
  ...them,
});

const lop = (id: string, startTime: number, duration: number, them: Partial<OverlayItem> = {}): OverlayItem => ({
  id,
  type: 'adjust',
  startTime,
  duration,
  positionX: 50,
  positionY: 50,
  opacity: 1,
  mau: { phoiSang: 20 },
  ...them,
});

/* ══════════════════════════════════════════════════════════════════════════════════════════ */
console.log('─── A · LƯU-MỞ: lớp, TÊN, bốn núm và độ mờ sống qua một vòng');
{
  useStore.getState().clearAll();
  useStore.setState({
    segments: [clip('c1', 0, 5, { overlayIds: ['L1'] })],
    overlays: [lop('L1', 1, 2, { name: 'Ấm lên', mau: { phoiSang: 12, tuongPhan: -8, baoHoa: 30, nhietMau: 15 }, opacity: 0.6, lutId: 'seoul/After Hours 01', lutCuong: 0.4 })],
  } as never);
  const doc = parseProjectDocument(JSON.stringify(buildProjectDocument(useStore.getState())));
  const ra = doc.overlays.find((o) => o.id === 'L1');
  check('lớp sống sót và vẫn là type «adjust»', ra?.type === 'adjust', JSON.stringify(ra));
  check('TÊN sống sót (bộ ghi ghi từ 05/09, bộ đọc mới đọc từ 11/09)', ra?.name === 'Ấm lên', String(ra?.name));
  check('bốn núm đúng từng số', ra?.mau?.phoiSang === 12 && ra?.mau?.tuongPhan === -8 && ra?.mau?.baoHoa === 30 && ra?.mau?.nhietMau === 15, JSON.stringify(ra?.mau));
  check('độ mờ + LUT của lớp sống sót', ra?.opacity === 0.6 && ra?.lutId === 'seoul/After Hours 01' && ra?.lutCuong === 0.4);
  check('file ghi ra là schema v4', doc.version === 4, String(doc.version));
  // Núm 0 KHÔNG được giữ trong file: cùng luật `chinhMauCuaClip`, để clip cũ không stale oan.
  const doc0 = parseProjectDocument(JSON.stringify({ ...JSON.parse(JSON.stringify(buildProjectDocument(useStore.getState()))), overlays: [{ ...lop('L0', 0, 1), mau: { phoiSang: 0, tuongPhan: 0 } }] }));
  check('núm toàn 0 ⇒ `mau` không được ghi vào lớp (rỗng khi vắng)', doc0.overlays[0].mau === undefined, JSON.stringify(doc0.overlays[0].mau));
  /* MỊN DA CỦA LỚP (13/09): ba núm đi qua một vòng lưu-mở, kẹp bằng CHÍNH `minDaCuaClip` — file sửa
     tay ghi 999 thì mở lên phải thấy 100, núm 0 thì không được giữ. */
  const docDa = parseProjectDocument(JSON.stringify({ ...JSON.parse(JSON.stringify(buildProjectDocument(useStore.getState()))), overlays: [{ ...lop('LD', 0, 1), da: { min: 60, deu: 999, trang: 0 } }] }));
  check('lớp mang ba núm DA sống sót lưu-mở, kẹp đúng luật clip (60 · 100 · núm 0 bỏ)',
    docDa.overlays[0].da?.min === 60 && docDa.overlays[0].da?.deu === 100 && docDa.overlays[0].da?.trang === undefined, JSON.stringify(docDa.overlays[0].da));
}

/* ══════════════════════════════════════════════════════════════════════════════════════════ */
console.log('\n─── B · SỐ FILE RA KHÔNG ĐỔI, và chỉ clip GIAO nó mới stale');
{
  const segs = Array.from({ length: 10 }, (_, i) => clip(`c${i + 1}`, i * 5, 5, { overlayIds: i >= 3 && i <= 5 ? ['L1'] : [] }));
  // Lớp phủ clip 4–6 trên thước: [15, 30)
  const overlays = [lop('L1', 15, 15)];
  const plan = buildExportPlan({ segments: segs, settings, sourceName: 'src.mp4', addIns: { overlays, musicTracks: [] }, sourceDurationSec: 100 });
  check('10 clip + 1 lớp ⇒ VẪN đúng 10 file ra', plan.items.length === 10, String(plan.items.length));
  const attached = attachedAddInIds(segs);
  const digest = (s: VideoSegment, ovs: readonly OverlayItem[]) => addInsDigestOf(s, attachedAddInIds(segs), ovs, []).overlays;
  const doi = segs.filter((s) => digest(s, overlays) !== digest(s, []));
  check('đúng BA clip đổi con dấu (c4·c5·c6), bảy clip kia không', doi.length === 3 && doi.map((s) => s.id).join(',') === 'c4,c5,c6', doi.map((s) => s.id).join(','));
  check('bốn item giữa mang add-in lớp; item đầu không', (plan.items[3].addIns?.dieuChinh?.length ?? 0) === 1 && plan.items[0].addIns?.dieuChinh === undefined);
  check('clip bị lớp phủ chuyển sang precise (lớp dựng mắt lọc ⇒ không copy được)', plan.items[3].mode === 'precise' && plan.items[0].mode === 'copy', `${plan.items[3].mode} · ${plan.items[0].mode}`);
  // PHÉP NGHỊCH: lớp phủ 0 clip ⇒ 0 clip stale, và vẫn 10 file.
  const xa = [lop('L1', 500, 5)];
  const doiXa = segs.filter((s) => digest(s, xa) !== digest(s, []));
  check('phép nghịch: lớp nằm NGOÀI mọi clip ⇒ 0 clip stale', doiXa.length === 0, String(doiXa.length));
  void attached;
}

/* ══════════════════════════════════════════════════════════════════════════════════════════ */
console.log('\n─── C · IDENTITY: ba đường đều cho argv TRÙNG TỪNG BYTE với «không có lớp»');
{
  const seg = clip('c1', 0, 5, { overlayIds: ['L1'] });
  const goc = { inputPath: '/tmp/a.mp4', outputPath: '/tmp/out.mp4', start: 0, end: 5, mode: 'precise' as const, settings, probe: null };
  const argvKhongLop = buildCutArgs({ ...goc, addIns: null }).join(' ');
  const dungAddIns = (overlays: OverlayItem[]) =>
    resolveClipAddIns(seg, { overlays, musicTracks: [], attachedOverlayIds: new Set(['L1']), attachedMusicIds: new Set<string>() }).addIns;
  const ba: Array<[string, OverlayItem]> = [
    ['độ mờ = 0', lop('L1', 0, 5, { opacity: 0 })],
    ['tắt lớp (`tat`)', lop('L1', 0, 5, { tat: true })],
    ['lớp rỗng (không núm nào khác 0, không LUT)', lop('L1', 0, 5, { mau: {} })],
  ];
  for (const [ten, ov] of ba) {
    const addIns = dungAddIns([ov]);
    const argv = buildCutArgs({ ...goc, addIns }).join(' ');
    check(`${ten} ⇒ add-in không mang lớp nào, argv trùng từng byte`, (addIns?.dieuChinh ?? []).length === 0 && argv === argvKhongLop, `${(addIns?.dieuChinh ?? []).length} lớp`);
  }
  const coLop = dungAddIns([lop('L1', 0, 5)]);
  const argvCoLop = buildCutArgs({ ...goc, addIns: coLop }).join(' ');
  check('đối chứng dương: lớp THẬT ⇒ argv KHÁC (nếu bằng thì phép trên vô nghĩa)', argvCoLop !== argvKhongLop);

  /* LỚP CHỈ CÓ MỊN DA (13/09) — không núm màu, không LUT: trước hôm nay một lớp như thế là «rỗng»
     và bị bỏ ở cả ba cửa. Nay nó phải tới được add-in, argv và con dấu. */
  const chiDa = dungAddIns([lop('L1', 0, 5, { mau: undefined, da: { min: 50 } })]);
  check('lớp CHỈ có Mịn da ⇒ add-in mang `minDa`, không mang `mau`', chiDa?.dieuChinh?.[0]?.minDa?.min === 50 && chiDa?.dieuChinh?.[0]?.mau === undefined, JSON.stringify(chiDa?.dieuChinh));
  const khongDa = addInsDigestOf(seg, attachedAddInIds([seg]), [lop('L1', 0, 5)], []).overlays;
  const coDa = addInsDigestOf(seg, attachedAddInIds([seg]), [lop('L1', 0, 5, { da: { min: 50 } })], []).overlays;
  check('con dấu: thêm núm da ⇒ ĐỔI (thêm đúng ô `da:min50`); lớp không da không mang ô ấy (không clip nào stale oan)',
    coDa !== khongDa && coDa.includes('da:min50deu0trang0') && !khongDa.includes('da:'), `${khongDa} | ${coDa}`);
}

/* ══════════════════════════════════════════════════════════════════════════════════════════ */
console.log('\n─── D · ARGV: cửa sổ `enable=` đúng chỗ, và ×rate trên clip đã đổi tốc độ');
{
  const goc = { inputPath: '/tmp/a.mp4', outputPath: '/tmp/out.mp4', start: 0, end: 10, mode: 'precise' as const, settings, probe: null };
  const fc = (argv: string[]) => argv[argv.indexOf('-filter_complex') + 1] ?? '';
  const mot = fc(buildCutArgs({ ...goc, addIns: { dieuChinh: [{ mau: { phoiSang: 20 }, opacity: 1, startSec: 2, endSec: 6 }] } }));
  check('mắt màu mang `enable=between(t,2,6)` — đúng cửa sổ, ở rate 1', /eq=[^;]*enable='between\(t,2,6\)'/.test(mot), mot);
  check('chuỗi lọc KHÔNG có `blend` khi độ mờ = 1 (một mắt, không split)', !/blend/.test(mot), mot);
  const mo = fc(buildCutArgs({ ...goc, addIns: { dieuChinh: [{ mau: { phoiSang: 20 }, opacity: 0.5, startSec: 0, endSec: 10 }] } }));
  check('độ mờ < 1 ⇒ split + blend, và `enable` đặt trên MẮT MÀU chứ không trên blend', /split=2/.test(mo) && /blend=all_mode=normal:all_opacity=0.5/.test(mo) && !/blend[^;]*enable=/.test(mo), mo);
  const nhanh = fc(buildCutArgs({ ...goc, addIns: { tocDo: { rate: 2, giuCaoDo: true }, dieuChinh: [{ mau: { phoiSang: 20 }, opacity: 1, startSec: 1, endSec: 3 }] } }));
  check('clip 2×: cửa sổ ×2 theo GIỜ NGUỒN (setpts đứng cuối) ⇒ between(t,2,6)', /eq=[^;]*enable='between\(t,2,6\)'/.test(nhanh), nhanh);
  const sauMau = fc(buildCutArgs({ ...goc, addIns: { chinhMau: { phoiSang: -10 }, dieuChinh: [{ mau: { tuongPhan: 20 }, opacity: 1, startSec: 0, endSec: 10 }] } }));
  const iClip = sauMau.indexOf('[vmau]');
  const iLop = sauMau.indexOf('vdc0');
  check('lớp đứng SAU màu của chính clip trong chuỗi lọc', iClip >= 0 && iLop > iClip, `${iClip} → ${iLop}`);

  /* LỚP CÓ DA: một mắt `blend` GÁC cửa sổ, nhánh GỐC là đầu vào THỨ NHẤT, độ mờ đảo (1 − m). Đặt
     ngược thứ tự là ngoài cửa sổ ra hình đã mịn — phép render ở khối F đo điều ấy trên pixel. */
  const da = fc(buildCutArgs({ ...goc, addIns: { dieuChinh: [{ minDa: { min: 40 }, mau: { phoiSang: 10 }, opacity: 0.7, startSec: 2, endSec: 6 }] } }));
  check('lớp có da ⇒ `[vdc0_goc][…]blend=…all_opacity=0.3:enable=between(t,2,6)` — gốc đứng TRƯỚC',
    /\[vdc0_goc\]\[vdc0_m\]blend=all_mode=normal:all_opacity=0\.3:enable='between\(t,2,6\)'\[vdc0_ra\]/.test(da), da);
  check('trong lớp: DA → MÀU (maskedmerge đứng trước eq)', da.indexOf('maskedmerge') >= 0 && da.indexOf('maskedmerge') < da.indexOf('eq='), da);
  check('lớp có da KHÔNG gắn `enable=` lên mắt màu (cửa sổ gác ở một chỗ)', !/eq=[^;]*enable=/.test(da), da);
}

/* ══════════════════════════════════════════════════════════════════════════════════════════ */
console.log('\n─── E · Z-ORDER = THỨ TỰ MẢNG `overlays`, không có trường `z` thứ hai');
{
  const seg = clip('c1', 0, 5, { overlayIds: ['A', 'B'] });
  const thu = (ids: string[]) => {
    const overlays = ids.map((id) => lop(id, 0, 5, { mau: { phoiSang: id === 'A' ? 10 : 20 } }));
    const addIns = resolveClipAddIns(seg, { overlays, musicTracks: [], attachedOverlayIds: new Set(ids), attachedMusicIds: new Set<string>() }).addIns;
    return (addIns?.dieuChinh ?? []).map((l) => l.mau?.phoiSang).join(',');
  };
  check('A rồi B ⇒ 10,20', thu(['A', 'B']) === '10,20', thu(['A', 'B']));
  check('đảo mảng ⇒ 20,10 (thứ tự chồng đi theo mảng, không theo id)', thu(['B', 'A']) === '20,10', thu(['B', 'A']));
}


/* ══════════════════════════════════════════════════════════════════════════════════════════
 * I · LỚP MẶT NẠ: phiên bản chuỗi trộn trong con dấu ⇔ argv THẬT dựng `maskedmerge` của lớp (A3, 25/09)
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * `check:cut:condau` khối T chứng minh con dấu 2.6 gặp mã nay ⇒ đúng clip mang `mask=…@v<N>` chờ render lại. Nửa kia ở
 * đây, vì chỉ gate này nạp đường xuất: tập clip mà bản ghi lớp mang `@v<N>` PHẢI trùng tập clip mà argv xuất THẬT
 * (`resolveClipAddIns` → `buildCutArgs`) có `…[dcMask…_mask]maskedmerge` (mặt nạ của lớp vào `maskedmerge`) — lệch một phía là
 * clip đen trắng bị bỏ sót, lệch phía kia là clip không liên quan bị render oan. Và chuỗi trộn của lớp bị GHIM theo
 * phiên bản: đổi chuỗi mà quên tăng `PHIEN_BAN_TRON_MAT_NA_LOP` là đỏ ở đây (đúng khuôn của lỗi A3: sửa chuỗi, dấu đứng yên).
 */
console.log('\n─── I · LỚP MẶT NẠ: hậu tố phiên bản trong con dấu ⇔ argv thật có `maskedmerge` của lớp (A3)');
{
  const att = attachedAddInIds(CLIP_A3);
  const fcCua = (seg: VideoSegment): string => {
    const addIns = resolveClipAddIns(seg, { overlays: LOP_A3, musicTracks: [], attachedOverlayIds: att.overlays, attachedMusicIds: att.music }).addIns;
    /* LUT của lớp coi như ĐÃ dọn sân (`stagePlanLuts` điền `cubePath` — đường thật do engine trả, ngoài phạm vi gate
       thuần này); thiếu nó `planAddIns` bỏ lớp và khối này sẽ đo nhầm «lớp không dựng». */
    for (const l of addIns?.dieuChinh ?? []) if (l.lut) l.lut = { ...l.lut, cubePath: `/tmp/sky-a3/${l.lut.id.replace(/\W/g, '_')}.cube` };
    const argv = buildCutArgs({ inputPath: '/tmp/a3.mp4', outputPath: '/tmp/a3-out.mp4', start: seg.startTime, end: seg.endTime, mode: 'precise', settings, probe: null, addIns });
    return argv[argv.indexOf('-filter_complex') + 1] ?? '';
  };
  const HAU_TO = `@v${PHIEN_BAN_TRON_MAT_NA_LOP}"`;
  const coMaskedMergeLop = CLIP_A3.filter((s) => /\[dcMask\d+_mask\]maskedmerge/.test(fcCua(s))).map((s) => s.id);
  const coHauTo = CLIP_A3.filter((s) => addInsDigestOf(s, att, LOP_A3, []).overlays.includes(HAU_TO)).map((s) => s.id);
  check(`I1 argv thật: đúng ${CLIP_BI_ANH_HUONG.length} clip dựng \`maskedmerge\` của lớp (${CLIP_BI_ANH_HUONG.join('·')})`,
    coMaskedMergeLop.join(',') === CLIP_BI_ANH_HUONG.join(','), coMaskedMergeLop.join(','));
  check('I2 bản ghi lớp mang hậu tố phiên bản ⇔ argv có `maskedmerge` của lớp (cùng một tập, không hơn không kém)',
    coHauTo.join(',') === coMaskedMergeLop.join(','), `dấu [${coHauTo.join(',')}] · argv [${coMaskedMergeLop.join(',')}]`);
  /* Ghim chuỗi trộn theo phiên bản: băm các mắt `dcMask0…` của A1 (elip, một núm) — không đường file nào lọt vào. */
  const cumA1 = fcCua(CLIP_A3[0]).split(';').filter((c) => c.includes('dcMask0')).join(';');
  const sha = createHash('sha256').update(cumA1).digest('hex').slice(0, 16);
  const GHIM: Record<number, string> = { 2: 'fa79f773864adb86' };
  check(`I3 chuỗi trộn lớp mặt nạ khớp bản ghim của phiên bản ${PHIEN_BAN_TRON_MAT_NA_LOP} (sha ${sha})`,
    cumA1.includes('maskedmerge') && GHIM[PHIEN_BAN_TRON_MAT_NA_LOP] === sha,
    `ghim ${GHIM[PHIEN_BAN_TRON_MAT_NA_LOP] ?? '∅'} — đổi chuỗi trộn ⇒ TĂNG PHIEN_BAN_TRON_MAT_NA_LOP (engine/types.ts) rồi ghim sha mới; ` +
      `đừng chỉ ghim lại sha: clip đã xuất theo chuỗi cũ sẽ không hiện «cần render lại». Chuỗi: ${cumA1.slice(0, 400)}`);
}

/* ══════════════════════════════════════════════════════════════════════════════════════════ */
const HERE = fileURLToPath(new URL('.', import.meta.url));
const FFMPEG = join(HERE, '..', '..', 'src-tauri', 'binaries', 'ffmpeg-aarch64-apple-darwin');

async function renderThat(): Promise<void> {
  console.log('\n─── F · RENDER THẬT bằng sidecar: sáng lên TRONG cửa sổ, y nguyên NGOÀI cửa sổ');
  if (!existsSync(FFMPEG)) {
    console.log('  · bỏ qua (không có sidecar ffmpeg)');
    return;
  }
  const work = mkdtempSync(join(tmpdir(), 'sky-dieuchinh-'));
  try {
    const src = join(work, 'src.mp4');
    await run(FFMPEG, ['-y', '-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=gray:size=320x240:rate=30:duration=6', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', src]);
    const yavg = async (file: string, tu: number, den: number): Promise<number> => {
      const { stderr } = await run(FFMPEG, ['-hide_banner', '-loglevel', 'info', '-ss', String(tu), '-t', String(den - tu), '-i', file, '-vf', 'signalstats,metadata=print:key=lavfi.signalstats.YAVG', '-f', 'null', '-']);
      const so = [...stderr.matchAll(/YAVG=([0-9.]+)/g)].map((m) => Number(m[1]));
      return so.reduce((a, b) => a + b, 0) / Math.max(1, so.length);
    };
    const ra = join(work, 'ra.mp4');
    const argv = buildCutArgs({
      inputPath: src,
      outputPath: ra,
      start: 0,
      end: 6,
      mode: 'precise',
      settings: { ...settings, encoder: 'h264', quality: 26 },
      probe: null,
      addIns: { dieuChinh: [{ mau: { phoiSang: 60 }, opacity: 1, startSec: 2, endSec: 4 }] },
    });
    await run(FFMPEG, argv);
    const trong = await yavg(ra, 2.3, 3.7);
    const ngoai = await yavg(ra, 4.3, 5.7);
    const goc = await yavg(src, 4.3, 5.7);
    check(`TRONG cửa sổ sáng hơn hẳn: YAVG ${trong.toFixed(1)} > ${ngoai.toFixed(1)}`, trong > ngoai + 10, `${trong} vs ${ngoai}`);
    check(`NGOÀI cửa sổ y như nguồn: ${ngoai.toFixed(1)} ≈ ${goc.toFixed(1)} (lệch < 2)`, Math.abs(ngoai - goc) < 2, `${ngoai} vs ${goc}`);
    const masked = join(work, 'mask.mp4');
    await run(FFMPEG, buildCutArgs({ inputPath: src, outputPath: masked, start: 0, end: 6, mode: 'precise',
      settings: { ...settings, encoder: 'h264' }, probe: null,
      addIns: { dieuChinh: [{ mau: { phoiSang: 60 }, opacity: .5, startSec: 2, endSec: 4,
        matNa: { hinh: 'elip', x: .3, y: .25, rong: .2, cao: .2, feather: .02 } }] } }));
    const pixel = async (time: number, x: number, y: number) => {
      const { stdout } = await run(FFMPEG, ['-v', 'error', '-ss', String(time), '-i', masked, '-frames:v', '1', '-vf', `format=rgb24,crop=1:1:${x}:${y}`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { encoding: 'buffer' });
      return stdout[0];
    };
    const inside = await pixel(3, 96, 60), below = await pixel(3, 96, 180), after = await pixel(5, 96, 60);
    check('mask lệch tâm: đúng vùng trên trái sáng, vùng dưới nguyên gốc, hết cửa sổ nguyên gốc', inside > below + 15 && Math.abs(below - after) < 3, `${inside}/${below}/${after}`);

  } catch (e) {
    check('render thật chạy trót lọt', false, String((e as { stderr?: string }).stderr ?? e).slice(0, 500));
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

/* ══════════════════════════════════════════════════════════════════════════════════════════ */
async function donSanHong(): Promise<void> {
  console.log('\n─── G · DỌN SÂN HỎNG chỉ được bỏ ĐÚNG thứ hỏng (13/09 — `conGiDeNung` thiếu màu và da)');
  const seg1 = clip('c1', 0, 5, { lutId: 'seoul/Peach 01', mau: { phoiSang: 30 } });
  const p1 = buildExportPlan({ segments: [seg1], settings, sourceName: 'a.mp4', addIns: { overlays: [], musicTracks: [] }, sourceDurationSec: 10 });
  await stagePlanLuts(p1, new Map([['c1', seg1]]), { mode: 'copy' } as never, async () => { throw new Error('hỏng'); });
  check(`[tái hiện 13/09] LUT không dọn được ⇒ clip mất LUT nhưng GIỮ Phơi sáng 30 và vẫn nén lại (${JSON.stringify(p1.items[0].addIns)} · ${p1.items[0].mode})`,
    p1.items[0].addIns?.chinhMau?.phoiSang === 30 && !p1.items[0].addIns?.lut && p1.items[0].mode === 'precise');

  const seg2 = clip('c2', 0, 5, { da: { min: 60, trang: 40 } });
  const p2 = buildExportPlan({ segments: [seg2], settings, sourceName: 'a.mp4', addIns: { overlays: [], musicTracks: [] }, sourceDurationSec: 10 });
  await stagePlanTrangDa(p2, new Map([['c2', seg2]]), { mode: 'copy' } as never, async () => { throw new Error('hỏng'); });
  check(`[tái hiện 13/09] bảng trắng không ghi được ⇒ GIỮ Mịn 60, bỏ Trắng — đúng như câu báo «smoothing still applies» (${JSON.stringify(p2.items[0].addIns)} · ${p2.items[0].mode})`,
    p2.items[0].addIns?.minDa?.min === 60 && p2.items[0].addIns?.minDa?.trang === undefined && p2.items[0].mode === 'precise');

  /* LỚP «Mịn da + LUT» (không núm màu), LUT dọn sân hỏng ⇒ lớp phải còn, mang da, mất LUT. Soát chéo
     13/09 dựng lại: trước bản vá `donSanLop` chỉ giữ lớp có `mau` ⇒ `addIns = null`, file ra không mịn. */
  const segLut = clip('cl', 0, 5, { overlayIds: ['LL'] });
  const pLut = buildExportPlan({ segments: [segLut], settings, sourceName: 'a.mp4', addIns: { overlays: [lop('LL', 0, 5, { mau: undefined, da: { min: 60 }, lutId: 'seoul/Peach 01' })], musicTracks: [] }, sourceDurationSec: 10 });
  await stagePlanLuts(pLut, new Map([['cl', segLut]]), { mode: 'copy' } as never, async () => { throw new Error('hỏng'); });
  check(`[soát chéo 13/09] LUT của LỚP «Mịn da + LUT» hỏng ⇒ lớp CÒN, giữ Mịn 60, bỏ LUT (${JSON.stringify(pLut.items[0].addIns?.dieuChinh)})`,
    pLut.items[0].addIns?.dieuChinh?.length === 1 && pLut.items[0].addIns.dieuChinh[0].minDa?.min === 60 && !pLut.items[0].addIns.dieuChinh[0].lut && pLut.items[0].mode === 'precise');

  const seg3 = clip('c3', 0, 5, { overlayIds: ['LA', 'LB'] });
  const lopTrang = [lop('LA', 0, 5, { mau: undefined, da: { trang: 50 } }), lop('LB', 0, 5, { mau: undefined, da: { min: 30, trang: 50 } })];
  const p3 = buildExportPlan({ segments: [seg3], settings, sourceName: 'a.mp4', addIns: { overlays: lopTrang, musicTracks: [] }, sourceDurationSec: 10 });
  await stagePlanTrangDa(p3, new Map([['c3', seg3]]), { mode: 'copy' } as never, async () => '/tmp/sky-san/trang-da.cube');
  check('LỚP có núm Trắng ⇒ `cubePath` được điền cho CẢ HAI lớp (một bảng chung)',
    p3.items[0].addIns?.dieuChinh?.length === 2 && p3.items[0].addIns.dieuChinh.every((l) => l.minDa?.cubePath === '/tmp/sky-san/trang-da.cube'), JSON.stringify(p3.items[0].addIns?.dieuChinh));
  const p4 = buildExportPlan({ segments: [seg3], settings, sourceName: 'a.mp4', addIns: { overlays: lopTrang, musicTracks: [] }, sourceDurationSec: 10 });
  await stagePlanTrangDa(p4, new Map([['c3', seg3]]), { mode: 'copy' } as never, async () => { throw new Error('hỏng'); });
  check('bảng hỏng ⇒ lớp CHỈ có Trắng rơi khỏi danh sách; lớp còn Mịn 30 ở lại, không mang Trắng',
    p4.items[0].addIns?.dieuChinh?.length === 1 && p4.items[0].addIns.dieuChinh[0].minDa?.min === 30 && p4.items[0].addIns.dieuChinh[0].minDa?.trang === undefined, JSON.stringify(p4.items[0].addIns?.dieuChinh));

  /* LUẬT KIẾN TRÚC, KHÔNG PHẢI MỘT CA (13/09). `conGiDeNung` là một DANH SÁCH CHÉP TAY các trường
     của `ClipAddIns`, và nó đã quên hai trường (`chinhMau`, `minDa`) suốt từ 04/09 — mỗi mũi hiệu
     ứng mới là một lần phải nhớ thêm một dòng, đúng khuôn «lỗi tái phát = lỗi kiến trúc». Phép này
     ĐỌC mã nguồn: mọi trường của `ClipAddIns` (kể cả phần thừa kế `SourceAudioFx`) phải được hàm ấy
     (hay `coHieuUngTiengGoc` nó gọi) nhắc tới — trừ `muteSource` và `quyDaoDoc`, cố ý không tính (xem
     chú thích hàm). Thêm một add-in mới mà quên ⇒ đỏ ở đây, trước khi một clip mất hiệu ứng trong im lặng
     (this check has caught a real miss once: HDR `daiMau` had been forgotten).
     Miễn `quyDaoDoc` (HM-AI-22) chỉ đúng chừng nào `stagePlanBanDoc` — lượt DUY NHẤT ghi trường ấy — chạy SAU
     mọi lượt dọn sân có thể đưa `addIns` về `null` qua `conGiDeNung`: đứng trước một lượt như thế là quỹ đạo
     bám mặt bị vứt im lặng và bản dọc về cắt giữa. Phép thứ hai dưới đây canh thứ tự ấy. */
  const nguonTypes = readFileSync(join(HERE, '..', '..', 'src', 'cut', 'engine', 'types.ts'), 'utf8');
  const nguonArgs = readFileSync(join(HERE, '..', '..', 'src', 'cut', 'engine', 'ffmpegArgs.ts'), 'utf8');
  const truongCua = (ten: string): string[] => {
    const m = new RegExp(`export interface ${ten}[^{]*\\{([\\s\\S]*?)\\n\\}`).exec(nguonTypes);
    return m ? [...m[1].matchAll(/^  ([a-zA-Z]+)\??:/gm)].map((x) => x[1]) : [];
  };
  const truong = [...truongCua('ClipAddIns'), ...truongCua('SourceAudioFx')];
  const thanHam = (ten: string): string => {
    const i0 = nguonArgs.indexOf(`export function ${ten}(`);
    return i0 < 0 ? '' : nguonArgs.slice(i0, nguonArgs.indexOf('\n}\n', i0));
  };
  const than = thanHam('conGiDeNung') + thanHam('coHieuUngTiengGoc');
  const MIEN = new Set(['muteSource', 'quyDaoDoc']);
  const quen = truong.filter((k) => !MIEN.has(k) && !new RegExp(`\\.${k}\\b`).test(than));
  check(`[kiến trúc] mọi trường của ClipAddIns (${truong.length}) đều có mặt trong \`conGiDeNung\` — quên: ${quen.join(', ') || 'không'}`,
    truong.length >= 15 && quen.length === 0, quen.join(', '));
  const nguonXuat = readFileSync(join(HERE, '..', '..', 'src', 'cut', 'services', 'mediaExportService.ts'), 'utf8');
  const viTri = (ten: string): number => nguonXuat.indexOf(`await ${ten}(plan`);
  const donSan = ['stagePlanLuts', 'stagePlanTrangDa', 'stagePlanChongRung', 'stagePlanPhuDe', 'stagePlanMatNaTuDo'];
  const banDoc = viTri('stagePlanBanDoc');
  const lech = donSan.filter((t) => viTri(t) < 0 || viTri(t) > banDoc);
  check(`[kiến trúc] miễn \`quyDaoDoc\` còn đúng: \`stagePlanBanDoc\` chạy SAU ${donSan.length} lượt dọn sân — lệch: ${lech.join(', ') || 'không'}`,
    banDoc > 0 && lech.length === 0, `stagePlanBanDoc @${banDoc}`);
}

async function renderDa(): Promise<void> {
  console.log('\n─── H · RENDER THẬT: MỊN DA của lớp — mịn TRONG cửa sổ, từng bit gốc NGOÀI cửa sổ');
  if (!existsSync(FFMPEG)) {
    console.log('  · bỏ qua (không có sidecar ffmpeg)');
    return;
  }
  const work = mkdtempSync(join(tmpdir(), 'sky-dieuchinh-da-'));
  try {
    /* Nền MÀU DA (Y≈161 · Cb≈109 · Cr≈154 — lọt mặt nạ `NGUONG_DA`) có nhiễu luma theo thời gian:
       mịn da hạ độ lệch chuẩn luma, nên độ lệch chuẩn là thước đo trực tiếp của núm. Đo 13/09:
       15,5 → 13,0 trong cửa sổ, 15,55 = 15,55 ngoài cửa sổ. 26/09 (TAY-A5, dốc bảo vệ biên trên mức 50):
       15,53 → 14,32 — hạt σ≈15 cùng biên độ với sợi lông mày nên cửa kMin giữ lại nhiều hơn; đó là giá đã
       đo của việc bớt quầng nhạt quanh mày (dốc A5), nên ngưỡng 1,5 → 1,0. Q3 26/09 (cửa cấu trúc `doLoiCauTruc` thay
       dốc A5): 15,53 → 14,46 — hạt bị hộp nhỏ xoá nên không thành «cấu trúc»; ngưỡng giữ 1,0. */
    const src = join(work, 'da.mp4');
    await run(FFMPEG, ['-y', '-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=0xd29c82:size=320x240:rate=30:duration=4,noise=c0s=24:c0f=t', '-c:v', 'libx264', '-crf', '12', '-pix_fmt', 'yuv420p', src]);
    const ra = join(work, 'ra.mp4');
    const argv = buildCutArgs({
      inputPath: src, outputPath: ra, start: 0, end: 4, mode: 'precise',
      settings: { ...settings, encoder: 'h264', quality: 12 },
      probe: { video: { width: 320, height: 240 } } as never,
      addIns: { dieuChinh: [{ minDa: { min: 100 }, opacity: 1, startSec: 1, endSec: 2.5 }] },
    });
    await run(FFMPEG, argv);
    const doLech = async (file: string, t: number): Promise<number> => {
      const { stdout } = (await run(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-ss', String(t), '-i', file, '-frames:v', '1', '-vf', 'format=gray,crop=200:140:60:50', '-f', 'rawvideo', '-'], { encoding: 'buffer' } as never)) as unknown as { stdout: Buffer };
      const a = Array.from(stdout);
      const m = a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
      return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / Math.max(1, a.length));
    };
    const trong = await doLech(ra, 1.5);
    const ngoai = await doLech(ra, 3.2);
    const gocNgoai = await doLech(src, 3.2);
    const gocTrong = await doLech(src, 1.5);
    check(`TRONG cửa sổ da mịn hơn nguồn: độ lệch ${trong.toFixed(2)} < ${gocTrong.toFixed(2)} − 1,0`, trong < gocTrong - 1.0, `${trong} vs ${gocTrong}`);
    check(`NGOÀI cửa sổ y như nguồn: ${ngoai.toFixed(2)} ≈ ${gocNgoai.toFixed(2)} (lệch < 0,3) — gốc là đầu vào THỨ NHẤT của blend`, Math.abs(ngoai - gocNgoai) < 0.3, `${ngoai} vs ${gocNgoai}`);
  } catch (e) {
    check('render mịn da của lớp chạy trót lọt', false, String((e as { stderr?: string }).stderr ?? e).slice(0, 500));
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

renderThat().then(donSanHong).then(renderDa).then(() => {
  console.log('');
  if (failed > 0) {
    console.log(`✗ LỚP HIỆU CHỈNH: ${failed} phép trượt (${passed} đạt).`);
    process.exit(1);
  }
  console.log(`✓ Lớp hiệu chỉnh — ${passed} phép: lưu-mở · số file không đổi · identity ở độ mờ 0 · cửa sổ enable ×rate · z-order theo mảng · mịn da (argv · dọn sân · render) · render thật.`);
});
