/**
 * FILMSTRIP — dải 72px dưới cùng.
 *
 * Bố cục, trái sang phải:
 *
 *   thêm · thư mục · tạo mới · LỌC&SẮP (1 nút + badge) · đếm · lưới · panel │ thumbnail │
 *   tên file + số đo │ ⟶ │ cờ giữ/loại (segmented) · sao (1 nút + badge) │ so sánh │ XOÁ ẢNH
 *
 * ÍT ICON THƯỜNG TRỰC: lọc/sắp và 5 sao sống sau hai popover, phím tắt giữ nguyên — gate UX-08 của
 * `check:uxui` canh trần 13 nút thường trực.
 *
 * CHỨC NĂNG NÓI BẰNG ICON, DỮ LIỆU NÓI BẰNG CHỮ — đúng mẫu Evoto. Chỉ có hai thứ ở đây là chữ:
 * tên file và dòng số đo, vì chúng là dữ liệu của ảnh chứ không phải nhãn của nút. Mọi nút đều là
 * icon với `aria-label` thật.
 *
 * SỐ ĐO LÀ SỐ THẬT, LẤY TỪ HEADER `X-Retouch-Meta` CỦA `/preview` (§1.2), không phải đọc từ tên
 * file và không phải ước lượng. Chưa có meta thì dòng đó là `—`: một con số bịa ra trông y hệt một
 * con số đúng, và đây là dòng người dùng dùng để biết mình đang sửa đúng file.
 *
 * THUMBNAIL DÙNG `<IconButton>` CHỨ KHÔNG PHẢI MỘT `<button>` TỰ VIẾT. Nó cần khung 40×52 bo góc
 * chip thay vì hình tròn 32px, và cả hai thứ đó ghi đè được qua `className` — đổi lại ta được
 * nguyên hợp đồng của primitive: `aria-label` là BẮT BUỘC theo kiểu, `disabled` và focus ring hoạt
 * động sẵn. Một icon-button không tên trong dải bốn mươi ảnh là bốn mươi nút vô danh.
 *
 * THUMB CÓ `shadow-flat` VÀ ĐÓ KHÔNG PHÁ LUẬT "nút không có bóng". Bậc `flat` được định nghĩa
 * trong `index.css` bằng đúng ví dụ này — "a filmstrip thumb" — vì thứ đang nổi lên là TẤM ẢNH,
 * một bề mặt nhỏ dày đặc, không phải một control.
 */
/* SỔ NEO «§»: «§N»/«§N.M» trơ trong file này trỏ vào bản mô tả màn hình cũ (không còn); sổ mục
   dịch neo ra chủ đề ở đầu `src/App.tsx`. */

import React from 'react';
import { Check, CheckSquare, ChevronDown, ChevronUp, Circle, ClipboardCopy, ClipboardPaste, Columns2, FileWarning, Flag, FlagOff, FolderOpen, Funnel, Images, ImageIcon, ImagePlus, Layers, LayoutGrid, MessageSquareText, Plus, Shapes, SlidersHorizontal, Star, Trash2 } from 'lucide-react';
import { Button, Divider, IconButton, SegmentedControl } from './ui';
import { cn } from './ui/cn';
/* Màu ô-collage-còn-trống dùng CHUNG với khung xem — xem khối `EMPTY_TILE_BG` trong
   `CollageCanvas.tsx`: thumbnail là ảnh thu nhỏ của khung xem, hai nơi lệch màu là thumbnail
   nói dối. Chỉ một hằng chuỗi CSS đi qua, không kéo theo hành vi nào của khung xem. */
import { EMPTY_TILE_BG } from './CollageCanvas';
import { DesignOverlay } from './DesignOverlay';
import { StartPopover } from './StartPopover';
import { MenuDaiPhim } from './MenuDaiPhim';
import { GoiYBadge, GoiYLocMuc } from './GoiYLoc';
import { beginPhotoDrag } from '../lib/dropRouter';
import { useT } from '../lib/i18n';
import { nhomDongLoat } from '../lib/danCong';
import { docOf, useDesignStore } from '../store/useDesignStore';
import { makeCullCounts, useStore, type CullCounts } from '../store/useStore';
/* Hình học collage lấy từ MỘT nguồn (`lib/collage`) chứ không chép công thức: `cellRect` là chính
   hàm mà `CollageCanvas` dùng để đặt ô trên khung xem — thumbnail dùng cùng hàm thì thu về khổ
   40px vẫn ra ĐÚNG bố cục đang nhìn thấy, không có bản thứ hai để mà lệch. */
import { backgroundCss, cellRect, shapeClipPath, tilePhoto } from '../lib/collage';
import type { CollageBackground, CollageDoc } from '../lib/collage';
import type { CanvasBackground, CanvasSpec, CullFlag, StripFilter, StripSort } from '../lib/types';
import type { GoiYLoc } from '../lib/goiYLoc';
import { BROKEN_ERROR_KINDS, STRIP_FILTERS } from '../lib/types';

/**
 * Chỉ những trường filmstrip thật sự vẽ ra. Cố ý KHÔNG import `Photo` của store: dải này không
 * đọc `params`, `analysis` hay `afterUrl`, và một kiểu hẹp hơn thì `Photo` đầy đủ vẫn gán vừa
 * (structural typing) trong khi component không tự cho phép mình dùng thêm thứ gì.
 */
export interface FilmstripPhoto {
  id: string;
  name: string;
  /**
   * TRANG TRẮNG (Blank Canvas) — khổ + nền của trang, `null`/thiếu với ảnh chụp.
   *
   * Có trường này thì ô thumbnail KHÔNG đi đường ảnh nữa: một trang thiết kế không có file trên
   * đĩa nên `thumbUrl` của nó vĩnh viễn `null`. Xem `CanvasThumb` ở dưới.
   */
  canvas?: CanvasSpec | null;
  /**
   * COLLAGE — doc ghép ảnh, `null`/thiếu với ảnh thường và trang trắng thường.
   *
   * Collage là một `Photo` `kind:'canvas'` CÓ `collage` (xem `makeCollage` trong `lib/types`), nên
   * nó cũng mang `canvas` — thiếu trường này thì nhánh thumbnail rơi vào `CanvasThumb` và vẽ một
   * TRANG TRẮNG TINH thay vì khung ô collage. App truyền nguyên `Photo` của store (structural
   * typing); khai ra đây chỉ để component ĐƯỢC PHÉP đọc nó.
   */
  collage?: CollageDoc | null;
  /** `beforeUrl` — ảnh gốc. Thumbnail không bao giờ hiện bản đã retouch: nó là để NHẬN RA ảnh. */
  thumbUrl?: string | null;
  meta?: { width: number; height: number; mp?: number; bytes?: number } | null;
  rating?: number;
  /**
   * CỜ GIỮ / LOẠI (UX-11) — thay chỗ `flagged?: boolean` cũ.
   *
   * `undefined` được đọc là `'none'` (xem `cullOf`): prototype và bài kiểm dựng `FilmstripPhoto`
   * bằng tay và không khai trường này; một ô «chưa xét» là câu trả lời đúng cho chúng.
   */
  cull?: CullFlag;
  /**
   * §6.4 — ảnh KHÔNG ĐỌC ĐƯỢC. Thumb thành ô cảnh báo, KHÔNG hiện ảnh vỡ.
   *
   * ⚠ KHÔNG PHẢI MỌI `error` ĐỀU LÀ FILE HỎNG. Xem `isBroken()` ngay dưới.
   */
  error?: { kind: string; message?: string } | null;
  /** Gợi ý lọc ảnh (HM-AI-04) — huy hiệu góc trên-phải; so tham chiếu ở `sameStripPhoto`. */
  goiY?: GoiYLoc;
}

/* ================================================================================================
 * ẢNH KHÔNG CÓ MẶT LÀ ẢNH TỐT
 *
 * Store đặt `error = { kind:'no-face' }` cho MỌI ảnh engine đếm 0 khuôn mặt (ảnh sản phẩm, phong
 * cảnh…) — đó KHÔNG phải lỗi: `apply()` trả nguyên ảnh (§6.3). Dải phim theo đúng `Viewer.tsx`:
 * chỉ `'unreadable'` và `'timeout'` là hỏng; ảnh không mặt hiện ảnh nhỏ BÌNH THƯỜNG, tooltip là
 * tên file. Tab nào thật sự bỏ qua nó thì Rail đã có chấm cảnh báo riêng (`warnings.portrait` /
 * `warnings.reshape`).
 *
 * DANH SÁCH TRẮNG (chỉ hai `kind` này là hỏng), không phải danh sách đen (`!== 'no-face'`): thêm
 * một `kind` mới như "ảnh nhắm mắt" thì danh sách đen lại có thêm một ô đỏ oan.
 * ============================================================================================== */

// Bảng ở lib/types.ts (BROKEN_ERROR_KINDS) — usePreviewScheduler cùng đọc, một nguồn.
const BROKEN_KINDS = BROKEN_ERROR_KINDS;

function isBroken(error: FilmstripPhoto['error']): boolean {
  return !!error && BROKEN_KINDS.has(error.kind);
}

/* ================================================================================================
 * CỜ GIỮ / LOẠI — MỘT BỘ MẶT, BỐN CHỖ HIỆN
 * ==============================================================================================
 * Ô dải phim · ô lưới (`GridView.tsx`) · khung xem (`Viewer.tsx`) · nút trên dải — bốn nơi phải
 * nói cùng một thứ tiếng, nếu không thì «tấm này loại chưa» có bốn câu trả lời trông khác nhau.
 * Nên bảng dưới đây là NGUỒN DUY NHẤT của hình dạng cờ và `GridView` import thẳng từ đây.
 *
 * MÀU KHÔNG BAO GIỜ LÀ THÔNG TIN DUY NHẤT (luật §6 của bộ giao diện): mỗi trạng thái có một
 * GLYPH riêng — cờ đặc cho GIỮ, cờ gạch cho LOẠI — và ảnh LOẠI còn bị làm mờ đi. Người không
 * phân biệt được xanh với đỏ vẫn đọc được ba trạng thái, và ở khổ ô 40px thì độ mờ là dấu hiệu
 * đọc được từ xa nhất trong cả dải bốn trăm ảnh.
 *
 * ẢNH LOẠI MỜ ĐI, KHÔNG BIẾN MẤT: cờ là NHÃN, không phải lệnh xoá — người dùng phải còn nhìn
 * thấy tấm mình vừa loại để mà đổi ý (phím U). Muốn khuất mắt thì đã có chip lọc «Giữ».
 * ============================================================================================== */

/** `undefined` (prototype / bài kiểm dựng tay) đọc là «chưa xét» — xem `FilmstripPhoto.cull`. */
export function cullOf(photo: { cull?: CullFlag } | null | undefined): CullFlag {
  return photo?.cull ?? 'none';
}

/**
 * Lớp phủ lên chính TẤM ẢNH theo cờ. Chỉ ảnh LOẠI mới bị đụng tới.
 *
 * `opacity-40` + `grayscale`: hai hiệu ứng chồng nhau vì một mình độ mờ ở khổ 40px trên nền
 * `bg-sunken` sáng gần như không đọc được, còn một mình grayscale thì một tấm ảnh vốn đã nhạt
 * màu không đổi gì cả.
 */
export function cullImageClass(flag: CullFlag): string | undefined {
  return flag === 'reject' ? 'opacity-40 grayscale' : undefined;
}

/**
 * HUY HIỆU CỜ — góc dưới-trái của ô ảnh, `absolute`, không bắt cú bấm (`pointer-events-none`).
 *
 * Góc dưới-trái là chỗ trống duy nhất còn lại trên một ô: trên-trái là ô đánh dấu chọn, trên-phải
 * là nút xoá của ô lưới.
 *
 * `size` theo khổ ô: 12px cho ô dải phim 40×52, 16px cho ô lưới.
 */
export function CullBadge({ flag, size = 'sm' }: { flag: CullFlag; size?: 'sm' | 'md' }): React.ReactElement | null {
  if (flag === 'none') return null;
  const box = size === 'md' ? 'size-4 bottom-1.5 left-1.5' : 'size-3 bottom-0.5 left-0.5';
  const glyph = size === 'md' ? 'size-2.5' : 'size-2';
  return (
    <span
      aria-hidden
      className={cn(
        'pointer-events-none absolute z-10 inline-flex items-center justify-center rounded-full shadow-flat',
        box,
        // `text-white` trên nền đặc: huy hiệu nằm TRÊN ảnh, và ảnh thì màu gì cũng có.
        flag === 'pick' ? 'bg-brand text-on-brand' : 'bg-danger text-on-brand',
      )}
    >
      {flag === 'pick' ? <Flag className={glyph} /> : <FlagOff className={glyph} />}
    </span>
  );
}

/**
 * GHI CHÚ CỦA KHÁCH cho một tấm (mục 8, phiên 3) — `undefined` = tấm này khách không ghi gì.
 *
 * Đọc THẲNG từ store trong từng ô thay vì nhận qua prop, đúng khuôn `DesignThumbLayer` ngay dưới
 * và vì cùng một lý do: `<App>` dựng mảng `FilmstripPhoto` cho cả dải, và nhét thêm một trường vào
 * đó là mọi ô vẽ lại mỗi khi MỘT ghi chú đổi. Selector trả một CHUỖI (nguyên thuỷ) nên zustand so
 * bằng `===` và ô nào không có ghi chú thì không bao giờ vẽ lại vì ghi chú của ô khác.
 */
function useGhiChuKhach(photoId: string): string | undefined {
  return useStore((s) => s.ghiChuKhach[photoId]);
}

/**
 * Huy hiệu «khách có ghi chú» — góc dưới-PHẢI, đối xứng với `CullBadge` ở góc dưới-trái.
 *
 * Vì sao là một huy hiệu chứ không phải chữ: ô lưới nhỏ nhất là 96 px, không đủ cho một câu tiếng
 * Việt; và câu ấy thường dài («mắt em hơi nhắm, lấy tấm sau nếu được»). Huy hiệu nói CÓ, tooltip
 * nói NỘI DUNG — cùng khuôn với cờ giữ/loại.
 */
function GhiChuBadge({ photoId, size = 'sm' }: { photoId: string; size?: 'sm' | 'md' }): React.ReactElement | null {
  const chu = useGhiChuKhach(photoId);
  if (!chu) return null;
  const box = size === 'md' ? 'size-4 bottom-1.5 right-1.5' : 'size-3 bottom-0.5 right-0.5';
  const glyph = size === 'md' ? 'size-2.5' : 'size-2';
  return (
    <span
      title={chu}
      className={cn(
        'absolute z-10 inline-flex items-center justify-center rounded-full bg-ink text-surface shadow-flat',
        box,
      )}
    >
      <MessageSquareText className={glyph} />
    </span>
  );
}

/** Ba cách bấm lên một ô dải phim — xem `FilmstripProps.onSelect`. */
export type ThumbSelectMode = 'open' | 'toggle' | 'range';

/** ⇧ thắng ⌘ khi giữ cả hai: người giữ ⇧ đang muốn một DẢI, ⌘ chỉ là thói quen bấm thêm. */
function selectModeOf(event: React.MouseEvent): ThumbSelectMode {
  if (event.shiftKey) return 'range';
  if (event.metaKey || event.ctrlKey) return 'toggle';
  return 'open';
}

