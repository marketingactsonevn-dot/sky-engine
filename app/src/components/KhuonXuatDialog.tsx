/**
 * SỬA KHUÔN XUẤT THEO KÊNH — màn hình quản kho `retouch.khuonXuat.v1` (P2-A, 23/08).
 *
 * ============================================================================================
 * HAI CỘT, VÀ ĐÓ LÀ HÌNH CỦA CHÍNH DỮ LIỆU
 * ============================================================================================
 * Trái là KHUÔN («Giao khách đủ bộ»), phải là KÊNH của khuôn đang chọn («Web 2048», «In
 * 30×45»). Một kênh có thể nằm trong nhiều khuôn — nên nó không phải con của khuôn, nó là một
 * bản ghi riêng mà khuôn TRỎ TỚI. Hai cột nói ra đúng điều đó; một cây lồng nhau thì không, và
 * người dùng sẽ tưởng xoá khuôn là xoá kênh.
 *
 * ============================================================================================
 * BỘ DỰNG SẴN: SỬA LÀ NHÂN BẢN, KHÔNG PHẢI KHOÁ
 * ============================================================================================
 * «Giao khách đủ bộ» của app không sửa trực tiếp được — nhưng KHÔNG hiện ra như một hàng xám
 * bấm không ăn. Chạm vào bất cứ thứ gì của nó là app tự nhân bản ra «Giao khách đủ bộ (bản
 * sao)» rồi sửa trên bản đó, và nói ra một dòng. Người dùng luôn còn một bộ đúng để quay về,
 * mà không phải học một luật nào.
 *
 * ============================================================================================
 * WATERMARK KHÔNG SỬA Ở ĐÂY
 * ============================================================================================
 * Có chủ đích: bộ dựng watermark ĐÃ TỒN TẠI và đã được duyệt bốn vòng — đó là tab Thiết kế.
 * Màn hình này chỉ GẮN một doc đã dựng sẵn (`docMau` — thiết kế của ảnh đầu tiên trong lô đang
 * xuất) vào một kênh, và GỠ ra. Vẽ lại một bộ soạn layer thứ hai ở đây là hai bộ vẽ, và §C-19
 * đã đo cái giá của việc đó: đắt gấp năm lần mọi thứ khác trong tính năng này.
 */
import React from 'react';
import { Copy, Plus, Trash2 } from 'lucide-react';
import {
  Button, Callout, Chip, DialogShell, Field, IconButton, ListRow, SectionLabel,
  SegmentedControl, Slider, Toolbar,
} from './ui';
import { ColorPickerPopover } from './ColorPickerPopover';
import { cn } from './ui/cn';
import { useT } from '../lib/i18n';
import {
  TI_LE_CO_TEN,
  TRAN_KENH,
  TRAN_KENH_MOI_KHUON,
  TRAN_KHUON,
  kenhCuaKhuon,
  kenhMoi,
  khuonMoi,
  laMacDinh,
  locThuMucCon,
  nhanBanKhuon,
  tenTiLe,
  timKhuon,
  type Kenh,
  type KhoKhuonXuat,
} from '../lib/khuonXuat';
import type { DesignDoc } from '../lib/design';
import type { ExportFormat, LamNetXuat } from '../lib/types';

const TEXT_INPUT =
  'h-control-md w-full min-w-0 rounded-control border border-hairline bg-surface px-2 ' +
  'text-body text-ink outline-none focus:border-brand-line';

export interface KhuonXuatDialogProps {
  open: boolean;
  onClose: () => void;
  kho: KhoKhuonXuat;
  /** Người gọi ghi xuống localStorage — màn hình này không tự lưu, để chỉ có MỘT người ghi. */
  onKhoChange: (kho: KhoKhuonXuat) => void;
  /** Khuôn đang chọn ở hộp thoại Xuất; nhân bản/xoá ở đây phải báo ngược ra. */
  khuonId: string | null;
  onKhuonIdChange: (id: string | null) => void;
  /**
   * Doc thiết kế MẪU — lấy từ ảnh đầu tiên trong lô đang xuất mà có layer. Đó là nguồn duy
   * nhất màn hình này có: nó không đọc store (lệ của cả nhánh Xuất), nên người gọi phải đưa.
   * `null` = trong lô chưa ảnh nào có thiết kế — nút biến mất kèm một dòng nói vì sao.
   */
  docMau?: DesignDoc | null;
}

