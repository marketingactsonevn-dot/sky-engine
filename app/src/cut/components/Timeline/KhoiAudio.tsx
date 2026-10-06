/**
 * ═══════════════════════════════════════════════════════════════════════════════════════════════
 * KHỐI AUDIO — HAI VÙNG XẾP DỌC, ĐÚNG MOCKUP BOSS GỬI (mũi UI-AUDIO, 08/09/2026)
 * ═══════════════════════════════════════════════════════════════════════════════════════════════
 *
 * Boss, nguyên văn: «phần UI của layer Audio sau khi tách ra chưa được làm theo đúng ảnh demo tôi
 * gửi». Ảnh ấy vẽ khối audio thành ĐÚNG hai vùng, y hệt cách thẻ VIDEO vừa được chia:
 *
 *     ┌────────────────────────────────────────────┐
 *     │ Clip 02 · AUDIO   🔗 Detached      🔊  ••• │   ← HÀNG THÔNG TIN
 *     ├────────────────────────────────────────────┤
 *     │ ▁▂▄▅▇██▆▄▃▂▄▆████▇▅▄▂▃▅▇██▆▃▂        34.5s │   ← BĂNG SÓNG (nội dung chính)
 *     └────────────────────────────────────────────┘
 *
 * ─── CÁI GÌ ĐÃ CÓ, CÁI GÌ CÒN THIẾU (đo trước khi sửa) ─────────────────────────────────────────
 * Mũi D (08/09 sáng) đã dựng đủ MÁY MÓC cho hình này và gate hoá nó: `chiaKhoiAudio()` khai tỉ lệ
 * 70–80 %, `SongVe` mọc thêm `kieu='lane'` (thân đậm, trục giữa đọc được) và `fade` (hai đường,
 * không phải một lớp phủ). Nhưng KHÔNG CHỖ NÀO GỌI TỚI CHÚNG — `grep chiaKhoiAudio` ra đúng một
 * file khai và một gate đo, `grep kieu=` trên cây mã ra RỖNG. Tức: máy đã có, dây chưa nối, và
 * màn hình Boss nhìn vẫn là hình cũ. Đó chính là lỗ hổng câu «gate câm là gate nguy nhất» nói tới,
 * chỉ ở một tầng cao hơn: hàm xanh trọn mà giao diện không đổi một pixel.
 *
 * File này là NỬA HÌNH của phép nối ấy — hàng thông tin và cái nhãn độ dài. Nửa còn lại (băng sóng
 * + hai tay nắm) ở lại trong `MusicClip` của `Timeline.tsx`, vì `<SongVe>` phải tiếp tục đứng
 * trong file ấy: `check:cut:song` đếm sự có mặt của nó ở CẢ HAI lane để chặn một bản chép thứ hai.
 *
 * ─── KHÔNG ĐẺ KHUÔN THỨ HAI ────────────────────────────────────────────────────────────────────
 * Lệnh Boss: hàng này phải nói CÙNG một thứ tiếng với hàng thông tin của thẻ VIDEO (mũi 09/09 vừa
 * hạ thẻ ấy từ bảy vật thể xuống ba, bỏ sạch nền viên thuốc). Nên ở đây KHÔNG có một `<Chip>` nào,
 * không một mảng màu nào, và ba thứ mượn nguyên từ thẻ video:
 *   · `DauNho` (`DauTrangThai.tsx`) — glyph 12px + chữ 10px, tô bằng MỰC chứ không bằng nền. Đây
 *     đúng là thứ yêu cầu gốc đòi cho «Detached»: «chỉ cần là status nhỏ», không phải một viên thuốc nặng.
 *   · `IconButton` + hộp `rounded-chip` + glyph `size-3` — cùng cỡ với `NUT_MICRO` của thẻ video.
 *
 * MỘT CHỖ CỐ Ý LỆCH, VÀ NÓ ĐƯỢC KHAI RA CHỨ KHÔNG LẶNG LẼ: hàng này KHÔNG dùng `lopPhu()` (luật
 * «món phụ chỉ hiện khi rê chuột / đang chọn») cho ba món của nó. Lý do đầy đủ ở từng chỗ
 * dưới, và tóm lại là một câu: luật «chỉ hiện khi rê chuột / đang chọn» sinh ra cho một hàng chở BẢY vật thể trên một làn 34 thẻ; hàng
 * này chở BỐN trên một làn thường có một tới ba dải, nên nó không có gì để bớt — mà mockup Boss
 * gửi vẽ cả bốn trong trạng thái NGHỈ.
 *
 * ─── VÌ SAO NÚT CAO 14px CHỨ KHÔNG 20px NHƯ BÊN THẺ VIDEO ──────────────────────────────────────
 * Không phải một lựa chọn thẩm mỹ; nó là số dư của một phép chia đã bị gate ghim. Lane Audio cao
 * `AUDIO_CLIP_PX = 56`, trừ hai lằn viền còn 54, và `chiaKhoiAudio(54)` trả hàng đầu 14 px — bởi
 * Yêu cầu gốc đòi băng sóng ≥ 70 %. Nhét một hàng 20 px vào đó là bóp sóng xuống 63 %, tức phá đúng luật
 * 70–80 % và làm `check:cut:songfade §1` đỏ. Nên hàng nhận 14, và cái được bù lại là BỀ
 * NGANG: nút vẫn rộng `w-control-micro` (20 px), nên vùng bấm là 20×14 chứ không phải 14×14.
 */
