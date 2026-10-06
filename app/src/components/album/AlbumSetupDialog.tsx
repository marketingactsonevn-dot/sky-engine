/**
 * DỰNG ALBUM — hộp thoại thu bốn quyết định rồi trả về một `AlbumDoc` hoàn chỉnh.
 *
 * ================================================================================================
 * BỐN QUYẾT ĐỊNH, KHÔNG HƠN
 * ================================================================================================
 *   1. LẤY ẢNH TỪ ĐÂU  — ảnh GIỮ của buổi (mặc định: nối thẳng vào kết quả cull/gallery, khách
 *                        chọn xong là có sẵn danh sách) · ảnh đang chọn · cả buổi · cả thư viện
 *   2. KHỔ GIẤY        — 20×30 · 30×30 · 30×45, hoặc gõ tay; kèm công tắc TRẢI HAI TRANG
 *   3. SỐ TRANG        — gợi ý ~3 ảnh/trang, sửa được; sai thì nói NGAY tại chỗ chứ không để
 *                        nút Tạo im lặng không phản ứng
 *   4. TRÀN LỀ + LỀ AN TOÀN — hai số mm, mặc định 3 và 8
 *
 * Mọi thứ còn lại (bố cục từng trang, ảnh nào vào ô nào, canh mặt) do `dungAlbum()` quyết theo
 * hướng ảnh — và người dùng sửa lại từng trang ở màn Album. Bắt chọn bố cục cho 10 trang TRƯỚC
 * KHI nhìn thấy ảnh là bắt đoán mò. (Vì thế hộp này KHÔNG có lưới bố cục — khác Ghép ảnh mới.)
 *
 * ================================================================================================
 * REDESIGN — SAME PATTERN AS NEW DOCUMENT / NEW COLLAGE / EXPORT
 * ================================================================================================
 * Measured before the change (real Chrome, VI, dark, 6 photos): 672×599, no scrolling — height was
 * not the problem. The dialog stood OUTSIDE the family: photo source and page size used
 * `SegmentedControl` (a different «selected» look from the `PresetCard` tiles of the other three
 * dialogs — two patterns to learn for one job); seven stacked `Field`s, each with its own label
 * line; and «2 trang · 6 ảnh · 3 ô mỗi trang» was a 56px callout in the BODY. Rule: estimates and
 * summaries belong in the `DialogShell` footer `summary`, never in the body.
 *
 * Nay theo đúng NĂM BẬC của Q12:
 *   (1) tiêu đề + phụ đề mục đích «Chọn ảnh, rồi khổ trang»
 *   (2) LỰA CHỌN CHÍNH — ẢNH: `PresetCard` `md` + icon + CON SỐ (cùng thẻ phạm vi của hộp Xuất,
 *       `tick={false}` vì số đậm đã là tín hiệu thứ hai trong cột 154px) · KHỔ: `PresetCard`
 *       `stack` 48px (hình tỉ lệ 16px trước nhãn, px ở 300 DPI dòng hai) + Rộng×Cao cm cùng hàng
 *       — gõ vào ô là rời ô mẫu (khổ tự gõ), y Ghép ảnh mới.
 *   (3) CHI TIẾT thấy ngay — `SwitchRow` trải hai trang; MỘT hàng bốn ô: tên · số trang · tràn lề
 *       · lề an toàn (tên rộng, ba ô số 96px).
 *   (4) TÓM TẮT ở chân trái «6 ảnh · 20×30 cm · 2 trang · 3 ô/trang · 2433×3614 px».
 *   (5) Huỷ + Dựng album; Dựng TẮT theo hợp lệ thật: ô Rộng/Cao trống ⇒ tắt (bản cũ kẹp lặng lẽ
 *       về 1 cm), nhóm 0 ảnh / không chia được trang ⇒ tắt + callout nói vì sao.
 * Không control nào mất: 15 → 15 (bốn nguồn, ba khổ, Rộng, Cao, trải, tên, trang, tràn, lề, ×).
 *
 * ================================================================================================
 * SAME FAMILY AS THE OTHER THREE CREATE DIALOGS (Boss order: redesign the New Album pop-up)
 * ================================================================================================
 * Like «Tài liệu mới», «Ghép ảnh mới» and «Xuất», it uses THREE NUMBERED COLUMNS + a preview frame at
 * the `tao` size (1080px), not a single 672px column: users who learned one pattern for three
 * dialogs must not meet a fourth that speaks another language.
 *
 * Each column answers exactly one question:
 *   ① Chọn ảnh   — four source tiles (an `auto` grid: tiles keep their size and extra width becomes
 *                  another column, instead of a fixed column count stretching each tile)
 *   ② Khổ trang  — three size tiles + typed Width×Height + the two-page spread switch
 *   ③ Xem trước & thiết lập — a PREVIEW FRAME at the exact aspect of the page to be built, then
 *      name · page count · bleed · safe margin, then four lines of figures
 * Column ③ declares `spanMid`: with three child columns in a two-column grid at the middle
 * breakpoint, the third column drops to row two and leaves a gap as tall as the tallest column.
 *
 * KHÔNG control nào mất trong lượt đổi này: 15 → 15.
 *
 * Khuôn modal: `DialogShell` — vỏ CHUNG của app. Scrim `bg-ink/30` KHÔNG blur (người dựng album
 * cần thấy dải phim phía sau), đầu và chân GHIM, thân cuộn, Escape đóng. Người gọi GIỮ mounted và
 * chỉ bật/tắt `open`.
 */
