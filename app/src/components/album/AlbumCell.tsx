/**
 * MỘT Ô TRÊN TRANG ALBUM — ảnh xem trước + đích kéo-thả.
 *
 * ================================================================================================
 * KHỔ XIN ENGINE TÍNH THEO Ô TRÊN MÀN HÌNH, KHÔNG THEO Ô TRÊN GIẤY
 * ================================================================================================
 * Một ô 1/4 trang 30×45 ở 300 DPI là ~1800 px thật, nhưng trên màn hình nó chỉ chiếm ~200 px.
 * Xin engine 1800 px cho một ô 200 px là trả tiền bằng giây và bằng RAM cho pixel không ai thấy —
 * và tệ hơn, engine chỉ giữ 6 phiên ảnh cùng lúc (`_SESSION_LIMIT`), nên xin khổ to cho ô bé là
 * đúng cái vách 67× mà câu 19 đã đo. Nên `cellPreviewSize()` ở đây nhận khổ HIỂN THỊ nhân
 * `devicePixelRatio`, không nhận `doc.w/h`.
 *
 * ================================================================================================
 * MỘT HÀNG ĐỢI, NỐI ĐUÔI — chép đúng lời giải của `CollageCanvas`
 * ================================================================================================
 * Sáu ô bắn sáu request song song là phiên thứ bảy đẩy phiên đầu rơi khỏi đệm engine. Ở đây cũng
 * MỘT hàng đợi module-level: ô sau chỉ đi khi ô trước đã về. Chậm nhất là N × (một lượt preview),
 * không bao giờ là N × (một lượt DỰNG LẠI phiên).
 *
 * Chưa có bản nét thì hiện `photo.thumbUrl` (ảnh gốc 160 px đã nằm sẵn trong RAM) — bố cục đọc
 * được ngay, không có ô xám nào.
 */
import React from 'react';
import { ImagePlus } from 'lucide-react';

import {
  cellPreviewSize,
  shapeClipPath,
  tileImageRect,
  type CollageTile,
  type LayoutCell,
  type PixelRect,
} from '../../lib/collage';
import { preview } from '../../lib/api';
import { useT } from '../../lib/i18n';
import { toPlainParams, type Photo } from '../../lib/types';
import { beginAlbumDrag, beginKeoAnhTrongO } from '../../lib/albumDrag';
import { cn } from '../ui/cn';

/* ══════════════════════════════════════════════════════════════════════════════════════════
   ĐỆM PREVIEW Ô — module-level, sống qua mount/unmount
   ══════════════════════════════════════════════════════════════════════════════════════════
   Rời album sang màn khác rồi quay lại là unmount/mount; đệm trong component thì mỗi lần quay
   lại là dựng lại từ đầu cả quyển — đúng cái giá mà đệm sinh ra để khỏi trả. */

/** Trần bản giữ. 64 ≈ một quyển 16 trang × 4 ô; quá trần thì bỏ bản CŨ NHẤT và revoke objectURL. */
const CACHE_MAX = 64;
const cache = new Map<string, string>();
const dangBay = new Map<string, Promise<void>>();
let hangDoi: Promise<void> = Promise.resolve();

/* ── AI CÒN CẦN KHOÁ NÀY (08/09, audit Astra P-A mục 2) ───────────────────────────────────────
   Hàng đợi nối đuôi nhau, còn ô thì đến rồi đi: lật nhanh qua 40 trang là xếp hàng preview cho
   mọi trang đã lướt qua, và trang ĐANG NHÌN phải đợi hết đám ấy. Bản cũ chỉ đặt `song = false`
   lúc unmount — nó bỏ KẾT QUẢ nhưng không rút VIỆC, nên engine vẫn dựng đủ từng tấm.
   Sổ này đếm số ô đang mount cần mỗi khoá. Việc nào tới lượt mà không còn ai cần thì bỏ qua —
   bỏ TRƯỚC khi gọi engine, tức tiết kiệm cả một lượt render chứ không chỉ một lượt vẽ.
   KHÔNG bỏ khi `cache` đã có: lúc ấy việc vốn đã là một no-op. */
const caiCan = new Map<string, number>();

function themCan(key: string): void {
  caiCan.set(key, (caiCan.get(key) ?? 0) + 1);
}

