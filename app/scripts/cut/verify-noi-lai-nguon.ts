/**
 * GATE `check:cut:relink` — NỐI LẠI NGUỒN MẤT THEO THƯ MỤC (HM-FC-04).
 *
 *   npx tsx scripts/cut/verify-noi-lai-nguon.ts
 *
 * Canh ba tầng của một tính năng mà lỗi của nó IM LẶNG: nối nhầm `C0001.MP4` của máy B vào chỗ của
 * máy A thì app chạy êm, render xanh, và khách nhận nhầm góc máy.
 *
 *   A · LUẬT KHỚP (`core/noiLaiNguon.ts`, thuần) trên fixture của đặc tả — dự án 3 nguồn (hai máy
 *       cùng đặt `C0001.MP4`), dời thư mục, thêm một bản sao lưu cùng tên KHÁC dung lượng ⇒ khớp
 *       đúng 3, không nhầm; logo khớp «theo tên»; hai `nen.mp3` chỉ gỡ được bằng thời lượng; tên
 *       tiếng Việt NFC trong dự án gặp tên NFD trên đĩa.
 *       Đầu vào «Rust trả gì» là `fixtures/noi-lai-nguon.json` › `ungVien` — CHÍNH fixture mà
 *       `cargo test noilai_fixture_khop_hop_dong_ts` dựng thật trên đĩa và đòi Rust trả đúng như
 *       thế. Một fixture cho hai phía: luật TS không được thử trên thứ Rust không bao giờ sinh ra.
 *   B · ĐỐI CHỨNG DƯƠNG (chạy mỗi lượt): tắt điều kiện dung lượng ⇒ phép «khớp đúng 3» PHẢI đỏ;
 *       luật «first-match-wins theo tên» của Concat ⇒ PHẢI nhầm ít nhất một nguồn trên cùng
 *       fixture; tắt thời lượng ⇒ `nen.mp3` PHẢI còn mơ hồ. Một đối chứng không đỏ ⇒ cả gate đỏ.
 *   C · ÁP + ĐẾM: `apDuongMoi` chỉ đổi đường (map rỗng ⇒ CHÍNH object cũ); `demClipDungFile` (dấu
 *       thay đường chạy qua `addInsDigestOf`) trùng với phép đếm THÔ «đổi đường một file rồi so
 *       con dấu add-in» trên fixture VÀ trên phiên thật 2.4.0 (`dinhdang/fixtures/…/v4.json`).
 *   D · DÂY DẪN (soi mã nguồn — cùng lý do `verify-con-dau.ts` không nạp store): hai cửa mở gọi
 *       `moiNoiLaiNeuThieu` TRƯỚC `applyProjectDocument`; hộp được gắn; lệnh Rust async + đăng ký;
 *       bộ quét không đi theo symlink thư mục.
 *   E · `cargo test --lib noilai` (≥ 6 đạt; tôn trọng `CARGO_TARGET_DIR`).
 */
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  apDuongMoi,
  bienTheTen,
  canDoThoiLuong,
  demClipDungFile,
  khopMot,
  lietKeFileDuAn,
} from '../../src/cut/core/noiLaiNguon';
import type { FileDuAn, KetQuaKhop, UngVienTho } from '../../src/cut/core/noiLaiNguon';
import { addInsDigestOf, attachedAddInIds } from '../../src/cut/core/addInCoverage';
import { lopPhuHienThi, nhacNgheDuoc } from '../../src/cut/core/track';
import { parseProjectDocument } from '../../src/cut/services/projectSchema';
import type { FastCutProject } from '../../src/cut/services/projectSchema';

const HERE = dirname(fileURLToPath(import.meta.url));
const APP = resolve(HERE, '..', '..');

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

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * FIXTURE
 * ══════════════════════════════════════════════════════════════════════════════════════════ */

interface FixtureNoiLai {
  tenGui: string[];
  ungVien: UngVienTho[];
  thoiLuong: Record<string, number>;
}
const FX = JSON.parse(readFileSync(join(HERE, 'fixtures', 'noi-lai-nguon.json'), 'utf8')) as FixtureNoiLai;

