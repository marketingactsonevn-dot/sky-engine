/**
 * HỘP «ẢNH → CLIP» (HM-AI-05) — thả ảnh vào Fast Cut thì app HỎI trước khi dựng.
 *
 * Vì sao hỏi chứ không tự làm: một ảnh thành một MP4 nằm trên đĩa (thư mục dữ liệu app) và một
 * nguồn mới trên timeline — thứ người dựng phải thấy khung/độ dài/nền TRƯỚC, không phải gỡ sau.
 * Cửa vào là vùng thả `cut-source` sẵn có (CutWorkspace tách ảnh khỏi video ở đó); cửa ra là
 * `napNguon` = `loadDroppedPath` của cùng vùng thả — không đường nạp thứ hai.
 *
 * Vỏ `DialogShell` cỡ `md` (khuôn §H LUAT-GIAO-DIEN): ba hàng chọn, một dòng khổ ra, và tiến độ khi
 * đang dựng. Trong lúc dựng, cả ba cửa đóng khoá (`closeDisabled`) và nút Huỷ đổi nghĩa thành «dừng
 * sau ảnh này» + huỷ lượt ffmpeg đang chạy.
 *
 * RECAP THEO NHẠC (HM-AI-06) — cùng hộp, hàng «Cách dựng» đầu hộp (chỉ khi thả ≥ 2 ảnh): «Từng
 * clip» (mặc định — y như bản trước) hoặc «Recap theo nhạc»: chọn bài (mỗi lần một bài, quyết định 21),
 * app dò nhịp (`/nhip` sẵn có), xếp ảnh theo giờ chụp, rải lên nhịp và hạ thành MỘT nhóm gộp + dải nhạc
 * trong MỘT bước hoàn tác (`services/recap.ts`). Không đụng máy phát.
 */
import { useMemo, useRef, useState } from 'react';
import { AudioLines, Images, Music } from 'lucide-react';
import { getLang, translate, useT } from '../../lib/i18n';
import { Button, Callout, Chip, DialogShell, Field, Input, ListRow, ProgressBar, SegmentedControl, Select, Toolbar } from './ui';
import { useStore } from '../store/useStore';
import { notify } from '../host';
import { cancelNativeTask, pickMedia } from '../engine';
import {
  GIAY_CLIP_ANH,
  GIAY_CLIP_ANH_MAC_DINH,
  khoMacDinh,
  khungClipAnh,
  type KhoClipAnh,
} from '../core/clipAnh';
import type { KieuNen } from '../engine/nenMo';
import { ghimCatChinhXac, taoClipAnh } from '../services/anhThanhClip';
import type { KieuKenBurnsChon } from '../core/kenBurns';
import { apKenBurnsChoNguon } from '../services/kenBurns';
import { luoiNhipDeu, TIN_CAY_NHIP_DEU, type PhanTichNhac } from '../core/nhip';
import { kepKhoangNhac, keHoachRecap, luoiRecap, type ChuyenDongRecap, type KhoangNhac, type NhipMoiAnh, type ThuTuRecap } from '../core/recap';
import { doNhipTuFile, type KetQuaNhip } from '../services/nhipService';
import { docThamSoHighlight } from '../services/highlightSettings';
import { dungRecap, type BuocRecap } from '../services/recap';

/** Chuyển động cho cả lô (HM-AI-07): không, một kiểu Ken Burns cho mọi ảnh, hoặc xen kẽ. */
type ChuyenDongLo = 'khong' | KieuKenBurnsChon;

/** Hai cách dựng của hộp (HM-AI-06): mỗi ảnh một clip-nguồn, hay một recap rải theo nhịp nhạc. */
type CachDung = 'clip' | 'recap';

/** Bài nhạc của lượt recap — chỉ sống trong hộp (quyết định 21: nhạc chọn mỗi lần). */
interface NhacDaChon {
  ten: string;
  url: string;
  path?: string;
}

