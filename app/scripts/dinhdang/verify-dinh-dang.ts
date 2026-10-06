/**
 * GATE ĐỊNH DẠNG LƯU — `npm run check:dinhdang` (HM-KT-04 + HM-FC-38).
 *
 * Canh MỘT lời hứa: nâng bản cài không bao giờ làm mất dự án/phiên dở. Phần này canh lát Fast Cut:
 *
 *   1. MẪU THẬT v1–v4 (`fixtures/fastcut-project/v<N>.json`, đã che đường dẫn + tên khách) parse
 *      ra ĐÚNG từng byte cái mà mã TRƯỚC khung di trú parse ra — `v<N>.ket-qua.json` was recorded with
 *      `--ghi-mau` on the code before HM-KT-04 and is only READ since. It is the control for HM-FC-38:
 *      if splitting the upgrade ladder into steps changes one byte of read behaviour, the gate is red.
 *      Cùng file mẫu còn chụp bộ GHI (`v<N>.ghi-lai.json`) — IDENTITY của `buildProjectDocument`
 *      khi dự án không mang trường lạ nào.
 *   (các phần sau thêm dần ở dưới — xem khối «PHẦN 2…»)
 *
 * `--ghi-mau` CHỈ dùng khi hành vi đọc/ghi đổi CÓ CHỦ Ý và đã ghi lý do vào sổ; chạy nó để làm
 * xanh một gate đỏ là xoá chính cái đối chứng mà gate này tồn tại để giữ.
 *
 * Chạy: npx tsx scripts/dinhdang/verify-dinh-dang.ts [--ghi-mau]
 */

import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildProjectDocument, parseProjectDocument } from '../../src/cut/services/projectSchema';
import type { FastCutProject, ProjectSnapshot } from '../../src/cut/services/projectSchema';
import { ProjectFormatError, THANG_DU_AN } from '../../src/cut/services/projectSchema';
import { LoiDinhDang, khaiDinhDang } from '../../src/lib/dinhDangLuu';
import { getLang, translate } from '../../src/lib/i18n';
import { LoiDocPhien, buildRetouchSessionDoc, parseRetouchSessionDoc } from '../../src/lib/sessionPersist';
import { defaultParams } from '../../src/lib/types';
import type { RetouchSessionDoc, RetouchSessionSnapshot } from '../../src/lib/sessionPersist';

const THU_MUC_MAU = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'fastcut-project');
const THU_MUC_RT = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'retouch-session');
const GHI_MAU = process.argv.includes('--ghi-mau');
/** Giờ cố định cho bộ ghi — `savedAt` là thứ DUY NHẤT được phép đổi giữa hai lần ghi. */
const GIO_CO_DINH = new Date('2026-09-24T00:00:00.000Z');

const hong: string[] = [];
const kiem = (nhan: string, dat: boolean, chiTiet = '') => {
  console.log(`  ${dat ? '✓' : '✗'} ${nhan}${dat ? '' : ` — ${chiTiet}`}`);
  if (!dat) hong.push(nhan);
};

/**
 * Chuẩn hoá để so: v1 sinh id nguồn NGẪU NHIÊN lúc nâng (`newId('nguon')`) — thay mọi lần xuất
 * hiện của id ấy bằng một nhãn cố định; `appVersion` của bộ ghi là số bản cài hôm nay, không phải
 * hành vi. Không chuẩn hoá gì khác: thứ tự khoá cũng là một phần của «trùng từng byte».
 */
/**
 * FIELDS NEWER THAN THE SAMPLES — fields added to the project AFTER the old-code samples were recorded,
 * which the reader fills with defaults for old files. Each row is a coded decision: an old file that opens
 * with EXACTLY that default counts as absent (every other key must still match byte for byte); a DIFFERENT
 * value ⇒ still red. Adding a field to the type without declaring it here ⇒ gate red — on purpose: nobody
 * silently changes what an old file opens as.
 */
