/**
 * HỘP «GIAO KHÁCH» — dựng một gallery web tĩnh từ lô ảnh đang có (mục 8, phiên 3).
 *
 * ================================================================================================
 * VÌ SAO STATE Ở ĐÂY CHỨ KHÔNG Ở `<App>`
 * ================================================================================================
 * Lệ của app là ba callback đi từ `<App>` xuống (xem đầu `BuoiChupBar.tsx`), vì hộp thoại thường
 * cần thứ chỉ `<App>` biết: bộ nạp thư mục, gợi ý từ lần mở trước. Hộp NÀY thì không cần gì của
 * `<App>` cả — nó đọc ảnh từ store, hỏi thư mục bằng chính hộp thoại hệ điều hành, và trả kết quả
 * vào store. Kéo thêm ba prop xuyên qua `<Header>` chỉ để giữ hình thức là thêm ba chỗ để lệch.
 * Nên `<BuoiChupBar>` giữ cờ mở, và MOUNT hộp này chỉ khi mở.
 *
 * MOUNT-KHI-MỞ chứ không «luôn mounted, tự trả null» như `BuoiChupDialog`: hộp này đăng ký
 * `s.photos` — thứ đổi tham chiếu ở MỌI khung `/preview`. Luôn mounted nghĩa là mỗi khung preview
 * kéo cả header vẽ lại. Đổi lại, lô xuất KHÔNG chết theo hộp: nó sống ở tầng module
 * (`lib/galleryXuat.ts`), nên đóng hộp giữa chừng là chuyện an toàn.
 */

import React from 'react';
import { FolderOpen } from 'lucide-react';
import { engineFeatures, isJobTerminal, pickExportFolder as apiPickFolder, revealPath as apiRevealPath } from '../lib/api';
import { isDesktop } from '../lib/pick';
import { makeText, type DesignDoc } from '../lib/design';
import { KHO_XEM, uocTinhMb, uocTinhPhut } from '../lib/gallery';
import { dangChayAlbum } from '../lib/albumRunState';
import { quenTienDoGallery, theoDoiGallery, tienDoGallery } from '../lib/galleryRunState';
import { huyXuatGallery, xuatGallery } from '../lib/galleryXuat';
import { homNay, timBuoi } from '../lib/buoiChup';
import { useT } from '../lib/i18n';
import { isDialogExportRunning } from '../lib/exportRunState';
import { toPlainParams } from '../lib/types';
import { useStore, visiblePhotoIds } from '../store/useStore';
import {
  Button, Chip, DialogShell, Field, ProgressBar, SectionLabel, SegmentedControl, Switch, Toolbar,
} from './ui';

const INPUT_CLASS =
  'h-control-md w-full min-w-0 rounded-control border border-hairline bg-sunken px-2.5 ' +
  'text-body-md text-ink outline-none focus:border-brand';

type PhamVi = 'chon' | 'giu' | 'loc' | 'buoi';

export interface GalleryDialogProps {
  onClose: () => void;
}

