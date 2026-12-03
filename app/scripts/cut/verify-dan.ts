/**
 * GATE `npm run check:cut:dan` — ⌘C / ⌘V clip và lớp phủ (HM-FC-34).
 *
 * Luật ở `src/cut/core/boChep.ts` (thuần) + hai action `chepVungChon` / `danBoChep` của store.
 *
 *   A · THUẦN — dán 3 lớp phủ giữ khoảng tương đối theo món sớm nhất, id mới, đường cong nhân bản
 *       (bản sâu), lên trên cùng hàng của nó theo đúng thứ tự, gắn vào clip dưới giây đầu; hàng khoá;
 *       dán sang dự án khác; điểm chèn clip (khe · giữa clip · giữa nhóm gộp).
 *   B · STORE — dán clip đẩy phần sau ĐÚNG quãng khối dán, không điểm cắt nguồn nào đổi (luật một
 *       dòng); MỘT bước undo, undo trả trạng thái TRÙNG snapshot, redo trả lại; tên mới không trùng
 *       (`buildFileNames` không đẻ `_2` nào, tên gốc giữ nguyên); con dấu: bản dán «chờ cắt», bản gốc
 *       đứng trước điểm chèn KHÔNG stale; tách tiếng / nhóm gộp / chuyển cảnh làm sạch lúc chép; dán
 *       sang dự án khác theo đường nguồn; MAGNET; lớp phủ qua store; url dùng chung không bị thả sớm.
 *       ĐỐI CHỨNG: không dán (bộ chép rỗng) ⇒ store KHÔNG đổi một tham chiếu nào, không bước undo nào.
 *   C · PHÍM THẬT trên DOM thật (jsdom) qua `useKeyboardShortcuts` — ⌘C/⌘V, giữ ⌘V không đẻ thêm, ⌘C
 *       không có gì để chép thì KHÔNG nuốt phím; sổ phím chung bày hai dòng, không xung đột.
 *
 * RED CONTROLS (run for real): on a copy of the code before this item (no `core/boChep.ts`, no action) ⇒ 0/1, red at
 * module load. Deliberate breakage on the finished code, one spot at a time: drop the ripple shift ⇒ B2 + B12 red;
 * drop `tenBanSao` ⇒ B5 red (output `Clip 02_2.mp4`); copy `tiengTachSang` verbatim ⇒ B8 red; drop the shared-url
 * guard in `deleteOverlay` ⇒ B16 red (blob released twice); drop the `event.repeat` branch of ⌘V ⇒ C4 red.
 *
 * Chạy: npx tsx scripts/cut/verify-dan.ts
 */
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { moMoiTruong } from './dom-that';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const { win } = moMoiTruong();

let dem = 0;
const hong: string[] = [];
function check(ten: string, ok: boolean, chiTiet = ''): void {
  dem += 1;
  if (ok) console.log(`  ✓ ${ten}`);
  else {
    hong.push(`${ten}${chiTiet ? ` — ${chiTiet}` : ''}`);
    console.error(`  ✗ ${ten}${chiTiet ? ` — ${chiTiet}` : ''}`);
  }
}
const J = (x: unknown) => JSON.stringify(x);
const gan = (a: number, b: number) => Math.abs(a - b) < 1e-9;

type Seg = import('../../src/cut/types').VideoSegment;
type Ov = import('../../src/cut/types').OverlayItem;

