/**
 * DẢI SÓNG ÂM CHO LANE NHẠC — phần BẨN (mũi F1, 30/08/2026).
 *
 * Lệnh của Đại ca: sóng dưới khối nhạc phải là sóng THẬT của đúng bài đó, và phải KHỚP NHẠC ở
 * mọi mức zoom. Toán nằm ở `core/song.ts` (thuần, gate `check:cut:song` chạy dưới Node); file
 * này chỉ làm ba việc bẩn: giải mã, nhớ, và báo tin.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * MƯỢN NGUYÊN KHUÔN CỦA `thumbnailService.ts` — ĐƯỜNG NẠP Ô ẢNH KHUNG ĐẦU
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * App đã có sẵn một đường «tài sản sinh ra, nạp lười, cache ở RAM, báo tin qua subscribe» và nó
 * đã trả giá ba lần để thành hình. Mũi này KHÔNG phát minh đường thứ hai; nó chép đúng khuôn ấy:
 *
 *   · cache là `Map` ở RAM của module — KHÔNG vào store (`sessionAutosave` băm `JSON.stringify`
 *     cả store mỗi lần store đổi; một `Float32Array` 268 000 phần tử chui vào đó là treo máy);
 *   · KHÔNG ra đĩa — không có file tạm nào để phải đi dọn (lệnh «clear thì xoá sạch rác»);
 *   · hàng chờ MỘT LUỒNG (`chayHangCho`) — hai `decodeAudioData` song song trên bài 5 phút là
 *     hai `AudioBuffer` trung gian cùng lúc trong RAM tab;
 *   · báo tin bằng `subscribe` + `useSyncExternalStore`, hook nhận THAM SỐ NGUYÊN THUỶ chứ không
 *     nhận object — đúng lỗi React #185 đã làm SẬP Fast Cut trên bản cài 20/08
 *     (`thumbnailService.ts` §chú thích `useSegmentThumbnail`);
 *   · file này KHÔNG biết gì về store: store import nó, nên nó mà import ngược là vòng tròn
 *     module và app chết ngay lượt vẽ đầu.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * HAI TẦNG CACHE, VÀ VÌ SAO PHẢI LÀ HAI
 * ══════════════════════════════════════════════════════════════════════════════════════════
 *   TẦNG 1 — `khoBai`: kim tự tháp đỉnh 1000 Hz của CẢ bài, khoá = nguồn.
 *            Đổi zoom KHÔNG giải mã lại. Gate canh bằng phép ĐỎ: bỏ tầng này
 *            đi thì mỗi nấc zoom là một lượt `giaiMaMono`, và gate đếm được số lượt ấy.
 *   TẦNG 2 — `khoBaoHinh`: signed envelope of visible columns, keyed by source + viewport.
 *            Trimming a block ⇒ the window changes ⇒ the key changes ⇒ the wave follows (red test 2).
 *
 * 22/09: cache includes the viewport. Long sources at high zoom allocate only visible columns;
 * scrolling reduces existing peaks, never decodes the file again.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * DỌN: ẢNH SÓNG LÀ TÀI SẢN SINH RA, CLIP CHẾT THÌ NÓ PHẢI CHẾT THEO
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * `xoaSongCua(khoaNguon)` — `deleteMusicTrack` gọi khi không còn bed nào trỏ vào nguồn ấy.
 * `xoaSong()` — `clearAll` gọi, cùng chỗ với `clearThumbs()`.
 * Ngoài hai cửa ấy còn hai cái hãm tự động: trần LRU của mỗi tầng. Không có cửa nào ra đĩa, nên
 * «dọn sạch» ở đây đúng nghĩa là xoá hai `Map`.
 */

import { useEffect, useSyncExternalStore } from 'react';

import { baoHinhCoDau, cucTriTungO, type SongCoDau, SONG_O_HZ, SONG_TRAN_COT } from '../core/song';
import { coNativeWaveform, extractWaveform, coWebAudio, giaiMaMono, SR_PHAN_TICH, taiByte, TRAN_GIAY } from './giaiMaAmThanh';

/**
 * Trần LRU của kho bài. Native signed extrema cap at 8 MiB/source (adaptive temporal bins);
 * eight native sources therefore retain <=64 MiB of peak buffers. Tám vì timeline hiếm khi mang quá vài bed, và người dựng
 * hay thử đi thử lại vài bài trước khi chốt: giữ đủ để lượt thử thứ hai không phải giải mã lại.
 */