export interface FilmstripProps {
  photos?: readonly FilmstripPhoto[];
  /** Ảnh đang mở. */
  photoId?: string | null;
  /** Multi-select cho Sync / Export (§5.1). */
  selectedIds?: readonly string[];
  /**
   * Cú bấm lên một ô: `open` (bấm trần = mở tấm đó), `toggle` (⌘/Ctrl = thêm/bớt khỏi lựa chọn),
   * `range` (⇧ = chọn dải từ ảnh đang mở tới ô này — album 300 ảnh không phải 300 cú bấm).
   */
  onSelect?: (id: string, mode: ThumbSelectMode) => void;

  /**
   * Thêm ảnh vào thư viện đang mở.
   *
   * Phải sống Ở ĐÂY. Hai nút chọn ảnh kia nằm trong màn hình rỗng của khung xem, nên chúng biến
   * mất ngay khi có ảnh đầu tiên — và từ lúc đó không còn CHỖ NÀO chọn được thêm file. Nút thư
   * mục trên header chỉ mở hộp thoại chọn THƯ MỤC. Filmstrip là chính cái thư viện, nên đây là
   * chỗ đúng để thêm vào nó.
   */
  onAddPhotos?: () => void;
  /**
   * Mở hộp thoại chọn THƯ MỤC — cùng hành động với nút FolderOpen trên header (App truyền cùng
   * `pick('folder')`). Có mặt ở đây vì cùng lý do với `onAddPhotos` ngay trên: dải phim là chính
   * cái thư viện, và người đang đứng ở footer không phải rời mắt lên góc màn hình để nạp một lô
   * mới. Hai nút đứng cạnh nhau đúng như trên header: thư mục nạp CẢ LÔ, ảnh+ chọn TỪNG FILE.
   */
  onOpenFolder?: () => void;
  /**
   * Mở New Document — cùng đường với «Blank Canvas» của màn khởi động và của header.
   *
   * Có mặt ở footer vì màn khởi động BIẾN MẤT ngay khi nạp tấm ảnh đầu tiên: trước bản này,
   * muốn tạo một trang trắng giữa buổi làm việc thì phải xoá hết ảnh để màn đó hiện lại.
   */
  onStartBlank?: () => void;
  /** Mở hộp tạo Collage — dây truyền xuyên xuống mục «Collage» của StartPopover. */
  onCollage?: () => void;

  onRate?: (id: string, rating: number) => void;
  /**
   * HAI NÚT CỜ GIỮ / LOẠI (UX-11) — KHÔNG nhận id, và đó là điểm khác với `onRate` ngay trên.
   *
   * Lô của một cú bấm cờ là `store.cullTargetIds()` (đang chọn thì cả lô chọn, không thì tấm
   * đang mở), do <App> quyết ở một chỗ duy nhất — cùng chỗ mà phím P/X đọc. Truyền id xuống đây
   * là mời dải phim tự dựng bản thứ hai của luật đó, và hai bản sẽ lệch vào ngày ai đó sửa một
   * bên. Vắng prop thì hai nút không hiện (bản không có App: prototype, harness).
   */
  onTogglePick?: () => void;
  onToggleReject?: () => void;

  comparing?: boolean;
  onToggleCompare?: () => void;

  /**
   * CHÉP/DÁN CHỈNH SỬA: «Chép…» mở hộp chọn tab (App giữ state mở/đóng, cùng khuôn
   * NewDocumentDialog); «Dán cho n» gọi `store.pasteEdits` — nút chỉ hiện khi bảng chép có gì VÀ
   * đang chọn ít nhất một ảnh. Vắng `onCopyEdits` thì cả cụm không hiện (bản không có App, ví dụ
   * harness).
   *
   * «ĐỒNG BỘ CẢ LÔ» đứng cạnh: `pasteEdits('visible')` lên MỌI ảnh đang hiện theo bộ lọc — «cả lô»
   * chính là lời chọn. Chép Y HỆT bộ số, nên tooltip + toast nói thẳng: ảnh chụp khác điều kiện
   * sáng sẽ vẫn lệch.
   */
  onCopyEdits?: () => void;

  /**
   * XOÁ ẢNH KHỎI APP — bỏ khỏi danh sách + xoá phần đã chỉnh; FILE ẢNH GỐC TRÊN ĐĨA GIỮ NGUYÊN.
   *
   * Không truyền gì thì dải phim tự gọi `useStore.removePhoto` — cửa DUY NHẤT làm việc này, và
   * nó không hề đụng tới đĩa: nó chỉ thả các objectURL trong RAM, bỏ id khỏi `photoIds`, xoá bản
   * ghi `photos[id]` (tham số đã chỉnh nằm trong đó), lọc `selectedIds` và lọc lịch sử. Không có
   * một lời gọi `fs`/`unlink`/`DELETE` nào trong đường đi.
   */
  onDeletePhoto?: (id: string) => void;
}

/* ================================================================================================
 * ĐỊNH DẠNG SỐ
 *
 * Một chữ số thập phân cho cả MP lẫn MB. Hai chữ số là chính xác giả: `44.83 MP` không nói thêm
 * điều gì mà người dùng dùng được, và nó làm dòng thứ hai dài thêm ở chỗ hẹp nhất của app.
 * ============================================================================================== */

function formatMeta(photo: FilmstripPhoto | null): string {
  /* TRANG TRẮNG có số đo, chỉ là nó không đến từ `/preview`: khổ giấy do chính người dùng gõ
     vào lúc tạo trang. Không lấy nó ra thì dòng này là một gạch ngang vĩnh viễn — mà đây đúng
     là dòng người dùng nhìn để biết mình đang đứng trên trang A4 hay trang vuông. Không có MB
     vì trang chưa thành file, và không có MP vì "megapixel" là số của một tấm ảnh chụp. */
  const canvas = photo?.canvas;
  if (canvas) return `${canvas.w} × ${canvas.h}`;
  const meta = photo?.meta;
  if (!meta) return '—';
  const mp = meta.mp ?? (meta.width * meta.height) / 1_000_000;
  const parts = [`${meta.width} × ${meta.height}`, `${mp.toFixed(1)} MP`];
  if (typeof meta.bytes === 'number') parts.push(`${(meta.bytes / 1_048_576).toFixed(1)} MB`);
  return parts.join(' · ');
}

/* ================================================================================================
 * Ô THUMBNAIL CỦA MỘT TRANG TRẮNG — ảnh thu nhỏ của CHÍNH trang đang vẽ; trang trống = ô trắng có
 * icon thiết kế (không đội chung bộ mặt «ảnh chưa tải xong»). `loadThumbs` bỏ qua canvas vì mọi cửa
 * engine `imread` từ `path` mà trang trắng không có file — nên phải dựng ở đây.
 * ==============================================================================================
 * DỰNG BẰNG CHÍNH BỘ VẼ ĐANG DÙNG, KHÔNG RASTER HOÁ
 * ==============================================================================================
 * `lib/designRender.ts` có đường "trang thiết kế → PNG" nhưng đó là đường XUẤT (dựng riêng ở khổ
 * file) — đặt vào dải phim thì mỗi nét vẽ, mỗi lần kéo layer kéo theo một lượt dựng lại.
 *
 * Ở đây mount THẲNG `<DesignOverlay staticDoc>` — CHÍNH component khung xem — ở khổ ô thumbnail.
 * Cùng một bộ vẽ (bất biến đầu `designRender.ts`), không qua ảnh: React vẽ lại ô đúng lúc vẽ lại
 * trang, nên thumbnail LUÔN khớp trang, không debounce, không cache.
 *
 * `staticDoc` tự lo hai cái bẫy: bản dựng tĩnh KHÔNG gọi `setFrame` (cờ `laTinh`) và KHÔNG gọi
 * `setMeasured` (nhánh tĩnh mount `CanvasTinh` chứ không `CanvasSky`). Thiếu hai lá chắn đó thì
 * một ô 40 px sẽ ghi đè khung thiết kế và hộp chữ đo được của cả panel.
 *
 * CỐ Ý KHÁC KHUNG XEM: nút con mắt tổng («Tạm ẩn toàn bộ thiết kế») làm trống khung xem nhưng
 * KHÔNG làm trống ô thumbnail — con mắt là công tắc NHÌN tạm, không phải trạng thái tài liệu, và ô
 * thumbnail là thứ DUY NHẤT nhận ra trang nào trong dải. Ẩn từng LỚP thì khác (trạng thái tài liệu):
 * ẩn hết lớp là ô trở về icon.
 *
 * ==============================================================================================
 * TRANG PHẢI RA HÌNH TRANG
 * ==============================================================================================
 * Ô thumbnail là khung 40×52 cố định, còn trang trắng thì khổ nào cũng có (A4 dọc 0.71, vuông
 * 1.0, banner ngang 2.0). Vẽ tràn kín ô là mọi khổ giấy trông giống hệt nhau. Nên trang được
 * ĐẶT VỪA vào ô theo đúng tỉ lệ của nó, phần thừa để lộ nền chìm — nhìn vào là biết ngay đây là
 * trang dọc hay trang ngang, giống hệt cách Photoshop vẽ ô tài liệu.
 * ============================================================================================== */

/** Khung trong của ô thumbnail, tính bằng px. Trùng số của `IconButton` bên dưới (h-13 w-10). */
const THUMB_W = 40;
const THUMB_H = 52;

/**
 * Nền của trang — BẢN SAO của `Viewer.canvasBackgroundStyle` (hàm bên đó không export). NỢ nhỏ:
 * xuất hàm kia ra rồi xoá bản này. Ô caro ở đây bước 6 px thay vì 16 px: ở khổ 40 px, bước 16 px
 * chỉ còn hai ô caro rưỡi, trông như một vệt xám chứ không ra "trong suốt".
 */
/** Ô caro «trong suốt» bước 6 px — dùng chung cho trang trắng LẪN collage nền trong suốt. */
const CHECKER_6PX: React.CSSProperties = {
  backgroundColor: '#ffffff',
  backgroundImage:
    'linear-gradient(45deg,#c9c9c9 25%,transparent 25%),' +
    'linear-gradient(-45deg,#c9c9c9 25%,transparent 25%),' +
    'linear-gradient(45deg,transparent 75%,#c9c9c9 75%),' +
    'linear-gradient(-45deg,transparent 75%,#c9c9c9 75%)',
  backgroundSize: '6px 6px',
  backgroundPosition: '0 0,0 3px,3px -3px,-3px 0',
};

function canvasBackgroundStyle(bg: CanvasBackground): React.CSSProperties {
  if (bg.type === 'color') return { background: bg.color };
  if (bg.type === 'white') return { background: '#ffffff' };
  return { ...CHECKER_6PX };
}

/**
 * Nền của collage — `backgroundCss` là CÙNG hàm mà `CollageCanvas` dùng, nên màu/chuyển sắc ở
 * thumbnail trùng từng mã với khung xem; nó trả `null` cho `transparent` (theo hợp đồng của nó,
 * «ô caro do CSS lo») và ở khổ thumbnail thì «CSS lo» nghĩa là ô caro 6 px như trang trắng.
 */
function collageBackgroundStyle(bg: CollageBackground): React.CSSProperties {
  const css = backgroundCss(bg);
  return css ? { background: css } : { ...CHECKER_6PX };
}

/**
 * `boxW`/`boxH` mặc định là khung 40×52 của dải thấp; panel lưới truyền khung to hơn — CÙNG một
 * component để hai cỡ không bao giờ lệch nhau về cách vẽ nền, icon hay tỉ lệ trang.
 */
function CanvasThumb({
  photoId,
  canvas,
  boxW = THUMB_W,
  boxH = THUMB_H,
}: {
  photoId: string;
  canvas: CanvasSpec;
  boxW?: number;
  boxH?: number;
}) {
  /* Đăng ký nghe ĐÚNG doc của trang này. `docs` là một object nên selector này trả về tham chiếu
     mới mỗi lần bất kỳ trang nào đổi — chấp nhận: một phiên chỉ có vài trang trắng, và cái giá
     của việc chọn lọc kỹ hơn là một selector không bao giờ khớp lại khi layer đổi tại chỗ. */
  const doc = useDesignStore((s) => docOf(s.docs, photoId));
  const empty = !doc.layers.some((l) => l.visible);

  /* Trang đặt vừa ô theo tỉ lệ THẬT của nó — xem "TRANG PHẢI RA HÌNH TRANG" ở trên. */
  const ratio = canvas.w > 0 && canvas.h > 0 ? canvas.w / canvas.h : boxW / boxH;
  const w = Math.min(boxW, boxH * ratio);
  const h = Math.min(boxH, boxW / ratio);

  return (
    <span
      className="relative block overflow-hidden rounded-nub shadow-flat"
      style={{ width: w, height: h, ...canvasBackgroundStyle(canvas.background) }}
    >
      {empty ? (
        /* TRANG TRỐNG — icon thiết kế, ĐÚNG glyph `<Shapes />` mà rail đang dùng cho tab Thiết kế
           (đọc ra "đây là một trang của tab kia"). Màu `brand` chứ không xám: trên nền trang trắng một
           glyph xám nhạt không đọc được. */
        <Shapes className="absolute top-1/2 left-1/2 size-4 -translate-x-1/2 -translate-y-1/2 text-brand" />
      ) : (
        <DesignOverlay left={0} top={0} drawW={w} drawH={h} staticDoc={doc} />
      )}
    </span>
  );
}

/* ================================================================================================
 * LỚP DESIGN TRÊN MỘT Ô THUMBNAIL BẤT KỲ
 * ==============================================================================================
 * Layer design sống ở `useDesignStore` (khoá theo `photoId`), không ở `CollageThumb`/ảnh — nên ô
 * nào có design phải tự vẽ lớp ấy.
 *
 * TÁI DÙNG `DesignOverlay staticDoc`, KHÔNG VIẾT BỘ VẼ RÚT GỌN THỨ HAI: chế độ `staticDoc` tự chặn
 * `setFrame`/`setMeasured` (ô 40px không được ghi đè khung thiết kế của panel), tự trả `null` khi
 * không có layer nào hiện, và tự bỏ chrome/tay nắm. Bộ vẽ rút gọn sẽ phải chép lại phép đặt layer,
 * xoay, scale chữ — bản thứ hai của thứ cả app chỉ được có MỘT (bất biến đầu `designRender.ts`).
 *
 * TỰ ĐO KHUNG thay vì nhận `w`/`h` qua prop: collage/canvas biết trước số px, còn ô lưới thì bề
 * rộng do `minmax(140px,1fr)` quyết lúc chạy. Một `ResizeObserver` trên hộp bao trả lời cả ba.
 *
 * GIÁ PHẢI TRẢ, VÀ VÌ SAO NÓ NHỎ: component này đăng ký `useDesignStore` cho MỌI ô thumbnail
 * (bốn trăm ảnh là bốn trăm đăng ký). Nhưng `docOf` trả về đúng một hằng `EMPTY` khi ảnh chưa
 * có doc — tham chiếu KHÔNG đổi, nên zustand không render lại ô nào cả; chỉ ô của ảnh thật sự
 * có layer mới nhúc nhích. Và `DesignOverlay` (component nặng: brush kit, snap, listener) chỉ
 * MOUNT khi doc có layer đang hiện — ảnh không design không trả một xu nào.
 * ============================================================================================== */

