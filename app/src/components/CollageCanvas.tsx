/**
 * COLLAGE CANVAS — khung xem của MỘT tài liệu ghép ảnh (đợt 1, 03/08).
 *
 * ============================================================================================
 * VÌ SAO FILE NÀY ĐỌC STORE TRỰC TIẾP, NGƯỢC VỚI LUẬT CỦA `Viewer.tsx`
 * ============================================================================================
 * `Viewer` nhận prop vì mọi thứ nó vẽ (beforeUrl/afterUrl/viewMode/zoom) là state cột Z do vỏ
 * app nối dây. Collage thì KHÁC HẲN về hình dạng dữ liệu: một ô cần `photos[tile.photoId]` —
 * tức là cần TRA CỨU vào map ảnh chứ không phải nhận một giá trị đã chọn sẵn — và cần
 * `updateCollage` để ghi ngược khi kéo/lăn/thả. Đẩy từng ấy thứ thành prop xuyên qua `App.tsx`
 * (file đang thuộc agent khác, cấm đụng) là không thể trong đợt này; đọc store tại chỗ bằng
 * selector HẸP là đường đi được mà không phá hợp đồng của ai.
 *
 * ============================================================================================
 * ẢNH TRONG Ô: CACHE MỘT LƯỢT + HÀNG ĐỢI NỐI TIẾP — lời giải thực thi của câu 19
 * ============================================================================================
 * `collage.ts` đã quy khổ preview theo diện tích ô (`cellPreviewSize`) để không xin khổ to cho
 * ô bé. Nhưng khổ đúng mà BẮN CÙNG LÚC thì vẫn chết: engine giữ LRU 6 phiên, một collage 9 ô
 * bắn 9 request song song là phiên thứ 7 trở đi đẩy phiên đầu rơi khỏi đệm — đo được ở tài liệu
 * là 285 ms nhảy lên 19 giây, gấp 67 lần. Nên ở đây:
 *
 *   · MỘT hàng đợi module-level, request nối đuôi nhau — ô sau chỉ đi khi ô trước đã về. Chậm
 *     nhất là N × (một lượt preview), không bao giờ là N × (một lượt DỰNG LẠI phiên).
 *   · Cache theo khoá `${photoId}|${size}|${dirty}|${renderRev}` — hai trường sau đổi khi
 *     ảnh được CHỈNH (câu 5: sửa ảnh trong collage = sửa bản ảnh đơn), nên cache tự hết hạn
 *     đúng lúc ảnh đổi mà không cần ai đi báo.
 *   · Chưa về thì hiện `photo.thumbUrl` (mờ nhẹ + chấm xoay nhỏ) — thumb là ảnh GỐC 160px đã
 *     nằm sẵn trong RAM, đủ để bố cục đọc được ngay trong lúc chờ bản nét.
 *
 * Toạ độ ô/ảnh KHÔNG tính ở đây — tất cả từ `lib/collage.ts` (cellRect/tileImageRect/…): một
 * nguồn hình học, để đường xuất sau này ghép đúng từng px với thứ đang hiện.
 */
import React from 'react';
/* Portal cho KHUNG BAO + TAY NẮM của ô đang chọn: canvas cắt mọi thứ bằng `overflow-hidden`
   (bo góc phải cắt cả nền lẫn ô), nhưng khung bao của ẢNH thường TRÀN ra ngoài ô — ảnh cover
   phóng to là to hơn cả canvas. Vẽ nó bên trong cây ô là tay nắm bị xén đúng lúc cần nhất, nên
   ô «teleport» phần chrome đó ra một lớp KHÔNG cắt do CollageCanvas dựng (xem `chromeEl`). */
import { createPortal } from 'react-dom';
import { Image as ImageIcon, ImagePlus, Maximize2, Minimize2, X } from 'lucide-react';
import { useStore } from '../store/useStore';
import { landmarks, preview } from '../lib/api';
import { gopHopMat, offsetCanhMat } from '../lib/album';
import type { HopMat } from '../lib/album';
import { isCollage, toPlainParams } from '../lib/types';
import type { Photo } from '../lib/types';
import {
  cellPreviewSize,
  cellRect,
  backgroundCss,
  emptyTile,
  isSlant,
  shapeClipPath,
  shapeThumbPath,
  tileImageRect,
  tilePhoto,
} from '../lib/collage';
import type { CollageBackground, CollageDoc, CollageTile, LayoutCell, PixelRect } from '../lib/collage';
/* Lớp layer design PHỦ LÊN collage (lệnh Đại ca 03/08 chiều, mục 7) — cùng component mà nhánh
   Blank Canvas của Viewer dùng, để «qua tab Design chỉnh được layer trên collage» không phải là
   một bộ vẽ thứ hai. Xem chỗ mount trong `CollageCanvas` vì sao toạ độ là hộp canvas đã fit. */
import { DesignOverlay } from './DesignOverlay';
/* Bấm Ô RỖNG mở hộp chọn file (mục 6) — cùng cửa chọn ảnh mà mọi nút «Choose Photos» đi, nên
   desktop/browser tự rẽ đúng đường trong `pick.ts`, ở đây không phải biết gì về môi trường. */
import { pickFiles } from '../lib/pick';
import { cn } from './ui/cn';
import { useT } from '../lib/i18n';

/* Cú kéo từ dải phim vào ô nay đi bằng PointerEvent, không còn `dataTransfer` với mime riêng —
   xem khối «KÉO ẢNH NỘI BỘ» ở `lib/dropRouter.ts`. Hợp đồng với phía nguồn kéo rút về đúng một
   thuộc tính DOM: mỗi ô mang `data-collage-cell="<số thứ tự>"`, và bên kia hit-test theo nó. */
import { subscribePhotoDrag } from '../lib/dropRouter';
import { clamp } from '../lib/clamp';

/* ══════════════════════════════════════════════════════════════════════════════════════════
   CACHE PREVIEW Ô — module-level, sống qua mount/unmount
   ══════════════════════════════════════════════════════════════════════════════════════════
   Module-level chứ không phải state component: rời collage sang ảnh đơn rồi quay lại là
   unmount/mount — cache trong component thì mỗi lần quay lại là render lại TỪ ĐẦU cả 9 ô,
   đúng cái giá mà cache sinh ra để khỏi trả. */

/** Trần số bản giữ. 48 ≈ 5 collage 9 ô + dư — mỗi bản là một JPEG khổ ô (~vài trăm KB), quá
 *  trần thì bỏ bản CŨ NHẤT (Map giữ thứ tự chèn) và revoke objectURL để không rỉ RAM. */
const TILE_CACHE_MAX = 48;
const tileCache = new Map<string, string>();
/** Request đang bay theo khoá — hai ô cùng một ảnh cùng khổ (bố cục đối xứng) chỉ đi MỘT lượt. */
const tilePending = new Map<string, Promise<void>>();
/** Đuôi hàng đợi. MỌI request preview/landmarks của collage nối vào đây — xem khối đầu file vì sao. */
let tileQueue: Promise<void> = Promise.resolve();

/** Khổ đo khuôn mặt cho tự canh ô collage — cùng cỡ `KHO_DO_MAT` của Album (đủ nét, nhanh). */
const FACE_DETECT_SIZE = 768;
const FACE_CACHE_MAX = 64;
interface FaceMeasurement {
  hop: HopMat | null;
  w: number;
  h: number;
}
const faceCache = new Map<string, FaceMeasurement>();
const facePending = new Map<string, Promise<FaceMeasurement | null>>();

function rememberFace(key: string, value: FaceMeasurement): void {
  faceCache.set(key, value);
  if (faceCache.size <= FACE_CACHE_MAX) return;
  const oldest = faceCache.keys().next().value;
  if (oldest !== undefined) faceCache.delete(oldest);
}

function measureFace(photo: Photo, key: string): Promise<FaceMeasurement | null> {
  const cached = faceCache.get(key);
  if (cached) return Promise.resolve(cached);
  const inflight = facePending.get(key);
  if (inflight) return inflight;
  const params = toPlainParams(photo.params);
  const path = photo.path;
  let result: FaceMeasurement | null = null;
  const job = tileQueue.then(async () => {
    const again = faceCache.get(key);
    if (again) {
      result = again;
      return;
    }
    try {
      const res = await landmarks(path, params, FACE_DETECT_SIZE);
      const hop = gopHopMat(
        (res.faces ?? [])
          .map((f) => {
            const b = f.bbox;
            if (!Array.isArray(b) || b.length < 2) return null;
            const [a0, a1] = b;
            if (!a0 || !a1) return null;
            return {
              x0: Math.min(a0[0], a1[0]),
              y0: Math.min(a0[1], a1[1]),
              x1: Math.max(a0[0], a1[0]),
              y1: Math.max(a0[1], a1[1]),
            };
          })
          .filter((x): x is HopMat => x !== null),
      );
      result = { hop, w: res.w, h: res.h };
      rememberFace(key, result);
    } catch {
      /* Engine tạm bận / ảnh hỏng — trả null mà KHÔNG lưu vào cache để lượt sau thử lại được. */
      result = null;
    }
  });
  tileQueue = job;
  const tracked = job
    .then(() => result)
    .finally(() => {
      facePending.delete(key);
    });
  facePending.set(key, tracked);
  return tracked;
}

