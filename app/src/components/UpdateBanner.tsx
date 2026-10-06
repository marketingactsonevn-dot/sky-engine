/**
 * DẢI BÁO CÓ BẢN MỚI (SH-10 phần 3, 22/08) — «Có bản 25/08 (2.0.1) — Xem ghi chú · Tải về».
 *
 * ════════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO LÀ MỘT DẢI, KHÔNG PHẢI MỘT MODAL
 * ════════════════════════════════════════════════════════════════════════════════════════════
 * Người dùng của app này mở nó ra để LÀM VIỆC — 300 ảnh cưới phải giao trong đêm. Một hộp thoại
 * chặn đường lúc mở app, cho một việc không khẩn (bản mới nằm trên máy chủ, không đi đâu cả),
 * là thứ dạy người ta bấm «Đóng» theo phản xạ — rồi hôm có hộp thoại THẬT quan trọng («đang xuất
 * dở, thoát không?») họ cũng bấm Đóng theo phản xạ đó. Dải báo nằm dưới header, cao một dòng,
 * đọc lúc nào cũng được, và có hai đường để nó biến mất theo Ý NGƯỜI DÙNG (§ dưới).
 *
 * VÌ SAO VẼ TỪ `Header.tsx` CHỨ KHÔNG PHẢI `App.tsx`: `Header` là thứ duy nhất CẢ BA workspace
 * (Retouch · Fast Cut · Download) đều mount, và cả ba đều đặt nó làm con đầu tiên của một cột
 * flex. Trả về một Fragment `<header/><UpdateBanner/>` từ `Header` là dải báo tự thành con thứ
 * hai của cột đó ở cả ba nơi — không đụng `App.tsx`, không có ba chỗ nối để lệch.
 *
 * ════════════════════════════════════════════════════════════════════════════════════════════
 * BA MỨC TÔN TRỌNG Ý NGƯỜI DÙNG — đọc trước khi «đơn giản hoá»
 * ════════════════════════════════════════════════════════════════════════════════════════════
 *  1. **Không hỏi mạng khi chưa cấu hình.** `state: 'off'` là mặc định hiện nay và dải không vẽ.
 *  2. **Không hỏi lại trong ngày.** Lượt tự động chỉ chạy khi cách lượt trước ≥20 h
 *     (`nenHoiTuDong`). Nút tay trong Control Center KHÔNG bị nhịp này chặn.
 *  3. **«Bỏ qua bản này» là lời hứa.** Ghi `version|build` vào localStorage; bản ĐÓ không bao
 *     giờ nhắc nữa. Nút ✕ chỉ đóng cho phiên này — hai việc khác nhau, hai nút khác nhau.
 *
 * Lỗi mạng lúc tự động thì IM LẶNG (không toast, không dải đỏ): người dùng không yêu cầu gì cả,
 * và «không hỏi được máy chủ cập nhật» không phải tin của họ. Bấm tay thì có lời — ở Control
 * Center, nơi có nút đã bấm.
 */
import React from 'react';
import { Download, ExternalLink, X } from 'lucide-react';

import { Button, Callout, IconButton } from './ui';
import { useI18n } from '../lib/i18n';
import {
  LAST_CHECK_KEY,
  SKIP_KEY,
  checkUpdate,
  daBoQua,
  docKho,
  ghiKho,
  khoaBoQua,
  nenHoiTuDong,
  nhanBanMoi,
  openReleaseUrl,
  type ReleaseManifest,
} from '../lib/updates';

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * CACHE CẤP MODULE — vì Header (và banner trong nó) UNMOUNT mỗi lần đổi workspace (24/08)
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * App.tsx render ba nhánh workspace là ba cây KHÁC KIỂU, nên bấm tab Fast Cut/Download là Header
 * dựng lại. State trong component chết theo, trong khi LAST_CHECK_KEY đã ghi — lượt mount lại bị
 * chính nhịp 20 h chặn hỏi tiếp, và dải «có bản mới» biến mất tới hôm sau chỉ vì một cú đổi tab:
 * một đường biến mất THỨ BA mà không ai chọn, phá lời hứa hai-nút ở đầu file. Hai biến dưới sống
 * bằng đời tiến trình (= đúng nghĩa «phiên này» của nút ✕), chết cùng app — không đụng localStorage,
 * không thêm lượt hỏi mạng nào. CẢ HAI phải cùng dời ra đây: chỉ dời `ban` thì ✕ lại bị remount
 * «mở lại» — vỡ lời hứa theo chiều ngược lại. Gate: check:shell mục 5 (đoạn «đổi workspace»).
 */
