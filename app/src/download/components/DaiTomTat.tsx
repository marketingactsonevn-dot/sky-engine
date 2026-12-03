/**
 * DẢI TÓM TẮT HÀNG ĐỢI — BỐN Ô BENTO (10/09 tối; DỰNG LẠI 11/09 sau khi Boss đối chiếu ảnh demo).
 *
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO CÓ BẢN THỨ HAI — VÀ BẢN ĐẦU SAI Ở ĐÂU
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * Bản 10/09 gói bốn ô vào MỘT thẻ, mỗi ô là một mảng `bg-sunken` chìm xuống. Boss xem xong nói
 * *«phần 4 cái pannel nhỏ chưa có như tôi nói (check ảnh demo)»*. Đối chiếu ảnh demo
 * (`ChatGPT Image 17_33_42 9 thg 9, 2026.png`, cắt to ra để đo) thì khác BỐN chỗ, và cả bốn đều
 * là bố cục chứ không phải màu — tức đúng thứ ảnh có quyền quyết (brief §0):
 *
 *   ① BỐN THẺ RỜI, không phải bốn mảng chìm trong một thẻ. Ảnh cho mỗi ô một mặt nổi riêng, cách
 *      nhau đúng một khe — đó là cái làm chúng «to rõ», không phải cỡ chữ.
 *   ② ĐĨA ICON 48px (ảnh ≈ 47), không phải 40 — icon là thứ phân biệt bốn ô khi liếc qua.
 *   ③ NHÃN Ở BẬC CHỮ THƯỜNG (13px), không phải nhãn nhóm 11px viết hoa nhỏ: ảnh viết
 *      «Active downloads» như một câu, không như một cái tem.
 *   ④ SỐ VÀ ĐƠN VỊ TÁCH LÀM HAI: «11.9» ở bậc số lớn, «MB/s» ở bậc chữ. Bản cũ nhét cả chuỗi
 *      «11.9 MB/s» vào bậc `text-display` nên ô tốc độ trông như một dòng chữ to, không như một
 *      con số. Xem `formatSpeedParts`.
 *
 * THỨ TỰ CŨNG THEO ẢNH: Đang tải · Sẵn sàng · Đã xong · Tốc độ tổng. Bản cũ để «Đang chờ» trước
 * «Đang tải»; ảnh đặt việc ĐANG chạy ở đầu — mắt đọc từ trái, và cái đang chạy là cái người ta
 * nhìn. Bốn thứ vẫn đúng bốn thứ Boss gọi tên tối 10/09 («đang đc add · đang download · đã
 * download · tốc độ download»), chỉ đổi chỗ hai ô đầu và chọn lại nhãn cho sát ảnh.
 *
 * MÀU, CỠ CHỮ, BO GÓC, KHOẢNG CÁCH VẪN LÀ CỦA SKY (brief §0 nói rõ ảnh KHÔNG phải đặc tả màu):
 * thẻ `Card` chung, `text-display` cho số, `text-body` cho nhãn, đĩa icon `brand-tint`/`ok-tint`.
 * Không một mã màu nào gõ tay ở file này.
 *
 * MỌI CON SỐ ĐẾN TỪ STORE, KHÔNG Ô NÀO BỊA (brief §4.1): không mục nào tải thì tốc độ là «—»
 * chứ không phải «0 B/s», và đường gấp khúc chỉ vẽ khi có ≥ 2 mẫu thật. Dải này CHỈ mọc khi hàng
 * đợi có mục (brief §4.2) — `DownloadWorkspace` quyết.
 */
import { useEffect, useRef } from 'react';
import { CheckCircle2, Clock, DownloadCloud, Gauge } from 'lucide-react';
import type { ReactNode } from 'react';
import { Card } from '../../components/ui';
import { cn } from '../../components/ui/cn';
import { useT } from '../../lib/i18n';
import { formatClock, formatSpeedParts } from '../core/format';
import { useStore } from '../store/useStore';
import { Sparkline } from './Sparkline';

/** Trần mẫu tốc độ giữ cho đường gấp khúc — ~40 mẫu ở nhịp tiến độ ~1/giây là 40 giây gần nhất. */
const TRAN_MAU_TOC_DO = 40;

