/**
 * DẢI FILMSTRIP LIÊN TỤC CỦA MỘT CLIP VIDEO (mũi A, 09/09, P0-①).
 *
 * Cái nó thay: trước mũi này thẻ clip đeo ĐÚNG MỘT ô ảnh — khung đầu — dán bên trái, và phần còn
 * lại của thẻ là màu đặc. Thẻ cần một DẢI đọc được diễn biến của cảnh quay: mỗi ô một THỜI
 * ĐIỂM KHÁC NHAU trong nguồn, mật độ đổi theo zoom, không ô nào lặp lại ô nào.
 *
 * ───────────────────────────────────────────────────────────────────────────────────────────────
 * FILE NÀY CHỈ CÓ HÌNH DẠNG. MỌI THỨ KHÓ ĐỀU Ở `services/thumbnailService.ts`
 * ───────────────────────────────────────────────────────────────────────────────────────────────
 * Nhịp lấy mẫu (`tinhDaiAnh`), thang bước nhị phân, trần số ô, sàn seek, hàng chờ một luồng, hai
 * bậc ưu tiên, cache LRU và sổ objectURL — tất cả đã ở service. Ở đây chỉ còn: gọi `tinhDaiAnh`,
 * bày ra `<img>`, và MEMO cho đúng.
 *
 * BUILT ON THE SERVICE PATH, NO PARALLEL ROUTE. `choSeek` (waits for the `seeked` event instead of
 * reading `readyState`) and the FINGERPRINT gate in `chayHangCho` are what make «each tile shows its
 * own frame» true (`docs/BAY-FAST-CUT.md` §C-46). Every tile of this strip goes that way:
 * `useSegmentThumbnail` → `requestThumb` → `chayHangCho`. This file has no second capture branch.
 *
 * ───────────────────────────────────────────────────────────────────────────────────────────────
 * BA ĐIỀU LÀM CHO ZOOM KHÔNG TREO
 * ───────────────────────────────────────────────────────────────────────────────────────────────
 *   1. `tinhDaiAnh` neo ô vào giây 0 của NGUỒN và chọn khoá là ĐIỂM NHỊ PHÂN THÔ NHẤT trong khoảng
 *      giây của ô, nên zoom một bát độ dùng lại mọi ô cũ (zoom ra: 0 lần giải mã) và zoom lệch bát
 *      độ chỉ đổi DẦN khoá. Chi tiết ở khối chú thích của hàm ấy.
 *   2. Danh sách ô đi qua `useMemo` trên các số NGUYÊN THUỶ. Playhead chạy không đổi số nào trong
 *      đó, nên không có lượt `tinhDaiAnh` nào, không có `requestThumb` nào — cổng đo bằng sổ
 *      `createObjectURL` chứ không bằng lời hứa.
 *   3. Mỗi ô là MỘT component `React.memo` với prop toàn số/chuỗi. Thẻ cha vẽ lại (chọn, kéo,
 *      playhead) thì các ô không vẽ lại; ô chỉ vẽ lại khi CHÍNH ảnh của nó về (`useSyncExternalStore`
 *      đăng ký theo từng khoá).
 *
 * ───────────────────────────────────────────────────────────────────────────────────────────────
 * MỘT Ô = MỘT KHUNG NGUỒN NGUYÊN VẸN — KHÔNG XÉN, KHÔNG GIÃN, KHÔNG HỞ (25/09)
 * ───────────────────────────────────────────────────────────────────────────────────────────────
 * Ô rộng đúng `cao × tỉ lệ nguồn` (không làm tròn theo bậc nào) và đứng tại `traiPx` — hai ô liền
 * nhau khít mép. Ảnh `object-fit: contain` + `height: 100%`: vì hộp đã đúng tỉ lệ khung nên contain
 * vẽ TRỌN khung, kín hộp — không xén cạnh nào, không để dải trống. Contain (không phải cover) là
 * LƯỚI AN TOÀN cho ba ca hộp lệch tỉ lệ ảnh: ô nhập (zoom cực gần, trần `TRAN_O_DAI`), sàn 24 px
 * của nguồn siêu dọc, và nguồn mà tỉ lệ probe khác tỉ lệ khung trình (điểm ảnh không vuông, metadata
 * xoay) — ở cả ba, mắt thấy trọn khung trên nền trung tính `bg-sunken`, không thấy một mẩu giữa khung.
 *
 * Luật cũ (bước tròn nhị phân + cover) xén tới 29 %: bản cài 2.7 đo ô 16:9 ra 99×62, ô 9:16 ra
 * 25×62. `check:cut:thumbnail` khối ④ và `check:cut:thumb:app` canh hình học này.
 *
 * Ô đầu và ô cuối của clip bị mép clip cắt ngang: `overflow: hidden` của khung ngoài lo phần đó,
 * đúng như mọi filmstrip trong nghề. Nên `traiPx` của ô đầu ĐƯỢC PHÉP âm.
 */