function DesignThumbLayer({ photoId }: { photoId: string }) {
  const doc = useDesignStore((s) => docOf(s.docs, photoId));
  /* Node giữ bằng STATE chứ không phải ref (cùng chiêu `chromeEl` của `CollageCanvas`): ref đổi
     mà không ai render lại thì `box` mãi mãi là 0×0 và lớp design không bao giờ vẽ. */
  const [node, setNode] = React.useState<HTMLSpanElement | null>(null);
  const [box, setBox] = React.useState({ w: 0, h: 0 });
  React.useEffect(() => {
    if (!node) return;
    const read = () =>
      setBox((prev) =>
        prev.w === node.clientWidth && prev.h === node.clientHeight
          ? prev // giữ nguyên tham chiếu khi số đo không đổi — không tạo một vòng render vô ích
          : { w: node.clientWidth, h: node.clientHeight },
      );
    read(); // đo NGAY một lần: ResizeObserver không bắn khi footer đang ẩn/không đổi cỡ
    const ro = new ResizeObserver(read);
    ro.observe(node);
    return () => ro.disconnect();
  }, [node]);

  /* Không có layer nào hiện thì KHÔNG mount gì — kể cả hộp đo. Đây chính là chỗ giữ cho một dải
     bốn trăm ảnh không có design không phải trả tiền cho tính năng này. */
  if (!doc.layers.some((l) => l.visible)) return null;

  return (
    <span
      ref={setNode}
      /* `pointer-events-none`: ô thumbnail nằm TRONG một `<button>`, một lớp con nuốt chuột là
         cú bấm chọn ảnh chết ở đúng chỗ có design. */
      className="pointer-events-none absolute inset-0 block"
    >
      {box.w > 0 && box.h > 0 ? (
        <DesignOverlay left={0} top={0} drawW={box.w} drawH={box.h} staticDoc={doc} />
      ) : null}
    </span>
  );
}

/* ================================================================================================
 * Ô THUMBNAIL CỦA MỘT COLLAGE
 * ==============================================================================================
 * Collage là canvas CÓ doc (`makeCollage` đặt cả `canvas` lẫn `collage`) — rơi vào `CanvasThumb`
 * là một ô trắng tinh. Ở đây vẽ KHUNG Ô THẬT của tài liệu: nền theo `doc.background`, từng ô đặt
 * bằng `cellRect` thu về khổ thumbnail — CÙNG hàm hình học với `CollageCanvas`, nên gutter/bo góc/
 * hình ô co theo tỉ lệ y như khung xem. Ô có ảnh hiện `thumbUrl` (cùng nguồn với mọi thumbnail
 * của dải), ô rỗng là một mảng để đọc được «chỗ này còn trống» ngay ở khổ 40px.
 */

/**
 * `doc` truyền từ nhánh gọi (prototype/bài kiểm truyền prop, không dựng store), nhưng bản SỐNG
 * trong store thắng khi có: người dùng kéo ảnh vào ô trong lúc panel lưới đang mở thì ô thumbnail
 * phải đổi theo NGAY, không chờ App bơm lại prop — cùng lẽ «đọc thẳng store làm lưới đỡ» với
 * `storeCurrent` của chính Filmstrip.
 */
function CollageThumb({
  photoId,
  doc,
  boxW = THUMB_W,
  boxH = THUMB_H,
}: {
  photoId: string;
  doc: CollageDoc;
  boxW?: number;
  boxH?: number;
}) {
  const liveDoc = useStore((s) => s.photos[photoId]?.collage ?? null);
  const d = liveDoc ?? doc;
  /* Cả kho `photos` chứ không từng ảnh: các ô trỏ đi đâu là chuyện của doc, một selector cho mỗi
     ô là số hook đổi theo số ô — React cấm. Giá của nó: thumbnail render lại theo mỗi lần kho đổi
     (một lượt /preview về chẳng hạn) — chấp nhận, mỗi lượt chỉ là vài <img> tí hon; số collage
     trong một phiên đếm trên đầu ngón tay. */
  const photos = useStore((s) => s.photos);

  /* Canvas đặt vừa ô theo tỉ lệ THẬT — cùng luật «trang phải ra hình trang» với CanvasThumb:
     collage vuông, dọc, banner ngang phải nhìn ra khác nhau ngay ở khổ thumbnail. */
  const ratio = d.w > 0 && d.h > 0 ? d.w / d.h : boxW / boxH;
  const w = Math.min(boxW, boxH * ratio);
  const h = Math.min(boxH, boxW / ratio);

  return (
    <span
      className="relative block overflow-hidden rounded-nub shadow-flat"
      style={{ width: w, height: h, ...collageBackgroundStyle(d.background) }}
    >
      {d.cells.map((cell, i) => {
        /* `cellRect` ăn thẳng khổ thumbnail: rect chuẩn hoá 0..1 nên thu khung là bố cục tự thu
           theo, gutter cũng tự co (nó tính theo % cạnh ngắn của CHÍNH khung này). */
        const rect = cellRect(cell, w, h, d.gutter);
        const tile = d.tiles[i];
        /* `tilePhoto` là CỬA DUY NHẤT đọc ảnh của ô (hợp đồng trong lib/collage): ô rỗng VÀ ô
           trỏ vào ảnh đã bị xoá khỏi thư viện (khoá chết) đều trả null — cùng một ô trống, không
           nổ, không ảnh vỡ. */
        const cellPhoto = tile ? tilePhoto(tile, photos) : null;
        /* Gutter phải đi VÀO hình cắt cho các ô nhát xiên — cùng hợp đồng và cùng phép đổi đơn
           vị với `CollageCanvas` (xem chú thích ở đó): `d.gutter` là % cạnh ngắn của khung, còn
           `clip-path` đo theo % chiều cao Ô. Thiếu bước này thì bố cục chéo trên thumbnail liền
           một khối trong khi khung xem có khe — hai bộ mặt cho một tài liệu. */
        const gutterPx = (Math.min(w, h) * d.gutter) / 100;
        const clip = shapeClipPath(cell.shape, rect.h > 0 ? (gutterPx / rect.h) * 100 : 0);
        /* `doc.radius` là % cạnh ngắn của Ô (hợp đồng của doc) — nhân ở khổ thumbnail thì bo góc
           co đúng tỉ lệ với khung xem, không phải một hằng px trông to tướng trên ô 12px. */
        const radius = (Math.min(rect.w, rect.h) * d.radius) / 100;
        return (
          <span
            key={i}
            className="absolute block overflow-hidden"
            style={{
              left: rect.x,
              top: rect.y,
              width: rect.w,
              height: rect.h,
              borderRadius: radius > 0 ? radius : undefined,
              clipPath: clip ?? undefined,
              /* Ô rỗng ăn ĐÚNG màu của ô rỗng trên khung xem (`EMPTY_TILE_BG`) — lớp alpha trên nền
                 collage trắng là trắng-mờ-trên-trắng: mọi ô chưa có ảnh biến mất khỏi thumbnail. */
              background: cellPhoto?.thumbUrl ? undefined : EMPTY_TILE_BG,
            }}
          >
            {cellPhoto?.thumbUrl ? (
              // `alt=""` — cả ô thumbnail đã có tên qua aria-label của nút bao ngoài.
              <img src={cellPhoto.thumbUrl} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />
            ) : null}
          </span>
        );
      })}
      {/* LỚP DESIGN ĐÈ LÊN CÁC Ô — đứng SAU vòng lặp nên nó nằm trên cùng, đúng thứ tự của khung
          xem (ở đó `DesignOverlay` là lớp cuối cùng của `CollageCanvas`). Toạ độ layer là số
          chuẩn hoá theo khung, mà khung ở đây là chính tờ giấy collage `w×h` — cùng hệ với
          `drawW/drawH` mà khung xem truyền vào, nên chữ nằm ở đâu trên canvas thì nằm đúng chỗ
          ấy trên ô 40px. Bị `overflow-hidden` của thẻ bao cắt ở mép giấy: đó là đúng, ảnh xuất
          cũng cắt ở mép giấy. */}
      <DesignThumbLayer photoId={photoId} />
    </span>
  );
}

/* ================================================================================================
 * THUMBNAIL
 * ============================================================================================== */

/* ================================================================================================
 * Ô ĐÁNH DẤU CHỌN — hiện khi rê chuột, ở LẠI khi đã chọn
 *
 * Ctrl-bấm là phím tắt — nó không tự nói ra rằng nó tồn tại. Một ô vuông hiện lên dưới con trỏ thì
 * tự dạy chính nó (không thì «Xuất ảnh đang chọn»/«Xoá ảnh đang chọn» là hai hàng chết trong menu).
 *
 * NÓ LÀ SIBLING CỦA NÚT ẢNH, KHÔNG NẰM TRONG: ô ảnh ở dải thấp là một `IconButton`, ô lưới là một
 * `<button>` — nhét một nút nữa vào trong là button-lồng-button, HTML sai và bàn phím hỏng (Tab
 * không tới được nút trong, Enter kích hoạt nút ngoài). Cách duy nhất đúng là để nó nằm cạnh và
 * đè lên bằng `absolute`, y như nút thùng rác của ô lưới đã làm.
 *
 * `stopPropagation` trên pointerdown VÀ click: nút ảnh nghe `click`, nhưng vài popover trong app
 * nghe `pointerdown` pha capture để tự đóng — chặn cả hai thì bấm vào ô vuông không vừa chọn ảnh
 * vừa mở ảnh, và cũng không đóng nhầm menu đang mở.
 * ============================================================================================== */

interface SelectBoxProps {
  checked: boolean;
  onToggle: () => void;
  label: string;
  /** Ô lưới to gấp ba ô dải thấp, nên dấu tick cũng phải to theo. */
  size?: 'sm' | 'md';
}

function SelectBox({ checked, onToggle, label, size = 'sm' }: SelectBoxProps) {
  const box = size === 'md' ? 'size-5' : 'size-4';
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      title={label}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation();
        e.preventDefault();
        onToggle();
      }}
      className={cn(
        'absolute top-1 left-1 z-10 inline-flex items-center justify-center rounded-tick',
        'border transition-opacity',
        box,
        checked
          ? 'border-brand bg-brand text-on-brand opacity-100'
          : // Chưa chọn: ẩn cho tới khi rê chuột vào ô (`group-hover`) hoặc chính nó nhận tiêu
            // điểm bàn phím — một ô vuông thường trực trên MỌI tấm là một lớp nhiễu phủ cả dải
            // phim, trong khi việc chọn nhiều ảnh là việc thỉnh thoảng mới làm.
            'border-hairline bg-surface/90 text-transparent opacity-0 group-hover:opacity-100 focus-visible:opacity-100',
      )}
    >
      <Check className={size === 'md' ? 'size-3.5' : 'size-3'} strokeWidth={3} />
    </button>
  );
}

interface ThumbButtonProps {
  photo: FilmstripPhoto;
  selected: boolean;
  multiSelected: boolean;
  onSelect?: (id: string, mode: ThumbSelectMode) => void;
  onToggleSelect?: (id: string) => void;
}

/**
 * `React.memo`: một ô chỉ vẽ lại khi `photo` CỦA NÓ, cờ chọn, hay callback đổi (không memo thì mỗi
 * lượt vẽ <Filmstrip> là N ô reconcile lại). Callback từ <App>/<Filmstrip> đều ổn định
 * (useCallback), nên so nông mặc định là đủ.
 */
