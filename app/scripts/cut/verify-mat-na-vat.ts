/**
 * GATE MẶT NẠ «VẬT (BÁM THEO)» CỦA CLIP — `npm run check:cut:matnavat` (HM-AI-15 ≡ HM-FC-29).
 * LỜI HỨA: hình thứ tám `vat` bám MỘT vật qua các khung bằng SAM 2.1 từ vài điểm người dựng chấm trên một khung;
 * chuỗi PNG engine ghi đi CÙNG hợp đồng/đường xem/đường xuất của «Người» (không nhánh thứ hai); chưa bám xong không
 * đổi một byte argv/con dấu; năng lực TRUNG THỰC (engine cũ / thiếu trọng số ⇒ nút mờ + lý do, không tải gì); chấm
 * điểm thấy NGAY mặt nạ khung chấm; lượt bám có huỷ; kho có trần được hỏi lại một lần mỗi phiên.
 * TÁM KHỐI (mỗi khối nạp mô-đun bằng `import()` động ⇒ trên MÃ CŨ khối thiếu mô-đun ĐỎ riêng, gate đi tiếp):
 *   A · THUẦN — gợi ý (đọc · mốc lưới làm tròn NỬA LÊN như engine · chấm/xoá/khung khác · trần 16).
 *   B · MẶT NẠ CLIP — chuẩn hoá (chuỗi chỉ đi cùng gợi ý), con dấu (rỗng khi chưa bám), lưu-mở, lớp phủ bỏ; chuỗi
 *       «Người» đọc ra đúng 8 trường như trước (mốc mất vật chỉ có ở chuỗi vật).
 *   C · ARGV — chưa bám ⇒ trùng từng byte «không mặt nạ»; đã bám ⇒ trùng từng byte «Người» cùng chuỗi (cùng đường).
 *   D · SỔ — không gợi ý / đang chấm ⇒ không hỏi; «Bám theo» ⇒ hỏi đúng gợi ý + đoạn; cửa trần; chấm lại ⇒ huỷ lượt
 *       đang chạy; ⌘Z về cặp cũ ⇒ gắn ngay; mở dự án ⇒ xác nhận MỘT lần theo ĐÚNG đoạn của chuỗi, không gắn lại.
 *   E · CỬA ENGINE (fetch giả) — route/thân/vòng hỏi/huỷ của `/mat-na-vat`; năng lực bốn ca; xem khung chấm.
 *   F · CHẤM TRÊN KHUNG XEM (React thật, jsdom) — toạ độ, mốc lưới, ⌥ = âm, bấm lại = xoá, một bước undo + gỡ chuỗi,
 *       xem trước gộp cú chấm liền tay, phủ mặt nạ trả về, khung khác thì nói.
 *   G · BẢNG CLIP (React thật, jsdom) — ô thứ tám mờ + lý do khi thiếu trọng số / engine cũ; bấm ⇒ `vat` + chế độ
 *       chấm; «Bám theo» mờ khi chưa có điểm dương; dòng đang bám / mất vật; đổi sang «Người» bỏ chuỗi của vật.
 * Phần engine (bám tiến/lùi, mất vật, huỷ không rác, kho LRU có trần, route, SAM 2.1 THẬT + đối chứng dương trên
 * fixture có đáp án: di chuyển · che một phần · che hết) ở `engine/tests/test_mat_na_vat.py` — cùng lệnh npm.
 */
import { moMoiTruong } from './dom-that';
const { win } = moMoiTruong();
win.__TAURI_INTERNALS__ = {};

import type { MatNa } from '../../src/cut/core/matNa';
import type { ChuoiMatNaNguoi } from '../../src/cut/core/matNaNguoi';
import type { GoiYVat } from '../../src/cut/core/matNaVat';
import type { KetQuaChay, YeuCauTachNguoi } from '../../src/cut/store/tachNguoi';
import type { RenderSettings } from '../../src/cut/core/types';
import type { VideoSegment } from '../../src/cut/types';

let passed = 0;
const failures: string[] = [];
const check = (ten: string, ok: boolean, chiTiet = ''): void => {
  if (ok) { passed += 1; console.log(`  ✓ ${ten}${chiTiet ? ` — ${chiTiet}` : ''}`); }
  else { failures.push(ten); console.log(`  ✗ ${ten}${chiTiet ? ` — ${chiTiet}` : ''}`); }
};
async function khoi(ten: string, fn: () => Promise<void>): Promise<void> {
  console.log(`\n${ten}`);
  try {
    await fn();
  } catch (e) {
    failures.push(`${ten} — ném`);
    console.log(`  ✗ khối ném: ${e instanceof Error ? e.stack?.split('\n').slice(0, 3).join(' | ') : String(e)}`);
  }
}

const ELIP: MatNa = { hinh: 'elip', x: 0.5, y: 0.5, rong: 0.3, cao: 0.25, feather: 0 };
const GOIY: GoiYVat = { giay: 1.2, diem: [[0.4, 0.5], [0.9, 0.1]], nhan: [1, 0] };
const CHUOI = (them: Partial<ChuoiMatNaNguoi> = {}): ChuoiMatNaNguoi =>
  ({ key: 'c0ffee00c0ffee00c0ff', mau: '/tmp/sky-vat/m_%06d.png', fps: 10, batDau: 0.3, ketThuc: 2.3, n: 21, w: 64, h: 36, ...them });
