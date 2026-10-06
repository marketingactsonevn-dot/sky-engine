/**
 * BỘ CHỌN KIỂU CHUYỂN ĐỘNG của MỘT ĐOẠN mốc — nút cạnh nút mốc hình thoi (HM-FC-09).
 *
 * «Kiểu nối» thuộc về ĐOẠN đi ra từ một mốc (xem `DiemMoc.kieu`), nên bộ chọn hỏi đầu phát đang đứng
 * trong đoạn nào (`doanTai`) và đổi đúng đoạn ấy — cùng hệ quy chiếu «đầu phát» mà nút mốc đã dùng.
 * Đầu phát ở ngoài mọi đoạn (trước mốc đầu, từ mốc cuối trở đi) ⇒ nút TẮT kèm câu giải thích, không
 * ẩn: hàng không nhảy bề ngang khi rê đầu phát (§I-10).
 *
 * TÁM LỰA CHỌN, MỘT HÀNG SỰ THẬT: `linear` · `ease` (smoothstep cũ, giữ để dữ liệu cũ có tên) · năm
 * đường bezier dựng sẵn (`BEZIER_DUNG_SAN`, số của OpenCut classic) · `hold`. «Linear» của OpenCut là
 * `linear` sẵn có — không có bezier [0,0,1,1] thứ hai.
 *
 * HÌNH VẼ LÀ ĐƯỜNG THẬT: mỗi ô vẽ đường bằng CHÍNH `giaTriTai` trên một đoạn chuẩn hoá (bezier đi
 * qua đúng mười ba điểm mẫu), nên ô «Nảy» vượt mép trên đúng bằng cú vượt trong file ra. Nét 2 trên
 * lưới 24, đầu tròn — cùng họ với icon lucide của inspector, soi ở 16 px trên nút.
 */
import { useEffect, useState } from 'react';
import { IconButton, LOP_DOAN_CHON, LOP_DOAN_NGHI, PopoverAnchor } from '../../components/ui';
import { cn } from '../../components/ui/cn';
import { useT } from '../../lib/i18n';
import { BEZIER_DUNG_SAN, type Bz } from '../core/bezierMoc';
import { chuanHoa, doanTai, giaTriTai, type DiemMoc, type KieuNoiChon } from '../core/duongCong';

/** Sai số coi một `bz` trong file là một đường dựng sẵn — cùng con số `PRESET_MATCH_TOLERANCE` của OpenCut. */
const SAI_KHOP = 0.02;

type MaKieu = 'linear' | 'smooth' | 'ease-out' | 'ease-in' | 'ease-in-out' | 'pop' | 'ease' | 'hold';

const CHON_CUA: Record<MaKieu, KieuNoiChon> = {
  linear: {},
  ...(Object.fromEntries(BEZIER_DUNG_SAN.map((p) => [p.id, { kieu: 'bezier', bz: p.bz }])) as Record<(typeof BEZIER_DUNG_SAN)[number]['id'], KieuNoiChon>),
  ease: { kieu: 'ease' },
  hold: { kieu: 'hold' },
};
const THU_TU: readonly MaKieu[] = ['linear', 'smooth', 'ease-out', 'ease-in', 'ease-in-out', 'pop', 'ease', 'hold'];

/** Mã của kiểu mà mốc đầu đoạn đang mang; `null` = bezier tuỳ biến (từ file) không khớp đường dựng sẵn nào. */
function maCua(a: DiemMoc): MaKieu | null {
  if (a.kieu === 'hold' || a.kieu === 'ease') return a.kieu;
  if (a.kieu !== 'bezier' || !a.bz) return 'linear';
  const bz = a.bz;
  const khop = BEZIER_DUNG_SAN.find((p) => p.bz.every((v, i) => Math.abs(v - bz[i]) <= SAI_KHOP));
  return khop ? khop.id : null;
}

/** Đường 24×24 (khung 4…20) của một kiểu nối — vẽ bằng `giaTriTai`, không công thức thứ hai. */
function duongGlyph(chon: KieuNoiChon): string {
  const x = (u: number) => (4 + 16 * u).toFixed(2);
  const y = (v: number) => (20 - 16 * v).toFixed(2);
  if (chon.kieu === 'hold') return `M${x(0)} ${y(0)}H${x(1)}V${y(1)}`;
  const doan: DiemMoc[] = [{ tSec: 0, giaTri: 0, ...chon }, { tSec: 1, giaTri: 1 }];
  const MAU = 32;
  let d = `M${x(0)} ${y(0)}`;
  for (let k = 1; k <= MAU; k += 1) d += `L${x(k / MAU)} ${y(giaTriTai(doan, k / MAU))}`;
  return d;
}

function Glyph({ chon, className }: { chon: KieuNoiChon; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round"
      strokeLinejoin="round" aria-hidden className={className}>
      <path d={duongGlyph(chon)} />
    </svg>
  );
}