const ThumbButton = React.memo(function ThumbButton({ photo, selected, multiSelected, onSelect, onToggleSelect }: ThumbButtonProps) {
  /*
   * Vòng chọn vẽ bằng `outline`, KHÔNG phải `ring-*`. `shadow-flat` là một `@utility` đặt thẳng
   * `box-shadow`, còn `ring` của Tailwind cũng ghi vào `box-shadow` — hai thứ đè nhau và thứ tự
   * stylesheet quyết định ai thắng, tức là cái vòng xanh biến mất một cách ngẫu nhiên. `outline`
   * là thuộc tính khác, nên bóng và vòng cùng sống. Focus ring vẫn thắng cả hai vì rule
   * `:focus-visible` trong `index.css` nằm ngoài mọi cascade layer.
   */
  const t = useT();
  const ringed = selected
    ? 'outline-2 outline-brand'
    : multiSelected
      ? 'outline-2 outline-brand-line'
      : undefined;

  // `isBroken`, KHÔNG phải `photo.error` — xem khối "ẢNH KHÔNG CÓ MẶT LÀ ẢNH TỐT" ở đầu file.
  const broken = isBroken(photo.error);

  /* Trang trắng đứng TRƯỚC cả nhánh hỏng: một trang thiết kế không có file để mà đọc lỗi, và
     `error` của nó nếu có thì cũng là `no-face` — thứ mà cả file này đã thống nhất là không phải
     lỗi. Xem khối "Ô THUMBNAIL CỦA MỘT TRANG TRẮNG" ở trên. */
  const canvas = photo.canvas ?? null;
  /* Collage đứng TRƯỚC nhánh canvas: nó CŨNG mang `canvas` (makeCollage đặt cả hai), nên hỏi
     canvas trước là mọi collage vẽ thành trang trắng — đúng lỗi vừa sửa. */
  const collage = photo.collage ?? null;
  /* Xem ghi chú `currentName` dưới cuối file: chỉ trang trắng mới được dịch tên, tên file thì
     không bao giờ. */
  const name = canvas ? t(photo.name) : photo.name;

  /* Cờ giữ/loại (UX-11) — hai thứ nó đổi trên ô này: ảnh mờ đi khi LOẠI, và một huy hiệu ở góc
     dưới-trái. Cả hai lấy từ bảng dùng chung ở đầu file để ô lưới và khung xem nói y hệt. */
  const cull = cullOf(photo);
  const cullLabel =
    cull === 'pick' ? t('Keep') : cull === 'reject' ? t('Reject') : null;

  return (
    /* Vỏ `group` là mốc cho `group-hover` của ô đánh dấu. `shrink-0` ở vỏ chứ không ở nút: nếu để
       trên nút thì chính cái vỏ mới là thứ bị dải phim bóp lại khi có bốn trăm ảnh.

       KÉO ĐƯỢC bằng PointerEvent: ảnh THẬT kéo từ dải phim thả vào ô collage. KHÔNG dùng HTML5
       `draggable` — bản cài bật `dragDropEnabled` nên wry nuốt mọi cú kéo kể cả kéo nội bộ (xem
       «KÉO ẢNH NỘI BỘ» ở `lib/dropRouter.ts`). Chỉ ảnh thường arm cú kéo (canvas/collage không rót
       vào ô được). Đặt trên VỎ chứ không trên nút: kéo một `<button>` dễ dính tranh chấp click. */
    <div
      className="group relative shrink-0"
      data-anh-id={photo.id}
      onPointerDown={canvas ? undefined : (e) => beginPhotoDrag(photo.id, e)}
    >
      <IconButton
        aria-label={name}
        aria-selected={selected}
        role="option"
        title={
          broken
            ? t('{name} — {reason}', { name, reason: photo.error?.message ?? t('cannot be read') })
            : cullLabel
              ? `${name} — ${cullLabel}`
              : name
        }
        onClick={(event) => onSelect?.(photo.id, selectModeOf(event))}
        className={cn(
          // 40×52 bo góc chip — số của prototype. Icon trong ô rỗng để ở 20px chứ không phải 14px
          // mặc định của `sm`: một glyph 14px giữa khung 40×52 trông như một hạt bụi.
          'h-13 w-10 overflow-hidden rounded-chip shadow-flat [&>svg]:size-5',
          // Trang trắng KHÔNG lấy nền `sunken`: nền của nó là nền của chính tờ giấy (trắng, màu,
          // hay ô caro), và `CanvasThumb` vẽ tờ giấy đó vừa trong ô rồi.
          canvas ? 'bg-sunken' : broken ? 'bg-danger-tint text-danger' : 'bg-sunken text-ink-mute',
          /* Ảnh LOẠI mờ đi — đặt trên NÚT chứ không trên `<img>`: trang trắng và collage cũng
             gắn cờ được, và chúng không có thẻ `<img>` nào để mà mờ. Huy hiệu là sibling của
             nút nên nó KHÔNG mờ theo (nó phải là thứ đọc được nhất trên một ô đã mờ). */
          cullImageClass(cull),
          ringed,
        )}
      >
        {collage ? (
          <CollageThumb photoId={photo.id} doc={collage} />
        ) : canvas ? (
          <CanvasThumb photoId={photo.id} canvas={canvas} />
        ) : broken ? (
          <FileWarning />
        ) : photo.thumbUrl ? (
          /* ẢNH THƯỜNG CŨNG ĐỘI ĐƯỢC LỚP DESIGN (layer gắn theo `photoId`). Cần một hộp `relative`
             bao đúng ô ảnh làm mốc `absolute` — vì thế `<img>` chui vào một span.
             SAI SỐ ĐÃ BIẾT VÀ CHẤP NHẬN: `object-cover` cắt mép ảnh để lấp ô 40×52, còn toạ độ layer
             chuẩn hoá theo KHUNG ẢNH — layer sát mép có thể lệch vài px trên thumbnail. Ở khổ này
             mục tiêu là «biết có design và nằm khoảng đâu»; `object-contain` thì ô hở hai bên. */
          <span className="relative block h-full w-full">
            {/* `alt=""`: tên ảnh đã là `aria-label` của nút bao ngoài, đọc hai lần là nhiễu.
                `loading="lazy" decoding="async"`: ô ngoài khung nhìn không giải mã. */}
            <img src={photo.thumbUrl} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />
            <DesignThumbLayer photoId={photo.id} />
          </span>
        ) : (
          <ImageIcon />
        )}
      </IconButton>
      <CullBadge flag={cull} />
      {/* Ghi chú của khách (mục 8) — sibling của nút, cùng lý do với CullBadge: ô LOẠI mờ 40% mà
          huy hiệu mờ theo thì dấu hiệu duy nhất còn lại cũng nhoè. */}
      <GhiChuBadge photoId={photo.id} />
      {/* Gợi ý lọc ảnh (HM-AI-04) — góc trên-phải, xem `GoiYLoc.tsx`. */}
      <GoiYBadge goiY={photo.goiY} />
      {onToggleSelect ? (
        <SelectBox
          checked={multiSelected}
          onToggle={() => onToggleSelect(photo.id)}
          label={multiSelected ? t('Deselect {name}', { name }) : t('Select {name}', { name })}
        />
      ) : null}
    </div>
  );
});

/* ================================================================================================
 * SAO
 * ============================================================================================== */

interface RatingStarsProps {
  photo: FilmstripPhoto | null;
  onRate?: (id: string, rating: number) => void;
}

function RatingStars({ photo, onRate }: RatingStarsProps) {
  const t = useT();
  const rating = photo?.rating ?? 0;

  return (
    <div role="group" aria-label={t('Rating')} className="flex shrink-0 items-center">
      {[1, 2, 3, 4, 5].map((n) => {
        const on = n <= rating;
        return (
          <IconButton
            key={n}
            size="sm"
            aria-label={t(n === 1 ? 'Rate {n} star' : 'Rate {n} stars', { n })}
            aria-pressed={on}
            /* Tooltip nói LỜI + phím thật ⇧n (§7), không lặp đôi con số. */
            title={`${t(n === 1 ? 'Rate {n} star' : 'Rate {n} stars', { n })} (⇧${n})`}
            disabled={!photo}
            // Bấm lại đúng con số đang bật thì xoá về 0 — cùng hành vi với phím `1`…`5` ở §7, và
            // đó là cách duy nhất bỏ sao bằng chuột.
            onClick={() => photo && onRate?.(photo.id, rating === n ? 0 : n)}
            className={cn('size-6', on ? 'text-ink' : 'text-ink-mute')}
          >
            <Star className={on ? 'fill-current' : undefined} />
          </IconButton>
        );
      })}
    </div>
  );
}

/* ================================================================================================
 * NÚT SAO GỌN — 5 SAO SỐNG SAU MỘT NÚT
 * ==============================================================================================
 * Năm sao thường trực là 5 icon ở hàng chật nhất app cho một việc mà bàn phím làm nhanh hơn hẳn
 * (⇧1…⇧5 — §7, vẫn sống nguyên), nên sao xếp vào popover.
 *
 * NÚT KHÔNG CÂM VỀ TRẠNG THÁI: sao của tấm đang mở hiện bằng huy hiệu số trên góc nút (và icon
 * đổ đầy khi có sao) — liếc footer vẫn đọc được «tấm này 3 sao» mà không cần mở gì.
 *
 * BÊN TRONG LÀ NGUYÊN `RatingStars` — cùng component với panel lưới, cùng hành vi
 * bấm-lại-đúng-sao-về-0, cùng tooltip ⇧n. Không có bản rút gọn thứ hai để mà lệch.
 * ============================================================================================== */

function RatingMenu({ photo, onRate }: RatingStarsProps) {
  const t = useT();
  const [open, setOpen] = React.useState(false);
  const boxRef = React.useRef<HTMLDivElement>(null);
  const close = React.useCallback(() => setOpen(false), []);
  useDismiss(open, boxRef, close);

  /* Ảnh đổi thì đóng popover — cùng lẽ (và cùng dòng chú) với DeleteButton: một hộp sao đang
     mở cho «tấm này» trong khi «tấm này» đã là một tấm KHÁC là cú chấm sao nhầm ảnh. */
  const id = photo?.id ?? null;
  React.useEffect(() => setOpen(false), [id]);

  const rating = photo?.rating ?? 0;
  return (
    <div ref={boxRef} className="relative shrink-0">
      <IconButton
        size="sm"
        aria-label={t('Rating')}
        aria-expanded={open}
        title={t('Rating (⇧1–5)')}
        disabled={!photo}
        onClick={() => setOpen((v) => !v)}
        className={rating > 0 ? 'text-ink' : undefined}
      >
        <Star className={rating > 0 ? 'fill-current' : undefined} />
      </IconButton>
      <NutBadge n={rating} tone="ink" />
      {open && photo ? (
        /* `role="dialog"` không `aria-modal` — cùng khuôn FilterSortMenu ngay trên, cùng hai
           lý do (useShortcuts + luật nhường Escape của panel lưới). Bung LÊN, neo mép PHẢI:
           nút đứng ở cụm phải của footer, neo trái là hộp thò ra ngoài mép cửa sổ. */
        <div
          role="dialog"
          aria-label={t('Rating')}
          className="absolute right-0 bottom-full z-50 mb-2 rounded-card border border-hairline bg-surface p-1.5 shadow-raised"
        >
          <RatingStars photo={photo} onRate={onRate} />
        </div>
      ) : null}
    </div>
  );
}

/* ================================================================================================
 * ĐÓNG POPOVER: BẤM RA NGOÀI + ESCAPE — MỘT HOOK CHO MỌI POPOVER CỦA DẢI
 *
 * Nghe ở pha CAPTURE: nhiều control trong app `stopPropagation` ở pha bubble, nghe bubble là
 * popover kẹt mở.
 *
 * `onClose` phải là tham chiếu ổn định (`useCallback`) — nó nằm trong deps, một closure mới mỗi
 * render là gỡ/gắn listener mỗi render.
 *
 * `opts.escape = false` cho panel lưới: panel có listener Escape RIÊNG biết nhường lượt cho
 * dialog/menu đang mở bên trong nó — gắn thêm Escape của hook này là một phím sập cả chồng. Nó
 * chỉ mượn nửa bấm-ra-ngoài. Mặc định `true`.
 * ============================================================================================== */

function useDismiss(
  open: boolean,
  ref: React.RefObject<HTMLElement | null>,
  onClose: () => void,
  opts?: { escape?: boolean },
): void {
  const escape = opts?.escape ?? true;
  React.useEffect(() => {
    if (!open) return;
    const onDown = (event: PointerEvent) => {
      const node = ref.current;
      /* Menu chuột phải dải phim (HM-RT-15) đi qua portal ⇒ về DOM là «ngoài», nhưng nó mở TỪ dải
         phim: bấm một mục của nó không được đóng panel lưới người dùng đang đứng trong. */
      if (event.target instanceof Element && event.target.closest('[data-menu-dai-phim]')) return;
      if (node && event.target instanceof Node && !node.contains(event.target)) onClose();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('pointerdown', onDown, true);
    if (escape) window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('pointerdown', onDown, true);
      if (escape) window.removeEventListener('keydown', onKey, true);
    };
  }, [open, ref, onClose, escape]);
}

/* ================================================================================================
 * LỌC + SẮP XẾP
 *
 * Popover BUNG LÊN TRÊN (footer sát đáy màn hình), ghi thẳng vào `stripFilter`/`stripSort` của
 * store; danh sách bày ra do `visiblePhotoIds()` quyết — một nguồn cho dải thấp, panel lưới và
 * phím `,`/`.`.
 *
 * NÚT LỌC PHẢI TỰ KHAI ĐANG LỌC (màu brand + đếm `{visible}/{total}` bên cạnh): người dùng lọc
 * rồi quên là tưởng «app làm mất ảnh» — cùng bài học với nút lưới khuôn mặt trên header.
 *
 * DISABLED THEO THƯ VIỆN, KHÔNG THEO DANH SÁCH ĐANG BÀY: lọc ra 0 ảnh thì dải rỗng, mà nút lọc tự
 * khoá theo dải rỗng là người dùng bị NHỐT trong chính bộ lọc, không còn đường về «Tất cả ảnh».
 * ============================================================================================== */

/** Một hàng chọn kiểu radio trong popover — dấu Check giữ chỗ cả khi tắt để chữ không nhảy cột. */
function OptionRow({
  selected,
  label,
  onPick,
  role = 'menuitemradio',
}: {
  selected: boolean;
  label: string;
  onPick: () => void;
  role?: 'menuitemradio' | 'menuitemcheckbox';
}) {
  return (
    <button
      type="button"
      role={role}
      aria-checked={selected}
      onClick={onPick}
      className={cn(
        'flex w-full items-center gap-2 rounded-control px-2 py-1.5 text-left text-body-md',
        selected ? 'bg-brand-tint text-ink' : 'text-ink hover:bg-sunken',
      )}
    >
      <Check className={cn('size-3.5 shrink-0', selected ? undefined : 'invisible')} />
      <span className="truncate">{label}</span>
    </button>
  );
}

/* ================================================================================================
 * MỘT NÚT «LỌC & SẮP XẾP»
 * ==============================================================================================
 * Cả lọc lẫn sắp xếp sống sau MỘT nút phễu (thay cho 6 chip + 1 nút thường trực), với BADGE đếm
 * số tiêu chí đang bật (lọc ≠ «Tất cả» là 1, sắp ≠ mặc định là 1) — nút không bao giờ im lặng về
 * việc «danh sách đang bị biến hình». Trong popover mỗi bộ lọc có TÊN ĐẦY ĐỦ + SỐ ĐẾM thường trực:
 * ít icon hơn NHƯNG nhiều thông tin hơn khi cần.
 *
 * GIÁ PHẢI TRẢ: đổi lọc là hai cú bấm (mở + chọn). Popover KHÔNG tự đóng sau khi chọn (chỉ Escape /
 * bấm ra ngoài / bấm lại nút), nên người cull «nhảy qua lại Chưa xét ↔ Giữ» chỉ trả thêm MỘT cú mở.
 *
 * POPOVER LÀ `position:absolute` NEO `bottom-full`, KHÔNG PHẢI `fixed` — cùng lý do đã ghi ở
 * `ColorPickerPopover.tsx`: app đặt zoom giao diện bằng thuộc tính CSS `zoom` (`--ui-zoom`),
 * `getBoundingClientRect` tính zoom nhưng `window.innerHeight` thì không, nên một popover
 * `fixed` + đo toạ độ sẽ trôi đúng khi người dùng chỉnh zoom. Neo absolute vào chính footer thì
 * trình duyệt tự lo mọi hệ toạ độ. Không portal: mọi popover của dải sống trong DOM của footer để
 * `useDismiss` (pointerdown pha capture) và luật «bấm trong footer không đóng panel» giữ hiệu lực.
 *
 * `'rated'` (lọc theo sao) VẪN CÒN, đứng cuối: sao nói «tấm này đẹp cỡ nào», cờ nói «tấm này có đi
 * tiếp không» — cull không thay thế sao.
 * ============================================================================================== */

/**
 * Glyph + tên đầy đủ của từng chip. Thứ tự do `STRIP_FILTERS` (lib/types) quyết, không phải đây.
 *
 * NHẬN `t` LÀM ĐỐI SỐ để gate bắt được: `check:i18n:labels` chỉ quét `layoutCatalog.ts` +
 * `components/panels/*.tsx`, còn `check:i18n:keys` chỉ thấy `t('literal')`. Một bảng trả `key: '…'`
 * rồi để chỗ gọi làm `t(face.key)` là LỌT CẢ HAI GATE. Viết `t('…')` thẳng ở đây thì gate đọc được
 * từng khoá.
 */
function filterFace(id: StripFilter, t: (s: string) => string): { icon: React.ReactElement; label: string } {
  switch (id) {
    case 'all':
      return { icon: <Images />, label: t('All photos') };
    case 'unset':
      return { icon: <Circle />, label: t('Not judged yet') };
    case 'pick':
      return { icon: <Flag />, label: t('Keep') };
    case 'reject':
      return { icon: <FlagOff />, label: t('Reject') };
    case 'edited':
      return { icon: <SlidersHorizontal />, label: t('Edited') };
    default:
      return { icon: <Star />, label: t('Rated (1 star or more)') };
  }
}

/**
 * HUY HIỆU SỐ trên góc một nút icon — dùng cho nút Lọc (số tiêu chí đang bật) và nút Sao (số
 * sao của tấm đang mở). `aria-hidden` vì con số đã nằm trong `title`/`aria-label` của chính nút;
 * `pointer-events-none` để nó không cướp cú bấm của nút bên dưới (đúng bài học CullBadge).
 */