const TRUONG_MOI_SAU_MAU: readonly { duong: readonly string[]; macDinh: unknown; ma: string }[] = [
  /* trống — trường mới nên TUỲ CHỌN (vắng = mặc định) thay vì điền sẵn: xem `RenderSettings.toDuyetAnhBia`. */
];
function boTruongMoi(json: string): string {
  const o = JSON.parse(json) as Record<string, unknown>;
  for (const t of TRUONG_MOI_SAU_MAU) {
    let cha: unknown = o;
    for (const k of t.duong.slice(0, -1)) cha = (cha as Record<string, unknown> | undefined)?.[k];
    const la = t.duong[t.duong.length - 1];
    if (cha && typeof cha === 'object' && JSON.stringify((cha as Record<string, unknown>)[la]) === JSON.stringify(t.macDinh)) {
      delete (cha as Record<string, unknown>)[la];
    }
  }
  return JSON.stringify(o);
}

function chuanHoa(json: string, doc: Pick<FastCutProject, 'sources' | 'nangCapTu'>): string {
  let ra = GHI_MAU ? json : boTruongMoi(json);
  if (doc.nangCapTu === 1 && doc.sources[0]) ra = ra.split(doc.sources[0].id).join('<nguon-v1>');
  return ra.replace(/"appVersion":"[^"]*"/, '"appVersion":"<app>"');
}

/** JSON với khoá sắp theo chữ ở MỌI tầng — so giá trị, bỏ qua thứ tự khoá. */
function sapKhoa(json: string): string {
  const sap = (v: unknown): unknown =>
    Array.isArray(v)
      ? v.map(sap)
      : v && typeof v === 'object'
        ? Object.fromEntries(Object.keys(v as object).sort().map((k) => [k, sap((v as Record<string, unknown>)[k])]))
        : v;
  return JSON.stringify(sap(JSON.parse(json)));
}

/** Tài liệu đã parse → đúng phần store mà `buildProjectDocument` đọc (như `applyProjectDocument` đặt). */
function snapshotTuDoc(doc: FastCutProject): ProjectSnapshot {
  const sources = doc.sources.map((s) => ({
    id: s.id,
    ref: { path: s.path, name: s.name, sizeBytes: s.sizeBytes },
    probe: null,
    url: null,
  }));
  return {
    truongLaDuAn: doc.truongLa,
    sourceRef: sources[0]?.ref ?? null,
    sources,
    csvFileName: doc.csvFileName,
    segments: doc.segments,
    overlays: doc.overlays,
    musicTracks: doc.musicTracks,
    tracks: doc.tracks,
    cutSettings: doc.cutSettings,
    autoSnapping: doc.autoSnapping,
    mainTrackMagnet: doc.mainTrackMagnet,
    previewFraming: doc.previewFraming,
  } as ProjectSnapshot;
}

const tenMau = readdirSync(THU_MUC_MAU)
  .filter((f) => /^v\d.*\.json$/.test(f) && !f.includes('.ket-qua.') && !f.includes('.ghi-lai.'))
  .sort();

