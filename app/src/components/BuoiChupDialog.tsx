/**
 * HỘP «BUỔI CHỤP» — tạo, sửa, chọn, xoá NHÃN buổi (mục 7, phiên 2).
 *
 * ================================================================================================
 * MỘT HỘP, HAI MẶT — VÌ CHÚNG LÀ HAI NHỊP CỦA MỘT VIỆC
 * ================================================================================================
 *   · mặt DANH SÁCH  — «buổi nào rồi?» → tìm, mở, sửa.
 *   · mặt PHIẾU      — «buổi này là gì?» → tên khách, ngày, trạng thái, ghi chú, preset, thư mục.
 *
 * Hai hộp thoại riêng thì mở danh sách, bấm sửa, xong lại phải mở danh sách để sửa cái tiếp theo.
 * Ở đây mặt phiếu có nút «‹ Danh sách» quay lại đúng chỗ vừa rời. `cheDo` chỉ quyết định mặt nào
 * hiện ra LÚC MỞ; sau đó hộp tự đi lại giữa hai mặt bằng state của chính nó.
 *
 * ================================================================================================
 * HỘP NÀY ĐỌC STORE — CÓ CHỦ Ý, KHÁC `ExportDialog`
 * ================================================================================================
 * `ExportDialog` thuần prop vì nó là màn hình lớn nhất của app, có `ExportDialogHost` làm lớp nối
 * và có lý do hiệu năng riêng (mỗi ký tự gõ vào ô tên file từng vẽ lại cả cây). Hộp này thì nhỏ,
 * chỉ sống khi `open`, và nếu bơm state qua prop thì mọi lượt vẽ của `<App>` lại dựng lại năm
 * callback — tức đúng cái giá mà lớp nối kia sinh ra để tránh. Nên nó tự đọc store, cùng khuôn
 * `BuoiChupBar`, và `<App>` chỉ giữ «đang mở hay không» + hai thứ App mới biết (gợi ý từ lần mở
 * thư mục vừa rồi, và bộ nạp thư mục).
 *
 * ================================================================================================
 * XOÁ MỘT BUỔI KHÔNG XOÁ MỘT TẤM ẢNH NÀO
 * ================================================================================================
 * Câu đó phải hiện ra TRONG hộp xác nhận, không chỉ nằm trong mã: nút đỏ ghi «Xoá buổi» ở giữa
 * một app quản lý ảnh thì người dùng có mọi lý do để sợ nó xoá ảnh. Nó chỉ gỡ cái nhãn.
 *
 * Khuôn modal: `DialogShell` — vỏ CHUNG của app (05/09). Nút «‹» quay lại mặt danh sách đi vào
 * ô `lead` của vỏ chứ không lẫn trong thân: mọi hộp có nút quay lại đều để nó ở ĐÚNG chỗ ấy.
 * Chân hộp đổi theo mặt (danh sách: «Buổi mới» + Đóng · phiếu: «Xoá buổi» trái, Huỷ + Lưu phải)
 * nhưng vẫn là MỘT chân ghim của vỏ, không phải hai hàng nút tự vẽ trong thân như bản cũ.
 * `aria-modal` của vỏ là thứ khiến bảng phím tắt toàn app nhả phím khi hộp đang mở (cửa chặn 2
 * của `useShortcuts`).
 */
import React from 'react';
import { ChevronLeft, FolderOpen, Search } from 'lucide-react';
import { useT, type TFunction } from '../lib/i18n';
import {
  NHAN_TRANG_THAI,
  TRANG_THAI_BUOI,
  homNay,
  locBuoiTheoChu,
  sapXepBuoi,
  timBuoi,
  type BuoiChup,
  type TrangThaiBuoi,
} from '../lib/buoiChup';
import { useStore } from '../store/useStore';
import { Button, Chip, DialogShell, Field, IconButton, SegmentedControl, Toolbar } from './ui';
import { ConfirmPopover, PopoverAnchor } from './ui/ConfirmPopover';

/** Mặt nào hiện ra LÚC MỞ. Sau đó hộp tự đi lại giữa hai mặt — xem đầu file. */
export type CheDoBuoi = 'moi' | 'sua' | 'danh-sach';

/** Buổi này có ảnh nào ĐANG MỞ trong phiên không — quyết định «chọn nhãn» hay «mở lại thư mục». */
export function buoiCoAnhDangMo(
  photos: Readonly<Record<string, { buoiId?: string | null } | undefined>>,
  buoiId: string,
): boolean {
  for (const p of Object.values(photos)) if (p && p.buoiId === buoiId) return true;
  return false;
}

