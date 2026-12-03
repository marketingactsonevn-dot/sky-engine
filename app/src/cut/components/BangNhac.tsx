/**
 * BẢNG «NHẠC» — cột phải khi ngữ cảnh là `nhac` (04/09 chiều): dải nhạc hoặc tiếng tách ra đang
 * chọn trên lane Audio.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO CÓ FILE NÀY — LỜI ĐẠI CA KHI THỬ BẢN DEV 04/09 (CHIỀU)
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * «Bên Fast Cut, panel Clip đã mới rồi thì các panel của layer audio, của Text, của Overlay cũng
 * phải theo; cách thanh slider ở đó đang chưa giống UI tổng app.»
 *
 * Trước hôm nay dải nhạc KHÔNG có bảng nào ở cột phải. Tắt tiếng, một `<input type="range">` trần
 * rộng 40 px và con số «80%» nằm ngay TRÊN dải nhạc của timeline — chỉ hiện khi dải đủ 210 px, và
 * là thanh trượt duy nhất của app không phải primitive `Slider`. Nay chúng DỜI lên đây, cùng
 * action store (`updateMusicTrack` / `deleteMusicTrack`); timeline chỉ còn kéo · tỉa · hai tay
 * nắm fade · vệt sọc khi câm — đúng luật «bảng chỉ chứa thứ timeline không làm được».
 *
 * KHUÔN = `BangThuocTinhClip.tsx` (mẫu Đại ca duyệt sáng nay): Card padding sm, tiêu đề = TÊN FILE
 * (danh tính), dải `DaiChiSo` vào · ra · dài, rồi BA NHÓM khối chìm `bg-sunken` có tiêu đề:
 *   1. TIẾNG      tắt tiếng (`SettingRow`) · âm lượng (`Slider`, thả mới ghi) · fade vào/ra (ô số)
 *   2. THỜI GIAN  bắt đầu trên timeline · kết thúc · cắt vào file (offset nguồn)
 *   3. TỆP        tên file · Thay nhạc · Xoá
 * `data-nhac-nhom="tieng|thoigian|tep"` là hợp đồng cho gate `check:cut:sidebar`.
 *
 * TIẾNG TÁCH RA (`laTiengTachRa`): nguồn của nó là CHÍNH file video của clip — không có «Thay nhạc»
 * (thay là biến nó thành một bed khác), và tiêu đề nói rõ nó là gì.
 *
 * Ô SỐ DÙNG `key` + `defaultValue` + ghi khi rời ô: timeline vẫn kéo được fade/tỉa trong lúc bảng
 * mở, nên số trong ô phải theo store (`key` đổi ⇒ ô dựng lại) mà không cướp ô đang gõ dở.
 *
 * File export ĐÚNG MỘT giá trị runtime (§I-bis-2 — Fast Refresh).
 */
import { useEffect, useMemo, useState } from 'react';
import { useNhipKhiHien } from '../../hooks/useNhipKhiHien';
import { NHIP_DOC_MS, SO_BED, docMauBed } from '../services/bedChanDoan';
import { AudioLines, Clock, Diamond, FileAudio, Lock, Music, Rows3, Trash2, Volume2, VolumeX } from 'lucide-react';
import {
  Button,
  Card,
  Chip,
  Field,
  IconButton,
  InfoDot,
  Input,
  SectionLabel,
  SegmentedControl,
  Select,
  SettingRow,
  Slider,
  Switch,
} from './ui';
import { DaiChiSo } from './DaiChiSo';
import { useT } from '../../lib/i18n';
import { baseName } from '../../lib/pathParts';
import { useStore } from '../store/useStore';
import { trackCua, trackKhoa } from '../core/track';
import { laTiengTachRa } from '../core/tiengTach';
import { giayClipTaiGiayNguon, rateCuaClip } from '../core/tocDo';
import { pickMedia } from '../engine';
import { doDoDaiAmThanh } from '../services/doDaiAmThanh';
import { notify } from '../host';
import { formatSecondsToTimecode } from '../services/csvService';
import { formatDuration } from '../core/timecode';
import { amLuongTai, coDuongAmLuong, mocAmLuong } from '../core/duongAmLuong';
import { dungMocHaNhac, MUC_HA_DB, timKhoangLoiTrenThuoc, type MucHaDb } from '../core/ducking';
import { formatShortcutChord } from '../shortcuts/shortcutBindings';

