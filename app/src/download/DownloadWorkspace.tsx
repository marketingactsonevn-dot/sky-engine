import { useWorkspaceCommands } from '../shell/workspaceCommands';
import { O_LINK } from './hooks/usePhimTatDownload';
import { useCallback, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { useStore } from './store/useStore';
import { dungSpeedtestKhiRoi } from './speedtest/useSpeedtest';
import { notify } from './host';
import { getLang, translate, useT } from '../lib/i18n';
import { usePhimTatDownload } from './hooks/usePhimTatDownload';
import { registerDropZone } from '../lib/dropRouter';
import { UrlBar } from './components/UrlBar';
import { QueueCard } from './components/QueueCard';
import { OptionsPanel } from './components/OptionsPanel';
import { TotalsBar } from './components/TotalsBar';
import { DaiTomTat } from './components/DaiTomTat';

import { Activity, History, List, SlidersHorizontal } from 'lucide-react';
import { InternetSpeedCard } from './components/InternetSpeedCard';
import { RecentDownloads } from './components/RecentDownloads';
import type { QueueFilter } from './core/queueFilter';

interface DownloadWorkspaceProps {
  /** Header CHUNG của app — `App.tsx` truyền vào, đã cắm wordmark + status + actions. */
  header: ReactNode;
  /** Control Center + khay toast của host, vẽ SAU CÙNG — cùng khuôn `CutWorkspace`. */
  overlays?: ReactNode;
}

/** Tiêu điểm đang ở một chỗ gõ chữ — nhường phím cho nó, đúng phép thử của Cut. */
function isTextEntry(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable;
}

/**
 * Nói ra kết quả một lượt dán/thả — CHỈ khi có gì đáng nói. Thêm được item thì chính danh sách đã
 * nói (item hiện ra trước mắt); toast chỉ dành cho phần KHÔNG nhìn thấy: số link trùng bị bỏ.
 */
function announceAddResult(added: number, duplicates: number): void {
  const t = (text: string, vars?: Record<string, string | number>) => translate(getLang(), text, vars);
  if (added === 0 && duplicates > 0) {
    notify('info', t('Already in the list — every link pasted is a duplicate.'));
  } else if (duplicates > 0) {
    notify('info', t('{count} duplicate link(s) skipped.', { count: duplicates }));
  }
}

export function DownloadWorkspace({ header, overlays }: DownloadWorkspaceProps) {
  const t = useT();
  const [view, setView] = useState<'queue' | 'history' | 'network'>('queue');
  const [optionsOpen, setOptionsOpen] = useState(true);
  const [filter, setFilter] = useState<QueueFilter>('all');
  const revealQueue = useCallback(() => { setFilter('all'); setView('queue'); }, []);
  const initNative = useStore((s) => s.initNative);
  const addUrls = useStore((s) => s.addUrls);
  const checkClipboard = useStore((s) => s.checkClipboard);
  /* Cờ «đang rê link qua đây» nay do router bơm vào — hết phải tự đếm enter/leave: router chỉ
     sáng đúng MỘT vùng mỗi lúc, nên nền brand-tint không còn nhấp nháy theo từng lần con trỏ
     đổi phần tử con (đúng cái bẫy mà bộ đếm cũ sinh ra để đỡ). */
  useWorkspaceCommands([
    { label: t('Add link'), path: '/link.add', run: () => {
      revealQueue();
      requestAnimationFrame(() => document.querySelector<HTMLInputElement>('[' + O_LINK + ']')?.focus());
    } },
    { label: t('Recent downloads'), path: '/history', run: () => setView('history') },
    { label: t('Network'), path: '/network', run: () => setView('network') },
  ]);
  const [dragOver, setDragOver] = useState(false);
  /* Ba con số quyết «cái gì mọc dưới ô link» — PRIMITIVE, mỗi cái một selector (§I-bis-3): thân
     workspace không được vẽ lại theo từng nhịp tiến độ của một mục. */
  const coMuc = useStore((s) => s.items.length > 0);
  const coViecChay = useStore(
    (s) => s.waitingIds.length > 0 || s.items.some((i) => i.state === 'downloading' || i.state === 'merging'),
  );

  useEffect(() => {
    initNative();
  }, [initNative]);

  /* RỜI WORKSPACE = DỪNG LƯỢT ĐO TỐC ĐỘ ĐANG CHẠY (DL-01, brief §7.3): iframe của engine bị gỡ, mọi
     request chết theo. Kết quả đã đo thì giữ (sổ ở tầng module). Hàng đợi tải KHÔNG liên quan. */
  useEffect(() => () => dungSpeedtestKhiRoi(), []);

  /* PHÍM TẮT CỦA WORKSPACE NÀY (07/09). `true` vì component chỉ tồn tại khi workspace đang mở —
     App tháo hẳn cây này khi đổi sang workspace khác, nên không có ca «đang mở mà khuất». */
  usePhimTatDownload(true);

  /* VÙNG THẢ «download». Chỉ ăn CHỮ: workspace này nhận URL, một file trên đĩa thì nó không có
     việc gì để làm với. Thả nhầm file thì NÓI RA — nuốt im một cú thả là để người dùng đứng
     nhìn danh sách không đổi và tự đoán mình làm sai ở đâu. */
  useEffect(
    () =>
      registerDropZone('download', {
        onHover: setDragOver,
        onDrop: ({ text, paths, files }) => {
          if (!text) {
            if (paths.length || files.length) {
              notify('warn', translate(getLang(), 'Drop a link here, not a file — this workspace downloads from URLs.'));
            }
            return;
          }
          const { added, duplicates } = addUrls(text);
          if (added) revealQueue();
          announceAddResult(added, duplicates);
        },
      }),
    [addUrls, revealQueue],
  );

  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      if (isTextEntry(event.target)) return;
      const text = event.clipboardData?.getData('text') ?? '';
      if (!text) return;
      const { added, duplicates } = addUrls(text);
      if (added) revealQueue();
      announceAddResult(added, duplicates);
    };
    const onFocus = () => {
      void checkClipboard();
    };
    window.addEventListener('paste', onPaste);
    window.addEventListener('focus', onFocus);
    // Lần vào workspace đầu tiên cũng đáng một lượt nhìn clipboard — người dùng thường copy link
    // TRƯỚC rồi mới mở app; chờ họ blur-rồi-focus lại mới hỏi là bỏ lỡ đúng ca hay gặp nhất.
    void checkClipboard();
    return () => {
      window.removeEventListener('paste', onPaste);
      window.removeEventListener('focus', onFocus);
    };
  }, [addUrls, checkClipboard, revealQueue]);

  return (
    <div
      className="flex h-app-shell overflow-hidden bg-canvas font-sans text-ink"
      /* Mốc hit-test của router (`lib/dropRouter.ts`) — thay cho bốn handler HTML5 cũ, vốn là mã
         chết trên bản cài từ lúc `dragDropEnabled` bật. */
      data-drop-zone="download"
    >
      {/* Nền CHẤM phủ cả thân, như Cut đã đồng bộ 15/08: cùng một cửa sổ, đổi workspace mà nền đổi
          chất là hai app đứng cạnh nhau. Các thẻ tự mang nền trắng của chúng. */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden bg-dots">
        {header}
        <main className="transfer-desk">
          <div className="transfer-nav">
            <nav aria-label={t('Download views')}>
              {([{ id: 'queue', label: t('Download queue'), icon: List }, { id: 'history', label: t('Recent downloads'), icon: History },
                 { id: 'network', label: t('Network'), icon: Activity }] as const).map(({ id, label, icon: Icon }) =>
                <button type="button" key={id} aria-pressed={view === id} onClick={() => setView(id)}><Icon />{label}</button>)}
            </nav>
            {view === 'queue' && <button type="button" className="pane-trigger transfer-options-trigger" aria-controls="transfer-options"
              aria-expanded={optionsOpen} onClick={() => setOptionsOpen(v => !v)}><SlidersHorizontal />{t('Download options')}</button>}
          </div>
          <div className="transfer-body">
            <div className="transfer-log">
              <UrlBar dragOver={dragOver} onAdded={revealQueue} />
              {view === 'queue' ? <QueueCard filter={filter} setFilter={setFilter} /> : view === 'history'
                ? <section className="transfer-history bg-dots" data-download-recent=""><div className="transfer-stage-inner"><RecentDownloads /></div></section>
                : <section className="transfer-network bg-dots" aria-label={t('Network')}>
                    <div className="transfer-stage-inner"><InternetSpeedCard />{coMuc && <DaiTomTat />}</div>
                  </section>}
              {coViecChay && <TotalsBar />}
            </div>
            {view === 'queue' && optionsOpen && <aside id="transfer-options"><OptionsPanel /></aside>}
          </div>
        </main>
      </div>
      {overlays}
    </div>
  );
}
