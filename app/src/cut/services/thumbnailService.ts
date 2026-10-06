/**
 * Ô ẢNH KHUNG ĐẦU CHO TỪNG CLIP TRÊN TIMELINE (20/08).
 *
 * Lệnh của Đại ca: «mỗi đoạn clip trên timeline cần có thumbnail là hình cái scene đầu của đoạn
 * đó để dễ phân biệt và trải nghiệm biên tập thuận tiện hơn».
 *
 * VÌ SAO LÀ CANVAS CHỨ KHÔNG PHẢI FFMPEG — đo trên chính clip 4K của studio: một ô qua
 * `<video>` + canvas tốn 47 ms (seek + rVFC 35, chụp 12), qua sidecar ffmpeg tốn ~180 ms, tức
 * CHẬM GẤP BỐN. Đường canvas cũng không đẻ ra một file tạm nào — thẳng vào lệnh «clear thì phải
 * xoá sạch rác» — không thêm lệnh IPC nào để `check:cut:ipc` phải đếm lại, và chạy được cả trên
 * bản web. Nỗi lo «tranh chấp với preview» đã đo và không có: worker chạy 24 vòng trong lúc
 * preview phát 4K, preview vẫn trình 90 khung trong 3 giây (lúc rảnh: 84).
 *
 * BA ĐIỀU KHÔNG ĐƯỢC ĐỔI Ý:
 *   1. Cache nằm ở RAM của module này, KHÔNG vào store. `sessionAutosave` băm `JSON.stringify`
 *      toàn bộ segments mỗi lần store đổi — 34 dataURL × ~8 KB sẽ chui vào file phiên và bị băm
 *      lại liên tục; chưa kể store đổi là cả 34 thẻ re-render.
 *   2. Cache KHÔNG ra đĩa: đĩa là rác phải dọn, mà 200 mục × ~8 KB ≈ 1,7 MB thì không đáng.
 *   3. Worker `<video>` bị HUỶ khi rảnh. Một pipeline thứ hai giữ mở trên master 6,5 GB chính là
 *      con đường cũ dẫn tới sự cố sập app (`docs/BAY-FAST-CUT.md` **§I-bis mục 9** «đừng "sửa"
 *      media teardown bằng callback ref, đừng dựng lại filmstrip của `VideoPlayer.tsx`»). Huỷ là
 *      bắt buộc, không phải dọn cho đẹp.
 *   4. (hiệu năng 04/09) Chụp bằng `canvas.toBlob` (mã hoá JPEG NGOÀI luồng chính) +
 *      `URL.createObjectURL` thay `toDataURL` (mã hoá đồng bộ + chuỗi base64 dài gấp 1,33 lần).
 *      Cái giá của blob: URL là nó KHÔNG tự chết như dataURL — mỗi lần LRU đuổi, gỡ nguồn hay
 *      dọn sạch đều phải `revokeObjectURL`; gate `check:cut:thumbnail` đếm tạo == thu hồi.
 *      Và KHÔNG chụp khi timeline đang phát: worker giải mã tranh decoder với khung đang trình.
 */

import { useEffect, useSyncExternalStore } from 'react';

/** `${đường dẫn nguồn}|${giây bắt đầu, 2 chữ số}` — xem `thumbKey`. */
export type ThumbKey = string;

/** Trần LRU. 200 × ~8,3 KB (số đo thật trên 4K) ≈ 1,7 MB — nhỏ hơn một khung preview. */
export const TRAN_CACHE = 200;

/*
 * HÀNG CHỜ KHÔNG CÓ TRẦN (bỏ trần 20/08). Trần 8 từng đứng đây với lý do «thẻ cuộn khỏi màn thì
 * bị rút khỏi hàng, nên hàng dài hơn là vô nghĩa» — đúng cho chiều UNMOUNT, sai cho chiều MOUNT
 * HÀNG LOẠT: màn rộng + zoom tới mức card đủ khổ là 12-15 thẻ mount trong CÙNG một lượt effect,
 * và `shift()` lúc đầy rút LẶNG LẼ việc của thẻ vẫn đang mounted — không ghiCache, không baoTin,
 * mà hook chỉ xin lại khi deps đổi, nên ô ảnh của 6 thẻ đầu trống VĨNH VIỄN trong phiên. Trần
 * này vốn không bảo vệ gì: hàng đã tự co bằng `cancelPending` khi thẻ unmount, mỗi mục chỉ là
 * một object 3 trường, và số thẻ mounted là hữu hạn (virtualiser của Timeline lo phần đó).
 */

/** Bỏ cuộc sau ngần này. rVFC KHÔNG bắn khi seek vào chỗ không có khung mới — đo: treo 5 s × 9 lần. */
const HET_GIO_MS = 1500;

/** Rảnh ngần này thì huỷ worker. Xem điều 3 ở đầu file. */
const RANH_ROI_HUY_MS = 10_000;

/**
 * CẠNH DÀI của ô ảnh, tính bằng pixel — KHÔNG phải một khổ ngang cố định.
 *
 * Bản đầu chụp vào canvas 160×90 cứng rồi để CSS `object-cover` cắt cho vừa ô. Studio quay DỌC
 * 9:16, nên cái bị cắt là gần hết khung hình: còn đúng một dải giữa, nhìn không ra cảnh gì
 * (Đại ca 20/08: «video dọc thì cứ để cho nó dọc xuống chứ mắc gì để một ô nhỏ xíu như vậy»).
 * Nay canvas mang ĐÚNG TỈ LỆ của nguồn — dọc thì ảnh dọc, ngang thì ảnh ngang — và ô trên thẻ
 * cũng lấy đúng tỉ lệ ấy, nên không còn phép cắt nào ở giữa.
 */
const CANH_DAI = 160;

/** string = ảnh sẵn sàng (blob: URL) · null = đã thử và hỏng (ĐỪNG thử lại) · thiếu khoá = chưa từng thử. */
const cache = new Map<ThumbKey, string | null>();
const nguoiNghe = new Map<ThumbKey, Set<() => void>>();

/**
 * ═══════════════════════════════════════════════════════════════════════════════════════════════
 * SỔ MỐC THEO NGUỒN — «Ô NÀY CHƯA CÓ ẢNH THÌ LẤY ẢNH GẦN NÓ NHẤT», bốn trình dựng phim đều làm
 * ═══════════════════════════════════════════════════════════════════════════════════════════════
 *
 * VÌ SAO CÓ KHỐI NÀY — số đo, không phải ý hay (mũi DO-5, `scripts/tukiem/chay-do-keogian.mjs`,
 * WKWebView thật, kéo BỐN BÁT ĐỘ liên tục trong 3 s, năm nguồn, hai dàn 10 và 40 thẻ):
 *
 *   ① khe rAF dài nhất ......... 28-31 ms   (nền, dải TẮT: 18-20 ms) — dưới trần 100 ms
 *   ③ mã hoá JPEG .............. 29-31 lượt cho CẢ cú kéo
 *   ④ DẢI TRỐNG lúc tệ nhất .... **50 %**   ⇐ ĐÂY, và chỉ đây
 *
 * Tức luồng chính KHÔNG bị chặn, số ô giải mã lại KHÔNG nhiều (lưới nhị phân neo giây 0 đã lo
 * đúng phần việc của nó). Cái mắt thấy là **một nửa dải BIẾN THÀNH LỖ** mỗi lần cú kéo vượt một
 * ranh giới bát độ: bước chia đôi ⇒ những ô rơi vào bội SỐ LẺ của bước mới chưa từng được chụp,
 * và `<ODai>` của ta bày một `<div>` rỗng cho tới khi ảnh của CHÍNH nó về. Người dùng đọc cảnh ấy
 * đúng như Boss tả: «nó phải render TỪNG CÁI mini thumbnail».
 *
 * BỐN NGUỒN MỞ ĐÃ ĐỌC MÃ, KHÔNG ĐỌC README — cả bốn đều KHÔNG BAO GIỜ để một ô rỗng:
 *   · **ai-video-editor** (MIT, `src/lib/videoTrackFrames.js`): `getSampledVideoTrackFrames` dựng
 *     dải ở MỌI mức zoom bằng cách cho mỗi ô `getFrameAtOrBefore(timedFrames, t)` — TÌM NHỊ PHÂN
 *     trong mảng khung ĐÃ giải mã. Đổi zoom không xin giải mã một khung nào; một tác vụ tinh
 *     chỉnh riêng (chặn dội 160 ms + `AbortController`) mới đi lấy khung còn thiếu rồi commit MỘT
 *     LẦN. Đây chính là cơ chế chép về dưới đây.
 *   · **kdenlive** (GPL-3.0-only OR LicenseRef-KDE-Accepted-GPL, `ClipThumbs.qml`): `Image` với
 *     `cache: true` giữ nguyên pixmap cũ trên màn cho tới khi ảnh mới sẵn sàng, cộng một
 *     `thumbPlaceholder` được gán bằng ảnh tốt gần nhất (`onStatusChanged`).
 *   · **OpenShot** (GPL-3, `paint/clip.py`): `_slot_fallback_cache[(clip_key, slot_role)]` đưa ra
 *     pixmap của lượt trước khi khung đúng chưa tới; và khung xin được LÀM TRÒN về lưới thô
 *     (`RoundFrameToThumbnailGrid`, 4 khung/giây) nên hai mức zoom cạnh nhau dùng chung ảnh.
 *   · **VideoTimelineView** (MIT, `FrameImagesView.swift`): hồ `UIImageView` dựng MỘT LẦN theo
 *     `maxWidth`, không bao giờ dựng/huỷ theo zoom; `coordinateFrames()` lấy
 *     `keyDivision = 2^floor(log2(maxWidth·2/width))` — ĐÚNG thang nhị phân của ta — rồi chỉ CHỌN
 *     xem lớp `upon`/`below`/`deep` nào được bày, nên lớp thô vẫn nằm đó trong lúc lớp mịn nạp.
 *
 * TA CHÉP CƠ CHẾ, KHÔNG CHÉP MÃ: chỉ hai nguồn MIT mới cho phép chép mã, và ngay cả với chúng thì
 * đường của ta (`<video>` + canvas, không WebCodecs, không AVFoundation) khác hẳn nên mã không
 * dùng lại được. Cái mượn về là **phép tìm nhị phân trong mảng mốc ĐÃ có, thay cho một lỗ trống**.
 *
 * THIS LEDGER IS AN INDEX, NOT A COPY. It holds only the SECONDS of a `path` for which the cache has
 * a REAL (non-null) image, sorted — so `anhGanNhat` is a binary search, not a 200-key scan per tile
 * per frame. Every cache write/delete must go through here, otherwise the ledger drifts and a dead
 * blob: URL gets displayed again (`docs/BAY-CHUNG.md` §C-36).
 */
