/**
 * BỘ ĐIỀU PHỐI `/preview` — phần dễ làm hỏng nhất của app.
 *
 * Mọi thứ dưới đây là HỆ QUẢ của số đo (HTTP đầy đủ, proxy 1600 px, nguồn 45 MP), không phải sở
 * thích kiến trúc. Bảng đo gốc — giữ để hiểu LÝ DO thiết kế, không phải số hiện hành (số hiện hành
 * có NGÂN SÁCH, chấm ở `engine/bench/ngan_sach.py` — `npm run do:ngansach`):
 *
 *       identity 21–23 ms │ wrinkle 37–47 ms │ skin_softening 56–80 ms │ color exposure 73–126 ms
 *       blemish 66 ms     │ reshape 273–313 ms │ cả 7 nhóm cùng lúc 523–655 ms
 *
 *   1. Chi phí một lượt render trải từ **21 ms** tới **655 ms**, tức là gấp 30 lần.
 *      → Một hằng số debounce duy nhất hoặc quá chậm cho `wrinkle`, hoặc quá nhanh cho cả stack.
 *        Debounce phải nhìn vào NHÓM đang bị đụng. Xem `debounceFor()`.
 *
 *   2. Song song KHÔNG giúp gì: 4 request cùng lúc mất **480 ms mỗi cái** thay vì 281 ms. Engine
 *      là numpy/OpenCV, chúng đã tự đa luồng và giành nhau cùng số core.
 *      → TỐI ĐA MỘT request đang bay. Đây là luật, không phải tuỳ chọn. Xem `release()`.
 *
 *   3. `AbortController` KHÔNG dừng được engine: `service.py` chạy `render_preview` đồng bộ trong
 *      thread của request; client huỷ chỉ đóng socket, Python vẫn tính hết.
 *      → "Huỷ" ở đây nghĩa là KHÔNG VẼ kết quả, không phải không tốn CPU. Vì thế hàng đợi sâu
 *        ĐÚNG 1 và ghi đè chứ không xếp hàng: các giá trị giữa chừng của một cú kéo không ai cần
 *        nhìn, và xếp hàng chúng lại chỉ làm giá trị cuối cùng — cái duy nhất có nghĩa — tới muộn
 *        thêm vài trăm mili-giây.
 *
 * `AbortController` vẫn cần, cho đúng bốn việc: (a) đổi ảnh, (b) unmount, (c) timeout 8 s,
 * (d) `cancelPreview()` khi mở Export. Không dùng nó để "huỷ cho nhanh".
 *
 * ============================================================================================
 * DEBOUNCE PHẢI CÓ TRẦN CHỜ, KHÔNG CHỈ CÓ ĐUÔI
 * ============================================================================================
 * Debounce thuần đuôi (`clearTimeout` + `setTimeout` mỗi `onInput`) KHÔNG BAO GIỜ nổ trong lúc
 * tay còn đặt trên thanh: `<Slider>` bắn ~120 sự kiện/giây (~8 ms một sự kiện) còn ngưỡng debounce
 * là 40–90 ms — kéo liên tục 2 giây → **0 khung hình**, ảnh đứng im tới lúc nhả tay.
 *
 * `maxWaitFor()`: mỗi chuỗi kéo mở một CỬA SỔ, hết hạn thì khung hình đi ngay dù tay vẫn đang kéo.
 * Bề rộng cửa sổ = round-trip THẬT của những khung gần nhất (`rtt`, EWMA), có sàn theo nhóm cho lần
 * đầu chưa có số đo. Không lấy nhỏ hơn round-trip: engine chỉ có MỘT worker, xin nhanh hơn khả năng
 * phục vụ chỉ dồn việc vào ô chờ và làm giá trị cuối tới muộn hơn.
 *
 * ============================================================================================
 * HAI CỬA CHẶN KẾT QUẢ CŨ, VÀ CẦN CẢ HAI
 * ============================================================================================
 *   `job.gen !== gen.current`   — đã có một giá trị mới hơn được yêu cầu.
 *   `job.photoId !== photoId`   — người dùng đã sang ảnh khác.
 *
 * `signal.aborted` KHÔNG thay được hai cửa này: một response có thể về xong ngay trước khi
 * `abort()` kịp chạy, và lúc đó signal vẫn sạch trong khi kết quả đã lỗi thời. Triệu chứng là một
 * khung hình của ảnh cũ nháy lên trên ảnh mới.
 *
 * ============================================================================================
 * VÌ SAO PHẦN LÕI KHÔNG PHẢI LÀ REACT
 * ============================================================================================
 * `createPreviewScheduler()` là một closure thuần, `usePreviewScheduler()` chỉ mount nó đúng một
 * lần. Nhờ vậy nó chạy được ngoài trình duyệt và kiểm chứng được bằng một script Node gọi thẳng
 * engine thật.
 */

/* SỔ NEO «§»: «§N»/«§N.M» trơ trong file này trỏ vào bản mô tả màn hình cũ (không còn); sổ mục
   dịch neo ra chủ đề ở đầu `src/App.tsx`. */

import { useToolStore } from '../store/useToolStore';
import { useEffect } from 'react';
import { ApiError, analyze as apiAnalyze, lamAmTuongTac as apiLamAmTuongTac, lamaWait as apiLamaWait, preview as apiPreview, previewAlpha as apiPreviewAlpha, previewHuy as apiPreviewHuy, type AlphaGhep } from '../lib/api';
import { PREVIEW_HUY_FEATURE, cachHuyKhiXepHang } from '../lib/huyPreview';
import { getLang, translate } from '../lib/i18n';
import { ghiKepBopMat } from '../lib/kepBopMat';
import {
  LAMA_CHASE_MAX_MS,
  LAMA_POLL_MS,
  LAMA_WAIT_MS,
  SETTLE_MS,
  SettleGate,
  TUONG_TAC_KEY,
  adaptOnRelease,
  keoSong,
  khoTuongTac,
  tiLeTuongTacFrom,
} from '../lib/draftTier';
import {
  docLutKeo,
  khungQuaKep,
  laChuoiMau,
  laNhomMauLut,
  lamAmLutKeo,
  lutDungDuoc,
  lutGhepDuoc,
  xinLutKeo,
  xoaLutKeo,
  quenKhoiCu,
} from '../lib/lutKeo';
import { attachPreviewScheduler, useStore } from '../store/useStore';
// HM-RT-14: ảnh SO SÁNH (bước trước / snapshot) — một job nền thấp nhất, kết quả vào store riêng.
import { useSoSanhStore } from '../store/useSoSanhStore';
import { nguonHieuLuc, plainSoSanh, thamSoSoSanh, type NguonSoSanh } from '../lib/snapshot';
import type { PreviewScheduler } from '../store/useStore';
// Hai store công cụ, đọc bằng `getState()` chứ không phải hook: đây là mã điều phối chạy ngoài
// vòng render của React, và nó cần giá trị TẠI THỜI ĐIỂM dựng lượt `/preview`.
import { coCuaTabDangCam, khoAnhGoc } from '../store/nhaCo';
import { canKhungChuaCat } from '../lib/khungNet';
import {
  ALL_GROUPS,
  cropGroupForBefore,
  cropSignature,
  defaultParams,
  isCanvas,
  isIdentityExceptCrop,
  needsMatte,
  PIPELINE_VERSION_MAT_LON_RAW_SAU,
  PIPELINE_VERSION_NEP_TRUOC_MAU,
  pipelineVersionOf,
  toPlainParams,
  withBypass,
  isBrokenPhotoError,
} from '../lib/types';
import type { GroupId, PreviewReason, RetouchParams } from '../lib/types';

/* ================================================================================================
 * HẰNG SỐ — mỗi con số có một lý do đo được
 * ============================================================================================== */

/** Quá ngưỡng này thì engine coi như không trả lời nữa. §6.4 gọi đây là một loại lỗi RIÊNG. */
const TIMEOUT_MS = 8000;

/** `/analyze` luôn lạnh (1014 ms, dựng MaskCache riêng) nên nó phải chờ app rảnh hẳn. */
const ANALYZE_IDLE_MS = 600;

/** `pipeline._SESSIONS` giữ đúng 4 phiên. Làm ấm sớm là đẩy chính ảnh đang mở ra khỏi LRU. */
const PREFETCH_IDLE_MS = 1200;

/*
 * KÉO THANH TRƯỢT: bộ điều phối quyết theo NHÓM bị đụng — adapt-khi-buông, kéo sống + khung tương
 * tác, màu bằng khối LUT, hoặc khung nét — bảng đầy đủ ở đầu `lib/draftTier.ts`. Mọi khung gửi
 * engine đều ở khổ nét `previewNonce`; khung TẠM của tầng tương tác là một trường riêng
 * (`PreviewJob.tuongTac`), engine tự rơi về khung nét khi chưa có neo.
 */

/**
 * Khổ KHUNG TƯƠNG TÁC cho khổ nét `nonce` — ĐÃ cộng bit chẵn-lẻ tuning của `nonce` (lưu Control Center
 * phải đổi khoá phiên tương tác như đổi khoá phiên nét). 0 = tầng tắt / khổ nét quá nhỏ. Đọc công tắc
 * `retouch.tuongTac` ở MỖI lần dựng job, không cần reload — xem `draftTier.ts`.
 */
function tuongTacNow(nonce: number): number {
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(TUONG_TAC_KEY);
  } catch {
    raw = null; // Node/SSR: mặc định
  }
  const kho = khoTuongTac(nonce, tiLeTuongTacFrom(raw));
  return kho > 0 ? kho + (nonce & 1) : 0;
}

/**
 * Sổ blob URL của các khung TẠM đã giao cho `<img>` (B1): thước đo `tukiem/` gắn nhãn «tạm/nét» cho TỪNG khung đã vẽ;
 * `Viewer` giữ khổ khung nét cho hình học khi khung đang hiện là khung tạm (R1); `cancel()` biết màn hình còn nợ một
 * khung nét (R4). Có trần: giữ 64 URL gần nhất (một cú kéo 3 s ≈ 40 khung) — khung tạm ĐANG hiện luôn là một trong
 * những URL mới nhất; URL rơi khỏi sổ chỉ còn ở khung giữ lại của ảnh đã rời, và lượt `open` khi quay lại vẽ khung nét.
 */
const urlTam = new Set<string>();
function ghiUrlTam(url: string): void {
  urlTam.add(url);
  while (urlTam.size > 64) urlTam.delete(urlTam.values().next().value as string);
}
/** Khung có URL này có phải khung TẠM (khung tương tác) không — cho thước đo hiệu năng Retouch. */
export function laKhungTam(url: string | null | undefined): boolean {
  return !!url && urlTam.has(url);
}

/** Làm ấm tầng tương tác trước cả `/analyze`: thiếu nó thì cú kéo Da/Bóp mặt ĐẦU TIÊN của ảnh trả
 *  1,3–1,7 s dựng phiên — việc nền duy nhất mà thiếu thì cảm được ngay. */
const LAM_AM_IDLE_MS = 500;

/** Ba lần lỗi liên tiếp thì engine có thể đã chết — hỏi lại `/health` thay vì im lặng. §6.5 */
const ERRORS_BEFORE_HEALTHCHECK = 3;

/**
 * ĐUÔI: sau khi sự kiện CUỐI CÙNG của chuỗi `onInput` tới thì chờ bao lâu rồi mới vẽ.
 *
 * Con số này quyết định app phản hồi nhanh thế nào lúc người dùng NGỪNG kéo, nên nó nhỏ và không
 * liên quan tới giá render — chờ thêm 90 ms trước một lượt render 300 ms không cứu được gì, mà
 * chờ 90 ms trước một lượt 40 ms thì thấy rõ là ì.
 *
 *   crop một mình                 RẺ NHẤT app — xem `maxWaitFloor`               → 40 ms
 *   reshape một mình              gom nhẹ, cú kéo warp cần thấy hình dạng ngay → 40 ms
 *   color / background một mình   → 40 ms (background ~24 ms/khung nhờ memo alpha chủ thể
 *                                   `Session.subject_alpha` phía engine)
 *   mọi thứ còn lại               → 90 ms, gom mạnh hơn vì render đằng nào cũng lâu
 *
 * «Background chậm» thì đo engine trước khi nới số nhịp — lần trước con số chậm không phải của nhịp.
 * Các nhóm ADAPT-KHI-BUÔNG (portrait/reshape — xem `request()`) không đi đường drag, nên hai hàm
 * nhịp này chủ yếu điều tiết nhóm realtime; các hàng còn lại vô hại và là số đo thật.
 */
function debounceFor(changed: ReadonlySet<GroupId>): number {
  if (changed.size === 1 && changed.has('crop')) return 40;
  if (changed.size === 1 && changed.has('reshape')) return 40;
  if (changed.size === 1 && (changed.has('color') || changed.has('background'))) return 40;
  return 90;
}

/**
 * TRẦN CHỜ: tối đa bao lâu một chuỗi kéo LIÊN TỤC được phép không thấy khung hình nào.
 *
 * Đây là sàn khi chưa có số đo nào của phiên hiện tại — cùng cách phân nhóm như `debounceFor()`,
 * nhưng lấy từ round-trip đo được chứ không phải từ cảm giác:
 *
 *   crop một mình                       6–32 ms    → 80   ← xem khối riêng bên dưới
 *   reshape một mình                    75–172 ms  → 90   ← xem khối riêng bên dưới
 *   color / background một mình         73–126 ms  → 130
 *   blemish / wrinkle / skin / tone     37–80 ms   → 80
 *   nhiều nhóm cùng lúc / không rõ      523–655 ms → 300 (EWMA sẽ tự kéo lên khi preset nặng)
 *
 * Vì sao không lấy thẳng 655 ms cho mọi trường hợp: một preset rỗng chỉ tốn 21 ms, và bắt người
 * kéo `wrinkle` trên ảnh chưa chỉnh gì chờ 655 ms mới thấy khung đầu tiên là tự bịa ra độ trễ.
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * VÌ SAO `crop` PHẢI CÓ NGĂN RIÊNG — LỖI ĐÃ ĐO ĐƯỢC, KHÔNG PHẢI TINH CHỈNH CHO ĐẸP
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * Không có dòng `crop` thì cả ba núm của tab Cắt ảnh rơi vào ngăn vét 300 ms — con số dành cho
 * "nhiều nhóm cùng lúc, 523–655 ms". Đo trên demo_train_1.JPG (5464×8192), cú kéo 1,4 giây,
 * 70 sự kiện con trỏ, ảnh chưa chỉnh gì:
 *
 *      núm Nắn thẳng      4 khung một cú kéo   ·  cách nhau 313 ms  ·  engine 14 ms
 *      núm Làm mềm da     11 khung             ·  cách nhau 105 ms  ·  engine 25 ms
 *
 * Tức núm RẺ NHẤT app vẽ lại THƯA NHẤT, và thưa gấp 3 lần một núm mà engine tốn gần gấp đôi.
 * 89% của nhịp 313 ms là app CỐ Ý ĐỨNG CHỜ. Với sàn 80 ms, `maxWaitFor()` vẫn không bao giờ xin
 * nhanh hơn engine phục vụ được — `rtt` là cái van, sàn chỉ là số dùng khi chưa có số đo.
 */
/*
 * `reshape` 90 chứ không 300: 300 đến từ bảng đo khổ ĐẦY 1600, còn lượt kéo đi khổ nháp (75–172 ms)
 * — sàn 300 khiến 60–75% thời gian một cú kéo bóp mặt là app CỐ Ý đứng chờ (3,3 khung/giây dù
 * engine nhanh gấp đôi). 90 chứ không 80 như `crop` vì bóp mặt vẫn là nhóm nặng nhất; `maxWaitFor()`
 * lấy `min(700, max(sàn, rtt))` nên `rtt` đo thật tự nâng cửa sổ khi máy yếu. Sàn là số của trường hợp
 * NHANH, dùng khi CHƯA có số đo.
 */
