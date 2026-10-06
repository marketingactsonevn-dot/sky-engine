/**
 * ═══════════════════════════════════════════════════════════════════════════════════════════════
 * ĐƯỜNG ÂM LƯỢNG VẼ TRÊN BĂNG SÓNG CỦA KHỐI AUDIO (HM-FC-28)
 * ═══════════════════════════════════════════════════════════════════════════════════════════════
 *
 * Việc Boss cần: hạ nhạc lúc phát biểu / lời thề rồi nâng lại — kiểu CapCut, không phải chia dải nhạc ra
 * ba khúc. Dữ liệu và đường xuất đã có từ FC-2 (kênh mốc `amLuong`); file này là phần HÌNH của cái tay:
 *
 *     ┌────────────────────────────────────────────┐
 *     │ Nhạc cưới.mp3                        🔊 ••• │   ← hàng thông tin (KhoiAudio.tsx, không đổi)
 *     ├────────────────────────────────────────────┤
 *     │ ▁▂▄▅▇█━━━━━━━◆╲▁▂▄▅▆▅▄▂▁▂▄▅▆╱◆━━━━━━━━━▅▄ │   ← sóng + ĐƯỜNG ÂM LƯỢNG + MỐC ◆
 *     └────────────────────────────────────────────┘
 *
 * BA THỨ, VÀ CHỈ BA:
 *   · ĐƯỜNG — `<polyline>` nét mảnh màu MỰC (`ink`), không phải màu sóng (`brand-ink`): hai thứ cùng màu
 *     là mắt không tách được «tiếng có trong file» với «tiếng sẽ nghe». Dải ĐÃ có mốc thì đường LUÔN hiện
 *     (nó là thông tin: dải này đang lên xuống); dải núm tĩnh thì đường chỉ hiện khi rê chuột / đang chọn,
 *     cùng luật «món phụ chỉ hiện khi rê chuột» của hai tay nắm fade — một đường ngang ở 100 % trên MỌI dải
 *     là nhiễu.
 *   · MỐC ◆ — hình thoi `bg-brand`, cùng ký hiệu mốc mà thẻ lớp phủ (`data-overlay-moc-tick`) và nút mốc
 *     của Inspector (`Diamond`) đang dùng: một khái niệm, một hình. Kéo để dời (lên/xuống = mức, ngang =
 *     giây); ⌥-bấm để gỡ. Vùng bấm 12 px bọc hình thoi 8 px.
 *   · DẢI BẤM NGANG — chỉ khi dải ĐANG CHỌN và CHƯA có mốc: kéo đường lên/xuống là vặn núm `volume` tĩnh
 *     (đúng trường mà thanh «Âm lượng» của bảng Nhạc ghi). Chỉ khi đang chọn, để cú cầm-kéo-dời một dải
 *     chưa chọn không bao giờ rơi nhầm vào đây.
 *
 * ⌥-BẤM ĐỂ ĐẶT MỐC KHÔNG NẰM Ở FILE NÀY — nó bắt ở gốc khối (`MusicClip`), vì đặt mốc được ở BẤT KỲ đâu
 * trên băng sóng, không chỉ trên đường. File này chỉ vẽ và báo cú bấm lên mốc/đường; mọi phép ghi đi qua
 * store (`datMoc` · `xoaMoc` · `doiMocAmLuong`) do `MusicClip` gọi — cùng cách tay nắm fade để việc ghi cho
 * chỗ gọi.
 *
 * HIỆU NĂNG: điểm vẽ tính lại CHỈ khi đường cong / núm / bề rộng / cửa sổ nhìn đổi (`useMemo`). Khối nhạc
 * là `React.memo` và không nhận prop nào đổi theo nhịp phát, nên lúc đang phát file này không chạy một
 * dòng nào. SVG chỉ rộng bằng CỬA SỔ NHÌN (cùng lẽ `SongVe` quyết định 2): bed 10 phút ở zoom kịch trần là
 * khối rộng hàng triệu px.
 */
import React from 'react';

import { useT } from '../../../lib/i18n';
import {
  chuAmLuong,
  coDuongAmLuong,
  diemDuongAmLuong,
  mocAmLuong,
  viTriCuaAmLuong,
  yTrenBang,
  type DaiAmLuong,
} from '../../core/duongAmLuong';
import { formatShortcutChord } from '../../shortcuts/shortcutBindings';

