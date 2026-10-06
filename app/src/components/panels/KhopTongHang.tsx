/**
 * KHỚP TÔNG THEO ẢNH MẪU — hàng cuối nhóm Curves (HM-RT-18, 24/09/2026).
 *
 * CHỖ ĐỨNG (luật làn §C «khớp tông theo ảnh mẫu», tab Màu): kết quả là ĐIỂM trên đường RGB + chế độ áp ⇒ ở ngay nhóm
 * Curves, dưới hàng «Chế độ» (máy ghi đúng hai trường mà hai hàng trên hiển thị). Không phải công cụ trên ảnh ⇒ không
 * icon trên tiêu đề; là việc của NHÓM ⇒ một hàng trong thân nhóm, cùng khuôn hàng «Tự động» của Levels
 * (`LevelsNut.tsx`): nhãn chữ nhỏ viết hoa + điều khiển. Ô chọn ảnh mẫu dùng primitive `Select` (`<select>` gốc — gõ
 * chữ đầu để nhảy trong album dài), nút «Khớp» cạnh bên.
 *
 * Ảnh mẫu giữ suốt phiên (`store/khopTong.ts`) — chọn một lần rồi đi qua album bấm «Khớp». Lời nhắn chỉ hiện khi có
 * điều đáng nói (đã khớp sẵn, mất file mẫu, engine im) — lần thành công trơn thì đường cong vừa đổi là câu trả lời.
 */
import React from 'react';
import { X } from 'lucide-react';

import { Button, Callout, IconButton, Select } from '../ui';
import { useT } from '../../lib/i18n';
import { chayKhopTong, laAnhKhop, useKhopTong, type KhopTongNote } from '../../store/khopTong';
import { useStore } from '../../store/useStore';

/** Cờ `/health.features` của route `/tone/match`. */
export const TONE_MATCH_FEATURE = 'toneMatch';

/** Câu cho người dùng từ lời nhắn (chuỗi nguồn tiếng Anh, `t()` dịch). */
export function loiKhopTong(note: KhopTongNote): { tone: 'info' | 'warn' | 'error'; text: string } {
  switch (note.ma) {
    case 'da-khop':
      return { tone: 'info', text: 'This photo already matches the reference — the curve stays straight' };
    case 'mat-mau':
      return { tone: 'warn', text: 'The reference photo or this photo is no longer on disk — pick another reference' };
    case 'mau-suy-bien':
      return { tone: 'warn', text: 'The reference photo is almost a single tone — there is nothing to match; pick another reference' };
    case 'dich-suy-bien':
      return { tone: 'warn', text: 'This photo is almost a single tone — matching would flatten it, so nothing was changed' };
    case 'khac-noi-dung':
      return { tone: 'warn', text: 'This photo and the reference differ too much in content (clothing, framing) to match tone safely — nothing was changed; pick a reference from the same shoot' };
    case 'da-giam':
      return { tone: 'info', text: 'The two photos differ in content, so the match was applied at reduced strength — adjust the curve points if needed' };
    default:
      return { tone: 'error', text: 'The engine did not answer — try again' };
  }
}

/* `memo`: ColorPanel dựng lại ở MỖI khung kéo thanh (ctx đổi); hàng này chỉ đọc store qua selector giá trị ⇒ bỏ qua hẳn
   (gate MT-05 đếm số lần dựng khi kéo). */
export const KhopTongHang = React.memo(function KhopTongHang({ disabled }: { disabled?: boolean }) {
  const t = useT();
  const coRoute = useStore((s) => (s.health?.features ?? []).includes(TONE_MATCH_FEATURE));
  const photoId = useStore((s) => s.photoId);
  const laAnh = useStore((s) => laAnhKhop(s.photoId ? s.photos[s.photoId] : null));
  /* Danh sách ảnh chọn được làm mẫu dưới dạng MỘT CHUỖI (id \u0000 tên, mỗi ảnh một dòng): `photos` đổi đối tượng ở
     MỖI lần kéo thanh, chuỗi thì không — hàng này (và vài trăm `<option>` của album) không dựng lại theo từng khung
     kéo. So chuỗi = so giá trị, nên zustand bỏ qua mọi lần cập nhật không đụng tên/thứ tự ảnh. */
  const dsChuoi = useStore((s) => s.photoIds
    .filter((id) => laAnhKhop(s.photos[id]))
    .map((id) => `${id}\u0000${s.photos[id].name}`)
    .join('\n'));
  const mau = useKhopTong((s) => s.mau);
  const ban = useKhopTong((s) => s.ban);
  const note = useKhopTong((s) => s.note);
  const setMau = useKhopTong((s) => s.setMau);
  const setNote = useKhopTong((s) => s.setNote);

  const chon = React.useMemo(
    () => (dsChuoi ? dsChuoi.split('\n').map((dong) => {
      const [id, name] = dong.split('\u0000');
      return { id, name };
    }) : []),
    [dsChuoi],
  );
  /* Ảnh mẫu bị gỡ khỏi phiên ⇒ bỏ chọn (không giữ tham chiếu treo). */
  React.useEffect(() => {
    if (mau && !chon.some((p) => p.id === mau)) setMau(null);
  }, [mau, chon, setMau]);
  /* Lời nhắn thuộc về ảnh đã khớp — đổi ảnh là bỏ. */
  React.useEffect(() => {
    if (note && note.photoId !== photoId) setNote(null);
  }, [note, photoId, setNote]);

  const laMau = mau !== null && mau === photoId;
  const viSao = !laAnh ? 'This tool needs a photo'
    : !coRoute ? 'The running engine is older than this tool — restart the engine'
      : mau === null ? 'Pick a reference photo first'
        : laMau ? 'This photo is the reference — open another photo to match it'
          : null;
  const khoaChon = Boolean(disabled) || !laAnh || !coRoute;
  const khoaNut = Boolean(disabled) || viSao !== null || ban;
  const loi = note && note.photoId === photoId ? loiKhopTong(note) : null;

  return (
    <div className="w-full" data-khop-tong="">
      <div className="mb-1.5 text-label-xs text-ink-soft uppercase"
        title={t('Pick a finished photo from this session as the reference. Match gives this photo’s subject the same spread of brightness — it writes RGB curve points in one undo step; the R, G, B curves and the Parametric Curve stay as they are')}>
        {t('Match tone to a reference')}
      </div>
      <div className="flex gap-1.5">
        <Select
          size="sm"
          aria-label={t('Reference photo')}
          value={mau ?? ''}
          disabled={khoaChon}
          onChange={(e) => setMau(e.target.value || null)}
          wrapperClassName="min-w-0 grow"
          data-khop-tong-mau=""
        >
          <option value="">{t('Choose a reference photo…')}</option>
          {chon.map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </Select>
        <Button
          size="sm"
          variant="secondary"
          disabled={khoaNut}
          title={viSao ? t(viSao) : t('Match this photo’s brightness to the reference, measured on the subject — writes RGB curve points, one undo step')}
          onClick={() => void chayKhopTong()}
          className="shrink-0 px-3"
          data-khop-tong-nut=""
        >
          {t('Match')}
        </Button>
      </div>
      {loi ? (
        <div className="mt-1.5">
          <Callout
            tone={loi.tone}
            size="sm"
            actions={(
              <IconButton variant="ghost" size="sm" aria-label={t('Dismiss this message')} onClick={() => setNote(null)}>
                <X />
              </IconButton>
            )}
          >
            <span data-khop-tong-nhan={note?.ma}>{t(loi.text)}</span>
          </Callout>
        </div>
      ) : null}
    </div>
  );
});
