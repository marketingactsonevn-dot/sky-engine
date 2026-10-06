/**
 * XUẤT ALBUM — chọn thư mục, chạy lô, ghép PDF, mở thư mục.
 *
 * ================================================================================================
 * NÓI CON SỐ RA TRƯỚC KHI BẤM
 * ================================================================================================
 * Một quyển 30 trang khổ 30×45 là 30 × 19,5 MP đi qua `_render_full` cho từng ô — hàng chục phút
 * và vài trăm MB trên đĩa. Hộp này in ra TRƯỚC: bao nhiêu trang thật sự được ghi, bao nhiêu ô còn
 * rỗng, bao nhiêu ảnh đã biến mất khỏi thư viện. Cùng bài học của hộp Gallery: con số phải nằm
 * trước cú bấm, không nằm sau nó. Từ 05/09 con số ĐỨNG Ở CHÂN HỘP, cạnh nút Xuất («2 trang ·
 * PDF + JPG · ước tính 3 s–13 s») — đúng chỗ mắt nhìn trước khi bấm; trong thân chỉ còn CẢNH BÁO.
 *
 * ================================================================================================
 * HAI THỨ NÓI THẲNG, KHÔNG GIẤU
 * ================================================================================================
 *   · **sRGB, trừ khi chọn hồ sơ nhà in.** Mặc định trang PDF là sRGB. Mục «Hồ sơ máy in» (Nâng cao, cờ `iccDich`,
 *     HM-RT-35) chuyển MỖI trang sang hồ sơ `.icc/.icm` nhà in gửi (CMYK/RGB/xám, ý đồ + bù điểm đen) — hồ sơ này
 *     RIÊNG của hộp này, không phải hồ sơ «Xem thử in» của tab Màu. Engine có cờ `iccNhung` (25/09) thì hồ sơ NẰM
 *     TRONG PDF (ảnh `/ICCBased`, hồ sơ máy in thêm ý định in GTS_PDFX) — hàng «Chất lượng» nói vậy, kèm câu «không
 *     phải chứng nhận màu»; engine cũ không cờ thì câu cũ «hồ sơ không được nhúng» — nói đúng thứ file thật mang.
 *   · **JPG từng trang luôn được ghi**, kể cả khi bỏ PDF — nhà in nào cũng nhận được thư mục JPG,
 *     và nếu bước PDF hỏng thì công render mười phút vẫn còn nguyên trên đĩa.
 *
 * ================================================================================================
 * REDESIGN — SAME PATTERN AS THE PHOTO EXPORT DIALOG
 * ================================================================================================
 * Measured before the change (real Chrome, VI, dark, 2-page album): 672×455, no scrolling. Height
 * was not the problem: the folder was a bare text line «Chọn một thư mục…» (not a field), PDF was a
 * switch with a line of figures under it, crop marks were a big `Field` mid-body with a permanent
 * explanation, and «Sẽ ghi 2 trang.» was a 56px callout in the body. Rule: estimates belong in the
 * footer `summary`, never in the body.
 *
 * Nay theo đúng NĂM BẬC của Q12:
 *   (1) tiêu đề + phụ đề «Tên quyển» — chọn thư mục, rồi xuất» (tên quyển vẫn ở đầu: lúc lô chạy
 *       mười phút người ta có thể quên mình đang xuất quyển nào)
 *   (2) LƯU VÀO: ô đường dẫn đọc-chỉ (khuôn `PathField`, mono, cắt đuôi + `title`) + «Chọn…» ·
 *       ĐỊNH DẠNG: hai `PresetCard` «PDF nhiều trang» / «Chỉ JPG từng trang» — cùng ô mẫu, cùng
 *       trạng thái chọn với hộp Xuất ảnh, thay cho công tắc.
 *   (3) CHI TIẾT thấy ngay: hai `SettingRow` «Khổ trang» (mm · px) và «Chất lượng» (JPG 95 ·
 *       300 DPI · sRGB, chấm «?» nói không có CMYK). NÂNG CAO = `Disclosure` chỉ cho thứ kỹ
 *       thuật của nhà in: dấu cắt xén (mm) — mờ khi không làm PDF thay vì biến mất.
 *   (4) TÓM TẮT ở chân trái; lúc chạy chân đổi thành «Trang 1/2» + Huỷ.
 *   (5) Đóng + Xuất album; Xuất TẮT khi chưa chọn thư mục hoặc 0 trang (khi ấy callout nói vì sao).
 * Tiến trình, kết quả «n trang · PDF x MB» + «Mở thư mục», lỗi: GIỮ NGUYÊN.
 */