const mocTheoNguon = new Map<string, number[]>();

/** Tách `${path}|${giây}` ngược lại. `path` có thể chứa `|`, nên cắt từ dấu `|` CUỐI CÙNG. */
function boKhoa(key: ThumbKey): { path: string; giay: number } | null {
  const i = key.lastIndexOf('|');
  if (i < 0) return null;
  const giay = Number(key.slice(i + 1));
  if (!Number.isFinite(giay)) return null;
  return { path: key.slice(0, i), giay };
}

function chenMoc(key: ThumbKey): void {
  const b = boKhoa(key);
  if (!b) return;
  let ds = mocTheoNguon.get(b.path);
  if (!ds) {
    ds = [];
    mocTheoNguon.set(b.path, ds);
  }
  let lo = 0;
  let hi = ds.length;
  while (lo < hi) {
    const giua = (lo + hi) >> 1;
    if (ds[giua] < b.giay) lo = giua + 1;
    else hi = giua;
  }
  if (ds[lo] === b.giay) return;
  ds.splice(lo, 0, b.giay);
}

function goMoc(key: ThumbKey): void {
  const b = boKhoa(key);
  if (!b) return;
  const ds = mocTheoNguon.get(b.path);
  if (!ds) return;
  const i = ds.indexOf(b.giay);
  if (i >= 0) ds.splice(i, 1);
  if (ds.length === 0) mocTheoNguon.delete(b.path);
}

/**
 * «SHOWN AS A STAND-IN» LEDGER — the in-use objectURL trap (`docs/BAY-CHUNG.md` §C-36) in yet
 * another shape.
 *
 * `ghiCache` avoids evicting a tile that is on display by skipping every key that still has
 * listeners. Stand-in images break that assumption: a tile DISPLAYS key K's image while listening
 * only to its OWN key, so `nguoiNghe.has(K)` can be false and the LRU may revoke K — while it is on
 * screen. So there is a second ledger, and eviction must ask both.
 *
 * Không gộp vào `nguoiNghe`: người nghe là hợp đồng «báo cho tôi khi khoá này đổi», còn sổ này là
 * hợp đồng «đừng thu hồi cái tôi đang bày». Hai việc khác nhau, hai vòng đời khác nhau.
 */
const dangBay = new Map<ThumbKey, number>();

/** Ô bắt đầu bày ảnh của khoá này làm ảnh tạm — giữ nó khỏi LRU cho tới khi `thaAnhTam`. */
export function giuAnhTam(key: ThumbKey): void {
  dangBay.set(key, (dangBay.get(key) ?? 0) + 1);
}

/** Ô thôi bày ảnh tạm của khoá này. */
export function thaAnhTam(key: ThumbKey): void {
  const con = (dangBay.get(key) ?? 0) - 1;
  if (con > 0) dangBay.set(key, con);
  else dangBay.delete(key);
}

/**
 * ẢNH ĐÃ CÓ GẦN `giay` NHẤT CỦA CÙNG MỘT NGUỒN, trong phạm vi `dungSaiS` giây.
 *
 * CÙNG MỘT NGUỒN LÀ MỘT BẤT BIẾN, KHÔNG PHẢI MỘT LỰA CHỌN: mọi đường xoá cache (`clearThumbs`,
 * `clearThumbsFor`) đều `baoTin` theo khoá, mà khoá của ô và khoá của ảnh tạm khi ấy dùng chung
 * một `path` ⇒ ô luôn được đánh thức đúng lúc ảnh tạm của nó bị thu hồi. Cho phép mượn ảnh của
 * nguồn khác là tự tay bẻ gãy lưới an toàn ấy — chưa kể nó sẽ bày cảnh của phim khác.
 *
 * Tìm NHỊ PHÂN rồi so hai bên (`getFrameAtOrBefore` của ai-video-editor chỉ lấy bên TRÁI; ta lấy
 * gần nhất hai phía, vì ô mở đầu của một bậc mịn hơn có thể nằm TRƯỚC mọi mốc đã chụp và bên trái
 * thì rỗng).
 */
export function anhGanNhat(
  sourcePath: string,
  giay: number,
  dungSaiS: number,
): { key: ThumbKey; url: string } | null {
  if (!sourcePath || !(dungSaiS > 0)) return null;
  const ds = mocTheoNguon.get(sourcePath);
  if (!ds || ds.length === 0) return null;
  let lo = 0;
  let hi = ds.length;
  while (lo < hi) {
    const giua = (lo + hi) >> 1;
    if (ds[giua] < giay) lo = giua + 1;
    else hi = giua;
  }
  let tot = -1;
  let lech = Infinity;
  for (const i of [lo - 1, lo]) {
    if (i < 0 || i >= ds.length) continue;
    const d = Math.abs(ds[i] - giay);
    if (d < lech) { lech = d; tot = i; }
  }
  if (tot < 0 || lech > dungSaiS) return null;
  const key = thumbKey(sourcePath, ds[tot]);
  const url = cache.get(key);
  if (typeof url !== 'string') return null;
  return { key, url };
}

/**
 * HAI BẬC ƯU TIÊN, KHÔNG BA (thêm 09/09 cho dải filmstrip — mũi A).
 *
 * Trước mũi này mỗi thẻ xin ĐÚNG MỘT ô ảnh, nên hàng chờ FIFO thuần là đủ. Dải filmstrip đổi con
 * số ấy: một thẻ xin tới vài chục ô. Với FIFO thuần, thẻ #1 nuốt trọn hàng bằng 30 ô của nó rồi
 * mới tới lượt ô ĐẦU của thẻ #2 — tức người dùng ngồi nhìn 29 ô lấp dần một thẻ trong khi cả dải
 * còn lại trống trơn. Đo thô: 8 thẻ × 30 ô × ~50 ms = 12 giây tới ô đầu của thẻ cuối.
 *
 * Nên: ô ĐẦU của mỗi thẻ đi bậc `UU_TIEN_MOC` (0, mặc định — y hệt đường cũ), phần thân dải đi
 * bậc `UU_TIEN_DAI` (1). Chèn giữ FIFO TRONG từng bậc, chỉ xếp cả bậc 0 lên trước bậc 1. Mọi lời
 * gọi cũ không truyền tham số nên thứ tự của chúng không đổi một ly — gate «worker nạp đúng hai
 * URL theo thứ tự» vẫn đọc đúng cái nó vẫn đọc.
 */
export const UU_TIEN_MOC = 0;
export const UU_TIEN_DAI = 1;

type Viec = {
  key: ThumbKey;
  url: string;
  path: string;
  giay: number;
  generation: number;
  sourceGeneration: number;
  uuTien: number;
};
const hangCho: Viec[] = [];

/**
 * SỔ ĐẾM NGƯỜI XIN, theo khoá — `requestThumb` cộng, `cancelPending` trừ.
 *
 * WHY COUNT (a filmstrip problem that one-tile-per-card never had): the sampling grid is anchored at
 * second 0 of the SOURCE, so two adjacent clips cut from the same master can request the SAME key
 * `${path}|${second}` — that is where the cache saves work. A `cancelPending` that withdraws by key
 * alone lets clip A, scrolling off screen, withdraw a job that MOUNTED clip B is still waiting for,
 * and B has no way to ask again (the hook only asks when deps change) ⇒ a tile left empty FOR THE
 * WHOLE SESSION. Same shape as the trap `ghiCache` had to learn (`docs/BAY-CHUNG.md` §C-36):
 * never withdraw something another consumer is still using.
 *
 * KHÔNG dùng `nguoiNghe` làm thước thay cho sổ này: React dọn effect (chỗ gọi `cancelPending`)
 * TRƯỚC khi `useSyncExternalStore` huỷ đăng ký, nên lúc hỏi thì chính kẻ sắp đi vẫn còn trong
 * `nguoiNghe` — hỏi nó thì không bao giờ rút được ai, kể cả người xin cuối cùng.
 */
const soXin = new Map<ThumbKey, number>();
let dangChay = false;
let soLuotTamDungKhiNhap = 0;
let henChay: number | null = null;

/**
 * Nạp nhiều source là việc ưu tiên. Thumbnail được xếp hàng nhưng không tranh decoder
 * với probe/preview; khi lô nạp xong, bộ đệm nhỏ cho webview kịp vẽ xong một khung.
 */
export function tamDungThumbnailKhiNhap(tamDung: boolean): void {
  soLuotTamDungKhiNhap = tamDung
    ? soLuotTamDungKhiNhap + 1
    : Math.max(0, soLuotTamDungKhiNhap - 1);
  if (biChan() || typeof window === 'undefined' || hangCho.length === 0) return;
  henChayLai();
}

/** Timeline đang phát — worker không được tranh decoder với khung đang trình. */
let dangPhat = false;

/**
 * Cờ «đang phát» (hiệu năng 04/09). Store nối cờ này qua `useStore.subscribe` — MỘT chỗ cho mọi
 * đường ghi `isPlaying`; file này vẫn không biết gì về store (xem lý do ở `useSegmentThumbnail`).
 * Dừng phát thì hàng chờ tự chạy lại sau một nhịp ngắn, cho webview vẽ xong khung dừng trước.
 */
export function setDangPhat(dang: boolean): void {
  if (dangPhat === dang) return;
  dangPhat = dang;
  if (biChan() || typeof window === 'undefined' || hangCho.length === 0) return;
  henChayLai();
}

/** Hàng chờ đang bị chặn — vì đang nạp lô nguồn, hoặc vì timeline đang phát. */
function biChan(): boolean {
  return soLuotTamDungKhiNhap > 0 || dangPhat;
}

