/**
 * BẢNG LAYER CỦA TAB THIẾT KẾ — «chuyên nghiệp như Photoshop» (LAYER-PRO, Boss yêu cầu).
 *
 * ==============================================================================================
 * THAY GÌ, GIỮ GÌ
 * ==============================================================================================
 * Thay CHỖ danh sách layer cũ trong `DesignPanel` (khối «LAYER MANAGER», cột phải của tab). Hàng
 * canh/chia đều + công tắc đường gióng đứng ngay trên vẫn ở `DesignPanel` — đó là việc của khung
 * ảnh, không phải của danh sách. Kiểm kê chức năng cũ, từng dòng còn nguyên:
 *   · kéo-thả đổi bậc (nay kéo được CẢ HÀNG, không cần tay nắm; kéo vào/ra thư mục)
 *   · nhóm (nay lồng nhau), mở/đóng, bấm hàng nhóm chọn cả cụm, rã nhóm
 *   · mắt · ổ khoá · nút cắt theo layer dưới (clipping) + mũi tên móc · ảnh mẫu · đổi tên nhấp đúp
 *   · multi-select ⌘/⇧-click · khung cao cố định + tay nắm nới (localStorage, nhấp đúp về 190)
 *   · nút XOÁ của từng hàng dời xuống THANH DƯỚI + menu chuột phải + phím Delete — như Photoshop
 *     (hàng không mang nút xoá: một cú trượt tay trên danh sách dày không được phép mất layer).
 * Thêm: ô TÌM (không dấu), dải Blend · Độ mờ · Độ đặc · ba KHOÁ (điểm ảnh / vị trí / tất cả) ở đầu
 * bảng như Photoshop, mắt + khoá cho THƯ MỤC, dấu «fx», menu chuột phải, thanh dưới (thư mục mới ·
 * nhân bản · gộp xuống · xuất PNG · xoá).
 *
 * MỌI PHÉP ĐỔI CẤU TRÚC đi qua `lib/designCay.ts` (dựng cây → sửa → trải phẳng) — xem đầu file đó.
 * Hàng hiển thị là `dungHang(doc, tim)`, hàm thuần có gate (`check:design:layerpro`).
 *
 * KÉO-THẢ không dùng HTML5 draggable — cùng lý do bản cũ ghi (ghost mờ, không chạy trên cảm ứng):
 * pointer thật + listener trên window + ref sống. Ngưỡng 4 px để cú BẤM vẫn là cú chọn.
 */
import React from 'react';
import {
  Brush,
  ChevronDown,
  ChevronRight,
  CopyPlus,
  CornerLeftDown,
  Eye,
  EyeOff,
  Folder,
  FolderOpen,
  FolderPlus,
  ImageDown,
  ImageOff,
  Loader2,
  Lock,
  LockOpen,
  Merge,
  Move,
  PaintbrushVertical,
  Search,
  Trash2,
} from 'lucide-react';

import {
  BLEND_LABELS,
  BLEND_MODE_GROUPS,
  clipBaseOf,
  fillOf,
  shapeById,
  type BlendMode,
  type DesignDoc,
  type DesignGroup,
  type DesignLayer,
} from '../../lib/design';
import {
  dungHang,
  khoaTatCa,
  lopTheoNhom,
  lopTrongNhom,
  lyDoKhongGop,
  type DichTha,
  type HangCay,
  type KeoNut,
} from '../../lib/designCay';
import { CORNER_SHAPE_IDS, getShapePathData, type CatalogShapeId } from '../../lib/shapeCatalog';
import { getLang, translate, useT } from '../../lib/i18n';
import { useDesignStore } from '../../store/useDesignStore';
import { useStore } from '../../store/useStore';
import { chotNgay } from '../../store/designGhiLichSu';
import { ContextMenu, ContextMenuItem } from '../../cut/components/ui/ContextMenu';
import { gopXuongLop, xuatPngLop } from '../design/lopRieng';
import { coHieuUngHinh, makeMask, nhanLopPro } from '../../lib/designLopPro';
import { MatNaThumb } from './DesignLopPro';
import { taoMatNaTuChon } from '../design/matNaTuChon';
import { IconButton, Input, ResizeGrip, Select } from '../ui';
import { cn } from '../ui/cn';
import { RulerRow, TwoCol } from './DesignColorList';

/* ================================================================================================
 * CHIỀU CAO DANH SÁCH — nhớ theo máy (dời nguyên từ DesignPanel)
 * ============================================================================================== */

const LAYER_LIST_H_KEY = 'retouch.designLayerListH';
const LAYER_LIST_H_MIN = 96;
const LAYER_LIST_H_MAX = 720;
const LAYER_LIST_H_MAC_DINH = 190;

function useLayerListHeight(): [number, (h: number) => void] {
  const [h, setH] = React.useState(() => {
    try {
      const raw = Number.parseInt(localStorage.getItem(LAYER_LIST_H_KEY) ?? '', 10);
      return Number.isFinite(raw) ? Math.min(LAYER_LIST_H_MAX, Math.max(LAYER_LIST_H_MIN, raw)) : LAYER_LIST_H_MAC_DINH;
    } catch {
      return LAYER_LIST_H_MAC_DINH;
    }
  });
  const put = React.useCallback((next: number) => {
    const v = Math.min(LAYER_LIST_H_MAX, Math.max(LAYER_LIST_H_MIN, Math.round(next)));
    setH(v);
    try {
      localStorage.setItem(LAYER_LIST_H_KEY, String(v));
    } catch {
      // Chế độ riêng tư chặn localStorage — mất trí nhớ chiều cao là chuyện nhỏ, đừng nổ.
    }
  }, []);
  return [h, put];
}

/* ================================================================================================
 * ẢNH MẪU CỦA HÀNG (dời nguyên từ DesignPanel — hàng danh sách là chỗ duy nhất dùng nó)
 * ============================================================================================== */