import type { CSSProperties } from 'react';
import { memo, useMemo } from 'react';

import {
  SAN_SEEK_S,
  UU_TIEN_DAI,
  UU_TIEN_MOC,
  tinhDaiAnh,
  useODaiAnh,
} from '../../services/thumbnailService';

export interface FilmstripProps {
  /** URL phát được của nguồn (`asset://…`) — của NGUỒN CỦA CLIP, không phải nguồn đang preview. */
  sourceUrl: string;
  /** Đường dẫn file của nguồn ấy. Đây là nửa đầu của khoá cache, nên nó phải là đường dẫn thật. */
  sourcePath: string;
  /** Điểm VÀO của clip trong nguồn, giây (`segment.startTime`). */
  startTime: number;
  /** Điểm RA của clip trong nguồn, giây (`segment.endTime`). */
  endTime: number;
  /** Thang timeline đang dùng — cùng con số `SegmentCard` nhận. */
  pixelsPerSecond: number;
  /** Chiều cao dải, px. Ảnh fill trọn chiều này. */
  heightPx: number;
  /** Tỉ lệ khung hình của nguồn (rộng/cao). Thiếu thì 16:9 — xem `SegmentCard.tiLeNguon`. */
  aspectRatio?: number;
  /** Sàn seek của CHÍNH file này (`probe.startTimeSec` + một khung rưỡi). Mặc định 0. */
  floorSec?: number;
  /** false = không xin ô nào (thẻ quá hẹp, thẻ nhóm…). Mặc định true. */
  enabled?: boolean;
  /**
   * CỬA SỔ NHÌN, tính bằng pixel TRONG clip (0 = mép trái clip). HAI SỐ RỜI, không một object —
   * `React.memo` so prop bằng `Object.is`, một `{trai, rong}` dựng lại mỗi lượt render của
   * `<Timeline>` sẽ kéo cả dải vẽ lại theo từng nhịp phát (nguyên văn hợp đồng `viewLeftPx` /
   * `viewWidthPx` của `SegmentCard`, và nó phải nguyên văn).
   *
   * CÁCH ĐỔI TỪ TOẠ ĐỘ TIMELINE SANG TOẠ ĐỘ CLIP (vùng B có sẵn cả hai số):
   *
   *     cuaSoTraiPx = viewLeftPx - segment.timelineStart * pixelsPerSecond
   *     cuaSoRongPx = viewWidthPx
   *
   * Số âm là hợp lệ và có nghĩa «clip bắt đầu bên phải mép trái cửa sổ» — không phải kẹp về 0.
   *
   * Bỏ trống thì lấy trọn clip và chỉ còn `TRAN_O_DAI` chặn. ĐO ĐƯỢC (clip 16 s, ô mục tiêu
   * 85 px, cửa sổ 1.400 px): ở zoom 200 clip rộng 57.240 px — không truyền cửa sổ thì trần buộc
   * dải thưa xuống 64 ô RỘNG GẤP MƯỜI mục tiêu; truyền cửa sổ thì 13 ô đúng khổ. Tức prop này là
   * chênh lệch giữa «đúng mật độ» và «đủ ô nhưng sai khổ», không phải một tinh chỉnh.
   */
  cuaSoTraiPx?: number;
  cuaSoRongPx?: number;
  /** Lớp phụ cho khung ngoài (bo góc theo thẻ, viền…). */
  className?: string;
}

/** Bề rộng nhỏ nhất còn đáng bày một dải. Hẹp hơn thì yêu cầu gốc bảo ưu tiên trạng thái chọn. */
const RONG_TOI_THIEU_PX = 24;

interface ODaiProps {
  url: string;
  path: string;
  giay: number;
  floorSec: number;
  traiPx: number;
  rongPx: number;
  uuTien: number;
  duPhongS: number;
}

