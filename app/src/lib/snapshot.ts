/**
 * SNAPSHOT CÓ TÊN + NGUỒN SO SÁNH «BƯỚC TRƯỚC» (HM-RT-14) — phép tính THUẦN, không store, không DOM.
 *
 * Việc cho Boss: cho khách chọn giữa hai look («Tự nhiên», «Hàn Quốc») mà không phải nhân bản ảnh; và thợ
 * thấy RIÊNG tác dụng của bước vừa kéo (khung chia / A-B so với bước liền trước, không chỉ so với ảnh gốc).
 *
 * Tham khảo UX: RawTherapee (GPL-3) `rtgui/history.cc` — «trước» = bước liền trước (`:186-198`), snapshot lưu
 * trọn bộ tham số (`:315-330`); `rtgui/editorpanel.cc:2506-2514` (pipeline thứ hai cho ảnh trước). Chỉ học
 * MÔ HÌNH, không chép mã. Khác RT có chủ ý: snapshot của SKY SỐNG QUA PHIÊN (lưu trong `retouch-session.json`,
 * xem `lib/sessionPersist.ts`), vì phiên Retouch vốn tự lưu mọi thứ không dựng lại được.
 *
 * ── HỢP ĐỒNG ───────────────────────────────────────────────────────────────────────────────────────
 *  1. Snapshot = cây tham số TRỌN đã clone (kể cả nét cọ, crop, và `pipeline_version` RIÊNG của nó — một
 *     snapshot chụp trước khi nâng cấp thứ tự xử lý giữ bản cũ). KHÔNG khai trường `pipeline_version` thứ hai
 *     bên ngoài `params`: hai chỗ cùng mang một sự thật là hai chỗ sẽ lệch nhau.
 *  2. Snapshot KHÔNG vào undo, KHÔNG vào preset, KHÔNG vào «Chép chỉnh sửa» — nó nằm ở `Photo.snapshots`, ngoài
 *     `params`, nên mọi đường ấy (đều đi trên `params`) không với tới theo CẤU TRÚC. Chụp / đổi tên / xoá không
 *     đẩy bước nào; ÁP một snapshot là MỘT bước undo (`store.apSnapshot`).
 *  3. Nguồn so sánh (`NguonSoSanh`) là cách NHÌN, không phải nội dung: mặc định `'goc'` = hành vi cũ từng pixel
 *     (không render thêm lượt nào). Ảnh so sánh là một URL RIÊNG (`useSoSanhStore.anh`) — KHÔNG BAO GIỜ ghi đè
 *     `photo.beforeUrl`, vì lớp LUT kéo dùng `beforeUrl` làm «trước» trong công thức Δf (`lib/lutKeo.ts`).
 */
import type { HistoryEntry, Photo, RetouchParams } from './types';

export interface PhotoSnapshot {
  /** Khoá ổn định trong một ảnh — không bao giờ dùng lại (xoá snapshot 2 rồi chụp tiếp không hồi sinh id cũ). */
  id: string;
  /** Tên người dùng đặt — dữ liệu, không phải chuỗi giao diện (không dịch lúc vẽ). */
  ten: string;
  /** Cây tham số TRỌN, đã clone lúc chụp. */
  params: RetouchParams;
  /** `Date.now()` lúc chụp. */
  thoiGian: number;
}

/** Trần mỗi ảnh. Đo 24/09: một snapshot mặc định ~5,7 KB JSON — 20 cái ≈ 115 KB/ảnh trong file phiên. */
export const TOI_DA_SNAPSHOT = 20;
/** Trần độ dài tên (ký tự) — tên dài hơn chỉ làm vỡ hàng bảng Lịch sử và nhãn A/B. */
export const TEN_TOI_DA = 40;

/** Bỏ khoảng trắng thừa + cắt trần. Chuỗi rỗng ⇒ '' (người gọi hiểu là «giữ tên cũ» / «đặt tên mặc định»). */
export function chuanTen(ten: string): string {
  return ten.replace(/\s+/g, ' ').trim().slice(0, TEN_TOI_DA);
}

/** Tên mặc định «Snapshot n» — n nhỏ nhất ≥ 1 mà chưa ảnh nào mang đúng tên ấy. `mau(n)` đã dịch sẵn. */
export function tenMacDinh(ds: readonly PhotoSnapshot[], mau: (n: number) => string): string {
  const daCo = new Set(ds.map((s) => s.ten));
  let n = ds.length + 1;
  while (daCo.has(mau(n))) n += 1;
  return mau(n);
}

/** Id mới: mốc thời gian base36 + số đếm chống trùng trong cùng mili giây. */
export function taoIdSnapshot(ds: readonly PhotoSnapshot[], thoiGian: number): string {
  const goc = `snap-${Math.max(0, Math.floor(thoiGian)).toString(36)}`;
  let id = goc;
  let k = 1;
  while (ds.some((s) => s.id === id)) id = `${goc}-${k++}`;
  return id;
}

export function timSnapshot(ds: readonly PhotoSnapshot[] | undefined, id: string): PhotoSnapshot | undefined {
  return ds?.find((s) => s.id === id);
}

/** Đổi tên — trả ĐÚNG mảng cũ khi không đổi gì (tên rỗng, trùng tên cũ, id lạ): không lượt ghi rỗng nào. */
export function doiTenTrongDs(ds: readonly PhotoSnapshot[], id: string, ten: string): readonly PhotoSnapshot[] {
  const moi = chuanTen(ten);
  const cu = timSnapshot(ds, id);
  if (!moi || !cu || cu.ten === moi) return ds;
  return ds.map((s) => (s.id === id ? { ...s, ten: moi } : s));
}

