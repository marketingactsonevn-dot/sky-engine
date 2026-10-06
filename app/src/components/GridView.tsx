/**
 * LƯỚI ẢNH — bước ĐẦU TIÊN của một buổi chụp (UX-11 «cull nhanh kiểu Lightroom», 22/08).
 *
 * ==============================================================================================
 * NÓ LÀ CÁI GÌ, VÀ VÌ SAO KHÔNG DÙNG LẠI PANEL LƯỚI CÓ SẴN
 * ==============================================================================================
 * `Filmstrip.tsx` đã có một panel lưới từ 03/08 (`LibraryPanel`, nút mũi tên ở cụm trái). Nó là
 * một tấm KÍNH `absolute bottom-full` phủ TẠM lên khung xem — để liếc thư viện rồi đóng lại.
 * Cái đó không thay được việc ở đây: cull 800 tấm là ngồi hàng chục phút TRONG lưới, mắt không
 * rời khỏi nó, tay bấm P/X/← →. Một lớp kính mờ `bg-surface/70 backdrop-blur-2xl` trần 60vh là
 * chỗ sai để làm việc đó: ảnh loang màu qua lớp kính (chính là điều làm nó đẹp khi liếc) là ảnh
 * NÓI DỐI khi đang chọn tấm nào giữ, và trần 60vh vứt đi 40% màn hình.
 *
 * Nên đây là chế độ GRID đúng nghĩa Lightroom: nó THAY ô khung xem (`Shell.viewer`), nền đặc,
 * cao hết khung, và phím G lật qua lại giữa nó với khung xem một ảnh. Hai thứ vẫn sống chung
 * được; bật lưới thì panel kính tự đóng (`setGridMode`) vì hai lưới chồng nhau vô nghĩa.
 *
 * ==============================================================================================
 * ẢO HOÁ — VÌ SAO CÓ, VÀ VÌ SAO CHỈ TỪ 200 Ô
 * ==============================================================================================
 * Ở cỡ ô nhỏ nhất (100px) một màn 1680×900 bày ~15 cột × 6 hàng = 90 ô. Một lô 800 ảnh dựng
 * thẳng là 800 node `<img>` + 800 `DesignThumbLayer` (mỗi cái đăng ký một selector của
 * `useDesignStore`) — tức mỗi nét vẽ, mỗi lượt ghi store là 800 lượt so.
 *
 * Lớp ảo hoá ở đây là loại RẺ NHẤT còn đúng: lưới ĐỀU (mọi ô cùng khổ) nên số cột và chiều cao
 * hàng là hàm đóng của bề ngang khung + cỡ ô — không cần đo từng ô, không cần thư viện. Chỉ
 * render những hàng đang thấy (cộng `OVERSCAN` hàng đệm mỗi phía để cuộn nhanh không thấy lỗ),
 * và chèn hai khối đệm trên/dưới để thanh cuộn dài đúng bằng lưới thật.
 *
 * NGƯỠNG 200 là cố ý chứ không phải con số đẹp: dưới ngưỡng thì lưới dựng thẳng, tức mọi ô đều
 * ở trong DOM và `Ctrl+F` của webview, ảnh đã tải không bị tháo ra khi cuộn, và — quan trọng
 * nhất — đường đi của một lô nhỏ KHÔNG có lớp nào để mà sai. Lô nhỏ là phần lớn phiên làm việc.
 *
 * ==============================================================================================
 * BA BẤT BIẾN CỦA MÀN NÀY
 * ==============================================================================================
 *   1. KHÔNG XOÁ FILE. Lưới không có nút xoá ảnh — cull là gắn NHÃN. Muốn gỡ một tấm khỏi app
 *      thì vẫn đi cửa duy nhất có bước xác nhận (`DeleteButton` ở dải phim). Một nút thùng rác
 *      cạnh một nút cờ, bấm hàng trăm lần trong một buổi, là tai nạn chờ xảy ra.
 *   2. LƯỚI ĐỌC CÙNG DANH SÁCH VỚI DẢI PHIM — `makeFilmstripSelector` (đã lọc + sắp xếp). Ba bản
 *      sao của phép lọc là ba dịp cho ba kết quả; đây là bản thứ hai của cùng MỘT selector, không
 *      phải một phép lọc thứ hai.
 *   3. BẤM MỘT LẦN = MỞ TẤM ĐÓ, NHƯNG Ở LẠI LƯỚI. Đúng Lightroom: trong Grid, click là chọn; ra
 *      Loupe là double-click (hoặc G). Nếu click đá người dùng về khung xem thì mọi cú bấm để
 *      gắn cờ đều bắt họ bấm G quay lại.
 */
