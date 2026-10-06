/**
 * GATE HÀNG TRÊN THƯỚC — `npm run check:cut:track` (FC-2 mũi B2/B3/B4, 11/09).
 *
 * Sáu khối, và khối F là khối tồn tại để canh ĐIỀU DUY NHẤT không được phép hỏng:
 *
 *   A · LÕI THUẦN — mặc định, quy id ma, thêm/xoá/dời hàng.
 *   B · BẤT BIẾN Z-ORDER — «lớp của hàng DƯỚI đứng TRƯỚC trong mảng», qua MỌI cửa ghi overlays.
 *   C · KHOÁ CHẶN Ở CỬA STORE — không chỉ ở giao diện. C2b = bảng cửa khoá hàng TIẾNG (R05, store);
 *       C2c = phần giao diện của nó (jsdom, đặt cuối file vì cần DOM).
 *   D · UNDO + TỰ LƯU — ba cửa của mọi mảng cấp cao, thiếu một là mất im lặng.
 *   E · LƯU-MỞ — hàng sống qua một vòng; file CŨ (không có `tracks`) cho ra ba hàng mặc định và
 *       thứ tự `overlays` KHÔNG đổi một phần tử.
 *   F · SỐ FILE RA KHÔNG ĐỔI — thêm bao nhiêu hàng cũng không đẻ thêm một file. Đây là lý do
 *       `Track` không mang nội dung (§8.2 của brief), và nó phải có đối chứng NGHỊCH.
 */
import { readFileSync } from 'node:fs';

import {
  TRACK_CHINH, TRACK_LOP_PHU, TRACK_TIENG,
  doiThuTuTrack, lopPhuHienThi, nhacNgheDuoc, sapLaiTheoTrack, themTrack, trackCua, trackKhoa,
  tracksMacDinh, xoaTrack, doiThuTuDuoc,} from '../../src/cut/core/track';
import { DEFAULT_RENDER_SETTINGS } from '../../src/cut/core/types';
import type { RenderSettings } from '../../src/cut/core/types';
import { buildExportPlan, resolveClipAddIns } from '../../src/cut/services/mediaExportService';
import { thaTheoHang, xepHangOverlay } from '../../src/cut/components/Timeline/laneMetrics';
import { addInsDigestOf } from '../../src/cut/core/addInCoverage';
import { buildProjectDocument, parseProjectDocument } from '../../src/cut/services/projectSchema';
import { useStore } from '../../src/cut/store/useStore';
import type { MusicTrack, OverlayItem, Track, VideoSegment } from '../../src/cut/types';
import { chuanHoa, giaTriTai } from '../../src/cut/core/duongCong';

let passed = 0;
let failed = 0;
const check = (ten: string, ok: boolean, chiTiet = ''): void => {
  if (ok) { passed += 1; console.log(`  ✓ ${ten}`); }
  else { failed += 1; console.log(`  ✗ ${ten}${chiTiet ? ` — ${chiTiet}` : ''}`); }
};

const settings: RenderSettings = { ...DEFAULT_RENDER_SETTINGS, outputDir: '/tmp/track', mode: 'copy' };
const ov = (id: string, trackId?: string): OverlayItem =>
  ({ id, type: 'text', text: id, startTime: 0, duration: 2, positionX: 50, positionY: 50, opacity: 1, ...(trackId ? { trackId } : {}) });
const clip = (i: number): VideoSegment =>
  ({ id: `c${i}`, startTime: i * 5, endTime: i * 5 + 5, timelineStart: i * 5, tag: `Clip ${i}`, isRetained: true, overlayIds: [], musicIds: [] });

console.log('─── A · LÕI THUẦN');
{
  const mac = tracksMacDinh();
  check('ba hàng mặc định, `main` ĐỨNG ĐẦU', mac.length === 3 && mac[0].id === TRACK_CHINH && mac[0].kind === 'main',
    mac.map((t) => t.id).join(','));
  check('món KHÔNG ghi trackId ⇒ hàng mặc định của họ nó', trackCua({}, mac, 'overlay') === TRACK_LOP_PHU && trackCua({}, mac, 'audio') === TRACK_TIENG);
  check('trackId MA (hàng đã xoá) ⇒ cũng ra hàng mặc định, không ra `undefined`',
    trackCua({ trackId: 'khong-co-that' }, mac, 'overlay') === TRACK_LOP_PHU);
  check('trackId trỏ SAI HỌ (hàng tiếng cho một lớp phủ) ⇒ vẫn quy về hàng của họ đúng',
    trackCua({ trackId: TRACK_TIENG }, mac, 'overlay') === TRACK_LOP_PHU);

  const them = themTrack(mac, 'overlay');
  check('thêm hàng lớp phủ ⇒ nằm trong KHỐI lớp phủ, KHÔNG rơi xuống cuối mảng (dưới hàng tiếng)',
    them.map((t) => t.kind).join(',') === 'main,overlay,overlay,audio', them.map((t) => t.kind).join(','));
  const themAu = themTrack(mac, 'audio');
  check('thêm hàng tiếng ⇒ cuối khối tiếng', themAu.map((t) => t.kind).join(',') === 'main,overlay,audio,audio');

  check('KHÔNG xoá được hàng chính', xoaTrack(mac, [], [], TRACK_CHINH) === null);
  check('KHÔNG xoá được hàng CUỐI CÙNG của một họ (còn chỗ nào để thả?)', xoaTrack(mac, [], [], TRACK_LOP_PHU) === null);
  const ba = themTrack(mac, 'overlay');
  const idMoi = ba.find((t) => t.kind === 'overlay' && t.id !== TRACK_LOP_PHU)!.id;
  const sauXoa = xoaTrack(ba, [ov('a', idMoi), ov('b')], [], idMoi);
  check('xoá hàng ⇒ NỘI DUNG KHÔNG MẤT, chỉ được dời về hàng mặc định',
    !!sauXoa && sauXoa.overlays.length === 2 && sauXoa.overlays.every((o) => o.trackId !== idMoi),
    JSON.stringify(sauXoa?.overlays.map((o) => o.trackId)));

  check('`main` không dời được', doiThuTuTrack(mac, TRACK_CHINH, 1) === mac);
  /* `ba` = main · ov1 · ovMoi · au1. `idMoi` là hàng lớp phủ CUỐI của khối, nên ▼ phải là KHÔNG
     LÀM GÌ (xem khối dưới), còn ▲ thì dời thật. Phép này trước 12/09 kéo ▼ và đòi mảng ĐỔI —
     tức nó đang khoá đúng con bug: hàng lớp phủ tụt xuống dưới hàng tiếng. Không xoá phép, đổi
     nó sang hướng ▲ (hướng hợp lệ) và thêm nguyên một khối cho ranh giới họ ngay dưới. */
  const doi = doiThuTuTrack(ba, idMoi, -1);
  check('hàng khác dời được, và không chen được lên trên `main`',
    doi[0].id === TRACK_CHINH && doi.map((t) => t.id).join(',') !== ba.map((t) => t.id).join(','));
  check('dời quá đầu mảng ⇒ kẹp ở chỉ số 1, `main` vẫn đứng đầu', doiThuTuTrack(ba, idMoi, -99)[0].id === TRACK_CHINH);

  /* ── RANH GIỚI HỌ (12/09) — «bấm cái nút không nên tồn tại» ──────────────────────────────
     Ba hàng mặc định `main · ov1 · au1`: ▲ trên ov1 kẹp về chỗ cũ (nút chết), ▼ trên ov1 ĐẨY
     hàng lớp phủ xuống dưới hàng tiếng — mà thước xếp lane theo HỌ nên trên màn KHÔNG GÌ ĐỔI.
     Người dựng thấy cú bấm vô hiệu, còn mảng thì đã đổi thật và đã ghi một bước undo; hàng tiếng
     thêm sau đó mọc sai chỗ. Bốn phép dưới khoá cả hai đầu của khối, kèm ĐỐI CHỨNG DƯƠNG. */
  check('▼ trên hàng lớp phủ DUY NHẤT: không đổi gì, và trả về CHÍNH mảng cũ (không sinh bước undo rỗng)',
    doiThuTuTrack(mac, TRACK_LOP_PHU, 1) === mac);
  check('▲ trên hàng lớp phủ DUY NHẤT: cũng không đổi gì', doiThuTuTrack(mac, TRACK_LOP_PHU, -1) === mac);
  check('hàng lớp phủ KHÔNG BAO GIỜ tụt xuống dưới hàng tiếng',
    doiThuTuTrack(ba, idMoi, 1).map((t) => t.kind).join(',') === 'main,overlay,overlay,audio',
    doiThuTuTrack(ba, idMoi, 1).map((t) => t.kind).join(','));
  check('ĐỐI CHỨNG DƯƠNG: trong CÙNG khối thì ▲ đổi thật — ovMoi lên trước ov1',
    doi.map((t) => t.id).join(',') === [TRACK_CHINH, idMoi, TRACK_LOP_PHU, TRACK_TIENG].join(','),
    doi.map((t) => t.id).join(','));
  check('`doiThuTuDuoc` nói đúng cái mà `doiThuTuTrack` làm — hai cửa không được lệch nhau',
    doiThuTuDuoc(mac, TRACK_LOP_PHU, 1) === false && doiThuTuDuoc(mac, TRACK_LOP_PHU, -1) === false
    && doiThuTuDuoc(ba, idMoi, -1) === true && doiThuTuDuoc(ba, idMoi, 1) === false);
}

console.log('\n─── B · BẤT BIẾN Z-ORDER');
{
  // Hai hàng lớp phủ: `ov1` là hàng DƯỚI (chỉ số lớn hơn = vẽ sau = trên cùng? KHÔNG —
  // thứ tự mảng tracks là thứ tự TRÊN→DƯỚI trên màn hình, còn thứ tự mảng overlays là DƯỚI→TRÊN
  // của chồng lớp. Hàng đứng SAU trong `tracks` là hàng THẤP hơn trên thước, và lớp của nó phải
  // đứng TRƯỚC trong `overlays`.)
  const tracks: Track[] = [
    { id: TRACK_CHINH, kind: 'main' },
    { id: 'tren', kind: 'overlay' },
    { id: 'duoi', kind: 'overlay' },
    { id: TRACK_TIENG, kind: 'audio' },
  ];
  const sap = sapLaiTheoTrack([ov('a', 'tren'), ov('b', 'duoi'), ov('c', 'tren')], tracks);
  check('lớp của hàng DƯỚI bị đẩy lên TRƯỚC trong mảng', sap.map((o) => o.id).join('') === 'bac', sap.map((o) => o.id).join(''));
  check('thứ tự tương đối TRONG cùng hàng giữ nguyên (a trước c)',
    sap.findIndex((o) => o.id === 'a') < sap.findIndex((o) => o.id === 'c'));

  const daDung = [ov('b', 'duoi'), ov('a', 'tren')];
  check('mảng đã đúng ⇒ trả về CHÍNH tham chiếu cũ (không đẻ một lượt vẽ lại và một lượt ghi đĩa giả)',
    sapLaiTheoTrack(daDung, tracks) === daDung);
  check('một hàng lớp phủ duy nhất ⇒ trả nguyên mảng (dự án cũ không xáo một phần tử nào)',
    sapLaiTheoTrack(daDung, tracksMacDinh()) === daDung);

  // Qua CỬA STORE, không phải qua hàm thuần.
  useStore.getState().clearAll();
  useStore.setState({ tracks } as never);
  useStore.getState().addOverlay(ov('x', 'tren'));
  useStore.getState().addOverlay(ov('y', 'duoi'));
  check('addOverlay: lớp mới của hàng dưới tự về đúng khối, không nằm cuối mảng',
    useStore.getState().overlays.map((o) => o.id).join('') === 'yx', useStore.getState().overlays.map((o) => o.id).join(''));
  useStore.getState().doiThuTuOverlay('y', 1);
  check('doiThuTuOverlay: cú kéo hạng chồng KHÔNG đẩy lớp sang khối của hàng khác',
    useStore.getState().overlays.map((o) => o.id).join('') === 'yx', useStore.getState().overlays.map((o) => o.id).join(''));
  useStore.getState().doiThuTuTrack('duoi', -1);
  check('đổi thứ tự HÀNG ⇒ mảng overlays sắp lại NGAY, trong CÙNG một bước undo',
    useStore.getState().overlays.map((o) => o.id).join('') === 'xy', useStore.getState().overlays.map((o) => o.id).join(''));
}

console.log('\n─── C · KHOÁ CHẶN Ở CỬA STORE, không chỉ ở giao diện');
{
  useStore.getState().clearAll();
  const tracks: Track[] = [{ id: TRACK_CHINH, kind: 'main' }, { id: 'k', kind: 'overlay', locked: true }, { id: TRACK_LOP_PHU, kind: 'overlay' }, { id: TRACK_TIENG, kind: 'audio' }];
  useStore.setState({ tracks, overlays: [ov('a', 'k'), ov('b')] } as never);
  check('`trackKhoa` nói đúng về cả hai hàng', trackKhoa(tracks, 'k', 'overlay') && !trackKhoa(tracks, undefined, 'overlay'));
  useStore.getState().updateOverlay('a', { positionX: 10 });
  check('updateOverlay trên hàng KHOÁ bị từ chối', useStore.getState().overlays.find((o) => o.id === 'a')!.positionX === 50);
  useStore.getState().deleteOverlay('a');
  check('deleteOverlay trên hàng KHOÁ bị từ chối', useStore.getState().overlays.some((o) => o.id === 'a'));
  useStore.getState().updateOverlay('b', { positionX: 10 });
  check('hàng KHÔNG khoá vẫn sửa được (đối chứng dương — khoá không khoá nhầm cả thước)',
    useStore.getState().overlays.find((o) => o.id === 'b')!.positionX === 10);
}