function henChayLai(): void {
  if (henChay !== null) window.clearTimeout(henChay);
  henChay = window.setTimeout(() => {
    henChay = null;
    void chayHangCho();
  }, 180);
}

/** Nhả một blob: URL — dataURL (đường dự phòng) không có gì để nhả. */
function nhaAnh(giaTri: string | null | undefined): void {
  if (typeof giaTri === 'string' && giaTri.startsWith('blob:')) {
    try {
      URL.revokeObjectURL(giaTri);
    } catch {
      // Môi trường không có URL.revokeObjectURL (gate Node cũ) — không có gì để rò.
    }
  }
}
/** Mỗi lần Clear Project tăng đời; promise thuộc đời cũ không còn quyền ghi cache. */
let generation = 0;
/** Remove/replace một source cũng vô hiệu riêng các việc đang bay của source đó. */
const sourceGenerations = new Map<string, number>();

let worker: HTMLVideoElement | null = null;
let hpHuyWorker = 0;
let canvas: HTMLCanvasElement | null = null;

function viecConHieuLuc(viec: Viec): boolean {
  return (
    viec.generation === generation &&
    viec.sourceGeneration === (sourceGenerations.get(viec.path) ?? 0)
  );
}

/**
 * SÀN SEEK — «0 → 0 không phải một cú seek», nên mọi lời xin dưới mốc này đều rơi về đúng nó.
 *
 * Con số vốn nằm trần trong `chayHangCho`; nó được đặt tên vì `tinhDaiAnh` nay phải BIẾT nó: hai
 * ô liền nhau của một dải zoom rất gần, cả hai xin dưới sàn, sẽ cùng seek về đây và cho HAI Ô
 * GIỐNG HỆT — đúng cái dải phim cấm. Biết sàn thì dải gộp chúng lại thành một ô rộng gấp đôi thay
 * vì in cùng một khung hai lần.
 */
export const SAN_SEEK_S = 0.04;

export function thumbKey(sourcePath: string, startTime: number): ThumbKey {
  // Làm tròn 10 ms: kéo mép clip rung tay vài phần nghìn giây không được phép đốt hàng đợi.
  return `${sourcePath}|${startTime.toFixed(2)}`;
}

export function getThumb(key: ThumbKey): string | null | undefined {
  const co = cache.get(key);
  if (co !== undefined) {
    // Chạm vào là mới lại — Map giữ thứ tự chèn nên xoá rồi đặt lại chính là LRU.
    cache.delete(key);
    cache.set(key, co);
  }
  return co;
}

export function subscribe(key: ThumbKey, cb: () => void): () => void {
  let bo = nguoiNghe.get(key);
  if (!bo) {
    bo = new Set();
    nguoiNghe.set(key, bo);
  }
  bo.add(cb);
  return () => {
    bo!.delete(cb);
    if (bo!.size === 0) nguoiNghe.delete(key);
  };
}

function baoTin(key: ThumbKey): void {
  const bo = nguoiNghe.get(key);
  if (!bo) return;
  for (const cb of bo) cb();
}

function ghiCache(key: ThumbKey, giaTri: string | null): void {
  // Ghi đè (hai việc cùng khoá lọt qua kẽ `cache.has`) thì nhả bản cũ, không để nó mồ côi.
  const cu = cache.get(key);
  if (cu !== giaTri) nhaAnh(cu);
  cache.set(key, giaTri);
  // Sổ mốc chỉ giữ khoá CÓ ẢNH THẬT: một khoá null là «đã thử và hỏng», mượn nó về bày là bày
  // một `src` rỗng. Ghi đè null lên một khoá từng có ảnh thì phải gỡ khỏi sổ.
  if (typeof giaTri === 'string') chenMoc(key);
  else goMoc(key);
  while (cache.size > TRAN_CACHE) {
    /*
     * THE LRU MUST NOT EVICT A TILE THAT IS ON DISPLAY — `docs/BAY-CHUNG.md` §C-36 (never
     * revoke an objectURL a consumer is using).
     *
     * Taking `cache.keys().next().value` (the OLDEST entry) and calling `revokeObjectURL` at once,
     * without asking who uses it and without `baoTin` for the evicted key, was measured in a real
     * WKWebView (`scripts/tukiem/chay-do-thumb.mjs`) to cause:
     *   · mounted elements keep the old `src` because nobody tells them ⇒ **8/8 on-screen tiles
     *     point at a dead blob: URL** (`fetch(src)` throws «Load failed»). The image survives until
     *     WebKit must reload it; then it is a BROKEN TILE — the «black tile with a grey dot»;
     *   · and nothing heals it: `useSegmentThumbnail` only asks again when deps change.
     *
     * So eviction SKIPS every key that still has listeners (`nguoiNghe` = exactly the mounted
     * elements, registered/unregistered by `useSyncExternalStore` with their lifetime). If the whole
     * cache is on display, better to EXCEED the ceiling — it only stops garbage, and the number of
     * mounted elements is already bounded (the virtualiser sees to that). Also skip the key JUST
     * WRITTEN: `Map.set` on an existing key does NOT move it to the end, so the tile just captured
     * may be the oldest and evict itself.
     */
    let cuNhat: ThumbKey | undefined;
    for (const k of cache.keys()) {
      // `dangBay` là điều kiện THỨ HAI, thêm cùng ảnh tạm: một ô có thể đang BÀY khoá k mà không
      // NGHE nó (nó chỉ nghe khoá của chính nó). Thiếu vế này là thu hồi một blob đang trên màn.
      if (k === key || nguoiNghe.has(k) || dangBay.has(k)) continue;
      cuNhat = k;
      break;
    }
    if (cuNhat === undefined) break;
    nhaAnh(cache.get(cuNhat));
    cache.delete(cuNhat);
    goMoc(cuNhat);
  }
  baoTin(key);
}

/**
 * Chờ worker đọc xong metadata trước khi seek.
 *
 * BUG BẮT ĐƯỢC LÚC NGHIỆM THU 20/08: gán `currentTime` khi phần tử còn ở readyState 0 thì trình
 * duyệt LẶNG LẼ BỎ QUA cú seek — không lỗi, không sự kiện, và rVFC dĩ nhiên không bao giờ bắn;
 * mọi ô ảnh đều hết giờ sau 1,5 s rồi bị đánh dấu hỏng vĩnh viễn. Phần tử preview không gặp
 * chuyện này vì nó seek từ trong `loadedmetadata`, còn worker ở đây tự nạp src nên phải tự chờ.
 */
function choTrangThaiMedia(
  v: HTMLVideoElement,
  readyState: number,
  events: readonly string[],
  hanMs: number = HET_GIO_MS,
): Promise<boolean> {
  if (v.readyState >= readyState) return Promise.resolve(true);
  return new Promise((res) => {
    let xong = false;
    const don = () => {
      window.clearTimeout(het);
      for (const event of events) v.removeEventListener(event, ok);
      v.removeEventListener('error', hong);
    };
    const ket = (giaTri: boolean) => {
      if (xong) return;
      xong = true;
      don();
      res(giaTri);
    };
    const het = window.setTimeout(() => {
      ket(false);
    }, hanMs);
    const ok = () => ket(v.readyState >= readyState);
    const hong = () => ket(false);
    for (const event of events) v.addEventListener(event, ok);
    v.addEventListener('error', hong);
  });
}

/**
 * URL mà ta vừa GÁN cho worker — KHÔNG phải `worker.src` (getter). Getter trả URL đã resolve
 * (ví dụ `http://asset.localhost/path`), còn ta truyền vào là `asset://localhost/path` — scheme
 * khác → so sánh luôn là `!==` → mỗi item trong hàng đợi gán lại src cho CÙNG file → phải chờ
 * metadata lại → đôi khi browser không fire `loadedmetadata` kịp → timeout 1,5 s → ô ảnh null.
 * Hậu quả: mọi clip lấy khung đầu tiên của bất kỳ file nào nạp kịp, hoặc trống.
 *
 * Bug 31/08: «add 4 video khác nhau, thumbnail timeline giống hệt nhau».
 */
let workerCurrentUrl: string | null = null;

/**
 * Vân tay của khung ĐÃ ĐƯỢC ĐÓNG DẤU gần nhất cho `workerCurrentUrl`. Đây là trí nhớ mà phép
 * «khung này có phải khung cũ không» dựa vào — nên nó phải chết cùng lúc với phần tử worker: một
 * nguồn khác thì khung cũ của nguồn trước không còn nghĩa gì để so.
 */
let vanKhungCuoi: string | null = null;

function huyWorkerNgay(v: HTMLVideoElement): void {
  v.pause();
  v.removeAttribute('src');
  v.load();
  v.remove();
}

function taoWorker(): HTMLVideoElement {
  const v = document.createElement('video');
  v.preload = 'metadata';
  v.muted = true;
  v.playsInline = true;
  // Ngoài màn hình chứ không `display:none`: một phần tử không được bố trí thì WebKit có quyền
  // không cấp decoder cho nó, và rVFC sẽ không bao giờ bắn.
  v.style.cssText = 'position:absolute;left:-9999px;top:0;width:2px;height:2px;opacity:0';
  document.body.appendChild(v);
  return v;
}