let cacheBan: ReleaseManifest | null = null;
let cacheDongPhien = false;

export function UpdateBanner() {
  /* Chữ đi t() như mọi nơi từ 27/08 — bảng `STR_UPDATE` cũ đã gộp về `lib/i18n.ts` (mục M5). */
  const { t } = useI18n();

  const [ban, setBan] = React.useState<ReleaseManifest | null>(cacheBan);
  /** Đóng cho PHIÊN NÀY (nút ✕) — khác hẳn «bỏ qua bản này», thứ sống qua các lần mở app. */
  const [dongPhienNay, setDongPhienNay] = React.useState(cacheDongPhien);

  /* Một lượt hỏi TỰ ĐỘNG lúc mount. `void` + cờ `live`: cây React có thể tháo trước khi lệnh
     Rust về (đổi workspace là Header dựng lại), và setState trên component đã tháo là một cảnh
     báo vô ích trong console suốt phiên. */
  React.useEffect(() => {
    let live = true;
    const moc = Number(docKho(LAST_CHECK_KEY));
    if (!nenHoiTuDong(Number.isFinite(moc) && moc > 0 ? moc : null, Date.now())) return;
    void checkUpdate()
      .then((kq) => {
        /* Ghi mốc NGAY CẢ KHI không có bản mới: mốc đo «lần cuối hỏi», không phải «lần cuối
           thấy». Chỉ bỏ ghi ở nhánh `null` (bản trình duyệt, không có Tauri) — ở đó chưa hỏi
           gì cả. */
        if (kq === null) return;
        ghiKho(LAST_CHECK_KEY, String(Date.now()));
        if (!live || kq.state !== 'available' || kq.latest === null) return;
        if (daBoQua(docKho(SKIP_KEY), kq.latest)) return;
        cacheBan = kq.latest; // sống qua remount — xem khối cache cấp module ở trên
        setBan(kq.latest);
      })
      /* IM LẶNG khi tự động — xem đầu file. */
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);

  if (ban === null || dongPhienNay) return null;

  const boQua = () => {
    ghiKho(SKIP_KEY, khoaBoQua(ban));
    cacheBan = null; // «bỏ qua bản này» xoá cả cache — remount không được vẽ lại bản đã bỏ
    setBan(null);
  };

  return (
    /* `shrink-0` vì dải là con của một cột flex có `overflow-hidden`: thiếu nó thì thân workspace
       ép dải mỏng dần cho tới khi chữ bị cắt. `px-6` khớp lề ngang của header ngay trên nó. */
    <div className="shrink-0 px-6 pb-1.5">
      <Callout
        tone="info"
        size="xs"
        icon={<Download />}
        actions={
          <>
            {ban.notes ? (
              <Button
                size="sm"
                variant="secondary"
                icon={<ExternalLink />}
                onClick={() => void openReleaseUrl(ban.notes as string).catch(() => undefined)}
              >
                {t('Release notes')}
              </Button>
            ) : null}
            <Button
              size="sm"
              variant="primary"
              title={
                t('Open the download page for {version} in your browser — the app does NOT download or install anything by itself.', { version: ban.version })
                + (ban.sha256 ? `\nSHA256: ${ban.sha256}` : '')
              }
              onClick={() => void openReleaseUrl(ban.url).catch(() => undefined)}
            >
              {t('Download')}
            </Button>
            <Button size="sm" variant="ghost" title={t('Stop reminding me about {version}. Later releases are still announced, and “Check for updates” in the Control Center still works any time.', { version: ban.version })} onClick={boQua}>
              {t('Skip this version')}
            </Button>
            <IconButton
              size="sm"
              variant="ghost"
              aria-label={t('Dismiss')}
              title={t('Dismiss')}
              onClick={() => {
                cacheDongPhien = true; // ✕ giữ lời QUA remount — «phiên này» = đời tiến trình
                setDongPhienNay(true);
              }}
            >
              <X />
            </IconButton>
          </>
        }
      >
        {t('Version {version} is out ({nhan})', { nhan: nhanBanMoi(ban), version: ban.version })}
      </Callout>
    </div>
  );
}