function maxWaitFloor(changed: ReadonlySet<GroupId>): number {
  if (changed.size === 1 && changed.has('crop')) return 80;
  if (changed.size === 1 && changed.has('reshape')) return 90;
  if (changed.size === 1 && (changed.has('color') || changed.has('background'))) return 130;
  if (
    changed.size === 1 &&
    (changed.has('blemish') || changed.has('wrinkle') || changed.has('skin') || changed.has('tone'))
  ) {
    return 80;
  }
  return 300;
}

/**
 * Trần tuyệt đối của cửa sổ chờ.
 *
 * Cả 7 nhóm cùng lúc đo được 523–655 ms; 700 ms là con số đó cộng biên. Có trần vì `rtt` được nuôi
 * bằng số đo thật, và MỘT lượt bất thường (phiên lạnh, máy vừa ngủ dậy, engine đang nuốt một job
 * export) không được phép khoá cứng phản hồi của cú kéo tiếp theo trong nhiều giây.
 */
const MAX_WAIT_CEILING = 700;

/** Trọng số cho lượt đo mới nhất trong EWMA của `rtt`. 0.3 ≈ ba khung là quên hết quá khứ. */
const RTT_ALPHA = 0.3;

/* ================================================================================================
 * MỘT ĐƠN VỊ CÔNG VIỆC
 * ============================================================================================== */

interface PreviewJob {
  /**
   * Thế hệ, ĐƯỢC CẤP LÚC DISPATCH chứ không phải lúc dựng job.
   *
   * §3.2 viết `gen: ++gen.current` ngay trong `flushNow()`. Làm đúng như vậy thì việc XẾP một job
   * vào ô chờ sẽ vô hiệu hoá luôn kết quả của job đang bay — và ở trường hợp nặng (preset đầy đủ,
   * render 460 ms) người dùng kéo 20 lần chỉ thấy ĐÚNG MỘT khung hình ở cuối, trong khi §3.2 hứa
   * ~2.3 fps. Đo được trên máy này: 7 request bay, 1 khung hình được vẽ.
   *
   * Cấp thế hệ lúc dispatch giữ nguyên cả hai cửa chặn — `cancel()` vẫn tăng `gen` nên mọi kết quả
   * đang bay thành rác, và cửa `photoId` không đổi — nhưng một khung hình ĐÃ TÍNH XONG thì được vẽ
   * thay vì vứt đi. Nó chậm hơn giá trị hiện tại đúng một bước, và bước sau tới trong 460 ms nữa;
   * giữ nguyên ảnh cũ hơn nhiều bước thì tệ hơn hẳn.
   *
   * An toàn vì bất biến MỘT-REQUEST-ĐANG-BAY: kết quả không bao giờ về sai thứ tự.
   */
  gen: number;
  photoId: string;
  path: string;
  /** `before` = render ảnh gốc (`params: {}` + `pipeline_version` của ảnh, gắn lúc dispatch). `after` = render với params của ảnh. */
  slot: 'before' | 'after';
  /**
   * Lấy LẠI params tại thời điểm dispatch thay vì dùng ảnh chụp lúc xếp hàng.
   * Trong lúc chờ, người dùng đã kéo thêm rồi — vẽ giá trị cũ là vẽ một khung hình đã chết.
   */
  resnapshot: boolean;
  /** Chỉ dùng khi `resnapshot === false`: `{}` cho slot `before`. */
  params: Record<string, unknown>;
  nonce: number;
  /** Phiên lạnh (640 ms – 1 s) → `previewState = 'warming'`, stage được phép trống. */
  cold: boolean;
  /** Prefetch láng giềng: không đụng vào `previewState`, không báo lỗi ra UI. */
  background: boolean;
  /** Khung CHỐT (commit · mở ảnh · tuning), không phải khung KÉO — engine cho LaMa nền bắt đầu ngay thay vì
   *  chờ 1,5 s lặng. KHÔNG phải chốt: khung «đanh lại» khi tay ngừng mà chưa buông (`sharpen`) và lượt POLL
   *  LaMa. Vắng = false (job before/nền). */
  chot?: boolean;
  /**
   * Khổ KHUNG TƯƠNG TÁC xin cho khung KÉO Da/Bóp mặt (đã cộng bit chẵn-lẻ). Vắng/0 = khung nét.
   * `maxSize` vẫn là khổ NÉT (`nonce`): engine chỉ trả khung tạm khi có neo + phiên ấm, không thì trả khung nét và
   * khai `meta.tuongTac = 0` — app đọc meta, không đoán.
   */
  tuongTac?: number;
  /**
   * Lượt XIN LẠI vì LaMa về muộn (meta `lamaPending` — xem `armLama`).
   *
   * Khác một lượt `after` thường ở đúng hai chỗ, cả hai đều vì nó KHÔNG do người dùng châm
   * ngòi: (a) không bật `previewState = 'rendering'` — không có bàn tay nào đang chờ, nháy
   * spinner mỗi 400 ms trông như app tự dưng bận; (b) không nuôi EWMA `rtt` — các khung poll
   * trong lúc LaMa còn tính trả về gần như tức thì, trộn vào là kéo tụt cửa sổ chờ của cú
   * kéo thật xuống dưới giá engine. Vẫn VẼ kết quả và vẫn đi qua đủ mọi cửa chặn khác.
   */
  lamaPoll: boolean;
  /**
   * Job ẢNH «TRƯỚC MÀU» B′ của LUT kéo (`layNenTruoc`), mang khoá bộ hình học nó được xin cho. Là một job
   * NỀN đi qua đúng `dispatch` (gọi `apiPreview` thẳng là request thứ hai bay song song — trái luật
   * MỘT-request-đang-bay — và đè ô đệm K=1 của khung After phía engine): `background` (không đụng
   * `previewState`, lỗi im lặng), params CỐ ĐỊNH (`resnapshot: false`), không bao giờ `skipCrop`, gửi
   * `khongDem`. Kết quả không vào store — vào `nenTruoc`.
   */
  nenKhoa?: string;
  /**
   * HM-RT-14 — job ẢNH SO SÁNH (bước liền trước / snapshot, `lib/snapshot.ts`): khoá bộ tham số + cờ
   * `skipCrop` chụp LÚC DỰNG (để khung so sánh trùng hình khung After đang hiện). Nền (`background`), gửi `khongDem`
   * như mọi khung phụ, ưu tiên THẤP NHẤT (`soSanhCho`). Kết quả không vào store chính — vào `useSoSanhStore`.
   */
  soSanh?: { khoa: string; skip: boolean; nguon: NguonSoSanh };
  /** Sau khi `before` xong thì nối tiếp `after` — chuỗi mở ảnh §3.4. */
  chainAfter: boolean;
  /**
   * Lượt này sinh ra từ một thao tác CHỈ ĐỘNG VÀO NHÓM `crop`.
   *
   * Chỉ để nuôi đúng ngăn `rtt` — xem `rttCrop`. Không ảnh hưởng gì tới ảnh trả về.
   */
  cropOnly: boolean;
}

/** CORE-01 · F — kích cỡ các sổ bộ điều phối giữ theo `photoId`: bằng chứng «trạng thái có trần» cho gate + thước đo. */
export interface SoDoPreview { paramsDaVe: number; lamAmTuongTac: number; nenTruoc: number; nenTruocDangXin: number; alphaGhep: number }

export interface PreviewSchedulerHandle extends PreviewScheduler {
  dispose(): void;
  soDo(): SoDoPreview;
}

let soDoDangMount: (() => SoDoPreview) | null = null;
/** Sổ của bộ điều phối ĐANG MOUNT trong `<App>` (null khi chưa mount) — chỉ thước đo `tukiem/` đọc. */
export function docSoDoPreview(): SoDoPreview | null {
  return soDoDangMount ? soDoDangMount() : null;
}

/* ================================================================================================
 * LÕI
 * ============================================================================================== */

