/**
 * CỘT «TUỲ CHỌN TẢI» — inspector bên phải, 360 px, cuộn trong chính nó.
 *
 * THỨ TỰ NHÓM (10/09, gói B — brief §4.1 «vùng phải», từ trên xuống): ① Quality · ② Save to ·
 * ③ Internet speed (DL-01, gói D — `InternetSpeedCard`) · ④ Extras · ⑤ Formats ·
 * ⑥ Recent downloads (xem nhanh ≤ 5, «Xem cả N» bung tại chỗ). Trước 10/09 Extras đứng sau
 * Save to và Recent không giới hạn.
 *
 * MẶC ĐỊNH ≠ MỤC ĐANG CHỌN (brief §4.1: «phải phân biệt setting mặc định cho item mới với format
 * của item đang chọn»): ba nhóm đầu là thiết lập CHUNG cho mục CHƯA bắt đầu — tooltip trên tiêu đề
 * nhóm nói đúng câu ấy; nhóm Formats mang TÊN mục đang chọn ở ô `meta` (hoặc «Select an item»).
 */

import { useState } from 'react';
import type { HTMLAttributes, ReactNode } from 'react';
import { FileVideo, Folder, Gauge, History, Sparkles } from 'lucide-react';
import { Button, Card } from '../../components/ui';
import { cn } from '../../components/ui/cn';
import { useT } from '../../lib/i18n';
import { DEFAULT_SUBTITLE_LANGS } from '../core/types';
import { useStore } from '../store/useStore';
import * as native from '../engine/native';
import { notify } from '../host';
import { ToggleRow } from './ToggleRow';
import { FormatList } from './FormatList';
import { RecentDownloads } from './RecentDownloads';
import { ChonChatLuong } from './ChonChatLuong';
import { InternetSpeedCard } from './InternetSpeedCard';

/** Bản xem nhanh của lịch sử trong cột này — brief §4.1 mục 6: «tối đa vài mục». */
export const RECENT_XEM_NHANH = 5;

/**
 * MỘT NHÓM CỦA CỘT TUỲ CHỌN — VỀ ĐÚNG KHUÔN CỦA FAST CUT (07/09 v8, lệnh Boss «panel bên phải
 * Download UI đang ko đồng bộ, cần design lại như bên Fast Cut, chia rõ ràng các mục»).
 *
 * ĐO ĐƯỢC LỆCH Ở ĐÂU: inspector của Fast Cut (`BangThuocTinhClip`) dựng mỗi nhóm là một tấm nền
 * CHÌM (`rounded-card bg-sunken p-3`) với tiêu đề `text-body-md text-ink` (13/500, mực đậm) và
 * một glyph. Cột này thì tiêu đề là `text-label-lc text-ink-soft` — **11 px, MỜ** — và không có
 * tấm nào, nên năm nhóm trôi thành một cột dài không có ranh giới. Cùng vai, hai kiểu.
 *
 * Nay dùng đúng ba thứ ấy. Không mượn `HubMuc` (18 px): đó là bậc cho một MỤC của Trung tâm cấu
 * hình đứng trên nền tab rộng 560 px; cột này rộng 360 px và nằm cạnh hàng đợi, nên nó lấy bậc
 * của một nhóm trong panel — cùng bậc mà Fast Cut đang dùng cho đúng vai ấy.
 */
export function Section({
  title,
  icon,
  meta,
  tooltip,
  actions,
  children,
  className,
  ...rest
}: {
  title: ReactNode;
  icon?: ReactNode;
  meta?: ReactNode;
  /** Tooltip trên tiêu đề nhóm — «áp cho mục chưa bắt đầu» của ba nhóm thiết lập chung. */
  tooltip?: string;
  /** Ổ control ở mép phải hàng tiêu đề (10/09, gói D — nút Run test + chấm «?» của thẻ tốc độ). */
  actions?: ReactNode;
  children: ReactNode;
} & Omit<HTMLAttributes<HTMLElement>, 'title'>) {
  return (
    <section className={cn('flex flex-col gap-2 rounded-card bg-sunken p-3', className)} {...rest}>
      <div className="flex min-w-0 items-center gap-2">
        {icon ? (
          <span className="inline-flex shrink-0 items-center text-ink-soft [&>svg]:size-3.5" aria-hidden="true">
            {icon}
          </span>
        ) : null}
        <h3 className="min-w-0 truncate text-body-md text-ink" title={tooltip}>{title}</h3>
        {/* Ô META CO TRƯỚC, TIÊU ĐỀ GIỮ CHỖ (13/09 — Boss chụp nhóm Formats: chữ «Formats» biến mất,
            tên video tràn ra ngoài mép thẻ). Bản cũ mang CẢ `shrink-0` lẫn `truncate`: `shrink-0` cấm
            co nên `truncate` không bao giờ có dịp cắt «…» — một tên video dài đẩy `<h3>` về rộng 0 và
            chính nó chạy ra ngoài thẻ. Đo trên Browser pane: h3 **0 px**, meta **406 px** trong một
            hàng 292 px, tràn **132 px**. `flex-1` + `basis 0`: meta chỉ nhận phần CÒN LẠI sau tiêu đề
            và nút, và là thứ co về «…» đầu tiên; `title` mang nguyên văn cho người muốn đọc hết. */}
        {meta ? (
          <span
            className="ml-auto min-w-0 flex-1 truncate text-right text-caption text-ink-mute"
            title={typeof meta === 'string' ? meta : undefined}
            data-section-meta=""
          >
            {meta}
          </span>
        ) : null}
        {actions ? <span className={meta ? 'flex shrink-0 items-center gap-1' : 'ml-auto flex shrink-0 items-center gap-1'}>{actions}</span> : null}
      </div>
      {children}
    </section>
  );
}