function rememberTile(key: string, url: string): void {
  tileCache.set(key, url);
  if (tileCache.size <= TILE_CACHE_MAX) return;
  const oldest = tileCache.keys().next().value;
  if (oldest === undefined) return;
  const dead = tileCache.get(oldest);
  tileCache.delete(oldest);
  if (dead) URL.revokeObjectURL(dead);
}

function requestTile(photo: Photo, size: number, key: string): Promise<void> {
  const inflight = tilePending.get(key);
  if (inflight) return inflight;
  /* Chụp params NGAY LÚC xếp hàng, không phải lúc đến lượt: khoá cache mô tả đúng bộ params
     này; nếu đọc lại `photo.params` lúc đến lượt thì bản về có thể là của một bộ MỚI HƠN nằm
     dưới một khoá CŨ — cache nói dối mà không có gì báo. */
  const params = toPlainParams(photo.params);
  const path = photo.path;
  const job = tileQueue.then(async () => {
    if (tileCache.has(key)) return;
    try {
      const result = await preview(path, params, size);
      rememberTile(key, URL.createObjectURL(result.blob));
    } catch {
      /* Nuốt có chủ ý: ô còn thumb đứng thay nên không trống; ảnh được chỉnh tiếp là ra khoá
         mới và tự thử lại. Ném lên thì một ô hỏng làm gãy CẢ hàng đợi phía sau nó. */
    }
  });
  tileQueue = job; // job không bao giờ reject (catch bên trong) nên đuôi hàng đợi luôn sạch
  const tracked = job.finally(() => tilePending.delete(key));
  tilePending.set(key, tracked);
  return tracked;
}

/**
 * objectURL bản preview của MỘT ô, hoặc `null` khi chưa về (người gọi rơi về thumb).
 *
 * `bump` là một reducer đếm — cache nằm ngoài React nên khi bản về phải tự gõ cửa một lần để
 * component đọc lại. Cờ `live` chặn cú gõ sau khi ô đã unmount (đổi bố cục trong lúc đang tải).
 */