/**
 * MỘT ô của dải. Là component riêng để mỗi ô tự đăng ký khoá của mình qua `useSyncExternalStore`:
 * ảnh của ô thứ 7 về thì đúng ô thứ 7 vẽ lại, không phải cả dải.
 */
const ODai = memo(function ODai({
  url,
  path,
  giay,
  floorSec,
  traiPx,
  rongPx,
  uuTien,
  duPhongS,
}: ODaiProps) {
  const { src, tam } = useODaiAnh(url, path, giay, floorSec, uuTien, duPhongS);
  const khung: CSSProperties = {
    position: 'absolute',
    left: `${traiPx}px`,
    width: `${rongPx}px`,
    top: 0,
    bottom: 0,
  };
  if (!src) {
    // Chưa có ảnh nào — kể cả ảnh tạm: giữ CHỖ chứ không giữ trống, nền `sunken` của khung ngoài
    // lấp vào, và ô không nhảy chỗ lúc ảnh về. Không `<img src="">`: một src rỗng là một lần
    // media error thật. Đây là cảnh của lượt lấp ĐẦU TIÊN, khi nguồn chưa có mốc nào để mượn.
    return <div aria-hidden style={khung} data-filmstrip-cho={giay.toFixed(2)} />;
  }
  return (
    <img
      src={src}
      alt=""
      aria-hidden
      draggable={false}
      data-filmstrip-o={giay.toFixed(2)}
      /*
       * HAI DẤU CHO Ô ĐANG MƯỢN ẢNH, VÀ CẢ HAI ĐỀU BẮT BUỘC — bài học trả giá ngay trong lượt vá.
       *
       * `data-filmstrip-tam` là dấu MỚI: bàn đo đếm «bao nhiêu ô đang bày ảnh của hàng xóm».
       *
       * `data-filmstrip-cho` là dấu CŨ, và nó phải Ở LẠI trên ô mượn ảnh. Nghĩa của nó chưa bao
       * giờ là «ô này rỗng» — nghĩa của nó là **«ô này CHƯA CÓ KHUNG CỦA CHÍNH NÓ»**. Ba bàn đo
       * đang chờ đúng câu ấy để biết lúc nào dải thật sự xong:
       * `choXong` của `scripts/cut/verify-thumbnail.ts`, `scripts/tukiem/do-mat.tsx`, và bàn
       * DO-5. Bỏ dấu này đi thì `choXong` về SỚM — ngay khi ô mượn được ảnh — rồi gate đọc `src`
       * của ô mượn và đếm nhầm cả hai vế: đúng cái đã xảy ra ở lượt chạy đầu của bản vá này
       * («40→80: tạo 11 cho 8 ô mới», gate từ 54/0 thành 53/1). Một bản vá làm cho thước ĐỌC RA
       * số đẹp hơn trong khi việc chưa xong thì tệ hơn hẳn không vá.
       */
      data-filmstrip-tam={tam ? '1' : undefined}
      data-filmstrip-cho={tam ? giay.toFixed(2) : undefined}
      style={{ ...khung, height: '100%', objectFit: 'contain', display: 'block' }}
    />
  );
});

/**
 * Dải ô ảnh liên tục cho một clip video.
 *
 * Hợp đồng: khung ngoài `position: relative`, cao đúng `heightPx`, rộng 100 % chỗ được cấp. Chỗ
 * gọi đặt nó ở đâu thì nó nằm ở đó — component không tự định vị mình trên lane.
 */
