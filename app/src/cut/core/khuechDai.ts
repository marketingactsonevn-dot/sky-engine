/**
 * ═════════════════════════════════════════════════════════════════════════════════════════════
 * CHIA MỘT MỨC ÂM MONG MUỐN LÀM HAI TẦNG — thẻ media lo phần ≤ 1, Web Audio lo phần dư (06/09)
 * ═════════════════════════════════════════════════════════════════════════════════════════════
 *
 * ĐẠI CA NÊU (feedback vòng 4, FC-04): «âm lượng nghe khi preview VÀ trong file xuất phải đúng
 * theo setting». Phần còn thiếu (audit 06/09): ở master 100 %, một clip đặt 100 %
 * và một clip đặt 150 % NGHE GIỐNG HỆT nhau trong khung xem, nhưng file xuất khác nhau +3,50 dB.
 * Vòng 4 đã ghi cái kẹp ấy ra thành «giới hạn công khai» — audit nói đúng: GHI RA GIỚI HẠN KHÔNG
 * PHẢI LÀ ĐÃ SỬA.
 *
 * ═════════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO CHIA HAI TẦNG, KHÔNG DỌN HẲN SANG WEB AUDIO
 * ═════════════════════════════════════════════════════════════════════════════════════════════
 * `HTMLMediaElement.volume` chỉ nhận 0…1 — đó là trần của CHUẨN, không phải của mũi này. Muốn
 * nghe > 100 % thì phải đi qua `AudioContext` + `GainNode`, và cửa vào là
 * `createMediaElementSource` — một hàm CHỈ GỌI ĐƯỢC MỘT LẦN cho mỗi element, và sau đó element
 * KHÔNG CÒN PHÁT THẲNG RA LOA nữa. Tức là mọi tiếng của khe hình từ đó đi qua đồ thị; đồ thị hỏng
 * là MẤT TIẾNG HOÀN TOÀN, không phải «to nhỏ sai». Luật câm/mở tiếng của app đang bất khả xâm
 * phạm, nên đường vào phải hẹp nhất có thể.
 *
 * ĐO THẬT TRONG CHROME (06/09) trên một thẻ `<video>` đã đi qua
 * `createMediaElementSource`, đọc biên độ bằng `AnalyserNode`:
 *
 *     gốc (volume 1, gain 1)      rms 0,04413
 *     volume 0,5                  rms 0,02208   ← ĐÚNG MỘT NỬA
 *     muted = true                rms 0,00000   ← CÂM VẪN LÀ CÂM
 *     gain 2,0                    rms 0,08827   ← ĐÚNG GẤP ĐÔI
 *     volume 0,5 × gain 2,0       rms 0,04419   ← về đúng gốc: HAI TẦNG NHÂN NHAU
 *
 * Ba dòng đầu là câu trả lời cho câu hỏi đắt nhất: `volume` và `muted` của thẻ VẪN ĂN sau khi
 * element bị đấu vào đồ thị. Nhờ vậy phép chia dưới đây giữ được nguyên trạng đường cũ:
 *
 *   · mọi mức ≤ 100 %  ⇒  `boost = 1`, tức GainNode trong suốt, và `volThe` đúng bằng con số
 *     `clamp(vol × amLuong, 0, 1)` mà `applyMute` vẫn ghi từ vòng 4. Không một mẫu nào đổi.
 *   · chỉ mức > 100 %  ⇒  `volThe` chạm trần 1 và phần DƯ đi vào `boost`.
 *
 * Nghĩa là dự án nào không kéo thanh quá 100 % thì KHÔNG có `AudioContext` nào được dựng, không
 * element nào bị đấu vào đồ thị, và đường tiếng y hệt bản 2.7. Đó là hàng rào rẻ nhất mua được.
 *
 * File PHẢI THUẦN (không DOM, không React) — luật mẫu-số-0 của repo: gate gọi đúng bản mã
 * production chứ không phải một bản chép tay. Phần chạm `AudioContext` nằm ở
 * `services/khuechDaiService.ts`.
 */

/** Trần của `boost`. Thanh clip tối đa 200 % và fader master tối đa 100 % ⇒ mong muốn ≤ 2; số 4
 *  là cầu chì cho một dự án cũ mang `amLuong` hỏng, KHÔNG phải một khả năng được quảng cáo. */
export const BOOST_TOI_DA = 4;

export interface ChiaGain {
  /** Ghi thẳng vào `element.volume` — luôn nằm trong 0…1, đúng luật cũ. */
  volThe: number;
  /** Hệ số DƯ cho `GainNode`. Bằng 1 ⇒ không cần Web Audio một chút nào. */
  boost: number;
}

/**
 * `mong` = mức âm THẬT mà khung xem phải phát ra (fader preview × âm lượng clip), 0…4.
 *
 * Bất biến, và gate đòi: `volThe × boost === mong` (tới 1e-9) với mọi `mong` hợp lệ. Đó là toàn
 * bộ lý do file này tồn tại — hai tầng phải NHÂN LẠI đúng bằng một con số người dựng đặt.
 */
export function chiaGain(mong: number): ChiaGain {
  if (!Number.isFinite(mong) || mong <= 0) return { volThe: 0, boost: 1 };
  const kep = Math.min(BOOST_TOI_DA, mong);
  // Dưới trần thẻ media thì thẻ làm hết việc: `boost` đúng bằng 1, GainNode trong suốt.
  if (kep <= 1) return { volThe: kep, boost: 1 };
  return { volThe: 1, boost: kep };
}

/** Source-audio preview envelope, in output/timeline seconds. Same clamping as sourceAudioSteps. */
export function sourceFadeGain(local: number, duration: number, fadeIn: number, fadeOut: number): number {
  if (!Number.isFinite(local) || !Number.isFinite(duration) || duration <= 0 || local < 0 || local >= duration) return 0;
  const finite = (v: number) => Number.isFinite(v) ? Math.max(0, v) : 0;
  const enter = Math.min(duration, finite(fadeIn));
  const leave = Math.min(duration - enter, finite(fadeOut));
  return Math.max(0, Math.min(1, enter > 0 ? local / enter : 1,
    leave > 0 ? (duration - local) / leave : 1));
}
