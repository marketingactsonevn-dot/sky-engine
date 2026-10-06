/**
 * KHỐI SNAPSHOT trong bảng Lịch sử (HM-RT-14) — phương án chỉnh CÓ TÊN của ảnh đang mở.
 *
 * Việc cho Boss: khách phân vân giữa «Tự nhiên» và «Hàn Quốc» ⇒ chụp hai snapshot, bấm qua lại; không nhân bản
 * ảnh. Khuôn Photoshop/RawTherapee: snapshot ở ĐẦU bảng Lịch sử, trên danh sách bước.
 *
 * Bốn thao tác, một luật (xem `lib/snapshot.ts`):
 *   · CHỤP — lưu trọn bộ tham số hiện tại, tên mặc định «Snapshot n». Không vào undo.
 *   · ÁP (bấm tên) — ảnh về đúng bộ đã chụp, MỘT bước undo («Snapshot: tên» trong danh sách bước).
 *   · SO SÁNH (nút cột đôi) — đặt snapshot làm bên TRÁI của Chia đôi / A-B; đang ở Sau/Gốc thì chuyển sang Chia
 *     đôi (bấm so sánh mà khung xem không có bên trái là một nút không làm gì). Bấm lần nữa = thôi, về ảnh gốc.
 *   · ĐỔI TÊN (bút) tại chỗ · XOÁ (thùng rác) HAI NHỊP: nhịp đầu chỉ đổi nút sang bậc «cam kết» đỏ
 *     (LUAT-GIAO-DIEN §Đ) — xoá snapshot không hoàn tác được, và hộp hỏi lại trong một popover là chỗ hỏng.
 *
 * Mount theo bảng Lịch sử (bảng đóng ⇒ không selector nào chạy). Selector chỉ trả tham chiếu ổn định:
 * `snapshots` (đổi khi chụp/tên/xoá) và `params` (đổi khi chỉnh) — không kéo bảng vẽ lại theo khung `/preview`.
 */
import React from 'react';
import { Camera, Columns2, Pencil, Trash2 } from 'lucide-react';

import { Button, IconButton, Input, LOP_DOAN_CHON } from './ui';
import { cn } from './ui/cn';
import { nhanTheoChu } from './ui/capsTracking';
import { useT } from '../lib/i18n';
import { TEN_TOI_DA, TOI_DA_SNAPSHOT, type PhotoSnapshot } from '../lib/snapshot';
import { isCanvas } from '../lib/types';
import { useStore } from '../store/useStore';
import { useSoSanhStore } from '../store/useSoSanhStore';

const KHONG: readonly PhotoSnapshot[] = [];

/** «14:05» — giờ chụp trong ngày; khác ngày thì thêm ngày/tháng. */
function gioChup(ms: number): string {
  if (!ms) return '';
  const d = new Date(ms);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const homNay = new Date();
  const cungNgay = d.toDateString() === homNay.toDateString();
  return cungNgay ? `${hh}:${mm}` : `${d.getDate()}/${d.getMonth() + 1} ${hh}:${mm}`;
}