/**
 * MỞ MỘT BUỔI THEO ĐÚNG NGHĨA NGƯỜI DÙNG (05/09, feedback 4.3 — bước cụt của Shoot).
 *
 * `chonBuoi(id)` chỉ đổi NHÃN và dán lại cờ lên ảnh ĐÃ mở (bất biến 1 của `lib/buoiChup.ts`:
 * buổi là nhãn, không phải kho). Nên bấm một buổi trong danh sách khi ảnh của nó chưa mở là một
 * cú bấm không thấy gì: khung xem vẫn «Thả ảnh vào đây», dải phim rỗng, và không một chữ nào nói
 * «mở lại thư mục của buổi» — đường ấy có thật (`onMoThuMuc` = `chonBuoi` + nạp `thuMucGoc`)
 * nhưng nằm khuất trong popover. Ba nhánh, theo thứ tự rẻ → đắt:
 *   1. ảnh của buổi đã mở  ⇒ chỉ đổi nhãn (như cũ, không nạp gì thêm);
 *   2. buổi có thư mục gốc ⇒ đổi nhãn RỒI nạp lại thư mục — hành vi đích (d) của mục 7;
 *   3. buổi không có gì    ⇒ đổi nhãn + một toast nói bước tiếp theo.
 * Dùng chung cho popover header (`BuoiChupBar`) và mặt danh sách của hộp này.
 */
export function moBuoiThat(b: BuoiChup, onMoThuMuc: (buoi: BuoiChup) => void, t: TFunction): void {
  const st = useStore.getState();
  if (buoiCoAnhDangMo(st.photos, b.id)) {
    st.chonBuoi(b.id);
    return;
  }
  if (b.thuMucGoc.length > 0) {
    onMoThuMuc(b);
    return;
  }
  st.chonBuoi(b.id);
  st.pushToast(
    'warn',
    t('Shoot «{name}» has no photos open yet — open a folder and its photos join the shoot.', {
      name: b.tenKhach || t('Untitled shoot'),
    }),
  );
}

/** Gợi ý cho một buổi MỚI, do `<App>` đoán từ lần mở thư mục vừa rồi. Mọi trường đều tuỳ. */
export interface GoiYBuoiMoi {
  tenKhach?: string;
  ngayChup?: string;
  thuMucGoc?: string[];
  /** Ảnh sẽ được dán nhãn khi bấm Tạo. Rỗng = tạo một buổi trống, hợp lệ. */
  anhIds?: string[];
}

export interface BuoiChupDialogProps {
  open: boolean;
  cheDo: CheDoBuoi;
  onClose: () => void;
  goiY?: GoiYBuoiMoi | null;
  /** Nạp lại thư mục gốc của một buổi vào phiên — bộ nạp nằm ở `<App>`. */
  onMoThuMuc: (buoi: BuoiChup) => void;
}

const INPUT_CLASS =
  'h-control-md w-full min-w-0 rounded-control border border-hairline bg-sunken px-2.5 ' +
  'text-body-md text-ink outline-none focus:border-brand';

