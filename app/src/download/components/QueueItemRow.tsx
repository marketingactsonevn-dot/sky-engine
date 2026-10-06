/**
 * MỘT MỤC TRONG HÀNG ĐỢI — từ vựng dòng học nguyên từ danh sách clip của `BulkRenderModal` (Cut),
 * vì đó là lời giải đã chín cho đúng bài này: mỗi dòng một `<ListRow>`, glyph trạng thái ở mép
 * trái, Ô TRAILING GIỮ MỘT CHIỀU CAO Ở MỌI TRẠNG THÁI (chip 24px là nhãn, IconButton 28px là
 * control — cặp hợp lệ theo §6 README), bar tiến độ CHỈ vẽ khi dòng đang chạy, và lý do lỗi nằm
 * NGAY TRÊN DÒNG bằng chữ `text-ink` — «không phải toast bay mất, không phải mã lỗi» (§3.6).
 *
 * `React.memo`: store vá từng phần tử và giữ nguyên tham chiếu các phần tử còn lại (`patchItem`),
 * nên 3 mục × 10 event/giây chỉ vẽ lại đúng 3 dòng — không phải cả danh sách 50 dòng.
 *
 * ĐANG PROBE THÌ DÒNG HIỆN CHÍNH URL, KHÔNG HIỆN KHUNG XƯƠNG — §I-3 («KHÔNG khung xương») áp
 * nguyên: URL là dữ liệu thật người dùng vừa dán, và nó đứng yên cho tới khi tiêu đề thật về.
 */
import React, { useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Ban,
  CheckCircle2,
  Cookie,
  Download,
  FolderOpen,
  ScrollText,
  Loader2,
  Play,
  RotateCcw,
  Scissors,
  Settings,
  X,
} from 'lucide-react';
import { Button, Chip, IconButton, ListRow, PopoverAnchor, ProgressBar } from '../../components/ui';
import { TaiLaiPopover } from './TaiLaiPopover';
import { useT } from '../../lib/i18n';
import type { QueueItem } from '../core/types';
import { SOURCE_LABELS, isGenericExtractor } from '../core/sources';
import { labelForPostStage } from '../core/stage';
import { countWarnings } from '../core/logLines';
import { formatBytes, formatClock, formatSpeed, shortenUrl } from '../core/format';
import { COOKIES_FELL_BACK, COOKIE_SETTING_ERRORS, DIR_ERRORS } from '../core/explainError';
import { useStore } from '../store/useStore';
import { notify, openHostControlCenter, openInFastCut } from '../host';
import { isVideoFile } from '../core/videoFile';
import { nhanChonCuaMuc } from '../core/nhanChon';
import * as native from '../engine/native';
import { QueueItemLog } from './QueueItemLog';

/* Nhãn chip chất lượng của dòng dùng CHUNG hàm với store và với cột dung lượng — xem
   `core/nhanChon.ts` về vì sao luật này chỉ được có một chỗ ở. */

