/**
 * STORE TAB DESIGN — ── CHÍNH THỨC (Đại ca duyệt 31/07/2026) ──
 *
 * Store zustand RIÊNG, tách khỏi `useStore`: giữ doc đang sống của từng ảnh + trạng thái phiên
 * (selection, clipboard, cọ, phương án). Tab đã được Đại ca CONFIRM sau 4 vòng feedback 31/07.
 *
 * DONE: the engine composites the design at photo EXPORT — see `lib/designRender.ts` +
 * `retouch/design.py`.
 *
 * SHARED UNDO (HM-KT-15). Every doc change is ONE step in `useStore`'s stack
 * (`HistoryEntry.design` — an immutable doc snapshot, by reference, no byte copy). This store has
 * NO stack of its own: the recorder `store/designGhiLichSu.ts` listens for doc changes in ONE
 * place. The four lifecycle paths (`setDoc`, `restoreDocs`, `dropDocs`, `clearAll`) and applying
 * history (`apTuLichSu`) go through `ngoaiLichSu` — they do not become steps.
 *
 * `docs` is keyed by `photoId` — the photo is the unit of design. Copy/paste + batch apply are
 * SNAPSHOTS: paste is a deep CLONE, and the photos are fully independent afterwards.
 */
import { create } from 'zustand';

import { applyStyle, BRAND_BLUE, clipBaseOf, layerBoxPx, layerCenter, migrateDoc, migrateLayer, nextLayerId, placeAt, sanitizeLayer, styleOf } from '../lib/design';
import type { BrushTip, DesignDoc, DesignGroup, DesignLayer, LayerStyle, PaintLayer, PaintStroke } from '../lib/design';
import {
  chuanHoa,
  dayCung,
  diChuyen,
  gomNhom,
  hienThat,
  khoaCung,
  khoaViTri,
  lopDuoi,
  lopTrongNhom,
  lyDoKhongGop,
  nhanBanNhom,
  nhich,
  raNhom,
  thayBangLopGop,
  xoaNhom,
  type DichTha,
  type KeoNut,
} from '../lib/designCay';
import { nhapNetMatNa } from '../lib/designLopPro';
import { chiaDeuKhoang } from '../lib/designBienDoi';

/**
 * BỘ CỌ — thiết lập của CÔNG CỤ, không phải của layer.
 *
 * Sống ở store chứ không trong Properties: cùng bộ cọ phải phục vụ mọi layer vẽ và mọi ảnh (đổi
 * ảnh xong cọ vẫn đúng cỡ vừa chỉnh), và `DesignOverlay` — ở nhánh cây khác hẳn panel — cần đọc
 * nó để vẽ vòng cọ theo con trỏ. Đây cũng là lý do `on` (đang ở chế độ vẽ hay không) nằm đây:
 * nút bật nằm trong panel, mặt vẽ nằm trên ảnh.
 */
export interface BrushSettings {
  on: boolean;
  mode: PaintStroke['mode'];
  tip: BrushTip;
  /** Bán kính, tỉ lệ CẠNH NGẮN khung — cùng đơn vị với `PaintStroke.r`. */
  r: number;
  color: string;
  opacity: number;
  soft: number;
}

/**
 * Mặc định = một cọ tròn MỀM: đó là cọ mà người ta với tay lấy đầu tiên khi vẽ lên ảnh (khoanh
 * vùng, tô sáng, che chi tiết); cọ mép cứng trên ảnh chụp trông như dán decal. Bán kính 1.6%
 * cạnh ngắn ≈ 14px trên khung preview 900px — cầm được ngay, không phải chỉnh trước khi vẽ.
 * Màu = xanh của logo, cùng mặc định với shape mới (vòng 4 · A.2).
 */
const DEFAULT_BRUSH: BrushSettings = {
  on: false,
  mode: 'paint',
  tip: 'round',
  r: 0.016,
  color: BRAND_BLUE,
  opacity: 1,
  soft: 0.6,
};

/*
 * HOÀN TÁC (HM-KT-15): hai ngăn xếp riêng cũ — nhật ký nét (trần 200) và dán style (trần
 * 100, «một cú dán nhiều layer = một bước») — đã nhập vào ngăn xếp chung của `useStore`. Luật của
 * chúng còn nguyên, chỉ đổi chỗ ở: một nét = một bước (nét chốt ở `pointerup`), một cú dán style
 * lên n layer = một bước (một lượt `set`), vẽ mới cắt nhánh làm lại. «Xoá hết nét» nay CŨNG hoàn
 * tác được (nhật ký nét cũ không lùi được n nét một lúc nên phải dọn sạch hai ngăn xếp).
 */

/**
 * ĐƯỜNG VÒNG ĐỜI — thay doc dưới chân người dùng nhưng KHÔNG phải một thao tác của họ: mở dự án /
 * collage (`setDoc`), khôi phục phiên (`restoreDocs`), gỡ ảnh (`dropDocs`), xoá hết (`clearAll`),
 * và chính lượt ⌘Z (`apTuLichSu`). Người ghi lịch sử đọc cờ này ĐỒNG BỘ trong lượt `set` (zustand
 * gọi subscriber ngay trong `set`), nên bọc đúng lời `set` là đủ.
 */
let ngoaiLichSu = 0;
function ngoai(fn: () => void): void {
  ngoaiLichSu += 1;
  try {
    fn();
  } finally {
    ngoaiLichSu -= 1;
  }
}
/** Lượt ghi đang chạy có phải đường vòng đời / áp lịch sử không — `store/designGhiLichSu.ts` đọc. */
export function dangNgoaiLichSu(): boolean {
  return ngoaiLichSu > 0;
}

/**
 * PHƯƠNG ÁN (HM-KT-15, bảng Lịch sử của Thiết kế — món «bảng lịch sử riêng» của khảo sát
 * Photoshop 31/07: «thử 5 phương án layout rồi quay lại bản đẹp hơn»). Một phương án là THAM
 * CHIẾU tới doc bất biến lúc chụp — không sao gì. Chỉ sống trong phiên (như Snapshot của
 * Photoshop); quay về một phương án là một bước hoàn tác bình thường.
 */
export interface PhuongAn {
  id: string;
  /** Số thứ tự trong ảnh (1, 2, 3…) — tên «Phương án n» dịch lúc vẽ, không ghi sẵn chữ. */
  so: number;
  doc: DesignDoc;
}
/** Tối đa mỗi ảnh — quá thì phương án CŨ nhất rơi (panel nói trước điều này ở title nút chụp). */
export const PHUONG_AN_TOI_DA = 10;

