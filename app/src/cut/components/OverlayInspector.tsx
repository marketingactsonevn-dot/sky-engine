/**
 * CARD «OVERLAY» — cửa sửa NỘI DUNG, CHỮ, VỊ TRÍ & KÍCH THƯỚC của overlay đang chọn (Mũi O, 21/08;
 * chuẩn hoá 04/09).
 *
 * VÌ SAO PHẢI CÓ: `selectedOverlayId` từng chỉ nuôi viền chọn và phím Delete; `OverlayItem.text`
 * bị ghi đúng MỘT lần lúc tạo. Store đã có cửa ghi generic (`updateOverlay(id, Partial)`, mergeKey
 * `overlay:${id}` — gõ liên tục gộp thành MỘT bước undo); card này là cái UI còn thiếu.
 *
 * KHUÔN 04/09 (CHIỀU) = `BangThuocTinhClip.tsx`, mẫu Đại ca duyệt sáng nay — lệnh khi thử bản
 * dev: «panel Clip đã mới rồi thì các panel của layer audio, của Text, của Overlay cũng phải theo».
 * Header (tên · chip loại · nút xoá · «?»), rồi NĂM NHÓM khối chìm `bg-sunken` có tiêu đề, đúng
 * thứ tự người dựng làm việc:
 *   Nội dung → Chữ (cỡ, họ chữ, màu, canh) → Hộp chữ (kiểu có sẵn, xuống dòng theo hộp, tự co — HM-FC-19)
 *   → Vị trí & kích thước (X/Y %, xoay, mờ, cỡ ảnh)
 *   → Thời gian (vào/ra trên timeline) → Hiệu ứng (nền pill, viền, bóng).
 * `Disclosure` «Nâng cao» của sáng nay bị thay bằng nhóm «Hiệu ứng» mở thường trực: một nhóm gập
 * giữa bốn nhóm mở là nhóm duy nhất trông khác, và pill/viền/bóng là thứ người dựng chạm mỗi lần
 * đặt chữ lên hình. `data-overlay-nhom="noidung|chu|vitri|thoigian|hieuung"` là hợp đồng cho gate
 * `check:cut:stage`; mọi `data-overlay-*`/`data-caption-*` cũ giữ nguyên.
 * MỌI thanh trượt là primitive `Slider` (nhãn + số mono + rãnh) — không range trần, không tự vẽ.
 *
 * MỘT export component duy nhất (luật Fast Refresh); selector trả tham chiếu sẵn có trong store
 * (luật check-selectors — React #185 đã sập app 20/08).
 */
import React, { useEffect, useRef, useState } from 'react';
import { AlignCenter, AlignLeft, AlignRight, Clock, Diamond, Film, Image as ImageIcon, Lock, Move, Rows3, Scissors, Sparkles, Trash2, Type, Volume2 } from 'lucide-react';
import {
  Button,
  Callout,
  Card,
  Chip,
  Field,
  IconButton,
  InfoDot,
  Input,
  SectionLabel,
  Select,
  SegmentedControl,
  SettingRow,
  Slider,
  Switch,
} from './ui';
import { ColorPickerPopover, ColorSwatch } from '../../components/ColorPickerPopover';
import { useStore } from '../store/useStore';
import { CURATED_LUTS, lutLabel } from '../../lib/lutLibrary';
import { useT } from '../../lib/i18n';
import { NHAN_HOA_TRON, NHOM_HOA_TRON, coHoaTron, docHoaTron, hoaTronCua } from '../core/hoaTron';
import {
  CAPTION_ALIGNS,
  CAPTION_FONT_FAMILIES,
  CAPTION_FONT_STACKS,
  CAPTION_PILL_PRESETS,
  CAPTION_STROKE_PRESETS,
  CAPTION_TEXT_PRESETS,
  DEFAULT_IMAGE_HEIGHT_PERCENT,
  FONT_SIZE_MAX,
  FONT_SIZE_MIN,
  IMAGE_HEIGHT_MIN,
  ROTATION_MAX,
  ROTATION_MIN,
  STROKE_WIDTH_MAX,
  STROKE_WIDTH_MIN,
  captionStyleOf,
  coNhinThayDoi1,
  imageHeightCeiling,
  rotationOf,
  tranSliderCo,
} from './overlayStage';
import { LUAT_CO_MOI, coDongKhiGhi, coPhuKhung, coVuaKhung, laDoi2, lenDoi2, tranCoCua } from '../core/coKhungHinh';
import { coChuTinh } from '../core/coChu';
import { BangMatNaLop } from './BangMatNaLop';
import { ChonKieuNoi } from './ChonKieuNoi';
import { NhomChuyenDong } from './NhomChuyenDong';
import { NhomHopChu } from './NhomHopChu';
import { coGianChuyenDong } from '../core/chuyenDongMau';
import { useImageAspect } from '../hooks/useImageAspect';
import { chuanHoa as chuanHoaMoc, coMoc, giaTriTai } from '../core/duongCong';
import { giayClipTaiGiayNguon, giayNguonTaiGiayClip, rateCuaClip, tocDoHangSo, TOC_DO_MIN, TOC_DO_MAX } from '../core/tocDo';
import { DO_DAI_TOI_THIEU, doDaiFileBroll, giayCuoiTrongFile, giayDungHinh, quaHetFileBroll, tranTiaPhaiBroll, vaCatVeHetFile } from '../core/doDaiBroll';
import { banVaTiengBroll, tiengBrollCua } from '../core/tiengBroll';
import { trackCua, trackKhoa } from '../core/track';
import type { KenhDuongCong } from '../core/duongCong';
import type { CaptionAlign, CaptionFontFamily, OverlayItem } from '../types';

/**
 * CỤM MÀU CỦA INSPECTOR — bộ chọn màu đầy đủ TRÊN, dải ô nhanh DƯỚI (FC-11 · sửa 05/09, mục 2.10).
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO ĐỔI: «bị bóp và méo» là một phép đo, không phải một cảm giác
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Bản trước xếp NGANG: dải ô `flex-1` bên trái, `<div className="w-28">` bọc
 * `ColorPickerPopover` bên phải. Hai hỏng cùng lúc, và cái thứ hai là cái Đại ca thấy:
 *
 *   1. NÚT MỞ 112px. Nút ấy chứa ô màu 20 + tên + mã hex + mũi tên trong 112px trừ đệm — tên
 *      bị `truncate` gần hết, mã hex đứng sát mũi tên. Đó là phần «bị bóp».
 *   2. CẢ BẢNG MÀU CŨNG 112px. `ColorPickerPopover` neo `left-0 right-0`, tức nó rộng ĐÚNG BẰNG
 *      NÚT MỞ — luật ấy viết sẵn ở đầu file nó («đặt nút mở trên một hàng chiếm trọn bề rộng;
 *      nhét nó vào một ô flex 80px thì popover cũng chỉ 80px»). Ô vuông S-V là `aspect-square`,
 *      nên bảng màu tụt xuống còn 112×112 — dưới ngưỡng đặt được một bậc bằng chuột. Đó là phần
 *      «méo», và nó là hỏng CHỨC NĂNG chứ không phải hỏng thẩm mỹ.
 *
 * Nên xếp DỌC: mỗi thứ một dòng trọn bề rộng. Không control nào phải nhường bề ngang cho control
 * kia, và popover trở lại đúng khổ nó có ở Retouch.
 *
 * Ô màu nhanh nay là `<ColorSwatch>` — CHÍNH component mà popover dùng cho hai dải mẫu bên trong
 * nó. Trước 05/09 hai dải ô màu nằm cách nhau 8px trên cùng một hàng mà khác nhau cả ba thứ: 20px
 * vs 24px, `rounded-full` vs `rounded-tick`, báo chọn bằng `ring-2` vs bằng một CHẤM ở giữa. Móc
 * gate (`data-colour-row` / `data-colour-swatch` + `aria-pressed`, `check:cut:stage`) giữ nguyên.
 *
 * `compact`: nhãn đã do `<Field>` in ở trên, nên nút mở không in lại tên — nó vào `aria-label` và
 * `title`. Xem `ColorPickerProps.compact`.
 */