/** Xoá — trả ĐÚNG mảng cũ khi id lạ. */
export function xoaTrongDs(ds: readonly PhotoSnapshot[], id: string): readonly PhotoSnapshot[] {
  return timSnapshot(ds, id) ? ds.filter((s) => s.id !== id) : ds;
}

/**
 * Đọc mảng snapshot từ ĐĨA (file phiên) — khoan dung như mọi cửa đọc phiên: phần tử sai kiểu thì BỎ phần tử,
 * không ném (một snapshot sứt không được kéo cả phiên 300 ảnh xuống theo). `docParams` là cửa validate params
 * của file phiên (giữ nét cọ) — truyền vào để file này không phụ thuộc `sessionPersist.ts`.
 */
export function docSnapshots(raw: unknown, docParams: (raw: unknown) => RetouchParams): PhotoSnapshot[] {
  if (!Array.isArray(raw)) return [];
  const out: PhotoSnapshot[] = [];
  for (const muc of raw.slice(0, TOI_DA_SNAPSHOT)) {
    if (typeof muc !== 'object' || muc === null) continue;
    const m = muc as Record<string, unknown>;
    if (typeof m.id !== 'string' || !m.id || out.some((s) => s.id === m.id)) continue;
    const ten = typeof m.ten === 'string' ? chuanTen(m.ten) : '';
    if (!ten || typeof m.params !== 'object' || m.params === null) continue;
    out.push({
      id: m.id,
      ten,
      params: docParams(m.params),
      thoiGian: typeof m.thoiGian === 'number' && Number.isFinite(m.thoiGian) ? m.thoiGian : 0,
    });
  }
  return out;
}

/* ================================================================================================
 * NGUỒN SO SÁNH
 * ============================================================================================== */

/** `'goc'` ảnh gốc (mặc định, hành vi cũ) · `'buoc-truoc'` bước liền trước · `snap:<id>` một snapshot của ảnh. */
export type NguonSoSanh = 'goc' | 'buoc-truoc' | `snap:${string}`;

export const idSnapshotCuaNguon = (nguon: NguonSoSanh): string | null =>
  nguon.startsWith('snap:') ? nguon.slice(5) : null;

/**
 * THAM SỐ «BƯỚC LIỀN TRƯỚC» của ảnh `photoId` tại con trỏ lịch sử — `before` của bước GẦN NHẤT (≤ con trỏ) có
 * đụng tới ảnh ấy. Bước lô đọc phần tử của chính ảnh; bước gắn cờ (cull) bỏ qua vì nó không đổi params; mốc
 * «Open photo» nghĩa là KHÔNG còn bước nào phía trước ⇒ `null`. Ngăn xếp không có bước nào của ảnh (phiên vừa
 * khôi phục) ⇒ `null` — không đoán.
 *
 * Trong LÚC kéo (chưa `commit`) bước của cú kéo chưa vào ngăn xếp nên hàm trả bước TRƯỚC NỮA; lúc nhả tay bước
 * mới vào và «bước trước» thành đúng trạng thái trước cú kéo. Ảnh so sánh chỉ được dựng lúc bộ điều phối rảnh,
 * nên thứ người dùng thấy sau cú nhả là tác dụng RIÊNG của cú kéo ấy.
 */
export function thamSoBuocTruoc(
  history: readonly HistoryEntry[],
  historyIndex: number,
  photoId: string,
): RetouchParams | null {
  for (let i = Math.min(historyIndex, history.length - 1); i >= 0; i -= 1) {
    const e = history[i];
    if (!e || e.cull) continue;
    if (e.batch) {
      const it = e.batch.find((x) => x.photoId === photoId);
      if (it) return it.before;
      continue;
    }
    if (e.photoId !== photoId) continue;
    return e.label === 'Open photo' ? null : e.before;
  }
  return null;
}

/**
 * Tham số của ảnh SO SÁNH cho nguồn đang chọn, hoặc `null` khi nguồn ấy không cho ra gì (nguồn gốc, chưa có bước
 * trước, snapshot đã xoá) — `null` nghĩa là «dùng ảnh gốc như cũ», không render thêm.
 */
export function thamSoSoSanh(
  nguon: NguonSoSanh,
  photo: Pick<Photo, 'id' | 'snapshots'>,
  history: readonly HistoryEntry[],
  historyIndex: number,
): RetouchParams | null {
  if (nguon === 'goc') return null;
  if (nguon === 'buoc-truoc') return thamSoBuocTruoc(history, historyIndex, photo.id);
  const id = idSnapshotCuaNguon(nguon);
  return (id && timSnapshot(photo.snapshots, id)?.params) || null;
}

/** Nguồn còn DÙNG ĐƯỢC cho ảnh này — snapshot không còn trong ảnh (xoá, đổi ảnh) thì về `'goc'`. */
export function nguonHieuLuc(nguon: NguonSoSanh, photo: Pick<Photo, 'snapshots'> | null | undefined): NguonSoSanh {
  const id = idSnapshotCuaNguon(nguon);
  if (id === null) return nguon;
  return photo && timSnapshot(photo.snapshots, id) ? nguon : 'goc';
}

/**
 * Bản plain gửi engine cho ảnh so sánh: tham số của nguồn, NHƯNG khung cắt / xoay / lật lấy của ảnh ĐANG hiện —
 * ảnh so sánh nằm dưới ảnh `after` trong CÙNG hộp hình học (vạch chia, A/B), nên hai khung phải trùng hình. Một
 * bước chỉ đổi crop vì thế so ra không khác gì: đúng, vì khung chia không so được hai khung hình khác nhau.
 */
export function plainSoSanh(
  thamSoNguon: Record<string, unknown>,
  hienTai: Record<string, unknown>,
): Record<string, unknown> {
  return { ...thamSoNguon, crop: hienTai.crop };
}