interface DesignState {
  /** Mỗi ảnh một doc. Ảnh chưa từng mở tab Design thì không có mục — coi như doc rỗng. */
  docs: Record<string, DesignDoc>;
  /**
   * Layer PRIMARY đang chọn — Properties hiển thị layer này. Bất biến với selectedIds:
   * selectedId ∈ selectedIds, hoặc cả hai đều rỗng.
   */
  selectedId: string | null;
  /**
   * Multi-select (distribute needs ≥3 layers). Order = click order; the primary is the element
   * touched LAST, matching Photoshop's "active layer" on Cmd-click. A single select (plain click)
   * goes through select(), so selectedIds returns to exactly 1 element.
   */
  selectedIds: string[];
  /** The master eye button: temporarily hides ALL design on the preview, losing no data. */
  showDesign: boolean;
  /** Clipboard for copying/pasting design between photos. */
  clipboard: DesignDoc | null;
  /**
   * Khổ px của KHUNG ảnh đang vẽ (drawW×drawH) — DesignOverlay ghi mỗi lần layout đổi.
   * Panel cần nó để làm toán trên cùng hệ toạ độ với overlay (align mép, lề logo) mà không
   * phải tự đo lại DOM. Chỉ TỈ LỆ của nó có nghĩa lâu dài: resize cửa sổ đổi px nhưng giữ
   * aspect, nên mọi kết quả quy về (anchor, dx, dy) chuẩn hoá đều bất biến theo resize.
   */
  frame: { w: number; h: number } | null;
  /**
   * Hộp THẬT (px khung) của nội dung đã render, đo bằng ResizeObserver trong overlay — chỉ
   * text/emoji cần (hộp hình học của chúng là hộp vuông ước lượng, ôm không sát chữ).
   */
  measured: Record<string, { w: number; h: number }>;
  /**
   * Layer ảnh đang ở chế độ FREE CROP (vòng 4 · D.22) — panel bật, overlay vẽ tay nắm cắt.
   * Sống ở store chứ không trong overlay vì hai component ở hai nhánh cây khác nhau cùng cần
   * nó: nút bật nằm trong Properties, tay nắm nằm trên ảnh.
   */
  cropLayerId: string | null;

  /* ── CÔNG CỤ VẼ (01/08/2026) ───────────────────────────────────────────────────────────── */
  /** Thiết lập cọ + công tắc chế độ vẽ — xem BrushSettings. */
  brush: BrushSettings;

  setBrush(patch: Partial<BrushSettings>): void;
  /** Chốt MỘT nét đã vẽ xong vào layer — một nét = một bước hoàn tác (ngăn xếp chung, HM-KT-15). */
  addStroke(photoId: string, layerId: string, stroke: PaintStroke): void;
  /** Xoá sạch nét của một layer vẽ — KHÔNG xoá layer. Một bước hoàn tác. */
  clearStrokes(photoId: string, layerId: string): void;

  /* ── MẶT NẠ LỚP (HM-RT-29) ───────────────────────────────────────────────────────────────── */
  /**
   * Cọ đang vẽ lên MẶT NẠ của layer nào (`id`) và đang ở chế độ «ẩn» (`an`, tô đen) hay «hiện».
   * Trạng thái CÔNG CỤ của phiên (như `brush`) — không vào doc, không thành bước hoàn tác. Chọn
   * layer khác là tắt (`select`); `CanvasSky` còn tự canh: mặt vẽ mặt nạ chỉ mọc khi `id` đúng là
   * layer đang chọn và mặt nạ của nó còn bật.
   */
  matNaVe: { id: string; an: boolean } | null;
  setMatNaVe(v: { id: string; an: boolean } | null): void;

  /* ── BIẾN ĐỔI TRÊN KHUNG (BIEN-DOI) ─────────────────────────────────────────────────── */
  /**
   * Layer nào đang ở chế độ biến đổi trên khung và chế độ nào: `nghieng` = bốn tay giữa mép kéo nghiêng
   * (Photoshop Skew), `phoiCanh` = bốn tay góc dời tự do (Perspective/Distort). Trạng thái CÔNG CỤ của
   * phiên (như `cropLayerId`, `matNaVe`) — không vào doc, không thành bước hoàn tác. Chọn layer khác là
   * thoát (`select`).
   */
  bienDoiVe: { id: string; cheDo: 'nghieng' | 'phoiCanh' } | null;
  setBienDoiVe(v: { id: string; cheDo: 'nghieng' | 'phoiCanh' } | null): void;
  /** Cỡ/độ mềm/độ đậm của cọ MẶT NẠ — tách khỏi cọ lớp vẽ (cọ vẽ đang là bút dạ quang 40 % thì mặt
      nạ vẫn phải ăn đậm), bán kính cùng đơn vị `PaintStroke.r` (theo cạnh ngắn khung). */
  coMatNa: { r: number; soft: number; opacity: number };
  setCoMatNa(patch: Partial<{ r: number; soft: number; opacity: number }>): void;
  /**
   * Chốt MỘT nét mặt nạ (đã ở hệ hộp layer, mode = ý định «ẩn»/«hiện») — một nét = một bước hoàn tác,
   * cùng luật `addStroke`. Mặt nạ đang đảo thì nét được lưu mode ngược (`nhapNetMatNa`).
   */
  themNetMatNa(photoId: string, layerId: string, stroke: PaintStroke): void;

  /** Chọn ĐƠN — reset multi-select về đúng một layer (hoặc rỗng). */
  select(id: string | null): void;
  /** Bật/tắt chế độ cắt tự do cho một layer ảnh (null = tắt). */
  setCropLayer(id: string | null): void;
  /** Thêm/bớt một layer khỏi multi-select (Cmd/Shift-click) — layer vừa đụng thành primary. */
  toggleSelect(id: string): void;
  toggleShowDesign(): void;
  setFrame(w: number, h: number): void;
  setMeasured(id: string, w: number, h: number): void;

  addLayer(photoId: string, layer: DesignLayer): void;
  updateLayer(photoId: string, id: string, patch: Partial<DesignLayer>): void;
  removeLayer(photoId: string, id: string): void;
  /**
   * Nhân bản MỌI layer đang chọn (⌘J/⌘D của F2) — bản sao chèn NGAY TRÊN bản gốc, đúng chỗ
   * từng px, và selection chuyển sang các bản sao để cú nudge/kéo tiếp theo cầm đúng bản mới.
   */
  duplicateSelected(photoId: string): void;
  /** Đổi chỗ trong z-order: dời layer `id` lên/xuống một bậc (`+1` = lên trên). */
  nudgeLayer(photoId: string, id: string, dir: 1 | -1): void;
  /** Sắp lại TOÀN BỘ z-order theo danh sách id (dưới→trên) — đường ghi của kéo-thả. */
  reorderLayers(photoId: string, orderedIds: string[]): void;
  /** Bật/tắt clipping mask của layer (cắt theo layer ngay dưới — LayerBase.clipped). */
  toggleClipped(photoId: string, id: string): void;
  /** Distribute layer CENTRES evenly along the horizontal/vertical axis — Photoshop's distribute button. */
  distribute(photoId: string, axis: 'h' | 'v', kieu?: 'tam' | 'khoang'): void;

