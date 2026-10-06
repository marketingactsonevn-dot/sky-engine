/**
 * NHÓM «TÓC & LÔNG MI» của tab Chân dung (05/09, feedback R2 §3.1–3.2) — file RIÊNG, mount bằng
 * MỘT dòng trong `PortraitPanel` (panel ấy thuộc mũi Makeup trong đợt này).
 *
 * HAI VIỆC TRONG MỘT NHÓM, và chúng là hai loại khác nhau:
 *   · BA CÔNG TẮC «xem mặt nạ» — khối tóc · lông mi · tóc con. Đây là công cụ SOI (như «Soi vùng»
 *     của tab Bóp mặt): không vào params, không lưu preset, không vào undo; state ở
 *     `useTocLongMiStore`, hình vẽ ở `TocLongMiOverlay` trên Viewer. Bật là engine trả ĐÚNG ba
 *     mặt nạ nó đang dùng (nhuộm/phục hồi tóc · mascara · xoá tóc con) — nhóm «Dò tóc & lông mi»
 *     của Trung tâm cấu hình vốn khai ba việc dưới một tên, nay mỗi việc nhìn thấy được.
 *   · HAI THANH «phục hồi tóc» — `hair_restore.smooth` (mượt) và `hair_restore.fullness` (dày).
 *     Đi qua cây params như mọi thanh khác: preview, tile, xuất, preset, ⌘Z, mắt tắt nhóm.
 *
 * ĐƠN CỰC, MẶC ĐỊNH 0 (slider polarity, §C-15 of `docs/BAY-RETOUCH.md`): cả hai là «một lượng». 0 là
 * không đụng một bit — engine trả đúng mảng vào.
 *
 * CHỮ: tên chức năng · nút · giá trị · trạng thái. Lời giảng vào chấm «?» (`info`) và `title`
 * (gate `check:chu`). Dòng số đo «Tóc 23 % · Mi 0,04 % · 4 sợi» là GIÁ TRỊ, không phải văn xuôi.
 */
import React from 'react';

import { GroupList } from '../Group';
import type { GroupDef, PanelContext } from '../Group';
import { Divider } from '../../ui';
import { cn } from '../../ui/cn';
import { engineFeatures, hairStatus } from '../../../lib/api';
import type { HairLayerId, HairStatus } from '../../../lib/api';
import { useT } from '../../../lib/i18n';
import { useTocLongMiStore } from '../../../store/useTocLongMiStore';

/** `null` = chưa hỏi · `false` = engine không có route (bản cũ) · object = đã đo. */
type TrangThai = HairStatus | false | null;

function useTrangThaiToc(): TrangThai {
  const [tt, setTt] = React.useState<TrangThai>(null);
  React.useEffect(() => {
    let song = true;
    const hoi = async (): Promise<TrangThai> => {
      const f = await engineFeatures();
      return f.includes('hairMasks') ? hairStatus() : false;
    };
    void hoi()
      .then((v) => { if (song) setTt(v); })
      .catch(() => { if (song) setTt(false); });
    return () => { song = false; };
  }, []);
  return tt;
}

/* Ba lớp, đúng thứ tự vẽ của engine (`hairrestore.LAYER_COLOR`). Chấm màu CHÉP từ bảng ấy —
   #f59e0b · #d946ef · #ef4444 — vì chú thích màu phải khớp hình (bài `OverlaySwatch`). */
const LOP: readonly { id: HairLayerId; label: string; title: string; mau: string }[] = [
  { id: 'hair', label: 'Hair', mau: '#f59e0b',
    title: 'The hair mass the engine edits: segmenter + guided filter, minus face skin. Hair dye and hair restoration write inside this exact mask.' },
  { id: 'lash', label: 'Lashes', mau: '#d946ef',
    title: 'Per-strand lash matte from EyelashNet — the same matte mascara paints on.' },
  { id: 'stray', label: 'Stray', mau: '#ef4444',
    title: 'Stray and flyaway hairs the detector found (on skin, forehead and backdrop) — what the Stray Hair Removal slider patches.' },
];

function phanTram(v: number | undefined): string {
  if (v === undefined) return '–';
  const p = v * 100;
  return p >= 10 ? `${p.toFixed(0)}%` : p >= 1 ? `${p.toFixed(1)}%` : `${p.toFixed(2)}%`;
}

