/**
 * XOÁ WATERMARK — PHẦN HÌNH TRÊN CHÍNH KHUNG XEM TRƯỚC: khung hình + hộp vùng + thanh tua.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * 04/09 (sáng, sau khi Đại ca xem bản 2.0) — MỘT GIẢI PHẪU VỚI «DỰNG HIGHLIGHT»
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Lệnh: «Remove watermark cần được design lại giống Build highlight». Bản 2.0: Highlight là một
 * THANH ngang dưới khung xem trước; Watermark là một KHUNG lớn thay khung xem trước, có thanh
 * tiêu đề riêng (tên · chip clip · ? · Clean · ✕), callout riêng, hàng đợi riêng. Hai công cụ
 * cạnh nhau, hai kiểu vỏ. Nay công cụ này tách làm HAI mảnh đúng như Highlight:
 *
 *   · `WatermarkBar.tsx` — THANH cùng khuôn HighlightBar (ô icon · tên · Scan · Draw · Fast/Quality
 *     · Strength · Details · ? · «Clean» · ✕; hàng Trạng thái; hàng đợi), em của thẻ khung xem
 *     trước, ngang hàng với `<HighlightBar />` trong `CutWorkspace`. Mọi QUYẾT ĐỊNH ở đó.
 *   · file này — chỉ còn cái NHÌN THẤY trên sân khấu: khung hình letterbox, hộp vùng kéo được,
 *     hộp nháp khi kéo vẽ, dòng trạng thái đè lên hình, và dải tua ngay dưới khung. Nó vẫn neo
 *     `absolute inset-0` trong thẻ khung xem trước (điều 2 bên dưới) — tức phần vẽ vùng diễn ra
 *     ĐÚNG chỗ khung xem trước, không phải một màn hình riêng.
 *
 * Hai mảnh là hai cây con anh em, không truyền prop được: lô clip, clip đang xem, cờ đang dò sống
 * ở `store/duyetWatermark.ts`. Bản thân hai công cụ LOẠI TRỪ NHAU qua `congCu.congCuSanKhau`.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * 04/09 — «NÚT DRAW … GIẬT LAG, KHÓ CHỈNH VỊ TRÍ»: NGUYÊN NHÂN ĐO ĐƯỢC, VÀ CÚ SỬA
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Đo bằng chính gate (`check:cut:watermark:ui`, phép «C5-mượt», React Profiler đếm commit) trên
 * bản 2.0, một cú kéo 40 pointermove:
 *
 *     40 lượt COMMIT React của cả khung     ← mỗi pointermove là một `setClips(...)`: vẽ lại
 *                                             video + chip clip + callout toạ độ + hàng đợi
 *     40 lần hộp bị THÁO-LẮP LẠI            ← `key` của hộp là TOẠ ĐỘ (`${x}-${y}-${i}`): nhích
 *                                             một pixel là React huỷ element cũ, dựng element mới
 *
 * Cái thứ hai mới là «giật, khó chỉnh»: element đang giữ POINTER CAPTURE bị gỡ khỏi DOM ⇒ trình
 * duyệt THẢ capture ⇒ pointermove kế rơi vào thứ nằm dưới con trỏ — kéo chậm thì vẫn là hộp (đã
 * dời theo), kéo nhanh hay kéo TAY NẮM 12 px thì không ⇒ cú kéo đứt; pointerup lạc ⇒ `thaKeo`
 * không chạy ⇒ `keo.current` không xoá ⇒ rê chuột KHÔNG bấm mà hộp vẫn chạy theo («dính chuột»).
 *
 * Sửa (số đo SAU ở cùng phép: 0 commit · 0 tháo-lắp · đúng 1 commit lúc thả):
 *   1. `key={i}` — hộp là MỘT element từ bấm tới thả; capture không rơi.
 *   2. Trong lúc kéo KHÔNG ghi store/state: hộp mới tính ở pointermove cất vào ref, vẽ thẳng vào
 *      `style` của element trong `requestAnimationFrame` (một lần mỗi khung hình dù chuột bắn
 *      120 Hz). Store chỉ nhận ĐÚNG MỘT lượt `chinhHop` lúc pointerup — cùng hợp đồng với
 *      `<Slider>` (`onChange` kéo, `onCommit` thả).
 *   3. Cú kéo VẼ hộp mới cùng luật: hộp nháp là một element `hidden` mount lúc bấm, vẽ bằng rAF,
 *      thả mới `themHop`.
 *   4. `touch-none` trên khung: trackpad/cảm ứng không cướp cú kéo làm cuộn/zoom; `select-none`
 *      trên cả chế độ: kéo nhanh không bôi xanh chữ trạng thái.
 *   Số đo khung (`getBoundingClientRect`) vẫn đọc MỘT lần lúc bấm — không reflow mỗi khung.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * LỊCH SỬ GIỮ LẠI — vì cả ba cú sửa dưới đây đều là chuyện ĐO ĐƯỢC và có thể tái sinh
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * (mũi FC-UX 28/08) Thay `WatermarkPanel` ba bước bằng một CHẾ ĐỘ trên chính khung xem trước:
 *   1. bước «chọn clip» BỎ — vùng chọn timeline đã trả lời (`nguonChoLuot`);
 *   2. KHÔNG modal — `absolute inset-0` trong thẻ khung xem trước, timeline vẫn sống;
 *   3. KHÔNG nút ADJUST — hộp luôn kéo được, bốn tay nắm luôn ở đó;
 *   4. KHÔNG bước «xuất» — CONFIRM ghi bản sạch vào sân xem trước rồi `watermarkSwap` thay nguồn.
 *
 * KHUÔN LETTERBOX — đo trên WebKit của app (28/08): ô 640×300 + nguồn 1920/1080 ⇒ 427×240 (16/9);
 * ô 900×300 + nguồn 1080/1920 ⇒ 135×240 (9/16); ĐỐI CHỨNG ÂM `w-full` + `aspect-ratio` ⇒ 720×240,
 * tỉ lệ 3,0 — vỡ im lặng. Nên bộ ba `absolute inset-0 m-auto` + `max-h-full max-w-full` +
 * `aspect-ratio` là BẮT BUỘC (§I-bis-15). Tỉ lệ lấy theo KHỔ MÁY DÒ khi đã dò xong (hệ toạ độ
 * của hộp và của ffmpeg), lùi về `videoWidth/videoHeight` khi chưa có. ⚠ Chưa đo ca clip có ma
 * trận xoay (ffprobe khai 1920×1080 + rotate −90): hai khổ khác nhau, hộp sẽ lệch.
 *
 * MŨI FC-PREVIEW (29/08) — «KHÔNG CÓ HIỆN PREVIEW»: ô đen tuyền. Ba căn nguyên, cả ba đã đo:
 *   1. thẻ `<video preload="metadata">` không bao giờ rời t=0; trên WebKit còn dừng ở
 *      `readyState 1`, không giải mã gì. Sửa: MỒI bằng một cú gán `currentTime` (`moiKhung`) —
 *      đo trên WKWebView thật: readyState 1/luma 0 → readyState 4/luma 90,28, khung có sau 92 ms.
 *      TUYỆT ĐỐI KHÔNG nâng `preload` lên `auto` (master 6,5 GB đã làm sập webview).
 *   2. t=0 là khung máy dò cố tình KHÔNG nhìn ⇒ khung nhảy tới mẫu GIỮA (`mocMoiKhung`); ca chưa
 *      đo được thời lượng mồi vào `SAN_MOI_GIAY` chứ không vào 0 (WebKit + edit list: `seeked` nổ
 *      mà không khung nào).
 *   3. không chữ nào nói đang xảy ra gì ⇒ dòng trạng thái ĐÈ LÊN hình; trọng tài «đã có khung» là
 *      `requestVideoFrameCallback` (loadeddata/seeked KHÔNG chứng minh được trên WebKit).
 *
 * MŨI WM-UI (29/08) — (A) `<video controls>` vẽ bộ điều khiển ĐÈ LÊN hộp phủ (đo: giao
 * 34 860 px² ở 1512×950, trọn vẹn hộp) ⇒ bỏ `controls`, dải tua là ANH EM của ô chứa khung trong
 * cột flex — hai hộp anh em không giao nhau ở mọi cỡ cửa sổ. (B) rê timeline thì khung đi theo
 * (playhead → `theoPlayhead` → `mocXem`), chỉ sau khi Đại ca thật sự rê (playhead lúc mở là 0).
 *
 * ⚠ File này export ĐÚNG MỘT giá trị runtime — §I-bis-2 (Fast Refresh).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent, KeyboardEvent as ReactKeyboardEvent } from 'react';
import { Pause, Play, X } from 'lucide-react';
import { Callout, IconButton } from './ui';
import { cn } from './ui/cn';
import { useT } from '../../lib/i18n';
import { useStore } from '../store/useStore';
import { useCongCu } from '../store/congCu';
import { useDuyetWatermark } from '../store/duyetWatermark';
import {
  dichVung,
  doiCoVung,
  mocMoiKhung,
  mocTheoPlayhead,
  nguonDuoiPlayhead,
  pxManHinhSangNguon,
  vungTuKeo,
  type GocKeo,
  type Vung,
} from '../core/watermark';
import { useThamSoWatermark } from '../services/watermarkSettings';

/** Bốn góc kéo được, cùng thứ tự với tay nắm của overlay stage (`data-overlay-handle`). */
const GOC: readonly GocKeo[] = ['tt', 'tp', 'dt', 'dp'];

