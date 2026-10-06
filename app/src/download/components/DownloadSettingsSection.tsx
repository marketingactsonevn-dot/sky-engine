/**
 * MỤC «DOWNLOAD» TRONG TRUNG TÂM CẤU HÌNH — bơm qua slot `downloadSlot` (ControlCenter không biết
 * store DOWNLOAD; vỏ app bơm cụm này vào, cùng lẽ `cutSlot`).
 *
 * KHUÔN (chuẩn hoá 04/09): Engine & model (yt-dlp — workspace DUY NHẤT có engine tải
 * nóng, `EngineBlock mode='hot'` với kiểm bản mới + báo cáo sau tải ở lại màn hình) → Mặc định
 * (gợi ý clipboard · cookie trình duyệt — câu riêng tư GIỮ thường trực theo lệnh Đại ca) → Thông tin
 * kỹ thuật (đường binary, «Kiểm tra bản app mới»). Thư mục tải/chất lượng vẫn ở OptionsPanel
 * (quyết định 22/08).
 *
 * Thiết lập TỰ LƯU khi đổi (`host.initDownloadSettings`) — không có nút Lưu.
 *
 * 05/09 (Config Hub design lại, bốn tab): engine + chi tiết kỹ thuật ở tab «Engine & model», hai
 * thiết lập ở tab «Mặc định». Tab do context `hubTab` nói; không có context thì vẽ đủ như trước.
 */
import { useEffect, useState } from 'react';
import { Cookie, Link2 } from 'lucide-react';
import { Callout, PathField, HubMuc, SegmentedControl, SettingRow } from '../../components/ui';
import { ChiTietKho } from '../../components/model/ChiTietKho';
import { EngineBlock } from '../../components/EngineBlock';
import { useHienOTab } from '../../lib/hubTab';
import { useT } from '../../lib/i18n';
import type { CookieBrowser } from '../core/types';
import { useStore } from '../store/useStore';
import * as native from '../engine/native';
import { notify } from '../host';

