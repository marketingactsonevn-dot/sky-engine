/**
 * MÀN ALBUM — một QUYỂN có thứ tự trang, không phải một tab thứ mười của Rail.
 *
 * ================================================================================================
 * VÌ SAO LÀ MỘT MÀN RIÊNG BÊN DƯỚI HEADER, KHÔNG PHẢI MỘT TAB
 * ================================================================================================
 * Rail là CHUỖI BƯỚC một tấm ảnh đi qua engine (màu → chân dung → … → thiết kế). Album không nằm
 * trong chuỗi đó: nó không sửa một tấm ảnh nào, nó xếp NHIỀU tấm đã sửa vào một quyển. Nhét nó
 * thành tab thứ mười là hứa với người dùng rằng «album là một bước chỉnh ảnh», và mọi thứ của
 * Shell (panel 360, dải phim 72, khung xem một ảnh) đều sai hình dạng cho việc này. Header chung
 * RETOUCH::ENGINE vẫn phải còn nguyên để người dùng luôn biết mình đang ở workspace nào.
 *
 * Nó cũng KHÔNG phải một workspace thứ tư: `switchWorkspace` chốt «đang cắt/tải thì không đổi
 * workspace», và album không có gì để giữ người dùng lại như thế. Một lớp phủ mở/đóng bằng một
 * nút là đúng trọng lượng — đóng lại là về đúng chỗ đang đứng, không mất một thứ gì.
 *
 * ================================================================================================
 * BỐN CỘT
 * ================================================================================================
 *   TRÁI    dải TRANG — thu nhỏ từng trang, kéo đổi thứ tự, thêm/xoá
 *   GIỮA    TRANG ĐANG MỞ ở khổ vừa khung + hai đường hướng dẫn
 *   DƯỚI    bảng BỐ CỤC của riêng trang đang mở
 *   PHẢI    KHAY ẢNH — nguồn kéo vào ô
 *
 * XEM TRƯỚC CHỈ CHO TRANG ĐANG MỞ. Dải trang bên trái vẽ bằng `photo.thumbUrl` (ảnh gốc 160 px
 * đã nằm sẵn trong RAM). Nếu mọi trang cùng xin `/preview` thì một quyển 30 trang là 120 lượt
 * gọi qua MỘT worker của engine — người dùng ngồi nhìn ô xám suốt hai phút để thấy thứ họ không
 * nhìn tới. Trang nào mở thì trang đó xin.
 */
import React from 'react';
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  SlidersHorizontal,
  ChevronRight,
  Copy,
  Download,
  ImageOff,
  ImagePlus,
  Plus,
  Redo2,
  RotateCcw,
  Ruler,
  ScanFace,
  SquareStop,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';

import { Button, Callout, ConfirmPopover, IconButton, PopoverAnchor, ProgressBar, SegmentedControl, Slider, SwitchRow } from '../ui';
import { ColorPickerPopover } from '../ColorPickerPopover';
import { cn } from '../ui/cn';
import { useT } from '../../lib/i18n';
import { timBuoi, type BuoiChup } from '../../lib/buoiChup';
import { pickFiles } from '../../lib/pick';
import { useShallow } from 'zustand/shallow';
import {
  anhTrongAlbum,
  canhMatCacO,
  chuyenTrang,
  datAnhVaoO,
  datBoCucTrang,
  datKhungO,
  doiAnhTrongO,
  doiChoAnh,
  khoPx,
  phongAnhTrongO,
  resetAnhTrongO,
  PHONG_O_MAX,
  PHONG_O_MIN,
  themTrang,
  xoaTrang,
  type AlbumDoc,
  type AnhVao,
  type ViTriO,
} from '../../lib/album';
import type { CollageDoc } from '../../lib/collage';
import { ALBUM_LAYOUTS } from '../../lib/layoutCatalog';
import { cellRect, tilePhoto, type CollagePhotoSource } from '../../lib/collage';
import { isCanvas, toPlainParams, type Photo } from '../../lib/types';
import { registerDropZone } from '../../lib/dropRouter';
import { useStore } from '../../store/useStore';
import { useAlbumStore, type TrangThaiLuu } from '../../store/useAlbumStore';
import type { MucAlbum } from '../../lib/albumPersist';
import { AlbumPage } from './AlbumPage';
import type { CuChiAnhO } from './AlbumCell';
import { AlbumSetupDialog } from './AlbumSetupDialog';
import { AlbumExportDialog } from './AlbumExportDialog';
import { beginAlbumDrag, subscribeAlbumDrag } from '../../lib/albumDrag';

/* ================================================================================================
 * ĐO KHUNG — trang phải vừa khung, và khung đổi theo cửa sổ
 * ============================================================================================== */

/**
 * Khổ khung đang có, đo bằng `ResizeObserver`.
 *
 * Không dùng `window.innerWidth`: app phóng giao diện bằng CSS `zoom`, nên kích thước viewport
 * KHÔNG bằng kích thước phần tử (cùng bẫy đã ghi ở `zoneAt` của `dropRouter.ts`).
 * `getBoundingClientRect` thì đo trong đúng hệ toạ độ mà bố cục đang dùng.
 */
function useKhungDo(): [(el: HTMLDivElement | null) => void, { w: number; h: number }] {
  const [kho, setKho] = React.useState({ w: 0, h: 0 });
  const roRef = React.useRef<ResizeObserver | null>(null);
  /* REF CALLBACK, KHÔNG PHẢI `useRef` + `useLayoutEffect([])` (vá 05/09, gate `check:album`
     LU-2 bắt được: «editor hiện NGAY: có ô trên trang — 0 ô»). `<AlbumScreen>` mount từ lúc
     app lên và trả `null` cho tới khi mở màn, nên một layout effect chạy MỘT lần ở lần commit
     đầu thấy `ref.current === null`, ra về, và không bao giờ quan sát cái khung xuất hiện sau —
     `khung` kẹt 0×0 ⇒ `disp.w = 0` ⇒ `<AlbumPage>` không được vẽ. Ref callback thì React gọi
     đúng lúc phần tử MOUNT (và với `null` lúc unmount), nên đo được cái khung của lần mở này,
     lần mở sau, và của quyển khác. */
  const ref = React.useCallback((el: HTMLDivElement | null) => {
    roRef.current?.disconnect();
    roRef.current = null;
    if (!el) return;
    const doLai = (): void => {
      const r = el.getBoundingClientRect();
      setKho((cu) => (Math.abs(cu.w - r.width) < 1 && Math.abs(cu.h - r.height) < 1 ? cu : { w: r.width, h: r.height }));
    };
    const ro = new ResizeObserver(doLai);
    ro.observe(el);
    roRef.current = ro;
    doLai();
  }, []);
  return [ref, kho];
}

/** Thu một trang khổ `w×h` px in vào khung `bw×bh` px màn hình, chừa lề. */
function vuaKhung(w: number, h: number, bw: number, bh: number): { w: number; h: number } {
  if (w <= 0 || h <= 0 || bw <= 0 || bh <= 0) return { w: 0, h: 0 };
  const k = Math.min(bw / w, bh / h);
  return { w: Math.max(1, Math.floor(w * k)), h: Math.max(1, Math.floor(h * k)) };
}

/* ================================================================================================
 * THU NHỎ MỘT TRANG — dải trang bên trái
 * ============================================================================================== */

function TrangThuNho({
  album,
  idx,
  rong,
  photos,
  dangMo,
  onMo,
  hanhDong,
}: {
  album: AlbumDoc;
  idx: number;
  rong: number;
  photos: Readonly<Record<string, Photo | undefined>>;
  dangMo: boolean;
  onMo: () => void;
  /** Hành động của CHÍNH trang này — vẽ ngay trên ô, hiện khi rê chuột hoặc khi trang đang mở. */
  hanhDong?: React.ReactNode;
}): React.ReactElement | null {
  const trang = album.trang[idx];
  if (!trang) return null;
  const px = khoPx(album);
  const d = vuaKhung(px.w, px.h, rong, rong);
  /* ⚠ `<div>` chứ KHÔNG `<button>` bọc ngoài (đổi 07/09 v9). Hành động của trang nay nằm TRÊN ô,
     và một `<button>` trong một `<button>` là HTML không hợp lệ — React 19 in cảnh báo mỗi lượt
     vẽ, còn trình duyệt thì tự đóng thẻ ngoài trước thẻ trong, làm cú bấm rơi sai chỗ. Vùng bấm
     «mở trang» vì thế là một `<button>` phủ kín ô, nằm DƯỚI hàng hành động theo thứ tự z. */
  return (
    <div
      className={cn(
        'group/trang relative flex shrink-0 flex-col items-center gap-1 rounded-chip p-1 transition-colors',
        dangMo ? 'bg-brand-tint' : 'hover:bg-sunken',
      )}
    >
      <div
        className="relative overflow-hidden bg-surface shadow-flat"
        style={{ width: d.w, height: d.h }}
      >
        {trang.doc.cells.map((cell, i) => {
          const tile = trang.doc.tiles[i];
          if (!tile) return null;
          const box = cellRect(cell, d.w, d.h, trang.doc.gutter);
          const p = tilePhoto(tile, photos);
          return (
            <div
              key={`${trang.id}-mini-${i}`}
              className="absolute overflow-hidden bg-sunken"
              style={{ left: box.x, top: box.y, width: box.w, height: box.h }}
            >
              {p?.thumbUrl ? (
                <img src={p.thumbUrl} alt="" className="h-full w-full object-cover" draggable={false} />
              ) : null}
            </div>
          );
        })}
      </div>
      <span className="text-mono-sm text-ink-soft">{idx + 1}</span>
      {/* Vùng bấm mở trang — phủ kín ô, KHÔNG bọc hành động (xem chú thích trên). */}
      <button
        type="button"
        onClick={onMo}
        aria-current={dangMo}
        aria-label={String(idx + 1)}
        className="absolute inset-0 rounded-chip"
      />
      {/* HÀNH ĐỘNG CỦA TRANG, TRÊN CHÍNH TRANG (07/09 v9, lệnh Boss «các nút add page, duplicate
          page… cần plan design lại kiểu khác»). Trước hôm nay năm nút ấy là một cụm icon 20px
          không nhãn, bọc dòng ở chân cột 140 px — không nút nào nói nó tác động lên TRANG NÀO, và
          câu trả lời («trang đang mở») là thứ phải suy ra. Nay chúng đứng trên đúng ô chúng sửa,
          hiện khi rê chuột hoặc khi trang ấy đang mở, nên câu hỏi ấy không còn phải hỏi. */}
      {/* ⚠ HÀNG NÀY KHÔNG ĐƯỢC PHỦ LÊN ẢNH (sửa 07/09 v11). Bản trước đặt nó `absolute … top-1`
          trên chính ô, và Boss chụp lại: bốn nút che mất đúng phần đầu tấm ảnh — tức che mất thứ
          duy nhất giúp nhận ra trang ấy là trang nào. Nay nó là một HÀNG THẬT nằm DƯỚI ô, cùng
          cột với số trang; ô giữ nguyên khổ, và dải trang chỉ cao thêm đúng một hàng nút 24 px.
          Vẫn ẩn cho tới khi rê chuột hoặc trang đang mở — nhưng nay chỗ nó chiếm được TRỪ SẴN
          (`min-h`), nếu không cả dải nhảy lên xuống mỗi lần con trỏ đi ngang. */}
      {hanhDong ? (
        <div
          className={cn(
            'flex min-h-control-sm items-center justify-center gap-0.5 transition-opacity',
            dangMo ? 'opacity-100' : 'opacity-0 group-hover/trang:opacity-100 focus-within:opacity-100',
          )}
        >
          {hanhDong}
        </div>
      ) : null}
    </div>
  );
}

