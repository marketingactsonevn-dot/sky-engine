/**
 * TRACK — HÀNG TRÊN THƯỚC, VÀ KHÔNG GÌ KHÁC (FC-2 mũi B2, 11/09).
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * ĐIỀU QUAN TRỌNG NHẤT: TRACK KHÔNG MANG NỘI DUNG
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * `Track` mang đúng năm thứ: id, loại, tên, và ba công tắc (khoá · ẩn · câm). Nó KHÔNG có mảng
 * `items`, KHÔNG có `clips`, KHÔNG có `z`.
 *
 * Vì sao ráo riết như vậy: `state.segments` VỪA là track chính VỪA là danh sách sinh file ra —
 * `buildExportPlan` lặp thẳng trên nó, mỗi unit đúng một `items.push`. Nghĩa là BẤT KỲ thứ gì lọt
 * vào `segments` đều đẻ thêm một file, im lặng. Một `Track` mang nội dung là một lời mời để ai đó
 * nhét B-roll vào `segments` «cho tiện», và 10 file của Boss thành 14. Gate `check:cut:sofile`
 * canh đúng con số ấy.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * VÀ KHÔNG CÓ TRƯỜNG `z` — THỨ TỰ CHỒNG VẪN LÀ THỨ TỰ MẢNG `state.overlays`
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Ba người đọc thứ tự mảng, qua MỘT file `core/thuTuLop.ts`: khung xem (`thuTuLopPhu` trong vòng
 * vẽ), file ra (`resolveClipAddIns` ghi hạng `thuTu` → `planAddIns` ghép theo `thuTuGhepLop`) và con
 * dấu (`banGhiThuTuChong`). Bản trước của câu này khẳng định «cả hai đầu đọc thứ tự mảng» trong khi
 * đường xuất ghép cố định chữ → ảnh → B-roll — đo bằng render thật (`check:cut:zorder`) mới lộ.
 * Thêm một trường thứ hai nói cùng một chuyện là đẻ ra hai nguồn sự thật phải giữ khớp ở
 * projectSchema, ở undo, ở mọi lượt xoá.
 *
 * `trackId` vì thế chỉ NHÓM, cộng đúng một bất biến:
 *
 *      MỌI overlay của track DƯỚI đứng TRƯỚC mọi overlay của track TRÊN trong mảng.
 *
 * `sapLaiTheoTrack` là hàm DUY NHẤT giữ bất biến ấy. Mọi đường ghi `state.overlays` phải trả qua
 * nó — đó là điểm dễ sót nhất của cả đợt, và là thứ gate `check:cut:track` canh trước tiên.
 */
import { newId } from './id';
import type { MusicTrack, OverlayItem, Track } from '../types';

/** Id HẰNG của hàng clip nền. Không xoá được, không đổi thứ tự, luôn đứng đầu. */
export const TRACK_CHINH = 'main';
/** Track mặc định của lớp phủ và của tiếng, cho dự án chưa từng biết tới track. */
export const TRACK_LOP_PHU = 'ov1';
export const TRACK_TIENG = 'au1';

export const LOAI_TRACK = ['main', 'overlay', 'audio'] as const;
export type LoaiTrack = (typeof LOAI_TRACK)[number];

/**
 * BA HÀNG MẶC ĐỊNH — đúng ba hàng mà thước đã vẽ từ trước khi có kiểu này.
 *
 * Thứ tự mảng LÀ thứ tự vẽ từ TRÊN xuống, và `main` luôn đứng đầu: hàng clip nền là hàng cố định,
 * nhờ vậy `VideoSegment` KHÔNG phải học `trackId` và `buildExportPlan` không đổi một dòng.
 */
export function tracksMacDinh(): Track[] {
  return [
    { id: TRACK_CHINH, kind: 'main' },
    { id: TRACK_LOP_PHU, kind: 'overlay' },
    { id: TRACK_TIENG, kind: 'audio' },
  ];
}

/** Track mặc định của một họ nội dung — nơi một món không ghi `trackId` được coi là đang nằm. */
export function trackMacDinhCua(kind: LoaiTrack): string {
  if (kind === 'main') return TRACK_CHINH;
  return kind === 'overlay' ? TRACK_LOP_PHU : TRACK_TIENG;
}