/** Nửa cạnh vùng bấm của một mốc, px — vùng bấm 12 px (`size-3`) bọc hình thoi 8 px. */
const MOC_NUA_PX = 6;
/**
 * Dải bấm ngang của đường tĩnh cao ngần này, px. 8 px: đủ nắm bằng chuột, mà chỉ chiếm một phần năm băng
 * sóng 40 px — phần còn lại vẫn là thân khối để cầm-kéo dời dải.
 */
const DAI_BAM_DUONG_PX = 8;

export interface DuongAmLuongProps {
  /** `music` — chỉ đọc `duration` · `volume` · `duongCong`. */
  dai: DaiAmLuong;
  /** Bề rộng khối, px (`widthPx` — kể cả sàn 40 px). Giây ↔ px đi theo CON SỐ NÀY, cùng sóng và fade. */
  rongPx: number;
  /** Chiều cao băng sóng, px (`CAO_BANG_SONG_PX`). */
  caoPx: number;
  /** Cửa sổ nhìn, px TÍNH TỪ MÉP TRÁI KHỐI (đã làm tròn theo ô — xem `viewLeftPx` của `MusicClip`). */
  cuaSoTraiPx: number;
  cuaSoRongPx: number;
  dangChon: boolean;
  /** Dải đang câm ⇒ đường xám, như sóng. */
  cam: boolean;
  /** Bấm lên mốc thứ `chiSo` (thứ tự sau `chuanHoa`). ⌥ đang giữ ⇒ người gọi gỡ mốc thay vì kéo. */
  onMocDown: (e: React.PointerEvent<HTMLElement>, chiSo: number) => void;
  /** Bấm lên đường TĨNH (dải chưa có mốc, đang chọn) ⇒ người gọi kéo núm `volume`. */
  onDuongDown: (e: React.PointerEvent<HTMLElement>) => void;
}