function NutBadge({ n, tone = 'brand' }: { n: number; tone?: 'brand' | 'ink' }): React.ReactElement | null {
  if (n <= 0) return null;
  return (
    <span
      aria-hidden
      className={cn(
        'pointer-events-none absolute -top-0.5 -right-0.5 z-10 inline-flex size-3.5 items-center justify-center',
        /* text-label-xs (10/14/500) — không cỡ chữ ngoài thang (luật: «chữ không bao giờ bị thu nhỏ để
           trông tối giản»). 14px line-height lấp đúng ô tròn 14px; 500 nằm sẵn trong token. */
        'rounded-full text-label-xs tabular-nums shadow-flat',
        tone === 'brand' ? 'bg-brand text-on-brand' : 'bg-ink text-surface',
      )}
    >
      {n}
    </span>
  );
}

function FilterSortMenu({ counts }: { counts: CullCounts }) {
  const t = useT();
  const stripFilter = useStore((s) => s.stripFilter);
  const setStripFilter = useStore((s) => s.setStripFilter);
  const stripSort = useStore((s) => s.stripSort);
  const stripSortDesc = useStore((s) => s.stripSortDesc);
  const setStripSort = useStore((s) => s.setStripSort);
  const total = useStore((s) => s.photoIds.length);
  const [open, setOpen] = React.useState(false);
  const boxRef = React.useRef<HTMLDivElement>(null);
  const close = React.useCallback(() => setOpen(false), []);
  useDismiss(open, boxRef, close);

  /* BADGE ĐẾM TIÊU CHÍ, KHÔNG ĐẾM SỐ ẢNH: «đang lọc» và «đang sắp khác mặc định» là hai lời
     biến hình danh sách, mỗi lời một điểm. Người dùng lọc rồi quên là tưởng «app làm mất ảnh»
     (bài học nút lưới khuôn mặt trên header) — nên nút này KHÔNG BAO GIỜ im: badge + màu brand
     bật lên cùng nhau, và số ảnh đang hiện/tổng đứng ngay cạnh nút (do Filmstrip vẽ). */
  const filtering = stripFilter !== 'all';
  const sorting = stripSort !== 'added' || stripSortDesc;
  const badge = (filtering ? 1 : 0) + (sorting ? 1 : 0);

  const sortOptions: { id: StripSort; label: string }[] = [
    { id: 'added', label: t('Order added') },
    { id: 'name', label: t('File name') },
    { id: 'rating', label: t('Rating') },
  ];

  return (
    <div ref={boxRef} className="relative shrink-0">
      <IconButton
        size="sm"
        aria-label={t('Filter & sort')}
        aria-expanded={open}
        /* DISABLED THEO THƯ VIỆN, KHÔNG THEO DANH SÁCH ĐANG BÀY — lọc ra 0 ảnh mà nút tự khoá theo dải
           rỗng là người dùng bị NHỐT trong chính bộ lọc, không còn đường về «Tất cả ảnh». */
        title={t('Filter & sort')}
        disabled={total === 0}
        onClick={() => setOpen((v) => !v)}
        className={badge > 0 ? 'border-brand-line bg-brand-tint text-brand' : undefined}
      >
        <Funnel />
      </IconButton>
      <NutBadge n={badge} />
      {open ? (
        /* `role="dialog"` KHÔNG `aria-modal` — cùng khuôn hộp xoá: useShortcuts chỉ nhả phím khi
           thấy modal thật, còn Escape của panel lưới thì nhường lượt cho mọi [role=dialog|menu]
           đang mở (LibraryPanel đã kiểm DOM đúng câu đó). */
        <div
          role="dialog"
          aria-label={t('Filter & sort')}
          className="absolute bottom-full left-0 z-50 mb-2 w-64 rounded-card border border-hairline bg-surface p-1.5 shadow-raised"
        >
          {/* Đầu mục caps — cùng khuôn «REMOVE FROM THE APP» của hộp xoá. */}
          <p className="px-2 pt-1 pb-1.5 text-caption tracking-caps text-ink-soft">{t('FILTER BY')}</p>
          {/* `role="radiogroup"`: sáu hàng là SÁU LỰA CHỌN LOẠI TRỪ NHAU của một trường — giữ
              nguyên vai ARIA của thanh chip cũ, gate UX-11c đếm đúng 6 radio ở đây. */}
          <div role="radiogroup" aria-label={t('Filter photos')}>
            {STRIP_FILTERS.map((id) => {
              const face = filterFace(id, t);
              const n =
                id === 'all'
                  ? counts.all
                  : id === 'unset'
                    ? counts.unset
                    : id === 'pick'
                      ? counts.pick
                      : id === 'reject'
                        ? counts.reject
                        : id === 'edited'
                          ? counts.edited
                          : counts.rated;
              const on = stripFilter === id;
              return (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  aria-label={`${face.label} — ${n}`}
                  title={`${face.label} — ${n}`}
                  /* CỐ Ý KHÔNG `close()`: người cull nhảy qua lại «Chưa xét ↔ Giữ» hàng chục
                     lần một buổi — menu sập sau mỗi cú chọn là mỗi vòng soát tốn thêm một cú
                     mở. Cùng lẽ với hàng «Đảo chiều» của menu sắp xếp cũ. */
                  onClick={() => setStripFilter(id)}
                  className={cn(
                    'flex h-8 w-full items-center gap-2.5 rounded-control px-2 text-left text-body-md',
                    'transition-colors [&>svg]:size-4 [&>svg]:shrink-0',
                    on ? 'bg-brand-tint text-brand' : 'text-ink hover:bg-sunken',
                  )}
                >
                  {face.icon}
                  <span className="min-w-0 flex-1 truncate">{face.label}</span>
                  {/* SỐ ĐẾM THƯỜNG TRỰC TRÊN MỌI HÀNG — thanh chip cũ phải giấu (chỉ chip bật
                      có số) vì thiếu chỗ; trong popover thì cột số là chính cái bảng «kho của
                      tôi đang thế nào» mà người cull cần. `ink-soft` kể cả trên hàng bật: nó
                      là dữ kiện, không phải phần của trạng thái chọn. */}
                  <span className="shrink-0 text-mono-sm tabular-nums text-ink-soft">{n}</span>
                </button>
              );
            })}
          </div>
          {/* HM-AI-04 — «Gợi ý xem lại»: nút chấm + lựa chọn lọc (chỉ hiện khi đã chấm). Engine thiếu
              cờ `goiYLoc` ⇒ không vẽ gì, popover y như cũ. */}
          <GoiYLocMuc counts={counts} />
          <Divider className="my-1.5" />
          <p className="px-2 pt-1 pb-1.5 text-caption tracking-caps text-ink-soft">{t('SORT BY')}</p>
          {/* Hàng sắp xếp — cùng OptionRow, vai menuitemradio để không lẫn vào radiogroup lọc ở trên
              (radio đếm được của UX-11c phải đúng 6). */}
          <div role="menu" aria-label={t('Sort photos')}>
            {sortOptions.map((option) => (
              <OptionRow
                key={option.id}
                selected={stripSort === option.id}
                label={option.label}
                onPick={() => setStripSort(option.id)}
              />
            ))}
            <Divider className="my-1.5" />
            {/* Hàng đảo chiều là CHECKBOX, không phải radio — và cố ý KHÔNG đóng menu: người
                dùng lật chiều để xem thử, menu biến mất mỗi lần lật là tốn thêm hai cú bấm. */}
            <OptionRow
              role="menuitemcheckbox"
              selected={stripSortDesc}
              label={t('Reverse order')}
              onPick={() => setStripSort(stripSort, !stripSortDesc)}
            />
          </div>
        </div>
      ) : null}
    </div>
  );
}

/* ================================================================================================
 * XOÁ ẢNH KHỎI APP — NÚT + BƯỚC XÁC NHẬN
 *
 * BƯỚC XÁC NHẬN LÀ BẮT BUỘC. Nó là một POPOVER bung lên ngay trên nút, không phải hộp thoại
 * `aria-modal`: hộp modal khoá luôn bàn phím tắt (`useShortcuts` nhả hết phím khi thấy
 * `[role="dialog"][aria-modal="true"]`), và xoá một tấm không đáng cả màn hình tối đi.
 *
 * CÂU XÁC NHẬN NÓI THẲNG ĐIỀU NGƯỜI DÙNG SỢ NHẤT: file gốc trên đĩa không bị đụng tới — không thì
 * họ phải TỰ ĐOÁN, và đoán sai chiều nào cũng tệ.
 *
 * TIÊU ĐIỂM VÀO NÚT «HUỶ», KHÔNG PHẢI NÚT XOÁ: `autoFocus` lên nút xoá thì «bấm thùng rác + Enter»
 * xoá sạch ảnh không cần nhắm chuột — xác nhận sâu đúng một phím là không còn là xác nhận. Mặc
 * định là đường AN TOÀN; muốn xoá phải chủ động Tab sang hoặc nhắm chuột. Escape và bấm ra ngoài
 * vẫn huỷ — BA đường thoát, đúng một đường xoá.
 * ============================================================================================== */

/**
 * MỘT HÀNG LỰA CHỌN trong hộp xoá — icon · nhãn · số đếm.
 *
 * KHÔNG ĐỎ THƯỜNG TRỰC: đỏ trong ngôn ngữ của app là màu TRẠNG THÁI (hover một hành động phá huỷ,
 * một lỗi thật), không phải màu trang trí — ba hàng đỏ đứng yên là ba tiếng còi. Hàng nghỉ ăn mặc
 * như mọi hàng menu khác (chữ `ink`, icon `ink-soft` — nhịp OptionRow của FilterSortMenu); chỉ khi
 * con trỏ (hoặc tiêu điểm bàn phím) đặt lên MỘT hàng thì hàng đó mới đỏ trọn bộ — nền tint, chữ,
 * icon.
 *
 * `h-8` (32px) thẳng hàng với `h-control-md` của mọi control trong app; icon 16px cùng cỡ với
 * icon của Button md — hộp này không có số đo riêng nào để mà lệch.
 */
function DangerRow({
  icon,
  label,
  count,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  count?: number;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      /* `group/danger` để icon đổi màu THEO hàng: icon là span con, `hover:` trên chính nó chỉ
         bắt khi con trỏ đè đúng 16px đó — nửa hàng đỏ nửa hàng xám là một hàng nói hai giọng. */
      className={
        'group/danger flex h-8 w-full items-center gap-2.5 rounded-control px-2 text-left ' +
        'text-body text-ink transition-colors ' +
        'hover:bg-danger-tint hover:text-danger ' +
        'focus-visible:bg-danger-tint focus-visible:text-danger'
      }
    >
      <span
        className={
          'inline-flex shrink-0 text-ink-soft transition-colors [&>svg]:size-4 ' +
          'group-hover/danger:text-danger group-focus-visible/danger:text-danger'
        }
        aria-hidden="true"
      >
        {icon}
      </span>
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {/* Số đếm mono NHẠT, canh phải: ba hàng có ba con số, và mắt so chúng theo cột chứ không
          phải đọc lại cả câu. `tabular-nums` để 9 và 40 không làm cột nhảy. Giữ `ink-soft` cả
          khi hover: con số là dữ kiện đi kèm, không phải phần của lời cảnh báo. */}
      {count !== undefined ? (
        <span className="shrink-0 text-mono-sm tabular-nums text-ink-soft">{count}</span>
      ) : null}
    </button>
  );
}

interface DeleteButtonProps {
  photo: FilmstripPhoto | null;
  onDelete?: (id: string) => void;
  /** Bỏ MỌI ảnh khỏi phiên. Số ảnh để in ra nhãn — hộp phải nói rõ sắp mất bao nhiêu. */
  onDeleteAll?: () => void;
  /** Bỏ những ảnh ĐANG CHỌN. Hàng này tự ẩn khi chưa chọn gì. */
  onDeleteSelected?: () => void;
  selectedCount: number;
  total: number;
}