export const QueueItemRow = React.memo(function QueueItemRow({ item }: { item: QueueItem }) {
  const t = useT();
  const selectedId = useStore((s) => s.selectedId);
  const select = useStore((s) => s.select);
  const startItem = useStore((s) => s.startItem);
  const cancelItem = useStore((s) => s.cancelItem);
  const removeItem = useStore((s) => s.removeItem);
  const waitingIds = useStore((s) => s.waitingIds);
  const globalQuality = useStore((s) => s.settings.quality);
  const globalAudio = useStore((s) => s.settings.audioFormat);
  /* Primitive, một trường một selector — §I-bis-3. Dòng này vẽ lại ~10 lần/giây khi đang tải. */
  const globalCookieBrowser = useStore((s) => s.settings.cookieBrowser);
  const [logOpen, setLogOpen] = useState(false);
  /* Hộp «Tải lại» (DL-02) — chỉ có nghĩa trên dòng `done`; state ở dòng vì mỗi dòng một hộp. */
  const [taiLaiMo, setTaiLaiMo] = useState(false);

  const selected = selectedId === item.id;
  const waiting = item.state === 'ready' && waitingIds.includes(item.id);
  const warningCount = countWarnings(item.logTail);
  const running = item.state === 'downloading' || item.state === 'merging';
  /* CHIP COOKIE (DL-09) — cùng luật đọc với chip chất lượng ngay cạnh nó: BẢN CHỤP nếu mục đã bắt
     đầu, thiết lập hiện thời nếu chưa. Nhờ vậy chip trả lời được cả hai câu hỏi người dùng thật
     sự hỏi — «mục đang chạy kia có cầm cookie của tôi không?» và «cái tôi sắp bấm Tải thì sao?».
     Chip chỉ mọc khi ĐANG BẬT: một chip «COOKIE: TẮT» trên mọi dòng của mọi lô là nhiễu, còn
     trạng thái bật thì phải nhìn thấy được mà không cần mở cài đặt. */
  const cookieBrowser = item.settings?.cookieBrowser ?? globalCookieBrowser;
  const cookieOn = cookieBrowser !== 'off';
  /* Nút «Mở cài đặt» chỉ mọc trên đúng ba câu lỗi mà cài đặt cookie chữa được — danh sách khai ở
     `core/explainError.ts` cạnh chính mấy câu ấy, không chép sang đây. */
  const cookieFixable = item.state === 'failed' && item.error !== undefined && COOKIE_SETTING_ERRORS.has(item.error);
  /* «Nút mở cài đặt» cũng phải mọc ra ở ca RƠI VỀ — mục ấy THÀNH CÔNG nên không có `item.error`
     nào để `COOKIE_SETTING_ERRORS` bắt, mà thứ cần sửa thì y hệt: một thiết lập cookie chết. */
  const cookieFellBack = item.cookieFallback !== undefined;
  /* Câu lỗi THƯ MỤC nói «pick another folder» — nút phải đứng ngay cạnh câu (17/09, P3), không bắt
     người dùng đi tìm «Change…» ở panel bên. Chọn xong là chạy lại mục ấy luôn. */
  const dirFixable = item.state === 'failed' && item.error !== undefined && DIR_ERRORS.has(item.error);
  const setSettings = useStore((s) => s.setSettings);

  const open = (path: string | undefined, reveal: boolean) => {
    if (!path) return;
    void (reveal ? native.revealInFinder(path) : native.openPath(path)).catch((cause) => {
      notify('warn', cause instanceof Error ? cause.message : String(cause));
    });
  };

  /* ── Glyph trạng thái ở mép trái — mắt rà một cột dọc là đọc được cả danh sách. Màu không bao
        giờ đứng một mình: mỗi trạng thái một HÌNH khác nhau, đúng luật chip green/red của README. */
  const icon =
    item.state === 'done' ? (
      <CheckCircle2 className="text-ok" />
    ) : item.state === 'failed' ? (
      <AlertTriangle className="text-danger" />
    ) : item.state === 'cancelled' ? (
      /* `ink-soft`, KHÔNG phải `ink-mute` — bảng màu khoá ink-mute cho «decoration and :disabled
         ONLY», mà dòng đã-huỷ vẫn là một dòng sống với hai nút bấm được. */
      <Ban className="text-ink-soft" />
    ) : item.state === 'ready' ? (
      <CheckCircle2 className="text-brand" />
    ) : (
      <Loader2 className="animate-spin text-brand" />
    );

  /**
   * NÚT LOG — MỘT ICON TRONG CỤM, KHÔNG PHẢI MỘT HÀNG RIÊNG (08/09, lệnh Boss).
   *
   * Bản cũ vẽ một `Button` có chữ («Show the raw log») trên một hàng riêng dưới tên video, nên
   * một dòng hàng đợi cao thêm 36px chỉ để chứa một thứ hầu như không ai mở. Boss: «phần này ko
   * quan trọng để hiện thành 1 hàng như vậy… chỉ cần design đơn giản thành 1 cái icon chung hàng
   * và kế nút Show In Finder, khi bấm thì hiện ra Pop-Over».
   *
   * Đứng CUỐI cụm và dùng chung cho MỌI trạng thái — thay vì chép vào bốn nhánh trạng thái ở
   * dưới. Log có ở cả `done` (cảnh báo «chỉ còn 360p»), `failed` và `cancelled`; luật DL-05 nói
   * đúng điều đó và bản cũ đã phải sửa một lần vì chỉ vẽ nút ở nhánh `failed`.
   */
  const nutLog =
    (item.logTail?.length ?? 0) > 0 ? (
      <PopoverAnchor
        placement="down"
        rong="md"
        onDismiss={() => setLogOpen(false)}
        popover={
          logOpen ? (
            /* KHÔNG bọc thêm một thẻ nữa: `PopoverAnchor` ĐÃ vẽ nền, viền, đệm và bóng. Bản đầu
               08/09 lồng một `rounded-card bg-surface p-3 shadow-raised` vào trong nó — ra hai
               lớp thẻ chồng nhau, hai bóng đổ — rồi ghim `w-[min(560px,80vw)]` chống lại bề ngang
               của vỏ nên hộp tràn khỏi mép cửa sổ. Boss chụp lại đúng cảnh ấy. Bề ngang nay khai
               bằng prop `rong` để phép lật trái/phải của vỏ đo đúng con số. */
            <>
              <span className="mb-2 block text-label-lc text-ink-soft">{t('Raw log')}</span>
              <QueueItemLog lines={item.logTail} />
            </>
          ) : null
        }
      >
        <IconButton
          variant="ghost"
          size="sm"
          aria-label={t('Show the raw log')}
          aria-expanded={logOpen}
          title={t('Show the raw log')}
          /* `stopPropagation` giữ nguyên từ bản cũ: cú bấm không được đồng thời đổi mục đang chọn. */
          onClick={(e) => {
            e.stopPropagation();
            setLogOpen((v) => !v);
          }}
        >
          <ScrollText />
        </IconButton>
      </PopoverAnchor>
    ) : null;

  /* ── Ô trailing — MỘT chiều cao ở mọi trạng thái, như cột trailing của BulkRenderModal. */
  const trailing =
    item.state === 'queued' || item.state === 'probing' ? (
      <span className="inline-flex h-control-chip items-center gap-1.5 text-label-lc text-ink-soft">
        {item.state === 'probing' ? t('Reading…') : t('In line')}
      </span>
    ) : item.state === 'ready' ? (
      <>
        <Chip tone="blue">{waiting ? t('Waiting') : t('Ready')}</Chip>
        {waiting ? (
          <IconButton
            variant="secondary"
            size="sm"
            aria-label={t('Take this item out of the download line')}
            title={t('Waiting for one of the {max} lanes — click to take it out of line', { max: 3 })}
            onClick={() => cancelItem(item.id)}
          >
            <X />
          </IconButton>
        ) : (
          <>
            <IconButton
              variant="secondary"
              size="sm"
              aria-label={t('Download this item')}
              title={t('Download just this item')}
              onClick={() => startItem(item.id)}
            >
              <Download />
            </IconButton>
            <IconButton
              variant="ghost"
              size="sm"
              aria-label={t('Remove this item from the list')}
              title={t('Remove from the list')}
              onClick={() => removeItem(item.id)}
            >
              <X />
            </IconButton>
          </>
        )}
      </>
    ) : running ? (
      <>
        <span className="inline-flex h-control-chip items-center gap-1.5 text-label-lc text-brand-ink">
          <Loader2 className="size-3.5 animate-spin" />
          {item.state === 'merging'
            ? t(labelForPostStage(item.stage))
            : item.percent !== null
              ? `${Math.round(item.percent)}%`
              : t('Downloading')}
        </span>
        <IconButton
          variant="secondary"
          size="sm"
          aria-label={t('Cancel this download')}
          title={t('Cancel — the half-written file is deleted')}
          onClick={() => cancelItem(item.id)}
        >
          <Ban />
        </IconButton>
      </>
    ) : item.state === 'done' ? (
      <>
        <Chip tone="green">{t('DONE')}</Chip>
        <IconButton
          variant="secondary"
          size="sm"
          disabled={!item.outputPath}
          aria-label={t('Open the downloaded file')}
          title={item.outputPath ?? t('The file path could not be read back — open the save folder yourself')}
          onClick={() => open(item.outputPath, false)}
        >
          <Play />
        </IconButton>
        <IconButton
          variant="secondary"
          size="sm"
          /* «Mở trong Fast Cut» (DL-08, 22/08): luồng thật của studio là tải tham khảo → cắt đoạn.
             Chỉ cho file HÌNH: Cut không nhận mp3/m4a/wav, và host.ts đã kiểm đuôi một lần nữa.
             Tooltip nói theo ĐỊNH DẠNG chứ không gọi bừa «file tiếng» (24/08): một .webm VP9 là
             file HÌNH mà Cut không nhận — bảo nó là audio là cho người dùng manh mối sai. */
          disabled={!item.outputPath || !isVideoFile(item.outputPath)}
          aria-label={t('Open in Fast Cut')}
          title={
            !item.outputPath
              ? t('The file path could not be read back — open the save folder yourself')
              : isVideoFile(item.outputPath)
                ? t('Open in Fast Cut — the file becomes the cut source')
                : t('Fast Cut cannot open this format')
          }
          onClick={(e) => {
            e.stopPropagation();
            if (item.outputPath) openInFastCut(item.outputPath);
          }}
        >
          <Scissors />
        </IconButton>
        <IconButton
          variant="secondary"
          size="sm"
          disabled={!item.outputPath}
          aria-label={t('Show the file in Finder')}
          title={item.outputPath ? t('Show in Finder') : t('The file path could not be read back — open the save folder yourself')}
          onClick={() => open(item.outputPath, true)}
        >
          <FolderOpen />
        </IconButton>
        {/* ↻ TẢI LẠI (DL-02, 10/09 — brief §4.4): cùng nhóm với mở file / Finder, mở một hộp
            dùng lại hai thang chọn + thư mục; KHÔNG tự chạy trước khi xác nhận. Hộp bung XUỐNG
            như hộp log — dòng cuối danh sách thì `PopoverAnchor` tự lật. */}
        <PopoverAnchor
          placement="down"
          rong="md"
          onDismiss={() => setTaiLaiMo(false)}
          popover={taiLaiMo ? <TaiLaiPopover item={item} onDong={() => setTaiLaiMo(false)} /> : null}
        >
          <IconButton
            variant="secondary"
            size="sm"
            aria-label={t('Re-download')}
            aria-expanded={taiLaiMo}
            title={t('Re-download with another quality or folder — the finished file stays on disk')}
            onClick={(e) => {
              e.stopPropagation();
              setTaiLaiMo((v) => !v);
            }}
          >
            <RotateCcw />
          </IconButton>
        </PopoverAnchor>
        <IconButton
          variant="ghost"
          size="sm"
          aria-label={t('Remove this item from the list')}
          title={t('Remove from the list — the file on disk stays')}
          onClick={() => removeItem(item.id)}
        >
          <X />
        </IconButton>
      </>
    ) : (
      /* failed · cancelled */
      <>
        {item.state === 'failed' ? (
          <Chip tone="red" icon={<AlertCircle />}>{t('FAILED')}</Chip>
        ) : (
          <Chip icon={<Ban />}>{t('CANCELLED')}</Chip>
        )}
        <IconButton
          variant="secondary"
          size="sm"
          aria-label={t('Try this item again')}
          title={t('Try again')}
          onClick={() => startItem(item.id)}
        >
          <RotateCcw />
        </IconButton>
        <IconButton
          variant="ghost"
          size="sm"
          aria-label={t('Remove this item from the list')}
          title={t('Remove from the list')}
          onClick={() => removeItem(item.id)}
        >
          <X />
        </IconButton>
      </>
    );

  /* ── Dòng số mono — chỉ in phần CÓ THẬT, một hàng đầy dấu «—» khó đọc hơn một hàng ngắn. */
  const monoParts: string[] = [];
  if (item.durationSec !== undefined) monoParts.push(formatClock(item.durationSec));
  if (running && item.downloadedBytes !== undefined) {
    monoParts.push(
      item.totalBytes
        ? `${formatBytes(item.downloadedBytes)} / ${formatBytes(item.totalBytes)}`
        : formatBytes(item.downloadedBytes),
    );
  } else if (item.totalBytes) {
    /* ƯỚC LƯỢNG CHỈ ĐƯỢC IN KHI NÓ ĐO CHO ĐÚNG CÁI SẮP TẢI (DL-C14). `uocNhan` vắng nghĩa là con số
       không phải ước lượng probe (mục đã chạy xong — số thật từ sự kiện tiến độ). */
    const uocHopLe =
      item.uocNhan === undefined ||
      item.uocNhan === nhanChonCuaMuc(item, { quality: globalQuality, audioFormat: globalAudio });
    if (uocHopLe) {
      /* DONE chỉ bỏ dấu «~» khi con số là CỠ THẬT (store rút `uocNhan` lúc có stat file); còn ước
         lượng probe/luồng nguồn thì «~» ở lại — mp3 V0 ≈ 1,9× luồng m4a, wav ≈ 11× (17/09). */
      const chinhXac = item.state === 'done' && item.uocNhan === undefined;
      monoParts.push(chinhXac ? formatBytes(item.totalBytes) : `~${formatBytes(item.totalBytes)}`);
    }
  }
  if (running && item.speedBytesPerSec) monoParts.push(formatSpeed(item.speedBytesPerSec));
  if (running && item.etaSec !== undefined) monoParts.push(t('{clock} left', { clock: formatClock(item.etaSec) }));

  return (
    /* Dòng là một div mang onClick — như danh sách KEEP của Cut: ListRow chỉ vẽ, và một <button>
       thật thì không lồng được cụm nút bên trong. Nhưng KHÁC Cut, chọn dòng ở đây MỞ RA một thứ
       (nhóm ĐỊNH DẠNG bên phải), nên bàn phím phải với tới: role="button" + tabIndex + Enter/Space.
       Các control con vẫn tự nhận phím của chúng (event.target khác event.currentTarget thì bỏ). */
    <div
      role="button"
      tabIndex={0}
      aria-pressed={selected}
      aria-label={item.title ?? item.url}
      className="rounded-control"
      onClick={() => select(selected ? null : item.id)}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget) return;
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          select(selected ? null : item.id);
        }
      }}
    >
      <ListRow
        interactive
        selected={selected}
        tone={item.state === 'failed' ? 'error' : 'default'}
        className="items-start"
        /* NÉN HÀNG (19/08 — lệnh Đại ca «mỗi queue đang to quá»): ảnh bìa THAY icon trạng thái ở
           đầu hàng (trạng thái vẫn đọc được ở chip chữ bên phải — DONE/FAILED không bao giờ chỉ
           là màu), còn uploader + chip nguồn + chất lượng + dãy số dồn vào MỘT dòng subtitle.
           Hàng «xong» từ bốn tầng còn hai; các tầng lỗi/log/tiến độ chỉ mọc khi có chuyện. */
        icon={
          item.thumbnailUrl ? (
            /* `object-contain`, KHÔNG `object-cover` (08/09, audit Astra §4.2).
               Khung là 16:10 ngang cố định — giữ cố định là đúng, dòng không được nhảy chiều cao
               theo tỉ lệ từng video (§I-10). Nhưng `cover` trên một khung ngang cắt mất gần hết
               một video DỌC, mà video dọc là thứ studio này tải nhiều nhất (Shorts · Reels ·
               TikTok): còn lại một lát ngang giữa hình, không nhận ra nổi clip nào với clip nào —
               đúng điều audit §4.2 đòi «thumbnail phải thực sự giúp nhận ra clip».
               Giá phải trả: thumb 16:9 nay có hai vệt nền mỏng trên/dưới trong khung 16:10. Đổi
               vài pixel nền lấy một tấm hình đọc được là đổi đúng chiều. Nền `bg-sunken` là sân,
               không phải viền. */
            <img
              src={item.thumbnailUrl}
              alt=""
              loading="lazy"
              className="h-10 w-16 shrink-0 rounded-chip bg-sunken object-contain"
              onError={(e) => {
                e.currentTarget.style.display = 'none';
              }}
            />
          ) : (
            icon
          )
        }
        title={
          item.title ?? <span className="text-mono">{shortenUrl(item.url)}</span>
        }
        /* TÊN ĐẦY ĐỦ KHI BỊ CẮT (08/09, audit §4.2). Tên video YouTube thường dài hơn cột và bị
           `truncate` — bản cũ để `tooltip` là URL, tức thứ DUY NHẤT bị giấu (cái tên) lại không
           đọc lại được ở đâu, còn thứ đã có chip nguồn nói hộ (URL) thì hiện. Nay cả hai: tên
           trước, URL dưới một dòng — `title` của DOM xuống dòng thật với `\n`. */
        tooltip={item.title ? `${item.title}\n${item.url}` : item.url}
        subtitle={
          <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            {item.uploader ? <span className="min-w-0 truncate">{item.uploader}</span> : null}
            <Chip
              size="micro"
              shape="square"
              title={item.extractorKey ?? t('Guessed from the address — the probe will confirm it')}
            >
              {SOURCE_LABELS[item.source]}
              {isGenericExtractor(item.extractorKey) ? ' · generic' : ''}
            </Chip>
            <Chip
              size="micro"
              shape="square"
              tone={item.formatId ? 'blue' : 'neutral'}
              title={
                item.settings
                  ? t('Locked when this item started — changing the level applies to items that have not begun')
                  : t('Follows the quality level on the right')
              }
            >
              {nhanChonCuaMuc(item, { quality: globalQuality, audioFormat: globalAudio })}
            </Chip>
            {cookieOn && (
              <Chip
                size="micro"
                shape="square"
                tone="amber"
                icon={<Cookie className="size-3 text-warn-ink" />}
                title={t('This item is downloaded with the login cookies of {browser} — turn it off in the Config Hub.', { browser: cookieBrowser })}
              >
                {/* Tên trình duyệt VIẾT HOA tại chỗ hiện, chứ không lưu hoa trong state: giá trị
                    lưu là đối số của yt-dlp và phải giữ chữ thường từng byte. */}
                {cookieBrowser.toUpperCase()}
              </Chip>
            )}
            {(item.settings?.subtitles ?? false) && <Chip size="micro" shape="square">{t('SUBS')}</Chip>}
            {(item.settings?.thumbnail ?? false) && <Chip size="micro" shape="square">{t('COVER IMAGE')}</Chip>}
            {warningCount > 0 && (
              /* Cảnh báo của yt-dlp — chip VÀNG có chữ, bấm mở log (cùng hàm với nút «Xem log»).
                 Không phải lỗi: file vẫn về, nhưng có thể không phải thứ người dùng tưởng. */
              <Chip
                size="micro"
                shape="square"
                tone="amber"
                icon={<AlertTriangle className="size-3 text-warn-ink" />}
                title={t('yt-dlp printed {n} warning(s) — open the log on this row to read them', { n: warningCount })}
              >
                {t('{n} WARNING(S)', { n: warningCount })}
              </Chip>
            )}
            {monoParts.length > 0 && (
              <span className="min-w-0 truncate text-mono-sm text-ink-soft">{monoParts.join(' · ')}</span>
            )}
          </span>
        }
        trailing={
          /* Nút log đứng CUỐI cụm trailing, cạnh «Hiện trong Finder» — xem docstring `nutLog`. */
          nutLog ? (
            <>
              {trailing}
              {nutLog}
            </>
          ) : (
            trailing
          )
        }
      >

        {/* FILE CỦA LƯỢT TRƯỚC (DL-02): mục đã được tải lại — thành phẩm cũ vẫn trên đĩa, đường dẫn
            ở đây kèm nút Finder để người dùng không phải lục lịch sử. Một dòng caption, không phải
            cảnh báo: đây là điều ĐÚNG. */}
        {item.lanTruoc && (
          <span className="mt-2 flex items-center gap-2 text-caption text-ink-soft">
            <span className="min-w-0 truncate" title={item.lanTruoc.outputPath}>
              {t('Kept from the last run: {file}', {
                file: `${item.lanTruoc.nhan} · ${item.lanTruoc.outputPath.split('/').pop() ?? item.lanTruoc.outputPath}`,
              })}
            </span>
            <IconButton
              variant="ghost"
              size="sm"
              aria-label={t('Show the previous file in Finder')}
              title={item.lanTruoc.outputPath}
              onClick={(e) => {
                e.stopPropagation();
                open(item.lanTruoc?.outputPath, true);
              }}
            >
              <FolderOpen />
            </IconButton>
          </span>
        )}

        {/* «Đã có sẵn, bỏ qua» — file trùng tên. `done` với một lời giải thích, KHÔNG phải lỗi. */}
        {item.skippedExisting && (
          <span className="mt-2 block text-caption text-ink-soft">
            {t('A file with this name already existed — kept as it was, nothing downloaded.')}
          </span>
        )}

        {/* ĐÃ TẢI, NHƯNG KHÔNG BẰNG COOKIE (29/08). Một DÒNG NHẮC, không phải một lỗi: glyph vàng
            chứ không đỏ, và nó sống cạnh mục ĐANG hoặc ĐÃ chạy xong bình thường. Bản 3.7 làm
            ngược hẳn — coi cookie hỏng là lỗi chết người và giết cả lượt tải; xem
            `isCookieReadFailure` ở core/explainError.ts. */}
        {cookieFellBack && (
          <span className="mt-2 flex items-start gap-2 text-body text-ink">
            <span className="inline-flex h-5 shrink-0 items-center text-warn-ink">
              <AlertTriangle className="size-4" />
            </span>
            <span className="min-w-0 break-words">
              {t(COOKIES_FELL_BACK, { browser: item.cookieFallback as string })}
            </span>
          </span>
        )}

        {/* Lý do lỗi: câu tiếng người màu MỰC, glyph đỏ mang phần cảnh báo — chữ đỏ dưới 4.5:1. */}
        {item.state === 'failed' && item.error && (
          <span className="mt-2 flex items-start gap-2 text-body text-ink">
            <span className="inline-flex h-5 shrink-0 items-center text-danger">
              <AlertCircle className="size-4" />
            </span>
            <span className="min-w-0 break-words">{t(item.error)}</span>
          </span>
        )}

        {/* NÚT ĐI KÈM CÂU LỖI — câu lỗi vừa nói «bật cookie trong cài đặt Download», và không có
            nút thì người dùng phải tự đi tìm cài đặt ấy nằm ở đâu. Đó đúng là chỗ người ta bỏ
            cuộc: lời khuyên đúng mà đường đi thì phải đoán. Nút mở thẳng Control Center, nơi
            thang bốn ô đang chờ. Dừng nổi bọt để cú bấm không đồng thời đổi mục đang chọn. */}
        {(cookieFixable || cookieFellBack) && (
          <span className="mt-2 block">
            <Button
              size="sm"
              variant="secondary"
              icon={<Settings />}
              onClick={(e) => {
                e.stopPropagation();
                openHostControlCenter();
              }}
            >
              {t('Open the Download settings')}
            </Button>
          </span>
        )}

        {dirFixable && (
          <span className="mt-2 block">
            <Button
              size="sm"
              variant="secondary"
              icon={<FolderOpen />}
              data-download-chon-thu-muc=""
              onClick={(e) => {
                e.stopPropagation();
                void native.pickDownloadDir().then((dir) => {
                  if (!dir) return;
                  setSettings({ outputDir: dir });
                  startItem(item.id);
                });
              }}
            >
              {t('Choose another folder…')}
            </Button>
          </span>
        )}

        {running && (
          <span className="mt-2 block">
            {item.percent !== null ? (
              <ProgressBar value={item.percent} size="sm" aria-label={t('Download progress')} />
            ) : (
              /* Không biết dung lượng (livestream, HLS không khai) — vệt chạy nói «đang làm việc»
                 một cách trung thực; ghim 0% là nói dối rằng app đang treo. */
              <ProgressBar indeterminate size="sm" aria-label={t('Downloading — no percentage available')} />
            )}
          </span>
        )}
      </ListRow>
    </div>
  );
});