export function GalleryDialog({ onClose }: GalleryDialogProps) {
  const t = useT();
  const photos = useStore((s) => s.photos);
  const photoIds = useStore((s) => s.photoIds);
  const selectedIds = useStore((s) => s.selectedIds);
  const stripFilter = useStore((s) => s.stripFilter);
  const stripSort = useStore((s) => s.stripSort);
  const stripSortDesc = useStore((s) => s.stripSortDesc);
  const buois = useStore((s) => s.buois);
  const buoiId = useStore((s) => s.buoiId);
  const outputDir = useStore((s) => s.outputDir);
  const setOutputDir = useStore((s) => s.setOutputDir);
  const nhoGallery = useStore((s) => s.nhoGallery);
  const pushToast = useStore((s) => s.pushToast);
  const jobDangChay = useStore((s) => Boolean(s.job) && !isJobTerminal(s.job?.state));

  /* Tiến độ đọc từ SỔ CẤP MODULE — cùng khuôn `getDialogExportSnapshot` của Header: hộp này chỉ
     là một cửa sổ nhìn vào lô, không phải nơi lô sống. */
  const tienDo = React.useSyncExternalStore(theoDoiGallery, tienDoGallery, tienDoGallery);

  const buoi = React.useMemo(() => timBuoi(buois, buoiId), [buois, buoiId]);

  /* Bốn lô ứng viên. Tính trong `useMemo` của MÀN HÌNH, không trong selector: một selector trả
     mảng mới mỗi lần chạy là vòng render vô hạn (gate `check:selectors`). */
  const lo = React.useMemo(() => {
    const thuc = (ids: readonly string[]) =>
      ids.filter((id) => {
        const p = photos[id];
        // Canvas/collage không có file nguồn ⇒ không vào gallery; ảnh hỏng cũng không.
        return Boolean(p?.path) && p?.error?.kind !== 'unreadable';
      });
    return {
      chon: thuc(selectedIds),
      giu: thuc(photoIds.filter((id) => photos[id]?.cull === 'pick')),
      loc: thuc(visiblePhotoIds({ photoIds, photos, stripFilter, stripSort, stripSortDesc })),
      buoi: thuc(buoiId ? photoIds.filter((id) => photos[id]?.buoiId === buoiId) : []),
    } as Record<PhamVi, string[]>;
  }, [photos, photoIds, selectedIds, stripFilter, stripSort, stripSortDesc, buoiId]);

  /* BAO NHIÊU TẤM BỊ LOẠI VÌ APP CHƯA ĐỌC ĐƯỢC — và vì sao con số này phải hiện ra.
     Engine không chạy ⇒ MỌI tấm mang `error.kind === 'unreadable'` ⇒ cả bốn lô đếm 0 ⇒ hộp thoại
     trở thành một màn hình câm: bốn số không, một nút mờ, không một chữ nào nói tại sao. Đúng cái
     bất biến §I-9 («engine hỏng và engine không gọi được là hai màn hình khác nhau») và cái luật
     «không return câm» của `startExport`. Một dòng, đúng lúc nó có nghĩa. */
  const soHong = React.useMemo(
    () => photoIds.filter((id) => photos[id]?.error?.kind === 'unreadable').length,
    [photoIds, photos],
  );

  /* Phạm vi MẶC ĐỊNH theo cái đang có, đúng luật §5.1 của cả app: đang chọn thì lô chọn; không
     thì ảnh GIỮ (đó là bộ mà studio muốn giao); không có nữa thì cả dải đang bày. Nấc GIỮ đọc
     `lo.giu` chứ không quét `photos` thô: bộ lọc `thuc()` đã loại canvas/ảnh hỏng, nên engine
     không chạy ⇒ cả bốn lô đếm 0 ⇒ vẫn rơi về 'loc' và đường cảnh báo §I-9 giữ nguyên. */
  const [phamVi, setPhamVi] = React.useState<PhamVi>(() =>
    selectedIds.length > 0 ? 'chon' : lo.giu.length > 0 ? 'giu' : 'loc',
  );
  /* Mảng MỚI ở mỗi lượt render thì `useCallback` nào ôm nó cũng vô hiệu — và `dungGallery`
     bên dưới chính là một cái. Giữ tham chiếu theo đúng hai thứ quyết định nó. */
  const ids = React.useMemo(() => lo[phamVi] ?? [], [lo, phamVi]);

  const [tenKhach, setTenKhach] = React.useState(() => buoi?.tenKhach ?? '');
  const [ngayChup, setNgayChup] = React.useState(() => buoi?.ngayChup ?? homNay());
  const [khoXem, setKhoXem] = React.useState<number>(1600);
  const [loiNhan, setLoiNhan] = React.useState('');
  const [choTai, setChoTai] = React.useState(false);
  const [coTran, setCoTran] = React.useState(false);
  const [soToiDa, setSoToiDa] = React.useState('80');
  const [coMatKhau, setCoMatKhau] = React.useState(false);
  const [matKhau, setMatKhau] = React.useState('');
  const [coDau, setCoDau] = React.useState(false);
  const [chuDau, setChuDau] = React.useState(() => buoi?.tenKhach || 'SKY Studio');
  /* CỜ 'exifOut' (mũi X, 23/08). Hộp này KHÔNG cho chọn mức — gallery luôn đi `sach`, và một
     công tắc thứ mười một trong hộp đã dài này chỉ để bật lại một thứ không ai muốn bật là
     một công tắc để bấm nhầm. Nhưng cờ vẫn phải hỏi: câu chữ dưới ô «Khổ xem» HỨA rằng ảnh
     giao đi không mang thông tin máy ảnh, và với engine chưa khởi động lại thì lời hứa ấy
     sai — nên nó phải đổi thành lời cảnh báo, chứ không được biến mất. */
  const [coExifOut, setCoExifOut] = React.useState<boolean | null>(null);
  const [coLamNetXuat, setCoLamNetXuat] = React.useState(false);
  const [lamNetXuat, setLamNetXuat] = React.useState<'tat' | 'web'>('web');
  React.useEffect(() => {
    let song = true;
    void engineFeatures().then((f) => {
      if (!song) return;
      setCoExifOut(f.includes('exifOut'));
      setCoLamNetXuat(f.includes('lamNetXuat'));
    });
    return () => {
      song = false;
    };
  }, []);

  const dangChay =
    tienDo !== null && (tienDo.pha === 'chuan-bi' || tienDo.pha === 'dang-chay' || tienDo.pha === 'ghi-trang');
  const mb = uocTinhMb(ids.length, khoXem, coExifOut === true);
  /* HAI CON SỐ, KHÔNG MỘT. «Bao nhiêu MB» nói về việc của KHÁCH (tải bằng 3G có nổi không), «bao
     nhiêu phút» nói về việc của STUDIO (bấm rồi đi pha cà phê, hay ngồi chờ). Đo thật 23/08: p50
     3,3–6,7 s/ảnh tuỳ số mặt trong khung ⇒ 300 ảnh là 17–35 phút. Giấu con số ấy đi là để người
     dùng tưởng app treo ở giây thứ ba mươi. */
  const phut = uocTinhPhut(ids.length);

  const chonThuMuc = React.useCallback(() => {
    void (async () => {
      // Cùng hai đường với `<App>.onChooseOutputDir`: desktop đi plugin-dialog, bản web nhờ engine
      // bày hộp thoại (`POST /pick-folder`) vì webview cố tình giấu đường dẫn tuyệt đối.
      if (isDesktop()) {
        const { open: openDialog } = await import('@tauri-apps/plugin-dialog');
        const dir = await openDialog({ directory: true, multiple: false });
        if (typeof dir === 'string') setOutputDir(dir);
        return;
      }
      try {
        const r = await apiPickFolder();
        if (r.path) setOutputDir(r.path);
      } catch {
        pushToast('error', t('This engine build cannot open a folder picker — type the path instead.'));
      }
    })();
  }, [setOutputDir, pushToast, t]);

  const batDau = React.useCallback(() => {
    /* CHỐT «MỘT LÔ MỘT LÚC» ở CẢ HAI CHIỀU: chiều kia (⌘E khi gallery đang chạy) do
       `useStore.startExport` đọc `dangChayGallery()`. Lý do là hàng đợi engine một luồng +
       `_sweep_design` xoá lớp giữa hai job — xem `lib/galleryRunState.ts`. Vế `dangChayAlbum()`
       (24/08): lô in album cũng đi qua đúng hàng đợi ấy. */
    if (jobDangChay || isDialogExportRunning() || dangChayAlbum()) {
      pushToast('warn', t('An export is already running — wait for it to finish, or cancel it first.'));
      return;
    }
    const watermark: DesignDoc | null =
      coDau && chuDau.trim()
        ? {
            /* Doc dựng bằng `makeText` của chính tab Thiết kế — KHÔNG tự bịa một hình dạng layer
               thứ hai. Ba số dưới đây là toàn bộ phần «watermark» của nó: chữ nằm giữa, nghiêng
               −24°, mờ 30%. Muốn logo/hoa văn thì đó là việc của tab Thiết kế + khuôn xuất, không
               phải của hộp này. */
            layers: [
              {
                ...makeText(chuDau.trim()),
                anchor: 'cc',
                size: 0.11,
                rotation: -24,
                opacity: 0.3,
              },
            ],
          }
        : null;

    void xuatGallery({
      anh: ids.map((id) => {
        const p = photos[id]!;
        return {
          id,
          path: p.path,
          name: p.name,
          mp: p.meta?.mp ?? null,
          /* `toPlainParams` chứ không phải `p.params` thô — cùng cửa mà `startExport` và hộp
             thoại Xuất đi qua: nó dựng lại object theo ĐÚNG bản khai `TEMPLATE`, nên một trường
             thừa còn sót trong RAM không lọt xuống engine. Và params đi NGUYÊN chứ không rỗng:
             khách phải thấy ảnh ĐÃ chỉnh tới lúc này, không phải ảnh RAW. */
          params: toPlainParams(p.params),
        };
      }),
      tenKhach: tenKhach.trim(),
      ngayChup,
      buoiId,
      thuMucCha: outputDir ?? '',
      khoXem,
      loiNhan: loiNhan.trim(),
      choTaiBanNho: choTai,
      soToiDa: coTran && Number(soToiDa) > 0 ? Math.floor(Number(soToiDa)) : null,
      matKhau: coMatKhau ? matKhau : '',
      watermark,
      lamNetXuat: coLamNetXuat ? lamNetXuat : 'tat',
    })
      .then((doc) => {
        nhoGallery(buoiId, doc.galleryId);
        pushToast('ok', t('The client gallery is ready — {n} photos.', { n: doc.anh.length }));
      })
      .catch((error: unknown) => {
        pushToast('error', error instanceof Error ? error.message : String(error));
      });
  }, [
    jobDangChay, pushToast, t, coDau, chuDau, ids, photos, tenKhach, ngayChup, buoiId, outputDir,
    khoXem, loiNhan, choTai, coTran, soToiDa, coMatKhau, matKhau, coLamNetXuat, lamNetXuat, nhoGallery,
  ]);

  const xong = tienDo !== null && tienDo.pha === 'xong' && tienDo.doc !== null;

  /* ĐÓNG HỘP = QUÊN ẢNH CHỤP CỦA LÔ ĐÃ XONG. Thiếu vế này thì lần mở sau vẫn thấy bảng kết quả
     của lô hôm qua thay vì cái phiếu để dựng lô mới — và không có nút nào thoát ra khỏi nó.
     Lô ĐANG chạy thì `quenTienDoGallery` tự bỏ qua: sổ phải sống lâu hơn hộp thoại. */
  const dong = React.useCallback(() => {
    quenTienDoGallery();
    onClose();
  }, [onClose]);

  /* Escape đóng — lệ modal của cả app (bảng phím tắt hứa «Esc — đóng hộp thoại đang mở»), và
     với hộp này còn nặng hơn: `aria-modal` đã tắt MỌI phím khác của app, nên thiếu Escape là bàn
     phím chết hẳn khi hộp đang mở. Từ 05/09 phím ấy nằm trong `DialogShell`, và chốt `!dangChay`
     đi qua `closeDisabled` bên dưới — một chỗ khoá cho cả ba cửa (scrim · Escape · nút ×) thay
     vì ba chốt rời như bản cũ: đóng hộp giữa lô làm người dùng tưởng lô đã dừng. */

  /* CHÂN HỘP GHIM, hai mặt hai bộ nút — trước 05/09 mỗi mặt tự vẽ một `<Divider/>` + một hàng
     nút cuối thân, nên hàng nút của mặt CÀI ĐẶT cuộn khuất khi cửa sổ thấp (đúng ca 1024×700). */
  const chan =
    dangChay || xong ? (
      <Toolbar className="justify-end">
        {dangChay ? (
          <Button variant="secondary" onClick={() => void huyXuatGallery()}>
            {t('Cancel')}
          </Button>
        ) : (
          <>
            {tienDo?.thuMuc ? (
              <Button
                variant="secondary"
                icon={<FolderOpen />}
                onClick={() => {
                  // Engine mở Finder (`POST /reveal`); engine cũ/lỗi thì chép đường dẫn —
                  // cùng đường lui với `<App>.onRevealPath`, nút không bao giờ chết câm.
                  void apiRevealPath(tienDo.thuMuc).catch(() => {
                    void navigator.clipboard?.writeText(tienDo.thuMuc);
                    pushToast('ok', t('Path copied to clipboard.'));
                  });
                }}
              >
                {t('Open the folder')}
              </Button>
            ) : null}
            <Button variant="primary" onClick={dong}>
              {t('Done')}
            </Button>
          </>
        )}
      </Toolbar>
    ) : (
      <Toolbar grow>
        <Chip tone={ids.length > 0 ? 'neutral' : 'amber'} size="micro" shape="pill">
          {t('{n} photos · about {mb} MB · about {phut} min', { n: ids.length, mb, phut })}
        </Chip>
        <Toolbar>
          <Button variant="ghost" onClick={dong}>
            {t('Close')}
          </Button>
          <Button
            variant="primary"
            disabled={ids.length === 0 || !outputDir}
            title={
              ids.length === 0
                ? t('This batch is empty.')
                : !outputDir
                  ? t('Choose where the gallery folder goes')
                  : undefined
            }
            onClick={batDau}
          >
            {t('Build the gallery')}
          </Button>
        </Toolbar>
      </Toolbar>
    );

  return (
    <DialogShell
      title={t('Hand over to the client')}
      onClose={dong}
      closeLabel={t('Close')}
      width="lg"
      /* ĐANG GHI GALLERY thì mọi cửa đóng khoá lại (scrim · Escape · nút ×) — một lô đang viết
         file ra đĩa mà hộp biến mất là người dùng mất chỗ đứng duy nhất để bấm Huỷ. */
      closeDisabled={dangChay}
      footer={chan}
    >
      {dangChay || xong ? (
        <>
            <ProgressBar
              value={tienDo && tienDo.total > 0 ? Math.round((tienDo.done / tienDo.total) * 100) : 0}
              tone={tienDo?.pha === 'loi' ? 'danger' : 'brand'}
            />
            <span className="text-body-md text-ink">
              {tienDo?.pha === 'chuan-bi'
                ? t('Getting ready…')
                : tienDo?.pha === 'ghi-trang'
                  ? t('Writing the web page…')
                  : t('{done} of {total} photos', { done: tienDo?.done ?? 0, total: tienDo?.total ?? 0 })}
            </span>
            {tienDo?.thuMuc ? (
              <p className="truncate text-mono-sm text-ink-soft" title={tienDo.thuMuc}>
                {tienDo.thuMuc}
              </p>
            ) : null}
            {tienDo?.boQua.length ? (
              <p className="text-caption text-warn">
                {t('{n} photos could not be read and were left out.', { n: tienDo.boQua.length })}
              </p>
            ) : null}
            {tienDo?.loi ? <p className="text-caption text-warn">{tienDo.loi}</p> : null}
            {xong ? (
              <p className="text-caption text-ink-soft">
                {t('Give the client the whole folder. Open index.html on a computer — Chrome or Safari.')}
              </p>
            ) : null}
        </>
      ) : (
        <>
          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto">
              {/* PHẠM VI — lựa chọn số một, đứng đầu. Lô đếm 0 vẫn hiện (kèm số) chứ không biến
                  mất: một lựa chọn nhấp nháy theo trạng thái là một lựa chọn người dùng không
                  bao giờ học được. */}
              <Field label={t('Which photos')}>
                <SegmentedControl
                  value={phamVi}
                  onChange={(v) => setPhamVi(v as PhamVi)}
                  options={[
                    { value: 'chon', label: `${t('Selected')} (${lo.chon.length})` },
                    { value: 'giu', label: `${t('Keep')} (${lo.giu.length})` },
                    { value: 'loc', label: `${t('On the filmstrip')} (${lo.loc.length})` },
                    { value: 'buoi', label: `${t('This shoot')} (${lo.buoi.length})` },
                  ]}
                />
                {soHong > 0 ? (
                  <p className="mt-1 text-caption text-warn">
                    {t('{n} photos are left out — this app cannot read them right now (is the engine running?).', {
                      n: soHong,
                    })}
                  </p>
                ) : null}
              </Field>

              <div className="flex flex-col gap-1 rounded-control bg-sunken p-3">
                <div className="flex items-center gap-3">
                  <div className="min-w-0 flex-1">
                    {/* Nhãn nhóm qua `<SectionLabel>` và viết THƯỜNG (luật chữ §1, chuẩn hoá
                        05/09) — chuỗi HOA cũ vẫn còn trong từ điển cho nơi khác dùng. */}
                    <SectionLabel size="xs">{t('Output folder')}</SectionLabel>
                    {isDesktop() ? (
                      <div className="truncate text-body-md text-ink" title={outputDir ?? undefined}>
                        {outputDir ?? t('Choose where the gallery folder goes')}
                      </div>
                    ) : (
                      <input
                        className={INPUT_CLASS}
                        value={outputDir ?? ''}
                        placeholder={t('Choose where the gallery folder goes')}
                        spellCheck={false}
                        aria-label={t('Output folder')}
                        onChange={(e) => setOutputDir(e.currentTarget.value || null)}
                      />
                    )}
                  </div>
                  <Button size="sm" icon={<FolderOpen />} onClick={chonThuMuc}>
                    {t('Choose…')}
                  </Button>
                </div>
                <p className="text-caption text-ink-soft">
                  {t('A folder named “Gallery <client> <date>” is created inside it.')}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <Field label={t('Client')} htmlFor="gal-ten">
                  <input
                    id="gal-ten"
                    value={tenKhach}
                    maxLength={120}
                    onChange={(e) => setTenKhach(e.target.value)}
                    className={INPUT_CLASS}
                  />
                </Field>
                <Field label={t('Shoot date')} htmlFor="gal-ngay">
                  <input
                    id="gal-ngay"
                    type="date"
                    value={ngayChup}
                    onChange={(e) => setNgayChup(e.target.value)}
                    className={INPUT_CLASS}
                  />
                </Field>
              </div>

              {/* KHỔ XEM + LÀM NÉT ĐẦU RA — hai lựa chọn quyết định độ sắc và dung lượng tải 3G của khách. */}
              <div className={coLamNetXuat ? 'grid grid-cols-2 gap-3' : undefined}>
                <Field label={t('Preview size')}>
                  <SegmentedControl
                    fullWidth
                    value={String(khoXem)}
                    onChange={(v) => setKhoXem(Number(v))}
                    options={KHO_XEM.map((k) => ({
                      value: String(k),
                      label: k === 1600 ? `${k} px` : `${k} px · ${t('light')}`,
                    }))}
                  />
                </Field>
                {coLamNetXuat ? (
                  <Field label={t('Output sharpening')}>
                    <SegmentedControl<'tat' | 'web'>
                      fullWidth
                      value={lamNetXuat}
                      onChange={setLamNetXuat}
                      options={[
                        { value: 'tat', label: t('Off') },
                        { value: 'web', label: t('Web'), title: t('Light, for screens: web, Facebook, Zalo') },
                      ]}
                    />
                  </Field>
                ) : null}
              </div>

              {/* MỘT DÒNG NÓI RÕ, KHÔNG GIẤU (mũi X). Ảnh gallery đi ra ngoài studio, nên việc
                  gỡ MakerNote + số seri máy phải được KHAI BÁO chứ không làm lặng lẽ: người
                  dùng có quyền biết file mình giao khác file mình có ở chỗ nào. */}
              {coExifOut === false ? (
                <p className="-mt-1 text-caption text-warn">
                  {t('This engine build still copies camera info (model, serial number) into the gallery photos. Restart the engine to strip it.')}
                </p>
              ) : (
                <p className="-mt-1 text-caption text-ink-soft">
                  {t('Camera info is stripped from gallery photos: no maker note, no body or lens serial number, no GPS. Capture date and exposure settings stay.')}
                </p>
              )}

              <Field label={t('Message for the client')} htmlFor="gal-nhan">
                <textarea
                  id="gal-nhan"
                  value={loiNhan}
                  maxLength={600}
                  rows={2}
                  onChange={(e) => setLoiNhan(e.target.value)}
                  placeholder={t('e.g. Pick the shots you love, we retouch those.')}
                  className={INPUT_CLASS + ' h-auto py-2'}
                />
              </Field>

              <div className="flex flex-col gap-2">
                <CongTac on={choTai} onToggle={setChoTai} nhan={t('Let the client download the preview files')} />
                <CongTac on={coTran} onToggle={setCoTran} nhan={t('Limit how many they can pick')} />
                {coTran ? (
                  <input
                    aria-label={t('Limit how many they can pick')}
                    value={soToiDa}
                    inputMode="numeric"
                    onChange={(e) => setSoToiDa(e.target.value.replace(/\D/g, '').slice(0, 4))}
                    className={INPUT_CLASS}
                  />
                ) : null}
                <CongTac on={coDau} onToggle={setCoDau} nhan={t('Watermark the preview photos')} />
                {coDau ? (
                  <input
                    aria-label={t('Watermark the preview photos')}
                    value={chuDau}
                    maxLength={60}
                    onChange={(e) => setChuDau(e.target.value)}
                    className={INPUT_CLASS}
                  />
                ) : null}
                <CongTac on={coMatKhau} onToggle={setCoMatKhau} nhan={t('Ask for a password')} />
                {coMatKhau ? (
                  <>
                    <input
                      aria-label={t('Ask for a password')}
                      value={matKhau}
                      maxLength={60}
                      onChange={(e) => setMatKhau(e.target.value)}
                      className={INPUT_CLASS}
                    />
                    {/* NÓI THẲNG NÓ LÀ GÌ. Trang chạy từ file://, ảnh nằm sờ sờ trong thư mục
                        `anh/` — gọi đây là «bảo mật» là nói dối người đang trả tiền cho ta. */}
                    <p className="text-caption text-ink-soft">
                      {t('This only keeps a stray click out — anyone who opens the folder still sees the photos.')}
                    </p>
                  </>
                ) : null}
              </div>
            </div>

        </>
      )}
    </DialogShell>
  );
}

/**
 * MỘT HÀNG CÔNG TẮC — `<Switch>` là một `<span>` chỉ để VẼ (xem đầu `ui/Switch.tsx`), người gọi
 * phải tự bọc phần bấm được. Gói ở đây một lần thay vì nhớ `aria-pressed` ở bốn chỗ.
 */
function CongTac({ on, onToggle, nhan }: { on: boolean; onToggle: (v: boolean) => void; nhan: string }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={() => onToggle(!on)}
      className="flex items-center gap-2 rounded-control px-1 py-1 text-left hover:bg-sunken"
    >
      <Switch name={<span className="text-body-md text-ink">{nhan}</span>} on={on} />
    </button>
  );
}