import React from 'react';
import { CalendarDays, CheckSquare, Flag, ImagePlus, Images } from 'lucide-react';

import {
  Button, Callout, DialogColumn, DialogColumns, DialogPreview, DialogShell, DialogStep, Input,
  PresetCard, PresetGrid, RatioGlyph, StatRow, SwitchRow,
} from '../ui';
import { cn } from '../ui/cn';
import { useT } from '../../lib/i18n';
import {
  KHO_DUNG_SAN,
  LE_AN_TOAN_MM_MAC_DINH,
  O_TOI_DA_MOI_TRANG,
  TRAN_LE_MM_MAC_DINH,
  albumPx,
  chiaTrang,
  dungAlbum,
  soTrangGoiY,
  type AlbumDoc,
  type AnhVao,
  type HopMat,
  type KhoTrang,
} from '../../lib/album';

/**
 * BỐN NGUỒN (05/09 — thêm `buoi`, tách khỏi `tatCa`): bản cũ «Cả thư viện» thực chất là «cả
 * BUỔI đang mở» (màn album lọc theo `buoiId` trước khi đưa sang), nên khi thư viện có ảnh của hai
 * buổi thì nút ấy nói dối con số. Nay «Cả buổi» và «Cả thư viện» là hai nguồn thật sự khác nhau;
 * không mở buổi nào thì «Cả buổi» không hiện.
 */
export type NguonAnh = 'giu' | 'chon' | 'buoi' | 'tatCa';

export interface AlbumSetupDialogProps {
  open: boolean;
  onClose: () => void;
  onCreate: (doc: AlbumDoc) => void;
  /** Tên gợi ý — App ghép từ buổi đang mở («Album <tên khách> <ngày>»). */
  tenGoiY: string;
  buoiId: string | null;
  /** Tên khách của buổi đang mở — dòng phụ của ô «Cả buổi»; `null` = không mở buổi nào. */
  tenBuoi?: string | null;
  anhGiu: readonly AnhVao[];
  anhChon: readonly AnhVao[];
  /** Mọi ảnh của buổi đang mở (rỗng khi không có buổi). */
  anhBuoi?: readonly AnhVao[];
  anhTatCa: readonly AnhVao[];
  /** Hộp mặt đã đo (nếu có) — vắng thì album dựng xong sẽ tự đi đo rồi canh lại. */
  mat?: Readonly<Record<string, HopMat | null | undefined>>;
  /**
   * «Thêm ảnh…» khi thư viện rỗng (05/09): một hộp mà cả bốn nguồn đều 0 và nút Tạo khoá là một
   * hộp không có cửa ra — nút này là cái cửa, đi đúng `pickFiles` + `addPhotos` của app.
   */
  onThemAnh?: () => void;
}