const TRAN_KHO_BAI = 8;

/**
 * Trần LRU của kho bao hình. Mỗi nấc zoom đẻ một mục; con số này phủ trọn một buổi kéo thanh
 * zoom qua lại mà không tính lại. Production requests <=2400 visible signed columns,
 * so a normal entry retains <=19.2 KB regardless of full timeline width.
 *
 * ⚠️ TRẦN NÀY CÓ MỘT SÀN ĐÚNG ĐẮN, KHÔNG PHẢI CHỈ LÀ CHUYỆN RAM: `layBaoHinh` được gọi TỪ
 * `getSnapshot` của `useSyncExternalStore`, và React so kết quả bằng `Object.is`. Nếu trần nhỏ
 * hơn số khối nhạc đang vẽ thì hai khối đuổi mục của nhau ngay trong một lượt render — mỗi lượt
 * đọc trả về một `Float32Array` MỚI, React thấy «đã đổi», vẽ lại, đọc lại… đúng vòng lặp #185.
 * Nên trần phải lớn hơn hẳn số bed một timeline có thể mang. 48 là biên trên có dư; đừng hạ.
 */
const TRAN_KHO_BAO_HINH = 48;

/** Kim tự tháp đỉnh của cả bài + độ dài, hoặc `null` khi đã thử và hỏng (ĐỪNG thử lại). */
type Bai = { dinh: SongCoDau; oHz: number } | null;

const khoBai = new Map<string, Bai>();
const khoBaoHinh = new Map<string, SongCoDau>();
const nguoiNghe = new Map<string, Set<() => void>>();

type Viec = { khoaNguon: string; url: string; path: string | undefined };
const hangCho: Viec[] = [];
let dangChay = false;
let active: { key: string; controller: AbortController; cancelled: boolean } | null = null;
let soLuotTamDungKhiNhap = 0;
let henChay: number | null = null;

/** Giữ tách WAV/giải mã sóng âm khỏi tranh CPU và ổ đĩa với lô source đang nạp. */
export function tamDungSongKhiNhap(tamDung: boolean): void {
  soLuotTamDungKhiNhap = tamDung
    ? soLuotTamDungKhiNhap + 1
    : Math.max(0, soLuotTamDungKhiNhap - 1);
  if (soLuotTamDungKhiNhap > 0 || typeof window === 'undefined' || hangCho.length === 0) return;
  if (henChay !== null) window.clearTimeout(henChay);
  henChay = window.setTimeout(() => {
    henChay = null;
    void chayHangCho();
  }, 260);
}

/**
 * ĐẾM SỐ LƯỢT GIẢI MÃ — không phải công cụ chẩn đoán, mà là cái móc cho phép ĐỎ của gate
 * («bỏ cache đi ⇒ số lần gọi `giaiMaMono` khi kéo zoom phải vượt ngưỡng»). Một phép
 * thử không đọc được số lần giải mã thì không thể phân biệt «có cache» với «không cache».
 */
let soLuotGiaiMa = 0;
export function demLuotGiaiMa(): number {
  return soLuotGiaiMa;
}

/**
 * Khoá NGUỒN: đường dẫn thật khi có, không thì URL.
 *
 * `sourcePath` vắng mặt ở bản web (`MusicTrack.sourcePath` là tuỳ chọn) và lúc ấy `audioUrl` là
 * một `blob:` bền theo bed — đủ để làm khoá. Đây cũng chính là thứ tự ưu tiên mà `taiByte` dùng
 * để tải, nên khoá và byte luôn nói về cùng một file.
 */
export function khoaNguonNhac(sourcePath: string | undefined, audioUrl: string): string {
  return sourcePath && !sourcePath.startsWith('web:') ? sourcePath : audioUrl;
}

/**
 * Khoá BAO HÌNH. Ba con số làm nên hình: số cột, cửa sổ nguồn (đầu/độ dài), và bề rộng đang vẽ.
 *
 * `rongPx` PHẢI nằm trong khoá dù `soCot` sinh ra từ nó: sàn 40 px của khối (`Math.max(40, …)`)
 * làm hai bề rộng khác nhau cho ra cùng một `soCot`, mà thời gian của từng cột thì khác — bỏ nó
 * ra khỏi khoá là vẽ sóng của khối này lên khối kia.
 */