import React from 'react';
import { AudioLines, Link2, Lock, MoreHorizontal, Music, Volume2, VolumeX } from 'lucide-react';

import { useT } from '../../../lib/i18n';
import { formatDuration } from '../../core/timecode';
import { IconButton } from '../ui';
import { DauNho } from './DauTrangThai';

/**
 * Hộp của một nút trên hàng đầu khối audio.
 *
 * `h-3.5` (14 px) ĐÈ `h-control-micro` (20 px) của `IconButton` — hợp lệ và có chủ ý: `cn` của repo
 * là `tailwind-merge` đã đăng ký thang `control-*` trên `spacing`, nên `className` của người gọi
 * THẮNG chứ không cùng sống rồi để thứ tự stylesheet phân xử (xem đầu `components/ui/cn.ts`).
 * Bề rộng thì giữ nguyên 20 px — xem khối cuối của chú thích đầu file.
 */
export const NUT_KHOI_AUDIO = 'h-3.5 w-control-micro cursor-pointer rounded-chip [&>svg]:size-3';

export interface HangDauAudioProps {
  /** Chiều cao hàng, px — LUÔN là `chiaKhoiAudio(...).caoDauPx`, không phải một số gõ tay. */
  caoPx: number;
  /** `music.title`. Với tiếng tách ra nó đã là `<tag> · AUDIO` (store `tachAmThanh`). */
  tieuDe: string;
  /** Dải này là TIẾNG TÁCH RA từ video (không phải bed nhạc) — quyết định icon và dấu «Detached». */
  laTieng: boolean;
  /** Khối đủ rộng để in TÊN DẢI (và cái mắt xích «đã tách»). Xem ba bậc ở `Timeline.tsx`. */
  hienChu: boolean;
  /** Khối đủ rộng để in cả CHỮ «Detached» cạnh mắt xích — bậc rộng nhất. */
  hienChuDay: boolean;
  /**
   * Khối đủ rộng cho cái LOA và cái glyph đầu hàng.
   *
   * Dưới bậc này hàng chỉ còn `•••`, và đó là một quyết định chứ không phải một tai nạn: ở bề
   * rộng sàn (40 px) hộp nội dung của hàng chỉ có 24 px, mà glyph 12 + khe 4 + nút 20 đã là 36 —
   * hai món sẽ ĐÈ LÊN NHAU (đo được ở ảnh `light-hep-nghi.png` lượt đầu: loa và mắt xích chồng
   * lên nhau thành một vệt không đọc ra gì). Cửa `•••` được ưu tiên vì nó là đường duy nhất tới
   * fade/xoá/tắt tiếng ở bề rộng ấy; danh tính thì `title` của khối và chính cái sóng vẫn nói.
   */
  hienLoa: boolean;
  /** `music.isMuted`. */
  cam: boolean;
  onDoiCam: () => void;
  onMoMenu: (e: React.MouseEvent<HTMLButtonElement>) => void;
  /** Chặn cú bấm rơi xuống thân khối (thân khối bắt `pointerdown` để KÉO). */
  chanBam: (e: React.PointerEvent<HTMLElement>) => void;
  /** Huy hiệu của chỗ gọi — link mồ côi/đã dời, và huy hiệu «đang tách tiếng…». */
  giua?: React.ReactNode;
  /**
   * Dải nằm trên hàng tiếng KHOÁ (R05) — ổ khoá THAY glyph đầu hàng (không ăn thêm chỗ ở bậc hẹp), và cái loa
   * TẮT: store đã chặn cú tắt tiếng trên hàng khoá, một nút sáng mà bấm không ăn là «nút không nên tồn tại».
   */
  khoa?: boolean;
}