/** Bước nhích bằng phím mũi tên, tính bằng pixel NGUỒN. Shift = bước lớn. */
const NHICH_PX = 1;
const NHICH_LON_PX = 10;

/** Giây → `m:ss` cho dải tua. Không dùng `formatTimecode` (H:MM:SS): một clip 6 giây hiện
    «0:00:03» là ba con số để đọc một con số. */
function phutGiay(giay: number): string {
  if (!Number.isFinite(giay) || giay < 0) return '0:00';
  const p = Math.floor(giay / 60);
  const g = Math.floor(giay % 60);
  return `${p}:${String(g).padStart(2, '0')}`;
}

/** Vẽ một hộp (px nguồn) lên element bằng % của khung — CÙNG công thức với lượt render React,
    để hộp vẽ bằng rAF lúc kéo và hộp React vẽ lúc thả trùng nhau từng pixel. */
function veHop(el: HTMLElement, v: Vung, khoW: number, khoH: number): void {
  el.style.left = `${(v.x / khoW) * 100}%`;
  el.style.top = `${(v.y / khoH) * 100}%`;
  el.style.width = `${(v.w / khoW) * 100}%`;
  el.style.height = `${(v.h / khoH) * 100}%`;
}

/** Cú kéo hộp đang bay — TOÀN BỘ trong ref, không một `setState` nào giữa bấm và thả. */
interface CuKeo {
  chiSo: number;
  goc: GocKeo | null;
  x0: number;
  y0: number;
  vung: Vung;
  veW: number;
  veH: number;
  clipId: string;
  khoW: number;
  khoH: number;
  /** Element của hộp — nơi rAF vẽ thẳng vào `style`. */
  hop: HTMLElement;
  /** Hộp tính được ở pointermove gần nhất; `null` = chưa nhích một pixel nguồn nào. */
  moi: Vung | null;
  raf: number | null;
}