/**
 * Track của một món, đã quy về một id CÓ THẬT.
 *
 * `trackId` vắng (dự án cũ) hoặc trỏ vào một track đã xoá đều cho ra track mặc định của họ ấy.
 * Quy ở MỘT chỗ để không nơi nào phải nhớ cả hai ca — id ma là ca mà `pruneDanglingAddIns` đã
 * phải học một lần cho `overlayIds`, và học lại lần nữa là hai bản chép.
 */
export function trackCua(mon: { trackId?: string }, tracks: readonly Track[], kind: LoaiTrack): string {
  const id = mon.trackId;
  if (id && tracks.some((t) => t.id === id && t.kind === kind)) return id;
  const mac = trackMacDinhCua(kind);
  // Track mặc định cũng có thể đã bị xoá; khi đó rơi về track ĐẦU TIÊN cùng họ, rồi mới tới hằng.
  if (tracks.some((t) => t.id === mac)) return mac;
  return tracks.find((t) => t.kind === kind)?.id ?? mac;
}

/**
 * SẮP LẠI `state.overlays` cho đúng bất biến z-order — GIỮ NGUYÊN thứ tự tương đối trong cùng track.
 *
 * `Array.prototype.sort` của JS ổn định từ ES2019, nên sắp theo CHỈ SỐ TRACK là đủ: hai overlay
 * cùng track giữ nguyên thứ tự chúng đang có, tức mọi cú «đưa lên trên / xuống dưới» mà người
 * dựng đã làm trong một track vẫn còn nguyên.
 *
 * Track KHÔNG có trong danh sách (id ma) được coi như track mặc định — không bị đẩy xuống cuối,
 * vì «trỏ vào một track đã xoá» phải cho ra cùng kết quả với «không trỏ vào đâu cả».
 *
 * TRẢ VỀ CHÍNH MẢNG CŨ khi đã đúng thứ tự. Đó không phải tối ưu vặt: `state.overlays` là tham
 * chiếu mà React và `sessionAutosave` so bằng `!==` để biết có gì đổi, nên trả một mảng mới ở mỗi
 * lượt ghi là một lượt vẽ lại thước và một lượt ghi đĩa cho một thay đổi không có thật.
 */
export function sapLaiTheoTrack(
  overlays: readonly OverlayItem[],
  tracks: readonly Track[],
): OverlayItem[] {
  const hang = new Map<string, number>();
  tracks.forEach((t, i) => {
    if (t.kind === 'overlay') hang.set(t.id, i);
  });
  if (hang.size <= 1) return overlays as OverlayItem[];

  /* ═══ DẤU TRỪ NÀY LÀ CẢ CÁI BẤT BIẾN, ĐỪNG BỎ ═══════════════════════════════════════════
     Hai mảng chạy NGƯỢC CHIỀU nhau, và đó không phải một sơ suất lịch sử:
       · `tracks` xếp TRÊN → DƯỚI, đúng như mắt nhìn thấy trên thước. Hàng trên là lớp TRÊN.
       · `overlays` xếp DƯỚI → TRÊN của chồng lớp: phần tử SAU được vẽ sau, nên nó đè lên.
     Nên hàng có chỉ số NHỎ (cao trên màn hình) phải cho ra phần tử ĐỨNG SAU trong `overlays`.
     Bỏ dấu trừ thì chồng lớp lật ngược so với thứ tự hàng — và không một phép nào khác trong kho
     này nói ra điều đó, vì cả hai đầu (khung xem trước, exporter) chỉ đọc thứ tự mảng. */
  const bac = (ov: OverlayItem): number => -(hang.get(trackCua(ov, tracks, 'overlay')) ?? 0);
  const daDung = overlays.every((ov, i) => i === 0 || bac(overlays[i - 1]) <= bac(ov));
  if (daDung) return overlays as OverlayItem[];
  return [...overlays].sort((a, b) => bac(a) - bac(b));
}

/**
 * THÊM MỘT TRACK NGAY TRÊN track `sauId` (tức đứng TRƯỚC nó trong mảng, vì mảng vẽ từ trên xuống).
 *
 * `main` không bao giờ bị chen lên trên: hàng clip nền là hàng cố định.
 */