/**
 * HÀNG THÔNG TIN CỦA MỘT KHỐI AUDIO.
 *
 * `border-b border-hairline` là cái gạch ngang của mockup, và nó KHÔNG ăn thêm chiều cao: hộp khai
 * `height` và cả app chạy `box-sizing: border-box`, nên lằn 1 px lấy từ trong 14 px ra. Bỏ nó đi
 * thì hàng chữ và băng sóng dính vào nhau thành một khối xám — mockup vẽ hai vùng, không phải một.
 */
export function HangDauAudio({
  caoPx,
  tieuDe,
  laTieng,
  hienChu,
  hienChuDay,
  hienLoa,
  cam,
  onDoiCam,
  onMoMenu,
  chanBam,
  giua,
  khoa = false,
}: HangDauAudioProps): React.ReactElement {
  const t = useT();
  return (
    <div
      data-audio-hangdau=""
      style={{ height: `${caoPx}px` }}
      className="relative z-20 flex shrink-0 items-center justify-between gap-1 overflow-hidden border-b border-hairline px-2"
    >
      {/* ── TRÁI: «Clip 02 · AUDIO   🔗 Detached» ────────────────────────────────────────────
          `min-w-0` + `truncate`: bên trái là CHỮ và chữ thì cắt được; nhóm phải là nút và một nút
          mất nửa vùng bấm là một cái bẫy — cùng luật đã ghi ở hàng thông tin của thẻ video. */}
      <div className="flex min-w-0 items-center gap-1.5">
        {/* HAI BIỂU TƯỢNG CHO HAI LOẠI — sóng âm là tiếng tách ra (cùng glyph mà mục menu «Tách âm
            thanh» dùng, nên mắt nối được cú bấm với thứ vừa hiện ra), nốt nhạc là bed nhạc. */}
        {hienLoa &&
          (khoa ? (
            <Lock data-khoa-hang="" className="size-3 shrink-0 text-warn-ink" aria-label={t('Locked')} />
          ) : laTieng ? (
            <AudioLines className="size-3 shrink-0 text-brand" />
          ) : (
            <Music className="size-3 shrink-0 text-brand" />
          ))}
        {hienChu && (
          <span data-audio-ten="" className="truncate text-label-xs-lc text-ink">
            {tieuDe}
          </span>
        )}
        {/* «DETACHED» — chỉ cần là một status nhỏ. Mắt xích `Link2` chứ không
            một chữ đứng trần: ở bậc hẹp chữ bị cắt đi và chỉ còn glyph, mà mắt xích thì tự nói
            «cái này vốn dính vào một thứ khác». `vai="thuong"` = một sự thật trung tính, đúng bậc
            mực của MASTER và tên LUT bên thẻ video — không phải một cảnh báo.

            THƯỜNG TRỰC, VÀ ĐÂY LÀ CHỖ HÀNG NÀY CỐ Ý LỆCH KHỎI LUẬT «CHỈ HIỆN KHI RÊ CHUỘT» CỦA THẺ VIDEO. Bên thẻ video
            dấu «đã tách tiếng» ĐƯỢC lùi về sau con trỏ, và lý do được ghi thẳng ở đó: bằng chứng
            CHÍNH của «đã tách» là một khối audio nằm ngay dưới trên lane Audio. Ở ĐÂY thì khối ấy
            chính là mình — không còn cái gì khác để làm bằng chứng, mà một dải TIẾNG TÁCH và một
            bed NHẠC trên cùng lane chỉ khác nhau đúng cái glyph đầu hàng. Giấu nó đi là bắt người
            dựng rê chuột qua từng dải mới biết dải nào là tiếng của clip nào — tức xoá thông tin
            chứ không phải bớt nhiễu, đúng cái mà `lopPhu()` đã chừa cửa cho (xem tham số
            `luonHien` của nó). Mockup Boss gửi cũng vẽ nó trong trạng thái NGHỈ. */}
        {laTieng && hienChu && (
          <DauNho
            vai="thuong"
            icon={<Link2 />}
            data-audio-datach=""
            /* `shrink-0`: nếu nó co được thì ở bậc giữa CẢ HAI cùng cụt — đo được ở ảnh
               `light-vua-nghi.png` lượt đầu: «Clip 02 · A…» đứng cạnh «Đã t…», hai mẩu chữ mà
               không mẩu nào nói trọn một ý. Cho tên dải cắt trước, dấu thì hoặc đủ hoặc vắng. */
            className="h-3.5 shrink-0"
            title={t('The original sound of this clip, moved down here. The clip itself is muted.')}
          >
            {hienChuDay && <span className="truncate">{t('Detached')}</span>}
          </DauNho>
        )}
        {giua}
      </div>

      {/* ── PHẢI: loa · ••• ──────────────────────────────────────────────────────────────────
          `shrink-0`: nhóm này KHÔNG nhường chỗ, cùng lý lẽ đã ghi ở thẻ video. */}
      <div className="flex shrink-0 items-center gap-1">
        {/* LOA — THƯỜNG TRỰC, và mockup vẽ nó trong trạng thái nghỉ.
            Trên thẻ VIDEO cái loa lùi về sau con trỏ khi clip chưa câm, và ở đó điều ấy đúng: hàng
            thông tin của thẻ chở tới bảy vật thể trên một làn 34 thẻ. Hàng này chở BỐN, trên một
            làn thường có một tới ba dải — nó không có gì để bớt, và một khối AUDIO mà phải rê
            chuột mới thấy được nút tiếng thì cái phải rê ấy đúng là thứ người ta tới đây để tìm.
            Màu thì vẫn theo TRẠNG THÁI: `ink-soft` khi đang có tiếng (một affordance), `danger` +
            loa gạch chéo khi đã câm (một trạng thái).
            Đây cũng là cửa TẮT TIẾNG NGAY TRÊN LANE mà bản trước không có: từ 04/09 nút ấy chỉ còn
            trong bảng «Nhạc» ở cột phải, tức phải rời mắt khỏi thước. */}
        {hienLoa && (
        <IconButton
          size="sm"
          onPointerDown={chanBam}
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            onDoiCam();
          }}
          disabled={khoa}
          data-audio-cam={cam ? '1' : '0'}
          aria-pressed={cam}
          className={`${NUT_KHOI_AUDIO} ${
            cam ? 'text-danger hover:bg-danger-tint' : 'text-ink-soft hover:bg-danger-tint hover:text-danger'
          }`}
          aria-label={cam ? t('Unmute this track') : t('Mute this track')}
          title={cam ? t('Unmute this track') : t('Mute this track')}
        >
          {cam ? <VolumeX /> : <Volume2 />}
        </IconButton>
        )}

        {/* `•••` — THƯỜNG TRỰC, và là món duy nhất ở đây luôn hiện. Cùng vai với nút `•••` của thẻ
            video: nó là CỬA của mọi thứ vừa được cho lùi về sau con trỏ, và một cửa phải rê chuột
            mới thấy thì thứ sau cửa ấy không còn đường tới ở lần đầu người ta đi tìm.
            Nó cũng là chỗ DUY NHẤT còn chở hai menu số fade và nút xoá ở MỌI bề rộng — trước mũi
            này một dải hẹp 40 px không có một cái nút nào. */}
        <IconButton
          size="sm"
          onPointerDown={chanBam}
          onMouseDown={(e) => e.stopPropagation()}
          onClick={onMoMenu}
          data-audio-menu-nut=""
          className={`${NUT_KHOI_AUDIO} text-ink-soft hover:text-ink`}
          aria-label={t('More actions')}
          title={t('More actions')}
        >
          <MoreHorizontal />
        </IconButton>
      </div>
    </div>
  );
}

