/**
 * NHÓM «HIỆU ỨNG» DỰNG TỪ SỔ — MỘT thân cho hai chủ: clip (`NhomHieuUngClip`) và lớp hiệu chỉnh
 * (`BangLopDieuChinh`) (HM-FC-12 lát 3; thân tách từ `NhomHieuUngClip` của HM-KT-07).
 *
 * Không một dòng nào ở đây gọi tên một hiệu ứng: mỗi bản khai trong `cut/hieuUng/` mang tên, núm (dải,
 * mặc định, một/hai cực) và câu «xem thử chưa vẽ được» của nó; nhóm này chỉ đọc sổ và dựng thanh trượt.
 * Thêm hiệu ứng là thêm một bản khai — không sửa file này. Sổ rỗng ⇒ nhóm KHÔNG hiện.
 *
 * Người gọi quyết HAI thứ, còn lại chung: ghi ở đâu (`onGhi` — clip: `updateSegment`; lớp: `updateOverlay`)
 * và kéo thì xem thử thế nào (`onKeo` — clip: `xemThuTay`, không qua store; lớp: vắng ⇒ chỉ thanh chạy theo
 * tay, ghi lúc thả). Núm về mặc định ⇒ khoá rơi (`datNumHieuUng`), để «kéo lên rồi trả về» là cùng trạng
 * thái với «chưa từng đụng» (con dấu).
 *
 * `data-*`: `tienTo` = 'clip' ⇒ `data-clip-nhom="hieuung"` · `data-clip-hieuung` · `data-clip-hieuung-num`
 * · `data-clip-hieuung-reset` (gate `check:cut:hieuung` khối F đọc); 'adjust' ⇒ `data-overlay-nhom` +
 * `data-adjust-hieuung*` (cùng lệ hai bảng).
 *
 * File export ĐÚNG MỘT giá trị runtime (§I-bis-2 — Fast Refresh).
 */
import { useState } from 'react';
import { RotateCcw, Wand2 } from 'lucide-react';
import { Button, Callout, SectionLabel, Slider } from './ui';
import { useT } from '../../lib/i18n';
import { boHieuUng, datNumHieuUng, giaTriDayDu, soHieuUng, type HieuUngClip } from '../hieuUng';

export function NhomHieuUng({
  hieuUng,
  onGhi,
  onKeo,
  onNha,
  tienTo,
  disabled = false,
  lopNhom,
  lopTieuDe,
}: {
  hieuUng: HieuUngClip | null | undefined;
  /** Ghi map MỚI (hay `null` khi không còn gì) — MỘT lần mỗi lần thả / đặt lại. */
  onGhi: (moi: HieuUngClip | null) => void;
  /** Đang kéo một núm (chưa thả) — xem thử theo tay. Vắng ⇒ chỉ thanh chạy theo tay. */
  onKeo?: (id: string, khoa: string, gia: number) => void;
  /** Vừa thả — trả khung xem về đường thường trước khi `onGhi`. */
  onNha?: () => void;
  tienTo: 'clip' | 'adjust';
  /** Cả nhóm tắt (vd lớp hiệu chỉnh đang tắt). */
  disabled?: boolean;
  /** Khuôn khối chìm và tiêu đề nhóm của bảng cha — một hình cho mọi nhóm. */
  lopNhom: string;
  lopTieuDe: string;
}) {
  const t = useT();
  /* Giá trị ĐANG KÉO — thanh chạy mượt theo tay, chủ chỉ nhận lúc thả (cùng lẽ `nhapDa`). */
  const [dangKeo, datDangKeo] = useState<{ id: string; khoa: string; gia: number } | null>(null);
  const ds = soHieuUng();
  if (ds.length === 0) return null;

  const coHieuUng = ds.some((dn) => !dn.laIdentity(giaTriDayDu(dn, hieuUng?.[dn.id])));
  const laClip = tienTo === 'clip';
  const attr = (duoi: string, gia: string | true) => ({ [`data-${tienTo}-hieuung${duoi}`]: gia });

  return (
    <section className={lopNhom} {...(laClip ? { 'data-clip-nhom': 'hieuung' } : { 'data-overlay-nhom': 'hieuung' })}>
      <SectionLabel
        className={lopTieuDe}
        icon={<Wand2 />}
        info={t('Finishing effects for the picture. They run after colour and LUT and before captions and logos, so a logo never picks them up. Any effect that is on re-encodes the clip.')}
      >
        {t('Effects')}
      </SectionLabel>
      {ds.map((dn) => {
        const p = giaTriDayDu(dn, hieuUng?.[dn.id]);
        /* Núm mở cổng (`numMoCong`) đang ở mặc định ⇒ các núm tạo hình tắt: kéo chúng không đổi gì, và lúc thả
           hiệu ứng vẫn là identity nên thanh sẽ nảy về (HM-FC-12). Đang kéo chính núm cổng thì mở theo tay. */
        const congDong =
          !!dn.numMoCong &&
          (dangKeo?.id === dn.id && dangKeo.khoa === dn.numMoCong
            ? dangKeo.gia === dn.thamSo.find((ts) => ts.khoa === dn.numMoCong)?.macDinh
            : dn.laIdentity(p));
        return (
          <div key={dn.id} className="flex flex-col gap-2" {...attr('', dn.id)}>
            <SectionLabel info={dn.giaiThich ? t(dn.giaiThich) : undefined}>{t(dn.nhan)}</SectionLabel>
            {dn.thamSo.map((ts) => (
              <Slider
                key={ts.khoa}
                kind={ts.haiCuc ? 'bipolar' : 'unipolar'}
                min={ts.min}
                max={ts.max}
                step={ts.buoc}
                label={t(ts.nhan)}
                title={ts.giaiThich ? t(ts.giaiThich) : undefined}
                {...attr('-num', `${dn.id}.${ts.khoa}`)}
                disabled={disabled || (congDong && ts.khoa !== dn.numMoCong)}
                value={dangKeo?.id === dn.id && dangKeo.khoa === ts.khoa ? dangKeo.gia : p[ts.khoa]}
                onChange={(v) => {
                  datDangKeo({ id: dn.id, khoa: ts.khoa, gia: v });
                  onKeo?.(dn.id, ts.khoa, v);
                }}
                onCommit={(v) => {
                  datDangKeo(null);
                  onNha?.();
                  onGhi(datNumHieuUng(hieuUng, dn.id, ts.khoa, v));
                }}
              />
            ))}
            {dn.xemThu === 'chua-ve-duoc' && !dn.laIdentity(p) ? (
              <Callout tone="info" size="sm">
                {t('The preview cannot draw this effect yet. The exported file has it.')}
              </Callout>
            ) : null}
          </div>
        );
      })}
      <Button
        size="sm"
        variant="ghost"
        icon={<RotateCcw />}
        className="w-full"
        disabled={disabled || !coHieuUng}
        {...attr('-reset', true)}
        /* Bỏ từng hiệu ứng đã biết; id lạ (bản cài mới hơn) giữ nguyên. `null` khi không còn gì. */
        onClick={() => onGhi(ds.reduce((hu, dn) => boHieuUng(hu, dn.id), hieuUng ?? null))}
      >
        {t('Reset effects')}
      </Button>
    </section>
  );
}