export function OptionsPanel() {
  const t = useT();
  const settings = useStore((s) => s.settings);
  const setSettings = useStore((s) => s.setSettings);
  const items = useStore((s) => s.items);
  const selectedId = useStore((s) => s.selectedId);
  const historyCount = useStore((s) => s.history.length);
  const [picking, setPicking] = useState(false);

  const selected = items.find((item) => item.id === selectedId) ?? null;
  const outputDirLabel = settings.outputDir || t('Mac Downloads folder');
  const macDinh = t('Applies to items that have not started');

  const pickFolder = async () => {
    if (picking) return;
    setPicking(true);
    try {
      const dir = await native.pickDownloadDir();
      if (dir) setSettings({ outputDir: dir });
    } catch (cause) {
      notify('warn', cause instanceof Error ? cause.message : String(cause));
    } finally {
      setPicking(false);
    }
  };

  return (
    <Card
      title={t('Download options')}
      className="flex min-h-0 w-shell-panel-fluid shrink-0 flex-col"
    >
      <div className="min-h-0 flex-1 overflow-y-auto pr-1">
        <div className="flex flex-col gap-5">
          <Section title={t('Quality')} icon={<Gauge />} tooltip={macDinh}>
            <ChonChatLuong
              quality={settings.quality}
              audioFormat={settings.audioFormat}
              onChange={(patch) => setSettings(patch)}
            />
          </Section>

          <Section title={t('Save to')} icon={<Folder />} tooltip={macDinh}>
            <div className="flex items-center gap-2">
              <div
                className="flex h-control-md min-w-0 flex-1 items-center gap-2 rounded-control bg-sunken px-3"
                title={`${outputDirLabel} — ${t('The app remembers this folder. An existing file is never overwritten.')}`}
              >
                <Folder aria-hidden className="size-4 shrink-0 text-ink-soft" />
                <span className="min-w-0 flex-1 truncate text-mono text-ink">{outputDirLabel}</span>
              </div>
              <Button size="sm" variant="ghost" onClick={() => void pickFolder()} disabled={picking}>
                {t('Change…')}
              </Button>
            </div>
          </Section>

          {/* ③ Internet speed (DL-01, gói D 10/09) — giữa Save to và Extras, đúng thứ tự §4.1. */}
          <InternetSpeedCard />

          <Section title={t('Extras')} icon={<Sparkles />} tooltip={macDinh}>
            <div className="flex flex-col gap-1">
              <ToggleRow
                label={t('Download subtitles')}
                note={t('Saved as separate .srt files')}
                on={settings.subtitles}
                onToggle={() => setSettings({ subtitles: !settings.subtitles })}
              />
              <div className={cn('flex flex-col gap-2 pl-3', !settings.subtitles && 'opacity-50')}>
                <ToggleRow
                  label={t('Include auto-generated subtitles')}
                  note={t('Used when the platform has no authored captions')}
                  on={settings.autoSubtitles}
                  disabled={!settings.subtitles}
                  onToggle={() => setSettings({ autoSubtitles: !settings.autoSubtitles })}
                />
                <input
                  id="download-sub-langs"
                  value={settings.subtitleLangs}
                  placeholder={DEFAULT_SUBTITLE_LANGS}
                  disabled={!settings.subtitles}
                  onChange={(event) => setSettings({ subtitleLangs: event.currentTarget.value })}
                  onBlur={(event) => {
                    if (!event.currentTarget.value.trim()) {
                      setSettings({ subtitleLangs: DEFAULT_SUBTITLE_LANGS });
                    }
                  }}
                  aria-label={t('Subtitle languages')}
                  title={t('Comma-separated codes, e.g. vi,en,ko')}
                  className="h-control-md w-full rounded-control border border-hairline bg-surface px-3 text-body text-ink disabled:opacity-50"
                />
              </div>
              <ToggleRow
                label={t('Also save the cover image')}
                note={t('The thumbnail lands next to the video file')}
                on={settings.thumbnail}
                onToggle={() => setSettings({ thumbnail: !settings.thumbnail })}
              />
              <ToggleRow
                label={t('Add the video ID to file names')}
                note={t('Prevents videos with the same title from colliding')}
                on={settings.idInFileName}
                onToggle={() => setSettings({ idInFileName: !settings.idInFileName })}
              />
            </div>
          </Section>

          <Section
            title={t('Formats')}
            icon={<FileVideo />}
            /* Nhóm này nói về MỘT MỤC — tên nó đứng ngay đây, để không ai tưởng đang chỉnh mặc định. */
            meta={
              selected
                ? `${selected.title ?? selected.url} · ${selected.formatId ? `#${selected.formatId}` : t('Automatic')}`
                : t('Select an item')
            }
            tooltip={selected ? (selected.title ?? selected.url) : undefined}
          >
            <div className="max-h-56 overflow-y-auto pr-1">
              <FormatList />
            </div>
          </Section>

          <Section
            title={t('Recent downloads')}
            icon={<History />}
            meta={historyCount > 0 ? t('{count} file(s)', { count: historyCount }) : t('Empty')}
            data-download-recent=""
          >
            <div className="max-h-52 overflow-y-auto pr-1">
              <RecentDownloads gioiHan={RECENT_XEM_NHANH} />
            </div>
          </Section>
        </div>
      </div>
    </Card>
  );
}