console.log('\n═══ ĐỊNH DẠNG LƯU · Fast Cut — mẫu thật v1–v4\n');
console.log('─── 1. Mẫu cũ parse/ghi trùng từng byte với mã trước khung di trú');
for (const f of tenMau) {
  const goc = readFileSync(join(THU_MUC_MAU, f), 'utf8');
  const doc = parseProjectDocument(goc);
  const docJson = chuanHoa(JSON.stringify(doc), doc);
  const ghiJson = chuanHoa(JSON.stringify(buildProjectDocument(snapshotTuDoc(doc), GIO_CO_DINH)), doc);
  const fKq = join(THU_MUC_MAU, f.replace(/\.json$/, '.ket-qua.json'));
  const fGhi = join(THU_MUC_MAU, f.replace(/\.json$/, '.ghi-lai.json'));
  if (GHI_MAU) {
    writeFileSync(fKq, `${docJson}\n`);
    writeFileSync(fGhi, `${ghiJson}\n`);
    console.log(`  ✎ ghi mẫu ${f} (${docJson.length} + ${ghiJson.length} byte)`);
    continue;
  }
  const mongDoi = readFileSync(fKq, 'utf8').trimEnd();
  const mongGhi = readFileSync(fGhi, 'utf8').trimEnd();
  kiem(`${f}: parse trùng từng GIÁ TRỊ (${docJson.length} byte)`, sapKhoa(docJson) === sapKhoa(mongDoi), 'giá trị lệch so với mẫu của mã cũ');
  kiem(`${f}: ghi lại trùng từng GIÁ TRỊ`, sapKhoa(ghiJson) === sapKhoa(mongGhi), 'bộ ghi lệch giá trị so với mẫu của mã cũ');
  /* TỪNG BYTE cho mọi file không qua bậc v1→v2. Bậc ấy (từ 24/09 là một hàm trên object thô, chạy
     TRƯỚC bộ đọc) cho `sourceId` đứng đúng chỗ bộ đọc đặt nó — trước `overlayIds` — y như mọi file
     v2+; mã cũ gán nó SAU khi đọc nên nó đứng cuối. Khác đúng MỘT vị trí khoá, không một giá trị
     (dòng trên canh), và chỉ với file v1 — loại file không còn trên máy Boss (đo 24/09: hai phiên
     thật đều v4). Đổi chỗ ấy là cái giá của «mỗi bậc một hàm thuần», ghi ở đây để không ai ghi mẫu
     lại cho xanh. */
  if (doc.nangCapTu !== 1) {
    kiem(`${f}: parse trùng từng BYTE`, docJson === mongDoi, 'thứ tự khoá/byte lệch so với mẫu của mã cũ');
    kiem(`${f}: ghi lại trùng từng BYTE (${ghiJson.length} byte)`, ghiJson === mongGhi, 'bộ ghi lệch byte so với mẫu của mã cũ');
  }
}


/* ════════════════════════════════════════════════════════════════════════════════════════════
 * PHẦN 2 — khung: thang, từ chối bản mới, giữ trường lạ, xoá vẫn là xoá
 * ══════════════════════════════════════════════════════════════════════════════════════════ */

function ghi(doc: FastCutProject): string {
  return JSON.stringify(buildProjectDocument(snapshotTuDoc(doc), GIO_CO_DINH));
}
function docMau(ten: string): string {
  return readFileSync(join(THU_MUC_MAU, ten), 'utf8');
}