  /* ── NHÓM LAYER (vòng 4 · A.4) — thư mục lồng nhau từ LAYER-PRO (`lib/designCay.ts`) ── */
  /**
   * Gom các layer đang chọn thành MỘT thư mục (⌘G). Thư mục mới nằm trong thư mục chung sâu nhất
   * của lựa chọn, ngay chỗ layer chọn trên cùng. `name` do panel đặt (đã dịch); thiếu ⇒ 'Group'.
   * Trả id thư mục mới (null nếu không có gì để gom).
   */
  groupSelected(photoId: string, name?: string): string | null;
  /** Rã thư mục nhưng GIỮ layer (⌘⇧G) — con của nó lên đúng chỗ, trong thư mục cha của nó. */
  ungroup(photoId: string, groupId: string): void;
  /** Mở/đóng hàng nhóm trong Layer Manager (không ảnh hưởng hình vẽ). */
  toggleGroupCollapsed(photoId: string, groupId: string): void;
  /** Chọn TOÀN BỘ layer trong cây con của thư mục — bấm hàng thư mục là cầm cả cụm. */
  selectGroup(photoId: string, groupId: string): void;
  /** Đổi tên / mắt / khoá / mở-đóng của MỘT thư mục. */
  setGroup(photoId: string, groupId: string, patch: Partial<Pick<DesignGroup, 'name' | 'visible' | 'locked' | 'collapsed'>>): void;
  /** Đường ghi của KÉO-THẢ trong bảng Layer (vào/ra thư mục, lên/xuống) — xem `designCay.diChuyen`. */
  moveNodes(photoId: string, keo: KeoNut, dich: DichTha): void;
  /** Lên ĐỈNH / xuống ĐÁY trong thư mục đang chứa layer (⌘⇧] · ⌘⇧[). */
  sendToEdge(photoId: string, id: string, dir: 1 | -1): void;
  /** Nhân bản cả thư mục (sao sâu, id mới) — bản sao chèn ngay trên, được chọn luôn. */
  duplicateGroup(photoId: string, groupId: string, suffix: string): void;
  /** Xoá thư mục CÙNG mọi layer bên trong. */
  deleteGroup(photoId: string, groupId: string): void;
  /**
   * GỘP XUỐNG — thay cặp (trên, dưới) bằng `merged` đứng đúng chỗ layer dưới. Bản gộp dựng ở
   * ngoài (vector cho hai layer vẽ, raster qua Fabric cho mọi loại khác — xem BangLayer); store
   * chỉ làm phép thay, nên phép thay ấy có MỘT chỗ viết.
   * CỬA MUTATION hỏi ĐÚNG câu của nút (`designCay.lyDoKhongGop`, R02): cặp không gộp giữ hình được, hay
   * `lowerId` không còn là lớp ngay dưới ⇒ KHÔNG đổi gì (không bước hoàn tác rỗng) — gọi bằng mã an toàn
   * như bấm nút. Đường UI (`lopRieng.gopXuongLop`) báo lý do trước khi tới đây.
   */
  mergeDown(photoId: string, upperId: string, lowerId: string, merged: DesignLayer): void;
  /**
   * Trả doc của MỘT ảnh về một bản chụp cũ (nút «Hoàn tác» trên toast của gộp xuống / xoá thư mục).
   * Không đi qua `migrateDoc` (bản chụp vốn là doc đã sống trong store); lựa chọn lọc về id còn.
   */
  restoreDoc(photoId: string, doc: DesignDoc): void;

  /**
   * ĐẶT TRỌN doc của một ảnh — cửa vào của FILE DỰ ÁN `.retouchdesign` (lib/projectFile.ts).
   * Đi qua `migrateDoc` như mọi dữ liệu ngoài; selection về rỗng vì các id trong doc mới chưa
   * chắc trùng thứ đang chọn — giữ selection cũ là Properties hiện một layer không tồn tại.
   */
  setDoc(photoId: string, doc: DesignDoc): void;

  /**
   * CỬA DUY NHẤT của ⌘Z/⇧⌘Z/bảng lịch sử vào doc (HM-KT-15) — `useStore.applyHistory` gọi với
   * các cặp (ảnh → doc) mà `designWalk` tính. `null` ⇒ gỡ mục doc (ảnh về «chưa có design»).
   * Giữ `collapsed` HIỆN TẠI của thư mục (mở/đóng hàng là trạng thái xem, không phải việc — ⌘Z
   * một cú kéo không được bật lại thư mục vừa đóng); lựa chọn lọc về id còn sống.
   */
  apTuLichSu(writes: ReadonlyMap<string, DesignDoc | null>): void;

  /* ── PHƯƠNG ÁN (HM-KT-15) — xem `PhuongAn` ─────────────────────────────────────────────── */
  phuongAn: Record<string, PhuongAn[]>;
  /** Chụp doc hiện tại thành một phương án (số kế tiếp). Doc rỗng thì không chụp. */
  chupPhuongAn(photoId: string): void;
  xoaPhuongAn(photoId: string, id: string): void;

  /* ── DỌN + KHÔI PHỤC (20/08) ───────────────────────────────────────────────────────────────
     Ba hàm dưới là đường ĐÓNG/MỞ VÒNG ĐỜI của store này. Trước 20/08 nó không có cái nào: gỡ
     ảnh khỏi thư viện xong, doc của chúng vẫn nằm nguyên trong RAM tới lúc tắt app — vừa là rò
     bộ nhớ (mỗi nét cọ là một mảng điểm), vừa là bug thật (dựng lại một ảnh cùng đường dẫn thì
     doc CŨ của nó bật lên như ma). */

  /**
   * Vứt doc + mọi ngăn xếp/số đo của một lô photoId — gọi từ `removePhoto`/`removeSelectedPhotos`.
   * Không nhận `undefined` cho id không tồn tại là chuyện thường: lô gỡ có cả ảnh chưa từng mở
   * tab Thiết kế.
   */
  dropDocs(photoIds: readonly string[]): void;
  /**
   * Về đúng trạng thái khởi tạo — đường của nút «Xoá hết» ở Filmstrip.
   *
   * GIỮ LẠI `brush` và `showDesign`: đó là thiết lập của CÔNG CỤ và của KHUNG NHÌN, không phải
   * của tài liệu (cùng lý lẽ docstring `BrushSettings`). Xoá hết ảnh xong mà cọ về mặc định là
   * bắt người ta chỉnh lại cỡ cọ vừa vặn xong — một cú dọn dẹp không được phép lấy đi thứ đó.
   */
  clearAll(): void;
  /**
   * Gắn lại doc + phương án (snapshot) từ file phiên. KHÔNG ĐÈ doc/phương án đang có: người dùng có
   * thể đã vẽ hoặc chụp phương án mới trong lúc chờ engine dậy, và việc mới thắng.
   */
  restoreDocs(docs: Record<string, DesignDoc>, phuongAn?: Record<string, PhuongAn[]>): void;

  copyDoc(photoId: string): void;
  pasteDoc(photoId: string): void;
  /** Áp SNAPSHOT doc hiện tại cho mọi ảnh trong danh sách — mỗi bản là clone độc lập. */
  applyToAll(photoId: string, allIds: string[]): void;

  /* ── COPY/PASTE STYLE (F4) + đường áp chung cho preset style (F5) ──────────────────────────
     Clipboard style TÁCH KHỎI `clipboard` (doc): hai thao tác khác hẳn nhau về hậu quả — dán
     doc THAY toàn bộ layer của ảnh, dán style chỉ đổi bề mặt các layer đang chọn. Chung một ô
     là chép style xong lỡ bấm «Dán thiết kế» mất sạch layer, hoặc ngược lại. */
  styleClipboard: LayerStyle | null;
  /** Chụp style của một layer vào clipboard style. */
  copyStyle(photoId: string, layerId: string): void;
  /** Dán clipboard style lên loạt layer — MỘT bước hoàn tác cho cả loạt. */
  pasteStyle(photoId: string, ids: readonly string[]): void;
  /** Đường áp chung: dán style + áp preset (F5) đi cùng một cửa, cùng một luật hoàn tác. */
  applyStyleTo(photoId: string, ids: readonly string[], style: LayerStyle): void;
}

