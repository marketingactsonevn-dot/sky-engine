import { useEffect, useMemo, useState } from 'react';
import { Diamond, MoveLeft, MoveRight, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react';
import { getLang, translate, useT } from '../../lib/i18n';
import { Button, IconButton, SectionLabel, SegmentedControl, SettingRow, Slider } from '../../components/ui';
import { useStore } from '../store/useStore';
import type { VideoSegment } from '../types';
import { chenMoc, coMoc, doiKieuDoan, laPhang } from '../core/duongCong';
import { ChonKieuNoi } from './ChonKieuNoi';
import { BIEN_DOI_GOC, bienDoiTai, chuanBienDoi, GIOI_HAN_BIEN_DOI, KENH_BIEN_DOI, muotChoMocMoi, type KenhBienDoi } from '../core/bienDoiClip';
import { exactTimelineDuration } from '../core/segmentQueries';
import { apLaiTheoDoDai, BIEN_DO_MAC_DINH, lechDoDai, lyDoKhongAp, type KieuKenBurns, type MucBienDo } from '../core/kenBurns';
import { apKenBurnsChoClip, NHAN_AP_KEN_BURNS } from '../services/kenBurns';
import { notify } from '../host';

const LABEL = { x: 'Position X', y: 'Position Y', co: 'Zoom', xoay: 'Rotation', mo: 'Opacity' };

/** Mốc đặt ngay trên hàng thông số. Thời gian lấy từ playhead của clip đang chọn. */
export function BangBienDoiClip({ clip }: { clip: VideoSegment }) {
  const t = useT();
  const time = useStore(s => s.currentTime);
  const update = useStore(s => s.updateSegment);
  const begin = useStore(s => s.beginHistoryTransaction);
  const end = useStore(s => s.endHistoryTransaction);
  useEffect(() => () => end(), [clip.id, end]);
  const length = exactTimelineDuration(clip);
  const sec = Math.max(0, Math.min(length, time - clip.timelineStart));
  const inside = time >= clip.timelineStart && time <= clip.timelineStart + length;
  const current = bienDoiTai(clip.bienDoi, sec);
  const write = (key: KenhBienDoi, value: number) => {
    const old = clip.bienDoi ?? {};
    if (coMoc(old.duongCong?.[key])) {
      // `chenMoc` (HM-FC-09): cùng phép lọc 1/60 s như trước; mốc đặt lại giữ kiểu nối, chèn giữa bezier thì chẻ giữ dáng.
      const points = chenMoc(old.duongCong?.[key], sec, value, 1 / 60);
      update(clip.id, { bienDoi: chuanBienDoi({ ...old, duongCong: { ...old.duongCong, [key]: points } }) });
    } else update(clip.id, { bienDoi: chuanBienDoi({ ...old, [key]: value }) });
  };
  return <section className="flex flex-col gap-2 rounded-card bg-sunken p-3" data-clip-nhom="biendoi">
    <div className="flex items-center justify-between">
      <SectionLabel className="text-body-md text-ink">{t('Transform')}</SectionLabel>
      <IconButton size="sm" aria-label={t('Reset transform')} onClick={() => update(clip.id, { bienDoi: undefined })}><RotateCcw /></IconButton>
    </div>
    {KENH_BIEN_DOI.map(key => {
      const points = clip.bienDoi?.duongCong?.[key] ?? [];
      const at = points.findIndex(p => Math.abs(p.tSec - sec) <= 1 / 60);
      return <Slider key={key} label={t(LABEL[key])} value={current[key]} min={GIOI_HAN_BIEN_DOI[key][0]} max={GIOI_HAN_BIEN_DOI[key][1]}
        step={key === 'mo' ? .01 : 1} defaultValue={BIEN_DOI_GOC[key]}
        format={n => key === 'mo' ? `${Math.round(n * 100)}%` : `${Math.round(n)}${key === 'xoay' ? '°' : '%'}`}
        onPointerDown={() => begin()} onKeyDown={() => begin()}
        onCommit={() => end()} onPointerCancel={() => end()} onBlur={() => end()}
        onChange={n => write(key, n)}
        actions={<span className="inline-flex items-center">
          {/* Kiểu chuyển động của đoạn dưới đầu phát (HM-FC-09) — zoom Ken Burns «chậm dần» là ca chính. */}
          {coMoc(points) ? <ChonKieuNoi diem={points} tSec={sec} nhanKenh={t(LABEL[key])} gocGiay={clip.timelineStart} tat={!inside} hook={{ 'data-clip-kieu': key }}
            onChon={chon => {
              const next = doiKieuDoan(points, sec, chon);
              const old = clip.bienDoi ?? {};
              if (next) update(clip.id, { bienDoi: chuanBienDoi({ ...old, duongCong: { ...old.duongCong, [key]: next } }) });
            }} /> : null}
          <IconButton size="sm" data-clip-moc={key} disabled={!inside} aria-label={t(at >= 0 ? 'Remove keyframe' : 'Add keyframe')}
          aria-pressed={at >= 0} onClick={() => {
            const old = clip.bienDoi ?? {};
            const next = at >= 0 ? points.filter((_, i) => i !== at) : chenMoc(
              coMoc(points) ? points : [{ tSec: 0, giaTri: current[key] }, { tSec: length, giaTri: current[key] }],
              sec, current[key],
            );
            // Xoá mốc cuối cùng: giữ giá trị đang nhìn, không bật lại giá trị tĩnh cũ.
            // Mốc X/Y/Zoom đầu tiên = animation mới ⇒ «Chuyển động mượt» bật sẵn (`WS-FAST-CUT-TIMELINE.md` §7.5); công tắc dưới tắt được, ⌘Z được.
            update(clip.id, { bienDoi: chuanBienDoi({ ...old, [key]: current[key], ...(at < 0 ? { muot: muotChoMocMoi(old, key) } : {}),
              duongCong: { ...old.duongCong, [key]: coMoc(next) ? next : undefined } }) });
          }}><Diamond className={at >= 0 ? 'fill-brand text-brand' : ''} /></IconButton>
        </span>}
      />;
    })}
    <KenBurnsClip clip={clip} length={length} />
  </section>;
}

/** Bốn nút Ken Burns — kiểu, hướng, icon (lucide, lưới 24 nét 2). `huong` 1 = khung lia sang phải. */
const NUT_KEN_BURNS: ReadonlyArray<{ id: string; kieu: KieuKenBurns; huong: 1 | -1; nhan: string; Icon: typeof ZoomIn }> = [
  { id: 'vao', kieu: 'vao', huong: 1, nhan: 'Push in', Icon: ZoomIn },
  { id: 'ra', kieu: 'ra', huong: 1, nhan: 'Pull out', Icon: ZoomOut },
  { id: 'lia-trai', kieu: 'truot', huong: -1, nhan: 'Pan left', Icon: MoveLeft },
  { id: 'lia-phai', kieu: 'truot', huong: 1, nhan: 'Pan right', Icon: MoveRight },
];

const giay1 = (n: number) => (Math.round(n * 10) / 10).toLocaleString(getLang() === 'vi' ? 'vi-VN' : 'en-US');

/**
 * KEN BURNS (HM-AI-07) — nằm TRONG nhóm Biến đổi, dưới năm thanh: bấm là GHI hai mốc cỡ/x/y
 * (một nguồn sự thật — không có «preset đang chọn» nào được lưu), rồi sửa tay bằng chính năm thanh ở
 * trên. Hai thứ đi kèm, cùng suy từ mốc chứ không từ trạng thái riêng:
 *  · dòng «áp lại» khi hai mốc không còn trùng độ dài clip (vừa tỉa, vừa cắt đôi) — HỎI, không tự giãn;
 *  · công tắc «Chuyển động mượt» (cờ `muot`) — chỉ hiện khi clip có chuyển động cỡ/x/y thật.
 */
function KenBurnsClip({ clip, length }: { clip: VideoSegment; length: number }) {
  const t = useT();
  const update = useStore(s => s.updateSegment);
  const begin = useStore(s => s.beginHistoryTransaction);
  const end = useStore(s => s.endHistoryTransaction);
  const [bienDo, setBienDo] = useState<MucBienDo>(BIEN_DO_MAC_DINH);
  const [dangAp, setDangAp] = useState<string | null>(null);
  /* Bảng cha vẽ lại theo MỖI nhịp đầu phát (nó đọc `currentTime`) — ba câu hỏi dưới đây chỉ phụ thuộc
     mốc và độ dài, nên tính một lần mỗi lần mốc đổi, không phải 60 lần/giây lúc phát. */
  const { lyDo, lech, coChuyenDong } = useMemo(() => ({
    lyDo: lyDoKhongAp(clip.bienDoi),
    lech: lechDoDai(clip.bienDoi, length),
    coChuyenDong: (['co', 'x', 'y'] as const).some(k => {
      const p = clip.bienDoi?.duongCong?.[k];
      return coMoc(p) && !laPhang(p);
    }),
  }), [clip.bienDoi, length]);
  const ap = async (id: string, kieu: KieuKenBurns, huong: 1 | -1) => {
    setDangAp(id);
    try {
      const kq = await apKenBurnsChoClip(clip.id, { kieu, huong, bienDo });
      if (!kq.ok) notify('warn', translate(getLang(), kq.loi));
      else if (!kq.coMat) notify('info', translate(getLang(), 'No face was found, so the motion aims at the centre of the frame.'));
    } finally {
      setDangAp(null);
    }
  };
  return <div className="flex flex-col gap-2" data-clip-kenburns>
    <SectionLabel className="text-label-lc text-ink-soft"
      info={t('Writes two keyframes for Zoom, Position X and Position Y across the whole clip, aimed at the faces the engine finds so heads are not cut. Edit them with the sliders above like any keyframe.')}>
      {t('Ken Burns')}
    </SectionLabel>
    <div className="grid grid-cols-2 gap-2">
      {NUT_KEN_BURNS.map(({ id, kieu, huong, nhan, Icon }) => (
        <Button key={id} size="sm" variant="secondary" icon={<Icon />} data-kenburns={id}
          disabled={!!lyDo || dangAp !== null} title={lyDo ? t(lyDo) : undefined}
          onClick={() => void ap(id, kieu, huong)}>
          {t(nhan)}
        </Button>
      ))}
    </div>
    <SegmentedControl<MucBienDo> size="sm" fullWidth aria-label={t('Amount of motion')} data-kenburns-bien-do
      value={bienDo} onChange={setBienDo}
      options={[
        { value: 'nhe', label: t('Subtle'), disabled: !!lyDo },
        { value: 'vua', label: t('Medium'), disabled: !!lyDo },
        { value: 'manh', label: t('Strong'), disabled: !!lyDo },
      ]} />
    {lyDo && <p className="text-caption text-ink-soft" data-kenburns-ly-do>{t(lyDo)}</p>}
    {lech && <div className="flex items-center justify-between gap-2" data-kenburns-lech>
      <span className="min-w-0 text-caption text-ink-soft">
        {t('The motion spans {a} s but the clip is now {b} s.', { a: giay1(lech.den - lech.tu), b: giay1(length) })}
      </span>
      <Button size="sm" variant="secondary" className="shrink-0" data-kenburns-ap-lai onClick={() => {
        begin(NHAN_AP_KEN_BURNS);
        try { update(clip.id, { bienDoi: apLaiTheoDoDai(clip.bienDoi, length) }); } finally { end(); }
      }}>{t('Re-apply')}</Button>
    </div>}
    {coChuyenDong && <div data-kenburns-muot>
      <SettingRow label={t('Sub-pixel motion')}
        info={t('Places the picture between pixels in the exported file, so slow zooms and pans do not step. Needs Rotation 0° and Opacity 100%. These clips take longer to render.')}
        on={!!clip.bienDoi?.muot}
        onToggle={() => update(clip.id, { bienDoi: chuanBienDoi({ ...clip.bienDoi, muot: !clip.bienDoi?.muot }) })} />
    </div>}
  </div>;
}