/**
 * Ảnh mẫu thay cho icon loại (feedback «thumbnail thay icon»): ảnh thu nhỏ, đúng dáng + màu shape,
 * đúng emoji, chữ đầu theo font/màu của layer chữ. Riêng layer VẼ giữ icon cọ. Ô có nền `sunken` +
 * viền hairline để emoji/chữ trắng không tàng hình trên nền panel.
 */
export function LayerThumb({ layer }: { layer: DesignLayer }) {
  /* Ảnh chết (file gốc bị dời/xoá) phải NÓI RA — nhớ theo `src` chứ không nhớ boolean: relink xong
     src đổi là tự thử nạp lại. */
  const [brokenSrc, setBrokenSrc] = React.useState<string | null>(null);
  const box = 'flex size-6 shrink-0 items-center justify-center overflow-hidden rounded-nub border border-hairline bg-sunken';
  if (layer.kind === 'image' || layer.kind === 'logo') {
    return (
      <span className={box} aria-hidden="true">
        {brokenSrc === layer.src ? (
          <ImageOff className="size-3.5 text-ink-soft" />
        ) : (
          <img src={layer.src} alt="" draggable={false} className="size-full object-cover" onError={() => setBrokenSrc(layer.src)} />
        )}
      </span>
    );
  }
  if (layer.kind === 'shape') {
    const d =
      layer.cornerRadius != null && (CORNER_SHAPE_IDS as readonly string[]).includes(layer.shapeId)
        ? getShapePathData(layer.shapeId as CatalogShapeId, 100, 100, layer.cornerRadius)
        : shapeById(layer.shapeId).path;
    const outline = shapeById(layer.shapeId).outlineOnly === true;
    const solid = layer.gradientTo == null && layer.fill !== 'transparent';
    return (
      <span className={box} aria-hidden="true">
        <svg width={16} height={16} viewBox="0 0 100 100" className="text-ink-soft">
          <path d={d} fill={outline ? 'none' : solid ? layer.fill : 'currentColor'} stroke={outline ? 'currentColor' : 'none'} strokeWidth={8} />
        </svg>
      </span>
    );
  }
  if (layer.kind === 'emoji') {
    return (
      <span className={box} aria-hidden="true">
        <span className="text-glyph-sm">{layer.char}</span>
      </span>
    );
  }
  if (layer.kind === 'text') {
    return (
      <span className={box} aria-hidden="true">
        <span
          className="truncate px-0.5 text-label-xs"
          style={{ fontFamily: layer.font, fontWeight: layer.weight, color: layer.color, fontStyle: layer.italic ? 'italic' : undefined }}
        >
          {layer.content.trim().slice(0, 2) || 'Aa'}
        </span>
      </span>
    );
  }
  return (
    <span className={box} aria-hidden="true">
      <Brush className="size-3.5 text-ink-soft" />
    </span>
  );
}

/* ================================================================================================
 * TIỆN ÍCH
 * ============================================================================================== */

/**
 * Danh sách `<option>` của ô Hoà trộn — MỘT bản cho cả đầu bảng Layer lẫn Properties (hai ô cùng ghi
 * `layer.blend`, nên cùng một danh sách, cùng thứ tự nhóm của bảng Layers Photoshop). Tên mode giữ
 * tiếng Anh của Photoshop — thợ ảnh gọi đúng những chữ ấy; vạch ngăn nhóm là một dòng `disabled`.
 */
export function BlendOptions() {
  return (
    <>
      {BLEND_MODE_GROUPS.map((nhom, i) => (
        <React.Fragment key={i}>
          {i > 0 ? <option disabled>──────────</option> : null}
          {nhom.map((b) => (
            <option key={b} value={b}>
              {BLEND_LABELS[b]}
            </option>
          ))}
        </React.Fragment>
      ))}
    </>
  );
}

/** Tên thư mục để HIỆN: nhóm đời trước lưu «N layers» (chưa từng hiện ra) ⇒ nhãn «Group» như cũ. */
function tenNhom(g: DesignGroup, t: (k: string) => string): string {
  return /^\d+ layers$/.test(g.name) ? t('Group') : g.name;
}

/** Nền cắt của một layer bị clip — cùng luật `clipBaseOf` (layer THƯỜNG gần nhất phía dưới, bỏ logo và
    các layer clipped khác). Viết lại tại chỗ để khỏi kéo `clipBaseOf` qua barrel — một dòng. */
function lopDuoiThuong(doc: DesignDoc, id: string): DesignLayer | null {
  return clipBaseOf(doc.layers, id);
}

/** Layer có hiệu ứng lớp nào đang bật — cho dấu «fx» của hàng. */
function coFx(l: DesignLayer): boolean {
  const fx = l.fx;
  return fx.shadow.on || fx.reflection.on || fx.border.on || (fx.glow?.on ?? false) || coHieuUngHinh(fx);
}

/** Cuộn cột phải tới khối hiệu ứng lớp của Properties (dấu `fx` của hàng bấm được — HM-RT-29). Chờ một
    khung để Properties kịp đổi sang layer vừa chọn. */
function moHieuUng(): void {
  window.requestAnimationFrame(() => {
    document.querySelector('[data-design-fx]')?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  });
}

/**
 * Nút THẬT bên trong hàng (mắt, khoá, mở/đóng, cắt…) và ô đổi tên — cú kéo không bắt đầu từ đây.
 * Tên layer (`span role="button"`) thì KHÔNG loại: đó là chỗ tay cầm tự nhiên nhất để kéo, và ngưỡng
 * 4 px đã tách cú bấm-chọn khỏi cú kéo.
 */
function laNutTrongHang(el: EventTarget | null): boolean {
  return el instanceof Element && !!el.closest('button, input, select, textarea, [data-khong-keo]');
}

