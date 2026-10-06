/**
 * THẺ «GIẢI PHÓNG DUNG LƯỢNG» trong Control Center (20/08).
 *
 * ════════════════════════════════════════════════════════════════════════════════════════════
 * TUYỆT ĐỐI KHÔNG ĐƯỢC XOÁ — chép nguyên từ `src-tauri/src/dondep.rs`
 * ════════════════════════════════════════════════════════════════════════════════════════════
 *  · Ảnh gốc của người dùng ở bất kỳ đâu trên đĩa (quyết định #3 ngày 01/08).
 *  · `presets/` · `tuning.json` · `imported/` · `library/` · `engine/models` (636 MB).
 *  · Khoá API và thư mục lưu đã chọn trong localStorage.
 * Bốn hàng cuối bảng dưới đây CÓ mặt để hiện SỐ, và nút của chúng bị khoá — nói ra một con số
 * rồi để người dùng tự quyết vẫn tốt hơn giấu nó đi.
 *
 * BA NHỊP TRƯỚC KHI MẤT MỘT BYTE (không có nút «dọn tất» một phát):
 *   1. Bảng hiện sẵn dung lượng từng mục ⇒ biết sắp mất gì trước khi bấm.
 *   2. Bấm lần một đổi nút thành «Xác nhận xoá <số>» — cùng khuôn `confirmReset` của nút
 *      «Khôi phục mặc định» ngay dưới trong màn hình này.
 *   3. Xong việc: MỘT toast với số byte ĐO LẠI sau khi xoá, và hàng tự cập nhật.
 *
 * CHẠY LƯỜI: `storageReport()` duyệt vài cây thư mục, nên nó chỉ chạy khi thẻ được MỞ. Đặt nó
 * vào effect mount của drawer là mỗi lần mở Control Center một lượt quét đĩa.
 */
import React from 'react';
import { RefreshCw } from 'lucide-react';

import { engineCache } from '../lib/api';
import { formatBytes } from '../lib/formatBytes';
import { useT } from '../lib/i18n';
import { storagePurge, storageReport, type StorageKey, type StorageRow } from '../lib/storage';
// Thư mục tải về người dùng đã chọn — hàng downloadTemp phải đo và dọn ĐÚNG chỗ đó, không phải
// Downloads mặc định của hệ (audit 20/08 bắt được cảnh đo một nơi dọn một nẻo).
import { useStore as useDownloadStore } from '../download/store/useStore';
import { useStore } from '../store/useStore';
import { Button, Chip } from './ui';

/** Nhãn + một câu «mất gì» cho từng hàng. Khoá phải khớp `dondep.rs` và `lib/storage.ts`. */
const ROWS: Array<{ key: StorageKey; label: string; note: string }> = [
  { key: 'engineRam', label: 'Engine image cache (RAM)', note: 'Frees held sessions. The open photo re-renders in about a second.' },
  { key: 'engineDesign', label: 'Temporary design layers', note: 'Rebuilt on the next export — the source of truth is the design document.' },
  { key: 'webviewCache', label: 'Embedded browser cache', note: 'Only web assets the app itself re-downloads.' },
  { key: 'cutStaging', label: 'Fast Cut staging folders', note: 'Only folders older than 24 hours — a render running right now is left alone.' },
  { key: 'downloadTemp', label: 'Download temp folder', note: 'The hidden .retouch-download-tmp folder left in your download folder.' },
  { key: 'minimaxTemp', label: 'MiniMax temporary previews', note: 'Orphaned preview frames older than 24 hours. Model packs and finished videos are never touched.' },
  { key: 'engineImported', label: 'Imported photos', note: 'These are original photos your presets point at. Open the folder and choose yourself.' },
  { key: 'engineLibrary', label: 'Shared library', note: 'Cleaned by its own sweep tool with a dry run, never by a delete button.' },
  { key: 'enginePresets', label: 'Presets and knob table', note: 'Your own work. Never removed by this screen.' },
  { key: 'localSettings', label: 'App settings', note: 'Holds your API key and chosen output folders — kept on purpose.' },
];

