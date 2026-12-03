/**
 * LỚP BẮT THAO TÁC CỦA BA CÔNG CỤ VÁ — Spot Healing Brush · Healing Brush · Patch Tool.
 *
 * ==========================================================================================
 * BA CÔNG CỤ, BA THAO TÁC THẬT SỰ KHÁC NHAU
 * ==========================================================================================
 * Chép đúng Photoshop, vì đó là cái tay thợ ảnh đã quen:
 *
 *   Spot Healing Brush   rà lên vết, hết. Không chọn gì. App tự lấy chỗ lành quanh vết mà vá.
 *                        Hai nút riêng `quick` (tại chỗ, ~2 ms) và `ai` (LaMa, ~2 s) — quyết
 *                        định E1 của Boss (hàng E1, bảng §M1 của `docs/BAY-RETOUCH.md`).
 *   Healing Brush        Alt+bấm CHỌN NGUỒN trước, rồi rà. Kết cấu lấy từ nguồn, còn sáng-tối
 *                        và màu khớp theo ĐÍCH. Chưa chọn nguồn thì lớp này KHÔNG cho rà: rà
 *                        được mà chưa có nguồn nghĩa là app tự đoán nguồn, tức nó đã biến thành
 *                        Spot Healing Brush và hai nút khác nhau làm một việc.
 *   Patch Tool           khoanh một VÙNG kín bằng tay, rồi KÉO vùng đó sang chỗ lành. Không có
 *                        cọ, không có bán kính cọ — chỉ có đường khoanh và vector kéo.
 *
 * Hai công cụ đầu là CỌ nên chúng dùng lại nguyên `useBrushStroke` (mật độ stamp 45% bán kính,
 * nội suy khi con trỏ nhảy xa, listener mức window chống mất `setPointerCapture` của WebKit,
 * một-nét-một-undo). Patch KHÔNG phải cọ — nó có hai pha (khoanh, rồi kéo) và một trạng thái
 * sống giữa hai pha, thứ hook kia không có chỗ chứa. Nên nó có bộ bắt sự kiện riêng, và đó là
 * lý do chính đáng duy nhất để không dùng lại hook.
 *
 * ==========================================================================================
 * MÀU NÓI RA CÁI GIÁ
 * ==========================================================================================
 * E1 chốt hai nút riêng vì Đại ca muốn **biết trước có phải chờ hay không**. Cái biết-trước đó
 * không được dừng ở cái nút: lúc đang rà, nét cũng phải nói. Nét `quick` màu lam (thao tác tức
 * thì), nét `ai` màu hổ phách (~2 giây), nét `clone` màu lục (tức thì, nhưng lấy từ NGUỒN nên
 * phải phân biệt được với `quick` khi nhìn lại lịch sử thao tác).
 */
import React from 'react';
import { useT } from '../lib/i18n';

import { BrushCursor, StrokeShape, useBrushStroke } from './SpotOverlay';
import { KhungCatNet, useNetVe, type DiemNet } from './canvas/useNetVe';
import type { HealStrokeAny, HealToolMode } from '../lib/healTools';
import { pointInPolygon, polygonPath } from '../lib/healTools';
import { useHealStore } from '../store/useHealStore';

/** Lam = tức thì · hổ phách = phải chờ · lục = lấy từ nguồn. Xem khối ghi chú ở đầu file.
 *  `nen` (Xoá vật thể nền, V4) và `move` (Dời vật thể, RT-03) CÙNG hổ phách với `ai` — cùng một
 *  cái giá LaMa, chỉ khác cỡ vùng; bịa màu thứ tư là bịa một nghĩa không tồn tại. */
const STROKE_COLOR: Record<HealToolMode, string> = {
  quick: 'rgba(21,112,239,.30)',
  ai: 'rgba(240,158,26,.34)',
  clone: 'rgba(26,170,110,.30)',
  patch: 'rgba(26,170,110,.30)',
  nen: 'rgba(240,158,26,.34)',
  move: 'rgba(240,158,26,.34)',
  /* `van` (HM-RT-12) — LAM như `quick`: cùng thao tác, cùng cái giá tức thì (vài ms). Không bịa màu
     thứ tư; dòng nét trong bảng mới là chỗ phân biệt hai chế độ («Vá giữ vân»). */
  van: 'rgba(21,112,239,.30)',
};