/** Cùng ba chuỗi với `BangThuocTinhClip.tsx` — hai file, một hình; đổi ở đây thì đổi cả bên ấy. */
const LOP_NHOM = 'flex flex-col gap-2 rounded-card bg-sunken p-3';
const LOP_TIEU_DE_NHOM = 'text-body-md text-ink';
const LOP_HANG_TREN_NEN_CHIM = 'hover:bg-surface';

/** Một dải nhạc ngắn hơn thế là một cú click, không phải một bed — không ghi độ dài nhỏ hơn. */
const DO_DAI_TOI_THIEU = 0.1;

/** Đọc một ô giây: dấu phẩy Việt cũng nhận; rỗng / không phải số ⇒ `null` (không ghi). */
function docGiay(chu: string): number | null {
  if (chu.trim() === '') return null;
  const so = Number(chu.replace(',', '.'));
  return Number.isFinite(so) ? so : null;
}

/** Số trong ô: hai chữ số lẻ là đủ cho tai, và không in «3.0000000001» của phép trừ float. */
function chuGiay(giay: number): string {
  return String(Math.round(giay * 100) / 100);
}

/**
 * Hai fade KẸP CÙNG NHAU vào độ dài dải — cùng luật `fitFadePair` của timeline: fade ra chỉ được
 * phần còn lại sau fade vào, để hai dốc không bao giờ chồng nhau (bài học hai <select> cũ: In 3 s
 * + Out 3 s trên bed 5 s ⇒ bed không bao giờ lên hết âm lượng).
 */
function kepFade(vao: number, ra: number, dai: number): { fadeInSec: number; fadeOutSec: number } {
  const fadeInSec = Math.max(0, Math.min(vao, dai));
  const fadeOutSec = Math.max(0, Math.min(ra, Math.max(0, dai - fadeInSec)));
  return { fadeInSec, fadeOutSec };
}

