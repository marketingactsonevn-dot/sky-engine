/**
 * CANVAS TƯƠNG TÁC CỦA TAB THIẾT KẾ — Fabric.js + adapter sang `useDesignStore`.
 *
 * ==============================================================================================
 * AI LÀM GÌ
 * ==============================================================================================
 *   · FABRIC: pointer input (it scales for CSS `zoom: var(--ui-zoom)` itself — measured Δ 0.00 px
 *     at 0.8/1.25), object drag, resize/rotate handles (15° snap), per-pixel hit-test for clipped
 *     layers, and the selection frame + handles of the SELECTED object, drawn from tokens.
 *   · ADAPTER (file này): mỗi sự kiện Fabric → ghi STORE (`select/toggleSelect/updateLayer`), store
 *     đổi → `dongBoDoc` đổ lại vào đối tượng. Không có trạng thái vị trí nào sống riêng ở Fabric
 *     qua hai khung hình: kéo xong là store đã có `placeAt` (neo 9 điểm + offset chuẩn hoá) — đúng
 *     hợp đồng C3. Luật riêng của app giữ nguyên ở đây: tập kéo theo `moveSetOf` (nhóm ∪ clipped),
 *     «cầm nền hay cái bị cắt» (C2, ghi đè `findTarget`), smart guides + khoảng cách đều
 *     (`designSnap.solveSnap`, Alt bỏ hít), Shift/⌘/Ctrl cộng chọn, sửa chữ tại chỗ (DOM
 *     contentEditable đè lên đúng chỗ, bản canvas tạm ẩn), pill chỉ số, cọ (`PaintSurface`).
 *   · DOM (React): đường gióng, thanh đo, pill chỉ số, ô sửa chữ, mặt vẽ — vẫn là DOM vì chúng là
 *     CHỮ và token Tailwind (`bg-brand`, `text-label`) đọc thẳng; vẽ chúng bằng canvas là chép lại
 *     bảng màu bằng tay.
 *
 * Bốn thứ vẽ phụ (khung chọn PHỤ của multi-select, viền hover 40 % + tay nắm mờ, lưới ba phần khi
 * cắt) vẽ trong `after:render` lên ctx dưới — cùng ctx Fabric vừa vẽ chrome của đối tượng chính,
 * cùng hàm `_renderControls`, nên cùng một nét.
 */
import React from 'react';

import {
  applyCrop,
  BRUSH_R_MAX,
  BRUSH_R_MIN,
  clipBaseOf,
  cropOf,
  layerBoxPx,
  layerCenter,
  moveSetOf,
  placeAt,
  type CropRect,
  type DesignDoc,
  type DesignLayer,
  type PaintStroke,
  type TextLayer,
} from '../../lib/design';
import { khoaCung, khoaDiemAnh, hienThat } from '../../lib/designCay';
import { netKhungSangHop, nhanLopPro, nhapNetMatNa, type HopLop } from '../../lib/designLopPro';
import { hexToRgba, textCommonCss, textFontSize } from '../../lib/designCss';
import { dichHitTheoLuoi, getLuoi, NO_SNAP, sameGuides, solveSnap, unionBox, useLuoi, useSnapOn, type SnapBox, type SnapSolution } from '../../lib/designSnap';
import { buocLuoi, coBienDoi, duongLuoi, nghiengOf, phoiCanhTacDung, type PhoiCanh } from '../../lib/designBienDoi';
import { tweakKit, useBrushKits, type BrushKit } from '../../lib/brushKit';
import { useCoMuot } from '../../lib/coMuot';
import { useT } from '../../lib/i18n';
import { useDesignStore } from '../../store/useDesignStore';
import { cn } from '../ui/cn';
import { chuanBiTatCa, dongBoDoc, taoTrangThai, xoaTrangThai, type TrangThaiDongBo } from './dongBo';
import { datNhapMatNa, laLopVe, taoHoLop, type DoiTuongSkyFabric } from './doiTuong';
import { khaiHoDoiTuong } from './matNaTuChon';
import { PaintSurface, type DoiCoCo } from './MatVe';
import type { FabricMod } from './napFabric';
import { apKieuChrome, docToken, taoTayCamCat, taoTayCamNghieng, taoTayCamPhoiCanh, taoTayCamThuong, tuGiacManHinh, type Token } from './tayCam';

interface Props {
  F: FabricMod;
  left: number;
  top: number;
  drawW: number;
  drawH: number;
  photoId: string;
  doc: DesignDoc;
  editable: boolean;
}

type CheDoKeo = 'move' | 'resize' | 'rotate' | 'crop' | 'skew' | 'perspective';

/**
 * LỀ CHROME (A10 — «chrome KHÔNG cắt, layer sát mép vẫn cầm được»). Canvas Fabric chỉ nhận chuột
 * và vẽ trong chính phần tử của nó, nên tay XOAY cách đỉnh 30 px của một layer sát mép trên sẽ
 * rơi ra ngoài. Canvas vì thế nới `LE` px mỗi phía, `viewportTransform` dịch (LE, LE) để toạ độ
 * cảnh vẫn là toạ độ KHUNG, nội dung cắt theo khung bằng `canvas.clipPath` (một Rect đúng khung),
 * và `controlsAboveOverlay` để chrome vẽ SAU phép cắt. 40 = tay xoay 30 + nửa tay nắm 6 + dư.
 */
const LE = 40;

/**
 * TẦNG CỦA LỚP DOM (gióng · thanh đo · pill · ô sửa chữ · MẶT VẼ) so với canvas Fabric.
 *
 * Canvas Fabric là em út trong DOM (`host.appendChild` chạy ở layout-effect, sau khi React đã
 * gắn cây con) và `div.canvas-container` của nó là `position: relative` KHÔNG z-index. Hai anh
 * em cùng z-index `auto` thì thứ tự vẽ = thứ tự DOM, và canvas thắng — đó đúng là hồi quy 2.4
 * «bấm Brush xong không vẽ được» (xem khối ghi chú dài ở chỗ dùng hằng số này). Một số dương là
 * đủ và là ít nhất: nó chỉ nâng lớp DOM lên trên MỘT anh em duy nhất trong cùng hộp.
 */
const Z_LOP_DOM = 1;

interface PhienKeo {
  loai: 'move' | 'taycam';
  id: string;
  startLeft: number;
  startTop: number;
  targets: Array<{ id: string; cx0: number; cy0: number }>;
  box0: SnapBox;
  others: SnapBox[];
  daDi: boolean;
}