function botCan(key: string): void {
  const n = (caiCan.get(key) ?? 0) - 1;
  if (n > 0) caiCan.set(key, n);
  else caiCan.delete(key);
}

/** Số việc đã bị bỏ vì hết người cần — chỉ để gate đo, không ai vẽ nó. */
export function soViecDaBo(): number {
  return daBo;
}
let daBo = 0;

function nho(key: string, url: string): void {
  cache.set(key, url);
  if (cache.size <= CACHE_MAX) return;
  /* BỎ BẢN CŨ NHẤT **MÀ KHÔNG CÒN AI DÙNG** (08/09, audit Astra P-A mục 4).
     Bản cũ bỏ thẳng bản cũ nhất rồi `revokeObjectURL` — mà bản cũ nhất có thể đang là `src` của
     một ô ĐANG HIỆN trên màn hình: một quyển nhiều trang, cuộn qua hơn 64 ô, và ô đang nhìn hoá
     ảnh vỡ. Sổ `caiCan` đã biết ai đang cần gì, nên dùng luôn nó.
     KHÔNG CÒN AI RẢNH THÌ THÀ VƯỢT TRẦN: trần 64 là một con số tiết kiệm RAM, còn một ô ảnh vỡ
     là một lỗi người dùng nhìn thấy. Trần sẽ tự về khi những ô kia rời màn. */
  for (const cu of cache.keys()) {
    if ((caiCan.get(cu) ?? 0) > 0) continue;
    const chet = cache.get(cu);
    cache.delete(cu);
    if (chet) URL.revokeObjectURL(chet);
    return;
  }
}

function xin(photo: Photo, size: number, key: string): Promise<void> {
  const dang = dangBay.get(key);
  if (dang) return dang;
  /* Chụp params NGAY LÚC xếp hàng, không phải lúc tới lượt: khoá đệm mô tả đúng bộ params này.
     Đọc lại `photo.params` lúc tới lượt là bản về có thể của một bộ MỚI hơn nằm dưới một khoá
     CŨ — đệm nói dối mà không có gì báo. */
  const params = toPlainParams(photo.params);
  const path = photo.path;
  const viec = hangDoi.then(async () => {
    if (cache.has(key)) return;
    /* Hỏi Ở ĐÂY, lúc tới lượt — không hỏi lúc xếp hàng: cả ý nghĩa của phép này nằm ở khoảng
       thời gian giữa hai mốc ấy. */
    if ((caiCan.get(key) ?? 0) === 0) {
      daBo += 1;
      return;
    }
    try {
      const r = await preview(path, params, size);
      nho(key, URL.createObjectURL(r.blob));
    } catch {
      /* Nuốt có chủ ý: ô còn thumb đứng thay nên không trống, và ảnh được chỉnh tiếp là ra khoá
         mới rồi tự thử lại. Ném lên thì một ô hỏng làm gãy CẢ hàng đợi phía sau nó. */
    }
  });
  hangDoi = viec;                     // `viec` không bao giờ reject — đuôi hàng đợi luôn sạch
  const theo = viec.finally(() => dangBay.delete(key));
  dangBay.set(key, theo);
  return theo;
}

/** Ảnh cho một ô: bản nét nếu có, không thì thumb. Tự xin bản nét khi thiếu. */
function useAnhO(photo: Photo | null, size: number): string | null {
  const key = photo
    ? `${photo.id}|${size}|${photo.dirty ? 1 : 0}|${photo.renderRev}`
    : '';
  const [, dungLai] = React.useReducer((n: number) => n + 1, 0);

  React.useEffect(() => {
    if (!photo || !photo.path || cache.has(key)) return;
    let song = true;
    /* Ghi danh TRƯỚC khi xếp hàng: việc chỉ chạy sau ít nhất một microtask, còn effect này chạy
       đồng bộ sau commit — nên khi việc tới lượt, sổ đã có mặt ô này. */
    themCan(key);
    void xin(photo, size, key).then(() => {
      if (song) dungLai();
    });
    return () => {
      song = false;
      botCan(key);
    };
  }, [photo, size, key]);

  if (!photo) return null;
  return cache.get(key) ?? photo.thumbUrl;
}