console.log('\n─── C2 · KHOÁ PHẢI KHOÁ ĐỦ MỌI CỬA (bốn lỗ đo được 11/09 tối)');
{
  useStore.getState().clearAll();
  const tracks: Track[] = [
    { id: TRACK_CHINH, kind: 'main' },
    { id: 'kh', kind: 'overlay', locked: true },
    { id: TRACK_LOP_PHU, kind: 'overlay' },
    { id: TRACK_TIENG, kind: 'audio' },
  ];
  useStore.setState({ tracks, overlays: [ov('a', 'kh'), ov('b')] } as never);

  // ① THẢ VÀO hàng khoá — cửa mà ô «Hàng» của Inspector đi qua.
  useStore.getState().updateOverlay('b', { trackId: 'kh' });
  check('KHÔNG thả được lớp phủ VÀO hàng đã khoá (thả lọt là nó kẹt vĩnh viễn ở đó)',
    useStore.getState().overlays.find((o) => o.id === 'b')!.trackId !== 'kh',
    String(useStore.getState().overlays.find((o) => o.id === 'b')!.trackId));

  // ② đặt / gỡ mốc trên hàng khoá.
  useStore.getState().datMoc('a', 'x', 2, 90);
  check('datMoc trên hàng KHOÁ bị từ chối (khoá nửa vời còn tệ hơn không khoá)',
    useStore.getState().overlays.find((o) => o.id === 'a')!.duongCong === undefined);
  useStore.setState({ overlays: useStore.getState().overlays.map((o) => (o.id === 'a' ? { ...o, duongCong: { x: [{ tSec: 0, giaTri: 1 }, { tSec: 2, giaTri: 9 }] } } : o)) } as never);
  useStore.getState().xoaMoc('a', 'x', 2);
  check('xoaMoc trên hàng KHOÁ bị từ chối',
    (useStore.getState().overlays.find((o) => o.id === 'a')!.duongCong?.x ?? []).length === 2);

  // ③ lớp phủ MỚI không được sinh ra đã kẹt.
  useStore.getState().clearAll();
  useStore.setState({ tracks: [{ id: TRACK_CHINH, kind: 'main' }, { id: 'kh', kind: 'overlay', locked: true }, { id: TRACK_LOP_PHU, kind: 'overlay' }, { id: TRACK_TIENG, kind: 'audio' }] } as never);
  useStore.getState().addOverlay({ ...ov('m'), trackId: 'kh' });
  const moi = useStore.getState().overlays.find((o) => o.id === 'm')!;
  check('lớp phủ mới nhắm vào hàng KHOÁ ⇒ được chuyển sang hàng mở (không sinh ra đã kẹt)',
    moi.trackId !== 'kh', String(moi.trackId));
  useStore.getState().updateOverlay('m', { positionX: 7 });
  check('…và nó SỬA ĐƯỢC ngay (đối chứng dương)', useStore.getState().overlays.find((o) => o.id === 'm')!.positionX === 7);

  // ④ trackId tường minh vào hàng KHÔNG khoá phải được tôn trọng.
  useStore.getState().addOverlay({ ...ov('n'), trackId: TRACK_LOP_PHU });
  check('trackId tường minh vào hàng MỞ được giữ nguyên (không ép về hàng đầu)',
    useStore.getState().overlays.find((o) => o.id === 'n')!.trackId === TRACK_LOP_PHU);
}

/* ═══ C2b · KHOÁ HÀNG TIẾNG TRỌN — BẢNG CỬA (R05, 24/09) ═════════════════════════════════════════════
   Bàn đo độc lập 24/09 (tsx gọi store thật) thấy 18/20 cửa sửa của người dùng LỌT khoá hàng tiếng, mỗi cửa
   +1 bước undo; chỉ hai cửa mốc chặn. Vá từng cửa rồi viết bốn phép happy-path là cách ra một bản xanh mà
   vẫn lọt Delete/đổi hàng — nên đây là MỘT bảng: mỗi hàng một cửa, chạy HAI lần (hàng KHOÁ · hàng MỞ =
   đối chứng dương), đọc cùng một lát state trước/sau và đếm bước undo.

     nguoi   · khoá ⇒ KHÔNG đổi, undo +0 · mở ⇒ đổi, undo +1
     heThong · URL phát / file giọng sạch — vẫn ghi trên hàng khoá, và KHÔNG bao giờ thành bước undo
     clip    · cử chỉ trên CLIP (hàng chính, không khoá) kéo theo dải gắn nó: clip vẫn đi (+1), dải khoá
               ĐỨNG YÊN; mở ⇒ dải đi theo
     them    · món MỚI nhắm hàng khoá ⇒ sang hàng MỞ đầu tiên cùng họ (đọc hàng nó rơi vào)
   Hết hàng mở ⇒ từ chối TRỌN (không dải, không clip đổi, undo +0) — hàng `nguoi` với cả hai hàng tiếng khoá. */
