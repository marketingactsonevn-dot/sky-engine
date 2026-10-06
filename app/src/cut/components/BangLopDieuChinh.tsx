/**
 * BẢNG MỘT LỚP HIỆU CHỈNH (FC-4, 11/09 — «adjustment layer»).
 *
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO LÀ MỘT BẢNG RIÊNG, KHÔNG PHẢI MỘT NHÁNH `if` TRONG `OverlayInspector`
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * `OverlayInspector` bày sáu nhóm cho ảnh và chữ: nội dung · vị trí · cỡ · kiểu chữ · độ mờ ·
 * thời gian. Lớp hiệu chỉnh KHÔNG có nội dung, KHÔNG có vị trí, KHÔNG có cỡ, KHÔNG có kiểu chữ —
 * nó không vẽ gì lên khung hình, nó chỉ NHUỘM hình bên dưới trong một khoảng thời gian. Nhét nó
 * vào cùng thân là năm nhánh `if` nữa trong một file đã 650 dòng, và mỗi nhánh là một chỗ để một
 * núm không liên quan lọt ra màn hình.
 *
 * CHÍN NÚM, KHÔNG PHẢI BỐN. Yêu cầu gốc gọi tên bốn thứ (*exposure, contrast, saturation,
 * temperature*) như BỘ ĐẦU; bản 11/09 mở nốt năm núm còn lại (rực · sắc ám · vùng sáng · vùng
 * tối · nét) vì chúng đã chạy trọn đường từ đầu — dữ liệu, con dấu, chuỗi lọc đều có, chỉ thiếu
 * cái núm. Bốn núm đầu vẫn đứng đầu bảng, đúng thứ tự yêu cầu gốc gọi tên; năm núm sau nằm trong một
 * `Disclosure` («Thêm núm màu») vì đó chính là ca luật giao diện cho phép giấu: *«setting kỹ thuật hoặc ít
 * dùng có thể vào disclosure»*. Danh sách và NHÃN lấy từ `KHOA_CHINH_MAU`/`NHAN_CHINH_MAU` — cùng
 * bảng chủ mà bảng màu của clip dùng, không có bản chép thứ hai.
 *
 * LUT CỦA LỚP dùng đúng `CURATED_LUTS` (42 màu chọn sẵn) mà bảng màu clip mở sẵn; cả kho màu
 * vẫn ở bảng clip, vì một lớp hiệu chỉnh là một phép chỉnh NHANH phủ nhiều clip, không phải chỗ
 * ngồi dò màu.
 *
 * `opacity` LÀ ĐỘ MẠNH CỦA CẢ LỚP, và 0 là IDENTITY: `resolveClipAddIns` bỏ hẳn lớp ở đó, nên
 * argv trùng từng byte với một clip chưa từng có lớp nào. Thanh trượt vì thế đi từ 0 chứ không
 * từ 1 — «kéo về 0» phải là «tắt», không phải «gần tắt».
 */
import { useState } from 'react';
import { Copy, Lock, Palette, Power, SlidersHorizontal, Sparkles, Trash2 } from 'lucide-react';
import { Card, Disclosure, IconButton, InfoDot, Input, SectionLabel, Select, SettingRow, Slider } from '../../components/ui';
import { CURATED_LUTS, lutLabel } from '../../lib/lutLibrary';
import { useT } from '../../lib/i18n';
import { useStore } from '../store/useStore';
import { trackKhoa } from '../core/track';
import { KHOA_CHINH_MAU, KHOA_MIN_DA, NHAN_CHINH_MAU, NUM_MOT_CUC } from '../engine/types';
import type { ChinhMau, KhoaChinhMau, KhoaMinDa, MinDa } from '../engine/types';
import { NhomHieuUng } from './NhomHieuUng';

/**
 * NHÃN BA NÚM DA — CÙNG ba khoá dịch mà bảng clip bày (`BangThuocTinhClip`, nhóm «Da»), theo CÙNG
 * thứ tự `KHOA_MIN_DA`: một lớp hiệu chỉnh làm mịn da và một clip làm mịn da phải đọc là MỘT thứ.
 */