/** Tên bước recap cho dòng tiến độ — khoá i18n tiếng Anh. */
const TEN_BUOC: Record<BuocRecap, string> = {
  chuanHoa: 'Reading photos',
  dungKhe: 'Building the photo video',
  noiMaster: 'Joining',
  doMat: 'Finding faces',
  haXuong: 'Laying clips on the timeline',
};

/** Một câu cho mỗi kiểu thất bại của lượt dò nhịp — CÙNG khoá với dải Highlight (không câu thứ hai). */
function lyDoNhip(kq: Extract<KetQuaNhip, { ok: false }>): { khoa: string; params?: Record<string, string> } {
  switch (kq.lyDo) {
    case 'khongDocDuoc': return { khoa: 'Could not read that audio file. Has it been moved or renamed?' };
    case 'khongGiaiMaDuoc': return { khoa: 'This build could not decode that audio format. Try an MP3, M4A or WAV.' };
    case 'quaDai': return { khoa: 'That track is longer than 10 minutes. Trim it, or pick a shorter one.' };
    case 'khongGoiDuoc': return { khoa: 'The engine is not answering, so beats cannot be detected. Fast Cut still works.' };
    case 'khongCoCo': return { khoa: 'This engine build has no beat detection. Update the engine to use it.' };
    default: return { khoa: 'Beat detection failed: {error}', params: { error: kq.chiTiet ?? '?' } };
  }
}

function tenFile(duong: string): string {
  return duong.split(/[\\/]/).pop() ?? duong;
}