console.log('\n─── C2b · KHOÁ HÀNG TIẾNG TRỌN — bảng cửa store (R05)');
{
  const st = () => useStore.getState();
  const BED: MusicTrack = {
    id: 'bed-1', title: 'n.wav', audioUrl: 'blob:n', sourcePath: '/tmp/r05/n.wav',
    startTime: 2, duration: 10, sourceOffsetSec: 0, sourceDurationSec: 60, volume: 0.8, isMuted: false,
    fadeInSec: 0, fadeOutSec: 0,
  };
  const LOP: OverlayItem = { ...ov('ov-1'), startTime: 2, duration: 10 };
  const CLIP = (id: string, t0: number, extra: Partial<VideoSegment> = {}): VideoSegment =>
    ({ id, startTime: t0, endTime: t0 + 5, timelineStart: t0, tag: id, isRetained: true, overlayIds: [], musicIds: [], ...extra }) as VideoSegment;
  /** `khoaHet` khoá CẢ hàng tiếng thứ hai — ca «hết hàng mở». */
  const canh = (khoa: boolean, extra: Record<string, unknown> = {}, khoaHet = false, them: Track[] = []): void => {
    st().clearAll();
    useStore.setState({
      overlays: [{ ...LOP }], musicTracks: [{ ...BED }], segments: [],
      tracks: [
        ...tracksMacDinh().map((tr) => (khoa && (tr.id === TRACK_TIENG || tr.id === TRACK_LOP_PHU) ? { ...tr, locked: true } : tr)),
        { id: 'au2', kind: 'audio', ...(khoa && khoaHet ? { locked: true } : {}) },
        { id: 'ov2', kind: 'overlay' },
        ...them,
      ],
      undoStack: [], redoStack: [],
      ...extra,
    } as never);
  };
  const m = (id = 'bed-1') => st().musicTracks.find((x) => x.id === id);
  const K = ['startTime', 'duration', 'sourceOffsetSec', 'fadeInSec', 'fadeOutSec', 'volume', 'isMuted', 'trackId', 'audioUrl', 'title', 'giongSach', 'duongCong'];
  const lat = (x: unknown) => (x ? Object.fromEntries(K.map((k) => [k, (x as Record<string, unknown>)[k]])) : null);
  const hangCua = (id: string) => { const x = m(id); return x ? trackCua(x, st().tracks, 'audio') : null; };
  const CONG = { amLuong: [{ tSec: 0, giaTri: 0.8 }, { tSec: 4, giaTri: 0.2 }] };

  type Loai = 'nguoi' | 'heThong' | 'clip' | 'them';
  interface Cua {
    ten: string; loai: Loai;
    dung?: (khoa: boolean) => void; lam: () => void; doc: () => unknown;
    /** Giá trị `doc()` phải có SAU cú làm — JSON — cho từng vế (tuỳ chọn). */
    dich?: { khoa?: unknown; mo?: unknown };
  }
  const bang: Cua[] = [
    // ── 1–11 · một cửa `updateMusicTrack`, mười một bản vá người dùng gửi (kéo/tỉa/fade/núm/menu/ô «Hàng»)
    { ten: 'kéo thân {startTime}', loai: 'nguoi', lam: () => st().updateMusicTrack('bed-1', { startTime: 5 }), doc: () => lat(m()) },
    { ten: 'tỉa phải {duration}', loai: 'nguoi', lam: () => st().updateMusicTrack('bed-1', { duration: 6 }), doc: () => lat(m()) },
    { ten: 'tỉa trái {startTime,duration,sourceOffsetSec}', loai: 'nguoi', lam: () => st().updateMusicTrack('bed-1', { startTime: 3, duration: 9, sourceOffsetSec: 1 }), doc: () => lat(m()) },
    { ten: 'fade {fadeInSec}', loai: 'nguoi', lam: () => st().updateMusicTrack('bed-1', { fadeInSec: 1 }), doc: () => lat(m()) },
    { ten: 'núm âm lượng {volume}', loai: 'nguoi', lam: () => st().updateMusicTrack('bed-1', { volume: 0.3 }), doc: () => lat(m()) },
    { ten: 'đường cong {duongCong}', loai: 'nguoi', lam: () => st().updateMusicTrack('bed-1', { duongCong: CONG } as never), doc: () => lat(m()) },
    { ten: 'tắt tiếng {isMuted}', loai: 'nguoi', lam: () => st().updateMusicTrack('bed-1', { isMuted: true }), doc: () => lat(m()) },
    { ten: 'RỜI hàng khoá {trackId:au2} (hàng NGUỒN)', loai: 'nguoi', lam: () => st().updateMusicTrack('bed-1', { trackId: 'au2' }), doc: () => lat(m()) },
    { ten: 'thay file {audioUrl,title,sourcePath}', loai: 'nguoi', lam: () => st().updateMusicTrack('bed-1', { audioUrl: 'blob:moi', title: 'moi.wav', sourcePath: '/tmp/r05/moi.wav' }), doc: () => lat(m()) },
    { ten: 'bật giọng sạch {giongSach}', loai: 'nguoi', lam: () => st().updateMusicTrack('bed-1', { giongSach: { phienBan: 1 } } as never), doc: () => lat(m()) },
    { ten: 'VÀO hàng khoá {trackId:au1} từ au2 (hàng ĐÍCH)', loai: 'nguoi',
      dung: (khoa) => { canh(khoa); useStore.setState({ musicTracks: [{ ...BED, trackId: 'au2' }] } as never); },
      lam: () => st().updateMusicTrack('bed-1', { trackId: TRACK_TIENG }), doc: () => lat(m()) },
    // ── 12–16 · xoá và mốc
    { ten: 'deleteMusicTrack (nút Xoá của menu/bảng)', loai: 'nguoi', lam: () => st().deleteMusicTrack('bed-1'), doc: () => st().musicTracks.map((x) => x.id) },
    { ten: 'xoaVungChon (phím Delete)', loai: 'nguoi', dung: (khoa) => canh(khoa, { selectedMusicTrackId: 'bed-1' }), lam: () => st().xoaVungChon(), doc: () => st().musicTracks.map((x) => x.id) },
    { ten: 'datMoc amLuong', loai: 'nguoi', lam: () => st().datMoc('bed-1', 'amLuong', 4, 0.25), doc: () => lat(m()) },
    { ten: 'doiMocAmLuong', loai: 'nguoi',
      dung: (khoa) => { canh(khoa); useStore.setState({ musicTracks: [{ ...BED, duongCong: CONG }] } as never); },
      lam: () => st().doiMocAmLuong('bed-1', 1, 5, 0.5), doc: () => lat(m()) },
    { ten: 'xoaMoc amLuong', loai: 'nguoi',
      dung: (khoa) => { canh(khoa); useStore.setState({ musicTracks: [{ ...BED, duongCong: CONG }] } as never); },
      lam: () => st().xoaMoc('bed-1', 'amLuong', 4), doc: () => lat(m()) },
    // ── 17 · đổi chủ (kéo dải sang clip khác)
    { ten: 'reattachAddIn(music) — đổi chủ', loai: 'nguoi', dung: (khoa) => canh(khoa, { segments: [CLIP('c1', 0), CLIP('c2', 5)] }),
      lam: () => st().reattachAddIn('music', 'bed-1', 'c2'), doc: () => st().segments.map((s) => [s.id, s.musicIds]) },
    // ── 17b · cửa gắn THẲNG (bốn nút «Thêm…» + giọng đọc gọi nó ngay sau khi thêm) — B-T2 vá mà chưa bảng nào hỏi
    { ten: 'attachMusicToSegment (gắn clip)', loai: 'nguoi', dung: (khoa) => canh(khoa, { segments: [CLIP('c1', 0), CLIP('c2', 5)] }),
      lam: () => st().attachMusicToSegment('c2', 'bed-1'), doc: () => st().segments.map((s) => [s.id, s.musicIds]) },
    // ── 18–20 · cử chỉ trên CLIP kéo theo dải gắn nó (LINKAGE · cú dời hàng loạt · giữ khung)
    { ten: 'moveSegment + LINKAGE', loai: 'clip',
      dung: (khoa) => canh(khoa, { trackLinkage: true, mainTrackMagnet: false, segments: [CLIP('c1', 0, { musicIds: ['bed-1'] })] }),
      lam: () => st().moveSegment('c1', 3), doc: () => lat(m()) },
    { ten: 'moveSegments (dời HÀNG LOẠT) + LINKAGE', loai: 'clip',
      dung: (khoa) => canh(khoa, { trackLinkage: true, mainTrackMagnet: false, segments: [CLIP('c1', 0, { musicIds: ['bed-1'] }), CLIP('c2', 6)] }),
      lam: () => st().moveSegments(['c1', 'c2'], 2), doc: () => lat(m()) },
    { ten: 'setSegmentGiuKhung — dải tiếng tách của clip', loai: 'clip',
      dung: (khoa) => canh(khoa, { mainTrackMagnet: false, segments: [CLIP('c1', 0, { musicIds: ['bed-1'], tiengTachSang: 'bed-1' } as never)] }),
      lam: () => st().setSegmentGiuKhung('c1', { dau: 1 }), doc: () => lat(m()) },
    // ── 21–25 · món MỚI nhắm hàng khoá: sang hàng mở, hoặc từ chối trọn khi không còn hàng mở
    { ten: 'addMusicTrack không trackId (hàng mặc định khoá)', loai: 'them',
      lam: () => st().addMusicTrack({ ...BED, id: 'bed-2' }), doc: () => hangCua('bed-2'), dich: { khoa: 'au2', mo: TRACK_TIENG } },
    { ten: 'addMusicTrack trackId tường minh vào hàng khoá', loai: 'them',
      lam: () => st().addMusicTrack({ ...BED, id: 'bed-2', trackId: TRACK_TIENG }), doc: () => hangCua('bed-2'), dich: { khoa: 'au2', mo: TRACK_TIENG } },
    { ten: 'addMusicTrack khi MỌI hàng tiếng khoá ⇒ từ chối trọn', loai: 'nguoi', dung: (khoa) => canh(khoa, {}, true),
      lam: () => st().addMusicTrack({ ...BED, id: 'bed-2' }), doc: () => st().musicTracks.map((x) => x.id) },
    { ten: 'tachAmThanh (hàng mặc định khoá)', loai: 'them', dung: (khoa) => canh(khoa, { videoUrl: 'blob:v', segments: [CLIP('c1', 0)] }),
      lam: () => st().tachAmThanh('c1'), doc: () => { const x = st().musicTracks.find((y) => y.id !== 'bed-1'); return x ? trackCua(x, st().tracks, 'audio') : null; },
      dich: { khoa: 'au2', mo: TRACK_TIENG } },
    { ten: 'tachAmThanh khi MỌI hàng tiếng khoá ⇒ từ chối trọn (clip giữ tiếng)', loai: 'nguoi',
      dung: (khoa) => canh(khoa, { videoUrl: 'blob:v', segments: [CLIP('c1', 0)] }, true),
      lam: () => st().tachAmThanh('c1'), doc: () => [st().musicTracks.map((x) => x.id), st().segments.map((s) => [s.tiengTachSang ?? null, s.musicIds])] },
    // ── 26–27 · cửa HÀNG: xoá một hàng khoá; xoá hàng mở mà hàng hứng mặc định lại khoá
    { ten: 'xoaTrack trên hàng tiếng KHOÁ', loai: 'nguoi',
      dung: (khoa) => { canh(khoa); useStore.setState({ musicTracks: [{ ...BED, trackId: TRACK_TIENG }] } as never); },
      lam: () => st().xoaTrack(TRACK_TIENG), doc: () => [st().tracks.map((x) => x.id), lat(m())] },
    { ten: 'xoaTrack hàng MỞ — dải của nó không được đổ vào hàng hứng đang khoá', loai: 'them',
      dung: (khoa) => { canh(khoa, {}, false, [{ id: 'au3', kind: 'audio' }]); useStore.setState({ musicTracks: [{ ...BED, trackId: 'au2' }] } as never); },
      lam: () => st().xoaTrack('au2'), doc: () => hangCua('bed-1'), dich: { khoa: 'au3', mo: TRACK_TIENG } },
    // ── 28 · HighlightBar dựng lại: bed cũ nằm trên hàng khoá ⇒ từ chối TRỌN (không hai bed, clip không đổi)
    { ten: 'thayBanDungHighlight — bed lượt trước trên hàng khoá', loai: 'nguoi',
      dung: (khoa) => canh(khoa, { segments: [CLIP('c1', 0)] }),
      lam: () => st().thayBanDungHighlight({ bedCu: 'bed-1', clips: [CLIP('h1', 0), CLIP('h2', 5)], bed: { ...BED, id: 'bed-hl', startTime: 0 } }),
      doc: () => [st().musicTracks.map((x) => x.id), st().segments.map((s) => s.id)],
      dich: { khoa: [['bed-1'], ['c1']], mo: [['bed-hl'], ['h1', 'h2']] } },
    // ── 29–30 · LỚP PHỦ đi qua CÙNG hai hàm dùng chung (đổi chủ · LINKAGE) — cùng họ lỗi, cùng một chỗ vá
    { ten: 'reattachAddIn(overlay) — đổi chủ', loai: 'nguoi', dung: (khoa) => canh(khoa, { segments: [CLIP('c1', 0), CLIP('c2', 5)] }),
      lam: () => st().reattachAddIn('overlay', 'ov-1', 'c2'), doc: () => st().segments.map((s) => [s.id, s.overlayIds]) },
    { ten: 'moveSegment + LINKAGE — lớp phủ gắn clip', loai: 'clip',
      dung: (khoa) => canh(khoa, { trackLinkage: true, mainTrackMagnet: false, segments: [CLIP('c1', 0, { overlayIds: ['ov-1'] })] }),
      lam: () => st().moveSegment('c1', 3), doc: () => st().overlays.map((o) => [o.id, o.startTime]) },
    // ── 31–32 · cửa HỆ THỐNG — phải KHÔNG bị khoá chặn (luật audio đang chạy: tách tiếng / làm sạch giọng)
    { ten: 'datUrlPhatThuNhac (URL trích xong)', loai: 'heThong', lam: () => st().datUrlPhatThuNhac('bed-1', 'blob:trich'), doc: () => lat(m()) },
    { ten: 'datFileGiongSach (file sạch xong)', loai: 'heThong',
      dung: (khoa) => { canh(khoa); useStore.setState({ musicTracks: [{ ...BED, giongSach: { phienBan: 1 } }] } as never); },
      lam: () => st().datFileGiongSach('bed-1', { duong: '/tmp/r05/sach.wav', url: 'blob:sach' }), doc: () => lat(m()) },
  ];
  const MONG: Record<Loai, { khoa: [boolean, number]; mo: [boolean, number] }> = {
    nguoi: { khoa: [false, 0], mo: [true, 1] },
    heThong: { khoa: [true, 0], mo: [true, 0] },
    clip: { khoa: [false, 1], mo: [true, 1] },
    them: { khoa: [true, 1], mo: [true, 1] },
  };
  let lot = 0;
  for (const cua of bang) {
    const ve: string[] = [];
    let dat = true;
    for (const khoa of [true, false]) {
      (cua.dung ?? canh)(khoa);
      const truoc = JSON.stringify(cua.doc());
      const u0 = st().undoStack.length;
      let loi = '';
      try { cua.lam(); } catch (e) { loi = String(e).slice(0, 80); }
      const sauGiaTri = cua.doc();
      const sau = JSON.stringify(sauGiaTri);
      const doi = truoc !== sau;
      const undo = st().undoStack.length - u0;
      const [doiMong, undoMong] = MONG[cua.loai][khoa ? 'khoa' : 'mo'];
      const dichMong = cua.dich?.[khoa ? 'khoa' : 'mo'];
      const ok = !loi && doi === doiMong && undo === undoMong && (dichMong === undefined || sau === JSON.stringify(dichMong));
      if (!ok) { dat = false; if (khoa && cua.loai === 'nguoi') lot += 1; }
      ve.push(`${khoa ? 'KHOÁ' : 'mở'}: ${loi || `đổi ${doi} (mong ${doiMong}) · undo +${undo} (mong +${undoMong})${dichMong === undefined ? '' : ` · ra ${sau}`}`}`);
    }
    check(`[${cua.loai}] ${cua.ten}`, dat, ve.join(' | '));
  }
  check('TÓM TẮT: không cửa người dùng nào lọt khoá hàng tiếng', lot === 0, `${lot} cửa lọt`);
}

/* ═══ C2d · KHOÁ HÀNG LỚP PHỦ TRỌN — BẢNG CỬA (B-T2, 25/09) ════════════════════════════════════════════
   C/C2 hỏi bốn cửa lớp phủ (sửa · xoá · mốc · thả vào) bằng những phép happy-path rời; C2b chỉ mượn hai cửa
   dùng chung với nhạc. Bảng này hỏi MỌI cửa ghi `overlays` mà người dựng chạm được — cùng khuôn C2b: mỗi hàng
   một cửa, chạy HAI vế (hàng KHOÁ · hàng MỞ = đối chứng dương), đếm bước undo.
     nguoi · khoá ⇒ KHÔNG đổi, undo +0 · mở ⇒ đổi, undo +1
     them  · món MỚI nhắm hàng khoá ⇒ sang hàng MỞ đầu tiên (`hangMoChoMon`), undo +1
     het   · mọi hàng lớp phủ khoá ⇒ TỪ CHỐI TRỌN (không lớp nào, undo +0) · mở ⇒ thêm được
     heThong · phép ĐO về file (độ dài B-roll) — vẫn ghi trên hàng khoá, không bao giờ thành bước undo
   Bàn đo 25/09 trên mã cũ: `doiThuTuOverlay` (hạng chồng) · `attachOverlayToSegment` (đổi chủ) LỌT khoá;
   `nhanBanLopDieuChinh` đẻ bản sao NGAY TRÊN hàng khoá (sinh ra đã kẹt); `addOverlay` khi mọi hàng khoá cũng thế. */