const VAT = (them: Partial<MatNa> = {}, chuoi: ChuoiMatNaNguoi | null = CHUOI(), goiY: GoiYVat | null = GOIY): MatNa =>
  ({ ...ELIP, hinh: 'vat', ...(goiY ? { goiY } : {}), ...(chuoi ? { chuoi } : {}), ...them });
const settings = async (): Promise<RenderSettings> => {
  const { DEFAULT_RENDER_SETTINGS } = await import('../../src/cut/core/types');
  return { ...DEFAULT_RENDER_SETTINGS, outputDir: '/tmp/matna', mode: 'precise', encoder: 'h264', quality: 26 };
};
const CLIP = { id: 'c1', startTime: 0.3, endTime: 2.3, timelineStart: 0, tag: 'c1', isRetained: true, overlayIds: [], musicIds: [], sourceId: 's1' };
const NGUON = [{ id: 's1', ref: { path: '/nguon/a.mp4' } }];

/* ══════════════════════════════════════════════════════════════════════════════════════════ */
await khoi('A · THUẦN — gợi ý', async () => {
  const V = await import('../../src/cut/core/matNaVat');
  check('A1 · gợi ý hợp lệ đọc lại y nguyên (điểm làm tròn 4 chữ số, nhãn 1/0, giây 3 chữ số)',
    JSON.stringify(V.docGoiYVat({ giay: 1.20004, diem: [[0.400004, 0.5], [0.9, 0.1]], nhan: [1, 0] })) === JSON.stringify(GOIY));
  const rac = [null, 'x', { ...GOIY, nhan: [0, 0] }, { ...GOIY, diem: [[1.2, 0.5], [0.9, 0.1]] }, { ...GOIY, nhan: [1] },
    { ...GOIY, giay: -1 }, { ...GOIY, diem: [], nhan: [] }, { giay: 1, diem: Array.from({ length: 17 }, () => [0.5, 0.5]), nhan: Array(17).fill(1) }];
  check('A2 · gợi ý hỏng (không điểm dương, ngoài khung, lệch nhãn, giây âm, rỗng, > 16 điểm) ⇒ null', rac.every((r) => V.docGoiYVat(r) === null));
  const moc = [[0.3, 0.77, 0.8], [0.3, 0.34, 0.3], [0, 0.25, 0.3], [0, 0.35, 0.4], [0.3, 0.55, 0.6], [1.05, 1.1, 1.15]] as const;
  check('A3 · mốc lưới 10/s tính từ đầu clip, làm tròn NỬA LÊN (engine `moc_luoi` cùng luật — Python `round` ngân hàng thì 0,25 ⇒ 0,2)',
    moc.every(([b, g, k]) => Math.abs(V.giayLuoiVat(b, g) - k) < 1e-9), moc.map(([b, g]) => V.giayLuoiVat(b, g)).join(' '));
  const g1 = V.chamDiemVat(null, 1.2, 0.4, 0.5, false);
  const g2 = V.chamDiemVat(g1, 1.2, 0.9, 0.1, true);
  const g3 = V.chamDiemVat(g2, 1.2, 0.405, 0.505, false);
  const g4 = V.chamDiemVat(g2, 1.5, 0.2, 0.2, false);
  check('A4 · chấm: điểm dương đầu · ⌥ = âm cùng khung · bấm trúng điểm ⇒ xoá (còn toàn âm ⇒ null) · khung khác ⇒ gợi ý MỚI',
    JSON.stringify(g2) === JSON.stringify(GOIY) && g3 === null && JSON.stringify(g4) === JSON.stringify({ giay: 1.5, diem: [[0.2, 0.2]], nhan: [1] }));
  check('A5 · ⌥-bấm ở khung KHÁC không xoá gợi ý cũ; ⌥-bấm khi chưa có gì ⇒ null; quá 16 điểm ⇒ giữ nguyên',
    V.chamDiemVat(GOIY, 1.5, 0.2, 0.2, true) === GOIY && V.chamDiemVat(null, 1, 0.5, 0.5, true) === null &&
    (() => { const day = { giay: 1, diem: Array.from({ length: 16 }, (_, i) => [i / 20, 0.5] as [number, number]), nhan: Array(16).fill(1) as (0 | 1)[] }; return V.chamDiemVat(day, 1, 0.99, 0.99, false) === day; })());
  check('A6 · digest đổi theo điểm/nhãn/khung; khung chấm ngoài đoạn clip (quá nửa mẫu) ⇒ không trong clip',
    new Set([V.digestGoiYVat(GOIY), V.digestGoiYVat({ ...GOIY, giay: 1.3 }), V.digestGoiYVat({ ...GOIY, nhan: [1, 1] }), V.digestGoiYVat({ ...GOIY, diem: [[0.41, 0.5], [0.9, 0.1]] })]).size === 4 &&
    V.goiYTrongClip(GOIY, 0.3, 2.3) && V.goiYTrongClip(GOIY, 1.25, 2) && !V.goiYTrongClip(GOIY, 1.3, 2));
});

