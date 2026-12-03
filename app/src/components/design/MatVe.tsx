/**
 * MẶT VẼ — nơi tay cầm cọ của tab Thiết kế (dời NGUYÊN VĂN từ DesignOverlay.tsx 05/09; chỉ đổi
 * đường import).
 *
 * VÌ SAO GIỮ `useNetVe` THAY VÌ `PencilBrush` CỦA FABRIC: free-drawing của Fabric là một nét
 * bề rộng đều, một màu, không có họ cọ (ribbon bề rộng theo tốc độ, vân ráp, tẩy khoét chính lớp,
 * dạ quang multiply), không có Alt đảo cọ↔tẩy / Shift nét thẳng, và con trỏ của nó không đi qua
 * lớp cơ học `useNetVe` mà cả bốn cọ của app (rà · vá · mặt nạ · nắn) đang dùng chung và gate
 * `check:retouch:cove` CV-01…CV-10 đang canh (chia `k` `--ui-zoom`, đóng băng hình học R5, mở
 * gói coalesced). Thay bằng PencilBrush là mất sáu tính năng và một gate để đổi lấy 200 dòng. Nên:
 * mặt vẽ là `<svg>` phủ TRÊN canvas Fabric, nét nháp hiện qua `SkyVe.datNhap`, nét chốt vào store
 * MỘT lần lúc nhả tay như cũ.
 *
 * Chỉ tồn tại khi chế độ vẽ đang BẬT trong tab Thiết kế; nằm trên mọi chrome: đang cầm cọ thì cú
 * kéo là một nét, không phải một cú dời layer — đúng cách công cụ Brush của Photoshop chiếm quyền
 * con trỏ. Ba thứ chép từ `SpotOverlay.tsx` (nét là MỘT path liền; listener window; bản nháp là
 * ref) và hai thứ thêm (`getCoalescedEvents`, gom theo rAF) đều sống trong `useNetVe`.
 */
import React from 'react';

import { speedMul, WIDTH_SMOOTH, type BrushKit, type KitStroke } from '../../lib/brushKit';
import { useT } from '../../lib/i18n';
import { type PaintStroke } from '../../lib/design';
import type { BrushSettings } from '../../store/useDesignStore';
import { useNetVe, type DiemNet } from '../canvas/useNetVe';

/**
 * CỬA ĐỔI CỠ / ĐỘ MỀM TỪ TRÊN ẢNH (HM-RT-30) — chuột phải kéo ngang + phím `[` `]`.
 *
 * Mặt vẽ KHÔNG tự ghi vào store nào: nó tính con số rồi giao cho `dat`, và người cắm quyết định số
 * ấy đi đâu (bút vẽ ⇒ cây bút đang cầm + số đang cầm; cọ mặt nạ ⇒ `coMatNa`). Nhờ vậy vẫn MỘT chỗ
 * giữ cỡ cọ cho mỗi công cụ — mặt vẽ chỉ là thêm một tay cầm vào đúng chỗ ấy.
 */
export interface DoiCoCo {
  /** Kẹp bán kính (đơn vị `BrushSettings.r`) — mỗi công cụ một khoảng, trùng thanh trượt của nó. */
  rMin: number;
  rMax: number;
  dat: (patch: { r: number; soft: number }) => void;
  /** Chữ cỡ cọ trên nhãn nổi — ĐÚNG cách thanh trượt của công cụ ấy hiện con số (không đẻ đơn vị thứ hai). */
  hienCo: (r: number) => string;
}

/* Độ mềm đổi TRỌN thang trên 200 px kéo ngang (bản tham khảo Compositor, MIT — notice ở `dayKeo`
   của `canvas/useNetVe.ts`). Kéo PHẢI = CỨNG hơn,
   cùng chiều với Shift+] — cả hai theo Photoshop, nơi tay Boss đã quen. */
const MEM_THEO_PX = 1 / 200;

/* XUẤT RA (04/09) chỉ để gate `check:retouch:cove` gắn được ĐÚNG mặt vẽ thật — không phải một
   bản dựng lại. `components/DesignOverlay` re-export tên này để chữ ký cũ giữ nguyên. */
