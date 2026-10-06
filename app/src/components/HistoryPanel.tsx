/**
 * JUMPABLE HISTORY PANEL, Photoshop style — Boss decision I6 (`docs/BAY-RETOUCH.md` §M1):
 * every step's state must be STORED, not just an undo stack.
 *
 * ============================================================================================
 * VÌ SAO FILE NÀY MỎNG ĐẾN THẾ, TRONG KHI VIỆC ĐƯỢC XẾP LÀ "VIỆC LỚN NHẤT"
 * ============================================================================================
 * Vì phần đắt đã nằm sẵn trong `useStore`: `HistoryEntry` LƯU MỘT CÂY `params` ĐẦY ĐỦ đã
 * `cloneParams`, chứ không lưu "delta" phải phát lại. Nghĩa là kho trạng-thái-từng-bước mà I6
 * đòi hỏi đã tồn tại từ trước — cái thiếu chỉ là (a) một cửa nhảy thẳng tới chỉ số bất kỳ
 * (`jumpToHistory`) và (b) màn hình này.
 *
 * Hệ quả về chi phí, đo được chứ không đoán: nhảy tới bước 3 rồi bước 47 rồi lại bước 3 đều là
 * MỘT lần ghi params + MỘT lượt `/preview`, bằng đúng một cú Undo. Không có đường nào phải diễn
 * lại 44 bước ở giữa.
 *
 * Và vì mục lưu THAM SỐ chứ không lưu PIXEL — I6 dặn thẳng "đừng lưu ảnh, lưu THAM SỐ" — chi phí
 * bộ nhớ ĐO ĐƯỢC, không phải ước: một cây `params` đầy đủ của ảnh demo là **4 703 byte** JSON,
 * nên trần `HISTORY_LIMIT = 80` là **≈376 KB** cho một ảnh. Một bảng lịch sử lưu ẢNH thì 80 bước
 * × 292 KB (cỡ một khung `/preview`) = **23 MB CHỈ CHO MỘT TẤM**, và app này mở cả lô 200 tấm.
 *
 * ============================================================================================
 * CHỈ HIỆN BƯỚC CỦA ẢNH ĐANG MỞ
 * ============================================================================================
 * Ngăn xếp trong store là MỘT dãy chung cho cả phiên; mỗi mục mang `photoId` của nó. Bảng thì
 * lọc theo ảnh đang mở (`selectPhotoHistory`) vì một danh sách trộn lẫn ba tấm ảnh là danh sách
 * không ai đọc được. Cú bấm vẫn dùng CHỈ SỐ THẬT trong dãy chung — đó là lý do selector trả về
 * cặp `(index, entry)` chứ không trả mảng đã lọc trần.
 *
 * ============================================================================================
 * NHÁNH BỎ ĐI HIỆN MỜ, KHÔNG BỊ XOÁ KHỎI MÀN HÌNH
 * ============================================================================================
 * Sau khi lùi về giữa dãy, những bước phía sau vẫn còn (chúng chỉ bị cắt khi có thao tác MỚI —
 * xem `pushHistory`). Photoshop hiện chúng mờ đi, và đó là thông tin thật: "còn quay lại được,
 * nhưng chạm vào bất cứ thanh nào là mất". Ẩn chúng đi là nói dối theo hướng ngược lại.
 */
import React from 'react';
import { History, X } from 'lucide-react';

import { Card, IconButton } from './ui';
import { cn } from './ui/cn';
import { nhanTheoChu } from './ui/capsTracking';
import { useT } from '../lib/i18n';
import { useStore, photoHistorySteps } from '../store/useStore';
/* HM-RT-14: snapshot có tên ở ĐẦU bảng, trên danh sách bước (khuôn Photoshop / RawTherapee). */
import { BangSnapshot } from './BangSnapshot';
import { nhanBuocDesign } from '../lib/designLichSu';