/* ══════════════════════════════════════════════════════════════════════════════════════════ */
await khoi('B · MẶT NẠ CLIP — chuẩn hoá · con dấu · lưu-mở', async () => {
  const M = await import('../../src/cut/core/matNa');
  const N = await import('../../src/cut/core/matNaNguoi');
  const { segmentFingerprint } = await import('../../src/cut/core/fingerprint');
  const s = await settings();
  const chua = M.matNaCuaClip(VAT({}, CHUOI(), null));
  check('B1 · «Vật» chưa chấm vẫn là `vat` (ý định) — chuỗi KHÔNG có gợi ý của nó bị bỏ', chua?.hinh === 'vat' && !chua.goiY && !chua.chuoi);
  const du = M.matNaCuaClip(VAT({}, CHUOI({ matTu: 15 })));
  check('B2 · gợi ý + chuỗi (kèm mốc mất vật) giữ nguyên; gợi ý rác ⇒ bỏ cả gợi ý lẫn chuỗi, GIỮ hình',
    JSON.stringify(du?.goiY) === JSON.stringify(GOIY) && du?.chuoi?.matTu === 15 &&
    (() => { const r = M.matNaCuaClip({ ...VAT(), goiY: { giay: 1 } } as never); return r?.hinh === 'vat' && !r.goiY && !r.chuoi; })());
  check('B3 · đổi sang hình khác ⇒ gợi ý/chuỗi rơi', (() => { const r = M.matNaCuaClip({ ...VAT(), hinh: 'elip' }); return !r?.goiY && !r?.chuoi; })());
  const d = M.digestMatNa(VAT());
  check('B4 · con dấu: chưa bám ⇒ RỖNG (K15); đã bám ⇒ `vat:` mang khoá; ô clip không `@che`; đổi theo đảo/feather/khoá',
    M.digestMatNa(VAT({}, null)) === '' && d.startsWith('vat:') && d.includes('c0ffee00c0ffee00c0ff') && M.digestMatNaClip(VAT()) === d &&
    d !== M.digestMatNa(VAT({ dao: true })) && d !== M.digestMatNa(VAT({ feather: 0.01 })) && d !== M.digestMatNa(VAT({}, CHUOI({ key: 'ffffffffffffffffffff' }))), d);
  const clip = (them: Partial<VideoSegment> = {}): VideoSegment => ({ ...CLIP, ...them }) as VideoSegment;
  const dau = (seg: VideoSegment) => segmentFingerprint(seg, undefined, { overlays: '', music: '' }, s);
  check('B5 · con dấu clip: «Vật» chưa bám = clip không mặt nạ (không stale oan); bám xong ⇒ đổi; khác «Người» cùng chuỗi',
    dau(clip()) === dau(clip({ matNa: VAT({}, null) })) && dau(clip()) !== dau(clip({ matNa: VAT() })) &&
    dau(clip({ matNa: VAT() })) !== dau(clip({ matNa: { ...ELIP, hinh: 'nguoi', chuoi: CHUOI() } })));
  const tuEngineNguoi = N.docChuoiMatNaNguoi({ v: 1, key: 'a1b2c3d4e5f6a7b8c9d0', dir: '/x', mau: '/x/m_%06d.png', fps: 10, batDau: 0.3, ketThuc: 2.3, n: 21, width: 64, height: 36, reused: false });
  const tuEngineVat = N.docChuoiMatNaNguoi({ v: 1, loai: 'vat', key: 'a1b2c3d4e5f6a7b8c9d0', mau: '/x/m_%06d.png', fps: 10, batDau: 0.3, ketThuc: 2.3, n: 21, width: 64, height: 36, k0: 9, matTu: 16, matDen: null });
  check('B6 · chuỗi «Người» đọc ra ĐÚNG 8 trường như trước (không trường mới); chuỗi vật mang `matTu`, bỏ `matDen` null / mốc ngoài chuỗi',
    JSON.stringify(Object.keys(tuEngineNguoi ?? {})) === JSON.stringify(['key', 'mau', 'fps', 'batDau', 'ketThuc', 'n', 'w', 'h']) &&
    tuEngineVat?.matTu === 16 && !('matDen' in (tuEngineVat ?? {})) && !('matTu' in (N.docChuoiMatNaNguoi({ ...CHUOI(), matTu: 21 }) ?? {})));

  const { useStore } = await import('../../src/cut/store/useStore');
  const { buildProjectDocument, parseProjectDocument } = await import('../../src/cut/services/projectSchema');
  useStore.getState().clearAll();
  useStore.setState({
    segments: [clip({ matNa: VAT({ dao: true, feather: 0.01 }, CHUOI({ matTu: 15 })) }), clip({ id: 'c2', matNa: VAT({}, null, null) })],
    overlays: [{ id: 'o1', type: 'image', startTime: 0, duration: 2, positionX: 50, positionY: 50, opacity: 1, sourcePath: '/tmp/a.png', matNa: VAT() }],
  } as never);
  const doc = parseProjectDocument(JSON.stringify(buildProjectDocument(useStore.getState())));
  const m = doc.segments[0].matNa;
  check('B7 · lưu-mở: `vat` + gợi ý + chuỗi (mốc mất) + đảo + feather sống nguyên; «Vật» chưa chấm vẫn là ý định',
    m?.hinh === 'vat' && JSON.stringify(m.goiY) === JSON.stringify(GOIY) && m.chuoi?.matTu === 15 && m.chuoi?.key === CHUOI().key &&
    m.dao === true && m.feather === 0.01 && doc.segments[1].matNa?.hinh === 'vat' && !doc.segments[1].matNa?.goiY, JSON.stringify(m).slice(0, 160));
  check('B8 · lớp PHỦ mang `vat` (file sửa tay) ⇒ bỏ lúc đọc (lớp phủ không có giờ nguồn để tra chuỗi)', !doc.overlays[0]?.matNa);
  useStore.getState().clearAll();
});