export interface HealOverlayProps {
  left: number;
  top: number;
  drawW: number;
  drawH: number;
  /** Công cụ đang cầm. Lớp này chỉ được gắn khi khác `'off'`. */
  tool: HealToolMode;
  /** Bán kính cọ, tỉ lệ cạnh dài. Patch dùng nó làm bề rộng hoà biên. */
  radius: number;
  /** Nguồn của Healing Brush, tỉ lệ 0..1. */
  source: { x: number; y: number } | null;
  onSourceChange: (next: { x: number; y: number } | null) => void;
  strokes: HealStrokeAny[];
  onChange: (next: HealStrokeAny[]) => void;
}

/* ════════════════════════════════════════════════════════════════════════════════════════
   HAI CÔNG CỤ CỌ — Spot Healing Brush (quick/ai) và Healing Brush (clone)
   ════════════════════════════════════════════════════════════════════════════════════════ */

function BrushTool({
  left, top, drawW, drawH, tool, radius, source, onSourceChange, strokes, onChange,
}: HealOverlayProps) {
  const t = useT();
  /* `strokes`/`tool`/`radius`/`source` phải đọc qua ref: `onCommit` chạy từ listener mức window
     đăng ký lúc bấm chuột xuống, nên closure của nó giữ bản CŨ. Cùng bài với `liveRef` bên trong
     hook, chỉ là ở tầng người gọi — và cùng bài với `SpotOverlay`. */
  const live = React.useRef({ strokes, onChange, tool, radius, source });
  live.current = { strokes, onChange, tool, radius, source };

  /**
   * ALT+BẤM ĐẶT NGUỒN, và nó phải chặn nét lại chứ không chỉ đặt thêm.
   *
   * Không `return false` thì cú Alt+bấm vừa đặt nguồn vừa mở một nét rà tại chính điểm nguồn —
   * người dùng chọn chỗ da lành rồi thấy chỗ da lành đó bị vá.
   *
   * Nằm TRONG `truocKhiVe` của đường con trỏ dùng chung chứ không phải một handler
   * `pointerdown` riêng: bản cũ tự đo `getBoundingClientRect()` ở đây, tức một hệ toạ độ thứ hai
   * cho cùng một lớp phủ — đúng loại phân kỳ đẻ ra bug «cọ giật ở rìa» (xem `canvas/useNetVe.ts`).
   * `d.x`/`d.y` đã được CHIẾU vào khung ảnh nên nguồn không bao giờ rơi ra ngoài tấm ảnh.
   */
  const needSource = tool === 'clone' && !source;
  const truocKhiVe = React.useCallback((d: DiemNet, e: React.PointerEvent<SVGSVGElement>) => {
    const { tool: m, source: src } = live.current;
    if (m === 'clone' && (e.altKey || e.metaKey)) {
      onSourceChange({ x: d.x / Math.max(1, drawW), y: d.y / Math.max(1, drawH) });
      return false;
    }
    return !(m === 'clone' && !src);
  }, [drawW, drawH, onSourceChange]);

  const brush = useBrushStroke({
    drawW,
    drawH,
    radius,
    layout: 'xy',
    truocKhiVe,
    onCommit: React.useCallback((points: number[]) => {
      if (points.length < 2) return;
      const { strokes: cur, onChange: fire, tool: m, radius: r, source: src } = live.current;
      if (m === 'clone' && !src) return;
      /* MỘT nét = MỘT phần tử = MỘT bước undo. `tool`, `radius` và `source` được CHỐT vào nét
         tại đây, không đọc lại lúc render: đổi cọ hay dời nguồn sau đó không được phép sửa lại
         việc đã làm. */
      const next: HealStrokeAny = { mode: m, radius: r, points, enabled: true };
      if (m === 'clone' && src) next.source = [src.x, src.y];
      /* Kiểu của cọ giữ vân (HM-RT-12) CHỐT vào nét như cỡ cọ. Đọc store LÚC NHẢ (không qua prop):
         nó là tuỳ chọn phiên của công cụ, `Viewer` không cần biết. Vân thật = VẮNG khoá. */
      if (m === 'van') {
        const k = useHealStore.getState().vanKieu;
        if (k) next.kieu = k;
      }
      fire([...cur, next]);
    }, []),
  });

  /* Nguồn DI CHUYỂN THEO NÉT, đúng như Photoshop: chấm nguồn cách đầu nét bao nhiêu thì trong
     lúc rà nó giữ nguyên khoảng cách ấy. Không vẽ phần này thì người dùng không có cách nào
     biết kết cấu đang được lấy từ đâu, và Healing Brush thành một trò may rủi. */
  const liveSourcePx = React.useMemo(() => {
    if (!source) return null;
    const sx = source.x * drawW;
    const sy = source.y * drawH;
    if (brush.stroke.length < 2) return { x: sx, y: sy };
    const dx = (brush.stroke[brush.stroke.length - 2] - brush.stroke[0]) * drawW;
    const dy = (brush.stroke[brush.stroke.length - 1] - brush.stroke[1]) * drawH;
    return { x: sx + dx, y: sy + dy };
  }, [source, brush.stroke, drawW, drawH]);

  return (
    <svg
      ref={brush.svgRef}
      className="absolute z-10 cursor-none"
      {...brush.props}
      style={{ ...brush.props.style, left: `${left}px`, top: `${top}px`, width: `${drawW}px`, height: `${drawH}px` }}
      role="application"
      /* Khoá là câu TIẾNG ANH, bản Việt nằm ở `i18n.retouch.ts` — trước 12/09 ba câu này gõ
         cứng tiếng Việt, nên phiên tiếng Anh cũng nghe máy đọc tiếng Việt. */
      aria-label={
        tool === 'ai'
          ? t('Brush over the blemish to remove it with AI')
          : tool === 'clone'
            ? t('Alt-click to pick a source, then brush over the blemish')
            : tool === 'van'
              ? t('Brush over the blemish — real skin texture is copied from nearby')
              : t('Brush over the blemish for a quick fix')
      }
    >
      {/* NỘI DUNG bị cắt trong lòng ảnh, VÒNG CỌ thì không — xem `KhungCatNet`. */}
      <KhungCatNet W={drawW} H={drawH}>
      <StrokeShape
        stroke={brush.stroke}
        step={2}
        drawW={drawW}
        drawH={drawH}
        rPx={brush.rPx}
        color={STROKE_COLOR[tool]}
      />

      {/* CHẤM NGUỒN — chữ thập trong vòng tròn, đúng ký hiệu Photoshop dùng cho Clone/Heal. */}
      {liveSourcePx && (
        <g pointerEvents="none">
          <circle cx={liveSourcePx.x} cy={liveSourcePx.y} r={brush.rPx} fill="none"
            stroke="rgba(0,0,0,.55)" strokeWidth={2.5} />
          <circle cx={liveSourcePx.x} cy={liveSourcePx.y} r={brush.rPx} fill="none"
            stroke="#2ecc8f" strokeWidth={1.25} strokeDasharray="4 3" />
          <line x1={liveSourcePx.x - 7} y1={liveSourcePx.y} x2={liveSourcePx.x + 7} y2={liveSourcePx.y}
            stroke="#2ecc8f" strokeWidth={1.4} />
          <line x1={liveSourcePx.x} y1={liveSourcePx.y - 7} x2={liveSourcePx.x} y2={liveSourcePx.y + 7}
            stroke="#2ecc8f" strokeWidth={1.4} />
        </g>
      )}
      </KhungCatNet>

      {brush.cursor && <BrushCursor x={brush.cursor.x} y={brush.cursor.y} rPx={brush.rPx} />}

      {/* Chưa chọn nguồn thì nói ra, ngay giữa ảnh. Con trỏ không ăn mà không có lời giải thích
          là đúng cái đã bị báo lỗi ("healing tool chưa cho phép hoạt động"). */}
      {needSource && (
        <foreignObject x={0} y={Math.max(0, drawH / 2 - 20)} width={drawW} height={40}>
          <div className="flex h-10 w-full items-center justify-center">
            <span className="rounded-control bg-black/70 px-3 py-1 text-label text-white">
              {t('Alt + click a clean area to set the source')}
            </span>
          </div>
        </foreignObject>
      )}
    </svg>
  );
}