function phan2(): void {
  console.log('\n─── 2. Thang nâng: bảng bậc là nguồn sự thật, mỗi bậc có mẫu');
  kiem(`thang có ${THANG_DU_AN.buoc.length} bậc, từ v${THANG_DU_AN.thapNhat} tới v${THANG_DU_AN.hienHanh}`,
    THANG_DU_AN.thapNhat === 1 && THANG_DU_AN.buoc.length === THANG_DU_AN.hienHanh - 1);
  for (const b of THANG_DU_AN.buoc) {
    kiem(`bậc v${b.tu}→v${b.tu + 1} có mẫu v${b.tu}.json («${b.viec.slice(0, 48)}…»)`,
      tenMau.includes(`v${b.tu}.json`), 'thiếu fixture cho bậc này');
  }
  kiem(`bản hiện hành v${THANG_DU_AN.hienHanh} có mẫu thật`, tenMau.includes(`v${THANG_DU_AN.hienHanh}.json`));

  // ĐỐI CHỨNG DƯƠNG 1: rút một bậc khỏi bản sao bảng ⇒ khai định dạng ném ngay (thang hở).
  let hoNem = false;
  try {
    khaiDinhDang({ ...THANG_DU_AN, buoc: THANG_DU_AN.buoc.filter((b) => b.tu !== 2) });
  } catch {
    hoNem = true;
  }
  kiem('[phá] rút bậc v2→v3 khỏi bảng ⇒ khai định dạng ném (thang hở)', hoNem);

  // ĐỐI CHỨNG DƯƠNG 2: thay bậc v1→v2 bằng đồng nhất ⇒ mẫu v1 ra KHÁC (không còn nguồn) — tức mẫu
  // v1 thật sự đi qua bậc ấy, không phải một mẫu trang trí.
  const thangPha = khaiDinhDang({
    ...THANG_DU_AN,
    buoc: THANG_DU_AN.buoc.map((b) => (b.tu === 1 ? { ...b, doi: (r: Record<string, unknown>) => r } : b)),
  });
  const v1Tho = JSON.parse(docMau('v1.json'));
  const thatNang = THANG_DU_AN.nang(v1Tho).raw;
  const phaNang = thangPha.nang(v1Tho).raw;
  kiem('[phá] bậc v1→v2 thành đồng nhất ⇒ mẫu v1 mất `sources` (mẫu canh được bậc)',
    Array.isArray(thatNang.sources) && (thatNang.sources as unknown[]).length === 1 && phaNang.sources === undefined);
  kiem('bậc nâng không sửa object vào (thuần)', !('sources' in v1Tho) && 'source' in v1Tho);

  console.log('\n─── 3. Bản mới hơn: từ chối bằng lời, mang số bản để người gọi không ghi đè');
  const v5 = { ...JSON.parse(docMau('v4.json')), version: THANG_DU_AN.hienHanh + 1 };
  let loi5: unknown = null;
  try {
    parseProjectDocument(JSON.stringify(v5));
  } catch (e) {
    loi5 = e;
  }
  kiem('v5 bị từ chối bằng ProjectFormatError', loi5 instanceof ProjectFormatError);
  kiem('lỗi mang banMoiHon = 5 (người gọi đọc trường, không soi chữ)', (loi5 as ProjectFormatError | null)?.banMoiHon === 5);
  const cauMoiHon = translate(getLang(), 'it was saved by a newer version of Fast Cut (format {version}) - update the app to open it', { version: '5' });
  kiem('câu lỗi vẫn là câu «bản mới hơn» cũ', (loi5 as Error | null)?.message === cauMoiHon, String((loi5 as Error | null)?.message));
  let loiKhung: unknown = null;
  try {
    THANG_DU_AN.nang(v5);
  } catch (e) {
    loiKhung = e;
  }
  kiem('khung trả mã `ban-moi-hon`', loiKhung instanceof LoiDinhDang && loiKhung.ma === 'ban-moi-hon' && loiKhung.banFile === 5);
  for (const [nhan, v] of [['version 0', 0], ['version "4"', '4'], ['version 2.5', 2.5]] as const) {
    let loi: unknown = null;
    try {
      parseProjectDocument(JSON.stringify({ ...JSON.parse(docMau('v4.json')), version: v }));
    } catch (e) {
      loi = e;
    }
    kiem(`${nhan} ⇒ «không phải file Fast Cut», KHÔNG phải «bản mới hơn»`,
      loi instanceof ProjectFormatError && loi.banMoiHon === undefined &&
        loi.message === translate(getLang(), 'the file is not a Fast Cut project (.fastcut.json)'), String((loi as Error | null)?.message));
  }

  console.log('\n─── 4. Trường lạ ở mọi cấp: ghi lại nguyên vẹn, không lọt vào phần biết');
  const goc = JSON.parse(docMau('v4.json'));
  const la = JSON.parse(JSON.stringify(goc));
  /* Tên trường giả mang tiền tố `x_` — KHÔNG BAO GIỜ trùng trường thật. Bản đầu dùng `hoaTron`/`hieuUng`/`speedRamp`…
     và phép đỏ ngay khi các mục khác biến chúng thành trường THẬT. */
  la.x_hieuUngToanPhim = { kieu: 'hat', cuong: 0.3, lop: [{ a: 1 }, { b: [2, 3] }] };
  la.cutSettings.x_hdrRa = 'bt709';
  la.sources[1].x_bam = 'sha256:abc';
  la.segments[3].x_speedRamp = [{ t: 0, rate: 1 }, { t: 2, rate: 0.5 }];
  la.segments[3].mau.x_mauMoi = 7; // trường lạ LỒNG trong một khoá đã biết — xem ghi chú nợ ở dưới
  la.overlays[0].x_hoaTron = 'screen';
  la.overlays[0].x_hieuUng = { vignette: { cuong: 0.4 } };
  la.musicTracks[0].x_duongAmLuong = [{ t: 0, db: -6 }];
  la.tracks[1].x_mau = '#ff00aa';
  const docLa = parseProjectDocument(JSON.stringify(la));
  const docGoc = parseProjectDocument(JSON.stringify(goc));
  kiem('phần BIẾT của file có trường lạ trùng phần biết của file gốc', ghi({ ...docLa, truongLa: undefined }) === ghi(docGoc));
  const ra = JSON.parse(ghi(docLa));
  kiem('cấp gốc: x_hieuUngToanPhim về nguyên vẹn (lồng mảng/object)', JSON.stringify(ra.x_hieuUngToanPhim) === JSON.stringify(la.x_hieuUngToanPhim));
  kiem('cutSettings.x_hdrRa về', ra.cutSettings.x_hdrRa === 'bt709');
  kiem('sources[1].x_bam về đúng nguồn (khớp id)', ra.sources[1].x_bam === 'sha256:abc' && ra.sources[0].x_bam === undefined);
  kiem('segments[3].x_speedRamp về đúng clip', JSON.stringify(ra.segments[3].x_speedRamp) === JSON.stringify(la.segments[3].x_speedRamp));
  kiem('overlays[0].x_hoaTron + x_hieuUng về', ra.overlays[0].x_hoaTron === 'screen' && ra.overlays[0].x_hieuUng?.vignette?.cuong === 0.4);
  kiem('musicTracks[0].x_duongAmLuong về', ra.musicTracks[0].x_duongAmLuong?.[0]?.db === -6);
  kiem('tracks[1].x_mau về', ra.tracks[1].x_mau === '#ff00aa');
  const lan2 = ghi(parseProjectDocument(ghi(docLa)));
  kiem('ghi → đọc → ghi: trùng từng byte khi có trường lạ', lan2 === ghi(docLa));
  kiem('store không nhiễm: object clip trong tài liệu đọc KHÔNG mang khoá lạ',
    !('x_speedRamp' in docLa.segments[3]) && !('x_hoaTron' in docLa.overlays[0]));

  console.log('\n─── 5. Xoá vẫn là xoá: khoá BIẾT bị xoá không hồi sinh từ bản gốc');
  const sua: FastCutProject = {
    ...docLa,
    overlays: docLa.overlays.map((o, i) => (i === 0 ? { ...o, lutId: undefined, matNa: undefined } : o)),
    segments: docLa.segments.filter((s) => s.id !== docLa.segments[3].id).map((s) => ({ ...s, color: undefined })),
  };
  const raSua = JSON.parse(ghi(sua));
  kiem('xoá lutId + matNa của lớp ⇒ file không còn', raSua.overlays[0].lutId === undefined && raSua.overlays[0].matNa === undefined);
  kiem('…mà trường lạ của lớp ấy vẫn còn', raSua.overlays[0].x_hoaTron === 'screen');
  kiem('xoá màu mọi clip ⇒ không clip nào còn color', raSua.segments.every((s: { color?: string }) => s.color === undefined));
  kiem('xoá hẳn clip ⇒ trường lạ của clip ấy đi theo', !JSON.stringify(raSua).includes('x_speedRamp'));
  kiem('file gốc (không trường lạ) sau xoá cũng không hồi sinh', JSON.parse(ghi({ ...docGoc, overlays: docGoc.overlays.map((o, i) => (i === 0 ? { ...o, lutId: undefined } : o)) })).overlays[0].lutId === undefined);

  console.log('\n─── 6. Mọi mẫu: ghi → đọc → ghi trùng từng byte');
  for (const f of tenMau) {
    const mot = ghi(parseProjectDocument(docMau(f)));
    const hai = ghi(parseProjectDocument(mot));
    kiem(`${f}: vòng lưu-mở ổn định (${mot.length} byte)`, chuanHoa(mot, { sources: [], nangCapTu: undefined }) === chuanHoa(hai, { sources: [], nangCapTu: undefined }));
  }
}