const CU = '/Volumes/THE-CU';
const MOI = '/Volumes/SAO-LUU-2';
const NHAC_CUOI_NFC = 'Nhạc cưới.mp3'.normalize('NFC');

/** Rust trả đường tuyệt đối — fixture ghi đường tương đối dưới gốc quét. */
const UNG_VIEN: UngVienTho[] = FX.ungVien.map((u) => ({ ...u, duong: `${MOI}/${u.duong}` }));
const THOI_LUONG = new Map(Object.entries(FX.thoiLuong).map(([d, s]) => [`${MOI}/${d}`, s] as [string, number]));

const V4 = JSON.parse(readFileSync(join(APP, 'scripts', 'dinhdang', 'fixtures', 'fastcut-project', 'v4.json'), 'utf8'));

function seg(id: string, tl: number, bo: Record<string, unknown>): Record<string, unknown> {
  return { id, startTime: 0, endTime: 10, timelineStart: tl, tag: id, isRetained: true, isSource: false, color: '#2E90FA', cutMode: null, overlayIds: [], musicIds: [], ...bo };
}

function duAnMau(tracks?: unknown[]): FastCutProject {
  return parseProjectDocument(
    JSON.stringify({
      format: 'fastcut-project',
      version: 4,
      savedAt: '2026-09-24T00:00:00.000Z',
      appVersion: '2.4.0',
      sources: [
        { id: 'nguon_A1', path: `${CU}/ngay-cuoi/cam-A/C0001.MP4`, name: 'C0001.MP4', sizeBytes: 3000 },
        { id: 'nguon_B1', path: `${CU}/ngay-cuoi/cam-B/C0001.MP4`, name: 'C0001.MP4', sizeBytes: 3100 },
        { id: 'nguon_A2', path: `${CU}/ngay-cuoi/cam-A/C0002.MP4`, name: 'C0002.MP4', sizeBytes: 2000 },
      ],
      csvFileName: null,
      segments: [
        seg('c1', 0, { overlayIds: ['ov_logo'], musicIds: ['mu_nen'] }), // nguồn A1 (vắng sourceId)
        seg('c2', 10, { sourceId: 'nguon_B1', overlayIds: ['ov_logo'] }),
        seg('c3', 20, { sourceId: 'nguon_A2', musicIds: ['mu_cuoi'] }),
        seg('c4', 30, { sourceId: 'nguon_A2', isRetained: false }), // không xuất ⇒ không đếm
      ],
      overlays: [
        { id: 'ov_logo', type: 'image', startTime: 0, duration: 20, positionX: 90, positionY: 10, opacity: 1, text: 'logo.png', sourcePath: `${CU}/do-hoa/logo.png`, trackId: 'ov1' },
      ],
      musicTracks: [
        { id: 'mu_nen', title: 'nen', audioUrl: '', startTime: 0, duration: 10, volume: 1, isMuted: false, sourcePath: `${CU}/nhac/nen.mp3`, sourceDurationSec: 180, trackId: 'au1' },
        { id: 'mu_cuoi', title: 'Nhạc cưới', audioUrl: '', startTime: 20, duration: 10, volume: 1, isMuted: false, sourcePath: `${CU}/nhac/${NHAC_CUOI_NFC}`, trackId: 'au1' },
      ],
      tracks: tracks ?? [{ id: 'main', kind: 'main' }, { id: 'ov1', kind: 'overlay' }, { id: 'au1', kind: 'audio' }],
      cutSettings: V4.cutSettings,
      autoSnapping: true,
      mainTrackMagnet: true,
      previewFraming: '9:16',
    }),
  );
}

const DOC = duAnMau();
const FILES = lietKeFileDuAn(DOC);
const theoDuong = (d: string): FileDuAn | undefined => FILES.find((f) => f.duong === d);

