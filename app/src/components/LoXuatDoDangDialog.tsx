/**
 * HỘP «LÔ XUẤT BỊ NGẮT GIỮA CHỪNG» — chiều HỎI của sổ lô bền (HM-KT-05 + HM-RT-16, cụm C6).
 *
 * ================================================================================================
 * AI GIỮ SỔ, AI HỎI
 * ================================================================================================
 * Engine giữ sổ (`engine/server/so_lo_xuat.py`) — nó là nơi DUY NHẤT biết tên file thật đã ghi.
 * App chỉ HỎI (`GET /jobs/do-dang`) và HIỆN. Quyết định 32a của Boss: mở app còn lô dở ⇒ HỎI,
 * không tự chạy. Hộp này là câu hỏi ấy, và nó không tự làm gì cho tới khi Boss bấm.
 *
 * ================================================================================================
 * KHI NÀO HỎI
 * ================================================================================================
 * Mỗi lần engine VỪA LÊN (`healthState` chuyển sang `ok`) và khai cờ `loXuatBen`: lần mở app, và
 * lần engine khởi động lại giữa phiên (lô đang chạy bị cắt ⇒ hỏi ngay, không đợi mở lại app).
 * Lô của engine ĐANG sống không bao giờ được liệt kê (engine tự loại theo pid chủ), nên hộp không
 * thể mời «chạy tiếp» một lô đang chạy.
 *
 * Ba lựa chọn, không cái nào mất dữ liệu:
 *   · «Chạy tiếp M ảnh» — engine dựng phần còn lại từ params ĐÃ ĐÓNG BĂNG; store theo dõi như ⌘E
 *     (chip header + toast xong).
 *   · «Bỏ lô» — engine dọn chỗ giữ 0 byte + `.part`, GIỮ mọi file đã xuất, xoá sổ.
 *   · «Để sau» / × / Escape — không đụng gì, sổ nằm nguyên; lần engine lên sau hỏi lại.
 *
 * Vị trí: đứng NGOÀI ba nhánh workspace cạnh `ExportDialogHost` (App.tsx) — Boss mở app ở Fast
 * Cut vẫn được hỏi, và lô chạy tiếp hiện ở chip header chung của cả bốn workspace.
 */
import React from 'react';

import {
  boLoXuat as apiBoLoXuat,
  loXuatDoDang as apiLoXuatDoDang,
  type LoXuatDoDang,
} from '../lib/api';
import { useT } from '../lib/i18n';
import { baseName } from '../lib/pathParts';
import { useStore } from '../store/useStore';
import { Button, Callout, DialogShell, StatRow, Toolbar } from './ui';

/** Hai lượt hỏi trong khoảng này là MỘT (StrictMode chạy effect hai lần; health nháy ok hai lần). */
const HOI_LAI_SAU_MS = 3_000;
let hoiLuc = 0;

function gioNgay(giay: number): string {
  const d = new Date(giay * 1000);
  const hai = (n: number): string => String(n).padStart(2, '0');
  return `${hai(d.getHours())}:${hai(d.getMinutes())} · ${hai(d.getDate())}/${hai(d.getMonth() + 1)}`;
}