console.log('\n─── C2d · KHOÁ HÀNG LỚP PHỦ TRỌN — bảng cửa store (B-T2)');
{
  const { nudgeSelectedOverlay } = await import('../../src/cut/hooks/overlayNudge');
  const st = () => useStore.getState();
  const LOP: OverlayItem = { ...ov('ov-1'), startTime: 2, duration: 10 };
  const LOP2: OverlayItem = { ...ov('ov-9'), startTime: 4, duration: 3 };
  const DC = { x: [{ tSec: 0, giaTri: 20 }, { tSec: 4, giaTri: 80 }] };
  const CLIP = (id: string, t0: number, extra: Partial<VideoSegment> = {}): VideoSegment =>
    ({ id, startTime: t0, endTime: t0 + 5, timelineStart: t0, tag: id, isRetained: true, overlayIds: [], musicIds: [], ...extra }) as VideoSegment;
  /** `khoaHet` khoá CẢ hàng lớp phủ thứ hai — ca «hết hàng mở». */
  const canh = (khoa: boolean, extra: Record<string, unknown> = {}, khoaHet = false): void => {
    st().clearAll();
    useStore.setState({
      overlays: [{ ...LOP }], musicTracks: [], segments: [CLIP('c1', 0), CLIP('c2', 5)],
      tracks: [
        { id: TRACK_CHINH, kind: 'main' },
        { id: TRACK_LOP_PHU, kind: 'overlay', ...(khoa ? { locked: true } : {}) },
        { id: 'ov2', kind: 'overlay', ...(khoa && khoaHet ? { locked: true } : {}) },
        { id: TRACK_TIENG, kind: 'audio' },
      ],
      selectedOverlayId: null, undoStack: [], redoStack: [],
      ...extra,
    } as never);
  };
  const o = (id = 'ov-1') => st().overlays.find((x) => x.id === id);
  const K = ['startTime', 'duration', 'opacity', 'positionX', 'positionY', 'trackId', 'duongCong', 'chuyenDong', 'tiengBroll', 'text', 'name', 'sourceDurationSec'];
  const lat = (x: unknown) => (x ? Object.fromEntries(K.map((k) => [k, (x as Record<string, unknown>)[k]])) : null);
  const hangCua = (id: string) => { const x = o(id); return x ? trackCua(x, st().tracks, 'overlay') : null; };
  const lopMoi = () => st().overlays.filter((x) => x.id !== 'ov-1' && x.id !== 'ov-9');
  const ADJ: OverlayItem = { id: 'ov-1', type: 'adjust', startTime: 2, duration: 10, positionX: 50, positionY: 50, opacity: 1 } as OverlayItem;

  type Loai = 'nguoi' | 'them' | 'heThong';
  interface Cua { ten: string; loai: Loai; dung?: (khoa: boolean) => void; lam: () => void; doc: () => unknown; dich?: { khoa?: unknown; mo?: unknown } }
  const bang: Cua[] = [
    // ── thước: kéo thân · tỉa hai mép · kéo DỌC sang hàng khác (hai đầu) · hạng chồng
    { ten: 'kéo thân {startTime}', loai: 'nguoi', lam: () => st().updateOverlay('ov-1', { startTime: 5 }), doc: () => lat(o()) },
    { ten: 'tỉa phải {duration}', loai: 'nguoi', lam: () => st().updateOverlay('ov-1', { duration: 6 }), doc: () => lat(o()) },
    { ten: 'tỉa trái {startTime,duration}', loai: 'nguoi', lam: () => st().updateOverlay('ov-1', { startTime: 3, duration: 9 }), doc: () => lat(o()) },
    { ten: 'kéo DỌC rời hàng khoá (thaOverlayVaoHang → ov2)', loai: 'nguoi', lam: () => st().thaOverlayVaoHang('ov-1', 'ov2', 0), doc: () => lat(o()) },
    { ten: 'kéo DỌC VÀO hàng khoá (thaOverlayVaoHang ov2 → ov1)', loai: 'nguoi',
      dung: (khoa) => { canh(khoa); useStore.setState({ overlays: [{ ...LOP, trackId: 'ov2' }] } as never); },
      lam: () => st().thaOverlayVaoHang('ov-1', TRACK_LOP_PHU, 0), doc: () => lat(o()) },
    { ten: 'đổi hạng chồng trong hàng khoá (doiThuTuOverlay)', loai: 'nguoi',
      dung: (khoa) => { canh(khoa); useStore.setState({ overlays: [{ ...LOP }, { ...LOP2 }] } as never); },
      lam: () => st().doiThuTuOverlay('ov-1', 1), doc: () => st().overlays.map((x) => x.id) },
    // ── bảng thuộc tính / khung xem: độ mờ · ô «Hàng» · vị trí (kéo trên khung xem đi cùng cửa) · tiếng B-roll
    { ten: 'độ mờ {opacity}', loai: 'nguoi', lam: () => st().updateOverlay('ov-1', { opacity: 0.4 }), doc: () => lat(o()) },
    { ten: 'ô «Hàng» RỜI hàng khoá {trackId:ov2}', loai: 'nguoi', lam: () => st().updateOverlay('ov-1', { trackId: 'ov2' }), doc: () => lat(o()) },
    { ten: 'kéo trên khung xem {positionX,positionY} trong MỘT giao dịch', loai: 'nguoi',
      lam: () => { st().beginHistoryTransaction('Move overlay'); st().updateOverlay('ov-1', { positionX: 20, positionY: 30 }); st().endHistoryTransaction(); },
      doc: () => lat(o()) },
    { ten: 'tiếng B-roll {tiengBroll} (cửa «tắt/bật tiếng» của lớp phủ)', loai: 'nguoi',
      dung: (khoa) => { canh(khoa); useStore.setState({ overlays: [{ ...LOP, type: 'video', sourcePath: '/tmp/b.mp4', sourceInSec: 0 }] } as never); },
      lam: () => st().updateOverlay('ov-1', { tiengBroll: 0.5 }), doc: () => lat(o()) },
    { ten: 'mũi tên dịch lớp đang chọn (nudgeSelectedOverlay)', loai: 'nguoi', dung: (khoa) => canh(khoa, { selectedOverlayId: 'ov-1' }),
      lam: () => { nudgeSelectedOverlay(st(), 'ArrowRight', false); }, doc: () => lat(o()) },
    // ── mốc · kiểu nối · chuyển động mẫu
    { ten: 'datMoc x', loai: 'nguoi', lam: () => st().datMoc('ov-1', 'x', 2, 70), doc: () => lat(o()) },
    { ten: 'xoaMoc x', loai: 'nguoi', dung: (khoa) => { canh(khoa); useStore.setState({ overlays: [{ ...LOP, duongCong: DC }] } as never); },
      lam: () => st().xoaMoc('ov-1', 'x', 4), doc: () => lat(o()) },
    { ten: 'doiKieuMoc (kiểu nối)', loai: 'nguoi', dung: (khoa) => { canh(khoa); useStore.setState({ overlays: [{ ...LOP, duongCong: DC }] } as never); },
      lam: () => st().doiKieuMoc('ov-1', 'x', 2, { kieu: 'hold' }), doc: () => lat(o()) },
    { ten: 'apChuyenDong (mẫu Vào)', loai: 'nguoi', lam: () => st().apChuyenDong('ov-1', { vao: { ten: 'truot-phai', giay: 1 } }), doc: () => lat(o()) },
    // ── xoá: nút Xoá (bảng/thẻ) · phím Delete
    { ten: 'deleteOverlay (nút Xoá)', loai: 'nguoi', lam: () => st().deleteOverlay('ov-1'), doc: () => st().overlays.map((x) => x.id) },
    { ten: 'xoaVungChon (phím Delete)', loai: 'nguoi', dung: (khoa) => canh(khoa, { selectedOverlayId: 'ov-1' }),
      lam: () => st().xoaVungChon(), doc: () => st().overlays.map((x) => x.id) },
    // ── đổi chủ: huy hiệu «Chưa gắn clip» (reattach) · cửa gắn thẳng
    { ten: 'attachOverlayToSegment (gắn clip)', loai: 'nguoi', lam: () => st().attachOverlayToSegment('c2', 'ov-1'),
      doc: () => st().segments.map((s) => [s.id, s.overlayIds]) },
    // ── món MỚI: thêm · nhân bản lớp hiệu chỉnh · dán — nhắm hàng khoá ⇒ sang hàng mở
    { ten: 'addOverlay không trackId (hàng mặc định khoá)', loai: 'them',
      lam: () => st().addOverlay({ ...ov('ov-n'), startTime: 1 }), doc: () => hangCua('ov-n'), dich: { khoa: 'ov2', mo: TRACK_LOP_PHU } },
    { ten: 'nhân bản lớp hiệu chỉnh trên hàng khoá (nhanBanLopDieuChinh)', loai: 'them',
      dung: (khoa) => canh(khoa, { overlays: [{ ...ADJ }] }),
      lam: () => st().nhanBanLopDieuChinh('ov-1'), doc: () => lopMoi().map((x) => trackCua(x, st().tracks, 'overlay')),
      dich: { khoa: ['ov2'], mo: [TRACK_LOP_PHU] } },
    { ten: 'dán (danBoChep) bản chép từ hàng khoá', loai: 'them',
      dung: (khoa) => { canh(khoa, { selectedOverlayId: 'ov-1' }); st().chepVungChon(); },
      lam: () => st().danBoChep(), doc: () => lopMoi().map((x) => trackCua(x, st().tracks, 'overlay')),
      dich: { khoa: ['ov2'], mo: [TRACK_LOP_PHU] } },
    // ── hết hàng mở ⇒ từ chối trọn
    { ten: 'addOverlay khi MỌI hàng lớp phủ khoá ⇒ từ chối trọn', loai: 'nguoi', dung: (khoa) => canh(khoa, {}, true),
      lam: () => st().addOverlay({ ...ov('ov-n'), startTime: 1 }), doc: () => st().overlays.map((x) => x.id) },
    { ten: 'nhân bản lớp hiệu chỉnh khi MỌI hàng lớp phủ khoá ⇒ từ chối trọn', loai: 'nguoi',
      dung: (khoa) => canh(khoa, { overlays: [{ ...ADJ }] }, true),
      lam: () => st().nhanBanLopDieuChinh('ov-1'), doc: () => st().overlays.map((x) => x.id) },
    { ten: 'dán khi MỌI hàng lớp phủ khoá ⇒ từ chối trọn', loai: 'nguoi',
      dung: (khoa) => { canh(khoa, { selectedOverlayId: 'ov-1' }, true); st().chepVungChon(); },
      lam: () => st().danBoChep(), doc: () => st().overlays.map((x) => x.id) },
    // ── cửa HỆ THỐNG — phép đo độ dài file B-roll vẫn ghi trên hàng khoá, không thành bước undo
    { ten: 'ghiDoDaiFileBroll (đo xong độ dài file)', loai: 'heThong',
      dung: (khoa) => { canh(khoa); useStore.setState({ overlays: [{ ...LOP, type: 'video', sourcePath: '/tmp/b.mp4', sourceInSec: 0 }] } as never); },
      lam: () => st().ghiDoDaiFileBroll({ 'ov-1': 30 }), doc: () => lat(o()) },
  ];
  const MONG: Record<Loai, { khoa: [boolean, number]; mo: [boolean, number] }> = {
    nguoi: { khoa: [false, 0], mo: [true, 1] },
    them: { khoa: [true, 1], mo: [true, 1] },
    heThong: { khoa: [true, 0], mo: [true, 0] },
  };
  let lot = 0;
  for (const cua of bang) {
    const ve: string[] = [];
    let dat = true;
    for (const khoa of [true, false]) {
      (cua.dung ?? canh)(khoa);
      const truoc = JSON.stringify(cua.doc());
      const u0 = st().undoStack.length;
      let loi = '';
      try { cua.lam(); } catch (e) { loi = String(e).slice(0, 80); }
      const sau = JSON.stringify(cua.doc());
      const doi = truoc !== sau;
      const undo = st().undoStack.length - u0;
      const [doiMong, undoMong] = MONG[cua.loai][khoa ? 'khoa' : 'mo'];
      const dichMong = cua.dich?.[khoa ? 'khoa' : 'mo'];
      const ok = !loi && doi === doiMong && undo === undoMong && (dichMong === undefined || sau === JSON.stringify(dichMong));
      if (!ok) { dat = false; if (khoa && cua.loai !== 'heThong') lot += 1; }
      ve.push(`${khoa ? 'KHOÁ' : 'mở'}: ${loi || `đổi ${doi} (mong ${doiMong}) · undo +${undo} (mong +${undoMong})${dichMong === undefined ? '' : ` · ra ${sau}`}`}`);
    }
    check(`[${cua.loai}] ${cua.ten}`, dat, ve.join(' | '));
  }
  check('TÓM TẮT: không cửa người dùng nào lọt khoá hàng lớp phủ', lot === 0, `${lot} cửa lọt`);
}

/* ═══ C2e · CỬA «THÊM» TRẢ LỜI ĐƯỢC TỪ CHỐI · CỬA GẮN KHÔNG NHẬN ID MA (B-T2, rà 25/09) ═════════════════════════
   Nút «Tệp âm thanh…» (và giọng đọc AI) gọi `addMusicTrack` rồi GẮN ngay id vừa đặt vào clip dưới đầu đọc. Hết hàng tiếng
   mở thì store từ chối thêm — nhưng bản trước trả `void`, người gọi đi tiếp và `attachMusicToSegment` ghi một id KHÔNG
   TỒN TẠI vào `musicIds` (+1 bước undo «Attach music», và `segmentNeedsReencode` lật clip sang nén lại). Hai lưới: cửa
   «thêm» trả `boolean` (người gọi dừng), và cửa gắn không nhận id ma (mọi người gọi, kể cả người gọi tương lai). */
console.log('\n─── C2e · cửa «thêm» trả boolean · cửa gắn không nhận id ma (B-T2)');
{
  const st = () => useStore.getState();
  const CLIP = (id: string, t0: number): VideoSegment =>
    ({ id, startTime: t0, endTime: t0 + 5, timelineStart: t0, tag: id, isRetained: true, overlayIds: [], musicIds: [] }) as VideoSegment;
  const BED: MusicTrack = {
    id: 'bed-1', title: 'n.wav', audioUrl: 'blob:n', sourcePath: '/tmp/r05/n.wav',
    startTime: 2, duration: 10, sourceOffsetSec: 0, sourceDurationSec: 60, volume: 0.8, isMuted: false, fadeInSec: 0, fadeOutSec: 0,
  };
  const canh = (khoaHet: boolean): void => {
    st().clearAll();
    useStore.setState({
      overlays: [{ ...ov('ov-1'), startTime: 2, duration: 10 }], musicTracks: [{ ...BED }], segments: [CLIP('c1', 0), CLIP('c2', 5)],
      tracks: tracksMacDinh().map((tr) => (khoaHet && tr.kind !== 'main' ? { ...tr, locked: true } : tr)),
      undoStack: [], redoStack: [],
    } as never);
  };
  const gan = () => JSON.stringify(st().segments.map((x) => [x.id, x.overlayIds, x.musicIds]));
  const thu = (lam: () => unknown) => { const truoc = gan(); const u0 = st().undoStack.length; const tra = lam(); return { tra, doi: gan() !== truoc, undo: st().undoStack.length - u0 }; };

  canh(false);
  const maLop = thu(() => st().attachOverlayToSegment('c2', 'ov-ma'));
  canh(false);
  const thatLop = thu(() => st().attachOverlayToSegment('c2', 'ov-1'));
  check('attachOverlayToSegment: id KHÔNG có trong overlays ⇒ không gắn, undo +0 — id thật (đối chứng) ⇒ gắn, undo +1',
    !maLop.doi && maLop.undo === 0 && thatLop.doi && thatLop.undo === 1, JSON.stringify({ maLop, thatLop }));
  canh(false);
  const maNhac = thu(() => st().attachMusicToSegment('c2', 'bed-ma'));
  canh(false);
  const thatNhac = thu(() => st().attachMusicToSegment('c2', 'bed-1'));
  check('attachMusicToSegment: id KHÔNG có trong musicTracks ⇒ không gắn, undo +0 — id thật (đối chứng) ⇒ gắn, undo +1',
    !maNhac.doi && maNhac.undo === 0 && thatNhac.doi && thatNhac.undo === 1, JSON.stringify({ maNhac, thatNhac }));

  canh(true);
  const nhacHet = st().addMusicTrack({ ...BED, id: 'bed-2' });
  const coBed2Het = st().musicTracks.some((x) => x.id === 'bed-2');
  canh(false);
  const nhacMo = st().addMusicTrack({ ...BED, id: 'bed-2' });
  check('addMusicTrack trả false khi mọi hàng tiếng khoá (không dải nào) — true khi còn hàng mở (đối chứng)',
    nhacHet === false && !coBed2Het && nhacMo === true && st().musicTracks.some((x) => x.id === 'bed-2'),
    JSON.stringify({ nhacHet, coBed2Het, nhacMo }));
  canh(true);
  const lopHet = st().addOverlay({ ...ov('ov-2'), startTime: 1 });
  canh(false);
  const lopMo = st().addOverlay({ ...ov('ov-2'), startTime: 1 });
  check('addOverlay trả false khi mọi hàng lớp phủ khoá — true khi còn hàng mở (đối chứng)', lopHet === false && lopMo === true,
    JSON.stringify({ lopHet, lopMo }));

  /* CHUỖI NGƯỜI GỌI THẬT của nút «Tệp âm thanh…» (`Timeline.datFileAmThanhVaoLane`): thêm ⇒ (nếu được) gắn. Bản cũ gắn
     bất kể — đọc `musicIds` sau chuỗi, không đọc lời hứa của từng hàm. */
  const chuoi = (khoaHet: boolean) => {
    canh(khoaHet);
    const v0 = st().undoStack.length;
    st().addMusicTrack({ ...BED, id: 'bed-3' });
    st().attachMusicToSegment('c1', 'bed-3'); // người gọi KHÔNG đọc boolean — lưới thứ hai phải tự đứng
    return { musicIds: st().segments[0].musicIds, undo: st().undoStack.length - v0 };
  };
  const chuoiHet = chuoi(true);
  const chuoiMo = chuoi(false);
  check('chuỗi «thêm rồi gắn»: hết hàng tiếng mở ⇒ musicIds KHÔNG có id ma, undo +0 — còn hàng mở (đối chứng) ⇒ gắn bed-3, undo +2',
    JSON.stringify(chuoiHet.musicIds) === '[]' && chuoiHet.undo === 0 && JSON.stringify(chuoiMo.musicIds) === '["bed-3"]' && chuoiMo.undo === 2,
    JSON.stringify({ chuoiHet, chuoiMo }));
}