const EMPTY: DesignDoc = { layers: [] };

/** Bốn trường VỊ TRÍ mà khoá vị trí (LAYER-PRO) giữ. `size` KHÔNG ở đây: với chữ/emoji nó là CỠ
    CHỮ — thuộc tính nội dung, Photoshop cũng cho đổi cỡ chữ trên layer khoá vị trí; tay nắm co giãn
    trên ảnh thì đã tắt ở `dongBo` (`hasControls`). */
/* BIEN-DOI: nghiêng + phối cảnh cũng là biến đổi hình học của hộp — «Lock Position» của Photoshop chặn
   cả Free Transform, nên khoá vị trí chặn chúng cùng cửa. */
const TRUONG_VI_TRI = ['anchor', 'dx', 'dy', 'rotation', 'skewX', 'skewY', 'phoiCanh'] as const;

/**
 * CỬA GHI của khoá vị trí — MỘT chỗ chặn cho mọi đường dời (kéo, kéo theo nhóm/nền cắt, mũi tên,
 * canh, chia đều, ô Xoay của Properties): layer `lockPos` thì bốn trường vị trí trong `patch` bị
 * bỏ. Các đường ấy đã tự lọc layer khoá từ trước; chốt ở đây để một đường MỚI quên lọc cũng không
 * dời được nó. Patch đang tự mở khoá (`lockPos: false`) thì cho qua nguyên.
 */
function locKhoaViTri(l: DesignLayer, patch: Partial<DesignLayer>): Partial<DesignLayer> {
  if (!l.lockPos || patch.lockPos === false) return patch;
  if (!TRUONG_VI_TRI.some((k) => k in patch)) return patch;
  const p: Record<string, unknown> = { ...patch };
  for (const k of TRUONG_VI_TRI) delete p[k];
  return p as Partial<DesignLayer>;
}

/** Clone sâu một doc — layer là object phẳng nên structuredClone là đủ và rẻ. */
function cloneDoc(doc: DesignDoc): DesignDoc {
  return structuredClone(doc);
}

/*
 * DỌN NHÓM (đổi ở LAYER-PRO): trước đây `pruneGroups` bỏ mọi nhóm còn < 2 thành viên TRỰC TIẾP.
 * Với thư mục lồng nhau luật ấy sai theo cấu trúc — một thư mục chỉ chứa một thư mục con có 0 thành
 * viên trực tiếp mà vẫn là thư mục thật. Nay luật là của Photoshop: thư mục chỉ mất khi CÂY CON
 * không còn layer nào (`designCay.chuanHoa` → `apCay`), thư mục một layer vẫn là thư mục.
 */

/** Doc có gì đổi thì ghi, không thì trả nguyên state — một nhịp render oan cũng là việc thừa. */
function ghiDoc(s: DesignState, photoId: string, next: DesignDoc): Partial<DesignState> | DesignState {
  return next === s.docs[photoId] ? s : { docs: { ...s.docs, [photoId]: next } };
}