/* ================================================================================================
 * DÒNG «ĐÃ LƯU» — một câu ngắn, đọc từ `trangThaiLuu` của store (05/09, feedback 4.2 bước 5)
 * ============================================================================================== */

function chuTrangThaiLuu(
  t: ReturnType<typeof useT>,
  trangThai: TrangThaiLuu,
  luuLuc: number | null,
): { chu: string; canhBao: boolean } | null {
  switch (trangThai) {
    case 'cho':
    case 'dang-ghi':
      return { chu: t('Saving…'), canhBao: false };
    case 'da-ghi': {
      const gio = luuLuc
        ? new Date(luuLuc).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
        : '';
      return { chu: gio ? t('Saved {time}', { time: gio }) : t('Saved'), canhBao: false };
    }
    case 'loi':
      return { chu: t('Could not save — check disk space'), canhBao: true };
    /* NỬA LƯU KHÔNG ĐƯỢC HIỆN THÀNH «ĐÃ LƯU» (AUD-003). File quyển đã ra đĩa, mục lục thì
       chưa — nói đúng cả hai nửa, vì hậu quả người dùng gặp là quyển vắng mặt trong danh sách
       chứ không phải mất công sửa. */
    case 'loi-chi-muc':
      return { chu: t('Saved to disk, but the album list was not updated'), canhBao: true };
    case 'khong-ghi-duoc':
      return { chu: t('Not saved — autosave needs the desktop app'), canhBao: true };
    default:
      return null;
  }
}

/* ================================================================================================
 * MÀN CHÍNH
 * ============================================================================================== */