console.log('\n─── C3 · KÉO MÉP TRÁI: MỐC VÀ MÉP ĐỌC ĐI THEO');
{
  useStore.getState().clearAll();
  const bro: OverlayItem = {
    id: 'v1', type: 'video', sourcePath: '/tmp/b.mp4', startTime: 10, duration: 8,
    positionX: 50, positionY: 50, opacity: 1, sourceInSec: 0,
    duongCong: { x: [{ tSec: 0, giaTri: 0 }, { tSec: 8, giaTri: 100 }] },
  };
  useStore.setState({ overlays: [bro] } as never);
  const xTai = (giayThuoc: number) => {
    const o = useStore.getState().overlays[0];
    return giaTriTai(chuanHoa(o.duongCong!.x!), giayThuoc - o.startTime, o.positionX);
  };
  const docTai = (giayThuoc: number) => {
    const o = useStore.getState().overlays[0];
    return (o.sourceInSec ?? 0) + (giayThuoc - o.startTime);
  };
  const xTruoc = xTai(14);
  const docTruoc = docTai(14);
  check('tiền đề: tại giây 14 trên thước, x = 50 và B-roll đọc từ giây 4 của file',
    xTruoc === 50 && docTruoc === 4, `${xTruoc} · ${docTruoc}`);

  // Đúng cặp mà `handleTrimLeft` gửi: dời startTime +2, duration −2 (mép phải đứng yên).
  useStore.getState().updateOverlay('v1', { startTime: 12, duration: 6 });
  check(`kéo mép trái 2 s ⇒ giây 14 VẪN x = 50 (trước khi sửa: 25) và VẪN đọc giây 4 (trước: 2)`,
    Math.abs(xTai(14) - 50) < 0.01 && Math.abs(docTai(14) - 4) < 0.01,
    `${xTai(14)} · ${docTai(14)}`);
  check('mép đọc B-roll cộng đúng quãng bị tỉa', useStore.getState().overlays[0].sourceInSec === 2,
    String(useStore.getState().overlays[0].sourceInSec));

  // ĐỐI CHỨNG NGHỊCH: KÉO CẢ LỚP (chỉ đổi startTime) thì mốc KHÔNG được dời.
  useStore.getState().clearAll();
  useStore.setState({ overlays: [{ ...bro }] } as never);
  useStore.getState().updateOverlay('v1', { startTime: 12 });
  check('kéo CẢ lớp (chỉ đổi startTime) ⇒ mốc KHÔNG dời, mép đọc KHÔNG đổi — cả đường đi theo lớp',
    useStore.getState().overlays[0].sourceInSec === 0 &&
      (useStore.getState().overlays[0].duongCong?.x ?? [])[1]?.tSec === 8);
  // Và tỉa mép PHẢI (chỉ đổi duration) cũng không dời gốc.
  useStore.getState().updateOverlay('v1', { duration: 5 });
  check('tỉa mép PHẢI (chỉ đổi duration) ⇒ gốc mốc không dời',
    (useStore.getState().overlays[0].duongCong?.x ?? [])[0]?.tSec === 0);
}