/* ══════════════════════════════════════════════════════════════════════════════════════════ */
await khoi('C · ARGV', async () => {
  const { buildCutArgs } = await import('../../src/cut/engine/ffmpegArgs');
  const s = await settings();
  const argv = (addIns: object, start = 0.3, end = 2.3, mode: 'precise' | 'copy' = 'precise') =>
    JSON.stringify(buildCutArgs({ inputPath: '/tmp/in.mp4', outputPath: '/tmp/out.mp4', start, end, mode, settings: s, probe: null, addIns: addIns as never }));
  const nhac = { path: '/tmp/m.mp3', startSec: 0, endSec: 2, volume: 1 };
  check('C1 · «Vật» chưa chấm / chưa bám ⇒ argv trùng TỪNG BYTE clip không mặt nạ (precise và copy)',
    argv({ matNa: VAT({}, null) }) === argv({}) && argv({ matNa: VAT({}, null, null) }) === argv({}) &&
    argv({ matNa: VAT({}, null) }, 0.3, 2.3, 'copy') === argv({}, 0.3, 2.3, 'copy'));
  const nguoi = (them: Partial<MatNa> = {}) => ({ ...ELIP, hinh: 'nguoi', chuoi: CHUOI(), ...them });
  const ca: [number, number, Partial<MatNa>][] = [[0.3, 2.3, {}], [0.77, 1.9, {}], [0.1, 1, {}], [0.5, 2, { dao: true, feather: 0.05 }]];
  check('C2 · «Vật» đã bám ⇒ argv TRÙNG TỪNG BYTE «Người» cùng chuỗi (cùng đầu vào ảnh, cùng setpts, cùng tấm che) ở 4 ca giờ/đảo/feather',
    ca.every(([a, b, t]) => argv({ matNa: VAT(t), music: [nhac] }, a, b) === argv({ matNa: nguoi(t), music: [nhac] }, a, b)));
  check('C3 · đã bám ⇒ đầu vào ảnh chuỗi vật có mặt, clip copy phải nén lại',
    argv({ matNa: VAT() }).includes('/tmp/sky-vat/m_%06d.png') && !JSON.parse(argv({ matNa: VAT() }, 0.3, 2.3, 'copy')).includes('copy'));
});