/* ════════════════════════════════════════════════════════════════════════════════════════════
 * PHẦN 3 — phiên Retouch (`retouch-session.json`): mẫu thật, bản mới hơn, trường lạ mọi tầng
 * ══════════════════════════════════════════════════════════════════════════════════════════ */

/** Tài liệu phiên đã parse → đúng phần store mà `buildRetouchSessionDoc` đọc (id ảnh = path, như `makePhoto`). */
function snapRetouch(doc: RetouchSessionDoc): RetouchSessionSnapshot {
  return {
    photos: Object.fromEntries(
      doc.photos.map((p) => [p.path, { id: p.path, kind: 'photo', path: p.path, params: p.params, rating: p.rating, cull: p.cull, buoiId: p.buoiId, snapshots: p.snapshots, luatExif: p.luatExif }]),
    ),
    photoIds: doc.photos.map((p) => p.path),
    photoId: doc.photoId,
    selectedIds: doc.selectedIds,
    section: doc.section,
  } as unknown as RetouchSessionSnapshot;
}
function ghiRt(doc: RetouchSessionDoc): string {
  return JSON.stringify(buildRetouchSessionDoc(snapRetouch(doc), doc.truongLa));
}

/**
 * THAM SỐ RETOUCH MỚI SAU MẪU — khác Fast Cut: bộ đọc phiên LUÔN điền đủ `RetouchParams` mặc định, nên
 * mỗi thanh trượt mới (HM-RT-22 `noise.chroma_method`/`impulse`, …) là một khoá mới trong mọi ảnh cũ.
 * Luật: khoá tham số VẮNG trong mẫu mã cũ mà mang ĐÚNG giá trị của `defaultParams()` hiện hành thì bỏ
 * trước khi so (mặc định = IDENTITY pixel, gate engine canh phần ấy); mọi khoá CŨ vẫn trùng từng byte,
 * và khoá mới mang giá trị KHÁC mặc định ⇒ đỏ. Chỉ áp dưới các object `params`/`paramsGoc`/`before`.
 */