function O({
  id,
  icon,
  tone,
  nhan,
  so,
  donVi,
  phu,
  duoi,
}: {
  id: string;
  icon: ReactNode;
  tone: 'brand' | 'ok';
  nhan: string;
  so: string | number;
  /** Đơn vị đứng cạnh số ở bậc chữ — ảnh demo: «11.9» to, «MB/s» nhỏ. */
  donVi?: string;
  phu?: string;
  duoi?: ReactNode;
}) {
  return (
    <Card padding="sm" data-tile={id} className="flex min-w-0 items-center gap-3">
      <span
        aria-hidden="true"
        className={cn(
          'flex size-12 shrink-0 items-center justify-center rounded-control [&>svg]:size-6',
          tone === 'brand' && 'bg-brand-tint text-brand',
          tone === 'ok' && 'bg-ok-tint text-ok-ink',
        )}
      >
        {icon}
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-body text-ink-soft">{nhan}</span>
        <span className="flex min-w-0 items-baseline gap-1.5">
          <span className="text-display text-ink tabular-nums" data-tile-so="">{so}</span>
          {donVi ? <span className="shrink-0 text-title text-ink" data-tile-donvi="">{donVi}</span> : null}
          {phu ? <span className="truncate text-body text-ink-soft">{phu}</span> : null}
        </span>
      </span>
      {duoi}
    </Card>
  );
}

export function DaiTomTat() {
  const t = useT();
  const items = useStore((s) => s.items);
  const dangDoc = items.filter((i) => i.state === 'queued' || i.state === 'probing').length;
  const sanSang = items.filter((i) => i.state === 'ready').length;
  const dangTai = items.filter((i) => i.state === 'downloading' || i.state === 'merging');
  const daXong = items.filter((i) => i.state === 'done').length;
  const loi = items.filter((i) => i.state === 'failed').length;
  const tocDo = dangTai.reduce((sum, i) => sum + (i.speedBytesPerSec ?? 0), 0);
  const conLai = dangTai.reduce<number | null>(
    (worst, i) => (i.etaSec !== undefined ? Math.max(worst ?? 0, i.etaSec) : worst),
    null,
  );
  const toc = formatSpeedParts(tocDo);

  /* MẪU TỐC ĐỘ THẬT cho đường gấp khúc — ghi mỗi khi tổng tốc độ đổi lúc đang tải; xoá khi hết
     mục đang tải. Ref chứ không state: mẫu mới không tự kéo thêm một lượt vẽ, lượt vẽ đến từ
     chính nhịp tiến độ của store. */
  const mau = useRef<number[]>([]);
  useEffect(() => {
    if (dangTai.length === 0) {
      mau.current = [];
      return;
    }
    if (tocDo > 0) mau.current = [...mau.current, tocDo].slice(-TRAN_MAU_TOC_DO);
  }, [tocDo, dangTai.length]);

  return (
    <div
      /* HAI CỘT KHI THÂN HẸP: cột giữa = bề ngang cửa sổ trừ 360px cột tuỳ chọn. Dưới ~1180px
         mỗi ô còn < 160px — không đủ cho đĩa 48 + số 28 + đơn vị, và ô sẽ cắt chữ (thấy tận mắt
         ở khung 800px). Hai hàng hai cột thì không ô nào phải rút chữ nào. */
      className="grid shrink-0 grid-cols-2 gap-4 min-[1180px]:grid-cols-4"
      role="status"
      aria-label={t('Queue summary')}
      data-download-tomtat=""
    >
      <O
        id="tai"
        icon={<DownloadCloud />}
        tone="brand"
        nhan={t('Active downloads')}
        so={dangTai.length}
        phu={t('of {total}', { total: items.length })}
      />
      <O
        id="cho"
        icon={<Clock />}
        tone="brand"
        nhan={t('Ready')}
        so={dangDoc + sanSang}
        phu={dangDoc > 0 ? t('{n} reading', { n: dangDoc }) : t('waiting')}
      />
      <O
        id="xong"
        icon={<CheckCircle2 />}
        tone="ok"
        nhan={t('Finished')}
        so={daXong}
        phu={loi > 0 ? t('{n} failed', { n: loi }) : t('completed')}
      />
      <O
        id="tocdo"
        icon={<Gauge />}
        tone="brand"
        nhan={t('Total speed')}
        so={toc ? toc.so : '—'}
        donVi={toc ? toc.donVi : undefined}
        phu={conLai !== null && toc ? t('{clock} left', { clock: formatClock(conLai) }) : undefined}
        duoi={<Sparkline mau={mau.current.map((b) => b / 1_000_000)} nhan={t('Download speed samples')} lon />}
      />
    </div>
  );
}