console.log('\n─── C4 · ẨN / CÂM PHẢI ĐI HẾT BA CỬA (nợ 2, 11/09 tối)');
{
  const tracks: Track[] = [
    { id: TRACK_CHINH, kind: 'main' },
    { id: 'an', kind: 'overlay', hidden: true },
    { id: TRACK_LOP_PHU, kind: 'overlay' },
    { id: 'cam', kind: 'audio', muted: true },
    { id: TRACK_TIENG, kind: 'audio' },
  ];
  const ovAn = { ...ov('hidden1', 'an'), type: 'image' as const, sourcePath: '/tmp/a.png' };
  const ovHien = { ...ov('hien1'), type: 'image' as const, sourcePath: '/tmp/b.png' };
  const bedCam = { id: 'm-cam', title: 'x', startTime: 0, duration: 4, volume: 1, sourcePath: '/tmp/c.m4a', trackId: 'cam' } as MusicTrack;
  const bedNghe = { id: 'm-nghe', title: 'y', startTime: 0, duration: 4, volume: 1, sourcePath: '/tmp/d.m4a' } as MusicTrack;

  // ① Hàm lọc: đúng món, và GIỮ NGUYÊN THAM CHIẾU khi không ai ẩn.
  const hai = [ovAn, ovHien];
  check('lopPhuHienThi bỏ đúng lớp của hàng ẨN', lopPhuHienThi(hai, tracks).map((o) => o.id).join(',') === 'hien1',
    lopPhuHienThi(hai, tracks).map((o) => o.id).join(','));
  check('nhacNgheDuoc bỏ đúng dải của hàng CÂM', nhacNgheDuoc([bedCam, bedNghe], tracks).map((m) => m.id).join(',') === 'm-nghe');
  check('KHÔNG hàng nào ẩn ⇒ trả CHÍNH tham chiếu cũ (không thì thước vẽ lại và đĩa bị ghi cho một thay đổi không có thật)',
    lopPhuHienThi(hai, tracksMacDinh()) === hai && nhacNgheDuoc([bedCam, bedNghe], tracksMacDinh())[0] === bedCam);

  // ② ĐƯỜNG XUẤT: lớp của hàng ẩn không được nung.
  const seg = clip(0);
  const thuVien = (ovs: OverlayItem[], ms: MusicTrack[]) =>
    ({ overlays: ovs, musicTracks: ms, attachedOverlayIds: new Set(ovs.map((o) => o.id)), attachedMusicIds: new Set(ms.map((m) => m.id)) });
  const daLoc = resolveClipAddIns(seg, thuVien(lopPhuHienThi(hai, tracks), nhacNgheDuoc([bedCam, bedNghe], tracks)));
  const chuaLoc = resolveClipAddIns(seg, thuVien(hai, [bedCam, bedNghe]));
  check('đường xuất: lọc rồi ⇒ 1 ảnh + 1 nhạc; chưa lọc ⇒ 2 + 2 (đối chứng dương)',
    (daLoc.addIns?.images?.length ?? 0) === 1 && (daLoc.addIns?.music?.length ?? 0) === 1 &&
      (chuaLoc.addIns?.images?.length ?? 0) === 2 && (chuaLoc.addIns?.music?.length ?? 0) === 2,
    `${daLoc.addIns?.images?.length}/${daLoc.addIns?.music?.length} vs ${chuaLoc.addIns?.images?.length}/${chuaLoc.addIns?.music?.length}`);

  // ③ CON DẤU: ẩn một hàng phải làm clip STALE — file ra đã khác.
  const gan = { overlays: new Set(['hidden1', 'hien1']), music: new Set<string>() };
  const dauHien = addInsDigestOf(seg, gan, hai, []).overlays;
  const dauAn = addInsDigestOf(seg, gan, lopPhuHienThi(hai, tracks), []).overlays;
  check('con dấu ĐỔI khi một hàng bị ẩn (clip phải cắt lại — file ra đã khác)', dauHien !== dauAn);

  // ④ CỬA GHI VÀ CỬA ĐỌC PHẢI CÙNG LỌC — quét mã, vì quên một cửa là stale VĨNH VIỄN.
  const nguon = (f: string) => readFileSync(new URL('../../src/cut/' + f, import.meta.url), 'utf8');
  for (const f of ['components/PipelineBar.tsx', 'components/BangTomTatDuAn.tsx', 'components/BulkRenderModal.tsx']) {
    const t = nguon(f);
    const soGoi = (t.match(/pendingSegments\(/g) ?? []).length;
    const soLoc = (t.match(/lopPhuHienThi\(/g) ?? []).length;
    check(`${f}: MỌI lời gọi pendingSegments đều lọc (ghi đã lọc + đọc chưa lọc = stale vĩnh viễn)`,
      soGoi === 0 || soLoc >= soGoi, `${soGoi} gọi · ${soLoc} lọc`);
  }
  check('thư viện lô của BulkRenderModal lọc ngay tại chỗ dựng',
    /overlays: lopPhuHienThi\(overlays, tracks\)/.test(nguon('components/BulkRenderModal.tsx')));
  const vp = nguon('components/VideoPlayer.tsx');
  check('khung xem trước: vòng vẽ ăn danh sách ĐÃ LỌC, và tiếng bed hỏi `trackCam`',
    /overlaysRef = useRef\(lopHienThi\)/.test(vp) && /trackCam\(tracksRef\.current/.test(vp));

  // ⑤ CÁI TICK CONFIRM phải rơi khi ẩn một hàng.
  useStore.getState().clearAll();
  /* Clip PHẢI GẮN hai lớp phủ ấy: `exportSignature` nhúng con dấu add-in theo LUẬT GIAO NHAU,
     nên một clip không gắn gì thì ẩn hay không ẩn đều cho cùng chữ ký — và phép dưới sẽ xanh
     giả vì fixture, không vì mã. */
  useStore.setState({
    tracks,
    overlays: hai,
    musicTracks: [],
    segments: [{ ...clip(0), overlayIds: ['hidden1', 'hien1'] }],
    cutConfirmed: true,
    cutCompletedAt: null,
  } as never);
  useStore.getState().datCongTacTrack(TRACK_LOP_PHU, { hidden: true });
  check('ẩn một hàng SAU khi đã CONFIRM ⇒ tick RƠI (chữ ký lô đã khác)',
    useStore.getState().cutConfirmed === false, String(useStore.getState().cutConfirmed));

  // ⑥ Công tắc chỉ mọc đúng họ.
  useStore.getState().datCongTacTrack(TRACK_CHINH, { hidden: true });
  check('KHÔNG ẩn được hàng CHÍNH («ẩn dòng clip nền» là câu không có nghĩa — bỏ tick KEEP mới là thứ ấy)',
    useStore.getState().tracks.find((t) => t.id === TRACK_CHINH)?.hidden !== true);
  useStore.getState().datCongTacTrack(TRACK_TIENG, { hidden: true });
  check('KHÔNG ẩn được hàng TIẾNG (nó có `muted` của riêng nó)',
    useStore.getState().tracks.find((t) => t.id === TRACK_TIENG)?.hidden !== true);
}

console.log('\n─── C5 · LƯỚI HÀNG VÀ PHÉP THẢ (nợ 1 — mũi B6, 11/09 tối)');
{
  const t3: Track[] = [
    { id: TRACK_CHINH, kind: 'main' },
    { id: 'tren', kind: 'overlay' },
    { id: 'giua', kind: 'overlay' },
    { id: 'duoi', kind: 'overlay' },
    { id: TRACK_TIENG, kind: 'audio' },
  ];
  // Mảng đã sắp theo hàng: lớp của hàng DƯỚI đứng TRƯỚC.
  const ovs = [ov('d1', 'duoi'), ov('t1', 'tren'), ov('t2', 'tren')];

  // ① MỘT hàng ⇒ công thức CŨ, từng số một (cửa giữ cho mọi dự án và mọi cổng đang có).
  const cu = xepHangOverlay([ov('a'), ov('b'), ov('c')], tracksMacDinh());
  check('MỘT hàng ⇒ hàng = n−1−i, y hệt trước mũi này (a↦2, b↦1, c↦0) và soHang = 3',
    cu.hangCua.get('a') === 2 && cu.hangCua.get('b') === 1 && cu.hangCua.get('c') === 0 && cu.soHang === 3);
  check('KHÔNG lớp nào, MỘT hàng ⇒ soHang = 1 (thước thu về dải nhãn như cũ)',
    xepHangOverlay([], tracksMacDinh()).soHang === 1);

  // ② NHIỀU hàng: hàng RỖNG vẫn chiếm một dòng — không thì không có chỗ nào để thả vào.
  const xep = xepHangOverlay(ovs, t3);
  check('ba hàng (2 lớp + 0 lớp + 1 lớp) ⇒ 4 dòng: hàng rỗng vẫn chiếm một dòng',
    xep.soHang === 4, String(xep.soHang));
  check('lưới hàng ánh xạ đúng track: dòng 0,1 = tren · dòng 2 = giua (rỗng) · dòng 3 = duoi',
    xep.trackCuaHang.join(',') === 'tren,tren,giua,duoi', xep.trackCuaHang.join(','));
  check('trong một hàng, lớp CUỐI mảng là lớp TRÊN CÙNG — cùng chiều với công thức một-hàng',
    xep.hangCua.get('t2') === 0 && xep.hangCua.get('t1') === 1 && xep.hangCua.get('d1') === 3,
    `t2=${xep.hangCua.get('t2')} t1=${xep.hangCua.get('t1')} d1=${xep.hangCua.get('d1')}`);

  // ③ Phép ĐẢO: thả vào dòng nào thì ra hàng nào, và chỉ số nào.
  check('thả vào dòng 2 (hàng RỖNG) ⇒ đúng hàng «giua»', thaTheoHang(2, ovs, t3, xep.trackCuaHang).trackId === 'giua');
  check('thả vào dòng 0 ⇒ hàng «tren», và chỉ số là ĐIỂM TRÊN CÙNG của khối ấy',
    thaTheoHang(0, ovs, t3, xep.trackCuaHang).trackId === 'tren' && thaTheoHang(0, ovs, t3, xep.trackCuaHang).chiSo === 3,
    JSON.stringify(thaTheoHang(0, ovs, t3, xep.trackCuaHang)));
  check('thả vào dòng 3 ⇒ hàng «duoi»', thaTheoHang(3, ovs, t3, xep.trackCuaHang).trackId === 'duoi');
  check('thả RA NGOÀI lưới bị kẹp về hai đầu, không rơi khỏi mảng',
    thaTheoHang(-9, ovs, t3, xep.trackCuaHang).trackId === 'tren' && thaTheoHang(99, ovs, t3, xep.trackCuaHang).trackId === 'duoi');

  // ④ Qua CỬA STORE: cú thả thật sự đổi hàng, và đúng MỘT bước undo.
  useStore.getState().clearAll();
  useStore.setState({ tracks: t3, overlays: ovs } as never);
  const lichSu = useStore.getState().undoStack.length;
  useStore.getState().thaOverlayVaoHang('d1', 'giua', 2);
  check('thaOverlayVaoHang: lớp SANG hàng khác thật', useStore.getState().overlays.find((o) => o.id === 'd1')!.trackId === 'giua',
    String(useStore.getState().overlays.find((o) => o.id === 'd1')!.trackId));
  check('…và bất biến z-order vẫn đúng sau cú thả (lớp hàng dưới đứng trước)',
    useStore.getState().overlays.map((o) => o.id).join(',') === 'd1,t1,t2', useStore.getState().overlays.map((o) => o.id).join(','));
  check('một cú thả = ĐÚNG MỘT bước undo', useStore.getState().undoStack.length === lichSu + 1);
  useStore.getState().undo();
  check('⌘Z trả lớp về hàng cũ', useStore.getState().overlays.find((o) => o.id === 'd1')!.trackId === 'duoi');

  // ⑤ Khoá chặn CẢ HAI ĐẦU của cú thả.
  useStore.setState({ tracks: [...t3.slice(0, 2), { id: 'giua', kind: 'overlay', locked: true }, ...t3.slice(3)] } as never);
  useStore.getState().thaOverlayVaoHang('d1', 'giua', 2);
  check('KHÔNG thả được vào hàng ĐÍCH đang khoá', useStore.getState().overlays.find((o) => o.id === 'd1')!.trackId === 'duoi');
  useStore.setState({ tracks: [...t3.slice(0, 3), { id: 'duoi', kind: 'overlay', locked: true }, ...t3.slice(4)] } as never);
  useStore.getState().thaOverlayVaoHang('d1', 'giua', 2);
  check('KHÔNG kéo được lớp của hàng NGUỒN đang khoá', useStore.getState().overlays.find((o) => o.id === 'd1')!.trackId === 'duoi');
}

console.log('\n─── D · UNDO + TỰ LƯU: ba cửa của một mảng cấp cao');
{
  useStore.getState().clearAll();
  const truoc = useStore.getState().tracks.length;
  useStore.getState().themTrack('overlay');
  check('themTrack ⇒ một hàng nữa', useStore.getState().tracks.length === truoc + 1);
  useStore.getState().undo();
  check('⌘Z trả HÀNG về — `tracks` nằm trong HistoryEntry và trong snapshotOf',
    useStore.getState().tracks.length === truoc, String(useStore.getState().tracks.length));
  useStore.getState().redo();
  check('⌘⇧Z lấy lại', useStore.getState().tracks.length === truoc + 1);

  const idMoi = useStore.getState().tracks.find((t) => t.kind === 'overlay' && t.id !== TRACK_LOP_PHU)!.id;
  useStore.getState().doiTenTrack(idMoi, 'B-roll');
  check('đổi tên vào store', useStore.getState().tracks.find((t) => t.id === idMoi)!.name === 'B-roll');
  const lichSu = useStore.getState().undoStack.length;
  useStore.getState().doiTenTrack(idMoi, 'B-roll');
  check('đổi tên thành CHÍNH nó ⇒ KHÔNG một bước undo rỗng nào', useStore.getState().undoStack.length === lichSu);
  useStore.getState().datCongTacTrack(idMoi, { hidden: true });
  check('công tắc ẩn vào store', useStore.getState().tracks.find((t) => t.id === idMoi)!.hidden === true);

  const nguonTuLuu = readFileSync(new URL('../../src/cut/services/sessionAutosave.ts', import.meta.url), 'utf8');
  check('`tracks` NẰM TRONG cửa tự lưu — thiếu là sắp lại cả thước rồi tắt app là mất',
    /state\.tracks !== previous\.tracks/.test(nguonTuLuu));
}

console.log('\n─── E · LƯU-MỞ');
{
  useStore.getState().clearAll();
  useStore.setState({
    tracks: [{ id: TRACK_CHINH, kind: 'main' }, { id: 'tren', kind: 'overlay', name: 'Chữ', locked: true }, { id: 'duoi', kind: 'overlay' }, { id: TRACK_TIENG, kind: 'audio' }],
    overlays: [ov('b', 'duoi'), ov('a', 'tren')],
  } as never);
  const doc = parseProjectDocument(JSON.stringify(buildProjectDocument(useStore.getState())));
  check('bốn hàng sống qua một vòng lưu-mở, đủ tên và công tắc',
    doc.tracks.length === 4 && doc.tracks.find((t) => t.id === 'tren')?.name === 'Chữ' && doc.tracks.find((t) => t.id === 'tren')?.locked === true,
    JSON.stringify(doc.tracks));
  check('`trackId` của lớp phủ sống qua vòng ấy', doc.overlays.map((o) => o.trackId).join(',') === 'duoi,tren');

  // FILE CŨ: không có trường `tracks` nào cả.
  const cu = JSON.parse(JSON.stringify(buildProjectDocument(useStore.getState())));
  delete cu.tracks;
  cu.overlays = [{ ...ov('p'), trackId: undefined }, { ...ov('q'), trackId: undefined }];
  const mo = parseProjectDocument(JSON.stringify(cu));
  check('file CŨ (không có `tracks`) ⇒ ba hàng mặc định', mo.tracks.length === 3 && mo.tracks[0].kind === 'main', JSON.stringify(mo.tracks.map((t) => t.id)));
  check('…và thứ tự `overlays` KHÔNG đổi một phần tử', mo.overlays.map((o) => o.id).join(',') === 'p,q', mo.overlays.map((o) => o.id).join(','));

  const bay = JSON.parse(JSON.stringify(buildProjectDocument(useStore.getState())));
  bay.tracks = [{ id: 'x', kind: 'ngoaihanhtinh' }, { id: 'y', kind: 'overlay' }, { id: 'y', kind: 'overlay' }, { kind: 'audio' }];
  const daDon = parseProjectDocument(JSON.stringify(bay));
  check('file sửa tay: `kind` lạ bị bỏ, id TRÙNG bị bỏ, phần tử thiếu id bị bỏ — KHÔNG ném',
    daDon.tracks.filter((t) => t.id === 'y').length === 1 && !daDon.tracks.some((t) => t.id === 'x'), JSON.stringify(daDon.tracks));
  check('…và mỗi họ vẫn còn ít nhất một hàng (main dựng lại, tiếng dựng lại)',
    daDon.tracks.some((t) => t.kind === 'main') && daDon.tracks.some((t) => t.kind === 'audio') && daDon.tracks[0].kind === 'main',
    JSON.stringify(daDon.tracks.map((t) => t.kind)));
}

console.log('\n─── F · HÀNG KHÔNG ĐẺ RA FILE (§8.2 — và đối chứng NGHỊCH)');
{
  const muoi = Array.from({ length: 10 }, (_, i) => clip(i));
  /* `_tracks` KHÔNG được truyền vào `buildExportPlan`, và đó là CHÍNH ĐIỀU phép này khẳng định:
     danh sách hàng không phải một đầu vào của kế hoạch xuất. Nhận nó rồi bỏ đi là cách viết ra
     điều ấy bằng mã, thay vì bằng một câu chú thích ai cũng có thể sửa. */
  const soFile = (_tracks: Track[], overlays: OverlayItem[], music: MusicTrack[] = []) =>
    buildExportPlan({ segments: muoi, settings, sourceName: 'src.mp4', addIns: { overlays, musicTracks: music }, sourceDurationSec: 200 }).items.length;
  let tracks = tracksMacDinh();
  for (let i = 0; i < 5; i += 1) tracks = themTrack(tracks, 'overlay');
  for (let i = 0; i < 3; i += 1) tracks = themTrack(tracks, 'audio');
  check('10 clip + 8 hàng nữa (tổng 11 hàng) ⇒ VẪN 10 file', soFile(tracks, []) === 10, String(soFile(tracks, [])));
  const nhieuLop = tracks.filter((t) => t.kind === 'overlay').map((t, i) => ov(`o${i}`, t.id));
  check('…và 6 lớp phủ rải trên 6 hàng khác nhau ⇒ VẪN 10 file', soFile(tracks, nhieuLop) === 10, String(soFile(tracks, nhieuLop)));
  check('ĐỐI CHỨNG NGHỊCH: thêm một segment thứ 11 ⇒ 11 file (phép trên không tự đếm một số nó đặt ra)',
    buildExportPlan({ segments: [...muoi, clip(10)], settings, sourceName: 'src.mp4', addIns: { overlays: [], musicTracks: [] }, sourceDurationSec: 200 }).items.length === 11);
}

/* ═══ C2c · KHOÁ HÀNG TIẾNG — PHẦN GIAO DIỆN (R05, 24/09) ═════════════════════════════════════════════
   `<Timeline>` + `<BangNhac>` THẬT trên jsdom (khuôn §E của `verify-duong-am-luong.ts`), chuỗi chuột thật. Bàn đo
   24/09 trên mã cũ: hàng khoá vẫn có 4 cột tỉa + 2 tay fade, kéo thân dải +3 s ĂN (undo +1), không dấu khoá; kéo
   thân LỚP PHỦ trên hàng khoá không đổi gì mà vẫn để lại bước «Edit» và xoá sạch redo. Mỗi phép chạy hàng KHOÁ
   và hàng MỞ (đối chứng dương) trong CÙNG một phép. Đặt cuối file vì cần môi trường DOM. */
console.log('\n─── C2c · KHOÁ HÀNG TIẾNG — giao diện: không mở cử chỉ, dấu khoá, menu/bảng tắt, không bước undo rỗng');
{
  const { moMoiTruong, keoTha, chuotPhai } = await import('./dom-that');
  const { win } = moMoiTruong();
  const g = globalThis as Record<string, unknown>;
  g.IS_REACT_ACT_ENVIRONMENT = false;
  win.HTMLMediaElement.prototype.pause = () => {};
  win.HTMLMediaElement.prototype.load = () => {};
  g.HTMLMediaElement = win.HTMLMediaElement;
  win.Element.prototype.scrollTo = function scrollTo() {};
  win.requestAnimationFrame = (cb: (t: number) => void) => setTimeout(() => cb(Date.now()), 0);
  win.cancelAnimationFrame = (id: ReturnType<typeof setTimeout>) => clearTimeout(id);
  g.requestAnimationFrame = win.requestAnimationFrame;
  g.cancelAnimationFrame = win.cancelAnimationFrame;
  Object.defineProperty(win.HTMLElement.prototype, 'clientWidth', { get: () => 1400, configurable: true });
  Object.defineProperty(win.HTMLElement.prototype, 'clientHeight', { get: () => 240, configurable: true });
  const React = await import('react');
  const { createRoot } = await import('react-dom/client');
  const { Timeline } = await import('../../src/cut/components/Timeline/Timeline');
  const { BangNhac } = await import('../../src/cut/components/BangNhac');
  const st = () => useStore.getState();
  const tick = () => new Promise((r) => setTimeout(r, 0));
  const nhip = async () => { await tick(); await tick(); };
  const BED: MusicTrack = {
    id: 'bed-1', title: 'n.wav', audioUrl: 'blob:n', sourcePath: '/tmp/r05/n.wav',
    startTime: 2, duration: 10, sourceOffsetSec: 0, sourceDurationSec: 60, volume: 0.8, isMuted: false,
    fadeInSec: 0, fadeOutSec: 0,
  };
  const LOP: OverlayItem = { ...ov('ov-1'), startTime: 2, duration: 10 };
  const clipNen = { id: 'c0', tag: 'C0', startTime: 0, endTime: 20, timelineStart: 0, isRetained: true, overlayIds: [], musicIds: [], isSource: false };
  const host = win.document.createElement('div');
  win.document.body.appendChild(host);
  const root = createRoot(host);
  root.render(React.createElement(React.StrictMode, null, React.createElement(Timeline), React.createElement(BangNhac)));
  for (let i = 0; i < 200 && host.querySelectorAll('*').length < 20; i += 1) await tick();

  const dung = async (khoa: boolean): Promise<void> => {
    st().clearAll();
    st().setSourceRef({ path: '/tmp/r05/v.mp4', name: 'v.mp4', sizeBytes: 1 } as never);
    st().setProbe({ durationSec: 20, startTimeSec: 0, sizeBytes: 1, formatName: 'mov,mp4', bitrateBps: 0, streams: [] } as never);
    useStore.setState({
      segments: [{ ...clipNen, sourceId: st().sources[0].id }] as never,
      musicTracks: [{ ...BED }], overlays: [{ ...LOP }],
      tracks: tracksMacDinh().map((tr) => (khoa && (tr.id === TRACK_TIENG || tr.id === TRACK_LOP_PHU) ? { ...tr, locked: true } : tr)),
      selectedMusicTrackId: null, selectedOverlayId: null, undoStack: [], redoStack: [],
    } as never);
    await nhip();
    for (let i = 0; i < 4 && st().timelineZoom !== 100; i += 1) { st().setTimelineZoom(100); await nhip(); }
  };
  const khoi = () => host.querySelector('[data-music-id="bed-1"]') as HTMLElement | null;
  const nhac = () => st().musicTracks.find((x) => x.id === 'bed-1');
  /** Gieo MỘT bước redo có thật, để đo cú kéo bị chặn có xoá nó không. */
  const gieoRedo = async () => { st().pushHistory('seed'); st().undo(); await nhip(); };
  type Do = Record<string, unknown>;
  const haiVe = async (lam: (khoa: boolean) => Promise<Do>): Promise<{ khoa: Do; mo: Do }> => ({ khoa: await lam(true), mo: await lam(false) });

  // U1 · DOM: tay nắm tỉa/fade, dấu khoá, cái loa
  const u1 = await haiVe(async (khoa) => {
    await dung(khoa);
    const k = khoi();
    return {
      tia: k?.querySelectorAll('.cursor-ew-resize').length ?? -1,
      fade: k?.querySelectorAll('[data-fade-handle]').length ?? -1,
      dau: !!k?.querySelector('[data-khoa-hang]') && k?.getAttribute('data-music-khoa') === '1',
      loaTat: (k?.querySelector('[data-audio-cam]') as HTMLButtonElement | null)?.disabled ?? null,
    };
  });
  check('U1 · hàng KHOÁ: không cột tỉa, không tay fade, CÓ ổ khoá, loa tắt — hàng mở: đủ tay nắm, không ổ khoá',
    u1.khoa.tia === 0 && u1.khoa.fade === 0 && u1.khoa.dau === true && u1.khoa.loaTat === true
      && (u1.mo.tia as number) > 0 && (u1.mo.fade as number) > 0 && u1.mo.dau === false && u1.mo.loaTat === false,
    JSON.stringify(u1));

  // U2 · kéo thân dải +3 s, có sẵn một bước redo
  const u2 = await haiVe(async (khoa) => {
    await dung(khoa);
    await gieoRedo();
    const k = khoi()!;
    const pxs = parseFloat(k.style.width) / BED.duration;
    const u0 = st().undoStack.length;
    keoTha(win, k.querySelector('[data-audio-bangsong]') ?? k, 200, 200 + 3 * pxs, 4, 20);
    await nhip();
    return { start: nhac()?.startTime, undo: st().undoStack.length - u0, redo: st().redoStack.length };
  });
  check('U2 · kéo thân dải: hàng KHOÁ ⇒ đứng yên, undo +0, redo GIỮ — hàng mở ⇒ dời 3 s, undo +1',
    u2.khoa.start === BED.startTime && u2.khoa.undo === 0 && u2.khoa.redo === 1
      && Math.abs((u2.mo.start as number) - (BED.startTime + 3)) < 0.1 && u2.mo.undo === 1,
    JSON.stringify(u2));

  // U3 · menu chuột phải: dòng Xoá + hai ô fade TẮT trên hàng khoá; bấm Xoá không ăn
  const u3 = await haiVe(async (khoa) => {
    await dung(khoa);
    chuotPhai(win, khoi()!);
    await nhip();
    const xoa = win.document.querySelector('[data-nhac-menu-xoa]') as HTMLButtonElement | null;
    const fade = [...win.document.querySelectorAll('[data-nhac-fade-menu]')] as HTMLSelectElement[];
    const ra = { coMenu: !!xoa, xoaTat: xoa?.disabled ?? null, fadeTat: fade.length === 2 && fade.every((f) => f.disabled) };
    const u0 = st().undoStack.length;
    if (khoa && xoa) xoa.click();
    await nhip();
    win.document.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await nhip();
    return { ...ra, conDai: !!nhac(), undo: st().undoStack.length - u0 };
  });
  check('U3 · menu khối: hàng KHOÁ ⇒ Xoá + hai ô fade TẮT, bấm Xoá không ăn (dải còn, undo +0) — hàng mở ⇒ bật',
    u3.khoa.coMenu === true && u3.khoa.xoaTat === true && u3.khoa.fadeTat === true && u3.khoa.conDai === true && u3.khoa.undo === 0
      && u3.mo.coMenu === true && u3.mo.xoaTat === false && u3.mo.fadeTat === false,
    JSON.stringify(u3));

  // U4 · bảng Nhạc (cột phải) của dải đang chọn: cả bảng tắt bằng MỘT fieldset, có lời nhắc
  const u4 = await haiVe(async (khoa) => {
    await dung(khoa);
    st().setSelectedMusicTrackId('bed-1');
    await nhip();
    /* Chọn fieldset bằng dấu THƯỜNG TRỰC `data-nhac-fieldset` (B-T2, 25/09). Bản trước chọn `fieldset[data-nhac-khoa]` —
       dấu ấy chỉ có mặt LÚC khoá, nên vế «mở ⇒ bật» đọc `!!null && …` = false và XANH mà không nhìn thấy fieldset nào. */
    const fs = win.document.querySelector('fieldset[data-nhac-fieldset]') as HTMLFieldSetElement | null;
    const nutXoa = win.document.querySelector('button[data-nhac-xoa]') as HTMLButtonElement | null;
    return { coFs: !!fs, fieldsetTat: fs ? fs.disabled : null, nutXoaTat: nutXoa ? nutXoa.matches(':disabled') : null };
  });
  check('U4 · bảng Nhạc: hàng KHOÁ ⇒ fieldset tắt, nút Xoá :disabled — hàng mở ⇒ fieldset CÓ MẶT và bật',
    u4.khoa.fieldsetTat === true && u4.khoa.nutXoaTat === true && u4.mo.coFs === true && u4.mo.fieldsetTat === false && u4.mo.nutXoaTat === false,
    JSON.stringify(u4));

  // U5 · cú kéo trên lớp phủ hàng khoá KHÔNG để lại bước rỗng. Từ B-T2 (25/09) thẻ lớp phủ không mở cử chỉ nữa (U6);
  //      lưới cuối «giao dịch không đổi gì ⇒ không bước» ở `endHistoryTransaction` vẫn được C2d hỏi thẳng (khung xem).
  const u5 = await haiVe(async (khoa) => {
    await dung(khoa);
    await gieoRedo();
    const l = host.querySelector('[data-overlay-id="ov-1"]') as HTMLElement | null;
    const pxs = l ? parseFloat(l.style.width) / LOP.duration : 10;
    const u0 = st().undoStack.length;
    if (l) keoTha(win, l, 200, 200 + 3 * pxs, 4, 20);
    await nhip();
    return { coThe: !!l, start: st().overlays.find((o) => o.id === 'ov-1')?.startTime, undo: st().undoStack.length - u0, redo: st().redoStack.length };
  });
  check('U5 · kéo lớp phủ: hàng KHOÁ ⇒ đứng yên, undo +0, redo GIỮ (không bước «Edit» rỗng) — hàng mở ⇒ dời, undo +1',
    u5.khoa.coThe === true && u5.khoa.start === LOP.startTime && u5.khoa.undo === 0 && u5.khoa.redo === 1
      && (u5.mo.start as number) > LOP.startTime && u5.mo.undo === 1,
    JSON.stringify(u5));

  /* ═══ U6–U12 · HÀNG LỚP PHỦ KHOÁ — PHẦN GIAO DIỆN (B-T2, 25/09) ════════════════════════════════════════════
     Nợ R05: «`OverlayClip` vẫn vẽ tay nắm và mở cử chỉ trên hàng khoá, không có biểu tượng khoá». Bàn đo 25/09 trên mã
     cũ: thẻ lớp phủ hàng khoá còn 2 cột tỉa + nút Xoá + con trỏ nắm, không ổ khoá; bảng Lớp phủ không tắt ô nào. */
  const lopEl = () => host.querySelector('[data-overlay-id="ov-1"]') as HTMLElement | null;
  const lopSt = () => st().overlays.find((o) => o.id === 'ov-1');
  /** Kéo DỌC bằng chuỗi pointer thật (keoTha chỉ kéo ngang) — move/up bắn vào chính phần tử (listener ở đó). */
  const keoDoc = (el: Element, dy: number): void => {
    const P = (loai: string, y: number, nut: number) => new win.PointerEvent(loai, { bubbles: true, cancelable: true, pointerId: 1, clientX: 50, clientY: y, buttons: nut, button: 0 });
    el.dispatchEvent(P('pointerdown', 20, 1));
    for (let i = 1; i <= 4; i += 1) el.dispatchEvent(P('pointermove', 20 + (dy * i) / 4, 1));
    el.dispatchEvent(P('pointerup', 20 + dy, 0));
  };

  // U6 · DOM thẻ lớp phủ
  const u6 = await haiVe(async (khoa) => {
    await dung(khoa);
    const l = lopEl();
    return {
      tia: l?.querySelectorAll('.cursor-ew-resize').length ?? -1,
      dau: !!l?.querySelector('[data-khoa-hang]') && l?.getAttribute('data-overlay-khoa') === '1',
      nut: l?.querySelectorAll('[data-overlay-xoa]').length ?? -1,
      nam: !!l?.className.includes('cursor-grab'),
    };
  });
  check('U6 · thẻ lớp phủ hàng KHOÁ: không cột tỉa, có ổ khoá, không nút Xoá, không con trỏ nắm — hàng mở: 2 cột tỉa, nút Xoá, con trỏ nắm',
    u6.khoa.tia === 0 && u6.khoa.dau === true && u6.khoa.nut === 0 && u6.khoa.nam === false
      && u6.mo.tia === 2 && u6.mo.dau === false && (u6.mo.nut as number) >= 1 && u6.mo.nam === true,
    JSON.stringify(u6));

  // U7 · kéo DỌC sang hàng lớp phủ khác (đổi hàng + hạng chồng trong một cử chỉ)
  const u7 = await haiVe(async (khoa) => {
    await dung(khoa);
    const tr: Track[] = [{ id: TRACK_CHINH, kind: 'main' }, { id: TRACK_LOP_PHU, kind: 'overlay', ...(khoa ? { locked: true } : {}) }, { id: 'ov2', kind: 'overlay' }, { id: TRACK_TIENG, kind: 'audio' }];
    useStore.setState({ tracks: tr, overlays: sapLaiTheoTrack([{ ...LOP }, { ...ov('ov-9', 'ov2'), startTime: 14, duration: 4 }], tr) } as never);
    await nhip();
    await gieoRedo();
    const u0 = st().undoStack.length;
    const l = lopEl();
    if (l) keoDoc(l, 44);
    await nhip();
    return { coThe: !!l, hang: trackCua(lopSt() ?? {}, st().tracks, 'overlay'), undo: st().undoStack.length - u0, redo: st().redoStack.length };
  });
  check('U7 · kéo DỌC thẻ lớp phủ: hàng KHOÁ ⇒ ở lại ov1, undo +0, redo GIỮ — hàng mở ⇒ sang ov2, undo +1',
    u7.khoa.coThe === true && u7.khoa.hang === TRACK_LOP_PHU && u7.khoa.undo === 0 && u7.khoa.redo === 1
      && u7.mo.hang === 'ov2' && u7.mo.undo === 1,
    JSON.stringify(u7));

  // U8 · mép phải (tỉa): hàng mở kéo cột tỉa; hàng khoá không còn cột ⇒ bấm đúng mép phải thẻ và kéo
  const u8 = await haiVe(async (khoa) => {
    await dung(khoa);
    await gieoRedo();
    const l = lopEl()!;
    const pxs = parseFloat(l.style.width) / LOP.duration;
    const cot = [...l.querySelectorAll('.cursor-ew-resize')].pop() ?? l;
    const u0 = st().undoStack.length;
    keoTha(win, cot, 300, 300 + 2 * pxs, 4, 20);
    await nhip();
    return { dai: lopSt()?.duration, undo: st().undoStack.length - u0, redo: st().redoStack.length };
  });
  check('U8 · tỉa mép phải lớp phủ: hàng KHOÁ ⇒ độ dài giữ, undo +0, redo GIỮ — hàng mở ⇒ dài thêm, undo +1',
    u8.khoa.dai === LOP.duration && u8.khoa.undo === 0 && u8.khoa.redo === 1 && (u8.mo.dai as number) > LOP.duration && u8.mo.undo === 1,
    JSON.stringify(u8));

  // U9 · bảng Lớp phủ + bảng Lớp hiệu chỉnh (cột phải): MỘT fieldset tắt cả bảng; nút đổi tên + Xoá tắt; bấm nút mốc không ăn
  const { OverlayInspector } = await import('../../src/cut/components/OverlayInspector');
  const { BangLopDieuChinh } = await import('../../src/cut/components/BangLopDieuChinh');
  const host2 = win.document.createElement('div');
  win.document.body.appendChild(host2);
  const root2 = createRoot(host2);
  root2.render(React.createElement(React.StrictMode, null,
    React.createElement(OverlayInspector), React.createElement(BangLopDieuChinh, { overlayId: 'adj-1' })));
  const u9 = await haiVe(async (khoa) => {
    await dung(khoa);
    useStore.setState({ overlays: [{ ...LOP }, { id: 'adj-1', type: 'adjust', startTime: 2, duration: 10, positionX: 50, positionY: 50, opacity: 1 } as OverlayItem] } as never);
    st().setCurrentTime(5);
    st().setSelectedOverlayId('ov-1');
    await nhip();
    await gieoRedo();
    const bang = host2.querySelector('[data-overlay-inspector]:not([data-overlay-adjust-inspector])') as HTMLElement | null;
    const fs = bang?.querySelector('fieldset[data-overlay-fieldset]') as HTMLFieldSetElement | null;
    const moc = bang?.querySelector('[data-overlay-moc="x"]') as HTMLButtonElement | null;
    const xoa = bang?.querySelector('[data-overlay-inspector-xoa]') as HTMLButtonElement | null;
    const ten = bang?.querySelector('button[data-overlay-ten]') as HTMLButtonElement | null;
    const dc = host2.querySelector('[data-overlay-adjust-inspector]') as HTMLElement | null;
    const fsDc = dc?.querySelector('fieldset[data-overlay-fieldset]') as HTMLFieldSetElement | null;
    const xoaDc = dc?.querySelector('[data-overlay-inspector-xoa]') as HTMLButtonElement | null;
    const u0 = st().undoStack.length;
    moc?.click();
    xoa?.click();
    await nhip();
    return {
      coBang: !!bang, fsTat: fs ? fs.disabled : null, mocTat: moc ? moc.matches(':disabled') : null,
      xoaTat: xoa ? xoa.matches(':disabled') : null, tenTat: ten ? ten.disabled : null,
      dcFsTat: fsDc ? fsDc.disabled : null, dcXoaTat: xoaDc ? xoaDc.matches(':disabled') : null,
      moc: JSON.stringify(lopSt()?.duongCong ?? null), conLop: !!lopSt(), undo: st().undoStack.length - u0, redo: st().redoStack.length,
    };
  });
  root2.unmount();
  host2.remove();
  check('U9 · bảng Lớp phủ + Lớp hiệu chỉnh: hàng KHOÁ ⇒ fieldset tắt, nút mốc/Xoá/đổi tên tắt, bấm không ăn (undo +0, redo GIỮ) — hàng mở ⇒ bật',
    u9.khoa.coBang === true && u9.khoa.fsTat === true && u9.khoa.mocTat === true && u9.khoa.xoaTat === true && u9.khoa.tenTat === true
      && u9.khoa.dcFsTat === true && u9.khoa.dcXoaTat === true
      && u9.khoa.moc === 'null' && u9.khoa.conLop === true && u9.khoa.undo === 0 && u9.khoa.redo === 1
      && u9.mo.fsTat === false && u9.mo.mocTat === false && u9.mo.xoaTat === false && u9.mo.tenTat === false
      && u9.mo.dcFsTat === false && u9.mo.dcXoaTat === false,
    JSON.stringify(u9));

  // U10 · MỞ KHOÁ bằng nút khoá THẬT của bảng hàng ⇒ tay nắm về, kéo ăn (undo +1)
  await dung(true);
  const moBang = host.querySelector('[data-bang-hang-mo="overlay"]') as HTMLButtonElement | null;
  moBang?.click();
  await nhip();
  const nutKhoa = win.document.querySelector(`[data-bang-hang-khoa="${TRACK_LOP_PHU}"]`) as HTMLButtonElement | null;
  nutKhoa?.click();
  await nhip();
  if (win.document.querySelector('[data-bang-hang-menu="overlay"]')) { moBang?.click(); await nhip(); }
  const daMo = st().tracks.find((t) => t.id === TRACK_LOP_PHU)?.locked !== true;
  const l10 = lopEl();
  const tia10 = l10?.querySelectorAll('.cursor-ew-resize').length ?? -1;
  const u10a = st().undoStack.length;
  if (l10) keoTha(win, l10, 200, 200 + 3 * (parseFloat(l10.style.width) / LOP.duration), 4, 20);
  await nhip();
  const u10 = { nutKhoa: !!nutKhoa, daMo, tia: tia10, start: lopSt()?.startTime, undo: st().undoStack.length - u10a };
  check('U10 · mở khoá bằng NÚT KHOÁ THẬT của bảng hàng ⇒ 2 cột tỉa về, kéo thân ăn (dời, undo +1)',
    u10.nutKhoa && u10.daMo && u10.tia === 2 && (u10.start as number) > LOP.startTime && u10.undo === 1, JSON.stringify(u10));

  // U11 · ⌥-bấm băng sóng (đặt mốc âm lượng) trên dải hàng tiếng khoá
  const u11 = await haiVe(async (khoa) => {
    await dung(khoa);
    await gieoRedo();
    const bangSong = khoi()?.querySelector('[data-audio-bangsong]') as HTMLElement | null;
    const u0 = st().undoStack.length;
    if (bangSong) {
      const P = (loai: string, x: number, nut: number) => new win.PointerEvent(loai, { bubbles: true, cancelable: true, pointerId: 1, clientX: x, clientY: 10, buttons: nut, button: 0, altKey: true });
      bangSong.dispatchEvent(P('pointerdown', 40, 1));
      bangSong.dispatchEvent(P('pointerup', 40, 0));
    }
    await nhip();
    return { coSong: !!bangSong, moc: JSON.stringify(nhac()?.duongCong ?? null), undo: st().undoStack.length - u0, redo: st().redoStack.length };
  });
  check('U11 · ⌥-bấm sóng (mốc âm lượng): hàng KHOÁ ⇒ không mốc, undo +0, redo GIỮ — hàng mở ⇒ có mốc, undo +1',
    u11.khoa.coSong === true && u11.khoa.moc === 'null' && u11.khoa.undo === 0 && u11.khoa.redo === 1
      && u11.mo.moc !== 'null' && u11.mo.undo === 1,
    JSON.stringify(u11));

  // U12 · huy hiệu «gắn clip» (lớp phủ mồ côi) trên hàng khoá: TẮT — gắn là đổi chủ, store từ chối
  const u12 = await haiVe(async (khoa) => {
    await dung(khoa);
    useStore.setState({ overlays: [{ ...LOP, startTime: 22, duration: 3 }], segments: [{ ...clipNen, sourceId: st().sources[0].id }, { ...clipNen, id: 'c9', tag: 'C9', startTime: 20, endTime: 30, timelineStart: 20, sourceId: st().sources[0].id }] } as never);
    await nhip();
    const nutGan = lopEl()?.querySelector('button') as HTMLButtonElement | null;
    return { coNut: !!nutGan, tat: nutGan ? nutGan.disabled : null, loi: nutGan?.title ?? null };
  });
  /* Tooltip của huy hiệu TẮT phải nói lý do KHOÁ — bản đầu B-T2 để nó dặn «kéo lên một clip trước», việc hàng khoá cấm. */
  const LOI_KHOA = /locked row|hàng đang khoá/i;
  check('U12 · huy hiệu gắn clip của lớp phủ lệch chủ: hàng KHOÁ ⇒ tắt + tooltip nói khoá — hàng mở ⇒ bật, tooltip mời gắn (đối chứng)',
    u12.khoa.coNut === true && u12.khoa.tat === true && LOI_KHOA.test(String(u12.khoa.loi))
      && u12.mo.coNut === true && u12.mo.tat === false && !LOI_KHOA.test(String(u12.mo.loi)),
    JSON.stringify(u12));

  // U13 · khối NHẠC mồ côi trên hàng tiếng khoá: huy hiệu gắn clip TẮT + tooltip nói khoá, không con trỏ nắm (B-T2 vá,
  //       chưa phép nào hỏi — U12 chỉ hỏi lớp phủ)
  const u13 = await haiVe(async (khoa) => {
    await dung(khoa);
    const k = khoi();
    const nut = k?.querySelector('[data-link-badge]') as HTMLButtonElement | null;
    const u0 = st().undoStack.length;
    nut?.click();
    await nhip();
    return {
      coNut: !!nut, tat: nut ? nut.disabled : null, loi: nut?.title ?? null, nam: !!k?.className.includes('cursor-grab'),
      gan: JSON.stringify(st().segments.map((x) => x.musicIds)), undo: st().undoStack.length - u0,
    };
  });
  check('U13 · huy hiệu gắn clip của khối nhạc mồ côi: hàng KHOÁ ⇒ tắt, tooltip nói khoá, bấm không gắn (undo +0), không con trỏ nắm — hàng mở ⇒ bật, bấm gắn (undo +1), con trỏ nắm',
    u13.khoa.coNut === true && u13.khoa.tat === true && LOI_KHOA.test(String(u13.khoa.loi)) && u13.khoa.gan === '[[]]' && u13.khoa.undo === 0 && u13.khoa.nam === false
      && u13.mo.coNut === true && u13.mo.tat === false && u13.mo.gan === '[["bed-1"]]' && u13.mo.undo === 1 && u13.mo.nam === true,
    JSON.stringify(u13));

  // U14 · hết hàng mở ⇒ «+ Ảnh» / «+ B-roll» / «Tệp âm thanh…» KHÔNG mở hộp chọn file (bản đầu B-T2: mở hộp, bắt chọn
  //       file, rồi mới từ chối). Đếm `input[type=file].click()` — hàng mở (đối chứng) ⇒ đúng 3 hộp (tự bấm Huỷ).
  const u14 = await haiVe(async (khoa) => {
    await dung(khoa);
    let moHop = 0;
    const goc = win.HTMLInputElement.prototype.click;
    win.HTMLInputElement.prototype.click = function click(this: HTMLInputElement) {
      if (this.type !== 'file') { goc.call(this); return; }
      moHop += 1;
      this.oncancel?.(new win.Event('cancel'));
    };
    const coNut: string[] = [];
    try {
      for (const muc of ['anh', 'broll']) {
        const mo = host.querySelector('[data-them-lop]') as HTMLButtonElement | null;
        mo?.click();
        await nhip();
        const nut = host.querySelector(`[data-them-lop-muc="${muc}"]`) as HTMLButtonElement | null;
        if (mo && nut) coNut.push(muc);
        nut?.click();
        await nhip(); await nhip();
      }
      const moAm = host.querySelector('[data-them-am]') as HTMLButtonElement | null;
      moAm?.click();
      await nhip();
      const nutAm = win.document.querySelector('[data-them-am-file]') as HTMLButtonElement | null;
      if (moAm && nutAm) coNut.push('am');
      nutAm?.click();
      await nhip(); await nhip();
    } finally {
      win.HTMLInputElement.prototype.click = goc;
    }
    return { coNut: coNut.join(','), moHop, lop: st().overlays.length, nhac: st().musicTracks.length };
  });
  check('U14 · hết hàng mở: «+ Ảnh», «+ B-roll», «Tệp âm thanh…» không mở hộp chọn file, không thêm gì — hàng mở ⇒ 3 hộp (đối chứng)',
    u14.khoa.coNut === 'anh,broll,am' && u14.khoa.moHop === 0 && u14.khoa.lop === 1 && u14.khoa.nhac === 1
      && u14.mo.coNut === 'anh,broll,am' && u14.mo.moHop === 3,
    JSON.stringify(u14));
  root.unmount();
  host.remove();
}

console.log('');
if (failed > 0) { console.log(`✗ HÀNG TRÊN THƯỚC: ${failed} phép trượt (${passed} đạt).`); process.exit(1); }
console.log(`✓ Hàng trên thước — ${passed} phép: lõi thuần · bất biến z-order qua mọi cửa ghi · khoá chặn ở store · undo + tự lưu · lưu-mở (kể cả file cũ và file sửa tay) · hàng không đẻ ra file.`);