/** Token đọc lúc chạy, đọc lại khi theme đổi (`data-theme` trên <html> hoặc OS). */
function useToken(): Token {
  const [tk, setTk] = React.useState<Token>(() => docToken());
  React.useEffect(() => {
    const doc = () => setTk(docToken());
    const mo = new MutationObserver(doc);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'class', 'style'] });
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener('change', doc);
    return () => {
      mo.disconnect();
      mq.removeEventListener('change', doc);
    };
  }, []);
  return tk;
}

/** Lớp canvas riêng: `findTarget` ghi đè cho luật «cầm NỀN hay cái bị cắt» (C2). */
function taoLopCanvas(F: FabricMod) {
  return class SkyCanvas extends F.Canvas {
    doiNen: ((t: DoiTuongSkyFabric | undefined) => DoiTuongSkyFabric | undefined) | null = null;
    override findTarget(e: Parameters<InstanceType<FabricMod['Canvas']>['findTarget']>[0]) {
      const info = super.findTarget(e);
      const held = this.doiNen?.(info.target as DoiTuongSkyFabric | undefined);
      if (held && held !== info.target) return { ...info, target: held };
      return info;
    }
  };
}

/* ================================================================================================
 * SỬA CHỮ TẠI CHỖ (C.13) — DOM contentEditable, chép nguyên từ bản cũ
 * ============================================================================================== */

function TextEditBox({ layer, minSide, onInput, onDone }: { layer: TextLayer; minSide: number; onInput: (text: string) => void; onDone: () => void }) {
  const ref = React.useRef<HTMLDivElement>(null);
  const fontSize = textFontSize(layer, minSide);
  const common = textCommonCss(layer);
  React.useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.innerText = layer.content;
    el.focus();
    const range = document.createRange();
    range.selectNodeContents(el);
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(range);
    // Nạp MỘT lần cho mỗi lượt mở — nạp lại innerText ở mỗi lần gõ chính là thứ đẩy con trỏ về đầu.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const paint: React.CSSProperties = layer.gradientTo
    ? {
        backgroundImage: `linear-gradient(${layer.gradientAngle}deg, ${layer.color}, ${layer.gradientTo})`,
        WebkitBackgroundClip: 'text',
        backgroundClip: 'text',
        color: 'transparent',
      }
    : { color: layer.color };
  return (
    <div
      ref={ref}
      contentEditable
      suppressContentEditableWarning
      role="textbox"
      aria-multiline="true"
      spellCheck={false}
      style={{
        ...common,
        ...paint,
        fontSize,
        caretColor: layer.gradientTo ? layer.gradientTo : layer.color,
        outline: '1px dashed var(--color-brand)',
        outlineOffset: 2,
        cursor: 'text',
        minWidth: fontSize * 0.6,
      }}
      onPointerDown={(e) => e.stopPropagation()}
      onInput={(e) => onInput(e.currentTarget.innerText)}
      onBlur={onDone}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Escape') {
          e.preventDefault();
          onDone();
        }
      }}
    />
  );
}

/**
 * «Cây bút» của cọ MẶT NẠ (HM-RT-29): tròn, mềm theo thanh trượt, KHÔNG ăn tốc độ, không vân ráp —
 * mặt nạ là kênh xám, họ cọ (dạ quang, bút chì than…) không có nghĩa ở đó. `netKhungSangHop` còn bỏ
 * hẳn các trường họ cọ khỏi nét lưu.
 */
const KIT_MAT_NA: BrushKit = {
  id: 'mat-na',
  vi: 'Cọ mặt nạ',
  en: 'Mask brush',
  family: 'soft',
  mode: 'paint',
  tip: 'round',
  r: 0.04,
  opacity: 1,
  soft: 0.6,
  speed: 0,
  grain: 0,
  builtIn: true,
};

/* ================================================================================================
 * THÀNH PHẦN
 * ============================================================================================== */