export function AlbumScreen(): React.ReactElement | null {
  const t = useT();

  /* Selector NGUYÊN THUỶ hoặc `useShallow` — luật `check:selectors`. `album` là một object nhưng
     nó là object CÓ SẴN trong store (không dựng mới mỗi lần chạy selector), nên nó an toàn. */
  const dangMo = useAlbumStore((s) => s.dangMo);
  const album = useAlbumStore((s) => s.album);
  const trangIdx = useAlbumStore((s) => s.trangIdx);
  const oDangChon = useAlbumStore((s) => s.oDangChon);
  const canUndo = useAlbumStore((s) => s.canUndo);
  const canRedo = useAlbumStore((s) => s.canRedo);
  const danhSach = useAlbumStore((s) => s.danhSach);
  const quetChay = useAlbumStore((s) => s.quetMat.chay);
  const quetXong = useAlbumStore((s) => s.quetMat.xong);
  const quetTong = useAlbumStore((s) => s.quetMat.tong);
  const quetHuy = useAlbumStore((s) => s.quetMat.huy);
  const trangThaiLuu = useAlbumStore((s) => s.trangThaiLuu);
  const loiGhi = useAlbumStore((s) => s.loiGhi);
  const luuLuc = useAlbumStore((s) => s.luuLuc);

  const { photos, photoIds, selectedIds, buoiId, buois, outputDir } = useStore(
    useShallow((s) => ({
      photos: s.photos,
      photoIds: s.photoIds,
      selectedIds: s.selectedIds,
      buoiId: s.buoiId,
      buois: s.buois,
      outputDir: s.outputDir,
    })),
  );

  const [hopDung, setHopDung] = React.useState(false);
  const [hopXuat, setHopXuat] = React.useState(false);
  const [duongDan, setDuongDan] = React.useState(true);
  /** Bảng «Thiết kế trang» đang mở hay không — một popover, không phải một panel thường trực. */
  const [moThietKe, setMoThietKe] = React.useState(false);
  const [oReQua, setOReQua] = React.useState<ViTriO | null>(null);
  const [loi, setLoi] = React.useState<string | null>(null);
  /** Thẻ album đang hỏi «xoá?» — ở đây chứ không trong danh sách, để phím Escape biết mà nhường. */
  const [hoiXoa, setHoiXoa] = React.useState<string | null>(null);
  const [hoiBoLuu, setHoiBoLuu] = React.useState(false);

  const [khungRef, khung] = useKhungDo();

  /* ── nguồn ảnh ─────────────────────────────────────────────────────────────────────────── */

  /** MỌI ảnh thật đang mở (bỏ canvas/collage — chúng không có file để đặt vào ô album). */
  const anhThuVien = React.useMemo(
    () =>
      photoIds
        .map((id) => photos[id])
        .filter((p): p is Photo => !!p && !isCanvas(p) && !!p.path),
    [photoIds, photos],
  );

  /** Ảnh THẬT của buổi đang mở; không mở buổi nào thì là cả thư viện. */
  const anhCuaBuoi = React.useMemo(
    () => (buoiId ? anhThuVien.filter((p) => p.buoiId === buoiId) : anhThuVien),
    [anhThuVien, buoiId],
  );

  /* ── THÊM ẢNH TỪ TRONG MÀN ALBUM (05/09, feedback 4.2 bước 2/4) ─────────────────────────
     Trước đây đường duy nhất là hai nút Mở/Thêm ảnh trên header, mà không một chữ nào trên màn
     album chỉ tới đó: thư viện rỗng ⇒ hộp dựng album khoá cả ba nguồn, nút Tạo mờ, và người
     dùng đứng trước một cái hộp không có cửa. Đi đúng cửa `pickFiles` + `addPhotos` của app
     (ảnh vào thư viện, mang nhãn buổi đang mở nếu có) — không có kho ảnh riêng cho album.
     `pickFiles` phải được gọi NGAY trong handler bấm (bản trình duyệt cần cử chỉ người dùng),
     nên hàm này không `await` gì trước nó. */
  const themAnh = React.useCallback((): void => {
    void (async () => {
      try {
        const lo = await pickFiles();
        if (lo.cancelled || !lo.paths.length) return;
        useStore.getState().addPhotos(lo.paths);
      } catch (e) {
        setLoi(e instanceof Error ? e.message : String(e));
      }
    })();
  }, []);

  const khoAnhMap = useAlbumStore((s) => s.khoAnh);
  const matMap = useAlbumStore((s) => s.mat);

  const toAnhVao = React.useCallback(
    (p: Photo): AnhVao => ({
      photoId: p.id,
      w: khoAnhMap[p.id]?.w ?? null,
      h: khoAnhMap[p.id]?.h ?? null,
    }),
    [khoAnhMap],
  );

  const anhGiu = React.useMemo(
    () => anhCuaBuoi.filter((p) => p.cull === 'pick').map(toAnhVao),
    [anhCuaBuoi, toAnhVao],
  );
  const anhChon = React.useMemo(
    () =>
      selectedIds
        .map((id) => photos[id])
        .filter((p): p is Photo => !!p && !isCanvas(p) && !!p.path)
        .map(toAnhVao),
    [selectedIds, photos, toAnhVao],
  );
  /** Cả buổi đang mở (chỉ có nghĩa khi có buổi) và CẢ THƯ VIỆN — hai nguồn khác nhau thật sự. */
  const anhBuoi = React.useMemo(() => anhCuaBuoi.map(toAnhVao), [anhCuaBuoi, toAnhVao]);
  const anhTatCa = React.useMemo(() => anhThuVien.map(toAnhVao), [anhThuVien, toAnhVao]);

  /** Khay ảnh bên phải: ưu tiên ảnh GIỮ; buổi chưa cull thì cả buổi. */
  const khay = React.useMemo(
    () => (anhCuaBuoi.some((p) => p.cull === 'pick') ? anhCuaBuoi.filter((p) => p.cull === 'pick') : anhCuaBuoi),
    [anhCuaBuoi],
  );

  /** Nguồn cho đường xuất — `path` + `params` PHẲNG, đúng hình `CollagePhotoSource`. */
  const nguonXuat = React.useMemo(() => {
    const ra: Record<string, CollagePhotoSource | undefined> = {};
    if (!album) return ra;
    for (const id of anhTrongAlbum(album)) {
      const p = photos[id];
      if (!p || isCanvas(p) || !p.path) continue;
      ra[id] = {
        path: p.path,
        params: toPlainParams(p.params),
        srcW: khoAnhMap[id]?.w ?? null,
        srcH: khoAnhMap[id]?.h ?? null,
      };
    }
    return ra;
  }, [album, photos, khoAnhMap]);

  const khoTra = React.useCallback(
    (id: string) => {
      /* KHÔNG rơi về `photo.meta` (R2-004, 08/09): `meta.width/height` là khổ FILE GỐC — đúng con số
         SAI khi ảnh có crop, và nó im lặng nên không ai biết. Chưa đo được thì để `null`: `tileImageRect`
         trả về hộp ô và `object-fit` giữ ảnh không méo, rồi số đo về là tự đúng lại. */
      const k = khoAnhMap[id];
      return k ? { w: k.w, h: k.h } : null;
    },
    /* `photos` rời mảng này từ 12/09: R2-004 đã gỡ vế rơi-về-`photo.meta`, nên thân hàm không
       còn đọc nó — một dep thừa chỉ làm hàm đổi danh tính theo mỗi cú sửa ảnh bất kỳ. */
    [khoAnhMap],
  );

  /* ── kéo-thả nội bộ ────────────────────────────────────────────────────────────────────── */

  React.useEffect(() => {
    if (!dangMo) return;
    return subscribeAlbumDrag((e) => {
      if (e.type === 'move') {
        setOReQua(e.o);
        return;
      }
      if (e.type === 'end') {
        setOReQua(null);
        return;
      }
      const st = useAlbumStore.getState();
      /* MỘT `capNhat` cho cả hoán vị LẪN canh mặt — một thao tác một bước undo (RT-06). Xem
         docstring `canhMatCacO` vì sao không gọi hai lượt. */
      st.capNhat((a) => {
        const sau =
          e.nguon.kind === 'o'
            ? doiChoAnh(a, e.nguon.o, e.o)
            : datAnhVaoO(a, e.o, e.nguon.photoId);
        const cham = e.nguon.kind === 'o' ? [e.nguon.o, e.o] : [e.o];
        return canhMatCacO(sau, cham, khoTra, st.mat);
      });
    });
  }, [dangMo, khoTra]);

  /* ── thả FILE từ Finder vào một ô ──────────────────────────────────────────────────────── */

  React.useEffect(() => {
    if (!dangMo || !album) return;
    return registerDropZone('album-cell', {
      onDrop: ({ paths, client }) => {
        if (!paths.length) return; // bản web chỉ có `files` (không đường dẫn) — xem `DropPayload`
        /* Nạp vào THƯ VIỆN trước, rồi mới đặt vào ô: một ô album chỉ giữ `photoId`, nên một ảnh
           chưa có trong thư viện thì cái khoá ấy chết ngay từ lúc sinh ra. */
        useStore.getState().addPhotos(paths);
        const hit = document
          .elementFromPoint(client.x, client.y)
          ?.closest<HTMLElement>('[data-album-cell]');
        const raw = hit?.dataset.albumCell;
        if (!raw) return;
        const [a, b] = raw.split(':');
        const v: ViTriO = { trangIdx: Number(a), oIdx: Number(b) };
        if (!Number.isInteger(v.trangIdx) || !Number.isInteger(v.oIdx)) return;
        const st = useAlbumStore.getState();
        st.capNhat((cu) => canhMatCacO(datAnhVaoO(cu, v, paths[0] ?? null), [v], khoTra, st.mat));
      },
    });
  }, [dangMo, album, khoTra]);

  /* ── đo khổ + canh mặt cho ảnh của quyển, một lần khi mở ──────────────────────────────── */

  React.useEffect(() => {
    if (!dangMo || !album) return;
    void useAlbumStore.getState().doVaCanhMat(anhTrongAlbum(album));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- chạy khi MỞ một quyển, không đuổi theo từng cú sửa
  }, [dangMo, album?.id]);

  /* ── đo khổ cho ảnh MỚI rơi vào quyển (07/09) ─────────────────────────────────────────────
     Hiệu ứng trên chỉ chạy lúc MỞ quyển, nên mọi tấm kéo vào sau đó không có khổ file và bị
     `tileImageRect` trả về đúng hộp ô — ảnh bóp. Ở đây đuổi theo DANH SÁCH ẢNH của quyển (chuỗi
     id nối lại, nên thêm/bớt/hoán vị mới kích hoạt, còn sửa gutter hay màu nền thì không), và
     `doKhoAnh` tự bỏ qua tấm đã biết khổ nên lượt nào không có ảnh mới là một lượt rỗng. */
  const khoaAnhQuyen = album ? anhTrongAlbum(album).join('|') : '';
  React.useEffect(() => {
    if (!dangMo || !khoaAnhQuyen) return;
    void useAlbumStore.getState().doKhoAnh(khoaAnhQuyen.split('|'));
  }, [dangMo, khoaAnhQuyen]);

  /* ── CHỈNH ẢNH TRONG Ô: DỜI · PHÓNG (07/09) ───────────────────────────────────────────────
     Ba trường `fit`/`zoom`/`offset` của `CollageTile` có từ 23/08 và `tileImageRect` vẽ đúng
     theo chúng, nhưng tới 07/09 không một đường UI nào đặt được — Boss bắt: «đang không phóng
     to, thu nhỏ hay di chuyển được các ảnh được thả vào layout». Đây là hai đường ấy; đường thứ
     ba (thanh trượt + khung hình + Reset) ở cụm điều khiển dưới canvas.

     Cả hai đi qua `capNhatNet` chứ không `capNhat`: một cú kéo bắn hàng chục lượt/giây, mà
     `capNhat` đẩy một bước undo MỖI lượt — đi cửa ấy là một cú kéo xoá sạch ngăn xếp 40 bước.
     `daChotNet` giữ cờ «cử chỉ này đã chốt ảnh cũ chưa»; `keoAnhTrongO` nhận `batDau` từ chính
     cử chỉ nên chỉ cần chuyển tiếp, còn cú lăn thì không có mốc bắt đầu/kết thúc rõ ràng nên
     gom theo THỜI GIAN: hai nấc lăn cách nhau dưới `GOM_LAN_MS` là cùng một bước undo. */
  const GOM_LAN_MS = 600;
  const lanCuoiRef = React.useRef(0);
  /* CỜ «ĐANG RÊ THANH TRƯỢT PHÓNG» — dùng ở tận cụm điều khiển dưới canvas, nhưng khai Ở ĐÂY,
     TRƯỚC `if (!dangMo) return null` phía dưới. React đếm hook theo THỨ TỰ GỌI: một `useRef`
     đứng sau một lệnh return sớm là lượt đóng màn gọi ít hook hơn lượt mở màn, và React ném
     «Rendered more hooks than during the previous render» ngay khi Boss bấm vào Album. Đúng lỗi
     tôi vừa gây ra và Boss chụp lại 07/09 — sửa bằng cách đưa hook lên, không bằng cách bọc thêm
     một component. */
  const dangReoPhong = React.useRef(false);
  const keoAnhTrongO = React.useCallback(
    (c: CuChiAnhO, dx: number, dy: number, batDau: boolean): void => {
      useAlbumStore
        .getState()
        .capNhatNet((a) => doiAnhTrongO(a, c.v, dx, dy, c.box, c.srcW, c.srcH), batDau);
    },
    [],
  );
  const phongAnhBangLan = React.useCallback((c: CuChiAnhO, buoc: number): void => {
    const gio = performance.now();
    const batDau = gio - lanCuoiRef.current > GOM_LAN_MS;
    lanCuoiRef.current = gio;
    const st = useAlbumStore.getState();
    const hienTai = st.album?.trang[c.v.trangIdx]?.doc.tiles[c.v.oIdx]?.zoom ?? 1;
    st.capNhatNet(
      (a) => phongAnhTrongO(a, c.v, hienTai * buoc, c.box, c.srcW, c.srcH),
      batDau,
    );
  }, []);

  /* ── BỎ ẢNH KHỎI Ô ĐANG CHỌN (05/09, feedback 4.2 bước 4) ────────────────────────────────
     `datAnhVaoO(…, null)` có từ 23/08 nhưng không một nút hay phím nào gọi nó — «xoá ảnh khỏi
     ô» là bước chết. Nay: phím Delete/Backspace khi một ô đang chọn, và một nút cùng hàng bố
     cục (đường không-bàn-phím). Ô về rỗng, KHÔNG xoá gì khỏi thư viện — ảnh vẫn nằm trong khay. */
  const oCoAnh =
    !!album &&
    !!oDangChon &&
    oDangChon.trangIdx === trangIdx &&
    !!album.trang[trangIdx]?.doc.tiles[oDangChon.oIdx]?.photoId;
  const boAnhKhoiO = React.useCallback((): void => {
    const st = useAlbumStore.getState();
    const v = st.oDangChon;
    if (!st.album || !v || !st.album.trang[v.trangIdx]?.doc.tiles[v.oIdx]?.photoId) return;
    st.capNhat((a) => datAnhVaoO(a, v, null));
  }, []);

  /* ── phím ──────────────────────────────────────────────────────────────────────────────── */

  React.useEffect(() => {
    if (!dangMo) return;
    const onKey = (e: KeyboardEvent): void => {
      // Phòng thủ cho mai sau: tầng nào đã preventDefault (một handler mới đăng ký trước) thì
      // tầng này đứng yên — đúng phép lịch sự mà vụ ⌘Z-hai-sổ (24/08) dạy.
      if (e.defaultPrevented) return;
      const el = e.target instanceof HTMLElement ? e.target : null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return;
      const st = useAlbumStore.getState();
      /* ESCAPE ĐI LÙI MỘT NẤC, đúng như nút «‹» (05/09): trong editor ⇒ về «Tất cả album»
         (`dongAlbum`, chốt lượt ghi cuối); ở danh sách ⇒ đóng màn về Retouch. Hộp thoại đang mở
         hay popover hỏi-xoá đang treo thì nhường — Escape lúc ấy là của chúng. */
      if (e.key === 'Escape' && !hopDung && !hopXuat && !hoiXoa) {
        if (st.album) st.dongAlbum();
        else st.dongManAlbum();
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) st.redo();
        else st.undo();
        return;
      }
      if (!st.album) return;
      if ((e.key === 'Delete' || e.key === 'Backspace') && st.oDangChon) {
        e.preventDefault();
        boAnhKhoiO();
        return;
      }
      if (e.key === 'ArrowRight' || e.key === 'PageDown') st.chonTrang(st.trangIdx + 1);
      if (e.key === 'ArrowLeft' || e.key === 'PageUp') st.chonTrang(st.trangIdx - 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [dangMo, hopDung, hopXuat, hoiXoa, boAnhKhoiO]);

  if (!dangMo) return null;

  const buoi = buois.find((b) => b.id === buoiId) ?? null;
  const tenGoiY = buoi ? `Album ${buoi.tenKhach} ${buoi.ngayChup}`.trim() : 'Album';
  const chuLuu = album ? chuTrangThaiLuu(t, trangThaiLuu, luuLuc) : null;

  const px = album ? khoPx(album) : { w: 1, h: 1 };
  const disp = vuaKhung(px.w, px.h, Math.max(0, khung.w - 32), Math.max(0, khung.h - 32));
  const trang = album?.trang[trangIdx] ?? null;

  /* Ô ĐANG CHỌN, gói đủ bộ số để cụm điều khiển dưới canvas gọi thẳng `doiAnhTrongO`/
     `phongAnhTrongO` — cùng `CuChiAnhO` mà cử chỉ chuột gửi lên, nên nút bấm và cú kéo đi CHUNG
     một đường và không thể lệch luật kẹp biên nhau. Hộp ô tính bằng ĐÚNG `cellRect` trên khổ
     hiển thị mà `AlbumPage` dùng — hai phép tính khác nhau cho cùng một ô là hai hệ toạ độ. */
  const tileChon =
    trang && oDangChon && oDangChon.trangIdx === trangIdx
      ? (trang.doc.tiles[oDangChon.oIdx] ?? null)
      : null;
  const cuChiOChon: CuChiAnhO | null = (() => {
    if (!trang || !oDangChon || !tileChon?.photoId) return null;
    const cell = trang.doc.cells[oDangChon.oIdx];
    if (!cell || !(disp.w > 0)) return null;
    const kho = khoAnhMap[tileChon.photoId];
    return {
      v: oDangChon,
      box: cellRect(cell, disp.w, disp.h, trang.doc.gutter),
      srcW: kho?.w ?? null,
      srcH: kho?.h ?? null,
    };
  })();

  /* Thanh trượt Phóng của cụm dưới canvas. `onChange` bắn suốt cú rê, `onCommit` bắn một lần
     lúc nhả — nên chỉ lượt ĐẦU của một cú rê được chốt ảnh cũ vào ngăn xếp undo, y như cú kéo
     chuột trong ô. Bấm thẳng vào rãnh (chỉ có `onCommit`, không `onChange`) vẫn ra `batDau` =
     true, tức vẫn là một bước hoàn tác đầy đủ.
     `dangReoPhong` là REF nên phải khai TRƯỚC `if (!dangMo) return null` — xem chỗ khai nó. */
  const phongOChon = (v: number, dangReo: boolean): void => {
    if (!cuChiOChon) return;
    const batDau = !dangReoPhong.current;
    dangReoPhong.current = dangReo;
    useAlbumStore
      .getState()
      .capNhatNet(
        (a) => phongAnhTrongO(a, cuChiOChon.v, v, cuChiOChon.box, cuChiOChon.srcW, cuChiOChon.srcH),
        batDau,
      );
  };

  /** Ghi một thay đổi vào `doc` của TRANG ĐANG MỞ. Một đường duy nhất cho cả bốn núm thiết kế —
      bốn đường riêng là bốn chỗ có thể quên `capNhat` (tức quên cả undo lẫn lượt ghi đĩa). */
  const datDoc = (f: (d: CollageDoc) => CollageDoc): void => {
    useAlbumStore.getState().capNhat((a) => {
      const tr = a.trang[trangIdx];
      if (!tr) return a;
      const ds = a.trang.slice();
      ds[trangIdx] = { ...tr, doc: f(tr.doc) };
      return { ...a, trang: ds };
    });
  };

  /** Nhân bản một trang: thêm một trang RỖNG rồi chép bố cục + ảnh sang. Đi qua `themTrang` để
      trang mới luôn có `id` mới và luôn đúng khổ hiện hành. Tách thành hàm vì nay MỖI ô trang
      gọi nó với chỉ số của chính nó, không còn một nút chung cho «trang đang mở». */
  const nhanBanTrang = (idx: number): void => {
    useAlbumStore.getState().capNhat((a) => {
      const nguon = a.trang[idx];
      if (!nguon) return a;
      const sau = themTrang(a, idx);
      const moi = sau.trang[idx + 1];
      if (!moi) return sau;
      const chep = sau.trang.slice();
      chep[idx + 1] = {
        ...moi,
        doc: {
          ...nguon.doc,
          cells: nguon.doc.cells.map((c) => ({ ...c })),
          tiles: nguon.doc.tiles.map((x) => ({ ...x })),
        },
      };
      return { ...sau, trang: chep };
    });
  };

  return (
    /* `role="dialog" aria-modal="true"` KHÔNG phải trang trí (24/08): đây là đúng selector mà
       `useShortcuts.modalOpen()`, Viewer (giữ phím \) và DesignPanel (U/V/T, nudge) cùng hỏi để
       NHẢ bảng phím Retouch — lệ đã ghi thành văn ở ShortcutsOverlay. Thiếu nó thì cả bảng phím
       sống sau lưng màn album: một cú ⌘Z gỡ HAI sổ lịch sử (album + retouch — có thể là nguyên
       một lượt cull 300 tấm, không lấy lại được vì cú đè của chonBuoi không phải bước undo),
       mũi tên lật trang kiêm đổi ảnh kéo theo /preview 45 MP, ⌘E lặng lẽ nổ một lô xuất. */
    <div
      role="dialog"
      aria-modal="true"
      aria-label={album ? album.ten : t('Albums')}
      className="fixed inset-x-0 bottom-0 top-shell-header z-40 flex flex-col bg-canvas"
    >
      {/* ── THANH TRÊN ĐÃ GỠ (07/09 v8, lệnh Boss «bỏ luôn phần header của album») ─────────
          Nó nhắc lại thứ header chung đã nói: ở màn danh sách nó chỉ mang chữ «Tất cả album» +
          một số đếm, ngay dưới một nút «Album» đang sáng. Nay:
            · đường quay lại là MỘT mũi tên nhỏ cạnh nút tab «Album» ở header chung (`App.tsx`),
              chỉ hiện khi đang trong màn album — đúng lệnh «nút quay lại chỉ cần hiển thị là icon
              quay lại nhỏ ở kế bên nút tab Album»;
            · «Album mới» xuống làm Ô ĐẦU TIÊN của lưới, không còn là nút ở thanh trên;
            · công cụ của editor (hoàn tác · làm lại · thước · canh mặt · xuất) xuống một dải nằm
              NGAY TRÊN canvas — lệnh «mấy cái chức năng canh mặt hay hiện thước đo cần chuyển
              thành các nút chức năng gần canvas chứ ko để ở header». */}
      {/* ── TIẾN ĐỘ QUÉT MẶT + NÚT HUỶ (mũi HUỶ-QUÉT, 30/08) ─────────────────────────────
          Quét cả quyển là việc DÀI: một album cưới có hàng trăm ảnh, mỗi ảnh một lượt
          `/landmarks` nối đuôi. Trước mũi này thanh tiến độ chạy mà KHÔNG có đường thoát —
          người dùng lỡ bấm «Canh mặt» trên quyển 300 tấm thì chỉ còn cách ngồi đợi.

          KHUÔN LẤY NGUYÊN từ nút Dừng lô xuất ⌘E trên `Header.tsx` (mũi VIDEOPLAYER, cùng đợt),
          thứ chính nó lấy từ nút Dừng của MiniMax: `IconButton` `sm` + `ghost` + `SquareStop`,
          mờ đi khi đang dừng, `title` nói rõ DỪNG CÁI GÌ. KHÔNG bịa kiểu nút mới — ba chỗ dừng
          việc trong app phải trông như nhau thì mắt mới nhận ra chúng là cùng một hành động.

          Con số «12/240» đứng cạnh thanh vì một thanh trơn không trả lời được câu hỏi thật của
          người đang cân nhắc bấm Huỷ: «còn bao lâu nữa?». Khi đã bấm thì chính chỗ ấy đổi thành
          «Đang dừng…» — khoảng giữa cú bấm và lúc lời gọi đang bay bung ra là có thật, và một
          khoảng im lặng là thứ khiến người ta bấm thêm ba lần nữa. */}
      {quetChay ? (
        <div className="flex shrink-0 items-center gap-2 px-4 py-2">
          <ProgressBar
            value={quetTong ? (quetXong / quetTong) * 100 : 0}
            size="sm"
            aria-label={t('Fit faces')}
            className="min-w-0 flex-1"
          />
          <span className="shrink-0 text-caption tabular-nums text-ink-soft">
            {quetHuy ? t('Stopping…') : `${quetXong}/${quetTong}`}
          </span>
          <IconButton
            size="sm"
            variant="ghost"
            className="shrink-0"
            aria-label={t('Stop')}
            title={quetHuy ? t('Stopping…') : t('Stop fitting faces')}
            disabled={quetHuy}
            onClick={() => useAlbumStore.getState().huyQuetMat()}
          >
            <SquareStop />
          </IconButton>
        </div>
      ) : null}

      {loi ? (
        <div className="shrink-0 px-4 pb-2">
          <Callout
            tone="error"
            size="sm"
            actions={
              <IconButton aria-label={t('Close')} onClick={() => setLoi(null)}>
                <X />
              </IconButton>
            }
          >
            {loi}
          </Callout>
        </div>
      ) : null}

      {/* ── THÂN ──────────────────────────────────────────────────────────────────────────── */}
      {!album ? (
        <DanhSachAlbum
          danhSach={danhSach}
          photos={photos}
          buois={buois}
          soAnh={anhThuVien.length}
          hoiXoa={hoiXoa}
          onHoiXoa={setHoiXoa}
          onMo={(id) => void useAlbumStore.getState().moAlbum(id)}
          onXoa={(id) => void useAlbumStore.getState().xoaAlbum(id)}
          onMoi={() => setHopDung(true)}
          onThemAnh={themAnh}
        />
      ) : (
        <>
        {/* ── DẢI «CHƯA LƯU ĐƯỢC» (08/09, audit Astra R2-002) ─────────────────────────────────
            Trước 08/09 một lượt ghi hỏng chỉ đổi dòng trạng thái nhỏ ở đầu cột trang, rồi mọi cửa
            rời quyển vẫn thay `album` trong bộ nhớ và xoá ngăn xếp undo — bản sửa biến mất, mà
            màn hình kế tiếp lại nói «Đã lưu». Nay các cửa ấy TỪ CHỐI rời, và đây là chỗ nói ra
            điều đó cùng hai đường thoát.
            BỎ THAY ĐỔI PHẢI LÀ MỘT CÚ BẤM CHỦ ĐỘNG — không có nút này thì người dùng kẹt trong
            quyển, còn tự bỏ giúp họ thì lại đúng cái lỗi vừa sửa. */}
        {loiGhi && loiGhi.id === album.id ? (
          <div className="shrink-0 px-4 pt-3">
            <Callout
              tone="error"
              size="xs"
              actions={
                <>
                  <Button size="sm" variant="primary" onClick={() => useAlbumStore.getState().thuLuuLai()}>
                    {t('Try saving again')}
                  </Button>
                  {/* Cùng khuôn với hộp xác nhận xoá album ở màn danh sách: `PopoverAnchor` giữ
                      chỗ, `ConfirmPopover` là NỘI DUNG. Bỏ thay đổi là việc không lùi được nên nó
                      phải hỏi lại — cùng hạng với xoá một quyển. */}
                  <PopoverAnchor
                    placement="down"
                    onDismiss={() => setHoiBoLuu(false)}
                    popover={
                      hoiBoLuu ? (
                        <ConfirmPopover
                          title={t('Discard the unsaved changes?')}
                          detail={t('The edits since the last successful save will be gone. The album on disk keeps its previous version.')}
                          confirmLabel={t('Discard changes')}
                          cancelLabel={t('Cancel')}
                          onCancel={() => setHoiBoLuu(false)}
                          onConfirm={() => {
                            setHoiBoLuu(false);
                            useAlbumStore.getState().boThayDoiChuaGhi();
                          }}
                        />
                      ) : null
                    }
                  >
                    <Button size="sm" variant="ghost" onClick={() => setHoiBoLuu((v) => !v)}>
                      {t('Discard changes')}
                    </Button>
                  </PopoverAnchor>
                </>
              }
            >
              {t('This album could not be saved — your changes are still here, but not on disk yet.')}
            </Callout>
          </div>
        ) : null}

        <div className="flex min-h-0 flex-1">
          {/* DẢI TRANG — nay là NƠI DUY NHẤT nói «quyển nào, lưu chưa» (07/09 v9).
              Dải công cụ ngang trên canvas đã gỡ: Boss đọc nó thành một header thứ hai, và đúng
              vậy — nó là một thanh ngang, cao bằng một header, nằm ngay dưới header thật.
              Tên quyển và trạng thái lưu về đầu cột trang, chỗ vốn đã là «vùng tài liệu». */}
          <div className="flex w-[152px] shrink-0 flex-col border-r border-hairline bg-surface">
            <div className="flex min-w-0 flex-col gap-0.5 border-b border-hairline px-3 py-2">
              <span className="min-w-0 truncate text-body-md text-ink" title={album.ten}>{album.ten}</span>
              {chuLuu ? (
                <span
                  data-album-luu={trangThaiLuu}
                  className={cn('truncate text-caption tabular-nums', chuLuu.canhBao ? 'text-warn-ink' : 'text-ink-soft')}
                >
                  {chuLuu.chu}
                </span>
              ) : null}
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto p-2">
              <div className="flex flex-col items-center gap-2">
                {album.trang.map((tr, i) => (
                  <TrangThuNho
                    key={tr.id}
                    album={album}
                    idx={i}
                    rong={104}
                    photos={photos}
                    dangMo={i === trangIdx}
                    onMo={() => useAlbumStore.getState().chonTrang(i)}
                    hanhDong={(
                      <>
                        <IconButton
                          size="sm"
                          aria-label={t('Duplicate page')}
                          title={t('Duplicate page')}
                          onClick={() => nhanBanTrang(i)}
                        >
                          <Copy />
                        </IconButton>
                        <IconButton
                          size="sm"
                          aria-label={t('Move page up')}
                          title={t('Move page up')}
                          disabled={i <= 0}
                          onClick={() => {
                            useAlbumStore.getState().capNhat((a) => chuyenTrang(a, i, i - 1));
                            useAlbumStore.getState().chonTrang(i - 1);
                          }}
                        >
                          <ArrowUp />
                        </IconButton>
                        <IconButton
                          size="sm"
                          aria-label={t('Move page down')}
                          title={t('Move page down')}
                          disabled={i >= album.trang.length - 1}
                          onClick={() => {
                            useAlbumStore.getState().capNhat((a) => chuyenTrang(a, i, i + 1));
                            useAlbumStore.getState().chonTrang(i + 1);
                          }}
                        >
                          <ArrowDown />
                        </IconButton>
                        <IconButton
                          size="sm"
                          aria-label={t('Delete page')}
                          title={t('Delete page')}
                          disabled={album.trang.length <= 1}
                          onClick={() => useAlbumStore.getState().capNhat((a) => xoaTrang(a, i))}
                        >
                          <Trash2 />
                        </IconButton>
                      </>
                    )}
                  />
                ))}
              </div>
            </div>
            {/* MỘT nút, CÓ CHỮ. Bốn nút kia đã về đúng trang chúng sửa, nên chân cột chỉ còn việc
                duy nhất không thuộc về một trang nào: thêm trang mới. */}
            <div className="shrink-0 border-t border-hairline p-2">
              <Button
                variant="secondary"
                size="sm"
                className="w-full"
                icon={<Plus />}
                onClick={() => useAlbumStore.getState().capNhat((a) => themTrang(a, trangIdx))}
              >
                {t('Add page')}
              </Button>
            </div>
          </div>

          {/* TRANG ĐANG MỞ + BẢNG BỐ CỤC */}
          <div className="flex min-w-0 flex-1 flex-col">
            {/* Dải công cụ ngang ĐÃ GỠ (07/09 v9). Boss: «tôi đã nói tôi ko muốn phần header
                này… vì để ở đó nhìn nó bị trùng với header ở trên và làm cho cảm giác có 2 cái
                header». Đúng: nó là một thanh ngang cao bằng một header, nằm ngay dưới header
                thật. Năm nút của nó nay ở hai chỗ ĐÚNG VAI hơn — tên quyển + trạng thái lưu lên
                đầu cột trang (vùng tài liệu), còn hoàn tác/làm lại/thước/canh mặt/xuất xuống
                thanh dưới, cạnh bảng bố cục, tức cạnh chính thứ chúng tác động. */}
            <div
              ref={khungRef}
              data-drop-zone="album-cell"
              className="flex min-h-0 flex-1 items-center justify-center overflow-hidden p-4"
            >
              {disp.w > 0 ? (
                <AlbumPage
                  album={album}
                  trangIdx={trangIdx}
                  dispW={disp.w}
                  dispH={disp.h}
                  photos={photos}
                  khoAnh={khoAnhMap}
                  oDangChon={oDangChon}
                  oDangReQua={oReQua}
                  hienDuongDan={duongDan}
                  onChonO={(v) => useAlbumStore.getState().chonO(v)}
                  onKeoAnh={keoAnhTrongO}
                  onPhongAnh={phongAnhBangLan}
                />
              ) : null}
            </div>

            <div className="shrink-0 border-t border-hairline bg-surface px-4 py-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-label text-ink-soft">{t('Page layout')}</span>
                {ALBUM_LAYOUTS.map((l) => (
                  <button
                    key={l.id}
                    type="button"
                    title={t(l.label)}
                    aria-label={t(l.label)}
                    onClick={() =>
                      useAlbumStore.getState().capNhat((a) => {
                        const st = useAlbumStore.getState();
                        const sau = datBoCucTrang(a, trangIdx, l);
                        const cham = (sau.trang[trangIdx]?.doc.tiles ?? []).map((_, i) => ({
                          trangIdx,
                          oIdx: i,
                        }));
                        return canhMatCacO(sau, cham, khoTra, st.mat);
                      })
                    }
                    className={cn(
                      'flex h-control-md w-control-md items-center justify-center rounded-control transition-colors',
                      trang?.doc.layoutId === l.id
                        ? 'bg-brand-tint text-brand-ink'
                        : 'bg-sunken text-ink-soft',
                    )}
                  >
                    <BoCucThuNho layout={l} khoW={px.w} khoH={px.h} />
                  </button>
                ))}
                {/* Ô ĐANG CHỌN — hai việc của một ô: bỏ ảnh (Delete) và, khi ô rỗng, lời nhắc
                    cách đặt ảnh vào. Đứng cuối hàng bố cục vì cả hàng nói về TRANG ĐANG MỞ. */}
                {/* NGHĨA CỦA CÚ KÉO KHI CHƯA CHỌN Ô NÀO (08/09, audit Astra §4.5).
                    Cùng một cú kéo có hai nghĩa, và hàng «ô đang chọn» ở dưới chỉ tồn tại KHI đã
                    chọn — nên ở trạng thái mặc định người dùng không có một chữ nào nói cho biết.
                    Câu này lấp đúng chỗ trống ấy, và nó cũng là chỗ nói ra cách VÀO chế độ chỉnh
                    trong ô («bấm một ô»), thứ trước nay phải tự mò ra.
                    Ẩn khi đã chọn ô: lúc ấy hàng dưới nói kỹ hơn, hai câu cùng lúc là nhiễu. */}
                {!(oDangChon && oDangChon.trangIdx === trangIdx) ? (
                  <span className="ml-auto shrink-0 text-label-xs text-ink-mute">
                    {t('Drag a photo to another cell to swap · click a cell to edit the photo inside')}
                  </span>
                ) : null}

                {/* CÔNG CỤ CỦA TRANG ĐANG MỞ — xem chú thích chỗ dải ngang đã gỡ ở trên. */}
                <span className={cn('flex shrink-0 items-center gap-1', oDangChon && oDangChon.trangIdx === trangIdx && 'ml-auto')}>
                  <IconButton size="sm" aria-label={t('Undo')} disabled={!canUndo} onClick={() => useAlbumStore.getState().undo()}>
                    <Undo2 />
                  </IconButton>
                  <IconButton size="sm" aria-label={t('Redo')} disabled={!canRedo} onClick={() => useAlbumStore.getState().redo()}>
                    <Redo2 />
                  </IconButton>
                  <IconButton
                    size="sm"
                    aria-label={t('Trim and safe-margin guides')}
                    aria-pressed={duongDan}
                    onClick={() => setDuongDan(!duongDan)}
                  >
                    <Ruler />
                  </IconButton>
                  {/* ── THIẾT KẾ TRANG (07/09 v11, lệnh Boss «cần có thêm nhiều chức năng để căn
                      chỉnh layout, thiết kế album, hiện tại chỉ đang có Fit face và ruler») ────
                      BỐN NÚM NÀY CÓ THẬT TRONG DỮ LIỆU, không phải bốn nút mới bịa: một trang
                      album LÀ một `CollageDoc`, và `gutter` · `radius` · `border` · `background`
                      là bốn trường của chính nó — cùng bốn trường mà tab Cắt đã chỉnh cho ảnh
                      ghép từ 03/08. Chúng chưa từng có cửa nào ở màn Album, nên người dùng chỉ
                      dựng được bố cục mà không chỉnh được cách nó trông.
                      Đặt trong POPOVER chứ không trải ra thanh dưới: bốn thanh trượt trên một
                      thanh ngang là cách làm thanh ấy thành một bảng điều khiển thứ hai — đúng
                      thứ vừa gỡ khỏi màn này. */}
                  <PopoverAnchor
                    /* MỞ LÊN TRÊN, vì nút này sống trong thanh SÁT ĐÁY cửa sổ (07/09 v11).
                       Bỏ sót nó là bảng thiết kế bung xuống dưới mép màn hình và người dùng chỉ
                       thấy một mẩu — Boss chụp lại đúng ca ấy. `placement="up"` đã có sẵn trong
                       primitive từ 28/08 cho chính họ nút này; lỗi ở đây là quên KHAI, không phải
                       thiếu cơ chế. */
                    placement="up"
                    onDismiss={() => setMoThietKe(false)}
                    popover={moThietKe ? (
                      <div className="flex w-72 flex-col gap-3 rounded-card bg-surface p-4 shadow-raised">
                        <span className="text-title text-ink">{t('Page design')}</span>
                        <Slider
                          label={t('Gutter')}
                          value={trang?.doc.gutter ?? 0}
                          min={0}
                          max={8}
                          step={0.5}
                          format={(v) => `${v.toFixed(1)}%`}
                          onChange={(v) => datDoc((d) => ({ ...d, gutter: v }))}
                          onCommit={(v) => datDoc((d) => ({ ...d, gutter: v }))}
                        />
                        <Slider
                          label={t('Corner radius')}
                          value={trang?.doc.radius ?? 0}
                          min={0}
                          max={50}
                          step={1}
                          format={(v) => `${Math.round(v)}%`}
                          onChange={(v) => datDoc((d) => ({ ...d, radius: v }))}
                          onCommit={(v) => datDoc((d) => ({ ...d, radius: v }))}
                        />
                        {/* Viền: BẬT/TẮT là `border` null hay không — đúng hình dạng dữ liệu. Một
                            viền dày 0 vẫn là «đang bật», và đó là hai trạng thái khác nhau thật. */}
                        <SwitchRow
                          label={t('Cell border')}
                          on={!!trang?.doc.border}
                          onToggle={() => datDoc((d) => ({ ...d, border: d.border ? null : { width: 1.2, color: '#ffffff' } }))}
                        />
                        {trang?.doc.border ? (
                          <Slider
                            label={t('Border width')}
                            value={trang.doc.border.width}
                            min={0.2}
                            max={6}
                            step={0.2}
                            format={(v) => `${v.toFixed(1)}%`}
                            onChange={(v) => datDoc((d) => ({ ...d, border: d.border ? { ...d.border, width: v } : d.border }))}
                            onCommit={(v) => datDoc((d) => ({ ...d, border: d.border ? { ...d.border, width: v } : d.border }))}
                          />
                        ) : null}
                        <ColorPickerPopover
                          label={t('Page background')}
                          value={trang?.doc.background.type === 'color' ? trang.doc.background.color : '#ffffff'}
                          onChange={(hex) => datDoc((d) => ({ ...d, background: { type: 'color', color: hex } }))}
                        />
                        {/* MỘT trang hay MỌI trang — album là thứ người ta muốn đều tay, nên
                            «áp cho mọi trang» phải là một cú bấm, không phải mười lăm cú lặp lại. */}
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => useAlbumStore.getState().capNhat((a) => ({
                            ...a,
                            trang: a.trang.map((tr) => (trang
                              ? { ...tr, doc: { ...tr.doc, gutter: trang.doc.gutter, radius: trang.doc.radius, border: trang.doc.border, background: trang.doc.background } }
                              : tr)),
                          }))}
                        >
                          {t('Apply to all pages')}
                        </Button>
                      </div>
                    ) : null}
                  >
                    <Button
                      variant="secondary"
                      size="sm"
                      icon={<SlidersHorizontal />}
                      aria-expanded={moThietKe}
                      onClick={() => setMoThietKe((v) => !v)}
                    >
                      {t('Page design')}
                    </Button>
                  </PopoverAnchor>
                  <Button
                    variant="secondary"
                    size="sm"
                    icon={<ScanFace />}
                    disabled={quetChay}
                    onClick={() => void useAlbumStore.getState().doVaCanhMat(anhTrongAlbum(album))}
                  >
                    {t('Fit faces')}
                  </Button>
                  <Button variant="primary" size="sm" icon={<Download />} onClick={() => setHopXuat(true)}>
                    {t('Export album')}
                  </Button>
                </span>

              </div>

              {/* ── HÀNG THỨ HAI: ẢNH TRONG Ô ĐANG CHỌN (07/09) ────────────────────────────────
                  DƯỚI CANVAS, KHÔNG ĐÈ LÊN ẢNH. Boss đã bắt đúng lỗi ấy một lần rồi («có nút
                  chức năng làm vầy nó bị che đè lên ảnh»), nên cụm điều khiển của một ô cũng
                  không được nổi lên trên ô. Nó là HÀNG RIÊNG chứ không nối đuôi hàng bố cục:
                  hàng trên nói về TRANG, hàng này nói về MỘT Ô — trộn hai phạm vi vào một hàng
                  là người dùng không biết thanh trượt đang chỉnh cái gì.
                  Hàng chỉ tồn tại khi có ô để chỉnh; không có ô nào chọn thì thanh dưới về đúng
                  một hàng như cũ, không chừa một dải trống. */}
              {oDangChon && oDangChon.trangIdx === trangIdx ? (
                <div className="mt-2 flex flex-wrap items-center gap-3 border-t border-hairline pt-2">
                  <span className="text-label text-ink-soft">
                    {t('Cell {n}', { n: String(oDangChon.oIdx + 1) })}
                  </span>
                  {cuChiOChon && tileChon ? (
                    <>
                      {/* KHUNG HÌNH — hai chữ, không phải hai biểu tượng: «cắt đầy ô» và «thấy
                          trọn ảnh» là hai KẾT QUẢ, và không có cặp glyph nào nói được điều đó mà
                          không phải học. */}
                      <SegmentedControl
                        size="sm"
                        value={tileChon.fit}
                        onChange={(v) =>
                          useAlbumStore
                            .getState()
                            .capNhat((a) => datKhungO(a, cuChiOChon.v, v as 'cover' | 'contain'))
                        }
                        options={[
                          { value: 'cover', label: t('Fill cell') },
                          { value: 'contain', label: t('Whole photo') },
                        ]}
                      />
                      {/* PHÓNG — chỉ có nghĩa ở khung `cover`; ở `contain` ảnh luôn vừa khít nên
                          thanh trượt tắt thay vì biến mất (hàng không nhảy chiều rộng khi đổi
                          khung hình). Cả hai đường `onChange`/`onCommit` đi qua `capNhatNet`:
                          rê một thanh trượt cũng bắn hàng chục lượt như một cú kéo. */}
                      <div className="flex min-w-[168px] flex-1 items-center gap-2">
                        <Slider
                          label={t('Zoom')}
                          disabled={tileChon.fit === 'contain'}
                          value={tileChon.zoom}
                          min={PHONG_O_MIN}
                          max={PHONG_O_MAX}
                          step={0.05}
                          format={(v) => `${v.toFixed(2)}×`}
                          onChange={(v) => phongOChon(v, true)}
                          onCommit={(v) => phongOChon(v, false)}
                        />
                      </div>
                      <IconButton
                        size="sm"
                        aria-label={t('Reset the photo inside this cell')}
                        title={t('Back to fill cell, 1×, centred')}
                        onClick={() =>
                          useAlbumStore.getState().capNhat((a) => resetAnhTrongO(a, cuChiOChon.v))
                        }
                      >
                        <RotateCcw />
                      </IconButton>
                      <span className="text-label-xs text-ink-mute">
                        {t('Drag inside the cell to move · scroll to zoom · drop another photo to replace')}
                      </span>
                    </>
                  ) : (
                    <span className="text-caption text-ink-soft">
                      {t('Cell is empty — pick a photo in the tray and press Enter, or drag it in')}
                    </span>
                  )}
                  <IconButton
                    className="ml-auto"
                    size="sm"
                    aria-label={t('Remove photo from cell')}
                    title={t('Remove the photo from the selected cell (Delete) — it stays in the tray')}
                    disabled={!oCoAnh}
                    onClick={boAnhKhoiO}
                  >
                    <ImageOff />
                  </IconButton>
                </div>
              ) : null}
            </div>
          </div>

          {/* KHAY ẢNH */}
          <div className="flex w-[180px] shrink-0 flex-col border-l border-hairline bg-surface">
            <div className="flex shrink-0 items-center justify-between gap-2 py-1 pl-3 pr-2">
              <span className="text-label text-ink-soft">
                {t('Photos')} · {khay.length}
              </span>
              <IconButton
                size="sm"
                variant="ghost"
                aria-label={t('Add photos…')}
                title={t('Add photos to the library — they land in this tray')}
                onClick={themAnh}
              >
                <ImagePlus />
              </IconButton>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
              {khay.length === 0 ? (
                <p className="px-1 py-2 text-caption text-ink-soft">
                  {t('No photos open — add some, or drop files from Finder onto a cell.')}
                </p>
              ) : null}
              <div className="grid grid-cols-2 gap-2">
                {khay.map((p) => (
                  <div
                    key={p.id}
                    role="button"
                    tabIndex={0}
                    data-album-khay={p.id}
                    title={p.name}
                    aria-label={p.name}
                    onPointerDown={(e) => beginAlbumDrag({ kind: 'khay', photoId: p.id }, e)}
                    onKeyDown={(e) => {
                      /* Đường KHÔNG CHUỘT: chọn một ô rồi Enter trên một ảnh là đặt ảnh đó vào ô.
                         Kéo-thả không bao giờ là đường DUY NHẤT tới một việc. */
                      if (e.key !== 'Enter' || !oDangChon) return;
                      const st = useAlbumStore.getState();
                      const v = oDangChon;
                      st.capNhat((a) => canhMatCacO(datAnhVaoO(a, v, p.id), [v], khoTra, st.mat));
                    }}
                    className="aspect-square overflow-hidden rounded-chip bg-sunken"
                  >
                    {p.thumbUrl ? (
                      <img
                        src={p.thumbUrl}
                        alt=""
                        draggable={false}
                        className="h-full w-full select-none object-cover"
                      />
                    ) : null}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
        </>
      )}

      <AlbumSetupDialog
        open={hopDung}
        onClose={() => setHopDung(false)}
        onCreate={(doc) => useAlbumStore.getState().datAlbum(doc)}
        tenGoiY={tenGoiY}
        buoiId={buoiId}
        tenBuoi={buoi ? buoi.tenKhach || t('Untitled shoot') : null}
        anhGiu={anhGiu}
        anhChon={anhChon}
        anhBuoi={anhBuoi}
        anhTatCa={anhTatCa}
        mat={matMap}
        onThemAnh={themAnh}
      />

      {album ? (
        <AlbumExportDialog
          open={hopXuat}
          onClose={() => setHopXuat(false)}
          album={album}
          nguon={nguonXuat}
          thuMucGoiY={outputDir}
          onLoi={setLoi}
        />
      ) : null}
    </div>
  );
}

/* ================================================================================================
 * MÀN CHỌN ALBUM
 * ============================================================================================== */

/** «sửa lúc» của một thẻ: hôm nay thì giờ, khác ngày thì ngày — một cụm ngắn, không phải câu. */
function lucSua(ms: number): string {
  if (!ms) return '';
  const d = new Date(ms);
  const cungNgay = d.toDateString() === new Date().toDateString();
  return cungNgay
    ? d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
    : d.toLocaleDateString();
}

/*
 * DỰNG LẠI 05/09 (feedback 4.2): thẻ và màn trống phải NÓI BƯỚC TIẾP THEO trong một câu.
 *
 *   · Màn trống: một câu đổi theo thư viện — có ảnh thì «{n} ảnh đang mở — album xếp chúng
 *     thành trang in» + nút CHÍNH «Album mới»; chưa có ảnh thì «mở ảnh của buổi trước đã» + nút
 *     CHÍNH «Thêm ảnh…» (đường đi thật, không phải một nút dẫn vào hộp khoá) và «Album mới» phụ.
 *   · Thẻ: một hàng đầy bề ngang trong một cột giữa (`max-w-3xl`) — bản cũ là lưới thẻ 260 px
 *     nên một quyển nằm lẻ loi góc trái, ba phần tư màn trống (ảnh Đại ca). Dòng phụ mang «3
 *     trang · 12 ảnh · Cưới An-Bình · sửa 14:02»; mũi tên «›» nói «bấm là mở». Xoá đi qua
 *     `ConfirmPopover` — luật §Đ: nút phá huỷ không được là một cú bấm trơn.
 */
/**
 * BA MẬT ĐỘ CỦA MÀN DANH SÁCH ALBUM (07/09 v8, lệnh Boss).
 *
 * Lớp lưới phải VIẾT THẲNG, không ghép chuỗi: Tailwind chỉ sinh CSS cho class nó ĐỌC ĐƯỢC trong
 * mã nguồn, nên `grid-cols-${n}` là một class không bao giờ tồn tại (cùng bài học đã ghi ở
 * `HubTongQuan`). Hai bậc lưới xuống 2 cột ở cửa sổ hẹp: một thẻ 4/3 ở 1024 px chia sáu là 150 px,
 * hẹp hơn cả cái tên nó phải mang.
 */
type KieuLuoi = 'l5' | 'l6' | 'ds';
const LUOI_LOP: Record<'l5' | 'l6', string> = {
  l5: 'grid-cols-2 @min-[720px]:grid-cols-3 @min-[1000px]:grid-cols-5',
  l6: 'grid-cols-2 @min-[720px]:grid-cols-4 @min-[1000px]:grid-cols-6',
};
/** Thói quen của người dùng, không phải trạng thái dữ liệu ⇒ `localStorage`, không vào store. */
const KHOA_LUOI = 'sky.album.luoi.v1';
function docLuoi(): KieuLuoi {
  try {
    const v = localStorage.getItem(KHOA_LUOI);
    return v === 'l5' || v === 'l6' || v === 'ds' ? v : 'l5';
  } catch {
    return 'l5';
  }
}

function DanhSachAlbum({
  danhSach,
  buois,
  soAnh,
  photos,
  hoiXoa,
  onHoiXoa,
  onMo,
  onXoa,
  onMoi,
  onThemAnh,
}: {
  /* Dùng thẳng `MucAlbum` thay vì chép lại hình dáng của nó: bản chép tay đã lỗi thời ngay lượt
     thêm trường `bia` (08/09) và TypeScript không kêu, vì một object thừa trường vẫn khớp một
     kiểu ít trường hơn. */
  danhSach: readonly MucAlbum[];
  photos: Readonly<Record<string, Photo | undefined>>;
  buois: readonly BuoiChup[];
  /** Số ảnh thật đang mở trong thư viện — quyết định câu và nút chính của màn trống. */
  soAnh: number;
  hoiXoa: string | null;
  onHoiXoa: (id: string | null) => void;
  onMo: (id: string) => void;
  onXoa: (id: string) => void;
  onMoi: () => void;
  onThemAnh: () => void;
}): React.ReactElement {
  const t = useT();
  const [luoi, setLuoi] = React.useState<KieuLuoi>(docLuoi);
  const datLuoi = (v: KieuLuoi): void => {
    setLuoi(v);
    try { localStorage.setItem(KHOA_LUOI, v); } catch { /* chế độ riêng tư — không sao, mất trí nhớ thôi */ }
  };
  if (!danhSach.length) {
    const coAnh = soAnh > 0;
    return (
      <div className="flex min-h-0 flex-1 items-center justify-center p-8" data-album-trong={coAnh ? 'co-anh' : 'khong-anh'}>
        <div className="flex max-w-sm flex-col items-center gap-3 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-card bg-brand-tint text-brand-ink">
            <BookOpen className="size-5" />
          </span>
          <span className="text-title text-ink">{t('No albums yet')}</span>
          <span className="text-body text-ink-soft">
            {coAnh
              ? t('{n} photos are open — an album lays them onto printable pages.', { n: String(soAnh) })
              : t('Open the shoot’s photos first — an album is built from them.')}
          </span>
          <div className="flex items-center gap-2">
            {coAnh ? (
              <Button variant="primary" icon={<Plus />} onClick={onMoi}>
                {t('New Album')}
              </Button>
            ) : (
              <>
                <Button variant="primary" icon={<ImagePlus />} onClick={onThemAnh}>
                  {t('Add photos…')}
                </Button>
                <Button variant="secondary" icon={<Plus />} onClick={onMoi}>
                  {t('New Album')}
                </Button>
              </>
            )}
          </div>
        </div>
      </div>
    );
  }
  return (
    <div className="@container min-h-0 flex-1 overflow-y-auto p-5">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3 px-1">
          <span className="text-caption text-ink-soft">
            {t('Open an album to arrange its pages, then export the PDF.')}
          </span>
          {/* BỘ CHUYỂN MẬT ĐỘ (07/09 v8, lệnh Boss «cho layout có phần chuyển giữa các loại grid 5,
              grid 6, hay dạng grid list»). Nhớ trong `localStorage`: đây là thói quen của người
              dùng chứ không phải trạng thái của dữ liệu, nên nó không thuộc về store album. */}
          <SegmentedControl
            size="sm"
            aria-label={t('Album layout')}
            value={luoi}
            onChange={(v: string) => datLuoi(v as KieuLuoi)}
            options={[
              { value: 'l5', label: t('Grid 5') },
              { value: 'l6', label: t('Grid 6') },
              { value: 'ds', label: t('List') },
            ]}
          />
        </div>

        <div className={luoi === 'ds' ? 'flex flex-col gap-2' : cn('grid gap-4', LUOI_LOP[luoi])}>
          {/* Ô «Album mới» ĐỨNG ĐẦU LƯỚI (lệnh Boss «nút Add Album cũng hiện ở đầu»). Nó là một ô
              của chính lưới, không phải một nút trôi ở thanh trên — người ta tạo quyển mới ở đúng
              chỗ đang nhìn những quyển đã có. */}
          <button
            type="button"
            data-album-them
            onClick={onMoi}
            title={t('New Album')}
            className={cn(
              'flex items-center justify-center gap-2 rounded-card border border-dashed border-hairline text-ink-soft transition-colors',
              'hover:border-brand-line hover:bg-brand-tint hover:text-brand-ink',
              /* `h-full` chứ không một tỉ lệ riêng: ô này là con của lưới, nên để hàng kéo nó
                 cao bằng thẻ cao nhất — một tỉ lệ cứng làm nó lùn hơn thẻ đúng bằng phần chữ. */
              luoi === 'ds' ? 'h-control-lg' : 'h-full min-h-40 flex-col',
            )}
          >
            <Plus className="size-5" aria-hidden="true" />
            <span className="text-body-md">{t('New Album')}</span>
          </button>

          {danhSach.map((m) => {
            const buoi = timBuoi(buois, m.buoiId);
            const phu = [
              t('{p} pages · {n} photos', { p: String(m.soTrang), n: String(m.soAnh) }),
              buoi ? buoi.tenKhach || t('Untitled shoot') : null,
              m.suaLuc ? t('edited {when}', { when: lucSua(m.suaLuc) }) : null,
            ]
              .filter(Boolean)
              .join(' · ');
            const nutXoa = (
              <PopoverAnchor
                onDismiss={() => onHoiXoa(null)}
                popover={
                  hoiXoa === m.id ? (
                    <ConfirmPopover
                      title={t('Delete the album «{name}»?', { name: m.ten })}
                      detail={t('Only the album layout goes — no photo file is touched.')}
                      confirmLabel={t('Delete album')}
                      cancelLabel={t('Cancel')}
                      onCancel={() => onHoiXoa(null)}
                      onConfirm={() => {
                        onHoiXoa(null);
                        onXoa(m.id);
                      }}
                    />
                  ) : null
                }
              >
                <IconButton
                  aria-label={t('Delete album')}
                  title={t('Delete album')}
                  onClick={() => onHoiXoa(hoiXoa === m.id ? null : m.id)}
                >
                  <Trash2 />
                </IconButton>
              </PopoverAnchor>
            );

            /* DẠNG DANH SÁCH giữ nguyên hàng ngang cũ — nó vẫn là cách đọc nhanh nhất khi có nhiều
               quyển và người ta đang tìm một cái TÊN. Ba dạng, một dữ liệu. */
            if (luoi === 'ds') {
              return (
                <div
                  key={m.id}
                  data-album-the={m.id}
                  className="flex items-center gap-2 rounded-card bg-sunken py-1.5 pl-3 pr-2 transition-colors hover:bg-hairline"
                >
                  <span className="flex h-control-md w-control-md shrink-0 items-center justify-center rounded-control bg-brand-tint text-brand-ink">
                    <BookOpen className="size-4" />
                  </span>
                  <button
                    type="button"
                    onClick={() => onMo(m.id)}
                    title={t('Open this album')}
                    className="flex min-w-0 flex-1 items-center gap-2 rounded-control text-left"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-body-md text-ink">{m.ten}</span>
                      <span className="block truncate text-caption text-ink-soft">{phu}</span>
                    </span>
                    <ChevronRight className="size-4 shrink-0 text-ink-mute" aria-hidden="true" />
                  </button>
                  {nutXoa}
                </div>
              );
            }

            /* THẺ CHỮ NHẬT (mẫu Boss gửi): bìa ở trên, tên và số liệu ở dưới, hành động phá huỷ
               nằm khuất ở góc bìa cho tới khi rê chuột.
               BÌA THẬT TỪ 08/09: `MucAlbum.bia` mang `photoId` của ô đầu tiên có
               ảnh, ghi vào `index.json` cùng lượt lưu quyển — nên màn danh sách KHÔNG phải mở N
               quyển để lấy N tấm bìa. Ba ca rơi về hình dựng như cũ, và cả ba đều hợp lệ: quyển
               ghi trước 08/09 (chưa có trường), quyển rỗng, và ảnh đã bị gỡ khỏi thư viện. */
            const anhBia = m.bia ? photos[m.bia] : undefined;
            return (
              <div
                key={m.id}
                data-album-the={m.id}
                className="group flex flex-col overflow-hidden rounded-card bg-sunken transition-colors hover:bg-hairline"
              >
                <button
                  type="button"
                  onClick={() => onMo(m.id)}
                  title={t('Open this album')}
                  className="relative flex aspect-[4/3] items-center justify-center overflow-hidden bg-brand-tint text-brand-ink"
                >
                  {anhBia?.thumbUrl ? (
                    /* `thumbUrl` là ảnh nhỏ ĐÃ nằm sẵn trong RAM — không xin engine một lượt
                       render nào cho một màn hình chỉ để xem lướt. `object-cover` vì thẻ là
                       khung 4:3 cố định còn ảnh thì mọi tỉ lệ. */
                    <img
                      src={anhBia.thumbUrl}
                      alt=""
                      draggable={false}
                      className="absolute inset-0 h-full w-full select-none object-cover"
                    />
                  ) : (
                    <BookOpen className="size-8" aria-hidden="true" />
                  )}
                  <span className="absolute bottom-2 left-2 rounded-chip bg-surface/80 px-1.5 text-mono-sm text-ink-soft">
                    {t('{p} pages', { p: String(m.soTrang) })}
                  </span>
                </button>
                <div className="flex min-w-0 items-start gap-1 p-3">
                  <button
                    type="button"
                    onClick={() => onMo(m.id)}
                    title={t('Open this album')}
                    className="min-w-0 flex-1 text-left"
                  >
                    <span className="block truncate text-body-md text-ink" title={m.ten}>{m.ten}</span>
                    <span className="block truncate text-caption text-ink-soft" title={phu}>{phu}</span>
                  </button>
                  <span className="shrink-0 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                    {nutXoa}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/* ================================================================================================
 * HÌNH THU NHỎ MỘT BỐ CỤC — SVG thuần, theo TỈ LỆ khổ trang đang dùng
 * ============================================================================================== */

function BoCucThuNho({
  layout,
  khoW,
  khoH,
}: {
  layout: (typeof ALBUM_LAYOUTS)[number];
  khoW: number;
  khoH: number;
}): React.ReactElement {
  /* Khung vẽ theo tỉ lệ khổ THẬT: chọn 30×45 thì mọi hình cùng vươn cao, chọn 30×30 thì cùng
     vuông — người dùng thấy đúng DÁNG trang sẽ ra, không phải một phác thảo nói dối. */
  const dai = 20;
  const w = khoW >= khoH ? dai : Math.max(6, Math.round((khoW / khoH) * dai));
  const h = khoH >= khoW ? dai : Math.max(6, Math.round((khoH / khoW) * dai));
  const inset = 0.6;
  return (
    <svg viewBox={`0 0 ${w} ${h}`} style={{ aspectRatio: `${w} / ${h}` }} className={w >= h ? 'w-4/5' : 'h-4/5'} aria-hidden="true">
      {layout.cells.map((c, i) => (
        <rect
          key={`${layout.id}-${i}`}
          x={c.x * w + inset}
          y={c.y * h + inset}
          width={Math.max(0.5, c.w * w - inset * 2)}
          height={Math.max(0.5, c.h * h - inset * 2)}
          rx={0.8}
          fill="currentColor"
          opacity={0.75}
        />
      ))}
    </svg>
  );
}