/**
 * ĐỘ DÀI FILE B-ROLL — một dòng và, khi cần, một lời báo (HM-FC-31). Đứng ngay dưới ô «Đọc từ
 * giây», cạnh đúng hai ô sửa được chuyện này.
 *
 *   · đo được, hợp lệ   ⇒ một dòng chú thích: file dài bao nhiêu, lớp đang dùng tới đâu — người dựng
 *                         biết còn bao nhiêu để kéo mà không phải thử;
 *   · đang dài quá file ⇒ Callout cảnh báo + nút «Cắt về hết file» (một bước undo; KHÔNG tự chạy — dự
 *                         án cũ phải được BÁO, không bị cắt lén). Cùng lời với «Ends past the end of the
 *                         source» của thẻ clip, cùng ý «đoạn sau là khung đứng hình»;
 *   · không đọc được    ⇒ Callout trung tính: mép phải không được kẹp theo file;
 *   · chưa đo           ⇒ im lặng (hàng đo lười đang chạy, vài chục ms).
 * Callout `bg-surface`: nó nằm TRONG khối chìm `bg-sunken` của nhóm Thời gian — nền mặc định của
 * Callout trùng màu khối và chìm mất.
 */
function DoDaiFileBroll({ overlay, onCatVeHetFile }: { overlay: OverlayItem; onCatVeHetFile: () => void }) {
  const t = useT();
  const f = overlay.sourceDurationSec;
  if (f === undefined) return null;
  if (!(f > 0)) {
    return (
      <Callout tone="neutral" size="sm" className="bg-surface" data-broll-khong-do="">
        {t('Could not read the length of this file, so the clip is not held to it.')}
      </Callout>
    );
  }
  if (quaHetFileBroll(overlay)) {
    const catDuoc = vaCatVeHetFile(overlay) !== null;
    return (
      <Callout
        tone="warn"
        size="sm"
        className="bg-surface"
        data-broll-qua-file={giayDungHinh(overlay).toFixed(2)}
        title={t('Runs past the end of its file')}
        actionsBelow
        actions={
          catDuoc ? (
            <Button size="sm" icon={<Scissors />} data-broll-cat-het-file="" onClick={onCatVeHetFile}>
              {t('Trim to file end')}
            </Button>
          ) : undefined
        }
      >
        {catDuoc
          ? t('The file is {length}s long, so the last {seconds}s of this clip is a frozen frame.', {
              length: chuGiay(f),
              seconds: chuGiay(giayDungHinh(overlay)),
            })
          : t('Start in file is past the end of the file ({length}s) - lower it to show real footage.', { length: chuGiay(f) })}
      </Callout>
    );
  }
  return (
    <p className="text-caption text-ink-soft" data-broll-do-dai-file={f}>
      {t('File length {length}s - this clip plays up to {used}s', {
        length: chuGiay(f),
        used: chuGiay(Math.min(f, giayCuoiTrongFile(overlay))),
      })}
    </p>
  );
}

function ColourRow({
  value,
  presets,
  label,
  onPick,
  testId,
}: {
  value: string;
  presets: readonly string[];
  label: string;
  onPick: (hex: string) => void;
  testId: string;
}) {
  return (
    <div className="flex flex-col gap-2" data-colour-row={testId}>
      <ColorPickerPopover compact label={label} value={value} onChange={(hex) => onPick(hex)} />
      {/* `gap-1` (4px) và ô 24px: cùng hai con số với dải mẫu bên trong popover, nên hai dải đọc
          ra là một thứ. `flex-wrap` chứ không lưới cột cố định — cột inspector co được. */}
      <div className="flex flex-wrap items-center gap-1">
        {presets.map((hex) => (
          <ColorSwatch
            key={hex}
            hex={hex}
            name={label}
            selected={hex.toLowerCase() === value.toLowerCase()}
            onPick={onPick}
            data-colour-swatch={hex}
          />
        ))}
      </div>
    </div>
  );
}

/** Cùng ba chuỗi với `BangThuocTinhClip.tsx` — hai file, một hình; đổi ở đây thì đổi cả bên ấy. */
const LOP_NHOM = 'flex flex-col gap-2 rounded-card bg-sunken p-3';
const LOP_TIEU_DE_NHOM = 'text-body-md text-ink';
const LOP_HANG_TREN_NEN_CHIM = 'hover:bg-surface';
/** Số trong ô giây: hai chữ số lẻ, không in đuôi float của phép trừ. */
const chuGiay = (giay: number) => String(Math.round(giay * 100) / 100);

/**
 * KÊNH NÀO CÓ NÚT MỐC, theo HỌ của lớp phủ (FC-2 mũi B8/B9, 11/09).
 *
 * Caption KHÔNG có `xoay`, và đó không phải một thiếu sót: chữ được app vẽ SẴN nghiêng vào một
 * PNG (xem `TextAddIn.rotationDeg`), nên một góc đổi theo giờ sẽ phải vẽ lại tấm PNG ấy mỗi
 * khung — một việc khác hẳn về bản chất với các kênh kia. Bày một núm không nung được là đúng
 * thứ luật «bấm cái nút không nên tồn tại» cấm.
 *
 * Caption CÓ `co` từ HM-FC-33 — mở chỉ sau khi đường xuất nung được nó: PNG vẽ ở ĐỈNH
 * đường cong, ffmpeg thu theo hệ số (`core/coChu.ts`). Đơn vị = đơn vị ô «Cỡ chữ» (px@720), nên
 * nút mốc đứng cạnh chính thanh ấy, trong nhóm Chữ.
 */
type HangKenh = { kenh: KenhDuongCong; nhan: string; doc: (ov: OverlayItem) => number };
const KENH_CUA = (ho: OverlayItem['type'], t: (khoa: string) => string): HangKenh[] => {
  const chung: HangKenh[] = [
    { kenh: 'x', nhan: t('X (%)'), doc: (ov) => ov.positionX },
    { kenh: 'y', nhan: t('Y (%)'), doc: (ov) => ov.positionY },
    { kenh: 'mo', nhan: t('Opacity'), doc: (ov) => ov.opacity ?? 1 },
  ];
  if (ho === 'text') return [...chung, { kenh: 'co', nhan: t('Font size'), doc: (ov) => coChuTinh(ov) }];
  return [
    ...chung,
    { kenh: 'xoay', nhan: t('Rotation'), doc: (ov) => rotationOf(ov) },
    // CỠ của họ KHUNG HÌNH (ảnh, B-roll) là `heightPercent` — % khung, khác đơn vị cỡ chữ ở trên.
    { kenh: 'co', nhan: t('Size'), doc: (ov) => ov.heightPercent ?? DEFAULT_IMAGE_HEIGHT_PERCENT },
  ];
};