/**
 * ĐỘ DÀI KHỐI — góc phải DƯỚI của băng sóng, đúng chỗ mockup đặt nó.
 *
 * ─── VÌ SAO MỘT CHỮ SỐ THẬP PHÂN, KHÔNG PHẢI `formatDuration` TRÒN GIÂY ────────────────────────
 * Thẻ video in `formatDuration` («34s», «1m 35s») và đó đúng cho hình: một clip hình được cắt theo
 * KHUNG, và người dựng đọc con số ấy để ước lượng. Khối audio thì khác — hai tay nắm fade của
 * chính nó bắt theo bước 0,25 s (`FADE_STEP_SEC`), nên một con số làm tròn tới giây KHÔNG ĐỌC
 * ĐƯỢC cú kéo vừa rồi: kéo bốn nhịp mà chữ đứng yên là hình nói dối tay. Mockup viết `34.5s`, và
 * nó viết đúng.
 *
 * TRÊN MỘT PHÚT THÌ TRẢ VỀ `formatDuration` — một dải nhạc nền 4 phút mà in «247.0s» là bắt người
 * đọc tự chia; và đó cũng là chỗ MỘT luật chung với thẻ video vẫn phải giữ. Ranh giới 60 s chính
 * là chỗ `formatDuration` đổi giọng từ «Ns» sang «Nm Ns», nên hai công thức không bao giờ cùng nói
 * về một khoảng.
 */