export interface AlbumCellProps {
  trangIdx: number;
  oIdx: number;
  cell: LayoutCell;
  tile: CollageTile;
  /** Hộp ô tính bằng px HIỂN THỊ (`cellRect` trên khổ trang đã fit vào màn hình). */
  box: PixelRect;
  gutterPct: number;
  radiusPct: number;
  photo: Photo | null;
  /** Khổ FILE gốc — `tileImageRect` cần nó để đặt ảnh đúng như engine sẽ đặt. */
  srcW: number | null;
  srcH: number | null;
  dangChon: boolean;
  dangReQua: boolean;
  onChon: () => void;
  /**
   * DỜI ẢNH TRONG Ô — chỉ nối khi ô ĐANG CHỌN (xem `beginKeoAnhTrongO`). `batDau` đánh dấu lượt
   * phát đầu của cử chỉ để bên nhận gói cả cú kéo vào một bước undo.
   */
  onKeoAnh?: (c: CuChiAnhO, dxPx: number, dyPx: number, batDau: boolean) => void;
  /** LĂN CHUỘT PHÓNG ẢNH trong ô đang chọn. `buoc` là bội số nhân vào mức phóng hiện tại. */
  onPhongAnh?: (c: CuChiAnhO, buoc: number) => void;
}

/**
 * Bộ số một cử chỉ trong ô cần để tính: ô nào, hộp ô bao nhiêu px, ảnh khổ bao nhiêu.
 *
 * Gói lại thành một object thay vì bốn tham số rời vì ba trong bốn số ấy chỉ ô mới biết (hộp ô
 * và khổ file), còn người xử lý (`AlbumScreen`) thì chỉ biết ô nào — và một chữ ký sáu tham số
 * số học liền nhau là chỗ để nhầm thứ tự mà TypeScript không bắt được.
 */
export interface CuChiAnhO {
  v: { trangIdx: number; oIdx: number };
  box: PixelRect;
  srcW: number | null;
  srcH: number | null;
}