const NHAN_MIN_DA: Record<KhoaMinDa, string> = {
  min: 'Smooth skin',
  deu: 'Even skin tone',
  trang: 'Whiten skin',
};

/** Bốn núm yêu cầu gốc gọi tên (phơi sáng · tương phản · bão hoà · nhiệt độ), theo đúng thứ tự ấy — bộ đầu, luôn hiện. */
const NUM_DAU: readonly KhoaChinhMau[] = ['phoiSang', 'tuongPhan', 'baoHoa', 'nhietMau'];
/** Năm núm còn lại của cùng bảng chủ — trong disclosure. Thứ tự đi theo `KHOA_CHINH_MAU`. */
const NUM_THEM: readonly KhoaChinhMau[] = KHOA_CHINH_MAU.filter((k) => !NUM_DAU.includes(k));

const LOP_NHOM = 'flex flex-col gap-2 rounded-card bg-sunken p-3';
const LOP_TIEU_DE_NHOM = 'text-label-xs-lc text-ink-soft';

export function BangLopDieuChinh({ overlayId }: { overlayId: string }) {
  const t = useT();
  const overlay = useStore((s) => s.overlays.find((o) => o.id === overlayId));
  const updateOverlay = useStore((s) => s.updateOverlay);
  const deleteOverlay = useStore((s) => s.deleteOverlay);
  const nhanBanLopDieuChinh = useStore((s) => s.nhanBanLopDieuChinh);
  const tracks = useStore((s) => s.tracks);
  const [dangSuaTen, datDangSuaTen] = useState(false);
  const [banNhapTen, datBanNhapTen] = useState('');

  if (!overlay || overlay.type !== 'adjust') return null;

  const mau: ChinhMau = overlay.mau ?? {};
  const tat = overlay.tat === true;
  const tenHienThi = overlay.name?.trim() || t('Adjustment');
  /* HÀNG LỚP PHỦ KHOÁ (B-T2, 25/09) — cùng luật `OverlayInspector`: một `<fieldset disabled>` tắt mọi núm, nút đổi tên
     + nút Xoá tắt. «Nhân bản» VẪN bật: bản sao là món MỚI và store đặt nó sang hàng mở đầu tiên (`nhanBanLopDieuChinh`). */
  const hangKhoa = trackKhoa(tracks, overlay.trackId, 'overlay');

  const da: MinDa = overlay.da ?? {};
  /** Ghi một núm da. 0 = XOÁ khoá — cùng luật `minDaCuaClip`, để lớp chưa đụng da giữ con dấu cũ. */
  const ghiDa = (khoa: KhoaMinDa, so: number) => {
    const moi: MinDa = { ...da };
    if (Math.round(so) <= 0) delete moi[khoa];
    else moi[khoa] = Math.min(100, Math.round(so));
    updateOverlay(overlay.id, { da: Object.keys(moi).length > 0 ? moi : undefined });
  };

  /** Ghi một núm. 0 = XOÁ khoá (không giữ một số 0 trong file) — cùng luật `chinhMauCuaClip`. */
  const ghiNum = (khoa: KhoaChinhMau, so: number) => {
    const moi: ChinhMau = { ...mau };
    if (Math.round(so) === 0) delete moi[khoa];
    else moi[khoa] = Math.round(so);
    updateOverlay(overlay.id, { mau: Object.keys(moi).length > 0 ? moi : undefined });
  };

  return (
    <Card
      data-overlay-inspector
      data-overlay-adjust-inspector=""
      padding="sm"
      className="bg-transparent shadow-none"
      title={
        dangSuaTen ? (
          <Input
            size="sm"
            type="text"
            autoFocus
            aria-label={t('Overlay name')}
            data-overlay-ten-o
            value={banNhapTen}
            placeholder={tenHienThi}
            onChange={(e) => datBanNhapTen(e.target.value)}
            onBlur={() => {
              const ten = banNhapTen.trim();
              if (ten !== (overlay.name ?? '')) updateOverlay(overlay.id, { name: ten || undefined });
              datDangSuaTen(false);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur();
              if (e.key === 'Escape') {
                datBanNhapTen(overlay.name ?? '');
                datDangSuaTen(false);
              }
            }}
          />
        ) : (
          <button
            type="button"
            data-overlay-ten
            disabled={hangKhoa}
            title={t('Click to rename')}
            aria-label={t('Overlay name')}
            className="min-w-0 truncate text-left"
            onClick={() => {
              datBanNhapTen(overlay.name ?? '');
              datDangSuaTen(true);
            }}
          >
            {tenHienThi}
          </button>
        )
      }
      actions={
        <>
          <IconButton
            variant="ghost"
            size="sm"
            data-overlay-nhanban
            onClick={() => nhanBanLopDieuChinh(overlay.id)}
            title={t('Duplicate this layer')}
            aria-label={t('Duplicate this layer')}
          >
            <Copy />
          </IconButton>
          <IconButton
            variant="ghost"
            size="sm"
            onClick={() => deleteOverlay(overlay.id)}
            disabled={hangKhoa}
            data-overlay-inspector-xoa=""
            className="cursor-pointer text-ink-mute hover:bg-danger-tint hover:text-danger"
            title={t('Delete this layer')}
            aria-label={t('Delete this layer')}
          >
            <Trash2 />
          </IconButton>
          <InfoDot label={t('About this layer')} align="end">
            {t('It tints every clip it covers on the timeline, under any caption or logo. It carries no picture of its own, so there is nothing to drag on the preview - move it on the overlay lane.')}
          </InfoDot>
        </>
      }
    >
      <fieldset
        disabled={hangKhoa}
        data-overlay-fieldset=""
        data-overlay-khoa={hangKhoa ? '1' : undefined}
        className="m-0 flex min-w-0 flex-col gap-3 border-0 p-0"
      >
        {hangKhoa && (
          <div className="flex items-start gap-1.5 rounded-control bg-warn-tint px-2 py-1 text-caption text-warn-ink">
            <Lock className="size-3.5 shrink-0" />
            <span>{t('This layer sits on a locked row. Unlock the row to edit it.')}</span>
          </div>
        )}
        <section className={LOP_NHOM} data-overlay-nhom="dieuchinh">
          <SectionLabel className={LOP_TIEU_DE_NHOM} icon={<SlidersHorizontal />}>
            {t('Colour')}
          </SectionLabel>
          {NUM_DAU.map((khoa) => (
            <Slider
              key={khoa}
              kind={NUM_MOT_CUC.includes(khoa) ? 'unipolar' : 'bipolar'}
              label={t(NHAN_CHINH_MAU[khoa])}
              data-adjust-num={khoa}
              value={mau[khoa] ?? 0}
              disabled={tat}
              onChange={(v) => ghiNum(khoa, v)}
            />
          ))}
          <Disclosure summary={t('More colour controls')}>
            <div className="flex flex-col gap-2 pt-2">
              {NUM_THEM.map((khoa) => (
                <Slider
                  key={khoa}
                  kind={NUM_MOT_CUC.includes(khoa) ? 'unipolar' : 'bipolar'}
                  label={t(NHAN_CHINH_MAU[khoa])}
                  data-adjust-num={khoa}
                  value={mau[khoa] ?? 0}
                  disabled={tat}
                  onChange={(v) => ghiNum(khoa, v)}
                />
              ))}
            </div>
          </Disclosure>
        </section>

        {/* ── DA CỦA LỚP (13/09 — Boss: «layer adjustment cũng cần có thêm chức năng smooth skin») ──
            Ba núm của bảng clip, cùng nhãn, cùng miền 0…100 đơn cực. Chuỗi lọc ĐẶT DA TRƯỚC màu và
            LUT của chính lớp (`chuoiLopCoDa`), nên nhóm này đứng trên hai nhóm kia — thứ tự trên bảng
            là thứ tự áp lên hình. Khung xem đổi theo mỗi lần ghi (`lopXemThuTaiGiay`). */}
        <section className={LOP_NHOM} data-overlay-nhom="da">
          <SectionLabel
            className={LOP_TIEU_DE_NHOM}
            icon={<Sparkles />}
            info={t('Only the pixels this layer reads as skin are touched: hair, eyes, lips and the background keep every bit of the original. It runs before the colour and LUT of this layer.')}
          >
            {t('Skin')}
          </SectionLabel>
          {KHOA_MIN_DA.map((khoa) => (
            <Slider
              key={khoa}
              kind="unipolar"
              label={t(NHAN_MIN_DA[khoa])}
              data-adjust-da={khoa}
              value={da[khoa] ?? 0}
              disabled={tat}
              onChange={(v) => ghiDa(khoa, v)}
            />
          ))}
        </section>

        {/* ── LUT CỦA LỚP ─────────────────────────────────────────────────────────────────────
            Dữ liệu và chuỗi lọc đã có từ 11/09 sáng (`lutId`/`lutCuong` đi qua đúng lượt dọn sân
            `.cube` của clip); đây là cái núm còn thiếu. Cường độ chỉ hiện khi đã chọn một màu —
            một thanh trượt không điều khiển gì là một lời hứa app không giữ. */}
        <section className={LOP_NHOM} data-overlay-nhom="lut">
          <SectionLabel className={LOP_TIEU_DE_NHOM} icon={<Palette />}>
            {t('Colour LUT')}
          </SectionLabel>
          <Select
            size="sm"
            aria-label={t('Colour LUT')}
            data-adjust-lut
            value={overlay.lutId ?? ''}
            disabled={tat}
            onChange={(e) => {
              const id = e.currentTarget.value;
              updateOverlay(overlay.id, id ? { lutId: id } : { lutId: undefined, lutCuong: undefined });
            }}
          >
            <option value="">{t('None')}</option>
            {CURATED_LUTS.map((id) => (
              <option key={id} value={id}>{lutLabel(id)}</option>
            ))}
          </Select>
          {overlay.lutId ? (
            <Slider
              kind="unipolar"
              label={t('LUT strength')}
              data-adjust-lut-cuong
              value={Math.round((overlay.lutCuong ?? 1) * 100)}
              disabled={tat}
              onChange={(v) => updateOverlay(overlay.id, { lutCuong: Math.min(1, Math.max(0, v / 100)) })}
            />
          ) : null}
        </section>

        {/* ── HIỆU ỨNG HÌNH CỦA LỚP (HM-FC-12 lát 3) — CHÍNH nhóm của bảng clip (`NhomHieuUng`, dựng từ sổ).
            Chạy SAU màu + LUT của lớp, rồi cả lớp trộn theo Độ mạnh ngay dưới — nên đứng giữa hai nhóm ấy.
            Ghi lúc THẢ (một bước hoàn tác mỗi lần kéo); khung xem đổi theo mỗi lần ghi (`lopXemThuTaiGiay`). */}
        <NhomHieuUng
          tienTo="adjust"
          hieuUng={overlay.hieuUng}
          disabled={tat}
          lopNhom={LOP_NHOM}
          lopTieuDe={LOP_TIEU_DE_NHOM}
          onGhi={(moi) => updateOverlay(overlay.id, { hieuUng: moi ?? undefined })}
        />

        <section className={LOP_NHOM} data-overlay-nhom="domanh">
          <SectionLabel
            className={LOP_TIEU_DE_NHOM}
            icon={<Power />}
            info={t('Strength of the whole layer. At 0 the layer does nothing at all - the clip is exported exactly as it would be without it.')}
          >
            {t('Strength')}
          </SectionLabel>
          <Slider
            kind="unipolar"
            label={t('Strength')}
            data-adjust-domanh
            value={Math.round((overlay.opacity ?? 1) * 100)}
            disabled={tat}
            onChange={(v) => updateOverlay(overlay.id, { opacity: Math.min(1, Math.max(0, v / 100)) })}
          />
          <SettingRow
            label={t('Layer on')}
            info={t('Off keeps the layer and its settings but leaves it out of the picture and out of the exported file.')}
            on={!tat}
            onToggle={() => updateOverlay(overlay.id, { tat: tat ? undefined : true })}
          />
        </section>
      </fieldset>
    </Card>
  );
}