/**
 * ═══════════════════════════════════════════════════════════════════════════════════════════════
 * CHỜ NGUỒN CÓ MỘT KHUNG TRÌNH ĐƯỢC — hạn NGẮN, và cú chờ này là bản sửa hiệu năng 09/09
 * ═══════════════════════════════════════════════════════════════════════════════════════════════
 *
 * ĐO ĐƯỢC, KHÔNG SUY (`scripts/tukiem/chay-do-veanh.mjs`, WKWebView thật của bản dev, năm nguồn
 * 4K · 1080 ngang · 1080 dọc · 720 · 1080, hai lượt độc lập):
 *
 *   cánh tay                          cú `drawImage` ĐẦU TIÊN (chặn luồng chính)
 *   A0 «vẽ ngay sau seeked» ........... 403 ms trung bình — 1001 ms ở 3/5 nguồn
 *   A1 «nhường một tác vụ setTimeout» . 402 ms — KHÔNG ĐỠ GÌ
 *   A2 «nhường hai khung rAF» ......... 0,0 ms, nhưng tốn 25 ms nhường
 *   A3 «chờ HAVE_CURRENT_DATA» ........ 0,0 ms, tốn 5 ms chờ ⇐ CHỌN CÁI NÀY
 *   A4 «dùng lại phần tử, đổi src» .... 1001 ms ở 5/5 — TỆ HƠN, không phải đường lui
 *
 * ĐỌC BẢNG ẤY CHO ĐÚNG. Con số 1001 ms lặp lại y hệt trên các khổ chênh nhau CHÍN LẦN số pixel;
 * một phép giải mã không bao giờ có hình dạng đó, một cái ĐỒNG HỒ CHỜ thì có. `drawImage` gọi
 * trên phần tử chưa có khung nào để đưa thì WebKit CHẶN LUỒNG CHÍNH cho tới khi hết một đồng hồ
 * ~1 giây. Đây chính là «khe rAF dài nhất 1014-1022 ms» mà mũi DO-3 đo được lúc cuộn — tức đúng
 * cái Boss gọi là «giật, không mượt».
 *
 * AND `readyState` IS A LYING WITNESS HERE: all five arms read `readyState = 4` just BEFORE the draw,
 * including draws that took 1001 ms. So the wait must be for the `loadeddata` EVENT right after
 * `loadedmetadata` — the same family as `docs/BAY-FAST-CUT.md` §C-46 («don't ask readyState, wait
 * for the event»), only on the LOAD path instead of the SEEK path. `choSeek` is untouched.
 *
 * HAI ĐIỀU CỦA CÚ CHỜ NÀY, cả hai đều cố ý:
 *   · Nó là `await` trên một sự kiện, KHÔNG chặn luồng chính — rAF vẫn chạy suốt 5 ms ấy. Đổi một
 *     khối chặn 1 giây lấy một cú nhường 5 ms mới là chỗ «mượt» sinh ra, chứ không phải ở tổng.
 *   · Hạn RIÊNG và NGẮN, không dùng `HET_GIO_MS` 1,5 s. Vì sao phải bó: nguồn nào KHÔNG bao giờ
 *     tới HAVE_CURRENT_DATA thì ta chờ hết hạn RỒI VẪN vẽ (đúng đường cũ) — hạn ấy CỘNG THÊM vào
 *     cái giá cũ chứ không thay nó. Hết hạn KHÔNG phải lỗi: `veKhung` + cửa `coNoiDung` vẫn là
 *     trọng tài, y như trước bản sửa này.
 *
 * CON SỐ 250 ms LẤY TỪ ĐÂU — ba mốc đo, không phải một con số cho đẹp:
 *   · 9 ms — lượt chờ TỆ NHẤT trong 10 lượt nạp của `chay-do-veanh.mjs` (5 nguồn × 2 cánh tay,
 *     có cả 4K 58 MB). 250 ms rộng gấp 28 lần.
 *   · 180-193 ms — một lượt xin dải byte LẠNH qua `asset://` (số đo của mũi DO-2 trên master
 *     636 MB). Hạn phải phủ được nó, nếu không thì đúng file to của Boss là ca duy nhất rơi vào
 *     đường lui — tức bó quá tay thì hỏng đúng chỗ cần nhất.
 *   · 1000 ms — cái giá đang mua bảo hiểm. Hạn bằng một phần tư nó, nên ca xấu nhất (chờ hết hạn
 *     RỒI vẫn ăn đồng hồ) là 1250 ms so với 1000 ms hôm nay: đắt thêm 25 % ở ca chưa từng đo
 *     thấy, đổi lấy 1000 ms → 5 ms ở ca đo được 10/10 lượt.
 */
const HAN_CHO_KHUNG_MS = 250;

/**
 * Nạp đúng nguồn và chỉ trả worker sau khi metadata của CHÍNH nguồn ấy đã về.
 *
 * Khi URL đổi phải đổi luôn element, không chỉ thay `src`. WebKit có thể giữ pixel cuối của
 * decoder cũ trong element sau `loadstart`; nếu nguồn mới cũng xin thời điểm 0 thì không có cú
 * seek thật nào để thay pixel đó. Canvas vì thế chụp lại hình nguồn đầu tiên cho mọi video.
 *
 * ĐÃ ĐO VÀ ĐÃ LOẠI đường «giữ một pool phần tử, chỉ đổi src» mà nhìn thì rất hợp lý: cánh tay A4
 * ở khối trên cho cú vẽ đầu tốn 1001 ms ở CẢ NĂM nguồn, tức tệ hơn hẳn đường dựng lại phần tử.
 * Cái giá ấy tính theo LƯỢT NẠP NGUỒN, không theo phần tử — nên giữ phần tử không mua được gì,
 * mà lại phải trả bằng đúng thứ điều 3 đầu file cấm (pipeline thứ hai mở trên master khổng lồ).
 */
async function layWorker(url: string): Promise<HTMLVideoElement | null> {
  window.clearTimeout(hpHuyWorker);
  if (worker && workerCurrentUrl === url) {
    const ok = await choTrangThaiMedia(
      worker,
      HTMLMediaElement.HAVE_METADATA,
      ['loadedmetadata', 'durationchange'],
    );
    return ok ? worker : null;
  }

  if (worker) huyWorkerNgay(worker);
  const v = taoWorker();
  worker = v;
  workerCurrentUrl = url;
  // Phần tử mới ⇒ chưa có khung nào của nguồn này được đóng dấu; trí nhớ cũ là của nguồn khác.
  vanKhungCuoi = null;
  // Gắn listener TRƯỚC khi gán src: file asset cục bộ có thể phát loadedmetadata ngay trong
  // cùng một vòng event; gắn sau `load()` là bỏ lỡ nó rồi đợi timeout.
  const metadata = choTrangThaiMedia(
    v,
    HTMLMediaElement.HAVE_METADATA,
    ['loadedmetadata', 'durationchange'],
  );
  v.src = url;
  v.load();
  if (await metadata) {
    /*
     * HAI LỜI CHỜ RỜI, KHÔNG GỘP LÀM MỘT — và đây là chỗ dễ viết sai nhất của cả bản sửa.
     * `choTrangThaiMedia` kết thúc ở SỰ KIỆN ĐẦU TIÊN nó nghe được, rồi mới hỏi `readyState`.
     * Xin readyState 2 mà nghe `loadedmetadata` thì nó về NGAY với `false` lúc readyState còn 1 —
     * tức không chờ gì cả mà lại tưởng đã chờ. Nên mốc metadata nghe nhóm sự kiện của metadata,
     * mốc «có khung» nghe nhóm sự kiện của dữ liệu.
     *
     * Giá trị trả về CỐ Ý BỊ BỎ: hết hạn thì vẫn vẽ, xem khối chú thích của `HAN_CHO_KHUNG_MS`.
     */
    await choTrangThaiMedia(
      v,
      HTMLMediaElement.HAVE_CURRENT_DATA,
      ['loadeddata', 'canplay', 'canplaythrough'],
      HAN_CHO_KHUNG_MS,
    );
    return v;
  }
  if (worker === v) {
    worker = null;
    workerCurrentUrl = null;
    vanKhungCuoi = null;
  }
  huyWorkerNgay(v);
  return null;
}

function henHuyWorker(): void {
  window.clearTimeout(hpHuyWorker);
  hpHuyWorker = window.setTimeout(() => {
    const v = worker;
    worker = null;
    workerCurrentUrl = null;
    vanKhungCuoi = null;
    if (!v) return;
    // Đúng bộ ba của VideoPlayer khi buông một nguồn: dừng, gỡ src, rồi `load()` để media stack
    // thật sự nhả tài nguyên. Thiếu `load()` là phần tử vẫn giữ bộ đệm của file.
    huyWorkerNgay(v);
  }, RANH_ROI_HUY_MS);
}

function layCanvas(rong: number, cao: number): HTMLCanvasElement {
  if (!canvas) {
    canvas = document.createElement('canvas');
    // Làm nóng một lần: lần mã hoá JPEG đầu tiên của một canvas tốn hơn hẳn các lần sau.
    // `toBlob` chạy nền nên lần nóng máy này không chặn ai; kết quả bị vứt, không tạo URL.
    canvas.width = rong;
    canvas.height = cao;
    const ctx = canvas.getContext('2d');
    ctx?.fillRect(0, 0, 1, 1);
    try {
      canvas.toBlob(() => {}, 'image/jpeg', 0.7);
    } catch {
      // Môi trường không có toBlob — đường dự phòng `toDataURL` trong `chup` lo phần còn lại.
    }
  }
  // Gán lại width/height là XOÁ SẠCH canvas — đúng thứ ta muốn trước mỗi lần vẽ, và chỉ tốn khi
  // khổ thật sự đổi (đổi nguồn), chứ không phải mỗi ô.
  if (canvas.width !== rong || canvas.height !== cao) {
    canvas.width = rong;
    canvas.height = cao;
  }
  return canvas;
}

/**
 * Khung vừa chụp đã có ảnh chưa — hỏi TẤM ẢNH chứ không hỏi sự kiện.
 *
 * `seeked` bắn trước khi khung được giải mã (đo được: ô chụp lúc đó ra 1.395 byte thay vì 5.263),
 * còn `requestVideoFrameCallback` thì KHÔNG BAO GIỜ bắn cho phần tử worker nằm ngoài màn hình —
 * đo 20/08 trên cả ba kiểu bố trí (ngoài màn hình, trong màn hình 2×2, trong màn hình 160×90):
 * cả ba đều readyState 4 và `seeked` đúng hạn, nhưng rVFC im lặng. Nên trọng tài là pixel.
 *
 * TIÊU CHÍ LÀ «KHÔNG ĐEN TUYỀN», KHÔNG PHẢI «ĐỦ TƯƠNG PHẢN». Bản đầu đo độ chênh sáng và đòi > 6:
 * nó loại luôn một khung hợp lệ có nền phẳng (đúng cái video thử, và cũng đúng cảnh quay phông
 * trơn của studio). Khung chưa giải mã là toàn số 0; chỉ cần một pixel sáng hơn ngưỡng nhiễu là
 * đã có ảnh. Cái giá: một cảnh ĐEN THẬT sẽ bị coi là hỏng và ô ảnh để trống — thà thiếu một ô
 * còn hơn dán một ô đen thui rồi bảo đó là khung đầu.
 */
