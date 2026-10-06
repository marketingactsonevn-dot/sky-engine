/**
 * KIỂU CHỮ STUDIO DỰNG SẴN + THẺ CHỮ MẪU CÓ Ô (HM-FC-19 + HM-AI-19) — BẢNG DỮ LIỆU, hàm thuần.
 *
 * Mỗi kiểu là một bộ trường ĐẦY ĐỦ của lớp chữ: họ chữ · cỡ · màu · pill · viền · bóng · canh lề · chỗ
 * đứng · hộp chữ · tự co. Áp là GHI ĐÈ đủ bộ ấy — cùng hợp đồng «áp preset X luôn cho ra đúng X» của
 * preset màu (`presetMau.ts`): áp «Tên dâu rể» lên hai lớp khác nhau phải ra hai lớp giống nhau.
 *
 * LUẬT FONT HỆ THỐNG giữ nguyên: kiểu chỉ chọn trong ba họ generic (`sans · serif · script`) — không
 * chép font vào app (đặc tả gợi ý font nhúng OFL cho HM-AI-19; muốn thế phải có lệnh Boss). Concat mang
 * 9 preset với font Hanken Grotesk riêng (`concat/src/presets.rs:128-230`, AGPL — chỉ đọc ý «preset là
 * bảng dữ liệu»); ở đây không chép số nào của nó.
 *
 * THẺ CÓ Ô (HM-AI-19): ba kiểu «Tên dâu rể · Ngày cưới · Địa điểm» mang chữ mẫu dạng `{{Tên ô}}` — ĐÚNG
 * cú pháp ô chữ của mẫu dựng (cụm C13, `core/mauDung.ts`: `{{…}}` 1–40 ký tự). Lưu dự
 * án làm mẫu thì các ô ấy tự thành ô nhập khi «Dùng mẫu»; tên khách điền vào dài bao nhiêu thì hộp chữ +
 * tự co giữ nó trong khung. Chữ mẫu CHỈ điền khi lớp đang rỗng — áp kiểu lên một lớp đã gõ chữ không
 * bao giờ xoá chữ của người dựng. Nhãn trong ô là dữ liệu người dùng; bản dịch chỉ chọn chữ MẶC ĐỊNH lúc
 * điền (ô tiếng Anh cho giao diện tiếng Anh), sau đó nó là chữ của lớp như mọi chữ khác.
 *
 * Bề rộng hộp khai theo PHẦN bề ngang khung (`hopPhan`), đổi ra px@720 lúc áp theo tỉ lệ khung của
 * dự án — nên «Lower third 50 %» trên khung 9:16 không tràn ra ngoài như một con số px cứng.
 */
import { hopRongCua } from './chuHop';
import type { CaptionAlign, CaptionFontFamily, OverlayItem } from '../types';

export type IdPresetChu = 'tieuDe' | 'lowerThird' | 'tenDauRe' | 'ngayCuoi' | 'diaDiem';

export interface PresetChu {
  id: IdPresetChu;
  /** Khoá i18n (câu tiếng Anh) của nhãn. */
  nhan: string;
  fontFamily: CaptionFontFamily;
  /** px@720. */
  fontSize: number;
  color: string;
  pill: boolean;
  pillColor?: string;
  pillOpacity?: number;
  strokeWidth: number;
  shadow: boolean;
  align: CaptionAlign;
  /** Tâm lớp, % khung — cùng nghĩa `positionX/Y`. */
  viTri: { x: number; y: number };
  /** Bề rộng hộp = phần bề ngang khung (0–1). */
  hopPhan: number;
  tuCo: 1 | 2 | 3;
  /** Khoá i18n của chữ mẫu có ô — chỉ điền khi lớp đang rỗng. */
  mauChu?: string;
}

/** Lề trái của lower third, % bề ngang khung — «vùng an toàn chữ» 10 % mỗi bên của nghề phát sóng thu còn 6 %. */
const LE_LOWER_THIRD = 6;

export const PRESET_CHU: readonly PresetChu[] = [
  {
    id: 'tieuDe', nhan: 'Title', fontFamily: 'serif', fontSize: 72, color: '#ffffff', pill: false,
    strokeWidth: 0, shadow: true, align: 'center', viTri: { x: 50, y: 42 }, hopPhan: 0.8, tuCo: 2,
  },
  {
    id: 'lowerThird', nhan: 'Lower third', fontFamily: 'sans', fontSize: 34, color: '#ffffff', pill: true,
    pillColor: '#0f172a', pillOpacity: 0.6, strokeWidth: 0, shadow: false, align: 'left',
    viTri: { x: LE_LOWER_THIRD + 25, y: 84 }, hopPhan: 0.5, tuCo: 1,
  },
  {
    id: 'tenDauRe', nhan: 'Couple names', fontFamily: 'script', fontSize: 64, color: '#ffffff', pill: false,
    strokeWidth: 0, shadow: true, align: 'center', viTri: { x: 50, y: 45 }, hopPhan: 0.8, tuCo: 1,
    mauChu: '{{Bride name}} & {{Groom name}}',
  },
  {
    id: 'ngayCuoi', nhan: 'Wedding date', fontFamily: 'serif', fontSize: 32, color: '#ffffff', pill: false,
    strokeWidth: 0, shadow: true, align: 'center', viTri: { x: 50, y: 58 }, hopPhan: 0.6, tuCo: 1,
    mauChu: '{{Wedding date}}',
  },
  {
    id: 'diaDiem', nhan: 'Venue', fontFamily: 'sans', fontSize: 26, color: '#ffffff', pill: false,
    strokeWidth: 0, shadow: true, align: 'center', viTri: { x: 50, y: 66 }, hopPhan: 0.7, tuCo: 1,
    mauChu: '{{Venue}}',
  },
];

/**
 * Bản vá GHI ĐÈ khi áp kiểu `p` lên lớp `ov`. `tiLeKhung` = rộng/cao của khung dự án (đổi `hopPhan` ra
 * px@720); `dich` dịch chữ mẫu. Viền đen mặc định được ghi rõ (`strokeColor`) để hai lớp áp cùng kiểu ra
 * cùng bộ trường, không phụ thuộc lớp trước đó đã có viền màu gì.
 */
export function banVaPresetChu(
  ov: Pick<OverlayItem, 'text'>,
  p: PresetChu,
  tiLeKhung: number,
  dich: (khoa: string) => string,
): Partial<OverlayItem> {
  const tiLe = tiLeKhung > 0 && Number.isFinite(tiLeKhung) ? tiLeKhung : 16 / 9;
  const hop = hopRongCua(Math.round(p.hopPhan * 720 * tiLe));
  return {
    fontFamily: p.fontFamily,
    fontSize: p.fontSize,
    color: p.color,
    pill: p.pill,
    ...(p.pill ? { pillColor: p.pillColor, pillOpacity: p.pillOpacity } : {}),
    strokeWidth: p.strokeWidth,
    strokeColor: '#000000',
    shadow: p.shadow,
    align: p.align,
    positionX: p.align === 'left' ? LE_LOWER_THIRD + (p.hopPhan * 100) / 2 : p.viTri.x,
    positionY: p.viTri.y,
    ...(hop !== null ? { hopRong: hop, tuCo: p.tuCo } : {}),
    ...(p.mauChu && !ov.text?.trim() ? { text: dich(p.mauChu) } : {}),
  };
}