/** Ô đổi tên tại chỗ — `defaultValue` + đọc lúc CHỐT (một phím một lượt render cả bảng là thừa). */
function ODoiTen({ ten, onXong }: { ten: string; onXong: (v: string | null) => void }) {
  const t = useT();
  return (
    <input
      autoFocus
      defaultValue={ten}
      aria-label={t('Rename layer')}
      className="min-w-0 flex-1 rounded-chip bg-sunken px-1 text-body text-ink"
      onPointerDown={(e) => e.stopPropagation()}
      onFocus={(e) => e.currentTarget.select()}
      onBlur={(e) => onXong(e.currentTarget.value.trim() || null)}
      onKeyDown={(e) => {
        // Phím trong ô là của ô — ⌘Z ở đây là hoàn tác của chính ô nhập.
        e.stopPropagation();
        if (e.key === 'Enter') e.currentTarget.blur();
        if (e.key === 'Escape') {
          e.currentTarget.value = ten;
          e.currentTarget.blur();
        }
      }}
    />
  );
}

/* ================================================================================================
 * THÀNH PHẦN
 * ============================================================================================== */

interface KeoPhien {
  keo: KeoNut;
  /** Id các hàng đang cầm (layer + thư mục) — để làm mờ + chặn thả vào chính mình. */
  cam: Set<string>;
  dich: DichTha | null;
}

