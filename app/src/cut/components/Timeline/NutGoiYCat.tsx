/**
 * NÚT «GỢI Ý CẮT» — thanh công cụ timeline, nhóm lệnh sửa bản cắt, ngay sau CHIA ĐÔI (HM-FC-21).
 *
 * CHỈ HIỆN KHI CHƯA CÓ CSV: có nhật ký thì bản cắt đã do người quay ghi, và gợi ý máy không bao giờ được
 * đụng đường cắt CSV. Không có nguồn nào thì cũng không hiện — không
 * có gì để quét; bản web cũng không (không có ffmpeg — luật «KHÔNG NÚT GIẢ»).
 *
 * Ba trạng thái trong MỘT hộp neo dưới nút (`PopoverAnchor`, khuôn popover chung):
 *   · chưa quét  — một câu nói nút làm gì + nút QUÉT. Không quét ngầm bao giờ.
 *   · đang quét  — thanh tiến độ thật (cùng `cut-progress` của dải highlight) + HUỶ.
 *   · đã quét    — số cắt cảnh / đoạn đen, hai lệnh áp (một ⌘Z mỗi lệnh), QUÉT LẠI, BỎ GỢI Ý.
 * Mốc hiện trên thước (`MocGoiYCat`) và nam châm hít vào chúng ngay khi có kết quả — hai lệnh áp
 * là tuỳ chọn, người dựng có thể chỉ dùng mốc để chẻ tay bằng lưỡi dao.
 */
import React from 'react';
import { ScanSearch } from 'lucide-react';

import { useT } from '../../../lib/i18n';
import { isDesktop } from '../../engine';
import { Button, Chip, PopoverAnchor, ProgressBar } from '../ui';
import { mocCanChe } from '../../core/ranhCanh';
import { apGoiYCat, duongCuaClip, goiYKemLoi, useGoiYCat } from '../../store/goiYCat';
import { useStore } from '../../store/useStore';
import { huyQuetGoiYCat, quetGoiYCat } from '../../services/goiYCatService';