export function WatermarkStage() {
  const t = useT();

  /* MỌI HOOK ĐỨNG TRÊN `if (!mo) return null` — §I-bis-1. */
  const mo = useCongCu((s) => s.watermarkMo);
  /* Lượt duyệt dùng chung với `WatermarkBar` — từng trường một (luật `check:selectors`). */
  const clips = useDuyetWatermark((s) => s.clips);
  const idHienTai = useDuyetWatermark((s) => s.idHienTai);
  const dangDo = useDuyetWatermark((s) => s.dangDo);
  const theoDoi = useDuyetWatermark((s) => s.theoDoi);
  const chinhHop = useDuyetWatermark((s) => s.chinhHop);
  const xoaHop = useDuyetWatermark((s) => s.xoaHop);
  const themHop = useDuyetWatermark((s) => s.themHop);
  const theoPlayhead = useDuyetWatermark((s) => s.theoPlayhead);
  const thamSo = useThamSoWatermark();

  /* ── MŨI FC-PREVIEW: bốn mẩu trạng thái của CHÍNH khung hình (căn nguyên 1–3 đầu file) ──
     Tất cả nói về CLIP ĐANG XEM và được `khiBatDauNap` dựng lại từ đầu mỗi lần đổi clip —
     thẻ <video> mang `key={id}` nên đổi clip là một element mới, `loadstart` chắc chắn nổ. */
  const videoRef = useRef<HTMLVideoElement>(null);
  /** Khổ do CHÍNH thẻ khai. Lối lùi cho tỉ lệ khuôn khi máy dò chưa/không trả khổ. */
  const [khoThat, setKhoThat] = useState<{ w: number; h: number } | null>(null);
  /** Thời lượng do CHÍNH thẻ khai — CÓ TRƯỚC kết quả dò. `Infinity` (mp4 phân mảnh) bị loại. */
  const [daiGiay, setDaiGiay] = useState(0);
  /** Đã thật sự có một khung hình được giải mã và trình ra chưa. */
  const [coKhung, setCoKhung] = useState(false);
  /** Câu của trình duyệt khi nó từ chối file — không có `onError` thì ô đen câm (finding 2). */
  const [loiKhung, setLoiKhung] = useState<string | null>(null);
  /** Cặp (clip, mốc) đã mồi rồi, dạng `id@giây`. Mồi ĐÚNG MỘT lần cho mỗi cặp: mọi lần vẽ lại
      khác không được sinh thêm một cú seek (seek liên tục là giật khung dưới tay đang kéo),
      nhưng mốc ĐỔI (thẻ khai thời lượng → máy dò trả `durationUs`) thì PHẢI mồi lại. */
  const daMoiRef = useRef<string | null>(null);

  /* ── MŨI WM-UI (A): dải tua riêng ⇒ tự giữ hai mẩu mà `<video controls>` từng giữ hộ; cả hai
     chép từ CHÍNH element (`onPlay`/`onPause`/`onTimeUpdate`), không đoán. */
  const [dangPhat, setDangPhat] = useState(false);
  const [giayThe, setGiayThe] = useState(0);

  /** Playhead lúc MỞ lượt duyệt. Khác nó = Đại ca đã rê thật; từ đó trở đi khung luôn đi theo.
      KHÔNG để playhead lái ngay từ lúc mở: playhead của dự án vừa mở đứng ở 0, và 0 là con số đã
      đo được là không sinh ra khung nào trên WebKit. */
  const mocMoRef = useRef<number | null>(null);
  /* Mỗi LƯỢT duyệt (bấm nút trên thanh timeline ⇒ `luotWatermark` tăng) bắt đầu bằng «playhead
     CHƯA được rê» — cùng nhịp với effect dò của `WatermarkBar`, không phải theo mỗi lần lô đổi. */
  const luot = useCongCu((s) => s.luotWatermark);
  useEffect(() => {
    if (!mo) return;
    mocMoRef.current = useStore.getState().currentTime;
  }, [mo, luot]);

  const khungRef = useRef<HTMLDivElement>(null);
  const keo = useRef<CuKeo | null>(null);

  const clipHienTai = useMemo(
    () => clips.find((c) => c.id === idHienTai) ?? null,
    [clips, idHienTai],
  );

  /* ══ MŨI WM-UI (B) — LƯỚT TIMELINE THÌ KHUNG XEM ĐI THEO ═════════════════════════════════
     Ba dây nối, cả ba là selector TRƯỜNG TRẦN. Chẩn đoán + số đo ở `core/watermark.ts`. */
  const playhead = useStore((s) => s.currentTime);
  const segmentsStore = useStore((s) => s.segments);
  const sourcesStore = useStore((s) => s.sources);

  const duoiPlayhead = useMemo(
    () => nguonDuoiPlayhead(sourcesStore, segmentsStore, playhead),
    [sourcesStore, segmentsStore, playhead],
  );

  useEffect(() => {
    if (!mo || !duoiPlayhead) return;
    // Chưa rê lần nào ⇒ không đụng gì. Xem chú thích chỗ khai `mocMoRef`.
    if (mocMoRef.current !== null && playhead === mocMoRef.current) return;
    mocMoRef.current = null;
    theoPlayhead(duoiPlayhead.id, duoiPlayhead.giaySo);
  }, [mo, duoiPlayhead, playhead, theoPlayhead]);

  /* ══ KHUNG HÌNH ĐEM RA CHO ĐẠI CA XEM (mũi FC-PREVIEW) — một MỐC, một cú MỒI, một TRẠNG THÁI ══ */

  /**
   * Giây nào của clip được đem ra trình. Ưu tiên: (1) `durationUs` máy dò (ffprobe, về sau);
   * (2) thời lượng của chính thẻ (có ngay khi `loadedmetadata`); (3) không đo được cả hai ⇒
   * `mocMoiKhung` lùi về `SAN_MOI_GIAY`, KHÔNG về 0. PLAYHEAD THẮNG khi đang trỏ ĐÚNG clip này —
   * dùng lại nguyên cú seek `moiKhung` chứ không mở đường điều khiển thứ hai cho thẻ <video>.
   */
  const mocXem = useMemo(() => {
    const us =
      clipHienTai && clipHienTai.durationUs > 0
        ? clipHienTai.durationUs
        : Math.round(daiGiay * 1_000_000);
    if (theoDoi && clipHienTai && theoDoi.id === clipHienTai.id) {
      const dai = us > 0 ? us / 1_000_000 : daiGiay;
      return mocTheoPlayhead(theoDoi.giay, dai);
    }
    return mocMoiKhung(us, thamSo.do.sampleFrames);
  }, [clipHienTai, daiGiay, thamSo.do.sampleFrames, theoDoi]);

  /**
   * MỘT CÚ SEEK, VÀ NÓ LÀ CẢ CÚ SỬA CỦA CĂN NGUYÊN 1 (đo trên WKWebView thật, 29/08 — bảng ở
   * `core/watermark.ts::SAN_MOI_GIAY`). TUYỆT ĐỐI KHÔNG ĐỤNG `preload`: một cú seek là MỘT range
   * request, dù file nặng bao nhiêu.
   */
  const moiKhung = useCallback(() => {
    const v = videoRef.current;
    if (!v || !clipHienTai) return;
    if (v.readyState < 1 /* HAVE_METADATA */) return;
    const khoa = `${clipHienTai.id}@${mocXem}`;
    if (daMoiRef.current === khoa) return;
    try {
      v.currentTime = mocXem;
    } catch {
      /* Chưa seek được (chưa có `seekable`): effect dưới gọi lại khi `mocXem` đổi. Ném ở đây thì
         kéo cả handler `loadedmetadata` chết theo và mất luôn khổ + thời lượng. */
      return;
    }
    daMoiRef.current = khoa;
  }, [clipHienTai, mocXem]);

  /* `mocXem` đi qua HAI nấc nên cú mồi chạy lại khi nó đổi. `daMoiRef` giữ đúng MỘT cú seek cho
     mỗi cặp (clip, mốc) dù effect nổ mỗi lần `clipHienTai` dựng lại. */
  useEffect(() => {
    moiKhung();
  }, [moiKhung]);

  /** `loadstart` của element MỚI (đổi clip ⇒ `key` đổi ⇒ element mới): quên sạch clip cũ. */
  const khiBatDauNap = useCallback(() => {
    setKhoThat(null);
    setDaiGiay(0);
    setCoKhung(false);
    setLoiKhung(null);
    daMoiRef.current = null;
    setDangPhat(false);
    setGiayThe(0);
  }, []);

  const khiCoSoDo = useCallback(() => {
    const v = videoRef.current;
    if (!v) return;
    if (v.videoWidth > 0 && v.videoHeight > 0) setKhoThat({ w: v.videoWidth, h: v.videoHeight });
    // `Infinity` LÀ một câu trả lời thật của mp4 phân mảnh — chỉ số hữu hạn dương mới được nhận.
    if (Number.isFinite(v.duration) && v.duration > 0) setDaiGiay(v.duration);
    moiKhung();
  }, [moiKhung]);

  /**
   * Có khung thật rồi thì tắt dòng «đang mở khung hình» — NHƯNG `loadeddata`/`seeked` KHÔNG
   * CHỨNG MINH ĐƯỢC ĐIỀU ĐÓ Ở WEBKIT (đo 29/08: cả hai nổ, readyState 4, canvas không một pixel
   * video), nên ở đâu có `requestVideoFrameCallback` thì nhường quyền phán cho nó.
   */
  const khiCoKhung = useCallback(() => {
    const v = videoRef.current;
    if (v && Number.isFinite(v.currentTime)) setGiayThe(v.currentTime);
    if (v && typeof v.requestVideoFrameCallback === 'function') return;
    setCoKhung(true);
  }, []);

  /* Trọng tài THẬT. Đăng ký lại theo `clipHienTai?.id` vì thẻ mang `key={id}`. Chỉ cần khung
     ĐẦU TIÊN — bắt được rồi thì huỷ. */
  useEffect(() => {
    const v = videoRef.current;
    if (!v || typeof v.requestVideoFrameCallback !== 'function') return;
    let handle: number | null = v.requestVideoFrameCallback(() => {
      handle = null;
      setCoKhung(true);
    });
    return () => {
      if (handle !== null) v.cancelVideoFrameCallback?.(handle);
    };
  }, [clipHienTai?.id, clipHienTai?.url]);

  const khiChayGio = useCallback(() => {
    const v = videoRef.current;
    if (v && Number.isFinite(v.currentTime)) setGiayThe(v.currentTime);
  }, []);

  const khiHongKhung = useCallback(() => {
    setCoKhung(false);
    setLoiKhung(
      t('No preview for this file - the browser cannot decode it. The cleanup itself runs FFmpeg and does not need one.'),
    );
  }, [t]);

  /** Thời lượng cho thanh tua — cùng thứ tự ưu tiên với `mocXem`. */
  const daiXem = useMemo(() => {
    if (clipHienTai && clipHienTai.durationUs > 0) return clipHienTai.durationUs / 1_000_000;
    return daiGiay;
  }, [clipHienTai, daiGiay]);

  const batTatPhat = useCallback(() => {
    const v = videoRef.current;
    if (!v) return;
    /* `play()` trả Promise và nó TỪ CHỐI được — bắt lấy, vì cờ `dangPhat` do `onPlay`/`onPause`
       quyết. */
    if (v.paused) void v.play().catch(() => setDangPhat(false));
    else v.pause();
  }, []);

  const tua = useCallback((giay: number) => {
    const v = videoRef.current;
    if (!v || !Number.isFinite(giay)) return;
    try {
      v.currentTime = Math.max(0, giay);
    } catch {
      return;
    }
    setGiayThe(Math.max(0, giay));
  }, []);

  /** Tỉ lệ khuôn của thẻ khung — khổ máy dò TRƯỚC, khổ thẻ chỉ là lối lùi lúc chưa dò xong. */
  const tiLeKhung = useMemo(() => {
    if (clipHienTai && clipHienTai.width > 0 && clipHienTai.height > 0) {
      return `${clipHienTai.width} / ${clipHienTai.height}`;
    }
    if (khoThat) return `${khoThat.w} / ${khoThat.h}`;
    return undefined;
  }, [clipHienTai, khoThat]);

  /* ══ KÉO HỘP (di chuyển + đổi cỡ) — mượt: ref + rAF khi kéo, MỘT lượt store khi thả ════════
     Vì sao không `setState` mỗi pointermove: xem bảng đo ở đầu file. */

  const batDauKeo = useCallback(
    (e: ReactPointerEvent<HTMLElement>, chiSo: number, goc: GocKeo | null) => {
      const clip = clipHienTai;
      if (!clip) return;
      const vung = clip.regions[chiSo];
      if (!vung) return;
      const hop = (e.currentTarget as HTMLElement).closest('[data-wm-region]') as HTMLElement | null;
      if (!hop) return;
      /* Số đo khung đọc MỘT LẦN lúc bắt đầu: khung không đổi cỡ giữa một cú kéo, và
         `getBoundingClientRect()` trong vòng pointermove là một lượt reflow cho mỗi khung hình.
         Dưới jsdom nó trả 0 (§I-bis mục 16) và `pxManHinhSangNguon` trả 0 — cú kéo không làm gì. */
      const rect = khungRef.current?.getBoundingClientRect();
      e.currentTarget.setPointerCapture?.(e.pointerId);
      keo.current = {
        chiSo,
        goc,
        x0: e.clientX,
        y0: e.clientY,
        vung: { x: vung.x, y: vung.y, w: vung.w, h: vung.h },
        veW: rect?.width ?? 0,
        veH: rect?.height ?? 0,
        clipId: clip.id,
        khoW: clip.width,
        khoH: clip.height,
        hop,
        moi: null,
        raf: null,
      };
      e.stopPropagation();
    },
    [clipHienTai],
  );

  const keoDi = useCallback((e: ReactPointerEvent<HTMLElement>) => {
    const k = keo.current;
    if (!k) return;
    const dx = pxManHinhSangNguon(e.clientX - k.x0, k.veW, k.khoW);
    const dy = pxManHinhSangNguon(e.clientY - k.y0, k.veH, k.khoH);
    // Chưa nhích một pixel nguồn nào thì KHÔNG là chỉnh tay (một cú bấm hụt sẽ hạ cờ `auto`
    // và làm hỏng đúng cái phân biệt tự dò / đã chỉnh) — vẽ lại hộp gốc, không ghi gì.
    k.moi =
      dx === 0 && dy === 0
        ? null
        : k.goc
          ? doiCoVung(k.vung, k.goc, dx, dy, k.khoW, k.khoH)
          : dichVung(k.vung, dx, dy, k.khoW, k.khoH);
    // Một lượt vẽ mỗi KHUNG HÌNH, dù chuột bắn 120 Hz: rAF đã treo thì chỉ cập nhật `moi`.
    if (k.raf === null) {
      k.raf = requestAnimationFrame(() => {
        k.raf = null;
        veHop(k.hop, k.moi ?? k.vung, k.khoW, k.khoH);
      });
    }
  }, []);

  const thaKeo = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => {
      const k = keo.current;
      if (!k) return;
      keo.current = null;
      if (k.raf !== null) cancelAnimationFrame(k.raf);
      e.currentTarget.releasePointerCapture?.(e.pointerId);
      // ĐÚNG MỘT lượt ghi store cho cả cú kéo. Không nhích thì không ghi (giữ cờ `auto`).
      if (k.moi) chinhHop(k.clipId, k.chiSo, k.moi);
      else veHop(k.hop, k.vung, k.khoW, k.khoH);
    },
    [chinhHop],
  );

  /* ══ KÉO VẼ HỘP MỚI trên vùng trống của khung (mũi FC-LUỒNG) — cùng luật ref + rAF ═══════
     Hộp/tay nắm đã `stopPropagation` ở pointerdown nên cú kéo bắt đầu TRÊN một hộp không rơi vào
     đây. Move/up nghe ở WINDOW chứ không capture: capture trên khung là cướp sự kiện của những
     thứ nằm TRONG khung. Cú bấm không kéo ra nổi `CANH_TOI_THIEU_PX` thì `vungTuKeo` trả null. */
  const [dangVe, setDangVe] = useState(false);
  const nhapRef = useRef<HTMLDivElement>(null);
  const batDauVe = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      const clip = clipHienTai;
      if (!clip || clip.width === 0 || dangDo) return;
      const hop = khungRef.current?.getBoundingClientRect();
      // jsdom/khung chưa layout: 0 × 0 — không vẽ được thì không vẽ, không chia cho 0.
      if (!hop || !(hop.width > 0) || !(hop.height > 0)) return;
      const k = { x0: e.clientX, y0: e.clientY, hop, clipId: clip.id, khoW: clip.width, khoH: clip.height };
      const tinh = (ev: { clientX: number; clientY: number }) =>
        vungTuKeo(
          k.x0 - k.hop.left, k.y0 - k.hop.top,
          ev.clientX - k.hop.left, ev.clientY - k.hop.top,
          k.hop.width, k.hop.height, k.khoW, k.khoH,
        );
      let nhap: Vung | null = null;
      let raf: number | null = null;
      const onMove = (ev: PointerEvent) => {
        nhap = tinh(ev);
        if (raf !== null) return;
        raf = requestAnimationFrame(() => {
          raf = null;
          const el = nhapRef.current;
          if (!el) return;
          if (nhap) {
            veHop(el, nhap, k.khoW, k.khoH);
            el.hidden = false;
          } else {
            el.hidden = true;
          }
        });
      };
      const onUp = (ev: PointerEvent) => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        if (raf !== null) cancelAnimationFrame(raf);
        setDangVe(false);
        const v = tinh(ev);
        if (v) themHop(k.clipId, v);
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      setDangVe(true);
    },
    [clipHienTai, dangDo, themHop],
  );

  /** Nhích/đổi cỡ bằng phím — đường duy nhất dùng được khi không có chuột, và đường mà gate đo. */
  const phimHop = useCallback(
    (e: ReactKeyboardEvent<HTMLElement>, chiSo: number) => {
      const clip = clipHienTai;
      if (!clip) return;
      const v = clip.regions[chiSo];
      if (!v) return;
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        xoaHop(clip.id, chiSo);
        return;
      }
      const b = e.shiftKey ? NHICH_LON_PX : NHICH_PX;
      const dx = e.key === 'ArrowLeft' ? -b : e.key === 'ArrowRight' ? b : 0;
      const dy = e.key === 'ArrowUp' ? -b : e.key === 'ArrowDown' ? b : 0;
      if (dx === 0 && dy === 0) return;
      e.preventDefault();
      // Alt = ĐỔI CỠ bằng góc dưới-phải (mép trên-trái đứng yên); không Alt = DI CHUYỂN.
      const moi = e.altKey
        ? doiCoVung(v, 'dp', dx, dy, clip.width, clip.height)
        : dichVung(v, dx, dy, clip.width, clip.height);
      chinhHop(clip.id, chiSo, moi);
    },
    [chinhHop, clipHienTai, xoaHop],
  );

  if (!mo) return null;

  return (
    <div
      data-wm-stage
      role="region"
      aria-label={t('Remove watermark')}
      /* `absolute inset-0` trong CHÍNH thẻ khung xem trước, không phải `fixed inset-0`: đây là
         một CHẾ ĐỘ của khung xem trước, không phải một cửa sổ đè lên app. `select-none`: kéo
         nhanh không bôi chọn chữ trạng thái. */
      className="absolute inset-0 z-20 flex select-none flex-col overflow-hidden bg-canvas"
    >
      {/* ── KHUNG HÌNH + LỚP PHỦ VÙNG — thấy vùng NGAY TRÊN PREVIEW ─────────────────────────── */}
      <div className="relative min-h-0 flex-1 overflow-hidden bg-sunken">
        {clipHienTai ? (
          <div
            ref={khungRef}
            data-wm-frame={`${clipHienTai.width}x${clipHienTai.height}`}
            /* §I-bis-15: bộ ba `absolute inset-0 m-auto` + `max-h-full max-w-full` + `aspect-ratio`.
               `touch-none`: trackpad/cảm ứng không cướp cú kéo hộp làm cuộn/zoom. */
            className="absolute inset-0 m-auto max-h-full max-w-full touch-none"
            onPointerDown={batDauVe}
            style={{ aspectRatio: tiLeKhung }}
          >
            {clipHienTai.url ? (
              // `muted` + `preload="metadata"` — KHÔNG nâng lên `auto` (§I-bis-9); cú mồi
              // `moiKhung` là đường lấy khung hình. `controls` ĐÃ BỎ (mũi WM-UI).
              <video
                key={clipHienTai.id}
                ref={videoRef}
                src={clipHienTai.url}
                muted
                playsInline
                preload="metadata"
                data-wm-video
                onLoadStart={khiBatDauNap}
                onLoadedMetadata={khiCoSoDo}
                onLoadedData={khiCoKhung}
                onSeeked={khiCoKhung}
                onError={khiHongKhung}
                onPlay={() => setDangPhat(true)}
                onPause={() => setDangPhat(false)}
                onEnded={() => setDangPhat(false)}
                onTimeUpdate={khiChayGio}
                className="h-full w-full"
              />
            ) : null}

            {/* ── DÒNG TRẠNG THÁI CỦA KHUNG (căn nguyên 3): ĐÈ LÊN chứ không THAY khung hình.
                Góc trên-trái để không che watermark; `pointer-events-none` để không nuốt cú kéo. */}
            {(() => {
              const cau = loiKhung
                ? loiKhung
                : clipHienTai.pha === 'dangDo'
                  ? t('Scanning for the watermark...')
                  : !clipHienTai.url
                    ? t('No preview for this file - the browser cannot decode it. The cleanup itself runs FFmpeg and does not need one.')
                    : !coKhung
                      ? t('Opening the frame...')
                      : null;
              return cau ? (
                <div
                  data-wm-trangthai={loiKhung ? 'loi' : clipHienTai.pha === 'dangDo' ? 'dangDo' : !coKhung ? 'dangMo' : 'san'}
                  className="pointer-events-none absolute left-2 top-2 max-w-[85%] rounded-control bg-surface/85 px-2 py-1 text-caption text-ink-soft shadow-raised"
                >
                  {cau}
                </div>
              ) : null;
            })()}

            {clipHienTai.regions.map((r, i) =>
              clipHienTai.width > 0 && clipHienTai.height > 0 ? (
                <div
                  /* `key={i}`, KHÔNG PHẢI toạ độ: hộp phải là MỘT element suốt cú kéo — xem bảng đo
                     «giật lag» đầu file (40 lần tháo-lắp / 40 pointermove trên bản 2.0). */
                  key={i}
                  role="button"
                  tabIndex={0}
                  data-wm-region={r.auto ? 'auto' : 'manual'}
                  data-wm-box={`${r.x},${r.y},${r.w},${r.h}`}
                  aria-label={t('Watermark region {index}', { index: i + 1 })}
                  title={t('Drag the box to move it, or its corners to resize it. Arrow keys nudge; hold Alt to resize.')}
                  onPointerDown={(e) => batDauKeo(e, i, null)}
                  onPointerMove={keoDi}
                  onPointerUp={thaKeo}
                  onPointerCancel={thaKeo}
                  onKeyDown={(e) => phimHop(e, i)}
                  className={cn(
                    'absolute cursor-move',
                    // TỰ DÒ vs ĐÃ CHỈNH phải khác nhau bằng HÌNH: nét đứt vs nét liền.
                    r.auto
                      ? 'border-2 border-dashed border-brand'
                      : 'border-2 border-solid border-warn-ink',
                  )}
                  style={{
                    /* Viền tối MỎNG ôm ngoài viền màu — hộp 61×61 px nguồn là ~17×17 px trên màn,
                       viền brand mảnh chìm mất trên khung sáng. `outline` không chiếm chỗ trong
                       hộp nên KHÔNG một pixel toạ độ nào đổi. */
                    outline: '1px solid rgba(0,0,0,0.65)',
                    left: `${(r.x / clipHienTai.width) * 100}%`,
                    top: `${(r.y / clipHienTai.height) * 100}%`,
                    width: `${(r.w / clipHienTai.width) * 100}%`,
                    height: `${(r.h / clipHienTai.height) * 100}%`,
                  }}
                >
                  {/* Bốn tay nắm LUÔN Ở ĐÓ — không có nút ADJUST nào phải bấm trước. */}
                  {GOC.map((g) => (
                    <span
                      key={g}
                      data-wm-handle={g}
                      role="presentation"
                      onPointerDown={(e) => batDauKeo(e, i, g)}
                      onPointerMove={keoDi}
                      onPointerUp={thaKeo}
                      onPointerCancel={thaKeo}
                      className={cn(
                        'absolute size-3 rounded-chip border-2 border-warn-ink bg-surface',
                        g === 'tt' && '-left-1.5 -top-1.5 cursor-nwse-resize',
                        g === 'tp' && '-right-1.5 -top-1.5 cursor-nesw-resize',
                        g === 'dt' && '-bottom-1.5 -left-1.5 cursor-nesw-resize',
                        g === 'dp' && '-bottom-1.5 -right-1.5 cursor-nwse-resize',
                      )}
                    />
                  ))}
                  {/* Nút ✕ XOÁ HỘP — trên mép trên, GIỮA hai tay nắm góc. `stopPropagation` ở cả
                      pointerdown lẫn click: một cú bấm ✕ không được mở một cú kéo hộp. */}
                  <button
                    type="button"
                    data-wm-xoa={i}
                    aria-label={t('Delete region {index}', { index: i + 1 })}
                    title={t('Delete this box - the picture under it is left untouched.')}
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      xoaHop(clipHienTai.id, i);
                    }}
                    className="absolute -top-3 left-1/2 flex size-5 -translate-x-1/2 items-center justify-center rounded-chip bg-surface text-ink-soft shadow-raised hover:text-danger"
                  >
                    <X className="size-3" />
                  </button>
                </div>
              ) : null,
            )}

            {/* Hộp NHÁP của cú kéo vẽ — mount lúc bấm (ẩn), rAF vẽ, thả là gỡ. Nét chấm, không tay
                nắm, không bắt sự kiện. */}
            {dangVe && clipHienTai.width > 0 && clipHienTai.height > 0 && (
              <div
                ref={nhapRef}
                data-wm-nhap
                aria-hidden="true"
                hidden
                className="pointer-events-none absolute border-2 border-dotted border-warn-ink"
              />
            )}
          </div>
        ) : (
          <div className="flex h-full items-center justify-center p-4">
            <Callout tone="neutral" size="sm">
              {t('Load one or more videos with SOURCE first — this tool cleans the files you already have on the timeline.')}
            </Callout>
          </div>
        )}
      </div>

      {/* ── DẢI TUA (mũi WM-UI (A)) — ANH EM của ô chứa khung, KHÔNG PHẢI CON: hai hộp anh em
          trong một cột flex không giao nhau ở bất kỳ cỡ cửa sổ nào. Chỉ hiện khi CÓ nguồn phát. */}
      {clipHienTai?.url ? (
        <div
          data-wm-dieukhien
          className="flex shrink-0 items-center gap-2 bg-sunken px-3 py-1.5"
        >
          <IconButton
            size="sm"
            variant="secondary"
            onClick={batTatPhat}
            disabled={!coKhung}
            title={dangPhat ? t('Pause') : t('Play')}
            aria-label={dangPhat ? t('Pause') : t('Play')}
          >
            {dangPhat ? <Pause /> : <Play />}
          </IconButton>
          {/* `<input type="range">`: kéo được bằng chuột, đi được bằng phím, đọc được bằng trình
              đọc màn hình mà không phải viết một dòng nào. */}
          <input
            type="range"
            data-wm-thanhchay
            min={0}
            max={daiXem > 0 ? daiXem : 0}
            step={0.01}
            value={Math.min(giayThe, daiXem > 0 ? daiXem : 0)}
            disabled={!(daiXem > 0)}
            onChange={(e) => tua(Number(e.target.value))}
            aria-label={t('Scrub this clip')}
            className="h-1 min-w-0 flex-1 cursor-pointer accent-brand"
          />
          <span className="shrink-0 text-mono-sm text-ink-soft">
            {`${phutGiay(giayThe)} / ${phutGiay(daiXem)}`}
          </span>
        </div>
      ) : null}
    </div>
  );
}