/* ══════════════════════════════════════════════════════════════════════════════════════════ */
await khoi('D · SỔ — ý định, chấm, cửa trần, xác nhận phiên', async () => {
  const { useStore } = await import('../../src/cut/store/useStore');
  const S = await import('../../src/cut/store/tachNguoi');
  useStore.getState().clearAll();
  S.quenHetTachNguoi();
  useStore.setState({ sources: NGUON, segments: [{ ...CLIP }], undoStack: [], redoStack: [] } as never);
  const goi: YeuCauTachNguoi[] = [];
  let traLoi: (yc: YeuCauTachNguoi) => KetQuaChay = (yc) => ({ chuoi: CHUOI({ batDau: yc.batDau, ketThuc: yc.ketThuc, key: `${goi.length}`.padStart(10, 'e') }) });
  const chay = async (yc: YeuCauTachNguoi, td: (a: number, b: number) => void): Promise<KetQuaChay> => { goi.push(yc); td(3, 20); return traLoi(yc); };
  const soi = () => S.capNhatTachNguoi(useStore.getState().segments, chay, useStore.getState().datChuoiMatNaNguoi, () => '/nguon/a.mp4');
  /* Mỗi lượt ghi một bước riêng — như bảng clip/khung xem ghi (không gộp 900 ms của thanh trượt). */
  const ghi = (m: MatNa) => { useStore.getState().beginHistoryTransaction('Clip mask'); useStore.getState().setSegmentMatNa('c1', m); useStore.getState().endHistoryTransaction(); };

  ghi(VAT({}, null, null));
  S.batDauChamVat('c1');
  await soi();
  check('D1 · chọn «Vật» chưa có điểm ⇒ không hỏi engine', goi.length === 0);
  ghi(VAT({}, null));
  await soi();
  check('D2 · có điểm nhưng ĐANG CHẤM ⇒ vẫn không hỏi (chưa bấm «Bám theo»)', goi.length === 0);
  const undo0 = useStore.getState().undoStack.length;
  S.xongChamVat();
  await soi();
  const m = useStore.getState().segments[0].matNa;
  check('D3 · «Bám theo» ⇒ hỏi engine ĐÚNG nguồn + đoạn clip + gợi ý; chuỗi gắn bằng CỬA TRẦN (ngăn undo không đổi)',
    goi.length === 1 && goi[0].path === '/nguon/a.mp4' && goi[0].batDau === 0.3 && goi[0].ketThuc === 2.3 &&
    JSON.stringify(goi[0].vat) === JSON.stringify(GOIY) && !!m?.chuoi && useStore.getState().undoStack.length === undo0, JSON.stringify(goi[0]));
  await soi();
  check('D4 · đã phủ + đã xác nhận trong phiên ⇒ không hỏi lại', goi.length === 1);

  // Chấm lại trong lúc một lượt đang chạy ⇒ lượt ấy bị huỷ.
  const huy: string[] = [];
  S.setHuyTachNguoi((id) => huy.push(id));
  let tha: (() => void) | null = null;
  const chayCham = async (yc: YeuCauTachNguoi): Promise<KetQuaChay> => { goi.push(yc); await new Promise<void>((r) => { tha = r; }); return { chuoi: CHUOI({ key: 'dddddddddddddddddddd' }) }; };
  const goiY2 = { giay: 1.5, diem: [[0.2, 0.2]] as [number, number][], nhan: [1] as (0 | 1)[] };
  ghi(VAT({}, null, goiY2));
  const dang = S.capNhatTachNguoi(useStore.getState().segments, chayCham, useStore.getState().datChuoiMatNaNguoi, () => '/nguon/a.mp4');
  await new Promise((r) => setTimeout(r, 0));
  const task = S.useTachNguoi.getState().muc.c1?.taskId;
  S.batDauChamVat('c1');
  await soi();
  (tha as (() => void) | null)?.();
  await dang;
  check('D5 · gợi ý mới ⇒ hỏi lại; vào «Sửa điểm» giữa lượt ⇒ HUỶ lượt, kết quả về muộn KHÔNG gắn',
    goi.length === 2 && !!task && huy.includes(task) && !useStore.getState().segments[0].matNa?.chuoi);
  S.xongChamVat();
  S.setHuyTachNguoi(null);
  // ⌘Z về cặp (gợi ý cũ + chuỗi cũ) ⇒ đã xác nhận trong phiên ⇒ gắn sẵn, không hỏi.
  const truoc = goi.length;
  useStore.getState().undo();
  S.useTachNguoi.setState({ muc: {} });
  await soi();
  const mu = useStore.getState().segments[0].matNa;
  check('D6 · ⌘Z trả CẶP cũ (gợi ý + chuỗi của nó) ⇒ không hỏi engine', JSON.stringify(mu?.goiY) === JSON.stringify(GOIY) && !!mu?.chuoi && goi.length === truoc,
    `${goi.length - truoc} lượt hỏi thêm`);

  // Mở dự án (phiên mới): chuỗi còn phủ nhưng CHƯA xác nhận ⇒ hỏi lại MỘT lần theo ĐÚNG đoạn của chuỗi, không gắn lại.
  const chuoiCu = CHUOI({ batDau: 0.3, ketThuc: 2.3, key: '1234567890abcdef1234' });
  S.quenHetTachNguoi();
  useStore.setState({ segments: [{ ...CLIP, startTime: 0.5, endTime: 2.0, matNa: VAT({}, chuoiCu) }], undoStack: [], redoStack: [] } as never);
  const segTruoc = useStore.getState().segments;
  traLoi = () => ({ chuoi: chuoiCu });
  await soi();
  const lan = goi[goi.length - 1];
  check('D7 · mở dự án: chuỗi vật chưa xác nhận ⇒ hỏi lại MỘT lần theo đoạn CỦA CHUỖI (0,3–2,3, không phải đoạn đã tỉa 0,5–2,0)',
    lan.batDau === 0.3 && lan.ketThuc === 2.3 && !!lan.vat, `${lan.batDau}–${lan.ketThuc}`);
  check('D8 · engine trả CÙNG chuỗi ⇒ không gắn lại (mảng `segments` giữ nguyên danh tính); lần soi sau không hỏi nữa',
    useStore.getState().segments === segTruoc && (await soi(), goi[goi.length - 1] === lan));
  // Khung chấm nằm ngoài clip sau khi tỉa ⇒ không hỏi (bảng clip mời chấm lại).
  useStore.setState({ segments: [{ ...CLIP, startTime: 1.5, endTime: 2.3, matNa: VAT({}, null) }] } as never);
  const n0 = goi.length;
  await soi();
  check('D9 · khung chấm rơi ra ngoài clip (tỉa đầu qua nó) ⇒ không hỏi engine', goi.length === n0);
  // Hai hình chung sổ: «Người» vẫn đi đường cũ (không gợi ý).
  useStore.setState({ segments: [{ ...CLIP, matNa: { ...ELIP, hinh: 'nguoi' } }] } as never);
  await soi();
  check('D10 · «Người» vẫn đi đường cũ (không `vat` trong yêu cầu)', goi.length === n0 + 1 && !goi[goi.length - 1].vat);
  S.quenHetTachNguoi();
  useStore.getState().clearAll();
});