export function DuongAmLuong({
  dai,
  rongPx,
  caoPx,
  cuaSoTraiPx,
  cuaSoRongPx,
  dangChon,
  cam,
  onMocDown,
  onDuongDown,
}: DuongAmLuongProps): React.ReactElement | null {
  const t = useT();
  const coMoc = coDuongAmLuong(dai);
  /* Cửa sổ vẽ, px trong khối. Nới thêm một vùng bấm mỗi bên để mốc đứng sát mép cửa sổ vẫn vẽ trọn. */
  const x0 = Math.max(0, cuaSoTraiPx - MOC_NUA_PX);
  const x1 = Math.min(rongPx, cuaSoTraiPx + cuaSoRongPx + MOC_NUA_PX);

  const { duration, volume, duongCong } = dai;
  const diem = React.useMemo(
    () => diemDuongAmLuong({ duration, volume, duongCong }, rongPx, x0, x1),
    [duration, volume, duongCong, rongPx, x0, x1],
  );
  const moc = React.useMemo(() => (coMoc ? mocAmLuong({ duration, volume, duongCong }) : []), [coMoc, duration, volume, duongCong]);

  if (diem.length < 2 || !(duration > 0) || !(rongPx > 0)) return null;
  const rong = Math.max(1, x1 - x0);
  const points = diem.map(([x, p]) => `${x.toFixed(2)},${yTrenBang(p, caoPx).toFixed(2)}`).join(' ');
  const phim = formatShortcutChord('Alt');
  const pxCuaGiay = (s: number) => (s / duration) * rongPx;
  /* ĐƯỜNG: có mốc ⇒ luôn hiện; núm tĩnh ⇒ chỉ khi rê chuột / đang chọn (xem đầu file). */
  const lopHien = coMoc || dangChon ? 'opacity-100' : 'opacity-0 group-hover:opacity-100';
  const yTinh = yTrenBang(viTriCuaAmLuong(volume), caoPx);

  return (
    <>
      <svg
        aria-hidden="true"
        data-duong-am-luong={coMoc ? 'moc' : 'tinh'}
        className={`pointer-events-none absolute inset-y-0 z-10 h-full transition-opacity ${lopHien}`}
        style={{ left: `${x0}px`, width: `${rong}px` }}
        viewBox={`${x0} 0 ${rong} ${caoPx}`}
        preserveAspectRatio="none"
      >
        <polyline
          points={points}
          fill="none"
          strokeWidth={1.5}
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
          className={cam ? 'stroke-ink-mute' : 'stroke-ink'}
        />
      </svg>

      {/* DẢI BẤM của đường TĨNH — chỉ khi đang chọn và chưa có mốc. Chừa 8 px hai mép cho cột tỉa (`w-2`). */}
      {!coMoc && dangChon && (
        <div
          role="slider"
          tabIndex={-1}
          aria-label={t('Track volume')}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(Math.min(1, Math.max(0, volume)) * 100)}
          aria-valuetext={chuAmLuong(volume)}
          data-duong-am-luong-tinh=""
          title={t('Volume {value} - drag up or down to change, {key}-click to add a keyframe', { value: chuAmLuong(volume), key: phim })}
          onPointerDown={(e) => {
            // ⌥ ⇒ nhường cho gốc khối đặt mốc (một cú bấm, một việc).
            if (e.altKey) return;
            onDuongDown(e);
          }}
          onMouseDown={(e) => e.stopPropagation()}
          className="absolute inset-x-2 z-[35] -translate-y-1/2 cursor-ns-resize"
          style={{ top: `${yTinh}px`, height: `${DAI_BAM_DUONG_PX}px` }}
        />
      )}

      {/* MỐC ◆ — chỉ mốc nằm TRONG thân dải (mốc ngoài mép là bộ nhớ của cú tỉa, cùng luật chấm mốc của thẻ
          lớp phủ). Tâm kẹp vào trong khối nửa vùng bấm: khối `overflow-hidden`, và mốc neo ở giây 0 mà vẽ đúng
          mép thì mất nửa hình — bài học «mép trong là mốc» của tay nắm fade. Giây thật nằm trong nhãn. */}
      {moc.map((d, i) => {
        if (d.tSec < 0 || d.tSec > duration) return null;
        const x = pxCuaGiay(d.tSec);
        if (x < x0 || x > x1) return null;
        const xVe = Math.min(Math.max(x, MOC_NUA_PX), Math.max(MOC_NUA_PX, rongPx - MOC_NUA_PX));
        const chu = chuAmLuong(d.giaTri);
        return (
          <div
            /* KHOÁ = CHỈ SỐ, không = giây: giây đổi ở mỗi nhịp kéo, và đổi khoá là React dựng lại nút — nút
               đang giữ con trỏ (`setPointerCapture`) biến mất giữa cú kéo, trình duyệt nhả con trỏ. Chỉ số thì
               đứng yên suốt cử chỉ (mốc kẹp giữa hai hàng xóm). */
            key={i}
            role="slider"
            tabIndex={-1}
            aria-label={t('Volume keyframe at {time}s', { time: d.tSec.toFixed(2) })}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(d.giaTri * 100)}
            aria-valuetext={chu}
            title={t('Volume keyframe {value} at {time}s - drag to move, {key}-click to remove', { value: chu, time: d.tSec.toFixed(2), key: phim })}
            data-am-luong-moc={i}
            data-am-luong-moc-giay={d.tSec}
            onPointerDown={(e) => onMocDown(e, i)}
            onMouseDown={(e) => e.stopPropagation()}
            className="absolute z-[41] flex size-3 -translate-x-1/2 -translate-y-1/2 cursor-grab items-center justify-center active:cursor-grabbing"
            style={{ left: `${xVe}px`, top: `${yTrenBang(viTriCuaAmLuong(d.giaTri), caoPx)}px` }}
          >
            {/* GÓC SẮC, không `rounded-nub`: 4 px trên ô 8 px là một HÌNH TRÒN (đo ảnh chụp 24/09 — mốc đọc ra
                thành chấm, lẫn với tay nắm fade). Hình thoi sắc là ký hiệu mốc quen mắt của mọi app dựng. */}
            <span
              aria-hidden="true"
              className={`size-2 rotate-45 ring-1 ring-surface ${cam ? 'bg-ink-mute' : 'bg-brand'}`}
            />
          </div>
        );
      })}
    </>
  );
}