export function StorageCard() {
  const t = useT();
  const pushToast = useStore((s) => s.pushToast);
  const [rows, setRows] = React.useState<StorageRow[] | null>(null);
  const [busy, setBusy] = React.useState<StorageKey | null>(null);
  /** Hàng đang chờ xác nhận — một hàng một lúc: hai nút cùng đỏ là mất nghĩa cảnh báo. */
  const [confirm, setConfirm] = React.useState<StorageKey | null>(null);

  /** Sổ RAM theo máy của engine (hiệu năng 04/09): trần tổng, số phiên tối đa, chế độ RAM. */
  const [soRam, setSoRam] = React.useState<{ tranMb: number; phien: number; cheDoGb: number } | null>(null);

  const scan = React.useCallback(async () => {
    setRows(await storageReport(useDownloadStore.getState().settings.outputDir || null));
    // Ba con số KHAI BÁO của engine (`/cache` và `/health` cùng mang): engine cũ không có trường
    // thì giấu dòng, đúng lệ «vắng cờ = không làm được» của bảng này.
    try {
      const raw = await engineCache();
      const num = (k: string) => (typeof raw[k] === 'number' ? (raw[k] as number) : 0);
      const phien = num('limit');
      const cheDoGb = num('cheDoGb');
      const tranMb = Math.round(num('tranTongBytes') / 1e6);
      setSoRam(phien > 0 && cheDoGb > 0 && tranMb > 0 ? { tranMb, phien, cheDoGb } : null);
    } catch {
      setSoRam(null);
    }
  }, []);

  // Quét lần đầu khi thẻ mount — mà thẻ chỉ mount khi FoldCard được mở (thân đóng KHÔNG mount,
  // luật của chính màn hình này). Nên «lười» ở đây là miễn phí, không phải một cờ phải giữ.
  React.useEffect(() => {
    void scan();
  }, [scan]);

  const byKey = new Map((rows ?? []).map((r) => [r.key, r]));
  const total = (rows ?? []).reduce((sum, r) => (r.removable ? sum + r.bytes : sum), 0);

  async function purge(key: StorageKey) {
    setConfirm(null);
    setBusy(key);
    try {
      const freed = await storagePurge(key, useDownloadStore.getState().settings.outputDir || null);
      pushToast('ok', t('Freed {size}.', { size: formatBytes(freed) }));
      await scan();
    } catch (error) {
      pushToast('warn', t('Could not free that: {error}', {
        error: error instanceof Error ? error.message : String(error),
      }));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-caption text-ink-soft">
          {t('What the app has left behind. Your photos, presets and AI models are never touched.')}
        </p>
        <Button
          size="sm"
          variant="ghost"
          icon={<RefreshCw />}
          onClick={() => void scan()}
        >
          {t('Rescan')}
        </Button>
      </div>

      {rows === null ? (
        <p className="text-caption text-ink-mute">{t('Measuring…')}</p>
      ) : (
        /* KHÔNG dùng viền để chia hàng (docs/LUAT-GIAO-DIEN.md): mỗi hàng là một khối nền
           `bg-sunken`, khoảng cách 4px-grid làm việc phân tách. */
        <div className="flex flex-col gap-1">
          {ROWS.map(({ key, label, note }) => {
            const row = byKey.get(key);
            if (!row) return null; // engine cũ không có route /cache, bản web không có Rust
            const pending = confirm === key;
            return (
              <div key={key} className="rounded-control bg-sunken px-3 py-2">
                <div className="flex items-center gap-2">
                  <span className="min-w-0 flex-1 truncate text-caption text-ink">{t(label)}</span>
                  <span className="shrink-0 text-mono-sm text-ink-soft">{formatBytes(row.bytes)}</span>
                  {row.removable ? (
                    <Button
                      size="sm"
                      variant={pending ? 'danger' : 'secondary'}
                      disabled={busy !== null || row.bytes === 0}
                      onClick={() => (pending ? void purge(key) : setConfirm(key))}
                    >
                      {pending ? t('Confirm, free {size}', { size: formatBytes(row.bytes) }) : t('Free')}
                    </Button>
                  ) : (
                    <Chip tone="neutral" size="micro">{t('Kept')}</Chip>
                  )}
                </div>
                <p className="mt-1 text-caption text-ink-mute">{t(note)}</p>
              </div>
            );
          })}
        </div>
      )}

      <p className="text-caption text-ink-soft">
        {t('Reclaimable right now: {size}', { size: formatBytes(total) })}
      </p>
      {soRam ? (
        <p className="text-caption text-ink-mute">
          {t('Engine cache: {tran} MB ceiling · {n} sessions ({mode} GB mode)', {
            tran: soRam.tranMb, n: soRam.phien, mode: soRam.cheDoGb,
          })}
        </p>
      ) : null}
    </div>
  );
}