function boThamSoMoi(json: string, mau: string): string {
  const macDinh = defaultParams() as unknown as Record<string, unknown>;
  const bo = (a: unknown, g: unknown, md: unknown): void => {
    if (!a || typeof a !== 'object' || Array.isArray(a) || !g || typeof g !== 'object') return;
    const A = a as Record<string, unknown>, G = g as Record<string, unknown>;
    const MD = (md && typeof md === 'object' ? md : {}) as Record<string, unknown>;
    for (const k of Object.keys(A)) {
      if (!(k in G)) {
        if (k in MD && JSON.stringify(A[k]) === JSON.stringify(MD[k])) delete A[k];
      } else bo(A[k], G[k], MD[k]);
    }
  };
  const duyet = (a: unknown, g: unknown): void => {
    if (!a || typeof a !== 'object' || !g || typeof g !== 'object') return;
    if (Array.isArray(a)) { a.forEach((x, i) => duyet(x, (g as unknown[])[i])); return; }
    const A = a as Record<string, unknown>, G = g as Record<string, unknown>;
    for (const k of Object.keys(A)) {
      if (!(k in G)) continue;
      if (['params', 'paramsGoc', 'before'].includes(k)) bo(A[k], G[k], macDinh);
      else duyet(A[k], G[k]);
    }
  };
  const o = JSON.parse(json);
  duyet(o, JSON.parse(mau));
  return JSON.stringify(o);
}