/* ══════════════════════════════════════════════════════════════════════════════════════════ */
await khoi('E · CỬA ENGINE (fetch giả)', async () => {
  const api = await import('../../src/lib/api');
  const H = await import('../../src/cut/engine/maskTracking');
  api.setBaseUrl('http://gia.local');
  const nhatKy: { url: string; method: string; body: unknown }[] = [];
  let features = ['matNaNguoi', 'matNaVat'];
  let sanSang = true;
  let lanHoi = 0;
  const goc = globalThis.fetch;
  globalThis.fetch = (async (u: string, init?: RequestInit) => {
    const url = String(u).replace('http://gia.local', '');
    const method = init?.method ?? 'GET';
    nhatKy.push({ url, method, body: init?.body ? JSON.parse(String(init.body)) : null });
    const tl = (o: unknown, st = 200) => new Response(JSON.stringify(o), { status: st, headers: { 'Content-Type': 'application/json' } });
    if (url === '/health') return tl({ status: 'ok', features });
    if (url === '/segment') return tl({ sanSang, thieu: sanSang ? [] : ['vision_encoder.onnx'] });
    if (url === '/mat-na-vat' && method === 'POST') return tl({ id: 'j1', state: 'queued' }, 202);
    if (url === '/mat-na-vat/j1' && method === 'GET') {
      lanHoi += 1;
      return tl(lanHoi < 3 ? { state: 'running', done: lanHoi, total: 4 } : { state: 'done', done: 4, total: 4, outputs: [{ v: 1, loai: 'vat', key: 'c0ffee00c0ffee00c0ff', mau: '/k/m_%06d.png', fps: 10, batDau: 0.3, ketThuc: 2.3, n: 21, width: 64, height: 36, matTu: 12 }] });
    }
    if (url === '/mat-na-vat/j1' && method === 'DELETE') return tl({ cancelled: true });
    if (url === '/mat-na-vat/khung') return tl({ anh: 'data:image/png;base64,AAAA', dienTich: 0.03, ms: 12 });
    return tl({ error: 'không có' }, 404);
  }) as typeof fetch;
  try {
    const td: number[] = [];
    const kq = await H.tachNguoiQuaEngine('/nguon/a.mp4', 0.3, 2.3, { vat: GOIY, nhipMs: 10, onTienDo: (a) => td.push(a) });
    const post = nhatKy.find((n) => n.method === 'POST');
    check('E1 · bám vật ⇒ `POST /mat-na-vat` mang giây/điểm/nhãn, hỏi `GET /mat-na-vat/{id}` tới xong, chuỗi có mốc mất',
      kq.ok && kq.chuoi.matTu === 12 && post?.url === '/mat-na-vat' &&
      JSON.stringify(post.body) === JSON.stringify({ path: '/nguon/a.mp4', batDau: 0.3, ketThuc: 2.3, giay: 1.2, diem: GOIY.diem, nhan: GOIY.nhan }) &&
      td.join(',') === '1,2,4' && !nhatKy.some((n) => n.url.startsWith('/mat-na-nguoi')), JSON.stringify(post?.body));
    lanHoi = -1000;
    const dk = new AbortController();
    const p = H.tachNguoiQuaEngine('/nguon/a.mp4', 0.3, 2.3, { vat: GOIY, nhipMs: 10, signal: dk.signal });
    await new Promise((r) => setTimeout(r, 30));
    dk.abort();
    const huy = await p;
    check('E2 · huỷ ⇒ `DELETE /mat-na-vat/{id}`, kết quả «huy»', !huy.ok && huy.lyDo === 'huy' && nhatKy.some((n) => n.method === 'DELETE' && n.url === '/mat-na-vat/j1'));
    features = ['matNaNguoi'];
    const cu = await H.tachNguoiQuaEngine('/nguon/a.mp4', 0.3, 2.3, { vat: GOIY });
    check('E3 · engine CŨ (không cờ `matNaVat`) ⇒ «khongCoCo», không POST', !cu.ok && cu.lyDo === 'khongCoCo');
    const nl1 = await H.nangLucBamVat();
    features = ['matNaNguoi', 'matNaVat'];
    sanSang = false;
    const nl2 = await H.nangLucBamVat();
    sanSang = true;
    const nl3 = await H.nangLucBamVat();
    features = [];
    const nl4 = await H.nangLucBamVat();
    features = ['matNaNguoi', 'matNaVat'];
    check('E4 · năng lực: engine cũ ⇒ khongCoCo · thiếu trọng số ⇒ thieuTrongSo (kèm tên file) · đủ ⇒ sẵn · engine im ⇒ khongGoiDuoc',
      !nl1.san && nl1.lyDo === 'khongCoCo' && !nl2.san && nl2.lyDo === 'thieuTrongSo' && nl2.chiTiet === 'vision_encoder.onnx' && nl3.san &&
      !nl4.san && nl4.lyDo === 'khongGoiDuoc', JSON.stringify([nl1, nl2, nl3, nl4]));
    const xem = await H.xemKhungVatQuaEngine('/nguon/a.mp4', 0.3, GOIY);
    const thanXem = nhatKy.filter((n) => n.url === '/mat-na-vat/khung').pop()?.body;
    check('E5 · xem khung chấm ⇒ `POST /mat-na-vat/khung` (nguồn · đầu clip · gợi ý), trả data URL PNG',
      xem.ok && xem.anh.startsWith('data:image/png;base64,') && JSON.stringify(thanXem) === JSON.stringify({ path: '/nguon/a.mp4', batDau: 0.3, giay: 1.2, diem: GOIY.diem, nhan: GOIY.nhan }));
  } finally {
    globalThis.fetch = goc;
    api.setBaseUrl(null);
  }
});

