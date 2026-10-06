/**
 * GATE `check:cut:hieuung` — KHUNG HIỆU ỨNG VIDEO MỚI (HM-KT-07 Pha A).
 *
 * Hiệu ứng hình mới được khai MỘT lần (`src/cut/hieuUng/`), và mọi đường của app đọc sổ. Gate này canh
 * hai thứ: (1) TỪNG BẢN KHAI đủ phần và thật thà — mặc định là identity, mắt lọc đi đúng `[vao]`→`[ra]`,
 * nhãn trung gian mang tiền tố riêng, con dấu có mẩu, bậc nằm trong bảng bậc, chuỗi ffmpeg ở
 * min/mặc định/max GHIM bằng fixture (`fixtures/hieu_ung.json`, khuôn Concat: thiếu fixture là đỏ);
 * (2) ĐƯỜNG ỐNG — bộ đọc dự án, `segmentNeedsReencode`, kế hoạch xuất, `buildCutArgs` (vị trí trong
 * chuỗi, IDENTITY trùng byte), ffmpeg THẬT chạy đồ thị (kể cả áp HAI lần một hiệu ứng trong một đồ thị).
 *
 * Gate đăng ký thêm hiệu ứng THỬ (`hieuUngThu.ts`) để đường ống có một mẫu đủ phần độc lập với hiệu ứng
 * thật. Mọi phép khối A đều chạy cho MỌI bản khai trong sổ — thêm hiệu ứng là có phép, không sửa file này.
 * Khối G (HM-FC-12) đo RIÊNG hai hiệu ứng thật đầu tiên: tối góc so `vignette.apply` của engine
 * Retouch THẬT (một công thức, hai workspace) và hạt so phân bố lý thuyết của `noise` (tích phân số).
 *
 * Đối chứng dương (khối D, mỗi lượt): năm bản khai HỎNG CỐ Ý — thiếu ô con dấu · mặc định không identity ·
 * nhãn trung gian cố định · bậc ngoài bảng · fixture lệch một chữ số — mỗi cái PHẢI bị bắt. `--phachoi`
 * đăng ký một bản khai thiếu ô con dấu vào SỔ THẬT ⇒ cả gate PHẢI thoát ≠ 0.
 *
 * `--in` in bản fixture hiện hành (dán vào `fixtures/hieu_ung.json` khi VIẾT hiệu ứng mới — đọc từng chuỗi
 * trước khi dán; gate không tự ghi fixture).
 */
import { execFile } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

import {
  DAI_BAC,
  chuoiHieuUng,
  conDauHieuUng,
  dangKyHieuUng,
  docHieuUngClip,
  giaTriDayDu,
  giaTriMacDinh,
  hieuUngCuaClip,
  kiemDinhNghia,
  soHieuUng,
  tienToNhan,
  type DinhNghiaHieuUng,
  type GiaTriHieuUng,
} from '../../src/cut/hieuUng';
import { buildCutArgs, num } from '../../src/cut/engine/ffmpegArgs';
import { buildExportPlan } from '../../src/cut/services/mediaExportService';
import { buildProjectDocument, parseProjectDocument } from '../../src/cut/services/projectSchema';
import { DEFAULT_RENDER_SETTINGS, type RenderSettings } from '../../src/cut/core/types';
import { segmentNeedsReencode, type OverlayItem, type VideoSegment } from '../../src/cut/types';
import { HIEU_UNG_THU } from './hieuUngThu';
import { TOI_GOC, bangToiGoc, heSoLuoiMatNa } from '../../src/cut/hieuUng/toiGoc';
import { sucHat } from '../../src/cut/hieuUng/hatPhim';
import { QUANG_SANG, luoiQuang } from '../../src/cut/hieuUng/quang';
import { addInsDigestOf, attachedAddInIds } from '../../src/cut/core/addInCoverage';
import { lopDieuChinhDungDuoc } from '../../src/cut/core/lopDieuChinh';
import { lopXemThuTaiGiay, thongSoXemThu } from '../../src/cut/components/xemThuMau';

const HERE = dirname(fileURLToPath(import.meta.url));
const APP = resolve(HERE, '..', '..');
const FIXTURE = join(HERE, 'fixtures', 'hieu_ung.json');
const SIDECAR = process.env.CUT_FFMPEG ? resolve(process.env.CUT_FFMPEG) : join(APP, 'src-tauri', 'binaries', 'ffmpeg-aarch64-apple-darwin');
const run = promisify(execFile);
const IN_FIXTURE = process.argv.includes('--in');
const PHA_CHOI = process.argv.includes('--phachoi');

let failed = 0;
let passed = 0;
function check(label: string, ok: boolean, detail = ''): void {
  if (ok) {
    passed += 1;
    console.log(`  ✓ ${label}`);
  } else {
    failed += 1;
    console.log(`  ✗ ${label}${detail ? ` — ${detail}` : ''}`);
  }
}

dangKyHieuUng(HIEU_UNG_THU);

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * PHÉP KIỂM MỘT BẢN KHAI — dùng cho sổ thật (khối A) VÀ cho bản hỏng cố ý (khối D)
 * ══════════════════════════════════════════════════════════════════════════════════════════ */

const VAO = 'vin';

/** Chuỗi mắt lọc của MỘT hiệu ứng ở lần áp `lanAp`, như `chuoiHieuUng` dựng (không qua sổ — bản hỏng không có trong sổ). */
function matLoc(dn: DinhNghiaHieuUng, p: GiaTriHieuUng, lanAp = 0, vao = VAO): string[] {
  if (dn.laIdentity(p)) return [];
  const tien = tienToNhan(lanAp, 0);
  return dn.ffmpeg(p, { vao, ra: tien, nhan: (ten) => `${tien}_${ten}`, so: num, cao: 1080 });
}

/**
 * Tên ca fixture → tham số: mặc định, rồi từng núm ở min và max (bỏ mút trùng mặc định). Bản khai có núm
 * mở cổng (`numMoCong`, HM-FC-12): núm TẠO HÌNH được ghim khi cổng MỞ (núm cổng ở mút xa mặc định nhất
 * phía min) — ghim chúng ở cổng đóng là ghim chuỗi rỗng, không canh được gì.
 */
function caFixture(dn: DinhNghiaHieuUng): Array<[string, GiaTriHieuUng]> {
  const md = giaTriMacDinh(dn);
  const cong = dn.thamSo.find((ts) => ts.khoa === dn.numMoCong);
  const coSo = cong ? { ...md, [cong.khoa]: cong.min !== cong.macDinh ? cong.min : cong.max } : md;
  const ca: Array<[string, GiaTriHieuUng]> = [['mac-dinh', md]];
  for (const ts of dn.thamSo) {
    const nen = ts === cong ? md : coSo;
    if (ts.min !== ts.macDinh) ca.push([`${ts.khoa}=min`, { ...nen, [ts.khoa]: ts.min }]);
    if (ts.max !== ts.macDinh) ca.push([`${ts.khoa}=max`, { ...nen, [ts.khoa]: ts.max }]);
  }
  return ca;
}

function fixtureHienHanh(dn: DinhNghiaHieuUng): Record<string, string> {
  return Object.fromEntries(caFixture(dn).map(([ten, p]) => [ten, matLoc(dn, p).join(';')]));
}

/** Mọi lỗi của một bản khai, không kể fixture. Rỗng = đủ phần. */
function loiBanKhai(dn: DinhNghiaHieuUng, soKhac: readonly DinhNghiaHieuUng[]): string[] {
  const loi = kiemDinhNghia(dn);
  if (loi.length > 0) return loi;
  const dai = DAI_BAC.filter((d) => dn.bac >= d.tu && dn.bac <= d.den);
  if (dai.length !== 1) loi.push(`bậc ${dn.bac} nằm trong ${dai.length} dải của DAI_BAC (phải đúng 1)`);
  const trung = soKhac.find((k) => k !== dn && (k.bac === dn.bac || k.id === dn.id));
  if (trung) loi.push(`trùng bậc/id với «${trung.id}»`);
  const md = giaTriMacDinh(dn);
  if (dn.oConDau(md) !== '' && dn.laIdentity(md)) loi.push('identity mà ô con dấu KHÔNG rỗng');
  for (const [ten, p] of caFixture(dn).slice(1)) {
    const pc = giaTriDayDu(dn, p);
    if (dn.laIdentity(pc)) continue;
    if (!dn.oConDau(pc)) loi.push(`${ten}: không identity mà ô con dấu RỖNG — đổi núm sẽ không làm clip stale`);
    const ml = matLoc(dn, pc);
    if (ml.length === 0) { loi.push(`${ten}: không identity mà không dựng mắt lọc nào`); continue; }
    if (!ml[0].startsWith(`[${VAO}]`)) loi.push(`${ten}: chuỗi đầu không đọc [${VAO}] — ${ml[0]}`);
    const tien = tienToNhan(0, 0);
    if (!ml[ml.length - 1].endsWith(`[${tien}]`)) loi.push(`${ten}: chuỗi cuối không ghi [${tien}]`);
    const nhan = ml.join(';').match(/\[[^\]]+\]/g) ?? [];
    const la = nhan.map((x) => x.slice(1, -1)).filter((x) => x !== VAO && x !== tien && !x.startsWith(`${tien}_`));
    if (la.length > 0) loi.push(`${ten}: nhãn trung gian KHÔNG qua ctx.nhan — ${[...new Set(la)].join(', ')} (áp hai lần là ffmpeg từ chối cả đồ thị)`);
  }
  // Hai tham số khác nhau (min vs max của cùng núm) ⇒ hai mẩu con dấu khác nhau.
  for (const ts of dn.thamSo) {
    const a = giaTriDayDu(dn, { ...md, [ts.khoa]: ts.min });
    const b = giaTriDayDu(dn, { ...md, [ts.khoa]: ts.max });
    if (!dn.laIdentity(a) && !dn.laIdentity(b) && dn.oConDau(a) === dn.oConDau(b)) loi.push(`núm ${ts.khoa}: min và max cho CÙNG mẩu con dấu`);
  }
  return loi;
}

