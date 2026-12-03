/**
 * BẢNG SCOPE CỦA KHUNG XEM FAST CUT (SCOPE-FC) — gắn component CHUNG `components/scope/Scopes.tsx`
 * (HM-RT-02, quyết định 28: «viết chung, gắn Retouch trước, Fast Cut sau») vào khung xem: nút bật ở hàng
 * công cụ trên hình (`NutScopeKhungXem`), bảng là một CỘT bên phải sân khấu (`BangScopeKhungXem`). File
 * này chỉ lo MỘT việc: biến «khung đang dừng» thành cái URL mà `Scopes` đã biết đọc. Đếm, vẽ, lưới, vạch
 * da — đều của component chung, không một dòng nào chép sang đây.
 *
 * ==========================================================================================
 * ĐO CÁI KHUNG XEM ĐANG HIỆN — qua CHÍNH đường vẽ của nó, không bộ vẽ thứ hai
 * ==========================================================================================
 * `layKhung` do `VideoPlayer` đưa: clip có màu (núm · LUT · lớp hiệu chỉnh · hiệu ứng) ⇒ nó vẽ khung qua
 * đúng `LopXemThuMau.ve` của vòng vẽ khung xem và trả canvas WebGL; không màu ⇒ trả thẻ `<video>` trần —
 * đúng thứ đang trên màn. Canvas WebGL không giữ bộ đệm (`preserveDrawingBuffer: false`), nên khung phải
 * được chép sang canvas 2D NGAY trong lượt gọi — `chup` làm việc ấy trước mọi `await`. Lớp phủ, B-roll,
 * chuyển cảnh và phụ đề vẽ ở canvas khác và KHÔNG vào phép đo — chấm «?» nói điều đó.
 *
 * Chép ở bề ngang mẫu của scope (`SCOPE_SAMPLE_WIDTH` = 320, cùng khổ Retouch đọc) rồi mã **PNG** — không
 * mất mát: scope đọc đúng từng số của bản 320 px, không thêm sai số JPEG lên trên sai số lấy mẫu.
 *
 * ==========================================================================================
 * KHÔNG CHẠY KHI ĐANG PHÁT — và không chạy khi ĐANG KÉO một thanh màu
 * ==========================================================================================
 * `khoa === null` ⇒ effect chụp không sống: 0 lượt vẽ, 0 lượt chép, 0 lượt mã, 0 listener. Bảng giữ khung
 * dừng cuối, mờ đi và nói «Cập nhật khi dừng» / «Cập nhật khi buông tay» (`Scopes.nhanGiu`). `layKhung`
 * còn tự trả 'cho' khi store đang phát — chặn luôn khung trình ra giữa cú bấm PLAY và lượt commit hạ khoá.
 * Đang dừng: một lượt chụp khi khoá đổi (tua, đổi núm, đổi nguồn) + một lượt mỗi khung được TRÌNH ra
 * (`requestVideoFrameCallback` — lúc dừng chỉ có khi tua; không phải đồng hồ) + một lượt khi lớp màu vẽ lại cùng
 * khung vì bảng `.cube` vừa về (`baoKhungXemVeLai`). MỘT lượt mã bay một lúc:
 * khung tới giữa chừng thì xếp MỘT lượt chụp lại, khung cũ hơn bị bỏ — kéo đầu đọc nhanh không dồn hàng.
 *
 * ==========================================================================================
 * TẮT LÀ KHÔNG CÓ GÌ
 * ==========================================================================================
 * `moCut` false ⇒ `BangScopeKhungXem` trả `null` trước mọi hook của phần chụp: 0 phần tử, 0 effect, và
 * `VideoPlayer` chỉ tốn thêm một phép ghép chuỗi khoá mỗi lượt render. Không đường nào từ đây tới store
 * Fast Cut, con dấu hay argv — gate `check:cut:scope` canh bằng cấu trúc (IDENTITY file ra).
 */
import React from 'react';
import { Radar } from 'lucide-react';