export function BuoiChupDialog({ open, cheDo, onClose, goiY, onMoThuMuc }: BuoiChupDialogProps) {
  const t = useT();
  const buois = useStore((s) => s.buois);
  const buoiId = useStore((s) => s.buoiId);
  const presets = useStore((s) => s.presets);
  const taoBuoi = useStore((s) => s.taoBuoi);
  const suaBuoi = useStore((s) => s.suaBuoi);
  const xoaBuoi = useStore((s) => s.xoaBuoi);
  const photoIds = useStore((s) => s.photoIds);

  /* `mat` = mặt đang hiện; `suaId` = buổi mà mặt PHIẾU đang nói về (`null` = phiếu của buổi MỚI).
     Cả hai là state của MỘT lần mở, không vào store: chúng không phải trạng thái của tài liệu —
     cùng lẽ với `scope` của `ExportDialogHost`. */
  const [mat, setMat] = React.useState<'danh-sach' | 'phieu'>('danh-sach');
  const [suaId, setSuaId] = React.useState<string | null>(null);
  const [chu, setChu] = React.useState('');

  const [tenKhach, setTenKhach] = React.useState('');
  const [ngayChup, setNgayChup] = React.useState('');
  const [ghiChu, setGhiChu] = React.useState('');
  const [trangThai, setTrangThai] = React.useState<TrangThaiBuoi>('chua-chinh');
  const [presetMacDinh, setPresetMacDinh] = React.useState<string | null>(null);
  const [hoiXoa, setHoiXoa] = React.useState(false);

  const dangSua = React.useMemo(() => timBuoi(buois, suaId), [buois, suaId]);

  /* NẠP LẠI PHIẾU MỖI LẦN MỞ, và mỗi lần đổi buổi đang sửa. Không nhớ chữ đã gõ dở của lần mở
     trước: người dùng bấm Huỷ nghĩa là bỏ, và một ô «Tên khách» còn nguyên chữ của buổi khác là
     cách chắc chắn nhất để ghi nhầm tên vào một buổi. */
  const napPhieu = React.useCallback(
    (b: BuoiChup | null) => {
      setTenKhach(b ? b.tenKhach : (goiY?.tenKhach ?? ''));
      setNgayChup(b ? b.ngayChup : (goiY?.ngayChup ?? homNay()));
      setGhiChu(b ? b.ghiChu : '');
      setTrangThai(b ? b.trangThai : 'chua-chinh');
      setPresetMacDinh(b ? b.presetMacDinh : null);
      setHoiXoa(false);
    },
    [goiY],
  );

  const wasOpen = React.useRef(false);
  React.useEffect(() => {
    if (open && !wasOpen.current) {
      const b = cheDo === 'sua' ? timBuoi(buois, buoiId) : null;
      setMat(cheDo === 'danh-sach' ? 'danh-sach' : 'phieu');
      setSuaId(b ? b.id : null);
      setChu('');
      napPhieu(b);
    }
    wasOpen.current = open;
    // `buois`/`buoiId` CỐ Ý không nằm trong deps: effect này chỉ chạy ở MÉP mở, và thêm chúng
    // vào là mỗi lần sổ buổi đổi (một cú gắn cờ cũng đổi) thì phiếu đang gõ dở bị nạp lại.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, cheDo]);

  /* Escape đóng nằm ở `DialogShell` (pha CAPTURE trên `document`) — không chép lại ở đây. */

  const danhSach = React.useMemo(() => locBuoiTheoChu(sapXepBuoi(buois), chu), [buois, chu]);

  /* Ảnh sẽ được gộp vào buổi MỚI: lô `<App>` đưa sang (vừa mở một thư mục), không thì MỌI ảnh
     đang mở. «Buổi mới» bấm từ header giữa một phiên 300 ảnh nghĩa là «300 tấm này là một buổi». */
  const anhSeGop = React.useMemo(
    () => (goiY?.anhIds?.length ? goiY.anhIds : photoIds),
    [goiY, photoIds],
  );

  if (!open) return null;

  const moPhieu = (b: BuoiChup | null) => {
    setSuaId(b ? b.id : null);
    napPhieu(b);
    setMat('phieu');
  };

  const luuPhieu = () => {
    const ten = tenKhach.trim();
    if (dangSua) {
      suaBuoi(dangSua.id, { tenKhach: ten, ngayChup, ghiChu, trangThai, presetMacDinh });
    } else {
      taoBuoi({
        tenKhach: ten,
        ngayChup,
        ghiChu,
        trangThai,
        presetMacDinh,
        thuMucGoc: goiY?.thuMucGoc ?? [],
        anhIds: anhSeGop,
      });
    }
    onClose();
  };

  /* Tên rỗng thì KHÔNG tạo được: `locBuoiChup` sẽ vứt một bản ghi vừa không tên vừa không thư
     mục ở lần đọc file sau, tức buổi vừa tạo biến mất khi mở lại app — im lặng. Chặn ở cửa vào
     thay vì để người dùng gặp cái im lặng đó. Buổi ĐANG SỬA thì được phép để trống nếu nó có
     thư mục gốc (cùng luật của cửa đọc). */
  const coTheLuu = tenKhach.trim().length > 0 || (dangSua?.thuMucGoc.length ?? 0) > 0;

  /* CHÂN HỘP ĐỔI THEO MẶT, nhưng vẫn là MỘT chân ghim của vỏ — trước 05/09 mỗi mặt tự vẽ một
     hàng nút trong thân, nên hai hàng ấy trôi khỏi tầm mắt khi danh sách buổi dài. */
  const chan =
    mat === 'danh-sach' ? (
      <Toolbar className="justify-end">
        <Button variant="secondary" onClick={() => moPhieu(null)}>
          {t('New shoot')}
        </Button>
        <Button variant="ghost" onClick={onClose}>
          {t('Close')}
        </Button>
      </Toolbar>
    ) : (
      <Toolbar grow>
        {/* Nút PHỤ bên trái, Huỷ + nút chính bên phải — khuôn chân hộp của cả app. `<span/>` giữ
            chỗ khi buổi chưa tồn tại (chưa có gì để xoá) để hai nút phải không nhảy sang trái. */}
        {dangSua ? (
          <PopoverAnchor
            onDismiss={() => setHoiXoa(false)}
            popover={
              hoiXoa ? (
                <ConfirmPopover
                  title={t('Delete the shoot «{name}»?', { name: dangSua.tenKhach || t('Untitled shoot') })}
                  /* CÂU NÀY PHẢI Ở ĐÂY, không chỉ trong mã — xem đầu file. */
                  detail={t('Only the label goes. Not one photo file is touched, and the photos stay open in the session.')}
                  confirmLabel={t('Delete shoot')}
                  cancelLabel={t('Cancel')}
                  onCancel={() => setHoiXoa(false)}
                  onConfirm={() => {
                    xoaBuoi(dangSua.id);
                    setHoiXoa(false);
                    setMat('danh-sach');
                  }}
                />
              ) : null
            }
          >
            <Button variant="ghost" onClick={() => setHoiXoa(true)}>
              {t('Delete shoot')}
            </Button>
          </PopoverAnchor>
        ) : (
          <span />
        )}
        <Toolbar>
          <Button variant="ghost" onClick={onClose}>
            {t('Cancel')}
          </Button>
          <Button variant="primary" disabled={!coTheLuu} onClick={luuPhieu}>
            {dangSua ? t('Save') : t('Create shoot')}
          </Button>
        </Toolbar>
      </Toolbar>
    );

  return (
    <DialogShell
      title={mat === 'danh-sach' ? t('Shoots') : dangSua ? t('Edit shoot') : t('New shoot')}
      lead={
        mat === 'phieu' && buois.length > 0 ? (
          <IconButton size="sm" aria-label={t('Back to the shoot list')} onClick={() => setMat('danh-sach')}>
            <ChevronLeft />
          </IconButton>
        ) : null
      }
      onClose={onClose}
      closeLabel={t('Close')}
      width="md"
      footer={chan}
    >
      {mat === 'danh-sach' ? (
          <>
            <div className="flex items-center gap-2">
              <span className="grid size-8 shrink-0 place-items-center text-ink-soft [&_svg]:size-4">
                <Search />
              </span>
              <input
                value={chu}
                onChange={(e) => setChu(e.target.value)}
                placeholder={t('Search by client, date or note')}
                className={INPUT_CLASS}
              />
            </div>

            <div className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto">
              {danhSach.length === 0 ? (
                <p className="text-caption text-ink-soft">
                  {buois.length === 0
                    ? t('No shoots yet. A shoot remembers the client, the date, your cull flags and where the photos go.')
                    : t('No shoot matches that.')}
                </p>
              ) : (
                danhSach.map((b) => (
                  <div
                    key={b.id}
                    className={
                      'flex items-center gap-2 rounded-control px-2 py-2 ' +
                      (b.id === buoiId ? 'bg-sunken' : '')
                    }
                  >
                    <button
                      type="button"
                      onClick={() => {
                        moBuoiThat(b, onMoThuMuc, t);
                        onClose();
                      }}
                      className="min-w-0 flex-1 text-left"
                      title={
                        b.thuMucGoc.length > 0
                          ? t('Open this shoot — its folders are reopened if the photos are not loaded')
                          : t('Open this shoot')
                      }
                    >
                      <span className="block truncate text-body-md text-ink">
                        {b.tenKhach || t('Untitled shoot')}
                      </span>
                      <span className="block truncate text-caption text-ink-soft">
                        {b.ngayChup}
                        {b.thuMucGoc.length > 0 ? ` · ${t('{n} folders', { n: b.thuMucGoc.length })}` : ''}
                        {b.ghiChu ? ` · ${b.ghiChu}` : ''}
                      </span>
                    </button>
                    <Chip tone="neutral" size="micro" shape="pill">
                      {t(NHAN_TRANG_THAI[b.trangThai])}
                    </Chip>
                    <Button variant="ghost" size="sm" onClick={() => moPhieu(b)}>
                      {t('Edit')}
                    </Button>
                  </div>
                ))
              )}
            </div>

          </>
        ) : (
          <>
            <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto">
              <Field label={t('Client')} htmlFor="buoi-ten">
                <input
                  id="buoi-ten"
                  value={tenKhach}
                  maxLength={120}
                  autoFocus
                  onChange={(e) => setTenKhach(e.target.value)}
                  placeholder={t('e.g. An & Bình wedding')}
                  className={INPUT_CLASS}
                />
              </Field>

              <Field label={t('Shoot date')} htmlFor="buoi-ngay">
                <input
                  id="buoi-ngay"
                  type="date"
                  value={ngayChup}
                  onChange={(e) => setNgayChup(e.target.value)}
                  className={INPUT_CLASS}
                />
              </Field>

              <Field
                label={t('Status')}
                hint={t('«In progress» switches itself on as soon as one photo is edited.')}
              >
                <SegmentedControl
                  aria-label={t('Status')}
                  value={trangThai}
                  onChange={(v) => setTrangThai(v)}
                  options={TRANG_THAI_BUOI.map((tt) => ({ value: tt, label: t(NHAN_TRANG_THAI[tt]) }))}
                />
              </Field>

              <Field label={t('Note')} htmlFor="buoi-ghichu">
                <textarea
                  id="buoi-ghichu"
                  value={ghiChu}
                  rows={2}
                  maxLength={500}
                  onChange={(e) => setGhiChu(e.target.value)}
                  placeholder={t('e.g. bride wants brighter skin, deliver before Friday')}
                  className={
                    'w-full min-w-0 resize-none rounded-control border border-hairline bg-sunken ' +
                    'px-2.5 py-2 text-body-md text-ink outline-none focus:border-brand'
                  }
                />
              </Field>

              {/* PRESET MẶC ĐỊNH KHÔNG TỰ ÁP LÊN ẢNH NÀO. Nó là một lời NHẮC: nạp thêm ảnh vào
                  buổi thì app mời áp bằng một toast có nút, người dùng bấm mới chạy. Tự áp là sửa
                  tham số của 300 tấm mà không ai bấm gì — và người dùng chỉ phát hiện lúc đã xuất. */}
              <Field
                label={t('Default preset')}
                hint={t('Offered as a one-click suggestion when you add photos to this shoot — never applied on its own.')}
                htmlFor="buoi-preset"
              >
                <select
                  id="buoi-preset"
                  value={presetMacDinh ?? ''}
                  onChange={(e) => setPresetMacDinh(e.target.value || null)}
                  className={INPUT_CLASS}
                >
                  <option value="">{t('None')}</option>
                  {presets.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </Field>

              {/* THƯ MỤC GỐC LÀ THỨ ĐỌC, KHÔNG PHẢI THỨ GÕ: chúng được ghi lại lúc người dùng mở
                  thư mục, và một ô nhập đường dẫn ở đây chỉ mời gõ sai. */}
              {(dangSua?.thuMucGoc.length ?? goiY?.thuMucGoc?.length ?? 0) > 0 ? (
                <Field label={t('Shoot folders')}>
                  <div className="flex flex-col gap-1 rounded-control bg-sunken p-3">
                    {(dangSua?.thuMucGoc ?? goiY?.thuMucGoc ?? []).map((d) => (
                      <span key={d} className="truncate text-mono-sm text-ink-soft" title={d}>
                        {d}
                      </span>
                    ))}
                    {dangSua ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="mt-1 self-start"
                        /* `icon=` là ổ DUY NHẤT mà `Button` đặt cỡ cho (xem `ICON_SIZES`); một
                           `<svg>` nhét vào children ra 24px mặc định của lucide. */
                        icon={<FolderOpen />}
                        onClick={() => {
                          onMoThuMuc(dangSua);
                          onClose();
                        }}
                      >
                        {t('Reopen the shoot folders')}
                      </Button>
                    ) : null}
                  </div>
                </Field>
              ) : null}

              {!dangSua && anhSeGop.length > 0 ? (
                <p className="text-caption text-ink-soft">
                  {t('{n} photos already open will be tagged with this shoot.', { n: anhSeGop.length })}
                </p>
              ) : null}
            </div>

          </>
        )}
    </DialogShell>
  );
}