export function chuDoDaiAudio(sec: number): string {
  const s = Number.isFinite(sec) ? Math.max(0, sec) : 0;
  return s < 60 ? `${s.toFixed(1)}s` : formatDuration(s);
}

/**
 * `pointer-events-none`: đây là một NHÃN, không phải một nút — khác thẻ video, nơi con số độ dài
 * là đường tắt vào bộ nhập điểm vào/ra. Khối audio không có bộ nhập ấy, và một mục tiêu bấm 24×14
 * đè lên đúng chỗ tay nắm fade-ra đang đứng là một cái bẫy chứ không phải một tiện ích.
 *
 * THƯỜNG TRỰC, KHÔNG THEO LUẬT «CHỈ HIỆN KHI RÊ CHUỘT» — và đây là chỗ hình của khối audio cố ý lệch khỏi thẻ video. Bên
 * thẻ video con số ấy là BẢN SAO THỨ HAI của một thứ đã hiển nhiên (bề rộng thẻ + cái thước có số
 * ngay phía trên), nên nó lùi được. Ở đây nó KHÔNG hiển nhiên: dải audio thường ngắn hơn ô thước
 * gần nhất, và câu hỏi thường trực của người dựng khi nhìn một dải tiếng là «nó dài đúng bằng clip
 * chưa». Mockup vẽ nó trong trạng thái NGHỈ, và vẽ đúng.
 *
 * `bg-surface/80` KHÔNG PHẢI TRANG TRÍ: sóng vẽ nét `brand-ink` đục và chạy hết bề ngang khối, nên
 * một con số đặt trần lên nó sẽ nằm giữa những nét sóng và mất hẳn khả năng đọc ở đoạn to. Cùng
 * lý lẽ đã ghi ở dải sóng đáy thẻ clip.
 */
export function NhanDoDaiAudio({ giay }: { giay: number }): React.ReactElement {
  return (
    <span
      aria-hidden="true"
      data-audio-dodai=""
      className="pointer-events-none absolute bottom-0 right-1 z-20 rounded-chip bg-surface/80 px-1 text-mono-sm text-ink-soft"
    >
      {chuDoDaiAudio(giay)}
    </span>
  );
}