export function DesignLayers({ photoId, doc }: { photoId: string; doc: DesignDoc }) {
  const t = useT();
  const selectedId = useDesignStore((s) => s.selectedId);
  const selectedIds = useDesignStore((s) => s.selectedIds);
  const select = useDesignStore((s) => s.select);
  const toggleSelect = useDesignStore((s) => s.toggleSelect);
  const updateLayer = useDesignStore((s) => s.updateLayer);
  const removeLayer = useDesignStore((s) => s.removeLayer);
  const toggleClipped = useDesignStore((s) => s.toggleClipped);
  const groupSelected = useDesignStore((s) => s.groupSelected);
  const ungroup = useDesignStore((s) => s.ungroup);
  const toggleGroupCollapsed = useDesignStore((s) => s.toggleGroupCollapsed);
  const selectGroup = useDesignStore((s) => s.selectGroup);
  const setGroup = useDesignStore((s) => s.setGroup);
  const moveNodes = useDesignStore((s) => s.moveNodes);
  const duplicateSelected = useDesignStore((s) => s.duplicateSelected);
  const duplicateGroup = useDesignStore((s) => s.duplicateGroup);
  const deleteGroup = useDesignStore((s) => s.deleteGroup);
  const restoreDoc = useDesignStore((s) => s.restoreDoc);
  const matNaVe = useDesignStore((s) => s.matNaVe);
  const setMatNaVe = useDesignStore((s) => s.setMatNaVe);
  const pushToast = useStore((s) => s.pushToast);

  const [listH, setListH] = useLayerListHeight();
  const [tim, setTim] = React.useState('');
  const [doiTen, setDoiTen] = React.useState<string | null>(null); // id layer hoặc `g:<id>`
  const [menu, setMenu] = React.useState<{ x: number; y: number; hang: HangCay } | null>(null);
  const [dangLam, setDangLam] = React.useState<'gop' | 'png' | null>(null);
  const [keo, setKeo] = React.useState<KeoPhien | null>(null);

  const hang = React.useMemo(() => dungHang(doc, tim), [doc, tim]);
  /* Id layer trong cây con của từng thư mục — MỘT lượt dựng cây cho mỗi doc, không phải một lượt cho
     mỗi hàng thư mục (bảng vẽ lại theo từng khung khi đang kéo layer trên ảnh). */
  const lopNhom = React.useMemo(() => lopTheoNhom(doc), [doc]);
  const thuong = React.useMemo(() => doc.layers.filter((l) => l.kind !== 'logo'), [doc]);
  const chon = React.useMemo(() => new Set(selectedIds), [selectedIds]);
  const chinh = thuong.find((l) => l.id === selectedId) ?? null;
  const dangChon = thuong.filter((l) => chon.has(l.id));

  /* ── KÉO-THẢ ─────────────────────────────────────────────────────────────────────────────── */
  const listRef = React.useRef<HTMLDivElement>(null);
  const keoRef = React.useRef<{ x0: number; y0: number; phien: KeoPhien; da: boolean } | null>(null);
  const vuaKeo = React.useRef(false);
  const song = React.useRef({ photoId, moveNodes });
  song.current = { photoId, moveNodes };

  const tinhDich = React.useCallback((y: number, cam: Set<string>): DichTha | null => {
    const list = listRef.current;
    if (!list) return null;
    const els = Array.from(list.querySelectorAll<HTMLElement>('[data-hang]'));
    if (!els.length) return null;
    let el = els[els.length - 1];
    let r = 1;
    for (const e of els) {
      const b = e.getBoundingClientRect();
      if (y < b.bottom) {
        el = e;
        r = Math.min(1, Math.max(0, (y - b.top) / Math.max(1, b.height)));
        break;
      }
    }
    const loai = el.dataset.loai as 'lop' | 'nhom';
    const id = el.dataset.id ?? '';
    if (cam.has(id)) return null;
    if (loai === 'nhom') {
      const mo = el.dataset.mo === '1';
      // Nửa dưới của thư mục ĐANG MỞ là ngay trên con đầu của nó — tức VÀO thư mục (như Photoshop).
      const viTri = r < 0.3 ? 'tren' : r > 0.7 && !mo ? 'duoi' : 'vao';
      return { loai, id, viTri };
    }
    return { loai, id, viTri: r < 0.5 ? 'tren' : 'duoi' };
  }, []);

  React.useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const k = keoRef.current;
      if (!k) return;
      if (!k.da) {
        if (Math.hypot(e.clientX - k.x0, e.clientY - k.y0) < 4) return;
        k.da = true;
      }
      const dich = tinhDich(e.clientY, k.phien.cam);
      const cu = k.phien.dich;
      if (!cu || !dich || cu.id !== dich.id || cu.viTri !== dich.viTri || !k.da) {
        k.phien = { ...k.phien, dich };
        setKeo(k.phien);
      }
    };
    const onUp = () => {
      const k = keoRef.current;
      keoRef.current = null;
      if (!k) return;
      setKeo(null);
      if (!k.da) return;
      vuaKeo.current = true; // cú click nổ ngay sau pointerup không được coi là cú chọn
      window.setTimeout(() => {
        vuaKeo.current = false;
      }, 0);
      if (k.phien.dich) song.current.moveNodes(song.current.photoId, k.phien.keo, k.phien.dich);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [tinhDich]);

  const batDauKeo = (e: React.PointerEvent, h: HangCay) => {
    if (e.button !== 0 || laNutTrongHang(e.target)) return;
    let phien: KeoPhien;
    if (h.t === 'nhom') {
      const ids = lopNhom.get(h.id) ?? [];
      phien = { keo: { lop: [], nhom: [h.id] }, cam: new Set([h.id, ...ids]), dich: null };
    } else {
      /* Cầm một hàng ĐANG nằm trong lựa chọn nhiều ⇒ kéo cả lựa chọn (Photoshop). */
      const ids = chon.has(h.layer.id) && selectedIds.length > 1 ? thuong.filter((l) => chon.has(l.id)).map((l) => l.id) : [h.layer.id];
      phien = { keo: { lop: ids, nhom: [] }, cam: new Set(ids), dich: null };
    }
    keoRef.current = { x0: e.clientX, y0: e.clientY, phien, da: false };
  };

  /* ── HÀNH ĐỘNG ───────────────────────────────────────────────────────────────────────────── */
  const lang = getLang();
  const tenMoi = () => t('Group {n}', { n: (doc.groups?.length ?? 0) + 1 });

  const gomThuMuc = () => {
    if (!dangChon.length) return;
    groupSelected(photoId, tenMoi());
  };

  /* NÚT «HOÀN TÁC» TRÊN TOAST (HM-KT-15): bước vừa làm còn là bước ĐANG ĐỨNG của ngăn xếp chung
     ⇒ đi đúng ⌘Z (không đẻ bước «khôi phục» thứ hai, ⇧⌘Z làm lại được). Đã có việc khác chen vào
     ⇒ trả doc về bản chụp như trước — việc ấy tự thành một bước, cũng lùi được. */
  const hoanTacToast = (buoc: object | null, truoc: typeof doc) => {
    const st = useStore.getState();
    if (buoc && st.history[st.historyIndex] === buoc) st.undo();
    else restoreDoc(photoId, truoc);
  };

  /* GỘP XUỐNG — toàn bộ hợp đồng (lý do từ chối · nung giữ hình · ghi qua /import TRƯỚC · một bước hoàn tác) ở
     `lopRieng.gopXuongLop`; bảng chỉ hiện kết quả. */
  const gopXuong = async (l: DesignLayer) => {
    const truoc = doc;
    setDangLam('gop');
    try {
      const kq = await gopXuongLop(photoId, l.id);
      pushToast('ok', translate(lang, 'Merged «{top}» into «{bottom}»', { top: kq.tren, bottom: kq.duoi }), {
        action: { label: 'Undo', onClick: () => hoanTacToast(kq.buoc, truoc) },
        detail: kq.raster ? translate(lang, 'The merged layer is one image now; it is kept with your work. Undo brings back the two editable layers.') : undefined,
      });
    } catch (e) {
      pushToast('error', e instanceof Error ? e.message : String(e));
    } finally {
      setDangLam(null);
    }
  };

  const xuatPng = async (h: HangCay) => {
    const ten = h.t === 'nhom' ? tenNhom(h.nhom, t) : h.layer.name;
    /* Thư mục: các layer có MẮT RIÊNG đang mở — mắt của thư mục (và của thư mục cha) không chặn việc
       xuất chính nó: người ta bấm «Xuất» trên đúng thư mục ấy. Một layer: xuất kể cả khi đang tắt mắt. */
    const ve = h.t === 'nhom' ? lopTrongNhom(doc, h.id).filter((l) => l.visible) : [{ ...h.layer, visible: true }];
    if (!ve.length) {
      pushToast('warn', translate(lang, 'Nothing visible in this folder to export.'));
      return;
    }
    setDangLam('png');
    try {
      const file = await xuatPngLop(photoId, ve, ten);
      pushToast('ok', translate(lang, 'Saved {file} — check your downloads folder.', { file }));
    } catch (e) {
      pushToast('error', e instanceof Error ? e.message : String(e));
    } finally {
      setDangLam(null);
    }
  };

  const xoaThuMuc = (gid: string, ten: string) => {
    const truoc = doc;
    deleteGroup(photoId, gid);
    const buoc = chotNgay();
    pushToast('ok', translate(lang, 'Deleted folder «{name}» and its layers', { name: ten }), {
      action: { label: 'Undo', onClick: () => hoanTacToast(buoc, truoc) },
    });
  };

  const xoaDangChon = () => {
    const di = dangChon.filter((l) => !khoaTatCa(doc, l));
    for (const l of di) removeLayer(photoId, l.id);
  };

  /** Ba khoá — bật/tắt trên MỌI layer đang chọn theo trạng thái của layer chính (Photoshop). */
  const datKhoa = (loai: 'lockPx' | 'lockPos' | 'locked') => {
    if (!chinh) return;
    const bat = !(chinh[loai] === true);
    for (const l of dangChon) updateLayer(photoId, l.id, { [loai]: bat } as Partial<DesignLayer>);
  };

  const datChoChon = (patch: Partial<DesignLayer>) => {
    for (const l of dangChon) if (!khoaTatCa(doc, l)) updateLayer(photoId, l.id, patch);
  };

  /* MỘT quyết định cho nút, menu và cửa store (R02): lý do không gộp được hiện thành chú thích của nút. */
  const lyDoGop = chinh ? lyDoKhongGop(doc, chinh.id) : null;
  const coTheGop = !!chinh && lyDoGop === null && dangChon.length === 1;
  const khoaChinh = chinh ? khoaTatCa(doc, chinh) : false;

  /* ── HÀNG ───────────────────────────────────────────────────────────────────────────────── */
  const vachTha = (vt: DichTha['viTri']) =>
    vt === 'vao' ? null : (
      <div className={cn('pointer-events-none absolute inset-x-1 h-0.5 rounded-full bg-brand', vt === 'tren' ? '-top-0.5' : '-bottom-0.5')}>
        <span className="absolute -left-1 top-1/2 size-2 -translate-y-1/2 rounded-full bg-brand" />
      </div>
    );

  const renderHang = (h: HangCay) => {
    const lui = { paddingLeft: h.sau * 12 };
    const dich = keo?.dich && keo.dich.id === (h.t === 'nhom' ? h.id : h.layer.id) ? keo.dich : null;
    if (h.t === 'nhom') {
      const g = h.nhom;
      const ids = lopNhom.get(g.id) ?? [];
      const tatCa = ids.length > 0 && ids.every((id) => chon.has(id));
      const dangCam = keo?.cam.has(g.id) ?? false;
      const an = g.visible === false;
      const ten = tenNhom(g, t);
      return (
        <div
          key={`g-${g.id}`}
          data-hang=""
          data-loai="nhom"
          data-id={g.id}
          data-mo={h.mo ? '1' : '0'}
          className={cn(
            'group relative flex min-h-control-md select-none items-center gap-1 rounded-control border px-1',
            tatCa ? 'border-brand/40 bg-brand-tint/60' : 'border-transparent bg-sunken/60 hover:bg-sunken',
            dich?.viTri === 'vao' && 'ring-1 ring-brand',
            dangCam && 'opacity-40',
          )}
          title={t('Drag to move the whole group')}
          onPointerDown={(e) => batDauKeo(e, h)}
          onContextMenu={(e) => {
            e.preventDefault();
            if (!tatCa) selectGroup(photoId, g.id);
            setMenu({ x: e.clientX, y: e.clientY, hang: h });
          }}
        >
          {dich ? vachTha(dich.viTri) : null}
          <IconButton
            aria-label={an ? t('Show the folder') : t('Hide the folder')}
            variant="ghost"
            size="sm"
            className={cn(h.anTheoCha && 'opacity-50')}
            onClick={() => setGroup(photoId, g.id, { visible: an })}
          >
            {an ? <EyeOff /> : <Eye />}
          </IconButton>
          <span className="flex min-w-0 flex-1 items-center gap-1" style={lui}>
            <IconButton
              aria-label={h.mo ? t('Fold the group') : t('Open the group')}
              variant="ghost"
              size="sm"
              onClick={() => toggleGroupCollapsed(photoId, g.id)}
            >
              {h.mo ? <ChevronDown /> : <ChevronRight />}
            </IconButton>
            {doiTen === `g:${g.id}` ? (
              <ODoiTen
                ten={ten}
                onXong={(v) => {
                  if (v && v !== ten) setGroup(photoId, g.id, { name: v });
                  setDoiTen(null);
                }}
              />
            ) : (
              <span
                role="button"
                tabIndex={0}
                aria-label={t('Select every layer in this group')}
                title={t('Double-click to rename')}
                className={cn('flex min-w-0 flex-1 cursor-default items-center gap-2 text-left', (an || h.anTheoCha) && 'text-ink-soft')}
                onClick={() => {
                  if (vuaKeo.current) return;
                  selectGroup(photoId, g.id);
                }}
                onDoubleClick={() => setDoiTen(`g:${g.id}`)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    selectGroup(photoId, g.id);
                  }
                }}
              >
                {h.mo ? <FolderOpen className="size-4 shrink-0 text-brand" /> : <Folder className="size-4 shrink-0 text-brand" />}
                <span className="truncate text-body-md">{ten}</span>
                <span className="shrink-0 text-caption text-ink-soft">{h.soLop}</span>
              </span>
            )}
          </span>
          <IconButton
            aria-label={g.locked ? t('Unlock the folder') : t('Lock the folder')}
            aria-pressed={g.locked === true}
            variant="ghost"
            size="sm"
            className={cn(!g.locked && 'opacity-0 group-hover:opacity-100 focus-visible:opacity-100')}
            onClick={() => setGroup(photoId, g.id, { locked: !g.locked })}
          >
            {g.locked ? <Lock /> : <LockOpen />}
          </IconButton>
        </div>
      );
    }
    const l = h.layer;
    const isPrimary = selectedId === l.id;
    const isSelected = chon.has(l.id);
    const clipped = l.clipped === true;
    /* Cờ clip BẬT mà nền là layer VẼ ⇒ không cắt được gì (nét không có phần tô để dựng mặt nạ —
       `dongBo.thuTuVe`). Nút KHÔNG sáng lên và title nói lý do — giữ nguyên luật của hàng cũ. */
    const clipDead = clipped && (lopDuoiThuong(doc, l.id)?.kind === 'paint');
    const dangCam = keo?.cam.has(l.id) ?? false;
    const khoaGi = l.locked ? 'tat' : l.lockPos ? 'viTri' : l.lockPx ? 'diem' : null;
    return (
      <div
        key={l.id}
        data-hang=""
        data-loai="lop"
        data-id={l.id}
        className={cn(
          'group relative flex min-h-control-md select-none items-center gap-1 rounded-control border px-1',
          isPrimary ? 'border-brand bg-brand-tint' : isSelected ? 'border-brand/40 bg-brand-tint/60' : 'border-transparent hover:bg-sunken/60',
          dangCam && 'opacity-40',
        )}
        onPointerDown={(e) => batDauKeo(e, h)}
        onContextMenu={(e) => {
          e.preventDefault();
          if (!isSelected) select(l.id);
          setMenu({ x: e.clientX, y: e.clientY, hang: h });
        }}
      >
        {dich ? vachTha(dich.viTri) : null}
        {isPrimary ? <div className="pointer-events-none absolute inset-y-1 left-0 w-0.5 rounded-full bg-brand" /> : null}
        <IconButton
          aria-label={l.visible ? t('Hide the layer') : t('Show the layer')}
          variant="ghost"
          size="sm"
          className={cn(h.anTheoCha && 'opacity-50')}
          onClick={() => updateLayer(photoId, l.id, { visible: !l.visible })}
        >
          {l.visible ? <Eye /> : <EyeOff />}
        </IconButton>
        <span className={cn('flex min-w-0 flex-1 items-center gap-2', clipped && 'pl-3')} style={lui}>
          {clipped ? <CornerLeftDown className="size-3 shrink-0 text-brand" /> : null}
          <span title={t('Drag to reorder layers')} className="shrink-0">
            <LayerThumb layer={l} />
          </span>
          {/* ẢNH MẪU MẶT NẠ (HM-RT-29) — như Photoshop: bấm = cầm cọ vẽ lên mặt nạ (viền brand khi đang
              vẽ), Shift-bấm = tắt/bật mặt nạ. */}
          {l.mask && nhanLopPro(l) ? (
            <button
              type="button"
              data-khong-keo=""
              aria-label={t('Layer mask of {name}', { name: l.name })}
              aria-pressed={matNaVe?.id === l.id}
              title={t('Click to paint on the mask · Shift-click turns the mask off/on')}
              className={cn(
                'flex size-6 shrink-0 items-center justify-center overflow-hidden rounded-nub border',
                matNaVe?.id === l.id ? 'border-brand ring-1 ring-brand' : 'border-hairline',
              )}
              onClick={(e) => {
                const mk = l.mask;
                if (!mk) return;
                if (e.shiftKey) {
                  updateLayer(photoId, l.id, { mask: { ...mk, on: !mk.on } });
                  return;
                }
                select(l.id);
                setMatNaVe(matNaVe?.id === l.id || !mk.on ? null : { id: l.id, an: true });
              }}
            >
              <MatNaThumb mask={l.mask} />
            </button>
          ) : null}
          {doiTen === l.id ? (
            <ODoiTen
              ten={l.name}
              onXong={(v) => {
                if (v && v !== l.name) updateLayer(photoId, l.id, { name: v });
                setDoiTen(null);
              }}
            />
          ) : (
            <span
              role="button"
              tabIndex={0}
              aria-label={t('Select layer {name} — Cmd or Shift-click adds it to the selection', { name: l.name })}
              title={t('Double-click to rename')}
              className={cn('min-w-0 flex-1 cursor-default truncate text-left text-body-md', (!l.visible || h.anTheoCha) && 'text-ink-soft')}
              onClick={(e) => {
                if (vuaKeo.current) return;
                if (e.metaKey || e.ctrlKey || e.shiftKey) toggleSelect(l.id);
                else select(l.id);
              }}
              onDoubleClick={() => {
                select(l.id);
                setDoiTen(l.id);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  select(l.id);
                }
              }}
            >
              {l.name}
            </span>
          )}
        </span>
        {coFx(l) ? (
          <button
            type="button"
            className="inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-nub px-0.5 text-label-xs-lc text-ink-soft hover:bg-sunken hover:text-ink"
            title={t('This layer has layer effects — click to open them')}
            aria-label={t('Open the layer effects of {name}', { name: l.name })}
            onClick={() => {
              select(l.id);
              moHieuUng();
            }}
          >
            fx
          </button>
        ) : null}
        {fillOf(l) < 1 ? (
          <span className="shrink-0 text-mono-sm text-ink-soft" title={t('Fill opacity')}>
            {Math.round(fillOf(l) * 100)}
          </span>
        ) : null}
        <IconButton
          aria-label={clipped ? t('Release the clipping mask') : t('Clip to the layer below')}
          title={
            clipDead
              ? t('A paint layer cannot be a clipping base (brush strokes have no fill) — move this layer above a shape, image or text layer')
              : clipped
                ? t('Release the clipping mask')
                : t('Clip to the layer below — this layer only shows inside the shape of the layer under it')
          }
          variant={clipped && !clipDead ? 'primary' : 'ghost'}
          size="sm"
          className={cn(!clipped && 'opacity-0 group-hover:opacity-100 focus-visible:opacity-100')}
          onClick={() => toggleClipped(photoId, l.id)}
        >
          <CornerLeftDown />
        </IconButton>
        <IconButton
          aria-label={khoaGi ? t('Unlock the layer') : t('Lock the layer')}
          title={khoaGi ? t('Unlock the layer') : t('Lock the layer (cannot be dragged on the photo)')}
          aria-pressed={khoaGi !== null}
          variant="ghost"
          size="sm"
          className={cn(!khoaGi && 'opacity-0 group-hover:opacity-100 focus-visible:opacity-100')}
          onClick={() =>
            updateLayer(photoId, l.id, khoaGi ? { locked: false, lockPos: false, lockPx: false } : { locked: true })
          }
        >
          {khoaGi === 'viTri' ? <Move /> : khoaGi === 'diem' ? <PaintbrushVertical /> : khoaGi ? <Lock /> : <LockOpen />}
        </IconButton>
      </div>
    );
  };

  /* ── MENU CHUỘT PHẢI ─────────────────────────────────────────────────────────────────────── */
  const dongMenu = React.useCallback(() => setMenu(null), []);
  const muc = (nhan: string, lam: () => void, opts: { tat?: boolean; phim?: string; nguyHiem?: boolean; goiY?: string } = {}) => (
    <ContextMenuItem
      key={nhan}
      disabled={opts.tat}
      title={opts.goiY}
      className={cn(opts.nguyHiem && 'text-danger hover:bg-danger-tint focus-visible:bg-danger-tint', opts.tat && 'opacity-50')}
      onSelect={() => {
        setMenu(null);
        lam();
      }}
    >
      <span className="min-w-0 flex-1 truncate">{t(nhan)}</span>
      {opts.phim ? <span className="shrink-0 text-mono-sm text-ink-soft">{opts.phim}</span> : null}
    </ContextMenuItem>
  );
  const vach = (k: string) => <div key={k} className="my-1 h-px bg-hairline" />;

  const noiDungMenu = (h: HangCay): React.ReactNode[] => {
    if (h.t === 'nhom') {
      const g = h.nhom;
      return [
        muc('Rename folder', () => setDoiTen(`g:${g.id}`)),
        muc('Select every layer in the folder', () => selectGroup(photoId, g.id)),
        muc('Duplicate folder', () => duplicateGroup(photoId, g.id, translate(lang, ' copy'))),
        muc('Export folder as PNG', () => void xuatPng(h), { tat: dangLam !== null }),
        vach('v1'),
        muc(g.visible === false ? 'Show the folder' : 'Hide the folder', () => setGroup(photoId, g.id, { visible: g.visible === false })),
        muc(g.locked ? 'Unlock the folder' : 'Lock the folder', () => setGroup(photoId, g.id, { locked: !g.locked })),
        vach('v2'),
        muc('Ungroup (the layers stay)', () => ungroup(photoId, g.id), { phim: '⌘⇧G' }),
        muc('Delete folder and its layers', () => xoaThuMuc(g.id, tenNhom(g, t)), { nguyHiem: true }),
      ];
    }
    const l = h.layer;
    const lyDo = lyDoKhongGop(doc, l.id);
    const gopDuoc = lyDo === null && dangChon.length <= 1;
    return [
      muc('Rename layer', () => setDoiTen(l.id)),
      muc('Duplicate layer', () => duplicateSelected(photoId), { phim: '⌘J' }),
      muc('Merge down', () => void gopXuong(l), { tat: !gopDuoc || dangLam !== null, goiY: lyDo ? t(lyDo) : undefined }),
      muc('Export layer as PNG', () => void xuatPng(h), { tat: dangLam !== null }),
      vach('v1'),
      muc('Group into a new folder', gomThuMuc, { phim: '⌘G' }),
      muc(l.clipped ? 'Release the clipping mask' : 'Clip to the layer below', () => toggleClipped(photoId, l.id)),
      /* MẶT NẠ LỚP (HM-RT-29) — đúng bốn việc của menu Layer Mask Photoshop. */
      ...(nhanLopPro(l)
        ? l.mask
          ? [
              muc('Paint on the layer mask', () => {
                select(l.id);
                if (l.mask && !l.mask.on) updateLayer(photoId, l.id, { mask: { ...l.mask, on: true } });
                setMatNaVe({ id: l.id, an: true });
              }),
              muc('Invert the layer mask', () => l.mask && updateLayer(photoId, l.id, { mask: { ...l.mask, dao: !l.mask.dao } })),
              muc(l.mask.on ? 'Turn the layer mask off' : 'Turn the layer mask on', () => l.mask && updateLayer(photoId, l.id, { mask: { ...l.mask, on: !l.mask.on } })),
              muc('Delete the layer mask', () => {
                if (matNaVe?.id === l.id) setMatNaVe(null);
                updateLayer(photoId, l.id, { mask: undefined });
              }),
            ]
          : [
              muc('Add a layer mask (reveal all)', () => updateLayer(photoId, l.id, { mask: makeMask('hien') })),
              muc('Add a layer mask (hide all)', () => updateLayer(photoId, l.id, { mask: makeMask('an') })),
              muc(
                'Add a layer mask from the other selected layers',
                () =>
                  void taoMatNaTuChon(photoId, l).then((ok) => {
                    if (!ok) pushToast('warn', translate(lang, 'The other selected layers do not cover this layer — no mask was made.'));
                  }),
                { tat: dangChon.length < 2 },
              ),
            ]
        : []),
      muc('Layer effects…', () => {
        select(l.id);
        moHieuUng();
      }),
      vach('v2'),
      muc(l.visible ? 'Hide the layer' : 'Show the layer', () => updateLayer(photoId, l.id, { visible: !l.visible })),
      muc(l.lockPx ? 'Unlock image pixels' : 'Lock image pixels', () => updateLayer(photoId, l.id, { lockPx: !l.lockPx })),
      muc(l.lockPos ? 'Unlock position' : 'Lock position', () => updateLayer(photoId, l.id, { lockPos: !l.lockPos })),
      muc(l.locked ? 'Unlock all' : 'Lock all', () => updateLayer(photoId, l.id, { locked: !l.locked }), { phim: '⌘/' }),
      vach('v3'),
      muc('Delete layer', () => removeLayer(photoId, l.id), { nguyHiem: true, phim: '⌫' }),
    ];
  };

  /* ── VẼ ─────────────────────────────────────────────────────────────────────────────────── */
  const coLop = thuong.length > 0;
  const blendChinh: BlendMode = chinh?.blend ?? 'normal';
  const dieuKhienTat = !chinh || khoaChinh;

  return (
    <div className="flex flex-col gap-2">
      {/* ── ĐẦU BẢNG kiểu Photoshop: tìm · hoà trộn + độ mờ · khoá + độ đặc ─────────────────── */}
      <div className="relative">
        <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-ink-soft" aria-hidden="true" />
        <Input
          size="sm"
          type="search"
          value={tim}
          placeholder={t('Find a layer')}
          aria-label={t('Find a layer')}
          className="pl-8"
          disabled={!coLop}
          onChange={(e) => setTim(e.target.value)}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Escape') setTim('');
          }}
        />
      </div>
      <TwoCol>
        <div className="min-w-0">
          <div className={cn('mb-1 truncate text-body-md text-ink-soft', dieuKhienTat && 'opacity-50')}>{t('Blend')}</div>
          <Select
            size="sm"
            aria-label={t('Blend mode')}
            value={blendChinh}
            disabled={dieuKhienTat}
            onChange={(e) => datChoChon({ blend: e.target.value as BlendMode })}
          >
            <BlendOptions />
          </Select>
        </div>
        <RulerRow
          label={t('Opacity')}
          value={Math.round((chinh?.opacity ?? 1) * 100)}
          min={0}
          max={100}
          origin={100}
          disabled={dieuKhienTat}
          format={(v) => `${v}%`}
          onChange={(v) => datChoChon({ opacity: v / 100 })}
        />
      </TwoCol>
      <TwoCol>
        <div className="min-w-0">
          <div className={cn('mb-1 truncate text-body-md text-ink-soft', !chinh && 'opacity-50')}>{t('Lock')}</div>
          <div className="flex items-center gap-1">
            <IconButton
              aria-label={t('Lock image pixels — no painting or content edits')}
              aria-pressed={chinh?.lockPx === true}
              variant={chinh?.lockPx ? 'primary' : 'ghost'}
              size="sm"
              disabled={!chinh}
              onClick={() => datKhoa('lockPx')}
            >
              <PaintbrushVertical />
            </IconButton>
            <IconButton
              aria-label={t('Lock position — no moving, rotating or resizing')}
              aria-pressed={chinh?.lockPos === true}
              variant={chinh?.lockPos ? 'primary' : 'ghost'}
              size="sm"
              disabled={!chinh}
              onClick={() => datKhoa('lockPos')}
            >
              <Move />
            </IconButton>
            <IconButton
              aria-label={t('Lock all')}
              aria-pressed={chinh?.locked === true}
              variant={chinh?.locked ? 'primary' : 'ghost'}
              size="sm"
              disabled={!chinh}
              onClick={() => datKhoa('locked')}
            >
              <Lock />
            </IconButton>
          </div>
        </div>
        <RulerRow
          label={t('Fill opacity')}
          value={Math.round((chinh ? fillOf(chinh) : 1) * 100)}
          min={0}
          max={100}
          origin={100}
          disabled={dieuKhienTat}
          format={(v) => `${v}%`}
          onChange={(v) => datChoChon({ fillOpacity: v / 100 })}
        />
      </TwoCol>

      {/* ── DANH SÁCH ─────────────────────────────────────────────────────────────────────── */}
      {coLop ? (
        <div>
          <div
            ref={listRef}
            role="list"
            aria-label={t('Layers')}
            className="flex flex-col gap-0.5 overflow-x-hidden overflow-y-auto pr-0.5"
            style={{ height: listH }}
          >
            {hang.length ? (
              hang.map(renderHang)
            ) : (
              <p className="px-2 py-2 text-caption text-ink-soft">{t('No layer matches «{q}».', { q: tim })}</p>
            )}
          </div>
          <ResizeGrip
            orientation="horizontal"
            label={t('Drag to resize the layer list')}
            title={t('Drag to resize the layer list — double-click to reset')}
            value={listH}
            min={LAYER_LIST_H_MIN}
            max={LAYER_LIST_H_MAX}
            className="mt-0.5"
            onDrag={(delta, h0) => setListH(h0 + delta)}
            onReset={() => setListH(LAYER_LIST_H_MAC_DINH)}
          />
        </div>
      ) : (
        <p className="text-caption text-ink-soft">{t('No layers yet — add text, an image, a shape or an emoji above.')}</p>
      )}

      {/* ── THANH DƯỚI kiểu Photoshop ─────────────────────────────────────────────────────── */}
      {coLop ? (
        <div className="flex items-center gap-0.5 rounded-control bg-sunken/60 px-1 py-0.5">
          <span className="min-w-0 flex-1 truncate px-1 text-caption text-ink-soft">
            {dangChon.length > 1
              ? t('{count} layers selected', { count: dangChon.length })
              : doc.groups?.length
                ? t('{count} group(s)', { count: doc.groups.length })
                : ''}
          </span>
          <IconButton
            aria-label={t('Group the selected layers')}
            title={t('Group the selected layers — they move together and can be folded away')}
            variant="ghost"
            size="sm"
            disabled={!dangChon.length}
            onClick={gomThuMuc}
          >
            <FolderPlus />
          </IconButton>
          <IconButton aria-label={t('Duplicate layer')} variant="ghost" size="sm" disabled={!dangChon.length} onClick={() => duplicateSelected(photoId)}>
            <CopyPlus />
          </IconButton>
          <IconButton
            aria-label={t('Merge down')}
            title={chinh && lyDoGop ? t(lyDoGop) : t('Merge down')}
            variant="ghost"
            size="sm"
            disabled={!coTheGop || dangLam !== null}
            onClick={() => chinh && void gopXuong(chinh)}
          >
            {dangLam === 'gop' ? <Loader2 className="animate-spin" /> : <Merge />}
          </IconButton>
          <IconButton
            aria-label={t('Export layer as PNG')}
            variant="ghost"
            size="sm"
            disabled={!chinh || dangLam !== null}
            onClick={() => chinh && void xuatPng({ t: 'lop', layer: chinh, sau: 0, anTheoCha: false })}
          >
            {dangLam === 'png' ? <Loader2 className="animate-spin" /> : <ImageDown />}
          </IconButton>
          <IconButton aria-label={t('Delete layer')} variant="ghost" size="sm" disabled={!dangChon.some((l) => !khoaTatCa(doc, l))} onClick={xoaDangChon}>
            <Trash2 />
          </IconButton>
        </div>
      ) : null}

      {menu ? (
        <ContextMenu x={menu.x} y={menu.y} label={t('Layer actions')} onDismiss={dongMenu} width={248}>
          {noiDungMenu(menu.hang)}
        </ContextMenu>
      ) : null}
    </div>
  );
}