export function DownloadSettingsSection() {
  const t = useT();
  const clipboardSuggest = useStore((s) => s.clipboardSuggest);
  const setClipboardSuggest = useStore((s) => s.setClipboardSuggest);
  /* Selector trả PRIMITIVE — §I-bis-3: Control Center mở đè lên workspace đang chạy, đọc cả
     object `settings` là mỗi nhịp tiến độ vẽ lại cả bảng. */
  const cookieBrowser = useStore((s) => s.settings.cookieBrowser);
  /* Trình duyệt mà app ĐÃ THỬ đọc cookie và trượt trong phiên này — bằng chứng từ yt-dlp. */
  const cookieUnreadable = useStore((s) => s.cookieUnreadable);
  const setSettings = useStore((s) => s.setSettings);
  const ytdlp = useStore((s) => s.ytdlp);
  const refreshYtdlp = useStore((s) => s.refreshYtdlp);
  const oEngine = useHienOTab('engine');
  const oMacDinh = useHienOTab('macdinh');

  const [updating, setUpdating] = useState(false);
  const [updatePercent, setUpdatePercent] = useState<number | null>(null);
  /* Ba mẩu trạng thái của khối Engine — `useState` cục bộ cố ý: chỉ có nghĩa lúc drawer mở. */
  const [checking, setChecking] = useState(false);
  const [checkMsg, setCheckMsg] = useState<{ text: string; found: boolean } | null>(null);
  const [report, setReport] = useState<string | null>(null);
  const [updateError, setUpdateError] = useState<string | null>(null);

  /* Hỏi lại MỖI LẦN mount (= mỗi lần mở drawer): người dùng có thể vừa cập nhật xong. */
  useEffect(() => {
    void refreshYtdlp();
  }, [refreshYtdlp]);

  /** Lượt KIỂM bản mới — không tải gì. Phiên bản yt-dlp là NGÀY nên so chuỗi là so thời gian. */
  const check = async () => {
    if (checking || updating) return;
    setChecking(true);
    setCheckMsg(null);
    setUpdateError(null);
    try {
      const latest = await native.ytdlpLatestVersion();
      const dangDung = ytdlp?.ok ? ytdlp.version : '';
      // Không thấy binary ⇒ KHÔNG kết luận «đã mới nhất»: nói bản mới nhất là bản nào và mời tải.
      const coBanMoi = dangDung === '' || latest > dangDung;
      setCheckMsg({
        found: coBanMoi,
        text: coBanMoi
          ? t('yt-dlp {version} is out — press Update yt-dlp to fetch it.', { version: latest })
          : t('You are on the latest yt-dlp ({version}).', { version: latest }),
      });
    } catch (cause) {
      setCheckMsg({ found: false, text: cause instanceof Error ? cause.message : String(cause) });
    } finally {
      setChecking(false);
    }
  };

  const update = async () => {
    if (updating) return;
    setUpdating(true);
    setUpdatePercent(null);
    setReport(null);
    setUpdateError(null);
    const unlisten = await native.onYtdlpUpdateProgress((e) => setUpdatePercent(e.percent));
    try {
      const kq = await native.updateYtdlp();
      /* BÁO CÁO Ở LẠI TRÊN MÀN HÌNH — «cần có báo cáo là đã download»; toast chỉ là phụ. */
      setReport(t('Downloaded yt-dlp {version} — {mb} MB written to {path}. It takes effect on the next download; no restart needed.', {
        version: kq.version,
        mb: (kq.bytes / 1_000_000).toFixed(1),
        path: kq.path,
      }));
      notify('info', t('yt-dlp updated to {version}.', { version: kq.version }));
      setCheckMsg(null); // kết quả kiểm cũ đã hết hạn — đừng để hai dòng mâu thuẫn cùng đứng
      await refreshYtdlp();
    } catch (cause) {
      const cau = cause instanceof Error ? cause.message : String(cause);
      setUpdateError(cau);
      notify('error', cau);
    } finally {
      unlisten();
      setUpdating(false);
      setUpdatePercent(null);
    }
  };

  return (
    <div className="flex flex-col gap-4 empty:hidden">
      {/* ── 1. Engine & model: yt-dlp (hot) — tab «Engine & model» ──────────────────────── */}
      {oEngine ? (
        <>
          {/* Nhãn mục + neo `data-hub-muc="engine"` nằm TRONG `EngineBlock` — xem chú thích ở đó. */}
          <EngineBlock
            engineName="yt-dlp"
            version={ytdlp === null ? null : ytdlp.ok ? ytdlp.version : ''}
            /* BA Ô, CÙNG KHUÔN VỚI FAST CUT (07/09 v8, lệnh Boss «Engine Overview của Retouch,
               Download, MiniMax đang không đẹp và không đồng nhất như Fast Cut»). Trước hôm nay
               khối này chỉ có ĐÚNG MỘT ô (phiên bản yt-dlp) nên dải số liệu không thành dải — nó
               là một ô lẻ nằm cạnh một khoảng trống. «Ngày phát hành» vốn là một `StatRow` dựng
               đứng trong `detail`; nó là cùng một loại sự thật với phiên bản, nên về cùng hàng. */
            phienBanPhu={t('Video downloader')}
            soLieu={[
              ytdlp?.ok ? {
                nhan: t('Released'),
                gia: ytdlp.ageDays !== null ? t('{days} day(s) ago', { days: ytdlp.ageDays }) : t('unknown'),
                tone: ytdlp.stale ? 'warn' : 'ok',
                phu: ytdlp.stale ? t('Update when convenient') : undefined,
              } : null,
              { nhan: t('Browser cookies'), gia: cookieBrowser === 'off' ? t('Off') : cookieBrowser, phu: t('For videos that need an account') },
            ]}
            detail={ytdlp?.ok && ytdlp.stale ? (
              <Callout tone="warn" size="sm">
                {t('Platforms change monthly; a yt-dlp this old will eventually stop reading YouTube. Update when convenient — downloads keep working meanwhile.')}
              </Callout>
            ) : undefined}
            mode="hot"
            checking={checking}
            checkResult={checkMsg?.text}
            checkFound={checkMsg?.found}
            onCheck={() => void check()}
            checkTitle={t('Ask the yt-dlp release page which build is newest. One request, nothing is downloaded.')}
            updating={updating}
            updatePercent={updatePercent}
            onUpdate={() => void update()}
            updateLabel={t('Update yt-dlp')}
            updateTitle={t('Fetch the newest yt-dlp into the app data folder. The bundled copy stays as a fallback — a failed update changes nothing.')}
            report={report}
            updateError={updateError}
          />
          {/* KHÔNG `restartNeeded`: cú cập nhật này không cần khởi động lại (`UpdateReport::needs_restart`). */}

          {/* CHI TIẾT KỸ THUẬT — CÙNG MỘT KHỐI VỚI BA HUB KIA (05/09 vòng 4, CH-01 + CH-02).
              HAI thứ đổi ở đây, cả hai là lệnh vòng 4:
                · đường dẫn binary từ một `<span className="break-all text-mono-sm">` tự gõ thành
                  `PathField wrap` — app có ĐÚNG MỘT cách vẽ một đường dẫn, và ba hub kia đã dùng
                  cách ấy; một cái span tự vẽ là cách thứ hai;
                · nút «Kiểm tra bản app mới» BỎ khỏi đây. Nó gọi `checkUpdate()` — ĐÚNG lệnh mà
                  hàng «Kiểm tra bản mới» ở tab Hệ thống của chính drawer này đang gọi. Hai nút
                  cùng một lượt hỏi, một nút chôn trong khối gập: đó là «lặp cùng thông tin» mà
                  CH-01 bảo dọn. Khả năng KHÔNG mất — nó ở tab Hệ thống, có tên, không phải mở
                  khối nào ra mới thấy. */}
          <ChiTietKho
            soLieu={[{ nhan: t('Engine'), gia: ytdlp?.ok ? ytdlp.version : '—', mono: true }]}
            them={ytdlp?.ok ? <PathField label="yt-dlp" path={ytdlp.path} wrap /> : null}
          />
        </>
      ) : null}

      {/* ── 2. Mặc định — tab «Mặc định» ────────────────────────────────────────────────── */}
      {oMacDinh ? (
        <>
          {/* Nhãn nhóm nói VIỆC («Thêm link»), không lặp tên tab («Mặc định») ngay dưới chính nó. */}
          <HubMuc data-hub-muc="download-links" icon={<Link2 />} title={t('Adding links')}>
          {/* KHÔNG `info` trên hàng công tắc (cả hàng là <button>; chấm «?» sẽ lồng button). Câu
              «app hỏi trước khi thêm, không tự thêm» đi vào `note` → tooltip của hàng. */}
          <SettingRow
            label={t('Suggest links from the clipboard')}
            note={t('The app asks before adding a link it finds. It never adds anything on its own.')}
            on={clipboardSuggest}
            onToggle={() => setClipboardSuggest(!clipboardSuggest)}
          />
          </HubMuc>

          {/* COOKIE TRÌNH DUYỆT (DL-09) — quyết định về QUYỀN RIÊNG TƯ, đặt một lần rồi quên, nên ở
              đây chứ không ở cột tuỳ chọn. Thang bốn ô, «Tắt» là ô đầu (xem `CookieBrowser`). */}
          {/* MỘT MỤC, KHÔNG PHẢI MỘT MỤC LỒNG TRONG MỘT MỤC (05/09 vòng 4, CH-02).
              Bản cũ dựng `SectionLabel size="xs"` bên trong một div rồi thả một `SegmentedControl`
              trần bên dưới — cấp thứ ba mà §Q10 nói thẳng là không có («trong thẻ chỉ HAI cấp:
              mục → hàng»). Nay: một `SectionLabel` cấp mục như «Thêm link» ngay trên, và thang
              bốn ô nằm trong một `Field` — đúng khuôn mà «Chế độ cắt» của Fast Cut và «Định dạng
              file» của Retouch đang dùng cho một `SegmentedControl` có nhãn. */}
          <HubMuc data-hub-muc="download-cookies" icon={<Cookie />} title={t('Browser cookies')}>
          <div className="flex flex-col gap-2">
            {/* KHÔNG bọc thêm một `Field label="Dùng cookie trình duyệt"` (thử rồi, bỏ 05/09 vòng 4):
                nhãn ấy nói lại đúng cái `SectionLabel` ngay trên nó — «lặp cùng thông tin» mà CH-01
                bảo dọn. Ở Fast Cut một `Field` có nghĩa vì mục «Cắt & timeline» chứa NHIỀU hàng nên
                mỗi hàng cần tên riêng; ở đây mục CHÍNH LÀ hàng. Tên cho trình đọc màn hình vẫn còn
                nguyên trong `aria-label` của chính thang chọn. */}
            <SegmentedControl
              fullWidth
              size="sm"
              aria-label={t('Use browser cookies')}
              value={cookieBrowser}
              onChange={(v) => setSettings({ cookieBrowser: v as CookieBrowser })}
              options={[
                { value: 'off', label: t('Off'), title: t('The app downloads public videos only') },
                /* Tên riêng của trình duyệt — không qua `t()`; giá trị là ĐỐI SỐ của yt-dlp. */
                { value: 'safari', label: 'Safari' },
                { value: 'chrome', label: 'Chrome' },
                { value: 'firefox', label: 'Firefox' },
              ]}
            />
            {/* CÂU NÀY THƯỜNG TRỰC, KHÔNG PHẢI TOOLTIP (lệnh Đại ca): người dùng đang trao chìa khoá
                tài khoản; «đọc gì · để làm gì · đi tới đâu và KHÔNG đi tới đâu» phải nhìn thấy trước khi bấm. */}
            <p className="text-caption text-ink-soft">
              {t('The app reads the login cookies of that browser so it can download videos that need an account. The cookies stay on this Mac — they are handed to yt-dlp only, and never written to the log.')}
            </p>
            {cookieUnreadable !== null && cookieUnreadable === cookieBrowser && (
              <Callout tone="warn" size="sm">
                {t('The app tried to read {browser} cookies on this Mac and could not — check that browser is installed and has been opened at least once. Downloads still run, just without cookies.', { browser: cookieUnreadable })}
              </Callout>
            )}
            {cookieBrowser === 'safari' && (
              <Callout tone="warn" size="sm">
                {t('Safari keeps its cookies in a folder macOS protects. Allow Retouch Engine in System Settings → Privacy & Security → Full Disk Access, then reopen the app.')}
              </Callout>
            )}
            {cookieBrowser === 'chrome' && (
              <Callout tone="neutral" size="sm">
                {t('Chrome encrypts its cookies, so macOS may ask for your login password once to unlock the keychain. Closing Chrome first makes the read more reliable.')}
              </Callout>
            )}
          </div>
          </HubMuc>
        </>
      ) : null}
    </div>
  );
}