/* ══════════════════════════════════════════════════════════════════════════════════════════ */
await khoi('F · CHẤM TRÊN KHUNG XEM (React thật, jsdom)', async () => {
  const React = await import('react');
  const { createRoot } = await import('react-dom/client');
  const { act } = await import('react');
  const { useStore } = await import('../../src/cut/store/useStore');
  const { ChamDiemVat } = await import('../../src/cut/components/ChamDiemVat');
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const su = (type: string, init: Record<string, unknown>) => new win.PointerEvent(type, { bubbles: true, cancelable: true, composed: true, view: win, pointerId: 1, button: 0, buttons: 1, ...init });
  const cho = async (ms: number) => { await act(async () => { await new Promise((r) => setTimeout(r, ms)); }); };
  useStore.getState().clearAll();
  useStore.setState({ sources: NGUON, segments: [{ ...CLIP, matNa: VAT({}, CHUOI(), null) }], undoStack: [], redoStack: [] } as never);
  const xemGoi: { path: string; batDau: number; goiY: GoiYVat }[] = [];
  const xemKhung = async (path: string, batDau: number, goiY: GoiYVat) => { xemGoi.push({ path, batDau, goiY }); return { ok: true as const, anh: 'data:image/png;base64,QUJD', dienTich: 0.03, ms: 10 }; };
  const rect = { x: 50, y: 20, width: 400, height: 300 };
  const host = win.document.createElement('div');
  win.document.body.appendChild(host);
  const root = createRoot(host);
  let giayNguon = 1.23;
  const ve = async () => {
    const seg = useStore.getState().segments[0];
    await act(async () => {
      root.render(React.createElement(React.StrictMode, null, React.createElement(ChamDiemVat, {
        clip: seg, matNa: seg.matNa!, rect, stagePoint: (x: number, y: number) => ({ x, y }), giayNguon, xemKhung,
      })));
    });
  };
  await ve();
  const lop = () => host.querySelector('[data-cham-diem-vat]') as HTMLElement;
  await act(async () => { lop().dispatchEvent(su('pointerdown', { clientX: 210, clientY: 170 })); });
  await ve();
  const m1 = useStore.getState().segments[0].matNa!;
  check('F1 · bấm ⇒ điểm dương ở toạ độ khung media (0,4 · 0,5) trên MỐC LƯỚI 1,2 s (đầu phát 1,23 s); MỘT bước undo; chuỗi cũ bị gỡ',
    JSON.stringify(m1.goiY) === JSON.stringify({ giay: 1.2, diem: [[0.4, 0.5]], nhan: [1] }) && !m1.chuoi && useStore.getState().undoStack.length === 1, JSON.stringify(m1.goiY));
  await act(async () => { lop().dispatchEvent(su('pointerdown', { clientX: 410, clientY: 50, altKey: true })); });
  await ve();
  await act(async () => { lop().dispatchEvent(su('pointerdown', { clientX: 300, clientY: 200 })); });
  await ve();
  await act(async () => { lop().dispatchEvent(su('pointerdown', { clientX: 304, clientY: 203 })); });
  await ve();
  const m2 = useStore.getState().segments[0].matNa!;
  check('F2 · ⌥-bấm ⇒ điểm ÂM; bấm lại sát một điểm (≤ 10 px) ⇒ xoá nó; mỗi cú một bước undo',
    JSON.stringify(m2.goiY) === JSON.stringify(GOIY) && useStore.getState().undoStack.length === 4, JSON.stringify(m2.goiY));
  check('F3 · hai điểm vẽ đúng chỗ, đúng nhãn', host.querySelectorAll('[data-diem-vat]').length === 2 &&
    (host.querySelector('[data-diem-vat="1"]') as HTMLElement).dataset.nhan === '0' && (host.querySelector('[data-diem-vat="0"]') as HTMLElement).style.left === '40%');
  await cho(200);
  const xemMask = host.querySelector('[data-cham-diem-vat-xem]') as HTMLElement | null;
  check('F4 · bốn cú chấm liền tay ⇒ engine được hỏi xem khung MỘT lần (gộp), với gợi ý CUỐI; mặt nạ trả về phủ lên khung',
    xemGoi.length === 1 && JSON.stringify(xemGoi[0].goiY) === JSON.stringify(GOIY) && xemGoi[0].path === '/nguon/a.mp4' && xemGoi[0].batDau === 0.3 &&
    !!xemMask && (xemMask.style.maskImage || (xemMask.style as unknown as Record<string, string>).webkitMaskImage || '').includes('QUJD'), `${xemGoi.length} lượt`);
  giayNguon = 1.71;
  await ve();
  const nhan = host.querySelector('[data-cham-diem-vat] p[role="status"]');
  check('F5 · đầu phát sang khung khác ⇒ nói «điểm nằm ở khung 0,9 s», điểm mờ, không hỏi xem thêm',
    !!nhan && /0\.9 s/.test(nhan.textContent ?? '') && (host.querySelector('[data-diem-vat="0"]') as HTMLElement).className.includes('opacity-40') && xemGoi.length === 1, nhan?.textContent ?? '');
  await act(async () => { lop().dispatchEvent(su('pointerdown', { clientX: 60, clientY: 30, altKey: true })); });
  check('F6 · ⌥-bấm ở khung khác KHÔNG xoá gợi ý cũ (không bước undo nào)', useStore.getState().undoStack.length === 4 &&
    JSON.stringify(useStore.getState().segments[0].matNa?.goiY) === JSON.stringify(GOIY));
  await act(async () => { root.unmount(); });
  useStore.getState().clearAll();
});