export const OverlayInspector: React.FC = () => {
  const t = useT();
  // `find` trả tham chiếu sẵn có trong mảng store — hợp check-selectors.
  const overlay = useStore((s) => s.overlays.find((o) => o.id === s.selectedOverlayId) ?? null);
  const updateOverlay = useStore((s) => s.updateOverlay);
  const beginHistoryTransaction = useStore((s) => s.beginHistoryTransaction);
  const endHistoryTransaction = useStore((s) => s.endHistoryTransaction);
  const deleteOverlay = useStore((s) => s.deleteOverlay);
  const overlayInspectNonce = useStore((s) => s.overlayInspectNonce);
  /* ĐƯỜNG CONG (FC-2 mũi B8/B9, 11/09) — đầu phát là hệ quy chiếu của mọi thao tác mốc. */
  const datMoc = useStore((s) => s.datMoc);
  const xoaMoc = useStore((s) => s.xoaMoc);
  const doiKieuMoc = useStore((s) => s.doiKieuMoc);
  const dauPhat = useStore((s) => s.currentTime);
  const tracks = useStore((s) => s.tracks);
  const overlayId = overlay?.id ?? null;
  /* FC-07: trần hiệu dụng của slider ảnh — ảnh ngang bị trần bề ngang kẹp. */
  const frameW = useStore((s) => s.probe?.video?.width ?? 0);
  const frameH = useStore((s) => s.probe?.video?.height ?? 0);
  const laBroll = overlay?.type === 'video';
  /* LỚP HIỆU CHỈNH không có hình học nào để cho chạy — không vị trí, không cỡ, không góc xoay.
     Chú thích của nhóm «Chuyển động» đã nói thế từ đầu, nhưng không ai LỌC theo `type`, nên
     CutWorkspace render cả `BangLopDieuChinh` LẪN `OverlayInspector` cho một lớp hiệu chỉnh và
     nó nhận đủ bốn kênh mốc — không kênh nào tới được file ra (nhánh `adjust` của exporter
     không gọi `duongCongCua`). Bốn nút chết, đúng thứ luật «bấm cái nút không nên tồn tại» cấm. */
  const laLopDieuChinh = overlay?.type === 'adjust';
  const imageAspect = useImageAspect(
    overlay?.type === 'image' || laBroll ? overlay.contentUrl : null,
    laBroll ? 'video' : 'image',
  );
  const frameAspect = frameW > 0 && frameH > 0 ? frameW / frameH : 16 / 9;
  /* THANG CỠ LUÔN LÀ THANG ĐỜI 2 (13/09). Lớp đời 1 lên đời ở cú ghi đầu tiên (`ghiCo`), nên núm
     phải cho kéo tới trần mới ngay từ lần đầu — hiện thang cũ 60 % rồi đổi thang giữa cú kéo là núm
     nhảy dưới ngón tay. Con số núm HIỂN THỊ của lớp đời 1 là cỡ NHÌN THẤY (kẹp theo trần cũ), đúng
     con số `lenDoi2` sẽ ghi. */
  /* Cỡ ĐỘNG (kênh cỡ có đường cong) còn trần ngang 400 % của hộp `pad`; cỡ TĨNH thì không — xem
     `core/coKhungHinh.ts`. Thang và nút «Lấp đầy» là người GHI, nên hỏi trần của lời ghi
     (`coDongKhiGhi`: kênh đã có mốc ⇒ trần động), không hỏi dáng đường cong trước lời ghi. */
  const coDongLop = coDongKhiGhi(overlay);
  const imageCeiling = imageHeightCeiling(frameAspect, imageAspect, LUAT_CO_MOI, coDongLop);
  const imageCapped = coDongLop && imageCeiling < tranSliderCo({ luatCo: LUAT_CO_MOI }, true);
  /* MỘT CÚ KÉO = MỘT BƯỚC UNDO (soát chéo 13/09). Lên đời ở nhịp đầu là hai lời ghi (bản vá đời +
     số cỡ), và bản đầu gói chúng trong một giao dịch ĐÓNG NGAY — `endHistoryTransaction` đặt lại cửa
     sổ gộp nên các nhịp sau thành bước thứ hai: Cmd+Z lần một để lại lớp đời 2 ở cỡ của nhịp đầu.
     Nay giao dịch mở ở nhịp đầu và đóng ở `onCommit` của thanh (chuột nhả / phím nhả). */
  const giaoDichCoRef = useRef(false);
  const dongGiaoDichCo = () => {
    if (!giaoDichCoRef.current) return;
    giaoDichCoRef.current = false;
    endHistoryTransaction();
  };
  const idLopCo = overlay?.id;
  useEffect(
    () => () => {
      // Đổi lớp / rời bảng giữa cú kéo (không có `onCommit`): không để giao dịch treo.
      if (!giaoDichCoRef.current) return;
      giaoDichCoRef.current = false;
      endHistoryTransaction();
    },
    [idLopCo, endHistoryTransaction],
  );
  const coNhinThay = overlay && !laDoi2(overlay) ? coNhinThayDoi1(frameAspect, imageAspect) : Number.POSITIVE_INFINITY;
  const coVua = coVuaKhung(frameAspect, imageAspect);
  const coPhu = coPhuKhung(frameAspect, imageAspect);

  /* LỘ DIỆN KHI ĐƯỢC CHỌN (Mũi M3 21/08 → sửa 05/09, feedback R2 mục 1): CHỈ cuộn card vào tầm
     nhìn; tiêu đề đổi theo overlay là dấu hiệu còn lại. Bản 21/08 còn bật `ring-2 ring-brand` rồi
     tắt sau 900 ms «để mắt bắt được panel đã đổi» — nhưng effect này chạy theo `[overlayId]`, tức
     MỌI cú chọn bằng chuột / chuyển lớp / điều hướng tự động đều nháy một viền trang trí có hẹn
     giờ quanh cả Card (Đại ca chụp được ở mép tiêu đề và mép dưới khối Timing — CÙNG một viền,
     Card này `shadow-none` nên ring là đường duy nhất lộ ra). Bỏ hẳn, không thay bằng timer
     ngắn hơn. Bàn phím vẫn có `:focus-visible` toàn cục (index.css) và `focus-visible:border-brand`
     của ô nhập. `requestOverlayInspect` (nháy đúp trên stage) còn đặt con trỏ vào textarea. */
  const cardRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (!overlayId) return;
    const el = cardRef.current;
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }, [overlayId]);
  /* TIÊU ĐỀ = TÊN ĐỌC ĐƯỢC, bấm là sửa (cùng khuôn `BangThuocTinhClip`, luật 2.7): tên người dựng
     đặt (`name`) → không có thì «Ảnh n» / chính câu chữ. Tên FILE ảnh (UUID dài) không còn là tiêu
     đề — nó ở nhóm Nội dung và tooltip thẻ. Đổi overlay là đóng ô. `overlays` là mảng sẵn trong
     store (check:selectors); số thứ tự tính ngoài selector. */
  const [dangSuaTen, datDangSuaTen] = useState(false);
  const [banNhapTen, datBanNhapTen] = useState('');
  useEffect(() => {
    datDangSuaTen(false);
  }, [overlayId]);
  /* Ô XEM NHỎ CỦA NHÓM «NỘI DUNG» ĐÃ HỎNG CHƯA (C49, 12/09).
   *
   * Ô ấy là một `<img>` trỏ thẳng vào file — kể cả khi lớp phủ là B-ROLL. Đo bằng WKWebView thật
   * (probe Swift, file dựng bằng ffmpeg sidecar): `<img src=t.mp4>` NẠP ĐƯỢC (naturalWidth 320 —
   * WebKit rút khung đầu), còn `<img src=t.mkv>` bắn `error`. Không có handler thì chỗ ấy là một
   * biểu tượng ảnh vỡ, không một chữ — cùng kiểu im lặng mà mũi này đi chữa ở sân khấu. Cờ này
   * reset theo FILE (`contentUrl`), không theo lớp phủ: đổi file cho cùng một lớp phải cho ô ấy
   * một cơ hội nạp lại. Cùng khuôn `anhHong` của thẻ trên thước (Timeline.tsx). */
  const [oXemHong, datOXemHong] = useState(false);
  useEffect(() => datOXemHong(false), [overlay?.contentUrl]);
  const overlays = useStore((s) => s.overlays);
  useEffect(() => {
    if (overlayInspectNonce === 0 || !overlayId) return;
    // Sau commit: sidebar có thể vừa được bung ra trong cùng lượt — để một nhịp rồi mới focus.
    const timer = window.setTimeout(() => {
      const ta = textRef.current;
      if (ta) {
        ta.focus();
        ta.select();
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [overlayInspectNonce, overlayId]);

  if (!overlay) return null;

  const isText = overlay.type === 'text';
  // Kiểu chữ hiệu dụng — cùng hàm preview/rasteriser đọc (FC-11).
  const style = captionStyleOf(overlay);
  const soThuTuAnh = overlays.filter((o) => o.type !== 'text').findIndex((o) => o.id === overlay.id) + 1;
  const tenHienThi =
    overlay.name?.trim() ||
    (isText
      ? overlay.text?.trim() || t('Text overlay')
      : laBroll
        ? overlay.text?.trim() || t('B-roll {n}', { n: soThuTuAnh })
        : t('Image {n}', { n: soThuTuAnh }));
  /** Ghi tên khi rời ô; rỗng = xoá tên riêng (về mặc định); không đổi thì không ghi (không dơ history). */
  const ghiTen = () => {
    const ten = banNhapTen.trim();
    if (ten !== (overlay.name ?? '')) updateOverlay(overlay.id, { name: ten || undefined });
  };

  /* ═══ MỘT NÚM, HAI CHẾ ĐỘ (FC-2 mũi B9, 11/09) ══════════════════════════════════════════
     Kênh CHƯA có mốc: núm ghi vào trường tĩnh, y như trước mũi này.
     Kênh ĐÃ có mốc: núm ghi vào MỐC TẠI ĐẦU PHÁT (tạo mốc nếu chưa có).

     Không có vế thứ hai thì mũi này đẻ ra đúng thứ mà luật «bấm cái nút không nên tồn tại» cấm:
     một lớp phủ đang chạy đường cong, người dựng kéo slider X, con số trong ô đổi — và trên màn
     hình KHÔNG GÌ nhúc nhích, vì chuỗi lọc đọc mốc chứ không đọc `positionX`. */
  /* «CÓ MỐC», không phải «có cong» — xem hợp đồng ở `coMoc` (core/duongCong.ts). Hỏi `laPhang`
     ở đây là ngay sau khi bấm «đặt mốc» (hai mốc cùng giá trị) núm lại ghi vào trường tĩnh, và
     cái mốc vừa đặt thành vô nghĩa. Đường XUẤT thì vẫn hỏi `laPhang`, và vẫn đúng. */
  const hangLopPhu = tracks.filter((tr) => tr.kind === 'overlay');
  const hangCuaLop = trackCua(overlay, tracks, 'overlay');
  /* HÀNG LỚP PHỦ KHOÁ (B-T2, 25/09) — cùng luật bảng Nhạc (R05): store đã chặn mọi bản vá; ở đây MỘT
     `<fieldset disabled>` tắt mọi ô/nút/thanh bên trong, nút đổi tên + nút Xoá ở đầu bảng tắt theo, lời nhắc nói vì sao. */
  const khoa = trackKhoa(tracks, overlay.trackId, 'overlay');
  const dangDong = (kenh: KenhDuongCong) => coMoc(overlay.duongCong?.[kenh]);
  const tTaiDauPhat = dauPhat - overlay.startTime;
  const ghiKenh = (kenh: KenhDuongCong, giaTri: number, tinh: Partial<OverlayItem>) => {
    if (dangDong(kenh)) datMoc(overlay.id, kenh, tTaiDauPhat, giaTri);
    else updateOverlay(overlay.id, tinh);
  };
  /**
   * GHI CỠ khung hình phủ — đưa lớp đời 1 lên đời 2 TRƯỚC (từ cỡ nhìn thấy) rồi mới ghi số mới, gộp
   * một bước undo. Lớp đã đời 2 ⇒ `lenDoi2` rỗng ⇒ đúng một `ghiKenh` như mọi núm khác.
   * `viTri` (nút Vừa khung / Lấp đầy) còn đặt tâm về giữa khung trong cùng bước ấy.
   */
  const ghiCo = (giaTri: number, viTri?: { x: number; y: number }) => {
    const kep = Math.min(giaTri, imageCeiling);
    const lenDoi = lenDoi2(overlay, coNhinThayDoi1(frameAspect, imageAspect));
    const coLenDoi = Object.keys(lenDoi).length > 0;
    if (viTri) {
      // Nút Vừa khung / Lấp đầy: một cú bấm, trọn trong một giao dịch đóng ngay.
      beginHistoryTransaction('Resize overlay');
      if (coLenDoi) updateOverlay(overlay.id, lenDoi);
      ghiKenh('co', kep, { heightPercent: kep });
      ghiKenh('x', viTri.x, { positionX: viTri.x });
      ghiKenh('y', viTri.y, { positionY: viTri.y });
      endHistoryTransaction();
      return;
    }
    if (coLenDoi && !giaoDichCoRef.current) {
      giaoDichCoRef.current = true;
      beginHistoryTransaction('Resize overlay');
    }
    if (coLenDoi) updateOverlay(overlay.id, lenDoi);
    ghiKenh('co', kep, { heightPercent: kep });
  };
  /** Con số núm phải HIỂN THỊ: giá trị tại đầu phát khi kênh động, trường tĩnh khi không. */
  const docKenh = (kenh: KenhDuongCong, tinh: number) =>
    dangDong(kenh) ? giaTriTai(chuanHoaMoc(overlay.duongCong?.[kenh]), tTaiDauPhat, tinh) : tinh;

  const nutMoc = (kenh: KenhDuongCong) => {
    const cauHinh = KENH_CUA(overlay.type, t).find((k) => k.kenh === kenh);
    if (!cauHinh || laLopDieuChinh) return null;
    const moc = chuanHoaMoc(overlay.duongCong?.[kenh]);
    const mocGan = moc.find((d) => Math.abs(d.tSec - tTaiDauPhat) < 0.5);
    return (
      <span className="inline-flex items-center" data-overlay-kenh={kenh}
        data-overlay-somoc={moc.length}
        data-overlay-mocngoai={moc.filter((d) => d.tSec < 0 || d.tSec > overlay.duration).length}>
        {/* KIỂU CHUYỂN ĐỘNG của đoạn dưới đầu phát (HM-FC-09) — chỉ khi kênh đã có mốc: kênh tĩnh không có
            đoạn nào để đổi, và một nút tắt thường trực ở mọi hàng là tiếng ồn. */}
        {coMoc(moc) ? (
          <ChonKieuNoi diem={moc} tSec={tTaiDauPhat} nhanKenh={cauHinh.nhan} gocGiay={overlay.startTime}
            hook={{ 'data-overlay-kieu': kenh }}
            onChon={(chon) => doiKieuMoc(overlay.id, kenh, tTaiDauPhat, chon)} />
        ) : null}
        <IconButton size="sm" variant="ghost"
          disabled={tTaiDauPhat < 0 || tTaiDauPhat > overlay.duration}
          aria-label={mocGan ? t('Remove keyframe') : t('Add keyframe')}
          title={mocGan ? t('Remove keyframe') : t('Add keyframe')}
          data-overlay-moc={kenh} aria-pressed={!!mocGan}
          onClick={() => mocGan
            ? xoaMoc(overlay.id, kenh, tTaiDauPhat)
            : datMoc(overlay.id, kenh, tTaiDauPhat, docKenh(kenh, cauHinh.doc(overlay)))}>
          {mocGan ? <Diamond className="fill-current text-brand" /> : <Diamond />}
        </IconButton>
      </span>
    );
  };

  /** X/Y gõ tay: rỗng thì để yên, số thì kẹp 0..100 rồi ghi thẳng — cùng đơn vị % với cú kéo. */
  const ghiViTri = (truc: 'positionX' | 'positionY', chu: string) => {
    if (chu.trim() === '') return;
    const so = Number(chu);
    if (!Number.isFinite(so)) return;
    const kep = Math.min(100, Math.max(0, so));
    ghiKenh(truc === 'positionX' ? 'x' : 'y', kep, truc === 'positionX' ? { positionX: kep } : { positionY: kep });
  };

  /** Vào/Ra trên timeline (giây), ghi khi rời ô. Ra ≤ Vào là một độ dài ÂM — từ chối, không kẹp
      thành 0,1 s rồi im lặng; kéo pill trên lane overlay vẫn là cách làm bằng mắt. */
  const ghiThoiGian = (o: 'vao' | 'ra', chu: string) => {
    if (chu.trim() === '') return;
    const so = Number(chu.replace(',', '.'));
    if (!Number.isFinite(so)) return;
    if (o === 'vao') {
      const batDau = Math.max(0, so);
      if (batDau !== overlay.startTime) updateOverlay(overlay.id, { startTime: batDau });
      return;
    }
    /* HM-FC-31: B-roll không dài quá phần file còn lại — cùng trần với tay tỉa trên thước (`+∞` với ảnh/chữ
       và B-roll chưa đo ⇒ y như trước). Phần file còn lại ngắn hơn sàn 0,1 s thì sàn nhường trần. */
    const tran = tranTiaPhaiBroll(overlay);
    const dai = Math.min(so - overlay.startTime, tran);
    if (dai < Math.min(DO_DAI_TOI_THIEU, tran)) return;
    if (dai !== overlay.duration) updateOverlay(overlay.id, { duration: dai });
  };

  /**
   * Ô vừa gõ của B-roll có thể bị KẸP về đúng con số đang có (gõ 10 s cho một file 4 s đã ở hết file) —
   * khi ấy store không đổi, `key` của ô không đổi, và ô cứ đứng đó hiện «10». Đọc lại store và viết con số
   * thật vào ô. Chỉ B-roll: ảnh/chữ giữ nguyên hành vi cũ của hai ô.
   */
  const hienLaiSoThat = (el: HTMLInputElement, lay: (ov: OverlayItem) => number) => {
    if (!laBroll) return;
    const moi = useStore.getState().overlays.find((o) => o.id === overlay.id);
    if (moi) el.value = chuGiay(lay(moi));
  };

  /** «Cắt về hết file» (HM-FC-31) — một cú, một bước undo; KHÔNG bao giờ tự chạy. */
  const catVeHetFile = () => {
    const va = vaCatVeHetFile(overlay);
    if (va) updateOverlay(overlay.id, va);
  };

  /* Hai công tắc là `SettingRow`; cái nút mang `data-caption-*-toggle` (gate `check:cut:stage`
     tra) là control bên phải — hook giữ nguyên tên, hàng vẫn là một hàng thiết lập chung. */
  const nutPill = (
    <button
      type="button"
      onClick={() => updateOverlay(overlay.id, { pill: !style.pill })}
      aria-pressed={style.pill}
      aria-label={t('Background pill')}
      data-caption-pill-toggle
      className="inline-flex rounded-control"
    >
      <Switch name="" on={style.pill} />
    </button>
  );
  const nutBong = (
    <button
      type="button"
      onClick={() => updateOverlay(overlay.id, { shadow: !style.shadow })}
      aria-pressed={style.shadow}
      aria-label={t('Drop shadow')}
      data-caption-shadow-toggle
      className="inline-flex rounded-control"
    >
      <Switch name="" on={style.shadow} />
    </button>
  );

  return (
    <Card
      ref={cardRef}
      data-overlay-inspector
      padding="sm"
      /* KHÔNG ring, KHÔNG transition-shadow: viền chọn có hẹn giờ đã bỏ (05/09) — xem chú thích cardRef. */
      className="bg-transparent shadow-none"
      /* TIÊU ĐỀ LÀ DANH TÍNH, nói MỘT lần (nhãn trên đầu cột đã in «Lớp phủ»): tên đọc được, bấm là
         sửa — cùng nút/ô của `BangThuocTinhClip`. Không bao giờ rỗng. Ô để trống = giữ tên mặc định. */
      title={
        dangSuaTen ? (
          <Input
            size="sm"
            type="text"
            autoFocus
            aria-label={t('Overlay name')}
            data-overlay-ten-o
            value={banNhapTen}
            placeholder={tenHienThi}
            onChange={(e) => datBanNhapTen(e.target.value)}
            onBlur={() => {
              ghiTen();
              datDangSuaTen(false);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur();
              if (e.key === 'Escape') {
                datBanNhapTen(overlay.name ?? '');
                datDangSuaTen(false);
              }
            }}
          />
        ) : (
          <button
            type="button"
            data-overlay-ten
            disabled={khoa}
            title={t('Click to rename')}
            aria-label={t('Overlay name')}
            onClick={() => {
              datBanNhapTen(overlay.name ?? '');
              datDangSuaTen(true);
            }}
            className="-mx-1 block max-w-[calc(100%+0.5rem)] truncate rounded-chip px-1 text-left hover:bg-sunken focus-visible:bg-sunken"
          >
            {tenHienThi}
          </button>
        )
      }
      tooltip={overlay.text?.trim() || undefined}
      actions={
        <>
          <Chip size="micro" tone={isText ? 'blue' : 'amber'} icon={isText ? <Type /> : laBroll ? <Film /> : <ImageIcon />}>
            {isText ? t('Text') : laBroll ? t('B-roll') : t('Image')}
          </Chip>
          <IconButton
            variant="ghost"
            size="sm"
            onClick={() => deleteOverlay(overlay.id)}
            disabled={khoa}
            data-overlay-inspector-xoa=""
            className="cursor-pointer text-ink-mute hover:bg-danger-tint hover:text-danger"
            title={t('Delete this overlay')}
            aria-label={t('Delete this overlay')}
          >
            <Trash2 />
          </IconButton>
          <InfoDot label={t('About this overlay')} align="end">
            {t('What it says, how the letters look, where it sits and when it shows. Drag and resize it on the picture; move it in time on the overlay lane.')}
          </InfoDot>
        </>
      }
    >
      {/* `gap-3` = 12 px GIỮA các nhóm; TRONG nhóm là `gap-2` = 8 px (`LOP_NHOM`) — cùng hai bậc
          với bảng Clip; hai bậc khác nhau là thứ làm mắt đọc ra «nhóm» trước khi đọc chữ.
          `<fieldset>` chứ không `<div>`: hàng khoá tắt CẢ bảng bằng một công tắc (xem `khoa` ở trên). */}
      <fieldset
        disabled={khoa}
        data-overlay-fieldset=""
        data-overlay-khoa={khoa ? '1' : undefined}
        className="m-0 flex min-w-0 flex-col gap-3 border-0 p-0"
      >
        {khoa && (
          <div className="flex items-start gap-1.5 rounded-control bg-warn-tint px-2 py-1 text-caption text-warn-ink">
            <Lock className="size-3.5 shrink-0" />
            <span>{t('This layer sits on a locked row. Unlock the row to edit it.')}</span>
          </div>
        )}
        {/* ── NỘI DUNG ────────────────────────────────────────────────────────────────────── */}
        {isText ? (
          <section className={LOP_NHOM} data-overlay-nhom="noidung">
            <SectionLabel
              className={LOP_TIEU_DE_NHOM}
              icon={<Type />}
              info={t('Double-click the text on the picture to edit it; drag a corner handle to resize.')}
            >
              {t('Content')}
            </SectionLabel>
            {/* Ghi thẳng mỗi onChange: history gộp cả tràng gõ phím thành một bước undo nhờ
                mergeKey `overlay:${id}`. `text-body` chứ không mono: đây là câu chữ lên hình. */}
            <textarea
              ref={textRef}
              id="overlay-inspector-text"
              aria-label={t('Content')}
              rows={2}
              value={overlay.text ?? ''}
              onChange={(e) => updateOverlay(overlay.id, { text: e.target.value })}
              /* Chữ mặc định lúc tạo nay RỖNG (C-04, 05/09 đêm) — placeholder là chữ UI, đi qua t();
                 cùng chuỗi mà stage vẽ mờ cho lớp chưa gõ (VideoPlayer). */
              placeholder={t('Enter text')}
              className="w-full min-w-0 resize-none rounded-control border border-hairline bg-surface p-3 text-body text-ink outline-none transition-colors placeholder:text-ink-soft focus-visible:border-brand"
            />
          </section>
        ) : (
          /* Ảnh: «nội dung» là chính file — một ô xem nhỏ + tên file, để biết mình đang chỉnh ảnh nào
             khi có ba logo cùng nằm trên một clip. Không có cửa đổi file: xoá rồi thêm ảnh khác là
             đúng số bước. */
          <section className={LOP_NHOM} data-overlay-nhom="noidung">
            <SectionLabel className={LOP_TIEU_DE_NHOM} icon={<ImageIcon />}>
              {t('Content')}
            </SectionLabel>
            <div className="flex min-w-0 items-center gap-2">
              {overlay.contentUrl && !oXemHong ? (
                <img
                  src={overlay.contentUrl}
                  alt=""
                  // C49: file webview không giải mã nổi (B-roll `.mkv`/`.avi`) thì ô này là một
                  // biểu tượng vỡ. Gỡ ô đi và NÓI RA ở dòng dưới — đúng một câu, đúng một lần.
                  onError={() => datOXemHong(true)}
                  className="size-control-md shrink-0 rounded-control bg-surface object-contain"
                />
              ) : null}
              <span className="min-w-0 truncate text-body text-ink" title={overlay.text || undefined}>
                {overlay.text?.trim() || t('Image')}
              </span>
            </div>
            {oXemHong ? (
              /* Cùng câu chữ với nhãn dưới mép sân khấu (VideoPlayer, `data-broll-chua-ve`): MỘT
                 sự thật thì MỘT câu, ở đâu cũng vậy. Và câu ấy nói rõ vế thứ hai — file ra VẪN
                 có đoạn này — vì đó là vế mà người dựng cần để khỏi xoá nhầm một đoạn còn tốt. */
              <p data-broll-o-xem-hong className="text-caption text-ink-soft">
                {t('Cannot be decoded by the browser preview — the cut still runs FFmpeg')}
              </p>
            ) : null}
          </section>
        )}

        {/* ── CHỮ ─────────────────────────────────────────────────────────────────────────── */}
        {isText ? (
          <section className={LOP_NHOM} data-overlay-nhom="chu">
            <SectionLabel className={LOP_TIEU_DE_NHOM} icon={<Type />}>
              {t('Text')}
            </SectionLabel>
            {/* MỘT NÚM, HAI CHẾ ĐỘ (HM-FC-33) — cùng `ghiKenh` với X/Y/độ mờ: kênh cỡ chưa có mốc thì
                ghi `fontSize` y như trước; có mốc thì ghi mốc dưới đầu phát và con số hiển thị là cỡ
                LÚC ẤY. Làm tròn px: đường cong nội suy ra số lẻ giữa hai mốc. */}
            <Slider
              label={t('Font size')}
              actions={nutMoc('co')}
              value={Math.round(docKenh('co', coChuTinh(overlay)))}
              min={FONT_SIZE_MIN}
              max={FONT_SIZE_MAX}
              format={(value) => `${value}px`}
              title={t('The size is measured on a 720-line frame and scales with the exported resolution.')}
              data-overlay-font-size
              onChange={(value) => ghiKenh('co', value, { fontSize: value })}
            />
            <Field
              label={t('Font')}
              info={t('System fonts, so the clip looks the same on this Mac as in the preview.')}
            >
              <SegmentedControl<CaptionFontFamily>
                size="sm"
                fullWidth
                value={style.fontFamily}
                data-caption-font
                options={CAPTION_FONT_FAMILIES.map((family) => ({
                  value: family,
                  label: (
                    <span style={{ fontFamily: CAPTION_FONT_STACKS[family] }}>
                      {family === 'sans' ? t('Sans') : family === 'serif' ? t('Serif') : t('Script')}
                    </span>
                  ),
                }))}
                onChange={(family) => updateOverlay(overlay.id, { fontFamily: family })}
              />
            </Field>
            <Field label={t('Text color')}>
              <ColourRow
                testId="text"
                label={t('Text color')}
                value={style.color}
                presets={CAPTION_TEXT_PRESETS}
                onPick={(hex) => updateOverlay(overlay.id, { color: hex })}
              />
            </Field>
            <Field label={t('Alignment')}>
              <SegmentedControl<CaptionAlign>
                size="sm"
                fullWidth
                value={style.align}
                data-caption-align
                options={CAPTION_ALIGNS.map((align) => ({
                  value: align,
                  label: align === 'left' ? <AlignLeft className="size-4" /> : align === 'center' ? <AlignCenter className="size-4" /> : <AlignRight className="size-4" />,
                  title: align === 'left' ? t('Align left') : align === 'center' ? t('Align center') : t('Align right'),
                  'aria-label': align === 'left' ? t('Align left') : align === 'center' ? t('Align center') : t('Align right'),
                }))}
                onChange={(align) => updateOverlay(overlay.id, { align })}
              />
            </Field>
          </section>
        ) : null}

        {/* ── HỘP CHỮ (HM-FC-19) — kiểu có sẵn · xuống dòng theo hộp · tự co ─────────────── */}
        {isText ? <NhomHopChu overlay={overlay} tiLeKhung={frameAspect} /> : null}

        {/* ── VỊ TRÍ & KÍCH THƯỚC ─────────────────────────────────────────────────────────── */}
        <section className={LOP_NHOM} data-overlay-nhom="vitri">
          <SectionLabel
            className={LOP_TIEU_DE_NHOM}
            icon={<Move />}
            info={t('Drag the overlay on the picture, or type where its centre sits as a percentage of the frame.')}
          >
            {t('Position & size')}
          </SectionLabel>
          <div className="grid grid-cols-2 gap-2">
            <Field label={t('X (%)')} htmlFor="overlay-inspector-x" actions={nutMoc('x')}>
              <Input
                id="overlay-inspector-x"
                size="sm"
                mono
                type="number"
                min={0}
                max={100}
                step={1}
                data-overlay-x
                value={Math.round(docKenh('x', overlay.positionX) * 10) / 10}
                onChange={(e) => ghiViTri('positionX', e.target.value)}
              />
            </Field>
            <Field label={t('Y (%)')} htmlFor="overlay-inspector-y" actions={nutMoc('y')}>
              <Input
                id="overlay-inspector-y"
                size="sm"
                mono
                type="number"
                min={0}
                max={100}
                step={1}
                data-overlay-y
                value={Math.round(docKenh('y', overlay.positionY) * 10) / 10}
                onChange={(e) => ghiViTri('positionY', e.target.value)}
              />
            </Field>
          </div>
          <Field
            label={t('Rotation')}
            htmlFor="overlay-inspector-rotation"
            actions={nutMoc('xoay')}
            info={t('Drag the round handle above the frame, or type an angle. Hold Shift for 15° steps.')}
          >
            <Input
              id="overlay-inspector-rotation"
              size="sm"
              mono
              type="number"
              data-overlay-rotation
              value={Math.round(docKenh('xoay', rotationOf(overlay)))}
              min={ROTATION_MIN}
              max={ROTATION_MAX}
              step={1}
              onChange={(e) => {
                if (e.target.value.trim() === '') return;
                const deg = Number(e.target.value);
                if (!Number.isFinite(deg)) return;
                const kep = Math.min(ROTATION_MAX, Math.max(ROTATION_MIN, deg));
                ghiKenh('xoay', kep, { rotationDeg: kep });
              }}
            />
          </Field>
          <Slider
            label={t('Opacity')}
            actions={nutMoc('mo')}
            value={Math.round(docKenh('mo', overlay.opacity ?? 1) * 100)}
            format={(value) => `${value}%`}
            onChange={(value) => ghiKenh('mo', value / 100, { opacity: value / 100 })}
          />
          {!isText ? (
            <>
              {/* HOÀ TRỘN (HM-FC-11) — ngay dưới Độ mờ như cặp «Blend · Opacity» của bảng Layers
                  Photoshop. CHỈ ảnh/B-roll (`coHoaTron`): lớp hiệu chỉnh cũng đi qua bảng này, và ô chọn không tới
                  được file ra là nút chết. Nhãn chế độ là chữ Photoshop (cùng luật ô Hoà trộn tab Thiết kế); ba nhóm
                  là `<optgroup>` (menu hệ thống vẽ tiêu đề nhóm, VoiceOver đọc được). Normal ghi `undefined` — lớp
                  trở về đúng hình dạng cũ, argv cũ. */}
              {coHoaTron(overlay.type) ? (
                <Field
                  label={t('Blend')}
                  info={t('How this layer mixes with the picture under it. Screen or Linear Dodge (Add) drops the black background of a light leak, bokeh or film-dust file and keeps only the light; Multiply keeps only the dark. The exported file blends the same way.')}
                >
                  <Select
                    size="sm"
                    aria-label={t('Blend')}
                    data-overlay-hoa-tron
                    value={hoaTronCua(overlay) ?? 'normal'}
                    onChange={(e) => updateOverlay(overlay.id, { hoaTron: docHoaTron(e.target.value) })}
                  >
                    <option value="normal">{NHAN_HOA_TRON.normal}</option>
                    {NHOM_HOA_TRON.map(({ nhom, cheDo }) => (
                      <optgroup key={nhom} label={nhom === 'toi' ? t('Darken modes') : nhom === 'sang' ? t('Lighten modes') : t('Contrast')}>
                        {cheDo.map((m) => (
                          <option key={m} value={m}>
                            {NHAN_HOA_TRON[m]}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </Select>
                </Field>
              ) : null}
              <Slider
                label={laBroll ? t('Clip size') : t('Image size')}
                actions={nutMoc('co')}
                value={Math.round(Math.min(docKenh('co', overlay.heightPercent ?? DEFAULT_IMAGE_HEIGHT_PERCENT), coNhinThay, imageCeiling) * 10) / 10}
                min={IMAGE_HEIGHT_MIN}
                max={imageCeiling}
                step={0.5}
                format={(value) => `${value}%`}
                data-image-size-max={imageCeiling}
                title={
                  imageCapped
                    ? t('Capped at {percent}% - a wide image may not be wider than {width}% of the frame.', { percent: imageCeiling, width: tranCoCua({ luatCo: LUAT_CO_MOI }, true).ngang })
                    : undefined
                }
                onChange={(value) => ghiCo(value)}
                onCommit={() => dongGiaoDichCo()}
              />
              {/* VỪA KHUNG / LẤP ĐẦY (13/09, Boss: «kéo to hết cỡ canvas»). Hai cỡ mà người dựng nhắm
                  tới nhiều nhất, tính từ tỉ lệ file và tỉ lệ khung — kéo tay tới đúng mép là việc
                  của máy. Chưa đọc được tỉ lệ file thì KHOÁ, không đoán. */}
              <div className="flex gap-2" data-overlay-khop-khung="">
                <Button
                  size="sm"
                  className="flex-1"
                  disabled={coVua === null}
                  data-overlay-vua-khung=""
                  onClick={() => coVua !== null && ghiCo(coVua, { x: 50, y: 50 })}
                >
                  {t('Fit')}
                </Button>
                <Button
                  size="sm"
                  className="flex-1"
                  /* Lớp CỠ ĐỘNG với file quá rộng/quá cao so với khung (hộp `pad` 400 %) thì «Lấp đầy»
                     KHÔNG phủ nổi — khoá kèm lý do, không ghi một cỡ «gần phủ» rồi im lặng hở mép. */
                  disabled={coPhu === null || coPhu > imageCeiling}
                  title={
                    coPhu !== null && coPhu > imageCeiling
                      ? t('Capped at {percent}% - a wide image may not be wider than {width}% of the frame.', { percent: imageCeiling, width: tranCoCua({ luatCo: LUAT_CO_MOI }, true).ngang })
                      : undefined
                  }
                  data-overlay-lap-day=""
                  onClick={() => coPhu !== null && ghiCo(coPhu, { x: 50, y: 50 })}
                >
                  {t('Fill')}
                </Button>
              </div>
            </>
          ) : null}
        </section>

        {/* ── THỜI GIAN — vào/ra trên timeline. Timeline kéo được pill, nhưng «đúng giây 12,5»
            thì chỉ gõ mới ra; ô dùng `key` theo store để cú kéo trên lane vẫn cập nhật ô. ─────── */}
        <section className={LOP_NHOM} data-overlay-nhom="thoigian">
          <SectionLabel
            className={LOP_TIEU_DE_NHOM}
            icon={<Clock />}
            info={t('Shown from the first second to the second one, on the project timeline. Drag the pill on the overlay lane to do the same by eye.')}
          >
            {t('Timing')}
          </SectionLabel>
          <div className="grid grid-cols-2 gap-2">
            <Field label={t('Start (s)')} htmlFor="overlay-inspector-start">
              <Input
                key={`${overlay.id}:vao:${overlay.startTime}`}
                id="overlay-inspector-start"
                size="sm"
                mono
                type="number"
                inputMode="decimal"
                min={0}
                step={0.25}
                aria-label={t('Start (s)')}
                data-overlay-start
                defaultValue={chuGiay(overlay.startTime)}
                onBlur={(e) => ghiThoiGian('vao', e.currentTarget.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') e.currentTarget.blur();
                }}
              />
            </Field>
            <Field label={t('End (s)')} htmlFor="overlay-inspector-end">
              <Input
                key={`${overlay.id}:ra:${overlay.startTime + overlay.duration}`}
                id="overlay-inspector-end"
                size="sm"
                mono
                type="number"
                inputMode="decimal"
                min={0}
                step={0.25}
                aria-label={t('End (s)')}
                data-overlay-end
                defaultValue={chuGiay(overlay.startTime + overlay.duration)}
                onBlur={(e) => {
                  ghiThoiGian('ra', e.currentTarget.value);
                  hienLaiSoThat(e.currentTarget, (ov) => ov.startTime + ov.duration);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') e.currentTarget.blur();
                }}
              />
            </Field>
          </div>

          {/* ĐỌC TỪ GIÂY NÀO TRONG FILE — chỉ B-roll (FC-2 mũi B7, 11/09).
              Hai ô trên nói ĐẶT Ở ĐÂU trên thước; ô này nói PHÁT TỪ ĐÂU trong file. Một đoạn
              phỏng vấn 40 phút đặt vào giây 12 của dự án mà không có ô này thì chỉ xem được
              40 giây đầu của nó — và không có cách nào khác để với tới phút thứ 12. */}
          {laBroll ? (<>
            <Slider label={t('Speed')} min={TOC_DO_MIN} max={TOC_DO_MAX} step={0.25}
              value={rateCuaClip(overlay)} format={(value) => `${value}×`} data-broll-speed
              onChange={(value) => {
                const td = tocDoHangSo(value);
                const ratio = rateCuaClip(overlay) / td.rate;
                updateOverlay(overlay.id, {
                  tocDo: td.rate === 1 ? undefined : td,
                  duration: overlay.duration * ratio,
                  duongCong: overlay.duongCong ? Object.fromEntries(
                    Object.entries(overlay.duongCong).map(([kenh, moc]) => [kenh, moc?.map((d) => ({ ...d, tSec: d.tSec * ratio }))]),
                  ) : undefined,
                  // Mốc co giãn ⇒ biên bản chuyển động co giãn cùng (HM-FC-10): mốc máy dựng vẫn «còn nguyên».
                  ...(overlay.chuyenDong ? { chuyenDong: coGianChuyenDong(overlay.chuyenDong, ratio) } : {}),
                });
              }} />
            <Field
              label={t('Start in file (s)')}
              htmlFor="overlay-inspector-sourcein"
              info={t('Which second of the B-roll file the clip plays from. The two boxes above place it on the timeline.')}
            >
              <Input
                key={`${overlay.id}:doc:${overlay.sourceInSec ?? 0}`}
                id="overlay-inspector-sourcein"
                size="sm"
                mono
                type="number"
                inputMode="decimal"
                min={0}
                step={0.25}
                aria-label={t('Start in file (s)')}
                data-overlay-sourcein
                defaultValue={chuGiay(overlay.sourceInSec ?? 0)}
                onBlur={(e) => {
                  const chu = e.currentTarget.value;
                  if (chu.trim() === '') return;
                  const so = Number(chu.replace(',', '.'));
                  if (!Number.isFinite(so)) return;
                  const f = doDaiFileBroll(overlay);
                  if (f === null) {
                    const kep = Math.max(0, so);
                    if (kep !== (overlay.sourceInSec ?? 0)) updateOverlay(overlay.id, { sourceInSec: kep });
                    return;
                  }
                  /* HM-FC-31 — cùng nếp ô «Cắt vào file» của dải nhạc (`BangNhac.ghiCatVao`): mép đọc
                     kẹp để còn ít nhất 0,1 s thước khung thật, rồi độ dài co lại cho vừa phần file còn
                     lại. Người dựng vừa gõ mép đọc — co độ dài là hệ quả của chính cú gõ, không phải
                     một cú cắt tự động. */
                  const rate = rateCuaClip(overlay);
                  const kep = Math.min(Math.max(0, so), Math.max(0, f - giayNguonTaiGiayClip(DO_DAI_TOI_THIEU, rate)));
                  const dai = Math.min(overlay.duration, Math.max(DO_DAI_TOI_THIEU, giayClipTaiGiayNguon(f - kep, rate)));
                  if (kep !== (overlay.sourceInSec ?? 0) || dai !== overlay.duration) {
                    updateOverlay(overlay.id, { sourceInSec: kep, duration: dai });
                  }
                  hienLaiSoThat(e.currentTarget, (ov) => ov.sourceInSec ?? 0);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') e.currentTarget.blur();
                }}
              />
            </Field>
            <DoDaiFileBroll overlay={overlay} onCatVeHetFile={catVeHetFile} />
          </>) : null}
        </section>

        {/* ── CHUYỂN ĐỘNG DỰNG SẴN Vào · Ra · Lặp (HM-FC-10) — ngay sau Thời gian: cùng nói «lớp đi thế nào
            theo giờ». Lớp hiệu chỉnh không có hình học để chạy ⇒ nhóm tự ẩn (`kenhCuaHo` rỗng). ── */}
        <NhomChuyenDong overlay={overlay}
          nhanKenh={(kenh) => KENH_CUA(overlay.type, t).find((k) => k.kenh === kenh)?.nhan ?? kenh} />

        {laBroll ? (
          <section className={LOP_NHOM} data-overlay-nhom="lut">
            <SectionLabel className={LOP_TIEU_DE_NHOM}>{t('Colour LUT')}</SectionLabel>
            <Select size="sm" aria-label={t('Colour LUT')} data-broll-lut value={overlay.lutId ?? ''}
              onChange={(e) => updateOverlay(overlay.id, { lutId: e.target.value || undefined })}>
              <option value="">{t('None')}</option>
              {CURATED_LUTS.map((id) => <option key={id} value={id}>{lutLabel(id)}</option>)}
              {overlay.lutId && !CURATED_LUTS.includes(overlay.lutId) ? <option value={overlay.lutId}>{lutLabel(overlay.lutId)}</option> : null}
            </Select>
            {overlay.lutId ? <Slider label={t('LUT strength')} value={Math.round((overlay.lutCuong ?? 1) * 100)}
              onChange={(v) => updateOverlay(overlay.id, { lutCuong: v / 100 })} /> : null}
          </section>
        ) : null}

        {/* TIẾNG CỦA B-ROLL (HM-FC-27) — một núm 0…100 %, 0 = câm (mặc định, hành vi cũ). Kéo về 0 GỠ
            khoá (`banVaTiengBroll`) để lớp về đúng hình dạng cũ. Cùng nếp núm «Âm lượng» của bảng Nhạc: trần 100 %
            = trần tai nghe thử. File không có luồng tiếng ⇒ lượt xuất báo một câu trên hàng của clip, không vỡ lô. */}
        {laBroll ? (
          <section className={LOP_NHOM} data-overlay-nhom="tieng">
            <SectionLabel className={LOP_TIEU_DE_NHOM} icon={<Volume2 />}>
              {t('B-roll sound')}
            </SectionLabel>
            <Slider label={t('Volume')} value={Math.round(tiengBrollCua(overlay) * 100)} data-broll-tieng
              format={(v) => (v > 0 ? `${v}%` : t('Off'))}
              onChange={(v) => updateOverlay(overlay.id, banVaTiengBroll(v / 100))} />
            <p className="text-caption text-ink-soft">
              {t("Mixes the B-roll's own sound into the exported clip, in the same window as its picture. Off keeps it silent.")}
            </p>
          </section>
        ) : null}

        {<section className={LOP_NHOM} data-overlay-nhom="mask">
          <BangMatNaLop value={overlay.matNa} onChange={(matNa) => updateOverlay(overlay.id, { matNa })} />
        </section>}

        {/* ── HÀNG — lớp phủ này nằm ở hàng nào trên thước (FC-2 mũi B5, 11/09) ──────────────
            Ô này là cách DUY NHẤT hiện có để chuyển một lớp sang hàng khác; kéo dọc giữa hai
            hàng là mũi B6. Không có nó thì nút «Thêm một hàng» ở bảng hàng đẻ ra một hàng mà
            không gì vào được — đúng một cái nút không nên tồn tại.
            ĐỔI HÀNG LÀ ĐỔI CHỒNG LỚP: hàng trên là lớp trên, và `sapLaiTheoTrack` sắp lại mảng
            ngay trong cùng bước undo (xem `updateOverlay`). */}
        {hangLopPhu.length > 1 && !laLopDieuChinh ? (
          <section className={LOP_NHOM} data-overlay-nhom="hang">
            <SectionLabel className={LOP_TIEU_DE_NHOM} icon={<Rows3 />}>
              {t('Row')}
            </SectionLabel>
            <Select
              size="sm"
              aria-label={t('Row')}
              data-overlay-hang
              value={hangCuaLop}
              onChange={(e) => updateOverlay(overlay.id, { trackId: e.target.value })}
            >
              {hangLopPhu.map((tr, i) => (
                <option key={tr.id} value={tr.id}>
                  {tr.name || t('Overlay {n}', { n: i + 1 })}
                  {tr.locked ? ` — ${t('Locked')}` : ''}
                </option>
              ))}
            </Select>
          </section>
        ) : null}

        {/* ── CHUYỂN ĐỘNG — mốc trên từng kênh (FC-2 mũi B8/B9, 11/09) ───────────────────────
            Lớp hiệu chỉnh không có mặt ở đây: nó không có hình học nào để cho chạy.
            MỘT HÀNG MỘT KÊNH, và hàng nói ba điều: kênh này đang động hay tĩnh · có bao nhiêu
            mốc · ĐẦU PHÁT có đang đứng trên một mốc không. Điều thứ ba là điều quyết định nút
            bên phải làm gì — đặt thêm một mốc, hay gỡ cái đang đứng trên. */}

        {/* ── HIỆU ỨNG — nền pill, viền, bóng (chữ). Mở thường trực (xem đầu file); ô độ mờ pill
            chỉ có mặt khi pill bật — gate `check:cut:stage` canh đúng thế. ─────────────────── */}
        {isText ? (
          <section className={LOP_NHOM} data-overlay-nhom="hieuung">
            <SectionLabel className={LOP_TIEU_DE_NHOM} icon={<Sparkles />}>
              {t('Effects')}
            </SectionLabel>
            <SettingRow
              label={t('Background pill')}
              info={t('A rounded box behind the text. Turn it off for bare lettering on the picture.')}
              className={LOP_HANG_TREN_NEN_CHIM}
              control={nutPill}
            />
            {style.pill ? (
              <>
                <Field label={t('Pill color')}>
                  <ColourRow
                    testId="pill"
                    label={t('Pill color')}
                    value={style.pillColor}
                    presets={CAPTION_PILL_PRESETS}
                    onPick={(hex) => updateOverlay(overlay.id, { pillColor: hex })}
                  />
                </Field>
                <Slider
                  label={t('Pill opacity')}
                  value={Math.round(style.pillOpacity * 100)}
                  format={(value) => `${value}%`}
                  data-caption-pill-opacity
                  onChange={(value) => updateOverlay(overlay.id, { pillOpacity: value / 100 })}
                />
              </>
            ) : null}
            <Slider
              label={t('Outline width')}
              value={style.strokeWidth}
              min={STROKE_WIDTH_MIN}
              max={STROKE_WIDTH_MAX}
              step={0.5}
              format={(value) => `${value}px`}
              data-caption-stroke-width
              onChange={(value) => updateOverlay(overlay.id, { strokeWidth: value })}
            />
            {style.strokeWidth > 0 ? (
              <Field label={t('Outline color')}>
                <ColourRow
                  testId="stroke"
                  label={t('Outline color')}
                  value={style.strokeColor}
                  presets={CAPTION_STROKE_PRESETS}
                  onPick={(hex) => updateOverlay(overlay.id, { strokeColor: hex })}
                />
              </Field>
            ) : null}
            <SettingRow
              label={t('Drop shadow')}
              info={t('A soft shadow behind the letters. Use it when the picture behind is busy.')}
              className={LOP_HANG_TREN_NEN_CHIM}
              control={nutBong}
            />
          </section>
        ) : null}
      </fieldset>
    </Card>
  );
};