function DeleteButton({
  photo,
  onDelete,
  onDeleteAll,
  onDeleteSelected,
  selectedCount,
  total,
}: DeleteButtonProps) {
  const t = useT();
  const [open, setOpen] = React.useState(false);
  const boxRef = React.useRef<HTMLDivElement>(null);

  /* Ảnh đổi (bấm sang tấm khác, hoặc tấm này vừa bị xoá) thì đóng popover. Không có dòng này,
     một hộp hỏi "xoá tấm này?" vẫn mở nguyên trong khi "tấm này" đã là một tấm KHÁC — và cú bấm
     tiếp theo xoá nhầm ảnh. */
  const id = photo?.id ?? null;
  React.useEffect(() => setOpen(false), [id]);

  /* Bấm ra ngoài, hoặc Escape — cặp listener gốc của nút này giờ sống trong `useDismiss` ở trên,
     dùng chung với hai popover lọc/sắp xếp và hộp xác nhận trong ô lưới. */
  const close = React.useCallback(() => setOpen(false), []);
  useDismiss(open, boxRef, close);

  return (
    <div ref={boxRef} className="relative shrink-0">
      <IconButton
        size="sm"
        aria-label={t('Remove photo from the app')}
        aria-expanded={open}
        title={t('Remove photo from the app')}
        disabled={!photo}
        onClick={() => setOpen((v) => !v)}
        className={cn(open ? 'text-danger' : 'text-ink-mute hover:text-danger')}
      >
        <Trash2 />
      </IconButton>

      {/* Bung LÊN (`bottom-full`) — dải phim là thứ dưới cùng màn hình, mở xuống là mở ra ngoài
          cửa sổ. `right-0` neo mép phải để hộp 288px không thò ra khỏi mép app.

          HAI ĐƯỜNG XOÁ, MỘT HỘP: tấm đang mở, hoặc cả lô. Hai nút RỜI NHAU, mỗi nút mang sẵn hậu quả
          trong nhãn («Xoá 40 ảnh») — không phải một nút Xoá cộng ô đánh dấu «áp dụng cho tất cả»
          (bấm nhầm ô thì nhãn nút vẫn nói y hệt lúc nó chỉ xoá một tấm). */}
      {open && photo ? (
        <div
          role="dialog"
          aria-label={t('Remove photos from the app')}
          className="absolute right-0 bottom-full z-50 mb-2 w-64 rounded-card border border-hairline bg-surface p-1.5 shadow-raised"
        >
          {/* TIÊU ĐỀ caps nhỏ — cùng khuôn mọi đầu mục caps của app (OUTPUT FOLDER của hộp
              Xuất…): `text-caption` + `tracking-caps` (bộ đôi được phép — caps trên token
              tracking-0 thì tracking-caps là modifier DUY NHẤT hợp lệ, xem index.css), màu
              `ink-soft` vì nó là nhãn của hộp chứ không phải một lựa chọn. Có nó, ba hàng dưới
              không phải tự gào «đây là vùng xoá» bằng màu đỏ nữa. */}
          <p className="px-2 pt-1 pb-1.5 text-caption tracking-caps text-ink-soft">
            {t('REMOVE FROM THE APP')}
          </p>
          {/* Ba hàng xếp theo mức PHÁ HUỶ TĂNG DẦN: một tấm → lô đang chọn → cả thư viện. Thứ
              tự này là một lớp bảo vệ: hàng nguy hiểm nhất nằm xa con trỏ nhất (con trỏ vừa
              rời nút thùng rác ở dưới), và mắt đọc từ trên xuống nên nó gặp lựa chọn hẹp
              trước. */}
          <DangerRow
            icon={<Trash2 />}
            label={t('Remove “{name}”', { name: photo.name })}
            onClick={() => {
              setOpen(false);
              onDelete?.(photo.id);
            }}
          />
          {onDeleteSelected && selectedCount > 0 ? (
            <DangerRow
              icon={<CheckSquare />}
              label={t('Remove selected')}
              count={selectedCount}
              onClick={() => {
                setOpen(false);
                onDeleteSelected();
              }}
            />
          ) : null}
          {/* Ẩn khi lô chỉ một tấm: lúc đó «xoá tấm này» và «xoá hết» là cùng một việc, và hai
              hàng giống hệt nhau chỉ tổ bắt người ta đọc kỹ hơn. */}
          {onDeleteAll && total > 1 ? (
            <DangerRow
              icon={<Trash2 />}
              label={t('Remove all photos')}
              count={total}
              onClick={() => {
                setOpen(false);
                onDeleteAll();
              }}
            />
          ) : null}

          {/* Câu trấn an «file gốc còn nguyên» — đặt DƯỚI các lựa chọn (đọc trước khi thấy lựa chọn thì
              chưa biết nó trấn an cho việc gì). Không divider chắn trước nó: trong hộp 256px khoảng
              thở + đổi màu chữ đã đủ ranh giới. */}
          <p className="px-2 py-1.5 text-caption text-ink-soft">
            {t('They leave the list and their edits are discarded. The original files on disk are not touched.')}
          </p>

          {/* Tiêu điểm mặc định vào HUỶ dù nó đứng CUỐI trong DOM — vị trí là chuyện bố cục, tiêu
              điểm là chuyện an toàn (bấm nút rồi Enter theo phản xạ không được xoá gì).

              HÀNG GHOST TRỌN BỀ NGANG, chữ giữa: hàng-cuối-của-menu, cùng thứ bậc với các hàng chọn ở
              trên, đích bấm 256×32. `variant="ghost"` tự lo cặp màu nghỉ/hover — đường thoát ăn màu
              TRUNG TÍNH, tương phản với các hàng chỉ đỏ khi được trỏ vào. */}
          <Button variant="ghost" autoFocus className="w-full" onClick={() => setOpen(false)}>
            {t('Cancel')}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

/* ================================================================================================
 * PANEL LƯỚI — DẢI PHIM MỞ RỘNG THÀNH LIBRARY
 *
 * Nút mũi tên ở cụm trái bật một panel TRẢI RỘNG neo trên footer: toàn bộ danh sách đang bày
 * (CÙNG nguồn lọc/sắp `visiblePhotoIds` với dải thấp — hai cách nhìn, một danh sách) dưới dạng
 * lưới ô to, mỗi ô có sao gắn nhanh + nút xoá. Footer thấp giữ nguyên nhịp cũ hoàn toàn khi
 * panel đóng — panel là `absolute bottom-full`, không chen vào layout.
 *
 * Ô LƯỚI KHÔNG TÁI DÙNG `ThumbButton`: ThumbButton là MỘT IconButton, mà ô lưới cần sao và nút
 * xoá bấm được bên trong — button lồng button là HTML sai và bàn phím hỏng. Ô dựng bằng `div`
 * chứa các nút RỜI NHAU: (a) vùng ảnh là một button riêng, (b) hàng sao tái dùng nguyên
 * `RatingStars` (cùng hành vi bấm-lại-về-0), (c) nút Trash2 là sibling ĐÈ lên góc ảnh bằng
 * absolute — trên màn hình nó "ở trong" ô, trong DOM nó không nằm trong button nào.
 *
 * XÁC NHẬN XOÁ là một lớp phủ TRÙM Ô, không phải popover w-72 của `DeleteButton`: panel cuộn
 * (`overflow-y-auto`) cắt mọi thứ thò ra ngoài mép — một popover bung lên từ ô ở hàng ĐẦU sẽ cụt
 * đầu không bấm được. Chuỗi và luật mượn nguyên của DeleteButton: câu «file trên đĩa không bị đụng
 * tới», tiêu điểm vào HUỶ, Escape + bấm ngoài để thoát.
 *
 * ĐÓNG PANEL: bấm lại mũi tên (ChevronDown khi đang mở) và phím Escape. CHỌN ẢNH KHÔNG ĐÓNG —
 * người dùng đang duyệt chọn nhanh nhiều ảnh, panel sập sau mỗi cú bấm là mở lại n lần.
 * ============================================================================================== */

interface GridCellProps {
  photo: FilmstripPhoto;
  selected: boolean;
  multiSelected: boolean;
  onSelect?: (id: string, mode: ThumbSelectMode) => void;
  onToggleSelect?: (id: string) => void;
  onRate?: (id: string, rating: number) => void;
  onDelete: (id: string) => void;
}

function GridCell({
  photo,
  selected,
  multiSelected,
  onSelect,
  onToggleSelect,
  onRate,
  onDelete,
}: GridCellProps) {
  const t = useT();
  const canvas = photo.canvas ?? null;
  /* Collage trước canvas — cùng lý do với ThumbButton: collage cũng mang `canvas`. */
  const collage = photo.collage ?? null;
  const broken = isBroken(photo.error);
  /* Cùng luật tên với dải thấp (xem `currentName` dưới cuối file): chỉ trang trắng được dịch,
     tên FILE thì không bao giờ đi qua `t()`. */
  const name = canvas ? t(photo.name) : photo.name;

  const cull = cullOf(photo);

  const [confirmOpen, setConfirmOpen] = React.useState(false);
  const boxRef = React.useRef<HTMLDivElement>(null);
  const close = React.useCallback(() => setConfirmOpen(false), []);
  useDismiss(confirmOpen, boxRef, close);

  /* Cùng cặp outline với ThumbButton (và cùng lý do dùng outline thay ring — xem ở đó): viền
     brand cho ảnh đang mở, viền nhạt cho ảnh trong lô đa chọn — thiếu vế sau thì Ctrl-bấm trong
     lưới không để lại dấu vết gì và người dùng không biết lô của mình gồm ai. */
  const ringed = selected
    ? 'outline-2 outline-brand'
    : multiSelected
      ? 'outline-2 outline-brand-line'
      : undefined;

  return (
    /* KÉO ĐƯỢC — cùng luật và cùng đường (PointerEvent) với ThumbButton của dải thấp, xem ghi
       chú dài ở đó: chỉ ảnh thật, canvas/collage không arm cú kéo. */
    <div
      ref={boxRef}
      className="group relative flex flex-col gap-1"
      data-anh-id={photo.id}
      onPointerDown={canvas ? undefined : (e) => beginPhotoDrag(photo.id, e)}
    >
      <button
        type="button"
        aria-label={name}
        aria-pressed={selected}
        title={
          broken
            ? t('{name} — {reason}', { name, reason: photo.error?.message ?? t('cannot be read') })
            : name
        }
        onClick={(event) => onSelect?.(photo.id, selectModeOf(event))}
        className={cn(
          // 3:4 — cùng hướng dọc với ô 40×52 của dải thấp, để hai cách nhìn cắt ảnh giống nhau.
          'relative block aspect-[3/4] w-full overflow-hidden rounded-chip shadow-flat',
          canvas ? 'bg-sunken' : broken ? 'bg-danger-tint text-danger' : 'bg-sunken text-ink-mute',
          // Cùng bảng cờ với ô dải thấp (UX-11) — xem khối «CỜ GIỮ / LOẠI» đầu file.
          cullImageClass(cull),
          ringed,
        )}
      >
        {collage ? (
          /* Collage vẽ bằng CHÍNH CollageThumb của dải thấp ở khổ to hơn — cùng bộ vẽ, cùng
             hình học, hai cỡ không bao giờ lệch nhau (đúng khuôn CanvasThumb ngay dưới). */
          <span className="absolute inset-0 flex items-center justify-center">
            <CollageThumb photoId={photo.id} doc={collage} boxW={96} boxH={128} />
          </span>
        ) : canvas ? (
          /* Trang trắng vẽ bằng CHÍNH CanvasThumb của dải thấp, chỉ đổi khổ khung — cùng bộ vẽ,
             cùng luật «trang phải ra hình trang», không có bản thứ hai để mà lệch. */
          <span className="absolute inset-0 flex items-center justify-center">
            <CanvasThumb photoId={photo.id} canvas={canvas} boxW={96} boxH={128} />
          </span>
        ) : broken ? (
          <FileWarning className="absolute top-1/2 left-1/2 size-6 -translate-x-1/2 -translate-y-1/2" />
        ) : photo.thumbUrl ? (
          /* Cùng khuôn với ThumbButton của dải thấp (xem ghi chú ở đó, kể cả sai số object-cover
             đã chấp nhận): hộp `relative` bao ảnh để lớp design có mốc. Ở đây hộp co theo lưới
             (`minmax(140px,1fr)`) nên `DesignThumbLayer` TỰ ĐO — không có số px nào để truyền. */
          <span className="relative block h-full w-full">
            {/* `alt=""` cùng lẽ với ThumbButton: tên đã là aria-label của nút, đọc hai lần là nhiễu. */}
            <img src={photo.thumbUrl} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />
            <DesignThumbLayer photoId={photo.id} />
          </span>
        ) : (
          <ImageIcon className="absolute top-1/2 left-1/2 size-6 -translate-x-1/2 -translate-y-1/2" />
        )}
      </button>

      {/* Huy hiệu cờ ở GÓC DƯỚI-TRÁI (trên-trái là ô đánh dấu chọn, trên-phải là nút xoá). Mang GLYPH
          (cờ đặc / cờ gạch) nên ba trạng thái đọc được không cần màu, và là SIBLING của nút chứ không
          con — ô LOẠI mờ 40% mà huy hiệu mờ theo thì dấu hiệu duy nhất còn lại cũng nhoè. */}
      <CullBadge flag={cull} size="md" />
      <GhiChuBadge photoId={photo.id} size="md" />

      {onToggleSelect ? (
        <SelectBox
          size="md"
          checked={multiSelected}
          onToggle={() => onToggleSelect(photo.id)}
          label={multiSelected ? t('Deselect {name}', { name }) : t('Select {name}', { name })}
        />
      ) : null}

      <IconButton
        size="sm"
        aria-label={t('Remove photo from the app')}
        aria-expanded={confirmOpen}
        title={t('Remove photo from the app')}
        onClick={() => setConfirmOpen((v) => !v)}
        // `bg-surface/80`: nút ghost trần trên một tấm ảnh sáng là một glyph tàng hình.
        className={cn(
          'absolute top-1 right-1 z-10 bg-surface/80',
          confirmOpen ? 'text-danger' : 'text-ink-mute hover:text-danger',
        )}
      >
        <Trash2 />
      </IconButton>

      <span className="truncate text-caption text-ink" title={name}>
        {name}
      </span>
      {/* NGUYÊN component sao của dải thấp — cùng nhãn, cùng hành vi bấm-lại-đúng-sao-về-0. */}
      <RatingStars photo={photo} onRate={onRate} />

      {confirmOpen ? (
        <div
          role="dialog"
          aria-label={t('Remove photo from the app')}
          className="absolute inset-0 z-20 flex flex-col justify-center gap-1.5 overflow-y-auto rounded-chip border border-hairline bg-surface/95 p-2 shadow-raised"
        >
          <p className="break-words text-caption text-ink">
            {t('Remove “{name}” from the app?', { name })}
          </p>
          {/* Câu bắt buộc của quyết định #3: chỉ bỏ khỏi phiên làm việc, file trên đĩa không bị
              xoá — cùng khoá i18n với DeleteButton, một chuỗi hai chỗ hiện. */}
          <p className="text-caption text-ink-soft">
            {t('It leaves the list and its edits are discarded. The original file on disk is not touched.')}
          </p>
          <div className="flex justify-end gap-1">
            {/* Tiêu điểm vào HUỶ — cùng luật (và cùng vết sẹo) với DeleteButton, xem khối ghi
                chú «TIÊU ĐIỂM VÀO NÚT HUỶ» ở trên. */}
            <Button size="sm" variant="ghost" autoFocus onClick={close}>
              {t('Cancel')}
            </Button>
            <Button
              size="sm"
              variant="danger"
              onClick={() => {
                setConfirmOpen(false);
                onDelete(photo.id);
              }}
            >
              {t('Remove')}
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

interface LibraryPanelProps {
  photos: readonly FilmstripPhoto[];
  photoId: string | null;
  selectedIds: readonly string[];
  onSelect?: (id: string, mode: ThumbSelectMode) => void;
  onToggleSelect?: (id: string) => void;
  onRate?: (id: string, rating: number) => void;
  onDelete: (id: string) => void;
  onClose: () => void;
  /** Câu hiện khi lưới rỗng — Filmstrip đã phân biệt sẵn «chưa nạp gì» với «lọc ra rỗng». */
  emptyMessage: string;
}

function LibraryPanel({
  photos,
  photoId,
  selectedIds,
  onSelect,
  onToggleSelect,
  onRate,
  onDelete,
  onClose,
  emptyMessage,
}: LibraryPanelProps) {
  const t = useT();

  /* `selectedIds` là MẢNG: `.includes(...)` trong vòng lặp N ô là O(N²) (⌘A trên lô 2000 ảnh là bốn
     triệu phép so mỗi lượt vẽ) — nên dựng `Set` một lần, cùng khuôn `GridView.tsx` (gate MU-05). Đồng
     hồ đo hôm nay gần như không đổi (V8 so tham chiếu rẻ); đây là cắt một số hạng BẬC HAI khỏi đường
     vẽ, không phải một cú tăng tốc. */
  const selectedSet = React.useMemo(() => new Set(selectedIds), [selectedIds]);

  /* Escape đóng panel — nhưng NHƯỜNG lượt cho bất kỳ dialog/menu đang mở (hộp xác nhận xoá
     trong ô, popover lọc/sắp xếp…): các lớp đó tự nghe Escape ở cùng pha capture, và một phím
     Escape sập cả chồng là người dùng mất luôn ngữ cảnh đang đứng. Kiểm DOM tại thời điểm bấm
     thay vì nối state qua props — panel không cần biết có bao nhiêu loại popover tồn tại. */
  React.useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (document.querySelector('[role="dialog"], [role="menu"]')) return;
      onClose();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  return (
    <div
      role="region"
      aria-label={t('Photo library')}
      /* «LIQUID GLASS» — bốn lớp, mỗi lớp một việc:
           · `bg-surface/70` — surface ĐỤC 70%: đủ trong để ảnh trên khung xem loang màu lên
             panel (chính là chất «kính»), đủ đặc để chữ ink/ink-soft trên panel còn đạt tương
             phản trên cả nền sáng lẫn nền tối — token surface tự đổi theo theme nên một con số
             70% dùng được cho cả hai.
           · `backdrop-blur-2xl` — tán những gì sau lưng thành mảng màu: kính mờ chứ không phải
             kính trong; không có nó thì chữ của panel đè thẳng lên chi tiết ảnh và hết đọc nổi.
           · viền TRẮNG mờ thay `border-hairline`: kính nhận sáng ở mép (rim light) — hairline
             xám của card đặc trông như nét cắt, không phải cạnh kính. Light 15% (nền sáng nuốt
             bớt highlight nên cần đậm hơn một nấc), dark 10% — biến thể `dark:` của Tailwind
             theo media query nên KHÔNG nghe nút đổi theme của header; app ghi theme vào
             `data-theme` trên <html> (App.tsx), nên vế dark viết bằng arbitrary variant
             `[[data-theme=dark]_&]` để đổi theo đúng nút đó.
           · `shadow-raised` — panel là tầng NỔI trên viewer, cùng bậc bóng với mọi popover của
             dải; kính không miễn cho nó việc khai độ cao.
         Các Ô BÊN TRONG giữ ĐẶC (bg-sunken/ảnh/bg-surface của GridCell không đổi): kính là vỏ
         panel, còn thumbnail là DỮ LIỆU — ảnh mờ ảo là ảnh trông hỏng, và chồng hai lớp alpha
         là chữ trong ô chìm hẳn ở dark mode. */
      className={cn(
        'absolute bottom-full left-0 right-0 z-40 mb-2 max-h-popover overflow-y-auto rounded-card p-4',
        'bg-surface/70 backdrop-blur-2xl',
        'border border-white/15 [[data-theme=dark]_&]:border-white/10',
        'shadow-raised',
      )}
    >
      {photos.length === 0 ? (
        <p className="text-caption text-ink-soft">{emptyMessage}</p>
      ) : (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(140px,1fr))] gap-3">
          {photos.map((photo) => (
            <GridCell
              key={photo.id}
              photo={photo}
              selected={photo.id === photoId}
              multiSelected={selectedSet.has(photo.id)}
              onSelect={onSelect}
              onToggleSelect={onToggleSelect}
              onRate={onRate}
              onDelete={onDelete}
            />
          ))}
        </div>
      )}
    </div>
  );
}

/* ================================================================================================
 * DẢI
 * ============================================================================================== */

/**
 * Dải phim là `React.memo` (PF-02): <App> vẽ lại 60 lần/giây khi kéo thanh trượt (mỗi tick 'drag'
 * thay `photos` trong store), còn dải phim không có gì để vẽ khác trong lúc đó. Điều kiện để memo
 * có tác dụng nằm ở phía <App>: prop `photos` phải giữ tham chiếu (selector có nhớ
 * `lib/filmstripList.ts`) và mọi callback phải ổn định — xem chỗ mount trong `App.tsx`.
 */
export const Filmstrip = React.memo(function Filmstrip({
  photos = [],
  photoId = null,
  selectedIds = [],
  onSelect,
  onAddPhotos,
  onOpenFolder,
  onStartBlank,
  onCollage,
  onRate,
  onTogglePick,
  onToggleReject,
  comparing = false,
  onToggleCompare,
  onCopyEdits,
  onDeletePhoto,
}: FilmstripProps) {
  const t = useT();

  /* ẢNH ĐANG MỞ CÓ THỂ KHÔNG NẰM TRONG `photos` — prop này là danh sách ĐÃ LỌC (`visiblePhotoIds`),
     và một ảnh mở xong mới bị lọc khuất vẫn đang hiện trên khung xem. Rơi về store làm lưới đỡ để cụm
     phải (cờ / sao / so sánh / xoá) không chết đúng lúc đó; prop vẫn thắng khi có (bài kiểm và
     prototype truyền prop, không dựng store). */
  const storeCurrent = useStore((s) => (photoId ? (s.photos[photoId] ?? null) : null));
  const current = photos.find((photo) => photo.id === photoId) ?? storeCurrent ?? null;
  const empty = photos.length === 0;

  /* Xem ghi chú cùng tên trong `LibraryPanel` ở trên: `includes()` trong vòng lặp N ô là O(N²)
     mỗi lượt vẽ sau ⌘A. Một `Set` dựng lại đúng khi `selectedIds` đổi tham chiếu. */
  const selectedSet = React.useMemo(() => new Set(selectedIds), [selectedIds]);

  /* ── KÉO Ô ĐANG MỞ VÀO TẦM NHÌN ──────────────────────────────────────────────────────────────
     `,`/`.` và ← → chạy tới tấm thứ 250 thì dải phim phải cuộn theo. (Lưới ảnh ẢO HOÁ nên chữa bằng
     phép tính thuần `lib/cuonVaoTam.ts`.)

     Ở ĐÂY dùng `scrollIntoView` chứ KHÔNG tự tính: dải phim không ảo hoá nên ô luôn có mặt trong DOM,
     và bề rộng ô do CSS quyết (`w-10` + `gap-2`) — chép sang JS là bẫy «hai con số ở hai chỗ».
     Trình duyệt tự đọc layout thật, kể cả khi người dùng phóng to giao diện bằng ⇧+.

     `?.` và `block:'nearest'`: jsdom không có `scrollIntoView` (xem ghi chú cùng tên ở
     `GridView.tsx`), và `'nearest'` giữ cho cú cuộn NGANG này không kéo theo cả trang lên xuống.
     Chỉ chạy khi `photoId` ĐỔI — một lượt vẽ lại vì thumbnail vừa về không được phép giật vị trí
     cuộn tay của người dùng. */
  const dayRef = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (!photoId) return;
    const o = dayRef.current?.querySelector<HTMLElement>('[aria-selected="true"]');
    o?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }, [photoId]);

  /* Thư viện THẬT có rỗng không — khác với «danh sách bày ra rỗng» khi đang lọc. Hai trạng thái
     này mà đội chung câu «No photos yet» thì người dùng vừa lọc ra 0 ảnh sẽ đọc được lời khuyên
     "chọn một thư mục để bắt đầu" trong khi 300 tấm của họ vẫn nằm nguyên đó. */
  const totalCount = useStore((s) => s.photoIds.length);
  /* Chỉ để dòng đếm cạnh nút Lọc biết «đang lọc hay không» — selector nguyên thuỷ, không kéo
     cả object filter/sort vào một component đã memo. */
  const stripFilter = useStore((s) => s.stripFilter);
  const emptyMessage =
    totalCount === 0
      ? t('No photos yet — choose a folder to start.')
      : t('No photos match this filter — switch it back to “All photos” to see everything.');

  /* Panel lưới (việc 3) — trạng thái sống ở store cạnh các khoá UI khác, vì phím tắt hay một
     luồng sau này (đóng panel khi vào chế độ so sánh chẳng hạn) phải với tới được nó mà không
     đi vòng qua props của component này. */
  const stripExpanded = useStore((s) => s.stripExpanded);
  const setStripExpanded = useStore((s) => s.setStripExpanded);

  /* SÁU SỐ ĐẾM CỦA THANH CHIP (UX-11) — selector CÓ NHỚ dựng một lần cho riêng dải phim này
     (`useState` lazy, không dùng chung module-level: hai cây cùng một bộ nhớ là hai cây tranh
     nhau ghi `prev`). Nó trả về ĐÚNG object cũ khi sáu con số không đổi, nên `s.photos` đổi
     tham chiếu mỗi khung `/preview` cũng không kéo dải phim vẽ lại — điều kiện sống của PF-02.
     Xem `makeCullCounts` trong `store/useStore.ts`. */
  const [cullCountsSelector] = React.useState(makeCullCounts);
  const cullCounts = useStore(cullCountsSelector);

  /* Chế độ lưới (phím G) — nút ở đây là cửa CHUỘT cho đúng công tắc mà phím G bật. */
  const gridMode = useStore((s) => s.gridMode);
  const setGridMode = useStore((s) => s.setGridMode);
  const closePanel = React.useCallback(() => setStripExpanded(false), [setStripExpanded]);

  /* BẤM RA NGOÀI panel là ĐÓNG — qua `useDismiss`, nhưng ref là CẢ FOOTER chứ không riêng panel:
     nút mũi tên toggle nằm NGOÀI DOM của panel, ref hẹp thì bấm chính nút đó là pointerdown (capture)
     đóng rồi click toggle MỞ LẠI — nút «bấm không bao giờ đóng được». MỘT ref bao cả nút lẫn hộp
     (khuôn DeleteButton).

     Hệ quả cố ý: bấm vào BẤT KỲ đâu trên footer (thumbnail, sao, lọc…) không đóng panel — trùng
     khớp luật «CHỌN ẢNH KHÔNG ĐÓNG» của PANEL LƯỚI; bấm ra khung xem / rail / header là đóng.
     `escape: false` vì panel tự nghe Escape với luật nhường-dialog riêng (xem doc `useDismiss`). */
  const rootRef = React.useRef<HTMLDivElement>(null);
  useDismiss(stripExpanded, rootRef, closePanel, { escape: false });

  /* TÊN TRANG TRẮNG LÀ MỘT NHÃN, TÊN ẢNH LÀ MỘT TÊN FILE — chỉ cái đầu được dịch.
     `makeCanvas` đặt cứng `name = 'Blank Canvas'`, tức một trang mới toanh hiện chữ tiếng Anh
     giữa một giao diện tiếng Việt. Nhưng KHÔNG được đưa `photo.name` qua `t()` một cách vô tư:
     khoá tra cứu của app chính là câu tiếng Anh, nên một tấm ảnh vô tình trùng tên với một khoá
     trong từ điển sẽ bị "dịch" mất tên file — và người dùng đi tìm một file không tồn tại. Đây
     là lý do câu điều kiện hỏi `photo.canvas`, không hỏi tên. */
  const currentName = current ? (current.canvas ? t(current.name) : current.name) : null;
  /* Cờ của TẤM ĐANG MỞ — chỉ để tô hai nút cờ ở cụm phải; lô mà cú bấm nhắm tới là chuyện của
     <App> (`cullTargetIds`). Xem khối ghi chú ở hai nút đó. */
  const currentCull = cullOf(current);

  /* CỬA XOÁ. Dải phim đọc thẳng store (`removePhoto`); `onDeletePhoto` vẫn được tôn trọng nếu ai đó
     truyền vào — bài kiểm và prototype dùng đường đó. */
  const removeFromStore = useStore((s) => s.removePhoto);
  const deletePhoto = onDeletePhoto ?? removeFromStore;
  /* «Xoá hết» đi thẳng store, KHÔNG có prop đè: nó bỏ cả những ảnh dải phim đang LỌC KHUẤT,
     nên nó phải đọc kho thật chứ không đọc danh sách đang bày. Số đếm cũng vậy — `photos`
     (prop) là danh sách sau lọc, còn hộp xoá phải nói đúng số ảnh sắp mất. */
  const removeAll = useStore((s) => s.removeAllPhotos);
  const totalInApp = useStore((s) => s.photoIds.length);
  const removeSelected = useStore((s) => s.removeSelectedPhotos);
  /* Ô đánh dấu bật/tắt MỘT ảnh, không đụng ảnh đang mở — khác hẳn `onSelect` (bấm vào ô ảnh =
     MỞ tấm đó). `toggleSelected(id, true)` với `additive = true` chính là ngữ nghĩa đó, cùng
     đường mà Ctrl-bấm đã đi từ trước. */
  const toggleSelectedInStore = useStore((s) => s.toggleSelected);
  const toggleSelect = React.useCallback(
    (id: string) => toggleSelectedInStore(id, true),
    [toggleSelectedInStore],
  );
  const clearSelection = useStore((s) => s.clearSelection);
  const selectAllVisible = useStore((s) => s.selectAllVisible);
  /* Chỉ cần BIẾT CÓ bảng chép hay không — đăng ký boolean, không đăng ký cả object. */
  const hasClipboard = useStore((s) => s.editClipboard !== null);
  const pasteEdits = useStore((s) => s.pasteEdits);
  /* HM-RT-15: bảng chép mang cách dán mặc định — chip «Dán cho n» phải NÓI nó sẽ cộng hay gán. */
  const clipCong = useStore((s) => s.editClipboard?.cheDo === 'cong');
  /* Dán cộng bỏ ảnh nguồn của bảng chép (store `pasteEdits`) ⇒ con số trên chip là số ảnh THẬT
     được cộng — chuỗi, không phải object: đăng ký không kéo dải phim vẽ lại khi bảng chép đổi. */
  const nguonClip = useStore((s) => s.editClipboard?.sourceId);
  const soDan = clipCong && nguonClip && selectedIds.includes(nguonClip) ? selectedIds.length - 1 : selectedIds.length;
  const dongLoat = useStore((s) => s.chinhDongLoat);
  const setChinhDongLoat = useStore((s) => s.setChinhDongLoat);

  /* MENU CHUỘT PHẢI (HM-RT-15) — một bộ nghe ở VỎ dải phim cho cả ô dải thấp lẫn ô panel lưới:
     ô nào mang `data-anh-id` là ô ảnh. Bấm phải ra chỗ trống của dải thì để yên (không nuốt menu
     của hệ thống ở nơi không có gì để làm). */
  const [menuAnh, setMenuAnh] = React.useState<{ x: number; y: number; id: string } | null>(null);
  const dongMenuAnh = React.useCallback(() => setMenuAnh(null), []);
  const moMenuAnh = React.useCallback((e: React.MouseEvent) => {
    const o = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-anh-id]') : null;
    const id = o?.dataset.anhId;
    if (!id) return;
    e.preventDefault();
    setMenuAnh({ x: e.clientX, y: e.clientY, id });
  }, []);

  return (
    // `relative` để panel lưới có mốc neo `bottom-full` — footer là thứ dưới cùng màn hình nên
    // mọi thứ của nó chỉ có một hướng để mở: LÊN TRÊN. `rootRef` — mốc «trong/ngoài» của cú
    // dismiss panel lưới, xem khối ghi chú ở trên.
    <div
      ref={rootRef}
      onContextMenu={moMenuAnh}
      className="relative flex h-full w-full items-center gap-3 rounded-card bg-surface px-4 shadow-resting"
    >
      {menuAnh ? (
        <MenuDaiPhim
          x={menuAnh.x}
          y={menuAnh.y}
          anhId={menuAnh.id}
          anhHien={photos.map((p) => p.id)}
          onDismiss={dongMenuAnh}
          onCopyEdits={onCopyEdits}
        />
      ) : null}
      {/* --- Thêm ảnh · thư mục · lọc · sắp xếp · lưới ---------------------------------------- */}
      <div className="flex shrink-0 items-center gap-1">
        {onAddPhotos ? (
          <IconButton size="sm" aria-label={t('Add photos')} title={t('Add photos')} onClick={onAddPhotos}>
            <ImagePlus />
          </IconButton>
        ) : null}
        {/* Cùng khuôn với nút Add Photos ngay trên (sm, ghost) — xem docstring `onOpenFolder`. */}
        {onOpenFolder ? (
          <IconButton
            size="sm"
            aria-label={t('Open a photo folder')}
            title={t('Open a photo folder')}
            onClick={onOpenFolder}
          >
            <FolderOpen />
          </IconButton>
        ) : null}
        {/* «Bắt đầu từ trang trắng» — CÙNG menu với nút ở header và ở màn khởi động. Đứng cuối cụm
            ĐƯA-TÀI-LIỆU-VÀO. `placement="up"` vì footer là thứ dưới cùng màn hình. */}
        {onStartBlank ? (
          <StartPopover variant="icon" tone="footer" placement="up" onBlankCanvas={onStartBlank} onCollage={onCollage} />
        ) : null}
        <FilterSortMenu counts={cullCounts} />
        {/* ĐẾM ẢNH — dữ liệu nói bằng chữ. Bình thường là tổng kho; đang lọc thì thành «đang hiện/tổng».
            `tabular-nums` để 12/300 không làm hàng nhảy. */}
        {totalCount > 0 ? (
          <span
            className="shrink-0 text-caption tabular-nums text-ink-soft"
            title={t('Showing {visible} of {total} photos', { visible: photos.length, total: totalCount })}
          >
            {stripFilter !== 'all' ? `${photos.length}/${totalCount}` : totalCount}
          </span>
        ) : null}
        {/* LƯỚI ↔ MỘT ẢNH (phím G) — KHÁC nút mũi tên ngay dưới: cái này THAY khung xem (cặp
            Grid/Loupe của Lightroom), cái kia mở một panel kính phủ TẠM lên khung xem để liếc rồi
            đóng. Hai nút cạnh nhau vì chúng trả lời cùng một nhu cầu «xem nhiều ảnh một lúc». */}
        <IconButton
          size="sm"
          aria-label={gridMode ? t('Back to the single photo view') : t('Show photos as a grid')}
          aria-pressed={gridMode}
          title={gridMode ? t('Back to the single photo view (G)') : t('Show photos as a grid (G)')}
          disabled={totalCount === 0}
          onClick={() => setGridMode(!gridMode)}
          className={gridMode ? 'border-brand-line bg-brand-tint text-brand' : undefined}
        >
          <LayoutGrid />
        </IconButton>
        {/* Nút mở panel lưới. Disabled theo THƯ VIỆN (như hai nút lọc/sắp): thư viện rỗng thì
            lưới không có gì để bày, nhưng lọc-ra-rỗng thì panel vẫn phải mở được — nó là chỗ
            đọc câu «không ảnh nào khớp bộ lọc». */}
        <IconButton
          size="sm"
          aria-label={stripExpanded ? t('Collapse the photo grid') : t('Expand the filmstrip into a photo grid')}
          aria-pressed={stripExpanded}
          title={stripExpanded ? t('Collapse the photo grid') : t('Expand the filmstrip into a photo grid')}
          disabled={totalCount === 0}
          onClick={() => setStripExpanded(!stripExpanded)}
          className={stripExpanded ? 'border-brand-line bg-brand-tint text-brand' : undefined}
        >
          {stripExpanded ? <ChevronDown /> : <ChevronUp />}
        </IconButton>
      </div>

      <Divider orientation="vertical" />

      {/* --- Thumbnail ------------------------------------------------------------------------
          Cuộn NGANG bên trong ô của nó. `min-w-0` là thứ giữ cho bốn trăm ảnh không đẩy tên file
          và cụm sao ra khỏi màn hình — không có nó, một flex item không co nhỏ hơn nội dung. */}
      {empty ? (
        <span className="text-caption text-ink-soft">{emptyMessage}</span>
      ) : (
        <div
          ref={dayRef}
          role="listbox"
          aria-label={t('Photos')}
          aria-orientation="horizontal"
          className="flex min-w-0 items-center gap-2 overflow-x-auto py-1"
        >
          {photos.map((photo) => (
            <ThumbButton
              key={photo.id}
              photo={photo}
              selected={photo.id === photoId}
              multiSelected={selectedSet.has(photo.id)}
              onSelect={onSelect}
              onToggleSelect={toggleSelect}
            />
          ))}
        </div>
      )}

      {/* --- Tên file + số đo ------------------------------------------------------------------
          Tên file ở `text-body-md` (13/500) vì nó là thứ người dùng quét mắt tìm; số đo ở
          `text-caption` màu `ink-soft`.

          CHIỀU RỘNG CỐ ĐỊNH 208px, `shrink-0`. Để nó co theo nội dung thì bốn mươi thumbnail sẽ
          bóp dòng số đo xuống còn "5464 × 81…" — và dòng đó là thứ duy nhất trả lời "tôi có đang
          sửa đúng file không". Thumbnail cuộn được, dòng số đo thì không, nên chỗ chật phải nhường
          về phía cuộn được. 208px vừa đủ cho "5464 × 8192 · 44.8 MP · 12.0 MB". */}
      {/* Dải rỗng thì không có gì để đặt tên — hai gạch ngang xếp chồng cạnh câu "No photos yet"
          chỉ là hai ô trống trông như lỗi render. NHƯNG `current` thắng `empty`: bộ lọc có thể
          vét rỗng danh sách bày ra trong khi một ảnh (bị lọc khuất) vẫn mở trên khung xem — tên
          và số đo của nó là thứ người dùng đang cần đọc, không phải thứ vừa bị lọc mất. */}
      {empty && !current ? null : (
        <div className="flex w-52 shrink-0 flex-col">
          <span className="truncate text-body-md text-ink" title={currentName ?? undefined}>
            {currentName ?? '—'}
          </span>
          <span className="truncate text-caption text-ink-soft">{formatMeta(current)}</span>
        </div>
      )}

      <div className="flex-1" />

      {/* --- CHIP «ĐANG CHỌN N» -------------------------------------------------------------
          Ô đánh dấu chỉ hiện khi rê chuột; chip này là chỗ đọc lô đang chọn từ xa, VÀ là đường
          thoát: bấm vào là bỏ chọn hết. Nó cũng giải thích vì sao hộp Xuất mở ra nhắm sẵn «đang
          chọn». */}
      {/* «CHỌN TẤT CẢ n»: hiện khi còn ảnh đang hiện chưa được chọn — cùng tập với ⌘A
          (`selectAllVisible`), tức theo bộ lọc/sắp xếp đang bày, không phải `photoIds` thô. */}
      {photos.length > 1 && selectedIds.length < photos.length ? (
        <button
          type="button"
          onClick={selectAllVisible}
          title={t('Select all visible photos (⌘A)')}
          className={
            'flex shrink-0 items-center gap-1 rounded-chip px-2 py-0.5 text-caption text-ink-soft ' +
            'transition-colors hover:bg-sunken hover:text-ink'
          }
        >
          {/* KHÔNG icon: «Chọn tất cả 300» là một CÂU tự đứng được. Chip «{n} đang chọn» ngay cạnh
              GIỮ icon: nó là chip TRẠNG THÁI, ô tick là chính cái nó báo. */}
          <span className="tabular-nums">{t('Select all {n}', { n: photos.length })}</span>
        </button>
      ) : null}
      {/* CHIP «CHỈNH CÙNG LÚC» — chế độ đổi nghĩa của MỌI thanh trượt, nên phải nhìn thấy suốt lúc
          bật. Nó THAY chip «{n} đang chọn» chứ không đứng cạnh (chip riêng ép dải ảnh về 0 ở cửa sổ
          1440 px). Bấm là TẮT chế độ (không bỏ chọn). Con số = ảnh đang mở + ảnh đang chọn — đúng
          tập `setParam` sẽ lan sang. */}
      {dongLoat ? (
        <button
          type="button"
          data-chip-dong-loat=""
          onClick={() => setChinhDongLoat(false)}
          title={t('Every slider you release on the open photo is added to the selected photos too. Click to stop.')}
          className={
            'flex shrink-0 items-center gap-1 rounded-chip border border-brand-line bg-brand-tint ' +
            'px-2 py-0.5 text-caption text-brand transition-colors hover:bg-brand-tint/70'
          }
        >
          <Layers className="size-3" />
          <span className="tabular-nums">
            {t('Editing {n} together', { n: nhomDongLoat(selectedIds, photoId ?? null).length })}
          </span>
        </button>
      ) : selectedIds.length > 0 ? (
        <button
          type="button"
          onClick={clearSelection}
          title={t('Clear selection')}
          className={
            'flex shrink-0 items-center gap-1 rounded-chip border border-brand-line bg-brand-tint ' +
            'px-2 py-0.5 text-caption text-brand transition-colors hover:bg-brand-tint/70'
          }
        >
          <CheckSquare className="size-3" />
          <span className="tabular-nums">{t('{n} selected', { n: selectedIds.length })}</span>
        </button>
      ) : null}

      {/* --- Chép / dán chỉnh sửa (RT-09) ------------------------------------------------------ */}
      {onCopyEdits ? (
        <IconButton
          size="sm"
          aria-label={t('Copy edits')}
          title={t('Copy edits… (⌘⇧C)')}
          disabled={!current}
          onClick={onCopyEdits}
        >
          <ClipboardCopy />
        </IconButton>
      ) : null}
      {onCopyEdits && hasClipboard && soDan > 0 ? (
        <button
          type="button"
          onClick={() => pasteEdits()}
          title={
            clipCong
              ? t('Add the copied edits on top of the selected photos — each keeps its own edits (⌘⇧V)')
              : t('Paste copied edits onto the selected photos (⌘⇧V)')
          }
          className={
            'flex shrink-0 items-center gap-1 rounded-chip border border-brand-line bg-brand-tint ' +
            'px-2 py-0.5 text-caption text-brand transition-colors hover:bg-brand-tint/70'
          }
        >
          {clipCong ? <Plus className="size-3" /> : <ClipboardPaste className="size-3" />}
          <span className="tabular-nums">
            {clipCong ? t('Add to {n}', { n: soDan }) : t('Paste to {n}', { n: soDan })}
          </span>
        </button>
      ) : null}
      {/* «ĐỒNG BỘ CẢ LÔ» — dán bảng chép lên MỌI ảnh đang hiện theo bộ lọc, không cần chọn trước.
          Hiện khi bảng chép có gì và dải đang bày ≥ 2 ảnh. `photos` là danh sách ĐÃ LỌC, cùng nguồn
          `visiblePhotoIds` với store — số trên nút và số ảnh được dán không thể lệch. Tooltip nói
          thẳng: chép y hệt bộ số, KHÔNG tự khớp tông da.
          LUÔN GÁN: «đồng bộ» nghĩa là mọi ảnh CÙNG bộ số, nên không đi theo cách dán «cộng» của bảng
          chép (ảnh nguồn cũng đang hiện sẽ bị cộng lần hai). Cộng cho cả lô là mục riêng ở menu
          chuột phải dải phim. */}
      {onCopyEdits && hasClipboard && photos.length > 1 ? (
        <button
          type="button"
          data-dong-bo-lo=""
          onClick={() => pasteEdits('visible', 'gan')}
          title={t(
            'Copy the exact slider values onto every photo shown on the filmstrip — photos shot under different lighting will still look different.',
          )}
          className={
            'flex shrink-0 items-center gap-1 rounded-chip border border-brand-line bg-brand-tint ' +
            'px-2 py-0.5 text-caption text-brand transition-colors hover:bg-brand-tint/70'
          }
        >
          <Images className="size-3" />
          <span className="tabular-nums">{t('Sync all {n}', { n: photos.length })}</span>
        </button>
      ) : null}

      {/* --- Cờ GIỮ / LOẠI · sao ----------------------------------------------------------------
          HAI Ô TRONG MỘT SEGMENTED CONTROL, không phải một nút ba trạng thái xoay vòng (bấm hai lần
          mới loại được, phải nhớ đang ở nấc nào). Mỗi ô một nghĩa, bấm lại ô đang bật là gỡ cờ —
          đúng ba phím P / X / U. Segmented vì đây là BA TRẠNG THÁI CỦA MỘT TRƯỜNG.

          `currentCull` đọc TẤM ĐANG MỞ để tô ô, nhưng cú bấm đi tới CẢ LÔ (`onTogglePick` /
          `onToggleReject` → `cullTargetIds()` ở <App>). Hai vế lệch nhau khi đang chọn nhiều tấm mà
          tấm đang mở không thuộc lô — chấp nhận được vì chip «{n} đang chọn» bên trái đã nói lô là
          ai, và cái tô sáng phải nói về tấm người dùng đang NHÌN. */}
      {onTogglePick || onToggleReject ? (
        <SegmentedControl<CullFlag>
          size="sm"
          aria-label={t('Keep / Reject')}
          value={currentCull}
          options={[
            ...(onTogglePick
              ? [{
                  value: 'pick' as const,
                  label: (
                    <Flag
                      className={cn(
                        'size-4',
                        currentCull === 'pick' ? 'fill-current text-brand-ink' : undefined,
                      )}
                    />
                  ),
                  'aria-label': t('Keep photo'),
                  title: t('Keep (P)'),
                  disabled: !current,
                  onClick: () => onTogglePick?.(),
                }]
              : []),
            ...(onToggleReject
              ? [{
                  value: 'reject' as const,
                  label: (
                    <FlagOff
                      className={cn('size-4', currentCull === 'reject' ? 'text-danger' : undefined)}
                    />
                  ),
                  'aria-label': t('Reject photo'),
                  title: t('Reject (X)'),
                  disabled: !current,
                  onClick: () => onToggleReject?.(),
                }]
              : []),
          ]}
        />
      ) : null}

      {/* 5 sao dọn vào popover sau MỘT nút — xem khối ghi chú «NÚT SAO GỌN». */}
      <RatingMenu photo={current} onRate={onRate} />

      <Divider orientation="vertical" />


      <IconButton
        size="sm"
        aria-label={t('Compare before / after')}
        aria-pressed={comparing}
        title={t('Compare (B)')}
        disabled={!current}
        onClick={onToggleCompare}
        className={comparing ? 'text-brand-ink' : undefined}
      >
        <Columns2 />
      </IconButton>

      {/* Vạch ngăn trước nút xoá: đây là hành động PHÁ HUỶ duy nhất trên dải, nó không được đứng
          chung cụm với cờ / sao / so sánh — bốn thứ kia bấm nhầm thì bấm lại là xong. */}
      <Divider orientation="vertical" />

      <DeleteButton
        photo={current}
        onDelete={deletePhoto}
        onDeleteAll={removeAll}
        onDeleteSelected={removeSelected}
        selectedCount={selectedIds.length}
        total={totalInApp}
      />

      {/* Panel lưới neo trên footer — mount theo điều kiện (không `hidden`): mỗi ô canvas trong
          lưới đăng ký selector của useDesignStore, một panel đóng mà vẫn đăng ký là render thừa
          theo mỗi nét vẽ. Chọn ảnh trong lưới KHÔNG đóng panel — xem khối ghi chú PANEL LƯỚI. */}
      {stripExpanded ? (
        <LibraryPanel
          photos={photos}
          photoId={photoId}
          selectedIds={selectedIds}
          onSelect={onSelect}
          onToggleSelect={toggleSelect}
          onRate={onRate}
          onDelete={deletePhoto}
          onClose={closePanel}
          emptyMessage={emptyMessage}
        />
      ) : null}
    </div>
  );
});