async function main(): Promise<void> {
  let core: typeof import('../../src/cut/core/boChep');
  try {
    core = await import('../../src/cut/core/boChep');
  } catch (e) {
    check('[mã cũ?] module `core/boChep.ts` nạp được', false, String(e).slice(0, 120));
    return ketThuc();
  }
  const { useStore } = await import('../../src/cut/store/useStore');
  const { setNoticeSpeaker } = await import('../../src/cut/store/noticeBridge');
  const { buildFileNames } = await import('../../src/cut/core/naming');
  const { segmentFingerprint, mergeOrderOf, pendingSegments } = await import('../../src/cut/core/fingerprint');
  const { addInsDigestOf, attachedAddInIds } = await import('../../src/cut/core/addInCoverage');
  const { DEFAULT_RENDER_SETTINGS } = await import('../../src/cut/core/types');
  const { tracksMacDinh } = await import('../../src/cut/core/track');
  const S = () => useStore.getState();

  let idDem = 0;
  const taoId = (p: string) => `${p}_t${++idDem}`;

  const clip = (i: number, over: Partial<Seg> = {}): Seg => ({
    id: `c${i}`, tag: `Clip ${String(i + 1).padStart(2, '0')}`, startTime: 100 + i * 10, endTime: 104 + i * 10,
    timelineStart: i * 4, isRetained: true, isSource: false, ...over,
  }) as Seg;
  const lop = (id: string, startTime: number, over: Partial<Ov> = {}): Ov => ({
    id, type: 'image', contentUrl: `asset://${id}.png`, sourcePath: `/tmp/${id}.png`, text: `${id}.png`,
    startTime, duration: 3, positionX: 50, positionY: 50, opacity: 1, ...over,
  }) as Ov;
  const NGUON_A = { id: 'nguon-a', ref: { path: '/tmp/fc-dan-A.mp4', name: 'fc-dan-A.mp4', sizeBytes: 1 }, probe: null, url: null };

  // ═══════════════════════════════════════════════════════════════════════════════════════════════
  console.log('\n─── §A · luật thuần (core/boChep.ts)\n');
  {
    const segs = Array.from({ length: 6 }, (_, i) => clip(i));
    const tracks = tracksMacDinh();
    const ba = [
      lop('L1', 5, { duongCong: { x: [{ tSec: 0, giaTri: 10 }, { tSec: 2, giaTri: 90 }] } }),
      lop('L2', 8.5),
      lop('L3', 12, { type: 'text', contentUrl: undefined, sourcePath: undefined, text: 'Tên dâu rể' }),
    ];
    const kq = core.danLopPhu(ba, { segments: segs, overlays: [lop('X', 0)], tracks }, 20, taoId)!;
    const moi = kq.overlays.slice(-3);
    check('A1 · dán 3 lớp tại 20 ⇒ đầu 20 · 23,5 · 27 (giữ khoảng tương đối theo món sớm nhất 5)',
      moi.map((o) => o.startTime).join(',') === '20,23.5,27', J(moi.map((o) => o.startTime)));
    check('A2 · id MỚI, khác nhau, khác gốc; lớp cũ đứng dưới, ba lớp mới trên cùng đúng thứ tự',
      new Set(moi.map((o) => o.id)).size === 3 && moi.every((o) => !['L1', 'L2', 'L3'].includes(o.id)) &&
        kq.overlays[0].id === 'X' && moi.map((o) => o.text).join('|') === 'L1.png|L2.png|Tên dâu rể',
      J(kq.overlays.map((o) => o.id)));
    check('A3 · đường cong NHÂN BẢN: bằng giá trị, khác tham chiếu (sửa bản dán không chạm bản chép)',
      J(moi[0].duongCong) === J(ba[0].duongCong) && moi[0].duongCong !== ba[0].duongCong &&
        moi[0].duongCong!.x !== ba[0].duongCong!.x);
    // clip dưới giây 20 = c5 [20, 24); 23,5 = c5; 27 = khe (không clip) ⇒ mồ côi.
    const c5 = kq.segments.find((c) => c.id === 'c5')!;
    check('A4 · gắn vào clip dưới giây đầu (cùng `addInHostAt` của nút Thêm); rơi khe ⇒ đếm mồ côi',
      J(c5.overlayIds) === J(kq.idMoi.slice(0, 2)) && kq.moCoi === 1 && kq.segments[0] === segs[0],
      `c5=${J(c5.overlayIds)} moCoi=${kq.moCoi}`);

    const khoa = tracks.map((t) => (t.kind === 'overlay' ? { ...t, locked: true } : t));
    check('A5 · mọi hàng lớp phủ khoá ⇒ null (không thả lớp vào hàng khoá)',
      core.danLopPhu(ba, { segments: segs, overlays: [], tracks: khoa }, 0, taoId) === null);
    const haiHang = [...tracks, { id: 'ov9', kind: 'overlay' as const, name: 'V9', locked: true }];
    const vaoKhoa = core.danLopPhu([lop('K', 0, { trackId: 'ov9' })], { segments: segs, overlays: [], tracks: haiHang }, 0, taoId)!;
    check('A6 · hàng gốc khoá ⇒ sang hàng mở đầu tiên', vaoKhoa.overlays[0].trackId !== 'ov9' && !!vaoKhoa.overlays[0].trackId,
      J(vaoKhoa.overlays[0].trackId));
    const laHang = core.danLopPhu([lop('K', 0, { trackId: 'ov-du-an-khac' })], { segments: segs, overlays: [], tracks }, 0, taoId)!;
    check('A7 · dán sang dự án khác: hàng không còn ⇒ bỏ trường (= hàng mặc định)', !('trackId' in laHang.overlays[0]));

    check('A8 · điểm chèn ở khe / mép clip = chính đầu phát', core.diemChenClip(segs, 8) === 8 &&
      core.diemChenClip([clip(0), clip(2, { timelineStart: 10 })], 6) === 6);
    check('A9 · đầu phát GIỮA clip ⇒ chèn sau clip ấy (không chẻ)', core.diemChenClip(segs, 13) === 16);
    const nhom = segs.map((c) => (c.id === 'c1' || c.id === 'c2' ? { ...c, mergeGroupId: 'g' } : c));
    check('A10 · rơi giữa hai thành viên nhóm gộp ⇒ sau thành viên cuối', core.diemChenClip(nhom, 6) === 12 &&
      core.diemChenClip(nhom, 8) === 12, `${core.diemChenClip(nhom, 6)} · ${core.diemChenClip(nhom, 8)}`);
  }

  // ═══════════════════════════════════════════════════════════════════════════════════════════════
  console.log('\n─── §B · store (chepVungChon / danBoChep)\n');
  const loi: string[] = [];
  setNoticeSpeaker((_k, text) => loi.push(text));
  const dung = (over: Record<string, unknown> = {}) => {
    useStore.setState({
      sources: [NGUON_A], segments: Array.from({ length: 6 }, (_, i) => clip(i, { sourceId: 'nguon-a' })),
      overlays: [], musicTracks: [], tracks: tracksMacDinh(), mainTrackMagnet: false, trackLinkage: false,
      selectedSegmentId: null, selectedSegmentIds: [], selectionAnchorId: null, selectedOverlayId: null,
      selectedMusicTrackId: null, undoStack: [], redoStack: [], currentTime: 0, boChep: null,
      cutFingerprints: {}, cutConfirmed: false, cutCompletedAt: null, ...over,
    });
    loi.length = 0;
  };
  const dauCua = (segs: Seg[]) =>
    Object.fromEntries(segs.map((s) => [s.id, segmentFingerprint(s, mergeOrderOf(s, segs), addInsDigestOf(s, attachedAddInIds(segs), [], []), DEFAULT_RENDER_SETTINGS)]));

  // Đối chứng trước: không dán gì ⇒ store không đổi.
  dung();
  const truoc = S();
  const ok0 = S().danBoChep();
  const sau = S();
  check('B0 · [ĐỐI CHỨNG] bộ chép rỗng ⇒ ⌘V không làm gì: false, segments/overlays cùng tham chiếu, 0 bước undo',
    ok0 === false && sau.segments === truoc.segments && sau.overlays === truoc.overlays && sau.undoStack.length === 0);
  check('B0b · [ĐỐI CHỨNG] không chọn gì ⇒ ⌘C trả false, bộ chép vẫn rỗng', S().chepVungChon() === false && S().boChep === null);

  dung();
  S().chonSegmentTheoKhung(['c1', 'c2'], false);
  S().markSegmentsCut(Object.entries(dauCua(S().segments)).map(([id, fingerprint]) => ({ id, fingerprint })));
  check('B1 · chọn c1, c2 rồi chép ⇒ bộ chép 2 clip', S().chepVungChon() === true && S().boChep?.loai === 'clip' &&
    (S().boChep as { clip: Seg[] }).clip.length === 2);
  S().setCurrentTime(13); // giữa c3 [12, 16)
  const snap = { segments: S().segments, overlays: S().overlays, tracks: S().tracks, musicTracks: S().musicTracks, sources: S().sources };
  const snapJ = J(snap);
  const undoTruoc = S().undoStack.length;
  const okDan = S().danBoChep();
  const sg = S().segments;
  const byId = (id: string) => sg.find((c) => c.id === id)!;
  const moiIds = S().selectedSegmentIds;
  const moi = moiIds.map((id) => byId(id));
  check('B2 · đầu phát giữa c3 ⇒ chèn tại 16; bản dán ở 16 · 20; c4, c5 bị đẩy ĐÚNG 8 s (quãng khối dán)',
    okDan && moi.length === 2 && gan(moi[0].timelineStart, 16) && gan(moi[1].timelineStart, 20) &&
      gan(byId('c4').timelineStart, 24) && gan(byId('c5').timelineStart, 28),
    J(sg.map((c) => `${c.id}@${c.timelineStart}`)));
  const gocNguyen = snap.segments.every((g) => {
    const n = byId(g.id);
    return n.startTime === g.startTime && n.endTime === g.endTime;
  });
  check('B3 · LUẬT MỘT DÒNG: không clip gốc nào đổi điểm cắt nguồn; c0–c3 giữ NGUYÊN tham chiếu',
    gocNguyen && ['c0', 'c1', 'c2', 'c3'].every((id) => byId(id) === snap.segments.find((c) => c.id === id)));
  check('B3b · bản dán cùng điểm cắt nguồn với bản gốc (100–104 lệch 10 s ⇒ 110/120)',
    moi[0].startTime === 110 && moi[0].endTime === 114 && moi[1].startTime === 120, J(moi.map((c) => [c.startTime, c.endTime])));
  check('B4 · MỘT bước undo «Paste»', S().undoStack.length === undoTruoc + 1 && S().historyLabel === 'Paste',
    `${S().undoStack.length} · ${S().historyLabel}`);
  const ten = buildFileNames(sg.map((c) => ({ id: c.id, rawName: c.rawFileName ?? '', part: c.tag, start: c.startTime, handCut: true })), 'mp4');
  const tenGoc = snap.segments.map((c) => ten.find((t) => t.id === c.id)!.fileName);
  check('B5 · tên bản dán là số tay kế tiếp (Clip 07, Clip 08); không file nào `_2`; tên file gốc giữ nguyên',
    moi.map((c) => c.tag).join('|') === 'Clip 07|Clip 08' && ten.every((t) => !/_2\./.test(t.fileName)) &&
      J(tenGoc) === J(snap.segments.map((c) => `${c.tag}.mp4`)),
    J(ten.map((t) => t.fileName)));
  const cho = pendingSegments(sg, S().cutFingerprints, [], [], DEFAULT_RENDER_SETTINGS).map((c) => c.id);
  check('B6 · con dấu: đúng hai bản dán «chờ cắt»; không clip gốc nào stale (bị đẩy cũng không — không byte nào đổi)',
    J(cho.sort()) === J([...moiIds].sort()), J(cho));
  S().undo();
  check('B7 · undo ⇒ trạng thái TRÙNG snapshot từng byte (segments/overlays/tracks/nhạc/nguồn)',
    J({ segments: S().segments, overlays: S().overlays, tracks: S().tracks, musicTracks: S().musicTracks, sources: S().sources }) === snapJ);
  S().redo();
  check('B7b · redo ⇒ bản dán trở lại', S().segments.length === 8);

  // Làm sạch lúc chép: tách tiếng, add-in, nhóm, chuyển cảnh.
  dung();
  useStore.setState({
    segments: S().segments.map((c) =>
      c.id === 'c1' ? { ...c, tiengTachSang: 'music-1', overlayIds: ['ov-a'], musicIds: ['music-1'], mergeGroupId: 'g', chuyenCanhRa: { kieu: 'fade', giay: 0.5 } }
        : c.id === 'c2' ? { ...c, mergeGroupId: 'g', chuyenCanhRa: { kieu: 'fade', giay: 0.5 } }
          : c.id === 'c3' ? { ...c, mergeGroupId: 'g' } : c,
    ) as Seg[],
  });
  S().chonSegmentTheoKhung(['c1', 'c2'], false);
  S().chepVungChon();
  const bc = (S().boChep as { clip: Seg[] }).clip;
  check('B8 · tách tiếng ⇒ bản chép `isMuted`, không `tiengTachSang`, không overlayIds/musicIds (không nhận add-in của gốc)',
    bc[0].isMuted === true && !('tiengTachSang' in bc[0]) && !('overlayIds' in bc[0]) && !('musicIds' in bc[0]), J(bc[0]));
  check('B9 · nhóm giữ khi ≥ 2 bản chép; chuyển cảnh c1→c2 giữ (c2 cũng chép), c2→c3 BỎ (c3 không chép)',
    bc[0].mergeGroupId === 'g' && !!bc[0].chuyenCanhRa && bc[1].mergeGroupId === 'g' && !('chuyenCanhRa' in bc[1]));
  S().setCurrentTime(24);
  S().danBoChep();
  const nhomMoi = S().selectedSegmentIds.map((id) => S().segments.find((c) => c.id === id)!.mergeGroupId);
  check('B10 · dán ⇒ bản sao thành nhóm MỚI (không nhập nhóm gốc)', !!nhomMoi[0] && nhomMoi[0] === nhomMoi[1] && nhomMoi[0] !== 'g', J(nhomMoi));
  check('B10b · rơi giữa nhóm gốc (c1–c3) ⇒ không chen vào: đầu phát 6 dán sau c3', (() => {
    useStore.setState({ currentTime: 6 });
    S().danBoChep();
    const c3 = S().segments.find((c) => c.id === 'c3')!;
    const dau = Math.min(...S().selectedSegmentIds.map((id) => S().segments.find((c) => c.id === id)!.timelineStart));
    return gan(dau, 16) && gan(c3.timelineStart, 12);
  })());

  // Dán sang dự án khác.
  dung();
  S().chonSegmentTheoKhung(['c2'], false);
  S().chepVungChon();
  S().clearAll();
  check('B11 · bộ chép SỐNG QUA «Dự án mới» (clearAll)', S().boChep?.loai === 'clip');
  useStore.setState({
    sources: [{ ...NGUON_A, id: 'nguon-khac' }], segments: [clip(0, { id: 'x0', sourceId: 'nguon-khac' })],
  });
  S().setCurrentTime(0);
  S().danBoChep();
  const sang = S().segments.find((c) => c.id !== 'x0');
  check('B12 · dự án khác CÙNG file nguồn ⇒ dán được, `sourceId` trỏ id nguồn MỚI; ripple đẩy x0 đúng 4 s',
    !!sang && sang.sourceId === 'nguon-khac' && gan(S().segments.find((c) => c.id === 'x0')!.timelineStart, 4), J(sang));
  useStore.setState({ sources: [{ ...NGUON_A, id: 'n3', ref: { ...NGUON_A.ref, path: '/tmp/khac.mp4' } }], segments: [], undoStack: [] });
  loi.length = 0;
  check('B13 · nguồn không có trong dự án ⇒ không dán, NÓI ra, không bước undo',
    S().danBoChep() === false && S().segments.length === 0 && S().undoStack.length === 0 && loi.some((x) => x.includes('not open in this project')),
    J(loi));

  // MAGNET: khối có khe.
  dung();
  S().chonSegmentTheoKhung(['c1', 'c3'], false); // khe 4 s giữa hai món
  S().chepVungChon();
  S().setCurrentTime(24);
  S().danBoChep();
  const tat = S().selectedSegmentIds.map((id) => S().segments.find((c) => c.id === id)!.timelineStart);
  dung({ mainTrackMagnet: true });
  S().chonSegmentTheoKhung(['c1', 'c3'], false);
  S().chepVungChon();
  S().setCurrentTime(24);
  S().danBoChep();
  const bat = S().selectedSegmentIds.map((id) => S().segments.find((c) => c.id === id)!.timelineStart);
  check('B14 · MAGNET tắt giữ khe tương đối (24, 32); bật thì dồn (24, 28)', J(tat) === J([24, 32]) && J(bat) === J([24, 28]), `${J(tat)} · ${J(bat)}`);

  // Lớp phủ qua store.
  dung({ overlays: [lop('L1', 1, { contentUrl: 'blob:L1' })] });
  S().setSelectedOverlayId('L1');
  S().chepVungChon();
  S().setCurrentTime(9);
  const u0 = S().undoStack.length;
  S().danBoChep();
  const lm = S().overlays[1];
  const host = S().segments.find((c) => c.overlayIds?.includes(lm?.id ?? '?'));
  check('B15 · lớp phủ: dán tại đầu phát, id mới, gắn vào clip dưới nó (c2), chọn lớp mới, MỘT bước undo',
    !!lm && lm.startTime === 9 && lm.id !== 'L1' && host?.id === 'c2' && S().selectedOverlayId === lm.id && S().undoStack.length === u0 + 1,
    J({ lm, host: host?.id }));
  const thu: string[] = [];
  const revokeCu = URL.revokeObjectURL;
  URL.revokeObjectURL = (u: string) => { thu.push(u); };
  try {
    S().deleteOverlay('L1');
    const sauXoaGoc = thu.length;
    useStore.setState({ boChep: null });
    S().deleteOverlay(lm.id);
    check('B16 · url DÙNG CHUNG: xoá bản gốc KHÔNG thả blob (bản dán còn giữ); xoá bản cuối mới thả',
      sauXoaGoc === 0 && J(thu) === J(['blob:L1']), J({ sauXoaGoc, thu }));
    dung({ overlays: [lop('L9', 1, { contentUrl: 'blob:L9' })] });
    S().deleteOverlay('L9');
    check('B16b · [ĐỐI CHỨNG] không ai dùng chung ⇒ xoá thả blob ngay như cũ', J(thu.slice(-1)) === J(['blob:L9']));

    // Chọn nhiều lớp phủ (⌘-click / Shift-click) → ⌘C → ⌘V → 1 bước undo → Xoá nhiều lớp phủ.
    thu.length = 0;
    dung({
      overlays: [
        lop('M1', 1, { contentUrl: 'blob:M1' }),
        lop('M2', 3.5, { type: 'text', contentUrl: undefined, sourcePath: undefined, text: 'Tiêu đề' }),
        lop('M3', 6, { contentUrl: 'blob:M3' }),
      ],
    });
    S().setSelectedOverlayId('M1');
    S().toggleOverlayInSelection('M3');
    check(
      'B17 · ⌘-click cộng dồn 2 lớp phủ (M1, M3): selectedOverlayIds giữ cả hai, anchor là M3',
      J(S().selectedOverlayIds) === J(['M1', 'M3']) && S().selectedOverlayId === 'M3',
      J({ ids: S().selectedOverlayIds, id: S().selectedOverlayId }),
    );
    S().selectOverlayRangeTo('M2');
    check(
      'B17b · Shift-click dải lớp phủ từ neo M3 về M2 ⇒ chọn [M2, M3]',
      J(S().selectedOverlayIds) === J(['M2', 'M3']) && S().selectedOverlayId === 'M2',
      J(S().selectedOverlayIds),
    );
    S().setSelectedOverlayId('M1');
    S().selectOverlayRangeTo('M3');
    check(
      'B17c · Shift-click dải từ M1 tới M3 ⇒ chọn đủ 3 lớp [M1, M2, M3]',
      J(S().selectedOverlayIds) === J(['M1', 'M2', 'M3']),
      J(S().selectedOverlayIds),
    );
    loi.length = 0;
    check(
      'B18 · ⌘C nhiều lớp phủ ⇒ bộ chép giữ đủ 3 lớp theo đúng thứ tự chồng và báo số lượng',
      S().chepVungChon() === true &&
        S().boChep?.loai === 'lop' &&
        J((S().boChep as { lop: Ov[] }).lop.map((o) => o.id)) === J(['M1', 'M2', 'M3']) &&
        loi.some((x) => x.includes('Copied {count} overlay(s)')),
      J({ bo: S().boChep, loi }),
    );
    S().setCurrentTime(10);
    const uMulti = S().undoStack.length;
    check('B19 · ⌘V nhiều lớp phủ tại 10 ⇒ thêm 3 lớp tại 10 · 12,5 · 15 trong MỘT bước undo, chọn đủ 3 lớp mới', (() => {
      const ok = S().danBoChep();
      const moi3 = S().overlays.slice(-3);
      return (
        ok &&
        S().overlays.length === 6 &&
        J(moi3.map((o) => o.startTime)) === J([10, 12.5, 15]) &&
        J(moi3.map((o) => o.text)) === J(['M1.png', 'Tiêu đề', 'M3.png']) &&
        J(S().selectedOverlayIds) === J(moi3.map((o) => o.id)) &&
        S().selectedOverlayId === moi3[2].id &&
        S().undoStack.length === uMulti + 1
      );
    })(), J(S().overlays.map((o) => [o.id, o.startTime])));
    S().undo();
    check('B19b · undo 1 lần thu hồi đủ 3 lớp vừa dán', S().overlays.length === 3);
    S().redo();
    check('B19c · redo 1 lần đưa cả 3 lớp dán trở lại', S().overlays.length === 6);

    // Xoá đồng loạt 3 lớp vừa dán trong 1 bước undo (chặn hàng khoá + giữ blob dùng chung).
    const idMoi3 = S().overlays.slice(-3).map((o) => o.id);
    S().setSelectedOverlayId(idMoi3[0]);
    S().toggleOverlayInSelection(idMoi3[1]);
    S().toggleOverlayInSelection(idMoi3[2]);
    const uXoa = S().undoStack.length;
    thu.length = 0;
    check('B20 · xoaVungChon xoá cả 3 lớp phủ trong MỘT bước undo «Delete overlays», KHÔNG thả blob đang dùng ở M1/M3',
      S().xoaVungChon() === true &&
        S().overlays.length === 3 &&
        S().selectedOverlayId === null &&
        S().selectedOverlayIds.length === 0 &&
        S().undoStack.length === uXoa + 1 &&
        S().historyLabel === 'Delete overlays' &&
        thu.length === 0,
      J({ len: S().overlays.length, label: S().historyLabel, thu }),
    );
    // Hàng khoá không bị xoá dù nằm trong vùng chọn nhiều lớp phủ.
    const tracks2 = [...tracksMacDinh(), { id: 'ov-lock', kind: 'overlay' as const, name: 'V2', locked: true }];
    dung({
      tracks: tracks2,
      overlays: [lop('U1', 0, { contentUrl: 'blob:U1' }), lop('K1', 2, { trackId: 'ov-lock', contentUrl: 'blob:K1' })],
    });
    S().setSelectedOverlayId('U1');
    S().toggleOverlayInSelection('K1');
    thu.length = 0;
    S().xoaVungChon();
    check(
      'B21 · xoá nhiều lớp phủ tôn trọng hàng KHOÁ: xoá U1 (thả blob:U1), giữ nguyên K1 đang khoá',
      J(S().overlays.map((o) => o.id)) === J(['K1']) && J(thu) === J(['blob:U1']),
      J({ ovs: S().overlays.map((o) => o.id), thu }),
    );
  } finally {
    URL.revokeObjectURL = revokeCu;
  }
  setNoticeSpeaker(null);

  // ═══════════════════════════════════════════════════════════════════════════════════════════════
  console.log('\n─── §C · phím thật trên DOM thật + sổ phím chung\n');
  {
    const React = await import('react');
    const { act } = React;
    const { createRoot } = await import('react-dom/client');
    const { createServer } = await import('vite');
    const vite = await createServer({
      configFile: false, root: APP, logLevel: 'error', appType: 'custom',
      server: { middlewareMode: true, hmr: false, ws: false },
      define: { __APP_VERSION__: '"0.0.0"' },
      /* Cache RA NGOÀI `node_modules/.vite`: trong worktree làn, `node_modules` là liên kết về kho chính. */
      cacheDir: process.env.SKY_VITE_CACHE || join(tmpdir(), 'sky-dan-vite'),
    });
    try {
      const { useStore: VS } = await vite.ssrLoadModule('/src/cut/store/useStore.ts');
      const { useKeyboardShortcuts } = await vite.ssrLoadModule('/src/cut/hooks/useKeyboardShortcuts.ts');
      const so = await vite.ssrLoadModule('/src/lib/phimTat/dangKy.ts');
      const V = () => VS.getState();
      const Vo = () => {
        const ref = React.useRef<HTMLDivElement>(null);
        useKeyboardShortcuts({ enabled: true, timelinePaneRef: ref });
        return React.createElement('div', { ref });
      };
      const host = win.document.createElement('div');
      win.document.body.appendChild(host);
      const root = createRoot(host);
      await act(async () => {
        root.render(React.createElement(React.StrictMode, null, React.createElement(Vo)));
      });
      const bam = async (code: string, repeat = false): Promise<boolean> => {
        const ev = new win.KeyboardEvent('keydown', { code, key: code.slice(3).toLowerCase(), metaKey: true, bubbles: true, cancelable: true, repeat });
        await act(async () => { win.dispatchEvent(ev); });
        return ev.defaultPrevented;
      };
      VS.setState({
        sources: [NGUON_A], segments: Array.from({ length: 4 }, (_, i) => clip(i, { sourceId: 'nguon-a' })), overlays: [],
        selectedSegmentIds: [], selectedSegmentId: null, selectionAnchorId: null, selectedOverlayId: null,
        undoStack: [], redoStack: [], currentTime: 0, boChep: null,
      });
      const nuotRong = await bam('KeyC');
      check('C1 · ⌘C khi KHÔNG chọn gì ⇒ không nuốt phím (trình duyệt vẫn chép chữ)', nuotRong === false && V().boChep === null);
      const nuotVRong = await bam('KeyV');
      check('C2 · ⌘V khi bộ chép rỗng ⇒ không nuốt phím, không đổi gì', nuotVRong === false && V().segments.length === 4);
      V().chonSegmentTheoKhung(['c0'], false);
      const nuotC = await bam('KeyC');
      V().setCurrentTime(16);
      const nuotV = await bam('KeyV');
      check('C3 · chọn c0, ⌘C rồi ⌘V ở cuối thước ⇒ thêm đúng MỘT clip, MỘT bước undo, cả hai phím bị nuốt',
        nuotC && nuotV && V().segments.length === 5 && V().undoStack.length === 1, `${V().segments.length} · ${V().undoStack.length}`);
      await bam('KeyV', true);
      await bam('KeyV', true);
      check('C4 · GIỮ ⌘V (event.repeat) không đẻ thêm bản nào', V().segments.length === 5);
      const dong = so.dinhNghiaCua('cut') as { id: string; macDinh: readonly string[] }[];
      const c = dong.find((d) => d.id === 'cut.copySelection');
      const v = dong.find((d) => d.id === 'cut.pasteAtPlayhead');
      const bang = so.docPhim('cut');
      check('C5 · sổ phím chung bày «cut.copySelection» ⌘C và «cut.pasteAtPlayhead» ⌘V, không xung đột dòng nào',
        J(c?.macDinh) === J(['Mod+KeyC']) && J(v?.macDinh) === J(['Mod+KeyV']) &&
          so.timXungDot('cut.copySelection', 'Mod+KeyC', 'cut', bang) === null &&
          so.timXungDot('cut.pasteAtPlayhead', 'Mod+KeyV', 'cut', bang) === null);
      await act(async () => { root.unmount(); });
      host.remove();
    } finally {
      await vite.close();
    }
  }
  ketThuc();
}

function ketThuc(): void {
  console.log(`\n${hong.length === 0 ? '✓' : '✗'} DÁN — ${dem - hong.length}/${dem} phép thử` +
    (hong.length ? `\n\nĐỎ:\n  · ${hong.join('\n  · ')}` : ''));
  if (hong.length) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