export const useDesignStore = create<DesignState>((set, get) => ({
  docs: {},
  selectedId: null,
  selectedIds: [],
  showDesign: true,
  clipboard: null,
  frame: null,
  measured: {},
  cropLayerId: null,
  brush: DEFAULT_BRUSH,
  matNaVe: null,
  bienDoiVe: null,
  coMatNa: { r: 0.04, soft: 0.6, opacity: 1 },
  styleClipboard: null,
  phuongAn: {},

  /* Chọn layer khác là THOÁT chế độ cắt: tay nắm cắt của layer cũ mà còn nằm trên ảnh trong
     khi Properties đã hiện layer mới là một giao diện nói dối. */
  select: (id) =>
    set((s) => ({
      selectedId: id,
      selectedIds: id ? [id] : [],
      cropLayerId: null,
      // Rời layer là cất cọ mặt nạ (HM-RT-29) — cùng lẽ thoát chế độ cắt ngay trên.
      matNaVe: s.matNaVe && s.matNaVe.id === id ? s.matNaVe : null,
      // … và thoát chế độ biến đổi trên khung (BIEN-DOI) — tay nghiêng/tay góc của layer cũ không ở lại.
      bienDoiVe: s.bienDoiVe && s.bienDoiVe.id === id ? s.bienDoiVe : null,
    })),

  /* ── CÔNG CỤ VẼ ──────────────────────────────────────────────────────────────────────────
     Ba hàm dưới là TOÀN BỘ đường ghi của nét vẽ. Chúng không đi qua `updateLayer`: `updateLayer`
     nhận `Partial<DesignLayer>` nên gọi nó với `{strokes}` là hợp lệ về kiểu KỂ CẢ khi layer là
     text — một cái bẫy im lặng. Ở đây kiểm `kind === 'paint'` một lần, đúng cửa. */

  setBrush: (patch) =>
    set((s) => ({
      brush: { ...s.brush, ...patch },
      ...(patch.on === true ? { matNaVe: null } : null),
    })),

  addStroke: (photoId, layerId, stroke) =>
    set((s) => {
      const doc = s.docs[photoId];
      if (!doc) return s;
      const target = doc.layers.find((l) => l.id === layerId);
      if (!target || target.kind !== 'paint') return s;
      if (stroke.pts.length < 2) return s;
      const layers = doc.layers.map((l) =>
        l.id === layerId ? ({ ...l, strokes: [...(l as PaintLayer).strokes, stroke] } as DesignLayer) : l,
      );
      /* MỘT NÉT = MỘT BƯỚC: nét chốt ở `pointerup` (useNetVe) — người ghi lịch sử thấy doc đổi và
         đẩy một bước «Nét cọ»; vẽ mới cắt nhánh làm lại như mọi bước khác (HM-KT-15). */
      return { docs: { ...s.docs, [photoId]: { ...doc, layers } } };
    }),

  setMatNaVe: (v) =>
    set((s) => ({
      matNaVe: v,
      ...(v ? { brush: { ...s.brush, on: false } } : null),
    })),
  setBienDoiVe: (v) => set({ bienDoiVe: v, ...(v ? { cropLayerId: null } : null) }),
  setCoMatNa: (patch) => set((s) => ({ coMatNa: { ...s.coMatNa, ...patch } })),

  themNetMatNa: (photoId, layerId, stroke) =>
    set((s) => {
      const doc = s.docs[photoId];
      if (!doc || stroke.pts.length < 2) return s;
      const target = doc.layers.find((l) => l.id === layerId);
      if (!target || !target.mask) return s;
      const mask = target.mask;
      const layers = doc.layers.map((l) =>
        l.id === layerId ? ({ ...l, mask: { ...mask, net: [...mask.net, nhapNetMatNa(stroke, mask)] } } as DesignLayer) : l,
      );
      return { docs: { ...s.docs, [photoId]: { ...doc, layers } } };
    }),

  clearStrokes: (photoId, layerId) =>
    set((s) => {
      const doc = s.docs[photoId];
      if (!doc) return s;
      const target = doc.layers.find((l) => l.id === layerId);
      if (!target || target.kind !== 'paint' || !target.strokes.length) return s;
      /* Nay hoàn tác được (một bước «Xoá hết nét» giữ doc trước — mảng nét cũ dùng chung, không sao). */
      return {
        docs: {
          ...s.docs,
          [photoId]: {
            ...doc,
            layers: doc.layers.map((l) => (l.id === layerId ? ({ ...l, strokes: [] } as DesignLayer) : l)),
          },
        },
      };
    }),

  // Bật cắt tự do là thoát biến đổi trên khung (BIEN-DOI) — hai bộ tay cầm không cùng nằm trên một layer.
  setCropLayer: (id) => set({ cropLayerId: id, ...(id ? { bienDoiVe: null } : null) }),

  toggleSelect: (id) =>
    set((s) => {
      if (s.selectedIds.includes(id)) {
        const selectedIds = s.selectedIds.filter((x) => x !== id);
        // Bỏ chọn đúng primary thì primary chuyền cho layer chọn sớm nhất còn lại —
        // Properties không bao giờ hiện layer đã bỏ chọn.
        return {
          selectedIds,
          selectedId: s.selectedId === id ? (selectedIds[0] ?? null) : s.selectedId,
        };
      }
      return { selectedIds: [...s.selectedIds, id], selectedId: id };
    }),

  toggleShowDesign: () => set((s) => ({ showDesign: !s.showDesign })),

  setFrame: (w, h) =>
    set((s) => (s.frame && s.frame.w === w && s.frame.h === h ? s : { frame: { w, h } })),

  setMeasured: (id, w, h) =>
    set((s) => {
      /* Ngưỡng 0.5px: ResizeObserver bắn cả những rung dưới-pixel khi zoom/resize — ghi hết
         vào store là mỗi cú kéo chữ kéo theo một trận re-render panel vô nghĩa. */
      const m = s.measured[id];
      if (m && Math.abs(m.w - w) < 0.5 && Math.abs(m.h - h) < 0.5) return s;
      return { measured: { ...s.measured, [id]: { w, h } } };
    }),

  addLayer: (photoId, layer) =>
    set((s) => {
      const doc = s.docs[photoId] ?? EMPTY;
      // migrate ở cửa ngõ: factory mới thì trả nguyên tham chiếu (rẻ), còn caller nào
      // đó đưa layer đời cũ vào (paste chéo phiên, project file sau này) thì tự nâng cấp.
      const l = migrateLayer(layer);
      return {
        docs: { ...s.docs, [photoId]: { ...doc, layers: [...doc.layers, l] } },
        selectedId: l.id,
        selectedIds: [l.id],
      };
    }),

  updateLayer: (photoId, id, patch) =>
    set((s) => {
      const doc = s.docs[photoId];
      if (!doc) return s;
      return {
        docs: {
          ...s.docs,
          [photoId]: {
            ...doc,
            layers: doc.layers.map((l) =>
              // migrate trước khi merge: patch kiểu mới ({fx: …}) đè lên layer đời cũ mà
              // không migrate là ra object lai — nửa cũ nửa mới, lỗi khó lần.
              //
              // `sanitizeLayer` bọc NGOÀI phép trộn, không phải trong: `migrateLayer` đã dọn ký
              // tự XML cấm rồi, nhưng `patch` ĐÈ LÊN nó — và đây chính là cửa mỗi lần gõ/dán chữ.
              // Sự cố 02/08 lọt đúng qua khe đó: chữ dán từ Word (Shift+Enter = U+000B) vào store
              // sạch sẽ ở nhánh `addLayer`, rồi lần sửa tiếp theo mang nó quay lại, và cả lô ảnh
              // không xuất được file nào. Dọn sau khi trộn thì không còn khe.
              //
              // MỘT GÓC CÒN HỞ, ĐỪNG TƯỞNG LÀ ĐÃ KÍN: ô sửa chữ TẠI CHỖ trên ảnh là một
              // `contentEditable` KHÔNG kiểm soát (`DesignOverlay.tsx`), nên nó không nhận lại
              // giá trị đã dọn — chữ trong ô đó chỉ khớp store sau khi đóng rồi mở lại ô. Người
              // dùng có thể thấy con trỏ nhảy khác một nhịp ngay lúc dán, nhưng FILE XUẤT thì
              // luôn đúng vì store đã sạch. Sửa cho khít phải điều khiển hẳn ô đó — việc khác,
              // không gánh vào đợt này.
              l.id === id ? sanitizeLayer({ ...migrateLayer(l), ...locKhoaViTri(l, patch) } as DesignLayer) : l,
            ),
          },
        },
      };
    }),

  removeLayer: (photoId, id) =>
    set((s) => {
      const doc = s.docs[photoId];
      if (!doc) return s;
      // `measured` dọn theo layer — id không bao giờ tái dùng nên sót cũng không sai,
      // nhưng để rác tích theo phiên là để một Map lớn dần vô hạn.
      const { [id]: _gone, ...measured } = s.measured;
      const selectedIds = s.selectedIds.filter((x) => x !== id);
      const kept = doc.layers.filter((l) => l.id !== id);
      /* Thư mục rỗng cây con thì tan (`chuanHoa`); layer sót lại được GỠ NHÃN theo, không thì nó
         mang một groupId trỏ vào cái nhóm vừa biến mất và Layer Manager gom nó vào hư không. */
      const next = chuanHoa({ ...doc, layers: kept });
      return {
        docs: { ...s.docs, [photoId]: next },
        selectedId: s.selectedId === id ? (selectedIds[0] ?? null) : s.selectedId,
        selectedIds,
        measured,
      };
    }),

  duplicateSelected: (photoId) =>
    set((s) => {
      const doc = s.docs[photoId];
      if (!doc) return s;
      const chosen = new Set(s.selectedIds);
      if (!chosen.size) return s;
      /* Kiểu ⌘J của Photoshop: bản sao ĐÈ ĐÚNG CHỖ bản gốc (không lệch px nào — nhịp quen là
         nhân bản rồi đổi chữ/màu cho cái badge thứ hai), chèn ngay trên gốc trong z-order.
         Giữ nguyên `groupId` và vị trí chèn liền kề nên hai bất biến của doc còn nguyên:
         thành viên nhóm liền kề, logo vẫn dồn cuối mảng. */
      const layers: DesignLayer[] = [];
      const copyIds: string[] = [];
      const measured = { ...s.measured };
      let primaryCopy: string | null = null;
      for (const l of doc.layers) {
        layers.push(l);
        if (!chosen.has(l.id)) continue;
        const copy = structuredClone(l);
        copy.id = nextLayerId();
        layers.push(copy);
        copyIds.push(copy.id);
        /* Mồi số đo DOM của bản gốc cho bản sao: text/emoji chưa qua ResizeObserver mà đã có
           hộp đúng — khung chọn không nháy sai cỡ trong một nhịp render. */
        if (measured[l.id]) measured[copy.id] = measured[l.id];
        if (l.id === s.selectedId) primaryCopy = copy.id;
      }
      if (!copyIds.length) return s;
      return {
        docs: { ...s.docs, [photoId]: { ...doc, layers } },
        selectedIds: copyIds,
        selectedId: primaryCopy ?? copyIds[copyIds.length - 1],
        measured,
      };
    }),

  nudgeLayer: (photoId, id, dir) =>
    set((s) => {
      const doc = s.docs[photoId];
      if (!doc) return s;
      /* NHÍCH TRÊN CÂY (LAYER-PRO) thay cho hoán vị phẳng: bản cũ đổi chỗ với hàng xóm
         phẳng, nên nhích thành viên ở MÉP một nhóm là CHẺ ĐÔI khối nhóm (gate layerpro giữ bản sao
         hành vi cũ làm đối chứng đỏ). Nay: hàng xóm là thư mục thì chui vào, ở mép thư mục thì ra
         ngoài — như ⌘] ⌘[ của Photoshop. Logo đứng ngoài cây nên vẫn «không làm gì» như cũ. */
      return ghiDoc(s, photoId, nhich(doc, id, dir));
    }),

  sendToEdge: (photoId, id, dir) =>
    set((s) => {
      const doc = s.docs[photoId];
      if (!doc) return s;
      return ghiDoc(s, photoId, dayCung(doc, id, dir));
    }),

  reorderLayers: (photoId, orderedIds) =>
    set((s) => {
      const doc = s.docs[photoId];
      if (!doc) return s;
      const byId = new Map(doc.layers.map((l) => [l.id, l]));
      const layers = orderedIds
        .map((id) => byId.get(id))
        .filter((l): l is DesignLayer => l !== undefined);
      // Danh sách phải là HOÁN VỊ đúng của doc — thiếu/thừa id nào thì thà giữ nguyên còn hơn
      // lặng lẽ làm rơi một layer của người dùng.
      if (layers.length !== doc.layers.length) return s;
      return { docs: { ...s.docs, [photoId]: { ...doc, layers } } };
    }),

  toggleClipped: (photoId, id) =>
    set((s) => {
      const doc = s.docs[photoId];
      if (!doc) return s;
      /* Layer ĐÁY vẫn được bật cờ (overlay sẽ bỏ qua vì dưới nó không có gì) — Photoshop
         cũng giữ hành vi này: kéo z-order đổi chỗ là mask hiệu lực ngay, khỏi bật lại. */
      return {
        docs: {
          ...s.docs,
          [photoId]: {
            ...doc,
            layers: doc.layers.map((l) => (l.id === id ? { ...l, clipped: !l.clipped } : l)),
          },
        },
      };
    }),

  distribute: (photoId, axis, kieu = 'tam') =>
    set((s) => {
      const doc = s.docs[photoId];
      const frame = s.frame;
      if (!doc || !frame) return s;
      /* Photoshop's distribute needs ≥3 objects: with ≥3 SELECTED layers use the selection;
         with fewer, fall back to EVERY visible layer (which also matches real use: the button
         works before any multi-select).
         Left out: locked layers (a lock promises "nobody moves this"), hidden layers, and the
         watermark logo (it is a GRID over the whole frame — moving its centre only skews the grid).
         PAINT layers are left out too: they are pinned to the frame (see PaintLayer in design.ts),
         so moving their `dx/dy` changes no pixel on screen — a button that does nothing visible. */
      /* `hienThat`/`khoaViTri` (LAYER-PRO): thư mục tắt mắt/khoá và khoá VỊ TRÍ cũng đứng ngoài. */
      const eligible = (l: DesignLayer) =>
        hienThat(doc, l) && !khoaViTri(doc, l) && !(l.kind === 'logo' && l.watermark) && l.kind !== 'paint';
      const chosen = doc.layers.filter((l) => s.selectedIds.includes(l.id) && eligible(l));
      const pool = chosen.length >= 3 ? chosen : doc.layers.filter(eligible);
      if (pool.length < 3) return s;

      const { w, h } = frame;
      /* BIEN-DOI — CHIA ĐỀU KHOẢNG TRỐNG (Photoshop Distribute Spacing): hộp THẬT (chữ/emoji = hộp đo, cùng
         nguồn với nút Canh), khe giữa hai hộp liền nhau bằng nhau, hai hộp ngoài cùng đứng yên. Layer bị cắt
         theo một nền vừa dời thì đi theo đúng véc-tơ ấy (cùng luật nút Canh — không trượt khỏi mặt nạ). */
      if (kieu === 'khoang') {
        const hop = pool.map((l) => {
          const geo = layerBoxPx(l, w, h);
          const m = l.kind === 'text' || l.kind === 'emoji' ? s.measured[l.id] : undefined;
          const c = layerCenter(l, w, h);
          return { id: l.id, cx: c.cx, cy: c.cy, w: m?.w ?? geo.w, h: m?.h ?? geo.h };
        });
        const moi = chiaDeuKhoang(hop, axis);
        if (moi.size === 0) return s;
        const patch = new Map<string, ReturnType<typeof placeAt>>();
        const trongPool = new Set(pool.map((l) => l.id));
        for (const b of hop) {
          const d = moi.get(b.id);
          if (!d) continue;
          patch.set(b.id, placeAt(d.x, d.y, w, h));
          for (const con of doc.layers) {
            if (!con.clipped || trongPool.has(con.id) || con.kind === 'paint' || khoaCung(doc, con)) continue;
            if (clipBaseOf(doc.layers, con.id)?.id !== b.id) continue;
            const cc = layerCenter(con, w, h);
            patch.set(con.id, placeAt(cc.cx + d.x - b.cx, cc.cy + d.y - b.cy, w, h));
          }
        }
        return {
          docs: {
            ...s.docs,
            [photoId]: { ...doc, layers: doc.layers.map((l) => (patch.has(l.id) ? { ...l, ...patch.get(l.id)! } : l)) },
          },
        };
      }
      const items = pool
        .map((l) => ({ id: l.id, ...layerCenter(l, w, h) }))
        .sort((a, b) => (axis === 'h' ? a.cx - b.cx : a.cy - b.cy));
      const lo = axis === 'h' ? items[0].cx : items[0].cy;
      const hi = axis === 'h' ? items[items.length - 1].cx : items[items.length - 1].cy;
      const step = (hi - lo) / (items.length - 1);

      /* Hai layer NGOÀI CÙNG đứng yên, các layer giữa chia đều TÂM trong khoảng đó — đúng
         nút "distribute centers" của Photoshop. placeAt quy về (anchor, dx, dy) chuẩn hoá
         nên kết quả sống sót qua đổi crop như mọi vị trí khác. */
      const moved = new Map<string, ReturnType<typeof placeAt>>();
      items.forEach((it, i) => {
        if (i === 0 || i === items.length - 1) return;
        const cx = axis === 'h' ? lo + step * i : it.cx;
        const cy = axis === 'v' ? lo + step * i : it.cy;
        moved.set(it.id, placeAt(cx, cy, w, h));
      });
      if (moved.size === 0) return s;
      return {
        docs: {
          ...s.docs,
          [photoId]: {
            ...doc,
            layers: doc.layers.map((l) => (moved.has(l.id) ? { ...l, ...moved.get(l.id)! } : l)),
          },
        },
      };
    }),

  /* ── NHÓM LAYER (vòng 4 · A.4) ─────────────────────────────────────────────────────────────
     Nhóm chỉ là NHÃN `groupId` trên layer + một mục {id, name, collapsed} trong doc. Ba việc
     duy nhất store phải giữ đúng:
       1. thành viên nằm LIỀN KỀ trong z-order (dồn lại lúc gom) — nhóm mới vẽ thành một khối
          và Layer Manager gom hàng được bằng một lượt duyệt;
       2. nhóm rỗng thì biến mất (xoá layer cuối cùng của nhóm không được để lại hàng nhóm ma);
       3. xoá nhóm là GỠ NHÃN, không đụng layer (nguyên văn Đại ca: "xoá nhóm giữ layer"). */

  groupSelected: (photoId, name) => {
    const s = get();
    const doc = s.docs[photoId];
    if (!doc) return null;
    /* Logo đứng ngoài cây (khu Brand Logo riêng, luôn vẽ trên cùng) — `gomNhom` tự bỏ qua nó.
       Thư mục mới đặt tại chỗ layer chọn trên cùng: z-order là thứ Boss đã xếp bằng tay. */
    const r = gomNhom(doc, s.selectedIds, name?.trim() || 'Group');
    if (!r) return null;
    set({ docs: { ...s.docs, [photoId]: r.doc } });
    return r.gid;
  },

  ungroup: (photoId, groupId) =>
    set((s) => {
      const doc = s.docs[photoId];
      if (!doc) return s;
      return ghiDoc(s, photoId, raNhom(doc, groupId));
    }),

  toggleGroupCollapsed: (photoId, groupId) =>
    set((s) => {
      const doc = s.docs[photoId];
      if (!doc) return s;
      return {
        docs: {
          ...s.docs,
          [photoId]: {
            ...doc,
            groups: (doc.groups ?? []).map((g) => (g.id === groupId ? { ...g, collapsed: !g.collapsed } : g)),
          },
        },
      };
    }),

  selectGroup: (photoId, groupId) =>
    set((s) => {
      const doc = s.docs[photoId];
      if (!doc) return s;
      const ids = lopTrongNhom(doc, groupId).map((l) => l.id);
      if (!ids.length) return s;
      // Primary = thành viên TRÊN CÙNG: Properties hiện layer mắt nhìn thấy trước nhất.
      return { selectedIds: ids, selectedId: ids[ids.length - 1], cropLayerId: null };
    }),

  setGroup: (photoId, groupId, patch) =>
    set((s) => {
      const doc = s.docs[photoId];
      if (!doc || !doc.groups?.some((g) => g.id === groupId)) return s;
      const clean = { ...patch };
      if (clean.name !== undefined) {
        const v = clean.name.trim();
        if (v) clean.name = v;
        else delete clean.name; // tên rỗng giữ tên cũ — một thư mục không tên là một hàng vô dụng
      }
      return {
        docs: {
          ...s.docs,
          [photoId]: { ...doc, groups: doc.groups.map((g) => (g.id === groupId ? { ...g, ...clean } : g)) },
        },
      };
    }),

  moveNodes: (photoId, keo, dich) =>
    set((s) => {
      const doc = s.docs[photoId];
      if (!doc) return s;
      return ghiDoc(s, photoId, diChuyen(doc, keo, dich));
    }),

  duplicateGroup: (photoId, groupId, suffix) =>
    set((s) => {
      const doc = s.docs[photoId];
      if (!doc) return s;
      const r = nhanBanNhom(doc, groupId, suffix);
      if (!r) return s;
      // Mồi số đo DOM cho bản sao (cùng lẽ `duplicateSelected`) — khung chọn không nháy sai cỡ.
      const measured = { ...s.measured };
      for (const [cu, moi] of r.idMoi) if (measured[cu]) measured[moi] = measured[cu];
      const ids = lopTrongNhom(r.doc, r.gid).map((l) => l.id);
      return {
        docs: { ...s.docs, [photoId]: r.doc },
        measured,
        selectedIds: ids,
        selectedId: ids[ids.length - 1] ?? null,
        cropLayerId: null,
      };
    }),

  deleteGroup: (photoId, groupId) =>
    set((s) => {
      const doc = s.docs[photoId];
      if (!doc) return s;
      const r = xoaNhom(doc, groupId);
      if (r.doc === doc) return s;
      const di = new Set(r.daXoa);
      const measured = { ...s.measured };
      for (const id of di) delete measured[id];
      const selectedIds = s.selectedIds.filter((x) => !di.has(x));
      return {
        docs: { ...s.docs, [photoId]: r.doc },
        measured,
        selectedIds,
        selectedId: s.selectedId && di.has(s.selectedId) ? (selectedIds[selectedIds.length - 1] ?? null) : s.selectedId,
        cropLayerId: s.cropLayerId && di.has(s.cropLayerId) ? null : s.cropLayerId,
      };
    }),

  mergeDown: (photoId, upperId, lowerId, merged) =>
    set((s) => {
      const doc = s.docs[photoId];
      if (!doc || lyDoKhongGop(doc, upperId) !== null || lopDuoi(doc, upperId)?.id !== lowerId) return s;
      const next = thayBangLopGop(doc, upperId, lowerId, migrateLayer(merged));
      if (next === doc) return s;
      const { [upperId]: _di, ...measured } = s.measured;
      if (merged.id !== lowerId) delete measured[lowerId];
      return {
        docs: { ...s.docs, [photoId]: next },
        measured,
        selectedId: merged.id,
        selectedIds: [merged.id],
        cropLayerId: null,
      };
    }),

  restoreDoc: (photoId, doc) =>
    set((s) => {
      const ids = new Set(doc.layers.map((l) => l.id));
      const selectedIds = s.selectedIds.filter((x) => ids.has(x));
      return {
        docs: { ...s.docs, [photoId]: doc },
        selectedIds,
        selectedId: s.selectedId && ids.has(s.selectedId) ? s.selectedId : (selectedIds[selectedIds.length - 1] ?? null),
      };
    }),

  /* Đường VÒNG ĐỜI (mở dự án / canvas / collage): không thành bước hoàn tác — ⌘Z ngay sau khi mở
     một file dự án mà xoá sạch canvas là một nút phá huỷ đội lốt Undo. Phương án của ảnh này về
     rỗng: chúng chụp doc CŨ đã bị thay. */
  setDoc: (photoId, doc) =>
    ngoai(() =>
      set((s) => ({
        docs: { ...s.docs, [photoId]: migrateDoc(doc) },
        selectedId: null,
        selectedIds: [],
        cropLayerId: null,
        phuongAn: { ...s.phuongAn, [photoId]: [] },
      })),
    ),

  apTuLichSu: (writes) =>
    ngoai(() =>
      set((s) => {
        if (!writes.size) return s;
        const docs = { ...s.docs };
        for (const [photoId, next] of writes) {
          if (!next) {
            delete docs[photoId];
            continue;
          }
          /* Giữ mở/đóng HIỆN TẠI của thư mục cùng id — `designBang` vốn coi `collapsed` là trạng
             thái xem, nên không bước nào mang nó; áp nguyên doc cũ là bật lại hàng vừa đóng. */
          const cu = docs[photoId]?.groups;
          if (cu?.length && next.groups?.length) {
            const gap = new Map(cu.map((g) => [g.id, g.collapsed]));
            const groups = next.groups.map((g) =>
              gap.has(g.id) && gap.get(g.id) !== g.collapsed ? { ...g, collapsed: gap.get(g.id)! } : g,
            );
            docs[photoId] = groups.some((g, i) => g !== next.groups![i]) ? { ...next, groups } : next;
          } else docs[photoId] = next;
        }
        const song = new Set<string>();
        for (const photoId of writes.keys()) for (const l of docs[photoId]?.layers ?? []) song.add(l.id);
        const dung = (id: string): boolean => {
          if (song.has(id)) return true;
          // Layer của ảnh KHÔNG bị ghi lượt này thì vẫn còn nguyên.
          for (const [photoId, d] of Object.entries(docs)) {
            if (!writes.has(photoId) && d.layers.some((l) => l.id === id)) return true;
          }
          return false;
        };
        const selectedIds = s.selectedIds.filter(dung);
        return {
          docs,
          selectedIds,
          selectedId: s.selectedId && dung(s.selectedId) ? s.selectedId : (selectedIds[selectedIds.length - 1] ?? null),
          cropLayerId: s.cropLayerId && dung(s.cropLayerId) ? s.cropLayerId : null,
        };
      }),
    ),

  chupPhuongAn: (photoId) =>
    set((s) => {
      const doc = s.docs[photoId];
      if (!doc || !doc.layers.length) return s;
      const ds = s.phuongAn[photoId] ?? [];
      const so = (ds[ds.length - 1]?.so ?? 0) + 1;
      const moi: PhuongAn = { id: `pa-${photoId}-${so}`, so, doc };
      return { phuongAn: { ...s.phuongAn, [photoId]: [...ds, moi].slice(-PHUONG_AN_TOI_DA) } };
    }),

  xoaPhuongAn: (photoId, id) =>
    set((s) => {
      const ds = s.phuongAn[photoId];
      if (!ds?.some((p) => p.id === id)) return s;
      return { phuongAn: { ...s.phuongAn, [photoId]: ds.filter((p) => p.id !== id) } };
    }),

  dropDocs: (photoIds) =>
    ngoai(() => set((s) => {
      const doomed = new Set(photoIds);
      if (!doomed.size) return s;
      const docs = { ...s.docs };
      const phuongAn = { ...s.phuongAn };
      /* `measured` khoá theo LAYER chứ không theo ảnh, nên phải gom id layer của những doc sắp
         mất rồi mới dọn — bỏ qua bước này là để lại một Map lớn dần theo từng lô ảnh đã gỡ. */
      const measured = { ...s.measured };
      let hit = false;
      for (const id of doomed) {
        if (!(id in docs)) continue;
        hit = true;
        for (const l of docs[id].layers) delete measured[l.id];
        delete docs[id];
        delete phuongAn[id];
      }
      if (!hit) return s;
      /* Selection trỏ vào layer của doc vừa mất là Properties hiện một layer không tồn tại —
         cùng lý do `setDoc` xoá selection. Chỉ cần kiểm bằng `measured`? Không: layer có thể
         chưa từng được đo. Rẻ và chắc hơn là về rỗng khi có bất kỳ doc nào rơi. */
      return { docs, phuongAn, measured, selectedId: null, selectedIds: [], cropLayerId: null };
    })),

  clearAll: () =>
    ngoai(() =>
      set({
        docs: {},
        selectedId: null,
        selectedIds: [],
        clipboard: null,
        frame: null,
        measured: {},
        cropLayerId: null,
        styleClipboard: null,
        phuongAn: {},
        // `brush` và `showDesign` CỐ Ý vắng mặt — xem docstring khai báo.
      }),
    ),

  restoreDocs: (docs, phuongAn) =>
    ngoai(() => set((s) => {
      const merged = { ...s.docs };
      let hitDocs = false;
      for (const [photoId, doc] of Object.entries(docs)) {
        if (merged[photoId] && merged[photoId].layers.length > 0) continue; // việc mới thắng
        if (!doc.layers.length) continue;
        merged[photoId] = migrateDoc(doc);
        hitDocs = true;
      }
      const mergedPa = { ...s.phuongAn };
      let hitPa = false;
      if (phuongAn) {
        for (const [photoId, ds] of Object.entries(phuongAn)) {
          if (mergedPa[photoId]?.length) continue; // phương án mới trong phiên thắng
          const sach = ds
            .filter((pa) => pa.doc.layers.length > 0)
            .map((pa) => ({ ...pa, doc: migrateDoc(pa.doc) }))
            .slice(-PHUONG_AN_TOI_DA);
          if (!sach.length) continue;
          mergedPa[photoId] = sach;
          hitPa = true;
        }
      }
      if (!hitDocs && !hitPa) return s;
      return {
        ...(hitDocs ? { docs: merged } : {}),
        ...(hitPa ? { phuongAn: mergedPa } : {}),
      };
    })),

  copyDoc: (photoId) => {
    const doc = get().docs[photoId];
    // migrateDoc trước khi vào clipboard: clipboard là chỗ layer đời cũ SỐNG DAI nhất
    // (copy trước đợt nâng model, paste sau) — chặn ở đây là paste luôn sạch.
    if (doc && doc.layers.length) set({ clipboard: cloneDoc(migrateDoc(doc)) });
  },

  pasteDoc: (photoId) => {
    const clip = get().clipboard;
    if (clip) set((s) => ({ docs: { ...s.docs, [photoId]: migrateDoc(cloneDoc(clip)) } }));
  },

  applyToAll: (photoId, allIds) => {
    const doc = get().docs[photoId];
    if (!doc || !doc.layers.length) return;
    const src = migrateDoc(doc);
    set((s) => {
      const docs = { ...s.docs };
      for (const id of allIds) {
        if (id !== photoId) docs[id] = cloneDoc(src);
      }
      return { docs };
    });
  },

  /* ── COPY/PASTE STYLE (F4) ─────────────────────────────────────────────────────────────────
     `styleOf`/`applyStyle` (lib/design.ts) là nơi DUY NHẤT biết style gồm gì — store chỉ lo
     đúng một việc của nó: đi qua `migrateLayer` ở cửa (layer đời cũ chưa có fx vẫn chép/dán
     được). Hoàn tác nay là của ngăn xếp chung (HM-KT-15). */

  copyStyle: (photoId, layerId) => {
    const doc = get().docs[photoId];
    const layer = doc?.layers.find((l) => l.id === layerId);
    if (layer) set({ styleClipboard: styleOf(migrateLayer(layer)) });
  },

  pasteStyle: (photoId, ids) => {
    const clip = get().styleClipboard;
    if (clip) get().applyStyleTo(photoId, ids, clip);
  },

  applyStyleTo: (photoId, ids, style) =>
    set((s) => {
      const doc = s.docs[photoId];
      if (!doc) return s;
      const want = new Set(ids);
      /* MỘT lượt `set` cho cả loạt ⇒ MỘT bước hoàn tác (người ghi lịch sử chốt theo lượt): cú bấm
         «Dán style» lên n layer lùi về trong một nhịp, đúng luật của ngăn xếp style cũ. */
      let doi = false;
      const layers = doc.layers.map((l) => {
        if (!want.has(l.id)) return l;
        doi = true;
        return applyStyle(migrateLayer(l), style);
      });
      if (!doi) return s;
      return { docs: { ...s.docs, [photoId]: { ...doc, layers } } };
    }),
}));

/** Doc của một ảnh, không bao giờ null — tiện cho render. */
export function docOf(docs: Record<string, DesignDoc>, photoId: string | null): DesignDoc {
  return (photoId && docs[photoId]) || EMPTY;
}