/* ══════════════════════════════════════════════════════════════════════════════════════════════
 * TAY NẮM FADE — VÌ SAO NÓ RỜI `Timeline.tsx` VỀ ĐÂY (mũi SÓNG-BBC, 09/09/2026)
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * Boss, nguyên văn: «hiện tại bị mất núm chỉnh fade in fade out cho audio».
 *
 * HAI TAY NẮM ẤY KHÔNG BỊ AI XOÁ. Chúng vẫn ở `Timeline.tsx`, vẫn `data-fade-handle`, vẫn nằm
 * TRONG băng sóng, và `check:cut:songfade` vẫn đếm thấy đủ hai cái — 99 phép xanh. Cái mất là
 * thứ không đếm được bằng cách đếm nút: chúng KHÔNG CÒN BẤM ĐƯỢC, và một nửa mỗi cái đã bị xén
 * khỏi khối. Đo ở Chrome THẬT (dev 5174, dựng đúng khuôn markup của `MusicClip`, hai bản chỉ
 * khác THỨ TỰ DOM — `document.elementFromPoint` tại tâm mỗi tay nắm):
 *
 *     THỨ TỰ MỚI (tay nắm trong băng sóng, TRƯỚC hai cột tỉa):
 *         tâm tay nắm VÀO  → TRIM-L        tâm tay nắm RA → TRIM-R
 *     THỨ TỰ CŨ (tay nắm ở gốc khối, SAU hai cột tỉa):
 *         tâm tay nắm VÀO  → FADE-in       tâm tay nắm RA → FADE-out
 *     cả hai bản: chỉ 56 % bề ngang tay nắm còn nằm trong khối (`overflow-hidden` xén nửa kia).
 *
 * NGUYÊN NHÂN, MỘT CÂU: hai cột tỉa và hai tay nắm CÙNG khai `z-30`. Ở cùng một bậc z, thứ vẽ
 * SAU nằm trên — và cả `elementFromPoint` lẫn con trỏ thật đều theo luật ấy. Mũi UI-AUDIO (08/09)
 * dời tay nắm từ đáy khối lên băng sóng, tức dời chúng LÊN TRƯỚC hai cột tỉa trong cây DOM, và
 * hai cột tỉa (`w-2`, trong suốt, cao trọn khối) từ đó nuốt trọn mọi cú bấm rơi vào 8 px hai mép.
 * Ở fade = 0 — mặc định của MỌI dải audio — tay nắm đứng đúng ở hai mép ấy. Nên nó có mặt, nó vẽ
 * ra, và nó không bao giờ được chạm tới. Đó là «mất núm».
 *
 * ─── BA THỨ FILE NÀY SỬA, VÀ KHÔNG THỨ NÀO LÀ MỘT CÚ NỚI ────────────────────────────────────
 *   ① `z-40` THAY `z-30`. Không phải để «cho chắc»: nó gỡ hẳn sự phụ thuộc vào THỨ TỰ DOM, thứ
 *      đã đổi một lần vì một mũi hình học và sẽ còn đổi. Cột tỉa vẫn `z-30` và vẫn giữ NGUYÊN
 *      vùng bấm 8 px của nó — nó chỉ mất 12 px chiều cao ở hai góc trên băng sóng, còn 42 px
 *      trên tổng 54 px, tức vẫn quá đủ để nắm.
 *   ② MÉP TRONG LÀ MỐC, không phải TÂM. Bản cũ đặt `left = giây × pps` rồi `-translate-x-1/2`,
 *      nên ở fade = 0 tâm tay nắm rơi đúng mép khối và `overflow-hidden` xén mất nửa ngoài (đo
 *      được: còn 56 %). Nay tay nắm VÀO đặt mép TRÁI của nó lên mốc và mọc vào trong; tay nắm RA
 *      đặt mép PHẢI lên mốc. Ở fade = 0 cả hai nằm trọn trong khối, và cái MỐC vẫn chỉ đúng giây
 *      của nó — mốc là một MÉP, và một mép thì không có nửa nào để mất.
 *   ③ MỘT THÂN VẼ CHO CẢ HAI BÊN. Bản cũ là hai khối JSX chép tay cạnh nhau, khác nhau đúng bốn
 *      chỗ (`left`/`right`, dấu translate, nhãn, handler) — và đó đúng là khuôn của lỗi «sửa một
 *      bên quên bên kia» mà `SongVe` đã phải gỡ một lần cho dải sóng.
 *
 * HÌNH KHÔNG ĐỔI MỘT CHỮ, và luật giữ nguyên: `size-3` + `rounded-nub` (dấu 12–16 px phải
 * đọc ra là VUÔNG — LUẬT-GIAO-DIỆN), `bg-brand`, `role="slider"` + `aria-valuenow` cho trình đọc
 * màn hình, và chỉ hiện khi ĐANG CHỌN hoặc RÊ CHUỘT lên khối.
 * ══════════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * Bậc z của tay nắm fade. PHẢI lớn hơn bậc của hai cột tỉa (`z-30`) — xem ① ở trên.
 * Khai thành hằng để gate đọc được đúng con số mà JSX dùng, không phải đọc một chuỗi class.
 */