function useTilePreview(photo: Photo | null, size: number): string | null {
  const [, bump] = React.useReducer((n: number) => n + 1, 0);
  /* `kind === 'canvas'` (path rỗng) không có gì cho `/preview` đọc — một Blank Canvas bị kéo
     vào ô collage thì hiện thumb/placeholder, không bắn một request chắc chắn 500. */
  const key =
    photo && photo.path && photo.kind !== 'canvas'
      ? `${photo.id}|${size}|${photo.dirty}|${photo.renderRev}`
      : null;
  React.useEffect(() => {
    if (!photo || !key || tileCache.has(key)) return;
    let live = true;
    void requestTile(photo, size, key).then(() => {
      if (live) bump();
    });
    return () => {
      live = false;
    };
    // `photo`/`size` đã nằm trọn trong `key` — key đổi là hai cái kia đã đổi.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return key ? (tileCache.get(key) ?? null) : null;
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   NỀN CANVAS
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/** Ô caro "vùng trong suốt" — đúng công thức bốn `linear-gradient` mà nhánh Blank Canvas của
 *  `Viewer` dùng (và `background.checker_plate` của engine). Chép công thức chứ không import:
 *  hàm bên đó không export và mở API của Viewer để lấy 8 dòng CSS là cái giá sai. */
const CHECKER_STYLE: React.CSSProperties = {
  backgroundColor: '#ffffff',
  backgroundImage:
    'linear-gradient(45deg,#c9c9c9 25%,transparent 25%),' +
    'linear-gradient(-45deg,#c9c9c9 25%,transparent 25%),' +
    'linear-gradient(45deg,transparent 75%,#c9c9c9 75%),' +
    'linear-gradient(-45deg,transparent 75%,#c9c9c9 75%)',
  backgroundSize: '16px 16px',
  backgroundPosition: '0 0,0 8px,8px -8px,-8px 0',
};

function collageBackgroundStyle(bg: CollageBackground): React.CSSProperties {
  const css = backgroundCss(bg);
  return css ? { background: css } : CHECKER_STYLE;
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   MÀU Ô RỖNG — LẤY TỪ CHÍNH NỀN CHẤM SAU LƯNG APP, ĐẨY ĐI MỘT BẬC
   ══════════════════════════════════════════════════════════════════════════════════════════
   Lệnh Đại ca 03/08 chiều: «muốn màu xám ĐEN tương tự tone nền chấm phía sau app nhưng khác
   một chút». Nền chấm ấy là `@utility bg-dots` trong `index.css` — `background-color:
   var(--color-canvas)` cộng một lưới chấm mờ. Nên ô rỗng không lấy một mã màu tự nghĩ ra: nó
   lấy ĐÚNG token nền đó rồi trộn một phần mực (`--color-ink`) vào, tức «cùng họ, khác một
   bậc» theo đúng nghĩa đen. Chấm thì KHÔNG chép sang: chấm là hoa văn của cái nền sau lưng
   app, vẽ lại nó trong ô là ô trông như một lỗ thủng nhìn xuyên qua tờ giấy — «khác một chút»
   nằm ở chỗ đó.

   MỘT BIỂU THỨC ĐÚNG CHO CẢ HAI CHỦ ĐỀ, vì cả hai token đều tự lật theo `data-theme`:
     · Tối:  canvas #101016 + ink #f2f4f7 → ~#2a2a33 — xám-đen, nhạt hơn nền app một bậc nên ô
             tách khỏi cả nền app lẫn tờ giấy của collage; chữ `ink` lúc này là #f2f4f7, nổi.
     · Sáng: canvas #f7f6fe + ink #101828 → ~#d5d4dd — cùng phép tính ra một xám nhạt. Chủ đề
             sáng KHÔNG được thành ô đen thui: `ink` của chủ đề sáng là #101828, đen trên đen
             là chữ mù.

   `color-mix` CHỨ KHÔNG PHẢI ALPHA (`bg-sunken/60` của bản cũ): alpha trộn với thứ NẰM DƯỚI,
   mà dưới ô là nền collage do người dùng chọn — cùng một class cho ra màu khác nhau trên mỗi
   tài liệu, và trên nền trắng mặc định nó ra đúng cái xám bệch Đại ca chê. Trộn hai token thì
   màu là màu, không phụ thuộc tờ giấy bên dưới.

   XUẤT RA NGOÀI vì ô thumbnail collage ở dải phim (`Filmstrip.CollageThumb`) phải dùng CHÍNH
   màu này: hai chỗ vẽ cùng một trạng thái «ô này còn trống» mà lệch màu thì thumbnail không
   còn là ảnh thu nhỏ của khung xem nữa. Bản cũ ở đó là `bg-surface/60` — trên nền collage
   trắng mặc định thì đó là trắng trên trắng, tức bố cục biến mất khỏi thumbnail. */
export const EMPTY_TILE_BG = 'color-mix(in oklab, var(--color-canvas) 86%, var(--color-ink) 14%)';

/* ══════════════════════════════════════════════════════════════════════════════════════════
   COMPONENT GỐC
   ══════════════════════════════════════════════════════════════════════════════════════════ */

export function CollageCanvas(): React.JSX.Element | null {
  const t = useT();

  /* Selector HẸP, mỗi hook một trường — đúng nếp "một selector cho một trường" của vỏ app. */
  const photo = useStore((s) => (s.photoId ? (s.photos[s.photoId] ?? null) : null));
  const photos = useStore((s) => s.photos);
  const activeTile = useStore((s) => s.collageActiveTile);
  const setActiveTile = useStore((s) => s.setCollageActiveTile);
  const updateCollage = useStore((s) => s.updateCollage);
  const selectPhoto = useStore((s) => s.selectPhoto);
  /* Tab Thiết kế đang mở? (mục 7) — khi đó chuột thuộc về LAYER: mọi tương tác ô (chọn/kéo/
     lăn/nút/thả) TẮT để `DesignOverlay` (pointer-events tự bật theo tab, xem file đó) nhận trọn.
     Một boolean chứ không phải cả `section`: canvas chỉ cần biết «của tôi hay của overlay»,
     đăng ký rộng hơn là render lại theo mọi lần đổi tab dù không liên quan. */
  const designMode = useStore((s) => s.section === 'design');

  /* Đo hộp chứa — cùng khuôn `useLayoutEffect` + ResizeObserver của Viewer, cùng lý do: đo ngay
     một lần TRƯỚC khung hình đầu để canvas không nhấp từ 0, vì ResizeObserver không chạy khi
     tab đang ẩn. */
  const boxRef = React.useRef<HTMLDivElement>(null);
  const [box, setBox] = React.useState({ w: 0, h: 0 });
  React.useLayoutEffect(() => {
    const node = boxRef.current;
    if (!node) return;
    setBox({ w: node.clientWidth, h: node.clientHeight });
    const observer = new ResizeObserver(([entry]) => {
      if (!entry) return;
      setBox({ w: entry.contentRect.width, h: entry.contentRect.height });
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const doc: CollageDoc | null = photo && isCollage(photo) ? (photo.collage ?? null) : null;
  const photoId = photo?.id ?? null;

  /* Lớp CHROME không-cắt cho khung bao + tay nắm (xem chú thích import `createPortal`). Cầm
     bằng state chứ không phải ref: lượt render ĐẦU phải thấy `null` rồi render lại khi node có
     mặt — ref thì đổi mà không ai render lại, portal của ô không bao giờ mở. */
  const [chromeEl, setChromeEl] = React.useState<HTMLDivElement | null>(null);

  /** Cửa ghi DUY NHẤT của cả file — mọi thao tác (thả/kéo/lăn/gỡ) đi qua đây để `updateCollage`
   *  là chỗ độc quyền đánh dirty. */
  const write = React.useCallback(
    (up: (d: CollageDoc) => CollageDoc) => {
      if (photoId) updateCollage(photoId, up);
    },
    [photoId, updateCollage],
  );

  const patchTile = React.useCallback(
    (index: number, patch: Partial<CollageTile>) => {
      write((d) => ({
        ...d,
        tiles: d.tiles.map((tile, i) => (i === index ? { ...tile, ...patch } : tile)),
      }));
    },
    [write],
  );

  /**
   * Rót một LÔ đường dẫn ảnh vào ô (mục 6 — bấm ô rỗng chọn file). Ảnh ĐẦU vào đúng ô được
   * bấm; ảnh thừa rót vào các ô RỖNG kế tiếp — «kế tiếp» theo vòng (hết đuôi thì quay về đầu),
   * vì bấm vào ô cuối mà chọn 3 ảnh thì hai tấm kia phải có chỗ, không phải rơi im lặng.
   * Mỗi ô nhận ảnh qua `emptyTile()` để offset/zoom về chuẩn — cùng luật với cú thả từ dải phim.
   */
  const fillTiles = React.useCallback(
    (start: number, paths: string[]) => {
      write((d) => {
        const tiles = d.tiles.map((t) => ({ ...t }));
        let cursor = 0;
        if (paths[cursor] !== undefined && tiles[start]) {
          tiles[start] = { ...emptyTile(), photoId: paths[cursor] };
          cursor += 1;
        }
        for (let step = 1; step < tiles.length && cursor < paths.length; step += 1) {
          const i = (start + step) % tiles.length;
          if (tiles[i].photoId === null) {
            tiles[i] = { ...emptyTile(), photoId: paths[cursor] };
            cursor += 1;
          }
        }
        return { ...d, tiles };
      });
      setActiveTile(start);
    },
    [write, setActiveTile],
  );

  /* ── TỰ CANH MẶT VÀO GIỮA Ô (câu 12) ─────────────────────────────────────────────────────
     Khi `doc.autoCenterFaces` bật, mọi ô `cover` mới có ảnh (hoặc vừa đổi bố cục / bật lại công
     tắc) đều có `autoCentered` chưa bật: đo bbox mặt qua `/landmarks` nối đuôi trên `tileQueue`
     và tính đúng `offsetCanhMat` của Album để cả preview lẫn file xuất giữ khuôn mặt không bị
     cắt cụt. Sau khi ghi, đặt `autoCentered: true` để người dùng kéo tay sẽ không bị giật lại. */
  React.useEffect(() => {
    if (!doc || !photoId || !doc.autoCenterFaces) return;
    const targets: { index: number; photo: Photo; key: string }[] = [];
    for (let i = 0; i < doc.cells.length; i += 1) {
      const tile = doc.tiles[i];
      if (!tile || tile.autoCentered || tile.fit === 'contain' || !tile.photoId) continue;
      const p = photos[tile.photoId];
      if (!p || !p.path || p.kind === 'canvas') continue;
      targets.push({ index: i, photo: p, key: `${p.id}|${p.dirty}|${p.renderRev}` });
    }
    if (!targets.length) return;
    let cancelled = false;
    void (async () => {
      for (const item of targets) {
        if (cancelled) return;
        const measured = await measureFace(item.photo, item.key);
        if (cancelled || !measured) continue;
        write((d) => {
          if (!d.autoCenterFaces) return d;
          const tile = d.tiles[item.index];
          const cell = d.cells[item.index];
          if (!tile || !cell || tile.autoCentered || tile.fit === 'contain' || tile.photoId !== item.photo.id) {
            return d;
          }
          const rawBox = cellRect(cell, d.w, d.h, d.gutter);
          const borderPx = d.border
            ? Math.min((Math.min(d.w, d.h) * d.border.width) / 100, Math.min(rawBox.w, rawBox.h) / 4)
            : 0;
          const contentBox: PixelRect = {
            x: 0,
            y: 0,
            w: Math.max(1, rawBox.w - borderPx * 2),
            h: Math.max(1, rawBox.h - borderPx * 2),
          };
          const srcW = measured.w > 0 ? measured.w : (item.photo.meta?.width ?? null);
          const srcH = measured.h > 0 ? measured.h : (item.photo.meta?.height ?? null);
          const nextOffset = measured.hop
            ? offsetCanhMat(tile, contentBox, srcW, srcH, measured.hop)
            : tile.offset;
          return {
            ...d,
            tiles: d.tiles.map((tItem, idx) =>
              idx === item.index ? { ...tItem, offset: nextOffset, autoCentered: true } : tItem,
            ),
          };
        });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [doc, photoId, photos, write]);

  if (!doc || !photoId) return null;

  /* Fit canvas vào hộp như một tấm ảnh tỉ lệ w/h — KHÔNG pan/zoom stage ở đợt này: collage tự
     lo hình học của nó, còn zoom-vào-một-ô là chuyện của chính ô (lăn chuột bên dưới). */
  const scale = box.w > 0 && box.h > 0 ? Math.min(box.w / doc.w, box.h / doc.h) : 0;
  const dispW = doc.w * scale;
  const dispH = doc.h * scale;

  return (
    <div ref={boxRef} className="relative h-full w-full">
      {scale > 0 ? (
        <div
          /* Tấm canvas nổi trên tờ giấy — cùng cặp `rounded-control shadow-raised` với khung
             ảnh thường của Viewer, để mắt đọc collage là "một tấm" chứ không phải một giao
             diện khác. `overflow-hidden` giữ bo góc cắt cả nền lẫn các ô. */
          className="absolute overflow-hidden rounded-control shadow-raised"
          style={{
            left: (box.w - dispW) / 2,
            top: (box.h - dispH) / 2,
            width: dispW,
            height: dispH,
            ...collageBackgroundStyle(doc.background),
          }}
          onPointerDown={(event) => {
            /* Bấm vào NỀN (khe hở giữa các ô) = bỏ chọn ô — cùng nghĩa với bấm ra ngoài layer
               ở tab Thiết kế. Chỉ khi target là chính nền, không phải một ô nổi lên trên.
               Ở tab Design thì thôi: chuột trên canvas là của overlay layer, không của ô. */
            if (!designMode && event.target === event.currentTarget) setActiveTile(null);
          }}
        >
          {doc.cells.map((cell, i) => {
            const tile = doc.tiles[i] ?? emptyTile();
            return (
              <CollageCell
                key={i}
                index={i}
                doc={doc}
                cell={cell}
                tile={tile}
                dispW={dispW}
                dispH={dispH}
                photo={tilePhoto(tile, photos)}
                photosById={photos}
                active={activeTile === i}
                interactive={!designMode}
                chromeEl={chromeEl}
                onActivate={setActiveTile}
                onOpenPhoto={selectPhoto}
                onPatchTile={patchTile}
                onFillTiles={fillTiles}
                t={t}
              />
            );
          })}
        </div>
      ) : null}
      {/* Lớp chrome của ô đang chọn — CÙNG hộp với canvas nhưng KHÔNG `overflow-hidden`, nằm
          trên mọi ô: khung bao/tay nắm tràn ra ngoài canvas vẫn thấy và vẫn cầm được.
          `pointer-events-none` ở lớp; từng tay nắm tự bật lại `auto`. */}
      {scale > 0 ? (
        <div
          ref={setChromeEl}
          className="pointer-events-none absolute z-30"
          style={{ left: (box.w - dispW) / 2, top: (box.h - dispH) / 2, width: dispW, height: dispH }}
        />
      ) : null}
      {/* ── LỚP DESIGN TRÊN COLLAGE (mục 7) — Y HỆT nhánh Blank Canvas của Viewer ─────────────
          Viewer nhánh ảnh/canvas mount `DesignOverlay` với hộp `(left, top, drawW, drawH)` của
          geometry; collage không đi qua geometry đó (Viewer không có bitmap để đo) nên trước
          đây overlay KHÔNG BAO GIỜ mount trên collage — layer thêm ở tab Design tồn tại trong
          store mà không có chỗ vẽ. Hộp của collage là chính tấm canvas đã fit ở trên: cùng bốn
          số left/top/width/height, nên layer đặt ở đâu trên canvas là dính đúng đó khi đổi cỡ
          cửa sổ. Overlay tự lo pointer-events theo tab (auto ở Design, none ở tab khác — xem
          DesignOverlay), nên ngoài tab Design nó chỉ là hình, chuột vẫn thuộc về các ô. */}
      {scale > 0 ? (
        <DesignOverlay
          left={(box.w - dispW) / 2}
          top={(box.h - dispH) / 2}
          drawW={dispW}
          drawH={dispH}
        />
      ) : null}
    </div>
  );
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   MỘT Ô
   ══════════════════════════════════════════════════════════════════════════════════════════ */

interface CollageCellProps {
  index: number;
  doc: CollageDoc;
  cell: LayoutCell;
  tile: CollageTile;
  /** Khổ HIỂN THỊ của canvas (đã scale) — hệ toạ độ mà `cellRect` chạy trong. */
  dispW: number;
  dispH: number;
  /** Ảnh của ô qua `tilePhoto` — `null` gộp cả hai ca: ô rỗng và khoá chết (ảnh đã bị xoá). */
  photo: Photo | null;
  photosById: Record<string, Photo | undefined>;
  active: boolean;
  /** `false` = tab Design đang mở (mục 7): ô thành hình tĩnh, mọi chuột/lăn/thả đều tắt. */
  interactive: boolean;
  /** Lớp không-cắt để portal khung bao + tay nắm — `null` một nhịp đầu, ô tự đợi. */
  chromeEl: HTMLDivElement | null;
  onActivate: (i: number | null) => void;
  onOpenPhoto: (photoId: string) => void;
  onPatchTile: (i: number, patch: Partial<CollageTile>) => void;
  /** Bấm ô rỗng chọn file xong thì rót lô đường dẫn vào ô, bắt đầu từ ô này — xem `fillTiles`. */
  onFillTiles: (start: number, paths: string[]) => void;
  t: ReturnType<typeof useT>;
}

/** Ngưỡng px phân biệt BẤM và KÉO. Dưới ngưỡng, pointerup là một cú bấm chọn ô; qua ngưỡng là
 *  bắt đầu dịch ảnh trong ô. 3px — đúng ngưỡng mà tay run tự nhiên không vượt. */
const DRAG_THRESHOLD = 3;

/** Một nấc lăn đổi zoom bao nhiêu — cùng hằng số cảm giác với wheel-zoom của Viewer (0.0022),
 *  để lăn trên ô collage và lăn trên ảnh đơn "nặng tay" như nhau. */
const ZOOM_PER_PIXEL = 0.0022;

/** Trần zoom trong ô — 4, theo đúng kẹp Đại ca đặt cho tay nắm góc (mục 1: «kẹp 1..4»). Lăn
 *  chuột dùng CHUNG trần: hai đường vào một con số mà hai trần khác nhau thì kéo góc lên 3.5
 *  xong một nấc lăn là ảnh sập về trần thấp — cùng một thao tác, hai kết quả. Sàn 1 = mức phủ
 *  ô (cover): dưới 1 là ảnh hở mép trong chính chế độ «lấp đầy», vô nghĩa. */
const ZOOM_MAX = 4;

/** Cạnh tay nắm góc (px) — 10px: đủ cho đầu ngón bắt trúng, đủ nhỏ để không che góc ảnh. */
const HANDLE = 10;

function CollageCell({
  index,
  doc,
  cell,
  tile,
  dispW,
  dispH,
  photo,
  photosById,
  active,
  interactive,
  chromeEl,
  onActivate,
  onOpenPhoto,
  onPatchTile,
  onFillTiles,
  t,
}: CollageCellProps) {
  /* ── Hình học của ô — TẤT CẢ từ lib/collage.ts, không tự tính lại ─────────────────────── */
  /* HỘP đã trừ nửa khe MỌI PHÍA — kể cả ô nhát xiên, từ 03/08 tối (xem `cellRect`): bố cục
     xiên từng là bố cục duy nhất không có lề ngoài, kéo Khe hở hết cỡ mà ảnh vẫn dính sát bốn
     mép giấy. Lề ngoài do hộp lo, khe ở đường chéo do hình cắt lo — hai tầng, hai việc. */
  const rect = cellRect(cell, dispW, dispH, doc.gutter);
  /* KHE Ở ĐƯỜNG CHUNG CỦA CẶP NHÁT XIÊN NẰM TRONG HÌNH CẮT — hợp đồng của `shapeClipPath`
     (03/08 chiều). Hai ô `slant-*` cùng phủ NGUYÊN khung nên chúng có CÙNG một hộp: `cellRect`
     đẩy cả hai hụt vào bằng nhau, mép chung không xê dịch, nên khe ở đó phải do chính đường
     cắt lùi lại. Không truyền số này vào là bố cục chéo mãi mãi liền một khối dù thanh «Khe
     hở» kéo hết cỡ — đúng lỗi Đại ca báo.

     ĐỔI ĐƠN VỊ MỘT NHỊP: `doc.gutter` là % cạnh NGẮN CỦA CANVAS (hợp đồng `CollageDoc.gutter`,
     cùng quy ước với cỡ logo tab Thiết kế), còn `clip-path` đo theo % CHIỀU CAO Ô. Ra px rồi
     chia cạnh ô là cách duy nhất để khe của ô xiên rộng đúng bằng khe giữa hai ô chữ nhật —
     truyền thẳng `doc.gutter` vào thì ô cao 40% khung nhận một khe to gấp 2.5 lần. */
  const gutterPx = (Math.min(dispW, dispH) * doc.gutter) / 100;
  const gutterCellPct = rect.h > 0 ? (gutterPx / rect.h) * 100 : 0;
  const clip = shapeClipPath(cell.shape, gutterCellPct) ?? undefined;
  /* Ô KHÔNG-CHỮ-NHẬT — cờ này quyết định ba thứ bên dưới: chuột hit-test theo hình thật, khung
     chọn/viền đứt vẽ theo hình thật, và hai nút nổi phải tự bật lại pointer-events. */
  const shaped = clip !== undefined;
  /* Đường bao ĐÚNG hình đang thấy, để vẽ khung chọn và viền đứt của ô shaped. `gap` bằng đúng
     khe mà `shapeClipPath` cắt — tam giác ở canvas KHÔNG có khe (xem hàm đó) nên phải là 0,
     truyền `gutterPx` vào là khung lệch khỏi ảnh nửa khe. */
  const shapePath = shaped
    ? shapeThumbPath(cell.shape, rect.w, rect.h, { gap: isSlant(cell.shape) ? gutterPx : 0 })
    : null;

  /* ══ LỚP NHẬN CHUỘT = LỚP ĐÃ CẮT HÌNH ═══════════════════════════════════════════════════════
     LỖI NÓ CHỮA (Đại ca báo 03/08 tối): «bấm đâu cũng trúng một ô, không chọn nổi ô kia».
     Gốc: hai ô nhát xiên (và hai tam giác của `tri-2`, và ô nền dưới `circle-spot`) có HỘP BAO
     trùng nhau nguyên khung. Chuột thì hit-test theo HỘP, nên ô vẽ SAU — nằm trên trong thứ tự
     DOM — nuốt trọn mọi cú bấm ở cả những chỗ nó đã bị cắt đi và không hề hiện ở đó.

     ĐƯỜNG ĐÃ CHỌN: `clip-path` KHÔNG chỉ cắt lúc vẽ, nó cắt luôn VÙNG NHẬN SỰ KIỆN của chính
     phần tử mang nó và của mọi con cháu (CSS Masking §clip-path: "a clip path also affects the
     region sensitive to pointer events"). Nên chỉ cần dời quyền nhận chuột từ hộp bao (thẻ gốc)
     xuống ĐÚNG lớp đang mang `clip-path`: gốc `pointer-events: none`, lớp cắt `auto`. Trình
     duyệt tự loại vùng đã cắt, không cần một dòng hình học nào ở đây.

     VÌ SAO KHÔNG TỰ TÍNH ĐIỂM-TRONG-ĐA-GIÁC: đó là bản sao THỨ BA của công thức nhát xiên (sau
     `shapeClipPath` và `_cell_mask` bên engine), và là bản sao duy nhất không có gì kiểm — lệch
     một dấu là vùng bấm không trùng vùng thấy, thứ lỗi không ai nhìn ra bằng mắt. Còn phải viết
     thêm cho tròn/thoi/tam giác nữa. `clip-path` thì hình cắt và vùng bấm CÙNG một biểu thức,
     không thể lệch.

     Sự kiện vẫn NỔI BỌT lên thẻ gốc nên toàn bộ handler ở dưới giữ nguyên chỗ cũ; `title`,
     `cursor` (thuộc tính kế thừa) và `:hover` của `group` cũng vẫn đúng vì cả ba đi theo chuỗi
     tổ tiên của phần tử được hit, không theo pointer-events của riêng nó.

     `hitRef` là để BẮT CON TRỎ (`setPointerCapture`) đúng vào lớp `auto` đó: bắt vào một phần tử
     `pointer-events: none` là đặt cược cả cú kéo vào một góc đặc tả mà hai engine không hứa
     giống nhau — mà cú kéo là thứ dùng nhiều nhất trong ô. */
  const hitRef = React.useRef<HTMLDivElement>(null);
  /* Ô này là nửa TRÊN hay nửa DƯỚI của một cặp nhát xiên — chỉ dùng để đặt lời mời của ô rỗng
     đúng nửa của nó (xem chú thích ở chỗ dùng). */
  const slantTop = cell.shape === 'slant-t' || cell.shape === 'slant-t2';
  const slantBottom = cell.shape === 'slant-b' || cell.shape === 'slant-b2';
  /* Bo góc: % cạnh ngắn CỦA Ô (hợp đồng `CollageDoc.radius`) ra px hiển thị. */
  const radiusPx = (Math.min(rect.w, rect.h) * doc.radius) / 100;
  /* Viền: cùng quy ước "% cạnh ngắn của canvas" với gutter (xem `CollageDoc.gutter`) — hai thứ
     cùng là nét trang trí quanh ô thì phải cùng một hệ đo, không thì chỉnh khổ canvas là viền
     và khe lệch nhịp nhau. Kẹp để viền không nuốt quá 1/4 ô bé nhất. */
  const borderPx = doc.border
    ? Math.min((Math.min(dispW, dispH) * doc.border.width) / 100, Math.min(rect.w, rect.h) / 4)
    : 0;

  /* Khổ THẬT của ảnh cho cover/contain. Ưu tiên số ĐO TỪ BITMAP đang hiện (onLoad) vì nó là
     khung SAU cắt/xoay; `meta` là khổ file gốc, chỉ là mức rơi về cho một nhịp đầu. Sai khổ
     nguồn thì `tileImageRect` trả nguyên hộp ô — ảnh hơi méo một nhịp, vẫn hơn ô trống. */
  const [natural, setNatural] = React.useState<{ w: number; h: number } | null>(null);
  React.useEffect(() => {
    setNatural(null); // đổi ảnh trong ô là số đo cũ hết nghĩa
  }, [tile.photoId]);
  const srcW = natural?.w ?? photo?.meta?.width ?? null;
  const srcH = natural?.h ?? photo?.meta?.height ?? null;

  /* Preview khổ-theo-ô. Khổ tính trên CANVAS THẬT (doc.w/doc.h), không phải khổ hiển thị —
     để khoá cache không đổi theo cỡ cửa sổ. */
  const previewSize = cellPreviewSize(cell, doc.w, doc.h);
  const url = useTilePreview(photo, previewSize);

  /* ── Kéo dịch ảnh trong ô ──────────────────────────────────────────────────────────────
     rAF-throttle: pointermove bắn nhanh hơn khung hình, mỗi `updateCollage` là một `set()`
     zustand kéo theo render — gom về một lần mỗi khung là đủ mượt mà store không bị dội. */
  const dragRef = React.useRef<{
    id: number;
    startX: number;
    startY: number;
    fromOffset: { x: number; y: number };
    moved: boolean;
  } | null>(null);
  const [dragging, setDragging] = React.useState(false);
  const rafRef = React.useRef(0);
  const pendingOffset = React.useRef<{ x: number; y: number } | null>(null);

  const flushOffset = React.useCallback(() => {
    rafRef.current = 0;
    const next = pendingOffset.current;
    if (next) onPatchTile(index, { offset: next, autoCentered: true });
  }, [index, onPatchTile]);

  React.useEffect(
    () => () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    },
    [],
  );

  const hasPhoto = photo !== null;
  /* Ô contain KHÔNG thao tác được (mục 4): «thấy trọn ảnh» là một tư thế cố định — canh giữa,
     vừa fit — kéo/lăn/tay nắm trên nó chỉ tạo ra đúng cái ảnh lệch-hở mà chế độ này phải cấm.
     Đổi về cover là ba thứ đó sống lại. */
  const manipulable = interactive && hasPhoto && tile.fit === 'cover';

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!interactive || event.button !== 0) return;
    onActivate(index); // bấm là chọn — kể cả khi sau đó hoá ra là một cú kéo
    if (!manipulable) return;
    dragRef.current = {
      id: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      fromOffset: { ...tile.offset },
      moved: false,
    };
    /* Capture SAU khi đã ghi trạng thái kéo (cùng thứ tự với tay nắm góc): `setPointerCapture`
       có quyền ném (con trỏ vừa nhấc, sự kiện tổng hợp trong test…) — ném TRƯỚC khi ghi là cú
       kéo chết từ trong trứng mà không có dòng lỗi nào chỉ về đây.

       Bắt vào LỚP CẮT chứ không phải thẻ gốc — thẻ gốc của ô shaped là `pointer-events: none`
       (xem khối `hitRef`). Sự kiện sau đó vẫn nổi bọt lên gốc nên handler không đổi chỗ. */
    try {
      (hitRef.current ?? event.currentTarget).setPointerCapture(event.pointerId);
    } catch {
      /* Không bắt được thì cú kéo vẫn chạy chừng nào con trỏ còn trong ô — mất capture chỉ mất
         phần «kéo ra ngoài ô vẫn theo tay», không đáng để nổ giữa một cử chỉ. */
    }
  };

  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.id !== event.pointerId) return;
    let dx = event.clientX - drag.startX;
    let dy = event.clientY - drag.startY;
    if (!drag.moved) {
      if (Math.abs(dx) < DRAG_THRESHOLD && Math.abs(dy) < DRAG_THRESHOLD) return;
      drag.moved = true;
      setDragging(true);
    }
    /* ⇧ = KHOÁ TRỤC (mục 2): trục lệch NHIỀU hơn thắng, trục kia về 0 — đúng nhịp Photoshop.
       Xét lại theo TỪNG sự kiện chứ không chốt một lần lúc nhấn Shift: kéo ngang rồi bẻ hẳn
       xuống dọc thì khoá phải đổi theo tay, không dính chặt vào hướng của 5px đầu tiên. */
    if (event.shiftKey) {
      if (Math.abs(dx) >= Math.abs(dy)) dy = 0;
      else dx = 0;
    }
    /* `offset` đo bằng PHẦN TRĂM Ô (hợp đồng `CollageTile.offset`), nên px chia cạnh ô — cùng
       đơn vị mà `tileImageRect` nhân ngược lại (`offset.x * box.w`): kéo 10px là ảnh đi đúng
       10px, không nhanh không chậm. Kẹp −1..1 theo hợp đồng. */
    pendingOffset.current = {
      x: clamp(drag.fromOffset.x + dx / Math.max(1, rect.w), -1, 1),
      y: clamp(drag.fromOffset.y + dy / Math.max(1, rect.h), -1, 1),
    };
    if (!rafRef.current) rafRef.current = requestAnimationFrame(flushOffset);
  };

  const onPointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.id !== event.pointerId) return;
    // Nhả ở ĐÚNG phần tử đã bắt (xem `hitRef` trong `onPointerDown`).
    const captor = hitRef.current ?? event.currentTarget;
    if (captor.hasPointerCapture(event.pointerId)) captor.releasePointerCapture(event.pointerId);
    dragRef.current = null;
    setDragging(false);
    /* Chốt vị trí cuối cùng NGAY, không đợi rAF — thả tay xong mà ảnh còn nhích một khung
       nữa là cảm giác "trôi tay". */
    if (drag.moved && pendingOffset.current) {
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = 0;
      }
      onPatchTile(index, { offset: pendingOffset.current, autoCentered: true });
      pendingOffset.current = null;
    }
  };

  /* ══ LĂN CHUỘT = ZOOM TRONG Ô — listener GẮN TAY với { passive: false }, không onWheel React ══
     Truy án «lăn không ăn» (mục 1): handler React của ô THẬT RA có chạy ở bản dev — dispatch
     một WheelEvent vào ô là zoom đổi 1→1.696 và ảnh phóng theo, đo tận mắt 03/08. preventDefault
     của listener Viewer KHÔNG nuốt gì cả: preventDefault không bao giờ chặn lan truyền. Mắt xích
     mong manh là chỗ KHÁC: onWheel của React đi qua listener UỶ QUYỀN passive ở gốc cây — sự
     kiện phải sống sót qua cả chặng nổi bọt VÀ vòng dispatch tổng hợp của React trong WebView
     của bản cài (WKWebView, không phải Chromium như dev). Gắn TAY vào chính nút DOM của ô thì
     handler chạy TRƯỚC mọi listener gốc, không qua uỷ quyền, không phụ thuộc passive-đúng-kiểu
     của engine nào — cùng đúng lý do Viewer tự gắn tay listener của nó (xem khối «VÌ SAO KHÔNG
     DÙNG onWheel CỦA REACT» bên đó). `stopPropagation` để cú lăn ĐÃ thành zoom-ô không leo lên
     Viewer thành một preventDefault thừa; chưa thành (ô chưa chọn) thì nhả cho Viewer như cũ.

     CHỈ ô đang chọn — lăn trên một ô chưa chọn phải giữ nguyên nghĩa cuộn của stage, không được
     âm thầm phóng một ô người dùng không nhìn. Có khung bao + tay nắm hiện trên ô chọn rồi thì
     «phải bấm chọn trước» không còn là luật ngầm nữa — nó nhìn thấy được. */
  const cellRef = React.useRef<HTMLDivElement>(null);
  const wheelRef = React.useRef<(event: WheelEvent) => void>(() => {});
  wheelRef.current = (event: WheelEvent) => {
    if (!manipulable || !active) return;
    event.preventDefault();
    event.stopPropagation();
    /* `deltaMode === 1` là chuột rời báo theo DÒNG (~16px/dòng) — cùng phép quy đổi với Viewer;
       không quy đổi thì một nấc chuột chỉ nhích zoom ~0.7%. */
    const dy = event.deltaMode === 1 ? event.deltaY * 16 : event.deltaY;
    const next = clamp(tile.zoom * Math.exp(-dy * ZOOM_PER_PIXEL), 1, ZOOM_MAX);
    if (Math.abs(next - tile.zoom) < 1e-4) return;
    onPatchTile(index, { zoom: next });
  };
  React.useEffect(() => {
    const node = cellRef.current;
    if (!node) return;
    /* Gắn MỘT lần, đọc handler mới qua ref — tháo/gắn theo render là mất `passive: false`
       giữa một chuỗi lăn đang chạy (cùng chiêu wheelRef của Viewer). */
    const handler = (event: WheelEvent) => wheelRef.current(event);
    node.addEventListener('wheel', handler, { passive: false });
    return () => node.removeEventListener('wheel', handler);
  }, []);

  /* ══ TAY NẮM GÓC = ZOOM QUANH TÂM (mục 1) ═══════════════════════════════════════════════════
     Kéo góc ra xa tâm ảnh là phóng, kéo về là thu: zoom mới = zoom lúc bấm × (khoảng cách hiện
     tại / khoảng cách lúc bấm), tâm và offset ĐỨNG YÊN — `tileImageRect` canh giữa rồi mới cộng
     offset nên giữ offset là tâm tự đứng yên, không cần một phép bù nào. Kẹp 1..ZOOM_MAX: sàn 1
     là mức vừa phủ ô, đúng lệnh «không cho nhỏ hơn mức phủ ô». rAF-throttle cùng nhịp với kéo
     dịch ảnh ở trên, cùng lý do. */
  const zoomDragRef = React.useRef<{ id: number; d0: number; z0: number; cx: number; cy: number } | null>(null);
  const pendingZoom = React.useRef<number | null>(null);
  const zoomRafRef = React.useRef(0);
  const flushZoom = React.useCallback(() => {
    zoomRafRef.current = 0;
    if (pendingZoom.current !== null) onPatchTile(index, { zoom: pendingZoom.current });
  }, [index, onPatchTile]);
  React.useEffect(
    () => () => {
      if (zoomRafRef.current) cancelAnimationFrame(zoomRafRef.current);
    },
    [],
  );

  /* ── Đích kéo-thả từ dải phim. Ô có ảnh cũng nhận (thay ảnh) ────────────────────────────
     Nguồn kéo (`Filmstrip`) chỉ biết một thứ về đích: thuộc tính `data-collage-cell` dưới con
     trỏ. Ô nhận lại tin bằng cách nghe phiên kéo, chứ không bằng sự kiện DOM của chính nó — cú
     kéo PointerEvent bắt sự kiện ở `window`, không đi qua cây con của ô. */
  const [dropOver, setDropOver] = React.useState(false);

  // Ba ref «bản mới nhất» cho effect dưới — xem lý do ngay trong nó.
  const photosRef = React.useRef(photosById);
  photosRef.current = photosById;
  const patchRef = React.useRef(onPatchTile);
  patchRef.current = onPatchTile;
  const activateRef = React.useRef(onActivate);
  activateRef.current = onActivate;

  React.useEffect(() => {
    if (!interactive) return;
    return subscribePhotoDrag((e) => {
      if (e.type === 'end') {
        setDropOver(false);
        return;
      }
      if (e.type === 'move') {
        setDropOver(e.cell === index);
        return;
      }
      if (e.cell !== index) return;
      setDropOver(false);
      /* Khoá phải CÒN SỐNG trong thư viện — một cú kéo bắt đầu trước khi ảnh bị xoá vẫn thả
         xuống được, và ghi một khoá chết là tự tạo ra đúng cái ca mà `tilePhoto` phải đỡ.
         Đọc `photosById` qua ref: effect này cố ý chỉ chạy lại khi ĐỔI Ô, không phải mỗi lần
         thư viện ảnh đổi — gỡ/đăng ký lại giữa chừng một phiên kéo là mất luôn cú thả đó. */
      if (!photosRef.current[e.photoId]) return;
      /* Đặt ảnh = ô về trạng thái chuẩn với ảnh mới (`emptyTile()` giữ mặc định cover/offset 0/
         zoom 1 — câu 11: mặc định lấp đầy). Thay ảnh cũng reset: offset của ảnh cũ là toạ độ
         của MỘT bức khác, giữ lại chỉ để ảnh mới mở ra đã lệch sẵn. */
      patchRef.current(index, { ...emptyTile(), photoId: e.photoId });
      activateRef.current(index);
    });
  }, [index, interactive]);

  /* Khung ảnh trong hộp NỘI DUNG (đã trừ viền) — toạ độ tương đối hộp đó. */
  const content: PixelRect = {
    x: 0,
    y: 0,
    w: Math.max(1, rect.w - borderPx * 2),
    h: Math.max(1, rect.h - borderPx * 2),
  };
  const imageRect = tileImageRect(tile, content, srcW, srcH);
  /* Ảnh chưa nét (đang chờ hàng đợi) thì thumb 160px đứng thay — mờ nhẹ để mắt biết "chưa phải
     bản thật", kèm chấm xoay. `thumbUrl` null nữa thì icon ảnh — ô không bao giờ trống trơn. */
  const shownUrl = url ?? photo?.thumbUrl ?? null;
  const waiting = hasPhoto && url === null;

  const measure = (event: React.SyntheticEvent<HTMLImageElement>) => {
    const img = event.currentTarget;
    if (img.naturalWidth > 0 && img.naturalHeight > 0) {
      setNatural((prev) =>
        prev && prev.w === img.naturalWidth && prev.h === img.naturalHeight
          ? prev
          : { w: img.naturalWidth, h: img.naturalHeight },
      );
    }
  };

  /* ── Ba handler của TAY NẮM GÓC — đứng SAU chỗ tính `imageRect`/`borderPx` vì cần cả hai.
     Tâm ảnh chốt lúc bấm là đủ: offset không đổi trong suốt cú kéo góc nên tâm không trôi. ── */
  const onHandleDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!manipulable || event.button !== 0) return;
    event.stopPropagation(); // không để lớp dưới hiểu thành mở một cú kéo-dịch ảnh
    const host = cellRef.current;
    if (!host) return;
    const r = host.getBoundingClientRect();
    const cx = r.left + borderPx + imageRect.x + imageRect.w / 2;
    const cy = r.top + borderPx + imageRect.y + imageRect.h / 2;
    /* `max(1, …)`: tay nắm nằm ở góc nên khoảng cách tới tâm là nửa đường chéo, không bao giờ
       0 — nhưng một phép chia thì không được phép TIN điều đó. */
    const d0 = Math.max(1, Math.hypot(event.clientX - cx, event.clientY - cy));
    zoomDragRef.current = { id: event.pointerId, d0, z0: tile.zoom, cx, cy };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const onHandleMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = zoomDragRef.current;
    if (!drag || drag.id !== event.pointerId) return;
    const d = Math.hypot(event.clientX - drag.cx, event.clientY - drag.cy);
    pendingZoom.current = clamp(drag.z0 * (d / drag.d0), 1, ZOOM_MAX);
    if (!zoomRafRef.current) zoomRafRef.current = requestAnimationFrame(flushZoom);
  };

  const onHandleUp = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = zoomDragRef.current;
    if (!drag || drag.id !== event.pointerId) return;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    zoomDragRef.current = null;
    /* Chốt mức cuối NGAY như kéo-dịch: thả tay mà ảnh còn phóng thêm một khung là «trôi tay». */
    if (zoomRafRef.current) {
      cancelAnimationFrame(zoomRafRef.current);
      zoomRafRef.current = 0;
    }
    if (pendingZoom.current !== null) {
      onPatchTile(index, { zoom: pendingZoom.current });
      pendingZoom.current = null;
    }
  };

  /* Khung bao + tay nắm chỉ trên ô CHỌN, chế độ cover, có gì đó đã vẽ — và tắt cùng mọi tương
     tác khác ở tab Design. */
  const showBox = manipulable && active && shownUrl !== null;
  /* Góc trái-trên của khung bao ẢNH trong toạ độ CANVAS (rect đặt ô vào canvas, borderPx +
     imageRect đặt ảnh vào ô) — toạ độ canvas vì khung vẽ qua portal vào lớp chrome phủ đúng
     canvas, KHÔNG vẽ trong cây ô: `overflow-hidden` của canvas sẽ xén tay nắm của một tấm ảnh
     cover đã phóng to — đúng lúc cần nắm nhất. Khung TRÀN ra ngoài ô là chủ đích: nó bao lấy
     tấm ẢNH, không phải ô. */
  const boxX = rect.x + borderPx + imageRect.x;
  const boxY = rect.y + borderPx + imageRect.y;

  /* Bấm ô RỖNG = mở hộp chọn file (mục 6). `pickFiles` phải đứng NGAY trong cử chỉ bấm —
     trình duyệt chỉ mở hộp thoại khi còn trong user gesture (xem doc `pickFiles`), nên không
     `await` gì trước nó. */
  const onEmptyClick = () => {
    if (!interactive || hasPhoto) return;
    void pickFiles().then(({ paths }) => {
      if (!paths.length) return;
      /* Ảnh vào THƯ VIỆN trước (dải phim thấy ngay, id ảnh chính là path — hợp đồng
         `addPhotos`), rồi mới rót vào ô. File dự án `.retouchdesign` chọn nhầm thì bỏ qua:
         một ô collage không mở được nó, và im lặng hơn là một ô «ảnh» vỡ. `getState()` tại
         thời điểm bấm chứ không phải hook — cell không cần đăng ký thêm store nào. */
      useStore.getState().addPhotos(paths);
      onFillTiles(index, paths);
    });
  };

  return (
    <div
      ref={cellRef}
      /* `group`: nút nổi + viền đứt ô rỗng hiện theo HOVER của cả ô (mục 3/6) — CSS lo, không
         cần một state hover riêng. Con trỏ nói đúng việc: nắm-kéo chỉ khi kéo ĐƯỢC (cover +
         ngoài tab Design), bàn tay chỉ trên ô rỗng bấm-được. */
      className={cn(
        'group absolute',
        manipulable && (dragging ? 'cursor-grabbing' : 'cursor-grab'),
        !hasPhoto && interactive && 'cursor-pointer',
      )}
      style={{
        left: rect.x,
        top: rect.y,
        width: rect.w,
        height: rect.h,
        /* Ô shaped: quyền nhận chuột nằm ở LỚP CẮT bên dưới, không ở hộp bao — xem khối
           `hitRef`. Ô chữ nhật giữ nguyên đường cũ (hộp bao CHÍNH LÀ hình của nó). */
        pointerEvents: shaped ? 'none' : undefined,
      }}
      title={
        hasPhoto
          ? tile.fit === 'cover'
            ? t('Drag to move the photo in its cell · scroll to zoom · double-click to edit')
            : /* Contain là tư thế CỐ ĐỊNH (mục 4) — tooltip không được hứa kéo/lăn ở nơi hai
                 thứ đó đã tắt. */
              t('Whole photo is fixed — switch to Fill cell to move or zoom')
          : t('Drop a photo here from the filmstrip')
      }
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      /* Mốc hit-test của cú kéo ảnh nội bộ — thay cho ba handler HTML5 cũ. Không phải `data-*`
         trang trí: từ 20/08 đây là thứ DUY NHẤT cho nguồn kéo biết dưới con trỏ là ô số mấy. */
      data-collage-cell={index}
      onClick={onEmptyClick}
      onDoubleClick={() => {
        /* Câu 18 — bấm đúp mở ảnh của ô ra chỉnh bằng chín tab; đường về là bấm lại collage
           trên dải phim. Không mở gì với ô rỗng. */
        if (interactive && tile.photoId && photosById[tile.photoId]) onOpenPhoto(tile.photoId);
      }}
    >
      {/* LỚP CLIP: hình + bo góc sống ở đây. Viền là NỀN của lớp này lộ ra quanh hộp nội dung
          đã inset — cách duy nhất để viền ôm theo cả ô tròn/chéo, thứ mà CSS `border` (chỉ vẽ
          quanh HỘP) không làm được. */}
      <div
        ref={hitRef}
        /* `overflow-hidden` là thứ làm BO GÓC ăn thật (Đại ca báo 03/08 tối: chỉnh bo góc khi ô
           chưa có ảnh thì chỉ đường viền cong, khối nền vẫn vuông). `border-radius` một mình
           chỉ cắt nền/viền của CHÍNH phần tử, không bao giờ cắt phần tử CON — nhánh ô có ảnh
           đúng vì hộp nội dung của nó tự mang `overflow-hidden`, nhánh ô rỗng thì không có ai.
           Thêm ở lớp clip là đúng một chỗ cho mọi nhánh.
           ĐÃ SOÁT: mọi thứ cần tràn ra ngoài đều là ANH EM của lớp này chứ không nằm trong —
           viền đứt, outline ô chọn, hai nút nổi; còn khung bao + 4 tay nắm đi portal sang lớp
           chrome. Nên không xén mất gì. */
        className="absolute inset-0 overflow-hidden"
        style={{
          clipPath: clip,
          borderRadius: radiusPx || undefined,
          background: hasPhoto && doc.border ? doc.border.color : undefined,
          /* CỬA CHUỘT của ô shaped — `clip-path` ở ngay dòng trên cắt luôn vùng nhận sự kiện
             của lớp này và của mọi con cháu, nên bấm vào phần đã cắt là rơi xuống ô nằm dưới,
             đúng ô đang hiện ở đó. Xem khối `hitRef` cho cả lập luận. */
          pointerEvents: shaped ? 'auto' : undefined,
        }}
      >
        {hasPhoto ? (
          <div
            className="absolute overflow-hidden"
            style={{
              left: borderPx,
              top: borderPx,
              width: content.w,
              height: content.h,
              clipPath: clip,
              /* Bo góc trong nhỏ hơn bo ngoài đúng bề dày viền — hai cung đồng tâm; giữ nguyên
                 số là viền phình ở góc. */
              borderRadius: Math.max(0, radiusPx - borderPx) || undefined,
            }}
          >
            {shownUrl ? (
              <img
                src={shownUrl}
                alt={photo.name}
                draggable={false}
                onLoad={measure}
                /* `max-w-none`: reset của app đặt `max-width:100%` cho img — giữ nó thì ảnh
                   cover bị bóp về vừa hộp và toàn bộ phép cover/zoom chết im lặng. */
                className={cn('absolute max-w-none select-none', waiting && 'opacity-80')}
                style={{
                  left: imageRect.x,
                  top: imageRect.y,
                  width: imageRect.w,
                  height: imageRect.h,
                }}
              />
            ) : (
              /* Có ảnh mà chưa có nổi thumb (vừa nạp thư viện xong) — icon giữ chỗ. */
              <div className="flex h-full w-full items-center justify-center bg-sunken text-ink-mute">
                <ImageIcon className="size-5" aria-hidden="true" />
              </div>
            )}
            {waiting ? (
              /* Chấm xoay NHỎ Ở GÓC, không phủ giữa ô: luật §3.3 cấm spinner đè lên ảnh đang
                 so sánh; một chấm 12px ở góc là tín hiệu "đang nét dần" mà không cắt ngang mắt. */
              <span
                className="absolute right-1.5 bottom-1.5 size-3 animate-spin rounded-full border-2 border-ink-mute/50 border-t-transparent"
                aria-hidden="true"
              />
            ) : null}
          </div>
        ) : (
          /* Ô RỖNG (mục 6): nền xám-đen lấy từ token nền app, lộ đúng HÌNH của ô (nhờ clip) —
             xem khối `EMPTY_TILE_BG` ở đầu file vì sao là màu đó và vì sao không còn là một
             lớp alpha. Icon + hai dòng mời chỉ hiện khi ô đủ chỗ (lưới 3×3 thì chữ tràn ô —
             icon một mình là đủ nghĩa; giữ nguyên ngưỡng cũ). Viền đứt vẽ ở lớp ngoài (dưới)
             vì lớp này bị clip — border của một hộp bị cắt hình tròn chỉ còn vài mẩu cung.

             BẬC CHỮ (lệnh 03/08 chiều «chữ bên trong nổi bật hơn»): trước đây cả hai dòng đều
             mờ (`caption` + `ink-soft`/`ink-mute`) nên lời mời chìm vào nền — người dùng không
             đọc ra rằng ô này BẤM ĐƯỢC. Nay dòng CHÍNH lên `body-md` (13/500) màu `ink` —
             mực đậm nhất, cùng bậc với tên file trên dải phim — còn dòng phụ giữ `caption`
             `ink-soft` để hai dòng có thứ bậc rõ ràng thay vì hai dòng xám ngang nhau. Icon
             lên `size-6` và ăn `ink-soft`: ở ô nhỏ (đã giấu chữ) nó là thứ DUY NHẤT còn nói,
             nên nó không được nhạt bằng `ink-mute` như cũ. */
          <div
            className="flex h-full w-full flex-col items-center justify-center gap-1 px-2 text-center"
            style={{
              background: EMPTY_TILE_BG,
              /* HAI Ô NHÁT XIÊN CÙNG PHỦ NGUYÊN KHUNG, nên «canh giữa ô» đặt lời mời của CẢ
                 HAI vào đúng một điểm: hai dòng chữ chồng lên nhau ngay giữa canvas và còn bị
                 chính khe hở cắt ngang (thấy tận mắt khi kiểm bố cục chéo 03/08). Đẩy mỗi lời
                 mời về NỬA CỦA NÓ — ô trên lên phần tư trên, ô dưới xuống phần tư dưới. Chỉ ô
                 xiên mới lệch; mọi hình khác canh giữa hộp như cũ vì hộp của chúng đã là phần
                 riêng rồi. Đo bằng % chiều cao Ô chứ không phải px cứng: ô co theo khổ canvas
                 thì lời mời phải co theo. */
              justifyContent: slantTop ? 'flex-start' : slantBottom ? 'flex-end' : undefined,
              paddingTop: slantTop ? rect.h * 0.16 : undefined,
              paddingBottom: slantBottom ? rect.h * 0.16 : undefined,
            }}
          >
            <ImagePlus className="size-6 text-ink-soft" aria-hidden="true" />
            {rect.w > 130 && rect.h > 96 ? (
              <>
                <span className="text-body-md text-ink">{t('Drag & drop a photo here')}</span>
                <span className="text-caption text-ink-soft">{t('or click to upload')}</span>
              </>
            ) : null}
          </div>
        )}
      </div>

      {shapePath ? (
        /* ── VIỀN ĐỨT + KHUNG CHỌN VẼ THEO HÌNH THẬT (ô shaped) ─────────────────────────────
           Hộp bao KHÔNG nói được gì ở đây: hai ô nhát xiên (và hai tam giác `tri-2`) có chung
           một hộp phủ nguyên khung, nên hai khung vẽ theo hộp là hai hình chữ nhật y hệt chồng
           khít lên nhau — bấm trúng ô nào cũng thấy đúng một khung sáng lên, không đọc ra mình
           đang cầm ô nào. Đó là nửa sau của lỗi «không chọn được ô thứ hai»: sửa hit-test mà
           không sửa cái được THẤY thì người dùng vẫn không biết mình đã chọn đúng.

           Đường bao lấy từ `shapeThumbPath` — CÙNG công thức với `shapeClipPath` đang cắt hình
           (xem chỗ tính `shapePath`), nên nét viền ôm đúng mép ảnh, kể cả đường chéo. Bo góc
           không đi vào path: `radius` mặc định 0, và một cung tròn ở góc tam giác lệch vài px
           thì rẻ hơn nhiều so với dựng bản path thứ hai có bo góc. */
        <svg
          className="pointer-events-none absolute inset-0 overflow-visible"
          width={rect.w}
          height={rect.h}
          aria-hidden="true"
        >
          {!hasPhoto ? (
            <path
              d={shapePath}
              fill="none"
              strokeWidth={1}
              strokeDasharray="4 3"
              className={cn(dropOver ? 'stroke-brand' : 'stroke-hairline group-hover:stroke-brand-line')}
            />
          ) : null}
          {active || (dropOver && hasPhoto) ? (
            <path d={shapePath} fill="none" strokeWidth={2} className="stroke-brand" />
          ) : null}
        </svg>
      ) : (
        <React.Fragment>
          {/* Viền đứt của ô rỗng — trên HỘP BAO: với ô chữ nhật hộp bao CHÍNH LÀ hình của nó.
              Hairline 1px + sáng lên brand-line khi rê chuột (mục 6) — cùng ngữ pháp viền của
              cả app, hết «xám thô». */}
          {!hasPhoto ? (
            <div
              className={cn(
                'pointer-events-none absolute inset-0 border border-dashed',
                dropOver ? 'border-brand' : 'border-hairline group-hover:border-brand-line',
              )}
              style={{ borderRadius: Math.max(radiusPx, 6) }}
              aria-hidden="true"
            />
          ) : null}

          {/* Ô đang CHỌN (hoặc đang rê ảnh lên trên): outline brand trên hộp bao, âm vào 2px để
              không bị mép canvas `overflow-hidden` xén mất ở các ô sát biên. */}
          {active || (dropOver && hasPhoto) ? (
            <div
              className="pointer-events-none absolute inset-0 outline-2 outline-offset-[-2px] outline-brand"
              style={{ borderRadius: radiusPx || undefined }}
              aria-hidden="true"
            />
          ) : null}
        </React.Fragment>
      )}

      {/* ── KHUNG BAO CỦA ẢNH + BỐN TAY NẮM GÓC (mục 1) — chỉ trên ô chọn, chế độ cover ─────
          Vẽ qua PORTAL vào lớp chrome không-cắt của CollageCanvas (toạ độ canvas, xem `boxX`):
          trong cây ô thì `overflow-hidden` của canvas xén mất tay nắm của ảnh đã phóng to.
          Khung thân `pointer-events-none` — kéo THÂN vẫn là kéo-dịch của ô bên dưới; chỉ bốn
          tay nắm bật lại `auto` để cầm được. */}
      {showBox && chromeEl
        ? createPortal(
            <React.Fragment>
              <div
                className="pointer-events-none absolute border border-brand/70"
                style={{ left: boxX, top: boxY, width: imageRect.w, height: imageRect.h }}
                aria-hidden="true"
              />
              {[
                { key: 'tl', x: boxX, y: boxY, cursor: 'nwse-resize' },
                { key: 'tr', x: boxX + imageRect.w, y: boxY, cursor: 'nesw-resize' },
                { key: 'bl', x: boxX, y: boxY + imageRect.h, cursor: 'nesw-resize' },
                { key: 'br', x: boxX + imageRect.w, y: boxY + imageRect.h, cursor: 'nwse-resize' },
              ].map((h) => (
                <div
                  key={h.key}
                  className="pointer-events-auto absolute touch-none rounded-nub border border-brand bg-surface shadow-flat"
                  style={{
                    left: h.x - HANDLE / 2,
                    top: h.y - HANDLE / 2,
                    width: HANDLE,
                    height: HANDLE,
                    cursor: h.cursor,
                  }}
                  title={t('Drag a corner to zoom')}
                  onPointerDown={onHandleDown}
                  onPointerMove={onHandleMove}
                  onPointerUp={onHandleUp}
                  onPointerCancel={onHandleUp}
                  onDoubleClick={(event) => event.stopPropagation()}
                />
              ))}
            </React.Fragment>,
            chromeEl,
          )
        : null}

      {/* ── HAI NÚT NỔI CỦA Ô (mục 3): icon-only, size-6, CHỈ hiện khi hover/chọn ─────────────
          Làm lại từ cặp Chip+IconButton to cũ: hai nút giờ là hai hình vuông 24px lặng lẽ góc
          trên-phải — `bg-surface/85 + shadow-flat`, chữ `ink-soft` đậm lên khi rê — và biến mất
          khi ô không được ngó tới (opacity theo `group-hover`/active; `pointer-events-none` lúc
          ẩn để nút vô hình không nuốt cú bấm vào ảnh). Tooltip giữ qua `title`, nhãn là ĐÍCH
          ĐẾN của cú bấm như cũ. `stopPropagation` ở pointerdown để cú bấm nút không bị lớp dưới
          hiểu thành mở một cú kéo ảnh. Tab Design thì thôi hẳn (`interactive`). */}
      {hasPhoto && interactive ? (
        <div
          className={cn(
            'absolute right-1 z-10 flex items-center gap-1',
            /* NỬA DƯỚI CỦA CẶP NHÁT XIÊN NEO XUỐNG ĐÁY. Hai ô xiên chung một hộp bao, nên
               «góc trên-phải của ô» là ĐÚNG MỘT ĐIỂM cho cả hai: hai cặp nút chồng khít, cặp
               của ô vẽ sau che hẳn cặp của ô vẽ trước — ô trên vĩnh viễn không bấm được nút
               nào. Neo theo nửa của mình thì mỗi cặp nút nằm trên chính mảnh ảnh nó điều
               khiển. Hình khác giữ nguyên góc trên-phải: hộp của chúng đã là phần riêng. */
            slantBottom ? 'bottom-1' : 'top-1',
            /* `pointer-events-auto` phải VIẾT RA: thẻ gốc của ô shaped là `pointer-events:
               none` (xem khối `hitRef`), mà cụm nút này là con của nó và nằm NGOÀI lớp cắt —
               không tự bật lại thì hai nút vô hình với chuột đúng ở những ô cần chúng nhất. */
            active
              ? 'pointer-events-auto opacity-100'
              : 'pointer-events-none opacity-0 group-hover:pointer-events-auto group-hover:opacity-100',
          )}
          onPointerDown={(event) => event.stopPropagation()}
          onDoubleClick={(event) => event.stopPropagation()}
        >
          <button
            type="button"
            aria-label={tile.fit === 'cover' ? t('Whole photo') : t('Fill cell')}
            title={tile.fit === 'cover' ? t('Whole photo') : t('Fill cell')}
            className="flex size-6 items-center justify-center rounded-control bg-surface/85 text-ink-soft shadow-flat backdrop-blur-sm transition-colors hover:text-ink [&>svg]:size-3.5"
            onClick={() => {
              /* Đổi fit là RESET offset/zoom (mục 4): toạ độ của chế độ cũ mang sang chế độ
                 mới chỉ để ảnh mở ra đã lệch sẵn — contain vẽ bỏ qua chúng, còn quay về cover
                 thì bỏ cờ autoCentered để tự canh mặt lại khi công tắc đang bật. */
              const nextFit = tile.fit === 'cover' ? 'contain' : 'cover';
              onPatchTile(index, {
                fit: nextFit,
                offset: { x: 0, y: 0 },
                zoom: 1,
                autoCentered: nextFit === 'cover' ? false : true,
              });
            }}
          >
            {tile.fit === 'cover' ? <Minimize2 /> : <Maximize2 />}
          </button>
          <button
            type="button"
            aria-label={t('Remove the photo from this cell')}
            title={t('Remove the photo from this cell')}
            className="flex size-6 items-center justify-center rounded-control bg-surface/85 text-ink-soft shadow-flat backdrop-blur-sm transition-colors hover:text-ink [&>svg]:size-3.5"
            onClick={() =>
              /* Về đúng ô rỗng chuẩn (`emptyTile()`), không chỉ xoá khoá: offset/zoom của ảnh
                 cũ mà nằm lại thì ảnh kéo vào sau mở ra đã lệch sẵn. */
              onPatchTile(index, { ...emptyTile() })
            }
          >
            <X />
          </button>
        </div>
      ) : null}
    </div>
  );
}