import { IconButton } from './ui';
import { CHANNEL_COLORS } from '../../components/scope/channelColors';
import { Scopes } from '../../components/scope/Scopes';
import { useT } from '../../lib/i18n';
import { SCOPE_SAMPLE_WIDTH } from '../../lib/scope';
import { useScopeStore } from '../../store/useScopeStore';

/** Khung để chép, hay `'cho'` (chưa có khung — đợi khung trình kế), hay `null` (không đọc được). */
export type KhungScope = { nguon: CanvasImageSource; rong: number; cao: number } | 'cho' | null;

/** Vì sao bảng đang GIỮ khung: đang phát · đang kéo thanh màu · chưa có hình. `null` = đang dừng, đo. */
export type LyDoGiuScope = 'phat' | 'keo' | 'trong' | null;

/**
 * Khổ chép: bề ngang mẫu của scope, giữ tỉ lệ, KHÔNG phóng to khung nhỏ hơn. Cùng phép làm tròn với
 * `Scopes.docMau` nên bản chép vào tới đó là khổ 1:1 — không lấy mẫu lần hai.
 */
export function khoChupScope(rong: number, cao: number): { w: number; h: number } | null {
  if (!(rong > 0) || !(cao > 0) || !Number.isFinite(rong) || !Number.isFinite(cao)) return null;
  const w = Math.max(1, Math.min(Math.round(rong), SCOPE_SAMPLE_WIDTH));
  return { w, h: Math.max(1, Math.round((cao * w) / rong)) };
}

/**
 * Bề cột scope — MỘT hằng cho cột và cho ô đệm dưới nó (`DemCotScope`): hai số gõ tay là hai chỗ để PLAY
 * lệch khỏi trục giữa hình khi ai đó đổi một bên.
 */
const COT_SCOPE = 'w-64 shrink-0';

/**
 * Ô trống cùng bề cột scope ở cuối hàng điều khiển dưới hình — xem khối chú thích hàng ấy trong `VideoPlayer`.
 * Ba thành phần của file này đều `memo`: `VideoPlayer` render theo từng nhịp thước lúc phát, chúng thì không.
 */
export const DemCotScope = React.memo(function DemCotScope(): React.ReactElement | null {
  const mo = useScopeStore((s) => s.moCut);
  return mo ? <div data-cut-scope-dem="" aria-hidden="true" className={COT_SCOPE} /> : null;
});

/** Nút bật trên hàng công cụ khung xem. Đang mở thì vẫn bấm được dù mất hình — phải còn chỗ để đóng. */
export const NutScopeKhungXem = React.memo(function NutScopeKhungXem({ coHinh }: { coHinh: boolean }): React.ReactElement {
  const t = useT();
  const mo = useScopeStore((s) => s.moCut);
  const datMo = useScopeStore((s) => s.datMoCut);
  return (
    <IconButton
      variant="secondary"
      size="sm"
      data-cut-scope-nut=""
      aria-pressed={mo}
      aria-label={t('Scopes')}
      title={t('Scopes of the paused frame — vectorscope with skin tone line, waveform and RGB parade')}
      disabled={!coHinh && !mo}
      onClick={() => datMo(!mo)}
      /* Cùng bộ lớp «toggle đang bật» của nút XEM NHƯ FILE RA ngay dưới hình — một khung xem, một kiểu bật. */
      className={mo ? 'border-brand-line bg-brand-tint text-brand' : undefined}
    >
      <Radar />
    </IconButton>
  );
});

export interface BangScopeKhungXemProps {
  /** Khoá của khung đang dừng (nguồn · khe · giây · thông số màu); `null` = đang giữ, xem `lyDoGiu`. */
  khoa: string | null;
  lyDoGiu: LyDoGiuScope;
  /** Xem đầu file. `tuKhungTrinh` = gọi từ `requestVideoFrameCallback` — bằng chứng khung đã trình. */
  layKhung: (tuKhungTrinh: boolean) => KhungScope;
  videoRef: React.RefObject<HTMLVideoElement | null>;
}