function khoaBaoHinh(
  khoaNguon: string,
  soCot: number,
  rongPx: number,
  tuGiay: number,
  daiGiay: number,
): string {
  return `${khoaNguon}|${soCot}|${rongPx.toFixed(1)}|${tuGiay.toFixed(3)}|${daiGiay.toFixed(3)}`;
}

export function subscribe(khoaNguon: string, cb: () => void): () => void {
  let bo = nguoiNghe.get(khoaNguon);
  if (!bo) {
    bo = new Set();
    nguoiNghe.set(khoaNguon, bo);
  }
  bo.add(cb);
  return () => {
    bo!.delete(cb);
    if (bo!.size === 0) nguoiNghe.delete(khoaNguon);
  };
}

function baoTin(khoaNguon: string): void {
  const bo = nguoiNghe.get(khoaNguon);
  if (!bo) return;
  for (const cb of bo) cb();
}

function ghiKhoBai(khoaNguon: string, bai: Bai): void {
  khoBai.set(khoaNguon, bai);
  while (khoBai.size > TRAN_KHO_BAI) {
    // `Map` giữ thứ tự chèn: xoá cái đầu tiên chính là đuổi cái cũ nhất (khuôn `ghiCache` của
    // thumbnailService). `getBai` xoá-rồi-đặt-lại để «chạm vào là mới lại».
    const cuNhat = khoBai.keys().next().value as string | undefined;
    if (cuNhat === undefined) break;
    khoBai.delete(cuNhat);
    // Bao hình sinh ra từ bài vừa bị đuổi cũng thành mồ côi: giữ lại là giữ RAM cho một thứ
    // không ai tra tới nữa được (muốn tra thì phải giải mã lại, và lúc ấy khoá lại được dựng).
    xoaBaoHinhCua(cuNhat);
  }
  baoTin(khoaNguon);
}

function ghiKhoBaoHinh(khoa: string, bh: SongCoDau): void {
  khoBaoHinh.set(khoa, bh);
  while (khoBaoHinh.size > TRAN_KHO_BAO_HINH) {
    const cuNhat = khoBaoHinh.keys().next().value as string | undefined;
    if (cuNhat === undefined) break;
    khoBaoHinh.delete(cuNhat);
  }
}

function xoaBaoHinhCua(khoaNguon: string): void {
  const tienTo = `${khoaNguon}|`;
  for (const k of [...khoBaoHinh.keys()]) {
    if (k.startsWith(tienTo)) khoBaoHinh.delete(k);
  }
}

/** Chạm vào là mới lại — LRU bằng thứ tự chèn của `Map`, đúng khuôn `getThumb`. */
function getBai(khoaNguon: string): Bai | undefined {
  const co = khoBai.get(khoaNguon);
  if (co !== undefined) {
    khoBai.delete(khoaNguon);
    khoBai.set(khoaNguon, co);
  }
  return co;
}

async function chayHangCho(): Promise<void> {
  if (dangChay || soLuotTamDungKhiNhap > 0) return;
  dangChay = true;
  try {
    // Một lượt giải mã đã bắt đầu thì để nó kết thúc an toàn, nhưng lô import mới có quyền
    // chặn các bài kế tiếp thay vì để worker đã chạy ăn hết cả hàng.
    while (hangCho.length > 0 && soLuotTamDungKhiNhap === 0) {
      const viec = hangCho.shift()!;
      if (khoBai.has(viec.khoaNguon)) continue;
      const current = { key: viec.khoaNguon, controller: new AbortController(), cancelled: false };
      active = current;
      let bai: Bai = null;
      try {
        soLuotGiaiMa += 1;
        if (coNativeWaveform(viec.path)) {
          const native = await extractWaveform(viec.path!, current.controller.signal);
          bai = { dinh: native.peaks, oHz: native.hz };
        } else {
          const byte = await taiByte(viec.path, viec.url);
          const pcm = await giaiMaMono(byte);
          if (pcm.length <= TRAN_GIAY * SR_PHAN_TICH)
            bai = { dinh: cucTriTungO(pcm, SR_PHAN_TICH, SONG_O_HZ), oHz: SONG_O_HZ };
        }
      } catch { /* A failed source is reported once; no permanent retry loop. */ }
      finally { active = null; }
      // A deleted/cleared source must not resurrect after its asynchronous decoder returns.
      if (!current.cancelled) ghiKhoBai(viec.khoaNguon, bai);
    }
  } finally {
    dangChay = false;
    // Việc mới có thể rơi vào khe sau vòng `while` nhưng trước `finally`, lúc đó
    // lời gọi pump của nó thấy `dangChay=true` và quay về. Tự bơm lại để không
    // có dải sóng nào nằm chờ vĩnh viễn.
    if (hangCho.length > 0 && soLuotTamDungKhiNhap === 0) void chayHangCho();
  }
}