export function PaintSurface({
  drawW,
  drawH,
  minSide,
  brush,
  kit,
  targetId,
  blockedLabel,
  onDraft,
  onCommit,
  lamMuot,
  doiCo,
}: {
  drawW: number;
  drawH: number;
  minSide: number;
  brush: BrushSettings;
  /** Cây bút đang cầm — quyết định họ cọ, độ ráp và mức ăn theo tốc độ của nét sắp vẽ. */
  kit: BrushKit;
  /** Layer sẽ nhận nét; null = không vẽ được (chưa chọn layer vẽ, hoặc nó đang khoá/ẩn). */
  targetId: string | null;
  /** Câu giải thích khi không vẽ được — hiện ngay trên ảnh, chỗ mắt đang nhìn. */
  blockedLabel: string | null;
  onDraft: (draft: { layerId: string; stroke: PaintStroke } | null) => void;
  onCommit: (layerId: string, stroke: PaintStroke) => void;
  /** HM-RT-30 — dây làm mượt, px màn hình (số ở `lib/coMuot.ts`). Vắng / 0 = tắt = như cũ. */
  lamMuot?: number;
  /** HM-RT-30 — cửa đổi cỡ/độ mềm; vắng = chuột phải và `[` `]` trên mặt vẽ như cũ. */
  doiCo?: DoiCoCo;
}) {
  const t = useT();
  const pts = React.useRef<number[]>([]);
  /**
   * H3 — HỆ SỐ BỀ RỘNG CỦA TỪNG ĐIỂM, song song với `pts` (một phần tử cho MỖI ĐIỂM, tức nửa số
   * phần tử của `pts`). Mảng riêng chứ không nhét thành bộ ba `[x,y,w]`: `pts` đi thẳng vào
   * `strokePathD`/engine với quy ước cặp đã có từ `background.spots`.
   */
  const sws = React.useRef<number[]>([]);
  /** Mốc thời gian + vị trí của mẫu TRƯỚC — nguyên liệu duy nhất để tính tốc độ kéo. */
  const lastAt = React.useRef({ t: 0, x: 0, y: 0 });
  /** Hệ số bề rộng đã làm mượt (EMA) — xem `WIDTH_SMOOTH`. */
  const swEma = React.useRef(1);
  /** Chế độ của CHÍNH nét đang vẽ — chốt lúc bấm xuống, vì `Alt` có thể đảo nó. */
  const strokeMode = React.useRef<PaintStroke['mode']>('paint');
  /** `Shift` lúc bấm xuống = nét thẳng: mọi mẫu sau chỉ đổi điểm CUỐI. */
  const straight = React.useRef(false);
  const rafId = React.useRef(0);
  /** NEO của phép lọc thưa, hệ THẬT (chưa chiếu vào khung) — xem R1 trong `canvas/useNetVe.ts`. */
  const neoThat = React.useRef<{ x: number; y: number } | null>(null);

  const live = React.useRef({ drawW, drawH, minSide, brush, kit, targetId, onDraft, onCommit, doiCo });
  live.current = { drawW, drawH, minSide, brush, kit, targetId, onDraft, onCommit, doiCo };
  /** Cỡ + độ mềm lúc BẤM chuột phải — kéo tính từ đó (thả Shift giữa chừng là về lại cỡ lúc bấm). */
  const doiCoLuc = React.useRef<{ r: number; soft: number } | null>(null);
  const kepR = (r: number, dc: DoiCoCo) => Math.min(dc.rMax, Math.max(dc.rMin, r));

  const rPx = Math.max(0.5, brush.r * minSide);

  /** Nét hiện tại theo đúng model — cùng một object cho cả bản nháp lẫn bản chốt. */
  const currentStroke = React.useCallback((): PaintStroke => {
    const b = live.current.brush;
    const k = live.current.kit;
    const s: KitStroke = {
      mode: strokeMode.current,
      pts: pts.current.slice(),
      r: b.r,
      color: b.color,
      opacity: b.opacity,
      soft: b.soft,
      tip: b.tip,
      /* Bốn trường THÊM: nét mang theo họ cọ đã vẽ ra nó — xoá một cây bút tự đặt không được phép
         làm đổi hình những nét nó đã vẽ. Xem `StrokeExtra` trong `lib/brushKit.ts`. */
      kit: k.id,
      family: k.family,
      grain: k.grain,
      sw: sws.current.slice(),
    };
    return s;
  }, []);

  /* Cờ ĐANG VẼ đọc ĐỒNG BỘ — `flush` chạy từ `requestAnimationFrame` nên không được chờ render. */
  const dangVeRef = React.useRef(false);

  const flush = React.useCallback(() => {
    rafId.current = 0;
    const id = live.current.targetId;
    if (!dangVeRef.current || !id) return;
    live.current.onDraft({ layerId: id, stroke: currentStroke() });
  }, [currentStroke]);

  const schedule = React.useCallback(() => {
    if (rafId.current) return;
    rafId.current = window.requestAnimationFrame(flush);
  }, [flush]);

  /**
   * Nhận một mẫu con trỏ (px trên khung) vào bản nháp. LỌC THƯA: bỏ mẫu cách mẫu trước dưới
   * `step` px (nới dần theo độ dài nét); cung Catmull-Rom nối lại nên thưa hơn một chút KHÔNG gãy.
   */
  const sample = React.useCallback((mau: DiemNet) => {
    const { minSide: m, brush: b, kit: k } = live.current;
    /* Mẫu số chuẩn hoá lấy từ HỘP ĐÃ ĐÓNG BĂNG của nét (`DiemNet.W/H`) — R5 trong useNetVe. */
    const W = mau.W;
    const H = mau.H;
    if (W <= 0 || H <= 0) return;
    const px = mau.x;
    const py = mau.y;
    const at = mau.t;
    const x = Math.round((px / W) * 1e4) / 1e4;
    const y = Math.round((py / H) * 1e4) / 1e4;
    const d = pts.current;
    if (straight.current) {
      neoThat.current = { x: mau.xThat, y: mau.yThat };
      if (d.length >= 2) {
        d[2] = x;
        d[3] = y;
      } else {
        d.push(x, y);
        sws.current.push(1);
      }
      if (d.length < 4) {
        d.push(x, y);
        sws.current.push(1);
      }
      return;
    }
    if (d.length >= 2 && neoThat.current) {
      const grow = 1 + Math.floor(d.length / 3000);
      const step = Math.max(1.5, Math.max(0.5, b.r * m) * 0.12) * grow;
      if (Math.hypot(mau.xThat - neoThat.current.x, mau.yThat - neoThat.current.y) < step) return;
    }
    neoThat.current = { x: mau.xThat, y: mau.yThat };
    /* H3: tốc độ đo giữa MẪU PHẦN CỨNG liền kề (không phải giữa hai điểm đã lọc thưa). */
    const prev = lastAt.current;
    const dt = Math.max(1, at - prev.t);
    const speed = Math.hypot(mau.xThat - prev.x, mau.yThat - prev.y) / dt;
    lastAt.current = { t: at, x: mau.xThat, y: mau.yThat };
    const target = speedMul(k.speed, speed);
    swEma.current += (target - swEma.current) * WIDTH_SMOOTH;
    d.push(x, y);
    sws.current.push(Math.round(swEma.current * 1e3) / 1e3);
  }, []);

  /* TOÀN BỘ cơ học con trỏ nằm ở `canvas/useNetVe.ts` — DÙNG CHUNG với cọ rà, cọ vá, cọ mặt nạ
     và tay nắn. 04/09 gộp hẳn — không còn bản chép nào. */
  const net = useNetVe({
    drawW,
    drawH,
    lamMuot,
    /* CHUỘT PHẢI KÉO NGANG: mép vòng cọ theo tay (1 px kéo = 1 px bán kính trên màn), Shift = độ
       mềm. Chỉ cắm khi có cửa `doiCo` — không cắm thì chuột phải trên mặt vẽ y như bản cũ. */
    keoPhai: doiCo
      ? {
        batDau: () => {
          const b = live.current.brush;
          doiCoLuc.current = { r: b.r, soft: b.soft };
        },
        keo: (dx, shift) => {
          const goc = doiCoLuc.current;
          const dc = live.current.doiCo;
          if (!goc || !dc) return;
          if (shift) {
            dc.dat({ r: goc.r, soft: Math.min(1, Math.max(0, goc.soft - dx * MEM_THEO_PX)) });
          } else {
            const m = Math.max(1, live.current.minSide);
            dc.dat({ r: kepR((goc.r * m + dx) / m, dc), soft: goc.soft });
          }
        },
        ketThuc: () => { doiCoLuc.current = null; },
      }
      : undefined,
    batDau: React.useCallback(
      (d: DiemNet, e: React.PointerEvent<SVGSVGElement>) => {
        if (!live.current.targetId) return false;
        dangVeRef.current = true;
        // Alt ĐẢO cọ↔tẩy cho đúng một nét; Shift khoá nét thành đường thẳng.
        strokeMode.current = e.altKey ? (live.current.brush.mode === 'paint' ? 'erase' : 'paint') : live.current.brush.mode;
        straight.current = e.shiftKey;
        pts.current = [];
        sws.current = [];
        neoThat.current = null;
        swEma.current = 1;
        lastAt.current = { t: d.t, x: d.xThat, y: d.yThat };
        sample(d);
        schedule();
        return true;
      },
      [sample, schedule],
    ),
    keo: React.useCallback(
      (d: DiemNet) => {
        sample(d);
        schedule();
      },
      [sample, schedule],
    ),
    ketThuc: React.useCallback(() => {
      dangVeRef.current = false;
      if (rafId.current) {
        window.cancelAnimationFrame(rafId.current);
        rafId.current = 0;
      }
      const id = live.current.targetId;
      const stroke = currentStroke();
      pts.current = [];
      sws.current = [];
      neoThat.current = null;
      // MỘT nét = MỘT bước hoàn tác (luật của SpotOverlay). Nét rỗng thì không chốt gì.
      if (id && stroke.pts.length >= 2) live.current.onCommit(id, stroke);
      live.current.onDraft(null);
    }, [currentStroke]),
  });

  const svgRef = net.svgRef;
  const cursor = net.conTro;
  const coDoiCo = !!doiCo;

  /* PHÍM `[` `]` (HM-RT-30): nhỏ/to một bậc 1/5 đường kính (tối thiểu 1 px — không thì cọ 2 px
     chia 1,2 làm tròn lại 2 và cọ nhỏ nhất không với tới được); Shift = độ cứng lên/xuống một bậc
     25 % như Photoshop. Chỉ sống khi mặt vẽ đang mở (đang cầm cọ) — cùng cửa sống của phím `[` `]`
     ở cọ Retouch (`MaskOverlay`). ⌘[ ⌘] (đổi thứ tự lớp) và ⌥[ ⌥] (chọn lớp kề) của
     `DesignPanel` không bị cướp: có phím bổ trợ là bỏ qua. Dòng sổ phím: `retouch.coCo`. */
  React.useEffect(() => {
    if (!coDoiCo) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'BracketLeft' && e.code !== 'BracketRight') return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
      const dc = live.current.doiCo;
      if (!dc || dangVeRef.current) return;
      e.preventDefault();
      const b = live.current.brush;
      const len = e.code === 'BracketRight';
      if (e.shiftKey) {
        const q = (1 - b.soft) * 4;
        const bac = len ? Math.floor(q + 0.001) + 1 : Math.ceil(q - 0.001) - 1;
        dc.dat({ r: b.r, soft: 1 - Math.min(4, Math.max(0, bac)) / 4 });
      } else {
        const m = Math.max(1, live.current.minSide);
        const d = 2 * b.r * m;
        const moi = len ? Math.max(d + 1, Math.round(d * 1.2)) : Math.min(d - 1, Math.round(d / 1.2));
        dc.dat({ r: kepR(moi / 2 / m, dc), soft: b.soft });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [coDoiCo]);

  const erasing = brush.mode === 'erase';
  return (
    <svg
      ref={svgRef}
      /* Chỗ + khổ khai bằng CSS, ĐÚNG KHUÔN bốn lớp phủ cọ kia (`SpotOverlay` · `MaskOverlay` ·
         `HealOverlay` · `LiquifyOverlay` đều `className="absolute …"` rồi `style={{ left, top,
         width, height }}`). Mặt vẽ trước đây là cái duy nhất dùng `inset-0` + khổ bằng thuộc tính
         SVG. Cái CHỮA được bệnh WebKit là `<rect>` nền ngay dưới — xem khối ghi chú ở đó; dòng
         này chỉ để bốn anh em cùng một cách viết, không phải một mẹo. */
      className="absolute"
      width={drawW}
      height={drawH}
      {...net.props}
      style={{ ...net.props.style, left: 0, top: 0, width: `${drawW}px`, height: `${drawH}px`, cursor: targetId ? 'none' : 'not-allowed', pointerEvents: 'auto' }}
      role="application"
      aria-label={t('Drag to paint on the selected layer')}
    >
      {/* ══ NỀN BẮT CON TRỎ — thứ CHỮA hồi quy «cọ không vẽ được» trong BẢN CÀI (05/09) ══════════
          WebKit không đối xử với `<svg>` như một hộp CSS thường: nó lấy VÙNG ĐƯỢC VẼ làm hộp, và
          `pointer-events` mặc định của SVG (`visiblePainted`) chỉ bắt con trỏ Ở CHỖ CÓ NÉT VẼ.
          Mặt vẽ này lúc chưa rê chuột KHÔNG có một đứa con nào (vòng cọ chỉ hiện sau mẫu đầu),
          nên trong WKWebView nó vừa không có hộp vừa không bắt được gì.
          ĐO ĐƯỢC trong `check:design:cove:app` (bản .app release, 05/09), cùng một khoảnh khắc:
            `getBoundingClientRect()` = 0×0 · `getComputedStyle().width` = 0px ·
            `elementFromPoint` giữa khung = `canvas.upper-canvas` (canvas Fabric nằm dưới) ·
            `pointer-events: all` KHÔNG cứu được · chèn đúng `<rect>` này ⇒ hộp bật lại 494×659
            và `elementFromPoint` rơi vào trong mặt vẽ.
          Chrome che mất chuyện này vì nó trả hộp CSS cho `<svg>` — nên bệnh chỉ lộ ở bản cài,
          đúng như lệnh vòng 3 đã cảnh báo.
          HAI THỨ HỎNG THEO, và đây là lý do `<rect>` này KHÔNG phải trang trí: (1) cú bấm không
          tới được mặt vẽ ⇒ không ra nét; (2) `useNetVe.onPointerDown` lấy CHÍNH cái hộp ấy làm
          gốc toạ độ và làm thang (`thangCua` gặp bề rộng 0 thì trả thang 1) ⇒ kể cả khi tới nơi,
          mọi mẫu con trỏ bị đo từ GÓC CỬA SỔ thay vì góc khung ảnh và nét rơi sai chỗ.
          `fill="transparent"` chứ không `fill="none"`: `none` là KHÔNG VẼ, và `visiblePainted`
          bỏ qua chỗ không vẽ — đúng cái bẫy vừa mất một bản dựng để tìm ra. Bốn lớp phủ cọ kia
          không cần dòng này vì chúng luôn có một `<svg>` con phủ kín khung (`KhungCatNet`). */}
      <rect x={0} y={0} width={drawW} height={drawH} fill="transparent" />

      {/* VÒNG CỌ hai nét (tối ngoài, sáng trong) — thấy được trên cả nền trắng lẫn đen; nét ĐỨT
          khi đang là cục tẩy; chấm giữa tô ĐÚNG màu cọ. */}
      {cursor && targetId ? (
        <g pointerEvents="none">
          {/* SỢI DÂY (HM-RT-30) — chỉ khi đang vẽ có làm mượt: đoạn nối đầu cọ với con trỏ. Không
              có nó thì nét «trễ sau tay» mà người vẽ không biết vì sao. Hai nét tối/sáng như vòng cọ. */}
          {cursor.dau ? (
            <>
              <line x1={cursor.dau.x} y1={cursor.dau.y} x2={cursor.x} y2={cursor.y} stroke="rgba(0,0,0,.55)" strokeWidth={2.5} />
              <line x1={cursor.dau.x} y1={cursor.dau.y} x2={cursor.x} y2={cursor.y} stroke="#fff" strokeWidth={1} />
            </>
          ) : null}
          <circle cx={cursor.x} cy={cursor.y} r={rPx + 0.75} fill="none" stroke="rgba(0,0,0,.55)" strokeWidth={2.5} />
          <circle cx={cursor.x} cy={cursor.y} r={rPx} fill="none" stroke="#fff" strokeWidth={1.25} strokeDasharray={erasing ? '4 3' : undefined} />
          <circle cx={cursor.x} cy={cursor.y} r={2} fill={erasing ? '#ffffff' : brush.color} stroke="rgba(0,0,0,.5)" strokeWidth={0.75} />
        </g>
      ) : null}
      {/* NHÃN NỔI khi chuột phải kéo đổi cỡ/độ mềm — con số đang đổi, ĐÚNG cách thanh trượt của
          công cụ hiện nó; đặt dưới vòng cọ để không che chính cái vòng đang to/nhỏ. */}
      {net.doiCo && cursor && doiCo ? (
        <foreignObject x={cursor.x - 110} y={cursor.y + rPx + 8} width={220} height={28} pointerEvents="none">
          <div className="flex h-7 w-full items-center justify-center">
            <span className="rounded-control bg-black/70 px-2 py-0.5 text-label whitespace-nowrap text-white tabular-nums">
              {`${t('Brush size')} ${doiCo.hienCo(brush.r)} · ${t('Edge softness')} ${Math.round(brush.soft * 100)}%`}
            </span>
          </div>
        </foreignObject>
      ) : null}
      {blockedLabel ? (
        <foreignObject x={0} y={Math.max(0, drawH / 2 - 20)} width={drawW} height={40}>
          <div className="flex h-10 w-full items-center justify-center">
            <span className="rounded-control bg-black/70 px-3 py-1 text-label text-white">{blockedLabel}</span>
          </div>
        </foreignObject>
      ) : null}
    </svg>
  );
}
