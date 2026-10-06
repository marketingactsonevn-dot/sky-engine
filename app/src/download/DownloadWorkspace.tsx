/**
 * WORKSPACE DOWNLOAD — thân app của DOWNLOAD::ENGINE, dưới Header CHUNG.
 *
 * Không chui vào `<Shell>` của Retouch — cùng lý do với Cut (`Shell.tsx` ghi rõ): rail · viewer ·
 * panel · filmstrip là hình học của một app sửa ảnh; Download không có ảnh để xem. Thân tự vẽ,
 * HAI VÙNG + dải bento (10/09 tối — Boss xem bản ba vùng của gói B và ra lệnh BỎ HẲN rail trái
 * «Queue · History · Settings»; History đọc ngay trong nhóm «Đã tải gần đây» bằng nút «Xem cả N»,
 * Settings đã có bánh răng trên header):
 *
 *   ┌────────────────── header chung (prop `header`) ──────────────────┐
 *   │ ┌ UrlBar — dán link ─────────────────────┐ ┌─ OptionsPanel ────┐ │
 *   │ │ DaiTomTat — 4 ô bento: chờ·tải·xong·tốc│ │ Quality           │ │
 *   │ ├────────────────────────────────────────┤ │ Save to           │ │
 *   │ │ QueueCard (flex-1) — cuộn TRONG thẻ    │ │ Internet speed    │ │
 *   │ │                                        │ │ Extras            │ │
 *   │ ├────────────────────────────────────────┤ │ Formats           │ │
 *   │ │ TotalsBar — chỉ khi có việc chạy       │ │ Recent ≤ 5 / cả   │ │
 *   │ └────────────────────────────────────────┘ └──── 360 ──────────┘ │
 *   └──────────────────────────────────────────────────────────────────┘
 *
 * KHUNG HAI VÙNG CÓ MẶT Ở MỌI TRẠNG THÁI (ô link · thẻ · cột tuỳ chọn) — nhưng luật cũ «không ô
 * nào mọc ra hay biến mất» (§I-10) có NGOẠI LỆ do brief §4.2 đặt: dải bento chỉ khi có mục, dải
 * tổng chỉ khi có việc chạy, không số «0 / 0» nào ở màn rỗng. Hai dải ấy MỌC THÊM dưới ô link,
 * không đẩy hai vùng đi đâu — thẻ hàng đợi co lại đúng chiều cao của chúng.
 *
 * KHÔNG CÓ `overflow-y` Ở TẦNG THÂN: hai chỗ cuộn duy nhất nằm TRONG QueueCard và
 * TRONG OptionsPanel — một thanh cuộn ở tầng thân là cả app trôi mất header.
 *
 * `gap-5` (20px) giữa các thẻ là con số Cut đã SUY RA từ tầm với của `--shadow-resting`
 * (14 + 16 − 10 = 20px dưới thẻ — xem chú thích sidebar `CutWorkspace.tsx`), không phải con số
 * chọn theo mắt. `p-4` (16px) bọc ngoài cũng theo Cut: bóng chỉ với ngang 6px nên 16 là dư.
 *
 * Ba đường link đi VÀO workspace đều xử lý ở đây, vì cả ba cần sống bằng tuổi workspace chứ không
 * bằng tuổi một ô input:
 *   1. DÁN Ở BẤT CỨ ĐÂU — listener `paste` cấp window, đứng nhường khi tiêu điểm ở một ô nhập chữ
 *      (ô đó tự lo, kể cả ô của UrlBar).
 *   2. DRAG-AND-DROP FROM CHROME — goes through the shared router `lib/dropRouter.ts`.
 *      `dragDropEnabled` is ON, because dragging FILES into Cut/Retouch has no other route (see
 *      `docs/WS-DOWNLOAD.md` §1). Links still work: Tauri's `DragDropEvent` carries only
 *      `paths`, but another process can still read the text on the drag pasteboard — the Rust
 *      command `drag_text` fetches it, and the router calls it exactly when `paths` is empty. The
 *      drop target look is unchanged: UrlBar switches to a `brand-tint` BACKGROUND — not a new
 *      border (hairline rule §4) and not an overlay over the list (§I-10).
 *   3. GỢI Ý CLIPBOARD — focus cửa sổ thì nhìn clipboard và HỎI (Callout đầu danh sách), không
 *      bao giờ tự thêm.
 */
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { useStore } from './store/useStore';
import { dungSpeedtestKhiRoi } from './speedtest/useSpeedtest';
import { notify } from './host';
import { getLang, translate } from '../lib/i18n';
import { usePhimTatDownload } from './hooks/usePhimTatDownload';
import { registerDropZone } from '../lib/dropRouter';
import { UrlBar } from './components/UrlBar';
import { QueueCard } from './components/QueueCard';
import { OptionsPanel } from './components/OptionsPanel';
import { TotalsBar } from './components/TotalsBar';
import { DaiTomTat } from './components/DaiTomTat';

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
  const initNative = useStore((s) => s.initNative);
  const addUrls = useStore((s) => s.addUrls);
  const checkClipboard = useStore((s) => s.checkClipboard);
  /* Cờ «đang rê link qua đây» nay do router bơm vào — hết phải tự đếm enter/leave: router chỉ
     sáng đúng MỘT vùng mỗi lúc, nên nền brand-tint không còn nhấp nháy theo từng lần con trỏ
     đổi phần tử con (đúng cái bẫy mà bộ đếm cũ sinh ra để đỡ). */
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
          announceAddResult(added, duplicates);
        },
      }),
    [addUrls],
  );

  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      if (isTextEntry(event.target)) return;
      const text = event.clipboardData?.getData('text') ?? '';
      if (!text) return;
      const { added, duplicates } = addUrls(text);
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
  }, [addUrls, checkClipboard]);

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
        <main className="flex min-h-0 flex-1 gap-5 p-4">
          <div className="flex min-w-0 flex-1 flex-col gap-5">
            <UrlBar dragOver={dragOver} />
            {coMuc ? <DaiTomTat /> : null}
            <QueueCard />
            {coViecChay ? <TotalsBar /> : null}
          </div>
          <OptionsPanel />
        </main>
      </div>
      {overlays}
    </div>
  );
}