export const AlbumCell = React.memo(function AlbumCell({
  trangIdx,
  oIdx,
  cell,
  tile,
  box,
  gutterPct,
  radiusPct,
  photo,
  srcW,
  srcH,
  dangChon,
  dangReQua,
  onChon,
  onKeoAnh,
  onPhongAnh,
}: AlbumCellProps): React.ReactElement {
  /* `useT` đi qua useSyncExternalStore nên component memo hoá vẫn tự vẽ lại khi đổi ngôn ngữ —
     cùng lý do mọi aria-label khác của màn album đều qua t() (chuẩn UI tiếng Việt không trừ
     VoiceOver ra). */
  const t = useT();
  const dpr = typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1;
  /* Khổ xin engine: theo Ô TRÊN MÀN HÌNH (xem khối đầu file). `cellPreviewSize` nhận khổ khung
     nên truyền hộp ô × dpr dưới dạng một khung 1×1 — nó chỉ nhân `cell.w/h` với khung. */
  const size = cellPreviewSize({ ...cell, x: 0, y: 0, w: 1, h: 1 }, box.w * dpr, box.h * dpr);
  const url = useAnhO(photo, size);

  const img = tileImageRect(tile, box, srcW, srcH);
  /* «Chỉnh được ảnh trong ô» = ô ĐANG CHỌN, có ảnh, và đang ở khung `cover`. `contain` bị loại
     vì theo luật 03/08 nó BỎ QUA offset/zoom (thấy trọn ảnh nghĩa là canh giữa, chạm khung ở
     cạnh dài) — cho kéo trong ca đó là cho một cử chỉ không có tác dụng gì. */
  const coTheChinhAnh = dangChon && !!tile.photoId && tile.fit !== 'contain';
  const cuChi = (): CuChiAnhO => ({ v: { trangIdx, oIdx }, box, srcW, srcH });
  const clip = shapeClipPath(cell.shape, gutterPct);
  /* Bo góc tính theo cạnh NGẮN của Ô — cùng quy ước với `CollageDoc.radius` và với engine, nên
     ô trên màn hình bo đúng bằng ô trên giấy. */
  const radius = (Math.min(box.w, box.h) * radiusPct) / 100;

  return (
    <div
      data-album-cell={`${trangIdx}:${oIdx}`}
      role="button"
      tabIndex={0}
      aria-label={photo ? photo.name : t('Empty cell')}
      onClick={onChon}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onChon();
        }
      }}
      onPointerDown={(e) => {
        // Ô RỖNG không kéo được — không có gì để mang đi, và một cú kéo rỗng chỉ làm ô đích
        // trắng ra mà người dùng tưởng mình vừa dời ảnh.
        if (!tile.photoId) return;
        /* HAI CỬ CHỈ, MỘT NÚT CHUỘT — luật phân xử ở docstring `beginKeoAnhTrongO`: ô đang chọn
           thì kéo là DỜI ẢNH TRONG KHUNG, ô chưa chọn thì kéo là MANG ẢNH SANG Ô KHÁC. */
        if (coTheChinhAnh && onKeoAnh) {
          beginKeoAnhTrongO(e, (dx, dy, batDau) => onKeoAnh(cuChi(), dx, dy, batDau));
          return;
        }
        beginAlbumDrag({ kind: 'o', o: { trangIdx, oIdx }, photoId: tile.photoId }, e);
      }}
      /* LĂN = PHÓNG, chỉ trên ô đang chọn. `onWheel` của React là listener THỤ ĐỘNG nên
         `preventDefault()` trong đó không chặn được cuộn trang; chặn bằng `overscroll`/`touch-
         action` là chặn cả cuộn dải trang. Nên: chỉ nuốt khi ô đang chọn và cử chỉ thật sự đổi
         mức phóng — ngoài ca đó, bánh xe vẫn là cuộn dải trang như trước. */
      onWheel={(e) => {
        if (!coTheChinhAnh || !onPhongAnh) return;
        if (e.deltaY === 0) return;
        e.stopPropagation();
        onPhongAnh(cuChi(), Math.exp(-e.deltaY * 0.0015));
      }}
      className={cn(
        'absolute overflow-hidden bg-sunken',
        /* CON TRỎ NÓI TRƯỚC CỬ CHỈ SẼ LÀM GÌ (08/09, audit Astra §4.5).
           Cùng một cú kéo có HAI nghĩa (ô chưa chọn = mang ảnh sang ô khác · ô đang chọn = dời
           ảnh trong khung), và trước hôm nay người dùng chỉ biết được sau khi đã kéo. Con trỏ là
           chỗ rẻ nhất để nói trước, vì nó trả lời đúng lúc người ta đang phân vân — lúc rê chuột
           lên ô, chưa nhấn:
             `grab` = nhấc lên mang đi   ·   `move` = dời bên trong
           Ô rỗng giữ con trỏ mặc định: không có gì để nhấc, và một `grab` trên ô rỗng là lời hứa
           suông. Dòng chữ dưới canvas nói cùng một điều bằng chữ — hai kênh, một sự thật. */
        tile.photoId ? (dangChon ? 'cursor-move' : 'cursor-grab') : undefined,
        // LUAT-GIAO-DIEN: trạng thái là NỀN/ĐỘ NÂNG, không phải viền. Ô đang rê qua sáng lên bằng
        // một lớp phủ thương hiệu (dưới), ô đang chọn bằng ring — ring không chiếm chỗ nên bố
        // cục không nhảy một pixel khi chọn.
        dangChon && 'ring-2 ring-brand-line',
        dangReQua && 'ring-2 ring-brand',
      )}
      style={{
        left: box.x,
        top: box.y,
        width: box.w,
        height: box.h,
        borderRadius: radius || undefined,
        ...(clip ? { clipPath: clip } : {}),
      }}
    >
      {url ? (
        <img
          src={url}
          alt=""
          draggable={false}
          className="pointer-events-none absolute max-w-none select-none"
          style={{
            left: img.x,
            top: img.y,
            width: img.w,
            height: img.h,
            /* LƯỚI AN TOÀN CHỐNG BÓP ẢNH — xem docstring `tileImageRect`. Có số đo khổ file thì
               `img` đã đúng tỉ lệ và dòng này không đổi một pixel nào; CHƯA có số đo (ảnh vừa
               kéo vào, chưa kịp đọc header) thì `img` bằng hộp ô, và chính `object-fit` giữ cho
               nó cắt chứ không giãn. */
            objectFit: tile.fit === 'contain' ? 'contain' : 'cover',
          }}
        />
      ) : (
        <div className="flex h-full w-full items-center justify-center text-ink-mute">
          <ImagePlus className="h-5 w-5" aria-hidden="true" />
        </div>
      )}
      {dangReQua ? <div className="pointer-events-none absolute inset-0 bg-brand/20" /> : null}
    </div>
  );
});