export function themTrack(tracks: readonly Track[], kind: 'overlay' | 'audio', sauId?: string): Track[] {
  // `newId` chứ không phải một công thức id thứ hai: nó là chỗ DUY NHẤT của kho này biết dùng
  // crypto khi có, và một va chạm id ở đây là hai hàng trên thước lặng lẽ nhập làm một.
  const id = newId(kind === 'overlay' ? 'trov' : 'trau');
  const moi: Track = { id, kind };
  const i = sauId ? tracks.findIndex((t) => t.id === sauId) : -1;
  if (i < 0) {
    // Cuối khối CÙNG HỌ, không phải cuối mảng: track tiếng phải ở lại dưới cùng.
    const cuoiHo = tracks.map((t) => t.kind).lastIndexOf(kind);
    const ra = [...tracks];
    ra.splice(cuoiHo >= 0 ? cuoiHo + 1 : tracks.length, 0, moi);
    return ra;
  }
  const ra = [...tracks];
  ra.splice(Math.max(1, i), 0, moi);
  return ra;
}

/**
 * XOÁ MỘT TRACK — KHÔNG xoá nội dung của nó.
 *
 * Món nào đang trỏ vào track ấy được dời về track mặc định của họ mình. Xoá luôn nội dung là một
 * cú bấm làm mất việc của cả buổi mà không ai đòi; và `trackCua` đã coi id ma là track mặc định,
 * nên «không dọn gì cả» cũng đúng về hiển thị — nhưng dọn TƯỜNG MINH thì file dự án không mang
 * theo những id trỏ vào hư không, thứ mà lần đọc sau phải đoán lại.
 *
 * Track `main` và track CUỐI CÙNG của một họ không xoá được: bỏ hàng cuối cùng của họ lớp phủ là
 * không còn chỗ nào để thả một lớp phủ mới.
 */
export function xoaTrack(
  tracks: readonly Track[],
  overlays: readonly OverlayItem[],
  musicTracks: readonly MusicTrack[],
  id: string,
): { tracks: Track[]; overlays: OverlayItem[]; musicTracks: MusicTrack[] } | null {
  const t = tracks.find((x) => x.id === id);
  if (!t || t.kind === 'main') return null;
  if (tracks.filter((x) => x.kind === t.kind).length <= 1) return null;
  /* HÀNG KHOÁ KHÔNG XOÁ ĐƯỢC (R05, 24/09): xoá hàng là dời MỌI món của nó sang hàng khác — một cú sửa trên
     từng món mà khoá hứa chặn. Mở khoá trước rồi xoá. */
  if (t.locked === true) return null;

  const conLai = tracks.filter((x) => x.id !== id);
  const veMacDinh = trackCua({ trackId: undefined }, conLai, t.kind);
  /* HÀNG HỨNG CŨNG PHẢI MỞ — kiểm cả hàng ĐÍCH, cùng luật `updateOverlay`/`updateMusicTrack`. Hàng mặc định
     đang khoá thì hứng ở hàng MỞ đầu tiên cùng họ; không còn hàng mở nào mà hàng này có món ⇒ từ chối trọn. */
  const veTrack = hangMoChoMon(conLai, veMacDinh, t.kind);
  const cua = <M extends { trackId?: string }>(mon: readonly M[]) => mon.filter((x) => trackCua(x, tracks, t.kind) === id);
  if (veTrack === null) {
    if ((t.kind === 'overlay' ? cua(overlays) : cua(musicTracks)).length > 0) return null;
  }
  const den = veTrack ?? veMacDinh;
  /* Ca thường (hàng hứng = hàng mặc định) giữ nguyên phép cũ từng byte: chỉ món ghi `trackId` tường minh đổi.
     Ca rẽ sang hàng mở: món KHÔNG ghi `trackId` cũng đang nằm trên hàng này (nó là hàng mặc định), và sau cú
     xoá nó sẽ tự rơi về hàng mặc định đang khoá — nên ghi tường minh cho mọi món của hàng. */
  const thuoc = (mon: { trackId?: string }) => (den === veMacDinh ? mon.trackId === id : trackCua(mon, tracks, t.kind) === id);
  const ovMoi =
    t.kind === 'overlay'
      ? overlays.map((ov) => (thuoc(ov) ? { ...ov, trackId: den } : ov))
      : (overlays as OverlayItem[]);
  const nhacMoi =
    t.kind === 'audio'
      ? musicTracks.map((m) => (thuoc(m) ? { ...m, trackId: den } : m))
      : (musicTracks as MusicTrack[]);
  return { tracks: conLai, overlays: sapLaiTheoTrack(ovMoi, conLai), musicTracks: nhacMoi };
}

