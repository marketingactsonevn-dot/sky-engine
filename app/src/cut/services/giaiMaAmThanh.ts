import type { SongCoDau } from '../core/song';
/**
 * Audio analysis decode + timeline extraction. Native waveform uses bounded FFmpeg streaming;
 * WebAudio/byte helpers below remain for browser fallback and beat analysis.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO FILE NÀY TÁCH RA KHỎI `nhipService.ts` (mũi F1, 30/08/2026)
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Năm thứ dưới đây vốn nằm trong `nhipService.ts` và chỉ có một người gọi. Mũi F1 (dải sóng âm
 * thật trên timeline) là người gọi THỨ HAI, và người ấy được `cut/store/useStore.ts` gọi tới để
 * dọn cache khi bed bị xoá. Nếu đường giải mã còn nằm chung file với phần dò nhịp thì chuỗi
 * import thành:
 *
 *     cut/store/useStore.ts → services/songService.ts → services/nhipService.ts → cut/host.ts
 *                                                                                   ↓
 *                                                                          src/store/useStore.ts
 *
 * — tức store của Cut kéo theo store của host. Chính `cut/store/useStore.ts` đã ghi bằng chữ
 * «store không được import host.ts (vòng module)», và cái giá của nó ĐO ĐƯỢC ngay: 18 gate đỏ
 * cùng một câu `TypeError: Cannot read properties of undefined (reading 'DEV')` — host store đọc
 * `import.meta.env.DEV` lúc import, mà tsx không có biến ấy. Tách năm thứ này ra một file KHÔNG
 * import gì của app là cắt đúng cạnh gây vòng: file này chỉ chạm `fetch`, `window` và
 * `@tauri-apps/api/core` (nạp động).
 *
 * KHÔNG CHÉP LẠI ĐƯỜNG NÀY Ở CHỖ KHÁC. Hai bản chép nghĩa là hai nhánh rơi khác nhau khi
 * `sourcePath` vắng, hai cái trần khác nhau, và hai chỗ phải sửa khi WKWebView đổi tính.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO GIẢI MÃ TRONG WEBVIEW CHỨ KHÔNG QUA FFMPEG (giữ nguyên từ `nhipService.ts`)
 * ══════════════════════════════════════════════════════════════════════════════════════════
 *   · `OfflineAudioContext.decodeAudioData` tự trộn mono và tự tái lấy mẫu về đúng `sampleRate`
 *     của context — ba việc trong một lời gọi, không thêm mã.
 *   · Không cần một lệnh Rust mới, và quan trọng hơn: KHÔNG PHẢI ĐỤNG `cut/engine/ffmpegArgs.ts`.
 *     Mọi thay đổi ở đó phải trùng byte với fixture argv (`npm run check:cut:args`).
 *   · CSP của app đã cho phép: `connect-src` có `asset:` và `http://asset.localhost`
 *     (`tauri.conf.json`), tức `fetch(convertFileSrc(path))` chạy được trong bản cài.
 */

/**
 * Tần số lấy mẫu gửi lên engine. Trùng mặc định `SR_CHUAN` của `engine/retouch/nhip.py`.
 * 22050 giữ trọn dải tới 11 kHz (thừa cho onset trống/bass) mà nhẹ bằng nửa 44,1 kHz.
 */
export const SR_PHAN_TICH = 22050;

/**
 * BROWSER/BEAT ANALYSIS ONLY — native waveform does not use this whole-file PCM path.
 * TRẦN 30 PHÚT (nâng từ 10, 31/08 — bug «clip >9 phút không hiện sóng âm»). Ở 22050 Hz
 * mono f32, 30 phút là 158,8 MB — đỉnh RAM ngắn hạn chấp nhận được trên máy studio 16 GB+.
 * `AudioBuffer` trung gian mà `decodeAudioData` dựng còn lớn hơn thế trong lúc giải mã; engine
 * có cửa thứ hai (`NHIP_MAX_BYTES`) vì một cửa duy nhất nằm ở phía client là một cửa lách được.
 *
 * Trần cũ 600 s (10 phút) khiến clip 9-10 phút+ HOÀN TOÀN KHÔNG có dải sóng — `lyDoKhongSong`
 * trả `'qua-dai'` và `songService` KHÔNG gọi giải mã.
 */