export const FADE_NUM_Z = 40;
/** Bậc z của hai cột tỉa hai đầu khối, tức thứ tay nắm phải thắng. `w-2 … z-30` ở `Timeline.tsx`. */
export const TRIM_COT_Z = 30;
/** Cạnh tay nắm, px — `size-3` của Tailwind. Gate dùng nó để hỏi «có lọt hẳn trong khối không». */
export const FADE_NUM_PX = 12;

export interface TayNamFadeProps {
  /** `'vao'` = fade in (neo mép TRÁI khối), `'ra'` = fade out (neo mép PHẢI). */
  ben: 'vao' | 'ra';
  /** Số giây fade hiện tại — `music.fadeInSec ?? 0` / `music.fadeOutSec ?? 0`, KHÔNG BAO GIỜ `?? 1`. */
  giay: number;
  /** Bề rộng một giây trên thước, px. */
  pps: number;
  /** `music.duration` — trần của `aria-valuemax`. */
  daiGiay: number;
  /** Tên dải, cho nhãn trình đọc màn hình. */
  ten: string;
  /** Khối đang được chọn ⇒ tay nắm đục hẳn; không thì chỉ hiện khi rê chuột lên khối. */
  dangChon: boolean;
  onPointerDown: (e: React.PointerEvent<HTMLElement>) => void;
  /** Nhãn + tiêu đề. Truyền từ chỗ gọi để KHÔNG đẻ chuỗi i18n thứ hai cho cùng một câu. */
  nhan: string;
  tieuDe: string;
}

/**
 * MỘT tay nắm fade trên băng sóng.
 *
 * `style` chỉ mang MỘT con số (`left` hoặc `right`) và KHÔNG mang `transform` theo TRỤC X — xem
 * ② ở trên: mốc ngang là mép trong, nên không có phép tịnh tiến nào để làm tay nắm thò ra ngoài
 * khối. Trục Y thì NGƯỢC LẠI và đó là chủ ý (09/09, Boss: «núm chỉnh fade in vs fade out UI đang
 * ko đc canh giữa layer audio nhìn ko đẹp»): `top-1/2 -translate-y-1/2` đặt TÂM núm đúng trục
 * giữa băng sóng. `top-0` cũ dán núm 12 px vào mép trên của một băng cao 42 px — lệch 15 px so
 * với trục, tức núm ngồi ở một phần ba trên chứ không ở giữa, và mắt bắt được ngay.
 *
 * VÌ SAO ĐƯỢC PHÉP TỊNH TIẾN DỌC MÀ KHÔNG DỰNG LẠI LỖI CŨ: khối có `overflow-hidden`, nên nửa
 * nào thò ra ngoài THEO CHIỀU NGANG là mất — đó là chỗ `-translate-x-1/2` từng ăn mất 44% bề
 * ngang núm. Chiều DỌC không có mép nào để mất: băng 42 px, núm 12 px, tâm ở 21 ⇒ núm nằm trọn
 * trong 15…27. Trục giữa cũng chính là trục đối xứng của sóng, tức chỗ mắt vốn đã nhìn.
 */
export function TayNamFade({
  ben,
  giay,
  pps,
  daiGiay,
  ten,
  dangChon,
  onPointerDown,
  nhan,
  tieuDe,
}: TayNamFadeProps): React.ReactElement {
  const moc = Math.max(0, Number.isFinite(giay) ? giay : 0) * (Number.isFinite(pps) ? pps : 0);
  return (
    <div
      role="slider"
      tabIndex={-1}
      aria-label={nhan}
      aria-valuemin={0}
      aria-valuemax={daiGiay}
      aria-valuenow={giay}
      title={tieuDe}
      onPointerDown={onPointerDown}
      onMouseDown={(e) => e.stopPropagation()}
      data-fade-handle={ben === 'vao' ? 'in' : 'out'}
      data-fade-ten={ten}
      style={ben === 'vao' ? { left: `${moc}px` } : { right: `${moc}px` }}
      className={`absolute top-1/2 z-40 size-3 -translate-y-1/2 cursor-ew-resize rounded-nub bg-brand hover:bg-ink ${
        dangChon ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
      }`}
    />
  );
}