/* ================================================================================================
 * ĐẶT TÊN CHO MỘT BƯỚC
 *
 * `HistoryEntry.label` là chuỗi THÔ mà `setParam`/`commitParams` ghi vào: hoặc một đường dẫn
 * tham số (`skin.blemish_amount`), hoặc một trong sáu nhãn hành động (`reset skin`,
 * `subject=male`, `preset a.json`, `AI edit`, `auto color`, `clear all`, `Open photo`).
 *
 * DỊCH Ở CHỖ RENDER, không dịch lúc ghi: nhãn nằm trong state và state sống lâu hơn một lần bấm
 * công tắc ngôn ngữ — ghi sẵn tiếng Việt vào ngăn xếp thì đổi sang tiếng Anh xong, những bước đã
 * làm trước đó vẫn là tiếng Việt. Cùng lẽ với `Group.tsx` dịch `row.label` lúc vẽ.
 * ============================================================================================== */

/** Tên nhóm tham số cho người đọc. Khoá là `ParamGroupId`; giá trị đi qua `t()` như mọi câu khác. */
const GROUP_LABEL: Record<string, string> = {
  color: 'Color',
  levels: 'Levels',
  curve: 'Curves',
  hsl: 'HSL',
  selective: 'Selective Color',
  grading: 'Color Grading',
  calibration: 'Calibration',
  sharpen: 'Sharpening',
  noise: 'Noise',
  vignette: 'Vignette',
  crop: 'Crop',
  tone: 'Skin Tone',
  blemish: 'Blemish',
  wrinkle: 'Wrinkle',
  skin: 'Skin',
  makeup: 'Makeup',
  reshape: 'Reshape',
  background: 'Background',
  /* Bí danh SECTION (17/08) — nhãn 'reset <section>' ghi id TAB (resetSection), không phải id
     nhóm params: 'bg'/'portrait'/'lut' không có ở trên và từng rơi xuống humanize(). */
  portrait: 'Portrait Retouching',
  bg: 'Background',
  lut: 'Color LUT',
};