function CongTacLop({ trangThai, disabled }: { trangThai: TrangThai; disabled: boolean }) {
  const t = useT();
  const lop = useTocLongMiStore((s) => s.lop);
  const datLop = useTocLongMiStore((s) => s.datLop);
  const ketQua = useTocLongMiStore((s) => s.ketQua);
  const dangDo = useTocLongMiStore((s) => s.dangDo);
  const loi = useTocLongMiStore((s) => s.loi);
  /* Ba lớp CỦA NHÓM NÀY — không dùng `coLopBat` nữa: từ 18/09 store còn lớp `guard` của mục Cọ
     bảo vệ, bật riêng nó mà dòng số đo ở đây hiện «Measuring…» là nói nhầm chỗ. */
  const bat = lop.hair || lop.lash || lop.stray;

  /* Engine cũ (không có route): ba nút TẮT, lý do nằm ở `title` — không một câu thường trực nào
     (gate `check:chu` TXT-01 đếm chữ giải thích đứng thường trực; jsdom của bộ kiểm không có
     engine nên nhánh này CHÍNH LÀ nhánh được đo). */
  const engineCu = trangThai === false;
  const thieuMi = trangThai !== null && trangThai !== false && !trangThai.longMi;
  const thieuToc = trangThai !== null && trangThai !== false && !trangThai.phanVung;

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={t('Show masks')}>
        {LOP.map((l) => {
          const cam = disabled || engineCu || (l.id === 'lash' && thieuMi) || thieuToc;
          const title = engineCu
            ? t('Needs a newer engine — update it in Config Hub.')
            : l.id === 'lash' && thieuMi && trangThai
              ? t('Lash model file missing from the engine install: {file}', { file: trangThai.longMiFile })
              : thieuToc && trangThai
                ? t('Segmenter model file missing from the engine install: {file}', { file: trangThai.phanVungFile })
                : t(l.title);
          return (
            <button
              key={l.id}
              type="button"
              aria-pressed={lop[l.id]}
              disabled={cam}
              title={title}
              onClick={() => datLop(l.id, !lop[l.id])}
              className={cn(
                'inline-flex h-7 items-center gap-1.5 rounded-control border px-2.5 text-caption transition-colors',
                lop[l.id] ? 'border-brand/60 bg-brand/15 text-ink' : 'border-hairline bg-surface text-ink-soft hover:text-ink',
                cam && 'cursor-not-allowed opacity-50',
              )}
            >
              <span className="size-2 shrink-0 rounded-full" style={{ background: l.mau }} aria-hidden="true" />
              {t(l.label)}
            </button>
          );
        })}
      </div>
      {bat ? (
        <p className="text-mono text-caption text-ink-mute" aria-live="polite">
          {dangDo && !ketQua ? t('Measuring…')
            : loi ? t('Mask request failed')
              : ketQua && ketQua.faces === 0 ? t('No face found')
                : ketQua
                  ? [
                    lop.hair && ketQua.layers.hair ? `${t('Hair')} ${phanTram(ketQua.layers.hair.area)}` : null,
                    lop.lash && ketQua.layers.lash
                      ? `${t('Lashes')} ${ketQua.layers.lash.ok ? phanTram(ketQua.layers.lash.area) : '–'}`
                      : null,
                    lop.stray && ketQua.layers.stray ? `${t('Stray')} ${ketQua.layers.stray.count ?? 0}` : null,
                  ].filter(Boolean).join(' · ')
                  : null}
        </p>
      ) : null}
    </div>
  );
}

function nhomTocLongMi(trangThai: TrangThai): GroupDef {
  return {
    id: 'hair_restore',
    title: 'Hair & Lashes',
    defaultOpen: true,
    info: 'Three masks the engine really uses — hair mass, lashes, stray hairs — shown on the photo so you can see what dye, mascara and stray-hair removal will touch. The two sliders restore hair without a generative model: Smoothing spreads across-strand frizz along the measured strand direction; Fullness pulls visible scalp toward the neighbouring hair colour and switches itself off when hair and skin share a colour. Nothing outside the hair mask changes.',
    rows: [
      {
        kind: 'custom',
        id: 'toc-long-mi-lop',
        render: (_ctx, disabled) => <CongTacLop trangThai={trangThai} disabled={disabled} />,
      },
      {
        kind: 'slider',
        label: 'Hair Smoothing',
        path: 'hair_restore.smooth',
        polarity: 'unipolar',
        default: 0,
        title: 'Spreads frizz and across-strand noise along the strand direction. Strands keep their own shine; areas with no clear direction (tight curls, deep shadow) are left alone.',
      },
      {
        kind: 'slider',
        label: 'Hair Fullness',
        path: 'hair_restore.fullness',
        polarity: 'unipolar',
        default: 0,
        title: 'Fills visible scalp — parting, temples, thin crown — with the surrounding hair colour, keeping the original texture underneath. Does nothing when the hair is close to the skin colour, on purpose.',
      },
    ],
  };
}

export function TocLongMi({ ctx }: { ctx: PanelContext }) {
  const trangThai = useTrangThaiToc();
  const nhom = React.useMemo(() => nhomTocLongMi(trangThai), [trangThai]);
  return (
    <>
      <Divider />
      <GroupList groups={[nhom]} ctx={ctx} />
    </>
  );
}