function soNguyen(raw: string, mac: number): number {
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) ? n : mac;
}

/** Số THÔ lúc gõ: ô trống là 0 (⇒ không hợp lệ, Tạo tắt), không kẹp lặng lẽ về 1. */
function soThuc(raw: string): number {
  if (raw.trim() === '') return 0;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

const KHONG_ANH: readonly AnhVao[] = [];

/** Ô số nhỏ (cm/mm/trang) — cùng nhãn caption trên ô như Rộng×Cao của Ghép ảnh mới. */
function ONhap({
  label,
  children,
  className,
}: {
  label: string;
  children: React.ReactNode;
  className?: string;
}): React.ReactElement {
  return (
    <label className={cn('flex min-w-0 flex-col gap-1', className)}>
      <span className="truncate text-caption text-ink-soft">{label}</span>
      {children}
    </label>
  );
}

export function AlbumSetupDialog({
  open,
  onClose,
  onCreate,
  tenGoiY,
  buoiId,
  tenBuoi = null,
  anhGiu,
  anhChon,
  anhBuoi = KHONG_ANH,
  anhTatCa,
  mat,
  onThemAnh,
}: AlbumSetupDialogProps): React.ReactElement | null {
  const t = useT();

  const [ten, setTen] = React.useState(tenGoiY);
  const [nguon, setNguon] = React.useState<NguonAnh>('giu');
  const [khoId, setKhoId] = React.useState<string>(KHO_DUNG_SAN[0]!.id);
  const [rongCm, setRongCm] = React.useState(KHO_DUNG_SAN[0]!.kho.rongCm);
  const [caoCm, setCaoCm] = React.useState(KHO_DUNG_SAN[0]!.kho.caoCm);
  const [trai, setTrai] = React.useState(false);
  const [tranLe, setTranLe] = React.useState(TRAN_LE_MM_MAC_DINH);
  const [anToan, setAnToan] = React.useState(LE_AN_TOAN_MM_MAC_DINH);
  const [soTrang, setSoTrang] = React.useState(1);
  /** Người dùng đã tự gõ số trang chưa — sau đó gợi ý thôi đuổi theo, xem effect bên dưới. */
  const daGoSoTrang = React.useRef(false);

  const theoNguon = (id: NguonAnh): readonly AnhVao[] =>
    id === 'giu' ? anhGiu : id === 'chon' ? anhChon : id === 'buoi' ? anhBuoi : anhTatCa;
  const anh = theoNguon(nguon);
  const coBuoi = buoiId !== null;

  /* Mở lại là về mặc định TÍNH THEO LÚC MỞ (buổi vừa đổi, lô chọn vừa đổi) — cùng lẽ với effect
     reset của `CollageSetupDialog`. Nguồn mặc định là «ảnh GIỮ» khi có, nếu không thì đang chọn,
     rồi cả buổi, rồi cả thư viện: đi từ cái hẹp nhất người dùng đã tự tay lọc ra. */
  React.useEffect(() => {
    if (!open) return;
    setTen(tenGoiY);
    const macDinh: NguonAnh = anhGiu.length
      ? 'giu'
      : anhChon.length
        ? 'chon'
        : coBuoi && anhBuoi.length
          ? 'buoi'
          : 'tatCa';
    setNguon(macDinh);
    daGoSoTrang.current = false;
    setSoTrang(soTrangGoiY(theoNguon(macDinh).length));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- chốt mặc định TẠI LÚC MỞ, không đuổi theo mọi đổi selection khi đang mở
  }, [open]);

  /* Đổi nguồn ảnh ⇒ gợi ý lại số trang, TRỪ KHI người dùng đã tự gõ: đè lên con số họ vừa gõ là
     một cái nút tự sửa mình, và không có gì khó chịu bằng thế. */
  React.useEffect(() => {
    if (!open || daGoSoTrang.current) return;
    setSoTrang(soTrangGoiY(anh.length));
  }, [open, nguon, anh.length]);

  const kho: KhoTrang = { rongCm, caoCm };
  const khoHopLe = rongCm > 0 && caoCm > 0;
  const px = albumPx(kho, trai, tranLe);
  const phan = chiaTrang(anh.length, soTrang);

  const taoDuoc = anh.length > 0 && phan !== null && khoHopLe;

  const tao = React.useCallback((): void => {
    const doc = dungAlbum({
      ten,
      buoiId,
      kho: { rongCm, caoCm },
      khoId: khoId === 'custom' ? null : khoId,
      traiHaiTrang: trai,
      tranLeMm: tranLe,
      leAnToanMm: anToan,
      soTrang,
      anh,
      mat,
    });
    if (!doc) return;
    onCreate(doc);
    onClose();
  }, [ten, buoiId, rongCm, caoCm, khoId, trai, tranLe, anToan, soTrang, anh, mat, onCreate, onClose]);

  React.useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent): void => {
      /* Escape đóng nằm ở `DialogShell` — effect này chỉ còn lo phím Enter.
         Enter NHƯỜNG khi tiêu điểm đang trên một <button> — Enter trên nút vốn đã kích nút đó,
         nghe thêm ở window là Huỷ-mà-vẫn-tạo. Cùng luật với `CollageSetupDialog`. */
      if (event.key === 'Enter') {
        const el = event.target instanceof HTMLElement ? event.target : null;
        if (el?.closest('button')) return;
        if (taoDuoc) tao();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose, tao, taoDuoc]);

  if (!open) return null;

  /* BỐN NGUỒN = thẻ phạm vi, cùng thẻ với «Ảnh đang mở · Đã chọn · Cả thư viện» của hộp Xuất:
     icon + nhãn + CON SỐ đậm; nguồn 0 ảnh thì mờ + khoá + `title` nói vì sao. Đường không-bàn-
     phím đọc được ngay «Giữ 12 · Đang chọn 0 · Cả buổi 300». «Cả buổi» mang tên buổi ở `title`
     — chỗ duy nhất trong hộp cần nhắc tới buổi. */
  const nguonOpts: { value: NguonAnh; label: string; n: number; title: string; icon: React.ReactNode }[] = [
    { value: 'giu', label: t('Kept'), n: anhGiu.length, title: t('Photos flagged Keep'), icon: <Flag /> },
    { value: 'chon', label: t('Selected'), n: anhChon.length, title: t('Photos selected in the filmstrip'), icon: <CheckSquare /> },
    ...(coBuoi
      ? [{
          value: 'buoi' as const,
          label: t('This shoot'),
          n: anhBuoi.length,
          title: tenBuoi ? `${t('Every photo of the open shoot')} · ${tenBuoi}` : t('Every photo of the open shoot'),
          icon: <CalendarDays />,
        }]
      : []),
    { value: 'tatCa', label: t('Whole library'), n: anhTatCa.length, title: t('Every photo open in the library'), icon: <Images /> },
  ];

  const chonKho = (id: string, k: KhoTrang): void => {
    setKhoId(id);
    setRongCm(k.rongCm);
    setCaoCm(k.caoCm);
  };

  /* Dòng tóm tắt: ảnh · khổ · trang · ô/trang · px thật (đã tính tràn lề và trải hai trang) —
     đúng bốn điều người ta cần biết trước khi bấm Dựng. Khổ chưa hợp lệ thì không bịa px. */
  const oMoiTrang = phan ? [...new Set(phan)].sort((a, b) => a - b).join('–') : null;
  const tomTat = [
    anh.length === 1 ? t('1 photo') : t('{count} photos', { count: anh.length }),
    khoHopLe ? `${trai ? rongCm * 2 : rongCm}×${caoCm} cm` : null,
    t('{p} pages', { p: soTrang }),
    oMoiTrang !== null ? t('{cells} cells/page', { cells: oMoiTrang }) : null,
    khoHopLe ? `${px.w}×${px.h} px` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <DialogShell
      title={t('New Album')}
      subtitle={t('Pick the photos, then a page size')}
      onClose={onClose}
      closeLabel={t('Close')}
      width="tao"
      summary={tomTat}
      actions={
        <>
          <Button onClick={onClose}>{t('Cancel')}</Button>
          <Button variant="primary" onClick={tao} disabled={!taoDuoc}>
            {t('Create album')}
          </Button>
        </>
      }
    >
      {/* Ba cột đánh số — cùng lưới với «Ghép ảnh mới»: nguồn hẹp · lựa chọn co giãn · xem
          trước cố định. `spanMid` ở cột ba, xem docstring đầu file. */}
      <DialogColumns wide="@min-[820px]:grid-cols-[minmax(0,240px)_minmax(0,1fr)_minmax(0,288px)]">

        {/* ---------- ① CHỌN ẢNH ---------- */}
        <DialogColumn className="gap-2">
          <DialogStep step={1} info={t('Kept photos are what the client picked — that is the album, in order.')}>
            {t('Pick the photos')}
          </DialogStep>
          {/* `auto`, not a fixed column count: this column is narrow at the three-column size and
              wide at the two-column size — tiles keep their size and the column count follows the
              space. */}
          <PresetGrid cols="auto" role="radiogroup" aria-label={t('Photos')}>
            {nguonOpts.map((o) => (
              <PresetCard
                key={o.value}
                radio
                tick={false}
                glyph={o.icon}
                label={o.label}
                value={o.n}
                title={o.title}
                disabled={o.n === 0}
                selected={nguon === o.value}
                onClick={() => setNguon(o.value)}
              />
            ))}
          </PresetGrid>
        </DialogColumn>

        {/* ---------- ② KHỔ TRANG ---------- */}
        <DialogColumn divider className="gap-2">
          <DialogStep step={2}>{t('Page size')}</DialogStep>
          <PresetGrid cols="auto">
            {KHO_DUNG_SAN.map((k) => {
              const p = albumPx(k.kho, false, 0);
              return (
                <PresetCard
                  key={k.id}
                  size="stack"
                  glyph={<RatioGlyph w={k.kho.rongCm} h={k.kho.caoCm} />}
                  label={k.nhan}
                  caption={`${p.w}×${p.h} px`}
                  selected={khoId === k.id}
                  onClick={() => chonKho(k.id, k.kho)}
                />
              );
            })}
          </PresetGrid>
          {/* Gõ vào ô số là RỜI ô mẫu (khổ tự chọn) — cùng hành vi với hai hộp Tạo mới kia. */}
          <div className="flex items-end gap-2">
            <ONhap label={t('Width (cm)')} className="flex-1">
              <Input
                mono
                type="number"
                inputMode="decimal"
                min={1}
                step={0.5}
                invalid={rongCm <= 0}
                value={rongCm || ''}
                onChange={(e) => {
                  setKhoId('custom');
                  setRongCm(soThuc(e.currentTarget.value));
                }}
              />
            </ONhap>
            <span className="pb-2 text-mono text-caption text-ink-soft">×</span>
            <ONhap label={t('Height (cm)')} className="flex-1">
              <Input
                mono
                type="number"
                inputMode="decimal"
                min={1}
                step={0.5}
                invalid={caoCm <= 0}
                value={caoCm || ''}
                onChange={(e) => {
                  setKhoId('custom');
                  setCaoCm(soThuc(e.currentTarget.value));
                }}
              />
            </ONhap>
          </div>
          {/* Trải hai trang nói về KHỔ (bề rộng nhân đôi), nên đứng ngay dưới ô khổ. */}
          <SwitchRow
            label={t('Spread (two pages wide)')}
            note={t('One layout covers both open pages. The fold has no bleed.')}
            on={trai}
            onToggle={() => setTrai(!trai)}
            className="px-0"
          />
        </DialogColumn>

        {/* ---------- ③ XEM TRƯỚC & THIẾT LẬP ----------
            Khung xem trước là thứ hộp này THIẾU suốt từ 05/09: ba hộp Tạo mới kia đều trả lời
            «sẽ ra tấm gì» bằng một hình, còn hộp này bắt người dùng đọc «2433×3614 px» rồi tự
            hình dung. Khung vẽ đúng tỉ lệ TRANG SẮP DỰNG — kể cả khi bật trải hai trang, vì lúc
            ấy bề rộng nhân đôi và dáng trang đổi hẳn. */}
        <DialogColumn divider spanMid className="gap-2">
          <DialogStep step={3}>{t('Preview & settings')}</DialogStep>
          <DialogPreview
            size="lg"
            w={khoHopLe ? px.w : 1}
            h={khoHopLe ? px.h : 1}
            frameStyle={{ background: '#fff' }}
            value={khoHopLe ? `${px.w} × ${px.h} px` : t('Enter a size')}
            detail={khoHopLe ? `${trai ? rongCm * 2 : rongCm}×${caoCm} cm` : undefined}
          />
          <div className="grid grid-cols-[minmax(0,1fr)_88px] items-end gap-2">
            <ONhap label={t('Album name')}>
              <Input value={ten} onChange={(e) => setTen(e.target.value)} />
            </ONhap>
            <ONhap label={t('Pages')}>
              <Input
                mono
                type="number"
                inputMode="numeric"
                min={1}
                step={1}
                invalid={phan === null && anh.length > 0}
                value={String(soTrang)}
                onChange={(e) => {
                  daGoSoTrang.current = true;
                  setSoTrang(Math.max(1, soNguyen(e.target.value, 1)));
                }}
              />
            </ONhap>
          </div>
          <div className="grid grid-cols-2 items-end gap-2">
            <ONhap label={t('Bleed (mm)')}>
              <Input
                mono
                type="number"
                inputMode="decimal"
                min={0}
                step={1}
                value={String(tranLe)}
                onChange={(e) => setTranLe(Math.max(0, Number(e.target.value) || 0))}
              />
            </ONhap>
            <ONhap label={t('Safe margin (mm)')}>
              <Input
                mono
                type="number"
                inputMode="decimal"
                min={0}
                step={1}
                value={String(anToan)}
                onChange={(e) => setAnToan(Math.max(0, Number(e.target.value) || 0))}
              />
            </ONhap>
          </div>
          {/* Bốn con số mà dòng tóm tắt ở chân phải nén thành một dòng cắt ba chấm — cùng khuôn
              `StatRow` với cột ba của «Ghép ảnh mới». */}
          <div className="flex flex-col">
            <StatRow label={t('Photos')} value={String(anh.length)} mono />
            <StatRow label={t('Pages')} value={String(soTrang)} mono />
            <StatRow label={t('Cells per page')} value={oMoiTrang !== null ? String(oMoiTrang) : '—'} mono />
            <StatRow label={t('Bleed')} value={`${tranLe} mm`} mono />
          </div>
        </DialogColumn>
      </DialogColumns>

      {/* LÝ DO KHÔNG TẠO ĐƯỢC nói ngay tại chỗ, không để nút im lặng không phản ứng — và khi
          cả thư viện rỗng thì kèm luôn CÁI CỬA (05/09), không chỉ lý do. Con số bình thường
          («2 trang · 6 ảnh · 3 ô») đã xuống chân hộp; ở thân chỉ còn CẢNH BÁO. */}
      {anhTatCa.length === 0 ? (
        <Callout
          tone="warn"
          size="sm"
          actions={
            onThemAnh ? (
              <Button size="sm" variant="secondary" icon={<ImagePlus />} onClick={onThemAnh}>
                {t('Add photos…')}
              </Button>
            ) : undefined
          }
        >
          {t('No photos open yet — add the shoot’s photos first.')}
        </Callout>
      ) : anh.length === 0 ? (
        <Callout tone="warn" size="sm">
          {t('No photos in that group yet.')}
        </Callout>
      ) : phan === null ? (
        <Callout tone="warn" size="sm">
          {soTrang > anh.length
            ? t('{p} pages is more than {n} photos — every page needs at least one photo.', {
                p: String(soTrang),
                n: String(anh.length),
              })
            : t('{n} photos do not fit on {p} pages — a page holds at most {max} cells.', {
                n: String(anh.length),
                p: String(soTrang),
                max: String(O_TOI_DA_MOI_TRANG),
              })}
        </Callout>
      ) : null}
    </DialogShell>
  );
}