function coNoiDung(d: Uint8ClampedArray): boolean {
  // Lấy mẫu thưa (mỗi 40 pixel) — rẻ hơn 20 lần và đủ để bắt bất kỳ mảng sáng nào.
  for (let i = 0; i < d.length; i += 160) {
    if (d[i] > 4 || d[i + 1] > 4 || d[i + 2] > 4) return true;
  }
  return false;
}

/**
 * VÂN TAY CỦA KHUNG VỪA VẼ — thước duy nhất trả lời được «đã đổi khung chưa».
 *
 * `seeked` chứng minh cú seek đã về đích, KHÔNG chứng minh phần tử đã trình pixel mới (chính chú
 * thích của `coNoiDung` đã đo điều đó: chụp ngay lúc `seeked` ra 1.395 byte thay vì 5.263). Và
 * `coNoiDung` chỉ phân biệt được «đen tuyền» với «có ảnh» — nó KHÔNG phân biệt được khung MỚI với
 * khung CŨ, nên một khung cũ hợp lệ đi lọt và được đóng dấu cho clip kế tiếp. Đây là con số đã
 * bắt được bệnh: bốn clip cắt từ một thang xám sáu bậc (20·60·100·140·180·220) ở giây 0/6/12/18
 * đều trả về `lumaTb = 19,06` — tức CẢ BỐN là khung giây 0.
 *
 * Không phải hàm băm mật mã: chỉ cần đổi khi ảnh đổi. Lấy mẫu cùng nhịp với `coNoiDung` để hai
 * phép đi chung một lượt đọc `ImageData`.
 */
function vanTay(d: Uint8ClampedArray): string {
  let tong = 0;
  let tron = 0;
  for (let i = 0; i < d.length; i += 160) {
    tong = (tong + d[i] + d[i + 1] * 3 + d[i + 2] * 7) >>> 0;
    tron = (Math.imul(tron, 31) + tong) >>> 0;
  }
  return `${tong}:${tron}`;
}

/**
 * `canvas.toBlob` CÓ BIÊN: trình duyệt hứa gọi callback, nhưng một canvas nhiễm bẩn ném ngay
 * (SecurityError, bắt được), còn môi trường giả có thể im lặng không gọi — một promise treo là
 * cả hàng chờ treo (pump một luồng). Hết `HET_GIO_MS` thì coi như hỏng, đúng lệ của cả file.
 */
function toBlobCoBien(c: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise((res) => {
    let xong = false;
    const ket = (b: Blob | null) => {
      if (xong) return;
      xong = true;
      window.clearTimeout(het);
      res(b);
    };
    const het = window.setTimeout(() => ket(null), HET_GIO_MS);
    try {
      c.toBlob((b) => ket(b), 'image/jpeg', 0.7);
    } catch {
      // Canvas nhiễm bẩn (nguồn khác gốc, không có CORS) — hỏng vĩnh viễn với nguồn này.
      ket(null);
    }
  });
}

/**
 * VẼ khung đang trình của worker lên canvas dùng chung, giữ NGUYÊN tỉ lệ nguồn — không cắt cạnh
 * nào. Trả VÂN TAY của khung, hoặc null khi chưa có ảnh (đen tuyền / chưa vẽ được).
 *
 * TÁCH LÀM HAI (vẽ · mã hoá) từ 08/09, và đó không phải chuyện gọn mã: bản cũ mã hoá NGAY trong
 * mỗi lượt thử, nên mọi lượt bị loại đều đã kịp đẻ ra một `createObjectURL` phải nhớ đi nhả —
 * đúng loại sổ lệch mà gate «tạo == thu hồi» sinh ra để chặn. Nay chỉ khung ĐƯỢC NHẬN mới tốn
 * một lần mã hoá và một URL.
 */
function veKhung(v: HTMLVideoElement): string | null {
  if (!v.videoWidth || !v.videoHeight) return null;
  const tiLe = v.videoWidth / v.videoHeight;
  const rong = tiLe >= 1 ? CANH_DAI : Math.max(1, Math.round(CANH_DAI * tiLe));
  const cao = tiLe >= 1 ? Math.max(1, Math.round(CANH_DAI / tiLe)) : CANH_DAI;
  const c = layCanvas(rong, cao);
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  ctx.drawImage(v, 0, 0, rong, cao);
  let d: Uint8ClampedArray;
  try {
    d = ctx.getImageData(0, 0, rong, cao).data;
  } catch {
    // Canvas nhiễm bẩn (nguồn khác gốc, không CORS) — `toBlob` bên dưới cũng sẽ ném; hỏng ở đây
    // là hỏng sớm hơn một nhịp, không đổi kết cục.
    return null;
  }
  if (!coNoiDung(d)) return null;
  return vanTay(d);
}

/**
 * Mã hoá canvas VỪA VẼ thành blob: URL (đường chính) hoặc dataURL (dự phòng khi thiếu
 * toBlob/createObjectURL). Chỉ gọi sau khi `veKhung` đã nhận khung.
 */
async function maHoaKhung(): Promise<string | null> {
  const c = canvas;
  if (!c) return null;
  const coBlob =
    typeof c.toBlob === 'function' &&
    typeof URL !== 'undefined' &&
    typeof URL.createObjectURL === 'function';
  if (!coBlob) {
    try {
      return c.toDataURL('image/jpeg', 0.7);
    } catch {
      return null;
    }
  }
  const blob = await toBlobCoBien(c);
  if (!blob) return null;
  try {
    return URL.createObjectURL(blob);
  } catch {
    return null;
  }
}

/**
 * ═══════════════════════════════════════════════════════════════════════════════════════════════
 * ĐỢI CÚ SEEK VỀ ĐÍCH — CHỜ SỰ KIỆN `seeked`, TUYỆT ĐỐI KHÔNG CHỜ `readyState`
 * ═══════════════════════════════════════════════════════════════════════════════════════════════
 *
 * ĐÂY LÀ GỐC CỦA BỆNH «MỌI CLIP CỦA MỘT NGUỒN ĐEO CHUNG MỘT KHUNG» (Boss báo 07/09 và 08/09).
 *
 * Bản cũ chờ bằng `choTrangThaiMedia(v, HAVE_CURRENT_DATA, …)`, mà hàm ấy mở đầu bằng
 * `if (v.readyState >= readyState) return Promise.resolve(true)`. Sau ô ảnh ĐẦU TIÊN của một
 * nguồn, phần tử worker đứng ở readyState 4 và không bao giờ tụt xuống nữa — nên từ ô thứ hai
 * trở đi lời hứa ấy về NGAY, trước cả khi cú seek kịp bắt đầu. `chup` vì thế vẽ lại KHUNG CŨ,
 * `coNoiDung` thấy có ảnh nên nhận, và ô ảnh của clip thứ hai/ba/tư là khung của clip THỨ NHẤT.
 *
 * ĐO ĐƯỢC, KHÔNG SUY: thang xám sáu bậc 4 giây (mức 20·60·100·140·180·220), cắt thành bốn clip ở
 * giây 0/6/12/18 — bốn ô ảnh đều ra `lumaTb = 19,06` (bậc đầu). Sau bản sửa: 19 · 59 · 139 · 219.
 * Và đó cũng là lý do nguồn NGANG của Boss ra ĐEN còn nguồn DỌC thì đẹp: khung đầu của nguồn ấy
 * là một cú mở từ đen (fade / leader), rồi CẢ SÁU clip của nó thừa kế đúng khung đen ấy. Tỉ lệ
 * khung hình chưa bao giờ là biến số — nó chỉ là cái tên Boss dùng để chỉ nguồn bị bệnh.
 *
 * `seeked` là sự kiện DUY NHẤT nói được «đồng hồ đã tới đích»; `loadeddata`/`canplay` chỉ nói về
 * bộ đệm và cả hai đã bắn xong từ lâu ở lượt trước. Cú gán `currentTime` nằm BÊN TRONG promise,
 * sau khi listener đã gắn: file asset cục bộ có thể seek xong ngay trong cùng một vòng event.
 */
function choSeek(v: HTMLVideoElement, dich: number): Promise<boolean | null> {
  // Đã đứng đúng chỗ và đã có khung: không có cú seek nào để chờ (WebKit không hứa bắn `seeked`
  // cho một cú gán không dời đồng hồ — chờ nó là chờ tới hết giờ).
  if (v.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && Math.abs(v.currentTime - dich) < 1e-3) {
    return Promise.resolve(true);
  }
  return new Promise((res) => {
    let xong = false;
    const don = () => {
      window.clearTimeout(het);
      v.removeEventListener('seeked', ok);
      v.removeEventListener('error', hong);
    };
    const ket = (giaTri: boolean | null) => {
      if (xong) return;
      xong = true;
      don();
      res(giaTri);
    };
    // Hết giờ thì vẫn cho chụp thử: vân tay ở vòng lặp gọi là lưới an toàn thứ hai, còn bỏ trắng
    // một ô vì máy chậm thì không ai được lợi.
    const het = window.setTimeout(
      () => ket(v.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA),
      HET_GIO_MS,
    );
    const ok = () => ket(v.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA);
    const hong = () => ket(false);
    v.addEventListener('seeked', ok);
    v.addEventListener('error', hong);
    try {
      v.currentTime = dich;
    } catch {
      ket(null);
    }
  });
}