import React from 'react';
import { CheckSquare, Flag, FlagOff, ImageIcon, FileWarning, Minus, Plus, X } from 'lucide-react';

import { Button, IconButton } from './ui';
import { cn } from './ui/cn';
import { CullBadge, cullImageClass, cullOf, type FilmstripPhoto, type ThumbSelectMode } from './Filmstrip';
import { GoiYBadge } from './GoiYLoc';
import { useT } from '../lib/i18n';
import { beginPhotoDrag } from '../lib/dropRouter';
import { cuonVaoTam, hangCuaO } from '../lib/cuonVaoTam';
import { makeFilmstripSelector } from '../lib/filmstripList';
import { GRID_CELL_SIZES, useStore } from '../store/useStore';
import { BROKEN_ERROR_KINDS } from '../lib/types';

/* Khoảng cách giữa hai ô, px. MỘT hằng số vì nó vào CẢ `gap` của CSS lẫn phép tính số cột của
   lớp ảo hoá — hai con số rời nhau ở hai chỗ là lưới lệch đúng một hàng ở cuối. 12 = `gap-3`,
   nấc «giữa hai nhóm» của bảng khoảng cách. */
const GAP = 12;

/** Tỉ lệ ô: 3:4 dọc — CÙNG tỉ lệ với ô 40×52 của dải phim, để hai cách nhìn cắt ảnh giống nhau. */
const CELL_RATIO = 4 / 3;

/** Chỗ cho tên file + huy hiệu dưới ảnh, px. Vào chiều cao hàng nên phải là một số, không phải `auto`. */
const CAPTION_H = 20;

/** Từ đây trở lên mới bật ảo hoá — xem khối ghi chú đầu file. */
export const VIRTUALISE_FROM = 200;

/** Số hàng đệm mỗi phía. 2 hàng ≈ 30 ô ở cỡ nhỏ: đủ để cuộn bằng trackpad không kịp thấy lỗ. */
const OVERSCAN = 2;

/**
 * SỐ CỘT + HÀNG + CHIỀU CAO — hàm THUẦN, và đó là điểm mấu chốt của cả lớp ảo hoá.
 *
 * Mọi con số của lưới suy ra từ đúng ba đầu vào (bề ngang khung, cỡ ô, số ảnh); không đo một ô
 * nào, không `getBoundingClientRect` trong vòng cuộn. Tách ra hàm riêng để gate gọi thẳng mà
 * không phải dựng DOM — và để cái bẫy chia-cho-0 chỉ có đúng một chỗ để canh.
 */
export function gridGeometry(
  width: number,
  cell: number,
  count: number,
): { cols: number; rows: number; rowH: number; cellW: number } {
  /* `Math.max(1, …)`: khung hẹp hơn một ô (cửa sổ bóp lại) vẫn phải ra 1 cột, không phải 0 —
     0 cột là `count / 0 = Infinity` hàng và tab treo khi lớp ảo hoá cố dựng chúng. */
  const cols = Math.max(1, Math.floor((width + GAP) / (cell + GAP)));
  /* Ô GIÃN cho vừa hết bề ngang (`1fr` của CSS grid) — tính lại đúng con số đó ở đây, nếu không
     thì chiều cao hàng mà lớp ảo hoá dùng sẽ nhỏ hơn chiều cao thật và mọi hàng trôi dần lên. */
  const cellW = Math.max(1, (width - GAP * (cols - 1)) / cols);
  const rowH = Math.round(cellW * CELL_RATIO) + CAPTION_H + GAP;
  return { cols, rows: Math.ceil(count / cols), rowH, cellW };
}

/* ================================================================================================
 * MỘT Ô
 * ============================================================================================== */

interface CellProps {
  photo: FilmstripPhoto;
  current: boolean;
  selected: boolean;
  onOpen: (id: string, mode: ThumbSelectMode) => void;
  onLoupe: (id: string) => void;
}