/**
 * LỚP MÀU VẼ LẠI CÙNG KHUNG MÀ KHOÁ KHÔNG ĐỔI — bảng `.cube` về muộn: chọn một LUT lúc đang dừng thì lượt chụp theo
 * khoá chạy khi bảng chưa nạp (khung vẽ KHÔNG LUT), rồi bảng về và khung xem đổi mà khoá đứng yên. `VideoPlayer` gọi
 * `baoKhungXemVeLai()` ngay sau khi đẩy bảng vừa nạp vào lớp; bảng scope đang dừng chụp lại. Không ai nghe (bảng
 * đóng / đang phát) ⇒ vòng lặp rỗng. Không state, không render.
 */
const nguoiNgheVeLai = new Set<() => void>();
export function baoKhungXemVeLai(): void {
  for (const f of [...nguoiNgheVeLai]) f();
}

/** Giữ tối đa hai URL khung: cái đang hiện + cái vừa thay (ảnh cũ có thể còn đang nạp khi cái mới tới). */
const GIU_URL = 2;

function BangScopeKhungXemGoc(props: BangScopeKhungXemProps): React.ReactElement | null {
  const mo = useScopeStore((s) => s.moCut);
  return mo ? <BangMo {...props} /> : null;
}

/** Memo: đang phát thì cả bốn prop đứng yên (`khoa` null, hàm và ref ổn định) ⇒ 0 lượt render theo thước. */
export const BangScopeKhungXem = React.memo(BangScopeKhungXemGoc);