async function chayHangCho(): Promise<void> {
  if (dangChay || biChan()) return;
  dangChay = true;
  try {
    // Nếu người dùng bắt đầu nạp một lô (hoặc bấm phát) trong khi worker đang xử lý, hoàn tất
    // đúng việc đang cầm rồi nhường; không ăn tiếp cả hàng chỉ vì worker đã khởi động trước cờ.
    while (hangCho.length > 0 && !biChan()) {
      const viec = hangCho.shift()!;
      if (!viecConHieuLuc(viec)) continue;
      if (cache.has(viec.key)) continue;
      const v = await layWorker(viec.url);
      if (!viecConHieuLuc(viec)) continue;
      if (!v) {
        ghiCache(viec.key, null);
        continue;
      }
      if (worker !== v || workerCurrentUrl !== viec.url) continue;
      /*
       * CHỜ ẢNH THẬT, KHÔNG CHỜ SỰ KIỆN.
       *
       * Đã thử `requestVideoFrameCallback` như bản vẽ đề nghị và nó KHÔNG BẮN cho worker này:
       * phần tử nằm ngoài màn hình nên trình duyệt không «trình» khung nào cả, dù đã giải mã —
       * mọi ô ảnh hết giờ sau 1,5 s (đo 20/08). `seeked` thì ngược lại: bắn quá sớm, chụp ngay
       * lúc đó ra khung trống. Nên trọng tài ở đây là CHÍNH TẤM ẢNH: seek xong thì cứ chụp, và
       * chỉ nhận khi khung có nội dung (xem `coNoiDung`), tối đa vài nhịp ngắn.
       */
      // 0 → 0 không phải một seek, nên WebKit không hứa bắn `seeked`. Đẩy tối thiểu một khung
      // rất nhỏ để buộc decoder của nguồn MỚI trình pixel, rồi chờ `loadeddata`/`seeked` — bất kỳ
      // cái nào chứng minh HAVE_CURRENT_DATA. 40 ms vẫn là khung mở đầu đối với thumbnail.
      const gioiHan = Number.isFinite(v.duration) && v.duration > 0
        ? Math.max(0, v.duration - 0.001)
        : viec.giay;
      const dich = Math.min(Math.max(viec.giay, SAN_SEEK_S), gioiHan);
      const seekXong = await choSeek(v, dich);
      if (seekXong === null) {
        // Gán `currentTime` ném (nguồn không seek được) — hỏng vĩnh viễn với ô này, đúng lệ cũ.
        if (viecConHieuLuc(viec)) ghiCache(viec.key, null);
        continue;
      }
      if (!viecConHieuLuc(viec) || worker !== v || workerCurrentUrl !== viec.url) continue;

      let anh: string | null = null;
      if (seekXong) {
        /*
         * HAI CỬA, KHÔNG MỘT: khung phải CÓ ẢNH (`coNoiDung`) **và** phải KHÁC khung vừa đóng dấu
         * cho ô trước của cùng nguồn ấy (vân tay). Cửa thứ hai là cửa mới của 08/09 — `seeked` đã
         * về không có nghĩa là pixel đã đổi, và chính khe ấy là chỗ mọi clip của một nguồn thừa
         * kế khung của clip đầu tiên.
         *
         * NGÂN SÁCH RIÊNG VÀ NGẮN CHO CỬA VÂN TAY — hai lượt, không sáu. Một cảnh quay TĨNH thật
         * sự cho hai khung GIỐNG HỆT nhau ở hai giây khác nhau; với nó, mỗi lượt chờ thêm là 60 ms
         * đốt không lấy được gì, và bỏ trắng ô ảnh của nó là đổi một lỗi lấy một lỗi khác. Nên từ
         * lượt thứ ba trở đi thì NHẬN, kể cả khi vân tay trùng. Trần 6 lượt của vòng ngoài vẫn
         * dành nguyên cho ca «khung chưa có ảnh», là ca `coNoiDung` canh.
         *
         * NÓI THẲNG PHẦN CHƯA CHỨNG MINH ĐƯỢC: hai môi trường đã đo (jsdom của gate và WKWebView
         * của bản dựng) đều KHÔNG cần tới cửa này — chờ `seeked` là đủ ở cả hai. Nó đứng đây làm
         * lưới thứ hai vì `seeked` là lời hứa về ĐỒNG HỒ chứ không về PIXEL (chính chú thích của
         * `coNoiDung` đã đo được cảnh chụp-quá-sớm), và vì `coNoiDung` không bao giờ phân biệt
         * được khung CŨ hợp lệ với khung MỚI. Đừng đọc nó như một thứ đã được đo là cần thiết.
         */
        const LAN_TOI_DA = 6;
        const LAN_CHO_VAN_TAY = 2;
        for (let lan = 0; lan < LAN_TOI_DA && anh === null; lan++) {
          if (!viecConHieuLuc(viec) || worker !== v || workerCurrentUrl !== viec.url) break;
          const van = veKhung(v);
          const trung = van !== null && van === vanKhungCuoi;
          if (van !== null && (!trung || lan >= LAN_CHO_VAN_TAY)) {
            anh = await maHoaKhung();
            if (anh !== null) vanKhungCuoi = van;
          }
          if (anh === null) await new Promise((r) => window.setTimeout(r, 60));
        }
      }
      if (viecConHieuLuc(viec) && worker === v && workerCurrentUrl === viec.url) {
        ghiCache(viec.key, anh);
      } else {
        // Việc đã mất hiệu lực sau khi chụp — ảnh không vào cache thì không ai nhả nó, nhả ngay.
        nhaAnh(anh);
      }
    }
  } finally {
    dangChay = false;
    henHuyWorker();
    // Request mới có thể lọt vào đúng khe sau vòng while nhưng trước finally, lúc `dangChay`
    // còn true nên lần gọi pump của nó đã return. Tự khởi động lại để hàng mới không mắc kẹt.
    if (hangCho.length > 0 && !biChan()) void chayHangCho();
  }
}

/**
 * Xin một ô ảnh. Không trả về gì — ảnh về thì `subscribe` báo tin.
 *
 * `floorSec` là sàn seek dùng CHUNG với preview (`probe.startTimeSec` + một khung rưỡi): clip có
 * `startTime` 0 nằm trên file bắt đầu ở 0,166 s sẽ rơi đúng vùng chết nếu quên nó.
 */
export function requestThumb(
  src: { url: string; path: string },
  startTime: number,
  floorSec: number,
  uuTien: number = UU_TIEN_MOC,
): void {
  if (!src.url || !src.path) return;
  const key = thumbKey(src.path, startTime);
  // Cộng sổ TRƯỚC mọi đường thoát sớm: `cancelPending` sẽ trừ đúng một lần cho mỗi lời gọi này,
  // kể cả lời gọi trúng cache — hai vế phải cân, không thì sổ trôi.
  soXin.set(key, (soXin.get(key) ?? 0) + 1);
  if (cache.has(key)) return;
  const cu = hangCho.findIndex((v) => v.key === key);
  if (cu >= 0) {
    // Đã xếp hàng rồi: chỉ động vào khi lời xin mới GẤP HƠN (ô mốc của một thẻ vừa mount trùng
    // khoá với một ô thân dải đang nằm cuối hàng) — nâng bậc là dời nó lên, không nhân đôi việc.
    if (hangCho[cu].uuTien <= uuTien) return;
    hangCho.splice(cu, 1);
  }
  // Không rút ai để lấy chỗ — xem chú thích chỗ hằng trần cũ: mọi thẻ mounted rồi sẽ có ảnh.
  const viec: Viec = {
    key,
    url: src.url,
    path: src.path,
    giay: Math.max(startTime, floorSec),
    generation,
    sourceGeneration: sourceGenerations.get(src.path) ?? 0,
    uuTien,
  };
  // Chèn TRƯỚC việc đầu tiên có bậc thấp hơn (số lớn hơn) — FIFO nguyên vẹn trong từng bậc.
  const cho = hangCho.findIndex((v) => v.uuTien > uuTien);
  if (cho < 0) hangCho.push(viec);
  else hangCho.splice(cho, 0, viec);
  if (!biChan()) void chayHangCho();
}

/**
 * Thẻ cuộn khỏi màn thì rút khỏi hàng — việc đang chạy vẫn chạy nốt, nó sắp xong rồi.
 *
 * TRỪ SỔ, KHÔNG RÚT THẲNG: một khoá có thể đang được nhiều ô của nhiều thẻ cùng đợi (xem `soXin`).
 * Chỉ người xin CUỐI CÙNG mới được rút việc khỏi hàng.
 */
export function cancelPending(keys: Iterable<ThumbKey>): void {
  for (const key of keys) {
    const con = (soXin.get(key) ?? 0) - 1;
    if (con > 0) {
      soXin.set(key, con);
      continue;
    }
    soXin.delete(key);
    const i = hangCho.findIndex((v) => v.key === key);
    if (i >= 0) hangCho.splice(i, 1);
  }
}

/**
 * Xoá sạch: đổi nguồn, hoặc người dùng bấm dọn không gian làm việc.
 *
 * Cache ở RAM nên «dọn sạch rác» đúng nghĩa chỉ là xoá Map và huỷ worker — không một file nào
 * còn sót trên đĩa để phải đi tìm.
 */
/**
 * Xoá cache của MỘT nguồn (Mũi M, 20/08) — cho `removeSource`: gỡ nguồn B không được đốt ô ảnh
 * của nguồn A đang hiển thị. Khoá cache là `${path}|${giây}` nên «của nguồn nào» đọc thẳng từ
 * tiền tố; worker không bị huỷ — nó tự đổi src theo việc kế tiếp (layWorker).
 */
export function clearThumbsFor(sourcePath: string): void {
  sourceGenerations.set(sourcePath, (sourceGenerations.get(sourcePath) ?? 0) + 1);
  const prefix = `${sourcePath}|`;
  for (let i = hangCho.length - 1; i >= 0; i--) {
    if (hangCho[i].key.startsWith(prefix)) hangCho.splice(i, 1);
  }
  const boKhoaXoa = [...cache.keys()].filter((k) => k.startsWith(prefix));
  for (const k of boKhoaXoa) {
    nhaAnh(cache.get(k));
    cache.delete(k);
    baoTin(k);
  }
  // Cả nguồn đi thì cả sổ mốc của nó đi — không quét từng khoá, `path` là chính khoá của sổ.
  mocTheoNguon.delete(sourcePath);
}

export function clearThumbs(): void {
  generation += 1;
  sourceGenerations.clear();
  hangCho.length = 0;
  const cacKhoa = [...cache.keys()];
  for (const k of cacKhoa) nhaAnh(cache.get(k));
  cache.clear();
  mocTheoNguon.clear();
  for (const k of cacKhoa) baoTin(k);
  // Node không có window (gate verify-multi-source gọi clearAll của store thật): không có
  // worker nào để huỷ hẹn thì cũng không có gì phải làm — đừng chết vì một cái đồng hồ ảo.
  if (typeof window === 'undefined') return;
  if (henChay !== null) window.clearTimeout(henChay);
  henChay = null;
  window.clearTimeout(hpHuyWorker);
  const v = worker;
  worker = null;
  workerCurrentUrl = null;
  vanKhungCuoi = null;
  if (v) {
    huyWorkerNgay(v);
  }
}

