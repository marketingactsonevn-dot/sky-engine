/**
 * NĂNG LỰC MODEL H3 — MỘT NGUỒN cho mọi con số «model làm được gì» mà app chặn TRƯỚC khi nạp
 * model (HM-KT-14).
 *
 * VÌ SAO CÓ FILE NÀY. Trước HM-KT-14 mỗi con số năng lực sống ở file của người dùng nó (`presets.ts`,
 * `validation.ts`, `timing.ts`, một phép chia `/ 24` trong `services/reuseRun.ts`), và bội khung 32
 * sống ở HAI hằng TS — `SIZE_STEP` lẫn `RENDER_CANVAS_MULTIPLE` — cho cùng một `H3_CANVAS_MULTIPLE`
 * của engine. Nay các hằng ấy chỉ còn là TÊN GỌI trỏ về bảng dưới đây. Đổi model = sửa bảng này;
 * gate `check:minimax:nangluc` chỉ ra từng chỗ BẮT BUỘC đi theo mà máy không tự suy được:
 * hằng C của cầu (C không import được TS) và câu chữ giao diện có mang con số.
 *
 * «ĐÃ KIỂM» NGHĨA LÀ GÌ. Học ý từ bảng năng lực có cờ `verified` + nguồn của Pixelle-Video
 * (`pixelle_video/services/api_media.py:64-83`, chỉ dùng số khi đã kiểm `:729-768` — Apache-2.0;
 * không chép mã). Pixelle đặt cờ BẰNG TAY vì nguồn của nó là trang tài liệu trên mạng. SKY có mã
 * engine ở pin ghim ngay trên máy dựng, nên cờ ở đây không phải một boolean người gõ: nó là cặp
 * (`H3_CAPABILITIES_PIN`, `evidence`) — dòng mã NGUYÊN VĂN mang con số, ở `source` (file:dòng) của
 * pin ấy. Gate đọc lại đúng dòng ấy mỗi lượt (khi cache engine có trên máy), đòi con số rút ra từ
 * `evidence` bằng `value`, và đỏ ngay khi pin trong `vendor/h3-metal/PINNED_COMMIT.txt` đổi mà bảng
 * chưa soi lại. Một boolean gõ tay là LỜI KHAI; một dòng mã đọc lại được là PHÉP KIỂM.
 *
 * KHÔNG phải chỗ của: preset chất lượng, khổ theo tỉ lệ, độ dài UI cho chọn (`MAX_DURATION_S`) —
 * đó là LỰA CHỌN của app, sống ở file của chúng; gate chỉ canh chúng nằm TRONG trần ở đây.
 * KHÔNG phải `modelManifest.generated.json` — file ấy là manifest TẢI, sinh bằng script.
 *
 * File THUẦN — không React/zustand/Tauri, chạy trần dưới node cho gate.
 */

/** Một năng lực: con số app dùng + chỗ nó đứng trong mã engine ở pin ghim. */
export interface H3Capability {
  /** Con số app dùng để chặn hoặc để sinh lựa chọn. */
  readonly value: number;
  /** `file:dòng` trong mã h3-metal ở `H3_CAPABILITIES_PIN` (cache dựng của `dong-goi-h3.sh`). */
  readonly source: string;
  /** Dòng mã NGUYÊN VĂN ở `source` (đã gọt khoảng trắng hai đầu) — `value` phải đọc ra được từ nó. */
  readonly evidence: string;
}

/** Tên các năng lực — union ĐÓNG: thêm một tên là tsc đòi gate khai cách đọc số cho nó. */
export type H3CapabilityName =
  | 'maxReferences'
  | 'canvasMultiple'
  | 'maxPixels'
  | 'fps'
  | 'temporalBase'
  | 'temporalStep'
  | 'maxFrames';

/** Pin engine mà CẢ bảng đã được soi — phải trùng `vendor/h3-metal/PINNED_COMMIT.txt`. */
export const H3_CAPABILITIES_PIN = '8974cc055ea9c02fcd14cc27dfda3e1027c05153';

export const H3_CAPABILITIES: Readonly<Record<H3CapabilityName, H3Capability>> = Object.freeze({
  /* Ref2VA. Cầu khai mảng 16 (`SKY_H3_MAX_REFERENCES`) — đó là cỡ MẢNG TĨNH, không phải năng lực. */
  maxReferences: Object.freeze({
    value: 12,
    source: 'h3.c:582',
    evidence: 'if (params->reference_count > 12) {',
  }),
  /* Mỗi cạnh (khung ra lẫn khung vẽ trong) là bội của số này. */
  canvasMultiple: Object.freeze({
    value: 32,
    source: 'h3_host.h:7',
    evidence: '#define H3_CANVAS_MULTIPLE 32',
  }),
  /* Trần TỔNG pixel của khung ra: 768 × 1344 = 1.032.192. */
  maxPixels: Object.freeze({
    value: 768 * 1344,
    source: 'h3_host.h:8',
    evidence: '#define H3_MAX_PIXELS (768 * 1344)',
  }),
  /* H3 V1 chỉ ra một nhịp khung. */
  fps: Object.freeze({
    value: 24,
    source: 'h3_host.h:9',
    evidence: '#define H3_FPS 24',
  }),
  /* Khuôn thời gian `5 + 17n`: engine làm tròn LÊN số khung về khuôn này (`h3_align_frame_count`). */
  temporalBase: Object.freeze({
    value: 5,
    source: 'h3_host.c:17',
    evidence: 'int remainder = (value - 5) % 17;',
  }),
  temporalStep: Object.freeze({
    value: 17,
    source: 'h3_host.c:17',
    evidence: 'int remainder = (value - 5) % 17;',
  }),
  /* Trần số khung SAU khi làm tròn về khuôn — 362 = 5 + 17·21, tức 15,08 giây ở 24 fps. */
  maxFrames: Object.freeze({
    value: 362,
    source: 'h3.c:514',
    evidence: 'if (params->frames < 5 || h3_align_frame_count(params->frames) > 362) {',
  }),
});