/** `blemish_amount` → `Blemish amount`. Không tra từ điển: đây là tên TRƯỜNG, không phải một câu. */
function humanize(field: string): string {
  const words = field.replace(/[._]+/g, ' ').trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export function stepLabel(t: (s: string, v?: Record<string, string | number>) => string, raw: string): string {
  if (raw === 'Open photo') return t('Open photo');
  // HM-KT-15: bước Thiết kế (`design:<mã>|<n>|<tên>`) — nhãn đọc được sống cạnh bộ phân loại của nó.
  const design = nhanBuocDesign(t, raw);
  if (design !== null) return design;
  if (raw === 'AI edit') return t('AI edit');
  if (raw === 'auto color') return t('Auto color');
  if (raw === 'wb picker') return t('White balance picker'); // HM-RT-01
  if (raw === 'levels auto') return t('Auto levels'); // HM-RT-10
  if (raw === 'levels picker') return t('Levels picker'); // HM-RT-11
  if (raw === 'tone match') return t('Match tone'); // HM-RT-18
  if (raw === 'clear all') return t('Clear all edits');
  // CORE-01b (19/09): lệnh tường minh duy nhất đổi phiên bản xử lý của một ảnh — `upgradePipeline`.
  if (raw === 'upgrade pipeline') return t('Upgrade processing order');
  // toLowerCase: nhãn cũ trong phiên đang mở còn ghi 'Reset color' hoa (trước 17/08).
  if (raw.toLowerCase().startsWith('reset ')) {
    const group = raw.slice(6);
    return t('Reset {group}', { group: t(GROUP_LABEL[group] ?? humanize(group)) });
  }
  if (raw.startsWith('subject=')) return t('Subject: {name}', { name: humanize(raw.slice(8)) });
  if (raw === 'paste edits') return t('Paste edits');
  // «sync edits» (V5, 25/08): đồng bộ cả lô — cùng khuôn bước lô với paste, nhãn riêng để bảng
  // sử phân biệt «dán cho ảnh chọn» với «đồng bộ mọi ảnh đang hiện».
  if (raw === 'sync edits') return t('Sync edits');
  // HM-RT-15: dán CỘNG — nhãn riêng, vì «cộng» và «gán» trên cùng lô là hai kết quả khác hẳn.
  if (raw === 'paste edits add') return t('Paste edits (add)');
  // HM-RT-14: áp một snapshot có tên — tên là DỮ LIỆU người dùng đặt, không dịch.
  if (raw.startsWith('snapshot ')) return t('Snapshot: {name}', { name: raw.slice(9) });
  if (raw === 'sync edits add') return t('Sync edits (add)');
  // HM-RT-26: luật EXIF tự áp preset lúc nhập ảnh — một bước lô cho cả lượt nhập.
  if (raw === 'exif rules') return t('Auto rules on import');
  // toLowerCase (22/08, UX-10): store ghi `Preset ${name}` chữ P HOA (applyTabPreset/
  // applyTabPresetToSelected) — bản cũ chỉ bắt 'preset ' thường nên mọi bước preset rơi xuống
  // humanize() và hiện «Preset Test» tiếng Anh dù từ điển có «Preset {name}».
  if (raw.toLowerCase().startsWith('preset ')) return t('Preset {name}', { name: raw.slice(7) });

  // Còn lại là một đường dẫn tham số. Lấy đoạn ĐẦU làm nhóm, phần còn lại làm tên trường —
  // `reshape.eyes.eye_l` ra "Reshape · Eyes eye l", đủ để nhận ra mình vừa đụng cái gì.
  const dot = raw.indexOf('.');
  if (dot > 0) {
    const group = raw.slice(0, dot);
    const field = raw.slice(dot + 1);
    return `${t(GROUP_LABEL[group] ?? humanize(group))} · ${humanize(field)}`;
  }
  return humanize(raw);
}

/* ================================================================================================
 * BẢNG
 * ============================================================================================== */

export interface HistoryPanelProps {
  /** Đóng bảng — nút X, phím Escape, và một cú bấm ra ngoài. */
  onClose: () => void;
  className?: string;
}

export function HistoryPanel({ onClose, className }: HistoryPanelProps): React.ReactElement {
  const t = useT();
  /* CHỈ ĐĂNG KÝ KHI ĐANG MỞ: người gọi mount component này bằng `{open && <HistoryPanel/>}`, nên
     lúc bảng đóng thì không có selector nào của nó chạy theo mỗi lượt kéo thanh trượt.

     HAI TRƯỜNG ỔN ĐỊNH + `useMemo`, KHÔNG PHẢI MỘT SELECTOR LỌC SẴN. Bản đầu viết
     `useStore(selectPhotoHistory)` và nó làm màn hình ĐEN SẠCH ngay khi mở bảng: selector trả
     mảng mới mỗi lượt gọi, zustand v5 chạy trên `useSyncExternalStore`, React so snapshot bằng
     `Object.is` và kết luận state đổi ở MỌI lượt render → vòng vô tận. Console nói đúng tên
     bệnh: "The result of getSnapshot should be cached to avoid an infinite loop". */
  const history = useStore((s) => s.history);
  const photoId = useStore((s) => s.photoId);
  const historyIndex = useStore((s) => s.historyIndex);
  const jumpToHistory = useStore((s) => s.jumpToHistory);
  const steps = React.useMemo(() => photoHistorySteps(history, photoId), [history, photoId]);
  const hasPhoto = photoId !== null;

  const listRef = React.useRef<HTMLDivElement>(null);

  /* Escape đóng — cùng khuôn ba hộp thoại còn lại của app. */
  React.useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  /* Cuộn tới bước ĐANG đứng khi mở. Mở ra ở đầu danh sách trong khi con trỏ lịch sử nằm ở bước
     thứ 60 là bắt người dùng cuộn tay mỗi lần mở bảng. `block:'nearest'` để nó không giật khi
     bước hiện tại vốn đã nằm trong tầm nhìn. */
  React.useEffect(() => {
    const node = listRef.current?.querySelector('[data-current="true"]');
    /* `?.scrollIntoView?.(` — dấu hỏi THỨ HAI không phải phòng xa: jsdom KHÔNG cài
       `scrollIntoView` (xem ghi chú cùng tên ở `GridView.tsx`), nên bản cũ ném `TypeError` ngay
       trong effect mount và React gỡ SẠCH cây App. Bắt được 26/08 bằng một lượt fuzz bấm nút
       ngẫu nhiên: mở bảng Lịch sử là màn hình trắng, và mọi phép thử sau đó trong cùng lượt chạy
       đều vô nghĩa. Trình duyệt thật luôn có hàm này, nên đây là lỗi KHẢ KIỂM chứ không phải lỗi
       người dùng gặp — nhưng một màn hình mà gate không mở nổi là một màn hình không ai canh. */
    node?.scrollIntoView?.({ block: 'nearest' });
    // Chỉ lúc MỞ (mount) — chạy theo `historyIndex` thì mỗi cú kéo thanh trượt lại kéo khung
    // cuộn, mà lúc đó mắt người dùng đang ở ảnh chứ không ở bảng. (Không cần bịt miệng luật:
    // thân effect chỉ đọc `listRef`, mà ref thì luật hooks vốn không đòi kê.)
  }, []);

  return (
    <Card
      padding="none"
      role="dialog"
      aria-label={t('History')}
      className={cn('flex max-h-popover w-80 flex-col overflow-hidden shadow-raised', className)}
    >
      <div className="flex items-center gap-2 bg-canvas px-3 py-2">
        <History className="size-4 shrink-0 text-ink-soft" aria-hidden="true" />
        <span className={cn('min-w-0 flex-1 truncate text-ink', nhanTheoChu(t('History')))}>
          {t('History')}
        </span>
        <span className="shrink-0 text-mono text-caption text-ink-soft">
          {t('{n} steps', { n: steps.length })}
        </span>
        <IconButton size="sm" variant="ghost" aria-label={t('Close')} onClick={onClose}>
          <X />
        </IconButton>
      </div>

      <BangSnapshot />

      <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto py-1">
        {!hasPhoto || steps.length === 0 ? (
          <p className="px-3 py-6 text-center text-body text-ink-soft">
            {t('No steps yet — every change you commit lands here.')}
          </p>
        ) : (
          steps.map(({ index, entry }, row) => {
            const current = index === historyIndex;
            // Bước nằm SAU con trỏ = nhánh sẽ mất khi có thao tác mới. Hiện mờ, không ẩn.
            const ahead = index > historyIndex;
            return (
              <button
                key={index}
                type="button"
                data-current={current || undefined}
                onClick={() => jumpToHistory(index)}
                title={entry.label}
                className={cn(
                  'flex w-full items-center gap-2 px-3 py-1.5 text-left transition-colors',
                  current ? 'bg-brand-tint text-ink' : 'text-ink hover:bg-sunken',
                  ahead && !current ? 'text-ink-soft opacity-55' : null,
                )}
              >
                <span className="w-6 shrink-0 text-right text-mono text-caption text-ink-soft">
                  {row}
                </span>
                <span className="min-w-0 flex-1 truncate text-body-md">
                  {entry.batch
                    ? /* Bước LÔ (RT-06): nói rõ nó đụng bao nhiêu ảnh — ⌘Z ở đây trả lại cả lô. */
                      t('{label} → {n} photos', { label: stepLabel(t, entry.label), n: entry.batch.length })
                    : stepLabel(t, entry.label)}
                </span>
                {current ? (
                  <span
                    className="size-1.5 shrink-0 rounded-full bg-brand"
                    aria-label={t('Current step')}
                  />
                ) : null}
              </button>
            );
          })
        )}
      </div>

      {/* ── MỘT DÒNG PHÍM TẮT (I7) ────────────────────────────────────────────────────────────
          Phím tắt phải có CHỖ ĐỂ ĐỌC, nếu không nó chỉ phục vụ người đã biết nó tồn tại. Tooltip
          của các nút trên header đã nói phần có ⌘; sáu phím TRẦN dưới đây thì không có nút nào
          để rê chuột lên, nên chúng cần một dòng chữ.

          Đặt ở đây vì bảng này MỞ BẰNG `H` — nghĩa là ai mở được nó thì đang ở đúng ngữ cảnh
          bàn phím. Một hộp thoại "Phím tắt" riêng là một cửa nữa phải mở, phải dịch, phải đóng;
          một dòng 60 ký tự ở chân bảng nói đúng chừng ấy thông tin. */}
      <p className="bg-canvas px-3 py-2 text-caption text-ink-soft">
        {t('Keys: 1–9 tabs · , . photos · ⇧1–5 stars · P flag · hold \\ for the original')}
      </p>
    </Card>
  );
}