/**
 * Hook cho SegmentCard: trả URL ô ảnh (blob:), tự xin khi thẻ hiện ra và tự rút khỏi hàng chờ
 * khi thẻ cuộn khỏi màn.
 *
 * NHẬN THAM SỐ CHỨ KHÔNG TỰ ĐỌC STORE, và đó là chuyện đã trả giá: bản đầu gọi `useStore` ngay
 * trong file này, mà store lại import `clearThumbs` từ đây — thành vòng tròn, module nào nạp
 * trước thì export của module kia còn rỗng, và app chết ngay khi vẽ thẻ đầu tiên
 * («useSegmentThumbnail is not defined»). File này phải KHÔNG biết gì về store.
 *
 * Đặt trong services/ chứ không trong file component: React Fast Refresh nạp lại cả trang khi
 * một module non-component nằm chung file với component (laneMetrics.ts đã ghi cái giá đó).
 *
 * NHẬN HAI CHUỖI RỜI CHỨ KHÔNG NHẬN MỘT OBJECT `{url, path}`, và đây là chuyện đã làm SẬP APP
 * trên bản cài 20/08: gọi là chỗ gọi phải dựng object đó từ store, mà một selector zustand trả
 * về object mới mỗi lần chạy thì lần so sánh nào cũng ra «đã đổi» — render vô hạn, React ném
 * lỗi #185 «Maximum update depth exceeded» và cả Fast Cut chết ngay khi có clip đầu tiên trên
 * timeline. Hai tham số nguyên thuỷ thì không có gì để so sai.
 */
/**
 * LÕI DÙNG CHUNG của hai hook dưới. Trả CẢ HAI thứ: ảnh để bày, và ảnh ấy có phải ảnh THẬT của ô
 * hay chỉ là ảnh tạm mượn của hàng xóm — vì `<ODai>` phải đóng dấu điều đó lên DOM
 * (`data-filmstrip-tam`) để bàn đo còn đếm được, còn `SegmentCard` thì không bao giờ dùng tới.
 */
function useAnhO(
  url: string,
  path: string,
  startTime: number,
  floorSec: number,
  enabled: boolean,
  uuTien: number,
  /**
   * ẢNH TẠM: khi ô này chưa có ảnh của CHÍNH nó, cho phép bày ảnh đã có gần nhất của cùng nguồn
   * trong phạm vi ngần này giây. **0 = tắt, và đó là mặc định của `useSegmentThumbnail`** — mọi
   * chỗ gọi cũ (`SegmentCard` một ô, `BulkRenderModal`) không truyền tham số nên hành vi của
   * chúng không đổi một ly: thẻ một-ô chỉ được phép bày ĐÚNG khung vào của clip, mượn khung khác
   * là nói dối người dùng.
   *
   * Chỉ dải filmstrip mới bật nó, vì chỉ ở đó «ô kế bên, lệch nửa bước» mới là một câu trả lời
   * đúng: dải vốn là một chuỗi liên tục, và cái mắt đọc là DIỄN BIẾN chứ không phải một mốc.
   */
  duPhongDungSaiS: number,
): { src: string | null; tam: boolean } {
  const key = path ? thumbKey(path, startTime) : '';

  useEffect(() => {
    if (!enabled || !key || !url || !path) return;
    requestThumb({ url, path }, startTime, floorSec, uuTien);
    return () => cancelPending([key]);
  }, [enabled, key, url, path, startTime, floorSec, uuTien]);

  const anh = useSyncExternalStore(
    (cb) => (key ? subscribe(key, cb) : () => {}),
    () => (key ? getThumb(key) : undefined),
  );

  /*
   * ẢNH TẠM CHỈ ĐƯỢC TÍNH KHI ẢNH THẬT CHƯA CÓ, và phải tính TRONG THÂN HÀM chứ không trong
   * `getSnapshot` của `useSyncExternalStore`: getSnapshot phải trả về cùng một giá trị cho cùng
   * một trạng thái và không được nhận thêm nguồn thay đổi nào ngoài khoá nó đăng ký. Trộn hai
   * nguồn tin vào một snapshot là đường thẳng tới «getSnapshot should be cached».
   *
   * Hệ quả CỐ Ý: ảnh của hàng xóm về KHÔNG đánh thức ô này (nó chỉ nghe khoá của mình). Ô sẽ nâng
   * cấp khi ảnh THẬT của nó về — mà nó chắc chắn về, vì `requestThumb` ở trên đã xếp hàng. Đây
   * đúng là cách `_slot_fallback_cache` của OpenShot cư xử, và nó là cái giá đổi lấy việc không
   * phải đăng ký nghe một tập khoá thay đổi theo từng khung hình.
   */
  const tam = enabled && !anh && duPhongDungSaiS > 0 && path
    ? anhGanNhat(path, startTime, duPhongDungSaiS)
    : null;
  const tamKey = tam?.key ?? '';

  // GIỮ ẢNH TẠM KHỎI LRU trong đúng thời gian nó nằm trên màn — xem `dangBay`. Effect chạy theo
  // `tamKey`, mà khoá ấy chỉ đổi khi cache đổi, không đổi theo từng khung hình của cú kéo.
  useEffect(() => {
    if (!tamKey) return;
    giuAnhTam(tamKey);
    return () => thaAnhTam(tamKey);
  }, [tamKey]);

  if (!enabled) return { src: null, tam: false };
  if (anh) return { src: anh, tam: false };
  return { src: tam?.url ?? null, tam: tam !== null };
}

/**
 * Hook cho `SegmentCard` và `BulkRenderModal` — CHỮ KÝ KHÔNG ĐỔI, hành vi không đổi.
 * Không có ảnh tạm ở đây: một thẻ một-ô bày khung nào thì phải đúng khung ấy.
 */
export function useSegmentThumbnail(
  url: string,
  path: string,
  startTime: number,
  floorSec: number,
  enabled: boolean,
  uuTien: number = UU_TIEN_MOC,
): string | null {
  return useAnhO(url, path, startTime, floorSec, enabled, uuTien, 0).src;
}

/**
 * Hook cho MỘT Ô CỦA DẢI FILMSTRIP. Khác hook trên đúng một điều: nó được phép bày ảnh tạm của ô
 * hàng xóm trong lúc chờ ảnh của chính mình, và nó nói ra điều đó (`tam`) để thẻ đóng dấu lên DOM.
 */
export function useODaiAnh(
  url: string,
  path: string,
  giay: number,
  floorSec: number,
  uuTien: number,
  duPhongDungSaiS: number,
): { src: string | null; tam: boolean } {
  return useAnhO(url, path, giay, floorSec, true, uuTien, duPhongDungSaiS);
}