export function CanvasSky({ F, left, top, drawW, drawH, photoId, doc, editable }: Props) {
  const t = useT();
  const selectedId = useDesignStore((s) => s.selectedId);
  const selectedIds = useDesignStore((s) => s.selectedIds);
  const cropLayerId = useDesignStore((s) => s.cropLayerId);
  const brush = useDesignStore((s) => s.brush);
  const select = useDesignStore((s) => s.select);
  const toggleSelect = useDesignStore((s) => s.toggleSelect);
  const updateLayer = useDesignStore((s) => s.updateLayer);
  const setMeasured = useDesignStore((s) => s.setMeasured);
  const addStroke = useDesignStore((s) => s.addStroke);
  const matNaVe = useDesignStore((s) => s.matNaVe);
  const coMatNa = useDesignStore((s) => s.coMatNa);
  const themNetMatNa = useDesignStore((s) => s.themNetMatNa);
  const bienDoiVe = useDesignStore((s) => s.bienDoiVe);
  const { active: activeKit } = useBrushKits();
  const setBrush = useDesignStore((s) => s.setBrush);
  const setCoMatNa = useDesignStore((s) => s.setCoMatNa);
  /* HM-RT-30 — dây làm mượt của hai cọ trên mặt vẽ (số ở `lib/coMuot.ts`, thanh ở bảng bên phải). */
  const muotVe = useCoMuot('thietKe.ve');
  const muotMatNa = useCoMuot('thietKe.matNa');
  /* HM-RT-30 — cửa đổi cỡ/độ mềm từ trên ảnh (chuột phải kéo, `[` `]`). Ghi ĐÚNG những chỗ thanh
     trượt ở bảng đang ghi — bút vẽ: cây bút đang cầm nhớ số + số đang cầm (y như `tune` của
     `PaintProps`); cọ mặt nạ: `coMatNa` — không đẻ chỗ giữ cỡ thứ hai. Khoảng kẹp và cách hiện số
     trùng từng thanh trượt. */
  const doiCoVe = React.useMemo<DoiCoCo>(() => ({
    rMin: BRUSH_R_MIN,
    rMax: BRUSH_R_MAX,
    dat: (p) => {
      tweakKit(activeKit.id, p);
      setBrush(p);
    },
    hienCo: (r) => `${Math.round(r * 2000) / 10}%`,
  }), [activeKit.id, setBrush]);
  const doiCoMatNa = React.useMemo<DoiCoCo>(() => ({
    rMin: 0.002,
    rMax: 0.25,
    dat: (p) => setCoMatNa(p),
    hienCo: (r) => `${Math.round(r * 1000) / 10}%`,
  }), [setCoMatNa]);
  const snapOn = useSnapOn();
  const luoi = useLuoi();
  const tk = useToken();

  const hostRef = React.useRef<HTMLDivElement>(null);
  const fabRef = React.useRef<InstanceType<ReturnType<typeof taoLopCanvas>> | null>(null);
  const ttRef = React.useRef<TrangThaiDongBo>(taoTrangThai());
  const lop = React.useMemo(() => taoHoLop(F), [F]);
  const keoRef = React.useRef<PhienKeo | null>(null);
  const conTroCu = React.useRef<string | null>(null);

  const [drag, setDrag] = React.useState<{ mode: CheDoKeo; id: string } | null>(null);
  const [guides, setGuides] = React.useState<SnapSolution>(NO_SNAP);
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [hoverId, setHoverId] = React.useState<string | null>(null);
  const [draft, setDraft] = React.useState<{ layerId: string; stroke: PaintStroke } | null>(null);
  /** Nét MẶT NẠ đang kéo — hệ KHUNG như `draft`; đổi sang hệ hộp layer lúc đưa cho đối tượng. */
  const [draftMatNa, setDraftMatNa] = React.useState<{ layerId: string; stroke: PaintStroke } | null>(null);

  const live = React.useRef({ doc, photoId, drawW, drawH, editable, selectedId, selectedIds, cropLayerId, bienDoiVe, hoverId, snapOn, tk, select, toggleSelect, updateLayer });
  live.current = { doc, photoId, drawW, drawH, editable, selectedId, selectedIds, cropLayerId, bienDoiVe, hoverId, snapOn, tk, select, toggleSelect, updateLayer };

  /** Hộp CHƯA XOAY của một layer cho gióng/pill: text/emoji = hộp đo của Fabric; còn lại hình học. */
  const hopCua = React.useCallback((layer: DesignLayer): SnapBox => {
    const o = ttRef.current.ho.get(layer.id);
    if (o) return { cx: o.left, cy: o.top, w: o.width, h: o.height };
    const { cx, cy } = layerCenter(layer, live.current.drawW, live.current.drawH);
    const { w, h } = layerBoxPx(layer, live.current.drawW, live.current.drawH);
    return { cx, cy, w, h };
  }, []);

  const ghimConTro = (c: string): void => {
    if (conTroCu.current === null) conTroCu.current = document.body.style.cursor;
    document.body.style.cursor = c;
  };
  const thaConTro = (): void => {
    if (conTroCu.current !== null) {
      document.body.style.cursor = conTroCu.current;
      conTroCu.current = null;
    }
  };

  /* Bộ tay cầm — callback ghi store; `setDrag` một lần mỗi phiên để pill hiện. */
  const goi = React.useMemo(
    () => ({
      doiCo: (id: string, size: number) => {
        const L = live.current;
        L.updateLayer(L.photoId, id, { size });
        setDrag((d) => (d && d.id === id && d.mode === 'resize' ? d : { mode: 'resize', id }));
      },
      cat: (id: string, next: CropRect) => {
        const L = live.current;
        const layer = L.doc.layers.find((l) => l.id === id);
        if (!layer || layer.kind !== 'image') return;
        L.updateLayer(L.photoId, id, applyCrop(layer, next, L.drawW, L.drawH) as Partial<DesignLayer>);
        setDrag((d) => (d && d.id === id && d.mode === 'crop' ? d : { mode: 'crop', id }));
      },
      /* BIEN-DOI — một cú kéo tay nghiêng/tay góc = một bước hoàn tác (người ghi gộp theo cử chỉ). */
      nghieng: (id: string, skewX: number, skewY: number, cx: number, cy: number) => {
        const L = live.current;
        L.updateLayer(L.photoId, id, { skewX, skewY, ...placeAt(cx, cy, L.drawW, L.drawH) });
        setDrag((d) => (d && d.id === id && d.mode === 'skew' ? d : { mode: 'skew', id }));
      },
      phoiCanh: (id: string, pc: PhoiCanh) => {
        const L = live.current;
        L.updateLayer(L.photoId, id, { phoiCanh: pc });
        setDrag((d) => (d && d.id === id && d.mode === 'perspective' ? d : { mode: 'perspective', id }));
      },
    }),
    [],
  );
  const tayCamThuong = React.useMemo(() => taoTayCamThuong(F, goi), [F, goi]);
  const tayCamCat = React.useMemo(() => taoTayCamCat(F, goi), [F, goi]);
  const tayCamNghieng = React.useMemo(() => taoTayCamNghieng(F, goi), [F, goi]);
  const tayCamPhoiCanh = React.useMemo(() => taoTayCamPhoiCanh(F, goi), [F, goi]);

  /* ── 1. DỰNG CANVAS MỘT LẦN ────────────────────────────────────────────────────────────────── */
  React.useLayoutEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const el = document.createElement('canvas');
    host.appendChild(el);
    const Lop = taoLopCanvas(F);
    const fab = new Lop(el, {
      /* pointer events: `Viewer` + `useNetVe` cùng nghe pointer; và `preventDefault` ở pointerdown
         (chặn bôi chữ trang) sẽ nuốt mouse events tương thích — Fabric phải nghe pointer để sống. */
      enablePointerEvents: true,
      selection: false,
      /* Hai màu này là thứ DUY NHẤT của bộ chrome Fabric mà `tayCam.ts` chưa với tới, và mặc
         định của thư viện là tím lơ `rgba(100,100,255,.3)` — đúng cái §Q9 cấm chép. `selection`
         đang tắt nên chưa ai thấy; đặt theo token thì ngày nào bật lên nó đã cùng tiếng với
         khung chọn của timeline (`border-brand` + `bg-brand/15`), không phải sửa lần nữa. */
      selectionColor: hexToRgba(live.current.tk.brand, 0.15),
      selectionBorderColor: live.current.tk.brand,
      selectionLineWidth: 1,
      preserveObjectStacking: true,
      renderOnAddRemove: false,
      hoverCursor: 'move',
      moveCursor: 'grabbing',
      stopContextMenu: false,
      targetFindTolerance: 2,
      controlsAboveOverlay: true,
      width: live.current.drawW + 2 * LE,
      height: live.current.drawH + 2 * LE,
    });
    /* HAI NODE MÀ EFFECT NÀY ĐẺ RA, ghi lại NGAY để lượt dọn gỡ đúng chúng — xem khối dài ở
       `return () => …`. `el` là canvas ta tự tạo; `boc` là `div.canvas-container` Fabric bọc
       quanh nó trong hàm dựng (`CanvasDOMManager`, `data-fabric="wrapper"`). Không có node thứ ba. */
    const boc = el.parentElement !== host ? el.parentElement : null;
    fab.setViewportTransform([1, 0, 0, 1, LE, LE]);
    fab.clipPath = new F.Rect({ left: 0, top: 0, width: live.current.drawW, height: live.current.drawH, originX: 'left', originY: 'top', objectCaching: false });
    fabRef.current = fab;
    const tt = taoTrangThai();
    ttRef.current = tt;
    /* Chốt gỡ lỗi cho sân đo/harness tay (không ai trong app đọc): instance Fabric + bảng đối tượng. */
    (host as unknown as { __skyFab?: unknown; __skyTT?: unknown }).__skyFab = fab;
    (host as unknown as { __skyFab?: unknown; __skyTT?: unknown }).__skyTT = tt;

    /* C2 — ĐANG CẦM CÁI NỀN, KHÔNG PHẢI CÁI BỊ CẮT (01/08) + vá 05/09: chỉ đổi sang nền khi
       layer bị cắt CHƯA được chọn mà nền đang được chọn. */
    fab.doiNen = (tg) => {
      if (!tg) return tg;
      const L = live.current;
      const layer = tg.layer;
      if (layer.clipped && !L.selectedIds.includes(layer.id)) {
        const base = clipBaseOf(L.doc.layers, layer.id);
        if (base && L.selectedIds.includes(base.id)) {
          const o = tt.ho.get(base.id);
          if (o && o.evented) return o;
        }
      }
      return tg;
    };

    fab.on('mouse:down', (opt) => {
      const L = live.current;
      const e = opt.e as PointerEvent;
      const tg = opt.target as DoiTuongSkyFabric | undefined;
      if (!tg) {
        L.select(null);
        return;
      }
      const layer = tg.layer;
      /* Shift/Cmd/Ctrl-click = CỘNG CHỌN (C.4), không kéo — huỷ phiên transform Fabric vừa mở. */
      if (e.shiftKey || e.metaKey || e.ctrlKey) {
        L.toggleSelect(layer.id);
        (fab as unknown as { _currentTransform: unknown })._currentTransform = null;
        return;
      }
      const inGroup = L.selectedIds.includes(layer.id) && L.selectedIds.length > 1;
      if (!inGroup) L.select(layer.id);
      if (opt.transform?.corner) {
        keoRef.current = { loai: 'taycam', id: layer.id, startLeft: tg.left, startTop: tg.top, targets: [], box0: hopCua(layer), others: [], daDi: false };
        ghimConTro(fab.upperCanvasEl.style.cursor || 'default');
        return;
      }
      /* KHOÁ VỊ TRÍ (LAYER-PRO): Fabric đã khoá dời (`lockMovementX/Y` ở dongBo), nhưng đường
         gióng vẫn có thể «hít» nó đi một đoạn — nên không mở phiên kéo nào cho nó cả. */
      if (layer.kind === 'paint' || (layer.kind === 'logo' && layer.watermark) || khoaCung(L.doc, layer)) return;
      /* TẬP KÉO THEO (A.1 + A.4): hạt giống ∪ nhóm (cả thư mục con) ∪ clipped; bỏ paint, bỏ ẩn,
         bỏ khoá nếu đang cầm, bỏ hẳn layer khoá VỊ TRÍ (khoá cứng — không đi theo ai). */
      const seed = inGroup ? L.selectedIds : [layer.id];
      const ids = moveSetOf(L.doc.layers, seed, L.doc.groups ?? []);
      const held = new Set(seed);
      const targets = L.doc.layers
        .filter((l) => l.kind !== 'paint' && ids.has(l.id) && hienThat(L.doc, l) && !khoaCung(L.doc, l) && (!l.locked || !held.has(l.id)))
        .map((l) => {
          const { cx, cy } = layerCenter(l, L.drawW, L.drawH);
          return { id: l.id, cx0: cx, cy0: cy };
        });
      if (!targets.length) {
        (fab as unknown as { _currentTransform: unknown })._currentTransform = null;
        return;
      }
      /* HỘP CHO ĐƯỜNG GIÓNG chốt một lần: hợp của tập kéo trừ clipped; ứng viên = layer khác đang
         hiện, bỏ paint/watermark/clipped, khoá vẫn là ứng viên. */
      const movingIds = new Set(targets.map((x) => x.id));
      const box0 = unionBox(L.doc.layers.filter((l) => movingIds.has(l.id) && !l.clipped).map(hopCua)) ?? hopCua(layer);
      const others = L.doc.layers
        .filter((l) => !movingIds.has(l.id) && hienThat(L.doc, l) && l.kind !== 'paint' && !l.clipped && !(l.kind === 'logo' && l.watermark))
        .map(hopCua)
        .filter((b) => b.w > 0 && b.h > 0);
      keoRef.current = { loai: 'move', id: layer.id, startLeft: tg.left, startTop: tg.top, targets, box0, others, daDi: false };
      ghimConTro('grabbing');
    });

    fab.on('object:moving', (opt) => {
      const k = keoRef.current;
      const L = live.current;
      const tg = opt.target as DoiTuongSkyFabric;
      if (!k || k.loai !== 'move' || k.id !== tg.skyId) return;
      const e = opt.e as PointerEvent;
      let fdx = tg.left - k.startLeft;
      let fdy = tg.top - k.startTop;
      /* GIỮ ALT = TẠM BỎ HÍT (Alt chứ không Cmd/Ctrl: hai phím kia là cộng chọn và phải giữ TRƯỚC khi bấm). */
      let sol = NO_SNAP;
      if (L.snapOn && !e.altKey) {
        /* BIEN-DOI: ba đích hít (khung · lớp · lưới) — mặc định y hệt cũ (`dichHitCua` trả undefined). */
        const cd = getLuoi();
        sol = solveSnap({ cx: k.box0.cx + fdx, cy: k.box0.cy + fdy, w: k.box0.w, h: k.box0.h }, cd.hitLop ? k.others : [], L.drawW, L.drawH, dichHitTheoLuoi(cd, L.drawW, L.drawH));
        fdx += sol.dx;
        fdy += sol.dy;
        tg.set({ left: k.startLeft + fdx, top: k.startTop + fdy });
        tg.setCoords();
      }
      setGuides((prev) => (sameGuides(prev, sol) ? prev : sol));
      if (!k.daDi) {
        k.daDi = true;
        for (const x of k.targets) {
          const o = tt.ho.get(x.id);
          if (o) {
            o.dangKeo = true;
            o.dirty = true;
          }
        }
        tg.set({ borderScaleFactor: 2 });
        setDrag({ mode: 'move', id: k.id });
      }
      for (const x of k.targets) L.updateLayer(L.photoId, x.id, placeAt(x.cx0 + fdx, x.cy0 + fdy, L.drawW, L.drawH));
    });

    fab.on('object:rotating', (opt) => {
      const L = live.current;
      const tg = opt.target as DoiTuongSkyFabric;
      // Fabric giữ [0, 360); model chuẩn hoá [−180, 180).
      const rot = ((tg.angle + 540) % 360) - 180;
      L.updateLayer(L.photoId, tg.skyId, { rotation: rot });
      setDrag((d) => (d && d.id === tg.skyId && d.mode === 'rotate' ? d : { mode: 'rotate', id: tg.skyId }));
    });

    fab.on('mouse:up', () => {
      const k = keoRef.current;
      keoRef.current = null;
      if (k) {
        for (const x of k.targets) {
          const o = tt.ho.get(x.id);
          if (o) {
            o.dangKeo = false;
            o.dirty = true;
          }
        }
        tt.ho.get(k.id)?.set({ borderScaleFactor: 1 });
      }
      thaConTro();
      setDrag(null);
      setGuides(NO_SNAP);
      // Hover xoá lúc thả: pointerleave có thể đã trôi qua trong lúc kéo.
      setHoverId(null);
      fab.requestRenderAll();
    });

    fab.on('mouse:dblclick', (opt) => {
      const L = live.current;
      const tg = opt.target as DoiTuongSkyFabric | undefined;
      if (!tg || !L.editable || tg.layer.kind !== 'text' || khoaDiemAnh(L.doc, tg.layer)) return;
      L.select(tg.layer.id);
      setEditingId(tg.layer.id);
    });

    fab.on('mouse:over', (opt) => {
      if (keoRef.current) return;
      const tg = opt.target as DoiTuongSkyFabric | undefined;
      setHoverId(tg ? tg.skyId : null);
    });
    fab.on('mouse:out', (opt) => {
      const tg = opt.target as DoiTuongSkyFabric | undefined;
      if (tg) setHoverId((cur) => (cur === tg.skyId ? null : cur));
    });

    /* CHROME PHỤ — vẽ sau mọi đối tượng, cùng ctx (đã scale retina) Fabric vừa vẽ chrome chính. */
    fab.on('after:render', ({ ctx }) => {
      const L = live.current;
      if (!L.editable) return;
      const sel = new Set(L.selectedIds);
      const veDuoc = (o: DoiTuongSkyFabric): boolean =>
        o.visible && o.layer.kind !== 'paint' && !(o.layer.kind === 'logo' && o.layer.watermark) && o.layer.id !== L.cropLayerId;
      /* BIEN-DOI — layer nghiêng/phối cảnh: Fabric chỉ biết vẽ khung HỘP BAO (nói dối về hình), nên khung
         của nó tắt (`hasBorders` ở lượt đồng bộ) và viền TỨ GIÁC thật vẽ ở đây, cùng màu/độ dày khung chọn
         (chọn chính 1 px, 2 px lúc kéo · chọn phụ 70 % · hover 40 %). */
      const veTuGiac = (o: DoiTuongSkyFabric, mau: string, day: number): void => {
        const q = tuGiacManHinh(F, o);
        ctx.save();
        // ctx đang mang thang retina (cùng hệ `oCoords` mà khung chọn Fabric vẽ) — điểm đã qua viewport.
        ctx.strokeStyle = mau;
        ctx.lineWidth = day;
        ctx.beginPath();
        q.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
        ctx.closePath();
        ctx.stroke();
        ctx.restore();
      };
      for (const id of L.selectedIds) {
        const o = tt.ho.get(id);
        if (o && veDuoc(o) && coBienDoi(o.layer)) veTuGiac(o, id === L.selectedId ? L.tk.brand : L.tk.brand70, id === L.selectedId && keoRef.current ? 2 : 1);
      }
      if (L.hoverId && !sel.has(L.hoverId) && !keoRef.current) {
        const o = tt.ho.get(L.hoverId);
        if (o && veDuoc(o) && o.evented && coBienDoi(o.layer)) veTuGiac(o, L.tk.brand40, 1);
      }
      for (const id of L.selectedIds) {
        if (id === L.selectedId) continue;
        const o = tt.ho.get(id);
        if (o && veDuoc(o)) o._renderControls(ctx, { hasControls: false, borderColor: L.tk.brand70 });
      }
      if (L.hoverId && !sel.has(L.hoverId) && !keoRef.current) {
        const o = tt.ho.get(L.hoverId);
        if (o && veDuoc(o) && o.evented) {
          o._renderControls(ctx, { hasControls: false, borderColor: L.tk.brand40 });
          /* Tay nắm hover chỉ là LỜI MỜI — mờ 40 %, không bắt chuột (bấm là chọn layer đã). */
          const oc = o.oCoords;
          if (oc) {
            ctx.save();
            ctx.globalAlpha = 0.4;
            for (const key of ['tl', 'tr', 'br', 'bl']) {
              const c = oc[key];
              if (!c) continue;
              ctx.beginPath();
              ctx.arc(c.x, c.y, 6, 0, Math.PI * 2);
              ctx.fillStyle = L.tk.surface;
              ctx.fill();
              ctx.lineWidth = 1;
              ctx.strokeStyle = L.tk.brand;
              ctx.stroke();
            }
            ctx.restore();
          }
        }
      }
      if (L.cropLayerId) {
        const o = tt.ho.get(L.cropLayerId);
        if (o && o.visible && o.layer.kind === 'image') {
          /* Lưới ba-phần cho biết đang CẮT chứ không phải resize — cùng ngôn ngữ hình với tab Crop. */
          const m = F.util.multiplyTransformMatrices(fab.viewportTransform, o.calcTransformMatrix());
          ctx.save();
          ctx.transform(m[0], m[1], m[2], m[3], m[4], m[5]);
          ctx.globalAlpha = 0.4;
          ctx.strokeStyle = L.tk.brand;
          ctx.lineWidth = 1;
          const w = o.width;
          const h = o.height;
          ctx.beginPath();
          ctx.moveTo(-w / 2 + w / 3, -h / 2);
          ctx.lineTo(-w / 2 + w / 3, h / 2);
          ctx.moveTo(w / 2 - w / 3, -h / 2);
          ctx.lineTo(w / 2 - w / 3, h / 2);
          ctx.moveTo(-w / 2, -h / 2 + h / 3);
          ctx.lineTo(w / 2, -h / 2 + h / 3);
          ctx.moveTo(-w / 2, h / 2 - h / 3);
          ctx.lineTo(w / 2, h / 2 - h / 3);
          ctx.stroke();
          ctx.restore();
        }
      }
    });

    return () => {
      fabRef.current = null;
      keoRef.current = null;
      thaConTro();
      xoaTrangThai(tt);
      void fab.dispose().catch(() => undefined);
      /* ══ REMOVE EXACTLY THE TWO NODES WE CREATED — NOT EVERY CHILD OF THE HOST ═══════════════
         Never clean up with `host.replaceChildren()`. `host` is a REACT node, and React keeps the
         DOM layer just below inside it: the paint surface (`PaintSurface`), guides, the distance
         ruler, the value pill, the inline text editor. `replaceChildren()` takes that div too;
         React only REMEMBERS nodes and does not watch the DOM, so it never puts it back. One cleanup
         and the Design tab loses its paint surface ⇒ Brush CANNOT PAINT, on all three document kinds.
         THAT CLEANUP RUNS ON EVERY DEV START: `main.tsx` wraps <App> in `React.StrictMode`, which
         runs mount → cleanup → mount on purpose to expose this class of bug.
         Measured in a real WKWebView window (`npm run desktop`, blank canvas): with
         `replaceChildren()`, `svg[aria-label="Drag to paint on the selected layer"]` = 0 elements and
         the host keeps only `div.canvas-container`; with this cleanup, 1 paint surface and a real
         stroke puts 3 000+ pixels on the Fabric canvas.
         Benches that mount `<App>` WITHOUT StrictMode never run this cleanup, so they cannot see it.
         `check:design:covedom` mounts exactly like `main.tsx` — StrictMode + ErrorBoundary — and
         also asks «does the stroke produce PIXELS» (`docs/BAY-CHUNG.md` §C-51). */
      if (boc && boc.parentElement === host) boc.remove();
      /* `dispose()` trả canvas gốc về lại host trước khi nhả — gỡ nốt nếu nó đang nằm đó. */
      if (el.parentElement === host) el.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [F]);

  /* ── 2. KHỔ KHUNG ────────────────────────────────────────────────────────────────────────── */
  React.useLayoutEffect(() => {
    const fab = fabRef.current;
    if (!fab) return;
    fab.setDimensions({ width: drawW + 2 * LE, height: drawH + 2 * LE });
    fab.setViewportTransform([1, 0, 0, 1, LE, LE]);
    fab.clipPath?.set({ width: drawW, height: drawH });
  }, [drawW, drawH]);

  /* ── 3. STORE → CANVAS ───────────────────────────────────────────────────────────────────── */
  React.useLayoutEffect(() => {
    const fab = fabRef.current;
    if (!fab) return;
    const tt = ttRef.current;
    const thuTu = dongBoDoc(lop, fab, doc, { w: drawW, h: drawH }, 1, tt, { editable, anId: editingId });
    for (const o of thuTu) {
      apKieuChrome(o, tk);
      const l = o.layer;
      if (l.id === cropLayerId && l.kind === 'image') {
        o.set({ controls: tayCamCat, borderDashArray: [4, 3] });
      } else if (bienDoiVe && bienDoiVe.id === l.id && !khoaCung(doc, l)) {
        /* BIEN-DOI: chế độ biến đổi trên khung — CHỈ bốn tay của chế độ ấy (không đổi cỡ/xoay lẫn vào). */
        o.set({ controls: bienDoiVe.cheDo === 'nghieng' ? tayCamNghieng : tayCamPhoiCanh, borderDashArray: null });
      } else {
        o.set({ controls: tayCamThuong, borderDashArray: null });
      }
      // Hộp bao của Fabric nói dối về hình đã nghiêng/phối cảnh — tứ giác thật vẽ ở `after:render`.
      if (coBienDoi(l)) o.set({ hasBorders: false });
      o.setCoords();
    }
    /* Đối tượng ĐANG CHỌN của Fabric = primary của store — trừ lúc đang kéo (Fabric giữ target). */
    if (!keoRef.current) {
      const active = selectedId ? tt.ho.get(selectedId) : undefined;
      const cur = fab.getActiveObject();
      if (active && active.visible && active.layer.kind !== 'paint' && editable) {
        if (cur !== active) fab.setActiveObject(active);
      } else if (cur) {
        fab.discardActiveObject();
      }
    }
    /* HỘP THẬT của chữ/emoji (A6): panel dùng cho align/distribute — nay là hộp Fabric đo. */
    for (const o of thuTu) {
      if (o.layer.kind === 'text' || o.layer.kind === 'emoji') setMeasured(o.layer.id, o.width, o.height);
    }
    fab.requestRenderAll();
    let song = true;
    void chuanBiTatCa(tt).then(() => {
      if (song && fabRef.current === fab) fab.requestRenderAll();
    });
    return () => {
      song = false;
    };
  }, [F, lop, doc, drawW, drawH, editable, editingId, selectedId, selectedIds, cropLayerId, bienDoiVe, hoverId, tk, tayCamThuong, tayCamCat, tayCamNghieng, tayCamPhoiCanh, setMeasured]);

  /* Rời layer (hoặc rời tab) là THOÁT ô sửa chữ. */
  React.useEffect(() => {
    if (editingId && (!editable || selectedId !== editingId)) setEditingId(null);
  }, [editable, selectedId, editingId]);

  /** Hộp của layer cho phép đổi nét khung → nét hộp: tâm + cỡ CHÍNH của đối tượng Fabric đang vẽ nó (cùng
      `width/height` mà `_render` chuẩn hoá mặt nạ theo) + góc xoay của model. */
  const hopLopCua = React.useCallback((layerId: string): HopLop | null => {
    const o = ttRef.current.ho.get(layerId);
    const l = live.current.doc.layers.find((x) => x.id === layerId);
    if (!o || !l) return null;
    /* BIEN-DOI: nét mặt nạ vẽ trên hình ĐÃ nghiêng/phối cảnh — đổi hệ phải gỡ cả hai (`khungSangCucBo`). */
    const ng = nghiengOf(l);
    const pc = phoiCanhTacDung(l);
    return {
      cx: o.left,
      cy: o.top,
      w: o.width,
      h: o.height,
      rotation: l.kind === 'paint' ? 0 : l.rotation,
      ...(ng.x || ng.y ? { skewX: ng.x, skewY: ng.y } : null),
      ...(pc ? { phoiCanh: pc } : null),
    };
  }, []);

  /* «Mặt nạ từ các lớp đang chọn» dựng bằng chính các đối tượng đang vẽ ở đây (HM-RT-29). */
  React.useEffect(() => khaiHoDoiTuong(() => ttRef.current.ho), []);

  /* Nét MẶT NẠ nháp → đối tượng tương ứng (HM-RT-29). */
  React.useEffect(() => {
    const tt = ttRef.current;
    let net: PaintStroke | null = null;
    if (draftMatNa) {
      const hop = hopLopCua(draftMatNa.layerId);
      const l = live.current.doc.layers.find((x) => x.id === draftMatNa.layerId);
      if (hop && l?.mask) net = nhapNetMatNa(netKhungSangHop(draftMatNa.stroke, live.current.drawW, live.current.drawH, hop), l.mask);
    }
    for (const o of tt.ho.values()) datNhapMatNa(o, net && draftMatNa && draftMatNa.layerId === o.layer.id ? net : null);
  }, [draftMatNa, hopLopCua]);

  /* Nét nháp → lớp vẽ tương ứng. */
  React.useEffect(() => {
    const tt = ttRef.current;
    for (const o of tt.ho.values()) {
      if (!laLopVe(o)) continue;
      o.datNhap(draft && draft.layerId === o.layer.id ? draft.stroke : null);
    }
  }, [draft]);

  const minSide = Math.min(drawW, drawH);
  const editingLayer = editingId ? doc.layers.find((l) => l.id === editingId) : undefined;

  return (
    <div
      ref={hostRef}
      role="application"
      aria-label={t('Design canvas')}
      className="absolute select-none"
      style={{ left: left - LE, top: top - LE, width: drawW + 2 * LE, height: drawH + 2 * LE, pointerEvents: editable ? 'auto' : 'none' }}
      /* Trúng một layer ⇒ cú kéo là của layer, không phải pan của Viewer (bản cũ `stopPropagation`
         trong beginMove); trúng nền trống ⇒ Fabric bỏ chọn, Viewer được pan như cũ. */
      onPointerDown={(e) => {
        const fab = fabRef.current;
        if (!fab || !editable) return;
        const { target } = fab.findTarget(e.nativeEvent);
        if (target) {
          e.stopPropagation();
          e.preventDefault();
        }
      }}
    >
    {/* Lớp DOM (gióng · thanh đo · pill · ô sửa · mặt vẽ) sống trong hộp ĐÚNG KHUNG, lệch lề LE —
        toạ độ của chúng vẫn là px khung như bản cũ.

        ══ `zIndex: Z_LOP_DOM` — HỒI QUY 2.4 «CỌ KHÔNG VẼ ĐƯỢC», SỬA 05/09 ═══════════════════════
        Bản 2.3 để `PaintSurface` là NODE CUỐI của `DesignOverlay` và không có canvas nào cạnh nó,
        nên câu «mặt vẽ nằm trên mọi chrome» đúng miễn phí. 2.4 dời cây DOM ấy vào TRONG `CanvasSky`,
        còn canvas Fabric thì `host.appendChild` ở layout-effect — tức SAU khi React đã gắn cây con
        này. Fabric bọc canvas trong `div.canvas-container` (`position: relative`, không z-index:
        `CanvasDOMManager.createContainerElement`), nên hai anh em cùng là phần tử ĐỊNH VỊ với
        z-index `auto` và thứ tự vẽ rơi về thứ tự DOM: container Fabric vẽ SAU ⇒ nằm TRÊN ⇒
        `upper-canvas` nuốt trọn con trỏ. Đo trong Chrome thật (cùng phép, cùng hộp 593×593):
        2.3 `elementFromPoint` giữa khung = `<svg>` mặt vẽ ⇒ 1 nét · 1 bước undo; 2.4 = `canvas
        .upper-canvas` ⇒ 0 nét · 0 bước undo. Cùng lớp bệnh ăn luôn cả ô SỬA CHỮ TẠI CHỖ.
        Chữa bằng z-index chứ không bằng cách chèn canvas lên trước: thứ tự DOM ở đây do React
        (cây con) và layout-effect (canvas) cùng quyết, nên một luật dựa vào nó là luật sẽ vỡ
        lần sau; z-index nói thẳng ĐIỀU MUỐN — «lớp DOM ở trên mặt vẽ Fabric». Gate canh:
        `npm run check:design:cove:that`. */}
    <div className="pointer-events-none absolute" style={{ left: LE, top: LE, width: drawW, height: drawH, zIndex: Z_LOP_DOM }}>
      {/* Ô SỬA CHỮ TẠI CHỖ — đặt đúng tâm/góc của layer; bản canvas ẩn trong lúc sửa. */}
      {editingLayer && editingLayer.kind === 'text' && editable
        ? (() => {
            const { cx, cy } = layerCenter(editingLayer, drawW, drawH);
            return (
              <div
                className="absolute"
                style={{
                  left: cx,
                  top: cy,
                  // BIEN-DOI: cùng thứ tự ma trận Fabric R·Kx·Ky — ô sửa nằm đúng lên chữ nghiêng.
                  transform: `translate(-50%, -50%) rotate(${editingLayer.rotation}deg) skewX(${nghiengOf(editingLayer).x}deg) skewY(${nghiengOf(editingLayer).y}deg)`,
                  pointerEvents: 'auto',
                }}
              >
                <TextEditBox
                  layer={editingLayer}
                  minSide={minSide}
                  onInput={(text) => updateLayer(photoId, editingLayer.id, { content: text, name: text.slice(0, 18) || t('Text') })}
                  onDone={() => setEditingId(null)}
                />
              </div>
            );
          })()
        : null}

      {/* LƯỚI BỐ CỤC (BIEN-DOI) — không in ra file (DOM, ngoài đường xuất), ô vuông `soO` ô theo cạnh ngắn,
          gốc góc trên-trái khung. Mảnh 1 px, brand 25 %: đủ thấy để canh, không át nội dung. */}
      {editable && luoi.hien
        ? (() => {
            const b = buocLuoi(drawW, drawH, luoi.soO);
            const xs = duongLuoi(drawW, b);
            const ys = duongLuoi(drawH, b);
            return (
              <svg
                aria-hidden
                data-design-luoi=""
                className="pointer-events-none absolute inset-0 text-brand opacity-25"
                width={drawW}
                height={drawH}
              >
                {xs.map((x) => (
                  <line key={`lx-${x}`} x1={Math.round(x) + 0.5} y1={0} x2={Math.round(x) + 0.5} y2={drawH} stroke="currentColor" strokeWidth={1} />
                ))}
                {ys.map((y) => (
                  <line key={`ly-${y}`} x1={0} y1={Math.round(y) + 0.5} x2={drawW} y2={Math.round(y) + 0.5} stroke="currentColor" strokeWidth={1} />
                ))}
              </svg>
            );
          })()
        : null}

      {/* ĐƯỜNG GIÓNG THÔNG MINH — mờ khi SẮP hít, đậm khi ĐANG hít (C.1). */}
      {guides.lines.map((g, i) =>
        g.axis === 'x' ? (
          <div
            key={`guide-x-${i}`}
            className={cn('pointer-events-none absolute top-0 bottom-0 -translate-x-1/2 bg-brand', g.strong ? 'w-[2px]' : 'w-px opacity-40')}
            style={{ left: g.pos }}
          />
        ) : (
          <div
            key={`guide-y-${i}`}
            className={cn('pointer-events-none absolute right-0 left-0 -translate-y-1/2 bg-brand', g.strong ? 'h-[2px]' : 'h-px opacity-40')}
            style={{ top: g.pos }}
          />
        ),
      )}

      {/* THANH ĐO KHOẢNG CÁCH ĐỀU — hai đầu có mũ, số đo theo % cạnh khung. */}
      {guides.spacing.map((m, i) => {
        const gap = m.to - m.from;
        const pct = ((gap / (m.axis === 'x' ? drawW : drawH)) * 100).toFixed(1);
        const label = <span className="rounded-full bg-black/70 px-1.5 py-0.5 text-label whitespace-nowrap text-white tabular-nums">{pct}%</span>;
        return m.axis === 'x' ? (
          <div key={`gap-x-${i}`} className="pointer-events-none absolute" style={{ left: m.from, top: m.cross, width: Math.max(gap, 0), height: 0 }}>
            <div className="absolute inset-x-0 top-0 h-[2px] -translate-y-1/2 bg-brand" />
            <div className="absolute top-0 left-0 h-3 w-[2px] -translate-x-1/2 -translate-y-1/2 bg-brand" />
            <div className="absolute top-0 left-full h-3 w-[2px] -translate-x-1/2 -translate-y-1/2 bg-brand" />
            <div className="absolute top-0 left-1/2 -translate-x-1/2 -translate-y-[calc(50%+12px)]">{label}</div>
          </div>
        ) : (
          <div key={`gap-y-${i}`} className="pointer-events-none absolute" style={{ left: m.cross, top: m.from, width: 0, height: Math.max(gap, 0) }}>
            <div className="absolute inset-y-0 left-0 w-[2px] -translate-x-1/2 bg-brand" />
            <div className="absolute top-0 left-0 h-[2px] w-3 -translate-x-1/2 -translate-y-1/2 bg-brand" />
            <div className="absolute top-full left-0 h-[2px] w-3 -translate-x-1/2 -translate-y-1/2 bg-brand" />
            <div className="absolute top-1/2 left-0 -translate-y-1/2 translate-x-[10px]">{label}</div>
          </div>
        );
      })}

      {/* MẶT VẼ — CUỐI CÂY, trên mọi chrome: đang cầm cọ thì không tay nắm nào cướp cú kéo.
          Khi đang cầm cọ mặt nạ cho chính lớp vẽ này thì nhường cho mặt vẽ mặt nạ ở ngay dưới. */}
      {editable && brush.on && !(matNaVe && matNaVe.id === selectedId)
        ? (() => {
            const sel = doc.layers.find((l) => l.id === selectedId);
            if (!sel || sel.kind !== 'paint') return null;
            const blocked = khoaDiemAnh(doc, sel) ? t('This paint layer is locked — unlock it to draw') : !hienThat(doc, sel) ? t('This paint layer is hidden — show it to draw') : null;
            return (
              <PaintSurface
                drawW={drawW}
                drawH={drawH}
                minSide={minSide}
                brush={brush}
                kit={activeKit}
                targetId={blocked ? null : sel.id}
                blockedLabel={blocked}
                onDraft={setDraft}
                onCommit={(layerId, stroke) => addStroke(photoId, layerId, stroke)}
                lamMuot={muotVe}
                doiCo={doiCoVe}
              />
            );
          })()
        : null}

      {/* MẶT VẼ MẶT NẠ (HM-RT-29) — cùng `PaintSurface` (một bộ cơ học con trỏ cho mọi cọ), nét chốt
          đổi sang hệ HỘP layer rồi vào `themNetMatNa` (một nét = một bước hoàn tác). Chỉ mọc khi cọ mặt
          nạ đang cầm ĐÚNG layer đang chọn; khoá/ẩn/mặt nạ tắt ⇒ hiện câu lý do, không vẽ. */}
      {editable && matNaVe && matNaVe.id === selectedId
        ? (() => {
            const sel = doc.layers.find((l) => l.id === selectedId);
            if (!sel || !sel.mask || !nhanLopPro(sel)) return null;
            const blocked = khoaDiemAnh(doc, sel)
              ? t('This layer is locked — unlock it to paint its mask')
              : !hienThat(doc, sel)
                ? t('This layer is hidden — show it to paint its mask')
                : !sel.mask.on
                  ? t('The mask is turned off — turn it on to paint it')
                  : null;
            return (
              <PaintSurface
                drawW={drawW}
                drawH={drawH}
                minSide={minSide}
                brush={{
                  on: true,
                  mode: matNaVe.an ? 'erase' : 'paint',
                  tip: 'round',
                  r: coMatNa.r,
                  color: matNaVe.an ? '#000000' : '#ffffff',
                  opacity: coMatNa.opacity,
                  soft: coMatNa.soft,
                }}
                kit={KIT_MAT_NA}
                targetId={blocked ? null : sel.id}
                blockedLabel={blocked}
                onDraft={setDraftMatNa}
                onCommit={(layerId, stroke) => {
                  const hop = hopLopCua(layerId);
                  if (hop) themNetMatNa(photoId, layerId, netKhungSangHop(stroke, drawW, drawH, hop));
                }}
                lamMuot={muotMatNa}
                doiCo={doiCoMatNa}
              />
            );
          })()
        : null}

      {/* PILL CHỈ SỐ SỐNG (C.1): kéo = x%·y% · resize = size% · cắt = w%×h% · xoay = °. */}
      {drag
        ? (() => {
            const layer = doc.layers.find((l) => l.id === drag.id);
            if (!layer) return null;
            const { cx, cy, h } = hopCua(layer);
            let label: string;
            if (drag.mode === 'move') {
              const c = layerCenter(layer, drawW, drawH);
              label = `${Math.round((c.cx / drawW) * 100)}% · ${Math.round((c.cy / drawH) * 100)}%`;
            } else if (drag.mode === 'resize') {
              label = `${Math.round(layer.size * 100)}%`;
            } else if (drag.mode === 'crop') {
              const c = layer.kind === 'image' ? cropOf(layer) : { l: 0, t: 0, r: 0, b: 0 };
              label = `${Math.round((1 - c.l - c.r) * 100)}% × ${Math.round((1 - c.t - c.b) * 100)}%`;
            } else if (drag.mode === 'skew') {
              const ng = nghiengOf(layer);
              label = `↔ ${Math.round(ng.x)}° · ↕ ${Math.round(ng.y)}°`;
            } else if (drag.mode === 'perspective') {
              label = t('Perspective');
            } else {
              label = `${Math.round(layer.rotation)}°`;
            }
            const above = cy - h / 2 - 44;
            const topPx = above < 4 ? cy + h / 2 + 20 : above;
            return (
              <div
                className="pointer-events-none absolute -translate-x-1/2 rounded-full bg-black/70 px-2 py-0.5 text-label whitespace-nowrap text-white tabular-nums"
                style={{ left: cx, top: topPx }}
              >
                {label}
              </div>
            );
          })()
        : null}
    </div>
    </div>
  );
}