/**
 * `React.memo` — cùng lý do (và cùng số đo) với `ThumbButton` của dải phim: không memo thì mỗi
 * lượt vẽ lưới là N ô reconcile lại dù không ô nào đổi. Callback từ `<GridView>` đều ổn định.
 *
 * Ô lưới KHÔNG mount `DesignThumbLayer` như ô dải phim: mỗi lớp đó đăng ký một selector của
 * `useDesignStore`, và 90 ô đang thấy × một selector là 90 lượt so theo MỖI nét cọ. Ở màn cull
 * thì «tấm này có chữ/logo chưa» không phải câu hỏi đang được hỏi — câu hỏi là «giữ hay loại».
 */
const Cell = React.memo(function Cell({ photo, current, selected, onOpen, onLoupe }: CellProps) {
  const t = useT();
  const canvas = photo.canvas ?? null;
  const broken = !!photo.error && BROKEN_ERROR_KINDS.has(photo.error.kind);
  const name = canvas ? t(photo.name) : photo.name;
  const cull = cullOf(photo);

  return (
    <div
      className="group relative flex min-w-0 flex-col gap-1"
      /* Kéo ảnh vào ô collage — cùng đường (PointerEvent) và cùng luật với dải phim: chỉ ảnh
         thật mới arm cú kéo, trang trắng/collage không phải thứ rót vào ô được. */
      onPointerDown={canvas ? undefined : (e) => beginPhotoDrag(photo.id, e)}
    >
      <button
        type="button"
        aria-label={name}
        aria-pressed={current}
        title={name}
        onClick={(event) =>
          onOpen(photo.id, event.shiftKey ? 'range' : event.metaKey || event.ctrlKey ? 'toggle' : 'open')
        }
        /* Double-click = ra khung xem một ảnh, đúng Lightroom (Grid → Loupe). Bất biến 3 ở đầu
           file: một cú click đơn KHÔNG được đá người dùng ra khỏi lưới. */
        onDoubleClick={() => onLoupe(photo.id)}
        className={cn(
          'relative block aspect-[3/4] w-full overflow-hidden rounded-chip shadow-flat',
          broken ? 'bg-danger-tint text-danger' : 'bg-sunken text-ink-mute',
          /* Cùng bảng cờ với dải phim — ảnh LOẠI mờ đi. Xem khối «CỜ GIỮ / LOẠI» ở Filmstrip.tsx. */
          cullImageClass(cull),
          /* `outline` chứ không `ring`: `ring` của Tailwind ghi vào `box-shadow` và đè nhau với
             `shadow-flat` một cách ngẫu nhiên — cùng vết sẹo đã ghi ở `ThumbButton`. */
          current ? 'outline-2 outline-brand' : selected ? 'outline-2 outline-brand-line' : undefined,
        )}
      >
        {broken ? (
          <FileWarning className="absolute top-1/2 left-1/2 size-6 -translate-x-1/2 -translate-y-1/2" />
        ) : photo.thumbUrl ? (
          /* `loading="lazy" decoding="async"` (hiệu năng 04/09): hàng overscan chưa lộ thì chưa giải mã. */
          <img src={photo.thumbUrl} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />
        ) : (
          <ImageIcon className="absolute top-1/2 left-1/2 size-6 -translate-x-1/2 -translate-y-1/2" />
        )}
      </button>

      <CullBadge flag={cull} size="md" />
      {/* Gợi ý lọc ảnh (HM-AI-04) — góc trên-phải còn trống ở ô lưới. */}
      <GoiYBadge goiY={photo.goiY} size="md" />

      <span className="truncate text-caption text-ink-soft" title={name}>
        {name}
      </span>
    </div>
  );
});

/* ================================================================================================
 * LƯỚI
 * ============================================================================================== */