export function NutGoiYCat() {
  const t = useT();
  const theoDuong = useGoiYCat((s) => s.theoDuong);
  const dangQuet = useGoiYCat((s) => s.dangQuet);
  const tienDo = useGoiYCat((s) => s.tienDo);
  const tenDangQuet = useGoiYCat((s) => s.tenDangQuet);
  const loi = useGoiYCat((s) => s.loi);
  const csvFileName = useStore((s) => s.csvFileName);
  const sources = useStore((s) => s.sources);
  const segments = useStore((s) => s.segments);
  const [mo, setMo] = React.useState(false);
  const [tin, setTin] = React.useState<string | null>(null);

  /* Đếm trên các FILE timeline đang dùng — gợi ý của một file đã gỡ khỏi timeline không được tính,
     và không được làm nút hứa một việc nó sẽ không làm. */
  const dem = React.useMemo(() => {
    const duong = new Set(segments.filter((s) => !s.isGroup).map((s) => duongCuaClip(sources, s)));
    let soCat = 0;
    let soCatLoi = 0;
    let soDen = 0;
    let soDauDuoi = 0;
    let daQuet = 0;
    // W02: đếm trên bảng đã gắn lời — chưa có lời nào thì là CHÍNH bảng cũ và `soCatLoi` = 0.
    for (const [d, g] of goiYKemLoi(theoDuong, segments, sources)) {
      if (!duong.has(d)) continue;
      daQuet += 1;
      soCat += g.cat.length;
      soCatLoi += g.cat.filter((c) => c.trongLoi === true).length;
      soDen += g.den.length;
      soDauDuoi += mocCanChe(g, 'dauDuoi').length;
    }
    return { soCat, soCatLoi, soDen, soDauDuoi, daQuet };
  }, [segments, sources, theoDuong]);

  const dong = React.useCallback(() => setMo(false), []);

  // Bản web không có ffmpeg để quét ⇒ không có nút (luật «KHÔNG NÚT GIẢ»), cùng lẽ nút Quét của dải highlight.
  if (!isDesktop || csvFileName !== '' || sources.length === 0) return null;

  const quet = () => {
    setTin(null);
    void quetGoiYCat().then((kq) => {
      if (kq) setTin(t('Found {cuts} scene cut(s) and {black} black stretch(es).', { cuts: kq.soCat, black: kq.soDen }));
    });
  };
  const ap = (cheDo: 'canh' | 'dauDuoi') => {
    const kq = apGoiYCat(cheDo);
    const cau =
      kq.soNhat === 0 && kq.soBoDen === 0
        ? kq.soBoQuaLoi
          ? t('Nothing was split - the {n} remaining cut(s) fall inside speech.', { n: kq.soBoQuaLoi })
          : t('Nothing to change - every suggested cut already sits on a clip edge.')
        : t('Made {cuts} cut(s) and unticked {black} black piece(s). One undo puts it back.', {
            cuts: kq.soNhat,
            black: kq.soBoDen,
          });
    // W02: nói thật số nhát KHÔNG chẻ vì rơi giữa lời — chỉ khi có (vắng/0 ⇒ đúng câu cũ).
    setTin(
      kq.soBoQuaLoi && (kq.soNhat > 0 || kq.soBoDen > 0)
        ? `${cau} ${t('Left {n} cut(s) inside speech whole.', { n: kq.soBoQuaLoi })}`
        : cau,
    );
  };

  const hop = (
    <div className="flex flex-col gap-2.5" data-goi-y-cat-hop="">
      {dangQuet ? (
        <>
          <p className="text-body-md text-ink">{t('Scanning {name}…', { name: tenDangQuet })}</p>
          <ProgressBar value={tienDo ?? undefined} indeterminate={tienDo === null} size="sm" />
          <div className="flex justify-end">
            <Button variant="secondary" size="sm" onClick={huyQuetGoiYCat}>
              {t('Cancel')}
            </Button>
          </div>
        </>
      ) : dem.daQuet === 0 ? (
        <>
          <p className="text-body-md text-ink">{t('Find scene changes and black frames')}</p>
          <p className="text-caption text-ink-soft">
            {t('Reads every source on the timeline once, the same scan Build highlight uses. Marks appear on the ruler and the magnet snaps to them. Nothing is cut until you choose below.')}
          </p>
          <div className="flex justify-end">
            <Button variant="secondary" size="sm" onClick={quet} icon={<ScanSearch className="text-brand" />}>
              {t('Scan')}
            </Button>
          </div>
        </>
      ) : (
        <>
          <p className="text-body-md text-ink">
            {t('{cuts} scene cut(s) · {black} black stretch(es)', { cuts: dem.soCat, black: dem.soDen })}
          </p>
          {dem.soCatLoi > 0 ? (
            <p className="text-caption text-ink-soft" data-goi-y-cat-loi="">
              {t('{n} of the scene cuts fall inside speech (faint marks). Splitting leaves them whole.', { n: dem.soCatLoi })}
            </p>
          ) : null}
          <div className="flex flex-col gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => ap('canh')}
              disabled={dem.soCat - dem.soCatLoi + dem.soDen === 0}
              title={t('Split every clip at the marked scene cuts and black edges, and untick the pieces that are only black. One undo step.')}
            >
              {t('Split at scene cuts')}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => ap('dauDuoi')}
              disabled={dem.soDauDuoi === 0}
              title={t('Cut off the black at the start and end of each source and untick it. Scene cuts are left alone. One undo step.')}
            >
              {t('Drop black head and tail')}
            </Button>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" size="sm" onClick={() => useGoiYCat.getState().xoaHet()}>
              {t('Clear marks')}
            </Button>
            <Button variant="ghost" size="sm" onClick={quet}>
              {t('Scan again')}
            </Button>
          </div>
        </>
      )}
      {loi ? <p className="text-caption text-ink-soft">{t(loi.khoa, loi.bien)}</p> : null}
      {tin && !dangQuet ? <p className="text-caption text-ink-soft" aria-live="polite">{tin}</p> : null}
    </div>
  );

  return (
    <PopoverAnchor popover={mo ? hop : null} onDismiss={dong}>
      <Button
        size="sm"
        variant="secondary"
        data-goi-y-cat=""
        onClick={() => setMo((v) => !v)}
        aria-pressed={mo}
        icon={<ScanSearch className="text-brand" />}
        trailing={
          dem.daQuet > 0 && !dangQuet ? (
            <Chip size="micro" shape="square" tone="blue">
              {dem.soCat + dem.soDen}
            </Chip>
          ) : undefined
        }
        title={t('Suggest cut points from scene changes and black frames - for footage with no shooting log.')}
      >
        {dangQuet && tienDo !== null ? `${t('Cut suggestions')} · ${tienDo}%` : t('Cut suggestions')}
      </Button>
    </PopoverAnchor>
  );
}