export function BangSnapshot(): React.ReactElement | null {
  const t = useT();
  const laAnh = useStore((s) => {
    const p = s.photoId ? s.photos[s.photoId] : undefined;
    return !!p && !isCanvas(p);
  });
  const snapshots = useStore((s) => (s.photoId ? s.photos[s.photoId]?.snapshots : undefined)) ?? KHONG;
  const params = useStore((s) => (s.photoId ? s.photos[s.photoId]?.params : undefined));
  const chup = useStore((s) => s.chupSnapshot);
  const ap = useStore((s) => s.apSnapshot);
  const doiTen = useStore((s) => s.doiTenSnapshot);
  const xoa = useStore((s) => s.xoaSnapshot);
  const nguon = useSoSanhStore((s) => s.nguon);
  const setNguon = useSoSanhStore((s) => s.setNguon);

  const [dangSua, setDangSua] = React.useState<string | null>(null);
  /* Id đang sửa ở dạng REF — `onBlur` có thể bắn SAU Esc/Enter (ô nhập bị tháo khi đang giữ tiêu điểm) với closure
     cũ: đọc ref thì một cú Esc không bao giờ bị cú blur theo sau «lưu» ngược lại. */
  const suaRef = React.useRef<string | null>(null);
  const [nhapTen, setNhapTen] = React.useState('');
  const [xoaCho, setXoaCho] = React.useState<string | null>(null);

  /* Snapshot TRÙNG trạng thái hiện tại (vừa áp, hoặc vừa chụp) — chấm xanh như «bước đang đứng». So chuỗi JSON
     chỉ khi params/snapshots đổi (bảng mở thì không có cú kéo nào: bấm ra ngoài là bảng đóng). */
  const idTrung = React.useMemo(() => {
    if (!params || snapshots.length === 0) return null;
    const hienTai = JSON.stringify(params);
    return snapshots.find((s) => JSON.stringify(s.params) === hienTai)?.id ?? null;
  }, [params, snapshots]);

  if (!laAnh) return null;

  const batDauSua = (s: PhotoSnapshot) => {
    setXoaCho(null);
    suaRef.current = s.id;
    setDangSua(s.id);
    setNhapTen(s.ten);
  };
  const xongSua = (luu: boolean) => {
    const id = suaRef.current;
    suaRef.current = null;
    if (luu && id) doiTen(id, nhapTen);
    setDangSua(null);
  };
  const soSanh = (id: string) => {
    const khoa = `snap:${id}` as const;
    if (nguon === khoa) {
      setNguon('goc');
      return;
    }
    setNguon(khoa);
    const st = useStore.getState();
    if (st.viewMode !== 'split' && st.viewMode !== 'ab') st.setViewMode('split');
  };
  const bamXoa = (id: string) => {
    if (xoaCho !== id) {
      setXoaCho(id);
      return;
    }
    if (nguon === `snap:${id}`) setNguon('goc');
    xoa(id);
    setXoaCho(null);
  };

  const day = snapshots.length >= TOI_DA_SNAPSHOT;
  return (
    <div className="flex flex-col gap-1 px-3 py-2" data-bang-snapshot="">
      <div className="flex items-center gap-2">
        <span className={cn('min-w-0 flex-1 truncate text-ink-soft', nhanTheoChu(t('Snapshots'), 'label'))}>
          {t('Snapshots')}
        </span>
        <span className="shrink-0 text-mono text-caption text-ink-soft">
          {snapshots.length}/{TOI_DA_SNAPSHOT}
        </span>
        <Button
          size="sm"
          variant="secondary"
          disabled={day}
          title={day
            ? t('This photo already has {n} snapshots — delete one first.', { n: TOI_DA_SNAPSHOT })
            : t('Save the current edits as a named version of this photo — switch between versions without duplicating the photo.')}
          onClick={() => { setXoaCho(null); chup(); }}
        >
          <Camera className="size-4" aria-hidden="true" />
          {t('Take snapshot')}
        </Button>
      </div>
      {snapshots.length === 0 ? (
        <p className="py-1 text-caption text-ink-soft">
          {t('No snapshots yet — take one to keep this look and try another.')}
        </p>
      ) : (
        <div className="flex max-h-40 flex-col overflow-y-auto">
          {snapshots.map((s) => {
            const dangSoSanh = nguon === `snap:${s.id}`;
            const trung = idTrung === s.id;
            return (
              <div
                key={s.id}
                data-snapshot-id={s.id}
                className="group flex items-center gap-1 rounded-control hover:bg-sunken"
                onPointerLeave={() => { if (xoaCho === s.id) setXoaCho(null); }}
              >
                {dangSua === s.id ? (
                  <Input
                    size="sm"
                    autoFocus
                    maxLength={TEN_TOI_DA}
                    aria-label={t('Snapshot name')}
                    value={nhapTen}
                    onChange={(e) => setNhapTen(e.target.value)}
                    onBlur={() => xongSua(true)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') { e.preventDefault(); xongSua(true); }
                      if (e.key === 'Escape') {
                        /* Esc huỷ ĐỔI TÊN, không đóng cả bảng Lịch sử (bảng nghe Esc ở `window`). */
                        e.preventDefault();
                        e.stopPropagation();
                        xongSua(false);
                      }
                    }}
                    className="min-w-0 flex-1"
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => { setXoaCho(null); ap(s.id); }}
                    title={t('Apply snapshot {name} — one undo step', { name: s.ten })}
                    className="flex min-w-0 flex-1 items-center gap-2 px-2 py-1.5 text-left"
                  >
                    <span className="min-w-0 flex-1 truncate text-body-md text-ink">{s.ten}</span>
                    <span className="shrink-0 text-mono text-caption text-ink-soft">{gioChup(s.thoiGian)}</span>
                    {trung ? (
                      <span className="size-1.5 shrink-0 rounded-full bg-brand" aria-label={t('Matches the current edits')} />
                    ) : null}
                  </button>
                )}
                <IconButton
                  size="sm"
                  variant="ghost"
                  aria-label={dangSoSanh
                    ? t('Stop comparing with {name}', { name: s.ten })
                    : t('Compare with {name}', { name: s.ten })}
                  title={dangSoSanh
                    ? t('Stop comparing with {name}', { name: s.ten })
                    : t('Compare with {name}', { name: s.ten })}
                  aria-pressed={dangSoSanh}
                  onClick={() => soSanh(s.id)}
                  className={dangSoSanh ? LOP_DOAN_CHON : undefined}
                >
                  <Columns2 />
                </IconButton>
                <IconButton
                  size="sm"
                  variant="ghost"
                  aria-label={t('Rename snapshot')}
                  title={t('Rename snapshot')}
                  onClick={() => batDauSua(s)}
                >
                  <Pencil />
                </IconButton>
                <IconButton
                  size="sm"
                  variant="ghost"
                  aria-label={xoaCho === s.id ? t('Click again to delete {name}', { name: s.ten }) : t('Delete snapshot')}
                  title={xoaCho === s.id ? t('Click again to delete {name}', { name: s.ten }) : t('Delete snapshot')}
                  onClick={() => bamXoa(s.id)}
                  className={xoaCho === s.id ? 'border-danger-line bg-danger-tint text-danger' : 'hover:text-danger'}
                >
                  <Trash2 />
                </IconButton>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