export function GridView(): React.ReactElement {
  const t = useT();

  /* CÙNG danh sách với dải phim (bất biến 2) — một bộ nhớ RIÊNG cho cây này (`useState` lazy):
     chia sẻ bộ nhớ với dải phim là hai cây tranh nhau ghi một biến `prev`. */
  const [selectPhotos] = React.useState(makeFilmstripSelector);
  const photos = useStore(selectPhotos);

  const photoId = useStore((s) => s.photoId);
  const selectedIds = useStore((s) => s.selectedIds);
  const cell = useStore((s) => s.gridCell);
  const total = useStore((s) => s.photoIds.length);
  const setGridCell = useStore((s) => s.setGridCell);
  const setGridMode = useStore((s) => s.setGridMode);
  const selectPhoto = useStore((s) => s.selectPhoto);
  const toggleSelected = useStore((s) => s.toggleSelected);
  const selectRangeTo = useStore((s) => s.selectRangeTo);
  const selectAllVisible = useStore((s) => s.selectAllVisible);
  const clearSelection = useStore((s) => s.clearSelection);
  const togglePick = useStore((s) => s.togglePick);
  const toggleReject = useStore((s) => s.toggleReject);
  const cullTargetIds = useStore((s) => s.cullTargetIds);

  /* `selectedIds` là mảng trong store (tham chiếu ổn định), nhưng `includes` trên 800 phần tử
     × 90 ô đang thấy = 72 000 phép so mỗi lượt vẽ. Một `Set` dựng lại khi lựa chọn đổi thì mỗi
     ô là một phép tra hằng số. */
  const selectedSet = React.useMemo(() => new Set(selectedIds), [selectedIds]);

  const onOpen = React.useCallback(
    (id: string, mode: ThumbSelectMode) => {
      if (mode === 'toggle') toggleSelected(id, true);
      else if (mode === 'range') selectRangeTo(id);
      else selectPhoto(id);
    },
    [toggleSelected, selectRangeTo, selectPhoto],
  );
  const onLoupe = React.useCallback(
    (id: string) => {
      selectPhoto(id);
      setGridMode(false);
    },
    [selectPhoto, setGridMode],
  );

  /* ── KHUNG CUỘN + ĐO ─────────────────────────────────────────────────────────────────────
     Bề ngang đo bằng `ResizeObserver` (cửa sổ co, panel phải mở/đóng đều đổi nó), vị trí cuộn
     đọc từ chính sự kiện `scroll`. `scrollTop` đi qua state chứ không qua ref vì nó PHẢI kéo
     một lượt vẽ — đó là toàn bộ việc của lớp ảo hoá. */
  const boxRef = React.useRef<HTMLDivElement>(null);
  const [box, setBox] = React.useState({ w: 0, h: 0 });
  const [scrollTop, setScrollTop] = React.useState(0);

  React.useEffect(() => {
    const node = boxRef.current;
    if (!node) return;
    const measure = () => setBox({ w: node.clientWidth, h: node.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(node);
    return () => ro.disconnect();
  }, []);

  const geom = gridGeometry(box.w, cell, photos.length);
  const virtual = photos.length >= VIRTUALISE_FROM && box.w > 0 && box.h > 0;

  /* Hàng đầu / hàng cuối cần dựng. Khi KHÔNG ảo hoá thì lấy trọn dải — cùng một đường vẽ cho cả
     hai chế độ, không có nhánh JSX thứ hai để mà lệch. */
  const firstRow = virtual ? Math.max(0, Math.floor(scrollTop / geom.rowH) - OVERSCAN) : 0;
  const lastRow = virtual
    ? Math.min(geom.rows, Math.ceil((scrollTop + box.h) / geom.rowH) + OVERSCAN)
    : geom.rows;
  const slice = photos.slice(firstRow * geom.cols, lastRow * geom.cols);

  /* Cỡ ô đổi ⇒ vị trí cuộn cũ trỏ vào một hàng khác hẳn. Kéo về đầu là hành vi đoán được nhất;
     giữ nguyên px là người dùng bấm «to lên» rồi thấy mình nhảy sang một chỗ lạ trong lô.

     TỪ 26/08 effect này KHÔNG còn là tiếng nói cuối: khối «KÉO Ô ĐANG MỞ VÀO TẦM NHÌN» ngay dưới
     được khai SAU nên nó chạy sau, và khi có một tấm đang mở thì lưới dừng ở tấm đó thay vì ở
     đầu lô. Đó là hành vi đúng hơn (và là hành vi của Lightroom): đổi cỡ ô là để nhìn kỹ tấm
     đang xét, không phải để mất chỗ. Không mở tấm nào thì hai effect cho cùng một kết quả — về
     đầu — vì effect kia tự bỏ qua. */
  React.useEffect(() => {
    /* `scrollTop = 0` chứ không `scrollTo({top:0})`: thuộc tính có ở mọi Element, còn phương thức
       thì không — jsdom của gate `check:retouch` không có nó, và một hàm chỉ tồn tại trong trình
       duyệt thật là một dòng mã không bao giờ được kiểm. Ở đây hai cách cho cùng kết quả (không
       cần cuộn mượt: cỡ ô vừa đổi, cả lưới vừa vẽ lại từ đầu). */
    const node = boxRef.current;
    if (node) node.scrollTop = 0;
    setScrollTop(0);
  }, [cell]);

  /* ── KÉO Ô ĐANG MỞ VÀO TẦM NHÌN (bug 26/08) ──────────────────────────────────────────────
     Không có khối này thì lớp ảo hoá ở trên biến một phiền toái thành một lỗi câm: bấm ← → (hay
     `,`/`.`) quá vài hàng là ô đang mở KHÔNG CÒN TRONG DOM — người dùng bấm phím, màn hình không
     đổi gì, và tấm mà phím P sắp gắn cờ thì họ không nhìn thấy. Đúng cái công việc lưới này sinh
     ra để làm (xem khối ẢO HOÁ ở đầu file).

     Phép tính nằm ở `lib/cuonVaoTam.ts` (hàm thuần, gate gọi thẳng): jsdom không có layout nên
     một công thức viết trong effect là công thức không bao giờ được kiểm.

     Chỉ ghi `scrollTop` khi hàm trả về một số — `null` nghĩa là ô đã trong tầm, và ghi đè ở đó
     là cắt ngang cú cuộn mượt người dùng đang làm bằng trackpad.

     `chiSoDangMo` (chứ không phải `photoId`) trong deps là cách «đổi bộ lọc/sắp xếp» cũng kéo
     theo: cùng một ảnh nhưng nằm ở hàng khác thì chỉ số đổi. `geom.cols`/`geom.rowH` vào deps vì
     co cửa sổ hay đổi cỡ ô cũng dời nó — và chính deps đó làm khối này chạy SAU effect `[cell]`
     ở trên trong cùng một lượt commit, tức nó thắng, đúng như ghi chú ở đó. */
  const chiSoDangMo = photoId === null ? -1 : photos.findIndex((p) => p.id === photoId);
  React.useEffect(() => {
    const node = boxRef.current;
    if (!node || chiSoDangMo < 0) return;
    const hang = hangCuaO(chiSoDangMo, geom.cols);
    if (hang < 0) return;
    const toi = cuonVaoTam(node.scrollTop, box.h, hang * geom.rowH, geom.rowH, GAP);
    if (toi === null) return;
    node.scrollTop = toi;
    /* `setScrollTop` phải đi cùng: lớp ảo hoá đọc hàng đang thấy từ STATE này, không từ DOM.
       Thiếu nó thì khung đã cuộn tới nơi mà lưới vẫn dựng đúng những hàng cũ — một dải trống. */
    setScrollTop(toi);
  }, [chiSoDangMo, geom.cols, geom.rowH, box.h]);


  const sizeIndex = GRID_CELL_SIZES.indexOf(cell);
  const bumpSize = (delta: number) => {
    const at = sizeIndex < 0 ? 1 : sizeIndex;
    const next = GRID_CELL_SIZES[Math.max(0, Math.min(GRID_CELL_SIZES.length - 1, at + delta))];
    setGridCell(next);
  };

  const targets = cullTargetIds();

  return (
    /* `bg-surface` ĐẶC + `rounded-card` + `shadow-resting`: đây là một BỀ MẶT (nó chứa thứ khác),
       không phải một lớp phủ — khác hẳn tấm kính của `LibraryPanel`. Xem khối ghi chú đầu file. */
    <div className="flex h-full w-full flex-col overflow-hidden rounded-card bg-surface shadow-resting">
      {/* ── THANH TRÊN ──────────────────────────────────────────────────────────────────────
          Một thanh ghim trên nội dung cuộn: theo luật §4 «A pinned bar» nó tách khỏi thân bằng
          BƯỚC TÔNG (`bg-surface` trên `bg-canvas` của vùng cuộn), KHÔNG bao giờ bằng một nét kẻ. */}
      <div className="flex shrink-0 items-center gap-3 px-4 py-3">
        <span className="text-title text-ink">{t('Grid')}</span>
        {/* SỐ THẬT, hai vế: đang bày bao nhiêu trên tổng bao nhiêu. Khi đang lọc hai số khác nhau
            và đó chính là lúc người dùng cần đọc nó. */}
        <span className="text-caption tabular-nums text-ink-soft">
          {t('Showing {visible} of {total} photos', { visible: photos.length, total })}
        </span>

        <div className="flex-1" />

        {/* Lô đang chọn + đường thoát — cùng khuôn chip với dải phim (một ngôn ngữ trạng thái). */}
        {selectedIds.length > 0 ? (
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
        ) : photos.length > 1 ? (
          <Button size="sm" variant="ghost" icon={<CheckSquare />} onClick={selectAllVisible}>
            {t('Select all {n}', { n: photos.length })}
          </Button>
        ) : null}

        {/* Hai nút cờ — CÙNG action và CÙNG lô (`cullTargetIds`) với hai nút ở dải phim và với
            phím P/X. Có mặt ở đây vì màn này là chỗ người dùng đang đứng: bắt họ liếc xuống
            footer để bấm cờ giữa lúc mắt đang ở lưới là bắt họ rời mắt hàng trăm lần. */}
        <IconButton
          size="sm"
          aria-label={t('Keep photo')}
          title={t('Keep (P)')}
          disabled={targets.length === 0}
          onClick={() => togglePick(targets)}
        >
          <Flag />
        </IconButton>
        <IconButton
          size="sm"
          aria-label={t('Reject photo')}
          title={t('Reject (X)')}
          disabled={targets.length === 0}
          onClick={() => toggleReject(targets)}
        >
          <FlagOff />
        </IconButton>

        {/* CỠ Ô — hai nút bước qua bốn nấc `GRID_CELL_SIZES`, không phải một thanh trượt: xem
            ghi chú của hằng đó trong `store/useStore.ts`. */}
        <IconButton
          size="sm"
          aria-label={t('Smaller cells')}
          title={t('Smaller cells')}
          disabled={sizeIndex <= 0}
          onClick={() => bumpSize(-1)}
        >
          <Minus />
        </IconButton>
        <IconButton
          size="sm"
          aria-label={t('Bigger cells')}
          title={t('Bigger cells')}
          disabled={sizeIndex >= GRID_CELL_SIZES.length - 1}
          onClick={() => bumpSize(1)}
        >
          <Plus />
        </IconButton>

        <IconButton
          size="sm"
          aria-label={t('Back to the single photo view')}
          title={t('Back to the single photo view (G)')}
          onClick={() => setGridMode(false)}
        >
          <X />
        </IconButton>
      </div>

      {/* ── VÙNG CUỘN ────────────────────────────────────────────────────────────────────── */}
      <div
        ref={boxRef}
        onScroll={(e) => virtual && setScrollTop(e.currentTarget.scrollTop)}
        className="min-h-0 flex-1 overflow-y-auto bg-canvas px-4 pb-4"
      >
        {photos.length === 0 ? (
          <p className="pt-4 text-caption text-ink-soft">
            {total === 0
              ? t('No photos yet — choose a folder to start.')
              : t('No photos match this filter — switch it back to “All photos” to see everything.')}
          </p>
        ) : (
          <>
            {/* Đệm TRÊN — giữ thanh cuộn dài đúng bằng lưới thật và giữ hàng đầu đang bày ở
                đúng độ cao của nó. `aria-hidden` vì nó không phải nội dung. */}
            {firstRow > 0 ? <div aria-hidden style={{ height: firstRow * geom.rowH }} /> : null}
            <div
              role="listbox"
              aria-label={t('Photo library')}
              className="grid pt-4"
              /* `gridTemplateColumns` là một SỐ ĐO ĐỘNG (hàm của cỡ ô người dùng chọn), không
                 phải một giá trị tuỳ tiện — nên nó đi qua `style`, không phải một class
                 `grid-cols-[…]` viết cứng. `gap` lấy hằng `GAP` để CSS và phép tính hàng của lớp
                 ảo hoá không bao giờ nói hai con số. */
              style={{
                gridTemplateColumns: `repeat(${geom.cols}, minmax(0, 1fr))`,
                gap: `${GAP}px`,
              }}
            >
              {slice.map((photo) => (
                <Cell
                  key={photo.id}
                  photo={photo}
                  current={photo.id === photoId}
                  selected={selectedSet.has(photo.id)}
                  onOpen={onOpen}
                  onLoupe={onLoupe}
                />
              ))}
            </div>
            {/* Đệm DƯỚI — phần lưới chưa dựng. */}
            {lastRow < geom.rows ? (
              <div aria-hidden style={{ height: (geom.rows - lastRow) * geom.rowH }} />
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}