export interface ChonKieuNoiProps {
  /** Mốc THÔ của kênh (chưa chuẩn hoá cũng được). */
  diem: readonly DiemMoc[] | null | undefined;
  /** Giây của đầu phát, tính từ đầu món — cùng gốc với mốc. */
  tSec: number;
  onChon: (chon: KieuNoiChon) => void;
  /** Tên kênh cho trình đọc màn hình («X (%)», «Độ mờ»…). */
  nhanKenh: string;
  /** Thuộc tính `data-*` cho gate (vd `{ 'data-overlay-kieu': 'x' }`). */
  hook?: Record<string, string>;
  /**
   * Giây trên THƯỚC của gốc mốc (đầu lớp phủ / đầu clip) — CHỈ để in hai mép đoạn trong bảng theo giờ
   * người dựng đọc trên timeline (cùng giờ của ô Vào/Ra), không theo giờ nội bộ của món.
   */
  gocGiay?: number;
  /** Tắt nút dù đầu phát có trong một đoạn — cùng điều kiện tắt nút mốc bên cạnh (đầu phát ngoài món). */
  tat?: boolean;
}

export function ChonKieuNoi({ diem, tSec, onChon, nhanKenh, hook, gocGiay = 0, tat = false }: ChonKieuNoiProps) {
  const t = useT();
  const [mo, datMo] = useState(false);
  const ds = chuanHoa(diem);
  const i = tat ? -1 : doanTai(ds, tSec);
  const a = i >= 0 ? ds[i] : null;
  const dangCo: MaKieu | null = a ? maCua(a) : null;
  const chonHienTai: KieuNoiChon = a && a.kieu && a.kieu !== 'linear' ? { kieu: a.kieu, ...(a.bz ? { bz: a.bz as Bz } : {}) } : {};
  const nhan: Record<MaKieu, string> = {
    linear: t('Steady'),
    smooth: t('Smooth motion'),
    'ease-out': t('Ease out'),
    'ease-in': t('Ease in'),
    'ease-in-out': t('Ease in-out'),
    pop: t('Pop'),
    ease: t('Soft'),
    hold: t('Hold'),
  };
  // Đầu phát rời mọi đoạn khi bảng đang mở ⇒ ĐÓNG hẳn, không để bảng tự bật lại lúc đầu phát quay về.
  useEffect(() => {
    if (mo && !a) datMo(false);
  }, [mo, a]);
  const tenHienTai = a ? (dangCo ? nhan[dangCo] : t('Custom curve')) : null;
  const giay = (s: number) => `${(gocGiay + s).toFixed(1)} s`;

  return (
    <PopoverAnchor
      className="inline-flex"
      onDismiss={() => datMo(false)}
      popover={
        mo && a ? (
          <div className="flex flex-col gap-2" data-kieu-noi-bang>
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-body-md text-ink">{t('Easing')}</span>
              <span className="text-caption text-ink-soft">
                {giay(a.tSec)} → {giay(ds[i + 1].tSec)}
              </span>
            </div>
            {/* HAI CỘT, hình + tên trên một hàng: hộp `sm` 256 px chia bốn cột chỉ còn ~47 px cho chữ 10 px —
                «Nhanh dần» bị cắt. Hai cột cho ~72 px ở `text-body`. */}
            <div className="grid grid-cols-2 gap-1" role="group" aria-label={t('Easing')}>
              {THU_TU.map((ma) => {
                const chon = ma === dangCo;
                return (
                  <button
                    key={ma}
                    type="button"
                    data-kieu-noi={ma}
                    aria-pressed={chon}
                    title={nhan[ma]}
                    onClick={() => {
                      onChon(CHON_CUA[ma]);
                      datMo(false);
                    }}
                    className={cn(
                      'flex h-control-md min-w-0 items-center gap-1.5 rounded-control px-2 text-body transition-colors',
                      chon ? LOP_DOAN_CHON : cn(LOP_DOAN_NGHI, 'hover:bg-sunken'),
                    )}
                  >
                    <Glyph chon={CHON_CUA[ma]} className="size-5 shrink-0" />
                    <span className="min-w-0 truncate">{nhan[ma]}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ) : null
      }
    >
      <IconButton
        size="sm"
        variant="ghost"
        {...hook}
        disabled={!a}
        aria-expanded={mo}
        aria-label={t('Easing for {channel}', { channel: nhanKenh })}
        title={tenHienTai ? t('Easing: {name}', { name: tenHienTai }) : t('Move the playhead between two keyframes to choose how this part moves.')}
        data-kieu-hien={a ? (dangCo ?? 'custom') : 'none'}
        onClick={() => datMo((cu) => !cu)}
      >
        <Glyph chon={chonHienTai} />
      </IconButton>
    </PopoverAnchor>
  );
}
