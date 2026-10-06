/**
 * ĐO ĐỘ DÀI MỘT FILE ÂM THANH BẰNG CHÍNH WEBVIEW — không tin câu trả lời sẽ tới.
 *
 * VÌ SAO TÁCH RA (04/09 chiều): hàm này sinh ra trong `Timeline.tsx` (`probeAudioDuration`) để
 * nút «thêm nhạc» biết đặt dải dài bao nhiêu. Nay bảng «Nhạc» ở cột phải (`BangNhac.tsx`) có nút
 * «Thay nhạc» và cần đúng phép đo ấy — hai bản chép của một phép đo là hai chỗ để lệch nhau
 * (một bên chờ 8 s, một bên chờ 5 s là đủ lệch). Timeline import lại từ đây; thân hàm KHÔNG đổi.
 *
 * Trả `null` chứ không ném: file mà thẻ <audio> không giải mã được rất thường là file FFmpeg
 * xử lý tốt. Từ chối thẳng là khoá người dựng khỏi nửa số định dạng trong thư viện nhạc của họ;
 * người gọi đặt dải với một độ dài kéo được, rồi họ tự sửa.
 */

/** Chờ metadata tối đa bấy nhiêu — quá đó coi như «không đo được», không treo cả cú thêm nhạc. */
const AUDIO_PROBE_TIMEOUT_MS = 8000;

export function doDoDaiAmThanh(url: string): Promise<number | null> {
  return doDoDaiThe(new Audio(), url);
}

/** Thân chung của hai phép đo — xem `doDoDaiVideo` để biết vì sao nó là MỘT thân, không hai. */
function doDoDaiThe(probe: HTMLMediaElement, url: string): Promise<number | null> {
  return new Promise((resolve) => {
    let settled = false;

    const finish = (value: number | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      probe.onloadedmetadata = null;
      probe.onerror = null;
      // Không để thẻ kéo nốt phần còn lại của file về sau lưng mình.
      probe.src = '';
      resolve(value);
    };

    const timer = window.setTimeout(() => finish(null), AUDIO_PROBE_TIMEOUT_MS);

    probe.onloadedmetadata = () =>
      finish(Number.isFinite(probe.duration) && probe.duration > 0 ? probe.duration : null);
    probe.onerror = () => finish(null);

    probe.preload = 'metadata';
    probe.src = url;
  });
}

/**
 * ĐO ĐỘ DÀI MỘT FILE VIDEO — cùng phép đo, cùng cái đồng hồ chờ, đổi đúng một thứ: thẻ.
 *
 * Thêm 11/09 cho B-roll (FC-2 mũi B7). Nó ở CÙNG FILE với phép đo âm thanh chứ không ở một file
 * «doDaiVideo.ts» riêng, vì đúng cái lẽ đã sinh ra file này: hai bản chép của một phép đo là hai
 * chỗ để lệch nhau. Một ngày ai đó nới 8 s lên 12 s thì cả hai họ cùng được nới.
 *
 * `HTMLMediaElement` là cha chung của `<audio>` và `<video>`, nên thân hàm dùng lại nguyên vẹn —
 * kể cả nếp `src = ''` để thẻ không kéo nốt phần còn lại của file về sau lưng mình, thứ với một
 * file video 4K nặng hơn hẳn với một bản mp3.
 */
export function doDoDaiVideo(url: string): Promise<number | null> {
  return doDoDaiThe(document.createElement('video'), url);
}