function BangMo({ khoa, lyDoGiu, layKhung, videoRef }: BangScopeKhungXemProps): React.ReactElement {
  const t = useT();
  const [src, setSrc] = React.useState<string | null>(null);
  const [loi, setLoi] = React.useState(false);
  const urlRef = React.useRef<string[]>([]);
  const tamRef = React.useRef<HTMLCanvasElement | null>(null);
  /* Máy mã dùng chung qua các lượt effect: MỘT lượt `toBlob` bay một lúc, cộng tối đa MỘT lượt chờ. */
  const mayRef = React.useRef<{ dangMa: boolean; doi: null | (() => void) }>({ dangMa: false, doi: null });

  /* Mất hình (gỡ video / lỗi giải mã) ⇒ bỏ khung cũ: giữ lại là đo một bức hình không còn trên màn. */
  React.useEffect(() => {
    if (lyDoGiu !== 'trong') return;
    setSrc(null);
    setLoi(false);
  }, [lyDoGiu]);

  React.useEffect(() => {
    if (khoa === null) return undefined;
    let huy = false;
    const may = mayRef.current;
    const video = videoRef.current;
    let hen = 0;

    const dang = (url: string) => {
      const ds = urlRef.current;
      ds.push(url);
      while (ds.length > GIU_URL) URL.revokeObjectURL(ds.shift()!);
      setLoi(false);
      setSrc(url);
    };

    const chup = (tuKhungTrinh: boolean): void => {
      if (huy) return;
      if (may.dangMa) {
        may.doi = () => chup(tuKhungTrinh);
        return;
      }
      const k = layKhung(tuKhungTrinh);
      if (k === 'cho') return; // khung trình kế gọi lại
      const kho = k ? khoChupScope(k.rong, k.cao) : null;
      const tam = tamRef.current ?? (tamRef.current = document.createElement('canvas'));
      if (kho && (tam.width !== kho.w || tam.height !== kho.h)) {
        tam.width = kho.w;
        tam.height = kho.h;
      }
      const ctx = kho ? tam.getContext('2d') : null;
      if (!k || !kho || !ctx) {
        setLoi(true);
        return;
      }
      try {
        /* NGAY trong lượt này — canvas WebGL không giữ bộ đệm qua lượt vẽ kế. */
        ctx.drawImage(k.nguon, 0, 0, kho.w, kho.h);
        may.dangMa = true;
        tam.toBlob((blob) => {
          may.dangMa = false;
          const doi = may.doi;
          may.doi = null;
          if (!huy) {
            if (blob) dang(URL.createObjectURL(blob));
            else setLoi(true);
          }
          doi?.();
        }, 'image/png');
      } catch {
        /* Canvas nhiễm bẩn (media không CORS) — cùng lối thoát với `Histogram.measure`. */
        may.dangMa = false;
        setLoi(true);
      }
    };

    /* Khung TRÌNH ra lúc dừng (tua xong, đổi nguồn) ⇒ chụp lại. rVFC chỉ bắn khi có khung mới — lúc dừng là
       không bắn gì cả; bản không có rVFC (jsdom) nghe `seeked` / `loadeddata`. */
    const coRvfc = !!video && typeof video.requestVideoFrameCallback === 'function';
    const khiTrinh = () => {
      hen = 0;
      if (huy || !video) return;
      chup(true);
      if (!huy) hen = video.requestVideoFrameCallback(khiTrinh);
    };
    const khiSuKien = () => chup(false);
    nguoiNgheVeLai.add(khiSuKien);
    if (video && coRvfc) hen = video.requestVideoFrameCallback(khiTrinh);
    else if (video) {
      video.addEventListener('seeked', khiSuKien);
      video.addEventListener('loadeddata', khiSuKien);
    }
    /* Lượt chụp đầu CHỜ một vi tác vụ: effect của con chạy TRƯỚC effect tua của `VideoPlayer` trong cùng lượt
       commit — chụp ngay là chụp khung trước cú tua. Sau vi tác vụ, cú tua đã đặt `seeking` ⇒ 'cho' ⇒ rVFC. */
    queueMicrotask(() => chup(false));

    return () => {
      huy = true;
      nguoiNgheVeLai.delete(khiSuKien);
      if (video && hen && typeof video.cancelVideoFrameCallback === 'function') video.cancelVideoFrameCallback(hen);
      if (video && !coRvfc) {
        video.removeEventListener('seeked', khiSuKien);
        video.removeEventListener('loadeddata', khiSuKien);
      }
    };
  }, [khoa, layKhung, videoRef]);

  /* Tháo ⇒ nhả mọi URL khung và bitmap tạm. */
  React.useEffect(() => {
    const ds = urlRef.current;
    return () => {
      for (const u of ds.splice(0)) URL.revokeObjectURL(u);
      if (tamRef.current) {
        tamRef.current.width = 0;
        tamRef.current.height = 0;
      }
    };
  }, []);

  const nhanGiu = loi
    ? t('This frame cannot be read')
    : lyDoGiu === 'phat'
      ? t('Updates when paused')
      : lyDoGiu === 'keo'
        ? t('Updates on release')
        : lyDoGiu === 'trong'
          ? t('No frame to measure')
          : null;

  return (
    /* CỘT PHẢI SÂN KHẤU, không hàng trên/dưới hình: sân khấu có thể chỉ còn 55 px chiều cao ở 1280×800 (xem đầu
       hàng công cụ của `VideoPlayer`) — mọi hàng chrome là lấy của hình; bề NGANG thì khung 9:16 để thừa. Cột tự
       cuộn khi sân khấu thấp hơn bảng. */
    <aside data-cut-scope="" aria-label={t('Scopes')} className={`flex flex-col overflow-y-auto ${COT_SCOPE}`}>
      <Scopes
        src={src}
        mauKenh={CHANNEL_COLORS}
        diemDo={false}
        nhanGiu={nhanGiu}
        ghiChu={t(
          'Scopes read the paused frame the way the viewer shows it — clip colour, LUT, adjustment layers and effects included; overlays, B-roll, transitions and subtitles are not — sampled at 320 px. They are read-only: nothing here changes the video or the export. While the video plays or a colour slider is being dragged, the scopes hold the last paused frame.',
        )}
      />
    </aside>
  );
}