/* ════════════════════════════════════════════════════════════════════════════════════════
   PATCH TOOL — khoanh vùng, rồi kéo vùng sang chỗ lành.
   V4: cũng phục vụ chế độ `nen` (Xoá vật thể nền) — CÙNG pha khoanh, KHÔNG có pha kéo: nhả
   chuột là vùng khoanh thành một nét `mode:'nen'` ngay (nội dung do LaMa sinh từ ngữ cảnh,
   không chép từ chỗ người dùng trỏ — nên không có gì để mà kéo). Dùng lại nguyên bộ bắt lasso
   (listener mức window, lọc đỉnh, Esc) thay vì chép nó ra một component thứ hai.
   RT-03: cũng phục vụ chế độ `move` (Dời vật thể) — CẢ HAI pha như Patch, chỉ khác NGHĨA của cú
   kéo (kéo chính cái vật tới chỗ mới, không phải đi tìm chỗ lành để chép về) và `mode` lúc chốt.
   ════════════════════════════════════════════════════════════════════════════════════════ */

/** Khoảng cách tối thiểu giữa hai đỉnh lasso, pixel màn. Không lọc thì một đường khoanh chậm
 *  cho ra vài nghìn đỉnh — preset phình và `cv2.fillPoly` phải nuốt hết chúng mỗi khung hình. */