export function createPreviewScheduler(): PreviewSchedulerHandle {
  /** Request duy nhất đang bay. `null` = engine đang rảnh. */
  let inflight: AbortController | null = null;
  /** Job đang bay là việc NỀN (prefetch · làm ấm · B′) — vòng đuổi LaMa gặp nó thì XẾP HÀNG sau nó chứ không bỏ:
   *  khung nền không mang meta của ảnh đang mở nên không ai lên dây lại vòng đuổi thay nó (CORE-01). */
  let inflightNen = false;
  /** ĐỘ SÂU HÀNG ĐỢI = 1. Ghi đè, không xếp hàng. */
  let queued: PreviewJob | null = null;
  /** Ô CHỜ RIÊNG của job B′ (CORE-01): ưu tiên THẤP hơn `queued` — chỉ bay khi ô đang-bay trống VÀ không có khung
   *  nào của người dùng đang chờ. Sâu 1, ghi đè: bộ hình học mới hơn thay bộ cũ. */
  let nenCho: PreviewJob | null = null;
  /** HM-RT-14 — ô chờ RIÊNG của job ảnh so sánh: ưu tiên THẤP NHẤT (sau `queued` và `nenCho`), sâu 1, ghi đè. Chỉ có
   *  việc khi người dùng chọn nguồn so sánh khác «ảnh gốc» VÀ đang ở Chia đôi / A-B — mặc định không bao giờ có. */
  let soSanhCho: PreviewJob | null = null;
  /**
   * XẾP một job vào ô chờ khi ô đang-bay bận — và CẮT việc nền nếu người dùng cần ô ngay.
   *
   * B′ đi chung ô đang-bay, nên «bận» có thể là một khung NỀN không ai nhìn: cú chốt rơi trúng lúc B′
   * đang dựng phải đợi hết B′ — đo 122–224 ms (B′ lạnh ở 1600–2600 px) cộng thẳng vào quãng «buông
   * tay → kết quả đúng» trên ngân sách 600 ms. `abort` thì `fetch` reject ở microtask kế, `finally`
   * gọi `xongNenTruoc` + `release`, và `release` rút chính job vừa xếp ra chạy; dấu «đang xin» được
   * nhả nên cú kéo màu kế tiếp xin lại B′ lúc ô rảnh.
   *
   * KHÔNG cắt vì một lượt `lamaPoll`: vòng đuổi hỏi lại mỗi 400 ms suốt tới 30 s, cắt theo nó là B′
   * bị giết đi giết lại và đường LUT không bao giờ có nền.
   */
  const xepHang = (job: PreviewJob): void => {
    queued = job;
    /* Luật cắt ở MỘT chỗ (`lib/huyPreview.ts`). 'nen' = luôn abort + lệnh cắt phía engine; 'keo' = khung
       kéo nét lỗi thời trước khung chốt — CHỈ khi engine khai cờ (engine cũ: chờ nó tính xong). */
    const cach = inflightJob ? cachHuyKhiXepHang(inflightJob, job) : null;
    if (cach === 'nen') {
      huyPhiaEngine();
      inflight?.abort('nen');
    } else if (cach === 'keo' && coHuyEngine()) {
      huyPhiaEngine();
      inflight?.abort('huy');
    }
  };
  /** HM-KT-06 — job đang bay (cặp với `inflight`): luật cắt đọc loại của nó, lệnh cắt gửi số thế hệ của nó. */
  let inflightJob: PreviewJob | null = null;
  /** Engine khai `previewHuy` ở `/health.features` — vắng thì không gửi `theHe` lẫn lệnh cắt (engine cũ trả 404). */
  const coHuyEngine = (): boolean => (state().health?.features ?? []).includes(PREVIEW_HUY_FEATURE);
  /** Bảo engine cắt lượt ĐANG BAY ở ranh bước kế (bắn-rồi-quên). Không cờ / không lượt ⇒ không làm gì. */
  const huyPhiaEngine = (): void => {
    if (inflightJob && inflightJob.gen > 0 && coHuyEngine()) apiPreviewHuy(inflightJob.gen);
  };
  let gen = 0;
  let debounceTimer: ReturnType<typeof setTimeout> | null = null;
  let analyzeTimer: ReturnType<typeof setTimeout> | null = null;
  let prefetchTimer: ReturnType<typeof setTimeout> | null = null;
  let lamAmTimer: ReturnType<typeof setTimeout> | null = null;
  /** B1 — ảnh → chữ ký (khổ nét · khổ tạm · công thức) lần LÀM ẤM tầng tương tác gần nhất. Một ô mỗi ảnh (không lớn
   *  dần theo số lần chốt); `quen()` dọn cùng các sổ khác. Công thức đổi ⇒ làm ấm lại lúc rảnh kế (một khung tạm ~70 ms
   *  ở nền) để mask lười của công thức MỚI ở khổ tạm sẵn trước cú kéo đầu. */
  const ttAm = new Map<string, string>();
  /** Lượt làm ấm tầng tương tác ĐANG BAY (tối đa một) — `cancel()`/`dispose()` huỷ nó. */
  let ttAmAc: AbortController | null = null;
  /**
   * MÁY «ĐANH LẠI» — dừng kéo >SETTLE_MS mà chưa buông thì xin khung nét.
   *
   * `settleTimer` là timer thật; `gate` cầm HẠN CHÓT thật (một timer cũ quên clear không bắn
   * nhầm được — xem `SettleGate.due`). CỐ Ý không nằm trong `clearIdleTimers()`: nó KHÔNG
   * phải việc idle — nó là một nửa của bất biến «dừng tay là có khung nét» (doc
   * `draftTier.ts`), và `flushNow()` của chính chuỗi kéo gọi `clearIdleTimers()` ở mọi khung.
   */
  const gate = new SettleGate();
  let settleTimer: ReturnType<typeof setTimeout> | null = null;
  /** Cú kéo gần nhất có chỉ-động-crop không — để lượt settle nuôi đúng ngăn `rtt`. */
  let settleCropOnly = false;
  /**
   * VÒNG ĐUỔI LaMa (meta `lamaPending` — xem `armLama`): timer thật của lượt xin-lại kế tiếp, và mốc mở
   * đợt đuổi hiện tại (`0` = không có đợt nào). Mốc chỉ đặt ở khung pending ĐẦU TIÊN của một đợt và
   * chỉ xoá khi thấy một khung `lamaPending` false/vắng — nhờ vậy trần `LAMA_CHASE_MAX_MS` đo «pending
   * liên tục bao lâu», một engine kẹt không giữ được app hỏi mãi.
   */
  let lamaTimer: ReturnType<typeof setTimeout> | null = null;
  let lamaSince = 0;
  /** CORE-01 — lượt `GET /lama-wait` đang NGỦ phía engine cho khung đang hiện. CHÍNH object này là con dấu sở hữu:
   *  `clearLama()` (khung mới về · đổi ảnh · cancel) gỡ nó trước rồi mới abort, nên một lượt chờ về muộn thấy
   *  `lamaAc !== ac` và tự bỏ — kết quả chờ của ảnh/công thức CŨ không bao giờ châm được một lượt xin khung. */
  let lamaAc: AbortController | null = null;
  /** Số lượt `/lama-wait` hỏng liên tiếp; ≥ 2 thì thôi dùng trong phiên này, vòng hỏi 400 ms gánh thay. */
  let lamaWaitLoi = 0;
  let consecutiveErrors = 0;
  let disposed = false;

  /**
   * Hạn chót của cửa sổ kéo đang mở (`performance.now()`), hoặc `null` khi không có cửa sổ nào.
   *
   * Mở khi sự kiện `drag` ĐẦU TIÊN sau một lần vẽ tới, đóng ngay lúc khung hình được gửi đi. Nhờ
   * vậy cửa sổ đo "bao lâu rồi chưa vẽ gì", không phải "cú kéo dài bao lâu" — một cú kéo 10 giây
   * sinh ra ~10 000/`rtt` khung hình rải đều chứ không phải một khung ở giây thứ nhất.
   */
  let dragDeadline: number | null = null;

  /**
   * Round-trip THẬT của những khung `after` gần nhất (EWMA, ms). 0 = chưa đo được lần nào.
   *
   * Chỉ nuôi bằng lượt render ẤM và không phải prefetch: phiên lạnh tốn 640 ms–1 s cho việc dựng
   * MaskCache — một chi phí chạy đúng một lần cho mỗi ảnh và không bao giờ lặp lại trong lúc kéo.
   * Trộn nó vào đây là mọi cú kéo đầu tiên trên một ảnh mới bị kéo dãn ra hơn gấp đôi.
   */
  let rtt = 0;

  /**
   * `rtt` RIÊNG cho những lượt chỉ động vào nhóm `crop`. NGĂN THỨ HAI, và chỉ có hai.
   *
   * VÌ SAO PHẢI TÁCH — đo được, không phải đề phòng: một khung hình chỉ đổi hình học tốn 6–13 ms,
   * còn một khung của thanh Làm mềm da trên đúng tấm ảnh đó tốn 1125–1346 ms. Trộn chung một
   * EWMA thì sau khi người dùng làm da xong và sang tab Cắt ảnh, `rtt` còn mang theo con số của
   * da, và `maxWaitFor()` bắt cú kéo crop chờ theo nhịp của một việc đắt gấp trăm lần. Đo được
   * ngay trên máy này: cú kéo crop ĐẦU TIÊN sau một cú kéo da ra **5 khung / nhịp 275 ms**, các
   * cú kéo sau (khi EWMA đã phai) ra **14 khung / nhịp 95 ms**. Cùng một thao tác, cùng một ảnh.
   *
   * HAI ngăn chứ không phải một ngăn cho mỗi nhóm: `crop` là nhóm DUY NHẤT mà giá một khung
   * không phụ thuộc phần còn lại của preset (engine đệm lại mọi bước trước bước hình học — xem
   * `pipeline.GeomCache`). Mọi nhóm khác đều nằm trong cùng một chuỗi và giá của chúng đi cùng
   * nhau, nên tách thêm chỉ là thêm trạng thái mà không mua được gì.
   */
  let rttCrop = 0;

  /**
   * Chữ ký của khung hình ĐANG HIỆN ở slot `after`, hoặc `null` khi chưa vẽ được gì.
   *
   * Lượt hỏi-lại LaMa chỉ gửi cờ `lamaPoll` khi chữ ký của nó TRÙNG chữ ký này (xem `hoiLai` trong
   * `dispatch()`): engine chỉ được trả thân rỗng «chưa đổi» cho đúng những pixel đang hiện.
   */
  let shownSig: string | null = null;
  /** Cử chỉ crop hiện tại (tăng ở MỌI lượt không-kéo — chốt/mở ảnh/tuning khép cử chỉ) và, cho khung đang
   *  hiện: cử chỉ + kết quả matte (phụ thuộc NGOÀI params: sau `/matte` cùng params ra ảnh khác) lúc nó được vẽ. */
  let cuChiCrop = 0;
  let shownCuChi = -1;
  let shownMatte: unknown = null;
  /** Chữ ký của khung KÉO xin tầng tạm gần nhất đã gửi — xem «KHUNG KÉO TRÙNG» trong `dispatch()`. */
  let tamXinSig: string | null = null;

  const isCropOnly = (changed: ReadonlySet<GroupId>): boolean =>
    changed.size === 1 && changed.has('crop');

  const maxWaitFor = (changed: ReadonlySet<GroupId>): number => {
    const measured = isCropOnly(changed) ? rttCrop : rtt;
    return Math.min(MAX_WAIT_CEILING, Math.max(maxWaitFloor(changed), Math.round(measured)));
  };

  const state = () => useStore.getState();

  /** Params của ảnh đang mở, đã thay nhóm bị ẩn bằng mặc định, ở dạng gửi được lên dây. */
  /** Params (dạng gửi engine) của khung `after` ĐANG HIỆN, theo ảnh — «f_cũ» của LUT kéo màu. */
  const paramsDaVe = new Map<string, Record<string, unknown>>();
  /** Tỉ lệ pixel mà BƯỚC MÀU đẩy chạm trần ở khung NÉT `after` gần nhất (engine khai `meta.kepMoi`). Luật
   *  đủ-điều-kiện của lớp LUT đọc nó — xem `lutKeo.KEP_TRAN` cho lý do KHÔNG dùng tỉ lệ kẹp tuyệt đối. Ghi cùng
   *  chỗ, tỉa cùng chỗ với `paramsDaVe`, nhưng khung TẠM không xoá nó: cú kéo màu trên khung cháy giữ đường
   *  khung tạm. */
  const kepDaVe = new Map<string, number>();
  /** Tay NGỪNG giữa một cú kéo LUT mà không `commit` (Curve/HSL/grading, huỷ con trỏ, mất focus):
   *  sau chừng này ms không có bước kéo mới thì tự render khung nét — xấp xỉ không được đứng mãi.
   *  600 chứ không 250 (`SETTLE_MS`): mỗi khung nét của nhóm màu kéo theo một lượt LaMa vá lại ~2 s. */
  const LUT_NGUNG_MS = 600;

  /* ── ẢNH «TRƯỚC MÀU» CHO Δf — Before của Viewer, hay B′ khi công thức DỜI PIXEL ─────────────────
     `ra = After + Δf(Before)` chỉ đúng khi Before trùng hình với After và là thứ MÀU thật sự nhìn
     thấy. Thứ tự engine (pipeline.py): heal → MÀU → … → bóp mặt + liquify → nền → … Hệ quả:
       · bóp mặt / liquify dời pixel SAU màu ⇒ Before lệch After ở mọi đường viền bị dời;
       · nét heal chạy TRƯỚC màu ⇒ vật đã xoá còn nguyên trong Before, Δf của nó hiện thành bóng ma.
     Cả hai chữa bằng MỘT ảnh: B′ = render với ĐÚNG ba nhóm ấy (+ crop), mọi nhóm khác mặc định — tức
     «ảnh mà màu nhìn thấy, đã dời về hình học cuối». Hình học không đổi trong một cú kéo màu nên B′
     xin MỘT lần cho mỗi bộ (crop, heal, reshape, liquify, khổ); trong lúc chờ, bước kéo đi đường
     khung nét (đúng, chỉ chậm). Nền thay thế / làm mờ (ghép SAU màu từ một matte mà Viewer không có)
     ⇒ `needsMatte` = KHÔNG đủ điều kiện — TRỪ khi phép ghép TUYẾN TÍNH (`lutGhepDuoc`): engine trả hệ
     số ghép của khung (`/preview-alpha`) và lớp LUT nhân Δf với nó — xem «HỆ SỐ GHÉP» ngay dưới. */
  const PLAIN_MAC_DINH = toPlainParams(defaultParams());
  const nenTruoc = new Map<string, { khoa: string; url: string }>();
  const nenTruocDangXin = new Map<string, string>();
  const thaNenTruoc = (photoId: string): void => {
    const cu = nenTruoc.get(photoId);
    if (cu) URL.revokeObjectURL(cu.url);
    nenTruoc.delete(photoId);
  };
  const canNenRieng = (plain: Record<string, unknown>): boolean => {
    const soNet = (g: unknown): number => ((g as { strokes?: unknown[] } | undefined)?.strokes?.length ?? 0);
    return JSON.stringify(plain.reshape ?? null) !== JSON.stringify(PLAIN_MAC_DINH.reshape ?? null) ||
      soNet(plain.liquify) > 0 || soNet(plain.heal) > 0;
  };
  /** URL ảnh «trước màu» dùng được NGAY cho công thức này, hoặc null (chưa có — đã xin, bước này đi khung nét). */
  const layNenTruoc = (photo: { id: string; path: string; beforeUrl: string | null }, plain: Record<string, unknown>, cungKhung: boolean): string | null => {
    if (!canNenRieng(plain)) return cungKhung ? photo.beforeUrl : null;
    /* `pipeline_version` vào khoá VÀ params: nó chọn phiên nét (giải mã bản ≥ 7) và luật hình học (Face Size
       bản 5, Head Pose bản 6) — thiếu nó B′ dựng phiên thứ hai và dời hình theo luật bản 1. */
    const khoa = JSON.stringify([state().previewNonce, plain.crop ?? null, plain.heal ?? null, plain.reshape ?? null, plain.liquify ?? null, plain.pipeline_version ?? null]);
    const co = nenTruoc.get(photo.id);
    if (co?.khoa === khoa) return co.url;
    if (nenTruocDangXin.get(photo.id) !== khoa) {
      nenTruocDangXin.set(photo.id, khoa);
      const params: Record<string, unknown> = {};
      for (const g of ['crop', 'heal', 'reshape', 'liquify', 'pipeline_version']) if (plain[g] !== undefined) params[g] = plain[g];
      /* CORE-01: B′ là MỘT JOB NỀN của bộ điều phối, không phải một `apiPreview` bắn ngang (xem `PreviewJob.nenKhoa`).
         Ô đang-bay bận ⇒ nằm `nenCho`, `release()` rút nó ra khi không còn khung nào của người dùng chờ. */
      const job: PreviewJob = {
        gen: 0, photoId: photo.id, path: photo.path, slot: 'before', resnapshot: false, params,
        nonce: state().previewNonce, cold: false, background: true, chainAfter: false,
        lamaPoll: false, cropOnly: false, nenKhoa: khoa,
      };
      if (inflight) nenCho = job;
      else void dispatch(job);
    }
    return null;
  };
  /** Khung B′ vừa về (đã qua hai cửa `gen`/ảnh-còn-trong-phiên của `dispatch`). Bộ hình học mới hơn đang xin ⇒ bỏ. */
  const nhanNenTruoc = (job: PreviewJob, blob: Blob): void => {
    if (nenTruocDangXin.get(job.photoId) !== job.nenKhoa) return;
    thaNenTruoc(job.photoId);
    while (nenTruoc.size >= 3) thaNenTruoc(nenTruoc.keys().next().value as string);
    nenTruoc.set(job.photoId, { khoa: job.nenKhoa as string, url: URL.createObjectURL(blob) });
  };
  /* ── HỆ SỐ GHÉP CHO KÉO MÀU TRÊN CÔNG THỨC THAY NỀN ──────────────────────────────────────────────
     `needsMatte` đẩy MỌI cú kéo màu sang khung nét (~1 khung mỗi 1,4 s trên ảnh 8192×5464). Nền đổi bằng
     phép ghép TUYẾN TÍNH theo F (`lutGhepDuoc`) thì `Δra = sub·ΔF`: xin MỘT lần hệ số ghép `sub` của đúng
     khung After (cùng phiên, khổ, crop/nền, trạng thái matte) và lớp LUT nhân Δf với nó. Trong lúc chờ,
     bước kéo đi khung nét. Kết quả `null` (matte lạnh / ngoài hợp đồng) cũng được NHỚ theo khoá. */
  const alphaGhep = new Map<string, { khoa: string; alpha: AlphaGhep | null }>();
  const alphaDangXin = new Map<string, string>();
  const layAlphaGhep = (photo: { id: string; path: string }, plain: Record<string, unknown>): AlphaGhep | null => {
    const khoa = JSON.stringify([state().previewNonce, plain.crop ?? null, plain.background ?? null, plain.pipeline_version ?? null, state().matteResults[photo.path] ?? null]);
    const co = alphaGhep.get(photo.id);
    if (co?.khoa === khoa) return co.alpha;
    if (alphaDangXin.get(photo.id) !== khoa) {
      alphaDangXin.set(photo.id, khoa);
      void apiPreviewAlpha(photo.path, state().previewNonce, plain).then((alpha) => {
        if (disposed || alphaDangXin.get(photo.id) !== khoa) return;
        alphaDangXin.delete(photo.id);
        alphaGhep.delete(photo.id);
        while (alphaGhep.size >= 3) alphaGhep.delete(alphaGhep.keys().next().value as string);
        alphaGhep.set(photo.id, { khoa, alpha });
      }).catch(() => { if (alphaDangXin.get(photo.id) === khoa) alphaDangXin.delete(photo.id); });
    }
    return null;
  };
  /** Job B′ kết thúc (về · hỏng · bị huỷ · bị bỏ khỏi ô chờ): nhả dấu «đang xin» để lần cần kế tiếp xin lại được. */
  const xongNenTruoc = (job: PreviewJob | null): void => {
    if (job?.nenKhoa !== undefined && nenTruocDangXin.get(job.photoId) === job.nenKhoa) nenTruocDangXin.delete(job.photoId);
  };
  let lutNgungTimer: ReturnType<typeof setTimeout> | null = null;
  /** Một cú kéo LUT đang diễn ra (chưa có khung nét nào kết thúc nó) — `khiHong` về muộn chỉ được bắn khi còn đúng. */
  let lutKeoSong = false;
  const clearLutNgung = (): void => {
    if (lutNgungTimer !== null) clearTimeout(lutNgungTimer);
    lutNgungTimer = null;
  };

  const snapshot = (): { plain: Record<string, unknown>; params: RetouchParams } | null => {
    const s = state();
    const photo = s.photoId ? s.photos[s.photoId] : undefined;
    if (!photo) return null;
    const params = withBypass(photo.params, s.groupBypassed);
    return { plain: toPlainParams(params), params };
  };

  const clearIdleTimers = (): void => {
    if (analyzeTimer !== null) clearTimeout(analyzeTimer);
    if (lamAmTimer !== null) clearTimeout(lamAmTimer);
    lamAmTimer = null;
    if (prefetchTimer !== null) clearTimeout(prefetchTimer);
    analyzeTimer = null;
    prefetchTimer = null;
  };

  /* ── việc chạy khi app đã rảnh ───────────────────────────────────────────── */

  /**
   * Ba việc nền, cả ba đều CHỜ CHO APP RẢNH rồi mới chạy, vì cả ba đều tranh CPU với preview —
   * và người đang kéo slider luôn quan trọng hơn một con số thống kê chưa ai hỏi.
   *
   * THỨ TỰ LÀ CÓ CHỦ Ý, theo mức độ người dùng CẢM ĐƯỢC nếu thiếu:
   *
   *   500 ms   tầng tương tác thiếu nó → cú kéo Da/Bóp mặt ĐẦU TIÊN đứng 1,3–1,7 s. Cảm ngay.
   *   600 ms   /analyze       thiếu nó → mất mấy gợi ý. Không ai đang chờ.
   *  1200 ms   ảnh kế tiếp    thiếu nó → chuyển ảnh chậm hơn. Xảy ra sau, không phải bây giờ.
   */
  const scheduleIdleWork = (): void => {
    clearIdleTimers();
    const photoId = state().photoId;
    if (!photoId) return;

    lamAmTimer = setTimeout(() => {
      lamAmTimer = null;
      const s = state();
      const photo = s.photoId ? s.photos[s.photoId] : undefined;
      // Canvas không có path → `/preview` sẽ `imread('')`. Đường warm này không được chạm nó.
      if (!photo || isCanvas(photo) || isBrokenPhotoError(photo.error) || inflight || queued) return;
      // LÀM ẤM TẦNG TƯƠNG TÁC: phiên nháp ở khổ tạm + một khung tạm thử từ neo của khung nét vừa vẽ — cú kéo
      // Da/Bóp mặt đầu tiên không phải trả 1,3–1,7 s dựng phiên. Chỉ ảnh CÓ MẶT (tầng phục vụ hai nhóm chân dung).
      {
        const kho = tuongTacNow(s.previewNonce);
        if (!kho || !(Number(photo.faces ?? 0) > 0) || !photo.afterUrl) return;
        /* Khoá làm ấm = (khổ nét · khổ tạm · TẬP NHÓM đang bật), KHÔNG phải cả công thức: khoá theo công thức
           là làm ấm lại sau MỖI cú chốt, rơi trùng khung đầu của cú kéo kế và dời `/analyze` vào giữa lượt đổi
           ảnh. Tập nhóm chỉ đổi khi một nhóm bật/tắt — lúc mask lười MỚI ở khổ tạm mới cần. */
        const snap = snapshot();
        const nhom = snap
          ? Object.keys(snap.plain).filter((g) => JSON.stringify(snap.plain[g]) !== JSON.stringify(PLAIN_MAC_DINH[g])).sort().join(',')
          : '';
        const ky = `${s.previewNonce}:${kho}:${nhom}`;
        if (ttAm.get(photo.id) === ky || ttAmAc || !snap) return;
        /* Engine giữ MỘT phiên tương tác (`_TRAN_PHIEN_TUONG_TAC = 1`): làm ấm ảnh này là đuổi phiên của ảnh trước. Sổ
           phía app phải phản chiếu đúng ghế ấy — giữ khoá của ảnh cũ thì A→B→A không làm ấm lại A và cú kéo đầu tiên
           của A rơi trọn về khung nét (sau 3.0 §1, `check:dua` TUONG-09). */
        ttAm.clear();
        ttAm.set(photo.id, ky);
        /* NGOÀI ô đang-bay, cùng lệ `/analyze`: đi qua `dispatch` thì lượt làm ấm ĐẦU của một ảnh (dựng phiên
           1,3–1,7 s) giữ ô, prefetch thấy ô bận nên bỏ lượt, và `release` hẹn lại toàn bộ việc rảnh từ số 0 ⇒ ảnh
           kế không bao giờ được làm ấm khi làm việc liên tục. Việc này không vẽ gì nên không có kết quả lỗi thời
           để chặn; engine vẫn làm nó ở một luồng như `/analyze`. Hỏng ⇒ quên khoá để lần rảnh sau thử lại. */
        const ac = new AbortController();
        ttAmAc = ac;
        const id = photo.id;
        void apiLamAmTuongTac(photo.path, snap.plain, kho, s.previewNonce, ac.signal)
          .catch(() => { if (ttAm.get(id) === ky) ttAm.delete(id); })
          .finally(() => { if (ttAmAc === ac) ttAmAc = null; });
      }
    }, LAM_AM_IDLE_MS);

    analyzeTimer = setTimeout(() => {
      analyzeTimer = null;
      const s = state();
      const photo = s.photoId ? s.photos[s.photoId] : undefined;
      // Canvas không có ảnh để `/analyze`.
      if (!photo || isCanvas(photo) || photo.analysis || isBrokenPhotoError(photo.error) || inflight || queued) return;
      void apiAnalyze(photo.path)
        .then((analysis) => {
          // Ảnh có thể đã đổi trong 1 giây `/analyze` chạy — ghi vào đúng ảnh đã hỏi, không phải
          // vào ảnh đang mở.
          state()._applyAnalysis(photo.id, analysis);
        })
        .catch(() => {
          /* `/analyze` hỏng không làm hỏng việc chỉnh ảnh — nó chỉ là gợi ý. */
        });
    }, ANALYZE_IDLE_MS);

    prefetchTimer = setTimeout(() => {
      prefetchTimer = null;
      const s = state();
      if (inflight || queued || !s.photoId) return;
      const index = s.photoIds.indexOf(s.photoId);
      // TỐI ĐA MỘT ảnh. Làm ấm 3 ảnh kế tiếp là đẩy chính ảnh đang mở ra khỏi LRU 4 ô, và lần kéo
      // slider tiếp theo trả lại 640 ms.
      const nextId = index >= 0 ? s.photoIds[index + 1] : undefined;
      const next = nextId ? s.photos[nextId] : undefined;
      // Ảnh kế tiếp là một canvas thì KHÔNG warm — nó không có file để `/preview`.
      if (!next || isCanvas(next) || next.beforeUrl || isBrokenPhotoError(next.error)) return;
      dispatch({
        gen: 0,
        photoId: next.id,
        path: next.path,
        slot: 'before',
        resnapshot: false,
        params: {},
        nonce: s.previewNonce,
        cold: true,
        background: true,
        chainAfter: false,
        lamaPoll: false,
        cropOnly: false,
      });
    }, PREFETCH_IDLE_MS);
  };

  /* ── dựng job ────────────────────────────────────────────────────────────── */

  /**
   * Mọi thứ quyết định TỪNG BYTE của ảnh engine sẽ trả về, gói thành một chuỗi: hai lượt cùng chữ
   * ký ⇒ cùng ảnh.
   *
   * Khi `skipCrop` bật (đang biên tập crop) engine thay `crop.rect` bằng TOÀN KHUNG
   * (`pipeline._crop_for_render`) — khung chọn vẽ ở phía trình duyệt — nên chữ ký cũng hạ `rect`
   * về toàn khung, nếu không hai khung cho cùng một tấm ảnh lại mang hai chữ ký khác nhau.
   */
  const renderSignature = (job: PreviewJob, params: Record<string, unknown>,
                           skip: boolean): string => {
    const p = skip && params.crop
      ? { ...params, crop: { ...(params.crop as Record<string, unknown>), rect: [0, 0, 1, 1] } }
      : params;
    return `${job.slot}|${job.photoId}|${job.nonce}|${skip ? 1 : 0}|${JSON.stringify(p)}`;
  };

  const makeAfterJob = (photoId: string, path: string, cold: boolean,
                        cropOnly = false, chot = true): PreviewJob => ({
    gen: 0, // cấp lúc dispatch
    photoId,
    path,
    slot: 'after',
    resnapshot: true,
    params: {},
    nonce: state().previewNonce,
    cold,
    background: false,
    chainAfter: false,
    lamaPoll: false,
    cropOnly,
    chot,
  });

  const makeBeforeJob = (photoId: string, path: string): PreviewJob => ({
    gen: 0, // cấp lúc dispatch
    photoId,
    path,
    slot: 'before',
    resnapshot: false,
    params: {},
    nonce: state().previewNonce,
    cold: true,
    background: false,
    chainAfter: true,
    lamaPoll: false,
    cropOnly: false,
  });

  /**
   * Lượt `/preview` này có cần khung CHƯA CẮT không? Hai loại công cụ cần:
   *
   *   · Biên tập crop — khung chọn phải nằm trên toàn khung. Bấm APPLY (`cropEditing = false`)
   *     là tắt cờ ngay trong tab, người dùng thấy kết quả cắt mà không phải rời tab.
   *   · Cọ có toạ độ trong hệ ảnh CHƯA cắt — cọ rà phông (`bgSpotPick`: bước phông chạy TRƯỚC bước
   *     hình học), cọ vá (`useHealStore.tool`: `healing.apply` chạy đầu chuỗi) và Liquify
   *     (`useToolStore.liquifyOn`: `reshape.warp` chạy trước hình học). Rà trên preview đã cắt là mọi
   *     nét lệch đúng bằng phép cắt; hiện toàn khung thì hai hệ trùng nhau với MỌI loại hình học.
   *
   * Vế cọ hỏi HAI câu, tách bạch:
   *   · `coCuaTabDangCam()` — cọ có thuộc TAB ĐANG MỞ không (cùng cổng mà `Viewer` dùng để gắn lớp
   *     phủ, nên lớp phủ và cờ render không thể nói hai chuyện khác nhau). Không hỏi thì cầm Heal ở
   *     tab Chân dung → sang tab Cắt → Apply vẫn ra khung chưa cắt («crop trông như không áp dụng»);
   *   · `canKhungChuaCat()` — phép cắt này app có chiếu ngược được không. Chiếu được thì nét đi qua
   *     `lib/khungNet.ts` ở mép `Viewer` và khung xem GIỮ NGUYÊN ảnh đã cắt (không «quay về khung gốc»).
   * Hồ sơ đầy đủ ở đầu `store/nhaCo.ts` và `lib/khungNet.ts`.
   */
  const skipCropNow = (): boolean => {
    const s = state();
    if (s.section === 'ai' && useToolStore.getState().aiImageFullFrame) return true;
    if (s.section === 'crop' && s.cropEditing) return true;
    const photo = s.photoId ? s.photos[s.photoId] : null;
    return (
      canKhungChuaCat(photo?.params.crop, khoAnhGoc(photo))
      && coCuaTabDangCam(s.section, s.bgSpotPick)
    );
  };

  /**
   * `skipCrop` VÌ CỌ (không phải vì đang biên tập crop) — hai ca ấy cần hai khung KHÁC NHAU.
   *
   * Biên tập crop: engine phải giữ xoay/lật (bấm «Rotate L» thì thấy ảnh xoay rồi mới đặt khung cắt),
   * và `pipeline._crop_for_render` làm đúng thế: `skipCrop` chỉ hạ `rect` về `[0,0,1,1]`.
   *
   * CỌ thì ngược lại: với `flip_h` bật, khung `skipCrop` là ảnh ĐÃ LẬT, còn nét lưu xuống được engine
   * đọc trên ảnh CHƯA LẬT — nét rơi đối xứng gương, im lặng. Nên khi cọ mượn khung gốc thì app hạ
   * TOÀN BỘ nhóm hình học, không chỉ `rect`: hai hệ toạ độ trùng nhau tuyệt đối.
   */
  const HINH_HOC_TRUNG = {
    rect: [0, 0, 1, 1], angle: 0, quarter_turns: 0, flip_h: false, flip_v: false,
    perspective_v: 0, perspective_h: 0, eye_alignment: false, subject_locate: false,
  } as const;
  const haHinhHoc = (p: Record<string, unknown>): Record<string, unknown> => ({
    ...p,
    crop: { ...(p.crop as Record<string, unknown> | undefined), ...HINH_HOC_TRUNG },
  });

  /** LỚP GIẢI MÃ của công thức — bản ≥ 7 giải mã RAW/16-bit khác bản 1–6 (`giai_ma_sau.che_do_giai_ma`). */
  const giaiMaSau = (params: { pipeline_version?: unknown }): boolean =>
    pipelineVersionOf(params.pipeline_version) >= PIPELINE_VERSION_MAT_LON_RAW_SAU;
  /** DANH TÍNH của một ảnh `before` = lớp giải mã + chữ ký crop. Nâng cấp / ⌘Z nâng cấp / mở lại ảnh đổi lớp giải mã ⇒
   *  chữ ký lệch ⇒ dựng lại Before (trước: chỉ crop ⇒ Before của RAW đang mở giữ giải mã cũ). Bản 1–6 giữ ĐÚNG chữ ký cũ. */
  const chuKyBefore = (params: { pipeline_version?: unknown }, crop: string | null): string | null =>
    giaiMaSau(params) ? `giaiMa7|${crop ?? ''}` : crop;
  /** Chữ ký mà một `before` PHẢI có thì mới dùng lại được ngay bây giờ. */
  const wantedCropSig = (params: RetouchParams): string | null =>
    chuKyBefore(params, skipCropNow() ? null : cropSignature(params));

  /* ── ẢNH SO SÁNH (HM-RT-14) — «bước liền trước» hoặc một snapshot, thay ảnh gốc ở Chia đôi / A-B ──────
     LUẬT MỘT-REQUEST-ĐANG-BAY giữ nguyên: ảnh so sánh là một job NỀN đi qua đúng `dispatch`, chỉ bay khi ô đang-bay
     trống, KHÔNG còn khung nào của người dùng chờ (`queued`), không có B′ chờ (`nenCho`), không đang đếm debounce hay
     máy «đanh lại» — và bị CẮT (`xepHang`) ngay khi một khung của người dùng cần ô. Mặc định (nguồn «ảnh gốc») hàm
     `soSanhMuon` trả null ở dòng đầu ⇒ 0 lượt `/preview` thêm, bộ điều phối chạy đúng như trước. */
  /** Khoá của job so sánh đang bay HOẶC đang nằm `soSanhCho` — không xin trùng. */
  let soSanhDangXin: string | null = null;
  /** Khoá vừa HỎNG (lỗi engine / quá hạn) — không xin lại chừng nào khoá chưa đổi (không vòng xin–hỏng vô tận). */
  let soSanhHong: string | null = null;
  const soSanhMuon = (): { photoId: string; path: string; khoa: string; params: Record<string, unknown>; skip: boolean;
                           nguon: NguonSoSanh } | null => {
    const ss = useSoSanhStore.getState();
    if (ss.nguon === 'goc') return null;
    const s = state();
    if (s.viewMode !== 'split' && s.viewMode !== 'ab') return null;
    const photo = s.photoId ? s.photos[s.photoId] : undefined;
    if (!photo || isCanvas(photo) || isBrokenPhotoError(photo.error) || !photo.afterUrl) return null;
    const nguon = nguonHieuLuc(ss.nguon, photo);
    const ref = thamSoSoSanh(nguon, photo, s.history, s.historyIndex);
    if (!ref) return null;
    const skip = skipCropNow();
    let params = plainSoSanh(toPlainParams(withBypass(ref, s.groupBypassed)),
                             toPlainParams(withBypass(photo.params, s.groupBypassed)));
    // Cùng luật với khung After (`dispatch`): cọ mượn khung gốc ⇒ hạ trọn nhóm hình học, trừ khi đang biên tập crop.
    if (skip && !(s.section === 'crop' && s.cropEditing)) params = haHinhHoc(params);
    return { photoId: photo.id, path: photo.path, skip, params, nguon,
             khoa: `${photo.id}|${s.previewNonce}|${skip ? 1 : 0}|${JSON.stringify(params)}` };
  };
  const xongSoSanh = (job: PreviewJob | null): void => {
    if (job?.soSanh && soSanhDangXin === job.soSanh.khoa) soSanhDangXin = null;
  };
  /**
   * Xét lại ảnh so sánh: gọi lúc ô đang-bay vừa RẢNH (cuối `release`, trước việc rảnh) và khi nguồn / chế độ xem đổi.
   * Trả true khi đã dispatch hoặc xếp một job (người gọi không hẹn việc rảnh — `release` của job ấy sẽ hẹn).
   */
  const xetSoSanh = (): boolean => {
    const ss = useSoSanhStore.getState();
    const muon = soSanhMuon();
    const coRoi = !muon || (ss.anh?.photoId === muon.photoId && ss.anh.khoa === muon.khoa) || soSanhHong === muon.khoa;
    if (!muon || coRoi) {
      ss._datDangDung(false);
      if (soSanhCho) { xongSoSanh(soSanhCho); soSanhCho = null; }
      return false;
    }
    ss._datDangDung(true);
    if (soSanhDangXin === muon.khoa) return false;
    xongSoSanh(soSanhCho);
    soSanhDangXin = muon.khoa;
    const job: PreviewJob = {
      gen: 0, photoId: muon.photoId, path: muon.path, slot: 'before', resnapshot: false, params: muon.params,
      nonce: state().previewNonce, cold: false, background: true, chainAfter: false, lamaPoll: false,
      cropOnly: false, soSanh: { khoa: muon.khoa, skip: muon.skip, nguon: muon.nguon },
    };
    if (inflight || queued !== null || nenCho !== null || debounceTimer !== null || gate.armed()) soSanhCho = job;
    else void dispatch(job);
    return true;
  };

  /**
   * Cú kéo NGAY BÂY GIỜ có được vẽ khung TẠM (khổ nhỏ hơn khổ nét) không: chỉ ở chế độ xem `after`,
   * và không trong chế độ nào đang cầm cọ/crop (`skipCropNow()` gom đúng tập đó — crop editing, rà
   * phông, vá, liquify, cọ mask — cùng một tập mà overlay đang vẽ đè lên stage). So sánh đặt khung
   * nét cạnh khung tạm là «hiệu ứng mờ» giả; cọ cần khung nét để nhắm.
   */
  const khungTamDuocPhep = (): boolean => state().viewMode === 'after' && !skipCropNow();
  /** B1 — phán quyết KHUNG TƯƠNG TÁC của SỰ KIỆN KÉO đang xử lý, quyết MỘT lần tại `request` (cùng chỗ lên dây máy
   *  «đanh lại»): nhóm kéo-sống, tầng bật, `khungTamDuocPhep()`. Quyết ở `flushNow` là hai thời điểm — điều kiện lật
   *  trong cửa sổ debounce của cú kéo cuối (đổi viewMode/buông cọ) rồi giữ chuột là một khung tạm đọng không ai canh. */
  let dragTuongTac = false;

  const clearSettle = (): void => {
    if (settleTimer !== null) clearTimeout(settleTimer);
    settleTimer = null;
  };

  /**
   * Lượt «đanh lại»: SETTLE_MS sau sự kiện kéo cuối cùng mà chưa có `commit` — xin khổ nét
   * với đúng params hiện tại (`resnapshot` lo phần đó). Đi qua đúng cửa của mọi job khác:
   * một request đang bay thì chỉ ghi đè ô chờ. Ghi đè một job kéo đang xếp hàng là ĐÚNG —
   * nó là giá trị cuối của cú kéo, và bản nét resnapshot chính giá trị đó.
   */
  const sharpen = (): void => {
    if (disposed) return;
    const s = state();
    const photo = s.photoId ? s.photos[s.photoId] : undefined;
    if (!photo || isCanvas(photo) || isBrokenPhotoError(photo.error)) return;
    gate.sharp();
    /* `chot = false`: lượt «đanh lại» bắn khi tay CÒN ĐÈ (dừng > SETTLE_MS / LUT_NGUNG_MS) — một `commit` gần
       như chắc chắn sẽ theo sau. `chot` mặc định thì mỗi lần ngập ngừng lại mở cổng lặng 1,5 s của LaMa
       (`nhip_keo.moc_lang`) và một job LaMa ~2 s KHÔNG ngắt được khởi động giữa cú kéo. Buông tay mà KHÔNG nhích
       thêm thì `commit` mang đúng công thức này trúng ô đệm «đang treo» của engine; engine mở cổng ở đó
       (`pipeline.render_preview`: khung CHỐT + `lamaPending` ⇒ lùi `doi_ts`). Không có commit nào tới
       (pointer-cancel) thì cổng lặng thường vẫn mở sau 1,5 s. */
    const job = makeAfterJob(photo.id, photo.path, false, settleCropOnly, false);
    if (inflight) {
      xepHang(job);
      return;
    }
    void dispatch(job);
  };

  /* ── vòng đuổi LaMa (meta `lamaPending`) ────────────────── */

  const clearLama = (): void => {
    if (lamaTimer !== null) clearTimeout(lamaTimer);
    lamaTimer = null;
    const ac = lamaAc;
    lamaAc = null; // gỡ con dấu TRƯỚC khi abort — `.catch` của lượt chờ thấy `lamaAc !== ac` và không lùi về timer
    ac?.abort('lama');
  };
  /** CORE-01 — «khung đang hiện là bản tạm, còn đang vá»: xem `previewRefining` bên store. */
  const datTinhChinh = (on: boolean): void => state()._setPreviewRefining(on);
  /** Thôi đuổi (khung đủ đã về · quá trần 30 s · lượt hỏi hỏng): tắt mọi đồng hồ/lượt chờ VÀ tắt cờ «đang vá». */
  const thoiDuoiLama = (): void => {
    clearLama();
    datTinhChinh(false);
  };
  const mocCua = (meta: { lamaMoc?: unknown }): number | null =>
    typeof meta.lamaMoc === 'number' && Number.isFinite(meta.lamaMoc) ? meta.lamaMoc : null;

  /**
   * Một khung NÉT vừa về khai `lamaPending: true` → hẹn xin lại sau `LAMA_POLL_MS`. Lượt
   * xin-lại đi qua ĐÚNG `dispatch` thường (`resnapshot` lấy params hiện tại, đủ mọi cửa
   * chặn `gen`/`photoId`), chỉ mang cờ `lamaPoll` để không nháy spinner và không nuôi EWMA.
   *
   * NHƯỜNG TUYỆT ĐỐI cho việc thật — timer nổ mà thấy bất kỳ dấu hiệu nào của một lượt render
   * đang chạy/sắp chạy (`inflight`, ô chờ, debounce đang đếm, máy đanh-lại đang lên dây tức
   * người dùng đang KÉO một thanh adapt) thì BỎ, không dời: chính khung của lượt đó sẽ mang
   * meta mới và tự lên dây lại nếu LaMa vẫn chưa xong. Nhờ luật đó vòng đuổi không bao giờ
   * chen một request vào giữa chuỗi kéo — bất biến «kéo adapt = 0 request» giữ nguyên.
   */
  /**
   * HAI ĐƯỜNG LÊN DÂY, MỘT LUẬT BẮN. Engine khai `lamaMoc` ⇒ app NGỦ trên `GET /lama-wait` và được đánh thức
   * đúng lúc trạm nền ghi xong (`banLama` chạy NGAY — không 0–400 ms trễ vì lượng tử hoá nhịp, không khung
   * hỏi vô ích). Engine cũ / route hỏng ⇒ `henLama`: đồng hồ `LAMA_POLL_MS`. Cả hai đi qua ĐÚNG `banLama`
   * nên luật nhường không có bản thứ hai.
   */
  const banLama = (photoId: string, moc: number | null): void => {
    if (disposed) return;
    // Một khung THẬT đang chạy/sắp chạy ⇒ BỎ: chính khung ấy mang meta mới và tự lên dây lại.
    if ((inflight && !inflightNen) || queued !== null || debounceTimer !== null || gate.armed()) return;
    /* ĐANG KÉO MÀU BẰNG LUT: đường LUT không giữ `inflight`/`debounceTimer` bận như đường khung nét, nên luật
       nhường ở trên không thấy cú kéo — vòng đuổi sẽ bắn `/preview` `chot=true` với giá trị GIỮA cú kéo (memo
       trượt, mở cổng lặng LaMa, ~2 s CPU vứt đi), khung về thì ảnh giật lùi và lớp LUT bị xoá. HOÃN chứ không
       bỏ: khung nét kết thúc cú kéo sẽ tự lên dây lại, nhưng nếu khối chưa kịp về thì không ai lên dây — nên
       tự hẹn lại. */
    if (lutNgungTimer !== null || docLutKeo() !== null) { henLama(photoId, moc); return; }
    const s = state();
    const photo = s.photoId === photoId ? s.photos[photoId] : undefined; // sang ảnh khác: `cancel()` thường dọn trước, đây là lưới thứ hai
    if (!photo || isCanvas(photo) || isBrokenPhotoError(photo.error)) { thoiDuoiLama(); return; }
    // Lượt POLL không phải khung CHỐT: nó chỉ hỏi «LaMa xong chưa». Để `chot` mặc định thì lượt poll đầu giữa một
    // nhịp ngập ngừng (tay còn đè) mở cổng lặng của engine — đúng thứ `sharpen()` vừa thôi làm.
    const job: PreviewJob = { ...makeAfterJob(photoId, photo.path, false, false, false), lamaPoll: true };
    /* Việc NỀN đang bay (B′ · prefetch · làm ấm): XẾP sau nó chứ không bỏ và không hẹn 400 ms — khung nền không mang
       meta của ảnh này nên bỏ là vòng đuổi chết (bản tạm đứng mãi), hẹn lại là trả đúng cái trễ vừa gỡ. Khung
       thật nào tới sau cũng ghi đè ô chờ — và mang meta mới, đúng luật cũ. Và KHÔNG cắt việc nền theo lượt
       poll: `xepHang` giải thích vì sao (vòng đuổi tới 30 s sẽ giết B′ đi giết lại). */
    if (inflight) { xepHang(job); return; }
    void dispatch(job);
  };
  const henLama = (photoId: string, moc: number | null): void => {
    if (lamaTimer !== null) clearTimeout(lamaTimer);
    lamaTimer = setTimeout(() => {
      lamaTimer = null;
      banLama(photoId, moc);
    }, LAMA_POLL_MS);
  };
  const armLama = (photoId: string, moc: number | null): void => {
    clearLama();
    datTinhChinh(true);
    if (moc === null || lamaWaitLoi >= 2) { henLama(photoId, moc); return; }
    const ac = new AbortController();
    lamaAc = ac;
    void apiLamaWait(moc, LAMA_WAIT_MS, ac.signal).then((tra) => {
      if (lamaAc !== ac || disposed) return; // đã có khung/ảnh mới hơn — lượt chờ này không còn của ai
      lamaAc = null;
      lamaWaitLoi = 0;
      if (tra.changed) { banLama(photoId, moc); return; }
      // Hết một lượt chờ mà chưa trạm nào xong: còn trong trần thì ngủ tiếp, quá trần thì thôi (như vòng 400 ms).
      if (performance.now() - lamaSince <= LAMA_CHASE_MAX_MS) armLama(photoId, moc);
      else thoiDuoiLama();
    }).catch(() => {
      if (lamaAc !== ac || disposed) return; // bị `clearLama()` huỷ — không phải lỗi
      lamaAc = null;
      lamaWaitLoi += 1;
      henLama(photoId, moc); // route hỏng/engine lạ: vòng hỏi 400 ms gánh, đúng hành vi trước 1.9
    });
  };

  /* ── điều phối ───────────────────────────────────────────────────────────── */

  function flushNow(reason: PreviewReason): void {
    if (disposed) return;
    clearIdleTimers();
    const s = state();

    if (reason.kind === 'warm') {
      // Prefetch đi qua đường idle ở trên, không chen ngang ở đây.
      scheduleIdleWork();
      return;
    }

    let job: PreviewJob | null = null;

    if (reason.kind === 'open' || reason.kind === 'tuning') {
      const photoId = reason.kind === 'open' ? reason.photoId : s.photoId;
      const photo = photoId ? s.photos[photoId] : undefined;
      if (!photo) return;
      // Ảnh đã được làm ấm sẵn thì bỏ luôn lượt render ảnh gốc — nó là thứ đắt nhất (640 ms).
      // "Ấm" giờ gồm cả HÌNH HỌC: một `before` render không crop (prefetch, hoặc từ phiên tab
      // Crop) không dùng lại được cho một ảnh đã cắt — chữ ký crop phải khớp.
      job =
        photo.beforeUrl && photo.meta && reason.kind === 'open' && photo.beforeCropSig === wantedCropSig(photo.params)
          ? makeAfterJob(photo.id, photo.path, false)
          : makeBeforeJob(photo.id, photo.path);
    } else {
      const photo = s.photoId ? s.photos[s.photoId] : undefined;
      if (!photo) return;
      // Cửa «đợi mặt nạ» nằm ở `dispatch()` — chỗ duy nhất mọi lượt render đi qua (`matteGate()`).
      // `before` mang nhóm crop của ảnh, nên một commit đổi hình học (kéo tay nắm xong, bấm
      // APPLY, đổi góc) làm nó lỗi thời — render lại `before` trước, lượt `after` tự nối đuôi
      // qua `chainAfter`. Pha drag thì không: đang kéo không ai nhìn thanh so sánh, và trả 640ms
      // cho mỗi khung kéo là giết chết cảm giác trực tiếp.
      job =
        reason.kind === 'commit' && photo.beforeUrl && photo.beforeCropSig !== wantedCropSig(photo.params)
          ? makeBeforeJob(photo.id, photo.path)
          : makeAfterJob(photo.id, photo.path, false, isCropOnly(reason.changed), reason.kind !== 'drag');
      // B1: khung KÉO của nhóm kéo-sống xin khung TƯƠNG TÁC (engine tự rơi về khung nét khi chưa có neo/phiên ấm).
      if (reason.kind === 'drag' && dragTuongTac && job.slot === 'after') {
        const kho = tuongTacNow(job.nonce);
        if (kho > 0) job.tuongTac = kho;
      }
    }

    // MỘT request đang bay → KHÔNG dispatch cái mới, chỉ ghi đè ô chờ (và cắt việc nền — xem `xepHang`).
    if (inflight) {
      xepHang(job);
      return;
    }
    dispatch(job);
  }

  function request(reason: PreviewReason): void {
    if (disposed) return;

    if (debounceTimer !== null) clearTimeout(debounceTimer);
    debounceTimer = null;

    if (reason.kind !== 'drag') {
      cuChiCrop += 1; // A7: lượt không-kéo khép cử chỉ crop — khung của cử chỉ cũ không còn là «đang hiện trong cử chỉ này»
      clearLutNgung(); // commit/open/tuning tự nó là khung nét — không cần lưới «tay ngừng»
      lutKeoSong = false; // cú kéo LUT (nếu có) đã kết thúc: `khiHong` về muộn không được bắn đè lên khung chốt
      if (reason.kind === 'open') xoaLutKeo(); // đổi ảnh: khối của ảnh cũ không áp lên ảnh mới
      if (reason.kind === 'tuning') quenKhoiCu(); // khối `f_cũ` đã nhớ thuộc tuning CŨ
      // Mọi lượt không-kéo (trừ `warm` — nó không render gì cho ảnh đang mở) tự nó đã là
      // khung nét → máy «đanh lại» về nghỉ. `warm` giữ nguyên máy: một lượt warm chen giữa
      // không được phép nuốt cái hạn chót đang canh cú kéo dở.
      if (reason.kind !== 'warm') {
        gate.sharp();
        clearSettle();
      }
      dragDeadline = null;
      flushNow(reason);
      return;
    }

    // ── CHÍNH SÁCH KÉO (bảng ở đầu `draftTier.ts`) — quyết MỘT lần cho sự kiện này ──────────
    // `adapt` = cú kéo đụng nhóm adapt-khi-buông: KHÔNG render khung trung gian nào.
    const adapt = adaptOnRelease(reason.changed);
    // KÉO SỐNG: Da / Bóp mặt vẽ khung trong lúc kéo — xem `LIVE_DRAG_GROUPS` bên `draftTier.ts`.
    const song = !adapt && keoSong(reason.changed);
    /* KÉO MÀU TRÊN KHUNG CHÁY VÌ CÔNG THỨC: lớp LUT bị cửa kẹp chặn (`lutKeo.KEP_TRAN`) ⇒ khung TƯƠNG TÁC như
       kéo sống — engine dựng từ neo «trước màu» của phiên nét, rơi về khung nét khi chưa có neo. `kepDaVe` là của
       khung NÉT gần nhất (khung tạm không xoá nó) nên phán quyết giữ suốt cú kéo; khung nét «đanh lại» về mới đo lại. */
    const sp = state();
    /* Công thức < bản 4: LaMa nếp/phục hồi còn chạy SAU màu ⇒ engine không bao giờ dựng neo «trước màu» (luôn từ chối) —
       đừng xin, đi đường khung nét như cũ (rà soát làn Y). */
    const mauTam = !adapt && !song && !!sp.photoId && Number(sp.photos[sp.photoId]?.faces ?? 0) > 0  // cùng cửa «có mặt» của lượt làm ấm
      && laChuoiMau(reason.changed) && khungQuaKep(kepDaVe.get(sp.photoId))
      && pipelineVersionOf(sp.photos[sp.photoId]?.params.pipeline_version) >= PIPELINE_VERSION_NEP_TRUOC_MAU;
    dragTuongTac = (song || mauTam) && tuongTacNow(sp.previewNonce) > 0 && khungTamDuocPhep();
    /* KÉO MÀU BẰNG KHỐI LUT — `lib/lutKeo.ts`. Kéo nhóm màu điểm-tới-điểm: KHÔNG render khung nét nào trong
       lúc kéo; mỗi bước xin một khối 33³ (vài ms engine), lớp `<LopLutKeo>` dựng `After + Δf(Before)`. Buông
       (`commit`) đi đường thường → khung nét về thì LUT bỏ. ĐỦ ĐIỀU KIỆN khi: lớp GPU lành (`lutDungDuoc`), đã
       có khung nét của ảnh này (`paramsDaVe`), và Before đang hiện CÙNG KHUNG CẮT với After. Không đủ ⇒ khung nét. */
    if (!adapt && !song && lutDungDuoc()) {
      const sk = state();
      const photo = sk.photoId ? sk.photos[sk.photoId] : undefined;
      const daVe = photo ? paramsDaVe.get(photo.id) : undefined;
      const snap = daVe ? snapshot() : null;
      const dangSuaCrop = skipCropNow();
      const cungKhung = !!photo && !!photo.beforeUrl && photo.beforeCropSig === wantedCropSig(photo.params);
      /* Thay nền: chỉ khi phép ghép tuyến tính ở CẢ khung đang hiện lẫn công thức đang kéo, và nền/crop của
         hai bên y hệt (hệ số ghép xin theo khung ĐANG HIỆN — `daVe` — chứ không theo nấc thanh). */
      /* Nền của khung ĐANG HIỆN khác nền đang kéo (vừa đổi nền, khung ấy chưa về) ⇒ khung nét: Δf không có hệ số
         ghép đúng cho CẢ HAI bên (đổi trắng → keep rồi kéo màu ngay là Δf phủ lên tấm trắng còn đang hiện). */
      const nenKhac = !!daVe && !!snap && JSON.stringify(daVe.background ?? null) !== JSON.stringify(snap.plain.background ?? null);
      const thayNen = !!snap && needsMatte(snap.params);
      const ghepDuoc = !nenKhac && (!thayNen || (!!daVe && !!snap && lutGhepDuoc(daVe) && lutGhepDuoc(snap.plain) &&
        JSON.stringify(daVe.crop ?? null) === JSON.stringify(snap.plain.crop ?? null)));
      const duDieuKien = !!photo && !!daVe && !!snap && !!photo.afterUrl && photo.afterUrl !== photo.beforeUrl &&
        !dangSuaCrop && ghepDuoc && laNhomMauLut(reason.changed, daVe, snap.plain) &&
        // Khung nền cháy VÌ CÔNG THỨC thì Δf không dựng lại được cái đã mất (thấy được ở vùng môi/da cháy).
        // Cháy sẵn từ máy ảnh (nền trắng) KHÔNG tính: xem `lutKeo.KEP_TRAN` cho bảng số và ngưỡng.
        !khungQuaKep(photo ? kepDaVe.get(photo.id) : undefined);
      const nenBeforeUrl = duDieuKien && photo && snap ? layNenTruoc(photo, snap.plain, cungKhung) : null;
      const alpha = duDieuKien && thayNen && photo && daVe ? layAlphaGhep(photo, daVe) : null;
      if (photo && daVe && snap && duDieuKien && nenBeforeUrl && (!thayNen || alpha)) {
        gate.sharp();
        clearSettle();
        dragDeadline = null;
        clearIdleTimers();
        settleCropOnly = false;
        const tron = Number((snap.plain as { master_amount?: unknown }).master_amount ?? 100);
        xinLutKeo({
          photoId: photo.id, nenAfterUrl: photo.afterUrl as string, nenBeforeUrl,
          heSo: Math.min(1, Math.max(0, (Number.isFinite(tron) ? tron : 100) / 100)),
          alpha: thayNen ? alpha : null,
          cu: daVe, moi: snap.plain,
          // Khối không về (engine lỗi/timeout): bắn khung nét NGAY cho giá trị cuối, đừng bỏ người kéo với ảnh cũ.
          khiHong: () => { if (!disposed && lutKeoSong) { clearLutNgung(); flushNow(reason); } },
        });
        lutKeoSong = true;
        clearLutNgung();
        /* Lưới «tay ngừng» bắn VÔ ĐIỀU KIỆN: khối chưa kịp về (engine bận LaMa > 600 ms) hay lớp GPU vừa hỏng ở
           bước cuối thì lưới không được thủng. Commit / khung nét đúng giá trị / khiHong đều tắt đồng hồ này. */
        lutNgungTimer = setTimeout(() => {
          lutNgungTimer = null;
          if (!disposed) sharpen();
        }, LUT_NGUNG_MS);
        return;
      }
    }

    // Máy «đanh lại» phục vụ hai đường cần nó — adapt (ảnh đứng yên, dừng tay >SETTLE_MS chưa buông phải có khung
    // nét) và KHUNG TƯƠNG TÁC (khung tạm cuối không được đứng mãi: sau `SETTLE_MS` xin khung NÉT của đúng giá trị ấy).
    // Mỗi sự kiện kéo DỜI hạn chót tới now+SETTLE_MS (bất biến ở doc `draftTier.ts`). Cú kéo realtime khung nét
    // (màu không đủ điều kiện LUT, so sánh/cọ) tự nó đã nét → máy về nghỉ.
    if (adapt || dragTuongTac) {
      settleCropOnly = isCropOnly(reason.changed);
      gate.drag(performance.now());
      clearSettle();
      settleTimer = setTimeout(() => {
        settleTimer = null;
        if (gate.due(performance.now())) sharpen();
      }, SETTLE_MS);
    } else {
      gate.sharp();
      clearSettle();
    }

    if (adapt) {
      // ADAPT-KHI-BUÔNG: dừng ở đây — không debounce, không flushNow, không một request nào
      // giữa chuỗi kéo. Khung nét DUY NHẤT tới từ `commit` (buông tay, đường không-drag ở
      // trên) hoặc từ `sharpen()` (dừng tay >SETTLE_MS, timer vừa lên dây). Dọn hai thứ để
      // quãng đứng-yên này thật sự yên: cửa sổ trần-chờ của chuỗi realtime trước đó (nó đo
      // «bao lâu chưa vẽ» — chuỗi này cố ý không vẽ), và các việc idle đã hẹn (một prefetch
      // 640 ms nổ giữa lúc buông tay là lượt commit phải xếp hàng sau nó).
      dragDeadline = null;
      clearIdleTimers();
      return;
    }

    if (song || dragTuongTac) {
      // (Kéo màu khung tạm — `mauTam` ở trên — đi đúng đường này.)
      // KÉO SỐNG: bắn NGAY, không đuôi debounce. Request đang bay thì `flushNow` chỉ GHI ĐÈ ô chờ sâu 1
      // (`xepHang`), và job ấy `resnapshot` params lúc dispatch ⇒ khung kế luôn mang giá trị MỚI NHẤT. Nhịp khung
      // = nhịp engine, trần việc = một khung đang tính + một ô chờ. Khung trung gian mang `chot: false` (`flushNow`
      // ⇒ `makeAfterJob`), buông tay mới là khung chốt.
      dragDeadline = null;
      flushNow(reason);
      return;
    }

    // DEBOUNCE ĐUÔI + TRẦN CHỜ. Độ trễ thực = min(đuôi, phần còn lại của cửa sổ). Khi cửa sổ cạn,
    // `delay` xuống 0 và khung hình đi ngay giữa cú kéo.
    const now = performance.now();
    if (dragDeadline === null) dragDeadline = now + maxWaitFor(reason.changed);
    const delay = Math.max(0, Math.min(debounceFor(reason.changed), dragDeadline - now));

    debounceTimer = setTimeout(() => {
      debounceTimer = null;
      dragDeadline = null; // khung đã đi → mở cửa sổ mới cho quãng kéo tiếp theo
      flushNow(reason);
    }, delay);
  }

  /**
   * KHÔNG đặt `inflight = null` ở đây.
   *
   * `abort()` chỉ làm `fetch` reject ở microtask kế tiếp; `catch`/`finally` của job đang bay CHƯA
   * chạy khi `cancel()` trả về. Nhả ô ngay tại đây thì đường đổi ảnh — `selectPhoto()` gọi `cancel()`
   * rồi `requestPreview({kind:'open'})` TRONG CÙNG một lượt đồng bộ — dispatch request thứ hai trước
   * khi request thứ nhất kịp chết, và `finally` của job cũ vẫn rút ô chờ dispatch tiếp (tới BA
   * request cùng sống). Để nguyên ô thì `flushNow()` chỉ ghi vào `queued`, và `finally` của chính job
   * bị huỷ sẽ nhả ô rồi rút nó ra — `fetch` reject ngay khi abort, không chờ engine.
   */
  function cancel(): void {
    /* KHUNG TẠM ĐANG ĐỨNG TRÊN MÀN: cancel vứt khung chốt NÉT đang bay/đang chờ và tắt cờ «đang tinh chỉnh» —
       mở Xuất ngay sau một cú buông là khung tạm đứng như khung xong, không ai xin lại. Chụp «ảnh đang mở hiện
       khung tạm» TRƯỚC khi dọn; quyết ở `noKhungNet` SAU lượt đồng bộ của người gọi. */
    const s0 = state();
    const idTam = s0.photoId && laKhungTam(s0.photos[s0.photoId]?.afterUrl) ? s0.photoId : null;
    if (debounceTimer !== null) clearTimeout(debounceTimer);
    debounceTimer = null;
    dragDeadline = null;
    clearIdleTimers();
    // Máy «đanh lại» cũng về nghỉ: app sắp làm chuyện khác (đổi ảnh, mở Export) — thứ thay
    // khung đang kéo dở sẽ là lượt render của chuyện đó, không phải một lượt settle mồ côi.
    gate.sharp();
    clearSettle();
    // Vòng đuổi LaMa cũng vậy: nó thuộc về ẢNH và BỘ PARAMS của khung đã vẽ — cả hai sắp
    // đổi. Mốc đợt về 0 để ảnh mở lại sau đó được một đợt đuổi mới trọn trần 30 s.
    // Cờ «đang tinh chỉnh» tắt theo — TRỪ khi khung đang hiện là khung TẠM: nó vẫn đứng trên màn, không có
    // khoảnh khắc nào store nói «xong» trên nó; `noKhungNet` quyết tiếp.
    clearLama();
    datTinhChinh(idTam !== null && !disposed);
    lamaSince = 0;
    ttAmAc?.abort('cancel'); // lượt làm ấm tầng tương tác (ngoài ô): khoá của nó tự được quên để lần rảnh sau thử lại
    queued = null;
    xongNenTruoc(nenCho); // B′ còn nằm ô chờ: bỏ, và nhả dấu «đang xin» để lần cần kế tiếp xin lại được
    nenCho = null;
    xongSoSanh(soSanhCho); // HM-RT-14: cùng luật cho ảnh so sánh
    soSanhCho = null;
    // `cancel()` được gọi khi app sắp làm chuyện khác (đổi ảnh, mở Export, unmount) — thứ đang
    // hiện trên stage từ giờ không còn bảo đảm nào: quên chữ ký đi để không lượt hỏi-lại nào
    // nhận thân rỗng «chưa đổi» cho một khung đã bị thay.
    shownSig = null;
    tamXinSig = null;
    // HM-KT-06: kết quả đang bay sắp thành rác — bảo engine thôi tính nó (đổi ảnh / mở Xuất không phải chờ khung cũ).
    if (inflight && !inflight.signal.aborted) huyPhiaEngine();
    gen += 1; // mọi kết quả đang bay từ nay là rác
    inflight?.abort('cancel');
    if (idTam !== null && !disposed) queueMicrotask(() => noKhungNet(idTam));
  }

  /**
   * R4 — khung NÉT còn NỢ sau một `cancel()` bỏ lại khung tạm trên ảnh `id`. Chạy ở microtask: người gọi `cancel()` đã
   * làm xong phần đồng bộ của nó (`selectPhoto` đổi ảnh, `reloadPhoto`/mở lại xếp lượt mở, `cancelPreview` của Xuất
   * không xếp gì).
   *   · ảnh khác đang mở (đổi/gỡ ảnh) ⇒ cờ theo khung ảnh ấy đang hiện; khung tạm của `id` nằm lại trong LRU và lượt
   *     `open` khi quay lại vẽ khung nét;
   *   · cùng ảnh, đã có lượt của người gọi chờ/bay ⇒ khung của lượt ấy quyết cờ;
   *   · cùng ảnh, không ai xin gì (mở Xuất) ⇒ xin ĐÚNG MỘT khung chốt nét — chính khung `cancel()` vừa vứt.
   */
  function noKhungNet(id: string): void {
    if (disposed) return;
    const s = state();
    const photo = s.photoId === id ? s.photos[id] : undefined;
    if (!photo || !laKhungTam(photo.afterUrl)) {
      datTinhChinh(!!s.photoId && laKhungTam(s.photos[s.photoId]?.afterUrl));
      return;
    }
    if (queued !== null || (inflight !== null && !inflight.signal.aborted) || debounceTimer !== null) return;
    request({ kind: 'commit', changed: ALL_GROUPS });
  }

  /**
   * Nhả ô "đang bay" và cho job kế tiếp chạy — CHỈ chủ sở hữu ô mới được làm.
   *
   * Cửa `inflight === ac` là thứ giữ bất biến MỘT-REQUEST khi có huỷ: một job đã bị bỏ rơi không
   * được phép rút ô chờ ra dispatch trong khi một request MỚI đang bay.
   */
  function release(ac: AbortController, idleWork: boolean): void {
    if (inflight !== ac) return;
    inflight = null;
    inflightJob = null;
    inflightNen = false;
    const next = queued;
    queued = null;
    if (next && !disposed) {
      // Lấy LẠI params tại thời điểm này, không dùng ảnh chụp lúc xếp hàng: trong lúc chờ,
      // người dùng đã kéo thêm rồi. `resnapshot` lo việc đó ngay đầu `dispatch`.
      void dispatch(next);
    } else if (nenCho && !disposed) {
      // CORE-01: B′ chỉ bay khi KHÔNG còn khung nào của người dùng chờ — xem `nenCho`.
      const nen = nenCho;
      nenCho = null;
      void dispatch(nen);
    } else if (soSanhCho && !disposed) {
      // HM-RT-14: ảnh so sánh — thấp nhất, sau khung người dùng và B′.
      const ss = soSanhCho;
      soSanhCho = null;
      void dispatch(ss);
    } else if (!disposed && idleWork) {
      if (!xetSoSanh()) scheduleIdleWork();
    }
  }

  async function dispatch(job: PreviewJob): Promise<void> {
    // Bất biến kiểm được TẠI CHỖ, không chỉ trong test: mọi đường vào `dispatch` (flushNow,
    // prefetch, `release`) đều phải thấy ô trống. Một dòng này là cách rẻ nhất để lần vỡ sau
    // hiện ra ngay trong console thay vì hiện ra dưới dạng "preview thỉnh thoảng chậm gấp đôi".
    if (import.meta.env.DEV && inflight !== null) {
      console.error('[preview] BẤT BIẾN VỠ: dispatch trong khi vẫn còn một request đang bay', job);
    }
    job.gen = ++gen;
    const ac = new AbortController();
    inflight = ac;
    inflightJob = job;
    inflightNen = job.background;
    const timeout = setTimeout(() => ac.abort('timeout'), TIMEOUT_MS);
    const startedAt = performance.now();

    // `lamaPoll` im lặng như một lượt nền: không ai đang chờ nó, bật 'rendering' mỗi 400 ms
    // là spinner nhấp nháy trên một ảnh người dùng tưởng đã xong. (Nó vẫn KHÔNG phải
    // `background` — kết quả được vẽ lên đúng ảnh đang mở.)
    if (!job.background && !job.lamaPoll) {
      state()._setPreviewState(
        job.cold && !state().photos[job.photoId]?.afterUrl
          ? { phase: 'warming' } : { phase: 'rendering', since: performance.now() },
      );
    }

    let params: Record<string, unknown> = job.params;
    let typed: RetouchParams | null = null;
    if (job.resnapshot) {
      const snap = snapshot();
      if (!snap) {
        clearTimeout(timeout);
        // Phải đi qua `release()`: chỉ gán `inflight = null` là bỏ quên `queued` — job đã xếp hàng nằm
        // lại vô thời hạn, preview đứng im cho tới thao tác kế tiếp.
        release(ac, false);
        return;
      }
      params = snap.plain;
      typed = snap.params;
    }

    // ── CỬA ĐỢI MẶT NẠ TÓC ───────────────────────────────────────────────────────────────
    // Câu hỏi là "BỘ THAM SỐ NÀY có cần mặt nạ mà engine chưa có không" — trả lời được NGAY trong cú
    // click, từ chính params vừa ghi. KHÔNG hỏi "có lượt `/matte` nào đang chạy không": `ensureMatte`
    // chạy trong effect SAU render, nên đúng cú bấm đầu tiên sẽ lọt qua.
    //
    // `typed === null` là các lượt `before` (params rỗng hoặc chỉ có crop) — không bao giờ cần
    // mặt nạ, và cũng không được chặn: chính chúng vẽ tấm ảnh gốc lên màn hình.
    // `job.photoId === state().photoId` là ràng buộc mà chính `snapshot()` đã giả định: `typed`
    // là params của ảnh ĐANG MỞ, nên nó chỉ nói được về `job.path` khi hai cái là một. Lệch nhau
    // thì lượt này kiểu gì cũng bị cửa `stale` phía dưới vứt đi — không việc gì phải chặn.
    if (
      typed !== null &&
      job.photoId === state().photoId &&
      needsMatte(typed) &&
      !(job.path in state().matteResults)
    ) {
      clearTimeout(timeout);
      // Việc NỀN (B′ của LUT kéo, prefetch ảnh kế) thì bỏ hẳn lượt này: nó không được phép
      // tự ý bắt máy chạy chín giây BiRefNet cho một thứ người dùng chưa hỏi tới.
      if (!job.background) {
        // Giữ nguyên tấm ảnh đang xem, chỉ bật tín hiệu bận — `warming` là pha DUY NHẤT stage
        // được phép trống, và ở đây thì không.
        state()._setPreviewState({ phase: 'rendering', since: performance.now() });
        // Trả chín giây ở ĐÚNG CHỖ CÓ THANH TIẾN ĐỘ. `ensureMatte` tự xin một lượt render mới
        // khi xong — kể cả khi tách hỏng — nên mọi thao tác trong lúc chờ được gom vào lượt đó.
        void state().ensureMatte();
      }
      release(ac, false);
      return;
    }

    // `skipCrop` chụp MỘT lần cho cả request: nó quyết định params của slot `before` VÀ cờ gửi
    // engine VÀ chữ ký ghi vào store — ba thứ phải tả cùng một lượt render, không được đọc lại
    // store ba lần trong khi người dùng có thể vừa bấm APPLY ở giữa.
    // B′ (CORE-01) không bao giờ `skipCrop`: nó phải trùng hình với khung After ĐÃ CẮT mà lớp LUT đang phủ lên.
    const skip = job.nenKhoa !== undefined ? false : job.soSanh ? job.soSanh.skip : skipCropNow();
    /* Cọ mượn khung gốc thì hạ CẢ nhóm hình học (xem `haHinhHoc`). Vế `!cropEditing` giữ nguyên
       hành vi của tab Cắt: ở đó khung phải còn xoay/lật để đặt hộp cắt lên. `job.slot === 'after'`
       vì slot `before` đã tự đi với params rỗng khi `skip` bật (ba dòng ngay dưới). */
    if (skip && job.slot === 'after' && !(state().section === 'crop' && state().cropEditing)) {
      params = haHinhHoc(params);
    }
    /* Before · prefetch mang `pipeline_version` của ẢNH: từ bản 7 chế độ giải mã (BAN7/RAW_VAI/SAU16) là DANH
       TÍNH phiên nét bên engine (`giai_ma_sau.che_do_giai_ma`). Gửi `{}` ⇒ engine đọc bản 1 ⇒ ảnh bản 7 dựng HAI
       phiên nét (+0,75–1,0 s After lúc mở, +87 MB) và prefetch làm ấm nhầm phiên. `is_identity` bỏ qua trường
       này ⇒ Before bản 1–6 và JPEG bản 7 ra đúng byte cũ; RAW bản 7 ra đúng tấm nền của After. B′ tự mang nó
       (`layNenTruoc`); ảnh so sánh mang bản RIÊNG của công thức tham chiếu. */
    if (job.slot === 'before' && job.nenKhoa === undefined && !job.soSanh) {
      params = { ...params, pipeline_version: pipelineVersionOf(state().photos[job.photoId]?.params.pipeline_version) };
    }
    let beforeSig: string | null = null;
    if (job.slot === 'before' && !job.background && !skip) {
      // `before` render với ĐÚNG nhóm crop của ảnh — cùng khung hình với `after`, hết cảnh một
      // trong hai bị bóp méo khi so sánh. Prefetch nền (`background`) không mang crop: ảnh đó chưa mở.
      const snap = snapshot();
      if (snap && state().photoId === job.photoId) {
        const crop = cropGroupForBefore(snap.params);
        if (crop) {
          params = { ...params, crop };
          beforeSig = cropSignature(snap.params);
        }
      }
    }
    // Chữ ký ghi vào store tả ĐÚNG lượt này: `pipeline_version` vừa gắn ở trên (Before của Viewer và prefetch).
    if (job.slot === 'before' && job.nenKhoa === undefined && !job.soSanh) beforeSig = chuKyBefore(params, beforeSig);

    const sig = renderSignature(job, params, skip);

    /* KHUNG KÉO TRÙNG: cú kéo sống gọi `flushNow` ở MỌI pointermove (60 Hz) mà thước chỉ đổi giá trị mỗi vài
       nhịp ⇒ job dispatch lại ĐÚNG params đang hiện, mỗi khung trùng chiếm một lượt engine và bắt giá trị MỚI chờ
       sau nó. Bỏ lượt khi khung TẠM của đúng chữ ký này đã trên màn, hoặc khung NÉT của nó đang hiện mà khung tạm
       của nó đã xin rồi. Lượt tạm ĐẦU trên khung nét cùng chữ ký (đầu cú kéo) VẪN đi: nó dựng sẵn tầng tạm (neo
       thu nhỏ, memo, mặt nạ lười) — bỏ nó thì khung thật đầu tiên gánh 50–130 ms engine. Khung chốt/«đanh lại»
       không bao giờ bị bỏ. */
    const laKeoTam = !!job.tuongTac && !job.chot && job.slot === 'after' && !job.background && !job.lamaPoll;
    if (laKeoTam && (shownSig === `${sig}|tam` || (shownSig === sig && tamXinSig === sig))) {
      clearTimeout(timeout);
      state()._setPreviewState({ phase: 'idle' });
      release(ac, false);
      return;
    }
    if (laKeoTam) tamXinSig = sig;
    /* KÉO TAY CẦM CROP TRÙNG: cú kéo crop bắn lại đúng params đang hiện. Bỏ lượt CHỈ khi: cùng MỘT cử chỉ crop
       đang kéo đã vẽ khung ấy, cùng chữ ký, cùng kết quả matte. Khung chốt, cử chỉ mới, phụ thuộc đổi ⇒ luôn đi. */
    const laKeoCrop = job.cropOnly && !job.chot && job.slot === 'after' && !job.background && !job.lamaPoll && !job.tuongTac;
    if (laKeoCrop && shownSig === sig && shownCuChi === cuChiCrop && shownMatte === (state().matteResults[job.path] ?? null)) {
      clearTimeout(timeout);
      state()._setPreviewState({ phase: 'idle' });
      release(ac, false);
      return;
    }

    try {
      // `skipCrop` bật đúng khi đang BIÊN TẬP crop: khung chọn phải nằm trên ảnh CHƯA cắt,
      // vì `geometry` chạy ở CUỐI `pipeline.apply()` nên mặc định `/preview` trả ảnh đã cắt.
      /* CORE-01 · hai cờ phụ của `/preview`:
         `khongDem` — khung PHỤ (mọi `before`, kể cả B′) dựng KHÔNG đụng ô đệm khung K=1 của phiên: bản 1.9 mỗi khung
                      phụ đá công thức After ra khỏi ô, khung After kế (chốt crop · hỏi lại LaMa) dựng lại trọn chuỗi.
         `lamaPoll` — lượt hỏi-lại mang ĐÚNG chữ ký của khung đang hiện ⇒ còn treo thì engine trả thân rỗng
                      (`khongDoi`), app không đổi `afterUrl`/decode lại cho đúng những pixel cũ. Chữ ký lệch (công
                      thức đã đổi mà chưa có khung) thì KHÔNG gửi cờ — khung về phải được vẽ. */
      const hoiLai = job.lamaPoll && sig === shownSig;
      const { blob, meta } = await apiPreview(job.path, params, job.nonce, ac.signal, skip, job.chot === true,
                                              { khongDem: job.slot === 'before', lamaPoll: hoiLai,
                                                tuongTac: job.tuongTac,
                                                // HM-KT-06: số thế hệ cho engine ghi sổ — chỉ khi engine khai cờ.
                                                theHe: coHuyEngine() ? job.gen : undefined });
      /* B1: khung TẠM (khung tương tác) — engine tự khai bằng `meta.tuongTac` > 0 (cạnh dài thật). Không khai / 0 ⇒
         khung NÉT (kể cả khi job đã xin khung tạm mà engine chưa có neo/phiên ấm). */
      const tam = typeof meta.tuongTac === 'number' && meta.tuongTac > 0;
      /* Xin khung tạm mà engine KHAI rơi về khung nét (`tuongTac` 0: phiên tương tác đã bị đuổi khỏi sổ — trần riêng
         MỘT ghế, làm ấm ảnh khác là đuổi — hoặc neo hết hạn) ⇒ quên khoá làm ấm của ảnh này để lần rảnh kế làm ấm
         lại; giữ khoá là mọi cú kéo sau của ảnh này đi khung nét mãi. Engine cũ không khai trường này ⇒ không đụng. */
      /* `khong-phien-tam` = engine đang TỰ làm ấm ảnh này ⇒ ghế duy nhất đổi chủ: quên khoá của MỌI ảnh (rà soát cuối 3.2 —
         A → kéo B → A nhanh hơn lần rảnh kế thì A không được làm ấm lại). Lý do khác: chỉ quên ảnh này như trước. */
      if (job.tuongTac && meta.tuongTac === 0) {
        if (meta.tuongTacLyDo === 'khong-phien-tam') ttAm.clear();
        else ttAm.delete(job.photoId);
      }

      // ── ENGINE VỪA KHAI KHUNG NÀY CÓ MẶT NẠ TÓC HAY KHÔNG ──────────────────────────────
      // Đây là nửa TỰ CHỮA của cửa chặn ở trên. Bảng `matteResults` của app là phỏng đoán, còn
      // đây là sự thật: engine chỉ giữ 4 mặt nạ, nên xuất một loạt ảnh có đổi nền là đủ để đẩy
      // tấm đang mở ra khỏi cache mà app không hề biết. Lúc đó `"cold"` về, ta quên phỏng đoán
      // cũ đi và cho gọi `/matte` lại — thay vì để người dùng nhìn một tấm ảnh đã "đổi nền" mà
      // phông vẫn y nguyên, không một dấu hiệu nào.
      const matte = typeof meta.matte === 'string' ? meta.matte : null;
      if (matte === 'cold' && !job.background) {
        const known = state().matteResults[job.path];
        // Đã biết tách HỎNG thì đừng hỏi lại ở mỗi khung: lý do hỏng (thiếu model, không tìm ra
        // chủ thể) không tự khỏi, và tab Phông nền đang in nó ra rồi.
        if (!known || known.ready) {
          state()._noteMatte(job.path, null);
          void state().ensureMatte();
        }
      }

      // Nuôi EWMA bằng round-trip THẬT, kể cả khi khung này sắp bị chặn vì lỗi thời: thời gian đã
      // trôi qua là có thật, và nó chính là thứ `maxWaitFor()` cần để không xin nhanh hơn engine.
      // `lamaPoll` đứng ngoài: các khung poll trả gần-tức-thì trong lúc LaMa còn tính, trộn vào
      // là kéo cửa sổ chờ của cú kéo thật xuống dưới giá engine (xem doc cờ trong PreviewJob).
      // B1: khung tạm cũng đứng ngoài — EWMA là giá round-trip của khung NÉT (nó định cửa sổ chờ của cú kéo realtime).
      if (!job.background && !job.cold && !job.lamaPoll && !tam && job.slot === 'after') {
        const elapsed = performance.now() - startedAt;
        const ewma = (prev: number) =>
          prev === 0 ? elapsed : prev * (1 - RTT_ALPHA) + elapsed * RTT_ALPHA;
        // Mỗi lượt nuôi ĐÚNG MỘT ngăn — xem `rttCrop`. Nuôi cả hai là quay lại đúng chỗ cũ:
        // ngăn crop lại mang theo giá của những nhóm đắt gấp trăm lần.
        if (job.cropOnly) rttCrop = ewma(rttCrop);
        else rtt = ewma(rtt);
      }

      // HAI CỬA CHẶN. Ảnh nền (prefetch) không so với ảnh đang mở — nó cố tình render ảnh khác.
      const stale =
        job.gen !== gen ||
        (job.background ? !state().photos[job.photoId] : job.photoId !== state().photoId);
      if (stale) return;

      // B′ (CORE-01): không vào store, không decode trước — lớp LUT tự nạp ảnh khi cần.
      if (job.nenKhoa !== undefined) { nhanNenTruoc(job, blob); return; }
      /* HM-RT-14: ảnh so sánh — chỉ nhận khi nó CÒN là thứ đang cần (nguồn / bước / chế độ xem có thể đã đổi trong lúc
         bay); giải mã trước như khung After để lớp so sánh không chớp trống. Vào store riêng, không đụng `beforeUrl`. */
      if (job.soSanh) {
        if (soSanhMuon()?.khoa !== job.soSanh.khoa) return;
        const urlSs = URL.createObjectURL(blob);
        if (typeof Image !== 'undefined' && typeof HTMLImageElement.prototype.decode === 'function') {
          const img = new Image();
          img.src = urlSs;
          await img.decode().catch(() => {});
          if (job.gen !== gen || soSanhMuon()?.khoa !== job.soSanh.khoa) { URL.revokeObjectURL(urlSs); return; }
        }
        useSoSanhStore.getState()._nhanAnh({ photoId: job.photoId, nguon: job.soSanh.nguon, khoa: job.soSanh.khoa, url: urlSs });
        return;
      }

      /* LƯỢT HỎI-LẠI, LaMa CHƯA VỀ (CORE-01): thân rỗng, khung đang hiện vẫn đúng từng byte ⇒ KHÔNG `createObjectURL`,
         không `_applyAfter`, không đụng `shownSig`/`paramsDaVe`/lớp LUT. Chỉ nuôi tiếp vòng đuổi — với số-đời MỚI
         (một trạm khác / ảnh khác vừa xong cũng đánh thức; số cũ là lượt chờ kế về ngay, quay vòng vô ích). */
      if (hoiLai && meta.khongDoi === true) {
        if (lamaSince !== 0 && performance.now() - lamaSince <= LAMA_CHASE_MAX_MS) armLama(job.photoId, mocCua(meta));
        else thoiDuoiLama();
        consecutiveErrors = 0;
        return;
      }

      /* Khung TẠM về muộn khi cú kéo màu đã chuyển sang lớp LUT (rà soát cuối 3.2: `mauTam` → LUT giữa cú kéo) ⇒ bỏ, không
         đè lên lớp LUT đang sống; khung nét của giá trị cuối vẫn tới theo đường thường. */
      if (tam && lutKeoSong && !job.background) {
        state()._setPreviewState({ phase: 'idle' });
        return;
      }

      const url = URL.createObjectURL(blob);
      /* GIẢI MÃ TRƯỚC KHI GIAO CHO <img>. Khung `after` đổi ảnh bằng cách gán `src` blob mới vào CÙNG một
         <img> (Viewer); WebKit giải mã bất đồng bộ ⇒ có thể một khung trống giữa ảnh cũ và mới — trái bất
         biến §I-3 «ảnh cũ ở lại cho tới khi có ảnh mới». Giải mã ở đây: bitmap đã sẵn khi <img> nhận `src`.
         Lỗi decode bị nuốt (tệ nhất là chớp, không mất khung). Không có `decode` (jsdom) đi thẳng. CỬA `stale`
         KIỂM LẠI SAU await — người dùng có thể đã kéo tiếp; giao một khung cũ lên là sai hơn chớp. */
      if (typeof Image !== 'undefined' && typeof HTMLImageElement.prototype.decode === 'function') {
        const img = new Image();
        img.src = url;
        await img.decode().catch(() => {});
        const staleAfterDecode =
          job.gen !== gen ||
          (job.background ? !state().photos[job.photoId] : job.photoId !== state().photoId);
        if (staleAfterDecode) {
          URL.revokeObjectURL(url);
          return;
        }
      }
      const faces = Number(meta.faces ?? 0);
      const ms = Number(meta.ms ?? 0);
      const store = state();

      if (job.slot === 'before') {
        store._applyBefore(
          job.photoId,
          url,
          {
            path: String(meta.path ?? job.path),
            name: String(meta.name ?? ''),
            width: Number(meta.width ?? 0),
            height: Number(meta.height ?? 0),
            mp: Number(meta.mp ?? 0),
            bytes: Number(meta.bytes ?? 0),
            scale: Number(meta.scale ?? 1),
            orientation: Number(meta.orientation ?? 1),
          },
          faces,
          ms,
          beforeSig,
        );
        /* R2: Before bay với lớp giải mã CŨ mà công thức vừa đổi lớp (nâng cấp / ⌘Z ngay sau mở ảnh) ⇒ vẫn hiện nó (ảnh
           hợp lệ cuối, không màn đen) nhưng xếp NGAY một Before đúng lớp — trước khung After chờ, không chen khung kéo. So
           LỚP chứ không so cả chữ ký: lượt xin lại đọc bản hiện hành lúc dispatch nên hội tụ sau một lượt. */
        const nay = state().photos[job.photoId];
        if (!job.background && nay && giaiMaSau(params) !== giaiMaSau(nay.params)
            && (queued === null || (queued.slot === 'after' && queued.chot === true && !queued.background && !queued.lamaPoll))) {
          queued = makeBeforeJob(job.photoId, job.path);
        }
      } else {
        /* CORE-01 · KHUNG TẠM KHÔNG ĐƯỢC ĐÓNG VAI KHUNG XONG: khung này còn nợ LaMa thì cờ «đang vá» lên TRƯỚC khi
           `_applyAfter` đưa `previewState` về idle — không có khoảnh khắc nào store nói «idle, không vá» trên một
           bản tạm (thước đo `doiChot` và chip của Viewer đọc đúng cặp ấy). */
        if (!job.background && !tam && meta.lamaPending === true) datTinhChinh(true);
        /* B1 · KHUNG TẠM KHÔNG BAO GIỜ ĐỨNG NHƯ KHUNG XONG: cờ «đang tinh chỉnh» lên TRƯỚC khi `_applyAfter` đưa
           `previewState` về idle — cùng khuôn với khung chờ LaMa ngay trên. Tắt khi khung NÉT kế tiếp về (buông tay
           / dừng tay `SETTLE_MS`), ở khối vòng đuổi LaMa bên dưới. */
        if (tam && !job.background) datTinhChinh(true);
        if (tam) ghiUrlTam(url); // TRƯỚC `_applyAfter`: người nghe store (thước đo) hỏi `laKhungTam` ngay trong lượt ghi
        // `settle` = về idle trong CÙNG lượt ghi — lượt `_setPreviewState(idle)` cuối khối đã bỏ (PF-03).
        store._applyAfter(job.photoId, url, faces, ms, !job.background);
        // TAY-A18: kẹp bóp mặt của khung NÉT vừa lên (khung tạm không mang `LAST_GUARD`) — ghi đè, sau hai cửa chặn.
        if (!job.background && !tam) ghiKepBopMat(job.photoId, meta);
        if (tam) {
          /* Khung tạm KHÔNG làm nền cho lớp LUT kéo màu (khổ khác Before, pixel tạm): quên «params đã vẽ» ⇒ cú kéo màu
             chen giữa lúc này không dựng Δf lên một khung tạm. `kepDaVe` GIỮ (làn Y): nó nói về khung NÉT gần nhất — cú
             kéo màu trên khung cháy phải ở lại đường khung tạm qua từng khung tạm của chính nó (`mauTam` ở `request`). */
          paramsDaVe.delete(job.photoId);
        } else {
          paramsDaVe.set(job.photoId, params);
          if (typeof meta.kepMoi === 'number') kepDaVe.set(job.photoId, meta.kepMoi);
          else kepDaVe.delete(job.photoId);   // engine cũ/chưa đo được: không biết ⇒ không chặn
        }
        if (!job.background && !tam) {
          /* Khung nét vừa về có ĐÚNG giá trị đang có trên thanh trượt không? Khung chốt của thanh A về GIỮA cú
             kéo LUT của thanh B mang giá trị B CŨ — tắt lưới «tay ngừng» theo nó là bỏ màn hình ở giá trị cũ.
             Không khớp ⇒ để đồng hồ chạy: ≤ 600 ms sau bước kéo cuối nó sẽ xin khung nét. */
          const nay = snapshot();
          if (!nay || JSON.stringify(nay.plain) === JSON.stringify(params)) { clearLutNgung(); lutKeoSong = false; }
          xoaLutKeo(); // khung nét đã lên: lớp kéo màu (nếu còn) thôi
          // Làm ấm cho cú kéo màu KẾ: khối `f_cũ` + ảnh «trước màu» (Before của Viewer hay B′) đều biết từ lúc này.
          // Khung cháy VÌ công thức ⇒ cú kéo màu kế đi khung tạm, không đi LUT (làn Y) — không xin khối/B′ vứt đi.
          const daLen = state().photos[job.photoId];
          const thayNen = !!typed && needsMatte(typed);
          if (daLen && typed && lutDungDuoc() && (!thayNen || lutGhepDuoc(params)) && !khungQuaKep(kepDaVe.get(job.photoId))) {
            const cungKhung = !!daLen.beforeUrl && daLen.beforeCropSig === wantedCropSig(daLen.params);
            lamAmLutKeo(params, layNenTruoc(daLen, params, cungKhung));
            if (thayNen) layAlphaGhep(daLen, params); // hệ số ghép sẵn trước cú kéo màu KẾ (25/09)
          }
        }
        // Ghi chữ ký của tấm ảnh VỪA ĐƯỢC VẼ LÊN, không phải của lượt vừa gửi đi: `hoiLai` trả lời
        // câu "thứ tôi sắp hỏi lại có đúng bằng thứ đang hiện không", nên nó chỉ được so với một
        // lượt render đã THẬT SỰ tới màn hình.
        // Khung TẠM mang chữ ký riêng: khung nét của CÙNG công thức (buông tay, «đanh lại») không được trùng nó rồi bị bỏ.
        if (!job.background) {
          shownSig = tam ? `${sig}|tam` : sig;
          shownCuChi = cuChiCrop;
          shownMatte = state().matteResults[job.path] ?? null;
        }
        // Khung NÉT xin thẳng (chốt, «đanh lại», mở ảnh) là mốc mới: cú kéo kế lại được một lượt tạm dựng sẵn (xem
        // «KHUNG KÉO TRÙNG»). Khung kéo xin tạm mà engine trả nét KHÔNG phải mốc mới — không thì mỗi pointermove lại xin.
        if (!job.background && !job.tuongTac) tamXinSig = null;

        // ── LaMa VỀ MUỘN (meta `lamaPending`, xem `armLama`) ────────────────────────────
        // Chỉ khung NÉT mới được mở/nuôi vòng đuổi — khung tạm dùng phiên khác, meta của nó
        // không nói thay bản nét được, nên nó cũng KHÔNG được tắt một vòng đang chạy.
        // So `=== true` đúng hợp đồng kiểu: engine cũ không gửi trường này → vắng mặt = hết
        // chờ, và một giá trị lạ không được phép mở vòng poll.
        if (!job.background && !tam) {
          if (meta.lamaPending === true) {
            if (lamaSince === 0) lamaSince = performance.now();
            if (performance.now() - lamaSince <= LAMA_CHASE_MAX_MS) armLama(job.photoId, mocCua(meta));
            else thoiDuoiLama(); // quá trần: đợt này thôi — chỉ một khung false/vắng mặt mới mở đợt mới
          } else {
            lamaSince = 0;
            thoiDuoiLama();
          }
        }
      }

      consecutiveErrors = 0;
      // Nhánh `after` đã settle trong `_applyAfter`; chỉ nhánh `before` còn cần một cú idle riêng.
      if (!job.background && job.slot !== 'after') store._setPreviewState({ phase: 'idle' });
    } catch (error) {
      if (job.gen !== gen || (!job.background && job.photoId !== state().photoId)) return;
      const timedOut = ac.signal.aborted && ac.signal.reason === 'timeout';
      if (ac.signal.aborted && !timedOut) return; // huỷ là quyết định của chính ta, không phải lỗi

      if (job.soSanh) soSanhHong = job.soSanh.khoa; // HM-RT-14: hỏng thật ⇒ không xin lại khoá này (không vòng vô tận)
      if (job.background) return; // prefetch hỏng thì im lặng, người dùng chưa hỏi tới ảnh đó
      // Lượt poll LaMa hỏng cũng IM LẶNG: nó tự chạy nền sau một khung đã hiện đẹp — không thao tác nào
      // của người dùng châm ngòi; bật phase:'error' + đánh dấu ảnh lỗi là la làng trên một ảnh họ tưởng
      // xong. Vòng đuổi có trần 30s; lỗi thật sẽ lộ ở lượt render người dùng chạm.
      // Lượt hỏi hỏng = vòng đuổi CHẾT (không khung nào về để lên dây lại) ⇒ cờ «đang vá» phải tắt theo,
      // không thì chip đứng mãi trên một ảnh không còn ai vá.
      if (job.lamaPoll) { thoiDuoiLama(); lamaSince = 0; return; }
      thoiDuoiLama(); // khung THẬT hỏng: màn hình sang pha lỗi, không còn gì «đang vá»
      lamaSince = 0;

      // Engine KHÔNG GỌI ĐƯỢC (status 0: tiến trình chết, cổng đóng) là chuyện khác hẳn «engine trả
      // lỗi» — phải tách hai nhánh để cái trước được vẽ ra.
      const unreachable = error instanceof ApiError && error.status === 0;
      const message = timedOut
        ? translate(getLang(), 'No response after 8 seconds.')
        : unreachable
          ? translate(getLang(), 'The engine is not responding.')
          : error instanceof Error
            ? error.message
            : String(error);

      state()._setPreviewState({
        phase: 'error',
        message,
        reason: timedOut ? 'timeout' : unreachable ? 'unreachable' : undefined,
      });
      // `message` chứ không phải cờ trần: `PhotoError.message` là thứ tooltip của dải phim in ra,
      // và một `{kind:'timeout'}` không lời làm nó rơi vào chuỗi mặc định "không đọc được" — một
      // câu SAI SỰ THẬT về một file mở lên vẫn xem được. Quá hạn là chuyện của lượt render, không
      // phải của file.
      if (timedOut) state()._setPhotoError(job.photoId, { kind: 'timeout', message });
      else if (error instanceof ApiError && error.status >= 500) {
        state()._setPhotoError(job.photoId, { kind: 'unreadable', message });
      }

      consecutiveErrors += 1;
      // Không gọi được thì hỏi /health NGAY — chip header và banner engine-down phải đỏ cùng lúc
      // với lượt render hỏng, không đợi đủ 3 lỗi (mỗi lỗi là một cú kéo thanh trượt của người dùng).
      if (unreachable || consecutiveErrors >= ERRORS_BEFORE_HEALTHCHECK) {
        consecutiveErrors = 0;
        void state().checkHealth();
      }
    } finally {
      clearTimeout(timeout);
      xongNenTruoc(job); // B′ về/hỏng/bị huỷ đều nhả dấu «đang xin» (về thành công thì `nhanNenTruoc` đã ghi sổ trước đó)
      xongSoSanh(job); // HM-RT-14: cùng luật cho job ảnh so sánh
      const cancelled = ac.signal.aborted && ac.signal.reason === 'cancel';

      // Chuỗi mở ảnh: sau lượt ảnh gốc là lượt có params — TRỪ khi `after` sẽ trùng pixel với
      // `before` vừa render, lúc đó một request nữa là 300 ms vứt đi. "Trùng" giờ có hai vế:
      // mọi tham số NGOÀI crop là mặc định (`before` đã mang crop rồi), và chữ ký crop của
      // `before` đang cache đúng bằng chữ ký cần cho bây giờ (đề phòng params đổi giữa lúc
      // request đang bay).
      if (!cancelled && job.chainAfter && !queued && job.gen === gen && state().photos[job.photoId]) {
        const snap = snapshot();
        if (snap && state().photoId === job.photoId) {
          const photo = state().photos[job.photoId];
          const aliasable =
            isIdentityExceptCrop(snap.params) &&
            photo.beforeUrl !== null &&
            photo.beforeCropSig === wantedCropSig(snap.params);
          if (aliasable) {
            state()._applyAfter(job.photoId, photo.beforeUrl as string, photo.faces ?? 0, 0, true);
            // Ảnh trên stage vừa đổi mà KHÔNG qua một lượt render nào, nên chữ ký cũ không còn
            // mô tả thứ đang hiện. Để nguyên là lượt hỏi-lại LaMa kế có thể nhận thân rỗng «chưa
            // đổi» và giữ trên màn hình một khung đã bị thay.
            shownSig = null;
          } else {
            queued = makeAfterJob(job.photoId, job.path, false);
          }
        }
      }

      // Sau một lần huỷ thì KHÔNG hâm nóng gì cả: `cancel()` chỉ được gọi khi app sắp bận việc khác
      // (đổi ảnh, mở Export) — hẹn `/analyze` + prefetch là ném thêm việc vào đúng worker export cần.
      release(ac, !cancelled);
    }
  }

  /* HM-RT-14: đổi NGUỒN so sánh hoặc CHẾ ĐỘ XEM thì xét lại ngay (không chờ một lượt render nào). Người nghe store chính
     chạy ở MỌI lượt ghi (mỗi tick kéo) nên nó chỉ so một trường. `xetSoSanh` tự xếp hàng khi ô đang bận. */
  const huyNgheSoSanh = [
    useSoSanhStore.subscribe((s, p) => { if (s.nguon !== p.nguon && !disposed) xetSoSanh(); }),
    useStore.subscribe((s, p) => { if (s.viewMode !== p.viewMode && !disposed) xetSoSanh(); }),
  ];

  return {
    request,
    cancel,
    /* Các sổ theo `photoId` (`paramsDaVe` giữ cả nét cọ của mọi ảnh từng mở, `nenTruocDangXin`, khoá làm ấm
       `ttAm`) phải được tỉa: store gọi khi ảnh bị gỡ hoặc rời LRU ba-ảnh của preview. */
    quen(ids) {
      for (const id of ids) {
        paramsDaVe.delete(id);
        kepDaVe.delete(id);
        thaNenTruoc(id);
        nenTruocDangXin.delete(id);
        alphaGhep.delete(id);
        alphaDangXin.delete(id);
        if (nenCho?.photoId === id) nenCho = null;
        ttAm.delete(id);
        if (soSanhCho?.photoId === id) { xongSoSanh(soSanhCho); soSanhCho = null; }
        useSoSanhStore.getState()._boAnh(id);
      }
    },
    soDo: () => ({
      paramsDaVe: paramsDaVe.size, lamAmTuongTac: ttAm.size, nenTruoc: nenTruoc.size, nenTruocDangXin: nenTruocDangXin.size,
      alphaGhep: alphaGhep.size,
    }),
    dispose() {
      disposed = true;
      for (const huy of huyNgheSoSanh) huy();
      useSoSanhStore.getState()._boAnh();
      useSoSanhStore.getState()._datDangDung(false);
      clearLutNgung();
      xoaLutKeo();
      for (const id of [...nenTruoc.keys()]) thaNenTruoc(id);
      alphaGhep.clear();
      alphaDangXin.clear();
      cancel();
    },
  };
}

/* ================================================================================================
 * HOOK — đúng MỘT instance, mount ở <App>
 * ============================================================================================== */

/**
 * Mount bộ điều phối và nối nó vào store.
 *
 * Gọi hook này ở HAI chỗ là có hai bộ điều phối, hai request cùng bay, và kết luận (2) ở đầu file
 * biến mọi khung hình thành chậm hơn 70%. Nó thuộc về `<App>` và không thuộc về đâu khác.
 */
export function usePreviewScheduler(): void {
  useEffect(() => {
    const instance = createPreviewScheduler();
    const detach = attachPreviewScheduler(instance);
    soDoDangMount = instance.soDo;
    return () => {
      if (soDoDangMount === instance.soDo) soDoDangMount = null;
      detach();
      instance.dispose();
    };
  }, []);
}