export function KhuonXuatDialog({
  open,
  onClose,
  kho,
  onKhoChange,
  khuonId,
  onKhuonIdChange,
  docMau = null,
}: KhuonXuatDialogProps) {
  const t = useT();
  /* Khuôn đang SOI trong màn này — khởi từ khuôn của hộp Xuất, nhưng đi riêng sau đó: người
     dùng vào đây để dựng một khuôn KHÁC cái đang dùng là chuyện thường. */
  const [soiId, setSoiId] = React.useState<string | null>(khuonId);
  const [loiTran, setLoiTran] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (open) setSoiId(khuonId ?? kho.khuon[0]?.id ?? null);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- chỉ đồng bộ ở lần mở
  }, [open]);

  /* Escape đóng nằm ở `DialogShell`, và vỏ tự biết hộp NÀO đang trên cùng (sổ `NGAN_XEP`) — nên
     một cú Escape ở đây KHÔNG kéo sập hộp Xuất bên dưới nữa mà không cần guard chép tay ở đó. */

  const khuon = timKhuon(kho, soiId);
  const kenhList = kenhCuaKhuon(kho, khuon);

  /**
   * MỌI PHÉP SỬA ĐI QUA ĐÂY. Nếu khuôn đang soi là bộ dựng sẵn thì nhân bản TRƯỚC rồi mới sửa
   * trên bản sao — nhờ vậy không một hàm sửa nào bên dưới phải biết tới khái niệm «dựng sẵn».
   */
  const sua = (fn: (kho: KhoKhuonXuat, khuonId: string) => KhoKhuonXuat) => {
    if (!soiId) return;
    let ke = kho;
    let id = soiId;
    if (laMacDinh(soiId)) {
      const ban = nhanBanKhuon(kho, soiId);
      ke = ban.kho;
      id = ban.id;
      setSoiId(id);
      if (khuonId === soiId) onKhuonIdChange(id);
    }
    setLoiTran(null);
    onKhoChange(fn(ke, id));
  };

  const doiKenh = (kenhId: string, patch: Partial<Kenh>) =>
    sua((ke) => ({
      ...ke,
      kenh: ke.kenh.map((k) => (k.id === kenhId ? { ...k, ...patch } : k)),
    }));

  const themKenh = () =>
    sua((ke, id) => {
      const kh = ke.khuon.find((x) => x.id === id);
      if (!kh) return ke;
      if (kh.kenhIds.length >= TRAN_KENH_MOI_KHUON || ke.kenh.length >= TRAN_KENH) {
        setLoiTran(
          t('A template holds at most {n} channels, and the store at most {m}.', {
            n: TRAN_KENH_MOI_KHUON,
            m: TRAN_KENH,
          }),
        );
        return ke;
      }
      const moi = kenhMoi(t('New channel'));
      return {
        kenh: [...ke.kenh, moi],
        khuon: ke.khuon.map((x) => (x.id === id ? { ...x, kenhIds: [...x.kenhIds, moi.id] } : x)),
      };
    });

  const boKenh = (kenhId: string) =>
    sua((ke, id) => ({
      /* Kênh chỉ bị XOÁ KHỎI KHO khi không khuôn nào còn trỏ tới — một kênh dùng chung mà bị
         xoá theo một khuôn là ba khuôn khác lặng lẽ mất một đích giao hàng. */
      kenh: ke.kenh.filter(
        (k) =>
          k.id !== kenhId ||
          ke.khuon.some((x) => (x.id === id ? false : x.kenhIds.includes(kenhId))),
      ),
      khuon: ke.khuon.map((x) =>
        x.id === id ? { ...x, kenhIds: x.kenhIds.filter((y) => y !== kenhId) } : x,
      ),
    }));

  const doiChoKenh = (at: number, huong: -1 | 1) =>
    sua((ke, id) => {
      const kh = ke.khuon.find((x) => x.id === id);
      if (!kh) return ke;
      const den = at + huong;
      if (den < 0 || den >= kh.kenhIds.length) return ke;
      const ids = kh.kenhIds.slice();
      [ids[at], ids[den]] = [ids[den]!, ids[at]!];
      return { ...ke, khuon: ke.khuon.map((x) => (x.id === id ? { ...x, kenhIds: ids } : x)) };
    });

  const themKhuon = () => {
    if (kho.khuon.length >= TRAN_KHUON) {
      setLoiTran(t('At most {n} templates.', { n: TRAN_KHUON }));
      return;
    }
    const moi = khuonMoi(t('New template'));
    onKhoChange({ ...kho, khuon: [...kho.khuon, moi] });
    setSoiId(moi.id);
  };

  const nhanBan = () => {
    if (!soiId) return;
    const ban = nhanBanKhuon(kho, soiId);
    onKhoChange(ban.kho);
    setSoiId(ban.id);
  };

  const xoaKhuon = () => {
    if (!soiId || laMacDinh(soiId)) return;
    const conLai = kho.khuon.filter((x) => x.id !== soiId);
    onKhoChange({ ...kho, khuon: conLai });
    if (khuonId === soiId) onKhuonIdChange(null);
    setSoiId(conLai[0]?.id ?? null);
  };

  if (!open) return null;

  return (
    <DialogShell
      title={t('Export templates')}
      onClose={onClose}
      closeLabel={t('Close')}
      width="xl"
      /* Hộp NÀY mở TRÊN hộp Xuất — `layer="top"` là z-60 của khuôn, thay `z-[60]` gõ tay cũ. */
      layer="top"
      footer={
        <Toolbar className="justify-end">
          <Button variant="primary" onClick={onClose}>
            {t('Done')}
          </Button>
        </Toolbar>
      }
    >
        {laMacDinh(soiId ?? '') ? (
          <Callout tone="neutral" size="sm">
            {t(
              'This is one of the built-in templates. The first edit copies it — the original always stays as it is.',
            )}
          </Callout>
        ) : null}
        {loiTran ? (
          <Callout tone="warn" size="sm">
            {loiTran}
          </Callout>
        ) : null}

        {/* Ngưỡng về MỘT cột dùng truy vấn CONTAINER, không `md:`: app phóng UI bằng CSS `zoom`
            nên media query đo viewport thật vẫn tưởng hộp còn rộng ở zoom 1.3 (cùng lý do đã ghi
            trong `NewDocumentDialog`). `@container` phải ở phần tử CHA — một phần tử không tự
            truy vấn chính mình. */}
        <div className="@container">
        <div className="grid grid-cols-1 items-start gap-x-6 gap-y-3 @min-[620px]:grid-cols-[240px_1fr]">
          {/* ── CỘT TRÁI: KHUÔN ─────────────────────────────────────────────────────────── */}
          <div className="flex flex-col gap-2">
            <SectionLabel size="xs">{t('Templates')}</SectionLabel>
            <div className="flex flex-col gap-1">
              {kho.khuon.map((x) => (
                <ListRow
                  key={x.id}
                  interactive
                  selected={x.id === soiId}
                  onClick={() => setSoiId(x.id)}
                  title={x.ten}
                  subtitle={t('{n} channels', { n: x.kenhIds.length })}
                  trailing={
                    laMacDinh(x.id) ? (
                      <Chip size="micro" tone="neutral">
                        {t('BUILT-IN')}
                      </Chip>
                    ) : null
                  }
                />
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-1">
              <Button size="sm" icon={<Plus />} onClick={themKhuon}>
                {t('New template')}
              </Button>
              <Button size="sm" icon={<Copy />} disabled={!soiId} onClick={nhanBan}>
                {t('Duplicate')}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                icon={<Trash2 />}
                disabled={!soiId || laMacDinh(soiId)}
                title={
                  soiId && laMacDinh(soiId)
                    ? t('A built-in template cannot be deleted — duplicate it instead.')
                    : t('Delete this template')
                }
                onClick={xoaKhuon}
              >
                {t('Delete')}
              </Button>
            </div>
          </div>

          {/* ── CỘT PHẢI: KÊNH CỦA KHUÔN ĐANG SOI ───────────────────────────────────────── */}
          <div className="flex flex-col gap-3">
            {khuon === null ? (
              <Callout tone="neutral" size="sm">
                {t('Pick a template on the left, or make a new one.')}
              </Callout>
            ) : (
              <>
                <Field label={t('Template name')} htmlFor="kx-ten">
                  <input
                    id="kx-ten"
                    className={TEXT_INPUT}
                    value={khuon.ten}
                    spellCheck={false}
                    onChange={(e) => {
                      const ten = e.currentTarget.value;
                      sua((ke, id) => ({
                        ...ke,
                        khuon: ke.khuon.map((x) => (x.id === id ? { ...x, ten } : x)),
                      }));
                    }}
                  />
                </Field>

                {kenhList.length === 0 ? (
                  <Callout tone="warn" size="sm">
                    {t('This template has no channel yet — it would export nothing.')}
                  </Callout>
                ) : null}

                {kenhList.map((k, at) => (
                  <HangKenh
                    key={k.id}
                    kenh={k}
                    at={at}
                    tong={kenhList.length}
                    docMau={docMau}
                    onChange={(patch) => doiKenh(k.id, patch)}
                    onRemove={() => boKenh(k.id)}
                    onMove={(h) => doiChoKenh(at, h)}
                  />
                ))}

                <div>
                  <Button
                    size="sm"
                    icon={<Plus />}
                    disabled={kenhList.length >= TRAN_KENH_MOI_KHUON}
                    title={
                      kenhList.length >= TRAN_KENH_MOI_KHUON
                        ? t('A template holds at most {n} channels, and the store at most {m}.', {
                            n: TRAN_KENH_MOI_KHUON,
                            m: TRAN_KENH,
                          })
                        : undefined
                    }
                    onClick={themKenh}
                  >
                    {t('Add channel')}
                  </Button>
                </div>
              </>
            )}
          </div>
        </div>
        </div>
    </DialogShell>
  );
}

/* ================================================================================================
 * MỘT HÀNG KÊNH
 *
 * Tách thành component riêng vì nó có SÁU ô nhập và một cụm nút — để nguyên trong thân màn hình
 * là một khối 150 dòng mà mắt không tìm được chỗ nào bắt đầu một kênh mới.
 * ============================================================================================== */

function HangKenh({
  kenh,
  at,
  tong,
  docMau,
  onChange,
  onRemove,
  onMove,
}: {
  kenh: Kenh;
  at: number;
  tong: number;
  docMau: DesignDoc | null;
  onChange: (patch: Partial<Kenh>) => void;
  onRemove: () => void;
  onMove: (huong: -1 | 1) => void;
}) {
  const t = useT();
  const idBase = `kx-${kenh.id}`;
  return (
    <div className="flex flex-col gap-2 rounded-control bg-sunken p-3">
      <div className="flex items-center gap-2">
        <input
          className={cn(TEXT_INPUT, 'flex-1 text-body-md')}
          value={kenh.ten}
          spellCheck={false}
          aria-label={t('Channel name')}
          onChange={(e) => onChange({ ten: e.currentTarget.value })}
        />
        {/* Thứ tự kênh = thứ tự GHI. Nó nhìn thấy được trong tiến độ («kênh 2/5»), nên phải
            đổi được — và đổi bằng hai nút chứ không bằng kéo thả: một hàng 5 phần tử không
            đáng một bộ kéo thả, và kéo thả trong hộp thoại lồng hộp thoại là chỗ bẫy chuột. */}
        <IconButton
          aria-label={t('Move up')}
          disabled={at === 0}
          onClick={() => onMove(-1)}
        >
          <span aria-hidden="true">↑</span>
        </IconButton>
        <IconButton
          aria-label={t('Move down')}
          disabled={at === tong - 1}
          onClick={() => onMove(1)}
        >
          <span aria-hidden="true">↓</span>
        </IconButton>
        <IconButton aria-label={t('Remove this channel')} onClick={onRemove}>
          <Trash2 />
        </IconButton>
      </div>

      <div className="grid grid-cols-1 gap-x-4 gap-y-2 sm:grid-cols-2">
        <Field
          label={t('Subfolder')}
          htmlFor={`${idBase}-thumuc`}
          hint={t('One level under the export folder. Empty = straight into it.')}
        >
          <input
            id={`${idBase}-thumuc`}
            className={TEXT_INPUT}
            value={kenh.thuMucCon}
            spellCheck={false}
            /* Lọc NGAY TỪNG PHÍM chứ không lúc lưu: người dùng gõ `Web/2048` phải THẤY dấu `/`
               biến mất ngay, thay vì lưu êm rồi engine từ chối cả lô ở phút thứ hai mươi. */
            onChange={(e) => onChange({ thuMucCon: locThuMucCon(e.currentTarget.value) })}
          />
        </Field>

        <Field
          label={t('Long edge')}
          htmlFor={`${idBase}-canh`}
          hint={t('Pixels on the LONG side. Empty = keep the original size.')}
        >
          <input
            id={`${idBase}-canh`}
            className={TEXT_INPUT}
            inputMode="numeric"
            value={kenh.canhDai === null ? '' : String(kenh.canhDai)}
            spellCheck={false}
            onChange={(e) => {
              const raw = e.currentTarget.value.replace(/[^0-9]/g, '');
              onChange({ canhDai: raw === '' ? null : Math.min(16384, Number(raw)) });
            }}
          />
        </Field>

        <Field label={t('Aspect ratio')} hint={t(tenTiLe(kenh.tiLe))}>
          <SegmentedControl<string>
            value={
              TI_LE_CO_TEN.find(
                (x) =>
                  (x.giaTri === null && kenh.tiLe === null) ||
                  (x.giaTri !== null && kenh.tiLe !== null && Math.abs(x.giaTri - kenh.tiLe) < 1e-4),
              )?.ten ?? 'Keep the frame'
            }
            onChange={(ten) =>
              onChange({ tiLe: TI_LE_CO_TEN.find((x) => x.ten === ten)?.giaTri ?? null })
            }
            options={TI_LE_CO_TEN.map((x) => ({ value: x.ten, label: t(x.ten) }))}
          />
        </Field>

        <Field
          label={t('Fitting')}
          hint={
            kenh.tiLe === null
              ? t('Only matters once an aspect ratio is set.')
              : kenh.kieuVua === 'cat'
                ? t('Crop — centred on the faces when the photo has any.')
                : t('Fit inside — nothing is cropped, the gap becomes a border.')
          }
        >
          <SegmentedControl<Kenh['kieuVua']>
            value={kenh.kieuVua}
            onChange={(kieuVua) => onChange({ kieuVua })}
            options={[
              { value: 'cat', label: t('Crop'), disabled: kenh.tiLe === null },
              { value: 'vien', label: t('Border'), disabled: kenh.tiLe === null },
            ]}
          />
        </Field>

        {kenh.kieuVua === 'vien' && kenh.tiLe !== null ? (
          <Field label={t('Border colour')}>
            {/* 05/09 (mục 1.8) — cùng một bộ chọn màu với cả app. Ô này là ô `<input type="color">`
                thứ hai và cuối cùng của repo: nó mở bảng màu của macOS, không mang theme app và
                không cho gõ hex. `Field` thôi nhận `htmlFor` vì popover là một `<button>` do
                primitive tự dựng — nhãn không còn cái `id` nào để trỏ vào, và một `<label for>`
                trỏ hụt là nói dối trong cây a11y (luật của chính `Field.tsx`). */}
            <ColorPickerPopover
              label={t('Border colour')}
              value={kenh.mauVien ?? '#ffffff'}
              onChange={(hex) => onChange({ mauVien: hex })}
            />
          </Field>
        ) : null}

        <Field label={t('Format')}>
          <SegmentedControl<ExportFormat>
            value={kenh.dinhDang}
            onChange={(dinhDang) => onChange({ dinhDang })}
            options={[
              { value: 'jpg', label: 'JPG' },
              { value: 'png', label: 'PNG' },
              { value: 'tiff', label: 'TIFF' },
            ]}
          />
        </Field>

        {kenh.dinhDang === 'jpg' ? (
          <Field
            label={t('Quality')}
            htmlFor={`${idBase}-q`}
            hint={t('1–100. JPEG only.')}
            actions={<span className="text-mono-sm text-ink-soft">{kenh.chatLuong}</span>}
          >
            <Slider
              id={`${idBase}-q`}
              hideValue
              min={60}
              max={100}
              step={1}
              value={kenh.chatLuong}
              onChange={(v) => onChange({ chatLuong: v })}
              aria-label={t('Quality')}
            />
          </Field>
        ) : null}

        {/* ── THÔNG TIN MÁY ẢNH (mũi X, 23/08) ────────────────────────────────────────────
            Ô này ở ĐÂY — trong bộ sửa của TỪNG kênh — chứ không phải một công tắc chung của
            khuôn, vì đó là chỗ khác biệt thật nằm: cùng một tấm ảnh, file «Web» không nên
            mang số seri thân máy còn file «In 30×45» thì nên giữ trọn thông số cho thợ lab
            căn màu. Đo trên ảnh demo Canon EOS R5m2: khối EXIF 30 920 byte, 96% là MakerNote,
            và trong đó có số seri đọc thẳng ra được. */}
        <Field
          label={t('Camera info')}
          /* 05/09 (mục 1.6c): ba câu giải thích vào chấm «?» thay vì một câu đổi theo lựa chọn
             hiện thường trực dưới ô — cùng cách cất chữ với hàng «Thông tin máy ảnh trong file»
             của hộp Xuất, để hai nơi cùng một control không dạy hai kiểu. */
          info={[
            `${t('As shot')}: ${t('Copies the whole EXIF block of the source photo — camera serial number included.')}`,
            `${t('Cleaned')}: ${t('Keeps the capture date, exposure and lens; drops the maker note, the body and lens serial number and GPS.')}`,
            `${t('Stripped')}: ${t('Drops everything except the colour profile and the orientation flag.')}`,
          ].join(' ')}
        >
          <SegmentedControl<Kenh['exifOut']>
            value={kenh.exifOut}
            onChange={(exifOut) => onChange({ exifOut })}
            options={[
              { value: 'copy', label: t('As shot') },
              { value: 'sach', label: t('Cleaned') },
              { value: 'strip', label: t('Stripped') },
            ]}
          />
        </Field>

        {/* ── LÀM NÉT ĐẦU RA (HM-RT-03) — cùng lẽ ô «Thông tin máy ảnh» ngay trên: mức là
            của TỪNG kênh (Web 2048 muốn nhẹ, In 30×45 muốn mạnh). Lời giảng dùng CHUNG khoá với
            hàng cùng tên ở hộp Xuất — một control, một câu giải thích. Kênh cũ/dựng sẵn = Tắt. */}
        <Field
          label={t('Output sharpening')}
          info={t('Restores the crispness lost when a large photo is scaled down to the export size — brightness only, along edges only, so smoothed skin stays smooth. Runs only when the file comes out smaller than the edited photo; the preview never shows it; skipped with AI upscaling.')}
        >
          <SegmentedControl<LamNetXuat>
            value={kenh.lamNetXuat ?? 'tat'}
            onChange={(lamNetXuat) => onChange({ lamNetXuat })}
            options={[
              { value: 'tat', label: t('Off') },
              { value: 'web', label: t('Web'), title: t('Light, for screens: web, Facebook, Zalo') },
              { value: 'in', label: t('For print'), title: t('Stronger, for prints — paper softens fine detail') },
            ]}
          />
        </Field>
      </div>

      {/* ── WATERMARK ─────────────────────────────────────────────────────────────────────
          Không có bộ soạn ở đây — xem đầu file. Chỉ GẮN doc của ảnh đang mở, và GỠ ra. */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-caption text-ink-soft">
          {kenh.watermark
            ? t('Watermark: {n} layers from the Design tab', {
                n: kenh.watermark.layers.length,
              })
            : t('No watermark on this channel.')}
        </span>
        <div className="flex-1" />
        {docMau && docMau.layers.length > 0 ? (
          <Button
            size="sm"
            title={t(
              'Copies that design onto this channel — it then rides along on every photo of the batch, redrawn at each channel’s own size.',
            )}
            onClick={() => onChange({ watermark: docMau })}
          >
            {t('Use this batch’s design')}
          </Button>
        ) : (
          <span className="text-caption text-ink-mute">
            {t('No photo in this batch has a design yet — make one in the Design tab first.')}
          </span>
        )}
        {kenh.watermark ? (
          <Button size="sm" variant="ghost" onClick={() => onChange({ watermark: null })}>
            {t('Remove watermark')}
          </Button>
        ) : null}
      </div>
    </div>
  );
}