const LASSO_MIN_STEP = 3;

function PatchTool({
  left, top, drawW, drawH, tool, radius, strokes, onChange,
}: HealOverlayProps) {
  const t = useT();
  /* Nen = khoanh-rồi-xong. Đọc qua `live` trong handler mức window như mọi prop khác. */
  const isNen = tool === 'nen';
  /* MOVE (RT-03) đi trọn HAI PHA của Patch — khoanh rồi kéo — và chỉ khác ở NGHĨA của cú kéo:
     Patch kéo vùng khoanh ĐI TÌM chỗ lành để chép về, Move kéo chính CÁI VẬT tới chỗ đặt xuống.
     Cùng cử chỉ, cùng dữ liệu (`points` + `offset`), nên nó dùng lại nguyên bộ bắt lasso này thay
     vì một component thứ ba; chỉ `mode` lúc chốt, màu, và ba câu hướng dẫn là khác. */
  const isMove = tool === 'move';
  /** Vùng đã khoanh xong, tỉ lệ 0..1. `null` = chưa khoanh gì. */
  const [poly, setPoly] = React.useState<number[] | null>(null);
  /** Đang khoanh (mảng đỉnh đang mọc) hoặc đang kéo (vector, tỉ lệ). */
  const [draft, setDraft] = React.useState<number[] | null>(null);
  const [drag, setDrag] = React.useState<{ dx: number; dy: number } | null>(null);
  const mode = React.useRef<'idle' | 'lasso' | 'move'>('idle');
  const draftRef = React.useRef<number[]>([]);
  const dragRef = React.useRef<{ x0: number; y0: number; dx: number; dy: number }>({ x0: 0, y0: 0, dx: 0, dy: 0 });
  /* Props sống cho handler mức window — closure đăng ký lúc bấm xuống nhưng radius/onChange đổi
     theo render. Cùng lý do với `liveRef` bên trong `useBrushStroke`. */
  const live = React.useRef({ radius, strokes, onChange, poly, drawW, drawH, isNen, isMove });
  live.current = { radius, strokes, onChange, poly, drawW, drawH, isNen, isMove };

  /* Lasso KHÔNG phải cọ (hai pha, một trạng thái sống giữa hai pha) nên nó không dùng
     `useBrushStroke` — nhưng nó dùng CHUNG đường con trỏ `useNetVe`: cùng hộp toạ độ chụp một
     lần, cùng capture, cùng khoá khung xem. Bản cũ tự đo `getBoundingClientRect()` ở MỌI cú
     move (`pointOf`), tức đúng nguyên nhân R3 của bug «giật ở rìa». */
  const keo = React.useCallback((d: DiemNet) => {
    /* Khổ khung lấy từ HỘP ĐÃ ĐÓNG BĂNG của nét (`DiemNet.W/H`), không từ prop sống: khổ ảnh
       đổi được giữa lúc khoanh (panel co giãn, ảnh vừa nạp) và một đa giác có nửa số đỉnh chia
       cho mẫu số khác là một vùng méo. Xem R5 trong `canvas/useNetVe.ts`. */
    const W = d.W;
    const H = d.H;
    const p = { x: d.x, y: d.y };
    if (mode.current === 'lasso') {
      const d = draftRef.current;
      const n = d.length;
      if (n >= 2) {
        const lx = d[n - 2] * W;
        const ly = d[n - 1] * H;
        if (Math.hypot(p.x - lx, p.y - ly) < LASSO_MIN_STEP) return;
      }
      /* `p` đã được CHIẾU vào khung ảnh trong `useNetVe` — không kẹp lại lần nữa ở đây. */
      d.push(
        Math.round((p.x / Math.max(1, W)) * 1e4) / 1e4,
        Math.round((p.y / Math.max(1, H)) * 1e4) / 1e4,
      );
      draftRef.current = d;
      setDraft([...d]);
      return;
    }
    if (mode.current === 'move') {
      dragRef.current.dx = (p.x - dragRef.current.x0) / Math.max(1, W);
      dragRef.current.dy = (p.y - dragRef.current.y0) / Math.max(1, H);
      setDrag({ dx: dragRef.current.dx, dy: dragRef.current.dy });
    }
  }, []);

  const ketThuc = React.useCallback(() => {
    const was = mode.current;
    mode.current = 'idle';
    if (was === 'lasso') {
      /* Ba đỉnh mới thành một đa giác. Ít hơn là một đoạn thẳng — tô ra mặt nạ rỗng và engine
         sẽ im lặng không làm gì, đúng loại "bấm mà không thấy gì xảy ra" phải tránh. */
      const d = draftRef.current;
      draftRef.current = [];
      setDraft(null);
      /* NEN: nhả chuột là CHỐT nét luôn — một vùng = một nét = một bước undo, giữ đúng mô thức
         «thao tác xong là thấy kết quả, ⌘Z rút lại» của cả bộ heal. Không có pha kéo nào chờ
         phía sau, nên giữ vùng lại chỉ để bắt người ta bấm thêm một lần nữa. */
      if (live.current.isNen) {
        if (d.length >= 6) {
          const { radius: r, strokes: cur, onChange: fire } = live.current;
          fire([...cur, { mode: 'nen', radius: r, points: d, enabled: true }]);
        }
        setPoly(null);
        return;
      }
      setPoly(d.length >= 6 ? d : null);
      return;
    }
    if (was === 'move') {
      const { dx, dy } = dragRef.current;
      const { radius: r, strokes: cur, onChange: fire, poly: region, isMove: dời } = live.current;
      setDrag(null);
      if (!region) return;
      /* Kéo gần như đứng yên = vá một vùng bằng chính nó (Patch) / dời vật về chính chỗ nó (Move)
         = không đổi gì. Giữ lại vùng khoanh để người dùng kéo lại, thay vì nuốt mất công khoanh
         của họ. Cùng ngưỡng với `healing.usable` bên engine (1e-4 tỉ lệ) nhưng rộng hơn: ở đây
         nó còn phải lọc cả cú run tay. */
      if (Math.abs(dx) < 2e-3 && Math.abs(dy) < 2e-3) return;
      fire([...cur, {
        mode: dời ? 'move' : 'patch',
        radius: r,
        points: region,
        offset: [Math.round(dx * 1e4) / 1e4, Math.round(dy * 1e4) / 1e4],
        enabled: true,
      }]);
      setPoly(null);
    }
  }, []);

  /* Esc bỏ vùng đang khoanh — đường lui duy nhất khi khoanh trượt tay. KHÔNG khoanh dở gì thì Esc
     BUÔNG CỌ (05/09, R-08) — cùng cửa với ba cọ kia trong `useShortcuts`, nhưng đặt ở đây vì chỉ
     overlay biết có vùng đang khoanh hay không: Photoshop cũng cho Esc huỷ lasso trước, rời công
     cụ sau. Hộp thoại đang mở thì phím không tới đây (vỏ hộp nuốt ở pha capture). */
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        const khoanhDo = live.current.poly !== null || draftRef.current.length > 0;
        setPoly(null);
        setDraft(null);
        draftRef.current = [];
        if (!khoanhDo) useHealStore.getState().setTool('off');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const net = useNetVe({
    drawW,
    drawH,
    /* Lasso lấy MỌI mẫu phần cứng thì đường khoanh mịn hơn, nhưng nó đã có bộ lọc
       `LASSO_MIN_STEP` riêng nên mở gói chỉ tổ chạy lọc thêm vài trăm lần/giây cho cùng một
       kết quả. Cọ mới cần độ mịn ấy. */
    goiGop: false,
    batDau: React.useCallback((d: DiemNet) => {
      const { poly: region, isNen: nen } = live.current;
      const rx = d.x / Math.max(1, d.W);
      const ry = d.y / Math.max(1, d.H);
      /* `!nen`: nen không có pha kéo, nên cú bấm nào cũng mở một vòng khoanh mới. (poly của nen
         luôn null — điều kiện này chỉ là hàng rào nói rõ ý.) */
      if (!nen && region && pointInPolygon(region, rx, ry)) {
        mode.current = 'move';
        dragRef.current = { x0: d.x, y0: d.y, dx: 0, dy: 0 };
        setDrag({ dx: 0, dy: 0 });
      } else {
        mode.current = 'lasso';
        draftRef.current = [Math.round(rx * 1e4) / 1e4, Math.round(ry * 1e4) / 1e4];
        setDraft([...draftRef.current]);
        setPoly(null);
      }
      return true;
    }, []),
    keo,
    ketThuc,
  });

  const shown = draft ?? poly;
  const dPath = shown ? polygonPath(shown, drawW, drawH) : '';
  const dMoved = poly && drag
    ? polygonPath(poly.map((v, i) => v + (i % 2 === 0 ? drag.dx : drag.dy)), drawW, drawH)
    : '';
  /* Nen mang HỔ PHÁCH của họ LaMa (cùng nghĩa «phải chờ» với nét `ai`), patch giữ lục nguồn.
     Move cũng chạy LaMa (lấp lỗ nguồn) nên cũng mang hổ phách — màu ở đây nói «có phải chờ
     không», không nói «công cụ nào». */
  const laLama = isNen || isMove;
  const fillRegion = laLama ? 'rgba(240,158,26,.18)' : 'rgba(26,170,110,.16)';
  const edgeRegion = laLama ? '#f09e1a' : '#2ecc8f';

  return (
    <svg
      ref={net.svgRef}
      className="absolute z-10"
      {...net.props}
      style={{
        ...net.props.style,
        left: `${left}px`, top: `${top}px`, width: `${drawW}px`, height: `${drawH}px`,
        cursor: poly ? 'move' : 'crosshair',
      }}
      role="application"
      aria-label={isNen
        ? t('Draw a loop around the background object to erase it')
        : isMove
          ? t('Draw a loop around the object, then drag it where it should go')
          : t('Draw around the flaw, then drag it onto clean skin')}
    >
      {/* NỘI DUNG bị cắt trong lòng ảnh, CHỮ THẬP con trỏ thì không — xem `KhungCatNet`. */}
      <KhungCatNet W={drawW} H={drawH}>
      {/* VÙNG ĐÍCH — chỗ sẽ bị vá. Hai nét chồng nhau (tối dưới, kiến bò trên) để thấy được trên
          cả tóc đen lẫn phông trắng, đúng thủ pháp của vòng cọ. */}
      {dPath && (
        <>
          <path d={dPath} fill={fillRegion} stroke="rgba(0,0,0,.6)" strokeWidth={3} />
          <path d={dPath} fill="none" stroke={edgeRegion} strokeWidth={1.4} strokeDasharray="6 4" />
        </>
      )}
      {/* Patch: VÙNG NGUỒN — chỗ nội dung sẽ được lấy về. Move: VÙNG ĐÍCH — chỗ vật sẽ đáp xuống.
          Chỉ hiện trong lúc kéo; không vẽ nó thì người dùng đang kéo mù và chỉ biết mình trỏ
          trúng chỗ nào sau khi engine trả ảnh về. */}
      {dMoved && (
        <>
          <path d={dMoved} fill="none" stroke="rgba(0,0,0,.6)" strokeWidth={3} />
          <path d={dMoved} fill="none" stroke="#ffffff" strokeWidth={1.4} />
        </>
      )}
      </KhungCatNet>
      {!shown && net.conTro && (
        <g pointerEvents="none">
          <line x1={net.conTro.x - 9} y1={net.conTro.y} x2={net.conTro.x + 9} y2={net.conTro.y}
            stroke="rgba(0,0,0,.55)" strokeWidth={3} />
          <line x1={net.conTro.x} y1={net.conTro.y - 9} x2={net.conTro.x} y2={net.conTro.y + 9}
            stroke="rgba(0,0,0,.55)" strokeWidth={3} />
          <line x1={net.conTro.x - 9} y1={net.conTro.y} x2={net.conTro.x + 9} y2={net.conTro.y}
            stroke="#fff" strokeWidth={1.25} />
          <line x1={net.conTro.x} y1={net.conTro.y - 9} x2={net.conTro.x} y2={net.conTro.y + 9}
            stroke="#fff" strokeWidth={1.25} />
        </g>
      )}
      {!shown && (
        <foreignObject x={0} y={Math.max(0, drawH - 40)} width={drawW} height={40}>
          <div className="flex h-10 w-full items-center justify-center">
            <span className="rounded-control bg-black/70 px-3 py-1 text-label text-white">
              {isNen
                ? t('Draw a loop around the object — release, and AI repaints what is inside')
                : isMove
                  ? t('Draw a loop around the object you want to move')
                  : t('Draw around the flaw, then drag the selection onto clean skin')}
            </span>
          </div>
        </foreignObject>
      )}
      {/* Bề rộng hoà biên là thứ duy nhất `radius` còn nghĩa với Patch — nói ra bằng số chứ không
          bắt người dùng đoán qua kết quả. */}
      {shown === poly && poly && !drag && (
        <foreignObject x={0} y={Math.max(0, drawH - 40)} width={drawW} height={40}>
          <div className="flex h-10 w-full items-center justify-center">
            <span className="rounded-control bg-black/70 px-3 py-1 text-label text-white">
              {isMove
                ? t('Drag the object to where it should go · feather {pct}%', { pct: (radius * 100).toFixed(1) })
                : t('Drag the selection onto clean skin · feather {pct}%', { pct: (radius * 100).toFixed(1) })}
            </span>
          </div>
        </foreignObject>
      )}
    </svg>
  );
}

export function HealOverlay(props: HealOverlayProps) {
  /* Nhánh chọn ở NGOÀI hai component con, không phải bằng `if` giữa các hook: Patch giữ trạng
     thái vùng khoanh còn cọ thì không, và trộn hai bộ hook trong một component là con đường
     ngắn nhất tới lỗi "số lượng hook đổi giữa hai lượt render". `nen` (V4) đi cùng nhánh
     lasso — nó là pha khoanh của Patch, bỏ pha kéo; `move` (RT-03) đi trọn cả hai pha. */
  return props.tool === 'patch' || props.tool === 'nen' || props.tool === 'move'
    ? <PatchTool {...props} />
    : <BrushTool {...props} />;
}