/**
 * DỜI MỘT TRACK lên/xuống trong danh sách — `buoc` âm là lên, dương là xuống.
 *
 * `main` đứng yên ở chỉ số 0 và không track nào chen lên trên nó, nên phép kẹp bắt đầu từ 1.
 */
export function doiThuTuTrack(tracks: readonly Track[], id: string, buoc: number): Track[] {
  const i = tracks.findIndex((t) => t.id === id);
  if (i <= 0 || tracks[i].kind === 'main') return tracks as Track[];
  /* KẸP THEO KHỐI CÙNG HỌ, KHÔNG THEO CẢ MẢNG (12/09).
     Bản đầu kẹp bằng `min(length-1, max(1, i+buoc))` — tức nó chỉ biết ranh giới MẢNG. Với ba
     hàng mặc định `main · ov1 · au1` thì ▼ trên `ov1` cho ra `main · au1 · ov1`: hàng LỚP PHỦ
     nằm dưới hàng TIẾNG. Trên thước không thấy gì đổi (thước xếp lane theo HỌ, không theo mảng),
     nên với người dựng đó là «bấm cái nút không làm gì» — mà mảng thì đã đổi thật và đã ghi một
     bước undo. Nó còn phá nếp của `themTrack` (chèn cuối KHỐI cùng họ): hàng tiếng thêm sau đó
     mọc vào giữa, cho ra `main · au1 · trau… · ov1`.
     Đo được, gọi thẳng hàm: ▲ trên `ov1` → không đổi; ▼ trên `ov1` → «lớp phủ nằm dưới tiếng».
     Nay chỉ được dời TRONG khối cùng họ — hàng đầu khối thì ▲ vô nghĩa, hàng cuối khối thì ▼
     vô nghĩa, và cả hai trả về CHÍNH mảng cũ (tham chiếu cũ) nên không sinh bước undo rỗng. */
  const ho = tracks[i].kind;
  const dau = tracks.findIndex((t) => t.kind === ho);
  let cuoi = dau;
  for (let k = 0; k < tracks.length; k += 1) if (tracks[k].kind === ho) cuoi = k;
  const den = Math.min(cuoi, Math.max(dau, i + buoc));
  if (den === i) return tracks as Track[];
  const ra = [...tracks];
  const [lay] = ra.splice(i, 1);
  ra.splice(den, 0, lay);
  return ra;
}

/**
 * HÀNG NÀY CÒN DỜI ĐƯỢC THEO HƯỚNG ẤY KHÔNG — cho giao diện tắt nút thay vì giấu nó.
 *
 * Cùng một phép kẹp với `doiThuTuTrack`, hỏi TRƯỚC khi bấm. Có hàm này thì `BangHang` không phải
 * chép lại luật ranh-giới-họ lần thứ hai (luật «có mấy vật cùng mang sự thật này»).
 */
export function doiThuTuDuoc(tracks: readonly Track[], id: string, buoc: number): boolean {
  return doiThuTuTrack(tracks, id, buoc) !== tracks;
}

/**
 * TRACK NÀY CÓ KHOÁ KHÔNG — hỏi bằng ID MÓN, vì đó là câu mà mọi cửa store phải hỏi.
 *
 * Khoá phải chặn ở CỬA STORE chứ không chỉ ở giao diện: giấu một cái nút không phải là khoá —
 * phím tắt, kéo thả, và undo/redo đều đi thẳng vào store mà không qua cái nút ấy.
 */
export function trackKhoa(tracks: readonly Track[], id: string | undefined, kind: LoaiTrack): boolean {
  return tracks.find((t) => t.id === trackCua({ trackId: id }, tracks, kind))?.locked === true;
}

