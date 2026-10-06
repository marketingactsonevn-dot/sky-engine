/**
 * DẢI BUỔI CHỤP TRÊN HEADER — «đang làm buổi nào», và một cú bấm để nhảy sang buổi khác.
 *
 * ================================================================================================
 * MỘT NÚT, KHÔNG PHẢI MỘT THANH
 * ================================================================================================
 * Header đã có logo + wordmark + chip engine + toggle ba workspace + mười nút hành động. Thêm một
 * «thanh» nữa là đẩy toggle workspace ra khỏi chỗ nó đã đứng suốt ba tháng. Nên thứ nằm trên
 * header là ĐÚNG MỘT nút chữ, và mọi thứ khác (danh sách, tạo, sửa, đóng) rơi xuống một popover
 * chỉ mở khi được bấm.
 *
 * KHÔNG MỞ BUỔI NÀO THÌ NÚT VẪN Ở ĐÓ, chữ «Shoot». Đây là chỗ dễ cãi nhất của cả tính năng, nên
 * nói rõ: ẩn hẳn nút khi chưa có buổi thì người dùng KHÔNG BAO GIỜ tìm ra tính năng — không có
 * mục menu nào khác dẫn tới nó. Một nút chữ ghost 28px thì không chặn đường ai (bất biến «người
 * không quan tâm phải dùng app y như cũ» nói về hộp thoại chặn đường và về việc bắt đặt tên, chứ
 * không cấm một nút).
 *
 * ================================================================================================
 * TỰ ĐỌC STORE, KHÔNG NHẬN STATE TỪ APP
 * ================================================================================================
 * Đúng khuôn `ExportDialogHost`: `<App>` vẽ lại vì đủ thứ lý do (kéo slider, khung preview về),
 * và nếu tên buổi đi xuống bằng prop thì mỗi lượt ấy kéo cả Header render theo. Ở đây component
 * tự đăng ký BA giá trị nguyên thuỷ/tham chiếu ổn định (`buois`, `buoiId`, và `photos` chỉ để
 * đếm) nên nó chỉ vẽ lại khi sổ buổi thật sự đổi.
 *
 * Ba callback đi vào bằng prop vì chúng cần thứ nằm ngoài store: hộp thoại (state cục bộ của
 * `<App>`) và bộ nạp thư mục (`pick`, cũng của `<App>`).
 */
import React from 'react';
import { BookOpen, CalendarDays, FolderOpen, Inbox, Pencil, Plus, Share2, X } from 'lucide-react';
import { useT } from '../lib/i18n';
import { NHAN_TRANG_THAI, sapXepBuoi, timBuoi, type BuoiChup, type TrangThaiBuoi } from '../lib/buoiChup';
import { theoDoiGallery, tienDoGallery } from '../lib/galleryRunState';
import { useStore } from '../store/useStore';
import { useAlbumStore } from '../store/useAlbumStore';
import { moBuoiThat } from './BuoiChupDialog';
import { GalleryDialog } from './GalleryDialog';
import { NapLuaChonDialog } from './NapLuaChonDialog';
import { useHeaderHep } from './Header';
import { Button, Chip, Divider, IconButton, PopoverAnchor } from './ui';
import type { ChipTone } from './ui';

/**
 * Màu chip theo trạng thái. «Đã giao» là XANH LÁ (việc xong), «đang chỉnh» là XANH DƯƠNG (đang
 * chạy), «chưa chỉnh» là trung tính — KHÔNG dùng vàng/đỏ: chưa làm không phải một cảnh báo, và
 * một studio mở app lên thấy sổ khách đỏ rực thì màu cảnh báo hết còn nghĩa ở mọi chỗ khác.
 */
const TONE_TRANG_THAI: Record<TrangThaiBuoi, ChipTone> = {
  'chua-chinh': 'neutral',
  'dang-chinh': 'blue',
  'da-giao': 'green',
};

/** Bao nhiêu buổi hiện trong popover «nhảy nhanh». Nhiều hơn thì đi cửa «Tất cả buổi…». */
const SO_BUOI_GAN_DAY = 6;