/** Xin bao hình cho một nguồn. Không trả về gì — xong thì `subscribe` báo tin. */
export function xinSong(khoaNguon: string, url: string, path: string | undefined): void {
  if (!khoaNguon || !url) return;
  if (khoBai.has(khoaNguon) || (active?.key === khoaNguon && !active.cancelled)) return;
  if (hangCho.some((v) => v.khoaNguon === khoaNguon)) return;
  if (!coWebAudio() && !coNativeWaveform(path)) {
    // Node/jsdom (gate) hoặc webview không có WebAudio: nói ra bằng `null` thay vì treo hàng chờ.
    ghiKhoBai(khoaNguon, null);
    return;
  }
  hangCho.push({ khoaNguon, url, path });
  if (soLuotTamDungKhiNhap === 0) void chayHangCho();
}

/**
 * Bed cuộn khỏi màn / bị gỡ: rút khỏi hàng. Việc ĐANG chạy vẫn chạy nốt, nó sắp xong rồi —
 * cùng luật với `cancelPending` của `thumbnailService`.
 *
 * ⚠️ CÓ MỘT CÁI CHẶN, và nó chữa một lỗi mà bản chép thẳng khuôn kia sẽ dính: KHOÁ Ở ĐÂY LÀ
 * KHOÁ NGUỒN, KHÔNG PHẢI KHOÁ BED. Hai bed cắt ra từ MỘT bài (một đoạn mở đầu, một đoạn kết) là
 * chuyện thường, và cả hai xin CÙNG một khoá. Rút thẳng thì bed A cuộn khỏi màn sẽ xoá việc mà
 * bed B đang chờ — mà bed B đã xin rồi, `useEffect` của nó sẽ KHÔNG chạy lại, nên nó nằm với
 * dải mờ VĨNH VIỄN trong phiên. Còn người nghe trên khoá ấy thì còn người cần: không rút.
 *
 * Ca xấu nhất của cái chặn này là giải mã một bài không ai còn nhìn (thứ tự dọn của React không
 * bảo đảm), và cái giá đó là một kim tự tháp vài trăm KB nằm trong LRU — rẻ hơn hẳn một dải sóng
 * không bao giờ hiện.
 */
export function huyCho(khoaNguon: string): void {
  if (nguoiNghe.has(khoaNguon)) return;
  for (let i = hangCho.length - 1; i >= 0; i -= 1) {
    if (hangCho[i].khoaNguon === khoaNguon) hangCho.splice(i, 1);
  }
}

/**
 * Bao hình cho một khối, hoặc `null` khi chưa có (đang giải mã) / không có (file hỏng, quá dài).
 *
 * Tính TẠI CHỖ khi cache trượt, không đẩy sang hàng chờ: đây là toán thuần trên một mảng đã nằm
 * sẵn trong RAM (268 000 cột ở ca kịch trần, đo bằng vòng lặp cộng dồn — vài ms), còn đẩy sang
 * hàng chờ thì lượt vẽ này trả `null` và khối nháy một cái vì một phép tính không đáng nháy.
 */
export function layBaoHinh(
  khoaNguon: string,
  soCot: number,
  rongPx: number,
  tuGiay: number,
  daiGiay: number,
  k0 = 0,
  k1 = Math.min(soCot, SONG_TRAN_COT),
): SongCoDau | null {
  if (!khoaNguon || soCot <= 0 || k1 - k0 > SONG_TRAN_COT) return null;
  const bai = getBai(khoaNguon);
  if (!bai) return null;
  const khoa = `${khoaBaoHinh(khoaNguon, soCot, rongPx, tuGiay, daiGiay)}|${k0}:${k1}`;
  const co = khoBaoHinh.get(khoa);
  if (co) {
    khoBaoHinh.delete(khoa);
    khoBaoHinh.set(khoa, co);
    return co;
  }
  const bh = baoHinhCoDau(bai.dinh, bai.oHz, soCot, rongPx, tuGiay, daiGiay, k0, k1);
  ghiKhoBaoHinh(khoa, bh);
  return bh;
}