import React from 'react';
import { FileText, FolderOpen, ImageIcon } from 'lucide-react';

import {
  Button, Callout, DialogShell, Disclosure, Input, PresetCard, PresetGrid, ProgressBar, SectionLabel, SettingRow,
} from '../ui';
import { cn } from '../ui/cn';
import { useT } from '../../lib/i18n';
import { isJobTerminal, revealPath, type IccHoSo, type IccYDo } from '../../lib/api';
import { IccHoSoChon } from '../IccHoSoChon';
import { isDialogExportRunning } from '../../lib/exportRunState';
import { dangChayGallery } from '../../lib/galleryRunState';
import { useStore } from '../../store/useStore';
import { albumMm, khoPx, type AlbumDoc } from '../../lib/album';
import {
  QUALITY_TRANG,
  kiemTruocKhiXuat,
  xuatAlbum,
  type KetQuaXuatAlbum,
  type TienDoXuat,
} from '../../lib/albumExport';
import type { CollagePhotoSource } from '../../lib/collage';

/**
 * ƯỚC TÍNH — cùng hai hằng «giây trên megapixel» của hộp Xuất ảnh (`ExportDialog.tsx`,
 * `SECONDS_PER_MP_LOW/HIGH`: 0,18–0,76 s/MP đo trên đường retouch đầy đủ). Mỗi trang album là
 * một tấm `w×h` px đi qua cùng đường ấy cho từng ô, nên nhân MP của trang với số trang. Hiện ra
 * như một KHOẢNG chứ không một con số: ước tính sai dạy người dùng bỏ qua mọi ước tính về sau.
 * Hằng chép tay vì hộp Xuất ảnh không export nó — đổi bên ấy thì đổi cả đây.
 */
const GIAY_MOI_MP_THAP = 0.18;
const GIAY_MOI_MP_CAO = 0.76;

function giay(total: number): string {
  const s = Math.max(0, Math.round(total));
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  const r = s % 60;
  return r === 0 ? `${m} min` : `${m} min ${r} s`;
}

export interface AlbumExportDialogProps {
  open: boolean;
  onClose: () => void;
  album: AlbumDoc;
  /** Nguồn ảnh cho mọi ô — App/Screen gom từ `useStore.photos` (path + params đã `toPlainParams`). */
  nguon: Readonly<Record<string, CollagePhotoSource | undefined>>;
  /** Thư mục đề xuất — thư mục xuất chung của app. */
  thuMucGoiY: string | null;
  onLoi: (msg: string) => void;
}