export interface BuoiChupBarProps {
  /** Mở hộp thoại ở chế độ «buổi mới» — `<App>` giữ trạng thái mở, xem `NewDocumentDialog`. */
  onBuoiMoi: () => void;
  /** Mở hộp thoại ở chế độ «sửa buổi đang mở». */
  onSuaBuoi: () => void;
  /** Mở hộp thoại ở chế độ «danh sách tất cả». */
  onQuanLyBuoi: () => void;
  /** Nạp lại các thư mục gốc của một buổi vào phiên — `<App>` giữ bộ nạp (`pick`). */
  onMoThuMuc: (buoi: BuoiChup) => void;
}

export function BuoiChupBar({ onBuoiMoi, onSuaBuoi, onQuanLyBuoi, onMoThuMuc }: BuoiChupBarProps) {
  const t = useT();
  const buois = useStore((s) => s.buois);
  const buoiId = useStore((s) => s.buoiId);
  const chonBuoi = useStore((s) => s.chonBuoi);
  const [open, setOpen] = React.useState(false);
  /* HAI HỘP CỦA MỤC 8 GIỮ CỜ MỞ NGAY TẠI ĐÂY, khác lệ «ba callback từ <App>» ở đầu file — và có
     lý do: cả hai không cần một thứ gì của `<App>` (không bộ nạp thư mục, không gợi ý từ lần mở
     trước). Chúng đọc ảnh từ store và tự hỏi thư mục bằng hộp thoại hệ điều hành. Kéo thêm hai
     prop xuyên qua `<Header>` chỉ để giữ hình thức là thêm hai chỗ để lệch.
     MOUNT-KHI-MỞ, không phải «luôn mounted rồi tự trả null»: `<GalleryDialog>` đăng ký `s.photos`,
     thứ đổi tham chiếu ở mọi khung `/preview` — luôn mounted là header vẽ lại theo từng khung. */
  const [galleryMo, setGalleryMo] = React.useState(false);
  const [napMo, setNapMo] = React.useState(false);
  /* Lô gallery sống ở tầng module nên nó chạy tiếp cả khi hộp đã đóng. Nhãn trên mục popover là
     chỗ DUY NHẤT còn nói được điều đó — thiếu nó thì một lô 10 phút chạy hoàn toàn vô hình. */
  const tienDo = React.useSyncExternalStore(theoDoiGallery, tienDoGallery, tienDoGallery);
  const dangXuatGallery =
    tienDo !== null &&
    (tienDo.pha === 'chuan-bi' || tienDo.pha === 'dang-chay' || tienDo.pha === 'ghi-trang');

  const buoi = React.useMemo(() => timBuoi(buois, buoiId), [buois, buoiId]);
  /* Sắp xếp trong `useMemo` của MÀN HÌNH, không trong selector: một selector trả mảng mới mỗi
     lần chạy là vòng render vô hạn của zustand (xem gate `check:selectors`). */
  const ganDay = React.useMemo(() => sapXepBuoi(buois).slice(0, SO_BUOI_GAN_DAY), [buois]);

  const dong = React.useCallback(() => setOpen(false), []);
  /* Mọi mục trong popover đều ĐÓNG POPOVER trước khi làm việc của nó: một hộp thoại mở ra sau
     lưng một popover còn treo là hai lớp nổi chồng nhau, và cú bấm ra ngoài đầu tiên đóng nhầm
     lớp. Bọc một lần ở đây thay vì nhớ `setOpen(false)` ở bảy chỗ gọi. */
  const chay = React.useCallback((fn: () => void) => {
    setOpen(false);
    fn();
  }, []);

  const nhan = buoi ? buoi.tenKhach || t('Untitled shoot') : t('Shoot');

  /*
   * ══ HAI NÚT CÙNG CỤM PHẢI CO CÙNG KIỂU (mũi B, 29/08) ═════════════════════════════════════
   *
   * Đại ca nhìn ra ở cửa sổ 1280: nút này còn nguyên chữ «Buổi chụp» trong khi nút Album ngay
   * sát bên đã rụng chữ chỉ còn cái icon. Đo được (Chrome thật, `do-truoc.json` của mũi B):
   *
   *      1512×950   Buổi chụp 102 px (có chữ)  ·  Album 82 px (có chữ)
   *      1280×800   Buổi chụp 102 px (có chữ)  ·  Album 32 px (KHÔNG chữ)
   *
   * Hai nút, một cụm, một ngưỡng — mà chỉ một cái nhường. Cái nhường thì trông như bị cắt cụt,
   * cái không nhường thì trông như được ưu ái, và mắt đọc ra «bố cục hỏng» chứ không đọc ra
   * «đây là luật nhường chỗ».
   *
   * LUẬT NAY: dưới `NGUONG_HEADER_HEP`, KHI CHƯA MỞ BUỔI NÀO thì nút này cũng rụng chữ y hệt
   * Album — cùng `<IconButton>`, cùng 32 px, cùng cách giữ nghĩa (`aria-label` + `title`).
   * Chữ mất đi lúc ấy là chữ «Buổi chụp», một cái NHÃN, thứ mà icon lịch đã nói được.
   *
   * VÌ SAO KHÔNG RỤNG LUÔN KHI ĐÃ CÓ BUỔI: lúc ấy nhãn không còn là nhãn, nó là TÊN KHÁCH —
   * dữ liệu, thứ duy nhất trên cả thanh header nói «anh đang làm buổi nào». Album không có gì
   * tương đương để mất. Đó là lý do hai nút vẫn được phép khác nhau ở ca ấy, và khác nhau theo
   * một luật nói ra được: nhãn thì nhường, dữ liệu thì không.
   *
   * TIỆN THỂ TRẢ CHỖ: 102 → 32 px là 70 px về lại cho thanh header ở đúng cỡ cửa sổ chật nhất —
   * cùng khoản mà `NGUONG_HEADER_HEP` sinh ra để dành cho nút XUẤT.
   */
  const hep = useHeaderHep();
  const chiIcon = hep && !buoi;

  return (
    <>
    <PopoverAnchor
      /* Có tên khách thì `min-w-0` để nhãn dài còn co được. Khi chỉ còn icon phải `shrink-0`:
         cho PopoverAnchor co xuống 0 làm nút lịch và nút Album chồng lên nhau ở 1080 px, khiến
         bấm Album lại mở nhầm bảng Buổi chụp. */
      className={chiIcon ? 'shrink-0' : 'min-w-0'}
      onDismiss={dong}
      popover={
        open ? (
          <div className="flex flex-col gap-2">
            <span className="text-label text-ink-soft">{t('Recent shoots')}</span>
            {ganDay.length === 0 ? (
              <p className="text-caption text-ink-soft">
                {t('No shoots yet. A shoot remembers the client, the date, your cull flags and where the photos go.')}
              </p>
            ) : (
              <div className="flex flex-col">
                {ganDay.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    /* `moBuoiThat` chứ không `chonBuoi` trần (05/09): ảnh của buổi chưa mở thì
                       nạp lại thư mục gốc, không thì đổi nhãn là xong — xem docstring ở BuoiChupDialog. */
                    onClick={() => chay(() => moBuoiThat(b, onMoThuMuc, t))}
                    aria-current={b.id === buoiId}
                    className={
                      'flex min-w-0 items-center gap-2 rounded-control px-2 py-1.5 text-left ' +
                      (b.id === buoiId ? 'bg-sunken' : 'hover:bg-sunken')
                    }
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-body-md text-ink">
                        {b.tenKhach || t('Untitled shoot')}
                      </span>
                      <span className="block truncate text-caption text-ink-soft">
                        {b.ngayChup} · {t(NHAN_TRANG_THAI[b.trangThai])}
                      </span>
                    </span>
                    <Chip tone={TONE_TRANG_THAI[b.trangThai]} size="micro" shape="pill">
                      {t(NHAN_TRANG_THAI[b.trangThai])}
                    </Chip>
                  </button>
                ))}
              </div>
            )}

            <Divider />

            {/* GIAO KHÁCH (mục 8) đứng TRÊN «Buổi mới»: đây là việc người dùng làm mỗi buổi, còn
                «Buổi mới» là việc làm một lần. Hai mục này KHÔNG cần có buổi đang mở — giao khách
                một lô ảnh đang chọn là đường hợp lệ, và «không buổi» là trạng thái mặc định của
                app (bất biến 2 của `lib/buoiChup.ts`). */}
            <MucPopover
              icon={<Share2 />}
              label={
                dangXuatGallery
                  ? t('Building the gallery… {done}/{total}', {
                      done: tienDo?.done ?? 0,
                      total: tienDo?.total ?? 0,
                    })
                  : t('Hand over to the client…')
              }
              onClick={() => chay(() => setGalleryMo(true))}
            />
            <MucPopover
              icon={<Inbox />}
              label={t('Load the client’s picks…')}
              onClick={() => chay(() => setNapMo(true))}
            />
            {/* ALBUM OF THIS SHOOT: an album is the final product of ONE shoot (`AlbumDoc.buoiId`),
                so deliver to client → load picks → album must stay in one menu. It opens the same
                flow as the header «Album» button; there is no second album flow. Shown only while a
                shoot is open — without one, the header button is already right there. */}
            {buoi ? (
              <MucPopover
                icon={<BookOpen />}
                label={t('Album of this shoot…')}
                onClick={() => chay(() => useAlbumStore.getState().moManAlbum())}
              />
            ) : null}

            <Divider />

            <MucPopover icon={<Plus />} label={t('New shoot…')} onClick={() => chay(onBuoiMoi)} />
            {buoi ? (
              <>
                <MucPopover icon={<Pencil />} label={t('Edit this shoot…')} onClick={() => chay(onSuaBuoi)} />
                {/* Chỉ mời mở lại thư mục khi buổi CÓ thư mục đã nhớ — một nút bấm vào không xảy
                    ra gì là nút câm, và file này thì biết thừa là nó sẽ câm. */}
                {buoi.thuMucGoc.length > 0 ? (
                  <MucPopover
                    icon={<FolderOpen />}
                    label={t('Reopen the shoot folders')}
                    onClick={() => chay(() => onMoThuMuc(buoi))}
                  />
                ) : null}
                <MucPopover icon={<X />} label={t('Close this shoot')} onClick={() => chay(() => chonBuoi(null))} />
              </>
            ) : null}
            {buois.length > 0 ? (
              <MucPopover
                icon={<CalendarDays />}
                label={t('All shoots…')}
                onClick={() => chay(onQuanLyBuoi)}
              />
            ) : null}
          </div>
        ) : null
      }
    >
      {chiIcon ? (
        /* `<IconButton>` chứ không phải `<Button>` rỗng children: nút Album ở chế độ hẹp cũng là
           IconButton, và hai nút cạnh nhau phải ra ĐÚNG một hình 32 px. `variant` thì mỗi nút giữ
           của mình (ghost ở đây, secondary ở Album) — đó là khác biệt CÓ SẴN ở chế độ rộng, không
           phải thứ mũi này sinh ra. Nghĩa không mất: `aria-label` và `title` vẫn nói đủ, y như
           Album. */
        <IconButton
          variant="ghost"
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
          aria-label={nhan}
          title={t('Group the photos of one client into a shoot')}
        >
          <CalendarDays />
        </IconButton>
      ) : (
      <Button
        variant="ghost"
        size="sm"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        /* `icon=` chứ không phải một `<svg>` con: `Button` chỉ đặt cỡ cho ổ `icon`
           (`[&>svg]:size-3.5`), một icon nhét thẳng vào children ra đúng 24px mặc định của lucide
           và cao hơn cả cái nút 28px. */
        icon={<CalendarDays />}
        /* Tooltip mang NGÀY + TRẠNG THÁI: nhãn trên nút chỉ đủ chỗ cho tên khách, mà «Cưới
           An-Bình» của tháng trước và của tuần này là hai buổi khác nhau. */
        title={
          buoi
            ? `${nhan} · ${buoi.ngayChup} · ${t(NHAN_TRANG_THAI[buoi.trangThai])}`
            : t('Group the photos of one client into a shoot')
        }
      >
        <span className="min-w-0 max-w-40 truncate">{nhan}</span>
        {buoi ? (
          <Chip tone={TONE_TRANG_THAI[buoi.trangThai]} size="micro" shape="pill">
            {buoi.ngayChup}
          </Chip>
        ) : null}
      </Button>
      )}
    </PopoverAnchor>
    {/* Hai hộp của mục 8 — SIBLING của popover, không phải con: một hộp thoại nằm trong cây của
        một popover đã đóng là một hộp bị unmount ngay lúc mở. */}
    {galleryMo ? <GalleryDialog onClose={() => setGalleryMo(false)} /> : null}
    {napMo ? <NapLuaChonDialog onClose={() => setNapMo(false)} /> : null}
    </>
  );
}

/** Một dòng lệnh trong popover — icon 16px + chữ, cả dòng bấm được. */
function MucPopover({
  icon,
  label,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex items-center gap-2 rounded-control px-2 py-1.5 text-left text-body-md text-ink hover:bg-sunken"
    >
      <span className="grid size-4 shrink-0 place-items-center text-ink-soft [&_svg]:size-4">{icon}</span>
      <span className="min-w-0 truncate">{label}</span>
    </button>
  );
}