/** Chạy luật khớp đủ hai lượt như `noiLaiService.timTrongThuMuc`: khớp → đo thời lượng nếu cần → khớp lại. */
function khopDu(f: FileDuAn, ungVien: readonly UngVienTho[], coThoiLuong = true): KetQuaKhop {
  let r = khopMot(f, ungVien);
  const can = canDoThoiLuong(f, r);
  if (can.length > 0 && coThoiLuong) r = khopMot(f, ungVien, new Map(can.map((d) => [d, THOI_LUONG.get(d) ?? null])));
  return r;
}

/** Phép khẳng định của đặc tả: ba nguồn khớp ĐÚNG đường mới, không một nguồn nào nhầm hay mơ hồ. */
function baNguonKhopDung(files: readonly FileDuAn[], ungVien: readonly UngVienTho[]): string | null {
  const nguon = files.filter((f) => f.vai === 'nguon');
  if (nguon.length !== 3) return `có ${nguon.length} nguồn, cần 3`;
  for (const f of nguon) {
    const r = khopDu(f, ungVien);
    const mong = f.duong.replace(CU, MOI);
    if (r.lyDo !== 'khop') return `${f.duong} ra «${r.lyDo}» (${r.ungVien.length} ứng viên)`;
    if (r.duong !== mong) return `${f.duong} NỐI NHẦM sang ${r.duong}`;
  }
  return null;
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * A · LUẬT KHỚP
 * ══════════════════════════════════════════════════════════════════════════════════════════ */
console.log('A · luật khớp trên fixture của đặc tả');

check('fixture Rust có ứng viên (mẫu khác rỗng)', UNG_VIEN.length === 8, `${UNG_VIEN.length}`);
check(
  'liệt kê 6 file: 3 nguồn · 1 ảnh · 2 nhạc, gom theo đường',
  FILES.length === 6 &&
    FILES.filter((f) => f.vai === 'nguon').length === 3 &&
    FILES.filter((f) => f.vai === 'anh').length === 1 &&
    FILES.filter((f) => f.vai === 'nhac').length === 2,
  JSON.stringify(FILES.map((f) => [f.vai, f.ten])),
);
check(
  'dung lượng chỉ ở nguồn, thời lượng chỉ ở dải nhạc có số đo',
  FILES.filter((f) => f.sizeBytes !== undefined).length === 3 &&
    theoDuong(`${CU}/nhac/nen.mp3`)?.thoiLuongSec === 180 &&
    theoDuong(`${CU}/nhac/${NHAC_CUOI_NFC}`)?.thoiLuongSec === undefined,
);

const loiBaNguon = baNguonKhopDung(FILES, UNG_VIEN);
check('đặc tả: 3 nguồn khớp đúng, không nhầm (hai máy cùng C0001.MP4 + bản sao lưu khác cỡ)', loiBaNguon === null, loiBaNguon ?? '');
check(
  'bản sao lưu cùng tên khác dung lượng KHÔNG BAO GIỜ được chọn',
  FILES.every((f) => khopDu(f, UNG_VIEN).duong !== `${MOI}/sao-luu/C0001.MP4`),
);
const rLogo = khopDu(theoDuong(`${CU}/do-hoa/logo.png`) as FileDuAn, UNG_VIEN);
check('logo (không lưu dung lượng) khớp «theo tên» khi tên chỉ trúng một file', rLogo.lyDo === 'khop' && rLogo.theo === 'ten' && rLogo.duong === `${MOI}/do-hoa/logo.png`, JSON.stringify(rLogo));

const fNen = theoDuong(`${CU}/nhac/nen.mp3`) as FileDuAn;
const rNen1 = khopMot(fNen, UNG_VIEN);
check('nen.mp3 lượt 1: mơ hồ, 2 ứng viên, cần đo thời lượng đúng 2 đường', rNen1.lyDo === 'mo-ho' && rNen1.ungVien.length === 2 && canDoThoiLuong(fNen, rNen1).length === 2, JSON.stringify(rNen1));
const rNen2 = khopDu(fNen, UNG_VIEN);
check('nen.mp3 lượt 2: thời lượng 180 s chọn đúng nhac/nen.mp3', rNen2.lyDo === 'khop' && rNen2.theo === 'thoi-luong' && rNen2.duong === `${MOI}/nhac/nen.mp3`, JSON.stringify(rNen2));

const fCuoi = theoDuong(`${CU}/nhac/${NHAC_CUOI_NFC}`) as FileDuAn;
check('biến thể tên gửi Rust gồm cả NFC lẫn NFD', bienTheTen(NHAC_CUOI_NFC).includes(NHAC_CUOI_NFC.normalize('NFD')) && bienTheTen(NHAC_CUOI_NFC).length === 2);
check(
  'fixture gửi Rust đủ mọi biến thể tên của mọi file thiếu',
  FILES.flatMap((f) => bienTheTen(f.ten)).every((t) => FX.tenGui.includes(t)),
);
const rCuoi = khopDu(fCuoi, UNG_VIEN);
check('tên NFC trong dự án khớp file NFD trên đĩa', rCuoi.lyDo === 'khop' && rCuoi.duong === `${MOI}/nhac/${NHAC_CUOI_NFC.normalize('NFD')}`, JSON.stringify(rCuoi));

// Các nhánh còn lại của luật.
const fLa: FileDuAn = { duong: `${CU}/x/C0001.MP4`, ten: 'C0001.MP4', vai: 'nguon', sizeBytes: 1 };
const rLa = khopMot(fLa, UNG_VIEN);
check('cùng tên mà không file nào đúng dung lượng ⇒ «khác dung lượng», không nối, kể đủ 3 file cùng tên', rLa.lyDo === 'khac-dung-luong' && rLa.duong === undefined && rLa.ungVien.length === 3, JSON.stringify(rLa));
check('tên không có trong thư mục ⇒ «không thấy»', khopMot({ duong: '/a/C9999.MP4', ten: 'C9999.MP4', vai: 'nguon', sizeBytes: 5 }, UNG_VIEN).lyDo === 'khong-thay');
const rLech = khopMot(fNen, UNG_VIEN, new Map([[`${MOI}/nhac/nen.mp3`, 12], [`${MOI}/nhac-cu/nen.mp3`, 13]]));
check('thời lượng lệch MỌI ứng viên ⇒ vẫn mơ hồ với ĐỦ 2 ứng viên (chỉ hẹp, không loại hết)', rLech.lyDo === 'mo-ho' && rLech.ungVien.length === 2, JSON.stringify(rLech));
const rHoaThuong = khopMot({ duong: '/a/c0002.mp4', ten: 'c0002.mp4', vai: 'nguon', sizeBytes: 2000 }, [{ ten: 'c0002.mp4', duong: '/b/C0002.MP4', sizeBytes: 2000 }]);
check('Rust báo ĐÚNG chuỗi đã gửi ⇒ TS tra ngược không cần so hoa/thường lần hai', rHoaThuong.lyDo === 'khop');

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * B · ĐỐI CHỨNG DƯƠNG — mỗi cái PHẢI đỏ
 * ══════════════════════════════════════════════════════════════════════════════════════════ */
console.log('B · đối chứng dương (mỗi phép phá phải làm hỏng đúng phép nó canh)');

const khongCo = FILES.map((f) => ({ ...f, sizeBytes: undefined }));
const loiKhongCo = baNguonKhopDung(khongCo, UNG_VIEN);
check('[phá] tắt điều kiện dung lượng ⇒ «3 nguồn khớp đúng» ĐỎ', loiKhongCo !== null, 'phép khẳng định vẫn xanh — nó không canh điều kiện dung lượng');
if (loiKhongCo) console.log(`      (đỏ đúng chỗ: ${loiKhongCo})`);

/** Luật của Concat: chỉ tên, file gặp TRƯỚC thắng (thứ tự đường như một lượt đi bộ có thứ tự). */
const nhamConcat = FILES.filter((f) => f.vai === 'nguon').filter((f) => {
  const dau = UNG_VIEN.filter((u) => bienTheTen(f.ten).includes(u.ten)).sort((a, b) => a.duong.localeCompare(b.duong))[0];
  return dau?.duong !== f.duong.replace(CU, MOI);
}).length;
check('[phá] «first-match-wins theo tên» (Concat) trên cùng fixture ⇒ NHẦM ≥ 1 nguồn', nhamConcat >= 1, `nhầm ${nhamConcat}`);
console.log(`      (Concat nhầm ${nhamConcat}/3 nguồn; luật SKY nhầm 0/3)`);

const rNenKhongDo = khopDu(fNen, UNG_VIEN, false);
check('[phá] tắt đo thời lượng ⇒ nen.mp3 còn mơ hồ', rNenKhongDo.lyDo === 'mo-ho');

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * C · ÁP ĐƯỜNG MỚI + ĐẾM CLIP
 * ══════════════════════════════════════════════════════════════════════════════════════════ */
console.log('C · áp đường mới + đếm clip dùng file');

check('IDENTITY: map rỗng ⇒ CHÍNH object cũ', apDuongMoi(DOC, new Map()) === DOC);
const MAP: Map<string, string> = new Map();
for (const f of FILES) {
  const r = khopDu(f, UNG_VIEN);
  if (r.lyDo === 'khop' && r.duong) MAP.set(f.duong, r.duong);
}
check('fixture nối được cả 6 file', MAP.size === 6, `${MAP.size}`);
const DOC_MOI = apDuongMoi(DOC, MAP);
check(
  'chỉ ĐƯỜNG đổi: nguồn giữ tên/cỡ/id, lớp ảnh giữ `text` (có trong con dấu), mọi trường khác trùng',
  DOC_MOI.sources.every((s, i) => s.id === DOC.sources[i].id && s.name === DOC.sources[i].name && s.sizeBytes === DOC.sources[i].sizeBytes && s.path === MAP.get(DOC.sources[i].path)) &&
    DOC_MOI.overlays[0].text === 'logo.png' &&
    JSON.stringify({ ...DOC_MOI.overlays[0], sourcePath: 0 }) === JSON.stringify({ ...DOC.overlays[0], sourcePath: 0 }) &&
    DOC_MOI.segments === DOC.segments &&
    DOC_MOI.cutSettings === DOC.cutSettings &&
    DOC_MOI.truongLa === DOC.truongLa,
);
check('nối một phần: file không trong map giữ nguyên THAM CHIẾU', (() => {
  const mot = apDuongMoi(DOC, new Map([[`${CU}/do-hoa/logo.png`, '/z/logo.png']]));
  return mot.sources.every((s, i) => s === DOC.sources[i]) && mot.musicTracks.every((m, i) => m === DOC.musicTracks[i]) && mot.overlays[0].sourcePath === '/z/logo.png';
})());

const dem = demClipDungFile(DOC, FILES.map((f) => f.duong));
const soTay: Record<string, number> = {
  [`${CU}/ngay-cuoi/cam-A/C0001.MP4`]: 1,
  [`${CU}/ngay-cuoi/cam-B/C0001.MP4`]: 1,
  [`${CU}/ngay-cuoi/cam-A/C0002.MP4`]: 1, // c4 tắt KEEP ⇒ không đếm
  [`${CU}/do-hoa/logo.png`]: 2,
  [`${CU}/nhac/nen.mp3`]: 1,
  [`${CU}/nhac/${NHAC_CUOI_NFC}`]: 1,
};
check(
  'đếm theo file khớp số tính tay (clip tắt KEEP không đếm, nguồn vắng sourceId = nguồn đầu)',
  Object.entries(soTay).every(([d, n]) => dem.theoFile.get(d) === n),
  JSON.stringify([...dem.theoFile]),
);
check('tổng KHÔNG trùng: 3 clip (c1 mang nguồn + logo + nhạc vẫn là MỘT clip)', dem.tong === 3, `${dem.tong}`);
check('danh sách rỗng ⇒ 0', demClipDungFile(DOC, []).tong === 0);
const DOC_AN = duAnMau([{ id: 'main', kind: 'main' }, { id: 'ov1', kind: 'overlay', hidden: true }, { id: 'au1', kind: 'audio', muted: true }]);
const demAn = demClipDungFile(DOC_AN, [`${CU}/do-hoa/logo.png`, `${CU}/nhac/nen.mp3`]);
check('hàng lớp phủ ẨN + hàng tiếng CÂM ⇒ file trên đó không làm clip nào đổi con dấu (0)', demAn.tong === 0, JSON.stringify([...demAn.theoFile]));

/** Phép đếm THÔ theo định nghĩa: đổi đường MỘT file rồi hỏi con dấu add-in có đổi không. */
function demTho(doc: FastCutProject, f: string): number {
  const lop = lopPhuHienThi(doc.overlays, doc.tracks);
  const nhac = nhacNgheDuoc(doc.musicTracks, doc.tracks);
  const doi = <X extends { sourcePath?: string }>(x: X): X => (x.sourcePath === f ? { ...x, sourcePath: `${f}#doi` } : x);
  const lop2 = lop.map(doi);
  const nhac2 = nhac.map(doi);
  const gan = attachedAddInIds(doc.segments);
  let n = 0;
  for (const s of doc.segments) {
    if (s.isSource || !s.isRetained) continue;
    const nguon = s.sourceId ? (doc.sources.find((x) => x.id === s.sourceId) ?? doc.sources[0]) : doc.sources[0];
    const a = addInsDigestOf(s, gan, lop, nhac);
    const b = addInsDigestOf(s, gan, lop2, nhac2);
    if (nguon?.path === f || a.overlays !== b.overlays || a.music !== b.music) n += 1;
  }
  return n;
}
for (const [ten, doc] of [['fixture', DOC], ['phiên thật 2.4.0 (v4.json)', parseProjectDocument(JSON.stringify(V4))]] as const) {
  const fs = lietKeFileDuAn(doc);
  const d = demClipDungFile(doc, fs.map((f) => f.duong));
  const lech = fs.filter((f) => d.theoFile.get(f.duong) !== demTho(doc, f.duong));
  check(
    `${ten}: đếm bằng dấu trùng phép đếm thô cho ${fs.length} file`,
    fs.length > 0 && lech.length === 0,
    lech.map((f) => `${f.ten}: dấu ${d.theoFile.get(f.duong)} ≠ thô ${demTho(doc, f.duong)}`).join('; '),
  );
}
const V4DOC = parseProjectDocument(JSON.stringify(V4));
const v4Files = lietKeFileDuAn(V4DOC);
const nguonTachTieng = v4Files.find((f) => f.duong === '/Volumes/STUDIO/Khach-A/cam-4k-00002.mp4');
check(
  'phiên thật: dải tiếng tách từ video gộp vào CHÍNH nguồn ấy (vai nguồn, mang cả cỡ lẫn thời lượng)',
  v4Files.length === 7 && nguonTachTieng?.vai === 'nguon' && nguonTachTieng.sizeBytes === 666992058 && nguonTachTieng.thoiLuongSec !== undefined,
  JSON.stringify(v4Files.map((f) => [f.vai, f.ten, f.sizeBytes, f.thoiLuongSec])),
);
const v4Moi = apDuongMoi(V4DOC, new Map([['/Volumes/STUDIO/Khach-A/cam-4k-00002.mp4', '/Volumes/MOI/cam-4k-00002.mp4']]));
check(
  'phiên thật: nối nguồn ⇒ dải tiếng tách từ nó đi THEO (không để tiếng trỏ vào ổ cũ)',
  v4Moi.musicTracks[0].sourcePath === '/Volumes/MOI/cam-4k-00002.mp4' && v4Moi.sources.some((s) => s.path === '/Volumes/MOI/cam-4k-00002.mp4'),
);

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * D · DÂY DẪN (soi nguồn)
 * ══════════════════════════════════════════════════════════════════════════════════════════ */
console.log('D · dây dẫn');

const doc = (p: string): string => readFileSync(join(APP, p), 'utf8');
const pf = doc('src/cut/services/projectFile.ts');
const thanOpen = (pf.split('export async function openProject')[1] ?? '').split('\n}')[0];
check(
  'nút Open: moiNoiLaiNeuThieu(doc, …) đứng TRƯỚC applyProjectDocument(doc)',
  thanOpen.indexOf('moiNoiLaiNeuThieu(doc') > 0 && thanOpen.indexOf('moiNoiLaiNeuThieu(doc') < thanOpen.indexOf('applyProjectDocument(doc)'),
);
const sa = doc('src/cut/services/sessionAutosave.ts');
const thanPhien = (sa.split('export async function restoreCutSession')[1] ?? '').split('\n}')[0];
const iNoi = thanPhien.indexOf('moiNoiLaiNeuThieu(doc');
check(
  'khôi phục phiên: moiNoiLaiNeuThieu TRƯỚC applyProjectDocument, và hỏi lại «store còn trống» SAU hộp',
  iNoi > 0 && iNoi < thanPhien.indexOf('applyProjectDocument(doc') && /hasWork\(\) \|\| sessionCleared/.test(thanPhien.slice(iNoi)),
);
check('applyProjectDocument KHÔNG bị đụng (không một lời gọi nối lại nào bên trong)', !(pf.split('export async function applyProjectDocument')[1] ?? '').split('\n}')[0].includes('NoiLai'));
check('CutWorkspace gắn <HopNoiLaiNguon />', doc('src/cut/CutWorkspace.tsx').includes('<HopNoiLaiNguon />'));
const hop = doc('src/cut/components/HopNoiLaiNguon.tsx');
check('hộp đi vỏ chung DialogShell, khoá đóng khi đang quét', hop.includes('<DialogShell') && /closeDisabled=\{quet\}/.test(hop));
const rs = doc('src-tauri/src/noilai.rs');
check(
  'hai lệnh Rust là `pub async fn` + spawn_blocking',
  /pub async fn tim_file_theo_ten\(/.test(rs) && /pub async fn loc_file_thieu\(/.test(rs) && (rs.match(/spawn_blocking/g) ?? []).length >= 2,
);
const lib = doc('src-tauri/src/lib.rs').replace(/\/\/[^\n]*/g, '');
check('lib.rs đăng ký noilai::loc_file_thieu + noilai::tim_file_theo_ten', /noilai::loc_file_thieu/.test(lib) && /noilai::tim_file_theo_ten/.test(lib) && /\bmod noilai;/.test(lib));
const thanQuet = (rs.split('pub(crate) fn quet_ten')[1] ?? '').split('\n}')[0];
check(
  'bộ quét hỏi `file_type()` (không đi theo symlink), không `.is_dir()` trên đường của mục',
  thanQuet.includes('m.file_type()') && !/\.path\(\)\.is_dir\(\)/.test(thanQuet),
);

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * E · CARGO
 * ══════════════════════════════════════════════════════════════════════════════════════════ */
console.log('E · cargo test --lib noilai');
const env = { ...process.env, PATH: `${process.env.HOME}/.cargo/bin:${process.env.PATH}` };
const r = spawnSync('cargo', ['test', '--lib', 'noilai'], { cwd: join(APP, 'src-tauri'), env, encoding: 'utf8', timeout: 10 * 60 * 1000 });
const out = `${r.stdout ?? ''}${r.stderr ?? ''}`;
const ket = out.match(/test result: (ok|FAILED)\. (\d+) passed; (\d+) failed/);
if (r.error) check('cargo chạy được', false, r.error.message);
else if (!ket) check('cargo in dòng kết quả', false, out.split('\n').slice(-15).join('\n'));
else check(`cargo test noilai: ${ket[2]} đạt, ${ket[3]} trượt (cần ≥ 6)`, ket[1] === 'ok' && Number(ket[3]) === 0 && Number(ket[2]) >= 6);

console.log(`\ncheck:cut:relink — ${passed} đạt, ${failed} trượt`);
process.exit(failed === 0 ? 0 : 1);