/** Nguồn ấy đã thử và hỏng (hoặc dài quá trần) — dùng để nói ĐÚNG câu trên khối. */
export function songHong(khoaNguon: string): boolean {
  return khoBai.get(khoaNguon) === null;
}

/** Xoá cache của MỘT nguồn — `deleteMusicTrack` gọi khi bed cuối cùng của nguồn ấy biến mất. */
export function xoaSongCua(khoaNguon: string): void {
  if (active?.key === khoaNguon) { active.cancelled = true; active.controller.abort(); }
  // Rút THẲNG, không qua `huyCho`: ở đây bed đã bị xoá khỏi store, nên «còn người nghe» không
  // còn là lý do để giữ việc — người nghe cuối cùng sắp unmount cùng cái bed ấy.
  for (let i = hangCho.length - 1; i >= 0; i -= 1) {
    if (hangCho[i].khoaNguon === khoaNguon) hangCho.splice(i, 1);
  }
  const co = khoBai.delete(khoaNguon);
  xoaBaoHinhCua(khoaNguon);
  if (co) baoTin(khoaNguon);
}

/** Dọn sạch — `clearAll` gọi, cùng chỗ với `clearThumbs()`. */
export function xoaSong(): void {
  if (active) { active.cancelled = true; active.controller.abort(); }
  hangCho.length = 0;
  const cacKhoa = [...khoBai.keys()];
  khoBai.clear();
  khoBaoHinh.clear();
  if (typeof window !== 'undefined' && henChay !== null) window.clearTimeout(henChay);
  henChay = null;
  for (const k of cacKhoa) baoTin(k);
}

/**
 * Hook cho `MusicClip`.
 *
 * NHẬN TOÀN THAM SỐ NGUYÊN THUỶ, không nhận object — đây là bài học đã làm SẬP Fast Cut trên bản
 * cài 20/08 (React #185): chỗ gọi dựng một object mới mỗi lượt render thì lần so nào cũng ra «đã
 * đổi» và vòng render không bao giờ dừng. Xem `useSegmentThumbnail`.
 *
 * HAI LỜI GỌI `useSyncExternalStore` RỜI, KHÔNG PHẢI MỘT LỜI GỌI TRẢ `{bh, hong}`. Cùng một lý
 * do #185 ở phía kia của cái cầu: React so kết quả `getSnapshot` bằng `Object.is`, nên một vỏ
 * object dựng mới mỗi lượt đọc là vòng lặp vô tận. Ở đây mỗi lời gọi trả về HOẶC chính mảng nằm
 * trong cache (tham chiếu ổn định) HOẶC một `boolean` — hai thứ `Object.is` so đúng. Cái vỏ trả
 * ra ngoài thì vô hại: nó là giá trị render, không ai so nó.
 */
export function useSongEnvelope(
  url: string,
  path: string | undefined,
  soCot: number,
  rongPx: number,
  tuGiay: number,
  daiGiay: number,
  enabled: boolean,
  k0 = 0,
  k1 = Math.min(soCot, SONG_TRAN_COT),
): { bh: SongCoDau | null; hong: boolean } {
  const khoaNguon = url ? khoaNguonNhac(path, url) : '';

  useEffect(() => {
    if (!enabled || !khoaNguon || !url) return;
    xinSong(khoaNguon, url, path);
    return () => huyCho(khoaNguon);
  }, [enabled, khoaNguon, url, path]);

  const dangKy = (cb: () => void) => (khoaNguon ? subscribe(khoaNguon, cb) : () => {});
  const bh = useSyncExternalStore(dangKy, () =>
    enabled && khoaNguon ? layBaoHinh(khoaNguon, soCot, rongPx, tuGiay, daiGiay, k0, k1) : null,
  );
  const hong = useSyncExternalStore(dangKy, () => (enabled && khoaNguon ? songHong(khoaNguon) : false));
  return { bh, hong };
}