function loiFixture(dn: DinhNghiaHieuUng, ghim: Record<string, string> | undefined): string[] {
  if (!ghim) return [`chưa có fixture cho «${dn.id}» trong fixtures/hieu_ung.json (chạy --in để in bản hiện hành)`];
  const hien = fixtureHienHanh(dn);
  const loi: string[] = [];
  for (const [ten, chuoi] of Object.entries(hien)) {
    if (!(ten in ghim)) loi.push(`thiếu ca «${ten}»`);
    else if (ghim[ten] !== chuoi) loi.push(`ca «${ten}» lệch:\n        ghim: ${ghim[ten]}\n        nay : ${chuoi}`);
  }
  for (const ten of Object.keys(ghim)) if (!(ten in hien)) loi.push(`ca thừa «${ten}» (núm đã đổi dải?)`);
  if (ghim['mac-dinh'] !== undefined && ghim['mac-dinh'] !== '') loi.push('ca mặc định phải ghim chuỗi RỖNG (identity)');
  return loi;
}

/* ══════════════════════════════════════════════════════════════════════════════════════════ */

if (PHA_CHOI) {
  /* Bản khai THIẾU ô con dấu (trả rỗng) vào SỔ THẬT: mọi khối phải thấy và gate phải đỏ. */
  dangKyHieuUng({ ...HIEU_UNG_THU, id: 'phaChoi', tenConDau: 'phaChoi', bac: 260, oConDau: () => '' });
  console.log('⚠️  --phachoi: một bản khai thiếu ô con dấu đã vào sổ — gate PHẢI đỏ');
}

const ghimTatCa: Record<string, Record<string, string>> = existsSync(FIXTURE) ? JSON.parse(readFileSync(FIXTURE, 'utf8')) : {};

if (IN_FIXTURE) {
  console.log(JSON.stringify(Object.fromEntries(soHieuUng().map((dn) => [dn.id, fixtureHienHanh(dn)])), null, 2));
  process.exit(0);
}

console.log(`check:cut:hieuung — ${soHieuUng().length} bản khai trong sổ (${soHieuUng().map((d) => `${d.id}@${d.bac}`).join(', ')})`);

console.log('\n─── A · Bảng bậc + từng bản khai đủ phần, fixture ghim chuỗi ffmpeg');
{
  const dai = [...DAI_BAC];
  check(
    'DAI_BAC: dải tăng dần, không chồng nhau, mỗi dải có lý do',
    dai.every((d, i) => d.tu <= d.den && d.lyDo.length > 20 && (i === 0 || d.tu > dai[i - 1].den)),
    JSON.stringify(dai.map((d) => [d.ten, d.tu, d.den])),
  );
  const so = soHieuUng();
  check('sổ sắp theo bậc tăng dần', so.every((d, i) => i === 0 || d.bac > so[i - 1].bac), so.map((d) => d.bac).join(','));
  for (const dn of so) {
    const loi = loiBanKhai(dn, so);
    check(`[${dn.id}] bản khai đủ phần (identity · nhãn · con dấu · bậc)`, loi.length === 0, loi.join(' · '));
    const lf = loiFixture(dn, ghimTatCa[dn.id]);
    check(`[${dn.id}] fixture min/mặc định/max khớp từng byte (${caFixture(dn).length} ca)`, lf.length === 0, lf.join(' · '));
  }
  const thua = Object.keys(ghimTatCa).filter((id) => !so.some((d) => d.id === id));
  check('fixture không có id thừa (hiệu ứng đã gỡ khỏi sổ)', thua.length === 0, thua.join(', '));
}

console.log('\n─── B · Đường ống: dự án → con dấu → kế hoạch xuất → argv (hiệu ứng thử)');
const settings: RenderSettings = { ...DEFAULT_RENDER_SETTINGS, outputDir: '/tmp/khong-ghi' };
const clip = (them: Partial<VideoSegment> = {}): VideoSegment => ({
  id: 'c1',
  startTime: 0,
  endTime: 2,
  timelineStart: 0,
  tag: 'c1',
  rawFileName: 'c1.mp4',
  isRetained: true,
  overlayIds: [],
  musicIds: [],
  ...them,
});
/** argv lô xuất THẬT của một clip (không LUT/phụ đề để khỏi dọn sân). */
function argvCua(c: VideoSegment, overlays: OverlayItem[] = [], nguon = '/in.mp4', ra = '/out.mp4'): string[] {
  const plan = buildExportPlan({ segments: [c], settings, sourceName: 'nguon.mp4', addIns: { overlays, musicTracks: [] }, sourceDurationSec: 10 });
  const it = plan.items[0];
  return buildCutArgs({
    inputPath: nguon,
    outputPath: ra,
    start: it.start,
    end: it.end,
    mode: it.mode,
    settings,
    probe: { video: { width: 320, height: 180 }, audio: null } as never,
    addIns: it.addIns ?? undefined,
  });
}
const fcCua = (argv: string[]): string => argv[argv.indexOf('-filter_complex') + 1] ?? '';
const HU = { thuNghiem: { heSo: 130, nang: -10 } };
{
  /* Bộ đọc dự án: lưu → mở. Id đã biết chuẩn hoá (núm mặc định rơi, số ngoài dải kẹp); id lạ giữ nguyên. */
  const snap = {
    sourceRef: null, sources: [], csvFileName: null, overlays: [], musicTracks: [], tracks: [],
    cutSettings: DEFAULT_RENDER_SETTINGS, autoSnapping: true, mainTrackMagnet: false, previewFraming: '16:9',
    segments: [clip({ hieuUng: { thuNghiem: { heSo: 999, nang: 0 }, hieuUngMoiHon: { muc: 40 } } })],
  };
  const doc = parseProjectDocument(JSON.stringify(buildProjectDocument(snap as never)));
  const hu = doc.segments[0]?.hieuUng;
  check('lưu → mở: núm ngoài dải kẹp về 150, núm mặc định RƠI', JSON.stringify(hu?.thuNghiem) === '{"heSo":150}', JSON.stringify(hu));
  check('lưu → mở: id LẠ (bản cài mới hơn) được GIỮ nguyên', JSON.stringify(hu?.hieuUngMoiHon) === '{"muc":40}', JSON.stringify(hu));
  const docMd = parseProjectDocument(JSON.stringify(buildProjectDocument({ ...snap, segments: [clip({ hieuUng: { thuNghiem: { heSo: 100 } } })] } as never)));
  check('lưu → mở: hiệu ứng ở identity ⇒ trường VẮNG (không khoá rác)', docMd.segments[0]?.hieuUng === undefined, JSON.stringify(docMd.segments[0]?.hieuUng));
  check('docHieuUngClip bỏ khoá sai dạng / giá trị không phải số', JSON.stringify(docHieuUngClip({ 'x y': { a: 1 }, la: { a: 'x', b: 2 }, thuNghiem: [] })) === '{"la":{"b":2}}');

  check('segmentNeedsReencode: vắng / identity ⇒ KHÔNG nén lại', !segmentNeedsReencode(clip()) && !segmentNeedsReencode(clip({ hieuUng: { thuNghiem: { heSo: 100, nang: 0 } } })));
  check('segmentNeedsReencode: có hiệu ứng ⇒ nén lại', segmentNeedsReencode(clip({ hieuUng: HU })));
  check('ô 23: identity ⇒ rỗng; có hiệu ứng ⇒ «thuNghiem:heSo=130,nang=-10»',
    conDauHieuUng(clip({ hieuUng: { thuNghiem: {} } })) === '' && conDauHieuUng(clip({ hieuUng: HU })) === 'thuNghiem:heSo=130,nang=-10',
    conDauHieuUng(clip({ hieuUng: HU })));

  /* IDENTITY: hiệu ứng ở mặc định / id lạ ⇒ argv TRÙNG TỪNG BYTE clip không trường, vẫn `-c copy`. */
  const goc = argvCua(clip());
  const md = argvCua(clip({ hieuUng: { thuNghiem: { heSo: 100, nang: 0 }, hieuUngMoiHon: { muc: 40 } } }));
  check('IDENTITY: mặc định + id lạ ⇒ argv trùng từng byte clip trơn', JSON.stringify(md) === JSON.stringify(goc), md.join(' '));
  check('IDENTITY: clip trơn vẫn đi `-c copy`', goc.includes('copy') && !goc.includes('-filter_complex'), goc.join(' '));

  const co = argvCua(clip({ hieuUng: HU }));
  const fc = fcCua(co);
  check('có hiệu ứng ⇒ nén lại với filtergraph mang đúng chuỗi của bản khai',
    fc.includes(chuoiHieuUng(hieuUngCuaClip(clip({ hieuUng: HU })), 'vbase', num).chains.join(';')), fc);

  /* VỊ TRÍ TRONG CHUỖI: sau chín núm màu (và sau lớp hiệu chỉnh), trước biến đổi video chính. */
  const fcMau = fcCua(argvCua(clip({ hieuUng: HU, mau: { phoiSang: 20 }, bienDoi: { x: 60 } })));
  const iMau = fcMau.indexOf('[vmau]');
  const iHu = fcMau.indexOf('lutrgb');
  check('thứ tự: [vmau] (chín núm) → hiệu ứng (đọc [vmau])', iMau >= 0 && fcMau.includes('[vmau]lutrgb') && iHu > iMau, fcMau);
  /* Biến đổi video chính (`motion_*`) phải ĐỌC nhãn ra của khe hiệu ứng, và đứng sau nó. */
  check('thứ tự: hiệu ứng → biến đổi video chính (biến đổi đọc [hu0_0])',
    fcMau.includes('[hu0_0]split') && fcMau.indexOf('motion_') > fcMau.indexOf('null[hu0_0]'), fcMau);
  const lop: OverlayItem = { id: 'L1', type: 'adjust', startTime: 0, duration: 2, positionX: 50, positionY: 50, opacity: 1, mau: { phoiSang: 30 } };
  const fcLop = fcCua(argvCua(clip({ hieuUng: HU, overlayIds: ['L1'] }), [lop]));
  const nhanLop = fcLop.match(/\[([a-z0-9_]+)\]lutrgb/)?.[1] ?? '';
  check('thứ tự: lớp hiệu chỉnh → hiệu ứng (đầu vào hiệu ứng là nhãn ra của lớp, không phải [vbase])', nhanLop !== '' && nhanLop !== 'vbase' && fcLop.indexOf(`[${nhanLop}]`) < fcLop.indexOf('lutrgb'), `${nhanLop} · ${fcLop}`);
}