/**
 * HÀNG MỘT MÓN MỚI SẼ RƠI VÀO — hàng nó nhắm tới nếu hàng ấy MỞ; hàng MỞ đầu tiên cùng họ nếu hàng ấy khoá;
 * `null` khi mọi hàng cùng họ đều khoá (người gọi phải TỪ CHỐI TRỌN, không đẻ món vào hàng khoá).
 *
 * Một hàm cho mọi cửa đẻ món (thêm nhạc, tách tiếng, HighlightBar/Recap dựng bed, xoá hàng dời món) — mỗi cửa
 * tự chép luật «tìm hàng mở» là mỗi cửa một cách lệch (luật «có mấy vật cùng mang sự thật này»). Cùng ý với
 * `addOverlay` («sinh ra đã kẹt là ca tệ nhất của khoá»).
 */
export function hangMoChoMon(tracks: readonly Track[], id: string | undefined, kind: LoaiTrack): string | null {
  const nham = trackCua({ trackId: id }, tracks, kind);
  if (tracks.find((t) => t.id === nham)?.locked !== true) return nham;
  return tracks.find((t) => t.kind === kind && t.locked !== true)?.id ?? null;
}

/**
 * HÀNG NÀY CÓ ĐANG ẨN / CÂM KHÔNG — hỏi bằng `trackId` của món, cùng nếp với `trackKhoa`.
 *
 * `hidden` chỉ có nghĩa với hàng LỚP PHỦ, `muted` chỉ với hàng TIẾNG. Không phải vì thiếu chỗ,
 * mà vì hàng chính (`main`) là dòng clip nền: «ẩn dòng clip» là một câu không có nghĩa — cái
 * người dựng muốn ở đó là bỏ tick KEEP, và thứ ấy đã có.
 */
export function trackAn(tracks: readonly Track[], id: string | undefined): boolean {
  return tracks.find((t) => t.id === trackCua({ trackId: id }, tracks, 'overlay'))?.hidden === true;
}

export function trackCam(tracks: readonly Track[], id: string | undefined): boolean {
  return tracks.find((t) => t.id === trackCua({ trackId: id }, tracks, 'audio'))?.muted === true;
}

/**
 * LỚP PHỦ CÒN THẤY ĐƯỢC — bỏ những lớp nằm trên hàng đang ẨN.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * TRẢ VỀ CHÍNH MẢNG CŨ KHI KHÔNG HÀNG NÀO ẨN — ĐIỀU KIỆN SỐNG CÒN, KHÔNG PHẢI TỐI ƯU VẶT
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * `state.overlays` là tham chiếu mà React (deps của useMemo), `sessionAutosave` và
 * `previewReconcile` đều so bằng `!==`. Trả `[...overlays]` vô điều kiện là mỗi lượt `set()` của
 * store đều «thấy có gì đổi»: thước vẽ lại, đĩa bị ghi, và `addInLibrary` useMemo mất tác dụng —
 * tất cả cho một thay đổi KHÔNG CÓ THẬT.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO LỌC Ở ĐÂY MÀ KHÔNG LỌC Ở STORE
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Lọc ngay `state.overlays` thì: undo/redo mất lớp (snapshot chụp `overlays`), file dự án ghi
 * thiếu lớp, thước không vẽ nó nữa, Inspector không chọn được nó, và BỎ ẨN không lấy lại được.
 * Ẩn là một cái công tắc XEM, không phải một cú xoá. Ranh giới đúng: `state.overlays` giữ TRỌN,
 * và mọi cửa ĐỌC-ĐỂ-NUNG đi qua hàm này.
 *
 * CŨNG ĐỪNG lọc ở `mocAddInXaNhat` (thước dài bao nhiêu, phím End nhảy tới đâu): ẩn một hàng mà
 * thước co lại là dựng lại đúng lỗi 2.2 của Boss.
 */
export function lopPhuHienThi(
  overlays: readonly OverlayItem[],
  tracks: readonly Track[],
): OverlayItem[] {
  if (!tracks.some((t) => t.kind === 'overlay' && t.hidden === true)) return overlays as OverlayItem[];
  return overlays.filter((ov) => !trackAn(tracks, ov.trackId));
}

/** Dải nhạc còn NGHE được — bỏ dải nằm trên hàng đang câm. Cùng hợp đồng tham chiếu với trên. */
export function nhacNgheDuoc(
  musicTracks: readonly MusicTrack[],
  tracks: readonly Track[],
): MusicTrack[] {
  if (!tracks.some((t) => t.kind === 'audio' && t.muted === true)) return musicTracks as MusicTrack[];
  return musicTracks.filter((m) => !trackCam(tracks, m.trackId));
}