export const TRAN_GIAY = 1800;

/** `AudioContext` chỉ có trong trình duyệt; gate chạy Node nên phép dò phải mềm. */
export function coWebAudio(): boolean {
  return typeof window !== 'undefined' && typeof window.OfflineAudioContext === 'function';
}

let waveformExtractSeq = 0;

/**
 * Byte của file nhạc.
 *
 * `sourcePath` là đường dẫn THẬT trên đĩa (chỉ desktop mới có, xem `MusicTrack.sourcePath`);
 * `audioUrl` là thứ `<audio>` đang phát — `blob:` ở bản web, `asset://` trong webview. Ưu tiên
 * đường dẫn thật rồi mới tới URL, vì `convertFileSrc` luôn dựng được URL kể cả cho một file đã
 * bị xoá, và lúc ấy lỗi nói đúng tên file hơn.
 */
export async function taiByte(sourcePath: string | undefined, audioUrl: string): Promise<ArrayBuffer> {
  let url = audioUrl;
  if (sourcePath && !sourcePath.startsWith('web:')) {
    let core: typeof import('@tauri-apps/api/core') | null = null;
    let sourceUrl = '';
    try {
      core = await import(/* @vite-ignore */ '@tauri-apps/api/core');
      // Gọi thử ngay để phân biệt Tauri thật với bản web chỉ có package JS.
      sourceUrl = core.convertFileSrc(sourcePath);
    } catch {
      // Ngoài Tauri (bản web / gate): không có `convertFileSrc`, dùng nguyên `audioUrl` blob.
      core = null;
    }

    if (core) {
      const isVideo = /\.(mp4|mov|mkv|avi|webm|m4v|flv|wmv|ts)$/i.test(sourcePath);
      if (isVideo) {
        const stageDir = await core.invoke<string>('stage_merge_dir');
        const sep = stageDir.includes('\\') ? '\\' : '/';
        let h = 0;
        for (let i = 0; i < sourcePath.length; i++) h = ((h << 5) - h + sourcePath.charCodeAt(i)) | 0;
        const hash = Math.abs(h).toString(36);
        const seq = ++waveformExtractSeq;
        const outWav = `${stageDir.replace(/[\\/]+$/, '')}${sep}wf-${hash}-${seq}.wav`;

        await core.invoke<number>('run_cut', {
          taskId: `wf:${hash}:${seq}`,
          args: [
            '-hide_banner', '-nostdin', '-y',
            // Dải sóng là việc nền; một decoder audio không được chiếm hết CPU
            // trong lúc người dựng đang import/preview nhiều source.
            '-threads', '1',
            '-i', sourcePath,
            '-vn',
            '-ac', '1',
            '-ar', String(SR_PHAN_TICH),
            '-c:a', 'pcm_s16le',
            outWav,
          ],
        });
        const wavRes = await fetch(core.convertFileSrc(outWav));
        if (!wavRes.ok) throw new Error(`HTTP ${wavRes.status} while reading extracted waveform audio`);
        return wavRes.arrayBuffer();
      }
      url = sourceUrl;
    }
  }
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.arrayBuffer();
}

/**
 * Byte → PCM mono f32 ở `SR_PHAN_TICH`.
 *
 * `OfflineAudioContext` chứ không `AudioContext`: context ngoại tuyến không mở thiết bị âm
 * thanh nào, không phát ra tiếng, và `decodeAudioData` của nó tái lấy mẫu về đúng `sampleRate`
 * của context — tức phép tái lấy mẫu là của trình duyệt, không phải một bản nội suy chép tay.
 * Độ dài context để 1 mẫu: nó chỉ là cái vỏ mang `sampleRate`, không ai render qua nó.
 */