/* ═══════════════════════════════════════════════════════════════════════════════════════════════
 * HÌNH HỌC CỦA DẢI FILMSTRIP — Ô THEO TỈ LỆ NGUỒN, KHOÁ THEO ĐIỂM NHỊ PHÂN THÔ NHẤT (25/09)
 * ═══════════════════════════════════════════════════════════════════════════════════════════════
 *
 * What follows is PURE GEOMETRY: no DOM, no React, no store. It lives in the service, not in
 * `Filmstrip.tsx`, for two reasons the repo has already paid for:
 *   · a non-component module in the same file as a component makes React Fast Refresh reload the
 *     WHOLE PAGE on every edit (`laneMetrics.ts` records that cost);
 *   · a gate must be able to call it without building jsdom — the ruler stays independent of the
 *     thing measured (`docs/BAY-FAST-CUT.md` §C-47).
 *
 * ───────────────────────────────────────────────────────────────────────────────────────────────
 * LUẬT CŨ (09/09 → 2.7) VÀ VÌ SAO NÓ XÉN KHUNG
 * ───────────────────────────────────────────────────────────────────────────────────────────────
 * Ô rộng `bước × pps`, với bước làm tròn về bậc nhị phân GẦN NHẤT của `cao × tỉ lệ / pps`, và ảnh
 * `object-fit: cover`. Bước tròn thì bề rộng ô lệch khỏi một khung hình tới hệ số √2 — và cover
 * xén phần lệch ấy. Đo trên bản cài 2.7 (`check:cut:thumb:app`, thước hộp thật): ô nguồn 16:9 ra
 * 99×62 (1,59 so 1,78 — mất 10 % bề ngang), ô nguồn dọc 9:16 ra 25×62 (0,40 so 0,5625 — mất 29 %).
 * Mắt thấy khoảng GIỮA khung, không thấy khung.
 *
 * ───────────────────────────────────────────────────────────────────────────────────────────────
 * LUẬT MỚI — HAI VẾ TÁCH RỜI: HÌNH CỦA Ô, VÀ KHOÁ CỦA Ô
 * ───────────────────────────────────────────────────────────────────────────────────────────────
 * ① HÌNH: MỘT Ô = ĐÚNG MỘT KHUNG NGUỒN ở chiều cao dải. Bề rộng ô = `beRongOMucTieu` (chỗ gọi
 *    tính `cao × tỉ lệ nguồn`, sàn 24 px) — không làm tròn, không bậc. Các ô nằm liền nhau, neo
 *    vào GIÂY 0 CỦA NGUỒN với chu kỳ `D = beRongOMucTieu / pps`: ô thứ k phủ giây nguồn
 *    [k·D, (k+1)·D). Ô bị mép clip cắt ngang ở hai đầu (`overflow: hidden` của khung ngoài) như mọi
 *    filmstrip trong nghề — đó là mép CLIP, không phải xén KHUNG.
 *
 * ② KHOÁ: ô chụp ĐIỂM NHỊ PHÂN THÔ NHẤT nằm trong khoảng giây của chính nó — tức bội của 2^j
 *    với j lớn nhất (64 s, 32 s, … 1 s, ½ s, … 1/32 s) mà còn rơi vào [k·D, (k+1)·D). Ba hệ quả,
 *    cổng canh cả ba:
 *    · KHUNG Ô TRÌNH NẰM TRONG KHOẢNG GIÂY Ô PHỦ — không phải khung của ô hàng xóm (trừ khúc đầu
 *      nguồn dưới sàn seek, nơi file chưa có khung nào để trình).
 *    · ZOOM VÀO MỘT BÁT ĐỘ (pps × 2): mỗi ô cũ tách đúng làm hai ô mới, và điểm thô nhất của ô cũ
 *      vẫn là điểm thô nhất của nửa chứa nó ⇒ MỌI khoá cũ còn trên dải, chỉ nửa kia là khoá mới.
 *      ZOOM RA một bát độ: điểm thô nhất của hai ô gộp là khoá của một trong hai ⇒ 0 lần giải mã.
 *    · ZOOM LỆCH BÁT ĐỘ: khoá đổi DẦN chứ không đổi cả bộ — điểm thô (giây chẵn, bội của 2, 4 …)
 *      sống sót qua nhiều mức zoom. `check:cut:thumbnail` ⑩: một nấc +21 % (49,5 → 60 px/s, dải dọc
 *      cao 62) giải mã 8/35 ô; luật «chụp mép trái ô» ngây thơ 34/35. Cái giá so với luật cũ (không
 *      một khoá nào đổi trong một bát độ): ô MỚI xin thêm khi kéo zoom — mô phỏng tay (không phải
 *      cổng) cú kéo 4 bát độ 30 → 480 px/s trên 10–40 thẻ: 1,2–1,9 lần số lần giải mã của luật cũ.
 *      Trong lúc chờ, ô bày ẢNH TẠM của hàng xóm trong dung sai một chu kỳ (`useODaiAnh`).
 *
 * TRIM KHÔNG ĐỐT DẢI: lưới neo vào nguồn, nên kéo mép clip chỉ đổi ô nào lọt vào khung. NGOẠI LỆ
 * DUY NHẤT là ô chứa điểm VÀO: nó lấy đúng `startTime` — khung vào thật của clip, cũng chính là
 * khoá `thumbKey(path, segment.startTime)` mà thẻ một-ô vẫn dùng từ 20/08.
 *
 * Ô KHÔNG CÓ ĐIỂM NÀO CỦA RIÊNG MÌNH (zoom cực gần: chu kỳ < 1/32 s; hoặc cả ô nằm dưới sàn seek)
 * thì NHẬP vào ô trước nó: ô ấy rộng ra, ảnh vẫn `contain` (`Filmstrip.tsx`) ⇒ không xén, không
 * giãn, phần dư là nền trung tính. Cùng luật cho trần `TRAN_O_DAI` khi chỗ gọi không truyền cửa
 * sổ: chu kỳ nhân đôi, ô rộng gấp đôi, ảnh vẫn nguyên khung.
 * NGOẠI LỆ: ô ĐUÔI bị mép ra cắt còn khúc < 1/32 s không có điểm nhị phân thì KHÔNG nhập (nhập là
 * nong ô kế cuối, ảnh contain dạt giữa hộp rồi bị mép clip xén nửa khung ở zoom thường) — nó chụp
 * đầu khúc của chính nó. `check:cut:thumbnail` ⑪.
 */

/** Điểm nhị phân THÔ nhất dải còn dùng. Chặn an toàn, không phải mức. */
export const BUOC_MAX_S = 64;
/** Điểm nhị phân MỊN nhất (~31 ms) — mịn hơn thì hai ô liền nhau nhìn y hệt nhau trên mọi nguồn thật. */
export const BUOC_MIN_S = 1 / 32;
/**
 * TRẦN SỐ Ô CỦA MỘT DẢI — luật «không tạo hàng nghìn DOM nodes khi zoom».
 *
 * Ở zoom rất gần, MỘT clip có thể rộng hai vạn pixel trong khi cửa sổ nhìn chỉ 1.400. Cách đúng
 * là cắt theo cửa sổ (`cuaSoTraiPx`/`cuaSoPhaiPx`) và vùng B có sẵn hai số ấy. Trần này là lưới
 * thứ hai cho chỗ gọi KHÔNG truyền cửa sổ: thà ô rộng (ảnh contain) còn hơn đẻ 500 thẻ `<img>`.
 */
export const TRAN_O_DAI = 96;

/** Dung sai số thực khi so mốc giây với mép ô — mép ô là tích `k·D`, không đúng tuyệt đối. */
const EPS_S = 1e-9;

/** Một ô của dải: chụp ở `giay`, nằm tại `traiPx` (so với mép trái clip), rộng `rongPx`. */
export interface ODaiAnh {
  giay: number;
  traiPx: number;
  rongPx: number;
}

/**
 * Điểm nhị phân THÔ NHẤT trong [tu, den): bội của 2^j với j lớn nhất trong [1/32 s, 64 s]. Không có
 * ⇒ null (khoảng hẹp hơn 1/32 s mà không chứa bội nào của nó).
 */
export function diemNhiPhanThoNhat(tu: number, den: number): number | null {
  if (!(den > tu)) return null;
  for (let buoc = BUOC_MAX_S; buoc >= BUOC_MIN_S; buoc /= 2) {
    const p = Math.ceil(tu / buoc - EPS_S) * buoc;
    if (p < den - EPS_S) return Math.max(p, tu);
  }
  return null;
}

/**
 * Dải ô cho một clip — xem khối trên. Trả về mảng liền mép, theo thứ tự thời gian, KHÔNG TRÙNG
 * khoá (`thumbKey`): hai ô quy về một khoá thì ô sau nhập vào ô trước.
 *
 * `cuaSoTraiPx`/`cuaSoPhaiPx` là cửa sổ nhìn tính theo pixel TRONG clip (0 = mép trái clip). Bỏ
 * trống thì lấy trọn clip.
 */
export function tinhDaiAnh(
  startTime: number,
  endTime: number,
  pixelsPerSecond: number,
  beRongOMucTieu: number,
  sanGiay = 0,
  cuaSoTraiPx?: number,
  cuaSoPhaiPx?: number,
): ODaiAnh[] {
  const doDai = endTime - startTime;
  if (!(doDai > 0) || !(pixelsPerSecond > 0) || !(beRongOMucTieu > 0)) return [];
  const rongClip = doDai * pixelsPerSecond;
  const trai = Math.max(0, Number.isFinite(cuaSoTraiPx) ? (cuaSoTraiPx as number) : 0);
  const phai = Math.min(rongClip, Number.isFinite(cuaSoPhaiPx) ? (cuaSoPhaiPx as number) : rongClip);
  if (!(phai > trai)) return [];

  const tuGiay = startTime + trai / pixelsPerSecond;
  const denGiay = startTime + phai / pixelsPerSecond;
  let chuKy = beRongOMucTieu / pixelsPerSecond;
  let dau = Math.floor(tuGiay / chuKy + EPS_S);
  let cuoi = Math.ceil(denGiay / chuKy - EPS_S) - 1;
  // Vượt trần thì THƯA BỚT (nhân đôi chu kỳ ⇒ ô rộng gấp đôi, ảnh contain), không cắt cụt dải —
  // cắt cụt là để trống nửa cuối clip. Chu kỳ gấp 2^n giữ nguyên tính lồng của khoá (khối trên).
  while (cuoi - dau + 1 > TRAN_O_DAI) {
    chuKy *= 2;
    dau = Math.floor(tuGiay / chuKy + EPS_S);
    cuoi = Math.ceil(denGiay / chuKy - EPS_S) - 1;
  }

  const san = Math.max(sanGiay, SAN_SEEK_S);
  const ra: ODaiAnh[] = [];
  /** Các ô ĐẦU cửa sổ chưa có khung riêng — chờ nhập vào ô có khung đầu tiên (dải không hở mép trái). */
  let choNhap: { traiPx: number; rongPx: number } | null = null;
  for (let k = dau; k <= cuoi; k += 1) {
    const tuO = k * chuKy;
    const denO = (k + 1) * chuKy;
    const traiPx = (tuO - startTime) * pixelsPerSecond;
    const rongPx = chuKy * pixelsPerSecond;
    // Ô chứa điểm VÀO lấy đúng khung vào; ô khác lấy điểm thô nhất của phần CỦA CLIP trong nó, trên sàn seek.
    const chuaDiemVao = tuO <= startTime + EPS_S && startTime < denO - EPS_S;
    const tuTrongClip = Math.max(tuO, startTime, san);
    const denTrongClip = Math.min(denO, endTime);
    let giay = chuaDiemVao
      ? Math.max(startTime, san)
      : diemNhiPhanThoNhat(tuTrongClip, denTrongClip);
    // Ô ĐUÔI mà mép RA cắt còn một khúc < 1/32 s không chứa điểm nhị phân nào: nhập vào ô trước là
    // nong ô KẾ CUỐI gấp đôi — ảnh contain dạt nửa ô sang phải và mép clip xén mất nửa khung, ở zoom
    // THƯỜNG (2–7 % số clip). Nên ô ấy giữ khổ một khung và chụp đầu khúc của nó (trong clip, trong ô).
    if (giay === null && denO > endTime + EPS_S && denTrongClip > tuTrongClip + EPS_S) giay = tuTrongClip;
    const truoc = ra[ra.length - 1];
    if (giay === null || (truoc && thumbKey('x', truoc.giay) === thumbKey('x', giay))) {
      // Không có khung của riêng mình, hoặc cùng khoá với ô trước ⇒ in lại là LẶP (dải cấm lặp ô).
      // Nhập vào ô trước: dải vẫn kín, ảnh của ô trước vẫn nguyên khung (contain).
      if (truoc) truoc.rongPx += rongPx;
      else choNhap = choNhap ? { traiPx: choNhap.traiPx, rongPx: choNhap.rongPx + rongPx } : { traiPx, rongPx };
      continue;
    }
    if (choNhap) {
      ra.push({ giay, traiPx: choNhap.traiPx, rongPx: choNhap.rongPx + rongPx });
      choNhap = null;
    } else {
      ra.push({ giay, traiPx, rongPx });
    }
  }
  return ra;
}