export function AlbumExportDialog({
  open,
  onClose,
  album,
  nguon,
  thuMucGoiY,
  onLoi,
}: AlbumExportDialogProps): React.ReactElement | null {
  const t = useT();

  const [thuMuc, setThuMuc] = React.useState<string | null>(thuMucGoiY);
  const [lamPdf, setLamPdf] = React.useState(true);
  const [dauCat, setDauCat] = React.useState(0);
  /* HỒ SƠ ĐÍCH của FILE (HM-RT-35) — state riêng của hộp này; vắng = sRGB. */
  const coIcc = useStore((s) => (s.health?.features ?? []).includes('iccDich'));
  const coIccNhung = useStore((s) => (s.health?.features ?? []).includes('iccNhung'));
  const [iccHoSo, setIccHoSo] = React.useState<IccHoSo | null>(null);
  const [iccYDo, setIccYDo] = React.useState<IccYDo>('relative');
  const [iccBpc, setIccBpc] = React.useState(true);
  const [chay, setChay] = React.useState(false);
  const [tienDo, setTienDo] = React.useState<TienDoXuat | null>(null);
  const [xong, setXong] = React.useState<KetQuaXuatAlbum | null>(null);
  /* Cờ huỷ là một OBJECT chia sẻ chứ không phải state: `xuatAlbum` đọc nó trong vòng poll, và
     một giá trị state chụp lúc gọi thì mãi mãi là `false` trong closure ấy. */
  const huyRef = React.useRef({ huy: false });

  React.useEffect(() => {
    if (!open) return;
    setThuMuc(thuMucGoiY);
    setChay(false);
    setTienDo(null);
    setXong(null);
    huyRef.current = { huy: false };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- chốt mặc định TẠI LÚC MỞ
  }, [open]);

  /* Escape KHÔNG đóng khi đang chạy — đóng hộp giữa lô làm người dùng tưởng lô đã dừng. Từ 05/09
     điều kiện ấy là `closeDisabled={chay}` của `DialogShell`, khoá MỘT lần cho cả ba cửa (scrim ·
     Escape · nút ×) thay vì ba chốt rời như bản cũ. */

  const canhBao = React.useMemo(
    () => (open ? kiemTruocKhiXuat(album, nguon) : null),
    [open, album, nguon],
  );

  const chonThuMuc = React.useCallback(async (): Promise<void> => {
    try {
      const { open: openDialog } = await import(/* @vite-ignore */ '@tauri-apps/plugin-dialog');
      const dir = await openDialog({ directory: true, multiple: false });
      if (typeof dir === 'string') setThuMuc(dir);
    } catch (e) {
      onLoi(e instanceof Error ? e.message : String(e));
    }
  }, [onLoi]);

  const batDau = React.useCallback(async (): Promise<void> => {
    if (!thuMuc) return;
    /* CHỐT «MỘT LÔ MỘT LÚC» (24/08) — cùng cửa mà `GalleryDialog.batDau` và `useStore.startExport`
       đứng: hàng đợi retouch của engine chỉ có MỘT luồng, lô album bấm lúc lô khác đang chạy sẽ
       XẾP HÀNG và thanh tiến độ đứng ở «trang 0/N» hàng chục phút không một lời; tệ hơn,
       `Jobs._sweep_design` xoá lớp design giữa hai job. Đọc `getState()` tại thời điểm bấm chứ
       không đăng ký selector — chỗ hỏi là một handler. Chiều ngược lại (⌘E/gallery bấm lúc album
       chạy) do `dangChayAlbum()` ở các cửa kia chặn. */
    const job = useStore.getState().job;
    if ((job && !isJobTerminal(job.state)) || isDialogExportRunning() || dangChayGallery()) {
      onLoi(t('An export is already running — wait for it to finish, or cancel it first.'));
      return;
    }
    setChay(true);
    setXong(null);
    huyRef.current = { huy: false };
    try {
      const kq = await xuatAlbum(
        album,
        nguon,
        {
          thuMuc, lamPdf, dauCatMm: dauCat,
          icc: coIcc && iccHoSo ? { path: iccHoSo.path, yDo: iccYDo, bpc: iccBpc } : null,
        },
        setTienDo,
        huyRef.current,
      );
      setXong(kq);
    } catch (e) {
      onLoi(e instanceof Error ? e.message : String(e));
    } finally {
      setChay(false);
    }
  }, [album, nguon, thuMuc, lamPdf, dauCat, coIcc, iccHoSo, iccYDo, iccBpc, onLoi, t]);

  if (!open || !canhBao) return null;

  const px = khoPx(album);
  const mm = albumMm(album.kho, album.traiHaiTrang, album.tranLeMm);
  const soTrang = canhBao.soTrangXuat;
  const mp = (px.w * px.h) / 1e6;

  /* Dòng tóm tắt ở chân: bao nhiêu trang · ra định dạng gì · bao lâu. Lúc chạy: «Trang 1/2» /
     «Đang ghép PDF…» đứng cạnh nút Huỷ — cùng chỗ, một dòng. */
  const tomTat = chay
    ? tienDo?.giaiDoan === 'PDF'
      ? t('Building the PDF…')
      : t('Page {n} of {total}', { n: String(tienDo?.xong ?? 0), total: String(tienDo?.tong ?? soTrang) })
    : [
        t('{p} pages', { p: soTrang }),
        lamPdf ? 'PDF + JPG' : 'JPG',
        soTrang > 0
          ? `${t('estimated')} ${giay(soTrang * mp * GIAY_MOI_MP_THAP)}–${giay(soTrang * mp * GIAY_MOI_MP_CAO)}`
          : null,
      ]
        .filter(Boolean)
        .join(' · ');

  const coCanhBaoTrang = canhBao.trangRong.length > 0 || canhBao.oRong > 0;

  return (
    <DialogShell
      title={t('Export album')}
      /* Tên quyển ở dòng phụ (05/09): hộp mở trên một màn đã nói tên, nhưng lúc lô chạy mười phút
         người dùng có thể đã quên mình đang xuất quyển nào — một dòng phụ rẻ hơn một cú bấm Huỷ nhầm. */
      subtitle={t('«{name}» — pick a folder, then export', { name: album.ten })}
      onClose={onClose}
      closeLabel={t('Close')}
      width="lg"
      closeDisabled={chay}
      summary={tomTat}
      actions={
        chay ? (
          <Button
            variant="secondary"
            onClick={() => {
              huyRef.current.huy = true;
            }}
          >
            {t('Cancel')}
          </Button>
        ) : (
          <>
            <Button variant="secondary" onClick={onClose}>
              {t('Close')}
            </Button>
            <Button variant="primary" onClick={() => void batDau()} disabled={!thuMuc || soTrang === 0}>
              {t('Export album')}
            </Button>
          </>
        )
      }
    >
      {/* ==================== LƯU VÀO ====================
          Ô đường dẫn đọc-chỉ cùng khuôn `PathField` (chìm, mono, cắt đuôi + `title` đầy đủ) +
          nút «Chọn…» cùng hàng, một chiều cao control `md` — y hộp Xuất ảnh. */}
      <div className="flex flex-col gap-2">
        <SectionLabel size="xs">{t('Save to')}</SectionLabel>
        <div className="flex items-center gap-2">
          <div
            className="flex h-control-md min-w-0 flex-1 items-center rounded-control bg-sunken px-3"
            title={thuMuc ?? undefined}
          >
            <span className={cn('min-w-0 flex-1 truncate', thuMuc ? 'text-mono text-ink' : 'text-caption text-ink-soft')}>
              {thuMuc ?? t('Choose a folder…')}
            </span>
          </div>
          <Button variant="secondary" icon={<FolderOpen />} onClick={() => void chonThuMuc()} disabled={chay}>
            {t('Choose…')}
          </Button>
        </div>
      </div>

      {/* ==================== ĐỊNH DẠNG ====================
          Hai ô mẫu thay công tắc: cùng `PresetCard` + trạng thái chọn với hộp Xuất ảnh. JPG từng
          trang LUÔN được ghi (đầu file) — câu ấy vào chấm «?» của nhãn nhóm, hỏi một lần rồi thôi. */}
      <div className="flex flex-col gap-2">
        <SectionLabel size="xs" info={t('Page JPEGs are always written, PDF or not.')}>
          {t('Format')}
        </SectionLabel>
        <PresetGrid cols={2} role="radiogroup" aria-label={t('Format')}>
          <PresetCard
            radio
            glyph={<FileText />}
            label={t('Multi-page PDF')}
            caption={t('+ page JPGs')}
            selected={lamPdf}
            disabled={chay}
            onClick={() => setLamPdf(true)}
          />
          <PresetCard
            radio
            glyph={<ImageIcon />}
            label={t('Page JPGs only')}
            selected={!lamPdf}
            disabled={chay}
            onClick={() => setLamPdf(false)}
          />
        </PresetGrid>
      </div>

      {/* ==================== CHI TIẾT thấy ngay + NÂNG CAO ====================
          Hai hàng đọc-chỉ nói quyển sẽ ra thế nào (khổ · chất lượng) — cùng `SettingRow` với mọi
          hàng thiết lập của app. Nâng cao chỉ giữ thứ kỹ thuật của nhà in: dấu cắt xén, MỜ khi
          không làm PDF (một control biến mất rồi hiện lại làm hộp nhảy). */}
      <div className="flex flex-col">
        <SettingRow
          label={t('Page size')}
          control={
            <span className="text-mono-sm text-ink">
              {`${mm.w} × ${mm.h} mm · ${px.w} × ${px.h} px`}
            </span>
          }
        />
        <SettingRow
          label={t('Quality')}
          info={coIcc && iccHoSo && lamPdf
            ? (coIccNhung
              ? t('PDF pages are converted to the printer profile below, and that profile is embedded in the PDF so the lab’s software knows which profile the colours belong to. This is not a colour certification — ask the lab for a proof print.')
              : t('PDF pages are converted to the printer profile below. The profile itself is not embedded in the PDF — tell the lab which profile you used.'))
            : t('sRGB only, no CMYK — a print shop that needs CMYK must know it from here, not when the file comes back.')}
          control={(
            <span className="text-mono-sm text-ink" data-album-chat-luong="">
              {coIcc && iccHoSo && lamPdf
                ? `JPG ${QUALITY_TRANG} · ${album.dpi} DPI · PDF ${iccHoSo.kenh} · ${iccHoSo.ten}`
                : `JPG ${QUALITY_TRANG} · ${album.dpi} DPI · sRGB`}
            </span>
          )}
        />
        <Disclosure
          summary={
            <span className="flex min-w-0 items-center gap-2">
              <span>{t('Advanced')}</span>
              <span className="truncate text-ink-mute">
                {coIcc ? `${t('Crop marks (mm)')} · ${t('Printer profile')}` : t('Crop marks (mm)')}
              </span>
            </span>
          }
        >
          <SettingRow
            label={t('Crop marks (mm)')}
            info={t('0 = none. A white band this wide is added round each page, with the trim marks in it.')}
            id="album-dau-cat"
            disabled={!lamPdf}
            control={
              <Input
                id="album-dau-cat"
                size="sm"
                mono
                type="number"
                inputMode="decimal"
                min={0}
                max={30}
                step={1}
                className="w-16"
                value={String(dauCat)}
                onChange={(e) => setDauCat(Math.max(0, Math.min(30, Number(e.target.value) || 0)))}
                disabled={chay || !lamPdf}
              />
            }
          />
          {coIcc ? (
            <div className="flex flex-col gap-1 py-1.5" data-album-icc="">
              <span className={cn('text-label-xs uppercase', lamPdf ? 'text-ink-soft' : 'text-ink-mute')}
                title={t('Converts every PDF page from sRGB to the .icc/.icm profile your print lab sent. The page JPEGs stay sRGB. This is separate from the soft proof in the Colour tab.')}>
                {t('Printer profile')}
              </span>
              <IccHoSoChon ten="album" hoSo={iccHoSo} yDo={iccYDo} bpc={iccBpc} disabled={chay || !lamPdf}
                onHoSo={setIccHoSo} onYDo={setIccYDo} onBpc={setIccBpc} />
            </div>
          ) : null}
        </Disclosure>
      </div>

      {/* CẢNH BÁO — chỉ khi có gì đáng nói; con số bình thường đã ở chân hộp. */}
      {soTrang === 0 ? (
        <Callout tone="warn" size="sm">
          {t('Every page in this album is still empty — nothing to export.')}
        </Callout>
      ) : coCanhBaoTrang ? (
        <Callout tone="warn" size="sm">
          {[
            canhBao.trangRong.length ? t('{n} empty pages are skipped.', { n: String(canhBao.trangRong.length) }) : null,
            canhBao.oRong ? t('{n} cells are still empty.', { n: String(canhBao.oRong) }) : null,
          ]
            .filter(Boolean)
            .join(' ')}
        </Callout>
      ) : null}

      {canhBao.anhMat.length ? (
        <Callout tone="warn" size="sm">
          {t('{n} photos are no longer in the library — those cells print empty.', {
            n: String(canhBao.anhMat.length),
          })}
        </Callout>
      ) : null}

      {chay ? (
        <ProgressBar
          value={tienDo && tienDo.tong ? (tienDo.xong / tienDo.tong) * 100 : 0}
          aria-label={t('Export album')}
        />
      ) : null}

      {xong ? (
        <Callout
          tone="info"
          size="sm"
          actions={
            <Button
              variant="secondary"
              onClick={() => void revealPath(xong.pdf?.path ?? xong.thuMucTrang).catch(() => undefined)}
            >
              {t('Open folder')}
            </Button>
          }
        >
          {xong.pdf
            ? t('{n} pages · PDF {mb} MB', {
                n: String(xong.duongDanTrang.length),
                mb: (xong.pdf.bytes / 1e6).toFixed(1),
              }) + (xong.pdf.icc
                ? ` · ${xong.pdf.icc.kenh} · ${xong.pdf.icc.ten}${xong.pdf.icc.nhung ? ` · ${t('ICC profile embedded')}` : ''}`
                : '')
            : t('{n} page JPEGs written.', { n: String(xong.duongDanTrang.length) })}
        </Callout>
      ) : null}
    </DialogShell>
  );
}