export function HopClipAnh({
  anh,
  onDong,
  napNguon,
}: {
  /** Đường dẫn các ảnh vừa thả, đúng thứ tự thả. */
  anh: string[];
  onDong: () => void;
  /** Cửa nạp nguồn SẴN CÓ (`loadDroppedPath`). */
  napNguon: (duong: string, opts?: { quiet?: boolean }) => Promise<void>;
}) {
  const t = useT();
  const framing = useStore((s) => s.previewFraming);
  /* Video đầu tiên có probe — thước khổ/fps cho clip ảnh. Đọc MỘT lần lúc mở (không subscribe
     theo từng lần store đổi): hộp này sống vài giây, và chọn khung giữa chừng không nên nhảy. */
  const [videoDau] = useState(() => {
    const v = useStore.getState().sources.find((s) => s.probe?.video?.width)?.probe?.video;
    return v?.width && v.height ? { width: v.width, height: v.height, fps: v.fps } : null;
  });
  const [kho, setKho] = useState<KhoClipAnh>(() => khoMacDinh(framing, videoDau !== null));
  const [giay, setGiay] = useState(GIAY_CLIP_ANH_MAC_DINH);
  const [nen, setNen] = useState<KieuNen>('mo');
  /* Mặc định KHÔNG — cú thả ảnh ra đúng thứ bản trước ra; Ken Burns là lựa chọn một chạm ngay đây. */
  const [chuyenDong, setChuyenDong] = useState<ChuyenDongLo>('khong');
  const [dangDung, setDangDung] = useState<{ thu: number; ten: string } | null>(null);
  const dung = useRef<{ taskId: string | null; huy: boolean }>({ taskId: null, huy: false });

  /* RECAP (HM-AI-06). Mặc định «Từng clip» — cú thả ảnh ra đúng thứ bản trước ra. */
  const choRecap = anh.length >= 2;
  const [cach, setCach] = useState<CachDung>('clip');
  const [nhac, setNhac] = useState<NhacDaChon | null>(null);
  const [phanTich, setPhanTich] = useState<PhanTichNhac | null>(null);
  const [nhipTay, setNhipTay] = useState(false);
  const [dangDoNhip, setDangDoNhip] = useState(false);
  const [loiNhac, setLoiNhac] = useState<string | null>(null);
  const [theo, setTheo] = useState<ThuTuRecap>('gioChup');
  const [nhipMoiAnh, setNhipMoiAnh] = useState<NhipMoiAnh>('tuDong');
  const [chuyenDongRecap, setChuyenDongRecap] = useState<ChuyenDongRecap>('xenKe');
  const [tienDo, setTienDo] = useState<{ phanTram: number; buoc: BuocRecap; ten?: string } | null>(null);
  /* Đoạn nhạc (Nhạc vào → Nhạc ra, giây trong file) — cùng hợp đồng nháp/chốt của dải Highlight: gõ tự do, chốt
     khi rời ô; `null` = cả bài. */
  const [khoang, setKhoang] = useState<KhoangNhac | null>(null);
  const [vaoNhap, setVaoNhap] = useState('0');
  const [raNhap, setRaNhap] = useState('0');
  const [loiKhoang, setLoiKhoang] = useState<string | null>(null);
  const recap = cach === 'recap';
  const dangChay = dangDung !== null || tienDo !== null;

  const khung = useMemo(() => khungClipAnh(kho, videoDau), [kho, videoDau]);

  /* Xem trước kế hoạch — CÙNG hàm lượt dựng sẽ gọi (số trên hộp không được nói một đằng, dựng một nẻo).
     Tính theo số ảnh THẢ; ảnh engine đọc không nổi lúc dựng thì recap ngắn đi và tổng kết nói ra. */
  const keXem = useMemo(() => {
    if (!phanTich) return null;
    const { luoi, b0 } = luoiRecap(phanTich, khoang);
    return keHoachRecap(luoi, b0, anh.length, nhipMoiAnh, khung.fps);
  }, [phanTich, khoang, anh.length, nhipMoiAnh, khung.fps]);

  const giayHien = (x: number) => String(Number(x.toFixed(2))).replace('.', getLang() === 'vi' ? ',' : '.');
  const docGiay = (chu: string): number | null => {
    const v = Number(chu.trim().replace(',', '.'));
    return chu.trim() !== '' && Number.isFinite(v) ? v : null;
  };
  /** Chốt đoạn nhạc khi rời ô: hai số hợp lệ, vào < ra trong bài; sai ⇒ một câu, không đổi đoạn đang dùng. */
  const chotKhoang = () => {
    if (!phanTich) return;
    const T = phanTich.thoiLuong;
    const vao = docGiay(vaoNhap);
    const ra = docGiay(raNhap);
    if (vao === null || ra === null) {
      setLoiKhoang(t('Type a valid number for both Music In and Out.'));
      return;
    }
    if (vao < 0 || ra > T + 1e-6 || vao >= ra) {
      setLoiKhoang(t('Music In must be smaller than Out, inside the {seconds}s track.', { seconds: giayHien(T) }));
      return;
    }
    setLoiKhoang(null);
    const k = kepKhoangNhac({ vao, ra }, T);
    setKhoang(k.vao === 0 && Math.abs(k.ra - T) < 1e-6 ? null : k);
  };

  const chonNhac = async () => {
    const media = await pickMedia('audio').catch(() => null);
    if (!media) return;                        // huỷ hộp chọn file không phải lỗi
    const chon: NhacDaChon = { ten: media.name, url: media.url, path: media.path };
    setNhac(chon);
    setPhanTich(null);
    setNhipTay(false);
    setLoiNhac(null);
    setKhoang(null);
    setLoiKhoang(null);
    setDangDoNhip(true);
    const { ket, thoiLuong } = await doNhipTuFile(chon.path, chon.url);
    setDangDoNhip(false);
    setVaoNhap('0');
    setRaNhap(giayHien(thoiLuong));
    if (ket.ok && ket.phanTich.nhip.length >= 4) {
      setPhanTich(ket.phanTich);
      return;
    }
    /* Máy không dò được: BPM gõ tay ở Config Hub (tham số highlight — một bộ số cho cả hai công cụ) là
       lưới hợp lệ DUY NHẤT còn lại (`luoiNhipDeu`, cùng đường lùi của dải Highlight). */
    const ts = docThamSoHighlight();
    if (ts.bpmTay > 0 && thoiLuong > 0) {
      const nhip = luoiNhipDeu(ts.bpmTay, ts.phaTay, thoiLuong);
      setPhanTich({ bpm: ts.bpmTay, tinCay: 0, nhip, nhipManh: nhip.filter((_, i) => i % 4 === 0), thoiLuong });
      setNhipTay(true);
      return;
    }
    if (ket.ok) {
      setLoiNhac(translate(getLang(), 'No steady beat was found in this track. Type a BPM by hand in the Config Hub to build anyway.'));
      return;
    }
    // Lý do dò hỏng + lối ra duy nhất còn lại (BPM gõ tay) — nút Dựng tắt mà không nói cách mở là nút câm.
    const ly = lyDoNhip(ket);
    setLoiNhac(`${translate(getLang(), ly.khoa, ly.params)} ${translate(getLang(), 'Or type a BPM in the Config Hub to build without beat detection.')}`);
  };

  const batDauRecap = async () => {
    if (!nhac || !phanTich) return;
    dung.current = { taskId: null, huy: false };
    setTienDo({ phanTram: 0, buoc: 'chuanHoa' });
    const kq = await dungRecap({
      anh, nhac: { ...nhac, phanTich, khoang }, theo, nhipMoiAnh, khung, nen, chuyenDong: chuyenDongRecap,
      taskId: `recap-${Date.now()}`,
      daHuy: () => dung.current.huy,
      onTaskId: (id) => { dung.current.taskId = id; },
      onTienDo: (phanTram, buoc, ten) => setTienDo({ phanTram, buoc, ten }),
    });
    setTienDo(null);
    if (!kq.ok) {
      if (kq.loi !== 'Cancelled') notify('error', translate(getLang(), kq.loi, kq.params as Record<string, string> | undefined));
      if (kq.loi === 'Cancelled') onDong();
      return;
    }
    // Tổng kết Ở CUỐI (khuôn Pixelle): ảnh lỗi · ảnh không vừa bài · ảnh không giờ chụp — mỗi thứ một câu.
    for (const l of kq.anhLoi) notify('warn', translate(getLang(), l.loi, l.params as Record<string, string> | undefined));
    if (kq.boQua > 0) {
      notify('warn', translate(getLang(), '{n} photo(s) did not fit the track and were left out. Pick a longer track, or fewer beats per photo.', { n: kq.boQua }));
    }
    notify('info', translate(getLang(), '{n} photos laid on the beat - {s} s in one file with the music. Press UNDO once to take it back.', {
      n: kq.soAnh, s: kq.doDai.toFixed(1),
    }));
    onDong();
  };

  const luaChonKho = useMemo(
    () => [
      ...(videoDau
        ? [{ value: 'nguon' as const, label: t('Video 1'), title: `${videoDau.width}×${videoDau.height}` }]
        : []),
      { value: '9:16' as const, label: '9:16' },
      { value: '16:9' as const, label: '16:9' },
      { value: '1:1' as const, label: '1:1' },
      { value: '4:5' as const, label: '4:5' },
    ],
    [videoDau, t],
  );

  const batDau = async () => {
    dung.current = { taskId: null, huy: false };
    const nhieu = anh.length > 1;
    let xong = 0;
    for (let i = 0; i < anh.length; i++) {
      if (dung.current.huy) break;
      const duongAnh = anh[i];
      setDangDung({ thu: i + 1, ten: tenFile(duongAnh) });
      const taskId = `clip-anh-${Date.now()}-${i}`;
      dung.current.taskId = taskId;
      const kq = await taoClipAnh({ anh: duongAnh, khung, giay, nen, taskId });
      dung.current.taskId = null;
      if (!kq.ok) {
        if (kq.loi === 'Cancelled') break;
        notify('error', translate(getLang(), kq.loi, kq.params));
        // Lỗi của cả máy ⇒ ảnh sau cũng hỏng y hệt: MỘT câu, dừng lô. Lỗi của riêng ảnh ⇒ đi tiếp.
        if (kq.caLo) break;
        continue;
      }
      await napNguon(kq.duong, { quiet: nhieu });
      ghimCatChinhXac(kq.duong);
      // Ken Burns ghi mốc lên clip VỪA nạp (thứ tự ảnh ⇒ hướng xen kẽ); dò mặt trên khung của chính MP4.
      if (chuyenDong !== 'khong') await apKenBurnsChoNguon(kq.duong, { chon: chuyenDong, thu: xong, bienDo: 'vua' });
      xong += 1;
    }
    setDangDung(null);
    if (xong > 0) {
      notify('info', translate(getLang(), '{n} photo clip(s) added to the sources.', { n: xong }));
    }
    onDong();
  };

  const huy = () => {
    if (!dangChay) return onDong();
    dung.current.huy = true;
    if (dung.current.taskId) void cancelNativeTask(dung.current.taskId).catch(() => {});
  };

  const khoaDung = dangChay;
  const tomTatRecap = keXem
    ? t('{n} photos · {k} beats each · {s} s', {
        n: keXem.nhipMoiAnh.length,
        k: Math.min(...keXem.nhipMoiAnh) === Math.max(...keXem.nhipMoiAnh)
          ? String(keXem.nhipMoiAnh[0])
          : `${Math.min(...keXem.nhipMoiAnh)}–${Math.max(...keXem.nhipMoiAnh)}`,
        s: (keXem.bien.at(-1) ?? 0).toFixed(1).replace('.', getLang() === 'vi' ? ',' : '.'),
      })
    : null;

  return (
    <DialogShell
      width="md"
      title={recap ? t('Photo recap to music') : t('Turn photos into clips')}
      subtitle={t('{n} photo(s)', { n: anh.length })}
      onClose={huy}
      closeLabel={t('Close')}
      closeDisabled={khoaDung}
      footer={
        <Toolbar grow>
          <span className="min-w-0 truncate text-caption text-ink-soft" data-recap-tomtat={recap ? '' : undefined}>
            {recap && tomTatRecap ? `${tomTatRecap} · ${khung.width}×${khung.height}` : `${khung.width}×${khung.height} · ${Number(khung.fps.toFixed(2))} fps`}
          </span>
          <Toolbar className="shrink-0">
            <Button variant="secondary" onClick={huy}>
              {khoaDung ? t('Stop') : t('Cancel')}
            </Button>
            {recap ? (
              <Button
                variant="primary"
                icon={<AudioLines />}
                disabled={khoaDung || !keXem || loiKhoang !== null}
                title={!nhac ? t('Pick a track first.') : !keXem ? t('The track is too short for even one photo on two beats. Pick a longer track.') : undefined}
                onClick={() => void batDauRecap()}
              >
                {t('Build recap')}
              </Button>
            ) : (
              <Button
                variant="primary"
                icon={<Images />}
                disabled={khoaDung}
                onClick={() => void batDau()}
              >
                {t('Make {n} clip(s)', { n: anh.length })}
              </Button>
            )}
          </Toolbar>
        </Toolbar>
      }
    >
      {choRecap && (
        <Field label={t('Build as')} info={t('One clip per photo adds each photo to the sources. A recap lays all the photos on the beats of one track, as one merged clip with the music attached - edit it on the timeline like any clip.')}>
          <SegmentedControl<CachDung>
            options={[
              { value: 'clip', label: t('One clip per photo'), disabled: khoaDung },
              { value: 'recap', label: t('Recap to music'), disabled: khoaDung },
            ]}
            value={cach}
            onChange={setCach}
            fullWidth
          />
        </Field>
      )}
      <p className="text-caption text-ink-soft">
        {recap
          ? t('The photos become one video cut on the beat of the track. The photo files and the track are not changed.')
          : t('Each photo becomes a short video in this frame and joins the sources like any other video. The photo file itself is not changed.')}
      </p>
      {recap && (
        <section className="flex flex-col gap-2" aria-label={t('Music')} data-recap-nhac>
          <ListRow
            icon={<Music />}
            title={nhac ? nhac.ten : t('No track yet')}
            subtitle={
              dangDoNhip
                ? t('Finding the beat…')
                : phanTich
                  ? nhipTay
                    ? t('BPM typed in the Config Hub: {bpm}', { bpm: Math.round(phanTich.bpm) })
                    : t('{n} beats · track {s} s', {
                        n: phanTich.nhip.length,
                        s: phanTich.thoiLuong.toFixed(1).replace('.', getLang() === 'vi' ? ',' : '.'),
                      })
                  : t('Each recap uses the track you pick now.')
            }
            trailing={
              <div className="flex items-center gap-2">
                {phanTich && !nhipTay && (
                  /* Cùng chip của dải Highlight: BPM · % tin cậy, ngưỡng màu `TIN_CAY_NHIP_DEU` (một con số). */
                  <Chip size="micro" tone={phanTich.tinCay >= TIN_CAY_NHIP_DEU ? 'blue' : 'amber'}>
                    {`${phanTich.bpm.toFixed(1)} BPM · ${Math.round(phanTich.tinCay * 100)}%`}
                  </Chip>
                )}
                <Button size="sm" variant="secondary" disabled={khoaDung || dangDoNhip} onClick={() => void chonNhac()}>
                  {nhac ? t('Change…') : t('Pick a track…')}
                </Button>
              </div>
            }
          />
          {phanTich && (
            <div className="grid grid-cols-2 gap-3" data-recap-khoang>
              <Field label={t('Music In')} htmlFor="recap-nhac-vao" info={t('Use only part of the track: the recap starts at Music In and ends by Music Out. Cuts still land on the beats found in that part.')}>
                <Input
                  id="recap-nhac-vao"
                  size="sm"
                  mono
                  inputMode="decimal"
                  value={vaoNhap}
                  disabled={khoaDung}
                  invalid={loiKhoang !== null}
                  onChange={(e) => setVaoNhap(e.target.value)}
                  onBlur={chotKhoang}
                  onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
                />
              </Field>
              <Field label={t('Music Out')} htmlFor="recap-nhac-ra">
                <Input
                  id="recap-nhac-ra"
                  size="sm"
                  mono
                  inputMode="decimal"
                  value={raNhap}
                  disabled={khoaDung}
                  invalid={loiKhoang !== null}
                  onChange={(e) => setRaNhap(e.target.value)}
                  onBlur={chotKhoang}
                  onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
                />
              </Field>
            </div>
          )}
          {loiKhoang && <Callout tone="warn">{loiKhoang}</Callout>}
          {loiNhac && <Callout tone="warn">{loiNhac}</Callout>}
          {phanTich && !nhipTay && phanTich.tinCay < TIN_CAY_NHIP_DEU && (
            <Callout tone="warn">
              {t('This track has a loose beat (rubato or tempo changes), so some cuts may sit off the beat. Fix them on the timeline, or type a BPM in the Config Hub.')}
            </Callout>
          )}
          {keXem && keXem.boQua > 0 && (
            <Callout tone="warn">
              {t('{n} photo(s) will not fit this track and will be left out. Pick a longer track, or fewer beats per photo.', { n: keXem.boQua })}
            </Callout>
          )}
        </section>
      )}
      {recap && (
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('Order')} info={t('Capture time sorts by the time in each photo (EXIF). A photo without one stays right after the photo before it. Picked order keeps the order you dropped them in.')}>
            <SegmentedControl<ThuTuRecap>
              options={[
                { value: 'gioChup', label: t('Capture time'), disabled: khoaDung },
                { value: 'thuTuChon', label: t('As picked'), disabled: khoaDung },
              ]}
              value={theo}
              onChange={setTheo}
              fullWidth
            />
          </Field>
          <Field label={t('Beats per photo')} info={t('Auto spreads the photos over the whole track in pairs of beats (2 to 8 each). A fixed number gives every photo the same beats; photos past the end of the track are left out.')}>
            <SegmentedControl<string>
              options={[
                { value: 'tuDong', label: t('Auto'), disabled: khoaDung },
                { value: '2', label: '2', disabled: khoaDung },
                { value: '4', label: '4', disabled: khoaDung },
                { value: '8', label: '8', disabled: khoaDung },
              ]}
              value={String(nhipMoiAnh)}
              onChange={(v) => setNhipMoiAnh(v === 'tuDong' ? 'tuDong' : (Number(v) as NhipMoiAnh))}
              fullWidth
            />
          </Field>
        </div>
      )}
      <Field label={t('Frame')} info={t('Video 1 uses the size of the first video in the project. The four ratios use its short edge (up to 2160), or 1080 when there is no video yet.')}>
        <SegmentedControl<KhoClipAnh>
          options={luaChonKho.map((o) => ({ ...o, disabled: khoaDung }))}
          value={kho}
          onChange={setKho}
          fullWidth
        />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        {recap ? (
          <Field label={t('Motion')} info={t('Alternate cycles push in, pan, pull out and pan back, aimed at the faces in each photo. Change any clip afterwards under Transform.')}>
            <SegmentedControl<ChuyenDongRecap>
              options={[
                { value: 'khong', label: t('None'), disabled: khoaDung },
                { value: 'xenKe', label: t('Alternate'), disabled: khoaDung },
              ]}
              value={chuyenDongRecap}
              onChange={setChuyenDongRecap}
              fullWidth
            />
          </Field>
        ) : (
          <Field label={t('Length')} htmlFor="clip-anh-giay">
            <Select
              id="clip-anh-giay"
              value={String(giay)}
              disabled={khoaDung}
              onChange={(e) => setGiay(Number(e.target.value))}
            >
              {GIAY_CLIP_ANH.map((g) => (
                <option key={g} value={String(g)}>
                  {t('{n} s', { n: g })}
                </option>
              ))}
            </Select>
          </Field>
        )}
        <Field label={t('Background')} info={t('Blurred fill uses the same photo, zoomed to cover the frame, blurred and darkened slightly. Black bars leave the empty part black.')}>
          <SegmentedControl<KieuNen>
            options={[
              { value: 'mo', label: t('Blurred'), disabled: khoaDung },
              { value: 'den', label: t('Black bars'), disabled: khoaDung },
            ]}
            value={nen}
            onChange={setNen}
            fullWidth
          />
        </Field>
      </div>
      {!recap && (
        <Field label={t('Motion')} info={t('Adds a slow Ken Burns move to every clip, aimed at the faces in the photo. Alternate cycles push in, pan, pull out and pan back so neighbouring photos move differently. Change any clip afterwards under Transform.')}>
          <SegmentedControl<ChuyenDongLo>
            options={[
              { value: 'khong', label: t('None'), disabled: khoaDung },
              { value: 'vao', label: t('Push in'), disabled: khoaDung },
              { value: 'ra', label: t('Pull out'), disabled: khoaDung },
              { value: 'truot', label: t('Pan'), disabled: khoaDung },
              { value: 'xenKe', label: t('Alternate'), disabled: khoaDung },
            ]}
            value={chuyenDong}
            onChange={setChuyenDong}
            fullWidth
          />
        </Field>
      )}
      {dangDung && (
        <div className="flex flex-col gap-2" aria-live="polite">
          <span className="min-w-0 truncate text-caption text-ink-soft">
            {t('Building {i} of {n} · {name}', { i: dangDung.thu, n: anh.length, name: dangDung.ten })}
          </span>
          <ProgressBar value={((dangDung.thu - 1) / anh.length) * 100} size="sm" />
        </div>
      )}
      {tienDo && (
        <div className="flex flex-col gap-2" aria-live="polite" data-recap-tiendo>
          <span className="min-w-0 truncate text-caption text-ink-soft">
            {tienDo.ten ? `${t(TEN_BUOC[tienDo.buoc])} · ${tienDo.ten}` : t(TEN_BUOC[tienDo.buoc])}
          </span>
          <ProgressBar value={tienDo.phanTram} size="sm" />
        </div>
      )}
    </DialogShell>
  );
}