export function BangNhac() {
  const t = useT();

  /* Selector một trường / tham chiếu sẵn có — luật `check:selectors`. */
  const musicTracks = useStore((s) => s.musicTracks);
  const selectedMusicTrackId = useStore((s) => s.selectedMusicTrackId);
  const sources = useStore((s) => s.sources);
  /* Transport đang chạy hay đang nghỉ — chia đôi danh sách lý do, xem `docMauBed`. */
  const dangPhatTimeline = useStore((s) => s.isPlaying);
  const updateMusicTrack = useStore((s) => s.updateMusicTrack);
  const tracks = useStore((s) => s.tracks);
  const hangTieng = useMemo(() => tracks.filter((tr) => tr.kind === 'audio'), [tracks]);
  const deleteMusicTrack = useStore((s) => s.deleteMusicTrack);
  const datMoc = useStore((s) => s.datMoc);
  const xoaMoc = useStore((s) => s.xoaMoc);
  const datDuongAmLuong = useStore((s) => s.datDuongAmLuong);

  const nhac = useMemo(
    () => musicTracks.find((m) => m.id === selectedMusicTrackId) ?? null,
    [musicTracks, selectedMusicTrackId],
  );
  /* Dải này có phải TIẾNG TÁCH RA từ một clip không — cùng phép hỏi mà lane Audio dùng để xếp hàng. */
  const laTieng = useMemo(
    () => (nhac ? laTiengTachRa(nhac, sources.map((e) => ({ url: e.url, path: e.ref.path }))) : false),
    [nhac, sources],
  );

  /* Thanh âm lượng giữ BẢN NHÁP khi kéo, thả mới ghi store: ghi mỗi pixel là một bước undo mỗi pixel. */
  const [nhapAmLuong, datNhapAmLuong] = useState<number | null>(null);
  const [dangChon, datDangChon] = useState(false);
  const [mucDuck, datMucDuck] = useState<MucHaDb>(-12);
  /* Đổi dải là bỏ bản nháp: nháp ấy thuộc về dải CŨ. */
  useEffect(() => {
    datNhapAmLuong(null);
  }, [nhac?.id]);

  /* ═══ MỘT NÚM, HAI CHẾ ĐỘ — cùng luật `OverlayInspector` (HM-FC-28) ══════════════════════════════════════
     Dải CHƯA có mốc: thanh «Âm lượng» ghi `volume` tĩnh, y như trước. Dải ĐÃ có mốc: `volume` đã chết (đường
     cong THAY núm — `musicSteps`/`mocNhac`), nên thanh đọc mức TẠI ĐẦU PHÁT và ghi vào mốc tại đầu phát.
     Không có vế này thì kéo thanh là con số đổi mà tai không nghe gì khác — «nút không nên tồn tại».

     ĐẦU PHÁT ĐỌC THƯA: selector trả −1 khi đầu phát ngoài dải; trong dải thì dải tĩnh trả 0 (chỉ cần biết
     «đang ở trong»), dải có mốc trả giây làm tròn — 0,1 s khi DỪNG (kéo đầu đọc tìm chỗ đặt mốc), 1 s khi ĐANG
     PHÁT. Đo (bàn đo một lần, 300 nhịp phát 60 Hz): selector `currentTime` trần = 300 lượt vẽ lại;
     làm tròn 0,1 s = 51; làm tròn 1 s lúc phát = 6; dải tĩnh / đầu phát ngoài dải = 0 — lúc đang phát bảng
     gần như không tốn gì (không thêm việc đồng bộ vào lúc phát). Cú bấm thì đọc giây THẬT từ store
     ngay lúc bấm, không đọc số đã làm tròn. */
  const coCongNhac = nhac ? coDuongAmLuong(nhac) : false;
  const nhacBatDau = nhac?.startTime ?? 0;
  const nhacDai = nhac?.duration ?? 0;
  const dauPhatTrongDai = useStore((s) => {
    const tr = s.currentTime - nhacBatDau;
    if (!(nhacDai > 0) || tr < 0 || tr > nhacDai) return -1;
    if (!coCongNhac) return 0;
    return s.isPlaying ? Math.round(tr) : Math.round(tr * 10) / 10;
  });

  /* ═══ VÌ SAO DẢI NÀY IM — HỎI THẲNG THẺ `<audio>` (09/09) ══════════════════════════════════
     Boss mất nhiều lượt test cho một dải câm mà không đâu nói ra lý do: dữ liệu đều ổn (không
     câm, 100%, có sóng), `play()` không ném, `onError` không bắn. Năm con số duy nhất trả lời
     được câu ấy nằm trên chính thẻ media, và tới hôm nay không có đường nào cho chúng ra ngoài.
     Lấy mẫu theo nhịp của MẮT (250 ms), không theo nhịp của vòng rAF — xem `bedChanDoan.ts`.

     ĐỨNG Ở ĐÂY, TRÊN LỐI RA SỚM — §I-bis-1, và tôi đã vi phạm đúng nó một lần cách đây mấy phút:
     đặt hai hook này xuống dưới `if (!nhac) return null` là gọi hook CÓ ĐIỀU KIỆN, tức số hook
     đổi giữa hai lượt render (không chọn dải nào ⇒ 0, chọn một dải ⇒ 2) và React vỡ thứ tự hook.
     Chú thích cảnh báo nằm ngay đây từ trước; tôi đọc lướt qua nó. */
  const [mauBed, datMauBed] = useState(() => (nhac ? SO_BED.get(nhac.id) : undefined));
  const idDai = nhac?.id;
  /* NHỊP CHỈ ĐỂ VẼ ⇒ NGỦ KHI BỊ CHE (§A-13, 12/09). Đây là bộ LẤY MẪU cho ô chẩn đoán: nó
     không ghi gì vào `SO_BED`, chỉ chép ra để vẽ. Cửa sổ bị che thì ô ấy không ai nhìn, và lúc
     hiện lại `useNhipKhiHien` chạy ngay nên mẫu luôn tươi hơn bản cũ chứ không cũ hơn. */
  useEffect(() => { if (idDai) datMauBed(SO_BED.get(idDai)); }, [idDai]);
  useNhipKhiHien(() => { if (idDai) datMauBed(SO_BED.get(idDai)); }, Boolean(idDai), { msHien: NHIP_DOC_MS });

  /* MỌI HOOK ĐỨNG TRÊN lối ra sớm — §I-bis-1. */
  if (!nhac) return null;
  const khoa = trackKhoa(tracks, nhac.trackId, 'audio');

  const chanDoan = docMauBed(mauBed, dangPhatTimeline);

  const id = nhac.id;

  const tranNguon = nhac.sourceDurationSec ?? 0;
  const catVao = nhac.sourceOffsetSec ?? 0;
  /* `tranNguon`/`catVao` là giây FILE, độ dài dải là giây THƯỚC. Dải tách từ clip 2× dài tối đa
     (phần file còn lại) ÷ 2 giây thước. Bed nhạc thường rate 1 ⇒ đúng phép cũ. */
  const rateDai = rateCuaClip(nhac);
  const fadeVao = nhac.fadeInSec ?? 0;
  const fadeRa = nhac.fadeOutSec ?? 0;
  const trongDai = dauPhatTrongDai >= 0;
  /** Giây THẬT của đầu phát trong dải, đọc ngay lúc bấm (xem khối «đầu phát đọc thưa» ở trên). */
  const giayDauPhatThat = () => Math.max(0, Math.min(nhac.duration, useStore.getState().currentTime - nhac.startTime));
  const dsMoc = coCongNhac ? mocAmLuong(nhac) : [];
  const mocGan = trongDai ? dsMoc.find((d) => Math.abs(d.tSec - dauPhatTrongDai) < 0.5) : undefined;
  const amLuong =
    nhapAmLuong ??
    Math.round((coCongNhac ? amLuongTai(nhac, Math.max(0, dauPhatTrongDai)) : nhac.volume) * 100);
  const tenFile = baseName(nhac.sourcePath ?? nhac.title);

  const ghiFade = (o: 'vao' | 'ra', chu: string) => {
    const so = docGiay(chu);
    const giay = so !== null && so > 0 ? so : 0;
    const moi = o === 'vao' ? kepFade(giay, fadeRa, nhac.duration) : kepFade(fadeVao, giay, nhac.duration);
    if (moi.fadeInSec !== fadeVao || moi.fadeOutSec !== fadeRa) updateMusicTrack(id, moi);
  };

  /** Bắt đầu trên timeline — chỉ DỜI dải (cùng nhãn lịch sử «Move music»), không đụng cửa sổ nguồn. */
  const ghiBatDau = (chu: string) => {
    const so = docGiay(chu);
    if (so === null) return;
    const batDau = Math.max(0, so);
    if (batDau !== nhac.startTime) updateMusicTrack(id, { startTime: batDau });
  };

  /** Kết thúc trên timeline ⇒ độ dài = kết thúc − bắt đầu, kẹp trong phần file còn lại sau chỗ cắt. */
  const ghiKetThuc = (chu: string) => {
    const so = docGiay(chu);
    if (so === null) return;
    let dai = so - nhac.startTime;
    if (tranNguon > 0) dai = Math.min(dai, giayClipTaiGiayNguon(tranNguon - catVao, rateDai));
    /* Kết thúc trước bắt đầu là một độ dài ÂM — từ chối, không kẹp thành 0,1 s rồi im lặng. */
    if (dai < DO_DAI_TOI_THIEU) return;
    if (dai !== nhac.duration) updateMusicTrack(id, { duration: dai, ...kepFade(fadeVao, fadeRa, dai) });
  };

  /** Cắt vào file — cùng trường `sourceOffsetSec` mà tay tỉa trái của timeline ghi. */
  const ghiCatVao = (chu: string) => {
    const so = docGiay(chu);
    if (so === null) return;
    let cat = Math.max(0, so);
    if (tranNguon > 0) cat = Math.min(cat, Math.max(0, tranNguon - DO_DAI_TOI_THIEU));
    let dai = nhac.duration;
    if (tranNguon > 0) dai = Math.max(DO_DAI_TOI_THIEU, Math.min(dai, giayClipTaiGiayNguon(tranNguon - cat, rateDai)));
    if (cat !== catVao || dai !== nhac.duration) {
      updateMusicTrack(id, { sourceOffsetSec: cat, duration: dai, ...kepFade(fadeVao, fadeRa, dai) });
    }
  };

  /**
   * THAY NHẠC — cùng bộ chọn với nút «thêm nhạc» của timeline (`pickMedia('audio')`), cùng phép đo
   * độ dài. Vị trí, độ dài (kẹp theo file mới), fade giữ nguyên; cửa sổ nguồn về đầu file.
   * Blob URL cũ CỐ Ý không thu hồi: ⌘Z trả lại bed cũ, và một URL đã revoke là một bed câm.
   */
  const thayNhac = async () => {
    if (dangChon) return;
    datDangChon(true);
    try {
      const media = await pickMedia('audio');
      if (!media) return; // Huỷ hộp thoại không phải lỗi.
      const doDai = await doDoDaiAmThanh(media.url);
      const tran = doDai ?? 0;
      const dai = tran > 0 ? Math.max(DO_DAI_TOI_THIEU, Math.min(nhac.duration, tran)) : nhac.duration;
      updateMusicTrack(id, {
        title: media.name,
        audioUrl: media.url,
        sourcePath: media.path,
        sourceOffsetSec: 0,
        sourceDurationSec: tran,
        /* File mới không phải lời thoại của clip đổi tốc độ nữa ⇒ bỏ tốc độ của dải. */
        tocDo: undefined,
        duration: dai,
        ...kepFade(fadeVao, fadeRa, dai),
      });
      if (!doDai) {
        notify('warn', t('Could not read the length of {name}. Kept the old length - drag the right edge to fix it.', { name: media.name }));
      }
    } catch (e) {
      notify('error', t('Could not open the audio picker: {error}', { error: e instanceof Error ? e.message : String(e) }));
    } finally {
      datDangChon(false);
    }
  };

  const oGiay = (
    props: {
      id: string;
      giaTri: number;
      nhan: string;
      hook: string;
      min?: number;
      ghi: (chu: string) => void;
      disabled?: boolean;
    },
  ) => (
    <Input
      /* `key` theo giá trị store: timeline kéo fade/tỉa trong lúc bảng mở ⇒ ô dựng lại với số mới. */
      key={`${id}:${props.hook}:${props.giaTri}`}
      id={props.id}
      size="sm"
      mono
      type="number"
      inputMode="decimal"
      min={props.min ?? 0}
      step={0.25}
      placeholder="0"
      aria-label={props.nhan}
      disabled={props.disabled}
      defaultValue={props.giaTri > 0 || props.min !== undefined ? chuGiay(props.giaTri) : ''}
      onBlur={(e) => props.ghi(e.currentTarget.value)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur();
      }}
      {...{ [props.hook]: '' }}
    />
  );

  return (
    <Card
      padding="sm"
      className="bg-transparent shadow-none"
      /* Tiêu đề = TÊN FILE đang chọn (danh tính) — nhãn đầu cột đã in «Nhạc». */
      title={nhac.title}
      tooltip={nhac.sourcePath ?? nhac.title}
      subtitle={t('On the timeline at {time}', { time: formatSecondsToTimecode(nhac.startTime) })}
      actions={
        <>
          <Chip size="micro" tone={nhac.isMuted ? 'neutral' : 'blue'} icon={laTieng ? <AudioLines /> : <Music />}>
            {laTieng ? t('Detached audio') : t('Music')}
          </Chip>
          <InfoDot label={t('About this track')} align="end">
            {t('Mute, volume and fades of this one track, and which part of the file plays. Moving, trimming and the two fade handles stay on the timeline.')}
          </InfoDot>
        </>
      }
    >
      {/* HÀNG TIẾNG KHOÁ (R05, 24/09) — `<fieldset disabled>`: MỘT công tắc tắt MỌI ô/nút/thanh bên trong (trình
          duyệt làm hộ), thay vì rải `disabled` vào từng ô rồi sót một cái. Store đã chặn mọi bản vá trên hàng khoá;
          một ô sáng mà gõ không ăn là «nút không nên tồn tại». Lời nhắc nói vì sao và mở ở đâu. */}
      <fieldset
        disabled={khoa}
        data-nhac-fieldset=""
        data-nhac-khoa={khoa ? '1' : undefined}
        className="m-0 flex min-w-0 flex-col gap-3 border-0 p-0"
      >
        {khoa && (
          <div className="flex items-start gap-1.5 rounded-control bg-warn-tint px-2 py-1 text-caption text-warn-ink">
            <Lock className="size-3.5 shrink-0" />
            <span>{t('This track sits on a locked row. Unlock the row to edit it.')}</span>
          </div>
        )}
        {/* Hàng TRẠNG THÁI PHÁT — chỉ hiện khi dải KHÔNG ra tiếng. Im lặng khi mọi thứ tốt: một
            dòng chữ thường trực nói «đang phát» là nhiễu, còn một dòng chỉ hiện lúc có chuyện là
            thứ người dựng đọc đúng lúc cần. */}
        {!chanDoan.on && (
          <div
            data-nhac-chandoan=""
            className="flex items-start gap-1.5 rounded-control bg-warn-tint px-2 py-1 text-caption text-warn-ink"
          >
            <VolumeX className="size-3.5 shrink-0" />
            <span>
              {t('Not audible right now')} — {chanDoan.cau}
            </span>
          </div>
        )}

        <DaiChiSo
          o={[
            { nhan: t('in'), giaTri: formatSecondsToTimecode(nhac.startTime) },
            { nhan: t('out'), giaTri: formatSecondsToTimecode(nhac.startTime + nhac.duration) },
            { nhan: t('length'), giaTri: formatDuration(nhac.duration), tone: 'blue' },
          ]}
        />

        {/* ── NHÓM 0 · HÀNG — dải này nằm ở hàng nào trên thước (FC-2 mũi B6, 11/09 tối) ──────
            Không có ô này thì bảng hàng của làn TIẾNG hoàn toàn trơ: «Thêm một hàng» đẻ ra một
            hàng mà không dải nào vào được, và công tắc câm của nó không câm gì cả. Đúng một cái
            nút không nên tồn tại — nên hoặc có ô này, hoặc không có bảng hàng cho làn tiếng. */}
        {hangTieng.length > 1 && (
          <section className={LOP_NHOM} data-nhac-nhom="hang">
            <SectionLabel className={LOP_TIEU_DE_NHOM} icon={<Rows3 />}>
              {t('Row')}
            </SectionLabel>
            <Select
              size="sm"
              aria-label={t('Row')}
              data-nhac-hang
              value={trackCua(nhac, tracks, 'audio')}
              onChange={(e) => updateMusicTrack(nhac.id, { trackId: e.target.value })}
            >
              {/* Hàng ĐÍCH khoá không nhận dải (store chặn) — dòng ấy tắt và nói vì sao. */}
              {hangTieng.map((tr, i) => (
                <option key={tr.id} value={tr.id} disabled={tr.locked === true && tr.id !== trackCua(nhac, tracks, 'audio')}>
                  {tr.name || t('Audio {n}', { n: i + 1 })}
                  {tr.muted ? ` — ${t('Muted')}` : ''}
                  {tr.locked ? ` — ${t('Locked')}` : ''}
                </option>
              ))}
            </Select>
          </section>
        )}

        {/* ── NHÓM 1 · TIẾNG ──────────────────────────────────────────────────────────────── */}
        <section className={LOP_NHOM} data-nhac-nhom="tieng">
          <SectionLabel
            className={LOP_TIEU_DE_NHOM}
            icon={<Volume2 />}
            info={t('A muted track is neither previewed nor mixed into the export. Fades are measured from each end of the track.')}
          >
            {t('Audio')}
          </SectionLabel>
          <SettingRow
            label={t('Mute')}
            className={LOP_HANG_TREN_NEN_CHIM}
            control={
              <button
                type="button"
                onClick={() => updateMusicTrack(id, { isMuted: !nhac.isMuted })}
                aria-pressed={nhac.isMuted}
                aria-label={t('Mute')}
                data-nhac-mute
                className="inline-flex rounded-control"
              >
                <Switch name="" on={nhac.isMuted} />
              </button>
            }
          />
          <Slider
            label={t('Volume')}
            value={amLuong}
            min={0}
            max={100}
            step={5}
            format={(v) => `${v}%`}
            /* Dải có mốc mà đầu phát ngoài dải: không có «mốc tại đầu phát» nào để ghi — khoá, và dòng dưới nói vì sao. */
            disabled={nhac.isMuted || (coCongNhac && !trongDai)}
            data-nhac-volume
            data-nhac-volume-moc={coCongNhac ? '' : undefined}
            actions={
              <IconButton
                size="sm"
                variant="ghost"
                disabled={nhac.isMuted || !trongDai}
                aria-label={mocGan ? t('Remove keyframe') : t('Add keyframe')}
                title={mocGan ? t('Remove keyframe') : t('Add keyframe')}
                aria-pressed={!!mocGan}
                data-nhac-moc=""
                onClick={() => {
                  const tDau = giayDauPhatThat();
                  if (mocGan) xoaMoc(id, 'amLuong', mocGan.tSec);
                  else datMoc(id, 'amLuong', tDau, coCongNhac ? amLuongTai(nhac, tDau) : nhac.volume);
                }}
              >
                {mocGan ? <Diamond className="fill-current text-brand" /> : <Diamond />}
              </IconButton>
            }
            onChange={datNhapAmLuong}
            onCommit={(v) => {
              datNhapAmLuong(null);
              if (coCongNhac) {
                datMoc(id, 'amLuong', giayDauPhatThat(), v / 100);
                return;
              }
              if (v / 100 !== nhac.volume) updateMusicTrack(id, { volume: v / 100 });
            }}
          />
          {coCongNhac && (
            <p className="text-caption text-ink-soft" data-nhac-moc-ghichu="">
              {trongDai
                ? t('Volume follows {n} keyframes on the timeline. The slider sets the one at the playhead; {key}-click the waveform to add more.', { n: dsMoc.length, key: formatShortcutChord('Alt') })
                : t('Volume follows {n} keyframes on the timeline. Move the playhead into this track to change the one there.', { n: dsMoc.length })}
            </p>
          )}
          <div className="grid grid-cols-2 gap-2">
            <Field label={t('Fade in')} htmlFor={`nhac-fade-vao-${id}`}>
              {oGiay({ id: `nhac-fade-vao-${id}`, giaTri: fadeVao, nhan: t('Fade in'), hook: 'data-nhac-fade-in', ghi: (c) => ghiFade('vao', c), disabled: nhac.isMuted })}
            </Field>
            <Field label={t('Fade out')} htmlFor={`nhac-fade-ra-${id}`}>
              {oGiay({ id: `nhac-fade-ra-${id}`, giaTri: fadeRa, nhan: t('Fade out'), hook: 'data-nhac-fade-out', ghi: (c) => ghiFade('ra', c), disabled: nhac.isMuted })}
            </Field>
          </div>
          {!laTieng && (
            <div className="flex flex-col gap-2 border-t border-hairline pt-2" data-nhac-duck-khoi="">
              <div className="flex items-center justify-between gap-2">
                <span className="text-caption text-ink-soft">{t('Auto-duck under speech')}</span>
                <InfoDot label={t('Auto-duck under speech')} align="end">
                  {t('Generates smooth volume keyframes whenever subtitles, speech regions or detached dialogue overlap this track. You can drag or clear the keyframes afterwards.')}
                </InfoDot>
              </div>
              <div className="flex items-center gap-1.5">
                <SegmentedControl
                  size="sm"
                  className="flex-1 text-caption [&>button]:px-1.5"
                  aria-label={t('Duck depth')}
                  value={String(mucDuck)}
                  onChange={(v) => datMucDuck(Number(v) as MucHaDb)}
                  options={MUC_HA_DB.map((db) => ({
                    value: String(db),
                    label: `${db} dB`,
                    disabled: nhac.isMuted,
                  }))}
                />
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={nhac.isMuted || nhac.volume <= 0}
                  data-nhac-duck=""
                  onClick={() => {
                    /* Đọc snapshot store ngay lúc bấm — không đăng ký `segments` để tránh vẽ lại khi phát. */
                    const st = useStore.getState();
                    const khoang = timKhoangLoiTrenThuoc({
                      segments: st.segments,
                      musicTracks: st.musicTracks,
                      sources: st.sources.map((e) => ({ url: e.url, path: e.ref.path })),
                      truDaiId: id,
                    });
                    const kq = dungMocHaNhac(nhac, khoang, { mucHaDb: mucDuck });
                    if (!kq) {
                      notify('info', t('No speech, subtitles or detached dialogue overlap this music track yet.'));
                      return;
                    }
                    datDuongAmLuong(id, kq.moc, 'Auto-duck music');
                    notify('info', t('Ducked music across {n} speech section(s) ({db} dB).', { n: kq.soKhoang, db: mucDuck }));
                  }}
                >
                  {t('Apply')}
                </Button>
              </div>
              {coCongNhac && (
                <Button
                  size="sm"
                  variant="ghost"
                  className="self-start"
                  disabled={nhac.isMuted}
                  data-nhac-bo-moc=""
                  onClick={() => datDuongAmLuong(id, null, 'Clear volume curve')}
                >
                  {t('Clear keyframes')}
                </Button>
              )}
            </div>
          )}
        </section>

        {/* ── NHÓM 2 · THỜI GIAN ──────────────────────────────────────────────────────────── */}
        <section className={LOP_NHOM} data-nhac-nhom="thoigian">
          <SectionLabel
            className={LOP_TIEU_DE_NHOM}
            icon={<Clock />}
            info={t('Start and end are seconds on the project timeline. Skip is how far into the audio file playback begins - the same thing as trimming the left edge on the timeline.')}
          >
            {t('Timing')}
          </SectionLabel>
          <div className="grid grid-cols-2 gap-2">
            <Field label={t('Start (s)')} htmlFor={`nhac-bat-dau-${id}`}>
              {oGiay({ id: `nhac-bat-dau-${id}`, giaTri: nhac.startTime, nhan: t('Start (s)'), hook: 'data-nhac-start', min: 0, ghi: ghiBatDau })}
            </Field>
            <Field label={t('End (s)')} htmlFor={`nhac-ket-thuc-${id}`}>
              {oGiay({ id: `nhac-ket-thuc-${id}`, giaTri: nhac.startTime + nhac.duration, nhan: t('End (s)'), hook: 'data-nhac-end', min: 0, ghi: ghiKetThuc })}
            </Field>
          </div>
          <Field
            label={t('Skip into file (s)')}
            htmlFor={`nhac-cat-${id}`}
            hint={tranNguon > 0 ? t('The file is {length} long.', { length: formatDuration(tranNguon) }) : undefined}
          >
            {oGiay({ id: `nhac-cat-${id}`, giaTri: catVao, nhan: t('Skip into file (s)'), hook: 'data-nhac-offset', min: 0, ghi: ghiCatVao })}
          </Field>
        </section>

        {/* ── NHÓM 3 · TỆP ────────────────────────────────────────────────────────────────── */}
        <section className={LOP_NHOM} data-nhac-nhom="tep">
          <SectionLabel className={LOP_TIEU_DE_NHOM} icon={<FileAudio />}>
            {t('File')}
          </SectionLabel>
          <p className="min-w-0 truncate text-body text-ink" title={nhac.sourcePath ?? nhac.title}>
            {tenFile}
          </p>
          {laTieng ? (
            <p className="text-caption text-ink-soft">
              {t('The original sound of this clip, moved down here. The clip itself is muted.')}
            </p>
          ) : null}
          <div className="flex flex-wrap items-center gap-2">
            {!laTieng ? (
              <Button
                size="sm"
                variant="secondary"
                icon={<Music />}
                disabled={dangChon}
                data-nhac-thay
                title={t('Pick another audio file. Position, length and fades are kept; playback starts from the top of the new file.')}
                onClick={() => void thayNhac()}
              >
                {dangChon ? t('Opening…') : t('Replace music')}
              </Button>
            ) : null}
            <Button
              size="sm"
              variant="ghost"
              icon={<Trash2 />}
              className="ml-auto text-danger hover:bg-danger-tint hover:text-danger"
              data-nhac-xoa
              title={t('Delete this track')}
              onClick={() => deleteMusicTrack(id)}
            >
              {t('Delete')}
            </Button>
          </div>
        </section>
      </fieldset>
    </Card>
  );
}