function phanRetouch(): void {
  console.log('\n─── 7. Phiên Retouch: mẫu thật (6 ảnh, đã che đường dẫn) trùng từng byte với mã cũ');
  const goc = readFileSync(join(THU_MUC_RT, 'v1.json'), 'utf8');
  const doc = parseRetouchSessionDoc(goc);
  const kq = JSON.stringify(doc);
  const ghiKq = ghiRt(doc);
  const mauKq = readFileSync(join(THU_MUC_RT, 'v1.ket-qua.json'), 'utf8').trimEnd();
  const mauGhi = readFileSync(join(THU_MUC_RT, 'v1.ghi-lai.json'), 'utf8').trimEnd();
  kiem(`parse trùng từng byte (${kq.length} byte, ${doc.photos.length} ảnh)`, boThamSoMoi(kq, mauKq) === mauKq);
  kiem('ghi lại trùng từng byte (không trường lạ ⇒ IDENTITY)', boThamSoMoi(ghiKq, mauGhi) === mauGhi);
  {
    /* Đối chứng: một khoá tham số mới mang giá trị KHÁC mặc định ⇒ phép bỏ KHÔNG được nuốt nó. */
    const lech = JSON.parse(kq) as { photos: { params: Record<string, Record<string, unknown>> }[] };
    const nhom = Object.keys(lech.photos[0].params).find((k) => {
      const v = lech.photos[0].params[k];
      return v && typeof v === 'object' && !Array.isArray(v);
    })!;
    lech.photos[0].params[nhom] = { ...lech.photos[0].params[nhom], x_thamSoMoi: 12345 };
    kiem('đối chứng: tham số mới KHÁC mặc định ⇒ lệch mẫu (phép bỏ không nuốt)', boThamSoMoi(JSON.stringify(lech), mauKq) !== mauKq);
  }
  kiem('mẫu thật không mang trường lạ nào (túi rỗng)', doc.truongLa === undefined);

  console.log('\n─── 8. Phiên Retouch bản mới hơn: câu cũ, nhưng mang banMoiHon');
  let loi2: unknown = null;
  try {
    parseRetouchSessionDoc(JSON.stringify({ ...JSON.parse(goc), version: 2 }));
  } catch (e) {
    loi2 = e;
  }
  kiem('version 2 ⇒ LoiDocPhien có banMoiHon = 2', loi2 instanceof LoiDocPhien && loi2.banMoiHon === 2);
  kiem('…câu vẫn là «không phải phiên» cũ', (loi2 as Error | null)?.message === translate(getLang(), 'the file is not a saved session'));
  let loiHong: unknown = null;
  try {
    parseRetouchSessionDoc(goc.slice(0, 500));
  } catch (e) {
    loiHong = e;
  }
  kiem('JSON cụt ⇒ «không phải JSON», KHÔNG banMoiHon (người khôi phục ngã sang .prev)',
    loiHong instanceof LoiDocPhien && loiHong.banMoiHon === undefined && loiHong.message === translate(getLang(), 'the file is not valid JSON'));

  console.log('\n─── 9. Phiên Retouch: trường lạ cấp tài liệu · cấp ảnh · TRONG params (mọi tầng)');
  const la = JSON.parse(goc);
  la.boLocGoiY = { matNham: true };
  la.photos[1].nhanAI = 'mo-mat';
  la.photos[1].params.lamNetRa = { bat: true, ban_kinh: 0.8 }; // nhóm params mới của bản sau
  const nhomDau = Object.keys(la.photos[2].params).find((k) => la.photos[2].params[k] && typeof la.photos[2].params[k] === 'object' && !Array.isArray(la.photos[2].params[k]));
  la.photos[2].params[nhomDau as string].num_moi_cua_ban_sau = 12; // núm mới trong nhóm CŨ
  const docLa = parseRetouchSessionDoc(JSON.stringify(la));
  const ra = JSON.parse(ghiRt(docLa));
  kiem('cấp tài liệu: boLocGoiY về', ra.boLocGoiY?.matNham === true);
  kiem('cấp ảnh: nhanAI về đúng ảnh (khớp path)', ra.photos[1].nhanAI === 'mo-mat' && ra.photos[0].nhanAI === undefined);
  kiem('params: nhóm mới lamNetRa về nguyên vẹn', JSON.stringify(ra.photos[1].params.lamNetRa) === JSON.stringify(la.photos[1].params.lamNetRa));
  kiem(`params: núm mới trong nhóm cũ «${nhomDau}» về`, ra.photos[2].params[nhomDau as string]?.num_moi_cua_ban_sau === 12);
  kiem('phần BIẾT không nhiễm: params trong store không mang khoá lạ',
    !('lamNetRa' in docLa.photos[1].params) && !('num_moi_cua_ban_sau' in (docLa.photos[2].params as unknown as Record<string, Record<string, unknown>>)[nhomDau as string]));
  kiem('phần biết của file có trường lạ = phần biết của file gốc',
    JSON.stringify(buildRetouchSessionDoc(snapRetouch(docLa))) === JSON.stringify(buildRetouchSessionDoc(snapRetouch(doc))));
  kiem('ghi → đọc → ghi: trùng từng byte khi có trường lạ', ghiRt(parseRetouchSessionDoc(ghiRt(docLa))) === ghiRt(docLa));
  /* ĐƯỜNG TẮT «trùng thứ tự ⇒ trùng tập» (`tachTheoMauNhanh`) phải không mù: một khoá ĐỔI TÊN
     (cùng số lượng khoá, cùng vị trí) vẫn là trường lạ; cùng tập khoá mà ĐẢO thứ tự thì không lạ. */
  const doiTen = JSON.parse(goc);
  const nhom = doiTen.photos[0].params[nhomDau as string] as Record<string, unknown>;
  const khoaCuoi = Object.keys(nhom).at(-1) as string;
  const giaTriCuoi = nhom[khoaCuoi];
  delete nhom[khoaCuoi];
  nhom.khoa_doi_ten_cua_ban_sau = giaTriCuoi;
  const raDoiTen = JSON.parse(ghiRt(parseRetouchSessionDoc(JSON.stringify(doiTen))));
  kiem(`đổi tên một khoá trong «${nhomDau}» (cùng số lượng) ⇒ vẫn bắt là trường lạ`,
    raDoiTen.photos[0].params[nhomDau as string]?.khoa_doi_ten_cua_ban_sau !== undefined);
  const dao = JSON.parse(goc);
  const nhomDao = dao.photos[0].params[nhomDau as string] as Record<string, unknown>;
  dao.photos[0].params[nhomDau as string] = Object.fromEntries(Object.entries(nhomDao).reverse());
  kiem(`đảo thứ tự khoá «${nhomDau}» (cùng tập) ⇒ không đẻ trường lạ nào`, parseRetouchSessionDoc(JSON.stringify(dao)).truongLa === undefined);

  // Xoá vẫn là xoá: gỡ ảnh ⇒ trường lạ của nó đi theo; bỏ nhãn buổi (khoá BIẾT) ⇒ không hồi sinh.
  const bot: RetouchSessionDoc = {
    ...docLa,
    photos: docLa.photos.filter((_, i) => i !== 1).map((p) => ({ ...p, buoiId: undefined })),
  };
  const raBot = JSON.parse(ghiRt(bot));
  kiem('gỡ ảnh ⇒ nhanAI + lamNetRa của ảnh ấy đi theo', !JSON.stringify(raBot).includes('mo-mat') && !JSON.stringify(raBot).includes('lamNetRa'));
  kiem('bỏ nhãn buổi mọi ảnh ⇒ không ảnh nào còn buoiId', raBot.photos.every((p: { buoiId?: string }) => p.buoiId === undefined));

  /* HM-RT-26: `luatExif` (tên luật EXIF đã tự áp) là khoá BIẾT của ảnh — không được rơi vào túi trường lạ
     (rơi vào là gỡ khỏi ảnh rồi vẫn hồi sinh từ túi lúc ghi, như `buoiId` ở trên). */
  const coLuat = JSON.parse(goc);
  coLuat.photos[0].luatExif = ['Máy phụ', 'Ngoại cảnh'];
  const docLuat = parseRetouchSessionDoc(JSON.stringify(coLuat));
  kiem('luatExif: đọc vào ảnh, KHÔNG vào túi trường lạ',
    JSON.stringify(docLuat.photos[0].luatExif) === JSON.stringify(['Máy phụ', 'Ngoại cảnh']) && docLuat.truongLa === undefined);
  kiem('luatExif: ghi → đọc → ghi trùng từng byte', ghiRt(parseRetouchSessionDoc(ghiRt(docLuat))) === ghiRt(docLuat)
    && JSON.parse(ghiRt(docLuat)).photos[0].luatExif?.length === 2);
  const boLuat: RetouchSessionDoc = { ...docLuat, photos: docLuat.photos.map((p) => ({ ...p, luatExif: undefined })) };
  kiem('bỏ luatExif ⇒ không hồi sinh', !ghiRt(boLuat).includes('luatExif'));
}

/* ── CHẠY ─ phần 2/3 gọi ở CUỐI file: hàm và hằng khai phía trên đã sẵn sàng (không vướng TDZ). */
if (!GHI_MAU) {
  phan2();
  phanRetouch();
  console.log(hong.length === 0 ? '\n✓ check:dinhdang xanh\n' : `\n✗ check:dinhdang ĐỎ — ${hong.length} chốt\n`);
  process.exit(hong.length === 0 ? 0 : 1);
}