export const Filmstrip = memo(function Filmstrip({
  sourceUrl,
  sourcePath,
  startTime,
  endTime,
  pixelsPerSecond,
  heightPx,
  aspectRatio = 16 / 9,
  floorSec = 0,
  enabled = true,
  cuaSoTraiPx,
  cuaSoRongPx,
  className,
}: FilmstripProps) {
  const tiLe = Number.isFinite(aspectRatio) && aspectRatio > 0 ? aspectRatio : 16 / 9;
  // Bề rộng mục tiêu của MỘT ô = đúng một khung hình ở chiều cao dải. Sàn 24px giữ cho nguồn siêu
  // dọc khỏi sinh ra một rừng ô kim.
  const beRongOMucTieu = Math.max(RONG_TOI_THIEU_PX, heightPx * tiLe);
  const traiPx = Number.isFinite(cuaSoTraiPx) ? (cuaSoTraiPx as number) : undefined;
  const phaiPx =
    traiPx !== undefined && Number.isFinite(cuaSoRongPx)
      ? traiPx + (cuaSoRongPx as number)
      : undefined;

  /*
   * DEPS TOÀN SỐ. Không một object nào lọt vào đây, nên playhead chạy (không đổi số nào) thì mảng
   * này giữ NGUYÊN tham chiếu, `<ODai>` giữ nguyên prop, và không có `requestThumb` nào bắn ra.
   * Đây là chỗ luật «không chụp lại toàn bộ thumbnail khi playhead chạy» được thi hành.
   */
  const oAnh = useMemo(
    () =>
      enabled
        ? tinhDaiAnh(startTime, endTime, pixelsPerSecond, beRongOMucTieu, floorSec, traiPx, phaiPx)
        : [],
    [enabled, startTime, endTime, pixelsPerSecond, beRongOMucTieu, floorSec, traiPx, phaiPx],
  );

  /*
   * ───────────────────────────────────────────────────────────────────────────────────────────
   * DUNG SAI CỦA ẢNH TẠM = ĐÚNG MỘT CHU KỲ Ô HIỆN TẠI, không phải một con số cho đẹp
   * ───────────────────────────────────────────────────────────────────────────────────────────
   * Ô sinh ra khi zoom có khoá chưa từng được chụp, nhưng khoá ấy nằm trong khoảng giây của CHÍNH
   * ô (`tinhDaiAnh`), nên ảnh đã chụp trong vòng một chu kỳ (`beRongOMucTieu / pps` giây) là ảnh
   * của chính khúc ấy hoặc của ô kề. Lấy dung sai bằng một chu kỳ là phủ ca ấy, và KHÔNG hơn: rộng
   * hơn nữa thì ô bắt đầu mượn ảnh cách nó cả một ô — mắt sẽ đọc ra dải bị lệch, tức đổi một lỗi
   * lấy một lỗi khác.
   *
   * Ở lượt lấp ĐẦU TIÊN của một nguồn thì sổ mốc rỗng, không có gì để mượn, và ô vẫn là ô trống
   * đúng như trước bản vá — ảnh tạm chỉ chữa cảnh ĐỔI ZOOM, không chữa cảnh mở dự án.
   */
  const duPhongS = pixelsPerSecond > 0 ? beRongOMucTieu / pixelsPerSecond : 0;

  const coNguon = Boolean(sourceUrl && sourcePath);
  return (
    <div
      className={`overflow-hidden bg-sunken${className ? ` ${className}` : ''}`}
      /* `position` VÀ `height` đi bằng style INLINE, không bằng class — và đó không phải chuyện
         gu: mọi ô con là `position:absolute`, nên neo của chúng phải là khung này. Một class
         `absolute inset-0` do chỗ gọi truyền vào qua `className` sẽ thắng hay thua tuỳ THỨ TỰ
         TRONG BẢNG CSS chứ không tuỳ thứ tự trong chuỗi class — tức hỏng im lặng, và hỏng khác
         nhau giữa bản dev với bản dựng. Inline thì không có cuộc đua ấy. Chỗ gọi muốn định vị dải
         thì bọc nó trong một div của mình. */
      style={{ position: 'relative', height: `${heightPx}px` }}
      data-filmstrip={coNguon && enabled ? oAnh.length : 0}
    >
      {coNguon
        ? oAnh.map((o, i) => (
            <ODai
              key={o.giay}
              url={sourceUrl}
              path={sourcePath}
              giay={o.giay}
              floorSec={Math.max(floorSec, SAN_SEEK_S)}
              traiPx={o.traiPx}
              rongPx={o.rongPx}
              // Ô MỞ DẢI đi bậc mốc: nó là khung vào của clip, tức thứ người dùng cần thấy trước
              // nhất, và cũng đúng khoá mà thẻ một-ô vẫn dùng. Phần thân đi bậc dải, để tám thẻ
              // trên màn cùng có mặt trước khi thẻ nào đó lấp đầy dải của nó.
              uuTien={i === 0 ? UU_TIEN_MOC : UU_TIEN_DAI}
              duPhongS={duPhongS}
            />
          ))
        : null}
    </div>
  );
});