console.log('\n─── C · ffmpeg THẬT (sidecar): đồ thị chạy, áp HAI lần không đụng nhãn, hiệu ứng có thật');
if (!existsSync(SIDECAR)) {
  console.log(`  ⊘ BỎ QUA — không thấy sidecar ${relative(APP, SIDECAR)}`);
} else {
  const sanh = mkdtempSync(join(tmpdir(), 'hieuung-'));
  try {
    const nguon = join(sanh, 'nguon.mp4');
    /* Nửa trái testsrc2 (màu bão hoà — đồ thị thật), nửa phải xám 0x707070 (để ĐO hiệu ứng: kênh bão hoà
       0/255 bị `lutrgb` kẹp nên trung bình gần như không đổi dù hiệu ứng chạy đúng). */
    await run(SIDECAR, ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc2=s=160x180:r=25:d=3', '-f', 'lavfi', '-i', 'color=c=0x707070:s=160x180:r=25:d=3',
      '-filter_complex', '[0:v][1:v]hstack', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', nguon]);
    const ra = join(sanh, 'ra.mp4');
    const argv = argvCua(clip({ hieuUng: HU }), [], nguon, ra);
    let rc = 0;
    try { await run(SIDECAR, argv); } catch (e) { rc = (e as { code?: number }).code ?? 1; }
    check('argv lô xuất có hiệu ứng chạy thật trên sidecar (exit 0)', rc === 0 && existsSync(ra) && statSync(ra).size > 0, `rc ${rc}`);

    /* Áp HAI lần cùng hiệu ứng trong MỘT đồ thị (lần 0 và lần 1 — khuôn của lớp hiệu chỉnh sau này). */
    const ds = hieuUngCuaClip(clip({ hieuUng: HU }));
    const a = chuoiHieuUng(ds, 'v0', num, 0);
    const b = chuoiHieuUng(ds, a.nhan, num, 1);
    const fc2 = ['[0:v]setpts=PTS-STARTPTS[v0]', ...a.chains, ...b.chains].join(';');
    let rc2 = 0;
    try { await run(SIDECAR, ['-y', '-loglevel', 'error', '-i', nguon, '-frames:v', '2', '-filter_complex', fc2, '-map', `[${b.nhan}]`, '-f', 'null', '-']); } catch (e) { rc2 = (e as { code?: number }).code ?? 1; }
    check('áp HAI lần một hiệu ứng trong một đồ thị ⇒ ffmpeg nhận (nhãn không đụng)', rc2 === 0, fc2);

    /* Hiệu ứng CÓ THẬT: trung bình kênh R của khung ra khác nguồn đúng chiều (hệ số 130 %, nâng −10). */
    const tb = async (f: string): Promise<number> => {
      const { stdout } = await run(SIDECAR, ['-loglevel', 'error', '-ss', '1', '-i', f, '-frames:v', '1', '-vf', 'crop=120:140:180:20,format=rgb24', '-f', 'rawvideo', '-']
        , { encoding: 'buffer', maxBuffer: 1 << 20 } as never) as unknown as { stdout: Buffer };
      let s = 0;
      for (let i = 0; i < stdout.length; i += 3) s += stdout[i];
      return s / (stdout.length / 3);
    };
    const [tbNguon, tbRa] = await Promise.all([tb(nguon), tb(ra)]);
    const kyVong = Math.trunc(tbNguon * 1.3 - 10);
    check(`hiệu ứng có thật: R trung bình vùng xám ${tbNguon.toFixed(1)} → ${tbRa.toFixed(1)} (kỳ vọng ${kyVong} ± 3)`, Math.abs(tbRa - kyVong) <= 3, '');
  } finally {
    rmSync(sanh, { recursive: true, force: true });
  }
}

console.log('\n─── D · Đối chứng dương: bản khai hỏng cố ý PHẢI bị bắt');
{
  const soGia = [...soHieuUng()];
  const hong: Array<[string, DinhNghiaHieuUng, (loi: string[]) => boolean]> = [
    ['thiếu ô con dấu (oConDau luôn rỗng)', { ...HIEU_UNG_THU, id: 'hong1', oConDau: () => '' }, (l) => l.some((x) => x.includes('ô con dấu RỖNG'))],
    ['mặc định KHÔNG identity', { ...HIEU_UNG_THU, id: 'hong2', laIdentity: () => false }, (l) => l.some((x) => x.includes('mặc định không phải identity'))],
    ['nhãn trung gian cố định', { ...HIEU_UNG_THU, id: 'hong3', ffmpeg: (p, ctx) => HIEU_UNG_THU.ffmpeg(p, { ...ctx, nhan: () => 'tam' }) }, (l) => l.some((x) => x.includes('KHÔNG qua ctx.nhan'))],
    ['bậc ngoài bảng bậc', { ...HIEU_UNG_THU, id: 'hong4', bac: 999 }, (l) => l.some((x) => x.includes('DAI_BAC'))],
    ['thiếu hàm ffmpeg', { ...HIEU_UNG_THU, id: 'hong5', ffmpeg: undefined as never }, (l) => l.some((x) => x.includes('thiếu ffmpeg'))],
  ];
  for (const [ten, dn, bat] of hong) {
    const loi = loiBanKhai(dn, soGia);
    check(`bắt được: ${ten}`, bat(loi), loi.join(' · ') || 'KHÔNG bắt được lỗi nào');
  }
  const ghim = { ...fixtureHienHanh(HIEU_UNG_THU) };
  const khoa = Object.keys(ghim).find((k) => ghim[k] !== '') as string;
  ghim[khoa] = ghim[khoa].replace(/1\.3|0\.5|1\.5/, (m) => (m === '0.5' ? '0.6' : m + '1'));
  check('bắt được: fixture lệch một chữ số', loiFixture(HIEU_UNG_THU, ghim).length > 0, JSON.stringify(ghim[khoa]));
}

console.log('\n─── E · Số chỗ phải sửa khi thêm MỘT hiệu ứng (đo bằng liệt kê import)');
{
  const tatCa: string[] = [];
  const duyet = (d: string) => {
    for (const ten of readdirSync(d)) {
      const f = join(d, ten);
      if (statSync(f).isDirectory()) duyet(f);
      else if (/\.(ts|tsx)$/.test(ten)) tatCa.push(f);
    }
  };
  duyet(join(APP, 'src'));
  /* Import nào RESOLVE về đúng thư mục sổ (`src/cut/hieuUng`) — không khớp chữ: tab Thiết kế cũng có một `./hieuUng` khác. */
  const SO_DIR = join(APP, 'src', 'cut', 'hieuUng');
  const docSo = tatCa.filter((f) => !f.startsWith(`${SO_DIR}/`) &&
    [...readFileSync(f, 'utf8').matchAll(/from '(\.[^']*)'/g)].some((m) => resolve(dirname(f), m[1]) === SO_DIR));
  const kieuCu = tatCa.filter((f) => /minDaCuaClip|\bMinDaAddIn\b|minDa\?:/.test(readFileSync(f, 'utf8')));
  console.log(`  · đường KHUNG: ${docSo.length} file đọc sổ, KHÔNG sửa khi thêm hiệu ứng: ${docSo.map((f) => relative(join(APP, 'src'), f)).join(', ')}`);
  console.log(`  · đường CŨ (mịn da — hiệu ứng hình gần nhất thêm kiểu rải): ${kieuCu.length} file mang tên nó trong src/`);
  /* Chín cửa của một hiệu ứng hình — mỗi cửa một file đọc sổ; thiếu một là có một đường không biết hiệu ứng mới. */
  const CUA: Record<string, string> = {
    'cut/types.ts': 'kiểu clip + segmentNeedsReencode',
    'cut/core/fingerprint.ts': 'con dấu ô 23',
    'cut/services/mediaExportService.ts': 'kế hoạch xuất (resolveClipAddIns)',
    'cut/engine/ffmpegArgs.ts': 'argv (planAddIns)',
    'cut/services/projectSchema.ts': 'bộ đọc dự án',
    'cut/components/xemThuMau.ts': 'lớp xem thử',
    'cut/components/NhomHieuUng.tsx': 'bảng thuộc tính (clip + lớp hiệu chỉnh)',
    /* HM-FC-12 lát 3: hiệu ứng trên LỚP HIỆU CHỈNH — một phép «lớp dùng được» cho argv · con dấu · xem thử. */
    'cut/core/lopDieuChinh.ts': 'lớp hiệu chỉnh (lopDieuChinhDungDuoc)',
    'cut/core/addInCoverage.ts': 'con dấu lớp hiệu chỉnh',
  };
  const coDoc = new Set(docSo.map((f) => relative(join(APP, 'src'), f)));
  const thieu = Object.entries(CUA).filter(([f]) => !coDoc.has(f)).map(([f, v]) => `${v} (${f})`);
  check(`khung được đọc ở đủ ${Object.keys(CUA).length} cửa (${Object.values(CUA).join(' · ')})`, thieu.length === 0, `thiếu: ${thieu.join(', ')}`);
  check(`thêm hiệu ứng = 1 file khai + 1 dòng sổ + fixture (đường cũ chạm ${kieuCu.length} file)`, kieuCu.length >= 6);
}

console.log('\n─── G · Hiệu ứng THẬT (HM-FC-12): tối góc = công thức Retouch · hạt = phân bố của `noise` · quầng / halation');
{
  const mdToi = giaTriMacDinh(TOI_GOC);
  /* G1 · Bảng `lut2` của tối góc: hàng 0 (tâm khung, trọng số 0) PHẢI là hàm đồng nhất — tối góc không được
     đổi tông giữa khung; mỗi hàng đơn điệu theo giá trị; tối (K < 0) không làm sáng, sáng không làm tối. */
  for (const luong of [-100, -40, 40, 100]) {
    const bang = bangToiGoc({ ...mdToi, luong }, num);
    let dongNhat = true;
    let donDieu = true;
    let dungChieu = true;
    for (let x = 0; x < 256; x++) if (bang[x] !== x) dongNhat = false;
    for (let y = 0; y < 256; y++) {
      for (let x = 0; x < 256; x++) {
        const v = bang[y * 256 + x];
        if (x > 0 && v < bang[y * 256 + x - 1]) donDieu = false;
        if (luong < 0 ? v > x : v < x) dungChieu = false;
      }
    }
    const goc = bang[255 * 256 + 128];
    check(`bảng tối góc lượng ${luong}: tâm = đồng nhất · đơn điệu · đúng chiều (xám 128 ở góc → ${goc})`, dongNhat && donDieu && dungChieu, `${dongNhat} ${donDieu} ${dungChieu}`);
  }

  /* G2 · IDENTITY của hiệu ứng thật: lượng 0 (kể cả khi núm tạo hình đã kéo) ⇒ argv trùng từng byte, ô 23 rỗng. */
  const tronThat = argvCua(clip());
  const mdThat = clip({ hieuUng: {
    quangSang: { luong: 0, banKinh: 55 }, halation: { luong: 0, banKinh: 8, nguong: 5 },
    toiGoc: { luong: 0, diemGiua: 80, doMem: 10 }, hatPhim: { luong: 0 },
  } });
  check('IDENTITY thật: quầng · halation · tối góc lượng 0 (+ núm hình đã kéo) · hạt 0 ⇒ argv trùng từng byte, không nén lại, ô 23 rỗng',
    JSON.stringify(argvCua(mdThat)) === JSON.stringify(tronThat) && !segmentNeedsReencode(mdThat) && conDauHieuUng(mdThat) === '');

  /* G3 · Thứ tự trong khe theo bậc: tối góc (200) đọc nhãn trước khe, hạt (300) đọc nhãn ra của tối góc. */
  const HAI = { toiGoc: { luong: -50, doMem: 70 }, hatPhim: { luong: 30 } };
  const fcHai = fcCua(argvCua(clip({ hieuUng: HAI })));
  check('khe theo bậc: tối góc [hu0_0] rồi hạt đọc [hu0_0]',
    /\]format=gbrp,split=2\[hu0_0_hinh\]/.test(fcHai) && fcHai.includes('[hu0_0]format=pix_fmts=yuv420p|yuv422p|yuv444p,noise=c0s=') && fcHai.indexOf('lut2') < fcHai.indexOf('noise='), fcHai);
  check('ô 23: «toiGoc:luong=-50,doMem=70;hatPhim:luong=30»', conDauHieuUng(clip({ hieuUng: HAI })) === 'toiGoc:luong=-50,doMem=70;hatPhim:luong=30', conDauHieuUng(clip({ hieuUng: HAI })));
  /* Sức hạt theo khổ: probe 320×180 ⇒ H/1080 = 1/6. */
  check('sức hạt theo khổ khung: lượng 30 @ 180 dòng ⇒ c0s=2 · @ 1080 ⇒ 11 · @ 2160 ⇒ 21',
    fcHai.includes('noise=c0s=2:') && sucHat({ luong: 30 }, 1080) === 11 && sucHat({ luong: 30 }, 2160) === 21, fcHai.match(/noise=c0s=\d+/)?.[0] ?? '');

  if (!existsSync(SIDECAR)) {
    console.log(`  ⊘ BỎ QUA G4–G6 — không thấy sidecar ${relative(APP, SIDECAR)}`);
  } else {
    const sanh = mkdtempSync(join(tmpdir(), 'hieuung-that-'));
    try {
      const W = 320;
      const H = 180;
      const raw = (f: string, pix = 'rgb24', w = W, h = H) => ['-f', 'rawvideo', '-pix_fmt', pix, '-s', `${w}x${h}`, '-r', '25', '-i', f];
      /* Nguồn đo: dốc R theo X, dốc G theo Y, B hằng — mọi mức từ tối tới sáng ở mọi vị trí trên khung. */
      const dungDoc = async (f: string, w: number, h: number) =>
        run(SIDECAR, ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', `color=c=black:s=${w}x${h}:d=1`, '-frames:v', '1',
          '-vf', "format=gbrp,geq=r='20+215*X/(W-1)':g='20+215*Y/(H-1)':b='128'", '-f', 'rawvideo', '-pix_fmt', 'rgb24', f]);
      const doc = join(sanh, 'doc.rgb');
      await dungDoc(doc, W, H);
      const chayKhe = async (vao: string, hu: Record<string, Record<string, number>>, ra: string, pixRa: string, soKhung = 1, w = W, h = H) => {
        const cum = chuoiHieuUng(hieuUngCuaClip(clip({ hieuUng: hu })), 'vin', num, 0, h);
        await run(SIDECAR, ['-y', '-loglevel', 'error', ...raw(vao, 'rgb24', w, h), '-filter_complex', ['[0:v]null[vin]', ...cum.chains].join(';'),
          '-map', `[${cum.nhan}]`, '-frames:v', String(soKhung), '-f', 'rawvideo', '-pix_fmt', pixRa, ra]);
        return readFileSync(ra);
      };

      /* G4 · Tối góc ↔ ENGINE RETOUCH THẬT: cùng tấm dốc qua `vignette.apply` của `engine/retouch` — một công thức. */
      const PY = join(APP, '..', 'engine', '.venv', 'bin', 'python');
      if (!existsSync(PY)) {
        console.log('  ⊘ BỎ QUA G4 — không thấy engine/.venv (so với Retouch cần Python của engine)');
      } else {
        /* Ba ca ở 320×180 (lưới mặt nạ đủ khổ, k = 1) + một ca 1920×1080 đi LƯỚI 1/2 rồi phóng (k = 2 — đường
           của mọi clip 1080p): phép phóng song tuyến không được kéo lệch khỏi Retouch quá cùng ngưỡng. */
        const doc1080 = join(sanh, 'doc1080.rgb');
        await dungDoc(doc1080, 1920, 1080);
        const caG4: Array<[Record<string, number>, number, number, string]> = [
          [{ luong: -60, diemGiua: 30, doTron: -50, doMem: 20 }, W, H, doc],
          [{ luong: 70, diemGiua: 65, doTron: 60, doMem: 80 }, W, H, doc],
          [{ luong: -100 }, W, H, doc],
          [{ luong: -80, diemGiua: 40, doMem: 10 }, 1920, 1080, doc1080],
        ];
        for (const [p, w, h, nguonDoc] of caG4) {
          const pd = giaTriDayDu(TOI_GOC, p);
          const ff = await chayKhe(nguonDoc, { toiGoc: p }, join(sanh, 'toi_ff.rgb'), 'rgb24', 1, w, h);
          const ma = [
            'import sys, numpy as np',
            'from retouch.vignette import apply',
            'from retouch.params import VignetteParams',
            `a = np.frombuffer(open(${JSON.stringify(nguonDoc)}, 'rb').read(), np.uint8).reshape(${h}, ${w}, 3).astype(np.float32) / 255`,
            `o = apply(np.ascontiguousarray(a[..., ::-1]), VignetteParams(amount=${pd.luong}, midpoint=${pd.diemGiua}, roundness=${pd.doTron}, feather=${pd.doMem}))`,
            'sys.stdout.buffer.write(np.clip(np.round(o[..., ::-1] * 255), 0, 255).astype(np.uint8).tobytes())',
          ].join('\n');
          const { stdout: rt } = await run(PY, ['-c', ma], { cwd: join(APP, '..', 'engine'), encoding: 'buffer', maxBuffer: 1 << 26 } as never) as unknown as { stdout: Buffer };
          let lonNhat = 0;
          let tong = 0;
          let khacGoc = 0;
          const docB = readFileSync(nguonDoc);
          for (let i = 0; i < ff.length; i++) {
            const d = Math.abs(ff[i] - rt[i]);
            lonNhat = Math.max(lonNhat, d);
            tong += d;
            khacGoc = Math.max(khacGoc, Math.abs(ff[i] - docB[i]));
          }
          const tb = tong / ff.length;
          check(`tối góc ${JSON.stringify(p)} @ ${w}×${h} (lưới 1/${heSoLuoiMatNa(h)}) ↔ vignette.apply của Retouch: lệch lớn nhất ${lonNhat} · TB ${tb.toFixed(3)} mức (hiệu ứng tới ${khacGoc} mức)`,
            rt.length === ff.length && lonNhat <= 2 && tb <= 0.25 && khacGoc >= 20, `${rt.length}/${ff.length}`);
        }
      }

      /* G5 · Hạt ↔ phân bố lý thuyết: tấm xám phẳng, Y hằng ⇒ độ lệch chuẩn của Y ra = độ lệch chuẩn của
         trunc(kẹp(z · sức/√3)) — tích phân số, không phải con số chép tay. */
      const xam = join(sanh, 'xam.rgb');
      await run(SIDECAR, ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', `color=c=0x808080:s=${W}x${H}:r=25:d=0.08`, '-frames:v', '2', '-f', 'rawvideo', '-pix_fmt', 'rgb24', xam]);
      const lechLyThuyet = (suc: number): number => {
        const sg = suc / Math.sqrt(3);
        let m1 = 0;
        let m2 = 0;
        const buoc = 1e-3;
        for (let z = -8; z <= 8; z += buoc) {
          const pz = Math.exp(-z * z / 2) / Math.sqrt(2 * Math.PI) * buoc;
          const n = Math.trunc(Math.max(-128, Math.min(127, z * sg)));
          m1 += n * pz;
          m2 += n * n * pz;
        }
        return Math.sqrt(m2 - m1 * m1);
      };
      const lechY = (b: Buffer, khung: number): number => {
        const y = b.subarray(khung * W * H * 3, khung * W * H * 3 + W * H);
        let s = 0;
        let s2 = 0;
        for (const v of y) { s += v; s2 += v * v; }
        const tb = s / y.length;
        return Math.sqrt(s2 / y.length - tb * tb);
      };
      for (const luong of [20, 60, 100]) {
        const suc = sucHat({ luong }, H);
        const ra = await chayKhe(xam, { hatPhim: { luong } }, join(sanh, 'hat.yuv'), 'yuv444p', 2);
        const doDuoc = lechY(ra, 0);
        const lt = lechLyThuyet(suc);
        check(`hạt lượng ${luong} @ ${H} dòng (c0s=${suc}): độ lệch chuẩn Y đo ${doDuoc.toFixed(3)} ↔ lý thuyết ${lt.toFixed(3)} (±6 %)`,
          Math.abs(doDuoc / lt - 1) <= 0.06, '');
      }
      /* G6 · Hạt đổi theo khung (cờ `t`) và TẤT ĐỊNH giữa hai lần xuất (hạt giống cố định của `noise`). */
      const a = await chayKhe(xam, { hatPhim: { luong: 60 } }, join(sanh, 'hat_a.yuv'), 'yuv444p', 2);
      const b = await chayKhe(xam, { hatPhim: { luong: 60 } }, join(sanh, 'hat_b.yuv'), 'yuv444p', 2);
      const k0 = a.subarray(0, W * H);
      const k1 = a.subarray(W * H * 3, W * H * 4);
      check('hạt: khung 1 ≠ khung 2 (hạt mới mỗi khung) · hai lần xuất trùng từng byte (tất định)', !k0.equals(k1) && a.equals(b), `${a.length} byte`);

      /* G7 · argv lô xuất THẬT mang cả hai hiệu ứng chạy được trên sidecar (probe 320×180 như khối B). */
      const nguon = join(sanh, 'nguon.mp4');
      await run(SIDECAR, ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc2=s=320x180:r=25:d=2', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', nguon]);
      const ra = join(sanh, 'ra.mp4');
      let rc = 0;
      try { await run(SIDECAR, argvCua(clip({ hieuUng: HAI }), [], nguon, ra)); } catch (e) { rc = (e as { code?: number }).code ?? 1; }
      check('argv lô xuất có tối góc + hạt chạy thật trên sidecar (exit 0, file có khung)', rc === 0 && existsSync(ra) && statSync(ra).size > 0, `rc ${rc}`);

      /* G8 · QUẦNG SÁNG + HALATION (lát 2) trên tấm «nền tối 40 + ô trắng giữa»: quầng loang ra cạnh ô, góc xa
         gần như không đổi (lọc sáng val²/255 — bóng tối không bị bạc); halation ấm (ΔR > ΔG > ΔB) và nền dưới
         ngưỡng KHÔNG đổi một mức. */
      const o = join(sanh, 'o.rgb');
      await run(SIDECAR, ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', `color=c=0x282828:s=${W}x${H}:d=1`, '-frames:v', '1',
        '-vf', "format=gbrp,geq=r='if(lt(abs(X-W/2),20)*lt(abs(Y-H/2),20),250,40)':g='if(lt(abs(X-W/2),20)*lt(abs(Y-H/2),20),250,40)':b='if(lt(abs(X-W/2),20)*lt(abs(Y-H/2),20),250,40)'",
        '-f', 'rawvideo', '-pix_fmt', 'rgb24', o]);
      const oB = readFileSync(o);
      const px = (b: Buffer, x: number, y: number) => [0, 1, 2].map((c) => b[(y * W + x) * 3 + c]);
      const canh = [W / 2 + 24, H / 2];
      const xa = [4, 4];
      const q = await chayKhe(o, { quangSang: { luong: 80, banKinh: 60 } }, join(sanh, 'q.rgb'), 'rgb24');
      const dCanh = px(q, canh[0], canh[1])[1] - px(oB, canh[0], canh[1])[1];
      const dXa = px(q, xa[0], xa[1])[1] - px(oB, xa[0], xa[1])[1];
      check(`quầng sáng: cạnh ô trắng sáng thêm ${dCanh} mức (≥ 15) · góc xa ${dXa} mức (≤ 5 — bóng tối giữ sâu)`, dCanh >= 15 && dXa >= 0 && dXa <= 5);
      const hl = await chayKhe(o, { halation: { luong: 100, banKinh: 60 } }, join(sanh, 'h.rgb'), 'rgb24');
      const d3 = [0, 1, 2].map((c) => px(hl, canh[0], canh[1])[c] - px(oB, canh[0], canh[1])[c]);
      const khacNen = px(hl, xa[0], xa[1]).some((v, c) => v !== px(oB, xa[0], xa[1])[c]);
      check(`halation: cạnh ô ấm lên ΔR ${d3[0]} > ΔG ${d3[1]} > ΔB ${d3[2]} · nền dưới ngưỡng KHÔNG đổi`, d3[0] > d3[1] && d3[1] > d3[2] && d3[0] >= 10 && !khacNen);

      /* G9 · Đường LƯỚI 1/k (1080p ⇒ k = 2, bán kính lớn co thêm ×2: co · lọc sáng · hộp · phóng về khổ khung
         thước) chạy và giữ khổ; khung tí hon + bán kính max ⇒ `boxblur` được kẹp, không đỏ cả lô. */
      const doc1080b = join(sanh, 'doc1080b.rgb');
      await dungDoc(doc1080b, 1920, 1080);
      const q1080 = await chayKhe(doc1080b, { quangSang: { luong: 60 }, halation: { luong: 60 } }, join(sanh, 'q1080.rgb'), 'rgb24', 1, 1920, 1080);
      const fcQ = (bk: number) => chuoiHieuUng(hieuUngCuaClip(clip({ hieuUng: { quangSang: { luong: 60, banKinh: bk } } })), 'vin', num, 0, 1080).chains.join(';');
      check('1080p: nhánh quầng co lưới 1/2 (bán kính 10) · 1/4 (bán kính 20 — co thêm) + phóng `scale=w=rw:h=rh` — file ra đúng 1920×1080×3 byte',
        q1080.length === 1920 * 1080 * 3 && fcQ(10).includes('trunc(iw/2)') && fcQ(20).includes('trunc(iw/4)') && fcQ(20).includes('scale=w=rw:h=rh'), `${q1080.length} byte`);
      /* Bảng lưới: k = 1 (khổ ≤ ~810 dòng — đường chép nguyên phép của khung xem) KHÔNG bao giờ co thêm; r ≥ 8 trên
         lưới 540 dòng ⇒ co ×2 còn r ≥ 4; bán kính nhỏ giữ lưới. */
      const bangLuoi: Array<[number, number, { k: number; r: number }]> = [
        [720, 60, { k: 1, r: 40 }], [720, 2, { k: 1, r: 1 }], [1080, 2, { k: 2, r: 1 }], [1080, 15, { k: 4, r: 4 }],
        [1080, 20, { k: 4, r: 5 }], [2160, 10, { k: 4, r: 5 }], [2160, 60, { k: 8, r: 15 }],
      ];
      const saiLuoi = bangLuoi.filter(([h, bk, kv]) => JSON.stringify(luoiQuang(bk, h)) !== JSON.stringify(kv));
      check('lưới nhánh quầng: 720p đủ khổ · 1080p/4K lưới 540 dòng, co thêm ×2 khi r ≥ 8 (7 ca)', saiLuoi.length === 0,
        saiLuoi.map(([h, bk]) => `${h}p bk ${bk} ⇒ ${JSON.stringify(luoiQuang(bk, h))}`).join(' · '));
      /* Khung xem làm mờ ĐỦ KHỔ ⇒ bán kính lượt phụ = bk·H/1080 của CHÍNH khung xem, kể cả khung DỌC 720×1280 (cao
         1280 ⇒ argv sẽ là lưới 1/2 — bán kính lưới ấy trên khung xem không co = quầng hẹp còn nửa). */
      const shaderQ = QUANG_SANG.xemThu as Exclude<typeof QUANG_SANG.xemThu, 'chua-ve-duoc'>;
      const rLuot = (rong: number, cao: number) => shaderQ.luotPhu?.(giaTriDayDu(QUANG_SANG, { luong: 60, banKinh: 40 }), { rong, cao, so: num, giay: 0 }).find((l) => l.ten === 'hop')?.nguyen?.r;
      check(`xem thử quầng bán kính 40: khung ngang 1280×720 r ${rLuot(1280, 720)} (= argv 720p) · khung dọc 720×1280 r ${rLuot(720, 1280)} (= 40·1280/1080)`,
        rLuot(1280, 720) === luoiQuang(40, 720).r && rLuot(720, 1280) === Math.round((40 * 1280) / 1080));
      /* Phóng QUA NHÃN yuv444p (chép byte G·B·R ⇄ Y·U·V, đường co giãn YUV nhanh) ↔ phóng gbrp→gbrp trơn (swscale
         đổi RGB→YUV→RGB, chậm): cùng hình — đường nhanh chỉ bỏ vòng đổi màu, không đổi look. */
      const cumQ = chuoiHieuUng(hieuUngCuaClip(clip({ hieuUng: { quangSang: { luong: 100, banKinh: 40 }, halation: { luong: 100 } } })), 'vin', num, 0, 1080);
      const boNhan = (c: string) => c.replace(/,mergeplanes=[^,;[\]]*format=yuv444p/g, '').replace(/,format=yuv444p,mergeplanes=[^,;[\]]*format=gbrp/g, '');
      const chayCum = async (chains: string[], ra: string) => {
        await run(SIDECAR, ['-y', '-loglevel', 'error', ...raw(doc1080b, 'rgb24', 1920, 1080), '-filter_complex', ['[0:v]null[vin]', ...chains].join(';'),
          '-map', `[${cumQ.nhan}]`, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', ra]);
        return readFileSync(ra);
      };
      const nhanh = await chayCum(cumQ.chains, join(sanh, 'q_nhanh.rgb'));
      const tron = await chayCum(cumQ.chains.map(boNhan), join(sanh, 'q_tron.rgb'));
      const goc1080 = readFileSync(doc1080b);
      const psnr = (a: Buffer, b: Buffer) => {
        let se = 0;
        for (let i = 0; i < a.length; i++) se += (a[i] - b[i]) ** 2;
        return se === 0 ? Infinity : 10 * Math.log10((255 * 255) / (se / a.length));
      };
      const dbDuong = psnr(nhanh, tron);
      const dbHieuUng = psnr(tron, goc1080);
      check(`1080p: phóng qua nhãn yuv444p ↔ phóng gbrp trơn ${Number.isFinite(dbDuong) ? `${dbDuong.toFixed(2)} dB` : 'trùng từng byte'} (≥ 45 dB) · hiệu ứng tự nó ${dbHieuUng.toFixed(2)} dB so nguồn`,
        cumQ.chains.join(';').includes('format=yuv444p') && cumQ.chains.map(boNhan).join(';') !== cumQ.chains.join(';') && dbDuong >= 45 && dbHieuUng < dbDuong - 10);
      const ti = join(sanh, 'ti.rgb');
      await run(SIDECAR, ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=white:s=24x14:d=1', '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', ti]);
      let rcTi = 0;
      try { await chayKhe(ti, { quangSang: { luong: 100, banKinh: 60 }, halation: { luong: 100, banKinh: 60 } }, join(sanh, 'ti_ra.rgb'), 'rgb24', 1, 24, 14); } catch (e) { rcTi = (e as { code?: number }).code ?? 1; }
      check('khung tí hon 24×14 + bán kính max ⇒ `boxblur` kẹp bán kính, ffmpeg nhận (exit 0)', rcTi === 0, `rc ${rcTi}`);

      /* G10 · Cả BỐN hiệu ứng trên argv lô xuất thật: thứ tự bậc quầng (hu0_0) → halation (hu0_1) → tối góc
         (hu0_2) → hạt (hu0_3), chạy trên sidecar. */
      const BON = { quangSang: { luong: 50 }, halation: { luong: 50 }, toiGoc: { luong: -40 }, hatPhim: { luong: 20 } };
      const fcBon = fcCua(argvCua(clip({ hieuUng: BON })));
      const iQ = fcBon.indexOf('val*val/255');
      const iH = fcBon.indexOf('clip((val-');
      const iT = fcBon.indexOf('lut2=');
      const iN = fcBon.indexOf('noise=');
      check('bốn hiệu ứng theo bậc: quầng → halation → tối góc → hạt', iQ > 0 && iQ < iH && iH < iT && iT < iN && fcBon.includes('[hu0_2]format=pix_fmts='), `${iQ} ${iH} ${iT} ${iN}`);
      const raBon = join(sanh, 'ra_bon.mp4');
      let rcBon = 0;
      try { await run(SIDECAR, argvCua(clip({ hieuUng: BON }), [], nguon, raBon)); } catch (e) { rcBon = (e as { code?: number }).code ?? 1; }
      check('argv lô xuất mang cả bốn hiệu ứng chạy thật trên sidecar (exit 0)', rcBon === 0 && existsSync(raBon) && statSync(raBon).size > 0, `rc ${rcBon}`);
    } finally {
      rmSync(sanh, { recursive: true, force: true });
    }
  }
}

console.log('\n─── H · Hiệu ứng trên LỚP HIỆU CHỈNH (HM-FC-12 lát 3): dự án · con dấu · argv · ffmpeg thật · xem thử');
{
  const lopAdj = (them: Partial<OverlayItem> = {}): OverlayItem =>
    ({ id: 'L1', type: 'adjust', startTime: 0.5, duration: 1, positionX: 50, positionY: 50, opacity: 0.6, ...them });
  const clipL = clip({ overlayIds: ['L1'] });

  /* H1 · Dự án: cùng bộ đọc với clip — núm kẹp, núm mặc định rơi, id lạ giữ; identity ⇒ trường vắng. */
  const snap = {
    sourceRef: null, sources: [], csvFileName: null, musicTracks: [], tracks: [],
    cutSettings: DEFAULT_RENDER_SETTINGS, autoSnapping: true, mainTrackMagnet: false, previewFraming: '16:9', segments: [clipL],
  };
  const moLai = (ov: OverlayItem) => parseProjectDocument(JSON.stringify(buildProjectDocument({ ...snap, overlays: [ov] } as never))).overlays[0];
  const lu = moLai(lopAdj({ hieuUng: { toiGoc: { luong: -40, doMem: 999, diemGiua: 50 }, hieuUngMoiHon: { muc: 5 } } }));
  check('lớp: lưu → mở ⇒ núm kẹp (Độ loe 999 → 100), núm mặc định RƠI, id lạ GIỮ',
    JSON.stringify(lu?.hieuUng) === '{"toiGoc":{"luong":-40,"doMem":100},"hieuUngMoiHon":{"muc":5}}', JSON.stringify(lu?.hieuUng));
  check('lớp: hiệu ứng ở identity ⇒ trường VẮNG sau lưu → mở', moLai(lopAdj({ hieuUng: { toiGoc: { luong: 0, doMem: 10 } } }))?.hieuUng === undefined);

  /* H2 · «Lớp dùng được»: chỉ hiệu ứng ở mặc định ⇒ lớp RỖNG (null — vắng khỏi argv, con dấu, khung xem). */
  check('lớp chỉ mang hiệu ứng ở mặc định ⇒ lopDieuChinhDungDuoc = null; có hiệu ứng ⇒ dùng được, theo bậc',
    lopDieuChinhDungDuoc(lopAdj({ hieuUng: { toiGoc: { luong: 0 } } })) === null &&
    JSON.stringify(lopDieuChinhDungDuoc(lopAdj({ hieuUng: { hatPhim: { luong: 20 }, quangSang: { luong: 30 } } }))?.hieuUng.map((h) => h.id)) === '["quangSang","hatPhim"]');

  /* H3 · IDENTITY argv: lớp chỉ có hiệu ứng mặc định ⇒ trùng từng byte clip KHÔNG lớp (vẫn `-c copy`); lớp có
     màu + hiệu ứng mặc định ⇒ trùng từng byte lớp chỉ có màu (đường cũ, `enable=` trên mắt màu). */
  const tron = argvCua(clip());
  const chiMd = argvCua(clipL, [lopAdj({ hieuUng: { toiGoc: { luong: 0 }, hatPhim: { luong: 0 } } })]);
  const mauMd = argvCua(clipL, [lopAdj({ mau: { phoiSang: 30 }, hieuUng: { toiGoc: { luong: 0 } } })]);
  const mauTron = argvCua(clipL, [lopAdj({ mau: { phoiSang: 30 } })]);
  check('IDENTITY lớp: hiệu ứng mặc định ⇒ argv trùng byte clip không lớp · lớp màu + hiệu ứng mặc định ≡ lớp chỉ màu',
    JSON.stringify(chiMd) === JSON.stringify(tron) && JSON.stringify(mauMd) === JSON.stringify(mauTron) && fcCua(mauTron).includes('eq='));

  /* H4 · argv: nhánh lớp KHÔNG gác (hiệu ứng lần áp 1 ⇒ nhãn `hu1_…`), ép gbrp, rồi MỘT `blend` gác cửa sổ với
     [gốc] làm đầu vào THỨ NHẤT và op = 1 − độ mạnh; khe hiệu ứng của CLIP (`hu0_…`) đứng SAU lớp. */
  const HU_LOP = { toiGoc: { luong: -60 }, quangSang: { luong: 50 } };
  const fcL = fcCua(argvCua(clip({ overlayIds: ['L1'], hieuUng: { hatPhim: { luong: 20 } } }), [lopAdj({ mau: { phoiSang: 20 }, hieuUng: HU_LOP })]));
  const iBlend = fcL.indexOf('[vdc0_gocRgb][vdc0_hu]blend=all_mode=normal:all_opacity=0.4:enable=');
  check('argv lớp: [vdc0_vao] → màu (không enable) → quầng hu1_0 → tối góc hu1_1 → format=gbrp · gốc → gbrp · [gốc][hu]blend op 0,4 gác cửa sổ → hạt của clip hu0_0',
    fcL.includes('[vdc0_vao]eq=') && !/\[vdc0_vao\]eq=[^;]*enable/.test(fcL) && fcL.includes('[hu1_0]') && fcL.includes('[hu1_1]format=gbrp[vdc0_hu]') &&
    fcL.includes('[vdc0_goc]scale,format=gbrp[vdc0_gocRgb]') &&
    iBlend > 0 && fcL.indexOf('hu1_0') < iBlend && fcL.indexOf('[vdc0_ra]format=pix_fmts=') > iBlend, fcL);

  /* H5 · Con dấu: hiệu ứng lớp khác mặc định ⇒ đổi; về mặc định ⇒ y như lớp không hiệu ứng (không stale oan). */
  const dau = (ov: OverlayItem) => addInsDigestOf(clipL, attachedAddInIds([clipL]), [ov], []).overlays;
  const dMau = dau(lopAdj({ mau: { phoiSang: 20 } }));
  const dMd = dau(lopAdj({ mau: { phoiSang: 20 }, hieuUng: { toiGoc: { luong: 0 } } }));
  const d1 = dau(lopAdj({ mau: { phoiSang: 20 }, hieuUng: { toiGoc: { luong: -30 } } }));
  const d2 = dau(lopAdj({ mau: { phoiSang: 20 }, hieuUng: { toiGoc: { luong: -31 } } }));
  check('con dấu lớp: hiệu ứng mặc định ≡ không hiệu ứng · −30 ≠ không · −30 ≠ −31', dMd === dMau && d1 !== dMau && d1 !== d2 && d1.includes('toiGoc:luong=-30'), d1);

  /* H6 · Khung xem: lớp mang hiệu ứng ⇒ `LopXemThu.hieuUng`; lớp không hiệu ứng ⇒ object y như trước (không khoá). */
  const lxt = (ov: OverlayItem) => lopXemThuTaiGiay([ov], [], [clipL], 1);
  const coHu = lxt(lopAdj({ hieuUng: HU_LOP }));
  const khongHu = lxt(lopAdj({ mau: { phoiSang: 20 } }));
  check('xem thử: lớp có hiệu ứng ⇒ tới LopXemThu (theo bậc) · lớp không ⇒ không khoá `hieuUng` · ngoài cửa sổ ⇒ không lớp',
    JSON.stringify(coHu[0]?.hieuUng?.map((h) => h.id)) === '["quangSang","toiGoc"]' && !('hieuUng' in (khongHu[0] ?? {})) &&
    lopXemThuTaiGiay([lopAdj({ hieuUng: HU_LOP })], [], [clipL], 0.2).length === 0 && thongSoXemThu(clipL, coHu) !== null);

  /* H7 · ffmpeg THẬT: argv lô xuất có lớp (màu + quầng + tối góc + hạt) và cả hiệu ứng của clip ⇒ exit 0;
     NGOÀI cửa sổ lớp khung ra ≈ lớp chỉ có màu (đường cũ), TRONG cửa sổ khác hẳn (hiệu ứng có thật). */
  if (!existsSync(SIDECAR)) {
    console.log(`  ⊘ BỎ QUA H7 — không thấy sidecar ${relative(APP, SIDECAR)}`);
  } else {
    const sanh = mkdtempSync(join(tmpdir(), 'hieuung-lop-'));
    try {
      const nguon = join(sanh, 'nguon.mp4');
      await run(SIDECAR, ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc2=s=320x180:r=25:d=2', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', nguon]);
      const raCo = join(sanh, 'co.mp4');
      const raMau = join(sanh, 'mau.mp4');
      const LOP_DU = lopAdj({ mau: { phoiSang: 20 }, hieuUng: { ...HU_LOP, hatPhim: { luong: 30 } } });
      let rc = 0;
      try {
        await run(SIDECAR, argvCua(clip({ overlayIds: ['L1'], hieuUng: { toiGoc: { luong: 30 } } }), [LOP_DU], nguon, raCo));
        await run(SIDECAR, argvCua(clip({ overlayIds: ['L1'], hieuUng: { toiGoc: { luong: 30 } } }), [lopAdj({ mau: { phoiSang: 20 } })], nguon, raMau));
      } catch (e) { rc = (e as { code?: number }).code ?? 1; }
      check('argv lô xuất: lớp (màu + quầng + tối góc + hạt) + tối góc của clip chạy thật trên sidecar (exit 0)', rc === 0 && existsSync(raCo) && statSync(raCo).size > 0, `rc ${rc}`);
      if (rc === 0) {
        const khung = async (f: string, t: number) => (await run(SIDECAR, ['-loglevel', 'error', '-ss', String(t), '-i', f, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'],
          { encoding: 'buffer', maxBuffer: 1 << 22 } as never) as unknown as { stdout: Buffer }).stdout;
        const db = (a: Buffer, b: Buffer) => {
          let se = 0;
          for (let i = 0; i < a.length; i++) se += (a[i] - b[i]) ** 2;
          return se === 0 ? Infinity : 10 * Math.log10((255 * 255) / (se / a.length));
        };
        const ngoai = db(await khung(raCo, 0.2), await khung(raMau, 0.2));
        const trong = db(await khung(raCo, 1.0), await khung(raMau, 1.0));
        check(`ngoài cửa sổ lớp ≈ lớp chỉ màu ${Number.isFinite(ngoai) ? ngoai.toFixed(1) : '∞'} dB (≥ 40) · trong cửa sổ ${trong.toFixed(1)} dB (≤ 30 — hiệu ứng có thật)`,
          ngoai >= 40 && trong <= 30);
      }
    } finally {
      rmSync(sanh, { recursive: true, force: true });
    }
  }
}

console.log('\n─── F · Bảng thuộc tính (DOM thật jsdom, store thật): nhóm «Hiệu ứng» dựng từ sổ');
{
  /* Cùng khuôn `check:cut:sidebar` tầng B: vite SSR nạp CHÍNH module của app; sổ trong đồ thị SSR là một
     bản riêng (khác bản của tiến trình tsx ở trên) ⇒ đăng ký hiệu ứng thử vào ĐÚNG bản ấy. */
  const { moMoiTruong } = await import('./dom-that');
  const { win } = moMoiTruong();
  const { createServer } = await import('vite');
  const vite = await createServer({
    configFile: false, root: APP, logLevel: 'error', appType: 'custom',
    server: { middlewareMode: true, hmr: false }, define: { __APP_VERSION__: '"0.0.0"' },
  });
  try {
    const React = await import('react');
    const { act } = React;
    const { createRoot } = await import('react-dom/client');
    (await vite.ssrLoadModule('/src/lib/i18n.ts')).setLang('en');
    const { useStore } = await vite.ssrLoadModule('/src/cut/store/useStore.ts');
    const soSSR = await vite.ssrLoadModule('/src/cut/hieuUng/index.ts');
    const { NhomHieuUngClip } = await vite.ssrLoadModule('/src/cut/components/NhomHieuUngClip.tsx');
    const seg = { ...clip(), id: 'seg-hu', tag: 'seg-hu' };
    useStore.getState().clearAll();
    useStore.setState({ segments: [seg], selectedSegmentId: 'seg-hu', videoDuration: 60 });
    const host = win.document.createElement('div');
    win.document.body.appendChild(host);
    const root = createRoot(host);
    const ve = async () => {
      const c = useStore.getState().segments.find((x: VideoSegment) => x.id === 'seg-hu');
      await act(async () => root.render(React.createElement(NhomHieuUngClip, { clip: c, lopNhom: 'n', lopTieuDe: 't' })));
    };
    await ve();
    /* Sổ THẬT của app (HM-FC-12 lát 1): tối góc + hạt phim. Nhóm hiện, đúng thứ tự bậc, mỗi núm một thanh. */
    const thanhCua = (id: string) => [...host.querySelectorAll(`[data-clip-hieuung="${id}"] input[type="range"][data-clip-hieuung-num]`)] as HTMLInputElement[];
    const soThat = (soSSR.soHieuUng() as DinhNghiaHieuUng[]).map((d) => d.id);
    const khoi = [...host.querySelectorAll('[data-clip-hieuung]')].map((x) => x.getAttribute('data-clip-hieuung'));
    check(`sổ thật (${soThat.join(', ')}) ⇒ nhóm «Effects» hiện, khối theo bậc, mỗi núm một thanh`,
      soThat.length >= 2 && JSON.stringify(khoi) === JSON.stringify(soThat) && soThat.every((id) => thanhCua(id).length === (soSSR.dinhNghiaHieuUng(id) as DinhNghiaHieuUng).thamSo.length),
      `${JSON.stringify(khoi)} · ${soThat.map((id) => `${id}:${thanhCua(id).length}`).join(' ')}`);
    /* Núm mở cổng: tối góc ở identity ⇒ ba núm tạo hình TẮT (kéo chúng không đổi gì và sẽ nảy về). */
    const tatKhi = () => thanhCua('toiGoc').map((x) => `${x.getAttribute('data-clip-hieuung-num')?.split('.')[1]}:${x.disabled ? 'tắt' : 'bật'}`).join(' ');
    check('tối góc ở identity ⇒ chỉ «Amount» bật, Midpoint/Roundness/Feather tắt', tatKhi() === 'luong:bật diemGiua:tắt doTron:tắt doMem:tắt', tatKhi());
    useStore.getState().updateSegment('seg-hu', { hieuUng: { toiGoc: { luong: -40 } } });
    await ve();
    check('tối góc −40 ⇒ cả bốn núm bật', tatKhi() === 'luong:bật diemGiua:bật doTron:bật doMem:bật', tatKhi());
    useStore.getState().updateSegment('seg-hu', { hieuUng: null });
    await ve();

    soSSR.dangKyHieuUng((await vite.ssrLoadModule('/scripts/cut/hieuUngThu.ts')).HIEU_UNG_THU);
    await ve();
    const nhom = host.querySelector('[data-clip-nhom="hieuung"]');
    const thanh = thanhCua('thuNghiem');
    check('thêm bản khai (hiệu ứng thử) ⇒ có khối riêng, một thanh cho mỗi núm — không sửa bảng',
      !!nhom && !!host.querySelector('[data-clip-hieuung="thuNghiem"]') && thanh.length === 2 && (nhom?.textContent ?? '').includes('Effects'),
      `${thanh.length} thanh · ${(nhom?.textContent ?? '').slice(0, 80)}`);
    const thanhHeSo = thanh.find((x) => x.getAttribute('data-clip-hieuung-num') === 'thuNghiem.heSo');
    check('thanh mang dải + mặc định của bản khai (50…150, đứng ở 100)',
      thanhHeSo?.min === '50' && thanhHeSo?.max === '150' && thanhHeSo?.value === '100', `${thanhHeSo?.min}…${thanhHeSo?.max} @ ${thanhHeSo?.value}`);
    const nutDat = host.querySelector('[data-clip-hieuung-reset]') as HTMLButtonElement | null;
    check('«Reset effects» tắt khi clip chưa có hiệu ứng', nutDat?.disabled === true);

    /* Kéo rồi thả: chỉ lúc thả mới ghi store; giá trị đi qua `datNumHieuUng` (chỉ núm khác mặc định). */
    const { goInput } = await import('./dom-that');
    await act(async () => goInput(win, thanhHeSo as HTMLInputElement, '130'));
    check('KÉO (chưa thả) ⇒ store CHƯA đổi', useStore.getState().segments[0].hieuUng == null, JSON.stringify(useStore.getState().segments[0].hieuUng));
    await act(async () => { (thanhHeSo as HTMLInputElement).dispatchEvent(new win.KeyboardEvent('keyup', { bubbles: true })); });
    await ve();
    check('THẢ ⇒ store ghi đúng MỘT núm khác mặc định: {thuNghiem:{heSo:130}}',
      JSON.stringify(useStore.getState().segments[0].hieuUng) === '{"thuNghiem":{"heSo":130}}', JSON.stringify(useStore.getState().segments[0].hieuUng));
    check('clip giờ phải nén lại (segmentNeedsReencode của CHÍNH store)', segmentNeedsReencode(useStore.getState().segments[0]));
    const nutDat2 = host.querySelector('[data-clip-hieuung-reset]') as HTMLButtonElement;
    check('«Reset effects» bật khi clip có hiệu ứng', nutDat2?.disabled === false);
    await act(async () => { nutDat2.dispatchEvent(new win.MouseEvent('click', { bubbles: true })); });
    check('Reset ⇒ trường về null (cùng trạng thái «chưa từng đụng»)', useStore.getState().segments[0].hieuUng === null, JSON.stringify(useStore.getState().segments[0].hieuUng));
    /* Kéo núm về đúng mặc định cũng rơi khoá (không để `{heSo:100}` rác trong dự án). */
    useStore.getState().updateSegment('seg-hu', { hieuUng: soSSR.datNumHieuUng({ thuNghiem: { heSo: 120 } }, 'thuNghiem', 'heSo', 100) });
    check('kéo về mặc định ⇒ datNumHieuUng trả null', useStore.getState().segments[0].hieuUng === null, JSON.stringify(useStore.getState().segments[0].hieuUng));
    await act(async () => root.unmount());

    /* BẢNG LỚP HIỆU CHỈNH (HM-FC-12 lát 3): CHÍNH nhóm của clip (`NhomHieuUng`), giữa LUT và Độ mạnh; thả ⇒ ghi
       `overlay.hieuUng`; lớp tắt ⇒ cả nhóm tắt; đặt lại ⇒ trường rơi. */
    const { BangLopDieuChinh } = await vite.ssrLoadModule('/src/cut/components/BangLopDieuChinh.tsx');
    useStore.setState({ overlays: [{ id: 'adj-hu', type: 'adjust', startTime: 0, duration: 2, positionX: 50, positionY: 50, opacity: 1 }] });
    const hostL = win.document.createElement('div');
    win.document.body.appendChild(hostL);
    const rootL = createRoot(hostL);
    const veL = async () => act(async () => rootL.render(React.createElement(BangLopDieuChinh, { overlayId: 'adj-hu' })));
    await veL();
    const nhomL = [...hostL.querySelectorAll('[data-overlay-nhom]')].map((x) => x.getAttribute('data-overlay-nhom'));
    const thanhL = (k: string) => hostL.querySelector(`input[type="range"][data-adjust-hieuung-num="${k}"]`) as HTMLInputElement | null;
    check(`bảng lớp: nhóm «Effects» giữa LUT và Độ mạnh (${nhomL.join(' → ')}), mỗi núm của sổ một thanh`,
      nhomL.indexOf('hieuung') === nhomL.indexOf('lut') + 1 && nhomL.indexOf('domanh') === nhomL.indexOf('hieuung') + 1 &&
      (soSSR.soHieuUng() as DinhNghiaHieuUng[]).every((d) => d.thamSo.every((ts) => !!thanhL(`${d.id}.${ts.khoa}`))));
    const thanhToi = thanhL('toiGoc.luong') as HTMLInputElement;
    await act(async () => goInput(win, thanhToi, '-35'));
    check('bảng lớp: KÉO (chưa thả) ⇒ overlay CHƯA đổi', useStore.getState().overlays[0].hieuUng == null);
    await act(async () => { thanhToi.dispatchEvent(new win.KeyboardEvent('keyup', { bubbles: true })); });
    await veL();
    check('bảng lớp: THẢ ⇒ overlay.hieuUng = {toiGoc:{luong:-35}}', JSON.stringify(useStore.getState().overlays[0].hieuUng) === '{"toiGoc":{"luong":-35}}', JSON.stringify(useStore.getState().overlays[0].hieuUng));
    await act(async () => { useStore.getState().updateOverlay('adj-hu', { tat: true }); });
    await veL();
    check('bảng lớp: lớp TẮT ⇒ mọi thanh hiệu ứng + «Reset effects» tắt',
      [...hostL.querySelectorAll('[data-adjust-hieuung-num]')].every((x) => (x as HTMLInputElement).disabled) &&
      (hostL.querySelector('[data-adjust-hieuung-reset]') as HTMLButtonElement | null)?.disabled === true);
    await act(async () => { useStore.getState().updateOverlay('adj-hu', { tat: undefined }); });
    await veL();
    await act(async () => { (hostL.querySelector('[data-adjust-hieuung-reset]') as HTMLButtonElement).dispatchEvent(new win.MouseEvent('click', { bubbles: true })); });
    check('bảng lớp: Reset ⇒ overlay.hieuUng rơi (vắng)', useStore.getState().overlays[0].hieuUng == null, JSON.stringify(useStore.getState().overlays[0].hieuUng));
    await act(async () => rootL.unmount());
  } finally {
    await vite.close();
  }
}

console.log('');
if (failed > 0) {
  console.log(`✗ KHUNG HIỆU ỨNG HỎNG: ${failed} phép trượt (${passed} đạt).`);
  process.exit(1);
}
console.log(`✓ Khung hiệu ứng video mới — ${passed} phép · ${soHieuUng().length} bản khai (gồm hiệu ứng thử) · fixture ghim · IDENTITY trùng byte · ffmpeg thật chạy.`);