export async function giaiMaMono(byte: ArrayBuffer): Promise<Float32Array> {
  const ctx = new window.OfflineAudioContext(1, 1, SR_PHAN_TICH);
  const buf = await ctx.decodeAudioData(byte);
  if (buf.numberOfChannels === 1) return buf.getChannelData(0);
  // Nhiều kênh: trộn trung bình. `decodeAudioData` chỉ hạ về số kênh của context ở một số bản
  // WebKit, nên đừng tin `numberOfChannels === 1` là chắc chắn — trộn tay là đường không sai.
  const n = buf.length;
  const ra = new Float32Array(n);
  for (let c = 0; c < buf.numberOfChannels; c += 1) {
    const kenh = buf.getChannelData(c);
    for (let i = 0; i < n; i += 1) ra[i] += kenh[i];
  }
  const chia = buf.numberOfChannels;
  for (let i = 0; i < n; i += 1) ra[i] /= chia;
  return ra;
}


/**
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * TRẦN BYTE — CỬA THỨ HAI, DÀNH RIÊNG CHO NGUỒN VIDEO (mũi F13, 31/08/2026)
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * `TRAN_GIAY` một mình đủ cho FILE NHẠC: một bài 10 phút là vài chục MB, đằng nào cũng nhỏ.
 * Nó KHÔNG đủ cho FILE VIDEO. Cùng 10 phút ấy, một master 4K ProRes là hàng chục GB — mà cả
 * đường giải mã này chạy trên `fetch(...).arrayBuffer()`, tức toàn bộ file phải nằm trong RAM
 * của tab một lượt. Trần dưới đây chặn đúng cú treo máy ấy — theo BYTE, chứ không từ chối mọi
 * video bất kể to nhỏ.
 *
 * ĐO ĐƯỢC Ở CHROME THẬT (31/08, `--headless=new`, cùng khuôn bàn cân `do:chrome`, file thật
 * trên máy Đại ca, `fetch` + `OfflineAudioContext.decodeAudioData`):
 *
 *   | file                          | fetch   | giải mã | tổng    |
 *   |-------------------------------|---------|---------|---------|
 *   | 7,1 MB · 58 s  (h264+aac)     |   23 ms |   97 ms |  120 ms |
 *   | 30,5 MB · 25,5 s              |   52 ms |   28 ms |   80 ms |
 *   | 517,6 MB · 164 s              |  491 ms | 1 813 ms| 2 304 ms|
 *   | 1 552,8 MB · 493 s            | 1 145 ms|  630 ms | 1 775 ms|
 *
 * Hai điều đo được, không đoán: (1) `decodeAudioData` ĐỌC ĐƯỢC container mp4 và trả đúng luồng
 * âm thanh — nên không cần một lệnh ffmpeg nào, `check:cut:ipc` giữ nguyên 26 lệnh; (2) 1,55 GB
 * vẫn chạy trót lọt trong 1,8 s.
 *
 * TRẦN ĐẶT Ở 1 GiB, tức THẤP HƠN ca lớn nhất đã đo chạy được. Cố ý: một trần đặt ĐÚNG BẰNG chỗ
 * đo được là một trần chưa có biên, và máy Đại ca lúc dựng phim còn đang gánh preview, thumbnail
 * và một lượt render. Ai muốn nâng thì nâng — nhưng phải ĐO LẠI trên file thật của mình trước,
 * và nhớ rằng con số này là RAM ĐỈNH của tab, không phải dung lượng đĩa.
 */
export const TRAN_BYTE_VIDEO = 1_073_741_824;

/**
 * Vì sao một nguồn KHÔNG được vẽ sóng — `null` nghĩa là được vẽ.
 *
 * Bốn câu trả lời khác nhau, và chúng phải khác nhau: nếp §I-9 của repo («mỗi nguyên nhân một
 * màn hình»). Một dải mờ im lặng nói «chưa có» mà không nói vì sao, và ba trong bốn lý do dưới
 * đây là VĨNH VIỄN — người dựng đứng đợi một thứ không bao giờ tới.
 */