export function LoXuatDoDangHost(): React.ReactElement | null {
  const t = useT();
  const healthState = useStore((s) => s.healthState);
  const coCo = useStore((s) => s.health?.features?.includes('loXuatBen') === true);
  const pushToast = useStore((s) => s.pushToast);
  const [ds, setDs] = React.useState<LoXuatDoDang[]>([]);
  const [dangBam, setDangBam] = React.useState(false);

  /* Hỏi ở MỖI lần engine vừa lên — không chỉ lần đầu: engine chết giữa phiên (lô bị cắt) rồi
     được dựng lại thì câu hỏi phải tới ngay, đó là đúng lúc Boss đang nhìn màn hình. */
  React.useEffect(() => {
    if (healthState !== 'ok' || !coCo) return;
    const bay = Date.now();
    if (bay - hoiLuc < HOI_LAI_SAU_MS) return;
    hoiLuc = bay;
    let songSot = true;
    void apiLoXuatDoDang()
      .then((r) => {
        if (songSot) setDs(r.lo ?? []);
      })
      .catch(() => {
        /* Hỏi hỏng (engine vừa tắt lại, route lỗi) không phải chuyện để báo: sổ vẫn nằm trên
           đĩa, lần engine lên sau hỏi lại. */
      });
    return () => {
      songSot = false;
    };
  }, [healthState, coCo]);

  const lo = ds[0];
  if (!lo) return null;

  const xongMot = (): void => setDs((cu) => cu.slice(1));

  const chayTiep = (): void => {
    setDangBam(true);
    void useStore
      .getState()
      .chayTiepLoXuat(lo.id, lo.conLai)
      .finally(() => {
        setDangBam(false);
        xongMot();
      });
  };

  const boLo = (): void => {
    setDangBam(true);
    void apiBoLoXuat(lo.id)
      .then(() => {
        pushToast(
          'ok',
          t('Export set aside — the {n} photos already written stay where they are.', { n: lo.xong }),
        );
      })
      .catch((error: unknown) => {
        pushToast('error', error instanceof Error ? error.message : String(error));
      })
      .finally(() => {
        setDangBam(false);
        xongMot();
      });
  };

  /* «Để sau» bỏ qua MỌI lô còn trong danh sách của lượt hỏi này — hỏi dồn từng lô một khi Boss đã
     nói «để sau» là hỏi lại điều vừa được trả lời. */
  const deSau = (): void => setDs([]);

  const daXong = lo.xong + (lo.daXongTruoc ?? 0);
  const tong = lo.tong + (lo.daXongTruoc ?? 0);
  const thuMuc = lo.thuMuc ? baseName(lo.thuMuc) : t('Desktop');
  const dinhDang = lo.dinhDang.toUpperCase() === 'TIFF' ? 'TIF' : lo.dinhDang.toUpperCase();

  return (
    <DialogShell
      title={t('An export was cut off')}
      subtitle={t('Queued at {when}', { when: gioNgay(lo.batDau) })}
      onClose={deSau}
      closeLabel={t('Later')}
      closeDisabled={dangBam}
      width="md"
      footer={
        <Toolbar grow>
          <Button variant="secondary" disabled={dangBam} onClick={boLo}>
            {t('Set it aside')}
          </Button>
          <Toolbar>
            <Button variant="ghost" disabled={dangBam} onClick={deSau}>
              {t('Later')}
            </Button>
            <Button variant="primary" disabled={dangBam} onClick={chayTiep}>
              {lo.conLai === 1
                ? t('Resume 1 photo')
                : t('Resume {n} photos', { n: lo.conLai })}
            </Button>
          </Toolbar>
        </Toolbar>
      }
    >
      <div className="flex flex-col gap-1 rounded-control bg-sunken p-3">
        <StatRow label={t('Already written')} value={`${daXong} / ${tong}`} mono />
        <StatRow label={t('Left to do')} value={String(lo.conLai)} mono />
        {lo.bo > 0 ? <StatRow label={t('Failed last time, will retry')} value={String(lo.bo)} mono /> : null}
        <StatRow
          label={t('Folder')}
          value={thuMuc}
          title={lo.thuMuc ?? undefined}
        />
        <StatRow
          label={t('Format')}
          value={lo.soKenh > 1 ? t('{fmt} · {n} channels', { fmt: dinhDang, n: lo.soKenh }) : dinhDang}
        />
        {/* HM-KT-21: lô do lệnh `sky_lo.py` gửi khi app đóng — nói ra để Boss không tưởng mình đã bấm Xuất. */}
        {lo.loKhongApp ? (
          <StatRow
            label={t('Started by')}
            value={lo.loKhongApp.lenh === 'canh' ? t('Hot-folder command') : t('Batch command')}
          />
        ) : null}
      </div>

      <p className="text-caption text-ink-soft">
        {t('Resuming uses the exact settings from when you pressed Export — edits made since then do not leak into this batch. Files already written are left untouched; the photo that was mid-way is redone under the same name.')}
      </p>

      {lo.soThieuNguon > 0 ? (
        <Callout tone="warn">
          {t('{n} photos are no longer where they were — each will be reported as an error:', {
            n: lo.soThieuNguon,
          })}{' '}
          {lo.thieuNguon.join(', ')}
          {lo.soThieuNguon > lo.thieuNguon.length ? '…' : ''}
        </Callout>
      ) : null}
    </DialogShell>
  );
}