/* ══════════════════════════════════════════════════════════════════════════════════════════ */
await khoi('G · BẢNG CLIP (React thật, jsdom)', async () => {
  const React = await import('react');
  const { createRoot } = await import('react-dom/client');
  const { act } = await import('react');
  const api = await import('../../src/lib/api');
  const { useStore } = await import('../../src/cut/store/useStore');
  const S = await import('../../src/cut/store/tachNguoi');
  const { BangThuocTinhClip } = await import('../../src/cut/components/BangThuocTinhClip');
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const nhip = async () => { await act(async () => { await new Promise((r) => setTimeout(r, 5)); }); };
  api.setBaseUrl('http://gia.local');
  let features = ['matNaNguoi', 'matNaVat'];
  let sanSang = false;
  const goc = globalThis.fetch;
  globalThis.fetch = (async (u: string) => {
    const url = String(u).replace('http://gia.local', '');
    const tl = (o: unknown) => new Response(JSON.stringify(o), { status: 200, headers: { 'Content-Type': 'application/json' } });
    if (url === '/health') return tl({ status: 'ok', features });
    if (url === '/segment') return tl({ sanSang, thieu: sanSang ? [] : ['vision_encoder.onnx'] });
    return new Response('{}', { status: 404 });
  }) as typeof fetch;
  const host = win.document.createElement('div');
  win.document.body.appendChild(host);
  const root = createRoot(host);
  const mo = async () => {
    await act(async () => { root.render(React.createElement(React.Fragment, { key: `${features.join()}${sanSang}` }, React.createElement(BangThuocTinhClip))); });
    await nhip();
  };
  try {
    useStore.getState().clearAll();
    S.quenHetTachNguoi();
    useStore.setState({ sources: NGUON, segments: [{ ...CLIP, matNa: { ...ELIP, feather: 0.02 } }], selectedSegmentId: 'c1', undoStack: [], redoStack: [] } as never);
    await mo();
    const nutVat = () => [...host.querySelectorAll('[data-clip-matna-hinh] button')][7] as HTMLButtonElement | undefined;
    check('G1 · ô thứ TÁM «Vật (bám theo)» là glyph; THIẾU trọng số SAM ⇒ MỜ + lý do chỉ đường tải (không tải gì)',
      [...host.querySelectorAll('[data-clip-matna-hinh] button')].length === 8 && !!nutVat()?.querySelector('svg') && nutVat()!.disabled &&
      /SAM 2\.1/.test(nutVat()!.getAttribute('title') ?? '') && /Trung tâm cấu hình|Config Hub/.test(nutVat()!.getAttribute('title') ?? ''), nutVat()?.getAttribute('title') ?? '');
    features = ['matNaNguoi'];
    sanSang = true;
    await mo();
    check('G2 · engine CŨ ⇒ mờ + «cập nhật engine»', !!nutVat()?.disabled && /engine/.test(nutVat()!.getAttribute('title') ?? ''), nutVat()?.getAttribute('title') ?? '');
    features = ['matNaNguoi', 'matNaVat'];
    await mo();
    check('G3 · đủ cờ + đủ trọng số ⇒ bấm được, tên đọc được', !!nutVat() && !nutVat()!.disabled && nutVat()!.getAttribute('title') === nutVat()!.getAttribute('aria-label'));
    await act(async () => { nutVat()!.click(); });
    await nhip();
    const m = useStore.getState().segments[0].matNa;
    check('G4 · bấm ⇒ `vat` (ý định, chưa điểm), feather 0, MỘT bước undo, vào CHẾ ĐỘ CHẤM',
      m?.hinh === 'vat' && !m.goiY && m.feather === 0 && useStore.getState().undoStack.length === 1 && S.useTachNguoi.getState().dangCham === 'c1');
    const bam = () => host.querySelector('[data-clip-matna-vat-bam]') as HTMLButtonElement | null;
    check('G5 · dòng «đang chấm» + «Bám theo» MỜ khi chưa có điểm dương; ẩn ô vị trí/cỡ, còn Feather',
      host.querySelector('[data-clip-matna-vat]')?.getAttribute('data-clip-matna-vat') === 'dangcham' && !!bam()?.disabled &&
      !host.querySelector('[data-clip-matna-x]') && !host.querySelector('[data-clip-matna-rong]') && !!host.querySelector('[data-clip-matna-feather]'));
    await act(async () => { useStore.getState().setSegmentMatNa('c1', VAT({ feather: 0 }, null)); });
    await act(async () => { bam()!.click(); });
    check('G6 · có điểm dương ⇒ «Bám theo» bấm được ⇒ rời chế độ chấm', S.useTachNguoi.getState().dangCham === null);
    await act(async () => { S.useTachNguoi.setState({ muc: { c1: { pha: 'dang', taskId: 't', xong: 9, tong: 20 } } }); });
    const dang = host.querySelector('[data-clip-matna-vat="dang"]');
    check('G7 · đang bám ⇒ «Đang bám vật… 45%» + Dừng', !!dang && /45%/.test(dang.textContent ?? ''), dang?.textContent ?? '');
    await act(async () => { S.useTachNguoi.setState({ muc: {} }); useStore.getState().datChuoiMatNaNguoi('c1', CHUOI({ matTu: 15 })); });
    const mat = host.querySelector('[data-clip-matna-vat="mat"]');
    check('G8 · chuỗi báo mất từ mẫu 15 ⇒ nói KHOẢNG bám được theo giờ clip (0,0 s → 1,4 s — mẫu 14 là mẫu cuối còn vật), nút «Sửa điểm»',
      !!mat && /0\.0 s/.test(mat.textContent ?? '') && /1\.4 s/.test(mat.textContent ?? '') && !!mat.querySelector('[data-clip-matna-vat-cham]'), mat?.textContent ?? '');
    const nutNguoi = [...host.querySelectorAll('[data-clip-matna-hinh] button')][6] as HTMLButtonElement;
    await act(async () => { nutNguoi.click(); });
    const mn = useStore.getState().segments[0].matNa;
    check('G9 · đổi «Vật» ⇒ «Người»: chuỗi + gợi ý của vật bị bỏ (không vẽ mặt nạ của vật làm mặt nạ người)', mn?.hinh === 'nguoi' && !mn.chuoi && !mn.goiY);
  } finally {
    await act(async () => { root.unmount(); });
    globalThis.fetch = goc;
    api.setBaseUrl(null);
    S.quenHetTachNguoi();
    useStore.getState().clearAll();
  }
});

console.log('');
if (failures.length > 0) {
  console.log(`✗ MẶT NẠ VẬT: ${failures.length} phép trượt (${passed} đạt).`);
  for (const f of failures) console.log(`   · ${f}`);
  process.exit(1);
}
console.log(`✓ Mặt nạ vật — ${passed} phép: gợi ý · con dấu · lưu-mở · argv trùng «Người» · sổ bám · cửa engine · chấm trên khung xem · bảng clip.`);
process.exit(0);