export type LyDoKhongSong = 'khong-tieng' | 'qua-dai' | 'qua-nang' | 'chua-do' | null;

/**
 * Nguồn này có vẽ được dải sóng không — hàm THUẦN, quyết định TRƯỚC KHI tải một byte nào.
 *
 * ĐÂY LÀ CHỖ THAY THẾ CỬA `laAmTuVideo` CỦA MŨI F1. Cửa cũ hỏi «bed này có trỏ vào video
 * không» và từ chối tất; cửa này hỏi đúng ba câu mà cửa cũ gộp làm một:
 *
 *   · `coTieng` — file có luồng âm thanh không (`probe.audio`). Đây là câu RẺ NHẤT và cũng là
 *     câu quan trọng nhất cho lệnh của Đại ca «file video có thể không có tiếng»: biết trước
 *     bằng ffprobe thì KHÔNG tải, KHÔNG giải mã, và KHÔNG vẽ một dải rỗng gây hiểu lầm.
 *     `null` = chưa probe xong ⇒ 'chua-do', khác hẳn `false` = đã hỏi và không có tiếng.
 *   · `giay` — `TRAN_GIAY`, cùng trần 10 phút của cả nhà, không đẻ con số thứ hai.
 *   · `byte` — `TRAN_BYTE_VIDEO`, xem bảng đo ngay trên. Trần này chỉ áp dụng khi bản web phải
 *     đọc nguyên container; desktop tách WAV bằng FFmpeg nên không giữ video gốc trong RAM.
 *
 * `giay <= 0` hay `byte <= 0` nghĩa là CHƯA ĐO ĐƯỢC, không phải «bằng không»: cùng quy ước với
 * `MusicTrack.sourceDurationSec` và `sourceDurationOf` (0 = không kẹp trần). Chưa đo thì cho đi
 * tiếp — file nhạc bản web không có probe, và từ chối nó ở đây là lấy mất dải sóng mà mũi F1 đã
 * dựng xong và Đại ca đã nghiệm thu.
 */
export function lyDoKhongSong(
  coTieng: boolean | null,
  giay: number,
  byte: number,
  tachVideoBangFfmpeg = false,
): LyDoKhongSong {
  if (coTieng === null) return 'chua-do';
  if (coTieng === false) return 'khong-tieng';
  if (!tachVideoBangFfmpeg && Number.isFinite(giay) && giay > TRAN_GIAY) return 'qua-dai';
  // Desktop không đưa file video gốc vào RAM: `taiByte` dùng FFmpeg tách WAV mono trước. Trần
  // byte chỉ còn cần cho bản web, nơi `fetch(...).arrayBuffer()` thật sự đọc nguyên container.
  if (!tachVideoBangFfmpeg && Number.isFinite(byte) && byte > TRAN_BYTE_VIDEO) return 'qua-nang';
  return null;
}

/** Native extraction reads PCM as a stream and returns bounded signed peaks, never a WAV. */
export function coNativeWaveform(path: string | undefined): boolean {
  return Boolean(path && !path.startsWith('web:') && typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window);
}
export async function extractWaveform(path: string, signal?: AbortSignal): Promise<{ peaks: SongCoDau; hz: number }> {
  const { invoke } = await import('@tauri-apps/api/core');
  const taskId = `waveform:${Date.now()}:${++waveformExtractSeq}`;
  if (signal?.aborted) throw new Error('Waveform cancelled');
  const cancel = () => { void invoke('cancel_cut', { taskId }).catch(() => {}); };
  signal?.addEventListener('abort', cancel, { once: true });
  let data: { min: number[]; max: number[]; hz: number };
  try { data = await invoke('extract_waveform', { path, taskId }); }
  finally { signal?.removeEventListener('abort', cancel); }
  const min = Float32Array.from(data.min), max = Float32Array.from(data.max);
  if (min.length !== max.length || !(data.hz > 0)) throw new Error('Invalid waveform data');
  return { peaks: { min, max, length: min.length }, hz: data.hz };
}
